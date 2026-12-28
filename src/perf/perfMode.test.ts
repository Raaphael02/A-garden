import { describe, expect, it } from 'vitest';
import {
  BUILD_ID,
  countSceneObjects,
  estimateShadowDrawCalls,
  perfStats,
  recordTierTransition,
  resolveHitchPhase,
  recordHitchSample,
  recordTexturePrebakeSet,
  type TexturePrebakeStats,
  resetPerfStats,
  summarizeFrameTimes,
} from './perfMode';

describe('recordHitchSample (ungekappt)', () => {
  it('zählt Schwellen und Max ohne Kappung', () => {
    const stats = {
      maxFrameMs: 0,
      maxFrameAtSec: -1,
      maxFramePhase: '',
      maxFramePhaseDetail: '',
      hitchOver50Count: 0,
      hitchOver100Count: 0,
    };
    for (const ms of [16.7, 51, 120, 800, 49]) recordHitchSample(stats, ms);
    expect(stats.maxFrameMs).toBe(800);
    expect(stats.hitchOver50Count).toBe(3);
    expect(stats.hitchOver100Count).toBe(2);
  });

  it('ignoriert ungültige Werte', () => {
    const stats = {
      maxFrameMs: 0,
      maxFrameAtSec: -1,
      maxFramePhase: '',
      maxFramePhaseDetail: '',
      hitchOver50Count: 0,
      hitchOver100Count: 0,
    };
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

describe('Tier-Wechsel-Protokoll + Schatten-Schätzung (Pass 3 C)', () => {
  it('recordTierTransition zählt nur echte Wechsel', () => {
    const stats = {
      tierChangeCount: 0,
      lastTierChangeReason: '',
      lastTierChangeAtSec: -1,
      tierTransitions: [] as Array<{
        from: string;
        to: string;
        reason: string;
        atSec: number;
      }>,
    };
    expect(recordTierTransition(stats, 'high', 'high', 'x', 1)).toBe(false);
    expect(recordTierTransition(stats, '', 'low', 'x', 1)).toBe(false);
    expect(
      recordTierTransition(stats, 'high', 'low', 'DPR-Boden', 12.34),
    ).toBe(true);
    expect(stats.tierChangeCount).toBe(1);
    expect(stats.lastTierChangeReason).toBe('DPR-Boden');
    expect(stats.lastTierChangeAtSec).toBeCloseTo(12.34);
    expect(stats.tierTransitions).toEqual([
      { from: 'high', to: 'low', reason: 'DPR-Boden', atSec: 12.34 },
    ]);
  });

  it('Reset löscht das Tier-Protokoll nicht, aber die Schatten-Schätzung', () => {
    perfStats.tierTransitions.length = 0;
    recordTierTransition(perfStats, 'high', 'low', 'Grund', 5);
    perfStats.startDeviceTier = 'high';
    perfStats.shadowDrawCallsEstimate = 300;
    resetPerfStats();
    expect(perfStats.tierChangeCount).toBe(1);
    expect(perfStats.startDeviceTier).toBe('high');
    expect(perfStats.shadowDrawCallsEstimate).toBe(-1);
    perfStats.tierTransitions.length = 0;
    perfStats.tierChangeCount = 0;
    perfStats.startDeviceTier = '';
  });

  it('estimateShadowDrawCalls: Differenz oder ehrlich unbekannt', () => {
    expect(estimateShadowDrawCalls(500, 200)).toBe(300);
    expect(estimateShadowDrawCalls(200, 500)).toBe(0);
    expect(estimateShadowDrawCalls(-1, 200)).toBe(-1);
    expect(estimateShadowDrawCalls(500, -1)).toBe(-1);
  });

  it('countSceneObjects zählt Meshes/Instanzen inkl. Eltern-Sichtbarkeit', () => {
    const counts = countSceneObjects({
      visible: true,
      children: [
        { isMesh: true, visible: true, children: [] },
        {
          isMesh: true,
          isInstancedMesh: true,
          count: 120,
          visible: true,
          children: [],
        },
        {
          visible: false,
          children: [{ isMesh: true, visible: true, children: [] }],
        },
        { visible: true, children: [] },
      ],
    });
    expect(counts).toEqual({
      meshes: 3,
      visibleMeshes: 2,
      instancedMeshes: 1,
      instances: 120,
    });
  });
});

describe('Hitch-Max Zeitpunkt/Phase (A05s 22,7-s-Blocker)', () => {
  it('resolveHitchPhase trennt Start/Veil/Area-Wechsel/Laufzeit', () => {
    expect(resolveHitchPhase('initial', 'first-frames')).toBe('start');
    expect(resolveHitchPhase('area', 'veil')).toBe('veil');
    expect(resolveHitchPhase('teleport', 'veil')).toBe('veil');
    expect(resolveHitchPhase('area', 'scene-applied')).toBe('area-switch');
    expect(resolveHitchPhase(null, null)).toBe('runtime');
  });

  it('Max behält Zeitpunkt/Phase des größten Hitchs, kleinere ändern nichts', () => {
    const stats = {
      maxFrameMs: 0,
      maxFrameAtSec: -1,
      maxFramePhase: '',
      maxFramePhaseDetail: '',
      hitchOver50Count: 0,
      hitchOver100Count: 0,
    };
    recordHitchSample(stats, 22740.7, {
      atSec: 31.2,
      phase: 'start',
      detail: 'initial:first-frames',
    });
    recordHitchSample(stats, 900, {
      atSec: 90,
      phase: 'runtime',
      detail: 'runtime',
    });
    expect(stats.maxFrameMs).toBeCloseTo(22740.7);
    expect(stats.maxFrameAtSec).toBeCloseTo(31.2);
    expect(stats.maxFramePhase).toBe('start');
    expect(stats.maxFramePhaseDetail).toBe('initial:first-frames');
  });
});

describe('recordTexturePrebakeSet (Pass 5 A)', () => {
  it('zählt Laden vs. Cache-Hit getrennt', () => {
    const stats: TexturePrebakeStats = {
      setsLoaded: 0,
      setsFromCache: 0,
      filesDownloaded: 0,
      filesFromCache: 0,
      bytesDownloaded: 0,
      loadMs: 0,
      fallbackSetsGenerated: 0,
      manifestState: '',
      manifestSets: 0,
      cacheWriteErrors: 0,
    };
    recordTexturePrebakeSet(stats, {
      filesDownloaded: 3,
      filesFromCache: 0,
      bytesDownloaded: 300,
      loadMs: 50,
    });
    recordTexturePrebakeSet(stats, {
      filesDownloaded: 0,
      filesFromCache: 3,
      bytesDownloaded: 0,
      loadMs: 5,
    });
    recordTexturePrebakeSet(stats, {
      filesDownloaded: 1,
      filesFromCache: 2,
      bytesDownloaded: 100,
      loadMs: Number.NaN,
    });
    expect(stats.setsLoaded).toBe(2);
    expect(stats.setsFromCache).toBe(1);
    expect(stats.filesDownloaded).toBe(4);
    expect(stats.filesFromCache).toBe(5);
    expect(stats.bytesDownloaded).toBe(400);
    expect(stats.loadMs).toBe(55);
  });
});
