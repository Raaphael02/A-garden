import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { AreaId } from '../storage/saveSchema';
import { getPortalsForArea } from './areaConnections';
import {
  getAreaHeight,
  getWhisperingBrookChannelMetrics,
  projectToWhisperingBrookSpring,
} from './terrainMath';
import { ZoneStreamingSection } from './areas/ZoneStreamingSection';
import { getProceduralTextureSet } from './proceduralTextures';
import {
  createBrilliantCrystalGeometry,
  createOrganicBoulderGeometry,
  createOrganicFernGeometry,
  createOrganicPebbleGeometry,
  createOrganicShrubGeometry,
  createSculptedTreeCrownGeometry,
  createSculptedTreeTrunkGeometry,
  createWildflowerSprayGeometry,
} from './organicGeometries';
import {
  InstancedBoxes,
  Railing,
  buildFoundationStoneLayout,
  buildMossSkirtLayout,
  currentArchitectureDetailTier,
} from './architectureDetail';

const N_BARK = new THREE.Vector2(0.85, 0.85);
const N_FOLIAGE = new THREE.Vector2(0.45, 0.45);
const N_STONE = new THREE.Vector2(0.78, 0.78);
const N_WOOD = new THREE.Vector2(0.42, 0.42);

interface BiomePalette {
  seed: number;
  trunkA: string;
  trunkB: string;
  canopyColors: string[];
  shrubColors: string[];
  flowerColors: string[];
  stoneColors: string[];
  treeCount: number;
  shrubCount: number;
  flowerCount: number;
  rockCount: number;
  fernCount: number;
}

const BIOME_PALETTES: Record<AreaId, BiomePalette> = {
  'first-meadow': {
    seed: 1109,
    trunkA: '#6b4e38',
    trunkB: '#dcd4c2',
    canopyColors: ['#5c8f49', '#6e9e54', '#7db05d', '#f0c4d0'],
    shrubColors: ['#57874b', '#679855', '#76a45e'],
    flowerColors: ['#f8e08d', '#f5bfd0', '#f2efe8', '#bfd8f8'],
    stoneColors: ['#868c82', '#708469', '#94988d'],
    treeCount: 84,
    shrubCount: 72,
    flowerCount: 96,
    rockCount: 44,
    fernCount: 48,
  },
  'memory-forest': {
    seed: 2213,
    trunkA: '#5f4938',
    trunkB: '#735844',
    canopyColors: ['#4a7845', '#5a8a4f', '#679759', '#77a461'],
    shrubColors: ['#487243', '#56854d', '#638f58'],
    flowerColors: ['#dce8cf', '#b7d4e6', '#ebd8a4'],
    stoneColors: ['#7f897d', '#647d5e', '#8e9489'],
    treeCount: 96,
    shrubCount: 80,
    flowerCount: 72,
    rockCount: 52,
    fernCount: 76,
  },
  'evening-field': {
    seed: 3329,
    trunkA: '#705540',
    trunkB: '#c5b8a4',
    canopyColors: ['#6e8e4f', '#899f57', '#9aa65e', '#937bb8'],
    shrubColors: ['#688855', '#7a945e', '#85789b'],
    flowerColors: ['#bfa6e6', '#e6b2c6', '#f7d58b'],
    stoneColors: ['#8f8786', '#7a757e', '#9c938a'],
    treeCount: 76,
    shrubCount: 70,
    flowerCount: 110,
    rockCount: 40,
    fernCount: 42,
  },
  'star-garden': {
    seed: 4441,
    trunkA: '#585b6a',
    trunkB: '#767a8c',
    canopyColors: ['#45686b', '#527c7e', '#658894', '#7a7da8'],
    shrubColors: ['#466668', '#52787a', '#64768d'],
    flowerColors: ['#a7d5f2', '#c8b8f5', '#f5e4b8'],
    stoneColors: ['#8c9ba5', '#6e7f8c', '#a2b0ba'],
    treeCount: 72,
    shrubCount: 64,
    flowerCount: 84,
    rockCount: 48,
    fernCount: 44,
  },
  greenhouse: {
    seed: 5563,
    trunkA: '#6b4d38',
    trunkB: '#cfc6b6',
    canopyColors: ['#5f9452', '#70a45c', '#f0bfd0', '#8ab868'],
    shrubColors: ['#54894d', '#679c59', '#77a863'],
    flowerColors: ['#f6c6d5', '#fae08a', '#c9e0fa', '#f2efe8'],
    stoneColors: ['#9a9488', '#7e8976', '#a8a296'],
    treeCount: 78,
    shrubCount: 76,
    flowerCount: 100,
    rockCount: 36,
    fernCount: 52,
  },
  treehouse: {
    seed: 6679,
    trunkA: '#6d4e37',
    trunkB: '#856144',
    canopyColors: ['#5c8c48', '#6f9e52', '#81aa58', '#96b45c'],
    shrubColors: ['#517f47', '#618f52', '#709b59'],
    flowerColors: ['#f8df8c', '#e6b89c', '#f2efe8'],
    stoneColors: ['#82897d', '#697f62', '#94988d'],
    treeCount: 92,
    shrubCount: 76,
    flowerCount: 80,
    rockCount: 48,
    fernCount: 68,
  },
  'secret-grove': {
    seed: 7789,
    trunkA: '#644a42',
    trunkB: '#7a5a4e',
    canopyColors: ['#59946b', '#6ea67c', '#efb8cb', '#f2cad8'],
    shrubColors: ['#4d8662', '#609872', '#71a37f'],
    flowerColors: ['#f5c5d8', '#a8e2eb', '#f8e6b4'],
    stoneColors: ['#7d8d86', '#627c72', '#909e96'],
    treeCount: 88,
    shrubCount: 74,
    flowerCount: 92,
    rockCount: 46,
    fernCount: 64,
  },
  'sunlit-glade': {
    seed: 8893,
    trunkA: '#e2dac8',
    trunkB: '#d1c8b4',
    canopyColors: ['#7fb059', '#94c064', '#a4ca6e', '#6f9f4f'],
    shrubColors: ['#5f924d', '#70a259', '#81af63'],
    flowerColors: ['#fff4cc', '#f7d56a', '#f4c7d7', '#c8dff7'],
    stoneColors: ['#959588', '#7d8a70', '#a4a296'],
    treeCount: 82,
    shrubCount: 70,
    flowerCount: 108,
    rockCount: 38,
    fernCount: 48,
  },
  'whispering-brook': {
    seed: 9901,
    trunkA: '#684e3b',
    trunkB: '#7c5d46',
    canopyColors: ['#4c7a49', '#5a8b53', '#68985d', '#446d42'],
    shrubColors: ['#497746', '#568652', '#64935c'],
    flowerColors: ['#cde6f5', '#f5e4ad', '#f2efe8'],
    stoneColors: ['#818c86', '#697d72', '#949c96'],
    treeCount: 88,
    shrubCount: 76,
    flowerCount: 84,
    rockCount: 54,
    fernCount: 66,
  },
};

