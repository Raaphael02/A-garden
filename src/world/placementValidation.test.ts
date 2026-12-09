import { describe, expect, it } from 'vitest';
import type {
  DecorationRecord,
  PlantInstanceRecord,
} from '../storage/saveSchema';
import { POND_CENTER } from './terrainMath';
import {
  checkDecorationPlacement,
  checkPlantPlacement,
} from './placementValidation';

function makePlant(
  overrides: Partial<PlantInstanceRecord> = {},
): PlantInstanceRecord {
  return {
    id: 'plant-1',
    speciesId: 'meadow-daisy',
    areaId: 'first-meadow',
    position: [8, 0, 8],
    rotationY: 0,
    plantedAt: 0,
    lastWateredAt: 0,
    growthProgress: 1,
    traits: { petalColor: '#fffaf0', scaleMultiplier: 1, glowIntensity: 0 },
    ...overrides,
  };
}

function makeDecoration(
  overrides: Partial<DecorationRecord> = {},
): DecorationRecord {
  return {
    id: 'deco-1',
    itemId: 'garden-lantern',
    areaId: 'first-meadow',
    position: [8, 0, 8],
    rotationY: 0,
    scale: 1,
    ...overrides,
  };
}

describe('checkPlantPlacement', () => {
  it('accepts a free spot on the first meadow', () => {
    expect(checkPlantPlacement(0, 5, [])).toEqual({ valid: true });
  });

  it('rejects water, paths, props and out-of-bounds spots with reasons', () => {
    expect(checkPlantPlacement(POND_CENTER.x, POND_CENTER.z, [])).toEqual({
      valid: false,
      reason: 'water',
    });
    expect(checkPlantPlacement(-1.1, 2, [])).toEqual({
      valid: false,
      reason: 'path',
    });
    // Bench position
    expect(checkPlantPlacement(-3.85, -3.35, [])).toEqual({
      valid: false,
      reason: 'prop',
    });
    expect(checkPlantPlacement(60, 0, [])).toEqual({
      valid: false,
      reason: 'out-of-bounds',
    });
    // Star garden center pond
    expect(checkPlantPlacement(0, 0, [], [], 'star-garden')).toEqual({
      valid: false,
      reason: 'water',
    });
  });

  it('enforces minimum spacing to plants in the same area only', () => {
    const existing = [makePlant()];
    expect(checkPlantPlacement(8.3, 8, existing)).toEqual({
      valid: false,
      reason: 'crowded',
    });
    expect(checkPlantPlacement(9, 8, existing)).toEqual({ valid: true });
    expect(
      checkPlantPlacement(8.3, 8, [makePlant({ areaId: 'star-garden' })]),
    ).toEqual({ valid: true });
  });

  it('keeps plants clear of decorations', () => {
    expect(checkPlantPlacement(8, 8, [], [makeDecoration()])).toEqual({
      valid: false,
      reason: 'prop',
    });
  });
});

describe('checkDecorationPlacement', () => {
  it('accepts a free spot and rejects overlaps', () => {
    expect(checkDecorationPlacement(8, 8, 'garden-lantern', [], [])).toEqual({
      valid: true,
    });
    expect(
      checkDecorationPlacement(8, 8, 'garden-lantern', [makeDecoration()], []),
    ).toEqual({ valid: false, reason: 'crowded' });
    expect(
      checkDecorationPlacement(8.1, 8, 'garden-lantern', [], [
        makePlant({ position: [8, 0, 8] }),
      ]),
    ).toEqual({ valid: false, reason: 'crowded' });
  });

  it('ignores the decoration being moved', () => {
    expect(
      checkDecorationPlacement(
        8,
        8,
        'garden-lantern',
        [makeDecoration()],
        [],
        'deco-1',
      ),
    ).toEqual({ valid: true });
  });
});
