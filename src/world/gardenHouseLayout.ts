import * as THREE from 'three';

export interface HouseOrientedBoxCollider {
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
  rotY: number;
}

export const GARDEN_HOUSE_CENTER = { x: -9.15, z: -6.75 };
export const GARDEN_HOUSE_HALF_W = 2.55;
export const GARDEN_HOUSE_HALF_D = 2.15;
export const GARDEN_HOUSE_WALL_THICKNESS = 0.14;
export const GARDEN_HOUSE_WALL_HEIGHT = 2.48;
export const GARDEN_HOUSE_FLOOR_LOCAL_Y = 0.36;
export const GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y = GARDEN_HOUSE_FLOOR_LOCAL_Y + 2.28; // 2.64

export const GARDEN_HOUSE_INTERIOR_HALF_W =
  GARDEN_HOUSE_HALF_W - GARDEN_HOUSE_WALL_THICKNESS; // 2.41
export const GARDEN_HOUSE_INTERIOR_HALF_D =
  GARDEN_HOUSE_HALF_D - GARDEN_HOUSE_WALL_THICKNESS; // 2.01

// Walkable bounds inside the cozy attic loft under the pitched roof
export const GARDEN_HOUSE_ATTIC_HALF_W = 1.48;
export const GARDEN_HOUSE_ATTIC_HALF_D = 1.88;

// South doorway opening aligned with the west foyer
export const GARDEN_HOUSE_DOOR_LOCAL_X = -1.3;
export const GARDEN_HOUSE_DOOR_HALF_WIDTH = 0.49; // 0.98m clear opening
export const GARDEN_HOUSE_DOOR_HEIGHT = 1.72;

export const GARDEN_HOUSE_DOOR_WORLD_X =
  GARDEN_HOUSE_CENTER.x + GARDEN_HOUSE_DOOR_LOCAL_X;
export const GARDEN_HOUSE_DOOR_WORLD_Z =
  GARDEN_HOUSE_CENTER.z + (GARDEN_HOUSE_HALF_D - GARDEN_HOUSE_WALL_THICKNESS / 2);

function localToWorldObb(
  localX: number,
  localZ: number,
  halfWidth: number,
  halfDepth: number,
  rotY = 0,
): HouseOrientedBoxCollider {
  return {
    x: GARDEN_HOUSE_CENTER.x + localX,
    z: GARDEN_HOUSE_CENTER.z + localZ,
    halfWidth,
    halfDepth,
    rotY,
  };
}

// Five outer perimeter walls + 3 open interior partition walls creating 4 cozy zones
const wallCenterOffsetW = GARDEN_HOUSE_HALF_W - GARDEN_HOUSE_WALL_THICKNESS / 2; // 2.48
const wallCenterOffsetD = GARDEN_HOUSE_HALF_D - GARDEN_HOUSE_WALL_THICKNESS / 2; // 2.08

const doorLeftEdge = GARDEN_HOUSE_DOOR_LOCAL_X - GARDEN_HOUSE_DOOR_HALF_WIDTH; // -1.79
const doorRightEdge = GARDEN_HOUSE_DOOR_LOCAL_X + GARDEN_HOUSE_DOOR_HALF_WIDTH; // -0.81
const southLeftLen = doorLeftEdge - -GARDEN_HOUSE_HALF_W; // 0.76
const southRightLen = GARDEN_HOUSE_HALF_W - doorRightEdge; // 3.36

export const GARDEN_HOUSE_WALL_OBBS: HouseOrientedBoxCollider[] = [
  // North wall
  localToWorldObb(
    0,
    -wallCenterOffsetD,
    GARDEN_HOUSE_HALF_W,
    GARDEN_HOUSE_WALL_THICKNESS / 2,
  ),
  // West wall
  localToWorldObb(
    -wallCenterOffsetW,
    0,
    GARDEN_HOUSE_WALL_THICKNESS / 2,
    GARDEN_HOUSE_HALF_D,
  ),
  // East wall
  localToWorldObb(
    wallCenterOffsetW,
    0,
    GARDEN_HOUSE_WALL_THICKNESS / 2,
    GARDEN_HOUSE_HALF_D,
  ),
  // South-west wall (left of doorway)
  localToWorldObb(
    -GARDEN_HOUSE_HALF_W + southLeftLen / 2,
    wallCenterOffsetD,
    southLeftLen / 2,
    GARDEN_HOUSE_WALL_THICKNESS / 2,
  ),
  // South-east wall (right of doorway)
  localToWorldObb(
    doorRightEdge + southRightLen / 2,
    wallCenterOffsetD,
    southRightLen / 2,
    GARDEN_HOUSE_WALL_THICKNESS / 2,
  ),
  // Interior partition: North-center timber divider (leaves wide 2.4m central archway)
  localToWorldObb(0.08, -1.58, 0.06, 0.43),
  // Interior partition: South-center timber divider
  localToWorldObb(0.08, 1.63, 0.06, 0.38),
  // Interior divider between Study (NE) and Sunroom (SE)
  localToWorldObb(1.805, 0.06, 0.605, 0.06),
];

