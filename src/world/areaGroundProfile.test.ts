import { describe, expect, it } from 'vitest';
import {
  AREA_GROUND_PROFILES,
  buildTerrainShaderChunks,
  detailGainFor,
  getAreaGroundProfile,
  groundTextureRepeat,
} from './areaGroundProfile';
import {
  PROCEDURAL_SURFACE_CATALOG,
  resolveProceduralTextureSize,
} from './proceduralTextures';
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
      // Paket C: Kacheln 3,1–3,9 m statt 3,8–7,0 m (Muster waren
      // übergroß, Texeldichte nur 73–135 px/m Desktop).
      expect(profile.tileMeters).toBeGreaterThanOrEqual(3.0);
      expect(profile.tileMeters).toBeLessThanOrEqual(4.0);
      const repeat = groundTextureRepeat(profile, 210);
      expect(repeat).toBeGreaterThanOrEqual(50);
      expect(repeat).toBeLessThanOrEqual(70);
      // Effektive Kachelgröße bleibt nahe am Zielmaß.
      expect(Math.abs(210 / repeat - profile.tileMeters)).toBeLessThan(0.35);
      // Texeldichte der Grundkachel (ohne Detail-Overlay).
      const desktop = resolveProceduralTextureSize(profile.textureKind, {
        isMobile: false,
        isSoftwareGl: false,
      });
      const mobile = resolveProceduralTextureSize(profile.textureKind, {
        isMobile: true,
        isSoftwareGl: false,
      });
      expect(desktop / profile.tileMeters).toBeGreaterThanOrEqual(220);
      expect(mobile / profile.tileMeters).toBeGreaterThanOrEqual(110);
      expect(PROCEDURAL_SURFACE_CATALOG[profile.textureKind]).toBeDefined();
    }
  });

  it('first-meadow ground: meadow at sharper 58x58 tiling (Paket C)', () => {
    const profile = AREA_GROUND_PROFILES['first-meadow'];
    expect(profile.textureKind).toBe('meadow');
    expect(groundTextureRepeat(profile, 210)).toBe(58);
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
      expect(profile.normalScale).toBeLessThanOrEqual(0.95);
      expect(profile.aoMapIntensity).toBeGreaterThanOrEqual(0.5);
      expect(profile.aoMapIntensity).toBeLessThanOrEqual(0.7);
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
      expect(profile.detailBlend).toBeLessThanOrEqual(0.5);
      // Detail-Kachel deutlich FEINER als Grundkachel (Nahdetail-
      // Overlay; früher 2–3x größer = niederfrequente Wäsche).
      expect(profile.detailTileMeters).toBeLessThan(profile.tileMeters / 2);
      expect(profile.detailTileMeters).toBeGreaterThan(0.9);
      // Gain normiert das Overlay auf Albedo-Mittel ~1.
      expect(detailGainFor(profile.textureKind)).toBeGreaterThan(1);
      expect(detailGainFor(profile.textureKind)).toBeLessThan(2);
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
    // Mittelwertnormiertes Multiplikator-Overlay statt Wäsche-Mix.
    expect(chunks.fragmentColor).toContain('mix(vec3(1.0), detailAlbedo');
    expect(chunks.fragmentColor).toContain('dampHollow');
    expect(chunks.fragmentRoughness).toContain('roughnessFactor');
    expect(chunks.fragmentRoughness).toContain('dampHollow');
    expect(chunks.fragmentNormal).toContain('USE_NORMALMAP_TANGENTSPACE');
    expect(chunks.fragmentNormal).toContain('detailUvA');
    // Weltfarben sind eingebettet, nicht global konstant.
    const star = buildTerrainShaderChunks(AREA_GROUND_PROFILES['star-garden']);
    expect(star.fragmentColor).not.toBe(chunks.fragmentColor);
    expect(star.fragmentNormal).not.toBe(chunks.fragmentNormal);
  });
});

