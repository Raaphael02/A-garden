import { describe, expect, it } from 'vitest';
import {
  groundDensityAt,
  groundHash2,
  groundScatterDrawCount,
  MEADOW_GROUND_SCATTER_BUDGET,
  scatterGroundPoints,
} from './groundScatter';
import { getAreaVertexColor, groundPatchNoise } from './terrainMath';
import * as THREE from 'three';
import { GARDEN_AREAS_LIST } from './areasCatalog';

const baseOptions = {
  seed: 9187,
  count: 600,
  minRadius: 1,
  maxRadius: 28.5,
  densityScaleMeters: 6.3,
  densityFloor: 0.14,
  densityPower: 1.7,
  variantCount: 2,
  paletteSize: 6,
  scaleMin: 0.62,
  scaleMax: 1.55,
};

describe('groundScatter (Paket D)', () => {
  it('is deterministic per seed and differs between seeds', () => {
    const a = scatterGroundPoints(baseOptions);
    const b = scatterGroundPoints(baseOptions);
    const c = scatterGroundPoints({ ...baseOptions, seed: 4242 });
    expect(a).toEqual(b);
    expect(a[0].x).not.toBeCloseTo(c[0].x, 3);
    expect(a).toHaveLength(baseOptions.count);
  });

  it('respects radius bounds, accept zones and min distance', () => {
    const points = scatterGroundPoints({
      ...baseOptions,
      count: 150,
      minDistance: 0.9,
      accept: (x, z) => x < 5 || z > 5,
    });
    expect(points).toHaveLength(150);
    for (const p of points) {
      const r = Math.hypot(p.x, p.z);
      expect(r).toBeGreaterThanOrEqual(1);
      expect(r).toBeLessThanOrEqual(28.5);
      expect(p.x < 5 || p.z > 5).toBe(true);
    }
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const d = Math.hypot(points[i].x - points[j].x, points[i].z - points[j].z);
        expect(d).toBeGreaterThanOrEqual(0.9);
      }
    }
  });

  it('distributes candidates area-uniformly (r ∝ √u, no 1/r centre pile-up)', () => {
    const points = scatterGroundPoints({
      ...baseOptions,
      count: 2000,
      densityFloor: 1,
      densityPower: 0,
    });
    const meanR2 =
      points.reduce((sum, p) => sum + p.x * p.x + p.z * p.z, 0) / points.length;
    const expected = (1 + 28.5 * 28.5) / 2;
    expect(Math.abs(meanR2 / expected - 1)).toBeLessThan(0.08);
  });

  it('clumps into hummocks instead of a uniform carpet', () => {
    const points = scatterGroundPoints(baseOptions);
    const pointDensity =
      points.reduce((sum, p) => sum + p.density, 0) / points.length;
    // Mittlere Felddichte über ein gleichmäßiges Gitter zum Vergleich.
    let gridSum = 0;
    let gridCount = 0;
    for (let x = -26; x <= 26; x += 2) {
      for (let z = -26; z <= 26; z += 2) {
        if (Math.hypot(x, z) > 28.5 || Math.hypot(x, z) < 1) continue;
        gridSum += groundDensityAt(x, z, baseOptions.seed, 6.3);
        gridCount++;
      }
    }
    expect(pointDensity).toBeGreaterThan(gridSum / gridCount + 0.08);
    // Es gibt echte kahle Stellen und echte Horste im Feld.
    expect(gridSum / gridCount).toBeGreaterThan(0.3);
    expect(gridSum / gridCount).toBeLessThan(0.7);
  });

  it('scale correlates with local density (vigorous in hummocks)', () => {
    const points = scatterGroundPoints(baseOptions);
    const meanD = points.reduce((s, p) => s + p.density, 0) / points.length;
    const meanS = points.reduce((s, p) => s + p.scale, 0) / points.length;
    let cov = 0;
    let varD = 0;
    let varS = 0;
    for (const p of points) {
      cov += (p.density - meanD) * (p.scale - meanS);
      varD += (p.density - meanD) ** 2;
      varS += (p.scale - meanS) ** 2;
    }
    const corr = cov / Math.sqrt(varD * varS);
    expect(corr).toBeGreaterThan(0.3);
  });

  it('variant/colour choice is aperiodic (no index cycling)', () => {
    const points = scatterGroundPoints(baseOptions);
    // Beim alten `items.length % palette.length` wäre jeder Übergang
    // exakt +1 mod Palette; per Hash ist es nur ~1/6 der Fälle.
    let plusOne = 0;
    let variantFlips = 0;
    for (let i = 1; i < points.length; i++) {
      if (points[i].colorIndex === (points[i - 1].colorIndex + 1) % 6) {
        plusOne++;
      }
      if (points[i].variant !== points[i - 1].variant) variantFlips++;
    }
    expect(plusOne / (points.length - 1)).toBeLessThan(0.35);
    // Altes `idx % 2` hätte 100 % Variantenwechsel.
    expect(variantFlips / (points.length - 1)).toBeLessThan(0.75);
    expect(variantFlips / (points.length - 1)).toBeGreaterThan(0.25);
    // Alle Varianten/Farben kommen vor, keine dominiert.
    for (let v = 0; v < 2; v++) {
      const share = points.filter((p) => p.variant === v).length / points.length;
      expect(share).toBeGreaterThan(0.35);
      expect(share).toBeLessThan(0.65);
    }
  });

  it('density field has no period at the texture tile size', () => {
    // Korrelation des Feldes mit sich selbst bei Lag = Kachelmaß
    // (5,25 m Wiese) und bei der alten Sinus-Periode (20,27 m).
    for (const lag of [5.25, 20.27]) {
      const a: number[] = [];
      const b: number[] = [];
      for (let x = -24; x <= 24; x += 1.7) {
        for (let z = -24; z <= 24; z += 1.7) {
          a.push(groundDensityAt(x, z, 9187, 6.3));
          b.push(groundDensityAt(x + lag, z, 9187, 6.3));
        }
      }
      const meanA = a.reduce((s, v) => s + v, 0) / a.length;
      const meanB = b.reduce((s, v) => s + v, 0) / b.length;
      let cov = 0;
      let varA = 0;
      let varB = 0;
      for (let i = 0; i < a.length; i++) {
        cov += (a[i] - meanA) * (b[i] - meanB);
        varA += (a[i] - meanA) ** 2;
        varB += (b[i] - meanB) ** 2;
      }
      expect(Math.abs(cov / Math.sqrt(varA * varB))).toBeLessThan(0.4);
    }
  });

  it('hash-sorted prefix thins evenly for quality tiers', () => {
    const points = scatterGroundPoints({ ...baseOptions, count: 1200 });
    const half = points.slice(0, 600);
    const quadrants = [0, 0, 0, 0];
    for (const p of half) {
      quadrants[(p.x >= 0 ? 1 : 0) + (p.z >= 0 ? 2 : 0)]++;
    }
    for (const q of quadrants) {
      expect(q / half.length).toBeGreaterThan(0.15);
      expect(q / half.length).toBeLessThan(0.35);
    }
    const meanDensity = (pts: typeof points) =>
      pts.reduce((s, p) => s + p.density, 0) / pts.length;
    expect(Math.abs(meanDensity(half) - meanDensity(points))).toBeLessThan(0.08);
  });

  it('instance budgets per quality tier stay bounded', () => {
    const budget = MEADOW_GROUND_SCATTER_BUDGET;
    const placements =
      budget.grass +
      budget.wildflowers +
      budget.pebbles +
      budget.earthPatches +
      budget.cloverRosettes;
    // Neue Ebenen sind aus Gras/Wildblumen-Reduktion finanziert:
    // Gesamt-Platzierungen nur moderat über den alten 2420.
    expect(placements).toBeLessThanOrEqual(2700);
    expect(budget.grass).toBeLessThan(2000);
    expect(budget.wildflowers).toBeLessThan(420);
    // low (0,5) / medium (0,55) / high (1) aus graphics.ts.
    for (const total of Object.values(budget)) {
      expect(groundScatterDrawCount(total, 0.5)).toBeLessThanOrEqual(
        groundScatterDrawCount(total, 0.55),
      );
      expect(groundScatterDrawCount(total, 0.55)).toBeLessThan(
        groundScatterDrawCount(total, 1),
      );
      expect(groundScatterDrawCount(total, 1)).toBe(total);
    }
    expect(groundScatterDrawCount(0, 0.5)).toBe(0);
    expect(groundScatterDrawCount(10, 0)).toBe(1);
  });

  it('groundHash2 is uniform and position-stable', () => {
    let sum = 0;
    const n = 4000;
    for (let i = 0; i < n; i++) {
      sum += groundHash2(i * 0.37 - 40, (i % 97) * 0.53 - 25, 1234);
    }
    expect(Math.abs(sum / n - 0.5)).toBeLessThan(0.03);
    expect(groundHash2(3.2, -4.1, 7)).toBe(groundHash2(3.2, -4.1, 7));
  });
});

