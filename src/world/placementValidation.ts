import { getCharacterMaxRadius } from '../character/characterState';
import { getDecorationDefinition } from '../editor/decorationCatalog';
import type {
  AreaId,
  DecorationRecord,
  PlantInstanceRecord,
} from '../storage/saveSchema';
import {
  getNormalizedPondDistance,
  getWhisperingBrookChannelMetrics,
  getWhisperingBrookSteppingStoneMetrics,
  SECRET_GROVE_SPRING_CENTER,
  SECRET_GROVE_SPRING_RADIUS,
  SUNLIT_GLADE_OVERLOOK_CENTER,
  TREEHOUSE_OAK_POS,
  WHISPERING_BROOK_BRIDGE_HALF_LEN,
  WHISPERING_BROOK_BRIDGE_HALF_W,
  getWhisperingBrookBridgeLocal,
  WHISPERING_BROOK_WATERFALL_POOL,
} from './terrainMath';
import {
  GARDEN_HOUSE_CENTER,
  GARDEN_HOUSE_HALF_D,
  GARDEN_HOUSE_HALF_W,
  isOnGardenHousePorchOrInside,
} from './gardenHouseLayout';
import {
  isPointNearFirstMeadowScenicProp,
  MEADOW_HERO_TREE_POS,
} from './props/firstMeadowPropLayout';
import {
  INTERACTIVE_GATHER_SPOTS,
  INTERACTIVE_INSPECTABLES,
  INTERACTIVE_LIGHTS,
  INTERACTIVE_MECHANISMS,
  INTERACTIVE_OPENABLES,
  INTERACTIVE_PICKUPS,
  INTERACTIVE_PLACE_SPOTS,
  INTERACTIVE_SEATS,
} from './props/worldInteractionCatalog';
import {
  distanceToHiddenSidePath,
  getHiddenSidePathDestination,
  getHiddenSidePathProps,
  getHiddenSidePathsForArea,
} from './hiddenSidePaths';

export const PLAYABLE_PLANTING_RADIUS = 44.0;
export const MIN_PLANT_SPACING = 0.58;

function isNearPathCorridor(x: number, z: number): boolean {
  // Main path corridor on First Meadow
  if (x > -3.65 && x < 1.0 && z > -2.4 && z < 9.3) {
    const centerLineX = -1.1 - (z - 2.0) * 0.22;
    if (Math.abs(x - centerLineX) < 0.68) {
      return true;
    }
  }
  // Pond branch corridor on First Meadow
  if (x > -1.1 && x < 2.1 && z > -2.3 && z < 2.2) {
    const diagDist = Math.abs(z - 1.0 + (x - 0.1) * 1.1);
    if (diagDist < 0.62) {
      return true;
    }
  }
  return false;
}

export type PlacementInvalidReason =
  | 'out-of-bounds'
  | 'water'
  | 'prop'
  | 'path'
  | 'crowded';

export interface PlacementCheckResult {
  valid: boolean;
  reason?: PlacementInvalidReason;
}

