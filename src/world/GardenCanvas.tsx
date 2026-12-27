import {
  Fragment,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DynamicImportBoundary,
  lazyWithRetry,
} from '../core/lazyWithRetry';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  applyRuntimeTierDemotion,
  confirmLearnedHighTier,
  getGraphicsCapabilities,
  resolveGraphicsQualityProfile,
} from '../core/graphics';
import {
  densityRemountKey,
  shouldArmTierDemotion,
} from '../core/deviceTier';
import { CAMERA_PRESETS } from '../camera/cameraPresets';
import { CAMERA_NEAR_OUTDOOR } from '../camera/atticCamera';
import {
  getPhotoCssFilter,
  registerPhotoCaptureHandler,
  renderFilteredCanvasSnapshotSet,
} from '../camera/photoCapture';
import { getHerbEffectStrength, useGameStore } from '../state/useGameStore';
import { GardenCamera } from '../camera/GardenCamera';
import { SceneEnvironment } from './SceneEnvironment';
import { SkyDome } from './SkyDome';
import { FirstMeadowTerrain } from './areas/FirstMeadowTerrain';
import { GardenPond } from './props/GardenPond';
import { GardenPath } from './props/GardenPath';
import { GardenBench } from './props/GardenBench';
import { MeadowTree } from './props/MeadowTree';
import { MeadowFoliage } from './props/MeadowFoliage';
import { MeadowPerimeterScenery } from './props/MeadowPerimeterScenery';
import { MeadowPicnicSpot } from './props/MeadowPicnicSpot';
import { GardenPlantsLayer } from '../plants/GardenPlantsLayer';
import { GardenDecorationsLayer } from '../editor/GardenDecorationsLayer';
import {
  PlantingGhostRing,
  type PlantingHoverTarget,
} from '../plants/PlantingGhostRing';
import { WaterSplashEffects } from '../plants/WaterSplashEffects';
import { AmbientFauna } from './AmbientFauna';
import { MeadowWildlife } from './MeadowWildlife';
import { BrookWaterLife } from './BrookWaterLife';
import { CustomMomentsLayer } from './props/CustomMomentsLayer';
import { MemorySpotsLayer } from './props/MemorySpotsLayer';
import { SurprisesLayer } from './props/SurprisesLayer';
import { WeatherAtmosphere } from './WeatherAtmosphere';
import { AtmosphereGroundEffects } from './AtmosphereGroundEffects';
import { OuterWorldScenery } from './OuterWorldScenery';
import { GardenCharacter3D } from '../character/GardenCharacter3D';
import { GardenPetsLayer } from './GardenPetsLayer';
import { GardenHouseScene } from './GardenHouseScene';
import { AreaPortalsLayer } from './AreaPortalsLayer';
import { TeleportWaystonesLayer } from './TeleportWaystonesLayer';
import { HiddenEasterEggsLayer } from './props/HiddenEasterEggsLayer';
import { HiddenSidePathsLayer } from './areas/HiddenSidePathsLayer';
import { MagicDetailsLayer } from './MagicDetailsLayer';
import { SpecialContentsLayer } from './SpecialContentsLayer';
import { BotanicalGatherSpotsLayer } from './props/BotanicalGatherSpotsLayer';
import { WorldThemedDecorAndInteractions } from './props/WorldThemedDecorAndInteractions';
import { WorldAmbientThemedProps } from './props/WorldAmbientThemedProps';
import { PetHabitatsAndBowls } from './props/PetHabitatsAndBowls';
import { AmbientSoundscapeController } from './AmbientSoundscapeController';
import { PostProcessingEffects } from './PostProcessingEffects';
import { TONE_MAPPING_EXPOSURE } from './lightingCalibration';
import { PerfProbe } from '../perf/PerfProbe';
import {
  AdaptiveDprController,
  initialAdaptiveDpr,
} from '../perf/AdaptiveDprController';
import {
  perfStats,
  recordTierTransition,
  usePerfMode,
} from '../perf/perfMode';
import { StaggeredMount } from '../perf/StaggeredMount';
import {
  areaSwitchAppliedAtMs,
  currentAreaSwitchRecord,
  noteSceneCommitted,
  noteSwitchFrame,
  registerCompilePromise,
} from '../perf/areaSwitch';
import { LightPool } from './LightPool';
import { ShadowBudget } from './ShadowBudget';
import { lightPoolSyncer } from './lightPool';
import { clearStaticBatchCache } from './staticBatchCache';
import { AreaPreloadController } from './AreaPreloadController';
import { clearTerrainResourcesForTierChange } from './areas/terrainResources';

/**
 * The expanded regions are by far the largest scenery modules. Loading them
 * only after leaving the first meadow keeps the initial bundle focused on
 * the area that is actually visible at startup.
 */
const loadExpandedAreasScenery = async () => {
  const module = await import('./areas/ExpandedAreasScenery');
  return { default: module.ExpandedAreasScenery };
};

