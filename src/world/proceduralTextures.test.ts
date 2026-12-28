import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  ALL_PROCEDURAL_SURFACE_KINDS,
  applyTextureSampling,
  buildProceduralTextureRgba,
  cloneProceduralTextureSet,
  computeNormalField,
  createPeriodicNearestField,
  disposeProceduralTextureSet,
  estimateProceduralTextureSetBytes,
  generateSurfaceBuffers,
  PROCEDURAL_SURFACE_CATALOG,
  proceduralTextureKindsForUnlockedAreas,
  resolveReusableTextureBaseSize,
  resolveProceduralTextureAnisotropy,
  resolveProceduralTextureSize,
  type ProceduralSurfaceKind,
  type ProceduralTextureSet,
} from './proceduralTextures';

function makeSet(): ProceduralTextureSet {
  const make = () => {
    const tex = new THREE.CanvasTexture(
      undefined as unknown as HTMLCanvasElement,
    );
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    return tex;
  };
  const orm = make();
  return {
    map: make(),
    normalMap: make(),
    roughnessMap: orm,
    aoMap: orm,
    metalnessMap: orm,
    heightMap: make(),
  };
}

describe('cloneProceduralTextureSet', () => {
  it('gives each consumer an independent offset (no shared-cache scrolling)', () => {
    const shared = makeSet();
    const brook = cloneProceduralTextureSet(shared);
    const wheel = cloneProceduralTextureSet(shared);

    brook.normalMap.offset.set(0.4, 0.1);
    wheel.normalMap.offset.y = 0.9;

    expect(shared.normalMap.offset.x).toBe(0);
    expect(shared.normalMap.offset.y).toBe(0);
    expect(brook.normalMap.offset.y).toBeCloseTo(0.1);
    expect(wheel.normalMap.offset.x).toBe(0);
    expect(wheel.normalMap.offset.y).toBeCloseTo(0.9);
  });

  it('preserves repeat/wrapping and shares the canvas image', () => {
    const shared = makeSet();
    const clone = cloneProceduralTextureSet(shared);

    expect(clone.normalMap).not.toBe(shared.normalMap);
    expect(clone.normalMap.image).toBe(shared.normalMap.image);
    expect(clone.normalMap.repeat.x).toBe(2);
    expect(clone.normalMap.repeat.y).toBe(2);
    expect(clone.normalMap.wrapS).toBe(THREE.RepeatWrapping);
    expect(clone.normalMap.wrapT).toBe(THREE.RepeatWrapping);
  });
});

function mean(values: Float32Array): number {
  let sum = 0;
  for (const value of values) sum += value;
  return sum / values.length;
}

function stdDev(values: Float32Array): number {
  const avg = mean(values);
  let sum = 0;
  for (const value of values) sum += (value - avg) * (value - avg);
  return Math.sqrt(sum / values.length);
}

describe.each(['earth', 'metal', 'gravel', 'birch-bark'] as ProceduralSurfaceKind[])(
  'generateSurfaceBuffers(%s)',
  (kind) => {
    const buffers = generateSurfaceBuffers(kind);

    it('produces square buffers with finite values in [0, 1]', () => {
      expect(buffers.size).toBeGreaterThanOrEqual(256);
      for (const field of [
        buffers.height,
        buffers.rough,
        buffers.r,
        buffers.g,
        buffers.b,
      ]) {
        expect(field.length).toBe(buffers.size * buffers.size);
        let min = Infinity;
        let max = -Infinity;
        for (const value of field) {
          if (value < min) min = value;
          if (value > max) max = value;
        }
        expect(Number.isFinite(min)).toBe(true);
        expect(Number.isFinite(max)).toBe(true);
        expect(min).toBeGreaterThanOrEqual(0);
        expect(max).toBeLessThanOrEqual(1);
      }
    });

    it('has real height relief (not a flat normal map)', () => {
      expect(stdDev(buffers.height)).toBeGreaterThan(0.05);
      expect(buffers.normalStrength).toBeGreaterThan(0);
    });

    it('tiles without a hard seam at the wrap edges', () => {
      const { size, height } = buffers;
      let edgeDiff = 0;
      let innerDiff = 0;
      for (let y = 0; y < size; y++) {
        edgeDiff += Math.abs(height[y * size] - height[y * size + size - 1]);
        innerDiff += Math.abs(height[y * size + 1] - height[y * size]);
        edgeDiff += Math.abs(height[y] - height[(size - 1) * size + y]);
        innerDiff += Math.abs(height[size + y] - height[y]);
      }
      // The wrap edge must not jump much more than a normal neighbour
      // step inside the texture.
      expect(edgeDiff).toBeLessThan(innerDiff * 3 + size * 0.02);
    });

    it('is deterministic for the same kind', () => {
      const again = generateSurfaceBuffers(kind);
      expect(again.height[123]).toBe(buffers.height[123]);
      expect(again.r[456]).toBe(buffers.r[456]);
      expect(again.rough[789]).toBe(buffers.rough[789]);
    });
  },
);

