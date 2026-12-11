import { describe, expect, it } from 'vitest';
import type { AreaId } from '../storage/saveSchema';
import { ARCHAEOLOGY_SITES } from './archaeology';
import {
  AMBIENT_RUIN_MATERIALS,
  getMonumentColliders,
  getMonumentScale,
  getMonumentVariant,
  getPavilionScale,
  getRuinWeathering,
  MEMORY_FOREST_RUIN,
  MONUMENT_LOCAL_COLLIDERS,
  MONUMENT_STYLES,
  MONUMENT_VARIANTS,
  MONUMENT_VARIANT_BY_AREA,
  PAVILION_SCALE_BY_AREA,
  SECRET_GROVE_RUINS,
  SUNLIT_GLADE_WALLS,
} from './monumentRuins';

// Standorte der Fern-Monumente (OuterWorldScenery.getOuterLandmarkSetup)
const LANDMARKS: Array<[AreaId, number, number]> = [
  ['first-meadow', 24.5, -26.5],
  ['memory-forest', -27.0, -22.0],
  ['evening-field', 25.0, 24.0],
  ['star-garden', 22.0, -24.0],
  ['greenhouse', -16.5, 18.5],
  ['treehouse', 24.0, 22.5],
  ['secret-grove', 23.0, -24.5],
  ['sunlit-glade', -25.0, 21.5],
  ['whispering-brook', -25.5, -22.0],
];

describe('Monument-Varianten (Punkt 11)', () => {
  it('alle 5 Bauformen kommen vor, keine mehr als zweimal (kein Hash-3×-Steinkreis)', () => {
    expect(MONUMENT_VARIANTS.length).toBeGreaterThanOrEqual(4);
    const used = LANDMARKS.map(([area, x, z]) => getMonumentVariant(area, x, z));
    expect(new Set(used).size).toBe(MONUMENT_VARIANTS.length);
    for (const variant of MONUMENT_VARIANTS) {
      expect(used.filter((v) => v === variant).length).toBeLessThanOrEqual(2);
    }
    // Zuordnung deckt alle 9 Welten ab.
    expect(Object.keys(MONUMENT_VARIANT_BY_AREA)).toHaveLength(9);
  });

  it('Auswahl ist standortfest je Welt (Koordinaten kippen die Form nicht)', () => {
    for (const [area, x, z] of LANDMARKS) {
      expect(getMonumentVariant(area, x, z)).toBe(MONUMENT_VARIANT_BY_AREA[area]);
      expect(getMonumentVariant(area, x + 5, z - 5)).toBe(
        getMonumentVariant(area, x, z),
      );
    }
  });

  it('Fern-Größe: Monumente sind Landmarken, Wiederholungen unterscheiden sich', () => {
    const scales = LANDMARKS.map(([area]) => getMonumentScale(area));
    for (const s of scales) {
      expect(s).toBeGreaterThanOrEqual(1.5);
      expect(s).toBeLessThanOrEqual(2.1);
    }
    expect(new Set(scales).size).toBeGreaterThanOrEqual(7);
    // Gleiche Bauform, andere Größe (z. B. beide Steinkreise).
    const circles = LANDMARKS.filter(
      ([area]) => getMonumentVariant(area) === 'stone-circle',
    ).map(([area]) => getMonumentScale(area));
    expect(new Set(circles).size).toBe(circles.length);
    // Collider folgen der Skala.
    const [left] = getMonumentColliders('ruin-arch', 0, 0, 0, 2);
    expect(Math.abs(left.x)).toBeCloseTo(2.9);
    expect(left.radius).toBeCloseTo(0.76);
  });

  it('jede Bauform hat eigenes Material/Moos/Akzent', () => {
    const styles = MONUMENT_VARIANTS.map((v) => MONUMENT_STYLES[v]);
    expect(new Set(styles.map((s) => s.stoneTint)).size).toBe(5);
    expect(new Set(styles.map((s) => s.mossTint)).size).toBe(5);
    expect(new Set(styles.map((s) => s.accentTint)).size).toBe(5);
  });

  it('Pavillon-Größe variiert je Welt statt identischer Fern-Kulisse', () => {
    const scales = Object.values(PAVILION_SCALE_BY_AREA);
    expect(scales).toHaveLength(9);
    expect(new Set(scales).size).toBeGreaterThanOrEqual(7);
    for (const [area] of LANDMARKS) {
      expect(getPavilionScale(area)).toBe(PAVILION_SCALE_BY_AREA[area]);
    }
  });

  it('Kollisionen je Variante: Steinkreis-Mitte und Bogenöffnung frei', () => {
    const circle = getMonumentColliders('stone-circle', 10, 10, 0);
    expect(circle.length).toBe(8);
    for (const c of circle) {
      expect(Math.hypot(c.x - 10, c.z - 10)).toBeGreaterThan(1.2);
    }
    const arch = getMonumentColliders('ruin-arch', 0, 0, 0);
    expect(arch).toHaveLength(2);
    expect(Math.abs(arch[0].x)).toBeCloseTo(1.45);
    // Obelisk/Brunnen/Statue blockieren die Mitte.
    for (const variant of ['obelisk', 'fountain-columns', 'guardian-statue'] as const) {
      const colliders = getMonumentColliders(variant, 0, 0, 0.7);
      expect(colliders.some((c) => Math.hypot(c.x, c.z) < 0.01)).toBe(true);
      expect(colliders.every((c) => c.radius > 0 && c.height > 0)).toBe(true);
    }
  });

  it('Rotation transformiert Collider wie die Render-Gruppe', () => {
    const [left] = getMonumentColliders('ruin-arch', 5, 5, Math.PI / 2);
    // Lokales (-1.45, 0) bei rotY=90° -> Welt (5, 5+1.45)
    expect(left.x).toBeCloseTo(5);
    expect(left.z).toBeCloseTo(6.45);
    expect(MONUMENT_LOCAL_COLLIDERS['fountain-columns']).toHaveLength(5);
  });
});

