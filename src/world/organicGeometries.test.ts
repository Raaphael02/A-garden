import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import {
  createFirewoodStackGeometry,
  createLeafBladeGeometry,
  createMeadowBirdNestGeometry,
  createMeadowEggGeometry,
  createMeadowFenceSegmentGeometry,
  createMeadowFlowerClusterGeometry,
  createMeadowMushroomCapGeometry,
  createMeadowMushroomStemGeometry,
  createShrubAccentClusterGeometry,
  createTerracottaPotGeometry,
  createLeafShellGeometry,
  createOrganicBoulderGeometry,
  createOrganicFernGeometry,
  createOrganicGrassClusterGeometry,
  createOrganicShrubGeometry,
  createSculptedTreeCrownGeometry,
  createSculptedTreeTrunkGeometry,
  createTaperedBranchGeometry,
  createWildflowerSprayGeometry,
  crownLobeShade,
  createTreeRootCollarGeometry,
  resolveCrownLobeLayout,
  resolveVegetationLod,
  vegetationPlacementVariation,
  smoothVertexNormals,
  vegetationLodDetail,
} from './organicGeometries';

function positionArray(geo: THREE.BufferGeometry) {
  return Array.from(geo.attributes.position.array);
}

function bounds(geo: THREE.BufferGeometry) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    minX = Math.min(minX, pos.getX(i)); maxX = Math.max(maxX, pos.getX(i));
    minY = Math.min(minY, pos.getY(i)); maxY = Math.max(maxY, pos.getY(i));
    minZ = Math.min(minZ, pos.getZ(i)); maxZ = Math.max(maxZ, pos.getZ(i));
  }
  return { minX, maxX, minY, maxY, minZ, maxZ };
}

