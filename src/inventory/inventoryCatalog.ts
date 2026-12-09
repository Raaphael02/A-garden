import { getGrowthStage } from '../growth/growthEngine';
import type { PlantInstanceRecord } from '../storage/saveSchema';

export type ResourceId =
  | 'dewdrop'
  | 'pollen'
  | 'sunbeam'
  | 'herb-resin'
  | 'meadow-honey'
  | 'hemp-paper';

export interface ResourceDefinition {
  id: ResourceId;
  name: string;
  description: string;
  color: string;
  isBotanicalIngredient?: boolean;
}

export const RESOURCE_LIST: ResourceDefinition[] = [
  {
    id: 'dewdrop',
    name: 'Morgentau',
    description: 'Sammelt sich beim Gießen frischer Pflanzen.',
    color: '#7ac5d6',
  },
  {
    id: 'pollen',
    name: 'Blütenstaub',
    description: 'Schwebt bei jeder Samenernte von offenen Blüten.',
    color: '#ecc862',
  },
  {
    id: 'sunbeam',
    name: 'Sonnenschimmer',
    description: 'Kleine Lichtgeschenke für erreichte Entdeckungen.',
    color: '#f2a96e',
  },
  {
    id: 'herb-resin',
    name: 'Kräuterharz',
    description: 'Aromatisches Harz von reifen Kräuterblüten und Sammelstellen.',
    color: '#7da868',
    isBotanicalIngredient: true,
  },
  {
    id: 'meadow-honey',
    name: 'Wiesenhonig',
    description: 'Goldener Blütenhonig zum Backen feiner Garten-Leckereien.',
    color: '#e5a943',
    isBotanicalIngredient: true,
  },
  {
    id: 'hemp-paper',
    name: 'Blütenpapier & Gewürz',
    description: 'Feines Naturpapier und Vanillegewürz für Kräuter-Handwerk.',
    color: '#d9c59a',
    isBotanicalIngredient: true,
  },
];

export function getResourceInventoryKey(resourceId: ResourceId): string {
  return `res:${resourceId}`;
}

export function getCutFlowerInventoryKey(speciesId: string): string {
  return `cut:${speciesId}`;
}

export function getCraftedItemInventoryKey(craftId: string): string {
  return `craft:${craftId}`;
}

export const HARVEST_COOLDOWN_MS = 45_000;

export function canHarvestPlantSeeds(
  plant: PlantInstanceRecord,
  now = Date.now(),
): boolean {
  if (getGrowthStage(plant.growthProgress) !== 'bloom') {
    return false;
  }
  if (!plant.lastHarvestedAt) return true;
  return now - plant.lastHarvestedAt >= HARVEST_COOLDOWN_MS;
}

export function getHarvestCooldownRemainingSec(
  plant: PlantInstanceRecord,
  now = Date.now(),
): number {
  if (!plant.lastHarvestedAt) return 0;
  const remaining = HARVEST_COOLDOWN_MS - (now - plant.lastHarvestedAt);
  return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
}

export interface SeedExchangeRecipe {
  speciesId: string;
  seedAmount: number;
  costs: Partial<Record<ResourceId, number>>;
}

export const SEED_EXCHANGE_RECIPES: SeedExchangeRecipe[] = [
  {
    speciesId: 'meadow-daisy',
    seedAmount: 2,
    costs: { dewdrop: 2 },
  },
  {
    speciesId: 'sun-tulip',
    seedAmount: 2,
    costs: { dewdrop: 2, pollen: 1 },
  },
  {
    speciesId: 'sky-forget-me-not',
    seedAmount: 2,
    costs: { dewdrop: 2, pollen: 1 },
  },
  {
    speciesId: 'rose-peony',
    seedAmount: 1,
    costs: { dewdrop: 3, pollen: 2 },
  },
  {
    speciesId: 'forest-lavender',
    seedAmount: 2,
    costs: { dewdrop: 2, pollen: 2 },
  },
  {
    speciesId: 'amber-bellflower',
    seedAmount: 1,
    costs: { dewdrop: 2, pollen: 2, sunbeam: 1 },
  },
  {
    speciesId: 'starlight-lotus',
    seedAmount: 1,
    costs: { dewdrop: 3, pollen: 2, sunbeam: 2 },
  },
  {
    speciesId: 'crystal-fern-rose',
    seedAmount: 1,
    costs: { dewdrop: 4, pollen: 3, sunbeam: 2 },
  },
  {
    speciesId: 'emerald-herb',
    seedAmount: 2,
    costs: { dewdrop: 2, pollen: 1 },
  },
  {
    speciesId: 'lavender-haze',
    seedAmount: 2,
    costs: { dewdrop: 2, pollen: 2 },
  },
  {
    speciesId: 'golden-resin-herb',
    seedAmount: 1,
    costs: { dewdrop: 3, pollen: 2, sunbeam: 1 },
  },
];