function createSeededRand(seedStart: number) {
  let seed = seedStart;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

interface PlacementItem {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  color: string;
  secondaryColor?: string;
}

function isNearStream(areaId: AreaId, x: number, z: number): boolean {
  if (areaId !== 'whispering-brook') return false;
  if (getWhisperingBrookChannelMetrics(x, z).distFromCenter < 2.3) return true;
  const { along, across } = projectToWhisperingBrookSpring(x, z);
  return along >= -6.5 && along <= 13.5 && Math.abs(across) < 5.6;
}

function isNearGreenhouseDoorPath(areaId: AreaId, x: number, z: number): boolean {
  if (areaId !== 'greenhouse') return false;
  return Math.abs(x) < 2.2 && z > 6.0 && z < 26.0;
}

function isNearAreaPortalPath(areaId: AreaId, x: number, z: number): boolean {
  const portals = getPortalsForArea(areaId);
  for (let i = 0; i < portals.length; i++) {
    const [px, pz] = portals[i].position;
    if (Math.hypot(x - px, z - pz) < 3.2) return true;
    const pLen = Math.hypot(px, pz);
    if (pLen > 12) {
      const ux = px / pLen;
      const uz = pz / pLen;
      const along = x * ux + z * uz;
      const perp = Math.abs(x * -uz + z * ux);
      if (along > pLen - 3.5 && along < pLen + 7.5 && perp < 2.1) {
        return true;
      }
    }
  }
  return false;
}

export interface OuterLandmarkSetup {
  arch: { x: number; z: number; rotY: number; crystal: string };
  pavilion: { x: number; z: number; rotY: number; roof: string };
}

function getOuterLandmarkSetup(areaId: AreaId): OuterLandmarkSetup {
  switch (areaId) {
    case 'first-meadow':
      return {
        arch: { x: 24.5, z: -26.5, rotY: -0.7, crystal: '#8ce6b8' },
        pavilion: { x: 22.0, z: 24.0, rotY: 0.4, roof: '#8f5f47' },
      };
    case 'memory-forest':
      return {
        arch: { x: -27.0, z: -22.0, rotY: 0.6, crystal: '#8ad8f0' },
        pavilion: { x: 26.5, z: 21.0, rotY: -0.5, roof: '#5e7356' },
      };
    case 'evening-field':
      return {
        arch: { x: 25.0, z: 24.0, rotY: 2.3, crystal: '#d4a6ff' },
        pavilion: { x: -24.5, z: -23.0, rotY: 0.8, roof: '#7d5b74' },
      };
    case 'star-garden':
      return {
        arch: { x: 22.0, z: -24.0, rotY: -0.8, crystal: '#9ed2ff' },
        pavilion: { x: -24.0, z: 22.0, rotY: 0.6, roof: '#4c5e78' },
      };
    case 'greenhouse':
      return {
        arch: { x: -16.5, z: 18.5, rotY: 0.7, crystal: '#9ce6c2' },
        pavilion: { x: 18.0, z: 21.0, rotY: -0.4, roof: '#4f7a65' },
      };
    case 'treehouse':
      return {
        arch: { x: 24.0, z: 22.5, rotY: 2.1, crystal: '#f4ce7d' },
        pavilion: { x: -25.0, z: -20.5, rotY: 0.5, roof: '#886140' },
      };
    case 'secret-grove':
      return {
        arch: { x: 23.0, z: -24.5, rotY: -0.6, crystal: '#a6f0ea' },
        pavilion: { x: -22.5, z: -23.0, rotY: 0.7, roof: '#5a8370' },
      };
    case 'sunlit-glade':
      return {
        arch: { x: -25.0, z: 21.5, rotY: 0.9, crystal: '#ffe18a' },
        pavilion: { x: 26.0, z: 19.5, rotY: -0.5, roof: '#996a48' },
      };
    case 'whispering-brook':
      return {
        arch: { x: -25.5, z: -22.0, rotY: 0.7, crystal: '#8ce3e0' },
        pavilion: { x: 24.0, z: 23.0, rotY: -0.6, roof: '#52786a' },
      };
  }
}

function isNearOuterLandmark(areaId: AreaId, x: number, z: number): boolean {
  const lm = getOuterLandmarkSetup(areaId);
  if (Math.hypot(x - lm.arch.x, z - lm.arch.z) < 3.6) return true;
  if (Math.hypot(x - lm.pavilion.x, z - lm.pavilion.z) < 3.8) return true;
  return false;
}

interface OuterWorldPlacements {
  trees: PlacementItem[];
  shrubs: PlacementItem[];
  flowers: PlacementItem[];
  rocks: PlacementItem[];
  ferns: PlacementItem[];
  trailStones: PlacementItem[];
  fallenLogs: PlacementItem[];
}

const outerPlacementCache = new Map<AreaId, OuterWorldPlacements>();

function getOuterWorldPlacements(areaId: AreaId): OuterWorldPlacements {
  const cached = outerPlacementCache.get(areaId);
  if (cached) return cached;

  const palette = BIOME_PALETTES[areaId];
  const rand = createSeededRand(palette.seed);

  const trees: PlacementItem[] = [];
  let attempts = 0;
  while (trees.length < palette.treeCount && attempts < 900) {
    attempts++;
    const angle = rand() * Math.PI * 2;
    const r = 27.0 + rand() * 58.0;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    if (
      isNearStream(areaId, x, z) ||
      isNearGreenhouseDoorPath(areaId, x, z) ||
      isNearAreaPortalPath(areaId, x, z) ||
      isNearOuterLandmark(areaId, x, z)
    ) {
      continue;
    }
    trees.push({
      x,
      y: getAreaHeight(areaId, x, z) - 0.14,
      z,
      scale: 0.95 + rand() * 0.72,
      rotY: rand() * Math.PI * 2,
      color: palette.canopyColors[trees.length % palette.canopyColors.length],
      secondaryColor: trees.length % 3 === 0 ? palette.trunkB : palette.trunkA,
    });
  }

  const shrubs: PlacementItem[] = [];
  attempts = 0;
  while (shrubs.length < palette.shrubCount && attempts < 700) {
    attempts++;
    const angle = rand() * Math.PI * 2;
    const r = 22.5 + rand() * 44.0;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    if (
      isNearStream(areaId, x, z) ||
      isNearGreenhouseDoorPath(areaId, x, z) ||
      isNearAreaPortalPath(areaId, x, z) ||
      isNearOuterLandmark(areaId, x, z)
    ) {
      continue;
    }
    shrubs.push({
      x,
      y: getAreaHeight(areaId, x, z) - 0.04,
      z,
      scale: 0.88 + rand() * 0.65,
      rotY: rand() * Math.PI * 2,
      color: palette.shrubColors[shrubs.length % palette.shrubColors.length],
    });
  }

  const flowers: PlacementItem[] = [];
  const flowerClusterCenters = Math.ceil(palette.flowerCount / 4);
  for (let c = 0; c < flowerClusterCenters; c++) {
    const ang = rand() * Math.PI * 2;
    const r = (areaId === 'greenhouse' ? 11.5 : 22.0) + rand() * 24.0;
    const cx = Math.cos(ang) * r;
    const cz = Math.sin(ang) * r;
    const col = palette.flowerColors[c % palette.flowerColors.length];
    for (let k = 0; k < 4 && flowers.length < palette.flowerCount; k++) {
      const x = cx + (rand() - 0.5) * 1.4;
      const z = cz + (rand() - 0.5) * 1.4;
      if (isNearStream(areaId, x, z) || isNearGreenhouseDoorPath(areaId, x, z)) continue;
      flowers.push({
        x,
        y: getAreaHeight(areaId, x, z) - 0.015,
        z,
        scale: 0.85 + rand() * 0.6,
        rotY: rand() * Math.PI * 2,
        color: col,
      });
    }
  }

  const rocks: PlacementItem[] = [];
  for (let i = 0; i < palette.rockCount; i++) {
    const ang = rand() * Math.PI * 2;
    const r = 24.0 + rand() * 54.0;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    if (
      isNearGreenhouseDoorPath(areaId, x, z) ||
      isNearAreaPortalPath(areaId, x, z) ||
      isNearOuterLandmark(areaId, x, z)
    ) {
      continue;
    }
    rocks.push({
      x,
      y: getAreaHeight(areaId, x, z) + 0.04,
      z,
      scale: 0.85 + rand() * 1.25,
      rotY: rand() * Math.PI * 2,
      color: palette.stoneColors[i % palette.stoneColors.length],
    });
  }

  const ferns: PlacementItem[] = [];
  for (let i = 0; i < palette.fernCount; i++) {
    const ang = rand() * Math.PI * 2;
    const r = (areaId === 'greenhouse' ? 12.0 : 21.5) + rand() * 26.0;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    if (isNearStream(areaId, x, z) || isNearGreenhouseDoorPath(areaId, x, z)) continue;
    ferns.push({
      x,
      y: getAreaHeight(areaId, x, z) - 0.02,
      z,
      scale: 0.85 + rand() * 0.72,
      rotY: rand() * Math.PI * 2,
      color: palette.shrubColors[i % palette.shrubColors.length],
    });
  }

  // Winding outer exploration trails leading toward landmarks & seamless portal connections
  const trailStones: PlacementItem[] = [];
  const trailDirs =
    areaId === 'greenhouse'
      ? [Math.PI * 0.5, Math.PI * 0.25, Math.PI * 0.75]
      : [0.65, 2.3, 4.1, 5.4];
  for (const dir of trailDirs) {
    const startR = areaId === 'greenhouse' ? 8.8 : 22.0;
    for (let s = 0; s < 10; s++) {
      const dist = startR + s * 1.75;
      const curve = Math.sin(s * 0.55 + dir) * 0.14;
      const x = Math.cos(dir + curve) * dist;
      const z = Math.sin(dir + curve) * dist;
      if (isNearStream(areaId, x, z)) continue;
      trailStones.push({
        x,
        y: getAreaHeight(areaId, x, z) + 0.015,
        z,
        scale: 0.85 + (s % 2) * 0.2,
        rotY: dir + s * 0.5,
        color: palette.stoneColors[s % palette.stoneColors.length],
      });
    }
  }

  // Mossy fallen logs scattered along woodland clearings for natural depth
  const fallenLogs: PlacementItem[] = [];
  for (let i = 0; i < 8; i++) {
    const ang = rand() * Math.PI * 2;
    const r = (areaId === 'greenhouse' ? 14.5 : 25.5) + rand() * 19.0;
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;
    if (
      isNearStream(areaId, x, z) ||
      isNearGreenhouseDoorPath(areaId, x, z) ||
      isNearAreaPortalPath(areaId, x, z) ||
      isNearOuterLandmark(areaId, x, z)
    ) {
      continue;
    }
    fallenLogs.push({
      x,
      y: getAreaHeight(areaId, x, z) + 0.16,
      z,
      scale: 0.9 + rand() * 0.35,
      rotY: rand() * Math.PI * 2,
      color: palette.trunkA,
    });
  }

  const data = { trees, shrubs, flowers, rocks, ferns, trailStones, fallenLogs };
  outerPlacementCache.set(areaId, data);
  return data;
}

export interface OuterColliderCircle {
  x: number;
  z: number;
  radius: number;
  height: number;
}

const outerColliderCache = new Map<AreaId, OuterColliderCircle[]>();

export function getOuterWorldColliders(areaId: AreaId): OuterColliderCircle[] {
  const cached = outerColliderCache.get(areaId);
  if (cached) return cached;

  const data = getOuterWorldPlacements(areaId);
  const lm = getOuterLandmarkSetup(areaId);
  const colliders: OuterColliderCircle[] = [];

  for (const t of data.trees) {
    if (Math.hypot(t.x, t.z) <= 55.0) {
      colliders.push({ x: t.x, z: t.z, radius: 0.34 * t.scale, height: 3.6 * t.scale });
    }
  }
  for (const r of data.rocks) {
    if (Math.hypot(r.x, r.z) <= 55.0) {
      colliders.push({ x: r.x, z: r.z, radius: 0.56 * r.scale, height: 0.78 * r.scale });
    }
  }
  for (const l of data.fallenLogs) {
    colliders.push({ x: l.x, z: l.z, radius: 0.48 * l.scale, height: 0.42 });
  }

  // DistantStoneRuinArch left & right masonry columns (opening underneath remains walkable)
  const archCos = Math.cos(lm.arch.rotY);
  const archSin = Math.sin(lm.arch.rotY);
  colliders.push(
    {
      x: lm.arch.x - 1.45 * archCos,
      z: lm.arch.z + 1.45 * archSin,
      radius: 0.38,
      height: 2.1,
    },
    {
      x: lm.arch.x + 1.45 * archCos,
      z: lm.arch.z - 1.45 * archSin,
      radius: 0.38,
      height: 2.1,
    },
  );

  // DistantHillPavilion 6 timber corner posts
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const px = Math.cos(ang) * 1.85;
    const pz = Math.sin(ang) * 1.85;
    const pavCos = Math.cos(lm.pavilion.rotY);
    const pavSin = Math.sin(lm.pavilion.rotY);
    colliders.push({
      x: lm.pavilion.x + px * pavCos + pz * pavSin,
      z: lm.pavilion.z - px * pavSin + pz * pavCos,
      radius: 0.17,
      height: 2.35,
    });
  }

  outerColliderCache.set(areaId, colliders);
  return colliders;
}

