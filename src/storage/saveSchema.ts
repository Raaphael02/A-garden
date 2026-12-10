import * as THREE from 'three';
import type { CameraPresetId } from '../camera/cameraPresets';
import type { TimeOfDayMode, WeatherMode } from '../world/atmosphereCatalog';
import {
  clampWaterLevelOffset,
  type WaterLevelSaveState,
} from '../world/waterLevel';

export type { WaterLevelSaveState };

export const SAVE_SCHEMA_VERSION = 1;

export type AreaId =
  | 'first-meadow'
  | 'memory-forest'
  | 'evening-field'
  | 'star-garden'
  | 'greenhouse'
  | 'treehouse'
  | 'secret-grove'
  | 'sunlit-glade'
  | 'whispering-brook';

export interface CameraPoseSave {
  position: [number, number, number];
  target: [number, number, number];
  presetId: CameraPresetId | null;
}

export type HouseWallTheme =
  | 'warm-oak'
  | 'sage-cottage'
  | 'cream-linen'
  | 'lavender-dusk';

export type HouseRugStyle =
  | 'cream-woven'
  | 'rose-meadow'
  | 'moss-braid'
  | 'starry-navy';

export type HouseLightingWarmth = 'candle' | 'golden' | 'moonlight';

export interface HouseInteriorCustomization {
  wallTheme: HouseWallTheme;
  rugStyle: HouseRugStyle;
  lightingWarmth: HouseLightingWarmth;
  extraFairyLights: boolean;
  freshBouquets: boolean;
}

export interface UserSettingsSave {
  hudVisible: boolean;
  highQuality: boolean;
  timeOfDay: TimeOfDayMode;
  weatherMode: WeatherMode;
  houseInterior?: HouseInteriorCustomization;
  worldLighting?: WorldLightingConfig;
}

export interface PlantGeneticTraits {
  petalColor: string;
  secondaryColor?: string;
  scaleMultiplier: number;
  glowIntensity: number;
  variantLabel?: string;
  generation?: number;
  parentSpeciesIds?: [string, string];
}

export interface BredSeedPacket {
  id: string;
  speciesId: string;
  label: string;
  traits: PlantGeneticTraits;
  count: number;
  createdAt: number;
}

export interface PlantInstanceRecord {
  id: string;
  speciesId: string;
  areaId: AreaId;
  position: [number, number, number];
  rotationY: number;
  plantedAt: number;
  lastWateredAt: number;
  moisture?: number; // 0.0 -> 1.0 persistent soil moisture level
  /** Optionaler Nährstoffvorrat 0..1 (Myzelnetzwerk); fehlt in alten Saves. */
  soilNutrients?: number;
  lastHarvestedAt?: number;
  growthProgress: number; // 0.0 -> 1.0
  traits: PlantGeneticTraits;
}

export type DecorationMountType =
  | 'ground'
  | 'wall'
  | 'ceiling'
  | 'tree-branch'
  | 'railing'
  | 'pergola'
  | 'surface';

export type WorldLightingWarmth = 'candle' | 'amber' | 'moonlight' | 'rose' | 'emerald';

export interface WorldLightingConfig {
  fairyLightsOn: boolean;
  outdoorBrightness: number; // 0.2 -> 2.0
  outdoorWarmth: WorldLightingWarmth;
}

export function createDefaultWorldLighting(): WorldLightingConfig {
  return {
    fairyLightsOn: true,
    outdoorBrightness: 1.0,
    outdoorWarmth: 'amber',
  };
}

export interface DecorationRecord {
  id: string;
  itemId: string;
  areaId: AreaId;
  position: [number, number, number];
  rotationY: number;
  scale: number;
  mountType?: DecorationMountType;
}

export interface GardenStats {
  plantedCount: number;
  wateredCount: number;
  harvestedCount: number;
  crossbredCount?: number;
}

export interface PersonalMemoryNote {
  id: string;
  title: string;
  text: string;
  createdAt: number;
}

export interface PaperBoatSaveRecord {
  id: string;
  location: 'water' | 'held';
  x: number;
  z: number;
  yaw: number;
}

/**
 * Default fleet for fresh saves and legacy saves without a paperBoats field:
 * the primary boat at its pool spawn (keep in sync with PAPER_BOAT_SPECS in
 * world/props/paperBoatState.ts).
 */
