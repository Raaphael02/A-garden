import type { AreaId, PersonalMemoryNote } from './saveSchema';

export const PERSONAL_CONTENT_SCHEMA_VERSION = 2;

export type MomentPresentationStyle =
  | 'letter'
  | 'book-page'
  | 'photo-frame'
  | 'bottle-message'
  | 'stone-carving'
  | 'tree-note'
  | 'special-object'
  | 'secret-note';

export type MomentUnlockConditionType =
  | 'always'
  | 'visit-area'
  | 'plant-count'
  | 'bloom-species'
  | 'unlock-memory'
  | 'time-of-day'
  | 'rainy-day'
  | 'workbench-craft';

export interface MomentUnlockCondition {
  type: MomentUnlockConditionType;
  targetAreaId?: AreaId;
  targetSpeciesId?: string;
  targetCount?: number;
  targetMemoryId?: string;
  targetTimeOfDay?: 'morning' | 'day' | 'golden' | 'night';
}

export interface CustomMomentRecord {
  id: string;
  title: string;
  quote?: string;
  story?: string;
  photoDataUrl?: string;
  dateLabel?: string;
  locationLabel?: string;
  linkedSpeciesId?: string;
  linkedDecorationId?: string;
  areaId?: AreaId;
  gardenPosition?: [number, number, number];
  presentation?: MomentPresentationStyle;
  unlockCondition?: MomentUnlockCondition;
  secret?: boolean;
  repeatable?: boolean;
  cooldownSec?: number;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export type SurpriseCategory =
  | 'message'
  | 'plant'
  | 'secret-place'
  | 'situational';

export type SurpriseTriggerType =
  | 'visit-area'
  | 'plant-species'
  | 'watch-sunset'
  | 'time-of-day'
  | 'rainy-day'
  | 'workbench-craft'
  | 'discover-moment'
  | 'explore-count'
  | 'scheduled-date';

export interface SurpriseRecord {
  id: string;
  category?: SurpriseCategory;
  title: string;
  content: string;
  imageDataUrl?: string;
  soundId?: 'chime-soft' | 'harp-warm' | 'wind-bell' | 'none';
  triggerType: SurpriseTriggerType;
  targetAreaId?: AreaId;
  targetSpeciesId?: string;
  targetMomentId?: string;
  targetTimeOfDay?: 'morning' | 'day' | 'golden' | 'night';
  targetCount?: number;
  scheduledAtIso?: string;
  areaId: AreaId;
  position?: [number, number, number];
  hiddenUntilTriggered: boolean;
  repeatable: boolean;
  cooldownSec?: number;
  linkedMomentId?: string;
  rewardSpeciesId?: string;
  rewardDecorationId?: string;
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface PersonalPhotoAsset {
  id: string;
  label?: string;
  dataUrl: string;
  areaId?: AreaId;
  filterId?: string;
  createdAt: number;
}

export type CompanionPetType =
  | 'rabbit'
  | 'cat'
  | 'dog'
  | 'hedgehog'
  | 'duck';

export type CompanionPersonalityKey =
  | 'curious'
  | 'cuddly'
  | 'playful'
  | 'cozy'
  | 'water-lover';

export type PetGrowthStage = 'juvenile' | 'adolescent' | 'adult';

/** Obergrenze der Begleiter – gilt für Einladen, Nachwuchs und Import. */
export const MAX_PET_COMPANIONS = 6;

export interface PetCompanionRecord {
  id: string;
  type: CompanionPetType;
  name: string;
  personality: string;
  personalityId?: CompanionPersonalityKey;
  homeAreaId?: AreaId | 'all';
  createdAt: number;
  hunger?: number;
  thirst?: number;
  energy?: number;
  mood?: number;
  growthStage?: PetGrowthStage;
  parentIds?: [string, string];
  coatVariant?: number;
  /** Fester Partner (Paarbindung), symmetrisch auf beiden Tieren. */
  partnerId?: string;
  /** Zeitpunkt des letzten erfolgreichen Nachwuchses (Cooldown). */
  lastBredAt?: number;
  /** Geburtsort (bei den Eltern / im Nest) für den ersten Spawn. */
  spawnHint?: { areaId: AreaId; x: number; z: number };
}

/** Entenei im Nest, bis das Küken schlüpft. */
export interface PetEggRecord {
  id: string;
  type: 'duck';
  parentIds: [string, string];
  areaId: AreaId;
  nestId?: string;
  x: number;
  z: number;
  laidAt: number;
  hatchAt: number;
  homeAreaId: AreaId | 'all';
}

export interface PersonalContentVault {
  version: number;
  updatedAt: number;
  migratedLegacyNotes: boolean;
  personalNotes: PersonalMemoryNote[];
  customMoments: CustomMomentRecord[];
  surprises: SurpriseRecord[];
  keepsakePhotos: PersonalPhotoAsset[];
  petCompanions?: PetCompanionRecord[];
  petEggs?: PetEggRecord[];
}

export function createStarterMomoCompanion(
  now = Date.now(),
): PetCompanionRecord {
  return {
    id: 'starter-momo-rabbit',
    type: 'rabbit',
    name: 'Momo',
    personality: 'Neugierig & sanft',
    personalityId: 'curious',
    homeAreaId: 'all',
    createdAt: now,
  };
}

export function createDefaultPersonalContentVault(
  now = Date.now(),
): PersonalContentVault {
  return {
    version: PERSONAL_CONTENT_SCHEMA_VERSION,
    updatedAt: now,
    migratedLegacyNotes: false,
    personalNotes: [],
    customMoments: [],
    surprises: [],
    keepsakePhotos: [],
    petCompanions: [createStarterMomoCompanion(now)],
    petEggs: [],
  };
}

function isTuple3(value: unknown): value is [number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((n) => typeof n === 'number' && Number.isFinite(n))
  );
}

function normalizePersonalNotes(raw: unknown): PersonalMemoryNote[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(
      (n): n is PersonalMemoryNote =>
        Boolean(n) &&
        typeof n === 'object' &&
        typeof (n as PersonalMemoryNote).id === 'string' &&
        typeof (n as PersonalMemoryNote).text === 'string' &&
        typeof (n as PersonalMemoryNote).createdAt === 'number',
    )
    .map((n) => ({
      id: n.id,
      title: typeof n.title === 'string' && n.title.trim() ? n.title : 'Kleiner Gartenmoment',
      text: n.text,
      createdAt: n.createdAt,
    }));
}

function normalizeCustomMoments(raw: unknown): CustomMomentRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: CustomMomentRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const m = item as Partial<CustomMomentRecord>;
    if (typeof m.id !== 'string' || !m.id.trim()) continue;
    valid.push({
      id: m.id,
      title:
        typeof m.title === 'string' && m.title.trim()
          ? m.title.trim()
          : 'Unbenannter Moment',
      quote: typeof m.quote === 'string' ? m.quote : undefined,
      story: typeof m.story === 'string' ? m.story : undefined,
      photoDataUrl: typeof m.photoDataUrl === 'string' ? m.photoDataUrl : undefined,
      dateLabel: typeof m.dateLabel === 'string' ? m.dateLabel : undefined,
      locationLabel: typeof m.locationLabel === 'string' ? m.locationLabel : undefined,
      linkedSpeciesId:
        typeof m.linkedSpeciesId === 'string' ? m.linkedSpeciesId : undefined,
      linkedDecorationId:
        typeof m.linkedDecorationId === 'string' ? m.linkedDecorationId : undefined,
      areaId: typeof m.areaId === 'string' ? (m.areaId as AreaId) : undefined,
      gardenPosition: isTuple3(m.gardenPosition) ? m.gardenPosition : undefined,
      presentation:
        typeof m.presentation === 'string'
          ? (m.presentation as MomentPresentationStyle)
          : 'letter',
      unlockCondition:
        m.unlockCondition && typeof m.unlockCondition === 'object'
          ? m.unlockCondition
          : { type: 'always' },
      secret: Boolean(m.secret),
      repeatable: Boolean(m.repeatable),
      cooldownSec:
        typeof m.cooldownSec === 'number' &&
        Number.isFinite(m.cooldownSec) &&
        m.cooldownSec > 0
          ? Math.round(m.cooldownSec)
          : undefined,
      enabled: typeof m.enabled === 'boolean' ? m.enabled : true,
      createdAt:
        typeof m.createdAt === 'number' && Number.isFinite(m.createdAt)
          ? m.createdAt
          : Date.now(),
      updatedAt:
        typeof m.updatedAt === 'number' && Number.isFinite(m.updatedAt)
          ? m.updatedAt
          : Date.now(),
    });
  }
  return valid;
}

