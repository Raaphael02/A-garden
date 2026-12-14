import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  BARK_TILE_METERS,
  FOLIAGE_TILE_METERS,
  ROCK_TILE_METERS,
  WORLD_VEGETATION_STYLES,
  applyBoxProjectedUvs,
  createBarkMaterial,
  createCanopyMaterial,
  createLeafBladeMaterial,
  createMossMaterial,
  createMushroomCapMaterial,
  createPetalMaterial,
  resolveVegetationStyle,
  sharedCanopyMaterial,
  vegetationInstanceTint,
} from './vegetationMaterials';
import {
  createLeafBladeGeometry,
  createOrganicShrubGeometry,
  createSculptedTreeCrownGeometry,
  createSculptedTreeTrunkGeometry,
  createTaperedBranchGeometry,
} from './organicGeometries';
import {
  ROCK_KIND_BY_AREA,
  createPebbleGeometry,
  createRockGeometry,
  createRockMaterial,
} from './rockGeometries';

function uvRange(geo: THREE.BufferGeometry) {
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    minU = Math.min(minU, uv.getX(i));
    maxU = Math.max(maxU, uv.getX(i));
    minV = Math.min(minV, uv.getY(i));
    maxV = Math.max(maxV, uv.getY(i));
  }
  return { u: maxU - minU, v: maxV - minV };
}

describe('world vegetation styles (Paket B)', () => {
  it('gives every world a distinct material style', () => {
    const styles = Object.values(WORLD_VEGETATION_STYLES);
    expect(styles).toHaveLength(9);
    const signatures = new Set(
      styles.map(
        (s) =>
          `${s.barkTint}|${s.foliageTint}|${s.mossTint}|${s.translucency}|${s.magicGlow}`,
      ),
    );
    expect(signatures.size).toBe(styles.length);
  });

  it('keeps magic glow subtle and translucency in range', () => {
    for (const style of Object.values(WORLD_VEGETATION_STYLES)) {
      expect(style.magicGlow).toBeGreaterThanOrEqual(0);
      expect(style.magicGlow).toBeLessThanOrEqual(0.25);
      expect(style.translucency).toBeGreaterThan(0.2);
      expect(style.translucency).toBeLessThanOrEqual(0.6);
      expect(style.hueVariation).toBeGreaterThan(0);
      expect(style.hueVariation).toBeLessThanOrEqual(1);
    }
    // Sternengarten ist die magischste, Lichtung die hellste Welt.
    expect(WORLD_VEGETATION_STYLES['star-garden'].magicGlow).toBeGreaterThan(
      WORLD_VEGETATION_STYLES['sunlit-glade'].magicGlow,
    );
    expect(WORLD_VEGETATION_STYLES['sunlit-glade'].translucency).toBeGreaterThan(
      WORLD_VEGETATION_STYLES['memory-forest'].translucency,
    );
  });

  it('falls back to the meadow style for unknown areas', () => {
    expect(resolveVegetationStyle('nope')).toBe(
      WORLD_VEGETATION_STYLES['first-meadow'],
    );
    expect(resolveVegetationStyle(undefined)).toBe(
      WORLD_VEGETATION_STYLES['first-meadow'],
    );
  });

  it('assigns a rock kind to every world', () => {
    for (const areaId of Object.keys(WORLD_VEGETATION_STYLES)) {
      expect(ROCK_KIND_BY_AREA[areaId]).toBeDefined();
    }
  });
});

describe('vegetation material factories', () => {
  it('birch bark is smoother and flatter than oak bark', () => {
    const oak = createBarkMaterial({ species: 'oak', areaId: 'first-meadow' });
    const birch = createBarkMaterial({
      species: 'birch',
      areaId: 'first-meadow',
    });
    expect(birch.roughness).toBeLessThan(oak.roughness);
    expect(birch.color.getHexString()).not.toBe(oak.color.getHexString());
    expect(oak.vertexColors).toBe(true);
    expect(oak.metalness).toBe(0);
    oak.dispose();
    birch.dispose();
  });

  it('canopy/leaf/petal materials carry sheen and translucency shader', () => {
    const canopy = createCanopyMaterial({ areaId: 'memory-forest' });
    const leaf = createLeafBladeMaterial({ areaId: 'memory-forest' });
    const petal = createPetalMaterial({ color: '#e8a0b4', glow: 2 });
    for (const mat of [canopy, leaf, petal]) {
      expect(mat.sheen).toBeGreaterThan(0);
      expect(mat.metalness).toBe(0);
      expect(mat.customProgramCacheKey()).toContain('foliage-');
    }
    // Eigenleuchten wird gedeckelt, Blüten werden keine Lichtquelle.
    expect(petal.emissiveIntensity).toBeLessThanOrEqual(0.5);
    canopy.dispose();
    leaf.dispose();
    petal.dispose();
  });

  it('moss is matte, mushroom cap is glossy with capped glow', () => {
    const moss = createMossMaterial({ areaId: 'whispering-brook' });
    const cap = createMushroomCapMaterial({ glow: 5 });
    expect(moss.roughness).toBeGreaterThan(0.9);
    expect(cap.roughness).toBeLessThan(0.55);
    expect(cap.clearcoat).toBeGreaterThan(0);
    expect(cap.emissiveIntensity).toBeLessThanOrEqual(0.4);
    moss.dispose();
    cap.dispose();
  });

  it('shared materials are cached per area and color', () => {
    const a = sharedCanopyMaterial('evening-field', '#7fa653');
    const b = sharedCanopyMaterial('evening-field', '#7fa653');
    const c = sharedCanopyMaterial('star-garden', '#7fa653');
    expect(a).toBe(b);
    expect(a).not.toBe(c);
  });

  it('instance tints are deterministic and bounded', () => {
    const a = vegetationInstanceTint(42);
    const b = vegetationInstanceTint(42);
    const c = vegetationInstanceTint(43);
    expect(a.getHexString()).toBe(b.getHexString());
    expect(a.getHexString()).not.toBe(c.getHexString());
    for (const channel of [a.r, a.g, a.b]) {
      expect(channel).toBeGreaterThan(0.8);
      expect(channel).toBeLessThanOrEqual(1.05);
    }
  });
});

