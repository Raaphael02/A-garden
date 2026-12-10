import {
  getPlantSpecies,
  type GrowthStage,
  type MoistureNeedLevel,
} from '../plants/plantCatalog';
import { gameRandom, type RandomSource } from '../core/random';
import type { PlantInstanceRecord } from '../storage/saveSchema';
import { getGardenArea } from '../world/areasCatalog';
import { getTimeDistortionFactor } from '../world/specialContents';
import {
  getAtmosphereElapsedSec,
  getEffectiveWeatherMode,
  type WeatherMode,
} from '../world/atmosphereCatalog';
import {
  buildMyceliumNetwork,
  myceliumSupport,
  stepMyceliumNetwork,
  type MyceliumNode,
} from '../ecosystem/myceliumNetwork';
import {
  soilDryingFactor,
  soilRainGainFactor,
  soilTypeForArea,
} from '../ecosystem/soilWater';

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
  // Zeitverzerrung im Sternengarten-Kern verlangsamt auch das Wachstum
  // (lokaler Faktor aus specialContents, sonst 1).
  const areaMultiplier =
    getGardenArea(plant.areaId).growthMultiplier *
    getTimeDistortionFactor(plant.areaId, plant.position[0], plant.position[2]);
  // Boden der Fläche moduliert Regenaufnahme/Trocknung (Wiese = loam = 1,
  // bisheriges Verhalten; Sand trocknet schneller, Torf hält Feuchte).
  const soilType = soilTypeForArea(plant.areaId);
  const soilRainGain = soilRainGainFactor(soilType);
  const soilDrying = soilDryingFactor(soilType);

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
        moisture = Math.min(
          dyn.rainCap,
          moisture + dyn.gainPerMin * soilRainGain * dtMin,
        );
      } else {
        // Soil is already wetter than this rain level's equilibrium: gently settle toward cap
        moisture = Math.max(
          dyn.rainCap,
          moisture - lossPerMin * 0.15 * soilDrying * dtMin,
        );
      }
    } else {
      moisture = Math.max(
        0,
        moisture - lossPerMin * dyn.dryMultiplier * soilDrying * dtMin,
      );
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

/** Standard-Nährstoffvorrat für Pflanzen aus Saves ohne `soilNutrients`. */
export const DEFAULT_SOIL_NUTRIENTS = 0.55;

/**
 * Myzel-Austausch zwischen benachbarten Pflanzen derselben Fläche:
 * Überschuss an Wasser/Nährstoffen fließt zu trockenen Nachbarn
 * (Reserve-/Ziel-Kappen in `stepMyceliumNetwork`), angeschlossene
 * Pflanzen bekommen einen kleinen Wachstums-Bonus. Das optionale
 * Save-Feld `soilNutrients` wird nur geschrieben, wenn sich der Wert
 * tatsächlich ändert – alte Spielstände bleiben unverändert lesbar.
 * Gibt bei keiner Änderung das Eingabe-Array identisch zurück.
 */
export function applyMyceliumExchange(
  plants: PlantInstanceRecord[],
  dtSec: number,
  nowMs: number,
): PlantInstanceRecord[] {
  if (plants.length < 2 || !Number.isFinite(dtSec) || dtSec <= 0) {
    return plants;
  }
  const nodes: MyceliumNode[] = plants.map((plant) => {
    const species = getPlantSpecies(plant.speciesId);
    const idealMin = species?.idealMoistureRange[0] ?? 0.35;
    const idealMax = species?.idealMoistureRange[1] ?? 0.8;
    return {
      id: plant.id,
      areaId: plant.areaId,
      x: plant.position[0],
      z: plant.position[2],
      moisture: getPlantMoistureRatio(plant, nowMs),
      nutrients: clamp01(plant.soilNutrients ?? DEFAULT_SOIL_NUTRIENTS),
      targetMoisture: (idealMin + idealMax) / 2,
      reserveMoisture: idealMin * 0.75,
    };
  });
  const edges = buildMyceliumNetwork(nodes);
  if (edges.length === 0) return plants;

  const transferDtSec = Math.min(dtSec, 3600);
  const { nodes: exchanged } = stepMyceliumNetwork(nodes, edges, transferDtSec);
  const exchangedById = new Map(exchanged.map((node) => [node.id, node]));
  const bonusDtSec = Math.min(dtSec, 300);

  let anyChanged = false;
  const updated = plants.map((plant, index) => {
    const before = nodes[index];
    const after = exchangedById.get(plant.id);
    if (!after) return plant;
    const moistureDelta = after.moisture - before.moisture;
    const nutrientDelta = after.nutrients - before.nutrients;

    let progress = plant.growthProgress;
    if (progress < 1) {
      const support = myceliumSupport(plant.id, exchanged, edges);
      if (support.growthFactor > 1) {
        const bloomDurationSec =
          getPlantSpecies(plant.speciesId)?.bloomDurationSec ?? 60;
        progress = Math.min(
          1,
          progress +
            (bonusDtSec * BASE_GROWTH_MULTIPLIER * (support.growthFactor - 1)) /
              Math.max(1, bloomDurationSec),
        );
      }
    }

    const moistureChanged = Math.abs(moistureDelta) >= 0.0005;
    const nutrientsChanged = Math.abs(nutrientDelta) >= 0.0005;
    const progressChanged = progress !== plant.growthProgress;
    if (!moistureChanged && !nutrientsChanged && !progressChanged) {
      return plant;
    }
    anyChanged = true;
    return {
      ...plant,
      growthProgress: progress,
      ...(moistureChanged
        ? { moisture: Number(clamp01(after.moisture).toFixed(4)) }
        : {}),
      ...(nutrientsChanged
        ? { soilNutrients: Number(clamp01(after.nutrients).toFixed(4)) }
        : {}),
    };
  });
  return anyChanged ? updated : plants;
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

  const individuallyAdvanced = plants.map((plant) =>
    advancePlantGrowth(plant, fromTimeMs, toTimeMs, weatherMode),
  );
  const updated = applyMyceliumExchange(
    individuallyAdvanced,
    (toTimeMs - fromTimeMs) / 1000,
    toTimeMs,
  );

  let changed = false;
  let stageTransitioned = false;
  updated.forEach((next, index) => {
    if (next !== plants[index]) {
      changed = true;
      if (
        getGrowthStage(next.growthProgress) !==
        getGrowthStage(plants[index].growthProgress)
      ) {
        stageTransitioned = true;
      }
    }
  });

  return {
    plants: changed ? updated : plants,
    changed,
    stageTransitioned,
  };
}