export const GARDEN_HOUSE_DOOR_OBB: HouseOrientedBoxCollider = localToWorldObb(
  GARDEN_HOUSE_DOOR_LOCAL_X,
  wallCenterOffsetD,
  GARDEN_HOUSE_DOOR_HALF_WIDTH,
  0.06,
);

export const GARDEN_HOUSE_FURNITURE_OBBS: HouseOrientedBoxCollider[] = [
  // West Wing – Wohn- & Schlafzimmer
  // 1. Cozy timber bed / daybed in NW corner
  localToWorldObb(-1.72, -1.32, 0.58, 0.38, 0),
  // 2. Bedside table with lantern lamp
  localToWorldObb(-0.92, -1.72, 0.2, 0.2, 0),
  // 3. Stone hearth fireplace along North-West wall
  localToWorldObb(-0.44, -1.78, 0.36, 0.22, 0),
  // 4. Armchair & round tea table in living room
  localToWorldObb(-1.92, 0.18, 0.34, 0.34, 0.32),
  localToWorldObb(-1.18, 0.12, 0.28, 0.24, 0),

  // South-West Wing – Eingang & Haustierecke
  // 5. Braided pet cushion & water bowl
  localToWorldObb(-2.06, 1.05, 0.28, 0.3, 0),
  // 6. Coat stand east of the door (outside the door swing radius;
  // mirrored in placementGeometry GARDEN_HOUSE_COAT_STAND_LOCAL)
  localToWorldObb(-0.52, 1.8, 0.24, 0.22, 0),

  // North-East Wing – Arbeits- & Lesezimmer
  // 7. Wooden attic ladder base
  localToWorldObb(0.36, -1.62, 0.24, 0.26, 0),
  // 8. Tall bookshelf along North-East wall
  localToWorldObb(1.22, -1.82, 0.52, 0.17, 0),
  // 9. Study desk along East wall
  localToWorldObb(1.86, -0.92, 0.34, 0.52, 0),

  // South-East Wing – Pflanzenzimmer & Gestaltungs-Ecke
  // 10. Interior customizer easel / design board
  localToWorldObb(0.48, 1.68, 0.24, 0.18, 0),
  // 11. Large sunny plant bench along South window
  localToWorldObb(1.52, 1.7, 0.68, 0.26, 0),
  // 12. Wooden storage chest & tea cart along East wall
  localToWorldObb(2.12, 0.78, 0.24, 0.42, 0),
];

export const GARDEN_HOUSE_ATTIC_OBBS: HouseOrientedBoxCollider[] = [
  // Keepsake trunk on West side of attic
  localToWorldObb(-0.98, -1.15, 0.34, 0.24, 0.12),
  // Reading cushion nest near South gable window
  localToWorldObb(-0.85, 1.05, 0.42, 0.38, 0.2),
  // Attic telescope tripod near South-East gable
  localToWorldObb(0.75, 1.18, 0.22, 0.22, 0),
  // Gramophone / music crate on East side
  localToWorldObb(1.02, -0.82, 0.28, 0.28, -0.15),
];

