import { describe, expect, it } from 'vitest';
import {
  GROUND_EFFECT_MAX_COUNTS,
  PUDDLE_CELL_SIZE,
  getCloudShadowOpacity,
  getCloudShadowStrength,
  getGodRayOpacity,
  getGodRayStrength,
  getGroundDryingMultiplier,
  getGroundEffectCounts,
  getLeafDensityFactor,
  getLeafVisibilityScale,
  getPuddleAreaSeed,
  getPuddleCellPlacement,
  getPuddleGrowth,
  getPuddleOpacity,
  isPuddleAreaAllowed,
  stepGroundWetness,
} from './groundAtmosphere';

function simulateWetness(
  start: number,
  rainFactor: number,
  seconds: number,
  dryingMultiplier = 1,
): number {
  let wetness = start;
  const step = 0.5;
  for (let t = 0; t < seconds; t += step) {
    wetness = stepGroundWetness(wetness, rainFactor, step, dryingMultiplier);
  }
  return wetness;
}

describe('stepGroundWetness', () => {
  it('integrates rain over time instead of jumping', () => {
    // rainFactor 0.72 = 'rain' in the frame resolution.
    const after10s = simulateWetness(0, 0.72, 10);
    const after60s = simulateWetness(0, 0.72, 60);
    const after300s = simulateWetness(0, 0.72, 300);
    expect(after10s).toBeGreaterThan(0.05);
    expect(after10s).toBeLessThan(0.35);
    expect(after60s).toBeGreaterThan(after10s);
    expect(after300s).toBeGreaterThan(after60s);
    expect(after300s).toBeLessThanOrEqual(1);
  });

  it('orders equilibria by rain intensity', () => {
    const drizzle = simulateWetness(0, 0.38, 900);
    const rain = simulateWetness(0, 0.72, 900);
    const heavy = simulateWetness(0, 1.0, 900);
    const thunder = simulateWetness(0, 1.25, 900);
    expect(drizzle).toBeGreaterThan(0.5);
    expect(drizzle).toBeLessThan(rain);
    expect(rain).toBeLessThan(heavy);
    expect(heavy).toBeLessThan(thunder);
    expect(thunder).toBeLessThan(1);
  });

  it('dries slowly so puddles linger after rain', () => {
    const soaked = simulateWetness(0, 0.72, 300);
    const after1minDry = simulateWetness(soaked, 0, 60);
    const after3minDry = simulateWetness(soaked, 0, 180);
    const after10minDry = simulateWetness(soaked, 0, 600);
    // Still clearly wet a minute after the rain stops...
    expect(after1minDry).toBeGreaterThan(soaked * 0.7);
    expect(after3minDry).toBeGreaterThan(0.25);
    // ...but eventually dries out.
    expect(after10minDry).toBeLessThan(0.15);
    expect(after10minDry).toBeGreaterThanOrEqual(0);
  });

  it('is independent of step subdivision and never overshoots', () => {
    const oneStep = stepGroundWetness(0.2, 1.0, 30);
    let manySteps = 0.2;
    for (let i = 0; i < 300; i++) {
      manySteps = stepGroundWetness(manySteps, 1.0, 0.1);
    }
    expect(manySteps).toBeCloseTo(oneStep, 6);
    expect(stepGroundWetness(0.99, 1.25, 3600)).toBeLessThanOrEqual(1);
    expect(stepGroundWetness(0.01, 0, 3600)).toBeGreaterThanOrEqual(0);
  });

  it('tolerates invalid input', () => {
    expect(stepGroundWetness(Number.NaN, 0.72, 10)).toBeGreaterThan(0);
    expect(stepGroundWetness(0.5, Number.NaN, 0)).toBe(0.5);
    expect(stepGroundWetness(0.5, 0.72, -5)).toBe(0.5);
    expect(stepGroundWetness(2, 0, 10)).toBeLessThanOrEqual(1);
  });
});

