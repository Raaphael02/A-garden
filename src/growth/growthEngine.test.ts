import { describe, expect, it } from 'vitest';
import { createSeededRandom } from '../core/random';
import type { PlantInstanceRecord } from '../storage/saveSchema';
import {
  WATERED_DURATION_MS,
  advanceAllPlants,
  advancePlantGrowth,
  getGrowthStage,
  getMoistureStatusInfo,
  getPlantMoistureRatio,
  isPlantWatered,
  waterPlantIncremental,
} from './growthEngine';

const NOW = 1_700_000_000_000;

// meadow-daisy: ideal moisture [0.3, 0.75], loss 0.16/min, bloom after 50s.
function makePlant(
  overrides: Partial<PlantInstanceRecord> = {},
): PlantInstanceRecord {
  return {
    id: 'plant-1',
    speciesId: 'meadow-daisy',
    areaId: 'first-meadow',
    position: [0, 0, 0],
    rotationY: 0,
    plantedAt: NOW,
    lastWateredAt: 0,
    moisture: 0,
    growthProgress: 0,
    traits: { petalColor: '#fffaf0', scaleMultiplier: 1, glowIntensity: 0 },
    ...overrides,
  };
}

describe('getGrowthStage', () => {
  it('maps progress to stages at the documented thresholds', () => {
    expect(getGrowthStage(0)).toBe('seed');
    expect(getGrowthStage(0.179)).toBe('seed');
    expect(getGrowthStage(0.18)).toBe('sprout');
    expect(getGrowthStage(0.519)).toBe('sprout');
    expect(getGrowthStage(0.52)).toBe('bud');
    expect(getGrowthStage(0.879)).toBe('bud');
    expect(getGrowthStage(0.88)).toBe('bloom');
    expect(getGrowthStage(1)).toBe('bloom');
  });
});

describe('getPlantMoistureRatio', () => {
  it('clamps stored moisture to [0, 1]', () => {
    expect(getPlantMoistureRatio(makePlant({ moisture: 1.4 }), NOW)).toBe(1);
    expect(getPlantMoistureRatio(makePlant({ moisture: -0.2 }), NOW)).toBe(0);
    expect(getPlantMoistureRatio(makePlant({ moisture: 0.42 }), NOW)).toBe(0.42);
  });

  it('falls back to legacy lastWateredAt decay without stored moisture', () => {
    const legacy = makePlant({ moisture: undefined, lastWateredAt: NOW });
    expect(getPlantMoistureRatio(legacy, NOW)).toBe(0.72);
    expect(
      getPlantMoistureRatio(legacy, NOW + WATERED_DURATION_MS / 2),
    ).toBeCloseTo(0.375);
    expect(getPlantMoistureRatio(legacy, NOW + WATERED_DURATION_MS)).toBe(0);
    expect(
      getPlantMoistureRatio(makePlant({ moisture: undefined }), NOW),
    ).toBe(0);
  });

  it('treats non-finite stored moisture as missing', () => {
    const plant = makePlant({ moisture: Number.NaN, lastWateredAt: NOW });
    expect(getPlantMoistureRatio(plant, NOW)).toBe(0.72);
  });
});

describe('isPlantWatered / getMoistureStatusInfo', () => {
  it('uses the species ideal range for status and watering need', () => {
    expect(isPlantWatered(makePlant({ moisture: 0.24 }), NOW)).toBe(true);
    expect(isPlantWatered(makePlant({ moisture: 0.23 }), NOW)).toBe(false);

    expect(getMoistureStatusInfo(makePlant({ moisture: 0.1 }), NOW)).toMatchObject({
      status: 'dry',
      needsWater: true,
      idealMin: 0.3,
      idealMax: 0.75,
    });
    expect(getMoistureStatusInfo(makePlant({ moisture: 0.2 }), NOW).status).toBe('low');
    expect(getMoistureStatusInfo(makePlant({ moisture: 0.5 }), NOW)).toMatchObject({
      status: 'ideal',
      pct: 50,
      needsWater: false,
    });
    expect(getMoistureStatusInfo(makePlant({ moisture: 0.8 }), NOW).status).toBe('moist');
    expect(getMoistureStatusInfo(makePlant({ moisture: 0.95 }), NOW)).toMatchObject({
      status: 'overwatered',
      isOverwatered: true,
    });
  });

  it('falls back to default ranges for unknown species', () => {
    const info = getMoistureStatusInfo(
      makePlant({ speciesId: 'does-not-exist', moisture: 0.5 }),
      NOW,
    );
    expect(info.idealMin).toBe(0.35);
    expect(info.idealMax).toBe(0.8);
    expect(info.status).toBe('ideal');
  });
});

describe('waterPlantIncremental', () => {
  it('adds an explicit pour amount without mutating the original', () => {
    const plant = makePlant({ moisture: 0.2 });
    const result = waterPlantIncremental(plant, NOW, 0.3);
    expect(result.beforeRatio).toBe(0.2);
    expect(result.afterRatio).toBeCloseTo(0.5);
    expect(result.addedAmount).toBeCloseTo(0.3);
    expect(result.plant.moisture).toBeCloseTo(0.5);
    expect(result.plant.lastWateredAt).toBe(NOW);
    expect(result.alreadySaturated).toBe(false);
    expect(plant.moisture).toBe(0.2);
  });

  it('clamps at full saturation and flags overwatering', () => {
    const result = waterPlantIncremental(makePlant({ moisture: 0.9 }), NOW, 0.3);
    expect(result.afterRatio).toBe(1);
    expect(result.addedAmount).toBeCloseTo(0.1);
    expect(result.isNowOverwatered).toBe(true);
  });

  it('does not add water to an already saturated plant', () => {
    const result = waterPlantIncremental(makePlant({ moisture: 0.97 }), NOW, 0.3);
    expect(result.alreadySaturated).toBe(true);
    expect(result.addedAmount).toBe(0);
    expect(result.afterRatio).toBe(0.97);
  });

  it('draws the default pour from the seeded rng reproducibly', () => {
    const pour = (seed: number) =>
      waterPlantIncremental(
        makePlant({ moisture: 0 }),
        NOW,
        undefined,
        createSeededRandom(seed).next,
      ).afterRatio;
    expect(pour(42)).toBe(pour(42));
    expect(pour(42)).not.toBe(pour(43));
    // Default pour is 29%..37%.
    expect(pour(42)).toBeGreaterThanOrEqual(0.29);
    expect(pour(42)).toBeLessThan(0.37);
  });
});