function DistantStoneRuinArch({
  areaId,
  x,
  z,
  rotY,
  stoneTex,
  mossTex,
  crystalColor,
}: {
  areaId: AreaId;
  x: number;
  z: number;
  rotY: number;
  stoneTex: ReturnType<typeof getProceduralTextureSet>;
  mossTex: ReturnType<typeof getProceduralTextureSet>;
  crystalColor: string;
}) {
  const y = getAreaHeight(areaId, x, z) - 0.08;
  const detailTier = useMemo(() => currentArchitectureDetailTier(), []);
  const ruinFoundation = useMemo(
    () =>
      [-1.45, 1.45].flatMap((px) =>
        buildFoundationStoneLayout({
          halfW: 0.29,
          halfD: 0.29,
          baseY: -0.04,
          tier: detailTier,
        }).map((stone) => ({
          ...stone,
          position: [
            stone.position[0] + px,
            stone.position[1],
            stone.position[2],
          ] as [number, number, number],
        })),
      ),
    [detailTier],
  );
  const ruinMoss = useMemo(
    () =>
      [-1.45, 1.45].flatMap((px) =>
        buildMossSkirtLayout({
          halfW: 0.29,
          halfD: 0.29,
          baseY: 0,
          tier: detailTier,
        }).map((patch) => ({
          ...patch,
          position: [
            patch.position[0] + px,
            patch.position[1],
            patch.position[2],
          ] as [number, number, number],
        })),
      ),
    [detailTier],
  );
  const crystalGeo = useMemo(() => createBrilliantCrystalGeometry(0.14, 0.34), []);
  useEffect(() => () => crystalGeo.dispose(), [crystalGeo]);

  return (
    <ZoneStreamingSection centerX={x} centerZ={z} loadRadius={58}>
      <group position={[x, y, z]} rotation={[0, rotY, 0]}>
        <mesh position={[-1.45, 0.95, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.58, 1.9, 0.58]} />
          <meshStandardMaterial
            color="#9e9b90"
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={N_STONE}
            roughness={0.92}
          />
        </mesh>
        <mesh position={[1.45, 0.95, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.58, 1.9, 0.58]} />
          <meshStandardMaterial
            color="#97958b"
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={N_STONE}
            roughness={0.92}
          />
        </mesh>
        {/* Kapitellplatten auf den Pfeilern + Fundament/Moos */}
        {[-1.45, 1.45].map((px, idx) => (
          <mesh key={`ruin-capital-${idx}`} position={[px, 1.94, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.74, 0.12, 0.74]} />
            <meshStandardMaterial
              color="#a8a49a"
              map={stoneTex.map}
              normalMap={stoneTex.normalMap}
              normalScale={N_STONE}
              roughness={0.9}
            />
          </mesh>
        ))}
        <InstancedBoxes items={ruinFoundation} surface="stone" tint="#a8a296" roughness={0.94} />
        <InstancedBoxes items={ruinMoss} surface="moss" tint="#7d9a66" roughness={0.96} castShadow={false} />
        <mesh position={[0, 2.02, 0]} castShadow receiveShadow>
          <boxGeometry args={[3.8, 0.38, 0.66]} />
          <meshStandardMaterial
            color="#a4a094"
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={N_STONE}
            roughness={0.9}
          />
        </mesh>
        <mesh position={[-0.65, 2.26, 0.06]} receiveShadow>
          <boxGeometry args={[1.4, 0.14, 0.52]} />
          <meshStandardMaterial
            color="#5d894f"
            map={mossTex.map}
            normalMap={mossTex.normalMap}
            roughness={0.95}
          />
        </mesh>
        <mesh position={[0, 2.38, 0]} geometry={crystalGeo}>
          <meshPhysicalMaterial
            color="#eaf6ff"
            emissive={crystalColor}
            emissiveIntensity={0.85}
            roughness={0.14}
            clearcoat={0.9}
          />
        </mesh>
      </group>
    </ZoneStreamingSection>
  );
}

