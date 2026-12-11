/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { characterMotionState } from '../character/characterState';
import { getHerbEffectStrength, useGameStore } from '../state/useGameStore';
import {
  createAtmosphereFrameState,
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
  getAreaFogDistances,
  resolveAtmosphereFrame,
} from './atmosphereCatalog';
import { SKY_HORIZON_HEX } from './SkyDome';
import {
  outdoorBrightnessEnvScale,
  outdoorBrightnessLightScale,
  snapShadowAnchor,
} from './lightingCalibration';
import { weatherRuntimeState } from './WeatherAtmosphere';

const HERB_HORIZON_TINT = new THREE.Color('#eeddc6');
const HERB_SKY_TINT = new THREE.Color('#e4d4f4');
const HERB_SUN_TINT = new THREE.Color('#ffe2b0');
const WARMTH_CANDLE_TINT = new THREE.Color('#ffd3a1');
const WARMTH_MOONLIGHT_TINT = new THREE.Color('#c8dcff');
const WARMTH_ROSE_TINT = new THREE.Color('#f7d0df');
const WARMTH_EMERALD_TINT = new THREE.Color('#c8eedc');

interface SceneEnvironmentProps {
  shadowsEnabled: boolean;
  shadowMapSize?: number;
  shadowRadius?: number;
  shadowNormalBias?: number;
  /** Halbe Kantenlänge des Schatten-Frustums (graphics.ts). */
  shadowCameraExtent?: number;
}

