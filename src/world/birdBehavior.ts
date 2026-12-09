import type { AreaId, DecorationRecord } from '../storage/saveSchema';
import type { BirdVoiceSpecies } from '../audio/gentleSounds';
import { GARDEN_HOUSE_CENTER, GARDEN_HOUSE_HALF_D, GARDEN_HOUSE_HALF_W } from './gardenHouseLayout';
import {
  FIRST_MEADOW_BIRDHOUSES,
  FIRST_MEADOW_FENCES,
  FIRST_MEADOW_TREES,
  MEADOW_HERO_TREE_POS,
} from './props/firstMeadowPropLayout';
import {
  EXPANDED_AREA_BIRDHOUSES,
  EXPANDED_AREA_FENCES,
} from './areas/expandedAreaPropLayout';
import { getAreaHeight } from './terrainMath';

export type BirdSpeciesId = BirdVoiceSpecies;

export interface BirdSpeciesProfile {
  id: BirdSpeciesId;
  bodyColor: string;
  breastColor: string;
  wingColor: string;
  capColor: string;
  tailTilt: number;
  scale: number;
  flightSpeed: number;
  flapSpeed: number;
  glideRatio: number;
  shyRadius: number;
  birdhouseShyRadius: number;
  minPerchTime: number;
  maxPerchTime: number;
  fleeCooldownMin: number;
  fleeCooldownMax: number;
  preferredKinds: ReadonlyArray<BirdPerchKind>;
}

export type BirdPerchKind = 'birdhouse' | 'fence' | 'tree' | 'eave';

export interface BirdPerch {
  id: string;
  kind: BirdPerchKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Optional center of the associated birdhouse for extra startle sensitivity */
  houseX?: number;
  houseZ?: number;
}

export const BIRD_SPECIES: Record<BirdSpeciesId, BirdSpeciesProfile> = {
  robin: {
    id: 'robin',
    bodyColor: '#7b604e',
    breastColor: '#d96e46',
    wingColor: '#634c3c',
    capColor: '#7b604e',
    tailTilt: 0.24,
    scale: 1.0,
    flightSpeed: 3.7,
    flapSpeed: 15.5,
    glideRatio: 0.24,
    shyRadius: 2.35,
    birdhouseShyRadius: 3.1,
    minPerchTime: 7,
    maxPerchTime: 15,
    fleeCooldownMin: 7,
    fleeCooldownMax: 12,
    preferredKinds: ['fence', 'birdhouse', 'eave', 'tree'],
  },
  'blue-tit': {
    id: 'blue-tit',
    bodyColor: '#6d946e',
    breastColor: '#f2da74',
    wingColor: '#4c739c',
    capColor: '#4973a6',
    tailTilt: 0.16,
    scale: 0.9,
    flightSpeed: 4.3,
    flapSpeed: 18.0,
    glideRatio: 0.16,
    shyRadius: 2.85,
    birdhouseShyRadius: 3.45,
    minPerchTime: 5,
    maxPerchTime: 11,
    fleeCooldownMin: 8,
    fleeCooldownMax: 14,
    preferredKinds: ['birdhouse', 'tree', 'fence'],
  },
  goldfinch: {
    id: 'goldfinch',
    bodyColor: '#a68b67',
    breastColor: '#efe7d6',
    wingColor: '#3a342e',
    capColor: '#c94f47',
    tailTilt: 0.14,
    scale: 0.94,
    flightSpeed: 4.15,
    flapSpeed: 16.5,
    glideRatio: 0.34,
    shyRadius: 3.1,
    birdhouseShyRadius: 3.5,
    minPerchTime: 6,
    maxPerchTime: 13,
    fleeCooldownMin: 9,
    fleeCooldownMax: 15,
    preferredKinds: ['tree', 'fence', 'birdhouse'],
  },
  wren: {
    id: 'wren',
    bodyColor: '#8d5b3e',
    breastColor: '#c9a684',
    wingColor: '#70442c',
    capColor: '#8d5b3e',
    tailTilt: 0.62,
    scale: 0.84,
    flightSpeed: 3.55,
    flapSpeed: 19.0,
    glideRatio: 0.12,
    shyRadius: 2.05,
    birdhouseShyRadius: 2.85,
    minPerchTime: 7,
    maxPerchTime: 14,
    fleeCooldownMin: 6,
    fleeCooldownMax: 11,
    preferredKinds: ['fence', 'eave', 'birdhouse'],
  },
  swallow: {
    id: 'swallow',
    bodyColor: '#384b6b',
    breastColor: '#f6efe4',
    wingColor: '#2c3c57',
    capColor: '#384b6b',
    tailTilt: 0.08,
    scale: 1.06,
    flightSpeed: 5.4,
    flapSpeed: 13.5,
    glideRatio: 0.52,
    shyRadius: 3.3,
    birdhouseShyRadius: 3.6,
    minPerchTime: 4,
    maxPerchTime: 9,
    fleeCooldownMin: 8,
    fleeCooldownMax: 13,
    preferredKinds: ['eave', 'tree', 'fence'],
  },
};

