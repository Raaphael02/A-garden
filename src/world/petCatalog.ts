import type {
  CompanionPetType,
  PetCompanionRecord,
  PetGrowthStage,
} from '../storage/personalContentSchema';
import type { AreaId } from '../storage/saveSchema';
import { getStarGardenBowlPositions } from './placementGeometry';

// Sterngarten-Näpfe stehen unter der Mondsteinbank (placementGeometry),
// damit Rendering, Tierverhalten und Interaktion dieselbe Position nutzen.
const STAR_GARDEN_BOWLS = getStarGardenBowlPositions();

export type PetPersonalityId =
  | 'curious'
  | 'cuddly'
  | 'playful'
  | 'cozy'
  | 'water-lover';

export type PetBehaviorState =
  | 'idle'
  | 'walk'
  | 'sit'
  | 'sleep'
  | 'happy'
  | 'eat'
  | 'drink'
  | 'forage'
  | 'groom'
  | 'play';

export type AnimalHabitatKind = 'burrow' | 'leaf-den' | 'reed-nest' | 'cushion-nook';

export interface AnimalHabitatSpot {
  id: string;
  kind: AnimalHabitatKind;
  label: string;
  x: number;
  z: number;
  rotY: number;
  species: CompanionPetType[];
}

export interface AreaAnimalStation {
  areaId: AreaId;
  foodBowl: [number, number];
  waterBowl: [number, number];
  foodBowlLabel: string;
  waterBowlLabel: string;
  habitats: AnimalHabitatSpot[];
}

