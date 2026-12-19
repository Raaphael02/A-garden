import { beforeEach, describe, expect, it } from 'vitest';
import {
  ANCHOR_SLOTS,
  buildPulseCurveToSlot,
  CATEGORY_SIGNATURES,
  getActiveMilestones,
  MEMORIES_CATALOG,
} from './anchorSlots';
import {
  createInitialSaveData,
  sanitizeSaveData,
} from './persistence';
import { resolveMemoryForRecord, useSternenpfadStore } from './store';

describe('Sternenpfad der Erinnerungen', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.clear();
    }
    const initial = createInitialSaveData(1_700_000_000_000);
    useSternenpfadStore.setState({
      hydrated: true,
      memories: initial.memories,
      selectedSlotId: null,
      mode: 'explore',
      audioMuted: false,
      audioPlaying: false,
      customNoteOpen: false,
      shootingStarNonce: 0,
      branchPulse: null,
      replayWave: null,
    });
  });

  it('keeps fixed deterministic anchorSlots with normalized outward vectors', () => {
    expect(ANCHOR_SLOTS.length).toBeGreaterThanOrEqual(15);
    const ids = new Set(ANCHOR_SLOTS.map((s) => s.id));
    expect(ids.size).toBe(ANCHOR_SLOTS.length);

    for (const slot of ANCHOR_SLOTS) {
      const len = Math.hypot(slot.normal[0], slot.normal[1], slot.normal[2]);
      expect(len).toBeCloseTo(1, 2);
      const curve = buildPulseCurveToSlot(slot);
      expect(curve.points.length).toBeGreaterThanOrEqual(3);
    }
  });

  it('exposes distinct category signatures for alltag, insider, and meilenstein', () => {
    expect(CATEGORY_SIGNATURES.alltag.petalHex).not.toBe(
      CATEGORY_SIGNATURES.insider.petalHex,
    );
    expect(CATEGORY_SIGNATURES.insider.petalHex).not.toBe(
      CATEGORY_SIGNATURES.meilenstein.petalHex,
    );
  });

  it('unlocks milestone thresholds at 3, 7, and 15 memories', () => {
    expect(getActiveMilestones(2)).toEqual([]);
    expect(getActiveMilestones(3)).toEqual([3]);
    expect(getActiveMilestones(7)).toEqual([3, 7]);
    expect(getActiveMilestones(15)).toEqual([3, 7, 15]);
  });

  it('sanitizes persistence data and preserves custom text seeds', () => {
    const clean = sanitizeSaveData({
      version: 1,
      audioMuted: true,
      memories: [
        {
          id: 'mem-02',
          slotId: 'slot-02',
          category: 'insider',
          unlockedAt: 2000,
        },
        {
          id: 'mem-01',
          slotId: 'slot-01',
          category: 'alltag',
          unlockedAt: 1000,
          textSeed: '  Unser gemeinsamer Morgenkaffee  ',
        },
        {
          id: 'invalid-slot',
          slotId: 'does-not-exist',
          category: 'alltag',
          unlockedAt: 3000,
        },
      ],
    });

    expect(clean.audioMuted).toBe(true);
    expect(clean.memories.map((m) => m.id)).toEqual(['mem-01', 'mem-02']);
    expect(clean.memories[0].textSeed).toBe('Unser gemeinsamer Morgenkaffee');

    const resolved = resolveMemoryForRecord(clean.memories[0]);
    expect(resolved.message).toBe('Unser gemeinsamer Morgenkaffee');
  });

  it('unlocks new memories onto unoccupied anchorSlots and sorts replay wave oldest -> newest', () => {
    const store = useSternenpfadStore.getState();
    const initialCount = store.memories.length;
    expect(initialCount).toBe(
      MEMORIES_CATALOG.filter((m) => m.defaultUnlocked).length,
    );

    const unlocked = store.unlockNextMemory('Später Spaziergang unterm Mond', 'insider');
    expect(unlocked).not.toBeNull();
    expect(useSternenpfadStore.getState().memories.length).toBe(initialCount + 1);
    expect(useSternenpfadStore.getState().shootingStarNonce).toBe(1);

    useSternenpfadStore.getState().triggerReplayWave();
    const wave = useSternenpfadStore.getState().replayWave;
    expect(wave?.active).toBe(true);
    expect(wave?.orderedSlotIds[wave.orderedSlotIds.length - 1]).toBe(
      unlocked!.slotId,
    );
  });
});
