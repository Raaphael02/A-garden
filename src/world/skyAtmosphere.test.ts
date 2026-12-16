import { describe, expect, it } from 'vitest';
import type { AreaId } from '../storage/saveSchema';
import { AREA_LIGHT_IDENTITIES } from './areaLightIdentity';
import {
  createAtmosphereFrameState,
  resolveAtmosphereFrame,
  type AtmosphereFrameState,
} from './atmosphereCatalog';
import { getSeasonState } from './seasons';

/**
 * Paket B vertieft: Himmels-Charakter je Welt, stetige Dämmerungs-
 * Übergänge (keine Binärschalter-Pops), Gradient-/Luminanzgrenzen.
 */
const ALL_AREAS = Object.keys(AREA_LIGHT_IDENTITIES) as AreaId[];
const SUMMER = getSeasonState(new Date(2026, 6, 15));

const luminance = (c: { r: number; g: number; b: number }) =>
  0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

function frame(
  time: Parameters<typeof resolveAtmosphereFrame>[0],
  weather: Parameters<typeof resolveAtmosphereFrame>[1],
  areaId?: AreaId,
  elapsedSec = 0,
): AtmosphereFrameState {
  const out = createAtmosphereFrameState();
  resolveAtmosphereFrame(time, weather, elapsedSec, out, areaId, SUMMER);
  return out;
}

describe('sky character per area (areaLightIdentity)', () => {
  it('keeps every sky parameter inside its documented bounds', () => {
    for (const areaId of ALL_AREAS) {
      const p = AREA_LIGHT_IDENTITIES[areaId];
      expect(p.zenithTintWeight).toBeGreaterThanOrEqual(0);
      expect(p.zenithTintWeight).toBeLessThanOrEqual(0.25);
      expect(p.midSkyTintWeight).toBeGreaterThanOrEqual(0);
      expect(p.midSkyTintWeight).toBeLessThanOrEqual(0.25);
      expect(Math.abs(p.cloudCoverBias)).toBeLessThanOrEqual(0.15);
      expect(p.cloudScale).toBeGreaterThanOrEqual(0.65);
      expect(p.cloudScale).toBeLessThanOrEqual(1.4);
      expect(p.starDensityScale).toBeGreaterThanOrEqual(0.4);
      expect(p.starDensityScale).toBeLessThanOrEqual(1.6);
      expect(Math.abs(p.auroraHueShift)).toBeLessThanOrEqual(1);
      expect(p.horizonGlowScale).toBeGreaterThanOrEqual(0.6);
      expect(p.horizonGlowScale).toBeLessThanOrEqual(1.4);
    }
  });

  it('gives the star garden the densest star sky, not a recoloured meadow', () => {
    const star = AREA_LIGHT_IDENTITIES['star-garden'];
    for (const areaId of ALL_AREAS) {
      if (areaId === 'star-garden') continue;
      expect(star.starDensityScale).toBeGreaterThan(
        AREA_LIGHT_IDENTITIES[areaId].starDensityScale,
      );
    }
    expect(star.cloudCoverBias).toBeLessThan(0);
    expect(star.auroraHueShift).toBeGreaterThan(0.4);
    // Gewächshaus: stärkste Diffus-Bewölkung, Abendfeld: stärkster
    // Horizont-Glow, Wald: kleinste Wolkenflecken.
    expect(AREA_LIGHT_IDENTITIES.greenhouse.cloudCoverBias).toBeGreaterThan(
      AREA_LIGHT_IDENTITIES['memory-forest'].cloudCoverBias,
    );
    expect(AREA_LIGHT_IDENTITIES['evening-field'].horizonGlowScale).toBeGreaterThan(
      AREA_LIGHT_IDENTITIES['memory-forest'].horizonGlowScale,
    );
    expect(AREA_LIGHT_IDENTITIES['memory-forest'].cloudScale).toBeGreaterThan(
      AREA_LIGHT_IDENTITIES['evening-field'].cloudScale,
    );
  });

  it('carries the sky character into the atmosphere frame for every area', () => {
    for (const areaId of ALL_AREAS) {
      const out = frame('day', 'clear', areaId);
      const p = AREA_LIGHT_IDENTITIES[areaId];
      expect(out.cloudCoverBias).toBe(p.cloudCoverBias);
      expect(out.cloudScale).toBe(p.cloudScale);
      expect(out.starDensityScale).toBe(p.starDensityScale);
      expect(out.auroraHueShift).toBe(p.auroraHueShift);
      expect(out.horizonGlowScale).toBe(p.horizonGlowScale);
    }
    // Ohne Area: neutrale Referenzwerte.
    const neutral = frame('day', 'clear', undefined);
    expect(neutral.cloudScale).toBe(1);
    expect(neutral.starDensityScale).toBe(1);
    expect(neutral.cloudCoverBias).toBe(0);
  });

  it('makes every world sky distinguishable at day (zenith/mid/horizon + structure)', () => {
    const signatures = ALL_AREAS.map((areaId) => {
      const out = frame('day', 'clear', areaId);
      return {
        areaId,
        vec: [
          out.zenithColor.r, out.zenithColor.g, out.zenithColor.b,
          out.midSkyColor.r, out.midSkyColor.g, out.midSkyColor.b,
          out.horizonColor.r, out.horizonColor.g, out.horizonColor.b,
          out.cloudScale * 0.2, out.starDensityScale * 0.2,
          out.horizonGlowScale * 0.2,
        ],
      };
    });
    for (let i = 0; i < signatures.length; i++) {
      for (let j = i + 1; j < signatures.length; j++) {
        const a = signatures[i].vec;
        const b = signatures[j].vec;
        const dist = Math.hypot(...a.map((v, k) => v - b[k]));
        expect(
          dist,
          `${signatures[i].areaId} vs ${signatures[j].areaId}`,
        ).toBeGreaterThan(0.03);
      }
    }
  });
});

