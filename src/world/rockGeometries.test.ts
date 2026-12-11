import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import {
  createFlatSlabGeometry,
  createPebbleGeometry,
  createPebbleVariantGeometries,
  createRiverSteppingStoneRockGeometry,
  createRockClusterGeometry,
  createRockGeometry,
  createRockMaterial,
  createRockVariantGeometries,
  resolveRockArchetype,
  rockColliderRadius,
  rockGroundOffsetY,
  rockKindForArea,
  ROCK_HORIZONTAL_FACTOR,
  ROCK_KIND_BY_AREA,
  ROCK_MAX_Y_FACTOR,
  ROCK_MIN_Y_FACTOR,
  type RockKind,
} from './rockGeometries';
import { FIRST_MEADOW_ROCK_CLUSTERS } from './props/firstMeadowPropLayout';
import { generateSurfaceBuffers } from './proceduralTextures';

function bounds(geo: THREE.BufferGeometry) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  let minY = Infinity;
  let maxY = -Infinity;
  let maxRadial = 0;
  let maxX = 0;
  let maxZ = 0;
  for (let i = 0; i < pos.count; i++) {
    minY = Math.min(minY, pos.getY(i));
    maxY = Math.max(maxY, pos.getY(i));
    maxRadial = Math.max(maxRadial, Math.hypot(pos.getX(i), pos.getZ(i)));
    maxX = Math.max(maxX, Math.abs(pos.getX(i)));
    maxZ = Math.max(maxZ, Math.abs(pos.getZ(i)));
  }
  return { minY, maxY, maxRadial, maxX, maxZ };
}

function positions(geo: THREE.BufferGeometry): number[] {
  return Array.from(geo.attributes.position.array);
}

