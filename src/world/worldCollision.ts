import * as THREE from 'three';
import { getCharacterMaxRadius } from '../character/characterState';
import { getDecorationDefinition } from '../editor/decorationCatalog';
import type { AreaId, DecorationRecord } from '../storage/saveSchema';
import {
  getAreaHeight,
  getFirstMeadowHeight,
  getNormalizedPondDistance,
  getWhisperingBrookChannelMetrics,
  getWhisperingBrookSteppingStoneSupport,
  projectToWhisperingBrookSpring,
  POND_CENTER,
  SECRET_GROVE_SPRING_CENTER,
  SUNLIT_GLADE_OVERLOOK_CENTER,
  TREEHOUSE_CORNER_POST_OFFSET,
  TREEHOUSE_DECK_HEIGHT,
  TREEHOUSE_OAK_POS,
  WHISPERING_BROOK_BRIDGE_HALF_LEN,
  WHISPERING_BROOK_BRIDGE_HALF_W,
  WHISPERING_BROOK_BRIDGE_ROT_Y,
  getWhisperingBrookBridgeLocal,
  getWhisperingBrookBridgeWorldPoint,
  WHISPERING_BROOK_WATERFALL_POOL,
} from './terrainMath';

const _brookStepScratch = {
  onStone: false,
  stoneIndex: -1,
  stoneX: 0,
  stoneZ: 0,
  supportRadius: 0,
  distToStoneCenter: 99,
  edgeDistance: 99,
  surfaceY: 0,
};

/**
 * How far past a stepping stone's support edge a step may land and still be
 * set back onto that stone instead of being pushed to the bank. Covers a
 * running frame step off the edge; larger excursions into the channel (a
 * deliberate wade attempt away from the stones) resolve to the bank.
 */
const BROOK_STONE_STEP_BACK_CAPTURE = 0.18;
import {
  GARDEN_HOUSE_ATTIC_CAMERA_BOXES,
  GARDEN_HOUSE_ATTIC_HALF_D,
  GARDEN_HOUSE_ATTIC_HALF_W,
  GARDEN_HOUSE_ATTIC_OBBS,
  GARDEN_HOUSE_CENTER,
  GARDEN_HOUSE_DOOR_OBB,
  GARDEN_HOUSE_FURNITURE_OBBS,
  GARDEN_HOUSE_GROUND_CAMERA_BOXES,
  GARDEN_HOUSE_HALF_D,
  GARDEN_HOUSE_HALF_W,
  GARDEN_HOUSE_INTERIOR_HALF_D,
  GARDEN_HOUSE_INTERIOR_HALF_W,
  GARDEN_HOUSE_WALL_OBBS,
  getGardenHouseCameraFloorRange,
  isInsideGardenHouse,
  isOnGardenHousePorchOrInside,
  type HouseCameraBoxCollider,
} from './gardenHouseLayout';
import {
  FIRST_MEADOW_FENCES,
  FIRST_MEADOW_GLADE_BRIDGE,
  FIRST_MEADOW_STATIC_COLLIDERS,
  MEADOW_HERO_TREE_POS,
} from './props/firstMeadowPropLayout';
import {
  EXPANDED_AREA_BENCHES,
  getExpandedAreaDynamicColliders,
} from './areas/expandedAreaPropLayout';
import {
  GREENHOUSE_ENTRANCE_HALF_ANGLE,
  GREENHOUSE_ENTRANCE_PHI,
  GREENHOUSE_GLASS_RADIUS,
} from './placementGeometry';
import { getHiddenSidePathColliders } from './hiddenSidePaths';
import {
  MEMORY_FOREST_TREES,
  SUNLIT_GLADE_BIRCHES,
  WHISPERING_BROOK_TREES,
  type SceneryTreeSpec,
} from './sceneryTreeLayout';

function treeColliders(
  trees: readonly SceneryTreeSpec[],
): CircleCollider[] {
  return trees.map((t) => ({
    x: t.x,
    z: t.z,
    radius: t.colliderRadius,
    height: t.colliderHeight,
  }));
}
import { getOuterWorldColliders } from './OuterWorldScenery';
import {
  MEMORY_FOREST_RUIN,
  SECRET_GROVE_RUINS,
  SUNLIT_GLADE_WALLS,
} from './monumentRuins';
import { useGameStore } from '../state/useGameStore';
import {
  INTERACTIVE_GATHER_SPOTS,
  INTERACTIVE_INSPECTABLES,
  INTERACTIVE_LIGHTS,
  INTERACTIVE_MECHANISMS,
  INTERACTIVE_OPENABLES,
} from './props/worldInteractionCatalog';

export const CHARACTER_COLLIDER_RADIUS = 0.28;

export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
  height?: number;
  minActorY?: number;
  /** Keeps land actors out of a water body; swimming ducks may enter. */
  waterExclusion?: boolean;
}

export interface OrientedBoxCollider {
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
  rotY: number;
}

const FIRST_MEADOW_CIRCLES: CircleCollider[] = [
  // Hero tree trunk & flared root base (MeadowTree.tsx)
  { x: MEADOW_HERO_TREE_POS.x, z: MEADOW_HERO_TREE_POS.z, radius: 0.44, height: 3.6 },
  ...FIRST_MEADOW_STATIC_COLLIDERS,
];

const FIRST_MEADOW_BENCH_OBB: OrientedBoxCollider = {
  // GardenBench.tsx exact placement & rotation
  x: -3.85,
  z: -3.35,
  halfWidth: 0.84,
  halfDepth: 0.4,
  rotY: 0.64,
};

const GLADE_BRIDGE_COS = Math.cos(FIRST_MEADOW_GLADE_BRIDGE.rotY);
const GLADE_BRIDGE_SIN = Math.sin(FIRST_MEADOW_GLADE_BRIDGE.rotY);
const FIRST_MEADOW_GLADE_BRIDGE_RAIL_OBBS: OrientedBoxCollider[] = [
  {
    x: FIRST_MEADOW_GLADE_BRIDGE.x + -0.68 * GLADE_BRIDGE_SIN,
    z: FIRST_MEADOW_GLADE_BRIDGE.z + -0.68 * GLADE_BRIDGE_COS,
    halfWidth: 1.42,
    halfDepth: 0.08,
    rotY: FIRST_MEADOW_GLADE_BRIDGE.rotY,
  },
  {
    x: FIRST_MEADOW_GLADE_BRIDGE.x + 0.68 * GLADE_BRIDGE_SIN,
    z: FIRST_MEADOW_GLADE_BRIDGE.z + 0.68 * GLADE_BRIDGE_COS,
    halfWidth: 1.42,
    halfDepth: 0.08,
    rotY: FIRST_MEADOW_GLADE_BRIDGE.rotY,
  },
];

// Split-rail fence segments (MeadowPerimeterScenery) previously had no
// collider at all and could be walked straight through.
const FIRST_MEADOW_FENCE_OBBS: OrientedBoxCollider[] = FIRST_MEADOW_FENCES.map(
  (seg) => ({
    x: seg.x,
    z: seg.z,
    halfWidth: 0.84,
    halfDepth: 0.09,
    rotY: seg.rotY,
  }),
);

