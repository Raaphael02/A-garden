/* eslint-disable react-hooks/immutability, react-hooks/purity -- R3F scene component: particle state is created once with cosmetic Math.random (see below) and mutated imperatively in useFrame; the React Compiler is not used. */
// Kosmetischer Zufall: `Math.random` in dieser Datei steuert nur
// Partikelpositionen, Blitz-/Donner-Timing und ähnliche Effekte –
// Wettermodus und Spielmechanik bleiben deterministisch bzw. laufen
// über den seedbaren Zufall in `core/random.ts`.
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { playThunderRumble } from '../audio/gentleSounds';
import { getGraphicsCapabilities } from '../core/graphics';
import { characterMotionState } from '../character/characterState';
import { useGameStore } from '../state/useGameStore';
import type { AreaId } from '../storage/saveSchema';
import {
  createAtmosphereFrameState,
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
  getGroundFogOpacity,
  getGroundFogPuffCount,
  getRainDropMultiplier,
  isWeatherRaining,
  resolveAtmosphereFrame,
} from './atmosphereCatalog';
import { SkyRainbow3D } from './SkyRainbow3D';
import { isShelteredFromRain, wrapFieldCoordinate } from './weatherShelter';
import { getPollenMoteActivity } from './wildlifeActivity';
import { getSharedWindState } from './windSystem';
import {
  getAreaHeight,
  getNormalizedPondDistance,
  getPondWaterY,
  getWhisperingBrookChannelMetrics,
  getWhisperingBrookWaterSurfaceY,
  WHISPERING_BROOK_WATERFALL_POOL,
} from './terrainMath';
import {
  WATER_LEVEL_BASIN_SCALE,
  getScaledWaterLevelOffset,
} from './waterLevel';

export const weatherRuntimeState = {
  lightningFlash: 0,
};

function getRainFloorY(areaId: AreaId, x: number, z: number): number {
  if (areaId === 'first-meadow' && getNormalizedPondDistance(x, z) < 0.98) {
    return getPondWaterY() + 0.02;
  }
  if (
    areaId === 'whispering-brook' &&
    (getWhisperingBrookChannelMetrics(x, z).distFromCenter < 1.35 ||
      Math.hypot(
        x - WHISPERING_BROOK_WATERFALL_POOL.x,
        z - WHISPERING_BROOK_WATERFALL_POOL.z,
      ) < 2.9)
  ) {
    return getWhisperingBrookWaterSurfaceY(x, z) + 0.02;
  }
  if (areaId === 'star-garden' && Math.hypot(x, z) < 2.15) {
    return -0.055 + getScaledWaterLevelOffset(WATER_LEVEL_BASIN_SCALE);
  }
  return getAreaHeight(areaId, x, z);
}

const MAX_RAIN_DROP_COUNT = 360;
const MAX_RAIN_RIPPLE_COUNT = 40;
const RAIN_AREA_HALF = 15.0;
const RAIN_CEILING = 13.0;
const MAX_GROUND_FOG_PUFFS = 36;
const GROUND_FOG_FIELD_HALF = 16.0;

interface DropState {
  x: number;
  y: number;
  z: number;
  speed: number;
  length: number;
  floorY: number;
}

interface RippleState {
  x: number;
  y: number;
  z: number;
  age: number;
  duration: number;
}

interface GroundFogPuffState {
  x: number;
  z: number;
  scaleX: number;
  scaleZ: number;
  phase: number;
  driftSpeed: number;
}

interface MoteState {
  x: number;
  y: number;
  z: number;
  baseY: number;
  phase: number;
  speed: number;
}

