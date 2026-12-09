import { describe, expect, it } from 'vitest';
import { createSeededRandom } from '../core/random';
import type { PlantInstanceRecord } from '../storage/saveSchema';
import {
  blendHexColors,
  crossbreedPlants,
  findHybridSpeciesForParents,
  findNearestBloomingNeighbor,
  formatTraitSummary,
} from './plantGenetics';

function makePlant(
  overrides: Partial<PlantInstanceRecord> = {},
): PlantInstanceRecord {
  return {
    id: 'plant-a',
    speciesId: 'meadow-daisy',
    areaId: 'first-meadow',
    position: [0, 0, 0],
    rotationY: 0,
    plantedAt: 0,
    lastWateredAt: 0,
    moisture: 0.5,
    growthProgress: 1,
    traits: {
      petalColor: '#ffffff',
      secondaryColor: '#f3c14b',
      scaleMultiplier: 1,
      glowIntensity: 0,
      generation: 1,
    },
    ...overrides,
  };
}

const daisy = () => makePlant();
const tulip = () =>
  makePlant({
    id: 'plant-b',
    speciesId: 'sun-tulip',
    position: [1, 0, 0],
    traits: {
      petalColor: '#f49b76',
      secondaryColor: '#f8d27c',
      scaleMultiplier: 1.05,
      glowIntensity: 0,
      generation: 2,
    },
  });

