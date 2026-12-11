import { describe, expect, it } from 'vitest';
import type { AreaId } from '../storage/saveSchema';
import { AREA_LIGHT_IDENTITIES, getAreaLightIdentity } from './areaLightIdentity';
import {
  createAtmosphereFrameState,
  getAreaFogDistances,
  getLanternGlowFactor,
  resolveAtmosphereFrame,
} from './atmosphereCatalog';
import { getColorGradeParams } from './colorGrading';
import { getSeasonState } from './seasons';

const ALL_AREAS = Object.keys(AREA_LIGHT_IDENTITIES) as AreaId[];
const SUMMER = getSeasonState(new Date(2026, 6, 15));

function dayFrame(areaId: AreaId) {
  const out = createAtmosphereFrameState();
  resolveAtmosphereFrame('day', 'clear', 0, out, areaId, SUMMER);
  return out;
}

describe('area light identity profiles', () => {
  it('covers every area and keeps first-meadow/star-garden neutral', () => {
    expect(ALL_AREAS).toHaveLength(9);
    for (const areaId of ['first-meadow', 'star-garden'] as const) {
      const p = AREA_LIGHT_IDENTITIES[areaId];
      expect(p.sunScale).toBe(1);
      expect(p.hemiScale).toBe(1);
      expect(p.envScale).toBe(1);
      expect(p.horizonTintWeight).toBe(0);
      expect(p.fogFarScale).toBe(1);
    }
  });

  it('keeps every scale inside the white-surface budget', () => {
    // Day preset: sun 1.62 / hemi 0.84 / rim 0.30 / env 0.46.
    // Bounds from lightingCalibration: 1.7 / 0.9 / 0.45 / 0.5.
    for (const areaId of ALL_AREAS) {
      const p = AREA_LIGHT_IDENTITIES[areaId];
      expect(1.62 * p.sunScale).toBeLessThanOrEqual(1.7);
      expect(0.84 * p.hemiScale).toBeLessThanOrEqual(0.9);
      expect(0.3 * p.rimScale).toBeLessThanOrEqual(0.45);
      expect(0.46 * p.envScale).toBeLessThanOrEqual(0.5);
      expect(p.horizonTintWeight).toBeLessThanOrEqual(0.25);
      expect(p.fogFarScale).toBeGreaterThan(0.4);
      expect(p.fogFarScale).toBeLessThanOrEqual(1.2);
    }
  });

  it('gives shaded worlds a lantern floor and open worlds none', () => {
    expect(getAreaLightIdentity('memory-forest').lanternGlowFloor).toBeGreaterThan(0.4);
    expect(getAreaLightIdentity('whispering-brook').lanternGlowFloor).toBeGreaterThan(0.4);
    expect(getAreaLightIdentity('sunlit-glade').lanternGlowFloor).toBe(0);
    expect(getAreaLightIdentity(undefined).identity).toContain('Referenz');
  });
});

describe('area light identity in the atmosphere frame', () => {
  it('makes the forest darker and greener than the meadow at day', () => {
    const meadow = dayFrame('first-meadow');
    const forest = dayFrame('memory-forest');
    expect(forest.sunIntensity).toBeLessThan(meadow.sunIntensity * 0.9);
    expect(forest.hemiGroundColor.g).toBeGreaterThan(forest.hemiGroundColor.r);
    expect(forest.lanternGlowFactor).toBeGreaterThan(meadow.lanternGlowFactor);
  });

  it('keeps the sunlit glade the brightest open world without extra sun', () => {
    const meadow = dayFrame('first-meadow');
    const glade = dayFrame('sunlit-glade');
    expect(glade.sunIntensity).toBeCloseTo(meadow.sunIntensity);
    expect(glade.hemiIntensity).toBeGreaterThan(meadow.hemiIntensity);
    expect(glade.envIntensity).toBeGreaterThan(meadow.envIntensity);
  });

  it('diffuses greenhouse sun but raises fill light', () => {
    const meadow = dayFrame('first-meadow');
    const greenhouse = dayFrame('greenhouse');
    expect(greenhouse.sunIntensity).toBeLessThan(meadow.sunIntensity);
    expect(greenhouse.hemiIntensity).toBeGreaterThan(meadow.hemiIntensity);
  });

  it('warms the evening field horizon relative to the brook', () => {
    const evening = dayFrame('evening-field');
    const brook = dayFrame('whispering-brook');
    expect(evening.horizonColor.r - evening.horizonColor.b).toBeGreaterThan(
      brook.horizonColor.r - brook.horizonColor.b,
    );
  });

  it('does not change the star-garden night treatment', () => {
    const star = dayFrame('star-garden');
    expect(star.lanternGlowFactor).toBeGreaterThanOrEqual(1.42);
    expect(star.starIntensity).toBeGreaterThan(0.9);
  });
});

describe('area fog distances', () => {
  it('closes in forest/greenhouse and opens evening/sunlit worlds', () => {
    const meadow = getAreaFogDistances('clear', 'first-meadow');
    expect(getAreaFogDistances('clear', 'memory-forest').far).toBeLessThan(meadow.far);
    expect(getAreaFogDistances('clear', 'greenhouse').far).toBeLessThan(meadow.far * 0.7);
    expect(getAreaFogDistances('clear', 'evening-field').far).toBeGreaterThan(meadow.far);
    expect(getAreaFogDistances('clear', 'sunlit-glade').far).toBeGreaterThan(meadow.far);
  });

  it('keeps the star-garden caps and weather ordering', () => {
    expect(getAreaFogDistances('clear', 'star-garden')).toEqual({ near: 16, far: 64 });
    expect(getAreaFogDistances('foggy', 'memory-forest').far).toBeLessThan(
      getAreaFogDistances('clear', 'memory-forest').far,
    );
  });
});

describe('lantern glow floor per area', () => {
  it('matches the full frame resolution for shaded worlds', () => {
    const forest = dayFrame('memory-forest');
    expect(getLanternGlowFactor('day', 0, 'memory-forest')).toBeCloseTo(
      forest.lanternGlowFactor,
    );
    expect(getLanternGlowFactor('day', 0, 'first-meadow')).toBeLessThan(
      getLanternGlowFactor('day', 0, 'secret-grove'),
    );
  });
});

describe('area color grading delta', () => {
  it('warms the evening field and cools the brook, meadow stays reference', () => {
    const meadow = getColorGradeParams('day', 'clear', 'first-meadow');
    const evening = getColorGradeParams('day', 'clear', 'evening-field');
    const brook = getColorGradeParams('day', 'clear', 'whispering-brook');
    expect(evening.warmth).toBeGreaterThan(meadow.warmth);
    expect(brook.warmth).toBeLessThan(meadow.warmth);
    expect(getColorGradeParams('day', 'clear')).toEqual(meadow);
  });

  it('stays inside the grade clamps for every area/time/weather', () => {
    for (const areaId of ALL_AREAS) {
      const p = getColorGradeParams('golden', 'thunderstorm', areaId);
      expect(p.saturation).toBeLessThanOrEqual(1.06);
      expect(p.vignetteStrength).toBeLessThanOrEqual(0.35);
      expect(p.contrast).toBeLessThanOrEqual(1.05);
    }
  });
});