export const AREA_ANIMAL_STATIONS: Record<AreaId, AreaAnimalStation> = {
  'first-meadow': {
    areaId: 'first-meadow',
    foodBowl: [-1.15, 2.75],
    waterBowl: [-0.45, 2.95],
    foodBowlLabel: 'Kräuter- & Kornschale',
    waterBowlLabel: 'Keramik-Trinkschale',
    habitats: [
      {
        id: 'hab-fm-burrow',
        kind: 'burrow',
        label: 'Moosiger Kaninchenbau',
        x: -7.2,
        z: 5.4,
        rotY: 0.65,
        species: ['rabbit', 'hedgehog'],
      },
      {
        id: 'hab-fm-nest',
        kind: 'reed-nest',
        label: 'Schilf-Ufernest',
        x: 5.3,
        z: -3.1,
        rotY: -1.1,
        species: ['duck'],
      },
      {
        id: 'hab-fm-cushion',
        kind: 'cushion-nook',
        label: 'Sonniges Gartenkissen',
        x: -2.4,
        z: 4.1,
        rotY: 0.2,
        species: ['cat', 'dog'],
      },
    ],
  },
  'memory-forest': {
    areaId: 'memory-forest',
    foodBowl: [-2.1, 2.3],
    waterBowl: [-1.35, 2.45],
    foodBowlLabel: 'Waldmoos-Schale',
    waterBowlLabel: 'Quellmoos-Tränke',
    habitats: [
      {
        id: 'hab-mf-burrow',
        kind: 'burrow',
        label: 'Altwurzel-Kaninchenbau',
        x: 3.0,
        z: -1.9,
        rotY: -0.9,
        species: ['rabbit', 'duck'],
      },
      {
        id: 'hab-mf-den',
        kind: 'leaf-den',
        label: 'Farn-Igelhöhle',
        x: -3.9,
        z: -2.2,
        rotY: 0.7,
        species: ['hedgehog', 'cat', 'dog'],
      },
    ],
  },
  'secret-grove': {
    areaId: 'secret-grove',
    foodBowl: [1.8, 2.1],
    waterBowl: [2.5, 2.2],
    foodBowlLabel: 'Waldbeeren-Schale',
    waterBowlLabel: 'Quellstein-Tränke',
    habitats: [
      {
        id: 'hab-sg-burrow',
        kind: 'burrow',
        label: 'Wurzel-Höhle',
        x: -3.8,
        z: -3.2,
        rotY: 0.85,
        species: ['rabbit', 'hedgehog'],
      },
      {
        id: 'hab-sg-den',
        kind: 'leaf-den',
        label: 'Mooskissen im Hain',
        x: 3.9,
        z: -2.4,
        rotY: -0.7,
        species: ['cat', 'dog', 'duck'],
      },
    ],
  },
  'whispering-brook': {
    areaId: 'whispering-brook',
    foodBowl: [-3.4, 2.8],
    waterBowl: [-2.65, 2.95],
    foodBowlLabel: 'Bachwiesen-Futternapf',
    waterBowlLabel: 'Bachkiesel-Tränke',
    habitats: [
      {
        id: 'hab-wb-nest',
        kind: 'reed-nest',
        label: 'Schilfmulde am Steg',
        x: -1.9,
        z: -2.9,
        rotY: 0.5,
        species: ['duck', 'hedgehog'],
      },
      {
        id: 'hab-wb-burrow',
        kind: 'burrow',
        label: 'Uferböschungs-Bau',
        x: 5.2,
        z: 3.8,
        rotY: -1.8,
        species: ['rabbit', 'cat', 'dog'],
      },
    ],
  },
  'star-garden': {
    areaId: 'star-garden',
    foodBowl: STAR_GARDEN_BOWLS.food,
    waterBowl: STAR_GARDEN_BOWLS.water,
    foodBowlLabel: 'Sternenlicht-Napf',
    waterBowlLabel: 'Mondspiegel-Schale',
    habitats: [
      {
        id: 'hab-starg-cushion',
        kind: 'cushion-nook',
        label: 'Nachtkissen unter dem Bogen',
        x: -3.2,
        z: -2.6,
        rotY: 0.4,
        species: ['cat', 'dog', 'rabbit'],
      },
      {
        id: 'hab-starg-den',
        kind: 'leaf-den',
        label: 'Lavendel-Unterschlupf',
        x: 3.6,
        z: -3.3,
        rotY: -0.6,
        species: ['hedgehog', 'duck'],
      },
    ],
  },
  'evening-field': {
    areaId: 'evening-field',
    foodBowl: [1.9, 2.3],
    waterBowl: [2.65, 2.45],
    foodBowlLabel: 'Ährenschale',
    waterBowlLabel: 'Abendtau-Tränke',
    habitats: [
      {
        id: 'hab-ef-burrow',
        kind: 'burrow',
        label: 'Goldgras-Bau',
        x: -4.8,
        z: 3.1,
        rotY: 0.9,
        species: ['rabbit', 'hedgehog'],
      },
      {
        id: 'hab-ef-cushion',
        kind: 'cushion-nook',
        label: 'Pergola-Ruhedecke',
        x: 3.2,
        z: -2.2,
        rotY: -0.4,
        species: ['cat', 'dog', 'duck'],
      },
    ],
  },
  treehouse: {
    areaId: 'treehouse',
    foodBowl: [-2.2, 4.1],
    waterBowl: [-1.45, 4.25],
    foodBowlLabel: 'Waldfutter-Schale',
    waterBowlLabel: 'Astquell-Tränke',
    habitats: [
      {
        id: 'hab-th-den',
        kind: 'leaf-den',
        label: 'Eichenwurzel-Höhle',
        x: 4.1,
        z: 3.5,
        rotY: -0.8,
        species: ['hedgehog', 'rabbit', 'cat', 'dog', 'duck'],
      },
    ],
  },
  'sunlit-glade': {
    areaId: 'sunlit-glade',
    foodBowl: [1.6, 2.7],
    waterBowl: [2.35, 2.85],
    foodBowlLabel: 'Sonnental-Schale',
    waterBowlLabel: 'Terrassen-Tränke',
    habitats: [
      {
        id: 'hab-sun-burrow',
        kind: 'burrow',
        label: 'Kräuterhügel-Bau',
        x: -4.2,
        z: -2.4,
        rotY: 0.6,
        species: ['rabbit', 'hedgehog'],
      },
      {
        id: 'hab-sun-cushion',
        kind: 'cushion-nook',
        label: 'Sonnenkissen',
        x: 4.4,
        z: -2.2,
        rotY: -0.5,
        species: ['cat', 'dog', 'duck'],
      },
    ],
  },
  greenhouse: {
    areaId: 'greenhouse',
    foodBowl: [-1.85, 2.3],
    waterBowl: [-1.15, 2.45],
    foodBowlLabel: 'Gewächshaus-Schälchen',
    waterBowlLabel: 'Glashaus-Tränke',
    habitats: [
      {
        id: 'hab-gh-cushion',
        kind: 'cushion-nook',
        label: 'Warmes Mooskissen',
        x: 2.3,
        z: 2.4,
        rotY: -0.55,
        species: ['rabbit', 'cat', 'dog', 'hedgehog', 'duck'],
      },
    ],
  },
};

