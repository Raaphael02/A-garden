import { describe, expect, it } from 'vitest';
import { resolveHouseInteriorVisible } from './gardenHouseLayout';

describe('resolveHouseInteriorVisible', () => {
  it('is always visible outside the low tier', () => {
    expect(
      resolveHouseInteriorVisible({
        lowTier: false,
        playerInside: false,
        cameraDistanceM: 60,
        wasVisible: false,
      }),
    ).toBe(true);
  });

  it('is visible when the player is inside, regardless of camera', () => {
    expect(
      resolveHouseInteriorVisible({
        lowTier: true,
        playerInside: true,
        cameraDistanceM: 60,
        wasVisible: false,
      }),
    ).toBe(true);
  });

  it('hides far away and shows near the house (low tier)', () => {
    expect(
      resolveHouseInteriorVisible({
        lowTier: true,
        playerInside: false,
        cameraDistanceM: 20,
        wasVisible: true,
      }),
    ).toBe(false);
    expect(
      resolveHouseInteriorVisible({
        lowTier: true,
        playerInside: false,
        cameraDistanceM: 8,
        wasVisible: false,
      }),
    ).toBe(true);
  });

  it('has hysteresis between 11 m and 13 m', () => {
    const at = (wasVisible: boolean) =>
      resolveHouseInteriorVisible({
        lowTier: true,
        playerInside: false,
        cameraDistanceM: 12,
        wasVisible,
      });
    expect(at(true)).toBe(true);
    expect(at(false)).toBe(false);
  });
});