describe('birch-bark surface character (Paket E)', () => {
  it('is pale with dark lenticel dashes, unlike furrowed bark', () => {
    const birch = generateSurfaceBuffers('birch-bark');
    const bark = generateSurfaceBuffers('bark');
    // Heller als generische Rinde, aber mit dunklen Strichen (Minima).
    expect(mean(birch.r)).toBeGreaterThan(mean(bark.r));
    const sampledMin = Math.min(
      ...Array.from(birch.r.filter((_, i) => i % 53 === 0)),
    );
    expect(sampledMin).toBeLessThan(0.45);
    // Glatter als Eichenrinde: weniger Relief-Streuung, niedrigere
    // Roughness-Untergrenze.
    expect(stdDev(birch.height)).toBeLessThan(stdDev(bark.height));
    expect(birch.roughMin).toBeLessThan(bark.roughMin);
    expect(birch.normalStrength).toBeLessThan(bark.normalStrength);
  });
});

describe('earth/metal surface character', () => {
  it('earth is warm-tinted (r > g > b) and rough like soil', () => {
    const earth = generateSurfaceBuffers('earth');
    expect(mean(earth.r)).toBeGreaterThan(mean(earth.g));
    expect(mean(earth.g)).toBeGreaterThan(mean(earth.b));
    expect(earth.roughMin).toBeGreaterThanOrEqual(0.8);
    expect(earth.roughMax).toBeLessThanOrEqual(1);
  });

  it('metal is near-neutral and much smoother than earth', () => {
    const metal = generateSurfaceBuffers('metal');
    const earth = generateSurfaceBuffers('earth');
    expect(Math.abs(mean(metal.r) - mean(metal.b))).toBeLessThan(0.06);
    expect(metal.roughMax).toBeLessThan(earth.roughMin);
    expect(metal.normalStrength).toBeLessThan(earth.normalStrength);
  });

  it('gravel has warm sandy gaps, pebble relief and strong cavity AO', () => {
    const gravel = generateSurfaceBuffers('gravel');
    // Sandige Fugen + warme Steinchen: insgesamt warm getönt.
    expect(mean(gravel.r)).toBeGreaterThan(mean(gravel.b));
    // Deutliches Steinchen-Relief, nicht flach.
    expect(stdDev(gravel.height)).toBeGreaterThan(0.08);
    expect(gravel.roughMin).toBeGreaterThanOrEqual(0.65);
    // Fugen liegen tief -> AO dunkelt dort sichtbar ab.
    expect(Math.min(...Array.from(gravel.ao.filter((_, i) => i % 97 === 0)))).toBeLessThan(0.85);
    expect(mean(gravel.ao)).toBeLessThan(1);
  });
});

