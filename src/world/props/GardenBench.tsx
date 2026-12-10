import { useEffect, useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { getProceduralTextureSet } from '../proceduralTextures';
import { getFirstMeadowHeight } from '../terrainMath';
import { useGameStore } from '../../state/useGameStore';
import {
  getSitRootYForSurface,
  SEAT_SURFACE_Y,
} from '../placementGeometry';

function createBenchFrameSideGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Scrolled side profile: front leg -> seat rail -> curved backrest -> back leg
  shape.moveTo(-0.34, 0.0);
  shape.lineTo(-0.27, 0.0);
  shape.lineTo(-0.26, 0.42);
  shape.lineTo(0.24, 0.42);
  shape.lineTo(0.29, 0.0);
  shape.lineTo(0.36, 0.0);
  shape.lineTo(0.32, 0.46);
  // Swept backrest post
  shape.quadraticCurveTo(0.38, 0.72, 0.42, 0.94);
  shape.lineTo(0.35, 0.95);
  shape.quadraticCurveTo(0.31, 0.72, 0.25, 0.48);
  // Armrest curve
  shape.lineTo(-0.22, 0.48);
  shape.quadraticCurveTo(-0.28, 0.64, -0.16, 0.65);
  shape.lineTo(0.24, 0.65);
  shape.lineTo(0.25, 0.6);
  shape.lineTo(-0.15, 0.6);
  shape.quadraticCurveTo(-0.22, 0.59, -0.22, 0.48);
  shape.lineTo(-0.31, 0.48);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  geom.translate(0, 0, -0.0225);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createHeartPlaqueGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.025);
  s.bezierCurveTo(0.032, 0.0, 0.038, 0.035, 0.016, 0.042);
  s.bezierCurveTo(0.005, 0.045, 0, 0.033, 0, 0.028);
  s.bezierCurveTo(0, 0.033, -0.005, 0.045, -0.016, 0.042);
  s.bezierCurveTo(-0.038, 0.035, -0.032, 0.0, 0, -0.025);

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
  });
  geom.computeVertexNormals();
  return geom;
}

const BENCH_X = -3.85;
const BENCH_Z = -3.35;
const BENCH_ROT_Y = 0.64;

export function getGardenBenchSitSpot() {
  const benchY = getFirstMeadowHeight(BENCH_X, BENCH_Z) - 0.01;
  return {
    label: 'die Gartenbank',
    seatX: BENCH_X + Math.sin(BENCH_ROT_Y) * 0.06,
    seatY: benchY + getSitRootYForSurface(SEAT_SURFACE_Y.gardenBench),
    seatZ: BENCH_Z + Math.cos(BENCH_ROT_Y) * 0.06,
    seatYaw: BENCH_ROT_Y,
    returnX: BENCH_X + Math.sin(BENCH_ROT_Y) * 0.88,
    returnZ: BENCH_Z + Math.cos(BENCH_ROT_Y) * 0.88,
  };
}

export function GardenBench() {
  const benchY = useMemo(() => getFirstMeadowHeight(BENCH_X, BENCH_Z) - 0.01, []);
  const sideFrameGeo = useMemo(() => createBenchFrameSideGeometry(), []);
  const heartPlaqueGeo = useMemo(() => createHeartPlaqueGeometry(), []);
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 2, 1), []);
  const ironTex = useMemo(() => getProceduralTextureSet('metal', 1, 1), []);
  const woodNormalScale = useMemo(() => new THREE.Vector2(0.5, 0.5), []);
  const ironNormalScale = useMemo(() => new THREE.Vector2(0.25, 0.25), []);
  const sitOnTarget = useGameStore((state) => state.sitOnTarget);

  useEffect(() => {
    return () => {
      sideFrameGeo.dispose();
      heartPlaqueGeo.dispose();
      document.body.style.cursor = 'auto';
    };
  }, [sideFrameGeo, heartPlaqueGeo]);

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();
    const isFreeCam = useGameStore.getState().cameraMode === 'free';
    sitOnTarget({
      ...getGardenBenchSitSpot(),
      focusPreset: isFreeCam ? 'bench' : undefined,
    });
  };

  const seatSlats = [
    { y: 0.45, z: 0.22, rotX: -0.04 },
    { y: 0.445, z: 0.08, rotX: 0.0 },
    { y: 0.445, z: -0.06, rotX: 0.02 },
    { y: 0.455, z: -0.2, rotX: 0.08 },
  ];

  const backSlats = [
    { y: 0.62, z: -0.28, rotX: -0.18 },
    { y: 0.75, z: -0.31, rotX: -0.18 },
    { y: 0.88, z: -0.34, rotX: -0.18 },
  ];

  return (
    <group
      position={[BENCH_X, benchY, BENCH_Z]}
      rotation={[0, BENCH_ROT_Y, 0]}
      onClick={handleClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Left & Right Scrolled Bronze-Iron Side Frames */}
      <mesh geometry={sideFrameGeo} position={[-0.72, 0, 0]} castShadow receiveShadow>
        <meshStandardMaterial
          color="#3c463e"
          map={ironTex.map}
          normalMap={ironTex.normalMap}
          normalScale={ironNormalScale}
          roughnessMap={ironTex.roughnessMap}
          aoMap={ironTex.aoMap}
          aoMapIntensity={0.55}
          roughness={0.9}
          metalness={0.76}
        />
      </mesh>
      <mesh geometry={sideFrameGeo} position={[0.72, 0, 0]} castShadow receiveShadow>
        <meshStandardMaterial
          color="#3c463e"
          map={ironTex.map}
          normalMap={ironTex.normalMap}
          normalScale={ironNormalScale}
          roughnessMap={ironTex.roughnessMap}
          aoMap={ironTex.aoMap}
          aoMapIntensity={0.55}
          roughness={0.9}
          metalness={0.76}
        />
      </mesh>

      {/* Under-seat structural cross bar */}
      <mesh position={[0, 0.36, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.02, 0.02, 1.44, 10]} />
        <meshStandardMaterial color="#3c463e" roughness={0.36} metalness={0.76} />
      </mesh>

      {/* Wooden Seat Slats */}
      {seatSlats.map((slat, i) => (
        <mesh
          key={`seat-${i}`}
          position={[0, slat.y, slat.z]}
          rotation={[slat.rotX, 0, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[1.56, 0.036, 0.1]} />
          <meshStandardMaterial
            color={i % 2 === 0 ? '#a6754d' : '#9c6c46'}
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughnessMap={woodTex.roughnessMap}
            aoMap={woodTex.aoMap}
            aoMapIntensity={0.55}
            roughness={0.82}
            metalness={0.02}
          />
        </mesh>
      ))}

      {/* Wooden Backrest Slats */}
      {backSlats.map((slat, i) => (
        <mesh
          key={`back-${i}`}
          position={[0, slat.y, slat.z]}
          rotation={[slat.rotX, 0, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[1.56, 0.085, 0.035]} />
          <meshStandardMaterial
            color={i === 1 ? '#ad7c52' : '#9c6c46'}
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughnessMap={woodTex.roughnessMap}
            aoMap={woodTex.aoMap}
            aoMapIntensity={0.55}
            roughness={0.8}
            metalness={0.02}
          />
        </mesh>
      ))}

      {/* Small Warm Brass Heart Accent on Top Backrest */}
      <mesh
        geometry={heartPlaqueGeo}
        position={[0, 0.885, -0.32]}
        rotation={[-0.18, 0, 0]}
        castShadow
      >
        <meshStandardMaterial color="#cfa15a" roughness={0.24} metalness={0.86} />
      </mesh>
    </group>
  );
}