function normalizeSurprises(raw: unknown): SurpriseRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: SurpriseRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const s = item as Partial<SurpriseRecord>;
    if (typeof s.id !== 'string' || !s.id.trim()) continue;
    valid.push({
      id: s.id,
      category:
        typeof s.category === 'string'
          ? (s.category as SurpriseCategory)
          : 'message',
      title:
        typeof s.title === 'string' && s.title.trim()
          ? s.title.trim()
          : 'Kleine Überraschung',
      content: typeof s.content === 'string' ? s.content : '',
      imageDataUrl: typeof s.imageDataUrl === 'string' ? s.imageDataUrl : undefined,
      soundId: typeof s.soundId === 'string' ? s.soundId : 'none',
      triggerType:
        typeof s.triggerType === 'string'
          ? (s.triggerType as SurpriseTriggerType)
          : 'visit-area',
      targetAreaId:
        typeof s.targetAreaId === 'string' ? (s.targetAreaId as AreaId) : undefined,
      targetSpeciesId:
        typeof s.targetSpeciesId === 'string' ? s.targetSpeciesId : undefined,
      targetMomentId:
        typeof s.targetMomentId === 'string' ? s.targetMomentId : undefined,
      targetTimeOfDay:
        s.targetTimeOfDay === 'morning' ||
        s.targetTimeOfDay === 'day' ||
        s.targetTimeOfDay === 'golden' ||
        s.targetTimeOfDay === 'night'
          ? s.targetTimeOfDay
          : undefined,
      targetCount: typeof s.targetCount === 'number' ? s.targetCount : undefined,
      scheduledAtIso:
        typeof s.scheduledAtIso === 'string' ? s.scheduledAtIso : undefined,
      areaId:
        typeof s.areaId === 'string' ? (s.areaId as AreaId) : 'first-meadow',
      position: isTuple3(s.position) ? s.position : undefined,
      hiddenUntilTriggered:
        typeof s.hiddenUntilTriggered === 'boolean' ? s.hiddenUntilTriggered : true,
      repeatable: Boolean(s.repeatable),
      cooldownSec:
        typeof s.cooldownSec === 'number' &&
        Number.isFinite(s.cooldownSec) &&
        s.cooldownSec > 0
          ? Math.round(s.cooldownSec)
          : undefined,
      linkedMomentId:
        typeof s.linkedMomentId === 'string' ? s.linkedMomentId : undefined,
      rewardSpeciesId:
        typeof s.rewardSpeciesId === 'string' ? s.rewardSpeciesId : undefined,
      rewardDecorationId:
        typeof s.rewardDecorationId === 'string' ? s.rewardDecorationId : undefined,
      enabled: typeof s.enabled === 'boolean' ? s.enabled : true,
      createdAt:
        typeof s.createdAt === 'number' && Number.isFinite(s.createdAt)
          ? s.createdAt
          : Date.now(),
      updatedAt:
        typeof s.updatedAt === 'number' && Number.isFinite(s.updatedAt)
          ? s.updatedAt
          : Date.now(),
    });
  }
  return valid;
}

