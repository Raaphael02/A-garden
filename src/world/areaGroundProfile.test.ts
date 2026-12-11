import { describe, expect, it } from 'vitest';
import {
  AREA_GROUND_PROFILES,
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
    expect(kinds.size).toBeGreaterThanOrEqual(4);
    // Sternengarten/Gewächshaus waren texturseitig Wiese.
    expect(AREA_GROUND_PROFILES['star-garden'].textureKind).toBe('slate');
    expect(AREA_GROUND_PROFILES.greenhouse.textureKind).toBe('earth');
    expect(AREA_GROUND_PROFILES['memory-forest'].textureKind).toBe('moss');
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
      expect(profile.roughness).toBeGreaterThanOrEqual(0.8);
      expect(profile.roughness).toBeLessThanOrEqual(1);
    }
    // Keine Klee-Akzente auf der Steinterrasse.
    expect(AREA_GROUND_PROFILES['star-garden'].cloverAccent).toBe(0);
  });
});