export function createDefaultPaperBoatSaveRecords(): PaperBoatSaveRecord[] {
  return [
    { id: 'egg-paperboat-brook', location: 'water', x: 12.25, z: -11.95, yaw: 0 },
  ];
}

export function normalizePaperBoatSaveRecords(
  raw: unknown,
): PaperBoatSaveRecord[] {
  if (!Array.isArray(raw)) return createDefaultPaperBoatSaveRecords();
  const seen = new Set<string>();
  const records: PaperBoatSaveRecord[] = [];
  let heldSeen = false;
  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const candidate = entry as Partial<PaperBoatSaveRecord>;
    if (typeof candidate.id !== 'string' || seen.has(candidate.id)) continue;
    if (
      typeof candidate.x !== 'number' ||
      !Number.isFinite(candidate.x) ||
      typeof candidate.z !== 'number' ||
      !Number.isFinite(candidate.z)
    ) {
      continue;
    }
    seen.add(candidate.id);
    // At most one boat can be held; extra held records fall back to water.
    const location =
      candidate.location === 'held' && !heldSeen ? 'held' : 'water';
    if (location === 'held') heldSeen = true;
    records.push({
      id: candidate.id,
      location,
      x: candidate.x,
      z: candidate.z,
      yaw:
        typeof candidate.yaw === 'number' && Number.isFinite(candidate.yaw)
          ? candidate.yaw
          : 0,
    });
    if (records.length >= 3) break;
  }
  return records.length > 0 ? records : createDefaultPaperBoatSaveRecords();
}

export interface AreaBowlLevelState {
  food: number; // 0.0 -> 1.0
  water: number; // 0.0 -> 1.0
  updatedAt: number;
}

export interface GardenSaveData {
  version: number;
  initializedStarter: boolean;
  initializedDecorations?: boolean;
  updatedAt: number;
  lastSavedArea: AreaId;
  unlockedAreas: AreaId[];
  plants: PlantInstanceRecord[];
  decorations: DecorationRecord[];
  bredSeeds?: BredSeedPacket[];
  inventory: Record<string, number>;
  completedTaskIds: string[];
  claimedTaskIds: string[];
  discoveredSpeciesIds: string[];
  /** Entdeckte Easter Eggs (früher eigener localStorage-Key). */
  discoveredEasterEggIds?: string[];
  /** Entdeckte Inspectable-Geheimnisse (früher nur flüchtiger Store). */
  discoveredSecretFeatureIds?: string[];
  /** Entdeckte Archäologie-Fundorte (fehlt in alten Spielständen). */
  discoveredArchaeologyIds?: string[];
  unlockedMemoryIds: string[];
  visitedAreaIds?: AreaId[];
  triggeredSurpriseIds?: string[];
  momentTriggerTimestamps?: Record<string, number>;
  surpriseTriggerTimestamps?: Record<string, number>;
  personalNotes?: PersonalMemoryNote[];
  hasSeenWelcome?: boolean;
  areaBowlLevels?: Partial<Record<AreaId, AreaBowlLevelState>>;
  paperBoats?: PaperBoatSaveRecord[];
  /** Dynamischer Wasserstand (fehlt in alten Spielständen = Basispegel). */
  waterLevel?: WaterLevelSaveState;
  stats: GardenStats;
}

export function createDefaultHouseInterior(): HouseInteriorCustomization {
  return {
    wallTheme: 'warm-oak',
    rugStyle: 'cream-woven',
    lightingWarmth: 'candle',
    extraFairyLights: true,
    freshBouquets: true,
  };
}

export function createDefaultUserSettings(): UserSettingsSave {
  return {
    hudVisible: true,
    highQuality: true,
    timeOfDay: 'auto',
    weatherMode: 'clear',
    houseInterior: createDefaultHouseInterior(),
    worldLighting: createDefaultWorldLighting(),
  };
}

