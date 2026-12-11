import { describe, expect, it } from 'vitest';
import type {
  EffectiveTimeOfDay,
  EffectiveWeatherMode,
} from './atmosphereCatalog';
import { getColorGradeParams, lerpColorGradeParams } from './colorGrading';

const TIMES: EffectiveTimeOfDay[] = ['morning', 'day', 'golden', 'night'];
const WEATHERS: EffectiveWeatherMode[] = [
  'clear',
  'cloudy',
  'foggy',
  'light-rain',
  'rain',
  'heavy-rain',
  'thunderstorm',
  'snow',
];

describe('getColorGradeParams', () => {
  it('keeps every time/weather combination finite and within subtle bounds', () => {
    for (const time of TIMES) {
      for (const weather of WEATHERS) {
        const params = getColorGradeParams(time, weather);
        for (const value of Object.values(params)) {
          expect(Number.isFinite(value)).toBe(true);
        }
        expect(params.vignetteStrength).toBeGreaterThanOrEqual(0);
        expect(params.vignetteStrength).toBeLessThanOrEqual(0.35);
        expect(params.saturation).toBeGreaterThanOrEqual(0.8);
        expect(params.saturation).toBeLessThanOrEqual(1.06);
        expect(params.warmth).toBeGreaterThanOrEqual(-1);
        expect(params.warmth).toBeLessThanOrEqual(1);
        expect(params.contrast).toBeGreaterThanOrEqual(0.95);
        expect(params.contrast).toBeLessThanOrEqual(1.05);
        expect(params.contrastPivot).toBeGreaterThanOrEqual(0.3);
        expect(params.contrastPivot).toBeLessThanOrEqual(0.55);
      }
    }
  });

  it('keeps a clear day close to neutral', () => {
    const params = getColorGradeParams('day', 'clear');
    expect(params.saturation).toBeGreaterThan(1.02);
    expect(params.saturation).toBeLessThan(1.08);
    expect(Math.abs(params.warmth)).toBeLessThan(0.15);
    expect(params.contrast).toBeGreaterThan(1.0);
    expect(params.contrast).toBeLessThan(1.04);
    expect(params.vignetteStrength).toBeLessThan(0.15);
  });

  it('keeps night saturated with a low contrast pivot (Paket B)', () => {
    const night = getColorGradeParams('night', 'clear');
    const day = getColorGradeParams('day', 'clear');
    // Keine starke Entsättigung mehr (vorher 0,94 = grauer Matsch
    // zusammen mit dem hellen Fog).
    expect(night.saturation).toBeGreaterThanOrEqual(0.97);
    expect(night.contrast).toBeGreaterThan(day.contrast);
    expect(night.contrastPivot).toBeLessThan(day.contrastPivot);
    expect(night.contrastPivot).toBeLessThanOrEqual(0.4);
  });

  it('makes golden hour the warmest and night the coolest phase', () => {
    for (const weather of WEATHERS) {
      const golden = getColorGradeParams('golden', weather).warmth;
      const night = getColorGradeParams('night', weather).warmth;
      expect(golden).toBeGreaterThan(getColorGradeParams('morning', weather).warmth);
      expect(golden).toBeGreaterThan(getColorGradeParams('day', weather).warmth);
      expect(night).toBeLessThan(getColorGradeParams('day', weather).warmth);
      expect(night).toBeLessThan(0);
    }
  });

  it('gives night the strongest vignette', () => {
    for (const weather of WEATHERS) {
      const night = getColorGradeParams('night', weather).vignetteStrength;
      for (const time of TIMES) {
        expect(night).toBeGreaterThanOrEqual(
          getColorGradeParams(time, weather).vignetteStrength,
        );
      }
    }
  });

  it('desaturates and cools monotonically with increasing rain', () => {
    const rainOrder: EffectiveWeatherMode[] = [
      'clear',
      'light-rain',
      'rain',
      'heavy-rain',
      'thunderstorm',
    ];
    for (const time of TIMES) {
      for (let i = 1; i < rainOrder.length; i++) {
        const prev = getColorGradeParams(time, rainOrder[i - 1]);
        const next = getColorGradeParams(time, rainOrder[i]);
        expect(next.saturation).toBeLessThan(prev.saturation);
        expect(next.warmth).toBeLessThan(prev.warmth);
        expect(next.vignetteStrength).toBeGreaterThan(prev.vignetteStrength);
      }
    }
  });

  it('lowers contrast in fog compared to clear sky', () => {
    for (const time of TIMES) {
      expect(getColorGradeParams(time, 'foggy').contrast).toBeLessThan(
        getColorGradeParams(time, 'clear').contrast,
      );
    }
  });
});

describe('lerpColorGradeParams', () => {
  it('returns the endpoints at t=0 and t=1 and clamps t outside [0, 1]', () => {
    const from = getColorGradeParams('day', 'clear');
    const to = getColorGradeParams('night', 'thunderstorm');
    expect(lerpColorGradeParams(from, to, 0)).toEqual(from);
    expect(lerpColorGradeParams(from, to, 1)).toEqual(to);
    expect(lerpColorGradeParams(from, to, -2)).toEqual(from);
    expect(lerpColorGradeParams(from, to, 3)).toEqual(to);
  });

  it('interpolates halfway between both parameter sets', () => {
    const from = getColorGradeParams('day', 'clear');
    const to = getColorGradeParams('golden', 'clear');
    const mid = lerpColorGradeParams(from, to, 0.5);
    expect(mid.warmth).toBeCloseTo((from.warmth + to.warmth) / 2);
    expect(mid.saturation).toBeCloseTo((from.saturation + to.saturation) / 2);
    expect(mid.vignetteStrength).toBeCloseTo(
      (from.vignetteStrength + to.vignetteStrength) / 2,
    );
    expect(mid.contrast).toBeCloseTo((from.contrast + to.contrast) / 2);
  });
});
