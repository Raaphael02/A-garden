import { describe, expect, it } from 'vitest';
import {
  SAVE_SCHEMA_VERSION,
  createDefaultGardenSaveData,
  createDefaultUserSettings,
  normalizeCameraPoseSave,
  normalizeGardenSaveData,
  normalizeHouseInterior,
  normalizeUserSettings,
  normalizeWorldLighting,
} from './saveSchema';

describe('createDefaultGardenSaveData', () => {
  it('creates a fresh first-meadow save', () => {
    const save = createDefaultGardenSaveData(1234);
    expect(save.version).toBe(SAVE_SCHEMA_VERSION);
    expect(save.updatedAt).toBe(1234);
    expect(save.lastSavedArea).toBe('first-meadow');
    expect(save.unlockedAreas).toEqual(['first-meadow']);
    expect(save.plants).toEqual([]);
    expect(save.stats.plantedCount).toBe(0);
  });
});

describe('normalizeGardenSaveData', () => {
  it('returns defaults for non-object input', () => {
    for (const raw of [null, undefined, 42, 'save', true]) {
      const save = normalizeGardenSaveData(raw);
      expect(save.version).toBe(SAVE_SCHEMA_VERSION);
      expect(save.plants).toEqual([]);
      expect(save.unlockedAreas).toEqual(['first-meadow']);
    }
  });

  it('keeps valid fields and drops malformed entries', () => {
    const save = normalizeGardenSaveData({
      version: 999,
      initializedStarter: true,
      updatedAt: 555,
      lastSavedArea: 'star-garden',
      unlockedAreas: ['first-meadow', 'star-garden', 42],
      completedTaskIds: ['a', 1, 'b'],
      momentTriggerTimestamps: { x: 10, y: 'soon', z: Number.NaN },
      personalNotes: [
        { id: 'n1', title: 'T', text: 'Hallo', createdAt: 1 },
        { id: 2, text: 'kaputt', createdAt: 1 },
        null,
      ],
      stats: { plantedCount: 7, wateredCount: 'viel' },
      hasSeenWelcome: true,
    });
    // Version is always rewritten to the current schema version.
    expect(save.version).toBe(SAVE_SCHEMA_VERSION);
    expect(save.updatedAt).toBe(555);
    expect(save.lastSavedArea).toBe('star-garden');
    expect(save.unlockedAreas).toEqual(['first-meadow', 'star-garden']);
    expect(save.completedTaskIds).toEqual(['a', 'b']);
    expect(save.momentTriggerTimestamps).toEqual({ x: 10 });
    expect(save.personalNotes).toHaveLength(1);
    expect(save.stats.plantedCount).toBe(7);
    expect(save.stats.wateredCount).toBe(0);
    // visitedAreaIds is backfilled with the last saved area.
    expect(save.visitedAreaIds).toContain('star-garden');
  });

  it('infers starter/decoration initialization for legacy saves', () => {
    const legacy = normalizeGardenSaveData({
      plants: [{ id: 'p1' }],
      decorations: [{ id: 'd1' }],
    });
    expect(legacy.initializedStarter).toBe(true);
    expect(legacy.initializedDecorations).toBe(true);

    const empty = normalizeGardenSaveData({});
    expect(empty.initializedStarter).toBe(false);
    expect(empty.initializedDecorations).toBe(false);
  });

  it('clamps area bowl levels and defaults missing values', () => {
    const save = normalizeGardenSaveData({
      areaBowlLevels: {
        'first-meadow': { food: 1.5, water: -0.5, updatedAt: 9 },
        'star-garden': { food: 'voll' },
        kaputt: null,
      },
    });
    expect(save.areaBowlLevels?.['first-meadow']).toEqual({
      food: 1,
      water: 0,
      updatedAt: 9,
    });
    expect(save.areaBowlLevels?.['star-garden']?.food).toBe(0.9);
    expect(save.areaBowlLevels).not.toHaveProperty('kaputt');
  });

  it('round-trips a default save (backfilling areaBowlLevels)', () => {
    const save = createDefaultGardenSaveData(1234);
    expect(normalizeGardenSaveData(save)).toEqual({ ...save, areaBowlLevels: {} });
  });
});

describe('normalizeUserSettings', () => {
  it('returns defaults for non-object input', () => {
    expect(normalizeUserSettings(null)).toEqual(createDefaultUserSettings());
  });

  it('keeps valid values and replaces invalid enums with defaults', () => {
    const settings = normalizeUserSettings({
      hudVisible: false,
      highQuality: 'ja',
      timeOfDay: 'night',
      weatherMode: 'hurricane',
    });
    expect(settings.hudVisible).toBe(false);
    expect(settings.highQuality).toBe(true);
    expect(settings.timeOfDay).toBe('night');
    expect(settings.weatherMode).toBe('clear');
  });
});

describe('normalizeHouseInterior / normalizeWorldLighting', () => {
  it('validates enum fields and clamps brightness', () => {
    expect(normalizeHouseInterior({ wallTheme: 'neon' }).wallTheme).toBe('warm-oak');
    expect(normalizeHouseInterior({ wallTheme: 'sage-cottage' }).wallTheme).toBe(
      'sage-cottage',
    );
    expect(normalizeWorldLighting({ outdoorBrightness: 5 }).outdoorBrightness).toBe(2);
    expect(normalizeWorldLighting({ outdoorBrightness: 0 }).outdoorBrightness).toBe(0.2);
    expect(normalizeWorldLighting(null).outdoorWarmth).toBe('amber');
  });
});

describe('normalizeCameraPoseSave', () => {
  it('accepts valid poses and sanitizes unknown presets', () => {
    expect(
      normalizeCameraPoseSave({
        position: [1, 2, 3],
        target: [0, 0, 0],
        presetId: 'pond',
      }),
    ).toEqual({ position: [1, 2, 3], target: [0, 0, 0], presetId: 'pond' });
    expect(
      normalizeCameraPoseSave({
        position: [1, 2, 3],
        target: [0, 0, 0],
        presetId: 'orbit',
      })?.presetId,
    ).toBeNull();
  });

  it('rejects malformed poses', () => {
    expect(normalizeCameraPoseSave(null)).toBeNull();
    expect(normalizeCameraPoseSave({ position: [1, 2], target: [0, 0, 0] })).toBeNull();
    expect(
      normalizeCameraPoseSave({ position: [1, 2, Number.NaN], target: [0, 0, 0] }),
    ).toBeNull();
  });
});