describe('areaGroundProfile anti-tiling + night readability (Paket D)', () => {
  it('macro patch size is incommensurate with the texture tile', () => {
    for (const profile of Object.values(AREA_GROUND_PROFILES)) {
      const ratio = profile.macroPatchMeters / profile.tileMeters;
      // Kein ganz-/halbganzzahliges Verhältnis: Flecken dürfen nicht
      // auf dem Kachelraster einrasten (vorher Makro ≈ 5,26 m bei
      // 5,25 m Kachel auf der Wiese).
      const frac = Math.abs(ratio * 2 - Math.round(ratio * 2));
      expect(frac).toBeGreaterThan(0.12);
      expect(profile.macroPatchMeters).toBeGreaterThan(6);
      expect(profile.macroPatchMeters).toBeLessThan(13);
      expect(profile.macroContrast).toBeGreaterThanOrEqual(0.2);
      expect(profile.macroContrast).toBeLessThanOrEqual(0.4);
    }
  });

  it('every world has its own detail rotation, noise offset and lift', () => {
    const rotations = new Set(
      Object.values(AREA_GROUND_PROFILES).map((p) => p.detailRotation),
    );
    const offsets = new Set(
      Object.values(AREA_GROUND_PROFILES).map((p) =>
        p.noiseSeedOffset.join(','),
      ),
    );
    const macros = new Set(
      Object.values(AREA_GROUND_PROFILES).map((p) => p.macroPatchMeters),
    );
    expect(rotations.size).toBe(9);
    expect(offsets.size).toBe(9);
    expect(macros.size).toBe(9);
    for (const profile of Object.values(AREA_GROUND_PROFILES)) {
      expect(profile.albedoLift).toBeGreaterThan(0);
      expect(profile.albedoLift).toBeLessThanOrEqual(0.2);
      expect(profile.detailBlend).toBeGreaterThanOrEqual(0.4);
      expect(profile.detailBlend).toBeLessThanOrEqual(0.6);
    }
    // Dunkle Schieferterrasse bekommt den stärksten Lift, die helle
    // Birkenwiese den schwächsten (Nacht-Lesbarkeit ohne Ausbrennen).
    expect(AREA_GROUND_PROFILES['star-garden'].albedoLift).toBeGreaterThan(
      AREA_GROUND_PROFILES['sunlit-glade'].albedoLift,
    );
  });

  it('shader uses warped/rotated domains, stochastic detail and lift', () => {
    const shaders = Object.values(AREA_GROUND_PROFILES).map(
      (p) => buildTerrainShaderChunks(p).fragmentColor,
    );
    // Alle 9 Welten erzeugen unterschiedliche Shader.
    expect(new Set(shaders).size).toBe(9);
    for (const shader of shaders) {
      expect(shader).toContain('tRot');
      expect(shader).toContain('detailUvA');
      expect(shader).toContain('detailUvB');
      expect(shader).not.toContain('wp * 0.19');
    }
    const chunks = buildTerrainShaderChunks(
      AREA_GROUND_PROFILES['first-meadow'],
    );
    // Kein Sinus-Hash mehr (Banding/Streifen), FBM rotiert je Oktave.
    expect(chunks.fragmentCommon).not.toContain('sin(dot');
    expect(chunks.fragmentCommon).toContain('0.7986');
  });
});

describe('areaGroundProfile micro detail (Paket A)', () => {
  it('shader adds micro grain, stone speckle and hue patch per world', () => {
    for (const profile of Object.values(AREA_GROUND_PROFILES)) {
      const { fragmentColor } = buildTerrainShaderChunks(profile);
      expect(fragmentColor).toContain('microGrain');
      expect(fragmentColor).toContain('speckleField');
      expect(fragmentColor).toContain('huePatch');
      // Speckle hängt an Hang/Erde/Nässe, nicht gleichmäßig überall.
      expect(fragmentColor).toContain('slopeMask * 0.75');
      expect(fragmentColor).toContain('dampHollow * 0.8');
      // Keine undefinierten Hilfsvariablen im generierten GLSL.
      expect(fragmentColor).not.toContain('earthMaskHint');
      expect(fragmentColor).not.toContain('NaN');
      expect(fragmentColor).not.toContain('undefined');
    }
    // Erdflecken-starke Welten bekommen mehr Speckle als die
    // Schieferterrasse (eingebetteter Faktor unterscheidet sich).
    const meadow = buildTerrainShaderChunks(
      AREA_GROUND_PROFILES['first-meadow'],
    ).fragmentColor;
    const star = buildTerrainShaderChunks(
      AREA_GROUND_PROFILES['star-garden'],
    ).fragmentColor;
    expect(meadow).not.toBe(star);
  });
});
