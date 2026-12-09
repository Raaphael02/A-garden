import type {
  CompanionPetType,
  PetCompanionRecord,
  PetEggRecord,
} from '../storage/personalContentSchema';
import type { AreaId } from '../storage/saveSchema';
import { MAX_PET_COMPANIONS } from '../storage/personalContentSchema';

export { MAX_PET_COMPANIONS };

/**
 * Reine Fortpflanzungslogik der Tierbegleiter.
 *
 * Alle Schwellen und Regeln leben hier an einer Stelle, damit Layer
 * (Paarfindung), Store (Nachwuchs erzeugen) und Tests dieselben Werte
 * sehen. Früher prüfte der Layer Hunger/Durst ≥ 65, der Store aber ≥ 60,
 * und der Cooldown war ein nicht persistierter Ref, den auch
 * Fehlversuche verbrauchten.
 */

/** Einheitliche Mindestwerte für beide Eltern (Hunger und Durst). */
export const BREEDING_MIN_HUNGER = 65;
export const BREEDING_MIN_THIRST = 65;

/** Abstand, in dem sich ein Paar begegnen muss. */
export const BREEDING_MAX_DISTANCE = 2.8;

/**
 * Pause nach erfolgreichem Nachwuchs. Persistiert als `lastBredAt` auf
 * beiden Eltern; Fehlversuche (zu hungrig, verwandt, Wurf abgelehnt …)
 * setzen ihn nicht.
 */
export const BREEDING_COOLDOWN_MS = 90_000;

export type BreedingRejection =
  | 'missing'
  | 'same-pet'
  | 'species'
  | 'not-adult'
  | 'related'
  | 'hungry'
  | 'thirsty'
  | 'cap'
  | 'juvenile-litter'
  | 'cooldown';

export type BreedingEligibility =
  | { ok: true; parentA: PetCompanionRecord; parentB: PetCompanionRecord }
  | { ok: false; reason: BreedingRejection };

function ancestorIds(
  pet: PetCompanionRecord,
  byId: Map<string, PetCompanionRecord>,
): Set<string> {
  const ancestors = new Set<string>();
  const queue = [...(pet.parentIds ?? [])];
  while (queue.length > 0) {
    const id = queue.pop() as string;
    if (ancestors.has(id)) continue; // Zyklenschutz bei kaputten Spielständen
    ancestors.add(id);
    const parent = byId.get(id);
    if (parent?.parentIds) queue.push(...parent.parentIds);
  }
  return ancestors;
}

/**
 * Verwandtschaftssperre: dasselbe Tier, Eltern–Kind (auch über
 * Generationen) und Geschwister/Halbgeschwister (mindestens ein
 * gemeinsames Elternteil) dürfen sich nicht paaren.
 */
export function arePetsRelated(
  a: PetCompanionRecord,
  b: PetCompanionRecord,
  all: readonly PetCompanionRecord[],
): boolean {
  if (a.id === b.id) return true;
  const byId = new Map(all.map((p) => [p.id, p]));
  if (ancestorIds(a, byId).has(b.id)) return true;
  if (ancestorIds(b, byId).has(a.id)) return true;
  const parentsA = new Set(a.parentIds ?? []);
  return (b.parentIds ?? []).some((id) => parentsA.has(id));
}

function isSameParentPair(
  pet: PetCompanionRecord,
  parentAId: string,
  parentBId: string,
): boolean {
  if (!pet.parentIds) return false;
  const [x, y] = pet.parentIds;
  return (
    (x === parentAId && y === parentBId) ||
    (x === parentBId && y === parentAId)
  );
}

/**
 * Darf dieses Paar gerade Nachwuchs bekommen?
 *
 * „Maximal ein Jungtier pro Paar" heißt: solange ein Jungtier (juvenile)
 * des Paares lebt, gibt es keinen weiteren Wurf – danach (adolescent/
 * adult) ist ein weiterer Wurf möglich, nicht lebenslang gesperrt.
 */
