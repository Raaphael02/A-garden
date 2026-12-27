import { describe, expect, it } from 'vitest';
import {
  BUILD_ID,
  perfStats,
  recordHitchSample,
  resetPerfStats,
  summarizeFrameTimes,
} from './perfMode';

describe('recordHitchSample (ungekappt)', () => {
  it('zählt Schwellen und Max ohne Kappung', () => {
    const stats = { maxFrameMs: 0, hitchOver50Count: 0, hitchOver100Count: 0 };
    for (const ms of [16.7, 51, 120, 800, 49]) recordHitchSample(stats, ms);
    expect(stats).toEqual({
      maxFrameMs: 800,
      hitchOver50Count: 3,
      hitchOver100Count: 2,
    });
  });

  it('ignoriert ungültige Werte', () => {
    const stats = { maxFrameMs: 0, hitchOver50Count: 0, hitchOver100Count: 0 };
    for (const ms of [0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      recordHitchSample(stats, ms);
    }
    expect(stats.maxFrameMs).toBe(0);
  });
});

describe('perfStats Reset/Build', () => {
  it('Reset leert Hitch/CPU, behält Leiterstand', () => {
    perfStats.cpuTimesMs.push(12);
    perfStats.maxFrameMs = 500;
    perfStats.hitchOver50Count = 3;
    perfStats.dprLadderIndex = 2;
    resetPerfStats();
    expect(perfStats.cpuTimesMs).toEqual([]);
    expect(perfStats.maxFrameMs).toBe(0);
    expect(perfStats.hitchOver50Count).toBe(0);
    expect(perfStats.dprLadderIndex).toBe(2);
  });

  it('BUILD_ID ist gesetzt (Define oder Fallback)', () => {
    expect(typeof BUILD_ID).toBe('string');
    expect(BUILD_ID.length).toBeGreaterThan(0);
  });

  it('summarizeFrameTimes liefert CPU-avg/p95 wie Frame-Werte', () => {
    const summary = summarizeFrameTimes([10, 10, 10, 40]);
    expect(summary.avgMs).toBeCloseTo(17.5);
    expect(summary.p95Ms).toBe(40);
  });
});
