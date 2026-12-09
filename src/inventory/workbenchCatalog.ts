import type { DecorationItemId } from '../editor/decorationCatalog';
import { getDecorationInventoryKey } from '../editor/decorationCatalog';
import {
  getCraftedItemInventoryKey,
  getCutFlowerInventoryKey,
  getResourceInventoryKey,
  type ResourceId,
} from './inventoryCatalog';

export type WorkbenchCategory = 'bouquet' | 'vase' | 'pressed' | 'herbal';

export interface HerbalConsumableSpec {
  mode: 'smoke' | 'bake';
  durationSec: number;
  effectLabel: string;
  aromaLabel: string;
  actionLabel: string;
  hueWarmth: number;
}

export interface WorkbenchRecipe {
  id: string;
  category: WorkbenchCategory;
  name: string;
  description: string;
  accentColor: string;
  secondaryColor: string;
  outputInventoryKey: string;
  placeableDecorationId?: DecorationItemId;
  consumable?: HerbalConsumableSpec;
  flowerCosts: Array<{ speciesId: string; amount: number }>;
  craftCosts?: Array<{ craftId: string; label: string; amount: number }>;
  resourceCosts: Partial<Record<ResourceId, number>>;
}

export const WORKBENCH_CATEGORY_META: ReadonlyArray<{
  id: WorkbenchCategory;
  label: string;
  subtitle: string;
}> = [
  {
    id: 'bouquet',
    label: 'Blumensträuße',
    subtitle: 'Frische Schnittblumen zu liebevollen Sträußen binden.',
  },
  {
    id: 'vase',
    label: 'Vasen & Gestecke',
    subtitle: 'Gebundene Sträuße in 3D-Vasen für deine Wiese arrangieren.',
  },
  {
    id: 'pressed',
    label: 'Gepresste Blumen',
    subtitle: 'Zarte Blüten zwischen Pergament pressen oder im Schaurahmen aufstellen.',
  },
  {
    id: 'herbal',
    label: 'Kräuter & Genuss',
    subtitle: 'Optionale Kräuter-Rollen, Pfeifen und duftendes Gebäck aus deiner Ernte.',
  },
];

