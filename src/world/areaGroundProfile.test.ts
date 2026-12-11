import { describe, expect, it } from 'vitest';
import {
  AREA_GROUND_PROFILES,
  buildTerrainShaderChunks,
  getAreaGroundProfile,
  groundTextureRepeat,
} from './areaGroundProfile';
import { GARDEN_AREAS_LIST } from './areasCatalog';

describe('areaGroundProfile (Paket E)', () => {
  it('has a profile for every area', () => {
    for (const area of GARDEN_AREAS_LIST) {
      expect(AREA_GROUND_PROFILES[area.id]).toBeDefined();
      expect(getAreaGroundProfile(area.id).identity.length).toBeGreaterThan(0);
    }
  });

  it('does not use meadow texture everywhere (world identity)', () => {
    const kinds = new Set(
      Object.values(AREA_GROUND_PROFILES).map((p) => p.textureKind),
    );
    expect(kinds.size).toBeGreaterThanOrEqual(7);
    // Sternengarten/Gewächshaus waren texturseitig Wiese.
    expect(AREA_GROUND_PROFILES['star-garden'].textureKind).toBe('slate');
    expect(AREA_GROUND_PROFILES.greenhouse.textureKind).toBe('wet-earth');
    expect(AREA_GROUND_PROFILES['memory-forest'].textureKind).toBe('leaf-litter');
    expect(AREA_GROUND_PROFILES['evening-field'].textureKind).toBe('dry-grass');
    expect(AREA_GROUND_PROFILES['whispering-brook'].textureKind).toBe('brook-bank');
  });

  it('keeps tile size in a plausible world scale (no stretched/mushy ground)', () => {
    for (const profile of Object.values(AREA_GROUND_PROFILES)) {
      expect(profile.tileMeters).toBeGreaterThanOrEqual(3.5);
      expect(profile.tileMeters).toBeLessThanOrEqual(7.5);
      const repeat = groundTextureRepeat(profile, 210);
      expect(repeat).toBeGreaterThanOrEqual(28);
      expect(repeat).toBeLessThanOrEqual(60);
      // Effektive Kachelgröße bleibt nahe am Zielmaß.
      expect(Math.abs(210 / repeat - profile.tileMeters)).toBeLessThan(0.35);
    }
  });

  it('keeps first-meadow ground unchanged (meadow, 40x40)', () => {
    const profile = AREA_GROUND_PROFILES['first-meadow'];
    expect(profile.textureKind).toBe('meadow');
    expect(groundTextureRepeat(profile, 210)).toBe(40);
    expect(profile.mossAccent).toBe(1);
    expect(profile.cloverAccent).toBe(1);
  });

  it('accents and material values stay in sane ranges', () => {
    for (const profile of Object.values(AREA_GROUND_PROFILES)) {
      for (const accent of [
        profile.mossAccent,
        profile.cloverAccent,
        profile.earthAccent,
      ]) {
        expect(accent).toBeGreaterThanOrEqual(0);
        expect(accent).toBeLessThanOrEqual(1);
      }
      expect(profile.normalScale).toBeGreaterThan(0.3);
      expect(profile.normalScale).toBeLessThanOrEqual(0.85);
      // Roughness-Skalar nahe 1: die Map deckt jetzt den vollen
      // Bereich ab, ein kleiner Skalar würde alles glänzend machen.
      expect(profile.roughness).toBeGreaterThanOrEqual(0.9);
      expect(profile.roughness).toBeLessThanOrEqual(1);
    }
    // Keine Klee-Akzente auf der Steinterrasse.
    expect(AREA_GROUND_PROFILES['star-garden'].cloverAccent).toBe(0);
  });
});

describe('areaGroundProfile uniqueness + shader (Paket A)', () => {
  it('every world has a unique material profile tuple', () => {
    const tuples = Object.values(AREA_GROUND_PROFILES).map((p) =>
      [
        p.textureKind,
        p.tileMeters,
        p.normalScale,
        p.mossAccent,
        p.cloverAccent,
        p.earthAccent,
        p.slopeStrength,
        p.wetGloss,
        p.detailTileMeters,
      ].join('|'),
    );
    expect(new Set(tuples).size).toBe(tuples.length);
    expect(tuples.length).toBe(9);
  });

  it('accent tints and shader parameters stay in range', () => {
    for (const profile of Object.values(AREA_GROUND_PROFILES)) {
      for (const tint of [
        profile.mossTint,
        profile.cloverTint,
        profile.earthTint,
        profile.slopeTint,
      ]) {
        for (const channel of tint) {
          expect(channel).toBeGreaterThan(0);
          expect(channel).toBeLessThanOrEqual(1);
        }
      }
      expect(profile.slopeStrength).toBeGreaterThan(0);
      expect(profile.slopeStrength).toBeLessThanOrEqual(1);
      expect(profile.wetGloss).toBeGreaterThanOrEqual(0);
      expect(profile.wetGloss).toBeLessThanOrEqual(1);
      expect(profile.detailBlend).toBeGreaterThan(0);
      expect(profile.detailBlend).toBeLessThanOrEqual(0.6);
      // Detail-Kachel deutlich größer als Grundkachel (Anti-Stempel).
      expect(profile.detailTileMeters).toBeGreaterThan(profile.tileMeters * 1.8);
    }
    // Trockenes Feld glänzt kaum, Gewächshaus/Bach am stärksten.
    expect(AREA_GROUND_PROFILES['evening-field'].wetGloss).toBeLessThan(
      AREA_GROUND_PROFILES.greenhouse.wetGloss,
    );
  });

  it('shader chunks carry per-world tints, slope, wet gloss, detail', () => {
    const chunks = buildTerrainShaderChunks(AREA_GROUND_PROFILES['memory-forest']);
    expect(chunks.vertexCommon).toContain('vTerrainWorldNormal');
    expect(chunks.fragmentColor).toContain('slopeMask');
    expect(chunks.fragmentColor).toContain('detailAlbedo');
    expect(chunks.fragmentColor).toContain('dampHollow');
    expect(chunks.fragmentRoughness).toContain('roughnessFactor');
    expect(chunks.fragmentRoughness).toContain('dampHollow');
    // Weltfarben sind eingebettet, nicht global konstant.
    const star = buildTerrainShaderChunks(AREA_GROUND_PROFILES['star-garden']);
    expect(star.fragmentColor).not.toBe(chunks.fragmentColor);
  });
});