// Paket B: Radius an sichtbare Geometrie angepasst (0.56·1.14≈0.64
// × Skala); vorher 0.58×Skala, man konnte in die Felsflanke laufen.
const MEMORY_FOREST_BOULDERS: CircleCollider[] = [
  { x: -6.5, z: -5.2, radius: 0.64 * 0.85, height: 0.8 },
  { x: 6.8, z: -4.6, radius: 0.64 * 0.92, height: 0.85 },
  { x: -7.4, z: 3.8, radius: 0.64 * 0.78, height: 0.75 },
  { x: 5.9, z: 6.2, radius: 0.64 * 0.72, height: 0.7 },
  { x: 0.4, z: -7.8, radius: 0.64 * 0.95, height: 0.9 },
];

const EVENING_FIELD_PERGOLA_POSTS: CircleCollider[] = [
  { x: -1.8, z: -3.8, radius: 0.3, height: 2.6 },
  { x: 1.8, z: -3.8, radius: 0.3, height: 2.6 },
];

const STAR_GARDEN_CIRCLES: CircleCollider[] = [
  // Center reflection basin stone rim (torus at 2.16 + 0.13)
  { x: 0, z: 0, radius: 2.28, height: 0.25 },
  // Four cardinal stone pillars at radius 10.8
  { x: 10.8, z: 0, radius: 0.55, height: 2.1 },
  { x: 0, z: 10.8, radius: 0.55, height: 2.1 },
  { x: -10.8, z: 0, radius: 0.55, height: 2.1 },
  { x: 0, z: -10.8, radius: 0.55, height: 2.1 },
  // Four diagonal moon-flora & star lantern corners
  { x: -6.9, z: -6.9, radius: 0.6, height: 1.5 },
  { x: 6.9, z: -6.9, radius: 0.6, height: 1.5 },
  { x: -6.9, z: 6.9, radius: 0.6, height: 1.5 },
  { x: 6.9, z: 6.9, radius: 0.6, height: 1.5 },
];

const STAR_GARDEN_BENCH_OBB: OrientedBoxCollider = {
  x: -3.3,
  z: -2.5,
  halfWidth: 0.82,
  halfDepth: 0.34,
  rotY: Math.atan2(3.3, 2.5),
};

const GREENHOUSE_PILLARS: CircleCollider[] = Array.from({ length: 8 }, (_, idx) => {
  const angle = (idx / 8) * Math.PI * 2 + Math.PI / 8;
  return {
    x: Math.cos(angle) * 8.25,
    z: Math.sin(angle) * 8.25,
    radius: 0.18,
    height: 3.7,
  };
});

const GREENHOUSE_PLANTERS: CircleCollider[] = [
  { x: -5.9, z: -4.1, radius: 0.42, height: 0.9 },
  { x: 5.9, z: -4.1, radius: 0.42, height: 0.9 },
  { x: -5.8, z: 4.2, radius: 0.42, height: 0.9 },
  { x: 5.8, z: 4.2, radius: 0.42, height: 0.9 },
  ...GREENHOUSE_PILLARS,
];

/** Kräutertisch (1,6 × 0,64 m) als OBB statt fettem Kreis r=0,72. */
const GREENHOUSE_HERB_TABLE_OBB: OrientedBoxCollider = {
  x: 0,
  z: -5.8,
  halfWidth: 0.8,
  halfDepth: 0.32,
  rotY: 0,
};

/**
 * Glaswand des Gewächshauses als 45 Segment-OBBs entlang des
 * Glasradius (placementGeometry ist die Quelle für Radius und
 * Eingangslücke; Rendering und Kollision teilen sie). Vorher hatte
 * die Wand gar keinen Collider – man lief überall durchs Glas,
 * nur Pfosten/Pflanzer und der Kamera-Clamp existierten.
 * Segmente enden exakt an der Eingangslücke (halbe Türbreite);
 * die Lüftungsklappe bekommt bewusst KEINEN Zusatz-Collider
 * (keine Beule ins Innere) – die Wandsegmente laufen dort durch,
 * weil der geschlossene Flügel die Glas-Aussparung füllt.
 * Chord-Mitte statt Bogen: Sagitta bei 45 Segmenten ≈ 0,018 m,
 * halfDepth 0,10 deckt Glas (8,21) + Sockel (bis ~8,45 außen an
 * den Steinen) ohne sichtbare Lücke und ohne Innen-Beule ab.
 */
export const GREENHOUSE_WALL_SEGMENT_COUNT = 45;
export const GREENHOUSE_WALL_OBBS: OrientedBoxCollider[] = (() => {
  const span = Math.PI * 2 - GREENHOUSE_ENTRANCE_HALF_ANGLE * 2;
  const seg = span / GREENHOUSE_WALL_SEGMENT_COUNT;
  const chordRadius = GREENHOUSE_GLASS_RADIUS * Math.cos(seg / 2);
  const halfWidth = GREENHOUSE_GLASS_RADIUS * Math.sin(seg / 2) + 0.02;
  return Array.from({ length: GREENHOUSE_WALL_SEGMENT_COUNT }, (_, i) => {
    const phi =
      GREENHOUSE_ENTRANCE_PHI + GREENHOUSE_ENTRANCE_HALF_ANGLE + seg * (i + 0.5);
    return {
      x: Math.cos(phi) * chordRadius,
      z: Math.sin(phi) * chordRadius,
      halfWidth,
      halfDepth: 0.1,
      // Lokale Z-Achse radial nach außen (s. pushOutFromObb-Konvention).
      rotY: Math.PI / 2 - phi,
    };
  });
})();

/**
 * Eingangspfosten (±1,38 m) und die beiden offen stehenden
 * Französischen Türflügel (Scharniere ±1,35 m, rotY ±1,25,
 * Flügel 1,2 × ~0,06 m, GreenhouseScenery). Ohne diese OBBs liefe
 * man durch Pfosten und Flügel, obwohl die Wand daneben steht.
 */
export const GREENHOUSE_ENTRANCE_OBBS: OrientedBoxCollider[] = [
  { x: -1.38, z: 8.25, halfWidth: 0.06, halfDepth: 0.07, rotY: 0 },
  { x: 1.38, z: 8.25, halfWidth: 0.06, halfDepth: 0.07, rotY: 0 },
  ...([-1, 1] as const).map((side) => {
    const rotY = side === -1 ? 1.25 : -1.25;
    // Flügelmitte: Scharnier + 0,6 m entlang der Flügelachse.
    return {
      x: side * 1.35 - side * 0.6 * Math.cos(1.25),
      z: 8.25 - 0.6 * Math.sin(1.25),
      halfWidth: 0.6,
      halfDepth: 0.045,
      rotY,
    };
  }),
];

const TREEHOUSE_PILINGS: CircleCollider[] = [-2.8, -1.9, -0.9, 0.9, 1.9, 2.8].map((ang) => ({
  x: Math.cos(ang) * 3.35,
  z: Math.sin(ang) * 3.35,
  radius: 0.24,
  height: TREEHOUSE_DECK_HEIGHT,
}));

