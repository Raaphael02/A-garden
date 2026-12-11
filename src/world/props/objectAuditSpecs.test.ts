import { describe, expect, it } from 'vitest';
import {
  BRASS_LANTERN_GLASS_PROFILE,
  ORCHID_BOWL_PROFILE,
  SAUCER_PROFILE,
  TABLE_PEDESTAL_PROFILE,
  TEACUP_PROFILE,
  TEAPOT_PROFILE,
  WATERING_CAN_PROFILE,
  buildGatherLayout,
  buildSlattedBenchSpec,
  buildWickerBasketSpec,
  footingForGroundRelY,
  localToWorldXZ,
  type GatherKind,
  type LatheProfile,
} from './objectAuditSpecs';
import { SEAT_SURFACE_Y, getSitRootYForSurface } from '../placementGeometry';

describe('Paket D Objekt-Audit: Lattenbank', () => {
  const bench = buildSlattedBenchSpec({
    length: 1.4,
    depth: 0.44,
    seatTopY: SEAT_SURFACE_Y.expandedBench,
    withBackrest: true,
  });

  it('Sitzlatten-Oberkante entspricht exakt der Sitzfläche des Alt-Modells', () => {
    const slats = bench.parts.filter((p) => p.role === 'seat-slat');
    expect(slats.length).toBeGreaterThanOrEqual(3);
    for (const slat of slats) {
      expect(slat.pos[1] + slat.size[1] / 2).toBeCloseTo(
        SEAT_SURFACE_Y.expandedBench,
        6,
      );
    }
    // Sitzpunkt-Ableitung bleibt damit unverändert gültig
    expect(getSitRootYForSurface(bench.seatTopY)).toBeCloseTo(
      SEAT_SURFACE_Y.expandedBench - 0.105,
      6,
    );
  });

  it('Rückenlehne hängt an Pfosten vom Boden bis über die oberste Latte (Alt-Lehne schwebte)', () => {
    const posts = bench.parts.filter((p) => p.role === 'back-post');
    const backSlats = bench.parts.filter((p) => p.role === 'back-slat');
    expect(posts).toHaveLength(2);
    expect(backSlats.length).toBeGreaterThanOrEqual(2);
    const topSlatTop = Math.max(
      ...backSlats.map((p) => p.pos[1] + p.size[1] / 2),
    );
    for (const post of posts) {
      expect(post.pos[1] - post.size[1] / 2).toBeLessThanOrEqual(0.01);
      expect(post.pos[1] + post.size[1] / 2).toBeGreaterThanOrEqual(topSlatTop);
    }
    // Jede Rückenlatte überlappt in Y mit den Pfosten (Befestigung)
    for (const slat of backSlats) {
      const overlapsPost = posts.some(
        (post) =>
          slat.pos[1] - slat.size[1] / 2 < post.pos[1] + post.size[1] / 2 &&
          slat.pos[1] + slat.size[1] / 2 > post.pos[1] - post.size[1] / 2,
      );
      expect(overlapsPost).toBe(true);
    }
  });

  it('Armlehnen sind abgestützt und Beine erreichen den Boden', () => {
    const armrests = bench.parts.filter((p) => p.role === 'armrest');
    expect(armrests).toHaveLength(2);
    const legs = bench.parts.filter((p) => p.role === 'leg');
    expect(legs.length).toBeGreaterThanOrEqual(4);
    const groundLegs = legs.filter((p) => p.pos[1] - p.size[1] / 2 <= 0.03);
    expect(groundLegs.length).toBeGreaterThanOrEqual(4);
    expect(bench.legFootprints).toHaveLength(4);
  });

  it('rücklehnenlose Varianten (Tee-/Talblick-Bank) halten ihre Sitzhöhe', () => {
    for (const seatTopY of [SEAT_SURFACE_Y.teaBench, SEAT_SURFACE_Y.overlookBench]) {
      const spec = buildSlattedBenchSpec({
        length: 1.05,
        depth: 0.38,
        seatTopY,
        withBackrest: false,
      });
      expect(spec.parts.some((p) => p.role === 'back-slat')).toBe(false);
      for (const slat of spec.parts.filter((p) => p.role === 'seat-slat')) {
        expect(slat.pos[1] + slat.size[1] / 2).toBeCloseTo(seatTopY, 6);
      }
    }
  });
});