function normalizePhotos(raw: unknown): PersonalPhotoAsset[] {
  if (!Array.isArray(raw)) return [];
  const valid: PersonalPhotoAsset[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Partial<PersonalPhotoAsset>;
    if (
      typeof p.id !== 'string' ||
      typeof p.dataUrl !== 'string' ||
      typeof p.createdAt !== 'number'
    ) {
      continue;
    }
    valid.push({
      id: p.id,
      label: typeof p.label === 'string' ? p.label : undefined,
      dataUrl: p.dataUrl,
      areaId: typeof p.areaId === 'string' ? (p.areaId as AreaId) : undefined,
      filterId: typeof p.filterId === 'string' ? p.filterId : undefined,
      createdAt: p.createdAt,
    });
  }
  return valid;
}

const VALID_PET_TYPES: ReadonlyArray<CompanionPetType> = [
  'rabbit',
  'cat',
  'dog',
  'hedgehog',
  'duck',
];

const VALID_PERSONALITY_KEYS: ReadonlyArray<CompanionPersonalityKey> = [
  'curious',
  'cuddly',
  'playful',
  'cozy',
  'water-lover',
];

const VALID_GROWTH_STAGES: ReadonlyArray<PetGrowthStage> = [
  'juvenile',
  'adolescent',
  'adult',
];

