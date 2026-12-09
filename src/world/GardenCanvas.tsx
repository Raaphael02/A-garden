import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { getGraphicsCapabilities } from '../core/graphics';
import { CAMERA_PRESETS } from '../camera/cameraPresets';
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
import { MeadowWildlife } from './MeadowWildlife';
import { CustomMomentsLayer } from './props/CustomMomentsLayer';
import { MemorySpotsLayer } from './props/MemorySpotsLayer';
import { SurprisesLayer } from './props/SurprisesLayer';
import { WeatherAtmosphere } from './WeatherAtmosphere';
import { OuterWorldScenery } from './OuterWorldScenery';
import { GardenCharacter3D } from '../character/GardenCharacter3D';
import { GardenPetsLayer } from './GardenPetsLayer';
import { GardenHouseScene } from './GardenHouseScene';
import { AreaPortalsLayer } from './AreaPortalsLayer';
import { TeleportWaystonesLayer } from './TeleportWaystonesLayer';
import { HiddenEasterEggsLayer } from './props/HiddenEasterEggsLayer';
import { BotanicalGatherSpotsLayer } from './props/BotanicalGatherSpotsLayer';
import { WorldThemedDecorAndInteractions } from './props/WorldThemedDecorAndInteractions';
import { WorldAmbientThemedProps } from './props/WorldAmbientThemedProps';
import { PetHabitatsAndBowls } from './props/PetHabitatsAndBowls';
import { AmbientSoundscapeController } from './AmbientSoundscapeController';
import { PostProcessingEffects } from './PostProcessingEffects';

/**
 * The expanded regions are by far the largest scenery modules. Loading them
 * only after leaving the first meadow keeps the initial bundle focused on
 * the area that is actually visible at startup.
 */
const ExpandedAreasScenery = lazy(async () => {
  const module = await import('./areas/ExpandedAreasScenery');
  return { default: module.ExpandedAreasScenery };
});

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
    return () => {
      window.clearInterval(timer);
      const container = containerRef.current;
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

export function GardenCanvas() {
  const [contextLost, setContextLost] = useState(false);
  const capabilities = useMemo(() => getGraphicsCapabilities(), []);
  const highQuality = useGameStore((state) => state.highQuality);
  const currentArea = useGameStore((state) => state.currentArea);
  const photoModeActive = useGameStore((state) => state.photoModeActive);
  const photoFilter = useGameStore((state) => state.photoFilter);
  const containerRef = useRef<HTMLDivElement>(null);
  const hoverTargetRef = useRef<PlantingHoverTarget>({
    x: 0,
    z: 0,
    visible: false,
  });

  const initialCameraPosition = useMemo(
    () =>
      useGameStore.getState().savedCameraPose?.position ??
      CAMERA_PRESETS.overview.position,
    [],
  );

  const shadowsEnabled = capabilities.shadowsEnabled && highQuality;
  const maxDpr = highQuality ? capabilities.maxDpr : 1;
  const shadowMapSize = highQuality
    ? capabilities.shadowMapSize
    : Math.min(1024, capabilities.shadowMapSize);

  if (contextLost) {
    return (
      <div className="flex h-dvh w-full flex-col items-center justify-center bg-[#dcebe6] px-6 text-center text-[#26332b]">
        <h1 className="font-display text-2xl font-semibold">A Garden for You</h1>
        <p className="mt-2 max-w-sm text-sm text-[#4a5d51]">
          Die 3D-Ansicht wurde pausiert. Bitte lade die Seite kurz neu, um den Garten wieder zu öffnen.
        </p>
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
        dpr={capabilities.isSoftwareGl ? 1 : [1, maxDpr]}
        camera={{ position: initialCameraPosition, fov: 44, near: 0.2, far: 240 }}
        gl={{
          antialias: capabilities.antialias,
          powerPreference: 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.05,
          outputColorSpace: THREE.SRGBColorSpace,
        }}
        onCreated={({ gl }) => {
          gl.shadowMap.enabled = shadowsEnabled;
          gl.shadowMap.type = THREE.PCFSoftShadowMap;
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
        />
        <SkyDome />
        <PhotoCaptureBridge />
        <GardenCamera isSoftwareGl={capabilities.isSoftwareGl} />
        <FirstMeadowTerrain hoverTargetRef={hoverTargetRef} />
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
          <Suspense fallback={null}>
            <ExpandedAreasScenery
              areaId={currentArea}
              isSoftwareGl={capabilities.isSoftwareGl}
            />
          </Suspense>
        )}
        <OuterWorldScenery areaId={currentArea} />
        <AreaPortalsLayer />
        <TeleportWaystonesLayer />
        <MemorySpotsLayer />
        <GardenPlantsLayer />
        <GardenDecorationsLayer />
        <CustomMomentsLayer />
        <SurprisesLayer />
        <HiddenEasterEggsLayer />
        <BotanicalGatherSpotsLayer />
        <WorldThemedDecorAndInteractions areaId={currentArea} />
        <WorldAmbientThemedProps areaId={currentArea} />
        <GardenCharacter3D />
        <PetHabitatsAndBowls areaId={currentArea} />
        <GardenPetsLayer />
        <MeadowWildlife />
        <WeatherAtmosphere />
        <AmbientSoundscapeController />
        <PlantingGhostRing hoverTargetRef={hoverTargetRef} />
        <WaterSplashEffects />
        <PostProcessingEffects
          enabled={highQuality && !capabilities.isSoftwareGl}
          isMobile={capabilities.isMobile}
        />
      </Canvas>
      <HerbVisualOverlay
        containerRef={containerRef}
        photoModeActive={photoModeActive}
        photoFilter={photoFilter}
      />
    </div>
  );
}
