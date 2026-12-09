import type { AreaId, PlantGeneticTraits } from '../storage/saveSchema';

export type GrowthStage = 'seed' | 'sprout' | 'bud' | 'bloom';

export type PlantMorphology =
  | 'daisy'
  | 'tulip'
  | 'cluster'
  | 'peony'
  | 'bell'
  | 'starlily'
  | 'herbal';

export type MoistureNeedLevel = 'low' | 'moderate' | 'high';
export type PlantRarity = 'common' | 'uncommon' | 'rare' | 'magical';

export interface PlantSpeciesDefinition {
  id: string;
  name: string;
  latinName: string;
  description: string;
  morphology: PlantMorphology;
  bloomDurationSec: number;
  preferredArea: AreaId;
  isStarter: boolean;
  isHybrid?: boolean;
  isMagical?: boolean;
  rarity?: PlantRarity;
  parentSpeciesIds?: [string, string];
  moistureNeed: MoistureNeedLevel;
  idealMoistureRange: [number, number];
  moistureLossPerMin: number;
  defaultTraits: PlantGeneticTraits;
  petalVariants: string[];
}

export const PLANT_SPECIES_LIST: PlantSpeciesDefinition[] = [
  {
    id: 'meadow-daisy',
    name: 'Wiesen-Margerite',
    latinName: 'Leucanthemum vulgare',
    description:
      'Zarte weiße Blütenblätter um eine sonnengelbe Mitte – unbeschwert und hell wie ein Sommermorgen.',
    morphology: 'daisy',
    bloomDurationSec: 50,
    preferredArea: 'first-meadow',
    isStarter: true,
    rarity: 'common',
    moistureNeed: 'low',
    idealMoistureRange: [0.3, 0.75],
    moistureLossPerMin: 0.16,
    defaultTraits: {
      petalColor: '#fffaf0',
      secondaryColor: '#f3c14b',
      scaleMultiplier: 1.0,
      glowIntensity: 0.0,
    },
    petalVariants: ['#fffaf0', '#fce8ee', '#fff3c9', '#eef5ff'],
  },
  {
    id: 'sun-tulip',
    name: 'Sonnentulpe',
    latinName: 'Tulipa sylvestris',
    description:
      'Sanft gewölbte Kelche in warmem Apricot und Gold, die sich der Morgensonne entgegenstrecken.',
    morphology: 'tulip',
    bloomDurationSec: 65,
    preferredArea: 'first-meadow',
    isStarter: true,
    rarity: 'common',
    moistureNeed: 'moderate',
    idealMoistureRange: [0.4, 0.8],
    moistureLossPerMin: 0.21,
    defaultTraits: {
      petalColor: '#f49b76',
      secondaryColor: '#f8d27c',
      scaleMultiplier: 1.05,
      glowIntensity: 0.0,
    },
    petalVariants: ['#f49b76', '#f2be5c', '#e87882', '#f7e5c6'],
  },
  {
    id: 'sky-forget-me-not',
    name: 'Vergissmeinnicht',
    latinName: 'Myosotis sylvatica',
    description:
      'Winzige himmelblaue Blütensternchen, die leise an gemeinsame Augenblicke erinnern.',
    morphology: 'cluster',
    bloomDurationSec: 45,
    preferredArea: 'first-meadow',
    isStarter: true,
    rarity: 'common',
    moistureNeed: 'high',
    idealMoistureRange: [0.52, 0.9],
    moistureLossPerMin: 0.25,
    defaultTraits: {
      petalColor: '#84b9e8',
      secondaryColor: '#f7de7a',
      scaleMultiplier: 0.95,
      glowIntensity: 0.04,
    },
    petalVariants: ['#84b9e8', '#a3b3f0', '#b7dff2', '#e9c8ef'],
  },
  {
    id: 'rose-peony',
    name: 'Garten-Pfingstrose',
    latinName: 'Paeonia lactiflora',
    description:
      'Üppige, vielschichtige Blütenblätter in sanftem Rosé – besonders wertvoll und duftend.',
    morphology: 'peony',
    bloomDurationSec: 90,
    preferredArea: 'first-meadow',
    isStarter: false,
    rarity: 'uncommon',
    moistureNeed: 'high',
    idealMoistureRange: [0.48, 0.88],
    moistureLossPerMin: 0.23,
    defaultTraits: {
      petalColor: '#eca1b4',
      secondaryColor: '#f7dce3',
      scaleMultiplier: 1.12,
      glowIntensity: 0.06,
    },
    petalVariants: ['#eca1b4', '#f4c8d4', '#df7695', '#fff2f4'],
  },
  {
    id: 'forest-lavender',
    name: 'Wald-Lavendel',
    latinName: 'Lavandula nemorosa',
    description:
      'Duftende violette Blütentrauben, die Bienen anlocken und einen Hauch von Sommerabend verströmen.',
    morphology: 'cluster',
    bloomDurationSec: 70,
    preferredArea: 'memory-forest',
    isStarter: false,
    rarity: 'uncommon',
    moistureNeed: 'low',
    idealMoistureRange: [0.28, 0.68],
    moistureLossPerMin: 0.15,
    defaultTraits: {
      petalColor: '#a68ce0',
      secondaryColor: '#e5d4f7',
      scaleMultiplier: 1.06,
      glowIntensity: 0.06,
    },
    petalVariants: ['#a68ce0', '#8f75d2', '#c3aee8', '#9cb2e6'],
  },
  {
    id: 'amber-bellflower',
    name: 'Bernstein-Glockenblume',
    latinName: 'Campanula aurea',
    description:
      'Anmutig geneigte Blütenkelche in warmem Honig-Bernstein, die im Abendwind leise schwingen.',
    morphology: 'bell',
    bloomDurationSec: 78,
    preferredArea: 'evening-field',
    isStarter: false,
    rarity: 'uncommon',
    moistureNeed: 'moderate',
    idealMoistureRange: [0.38, 0.78],
    moistureLossPerMin: 0.19,
    defaultTraits: {
      petalColor: '#f2b866',
      secondaryColor: '#fff1b8',
      scaleMultiplier: 1.08,
      glowIntensity: 0.1,
    },
    petalVariants: ['#f2b866', '#f7cf86', '#e6985e', '#f5e2a6'],
  },
  {
    id: 'starlight-lotus',
    name: 'Sternen-Mondlilie',
    latinName: 'Lilium noctis',
    description:
      'Eine seltene, geheimnisvolle Sternlilie in Perlweiß und Mondlichtblau, deren Kelch im Dämmerlicht sanft leuchtet.',
    morphology: 'starlily',
    bloomDurationSec: 95,
    preferredArea: 'star-garden',
    isStarter: false,
    isMagical: true,
    rarity: 'rare',
    moistureNeed: 'moderate',
    idealMoistureRange: [0.46, 0.86],
    moistureLossPerMin: 0.2,
    defaultTraits: {
      petalColor: '#cbe6ff',
      secondaryColor: '#fef0a8',
      scaleMultiplier: 1.16,
      glowIntensity: 0.34,
      variantLabel: 'Mondscheinblüte',
    },
    petalVariants: ['#cbe6ff', '#d9d4ff', '#bfeff5', '#f5e8ff'],
  },
  {
    id: 'crystal-fern-rose',
    name: 'Kristall-Moosrose',
    latinName: 'Rosa crystallina',
    description:
      'Eine magische Waldrosette mit opaleszierenden Aquamarin- und Rosé-Blütenblättern aus der geheimen Lichtung.',
    morphology: 'peony',
    bloomDurationSec: 110,
    preferredArea: 'secret-grove',
    isStarter: false,
    isMagical: true,
    rarity: 'magical',
    moistureNeed: 'high',
    idealMoistureRange: [0.55, 0.92],
    moistureLossPerMin: 0.22,
    defaultTraits: {
      petalColor: '#a6efe3',
      secondaryColor: '#f7d5ea',
      scaleMultiplier: 1.18,
      glowIntensity: 0.42,
      variantLabel: 'Kristallblüte',
    },
    petalVariants: ['#a6efe3', '#c8f5ec', '#d7e3ff', '#f3cceb'],
  },
  {
    id: 'dawn-daisy',
    name: 'Morgenrot-Margerite',
    latinName: 'Leucanthemum × aurora',
    description:
      'Eine zarte Kreuzung aus Wiesen-Margerite und Sonnentulpe mit warmem Pfirsichschimmer an den Blattspitzen.',
    morphology: 'daisy',
    bloomDurationSec: 60,
    preferredArea: 'first-meadow',
    isStarter: false,
    isHybrid: true,
    rarity: 'uncommon',
    parentSpeciesIds: ['meadow-daisy', 'sun-tulip'],
    moistureNeed: 'low',
    idealMoistureRange: [0.34, 0.78],
    moistureLossPerMin: 0.18,
    defaultTraits: {
      petalColor: '#f7b69f',
      secondaryColor: '#f2a541',
      scaleMultiplier: 1.08,
      glowIntensity: 0.09,
      variantLabel: 'Morgenrot-Zucht',
    },
    petalVariants: ['#f7b69f', '#fbd1b7', '#f59c8c'],
  },
  {
    id: 'starlight-forget-me-not',
    name: 'Sternen-Vergissmeinnicht',
    latinName: 'Myosotis × stellata',
    description:
      'Feine eisblaue bis lavendelfarbene Sternchenblüten mit einem leisen, perlmuttartigen Leuchten.',
    morphology: 'cluster',
    bloomDurationSec: 55,
    preferredArea: 'first-meadow',
    isStarter: false,
    isHybrid: true,
    rarity: 'uncommon',
    parentSpeciesIds: ['meadow-daisy', 'sky-forget-me-not'],
    moistureNeed: 'moderate',
    idealMoistureRange: [0.45, 0.85],
    moistureLossPerMin: 0.2,
    defaultTraits: {
      petalColor: '#b7ccf9',
      secondaryColor: '#fff6d1',
      scaleMultiplier: 1.05,
      glowIntensity: 0.18,
      variantLabel: 'Sternenschimmer',
    },
    petalVariants: ['#b7ccf9', '#d2dcff', '#c6b9f5'],
  },
  {
    id: 'twilight-tulip',
    name: 'Abendhimmel-Tulpe',
    latinName: 'Tulipa × vesperis',
    description:
      'Zweifarbige Kelche in sanftem Rauchviolett und Honiggold – geboren aus Tulpe und Vergissmeinnicht.',
    morphology: 'tulip',
    bloomDurationSec: 75,
    preferredArea: 'first-meadow',
    isStarter: false,
    isHybrid: true,
    rarity: 'uncommon',
    parentSpeciesIds: ['sun-tulip', 'sky-forget-me-not'],
    moistureNeed: 'moderate',
    idealMoistureRange: [0.42, 0.82],
    moistureLossPerMin: 0.22,
    defaultTraits: {
      petalColor: '#a291da',
      secondaryColor: '#f7c18c',
      scaleMultiplier: 1.12,
      glowIntensity: 0.14,
      variantLabel: 'Abendklang',
    },
    petalVariants: ['#a291da', '#b99be2', '#8f9de0'],
  },
  {
    id: 'moon-peony',
    name: 'Mondlicht-Pfingstrose',
    latinName: 'Paeonia × selene',
    description:
      'Eine seltene Wiesenblüte: silbrig-zartes Fliederrosé mit sanft leuchtendem Herz aus Pfingstrose und Vergissmeinnicht.',
    morphology: 'peony',
    bloomDurationSec: 100,
    preferredArea: 'first-meadow',
    isStarter: false,
    isHybrid: true,
    isMagical: true,
    rarity: 'rare',
    parentSpeciesIds: ['rose-peony', 'sky-forget-me-not'],
    moistureNeed: 'high',
    idealMoistureRange: [0.52, 0.9],
    moistureLossPerMin: 0.24,
    defaultTraits: {
      petalColor: '#e5d4f7',
      secondaryColor: '#fae8f3',
      scaleMultiplier: 1.2,
      glowIntensity: 0.26,
      variantLabel: 'Mondschein-Zucht',
    },
    petalVariants: ['#e5d4f7', '#d8dcfb', '#f3dcf6'],
  },
  {
    id: 'whisper-bluebell',
    name: 'Flüster-Mondglöckchen',
    latinName: 'Campanula × luna',
    description:
      'Zwei schimmernde Mondglöckchen in Mitternachtsblau und Silber, entstanden aus Glockenblume und Vergissmeinnicht.',
    morphology: 'bell',
    bloomDurationSec: 92,
    preferredArea: 'star-garden',
    isStarter: false,
    isHybrid: true,
    isMagical: true,
    rarity: 'rare',
    parentSpeciesIds: ['amber-bellflower', 'sky-forget-me-not'],
    moistureNeed: 'moderate',
    idealMoistureRange: [0.45, 0.85],
    moistureLossPerMin: 0.2,
    defaultTraits: {
      petalColor: '#8ebcf7',
      secondaryColor: '#e8f4ff',
      scaleMultiplier: 1.15,
      glowIntensity: 0.3,
      variantLabel: 'Nachtklang-Zucht',
    },
    petalVariants: ['#8ebcf7', '#b2ceff', '#a7a4f2'],
  },
  {
    id: 'aurora-starlily',
    name: 'Aurora-Sternlilie',
    latinName: 'Lilium × aurora',
    description:
      'Magische Königin des Gartens: schimmernde Roségold- und Mondperl-Blätter mit tanzenden Lichtfunken.',
    morphology: 'starlily',
    bloomDurationSec: 115,
    preferredArea: 'secret-grove',
    isStarter: false,
    isHybrid: true,
    isMagical: true,
    rarity: 'magical',
    parentSpeciesIds: ['starlight-lotus', 'rose-peony'],
    moistureNeed: 'high',
    idealMoistureRange: [0.5, 0.9],
    moistureLossPerMin: 0.22,
    defaultTraits: {
      petalColor: '#f7c5df',
      secondaryColor: '#bfeff7',
      scaleMultiplier: 1.24,
      glowIntensity: 0.45,
      variantLabel: 'Aurora-Wunder',
    },
    petalVariants: ['#f7c5df', '#e8d4ff', '#ffd6c4'],
  },
  {
    id: 'emerald-herb',
    name: 'Smaragd-Sonnenkraut',
    latinName: 'Cannabis sativa „Smaragd“',
    description:
      'Hochwachsende, gefächerte Sonnenpflanze mit leuchtend smaragdgrünen Blättern und bernsteinfeinen Blütenkelchen.',
    morphology: 'herbal',
    bloomDurationSec: 72,
    preferredArea: 'sunlit-glade',
    isStarter: false,
    rarity: 'uncommon',
    moistureNeed: 'moderate',
    idealMoistureRange: [0.42, 0.8],
    moistureLossPerMin: 0.19,
    defaultTraits: {
      petalColor: '#76b569',
      secondaryColor: '#eab354',
      scaleMultiplier: 1.18,
      glowIntensity: 0.08,
      variantLabel: 'Smaragd-Zucht',
    },
    petalVariants: ['#76b569', '#5da15a', '#8fc474', '#659c6c'],
  },
  {
    id: 'lavender-haze',
    name: 'Abendrot-Lavendelkraut',
    latinName: 'Cannabis indica „Vesper“',
    description:
      'Buschig-kompakte Sorte mit samtigen, tiefviolett überhauchten Blütenständen und würzigem Waldbeeren-Duft.',
    morphology: 'herbal',
    bloomDurationSec: 80,
    preferredArea: 'evening-field',
    isStarter: false,
    rarity: 'uncommon',
    moistureNeed: 'moderate',
    idealMoistureRange: [0.38, 0.76],
    moistureLossPerMin: 0.17,
    defaultTraits: {
      petalColor: '#9c78c8',
      secondaryColor: '#69996a',
      scaleMultiplier: 1.04,
      glowIntensity: 0.14,
      variantLabel: 'Vesper-Harz',
    },
    petalVariants: ['#9c78c8', '#866ab8', '#b086d1', '#7768b3'],
  },
  {
    id: 'golden-resin-herb',
    name: 'Goldharz-Sternkraut',
    latinName: 'Cannabis × „Aurora“',
    description:
      'Seltene, fein kristallisierte Sorte mit jadegrünem Laub, goldenen Pistillen und sanftem Honigglanz.',
    morphology: 'herbal',
    bloomDurationSec: 96,
    preferredArea: 'greenhouse',
    isStarter: false,
    isMagical: true,
    rarity: 'rare',
    moistureNeed: 'high',
    idealMoistureRange: [0.48, 0.86],
    moistureLossPerMin: 0.21,
    defaultTraits: {
      petalColor: '#d9b85f',
      secondaryColor: '#8cd39e',
      scaleMultiplier: 1.24,
      glowIntensity: 0.26,
      variantLabel: 'Kristallharz',
    },
    petalVariants: ['#d9b85f', '#e5c878', '#b7d46c', '#f0cf89'],
  },
];

export const BASE_SPECIES_LIST = PLANT_SPECIES_LIST.filter((s) => !s.isHybrid);
export const FIRST_MEADOW_BASE_SPECIES = BASE_SPECIES_LIST.filter(
  (s) => s.preferredArea === 'first-meadow',
);
export const HYBRID_SPECIES_LIST = PLANT_SPECIES_LIST.filter((s) => s.isHybrid);
export const MAGICAL_SPECIES_LIST = PLANT_SPECIES_LIST.filter((s) => s.isMagical);
export const HERBAL_SPECIES_LIST = PLANT_SPECIES_LIST.filter(
  (s) => s.morphology === 'herbal',
);

export const PLANT_SPECIES_MAP: Record<string, PlantSpeciesDefinition> =
  Object.fromEntries(PLANT_SPECIES_LIST.map((s) => [s.id, s]));

export function getPlantSpecies(speciesId: string): PlantSpeciesDefinition | undefined {
  return PLANT_SPECIES_MAP[speciesId];
}