describe('rock geometry contract', () => {
  it('keeps the placement/collider bounds for every kind and seed', () => {
    const kinds: RockKind[] = [
      'granite',
      'sandstone',
      'slate',
      'limestone',
      'river',
      'basalt',
    ];
    for (const kind of kinds) {
      for (const seed of [1, 5.2, 14, 41, 513]) {
        const geo = createRockGeometry(seed, 0.5, 2, { kind });
        const b = bounds(geo);
        expect(b.maxY, `${kind}/${seed}`).toBeCloseTo(
          ROCK_MAX_Y_FACTOR * 0.5,
          3,
        );
        expect(b.minY).toBeGreaterThanOrEqual(ROCK_MIN_Y_FACTOR * 0.5 - 1e-4);
        expect(b.maxRadial).toBeCloseTo(ROCK_HORIZONTAL_FACTOR * 0.5, 3);
        expect(geo.attributes.color).toBeDefined();
        expect(geo.attributes.uv).toBeDefined();
        geo.dispose();
      }
    }
  });

  it('is deterministic per seed and different across seeds', () => {
    const a = createRockGeometry(7, 0.44, 2);
    const b = createRockGeometry(7, 0.44, 2);
    const c = createRockGeometry(8, 0.44, 2);
    expect(positions(a)).toEqual(positions(b));
    expect(positions(a)).not.toEqual(positions(c));
    [a, b, c].forEach((g) => g.dispose());
  });

  it('produces genuinely different silhouettes, not one scaled model', () => {
    // Archetypen unterscheiden sich in Breiten-/Tiefenverhältnis.
    const ratios = (
      ['blocky', 'slab', 'dome', 'shard', 'tooth', 'rounded'] as const
    ).map((archetype) => {
      const geo = createRockGeometry(3, 0.5, 2, { archetype });
      const b = bounds(geo);
      geo.dispose();
      return b.maxX / Math.max(0.001, b.maxZ);
    });
    const spread = Math.max(...ratios) - Math.min(...ratios);
    expect(spread).toBeGreaterThan(0.35);
    // Seeds wählen unterschiedliche Archetypen.
    const chosen = new Set(
      Array.from({ length: 24 }, (_, i) => resolveRockArchetype(i + 1)),
    );
    expect(chosen.size).toBeGreaterThanOrEqual(3);
  });

  it('variant bank geometries are pairwise different', () => {
    const variants = createRockVariantGeometries(5, 10, 0.4, 2, {
      kind: 'slate',
    });
    const signatures = variants.map((g) =>
      positions(g)
        .slice(0, 60)
        .map((v) => v.toFixed(3))
        .join(','),
    );
    expect(new Set(signatures).size).toBe(5);
    variants.forEach((g) => g.dispose());
    const pebbles = createPebbleVariantGeometries(4, 3, 0.16, 2);
    const pebbleSignatures = pebbles.map((g) =>
      positions(g)
        .slice(0, 60)
        .map((v) => v.toFixed(3))
        .join(','),
    );
    expect(new Set(pebbleSignatures).size).toBe(4);
    pebbles.forEach((g) => g.dispose());
  });

  it('has crease normals: sharp fracture edges, unit length', () => {
    const geo = createRockGeometry(14, 0.6, 3, { kind: 'slate' });
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const normal = geo.attributes.normal as THREE.BufferAttribute;
    const byPosition = new Map<string, Array<[number, number, number]>>();
    for (let i = 0; i < pos.count; i++) {
      const n: [number, number, number] = [
        normal.getX(i),
        normal.getY(i),
        normal.getZ(i),
      ];
      expect(Math.hypot(...n)).toBeCloseTo(1, 4);
      const key = [pos.getX(i), pos.getY(i), pos.getZ(i)]
        .map((v) => v.toFixed(5))
        .join(',');
      const list = byPosition.get(key) ?? [];
      list.push(n);
      byPosition.set(key, list);
    }
    let creases = 0;
    for (const list of byPosition.values()) {
      for (let i = 1; i < list.length; i++) {
        const dot =
          list[0][0] * list[i][0] +
          list[0][1] * list[i][1] +
          list[0][2] * list[i][2];
        if (dot < 0.92) creases++;
      }
    }
    expect(creases).toBeGreaterThan(0);
    geo.dispose();
  });

  it('bakes moss, lichen, soil foot and dark cracks into vertex colours', () => {
    const geo = createRockGeometry(5.2, 0.46, 3, { kind: 'limestone' });
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const color = geo.attributes.color as THREE.BufferAttribute;
    let mossy = 0;
    let dark = 0;
    let soilFoot = 0;
    for (let i = 0; i < pos.count; i++) {
      if (color.getY(i) > color.getX(i) + 0.05) mossy++;
      if (color.getX(i) < 0.38 && pos.getY(i) > 0) dark++;
      if (pos.getY(i) < -0.15 && color.getX(i) > color.getZ(i) + 0.03) {
        soilFoot++;
      }
    }
    expect(mossy).toBeGreaterThan(10);
    expect(dark).toBeGreaterThan(0);
    expect(soilFoot).toBeGreaterThan(0);
    geo.dispose();
  });

  it('pebbles stay flat-rounded with their own bounds', () => {
    for (const seed of [2, 9, 59]) {
      const geo = createPebbleGeometry(seed, 0.2, 2);
      const b = bounds(geo);
      expect(b.maxY).toBeCloseTo(0.12, 3);
      expect(b.minY).toBeGreaterThanOrEqual(-0.11 - 1e-4);
      expect(b.maxRadial).toBeCloseTo(0.236, 3);
      geo.dispose();
    }
  });

  it('detail levels change vertex counts (LOD)', () => {
    const hi = createRockGeometry(3, 0.5, 3);
    const lo = createRockGeometry(3, 0.5, 1);
    expect(hi.attributes.position.count).toBeGreaterThan(
      lo.attributes.position.count * 3.9,
    );
    hi.dispose();
    lo.dispose();
  });

  it('cluster merges main rock, satellites and gravel skirt', () => {
    const cluster = createRockClusterGeometry(5.2, 0.46, 2);
    const single = createRockGeometry(5.2, 0.46, 2);
    expect(cluster.attributes.position.count).toBeGreaterThan(
      single.attributes.position.count,
    );
    const b = bounds(cluster);
    // Satelliten/Kies ragen über den Hauptfels hinaus, aber begrenzt.
    expect(b.maxRadial).toBeGreaterThan(ROCK_HORIZONTAL_FACTOR * 0.46);
    expect(b.maxRadial).toBeLessThan(0.46 * 2.1);
    expect(b.maxY).toBeCloseTo(ROCK_MAX_Y_FACTOR * 0.46, 2);
    expect(cluster.attributes.color).toBeDefined();
    cluster.dispose();
    single.dispose();
  });
});

