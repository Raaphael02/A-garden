import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getGraphicsCapabilities, resolveGraphicsQualityProfile } from '../core/graphics';
import { useGameStore } from '../state/useGameStore';
import { creatureSurfaceProps } from './creatureTextures';
import { applyArcLengthLatheUvs, orientTubeUvsAlongLength } from './creatureUvs';
import {
  getAnimalDetailBudget,
  getBlinkFactor,
  getEyeScaleY,
  getIndividualVariation,
  microHash,
  sampleGazeOffset,
  type GazeOffset,
} from './microMotion';

/**
 * Gemeinsame Detail-Bausteine für Tiere (Paket A): geschichtete Augen
 * (Off-White-Sklera, Iris mit Limbus-Ring, Pupille, Glanzpunkt,
 * Lidkante, Blick-Sakkaden, Blinzeln) und instanzierte Fell-/
 * Federflocken als geschichtete Schale über dem geformten Körper.
 * Ein Draw-Call pro Flockenschicht, keine Allokationen pro Frame.
 */

/** Detailbudget aus vorhandener Grafik-Qualitätsstufe. */
export function useAnimalDetailBudget() {
  const highQuality = useGameStore((s) => s.highQuality);
  return useMemo(() => {
    const profile = resolveGraphicsQualityProfile(
      getGraphicsCapabilities(),
      highQuality,
    );
    return getAnimalDetailBudget(profile.tier);
  }, [highQuality]);
}

/** Deterministische Farbnuance eines Individuums (klein, warm/kühl). */
export function tintCoatColor(base: string, seed: number): string {
  const v = getIndividualVariation(seed);
  const c = new THREE.Color(base);
  c.offsetHSL(v.tintShift * 0.012, v.tintShift * 0.02, v.lightnessShift * 0.025);
  return `#${c.getHexString()}`;
}

export type PupilShape = 'round' | 'slit' | 'horizontal';

interface AnimalEyesProps {
  y: number;
  z: number;
  spacing: number;
  radius?: number;
  irisColor?: string;
  seed?: number;
  pupilShape?: PupilShape;
  /** Seitlich sitzende Augen (Vögel/Ente) leicht nach außen drehen. */
  lateralYaw?: number;
}

const _gaze: GazeOffset = { x: 0, y: 0 };

export function AnimalEyes({
  y,
  z,
  spacing,
  radius = 0.019,
  irisColor = '#4a3423',
  seed = 1,
  pupilShape = 'round',
  lateralYaw = 0.18,
}: AnimalEyesProps) {
  const eyeRefs = useRef<Array<THREE.Group | null>>([]);
  const irisRefs = useRef<Array<THREE.Group | null>>([]);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const scaleY = getEyeScaleY(getBlinkFactor(t, seed));
    sampleGazeOffset(t, seed, _gaze);
    for (let i = 0; i < eyeRefs.current.length; i++) {
      const eye = eyeRefs.current[i];
      if (eye) eye.scale.y = scaleY;
      const iris = irisRefs.current[i];
      if (iris) {
        iris.position.x = _gaze.x * radius * 0.32;
        iris.position.y = _gaze.y * radius * 0.26;
      }
    }
  });
  const pupilScale: [number, number, number] =
    pupilShape === 'slit'
      ? [0.42, 1.15, 0.55]
      : pupilShape === 'horizontal'
        ? [1.25, 0.5, 0.55]
        : [1, 1, 0.6];
  return (
    <>
      {[-spacing, spacing].map((x, idx) => (
        <group
          key={idx}
          position={[x, y, z]}
          rotation={[0, (idx === 0 ? -1 : 1) * lateralYaw, 0]}
          ref={(node) => {
            eyeRefs.current[idx] = node;
          }}
        >
          {/* Off-White-Sklera (brennt im Sonnenlicht nicht aus) */}
          <mesh scale={[1, 1, 0.72]}>
            <sphereGeometry args={[radius, 18, 14]} />
            <meshPhysicalMaterial
              {...creatureSurfaceProps('skin', 1, 1)}
              color="#efe6d4"
              normalScale={new THREE.Vector2(0.05, 0.05)}
              roughness={0.55}
              clearcoat={0.65}
              clearcoatRoughness={0.18}
            />
          </mesh>
          <group
            ref={(node) => {
              irisRefs.current[idx] = node;
            }}
          >
            {/* Iris */}
            <mesh position={[0, 0, radius * 0.42]} scale={[1, 1, 0.5]}>
              <sphereGeometry args={[radius * 0.78, 16, 12]} />
              <meshPhysicalMaterial
                color={irisColor}
                emissive={irisColor}
                emissiveIntensity={0.07}
                roughness={0.2}
                clearcoat={0.8}
                clearcoatRoughness={0.12}
                iridescence={0.22}
                iridescenceIOR={1.3}
              />
            </mesh>
            {/* Dunkler Limbus-Ring um die Iris */}
            <mesh position={[0, 0, radius * 0.55]}>
              <torusGeometry args={[radius * 0.74, radius * 0.1, 6, 20]} />
              <meshStandardMaterial color="#241a12" roughness={0.35} />
            </mesh>
            {/* Pupille (rund / Schlitz / quer je Art) */}
            <mesh
              position={[0, 0, radius * 0.62]}
              scale={pupilScale}
            >
              <sphereGeometry args={[radius * 0.46, 14, 10]} />
              <meshPhysicalMaterial
                color="#120d0a"
                roughness={0.08}
                clearcoat={1}
                clearcoatRoughness={0.05}
              />
            </mesh>
            {/* Glanzpunkt, warmes Off-White statt Reinweiß */}
            <mesh position={[radius * 0.3, radius * 0.36, radius * 0.92]}>
              <sphereGeometry args={[radius * 0.2, 8, 8]} />
              <meshBasicMaterial color="#fff4e0" />
            </mesh>
            <mesh position={[-radius * 0.34, -radius * 0.3, radius * 0.88]}>
              <sphereGeometry args={[radius * 0.1, 8, 8]} />
              <meshBasicMaterial color="#e8f0f2" transparent opacity={0.55} />
            </mesh>
          </group>
          {/* Obere Lidkante */}
          <mesh
            position={[0, radius * 0.72, radius * 0.4]}
            rotation={[0.5, 0, 0]}
            scale={[1.05, 0.32, 0.6]}
          >
            <sphereGeometry args={[radius * 0.95, 14, 8]} />
            <meshPhysicalMaterial
              {...creatureSurfaceProps('hair', 2, 1)}
              color="#3a2a1e"
              sheen={0.3}
              sheenColor="#6b4c38"
            />
          </mesh>
        </group>
      ))}
    </>
  );
}