describe('resolveProceduralTextureAnisotropy', () => {
  it('16 desktop / 16 mobile / 4 software-GL (grazing-angle sharpness)', () => {
    expect(
      resolveProceduralTextureAnisotropy({ isMobile: false, isSoftwareGl: false }),
    ).toBe(16);
    expect(
      resolveProceduralTextureAnisotropy({ isMobile: true, isSoftwareGl: false }),
    ).toBe(16);
    expect(
      resolveProceduralTextureAnisotropy({ isMobile: false, isSoftwareGl: true }),
    ).toBe(4);
    expect(
      resolveProceduralTextureAnisotropy({ isMobile: true, isSoftwareGl: true }),
    ).toBe(4);
  });

  it('applyTextureSampling sets trilinear filtering, mipmaps, anisotropy', () => {
    const tex = new THREE.CanvasTexture(
      undefined as unknown as HTMLCanvasElement,
    );
    tex.minFilter = THREE.LinearFilter;
    tex.generateMipmaps = false;
    applyTextureSampling(tex, 16);
    expect(tex.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(tex.magFilter).toBe(THREE.LinearFilter);
    expect(tex.generateMipmaps).toBe(true);
    expect(tex.anisotropy).toBe(16);
  });

  it('clones keep the anisotropy of their source set', () => {
    const shared = makeSet();
    shared.map.anisotropy = 16;
    shared.normalMap.anisotropy = 16;
    shared.roughnessMap.anisotropy = 16;
    shared.aoMap.anisotropy = 16;
    const clone = cloneProceduralTextureSet(shared);
    expect(clone.map.anisotropy).toBe(16);
    expect(clone.normalMap.anisotropy).toBe(16);
    expect(clone.roughnessMap.anisotropy).toBe(16);
    expect(clone.aoMap.anisotropy).toBe(16);
    // Identische Sampling-Parameter => geteilter GPU-Upload in Three.
    expect(clone.map.minFilter).toBe(THREE.LinearMipmapLinearFilter);
    expect(clone.map.generateMipmaps).toBe(true);
    expect(clone.aoMap).not.toBe(shared.aoMap);
  });
});

describe('cavity AO + macro variation', () => {
  it.each(['stone', 'bark', 'foliage', 'wood'] as ProceduralSurfaceKind[])(
    '%s has real AO relief correlated with height',
    (kind) => {
      const buf = generateSurfaceBuffers(kind);
      expect(buf.ao.length).toBe(buf.size * buf.size);
      let min = Infinity;
      for (const v of buf.ao) min = Math.min(min, v);
      expect(min).toBeGreaterThanOrEqual(0.379);
      expect(min).toBeLessThan(0.9);
      expect(mean(buf.ao)).toBeGreaterThan(0.68);
      expect(stdDev(buf.ao)).toBeGreaterThan(0.01);
      // Höhere Stellen sind offener (heller in AO) als Vertiefungen.
      const hMean = mean(buf.height);
      let hiAo = 0, hiN = 0, loAo = 0, loN = 0;
      for (let i = 0; i < buf.height.length; i++) {
        if (buf.height[i] > hMean) { hiAo += buf.ao[i]; hiN++; }
        else { loAo += buf.ao[i]; loN++; }
      }
      expect(hiAo / hiN).toBeGreaterThan(loAo / loN);
    },
  );

  it('water has no AO darkening', () => {
    const buf = generateSurfaceBuffers('water-normal');
    expect(mean(buf.ao)).toBe(1);
  });

  it('macro variation keeps buffers tileable and in range', () => {
    const buf = generateSurfaceBuffers('meadow');
    let lo = Infinity;
    let hi = -Infinity;
    for (const field of [buf.r, buf.g, buf.b, buf.rough, buf.height]) {
      for (const v of field) {
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    }
    expect(lo).toBeGreaterThanOrEqual(0);
    expect(hi).toBeLessThanOrEqual(1);
    const { size, r } = buf;
    let edge = 0, inner = 0;
    for (let y = 0; y < size; y++) {
      edge += Math.abs(r[y * size] - r[y * size + size - 1]);
      inner += Math.abs(r[y * size + 1] - r[y * size]);
    }
    expect(edge).toBeLessThan(inner * 3 + size * 0.02);
  });
});

describe('texture catalog + sizes (Paket A)', () => {
  it('covers every kind with sane sizes and world-scale tiles', () => {
    expect(ALL_PROCEDURAL_SURFACE_KINDS.length).toBe(25);
    for (const kind of ALL_PROCEDURAL_SURFACE_KINDS) {
      const spec = PROCEDURAL_SURFACE_CATALOG[kind];
      expect(spec.desktopSize).toBeGreaterThanOrEqual(256);
      expect(spec.desktopSize).toBeLessThanOrEqual(1024);
      expect(spec.mobileSize).toBeLessThanOrEqual(spec.desktopSize);
      expect(spec.mobileSize).toBeGreaterThanOrEqual(256);
      expect(spec.tileMeters).toBeGreaterThan(0.3);
      expect(spec.tileMeters).toBeLessThanOrEqual(6);
      expect(spec.description.length).toBeGreaterThan(0);
      // Texeldichte über der Matsch-Schwelle (Paket C: vorher
      // Boden nur 93–128 px/m Desktop, 47–64 px/m Mobil).
      expect(spec.desktopSize / spec.tileMeters, kind).toBeGreaterThanOrEqual(160);
      expect(spec.mobileSize / spec.tileMeters, kind).toBeGreaterThanOrEqual(100);
    }
    // Boden groß (1024/768), Nahbereich 768/512, Glas klein.
    expect(PROCEDURAL_SURFACE_CATALOG.meadow.desktopSize).toBe(1024);
    expect(PROCEDURAL_SURFACE_CATALOG.wood.desktopSize).toBe(768);
    expect(PROCEDURAL_SURFACE_CATALOG.glass.desktopSize).toBe(256);
    expect(
      resolveProceduralTextureSize('meadow', { isMobile: true, isSoftwareGl: false }),
    ).toBe(768);
    expect(
      resolveProceduralTextureSize('meadow', { isMobile: false, isSoftwareGl: false }),
    ).toBe(1024);
    expect(
      resolveProceduralTextureSize('wood', { isMobile: true, isSoftwareGl: false }),
    ).toBe(512);
  });

  it('Low-Tier: Boden 512, übrige Sets max. 384 (Paket C)', () => {
    const low = { isMobile: true, isSoftwareGl: false, deviceTier: 'low' as const };
    expect(resolveProceduralTextureSize('meadow', low)).toBe(512);
    expect(resolveProceduralTextureSize('leaf-litter', low)).toBe(512);
    expect(resolveProceduralTextureSize('wood', low)).toBe(384);
    expect(resolveProceduralTextureSize('foliage', low)).toBe(384);
    expect(resolveProceduralTextureSize('bark', low)).toBe(384);
    expect(resolveProceduralTextureSize('shingle', low)).toBe(384);
    expect(resolveProceduralTextureSize('glass', low)).toBe(256);
    // High-Tier unverändert.
    const high = { isMobile: true, isSoftwareGl: false, deviceTier: 'high' as const };
    expect(resolveProceduralTextureSize('meadow', high)).toBe(768);
    expect(resolveProceduralTextureSize('wood', high)).toBe(512);
  });

  it('Sticky-Größe: größeres vorhandenes Set wird wiederverwendet', () => {
    // Nach Demotion: 768er-Boden liegt im Cache, Anforderung 512.
    expect(resolveReusableTextureBaseSize([768], 512)).toBe(768);
    expect(resolveReusableTextureBaseSize([512, 768], 512)).toBe(512);
    expect(resolveReusableTextureBaseSize([384], 384)).toBe(384);
    // Kleineres Set reicht nicht (keine Qualitätsabsenkung rückwärts).
    expect(resolveReusableTextureBaseSize([384], 512)).toBeNull();
    expect(resolveReusableTextureBaseSize([], 512)).toBeNull();
  });

  it('Preload-Umfang: keine Terrain-Sets verschlossener Welten, kein sand', () => {
    const startOnly = proceduralTextureKindsForUnlockedAreas(['first-meadow']);
    expect(startOnly).toContain('meadow');
    expect(startOnly).not.toContain('leaf-litter');
    expect(startOnly).not.toContain('brook-bank');
    expect(startOnly).not.toContain('sand');
    // Material-Kinds (auch moss/earth/slate) immer dabei.
    for (const kind of ['wood', 'bark', 'foliage', 'moss', 'earth', 'slate'] as const) {
      expect(startOnly).toContain(kind);
    }
    const forest = proceduralTextureKindsForUnlockedAreas([
      'first-meadow',
      'memory-forest',
      'evening-field',
    ]);
    expect(forest).toContain('leaf-litter');
    expect(forest).toContain('dry-grass');
    expect(forest).not.toContain('wet-earth');
    expect(forest).not.toContain('brook-bank');
    // Alle Welten offen: alles außer sand.
    const all = proceduralTextureKindsForUnlockedAreas([
      'first-meadow', 'memory-forest', 'evening-field', 'star-garden',
      'greenhouse', 'treehouse', 'secret-grove', 'sunlit-glade',
      'whispering-brook',
    ]);
    expect(all).toHaveLength(ALL_PROCEDURAL_SURFACE_KINDS.length - 1);
    expect(all).not.toContain('sand');
  });

  it('estimates GPU bytes with ORM packing (3 full, height is alias)', () => {
    const bytes512 = estimateProceduralTextureSetBytes(512);
    // 3 × 512²×4×4/3 ≈ 4,19 MB; Height ist seit Perf-Pass 5 nur
    // noch ein Alias auf ORM (kein eigener Upload).
    expect(bytes512).toBeGreaterThan(4_000_000);
    expect(bytes512).toBeLessThan(5_000_000);
    expect(estimateProceduralTextureSetBytes(256)).toBeLessThan(bytes512 / 3.5);
  });
});

describe('all surface kinds (Paket A audit)', () => {
  it.each(ALL_PROCEDURAL_SURFACE_KINDS)(
    '%s: complete PBR buffers, normalized roughness, seamless',
    (kind) => {
      const buf = generateSurfaceBuffers(kind, 128);
      expect(buf.kind).toBe(kind);
      expect(buf.tileMeters).toBe(PROCEDURAL_SURFACE_CATALOG[kind].tileMeters);
      for (const field of [buf.height, buf.rough, buf.metal, buf.ao, buf.r, buf.g, buf.b]) {
        expect(field.length).toBe(128 * 128);
        let min = Infinity;
        let max = -Infinity;
        for (const v of field) {
          if (v < min) min = v;
          if (v > max) max = v;
        }
        expect(min).toBeGreaterThanOrEqual(0);
        expect(max).toBeLessThanOrEqual(1);
      }
      // Roughness-Muster normiert: Textur deckt exakt
      // [roughMin, roughMax] ab (Audit-Fix gegen Doppelt-Skalierung).
      let roughLo = Infinity;
      let roughHi = -Infinity;
      for (const v of buf.rough) {
        roughLo = Math.min(roughLo, v);
        roughHi = Math.max(roughHi, v);
      }
      expect(roughLo).toBeCloseTo(0, 5);
      expect(roughHi).toBeCloseTo(1, 5);
      expect(buf.roughMin).toBeLessThan(buf.roughMax);
      // Nahtlosigkeit: Die Wrap-Stufe darf nicht größer sein als
      // die typischen inneren Nachbarstufen. (Schindeln haben an
      // jeder Reihen-Grenze einen Überlappungs-Schritt — auch am
      // Wrap; das ist nahtlos, solange er nicht heraussticht.)
      const { size, height } = buf;
      let edge = 0;
      let innerSum = 0;
      let innerCount = 0;
      let innerMax = 0;
      for (let y = 0; y < size; y++) {
        edge += Math.abs(height[y * size] - height[y * size + size - 1]);
        edge += Math.abs(height[y] - height[(size - 1) * size + y]);
        for (let x = 0; x < size - 1; x++) {
          const stepX = Math.abs(height[y * size + x + 1] - height[y * size + x]);
          const stepY = Math.abs(height[(x + 1) * size + y] - height[x * size + y]);
          innerSum += stepX + stepY;
          innerMax = Math.max(innerMax, stepX, stepY);
          innerCount += 2;
        }
      }
      const edgeMean = edge / (2 * size);
      const innerMean = innerSum / innerCount;
      expect(edgeMean).toBeLessThan(Math.max(innerMean * 6 + 0.03, innerMax + 0.05));
      // (Schindel-Überlappung: Stufe an jeder Reihen-Grenze,
      // Wrap-Stufe darf nur nicht größer sein als diese.)
      // Determinismus.
      const again = generateSurfaceBuffers(kind, 128);
      expect(again.height[321]).toBe(buf.height[321]);
      expect(again.metal[654]).toBe(buf.metal[654]);
    },
  );

  it('only metal has a metalness channel; patina lowers it', () => {
    const metal = generateSurfaceBuffers('metal', 256);
    expect(mean(metal.metal)).toBeGreaterThan(0.55);
    let min = Infinity;
    for (const v of metal.metal) min = Math.min(min, v);
    expect(min).toBeLessThan(0.65);
    for (const kind of ['wood', 'stone', 'glass', 'meadow'] as ProceduralSurfaceKind[]) {
      expect(mean(generateSurfaceBuffers(kind, 128).metal)).toBe(0);
    }
  });

  it('new kinds have their material character', () => {
    const fabric = generateSurfaceBuffers('fabric', 256);
    expect(stdDev(fabric.height)).toBeGreaterThan(0.08); // Webrelief
    expect(fabric.roughMin).toBeGreaterThanOrEqual(0.7);

    const glass = generateSurfaceBuffers('glass', 256);
    expect(glass.roughMax).toBeLessThanOrEqual(0.45); // glatt
    expect(stdDev(glass.height)).toBeLessThan(0.05); // fast eben
    expect(mean(glass.ao)).toBeGreaterThan(0.95);

    const sand = generateSurfaceBuffers('sand', 256);
    expect(mean(sand.r)).toBeGreaterThan(mean(sand.b)); // warm

    const wet = generateSurfaceBuffers('wet-earth', 256);
    const earth = generateSurfaceBuffers('earth', 256);
    expect(wet.roughMin).toBeLessThan(earth.roughMin); // Nassglanz
    expect(mean(wet.r)).toBeLessThan(mean(earth.r)); // dunkler

    const litter = generateSurfaceBuffers('leaf-litter', 256);
    expect(mean(litter.r)).toBeGreaterThan(mean(litter.b));
    expect(stdDev(litter.height)).toBeGreaterThan(0.08);

    const dry = generateSurfaceBuffers('dry-grass', 256);
    expect(mean(dry.r)).toBeGreaterThan(mean(dry.b));

    const bank = generateSurfaceBuffers('brook-bank', 256);
    expect(stdDev(bank.height)).toBeGreaterThan(0.08);
    expect(bank.roughMin).toBeLessThan(0.75); // nasse Steinchen glatter
  });
});

describe('computeNormalField orientation (OpenGL tangent space)', () => {
  it('flat height gives +Z normals', () => {
    const normals = computeNormalField(new Float32Array(16).fill(0.5), 4, 2);
    expect(normals[0]).toBeCloseTo(0);
    expect(normals[1]).toBeCloseTo(0);
    expect(normals[2]).toBeCloseTo(1);
  });

  it('height rising toward canvas bottom tilts normal toward +v', () => {
    // Canvas unten = v klein (flipY): Anstieg nach unten heißt
    // Gefälle Richtung +v, Normale kippt nach +v (ny > 0).
    // Die alte Version lieferte hier ny < 0 (invertiertes Relief).
    const size = 8;
    const height = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) height[y * size + x] = y / (size - 1);
    }
    const normals = computeNormalField(height, size, 1);
    const center = (4 * size + 4) * 3;
    expect(normals[center + 1]).toBeGreaterThan(0.1);
    expect(normals[center]).toBeCloseTo(0, 5);
  });

  it('height rising toward +u tilts normal toward -u', () => {
    const size = 8;
    const height = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) height[y * size + x] = x / (size - 1);
    }
    const normals = computeNormalField(height, size, 1);
    const center = (4 * size + 4) * 3;
    expect(normals[center]).toBeLessThan(-0.1);
    expect(normals[center + 1]).toBeCloseTo(0, 5);
  });
});