const TREEHOUSE_CIRCLES: CircleCollider[] = [
  // Grand Ancient Oak trunk
  { x: TREEHOUSE_OAK_POS.x, z: TREEHOUSE_OAK_POS.z, radius: 1.02, height: 5.5 },
  // Ground support pilings underneath the raised deck
  ...TREEHOUSE_PILINGS,
  // Corner timber deck posts on top of deck (±2.68 inside 3.95m deck)
  { x: -TREEHOUSE_CORNER_POST_OFFSET, z: TREEHOUSE_CORNER_POST_OFFSET, radius: 0.22, height: 2.3, minActorY: 1.35 },
  { x: TREEHOUSE_CORNER_POST_OFFSET, z: TREEHOUSE_CORNER_POST_OFFSET, radius: 0.22, height: 2.3, minActorY: 1.35 },
  { x: -TREEHOUSE_CORNER_POST_OFFSET, z: -TREEHOUSE_CORNER_POST_OFFSET, radius: 0.22, height: 2.3, minActorY: 1.35 },
  { x: TREEHOUSE_CORNER_POST_OFFSET, z: -TREEHOUSE_CORNER_POST_OFFSET, radius: 0.22, height: 2.3, minActorY: 1.35 },
  // Hammock stand posts & cabin front post on deck
  { x: -2.68, z: -0.55, radius: 0.18, height: 2.1, minActorY: 1.35 },
  { x: -1.75, z: -0.1, radius: 0.16, height: 1.4, minActorY: 1.35 },
  { x: -1.75, z: 1.6, radius: 0.16, height: 1.4, minActorY: 1.35 },
  // Low tea table at center-right of deck
  { x: 1.45, z: -0.65, radius: 0.52, height: 0.5, minActorY: 1.35 },
];

const SECRET_GROVE_CIRCLES: CircleCollider[] = [
  // Crystal spring basin rim
  {
    x: SECRET_GROVE_SPRING_CENTER.x,
    z: SECRET_GROVE_SPRING_CENTER.z,
    radius: 1.78,
    height: 0.32,
  },
  // Carved Moonstone Shrine monolith
  { x: -3.2, z: -3.6, radius: 0.72, height: 2.35 },
  // Perimeter cherry-blossom & willow trunks
  { x: -7.2, z: -6.4, radius: 0.48, height: 4.0 },
  { x: 7.4, z: -6.2, radius: 0.48, height: 4.0 },
  { x: 7.2, z: 5.8, radius: 0.48, height: 4.0 },
  { x: -11.8, z: -8.8, radius: 0.48, height: 4.0 },
  { x: 11.6, z: 8.8, radius: 0.48, height: 4.0 },
  { x: -0.6, z: -12.6, radius: 0.48, height: 4.0 },
];

const SUNLIT_GLADE_CIRCLES: CircleCollider[] = [
  // Alle Birken inkl. Außenring aus sceneryTreeLayout (vorher nur
  // 7 innere mit zu fetten Radien 0,40-0,46 statt Fuß ~0,26*scale)
  ...treeColliders(SUNLIT_GLADE_BIRCHES),
  // Overlook deck corner timber posts
  { x: SUNLIT_GLADE_OVERLOOK_CENTER.x - 1.9, z: SUNLIT_GLADE_OVERLOOK_CENTER.z - 1.9, radius: 0.22, height: 1.5 },
  { x: SUNLIT_GLADE_OVERLOOK_CENTER.x + 1.9, z: SUNLIT_GLADE_OVERLOOK_CENTER.z - 1.9, radius: 0.22, height: 1.5 },
  { x: SUNLIT_GLADE_OVERLOOK_CENTER.x - 1.9, z: SUNLIT_GLADE_OVERLOOK_CENTER.z + 1.9, radius: 0.22, height: 1.5 },
  { x: SUNLIT_GLADE_OVERLOOK_CENTER.x + 1.9, z: SUNLIT_GLADE_OVERLOOK_CENTER.z + 1.9, radius: 0.22, height: 1.5 },
];

const WHISPERING_BROOK_CIRCLES: CircleCollider[] = [
  // Waterfall pool basin (keeps actors out of the plunge pool)
  {
    x: WHISPERING_BROOK_WATERFALL_POOL.x,
    z: WHISPERING_BROOK_WATERFALL_POOL.z,
    radius: 2.85,
    height: 0.45,
    waterExclusion: true,
  },
  // Spring grotto & feeder-channel bank boulders, matched to the visible
  // rocks in NewWorldRegionsScenery. The former oversized cliff circles
  // centred on the channel sealed the whole ridge; instead the channel
  // itself is kept clear by the spring-channel collision below and the
  // bank path over the ridge flank (|across| ~3.1) stays walkable, so a
  // boat can legitimately be launched above the waterfall on foot.
  { x: 23.8, z: -23.4, radius: 1.65, height: 3.4 },
  { x: 21.4, z: -23.1, radius: 0.8, height: 1.6 },
  { x: 23.4, z: -21.0, radius: 0.8, height: 1.6 },
  { x: 19.28, z: -21.63, radius: 0.8, height: 1.2 },
  { x: 22.0, z: -18.84, radius: 0.8, height: 1.2 },
  { x: 17.05, z: -19.55, radius: 0.8, height: 1.2 },
  { x: 19.88, z: -16.72, radius: 0.8, height: 1.2 },
  // Waterfall chute flank boulders flanking the lip
  { x: 14.36, z: -16.3, radius: 0.9, height: 2.2 },
  { x: 16.7, z: -13.96, radius: 0.9, height: 2.2 },
  // Alle Talbäume inkl. Außenring aus sceneryTreeLayout (vorher
  // nur 6 innere, Radien über dem sichtbaren Stammfuß)
  ...treeColliders(WHISPERING_BROOK_TREES),
];

const WHISPERING_BROOK_RAIL_OBBS: OrientedBoxCollider[] = [
  -WHISPERING_BROOK_BRIDGE_HALF_W,
  WHISPERING_BROOK_BRIDGE_HALF_W,
].map((localZ) => {
  const center = getWhisperingBrookBridgeWorldPoint(0, localZ);
  return {
    x: center.x,
    z: center.z,
    halfWidth: WHISPERING_BROOK_BRIDGE_HALF_LEN,
    halfDepth: 0.1,
    rotY: WHISPERING_BROOK_BRIDGE_ROT_Y,
  };
});

// Wiederverwendetes Ergebnis-Tupel: Push-out läuft pro Akteur und
// Frame über alle Collider; frische [x,z]-Arrays je Collider waren
// hunderte Allokationen pro Frame (Android-GC-Druck). Aufrufer
// destrukturieren sofort, keine verschachtelten Aufrufe.
const _pushResult: [number, number] = [0, 0];

function pushOutFromCircle(
  x: number,
  z: number,
  cx: number,
  cz: number,
  minDistance: number,
): [number, number] {
  const dx = x - cx;
  const dz = z - cz;
  const distSq = dx * dx + dz * dz;
  if (distSq >= minDistance * minDistance) {
    _pushResult[0] = x;
    _pushResult[1] = z;
    return _pushResult;
  }
  const dist = Math.sqrt(distSq);
  if (dist < 0.0001) {
    _pushResult[0] = cx;
    _pushResult[1] = cz + minDistance;
    return _pushResult;
  }
  const push = minDistance / dist;
  _pushResult[0] = cx + dx * push;
  _pushResult[1] = cz + dz * push;
  return _pushResult;
}