describe('world-scale UV contract', () => {
  it('bark UVs run around (u) and along (v) the trunk in meters', () => {
    // Gerader Stamm: Länge 3 m, Radius 0,25 m.
    const geo = createTaperedBranchGeometry(
      [
        [0, 0, 0],
        [0, 3, 0],
      ],
      0.25,
      0.25,
      { tubularSegments: 8, radialSegments: 12, ridgeAmplitude: 0 },
    );
    const range = uvRange(geo);
    // v = Länge / Kachel, u = Umfang / Kachel (nicht umgekehrt!)
    expect(range.v).toBeCloseTo(3 / BARK_TILE_METERS, 1);
    // Ringwellung verändert den Radius um ±2,2 %.
    expect(range.u).toBeGreaterThan(((2 * Math.PI * 0.25) / BARK_TILE_METERS) * 0.95);
    expect(range.u).toBeLessThan(((2 * Math.PI * 0.25) / BARK_TILE_METERS) * 1.08);
    geo.dispose();
  });

  it('thin twigs get denser bark than thick trunks (same texel density)', () => {
    const trunk = createSculptedTreeTrunkGeometry(3, { species: 'oak' });
    const range = uvRange(trunk);
    // Stammhöhe ~2,9 m plus Äste/Wurzeln: v-Spanne muss mehrere
    // Kacheln betragen statt 0..1 über den ganzen Baum.
    expect(range.v).toBeGreaterThan(3);
    expect(range.u).toBeGreaterThan(0.5);
    trunk.dispose();
  });

  it('crown and shrub UVs are box-projected in meters, not 0..1', () => {
    const crown = createSculptedTreeCrownGeometry(5, 1, 2);
    const shrub = createOrganicShrubGeometry(5, 2);
    const crownRange = uvRange(crown);
    const shrubRange = uvRange(shrub);
    // Krone ~3 m breit => mehrere Foliage-Kacheln; Busch ~1,1 m.
    expect(crownRange.u).toBeGreaterThan(2);
    expect(shrubRange.u).toBeGreaterThan(0.8);
    expect(shrubRange.u).toBeLessThan(crownRange.u);
    crown.dispose();
    shrub.dispose();
  });

  it('leaf blade UVs are in meters (small patch of the texture)', () => {
    const leaf = createLeafBladeGeometry(0.2, 0.1);
    const range = uvRange(leaf);
    expect(range.v).toBeCloseTo(0.2 / FOLIAGE_TILE_METERS, 2);
    expect(range.u).toBeLessThan(0.2);
    leaf.dispose();
  });

  it('rock UV density is size-independent (pebble vs boulder)', () => {
    const pebble = createPebbleGeometry(7, 0.16, 2);
    const boulder = createRockGeometry(7, 1.2, 2);
    const pebbleRange = uvRange(pebble);
    const boulderRange = uvRange(boulder);
    // Spanne wächst mit der Größe (Meter/Kachel), statt konstant 0..1.
    expect(boulderRange.u).toBeGreaterThan(pebbleRange.u * 3);
    expect(boulderRange.u).toBeGreaterThan(1.5);
    expect(pebbleRange.u).toBeLessThan(0.6);
    expect(ROCK_TILE_METERS).toBeGreaterThan(0.5);
    pebble.dispose();
    boulder.dispose();
  });

  it('box projection is deterministic per seed offset', () => {
    const make = () =>
      applyBoxProjectedUvs(new THREE.IcosahedronGeometry(1, 1), 0.8, 3);
    const a = make();
    const b = make();
    expect(Array.from(a.attributes.uv.array)).toEqual(
      Array.from(b.attributes.uv.array),
    );
    a.dispose();
    b.dispose();
  });

  it('rock materials differ per kind and wet stone is smoother', () => {
    const granite = createRockMaterial('granite');
    const river = createRockMaterial('river');
    const wet = createRockMaterial('granite', { wet: true });
    expect(granite.vertexColors).toBe(true);
    expect(river.roughness).toBeLessThan(granite.roughness);
    expect(wet.roughness).toBeLessThan(granite.roughness);
    expect(wet.envMapIntensity).toBeGreaterThan(granite.envMapIntensity);
    granite.dispose();
    river.dispose();
    wet.dispose();
  });
});

describe('sky fill per world (Teilbereich C)', () => {
  it('every world style carries bounded sky fill', () => {
    for (const style of Object.values(WORLD_VEGETATION_STYLES)) {
      expect(style.skyFill).toBeGreaterThan(0.2);
      expect(style.skyFill).toBeLessThanOrEqual(0.45);
    }
    // Lichtung hellstes Fülllicht, Sternengarten gedämpft
    expect(WORLD_VEGETATION_STYLES['sunlit-glade'].skyFill).toBeGreaterThan(
      WORLD_VEGETATION_STYLES['star-garden'].skyFill,
    );
  });
});
