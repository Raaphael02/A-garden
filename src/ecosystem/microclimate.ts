import type { AreaId } from '../storage/saveSchema';
import type {
  EffectiveTimeOfDay,
  EffectiveWeatherMode,
} from '../world/atmosphereCatalog';
import type { Season } from '../world/seasons';
import { clamp, clamp01, layeredNoise } from './ecosystemMath';

/**
 * Mikroklima (reine Logik): lokale Temperatur, Luftfeuchte, Wind-
 * Exposition und Licht je Zone, abgeleitet aus Wetter, Tageszeit,
 * Jahreszeit, Bodenfeuchte und Gelände-Eigenschaften der Fläche
 * (Kronendach, Wassernähe, Schutz, Höhe). Optionale Position fügt
 * eine stetige, kleine Ortsvariation hinzu, sodass zwei Ecken
 * derselben Wiese nicht identisch sind.
 */

export interface ZoneTerrainTraits {
  /** Kronendach/Schatten 0..1. */
  canopy: number;
  /** Nähe zu Teich/Bach/Quelle 0..1. */
  waterProximity: number;
  /** Windschutz durch Mauern/Hecken/Glas 0..1. */
  shelter: number;
  /** Relative Höhe -1..1 (Senke..Hügel/Terrasse). */
  elevation: number;
  /** Geschlossener Raum (Gewächshaus) mit eigenem Klima. */
  enclosed: boolean;
}

export const ZONE_TERRAIN_TRAITS: Record<AreaId, ZoneTerrainTraits> = {
  'first-meadow': { canopy: 0.25, waterProximity: 0.45, shelter: 0.3, elevation: 0, enclosed: false },
  'memory-forest': { canopy: 0.85, waterProximity: 0.25, shelter: 0.65, elevation: 0.1, enclosed: false },
  'evening-field': { canopy: 0.3, waterProximity: 0.15, shelter: 0.35, elevation: 0.35, enclosed: false },
  'star-garden': { canopy: 0.2, waterProximity: 0.5, shelter: 0.45, elevation: 0.55, enclosed: false },
  greenhouse: { canopy: 0.35, waterProximity: 0.4, shelter: 0.95, elevation: 0, enclosed: true },
  treehouse: { canopy: 0.7, waterProximity: 0.1, shelter: 0.4, elevation: 0.8, enclosed: false },
  'secret-grove': { canopy: 0.75, waterProximity: 0.8, shelter: 0.7, elevation: -0.2, enclosed: false },
  'sunlit-glade': { canopy: 0.1, waterProximity: 0.2, shelter: 0.15, elevation: 0.15, enclosed: false },
  'whispering-brook': { canopy: 0.55, waterProximity: 0.95, shelter: 0.55, elevation: -0.45, enclosed: false },
};

const SEASON_BASE_TEMP_C: Record<Season, number> = {
  spring: 13,
  summer: 22,
  autumn: 12,
  winter: 2,
};

const TIME_TEMP_OFFSET_C: Record<EffectiveTimeOfDay, number> = {
  morning: -2.5,
  day: 3.5,
  golden: 0.5,
  night: -4.5,
};

const TIME_LIGHT: Record<EffectiveTimeOfDay, number> = {
  morning: 0.55,
  day: 1,
  golden: 0.62,
  night: 0.06,
};

interface WeatherClimate {
  tempOffsetC: number;
  humidity: number;
  lightFactor: number;
  windExposure: number;
}

const WEATHER_CLIMATE: Record<EffectiveWeatherMode, WeatherClimate> = {
  clear: { tempOffsetC: 1.5, humidity: 0.45, lightFactor: 1, windExposure: 0.55 },
  cloudy: { tempOffsetC: 0, humidity: 0.58, lightFactor: 0.72, windExposure: 0.7 },
  foggy: { tempOffsetC: -1, humidity: 0.94, lightFactor: 0.42, windExposure: 0.25 },
  'light-rain': { tempOffsetC: -0.5, humidity: 0.82, lightFactor: 0.62, windExposure: 0.75 },
  rain: { tempOffsetC: -1.5, humidity: 0.9, lightFactor: 0.5, windExposure: 0.9 },
  'heavy-rain': { tempOffsetC: -2.5, humidity: 0.95, lightFactor: 0.38, windExposure: 1.15 },
  thunderstorm: { tempOffsetC: -1, humidity: 0.92, lightFactor: 0.34, windExposure: 1.4 },
  snow: { tempOffsetC: -3, humidity: 0.8, lightFactor: 0.66, windExposure: 0.6 },
};

