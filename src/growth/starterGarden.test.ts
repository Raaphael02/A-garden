import { describe, expect, it } from 'vitest';
import { createDefaultGardenSaveData } from '../storage/saveSchema';
import {
  ensureStarterGardenInitialized,
  getSeedInventoryKey,
} from './starterGarden';

const NOW = 1_700_000_000_000;

describe('ensureStarterGardenInitialized', () => {
  it('seeds starter plants, inventory and discoveries on a fresh save', () => {
    const save = ensureStarterGardenInitialized(
      createDefaultGardenSaveData(NOW),
      NOW,
    );
    expect(save.initializedStarter).toBe(true);
    expect(save.initializedDecorations).toBe(true);
    expect(save.plants.map((p) => p.speciesId)).toEqual([
      'sky-forget-me-not',
      'meadow-daisy',
      'sun-tulip',
    ]);
    expect(save.plants.every((p) => p.areaId === 'first-meadow')).toBe(true);
    expect(save.inventory[getSeedInventoryKey('meadow-daisy')]).toBe(5);
    expect(save.inventory['res:dewdrop']).toBe(3);
    expect(save.inventory['deco:garden-lantern']).toBe(1);
    expect(save.discoveredSpeciesIds).toContain('sun-tulip');
  });

  it('is idempotent and preserves existing plants and inventory', () => {
    const first = ensureStarterGardenInitialized(
      createDefaultGardenSaveData(NOW),
      NOW,
    );
    const second = ensureStarterGardenInitialized(first, NOW + 1000);
    expect(second).toBe(first);

    const custom = {
      ...createDefaultGardenSaveData(NOW),
      inventory: { [getSeedInventoryKey('meadow-daisy')]: 99 },
    };
    const seeded = ensureStarterGardenInitialized(custom, NOW);
    expect(seeded.inventory[getSeedInventoryKey('meadow-daisy')]).toBe(99);
  });
});