/**
 * Weltwechsel-Warmup + Messung: Nach jedem Gebietswechsel werden die
 * Shader der neuen Szene asynchron vorkompiliert (compileAsync nutzt
 * KHR_parallel_shader_compile, wo verfügbar), statt beim ersten
 * sichtbaren Frame synchron zu blockieren. Gleichzeitig wird die
 * Wechseldauer (Store-Wechsel bis zum zweiten gerenderten Frame) für
 * das Perf-Overlay gemessen.
 *
 * Wichtig seit dem Lichtpool (lightPool.ts): Vor jedem compileAsync
 * wird der Pool synchronisiert, damit der Warmup für die konstante
 * Gesamt-Lichtzahl kompiliert und nicht für die zufällige Summe aus
 * neuer Szene + Füller-Stand der alten Welt. Ein zweiter Compile
 * läuft wenige Frames später, wenn die gestaffelt gemounteten
 * Sekundär-Layer (StaggeredMount) da sind; derselbe Zweit-Compile
 * läuft auch nach dem allerersten Mount, damit Materialien in
 * anfangs unsichtbaren Gruppen (ZoneStreaming, Cutaways) schon
 * kompiliert sind, bevor sie sichtbar werden.
 */
function AreaSwitchWarmup({
  densityTier,
}: {
  /**
   * Aktives Geräte-Tier: Ein Tier-Wechsel (Demotion) baut die
   * Szene in Low-Dichte neu und ändert die Lichtzahl — er braucht
   * denselben compileAsync-Warmup wie ein Gebietswechsel, sonst
   * kompiliert der erste Low-Frame die neuen Shader synchron.
   */
  densityTier: string;
}) {
  const { gl, scene, camera } = useThree();
  const currentArea = useGameStore((state) => state.currentArea);
  const pendingRef = useRef<{ startedAt: number; frames: number } | null>(
    null,
  );
  const recompileCountdownsRef = useRef<number[]>([]);
  const firstRef = useRef(true);
  /** Programmzahl nach dem letzten Compile (Tor für den 3. Compile). */
  const programsAtLastCompileRef = useRef(-1);
  /**
   * Enthüllungs-Gate (Perf-Pass 4, Paket A): Löst erst, wenn der
   * Zweit-Compile (Frame 6, erfasst Stagger-Layer) fertig ist —
   * vorher wurde nach 3/7 Frames enthüllt, egal ob Shader bereit
   * waren, und der Rest kompilierte als Hänger im Gameplay.
   */
  const compileGateResolveRef = useRef<(() => void) | null>(null);
  const compileGateStartedAtRef = useRef(0);

  const runCompile = useCallback((): Promise<void> => {
    // Konstante Lichtzahl herstellen, bevor compile() die Lichter
    // einsammelt (traverseVisible) – sonst entstehen Programm-
    // Varianten für eine Lichtzahl, die nie gerendert wird.
    lightPoolSyncer.invalidate();
    lightPoolSyncer.sync(scene);
    const compile = (
      gl as unknown as {
        compileAsync?: (
          scene: THREE.Scene,
          camera: THREE.Camera,
        ) => Promise<unknown>;
      }
    ).compileAsync;
    if (!compile) return Promise.resolve();
    const startedAt = performance.now();
    return compile
      .call(gl, scene, camera)
      .then(() => {
        perfStats.lastCompileMs = performance.now() - startedAt;
        perfStats.compileCount += 1;
        programsAtLastCompileRef.current = gl.info.programs?.length ?? -1;
      })
      .catch(() => undefined);
  }, [gl, scene, camera]);

  const resolveCompileGate = useCallback(() => {
    const resolve = compileGateResolveRef.current;
    if (!resolve) return;
    compileGateResolveRef.current = null;
    const record = currentAreaSwitchRecord();
    if (record && compileGateStartedAtRef.current > 0) {
      record.compileMs =
        performance.now() - compileGateStartedAtRef.current;
    }
    resolve();
  }, []);

  useEffect(() => {
    // Gestaffelte Layer mounten nach 2 bzw. 4 Frames; der
    // Zweit-Compile nach 6 Frames erfasst sie alle, ein dritter
    // nach weiteren 54 Frames fängt einen spät geladenen
    // Expanded-Areas-Chunk ab (nur, wenn seitdem neue Programme
    // entstanden sind, siehe useFrame unten).
    recompileCountdownsRef.current = [6, 54];
    // Commit der neuen Szene an die Registry melden (Batch-Gate-
    // Karenz + Mount-Zeit des Wechsel-Records).
    noteSceneCommitted();
    const record = currentAreaSwitchRecord();
    const appliedAt = areaSwitchAppliedAtMs();
    if (record && appliedAt > 0 && record.mountMs < 0) {
      record.mountMs = Math.max(0, performance.now() - appliedAt);
    }
    compileGateStartedAtRef.current = performance.now();
    registerCompilePromise(
      new Promise<void>((resolve) => {
        compileGateResolveRef.current = resolve;
      }),
    );
    if (firstRef.current) {
      firstRef.current = false;
      // Auch der Erststart kompiliert sofort (statt erst Frame 6,
      // also nach der Enthüllung): Der Lade-Schleier steht noch,
      // compileAsync läuft parallel statt als Hänger im Gameplay.
      void runCompile();
      return;
    }
    pendingRef.current = { startedAt: performance.now(), frames: 0 };
    void runCompile();
  }, [currentArea, densityTier, runCompile]);

  useFrame(() => {
    noteSwitchFrame();
    const pending = pendingRef.current;
    if (pending) {
      pending.frames += 1;
      if (pending.frames >= 2) {
        perfStats.lastAreaSwitchMs = performance.now() - pending.startedAt;
        perfStats.areaSwitchCount += 1;
        pendingRef.current = null;
      }
    }
    const countdowns = recompileCountdownsRef.current;
    if (countdowns.length > 0) {
      countdowns[0] -= 1;
      if (countdowns[0] <= 0) {
        const isLateCompile = countdowns.length === 1;
        countdowns.shift();
        // Spät-Compile (+54 Frames, mitten im Gameplay) nur, wenn
        // seit dem letzten Compile neue Shader-Programme entstanden
        // sind (spät geladener Chunk). Sonst wäre er reine
        // Traverse-/Init-Arbeit ohne neue Varianten — auf Low-End
        // ein selbstgemachter Hänger. Programmzahl ist ein Proxy:
        // Neue Materialien mit bekanntem Programm initialisiert
        // weiterhin ihr erster sichtbarer Frame.
        const programsNow = gl.info.programs?.length ?? -1;
        const shouldCompile =
          !isLateCompile ||
          programsAtLastCompileRef.current < 0 ||
          programsNow > programsAtLastCompileRef.current;
        if (shouldCompile) {
          const compileDone = runCompile();
          if (!isLateCompile) {
            // Zweit-Compile fertig = Shader der neuen Welt bereit,
            // Enthüllungs-Gate öffnen.
            void compileDone.then(resolveCompileGate);
          }
        }
      }
    }
  }, 3);

  return null;
}