export const WORKBENCH_RECIPES: ReadonlyArray<WorkbenchRecipe> = [
  // Bouquets
  {
    id: 'meadow-bouquet',
    category: 'bouquet',
    name: 'Sommerwiesen-Strauß',
    description: 'Leuchtende Wiesen-Margeriten mit himmelblauem Vergissmeinnicht, locker mit Bast gebunden.',
    accentColor: '#fff8e6',
    secondaryColor: '#84b9e8',
    outputInventoryKey: getCraftedItemInventoryKey('meadow-bouquet'),
    flowerCosts: [
      { speciesId: 'meadow-daisy', amount: 2 },
      { speciesId: 'sky-forget-me-not', amount: 1 },
    ],
    resourceCosts: { dewdrop: 1 },
  },
  {
    id: 'sunset-bouquet',
    category: 'bouquet',
    name: 'Abendrot-Strauß',
    description: 'Warme Sonnentulpen und helle Margeriten für goldene Nachmittage.',
    accentColor: '#f49b76',
    secondaryColor: '#f8d27c',
    outputInventoryKey: getCraftedItemInventoryKey('sunset-bouquet'),
    flowerCosts: [
      { speciesId: 'sun-tulip', amount: 2 },
      { speciesId: 'meadow-daisy', amount: 1 },
    ],
    resourceCosts: { pollen: 1 },
  },
  {
    id: 'royal-peony-bouquet',
    category: 'bouquet',
    name: 'Pfingstrosen-Strauß',
    description: 'Duftende Garten-Pfingstrosen kombiniert mit zarten Vergissmeinnicht-Sternchen.',
    accentColor: '#eca1b4',
    secondaryColor: '#84b9e8',
    outputInventoryKey: getCraftedItemInventoryKey('royal-peony-bouquet'),
    flowerCosts: [
      { speciesId: 'rose-peony', amount: 1 },
      { speciesId: 'sky-forget-me-not', amount: 1 },
    ],
    resourceCosts: { sunbeam: 1 },
  },
  {
    id: 'lavender-twilight-bouquet',
    category: 'bouquet',
    name: 'Lavendel-Dämmerstrauß',
    description: 'Duftender Wald-Lavendel gebunden mit leuchtenden Bernstein-Glockenblumen.',
    accentColor: '#a68ce0',
    secondaryColor: '#f2b866',
    outputInventoryKey: getCraftedItemInventoryKey('lavender-twilight-bouquet'),
    flowerCosts: [
      { speciesId: 'forest-lavender', amount: 2 },
      { speciesId: 'amber-bellflower', amount: 1 },
    ],
    resourceCosts: { dewdrop: 1 },
  },
  {
    id: 'starlight-moon-bouquet',
    category: 'bouquet',
    name: 'Sternenlicht-Mondstrauß',
    description: 'Magisches Gebinde aus Sternen-Mondlilie und opaleszierender Kristall-Moosrose.',
    accentColor: '#cbe6ff',
    secondaryColor: '#a6efe3',
    outputInventoryKey: getCraftedItemInventoryKey('starlight-moon-bouquet'),
    flowerCosts: [
      { speciesId: 'starlight-lotus', amount: 1 },
      { speciesId: 'crystal-fern-rose', amount: 1 },
    ],
    resourceCosts: { sunbeam: 1 },
  },

  // Placeable 3D Vases
  {
    id: 'ceramic-meadow-vase',
    category: 'vase',
    name: 'Keramikvase „Sommerwiese“',
    description: 'Steingutvase mit Sommerwiesen-Strauß – direkt im Garten platzierbar.',
    accentColor: '#dde5df',
    secondaryColor: '#84b9e8',
    outputInventoryKey: getDecorationInventoryKey('ceramic-meadow-vase'),
    placeableDecorationId: 'ceramic-meadow-vase',
    flowerCosts: [],
    craftCosts: [
      {
        craftId: 'meadow-bouquet',
        label: 'Sommerwiesen-Strauß',
        amount: 1,
      },
    ],
    resourceCosts: { dewdrop: 2 },
  },
  {
    id: 'terracotta-tulip-vase',
    category: 'vase',
    name: 'Terrakotta-Tulpenvase',
    description: 'Warme Tonamphore gefüllt mit Abendrot-Tulpen – direkt im Garten platzierbar.',
    accentColor: '#c77c58',
    secondaryColor: '#f49b76',
    outputInventoryKey: getDecorationInventoryKey('terracotta-tulip-vase'),
    placeableDecorationId: 'terracotta-tulip-vase',
    flowerCosts: [],
    craftCosts: [
      {
        craftId: 'sunset-bouquet',
        label: 'Abendrot-Strauß',
        amount: 1,
      },
    ],
    resourceCosts: { dewdrop: 2 },
  },
  {
    id: 'peony-pitcher-vase',
    category: 'vase',
    name: 'Porzellan-Pfingstrosenkrug',
    description: 'Cremefarbener Landhauskrug mit üppigem Pfingstrosen-Strauß für besondere Plätze.',
    accentColor: '#f4ece0',
    secondaryColor: '#eca1b4',
    outputInventoryKey: getDecorationInventoryKey('peony-pitcher-vase'),
    placeableDecorationId: 'peony-pitcher-vase',
    flowerCosts: [],
    craftCosts: [
      {
        craftId: 'royal-peony-bouquet',
        label: 'Pfingstrosen-Strauß',
        amount: 1,
      },
    ],
    resourceCosts: { dewdrop: 2 },
  },
  {
    id: 'amber-glass-lavender-vase',
    category: 'vase',
    name: 'Bernsteinglas-Lavendelvase',
    description: 'Tinted Glasvase voller Wald-Lavendel und Bernstein-Glocken – platzierbar.',
    accentColor: '#d9a468',
    secondaryColor: '#a68ce0',
    outputInventoryKey: getDecorationInventoryKey('amber-glass-lavender-vase'),
    placeableDecorationId: 'amber-glass-lavender-vase',
    flowerCosts: [],
    craftCosts: [
      {
        craftId: 'lavender-twilight-bouquet',
        label: 'Lavendel-Dämmerstrauß',
        amount: 1,
      },
    ],
    resourceCosts: { dewdrop: 2 },
  },
  {
    id: 'moonstone-lotus-vase',
    category: 'vase',
    name: 'Mondstein-Sternenvase',
    description: 'Leuchtende Kristallvase mit dem Sternenlicht-Mondstrauß – platzierbar.',
    accentColor: '#cbe6ff',
    secondaryColor: '#a6efe3',
    outputInventoryKey: getDecorationInventoryKey('moonstone-lotus-vase'),
    placeableDecorationId: 'moonstone-lotus-vase',
    flowerCosts: [],
    craftCosts: [
      {
        craftId: 'starlight-moon-bouquet',
        label: 'Sternenlicht-Mondstrauß',
        amount: 1,
      },
    ],
    resourceCosts: { dewdrop: 2, sunbeam: 1 },
  },

  // Pressed Flowers
  {
    id: 'pressed-daisy-book',
    category: 'pressed',
    name: 'Gepresstes Margeritenblatt',
    description: 'Sorgfältig getrocknete Wiesen-Margerite auf feinem Büttenpapier.',
    accentColor: '#fffaf0',
    secondaryColor: '#d4b467',
    outputInventoryKey: getCraftedItemInventoryKey('pressed-daisy-book'),
    flowerCosts: [{ speciesId: 'meadow-daisy', amount: 1 }],
    resourceCosts: { pollen: 1 },
  },
  {
    id: 'pressed-forget-me-not-card',
    category: 'pressed',
    name: 'Gepresste Vergissmeinnicht-Karte',
    description: 'Konservierte himmelblaue Blütensternchen als zartes Andenken.',
    accentColor: '#84b9e8',
    secondaryColor: '#eef3f9',
    outputInventoryKey: getCraftedItemInventoryKey('pressed-forget-me-not-card'),
    flowerCosts: [{ speciesId: 'sky-forget-me-not', amount: 1 }],
    resourceCosts: { dewdrop: 1 },
  },
  {
    id: 'pressed-lavender-bookmark',
    category: 'pressed',
    name: 'Gepresster Lavendelzweig',
    description: 'Duftendes Lavendel-Lesezeichen auf elfenbeinfarbenem Leinenkarton.',
    accentColor: '#a68ce0',
    secondaryColor: '#efe9f7',
    outputInventoryKey: getCraftedItemInventoryKey('pressed-lavender-bookmark'),
    flowerCosts: [{ speciesId: 'forest-lavender', amount: 1 }],
    resourceCosts: { pollen: 1 },
  },
  {
    id: 'pressed-starlight-herbarium',
    category: 'pressed',
    name: 'Magisches Sternen-Herbarium',
    description: 'Sanft schimmernde gepresste Sternen-Mondlilie auf nachtblauem Samtpapier.',
    accentColor: '#cbe6ff',
    secondaryColor: '#2a3759',
    outputInventoryKey: getCraftedItemInventoryKey('pressed-starlight-herbarium'),
    flowerCosts: [{ speciesId: 'starlight-lotus', amount: 1 }],
    resourceCosts: { sunbeam: 1 },
  },
  {
    id: 'pressed-flower-easel',
    category: 'pressed',
    name: 'Botanischer Schaurahmen',
    description: 'Kleiner Holzaufsteller mit zwei gepressten Wiesenblüten – direkt im Garten platzierbar.',
    accentColor: '#9c734e',
    secondaryColor: '#f6efe2',
    outputInventoryKey: getDecorationInventoryKey('pressed-flower-easel'),
    placeableDecorationId: 'pressed-flower-easel',
    flowerCosts: [],
    craftCosts: [
      {
        craftId: 'pressed-daisy-book',
        label: 'Gepresstes Margeritenblatt',
        amount: 1,
      },
      {
        craftId: 'pressed-forget-me-not-card',
        label: 'Gepresste Vergissmeinnicht-Karte',
        amount: 1,
      },
    ],
    resourceCosts: { sunbeam: 1 },
  },
  {
    id: 'botanical-duo-frame',
    category: 'pressed',
    name: 'Magisches Herbarium-Display',
    description: 'Großer Schaurahmen mit gepresstem Lavendel und schimmernder Mondlilie – platzierbar.',
    accentColor: '#7a5c44',
    secondaryColor: '#d9e7fb',
    outputInventoryKey: getDecorationInventoryKey('botanical-duo-frame'),
    placeableDecorationId: 'botanical-duo-frame',
    flowerCosts: [],
    craftCosts: [
      {
        craftId: 'pressed-lavender-bookmark',
        label: 'Gepresster Lavendelzweig',
        amount: 1,
      },
      {
        craftId: 'pressed-starlight-herbarium',
        label: 'Magisches Sternen-Herbarium',
        amount: 1,
      },
    ],
    resourceCosts: { sunbeam: 1 },
  },

  // Optional Herbal Smoke & Bake Recipes
  {
    id: 'herbal-roll',
    category: 'herbal',
    name: 'Sanfte Kräuter-Rolle',
    description: 'Zarte Smaragd-Kräuterblüte in feinem Naturpapier – sorgt für warmes Sonnenlicht-Gefühl.',
    accentColor: '#76b569',
    secondaryColor: '#e8d7b4',
    outputInventoryKey: getCraftedItemInventoryKey('herbal-roll'),
    consumable: {
      mode: 'smoke',
      durationSec: 55,
      effectLabel: 'Sonnige Entspannung',
      aromaLabel: 'Kräuter & Zitrus-Note',
      actionLabel: 'Rauchen',
      hueWarmth: 0.85,
    },
    flowerCosts: [{ speciesId: 'emerald-herb', amount: 1 }],
    resourceCosts: { 'hemp-paper': 1, 'herb-resin': 1 },
  },
  {
    id: 'crystal-herb-pipe',
    category: 'herbal',
    name: 'Bernstein-Kräuterpfeife',
    description: 'Geschnitzte Gartenpfeife mit goldenem Harzkraut für ruhige Abendlicht-Stimmung.',
    accentColor: '#d9b85f',
    secondaryColor: '#8cd39e',
    outputInventoryKey: getCraftedItemInventoryKey('crystal-herb-pipe'),
    consumable: {
      mode: 'smoke',
      durationSec: 65,
      effectLabel: 'Goldener Tagtraum',
      aromaLabel: 'Harz, Kiefern & Bernstein',
      actionLabel: 'Genießen',
      hueWarmth: 1.0,
    },
    flowerCosts: [{ speciesId: 'golden-resin-herb', amount: 1 }],
    resourceCosts: { 'herb-resin': 1, sunbeam: 1 },
  },
  {
    id: 'honey-herb-cookie',
    category: 'herbal',
    name: 'Goldener Honig-Kräuterkeks',
    description: 'Knuspriger Haferkeks mit Wiesenhonig, Vanillegewürz und mildem Sonnenkraut.',
    accentColor: '#e5a943',
    secondaryColor: '#8fc474',
    outputInventoryKey: getCraftedItemInventoryKey('honey-herb-cookie'),
    consumable: {
      mode: 'bake',
      durationSec: 75,
      effectLabel: 'Warme Wiesenruhe',
      aromaLabel: 'Honig, Vanille & Kraut',
      actionLabel: 'Naschen',
      hueWarmth: 0.72,
    },
    flowerCosts: [{ speciesId: 'emerald-herb', amount: 1 }],
    resourceCosts: { 'meadow-honey': 1, 'hemp-paper': 1 },
  },
  {
    id: 'lavender-spice-brownie',
    category: 'herbal',
    name: 'Abendrot-Gewürzbrownie',
    description: 'Saftiges Gebäck mit Vesper-Lavendelkraut, Honig und feinem Kräuterharz.',
    accentColor: '#9c78c8',
    secondaryColor: '#6f4e37',
    outputInventoryKey: getCraftedItemInventoryKey('lavender-spice-brownie'),
    consumable: {
      mode: 'bake',
      durationSec: 85,
      effectLabel: 'Abendrot-Schweben',
      aromaLabel: 'Lavendel, Kakao & Honig',
      actionLabel: 'Naschen',
      hueWarmth: 0.92,
    },
    flowerCosts: [{ speciesId: 'lavender-haze', amount: 1 }],
    resourceCosts: { 'meadow-honey': 1, 'herb-resin': 1 },
  },
];

export const WORKBENCH_RECIPE_MAP: Record<string, WorkbenchRecipe> =
  Object.fromEntries(WORKBENCH_RECIPES.map((r) => [r.id, r]));

export function canAffordWorkbenchRecipe(
  recipe: WorkbenchRecipe,
  inventory: Record<string, number>,
): boolean {
  for (const fc of recipe.flowerCosts) {
    if ((inventory[getCutFlowerInventoryKey(fc.speciesId)] ?? 0) < fc.amount) {
      return false;
    }
  }
  if (recipe.craftCosts) {
    for (const cc of recipe.craftCosts) {
      if ((inventory[getCraftedItemInventoryKey(cc.craftId)] ?? 0) < cc.amount) {
        return false;
      }
    }
  }
  for (const [resId, amount] of Object.entries(recipe.resourceCosts) as Array<
    [ResourceId, number]
  >) {
    if ((inventory[getResourceInventoryKey(resId)] ?? 0) < amount) {
      return false;
    }
  }
  return true;
}
