import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react';
import * as THREE from 'three';
import { getProceduralTextureSet } from '../proceduralTextures';
import {
  createLeafBladeGeometry,
  createLavenderClusterGeometry,
  createMossCushionGeometry,
  createOrganicFernGeometry,
  createOrganicPebbleGeometry,
  createOrganicShrubGeometry,
  createTaperedBranchGeometry,
} from '../organicGeometries';
import {
  InstancedBoxes,
  Railing,
  currentArchitectureDetailTier,
} from '../architectureDetail';
import {
  AMPHORA_PROFILE,
  CATTAIL_HEAD_PROFILE,
  HANGING_BASKET_PROFILE,
  LANTERN_CAP_PROFILE,
  LANTERN_GLASS_PROFILE,
  MUSHROOM_CAP_PROFILE,
  MUSHROOM_STEM_PROFILE,
  OWL_BODY_PROFILE,
  PAVILION_POST_PROFILE,
  PAVILION_ROOF,
  POT_SAUCER_PROFILE,
  TERRACOTTA_POT_PROFILE,
  buildCattailInstances,
  buildDryingBundles,
  buildFallenLogParts,
  buildPavilionDeckPlanks,
  buildPavilionShingleRings,
  buildWheelbarrowSlats,
  type FallenLogPlacement,
  type LatheProfile,
} from './qualityPropSpecs';

/**
 * Hochwertige Ersatzmodelle für die alten Platzhalter-Props der
 * Außenwelten (Paket D). Alle Maße/Standorte siehe qualityPropSpecs:
 * Ursprünge und Fußabdrücke entsprechen den Alt-Modellen, damit
 * Kollisionen und Interaktionen unverändert bleiben. Wiederholte
 * Bauteile laufen über InstancedMesh/InstancedBoxes (Draw Calls
 * bleiben klein), Oberflächen über das prozedurale PBR-Textursystem.
 */

const WOOD_N = new THREE.Vector2(0.45, 0.45);
const BARK_N = new THREE.Vector2(0.85, 0.85);
const STONE_N = new THREE.Vector2(0.75, 0.75);
const FOLIAGE_N = new THREE.Vector2(0.45, 0.45);
const MOSS_N = new THREE.Vector2(0.6, 0.6);
const METAL_N = new THREE.Vector2(0.35, 0.35);

function useGeo<T extends THREE.BufferGeometry>(factory: () => T): T {
  // Factory läuft nur beim ersten Rendern (leere Deps), Geometrie wird
  // beim Unmount disposed.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geo = useMemo(() => factory(), []);
  useEffect(() => () => geo.dispose(), [geo]);
  return geo;
}

function lathe(profile: LatheProfile, segments = 24): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y)),
    segments,
  );
}

function WoodMat({ color = '#8a6544', roughness = 0.85 }: { color?: string; roughness?: number }) {
  const tex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  return (
    <meshStandardMaterial
      color={color}
      map={tex.map}
      normalMap={tex.normalMap}
      normalScale={WOOD_N}
      roughnessMap={tex.roughnessMap}
      aoMap={tex.aoMap}
      aoMapIntensity={0.45}
      roughness={roughness}
    />
  );
}

function BarkMat({ color = '#7a5c42' }: { color?: string }) {
  const tex = useMemo(() => getProceduralTextureSet('bark', 1, 2), []);
  return (
    <meshStandardMaterial
      color={color}
      map={tex.map}
      normalMap={tex.normalMap}
      normalScale={BARK_N}
      roughnessMap={tex.roughnessMap}
      aoMap={tex.aoMap}
      aoMapIntensity={0.45}
      roughness={0.92}
      vertexColors
    />
  );
}

function StoneMat({ color = '#9a968c' }: { color?: string }) {
  const tex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  return (
    <meshStandardMaterial
      color={color}
      map={tex.map}
      normalMap={tex.normalMap}
      normalScale={STONE_N}
      roughnessMap={tex.roughnessMap}
      aoMap={tex.aoMap}
      aoMapIntensity={0.45}
      roughness={0.9}
    />
  );
}

function TerracottaMat({ color = '#b46b4b' }: { color?: string }) {
  const tex = useMemo(() => getProceduralTextureSet('plaster', 2, 2), []);
  return (
    <meshStandardMaterial
      color={color}
      map={tex.map}
      normalMap={tex.normalMap}
      normalScale={new THREE.Vector2(0.3, 0.3)}
      roughnessMap={tex.roughnessMap}
      aoMap={tex.aoMap}
      aoMapIntensity={0.4}
      roughness={0.82}
    />
  );
}

function IronMat({ color = '#3d3a36' }: { color?: string }) {
  const tex = useMemo(() => getProceduralTextureSet('metal', 1, 1), []);
  return (
    <meshStandardMaterial
      color={color}
      map={tex.map}
      normalMap={tex.normalMap}
      normalScale={METAL_N}
      roughnessMap={tex.roughnessMap}
      roughness={0.48}
      metalness={0.78}
      envMapIntensity={0.8}
    />
  );
}

function FoliageMat({ color = '#5d8a4e' }: { color?: string }) {
  const tex = useMemo(() => getProceduralTextureSet('foliage', 1, 1), []);
  return (
    <meshPhysicalMaterial
      color={color}
      vertexColors
      map={tex.map}
      normalMap={tex.normalMap}
      normalScale={FOLIAGE_N}
      roughnessMap={tex.roughnessMap}
      aoMap={tex.aoMap}
      aoMapIntensity={0.45}
      roughness={0.82}
      sheen={0.25}
      sheenColor="#cbe8a0"
      side={THREE.DoubleSide}
    />
  );
}

/** Zylindrisches Bauteil zwischen zwei Punkten (Griffe, Streben, Seile). */
function BeamBetween({
  from,
  to,
  radius,
  radiusEnd,
  children,
}: {
  from: [number, number, number];
  to: [number, number, number];
  radius: number;
  radiusEnd?: number;
  children: ReactNode;
}) {
  const [fx, fy, fz] = from;
  const [tx, ty, tz] = to;
  const { position, quaternion, length } = useMemo(() => {
    const a = new THREE.Vector3(fx, fy, fz);
    const b = new THREE.Vector3(tx, ty, tz);
    const dir = b.clone().sub(a);
    const len = dir.length();
    return {
      position: a.add(b).multiplyScalar(0.5).toArray() as [number, number, number],
      quaternion: new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        dir.normalize(),
      ),
      length: len,
    };
  }, [fx, fy, fz, tx, ty, tz]);
  return (
    <mesh position={position} quaternion={quaternion} castShadow receiveShadow>
      <cylinderGeometry args={[radiusEnd ?? radius, radius, length, 8]} />
      {children}
    </mesh>
  );
}

