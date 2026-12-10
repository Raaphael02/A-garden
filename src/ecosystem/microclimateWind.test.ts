import { describe, expect, it } from 'vitest';
import { getMicroclimate } from './microclimate';
import { plantSwayFromWind, sampleWindField } from './windField';

const base = {
  weather: 'clear' as const,
  timeOfDay: 'day' as const,
  season: 'summer' as const,
};

describe('getMicroclimate', () => {
  it('greenhouse is warmer than the meadow, especially at night', () => {
    const meadow = getMicroclimate({ ...base, areaId: 'first-meadow' });
    const greenhouse = getMicroclimate({ ...base, areaId: 'greenhouse' });
    expect(greenhouse.temperatureC).toBeGreaterThan(meadow.temperatureC + 3);
    expect(greenhouse.windExposure).toBeLessThan(meadow.windExposure);

    const night = { ...base, timeOfDay: 'night' as const, season: 'winter' as const };
    expect(getMicroclimate({ ...night, areaId: 'greenhouse' }).temperatureC).toBeGreaterThan(
      getMicroclimate({ ...night, areaId: 'first-meadow' }).temperatureC,
    );
  });

  it('canopy shades the forest and water humidifies the brook', () => {
    const forest = getMicroclimate({ ...base, areaId: 'memory-forest' });
    const glade = getMicroclimate({ ...base, areaId: 'sunlit-glade' });
    expect(forest.light).toBeLessThan(glade.light);
    expect(forest.windExposure).toBeLessThan(glade.windExposure);

    const brook = getMicroclimate({ ...base, areaId: 'whispering-brook', soilMoisture: 0.8 });
    const field = getMicroclimate({ ...base, areaId: 'evening-field', soilMoisture: 0.3 });
    expect(brook.humidity).toBeGreaterThan(field.humidity);
    expect(brook.dewPointC).toBeLessThanOrEqual(brook.temperatureC + 0.01);
  });

  it('weather and season move temperature, humidity and frost risk', () => {
    const summerDay = getMicroclimate({ ...base, areaId: 'first-meadow' });
    const winterNight = getMicroclimate({
      areaId: 'first-meadow',
      weather: 'snow',
      timeOfDay: 'night',
      season: 'winter',
    });
    expect(winterNight.temperatureC).toBeLessThan(summerDay.temperatureC - 15);
    expect(winterNight.frostRisk).toBeGreaterThan(0.5);
    expect(summerDay.frostRisk).toBe(0);

    const fog = getMicroclimate({ ...base, areaId: 'first-meadow', weather: 'foggy' });
    expect(fog.humidity).toBeGreaterThan(summerDay.humidity);
    expect(fog.light).toBeLessThan(summerDay.light);
    expect(fog.evaporationFactor).toBeLessThan(summerDay.evaporationFactor);
  });

  it('position adds small continuous variation, not jumps', () => {
    const a = getMicroclimate({ ...base, areaId: 'first-meadow', position: { x: 0, z: 0 } });
    const near = getMicroclimate({
      ...base,
      areaId: 'first-meadow',
      position: { x: 0.4, z: 0.2 },
    });
    const far = getMicroclimate({ ...base, areaId: 'first-meadow', position: { x: 14, z: -9 } });
    expect(Math.abs(a.temperatureC - near.temperatureC)).toBeLessThan(0.6);
    expect(a.temperatureC).not.toBeCloseTo(far.temperatureC, 3);
    for (const climate of [a, near, far]) {
      expect(climate.humidity).toBeGreaterThanOrEqual(0);
      expect(climate.humidity).toBeLessThanOrEqual(1);
      expect(climate.growthFactor).toBeGreaterThanOrEqual(0.55);
      expect(climate.growthFactor).toBeLessThanOrEqual(1.15);
    }
  });
});

describe('sampleWindField', () => {
  const wind = { strength: 0.8, directionRad: Math.PI };

  it('is deterministic and continuous for nearby plants', () => {
    const a = sampleWindField(wind, 0, 0, 12);
    const again = sampleWindField(wind, 0, 0, 12);
    const near = sampleWindField(wind, 0.5, 0.3, 12);
    expect(again).toEqual(a);
    expect(Math.abs(a.strength - near.strength)).toBeLessThan(0.25);
    expect(Math.abs(a.phase - near.phase)).toBeLessThan(1);
  });

  it('gust fronts make distant plants sway out of sync', () => {
    const phases = [0, 6, 12, 18].map((x) => sampleWindField(wind, x, 0, 12).phase);
    const spread = Math.max(...phases) - Math.min(...phases);
    expect(spread).toBeGreaterThan(3);
    const strengths = [0, 4, 8, 12, 16].map(
      (x) => sampleWindField(wind, x, 2, 12).strength,
    );
    expect(Math.max(...strengths)).toBeGreaterThan(Math.min(...strengths) * 1.15);
  });

  it('obstacles create a wind shadow', () => {
    const open = sampleWindField(wind, 0, 0, 5);
    const sheltered = sampleWindField(wind, 0, 0, 5, [
      { x: 1, z: 0, radius: 2, shelter: 0.9 },
    ]);
    expect(sheltered.shelterFactor).toBeLessThan(0.75);
    expect(sheltered.strength).toBeLessThan(open.strength);
  });

  it('plant sway grows with wind strength and flexibility', () => {
    const calm = plantSwayFromWind(sampleWindField({ strength: 0.1, directionRad: 0 }, 0, 0, 3), 3, 0.8);
    const storm = plantSwayFromWind(sampleWindField({ strength: 1.4, directionRad: 0 }, 0, 0, 3), 3, 0.8);
    const stiff = plantSwayFromWind(sampleWindField({ strength: 1.4, directionRad: 0 }, 0, 0, 3), 3, 0.05);
    expect(storm.amplitude).toBeGreaterThan(calm.amplitude * 2);
    expect(storm.amplitude).toBeGreaterThan(stiff.amplitude);
    expect(Number.isFinite(storm.tiltX + storm.tiltZ + storm.twistY)).toBe(true);
  });
});
