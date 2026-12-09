import {
  getResourceInventoryKey,
  RESOURCE_LIST,
  type ResourceId,
} from '../inventory/inventoryCatalog';
import type { AreaId, GardenSaveData } from '../storage/saveSchema';

export interface AreaUnlockRequirement {
  costs?: Partial<Record<ResourceId, number>>;
  minVisitedAreas?: number;
  minUnlockedMemories?: number;
  minPlantsCount?: number;
  secret?: boolean;
  hint?: string;
}

export interface GardenAreaDefinition {
  id: AreaId;
  name: string;
  shortName: string;
  subtitle: string;
  description: string;
  swatchColor: string;
  unlockCosts?: Partial<Record<ResourceId, number>>;
  unlockRequirement?: AreaUnlockRequirement;
  growthMultiplier: number;
}

export const GARDEN_AREAS_LIST: GardenAreaDefinition[] = [
  {
    id: 'first-meadow',
    name: 'Die erste Wiese',
    shortName: 'Erste Wiese',
    subtitle: 'Teich, Bank, Gartenhaus & Wiesenbaum',
    description:
      'Eine helle Lichtung mit kleinem Seerosenteich, gemütlichem Gartenhaus und viel Platz für die ersten Blumen.',
    swatchColor: '#88b366',
    growthMultiplier: 1.0,
  },
  {
    id: 'memory-forest',
    name: 'Der Erinnerungswald',
    shortName: 'Erinnerungswald',
    subtitle: 'Moosige Lichtung unter hohen Bäumen',
    description:
      'Zwischen stillen Baumstämmen und weichem Farnlicht wachsen Blüten besonders behütet.',
    swatchColor: '#5c8a56',
    unlockCosts: { dewdrop: 2, pollen: 1 },
    unlockRequirement: {
      costs: { dewdrop: 2, pollen: 1 },
    },
    growthMultiplier: 1.1,
  },
  {
    id: 'evening-field',
    name: 'Das Abendfeld',
    shortName: 'Abendfeld',
    subtitle: 'Warme Pergola & Lavendelhügel',
    description:
      'Sanfte Hügel mit duftenden Blütenähren und warmen Holzbögen für goldene Abendstunden.',
    swatchColor: '#b7a6d6',
    unlockCosts: { dewdrop: 3, pollen: 2 },
    unlockRequirement: {
      costs: { dewdrop: 3, pollen: 2 },
    },
    growthMultiplier: 1.12,
  },
  {
    id: 'treehouse',
    name: 'Das Baumhaus',
    shortName: 'Baumhaus',
    subtitle: 'Holzterrasse am großen Eichenbaum (+15% Wachstum)',
    description:
      'Über warme Holzstufen hinauf auf eine lauschige Terrasse unter goldenem Laub mit Laternen und Kissen.',
    swatchColor: '#c69358',
    unlockCosts: { dewdrop: 3, sunbeam: 1 },
    unlockRequirement: {
      costs: { dewdrop: 3, sunbeam: 1 },
      minPlantsCount: 4,
      hint: 'Mind. 4 Blumen im Garten',
    },
    growthMultiplier: 1.15,
  },
  {
    id: 'star-garden',
    name: 'Der Sternengarten',
    shortName: 'Sternengarten',
    subtitle: 'Steinterrasse & stiller Mondspiegel',
    description:
      'Ein runder Garten rund um ein stilles Spiegelbecken, in dem schimmernde Kreuzungen besonders leuchten.',
    swatchColor: '#6687a3',
    unlockCosts: { pollen: 2, sunbeam: 1 },
    unlockRequirement: {
      costs: { pollen: 2, sunbeam: 1 },
    },
    growthMultiplier: 1.18,
  },
  {
    id: 'greenhouse',
    name: 'Das Gewächshaus',
    shortName: 'Gewächshaus',
    subtitle: 'Glaskuppel mit warmer Geborgenheit (+35% Wachstum)',
    description:
      'Unter zartem Glas und Schmiedeeisen gedeihen selbst seltene Pfingstrosen und Hybriden schneller.',
    swatchColor: '#98c4b0',
    unlockCosts: { dewdrop: 4, pollen: 2, sunbeam: 2 },
    unlockRequirement: {
      costs: { dewdrop: 4, pollen: 2, sunbeam: 2 },
    },
    growthMultiplier: 1.35,
  },
  {
    id: 'secret-grove',
    name: 'Die geheime Lichtung',
    shortName: 'Geheime Lichtung',
    subtitle: 'Verborgene Quelllichtung mit Mondstein (+28% Wachstum)',
    description:
      'Hinter moosigen Waldbögen liegt eine stille Lichtung voller Kirschblüten, Glühwürmchen und klarem Quellwasser.',
    swatchColor: '#78a596',
    unlockCosts: { dewdrop: 3, pollen: 2, sunbeam: 2 },
    unlockRequirement: {
      costs: { dewdrop: 3, pollen: 2, sunbeam: 2 },
      minVisitedAreas: 3,
      minUnlockedMemories: 2,
      secret: true,
      hint: '3 Bereiche besucht & 2 Erinnerungen geweckt',
    },
    growthMultiplier: 1.28,
  },
  {
    id: 'sunlit-glade',
    name: 'Die Sonnenlichtung',
    shortName: 'Sonnenlichtung',
    subtitle: 'Weiter Birkenhain & hölzerner Talblick (+20% Wachstum)',
    description:
      'Eine sonnendurchflutete Wiesenlandschaft mit hellen Birkenhainen, Wildblumenpfaden und einem erhöhten Aussichtsplateau.',
    swatchColor: '#b4c96d',
    unlockCosts: { dewdrop: 3, pollen: 2 },
    unlockRequirement: {
      costs: { dewdrop: 3, pollen: 2 },
    },
    growthMultiplier: 1.2,
  },
  {
    id: 'whispering-brook',
    name: 'Der Flüsterbach',
    shortName: 'Flüsterbach',
    subtitle: 'Gewundener Waldbach, Bogenbrücke & Wasserfall (+24% Wachstum)',
    description:
      'Ein moosiges Waldtal mit klarem Bachlauf, einer geschwungenen Holzbrücke und einer versteckten Wasserfall-Grotte.',
    swatchColor: '#5d9b8f',
    unlockCosts: { dewdrop: 4, sunbeam: 1 },
    unlockRequirement: {
      costs: { dewdrop: 4, sunbeam: 1 },
      minVisitedAreas: 3,
      hint: 'Mind. 3 Bereiche besucht',
    },
    growthMultiplier: 1.24,
  },
];

