import { beforeEach, describe, expect, it } from 'vitest';
import { getAreaHeight, sampleWhisperingBrookWaterCurrent } from '../terrainMath';
import {
  PAPER_BOAT_REACH_MAX_HEIGHT_DIFF,
  PAPER_BOAT_REACH_RADIUS,
  ensurePaperBoatRuntime,
  findNearestValidWaterLaunchPoint,
  findStrandedBoatRecoveryPoint,
  getPaperBoatRuntime,
  isValidPaperBoatWaterPoint,
  isWithinPaperBoatReach,
  placePaperBoatInWaterRuntime,
  resetAllPaperBoatRuntimes,
  restorePaperBoatRuntimes,
  setPaperBoatHeldRuntime,
  snapshotPaperBoatRuntimes,
  stepPaperBoatSimulationFrame,
} from './paperBoatState';

describe('isWithinPaperBoatReach', () => {
  it('allows pickup/launch within the shared radius', () => {
    expect(isWithinPaperBoatReach(0, 0, 0, PAPER_BOAT_REACH_RADIUS, 0, 0)).toBe(true);
    expect(isWithinPaperBoatReach(0, 0, 0, 1.5, 0.5, 1.5)).toBe(true);
  });

  it('rejects targets beyond the radius (no teleport across the valley)', () => {
    expect(
      isWithinPaperBoatReach(0, 0, 0, PAPER_BOAT_REACH_RADIUS + 0.01, 0, 0),
    ).toBe(false);
    // Valley floor to spring channel is far outside reach.
    expect(isWithinPaperBoatReach(13.8, 0, -10, 19.77, 2.9, -19.37)).toBe(false);
  });

  it('rejects targets across the cliff height window', () => {
    expect(
      isWithinPaperBoatReach(0, 3, 0, 1, 3 - PAPER_BOAT_REACH_MAX_HEIGHT_DIFF - 0.01, 0),
    ).toBe(false);
    expect(isWithinPaperBoatReach(0, 3, 0, 1, 2.8, 0)).toBe(true);
  });
});

describe('paper boat persistence snapshot/restore', () => {
  beforeEach(() => {
    resetAllPaperBoatRuntimes();
  });

  it('round-trips position, held state and boat count', () => {
    ensurePaperBoatRuntime('paperboat-sky');
    placePaperBoatInWaterRuntime('paperboat-sky', 14.55, -12.35);
    ensurePaperBoatRuntime('paperboat-blossom');
    setPaperBoatHeldRuntime('paperboat-blossom');

    const records = snapshotPaperBoatRuntimes(
      ['egg-paperboat-brook', 'paperboat-sky', 'paperboat-blossom'],
      'paperboat-blossom',
    );
    expect(records).toHaveLength(3);
    expect(records.find((r) => r.id === 'paperboat-blossom')?.location).toBe('held');

    resetAllPaperBoatRuntimes();
    const restored = restorePaperBoatRuntimes(records);
    expect(restored.activeBoatIds).toEqual([
      'egg-paperboat-brook',
      'paperboat-sky',
      'paperboat-blossom',
    ]);
    expect(restored.heldBoatId).toBe('paperboat-blossom');
    const sky = getPaperBoatRuntime('paperboat-sky');
    expect(sky?.location).toBe('water');
    expect(sky?.x).toBeCloseTo(14.55, 1);
    expect(sky?.z).toBeCloseTo(-12.35, 1);
    expect(getPaperBoatRuntime('paperboat-blossom')?.location).toBe('held');
  });

  it('falls back to the primary boat for legacy saves without records', () => {
    const restored = restorePaperBoatRuntimes(undefined);
    expect(restored).toEqual({
      activeBoatIds: ['egg-paperboat-brook'],
      heldBoatId: null,
    });
    expect(getPaperBoatRuntime('egg-paperboat-brook')?.location).toBe('water');
  });

  it('drops unknown ids and re-validates water positions', () => {
    const restored = restorePaperBoatRuntimes([
      { id: 'unknown-boat', location: 'water', x: 12, z: -12, yaw: 0 },
      // Dry meadow far from any water: must fall back to the spec spawn.
      { id: 'egg-paperboat-brook', location: 'water', x: 0, z: 20, yaw: 0.4 },
      // Mid-waterfall position: nudged to nearest valid water.
      { id: 'paperboat-sky', location: 'water', x: 16, z: -15.6, yaw: 0 },
    ]);
    expect(restored.activeBoatIds).toEqual(['egg-paperboat-brook', 'paperboat-sky']);
    for (const id of restored.activeBoatIds) {
      const rt = getPaperBoatRuntime(id);
      expect(rt?.location).toBe('water');
      expect(isValidPaperBoatWaterPoint(rt!.x, rt!.z, id).valid).toBe(true);
    }
  });
});

describe('stranded boat recovery', () => {
  beforeEach(() => {
    resetAllPaperBoatRuntimes();
  });

  it('finds a valid recovery point for a boat beached on the pool bank', () => {
    const rt = ensurePaperBoatRuntime('egg-paperboat-brook');
    placePaperBoatInWaterRuntime(rt.id, 10.8, -13.6);
    const cur = sampleWhisperingBrookWaterCurrent(rt.x, rt.z);
    expect(cur.zone).toBe('bank');
    const recovery = findStrandedBoatRecoveryPoint(rt, cur);
    expect(recovery).not.toBeNull();
    expect(isValidPaperBoatWaterPoint(recovery!.x, recovery!.z, rt.id).valid).toBe(
      true,
    );
  });

  it('glides a beached boat back into valid water while simulating', () => {
    const rt = ensurePaperBoatRuntime('egg-paperboat-brook');
    placePaperBoatInWaterRuntime(rt.id, 10.8, -13.6);
    for (let i = 0; i < 600; i++) {
      stepPaperBoatSimulationFrame([rt], i * 0.05, 0.05);
    }
    const cur = sampleWhisperingBrookWaterCurrent(rt.x, rt.z);
    expect(cur.zone).not.toBe('bank');
    expect(cur.depth).toBeGreaterThanOrEqual(0.035);
    expect(rt.strandedForSec).toBe(0);
  });
});

describe('launching above the waterfall from the ridge bank path', () => {
  beforeEach(() => {
    resetAllPaperBoatRuntimes();
  });

  it('finds a spring-channel launch spot from the outer bank path', () => {
    // Spring-axis point along=4, across=3.15 (outer ridge bank path).
    const x = 22.6 - Math.SQRT1_2 * 4 + Math.SQRT1_2 * 3.15;
    const z = -22.2 + Math.SQRT1_2 * 4 + Math.SQRT1_2 * 3.15;
    const y = getAreaHeight('whispering-brook', x, z);
    const spot = findNearestValidWaterLaunchPoint(x, z, y, 0, 'egg-paperboat-brook');
    expect(spot).not.toBeNull();
    expect(spot!.cur.zone).toBe('spring');
    expect(spot!.dist).toBeLessThanOrEqual(PAPER_BOAT_REACH_RADIUS);
  });
});