export interface GardenBirdSeed {
  id: string;
  species: BirdSpeciesId;
  initialPerchIndex: number;
  homeCenter: [number, number];
  soarHeight: number;
  phase: number;
  shynessJitter: number;
}

export const MEADOW_BIRD_SEEDS: ReadonlyArray<GardenBirdSeed> = [
  {
    id: 'bird-robin-fence',
    species: 'robin',
    initialPerchIndex: 0,
    homeCenter: [-5.8, -1.5],
    soarHeight: 3.4,
    phase: 0.4,
    shynessJitter: 0.92,
  },
  {
    id: 'bird-bluetit-house-w',
    species: 'blue-tit',
    initialPerchIndex: 1,
    homeCenter: [-6.8, -2.5],
    soarHeight: 3.7,
    phase: 1.35,
    shynessJitter: 1.05,
  },
  {
    id: 'bird-goldfinch-pond',
    species: 'goldfinch',
    initialPerchIndex: 2,
    homeCenter: [6.4, -1.2],
    soarHeight: 3.9,
    phase: 2.5,
    shynessJitter: 0.98,
  },
  {
    id: 'bird-wren-cottage',
    species: 'wren',
    initialPerchIndex: 3,
    homeCenter: [-4.2, -5.8],
    soarHeight: 3.2,
    phase: 3.6,
    shynessJitter: 1.12,
  },
  {
    id: 'bird-swallow-sky',
    species: 'swallow',
    initialPerchIndex: 4,
    homeCenter: [0.2, -3.5],
    soarHeight: 4.5,
    phase: 4.8,
    shynessJitter: 0.95,
  },
  {
    id: 'bird-robin-south',
    species: 'robin',
    initialPerchIndex: 5,
    homeCenter: [3.2, 7.6],
    soarHeight: 3.5,
    phase: 5.7,
    shynessJitter: 1.08,
  },
];