describe('getGroundDryingMultiplier', () => {
  it('dries fastest in clear daylight, slowest in fog/night', () => {
    expect(getGroundDryingMultiplier('clear', 'day')).toBeGreaterThan(
      getGroundDryingMultiplier('clear', 'morning'),
    );
    expect(getGroundDryingMultiplier('clear', 'morning')).toBeGreaterThan(
      getGroundDryingMultiplier('clear', 'night'),
    );
    expect(getGroundDryingMultiplier('foggy', 'day')).toBeLessThan(
      getGroundDryingMultiplier('cloudy', 'day'),
    );
    const sunny = simulateWetness(0.8, 0, 120, getGroundDryingMultiplier('clear', 'day'));
    const foggy = simulateWetness(0.8, 0, 120, getGroundDryingMultiplier('foggy', 'day'));
    expect(sunny).toBeLessThan(foggy);
  });
});

describe('puddles', () => {
  it('excludes greenhouse and treehouse interiors', () => {
    expect(isPuddleAreaAllowed('greenhouse')).toBe(false);
    expect(isPuddleAreaAllowed('treehouse')).toBe(false);
    for (const area of [
      'first-meadow',
      'memory-forest',
      'evening-field',
      'star-garden',
      'secret-grove',
      'sunlit-glade',
      'whispering-brook',
    ] as const) {
      expect(isPuddleAreaAllowed(area)).toBe(true);
    }
  });

  it('grows puddles past their individual threshold only', () => {
    expect(getPuddleGrowth(0, 0.2)).toBe(0);
    expect(getPuddleGrowth(0.2, 0.2)).toBe(0);
    expect(getPuddleGrowth(0.6, 0.2)).toBeGreaterThan(0);
    expect(getPuddleGrowth(0.6, 0.2)).toBeLessThan(1);
    expect(getPuddleGrowth(1, 0.2)).toBe(1);
    // Low-threshold hollows fill before high-threshold spots.
    expect(getPuddleGrowth(0.45, 0.15)).toBeGreaterThan(
      getPuddleGrowth(0.45, 0.55),
    );
    expect(getPuddleOpacity(0)).toBe(0);
    expect(getPuddleOpacity(1)).toBeLessThan(0.7);
  });

  it('places puddles deterministically per world cell', () => {
    const seed = getPuddleAreaSeed('first-meadow');
    const a = getPuddleCellPlacement(seed, 3, -2);
    const b = getPuddleCellPlacement(seed, 3, -2);
    expect(a).toEqual(b);
    const otherArea = getPuddleCellPlacement(
      getPuddleAreaSeed('memory-forest'),
      3,
      -2,
    );
    expect(otherArea).not.toEqual(a);
    for (let cellX = -6; cellX <= 6; cellX++) {
      for (let cellZ = -6; cellZ <= 6; cellZ++) {
        const p = getPuddleCellPlacement(seed, cellX, cellZ);
        expect(Math.abs(p.jitterX)).toBeLessThanOrEqual(PUDDLE_CELL_SIZE / 2);
        expect(Math.abs(p.jitterZ)).toBeLessThanOrEqual(PUDDLE_CELL_SIZE / 2);
        expect(p.radius).toBeGreaterThan(0.3);
        expect(p.radius).toBeLessThan(1.5);
        expect(p.threshold).toBeGreaterThan(0);
        expect(p.threshold).toBeLessThan(0.8);
      }
    }
    // Some cells stay dry so the pattern has gaps.
    const cells = Array.from({ length: 100 }, (_, i) =>
      getPuddleCellPlacement(seed, i - 50, i % 7),
    );
    expect(cells.some((p) => !p.exists)).toBe(true);
    expect(cells.some((p) => p.exists)).toBe(true);
  });
});

