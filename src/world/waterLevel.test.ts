import { afterEach, describe, expect, it } from 'vitest';
import {
  WATER_LEVEL_MAX_OFFSET,
  WATER_LEVEL_MAX_RATE_PER_SEC,
  WATER_LEVEL_MIN_OFFSET,
  advanceWaterLevelOffset,
  clampWaterLevelOffset,
  getCurrentWaterLevelOffset,
  getScaledWaterLevelOffset,
  getWaterFlowFactor,
  getWaterLevelEquilibrium,
  setCurrentWaterLevelOffset,
  stepWaterLevelOffset,
} from './waterLevel';
import {
  POND_WATER_Y,
  WHISPERING_BROOK_STEPPING_STONES,
  getPondWaterY,
  getWhisperingBrookSpringWaterSurfaceY,
  getWhisperingBrookWaterSurfaceY,
  sampleWhisperingBrookWaterCurrent,
} from './terrainMath';
import {
  createDefaultGardenSaveData,
  normalizeGardenSaveData,
  normalizeWaterLevelSaveState,
} from '../storage/saveSchema';

describe('waterLevel', () => {
  afterEach(() => {
    setCurrentWaterLevelOffset(0);
  });

  it('clamps offsets to the geometric bounds and sanitizes NaN', () => {
    expect(clampWaterLevelOffset(5)).toBe(WATER_LEVEL_MAX_OFFSET);
    expect(clampWaterLevelOffset(-5)).toBe(WATER_LEVEL_MIN_OFFSET);
    expect(clampWaterLevelOffset(0.03)).toBe(0.03);
    expect(clampWaterLevelOffset(Number.NaN)).toBe(0);
    expect(clampWaterLevelOffset(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('orders equilibria: thunderstorm highest, sunny day lowest', () => {
    const thunder = getWaterLevelEquilibrium('thunderstorm', 'day');
    const heavy = getWaterLevelEquilibrium('heavy-rain', 'day');
    const rain = getWaterLevelEquilibrium('rain', 'day');
    const light = getWaterLevelEquilibrium('light-rain', 'day');
    const foggy = getWaterLevelEquilibrium('foggy', 'morning');
    const cloudy = getWaterLevelEquilibrium('cloudy', 'day');
    const clearDay = getWaterLevelEquilibrium('clear', 'day');
    const clearNight = getWaterLevelEquilibrium('clear', 'night');

    expect(thunder).toBe(WATER_LEVEL_MAX_OFFSET);
    expect(thunder).toBeGreaterThan(heavy);
    expect(heavy).toBeGreaterThan(rain);
    expect(rain).toBeGreaterThan(light);
    expect(light).toBeGreaterThan(foggy);
    expect(foggy).toBeGreaterThan(cloudy);
    expect(cloudy).toBeGreaterThan(clearDay);
    // Nachts verdunstet weniger als am sonnigen Tag.
    expect(clearNight).toBeGreaterThan(clearDay);
    expect(clearDay).toBeGreaterThan(WATER_LEVEL_MIN_OFFSET);
  });

  it('rises slowly and monotonically under sustained rain', () => {
    let offset = 0;
    let prev = offset;
    for (let sec = 0; sec < 600; sec += 10) {
      offset = stepWaterLevelOffset(offset, 'rain', 'day', 10);
      expect(offset).toBeGreaterThanOrEqual(prev);
      prev = offset;
    }
    // Nach 10 Minuten Regen nahe am Gleichgewicht, aber nie darüber.
    expect(offset).toBeGreaterThan(0.04);
    expect(offset).toBeLessThanOrEqual(getWaterLevelEquilibrium('rain', 'day'));
  });

  it('falls more slowly than it rises (evaporation is lazy)', () => {
    const risen = stepWaterLevelOffset(0, 'thunderstorm', 'day', 60);
    const fallen = stepWaterLevelOffset(0, 'clear', 'day', 60);
    expect(risen).toBeGreaterThan(0);
    expect(fallen).toBeLessThan(0);
    expect(Math.abs(fallen)).toBeLessThan(risen);
  });

  it('never jumps: per-second change stays under the rate cap', () => {
    const fromMin = stepWaterLevelOffset(
      WATER_LEVEL_MIN_OFFSET,
      'thunderstorm',
      'day',
      1,
    );
    expect(fromMin - WATER_LEVEL_MIN_OFFSET).toBeLessThanOrEqual(
      WATER_LEVEL_MAX_RATE_PER_SEC + 1e-9,
    );
    const fromMax = stepWaterLevelOffset(
      WATER_LEVEL_MAX_OFFSET,
      'clear',
      'day',
      1,
    );
    expect(WATER_LEVEL_MAX_OFFSET - fromMax).toBeLessThanOrEqual(
      WATER_LEVEL_MAX_RATE_PER_SEC + 1e-9,
    );
  });

  it('respects the bounds even after very long extremes', () => {
    let offset = 0;
    for (let i = 0; i < 200; i++) {
      offset = stepWaterLevelOffset(offset, 'thunderstorm', 'day', 60);
    }
    expect(offset).toBeLessThanOrEqual(WATER_LEVEL_MAX_OFFSET);
    expect(offset).toBeGreaterThan(0.085);

    for (let i = 0; i < 400; i++) {
      offset = stepWaterLevelOffset(offset, 'clear', 'day', 60);
    }
    expect(offset).toBeGreaterThanOrEqual(WATER_LEVEL_MIN_OFFSET);
    expect(offset).toBeCloseTo(getWaterLevelEquilibrium('clear', 'day'), 3);
  });

  it('is a no-op for non-positive or invalid dt', () => {
    expect(stepWaterLevelOffset(0.02, 'rain', 'day', 0)).toBe(0.02);
    expect(stepWaterLevelOffset(0.02, 'rain', 'day', -5)).toBe(0.02);
    expect(stepWaterLevelOffset(0.02, 'rain', 'day', Number.NaN)).toBe(0.02);
    expect(stepWaterLevelOffset(99, 'rain', 'day', 0)).toBe(
      WATER_LEVEL_MAX_OFFSET,
    );
  });

  it('advanceWaterLevelOffset integrates manual weather over wall time', () => {
    const t0 = 1_700_000_000_000;
    const afterRain = advanceWaterLevelOffset(
      0,
      t0,
      t0 + 10 * 60_000,
      'rain',
      'day',
    );
    expect(afterRain).toBeGreaterThan(0.04);
    expect(afterRain).toBeLessThanOrEqual(0.05);

    const afterDrought = advanceWaterLevelOffset(
      afterRain,
      t0 + 10 * 60_000,
      t0 + 40 * 60_000,
      'clear',
      'day',
    );
    expect(afterDrought).toBeLessThan(afterRain);

    // Rückwärts oder leer: unverändert (geclampt).
    expect(advanceWaterLevelOffset(0.03, t0, t0, 'rain', 'day')).toBe(0.03);
    expect(advanceWaterLevelOffset(0.03, t0, t0 - 1000, 'rain', 'day')).toBe(
      0.03,
    );
  });

  it('advanceWaterLevelOffset settles during long offline spans', () => {
    const t0 = 1_700_000_000_000;
    const afterDays = advanceWaterLevelOffset(
      WATER_LEVEL_MAX_OFFSET,
      t0,
      t0 + 3 * 24 * 3600_000,
      'clear',
      'day',
    );
    expect(afterDays).toBeCloseTo(
      getWaterLevelEquilibrium('clear', 'day'),
      3,
    );
    expect(afterDays).toBeGreaterThanOrEqual(WATER_LEVEL_MIN_OFFSET);
  });

  it('advanceWaterLevelOffset stays bounded under auto weather', () => {
    const t0 = Date.now();
    const offset = advanceWaterLevelOffset(0, t0, t0 + 3600_000, 'auto', 'auto');
    expect(offset).toBeGreaterThanOrEqual(WATER_LEVEL_MIN_OFFSET);
    expect(offset).toBeLessThanOrEqual(WATER_LEVEL_MAX_OFFSET);
  });

  it('flow factor scales with the level and stays in a calm band', () => {
    expect(getWaterFlowFactor(0)).toBe(1);
    expect(getWaterFlowFactor(WATER_LEVEL_MAX_OFFSET)).toBeGreaterThan(1.15);
    expect(getWaterFlowFactor(WATER_LEVEL_MAX_OFFSET)).toBeLessThanOrEqual(1.2);
    expect(getWaterFlowFactor(WATER_LEVEL_MIN_OFFSET)).toBeLessThan(0.9);
    expect(getWaterFlowFactor(WATER_LEVEL_MIN_OFFSET)).toBeGreaterThanOrEqual(0.82);
    expect(getWaterFlowFactor(99)).toBe(getWaterFlowFactor(WATER_LEVEL_MAX_OFFSET));
  });

  it('runtime snapshot defaults to base level and clamps writes', () => {
    expect(getCurrentWaterLevelOffset()).toBe(0);
    setCurrentWaterLevelOffset(0.05);
    expect(getCurrentWaterLevelOffset()).toBe(0.05);
    expect(getScaledWaterLevelOffset(0.5)).toBeCloseTo(0.025);
    setCurrentWaterLevelOffset(10);
    expect(getCurrentWaterLevelOffset()).toBe(WATER_LEVEL_MAX_OFFSET);
    setCurrentWaterLevelOffset(Number.NaN);
    expect(getCurrentWaterLevelOffset()).toBe(0);
  });
});

describe('waterLevel terrain integration', () => {
  afterEach(() => {
    setCurrentWaterLevelOffset(0);
  });

  it('surface heights follow the level, spring at half amplitude', () => {
    setCurrentWaterLevelOffset(WATER_LEVEL_MAX_OFFSET);
    expect(getPondWaterY()).toBeCloseTo(POND_WATER_Y + WATER_LEVEL_MAX_OFFSET);
    expect(getWhisperingBrookWaterSurfaceY(0, 0)).toBeCloseTo(
      -0.18 + WATER_LEVEL_MAX_OFFSET,
    );
    expect(getWhisperingBrookSpringWaterSurfaceY(0)).toBeCloseTo(
      3.18 + WATER_LEVEL_MAX_OFFSET * 0.5,
    );
    // Expliziter Offset 0 liefert die Basisform für Geometrie-Builder.
    expect(getWhisperingBrookSpringWaterSurfaceY(0, 0)).toBeCloseTo(3.18);
    expect(getWhisperingBrookWaterSurfaceY(0, 0, 0)).toBeCloseTo(-0.18);
  });

  it('max level stays below stepping-stone tops and pond rim', () => {
    setCurrentWaterLevelOffset(WATER_LEVEL_MAX_OFFSET);
    const lowestStoneTop = Math.min(
      ...WHISPERING_BROOK_STEPPING_STONES.map((stone) => stone.topY),
    );
    // Bachwasser am Steinweg (x ~ -10.85) bleibt unter den Steinoberkanten.
    expect(getWhisperingBrookWaterSurfaceY(-10.85, -2.4)).toBeLessThan(
      lowestStoneTop - 0.08,
    );
    // Teich bleibt unter der Uferkante (Gelände am Rand >= -0.042).
    expect(getPondWaterY()).toBeLessThan(-0.042);
  });

  it('min level keeps brook and pool wet enough for boats', () => {
    setCurrentWaterLevelOffset(WATER_LEVEL_MIN_OFFSET);
    const stream = sampleWhisperingBrookWaterCurrent(-5, -1.7);
    expect(stream.zone).toBe('stream');
    expect(stream.depth).toBeGreaterThan(0.1);
    const pool = sampleWhisperingBrookWaterCurrent(13.8, -13.6);
    expect(pool.zone).toBe('pool');
    expect(pool.depth).toBeGreaterThan(0.3);
  });

  it('current speed scales with the level', () => {
    setCurrentWaterLevelOffset(0);
    const base = sampleWhisperingBrookWaterCurrent(0, -0.55).speed;
    setCurrentWaterLevelOffset(WATER_LEVEL_MAX_OFFSET);
    const high = sampleWhisperingBrookWaterCurrent(0, -0.55).speed;
    setCurrentWaterLevelOffset(WATER_LEVEL_MIN_OFFSET);
    const low = sampleWhisperingBrookWaterCurrent(0, -0.55).speed;
    expect(base).toBeGreaterThan(0);
    expect(high).toBeGreaterThan(base * 1.1);
    expect(low).toBeLessThan(base * 0.95);
  });

  it('downstream basin still comes to rest at any level', () => {
    for (const offset of [WATER_LEVEL_MIN_OFFSET, 0, WATER_LEVEL_MAX_OFFSET]) {
      setCurrentWaterLevelOffset(offset);
      expect(sampleWhisperingBrookWaterCurrent(-13.1, -2.44).speed).toBeLessThan(
        0.01,
      );
    }
  });
});

describe('waterLevel save compatibility', () => {
  it('legacy saves without waterLevel normalize to base level', () => {
    const legacy = { ...createDefaultGardenSaveData(1000) } as Record<
      string,
      unknown
    >;
    delete legacy.waterLevel;
    legacy.updatedAt = 4242;
    const normalized = normalizeGardenSaveData(legacy);
    expect(normalized.waterLevel).toEqual({ offset: 0, updatedAt: 4242 });
  });

  it('stored offsets are clamped and timestamps sanitized', () => {
    expect(
      normalizeWaterLevelSaveState({ offset: 3, updatedAt: 7 }, 99),
    ).toEqual({ offset: WATER_LEVEL_MAX_OFFSET, updatedAt: 7 });
    expect(
      normalizeWaterLevelSaveState({ offset: 'x', updatedAt: Number.NaN }, 99),
    ).toEqual({ offset: 0, updatedAt: 99 });
    expect(normalizeWaterLevelSaveState(undefined, 99)).toEqual({
      offset: 0,
      updatedAt: 99,
    });
    const roundTrip = normalizeGardenSaveData({
      ...createDefaultGardenSaveData(1000),
      waterLevel: { offset: 0.04, updatedAt: 1234 },
    });
    expect(roundTrip.waterLevel).toEqual({ offset: 0.04, updatedAt: 1234 });
  });
});