export function buildPerchesForArea(
  areaId: AreaId,
  decorations: DecorationRecord[],
): BirdPerch[] {
  if (areaId === 'greenhouse') {
    return [];
  }

  const perches: BirdPerch[] = [];

  // 1. Player-placed birdhouses in any outdoor area
  for (const deco of decorations) {
    if (deco.areaId !== areaId || deco.itemId !== 'painted-birdhouse-post') continue;
    const baseY = getAreaHeight(areaId, deco.position[0], deco.position[2]);
    // Perch on roof ridge peak of placed birdhouse
    perches.push({
      id: `deco-house-peak-${deco.id}`,
      kind: 'birdhouse',
      x: deco.position[0],
      y: baseY + 1.05 + 0.39,
      z: deco.position[2],
      yaw: deco.rotationY,
      houseX: deco.position[0],
      houseZ: deco.position[2],
    });
  }

  if (areaId === 'first-meadow') {
    // Birdhouse roof peaks & front dowels
    for (const house of FIRST_MEADOW_BIRDHOUSES) {
      const baseY = getAreaHeight('first-meadow', house.x, house.z) - 0.02;
      perches.push({
        id: `${house.id}-peak`,
        kind: 'birdhouse',
        x: house.x,
        y: baseY + 1.345 + 0.395,
        z: house.z,
        yaw: house.rotY,
        houseX: house.x,
        houseZ: house.z,
      });
      const cos = Math.cos(house.rotY);
      const sin = Math.sin(house.rotY);
      perches.push({
        id: `${house.id}-dowel`,
        kind: 'birdhouse',
        x: house.x + sin * 0.168,
        y: baseY + 1.345 + 0.088,
        z: house.z + cos * 0.168,
        yaw: house.rotY + 0.2,
        houseX: house.x,
        houseZ: house.z,
      });
    }

    // Garden house roof ridge & porch eave beam
    const houseGround =
      getAreaHeight('first-meadow', GARDEN_HOUSE_CENTER.x, GARDEN_HOUSE_CENTER.z) - 0.04;
    perches.push({
      id: 'cottage-ridge-east',
      kind: 'eave',
      x: GARDEN_HOUSE_CENTER.x + 1.35,
      y: houseGround + 4.3,
      z: GARDEN_HOUSE_CENTER.z,
      yaw: -0.7,
    });
    perches.push({
      id: 'cottage-eave-se',
      kind: 'eave',
      x: GARDEN_HOUSE_CENTER.x + GARDEN_HOUSE_HALF_W - 0.22,
      y: houseGround + 2.88,
      z: GARDEN_HOUSE_CENTER.z + GARDEN_HOUSE_HALF_D - 0.12,
      yaw: 0.45,
    });

    // Split-rail fence top rails
    for (const seg of FIRST_MEADOW_FENCES) {
      const fy = getAreaHeight('first-meadow', seg.x, seg.z) - 0.02;
      const cos = Math.cos(seg.rotY);
      const sin = Math.sin(seg.rotY);
      perches.push({
        id: `${seg.id}-rail`,
        kind: 'fence',
        x: seg.x + cos * 0.25,
        y: fy + 0.56,
        z: seg.z - sin * 0.25,
        yaw: seg.rotY + Math.PI,
      });
    }

    // Hero oak boughs beside the cottage
    const heroTreeY = getAreaHeight(
      'first-meadow',
      MEADOW_HERO_TREE_POS.x,
      MEADOW_HERO_TREE_POS.z,
    );
    perches.push({
      id: 'hero-tree-branch-e',
      kind: 'tree',
      x: MEADOW_HERO_TREE_POS.x + 0.92,
      y: heroTreeY + 3.12,
      z: MEADOW_HERO_TREE_POS.z + 0.55,
      yaw: 0.9,
    });
    perches.push({
      id: 'hero-tree-branch-s',
      kind: 'tree',
      x: MEADOW_HERO_TREE_POS.x - 0.45,
      y: heroTreeY + 2.95,
      z: MEADOW_HERO_TREE_POS.z + 1.15,
      yaw: 2.3,
    });

    // Playable accent trees + select perimeter grove crowns
    for (let i = 0; i < FIRST_MEADOW_TREES.length; i++) {
      const tree = FIRST_MEADOW_TREES[i];
      if (!tree.inPlayableZone && i % 2 !== 0) continue;
      const ty = getAreaHeight('first-meadow', tree.x, tree.z) - 0.06;
      perches.push({
        id: `${tree.id}-crown`,
        kind: 'tree',
        x: tree.x + Math.cos(tree.rotY) * 0.58 * tree.scale,
        y: ty + 3.45 * tree.scale,
        z: tree.z + Math.sin(tree.rotY) * 0.58 * tree.scale,
        yaw: tree.rotY + 1.2,
      });
    }

    return perches;
  }

  if (areaId === 'sunlit-glade') {
    const spots: Array<[number, number, BirdPerchKind, number]> = [
      [-8.6, -5.4, 'tree', 3.55],
      [-12.4, 3.8, 'tree', 3.8],
      [6.2, 10.6, 'tree', 3.7],
      [5.8, -12.4, 'tree', 3.6],
      [14.5 + 1.9, -9.5 + 1.9, 'fence', 2.45],
      [14.5 - 1.9, -9.5 - 1.9, 'fence', 2.45],
      [18.2, 7.4, 'tree', 3.75],
    ];
    spots.forEach(([x, z, kind, hOffset], idx) => {
      const gy = getAreaHeight(areaId, x, z);
      perches.push({
        id: `glade-perch-${idx}`,
        kind,
        x,
        y: gy + hOffset,
        z,
        yaw: (idx * 1.15) % (Math.PI * 2),
      });
    });
    return perches;
  }

  if (areaId === 'whispering-brook') {
    const spots: Array<[number, number, BirdPerchKind, number]> = [
      [0.0, -0.45 - 1.05, 'fence', 1.55],
      [-2.9, -0.45 + 1.05, 'fence', 1.05],
      [-9.5, -7.8, 'tree', 3.75],
      [-12.6, 7.2, 'tree', 3.85],
      [9.4, 7.6, 'tree', 3.65],
      [15.8, -15.4, 'eave', 2.5],
      [-4.8, -13.5, 'tree', 3.85],
    ];
    spots.forEach(([x, z, kind, hOffset], idx) => {
      const gy = getAreaHeight(areaId, x, z);
      perches.push({
        id: `brook-perch-${idx}`,
        kind,
        x,
        y: gy + hOffset,
        z,
        yaw: (idx * 1.25) % (Math.PI * 2),
      });
    });
    return perches;
  }

  // Other outdoor areas (treehouse, memory-forest, evening-field, star-garden, secret-grove)
  const ringSpots: Array<[number, number, BirdPerchKind, number]> = [
    [-5.8, -4.6, 'tree', areaId === 'treehouse' ? 3.9 : 3.2],
    [5.6, -4.2, 'tree', areaId === 'treehouse' ? 4.1 : 3.4],
    [-6.2, 4.4, 'fence', 0.95],
    [6.1, 4.8, 'fence', 0.95],
    [0.0, -7.8, 'eave', 2.8],
    [-12.8, 11.4, 'tree', 3.4],
    [13.4, -10.8, 'tree', 3.6],
  ];
  ringSpots.forEach(([x, z, kind, hOffset], idx) => {
    const gy = getAreaHeight(areaId, x, z);
    perches.push({
      id: `${areaId}-perch-${idx}`,
      kind,
      x,
      y: gy + hOffset,
      z,
      yaw: (idx * 1.37) % (Math.PI * 2),
    });
  });

  // Add expanded-area birdhouses and split-rail fences as perches
  for (const bh of EXPANDED_AREA_BIRDHOUSES) {
    if (bh.areaId !== areaId) continue;
    const baseY = getAreaHeight(areaId, bh.x, bh.z) - 0.02;
    perches.push({
      id: `${bh.id}-peak`,
      kind: 'birdhouse',
      x: bh.x,
      y: baseY + 1.66,
      z: bh.z,
      yaw: bh.rotY,
      houseX: bh.x,
      houseZ: bh.z,
    });
  }
  for (const fence of EXPANDED_AREA_FENCES) {
    if (fence.areaId !== areaId) continue;
    const fy = getAreaHeight(areaId, fence.x, fence.z) - 0.02;
    perches.push({
      id: `${fence.id}-rail`,
      kind: 'fence',
      x: fence.x,
      y: fy + 0.56,
      z: fence.z,
      yaw: fence.rotY,
    });
  }

  return perches;
}