describe('cloud shadows', () => {
  it('needs clouds and daylight', () => {
    expect(getCloudShadowStrength(0, 1)).toBe(0); // clear sky
    expect(getCloudShadowStrength(0.82, 0)).toBe(0); // night
    expect(getCloudShadowStrength(0.82, 1)).toBeCloseTo(0.82);
    // Cloudy casts stronger shadows than foggy (cloudFactor 0.42).
    expect(getCloudShadowStrength(0.82, 1)).toBeGreaterThan(
      getCloudShadowStrength(0.42, 1),
    );
    expect(getCloudShadowOpacity(1)).toBeLessThanOrEqual(0.25);
    expect(getCloudShadowOpacity(0)).toBe(0);
  });
});

describe('falling leaves', () => {
  it('density grows with weather severity and wind', () => {
    const wind = 0.4;
    expect(getLeafDensityFactor('foggy', wind)).toBeLessThan(
      getLeafDensityFactor('clear', wind),
    );
    expect(getLeafDensityFactor('clear', wind)).toBeLessThan(
      getLeafDensityFactor('cloudy', wind),
    );
    expect(getLeafDensityFactor('rain', wind)).toBeLessThan(
      getLeafDensityFactor('heavy-rain', wind),
    );
    expect(getLeafDensityFactor('heavy-rain', wind)).toBeLessThan(
      getLeafDensityFactor('thunderstorm', wind),
    );
    expect(getLeafDensityFactor('cloudy', 1.2)).toBeGreaterThan(
      getLeafDensityFactor('cloudy', 0.1),
    );
    expect(getLeafDensityFactor('thunderstorm', 1.6)).toBeLessThanOrEqual(1);
    expect(getLeafDensityFactor('clear', Number.NaN)).toBeGreaterThan(0);
  });

  it('visibility scale has a soft density edge', () => {
    expect(getLeafVisibilityScale(0, 0.5)).toBe(1);
    expect(getLeafVisibilityScale(0.5, 0.5)).toBeCloseTo(0.5);
    expect(getLeafVisibilityScale(1, 0.5)).toBe(0);
    expect(getLeafVisibilityScale(0, 0)).toBeLessThan(1);
    expect(getLeafVisibilityScale(0.9, 1)).toBe(1);
  });
});

describe('god rays', () => {
  it('only appear morning/evening in clear weather', () => {
    expect(getGodRayStrength('morning', 'clear')).toBeGreaterThan(0);
    expect(getGodRayStrength('golden', 'clear')).toBeGreaterThan(
      getGodRayStrength('morning', 'clear'),
    );
    expect(getGodRayStrength('day', 'clear')).toBe(0);
    expect(getGodRayStrength('night', 'clear')).toBe(0);
    for (const weather of [
      'cloudy',
      'foggy',
      'light-rain',
      'rain',
      'heavy-rain',
      'thunderstorm',
    ] as const) {
      expect(getGodRayStrength('golden', weather)).toBe(0);
      expect(getGodRayStrength('morning', weather)).toBe(0);
    }
    expect(getGodRayOpacity(1)).toBeLessThan(0.12);
    expect(getGodRayOpacity(0)).toBe(0);
  });
});

describe('getGroundEffectCounts', () => {
  it('reduces instance counts for mobile and software GL', () => {
    const desktop = getGroundEffectCounts({
      isMobile: false,
      isSoftwareGl: false,
      highQuality: true,
    });
    const mobile = getGroundEffectCounts({
      isMobile: true,
      isSoftwareGl: false,
      highQuality: true,
    });
    const lowQuality = getGroundEffectCounts({
      isMobile: false,
      isSoftwareGl: false,
      highQuality: false,
    });
    const software = getGroundEffectCounts({
      isMobile: false,
      isSoftwareGl: true,
      highQuality: true,
    });
    expect(desktop).toEqual({ ...GROUND_EFFECT_MAX_COUNTS });
    for (const key of ['puddles', 'cloudShadows', 'leaves', 'godRays'] as const) {
      expect(mobile[key]).toBeLessThan(desktop[key]);
      expect(lowQuality[key]).toBeLessThan(desktop[key]);
      expect(software[key]).toBeLessThan(mobile[key]);
      expect(software[key]).toBeGreaterThan(0);
    }
  });
});
