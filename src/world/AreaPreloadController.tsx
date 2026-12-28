import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { characterMotionState } from '../character/characterState';
import {
  buildingKindsForArea,
  idleDeferReason,
  isBackgroundCompileActive,
  neighborAreas,
  notePreloadDefer,
  notePreloadSliceRun,
  setPreloadProgress,
  textureKindsForArea,
  type PreloadStepKind,
} from '../perf/areaSwitch';
import { perfStats } from '../perf/perfMode';
import {
  collectLightSignature,
  materialVariantSignature,
  shaderVariantRegistry,
  submitVariantCompile,
  type ShaderVariantEntry,
} from '../perf/shaderWarmup';
import { loadExpandedAreasModule, useLoadingStore } from '../state/loadingStore';
import { useGameStore } from '../state/useGameStore';
import type { AreaId } from '../storage/saveSchema';
import { hasBuildingTextureSet } from './buildingMaterials';
import { loadPrebakedTextureKinds } from './prebakedTextures';
import { getAreaGroundProfile } from './areaGroundProfile';
import {
  createTerrainBuildJob,
  getCachedTerrainResources,
  hasTerrainResources,
  TERRAIN_PRELOAD_VERTICES_PER_SLICE,
} from './areas/terrainResources';
import {
  getProceduralTextureSet,
  hasProceduralTextureSet,
} from './proceduralTextures';
import { createCanopyMaterial } from './vegetationMaterials';

/**
 * Nachbar-Preload (Perf-Pass 4 A, Scheduler neu in Pass 5 B).
 *
 * Warum der alte Preload praktisch nie lief (Exporte 28.12.2026:
 * 0 Gebiete/0–1 Texturen/0 Shader, Slices 0/0):
 * 1. Ruhephase 2,5 s + requestIdleCallback mit 30-s-Timeout: Wer
 *    ein Gebiet kürzer als ~32 s besucht, dessen rIC wurde beim
 *    Wechsel abgebrochen, bevor er je feuerte — nicht einmal ein
 *    Defer wurde gezählt. In Brave unter Spiellast feuert rIC
 *    praktisch nur per Timeout, und didTimeout wurde dann als
 *    „kein Leerlauf" verworfen: endloser Aufschub.
 * 2. Frame-EMA-Gate > 26 ms: Das Messgerät läuft mit 26,5 FPS =
 *    37,7 ms Framezeit — das Gate konnte nie öffnen.
 * 3. Bewegte Figur blockierte jeden Schritt, auch asynchrone.
 *
 * Neuer Scheduler: Poll-Timer statt rIC, Gate je Schrittart
 * (areaSwitch.idleDeferReason): Modul/Shader-Submit sind async
 * und dürfen auch bei Bewegung/langsamen Frames laufen, Terrain
 * ist vertex-gesliced, nur die monolithische Textur-Generierung
 * verlangt stehende Figur (≥1,5 s) und erträgliche Frames.
 * Reihenfolge über alle Nachbarn: Modul → Terrain → Shader →
 * Texturen (billig/async zuerst, damit wenigstens das ankommt,
 * wenn die Besuchsdauer kurz ist). Priorität: Lade-Flow und
 * Hintergrund-Compile der aktuellen Welt gehen immer vor;
 * Abbruch bei Wechsel/Tier/Unlock wie bisher.
 *
 * Ehrliche Grenze: Textur-Kinds bleiben monolithisch (0,5–5 s
 * je Kind, Paket-A-Schnittstelle). Wer nie stehen bleibt,
 * bekommt keine Textur-Preloads — dann erzeugt die
 * Prepare-Phase sie hinter dem Veil. Das Overlay zeigt
 * Defer-Gründe und Schritt-Fortschritt, statt 0/0 zu melden.
 */

const SETTLE_DELAY_MS = 900;
const POLL_INTERVAL_MS = 400;
const SLICE_BUDGET_MS = 10;

/** Shader-Warmups je Gebiet+Tier+Licht-Scope (Sitzung). */
const warmedShaderKeys = new Set<string>();

