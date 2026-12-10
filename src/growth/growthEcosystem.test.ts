import { describe, expect, it } from 'vitest';
import type { PlantInstanceRecord } from '../storage/saveSchema';
import {
  advanceAllPlants,
  advancePlantGrowth,
  applyMyceliumExchange,
} from './growthEngine';

const NOW = 1_700_000_000_000;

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
    moisture: 0.85,
    growthProgress: 0.5,
    traits: { petalColor: '#fffaf0', scaleMultiplier: 1, glowIntensity: 0 },
    ...overrides,
  };
}

describe('mycelium integration in growth engine', () => {
  it('a wet plant shares moisture with a dry neighbour via advanceAllPlants', () => {
    const wet = makePlant({ id: 'wet', moisture: 0.85, soilNutrients: 0.85 });
    const dry = makePlant({
      id: 'dry',
      position: [1.6, 0, 0],
      moisture: 0.12,
      soilNutrients: 0.3,
    });
    const isolatedDry = makePlant({
      id: 'isolated',
      position: [30, 0, 30],
      moisture: 0.12,
      soilNutrients: 0.3,
    });
    const result = advanceAllPlants([wet, dry, isolatedDry], NOW, NOW + 60_000, 'clear');
    const byId = new Map(result.plants.map((p) => [p.id, p]));
    // Trockener Nachbar bekommt Myzel-Wasser, isolierte Pflanze nicht.
    expect(byId.get('dry')?.moisture ?? 0).toBeGreaterThan(
      byId.get('isolated')?.moisture ?? 0,
    );
    expect(byId.get('dry')?.soilNutrients ?? 0).toBeGreaterThan(0.3);
    expect(byId.get('wet')?.soilNutrients ?? 1).toBeLessThan(0.85);
    expect(result.changed).toBe(true);
  });

  it('keeps legacy saves without soilNutrients untouched when nothing flows', () => {
    const a = makePlant({ id: 'a', moisture: 0.55 });
    const b = makePlant({ id: 'b', position: [30, 0, 0], moisture: 0.55 });
    const result = applyMyceliumExchange([a, b], 60, NOW);
    expect(result[0]).toBe(a);
    expect(result[1]).toBe(b);
    expect(result[0].soilNutrients).toBeUndefined();
  });

  it('connected plants grow slightly faster than isolated ones', () => {
    const connectedA = makePlant({ id: 'a', moisture: 0.55, growthProgress: 0.4 });
    const connectedB = makePlant({
      id: 'b',
      position: [1.5, 0, 0],
      moisture: 0.55,
      growthProgress: 0.4,
    });
    const isolated = makePlant({
      id: 'c',
      position: [30, 0, 30],
      moisture: 0.55,
      growthProgress: 0.4,
    });
    const result = advanceAllPlants(
      [connectedA, connectedB, isolated],
      NOW,
      NOW + 10_000,
      'clear',
    );
    const byId = new Map(result.plants.map((p) => [p.id, p]));
    expect(byId.get('a')?.growthProgress ?? 0).toBeGreaterThan(
      byId.get('c')?.growthProgress ?? 0,
    );
  });
});

describe('soil integration in growth engine', () => {
  it('sand (sunlit glade) dries faster than peat (greenhouse)', () => {
    const sand = advancePlantGrowth(
      makePlant({ areaId: 'sunlit-glade', moisture: 0.6, growthProgress: 1 }),
      NOW,
      NOW + 60_000,
      'clear',
    );
    const peat = advancePlantGrowth(
      makePlant({ areaId: 'greenhouse', moisture: 0.6, growthProgress: 1 }),
      NOW,
      NOW + 60_000,
      'clear',
    );
    const loam = advancePlantGrowth(
      makePlant({ areaId: 'first-meadow', moisture: 0.6, growthProgress: 1 }),
      NOW,
      NOW + 60_000,
      'clear',
    );
    expect(sand.moisture ?? 1).toBeLessThan(loam.moisture ?? 0);
    expect(peat.moisture ?? 0).toBeGreaterThan(loam.moisture ?? 1);
  });

  it('clay (whispering brook) takes up rain slower than loam', () => {
    const clay = advancePlantGrowth(
      makePlant({ areaId: 'whispering-brook', moisture: 0.2, growthProgress: 1 }),
      NOW,
      NOW + 60_000,
      'rain',
    );
    const loam = advancePlantGrowth(
      makePlant({ areaId: 'first-meadow', moisture: 0.2, growthProgress: 1 }),
      NOW,
      NOW + 60_000,
      'rain',
    );
    expect(clay.moisture ?? 1).toBeLessThan(loam.moisture ?? 0);
    expect(clay.moisture ?? 0).toBeGreaterThan(0.2);
  });
});
