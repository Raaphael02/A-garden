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

import {
  createGaitWeightShift,
  getAnimalDetailBudget,
  getIndividualVariation,
  hashStringSeed,
  sampleGaitWeightShift,
  sampleGazeOffset,
  stepFollowThrough,
} from './microMotion';

describe('microMotion individuality & gait', () => {
  it('hashStringSeed is stable and distinguishes ids', () => {
    expect(hashStringSeed('pet-1')).toBe(hashStringSeed('pet-1'));
    expect(hashStringSeed('pet-1')).not.toBe(hashStringSeed('pet-2'));
  });

  it('individual variation is deterministic and bounded', () => {
    const a = getIndividualVariation(123);
    expect(a).toEqual(getIndividualVariation(123));
    expect(a.scale).toBeGreaterThanOrEqual(0.94);
    expect(a.scale).toBeLessThanOrEqual(1.06);
    expect(a.bulk).toBeGreaterThanOrEqual(0.95);
    expect(a.bulk).toBeLessThanOrEqual(1.07);
    expect(Math.abs(a.tintShift)).toBeLessThanOrEqual(1);
    expect(getIndividualVariation(124)).not.toEqual(a);
  });

  it('gait weight shift is counterphase and zero at rest', () => {
    const out = createGaitWeightShift();
    sampleGaitWeightShift(1.2, 0, out);
    expect(out.roll).toBe(0);
    expect(out.hipSway).toBe(0);
    sampleGaitWeightShift(Math.PI / 2, 1, out);
    expect(out.roll).toBeGreaterThan(0);
    expect(out.headCounterRoll).toBeLessThan(0);
    expect(out.shoulderYaw).toBeLessThan(0);
    const ref = out;
    expect(sampleGaitWeightShift(0, 1, out)).toBe(ref);
  });

  it('follow-through lags, overshoots slightly and settles', () => {
    const s = { value: 0, velocity: 0 };
    let max = 0;
    for (let i = 0; i < 240; i++) {
      stepFollowThrough(s, 1, 90, 9, 1 / 60);
      max = Math.max(max, s.value);
    }
    expect(max).toBeGreaterThan(1);
    expect(s.value).toBeCloseTo(1, 2);
    expect(stepFollowThrough(s, 5, 90, 9, 0)).toBe(s.value);
  });

  it('gaze offset stays bounded and moves over time', () => {
    const out = { x: 0, y: 0 };
    const seen = new Set<string>();
    for (let t = 0; t < 30; t += 0.1) {
      sampleGazeOffset(t, 9, out);
      expect(Math.abs(out.x)).toBeLessThanOrEqual(0.55);
      expect(Math.abs(out.y)).toBeLessThanOrEqual(0.35);
      seen.add(out.x.toFixed(2));
    }
    expect(seen.size).toBeGreaterThan(5);
  });

  it('detail budget scales with tier', () => {
    expect(getAnimalDetailBudget('low').flakeCount).toBeLessThan(
      getAnimalDetailBudget('medium').flakeCount,
    );
    expect(getAnimalDetailBudget('medium').radialSegments).toBeLessThan(
      getAnimalDetailBudget('high').radialSegments,
    );
  });
});
