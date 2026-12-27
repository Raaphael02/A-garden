/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo, useRef } from 'react';
import { StaticBatch } from './StaticBatch';
import { STATIC_BATCH_ROOT_NAME } from './staticBatch';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  playBirdChirpSound,
  playBirdWingFlapSound,
} from '../audio/gentleSounds';
import { characterMotionState } from '../character/characterState';
import { useGameStore } from '../state/useGameStore';
import type { AreaId, PlantInstanceRecord } from '../storage/saveSchema';
import {
  createAtmosphereFrameState,
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
  isWeatherRaining,
  isWeatherSnowing,
  resolveAtmosphereFrame,
} from './atmosphereCatalog';
import {
  BIRD_SPECIES,
  MEADOW_BIRD_SEEDS,
  buildPerchesForArea,
  pickNextPerchIndex,
  type BirdPerch,
} from './birdBehavior';
import {
  POND_CENTER,
  getPondWaterY,
  WHISPERING_BROOK_WATERFALL_POOL,
  getAreaHeight,
  getWhisperingBrookStreamCenterZ,
  getWhisperingBrookWaterSurfaceY,
} from './terrainMath';
import { getProceduralTextureSet } from './proceduralTextures';
import { creatureSurfaceProps } from './creatureTextures';
import {
  applyArcLengthLatheUvs,
  normalizeShapeUvs,
  normalizeShapeUvsToUnit,
} from './creatureUvs';
import { AnimalCoatFlakes, AnimalEyes, tintCoatColor } from './animalDetail';
import { getIndividualVariation, hashStringSeed } from './microMotion';
import {
  getDragonflyActivity,
  getSongbirdActivity,
} from './wildlifeActivity';

// Individuelle Größe je Vogel, einmalig aus der Seed-ID (keine Frame-Allokation).
const BIRD_INDIVIDUAL_SCALE = MEADOW_BIRD_SEEDS.map(
  (seed) => getIndividualVariation(hashStringSeed(seed.id)).scale,
);

function createButterflyWingGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.035, 0.055, 0.095, 0.068, 0.085, 0.015);
  shape.bezierCurveTo(0.08, -0.006, 0.045, -0.01, 0.032, -0.012);
  shape.bezierCurveTo(0.062, -0.022, 0.055, -0.064, 0.022, -0.062);
  shape.bezierCurveTo(0.006, -0.06, 0.002, -0.028, 0, 0);

  const geom = new THREE.ShapeGeometry(shape, 10);
  // Einzelmuster über die ganze Flügelfläche (0…1 statt Meter-UVs).
  normalizeShapeUvsToUnit(geom);
  geom.rotateX(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createBirdWingGeometry(side: 'left' | 'right'): THREE.BufferGeometry {
  const dir = side === 'left' ? -1 : 1;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.016);
  shape.bezierCurveTo(dir * 0.03, 0.022, dir * 0.078, 0.018, dir * 0.092, -0.006);
  shape.bezierCurveTo(dir * 0.072, -0.026, dir * 0.032, -0.03, 0, -0.022);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.006,
    bevelEnabled: false,
  });
  // Meter-UVs in Federkacheln (0,10 m), Material-Repeat 1.
  normalizeShapeUvs(geom, 0.1);
  geom.rotateX(-Math.PI / 2);
  // Ensure positive triangle winding after flip on left wing
  if (side === 'left') {
    const idx = geom.getIndex();
    if (idx) {
      const arr = idx.array as Uint16Array | Uint32Array;
      for (let i = 0; i < arr.length; i += 3) {
        const tmp = arr[i + 1];
        arr[i + 1] = arr[i + 2];
        arr[i + 2] = tmp;
      }
      idx.needsUpdate = true;
    } else {
      const pos = geom.attributes.position;
      for (let i = 0; i < pos.count; i += 3) {
        for (let k = 0; k < 3; k++) {
          const a = pos.array[(i + 1) * 3 + k];
          pos.array[(i + 1) * 3 + k] = pos.array[(i + 2) * 3 + k];
          pos.array[(i + 2) * 3 + k] = a;
        }
      }
      pos.needsUpdate = true;
    }
  }
  geom.computeVertexNormals();
  return geom;
}

function createBirdTorsoGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.056),
    new THREE.Vector2(0.012, -0.048),
    new THREE.Vector2(0.025, -0.024),
    new THREE.Vector2(0.033, 0.006),
    new THREE.Vector2(0.03, 0.032),
    new THREE.Vector2(0.02, 0.048),
    new THREE.Vector2(0.0, 0.054),
  ];
  const geom = new THREE.LatheGeometry(pts, 14);
  applyArcLengthLatheUvs(geom, pts);
  geom.scale(0.92, 1.0, 0.96);
  geom.rotateX(Math.PI * 0.42);
  geom.computeVertexNormals();
  return geom;
}

function createBirdTailFanGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.006, 0);
  shape.lineTo(-0.016, -0.066);
  shape.quadraticCurveTo(0, -0.072, 0.016, -0.066);
  shape.lineTo(0.006, 0);
  shape.closePath();
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.004,
    bevelEnabled: true,
    bevelThickness: 0.0015,
    bevelSize: 0.0015,
    bevelSegments: 1,
  });
  normalizeShapeUvs(geom, 0.1);
  geom.rotateX(-Math.PI / 2);
  geom.translate(0, 0.002, 0);
  geom.computeVertexNormals();
  return geom;
}

function createSwallowForkGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.004, 0);
  shape.quadraticCurveTo(-0.008, -0.025, -0.003, -0.048);
  shape.lineTo(0.002, -0.045);
  shape.quadraticCurveTo(0.005, -0.02, 0.004, 0);
  shape.closePath();
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.003,
    bevelEnabled: false,
  });
  normalizeShapeUvs(geom, 0.1);
  geom.rotateX(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createButterflyBodyGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.026),
    new THREE.Vector2(0.0035, -0.018),
    new THREE.Vector2(0.0055, -0.004),
    new THREE.Vector2(0.004, 0.008),
    new THREE.Vector2(0.0068, 0.017),
    new THREE.Vector2(0.0052, 0.025),
    new THREE.Vector2(0.0, 0.028),
  ];
  const geom = new THREE.LatheGeometry(pts, 12);
  applyArcLengthLatheUvs(geom, pts);
  geom.rotateX(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createBirdHeadGeometry(): THREE.BufferGeometry {
  // Smooth songbird cranium tapering slightly toward beak bridge
  const pts = [
    new THREE.Vector2(0.0, -0.023),
    new THREE.Vector2(0.018, -0.016),
    new THREE.Vector2(0.024, -0.002),
    new THREE.Vector2(0.022, 0.012),
    new THREE.Vector2(0.015, 0.022),
    new THREE.Vector2(0.008, 0.026),
    new THREE.Vector2(0.0, 0.027),
  ];
  const geom = new THREE.LatheGeometry(pts, 16);
  applyArcLengthLatheUvs(geom, pts);
  geom.scale(0.95, 1.0, 0.96);
  geom.rotateX(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createBirdBeakGeometry(length: number, radius: number, droop: number): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(radius, 0.002),
    new THREE.Vector2(radius * 0.72, length * 0.45),
    new THREE.Vector2(radius * 0.35, length * 0.8),
    new THREE.Vector2(0.0, length),
  ];
  const geom = new THREE.LatheGeometry(pts, 12);
  geom.rotateX(Math.PI / 2);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp(z / length, 0, 1);
    pos.setY(i, pos.getY(i) - t * t * droop);
  }
  geom.computeVertexNormals();
  return geom;
}

function createBirdNestBowlGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.048),
    new THREE.Vector2(0.056, -0.044),
    new THREE.Vector2(0.095, -0.02),
    new THREE.Vector2(0.112, 0.014),
    new THREE.Vector2(0.104, 0.028),
    new THREE.Vector2(0.082, 0.022),
    new THREE.Vector2(0.068, -0.012),
    new THREE.Vector2(0.036, -0.028),
    new THREE.Vector2(0.0, -0.032),
  ];
  const geom = new THREE.LatheGeometry(pts, 22);
  applyArcLengthLatheUvs(geom, pts);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const twigWave = 1 + 0.045 * Math.sin(x * 78 + y * 52) * Math.cos(z * 66 - y * 44);
    pos.setXYZ(i, x * twigWave, y, z * twigWave);
  }
  geom.computeVertexNormals();
  return geom;
}

function createBirdNestEggGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.026),
    new THREE.Vector2(0.015, -0.022),
    new THREE.Vector2(0.022, -0.008),
    new THREE.Vector2(0.02, 0.008),
    new THREE.Vector2(0.012, 0.022),
    new THREE.Vector2(0.0, 0.029),
  ];
  const geom = new THREE.LatheGeometry(pts, 14);
  geom.computeVertexNormals();
  return geom;
}

function createDragonflyBodyGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.085),
    new THREE.Vector2(0.0028, -0.07),
    new THREE.Vector2(0.0034, -0.03),
    new THREE.Vector2(0.0038, 0.005),
    new THREE.Vector2(0.009, 0.022),
    new THREE.Vector2(0.0095, 0.042),
    new THREE.Vector2(0.006, 0.056),
    new THREE.Vector2(0.0072, 0.066),
    new THREE.Vector2(0.0, 0.072),
  ];
  const geom = new THREE.LatheGeometry(pts, 12);
  applyArcLengthLatheUvs(geom, pts);
  geom.rotateX(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createDragonflyWingGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.03, 0.015, 0.088, 0.016, 0.112, 0.003);
  shape.bezierCurveTo(0.116, -0.008, 0.078, -0.018, 0.028, -0.012);
  shape.lineTo(0, -0.003);
  shape.closePath();
  const geom = new THREE.ShapeGeometry(shape, 10);
  normalizeShapeUvs(geom, 0.09);
  geom.rotateX(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

interface ButterflyConfig {
  color: string;
  accent: string;
  baseCenter: [number, number];
  radiusX: number;
  radiusZ: number;
  speed: number;
  phase: number;
  flapSpeed: number;
}

const BUTTERFLIES: ButterflyConfig[] = [
  {
    color: '#f8b982',
    accent: '#fce5b8',
    baseCenter: [-1.8, 1.5],
    radiusX: 1.9,
    radiusZ: 1.4,
    speed: 0.34,
    phase: 0.2,
    flapSpeed: 10.5,
  },
  {
    color: '#9ad3f5',
    accent: '#dcefff',
    baseCenter: [-2.7, -2.3],
    radiusX: 1.5,
    radiusZ: 1.7,
    speed: 0.31,
    phase: 1.7,
    flapSpeed: 9.8,
  },
  {
    color: '#f7bad3',
    accent: '#fff0f6',
    baseCenter: [1.3, 1.4],
    radiusX: 2.1,
    radiusZ: 1.5,
    speed: 0.28,
    phase: 3.1,
    flapSpeed: 11.2,
  },
  {
    color: '#f9e396',
    accent: '#fff8db',
    baseCenter: [0.2, -0.6],
    radiusX: 2.3,
    radiusZ: 1.9,
    speed: 0.25,
    phase: 4.4,
    flapSpeed: 9.2,
  },
  {
    color: '#c9b8f8',
    accent: '#ece6ff',
    baseCenter: [-4.1, 0.5],
    radiusX: 1.6,
    radiusZ: 2.0,
    speed: 0.3,
    phase: 5.5,
    flapSpeed: 10.1,
  },
  {
    color: '#ffc69c',
    accent: '#fff1e3',
    baseCenter: [3.2, 0.2],
    radiusX: 1.8,
    radiusZ: 1.6,
    speed: 0.33,
    phase: 2.3,
    flapSpeed: 10.8,
  },
];

interface DragonflyConfig {
  color: string;
  speed: number;
  phase: number;
  radiusX: number;
  radiusZ: number;
  habitat: 'pond' | 'brook-stream' | 'brook-pool';
}

const DRAGONFLIES: DragonflyConfig[] = [
  {
    color: '#4fb0be',
    speed: 0.62,
    phase: 0.0,
    radiusX: 1.45,
    radiusZ: 0.95,
    habitat: 'pond',
  },
  {
    color: '#6ec4a6',
    speed: 0.54,
    phase: 2.8,
    radiusX: 1.15,
    radiusZ: 1.35,
    habitat: 'pond',
  },
  {
    color: '#5a8fd6',
    speed: 0.5,
    phase: 1.4,
    radiusX: 4.6,
    radiusZ: 0.55,
    habitat: 'brook-stream',
  },
  {
    color: '#7fc46e',
    speed: 0.58,
    phase: 4.1,
    radiusX: 1.55,
    radiusZ: 1.55,
    habitat: 'brook-pool',
  },
];

const FIREFLY_COUNT = 28;

interface FireflySeed {
  centerX: number;
  centerZ: number;
  heightOffset: number;
  orbitRadius: number;
  speed: number;
  phase: number;
}

type BirdFlightMode = 'perched' | 'flying' | 'circling' | 'fleeing';

interface BirdRuntimeState {
  mode: BirdFlightMode;
  perchIndex: number;
  targetPerchIndex: number;
  x: number;
  y: number;
  z: number;
  startX: number;
  startY: number;
  startZ: number;
  endX: number;
  endY: number;
  endZ: number;
  yaw: number;
  pitch: number;
  roll: number;
  flightProgress: number;
  flightDuration: number;
  arcHeight: number;
  timer: number;
  hopTimer: number;
  hopOffsetX: number;
  hopOffsetZ: number;
  headTimer: number;
  headYaw: number;
  targetHeadYaw: number;
  headPitch: number;
  targetHeadPitch: number;
  chirpCooldown: number;
  seedRand: number;
  circlingAngle: number;
}

function nextPseudoRand(cur: number): number {
  const n = Math.sin(cur * 127.1 + 31.7) * 43758.5453123;
  return n - Math.floor(n);
}

function shortestAngleDiff(from: number, to: number): number {
  let diff = (to - from) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function MeadowWildlife() {
  const decorations = useGameStore((s) => s.gardenSave.decorations);
  const currentArea = useGameStore((s) => s.currentArea);

  const perches = useMemo<BirdPerch[]>(
    () => buildPerchesForArea(currentArea, decorations),
    [currentArea, decorations],
  );

  const wingGeometry = useMemo(() => createButterflyWingGeometry(), []);
  const butterflyBodyGeo = useMemo(() => createButterflyBodyGeometry(), []);
  const birdTorsoGeo = useMemo(() => createBirdTorsoGeometry(), []);
  const birdHeadGeo = useMemo(() => createBirdHeadGeometry(), []);
  const birdUpperBeakGeo = useMemo(() => createBirdBeakGeometry(0.023, 0.0065, 0.0032), []);
  const birdLowerBeakGeo = useMemo(() => createBirdBeakGeometry(0.018, 0.005, -0.001), []);
  const birdNestBowlGeo = useMemo(() => createBirdNestBowlGeometry(), []);
  const birdNestEggGeo = useMemo(() => createBirdNestEggGeometry(), []);
  const birdTailFanGeo = useMemo(() => createBirdTailFanGeometry(), []);
  const swallowForkGeo = useMemo(() => createSwallowForkGeometry(), []);
  const birdWingLeftGeo = useMemo(() => createBirdWingGeometry('left'), []);
  const birdWingRightGeo = useMemo(() => createBirdWingGeometry('right'), []);
  const dragonflyBodyGeo = useMemo(() => createDragonflyBodyGeometry(), []);
  const dragonflyWingGeometry = useMemo(() => createDragonflyWingGeometry(), []);
  const fireflyGeometry = useMemo(() => new THREE.SphereGeometry(0.028, 10, 8), []);
  const fireflyMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#ffe98c',
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    [],
  );

  const atmosphereTarget = useMemo(() => createAtmosphereFrameState(), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const butterflyRefs = useRef<Array<THREE.Group | null>>([]);
  const leftWingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const rightWingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const dragonflyRefs = useRef<Array<THREE.Group | null>>([]);
  const dragonflyWingRefs = useRef<Array<THREE.Group | null>>([]);
  const birdRefs = useRef<Array<THREE.Group | null>>([]);
  const birdHeadRefs = useRef<Array<THREE.Group | null>>([]);
  const birdTailRefs = useRef<Array<THREE.Group | null>>([]);
  const birdLeftWingRefs = useRef<Array<THREE.Group | null>>([]);
  const birdRightWingRefs = useRef<Array<THREE.Group | null>>([]);
  const fireflyMeshRef = useRef<THREE.InstancedMesh>(null);
  const butterflyScaleRef = useRef(0.9);
  const fireflyFadeRef = useRef(0.0);
  const dragonflyActivityRef = useRef(1);
  const lastGlobalBirdAudioRef = useRef(-10);
  const initializedAreaRef = useRef<AreaId | null>(null);
  // Pflanzen des Gebiets ändern sich nur mit dem (immutablen)
  // Pflanzen-Array — Referenz-Cache statt filter() pro Frame.
  const areaPlantsCacheRef = useRef<{
    plants: PlantInstanceRecord[];
    areaId: AreaId;
    areaPlants: PlantInstanceRecord[];
  } | null>(null);
  // Wiederverwendetes Set statt Allokation pro Frame.
  const occupiedPerchesRef = useRef<Set<number>>(new Set());

  const birdStatesRef = useRef<BirdRuntimeState[]>(
    MEADOW_BIRD_SEEDS.map((seed, idx) => ({
      mode: idx === 4 ? 'circling' : 'perched',
      perchIndex: idx === 4 ? -1 : idx,
      targetPerchIndex: -1,
      x: seed.homeCenter[0],
      y: seed.soarHeight,
      z: seed.homeCenter[1],
      startX: seed.homeCenter[0],
      startY: seed.soarHeight,
      startZ: seed.homeCenter[1],
      endX: seed.homeCenter[0],
      endY: seed.soarHeight,
      endZ: seed.homeCenter[1],
      yaw: seed.phase,
      pitch: 0,
      roll: 0,
      flightProgress: 0,
      flightDuration: 2.2,
      arcHeight: 1.2,
      timer: 3.5 + idx * 1.9,
      hopTimer: 1.6 + idx * 0.5,
      hopOffsetX: 0,
      hopOffsetZ: 0,
      headTimer: 1.2 + idx * 0.4,
      headYaw: 0,
      targetHeadYaw: 0,
      headPitch: 0,
      targetHeadPitch: 0,
      chirpCooldown: 3.0 + idx * 1.7,
      seedRand: 0.17 + idx * 0.23,
      circlingAngle: seed.phase,
    })),
  );

  // Re-seat birds cleanly whenever area or perches change
  useEffect(() => {
    const areaChanged = initializedAreaRef.current !== currentArea;
    initializedAreaRef.current = currentArea;
    const states = birdStatesRef.current;

    for (let i = 0; i < MEADOW_BIRD_SEEDS.length; i++) {
      const st = states[i];
      const seed = MEADOW_BIRD_SEEDS[i];
      if (perches.length === 0) {
        st.mode = 'circling';
        st.perchIndex = -1;
        continue;
      }
      if (areaChanged || st.perchIndex >= perches.length) {
        if (seed.species === 'swallow') {
          st.mode = 'circling';
          st.perchIndex = -1;
          st.timer = 5.0 + i * 1.1;
          st.circlingAngle = seed.phase;
        } else {
          const pIdx = i % perches.length;
          const p = perches[pIdx];
          st.mode = 'perched';
          st.perchIndex = pIdx;
          st.targetPerchIndex = -1;
          st.x = p.x;
          st.y = p.y;
          st.z = p.z;
          st.yaw = p.yaw;
          st.pitch = 0;
          st.roll = 0;
          st.hopOffsetX = 0;
          st.hopOffsetZ = 0;
          st.timer = 4.0 + (i * 2.1) % 7;
        }
      }
    }
  }, [currentArea, perches]);

  const fireflies = useMemo<FireflySeed[]>(() => {
    const arr: FireflySeed[] = [];
    let seed = 907;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < FIREFLY_COUNT; i++) {
      const nearPond = i < 9;
      const angle = rand() * Math.PI * 2;
      const dist = nearPond ? 1.5 + rand() * 2.2 : 1.0 + rand() * 7.2;
      const cx = (nearPond ? POND_CENTER.x : -0.6) + Math.cos(angle) * dist;
      const cz = (nearPond ? POND_CENTER.z : 0.0) + Math.sin(angle) * dist;
      arr.push({
        centerX: cx,
        centerZ: cz,
        heightOffset: 0.55 + rand() * 1.15,
        orbitRadius: 0.35 + rand() * 0.65,
        speed: 0.45 + rand() * 0.5,
        phase: rand() * Math.PI * 2,
      });
    }
    return arr;
  }, []);

  useEffect(() => {
    return () => {
      wingGeometry.dispose();
      butterflyBodyGeo.dispose();
      birdTorsoGeo.dispose();
      birdHeadGeo.dispose();
      birdUpperBeakGeo.dispose();
      birdLowerBeakGeo.dispose();
      birdNestBowlGeo.dispose();
      birdNestEggGeo.dispose();
      birdTailFanGeo.dispose();
      swallowForkGeo.dispose();
      birdWingLeftGeo.dispose();
      birdWingRightGeo.dispose();
      dragonflyBodyGeo.dispose();
      dragonflyWingGeometry.dispose();
      fireflyGeometry.dispose();
      fireflyMaterial.dispose();
    };
  }, [
    wingGeometry,
    butterflyBodyGeo,
    birdTorsoGeo,
    birdHeadGeo,
    birdUpperBeakGeo,
    birdLowerBeakGeo,
    birdNestBowlGeo,
    birdNestEggGeo,
    birdTailFanGeo,
    swallowForkGeo,
    birdWingLeftGeo,
    birdWingRightGeo,
    dragonflyBodyGeo,
    dragonflyWingGeometry,
    fireflyGeometry,
    fireflyMaterial,
  ]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.08);
    const t = clock.getElapsedTime();
    const state = useGameStore.getState();
    const { gardenSave, currentArea: areaId } = state;
    const atmosphereElapsed = getAtmosphereElapsedSec();
    const { rawTimeOfDay, rawWeatherMode, resolvedTimeOfDay, resolvedWeather } =
      getEffectiveAtmosphereModes(state, atmosphereElapsed);

    resolveAtmosphereFrame(
      rawTimeOfDay,
      rawWeatherMode,
      atmosphereElapsed,
      atmosphereTarget,
      areaId,
    );

    butterflyScaleRef.current = THREE.MathUtils.damp(
      butterflyScaleRef.current,
      atmosphereTarget.butterflyFactor,
      2.5,
      delta,
    );
    fireflyFadeRef.current = THREE.MathUtils.damp(
      fireflyFadeRef.current,
      atmosphereTarget.fireflyFactor,
      2.5,
      delta,
    );

    let areaPlantsCache = areaPlantsCacheRef.current;
    if (
      !areaPlantsCache ||
      areaPlantsCache.plants !== gardenSave.plants ||
      areaPlantsCache.areaId !== areaId
    ) {
      areaPlantsCache = {
        plants: gardenSave.plants,
        areaId,
        areaPlants: gardenSave.plants.filter((p) => p.areaId === areaId),
      };
      areaPlantsCacheRef.current = areaPlantsCache;
    }
    const areaPlants = areaPlantsCache.areaPlants;
    const bScale = butterflyScaleRef.current;

    // 1. Butterflies drifting gently between terrain & planted flowers
    for (let i = 0; i < BUTTERFLIES.length; i++) {
      const group = butterflyRefs.current[i];
      if (!group) continue;
      if (bScale < 0.02) {
        group.visible = false;
        continue;
      }
      group.visible = true;

      const cfg = BUTTERFLIES[i];
      const anchorPlant =
        areaPlants.length > 0 ? areaPlants[i % areaPlants.length] : null;
      const baseX = areaId === 'greenhouse' ? cfg.baseCenter[0] * 0.65 : cfg.baseCenter[0];
      const baseZ = areaId === 'greenhouse' ? cfg.baseCenter[1] * 0.65 : cfg.baseCenter[1];
      const anchorX = anchorPlant
        ? THREE.MathUtils.lerp(baseX, anchorPlant.position[0], 0.55)
        : baseX;
      const anchorZ = anchorPlant
        ? THREE.MathUtils.lerp(baseZ, anchorPlant.position[2], 0.55)
        : baseZ;

      const a = t * cfg.speed + cfg.phase;
      const nextA = a + 0.05;
      const x = anchorX + Math.sin(a) * cfg.radiusX;
      const z = anchorZ + Math.sin(a * 2 + 0.6) * cfg.radiusZ * 0.65;
      const nextX = anchorX + Math.sin(nextA) * cfg.radiusX;
      const nextZ = anchorZ + Math.sin(nextA * 2 + 0.6) * cfg.radiusZ * 0.65;

      const groundY = getAreaHeight(areaId, x, z);
      const hoverY =
        groundY + 0.68 + Math.sin(t * 2.1 + cfg.phase) * 0.18 + Math.cos(a * 3) * 0.08;

      group.position.set(x, hoverY, z);
      group.rotation.y = Math.atan2(nextX - x, nextZ - z);
      group.scale.setScalar(bScale);

      const flap = Math.sin(t * cfg.flapSpeed + cfg.phase) * 0.88 + 0.2;
      const lw = leftWingRefs.current[i];
      const rw = rightWingRefs.current[i];
      if (lw) lw.rotation.z = flap;
      if (rw) rw.rotation.z = -flap;
    }

    // 2. Dragonflies gliding over the First Meadow pond and the brook.
    // Nachts/bei Dämmerung ruhen sie am Ufer statt weiterzufliegen.
    dragonflyActivityRef.current = THREE.MathUtils.damp(
      dragonflyActivityRef.current,
      getDragonflyActivity(resolvedTimeOfDay, resolvedWeather),
      1.8,
      delta,
    );
    const dAct = dragonflyActivityRef.current;
    for (let i = 0; i < DRAGONFLIES.length; i++) {
      const group = dragonflyRefs.current[i];
      if (!group) continue;
      const cfg = DRAGONFLIES[i];
      const inHabitat =
        cfg.habitat === 'pond'
          ? areaId === 'first-meadow'
          : areaId === 'whispering-brook';
      if (isWeatherRaining(resolvedWeather) || isWeatherSnowing(resolvedWeather) || !inHabitat) {
        group.visible = false;
        continue;
      }
      group.visible = true;

      const a = t * cfg.speed + cfg.phase;
      const nextA = a + 0.04;
      let x: number;
      let z: number;
      let nextX: number;
      let nextZ: number;
      let y: number;
      if (cfg.habitat === 'pond') {
        x = POND_CENTER.x + Math.cos(a) * cfg.radiusX;
        z = POND_CENTER.z + Math.sin(a * 2) * cfg.radiusZ * 0.55;
        nextX = POND_CENTER.x + Math.cos(nextA) * cfg.radiusX;
        nextZ = POND_CENTER.z + Math.sin(nextA * 2) * cfg.radiusZ * 0.55;
        y = getPondWaterY() + 0.34 + Math.sin(t * 3.2 + cfg.phase) * 0.07;
      } else if (cfg.habitat === 'brook-stream') {
        // Patrols a reach of the channel, following its winding centreline.
        x = -5.6 + Math.sin(a * 0.42) * cfg.radiusX;
        z =
          getWhisperingBrookStreamCenterZ(x) +
          Math.sin(a * 1.7) * cfg.radiusZ;
        nextX = -5.6 + Math.sin(nextA * 0.42) * cfg.radiusX;
        nextZ =
          getWhisperingBrookStreamCenterZ(nextX) +
          Math.sin(nextA * 1.7) * cfg.radiusZ;
        y =
          getWhisperingBrookWaterSurfaceY(x, z) +
          0.3 +
          Math.sin(t * 3.0 + cfg.phase) * 0.06;
      } else {
        x = WHISPERING_BROOK_WATERFALL_POOL.x + Math.cos(a) * cfg.radiusX;
        z = WHISPERING_BROOK_WATERFALL_POOL.z + Math.sin(a) * cfg.radiusZ;
        nextX =
          WHISPERING_BROOK_WATERFALL_POOL.x + Math.cos(nextA) * cfg.radiusX;
        nextZ =
          WHISPERING_BROOK_WATERFALL_POOL.z + Math.sin(nextA) * cfg.radiusZ;
        y =
          getWhisperingBrookWaterSurfaceY(x, z) +
          0.36 +
          Math.sin(t * 2.7 + cfg.phase) * 0.07;
      }

      // Ruheplatz am Gewässerrand; Flugposition wird per Aktivität
      // eingeblendet, damit der Übergang nicht springt.
      const restX =
        cfg.habitat === 'pond'
          ? POND_CENTER.x + cfg.radiusX + 0.55
          : cfg.habitat === 'brook-stream'
            ? -5.6 + cfg.radiusX
            : WHISPERING_BROOK_WATERFALL_POOL.x + cfg.radiusX + 0.4;
      const restZ =
        cfg.habitat === 'pond'
          ? POND_CENTER.z + (i % 2 === 0 ? 0.9 : -0.9)
          : cfg.habitat === 'brook-stream'
            ? getWhisperingBrookStreamCenterZ(restX) + 0.75
            : WHISPERING_BROOK_WATERFALL_POOL.z + 0.6;
      const restY =
        cfg.habitat === 'pond'
          ? getPondWaterY() + 0.14
          : getWhisperingBrookWaterSurfaceY(restX, restZ) + 0.16;
      group.position.set(
        THREE.MathUtils.lerp(restX, x, dAct),
        THREE.MathUtils.lerp(restY, y, dAct),
        THREE.MathUtils.lerp(restZ, z, dAct),
      );
      group.rotation.y = Math.atan2(nextX - x, nextZ - z);
      group.scale.setScalar(1);

      const wingPair = dragonflyWingRefs.current[i];
      if (wingPair) {
        wingPair.rotation.z = Math.sin(t * 24 + i) * 0.28 * dAct;
      }
    }

    // 3. Evening & night fireflies
    const fMesh = fireflyMeshRef.current;
    const fFade = fireflyFadeRef.current;
    if (fMesh) {
      if (fFade < 0.02) {
        fMesh.visible = false;
      } else {
        fMesh.visible = true;
        fireflyMaterial.opacity = 0.88 * fFade;
        for (let i = 0; i < FIREFLY_COUNT; i++) {
          const ff = fireflies[i];
          const a = t * ff.speed + ff.phase;
          const cx = areaId === 'greenhouse' ? ff.centerX * 0.58 : ff.centerX;
          const cz = areaId === 'greenhouse' ? ff.centerZ * 0.58 : ff.centerZ;
          const x = cx + Math.cos(a) * ff.orbitRadius;
          const z = cz + Math.sin(a * 0.85) * ff.orbitRadius;
          const baseY = getAreaHeight(areaId, cx, cz) + ff.heightOffset;
          const y = baseY + Math.sin(t * 1.6 + ff.phase * 1.4) * 0.22;

          const pulse = 0.5 + 0.5 * Math.sin(t * 2.8 + ff.phase * 3.1);
          const s = fFade * (0.45 + pulse * 0.75);

          dummy.position.set(x, y, z);
          dummy.scale.setScalar(s);
          dummy.updateMatrix();
          fMesh.setMatrixAt(i, dummy.matrix);
        }
        fMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // 4. Autonomous multi-species songbirds with natural perching, hopping, startle fleeing & return
    // Singvögel: Morgenchor, abends ruhiger, nachts schlafend.
    const songbirdActivity = getSongbirdActivity(
      resolvedTimeOfDay,
      resolvedWeather,
    );
    const showBirds =
      areaId !== 'greenhouse' &&
      !isWeatherRaining(resolvedWeather) &&
      songbirdActivity > 0;

    const playerX = characterMotionState.x;
    const playerY = characterMotionState.y;
    const playerZ = characterMotionState.z;
    const playerMoveSpeed = characterMotionState.horizontalSpeed;
    const speedStartleFactor =
      characterMotionState.locomotionMode === 'run'
        ? 1.38
        : characterMotionState.locomotionMode === 'jog'
          ? 1.16
          : playerMoveSpeed < 0.15
            ? 0.82
            : 1.0;

    const birdStates = birdStatesRef.current;
    const occupiedPerches = occupiedPerchesRef.current;
    occupiedPerches.clear();
    for (let i = 0; i < birdStates.length; i++) {
      const b = birdStates[i];
      if (b.mode === 'perched' && b.perchIndex >= 0) {
        occupiedPerches.add(b.perchIndex);
      } else if (b.mode === 'flying' && b.targetPerchIndex >= 0) {
        occupiedPerches.add(b.targetPerchIndex);
      }
    }

    const canPlayGlobalAudio =
      !state.playerInsideGardenHouse && t - lastGlobalBirdAudioRef.current > 1.35;

    for (let i = 0; i < MEADOW_BIRD_SEEDS.length; i++) {
      const group = birdRefs.current[i];
      if (!group) continue;
      if (!showBirds) {
        group.visible = false;
        continue;
      }
      group.visible = true;

      const seed = MEADOW_BIRD_SEEDS[i];
      const species = BIRD_SPECIES[seed.species];
      const b = birdStates[i];
      b.seedRand = nextPseudoRand(b.seedRand + delta * 0.13 + i * 0.01);

      const triggerBirdAudio = (kind: 'chirp' | 'flap' | 'both') => {
        if (!canPlayGlobalAudio) return;
        const dPlayer = Math.hypot(b.x - playerX, b.z - playerZ);
        if (dPlayer > 14.5) return;
        lastGlobalBirdAudioRef.current = t;
        if (kind === 'flap' || kind === 'both') {
          playBirdWingFlapSound(THREE.MathUtils.clamp(1.15 - dPlayer / 16, 0.35, 1.0));
        }
        if (kind === 'chirp' || kind === 'both') {
          playBirdChirpSound(seed.species);
        }
      };

      const startFleeing = (fromX: number, fromZ: number) => {
        const dx = b.x - fromX;
        const dz = b.z - fromZ;
        const len = Math.hypot(dx, dz) || 1;
        const awayX = dx / len;
        const awayZ = dz / len;
        // Slight personal scatter angle so birds don't scatter identically
        const scatter = (b.seedRand - 0.5) * 0.9;
        const cosS = Math.cos(scatter);
        const sinS = Math.sin(scatter);
        const dirX = awayX * cosS - awayZ * sinS;
        const dirZ = awayX * sinS + awayZ * cosS;

        const fleeDist = 7.5 + b.seedRand * 4.5;
        b.startX = b.x;
        b.startY = b.y;
        b.startZ = b.z;
        b.endX = THREE.MathUtils.clamp(b.x + dirX * fleeDist, -13.5, 13.5);
        b.endZ = THREE.MathUtils.clamp(b.z + dirZ * fleeDist, -13.5, 13.5);
        b.endY = Math.max(b.y + 2.1, species.scale * 0.4 + seed.soarHeight + 1.2);
        b.mode = 'fleeing';
        b.perchIndex = -1;
        b.targetPerchIndex = -1;
        b.flightProgress = 0;
        b.flightDuration = 1.65 + b.seedRand * 0.65;
        b.arcHeight = 1.35 + b.seedRand * 0.6;
        b.timer =
          species.fleeCooldownMin +
          b.seedRand * (species.fleeCooldownMax - species.fleeCooldownMin);
        triggerBirdAudio('both');
      };

      const launchToPerch = (nextIdx: number) => {
        const target = perches[nextIdx];
        if (!target) return;
        const dist = Math.hypot(target.x - b.x, target.z - b.z);
        b.mode = 'flying';
        b.perchIndex = -1;
        b.targetPerchIndex = nextIdx;
        occupiedPerches.add(nextIdx);
        b.startX = b.x;
        b.startY = b.y;
        b.startZ = b.z;
        b.endX = target.x;
        b.endY = target.y;
        b.endZ = target.z;
        b.flightProgress = 0;
        b.flightDuration = THREE.MathUtils.clamp(dist / species.flightSpeed, 0.95, 3.6);
        b.arcHeight = Math.min(2.6, 0.75 + dist * 0.14);
        triggerBirdAudio(dist > 4.2 ? 'flap' : 'chirp');
      };

      let wingFlap = 0;
      let tailBob = 0;
      let hopY: number;

      if (b.mode === 'perched') {
        const perch = perches[b.perchIndex];
        if (!perch) {
          b.mode = 'circling';
          b.timer = 4.0;
        } else {
          // 1. Check proximity startle (either directly to bird or to occupied birdhouse)
          const dBird = Math.hypot(playerX - b.x, playerZ - b.z);
          const dHeight = Math.abs(playerY + 1.1 - b.y);
          const dHouse =
            perch.houseX !== undefined && perch.houseZ !== undefined
              ? Math.hypot(playerX - perch.houseX, playerZ - perch.houseZ)
              : 999;

          const birdThreshold =
            species.shyRadius * seed.shynessJitter * speedStartleFactor;
          const houseThreshold =
            species.birdhouseShyRadius * seed.shynessJitter * speedStartleFactor;

          const birdStartled = dBird < birdThreshold && dHeight < 2.9;
          const houseStartled = dHouse < houseThreshold;

          if (birdStartled || houseStartled) {
            startFleeing(playerX, playerZ);
          } else {
            // 2. Natural idle micro-behaviors: curious head turns, tail bobs, small perch hops & chirps
            b.headTimer -= delta;
            if (b.headTimer <= 0) {
              b.headTimer = 0.65 + b.seedRand * 1.9;
              if (dBird < birdThreshold + 2.2) {
                // Glance curiously toward nearby Vanessa
                const toPlayerYaw = Math.atan2(playerX - b.x, playerZ - b.z);
                b.targetHeadYaw = THREE.MathUtils.clamp(
                  shortestAngleDiff(b.yaw, toPlayerYaw),
                  -0.95,
                  0.95,
                );
                b.targetHeadPitch = -0.18;
              } else {
                b.targetHeadYaw = (b.seedRand - 0.5) * 1.35;
                b.targetHeadPitch = (nextPseudoRand(b.seedRand + 0.3) - 0.45) * 0.42;
              }
            }
            b.headYaw = THREE.MathUtils.damp(b.headYaw, b.targetHeadYaw, 11, delta);
            b.headPitch = THREE.MathUtils.damp(b.headPitch, b.targetHeadPitch, 11, delta);

            // Tiny occasional hop-shift along fence rails / branches (not tiny birdhouse dowels)
            b.hopTimer -= delta;
            if (b.hopTimer <= 0) {
              b.hopTimer = 2.4 + b.seedRand * 3.8;
              if (perch.kind !== 'birdhouse') {
                const hopDir = b.seedRand > 0.5 ? 1 : -1;
                b.hopOffsetX = THREE.MathUtils.clamp(
                  b.hopOffsetX + Math.cos(perch.yaw) * 0.08 * hopDir,
                  -0.16,
                  0.16,
                );
                b.hopOffsetZ = THREE.MathUtils.clamp(
                  b.hopOffsetZ - Math.sin(perch.yaw) * 0.08 * hopDir,
                  -0.16,
                  0.16,
                );
              }
            }
            const hopCycle = Math.max(0, b.hopTimer - 2.15);
            hopY = hopCycle > 0 ? Math.sin((hopCycle / 0.25) * Math.PI) * 0.025 : 0;

            b.x = THREE.MathUtils.damp(b.x, perch.x + b.hopOffsetX, 10, delta);
            const perchBreathe = Math.sin(t * 2.6 + seed.phase) * 0.004;
            b.y = THREE.MathUtils.damp(b.y, perch.y + hopY + perchBreathe, 12, delta);
            b.z = THREE.MathUtils.damp(b.z, perch.z + b.hopOffsetZ, 10, delta);
            b.yaw += shortestAngleDiff(b.yaw, perch.yaw) * Math.min(1, delta * 5);
            // Gewichtsverlagerung auf der Stange: langsames Rollen/Nicken
            // von Fuß zu Fuß statt starrer Sitzpose.
            b.pitch = THREE.MathUtils.damp(
              b.pitch, Math.sin(t * 1.7 + seed.phase) * 0.045, 8, delta,
            );
            b.roll = THREE.MathUtils.damp(
              b.roll, Math.sin(t * 1.15 + seed.phase * 2) * 0.06, 8, delta,
            );

            tailBob = Math.sin(t * 2.8 + seed.phase) * 0.07;
            wingFlap = 0.04;

            // Gentle perched birdsong
            b.chirpCooldown -= delta;
            if (b.chirpCooldown <= 0) {
              // Morgenchor: kürzere Pausen bei hoher Aktivität.
              b.chirpCooldown =
                (5.5 + b.seedRand * 8.5) / Math.max(0.25, songbirdActivity);
              triggerBirdAudio('chirp');
            }

            // Spontaneous relocation to another perch or circling pass
            b.timer -= delta;
            if (b.timer <= 0) {
              b.timer =
                species.minPerchTime +
                b.seedRand * (species.maxPerchTime - species.minPerchTime);
              if (seed.species === 'swallow' && b.seedRand > 0.45) {
                b.mode = 'circling';
                b.perchIndex = -1;
                b.circlingAngle = Math.atan2(
                  b.z - seed.homeCenter[1],
                  b.x - seed.homeCenter[0],
                );
                b.timer = 6.0 + b.seedRand * 5.0;
                triggerBirdAudio('chirp');
              } else {
                const nextIdx = pickNextPerchIndex(
                  b.perchIndex,
                  perches,
                  species,
                  occupiedPerches,
                  playerX,
                  playerZ,
                  b.seedRand,
                );
                if (nextIdx >= 0 && nextIdx !== b.perchIndex) {
                  launchToPerch(nextIdx);
                }
              }
            }
          }
        }
      } else if (b.mode === 'flying' || b.mode === 'fleeing') {
        b.flightProgress = Math.min(1, b.flightProgress + delta / b.flightDuration);
        const u = b.flightProgress;
        // Smooth ease-in-out progress
        const smoothU = u * u * (3 - 2 * u);

        const prevX = b.x;
        const prevY = b.y;
        const prevZ = b.z;

        b.x = THREE.MathUtils.lerp(b.startX, b.endX, smoothU);
        b.z = THREE.MathUtils.lerp(b.startZ, b.endZ, smoothU);
        // Parabolic flight arc with slight undulating dip for finches
        const wave =
          seed.species === 'goldfinch' ? Math.sin(u * Math.PI * 3.5) * 0.22 : 0;
        b.y =
          THREE.MathUtils.lerp(b.startY, b.endY, smoothU) +
          Math.sin(u * Math.PI) * b.arcHeight +
          wave;

        const vx = b.x - prevX;
        const vy = b.y - prevY;
        const vz = b.z - prevZ;
        const horizSpeed = Math.hypot(vx, vz);

        if (horizSpeed > 0.0005) {
          const targetYaw = Math.atan2(vx, vz);
          const turnDelta = shortestAngleDiff(b.yaw, targetYaw);
          b.yaw += turnDelta * Math.min(1, delta * 9);
          b.roll = THREE.MathUtils.damp(
            b.roll,
            THREE.MathUtils.clamp(-turnDelta * 1.4, -0.55, 0.55),
            8,
            delta,
          );
          b.pitch = THREE.MathUtils.damp(
            b.pitch,
            THREE.MathUtils.clamp(-vy / Math.max(0.01, horizSpeed) * 0.65, -0.45, 0.42),
            8,
            delta,
          );
        }

        b.headYaw = THREE.MathUtils.damp(b.headYaw, 0, 10, delta);
        b.headPitch = THREE.MathUtils.damp(b.headPitch, 0, 10, delta);

        // Alternating rapid wingbeats & brief gliding phases (landing flare near u > 0.84)
        const glideWindow = Math.sin(t * 2.2 + seed.phase);
        const isGliding =
          b.mode === 'flying' &&
          u > 0.25 &&
          u < 0.82 &&
          glideWindow > 1 - species.glideRatio * 2;

        if (u > 0.85 && b.mode === 'flying') {
          // Braking flutter just before landing
          wingFlap = Math.sin(t * species.flapSpeed * 1.35 + i) * 0.72 + 0.15;
          b.pitch = THREE.MathUtils.damp(b.pitch, -0.28, 10, delta);
        } else if (isGliding) {
          wingFlap = 0.14;
        } else {
          wingFlap = Math.sin(t * species.flapSpeed + i * 1.3) * 0.84 + 0.12;
        }
        tailBob = 0.08;

        if (b.flightProgress >= 1) {
          if (b.mode === 'fleeing') {
            // Stay away circling calmly in the treetops/sky before returning
            b.mode = 'circling';
            b.circlingAngle = Math.atan2(
              b.z - seed.homeCenter[1],
              b.x - seed.homeCenter[0],
            );
          } else if (b.targetPerchIndex >= 0 && perches[b.targetPerchIndex]) {
            const p = perches[b.targetPerchIndex];
            b.mode = 'perched';
            b.perchIndex = b.targetPerchIndex;
            b.targetPerchIndex = -1;
            b.x = p.x;
            b.y = p.y;
            b.z = p.z;
            b.hopOffsetX = 0;
            b.hopOffsetZ = 0;
            b.timer =
              species.minPerchTime +
              b.seedRand * (species.maxPerchTime - species.minPerchTime);
          } else {
            b.mode = 'circling';
            b.timer = 5.0;
          }
        }
      } else {
        // 'circling': graceful soaring / sky patrol outside immediate disturbance
        const dir = i % 2 === 0 ? 1 : -1;
        b.circlingAngle += delta * (species.flightSpeed * 0.085) * dir;
        const rX = 3.6 + (i % 3) * 1.15;
        const rZ = 2.9 + (i % 2) * 1.1;
        const targetX = seed.homeCenter[0] + Math.cos(b.circlingAngle) * rX;
        const targetZ = seed.homeCenter[1] + Math.sin(b.circlingAngle) * rZ;
        const targetY =
          seed.soarHeight + Math.sin(t * 1.1 + seed.phase) * 0.35 + 0.35;

        const prevX = b.x;
        const prevZ = b.z;
        b.x = THREE.MathUtils.damp(b.x, targetX, 3.2, delta);
        b.y = THREE.MathUtils.damp(b.y, targetY, 3.2, delta);
        b.z = THREE.MathUtils.damp(b.z, targetZ, 3.2, delta);

        const vx = b.x - prevX;
        const vz = b.z - prevZ;
        if (Math.hypot(vx, vz) > 0.0005) {
          const aimYaw = Math.atan2(vx, vz);
          b.yaw += shortestAngleDiff(b.yaw, aimYaw) * Math.min(1, delta * 7);
        }
        b.roll = THREE.MathUtils.damp(b.roll, -0.26 * dir, 4, delta);
        b.pitch = THREE.MathUtils.damp(b.pitch, 0.04, 4, delta);
        b.headYaw = THREE.MathUtils.damp(b.headYaw, 0, 8, delta);
        b.headPitch = THREE.MathUtils.damp(b.headPitch, 0, 8, delta);

        const glideWindow = Math.sin(t * 1.6 + seed.phase);
        wingFlap =
          glideWindow > 1 - species.glideRatio * 2.1
            ? 0.14
            : Math.sin(t * species.flapSpeed + i) * 0.78 + 0.1;

        b.chirpCooldown -= delta;
        if (b.chirpCooldown <= 0) {
          b.chirpCooldown =
            (6.5 + b.seedRand * 8.0) / Math.max(0.25, songbirdActivity);
          triggerBirdAudio('chirp');
        }

        // Return to a safe perch after cooldown elapses
        b.timer -= delta;
        if (b.timer <= 0 && perches.length > 0) {
          const returnIdx = pickNextPerchIndex(
            -1,
            perches,
            species,
            occupiedPerches,
            playerX,
            playerZ,
            b.seedRand,
          );
          if (returnIdx >= 0) {
            const p = perches[returnIdx];
            const distToPlayer = Math.hypot(p.x - playerX, p.z - playerZ);
            if (distToPlayer > species.shyRadius + 0.8) {
              launchToPerch(returnIdx);
            } else {
              // Wait a couple extra seconds if player is still standing right next to perches
              b.timer = 2.5;
            }
          }
        }
      }

      group.position.set(b.x, b.y, b.z);
      group.rotation.order = 'YXZ';
      group.rotation.set(b.pitch, b.yaw, b.roll);
      group.scale.setScalar(species.scale * BIRD_INDIVIDUAL_SCALE[i]);

      const head = birdHeadRefs.current[i];
      if (head) {
        head.rotation.y = b.headYaw;
        head.rotation.x = b.headPitch;
        head.rotation.z = -b.roll * 0.7; // Blickstabilisierung gegen Rumpfroll
      }

      const tail = birdTailRefs.current[i];
      if (tail) {
        tail.rotation.x = species.tailTilt + tailBob;
      }

      const lw = birdLeftWingRefs.current[i];
      const rw = birdRightWingRefs.current[i];
      const isPerched = b.mode === 'perched';
      if (lw) {
        lw.rotation.z = isPerched ? 0.36 : -wingFlap;
        lw.rotation.y = isPerched ? -0.18 : 0;
      }
      if (rw) {
        rw.rotation.z = isPerched ? -0.36 : wingFlap;
        rw.rotation.y = isPerched ? 0.18 : 0;
      }
    }
  });

  // Paket E: Deckfedern im Körpermaßstab (Umfang ~0,19 m -> 2×1),
  // Flügel/Schwanz mit normierten UVs und Repeat 1, Schnabel/Beine
  // Keratin, Insekten Chitin/Membran statt glatter Flächen.
  const featherTex = creatureSurfaceProps('feather', 2, 1);
  const featherTexFlat = creatureSurfaceProps('feather', 1, 1);
  const keratinTex = creatureSurfaceProps('keratin', 2, 1);
  const chitinTex = creatureSurfaceProps('chitin', 2, 2);
  const dragonflyTex = creatureSurfaceProps('chitin', 1, 2);
  const membraneTex = creatureSurfaceProps('membrane', 1, 1);
  const butterflyWingTex = creatureSurfaceProps('butterfly-wing', 1, 1);
  const barkTex = getProceduralTextureSet('bark', 2, 1);
  const eggTex = creatureSurfaceProps('egg', 2, 2);

  return (
    <StaticBatch batchKey={`${currentArea}|${decorations.length}`}>
      {/* Meadow Butterflies */}
      {BUTTERFLIES.map((cfg, idx) => (
        <group
          key={`butterfly-${idx}`}
          name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
            butterflyRefs.current[idx] = el;
          }}
        >
          <mesh geometry={butterflyBodyGeo}>
            <meshPhysicalMaterial {...chitinTex} color="#3c332c" sheen={0.35} />
          </mesh>
          {[-1, 1].map((side) => (
            <group key={side} position={[side * 0.003, 0.004, 0.025]} rotation={[0.7, side * 0.5, side * -0.4]}>
              <mesh position={[0, 0.014, 0]}>
                <capsuleGeometry args={[0.0008, 0.026, 3, 6]} />
                <meshPhysicalMaterial {...chitinTex} color="#3c332c" />
              </mesh>
              <mesh position={[0, 0.029, 0]}>
                <sphereGeometry args={[0.0022, 8, 6]} />
                <meshPhysicalMaterial {...chitinTex} color={cfg.accent} />
              </mesh>
            </group>
          ))}
          <mesh
            name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
              rightWingRefs.current[idx] = el;
            }}
            geometry={wingGeometry}
            position={[0.004, 0, 0]}
          >
            <meshPhysicalMaterial
              {...butterflyWingTex}
              color={cfg.color}
              emissive={cfg.accent}
              emissiveIntensity={0.05}
              iridescence={0.38}
              sheen={0.35}
              side={THREE.DoubleSide}
            />
          </mesh>
          <mesh
            name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
              leftWingRefs.current[idx] = el;
            }}
            geometry={wingGeometry}
            position={[-0.004, 0, 0]}
            scale={[-1, 1, 1]}
          >
            <meshPhysicalMaterial
              {...butterflyWingTex}
              color={cfg.color}
              emissive={cfg.accent}
              emissiveIntensity={0.05}
              iridescence={0.38}
              sheen={0.35}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}

      {/* Pond Dragonflies */}
      {DRAGONFLIES.map((cfg, idx) => (
        <group
          key={`dragonfly-${idx}`}
          name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
            dragonflyRefs.current[idx] = el;
          }}
        >
          <mesh geometry={dragonflyBodyGeo}>
            <meshPhysicalMaterial
              {...dragonflyTex}
              color={cfg.color}
              roughness={0.75}
              metalness={0.25}
              iridescence={0.65}
              clearcoat={0.5}
            />
          </mesh>
          {[-0.055, -0.04, -0.025, -0.01].map((z) => (
            <mesh key={z} position={[0, 0, z]}>
              <torusGeometry args={[0.0034, 0.0008, 5, 12]} />
              <meshPhysicalMaterial {...chitinTex} color="#2e3d42" />
            </mesh>
          ))}
          {/* Compound eyes */}
          <mesh position={[-0.0045, 0.002, 0.064]}>
            <sphereGeometry args={[0.0038, 8, 6]} />
            <meshPhysicalMaterial {...chitinTex} color="#1f2c36" roughness={0.4} clearcoat={0.9} iridescence={0.3} />
          </mesh>
          <mesh position={[0.0045, 0.002, 0.064]}>
            <sphereGeometry args={[0.0038, 8, 6]} />
            <meshPhysicalMaterial {...chitinTex} color="#1f2c36" roughness={0.4} clearcoat={0.9} iridescence={0.3} />
          </mesh>
          <group
            name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
              dragonflyWingRefs.current[idx] = el;
            }}
            position={[0, 0.006, 0.032]}
          >
            {/* Forewings */}
            <mesh geometry={dragonflyWingGeometry} rotation={[0, 0.16, 0]}>
              <meshPhysicalMaterial
                {...membraneTex}
                color="#e3f7fc"
                transparent
                opacity={0.64}
                iridescence={0.42}
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh
              geometry={dragonflyWingGeometry}
              scale={[-1, 1, 1]}
              rotation={[0, -0.16, 0]}
            >
              <meshPhysicalMaterial
                {...membraneTex}
                color="#e3f7fc"
                transparent
                opacity={0.64}
                iridescence={0.42}
                side={THREE.DoubleSide}
              />
            </mesh>
            {/* Hindwings */}
            <mesh
              geometry={dragonflyWingGeometry}
              position={[0, -0.002, -0.016]}
              rotation={[0, -0.1, 0]}
              scale={[0.88, 1, 0.92]}
            >
              <meshPhysicalMaterial
                {...membraneTex}
                color="#ddf4fa"
                transparent
                opacity={0.58}
                iridescence={0.4}
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh
              geometry={dragonflyWingGeometry}
              position={[0, -0.002, -0.016]}
              scale={[-0.88, 1, 0.92]}
              rotation={[0, 0.1, 0]}
            >
              <meshPhysicalMaterial
                {...membraneTex}
                color="#ddf4fa"
                transparent
                opacity={0.58}
                iridescence={0.4}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        </group>
      ))}

      {/* Evening & Night Fireflies */}
      <instancedMesh
        ref={fireflyMeshRef} name={STATIC_BATCH_ROOT_NAME}
        args={[fireflyGeometry, fireflyMaterial, FIREFLY_COUNT]}
        frustumCulled={false}
      />

      {/* Vogelnest mit Eiern am ersten Baum-/Häuschenplatz des Gebiets */}
      {(() => {
        const nestPerch =
          perches.find((perch) => perch.kind === 'tree') ??
          perches.find((perch) => perch.kind === 'birdhouse');
        if (!nestPerch) return null;
        return (
          <group position={[nestPerch.x + 0.16, nestPerch.y - 0.02, nestPerch.z + 0.1]}>
            <mesh geometry={birdNestBowlGeo} castShadow receiveShadow>
              <meshStandardMaterial color="#7e5f40" map={barkTex.map} normalMap={barkTex.normalMap} normalScale={new THREE.Vector2(0.65, 0.65)} roughnessMap={barkTex.roughnessMap} aoMap={barkTex.aoMap} roughness={1} />
            </mesh>
            {[
              [-0.032, -0.004, 0.01, 0.2],
              [0.03, -0.002, -0.018, -0.25],
              [0.002, 0.004, 0.036, 0.12],
            ].map(([x, y, z, tilt], i) => (
              <mesh key={i} geometry={birdNestEggGeo} position={[x, y, z]} rotation={[tilt, i * 1.1, 0]} castShadow>
                <meshPhysicalMaterial
                  {...eggTex}
                  color={i === 1 ? '#cfe3dd' : '#e8f0e4'}
                  roughness={0.86}
                  clearcoat={0.28}
                />
              </mesh>
            ))}
          </group>
        );
      })()}

      {/* Living Multi-Species Garden Songbirds */}
      {MEADOW_BIRD_SEEDS.map((seed, idx) => {
        const sp = BIRD_SPECIES[seed.species];
        const birdSeed = hashStringSeed(seed.id);
        const bodyTint = tintCoatColor(sp.bodyColor, birdSeed);
        return (
          <group
            key={seed.id}
            name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
              birdRefs.current[idx] = el;
            }}
          >
            {/* Slender tarsus legs, forward toes & rear hallux grounded cleanly at y = 0 */}
            {[-0.012, 0.012].map((lx, lIdx) => (
              <group key={lIdx} position={[lx, 0, 0]}>
                <mesh position={[0, 0.013, 0]} rotation={[0.1, 0, 0]}>
                  <cylinderGeometry args={[0.0024, 0.0028, 0.026, 6]} />
                  <meshPhysicalMaterial {...keratinTex} color="#5c493b" />
                </mesh>
                {[-0.48, 0, 0.48].map((toeYaw) => (
                  <mesh key={toeYaw} position={[Math.sin(toeYaw) * 0.0055, 0.0015, 0.0075]} rotation={[Math.PI / 2, toeYaw, 0]}>
                    <capsuleGeometry args={[0.0012, 0.008, 3, 6]} />
                    <meshPhysicalMaterial {...keratinTex} color="#5c493b" />
                  </mesh>
                ))}
                {/* Rear hallux toe */}
                <mesh position={[0, 0.0018, -0.005]} rotation={[Math.PI / 2, 0, 0]}>
                  <capsuleGeometry args={[0.0012, 0.006, 3, 6]} />
                  <meshPhysicalMaterial {...keratinTex} color="#5c493b" />
                </mesh>
              </group>
            ))}

            {/* Sculpted anatomical feathered torso */}
            <mesh geometry={birdTorsoGeo} position={[0, 0.044, 0]} castShadow>
              <meshPhysicalMaterial
                {...featherTex}
                color={bodyTint}
                sheen={0.34}
                sheenRoughness={0.75}
              />
            </mesh>

            <AnimalCoatFlakes radii={[0.03, 0.028, 0.05]} position={[0, 0.046, -0.004]} color={bodyTint} seed={birdSeed} count={46} flakeLength={0.02} kind="feather" topOnly={-0.1} />
            {/* Warm tinted breast plumage */}
            <mesh position={[0, 0.037, 0.021]} scale={[0.9, 0.96, 0.82]}>
              <sphereGeometry args={[0.026, 14, 10]} />
              <meshPhysicalMaterial
                {...featherTex}
                color={sp.breastColor}
                sheen={0.36}
              />
            </mesh>

            {/* Articulated sculpted head, crown cap, dark eyes with catchlights & arched culmen beak */}
            <group
              name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
                birdHeadRefs.current[idx] = el;
              }}
              position={[0, 0.072, 0.044]}
            >
              <mesh geometry={birdHeadGeo} castShadow>
                <meshPhysicalMaterial
                  {...featherTex}
                  color={bodyTint}
                  sheen={0.34}
                />
              </mesh>
              <mesh geometry={birdHeadGeo} position={[0, 0.006, -0.002]} scale={[0.94, 0.82, 0.94]}>
                <meshPhysicalMaterial
                  {...featherTex}
                  color={sp.capColor}
                  sheen={0.3}
                />
              </mesh>
              <AnimalEyes y={0.005} z={0.015} spacing={0.014} radius={0.0048} irisColor="#2a1c12" seed={birdSeed} lateralYaw={0.55} />
              <mesh geometry={birdUpperBeakGeo} position={[0, 0.001, 0.021]} scale={[0.85, 0.72, 1]}>
                <meshPhysicalMaterial {...keratinTex} color="#d99a42" roughness={0.85} clearcoat={0.25} />
              </mesh>
              <mesh geometry={birdLowerBeakGeo} position={[0, -0.0035, 0.02]} scale={[0.72, 0.56, 1]}>
                <meshPhysicalMaterial {...keratinTex} color="#e8b96a" roughness={0.9} clearcoat={0.2} />
              </mesh>
            </group>

            {/* Feathered fan tail plumage */}
            <group
              name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
                birdTailRefs.current[idx] = el;
              }}
              position={[0, 0.042, -0.042]}
            >
              <mesh geometry={birdTailFanGeo} rotation={[-0.12, 0, 0]}>
                <meshPhysicalMaterial
                  {...featherTexFlat}
                  color={sp.wingColor}
                  sheen={0.28}
                />
              </mesh>
              {[-0.16, 0.16].map((fanYaw) => (
                <mesh key={fanYaw} geometry={birdTailFanGeo} rotation={[-0.1, fanYaw, 0]} position={[0, -0.0015, 0.002]}>
                  <meshPhysicalMaterial {...featherTexFlat} color={sp.wingColor} sheen={0.24} />
                </mesh>
              ))}
              {seed.species === 'swallow' && (
                <>
                  <mesh
                    geometry={swallowForkGeo}
                    position={[-0.006, 0.002, -0.048]}
                    rotation={[0, 0.28, 0]}
                  >
                    <meshPhysicalMaterial
                      {...featherTexFlat}
                      color={sp.wingColor}
                    />
                  </mesh>
                  <mesh
                    geometry={swallowForkGeo}
                    position={[0.006, 0.002, -0.048]}
                    rotation={[0, -0.28, 0]}
                  >
                    <meshPhysicalMaterial
                      {...featherTexFlat}
                      color={sp.wingColor}
                    />
                  </mesh>
                </>
              )}
            </group>

            {/* Shoulder-pivoted feathered wings */}
            <group
              name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
                birdLeftWingRefs.current[idx] = el;
              }}
              position={[-0.024, 0.052, 0.005]}
            >
              <mesh geometry={birdWingLeftGeo} position={[0.004, 0.004, 0.006]} scale={[0.72, 1, 0.78]}>
                <meshPhysicalMaterial {...featherTexFlat} color={bodyTint} sheen={0.3} />
              </mesh>
              <mesh geometry={birdWingLeftGeo}>
                <meshPhysicalMaterial
                  {...featherTexFlat}
                  color={sp.wingColor}
                  sheen={0.3}
                />
              </mesh>
            </group>
            <group
              name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
                birdRightWingRefs.current[idx] = el;
              }}
              position={[0.024, 0.052, 0.005]}
            >
              <mesh geometry={birdWingRightGeo} position={[-0.004, 0.004, 0.006]} scale={[0.72, 1, 0.78]}>
                <meshPhysicalMaterial {...featherTexFlat} color={bodyTint} sheen={0.3} />
              </mesh>
              <mesh geometry={birdWingRightGeo}>
                <meshPhysicalMaterial
                  {...featherTexFlat}
                  color={sp.wingColor}
                  sheen={0.3}
                />
              </mesh>
            </group>
          </group>
        );
      })}
    </StaticBatch>
  );
}
