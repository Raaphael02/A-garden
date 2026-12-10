import { describe, expect, it } from 'vitest';
import { createSeededRandom } from '../core/random';
import {
  generateClusterDistribution,
  habitatSuitability,
  planNaturalSpread,
  type HabitatCell,
  type SpeciesHabitatPreference,
} from './selfOrganization';
import {
  AREA_ADJACENCY,
  habitatQuality,
  planMigration,
  stepPopulation,
  type HabitatState,
  type SpeciesPopulationProfile,
} from './migrationPopulation';

const preference: SpeciesHabitatPreference = {
  idealLight: 0.85,
  idealMoisture: 0.55,
  idealNutrients: 0.6,
  idealTemperatureC: 19,
};

function cell(overrides: Partial<HabitatCell> = {}): HabitatCell {
  return {
    x: 0,
    z: 0,
    light: 0.85,
    soilMoisture: 0.55,
    nutrients: 0.6,
    temperatureC: 19,
    ...overrides,
  };
}

describe('habitatSuitability / planNaturalSpread', () => {
  it('rates ideal cells far above hostile ones', () => {
    expect(habitatSuitability(cell(), preference)).toBeGreaterThan(0.9);
    expect(
      habitatSuitability(cell({ light: 0.05, soilMoisture: 0.05 }), preference),
    ).toBeLessThan(0.15);
  });

  it('spreads near parents into suitable cells with spacing, deterministically', () => {
    const parents = [{ x: 0, z: 0, seedOutput: 1 }];
    const candidates: HabitatCell[] = [];
    for (let x = -6; x <= 6; x += 1.2) {
      for (let z = -6; z <= 6; z += 1.2) {
        // Rechte Hälfte sonnig/feucht (geeignet), linke dunkel/trocken.
        candidates.push(
          cell({
            x,
            z,
            light: x >= 0 ? 0.85 : 0.1,
            soilMoisture: x >= 0 ? 0.55 : 0.1,
          }),
        );
      }
    }
    const run = () =>
      planNaturalSpread(parents, candidates, preference, {
        maxNew: 5,
        minSpacing: 1,
        rng: createSeededRandom('spread').next,
      });
    const placements = run();
    expect(placements).toEqual(run());
    expect(placements.length).toBe(5);
    for (const placed of placements) {
      expect(placed.x).toBeGreaterThanOrEqual(0);
      expect(Math.hypot(placed.x, placed.z)).toBeGreaterThanOrEqual(1);
      expect(placed.suitability).toBeGreaterThan(0.7);
    }
    for (let i = 0; i < placements.length; i++) {
      for (let j = i + 1; j < placements.length; j++) {
        expect(
          Math.hypot(placements[i].x - placements[j].x, placements[i].z - placements[j].z),
        ).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('does not spread without parents or into unsuitable ground', () => {
    expect(
      planNaturalSpread([], [cell()], preference, {
        maxNew: 3,
        rng: createSeededRandom(1).next,
      }),
    ).toEqual([]);
    const hostile = [cell({ x: 2, light: 0, soilMoisture: 0, temperatureC: -5 })];
    expect(
      planNaturalSpread([{ x: 0, z: 0, seedOutput: 1 }], hostile, preference, {
        maxNew: 3,
        rng: createSeededRandom(1).next,
      }),
    ).toEqual([]);
  });
});

describe('generateClusterDistribution', () => {
  const bounds = { minX: -15, maxX: 15, minZ: -15, maxZ: 15 };

  it('is deterministic per seed, differs across seeds, respects bounds/spacing', () => {
    const options = { seed: 'wiese', count: 60, bounds, minDistance: 0.8 };
    const a = generateClusterDistribution(options);
    expect(generateClusterDistribution(options)).toEqual(a);
    expect(generateClusterDistribution({ ...options, seed: 'wald' })).not.toEqual(a);
    expect(a.length).toBe(60);
    for (const point of a) {
      expect(point.x).toBeGreaterThanOrEqual(bounds.minX);
      expect(point.x).toBeLessThanOrEqual(bounds.maxX);
      expect(point.scale).toBeGreaterThanOrEqual(0.75);
      expect(point.scale).toBeLessThanOrEqual(1.3);
    }
    for (let i = 0; i < a.length; i++) {
      for (let j = i + 1; j < a.length; j++) {
        expect(Math.hypot(a[i].x - a[j].x, a[i].z - a[j].z)).toBeGreaterThanOrEqual(0.8);
      }
    }
    // Cluster statt Gleichverteilung: mehr als ein Zentrum, ungleiche Besetzung.
    const perCluster = new Map<number, number>();
    for (const point of a) {
      perCluster.set(point.clusterIndex, (perCluster.get(point.clusterIndex) ?? 0) + 1);
    }
    expect(perCluster.size).toBeGreaterThan(2);
  });

  it('honours a suitability mask', () => {
    const points = generateClusterDistribution({
      seed: 5,
      count: 30,
      bounds,
      suitabilityAt: (x) => (x < 0 ? 1 : 0),
    });
    expect(points.length).toBeGreaterThan(10);
    expect(points.every((point) => point.x < 0)).toBe(true);
  });
});

const bees: SpeciesPopulationProfile = {
  id: 'bees',
  preferredAreas: ['evening-field'],
  carryingCapacity: 40,
  growthRate: 0.25,
  mortalityRate: 0.04,
  mobility: 0.8,
};

function habitat(overrides: Partial<HabitatState> = {}): HabitatState {
  return {
    areaId: 'first-meadow',
    food: 0.8,
    water: 0.7,
    shelter: 0.7,
    disturbance: 0.1,
    ...overrides,
  };
}

describe('population dynamics', () => {
  it('preferred, resource-rich habitat scores higher', () => {
    const preferred = habitatQuality(habitat({ areaId: 'evening-field' }), bees);
    const poor = habitatQuality(
      habitat({ food: 0.1, water: 0.1, shelter: 0.1, disturbance: 0.9 }),
      bees,
    );
    expect(preferred).toBeGreaterThan(poor + 0.4);
  });

  it('grows logistically below capacity and declines when overcrowded', () => {
    const rng = createSeededRandom('pop').next;
    const growing = stepPopulation(
      { speciesId: 'bees', areaId: 'evening-field', count: 10 },
      habitat({ areaId: 'evening-field' }),
      bees,
      rng,
    );
    expect(growing.births).toBeGreaterThan(growing.deaths);
    expect(growing.population.count).toBeGreaterThan(10);

    const overcrowded = stepPopulation(
      { speciesId: 'bees', areaId: 'first-meadow', count: 120 },
      habitat({ food: 0.2, water: 0.2, shelter: 0.2, disturbance: 0.8 }),
      bees,
      rng,
    );
    expect(overcrowded.population.count).toBeLessThan(120);
    expect(overcrowded.deaths).toBeGreaterThan(overcrowded.births);
  });

  it('empty populations stay empty (no spontaneous generation)', () => {
    const result = stepPopulation(
      { speciesId: 'bees', areaId: 'first-meadow', count: 0 },
      habitat(),
      bees,
      createSeededRandom(1).next,
    );
    expect(result.population.count).toBe(0);
  });
});

describe('planMigration', () => {
  it('moves animals from a poor crowded area to the best neighbour, conserving total', () => {
    const habitats = [
      habitat({ areaId: 'first-meadow', food: 0.15, water: 0.2, shelter: 0.2, disturbance: 0.7 }),
      habitat({ areaId: 'evening-field', food: 0.95, water: 0.8, shelter: 0.8, disturbance: 0 }),
      habitat({ areaId: 'memory-forest', food: 0.5, water: 0.5, shelter: 0.6, disturbance: 0.2 }),
      habitat({ areaId: 'sunlit-glade', food: 0.6, water: 0.4, shelter: 0.4, disturbance: 0.2 }),
      habitat({ areaId: 'greenhouse', food: 0.7, water: 0.7, shelter: 0.9, disturbance: 0 }),
      habitat({ areaId: 'treehouse', food: 0.4, water: 0.3, shelter: 0.6, disturbance: 0.2 }),
    ];
    const populations = [{ speciesId: 'bees', areaId: 'first-meadow' as const, count: 50 }];
    const result = planMigration(populations, habitats, bees, createSeededRandom('mig').next);
    expect(result.moves).toHaveLength(1);
    expect(result.moves[0].toAreaId).toBe('evening-field');
    expect(AREA_ADJACENCY['first-meadow']).toContain(result.moves[0].toAreaId);
    const total = result.populations.reduce((sum, p) => sum + p.count, 0);
    expect(total).toBeCloseTo(50, 9);
    expect(
      result.populations.find((p) => p.areaId === 'evening-field')?.count,
    ).toBeGreaterThan(0);
  });

  it('stays put in a good, uncrowded habitat', () => {
    const habitats = [
      habitat({ areaId: 'evening-field', food: 0.95, water: 0.9, shelter: 0.9, disturbance: 0 }),
      habitat({ areaId: 'first-meadow' }),
      habitat({ areaId: 'sunlit-glade' }),
    ];
    const result = planMigration(
      [{ speciesId: 'bees', areaId: 'evening-field', count: 8 }],
      habitats,
      bees,
      createSeededRandom('stay').next,
    );
    expect(result.moves).toEqual([]);
    expect(result.populations[0].count).toBe(8);
  });
});
