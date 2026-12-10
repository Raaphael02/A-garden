import { describe, expect, it } from 'vitest';
import {
  getBlinkFactor,
  getBreathScale,
  getEarTwitch,
  getEyeScaleY,
  microHash,
} from './microMotion';

describe('microMotion', () => {
  it('hash is deterministic and in [0,1)', () => {
    expect(microHash(3, 4)).toBe(microHash(3, 4));
    for (let i = 0; i < 50; i++) {
      const v = microHash(i, i * 7);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('blink factor stays in [0,1] and closes sometimes', () => {
    let max = 0;
    let closedSamples = 0;
    for (let t = 0; t < 60; t += 0.02) {
      const f = getBlinkFactor(t, 42);
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThanOrEqual(1);
      max = Math.max(max, f);
      if (f > 0.5) closedSamples++;
    }
    expect(max).toBeGreaterThan(0.9);
    // Mostly open: closed less than 10 % of the time.
    expect(closedSamples / 3000).toBeLessThan(0.1);
  });

  it('different seeds blink at different times', () => {
    const a = Array.from({ length: 200 }, (_, i) => getBlinkFactor(i * 0.05, 1));
    const b = Array.from({ length: 200 }, (_, i) => getBlinkFactor(i * 0.05, 999));
    expect(a).not.toEqual(b);
  });

  it('eye scale never collapses fully', () => {
    expect(getEyeScaleY(0)).toBe(1);
    expect(getEyeScaleY(1)).toBeCloseTo(0.12);
    expect(getEyeScaleY(5)).toBeCloseTo(0.12);
  });

  it('ear twitch is usually zero and bounded', () => {
    let zeros = 0;
    for (let t = 0; t < 60; t += 0.02) {
      const v = getEarTwitch(t, 7);
      expect(Math.abs(v)).toBeLessThanOrEqual(0.16);
      if (v === 0) zeros++;
    }
    expect(zeros / 3000).toBeGreaterThan(0.85);
  });

  it('breath scale oscillates around 1', () => {
    expect(getBreathScale(0, 0)).toBe(1);
    let min = Infinity;
    let max = -Infinity;
    for (let t = 0; t < 10; t += 0.01) {
      const v = getBreathScale(t, 20);
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    expect(min).toBeLessThan(1);
    expect(max).toBeGreaterThan(1);
    expect(max - min).toBeLessThan(0.03);
  });
});
