/* eslint-disable react-hooks/immutability -- R3F: Shader-Uniforms werden imperativ pro Frame gesetzt. */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  getGraphicsCapabilities,
  resolveGraphicsQualityProfile,
} from '../../core/graphics';
import { useGameStore } from '../../state/useGameStore';
import { getAtmosphereElapsedSec } from '../atmosphereCatalog';
import { resolveWindForStoreState } from '../windSystem';
import {
  buildSprayMistAttributes,
  sprayMistParticleBudget,
} from './sprayMist';

const VERTEX = /* glsl */ `
attribute vec4 aSeed;   // Phase, Radius(m), Lebensdauer(s), Austritt(m/s)
attribute vec2 aSpread; // Kegel-Streuung (x,z)
uniform float uTime;
uniform float uIntensity;
uniform vec2 uWind;
uniform float uPointScale;
varying float vAlpha;
varying float vGlint;
void main() {
  float phase = aSeed.x;
  float radius = aSeed.y;
  float lifetime = aSeed.z;
  float exitSpeed = aSeed.w;
  float life = fract(uTime / lifetime + phase);
  float age = life * lifetime;
  // Feine Tropfen (kleiner Radius) folgen der Luft, grobe fallen.
  float fineness = 1.0 - clamp((radius - 0.0022) / 0.014, 0.0, 1.0);

  vec3 pos = position;
  // Ausbreitung aus dem Düsenkegel, anfangs schnell, dann träge.
  float spreadDist = (0.10 + 0.62 * pow(life, 0.65)) * (0.55 + 0.45 * fineness);
  pos.x += aSpread.x * spreadDist;
  pos.z += aSpread.y * spreadDist;
  // Austritt abwärts, stark abgebremst; danach langsames Absinken,
  // feine Tropfen fast schwebend mit leichtem Auftrieb am Anfang.
  float exitDrop = exitSpeed * (1.0 - exp(-1.7 * age)) / 1.7;
  float sink = mix(0.30, 0.055, fineness) * pow(age, 1.25);
  float buoyancy = fineness * 0.05 * sin(min(age * 1.4, 3.14159));
  pos.y += -exitDrop - sink + buoyancy;
  // Sanfte Turbulenz + Winddrift (im Gewächshaus gedämpft über uWind).
  float turb = 0.035 * life;
  pos.x += sin(uTime * 0.6 + phase * 39.0 + pos.y * 3.1) * turb;
  pos.z += cos(uTime * 0.5 + phase * 47.0 + pos.y * 2.7) * turb;
  pos.xz += uWind * life * life * (0.35 + 0.65 * fineness);

  float fadeIn = smoothstep(0.0, 0.12, life);
  float fadeOut = pow(1.0 - smoothstep(0.55, 1.0, life), 1.6);
  vAlpha = fadeIn * fadeOut * uIntensity;
  // Lichtstreuung: seltene kurze Glanzpunkte auf einzelnen Tropfen.
  vGlint = pow(0.5 + 0.5 * sin(uTime * 2.6 + phase * 91.0), 10.0);

  vec4 mv = modelViewMatrix * vec4(pos, 1.0);
  // Tropfen wachsen optisch leicht, während sie sich verteilen.
  float worldDiameter = radius * 2.0 * (1.0 + life * 2.4);
  gl_PointSize = clamp(worldDiameter * uPointScale / max(0.35, -mv.z), 1.0, 42.0);
  gl_Position = projectionMatrix * mv;
}
`;

const FRAGMENT = /* glsl */ `
precision mediump float;
varying float vAlpha;
varying float vGlint;
void main() {
  vec2 uv = gl_PointCoord - 0.5;
  float d = length(uv) * 2.0;
  // Weiche Kante (kein harter Partikelkreis) + dichterer Kern.
  float soft = smoothstep(1.0, 0.12, d);
  float core = smoothstep(0.5, 0.0, d);
  vec3 color = mix(vec3(0.78, 0.90, 0.96), vec3(1.0), core * 0.55 + vGlint * 0.45);
  float alpha = vAlpha * (soft * 0.13 + core * 0.34 + vGlint * soft * 0.20);
  if (alpha < 0.003) discard;
  gl_FragColor = vec4(color, alpha);
}
`;

/**
 * Feines Sprühnebel-Tröpfchenfeld des Gewächshaus-Nebelventils.
 * Ein Draw-Call, Bewegung komplett im Vertex-Shader, Budget je
 * Qualitätsstufe (siehe sprayMist.ts). Ersetzt das frühere
 * Halo-Sprite, das wie eine künstliche Rauchwolke wirkte.
 */
export function SprayMistParticles({ active }: { active: boolean }) {
  const highQuality = useGameStore((s) => s.highQuality);
  const size = useThree((s) => s.size);
  const pointsRef = useRef<THREE.Points>(null);
  const intensityRef = useRef(0);

  const budget = useMemo(
    () =>
      sprayMistParticleBudget(
        resolveGraphicsQualityProfile(getGraphicsCapabilities(), highQuality).tier,
      ),
    [highQuality],
  );

  const { geometry, material } = useMemo(() => {
    const attrs = buildSprayMistAttributes(budget);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(attrs.origins, 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(attrs.seeds, 4));
    geo.setAttribute('aSpread', new THREE.BufferAttribute(attrs.spread, 2));
    // Großzügige Bounds: Tropfen driften über den Ursprung hinaus,
    // Frustum-Culling darf das Feld nicht wegwerfen.
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2.2);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uIntensity: { value: 0 },
        uWind: { value: new THREE.Vector2(0, 0) },
        uPointScale: { value: 600 },
      },
    });
    return { geometry: geo, material: mat };
  }, [budget]);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame(({ clock, camera }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.08);
    intensityRef.current = THREE.MathUtils.damp(
      intensityRef.current,
      active ? 1 : 0,
      2.2,
      dt,
    );
    const points = pointsRef.current;
    if (!points) return;
    points.visible = intensityRef.current > 0.01;
    if (!points.visible) return;
    const uniforms = material.uniforms;
    uniforms.uTime.value = clock.getElapsedTime();
    uniforms.uIntensity.value = intensityRef.current;
    const fov = camera instanceof THREE.PerspectiveCamera ? camera.fov : 50;
    uniforms.uPointScale.value =
      size.height / (2 * Math.tan((fov * Math.PI) / 360));
    // Gewächshaus: Wind nur als schwache Luftströmung spürbar.
    const wind = resolveWindForStoreState(
      useGameStore.getState(),
      getAtmosphereElapsedSec(),
    );
    const windUniform = uniforms.uWind.value as THREE.Vector2;
    windUniform.set(wind.vectorX * wind.strength * 0.14, wind.vectorZ * wind.strength * 0.14);
  });

  return <points ref={pointsRef} geometry={geometry} material={material} frustumCulled={false} />;
}