interface InstanceSpec {
  matrix: THREE.Matrix4;
  color?: string;
}

/** Ein Draw-Call für viele gleichartige Bauteile mit fertigen Matrizen. */
function Instanced({
  geometry,
  material,
  items,
  castShadow = true,
  receiveShadow = true,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  items: InstanceSpec[];
  castShadow?: boolean;
  receiveShadow?: boolean;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const color = new THREE.Color();
    items.forEach((item, i) => {
      mesh.setMatrixAt(i, item.matrix);
      if (item.color) mesh.setColorAt(i, color.set(item.color));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [items]);
  if (items.length === 0) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, items.length]}
      castShadow={castShadow}
      receiveShadow={receiveShadow}
      frustumCulled={false}
    />
  );
}

function composeMatrix(
  position: [number, number, number],
  euler: [number, number, number],
  scale: number | [number, number, number],
  order: THREE.EulerOrder = 'XYZ',
): THREE.Matrix4 {
  const s = typeof scale === 'number' ? [scale, scale, scale] : scale;
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...position),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...euler, order)),
    new THREE.Vector3(...(s as [number, number, number])),
  );
}

/* ------------------------------------------------------------------ */
/* Schubkarre (First Meadow, Ostweg)                                   */
/* ------------------------------------------------------------------ */

export function WheelbarrowProp() {
  const slats = useMemo(() => buildWheelbarrowSlats(), []);
  const soilGeo = useGeo(() => createOrganicPebbleGeometry(59, 0.34, 2, { mossAmount: 0 }));
  const fernGeo = useGeo(() => createOrganicFernGeometry(6, 21));
  const shrubGeo = useGeo(() => createOrganicShrubGeometry(23));
  const earthTex = useMemo(() => getProceduralTextureSet('earth', 1, 1), []);
  const spokes = useMemo(
    () =>
      Array.from({ length: 6 }, (_, i) => {
        const a = (i / 6) * Math.PI * 2;
        return {
          position: [0, Math.cos(a) * 0.072, Math.sin(a) * 0.072] as [number, number, number],
          rotation: [a, 0, 0] as [number, number, number],
          scale: [0.018, 0.145, 0.018] as [number, number, number],
          color: '#6b4c30',
        };
      }),
    [],
  );
  return (
    <group>
      {/* Lattenmulde mit Fugen statt massiver Box */}
      <InstancedBoxes items={slats} surface="wood" tint="#e9e2d4" roughness={0.86} />
      {/* Eisen-Randrahmen auf der Muldenoberkante */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 0.292, 0.478, 0]} castShadow>
            <boxGeometry args={[0.034, 0.028, 0.88]} />
            <IronMat />
          </mesh>
          <mesh position={[0, 0.478, side * 0.432]} castShadow>
            <boxGeometry args={[0.6, 0.028, 0.034]} />
            <IronMat />
          </mesh>
          {/* Griffholm von der Mulde nach hinten, mit Griffstück */}
          <BeamBetween from={[side * 0.2, 0.33, 0.28]} to={[side * 0.22, 0.42, 0.46]} radius={0.024}>
            <WoodMat color="#7d5a3c" />
          </BeamBetween>
          <BeamBetween from={[side * 0.214, 0.39, 0.395]} to={[side * 0.22, 0.42, 0.46]} radius={0.03}>
            <WoodMat color="#5d422a" roughness={0.7} />
          </BeamBetween>
          {/* Standbein mit Fußpad */}
          <BeamBetween from={[side * 0.19, 0.31, 0.26]} to={[side * 0.21, 0.02, 0.33]} radius={0.026}>
            <WoodMat color="#755334" />
          </BeamBetween>
          <mesh position={[side * 0.21, 0.012, 0.33]} castShadow receiveShadow>
            <boxGeometry args={[0.09, 0.024, 0.09]} />
            <IronMat />
          </mesh>
          {/* Radgabel zur Achse */}
          <BeamBetween from={[side * 0.16, 0.32, -0.32]} to={[side * 0.055, 0.163, -0.52]} radius={0.022}>
            <IronMat />
          </BeamBetween>
        </group>
      ))}
      {/* Speichenrad: Felge, Nabe, 6 Speichen (Bodenkontakt y=0) */}
      <group position={[0, 0.163, -0.52]}>
        <mesh rotation={[0, Math.PI / 2, 0]} castShadow>
          <torusGeometry args={[0.145, 0.018, 8, 24]} />
          <IronMat color="#4a4238" />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.036, 0.036, 0.1, 10]} />
          <WoodMat color="#6b4c30" />
        </mesh>
        <InstancedBoxes items={spokes} surface="wood" tint="#e9e2d4" roughness={0.85} />
      </group>
      {/* Erde mit Setzlingen statt grüner Kugel */}
      <mesh geometry={soilGeo} position={[0, 0.43, 0]} scale={[0.66, 0.3, 0.98]} receiveShadow>
        <meshStandardMaterial
          color="#5a4632"
          map={earthTex.map}
          normalMap={earthTex.normalMap}
          roughness={0.96}
        />
      </mesh>
      <mesh geometry={fernGeo} position={[-0.09, 0.47, 0.06]} scale={0.4} castShadow>
        <FoliageMat color="#6d9c58" />
      </mesh>
      <mesh geometry={shrubGeo} position={[0.11, 0.45, -0.13]} scale={0.34} castShadow>
        <FoliageMat color="#5d8a4e" />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Terracotta-Topf mit Untersetzer                                     */
/* ------------------------------------------------------------------ */