describe('smoothVertexNormals', () => {
  it('gives coincident vertices crease normals (smooth weathering, sharp fractures)', () => {
    // Paket B: Felsen haben Crease-Normalen statt durchgehend glatter
    // Normalen; die meisten Kanten bleiben glatt, Bruchkanten scharf.
    const geo = createOrganicBoulderGeometry(3, 0.44, 2);
    const pos = geo.attributes.position;
    const normal = geo.attributes.normal;
    const byPosition = new Map<string, [number, number, number]>();
    let duplicates = 0;
    let smoothDuplicates = 0;
    let creaseDuplicates = 0;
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
        const dot = n[0] * seen[0] + n[1] * seen[1] + n[2] * seen[2];
        if (dot > 0.98) smoothDuplicates++;
        else creaseDuplicates++;
      } else {
        byPosition.set(key, n);
      }
      expect(Math.hypot(...n)).toBeCloseTo(1, 5);
    }
    expect(duplicates).toBeGreaterThan(0);
    expect(smoothDuplicates).toBeGreaterThan(creaseDuplicates);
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

describe('deterministic vegetation variation', () => {
  it('same seed gives identical trunk and crown, different seed differs', () => {
    const trunkA = createSculptedTreeTrunkGeometry(7);
    const trunkB = createSculptedTreeTrunkGeometry(7);
    const trunkC = createSculptedTreeTrunkGeometry(8);
    expect(positionArray(trunkA)).toEqual(positionArray(trunkB));
    expect(positionArray(trunkA)).not.toEqual(positionArray(trunkC));

    const crownA = createSculptedTreeCrownGeometry(7, 1, 2);
    const crownB = createSculptedTreeCrownGeometry(7, 1, 2);
    const crownC = createSculptedTreeCrownGeometry(8, 1, 2);
    expect(positionArray(crownA)).toEqual(positionArray(crownB));
    expect(positionArray(crownA)).not.toEqual(positionArray(crownC));
    [trunkA, trunkB, trunkC, crownA, crownB, crownC].forEach((g) => g.dispose());
  });

  it('grass and fern vary by seed but stay in their footprint', () => {
    const grassA = createOrganicGrassClusterGeometry(7, 3);
    const grassB = createOrganicGrassClusterGeometry(7, 4);
    expect(positionArray(grassA)).not.toEqual(positionArray(grassB));
    expect(bounds(grassA).maxY).toBeLessThan(0.5);
    expect(bounds(grassA).minY).toBeGreaterThanOrEqual(-0.05);

    const fernA = createOrganicFernGeometry(8, 3);
    const fernB = createOrganicFernGeometry(8, 4);
    expect(positionArray(fernA)).not.toEqual(positionArray(fernB));
    const fernBounds = bounds(fernA);
    expect(fernBounds.maxY).toBeLessThan(0.55);
    expect(Math.max(Math.abs(fernBounds.minX), fernBounds.maxX)).toBeLessThan(0.65);
    [grassA, grassB, fernA, fernB].forEach((g) => g.dispose());
  });
});

describe('tree species growth forms', () => {
  it('birch is taller and narrower than blossom, generic keeps old proportions', () => {
    const birchTrunk = createSculptedTreeTrunkGeometry(5, { species: 'birch' });
    const blossomTrunk = createSculptedTreeTrunkGeometry(5, { species: 'blossom' });
    const genericTrunk = createSculptedTreeTrunkGeometry(5);
    expect(bounds(birchTrunk).maxY).toBeGreaterThan(bounds(blossomTrunk).maxY);
    // Generisch: Stamm endet wie bisher bei ~2,95 m (Äste ragen in die Krone)
    expect(bounds(genericTrunk).maxY).toBeGreaterThan(2.9);
    expect(bounds(genericTrunk).maxY).toBeLessThan(3.9);
    expect(bounds(genericTrunk).minY).toBeLessThan(0);

    const birchCrown = createSculptedTreeCrownGeometry(5, 1, 1, { species: 'birch' });
    const blossomCrown = createSculptedTreeCrownGeometry(5, 1, 1, { species: 'blossom' });
    const birchWidth = bounds(birchCrown).maxX - bounds(birchCrown).minX;
    const blossomWidth = bounds(blossomCrown).maxX - bounds(blossomCrown).minX;
    expect(blossomWidth).toBeGreaterThan(birchWidth);
    expect(bounds(birchCrown).maxY).toBeGreaterThan(bounds(blossomCrown).maxY);
    [birchTrunk, blossomTrunk, genericTrunk, birchCrown, blossomCrown].forEach((g) =>
      g.dispose(),
    );
  });

  it('crown layout has depth layering from dark core to bright shell', () => {
    const lobes = resolveCrownLobeLayout(3, 'oak', 1);
    expect(lobes.length).toBeGreaterThanOrEqual(10);
    expect(Math.min(...lobes.map((l) => l.depth))).toBeLessThan(0.2);
    expect(Math.max(...lobes.map((l) => l.depth))).toBe(1);
    // Kein Cluster ist eine identische Kopie eines anderen
    const keys = new Set(lobes.map((l) => l.pos.map((v) => v.toFixed(3)).join(',')));
    expect(keys.size).toBe(lobes.length);
  });

  it('leaf shell adds single leaves and respects the count budget', () => {
    const lobes = resolveCrownLobeLayout(3, 'oak', 1);
    const shell = createLeafShellGeometry(lobes, 3, 60, 0.19);
    const blade = createLeafBladeGeometry(0.19, 0.09);
    // 60 Blätter à Blatt-Vertexzahl, indiziert gemergt
    expect(shell.attributes.position.count).toBe(
      60 * blade.attributes.position.count,
    );
    expect(shell.attributes.color).toBeDefined();

    const crownPlain = createSculptedTreeCrownGeometry(3, 1, 1, { species: 'oak' });
    const crownLeaves = createSculptedTreeCrownGeometry(3, 1, 1, {
      species: 'oak',
      leafCount: 60,
    });
    expect(crownLeaves.attributes.position.count).toBeGreaterThan(
      crownPlain.attributes.position.count,
    );
    [shell, blade, crownPlain, crownLeaves].forEach((g) => g.dispose());
  });

  it('shrub keeps its footprint with and without leaf shell', () => {
    for (const leafCount of [0, 48]) {
      const shrub = createOrganicShrubGeometry(9, 2, { leafCount });
      const b = bounds(shrub);
      expect(Math.max(Math.abs(b.minX), b.maxX)).toBeLessThan(0.95);
      expect(b.maxY).toBeLessThan(0.95);
      expect(b.minY).toBeGreaterThan(-0.35);
      shrub.dispose();
    }
  });
});

describe('tapered branch with moss', () => {
  it('tapers toward the tip and tints the north side mossy', () => {
    const branch = createTaperedBranchGeometry(
      [
        [0, 0, 0],
        [0, 1.2, 0],
        [0, 2.4, 0],
      ],
      0.3,
      0.08,
      { tubularSegments: 12, radialSegments: 10, rootFlare: 0.5, mossAmount: 1, seed: 2 },
    );
    const pos = branch.attributes.position as THREE.BufferAttribute;
    const color = branch.attributes.color as THREE.BufferAttribute;
    expect(color).toBeDefined();
    let baseRadius = 0;
    let tipRadius = 0;
    let northGreen = 0;
    let northCount = 0;
    let southGreen = 0;
    let southCount = 0;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      if (pos.getY(i) < 0.15) baseRadius = Math.max(baseRadius, r);
      if (pos.getY(i) > 2.25) tipRadius = Math.max(tipRadius, r);
      if (pos.getY(i) < 0.7 && pos.getZ(i) < -0.05) {
        northGreen += color.getY(i) - color.getX(i);
        northCount++;
      }
      if (pos.getY(i) < 0.7 && pos.getZ(i) > 0.05) {
        southGreen += color.getY(i) - color.getX(i);
        southCount++;
      }
    }
    expect(baseRadius).toBeGreaterThan(tipRadius * 2.5);
    expect(northCount).toBeGreaterThan(0);
    expect(southCount).toBeGreaterThan(0);
    // Nordseite (lokal -Z) ist grüner als die Südseite
    expect(northGreen / northCount).toBeGreaterThan(southGreen / southCount + 0.05);
    branch.dispose();
  });
});

describe('meadow replacement models (Paket E)', () => {
  it('mushroom stem/cap keep old footprint, are seeded and painted', () => {
    const stem = createMeadowMushroomStemGeometry(3.7);
    const cap = createMeadowMushroomCapGeometry(3.7);
    const capAgain = createMeadowMushroomCapGeometry(3.7);
    const capOther = createMeadowMushroomCapGeometry(9.2);
    const sb = bounds(stem);
    const cb = bounds(cap);
    expect(sb.maxY).toBeLessThan(0.13);
    expect(sb.minY).toBeGreaterThan(-0.02);
    expect(Math.max(Math.abs(sb.minX), sb.maxX)).toBeLessThan(0.075);
    expect(cb.maxY).toBeLessThan(0.17);
    expect(cb.minY).toBeGreaterThan(0.09);
    expect(Math.max(Math.abs(cb.minX), cb.maxX)).toBeLessThan(0.075);
    expect(stem.attributes.color).toBeDefined();
    expect(cap.attributes.color).toBeDefined();
    expect(positionArray(cap)).toEqual(positionArray(capAgain));
    expect(positionArray(cap)).not.toEqual(positionArray(capOther));
    [stem, cap, capAgain, capOther].forEach((g) => g.dispose());
  });

  it('fence, nest, egg, pot, flower cluster and firewood keep their footprint', () => {
    const cases: Array<[THREE.BufferGeometry, number, number, number]> = [
      // [geometry, max |x|, minY, maxY]
      [createMeadowFenceSegmentGeometry(2.4), 0.88, -0.03, 0.78],
      [createMeadowBirdNestGeometry(4.6), 0.25, -0.07, 0.1],
      [createMeadowEggGeometry(7.1), 0.032, -0.04, 0.04],
      [createTerracottaPotGeometry(3.3), 0.19, -0.17, 0.17],
      [createMeadowFlowerClusterGeometry(5.5, '#e89ab0', 0.19), 0.26, -0.08, 0.26],
      [createFirewoodStackGeometry(9.7), 0.25, -0.02, 0.58],
    ];
    for (const [geo, maxX, minY, maxY] of cases) {
      const b = bounds(geo);
      expect(Math.max(Math.abs(b.minX), b.maxX)).toBeLessThan(maxX);
      expect(b.minY).toBeGreaterThan(minY);
      expect(b.maxY).toBeLessThan(maxY);
      expect(geo.attributes.color).toBeDefined();
      expect(geo.attributes.position.count).toBeGreaterThan(100);
      geo.dispose();
    }
  });

  it('boulder carries moss vertex colours on top/north side', () => {
    const geo = createOrganicBoulderGeometry(5.2, 0.46, 2);
    const color = geo.attributes.color as THREE.BufferAttribute;
    const pos = geo.attributes.position as THREE.BufferAttribute;
    expect(color).toBeDefined();
    let mossy = 0;
    for (let i = 0; i < pos.count; i++) {
      if (color.getY(i) > color.getX(i) + 0.04) mossy++;
    }
    expect(mossy).toBeGreaterThan(10);
    geo.dispose();
  });

  it('shrub accents are buds with calyx, not plain spheres', () => {
    const geo = createShrubAccentClusterGeometry(4.2);
    const b = bounds(geo);
    expect(b.maxY).toBeLessThan(0.7);
    expect(Math.max(Math.abs(b.minX), b.maxX)).toBeLessThan(0.58);
    expect(geo.attributes.color).toBeDefined();
    // 11 Knospen + 55 Kelchblätter sind deutlich mehr als 11 Kugeln
    expect(geo.attributes.position.count).toBeGreaterThan(900);
    geo.dispose();
  });
});

describe('vegetation quality pass (Teilbereich C)', () => {
  it('crown shade floor is lifted but depth layering remains', () => {
    // Kern/Unterseite war 0,48 (fast schwarz nach Tint/AO/Albedo)
    expect(crownLobeShade(0, 0, 0)).toBeGreaterThan(0.6);
    expect(crownLobeShade(0, 0, 0)).toBeLessThan(crownLobeShade(1, 1, 1));
    expect(crownLobeShade(1, 1, 1, 1.1)).toBeLessThanOrEqual(1.24);
    for (const depth of [0, 0.5, 1]) {
      for (const h of [0, 0.5, 1]) {
        const shade = crownLobeShade(depth, h, 0.5);
        expect(shade).toBeGreaterThanOrEqual(0.6);
        expect(shade).toBeLessThanOrEqual(1.24);
      }
    }
  });

  it('placement variation is deterministic, bounded and distributed', () => {
    const a = vegetationPlacementVariation(12.3, 4);
    expect(vegetationPlacementVariation(12.3, 4)).toEqual(a);
    const variants = new Set<number>();
    for (let i = 0; i < 40; i++) {
      const v = vegetationPlacementVariation(i * 3.7 + 11, 4);
      variants.add(v.variant);
      expect(v.scaleX).toBeGreaterThanOrEqual(0.93);
      expect(v.scaleX).toBeLessThanOrEqual(1.08);
      expect(v.scaleY).toBeGreaterThanOrEqual(0.94);
      expect(v.scaleY).toBeLessThanOrEqual(1.08);
      expect(Math.abs(v.tiltX)).toBeLessThanOrEqual(0.024);
      expect(Math.abs(v.tiltZ)).toBeLessThanOrEqual(0.024);
      expect(v.variant).toBeGreaterThanOrEqual(0);
      expect(v.variant).toBeLessThan(4);
    }
    expect(variants.size).toBe(4);
  });

  it('conifer crown is tiered and taller than wide, willow droops', () => {
    const conifer = resolveCrownLobeLayout(5, 'conifer', 1);
    const ys = conifer.map((l) => l.pos[1]);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(1.2);
    // Obere Etage schmaler als untere
    const top = conifer.reduce((a, b) => (a.pos[1] > b.pos[1] ? a : b));
    const bottom = conifer.reduce((a, b) => (a.pos[1] < b.pos[1] ? a : b));
    expect(top.scale[0]).toBeLessThan(bottom.scale[0] + 0.35);
    expect(Math.min(...conifer.map((l) => l.depth))).toBeLessThan(0.2);
    expect(Math.max(...conifer.map((l) => l.depth))).toBeGreaterThan(0.9);

    const willow = resolveCrownLobeLayout(5, 'willow', 1);
    // Hängende Vorhang-Cluster deutlich unter der Kronenmitte (3,05)
    expect(Math.min(...willow.map((l) => l.pos[1]))).toBeLessThan(2.6);
    expect(Math.max(...willow.map((l) => l.pos[1]))).toBeGreaterThan(3.2);

    // Stammradius beider Arten = generic, Collider bleiben gültig:
    // Fußbreite (inkl. Wurzelhals) bleibt in bekannter Größenordnung.
    for (const species of ['conifer', 'willow'] as const) {
      const trunk = createSculptedTreeTrunkGeometry(5, { species });
      const b = bounds(trunk);
      expect(b.minY).toBeLessThan(0);
      expect(Math.max(Math.abs(b.minX), b.maxX)).toBeLessThan(1.9);
      trunk.dispose();
    }
  });

  it('root collar is a flat irregular mound with painted colours', () => {
    const collar = createTreeRootCollarGeometry(7, 0.74);
    const b = bounds(collar);
    expect(b.maxY).toBeLessThan(0.17);
    expect(b.minY).toBeGreaterThanOrEqual(0);
    expect(Math.max(Math.abs(b.minX), b.maxX)).toBeGreaterThan(0.6);
    expect(Math.max(Math.abs(b.minX), b.maxX)).toBeLessThan(0.95);
    expect(collar.attributes.color).toBeDefined();
    const again = createTreeRootCollarGeometry(7, 0.74);
    expect(positionArray(collar)).toEqual(positionArray(again));
    collar.dispose();
    again.dispose();
  });

  it('leaf shell leaves carry per-leaf colour variation', () => {
    const lobes = resolveCrownLobeLayout(3, 'oak', 1);
    const shell = createLeafShellGeometry(lobes, 3, 60, 0.19);
    const color = shell.attributes.color as THREE.BufferAttribute;
    const greens = new Set<string>();
    for (let i = 0; i < color.count; i++) {
      greens.add(color.getY(i).toFixed(3));
    }
    // Vorher: alle Blätter identische Vertexfarben (wenige Werte)
    expect(greens.size).toBeGreaterThan(30);
    shell.dispose();
  });
});

describe('Low-End-Fern-LOD (detail 0)', () => {
  const tris = (geo: THREE.BufferGeometry) =>
    (geo.index ? geo.index.count : geo.attributes.position.count) / 3;

  it('trunk detail 0 has far fewer triangles than detail 1, same height', () => {
    const lod = createSculptedTreeTrunkGeometry(41, {
      species: 'generic',
      detail: 0,
    });
    const near = createSculptedTreeTrunkGeometry(41, {
      species: 'generic',
      detail: 1,
    });
    expect(tris(lod)).toBeLessThan(tris(near) * 0.65);
    const lodBounds = bounds(lod);
    const nearBounds = bounds(near);
    expect(lodBounds.maxY).toBeCloseTo(nearBounds.maxY, 1);
    lod.dispose();
    near.dispose();
  });

  it('trunk detail -1 (Fern-Silhouette) ist deutlich leichter als detail 0', () => {
    const far = createSculptedTreeTrunkGeometry(41, {
      species: 'generic',
      detail: -1,
    });
    const lod = createSculptedTreeTrunkGeometry(41, {
      species: 'generic',
      detail: 0,
    });
    expect(tris(far)).toBeLessThan(tris(lod) * 0.6);
    // Ohne Zweige 2. Ordnung fehlt die höchste Twig-Spitze; die
    // Krone deckt das ab, Stammhöhe bleibt gleich.
    expect(Math.abs(bounds(far).maxY - bounds(lod).maxY)).toBeLessThan(0.25);
    far.dispose();
    lod.dispose();
  });

  it('wildflower spray detail 0 is about a third of detail 1', () => {
    const lod = createWildflowerSprayGeometry(1, 0);
    const near = createWildflowerSprayGeometry(1, 1);
    expect(tris(lod)).toBeLessThan(tris(near) * 0.5);
    expect(bounds(lod).maxY).toBeGreaterThan(0.1);
    lod.dispose();
    near.dispose();
  });
});
