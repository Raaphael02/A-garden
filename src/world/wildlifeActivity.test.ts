import { describe, expect, it } from 'vitest';
import {
  getBatActivity,
  getBeeActivity,
  getDragonflyActivity,
  getFireflyActivity,
  getFrogActivity,
  getKoiActivity,
  getOwlActivity,
  getPollenMoteActivity,
  getSongbirdActivity,
  getSnailActivity,
  stepGroundWetness,
} from './wildlifeActivity';

describe('dragonfly activity', () => {
  it('rests at night and shelters in rain', () => {
    expect(getDragonflyActivity('night', 'clear')).toBe(0);
    expect(getDragonflyActivity('day', 'clear')).toBe(1);
    expect(getDragonflyActivity('day', 'rain')).toBe(0);
    expect(getDragonflyActivity('day', 'thunderstorm')).toBe(0);
    expect(getDragonflyActivity('golden', 'clear')).toBeLessThan(
      getDragonflyActivity('morning', 'clear'),
    );
  });
});

describe('koi activity', () => {
  it('swims deeper and slower at night and in thunderstorms', () => {
    const day = getKoiActivity('day', 'clear');
    const night = getKoiActivity('night', 'clear');
    const storm = getKoiActivity('day', 'thunderstorm');
    expect(night.speedFactor).toBeLessThan(day.speedFactor);
    expect(night.depthOffset).toBeLessThan(day.depthOffset);
    expect(storm.speedFactor).toBeLessThan(day.speedFactor);
    expect(storm.depthOffset).toBeLessThan(day.depthOffset);
    expect(getKoiActivity('golden', 'clear').depthOffset).toBeGreaterThan(0);
  });
});

describe('frog activity', () => {
  it('croaks most at dusk/night, shelters in thunderstorms', () => {
    expect(getFrogActivity('golden', 'clear').croakFactor).toBe(1);
    expect(getFrogActivity('day', 'clear').croakFactor).toBeLessThan(
      getFrogActivity('night', 'clear').croakFactor,
    );
    expect(getFrogActivity('golden', 'thunderstorm')).toEqual({
      croakFactor: 0,
      sheltered: true,
    });
    expect(getFrogActivity('day', 'rain').croakFactor).toBeGreaterThan(
      getFrogActivity('day', 'clear').croakFactor,
    );
  });
});

describe('firefly vs pollen mote separation', () => {
  it('fireflies only glow at dusk/night', () => {
    expect(getFireflyActivity('day', 'clear')).toBe(0);
    expect(getFireflyActivity('morning', 'clear')).toBeLessThan(0.2);
    expect(getFireflyActivity('night', 'clear')).toBe(1);
    expect(getFireflyActivity('night', 'thunderstorm')).toBeLessThan(0.1);
  });

  it('pollen motes are daytime particles, gone at night and in rain', () => {
    expect(getPollenMoteActivity('night', 'clear')).toBe(0);
    expect(getPollenMoteActivity('day', 'clear')).toBe(1);
    expect(getPollenMoteActivity('day', 'rain')).toBe(0);
  });
});

describe('bee / owl / bat activity', () => {
  it('bees fly by day, not at night or in rain', () => {
    expect(getBeeActivity('day', 'clear')).toBe(1);
    expect(getBeeActivity('night', 'clear')).toBe(0);
    expect(getBeeActivity('day', 'light-rain')).toBe(0);
  });

  it('owl and bats are nocturnal', () => {
    expect(getOwlActivity('day', 'clear')).toBe(0);
    expect(getOwlActivity('night', 'clear')).toBe(1);
    expect(getOwlActivity('golden', 'clear')).toBeGreaterThan(0);
    expect(getBatActivity('day', 'clear')).toBe(0);
    expect(getBatActivity('golden', 'clear')).toBeGreaterThan(0.5);
    expect(getBatActivity('night', 'thunderstorm')).toBe(0);
  });
});

describe('ground wetness and snails', () => {
  it('wetness rises in rain and dries out afterwards', () => {
    let wetness = 0;
    wetness = stepGroundWetness(wetness, 'rain', 4);
    expect(wetness).toBe(1);
    wetness = stepGroundWetness(wetness, 'clear', 60);
    expect(wetness).toBeCloseTo(0.5);
    wetness = stepGroundWetness(wetness, 'clear', 600);
    expect(wetness).toBe(0);
  });

  it('snails appear on wet ground after rain, not in storms', () => {
    expect(getSnailActivity(0, 'clear')).toBe(0);
    expect(getSnailActivity(0.2, 'clear')).toBe(0);
    expect(getSnailActivity(0.8, 'clear')).toBeGreaterThan(0.5);
    expect(getSnailActivity(1, 'thunderstorm')).toBe(0);
    expect(getSnailActivity(0.8, 'light-rain')).toBeGreaterThan(0);
  });
});

describe('songbird activity', () => {
  it('morning chorus is loudest, night is silent', () => {
    expect(getSongbirdActivity('morning', 'clear')).toBe(1);
    expect(getSongbirdActivity('day', 'clear')).toBeLessThan(1);
    expect(getSongbirdActivity('golden', 'clear')).toBeLessThan(
      getSongbirdActivity('day', 'clear'),
    );
    expect(getSongbirdActivity('night', 'clear')).toBe(0);
  });

  it('rain dampens and storms silence songbirds', () => {
    expect(getSongbirdActivity('morning', 'rain')).toBeLessThan(0.5);
    expect(getSongbirdActivity('morning', 'thunderstorm')).toBe(0);
    expect(getSongbirdActivity('morning', 'heavy-rain')).toBe(0);
  });
});

describe('snow weather', () => {
  it('rests insects, bats, snails and frogs; dampens songbirds', () => {
    expect(getDragonflyActivity('day', 'snow')).toBe(0);
    expect(getBeeActivity('day', 'snow')).toBe(0);
    expect(getPollenMoteActivity('day', 'snow')).toBe(0);
    expect(getFireflyActivity('night', 'snow')).toBe(0);
    expect(getBatActivity('night', 'snow')).toBe(0);
    expect(getSnailActivity(1, 'snow')).toBe(0);
    expect(getFrogActivity('golden', 'snow')).toEqual({
      croakFactor: 0,
      sheltered: true,
    });
    expect(getSongbirdActivity('morning', 'snow')).toBeLessThan(
      getSongbirdActivity('morning', 'clear'),
    );
    expect(getSongbirdActivity('morning', 'snow')).toBeGreaterThan(0);
    const koi = getKoiActivity('day', 'snow');
    expect(koi.speedFactor).toBeLessThan(getKoiActivity('day', 'clear').speedFactor);
    expect(koi.depthOffset).toBeLessThan(getKoiActivity('day', 'clear').depthOffset);
  });
});