function DistantHillPavilion({
  areaId,
  x,
  z,
  rotY,
  woodTex,
  roofColor,
}: {
  areaId: AreaId;
  x: number;
  z: number;
  rotY: number;
  woodTex: ReturnType<typeof getProceduralTextureSet>;
  roofColor: string;
}) {
  const y = getAreaHeight(areaId, x, z) - 0.05;
  return (
    <ZoneStreamingSection centerX={x} centerZ={z} loadRadius={62}>
      <group position={[x, y, z]} rotation={[0, rotY, 0]}>
        <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[2.35, 2.55, 0.28, 8]} />
          <meshStandardMaterial
            color="#9a8d7a"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={N_WOOD}
            roughness={0.88}
          />
        </mesh>
        {[0, 1, 2, 3, 4, 5].map((i) => {
          const ang = (i / 6) * Math.PI * 2;
          return (
            <mesh
              key={`pav-post-${i}`}
              position={[Math.cos(ang) * 1.85, 1.38, Math.sin(ang) * 1.85]}
              castShadow
            >
              <cylinderGeometry args={[0.09, 0.11, 2.25, 8]} />
              <meshStandardMaterial
                color="#7c5b40"
                map={woodTex.map}
                normalMap={woodTex.normalMap}
                normalScale={N_WOOD}
                roughness={0.86}
              />
            </mesh>
          );
        })}
        {/* Geländer zwischen den Pfosten (eine Seite als Eingang offen) */}
        {[0, 1, 2, 3, 4].map((i) => {
          const midAng = ((i + 0.5) / 6) * Math.PI * 2;
          return (
            <group
              key={`pav-rail-${i}`}
              position={[Math.cos(midAng) * 1.6, 0.28, Math.sin(midAng) * 1.6]}
              rotation={[0, -midAng, 0]}
            >
              <Railing length={1.8} height={0.72} color="#7c5b40" tier={currentArchitectureDetailTier()} />
            </group>
          );
        })}
        <mesh position={[0, 2.95, 0]} castShadow>
          <coneGeometry args={[2.55, 1.25, 8]} />
          <meshStandardMaterial color={roofColor} roughness={0.78} />
        </mesh>
        {/* Laternenkette zur Dachunterseite (hing vorher frei) */}
        <mesh position={[0, 2.52, 0]}>
          <cylinderGeometry args={[0.014, 0.014, 0.42, 6]} />
          <meshStandardMaterial color="#3c3730" roughness={0.45} metalness={0.7} />
        </mesh>
        <mesh position={[0, 2.36, 0]} castShadow>
          <coneGeometry args={[0.2, 0.12, 10]} />
          <meshStandardMaterial color="#4a3b2c" roughness={0.6} metalness={0.4} />
        </mesh>
        <mesh position={[0, 2.22, 0]}>
          <sphereGeometry args={[0.16, 12, 10]} />
          <meshStandardMaterial
            color="#fff2cb"
            emissive="#ffca6d"
            emissiveIntensity={1.1}
            roughness={0.25}
          />
        </mesh>
      </group>
    </ZoneStreamingSection>
  );
}