export function TerracottaPotProp({ color = '#b36846' }: { color?: string }) {
  const potGeo = useGeo(() => lathe(TERRACOTTA_POT_PROFILE, 26));
  const saucerGeo = useGeo(() => lathe(POT_SAUCER_PROFILE, 26));
  const fernGeo = useGeo(() => createOrganicFernGeometry(5, 31));
  const earthTex = useMemo(() => getProceduralTextureSet('earth', 1, 1), []);
  return (
    <group>
      <mesh geometry={saucerGeo} castShadow receiveShadow>
        <TerracottaMat color={color} />
      </mesh>
      <mesh geometry={potGeo} position={[0, 0.018, 0]} castShadow receiveShadow>
        <TerracottaMat color={color} />
      </mesh>
      <mesh position={[0, 0.262, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[0.115, 20]} />
        <meshStandardMaterial color="#4e3b28" map={earthTex.map} roughness={0.97} />
      </mesh>
      <mesh geometry={fernGeo} position={[0, 0.26, 0]} scale={0.34} castShadow>
        <FoliageMat color="#639254" />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Lavendel-Trockengestell (Evening Field)                             */
/* ------------------------------------------------------------------ */

export function LavenderDryingRackProp() {
  const postGeoL = useGeo(() =>
    createTaperedBranchGeometry(
      [
        [-0.55, 0, 0],
        [-0.545, 0.55, 0.012],
        [-0.55, 1.1, 0],
      ],
      0.046,
      0.032,
      { tubularSegments: 10, radialSegments: 8, seed: 5 },
    ),
  );
  const postGeoR = useGeo(() =>
    createTaperedBranchGeometry(
      [
        [0.55, 0, 0],
        [0.545, 0.55, -0.012],
        [0.55, 1.1, 0],
      ],
      0.046,
      0.032,
      { tubularSegments: 10, radialSegments: 8, seed: 9 },
    ),
  );
  const barGeo = useGeo(() =>
    createTaperedBranchGeometry(
      [
        [-0.65, 1.02, 0],
        [0, 1.045, 0.01],
        [0.65, 1.02, 0],
      ],
      0.03,
      0.03,
      { tubularSegments: 12, radialSegments: 8, seed: 3 },
    ),
  );
  const lavenderGeo = useGeo(() => createLavenderClusterGeometry(7));
  const foliageTex = useMemo(() => getProceduralTextureSet('foliage', 1, 1), []);
  const bundles = useMemo(() => buildDryingBundles(), []);

  const bundleItems = useMemo<InstanceSpec[]>(
    () =>
      bundles.map((b, i) => ({
        // Bündel hängt kopfüber: Blüten unten, Stiele oben gebunden.
        matrix: composeMatrix([b.x, b.hangY - 0.05, 0], [Math.PI, i * 1.3, 0.06], 0.62 * b.scale),
        color: ['#9c7fc4', '#8f71b8', '#a98ccb', '#9478bc'][i % 4],
      })),
    [bundles],
  );
  const lavenderMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        normalMap: foliageTex.normalMap,
        normalScale: FOLIAGE_N,
        roughness: 0.8,
        sheen: 0.3,
        sheenColor: '#e4d8ff',
      }),
    [foliageTex],
  );
  useEffect(() => () => lavenderMat.dispose(), [lavenderMat]);

  const stringGeo = useGeo(() => new THREE.CylinderGeometry(0.006, 0.006, 1, 5));
  const stringMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#b39a74', roughness: 0.92 }),
    [],
  );
  useEffect(() => () => stringMat.dispose(), [stringMat]);
  const stringItems = useMemo<InstanceSpec[]>(
    () =>
      bundles.map((b) => ({
        matrix: composeMatrix([b.x, 0.985, 0], [0, 0, 0], [1, 0.1, 1]),
      })),
    [bundles],
  );
  const twineGeo = useGeo(() => new THREE.TorusGeometry(0.034, 0.011, 6, 14));
  const twineItems = useMemo<InstanceSpec[]>(
    () =>
      bundles.map((b) => ({
        matrix: composeMatrix([b.x, 0.925, 0], [Math.PI / 2, 0, 0], 1),
      })),
    [bundles],
  );

  return (
    <group>
      <mesh geometry={postGeoL} castShadow receiveShadow>
        <BarkMat color="#8a6a4c" />
      </mesh>
      <mesh geometry={postGeoR} castShadow receiveShadow>
        <BarkMat color="#8a6a4c" />
      </mesh>
      <mesh geometry={barGeo} castShadow>
        <BarkMat color="#96754f" />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          {/* Stein-Fußscheibe unter jedem Pfosten (r=0.09 im Collider) */}
          <mesh position={[side * 0.55, 0.025, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.085, 0.095, 0.05, 12]} />
            <StoneMat color="#8f8a7e" />
          </mesh>
          {/* Kugelknauf auf dem Pfostenkopf */}
          <mesh position={[side * 0.55, 1.085, 0]} castShadow>
            <sphereGeometry args={[0.038, 10, 8]} />
            <WoodMat color="#6b4c30" />
          </mesh>
          {/* Diagonalstrebe Pfosten -> Querstange */}
          <BeamBetween
            from={[side * 0.55, 0.7, 0]}
            to={[side * 0.33, 1.0, 0]}
            radius={0.017}
          >
            <WoodMat color="#7d5a3c" />
          </BeamBetween>
          {/* Holznagel an der Querstangen-Auflage */}
          <mesh position={[side * 0.55, 1.03, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.016, 0.016, 0.11, 8]} />
            <WoodMat color="#5d422a" />
          </mesh>
        </group>
      ))}
      <Instanced geometry={stringGeo} material={stringMat} items={stringItems} castShadow={false} />
      <Instanced geometry={twineGeo} material={stringMat} items={twineItems} castShadow={false} />
      <Instanced geometry={lavenderGeo} material={lavenderMat} items={bundleItems} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Amphore (Evening Field, neben der Pergola)                          */
/* ------------------------------------------------------------------ */