function pushOutFromObb(
  x: number,
  z: number,
  box: OrientedBoxCollider,
  radius: number,
): [number, number] {
  const cos = Math.cos(box.rotY);
  const sin = Math.sin(box.rotY);
  const relX = x - box.x;
  const relZ = z - box.z;

  // Transform point into box local space
  const localX = relX * cos - relZ * sin;
  const localZ = relX * sin + relZ * cos;

  const clampedX = THREE.MathUtils.clamp(localX, -box.halfWidth, box.halfWidth);
  const clampedZ = THREE.MathUtils.clamp(localZ, -box.halfDepth, box.halfDepth);

  let pushLocalX = localX - clampedX;
  let pushLocalZ = localZ - clampedZ;
  const distSq = pushLocalX * pushLocalX + pushLocalZ * pushLocalZ;

  if (distSq >= radius * radius) {
    _pushResult[0] = x;
    _pushResult[1] = z;
    return _pushResult;
  }

  let resolvedLocalX = localX;
  let resolvedLocalZ = localZ;

  if (distSq < 0.000001) {
    // Center of circle is inside OBB: push out along shallowest axis
    const overlapX = box.halfWidth - Math.abs(localX);
    const overlapZ = box.halfDepth - Math.abs(localZ);
    if (overlapX < overlapZ) {
      resolvedLocalX = (localX >= 0 ? 1 : -1) * (box.halfWidth + radius);
    } else {
      resolvedLocalZ = (localZ >= 0 ? 1 : -1) * (box.halfDepth + radius);
    }
  } else {
    const dist = Math.sqrt(distSq);
    pushLocalX = (pushLocalX / dist) * radius;
    pushLocalZ = (pushLocalZ / dist) * radius;
    resolvedLocalX = clampedX + pushLocalX;
    resolvedLocalZ = clampedZ + pushLocalZ;
  }

  // Transform back to world space
  _pushResult[0] = box.x + resolvedLocalX * cos + resolvedLocalZ * sin;
  _pushResult[1] = box.z - resolvedLocalX * sin + resolvedLocalZ * cos;
  return _pushResult;
}

const GARDEN_HOUSE_APOTHECARY_OBB: OrientedBoxCollider = {
  x: GARDEN_HOUSE_CENTER.x + 1.82,
  z: GARDEN_HOUSE_CENTER.z + 0.24,
  halfWidth: 0.32,
  halfDepth: 0.14,
  rotY: 0,
};

/**
 * Tore sind dynamisch: Pfosten (±0,78 m, Plinthe r≈0,15) blockieren
 * immer, der Flügel (1,38 m, Scharnier bei -0,70 m) je nach Zustand
 * geschlossen in der Öffnung oder offen geschwenkt (rotY + 0,48π,
 * wie das Rendering). Vorher verschwand mit dem Öffnen jeder
 * Collider – man lief durch Pfosten und offenen Flügel.
 */
const GATE_COLLIDERS = INTERACTIVE_OPENABLES.filter(
  (gate) => gate.closedCollider,
).map((gate) => {
  const cos = Math.cos(gate.rotY);
  const sin = Math.sin(gate.rotY);
  const post = (localX: number): CircleCollider => ({
    x: gate.x + localX * cos,
    z: gate.z - localX * sin,
    radius: 0.14,
    height: 1.25,
  });
  const openRotY = gate.rotY + Math.PI * 0.48;
  const hingeX = gate.x - 0.7 * cos;
  const hingeZ = gate.z + 0.7 * sin;
  return {
    id: gate.id,
    areaId: gate.areaId,
    posts: [post(-0.78), post(0.78)],
    closedObb: {
      x: gate.x,
      z: gate.z,
      halfWidth: gate.closedCollider!.halfWidth,
      halfDepth: gate.closedCollider!.halfDepth,
      rotY: gate.closedCollider!.rotY,
    } satisfies OrientedBoxCollider,
    openObb: {
      x: hingeX + 0.69 * Math.cos(openRotY),
      z: hingeZ - 0.69 * Math.sin(openRotY),
      halfWidth: 0.69,
      halfDepth: 0.05,
      rotY: openRotY,
    } satisfies OrientedBoxCollider,
  };
});

function getInteractiveAreaCircles(areaId: AreaId): CircleCollider[] {
  const circles: CircleCollider[] = [];
  for (const l of INTERACTIVE_LIGHTS) {
    if (l.areaId === areaId && !l.insideHouse) {
      circles.push({
        x: l.x,
        z: l.z,
        radius: 0.22,
        height: 1.45,
        // Deck-Lichter (Baumhaus) blockieren nicht den Boden darunter.
        minActorY: l.absoluteY !== undefined ? l.absoluteY - 0.85 : undefined,
      });
    }
  }
  for (const m of INTERACTIVE_MECHANISMS) {
    if (m.areaId === areaId && m.colliderRadius) {
      circles.push({
        x: m.x,
        z: m.z,
        radius: m.colliderRadius,
        height: 1.1,
        minActorY: m.absoluteY !== undefined ? m.absoluteY - 0.85 : undefined,
      });
    }
  }
  for (const i of INTERACTIVE_INSPECTABLES) {
    if (i.areaId === areaId && !i.insideHouse && i.colliderRadius) {
      circles.push({
        x: i.x,
        z: i.z,
        radius: i.colliderRadius,
        height: 1.25,
        minActorY: i.absoluteY !== undefined ? i.absoluteY - 0.85 : undefined,
      });
    }
  }
  for (const o of INTERACTIVE_OPENABLES) {
    // colliderRadius 0 = bewusst kein Collider (Wandklappe,
    // Bodenbrett): kein unsichtbarer Kreis in der Wand / im Boden.
    if (
      o.areaId === areaId &&
      !o.insideHouse &&
      !o.closedCollider &&
      o.colliderRadius !== 0
    ) {
      circles.push({
        x: o.x,
        z: o.z,
        radius: o.colliderRadius ?? 0.38,
        height: 0.85,
        minActorY: o.absoluteY !== undefined ? o.absoluteY - 0.85 : undefined,
      });
    }
  }
  for (const g of INTERACTIVE_GATHER_SPOTS) {
    if (g.areaId === areaId) {
      circles.push({ x: g.x, z: g.z, radius: 0.36, height: 0.4 });
    }
  }
  return circles;
}

// Solid WorldAmbientThemedProps that previously had no collider at all
// (ruin arch pillars, amphorae, owl totem, crystal outcrops, ruin
// pillars). Hanging planters and thin reeds stay walk-through on purpose.
const AMBIENT_PROP_CIRCLES: Partial<Record<AreaId, CircleCollider[]>> = {
  // Eingestürztes Tor: beide Pfeiler + gefallener Sturz (monumentRuins)
  'memory-forest': [
    ...[-MEMORY_FOREST_RUIN.pierOffset, MEMORY_FOREST_RUIN.pierOffset].map(
      (localX) => ({
        x: MEMORY_FOREST_RUIN.x + localX * Math.cos(MEMORY_FOREST_RUIN.rotY),
        z: MEMORY_FOREST_RUIN.z - localX * Math.sin(MEMORY_FOREST_RUIN.rotY),
        radius: MEMORY_FOREST_RUIN.pierRadius,
        height:
          localX < 0
            ? MEMORY_FOREST_RUIN.tallPierHeight
            : MEMORY_FOREST_RUIN.brokenPierHeight,
      }),
    ),
    {
      x:
        MEMORY_FOREST_RUIN.x +
        MEMORY_FOREST_RUIN.fallenLintel.lx * Math.cos(MEMORY_FOREST_RUIN.rotY) +
        MEMORY_FOREST_RUIN.fallenLintel.lz * Math.sin(MEMORY_FOREST_RUIN.rotY),
      z:
        MEMORY_FOREST_RUIN.z -
        MEMORY_FOREST_RUIN.fallenLintel.lx * Math.sin(MEMORY_FOREST_RUIN.rotY) +
        MEMORY_FOREST_RUIN.fallenLintel.lz * Math.cos(MEMORY_FOREST_RUIN.rotY),
      radius: MEMORY_FOREST_RUIN.fallenLintel.radius,
      height: MEMORY_FOREST_RUIN.fallenLintel.height,
    },
  ],
  'evening-field': [
    { x: -2.5, z: -4.2, radius: 0.2, height: 0.56 },
    { x: -2.18, z: -4.06, radius: 0.16, height: 0.42 },
    ...[-0.55, 0.55].map((localX) => ({
      x: 6.8 + localX * Math.cos(-0.45),
      z: -4.6 - localX * Math.sin(-0.45),
      radius: 0.1,
      height: 1.12,
    })),
  ],
  treehouse: [
    {
      x: TREEHOUSE_OAK_POS.x + 1.1,
      z: TREEHOUSE_OAK_POS.z + 0.8,
      radius: 0.2,
      height: 0.96,
    },
  ],
  'star-garden': [
    [-7.6, 1.8],
    [7.8, -1.6],
    [-1.6, -7.8],
    [2.2, 7.6],
  ].map(([x, z]) => ({ x, z, radius: 0.42, height: 0.55 })),
  'secret-grove': SECRET_GROVE_RUINS.map((ruin) => ({
    x: ruin.x,
    z: ruin.z,
    radius: ruin.radius,
    height: ruin.height,
  })),
};