describe('sky gradient and luminance bounds', () => {
  it('orders gradient stops zenith < mid < horizon in every phase', () => {
    for (const time of ['morning', 'day', 'golden', 'night'] as const) {
      const out = frame(time, 'clear', 'first-meadow');
      expect(luminance(out.zenithColor)).toBeLessThan(luminance(out.midSkyColor));
      expect(luminance(out.midSkyColor)).toBeLessThan(luminance(out.horizonColor));
    }
  });

  it('keeps the night horizon (fog colour) dark in every area and weather', () => {
    for (const areaId of ALL_AREAS) {
      for (const weather of ['clear', 'cloudy', 'foggy', 'rain', 'heavy-rain', 'thunderstorm', 'snow'] as const) {
        const out = frame('night', weather, areaId);
        expect(
          luminance(out.horizonColor),
          `${areaId}/${weather}`,
        ).toBeLessThan(0.08);
        expect(luminance(out.zenithColor)).toBeLessThan(
          luminance(out.horizonColor) + 0.01,
        );
      }
    }
  });

  it('keeps sun elevation and colour plausible per phase', () => {
    const morning = frame('morning', 'clear');
    const day = frame('day', 'clear');
    const golden = frame('golden', 'clear');
    const night = frame('night', 'clear');
    // Abendsonne am tiefsten, Mittag am höchsten, Morgen dazwischen.
    expect(golden.sunDirection.y).toBeLessThan(morning.sunDirection.y);
    expect(morning.sunDirection.y).toBeLessThan(day.sunDirection.y);
    expect(golden.sunDirection.y).toBeGreaterThan(0.1);
    // Abendlicht warm (Rot >> Blau), Mondlicht kühl (Blau > Rot).
    expect(golden.sunColor.r - golden.sunColor.b).toBeGreaterThan(0.3);
    expect(night.sunColor.b).toBeGreaterThan(night.sunColor.r);
    expect(day.sunColor.r).toBeGreaterThan(0.9);
  });
});

describe('dusk continuity (no binary-switch pops)', () => {
  function maxStepDelta(
    weather: Parameters<typeof resolveAtmosphereFrame>[1],
    areaId: AreaId,
  ): number {
    let prev = frame('auto', weather, areaId, 0);
    let max = 0;
    for (let t = 0.5; t <= 200; t += 0.5) {
      const next = frame('auto', weather, areaId, t);
      for (const key of ['zenithColor', 'midSkyColor', 'horizonColor'] as const) {
        const d = Math.hypot(
          next[key].r - prev[key].r,
          next[key].g - prev[key].g,
          next[key].b - prev[key].b,
        );
        max = Math.max(max, d);
      }
      prev = next;
    }
    return max;
  }

  it('blends the rain horizon continuously through dusk', () => {
    // Regression: `nightWeight > 0.5` schaltete die Regen-Horizont-
    // farbe binär um (Sprung > 0,15 in einem Schritt).
    expect(maxStepDelta('rain', 'first-meadow')).toBeLessThan(0.05);
    expect(maxStepDelta('heavy-rain', 'first-meadow')).toBeLessThan(0.05);
    expect(maxStepDelta('light-rain', 'whispering-brook')).toBeLessThan(0.05);
  });

  it('blends the star-garden mood continuously through the cycle', () => {
    // Regression: starMoodBlend schaltete bei starIntensity 0,7
    // binär zwischen 0,84 und 0,55.
    expect(maxStepDelta('clear', 'star-garden')).toBeLessThan(0.05);
    expect(maxStepDelta('cloudy', 'star-garden')).toBeLessThan(0.05);
  });

  it('fades the rainbow continuously instead of switching it', () => {
    expect(frame('day', 'light-rain').rainbowFactor).toBeGreaterThan(0.8);
    expect(frame('night', 'light-rain').rainbowFactor).toBe(0);
    expect(frame('day', 'rain').rainbowFactor).toBeGreaterThan(0.4);
    expect(frame('night', 'rain').rainbowFactor).toBe(0);
    let prev = frame('auto', 'light-rain', 'first-meadow', 0).rainbowFactor;
    for (let t = 0.5; t <= 200; t += 0.5) {
      const next = frame('auto', 'light-rain', 'first-meadow', t).rainbowFactor;
      expect(Math.abs(next - prev)).toBeLessThan(0.08);
      prev = next;
    }
  });
});