const ExpandedAreasScenery = lazyWithRetry(
  loadExpandedAreasScenery,
  'expanded-areas-scenery',
);

function PhotoCaptureBridge() {
  const { gl, scene, camera } = useThree();

  useEffect(() => {
    registerPhotoCaptureHandler((filterId) => {
      gl.render(scene, camera);
      return renderFilteredCanvasSnapshotSet(gl.domElement, filterId);
    });
    return () => {
      registerPhotoCaptureHandler(null);
    };
  }, [gl, scene, camera]);

  return null;
}

interface HerbVisualOverlayProps {
  containerRef: React.RefObject<HTMLDivElement | null>;
  photoModeActive: boolean;
  photoFilter: ReturnType<typeof useGameStore.getState>['photoFilter'];
}

function HerbVisualOverlay({
  containerRef,
  photoModeActive,
  photoFilter,
}: HerbVisualOverlayProps) {
  const herbEffect = useGameStore((state) => state.herbEffect);
  const vignetteRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const activePhotoFilter = photoModeActive
      ? getPhotoCssFilter(photoFilter)
      : 'none';

    const applyVisuals = (filterValue: string, vignetteOpacity: number) => {
      const container = containerRef.current;
      if (container) {
        container.style.filter =
          activePhotoFilter !== 'none' ? activePhotoFilter : filterValue;
      }
      const vignette = vignetteRef.current;
      if (vignette) {
        vignette.style.opacity = String(vignetteOpacity);
        vignette.style.display = vignetteOpacity > 0.005 ? 'block' : 'none';
      }
    };

    if (!herbEffect || photoModeActive) {
      applyVisuals('none', 0);
      return;
    }

    const update = () => {
      const now = Date.now();
      const strength = getHerbEffectStrength(herbEffect, now);
      if (strength <= 0.004) {
        applyVisuals('none', 0);
        return;
      }
      const phase = now * 0.0008;
      const hueShift = (Math.sin(phase) * 7 * strength).toFixed(2);
      const sat = (1 + 0.14 * strength).toFixed(3);
      const sepia = (0.07 * strength).toFixed(3);
      const bright = (1 + 0.03 * strength).toFixed(3);
      applyVisuals(
        `saturate(${sat}) sepia(${sepia}) hue-rotate(${hueShift}deg) brightness(${bright})`,
        Number((strength * 0.28).toFixed(3)),
      );
    };

    update();
    const timer = window.setInterval(update, 180);
    const container = containerRef.current;
    return () => {
      window.clearInterval(timer);
      if (container && activePhotoFilter === 'none') {
        container.style.filter = 'none';
      }
    };
  }, [containerRef, herbEffect, photoFilter, photoModeActive]);

  return (
    <div
      ref={vignetteRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[1] transition-opacity duration-300"
      style={{
        display: 'none',
        opacity: 0,
        background:
          'radial-gradient(circle at 50% 48%, rgba(255, 240, 208, 0) 48%, rgba(235, 200, 165, 0.32) 78%, rgba(164, 134, 188, 0.45) 100%)',
      }}
    />
  );
}