const SUNLIT_GLADE_WALL_OBBS: OrientedBoxCollider[] = SUNLIT_GLADE_WALLS.map(
  (wall) => ({
    x: wall.x,
    z: wall.z,
    halfWidth: 0.95,
    halfDepth: 0.21,
    rotY: wall.rotY,
  }),
);

/**
 * Erweiterte Bänke (1,4 × 0,44 m + Armlehnen) als OBBs aus derselben
 * Spec wie das Rendering. Vorher: Kreis r=0,68 – vorne/hinten eine
 * ~0,46 m unsichtbare Luftwand, und die Aufsteh-Position (0,9 m vor
 * der Bank) lag im eigenen Collider (0,68 + Akteur 0,28 = 0,96).
 */
const EXPANDED_BENCH_OBBS: Partial<Record<AreaId, OrientedBoxCollider[]>> =
  (() => {
    const byArea: Partial<Record<AreaId, OrientedBoxCollider[]>> = {};
    for (const bench of EXPANDED_AREA_BENCHES) {
      (byArea[bench.areaId] ??= []).push({
        x: bench.x,
        z: bench.z,
        halfWidth: 0.72,
        halfDepth: 0.26,
        rotY: bench.rotY,
      });
    }
    return byArea;
  })();

/**
 * Statische OBB-Collider je Area – die eine Registry für feste
 * Hindernisse mit Ausdehnung (Wände, Bänke, Geländer, Zäune).
 * Dynamisch (nicht hier): Gartenhaus-Tür, Tore (offen/geschlossen),
 * Dekorationen, Wasserflächen, Deck-/Rampen-Containment.
 */
const _staticObbCache = new Map<AreaId, readonly OrientedBoxCollider[]>();

export function getAreaStaticObbColliders(
  areaId: AreaId,
): readonly OrientedBoxCollider[] {
  const cached = _staticObbCache.get(areaId);
  if (cached) return cached;
  const built = buildAreaStaticObbColliders(areaId);
  _staticObbCache.set(areaId, built);
  return built;
}

function buildAreaStaticObbColliders(
  areaId: AreaId,
): readonly OrientedBoxCollider[] {
  switch (areaId) {
    case 'first-meadow':
      return [
        FIRST_MEADOW_BENCH_OBB,
        ...FIRST_MEADOW_GLADE_BRIDGE_RAIL_OBBS,
        ...FIRST_MEADOW_FENCE_OBBS,
        ...GARDEN_HOUSE_WALL_OBBS,
        ...GARDEN_HOUSE_FURNITURE_OBBS,
        GARDEN_HOUSE_APOTHECARY_OBB,
      ];
    case 'star-garden':
      return [STAR_GARDEN_BENCH_OBB];
    case 'greenhouse':
      return [
        ...GREENHOUSE_WALL_OBBS,
        ...GREENHOUSE_ENTRANCE_OBBS,
        GREENHOUSE_HERB_TABLE_OBB,
      ];
    case 'sunlit-glade':
      return [...SUNLIT_GLADE_WALL_OBBS, ...(EXPANDED_BENCH_OBBS[areaId] ?? [])];
    case 'whispering-brook':
      return [...WHISPERING_BROOK_RAIL_OBBS, ...(EXPANDED_BENCH_OBBS[areaId] ?? [])];
    default:
      return EXPANDED_BENCH_OBBS[areaId] ?? [];
  }
}

/**
 * Statische Collider je Area werden einmal gebaut und gecacht.
 * Vorher allokierte jeder Aufruf (Figur + jedes Pet + Kamera, pro
 * Frame) neue Arrays und scannte alle Interaktions-Kataloge neu.
 * Alle Quellen sind statische Layouts; dynamische Zustände (offene
 * Tore/Türen, Dekorationen) werden getrennt behandelt.
 */
const _staticCirclesCache = new Map<AreaId, CircleCollider[]>();

function getStaticAreaCircles(areaId: AreaId): CircleCollider[] {
  const cached = _staticCirclesCache.get(areaId);
  if (cached) return cached;
  const built = buildStaticAreaCircles(areaId);
  _staticCirclesCache.set(areaId, built);
  return built;
}

function buildStaticAreaCircles(areaId: AreaId): CircleCollider[] {
  const interactive = [
    ...getInteractiveAreaCircles(areaId),
    ...(AMBIENT_PROP_CIRCLES[areaId] ?? []),
  ];
  const outer = getOuterWorldColliders(areaId);
  // Versteckte Nebenwege: Collider kommen aus derselben Spec wie das
  // Rendering (hiddenSidePaths.ts), der Pfadkorridor bleibt frei.
  const sidePaths = getHiddenSidePathColliders(areaId);
  switch (areaId) {
    case 'first-meadow':
      return [...FIRST_MEADOW_CIRCLES, ...outer, ...interactive, ...sidePaths];
    case 'memory-forest':
      return [...MEMORY_FOREST_BOULDERS, ...treeColliders(MEMORY_FOREST_TREES), ...getExpandedAreaDynamicColliders(areaId), ...outer, ...interactive, ...sidePaths];
    case 'evening-field':
      return [...EVENING_FIELD_PERGOLA_POSTS, ...getExpandedAreaDynamicColliders(areaId), ...outer, ...interactive, ...sidePaths];
    case 'star-garden':
      return [...STAR_GARDEN_CIRCLES, ...getExpandedAreaDynamicColliders(areaId), ...outer, ...interactive, ...sidePaths];
    case 'greenhouse':
      return [...GREENHOUSE_PLANTERS, ...outer, ...interactive, ...sidePaths];
    case 'treehouse':
      return [...TREEHOUSE_CIRCLES, ...getExpandedAreaDynamicColliders(areaId), ...outer, ...interactive, ...sidePaths];
    case 'secret-grove':
      return [...SECRET_GROVE_CIRCLES, ...getExpandedAreaDynamicColliders(areaId), ...outer, ...interactive, ...sidePaths];
    case 'sunlit-glade':
      return [...SUNLIT_GLADE_CIRCLES, ...getExpandedAreaDynamicColliders(areaId), ...outer, ...interactive, ...sidePaths];
    case 'whispering-brook':
      return [...WHISPERING_BROOK_CIRCLES, ...getExpandedAreaDynamicColliders(areaId), ...outer, ...interactive, ...sidePaths];
  }
}