export function AmphoraProp({
  height = 0.56,
  color = '#b46b4b',
}: {
  height?: number;
  color?: string;
}) {
  const bodyGeo = useGeo(() => lathe(AMPHORA_PROFILE, 28));
  const handleGeoL = useGeo(
    () =>
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.068, 0.51, 0),
          new THREE.Vector3(0.155, 0.485, 0),
          new THREE.Vector3(0.18, 0.39, 0),
          new THREE.Vector3(0.152, 0.285, 0),
        ]),
        14,
        0.016,
        8,
      ),
  );
  const handleGeoR = useGeo(
    () =>
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.068, 0.51, 0),
          new THREE.Vector3(-0.155, 0.485, 0),
          new THREE.Vector3(-0.18, 0.39, 0),
          new THREE.Vector3(-0.152, 0.285, 0),
        ]),
        14,
        0.016,
        8,
      ),
  );
  const s = height / 0.56;
  return (
    <group scale={s}>
      <mesh geometry={bodyGeo} castShadow receiveShadow>
        <TerracottaMat color={color} />
      </mesh>
      <mesh geometry={handleGeoL} castShadow>
        <TerracottaMat color={color} />
      </mesh>
      <mesh geometry={handleGeoR} castShadow>
        <TerracottaMat color={color} />
      </mesh>
      {/* Bemalte Bänder an Bauch und Hals */}
      <mesh position={[0, 0.3, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.166, 0.009, 6, 32]} />
        <meshStandardMaterial color="#7d4a34" roughness={0.7} />
      </mesh>
      <mesh position={[0, 0.505, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.071, 0.007, 6, 24]} />
        <meshStandardMaterial color="#7d4a34" roughness={0.7} />
      </mesh>
      {/* Dunkle Öffnung statt geschlossener Zylinderkappe */}
      <mesh position={[0, 0.552, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.064, 20]} />
        <meshStandardMaterial color="#33241a" roughness={0.97} />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Hängender Farnkorb (Baumhaus-Deck)                                  */
/* ------------------------------------------------------------------ */

export function HangingPlanterProp() {
  const basketGeo = useGeo(() => lathe(HANGING_BASKET_PROFILE, 22));
  const fernGeo = useGeo(() => createOrganicFernGeometry(7, 41));
  const earthTex = useMemo(() => getProceduralTextureSet('earth', 1, 1), []);
  const rimPoints = [0, 1, 2].map((i) => {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    return [Math.cos(a) * 0.175, 0.08, Math.sin(a) * 0.175] as [number, number, number];
  });
  return (
    <group>
      <mesh geometry={basketGeo} castShadow receiveShadow>
        <WoodMat color="#9e7448" roughness={0.9} />
      </mesh>
      {/* Flechtringe um die Korbwand */}
      {[
        [0.148, -0.06],
        [0.178, 0.0],
        [0.192, 0.068],
      ].map(([r, y], i) => (
        <mesh key={i} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[r, 0.011, 6, 26]} />
          <WoodMat color="#7d5a38" roughness={0.92} />
        </mesh>
      ))}
      {/* Vertikale Korbseile vom Rand zum Boden */}
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * Math.PI * 2;
        return (
          <BeamBetween
            key={i}
            from={[Math.cos(a) * 0.19, 0.075, Math.sin(a) * 0.19]}
            to={[Math.cos(a) * 0.09, -0.095, Math.sin(a) * 0.09]}
            radius={0.008}
          >
            <meshStandardMaterial color="#8a6a44" roughness={0.92} />
          </BeamBetween>
        );
      })}
      <mesh position={[0, 0.072, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.152, 20]} />
        <meshStandardMaterial color="#4e3b28" map={earthTex.map} roughness={0.97} />
      </mesh>
      {/* Echter Farn statt grüner Kugel, Wedel fallen über den Rand */}
      <mesh geometry={fernGeo} position={[0, 0.07, 0]} scale={0.66} castShadow>
        <FoliageMat color="#5d9153" />
      </mesh>
      {/* Drei Aufhängeseile zum Haken (alt: ein einzelner Strang) */}
      {rimPoints.map((p, i) => (
        <BeamBetween key={i} from={p} to={[0, 0.42, 0]} radius={0.007}>
          <meshStandardMaterial color="#b39a74" roughness={0.92} />
        </BeamBetween>
      ))}
      <mesh position={[0, 0.445, 0]} castShadow>
        <torusGeometry args={[0.032, 0.009, 6, 16]} />
        <IronMat />
      </mesh>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Eulen-Totem (Baumhaus, am Eichenfuß)                                */
/* ------------------------------------------------------------------ */

export function OwlTotemProp() {
  const postGeo = useGeo(() =>
    createTaperedBranchGeometry(
      [
        [0, -0.02, 0],
        [0.012, 0.28, 0.005],
        [0, 0.58, 0],
      ],
      0.135,
      0.11,
      { tubularSegments: 10, radialSegments: 10, seed: 13, mossAmount: 0.4 },
    ),
  );
  const bodyGeo = useGeo(() => lathe(OWL_BODY_PROFILE, 22));
  const mossGeo = useGeo(() => createMossCushionGeometry(17));
  return (
    <group>
      <mesh geometry={postGeo} castShadow receiveShadow>
        <BarkMat color="#7c5a3e" />
      </mesh>
      {/* Geschnitzte Ringe im Pfosten */}
      {[0.17, 0.33].map((y) => (
        <mesh key={y} position={[0.006, y, 0.003]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.124, 0.012, 6, 22]} />
          <WoodMat color="#5d422a" />
        </mesh>
      ))}
      <mesh geometry={mossGeo} position={[0.09, 0.005, 0.07]} scale={0.55} receiveShadow>
        <meshStandardMaterial color="#5d894f" vertexColors roughness={0.95} />
      </mesh>
      {/* Geschnitzte Eule auf dem Pfosten (alt: nur der Pfosten) */}
      <group position={[0, 0.55, 0]}>
        <mesh geometry={bodyGeo} scale={[1, 1, 0.85]} castShadow receiveShadow>
          <WoodMat color="#8a6544" />
        </mesh>
        <mesh position={[0, 0.155, 0.085]} scale={[0.62, 0.85, 0.4]} castShadow>
          <sphereGeometry args={[0.13, 14, 10]} />
          <WoodMat color="#c8a878" />
        </mesh>
        <mesh position={[0, 0.3, 0.01]} scale={[1.05, 0.85, 0.85]} castShadow>
          <sphereGeometry args={[0.125, 16, 12]} />
          <WoodMat color="#93704c" />
        </mesh>
        {[-1, 1].map((side) => (
          <group key={side}>
            <mesh
              position={[side * 0.085, 0.36, 0]}
              rotation={[0, 0, -side * 0.32]}
              castShadow
            >
              <coneGeometry args={[0.034, 0.09, 8]} />
              <WoodMat color="#755334" />
            </mesh>
            <mesh position={[side * 0.052, 0.31, 0.102]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.031, 0.031, 0.016, 14]} />
              <meshStandardMaterial
                color="#e8a33d"
                emissive="#b06f1a"
                emissiveIntensity={0.35}
                roughness={0.35}
              />
            </mesh>
            <mesh position={[side * 0.052, 0.31, 0.112]}>
              <sphereGeometry args={[0.013, 8, 8]} />
              <meshStandardMaterial color="#2a1e12" roughness={0.3} />
            </mesh>
            <mesh
              position={[side * 0.132, 0.16, -0.01]}
              rotation={[0.1, 0, side * 0.28]}
              scale={[0.34, 1, 0.55]}
              castShadow
            >
              <sphereGeometry args={[0.13, 12, 10]} />
              <WoodMat color="#755334" />
            </mesh>
            <mesh position={[side * 0.055, 0.015, 0.085]} castShadow>
              <boxGeometry args={[0.05, 0.03, 0.07]} />
              <WoodMat color="#c9973f" roughness={0.6} />
            </mesh>
          </group>
        ))}
        {/* Brauenbogen + Schnabel */}
        <mesh position={[0, 0.335, 0.098]}>
          <torusGeometry args={[0.078, 0.012, 6, 18, Math.PI]} />
          <WoodMat color="#5d422a" />
        </mesh>
        <mesh position={[0, 0.272, 0.115]} rotation={[Math.PI / 2.3, 0, 0]} castShadow>
          <coneGeometry args={[0.024, 0.05, 8]} />
          <WoodMat color="#c9973f" roughness={0.55} />
        </mesh>
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Rohrkolben am Bachufer (Whispering Brook, alle Cluster instanziert) */
/* ------------------------------------------------------------------ */

