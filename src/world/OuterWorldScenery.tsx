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
  ColumnFluting,
  InstancedBoxes,
  Railing,
  VoussoirArch,
  buildFoundationStoneLayout,
  buildMossSkirtLayout,
  currentArchitectureDetailTier,
  detailHash01,
} from './architectureDetail';
import {
  getMonumentColliders,
  getMonumentVariant,
} from './monumentRuins';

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

  // Fern-Monument: Collider je Bauform aus monumentRuins (dieselbe
  // Spezifikation wie das Rendering, Öffnungen bleiben begehbar).
  colliders.push(
    ...getMonumentColliders(
      getMonumentVariant(areaId, lm.arch.x, lm.arch.z),
      lm.arch.x,
      lm.arch.z,
      lm.arch.rotY,
    ),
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

/**
 * Fern-Monument je Welt (Punkt 5): 5 echte Bauformen statt immer
 * desselben Bogens. Auswahl deterministisch je Standort
 * (monumentRuins.getMonumentVariant), Collider aus derselben Spec.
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
  const crystalGeo = useMemo(() => createBrilliantCrystalGeometry(0.14, 0.34), []);
  useEffect(() => () => crystalGeo.dispose(), [crystalGeo]);

  const stoneMat = (color: string) => (
    <meshStandardMaterial
      color={color}
      map={stoneTex.map}
      normalMap={stoneTex.normalMap}
      normalScale={N_STONE}
      roughness={0.92}
    />
  );
  const mossMat = (
    <meshStandardMaterial
      color="#5d894f"
      map={mossTex.map}
      normalMap={mossTex.normalMap}
      roughness={0.95}
    />
  );
  const crystal = (pos: [number, number, number], s = 1) => (
    <mesh position={pos} geometry={crystalGeo} scale={s}>
      <meshPhysicalMaterial
        color="#eaf6ff"
        emissive={crystalColor}
        emissiveIntensity={0.85}
        roughness={0.14}
        clearcoat={0.9}
      />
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
      <group position={[x, y, z]} rotation={[0, rotY, 0]}>
        <InstancedBoxes items={plinthDetail.foundation} surface="stone" tint="#a8a296" roughness={0.94} />
        <InstancedBoxes items={plinthDetail.moss} surface="moss" tint="#7d9a66" roughness={0.96} castShadow={false} />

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
                <meshStandardMaterial color="#8a6f3f" roughness={0.35} metalness={0.8} />
              </mesh>
            ))}
            {[1.15, 1.6, 2.05, 2.5].map((gy, i) => (
              <mesh key={i} position={[0, gy, 0.315 - i * 0.028]}>
                <boxGeometry args={[0.16, 0.2, 0.015]} />
                <meshStandardMaterial color="#5d594f" roughness={0.95} />
              </mesh>
            ))}
            {/* Vergoldetes Pyramidion + Kristallspitze */}
            <mesh position={[0, 3.19, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
              <coneGeometry args={[0.3, 0.42, 4]} />
              <meshStandardMaterial color="#c9a24f" roughness={0.3} metalness={0.85} />
            </mesh>
            {crystal([0, 3.52, 0], 0.8)}
            {/* Eckpoller mit Kugelkappen */}
            {[-1.08, 1.08].map((px) =>
              [-1.08, 1.08].map((pz) => (
                <group key={`${px}-${pz}`} position={[px, 0, pz]}>
                  <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
                    <cylinderGeometry args={[0.1, 0.13, 0.56, 10]} />
                    {stoneMat('#8f8c82')}
                  </mesh>
                  <mesh position={[0, 0.62, 0]} castShadow>
                    <sphereGeometry args={[0.11, 10, 8]} />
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
                  <mesh position={[0.05, h * 0.55, 0.18]} scale={[1.3, 0.7, 0.35]}>
                    <sphereGeometry args={[0.16, 8, 6]} />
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
            {/* Wächter-Eule: Körper, Kopf, Ohrbüschel, Flügel, Schwanz */}
            <mesh position={[0, 1.55, 0]} scale={[0.85, 1.15, 0.78]} castShadow receiveShadow>
              <sphereGeometry args={[0.46, 18, 14]} />
              {stoneMat('#8d948a')}
            </mesh>
            <mesh position={[0, 1.42, 0.3]} scale={[0.62, 0.85, 0.4]} castShadow>
              <sphereGeometry args={[0.4, 14, 10]} />
              {stoneMat('#a9b0a2')}
            </mesh>
            <mesh position={[0, 2.18, 0.02]} castShadow receiveShadow>
              <sphereGeometry args={[0.31, 18, 14]} />
              {stoneMat('#939b8f')}
            </mesh>
            {[-1, 1].map((sd) => (
              <group key={sd}>
                <mesh position={[sd * 0.2, 2.48, 0]} rotation={[0, 0, -sd * 0.35]} castShadow>
                  <coneGeometry args={[0.09, 0.3, 8]} />
                  {stoneMat('#7e877c')}
                </mesh>
                <mesh position={[sd * 0.13, 2.22, 0.28]}>
                  <sphereGeometry args={[0.055, 10, 8]} />
                  <meshStandardMaterial
                    color="#fff2cb"
                    emissive={crystalColor}
                    emissiveIntensity={1.1}
                    roughness={0.25}
                  />
                </mesh>
                <mesh
                  position={[sd * 0.44, 1.5, -0.05]}
                  rotation={[0.15, 0, sd * 0.5]}
                  scale={[0.32, 1, 0.55]}
                  castShadow
                >
                  <sphereGeometry args={[0.42, 12, 10]} />
                  {stoneMat('#7e877c')}
                </mesh>
                <mesh position={[sd * 0.16, 1.12, 0.22]} castShadow>
                  <cylinderGeometry args={[0.05, 0.06, 0.1, 8]} />
                  <meshStandardMaterial color="#8a6f3f" roughness={0.4} metalness={0.75} />
                </mesh>
              </group>
            ))}
            <mesh position={[0, 2.1, 0.32]} rotation={[Math.PI / 2.4, 0, 0]} castShadow>
              <coneGeometry args={[0.07, 0.16, 8]} />
              <meshStandardMaterial color="#8a6f3f" roughness={0.4} metalness={0.75} />
            </mesh>
            <mesh position={[0, 1.22, -0.42]} rotation={[0.5, 0, 0]} castShadow>
              <boxGeometry args={[0.34, 0.5, 0.09]} />
              {stoneMat('#7e877c')}
            </mesh>
            {crystal([0, 1.28, 0.42], 0.7)}
            {/* Seitenurnen mit Moosbepflanzung */}
            {[-1.18, 1.18].map((px) => (
              <group key={px} position={[px, 0, 0.38]}>
                <mesh position={[0, 0.3, 0]} castShadow receiveShadow>
                  <cylinderGeometry args={[0.24, 0.15, 0.6, 12]} />
                  {stoneMat('#8f8c82')}
                </mesh>
                <mesh position={[0, 0.62, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                  <torusGeometry args={[0.23, 0.04, 8, 18]} />
                  {stoneMat('#a8a49a')}
                </mesh>
                <mesh position={[0, 0.72, 0]} scale={[1, 0.55, 1]}>
                  <sphereGeometry args={[0.22, 10, 8]} />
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
                <mesh position={[0.18, 0.55, 0.3]} scale={[1.1, 0.7, 0.4]}>
                  <sphereGeometry args={[0.2, 8, 6]} />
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
          aoMap={barkTex.aoMap}
          aoMapIntensity={0.45}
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
          aoMap={foliageTex.aoMap}
          aoMapIntensity={0.45}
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
          aoMap={stoneTex.aoMap}
          aoMapIntensity={0.45}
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
        woodTex={woodTex}
        roofColor={landmarkSetup.pavilion.roof}
      />
    </group>
  );
}
