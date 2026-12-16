import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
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
  normalizeRockInstanceTint,
  rockArchetypeBounds,
  rockColliderRadius,
  rockGroundOffsetY,
  rockInstanceVariation,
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
        // Bounds sind Obergrenzen (Archetyp-Proportionen bleiben
        // erhalten), keine exakten Zielwerte mehr.
        expect(b.maxY, `${kind}/${seed}`).toBeLessThanOrEqual(
          ROCK_MAX_Y_FACTOR * 0.5 + 1e-4,
        );
        expect(b.maxY).toBeGreaterThan(0.3 * 0.5);
        expect(b.minY).toBeGreaterThanOrEqual(ROCK_MIN_Y_FACTOR * 0.5 - 1e-4);
        expect(b.maxRadial).toBeLessThanOrEqual(
          ROCK_HORIZONTAL_FACTOR * 0.5 + 1e-4,
        );
        expect(b.maxRadial).toBeGreaterThan(0.7 * 0.5);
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
      expect(b.maxY).toBeLessThanOrEqual(0.12 + 1e-4);
      expect(b.maxY).toBeGreaterThan(0.05);
      expect(b.minY).toBeGreaterThanOrEqual(-0.11 - 1e-4);
      expect(b.maxRadial).toBeLessThanOrEqual(0.236 + 1e-4);
      expect(b.maxRadial).toBeGreaterThan(0.16);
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
    expect(b.maxRadial).toBeLessThan(0.46 * 2.2);
    expect(b.maxY).toBeLessThanOrEqual(ROCK_MAX_Y_FACTOR * 0.46 + 1e-4);
    expect(b.maxY).toBeGreaterThan(0.3 * 0.46);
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
    // Collider rechnet mit der Vertragsobergrenze: deckt jeden
    // Archetyp ab, bleibt aber nahe an der sichtbaren Ausdehnung.
    expect(rockColliderRadius(0.62)).toBeGreaterThanOrEqual(b.maxRadial * 0.9);
    expect(rockColliderRadius(0.62)).toBeLessThanOrEqual(
      ROCK_HORIZONTAL_FACTOR * 0.62,
    );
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