export function getAreaAnimalStation(areaId: AreaId): AreaAnimalStation {
  return AREA_ANIMAL_STATIONS[areaId] ?? AREA_ANIMAL_STATIONS['first-meadow'];
}

export function getPreferredHabitatForSpecies(
  areaId: AreaId,
  species: CompanionPetType,
): AnimalHabitatSpot {
  const station = getAreaAnimalStation(areaId);
  return (
    station.habitats.find((h) => h.species.includes(species)) ??
    station.habitats[0]
  );
}

export interface WildAreaResidentSeed {
  id: string;
  name: string;
  type: CompanionPetType;
  coatVariant: number;
  growthStage: PetGrowthStage;
  personalityId: PetPersonalityId;
  spawn: [number, number, number];
}

export const WILD_AREA_RESIDENTS: Record<AreaId, WildAreaResidentSeed[]> = {
  'first-meadow': [
    {
      id: 'wild-fm-clover',
      name: 'Klee (Wildkaninchen)',
      type: 'rabbit',
      coatVariant: 1,
      growthStage: 'adult',
      personalityId: 'curious',
      spawn: [-6.4, 0, 4.9],
    },
    {
      id: 'wild-fm-clover-mate',
      name: 'Kleeblatt (Wildkaninchen)',
      type: 'rabbit',
      coatVariant: 2,
      growthStage: 'adult',
      personalityId: 'cozy',
      spawn: [-5.7, 0, 5.6],
    },
    {
      id: 'wild-fm-puddle',
      name: 'Teichente',
      type: 'duck',
      coatVariant: 1,
      growthStage: 'adult',
      personalityId: 'water-lover',
      spawn: [4.8, 0, -2.5],
    },
  ],
  'memory-forest': [
    {
      id: 'wild-mf-bunny',
      name: 'Farntänzer',
      type: 'rabbit',
      coatVariant: 2,
      growthStage: 'adult',
      personalityId: 'curious',
      spawn: [2.6, 0, -1.6],
    },
    {
      id: 'wild-mf-hedgie',
      name: 'Farnigel',
      type: 'hedgehog',
      coatVariant: 0,
      growthStage: 'adult',
      personalityId: 'cozy',
      spawn: [-3.4, 0, -2.1],
    },
  ],
  'secret-grove': [
    {
      id: 'wild-sg-bunny',
      name: 'Waldkätzchen',
      type: 'cat',
      coatVariant: 2,
      growthStage: 'adult',
      personalityId: 'cozy',
      spawn: [3.2, 0, -2.1],
    },
    {
      id: 'wild-sg-hedgie',
      name: 'Moosigel',
      type: 'hedgehog',
      coatVariant: 1,
      growthStage: 'juvenile',
      personalityId: 'curious',
      spawn: [-3.2, 0, -2.7],
    },
  ],
  'whispering-brook': [
    {
      id: 'wild-wb-duck',
      name: 'Bachente',
      type: 'duck',
      coatVariant: 0,
      growthStage: 'adult',
      personalityId: 'water-lover',
      spawn: [-2.1, 0, -2.2],
    },
    {
      id: 'wild-wb-drake',
      name: 'Bach-Erpel',
      type: 'duck',
      coatVariant: 2,
      growthStage: 'adult',
      personalityId: 'water-lover',
      spawn: [-1.4, 0, -2.0],
    },
    {
      id: 'wild-wb-bunny',
      name: 'Uferhase',
      type: 'rabbit',
      coatVariant: 2,
      growthStage: 'adult',
      personalityId: 'playful',
      spawn: [4.5, 0, 3.3],
    },
  ],
  'star-garden': [
    {
      id: 'wild-starg-cat',
      name: 'Sternenkatze',
      type: 'cat',
      coatVariant: 2,
      growthStage: 'adult',
      personalityId: 'cozy',
      spawn: [-2.7, 0, -2.2],
    },
    {
      id: 'wild-starg-hedgie',
      name: 'Nachtigel',
      type: 'hedgehog',
      coatVariant: 0,
      growthStage: 'adult',
      personalityId: 'curious',
      spawn: [3.1, 0, -2.8],
    },
  ],
  'evening-field': [
    {
      id: 'wild-ef-bunny',
      name: 'Ährenhase',
      type: 'rabbit',
      coatVariant: 1,
      growthStage: 'adult',
      personalityId: 'curious',
      spawn: [-4.1, 0, 2.7],
    },
    {
      id: 'wild-ef-hedgie',
      name: 'Strohigel',
      type: 'hedgehog',
      coatVariant: 1,
      growthStage: 'adult',
      personalityId: 'cozy',
      spawn: [2.8, 0, -1.9],
    },
  ],
  treehouse: [
    {
      id: 'wild-th-hedgie',
      name: 'Eicheligel',
      type: 'hedgehog',
      coatVariant: 0,
      growthStage: 'adult',
      personalityId: 'curious',
      spawn: [3.5, 0, 3.1],
    },
    {
      id: 'wild-th-bunny',
      name: 'Mooshase',
      type: 'rabbit',
      coatVariant: 1,
      growthStage: 'adolescent',
      personalityId: 'playful',
      spawn: [-2.8, 0, 3.6],
    },
  ],
  'sunlit-glade': [
    {
      id: 'wild-sun-bunny',
      name: 'Lichtungs-Hase',
      type: 'rabbit',
      coatVariant: 2,
      growthStage: 'adult',
      personalityId: 'playful',
      spawn: [-3.6, 0, -2.0],
    },
    {
      id: 'wild-sun-cat',
      name: 'Sonnenkater',
      type: 'cat',
      coatVariant: 1,
      growthStage: 'adult',
      personalityId: 'cozy',
      spawn: [3.8, 0, -1.9],
    },
  ],
  greenhouse: [
    {
      id: 'wild-gh-hedgie',
      name: 'Kräuterigel',
      type: 'hedgehog',
      coatVariant: 0,
      growthStage: 'adult',
      personalityId: 'cozy',
      spawn: [1.9, 0, 2.1],
    },
  ],
};