describe('advancePlantGrowth', () => {
  it('returns the same record when no time passes', () => {
    const plant = makePlant({ moisture: 0.5 });
    expect(advancePlantGrowth(plant, NOW, NOW)).toBe(plant);
    expect(advancePlantGrowth(plant, NOW, NOW - 1000)).toBe(plant);
  });

  it('grows at base rate in dry soil', () => {
    // 10s * 0.9 base multiplier / 50s bloom duration = 0.18
    const next = advancePlantGrowth(makePlant({ moisture: 0 }), NOW, NOW + 10_000);
    expect(next.growthProgress).toBeCloseTo(0.18);
    expect(next.moisture).toBe(0);
  });

  it('grows faster at ideal moisture and dries out over time', () => {
    // 10s * 2.25 watered multiplier / 50s = 0.45; moisture decays meanwhile.
    const next = advancePlantGrowth(makePlant({ moisture: 0.5 }), NOW, NOW + 10_000);
    expect(next.growthProgress).toBeCloseTo(0.45);
    expect(next.moisture).toBeLessThan(0.5);
    expect(next.moisture).toBeGreaterThan(0.45);
  });

  it('rain raises moisture towards its cap but not beyond', () => {
    const rained = advancePlantGrowth(
      makePlant({ moisture: 0.1, growthProgress: 1 }),
      NOW,
      NOW + 60 * 60_000,
      'rain',
    );
    expect(rained.moisture).toBeCloseTo(0.88);
    const drizzled = advancePlantGrowth(
      makePlant({ moisture: 0.1, growthProgress: 1 }),
      NOW,
      NOW + 60 * 60_000,
      'light-rain',
    );
    expect(drizzled.moisture).toBeCloseTo(0.76);
  });

  it('caps progress at 1 and equilibrates after long offline gaps', () => {
    const next = advancePlantGrowth(
      makePlant({ moisture: 0.5 }),
      NOW,
      NOW + 3 * 60 * 60_000,
      'clear',
    );
    expect(next.growthProgress).toBe(1);
    expect(next.moisture).toBe(0);
  });

  it('applies the area growth multiplier', () => {
    const meadow = advancePlantGrowth(makePlant({ moisture: 0 }), NOW, NOW + 10_000);
    const greenhouse = advancePlantGrowth(
      makePlant({ moisture: 0, areaId: 'greenhouse' }),
      NOW,
      NOW + 10_000,
    );
    // greenhouse multiplier is 1.35 vs 1.0 on the first meadow
    expect(greenhouse.growthProgress).toBeCloseTo(meadow.growthProgress * 1.35);
  });

  it('slows growth inside the star-garden time distortion', () => {
    const core = advancePlantGrowth(
      makePlant({ moisture: 0.5, areaId: 'star-garden', position: [0, 0, 0] }),
      NOW,
      NOW + 10_000,
    );
    const edge = advancePlantGrowth(
      makePlant({ moisture: 0.5, areaId: 'star-garden', position: [20, 0, 0] }),
      NOW,
      NOW + 10_000,
    );
    // Kernfaktor 0.35 gegenüber unverzerrtem Rand (gleicher Gebietsbonus).
    expect(core.growthProgress).toBeCloseTo(edge.growthProgress * 0.35, 5);
  });

  it('is deterministic for identical inputs', () => {
    const plant = makePlant({ moisture: 0.4, growthProgress: 0.3 });
    const a = advancePlantGrowth(plant, NOW, NOW + 30 * 60_000, 'auto');
    const b = advancePlantGrowth(plant, NOW, NOW + 30 * 60_000, 'auto');
    expect(a).toEqual(b);
  });
});

describe('advanceAllPlants', () => {
  it('reports no change for empty lists or zero elapsed time', () => {
    expect(advanceAllPlants([], NOW, NOW + 1000)).toEqual({
      plants: [],
      changed: false,
      stageTransitioned: false,
    });
    const plants = [makePlant()];
    const result = advanceAllPlants(plants, NOW, NOW);
    expect(result.plants).toBe(plants);
    expect(result.changed).toBe(false);
  });

  it('detects stage transitions', () => {
    const result = advanceAllPlants(
      [makePlant({ moisture: 0, growthProgress: 0.85 })],
      NOW,
      NOW + 10_000,
    );
    expect(result.changed).toBe(true);
    expect(result.stageTransitioned).toBe(true);
    expect(result.plants[0].growthProgress).toBe(1);
  });

  it('keeps the original array when nothing changes', () => {
    const plants = [makePlant({ moisture: 0, growthProgress: 1 })];
    const result = advanceAllPlants(plants, NOW, NOW + 10_000);
    expect(result.changed).toBe(false);
    expect(result.plants).toBe(plants);
  });
});
