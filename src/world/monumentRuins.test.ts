import { describe, expect, it } from 'vitest';
import type { AreaId } from '../storage/saveSchema';
import { ARCHAEOLOGY_SITES } from './archaeology';
import {
  getMonumentColliders,
  getMonumentVariant,
  getRuinWeathering,
  MEMORY_FOREST_RUIN,
  MONUMENT_LOCAL_COLLIDERS,
  MONUMENT_VARIANTS,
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

describe('Monument-Varianten (Punkt 5)', () => {
  it('mindestens 4 echte Bauformen, alle 5 kommen über die Welten vor', () => {
    expect(MONUMENT_VARIANTS.length).toBeGreaterThanOrEqual(4);
    const used = LANDMARKS.map(([area, x, z]) => getMonumentVariant(area, x, z));
    expect(new Set(used).size).toBe(MONUMENT_VARIANTS.length);
    // Keine Form dominiert (nicht „immer gleich“).
    for (const variant of MONUMENT_VARIANTS) {
      expect(used.filter((v) => v === variant).length).toBeLessThanOrEqual(3);
    }
  });

  it('Auswahl ist deterministisch je Standort/Seed', () => {
    for (const [area, x, z] of LANDMARKS) {
      expect(getMonumentVariant(area, x, z)).toBe(getMonumentVariant(area, x, z));
      // Kleine Layout-Korrekturen kippen die Form nicht.
      expect(getMonumentVariant(area, x + 0.1, z - 0.1)).toBe(
        getMonumentVariant(area, x, z),
      );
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

describe('Ruinen-Varianten (Punkt 9)', () => {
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
    for (const p of profiles) {
      expect(p.scale).toBeGreaterThan(0.8);
      expect(p.scale).toBeLessThan(1.25);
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
  });
});