export function pickNextPerchIndex(
  currentIndex: number,
  perches: ReadonlyArray<BirdPerch>,
  species: BirdSpeciesProfile,
  occupiedByOthers: Set<number>,
  playerX: number,
  playerZ: number,
  seedFloat: number,
): number {
  if (perches.length === 0) return -1;

  const candidates: number[] = [];
  for (let i = 0; i < perches.length; i++) {
    if (i === currentIndex || occupiedByOthers.has(i)) continue;
    const p = perches[i];
    const distPlayer = Math.hypot(p.x - playerX, p.z - playerZ);
    if (distPlayer < species.shyRadius + 1.1) continue;
    candidates.push(i);
  }

  if (candidates.length === 0) {
    for (let i = 0; i < perches.length; i++) {
      if (i !== currentIndex) candidates.push(i);
    }
  }
  if (candidates.length === 0) return currentIndex;

  // Prefer species-favored perch types (e.g., robin/wren on fences, blue-tit on birdhouses)
  const preferred = candidates.filter((idx) =>
    species.preferredKinds.includes(perches[idx].kind),
  );
  const pool = preferred.length > 0 ? preferred : candidates;
  const pick = Math.floor((seedFloat % 1) * pool.length);
  return pool[Math.max(0, Math.min(pool.length - 1, pick))];
}