describe('createPeriodicNearestField vs brute force', () => {
  it('matches brute force for dense and sparse point sets', () => {
    let seed = 4242;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (const count of [18, 110]) {
      const points = Array.from({ length: count }, () => ({
        x: rand(),
        y: rand(),
      }));
      const size = 64;
      const field = createPeriodicNearestField(size, points, 1.18, 0.86);
      for (let y = 0; y < size; y += 7) {
        for (let x = 0; x < size; x += 5) {
          const u = x / size;
          const v = y / size;
          const dists = points
            .map((p) => {
              let dx = Math.abs(u - p.x);
              let dy = Math.abs(v - p.y);
              if (dx > 0.5) dx = 1 - dx;
              if (dy > 0.5) dy = 1 - dy;
              return Math.hypot(dx * 1.18, dy * 0.86);
            })
            .sort((a, b) => a - b);
          const i = y * size + x;
          expect(field.d1[i]).toBeCloseTo(dists[0], 6);
          expect(field.d2[i]).toBeCloseTo(dists[1], 6);
        }
      }
    }
  });
});

describe('ORM sharing in clones', () => {
  it('clone keeps roughness=ao=metalness as one texture', () => {
    const shared = makeSet();
    const clone = cloneProceduralTextureSet(shared);
    expect(clone.roughnessMap).toBe(clone.aoMap);
    expect(clone.roughnessMap).toBe(clone.metalnessMap);
    expect(clone.roughnessMap).not.toBe(shared.roughnessMap);
    expect(clone.heightMap).not.toBe(shared.heightMap);
    expect(() => disposeProceduralTextureSet(clone)).not.toThrow();
  });
});

