import { describe, expect, it } from 'vitest';
import {
  groupMemoryForestTrees,
  memoryForestTreeLod,
  memoryForestTreePlacements,
  memoryForestTreeTriangleProxy,
} from './memoryForestTrees';

describe('memoryForestTrees (Perf-Pass 4, Paket C)', () => {
  it('platziert alle 28 Bäume (12 innen, 16 außen) wie bisher', () => {
    const placements = memoryForestTreePlacements();
    expect(placements).toHaveLength(28);
    expect(placements.filter((tree) => tree.ring === 'inner')).toHaveLength(12);
    expect(placements.filter((tree) => tree.ring === 'outer')).toHaveLength(16);
    // Deterministisch: zweiter Aufruf identisch (keine Zufallsquelle).
    expect(memoryForestTreePlacements()).toEqual(placements);
  });

  it('gruppiert jeden Baum genau einmal in Ring × Quadrant × Variante', () => {
    const placements = memoryForestTreePlacements();
    const groups = groupMemoryForestTrees(placements);
    const grouped = groups.flatMap((group) => group.trees.map((tree) => tree.index));
    expect(grouped.sort((a, b) => a - b)).toEqual(
      placements.map((tree) => tree.index),
    );
    for (const group of groups) {
      for (const tree of group.trees) {
        expect(tree.ring).toBe(group.ring);
        expect(tree.sector).toBe(group.sector);
        expect(tree.variant).toBe(group.variant);
      }
    }
    // 16 Gruppen × 3 Teile = 48 InstancedMeshes statt 84 Einzel-Meshes;
    // gezeichnet wird davon nur der Frustum-Anteil.
    expect(groups.length).toBeLessThanOrEqual(16);
    expect(groups.length * 3).toBeLessThan(28 * 3);
  });

  it('High-Tier behält exakt das bisherige Nahdetail (keine Absenkung)', () => {
    for (const ring of ['inner', 'outer'] as const) {
      const lod = memoryForestTreeLod(ring, false);
      expect(lod.trunkDetail).toBe(2);
      expect(lod.crownDetail).toBe(2);
      expect(lod.crownLeafCount).toBe(72);
      expect(lod.sprayCards(0)).toBe(46);
      expect(lod.sprayCards(1)).toBe(44);
    }
  });

  it('Low-Tier: innen eine Stufe, außen Fern-LOD', () => {
    const inner = memoryForestTreeLod('inner', true);
    expect(inner.trunkDetail).toBe(1);
    expect(inner.crownDetail).toBe(1);
    expect(inner.crownLeafCount).toBeLessThan(72);
    const outer = memoryForestTreeLod('outer', true);
    expect(outer.trunkDetail).toBeLessThan(inner.trunkDetail);
    expect(outer.crownDetail).toBeLessThan(inner.crownDetail);
    expect(outer.crownLeafCount).toBeLessThan(inner.crownLeafCount);
    expect(outer.sprayCards(0)).toBeLessThan(inner.sprayCards(0));
  });

  it('Dreieck-Proxy: Low deutlich unter High (195k → Ziel < 75k)', () => {
    const high = memoryForestTreeTriangleProxy(false);
    const low = memoryForestTreeTriangleProxy(true);
    // Ist-Zustand vor Paket C (alle 28 Bäume, Nahdetail).
    expect(high.total).toBeGreaterThan(180_000);
    expect(high.total).toBeLessThan(210_000);
    expect(low.total).toBeLessThan(75_000);
    expect(low.total).toBeLessThan(high.total * 0.4);
    expect(low.inner).toBeLessThan(high.inner);
    expect(low.outer).toBeLessThan(high.outer * 0.3);
  });
});
