import { getDecorationInventoryKey } from '../editor/decorationCatalog';
import { getResourceInventoryKey } from '../inventory/inventoryCatalog';
import { PLANT_SPECIES_MAP } from '../plants/plantCatalog';
import type { GardenSaveData, PlantInstanceRecord } from '../storage/saveSchema';
import { getFirstMeadowHeight } from '../world/terrainMath';

export function getSeedInventoryKey(speciesId: string): string {
  return `seed:${speciesId}`;
}

function createStarterPlant(
  id: string,
  speciesId: string,
  x: number,
  z: number,
  rotationY: number,
  growthProgress: number,
  now: number,
): PlantInstanceRecord {
  const species = PLANT_SPECIES_MAP[speciesId];
  const y = getFirstMeadowHeight(x, z);
  return {
    id,
    speciesId,
    areaId: 'first-meadow',
    position: [x, y, z],
    rotationY,
    plantedAt: now,
    lastWateredAt: now,
    moisture: 0.56,
    growthProgress,
    traits: { ...species.defaultTraits },
  };
}

/**
 * Seeds a welcoming initial First Meadow, starter seed pouch, and starter decorations.
 */
export function ensureStarterGardenInitialized(
  save: GardenSaveData,
  now = Date.now(),
): GardenSaveData {
  let updated = save;

  if (!updated.initializedStarter) {
    const starterPlants: PlantInstanceRecord[] =
      updated.plants.length > 0
        ? updated.plants
        : [
            createStarterPlant('starter-forget-1', 'sky-forget-me-not', -2.6, -2.55, 0.4, 1.0, now),
            createStarterPlant('starter-daisy-1', 'meadow-daisy', -1.9, 1.9, 1.2, 0.92, now),
            createStarterPlant('starter-tulip-1', 'sun-tulip', 1.45, 1.35, -0.5, 0.62, now),
          ];

    const nextInventory: Record<string, number> = {
      ...updated.inventory,
      [getSeedInventoryKey('meadow-daisy')]:
        updated.inventory[getSeedInventoryKey('meadow-daisy')] ?? 5,
      [getSeedInventoryKey('sun-tulip')]:
        updated.inventory[getSeedInventoryKey('sun-tulip')] ?? 4,
      [getSeedInventoryKey('sky-forget-me-not')]:
        updated.inventory[getSeedInventoryKey('sky-forget-me-not')] ?? 4,
      [getResourceInventoryKey('dewdrop')]:
        updated.inventory[getResourceInventoryKey('dewdrop')] ?? 3,
      [getResourceInventoryKey('pollen')]:
        updated.inventory[getResourceInventoryKey('pollen')] ?? 1,
      [getResourceInventoryKey('sunbeam')]:
        updated.inventory[getResourceInventoryKey('sunbeam')] ?? 0,
    };

    const discovered = new Set(updated.discoveredSpeciesIds);
    discovered.add('meadow-daisy');
    discovered.add('sun-tulip');
    discovered.add('sky-forget-me-not');

    updated = {
      ...updated,
      initializedStarter: true,
      updatedAt: now,
      plants: starterPlants,
      inventory: nextInventory,
      discoveredSpeciesIds: Array.from(discovered),
    };
  }

  if (!updated.initializedDecorations) {
    updated = {
      ...updated,
      initializedDecorations: true,
      inventory: {
        ...updated.inventory,
        [getDecorationInventoryKey('garden-lantern')]:
          updated.inventory[getDecorationInventoryKey('garden-lantern')] ?? 1,
        [getDecorationInventoryKey('mossy-stone-group')]:
          updated.inventory[getDecorationInventoryKey('mossy-stone-group')] ?? 2,
        [getDecorationInventoryKey('wooden-signpost')]:
          updated.inventory[getDecorationInventoryKey('wooden-signpost')] ?? 1,
        [getDecorationInventoryKey('raised-flower-bed')]:
          updated.inventory[getDecorationInventoryKey('raised-flower-bed')] ?? 1,
      },
    };
  }

  return updated;
}
