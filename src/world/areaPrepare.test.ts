import { describe, expect, it } from 'vitest';
import { prepareAreaResources, type AreaPrepareDeps } from './areaPrepare';
import { buildingKindsForArea, textureKindsForArea } from '../perf/areaSwitch';
import type { TerrainBuildJob } from './areas/terrainResources';

/**
 * Prepare-Phase mit injizierten Deps: Reihenfolge, Slicing
 * (Paint zwischen Kinds), Cache-Hit-Verhalten und Abbruch —
 * ohne echte Textur-Generierung (Canvas fehlt in Node-Tests).
 */
function fakeDeps(overrides: Partial<AreaPrepareDeps> = {}) {
  const generated: string[] = [];
  const events: string[] = [];
  let clock = 0;
  const deps: Partial<AreaPrepareDeps> = {
    hasTextureKind: () => false,
    generateTextureKind: (kind) => {
      generated.push(kind);
      events.push(`gen:${kind}`);
      clock += 100;
    },
    hasBuildingKind: () => false,
    generateBuildingKind: (kind) => {
      generated.push(kind);
      events.push(`gen:${kind}`);
      clock += 10;
    },
    hasTerrain: () => false,
    createTerrainJob: (areaId): TerrainBuildJob => {
      let filled = 0;
      return {
        areaId,
        totalVertices: 12288,
        get filledVertices() {
          return filled;
        },
        step: (maxVertices) => {
          filled += maxVertices;
          events.push(`terrain:${filled}`);
          clock += 5;
          return filled >= 12288;
        },
        cancel: () => {
          events.push('terrain:cancel');
        },
      };
    },
    yieldPaint: async () => {
      events.push('paint');
    },
    now: () => clock,
    ...overrides,
  };
  return { deps, generated, events };
}

describe('prepareAreaResources', () => {
  it('generiert fehlende Kinds gesliced (Paint vor jedem Kind), Terrain danach', async () => {
    const { deps, generated, events } = fakeDeps();
    const details: Array<string | null> = [];
    const result = await prepareAreaResources('memory-forest', {
      deps,
      onDetail: (detail) => details.push(detail),
    });
    const expectedKinds = [
      ...textureKindsForArea('memory-forest'),
      ...buildingKindsForArea('memory-forest'),
    ];
    expect(generated).toEqual(expectedKinds);
    expect(result.textureKindsGenerated).toEqual([
      ...textureKindsForArea('memory-forest'),
    ]);
    expect(result.buildingKindsGenerated).toEqual([
      ...buildingKindsForArea('memory-forest'),
    ]);
    expect(result.terrainBuilt).toBe(true);
    expect(result.cancelled).toBe(false);
    // Vor jeder Generierung ein Paint (Veil-Detail sichtbar).
    const firstGen = events.indexOf(`gen:${expectedKinds[0]}`);
    expect(events[firstGen - 1]).toBe('paint');
    // Terrain erst nach allen Texturen (Boden-Kind-Voraussetzung).
    const lastGen = events.lastIndexOf(
      `gen:${expectedKinds[expectedKinds.length - 1]}`,
    );
    const firstTerrain = events.findIndex((event) =>
      event.startsWith('terrain:'),
    );
    expect(firstTerrain).toBeGreaterThan(lastGen);
    // Terrain in Scheiben, nicht in einem Block.
    expect(
      events.filter((event) => event.startsWith('terrain:')).length,
    ).toBeGreaterThan(1);
    // Detail nennt echten Zwischenschritt, am Ende gelöscht.
    expect(details[0]).toContain('leaf-litter');
    expect(details[details.length - 1]).toBeNull();
    expect(result.textureMs).toBeGreaterThan(0);
    expect(result.terrainMs).toBeGreaterThan(0);
  });

  it('Wiederbesuch: alles gecacht = keine Generierung, kein Terrain-Bau', async () => {
    const { deps, generated, events } = fakeDeps({
      hasTextureKind: () => true,
      hasBuildingKind: () => true,
      hasTerrain: () => true,
    });
    const result = await prepareAreaResources('memory-forest', { deps });
    expect(generated).toEqual([]);
    expect(events).toEqual([]);
    expect(result.terrainBuilt).toBe(false);
    expect(result.textureMs).toBe(0);
    expect(result.terrainMs).toBe(0);
  });

  it('Abbruch stoppt vor dem nächsten Kind und meldet cancelled', async () => {
    const { deps, generated } = fakeDeps();
    let checks = 0;
    const result = await prepareAreaResources('evening-field', {
      deps,
      isCancelled: () => {
        checks += 1;
        return checks > 4;
      },
    });
    expect(result.cancelled).toBe(true);
    expect(generated.length).toBeLessThan(
      textureKindsForArea('evening-field').length,
    );
    expect(result.terrainBuilt).toBe(false);
  });

  it('Generierungsfehler blockiert den Wechsel nicht (Mount erzeugt synchron)', async () => {
    const { deps } = fakeDeps({
      generateTextureKind: (kind) => {
        if (kind === 'leaf-litter') throw new Error('Canvas fehlt');
      },
    });
    const result = await prepareAreaResources('memory-forest', { deps });
    expect(result.cancelled).toBe(false);
    expect(result.textureKindsGenerated).not.toContain('leaf-litter');
    expect(result.terrainBuilt).toBe(true);
  });
});
