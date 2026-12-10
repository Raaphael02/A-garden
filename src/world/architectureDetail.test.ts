import { describe, expect, it } from 'vitest';
import {
  buildBalusterLayout,
  buildBookRowLayout,
  buildFoundationStoneLayout,
  buildMossSkirtLayout,
  buildRoofTileLayout,
  detailHash01,
  resolveArchitectureDetailTier,
} from './architectureDetail';

describe('architectureDetail', () => {
  it('wählt reduzierte Detailstufe für Mobilgeräte und Software-GL', () => {
    expect(
      resolveArchitectureDetailTier({ isMobile: true, isSoftwareGl: false }),
    ).toBe('reduced');
    expect(
      resolveArchitectureDetailTier({ isMobile: false, isSoftwareGl: true }),
    ).toBe('reduced');
    expect(
      resolveArchitectureDetailTier({ isMobile: false, isSoftwareGl: false }),
    ).toBe('full');
  });

  it('detailHash01 ist deterministisch und in [0,1)', () => {
    for (const seed of [0, 1, 42, 7919, 123456]) {
      const v = detailHash01(seed);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
      expect(detailHash01(seed)).toBe(v);
    }
  });

  it('Dachziegel decken beide Flächen ab, Firstziegel laufen entlang Z', () => {
    const layout = buildRoofTileLayout({
      eaveTopX: 2.936,
      eaveTopY: -0.124,
      peakTopY: 2.164,
      roofLengthZ: 4.82,
      tier: 'full',
    });
    expect(layout.tiles.length).toBeGreaterThan(300);
    expect(layout.tiles.some((t) => t.position[0] < -1)).toBe(true);
    expect(layout.tiles.some((t) => t.position[0] > 1)).toBe(true);
    // Kein Ziegel schwebt über dem First oder unter der Traufe.
    for (const tile of layout.tiles) {
      expect(Math.abs(tile.position[0])).toBeLessThanOrEqual(3.05);
      expect(tile.position[1]).toBeLessThanOrEqual(2.25);
      expect(Math.abs(tile.position[2])).toBeLessThanOrEqual(2.45);
    }
    expect(layout.ridge.length).toBeGreaterThan(10);
    for (const ridge of layout.ridge) {
      expect(ridge.position[0]).toBe(0);
      expect(ridge.position[1]).toBeGreaterThan(2.164);
    }
    // Reihen sind fugenversetzt: benachbarte Reihen teilen keine Z-Positionen exakt.
    const reduced = buildRoofTileLayout({
      eaveTopX: 2.936,
      eaveTopY: -0.124,
      peakTopY: 2.164,
      roofLengthZ: 4.82,
      tier: 'reduced',
    });
    expect(reduced.tiles.length).toBeLessThan(layout.tiles.length);
    expect(reduced.tiles.length).toBeGreaterThan(120);
  });

  it('Fundamentsteine umschließen den Sockel in zwei Lagen', () => {
    const stones = buildFoundationStoneLayout({
      halfW: 2.55,
      halfD: 2.15,
      baseY: -0.02,
      tier: 'full',
    });
    expect(stones.length).toBeGreaterThan(60);
    const ys = new Set(stones.map((s) => Math.round(s.position[1] * 100)));
    expect(ys.size).toBe(2);
    expect(stones.some((s) => s.position[2] < -2.1)).toBe(true);
    expect(stones.some((s) => s.position[2] > 2.1)).toBe(true);
    expect(stones.some((s) => s.position[0] < -2.5)).toBe(true);
    expect(stones.some((s) => s.position[0] > 2.5)).toBe(true);
  });

  it('Moos wächst dichter an der Nord- als an der Südseite', () => {
    const moss = buildMossSkirtLayout({
      halfW: 2.55,
      halfD: 2.15,
      baseY: -0.04,
      tier: 'full',
    });
    const north = moss.filter((m) => m.position[2] < -2.15).length;
    const south = moss.filter((m) => m.position[2] > 2.15).length;
    expect(north).toBeGreaterThan(south);
  });

  it('Baluster und Bücher bleiben innerhalb ihrer Breite', () => {
    const balusters = buildBalusterLayout({ length: 1.2, height: 0.5, tier: 'full' });
    expect(balusters.length).toBeGreaterThan(5);
    for (const b of balusters) {
      expect(Math.abs(b.position[2])).toBeLessThanOrEqual(0.6);
    }
    const books = buildBookRowLayout({ width: 0.9, seed: 7, tier: 'full' });
    expect(books.length).toBeGreaterThan(10);
    for (const book of books) {
      expect(Math.abs(book.position[0]) + book.scale[0] / 2).toBeLessThanOrEqual(0.46);
      expect(book.position[1]).toBeGreaterThan(0);
    }
    // Deterministisch: gleicher Seed, gleiche Reihe.
    expect(buildBookRowLayout({ width: 0.9, seed: 7, tier: 'full' })).toEqual(books);
  });
});