describe('Paket D Objekt-Audit: Terrain-Fundamente', () => {
  it('Pad reicht unter schwebendem Bein bis ins Gelände', () => {
    // Flüsterbach-Bank: tiefstes Bein 13,8 cm über Gelände
    const footing = footingForGroundRelY(-0.138);
    expect(footing.bottomY).toBeLessThan(-0.138);
    expect(footing.height).toBeGreaterThan(0.2);
  });

  it('kein sichtbares Pad, wenn das Bein schon im Boden steht', () => {
    const footing = footingForGroundRelY(0.13);
    expect(footing.bottomY).toBe(0);
    expect(footing.height).toBeLessThanOrEqual(0.03);
  });

  it('localToWorldXZ folgt der three.js-Y-Rotation', () => {
    const p = localToWorldXZ(10, 20, Math.PI / 2, 1, 0);
    expect(p.x).toBeCloseTo(10, 6);
    expect(p.z).toBeCloseTo(19, 6);
    const q = localToWorldXZ(10, 20, 0, 1, 2);
    expect(q).toEqual({ x: 11, z: 22 });
  });
});

describe('Paket D Objekt-Audit: Lathe-Profile', () => {
  const profiles: Array<[string, LatheProfile, number]> = [
    ['Teekanne', TEAPOT_PROFILE, 0.17],
    ['Tasse', TEACUP_PROFILE, 0.065],
    ['Untertasse', SAUCER_PROFILE, 0.014],
    ['Gießkanne', WATERING_CAN_PROFILE, 0.24],
    ['Laternen-Glas', BRASS_LANTERN_GLASS_PROFILE, 0.19],
    ['Orchideen-Schale', ORCHID_BOWL_PROFILE, 0.13],
    ['Tischfuß', TABLE_PEDESTAL_PROFILE, 0.66],
  ];
  it.each(profiles)('%s: Radius ≥ 0, Höhe wie Alt-Modell, kein NaN', (_name, profile, height) => {
    for (const [r, y] of profile) {
      expect(Number.isFinite(r)).toBe(true);
      expect(Number.isFinite(y)).toBe(true);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(y).toBeGreaterThanOrEqual(0);
    }
    expect(Math.max(...profile.map(([, y]) => y))).toBeCloseTo(height, 2);
  });
});

describe('Paket D Objekt-Audit: Geflochtener Korb', () => {
  it('Bänder verjüngen sich zum Boden, Staken auf dem Umfang', () => {
    const basket = buildWickerBasketSpec(0.44, 0.3, 0.24);
    expect(basket.bands.length).toBeGreaterThanOrEqual(4);
    expect(basket.bands[0][1]).toBeLessThan(basket.bands[basket.bands.length - 1][1]);
    expect(basket.bands[basket.bands.length - 1][1]).toBeCloseTo(0.22, 6);
    for (const [x, z] of basket.stakes) {
      expect(Math.abs(x)).toBeLessThanOrEqual(0.22 + 1e-9);
      expect(Math.abs(z)).toBeLessThanOrEqual(0.15 + 1e-9);
    }
  });
});

describe('Paket D Objekt-Audit: Sammelstellen-Layouts', () => {
  const kinds: GatherKind[] = [
    'clover',
    'forest-herb',
    'lavender',
    'glow-berries',
    'chamomile',
    'brook-mint',
    'orchid-bowl',
  ];
  it.each(kinds)('%s: Pflanzen im Fußabdruck des Alt-Topfs', (kind) => {
    const layout = buildGatherLayout(kind);
    expect(layout.plants.length).toBeGreaterThanOrEqual(3);
    for (const [x, z] of layout.plants) {
      expect(Math.hypot(x, z)).toBeLessThanOrEqual(layout.bedRadius);
    }
    for (const [x, y, z] of layout.yieldPoints) {
      expect(Math.hypot(x, z)).toBeLessThanOrEqual(layout.bedRadius + 0.05);
      expect(y).toBeGreaterThan(0.1);
    }
  });

  it('Arten sind unterscheidbar (kein Einheits-Layout mehr)', () => {
    const signatures = kinds.map((kind) =>
      JSON.stringify(buildGatherLayout(kind).plants),
    );
    expect(new Set(signatures).size).toBe(kinds.length);
  });
});