export function createDefaultGardenSaveData(now = Date.now()): GardenSaveData {
  return {
    version: SAVE_SCHEMA_VERSION,
    initializedStarter: false,
    initializedDecorations: false,
    updatedAt: now,
    lastSavedArea: 'first-meadow',
    unlockedAreas: ['first-meadow'],
    plants: [],
    decorations: [],
    bredSeeds: [],
    inventory: {},
    completedTaskIds: [],
    claimedTaskIds: [],
    discoveredSpeciesIds: [],
    discoveredEasterEggIds: [],
    discoveredSecretFeatureIds: [],
    discoveredArchaeologyIds: [],
    unlockedMemoryIds: [],
    visitedAreaIds: ['first-meadow'],
    triggeredSurpriseIds: [],
    momentTriggerTimestamps: {},
    surpriseTriggerTimestamps: {},
    personalNotes: [],
    hasSeenWelcome: false,
    paperBoats: createDefaultPaperBoatSaveRecords(),
    waterLevel: { offset: 0, updatedAt: now },
    stats: {
      plantedCount: 0,
      wateredCount: 0,
      harvestedCount: 0,
      crossbredCount: 0,
    },
  };
}

function normalizeStringIdList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const id of raw) {
    if (typeof id !== 'string' || id.length === 0 || seen.has(id)) continue;
    seen.add(id);
    result.push(id);
  }
  return result;
}

function normalizeTimestampMap(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof key === 'string' && typeof val === 'number' && Number.isFinite(val)) {
      result[key] = val;
    }
  }
  return result;
}

function isTuple3(value: unknown): value is [number, number, number] {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((v) => typeof v === 'number' && Number.isFinite(v))
  );
}

export function normalizeCameraPoseSave(raw: unknown): CameraPoseSave | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Partial<CameraPoseSave>;
  if (!isTuple3(candidate.position) || !isTuple3(candidate.target)) {
    return null;
  }
  const validPresetIds: ReadonlyArray<CameraPresetId> = [
    'overview',
    'bench',
    'pond',
    'meadow',
  ];
  const presetId =
    candidate.presetId && validPresetIds.includes(candidate.presetId)
      ? candidate.presetId
      : null;

  return {
    position: candidate.position,
    target: candidate.target,
    presetId,
  };
}

const VALID_TIME_MODES: ReadonlyArray<TimeOfDayMode> = [
  'auto',
  'morning',
  'day',
  'golden',
  'night',
];

const VALID_WALL_THEMES: ReadonlyArray<HouseWallTheme> = [
  'warm-oak',
  'sage-cottage',
  'cream-linen',
  'lavender-dusk',
];

const VALID_RUG_STYLES: ReadonlyArray<HouseRugStyle> = [
  'cream-woven',
  'rose-meadow',
  'moss-braid',
  'starry-navy',
];

const VALID_LIGHT_WARMTHS: ReadonlyArray<HouseLightingWarmth> = [
  'candle',
  'golden',
  'moonlight',
];

export function normalizeHouseInterior(
  raw: unknown,
): HouseInteriorCustomization {
  const defaults = createDefaultHouseInterior();
  if (!raw || typeof raw !== 'object') return defaults;
  const candidate = raw as Partial<HouseInteriorCustomization>;
  return {
    wallTheme:
      candidate.wallTheme && VALID_WALL_THEMES.includes(candidate.wallTheme)
        ? candidate.wallTheme
        : defaults.wallTheme,
    rugStyle:
      candidate.rugStyle && VALID_RUG_STYLES.includes(candidate.rugStyle)
        ? candidate.rugStyle
        : defaults.rugStyle,
    lightingWarmth:
      candidate.lightingWarmth &&
      VALID_LIGHT_WARMTHS.includes(candidate.lightingWarmth)
        ? candidate.lightingWarmth
        : defaults.lightingWarmth,
    extraFairyLights:
      typeof candidate.extraFairyLights === 'boolean'
        ? candidate.extraFairyLights
        : defaults.extraFairyLights,
    freshBouquets:
      typeof candidate.freshBouquets === 'boolean'
        ? candidate.freshBouquets
        : defaults.freshBouquets,
  };
}

const VALID_LIGHTING_WARMTHS: ReadonlyArray<WorldLightingWarmth> = [
  'candle',
  'amber',
  'moonlight',
  'rose',
  'emerald',
];