export const GARDEN_HOUSE_ZONE_SPOTS = {
  rest: {
    x: GARDEN_HOUSE_CENTER.x - 1.72,
    z: GARDEN_HOUSE_CENTER.z - 0.85,
  },
  fireplace: {
    x: GARDEN_HOUSE_CENTER.x - 0.44,
    z: GARDEN_HOUSE_CENTER.z - 1.38,
  },
  photoWall: {
    x: GARDEN_HOUSE_CENTER.x - 1.52,
    z: GARDEN_HOUSE_CENTER.z - 1.8,
  },
  desk: {
    x: GARDEN_HOUSE_CENTER.x + 1.35,
    z: GARDEN_HOUSE_CENTER.z - 0.92,
  },
  storage: {
    x: GARDEN_HOUSE_CENTER.x + 1.72,
    z: GARDEN_HOUSE_CENTER.z + 0.78,
  },
  plantRoom: {
    x: GARDEN_HOUSE_CENTER.x + 1.52,
    z: GARDEN_HOUSE_CENTER.z + 1.24,
  },
  customizer: {
    x: GARDEN_HOUSE_CENTER.x + 0.48,
    z: GARDEN_HOUSE_CENTER.z + 1.24,
  },
  atticLadder: {
    x: GARDEN_HOUSE_CENTER.x + 0.36,
    z: GARDEN_HOUSE_CENTER.z - 1.16,
  },
  atticHatch: {
    x: GARDEN_HOUSE_CENTER.x + 0.36,
    z: GARDEN_HOUSE_CENTER.z - 1.05,
  },
  atticTrunk: {
    x: GARDEN_HOUSE_CENTER.x - 0.88,
    z: GARDEN_HOUSE_CENTER.z - 0.78,
  },
  atticTelescope: {
    x: GARDEN_HOUSE_CENTER.x + 0.65,
    z: GARDEN_HOUSE_CENTER.z + 0.88,
  },
  petCorner: {
    x: GARDEN_HOUSE_CENTER.x - 1.68,
    z: GARDEN_HOUSE_CENTER.z + 1.05,
  },
} as const;

export interface HouseCameraBoxCollider {
  x: number;
  z: number;
  halfWidth: number;
  halfDepth: number;
  rotY: number;
  minLocalY: number;
  maxLocalY: number;
  padding?: number;
}

export const GARDEN_HOUSE_ROOF_PITCH = Math.PI / 4.75;

// Sichtbare Konstruktionsmaße (Paket C): Dachüberstände und Sockel, an
// denen Ziegelreihen, Sparrenköpfe, Rinnen und Fachwerk ausgerichtet sind.
// Rein visuell — Kollisionen/Wegflächen bleiben unverändert.
export const GARDEN_HOUSE_EAVE_OVERHANG_X = 0.3;
export const GARDEN_HOUSE_GABLE_OVERHANG_Z = 0.26;
export const GARDEN_HOUSE_ROOF_THICKNESS = 0.14;
export const GARDEN_HOUSE_PLINTH_TOP_LOCAL_Y = 0.36;
export const GARDEN_HOUSE_PORCH_RAIL_HEIGHT = 0.62;
const ROOF_TAN_PITCH = Math.tan(GARDEN_HOUSE_ROOF_PITCH);

function getGardenHouseRoofUndersideLocalY(worldX: number): number {
  const lx = Math.abs(worldX - GARDEN_HOUSE_CENTER.x);
  const span = Math.max(0, GARDEN_HOUSE_HALF_W - lx);
  return GARDEN_HOUSE_FLOOR_LOCAL_Y + GARDEN_HOUSE_WALL_HEIGHT + span * ROOF_TAN_PITCH;
}

export function getGardenHouseCameraFloorRange(
  worldX: number,
  baseGroundY: number,
  floorLevel: 'ground' | 'attic',
): { minY: number; maxY: number } {
  if (floorLevel === 'attic') {
    const floorWorldY = baseGroundY + GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y;
    const roofWorldY = baseGroundY + getGardenHouseRoofUndersideLocalY(worldX);
    return {
      minY: floorWorldY + 0.36,
      maxY: Math.max(floorWorldY + 0.72, roofWorldY - 0.18),
    };
  }

  const floorWorldY = baseGroundY + GARDEN_HOUSE_FLOOR_LOCAL_Y;
  const ceilingWorldY = baseGroundY + GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y - 0.06;
  return {
    minY: floorWorldY + 0.38,
    maxY: ceilingWorldY - 0.22,
  };
}