export function checkBreedingEligibility(
  all: readonly PetCompanionRecord[],
  parentAId: string,
  parentBId: string,
  now: number,
  eggs: readonly PetEggRecord[] = [],
): BreedingEligibility {
  if (parentAId === parentBId) return { ok: false, reason: 'same-pet' };
  const parentA = all.find((p) => p.id === parentAId);
  const parentB = all.find((p) => p.id === parentBId);
  if (!parentA || !parentB) return { ok: false, reason: 'missing' };
  if (parentA.type !== parentB.type) return { ok: false, reason: 'species' };
  if (
    (parentA.growthStage ?? 'adult') !== 'adult' ||
    (parentB.growthStage ?? 'adult') !== 'adult'
  ) {
    return { ok: false, reason: 'not-adult' };
  }
  if (arePetsRelated(parentA, parentB, all)) {
    return { ok: false, reason: 'related' };
  }
  if (all.length >= MAX_PET_COMPANIONS) return { ok: false, reason: 'cap' };
  if (
    (parentA.hunger ?? 80) < BREEDING_MIN_HUNGER ||
    (parentB.hunger ?? 80) < BREEDING_MIN_HUNGER
  ) {
    return { ok: false, reason: 'hungry' };
  }
  if (
    (parentA.thirst ?? 80) < BREEDING_MIN_THIRST ||
    (parentB.thirst ?? 80) < BREEDING_MIN_THIRST
  ) {
    return { ok: false, reason: 'thirsty' };
  }
  const hasJuvenileOffspring = all.some(
    (p) =>
      (p.growthStage ?? 'adult') === 'juvenile' &&
      isSameParentPair(p, parentAId, parentBId),
  );
  if (hasJuvenileOffspring) return { ok: false, reason: 'juvenile-litter' };
  // Ein Ei des Paares im Nest zählt wie ein Jungtier-Wurf.
  const hasEgg = eggs.some(
    (egg) =>
      (egg.parentIds[0] === parentAId && egg.parentIds[1] === parentBId) ||
      (egg.parentIds[0] === parentBId && egg.parentIds[1] === parentAId),
  );
  if (hasEgg) return { ok: false, reason: 'juvenile-litter' };
  const lastBredAt = Math.max(parentA.lastBredAt ?? 0, parentB.lastBredAt ?? 0);
  if (now - lastBredAt < BREEDING_COOLDOWN_MS) {
    return { ok: false, reason: 'cooldown' };
  }
  return { ok: true, parentA, parentB };
}

/** Tagesphase für die Wahrscheinlichkeiten (ohne 'auto'). */
export type BreedingTimeOfDay = 'morning' | 'day' | 'golden' | 'night';

export interface BreedingContext {
  /** Kalendermonat 0–11 (Saison). */
  month: number;
  timeOfDay: BreedingTimeOfDay;
}

/**
 * Saison- und Tageszeit-Einfluss auf Werben/Nachwuchs. Bewusst weich:
 * Frühling und Morgen begünstigen, Winter und Nacht bremsen – aber die
 * Chance wird nie 0, damit niemand frustriert auf eine Jahreszeit
 * warten muss.
 */
export function breedingChanceMultiplier(context: BreedingContext): number {
  const season =
    context.month >= 2 && context.month <= 4
      ? 1.2 // Frühling
      : context.month >= 5 && context.month <= 7
        ? 1.0 // Sommer
        : context.month >= 8 && context.month <= 10
          ? 0.85 // Herbst
          : 0.7; // Winter
  const time =
    context.timeOfDay === 'morning'
      ? 1.1
      : context.timeOfDay === 'golden'
        ? 0.9
        : context.timeOfDay === 'night'
          ? 0.45
          : 1.0;
  return season * time;
}

function clampChance(value: number): number {
  return Math.max(0.05, Math.min(0.9, value));
}

/** Chance pro Begegnungs-Check, dass aus Werben eine Paarbindung wird. */
export function courtshipChance(context: BreedingContext): number {
  return clampChance(0.45 * breedingChanceMultiplier(context));
}

/** Chance pro Begegnungs-Check, dass ein gebundenes Paar Nachwuchs bekommt. */
export function offspringChance(context: BreedingContext): number {
  return clampChance(0.5 * breedingChanceMultiplier(context));
}

export type BreedingAttemptOutcome =
  | { outcome: 'rejected'; reason: BreedingRejection | 'bonded-elsewhere' }
  | { outcome: 'courtship-failed' }
  | { outcome: 'bond'; parentA: PetCompanionRecord; parentB: PetCompanionRecord }
  | { outcome: 'no-offspring' }
  | { outcome: 'offspring'; parentA: PetCompanionRecord; parentB: PetCompanionRecord };