describe('Ruinen-Varianten (Punkt 12)', () => {
  it('jeder Archäologie-Fundort hat einen eigenen Entwurf', () => {
    const designs = ARCHAEOLOGY_SITES.map((s) => s.design);
    expect(designs.length).toBeGreaterThanOrEqual(4);
    expect(new Set(designs).size).toBe(designs.length);
  });

  it('Verwitterung/Material/Größe unterscheiden sich je Entwurf', () => {
    const profiles = ARCHAEOLOGY_SITES.map((s) =>
      getRuinWeathering(s.design, s.id),
    );
    expect(new Set(profiles.map((p) => p.tint)).size).toBeGreaterThanOrEqual(6);
    expect(new Set(profiles.map((p) => p.moss)).size).toBeGreaterThanOrEqual(6);
    // Größen spreizen sichtbar (kleine Tontafel vs. großer Torbogen).
    const scales = profiles.map((p) => p.scale);
    expect(Math.max(...scales) - Math.min(...scales)).toBeGreaterThan(0.3);
    // Boden-Einpassung: nicht mehr alle auf denselben Platten.
    expect(new Set(profiles.map((p) => p.baseKind)).size).toBeGreaterThanOrEqual(5);
    expect(profiles.filter((p) => p.baseKind === 'slabs')).toHaveLength(1);
    // Trümmermenge folgt der Verwitterung.
    expect(new Set(profiles.map((p) => p.rubbleCount)).size).toBeGreaterThanOrEqual(4);
    for (const p of profiles) {
      expect(p.scale).toBeGreaterThan(0.8);
      expect(p.scale).toBeLessThan(1.35);
      expect(p.moss).toBeGreaterThanOrEqual(0);
      expect(p.moss).toBeLessThanOrEqual(1);
    }
    // Deterministisch
    const site = ARCHAEOLOGY_SITES[0];
    expect(getRuinWeathering(site.design, site.id)).toEqual(
      getRuinWeathering(site.design, site.id),
    );
  });

  it('Ambient-Ruinen sind paarweise verschieden gebaut', () => {
    expect(MEMORY_FOREST_RUIN.brokenPierHeight).toBeLessThan(
      MEMORY_FOREST_RUIN.tallPierHeight,
    );
    expect(SECRET_GROVE_RUINS[0].kind).not.toBe(SECRET_GROVE_RUINS[1].kind);
    expect(SECRET_GROVE_RUINS[0].height).not.toBe(SECRET_GROVE_RUINS[1].height);
    expect(SUNLIT_GLADE_WALLS[0].kind).not.toBe(SUNLIT_GLADE_WALLS[1].kind);
    expect(SUNLIT_GLADE_WALLS[0].height).not.toBe(SUNLIT_GLADE_WALLS[1].height);
    // Ambient-Materialien: kein Einheitsgrau mehr.
    const mats = AMBIENT_RUIN_MATERIALS;
    expect(mats.secretGroveColumn.stone).not.toBe(mats.secretGroveNichePier.stone);
    expect(mats.memoryForestGate.stone).not.toBe(mats.secretGroveColumn.stone);
    expect(mats.sunlitCopedWall[0]).not.toBe(mats.sunlitCollapsedWall[0]);
  });
});

