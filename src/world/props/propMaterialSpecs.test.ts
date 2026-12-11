import { describe, expect, it } from 'vitest';
import {
  LANTERN_LIGHT_BUDGET,
  LANTERN_WARM_COLORS,
  PROP_EMISSIVE_BUDGET,
  PROP_REPEAT_STEPS,
  PROP_SURFACES,
  WORLD_PROP_STYLES,
  applyWeathering,
  clampLanternLight,
  clampPropEmissive,
  cylinderRepeatForSize,
  fieldRange,
  generateSpeckleField,
  generateWeaveHeightField,
  getWorldPropStyle,
  propRoughnessScalar,
  propTexelDensity,
  snapPropRepeat,
  textureRepeatForSize,
  type PropSurfaceKind,
} from './propMaterialSpecs';
import { PROCEDURAL_SURFACE_CATALOG } from '../proceduralTextures';

const SURFACES = Object.keys(PROP_SURFACES) as PropSurfaceKind[];

describe('PROP_SURFACES PBR-Parameter', () => {
  it('alle Werte liegen in gültigen PBR-Bereichen', () => {
    for (const surface of SURFACES) {
      const spec = PROP_SURFACES[surface];
      expect(spec.roughness, surface).toBeGreaterThanOrEqual(0.05);
      expect(spec.roughness, surface).toBeLessThanOrEqual(0.98);
      expect(spec.metalness, surface).toBeGreaterThanOrEqual(0);
      expect(spec.metalness, surface).toBeLessThanOrEqual(1);
      expect(spec.normalScale, surface).toBeGreaterThanOrEqual(0);
      expect(spec.normalScale, surface).toBeLessThanOrEqual(0.85);
      expect(spec.aoMapIntensity, surface).toBeLessThanOrEqual(0.65);
      expect(spec.tileMeters, surface).toBeGreaterThan(0);
    }
  });

  it('Metalle sind metallisch und nutzen keine Albedo-Map (Farbe trägt)', () => {
    for (const metal of ['iron', 'steel', 'brass', 'bronze', 'copper', 'gold'] as const) {
      expect(PROP_SURFACES[metal].metalness).toBeGreaterThanOrEqual(0.85);
      expect(PROP_SURFACES[metal].useAlbedoMap).toBe(false);
      expect(PROP_SURFACES[metal].procedural).toBe('metal');
    }
    // Messing polierter als Eisen, Gold am glattesten (Teleskop-Optik).
    expect(PROP_SURFACES.brass.roughness).toBeLessThan(PROP_SURFACES.iron.roughness);
    expect(PROP_SURFACES.gold.roughness).toBeLessThan(PROP_SURFACES.brass.roughness);
  });

  it('Nicht-Metalle sind dielektrisch', () => {
    for (const surface of SURFACES) {
      if (['iron', 'steel', 'brass', 'bronze', 'copper', 'gold'].includes(surface)) continue;
      expect(PROP_SURFACES[surface].metalness, surface).toBe(0);
    }
  });

  it('Stoff/Keramik/Pergament nutzen echte Texturen statt Plaster-Ersatz', () => {
    // Integration: Paket A liefert jetzt echtes 'fabric' (Leinen);
    // Seil/Weide behalten die eigene Flecht-Webtextur.
    expect(PROP_SURFACES.fabric.procedural).toBe('fabric');
    expect(PROP_SURFACES.fabric.ownTexture).toBeNull();
    expect(PROP_SURFACES.rope.ownTexture).toBe('weave');
    expect(PROP_SURFACES.wicker.ownTexture).toBe('weave');
    expect(PROP_SURFACES.ceramic.ownTexture).toBe('ceramic');
    expect(PROP_SURFACES.parchment.ownTexture).toBe('parchment');
    expect(PROP_SURFACES.fabric.sheen).toBeGreaterThan(0);
    expect(PROP_SURFACES.ceramic.clearcoat).toBeGreaterThan(0.5);
  });

  it('Roughness-Skalar ist auf das Map-Mittel normiert (Paket A)', () => {
    // Eisen-Ziel 0,52 bei Map-Mittel 0,43 => Skalar > 1, damit der
    // Zielwert im Mittel gilt statt 0,52 × Map (zu glänzend).
    expect(propRoughnessScalar('iron', 0.52)).toBeCloseTo(0.52 / 0.43, 5);
    expect(propRoughnessScalar('wood-oak', 0.79)).toBeCloseTo(1, 5);
    expect(propRoughnessScalar('glass', 0.06)).toBeCloseTo(0.06, 5);
  });

  it('Texeldichte bleibt über der Matsch-Schwelle (≥150 px/m)', () => {
    for (const surface of SURFACES) {
      const density = propTexelDensity(surface);
      if (density === Infinity) continue; // Glas/Kristall ohne Textur
      expect(density, surface).toBeGreaterThanOrEqual(150);
    }
  });

  it('textureSizePx ist die echte Katalog-Größe (Paket C)', () => {
    for (const surface of SURFACES) {
      const spec = PROP_SURFACES[surface];
      if (!spec.procedural) continue;
      expect(spec.textureSizePx, surface).toBe(
        PROCEDURAL_SURFACE_CATALOG[spec.procedural].desktopSize,
      );
    }
  });
});