describe('groundPatchNoise vertex colours (Paket D)', () => {
  it('breaks the old 20.27 m sine period in every world', () => {
    for (const area of GARDEN_AREAS_LIST) {
      let diffSum = 0;
      let count = 0;
      for (let x = -30; x <= 30; x += 2.3) {
        for (let z = -30; z <= 30; z += 2.3) {
          diffSum += Math.abs(
            groundPatchNoise(area.id, x + 20.27, z) -
              groundPatchNoise(area.id, x, z),
          );
          count++;
        }
      }
      // Altes Sinus-Schachbrett: Differenz exakt 0.
      expect(diffSum / count).toBeGreaterThan(0.1);
    }
  });

  it('each world has its own patch field with real contrast', () => {
    const fields = GARDEN_AREAS_LIST.map((area) => {
      const values: number[] = [];
      for (let x = -28; x <= 28; x += 2.8) {
        for (let z = -28; z <= 28; z += 2.8) {
          values.push(groundPatchNoise(area.id, x, z));
        }
      }
      return values;
    });
    for (const values of fields) {
      const mean = values.reduce((s, v) => s + v, 0) / values.length;
      const variance =
        values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
      expect(mean).toBeGreaterThan(0.36);
      expect(mean).toBeLessThan(0.64);
      expect(variance).toBeGreaterThan(0.015);
      for (const v of values) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
    // Keine zwei Welten teilen dasselbe Fleckenfeld.
    for (let i = 0; i < fields.length; i++) {
      for (let j = i + 1; j < fields.length; j++) {
        const diff =
          fields[i].reduce((s, v, k) => s + Math.abs(v - fields[j][k]), 0) /
          fields[i].length;
        expect(diff).toBeGreaterThan(0.08);
      }
    }
  });

  it('ground vertex colours stay readable (no near-black albedo)', () => {
    const color = new THREE.Color();
    for (const area of GARDEN_AREAS_LIST) {
      let lumSum = 0;
      let count = 0;
      let minLum = Infinity;
      for (let x = -24; x <= 24; x += 3) {
        for (let z = -24; z <= 24; z += 3) {
          getAreaVertexColor(area.id, x, z, 0.2, color);
          const lum = 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
          lumSum += lum;
          minLum = Math.min(minLum, lum);
          count++;
        }
      }
      expect(lumSum / count).toBeGreaterThan(0.14);
      expect(minLum).toBeGreaterThan(0.04);
    }
  });
});