interface PreloadStep {
  kind: PreloadStepKind;
  label: string;
  /** true = Schritt fertig. */
  run: () => boolean;
}

interface WarmupContext {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
}

/**
 * Repräsentative Programmvarianten des Nachbarn vorkompilieren,
 * ohne ihn zu mounten. Licht/Fog/Environment kommen über den
 * targetScene-Parameter aus der echten Szene — der alte Dummy
 * baute eigene Lichter ohne castShadow-Directional und
 * kompilierte damit Varianten mit falscher Schattenlicht-Zahl
 * (NUM_DIR_LIGHT_SHADOWS), die nie gerendert wurden.
 * Dummy-Materialien/-Geometrien werden disposed; Terrain-
 * Material/-Geometrie und Texturen gehören den Caches.
 * Varianten werden in der Registry markiert: Trifft eine
 * Dummy-Signatur eine echte Variante des Gebiets, spart der
 * Besuch deren Compile; sonst ist der Eintrag harmlos.
 */
async function warmupNeighborShaders(
  areaId: AreaId,
  context: WarmupContext,
): Promise<boolean> {
  const disposables: Array<{ dispose: () => void }> = [];
  const entries: ShaderVariantEntry[] = [];
  const addEntry = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    ownGeometry = true,
  ) => {
    if (ownGeometry) disposables.push(geometry);
    disposables.push(material);
    entries.push({
      key: materialVariantSignature(material, {
        kind: 'mesh',
        receiveShadow: true,
        geometry,
      }),
      material,
      geometry,
      kind: 'mesh',
      receiveShadow: true,
      critical: false,
    });
  };

  // Echtes Terrain-Material des Gebiets (eigener Programm-Key je
  // Welt) — der teuerste Einzel-Compile des Wechsels.
  const terrain = getCachedTerrainResources(areaId);
  if (terrain) {
    entries.push({
      key: materialVariantSignature(terrain.material, {
        kind: 'mesh',
        receiveShadow: true,
        geometry: terrain.geometry,
      }),
      material: terrain.material,
      geometry: terrain.geometry,
      kind: 'mesh',
      receiveShadow: true,
      critical: false,
    });
  }

  // Repräsentative Varianten; Texturen nur, wenn schon gecacht —
  // der Shader-Schritt darf keine Textur-Generierung verstecken.
  const groundKind = getAreaGroundProfile(areaId).textureKind;
  const groundTex = hasProceduralTextureSet(groundKind)
    ? getProceduralTextureSet(groundKind, 1, 1)
    : null;
  if (groundTex) {
    addEntry(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({
        map: groundTex.map,
        normalMap: groundTex.normalMap,
        roughnessMap: groundTex.roughnessMap,
        aoMap: groundTex.aoMap,
        vertexColors: true,
      }),
    );
    addEntry(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshPhysicalMaterial({
        map: groundTex.map,
        clearcoat: 0.4,
        sheen: 0.3,
        vertexColors: true,
      }),
    );
    addEntry(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshBasicMaterial({ map: groundTex.map }),
    );
  }
  addEntry(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ vertexColors: true }),
  );
  // Wind-Foliage-Shader (eigener onBeforeCompile-Patch).
  addEntry(
    new THREE.BoxGeometry(1, 1, 1),
    createCanopyMaterial({
      areaId,
      color: '#5c8a56',
      shader: { windAmplitude: 0.03, windHeightMin: 0, windHeightMax: 5 },
    }),
  );

  try {
    const fresh = shaderVariantRegistry.filterNew(entries);
    if (fresh.length === 0) return true;
    const submitted = submitVariantCompile(
      context.gl,
      fresh,
      context.scene,
      context.camera,
    );
    await submitted.done;
    shaderVariantRegistry.markCompiled(fresh);
    return true;
  } catch {
    return false;
  } finally {
    for (const disposable of disposables) disposable.dispose();
  }
}