describe('sharpness pass (Paket C): contrast, AO, relief consistency', () => {
  it.each(['meadow', 'earth', 'moss', 'dry-grass', 'sand'] as ProceduralSurfaceKind[])(
    '%s albedo has real contrast and AO actually darkens cavities',
    (kind) => {
      const buf = generateSurfaceBuffers(kind, 256);
      // Vorher: Albedo-Std 0,03–0,05, AO-Mittel 0,88–0,96.
      expect(stdDev(buf.r), kind).toBeGreaterThan(0.04);
      expect(mean(buf.ao), kind).toBeLessThan(0.93);
      let aoMin = Infinity;
      for (const v of buf.ao) aoMin = Math.min(aoMin, v);
      expect(aoMin, kind).toBeLessThan(0.75);
    },
  );

  it('normal relief tilt is consistent across texture sizes', () => {
    // normalStrength ist auf Desktop-Größe normiert und wird beim
    // Bauen mit size/desktopSize skaliert; die mittlere Normal-
    // Neigung muss bei 256 und 512 px annähernd gleich sein
    // (vorher: mobil doppelt so steil wie Desktop).
    const tilt = (size: number) => {
      const buf = generateSurfaceBuffers('earth', size);
      const strength =
        buf.normalStrength *
        (size / PROCEDURAL_SURFACE_CATALOG.earth.desktopSize);
      const normals = computeNormalField(buf.height, size, strength);
      let sum = 0;
      for (let i = 0; i < size * size; i++) {
        sum += Math.hypot(normals[i * 3], normals[i * 3 + 1]);
      }
      return sum / (size * size);
    };
    const ratio = tilt(512) / tilt(256);
    expect(ratio).toBeGreaterThan(0.75);
    expect(ratio).toBeLessThan(1.33);
  });
});

