import { describe, expect, it } from 'vitest';
import {
  buildMyceliumNetwork,
  myceliumSupport,
  propagateMyceliumSignals,
  stepMyceliumNetwork,
  type MyceliumNode,
} from './myceliumNetwork';
import {
  availableWaterFactor,
  soilGrowthFactor,
  soilTypeForArea,
  stepSoilWater,
} from './soilWater';

function node(overrides: Partial<MyceliumNode> = {}): MyceliumNode {
  return {
    id: 'a',
    areaId: 'first-meadow',
    x: 0,
    z: 0,
    moisture: 0.8,
    nutrients: 0.8,
    ...overrides,
  };
}

describe('buildMyceliumNetwork', () => {
  it('connects near neighbours in the same area only', () => {
    const nodes = [
      node(),
      node({ id: 'b', x: 2, moisture: 0.2, nutrients: 0.3 }),
      node({ id: 'far', x: 20 }),
      node({ id: 'other-area', x: 1, areaId: 'greenhouse' }),
    ];
    const edges = buildMyceliumNetwork(nodes);
    expect(edges).toHaveLength(1);
    expect(edges[0]).toMatchObject({ aId: 'a', bId: 'b' });
    expect(edges[0].conductance).toBeGreaterThan(0.5);
  });

  it('caps degree in dense beds and is input-order independent', () => {
    const nodes = Array.from({ length: 30 }, (_, i) =>
      node({ id: `p${i}`, x: (i % 6) * 0.8, z: Math.floor(i / 6) * 0.8 }),
    );
    const edges = buildMyceliumNetwork(nodes, { maxNeighbors: 3 });
    const degree = new Map<string, number>();
    for (const edge of edges) {
      degree.set(edge.aId, (degree.get(edge.aId) ?? 0) + 1);
      degree.set(edge.bId, (degree.get(edge.bId) ?? 0) + 1);
    }
    expect(Math.max(...degree.values())).toBeLessThanOrEqual(3);
    expect(buildMyceliumNetwork([...nodes].reverse(), { maxNeighbors: 3 })).toEqual(edges);
  });
});

describe('stepMyceliumNetwork', () => {
  it('moves water and nutrients from surplus to deficit, conserving totals', () => {
    const nodes = [
      node(),
      node({ id: 'b', x: 2, moisture: 0.2, nutrients: 0.3, targetMoisture: 0.6 }),
    ];
    const edges = buildMyceliumNetwork(nodes);
    const result = stepMyceliumNetwork(nodes, edges, 60);
    const [a, b] = result.nodes;
    expect(b.moisture).toBeGreaterThan(0.2);
    expect(a.moisture).toBeLessThan(0.8);
    expect(a.moisture + b.moisture).toBeCloseTo(1.0, 9);
    expect(a.nutrients + b.nutrients).toBeCloseTo(1.1, 9);
    expect(result.transfers[0]).toMatchObject({ fromId: 'a', toId: 'b' });
    // Eingabe bleibt unverändert (reine Funktion).
    expect(nodes[0].moisture).toBe(0.8);
  });

  it('never drains a donor below its reserve or overfills the target', () => {
    const nodes = [
      node({ moisture: 0.5, reserveMoisture: 0.45 }),
      node({ id: 'b', x: 1, moisture: 0.1, nutrients: 0.1, targetMoisture: 0.3 }),
    ];
    const result = stepMyceliumNetwork(nodes, buildMyceliumNetwork(nodes), 100_000);
    expect(result.nodes[0].moisture).toBeGreaterThanOrEqual(0.45 - 1e-9);
    expect(result.nodes[1].moisture).toBeLessThanOrEqual(0.3 + 1e-9);
  });

  it('does nothing without edges or time', () => {
    const nodes = [node(), node({ id: 'b', x: 30 })];
    expect(stepMyceliumNetwork(nodes, [], 60).transfers).toEqual([]);
    expect(
      stepMyceliumNetwork(nodes, buildMyceliumNetwork([node(), node({ id: 'b', x: 1 })]), 0)
        .transfers,
    ).toEqual([]);
  });
});

