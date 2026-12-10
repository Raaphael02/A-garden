import { describe, expect, it } from 'vitest';
import {
  BLOOM_BOUNDS,
  BLOOM_DEFAULT,
  BLOOM_STAR_GARDEN,
  EXPOSURE_BOUNDS,
  LIGHT_INTENSITY_BOUNDS,
  TONE_MAPPING_EXPOSURE,
  LANTERN_EMISSIVE_CAP,
  LANTERN_POINT_LIGHT_CAP,
  estimateWhiteDiffuseRadiance,
  fairyBulbEmissiveIntensity,
  lanternEmissiveIntensity,
  lanternHaloOpacity,
  lanternPointLightIntensity,
  outdoorBrightnessEnvScale,
  outdoorBrightnessLightScale,
  scaledLanternEmissive,
  snapShadowAnchor,
} from './lightingCalibration';
import {
  createAtmosphereFrameState,
  resolveAtmosphereFrame,
  type EffectiveTimeOfDay,
  type EffectiveWeatherMode,
} from './atmosphereCatalog';
import { getSeasonState } from './seasons';

const TIMES: EffectiveTimeOfDay[] = ['morning', 'day', 'golden', 'night'];
const WEATHERS: EffectiveWeatherMode[] = [
  'clear',
  'cloudy',
  'foggy',
  'light-rain',
  'rain',
  'heavy-rain',
  'thunderstorm',
  'snow',
];
// Feste Saison, damit der Test nicht vom Kalenderdatum abhängt.
const SUMMER = getSeasonState(new Date(2026, 6, 15));

describe('lighting calibration bounds', () => {
  it('keeps exposure in the documented corridor', () => {
    expect(TONE_MAPPING_EXPOSURE).toBeGreaterThanOrEqual(EXPOSURE_BOUNDS.min);
    expect(TONE_MAPPING_EXPOSURE).toBeLessThanOrEqual(EXPOSURE_BOUNDS.max);
  });

  it('keeps bloom above diffuse white and below lantern emissive', () => {
    for (const bloom of [BLOOM_DEFAULT, BLOOM_STAR_GARDEN]) {
      expect(bloom.strength).toBeGreaterThanOrEqual(BLOOM_BOUNDS.strength.min);
      expect(bloom.strength).toBeLessThanOrEqual(BLOOM_BOUNDS.strength.max);
      expect(bloom.radius).toBeGreaterThanOrEqual(BLOOM_BOUNDS.radius.min);
      expect(bloom.radius).toBeLessThanOrEqual(BLOOM_BOUNDS.radius.max);
      expect(bloom.threshold).toBeGreaterThanOrEqual(BLOOM_BOUNDS.threshold.min);
      expect(bloom.threshold).toBeLessThanOrEqual(BLOOM_BOUNDS.threshold.max);
    }
    // Sternengarten darf etwas stärker blühen, aber nie unter die
    // Weißflächen-Schwelle der normalen Areas fallen.
    expect(BLOOM_STAR_GARDEN.threshold).toBeLessThan(BLOOM_DEFAULT.threshold);
    expect(BLOOM_STAR_GARDEN.threshold).toBeGreaterThanOrEqual(1.0);
  });

  it('compresses user brightness without making it ineffective', () => {
    expect(outdoorBrightnessLightScale(1)).toBeCloseTo(1);
    expect(outdoorBrightnessEnvScale(1)).toBeCloseTo(1);
    expect(outdoorBrightnessLightScale(2)).toBeLessThanOrEqual(1.22);
    expect(outdoorBrightnessLightScale(2)).toBeGreaterThan(1.1);
    expect(outdoorBrightnessLightScale(0.2)).toBeGreaterThanOrEqual(0.82);
    expect(outdoorBrightnessLightScale(Number.NaN)).toBeCloseTo(1);
    expect(outdoorBrightnessEnvScale(2)).toBeLessThanOrEqual(1.16);
  });
});