export interface MicroclimateInput {
  areaId: AreaId;
  weather: EffectiveWeatherMode;
  timeOfDay: EffectiveTimeOfDay;
  season: Season;
  /** Bodenfeuchte 0..1 der Zone, Standard 0.5. */
  soilMoisture?: number;
  /** Optionale Position für stetige Ortsvariation. */
  position?: { x: number; z: number };
  /** Atmosphären-Zeit in Sekunden für die Ortsvariation. */
  elapsedSec?: number;
}

export interface Microclimate {
  temperatureC: number;
  /** Relative Luftfeuchte 0..1. */
  humidity: number;
  /** Wind-Exposition 0..~1.4 (1 = offen bei mittlerem Wetter). */
  windExposure: number;
  /** Licht 0..1 am Boden der Zone. */
  light: number;
  /** Taupunkt-Näherung in °C (Magnus-Formel, vereinfacht). */
  dewPointC: number;
  /** Frostgefahr 0..1. */
  frostRisk: number;
  /** Verdunstungs-Multiplikator relativ zu neutralen Bedingungen. */
  evaporationFactor: number;
  /** Wachstums-Multiplikator aus Temperatur/Licht, ~0.55..1.15. */
  growthFactor: number;
}

export function getMicroclimate(input: MicroclimateInput): Microclimate {
  const traits = ZONE_TERRAIN_TRAITS[input.areaId];
  const weather = WEATHER_CLIMATE[input.weather];
  const soilMoisture = clamp01(input.soilMoisture ?? 0.5);

  let temperatureC =
    SEASON_BASE_TEMP_C[input.season] +
    TIME_TEMP_OFFSET_C[input.timeOfDay] +
    weather.tempOffsetC;
  // Kronendach puffert Tageshitze und nächtliche Auskühlung.
  const diurnal = TIME_TEMP_OFFSET_C[input.timeOfDay];
  temperatureC -= traits.canopy * diurnal * 0.35;
  temperatureC -= traits.elevation * 1.6; // Höhenlage kühler, Senken sammeln Kaltluft
  if (traits.elevation < 0 && input.timeOfDay === 'night') {
    temperatureC += traits.elevation * 1.8; // Kaltluftsee in der Senke
  }
  temperatureC += traits.waterProximity * (input.timeOfDay === 'night' ? 0.8 : -0.6);
  if (traits.enclosed) {
    // Gewächshaus: solarer Gewinn am Tag, Wärmepuffer in der Nacht.
    temperatureC += input.timeOfDay === 'night' ? 4 : 6.5 * weather.lightFactor;
  }

  let humidity =
    weather.humidity +
    traits.waterProximity * 0.14 +
    traits.canopy * 0.07 +
    (soilMoisture - 0.5) * 0.16 +
    (input.timeOfDay === 'morning' ? 0.06 : 0) -
    (traits.enclosed ? 0.04 : 0);
  humidity = clamp01(humidity);

  const windExposure = clamp(
    weather.windExposure *
      (1 - traits.shelter * 0.75) *
      (1 + Math.max(0, traits.elevation) * 0.35),
    0,
    1.6,
  );

  let light =
    TIME_LIGHT[input.timeOfDay] *
    weather.lightFactor *
    (1 - traits.canopy * 0.55) *
    (traits.enclosed ? 0.82 : 1);
  light = clamp01(light);

  if (input.position) {
    const n = layeredNoise(
      input.position.x,
      input.position.z,
      (input.elapsedSec ?? 0) * 0.01,
    );
    temperatureC += n * 0.7;
    humidity = clamp01(humidity + n * 0.03);
    light = clamp01(light + n * 0.04 * TIME_LIGHT[input.timeOfDay]);
  }

  // Magnus-Näherung für den Taupunkt.
  const alpha =
    (17.27 * temperatureC) / (237.7 + temperatureC) +
    Math.log(Math.max(0.01, humidity));
  const dewPointC = (237.7 * alpha) / (17.27 - alpha);

  const frostRisk = clamp01((2 - temperatureC) / 6) * (1 - humidity * 0.25);
  const evaporationFactor = clamp(
    (0.45 + Math.max(0, temperatureC) / 26) *
      (1.25 - humidity * 0.7) *
      (0.55 + windExposure * 0.6) *
      (0.5 + light * 0.7),
    0.08,
    2.2,
  );
  // Wachstum: Optimum ~19 °C, Licht als zweiter Faktor, nie hart null.
  const tempFactor = Math.exp(-0.5 * ((temperatureC - 19) / 11) ** 2);
  const growthFactor = clamp(
    0.55 + 0.45 * tempFactor + 0.15 * light * tempFactor,
    0.55,
    1.15,
  );

  return {
    temperatureC,
    humidity,
    windExposure,
    light,
    dewPointC,
    frostRisk,
    evaporationFactor,
    growthFactor,
  };
}
