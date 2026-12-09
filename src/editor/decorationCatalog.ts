import type { ResourceId } from '../inventory/inventoryCatalog';

export type DecorationItemId =
  | 'garden-lantern'
  | 'mossy-stone-group'
  | 'wooden-signpost'
  | 'raised-flower-bed'
  | 'garden-bench-deco'
  | 'flowering-hydrangea-bush'
  | 'blossom-sapling-tree'
  | 'painted-birdhouse-post'
  | 'copper-wind-chime'
  | 'stepping-stone-path-tile'
  | 'fairy-arch-trellis'
  | 'ceramic-meadow-vase'
  | 'terracotta-tulip-vase'
  | 'peony-pitcher-vase'
  | 'amber-glass-lavender-vase'
  | 'moonstone-lotus-vase'
  | 'pressed-flower-easel'
  | 'botanical-duo-frame';

export interface DecorationDefinition {
  id: DecorationItemId;
  name: string;
  description: string;
  footprintRadius: number;
  swatchColor: string;
  craftCosts: Partial<Record<ResourceId, number>>;
  workbenchCraftedOnly?: boolean;
  walkable?: boolean;
}

export const DECORATION_LIST: DecorationDefinition[] = [
  {
    id: 'garden-lantern',
    name: 'Gartenlaterne',
    description: 'Geschwungener Eisenstab mit warm leuchtender Glaslaterne.',
    footprintRadius: 0.45,
    swatchColor: '#e8b968',
    craftCosts: { dewdrop: 2, sunbeam: 1 },
  },
  {
    id: 'mossy-stone-group',
    name: 'Moossteine',
    description: 'Kleine Gruppe abgerundeter Wiesensteine mit zartem Moos.',
    footprintRadius: 0.55,
    swatchColor: '#8f9888',
    craftCosts: { dewdrop: 2 },
  },
  {
    id: 'wooden-signpost',
    name: 'Holzschild',
    description: 'Kleiner Holzwegweiser mit warmem Messing-Akzent.',
    footprintRadius: 0.45,
    swatchColor: '#a6754d',
    craftCosts: { dewdrop: 2, pollen: 1 },
  },
  {
    id: 'raised-flower-bed',
    name: 'Holz-Beet',
    description: 'Rundes Hochbeet aus warmem Zedernholz für besondere Plätze.',
    footprintRadius: 0.8,
    swatchColor: '#8d5d3b',
    craftCosts: { dewdrop: 3, pollen: 2 },
  },
  {
    id: 'garden-bench-deco',
    name: 'Holzgartenbank',
    description: 'Gemütliche Eichenbank zum Verweilen und Ausruhen – interaktiv zum Hinsetzen.',
    footprintRadius: 0.82,
    swatchColor: '#a87b53',
    craftCosts: { dewdrop: 3, pollen: 2, sunbeam: 1 },
  },
  {
    id: 'flowering-hydrangea-bush',
    name: 'Hortensienstrauch',
    description: 'Üppiger Zierstrauch mit samtigen pastellblauen und zartrosa Blütenbällen.',
    footprintRadius: 0.62,
    swatchColor: '#98b9e6',
    craftCosts: { dewdrop: 2, pollen: 2 },
  },
  {
    id: 'blossom-sapling-tree',
    name: 'Zier-Kirschbaum',
    description: 'Zarter kleiner Blütenbaum mit sanft schwingenden rosafarbenen Zweigen.',
    footprintRadius: 0.78,
    swatchColor: '#f1b8cb',
    craftCosts: { dewdrop: 3, pollen: 2, sunbeam: 1 },
  },
  {
    id: 'painted-birdhouse-post',
    name: 'Vogelhäuschen',
    description: 'Bemaltes Holzhäuschen auf einem Pfahl mit kleinem Singvogel – interaktiv!',
    footprintRadius: 0.42,
    swatchColor: '#c9d7bf',
    craftCosts: { dewdrop: 2, pollen: 2 },
  },
  {
    id: 'copper-wind-chime',
    name: 'Kupfer-Windspiel',
    description: 'Filigraner Bogen mit schwingenden Klangröhren für sanfte Brisen – interaktiv!',
    footprintRadius: 0.44,
    swatchColor: '#d99a6c',
    craftCosts: { pollen: 2, sunbeam: 1 },
  },
  {
    id: 'stepping-stone-path-tile',
    name: 'Garten-Trittstein',
    description: 'Flache Sandstein-Trittsteine mit Moosrand zum Gestalten eigener Gartenwege.',
    footprintRadius: 0.48,
    swatchColor: '#cfc5b0',
    craftCosts: { dewdrop: 2 },
    walkable: true,
  },
  {
    id: 'fairy-arch-trellis',
    name: 'Lichterbogen',
    description: 'Romantischer Holz-Rankenbogen mit Kletterrosen und warmen Lichterketten.',
    footprintRadius: 0.92,
    swatchColor: '#df8fa8',
    craftCosts: { dewdrop: 3, pollen: 2, sunbeam: 2 },
    walkable: true,
  },
  {
    id: 'ceramic-meadow-vase',
    name: 'Keramikvase „Sommerwiese“',
    description: 'Steingutvase mit frisch gebundenem Sommerwiesen-Strauß.',
    footprintRadius: 0.34,
    swatchColor: '#d7e2db',
    craftCosts: { dewdrop: 2 },
    workbenchCraftedOnly: true,
  },
  {
    id: 'terracotta-tulip-vase',
    name: 'Terrakotta-Tulpenvase',
    description: 'Warme Tonamphore mit strahlenden Abendrot-Tulpen.',
    footprintRadius: 0.34,
    swatchColor: '#c77c58',
    craftCosts: { dewdrop: 2 },
    workbenchCraftedOnly: true,
  },
  {
    id: 'peony-pitcher-vase',
    name: 'Porzellan-Pfingstrosenkrug',
    description: 'Cremefarbener Landhauskrug voller duftender Pfingstrosen.',
    footprintRadius: 0.36,
    swatchColor: '#eca1b4',
    craftCosts: { dewdrop: 2 },
    workbenchCraftedOnly: true,
  },
  {
    id: 'amber-glass-lavender-vase',
    name: 'Bernsteinglas-Lavendelvase',
    description: 'Schimmernde Glasvase mit duftendem Wald-Lavendel und Bernstein-Glockenblumen.',
    footprintRadius: 0.35,
    swatchColor: '#b79ae8',
    craftCosts: { dewdrop: 2 },
    workbenchCraftedOnly: true,
  },
  {
    id: 'moonstone-lotus-vase',
    name: 'Mondstein-Sternenvase',
    description: 'Leuchtende Kristallvase mit magischen Sternen-Mondlilien und Kristall-Moosrosen.',
    footprintRadius: 0.38,
    swatchColor: '#bfe4ff',
    craftCosts: { dewdrop: 2, sunbeam: 1 },
    workbenchCraftedOnly: true,
  },
  {
    id: 'pressed-flower-easel',
    name: 'Botanischer Schaurahmen',
    description: 'Kleiner Holzaufsteller mit sorgsam gepressten Wiesenblüten.',
    footprintRadius: 0.38,
    swatchColor: '#b88f64',
    craftCosts: { sunbeam: 1 },
    workbenchCraftedOnly: true,
  },
  {
    id: 'botanical-duo-frame',
    name: 'Magisches Herbarium-Display',
    description: 'Großer Schaurahmen mit gepresstem Lavendel und schimmernder Mondlilie.',
    footprintRadius: 0.44,
    swatchColor: '#9b8ec9',
    craftCosts: { sunbeam: 1 },
    workbenchCraftedOnly: true,
  },
];

export const DECORATION_MAP: Record<string, DecorationDefinition> =
  Object.fromEntries(DECORATION_LIST.map((item) => [item.id, item]));

export function getDecorationDefinition(
  itemId: string,
): DecorationDefinition | undefined {
  return DECORATION_MAP[itemId];
}

export function getDecorationInventoryKey(itemId: string): string {
  return `deco:${itemId}`;
}