export function OuterWorldScenery({ areaId }: { areaId: AreaId }) {
  const palette = BIOME_PALETTES[areaId];

  const trunkRef = useRef<THREE.InstancedMesh>(null);
  const crownRef = useRef<THREE.InstancedMesh>(null);
  const shrubRef = useRef<THREE.InstancedMesh>(null);
  const flowerRef = useRef<THREE.InstancedMesh>(null);
  const rockRef = useRef<THREE.InstancedMesh>(null);
  const fernRef = useRef<THREE.InstancedMesh>(null);
  const pathStoneRef = useRef<THREE.InstancedMesh>(null);

  const barkTex = useMemo(() => getProceduralTextureSet('bark', 1, 2), []);
  const foliageTex = useMemo(() => getProceduralTextureSet('foliage', 1, 1), []);
  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  const mossTex = useMemo(() => getProceduralTextureSet('moss', 1, 1), []);
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);

  const trunkGeo = useMemo(() => createSculptedTreeTrunkGeometry(41), []);
  const crownGeo = useMemo(() => createSculptedTreeCrownGeometry(43, 1.05), []);
  const shrubGeo = useMemo(() => createOrganicShrubGeometry(47), []);
  const flowerGeo = useMemo(() => createWildflowerSprayGeometry(), []);
  const rockGeo = useMemo(() => createOrganicBoulderGeometry(53, 0.62), []);
  const fernGeo = useMemo(() => createOrganicFernGeometry(), []);
  const stepGeo = useMemo(() => createOrganicPebbleGeometry(59, 0.34), []);

  useEffect(() => {
    return () => {
      trunkGeo.dispose();
      crownGeo.dispose();
      shrubGeo.dispose();
      flowerGeo.dispose();
      rockGeo.dispose();
      fernGeo.dispose();
      stepGeo.dispose();
    };
  }, [trunkGeo, crownGeo, shrubGeo, flowerGeo, rockGeo, fernGeo, stepGeo]);

  const outerData = useMemo(() => getOuterWorldPlacements(areaId), [areaId]);
  const landmarkSetup = useMemo(() => getOuterLandmarkSetup(areaId), [areaId]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();

    if (trunkRef.current && crownRef.current) {
      outerData.trees.forEach((t, i) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, t.rotY, 0);
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        trunkRef.current!.setMatrixAt(i, dummy.matrix);
        crownRef.current!.setMatrixAt(i, dummy.matrix);

        color.set(t.secondaryColor ?? palette.trunkA);
        trunkRef.current!.setColorAt(i, color);
        color.set(t.color);
        crownRef.current!.setColorAt(i, color);
      });
      trunkRef.current.instanceMatrix.needsUpdate = true;
      crownRef.current.instanceMatrix.needsUpdate = true;
      if (trunkRef.current.instanceColor) trunkRef.current.instanceColor.needsUpdate = true;
      if (crownRef.current.instanceColor) crownRef.current.instanceColor.needsUpdate = true;
      trunkRef.current.computeBoundingSphere();
      crownRef.current.computeBoundingSphere();
    }

    if (shrubRef.current) {
      outerData.shrubs.forEach((s, i) => {
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, s.rotY, 0);
        dummy.scale.setScalar(s.scale);
        dummy.updateMatrix();
        shrubRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(s.color);
        shrubRef.current!.setColorAt(i, color);
      });
      shrubRef.current.instanceMatrix.needsUpdate = true;
      if (shrubRef.current.instanceColor) shrubRef.current.instanceColor.needsUpdate = true;
      shrubRef.current.computeBoundingSphere();
    }

    if (flowerRef.current && outerData.flowers.length > 0) {
      outerData.flowers.forEach((f, i) => {
        dummy.position.set(f.x, f.y, f.z);
        dummy.rotation.set(0, f.rotY, 0);
        dummy.scale.setScalar(f.scale);
        dummy.updateMatrix();
        flowerRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(f.color);
        flowerRef.current!.setColorAt(i, color);
      });
      flowerRef.current.instanceMatrix.needsUpdate = true;
      if (flowerRef.current.instanceColor) flowerRef.current.instanceColor.needsUpdate = true;
      flowerRef.current.computeBoundingSphere();
    }

    if (rockRef.current) {
      outerData.rocks.forEach((r, i) => {
        dummy.position.set(r.x, r.y, r.z);
        dummy.rotation.set(0.06, r.rotY, -0.05);
        dummy.scale.set(r.scale * 1.12, r.scale * 0.78, r.scale);
        dummy.updateMatrix();
        rockRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(r.color);
        rockRef.current!.setColorAt(i, color);
      });
      rockRef.current.instanceMatrix.needsUpdate = true;
      if (rockRef.current.instanceColor) rockRef.current.instanceColor.needsUpdate = true;
      rockRef.current.computeBoundingSphere();
    }

    if (fernRef.current) {
      outerData.ferns.forEach((f, i) => {
        dummy.position.set(f.x, f.y, f.z);
        dummy.rotation.set(0, f.rotY, 0);
        dummy.scale.set(f.scale, f.scale * 0.92, f.scale);
        dummy.updateMatrix();
        fernRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(f.color);
        fernRef.current!.setColorAt(i, color);
      });
      fernRef.current.instanceMatrix.needsUpdate = true;
      if (fernRef.current.instanceColor) fernRef.current.instanceColor.needsUpdate = true;
      fernRef.current.computeBoundingSphere();
    }

    if (pathStoneRef.current && outerData.trailStones.length > 0) {
      outerData.trailStones.forEach((p, i) => {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(0, p.rotY, 0);
        dummy.scale.set(p.scale * 1.15, 0.24, p.scale * 0.92);
        dummy.updateMatrix();
        pathStoneRef.current!.setMatrixAt(i, dummy.matrix);
        color.set(p.color);
        pathStoneRef.current!.setColorAt(i, color);
      });
      pathStoneRef.current.instanceMatrix.needsUpdate = true;
      if (pathStoneRef.current.instanceColor) {
        pathStoneRef.current.instanceColor.needsUpdate = true;
      }
      pathStoneRef.current.computeBoundingSphere();
    }
  }, [outerData, palette.trunkA]);

  return (
    <group>
      {/* Distant Woodland Groves Framing the Open Horizon */}
      <instancedMesh
        ref={trunkRef}
        args={[trunkGeo, undefined, outerData.trees.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          map={barkTex.map}
          normalMap={barkTex.normalMap}
          normalScale={N_BARK}
          roughnessMap={barkTex.roughnessMap}
          roughness={0.92}
        />
      </instancedMesh>
      <instancedMesh
        ref={crownRef}
        args={[crownGeo, undefined, outerData.trees.length]}
        castShadow
        receiveShadow
      >
        <meshPhysicalMaterial
          vertexColors
          map={foliageTex.map}
          normalMap={foliageTex.normalMap}
          normalScale={N_FOLIAGE}
          roughnessMap={foliageTex.roughnessMap}
          roughness={0.82}
          sheen={0.28}
          sheenColor="#cbe8a0"
        />
      </instancedMesh>

      {/* Outer Shrubs, Wildflower Colonies, Ferns & Weathered Rocks */}
      <instancedMesh
        ref={shrubRef}
        args={[shrubGeo, undefined, outerData.shrubs.length]}
        castShadow
        receiveShadow
      >
        <meshPhysicalMaterial
          vertexColors
          map={foliageTex.map}
          normalMap={foliageTex.normalMap}
          normalScale={N_FOLIAGE}
          roughness={0.84}
          sheen={0.22}
        />
      </instancedMesh>

      {outerData.flowers.length > 0 && (
        <instancedMesh
          ref={flowerRef}
          args={[flowerGeo, undefined, outerData.flowers.length]}
        >
          <meshPhysicalMaterial roughness={0.62} sheen={0.26} />
        </instancedMesh>
      )}

      <instancedMesh
        ref={rockRef}
        args={[rockGeo, undefined, outerData.rocks.length]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          map={stoneTex.map}
          normalMap={stoneTex.normalMap}
          normalScale={N_STONE}
          roughnessMap={stoneTex.roughnessMap}
          roughness={0.9}
        />
      </instancedMesh>

      <instancedMesh
        ref={fernRef}
        args={[fernGeo, undefined, outerData.ferns.length]}
        receiveShadow
      >
        <meshPhysicalMaterial
          vertexColors
          normalMap={foliageTex.normalMap}
          normalScale={N_FOLIAGE}
          roughness={0.8}
          side={THREE.DoubleSide}
        />
      </instancedMesh>

      {outerData.trailStones.length > 0 && (
        <instancedMesh
          ref={pathStoneRef}
          args={[stepGeo, undefined, outerData.trailStones.length]}
          receiveShadow
        >
          <meshStandardMaterial
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={N_STONE}
            roughness={0.88}
          />
        </instancedMesh>
      )}

      {/* Mossy Fallen Logs along outer clearings */}
      {outerData.fallenLogs.map((log, idx) => (
        <group
          key={`outer-log-${idx}`}
          position={[log.x, log.y, log.z]}
          rotation={[0, log.rotY, 0]}
          scale={log.scale}
        >
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
            <cylinderGeometry args={[0.19, 0.23, 1.55, 10]} />
            <meshStandardMaterial
              color={log.color}
              map={barkTex.map}
              normalMap={barkTex.normalMap}
              normalScale={N_BARK}
              roughness={0.92}
            />
          </mesh>
          <mesh position={[-0.22, 0.16, 0.04]} scale={[1.25, 0.36, 0.85]}>
            <sphereGeometry args={[0.2, 8, 6]} />
            <meshStandardMaterial color="#58844c" map={mossTex.map} roughness={0.95} />
          </mesh>
        </group>
      ))}

      {/* Walkable Outer Horizon Landmarks */}
      <DistantStoneRuinArch
        areaId={areaId}
        x={landmarkSetup.arch.x}
        z={landmarkSetup.arch.z}
        rotY={landmarkSetup.arch.rotY}
        stoneTex={stoneTex}
        mossTex={mossTex}
        crystalColor={landmarkSetup.arch.crystal}
      />
      <DistantHillPavilion
        areaId={areaId}
        x={landmarkSetup.pavilion.x}
        z={landmarkSetup.pavilion.z}
        rotY={landmarkSetup.pavilion.rotY}
        woodTex={woodTex}
        roofColor={landmarkSetup.pavilion.roof}
      />
    </group>
  );
}
