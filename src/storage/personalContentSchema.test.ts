import { describe, expect, it } from 'vitest';
import {
  MAX_PET_COMPANIONS,
  PERSONAL_CONTENT_SCHEMA_VERSION,
  createDefaultPersonalContentVault,
  normalizePersonalContentVault,
} from './personalContentSchema';

describe('normalizePersonalContentVault', () => {
  it('returns a default vault with the starter companion for junk input', () => {
    for (const raw of [null, undefined, 'vault', 7]) {
      const vault = normalizePersonalContentVault(raw);
      expect(vault.version).toBe(PERSONAL_CONTENT_SCHEMA_VERSION);
      expect(vault.personalNotes).toEqual([]);
      expect(vault.petCompanions?.map((p) => p.name)).toEqual(['Momo']);
    }
  });

  it('drops malformed notes and backfills missing titles', () => {
    const vault = normalizePersonalContentVault({
      version: 2,
      personalNotes: [
        { id: 'a', title: '  ', text: 'Text', createdAt: 1 },
        { id: 'b', title: 'Titel', text: 'Text', createdAt: 2 },
        { text: 'ohne id', createdAt: 3 },
        'kaputt',
      ],
    });
    expect(vault.personalNotes).toHaveLength(2);
    expect(vault.personalNotes[0].title).toBe('Kleiner Gartenmoment');
    expect(vault.personalNotes[1].title).toBe('Titel');
  });

  it('drops custom moments without an id and defaults their fields', () => {
    const vault = normalizePersonalContentVault({
      version: 2,
      customMoments: [
        { id: 'm1', cooldownSec: 90.6 },
        { id: '  ', title: 'leer' },
        { title: 'ohne id' },
      ],
    });
    expect(vault.customMoments).toHaveLength(1);
    expect(vault.customMoments[0]).toMatchObject({
      id: 'm1',
      title: 'Unbenannter Moment',
      presentation: 'letter',
      unlockCondition: { type: 'always' },
      cooldownSec: 91,
      enabled: true,
    });
  });

  it('adds the starter companion when migrating a v1 vault without pets', () => {
    const migrated = normalizePersonalContentVault({ version: 1, petCompanions: [] });
    expect(migrated.petCompanions?.map((p) => p.id)).toEqual(['starter-momo-rabbit']);

    // A v2 vault may legitimately have no companions.
    const current = normalizePersonalContentVault({ version: 2, petCompanions: [] });
    expect(current.petCompanions).toEqual([]);
  });

  it('round-trips a default vault, backfilling companion stats', () => {
    const vault = createDefaultPersonalContentVault(1234);
    const normalized = normalizePersonalContentVault(vault);
    expect(normalized).toMatchObject({
      version: vault.version,
      updatedAt: 1234,
      personalNotes: [],
      customMoments: [],
    });
    expect(normalized.petCompanions?.[0]).toMatchObject({
      id: 'starter-momo-rabbit',
      name: 'Momo',
      hunger: 84,
      thirst: 86,
      energy: 88,
      growthStage: 'adult',
    });
    // Normalizing twice is stable.
    expect(normalizePersonalContentVault(normalized)).toEqual(normalized);
  });
  it('caps companions, dedupes ids and cleans orphan references', () => {
    const many = Array.from({ length: MAX_PET_COMPANIONS + 3 }, (_, i) => ({
      id: `pet-${i}`,
      type: 'rabbit',
      name: `Tier ${i}`,
      personality: 'Neugierig & sanft',
      createdAt: i,
    }));
    const capped = normalizePersonalContentVault({ version: 2, petCompanions: many });
    expect(capped.petCompanions).toHaveLength(MAX_PET_COMPANIONS);

    const cleaned = normalizePersonalContentVault({
      version: 2,
      petCompanions: [
        { id: 'a', type: 'cat', name: 'A', personality: 'x', createdAt: 1, partnerId: 'b' },
        { id: 'a', type: 'cat', name: 'Duplikat', personality: 'x', createdAt: 2 },
        { id: 'b', type: 'cat', name: 'B', personality: 'x', createdAt: 3, lastBredAt: 42 },
        // Elternteil 'gone' existiert nicht mehr -> parentIds fallen weg.
        { id: 'kid', type: 'cat', name: 'Kid', personality: 'x', createdAt: 4, parentIds: ['a', 'gone'] },
        { id: 'self', type: 'cat', name: 'Self', personality: 'x', createdAt: 5, parentIds: ['self', 'a'], partnerId: 'ghost' },
      ],
    });
    const byId = new Map(cleaned.petCompanions?.map((p) => [p.id, p]));
    expect([...byId.keys()]).toEqual(['a', 'b', 'kid', 'self']);
    // Einseitige Partnerbindung wird symmetrisch.
    expect(byId.get('a')?.partnerId).toBe('b');
    expect(byId.get('b')?.partnerId).toBe('a');
    expect(byId.get('b')?.lastBredAt).toBe(42);
    expect(byId.get('kid')?.parentIds).toBeUndefined();
    expect(byId.get('self')?.parentIds).toBeUndefined();
    expect(byId.get('self')?.partnerId).toBeUndefined();
  });
});