export const GARDEN_AREAS_MAP: Record<AreaId, GardenAreaDefinition> =
  Object.fromEntries(GARDEN_AREAS_LIST.map((a) => [a.id, a])) as Record<
    AreaId,
    GardenAreaDefinition
  >;

export function getGardenArea(areaId: AreaId): GardenAreaDefinition {
  return GARDEN_AREAS_MAP[areaId] ?? GARDEN_AREAS_LIST[0];
}

export interface AreaUnlockEvaluation {
  canUnlock: boolean;
  costsMet: boolean;
  conditionsMet: boolean;
  costEntries: Array<{
    resId: ResourceId;
    name: string;
    cost: number;
    have: number;
    enough: boolean;
  }>;
  conditionChecks: Array<{
    label: string;
    met: boolean;
  }>;
  missingSummary: string | null;
}

export function evaluateAreaUnlock(
  areaDef: GardenAreaDefinition,
  gardenSave: GardenSaveData,
): AreaUnlockEvaluation {
  const req = areaDef.unlockRequirement;
  const rawCosts = req?.costs ?? areaDef.unlockCosts ?? {};
  const costEntries = (Object.entries(rawCosts) as Array<[ResourceId, number]>).map(
    ([resId, cost]) => {
      const resDef = RESOURCE_LIST.find((r) => r.id === resId);
      const have = gardenSave.inventory[getResourceInventoryKey(resId)] ?? 0;
      return {
        resId,
        name: resDef?.name ?? resId,
        cost,
        have,
        enough: have >= cost,
      };
    },
  );

  const conditionChecks: Array<{ label: string; met: boolean }> = [];
  if (typeof req?.minVisitedAreas === 'number') {
    const visited = gardenSave.visitedAreaIds?.length ?? 1;
    conditionChecks.push({
      label: `${visited}/${req.minVisitedAreas} Bereiche besucht`,
      met: visited >= req.minVisitedAreas,
    });
  }
  if (typeof req?.minUnlockedMemories === 'number') {
    const unlockedCount = gardenSave.unlockedMemoryIds.length;
    conditionChecks.push({
      label: `${unlockedCount}/${req.minUnlockedMemories} Erinnerungen geweckt`,
      met: unlockedCount >= req.minUnlockedMemories,
    });
  }
  if (typeof req?.minPlantsCount === 'number') {
    const plantCount = gardenSave.plants.length;
    conditionChecks.push({
      label: `${plantCount}/${req.minPlantsCount} Blumen gepflanzt`,
      met: plantCount >= req.minPlantsCount,
    });
  }

  const costsMet = costEntries.every((c) => c.enough);
  const conditionsMet = conditionChecks.every((c) => c.met);
  const canUnlock = costsMet && conditionsMet;

  let missingSummary: string | null = null;
  if (!conditionsMet) {
    const firstUnmet = conditionChecks.find((c) => !c.met);
    missingSummary = firstUnmet
      ? `Voraussetzung fehlt: ${firstUnmet.label}`
      : 'Voraussetzungen noch nicht erfüllt.';
  } else if (!costsMet) {
    const missingCosts = costEntries
      .filter((c) => !c.enough)
      .map((c) => `${c.cost - c.have} ${c.name}`)
      .join(', ');
    missingSummary = `Es fehlen noch: ${missingCosts}`;
  }

  return {
    canUnlock,
    costsMet,
    conditionsMet,
    costEntries,
    conditionChecks,
    missingSummary,
  };
}
