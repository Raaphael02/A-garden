import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { getProceduralTextureSet } from '../proceduralTextures';
import { smoothVertexNormals } from '../organicGeometries';
import { getFirstMeadowHeight } from '../terrainMath';
import { useGameStore } from '../../state/useGameStore';
import { getAtmosphereElapsedSec } from '../atmosphereCatalog';
import { resolveWindForStoreState } from '../windSystem';
import { MEADOW_HERO_TREE_POS } from './firstMeadowPropLayout';

function createTaperedBranchGeometry(
  points: THREE.Vector3[],
  baseRadius: number,
  tipRadius: number,
  tubularSegments = 16,
  radialSegments = 10,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const geom = new THREE.TubeGeometry(curve, tubularSegments, 1, radialSegments, false);
  const pos = geom.attributes.position as THREE.BufferAttribute;

  const ringStride = radialSegments + 1;
  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    const center = curve.getPointAt(t);
    // Smooth flare near roots (t < 0.15) and natural taper toward tips
    const rootFlare = t < 0.18 ? 1 + (1 - t / 0.18) * 0.42 : 1;
    const radius = THREE.MathUtils.lerp(baseRadius, tipRadius, t) * rootFlare;

    for (let j = 0; j < ringStride; j++) {
      const idx = i * ringStride + j;
      const vx = pos.getX(idx) - center.x;
      const vy = pos.getY(idx) - center.y;
      const vz = pos.getZ(idx) - center.z;
      pos.setXYZ(idx, center.x + vx * radius, center.y + vy * radius, center.z + vz * radius);
    }
  }

  smoothVertexNormals(geom);
  geom.computeBoundingSphere();
  return geom;
}

function createLeafClusterGeometry(seedOffset: number): THREE.BufferGeometry {
  const geom = new THREE.IcosahedronGeometry(1, 3);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const puff =
      1 +
      0.16 * Math.sin(x * 3.3 + seedOffset) * Math.cos(z * 2.9 - seedOffset) +
      0.1 * Math.sin(y * 4.4 + x * 2.1) +
      0.045 * Math.cos((x + z) * 6.8);

    const ySquash = y < 0 ? 0.7 : 0.88;
    pos.setXYZ(i, x * puff, y * puff * ySquash, z * puff);

    const h = THREE.MathUtils.clamp((y + 1) * 0.5, 0, 1);
    const ao = THREE.MathUtils.lerp(0.76, 1.12, h);
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao * (0.99 + h * 0.04);
    colors[i * 3 + 2] = ao * 0.96;
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  smoothVertexNormals(geom);
  geom.computeBoundingSphere();
  return geom;
}

const TREE_X = MEADOW_HERO_TREE_POS.x;
const TREE_Z = MEADOW_HERO_TREE_POS.z;

interface CanopyLobe {
  pos: [number, number, number];
  scale: [number, number, number];
  color: string;
  phase: number;
  geoIndex: number;
}

const CANOPY_LOBES: CanopyLobe[] = [
  { pos: [0.0, 4.35, 0.0], scale: [1.48, 1.18, 1.44], color: '#5f9049', phase: 0.0, geoIndex: 0 },
  { pos: [-1.02, 3.88, 0.52], scale: [1.08, 0.92, 1.06], color: '#6b9d52', phase: 0.9, geoIndex: 1 },
  { pos: [1.22, 3.9, 0.65], scale: [1.25, 0.96, 1.18], color: '#76a75a', phase: 1.7, geoIndex: 2 },
  { pos: [0.25, 3.95, -1.05], scale: [1.28, 1.0, 1.16], color: '#558344', phase: 2.3, geoIndex: 0 },
  { pos: [-0.82, 3.72, -0.7], scale: [0.98, 0.85, 0.96], color: '#5a8a47', phase: 3.1, geoIndex: 1 },
  { pos: [1.05, 3.55, -0.55], scale: [1.08, 0.85, 1.02], color: '#679950', phase: 3.9, geoIndex: 2 },
  { pos: [0.15, 4.95, 0.15], scale: [1.15, 0.9, 1.1], color: '#7db05e', phase: 4.6, geoIndex: 1 },
  { pos: [-0.58, 4.65, 0.42], scale: [0.92, 0.78, 0.9], color: '#75a758', phase: 5.2, geoIndex: 2 },
  { pos: [0.85, 4.5, 0.45], scale: [0.98, 0.8, 0.94], color: '#84b765', phase: 5.8, geoIndex: 0 },
  { pos: [-1.28, 3.42, 0.18], scale: [0.82, 0.72, 0.8], color: '#61934b', phase: 1.3, geoIndex: 2 },
  { pos: [1.62, 3.4, 0.2], scale: [0.92, 0.74, 0.9], color: '#6fa154', phase: 2.8, geoIndex: 0 },
];

