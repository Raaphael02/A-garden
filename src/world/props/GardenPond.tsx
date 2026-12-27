/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { playFrogCroakSound } from '../../audio/gentleSounds';
import {
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
} from '../atmosphereCatalog';
import { getFrogActivity, getKoiActivity } from '../wildlifeActivity';
import { getSharedUnderwaterImmersion } from '../specialContents';
import { characterMotionState } from '../../character/characterState';
import { useGameStore } from '../../state/useGameStore';
import {
  cloneProceduralTextureSet,
  disposeProceduralTextureSet,
  getProceduralTextureSet,
} from '../proceduralTextures';
import { RockInstances } from './RockInstances';
import { StaticBatch } from '../StaticBatch';
import { STATIC_BATCH_ROOT_NAME } from '../staticBatch';
import {
  getFirstMeadowHeight,
  getPondContourScale,
  getPondWaterY,
  POND_CENTER,
  POND_RADIUS_X,
  POND_RADIUS_Z,
  POND_WATER_Y,
} from '../terrainMath';
import { createPondWaterGeometry } from './pondWaterGeometry';
import { createBotanicalLotusFlowerGeometry } from '../organicGeometries';

function createLilyPadGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const radius = 0.24;
  const notchHalfAngle = 0.24;
  const steps = 32;

  shape.moveTo(0, 0);
  for (let i = 0; i <= steps; i++) {
    const angle =
      notchHalfAngle + (i / steps) * (Math.PI * 2 - notchHalfAngle * 2);
    const r = radius * (1 + 0.04 * Math.sin(angle * 4));
    shape.lineTo(Math.cos(angle) * r, Math.sin(angle) * r);
  }
  shape.lineTo(0, 0);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  geom.rotateX(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createReedBladeGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.02, 0.26, 0.01),
    new THREE.Vector3(0.06, 0.52, 0.02),
    new THREE.Vector3(0.11, 0.72, 0.03),
  ]);
  const geom = new THREE.TubeGeometry(curve, 12, 0.014, 6, false);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const taper = Math.max(0.18, 1 - y / 0.82);
    pos.setX(i, pos.getX(i) * (0.4 + 0.6 * taper));
    pos.setZ(i, pos.getZ(i) * (0.4 + 0.6 * taper));
  }
  geom.computeVertexNormals();
  return geom;
}

function createKoiBodyGeometry(): THREE.BufferGeometry {
  // Lathe along Y from tail peduncle (-0.115) to rounded snout (+0.115), then rotate onto +Z axis
  const pts = [
    new THREE.Vector2(0.0, -0.115),
    new THREE.Vector2(0.012, -0.1),
    new THREE.Vector2(0.022, -0.065),
    new THREE.Vector2(0.036, -0.02),
    new THREE.Vector2(0.045, 0.025),
    new THREE.Vector2(0.042, 0.065),
    new THREE.Vector2(0.03, 0.095),
    new THREE.Vector2(0.014, 0.112),
    new THREE.Vector2(0.0, 0.118),
  ];
  const geom = new THREE.LatheGeometry(pts, 16);
  geom.scale(0.84, 1.0, 1.08);
  geom.rotateX(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createKoiTailGeometry(): THREE.BufferGeometry {
  // Flowing forked veil-tail extending backward (-Z) from pivot at origin
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.008);
  shape.bezierCurveTo(-0.028, 0.038, -0.078, 0.056, -0.105, 0.042);
  shape.bezierCurveTo(-0.088, 0.018, -0.068, 0.006, -0.052, 0.0);
  shape.bezierCurveTo(-0.068, -0.006, -0.088, -0.018, -0.105, -0.042);
  shape.bezierCurveTo(-0.078, -0.056, -0.028, -0.038, 0, -0.008);
  shape.closePath();

  const geom = new THREE.ShapeGeometry(shape, 10);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createKoiPectoralFinGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.006);
  shape.bezierCurveTo(0.02, 0.018, 0.048, 0.014, 0.054, -0.004);
  shape.bezierCurveTo(0.042, -0.02, 0.016, -0.018, 0, -0.008);
  shape.closePath();
  const geom = new THREE.ShapeGeometry(shape, 8);
  geom.rotateX(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createKoiDorsalFinGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.036, 0);
  shape.bezierCurveTo(0.024, 0.026, -0.012, 0.03, -0.042, 0.018);
  shape.quadraticCurveTo(-0.048, 0.008, -0.044, 0);
  shape.closePath();
  const geom = new THREE.ShapeGeometry(shape, 8);
  geom.rotateY(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createKoiSaddleGeometry(): THREE.BufferGeometry {
  // Smooth dorsal saddle hugging the upper koi Lathe contour instead of a protruding sphere
  const pts = [
    new THREE.Vector2(0.023, -0.064),
    new THREE.Vector2(0.0375, -0.018),
    new THREE.Vector2(0.0462, 0.025),
    new THREE.Vector2(0.0432, 0.065),
    new THREE.Vector2(0.031, 0.092),
  ];
  const geom = new THREE.LatheGeometry(pts, 14, -Math.PI * 0.36, Math.PI * 0.72);
  geom.scale(0.84, 1.0, 1.08);
  geom.rotateX(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createFrogBodyGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.05),
    new THREE.Vector2(0.026, -0.042),
    new THREE.Vector2(0.044, -0.016),
    new THREE.Vector2(0.046, 0.012),
    new THREE.Vector2(0.038, 0.036),
    new THREE.Vector2(0.026, 0.05),
    new THREE.Vector2(0.0, 0.056),
  ];
  const geom = new THREE.LatheGeometry(pts, 14);
  geom.scale(1.06, 1.0, 0.72);
  geom.rotateX(Math.PI / 2 - 0.22);
  geom.computeVertexNormals();
  return geom;
}

function createFrogBellyGeometry(): THREE.BufferGeometry {
  // Flush lower ventral shell matching frog torso underside
  const pts = [
    new THREE.Vector2(0.0, -0.045),
    new THREE.Vector2(0.025, -0.036),
    new THREE.Vector2(0.043, -0.012),
    new THREE.Vector2(0.0445, 0.014),
    new THREE.Vector2(0.036, 0.035),
    new THREE.Vector2(0.0, 0.048),
  ];
  const geom = new THREE.LatheGeometry(pts, 12, Math.PI * 0.62, Math.PI * 0.76);
  geom.scale(1.05, 1.0, 0.74);
  geom.rotateX(Math.PI / 2 - 0.22);
  geom.computeVertexNormals();
  return geom;
}

function createFrogWebFootGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(-0.014, 0.018);
  shape.quadraticCurveTo(-0.006, 0.014, 0, 0.022);
  shape.quadraticCurveTo(0.006, 0.014, 0.014, 0.018);
  shape.lineTo(0, 0);
  shape.closePath();
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.0025,
    bevelEnabled: true,
    bevelThickness: 0.001,
    bevelSize: 0.001,
    bevelSegments: 1,
  });
  geom.rotateX(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createFrogLegGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.012, -0.012),
    new THREE.Vector3(0.024, 0.022, -0.032),
    new THREE.Vector3(0.016, 0.005, -0.045),
    new THREE.Vector3(0.028, 0.002, -0.012),
    new THREE.Vector3(0.042, 0.001, 0.006),
  ]);
  const geom = new THREE.TubeGeometry(curve, 14, 0.011, 8, false);
  geom.computeVertexNormals();
  return geom;
}

