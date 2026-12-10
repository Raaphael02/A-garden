import { describe, expect, it } from 'vitest';
import {
  BLOOM_BOUNDS,
  BLOOM_DEFAULT,
  BLOOM_STAR_GARDEN,
  EXPOSURE_BOUNDS,
  LIGHT_INTENSITY_BOUNDS,
  TONE_MAPPING_EXPOSURE,
  estimateWhiteDiffuseRadiance,
  outdoorBrightnessEnvScale,
  outdoorBrightnessLightScale,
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