export function normalizeWorldLighting(raw: unknown): WorldLightingConfig {
  const defaults = createDefaultWorldLighting();
  if (!raw || typeof raw !== 'object') return defaults;
  const candidate = raw as Partial<WorldLightingConfig>;
  return {
    fairyLightsOn:
      typeof candidate.fairyLightsOn === 'boolean'
        ? candidate.fairyLightsOn
        : defaults.fairyLightsOn,
    outdoorBrightness:
      typeof candidate.outdoorBrightness === 'number'
        ? THREE.MathUtils.clamp(candidate.outdoorBrightness, 0.2, 2.0)
        : defaults.outdoorBrightness,
    outdoorWarmth:
      candidate.outdoorWarmth && VALID_LIGHTING_WARMTHS.includes(candidate.outdoorWarmth)
        ? candidate.outdoorWarmth
        : defaults.outdoorWarmth,
  };
}

export function normalizeUserSettings(raw: unknown): UserSettingsSave {
  const defaults = createDefaultUserSettings();
  if (!raw || typeof raw !== 'object') return defaults;
  const candidate = raw as Partial<UserSettingsSave>;
  return {
    hudVisible:
      typeof candidate.hudVisible === 'boolean'
        ? candidate.hudVisible
        : defaults.hudVisible,
    highQuality:
      typeof candidate.highQuality === 'boolean'
        ? candidate.highQuality
        : defaults.highQuality,
    timeOfDay:
      candidate.timeOfDay && VALID_TIME_MODES.includes(candidate.timeOfDay)
        ? candidate.timeOfDay
        : defaults.timeOfDay,
    weatherMode:
      candidate.weatherMode &&
      [
        'auto',
        'clear',
        'cloudy',
        'foggy',
        'light-rain',
        'rain',
        'heavy-rain',
        'thunderstorm',
        'snow',
      ].includes(candidate.weatherMode)
        ? candidate.weatherMode
        : defaults.weatherMode,
    houseInterior: normalizeHouseInterior(candidate.houseInterior),
    worldLighting: normalizeWorldLighting(candidate.worldLighting),
  };
}

export function normalizeWaterLevelSaveState(
  raw: unknown,
  fallbackUpdatedAt: number,
): WaterLevelSaveState {
  if (!raw || typeof raw !== 'object') {
    return { offset: 0, updatedAt: fallbackUpdatedAt };
  }
  const candidate = raw as Partial<WaterLevelSaveState>;
  return {
    offset: clampWaterLevelOffset(
      typeof candidate.offset === 'number' ? candidate.offset : 0,
    ),
    updatedAt:
      typeof candidate.updatedAt === 'number' &&
      Number.isFinite(candidate.updatedAt)
        ? candidate.updatedAt
        : fallbackUpdatedAt,
  };
}