function resolveActorStep(
  areaId: AreaId,
  rawX: number,
  rawZ: number,
  actorRadius: number,
  maxRadius: number,
  minPondNorm: number,
  decorations: DecorationRecord[],
  outPos: { x: number; z: number },
  gardenHouseDoorOpen = false,
  gardenHouseFloor: 'ground' | 'attic' = 'ground',
  actorY?: number,
  allowWater = false,
): void {
  let x = rawX;
  let z = rawZ;

  // Attic loft containment & furniture collision when player is upstairs
  if (areaId === 'first-meadow' && gardenHouseFloor === 'attic') {
    const minX = GARDEN_HOUSE_CENTER.x - (GARDEN_HOUSE_ATTIC_HALF_W - actorRadius);
    const maxX = GARDEN_HOUSE_CENTER.x + (GARDEN_HOUSE_ATTIC_HALF_W - actorRadius);
    const minZ = GARDEN_HOUSE_CENTER.z - (GARDEN_HOUSE_ATTIC_HALF_D - actorRadius);
    const maxZ = GARDEN_HOUSE_CENTER.z + (GARDEN_HOUSE_ATTIC_HALF_D - actorRadius);
    for (let pass = 0; pass < 2; pass++) {
      for (let a = 0; a < GARDEN_HOUSE_ATTIC_OBBS.length; a++) {
        [x, z] = pushOutFromObb(x, z, GARDEN_HOUSE_ATTIC_OBBS[a], actorRadius);
      }
      x = THREE.MathUtils.clamp(x, minX, maxX);
      z = THREE.MathUtils.clamp(z, minZ, maxZ);
    }
    outPos.x = x;
    outPos.z = z;
    return;
  }

  const staticCircles = getStaticAreaCircles(areaId);

  // Two passes stabilize corners between adjacent props and boundaries
  for (let pass = 0; pass < 2; pass++) {
    if (areaId === 'first-meadow') {
      // Pond basin shoreline push-out
      const pondNorm = getNormalizedPondDistance(x, z);
      if (pondNorm < minPondNorm) {
        const dx = x - POND_CENTER.x;
        const dz = z - POND_CENTER.z;
        if (pondNorm < 0.001) {
          x = POND_CENTER.x - 3.6;
          z = POND_CENTER.z;
        } else {
          const scale = minPondNorm / pondNorm;
          x = POND_CENTER.x + dx * scale;
          z = POND_CENTER.z + dz * scale;
        }
      }

      // Statische OBBs (Bank, Brückengeländer, Zäune, Hauswände,
      // Möbel) aus der Registry; Haustür ist dynamisch.
      for (const obb of getAreaStaticObbColliders(areaId)) {
        [x, z] = pushOutFromObb(x, z, obb, actorRadius);
      }
      if (!gardenHouseDoorOpen) {
        [x, z] = pushOutFromObb(x, z, GARDEN_HOUSE_DOOR_OBB, actorRadius);
      }
    } else if (areaId === 'whispering-brook' && !allowWater) {
      const bridgeLocal = getWhisperingBrookBridgeLocal(x, z);
      const onBridgeSpan =
        Math.abs(bridgeLocal.localX) <=
          WHISPERING_BROOK_BRIDGE_HALF_LEN + 0.15 &&
        Math.abs(bridgeLocal.localZ) <=
          WHISPERING_BROOK_BRIDGE_HALF_W + 0.25;

      if (onBridgeSpan) {
        // Geländer-OBBs kommen aus der Registry (unten); hier nur
        // die Kanal-Logik überspringen, solange man auf der Brücke ist.
      } else {
        const metrics = getWhisperingBrookChannelMetrics(x, z);
        const minBankDist = 1.25 + actorRadius;
        if (metrics.distFromCenter < minBankDist) {
          // The crossing is stone-to-stone: free movement on each stone top
          // (support disc), no lateral lane guidance. Stepping just past a
          // stone's edge sets the actor back onto that stone rather than
          // dropping them in the water or flinging them to the bank.
          const support = getWhisperingBrookSteppingStoneSupport(
            x,
            z,
            _brookStepScratch,
          );
          if (support.onStone) {
            // Standing on a stone: leave the position untouched.
          } else if (
            support.edgeDistance <= BROOK_STONE_STEP_BACK_CAPTURE &&
            support.distToStoneCenter > 1e-4
          ) {
            // Land just inside the edge so the support query reads onStone.
            const pullScale =
              (support.supportRadius - 0.002) / support.distToStoneCenter;
            x = support.stoneX + (x - support.stoneX) * pullScale;
            z = support.stoneZ + (z - support.stoneZ) * pullScale;
          } else if (metrics.distFromCenter > 1e-4) {
            const scale = minBankDist / metrics.distFromCenter;
            x = metrics.nearestX + (x - metrics.nearestX) * scale;
            z = metrics.nearestZ + (z - metrics.nearestZ) * scale;
          } else {
            z = metrics.nearestZ + minBankDist;
          }
        }
      }
    } else if (areaId === 'treehouse') {
      const isElevated = (actorY ?? 0) >= 1.35;
      if (isElevated) {
        // On elevated 2.25m deck or staircase ramp
        const distFromCenter = Math.hypot(x, z);
        const inStairOpening = z >= 3.55 && Math.abs(x - 0.15) <= 0.95;
        if (z < 3.75) {
          // On circular deck (bound by perimeter railing except stair opening)
          if (distFromCenter > 3.88 && !inStairOpening) {
            const ratio = 3.88 / distFromCenter;
            x *= ratio;
            z *= ratio;
          }
        } else if (z >= 3.75 && z <= 8.35) {
          // On staircase ramp: constrain within side handrails
          x = THREE.MathUtils.clamp(x, 0.15 - 0.88, 0.15 + 0.88);
        }
      }
    }

    if (areaId !== 'first-meadow') {
      for (const obb of getAreaStaticObbColliders(areaId)) {
        [x, z] = pushOutFromObb(x, z, obb, actorRadius);
      }
    }

    // Tore: Pfosten immer, Flügel zustandsabhängig (vorgecacht,
    // kein Objekt pro Tor und Frame). Der Collider springt mit dem
    // Zustandswechsel; die Schwenk-Animation ist rein visuell.
    const openedWorldObjects = useGameStore.getState().openedWorldObjects;
    for (let g = 0; g < GATE_COLLIDERS.length; g++) {
      const gate = GATE_COLLIDERS[g];
      if (gate.areaId !== areaId) continue;
      for (const post of gate.posts) {
        [x, z] = pushOutFromCircle(x, z, post.x, post.z, post.radius + actorRadius);
      }
      [x, z] = pushOutFromObb(
        x,
        z,
        openedWorldObjects[gate.id] ? gate.openObb : gate.closedObb,
        actorRadius,
      );
    }

    for (let i = 0; i < staticCircles.length; i++) {
      const c = staticCircles[i];
      if (allowWater && c.waterExclusion) continue;
      if (c.minActorY !== undefined && (actorY ?? 0) < c.minActorY) continue;
      [x, z] = pushOutFromCircle(x, z, c.x, c.z, c.radius + actorRadius);
    }

    for (let i = 0; i < decorations.length; i++) {
      const deco = decorations[i];
      if (deco.areaId !== areaId) continue;
      const def = getDecorationDefinition(deco.itemId);
      if (def?.walkable) continue;
      // Wand-/Decken-/Ast-/Geländer-Deko steht nicht auf dem Boden
      // und darf keinen unsichtbaren Bodenkreis erzeugen.
      if (
        deco.mountType !== undefined &&
        deco.mountType !== 'ground' &&
        deco.mountType !== 'surface'
      ) {
        continue;
      }
      const scale = Number.isFinite(deco.scale)
        ? THREE.MathUtils.clamp(deco.scale, 0.25, 3)
        : 1;
      const propRadius = (def?.footprintRadius ?? 0.45) * 0.72 * scale;
      [x, z] = pushOutFromCircle(
        x,
        z,
        deco.position[0],
        deco.position[2],
        propRadius + actorRadius,
      );
    }

    if (areaId === 'whispering-brook') {
      // Upper spring feeder channel: actors stay on the bank instead of
      // wading the channel (previously missing from channel collision, so
      // the ridge edges led straight into the water). Applied after the
      // boulder circles so the channel bound wins in the squeeze between
      // bank boulders and water. The along range ends at the waterfall
      // lip; below it the pool/flank colliders take over.
      const spring = projectToWhisperingBrookSpring(x, z);
      const minAcross = 0.95 + actorRadius;
      if (
        spring.along >= -1.2 &&
        spring.along <= 9.55 &&
        Math.abs(spring.across) < minAcross
      ) {
        const targetAcross = (spring.across >= 0 ? 1 : -1) * minAcross;
        const corr = targetAcross - spring.across;
        // Across axis is (SQRT1_2, SQRT1_2) in world space.
        x += Math.SQRT1_2 * corr;
        z += Math.SQRT1_2 * corr;
      }
    }

    // Clamp softly to walkable perimeter (skip inside cottage where walls bound the room)
    const insideHouse =
      areaId === 'first-meadow' && isOnGardenHousePorchOrInside(x, z);
    if (!insideHouse) {
      const distFromCenter = Math.hypot(x, z);
      if (distFromCenter > maxRadius) {
        const ratio = maxRadius / distFromCenter;
        x *= ratio;
        z *= ratio;
      }
    }
  }

  outPos.x = x;
  outPos.z = z;
}