describe('stepping stones and slabs', () => {
  it('river stepping stone crown stays at y≈0, foot anchored at -1', () => {
    for (const seed of [5, 11, 23]) {
      const geo = createRiverSteppingStoneRockGeometry(seed, 3);
      const b = bounds(geo);
      expect(b.maxY).toBeLessThanOrEqual(0.012);
      expect(b.maxY).toBeGreaterThan(-0.02);
      expect(b.minY).toBeCloseTo(-1, 2);
      expect(b.maxRadial).toBeLessThanOrEqual(1.16);
      expect(geo.attributes.color).toBeDefined();
      geo.dispose();
    }
  });

  it('flat slab keeps footprint/thickness and differs per seed', () => {
    const a = createFlatSlabGeometry(4, 0.43, 0.32, 0.09);
    const b = createFlatSlabGeometry(9, 0.43, 0.32, 0.09);
    const ba = bounds(a);
    expect(ba.maxX).toBeLessThan(0.43 * 1.16);
    expect(ba.maxZ).toBeLessThan(0.32 * 1.16);
    expect(ba.maxY).toBeLessThanOrEqual(0.055);
    expect(ba.minY).toBeCloseTo(-0.045, 3);
    expect(positions(a)).not.toEqual(positions(b));
    expect(a.attributes.color).toBeDefined();
    a.dispose();
    b.dispose();
  });
});

describe('rock placement helpers', () => {
  it('maps every area to a rock kind', () => {
    const areas = [
      'first-meadow',
      'memory-forest',
      'evening-field',
      'treehouse',
      'star-garden',
      'greenhouse',
      'secret-grove',
      'sunlit-glade',
      'whispering-brook',
    ];
    for (const area of areas) {
      expect(ROCK_KIND_BY_AREA[area], area).toBeDefined();
      expect(rockKindForArea(area)).toBe(ROCK_KIND_BY_AREA[area]);
    }
    expect(rockKindForArea(undefined)).toBe('granite');
    // Nicht alle Welten teilen dieselbe Gesteinsart.
    expect(new Set(Object.values(ROCK_KIND_BY_AREA)).size).toBeGreaterThanOrEqual(4);
  });

  it('embed offset keeps the foot below ground, crown above', () => {
    const offset = rockGroundOffsetY(0.5, 1, 0.55);
    expect(offset).toBeGreaterThan(0);
    // Unterkante liegt unter dem Gelände (eingebettet, nicht schwebend).
    expect(offset + ROCK_MIN_Y_FACTOR * 0.5).toBeLessThan(0);
    expect(offset + ROCK_MAX_Y_FACTOR * 0.5).toBeGreaterThan(0.3);
  });

  it('collider radius covers the visible rock footprint', () => {
    const geo = createRockGeometry(14, 0.62, 2);
    const b = bounds(geo);
    expect(rockColliderRadius(0.62)).toBeGreaterThan(b.maxRadial * 0.9);
    expect(rockColliderRadius(0.62)).toBeLessThanOrEqual(b.maxRadial);
    geo.dispose();
  });

  it('first-meadow cluster colliders cover main + satellite rocks', () => {
    // Sichtbare Ausdehnung: Satellit bei 0.42 + 0.65·(0.46·1.14) ≈ 0.76
    // (× Cluster-Skala); Collider muss das annähernd abdecken.
    for (const cluster of FIRST_MEADOW_ROCK_CLUSTERS) {
      expect(cluster.colliderRadius, cluster.id).toBeGreaterThanOrEqual(
        0.72 * cluster.scale,
      );
    }
  });

  it('rock kinds have distinct procedural textures', () => {
    const granite = generateSurfaceBuffers('granite');
    const slate = generateSurfaceBuffers('slate');
    const sandstone = generateSurfaceBuffers('sandstone');
    const mean = (buf: Float32Array) =>
      buf.reduce((sum, v) => sum + v, 0) / buf.length;
    // Schiefer kühler (b>r), Sandstein wärmer (r>b), Granit dazwischen.
    expect(mean(slate.b)).toBeGreaterThan(mean(slate.r));
    expect(mean(sandstone.r)).toBeGreaterThan(mean(sandstone.b));
    expect(Array.from(granite.r.slice(0, 64))).not.toEqual(
      Array.from(slate.r.slice(0, 64)),
    );
    for (const buf of [granite, slate, sandstone]) {
      expect(Math.min(...buf.height.slice(0, 4096))).toBeGreaterThanOrEqual(0);
      expect(Math.max(...buf.height.slice(0, 4096))).toBeLessThanOrEqual(1);
    }
  }, 60_000);

  it('rock material uses vertex colours', () => {
    const material = createRockMaterial('sandstone');
    expect(material.vertexColors).toBe(true);
    expect(material.roughness).toBeGreaterThan(0.8);
    material.dispose();
    const wet = createRockMaterial('river', { wet: true });
    expect(wet.roughness).toBeLessThan(material.roughness);
    wet.dispose();
  });
});