export interface PetSpeciesDefinition {
  type: CompanionPetType;
  label: string;
  defaultName: string;
  defaultPersonalityId: PetPersonalityId;
  colliderRadius: number;
  baseSpeed: number;
  allowShallowPondRim: boolean;
  description: string;
  preferredSpot?: { x: number; z: number };
}

export interface PetPersonalityDefinition {
  id: PetPersonalityId;
  label: string;
  description: string;
  weights: {
    walk: number;
    idle: number;
    sit: number;
    sleep: number;
  };
  followDistance: number;
  speedMultiplier: number;
}

export const PET_SPECIES_LIST: ReadonlyArray<PetSpeciesDefinition> = [
  {
    type: 'rabbit',
    label: 'Kaninchen',
    defaultName: 'Momo',
    defaultPersonalityId: 'curious',
    colliderRadius: 0.22,
    baseSpeed: 1.0,
    allowShallowPondRim: false,
    description: 'Hopst sanft durchs hohe Gras und lauscht mit neugierigen Ohren.',
  },
  {
    type: 'cat',
    label: 'Katze',
    defaultName: 'Lumi',
    defaultPersonalityId: 'cozy',
    colliderRadius: 0.23,
    baseSpeed: 0.94,
    allowShallowPondRim: false,
    description: 'Sucht sich sonnige Plätzchen unter Bäumen und schnurrt beim Streicheln.',
  },
  {
    type: 'dog',
    label: 'Hund',
    defaultName: 'Bruno',
    defaultPersonalityId: 'cuddly',
    colliderRadius: 0.27,
    baseSpeed: 1.24,
    allowShallowPondRim: false,
    description: 'Begleitet Vanessa treu auf jedem Weg und wedelt freudig mit dem Schwanz.',
  },
  {
    type: 'hedgehog',
    label: 'Igel',
    defaultName: 'Keks',
    defaultPersonalityId: 'curious',
    colliderRadius: 0.21,
    baseSpeed: 0.72,
    allowShallowPondRim: false,
    description: 'Raschelt gemächlich an Pilzen und Büschen vorbei und schnüffelt neugierig.',
  },
  {
    type: 'duck',
    label: 'Ente',
    defaultName: 'Pippa',
    defaultPersonalityId: 'water-lover',
    colliderRadius: 0.22,
    baseSpeed: 0.88,
    allowShallowPondRim: true,
    description: 'Watschelt fröhlich am Teichufer entlang und flattert begeistert.',
    preferredSpot: { x: 4.5, z: -2.0 },
  },
];