describe('blendHexColors', () => {
  it('returns the endpoints at weight 0 and 1 and clamps beyond', () => {
    expect(blendHexColors('#ff0000', '#0000ff', 0)).toBe('#ff0000');
    expect(blendHexColors('#ff0000', '#0000ff', 1)).toBe('#0000ff');
    expect(blendHexColors('#ff0000', '#0000ff', -1)).toBe('#ff0000');
    expect(blendHexColors('#ff0000', '#0000ff', 2)).toBe('#0000ff');
  });

  it('blends halfway between two colors', () => {
    // THREE.Color lerps in linear-sRGB working space, so the midpoint of
    // black/white is brighter than the naive #808080.
    const mid = blendHexColors('#000000', '#ffffff', 0.5);
    expect(mid).toMatch(/^#[0-9a-f]{6}$/);
    const channel = parseInt(mid.slice(1, 3), 16);
    expect(channel).toBeGreaterThan(0x80);
    expect(channel).toBeLessThan(0xff);
  });
});

describe('findHybridSpeciesForParents', () => {
  it('finds named hybrid recipes regardless of parent order', () => {
    expect(findHybridSpeciesForParents('meadow-daisy', 'sun-tulip')?.id).toBe(
      'dawn-daisy',
    );
    expect(findHybridSpeciesForParents('sun-tulip', 'meadow-daisy')?.id).toBe(
      'dawn-daisy',
    );
  });

  it('returns null for pairs without a recipe', () => {
    expect(findHybridSpeciesForParents('meadow-daisy', 'meadow-daisy')).toBeNull();
    expect(findHybridSpeciesForParents('meadow-daisy', 'rose-peony')).toBeNull();
  });
});

describe('crossbreedPlants', () => {
  it('discovers the hybrid species for a named parent pair', () => {
    const outcome = crossbreedPlants(daisy(), tulip(), createSeededRandom(42).next);
    expect(outcome).not.toBeNull();
    expect(outcome?.isNewHybridSpecies).toBe(true);
    expect(outcome?.speciesId).toBe('dawn-daisy');
    expect(outcome?.seedAmount).toBe(2);
    // Generation is max(parent generations) + 1.
    expect(outcome?.traits.generation).toBe(3);
    expect(outcome?.traits.parentSpeciesIds).toEqual(['meadow-daisy', 'sun-tulip']);
    expect(outcome?.traits.scaleMultiplier).toBeGreaterThanOrEqual(0.9);
    expect(outcome?.traits.scaleMultiplier).toBeLessThanOrEqual(1.28);
    expect(outcome?.traits.glowIntensity).toBeLessThanOrEqual(0.32);
  });

  it('is fully reproducible for the same seed', () => {
    const hybridA = crossbreedPlants(daisy(), tulip(), createSeededRandom(7).next);
    const hybridB = crossbreedPlants(daisy(), tulip(), createSeededRandom(7).next);
    expect(hybridA).toEqual(hybridB);

    const plainA = crossbreedPlants(daisy(), daisy(), createSeededRandom(7).next);
    const plainB = crossbreedPlants(daisy(), daisy(), createSeededRandom(7).next);
    expect(plainA).toEqual(plainB);
  });

  it('blends traits for non-recipe pairs within sane bounds', () => {
    for (let seed = 0; seed < 50; seed++) {
      const outcome = crossbreedPlants(
        daisy(),
        makePlant({ id: 'plant-c', speciesId: 'rose-peony' }),
        createSeededRandom(seed).next,
      );
      expect(outcome?.isNewHybridSpecies).toBe(false);
      expect(['meadow-daisy', 'rose-peony']).toContain(outcome?.speciesId);
      expect(outcome?.traits.petalColor).toMatch(/^#[0-9a-f]{6}$/);
      expect(outcome?.traits.scaleMultiplier).toBeGreaterThanOrEqual(0.86);
      expect(outcome?.traits.scaleMultiplier).toBeLessThanOrEqual(1.28);
      expect(outcome?.traits.glowIntensity).toBeGreaterThanOrEqual(0);
      expect(outcome?.traits.glowIntensity).toBeLessThanOrEqual(0.32);
      expect(outcome?.traits.generation).toBe(2);
    }
  });

  it('returns null for unknown species', () => {
    expect(
      crossbreedPlants(makePlant({ speciesId: 'nope' }), tulip()),
    ).toBeNull();
  });
});

describe('findNearestBloomingNeighbor', () => {
  it('only considers blooming plants in the same area within range', () => {
    const plant = daisy();
    const bloomingFar = makePlant({ id: 'far', position: [2.5, 0, 0] });
    const bloomingNear = makePlant({ id: 'near', position: [1, 0, 0] });
    const notBlooming = makePlant({
      id: 'bud',
      position: [0.5, 0, 0],
      growthProgress: 0.6,
    });
    const otherArea = makePlant({
      id: 'elsewhere',
      position: [0.4, 0, 0],
      areaId: 'star-garden',
    });
    const outOfRange = makePlant({ id: 'remote', position: [5, 0, 0] });

    expect(
      findNearestBloomingNeighbor(plant, [
        bloomingFar,
        notBlooming,
        otherArea,
        outOfRange,
        bloomingNear,
      ])?.id,
    ).toBe('near');
    expect(findNearestBloomingNeighbor(plant, [notBlooming, outOfRange])).toBeNull();
    expect(findNearestBloomingNeighbor(plant, [plant])).toBeNull();
  });

  it('prefers a different species within range over a closer same-species plant', () => {
    const plant = daisy();
    const sameNear = makePlant({ id: 'same-near', position: [0.5, 0, 0] });
    const differentFar = makePlant({
      id: 'different-far',
      speciesId: 'sun-tulip',
      position: [2.5, 0, 0],
    });
    // Order must not matter.
    expect(findNearestBloomingNeighbor(plant, [sameNear, differentFar])?.id).toBe(
      'different-far',
    );
    expect(findNearestBloomingNeighbor(plant, [differentFar, sameNear])?.id).toBe(
      'different-far',
    );
  });
});

describe('formatTraitSummary', () => {
  it('includes generation and shimmer only when present', () => {
    expect(
      formatTraitSummary({
        petalColor: '#fff',
        scaleMultiplier: 1.12,
        glowIntensity: 0.1,
        generation: 3,
      }),
    ).toBe('Gen. 3 · Größe 112% · Schimmer 10%');
    expect(
      formatTraitSummary({
        petalColor: '#fff',
        scaleMultiplier: 1,
        glowIntensity: 0,
        generation: 1,
      }),
    ).toBe('Größe 100%');
  });
});