interface LilyPadPlacement {
  x: number;
  z: number;
  scale: number;
  rotY: number;
  phase: number;
  hasFlower: boolean;
}

const LILY_PAD_PLACEMENTS: LilyPadPlacement[] = [
  { x: 0.85, z: 0.45, scale: 1.05, rotY: 0.5, phase: 0.0, hasFlower: true },
  { x: 1.25, z: 0.15, scale: 0.82, rotY: 2.1, phase: 1.2, hasFlower: false },
  { x: -1.1, z: -0.55, scale: 0.95, rotY: -1.4, phase: 2.4, hasFlower: true },
  { x: -0.75, z: -0.85, scale: 0.72, rotY: 0.9, phase: 3.1, hasFlower: false },
  { x: 0.15, z: -1.05, scale: 0.88, rotY: 3.8, phase: 4.3, hasFlower: false },
];

interface PondKoiConfig {
  bodyColor: string;
  accentColor: string;
  radiusX: number;
  radiusZ: number;
  speed: number;
  phase: number;
  scale: number;
}

const POND_KOI: ReadonlyArray<PondKoiConfig> = [
  {
    bodyColor: '#ea7c4e',
    accentColor: '#fff4e3',
    radiusX: 1.05,
    radiusZ: 0.72,
    speed: 0.32,
    phase: 0.2,
    scale: 1.0,
  },
  {
    bodyColor: '#f2ba58',
    accentColor: '#fff9e6',
    radiusX: 1.45,
    radiusZ: 0.96,
    speed: -0.25,
    phase: 2.3,
    scale: 0.92,
  },
  {
    bodyColor: '#f5ede1',
    accentColor: '#d95b43',
    radiusX: 0.85,
    radiusZ: 1.15,
    speed: 0.28,
    phase: 4.1,
    scale: 0.86,
  },
];

const POND_RIPPLE_SPOTS: ReadonlyArray<{ x: number; z: number; phase: number }> = [
  { x: -0.55, z: 0.25, phase: 0.0 },
  { x: 0.72, z: -0.35, phase: 1.45 },
  { x: 0.15, z: 0.68, phase: 2.9 },
];

const POND_FROGS: ReadonlyArray<{
  x: number;
  z: number;
  rotY: number;
  color: string;
  phase: number;
}> = [
  { x: 0.88, z: 0.48, rotY: -2.2, color: '#5f944f', phase: 0.6 },
  { x: -1.08, z: -0.52, rotY: 0.8, color: '#6b9d58', phase: 3.1 },
];

