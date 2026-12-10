import { describe, expect, it } from 'vitest';
import {
  countFootfallsBetween,
  getFootstepSurface,
  getFootstepVolume,
  isFootstepAudible,
} from './footstepLogic';

describe('getFootstepSurface', () => {
  it('defaults to grass on meadows and for invalid positions', () => {
    expect(getFootstepSurface('first-meadow', 0.25, 3.4)).toBe('grass');
    expect(getFootstepSurface('evening-field', 0, 0)).toBe('grass');
    expect(getFootstepSurface('sunlit-glade', -1.4, 4.2)).toBe('grass');
    expect(getFootstepSurface('first-meadow', Number.NaN, 0)).toBe('grass');
  });

  it('uses wood inside the house, on the porch and on the bridge', () => {
    expect(getFootstepSurface('first-meadow', 0, 0, { insideHouse: true })).toBe(
      'wood',
    );
    // Gartenhaus-Zentrum (-9.15, -6.75) aus gardenHouseLayout.
    expect(getFootstepSurface('first-meadow', -9.15, -6.75)).toBe('wood');
    // Holzbrücke (14.0, -10.8).
    expect(getFootstepSurface('first-meadow', 14.0, -10.8)).toBe('wood');
  });

  it('uses earth on the meadow path centre and gravel at its edge', () => {
    // Direkt auf dem Hauptweg-Segment (0.4, 9.2) -> (-0.35, 5.4).
    expect(getFootstepSurface('first-meadow', 0.4, 9.2)).toBe('earth');
    // ~0.65 m seitlich des Weganfangs: Wegrand.
    expect(getFootstepSurface('first-meadow', 1.05, 9.2)).toBe('gravel');
  });

  it('uses gravel at the pond shore', () => {
    // Teichzentrum (5.4, -2.6), Ufer in +X-Richtung (Radius X = 3.45).
    expect(getFootstepSurface('first-meadow', 5.4 + 3.45 * 1.1, -2.6)).toBe(
      'gravel',
    );
  });

  it('distinguishes treehouse deck (elevated) from the ground below', () => {
    expect(getFootstepSurface('treehouse', 0, 2.0, { y: 2.25 })).toBe('wood');
    expect(getFootstepSurface('treehouse', 0, 2.0, { y: 0 })).toBe('grass');
  });

  it('maps area-specific surfaces', () => {
    expect(getFootstepSurface('greenhouse', 0, 3.2)).toBe('gravel');
    expect(getFootstepSurface('greenhouse', 20, 0)).toBe('grass');
    expect(getFootstepSurface('star-garden', 0, 3.0)).toBe('stone');
    expect(getFootstepSurface('star-garden', 0, 8)).toBe('grass');
    expect(getFootstepSurface('memory-forest', 0, 0)).toBe('earth');
    expect(getFootstepSurface('secret-grove', -1.2, 2.6)).toBe('earth');
    // Quelle der geheimen Lichtung (2.4, -2.2): Uferkies.
    expect(getFootstepSurface('secret-grove', 2.4, -2.2)).toBe('gravel');
  });
});

describe('countFootfallsBetween', () => {
  it('counts footfalls at pi/2 and 3pi/2', () => {
    expect(countFootfallsBetween(0, Math.PI / 2)).toBe(1);
    expect(countFootfallsBetween(0, Math.PI)).toBe(1);
    expect(countFootfallsBetween(Math.PI, (3 * Math.PI) / 2)).toBe(1);
    expect(countFootfallsBetween(0, 2 * Math.PI - 0.01)).toBe(2);
  });

  it('does not count a phase that was only just left', () => {
    expect(countFootfallsBetween(Math.PI / 2, Math.PI / 2 + 0.1)).toBe(0);
    expect(countFootfallsBetween(1.0, 1.0)).toBe(0);
  });

  it('handles wrap-around past 2pi', () => {
    // Von kurz vor Zyklusende bis kurz nach pi/2 des nächsten Zyklus.
    expect(countFootfallsBetween(2 * Math.PI - 0.2, Math.PI / 2 + 0.1)).toBe(1);
    expect(countFootfallsBetween(5.5, 0.5)).toBe(0);
    expect(countFootfallsBetween(Number.NaN, 1)).toBe(0);
  });

  it('yields two steps per full gait cycle when sampled finely', () => {
    let steps = 0;
    let prev = 0;
    for (let phase = 0.05; phase < 2 * Math.PI; phase += 0.05) {
      steps += countFootfallsBetween(prev, phase);
      prev = phase;
    }
    steps += countFootfallsBetween(prev, 0);
    expect(steps).toBe(2);
  });
});

describe('getFootstepVolume / isFootstepAudible', () => {
  it('is silent at rest and grows with speed', () => {
    expect(getFootstepVolume(0)).toBe(0);
    expect(getFootstepVolume(0.25)).toBe(0);
    expect(getFootstepVolume(Number.NaN)).toBe(0);
    const walk = getFootstepVolume(1.65);
    const jog = getFootstepVolume(3.45);
    const run = getFootstepVolume(5.4);
    expect(walk).toBeGreaterThan(0);
    expect(jog).toBeGreaterThan(walk);
    expect(run).toBeGreaterThan(jog);
    expect(run).toBeLessThanOrEqual(1);
    expect(getFootstepVolume(99)).toBe(1);
  });

  it('requires grounded, standing and moving', () => {
    expect(
      isFootstepAudible({ grounded: true, pose: 'stand', horizontalSpeed: 1.65 }),
    ).toBe(true);
    expect(
      isFootstepAudible({ grounded: false, pose: 'stand', horizontalSpeed: 1.65 }),
    ).toBe(false);
    expect(
      isFootstepAudible({ grounded: true, pose: 'sit', horizontalSpeed: 1.65 }),
    ).toBe(false);
    expect(
      isFootstepAudible({ grounded: true, pose: 'stand', horizontalSpeed: 0 }),
    ).toBe(false);
  });
});
