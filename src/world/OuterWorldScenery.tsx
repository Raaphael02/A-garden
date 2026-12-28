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
  sharedBarkMaterial,
  sharedCanopyMaterial,
  sharedLeafBladeMaterial,
  sharedLeafSprayDepthMaterial,
  sharedLeafSprayMaterial,
  sharedPetalMaterial,
} from './vegetationMaterials';
import {
  createBrilliantCrystalGeometry,
  createCrownLeafSprayShellGeometry,
  createMossCushionGeometry,
  createOrganicFernGeometry,
  createOrganicShrubGeometry,
  createSculptedTreeCrownGeometry,
  createSculptedTreeTrunkGeometry,
  createWildflowerSprayGeometry,
  resolveCrownLobeLayout,
  vegetationPlacementVariation,
  type TreeSpeciesKind,
} from './organicGeometries';
import {
  createCarvedGuardianOwlGeometry,
  createCarvedUrnGeometry,
  createTurnedFinialGeometry,
} from './props/detailGeometries';
import {
  ColumnFluting,
  InstancedBoxes,
  VoussoirArch,
  buildFoundationStoneLayout,
  buildMossSkirtLayout,
  currentArchitectureDetailTier,
  detailHash01,
} from './architectureDetail';
import { FallenLogsLayer, PavilionProp } from './props/QualityProps';
import { CrystalMaterial, PropMaterial } from './props/PropMaterials';
import { isLowEndTier } from './buildingMaterials';
import { rockKindForArea } from './rockGeometries';
import { groundHash2 } from './groundScatter';
import { RockInstances } from './props/RockInstances';
import { StaticBatch } from './StaticBatch';
import { SECTOR_COUNT, splitBySector } from './sectorBuckets';
import {
  getMonumentColliders,
  getMonumentScale,
  getMonumentVariant,
  getPavilionScale,
  MONUMENT_STYLES,
} from './monumentRuins';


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
    canopyColors: ['#6ba255', '#7cb35f', '#89be68', '#f3c7d4'],
    shrubColors: ['#639753', '#73a65f', '#82b368'],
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
    trunkA: '#6b5340',
    trunkB: '#7d624d',
    canopyColors: ['#5b8e52', '#6a9d5c', '#77aa66', '#86b56f'],
    shrubColors: ['#57874f', '#66985a', '#73a265'],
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
    canopyColors: ['#7aa058', '#95ae60', '#a6b567', '#9f87c4'],
    shrubColors: ['#74975d', '#86a267', '#9184a6'],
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
    trunkA: '#626778',
    trunkB: '#7e8396',
    canopyColors: ['#547c7f', '#628e91', '#739aa6', '#888cb5'],
    shrubColors: ['#53787a', '#618a8d', '#73859d'],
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
      color: palette.canopyColors[Math.floor(groundHash2(x, z, 0x11b7) * palette.canopyColors.length)],
      secondaryColor: groundHash2(x, z, 0x23c9) < 0.34 ? palette.trunkB : palette.trunkA,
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
      color: palette.shrubColors[Math.floor(groundHash2(x, z, 0x35d1) * palette.shrubColors.length)],
    });
  }

  const flowers: PlacementItem[] = [];
  const flowerClusterCenters = Math.ceil(palette.flowerCount / 4);
  for (let c = 0; c < flowerClusterCenters; c++) {
    const ang = rand() * Math.PI * 2;
    const r = (areaId === 'greenhouse' ? 11.5 : 22.0) + rand() * 24.0;
    const cx = Math.cos(ang) * r;
    const cz = Math.sin(ang) * r;
    const col = palette.flowerColors[Math.floor(groundHash2(cx, cz, 0x47e3) * palette.flowerColors.length)];
    const clusterSize = 2 + Math.floor(rand() * 5);
    for (let k = 0; k < clusterSize && flowers.length < palette.flowerCount; k++) {
      const x = cx + (rand() + rand() - 1) * 0.85;
      const z = cz + (rand() + rand() - 1) * 0.85;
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
      color: palette.stoneColors[Math.floor(groundHash2(x, z, 0x59f5) * palette.stoneColors.length)],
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
      color: palette.shrubColors[Math.floor(groundHash2(x, z, 0x6b07) * palette.shrubColors.length)],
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
    let dist = startR;
    for (let s = 0; s < 10; s++) {
      dist += 1.25 + rand() * 1.05;
      const curve = Math.sin(s * 0.55 + dir) * 0.14 + (rand() - 0.5) * 0.05;
      const lateral = (rand() - 0.5) * 0.55;
      const x = Math.cos(dir + curve) * dist - Math.sin(dir) * lateral;
      const z = Math.sin(dir + curve) * dist + Math.cos(dir) * lateral;
      if (isNearStream(areaId, x, z)) continue;
      trailStones.push({
        x,
        y: getAreaHeight(areaId, x, z) + 0.015,
        z,
        scale: 0.78 + rand() * 0.42,
        rotY: dir + rand() * Math.PI,
        color:
          palette.stoneColors[
            Math.floor(groundHash2(x, z, 0x7d19) * palette.stoneColors.length)
          ],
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
      colliders.push({ x: r.x, z: r.z, radius: 0.74 * r.scale, height: 0.85 * r.scale });
    }
  }
  for (const l of data.fallenLogs) {
    colliders.push({ x: l.x, z: l.z, radius: 0.48 * l.scale, height: 0.42 });
  }

  // Fern-Monument: Collider je Bauform aus monumentRuins (dieselbe
  // Spezifikation wie das Rendering inkl. Landmarken-Skala,
  // Öffnungen bleiben begehbar).
  colliders.push(
    ...getMonumentColliders(
      getMonumentVariant(areaId, lm.arch.x, lm.arch.z),
      lm.arch.x,
      lm.arch.z,
      lm.arch.rotY,
      getMonumentScale(areaId),
    ),
  );

  // DistantHillPavilion 6 timber corner posts (Skala je Welt)
  const pavilionScale = getPavilionScale(areaId);
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * Math.PI * 2;
    const px = Math.cos(ang) * 1.85 * pavilionScale;
    const pz = Math.sin(ang) * 1.85 * pavilionScale;
    const pavCos = Math.cos(lm.pavilion.rotY);
    const pavSin = Math.sin(lm.pavilion.rotY);
    colliders.push({
      x: lm.pavilion.x + px * pavCos + pz * pavSin,
      z: lm.pavilion.z - px * pavSin + pz * pavCos,
      radius: 0.17 * pavilionScale,
      height: 2.35 * pavilionScale,
    });
  }

  outerColliderCache.set(areaId, colliders);
  return colliders;
}

/**
 * Fern-Monument je Welt (Punkt 11): kuratierte Bauform, Landmarken-
 * Skala und eigenes Material je Form (monumentRuins), Collider aus
 * derselben Spezifikation. Vorher: Hash-Verteilung mit 3× Steinkreis,
 * nur 2–3,6 m hoch bei 25–36 m Entfernung und identisches Grau —
 * aus der Spielzone wirkte alles gleich.
 */
function DistantMonument({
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
  const variant = getMonumentVariant(areaId, x, z);
  const style = MONUMENT_STYLES[variant];
  const monumentScale = getMonumentScale(areaId);
  const crystalGeo = useMemo(() => createBrilliantCrystalGeometry(0.14, 0.34), []);
  const bollardCapGeo = useMemo(() => createTurnedFinialGeometry(0.115, 0.19, 14), []);
  const mossCushionGeo = useMemo(() => createMossCushionGeometry(47), []);
  const carvedUrnGeo = useMemo(() => createCarvedUrnGeometry(0.24, 0.62), []);
  const guardianOwlGeo = useMemo(
    () => (variant === 'guardian-statue' ? createCarvedGuardianOwlGeometry() : null),
    [variant],
  );
  useEffect(() => {
    return () => {
      crystalGeo.dispose();
      bollardCapGeo.dispose();
      mossCushionGeo.dispose();
      carvedUrnGeo.dispose();
      guardianOwlGeo?.dispose();
    };
  }, [crystalGeo, bollardCapGeo, mossCushionGeo, carvedUrnGeo, guardianOwlGeo]);

  // Alle Steinfarben der Bauform in ihr Materialprofil blenden
  // (Sandstein/Granit/Kalkstein/Marmor/Rotstein statt Einheitsgrau).
  const stoneTintColor = useMemo(() => new THREE.Color(style.stoneTint), [style]);
  // Paket D (Texturen): echte Steinart je Bauform (Sandstein/
  // Granit/Kalkstein/Marmor/Verwitterungsstein) mit maßstäblicher
  // Kachelung inkl. Monument-Skala statt Einheits-Stein-Textur 1×1
  // auf 3–7 m hohen Bauteilen (matschig/gestreckt).
  void stoneTex;
  void mossTex;
  const stoneMat = (color: string) => (
    <PropMaterial
      surface={style.surface}
      color={`#${new THREE.Color(color).lerp(stoneTintColor, 0.55).getHexString()}`}
      roughness={style.roughness}
      weathering={style.weathering}
      sizeM={[1.7 * monumentScale, 1.7 * monumentScale]}
    />
  );
  const mossMat = (
    <PropMaterial surface="moss" color={style.mossTint} sizeM={[0.9, 0.9]} weathering={style.weathering} />
  );
  const crystal = (pos: [number, number, number], s = 1) => (
    <mesh position={pos} geometry={crystalGeo} scale={s}>
      {/* Emissive im Kristall-Budget (vorher 0,85 = Überstrahlen) */}
      <CrystalMaterial color={crystalColor} glow={0.45} />
    </mesh>
  );
  // Fundamentsteine + Moossaum um den Sockel (instanziert, tier-abhängig)
  const plinthDetail = useMemo(() => {
    const half = variant === 'ruin-arch' ? 1.75 : 1.35;
    return {
      foundation: buildFoundationStoneLayout({
        halfW: half,
        halfD: half,
        baseY: -0.04,
        tier: detailTier,
      }),
      moss: buildMossSkirtLayout({
        halfW: half,
        halfD: half,
        baseY: 0,
        tier: detailTier,
      }),
    };
  }, [variant, detailTier]);

  return (
    <ZoneStreamingSection centerX={x} centerZ={z} loadRadius={58}>
      <StaticBatch batchKey={areaId} cacheId="outer-monument" position={[x, y, z]} rotation={[0, rotY, 0]} scale={monumentScale}>
        <InstancedBoxes items={plinthDetail.foundation} surface="stone" tint={style.stoneTint} roughness={0.94} />
        <InstancedBoxes items={plinthDetail.moss} surface="moss" tint={style.mossTint} roughness={0.96} castShadow={false} />

        {variant === 'obelisk' && (
          <group>
            {/* Dreistufiger quadratischer Sockel + Postament */}
            {[2.6, 2.1, 1.6].map((w, i) => (
              <mesh key={i} position={[0, 0.08 + i * 0.16, 0]} castShadow receiveShadow>
                <boxGeometry args={[w, 0.16, w]} />
                {stoneMat(i % 2 === 0 ? '#9e9b90' : '#a8a49a')}
              </mesh>
            ))}
            <mesh position={[0, 0.72, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.95, 0.52, 0.95]} />
              {stoneMat('#97958b')}
            </mesh>
            {/* Verjüngter Vierkant-Schaft mit Bronze-Bändern und Glyphen */}
            <mesh position={[0, 1.98, 0]} rotation={[0, Math.PI / 4, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.3, 0.44, 2.0, 4]} />
              {stoneMat('#a49f92')}
            </mesh>
            {[1.35, 1.95, 2.55].map((by, i) => (
              <mesh key={i} position={[0, by, 0]} castShadow>
                <boxGeometry args={[0.6 - i * 0.07, 0.055, 0.6 - i * 0.07]} />
                <PropMaterial surface="bronze" color="#8a6f3f" sizeM={[0.6, 0.2]} />
              </mesh>
            ))}
            {[1.15, 1.6, 2.05, 2.5].map((gy, i) => (
              <mesh key={i} position={[0, gy, 0.315 - i * 0.028]}>
                <boxGeometry args={[0.16, 0.2, 0.015]} />
                <PropMaterial surface="slate" color="#5d594f" sizeM={[0.2, 0.25]} weathering={0.6} />
              </mesh>
            ))}
            {/* Vergoldetes Pyramidion + Kristallspitze */}
            <mesh position={[0, 3.19, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
              <coneGeometry args={[0.3, 0.42, 4]} />
              <PropMaterial surface="gold" color="#c9a24f" sizeM={[0.5, 0.4]} />
            </mesh>
            {crystal([0, 3.52, 0], 0.8)}
            {/* Eckpoller mit gemeißelten Steinköpfen */}
            {[-1.08, 1.08].map((px) =>
              [-1.08, 1.08].map((pz) => (
                <group key={`${px}-${pz}`} position={[px, 0, pz]}>
                  <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
                    <cylinderGeometry args={[0.1, 0.13, 0.56, 12]} />
                    {stoneMat('#8f8c82')}
                  </mesh>
                  <mesh geometry={bollardCapGeo} position={[0, 0.55, 0]} castShadow>
                    {stoneMat('#a8a49a')}
                  </mesh>
                </group>
              )),
            )}
          </group>
        )}

        {variant === 'stone-circle' && (
          <group>
            {/* Altarplatte mit Kristall in der begehbaren Mitte */}
            <mesh position={[0, 0.12, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.95, 0.24, 0.62]} />
              {stoneMat('#8f8c82')}
            </mesh>
            <mesh position={[0, 0.27, 0]} receiveShadow>
              <boxGeometry args={[0.8, 0.06, 0.5]} />
              {mossMat}
            </mesh>
            {crystal([0, 0.48, 0], 1.1)}
            {/* 8 Ringsteine unterschiedlicher Höhe/Neigung, Eingang bei +Z */}
            {[1.85, 1.85, 1.35, 1.6, 1.25, 1.85, 1.85, 1.45].map((h, i) => {
              const idx = i + 1;
              const a = (idx / 9) * Math.PI * 2 + Math.PI / 2;
              const px = Math.cos(a) * 1.55;
              const pz = Math.sin(a) * 1.55;
              const tilt = (detailHash01(900 + idx * 31) - 0.5) * 0.09;
              return (
                <group key={idx} position={[px, 0, pz]} rotation={[0, Math.PI / 2 - a, tilt]}>
                  <mesh position={[0, h / 2 - 0.05, 0]} castShadow receiveShadow>
                    <boxGeometry args={[0.56, h, 0.34]} />
                    {stoneMat(idx % 2 === 0 ? '#8a8d84' : '#979a8e')}
                  </mesh>
                  <mesh
                    geometry={mossCushionGeo}
                    position={[0.04, h * 0.55, 0.16]}
                    rotation={[Math.PI / 2, 0.3, 0]}
                    scale={[0.72, 0.55, 0.52]}
                  >
                    {mossMat}
                  </mesh>
                </group>
              );
            })}
            {/* Zwei Decksteine (Trilithen) über Steinpaaren */}
            {[1.5, 6.5].map((mid) => {
              const a = (mid / 9) * Math.PI * 2 + Math.PI / 2;
              return (
                <mesh
                  key={mid}
                  position={[Math.cos(a) * 1.55, 1.92, Math.sin(a) * 1.55]}
                  rotation={[0, Math.PI / 2 - a, 0.02]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[1.35, 0.24, 0.42]} />
                  {stoneMat('#a09d92')}
                </mesh>
              );
            })}
          </group>
        )}

        {variant === 'guardian-statue' && (
          <group>
            {/* Runde Stufen + quadratischer Sockel */}
            <mesh position={[0, 0.09, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[1.28, 1.38, 0.18, 18]} />
              {stoneMat('#9e9b90')}
            </mesh>
            <mesh position={[0, 0.26, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[1.02, 1.1, 0.16, 18]} />
              {stoneMat('#a8a49a')}
            </mesh>
            <mesh position={[0, 0.68, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.92, 0.68, 0.92]} />
              {stoneMat('#97958b')}
            </mesh>
            <mesh position={[0, 1.05, 0]} castShadow>
              <boxGeometry args={[1.04, 0.08, 1.04]} />
              {stoneMat('#a8a49a')}
            </mesh>
            {/* Gemeißelte Wächter-Eule mit Gefiederschuppen, Brauenbögen & Schwingen */}
            {guardianOwlGeo && (
              <mesh geometry={guardianOwlGeo} castShadow receiveShadow>
                {stoneMat('#8f968b')}
              </mesh>
            )}
            {[-1, 1].map((sd) => (
              <group key={sd}>
                <mesh position={[sd * 0.13, 2.19, 0.275]}>
                  <sphereGeometry args={[0.052, 10, 8]} />
                  <PropMaterial
                    surface="crystal"
                    color="#fff2cb"
                    emissive={crystalColor}
                    emissiveIntensity={0.5}
                    glowKind="crystal"
                  />
                </mesh>
                <mesh position={[sd * 0.16, 1.12, 0.22]} castShadow>
                  <cylinderGeometry args={[0.05, 0.06, 0.1, 8]} />
                  <PropMaterial surface="bronze" color="#8a6f3f" sizeM={[0.5, 0.3]} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, 2.09, 0.31]} rotation={[Math.PI / 2.4, 0, 0]} castShadow>
              <coneGeometry args={[0.068, 0.15, 8]} />
              <PropMaterial surface="bronze" color="#8a6f3f" sizeM={[0.5, 0.3]} />
            </mesh>
            {crystal([0, 1.28, 0.42], 0.7)}
            {/* Gerippte Seitenurnen mit Moospolster */}
            {[-1.18, 1.18].map((px) => (
              <group key={px} position={[px, 0, 0.38]}>
                <mesh geometry={carvedUrnGeo} castShadow receiveShadow>
                  {stoneMat('#959287')}
                </mesh>
                <mesh geometry={mossCushionGeo} position={[0, 0.56, 0]} scale={[0.56, 1.1, 0.56]}>
                  {mossMat}
                </mesh>
              </group>
            ))}
          </group>
        )}

        {variant === 'fountain-columns' && (
          <group>
            {/* Becken mit Randwulst und Wasserspiegel */}
            <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[1.14, 1.22, 0.72, 20]} />
              {stoneMat('#97958b')}
            </mesh>
            <mesh position={[0, 0.74, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <torusGeometry args={[1.08, 0.09, 10, 28]} />
              {stoneMat('#a8a49a')}
            </mesh>
            <mesh position={[0, 0.68, 0]} rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[1.0, 24]} />
              <meshPhysicalMaterial
                color="#7fc4c9"
                emissive={crystalColor}
                emissiveIntensity={0.18}
                roughness={0.12}
                clearcoat={0.9}
                transparent
                opacity={0.88}
              />
            </mesh>
            {/* Mittelsäule, obere Schale, Kristall und Wasserfäden */}
            <mesh position={[0, 1.05, 0]} castShadow>
              <cylinderGeometry args={[0.15, 0.22, 0.85, 12]} />
              {stoneMat('#8f8c82')}
            </mesh>
            <mesh position={[0, 1.55, 0]} castShadow>
              <cylinderGeometry args={[0.5, 0.28, 0.2, 16]} />
              {stoneMat('#a09d92')}
            </mesh>
            {crystal([0, 1.85, 0], 1)}
            {[0, 1, 2, 3].map((i) => (
              <group key={i} rotation={[0, (i / 4) * Math.PI * 2 + Math.PI / 4, 0]}>
                <mesh position={[0.68, 1.18, 0]} rotation={[0, 0, 0.42]}>
                  <cylinderGeometry args={[0.016, 0.022, 0.85, 6]} />
                  <meshPhysicalMaterial
                    color="#a8dde2"
                    roughness={0.1}
                    transparent
                    opacity={0.65}
                  />
                </mesh>
              </group>
            ))}
            {/* Vier Ecksäulen (eine gebrochen) + Gebälk auf zwei Seiten */}
            {[-1.42, 1.42].map((px) =>
              [-1.42, 1.42].map((pz) => {
                const broken = px > 0 && pz > 0;
                const shaftH = broken ? 0.82 : 1.68;
                return (
                  <group key={`${px}-${pz}`} position={[px, 0, pz]}>
                    <mesh position={[0, 0.09, 0]} castShadow receiveShadow>
                      <boxGeometry args={[0.42, 0.18, 0.42]} />
                      {stoneMat('#8f8c82')}
                    </mesh>
                    <mesh position={[0, 0.18 + shaftH / 2, 0]} castShadow receiveShadow>
                      <cylinderGeometry args={[0.14, 0.17, shaftH, 12]} />
                      {stoneMat('#a09d92')}
                    </mesh>
                    <group position={[0, 0.18 + shaftH / 2, 0]}>
                      <ColumnFluting radius={0.16} height={shaftH - 0.06} tier={detailTier} />
                    </group>
                    {!broken && (
                      <mesh position={[0, 1.93, 0]} castShadow>
                        <boxGeometry args={[0.44, 0.14, 0.44]} />
                        {stoneMat('#a8a49a')}
                      </mesh>
                    )}
                  </group>
                );
              }),
            )}
            <mesh position={[0, 2.08, -1.42]} castShadow receiveShadow>
              <boxGeometry args={[3.28, 0.18, 0.4]} />
              {stoneMat('#97958b')}
            </mesh>
            <mesh position={[-1.42, 2.08, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.4, 0.18, 3.28]} />
              {stoneMat('#8f8c82')}
            </mesh>
            <mesh position={[-0.5, 2.2, -1.42]} receiveShadow>
              <boxGeometry args={[1.5, 0.07, 0.34]} />
              {mossMat}
            </mesh>
          </group>
        )}

        {variant === 'ruin-arch' && (
          <group>
            {/* Pfeiler aus Quaderlagen, Kapitelle, Keilsteinbogen */}
            {[-1.45, 1.45].map((px, side) => (
              <group key={side} position={[px, 0, 0]}>
                {[0.32, 0.95, 1.58].map((cy, i) => (
                  <mesh
                    key={i}
                    position={[i % 2 === 0 ? 0.015 : -0.015, cy, 0]}
                    rotation={[0, (i - 1) * 0.02, side === 0 ? 0.01 : -0.02]}
                    castShadow
                    receiveShadow
                  >
                    <boxGeometry args={[0.58, 0.62, 0.58]} />
                    {stoneMat(i % 2 === 0 ? '#9e9b90' : '#8f8c82')}
                  </mesh>
                ))}
                <mesh position={[0, 1.95, 0]} castShadow receiveShadow>
                  <boxGeometry args={[0.76, 0.14, 0.76]} />
                  {stoneMat('#a8a49a')}
                </mesh>
                <mesh
                  geometry={mossCushionGeo}
                  position={[0.16, 0.55, 0.28]}
                  rotation={[Math.PI / 2, -0.4, 0]}
                  scale={[0.7, 0.55, 0.55]}
                >
                  {mossMat}
                </mesh>
              </group>
            ))}
            <group position={[0, 2.02, 0]}>
              <VoussoirArch radius={1.45} depth={0.52} color="#9a958a" tier={detailTier} />
            </group>
            {crystal([0, 3.62, 0], 1)}
            {/* Gefallener Bogenstein neben dem Eingang */}
            <mesh position={[0.85, 0.14, 0.85]} rotation={[0.3, 0.7, 0.15]} castShadow receiveShadow>
              <boxGeometry args={[0.5, 0.28, 0.44]} />
              {stoneMat('#8a877d')}
            </mesh>
          </group>
        )}
      </StaticBatch>
    </ZoneStreamingSection>
  );
}

function DistantHillPavilion({
  areaId,
  x,
  z,
  rotY,
  roofColor,
}: {
  areaId: AreaId;
  x: number;
  z: number;
  rotY: number;
  roofColor: string;
}) {
  const y = getAreaHeight(areaId, x, z) - 0.05;
  return (
    <ZoneStreamingSection centerX={x} centerZ={z} loadRadius={62}>
      {/* Skala je Welt (Punkt 11): kein identischer Pavillon überall;
          Pfosten-Collider nutzen dieselbe Skala. */}
      <StaticBatch batchKey={areaId} cacheId="outer-pavilion" position={[x, y, z]} rotation={[0, rotY, 0]} scale={getPavilionScale(areaId)}>
        {/* Paket D: Plankendeck, gedrechselte Pfosten, Ringbalken,
            Schindeldach und Schmiedelaterne statt Achteck-Scheibe,
            glatter Zylinderpfosten und flachem Kegel */}
        <PavilionProp roofColor={roofColor} />
      </StaticBatch>
    </ZoneStreamingSection>
  );
}

export function OuterWorldScenery({ areaId }: { areaId: AreaId }) {
  const palette = BIOME_PALETTES[areaId];

  const trunkRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const crownRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const sprayRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const shrubRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const flowerRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const fernRefs = useRef<Array<THREE.InstancedMesh | null>>([]);

  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  const mossTex = useMemo(() => getProceduralTextureSet('moss', 1, 1), []);

  // Horizont-Vegetation in Varianten-Buckets: vorher teilten sich
  // 72-96 Bäume je Welt EIN Stamm-/Kronenmodell (Silhouetten-
  // Wiederholung am Horizont), ebenso Büsche/Farne/Blumen. Jetzt
  // 3 Baumarten (Laub/Eiche/Nadel bzw. Birke in der Lichtung),
  // 2 Busch-, Farn- und Blumenvarianten – weiterhin instanziert,
  // also nur wenige Draw-Calls mehr, dafür Fern-LOD (detail 1)
  // bei den Kronen statt Nahdetail auf 30-85 m Distanz.
  // Low-End-Fern-LOD: Der Horizontwald (27–85 m, im Nebel) war
  // mit ~375k Dreiecken aller Instanzen der größte Einzelposten
  // der 1,25 Mio. im A05s-Export. Im Low-Tier gröbere Geometrie
  // bei gleicher Instanzenzahl/Silhouette (Stamm/Krone detail 0,
  // weniger Blätter/Sprays, Busch detail 0, Blumen detail 0,
  // Felsen detail 1); High/Medium unverändert.
  const lowTier = useMemo(() => isLowEndTier(), []);
  const treeGeos = useMemo(() => {
    const species: TreeSpeciesKind[] =
      areaId === 'sunlit-glade'
        ? ['birch', 'generic', 'oak']
        : areaId === 'secret-grove' || areaId === 'greenhouse'
          ? ['blossom', 'generic', 'willow']
          : ['generic', 'oak', 'conifer'];
    return species.map((kind, idx) => {
      const crownSeed = 43 + idx * 11.3;
      return {
        species: kind,
        trunk: createSculptedTreeTrunkGeometry(41 + idx * 13.7, {
          species: kind,
          detail: lowTier ? -1 : 1,
        }),
        // Fern-LOD-Krone (detail 1) + Blattspray-Schale auf demselben
        // Lobe-Layout (gleicher Seed): Silhouetten-Detail am Horizont,
        // ohne Nahdetail-Krone (detail 2 / leafCount 140) auf 30-85 m.
        crown: createSculptedTreeCrownGeometry(
          crownSeed,
          1.05,
          lowTier ? 0 : 1,
          {
            species: kind,
            leafCount: lowTier ? 7 : 30,
          },
        ),
        // Perf-Pass 5 Low: keine Spray-Schale am Horizont (12
        // InstancedMeshes = 3 Arten × 4 Sektoren für 32 Dreiecke
        // je Baum im Nebel); die Krone trägt die Silhouette.
        spray: lowTier
          ? null
          : createCrownLeafSprayShellGeometry(
              resolveCrownLobeLayout(crownSeed, kind, 1.05),
              crownSeed,
              44,
              kind === 'birch' ? 0.56 : 0.64,
            ),
      };
    });
  }, [areaId, lowTier]);
  // Perf-Pass 5 Low: eine Formvariante statt zwei bei Busch/
  // Blume/Farn am Horizont (je Variante × 4 Sektoren ein Call;
  // spart 12 InstancedMeshes, Silhouetten-Vielfalt sinkt im
  // Nebel, Instanzen/Farben bleiben). High unverändert.
  const shrubGeos = useMemo(
    () =>
      lowTier
        ? [createOrganicShrubGeometry(47, 0, { leafCount: 5 })]
        : [
            createOrganicShrubGeometry(47, 2, { leafCount: 26 }),
            createOrganicShrubGeometry(59.4, 2, { leafCount: 26 }),
          ],
    [lowTier],
  );
  const flowerGeos = useMemo(
    () =>
      lowTier
        ? [createWildflowerSprayGeometry(1, 0)]
        : [
            createWildflowerSprayGeometry(1, 1),
            createWildflowerSprayGeometry(8.6, 1),
          ],
    [lowTier],
  );
  const fernGeos = useMemo(
    () =>
      lowTier
        ? [createOrganicFernGeometry(4, 2.2)]
        : [
            createOrganicFernGeometry(6, 2.2),
            createOrganicFernGeometry(8, 7.9),
          ],
    [lowTier],
  );

  useEffect(() => {
    return () => {
      treeGeos.forEach(({ trunk, crown, spray }) => {
        trunk.dispose();
        crown.dispose();
        spray?.dispose();
      });
      shrubGeos.forEach((geo) => geo.dispose());
      flowerGeos.forEach((geo) => geo.dispose());
      fernGeos.forEach((geo) => geo.dispose());
    };
  }, [treeGeos, shrubGeos, flowerGeos, fernGeos]);

  const outerData = useMemo(() => getOuterWorldPlacements(areaId), [areaId]);
  const landmarkSetup = useMemo(() => getOuterLandmarkSetup(areaId), [areaId]);

  // Platzierungen deterministisch auf Varianten verteilen
  const buckets = useMemo(() => {
    const split = <T,>(items: T[], count: number, seedBase: number) => {
      const out: T[][] = Array.from({ length: count }, () => []);
      items.forEach((item, idx) => {
        const variation = vegetationPlacementVariation(
          idx * 2.9 + seedBase,
          count,
        );
        out[variation.variant].push(item);
      });
      return out;
    };
    return {
      trees: split(outerData.trees, treeGeos.length, 41),
      shrubs: split(outerData.shrubs, shrubGeos.length, 47),
      flowers: split(outerData.flowers, flowerGeos.length, 53),
      ferns: split(outerData.ferns, fernGeos.length, 59),
    };
  }, [outerData, treeGeos, shrubGeos, flowerGeos, fernGeos]);

  // Quadranten-Split (sectorBuckets.ts): Der Horizontwald ist ein
  // Ring um den Ursprung; ohne Split zeichnet Frustum-Culling nie
  // etwas weg — im Schatten-Pass landeten alle 84 Bäume in der
  // ±15-m-Karte um die Spielfigur. Je Quadrant greift Culling im
  // Haupt-Pass, und das Low-Schattenbudget erkennt Fern-Quadranten.
  const sectors = useMemo(
    () => ({
      trees: buckets.trees.map((bucket) => splitBySector(bucket)),
      shrubs: buckets.shrubs.map((bucket) => splitBySector(bucket)),
      flowers: buckets.flowers.map((bucket) => splitBySector(bucket)),
      ferns: buckets.ferns.map((bucket) => splitBySector(bucket)),
    }),
    [buckets],
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const finish = (mesh: THREE.InstancedMesh | null, drawnCount?: number) => {
      if (mesh && drawnCount !== undefined) mesh.count = drawnCount;
      if (!mesh) return;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    };

    sectors.trees.forEach((sectorList, bucketIdx) => {
      sectorList.forEach((trees, sectorIdx) => {
      const refIdx = bucketIdx * SECTOR_COUNT + sectorIdx;
      const trunkMesh = trunkRefs.current[refIdx];
      const crownMesh = crownRefs.current[refIdx];
      const sprayMesh = sprayRefs.current[refIdx];
      if (!trunkMesh || !crownMesh) return;
      trees.forEach((t, i) => {
        const variation = vegetationPlacementVariation(
          t.x * 1.7 + t.z * 2.3,
          1,
        );
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(variation.tiltX, t.rotY, variation.tiltZ);
        dummy.scale.set(
          t.scale * variation.scaleX,
          t.scale * variation.scaleY,
          t.scale * variation.scaleZ,
        );
        dummy.updateMatrix();
        trunkMesh.setMatrixAt(i, dummy.matrix);
        crownMesh.setMatrixAt(i, dummy.matrix);
        sprayMesh?.setMatrixAt(i, dummy.matrix);
        color.set(t.secondaryColor ?? palette.trunkA);
        trunkMesh.setColorAt(i, color);
        color.set(t.color);
        crownMesh.setColorAt(i, color);
        color.offsetHSL(0, 0.02, 0.04);
        sprayMesh?.setColorAt(i, color);
      });
      // Low-Dichte Horizontwald: 85 % der Bäume (Platzierungs-
      // Reihenfolge ist zufällig, die Kürzung dünnt gleichmäßig
      // aus). Bäume sind mit ~1,1k Dreiecken je Stück der größte
      // Main-Tris-Posten der Außenwelt.
      const drawnTrees = lowTier
        ? Math.ceil(trees.length * 0.85)
        : undefined;
      finish(trunkMesh, drawnTrees);
      finish(crownMesh, drawnTrees);
      finish(sprayMesh ?? null, drawnTrees);
      });
    });

    sectors.shrubs.forEach((sectorList, bucketIdx) => {
      sectorList.forEach((shrubs, sectorIdx) => {
      const mesh = shrubRefs.current[bucketIdx * SECTOR_COUNT + sectorIdx];
      if (!mesh) return;
      shrubs.forEach((shrub, i) => {
        const variation = vegetationPlacementVariation(
          shrub.x * 2.1 + shrub.z * 1.3,
          1,
        );
        dummy.position.set(shrub.x, shrub.y, shrub.z);
        dummy.rotation.set(0, shrub.rotY, 0);
        dummy.scale.set(
          shrub.scale * variation.scaleX,
          shrub.scale * variation.scaleY,
          shrub.scale * variation.scaleZ,
        );
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        color.set(shrub.color);
        mesh.setColorAt(i, color);
      });
      // Low-Dichte: Büsche/Blumen/Farne am Horizont (22–66 m, Nebel)
      // nur anteilig zeichnen; Bäume (Silhouette) bleiben voll.
      finish(mesh, lowTier ? Math.ceil(shrubs.length * 0.55) : undefined);
      });
    });

    sectors.flowers.forEach((sectorList, bucketIdx) => {
      sectorList.forEach((flowers, sectorIdx) => {
      const mesh = flowerRefs.current[bucketIdx * SECTOR_COUNT + sectorIdx];
      if (!mesh) return;
      flowers.forEach((f, i) => {
        dummy.position.set(f.x, f.y, f.z);
        dummy.rotation.set(0, f.rotY, 0);
        dummy.scale.set(f.scale, f.scale * (0.9 + (i % 3) * 0.09), f.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        color.set(f.color);
        mesh.setColorAt(i, color);
      });
      finish(mesh, lowTier ? Math.ceil(flowers.length * 0.45) : undefined);
      });
    });

    sectors.ferns.forEach((sectorList, bucketIdx) => {
      sectorList.forEach((ferns, sectorIdx) => {
      const mesh = fernRefs.current[bucketIdx * SECTOR_COUNT + sectorIdx];
      if (!mesh) return;
      ferns.forEach((f, i) => {
        dummy.position.set(f.x, f.y, f.z);
        dummy.rotation.set(0, f.rotY, 0);
        dummy.scale.set(f.scale, f.scale * 0.92, f.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        color.set(f.color);
        mesh.setColorAt(i, color);
      });
      finish(mesh, lowTier ? Math.ceil(ferns.length * 0.55) : undefined);
      });
    });
  }, [sectors, palette.trunkA, lowTier]);

  return (
    <group>
      {/* Distant Woodland Groves Framing the Open Horizon */}
      {treeGeos.map((geos, idx) =>
        sectors.trees[idx].map((trees, sectorIdx) =>
          trees.length > 0 ? (
            <group key={`outer-tree-variant-${idx}-${sectorIdx}`}>
              <instancedMesh
                ref={(el) => {
                  trunkRefs.current[idx * SECTOR_COUNT + sectorIdx] = el;
                }}
                args={[geos.trunk, sharedBarkMaterial(areaId, geos.species === 'oak' || geos.species === 'generic' ? 'generic' : geos.species, '#ffffff'), trees.length]} castShadow receiveShadow />
              <instancedMesh
                ref={(el) => {
                  crownRefs.current[idx * SECTOR_COUNT + sectorIdx] = el;
                }}
                args={[geos.crown, sharedCanopyMaterial(areaId, '#ffffff'), trees.length]} castShadow receiveShadow />
              {geos.spray && (
                <instancedMesh
                  ref={(el) => {
                    sprayRefs.current[idx * SECTOR_COUNT + sectorIdx] = el;
                  }}
                  args={[geos.spray, sharedLeafSprayMaterial(areaId, geos.species, '#ffffff'), trees.length]}
                  customDepthMaterial={sharedLeafSprayDepthMaterial(geos.species, 1.6, 4.6)}
                  castShadow
                  receiveShadow
                />
              )}
            </group>
          ) : null,
        ),
      )}

      {/* Outer Shrubs, Wildflower Colonies, Ferns & Weathered Rocks.
          Low: Büsche (r 22,5–66 m) ohne Schatten — außerhalb der
          ±12-m-Schattenkarte, aber Sektor-Sphären erzwangen den
          Schatten-Pass, sobald ein Sektor unter der Fern-Instanz-
          Schwelle (24 m) des Schattenbudgets lag (Paket C). */}
      {shrubGeos.map((geo, idx) =>
        sectors.shrubs[idx].map((shrubs, sectorIdx) =>
          shrubs.length > 0 ? (
            <instancedMesh
              key={`outer-shrub-variant-${idx}-${sectorIdx}`}
              ref={(el) => {
                shrubRefs.current[idx * SECTOR_COUNT + sectorIdx] = el;
              }}
              args={[geo, sharedCanopyMaterial(areaId, '#ffffff'), shrubs.length]} castShadow={!lowTier} receiveShadow />
          ) : null,
        ),
      )}

      {flowerGeos.map((geo, idx) =>
        sectors.flowers[idx].map((flowers, sectorIdx) =>
          flowers.length > 0 ? (
            <instancedMesh
              key={`outer-flower-variant-${idx}-${sectorIdx}`}
              ref={(el) => {
                flowerRefs.current[idx * SECTOR_COUNT + sectorIdx] = el;
              }}
              args={[geo, sharedPetalMaterial(areaId), flowers.length]} />
          ) : null,
        ),
      )}

      {/* Paket B: 6 Fels-Varianten (Cluster mit Satelliten/Kies) je
          Gesteinsart statt eines Modells für die ganze Außenwelt. */}
      <RockInstances
        placements={outerData.rocks.map((r, idx) => ({
          x: r.x, y: r.y, z: r.z,
          rotX: ((idx % 5) - 2) * 0.03,
          rotY: r.rotY,
          rotZ: ((idx % 3) - 1) * 0.035,
          scaleX: r.scale * (1.04 + (idx % 4) * 0.06),
          scaleY: r.scale * (0.74 + (idx % 3) * 0.08),
          scaleZ: r.scale * (0.96 + (idx % 5) * 0.04),
          color: r.color,
        }))}
        kind={rockKindForArea(areaId)}
        radius={0.62}
        seedBase={53 + palette.seed / 100}
        variantCount={lowTier ? 3 : 6}
        detail={lowTier ? 1 : 2}
        form="cluster"
        sectorSplit
      />

      {fernGeos.map((geo, idx) =>
        sectors.ferns[idx].map((ferns, sectorIdx) =>
          ferns.length > 0 ? (
            <instancedMesh
              key={`outer-fern-variant-${idx}-${sectorIdx}`}
              ref={(el) => {
                fernRefs.current[idx * SECTOR_COUNT + sectorIdx] = el;
              }}
              args={[geo, sharedLeafBladeMaterial(areaId), ferns.length]} receiveShadow />
          ) : null,
        ),
      )}

      <RockInstances
        placements={outerData.trailStones.map((stone, idx) => ({
          x: stone.x, y: stone.y, z: stone.z,
          rotY: stone.rotY,
          scaleX: stone.scale * (1.08 + (idx % 3) * 0.08),
          scaleY: 0.24,
          scaleZ: stone.scale * (0.88 + (idx % 4) * 0.05),
          color: stone.color,
        }))}
        kind={rockKindForArea(areaId)}
        radius={0.34}
        seedBase={59}
        variantCount={lowTier ? 2 : 4}
        detail={lowTier ? 1 : 2}
        form="pebble"
        castShadow={false}
      />

      {/* Mossy Fallen Logs (Paket D: verjüngte, gerippte Stämme mit
          Schnittflächen, Wachstumsringen, Moos und Aststümpfen,
          alle instanziert statt Zylinder+Kugel je Stamm) */}
      <FallenLogsLayer logs={outerData.fallenLogs} />

      {/* Walkable Outer Horizon Landmarks */}
      <DistantMonument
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
        roofColor={landmarkSetup.pavilion.roof}
      />
    </group>
  );
}
