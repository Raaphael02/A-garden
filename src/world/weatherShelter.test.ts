import { describe, expect, it } from 'vitest';
import { GARDEN_HOUSE_CENTER } from './gardenHouseLayout';
import {
  GREENHOUSE_RADIUS,
  isShelteredFromRain,
  wrapFieldCoordinate,
} from './weatherShelter';

describe('isShelteredFromRain', () => {
  it('shelters the greenhouse interior but not outside the glass', () => {
    expect(isShelteredFromRain('greenhouse', 0, 0)).toBe(true);
    expect(isShelteredFromRain('greenhouse', GREENHOUSE_RADIUS - 0.1, 0)).toBe(
      true,
    );
    expect(isShelteredFromRain('greenhouse', GREENHOUSE_RADIUS + 1, 0)).toBe(
      false,
    );
    expect(isShelteredFromRain('greenhouse', 20, 20)).toBe(false);
  });

  it('shelters the garden house interior on the first meadow', () => {
    expect(
      isShelteredFromRain(
        'first-meadow',
        GARDEN_HOUSE_CENTER.x,
        GARDEN_HOUSE_CENTER.z,
      ),
    ).toBe(true);
    expect(isShelteredFromRain('first-meadow', 0, 0)).toBe(false);
    expect(
      isShelteredFromRain(
        'first-meadow',
        GARDEN_HOUSE_CENTER.x + 6,
        GARDEN_HOUSE_CENTER.z,
      ),
    ).toBe(false);
  });

  it('never shelters open areas', () => {
    for (const area of [
      'memory-forest',
      'evening-field',
      'star-garden',
      'treehouse',
      'secret-grove',
      'sunlit-glade',
      'whispering-brook',
    ] as const) {
      expect(isShelteredFromRain(area, 0, 0)).toBe(false);
    }
  });
});

describe('wrapFieldCoordinate', () => {
  it('keeps values inside the field unchanged', () => {
    expect(wrapFieldCoordinate(3, 0, 15)).toBe(3);
    expect(wrapFieldCoordinate(15, 0, 15)).toBe(15);
    expect(wrapFieldCoordinate(-15, 0, 15)).toBe(-15);
  });

  it('wraps values around a moving center', () => {
    // Player at x=40: a drop left behind at x=10 re-enters at x=40.
    expect(wrapFieldCoordinate(10, 40, 15)).toBe(40);
    expect(wrapFieldCoordinate(24.9, 40, 15)).toBeCloseTo(54.9);
    expect(wrapFieldCoordinate(56, 40, 15)).toBe(26);
    expect(wrapFieldCoordinate(-100, -80, 15)).toBe(-70);
  });

  it('tolerates degenerate input', () => {
    expect(wrapFieldCoordinate(Number.NaN, 5, 15)).toBe(5);
    expect(wrapFieldCoordinate(3, 5, 0)).toBe(5);
  });
});