function clampPetStat(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.min(100, Math.round(val)));
}

function normalizePetCompanions(raw: unknown): PetCompanionRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: PetCompanionRecord[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const p = item as Partial<PetCompanionRecord>;
    if (typeof p.id !== 'string' || !p.id.trim()) continue;
    const petType =
      p.type && VALID_PET_TYPES.includes(p.type) ? p.type : 'rabbit';
    const personalityId =
      p.personalityId && VALID_PERSONALITY_KEYS.includes(p.personalityId)
        ? p.personalityId
        : undefined;
    const homeAreaId =
      p.homeAreaId === 'all' || typeof p.homeAreaId === 'string'
        ? p.homeAreaId
        : 'all';
    const growthStage =
      p.growthStage && VALID_GROWTH_STAGES.includes(p.growthStage)
        ? p.growthStage
        : 'adult';
    const parentIds =
      Array.isArray(p.parentIds) &&
      p.parentIds.length === 2 &&
      typeof p.parentIds[0] === 'string' &&
      typeof p.parentIds[1] === 'string'
        ? ([p.parentIds[0], p.parentIds[1]] as [string, string])
        : undefined;
    valid.push({
      id: p.id,
      type: petType,
      name:
        typeof p.name === 'string' && p.name.trim() ? p.name.trim() : 'Momo',
      personality:
        typeof p.personality === 'string' && p.personality.trim()
          ? p.personality.trim()
          : 'Neugierig & sanft',
      personalityId,
      homeAreaId,
      createdAt:
        typeof p.createdAt === 'number' && Number.isFinite(p.createdAt)
          ? p.createdAt
          : Date.now(),
      hunger: clampPetStat(p.hunger, 84),
      thirst: clampPetStat(p.thirst, 86),
      energy: clampPetStat(p.energy, 88),
      mood: clampPetStat(p.mood, 90),
      growthStage,
      parentIds,
      partnerId:
        typeof p.partnerId === 'string' && p.partnerId.trim()
          ? p.partnerId
          : undefined,
      lastBredAt:
        typeof p.lastBredAt === 'number' &&
        Number.isFinite(p.lastBredAt) &&
        p.lastBredAt > 0
          ? p.lastBredAt
          : undefined,
      spawnHint:
        p.spawnHint &&
        typeof p.spawnHint === 'object' &&
        typeof p.spawnHint.areaId === 'string' &&
        typeof p.spawnHint.x === 'number' &&
        Number.isFinite(p.spawnHint.x) &&
        typeof p.spawnHint.z === 'number' &&
        Number.isFinite(p.spawnHint.z)
          ? { areaId: p.spawnHint.areaId, x: p.spawnHint.x, z: p.spawnHint.z }
          : undefined,
      coatVariant:
        typeof p.coatVariant === 'number' && Number.isFinite(p.coatVariant)
          ? Math.max(0, Math.min(2, Math.round(p.coatVariant)))
          : 0,
    });
  }
  // Cap vor der Referenzbereinigung, damit keine Eltern außerhalb der
  // Obergrenze als verwaiste parentIds zurückbleiben.
  return sanitizePetCompanionReferences(
    sanitizePetCompanionReferences(valid).slice(0, MAX_PET_COMPANIONS),
  );
}

/**
 * Räumt Referenzen zwischen Begleitern auf: doppelte IDs (erste gewinnt),
 * verwaiste/selbstbezügliche `parentIds` (z. B. nach dem Löschen eines
 * Elternteils) und einseitige oder widersprüchliche `partnerId`s.
 * Eltern bleiben nur erhalten, wenn beide noch existieren.
 */
