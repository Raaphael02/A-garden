import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { characterMotionState } from '../character/characterState';
import {
  getGraphicsCapabilities,
  resolveGraphicsQualityProfile,
} from '../core/graphics';
import {
  buildingKindsForArea,
  neighborAreas,
  shouldRunIdleSlice,
  textureKindsForArea,
  type SliceStep,
} from '../perf/areaSwitch';
import { perfStats } from '../perf/perfMode';
import { loadExpandedAreasModule, useLoadingStore } from '../state/loadingStore';
import { useGameStore } from '../state/useGameStore';
import type { AreaId } from '../storage/saveSchema';
import {
  getBuildingTextureSet,
  hasBuildingTextureSet,
} from './buildingMaterials';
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
 * Nachbar-Preload im Idle (Perf-Pass 4, Paket A).
 *
 * Lädt die direkten Nachbargebiete (areaConnections, nur
 * freigeschaltete) vor, damit der Erstbesuch dort nicht alles
 * synchron im Mount-Commit bezahlt: Kulissenmodul, fehlende
 * Textur-Kinds, Terrain (Vertex-Scheiben) und Shader-Warmup.
 * StaticBatch-Ergebnisse werden bewusst NICHT vorgebakt: Das
 * erforderte, die Nachbar-Kulisse zu mounten (Raycast-Ziele,
 * Effekte, Lichter) — stattdessen cached der Batch-Cache
 * (staticBatchCache.ts) jeden Besuch für den Wiedereintritt, und
 * das Backen selbst läuft gesliced hinter dem Veil.
 *
 * Disziplin (Auftrag: keine erzwungenen Slices ins Gameplay):
 * - Start erst nach Ruhephase nach Ankunft/Enthüllung.
 * - Jeder Slice nur in echtem Idle (requestIdleCallback ohne
 *   Timeout-Erzwingung, Deadline-Guard) und nur bei gesunder
 *   Frame-EMA, stehendem Charakter, sichtbarem Tab, ohne
 *   laufenden Lade-Flow (shouldRunIdleSlice, areaSwitch.ts).
 * - Abbruch bei Gebietswechsel, Tier-Wechsel, Unlock-Änderung
 *   oder Lade-Flow; was fehlt, erzeugt die Prepare-Phase des
 *   Wechsels gesliced hinter dem Veil (areaPrepare.ts).
 * - Ein Textur-Kind ist ein Slice (monolithische Generierung,
 *   Schnittstelle Paket C); danach endet der Slice, egal wie
 *   lange das Kind gedauert hat.
 *
 * Ersetzt die früheren drei getrennten Idle-Effekte in
 * GardenCanvas (alle 25 Kinds / Terrain aller Gebiete / Chunk),
 * die auf Mobilgeräten wegen Timeout+Deadline-Guard praktisch nie
 * liefen. Kein Duplikat-System daneben.
 */

const SETTLE_DELAY_MS = 2500;
const SLICE_BUDGET_MS = 12;
const DEFER_RETRY_MS = 1000;
const IDLE_TIMEOUT_MS = 30_000;

/** Shader-Warmups je Gebiet+Tier+Lichtziel (Sitzung). */
const warmedShaderKeys = new Set<string>();

interface WarmupContext {
  gl: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.Camera;
  pointTarget: number;
  spotTarget: number;
}

/**
 * Shader-Programmvarianten des Nachbarn vorkompilieren, ohne ihn zu
 * mounten: Dummy-Szene mit gleicher Lichtzahl wie der Lichtpool
 * (Programm-Key!), Fog, PMREM-Environment der Hauptszene, dem echten
 * Terrain-Material des Gebiets (aus dem Cache) und repräsentativen
 * Materialvarianten (Standard mit Maps, Vertexfarben, Physical,
 * Wind-Foliage). compileAsync nutzt paralleles Kompilieren, wo
 * verfügbar. Dummy-Objekte werden danach disposed; Terrain-
 * Material/-Geometrie und Texturen gehören den Caches und bleiben.
 */