describe('Monument-/Ruinen-Material je Bauform (Paket D Texturen)', () => {
  it('jede Monument-Bauform hat eine eigene Steinart (nicht nur Tönung)', () => {
    const surfaces = MONUMENT_VARIANTS.map((v) => MONUMENT_STYLES[v].surface);
    expect(new Set(surfaces).size).toBe(MONUMENT_VARIANTS.length);
    expect(MONUMENT_STYLES.obelisk.surface).toBe('sandstone');
    expect(MONUMENT_STYLES['stone-circle'].surface).toBe('granite');
    expect(MONUMENT_STYLES['fountain-columns'].surface).toBe('marble');
    // Marmor polierter als verwitterter Bogenstein.
    expect(MONUMENT_STYLES['fountain-columns'].roughness).toBeLessThan(
      MONUMENT_STYLES['ruin-arch'].roughness,
    );
    for (const variant of MONUMENT_VARIANTS) {
      expect(MONUMENT_STYLES[variant].weathering).toBeGreaterThanOrEqual(0);
      expect(MONUMENT_STYLES[variant].weathering).toBeLessThanOrEqual(1);
    }
  });

  it('Ruinen-Entwürfe haben materialgerechte Oberflächen', () => {
    expect(getRuinWeathering('slate-calendar', 'site-a').surface).toBe('slate');
    expect(getRuinWeathering('clay-lectern', 'site-a').surface).toBe('terracotta');
    expect(getRuinWeathering('birch-arch', 'site-a').surface).toBe('birch-bark');
    expect(getRuinWeathering('star-mosaic', 'site-a').accentSurface).toBe('ceramic');
    const designs = [
      'rose-column', 'sunken-gateway', 'slate-calendar', 'star-mosaic',
      'clay-lectern', 'stele-figure', 'birch-arch', 'spiral-mosaic',
    ] as const;
    const surfaces = designs.map((d) => getRuinWeathering(d, 'site-a').surface);
    expect(new Set(surfaces).size).toBeGreaterThanOrEqual(6);
  });

  it('Ambient-Ruinen unterscheiden Basalt/Kalkstein/Schiefer', () => {
    expect(AMBIENT_RUIN_MATERIALS.memoryForestGate.surface).toBe('granite');
    expect(AMBIENT_RUIN_MATERIALS.secretGroveColumn.surface).toBe('limestone');
    expect(AMBIENT_RUIN_MATERIALS.secretGroveNichePier.surface).toBe('slate');
  });
});