/**
 * Ein Begegnungs-Check eines Paares: erst Werben (Paarbindung), dann –
 * bei gebundenen Partnern – Nachwuchs mit Wahrscheinlichkeit statt
 * deterministisch bei der ersten Nähe. Wer bereits einen anderen
 * Partner hat, wirbt nicht weiter. Fehlwürfe verbrauchen keinen
 * Cooldown; der läuft erst ab dem erfolgreichen Nachwuchs.
 */
export function decideBreedingAttempt(
  all: readonly PetCompanionRecord[],
  parentAId: string,
  parentBId: string,
  now: number,
  random: () => number,
  context: BreedingContext,
  eggs: readonly PetEggRecord[] = [],
): BreedingAttemptOutcome {
  const eligibility = checkBreedingEligibility(all, parentAId, parentBId, now, eggs);
  if (!eligibility.ok) return { outcome: 'rejected', reason: eligibility.reason };
  const { parentA, parentB } = eligibility;
  const bondedTogether =
    parentA.partnerId === parentB.id && parentB.partnerId === parentA.id;
  if (!bondedTogether) {
    if (parentA.partnerId || parentB.partnerId) {
      return { outcome: 'rejected', reason: 'bonded-elsewhere' };
    }
    return random() < courtshipChance(context)
      ? { outcome: 'bond', parentA, parentB }
      : { outcome: 'courtship-failed' };
  }
  return random() < offspringChance(context)
    ? { outcome: 'offspring', parentA, parentB }
    : { outcome: 'no-offspring' };
}

const PERSONALITY_IDS = [
  'curious',
  'cuddly',
  'playful',
  'cozy',
  'water-lover',
] as const;

/**
 * Persönlichkeit des Jungtiers: je 40 % von einem Elternteil, 20 %
 * eigene Ausprägung – nicht mehr pauschal 'playful'.
 */
export function inheritPersonalityId(
  parentA: PetCompanionRecord,
  parentB: PetCompanionRecord,
  random: () => number,
): (typeof PERSONALITY_IDS)[number] {
  const roll = random();
  if (roll < 0.4 && parentA.personalityId) return parentA.personalityId;
  if (roll < 0.8 && parentB.personalityId) return parentB.personalityId;
  return PERSONALITY_IDS[Math.floor(random() * PERSONALITY_IDS.length)];
}

/**
 * Fellvariante aus beiden Eltern: je 40 % ein Elternteil, 20 % eine
 * eigene Variante (0–2).
 */
export function inheritCoatVariant(
  parentA: PetCompanionRecord,
  parentB: PetCompanionRecord,
  random: () => number,
): number {
  const roll = random();
  if (roll < 0.4) return parentA.coatVariant ?? 0;
  if (roll < 0.8) return parentB.coatVariant ?? 0;
  return Math.floor(random() * 3);
}


/**
 * Heimat des Jungtiers folgt den Eltern statt pauschal dem Geburtsgebiet:
 * beide „überall" → überall; ein fester Elternteil → dessen Gebiet;
 * zwei verschiedene feste Gebiete → Geburtsgebiet.
 */
export function resolveOffspringHomeArea(
  parentA: PetCompanionRecord,
  parentB: PetCompanionRecord,
  birthAreaId: AreaId,
): AreaId | 'all' {
  const homeA = parentA.homeAreaId ?? 'all';
  const homeB = parentB.homeAreaId ?? 'all';
  if (homeA === homeB) return homeA;
  if (homeA === 'all') return homeB;
  if (homeB === 'all') return homeA;
  return birthAreaId;
}

export interface PetFamilyRelations {
  partner?: PetCompanionRecord;
  parents: PetCompanionRecord[];
  /** Alle Geschwister (voll + halb), wie bisher. */
  siblings: PetCompanionRecord[];
  /** Gleiche beide Eltern (z. B. derselbe Wurf). */
  fullSiblings: PetCompanionRecord[];
  /** Nur ein gemeinsames Elternteil. */
  halfSiblings: PetCompanionRecord[];
  children: PetCompanionRecord[];
}