export function clampCameraInsideGardenHouse(
  cam: THREE.Vector3,
  baseGroundY: number,
  floorLevel: 'ground' | 'attic',
): void {
  const wallMargin = 0.2;
  let maxHalfW = GARDEN_HOUSE_INTERIOR_HALF_W - wallMargin;
  const maxHalfD = GARDEN_HOUSE_INTERIOR_HALF_D - wallMargin;

  if (floorLevel === 'attic') {
    // Keep camera inside attic zone where roof clearance is high enough to avoid head/ceiling clipping
    maxHalfW = Math.min(maxHalfW, 1.48);
  }

  cam.x = THREE.MathUtils.clamp(
    cam.x,
    GARDEN_HOUSE_CENTER.x - maxHalfW,
    GARDEN_HOUSE_CENTER.x + maxHalfW,
  );
  cam.z = THREE.MathUtils.clamp(
    cam.z,
    GARDEN_HOUSE_CENTER.z - maxHalfD,
    GARDEN_HOUSE_CENTER.z + maxHalfD,
  );

  const { minY, maxY } = getGardenHouseCameraFloorRange(
    cam.x,
    baseGroundY,
    floorLevel,
  );
  cam.y = THREE.MathUtils.clamp(cam.y, minY, maxY);
}

const groundWallTopLocalY = GARDEN_HOUSE_FLOOR_LOCAL_Y + GARDEN_HOUSE_WALL_HEIGHT;

export const GARDEN_HOUSE_GROUND_CAMERA_BOXES: HouseCameraBoxCollider[] = [
  // Interior partitions & overhead archway beam
  {
    ...localToWorldObb(0.08, -1.58, 0.07, 0.44),
    minLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y,
    maxLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y + 1.88,
  },
  {
    ...localToWorldObb(0.08, 1.63, 0.07, 0.39),
    minLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y,
    maxLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y + 1.88,
  },
  {
    ...localToWorldObb(0.08, 0.05, 0.08, 1.24),
    minLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y + 2.15,
    maxLocalY: groundWallTopLocalY,
  },
  {
    ...localToWorldObb(1.805, 0.06, 0.61, 0.08),
    minLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y,
    maxLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y + 1.12,
  },
  // Tall & bulky ground-floor furniture that camera should never clip through
  {
    ...localToWorldObb(-1.72, -1.32, 0.58, 0.38),
    minLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y,
    maxLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.84,
  },
  {
    ...localToWorldObb(-0.44, -1.78, 0.38, 0.24),
    minLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y,
    maxLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y + 1.25,
  },
  {
    ...localToWorldObb(1.22, -1.82, 0.52, 0.18),
    minLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y,
    maxLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y + 1.72,
  },
  {
    ...localToWorldObb(1.86, -0.92, 0.34, 0.54),
    minLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y,
    maxLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.96,
  },
  {
    ...localToWorldObb(-0.52, 1.8, 0.22, 0.22),
    minLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y,
    maxLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y + 1.56,
  },
  {
    ...localToWorldObb(2.12, 0.78, 0.25, 0.42),
    minLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y,
    maxLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.56,
  },
  {
    ...localToWorldObb(1.52, 1.7, 0.68, 0.28),
    minLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y,
    maxLocalY: GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.82,
  },
];

export const GARDEN_HOUSE_ATTIC_CAMERA_BOXES: HouseCameraBoxCollider[] = [
  // Attic trunk, gramophone & chimney shaft along North wall
  {
    ...localToWorldObb(-0.98, -1.15, 0.35, 0.25, 0.12),
    minLocalY: GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y,
    maxLocalY: GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y + 0.54,
  },
  {
    ...localToWorldObb(1.02, -0.82, 0.26, 0.26, -0.15),
    minLocalY: GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y,
    maxLocalY: GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y + 0.72,
  },
  {
    ...localToWorldObb(-0.44, -1.76, 0.26, 0.26),
    minLocalY: GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y,
    maxLocalY: GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y + 2.2,
  },
  {
    ...localToWorldObb(0.75, 1.18, 0.22, 0.22),
    minLocalY: GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y,
    maxLocalY: GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y + 0.92,
  },
];

export function isInsideGardenHouse(
  worldX: number,
  worldZ: number,
  margin = 0.04,
): boolean {
  const lx = worldX - GARDEN_HOUSE_CENTER.x;
  const lz = worldZ - GARDEN_HOUSE_CENTER.z;
  return (
    Math.abs(lx) <= GARDEN_HOUSE_INTERIOR_HALF_W + margin &&
    Math.abs(lz) <= GARDEN_HOUSE_INTERIOR_HALF_D + margin
  );
}