/**
 * Schattenkarte im Low-End-Profil nur jeden zweiten Frame neu
 * rendern (Profil shadowUpdateIntervalFrames). Der Schatten-Pass
 * zeichnet alle Caster (1116 castShadow-Stellen) in die Map;
 * halbierte Rate = halbe Kosten, Schatten hinkt maximal einen
 * Frame hinterher. High/Medium: Intervall 1 = Three-Default
 * (autoUpdate), unverändert.
 */
function ShadowUpdateThrottle({ intervalFrames }: { intervalFrames: number }) {
  /* eslint-disable react-hooks/immutability -- R3F: gl.shadowMap wird
     imperativ gesteuert (wie onCreated oben), kein React-State. */
  const gl = useThree((state) => state.gl);
  const frameRef = useRef(0);
  useEffect(() => {
    gl.shadowMap.autoUpdate = intervalFrames <= 1;
    if (intervalFrames > 1) gl.shadowMap.needsUpdate = true;
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl, intervalFrames]);
  useFrame(() => {
    if (intervalFrames <= 1) return;
    frameRef.current += 1;
    gl.shadowMap.needsUpdate = frameRef.current % intervalFrames === 0;
  }, 0.5);
  /* eslint-enable react-hooks/immutability */
  return null;
}

/**
 * World-layer classification (see docs/performance.md):
 *
 * Global — mounted once for the whole session, area changes only update
 * their inputs. Deliberately NOT remounted per area:
 *   SceneEnvironment, SkyDome (sichtweitenabhängig: far dome + fog),
 *   PhotoCaptureBridge, GardenCamera, GardenCharacter3D,
 *   AmbientSoundscapeController (single sound instance — remounting
 *   would risk doubled ambience), WeatherAtmosphere (particle/thunder
 *   continuity, sichtweitenabhängig around the player),
 *   AtmosphereGroundEffects (ground-wetness state must survive area
 *   changes so puddles linger after rain),
 *   GardenPetsLayer (ecosystem interval, breeding cooldown, pets that
 *   follow across areas), MeadowWildlife (bird-audio throttle and fauna
 *   state are area-aware internally), PlantingGhostRing and
 *   WaterSplashEffects (transient interaction feedback in every area),
 *   PostProcessingEffects, and FirstMeadowTerrain — despite the name it
 *   is the terrain of *every* area; its per-area geometry/material come
 *   from the terrain cache (areas/terrainResources.ts) and are reused
 *   on re-entry instead of recreated/disposed per switch. The global
 *   LightPool (lightPool.ts) also lives here and keeps the visible
 *   point/spot light count constant across areas and toggles.
 *
 * Gebietsspezifisch — content exists only for the active area. These
 * sit in a <Fragment key={currentArea}> below so the whole layer
 * (hooks, useFrame, intervals, subscriptions) really unmounts on area
 * change instead of staying mounted with swapped children. Their
 * intervals/effects all have cleanups (verified), and none of them own
 * sounds, so remounting cannot double-run effects:
 *   first-meadow set (GardenPond … GardenHouseScene) /
 *   ExpandedAreasScenery (one sub-scene per expanded area),
 *   OuterWorldScenery (also sichtweitenabhängig: distant scenery ring
 *   at the fog boundary), AreaPortalsLayer, TeleportWaystonesLayer,
 *   MemorySpotsLayer, GardenPlantsLayer, GardenDecorationsLayer,
 *   CustomMomentsLayer, SurprisesLayer, HiddenEasterEggsLayer,
 *   BotanicalGatherSpotsLayer, WorldThemedDecorAndInteractions,
 *   WorldAmbientThemedProps, PetHabitatsAndBowls.
 */