function checkAreaBasePlacement(
  areaId: AreaId,
  x: number,
  z: number,
  radius: number,
): PlacementCheckResult {
  const maxRadius = getCharacterMaxRadius(areaId) - 1.0;
  const radial = Math.hypot(x, z);
  if (radial > maxRadius) {
    return { valid: false, reason: 'out-of-bounds' };
  }
  if (areaId === 'greenhouse' && radial > 7.4 - radius && radial < 9.15 + radius) {
    return { valid: false, reason: 'prop' };
  }

  if (areaId === 'first-meadow') {
    if (getNormalizedPondDistance(x, z) < 1.16 + radius * 0.15) {
      return { valid: false, reason: 'water' };
    }
    if (Math.hypot(x - -3.85, z - -3.35) < 1.35 + radius) {
      return { valid: false, reason: 'prop' };
    }
    if (
      Math.hypot(x - MEADOW_HERO_TREE_POS.x, z - MEADOW_HERO_TREE_POS.z) <
      1.15 + radius
    ) {
      return { valid: false, reason: 'prop' };
    }
    if (
      isOnGardenHousePorchOrInside(x, z) ||
      (Math.abs(x - GARDEN_HOUSE_CENTER.x) < GARDEN_HOUSE_HALF_W + 0.25 + radius &&
        Math.abs(z - GARDEN_HOUSE_CENTER.z) < GARDEN_HOUSE_HALF_D + 0.25 + radius)
    ) {
      return { valid: false, reason: 'prop' };
    }
    if (isPointNearFirstMeadowScenicProp(x, z, radius)) {
      return { valid: false, reason: 'prop' };
    }
    if (isNearPathCorridor(x, z)) {
      return { valid: false, reason: 'path' };
    }
  } else if (areaId === 'star-garden') {
    if (Math.hypot(x, z) < 2.35 + radius) {
      return { valid: false, reason: 'water' };
    }
    if (Math.hypot(x - -3.3, z - -2.5) < 1.1 + radius) {
      return { valid: false, reason: 'prop' };
    }
    if (
      Math.hypot(x - -6.9, z - -6.9) < 0.9 + radius ||
      Math.hypot(x - 6.9, z - -6.9) < 0.9 + radius ||
      Math.hypot(x - -6.9, z - 6.9) < 0.9 + radius ||
      Math.hypot(x - 6.9, z - 6.9) < 0.9 + radius
    ) {
      return { valid: false, reason: 'prop' };
    }
  } else if (areaId === 'evening-field') {
    if (
      Math.hypot(x - -1.8, z - -3.8) < 0.8 + radius ||
      Math.hypot(x - 1.8, z - -3.8) < 0.8 + radius
    ) {
      return { valid: false, reason: 'prop' };
    }
  } else if (areaId === 'treehouse') {
    if (Math.hypot(x - TREEHOUSE_OAK_POS.x, z - TREEHOUSE_OAK_POS.z) < 1.5 + radius) {
      return { valid: false, reason: 'prop' };
    }
    if (Math.hypot(x - 1.45, z - -0.65) < 0.95 + radius) {
      return { valid: false, reason: 'prop' };
    }
  } else if (areaId === 'secret-grove') {
    if (
      Math.hypot(
        x - SECRET_GROVE_SPRING_CENTER.x,
        z - SECRET_GROVE_SPRING_CENTER.z,
      ) <
      SECRET_GROVE_SPRING_RADIUS + 0.35 + radius
    ) {
      return { valid: false, reason: 'water' };
    }
    if (Math.hypot(x - -3.2, z - -3.6) < 1.1 + radius) {
      return { valid: false, reason: 'prop' };
    }
  } else if (areaId === 'sunlit-glade') {
    if (
      Math.abs(x - SUNLIT_GLADE_OVERLOOK_CENTER.x) < 2.6 + radius &&
      Math.abs(z - SUNLIT_GLADE_OVERLOOK_CENTER.z) < 2.6 + radius
    ) {
      return { valid: false, reason: 'prop' };
    }
  } else if (areaId === 'whispering-brook') {
    const bridgeLocal = getWhisperingBrookBridgeLocal(x, z);
    if (
      Math.abs(bridgeLocal.localX) <
        WHISPERING_BROOK_BRIDGE_HALF_LEN + 0.35 + radius &&
      Math.abs(bridgeLocal.localZ) <
        WHISPERING_BROOK_BRIDGE_HALF_W + 0.35 + radius
    ) {
      return { valid: false, reason: 'path' };
    }
    if (
      Math.hypot(
        x - WHISPERING_BROOK_WATERFALL_POOL.x,
        z - WHISPERING_BROOK_WATERFALL_POOL.z,
      ) <
      3.1 + radius
    ) {
      return { valid: false, reason: 'water' };
    }
    if (getWhisperingBrookChannelMetrics(x, z).distFromCenter < 1.4 + radius) {
      return { valid: false, reason: 'water' };
    }
    if (getWhisperingBrookSteppingStoneMetrics(x, z).distToPath < 0.72 + radius) {
      return { valid: false, reason: 'path' };
    }
  }

  // Versteckte Nebenwege: Pfadkorridor, Ziel-Lichtung und solide
  // Flanken-Props bleiben frei, damit der Weg nicht zugebaut wird.
  for (const spec of getHiddenSidePathsForArea(areaId)) {
    if (distanceToHiddenSidePath(spec, x, z) < spec.halfWidth + 0.15 + radius) {
      return { valid: false, reason: 'path' };
    }
    const dest = getHiddenSidePathDestination(spec);
    if (
      Math.hypot(x - dest.x, z - dest.z) <
      spec.destination.radius + radius
    ) {
      return { valid: false, reason: 'path' };
    }
    for (const prop of getHiddenSidePathProps(spec)) {
      if (prop.colliderRadius <= 0) continue;
      if (
        Math.hypot(x - prop.x, z - prop.z) <
        prop.colliderRadius + 0.2 + radius
      ) {
        return { valid: false, reason: 'prop' };
      }
    }
  }

  // Keep planting and custom decorations clear of themed interactive landmarks & pathways
  for (const light of INTERACTIVE_LIGHTS) {
    if (light.areaId !== areaId || light.insideHouse) continue;
    if (Math.hypot(x - light.x, z - light.z) < 0.55 + radius) {
      return { valid: false, reason: 'prop' };
    }
  }
  for (const openable of INTERACTIVE_OPENABLES) {
    if (openable.areaId !== areaId || openable.insideHouse) continue;
    if (Math.hypot(x - openable.x, z - openable.z) < 0.9 + radius) {
      return { valid: false, reason: 'prop' };
    }
  }
  for (const mech of INTERACTIVE_MECHANISMS) {
    if (mech.areaId !== areaId) continue;
    const minR = (mech.colliderRadius ?? 0.52) + 0.25 + radius;
    if (Math.hypot(x - mech.x, z - mech.z) < minR) {
      return { valid: false, reason: 'prop' };
    }
  }
  for (const seat of INTERACTIVE_SEATS) {
    if (seat.areaId !== areaId) continue;
    if (Math.hypot(x - seat.seatX, z - seat.seatZ) < 0.85 + radius) {
      return { valid: false, reason: 'prop' };
    }
  }
  for (const gather of INTERACTIVE_GATHER_SPOTS) {
    if (gather.areaId !== areaId) continue;
    if (Math.hypot(x - gather.x, z - gather.z) < 0.68 + radius) {
      return { valid: false, reason: 'prop' };
    }
  }
  for (const inspectable of INTERACTIVE_INSPECTABLES) {
    if (inspectable.areaId !== areaId || inspectable.insideHouse) continue;
    const minR = (inspectable.colliderRadius ?? 0.52) + 0.3 + radius;
    if (Math.hypot(x - inspectable.x, z - inspectable.z) < minR) {
      return { valid: false, reason: 'prop' };
    }
  }
  for (const pickup of INTERACTIVE_PICKUPS) {
    if (pickup.areaId !== areaId || pickup.insideHouse) continue;
    if (Math.hypot(x - pickup.defaultX, z - pickup.defaultZ) < 0.45 + radius) {
      return { valid: false, reason: 'prop' };
    }
  }
  for (const spot of INTERACTIVE_PLACE_SPOTS) {
    if (spot.areaId !== areaId || spot.insideHouse) continue;
    if (Math.hypot(x - spot.x, z - spot.z) < 0.5 + radius) {
      return { valid: false, reason: 'prop' };
    }
  }

  return { valid: true };
}