async function warmupNeighborShaders(
  areaId: AreaId,
  context: WarmupContext,
): Promise<boolean> {
  const compile = (
    context.gl as unknown as {
      compileAsync?: (
        scene: THREE.Scene,
        camera: THREE.Camera,
      ) => Promise<unknown>;
    }
  ).compileAsync;
  if (!compile) return false;

  const dummy = new THREE.Scene();
  dummy.fog = new THREE.Fog(0x000000, 60, 122);
  dummy.environment = context.scene.environment;
  dummy.environmentIntensity = context.scene.environmentIntensity;
  dummy.add(new THREE.HemisphereLight(0xffffff, 0x445533, 0.5));
  dummy.add(new THREE.DirectionalLight(0xffffff, 1));
  dummy.add(new THREE.DirectionalLight(0xffffff, 0.3));
  for (let i = 0; i < context.pointTarget; i++) {
    const light = new THREE.PointLight(0xffffff, 0, 0, 2);
    light.position.set(0, -50, 0);
    dummy.add(light);
  }
  for (let i = 0; i < context.spotTarget; i++) {
    const light = new THREE.SpotLight(0xffffff, 0);
    light.position.set(0, -50, 0);
    dummy.add(light);
  }

  const disposables: Array<{ dispose: () => void }> = [];
  const addMesh = (
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    ownGeometry = true,
  ) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    dummy.add(mesh);
    if (ownGeometry) disposables.push(geometry);
    disposables.push(material);
  };

  // Echtes Terrain-Material des Gebiets (eigener Programm-Key je
  // Welt) — der teuerste Einzel-Compile des Wechsels.
  const terrain = getCachedTerrainResources(areaId);
  if (terrain) {
    const mesh = new THREE.Mesh(terrain.geometry, terrain.material);
    mesh.receiveShadow = true;
    dummy.add(mesh);
  }

  // Repräsentative Varianten mit den Texturen des Gebiets.
  const groundKind = getAreaGroundProfile(areaId).textureKind;
  const groundTex = getProceduralTextureSet(groundKind, 1, 1);
  addMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({
      map: groundTex.map,
      normalMap: groundTex.normalMap,
      roughnessMap: groundTex.roughnessMap,
      aoMap: groundTex.aoMap,
      vertexColors: true,
    }),
  );
  addMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ vertexColors: true }),
  );
  addMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshPhysicalMaterial({
      map: groundTex.map,
      clearcoat: 0.4,
      sheen: 0.3,
      vertexColors: true,
    }),
  );
  addMesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshBasicMaterial({ map: groundTex.map }),
  );
  // Wind-Foliage-Shader (eigener onBeforeCompile-Patch).
  addMesh(
    new THREE.BoxGeometry(1, 1, 1),
    createCanopyMaterial({
      areaId,
      color: '#5c8a56',
      shader: { windAmplitude: 0.03, windHeightMin: 0, windHeightMax: 5 },
    }),
  );

  try {
    // Lichtpool der Hauptszene unverändert lassen; compileAsync
    // traversiert nur die Dummy-Szene.
    await compile.call(context.gl, dummy, context.camera);
    return true;
  } catch {
    return false;
  } finally {
    for (const disposable of disposables) disposable.dispose();
    dummy.environment = null;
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

  useFrame((_, rawDelta) => {
    const frameMs = Math.min(rawDelta * 1000, 250);
    const ema = frameEmaRef.current;
    frameEmaRef.current = ema === 0 ? frameMs : ema * 0.92 + frameMs * 0.08;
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
    let idleId = 0;
    let retryTimer = 0;
    let settleTimer = 0;

    const capabilities = getGraphicsCapabilities();
    const profile = resolveGraphicsQualityProfile(
      {
        ...capabilities,
        deviceTier: densityTier === 'low' ? 'low' : 'high',
      },
      highQuality,
    );

    // Aufgaben je Nachbar in Reihenfolge: Modul, Texturen, Terrain,
    // Shader. Schritte werden erst nach der Ruhephase gebaut, damit
    // „fehlend" den Stand dann widerspiegelt.
    let steps: SliceStep[] = [];
    let stepIndex = 0;
    const preparedAreas: AreaId[] = [];

    const buildSteps = () => {
      const queue: SliceStep[] = [];
      let moduleRequested = false;
      for (const neighbor of neighbors) {
        if (neighbor !== 'first-meadow' && !moduleRequested) {
          moduleRequested = true;
          queue.push(() => {
            void loadExpandedAreasModule().catch(() => undefined);
            return true;
          });
        }
        for (const kind of textureKindsForArea(neighbor)) {
          if (hasProceduralTextureSet(kind)) continue;
          queue.push(() => {
            getProceduralTextureSet(kind, 1, 1);
            perfStats.preload.textureKindsGenerated += 1;
            return true;
          });
        }
        for (const kind of buildingKindsForArea(neighbor)) {
          if (hasBuildingTextureSet(kind)) continue;
          queue.push(() => {
            getBuildingTextureSet(kind, 1, 1);
            perfStats.preload.textureKindsGenerated += 1;
            return true;
          });
        }
        if (!hasTerrainResources(neighbor)) {
          let job: ReturnType<typeof createTerrainBuildJob> = null;
          queue.push(() => {
            job ??= createTerrainBuildJob(neighbor);
            if (!job) return true;
            const done = job.step(TERRAIN_PRELOAD_VERTICES_PER_SLICE);
            if (done) perfStats.preload.terrainsBuilt += 1;
            return done;
          });
        }
        const warmKey = `${neighbor}|${densityTier}|${profile.lightPoolPointTarget}+${profile.lightPoolSpotTarget}`;
        if (!warmedShaderKeys.has(warmKey)) {
          queue.push(() => {
            warmedShaderKeys.add(warmKey);
            void warmupNeighborShaders(neighbor, {
              gl,
              scene,
              camera,
              pointTarget: profile.lightPoolPointTarget,
              spotTarget: profile.lightPoolSpotTarget,
            }).then((warmed) => {
              if (warmed) perfStats.preload.shaderWarmups += 1;
            });
            return true;
          });
        }
        queue.push(() => {
          preparedAreas.push(neighbor);
          if (!perfStats.preload.areasPrepared.includes(neighbor)) {
            perfStats.preload.areasPrepared.push(neighbor);
          }
          return true;
        });
      }
      return queue;
    };

    const scheduleIdle = () => {
      if (cancelled || finished) return;
      const idle = (
        window as unknown as {
          requestIdleCallback?: (
            cb: (deadline: IdleDeadline) => void,
            opts?: { timeout: number },
          ) => number;
          cancelIdleCallback?: (id: number) => void;
        }
      ).requestIdleCallback;
      if (idle) {
        idleId = idle(runSlice, { timeout: IDLE_TIMEOUT_MS });
      } else {
        retryTimer = window.setTimeout(() => runSlice(), DEFER_RETRY_MS);
      }
    };

    const runSlice = (deadline?: IdleDeadline) => {
      if (cancelled || finished) return;
      const gateOpen = shouldRunIdleSlice({
        deadline: deadline ?? null,
        frameEmaMs: frameEmaRef.current,
        flowActive: useLoadingStore.getState().flow !== null,
        hidden: document.hidden,
        characterMoving: characterMotionState.horizontalSpeed > 0.05,
      });
      if (!gateOpen) {
        perfStats.preload.slicesDeferred += 1;
        retryTimer = window.setTimeout(scheduleIdle, DEFER_RETRY_MS);
        return;
      }
      perfStats.preload.slicesRun += 1;
      const sliceStart = performance.now();
      while (stepIndex < steps.length) {
        const stepDone = steps[stepIndex]();
        if (stepDone) stepIndex += 1;
        if (cancelled) return;
        if (stepIndex >= steps.length) break;
        if (performance.now() - sliceStart >= SLICE_BUDGET_MS) break;
      }
      if (stepIndex >= steps.length) {
        finished = true;
        return;
      }
      scheduleIdle();
    };

    settleTimer = window.setTimeout(() => {
      if (cancelled) return;
      steps = buildSteps();
      if (steps.length === 0) {
        finished = true;
        return;
      }
      scheduleIdle();
    }, SETTLE_DELAY_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(settleTimer);
      window.clearTimeout(retryTimer);
      const cancelIdle = (
        window as unknown as {
          cancelIdleCallback?: (id: number) => void;
        }
      ).cancelIdleCallback;
      if (idleId && cancelIdle) cancelIdle(idleId);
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