export function GardenCanvas() {
  const [contextLost, setContextLost] = useState(false);
  const capabilities = useMemo(() => getGraphicsCapabilities(), []);
  const highQuality = useGameStore((state) => state.highQuality);
  const currentArea = useGameStore((state) => state.currentArea);
  const perfEnabled = usePerfMode();
  const photoModeActive = useGameStore((state) => state.photoModeActive);
  const photoFilter = useGameStore((state) => state.photoFilter);
  const containerRef = useRef<HTMLDivElement>(null);
  // Adaptive Renderauflösung (siehe src/perf/adaptiveQuality.ts): Die
  // gültige DPR lebt hier als State und geht als Canvas-Prop hinein,
  // weil R3F viewport.dpr bei jedem Canvas-Re-Render auf den Prop-Wert
  // zurücksetzt. Geändert wird sie nur bei Stufenwechseln des Reglers
  // (mit Abkühlzeit), nicht pro Frame. Obergrenze bleibt wie bisher
  // capabilities.maxDpr bzw. 1 bei „Sparsam".
  // Geräteklasse (deviceTier.ts): Low-End-Profil für A05s-Klasse,
  // bisheriges Profil für 14T-Pro-Klasse/Desktop. Laufzeit-
  // Absenkung nur bei automatischer High-Erkennung, wenn die
  // DPR-Leiter am Boden trotzdem anhaltend langsam bleibt oder
  // die CPU anhaltend über dem Frame-Budget liegt; das Ergebnis
  // wird als gelerntes Tier persistiert (nächster Start direkt
  // richtig, deviceTier.ts).
  const [runtimeDemotionReason, setRuntimeDemotionReason] =
    useState<string | null>(null);
  const activeDeviceTier = runtimeDemotionReason
    ? 'low'
    : capabilities.deviceTier;
  const activeDeviceTierReason =
    runtimeDemotionReason ?? capabilities.deviceTierReason;
  const [adaptiveDpr, setAdaptiveDpr] = useState(() => {
    const caps = getGraphicsCapabilities();
    return initialAdaptiveDpr(
      resolveGraphicsQualityProfile(
        caps,
        useGameStore.getState().highQuality,
      ).maxDpr,
      // Low-End und unsicher erkannte Geräte starten bei 1,0 statt
      // am Deckel (adaptiveQuality.ts/deviceTier.ts).
      caps.deviceTier === 'low' || caps.deviceTierUncertain
        ? 1
        : undefined,
    );
  });
  const handleAdaptiveDprChange = useCallback((dpr: number) => {
    setAdaptiveDpr((previous) => (previous === dpr ? previous : dpr));
  }, []);
  // Start-Tier fürs Perf-Protokoll festhalten (vor jeder Demotion;
  // ein Remount nach der Demotion überschreibt es nicht).
  useEffect(() => {
    if (!perfStats.startDeviceTier) {
      perfStats.startDeviceTier = capabilities.deviceTier;
      perfStats.startDeviceTierReason = capabilities.deviceTierReason;
    }
  }, [capabilities]);
  /**
   * Wirksame Demotion (Perf-Pass 3, Paket C): Der Tier-Wechsel
   * muss die gebaute Szene umbauen, nicht nur das Profil wechseln.
   * Drei Schritte, einmalig pro Sitzung:
   * 1. Capabilities-Cache zentral auf „low" senken
   *    (applyRuntimeTierDemotion) — alle Komponenten, die
   *    getGraphicsCapabilities() direkt lesen, sehen ab jetzt low.
   * 2. Terrain-Cache verwerfen (Segmentzahl ist gebacken).
   * 3. React-State wechseln → die dichte-tragenden Layer remounten
   *    über densityRemountKey (Gebiet+Tier) bzw. key={Tier} und
   *    lesen Dichten/Counts/Detailstufen neu. Charakter, Kamera,
   *    Audio, Save/Store und Spielerposition bleiben gemountet.
   * Kosten: ein einmaliger Umbau-Hitch in der Größenordnung eines
   * Gebietswechsels (StaggeredMount verteilt Sekundär-Layer über
   * 2/4 Frames, AreaSwitchWarmup kompiliert Shader async vor).
   */
  const handleSustainedSlowAtFloor = useCallback((reason?: string) => {
    const demotionReason =
      reason || 'Laufzeit-Absenkung (anhaltend langsam am DPR-Boden)';
    if (!applyRuntimeTierDemotion(demotionReason)) return;
    clearTerrainResourcesForTierChange();
    // Batch-Ergebnisse sind tier-gebunden (Dichte gebacken); der
    // Key enthält das Tier zwar, aber alte Einträge würden nur
    // Speicher halten (Schnittstelle Paket B, staticBatchCache.ts).
    clearStaticBatchCache();
    recordTierTransition(
      perfStats,
      'high',
      'low',
      demotionReason,
      performance.now() / 1000,
    );
    setRuntimeDemotionReason(demotionReason);
  }, []);
  // Anhaltend schnelle High-Sitzung: „high" lernen, damit der
  // nächste Start den unsicheren Start-DPR überspringt. Eine
  // spätere Demotion derselben Sitzung überschreibt es mit low.
  const handleSustainedHighConfirmed = useCallback(() => {
    confirmLearnedHighTier();
  }, []);
  const hoverTargetRef = useRef<PlantingHoverTarget>({
    x: 0,
    z: 0,
    visible: false,
  });

  // Nachbar-Preload (Perf-Pass 4, Paket A): Ersetzt die früheren
  // drei getrennten Idle-Effekte (alle 25 Textur-Kinds, Terrain
  // aller freigeschalteten Gebiete, Chunk-Warmup). Die liefen auf
  // Mobilgeräten praktisch nie (requestIdleCallback-Timeout +
  // Deadline-Guard = endloser Aufschub im Gameplay), also bezahlte
  // der Erstbesuch alles synchron im Mount-Commit. Jetzt lädt
  // AreaPreloadController nur die direkten Nachbarn
  // (areaConnections) in echten Idle-Slices mit Last-Guard;
  // was fehlt, erzeugt die Prepare-Phase gesliced hinter dem Veil
  // (areaPrepare.ts). Kein Duplikat-System daneben.
  const initialCameraPosition = useMemo(
    () =>
      useGameStore.getState().savedCameraPose?.position ??
      CAMERA_PRESETS.overview.position,
    [],
  );

  const qualityProfile = resolveGraphicsQualityProfile(
    { ...capabilities, deviceTier: activeDeviceTier },
    highQuality,
  );
  const shadowsEnabled = capabilities.shadowsEnabled && highQuality;
  const bloomEnabled =
    highQuality && !capabilities.isSoftwareGl && qualityProfile.bloomEnabled;
  // Canvas antialiasing only affects the default framebuffer. While
  // Bloom is active the scene renders into the composer's render
  // target (MSAA samples from the quality profile: 4 + SMAA on
  // desktop/high, 2 on mobile/medium) and the canvas only receives
  // the final fullscreen quad, so canvas MSAA buys nothing but still
  // costs a multisampled default buffer. It is therefore disabled
  // when Bloom is on at startup. gl.antialias is creation-time only:
  // switching to low quality later in the same session used to run
  // without any AA until reload — now PostProcessingEffects keeps an
  // AA-only composer (MSAA 2, no Bloom/grading) for exactly that
  // case. Starting in low quality keeps canvas AA and needs no
  // composer. See docs/performance.md.
  const initialBloomEnabled = useMemo(
    () =>
      useGameStore.getState().highQuality &&
      !capabilities.isSoftwareGl &&
      resolveGraphicsQualityProfile(capabilities, true).bloomEnabled,
    [capabilities],
  );
  // Der Composer läuft bei hoher Qualität immer — im Low-End-
  // Profil ohne Bloom, aber mit Grading + MSAA-2-Target. Vorher
  // hing das Canvas-AA nur am Bloom: Low-End startete mit
  // Canvas-MSAA UND Composer-MSAA (doppelter multisampled
  // Framebuffer, Canvas-AA wirkt nur auf das finale Fullscreen-
  // Quad). Jetzt entscheidet der Composer-Start, nicht Bloom.
  // Start in „Sparsam" (kein Composer) behält Canvas-AA wie
  // bisher; Umschalten auf hohe Qualität nutzt dann den
  // Composer, Umschalten zurück den AA-only-Composer.
  const initialComposerEnabled = useMemo(
    () =>
      useGameStore.getState().highQuality && !capabilities.isSoftwareGl,
    [capabilities],
  );
  const canvasAntialias = capabilities.antialias && !initialComposerEnabled;
  const maxDpr = qualityProfile.maxDpr;
  const shadowMapSize = qualityProfile.shadowMapSize;
  // Composer läuft bei hoher Qualität immer (Low-End: Grading+MSAA
  // ohne Bloom) und als AA-only, wenn in derselben Sitzung von
  // Bloom auf „Sparsam" geschaltet wurde (Canvas ohne MSAA).
  const composerEnabled =
    (highQuality && !capabilities.isSoftwareGl) ||
    (initialBloomEnabled && !highQuality);

  useEffect(() => {
    perfStats.deviceTier = activeDeviceTier;
    perfStats.deviceTierReason = activeDeviceTierReason;
    perfStats.qualityOverride = capabilities.qualityOverride;
    perfStats.qualityOverrideExpiresAt =
      capabilities.qualityOverrideExpiresAt ?? 0;
    perfStats.renderer = capabilities.renderer;
    // Gelerntes Tier steht im (mutierten) Capabilities-Cache;
    // der Effekt läuft bei Tier-Wechsel erneut und liest es frisch.
    perfStats.learnedTier = capabilities.learnedTier ?? '';
    perfStats.learnedTierSource = capabilities.learnedTierSource;
    perfStats.learnedTierExpiresAt =
      capabilities.learnedTierExpiresAt ?? 0;
    perfStats.deviceTierSource = capabilities.deviceTierSource;
  }, [
    activeDeviceTier,
    activeDeviceTierReason,
    capabilities,
    capabilities.qualityOverride,
    capabilities.qualityOverrideExpiresAt,
    capabilities.renderer,
  ]);

  if (!capabilities.webglSupported || contextLost) {
    return (
      <div className="flex h-dvh w-full flex-col items-center justify-center bg-[#1d3b30] px-6 text-center text-[#f6ecd7]">
        <p className="font-display text-xs tracking-[0.2em] text-[#f2c879] uppercase">
          A Garden for You
        </p>
        <h1 className="font-display mt-2 text-2xl font-semibold">
          {!capabilities.webglSupported
            ? '3D-Ansicht gerade blockiert'
            : '3D-Ansicht wurde pausiert'}
        </h1>
        <p className="mt-2 max-w-sm text-sm leading-relaxed text-[#f6ecd7]/85">
          {!capabilities.webglSupported
            ? 'Dein Browser konnte keinen Grafik-Kontext (WebGL) starten. Schließe ein paar offene Tabs oder öffne den Link in Chrome.'
            : 'Der Browser hat die 3D-Ansicht kurz freigegeben. Lade die Seite neu, um den Garten wieder zu öffnen.'}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-5 min-h-[44px] rounded-full bg-[#f2c879] px-5 py-2.5 text-sm font-semibold text-[#26332b] shadow transition hover:bg-[#f7d99a] active:scale-95"
        >
          Seite neu laden
        </button>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="canvas-touch-surface relative h-dvh w-full overflow-hidden"
    >
      <Canvas
        shadows={shadowsEnabled}
        dpr={capabilities.isSoftwareGl ? 1 : adaptiveDpr}
        camera={{
          position: initialCameraPosition,
          fov: 44,
          near: CAMERA_NEAR_OUTDOOR,
          far: 240,
        }}
        gl={{
          antialias: canvasAntialias,
          // Szene rendert opak (Himmel als Hintergrundfarbe/Dome):
          // kein Alpha- und kein Stencil-Buffer nötig – spart
          // Framebuffer-Bandbreite auf Tile-GPUs (Android).
          alpha: false,
          stencil: false,
          powerPreference: capabilities.isMobile
            ? 'default'
            : 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          // 0,95 statt 1,05: Weißflächen bleiben außerhalb der
          // ACES-Schulter (Begründung/Rechnung: lightingCalibration).
          toneMappingExposure: TONE_MAPPING_EXPOSURE,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl }) => {
          gl.shadowMap.enabled = shadowsEnabled;
          // PCFSoftShadowMap existiert in three 0.187 nicht mehr
          // (entfernt in r186): Der Renderer warnte nur und fiel
          // auf PCF zurück. Explizit PCF = bildgleich, ohne
          // Warnung. shadowRadius bleibt damit wirkungslos wie
          // bisher (er galt nur für PCFSoft).
          gl.shadowMap.type = THREE.PCFShadowMap;
          const canvas = gl.domElement;
          canvas.addEventListener('webglcontextlost', (event) => {
            event.preventDefault();
            setContextLost(true);
          });
          canvas.addEventListener('webglcontextrestored', () => {
            setContextLost(false);
          });
        }}
        onPointerMissed={() => {
          const st = useGameStore.getState();
          st.selectPlant(null);
          st.cancelCrossbreed();
          st.closeMemory();
          st.closeCustomMoment();
          st.closeSurprise();
          if (!st.movingDecorationId) {
            st.selectDecoration(null);
          }
        }}
      >
        <SceneEnvironment
          shadowsEnabled={shadowsEnabled}
          shadowMapSize={shadowMapSize}
          shadowRadius={qualityProfile.shadowRadius}
          shadowNormalBias={qualityProfile.shadowNormalBias}
          shadowCameraExtent={qualityProfile.shadowCameraExtent}
        />
        <SkyDome detail={qualityProfile.skyDetail} />
        <PhotoCaptureBridge />
        {/* Konstante Gesamt-Lichtzahl (lightPool.ts): verhindert
            Shader-Rekompilierung bei Weltwechsel/Lampen-Toggles. */}
        <LightPool
          targetPoint={qualityProfile.lightPoolPointTarget}
          targetSpot={qualityProfile.lightPoolSpotTarget}
          enforceBudget={qualityProfile.enforceLightBudget}
        />
        <ShadowUpdateThrottle
          intervalFrames={qualityProfile.shadowUpdateIntervalFrames}
        />
        {/* Schatten-Caster-Budget (shadowBudget.ts): Low voll,
            High nur Safe-Klassen (unsichtbare/falsche Schatten). */}
        <ShadowBudget
          mode={
            !shadowsEnabled
              ? 'off'
              : activeDeviceTier === 'low'
                ? 'low'
                : 'safe'
          }
        />
        <AreaSwitchWarmup densityTier={activeDeviceTier} />
        {/* Nachbar-Gebiete im Idle vorladen (AreaPreloadController). */}
        <AreaPreloadController densityTier={activeDeviceTier} />
        <GardenCamera isSoftwareGl={capabilities.isSoftwareGl} />
        <FirstMeadowTerrain
          key={`terrain-${activeDeviceTier}`}
          hoverTargetRef={hoverTargetRef}
        />
        {/*
          Gebietsspezifische Layer (classification above): keying the
          fragment by currentArea unmounts the previous area's layers
          entirely — hooks, intervals and useFrame subscriptions run
          their cleanups — instead of keeping the layer components
          mounted with internally filtered children. The key also
          carries the device tier (densityRemountKey): a runtime
          demotion remounts the same layers once so baked-in
          densities/counts rebuild at low tier instead of leaving a
          high-density scene in the low profile. Terrain, weather
          and ground effects are keyed by tier for the same reason
          (their densities are read at mount); character, camera,
          audio and pets deliberately stay mounted (position/state).
        */}
        <Fragment key={`${densityRemountKey(currentArea, activeDeviceTier)}-scenery`}>
          {currentArea === 'first-meadow' ? (
            <>
              <GardenPond />
              <GardenPath />
              <GardenBench />
              <MeadowTree />
              <MeadowFoliage />
              <MeadowPerimeterScenery />
              <MeadowPicnicSpot />
              <GardenHouseScene />
            </>
          ) : (
            <DynamicImportBoundary key={`scenery-boundary-${currentArea}`}>
              <Suspense fallback={null}>
                <ExpandedAreasScenery
                  areaId={currentArea}
                  isSoftwareGl={capabilities.isSoftwareGl}
                />
              </Suspense>
            </DynamicImportBoundary>
          )}
          {/*
            Gestaffeltes Mounten (StaggeredMount): Hauptszenerie
            sofort, Interaktions-Layer 1 Frame, Kulissen/Ambient
            2 bzw. 4 Frames später (Perf-Pass 4 A: Interaktions-
            Layer waren Teil des synchronen Mount-Commits; Portal-
            Trigger sind datengetrieben in GardenCharacter3D, die
            Layer selbst nur Darstellung/Klickziele hinter dem Veil).
            Dieselbe Szene am Ende, Arbeit über Frames verteilt.
          */}
          <StaggeredMount delayFrames={1}>
            <AreaPortalsLayer />
            <TeleportWaystonesLayer />
            <GardenPlantsLayer />
            <GardenDecorationsLayer />
            <WorldThemedDecorAndInteractions areaId={currentArea} />
          </StaggeredMount>
          <StaggeredMount delayFrames={2}>
            {currentArea === 'whispering-brook' && <BrookWaterLife />}
            <OuterWorldScenery areaId={currentArea} />
            <HiddenSidePathsLayer areaId={currentArea} />
            <MemorySpotsLayer />
            <CustomMomentsLayer />
            <SurprisesLayer />
          </StaggeredMount>
          <StaggeredMount delayFrames={4}>
            <MagicDetailsLayer areaId={currentArea} />
            <SpecialContentsLayer areaId={currentArea} />
            <HiddenEasterEggsLayer />
            <BotanicalGatherSpotsLayer />
            <WorldAmbientThemedProps areaId={currentArea} />
          </StaggeredMount>
        </Fragment>
        <GardenCharacter3D />
        {/* Second keyed fragment only to preserve the original render order. */}
        <Fragment key={`${densityRemountKey(currentArea, activeDeviceTier)}-habitats`}>
          <StaggeredMount delayFrames={4}>
            <PetHabitatsAndBowls areaId={currentArea} />
          </StaggeredMount>
        </Fragment>
        <GardenPetsLayer />
        <MeadowWildlife />
        <AmbientFauna />
        <WeatherAtmosphere key={`weather-${activeDeviceTier}`} />
        <AtmosphereGroundEffects key={`ground-fx-${activeDeviceTier}`} />
        <AmbientSoundscapeController />
        <PlantingGhostRing hoverTargetRef={hoverTargetRef} />
        <WaterSplashEffects />
        <PostProcessingEffects
          enabled={composerEnabled}
          bloom={bloomEnabled}
          grading={highQuality && !capabilities.isSoftwareGl}
          isMobile={capabilities.isMobile}
          samples={qualityProfile.postSamples}
          smaa={qualityProfile.postSmaa}
          resolutionScale={qualityProfile.postResolutionScale}
        />
        {!capabilities.isSoftwareGl && (
          <AdaptiveDprController
            maxDpr={maxDpr}
            minDpr={qualityProfile.minDpr}
            startDpr={
              activeDeviceTier === 'low' || capabilities.deviceTierUncertain
                ? 1
                : undefined
            }
            onDprChange={handleAdaptiveDprChange}
            onSustainedSlowAtFloor={
              shouldArmTierDemotion(
                capabilities.qualityOverride,
                activeDeviceTier,
              )
                ? handleSustainedSlowAtFloor
                : undefined
            }
            onSustainedHighConfirmed={
              shouldArmTierDemotion(
                capabilities.qualityOverride,
                activeDeviceTier,
              ) && capabilities.isMobile
                ? handleSustainedHighConfirmed
                : undefined
            }
            demotionGraceKey={currentArea}
          />
        )}
        {perfEnabled && <PerfProbe />}
      </Canvas>
      <HerbVisualOverlay
        containerRef={containerRef}
        photoModeActive={photoModeActive}
        photoFilter={photoFilter}
      />
    </div>
  );
}
