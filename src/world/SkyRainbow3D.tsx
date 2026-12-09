/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../state/useGameStore';
import {
  createAtmosphereFrameState,
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
  resolveAtmosphereFrame,
} from './atmosphereCatalog';

/**
 * Procedural 3D Sky Rainbow appearing naturally when sun and rain/moisture coincide.
 * Smoothly arches opposite the sun direction and dissolves when clouds or night take over.
 */
export function SkyRainbow3D() {
  const meshRef = useRef<THREE.Mesh>(null);
  const opacityRef = useRef(0);
  const targetAtmosphere = useMemo(() => createAtmosphereFrameState(), []);

  const geometry = useMemo(() => {
    // Half-ring arch spanning across the distant sky
    const innerRadius = 43.5;
    const outerRadius = 49.5;
    const geom = new THREE.RingGeometry(
      innerRadius,
      outerRadius,
      64,
      12,
      Math.PI * 0.03,
      Math.PI * 0.94,
    );
    return geom;
  }, []);

  const material = useMemo(() => {
    return new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uOpacity: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          vec4 worldPos = modelMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        varying vec2 vUv;

        vec3 getSpectrumColor(float t) {
          // t: 0.0 = inner violet, 1.0 = outer red
          vec3 cViolet = vec3(0.55, 0.28, 0.88);
          vec3 cBlue   = vec3(0.22, 0.46, 0.95);
          vec3 cCyan   = vec3(0.20, 0.82, 0.85);
          vec3 cGreen  = vec3(0.32, 0.86, 0.45);
          vec3 cYellow = vec3(0.98, 0.88, 0.28);
          vec3 cOrange = vec3(0.98, 0.54, 0.18);
          vec3 cRed    = vec3(0.96, 0.26, 0.26);

          if (t < 0.16) return mix(cViolet, cBlue, t / 0.16);
          if (t < 0.33) return mix(cBlue, cCyan, (t - 0.16) / 0.17);
          if (t < 0.50) return mix(cCyan, cGreen, (t - 0.33) / 0.17);
          if (t < 0.67) return mix(cGreen, cYellow, (t - 0.50) / 0.17);
          if (t < 0.84) return mix(cYellow, cOrange, (t - 0.67) / 0.17);
          return mix(cOrange, cRed, (t - 0.84) / 0.16);
        }

        void main() {
          float radial = clamp(vUv.y, 0.0, 1.0);
          float arch = clamp(vUv.x, 0.0, 1.0);

          // Soft bell curve on inner/outer borders
          float radialEnvelope = sin(radial * 3.14159265);
          radialEnvelope = pow(radialEnvelope, 1.35);

          // Soft ground fade at both ends of the rainbow arch
          float archEnvelope = sin(arch * 3.14159265);
          archEnvelope = smoothstep(0.02, 0.22, archEnvelope);

          float alpha = radialEnvelope * archEnvelope * uOpacity * 0.44;
          if (alpha < 0.002) discard;

          vec3 color = getSpectrumColor(radial);
          gl_FragColor = vec4(color, alpha);
        }
      `,
    });
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    const state = useGameStore.getState();
    const elapsed = getAtmosphereElapsedSec();
    const { rawTimeOfDay, rawWeatherMode, resolvedWeather } =
      getEffectiveAtmosphereModes(state, elapsed);

    resolveAtmosphereFrame(rawTimeOfDay, rawWeatherMode, elapsed, targetAtmosphere);

    // Rainbow forms when:
    // 1. Daylight/sun is present (not dark night)
    // 2. Rain or moisture is present in the air
    // Especially prominent during 'light-rain' and clearing summer showers
    const sunIntensity = targetAtmosphere.sunIntensity;
    const isNight = targetAtmosphere.starIntensity > 0.5;
    const rainFactor = targetAtmosphere.rainFactor;

    let targetOpacity = 0.0;
    if (!isNight && sunIntensity > 0.42 && rainFactor > 0.08) {
      if (resolvedWeather === 'light-rain') {
        targetOpacity = 0.95;
      } else if (resolvedWeather === 'rain' && sunIntensity > 0.55) {
        targetOpacity = 0.62;
      } else if (rawWeatherMode === 'auto' && targetAtmosphere.rainbowFactor > 0.1) {
        targetOpacity = targetAtmosphere.rainbowFactor * 0.88;
      }
    }

    // Smooth organic fade in & fade out
    opacityRef.current = THREE.MathUtils.damp(
      opacityRef.current,
      targetOpacity,
      1.15,
      delta,
    );

    const mesh = meshRef.current;
    if (!mesh) return;

    if (opacityRef.current < 0.005) {
      mesh.visible = false;
      return;
    }

    mesh.visible = true;
    material.uniforms.uOpacity.value = opacityRef.current;

    // Place the rainbow arch directly opposite the sun's azimuth
    const sunDir = targetAtmosphere.sunDirection;
    const antiSunYaw = Math.atan2(-sunDir.x, -sunDir.z);
    mesh.rotation.y = antiSunYaw;
  });

  return (
    <mesh
      ref={meshRef}
      geometry={geometry}
      material={material}
      position={[0, 1.2, 0]}
      rotation={[0, 0, 0]}
      renderOrder={15}
    />
  );
}