function KoiFishMesh({
  koi,
  koiBodyGeometry,
  koiTailGeometry,
  koiFinGeometry,
  koiDorsalGeometry,
  koiSaddleGeometry,
  groupRef,
  tailRef,
}: {
  koi: PondKoiConfig;
  koiBodyGeometry: THREE.BufferGeometry;
  koiTailGeometry: THREE.BufferGeometry;
  koiFinGeometry: THREE.BufferGeometry;
  koiDorsalGeometry: THREE.BufferGeometry;
  koiSaddleGeometry: THREE.BufferGeometry;
  groupRef: (el: THREE.Group | null) => void;
  tailRef: (el: THREE.Mesh | null) => void;
}) {
  return (
    <group
      ref={groupRef} name={STATIC_BATCH_ROOT_NAME}
      position={[POND_CENTER.x, POND_WATER_Y - 0.13, POND_CENTER.z]}
      scale={koi.scale}
    >
      <mesh geometry={koiBodyGeometry}>
        <meshPhysicalMaterial
          color={koi.bodyColor}
          roughness={0.28}
          clearcoat={0.6}
          clearcoatRoughness={0.22}
        />
      </mesh>
      {/* Conformal dorsal saddle pattern (replaces protruding ball) */}
      <mesh geometry={koiSaddleGeometry}>
        <meshPhysicalMaterial color={koi.accentColor} roughness={0.3} clearcoat={0.55} />
      </mesh>
      {/* Flowing dorsal ridge fin */}
      <mesh geometry={koiDorsalGeometry} position={[0, 0.036, 0.01]}>
        <meshStandardMaterial
          color={koi.accentColor}
          transparent
          opacity={0.82}
          roughness={0.38}
          side={THREE.DoubleSide}
        />
      </mesh>
      {/* Gold-ringed koi eyes with glossy pupil & specular catchlight */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <group position={[side * 0.019, 0.01, 0.088]}>
            <mesh scale={[0.85, 1, 1]}>
              <sphereGeometry args={[0.0062, 8, 8]} />
              <meshPhysicalMaterial color="#dfb863" roughness={0.25} clearcoat={0.7} />
            </mesh>
            <mesh position={[side * 0.0022, 0.0005, 0.002]}>
              <sphereGeometry args={[0.0042, 8, 8]} />
              <meshPhysicalMaterial color="#181310" roughness={0.12} clearcoat={0.9} />
            </mesh>
            <mesh position={[side * 0.0038, 0.0022, 0.0032]}>
              <sphereGeometry args={[0.0014, 6, 6]} />
              <meshBasicMaterial color="#fff7e2" />
            </mesh>
          </group>
          {/* Sensory barbels near mouth */}
          <mesh
            position={[side * 0.011, -0.004, 0.114]}
            rotation={[0.45, side * 0.45, side * -0.4]}
          >
            <capsuleGeometry args={[0.0011, 0.012, 3, 6]} />
            <meshStandardMaterial color={koi.accentColor} roughness={0.45} />
          </mesh>
        </group>
      ))}
      {/* Pectoral fins */}
      <mesh geometry={koiFinGeometry} position={[0.026, -0.008, 0.032]} rotation={[0, -0.35, -0.15]}>
        <meshStandardMaterial
          color={koi.accentColor}
          transparent
          opacity={0.78}
          roughness={0.4}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh
        geometry={koiFinGeometry}
        position={[-0.026, -0.008, 0.032]}
        scale={[-1, 1, 1]}
        rotation={[0, 0.35, 0.15]}
      >
        <meshStandardMaterial
          color={koi.accentColor}
          transparent
          opacity={0.78}
          roughness={0.4}
          side={THREE.DoubleSide}
        />
      </mesh>
      {/* Flowing forked veil tail */}
      <mesh
        ref={tailRef} name={STATIC_BATCH_ROOT_NAME}
        geometry={koiTailGeometry}
        position={[0, 0, -0.112]}
      >
        <meshStandardMaterial
          color={koi.accentColor}
          transparent
          opacity={0.82}
          roughness={0.38}
          side={THREE.DoubleSide}
        />
      </mesh>
    </group>
  );
}