export function isOnGardenHousePorchOrInside(
  worldX: number,
  worldZ: number,
): boolean {
  const lx = worldX - GARDEN_HOUSE_CENTER.x;
  const lz = worldZ - GARDEN_HOUSE_CENTER.z;
  if (
    Math.abs(lx) <= GARDEN_HOUSE_HALF_W + 0.12 &&
    Math.abs(lz) <= GARDEN_HOUSE_HALF_D + 0.12
  ) {
    return true;
  }
  // Porch deck + steps on south entrance
  return (
    lx >= -2.28 &&
    lx <= -0.32 &&
    lz >= GARDEN_HOUSE_HALF_D &&
    lz <= GARDEN_HOUSE_HALF_D + 1.25
  );
}

export function getGardenHouseWalkSurfaceHeight(
  worldX: number,
  worldZ: number,
  terrainY: number,
  baseGroundY: number,
  floorLevel: 'ground' | 'attic' = 'ground',
): number {
  const lx = worldX - GARDEN_HOUSE_CENTER.x;
  const lz = worldZ - GARDEN_HOUSE_CENTER.z;

  if (floorLevel === 'attic') {
    return baseGroundY + GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y;
  }

  const floorWorldY = baseGroundY + GARDEN_HOUSE_FLOOR_LOCAL_Y;

  // Inside cottage footprint
  if (
    Math.abs(lx) <= GARDEN_HOUSE_HALF_W + 0.05 &&
    Math.abs(lz) <= GARDEN_HOUSE_HALF_D + 0.05
  ) {
    return Math.max(terrainY, floorWorldY);
  }

  // Porch deck directly outside the south door
  if (
    lx >= -2.2 &&
    lx <= -0.4 &&
    lz >= GARDEN_HOUSE_HALF_D &&
    lz <= GARDEN_HOUSE_HALF_D + 0.62
  ) {
    return Math.max(terrainY, floorWorldY);
  }

  // Porch steps gently ramping down to the meadow
  if (
    lx >= -2.08 &&
    lx <= -0.52 &&
    lz > GARDEN_HOUSE_HALF_D + 0.62 &&
    lz <= GARDEN_HOUSE_HALF_D + 1.24
  ) {
    const t = THREE.MathUtils.clamp(
      (GARDEN_HOUSE_HALF_D + 1.24 - lz) / 0.62,
      0,
      1,
    );
    const rampY = THREE.MathUtils.lerp(terrainY, floorWorldY, t);
    return Math.max(terrainY, rampY);
  }

  return terrainY;
}

/**
 * Interior-Sichtbarkeits-Gate für das Low-End-Profil (Paket A):
 * Das Interior (136 Meshes, 113 Caster) war unbedingt gemountet
 * und wurde auch aus der Ferne gezeichnet/gecastert, obwohl man
 * von draußen durch die Fenster praktisch nichts davon sieht.
 * Im Low-Tier wird die Interior-Gruppe unsichtbar, wenn die
 * Spielfigur draußen ist UND die Kamera weit vom Haus steht.
 * Nah am Haus oder drinnen bleibt alles wie bisher (Fenster-
 * blicke, Dollhouse-Cutaway, Interaktionen). Hysterese
 * (einblenden < 11 m, ausblenden > 13 m) gegen Flackern an der
 * Schwelle. High/Medium: immer sichtbar (unverändert).
 * Unsichtbare Interior-Lichter kompensiert der Lichtpool.
 */
export const HOUSE_INTERIOR_SHOW_DISTANCE_M = 11;
export const HOUSE_INTERIOR_HIDE_DISTANCE_M = 13;

export function resolveHouseInteriorVisible(options: {
  lowTier: boolean;
  playerInside: boolean;
  cameraDistanceM: number;
  wasVisible: boolean;
}): boolean {
  if (!options.lowTier || options.playerInside) return true;
  if (options.wasVisible) {
    return options.cameraDistanceM <= HOUSE_INTERIOR_HIDE_DISTANCE_M;
  }
  return options.cameraDistanceM < HOUSE_INTERIOR_SHOW_DISTANCE_M;
}