export function CattailField({
  clusters,
}: {
  clusters: ReadonlyArray<{ x: number; y: number; z: number }>;
}) {
  const stemGeo = useGeo(() =>
    createTaperedBranchGeometry(
      [
        [0, 0, 0],
        [0.012, 0.4, 0],
        [0, 0.78, 0],
      ],
      0.015,
      0.008,
      { tubularSegments: 8, radialSegments: 6, seed: 19 },
    ),
  );
  const headGeo = useGeo(() => lathe(CATTAIL_HEAD_PROFILE, 12));
  const leafGeo = useGeo(() => createLeafBladeGeometry(0.95, 0.075));
  const foliageTex = useMemo(() => getProceduralTextureSet('foliage', 1, 1), []);
  const earthTex = useMemo(() => getProceduralTextureSet('earth', 1, 1), []);
  const instances = useMemo(() => buildCattailInstances(clusters), [clusters]);

  const stemItems = useMemo<InstanceSpec[]>(
    () =>
      instances.stems.map((s, i) => ({
        matrix: composeMatrix([s.x, s.y, s.z], [s.lean, s.azimuth, 0], s.scale, 'YXZ'),
        color: ['#58824c', '#4d7844', '#639055'][i % 3],
      })),
    [instances],
  );
  const headItems = useMemo<InstanceSpec[]>(
    () =>
      instances.heads.map((h) => ({
        matrix: composeMatrix([h.x, h.y, h.z], [h.lean, h.azimuth, 0], h.scale, 'YXZ'),
      })),
    [instances],
  );
  const leafItems = useMemo<InstanceSpec[]>(
    () =>
      instances.leaves.map((l, i) => ({
        matrix: composeMatrix(
          [l.x, l.y, l.z],
          [l.lean - Math.PI / 2, l.azimuth, 0],
          l.scale,
          'YXZ',
        ),
        color: ['#5d8a4e', '#4f7d45', '#6b9a58'][i % 3],
      })),
    [instances],
  );

  const stemMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        normalMap: foliageTex.normalMap,
        normalScale: FOLIAGE_N,
        roughness: 0.85,
      }),
    [foliageTex],
  );
  const headMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#6b4a2f',
        map: earthTex.map,
        normalMap: earthTex.normalMap,
        roughness: 0.96,
      }),
    [earthTex],
  );
  const leafMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        vertexColors: true,
        normalMap: foliageTex.normalMap,
        normalScale: FOLIAGE_N,
        roughness: 0.82,
        sheen: 0.25,
        side: THREE.DoubleSide,
      }),
    [foliageTex],
  );
  useEffect(
    () => () => {
      stemMat.dispose();
      headMat.dispose();
      leafMat.dispose();
    },
    [stemMat, headMat, leafMat],
  );

  return (
    <group>
      <Instanced geometry={leafGeo} material={leafMat} items={leafItems} castShadow={false} />
      <Instanced geometry={stemGeo} material={stemMat} items={stemItems} />
      <Instanced geometry={headGeo} material={headMat} items={headItems} />
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Pilzgruppe (Memory Forest, Ruinen-Tor)                              */
/* ------------------------------------------------------------------ */

export function MushroomProp({ scale = 1 }: { scale?: number }) {
  const stemGeo = useGeo(() => lathe(MUSHROOM_STEM_PROFILE, 16));
  const capGeo = useGeo(() => lathe(MUSHROOM_CAP_PROFILE, 20));
  const spots: Array<[number, number, number, number]> = [
    [0.03, 0.182, 0.02, 0.016],
    [-0.045, 0.172, 0.03, 0.013],
    [0.055, 0.162, -0.035, 0.012],
    [-0.02, 0.18, -0.045, 0.011],
    [0.005, 0.186, 0.055, 0.01],
  ];
  return (
    <group scale={scale}>
      <mesh geometry={stemGeo} castShadow receiveShadow>
        <meshStandardMaterial color="#e6dbc4" roughness={0.88} />
      </mesh>
      {/* Stielring */}
      <mesh position={[0, 0.118, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.033, 0.007, 6, 16]} />
        <meshStandardMaterial color="#d8c8a8" roughness={0.9} />
      </mesh>
      <mesh geometry={capGeo} castShadow>
        <TerracottaMat color="#a85f4a" />
      </mesh>
      {spots.map(([x, y, z, r], i) => (
        <mesh key={i} position={[x, y, z]} scale={[1, 0.35, 1]}>
          <sphereGeometry args={[r, 8, 6]} />
          <meshStandardMaterial color="#f2e8d2" roughness={0.85} />
        </mesh>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Geschmiedete Laterne (Pergola + Pavillon)                           */
/* ------------------------------------------------------------------ */

export function ForgedLanternProp({
  glassRef,
  children,
}: {
  glassRef?: RefObject<THREE.MeshStandardMaterial | null>;
  children?: ReactNode;
}) {
  const capGeo = useGeo(() => lathe(LANTERN_CAP_PROFILE, 18));
  const glassGeo = useGeo(() => lathe(LANTERN_GLASS_PROFILE, 18));
  const framePosts = useMemo(
    () =>
      [0, 1, 2, 3].map((i) => {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        return {
          position: [Math.cos(a) * 0.092, -0.02, Math.sin(a) * 0.092] as [
            number,
            number,
            number,
          ],
          rotation: [0, -a, 0] as [number, number, number],
          scale: [0.015, 0.175, 0.015] as [number, number, number],
          color: '#3d3a36',
        };
      }),
    [],
  );
  return (
    <group>
      {/* Kette + Ring zum Aufhängepunkt */}
      <mesh position={[0, 0.155, 0]}>
        <cylinderGeometry args={[0.008, 0.008, 0.13, 6]} />
        <IronMat />
      </mesh>
      <mesh position={[0, 0.082, 0]}>
        <torusGeometry args={[0.026, 0.008, 6, 14]} />
        <IronMat />
      </mesh>
      {/* Geschwungener Schirm statt Kegel */}
      <mesh geometry={capGeo} position={[0, 0.015, 0]} castShadow>
        <IronMat color="#4a3b2c" />
      </mesh>
      {/* Bauchiges Glas mit Kerze und Flamme */}
      <mesh geometry={glassGeo} position={[0, -0.02, 0]}>
        <meshStandardMaterial
          ref={glassRef}
          color="#fff3ce"
          emissive="#ffca72"
          emissiveIntensity={0.8}
          roughness={0.25}
          transparent
          opacity={0.92}
        />
      </mesh>
      <mesh position={[0, -0.072, 0]}>
        <cylinderGeometry args={[0.021, 0.024, 0.065, 10]} />
        <meshStandardMaterial color="#f2e6cc" roughness={0.6} />
      </mesh>
      <mesh position={[0, -0.022, 0]} scale={[0.7, 1.5, 0.7]}>
        <sphereGeometry args={[0.014, 8, 8]} />
        <meshStandardMaterial
          color="#fff2cb"
          emissive="#ffb84d"
          emissiveIntensity={2.0}
          roughness={0.3}
        />
      </mesh>
      {/* Schmiedeeiserner Rahmen: Eckpfosten + Bodenplatte + Knopf */}
      <InstancedBoxes items={framePosts} surface="metal" tint="#8a8a8a" roughness={0.48} metalness={0.78} />
      <mesh position={[0, -0.118, 0]} castShadow>
        <cylinderGeometry args={[0.088, 0.068, 0.03, 16]} />
        <IronMat color="#4a3b2c" />
      </mesh>
      <mesh position={[0, -0.148, 0]}>
        <sphereGeometry args={[0.019, 10, 8]} />
        <IronMat />
      </mesh>
      {children}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Pergola-Gebälk (Evening Field)                                      */
/* ------------------------------------------------------------------ */

export function PergolaFrameProp() {
  const timber = useMemo(() => {
    const items = [];
    for (const side of [-1, 1]) {
      const x = side * 1.8;
      // Pfosten (Maße wie alt: 0.20 x 2.40, Mitte y=1.35)
      items.push({ position: [x, 1.35, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [0.2, 2.4, 0.2] as [number, number, number], color: '#886448' });
      // Basisschuh + Zierbänder + Kapitell
      items.push({ position: [x, 0.34, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [0.26, 0.2, 0.26] as [number, number, number], color: '#6b4c30' });
      items.push({ position: [x, 0.62, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [0.235, 0.06, 0.235] as [number, number, number], color: '#755334' });
      items.push({ position: [x, 2.24, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [0.235, 0.06, 0.235] as [number, number, number], color: '#755334' });
      items.push({ position: [x, 2.38, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [0.3, 0.1, 0.3] as [number, number, number], color: '#7d5a3c' });
      // Knieband Pfosten -> Sturz
      items.push({ position: [side * 1.44, 2.1, 0] as [number, number, number], rotation: [0, 0, side * 0.72] as [number, number, number], scale: [0.09, 0.92, 0.12] as [number, number, number], color: '#7d5a3c' });
    }
    // Sturz + Deckleiste (Sturzmaße wie alt)
    items.push({ position: [0, 2.52, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [4.25, 0.18, 0.26] as [number, number, number], color: '#7a593f' });
    items.push({ position: [0, 2.635, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [4.35, 0.05, 0.31] as [number, number, number], color: '#886448' });
    // Sparren mit gestuftem Sparrenfuß
    for (const rx of [-1.4, -0.7, 0, 0.7, 1.4]) {
      items.push({ position: [rx, 2.71, 0] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [0.1, 0.1, 0.92] as [number, number, number], color: '#8b674b' });
      for (const sz of [-1, 1]) {
        items.push({ position: [rx, 2.645, sz * 0.4] as [number, number, number], rotation: [0, 0, 0] as [number, number, number], scale: [0.09, 0.05, 0.18] as [number, number, number], color: '#7d5a3c' });
      }
    }
    return items;
  }, []);
  const plinths = useMemo(
    () =>
      [-1, 1].flatMap((side) => [
        {
          position: [side * 1.8, 0.12, 0] as [number, number, number],
          rotation: [0, 0, 0] as [number, number, number],
          scale: [0.42, 0.24, 0.42] as [number, number, number],
          color: '#b4ac9c',
        },
        {
          position: [side * 1.8, 0.265, 0] as [number, number, number],
          rotation: [0, 0, 0] as [number, number, number],
          scale: [0.48, 0.05, 0.48] as [number, number, number],
          color: '#a89f8e',
        },
      ]),
    [],
  );
  return (
    <group>
      <InstancedBoxes items={plinths} surface="stone" tint="#e9e2d4" roughness={0.9} />
      <InstancedBoxes items={timber} surface="wood" tint="#e9e2d4" roughness={0.85} />
      {/* Holznägel an Sturz- und Knieband-Verbindungen */}
      {[-1.8, 1.8].map((x) => (
        <group key={x}>
          <mesh position={[x, 2.52, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.022, 0.022, 0.32, 8]} />
            <WoodMat color="#5d422a" />
          </mesh>
          <mesh position={[x * 0.92, 1.82, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.018, 0.018, 0.16, 8]} />
            <WoodMat color="#5d422a" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Hügel-Pavillon (OuterWorld-Landmarke aller Welten)                  */
/* ------------------------------------------------------------------ */

export function PavilionProp({ roofColor }: { roofColor: string }) {
  const postGeo = useGeo(() => lathe(PAVILION_POST_PROFILE, 14));
  const planks = useMemo(() => buildPavilionDeckPlanks(), []);
  const shingleGeo = useGeo(() => new THREE.BoxGeometry(1, 1, 1));
  const shingleTex = useMemo(() => getProceduralTextureSet('shingle', 1, 1), []);
  const shingleMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: shingleTex.map,
        normalMap: shingleTex.normalMap,
        normalScale: new THREE.Vector2(0.65, 0.65),
        roughnessMap: shingleTex.roughnessMap,
        aoMap: shingleTex.aoMap,
        aoMapIntensity: 0.45,
        roughness: 0.82,
      }),
    [shingleTex],
  );
  useEffect(() => () => shingleMat.dispose(), [shingleMat]);

  const shingleItems = useMemo<InstanceSpec[]>(() => {
    const items: InstanceSpec[] = [];
    const slope = PAVILION_ROOF.slopeAngle;
    const base = new THREE.Color(roofColor);
    buildPavilionShingleRings().forEach((ring, ringIdx) => {
      for (let i = 0; i < ring.count; i++) {
        const a = ((i + (ringIdx % 2) * 0.5) / ring.count) * Math.PI * 2;
        const tangent = new THREE.Vector3(-Math.sin(a), 0, Math.cos(a));
        const normal = new THREE.Vector3(
          Math.cos(a) * Math.sin(slope),
          Math.cos(slope),
          Math.sin(a) * Math.sin(slope),
        );
        const upslope = new THREE.Vector3(
          -Math.cos(a) * Math.cos(slope),
          Math.sin(slope),
          -Math.sin(a) * Math.cos(slope),
        );
        const matrix = new THREE.Matrix4().makeBasis(tangent, normal, upslope);
        matrix.setPosition(
          Math.cos(a) * ring.radius + normal.x * 0.02,
          ring.y + normal.y * 0.02,
          Math.sin(a) * ring.radius + normal.z * 0.02,
        );
        matrix.multiply(
          new THREE.Matrix4().makeScale(ring.width, 0.028, ring.length),
        );
        const tint = base.clone();
        tint.offsetHSL(0, 0, ((i * 7 + ringIdx * 3) % 5 - 2) * 0.018);
        items.push({ matrix, color: `#${tint.getHexString()}` });
      }
    });
    return items;
  }, [roofColor]);

  const postAngles = [0, 1, 2, 3, 4, 5].map((i) => (i / 6) * Math.PI * 2);
  const postTops = postAngles.map(
    (a) => [Math.cos(a) * 1.85, 2.44, Math.sin(a) * 1.85] as [number, number, number],
  );

  return (
    <group>
      {/* Steinsockel + Plankendeck statt glatter Achteck-Scheibe */}
      <mesh position={[0, 0.12, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[2.5, 2.62, 0.24, 8]} />
        <StoneMat color="#9a8d7a" />
      </mesh>
      <InstancedBoxes items={planks} surface="wood" tint="#e9e2d4" roughness={0.88} />
      {/* Gedrechselte Pfosten auf den alten Positionen (r=1.85) */}
      {postAngles.map((a, i) => (
        <mesh
          key={i}
          geometry={postGeo}
          position={[Math.cos(a) * 1.85, 0.28, Math.sin(a) * 1.85]}
          castShadow
          receiveShadow
        >
          <WoodMat color="#7c5b40" roughness={0.86} />
        </mesh>
      ))}
      {/* Ringbalken zwischen den Pfostenköpfen + Kniebänder */}
      {postTops.map((top, i) => {
        const next = postTops[(i + 1) % postTops.length];
        const mid: [number, number, number] = [
          (top[0] + next[0]) / 2,
          2.44,
          (top[2] + next[2]) / 2,
        ];
        return (
          <group key={i}>
            <BeamBetween from={top} to={next} radius={0.055}>
              <WoodMat color="#755334" />
            </BeamBetween>
            <BeamBetween
              from={[top[0], 2.02, top[2]]}
              to={[mid[0], 2.42, mid[2]]}
              radius={0.03}
            >
              <WoodMat color="#7d5a3c" />
            </BeamBetween>
          </group>
        );
      })}
      {/* Geländer wie bisher (eine Seite als Eingang offen) */}
      {[0, 1, 2, 3, 4].map((i) => {
        const midAng = ((i + 0.5) / 6) * Math.PI * 2;
        return (
          <group
            key={`pav-rail-${i}`}
            position={[Math.cos(midAng) * 1.6, 0.28, Math.sin(midAng) * 1.6]}
            rotation={[0, -midAng, 0]}
          >
            <Railing
              length={1.8}
              height={0.72}
              color="#7c5b40"
              tier={currentArchitectureDetailTier()}
            />
          </group>
        );
      })}
      {/* Schindeldach: Unterkegel + instanzierte Schindelreihen */}
      <mesh position={[0, 3.01, 0]} castShadow>
        <coneGeometry args={[2.58, 1.18, 24]} />
        <meshStandardMaterial
          color={roofColor}
          map={shingleTex.map}
          normalMap={shingleTex.normalMap}
          roughness={0.85}
        />
      </mesh>
      <Instanced geometry={shingleGeo} material={shingleMat} items={shingleItems} />
      <mesh position={[0, PAVILION_ROOF.eaveY, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[2.6, 0.035, 8, 40]} />
        <WoodMat color="#5d422a" />
      </mesh>
      {/* Firstknauf */}
      <mesh position={[0, 3.64, 0]} castShadow>
        <sphereGeometry args={[0.09, 12, 10]} />
        <WoodMat color="#6b4c30" />
      </mesh>
      <mesh position={[0, 3.76, 0]} castShadow>
        <coneGeometry args={[0.045, 0.16, 10]} />
        <IronMat color="#8a6f3f" />
      </mesh>
      {/* Hängelaterne an langer Kette bis unter den First */}
      <mesh position={[0, 3.02, 0]}>
        <cylinderGeometry args={[0.01, 0.01, 1.0, 6]} />
        <IronMat />
      </mesh>
      <group position={[0, 2.3, 0]}>
        <ForgedLanternProp />
      </group>
    </group>
  );
}

/* ------------------------------------------------------------------ */
/* Gefallene Stämme (OuterWorld, alle instanziert)                     */
/* ------------------------------------------------------------------ */

export function FallenLogsLayer({
  logs,
}: {
  logs: ReadonlyArray<FallenLogPlacement & { color?: string }>;
}) {
  const logGeo = useGeo(() =>
    createTaperedBranchGeometry(
      [
        [-0.775, 0, 0.02],
        [-0.3, 0.02, -0.02],
        [0.25, -0.01, 0.02],
        [0.775, 0, -0.01],
      ],
      0.21,
      0.175,
      {
        tubularSegments: 14,
        radialSegments: 10,
        ridgeAmplitude: 0.06,
        seed: 61,
        mossAmount: 0.55,
      },
    ),
  );
  const capGeo = useGeo(() => {
    const geo = new THREE.CylinderGeometry(0.185, 0.185, 0.03, 16);
    geo.rotateZ(Math.PI / 2);
    return geo;
  });
  const ringGeo = useGeo(() => {
    const geo = new THREE.TorusGeometry(0.105, 0.009, 6, 20);
    geo.rotateY(Math.PI / 2);
    return geo;
  });
  const mossGeo = useGeo(() => createMossCushionGeometry(67));
  const stubGeo = useGeo(() =>
    createTaperedBranchGeometry(
      [
        [0, 0, 0],
        [0.05, 0.15, 0.02],
        [0.11, 0.25, 0.03],
      ],
      0.052,
      0.026,
      { tubularSegments: 6, radialSegments: 7, seed: 71 },
    ),
  );
  const barkTex = useMemo(() => getProceduralTextureSet('bark', 1, 2), []);
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  const mossTex = useMemo(() => getProceduralTextureSet('moss', 1, 1), []);
  const parts = useMemo(() => buildFallenLogParts(logs), [logs]);

  const logMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: barkTex.map,
        normalMap: barkTex.normalMap,
        normalScale: BARK_N,
        roughnessMap: barkTex.roughnessMap,
        aoMap: barkTex.aoMap,
        aoMapIntensity: 0.45,
        roughness: 0.92,
      }),
    [barkTex],
  );
  const capMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#c8a878',
        map: woodTex.map,
        normalMap: woodTex.normalMap,
        normalScale: WOOD_N,
        roughness: 0.88,
      }),
    [woodTex],
  );
  const ringMat = useMemo(
    () => new THREE.MeshStandardMaterial({ color: '#8a6a44', roughness: 0.9 }),
    [],
  );
  const mossMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#58844c',
        vertexColors: true,
        map: mossTex.map,
        normalMap: mossTex.normalMap,
        normalScale: MOSS_N,
        roughness: 0.95,
      }),
    [mossTex],
  );
  useEffect(
    () => () => {
      logMat.dispose();
      capMat.dispose();
      ringMat.dispose();
      mossMat.dispose();
    },
    [logMat, capMat, ringMat, mossMat],
  );

  const logItems = useMemo<InstanceSpec[]>(
    () =>
      parts.logs.map((log, i) => ({
        matrix: composeMatrix([log.x, log.y, log.z], [0, log.rotY, 0], log.scale),
        color: logs[i]?.color ?? '#7a5c42',
      })),
    [parts, logs],
  );
  const capItems = useMemo<InstanceSpec[]>(
    () =>
      parts.endCaps.map((cap) => ({
        matrix: composeMatrix([cap.x, cap.y, cap.z], [0, cap.rotY, 0], cap.scale),
      })),
    [parts],
  );
  const ringItems = useMemo<InstanceSpec[]>(
    () =>
      parts.endCaps.flatMap((cap) => {
        // Wachstumsringe knapp außerhalb der Schnittfläche.
        const dirX = Math.cos(cap.rotY);
        const dirZ = -Math.sin(cap.rotY);
        return [1, 0.58].map((ringScale) => ({
          matrix: composeMatrix(
            [
              cap.x + dirX * cap.side * 0.018 * cap.scale,
              cap.y,
              cap.z + dirZ * cap.side * 0.018 * cap.scale,
            ],
            [0, cap.rotY, 0],
            cap.scale * ringScale,
          ),
        }));
      }),
    [parts],
  );
  const mossItems = useMemo<InstanceSpec[]>(
    () =>
      parts.moss.map((moss) => ({
        matrix: composeMatrix(
          [moss.x, moss.y, moss.z],
          [0, moss.rotY, 0],
          [moss.scale * 1.5, moss.scale * 0.8, moss.scale * 1.05],
        ),
      })),
    [parts],
  );
  const stubItems = useMemo<InstanceSpec[]>(
    () =>
      parts.stubs.map((stub, i) => ({
        matrix: composeMatrix(
          [stub.x, stub.y, stub.z],
          [0, stub.rotY + i * 0.7, 0],
          stub.scale,
        ),
        color: logs[Math.min(i, logs.length - 1)]?.color ?? '#7a5c42',
      })),
    [parts, logs],
  );

  return (
    <group>
      <Instanced geometry={logGeo} material={logMat} items={logItems} />
      <Instanced geometry={capGeo} material={capMat} items={capItems} />
      <Instanced geometry={ringGeo} material={ringMat} items={ringItems} castShadow={false} />
      <Instanced geometry={mossGeo} material={mossMat} items={mossItems} castShadow={false} />
      <Instanced geometry={stubGeo} material={logMat} items={stubItems} />
    </group>
  );
}