function PondFrogMesh({
  frog,
  frogBodyGeometry,
  frogLegGeometry,
  frogBellyGeometry,
  frogWebFootGeometry,
  groupRef,
  throatRef,
}: {
  frog: (typeof POND_FROGS)[number];
  frogBodyGeometry: THREE.BufferGeometry;
  frogLegGeometry: THREE.BufferGeometry;
  frogBellyGeometry: THREE.BufferGeometry;
  frogWebFootGeometry: THREE.BufferGeometry;
  groupRef: (el: THREE.Group | null) => void;
  throatRef: (el: THREE.Mesh | null) => void;
}) {
  return (
    <group
      ref={groupRef} name={STATIC_BATCH_ROOT_NAME}
      position={[POND_CENTER.x + frog.x, POND_WATER_Y + 0.022, POND_CENTER.z + frog.z]}
      rotation={[0, frog.rotY, 0]}
    >
      {/* Contoured frog torso & snout */}
      <mesh geometry={frogBodyGeometry} position={[0, 0.026, 0]} castShadow>
        <meshPhysicalMaterial
          color={frog.color}
          roughness={0.34}
          clearcoat={0.45}
          clearcoatRoughness={0.28}
        />
      </mesh>
      {/* Contoured flush ventral underbelly */}
      <mesh geometry={frogBellyGeometry} position={[0, 0.025, 0]}>
        <meshPhysicalMaterial color="#b9d193" roughness={0.42} clearcoat={0.3} />
      </mesh>
      {/* Bent hind thighs, calves & webbed hind feet */}
      <mesh geometry={frogLegGeometry} position={[0.012, 0.004, -0.005]} castShadow>
        <meshPhysicalMaterial color="#4e7f42" roughness={0.38} clearcoat={0.35} />
      </mesh>
      <mesh geometry={frogLegGeometry} position={[-0.012, 0.004, -0.005]} scale={[-1, 1, 1]} castShadow>
        <meshPhysicalMaterial color="#4e7f42" roughness={0.38} clearcoat={0.35} />
      </mesh>
      <mesh geometry={frogWebFootGeometry} position={[0.05, 0.001, 0.002]} rotation={[0, -0.35, 0]}>
        <meshPhysicalMaterial color="#4e7f42" roughness={0.4} clearcoat={0.3} />
      </mesh>
      <mesh geometry={frogWebFootGeometry} position={[-0.05, 0.001, 0.002]} rotation={[0, 0.35, 0]}>
        <meshPhysicalMaterial color="#4e7f42" roughness={0.4} clearcoat={0.3} />
      </mesh>
      {/* Braced front forelegs & webbed toe pads */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 0.028, 0.014, 0.032]} rotation={[0.42, 0, side * 0.18]} castShadow>
            <capsuleGeometry args={[0.0075, 0.024, 6, 8]} />
            <meshPhysicalMaterial color={frog.color} roughness={0.38} clearcoat={0.35} />
          </mesh>
          <mesh geometry={frogWebFootGeometry} position={[side * 0.025, 0.001, 0.042]} scale={0.72} rotation={[0, side * -0.25, 0]}>
            <meshPhysicalMaterial color={frog.color} roughness={0.4} clearcoat={0.3} />
          </mesh>
        </group>
      ))}
      {/* Throat pouch (animated croak scale) */}
      <mesh
        ref={throatRef} name={STATIC_BATCH_ROOT_NAME}
        position={[0, 0.021, 0.038]}
      >
        <sphereGeometry args={[0.019, 12, 10]} />
        <meshPhysicalMaterial color="#cee0a6" roughness={0.42} clearcoat={0.25} />
      </mesh>
      {/* Golden-rimmed raised eyes with horizontal pupil & catchlight */}
      {[-1, 1].map((side) => (
        <group key={side} position={[side * 0.018, 0.052, 0.028]}>
          <mesh>
            <sphereGeometry args={[0.0115, 10, 10]} />
            <meshPhysicalMaterial color="#dec85a" roughness={0.22} clearcoat={0.7} />
          </mesh>
          <mesh position={[0, 0.003, 0.008]} scale={[1.15, 0.65, 0.68]}>
            <sphereGeometry args={[0.0065, 8, 8]} />
            <meshPhysicalMaterial color="#181412" roughness={0.12} clearcoat={0.9} />
          </mesh>
          <mesh position={[side * 0.003, 0.006, 0.011]}>
            <sphereGeometry args={[0.0022, 6, 6]} />
            <meshBasicMaterial color="#fff6df" />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function GardenPond() {
  const reedsRef = useRef<THREE.InstancedMesh>(null);
  const lilyGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const koiGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const koiTailRefs = useRef<Array<THREE.Mesh | null>>([]);
  const frogGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const frogThroatRefs = useRef<Array<THREE.Mesh | null>>([]);
  const frogStatesRef = useRef(
    POND_FROGS.map((f, idx) => ({
      diveProgress: 0,
      dived: false,
      returnTimer: 0,
      croakTimer: 4.5 + idx * 4.0,
      yaw: f.rotY,
    })),
  );
  const koiPhaseRefs = useRef<number[]>(POND_KOI.map((koi) => koi.phase));
  const koiDepthRef = useRef(0);
  const rippleRefs = useRef<Array<THREE.Mesh | null>>([]);
  const rippleMatsRef = useRef<Array<THREE.MeshBasicMaterial | null>>([]);
  const waterShaderRef = useRef<{ uniforms: { uTime: { value: number } } } | null>(null);
  const waterMeshRef = useRef<THREE.Mesh>(null);

  const foliageTex = useMemo(() => getProceduralTextureSet('foliage', 1, 1), []);
  // Own clone: offset is animated below and must not scroll other waters sharing the cache.
  const waterTex = useMemo(
    () => cloneProceduralTextureSet(getProceduralTextureSet('water-normal', 1, 1)),
    [],
  );
  const foliageNormalScale = useMemo(() => new THREE.Vector2(0.48, 0.48), []);
  const waterNormalScale = useMemo(() => new THREE.Vector2(0.32, 0.32), []);

  const waterGeometry = useMemo(() => createPondWaterGeometry(), []);
  const lilyGeometry = useMemo(() => createLilyPadGeometry(), []);
  const reedGeometry = useMemo(() => createReedBladeGeometry(), []);
  const koiBodyGeometry = useMemo(() => createKoiBodyGeometry(), []);
  const koiTailGeometry = useMemo(() => createKoiTailGeometry(), []);
  const koiFinGeometry = useMemo(() => createKoiPectoralFinGeometry(), []);
  const koiDorsalGeometry = useMemo(() => createKoiDorsalFinGeometry(), []);
  const koiSaddleGeometry = useMemo(() => createKoiSaddleGeometry(), []);
  const frogBodyGeometry = useMemo(() => createFrogBodyGeometry(), []);
  const frogBellyGeometry = useMemo(() => createFrogBellyGeometry(), []);
  const frogWebFootGeometry = useMemo(() => createFrogWebFootGeometry(), []);
  const frogLegGeometry = useMemo(() => createFrogLegGeometry(), []);
  const rippleGeometry = useMemo(() => new THREE.RingGeometry(0.11, 0.135, 28), []);
  const lotusFlowerGeometry = useMemo(
    () => createBotanicalLotusFlowerGeometry('#f6d5df', '#f4ca64', 0.088),
    [],
  );

  const waterMaterial = useMemo(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: new THREE.Color('#5fa3a6'),
      normalMap: waterTex.normalMap,
      normalScale: waterNormalScale,
      roughnessMap: waterTex.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      ior: 1.333,
      reflectivity: 0.94,
      // Stärkere Umgebungsreflexion auf der Wasserfläche (Sky/Env),
      // ohne die Tiefen-/Fresnel-Tönung im Shader zu verändern.
      envMapIntensity: 1.35,
      specularIntensity: 1.0,
      transparent: true,
      opacity: 0.91,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 };
      waterShaderRef.current = shader as unknown as {
        uniforms: { uTime: { value: number } };
      };

      shader.vertexShader =
        'uniform float uTime;\nattribute float aShore;\nvarying vec2 vPondUv;\nvarying float vShore;\nvarying vec3 vWorldPos;\n' +
        shader.vertexShader;

      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vPondUv = uv;
        vShore = aShore;
        float waveMask = smoothstep(0.96, 0.3, aShore);
        float rippleA = sin(transformed.x * 2.5 + uTime * 1.15) * cos(transformed.z * 2.2 - uTime * 0.95);
        float rippleB = sin((transformed.x + transformed.z) * 3.8 - uTime * 1.45);
        transformed.y += (rippleA * 0.013 + rippleB * 0.0065) * waveMask;
        vec4 wp = modelMatrix * vec4(transformed, 1.0);
        vWorldPos = wp.xyz;
        `,
      );

      shader.fragmentShader =
        'uniform float uTime;\nvarying vec2 vPondUv;\nvarying float vShore;\nvarying vec3 vWorldPos;\n' +
        shader.fragmentShader;

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
        #include <color_fragment>
        float radial = clamp(vShore, 0.0, 1.0);
        vec3 deepTint = vec3(0.11, 0.32, 0.38);
        vec3 midTint = vec3(0.24, 0.51, 0.54);
        vec3 shallowTint = vec3(0.47, 0.71, 0.65);
        diffuseColor.rgb = mix(deepTint, midTint, smoothstep(0.08, 0.56, radial));
        diffuseColor.rgb = mix(diffuseColor.rgb, shallowTint, smoothstep(0.56, 0.96, radial));

        // Kaustik-Schimmer in Weltmetern (vPondUv ist Meter/Kachel).
        float causticA = sin(vPondUv.x * 14.0 + uTime * 1.2) * cos(vPondUv.y * 13.0 - uTime * 1.0);
        float causticB = sin((vPondUv.x - vPondUv.y) * 17.0 - uTime * 1.35);
        float caustic = smoothstep(0.4, 0.95, causticA * 0.65 + causticB * 0.35);
        diffuseColor.rgb += vec3(0.065, 0.1, 0.09) * caustic * smoothstep(0.22, 0.85, radial);

        vec3 viewDirW = normalize(cameraPosition - vWorldPos);
        float fresnel = pow(1.0 - clamp(abs(viewDirW.y), 0.0, 1.0), 3.1);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.79, 0.9, 0.94), fresnel * 0.44);

        // Uferschaum: durch Noise aufgebrochen statt Sinus-Streifen.
        float foamNoise = sin(vWorldPos.x * 9.0 + uTime * 0.7) * sin(vWorldPos.z * 11.0 - uTime * 0.6)
          + sin((vWorldPos.x + vWorldPos.z) * 17.0 - uTime * 1.1) * 0.6;
        float shoreFoam = smoothstep(0.9, 0.99, radial + foamNoise * 0.035)
          * (0.45 + 0.55 * smoothstep(-0.4, 1.0, foamNoise));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.94, 0.92), shoreFoam * 0.3);
        // Tiefen-Transparenz: Mitte fast opak, Ufer klar (Grund sichtbar).
        diffuseColor.a = mix(0.94, 0.62, smoothstep(0.82, 1.0, radial)) * opacity;
        `,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `
        #ifdef USE_NORMALMAP_TANGENTSPACE
          // Zwei gegenläufig scrollende Normal-Schichten (große
          // Dünung + feine Kräuselung, zweite rotiert) statt einer
          // einzigen scrollenden Textur: Strömung ohne sichtbares
          // Wandern des Gesamtmusters.
          vec2 flowUvA = vNormalMapUv + uTime * vec2(0.014, 0.009);
          vec2 flowUvB = mat2(0.8, -0.6, 0.6, 0.8) * vNormalMapUv * 2.37
            - uTime * vec2(0.011, 0.017);
          vec3 mapNA = texture2D(normalMap, flowUvA).xyz * 2.0 - 1.0;
          vec3 mapNB = texture2D(normalMap, flowUvB).xyz * 2.0 - 1.0;
          vec3 mapN = normalize(vec3(
            mapNA.xy * normalScale + mapNB.xy * normalScale * 0.62,
            mapNA.z * mapNB.z));
          normal = normalize(tbn * mapN);
        #endif
        `,
        );
    };

    return mat;
  }, [waterTex, waterNormalScale]);

  const stoneData = useMemo(() => {
    const items: Array<{
      x: number;
      y: number;
      z: number;
      sx: number;
      sy: number;
      sz: number;
      rotY: number;
      rotZ: number;
      color: THREE.Color;
    }> = [];

    const palette = [
      new THREE.Color('#9a988e'),
      new THREE.Color('#868981'),
      new THREE.Color('#a79f91'),
      new THREE.Color('#757973'),
    ];

    let seed = 4021;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const count = 36;
    for (let i = 0; i < count; i++) {
      // Leave a slightly wider gap on the west shore where the path meets the pond
      const baseAngle = (i / count) * Math.PI * 2 + (rand() - 0.5) * 0.12;
      if (Math.abs(baseAngle - Math.PI) < 0.24) {
        continue;
      }

      const contour = getPondContourScale(baseAngle);
      const bankFactor = 0.94 + rand() * 0.14;
      const wx = POND_CENTER.x + Math.cos(baseAngle) * POND_RADIUS_X * contour * bankFactor;
      const wz = POND_CENTER.z + Math.sin(baseAngle) * POND_RADIUS_Z * contour * bankFactor;
      const wy = getFirstMeadowHeight(wx, wz);

      const size = 0.2 + rand() * 0.26;
      items.push({
        x: wx,
        y: wy - size * 0.14,
        z: wz,
        sx: size * (0.9 + rand() * 0.35),
        sy: size * (0.65 + rand() * 0.3),
        sz: size * (0.85 + rand() * 0.35),
        rotY: rand() * Math.PI * 2,
        rotZ: (rand() - 0.5) * 0.25,
        color: palette[i % palette.length],
      });
    }

    return items;
  }, []);

  const reedData = useMemo(() => {
    const items: Array<{
      x: number;
      y: number;
      z: number;
      scale: number;
      rotY: number;
      tiltX: number;
    }> = [];

    const clumpAngles = [0.65, 2.15, -0.85, -2.35];
    let seed = 8813;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (const clumpAngle of clumpAngles) {
      const contour = getPondContourScale(clumpAngle);
      const cx = POND_CENTER.x + Math.cos(clumpAngle) * POND_RADIUS_X * contour * 0.96;
      const cz = POND_CENTER.z + Math.sin(clumpAngle) * POND_RADIUS_Z * contour * 0.96;

      for (let b = 0; b < 7; b++) {
        const ox = cx + (rand() - 0.5) * 0.36;
        const oz = cz + (rand() - 0.5) * 0.36;
        const oy = getFirstMeadowHeight(ox, oz) - 0.03;
        items.push({
          x: ox,
          y: oy,
          z: oz,
          scale: 0.75 + rand() * 0.55,
          rotY: rand() * Math.PI * 2,
          tiltX: (rand() - 0.5) * 0.22,
        });
      }
    }

    return items;
  }, []);

  useEffect(() => {
    const mesh = reedsRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    const reedColor = new THREE.Color();

    reedData.forEach((reed, idx) => {
      dummy.position.set(reed.x, reed.y, reed.z);
      dummy.rotation.set(reed.tiltX, reed.rotY, 0);
      dummy.scale.setScalar(reed.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      reedColor.set(idx % 2 === 0 ? '#5c844a' : '#6c9253');
      mesh.setColorAt(idx, reedColor);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [reedData]);

  useEffect(() => {
    return () => {
      waterGeometry.dispose();
      waterMaterial.dispose();
      lilyGeometry.dispose();
      reedGeometry.dispose();
      koiBodyGeometry.dispose();
      koiTailGeometry.dispose();
      koiFinGeometry.dispose();
      koiDorsalGeometry.dispose();
      koiSaddleGeometry.dispose();
      frogBodyGeometry.dispose();
      frogBellyGeometry.dispose();
      frogWebFootGeometry.dispose();
      frogLegGeometry.dispose();
      rippleGeometry.dispose();
      lotusFlowerGeometry.dispose();
      disposeProceduralTextureSet(waterTex);
    };
  }, [
    waterGeometry,
    waterMaterial,
    lilyGeometry,
    reedGeometry,
    koiBodyGeometry,
    koiTailGeometry,
    koiFinGeometry,
    koiDorsalGeometry,
    koiSaddleGeometry,
    frogBodyGeometry,
    frogBellyGeometry,
    frogWebFootGeometry,
    frogLegGeometry,
    rippleGeometry,
    lotusFlowerGeometry,
    waterTex,
  ]);

  useFrame(({ clock }, rawDelta) => {
    const elapsed = clock.getElapsedTime();
    const delta = Math.min(rawDelta, 0.08);
    if (waterShaderRef.current) {
      waterShaderRef.current.uniforms.uTime.value = elapsed;
    }

    // Dynamischer Pegel: Wasserfläche, Seerosen, Koi, Frösche und
    // Ringe folgen derselben Höhe (Ufersteine/Schilf bleiben fest).
    const pondWaterY = getPondWaterY();
    if (waterMeshRef.current) {
      waterMeshRef.current.position.y = pondWaterY;
    }
    // Unterwasser-Ansicht: tiefe Kamera über dem Teich macht die
    // Oberfläche klarer und gibt Pflanzen/Fischen darunter frei.
    waterMaterial.opacity = 1 - getSharedUnderwaterImmersion() * 0.52;

    lilyGroupRefs.current.forEach((group, idx) => {
      if (!group) return;
      const item = LILY_PAD_PLACEMENTS[idx];
      if (!item) return;
      group.position.y = pondWaterY + 0.01 + Math.sin(elapsed * 1.1 + item.phase) * 0.008;
      group.rotation.z = Math.sin(elapsed * 0.8 + item.phase) * 0.025;
    });

    const { resolvedTimeOfDay, resolvedWeather } =
      getEffectiveAtmosphereModes(
        useGameStore.getState(),
        getAtmosphereElapsedSec(),
      );
    const koiActivity = getKoiActivity(resolvedTimeOfDay, resolvedWeather);
    const frogActivity = getFrogActivity(resolvedTimeOfDay, resolvedWeather);
    koiDepthRef.current = THREE.MathUtils.damp(
      koiDepthRef.current,
      koiActivity.depthOffset,
      1.5,
      delta,
    );

    for (let i = 0; i < POND_KOI.length; i++) {
      const group = koiGroupRefs.current[i];
      if (!group) continue;
      const koi = POND_KOI[i];
      // Phase akkumulieren, damit Tempoänderungen nicht springen.
      koiPhaseRefs.current[i] +=
        delta * koi.speed * koiActivity.speedFactor;
      const a = koiPhaseRefs.current[i];
      const dirSign = koi.speed >= 0 ? 1 : -1;
      const x = POND_CENTER.x + Math.cos(a) * koi.radiusX;
      const z = POND_CENTER.z + Math.sin(a * 1.15) * koi.radiusZ;
      const nextA = a + 0.05 * dirSign;
      const nextX = POND_CENTER.x + Math.cos(nextA) * koi.radiusX;
      const nextZ = POND_CENTER.z + Math.sin(nextA * 1.15) * koi.radiusZ;

      group.position.set(
        x,
        pondWaterY -
          0.13 +
          koiDepthRef.current +
          Math.sin(elapsed * 1.6 + koi.phase) * 0.015,
        z,
      );
      group.rotation.y =
        Math.atan2(nextX - x, nextZ - z) +
        Math.sin(elapsed * 6.5 * koiActivity.speedFactor + koi.phase) * 0.06;

      const tail = koiTailRefs.current[i];
      if (tail) {
        tail.rotation.y =
          Math.sin(elapsed * 6.5 * koiActivity.speedFactor + koi.phase) *
          0.38 *
          (0.45 + koiActivity.speedFactor * 0.55);
      }
    }

    // Animated Pond Frogs on floating lily pads with startle hop-dive & croak
    const playerX = characterMotionState.x;
    const playerZ = characterMotionState.z;
    for (let i = 0; i < POND_FROGS.length; i++) {
      const frogGroup = frogGroupRefs.current[i];
      if (!frogGroup) continue;
      const cfg = POND_FROGS[i];
      const fState = frogStatesRef.current[i];
      const wx = POND_CENTER.x + cfg.x;
      const wz = POND_CENTER.z + cfg.z;
      const dPlayer = Math.hypot(playerX - wx, playerZ - wz);

      if (!fState.dived && (dPlayer < 2.25 || frogActivity.sheltered)) {
        fState.dived = true;
        fState.returnTimer = 7.0;
        if (dPlayer < 2.25) playFrogCroakSound();
      }

      if (fState.dived) {
        fState.diveProgress = Math.min(1, fState.diveProgress + delta * 1.9);
        if (fState.diveProgress >= 1) {
          fState.returnTimer -= delta;
          if (
            fState.returnTimer <= 0 &&
            dPlayer > 2.95 &&
            !frogActivity.sheltered
          ) {
            fState.dived = false;
          }
        }
      } else if (fState.diveProgress > 0) {
        fState.diveProgress = Math.max(0, fState.diveProgress - delta * 1.4);
      }

      const u = fState.diveProgress;
      const diveArc = Math.sin(u * Math.PI) * 0.16;
      const basePadY =
        pondWaterY + 0.022 + Math.sin(elapsed * 1.1 + cfg.phase) * 0.008;
      frogGroup.visible = u < 0.92;
      frogGroup.position.set(
        wx + Math.sin(cfg.rotY) * u * 0.24,
        basePadY + diveArc - u * 0.15,
        wz + Math.cos(cfg.rotY) * u * 0.24,
      );
      frogGroup.rotation.y =
        cfg.rotY + Math.sin(elapsed * 0.6 + cfg.phase) * 0.18;
      frogGroup.rotation.x = u > 0.01 ? -Math.sin(u * Math.PI) * 0.45 : 0;

      // Occasional cozy pond croak with throat pouch puff
      fState.croakTimer -= delta * (0.15 + frogActivity.croakFactor);
      if (fState.croakTimer <= 0 && !fState.dived) {
        fState.croakTimer = 8.0 + ((i * 3.7 + elapsed) % 6.0);
        if (dPlayer < 11.0 && frogActivity.croakFactor > 0.05) {
          playFrogCroakSound();
        }
      }
      const throat = frogThroatRefs.current[i];
      if (throat) {
        const puff =
          !fState.dived && fState.croakTimer > 7.4
            ? 1.0 + Math.sin((8.0 - fState.croakTimer) * Math.PI * 3) * 0.55
            : 1.0 + Math.sin(elapsed * 3.4 + cfg.phase) * 0.08;
        throat.scale.setScalar(Math.max(0.85, puff));
      }
    }

    for (let i = 0; i < POND_RIPPLE_SPOTS.length; i++) {
      const ripple = rippleRefs.current[i];
      const mat = rippleMatsRef.current[i];
      if (!ripple || !mat) continue;
      const spot = POND_RIPPLE_SPOTS[i];
      ripple.position.y = pondWaterY + 0.012;
      const cycle = ((elapsed * 0.28 + spot.phase) % 1 + 1) % 1;
      const scale = 0.7 + cycle * 2.5;
      ripple.scale.setScalar(scale);
      mat.opacity = (1 - cycle) * 0.28;
    }
  });

  const startGardenActivity = useGameStore((state) => state.startGardenActivity);

  const handleWaterClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();
    startGardenActivity('pond-relax');
  };

  return (
    <StaticBatch>
      {/* Animated PBR Pond Surface */}
      <mesh
        ref={waterMeshRef} name={STATIC_BATCH_ROOT_NAME}
        geometry={waterGeometry}
        material={waterMaterial}
        position={[POND_CENTER.x, POND_WATER_Y, POND_CENTER.z]}
        receiveShadow
        onClick={handleWaterClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      />

      {/* Paket B: Ufergeröll-Varianten (nass, eingebettet) statt
          eines Modells für den ganzen Teichrand */}
      <RockInstances
        placements={stoneData.map((stone) => ({
          x: stone.x,
          y: stone.y,
          z: stone.z,
          rotY: stone.rotY,
          rotZ: stone.rotZ,
          scaleX: stone.sx,
          scaleY: stone.sy,
          scaleZ: stone.sz,
          color: `#${stone.color.getHexString()}`,
        }))}
        kind="river"
        radius={1}
        seedBase={31.7}
        variantCount={5}
        detail={2}
        form="pebble"
        wet
      />

      {/* Pond Reeds */}
      <instancedMesh
        ref={reedsRef}
        args={[reedGeometry, undefined, reedData.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          normalMap={foliageTex.normalMap}
          normalScale={foliageNormalScale}
          roughnessMap={foliageTex.roughnessMap}
          aoMap={foliageTex.aoMap}
          aoMapIntensity={0.45}
          roughness={1.0}
          metalness={0.0}
        />
      </instancedMesh>

      {/* Floating Lily Pads & Lotus Blooms */}
      {LILY_PAD_PLACEMENTS.map((pad, idx) => (
        <group
          key={idx}
          name={STATIC_BATCH_ROOT_NAME}
          ref={(el) => {
            lilyGroupRefs.current[idx] = el;
          }}
          position={[POND_CENTER.x + pad.x, POND_WATER_Y + 0.01, POND_CENTER.z + pad.z]}
          rotation={[0, pad.rotY, 0]}
          scale={pad.scale}
        >
          <mesh geometry={lilyGeometry} receiveShadow>
            <meshPhysicalMaterial
              color="#588e50"
              normalMap={foliageTex.normalMap}
              normalScale={foliageNormalScale}
              roughnessMap={foliageTex.roughnessMap}
              aoMap={foliageTex.aoMap}
              aoMapIntensity={0.45}
              roughness={1.15}
              clearcoat={0.26}
              clearcoatRoughness={0.34}
              metalness={0.02}
            />
          </mesh>

          {pad.hasFlower && (
            <mesh position={[0.02, 0.014, 0.02]} geometry={lotusFlowerGeometry} castShadow>
              <meshPhysicalMaterial
                vertexColors
                roughness={0.38}
                sheen={0.45}
                sheenColor="#ffe9f0"
                side={THREE.DoubleSide}
              />
            </mesh>
          )}
        </group>
      ))}

      {/* Sculpted Swimming Koi Fish below the water surface */}
      {POND_KOI.map((koi, idx) => (
        <KoiFishMesh
          key={`koi-${idx}`}
          koi={koi}
          koiBodyGeometry={koiBodyGeometry}
          koiTailGeometry={koiTailGeometry}
          koiFinGeometry={koiFinGeometry}
          koiDorsalGeometry={koiDorsalGeometry}
          koiSaddleGeometry={koiSaddleGeometry}
          groupRef={(el) => {
            koiGroupRefs.current[idx] = el;
          }}
          tailRef={(el) => {
            koiTailRefs.current[idx] = el;
          }}
        />
      ))}

      {/* Anatomically Sculpted Pond Frogs resting on lily pads */}
      {POND_FROGS.map((frog, idx) => (
        <PondFrogMesh
          key={`pond-frog-${idx}`}
          frog={frog}
          frogBodyGeometry={frogBodyGeometry}
          frogLegGeometry={frogLegGeometry}
          frogBellyGeometry={frogBellyGeometry}
          frogWebFootGeometry={frogWebFootGeometry}
          groupRef={(el) => {
            frogGroupRefs.current[idx] = el;
          }}
          throatRef={(el) => {
            frogThroatRefs.current[idx] = el;
          }}
        />
      ))}

      {/* Subtle Expanding Water Surface Ripples */}
      {POND_RIPPLE_SPOTS.map((spot, idx) => (
        <mesh
          key={`ripple-${idx}`}
          ref={(el) => {
            rippleRefs.current[idx] = el;
          }}
          geometry={rippleGeometry}
          position={[POND_CENTER.x + spot.x, POND_WATER_Y + 0.012, POND_CENTER.z + spot.z]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <meshBasicMaterial
            ref={(el) => {
              rippleMatsRef.current[idx] = el;
            }}
            color="#e7f6f7"
            transparent
            opacity={0.2}
            depthWrite={false}
          />
        </mesh>
      ))}
    </StaticBatch>
  );
}

