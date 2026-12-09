import { describe, expect, it } from 'vitest';
import {
  getSharedWindState,
  getWindState,
  resolveWindForStoreState,
} from './windSystem';

describe('getWindState', () => {
  it('is calm in fog/clear and strong in a thunderstorm', () => {
    const t = 37;
    const foggy = getWindState('foggy', t);
    const clear = getWindState('clear', t);
    const rain = getWindState('rain', t);
    const thunder = getWindState('thunderstorm', t);
    expect(foggy.strength).toBeLessThan(clear.strength);
    expect(clear.strength).toBeLessThan(rain.strength);
    expect(rain.strength).toBeLessThan(thunder.strength);
    expect(thunder.strength).toBeGreaterThan(0.75);
    expect(foggy.strength).toBeLessThan(0.2);
  });

  it('orders every weather by base strength at the same instant', () => {
    const order = [
      'foggy',
      'clear',
      'cloudy',
      'light-rain',
      'rain',
      'heavy-rain',
      'thunderstorm',
    ] as const;
    const strengths = order.map((w) => getWindState(w, 123).strength);
    for (let i = 1; i < strengths.length; i++) {
      expect(strengths[i]).toBeGreaterThan(strengths[i - 1]);
    }
  });

  it('gusts stay bounded and the direction vector is normalized', () => {
    for (let t = 0; t < 600; t += 7.3) {
      const wind = getWindState('thunderstorm', t);
      expect(wind.gustFactor).toBeGreaterThanOrEqual(0.65);
      expect(wind.gustFactor).toBeLessThanOrEqual(1.35);
      expect(Math.hypot(wind.vectorX, wind.vectorZ)).toBeCloseTo(1);
      // Wind blows roughly toward -X, never fully reversed.
      expect(wind.vectorX).toBeLessThan(-0.5);
    }
  });

  it('derives sway, rain slant and drift from strength', () => {
    const calm = getWindState('clear', 10);
    const storm = getWindState('thunderstorm', 10);
    expect(storm.swayMultiplier).toBeGreaterThan(calm.swayMultiplier * 2);
    expect(storm.rainSlantRad).toBeGreaterThan(calm.rainSlantRad);
    expect(storm.rainSlantRad).toBeLessThanOrEqual(0.24);
    expect(storm.rainDriftSpeed).toBeGreaterThan(calm.rainDriftSpeed);
  });

  it('is deterministic and tolerates non-finite time', () => {
    expect(getWindState('rain', 42)).toEqual(getWindState('rain', 42));
    expect(getWindState('rain', Number.NaN).strength).toBeGreaterThan(0);
  });
});

describe('getSharedWindState / resolveWindForStoreState', () => {
  it('shares one object inside a 50 ms bucket', () => {
    const a = getSharedWindState('rain', 100.01);
    const b = getSharedWindState('rain', 100.04);
    expect(a).toBe(b);
    const c = getSharedWindState('clear', 100.01);
    expect(c).not.toBe(a);
  });

  it('resolves auto weather through the atmosphere clock', () => {
    // 200 s into the 240 s weather cycle = foggy = calmest wind.
    const foggy = resolveWindForStoreState(
      { timeOfDay: 'day', weatherMode: 'auto' },
      200,
    );
    const manualStorm = resolveWindForStoreState(
      { timeOfDay: 'day', weatherMode: 'thunderstorm' },
      200,
    );
    expect(foggy.strength).toBeLessThan(manualStorm.strength);
  });
});