describe('propagateMyceliumSignals / myceliumSupport', () => {
  it('decays signals across hops', () => {
    const nodes = [
      node(),
      node({ id: 'b', x: 2 }),
      node({ id: 'c', x: 4 }),
      node({ id: 'd', x: 6 }),
    ];
    const edges = buildMyceliumNetwork(nodes, { maxDistance: 2.5 });
    const received = propagateMyceliumSignals(edges, [
      { nodeId: 'a', kind: 'drought', strength: 1 },
    ]);
    const byId = new Map(received.map((r) => [r.nodeId, r]));
    expect(byId.get('a')?.strength).toBe(1);
    expect(byId.get('b')?.strength).toBeLessThan(1);
    expect(byId.get('c')?.strength).toBeLessThan(byId.get('b')?.strength ?? 0);
    expect(byId.get('d')?.hops).toBe(3);
  });

  it('gives connected plants a bounded growth bonus, isolated none', () => {
    const nodes = [node(), node({ id: 'b', x: 1.5 }), node({ id: 'lonely', x: 40 })];
    const edges = buildMyceliumNetwork(nodes);
    const support = myceliumSupport('a', nodes, edges);
    expect(support.neighborCount).toBe(1);
    expect(support.growthFactor).toBeGreaterThan(1);
    expect(support.growthFactor).toBeLessThanOrEqual(1.12);
    expect(myceliumSupport('lonely', nodes, edges).growthFactor).toBe(1);
  });
});

describe('stepSoilWater', () => {
  it('infiltrates rain soil-dependently and runs off the excess on clay', () => {
    const sand = stepSoilWater(
      { soilType: 'sand', moisture: 0.3, surfaceWaterMm: 0 },
      { dtSec: 60, precipitationMmPerMin: 2, temperatureC: 5, light: 0 },
    );
    const clay = stepSoilWater(
      { soilType: 'clay', moisture: 0.3, surfaceWaterMm: 0 },
      { dtSec: 60, precipitationMmPerMin: 2, temperatureC: 5, light: 0 },
    );
    expect(sand.fluxes.infiltratedMm).toBeGreaterThan(clay.fluxes.infiltratedMm);
    expect(clay.fluxes.runoffMm).toBeGreaterThan(0);
    expect(clay.state.surfaceWaterMm).toBeLessThanOrEqual(1.5);
    expect(sand.state.moisture).toBeGreaterThan(0.3);
  });

  it('drains above field capacity and dries by evaporation and uptake', () => {
    const wet = stepSoilWater(
      { soilType: 'loam', moisture: 0.95, surfaceWaterMm: 0 },
      { dtSec: 600, temperatureC: 10, light: 0.2 },
    );
    expect(wet.fluxes.drainageMm).toBeGreaterThan(0);
    expect(wet.state.moisture).toBeLessThan(0.95);

    const dry = stepSoilWater(
      { soilType: 'sand', moisture: 0.5, surfaceWaterMm: 0 },
      { dtSec: 3600, temperatureC: 30, light: 1, windStrength: 1, plantUptakeMmPerMin: 0.05 },
    );
    expect(dry.fluxes.evaporationMm).toBeGreaterThan(0);
    expect(dry.fluxes.uptakeMm).toBeGreaterThan(0);
    expect(dry.state.moisture).toBeLessThan(0.5);
    expect(dry.state.moisture).toBeGreaterThanOrEqual(0);
  });

  it('reports plant-available water between wilting point and field capacity', () => {
    expect(availableWaterFactor({ soilType: 'loam', moisture: 0.2, surfaceWaterMm: 0 })).toBe(0);
    expect(availableWaterFactor({ soilType: 'loam', moisture: 0.68, surfaceWaterMm: 0 })).toBe(1);
    expect(
      availableWaterFactor({ soilType: 'loam', moisture: 0.44, surfaceWaterMm: 0 }),
    ).toBeCloseTo(0.5);
  });

  it('maps areas to soils, first meadow stays the loam baseline', () => {
    expect(soilTypeForArea('first-meadow')).toBe('loam');
    expect(soilTypeForArea('greenhouse')).toBe('peat');
    expect(soilTypeForArea('sunlit-glade')).toBe('sand');
  });

  it('growth factor peaks in the ideal range and never reaches zero', () => {
    expect(soilGrowthFactor(0.55, 0.35, 0.75)).toBe(1);
    expect(soilGrowthFactor(0.05, 0.35, 0.75)).toBeLessThan(0.8);
    expect(soilGrowthFactor(0, 0.35, 0.75)).toBeGreaterThanOrEqual(0.45);
    expect(soilGrowthFactor(1, 0.35, 0.75)).toBeLessThan(1);
  });
});
