import { describe, expect, it } from 'vitest';
import { parseGardenBackupText, serializeGardenBackup } from './backupStorage';
import { createDefaultGardenSaveData, normalizeGardenSaveData } from './saveSchema';
import {
  LEGACY_EASTER_EGG_STORAGE_KEY,
  clearLegacyEasterEggIds,
  loadLegacyEasterEggIds,
  mergeDiscoveredIds,
} from './secretDiscovery';

describe('mergeDiscoveredIds', () => {
  it('unions and deduplicates while keeping order', () => {
    expect(mergeDiscoveredIds(['a', 'b'], ['b', 'c'])).toEqual(['a', 'b', 'c']);
    expect(mergeDiscoveredIds(undefined, ['x'])).toEqual(['x']);
    expect(mergeDiscoveredIds(['x'], undefined)).toEqual(['x']);
    expect(mergeDiscoveredIds([], [])).toEqual([]);
    expect(mergeDiscoveredIds(['', 'a', 'a'], [])).toEqual(['a']);
  });
});

describe('legacy easter egg migration', () => {
  it('loads ids from the old localStorage key', () => {
    const storage = {
      getItem: (key: string) =>
        key === LEGACY_EASTER_EGG_STORAGE_KEY
          ? JSON.stringify(['egg-gnome-cottage', 'egg-owl-forest', 42])
          : null,
    };
    expect(loadLegacyEasterEggIds(storage)).toEqual([
      'egg-gnome-cottage',
      'egg-owl-forest',
    ]);
  });

  it('tolerates missing or malformed legacy data', () => {
    expect(loadLegacyEasterEggIds({ getItem: () => null })).toEqual([]);
    expect(loadLegacyEasterEggIds({ getItem: () => '{broken' })).toEqual([]);
    expect(loadLegacyEasterEggIds({ getItem: () => '"nope"' })).toEqual([]);
    expect(loadLegacyEasterEggIds(undefined)).toEqual([]);
  });

  it('clears the legacy key after migration', () => {
    const removed: string[] = [];
    clearLegacyEasterEggIds({
      removeItem: (key: string) => removed.push(key),
    });
    expect(removed).toEqual([LEGACY_EASTER_EGG_STORAGE_KEY]);
  });

  it('merged legacy ids survive save normalization', () => {
    const save = createDefaultGardenSaveData();
    save.discoveredEasterEggIds = mergeDiscoveredIds(
      save.discoveredEasterEggIds,
      ['egg-clover-meadow'],
    );
    const normalized = normalizeGardenSaveData(
      JSON.parse(JSON.stringify(save)),
    );
    expect(normalized.discoveredEasterEggIds).toEqual(['egg-clover-meadow']);
  });
});

describe('secrets in save + backup', () => {
  it('defaults to empty lists and normalizes malformed entries', () => {
    const defaults = createDefaultGardenSaveData();
    expect(defaults.discoveredEasterEggIds).toEqual([]);
    expect(defaults.discoveredSecretFeatureIds).toEqual([]);
    const normalized = normalizeGardenSaveData({
      ...defaults,
      discoveredEasterEggIds: ['egg-a', 'egg-a', 7, ''],
      discoveredSecretFeatureIds: 'nope',
    });
    expect(normalized.discoveredEasterEggIds).toEqual(['egg-a']);
    expect(normalized.discoveredSecretFeatureIds).toEqual([]);
  });

  it('round-trips easter eggs and inspectable secrets through a backup', () => {
    const save = createDefaultGardenSaveData();
    save.initializedStarter = true;
    save.discoveredEasterEggIds = ['egg-gnome-cottage', 'egg-paperboat-brook'];
    save.discoveredSecretFeatureIds = ['inspect-secret-1'];
    const parsed = parseGardenBackupText(serializeGardenBackup(save));
    expect(parsed.gardenSave.discoveredEasterEggIds).toEqual([
      'egg-gnome-cottage',
      'egg-paperboat-brook',
    ]);
    expect(parsed.gardenSave.discoveredSecretFeatureIds).toEqual([
      'inspect-secret-1',
    ]);
  });

  it('imports old backups without the new fields as empty lists', () => {
    const save = createDefaultGardenSaveData();
    const legacy = { ...save } as Record<string, unknown>;
    delete legacy.discoveredEasterEggIds;
    delete legacy.discoveredSecretFeatureIds;
    const parsed = parseGardenBackupText(
      JSON.stringify({ app: 'A Garden for You', version: 1, data: legacy }),
    );
    expect(parsed.gardenSave.discoveredEasterEggIds).toEqual([]);
    expect(parsed.gardenSave.discoveredSecretFeatureIds).toEqual([]);
  });
});
