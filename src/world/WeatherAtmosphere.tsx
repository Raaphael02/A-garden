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
import { useGameStore } from '../state/useGameStore';
import type { AreaId } from '../storage/saveSchema';
import {
  getEffectiveAtmosphereModes,
  getRainDropMultiplier,
  isWeatherRaining,
} from './atmosphereCatalog';
import { SkyRainbow3D } from './SkyRainbow3D';
import {
  POND_WATER_Y,
  getAreaHeight,
  getNormalizedPondDistance,
} from './terrainMath';

export const weatherRuntimeState = {
  lightningFlash: 0,
};

function getRainFloorY(areaId: AreaId, x: number, z: number): number {
  if (areaId === 'first-meadow' && getNormalizedPondDistance(x, z) < 0.98) {
    return POND_WATER_Y + 0.02;
  }
  if (areaId === 'star-garden' && Math.hypot(x, z) < 2.15) {
    return -0.055;
  }
  return getAreaHeight(areaId, x, z);
}

const MAX_RAIN_DROP_COUNT = 360;
const MAX_RAIN_RIPPLE_COUNT = 40;
const RAIN_AREA_HALF = 15.0;
const RAIN_CEILING = 13.0;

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
  const fadeRef = useRef(0);
  const dummy = useMemo(() => new THREE.Object3D(), []);

  // Lightning state timer
  const lightningCooldownRef = useRef(14.0);
  const lightningFlashStageRef = useRef(0);
  const flashTimerRef = useRef(0);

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
      dropGeometry.dispose();
      dropMaterial.dispose();
      rippleGeometry.dispose();
      rippleMaterial.dispose();
      moteGeometry.dispose();
      moteMaterial.dispose();
      weatherRuntimeState.lightningFlash = 0;
    };
  }, [
    dropGeometry,
    dropMaterial,
    rippleGeometry,
    rippleMaterial,
    moteGeometry,
    moteMaterial,
  ]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.08);
    const elapsed = clock.getElapsedTime();
    const state = useGameStore.getState();
    const { currentArea } = state;
    const { timeOfDay, resolvedWeather } =
      getEffectiveAtmosphereModes(state, elapsed);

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
        window.setTimeout(() => {
          playThunderRumble(0.85);
        }, thunderDelayMs);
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

      // Wind angle: stronger in thunderstorm or heavy rain
      const windAngleZ =
        resolvedWeather === 'thunderstorm' || resolvedWeather === 'heavy-rain'
          ? 0.12 + Math.sin(elapsed * 1.8) * 0.03
          : 0.04;
      const windSpeedX =
        resolvedWeather === 'thunderstorm'
          ? 1.4
          : resolvedWeather === 'heavy-rain'
            ? 0.9
            : 0.35;

      if (rainMesh) {
        rainMesh.visible = activeDropCount > 0;
        rainMesh.count = activeDropCount;
        dropMaterial.opacity = 0.44 * THREE.MathUtils.clamp(fade * 1.2, 0, 1);

        for (let i = 0; i < activeDropCount; i++) {
          const d = drops[i];
          d.y -= d.speed * delta;
          d.x -= delta * windSpeedX;

          if (d.y < d.floorY) {
            d.x = (Math.random() - 0.5) * RAIN_AREA_HALF * 2;
            d.z = (Math.random() - 0.5) * RAIN_AREA_HALF * 2;
            d.floorY = getRainFloorY(currentArea, d.x, d.z);
            d.y = RAIN_CEILING + Math.random() * 2.5;
          }

          dummy.position.set(d.x, d.y, d.z);
          dummy.rotation.set(0, 0, windAngleZ);
          dummy.scale.set(1, d.length * (0.8 + fade * 0.4), 1);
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
            r.x = (Math.random() - 0.5) * 16;
            r.z = (Math.random() - 0.5) * 16;
            r.y = getRainFloorY(currentArea, r.x, r.z) + 0.022;
          }

          const t = r.age / r.duration;
          const scale = (0.28 + t * 2.1) * (1 - t * 0.22);
          dummy.position.set(r.x, r.y, r.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.setScalar(t > 0.92 ? 0.001 : scale);
          dummy.updateMatrix();
          rippleMesh.setMatrixAt(i, dummy.matrix);
        }
        rippleMesh.instanceMatrix.needsUpdate = true;
      }
    }

    if (moteMeshRef.current) {
      const isNightOrDusk = timeOfDay === 'night' || timeOfDay === 'golden';
      const fairWeatherFade = Math.max(0, 1 - fade * 1.5);
      const showMotes = fairWeatherFade > 0.05;
      moteMeshRef.current.visible = showMotes;
      if (!showMotes) return;

      const activeMotes = Math.floor(48 * densityFactor);
      moteMeshRef.current.count = activeMotes;
      moteMaterial.color.set(isNightOrDusk ? '#c8f562' : '#ffefa8');
      moteMaterial.opacity = fairWeatherFade * (isNightOrDusk ? 0.85 : 0.55);

      for (let i = 0; i < activeMotes; i++) {
        const m = motes[i];
        m.x += (Math.sin(elapsed * 0.38 + m.phase) * 0.012 + 0.007) * m.speed;
        m.z += Math.cos(elapsed * 0.3 + m.phase) * 0.01 * m.speed;
        m.y = m.baseY + Math.sin(elapsed * 1.15 + m.phase) * 0.28;

        if (m.x > 14) m.x = -14;
        if (m.x < -14) m.x = 14;
        if (m.z > 14) m.z = -14;
        if (m.z < -14) m.z = 14;

        dummy.position.set(m.x, m.y, m.z);
        const pulse = isNightOrDusk
          ? Math.max(0.25, (Math.sin(elapsed * 3.4 + m.phase * 2) + 1) * 0.5)
          : 0.85;
        dummy.scale.setScalar(pulse * 0.82);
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
        ref={moteMeshRef}
        args={[moteGeometry, moteMaterial, 48]}
        frustumCulled={false}
      />
      {/* Procedural 3D Sky Rainbow appearing during sun showers */}
      <SkyRainbow3D />
    </group>
  );
}
