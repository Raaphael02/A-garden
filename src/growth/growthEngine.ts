import {
  getPlantSpecies,
  type GrowthStage,
  type MoistureNeedLevel,
} from '../plants/plantCatalog';
import { gameRandom, type RandomSource } from '../core/random';
import type { PlantInstanceRecord } from '../storage/saveSchema';
import { getGardenArea } from '../world/areasCatalog';
import {
  getAtmosphereElapsedSec,
  getEffectiveWeatherMode,
  type WeatherMode,
} from '../world/atmosphereCatalog';

export const WATERED_DURATION_MS = 180_000; // Legacy fallback duration
export const WATERED_GROWTH_MULTIPLIER = 2.25;
export const BASE_GROWTH_MULTIPLIER = 0.9;
export const OVERWATERED_THRESHOLD = 0.93;

export const GROWTH_STAGE_LABELS: Record<GrowthStage, string> = {
  seed: 'Samen',
  sprout: 'Keimling',
  bud: 'Knospe',
  bloom: 'Blüte',
};

export const MOISTURE_NEED_LABELS: Record<MoistureNeedLevel, string> = {
  low: 'Wenig Wasser',
  moderate: 'Mäßiger Durst',
  high: 'Liebt Feuchte',
};

export type PlantMoistureStatus =
  | 'dry'
  | 'low'
  | 'ideal'
  | 'moist'
  | 'overwatered';

export interface MoistureStatusInfo {
  ratio: number;
  pct: number;
  status: PlantMoistureStatus;
  label: string;
  needLabel: string;
  idealMin: number;
  idealMax: number;
  isOverwatered: boolean;
  needsWater: boolean;
}