export function SceneEnvironment({
  shadowsEnabled,
  shadowMapSize = 2048,
  shadowRadius = 3.2,
  shadowNormalBias = 0.024,
  shadowCameraExtent = 16,
}: SceneEnvironmentProps) {
  const { gl, scene } = useThree();
  const targetRef = useMemo(() => createAtmosphereFrameState(), []);

  const bgColorRef = useRef<THREE.Color>(null);
  const fogRef = useRef<THREE.Fog>(null);
  const hemiRef = useRef<THREE.HemisphereLight>(null);
  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const rimLightRef = useRef<THREE.DirectionalLight>(null);
  // Geglätteter Sonnen-Offset (wie früher die Positions-Lerp), damit
  // manuelle Tageszeitwechsel die Lichtrichtung nicht springen lassen.
  const sunOffsetRef = useRef(new THREE.Vector3(14, 20, 12));

  useEffect(() => {
    const pmremGenerator = new THREE.PMREMGenerator(gl);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmremGenerator.fromScene(roomEnv, 0.04);
    const previousEnv = scene.environment;

    scene.environment = envTarget.texture;
    // Startwert = Tag-Preset; useFrame lerpt danach pro Tageszeit.
    // RoomEnvironment ist ein heller Studio-Raum – zu hohe Env-
    // Intensität lässt weiße/glatte Flächen unnatürlich aufleuchten
    // (lightingCalibration.ts).
    scene.environmentIntensity = 0.46;

    roomEnv.dispose();
    pmremGenerator.dispose();

    return () => {
      scene.environment = previousEnv;
      envTarget.dispose();
    };
  }, [gl, scene]);

  useEffect(() => {
    const light = keyLightRef.current;
    if (!light) return;
    if (light.shadow.map) {
      light.shadow.map.dispose();
      light.shadow.map = null;
    }
    light.shadow.needsUpdate = true;
  }, [shadowMapSize, shadowsEnabled]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    const blend = Math.min(1, delta * 2.2);
    const elapsed = getAtmosphereElapsedSec();
    const storeState = useGameStore.getState();
    const { rawTimeOfDay, rawWeatherMode, resolvedWeather } =
      getEffectiveAtmosphereModes(storeState, elapsed);

    targetRef.lightningFlash = weatherRuntimeState.lightningFlash;

    resolveAtmosphereFrame(
      rawTimeOfDay,
      rawWeatherMode,
      elapsed,
      targetRef,
      storeState.currentArea,
    );

    const herbNow = Date.now();
    const herbStrength = getHerbEffectStrength(storeState.herbEffect, herbNow);
    if (storeState.herbEffect && herbNow >= storeState.herbEffect.endsAt) {
      storeState.clearHerbEffect();
    }

    if (herbStrength > 0.001) {
      targetRef.horizonColor.lerp(HERB_HORIZON_TINT, herbStrength * 0.24);
      targetRef.hemiSkyColor.lerp(HERB_SKY_TINT, herbStrength * 0.22);
      targetRef.sunColor.lerp(HERB_SUN_TINT, herbStrength * 0.28);
      targetRef.rimColor.lerp(HERB_SKY_TINT, herbStrength * 0.35);
      // Effekt bleibt spürbar, sprengt aber das Weißflächen-Budget nicht.
      targetRef.rimIntensity += herbStrength * 0.16;
      targetRef.envIntensity += herbStrength * 0.08;
    }

    const worldLighting = storeState.worldLighting;
    const rawBrightness = worldLighting?.outdoorBrightness ?? 1.0;
    // Komprimierte Abbildung (lightingCalibration): Maximum ×1,22,
    // damit Weißflächen auch bei 200 % Nutzer-Helligkeit nicht
    // ausbrennen oder über die Bloom-Schwelle laufen.
    const ambientBrightnessScale = outdoorBrightnessLightScale(rawBrightness);
    const warmthKey = worldLighting?.outdoorWarmth ?? 'amber';
    if (warmthKey === 'candle') {
      targetRef.sunColor.lerp(WARMTH_CANDLE_TINT, 0.18);
      targetRef.hemiSkyColor.lerp(WARMTH_CANDLE_TINT, 0.12);
    } else if (warmthKey === 'moonlight') {
      targetRef.sunColor.lerp(WARMTH_MOONLIGHT_TINT, 0.2);
      targetRef.hemiSkyColor.lerp(WARMTH_MOONLIGHT_TINT, 0.14);
    } else if (warmthKey === 'rose') {
      targetRef.sunColor.lerp(WARMTH_ROSE_TINT, 0.16);
      targetRef.rimColor.lerp(WARMTH_ROSE_TINT, 0.18);
    } else if (warmthKey === 'emerald') {
      targetRef.hemiSkyColor.lerp(WARMTH_EMERALD_TINT, 0.14);
      targetRef.rimColor.lerp(WARMTH_EMERALD_TINT, 0.18);
    }

    targetRef.hemiIntensity *= ambientBrightnessScale;
    targetRef.sunIntensity *= ambientBrightnessScale;
    targetRef.envIntensity *= outdoorBrightnessEnvScale(rawBrightness);

    if (bgColorRef.current) {
      bgColorRef.current.lerp(targetRef.horizonColor, blend);
    }

    if (fogRef.current) {
      fogRef.current.color.lerp(targetRef.horizonColor, blend);
      // Nebeldichte trägt die Welt-Identität (Wald/Gewächshaus
      // geschlossener, offene Welten weiter, Sternengarten gekappt).
      const { near: baseNear, far: baseFar } = getAreaFogDistances(
        resolvedWeather,
        storeState.currentArea,
      );
      const targetNear = baseNear * (1 - herbStrength * 0.16);
      const targetFar = baseFar * (1 - herbStrength * 0.08);
      fogRef.current.near = THREE.MathUtils.lerp(
        fogRef.current.near,
        targetNear,
        blend,
      );
      fogRef.current.far = THREE.MathUtils.lerp(
        fogRef.current.far,
        targetFar,
        blend,
      );
    }

    if (hemiRef.current) {
      hemiRef.current.color.lerp(targetRef.hemiSkyColor, blend);
      hemiRef.current.groundColor.lerp(targetRef.hemiGroundColor, blend);
      // Blitz-Boost steckt bereits in targetRef (atmosphereCatalog);
      // hier nicht noch einmal addieren (früher +1,8 obendrauf).
      hemiRef.current.intensity = THREE.MathUtils.lerp(
        hemiRef.current.intensity,
        targetRef.hemiIntensity,
        blend,
      );
    }

    if (keyLightRef.current) {
      // Schatten-Frustum folgt der Spielfigur (auf Texel gesnappt,
      // damit Kanten nicht schwimmen). Engerer Frustum bei gleicher
      // Map-Größe = deutlich schärfere Bodenschatten in der Nähe,
      // wo man sie sieht; ferne Kulissen verlieren nur ihren
      // (kaum sichtbaren) Cast-Schatten, nicht ihre Bodenhaftung
      // (Kontaktschatten/AO bleiben).
      const anchorX = snapShadowAnchor(
        characterMotionState.x,
        shadowCameraExtent,
        shadowMapSize,
      );
      const anchorZ = snapShadowAnchor(
        characterMotionState.z,
        shadowCameraExtent,
        shadowMapSize,
      );
      const light = keyLightRef.current;
      sunOffsetRef.current.lerp(targetRef.sunPosition, blend);
      light.target.position.set(anchorX, 0, anchorZ);
      light.target.updateMatrixWorld();
      light.position.set(
        anchorX + sunOffsetRef.current.x,
        sunOffsetRef.current.y,
        anchorZ + sunOffsetRef.current.z,
      );
      keyLightRef.current.color.lerp(targetRef.sunColor, blend);
      // Blitz-Boost steckt bereits in targetRef (atmosphereCatalog);
      // hier nicht noch einmal addieren (früher +3,4 obendrauf).
      keyLightRef.current.intensity = THREE.MathUtils.lerp(
        keyLightRef.current.intensity,
        targetRef.sunIntensity,
        blend,
      );
    }

    if (rimLightRef.current) {
      rimLightRef.current.color.lerp(targetRef.rimColor, blend);
      rimLightRef.current.intensity = THREE.MathUtils.lerp(
        rimLightRef.current.intensity,
        targetRef.rimIntensity,
        blend,
      );
    }

    scene.environmentIntensity = THREE.MathUtils.lerp(
      scene.environmentIntensity,
      targetRef.envIntensity,
      blend,
    );
  });

  return (
    <>
      <color ref={bgColorRef} attach="background" args={[SKY_HORIZON_HEX]} />
      {/* Startwerte = klares Wetter (atmosphereCatalog), damit der
          erste Frame nicht unter dem alten 32/86-Schleier startet. */}
      <fog ref={fogRef} attach="fog" args={[SKY_HORIZON_HEX, 55, 115]} />

      {/* Sky / earth hemisphere fill */}
      <hemisphereLight ref={hemiRef} args={['#dff0ff', '#7b8c6b', 0.78]} />

      {/* Sun / Moon directional key light */}
      <directionalLight
        ref={keyLightRef}
        position={[14, 20, 12]}
        intensity={1.44}
        color="#fff1d6"
        castShadow={shadowsEnabled}
        shadow-mapSize-width={shadowMapSize}
        shadow-mapSize-height={shadowMapSize}
        shadow-radius={shadowRadius}
        shadow-camera-near={1}
        shadow-camera-far={64}
        shadow-camera-left={-shadowCameraExtent}
        shadow-camera-right={shadowCameraExtent}
        shadow-camera-top={shadowCameraExtent}
        shadow-camera-bottom={-shadowCameraExtent}
        shadow-bias={-0.00025}
        shadow-normalBias={shadowNormalBias}
      />

      {/* Subtle rim light for organic depth */}
      <directionalLight
        ref={rimLightRef}
        position={[-12, 8, -14]}
        intensity={0.3}
        color="#cde7f5"
      />
    </>
  );
}