export function AreaPreloadController({
  densityTier,
}: {
  densityTier: string;
}) {
  const { gl, scene, camera } = useThree();
  const currentArea = useGameStore((state) => state.currentArea);
  const unlockedAreas = useGameStore(
    (state) => state.gardenSave.unlockedAreas,
  );
  const highQuality = useGameStore((state) => state.highQuality);
  const flowActive = useLoadingStore((state) => state.flow !== null);
  const frameEmaRef = useRef(0);
  const stillSinceRef = useRef(0);

  useFrame((_, rawDelta) => {
    const frameMs = Math.min(rawDelta * 1000, 250);
    const ema = frameEmaRef.current;
    frameEmaRef.current = ema === 0 ? frameMs : ema * 0.92 + frameMs * 0.08;
    if (characterMotionState.horizontalSpeed > 0.05) {
      stillSinceRef.current = performance.now();
    } else if (stillSinceRef.current === 0) {
      stillSinceRef.current = performance.now();
    }
  });

  const unlockedKey = unlockedAreas.join(',');

  useEffect(() => {
    if (flowActive) return;
    const neighbors = neighborAreas(
      currentArea,
      unlockedKey.split(',').filter(Boolean) as AreaId[],
    );
    if (neighbors.length === 0) return;

    let cancelled = false;
    let finished = false;
    let pollTimer = 0;
    let settleTimer = 0;

    let steps: PreloadStep[] = [];
    let stepIndex = 0;

    const buildSteps = (): PreloadStep[] => {
      const moduleSteps: PreloadStep[] = [];
      const terrainSteps: PreloadStep[] = [];
      const shaderSteps: PreloadStep[] = [];
      const textureSteps: PreloadStep[] = [];
      let moduleRequested = false;
      for (const neighbor of neighbors) {
        if (neighbor !== 'first-meadow' && !moduleRequested) {
          moduleRequested = true;
          moduleSteps.push({
            kind: 'module',
            label: 'Kulissenmodul',
            run: () => {
              void loadExpandedAreasModule().catch(() => undefined);
              return true;
            },
          });
        }
        if (!hasTerrainResources(neighbor)) {
          let job: ReturnType<typeof createTerrainBuildJob> = null;
          terrainSteps.push({
            kind: 'terrain',
            label: `Terrain ${neighbor}`,
            run: () => {
              if (hasTerrainResources(neighbor)) return true;
              job ??= createTerrainBuildJob(neighbor);
              if (!job) return true;
              const done = job.step(TERRAIN_PRELOAD_VERTICES_PER_SLICE);
              if (done) perfStats.preload.terrainsBuilt += 1;
              return done;
            },
          });
        }
        const warmKey = `${neighbor}|${densityTier}|${collectLightSignature(scene)}`;
        if (!warmedShaderKeys.has(warmKey)) {
          shaderSteps.push({
            kind: 'shader',
            label: `Shader ${neighbor}`,
            run: () => {
              void warmupNeighborShaders(neighbor, {
                gl,
                scene,
                camera,
              }).then((warmed) => {
                if (warmed) {
                  warmedShaderKeys.add(warmKey);
                  perfStats.preload.shaderWarmups += 1;
                }
              });
              return true;
            },
          });
        }
        for (const kind of textureKindsForArea(neighbor)) {
          if (hasProceduralTextureSet(kind)) continue;
          textureSteps.push({
            kind: 'texture',
            label: `Textur ${kind} (${neighbor})`,
            run: () => {
              if (hasProceduralTextureSet(kind)) return true;
              // Perf-Pass 5 Integration: Prebake laden statt synchron
              // generieren (CPU im Gameplay). Schlägt das Laden fehl
              // (kein Manifest/Dev), bleibt das Kind der Prepare-
              // Phase des Wechsels überlassen statt hier zu blockieren.
              void loadPrebakedTextureKinds([kind], []).then((outcome) => {
                if (outcome.loadedProcedural.length > 0) {
                  perfStats.preload.textureKindsGenerated += 1;
                }
              });
              return true;
            },
          });
        }
        for (const kind of buildingKindsForArea(neighbor)) {
          if (hasBuildingTextureSet(kind)) continue;
          textureSteps.push({
            kind: 'texture',
            label: `Oberfläche ${kind} (${neighbor})`,
            run: () => {
              if (hasBuildingTextureSet(kind)) return true;
              void loadPrebakedTextureKinds([], [kind]).then((outcome) => {
                if (outcome.loadedBuilding.length > 0) {
                  perfStats.preload.textureKindsGenerated += 1;
                }
              });
              return true;
            },
          });
        }
        textureSteps.push({
          // Markieren ist billig und darf nicht an Standzeit hängen.
          kind: 'module',
          label: `${neighbor} bereit`,
          run: () => {
            if (!perfStats.preload.areasPrepared.includes(neighbor)) {
              perfStats.preload.areasPrepared.push(neighbor);
            }
            return true;
          },
        });
      }
      return [...moduleSteps, ...terrainSteps, ...shaderSteps, ...textureSteps];
    };

    const schedulePoll = (delayMs: number) => {
      if (cancelled || finished) return;
      pollTimer = window.setTimeout(runSlice, delayMs);
    };

    const runSlice = () => {
      if (cancelled || finished) return;
      const next = steps[stepIndex];
      if (!next) {
        finished = true;
        setPreloadProgress(stepIndex, steps.length, '');
        return;
      }
      const moving = characterMotionState.horizontalSpeed > 0.05;
      const deferReason = idleDeferReason({
        deadline: null,
        frameEmaMs: frameEmaRef.current,
        flowActive: useLoadingStore.getState().flow !== null,
        hidden: document.hidden,
        characterMoving: moving,
        stepKind: next.kind,
        characterStillMs: moving
          ? 0
          : performance.now() - stillSinceRef.current,
        backgroundCompileActive: isBackgroundCompileActive(),
      });
      setPreloadProgress(stepIndex, steps.length, next.label);
      if (deferReason) {
        perfStats.preload.slicesDeferred += 1;
        notePreloadDefer(deferReason);
        schedulePoll(POLL_INTERVAL_MS);
        return;
      }
      perfStats.preload.slicesRun += 1;
      notePreloadSliceRun();
      const sliceStart = performance.now();
      while (stepIndex < steps.length) {
        const step = steps[stepIndex];
        // Gate je Schritt erneut prüfen: Ein Textur-Schritt nach
        // billigen Schritten darf nicht ohne Standzeit laufen.
        if (step.kind === 'texture' && stepIndex > 0) {
          const textureDefer = idleDeferReason({
            deadline: null,
            frameEmaMs: frameEmaRef.current,
            flowActive: useLoadingStore.getState().flow !== null,
            hidden: document.hidden,
            characterMoving:
              characterMotionState.horizontalSpeed > 0.05,
            stepKind: 'texture',
            characterStillMs:
              performance.now() - stillSinceRef.current,
            backgroundCompileActive: isBackgroundCompileActive(),
          });
          if (textureDefer) break;
        }
        const stepDone = step.run();
        if (stepDone) stepIndex += 1;
        if (cancelled) return;
        // Textur-Kind ist monolithisch: Slice endet danach immer.
        if (step.kind === 'texture') break;
        if (stepIndex >= steps.length) break;
        if (performance.now() - sliceStart >= SLICE_BUDGET_MS) break;
        if (steps[stepIndex].kind === 'texture') break;
      }
      setPreloadProgress(
        stepIndex,
        steps.length,
        steps[stepIndex]?.label ?? '',
      );
      if (stepIndex >= steps.length) {
        finished = true;
        return;
      }
      schedulePoll(POLL_INTERVAL_MS);
    };

    settleTimer = window.setTimeout(() => {
      if (cancelled) return;
      steps = buildSteps();
      setPreloadProgress(0, steps.length, steps[0]?.label ?? '');
      if (steps.length === 0) {
        finished = true;
        return;
      }
      schedulePoll(0);
    }, SETTLE_DELAY_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(settleTimer);
      window.clearTimeout(pollTimer);
      if (!finished && steps.length > 0) {
        perfStats.preload.runsAborted += 1;
      }
    };
  }, [
    camera,
    currentArea,
    densityTier,
    flowActive,
    gl,
    highQuality,
    scene,
    unlockedKey,
  ]);

  return null;
}