/** Verwandtschaftsgrad zweier Tiere über ihre persistierten parentIds. */
export function siblingKind(
  a: PetCompanionRecord,
  b: PetCompanionRecord,
): 'full' | 'half' | null {
  if (a.id === b.id || !a.parentIds || !b.parentIds) return null;
  const shared = a.parentIds.filter((id) => b.parentIds?.includes(id)).length;
  return shared >= 2 ? 'full' : shared === 1 ? 'half' : null;
}

/** Familie eines Begleiters für die Anzeige (Partner/Eltern/Geschwister/Kinder). */
export function getPetFamilyRelations(
  pet: PetCompanionRecord,
  all: readonly PetCompanionRecord[],
): PetFamilyRelations {
  const byId = new Map(all.map((p) => [p.id, p]));
  const parents = (pet.parentIds ?? [])
    .map((id) => byId.get(id))
    .filter((p) => p !== undefined);
  const siblings = all.filter((p) => siblingKind(pet, p) !== null);
  return {
    partner: pet.partnerId ? byId.get(pet.partnerId) : undefined,
    parents,
    siblings,
    fullSiblings: siblings.filter((p) => siblingKind(pet, p) === 'full'),
    halfSiblings: siblings.filter((p) => siblingKind(pet, p) === 'half'),
    children: all.filter((p) => p.parentIds?.includes(pet.id)),
  };
}


/** Artabhängige Wurfgröße (Säugetiere); Enten legen ein Ei. */
export const LITTER_SIZE_RANGE: Record<CompanionPetType, [number, number]> = {
  rabbit: [2, 3],
  cat: [1, 3],
  dog: [1, 2],
  hedgehog: [1, 2],
  duck: [1, 1],
};

export function rollLitterSize(
  type: CompanionPetType,
  random: () => number,
  remainingCap: number,
): number {
  const [min, max] = LITTER_SIZE_RANGE[type];
  const rolled = min + Math.floor(random() * (max - min + 1));
  return Math.max(0, Math.min(rolled, remainingCap));
}

/** Brutzeit des Enteneis im Nest. */
export const EGG_INCUBATION_MS = 180_000;

export type EggHatchState = 'incubating' | 'ready' | 'waiting-cap';

/**
 * Ei-Ablauf als reine Logik: brüten → schlüpfbereit; ist der Garten
 * voll, wartet das Ei (geht nicht verloren), bis ein Platz frei ist.
 */
export function eggHatchState(
  egg: PetEggRecord,
  now: number,
  companionCount: number,
): EggHatchState {
  if (now < egg.hatchAt) return 'incubating';
  return companionCount >= MAX_PET_COMPANIONS ? 'waiting-cap' : 'ready';
}

/** Wachstumszeiten der Jungtiere (Begleiter und Wildtiere). */
export const JUVENILE_TO_ADOLESCENT_MS = 210_000;
export const ADOLESCENT_TO_ADULT_MS = 480_000;

const GROWTH_ORDER = { juvenile: 0, adolescent: 1, adult: 2 } as const;

/**
 * Nächste Wachstumsstufe nach Alter – monoton, ein erwachsenes Tier
 * wird nie wieder jung (eingeladene Erwachsene haben junges createdAt).
 */
export function nextGrowthStage(
  current: 'juvenile' | 'adolescent' | 'adult',
  ageMs: number,
): 'juvenile' | 'adolescent' | 'adult' {
  const byAge =
    ageMs >= ADOLESCENT_TO_ADULT_MS
      ? 'adult'
      : ageMs >= JUVENILE_TO_ADOLESCENT_MS
        ? 'adolescent'
        : 'juvenile';
  return GROWTH_ORDER[byAge] > GROWTH_ORDER[current] ? byAge : current;
}

/**
 * Wachstum wilder Jungtiere innerhalb der Sitzung (Wildtiere werden
 * nicht persistiert): ein juveniler Seed startet bei Alter 0, ein
 * heranwachsender bei der Adoleszent-Schwelle.
 */
export function wildGrowthStage(
  seedStage: 'juvenile' | 'adolescent' | 'adult',
  sessionElapsedMs: number,
): 'juvenile' | 'adolescent' | 'adult' {
  const startAge =
    seedStage === 'adolescent'
      ? JUVENILE_TO_ADOLESCENT_MS
      : seedStage === 'adult'
        ? ADOLESCENT_TO_ADULT_MS
        : 0;
  return nextGrowthStage(seedStage, startAge + Math.max(0, sessionElapsedMs));
}