describe('maßstäbliche Wiederholungen', () => {
  it('snapPropRepeat rastert auf das Cache-freundliche Raster', () => {
    expect(snapPropRepeat(0.1)).toBe(0.5);
    expect(snapPropRepeat(1.2)).toBe(1);
    expect(snapPropRepeat(2.6)).toBe(3);
    expect(snapPropRepeat(100)).toBe(8);
    expect(snapPropRepeat(Number.NaN)).toBe(1);
    for (const v of [0.7, 1.4, 2.2, 3.5, 5, 7]) {
      expect(PROP_REPEAT_STEPS).toContain(snapPropRepeat(v) as never);
    }
  });

  it('große Bauteile bekommen mehr Wiederholungen als kleine (keine Streckung)', () => {
    const bench = textureRepeatForSize('wood-oak', 1.8, 0.45);
    const monument = textureRepeatForSize('granite', 3.2, 3.2);
    const sign = textureRepeatForSize('wood-oak', 0.5, 0.3);
    expect(bench[0]).toBeGreaterThan(sign[0]);
    expect(monument[0]).toBeGreaterThanOrEqual(2);
    // Stein-Kachel 1,6 m: 3,2-m-Monument ⇒ 2 Wiederholungen.
    expect(monument).toEqual([2, 2]);
  });

  it('Zylinder-Wiederholung ist umfangseitig ganzzahlig (keine Naht)', () => {
    for (const radius of [0.05, 0.2, 0.5, 1, 2]) {
      const [around] = cylinderRepeatForSize('wood-oak', radius, 1);
      expect(Number.isInteger(around)).toBe(true);
      expect(around).toBeGreaterThanOrEqual(1);
      expect(around).toBeLessThanOrEqual(8);
    }
  });
});