export const PET_SPECIES_MAP: Record<CompanionPetType, PetSpeciesDefinition> =
  Object.fromEntries(
    PET_SPECIES_LIST.map((item) => [item.type, item]),
  ) as Record<CompanionPetType, PetSpeciesDefinition>;

export const PET_PERSONALITY_LIST: ReadonlyArray<PetPersonalityDefinition> = [
  {
    id: 'curious',
    label: 'Neugierig & sanft',
    description: 'Erkundet gerne Blumenbeete und kleine Details.',
    weights: { walk: 0.45, idle: 0.28, sit: 0.17, sleep: 0.1 },
    followDistance: 9.5,
    speedMultiplier: 1.0,
  },
  {
    id: 'cuddly',
    label: 'Verschmust & treu',
    description: 'Bleibt gerne in deiner Nähe und freut sich über jede Pause.',
    weights: { walk: 0.35, idle: 0.25, sit: 0.28, sleep: 0.12 },
    followDistance: 6.2,
    speedMultiplier: 1.08,
  },
  {
    id: 'playful',
    label: 'Verspielt & munter',
    description: 'Flitzt energiegeladen umher und macht fröhliche Sprünge.',
    weights: { walk: 0.58, idle: 0.2, sit: 0.14, sleep: 0.08 },
    followDistance: 8.5,
    speedMultiplier: 1.2,
  },
  {
    id: 'cozy',
    label: 'Gemütlich & verträumt',
    description: 'Ruht oft in der Sonne und döst entspannt im Gras.',
    weights: { walk: 0.22, idle: 0.24, sit: 0.28, sleep: 0.26 },
    followDistance: 12.5,
    speedMultiplier: 0.86,
  },
  {
    id: 'water-lover',
    label: 'Wasserliebend & fröhlich',
    description: 'Zieht es immer wieder ans ruhige Ufer des Gartenteichs.',
    weights: { walk: 0.48, idle: 0.24, sit: 0.18, sleep: 0.1 },
    followDistance: 11.5,
    speedMultiplier: 0.96,
  },
];

export const PET_PERSONALITY_MAP: Record<
  PetPersonalityId,
  PetPersonalityDefinition
> = Object.fromEntries(
  PET_PERSONALITY_LIST.map((item) => [item.id, item]),
) as Record<PetPersonalityId, PetPersonalityDefinition>;

export function resolvePetPersonality(
  companion: Pick<PetCompanionRecord, 'type' | 'personalityId' | 'personality'>,
): PetPersonalityDefinition {
  if (companion.personalityId && PET_PERSONALITY_MAP[companion.personalityId]) {
    return PET_PERSONALITY_MAP[companion.personalityId];
  }
  const lower = companion.personality.toLowerCase();
  if (lower.includes('treu') || lower.includes('schmus')) {
    return PET_PERSONALITY_MAP.cuddly;
  }
  if (lower.includes('spiel') || lower.includes('munter')) {
    return PET_PERSONALITY_MAP.playful;
  }
  if (lower.includes('gemüt') || lower.includes('träum') || lower.includes('ruhig')) {
    return PET_PERSONALITY_MAP.cozy;
  }
  if (lower.includes('wasser') || lower.includes('teich')) {
    return PET_PERSONALITY_MAP['water-lover'];
  }
  return PET_PERSONALITY_MAP[PET_SPECIES_MAP[companion.type].defaultPersonalityId];
}

export function getPetInitialSpawn(
  type: CompanionPetType,
  index: number,
  areaId: AreaId,
): [number, number, number] {
  if (areaId === 'first-meadow' && type === 'duck') {
    const angle = (index * 0.7) % (Math.PI * 2);
    return [4.2 + Math.cos(angle) * 0.7, 0, -2.0 + Math.sin(angle) * 0.6];
  }
  const baseOffsets: Array<[number, number]> = [
    [2.2, 1.4],
    [-1.4, 2.3],
    [1.6, -1.9],
    [-2.5, -0.4],
    [3.1, 2.6],
    [-0.4, 3.4],
  ];
  const [bx, bz] = baseOffsets[index % baseOffsets.length];
  const ring = Math.floor(index / baseOffsets.length);
  const jitter = ring * 0.75;
  return [bx + jitter, 0, bz - jitter * 0.5];
}