export function getGrowthStage(progress: number): GrowthStage {
  if (progress < 0.18) return 'seed';
  if (progress < 0.52) return 'sprout';
  if (progress < 0.88) return 'bud';
  return 'bloom';
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Resolves soil moisture [0..1] for a plant record.
 * Falls back smoothly to legacy `lastWateredAt` decay for saves without `moisture`.
 */
export function getPlantMoistureRatio(
  plant: PlantInstanceRecord,
  now = Date.now(),
): number {
  if (typeof plant.moisture === 'number' && Number.isFinite(plant.moisture)) {
    return clamp01(plant.moisture);
  }
  if (plant.lastWateredAt <= 0) return 0;
  const elapsed = now - plant.lastWateredAt;
  if (elapsed >= WATERED_DURATION_MS) return 0;
  if (elapsed <= 0) return 0.72;
  return clamp01((1 - elapsed / WATERED_DURATION_MS) * 0.75);
}

export function isPlantWatered(
  plant: PlantInstanceRecord,
  now = Date.now(),
): boolean {
  return getPlantMoistureRatio(plant, now) >= 0.24;
}

export function getMoistureStatusInfo(
  plant: PlantInstanceRecord,
  now = Date.now(),
): MoistureStatusInfo {
  const species = getPlantSpecies(plant.speciesId);
  const idealMin = species?.idealMoistureRange[0] ?? 0.35;
  const idealMax = species?.idealMoistureRange[1] ?? 0.8;
  const needLevel: MoistureNeedLevel = species?.moistureNeed ?? 'moderate';
  const ratio = getPlantMoistureRatio(plant, now);
  const pct = Math.round(ratio * 100);

  let status: PlantMoistureStatus;
  let label: string;
  if (ratio > OVERWATERED_THRESHOLD || ratio > idealMax + 0.12) {
    status = 'overwatered';
    label = 'Sehr nass';
  } else if (ratio > idealMax) {
    status = 'moist';
    label = 'Gut durchfeuchtet';
  } else if (ratio >= idealMin) {
    status = 'ideal';
    label = 'Ideal feucht';
  } else if (ratio >= 0.18) {
    status = 'low';
    label = 'Leicht trocken';
  } else {
    status = 'dry';
    label = 'Trocken';
  }

  return {
    ratio,
    pct,
    status,
    label,
    needLabel: MOISTURE_NEED_LABELS[needLevel],
    idealMin,
    idealMax,
    isOverwatered: status === 'overwatered',
    needsWater: ratio < idealMin + 0.08,
  };
}

export interface WateringResult {
  plant: PlantInstanceRecord;
  beforeRatio: number;
  afterRatio: number;
  addedAmount: number;
  alreadySaturated: boolean;
  isNowOverwatered: boolean;
}

/**
 * Adds a realistic portion of water (~28% to ~38%) rather than jumping directly to 100%.
 * Allows multiple gentle waterings and prevents unbounded overwatering.
 */
export function waterPlantIncremental(
  plant: PlantInstanceRecord,
  now = Date.now(),
  pourAmount?: number,
  rng: RandomSource = gameRandom.next,
): WateringResult {
  const beforeRatio = getPlantMoistureRatio(plant, now);
  if (beforeRatio >= 0.96) {
    return {
      plant: {
        ...plant,
        moisture: clamp01(beforeRatio),
      },
      beforeRatio,
      afterRatio: beforeRatio,
      addedAmount: 0,
      alreadySaturated: true,
      isNowOverwatered: true,
    };
  }

  // Varying water pour amount per action (~29% - 37%)
  const defaultPour = 0.29 + rng() * 0.08;
  const effectivePour = pourAmount ?? defaultPour;
  const afterRatio = clamp01(beforeRatio + effectivePour);
  const addedAmount = Math.max(0, afterRatio - beforeRatio);
  const species = getPlantSpecies(plant.speciesId);
  const idealMax = species?.idealMoistureRange[1] ?? 0.8;

  return {
    plant: {
      ...plant,
      moisture: Number(afterRatio.toFixed(4)),
      lastWateredAt: now,
    },
    beforeRatio,
    afterRatio,
    addedAmount,
    alreadySaturated: false,
    isNowOverwatered: afterRatio > Math.max(OVERWATERED_THRESHOLD, idealMax + 0.1),
  };
}

function getWeatherMoistureDynamics(
  resolvedWeather: Exclude<WeatherMode, 'auto'>,
): { gainPerMin: number; rainCap: number; dryMultiplier: number } {
  switch (resolvedWeather) {
    case 'light-rain':
      // Gentle rain slowly moistens soil and stops around 76%
      return { gainPerMin: 0.075, rainCap: 0.76, dryMultiplier: 0.12 };
    case 'rain':
      return { gainPerMin: 0.16, rainCap: 0.88, dryMultiplier: 0.08 };
    case 'heavy-rain':
      return { gainPerMin: 0.28, rainCap: 0.96, dryMultiplier: 0.05 };
    case 'thunderstorm':
      return { gainPerMin: 0.35, rainCap: 0.99, dryMultiplier: 0.04 };
    case 'snow':
      // Langsames Schmelzwasser: befeuchtet behutsam, trocknet kaum.
      return { gainPerMin: 0.03, rainCap: 0.7, dryMultiplier: 0.25 };
    case 'foggy':
      return { gainPerMin: 0, rainCap: 0, dryMultiplier: 0.32 };
    case 'cloudy':
      return { gainPerMin: 0, rainCap: 0, dryMultiplier: 0.65 };
    case 'clear':
    default:
      return { gainPerMin: 0, rainCap: 0, dryMultiplier: 1.0 };
  }
}

function getMoistureGrowthMultiplier(
  moisture: number,
  idealMin: number,
  idealMax: number,
): number {
  if (moisture >= idealMin && moisture <= idealMax) {
    return WATERED_GROWTH_MULTIPLIER; // Optimal moisture
  }
  if (moisture > idealMax && moisture <= OVERWATERED_THRESHOLD) {
    return 1.85; // Slightly damp, still healthy
  }
  if (moisture > OVERWATERED_THRESHOLD) {
    return 1.3; // Waterlogged soil slows growth gently without harming plant
  }
  if (moisture >= 0.15) {
    const t = (moisture - 0.15) / Math.max(0.05, idealMin - 0.15);
    return BASE_GROWTH_MULTIPLIER + t * (WATERED_GROWTH_MULTIPLIER - BASE_GROWTH_MULTIPLIER) * 0.65;
  }
  return BASE_GROWTH_MULTIPLIER;
}

/**
 * Advances a single plant's soil moisture and growth deterministically between two timestamps.
 * Simulates weather-aware rain dampening, saturation caps, and post-rain evaporation
 * identically across real-time frames and offline catch-up.
 */
export function advancePlantGrowth(
  plant: PlantInstanceRecord,
  fromTimeMs: number,
  toTimeMs: number,
  weatherMode: WeatherMode = 'clear',
): PlantInstanceRecord {
  if (toTimeMs <= fromTimeMs) {
    return plant;
  }

  const species = getPlantSpecies(plant.speciesId);
  const idealMin = species?.idealMoistureRange[0] ?? 0.35;
  const idealMax = species?.idealMoistureRange[1] ?? 0.8;
  const lossPerMin = species?.moistureLossPerMin ?? 0.2;
  const bloomDurationSec = species?.bloomDurationSec ?? 60;
  const areaMultiplier = getGardenArea(plant.areaId).growthMultiplier;

  let moisture = getPlantMoistureRatio(plant, fromTimeMs);
  let progress = plant.growthProgress;

  // Cap simulation horizon at 2 hours of step integration (soil reaches equilibrium well before then),
  // and integrate any remaining dry baseline duration cleanly for ultra-long offline gaps.
  const totalElapsedMs = Math.max(0, toTimeMs - fromTimeMs);
  const MAX_SIM_SPAN_MS = 7_200_000; // 2 hours
  const simElapsedMs = Math.min(totalElapsedMs, MAX_SIM_SPAN_MS);
  const tailDryMs = totalElapsedMs - simElapsedMs;

  const STEP_MS = 10_000; // 10-second deterministic integration step
  let cursorMs = fromTimeMs;
  const simEndMs = fromTimeMs + simElapsedMs;

  while (cursorMs < simEndMs) {
    const dtMs = Math.min(STEP_MS, simEndMs - cursorMs);
    const dtMin = dtMs / 60_000;
    const midElapsedSec = getAtmosphereElapsedSec(cursorMs + dtMs * 0.5);
    const resolvedWeather = getEffectiveWeatherMode(weatherMode, midElapsedSec);
    const dyn = getWeatherMoistureDynamics(resolvedWeather);

    const prevM = moisture;
    if (dyn.gainPerMin > 0) {
      if (moisture < dyn.rainCap) {
        moisture = Math.min(dyn.rainCap, moisture + dyn.gainPerMin * dtMin);
      } else {
        // Soil is already wetter than this rain level's equilibrium: gently settle toward cap
        moisture = Math.max(
          dyn.rainCap,
          moisture - lossPerMin * 0.15 * dtMin,
        );
      }
    } else {
      moisture = Math.max(0, moisture - lossPerMin * dyn.dryMultiplier * dtMin);
    }

    if (progress < 1 && bloomDurationSec > 0) {
      const avgM = (prevM + moisture) * 0.5;
      const growthMult = getMoistureGrowthMultiplier(avgM, idealMin, idealMax);
      const effectiveSec = (dtMs / 1000) * growthMult * areaMultiplier;
      progress = Math.min(1, progress + effectiveSec / bloomDurationSec);
    }

    cursorMs += dtMs;
  }

  if (tailDryMs > 0) {
    // Long offline tail (>2h): dry soil equilibrates cleanly without dying
    const resolvedEnd = getEffectiveWeatherMode(
      weatherMode,
      getAtmosphereElapsedSec(toTimeMs),
    );
    const endDyn = getWeatherMoistureDynamics(resolvedEnd);
    if (endDyn.gainPerMin > 0) {
      moisture = Math.max(moisture, endDyn.rainCap);
    } else {
      moisture = 0;
    }
    if (progress < 1 && bloomDurationSec > 0) {
      const growthMult = getMoistureGrowthMultiplier(moisture, idealMin, idealMax);
      const effectiveSec = (tailDryMs / 1000) * growthMult * areaMultiplier;
      progress = Math.min(1, progress + effectiveSec / bloomDurationSec);
    }
  }

  const roundedMoisture = Number(clamp01(moisture).toFixed(4));
  const prevStoredMoisture =
    typeof plant.moisture === 'number' ? plant.moisture : -1;
  const moistureChanged = Math.abs(roundedMoisture - prevStoredMoisture) >= 0.002;
  const progressChanged = progress !== plant.growthProgress;

  if (!moistureChanged && !progressChanged) {
    return plant;
  }

  return {
    ...plant,
    growthProgress: progress,
    moisture: roundedMoisture,
  };
}

export interface GrowthTickSummary {
  plants: PlantInstanceRecord[];
  changed: boolean;
  stageTransitioned: boolean;
}

export function advanceAllPlants(
  plants: PlantInstanceRecord[],
  fromTimeMs: number,
  toTimeMs: number,
  weatherMode: WeatherMode = 'clear',
): GrowthTickSummary {
  if (plants.length === 0 || toTimeMs <= fromTimeMs) {
    return { plants, changed: false, stageTransitioned: false };
  }

  let changed = false;
  let stageTransitioned = false;

  const updated = plants.map((plant) => {
    const next = advancePlantGrowth(plant, fromTimeMs, toTimeMs, weatherMode);
    if (next !== plant) {
      changed = true;
      if (getGrowthStage(next.growthProgress) !== getGrowthStage(plant.growthProgress)) {
        stageTransitioned = true;
      }
    }
    return next;
  });

  return {
    plants: changed ? updated : plants,
    changed,
    stageTransitioned,
  };
}
