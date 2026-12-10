import { describe, expect, it } from 'vitest';
import {
  airborneContactShadow,
  contactShadowAlpha,
  contactShadowRadiusForFootprint,
  contactShadowRadiusForPlant,
} from './contactShadow';

describe('contactShadowAlpha', () => {
  it('is full in the core and zero at/beyond the rim (no hard edge)', () => {
    expect(contactShadowAlpha(0)).toBe(1);
    expect(contactShadowAlpha(0.3)).toBe(1);
    expect(contactShadowAlpha(1)).toBe(0);
    expect(contactShadowAlpha(1.5)).toBe(0);
    expect(contactShadowAlpha(Number.NaN)).toBe(0);
  });

  it('falls off monotonically and smoothly', () => {
    let prev = 1;
    for (let d = 0.3; d <= 1.0001; d += 0.05) {
      const a = contactShadowAlpha(d);
      expect(a).toBeLessThanOrEqual(prev);
      expect(prev - a).toBeLessThan(0.35);
      prev = a;
    }
    // Mid-radius is a soft half-shadow, not a grey disc edge.
    expect(contactShadowAlpha(0.66)).toBeGreaterThan(0.25);
    expect(contactShadowAlpha(0.66)).toBeLessThan(0.75);
  });
});

describe('contact shadow radii', () => {
  it('scales with footprint but stays bounded', () => {
    expect(contactShadowRadiusForFootprint(0.45)).toBeCloseTo(0.531);
    expect(contactShadowRadiusForFootprint(2)).toBe(1.05);
    expect(contactShadowRadiusForFootprint(0.01)).toBe(0.16);
    expect(contactShadowRadiusForFootprint(Number.NaN)).toBeCloseTo(0.472);
  });

  it('grows with plant progress', () => {
    expect(contactShadowRadiusForPlant(0)).toBeCloseTo(0.14);
    expect(contactShadowRadiusForPlant(1)).toBeCloseTo(0.38);
    expect(contactShadowRadiusForPlant(2)).toBeCloseTo(0.38);
    expect(contactShadowRadiusForPlant(-1)).toBeCloseTo(0.14);
  });
});

describe('airborneContactShadow', () => {
  it('is full on the ground and shrinks/fades with height', () => {
    expect(airborneContactShadow(0)).toEqual({ scale: 1, opacityFactor: 1 });
    const air = airborneContactShadow(1);
    expect(air.scale).toBeCloseTo(0.7);
    expect(air.opacityFactor).toBeCloseTo(0.49);
    expect(airborneContactShadow(10).scale).toBe(0.5);
    expect(airborneContactShadow(-2).scale).toBe(1);
  });
});