export function normalizeGardenSaveData(raw: unknown): GardenSaveData {
  const defaults = createDefaultGardenSaveData();
  if (!raw || typeof raw !== 'object') return defaults;
  const candidate = raw as Partial<GardenSaveData>;

  return {
    version: SAVE_SCHEMA_VERSION,
    initializedStarter:
      typeof candidate.initializedStarter === 'boolean'
        ? candidate.initializedStarter
        : (Array.isArray(candidate.plants) && candidate.plants.length > 0) ||
          (Array.isArray(candidate.discoveredSpeciesIds) &&
            candidate.discoveredSpeciesIds.length > 0),
    initializedDecorations:
      typeof candidate.initializedDecorations === 'boolean'
        ? candidate.initializedDecorations
        : Array.isArray(candidate.decorations) && candidate.decorations.length > 0,
    updatedAt:
      typeof candidate.updatedAt === 'number' && Number.isFinite(candidate.updatedAt)
        ? candidate.updatedAt
        : defaults.updatedAt,
    lastSavedArea:
      typeof candidate.lastSavedArea === 'string'
        ? (candidate.lastSavedArea as AreaId)
        : defaults.lastSavedArea,
    unlockedAreas:
      Array.isArray(candidate.unlockedAreas) && candidate.unlockedAreas.length > 0
        ? (candidate.unlockedAreas.filter((a) => typeof a === 'string') as AreaId[])
        : defaults.unlockedAreas,
    plants: Array.isArray(candidate.plants) ? candidate.plants : [],
    decorations: Array.isArray(candidate.decorations) ? candidate.decorations : [],
    bredSeeds: Array.isArray(candidate.bredSeeds) ? candidate.bredSeeds : [],
    inventory:
      candidate.inventory && typeof candidate.inventory === 'object'
        ? candidate.inventory
        : {},
    completedTaskIds: Array.isArray(candidate.completedTaskIds)
      ? candidate.completedTaskIds.filter((id) => typeof id === 'string')
      : [],
    claimedTaskIds: Array.isArray(candidate.claimedTaskIds)
      ? candidate.claimedTaskIds.filter((id) => typeof id === 'string')
      : [],
    discoveredSpeciesIds: Array.isArray(candidate.discoveredSpeciesIds)
      ? candidate.discoveredSpeciesIds.filter((id) => typeof id === 'string')
      : [],
    discoveredEasterEggIds: normalizeStringIdList(
      candidate.discoveredEasterEggIds,
    ),
    discoveredSecretFeatureIds: normalizeStringIdList(
      candidate.discoveredSecretFeatureIds,
    ),
    discoveredArchaeologyIds: normalizeStringIdList(
      candidate.discoveredArchaeologyIds,
    ),
    unlockedMemoryIds: Array.isArray(candidate.unlockedMemoryIds)
      ? candidate.unlockedMemoryIds.filter((id) => typeof id === 'string')
      : [],
    visitedAreaIds: (() => {
      const lastArea =
        typeof candidate.lastSavedArea === 'string'
          ? (candidate.lastSavedArea as AreaId)
          : defaults.lastSavedArea;
      const list = Array.isArray(candidate.visitedAreaIds)
        ? (candidate.visitedAreaIds.filter((a) => typeof a === 'string') as AreaId[])
        : ['first-meadow' as AreaId];
      return list.includes(lastArea) ? list : [...list, lastArea];
    })(),
    triggeredSurpriseIds: Array.isArray(candidate.triggeredSurpriseIds)
      ? candidate.triggeredSurpriseIds.filter((id) => typeof id === 'string')
      : [],
    momentTriggerTimestamps: normalizeTimestampMap(
      candidate.momentTriggerTimestamps,
    ),
    surpriseTriggerTimestamps: normalizeTimestampMap(
      candidate.surpriseTriggerTimestamps,
    ),
    personalNotes: Array.isArray(candidate.personalNotes)
      ? candidate.personalNotes.filter(
          (n): n is PersonalMemoryNote =>
            Boolean(n) &&
            typeof n.id === 'string' &&
            typeof n.text === 'string' &&
            typeof n.createdAt === 'number',
        )
      : [],
    hasSeenWelcome:
      typeof candidate.hasSeenWelcome === 'boolean'
        ? candidate.hasSeenWelcome
        : Boolean(candidate.initializedStarter),
    areaBowlLevels: (() => {
      const rawBowls = candidate.areaBowlLevels;
      if (!rawBowls || typeof rawBowls !== 'object') return {};
      const normalized: Partial<Record<AreaId, AreaBowlLevelState>> = {};
      for (const [key, entry] of Object.entries(rawBowls)) {
        if (!entry || typeof entry !== 'object') continue;
        const b = entry as Partial<AreaBowlLevelState>;
        normalized[key as AreaId] = {
          food:
            typeof b.food === 'number' && Number.isFinite(b.food)
              ? THREE.MathUtils.clamp(b.food, 0, 1)
              : 0.9,
          water:
            typeof b.water === 'number' && Number.isFinite(b.water)
              ? THREE.MathUtils.clamp(b.water, 0, 1)
              : 0.9,
          updatedAt:
            typeof b.updatedAt === 'number' && Number.isFinite(b.updatedAt)
              ? b.updatedAt
              : defaults.updatedAt,
        };
      }
      return normalized;
    })(),
    paperBoats: normalizePaperBoatSaveRecords(candidate.paperBoats),
    waterLevel: normalizeWaterLevelSaveState(
      candidate.waterLevel,
      typeof candidate.updatedAt === 'number' &&
        Number.isFinite(candidate.updatedAt)
        ? candidate.updatedAt
        : defaults.updatedAt,
    ),
    stats: {
      plantedCount:
        typeof candidate.stats?.plantedCount === 'number'
          ? candidate.stats.plantedCount
          : 0,
      wateredCount:
        typeof candidate.stats?.wateredCount === 'number'
          ? candidate.stats.wateredCount
          : 0,
      harvestedCount:
        typeof candidate.stats?.harvestedCount === 'number'
          ? candidate.stats.harvestedCount
          : 0,
      crossbredCount:
        typeof candidate.stats?.crossbredCount === 'number'
          ? candidate.stats.crossbredCount
          : 0,
    },
  };
}