export const DEFAULT_STARTER_COMPANION: PetCompanionRecord = {
  id: 'starter-momo-rabbit',
  type: 'rabbit',
  name: 'Momo',
  personality: 'Neugierig & sanft',
  personalityId: 'curious',
  homeAreaId: 'all',
  createdAt: 1735689600000,
  hunger: 88,
  thirst: 90,
  energy: 92,
  mood: 94,
  growthStage: 'adult',
  coatVariant: 0,
};

export interface PetRuntimeState {
  id: string;
  name: string;
  type: CompanionPetType;
  isWild?: boolean;
  growthStage: PetGrowthStage;
  hunger: number;
  thirst: number;
  energy: number;
  x: number;
  y: number;
  z: number;
  behaviorState: PetBehaviorState;
  pendingAction: 'pet' | 'play' | 'feed' | null;
  /** Elternfürsorge: Jungtier wird gefüttert/beruhigt. */
  pendingCare?: boolean;
  parentIds?: [string, string];
  callTargetX: number | null;
  callTargetZ: number | null;
}

export const petRuntimeRegistry = new Map<string, PetRuntimeState>();

export function updatePetRuntimeState(
  id: string,
  name: string,
  type: CompanionPetType,
  x: number,
  y: number,
  z: number,
  behaviorState: PetBehaviorState,
  extra?: {
    isWild?: boolean;
    growthStage?: PetGrowthStage;
    hunger?: number;
    thirst?: number;
    energy?: number;
    parentIds?: [string, string];
  },
): PetRuntimeState {
  let entry = petRuntimeRegistry.get(id);
  if (!entry) {
    entry = {
      id,
      name,
      type,
      isWild: extra?.isWild ?? false,
      growthStage: extra?.growthStage ?? 'adult',
      hunger: extra?.hunger ?? 85,
      thirst: extra?.thirst ?? 85,
      energy: extra?.energy ?? 88,
      x,
      y,
      z,
      behaviorState,
      pendingAction: null,
      parentIds: extra?.parentIds,
      callTargetX: null,
      callTargetZ: null,
    };
    petRuntimeRegistry.set(id, entry);
  } else {
    entry.name = name;
    entry.type = type;
    entry.x = x;
    entry.y = y;
    entry.z = z;
    entry.behaviorState = behaviorState;
    if (extra) {
      if (extra.isWild !== undefined) entry.isWild = extra.isWild;
      if (extra.growthStage !== undefined) entry.growthStage = extra.growthStage;
      if (extra.hunger !== undefined) entry.hunger = extra.hunger;
      if (extra.thirst !== undefined) entry.thirst = extra.thirst;
      if (extra.energy !== undefined) entry.energy = extra.energy;
      if (extra.parentIds !== undefined) entry.parentIds = extra.parentIds;
    }
  }
  return entry;
}

export function unregisterPetRuntimeState(id: string): void {
  petRuntimeRegistry.delete(id);
}

export function requestPetInteraction(
  id: string,
  action: 'pet' | 'play' | 'feed' = 'pet',
): void {
  const entry = petRuntimeRegistry.get(id);
  if (entry) {
    entry.pendingAction = action;
  }
}

export function requestAllPetsCallToPlayer(playerX: number, playerZ: number): number {
  let idx = 0;
  petRuntimeRegistry.forEach((entry) => {
    if (entry.isWild) return;
    const angle = idx * 1.15 + 0.5;
    const radius = 1.35 + (idx % 3) * 0.45;
    entry.callTargetX = playerX + Math.cos(angle) * radius;
    entry.callTargetZ = playerZ + Math.sin(angle) * radius;
    idx++;
  });
  return idx;
}


/** Elternteil füttert/beruhigt sein Jungtier (sichtbare Fürsorge). */
export function requestPetCare(id: string): void {
  const entry = petRuntimeRegistry.get(id);
  if (entry) entry.pendingCare = true;
}