describe('archetype proportions + instance variation (Paket A)', () => {
  it('slab stays flat/wide, tooth tall/narrow (no equalized bounds)', () => {
    const slab = bounds(
      createRockGeometry(3, 0.5, 2, { archetype: 'slab' }),
    );
    const tooth = bounds(
      createRockGeometry(3, 0.5, 2, { archetype: 'tooth' }),
    );
    expect(slab.maxY).toBeLessThan(tooth.maxY * 0.8);
    expect(slab.maxRadial).toBeGreaterThan(tooth.maxRadial);
    // Bounds-Funktion selbst bleibt im Vertrag.
    for (const archetype of [
      'blocky', 'slab', 'dome', 'shard', 'tooth', 'rounded', 'split', 'wedge',
    ] as const) {
      for (const seed of [1, 7.3, 42]) {
        const b = rockArchetypeBounds(archetype, seed);
        expect(b.maxYFactor).toBeLessThanOrEqual(0.78);
        expect(b.minYFactor).toBeGreaterThanOrEqual(-0.62);
        expect(b.horizontalFactor).toBeLessThanOrEqual(1.14);
        const p = rockArchetypeBounds(archetype, seed, true);
        expect(p.maxYFactor).toBeLessThanOrEqual(0.6);
        expect(p.minYFactor).toBeGreaterThanOrEqual(-0.55);
        expect(p.horizontalFactor).toBeLessThanOrEqual(1.18);
      }
    }
  });

  it('split and wedge produce finite geometry with unit normals', () => {
    for (const archetype of ['split', 'wedge'] as const) {
      const geo = createRockGeometry(9.4, 0.5, 3, {
        archetype,
        kind: 'granite',
      });
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const normal = geo.attributes.normal as THREE.BufferAttribute;
      const color = geo.attributes.color as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        expect(Number.isFinite(pos.getX(i))).toBe(true);
        expect(Number.isFinite(pos.getY(i))).toBe(true);
        expect(Number.isFinite(pos.getZ(i))).toBe(true);
        expect(
          Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i)),
        ).toBeCloseTo(1, 3);
        for (const c of [color.getX(i), color.getY(i), color.getZ(i)]) {
          expect(c).toBeGreaterThanOrEqual(0);
          expect(c).toBeLessThanOrEqual(1.25);
        }
      }
      const b = bounds(geo);
      expect(b.maxY).toBeLessThanOrEqual(0.78 * 0.5 + 1e-4);
      expect(b.minY).toBeGreaterThanOrEqual(-0.62 * 0.5 - 1e-4);
      geo.dispose();
    }
  });

  it('cluster gravel skirt sits above ground, not buried below it', () => {
    // Regression: Kiessaum lag bei -0.52·radius (Krone ca.
    // -0.4·radius) komplett unter dem Gelände.
    for (const seed of [5.2, 12, 31]) {
      const cluster = createRockClusterGeometry(seed, 0.46, 2);
      const pos = cluster.attributes.position as THREE.BufferAttribute;
      let gravelAboveGround = 0;
      for (let i = 0; i < pos.count; i++) {
        const radial = Math.hypot(pos.getX(i), pos.getZ(i));
        // Außerhalb des Hauptfels-Fußabdrucks, aber über Bodenhöhe:
        // Satelliten/Kies-Kronen müssen sichtbar sein.
        if (radial > 0.46 * 1.05 && pos.getY(i) > 0.01) {
          gravelAboveGround++;
        }
      }
      expect(gravelAboveGround, `seed ${seed}`).toBeGreaterThan(10);
      cluster.dispose();
    }
  });

  it('instance variation is deterministic, bounded and position-based', () => {
    const a = rockInstanceVariation(3.2, -7.1, 12);
    const b = rockInstanceVariation(3.2, -7.1, 12);
    const c = rockInstanceVariation(3.9, -7.1, 12);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    let mirrors = 0;
    for (let i = 0; i < 60; i++) {
      const v = rockInstanceVariation(i * 1.37 - 20, i * 0.91 - 10, 5);
      if (v.mirrorX) mirrors++;
      for (const j of v.scaleJitter) {
        expect(j).toBeGreaterThanOrEqual(0.9);
        expect(j).toBeLessThanOrEqual(1.1);
      }
      expect(Math.abs(v.tiltX)).toBeLessThanOrEqual(0.045);
      expect(Math.abs(v.tiltZ)).toBeLessThanOrEqual(0.045);
      // Einsinkung: positiv (gegen Schweben), aber klein gegen
      // die sichtbare Höhe.
      expect(v.sinkFactor).toBeGreaterThan(0);
      expect(v.sinkFactor).toBeLessThan(0.08);
    }
    expect(mirrors).toBeGreaterThan(10);
    expect(mirrors).toBeLessThan(50);
  });

  it('instance tint lift preserves hue order and keeps white white', () => {
    const white = normalizeRockInstanceTint(new THREE.Color('#ffffff'));
    expect(white.r).toBeCloseTo(1, 5);
    const dark = normalizeRockInstanceTint(new THREE.Color('#757973'));
    const light = normalizeRockInstanceTint(new THREE.Color('#c4bba6'));
    // Heller als die rohe lineare Palettenfarbe (kein Dreifach-
    // Abdunkeln mehr), aber Reihenfolge dunkel<hell bleibt.
    expect(dark.r).toBeGreaterThan(new THREE.Color('#757973').r);
    expect(dark.r).toBeLessThan(light.r);
    expect(light.r).toBeLessThanOrEqual(1.06);
    // Warme Palette bleibt warm (r > b).
    expect(light.r).toBeGreaterThan(light.b);
  });
});
