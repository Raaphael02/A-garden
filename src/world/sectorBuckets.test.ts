import { describe, expect, it } from 'vitest';
import { sectorIndexFor, splitBySector } from './sectorBuckets';

describe('sectorBuckets', () => {
  it('ordnet Quadranten über die Vorzeichen von x/z zu', () => {
    expect(sectorIndexFor(-1, -1)).toBe(0);
    expect(sectorIndexFor(1, -1)).toBe(1);
    expect(sectorIndexFor(-1, 1)).toBe(2);
    expect(sectorIndexFor(1, 1)).toBe(3);
    expect(sectorIndexFor(0, 0)).toBe(3);
  });

  it('teilt einen Ring gleichmäßig und verlustfrei', () => {
    const ring = Array.from({ length: 84 }, (_, i) => {
      const angle = (i / 84) * Math.PI * 2;
      return { x: Math.cos(angle) * 50, z: Math.sin(angle) * 50, i };
    });
    const sectors = splitBySector(ring);
    expect(sectors).toHaveLength(4);
    const total = sectors.reduce((sum, sector) => sum + sector.length, 0);
    expect(total).toBe(84);
    for (const sector of sectors) {
      expect(sector.length).toBeGreaterThanOrEqual(20);
      expect(sector.length).toBeLessThanOrEqual(22);
      // Alle Instanzen eines Sektors teilen die Vorzeichen — die
      // Bounding-Sphere kann den Ursprung nicht mehr umschließen.
      const signs = new Set(
        sector.map((p) => `${p.x >= 0},${p.z >= 0}`),
      );
      expect(signs.size).toBe(1);
    }
  });

  it('erhält die Reihenfolge innerhalb eines Quadranten', () => {
    const items = [
      { x: 1, z: 1, id: 'a' },
      { x: -1, z: 1, id: 'b' },
      { x: 2, z: 2, id: 'c' },
    ];
    const sectors = splitBySector(items);
    expect(sectors[3].map((item) => item.id)).toEqual(['a', 'c']);
    expect(sectors[2].map((item) => item.id)).toEqual(['b']);
    expect(sectors[0]).toEqual([]);
  });
});
