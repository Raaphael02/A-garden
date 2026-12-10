import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  cloneProceduralTextureSet,
  generateSurfaceBuffers,
  resolveProceduralTextureAnisotropy,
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
  return { map: make(), normalMap: make(), roughnessMap: make(), aoMap: make() };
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
  it('raises anisotropy on desktop, keeps the previous value elsewhere', () => {
    expect(
      resolveProceduralTextureAnisotropy({ isMobile: false, isSoftwareGl: false }),
    ).toBe(8);
    expect(
      resolveProceduralTextureAnisotropy({ isMobile: true, isSoftwareGl: false }),
    ).toBe(4);
    expect(
      resolveProceduralTextureAnisotropy({ isMobile: false, isSoftwareGl: true }),
    ).toBe(4);
    expect(
      resolveProceduralTextureAnisotropy({ isMobile: true, isSoftwareGl: true }),
    ).toBe(4);
  });

  it('clones keep the anisotropy of their source set', () => {
    const shared = makeSet();
    shared.map.anisotropy = 8;
    shared.normalMap.anisotropy = 8;
    shared.roughnessMap.anisotropy = 8;
    shared.aoMap.anisotropy = 8;
    const clone = cloneProceduralTextureSet(shared);
    expect(clone.map.anisotropy).toBe(8);
    expect(clone.normalMap.anisotropy).toBe(8);
    expect(clone.roughnessMap.anisotropy).toBe(8);
    expect(clone.aoMap.anisotropy).toBe(8);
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
      expect(min).toBeGreaterThanOrEqual(0.419);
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