export function MeadowTree() {
  const canopyGroupRef = useRef<THREE.Group>(null);
  const lobeRefs = useRef<Array<THREE.Mesh | null>>([]);
  const treeY = useMemo(() => getFirstMeadowHeight(TREE_X, TREE_Z) - 0.08, []);
  const barkTex = useMemo(() => getProceduralTextureSet('bark', 2, 4), []);
  const foliageTex = useMemo(() => getProceduralTextureSet('foliage', 2, 2), []);
  const barkNormalScale = useMemo(() => new THREE.Vector2(1.15, 1.15), []);
  const foliageNormalScale = useMemo(() => new THREE.Vector2(0.6, 0.6), []);
  const foliageSheenColor = useMemo(() => new THREE.Color('#b4dc8e'), []);

  const trunkGeo = useMemo(
    () =>
      createTaperedBranchGeometry(
        [
          new THREE.Vector3(0, 0, 0),
          new THREE.Vector3(0.06, 0.9, 0.04),
          new THREE.Vector3(-0.04, 1.95, 0.08),
          new THREE.Vector3(0.02, 2.85, 0.03),
          new THREE.Vector3(0.0, 3.55, 0.0),
        ],
        0.35,
        0.13,
        22,
        14,
      ),
    [],
  );

  const branchGeos = useMemo(
    () => [
      createTaperedBranchGeometry(
        [
          new THREE.Vector3(0.0, 2.3, 0.04),
          new THREE.Vector3(-0.48, 2.85, 0.26),
          new THREE.Vector3(-0.96, 3.5, 0.46),
        ],
        0.13,
        0.045,
        12,
        9,
      ),
      createTaperedBranchGeometry(
        [
          new THREE.Vector3(0.02, 2.45, 0.04),
          new THREE.Vector3(0.62, 3.0, 0.34),
          new THREE.Vector3(1.22, 3.6, 0.56),
        ],
        0.13,
        0.045,
        12,
        9,
      ),
      createTaperedBranchGeometry(
        [
          new THREE.Vector3(0.0, 2.65, 0.02),
          new THREE.Vector3(0.14, 3.2, -0.52),
          new THREE.Vector3(0.24, 3.7, -0.96),
        ],
        0.11,
        0.04,
        12,
        8,
      ),
      createTaperedBranchGeometry(
        [
          new THREE.Vector3(-0.02, 2.2, 0.02),
          new THREE.Vector3(-0.48, 2.75, -0.45),
          new THREE.Vector3(-0.88, 3.35, -0.72),
        ],
        0.1,
        0.038,
        10,
        8,
      ),
      createTaperedBranchGeometry(
        [
          new THREE.Vector3(0.75, 3.12, 0.39),
          new THREE.Vector3(1.18, 3.4, 0.12),
          new THREE.Vector3(1.52, 3.45, 0.16),
        ],
        0.065,
        0.024,
        8,
        7,
      ),
    ],
    [],
  );

  const rootGeos = useMemo(
    () =>
      [0.35, 1.55, 2.8, 4.1, 5.35].map((ang) =>
        createTaperedBranchGeometry(
          [
            new THREE.Vector3(Math.cos(ang) * 0.18, 0.56, Math.sin(ang) * 0.18),
            new THREE.Vector3(Math.cos(ang) * 0.42, 0.18, Math.sin(ang) * 0.42),
            new THREE.Vector3(Math.cos(ang) * 0.72, 0.03, Math.sin(ang) * 0.72),
            new THREE.Vector3(Math.cos(ang) * 0.94, -0.04, Math.sin(ang) * 0.94),
          ],
          0.11,
          0.03,
          10,
          7,
        ),
      ),
    [],
  );

  const leafGeos = useMemo(
    () => [
      createLeafClusterGeometry(0.4),
      createLeafClusterGeometry(2.1),
      createLeafClusterGeometry(4.3),
    ],
    [],
  );

  useEffect(() => {
    return () => {
      trunkGeo.dispose();
      branchGeos.forEach((g) => g.dispose());
      rootGeos.forEach((g) => g.dispose());
      leafGeos.forEach((g) => g.dispose());
    };
  }, [trunkGeo, branchGeos, rootGeos, leafGeos]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const wind = resolveWindForStoreState(
      useGameStore.getState(),
      getAtmosphereElapsedSec(),
    );
    const gust =
      (1 + Math.sin(t * 0.35) * 0.28 + Math.cos(t * 0.72) * 0.14) *
      wind.swayMultiplier *
      0.85;
    if (canopyGroupRef.current) {
      canopyGroupRef.current.rotation.z = Math.sin(t * 0.55) * 0.018 * gust;
      canopyGroupRef.current.rotation.x = Math.cos(t * 0.42) * 0.013 * gust;
    }
    lobeRefs.current.forEach((mesh, idx) => {
      if (!mesh) return;
      const lobe = CANOPY_LOBES[idx];
      if (!lobe) return;
      mesh.rotation.y = Math.sin(t * 0.7 + lobe.phase) * 0.038 * gust;
      mesh.rotation.z = Math.cos(t * 1.1 + lobe.phase) * 0.015 * gust;
      mesh.position.y = lobe.pos[1] + Math.sin(t * 0.9 + lobe.phase) * 0.022;
    });
  });

  const focusCameraOnPoint = useGameStore((state) => state.focusCameraOnPoint);

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

  const handleTreeClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();
    focusCameraOnPoint([TREE_X, treeY + 2.1, TREE_Z], [4.6, 2.1, 5.4]);
  };

  return (
    <group
      position={[TREE_X, treeY, TREE_Z]}
      onClick={handleTreeClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Main Tapered Trunk */}
      <mesh geometry={trunkGeo} castShadow receiveShadow>
        <meshStandardMaterial
          color="#765842"
          map={barkTex.map}
          normalMap={barkTex.normalMap}
          normalScale={barkNormalScale}
          roughnessMap={barkTex.roughnessMap}
          aoMap={barkTex.aoMap}
          aoMapIntensity={0.6}
          roughness={0.94}
          metalness={0.0}
        />
      </mesh>

      {/* Primary & Secondary Boughs */}
      {branchGeos.map((geo, idx) => (
        <mesh key={idx} geometry={geo} castShadow receiveShadow>
          <meshStandardMaterial
            color="#71533e"
            map={barkTex.map}
            normalMap={barkTex.normalMap}
            normalScale={barkNormalScale}
            roughnessMap={barkTex.roughnessMap}
          aoMap={barkTex.aoMap}
          aoMapIntensity={0.6}
            roughness={0.93}
            metalness={0.0}
          />
        </mesh>
      ))}

      {/* Organic Spreading Surface Roots */}
      {rootGeos.map((geo, idx) => (
        <mesh key={`root-${idx}`} geometry={geo} castShadow receiveShadow>
          <meshStandardMaterial
            color="#6b503c"
            map={barkTex.map}
            normalMap={barkTex.normalMap}
            normalScale={barkNormalScale}
            roughnessMap={barkTex.roughnessMap}
          aoMap={barkTex.aoMap}
          aoMapIntensity={0.6}
            roughness={0.94}
          />
        </mesh>
      ))}

      {/* Gently Swaying Multi-Lobe Leaf Canopy */}
      <group ref={canopyGroupRef}>
        {CANOPY_LOBES.map((lobe, idx) => (
          <mesh
            key={idx}
            ref={(el) => {
              lobeRefs.current[idx] = el;
            }}
            geometry={leafGeos[lobe.geoIndex]}
            position={lobe.pos}
            scale={lobe.scale}
            castShadow
            receiveShadow
          >
            <meshPhysicalMaterial
              vertexColors
              color={lobe.color}
              map={foliageTex.map}
              normalMap={foliageTex.normalMap}
              normalScale={foliageNormalScale}
              roughnessMap={foliageTex.roughnessMap}
              aoMap={foliageTex.aoMap}
              aoMapIntensity={0.45}
              roughness={0.8}
              sheen={0.32}
              sheenRoughness={0.72}
              sheenColor={foliageSheenColor}
              metalness={0.0}
            />
          </mesh>
        ))}
      </group>
    </group>
  );
}