describe('buildProceduralTextureRgba (Prebake-Quelle, Pass 5 A)', () => {
  it('liefert Albedo/Normal/ORM-Bytes in Set-Größe, Alpha opak', () => {
    const buf = generateSurfaceBuffers('stone', 128);
    const rgba = buildProceduralTextureRgba(buf);
    for (const channel of [rgba.albedo, rgba.normal, rgba.orm]) {
      expect(channel).toHaveLength(128 * 128 * 4);
      for (let i = 3; i < channel.length; i += 4) {
        expect(channel[i]).toBe(255);
      }
    }
    // ORM-G-Kanal deckt exakt [roughMin, roughMax] ab.
    let roughLo = 255;
    let roughHi = 0;
    for (let i = 1; i < rgba.orm.length; i += 4) {
      roughLo = Math.min(roughLo, rgba.orm[i]);
      roughHi = Math.max(roughHi, rgba.orm[i]);
    }
    expect(roughLo).toBe(Math.round(buf.roughMin * 255));
    expect(roughHi).toBe(Math.round(buf.roughMax * 255));
    // Normal-Z zeigt nach außen (B-Kanal hoch).
    let zSum = 0;
    for (let i = 2; i < rgba.normal.length; i += 4) zSum += rgba.normal[i];
    expect(zSum / (128 * 128)).toBeGreaterThan(180);
  });
});
