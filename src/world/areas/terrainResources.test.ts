import * as THREE from 'three';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// Textur-Generierung ist nicht Gegenstand dieses Tests (und in Node
// ohne Canvas langsam): geteiltes Dummy-Set wie aus dem echten Cache.
vi.mock('../proceduralTextures', () => ({
  getProceduralTextureSet: () => {
    const tex = new THREE.CanvasTexture(
      undefined as unknown as HTMLCanvasElement,
    );
    return {
      map: tex,
      normalMap: tex,
      roughnessMap: tex,
      aoMap: tex,
      metalnessMap: tex,
      heightMap: tex,
    };
  },
}));

import {
  clearTerrainResourcesForTests,
  getTerrainCacheStats,
  getTerrainResources,
  hasTerrainResources,
  preloadTerrainResources,
} from './terrainResources';

/**
 * Node hat kein Canvas: Minimal-Stub, damit die prozeduralen
 * Textursets (geteilte Cache-Ressource) erzeugt werden können.
 * getContext liefert null – die Textur bleibt leer, Geometrie-
 * und Material-Logik laufen unverändert.
 */
beforeAll(() => {
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => null,
    }),
  });
});

afterAll(() => {
  clearTerrainResourcesForTests();
  vi.unstubAllGlobals();
});

describe('terrainResources cache', () => {
  it('erzeugt Terrain pro Gebiet einmal und nutzt es bei Wiedereintritt wieder', () => {
    const first = getTerrainResources('first-meadow');
    const grove = getTerrainResources('secret-grove');
    const again = getTerrainResources('first-meadow');

    expect(again).toBe(first);
    expect(again.geometry).toBe(first.geometry);
    expect(again.material).toBe(first.material);
    expect(grove).not.toBe(first);
    expect(hasTerrainResources('first-meadow')).toBe(true);
    expect(hasTerrainResources('star-garden')).toBe(false);
    expect(getTerrainCacheStats()).toMatchObject({
      entries: 2,
      hits: 1,
      misses: 2,
      evictions: 0,
    });
  });

  it('disposed Geometrie/Material nicht beim Gebietswechsel', () => {
    const first = getTerrainResources('first-meadow');
    const geometryDispose = vi.spyOn(first.geometry, 'dispose');
    const materialDispose = vi.spyOn(first.material, 'dispose');

    getTerrainResources('evening-field');
    getTerrainResources('whispering-brook');
    getTerrainResources('first-meadow');

    expect(geometryDispose).not.toHaveBeenCalled();
    expect(materialDispose).not.toHaveBeenCalled();
  });

  it('preload ist in Node (kein window) ein No-op und erzeugt nichts', async () => {
    const before = getTerrainCacheStats().entries;
    await expect(preloadTerrainResources(['star-garden'])).resolves.toBe(0);
    expect(getTerrainCacheStats().entries).toBe(before);
    expect(hasTerrainResources('star-garden')).toBe(false);
  });
});