export function sanitizePetCompanionReferences(
  pets: readonly PetCompanionRecord[],
): PetCompanionRecord[] {
  const seen = new Set<string>();
  const deduped = pets.filter((pet) => {
    if (seen.has(pet.id)) return false;
    seen.add(pet.id);
    return true;
  });
  const ids = new Set(deduped.map((p) => p.id));
  // Partnerbindung symmetrisch machen; bei Konflikten gewinnt der erste Anspruch.
  const partnerOf = new Map<string, string>();
  for (const pet of deduped) {
    const partnerId = pet.partnerId;
    if (!partnerId || partnerId === pet.id || !ids.has(partnerId)) continue;
    if (partnerOf.has(pet.id) || partnerOf.has(partnerId)) continue;
    partnerOf.set(pet.id, partnerId);
    partnerOf.set(partnerId, pet.id);
  }
  return deduped.map((pet) => {
    const parentIds =
      pet.parentIds &&
      pet.parentIds[0] !== pet.parentIds[1] &&
      pet.parentIds[0] !== pet.id &&
      pet.parentIds[1] !== pet.id &&
      ids.has(pet.parentIds[0]) &&
      ids.has(pet.parentIds[1])
        ? pet.parentIds
        : undefined;
    const partnerId = partnerOf.get(pet.id);
    if (parentIds === pet.parentIds && partnerId === pet.partnerId) return pet;
    return { ...pet, parentIds, partnerId };
  });
}

function normalizePetEggs(raw: unknown): PetEggRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: PetEggRecord[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<PetEggRecord>;
    if (typeof e.id !== 'string' || !e.id.trim() || seen.has(e.id)) continue;
    if (
      !Array.isArray(e.parentIds) ||
      e.parentIds.length !== 2 ||
      typeof e.parentIds[0] !== 'string' ||
      typeof e.parentIds[1] !== 'string' ||
      e.parentIds[0] === e.parentIds[1]
    ) {
      continue;
    }
    if (
      typeof e.x !== 'number' || !Number.isFinite(e.x) ||
      typeof e.z !== 'number' || !Number.isFinite(e.z) ||
      typeof e.laidAt !== 'number' || !Number.isFinite(e.laidAt) ||
      typeof e.hatchAt !== 'number' || !Number.isFinite(e.hatchAt)
    ) {
      continue;
    }
    seen.add(e.id);
    valid.push({
      id: e.id,
      type: 'duck',
      parentIds: [e.parentIds[0], e.parentIds[1]],
      areaId: typeof e.areaId === 'string' ? e.areaId : 'first-meadow',
      nestId: typeof e.nestId === 'string' ? e.nestId : undefined,
      x: e.x,
      z: e.z,
      laidAt: e.laidAt,
      hatchAt: Math.max(e.hatchAt, e.laidAt),
      homeAreaId:
        e.homeAreaId === 'all' || typeof e.homeAreaId === 'string'
          ? e.homeAreaId
          : 'all',
    });
    if (valid.length >= 3) break;
  }
  return valid;
}

export function normalizePersonalContentVault(raw: unknown): PersonalContentVault {
  const defaults = createDefaultPersonalContentVault();
  if (!raw || typeof raw !== 'object') return defaults;
  const candidate = raw as Partial<PersonalContentVault>;
  const sourceVersion =
    typeof candidate.version === 'number' && Number.isFinite(candidate.version)
      ? candidate.version
      : 1;
  let normalizedPets = normalizePetCompanions(candidate.petCompanions);
  if (sourceVersion < 2 && normalizedPets.length === 0) {
    normalizedPets = [createStarterMomoCompanion(defaults.updatedAt)];
  }

  return {
    version: PERSONAL_CONTENT_SCHEMA_VERSION,
    updatedAt:
      typeof candidate.updatedAt === 'number' && Number.isFinite(candidate.updatedAt)
        ? candidate.updatedAt
        : defaults.updatedAt,
    migratedLegacyNotes: Boolean(candidate.migratedLegacyNotes),
    personalNotes: normalizePersonalNotes(candidate.personalNotes),
    customMoments: normalizeCustomMoments(candidate.customMoments),
    surprises: normalizeSurprises(candidate.surprises),
    keepsakePhotos: normalizePhotos(candidate.keepsakePhotos),
    petCompanions: normalizedPets,
    petEggs: normalizePetEggs(candidate.petEggs),
  };
}