describe('Emissive-/Licht-Budgets', () => {
  it('kein Budget erlaubt Überstrahlen (>1,1)', () => {
    for (const [kind, budget] of Object.entries(PROP_EMISSIVE_BUDGET)) {
      expect(budget, kind).toBeLessThanOrEqual(1.1);
      expect(budget, kind).toBeGreaterThan(0);
    }
    // Kristalle/Magie dezenter als Flammen.
    expect(PROP_EMISSIVE_BUDGET.crystal).toBeLessThan(PROP_EMISSIVE_BUDGET.flame);
    expect(PROP_EMISSIVE_BUDGET['magic-rune']).toBeLessThan(PROP_EMISSIVE_BUDGET['lantern-glass']);
  });

  it('clampPropEmissive deckelt und behandelt Unsinn', () => {
    expect(clampPropEmissive('crystal', 2)).toBe(PROP_EMISSIVE_BUDGET.crystal);
    expect(clampPropEmissive('lantern-glass', 0.5)).toBe(0.5);
    expect(clampPropEmissive('flame', -1)).toBe(0);
    expect(clampPropEmissive('flame', Number.NaN)).toBe(0);
  });

  it('Laternenfarben sind warm (Rot > Blau), Licht wird gedeckelt', () => {
    for (const hex of Object.values(LANTERN_WARM_COLORS)) {
      const r = parseInt(hex.slice(1, 3), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      expect(r, hex).toBeGreaterThan(b);
    }
    const clamped = clampLanternLight(5, 30);
    expect(clamped.intensity).toBe(LANTERN_LIGHT_BUDGET.maxIntensity);
    expect(clamped.distance).toBe(LANTERN_LIGHT_BUDGET.maxDistance);
    expect(clampLanternLight(0.6, 4)).toEqual({ intensity: 0.6, distance: 4 });
  });
});

describe('Materialstile je Welt', () => {
  it('alle 9 Welten haben eigene Holz-/Stein-/Metallstile', () => {
    const styles = Object.values(WORLD_PROP_STYLES);
    expect(styles).toHaveLength(9);
    const woodColors = new Set(styles.map((s) => s.woodColor));
    const stoneSurfaces = new Set(styles.map((s) => s.stoneSurface));
    const metalSurfaces = new Set(styles.map((s) => s.metalSurface));
    // Keine Einheits-Wiederholung: mindestens 7 Holzfarben,
    // 4 Steinarten, 4 Metallarten über die Welten.
    expect(woodColors.size).toBeGreaterThanOrEqual(7);
    expect(stoneSurfaces.size).toBeGreaterThanOrEqual(4);
    expect(metalSurfaces.size).toBeGreaterThanOrEqual(4);
  });

  it('Verwitterung passt zur Welt (Geheimhain alt, Gewächshaus gepflegt)', () => {
    expect(getWorldPropStyle('secret-grove').weathering).toBeGreaterThan(
      getWorldPropStyle('greenhouse').weathering,
    );
    expect(getWorldPropStyle('star-garden').metalSurface).toBe('brass');
    expect(getWorldPropStyle('whispering-brook').stoneSurface).toBe('slate');
  });

  it('applyWeathering macht rauer/reliefreicher und nimmt Glanz', () => {
    const fresh = applyWeathering('limestone', 0);
    const old = applyWeathering('limestone', 1);
    expect(old.roughness).toBeGreaterThan(fresh.roughness);
    expect(old.normalScale).toBeGreaterThan(fresh.normalScale);
    expect(old.envMapIntensity).toBeLessThan(fresh.envMapIntensity);
    expect(old.roughness).toBeLessThanOrEqual(0.98);
  });
});

describe('eigene Texturfelder', () => {
  it('Webbindung: Wertebereich gültig und periodisch (nahtlos)', () => {
    const size = 96;
    const field = generateWeaveHeightField(size, 24);
    const { min, max } = fieldRange(field);
    expect(min).toBeGreaterThanOrEqual(0);
    expect(max).toBeLessThanOrEqual(1);
    expect(max - min).toBeGreaterThan(0.4); // echtes Relief
    // Kachelbar: Feld mit doppelter Größe/Threads wiederholt sich.
    const big = generateWeaveHeightField(size * 2, 48);
    for (const [x, y] of [[3, 5], [40, 17], [95, 95]] as const) {
      expect(big[y * size * 2 + x]).toBeCloseTo(field[y * size + x], 6);
      expect(big[(y + size) * size * 2 + (x + size)]).toBeCloseTo(field[y * size + x], 6);
    }
  });

  it('Sprenkel-Feld ist deterministisch und kachelbar', () => {
    const a = generateSpeckleField(64, 11, 16);
    const b = generateSpeckleField(64, 11, 16);
    const c = generateSpeckleField(64, 12, 16);
    expect(Array.from(a)).toEqual(Array.from(b));
    expect(Array.from(a)).not.toEqual(Array.from(c));
    const { min, max } = fieldRange(a);
    expect(min).toBeGreaterThanOrEqual(0);
    expect(max).toBeLessThanOrEqual(1);
  });
});