/**
 * Bewegungs-Auflösung mit Substeps gegen Tunneln: Das Push-out ist
 * rein positionell; ein einzelner großer Frame-Schritt (Delta-Clamp
 * 0,08 s × Sprint 5,4 m/s = 0,43 m) landete hinter der Mitte dünner
 * OBBs (Zaun/Wand halfDepth ~0,09) und wurde auf die falsche Seite
 * geschoben. Mit bekannter Vorposition wird der Schritt in
 * ≤0,12-m-Teile zerlegt, sodass jede Teilposition noch auf der
 * Anlaufseite auflöst. Ohne Vorposition (Spawn/Teleport) bleibt es
 * ein einzelner Schritt.
 */
const MAX_COLLISION_SUBSTEP = 0.12;
function resolveActorWorldCollision(
  areaId: AreaId,
  rawX: number,
  rawZ: number,
  actorRadius: number,
  maxRadius: number,
  minPondNorm: number,
  decorations: DecorationRecord[],
  outPos: { x: number; z: number },
  gardenHouseDoorOpen = false,
  gardenHouseFloor: 'ground' | 'attic' = 'ground',
  actorY?: number,
  allowWater = false,
  prevPos?: { x: number; z: number },
): void {
  const step = (tx: number, tz: number) =>
    resolveActorStep(
      areaId, tx, tz, actorRadius, maxRadius, minPondNorm, decorations,
      outPos, gardenHouseDoorOpen, gardenHouseFloor, actorY, allowWater,
    );
  if (!prevPos) {
    step(rawX, rawZ);
    return;
  }
  let curX = prevPos.x;
  let curZ = prevPos.z;
  // Maximal 16 Teilschritte (1,92 m) – mehr ist kein Frame-Schritt,
  // sondern ein Teleport, der ohne prevPos aufgerufen wird.
  for (let i = 0; i < 16; i++) {
    const dx = rawX - curX;
    const dz = rawZ - curZ;
    const dist = Math.hypot(dx, dz);
    if (dist <= MAX_COLLISION_SUBSTEP) {
      step(rawX, rawZ);
      return;
    }
    step(
      curX + (dx / dist) * MAX_COLLISION_SUBSTEP,
      curZ + (dz / dist) * MAX_COLLISION_SUBSTEP,
    );
    // Aufgelöste Position ist Start des nächsten Teilschritts
    // (Gleiten an Wänden); bei frontaler Blockade bleibt sie stehen
    // und das ferne Ziel wird nie direkt aufgelöst (kein Tunneln).
    if (Math.hypot(outPos.x - curX, outPos.z - curZ) < 1e-6) return;
    curX = outPos.x;
    curZ = outPos.z;
  }
}

/** Statische Kreis-Collider einer Area (Audit/Ball-Physik/Doku). */
export function getAreaStaticCircleColliders(
  areaId: AreaId,
): readonly CircleCollider[] {
  return getStaticAreaCircles(areaId);
}

export function resolveCharacterWorldCollision(
  areaId: AreaId,
  rawX: number,
  rawZ: number,
  decorations: DecorationRecord[],
  outPos: { x: number; z: number },
  gardenHouseDoorOpen = false,
  gardenHouseFloor: 'ground' | 'attic' = 'ground',
  actorY?: number,
  prevPos?: { x: number; z: number },
): void {
  resolveActorWorldCollision(
    areaId,
    rawX,
    rawZ,
    CHARACTER_COLLIDER_RADIUS,
    getCharacterMaxRadius(areaId),
    1.04,
    decorations,
    outPos,
    gardenHouseDoorOpen,
    gardenHouseFloor,
    actorY,
    false,
    prevPos,
  );
}

export function resolvePetWorldCollision(
  areaId: AreaId,
  rawX: number,
  rawZ: number,
  petRadius: number,
  allowShallowPondRim: boolean,
  decorations: DecorationRecord[],
  outPos: { x: number; z: number },
  gardenHouseDoorOpen = false,
  allowWater = false,
  prevPos?: { x: number; z: number },
): void {
  const maxRadius = Math.max(7.2, getCharacterMaxRadius(areaId) - 0.35);
  // Swimming pets (ducks) may enter the pond, brook channel and pool;
  // everyone else is kept on land / the shallow rim as before.
  const minPondNorm = allowWater ? 0 : allowShallowPondRim ? 0.62 : 1.04;
  resolveActorWorldCollision(
    areaId,
    rawX,
    rawZ,
    petRadius,
    maxRadius,
    minPondNorm,
    decorations,
    outPos,
    gardenHouseDoorOpen,
    'ground',
    undefined,
    allowWater,
    prevPos,
  );
}

const OBSTRUCTION_SAMPLE_STEPS = 12;
const INDOOR_OBSTRUCTION_SAMPLE_STEPS = 28;

function pointInsideCameraBox(
  wx: number,
  wy: number,
  wz: number,
  box: HouseCameraBoxCollider,
  baseGroundY: number,
  pad = 0.16,
): boolean {
  const minY = baseGroundY + box.minLocalY - pad * 0.5;
  const maxY = baseGroundY + box.maxLocalY + pad * 0.5;
  if (wy < minY || wy > maxY) return false;

  const cos = Math.cos(box.rotY);
  const sin = Math.sin(box.rotY);
  const relX = wx - box.x;
  const relZ = wz - box.z;
  const localX = relX * cos - relZ * sin;
  const localZ = relX * sin + relZ * cos;

  const extra = box.padding ?? pad;
  return (
    Math.abs(localX) <= box.halfWidth + extra &&
    Math.abs(localZ) <= box.halfDepth + extra
  );
}

/**
 * Computes the maximum safe normalized fraction [0..1] along the segment from
 * `target` (character anchor) to `desiredCam` so solid terrain ridges, tree trunks,
 * interior walls/furniture, roofs, or conservatory glass do not sit between camera and character.
 */