interface AnimalCoatFlakesProps {
  /** Ellipsoid-Radien der Körperschale [x, y, z]. */
  radii: [number, number, number];
  position?: [number, number, number];
  color: string;
  seed?: number;
  count?: number;
  /** Flockengröße (Länge) in Metern. */
  flakeLength?: number;
  /** 'fur' weiche Fellflocken, 'feather' flache Federn, 'quill' Stacheln. */
  kind?: 'fur' | 'feather' | 'quill';
  /** Nur obere Körperhälfte/Rücken bedecken (0..1 Schwelle für y). */
  topOnly?: number;
}

function createFlakeGeometry(kind: 'fur' | 'feather' | 'quill'): THREE.BufferGeometry {
  // Tropfenförmige, gebogene Flocke aus Lathe-Profil, Pivot an der Basis,
  // Spitze zeigt +Y; wird je Instanz tangential nach hinten gelegt.
  const pts =
    kind === 'quill'
      ? [
          new THREE.Vector2(0.16, 0),
          new THREE.Vector2(0.13, 0.45),
          new THREE.Vector2(0.06, 0.85),
          new THREE.Vector2(0.0, 1.0),
        ]
      : [
          new THREE.Vector2(0.0, 0),
          new THREE.Vector2(0.3, 0.18),
          new THREE.Vector2(0.34, 0.5),
          new THREE.Vector2(0.18, 0.85),
          new THREE.Vector2(0.0, 1.0),
        ];
  const g = new THREE.LatheGeometry(pts, kind === 'quill' ? 7 : 9);
  applyArcLengthLatheUvs(g, pts);
  g.scale(1, 1, kind === 'feather' ? 0.28 : 0.55);
  // Leichte Biegung zur Spitze hin (liegt am Körper an).
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const yy = pos.getY(i);
    pos.setZ(i, pos.getZ(i) - yy * yy * 0.22);
  }
  g.computeVertexNormals();
  return g;
}

const _m = new THREE.Matrix4();
const _p = new THREE.Vector3();
const _n = new THREE.Vector3();
const _t = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _up = new THREE.Vector3(0, 1, 0);
const _s = new THREE.Vector3();
const _c = new THREE.Color();

/**
 * Instanzierte Fell-/Feder-/Stachelschale: deterministisch aus Seed
 * auf einem Ellipsoid verteilt, Spitzen tangential nach hinten-unten
 * gelegt (Wuchsrichtung), leichte Farbvariation je Flocke über
 * Instanzfarben. Ersetzt erkennbare Glattkugeln durch Struktur.
 */