export function checkPlantPlacement(
  x: number,
  z: number,
  existingPlants: PlantInstanceRecord[],
  existingDecorations: DecorationRecord[] = [],
  areaId: AreaId = 'first-meadow',
): PlacementCheckResult {
  const baseCheck = checkAreaBasePlacement(areaId, x, z, 0.1);
  if (!baseCheck.valid) return baseCheck;

  for (const plant of existingPlants) {
    if (plant.areaId !== areaId) continue;
    if (Math.hypot(plant.position[0] - x, plant.position[2] - z) < MIN_PLANT_SPACING) {
      return { valid: false, reason: 'crowded' };
    }
  }

  for (const deco of existingDecorations) {
    if (deco.areaId !== areaId) continue;
    const def = getDecorationDefinition(deco.itemId);
    const minDist = (def?.footprintRadius ?? 0.5) + 0.2;
    if (Math.hypot(deco.position[0] - x, deco.position[2] - z) < minDist) {
      return { valid: false, reason: 'prop' };
    }
  }

  return { valid: true };
}

export function checkDecorationPlacement(
  x: number,
  z: number,
  itemId: string,
  existingDecorations: DecorationRecord[],
  existingPlants: PlantInstanceRecord[],
  ignoreDecorationId?: string,
  areaId: AreaId = 'first-meadow',
): PlacementCheckResult {
  const def = getDecorationDefinition(itemId);
  const radius = def?.footprintRadius ?? 0.5;

  const baseCheck = checkAreaBasePlacement(areaId, x, z, radius);
  if (!baseCheck.valid) return baseCheck;

  for (const deco of existingDecorations) {
    if (deco.areaId !== areaId) continue;
    if (ignoreDecorationId && deco.id === ignoreDecorationId) continue;
    const otherDef = getDecorationDefinition(deco.itemId);
    const minDist = radius + (otherDef?.footprintRadius ?? 0.5) + 0.15;
    if (Math.hypot(deco.position[0] - x, deco.position[2] - z) < minDist) {
      return { valid: false, reason: 'crowded' };
    }
  }

  for (const plant of existingPlants) {
    if (plant.areaId !== areaId) continue;
    if (Math.hypot(plant.position[0] - x, plant.position[2] - z) < radius + 0.22) {
      return { valid: false, reason: 'crowded' };
    }
  }

  return { valid: true };
}