export function resolveCameraObstructionFraction(
  areaId: AreaId,
  target: THREE.Vector3,
  desiredCam: THREE.Vector3,
  gardenHouseFloor: 'ground' | 'attic' = 'ground',
): number {
  const totalDist = target.distanceTo(desiredCam);
  if (totalDist < 0.05) return 1;

  const targetInsideHouse =
    areaId === 'first-meadow' && isInsideGardenHouse(target.x, target.z, 0.06);
  const minSafeDist = targetInsideHouse ? 0.72 : 1.75;
  const minSafeFraction = Math.min(0.95, minSafeDist / totalDist);
  const steps =
    targetInsideHouse || areaId === 'greenhouse'
      ? INDOOR_OBSTRUCTION_SAMPLE_STEPS
      : OBSTRUCTION_SAMPLE_STEPS;

  const houseGroundY = targetInsideHouse
    ? getFirstMeadowHeight(GARDEN_HOUSE_CENTER.x, GARDEN_HOUSE_CENTER.z) - 0.04
    : 0;
  const indoorBoxes =
    gardenHouseFloor === 'attic'
      ? GARDEN_HOUSE_ATTIC_CAMERA_BOXES
      : GARDEN_HOUSE_GROUND_CAMERA_BOXES;

  const staticCircles = getStaticAreaCircles(areaId);
  let bestFraction = 1.0;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (t <= minSafeFraction) continue;

    const sx = THREE.MathUtils.lerp(target.x, desiredCam.x, t);
    const sy = THREE.MathUtils.lerp(target.y, desiredCam.y, t);
    const sz = THREE.MathUtils.lerp(target.z, desiredCam.z, t);

    // A. Inside Garden House: enforce perimeter walls, floor/ceiling/sloped-roof bounds, partitions & furniture
    if (targetInsideHouse) {
      const lx = sx - GARDEN_HOUSE_CENTER.x;
      const lz = sz - GARDEN_HOUSE_CENTER.z;
      const wallLimitX =
        gardenHouseFloor === 'attic'
          ? 1.48
          : GARDEN_HOUSE_INTERIOR_HALF_W - 0.18;
      const wallLimitZ = GARDEN_HOUSE_INTERIOR_HALF_D - 0.18;

      if (Math.abs(lx) > wallLimitX || Math.abs(lz) > wallLimitZ) {
        bestFraction = Math.min(bestFraction, Math.max(minSafeFraction, t - 0.045));
        continue;
      }

      const { minY, maxY } = getGardenHouseCameraFloorRange(
        sx,
        houseGroundY,
        gardenHouseFloor,
      );
      if (sy < minY || sy > maxY) {
        bestFraction = Math.min(bestFraction, Math.max(minSafeFraction, t - 0.045));
        continue;
      }

      let hitBox = false;
      for (let b = 0; b < indoorBoxes.length; b++) {
        if (pointInsideCameraBox(sx, sy, sz, indoorBoxes[b], houseGroundY, 0.14)) {
          hitBox = true;
          break;
        }
      }
      if (hitBox) {
        bestFraction = Math.min(bestFraction, Math.max(minSafeFraction, t - 0.045));
        continue;
      }
      continue;
    }

    // 1. Terrain crest check
    const terrainY = getAreaHeight(areaId, sx, sz);
    if (sy < terrainY + 0.42) {
      bestFraction = Math.min(bestFraction, Math.max(minSafeFraction, t - 0.08));
      continue;
    }

    // 2. Greenhouse octagonal glass wall & curved glass dome roof
    if (areaId === 'greenhouse') {
      const radial = Math.hypot(sx, sz);
      const domeRoofY =
        3.56 + 0.29 * Math.sqrt(Math.max(0, 8.2 * 8.2 - radial * radial));
      if (radial > 7.72 || sy > domeRoofY - 0.22) {
        bestFraction = Math.min(bestFraction, Math.max(minSafeFraction, t - 0.055));
        continue;
      }
    }

    // 2b. Garden house exterior volume on First Meadow
    if (areaId === 'first-meadow') {
      if (
        Math.abs(sx - GARDEN_HOUSE_CENTER.x) < GARDEN_HOUSE_HALF_W + 0.22 &&
        Math.abs(sz - GARDEN_HOUSE_CENTER.z) < GARDEN_HOUSE_HALF_D + 0.14 &&
        sy < terrainY + 4.7
      ) {
        bestFraction = Math.min(bestFraction, Math.max(minSafeFraction, t - 0.1));
        continue;
      }
    }

    // 3. Tall static trunks / pillars / stones
    for (let cIdx = 0; cIdx < staticCircles.length; cIdx++) {
      const c = staticCircles[cIdx];
      const maxH = c.height ?? 1.2;
      if (maxH < 1.1) continue;
      const baseTerrain = getAreaHeight(areaId, c.x, c.z);
      if (sy > baseTerrain + maxH) continue;

      const d = Math.hypot(sx - c.x, sz - c.z);
      if (d < c.radius + 0.28) {
        bestFraction = Math.min(bestFraction, Math.max(minSafeFraction, t - 0.09));
        break;
      }
    }
  }

  return THREE.MathUtils.clamp(bestFraction, minSafeFraction, 1.0);
}

const _probeCam = new THREE.Vector3();

/**
 * Picks a comfortable, unobstructed indoor camera position inside the Garden House
 * that avoids partition walls, furniture, and sloped eaves when entering or changing floors.
 */
export function findBestIndoorGardenHouseCameraPose(
  target: THREE.Vector3,
  characterYaw: number,
  baseGroundY: number,
  floorLevel: 'ground' | 'attic',
  outPos: THREE.Vector3,
): void {
  const desiredDist = floorLevel === 'attic' ? 1.72 : 2.15;
  const baseHeightOffset = floorLevel === 'attic' ? 0.44 : 0.62;
  const yawOffsets = [0, 0.55, -0.55, 1.1, -1.1, Math.PI * 0.5, -Math.PI * 0.5];

  let bestScore = -1;
  outPos.set(
    GARDEN_HOUSE_CENTER.x + (floorLevel === 'attic' ? 0.1 : -0.35),
    target.y + baseHeightOffset,
    GARDEN_HOUSE_CENTER.z + 1.45,
  );

  for (let i = 0; i < yawOffsets.length; i++) {
    const angle = characterYaw + yawOffsets[i];
    _probeCam.set(
      target.x - Math.sin(angle) * desiredDist,
      target.y + baseHeightOffset,
      target.z - Math.cos(angle) * desiredDist,
    );
    const { minY, maxY } = getGardenHouseCameraFloorRange(
      _probeCam.x,
      baseGroundY,
      floorLevel,
    );
    _probeCam.y = THREE.MathUtils.clamp(_probeCam.y, minY, maxY);

    const frac = resolveCameraObstructionFraction(
      'first-meadow',
      target,
      _probeCam,
      floorLevel,
    );
    const unobstructedDist = target.distanceTo(_probeCam) * frac;
    const ridgeBias =
      floorLevel === 'attic'
        ? Math.abs(_probeCam.x - GARDEN_HOUSE_CENTER.x) * 0.34
        : 0;
    // Slightly prefer angles closer to behind the character & central roof ridge if clearance is sufficient
    const score = unobstructedDist - Math.abs(yawOffsets[i]) * 0.22 - ridgeBias;
    if (score > bestScore) {
      bestScore = score;
      outPos.lerpVectors(target, _probeCam, frac);
    }
  }
}