export function AnimalCoatFlakes({
  radii,
  position = [0, 0, 0],
  color,
  seed = 1,
  count,
  flakeLength = 0.045,
  kind = 'fur',
  topOnly = -0.25,
}: AnimalCoatFlakesProps) {
  const budget = useAnimalDetailBudget();
  const total = count ?? budget.flakeCount;
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => createFlakeGeometry(kind), [kind]);
  const material = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        // Fell-/Federflocken: Strähnen-Albedo mit Alpha-Ausfransung
        // zur Spitze (Wurzel dunkler = AO), Stacheln mit Banding.
        // Instanzfarbe trägt weiterhin die Fellfarbe des Individuums.
        ...(kind === 'quill'
          ? creatureSurfaceProps('quill', 1, 1)
          : creatureSurfaceProps('coat-flake', 1, 1)),
        color: '#fbf7ee',
        alphaTest: kind === 'quill' ? 0 : 0.3,
        side: THREE.DoubleSide,
        sheen: kind === 'quill' ? 0.1 : 0.5,
        sheenRoughness: 0.85,
        sheenColor: new THREE.Color('#fff4e0'),
      }),
    [kind],
  );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const base = new THREE.Color(color);
    let placed = 0;
    let guard = 0;
    while (placed < total && guard < total * 30) {
      guard++;
      const i = guard;
      // Deterministische Punkte auf der Kugel (Fibonacci + Jitter).
      const u = microHash(seed, i * 3);
      const v = microHash(seed, i * 3 + 1);
      const theta = u * Math.PI * 2;
      const yy = 1 - v * 2;
      if (yy < topOnly) continue;
      const r = Math.sqrt(Math.max(0, 1 - yy * yy));
      _n.set(Math.cos(theta) * r, yy, Math.sin(theta) * r);
      // Bauch vorne (Brust) aussparen: Fell wächst am Rücken dichter.
      if (_n.z > 0.72 && _n.y < 0.25) continue;
      _p.set(_n.x * radii[0], _n.y * radii[1], _n.z * radii[2]);
      // Wuchsrichtung: tangential nach hinten (-Z) und leicht abwärts,
      // von der Oberflächennormale weg geneigt.
      _t.set(_n.x * 0.35, _n.y * 0.35 - 0.22, _n.z * 0.35 - 1).normalize();
      _q.setFromUnitVectors(_up, _t);
      const len = flakeLength * (0.75 + microHash(seed, i * 3 + 2) * 0.6);
      _s.set(len, len, len);
      _m.compose(_p, _q, _s);
      mesh.setMatrixAt(placed, _m);
      const shade = 0.86 + microHash(seed, i * 7 + 5) * 0.26;
      _c.copy(base).multiplyScalar(shade);
      _c.offsetHSL((microHash(seed, i * 11 + 3) - 0.5) * 0.02, 0, 0);
      mesh.setColorAt(placed, _c);
      placed++;
    }
    mesh.count = placed;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [total, radii, color, seed, flakeLength, topOnly]);
  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, total]}
      position={position}
      frustumCulled={false}
    />
  );
}

/** Feine Schnurrhaare (Katze/Kaninchen/Hund), je Seite 3 Bögen. */
export function AnimalWhiskers({
  position,
  length = 0.09,
  color = '#e9e0cd',
}: {
  position: [number, number, number];
  length?: number;
  color?: string;
}) {
  const geo = useMemo(() => {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(length * 0.55, length * 0.1, length * 0.22),
      new THREE.Vector3(length, -length * 0.08, length * 0.3),
    );
    const geo = new THREE.TubeGeometry(curve, 8, 0.0011, 5, false);
    orientTubeUvsAlongLength(geo, 1, 1);
    return geo;
  }, [length]);
  useEffect(() => () => geo.dispose(), [geo]);
  return (
    <group position={position}>
      {[-1, 1].map((side) =>
        [-0.16, 0, 0.16].map((tilt, i) => (
          <mesh
            key={`${side}-${i}`}
            geometry={geo}
            scale={[side, 1, 1]}
            rotation={[0, side * -0.15, tilt * side]}
          >
            <meshPhysicalMaterial
              {...creatureSurfaceProps('hair', 1, 1)}
              color={color}
              sheen={0.5}
              sheenColor="#fff6e2"
              transparent
              opacity={0.75}
            />
          </mesh>
        )),
      )}
    </group>
  );
}