export function WeatherAtmosphere() {
  const capabilities = useMemo(() => getGraphicsCapabilities(), []);
  const rainMeshRef = useRef<THREE.InstancedMesh>(null);
  const rippleMeshRef = useRef<THREE.InstancedMesh>(null);
  const moteMeshRef = useRef<THREE.InstancedMesh>(null);
  const groundFogMeshRef = useRef<THREE.InstancedMesh>(null);
  const groundFogFadeRef = useRef(0);
  const atmosphereTarget = useMemo(() => createAtmosphereFrameState(), []);
  const fadeRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  // Lightning state timer
  const lightningCooldownRef = useRef(14.0);
  const lightningFlashStageRef = useRef(0);
  const flashTimerRef = useRef(0);
  const thunderTimeoutsRef = useRef<number[]>([]);

  const dropGeometry = useMemo(() => {
    return new THREE.CylinderGeometry(0.007, 0.0035, 0.44, 4, 1, true);
  }, []);

  const dropMaterial = useMemo(() => {
    return new THREE.MeshBasicMaterial({
      color: '#dceef7',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
  }, []);

  const rippleGeometry = useMemo(() => {
    const geom = new THREE.RingGeometry(0.04, 0.065, 16);
    geom.rotateX(-Math.PI / 2);
    return geom;
  }, []);

  const rippleMaterial = useMemo(() => {
    return new THREE.MeshBasicMaterial({
      color: '#dff2fa',
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
  }, []);

  const moteGeometry = useMemo(() => new THREE.SphereGeometry(0.038, 8, 6), []);
  const moteMaterial = useMemo(() => {
    return new THREE.MeshBasicMaterial({
      color: '#fff3af',
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
  }, []);

  const groundFogGeometry = useMemo(
    () => new THREE.SphereGeometry(1, 12, 8),
    [],
  );
  const groundFogMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#dfe9ea',
        transparent: true,
        opacity: 0,
        depthWrite: false,
      }),
    [],
  );

  const groundFogPuffs = useMemo<GroundFogPuffState[]>(() => {
    const arr: GroundFogPuffState[] = [];
    for (let i = 0; i < MAX_GROUND_FOG_PUFFS; i++) {
      arr.push({
        x: (Math.random() - 0.5) * GROUND_FOG_FIELD_HALF * 2,
        z: (Math.random() - 0.5) * GROUND_FOG_FIELD_HALF * 2,
        scaleX: 2.0 + Math.random() * 2.4,
        scaleZ: 1.3 + Math.random() * 1.5,
        phase: Math.random() * Math.PI * 2,
        driftSpeed: 0.05 + Math.random() * 0.09,
      });
    }
    return arr;
  }, []);

  const motes = useMemo<MoteState[]>(() => {
    const arr: MoteState[] = [];
    for (let i = 0; i < 48; i++) {
      const x = (Math.random() - 0.5) * 24;
      const z = (Math.random() - 0.5) * 24;
      const floorY = getRainFloorY('first-meadow', x, z);
      const baseY = floorY + 0.45 + Math.random() * 2.6;
      arr.push({
        x,
        y: baseY,
        z,
        baseY,
        phase: Math.random() * Math.PI * 2,
        speed: 0.25 + Math.random() * 0.35,
      });
    }
    return arr;
  }, []);

  const drops = useMemo<DropState[]>(() => {
    const arr: DropState[] = [];
    for (let i = 0; i < MAX_RAIN_DROP_COUNT; i++) {
      const x = (Math.random() - 0.5) * RAIN_AREA_HALF * 2;
      const z = (Math.random() - 0.5) * RAIN_AREA_HALF * 2;
      const floorY = getRainFloorY('first-meadow', x, z);
      arr.push({
        x,
        y: floorY + Math.random() * RAIN_CEILING,
        z,
        speed: 8.8 + Math.random() * 4.2,
        length: 0.75 + Math.random() * 0.5,
        floorY,
      });
    }
    return arr;
  }, []);

  const ripples = useMemo<RippleState[]>(() => {
    const arr: RippleState[] = [];
    for (let i = 0; i < MAX_RAIN_RIPPLE_COUNT; i++) {
      const x = (Math.random() - 0.5) * 16;
      const z = (Math.random() - 0.5) * 16;
      const y = getRainFloorY('first-meadow', x, z) + 0.02;
      arr.push({
        x,
        y,
        z,
        age: Math.random() * 0.65,
        duration: 0.45 + Math.random() * 0.3,
      });
    }
    return arr;
  }, []);

  useEffect(() => {
    return () => {
      thunderTimeoutsRef.current.forEach((id) => window.clearTimeout(id));
      thunderTimeoutsRef.current = [];
      dropGeometry.dispose();
      dropMaterial.dispose();
      rippleGeometry.dispose();
      rippleMaterial.dispose();
      moteGeometry.dispose();
      moteMaterial.dispose();
      groundFogGeometry.dispose();
      groundFogMaterial.dispose();
      weatherRuntimeState.lightningFlash = 0;
    };
  }, [
    dropGeometry,
    dropMaterial,
    rippleGeometry,
    rippleMaterial,
    moteGeometry,
    moteMaterial,
    groundFogGeometry,
    groundFogMaterial,
  ]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.08);
    const elapsed = clock.getElapsedTime();
    const state = useGameStore.getState();
    const { currentArea } = state;
    const atmosphereElapsed = getAtmosphereElapsedSec();
    const { rawTimeOfDay, rawWeatherMode, resolvedTimeOfDay, resolvedWeather } =
      getEffectiveAtmosphereModes(state, atmosphereElapsed);
    resolveAtmosphereFrame(
      rawTimeOfDay,
      rawWeatherMode,
      atmosphereElapsed,
      atmosphereTarget,
      currentArea,
    );

    const isRaining = isWeatherRaining(resolvedWeather);
    const rainMultiplier = getRainDropMultiplier(resolvedWeather);

    // Smoothly damp rain visibility fade
    fadeRef.current = THREE.MathUtils.damp(
      fadeRef.current,
      isRaining ? rainMultiplier : 0,
      2.8,
      delta,
    );

    // --- Dynamic Lightning & Thunder for Thunderstorm ---
    if (resolvedWeather === 'thunderstorm') {
      lightningCooldownRef.current -= delta;
      if (lightningCooldownRef.current <= 0) {
        // Trigger multi-stage lightning flash
        lightningCooldownRef.current = 14 + Math.random() * 12;
        lightningFlashStageRef.current = 1;
        flashTimerRef.current = 0.05;
        weatherRuntimeState.lightningFlash = 1.0;

        // Schedule delayed thunder rumble (audio wave arrives after light speed delay)
        const thunderDelayMs = 450 + Math.random() * 400;
        const timeoutId = window.setTimeout(() => {
          thunderTimeoutsRef.current = thunderTimeoutsRef.current.filter(
            (id) => id !== timeoutId,
          );
          playThunderRumble(0.85);
        }, thunderDelayMs);
        thunderTimeoutsRef.current.push(timeoutId);
      }

      // Handle multi-flash flicker arc
      if (lightningFlashStageRef.current > 0) {
        flashTimerRef.current -= delta;
        if (flashTimerRef.current <= 0) {
          if (lightningFlashStageRef.current === 1) {
            // Brief dip between double flash
            lightningFlashStageRef.current = 2;
            flashTimerRef.current = 0.04;
            weatherRuntimeState.lightningFlash = 0.25;
          } else if (lightningFlashStageRef.current === 2) {
            // Second bright pulse
            lightningFlashStageRef.current = 3;
            flashTimerRef.current = 0.12;
            weatherRuntimeState.lightningFlash = 0.9;
          } else {
            // Fade out
            lightningFlashStageRef.current = 0;
          }
        }
      }
    } else {
      lightningCooldownRef.current = 12;
      lightningFlashStageRef.current = 0;
    }

    // Damp down lightning flash
    weatherRuntimeState.lightningFlash = THREE.MathUtils.damp(
      weatherRuntimeState.lightningFlash,
      0,
      12,
      delta,
    );

    const fade = fadeRef.current;
    const rainMesh = rainMeshRef.current;
    const rippleMesh = rippleMeshRef.current;
    const densityFactor =
      capabilities.isMobile || !state.highQuality ? 0.62 : 1.0;

    if (fade < 0.01) {
      if (rainMesh) rainMesh.visible = false;
      if (rippleMesh) rippleMesh.visible = false;
    } else {
      const activeDropCount = Math.floor(
        MAX_RAIN_DROP_COUNT * Math.min(1.0, fade) * densityFactor,
      );
      const activeRippleCount = Math.floor(
        MAX_RAIN_RIPPLE_COUNT * Math.min(1.0, fade) * densityFactor,
      );

      // Schrägstellung/Drift aus dem zentralen Windsystem.
      const wind = getSharedWindState(resolvedWeather, atmosphereElapsed);
      const windAngleZ = -wind.vectorX * wind.rainSlantRad;
      const windAngleX = wind.vectorZ * wind.rainSlantRad;

      if (rainMesh) {
        rainMesh.visible = activeDropCount > 0;
        rainMesh.count = activeDropCount;
        dropMaterial.opacity = 0.44 * THREE.MathUtils.clamp(fade * 1.2, 0, 1);

        for (let i = 0; i < activeDropCount; i++) {
          const d = drops[i];
          d.y -= d.speed * delta;
          d.x += wind.vectorX * wind.rainDriftSpeed * delta;
          d.z += wind.vectorZ * wind.rainDriftSpeed * delta;

          // Regenfeld folgt der Spielfigur, nicht dem Ursprung.
          const centerX = characterMotionState.x;
          const centerZ = characterMotionState.z;
          const farFromPlayer =
            Math.abs(d.x - centerX) > RAIN_AREA_HALF + 3 ||
            Math.abs(d.z - centerZ) > RAIN_AREA_HALF + 3;
          if (d.y < d.floorY || farFromPlayer) {
            d.x = centerX + (Math.random() - 0.5) * RAIN_AREA_HALF * 2;
            d.z = centerZ + (Math.random() - 0.5) * RAIN_AREA_HALF * 2;
            d.floorY = getRainFloorY(currentArea, d.x, d.z);
            d.y =
              d.floorY + RAIN_CEILING * (0.55 + Math.random() * 0.65);
          }

          dummy.position.set(d.x, d.y, d.z);
          dummy.rotation.set(windAngleX, 0, windAngleZ);
          if (isShelteredFromRain(currentArea, d.x, d.z)) {
            // Kein Regen durch Haus-/Gewächshausdach.
            dummy.scale.setScalar(0.001);
          } else {
            dummy.scale.set(1, d.length * (0.8 + fade * 0.4), 1);
          }
          dummy.updateMatrix();
          rainMesh.setMatrixAt(i, dummy.matrix);
        }
        rainMesh.instanceMatrix.needsUpdate = true;
      }

      if (rippleMesh) {
        rippleMesh.visible = activeRippleCount > 0;
        rippleMesh.count = activeRippleCount;
        rippleMaterial.opacity = 0.32 * THREE.MathUtils.clamp(fade * 1.1, 0, 1);

        for (let i = 0; i < activeRippleCount; i++) {
          const r = ripples[i];
          r.age += delta;
          if (r.age >= r.duration) {
            r.age = 0;
            r.x =
              characterMotionState.x + (Math.random() - 0.5) * 16;
            r.z =
              characterMotionState.z + (Math.random() - 0.5) * 16;
            r.y = getRainFloorY(currentArea, r.x, r.z) + 0.022;
          }

          const t = r.age / r.duration;
          const scale = (0.28 + t * 2.1) * (1 - t * 0.22);
          dummy.position.set(r.x, r.y, r.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(
            t > 0.92 || isShelteredFromRain(currentArea, r.x, r.z)
              ? 0.001
              : scale,
          );
          dummy.updateMatrix();
          rippleMesh.setMatrixAt(i, dummy.matrix);
        }
        rippleMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // --- Bodennebel: fogFactor steuert Dichte/Deckkraft der Schicht ---
    groundFogFadeRef.current = THREE.MathUtils.damp(
      groundFogFadeRef.current,
      atmosphereTarget.fogFactor,
      1.6,
      delta,
    );
    const fogMesh = groundFogMeshRef.current;
    if (fogMesh) {
      const fogFade = groundFogFadeRef.current;
      const activePuffs = getGroundFogPuffCount(
        fogFade,
        Math.floor(MAX_GROUND_FOG_PUFFS * densityFactor),
      );
      fogMesh.visible = activePuffs > 0;
      if (activePuffs > 0) {
        fogMesh.count = activePuffs;
        groundFogMaterial.opacity = getGroundFogOpacity(fogFade);
        groundFogMaterial.color.copy(atmosphereTarget.groundHazeColor);
        const fogWind = getSharedWindState(
          resolvedWeather,
          atmosphereElapsed,
        );
        const centerX = characterMotionState.x;
        const centerZ = characterMotionState.z;
        for (let i = 0; i < activePuffs; i++) {
          const puff = groundFogPuffs[i];
          puff.x +=
            (puff.driftSpeed + fogWind.vectorX * fogWind.strength * 0.35) *
            delta;
          puff.z += fogWind.vectorZ * fogWind.strength * 0.35 * delta;
          // Feld folgt der Spielfigur: Schwaden am Rand auf die
          // gegenüberliegende Seite wrappen statt am Ursprung zu kleben.
          puff.x = wrapFieldCoordinate(puff.x, centerX, GROUND_FOG_FIELD_HALF);
          puff.z = wrapFieldCoordinate(puff.z, centerZ, GROUND_FOG_FIELD_HALF);
          const floorY = getRainFloorY(currentArea, puff.x, puff.z);
          const breathe =
            1 + Math.sin(elapsed * 0.22 + puff.phase) * 0.12;
          dummy.position.set(puff.x, floorY + 0.22, puff.z);
          dummy.rotation.set(0, puff.phase, 0);
          if (isShelteredFromRain(currentArea, puff.x, puff.z)) {
            dummy.scale.setScalar(0.001);
          } else {
            dummy.scale.set(
              puff.scaleX * breathe,
              0.32 + fogFade * 0.22,
              puff.scaleZ * breathe,
            );
          }
          dummy.updateMatrix();
          fogMesh.setMatrixAt(i, dummy.matrix);
        }
        fogMesh.instanceMatrix.needsUpdate = true;
      }
    }

    if (moteMeshRef.current) {
      // Pollen-/Staub-Motes sind Wetter-Partikel für Tag/Abend; nachts
      // übernehmen die echten Glühwürmchen (MeadowWildlife/Secret Grove).
      const pollenFade =
        getPollenMoteActivity(resolvedTimeOfDay, resolvedWeather) *
        Math.max(0, 1 - fade * 1.5);
      const showMotes = pollenFade > 0.05;
      moteMeshRef.current.visible = showMotes;
      if (!showMotes) return;

      const activeMotes = Math.floor(48 * densityFactor);
      moteMeshRef.current.count = activeMotes;
      moteMaterial.color.set('#ffefa8');
      moteMaterial.opacity = pollenFade * 0.55;

      for (let i = 0; i < activeMotes; i++) {
        const m = motes[i];
        m.x += (Math.sin(elapsed * 0.38 + m.phase) * 0.012 + 0.007) * m.speed;
        m.z += Math.cos(elapsed * 0.3 + m.phase) * 0.01 * m.speed;
        m.y = m.baseY + Math.sin(elapsed * 1.15 + m.phase) * 0.28;

        m.x = wrapFieldCoordinate(m.x, characterMotionState.x, 14);
        m.z = wrapFieldCoordinate(m.z, characterMotionState.z, 14);

        dummy.position.set(m.x, m.y, m.z);
        dummy.scale.setScalar(0.7);
        dummy.updateMatrix();
        moteMeshRef.current.setMatrixAt(i, dummy.matrix);
      }
      moteMeshRef.current.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      <instancedMesh
        ref={rainMeshRef}
        args={[dropGeometry, dropMaterial, MAX_RAIN_DROP_COUNT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={rippleMeshRef}
        args={[rippleGeometry, rippleMaterial, MAX_RAIN_RIPPLE_COUNT]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={groundFogMeshRef}
        args={[groundFogGeometry, groundFogMaterial, MAX_GROUND_FOG_PUFFS]}
        frustumCulled={false}
        renderOrder={3}
      />
      <instancedMesh
        ref={moteMeshRef}
        args={[moteGeometry, moteMaterial, 48]}
        frustumCulled={false}
      />
      {/* Procedural 3D Sky Rainbow appearing during sun showers */}
      <SkyRainbow3D />
    </group>
  );
}