describe('preset light intensities (atmosphereCatalog)', () => {
  it('keeps every clear-weather preset inside the white-surface budget', () => {
    const out = createAtmosphereFrameState();
    for (const time of TIMES) {
      resolveAtmosphereFrame(time, 'clear', 0, out, undefined, SUMMER);
      expect(out.sunIntensity).toBeGreaterThanOrEqual(LIGHT_INTENSITY_BOUNDS.sun.min);
      expect(out.sunIntensity).toBeLessThanOrEqual(LIGHT_INTENSITY_BOUNDS.sun.max);
      expect(out.hemiIntensity).toBeLessThanOrEqual(LIGHT_INTENSITY_BOUNDS.hemi.max);
      expect(out.rimIntensity).toBeLessThanOrEqual(LIGHT_INTENSITY_BOUNDS.rim.max);
      expect(out.envIntensity).toBeLessThanOrEqual(LIGHT_INTENSITY_BOUNDS.env.max);
    }
  });

  it('never lets weather raise sun/env above the clear preset', () => {
    const out = createAtmosphereFrameState();
    for (const time of TIMES) {
      resolveAtmosphereFrame(time, 'clear', 0, out, undefined, SUMMER);
      const clearSun = out.sunIntensity;
      const clearEnv = out.envIntensity;
      for (const weather of WEATHERS) {
        resolveAtmosphereFrame(time, weather, 0, out, undefined, SUMMER);
        // Blitz ist transient und hier nicht aktiv (lightningFlash = 0).
        expect(out.sunIntensity).toBeLessThanOrEqual(clearSun + 1e-9);
        expect(out.envIntensity).toBeLessThanOrEqual(clearEnv + 1e-9);
        expect(out.sunIntensity).toBeGreaterThan(0);
      }
    }
  });

  it('keeps the star-garden blend inside the same budget', () => {
    const out = createAtmosphereFrameState();
    for (const time of TIMES) {
      resolveAtmosphereFrame(time, 'clear', 0, out, 'star-garden', SUMMER);
      expect(out.sunIntensity).toBeLessThanOrEqual(LIGHT_INTENSITY_BOUNDS.sun.max);
      expect(out.rimIntensity).toBeLessThanOrEqual(LIGHT_INTENSITY_BOUNDS.rim.max);
      expect(out.envIntensity).toBeLessThanOrEqual(LIGHT_INTENSITY_BOUNDS.env.max);
    }
  });

  it('estimates sunlit white below bloom threshold and ACES shoulder', () => {
    const out = createAtmosphereFrameState();
    resolveAtmosphereFrame('day', 'clear', 0, out, undefined, SUMMER);
    const sunNdotL = Math.max(0, out.sunDirection.y);
    const radiance = estimateWhiteDiffuseRadiance({
      sunIntensity: out.sunIntensity,
      sunNdotL,
      hemiIntensity: out.hemiIntensity,
      rimIntensity: out.rimIntensity,
      envIntensity: out.envIntensity,
    });
    // Diffuses Weiß bleibt unter der Bloom-Schwelle …
    expect(radiance).toBeLessThan(BLOOM_DEFAULT.threshold);
    // … auch bei maximaler Nutzer-Helligkeit …
    expect(
      estimateWhiteDiffuseRadiance({
        sunIntensity: out.sunIntensity,
        sunNdotL,
        hemiIntensity: out.hemiIntensity,
        rimIntensity: out.rimIntensity,
        envIntensity: out.envIntensity,
        lightScale: outdoorBrightnessLightScale(2),
      }),
    ).toBeLessThan(BLOOM_DEFAULT.threshold);
    // … und am ACES-Eingang unterhalb des Schulterbereichs (~0,85),
    // damit Texturzeichnung auf Weißflächen erhalten bleibt.
    expect(radiance * TONE_MAPPING_EXPOSURE).toBeLessThan(0.85);
    // Aber nicht so dunkel, dass Weiß grau wirkt.
    expect(radiance * TONE_MAPPING_EXPOSURE).toBeGreaterThan(0.45);
  });
});

describe('lantern / fairy light budget', () => {
  // Glow-Faktoren: Tag 0,2 · Nacht 1,35 · Sternengarten 1,42.
  const GLOWS = [0.2, 0.35, 0.92, 1.35, 1.42];

  it('caps lantern emissive and point light at every time of day', () => {
    for (const glow of GLOWS) {
      expect(lanternEmissiveIntensity(glow, 1.04)).toBeLessThanOrEqual(
        LANTERN_EMISSIVE_CAP,
      );
      expect(lanternPointLightIntensity(glow, 1.04)).toBeLessThanOrEqual(
        LANTERN_POINT_LIGHT_CAP,
      );
      expect(scaledLanternEmissive(1.75, glow)).toBeLessThanOrEqual(
        LANTERN_EMISSIVE_CAP,
      );
    }
    // Nachts klar über der Bloom-Schwelle (warm glühen), tagsüber darunter.
    expect(lanternEmissiveIntensity(1.35)).toBeGreaterThan(
      BLOOM_DEFAULT.threshold,
    );
    expect(lanternEmissiveIntensity(0.2)).toBeLessThan(BLOOM_DEFAULT.threshold);
    // Point-Light wächst mit dem Glow, bleibt aber im Budget.
    expect(lanternPointLightIntensity(1.35)).toBeGreaterThan(
      lanternPointLightIntensity(0.2),
    );
  });

  it('caps fairy bulbs even at max user brightness (was ~6.7)', () => {
    const max = fairyBulbEmissiveIntensity({
      glowFactor: 1.42,
      rawBrightness: 2,
      twinkle: 1.08,
      enabled: true,
    });
    expect(max).toBeLessThanOrEqual(1.9);
    expect(max).toBeGreaterThan(BLOOM_DEFAULT.threshold);
    expect(
      fairyBulbEmissiveIntensity({
        glowFactor: 1.35,
        rawBrightness: 1,
        enabled: false,
      }),
    ).toBe(0.02);
    // Tagsüber kein Bloom, nur ein warmes Glimmen.
    expect(
      fairyBulbEmissiveIntensity({
        glowFactor: 0.25,
        rawBrightness: 1,
        enabled: true,
      }),
    ).toBeLessThan(BLOOM_DEFAULT.threshold);
  });

  it('keeps the halo subtle by day and soft at night', () => {
    expect(lanternHaloOpacity(0.2)).toBeLessThan(0.12);
    expect(lanternHaloOpacity(1.35)).toBeLessThanOrEqual(0.34);
    expect(lanternHaloOpacity(1.35)).toBeGreaterThan(lanternHaloOpacity(0.2));
  });
});

describe('snapShadowAnchor', () => {
  it('snaps to whole shadow texels', () => {
    const texel = (2 * 15) / 1024;
    const snapped = snapShadowAnchor(3.14159, 15, 1024);
    expect(Math.abs(snapped / texel - Math.round(snapped / texel))).toBeLessThan(1e-9);
    expect(Math.abs(snapped - 3.14159)).toBeLessThanOrEqual(texel / 2 + 1e-9);
    expect(snapShadowAnchor(0, 16, 2048)).toBe(0);
    expect(snapShadowAnchor(Number.NaN, 16, 2048)).toBe(0);
  });

  it('is stable for small movements within one texel', () => {
    const a = snapShadowAnchor(1.0, 15, 1024);
    expect(snapShadowAnchor(1.0 + 0.001, 15, 1024)).toBe(a);
  });
});
