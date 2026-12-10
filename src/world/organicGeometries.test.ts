import { describe, expect, it } from 'vitest';
import {
  createOrganicBoulderGeometry,
  createOrganicGrassClusterGeometry,
  createSculptedTreeCrownGeometry,
  resolveVegetationLod,
  smoothVertexNormals,
  vegetationLodDetail,
} from './organicGeometries';

describe('smoothVertexNormals', () => {
  it('gives coincident vertices identical normals (no facets)', () => {
    const geo = createOrganicBoulderGeometry(3, 0.44, 2);
    const pos = geo.attributes.position;
    const normal = geo.attributes.normal;
    const byPosition = new Map<string, [number, number, number]>();
    let duplicates = 0;
    for (let i = 0; i < pos.count; i++) {
      const key = [pos.getX(i), pos.getY(i), pos.getZ(i)]
        .map((v) => v.toFixed(5))
        .join(',');
      const n: [number, number, number] = [
        normal.getX(i),
        normal.getY(i),
        normal.getZ(i),
      ];
      const seen = byPosition.get(key);
      if (seen) {
        duplicates++;
        expect(n[0]).toBeCloseTo(seen[0], 6);
        expect(n[1]).toBeCloseTo(seen[1], 6);
        expect(n[2]).toBeCloseTo(seen[2], 6);
      } else {
        byPosition.set(key, n);
      }
      expect(Math.hypot(...n)).toBeCloseTo(1, 5);
    }
    expect(duplicates).toBeGreaterThan(0);
    geo.dispose();
  });

  it('does not move positions', () => {
    const geo = createOrganicBoulderGeometry(5, 0.5, 1);
    const before = Float32Array.from(geo.attributes.position.array);
    smoothVertexNormals(geo);
    expect(Float32Array.from(geo.attributes.position.array)).toEqual(before);
    geo.dispose();
  });
});

describe('vegetation LOD helpers', () => {
  it('simplifies with distance and earlier on lower tiers', () => {
    expect(resolveVegetationLod(5, 'high')).toBe('near');
    expect(resolveVegetationLod(25, 'high')).toBe('mid');
    expect(resolveVegetationLod(60, 'high')).toBe('far');
    expect(resolveVegetationLod(25, 'low')).toBe('far');
    expect(resolveVegetationLod(Number.NaN)).toBe('far');
    expect(resolveVegetationLod(-1)).toBe('near');
  });

  it('detail decreases monotonically and far drops shadows', () => {
    const near = vegetationLodDetail('near');
    const mid = vegetationLodDetail('mid');
    const far = vegetationLodDetail('far');
    expect(near.icosahedronDetail).toBeGreaterThan(mid.icosahedronDetail);
    expect(mid.icosahedronDetail).toBeGreaterThan(far.icosahedronDetail);
    expect(near.grassBladesPerCluster).toBeGreaterThan(
      far.grassBladesPerCluster,
    );
    expect(far.castShadow).toBe(false);
  });

  it('detail parameters actually change vertex counts', () => {
    const hi = createSculptedTreeCrownGeometry(3, 1, 2);
    const lo = createSculptedTreeCrownGeometry(3, 1, 1);
    expect(hi.attributes.position.count).toBeGreaterThan(
      lo.attributes.position.count,
    );
    const denseGrass = createOrganicGrassClusterGeometry(7);
    const sparseGrass = createOrganicGrassClusterGeometry(3);
    expect(denseGrass.attributes.position.count).toBeGreaterThan(
      sparseGrass.attributes.position.count,
    );
    hi.dispose(); lo.dispose(); denseGrass.dispose(); sparseGrass.dispose();
  });
});
