import { describe, expect, it } from 'vitest';
import {
  createSeededRandom,
  hashSeed,
  mulberry32,
} from './random';

describe('mulberry32', () => {
  it('produces the same sequence for the same seed', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const seqA = Array.from({ length: 100 }, () => a());
    const seqB = Array.from({ length: 100 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it('produces different sequences for different seeds', () => {
    const a = mulberry32(42);
    const b = mulberry32(43);
    const seqA = Array.from({ length: 10 }, () => a());
    const seqB = Array.from({ length: 10 }, () => b());
    expect(seqA).not.toEqual(seqB);
  });

  it('stays within [0, 1) and is roughly uniform', () => {
    const rng = mulberry32(2026);
    let sum = 0;
    const n = 10_000;
    for (let i = 0; i < n; i++) {
      const value = rng();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      sum += value;
    }
    // Mean of a uniform [0,1) distribution; generous bounds for a fixed seed.
    expect(sum / n).toBeGreaterThan(0.47);
    expect(sum / n).toBeLessThan(0.53);
  });
});

describe('hashSeed', () => {
  it('is deterministic for strings and distinguishes different strings', () => {
    expect(hashSeed('vanessa-garten')).toBe(hashSeed('vanessa-garten'));
    expect(hashSeed('vanessa-garten')).not.toBe(hashSeed('anderer-garten'));
  });

  it('passes numeric seeds through as uint32', () => {
    expect(hashSeed(42)).toBe(42);
    expect(hashSeed(-1)).toBe(0xffffffff);
  });
});

describe('createSeededRandom', () => {
  it('reproduces helper results for the same seed', () => {
    const run = () => {
      const rng = createSeededRandom('garten');
      return [
        rng.range(0, Math.PI * 2),
        rng.int(0, 4),
        rng.chance(0.5),
        rng.pick(['a', 'b', 'c']),
        rng.idSuffix(5),
      ];
    };
    expect(run()).toEqual(run());
  });

  it('range and int respect their bounds', () => {
    const rng = createSeededRandom(7);
    for (let i = 0; i < 1_000; i++) {
      const value = rng.range(0.29, 0.37);
      expect(value).toBeGreaterThanOrEqual(0.29);
      expect(value).toBeLessThan(0.37);
      const int = rng.int(2, 5);
      expect(int).toBeGreaterThanOrEqual(2);
      expect(int).toBeLessThan(5);
    }
  });

  it('chance clamps probabilities outside [0, 1]', () => {
    const rng = createSeededRandom(1);
    expect(rng.chance(0)).toBe(false);
    expect(rng.chance(-1)).toBe(false);
    expect(rng.chance(1)).toBe(true);
    expect(rng.chance(2)).toBe(true);
  });

  it('pick returns undefined for an empty list', () => {
    expect(createSeededRandom(1).pick([])).toBeUndefined();
  });

  it('idSuffix always has the requested base36 length', () => {
    const rng = createSeededRandom(99);
    for (let i = 0; i < 100; i++) {
      expect(rng.idSuffix(4)).toMatch(/^[0-9a-z]{4}$/);
      expect(rng.idSuffix(5)).toMatch(/^[0-9a-z]{5}$/);
    }
    expect(createSeededRandom(99).idSuffix()).toHaveLength(4);
  });
});
