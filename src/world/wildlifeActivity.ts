import type {
  EffectiveTimeOfDay,
  EffectiveWeatherMode,
} from './atmosphereCatalog';

/**
 * Reine Aktivitätslogik der Wildtiere: Tageszeit- und Wetterabhängigkeit
 * an einer Stelle, statt pro Komponente verstreut (Libellen flogen
 * nachts, Koi/Frösche ignorierten Tageszeit/Wetter, Glühwürmchen im
 * Secret Grove leuchteten immer). Alle Faktoren sind 0..1 (außer
 * explizit anders angegeben) und deterministisch testbar.
 */

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Libellen: tagaktiv, ruhen nachts, Schutz bei Regen. */
export function getDragonflyActivity(
  timeOfDay: EffectiveTimeOfDay,
  weather: EffectiveWeatherMode,
): number {
  const byTime =
    timeOfDay === 'night'
      ? 0
      : timeOfDay === 'golden'
        ? 0.3
        : timeOfDay === 'morning'
          ? 0.85
          : 1;
  const byWeather =
    weather === 'thunderstorm' ||
    weather === 'heavy-rain' ||
    weather === 'rain' ||
    weather === 'snow'
      ? 0
      : weather === 'light-rain'
        ? 0.25
        : weather === 'foggy'
          ? 0.4
          : weather === 'cloudy'
            ? 0.8
            : 1;
  return clamp01(byTime * byWeather);
}

export interface KoiActivity {
  /** Schwimmtempo-Faktor (nachts/Gewitter langsamer). */
  speedFactor: number;
  /** Tiefen-Offset zur Wasseroberfläche (negativ = tiefer). */
  depthOffset: number;
}

/** Koi: nachts und bei Gewitter tiefer/langsamer, abends oberflächennah. */
export function getKoiActivity(
  timeOfDay: EffectiveTimeOfDay,
  weather: EffectiveWeatherMode,
): KoiActivity {
  let speedFactor =
    timeOfDay === 'night'
      ? 0.45
      : timeOfDay === 'golden'
        ? 1.05
        : timeOfDay === 'morning'
          ? 0.9
          : 1;
  let depthOffset =
    timeOfDay === 'night' ? -0.09 : timeOfDay === 'golden' ? 0.03 : 0;
  if (weather === 'snow') {
    speedFactor *= 0.6;
    depthOffset -= 0.06;
  } else if (weather === 'thunderstorm') {
    speedFactor *= 0.55;
    depthOffset -= 0.08;
  } else if (weather === 'heavy-rain') {
    speedFactor *= 0.7;
    depthOffset -= 0.05;
  } else if (weather === 'rain') {
    speedFactor *= 0.85;
    depthOffset -= 0.02;
  }
  return { speedFactor, depthOffset };
}

export interface FrogActivity {
  /** Quak-Häufigkeit 0..1 (Abend/Nacht hoch, Tag niedrig, Regen fördert). */
  croakFactor: number;
  /** Bei Gewitter tauchen Frösche ab (Schutzverhalten). */
  sheltered: boolean;
}

export function getFrogActivity(
  timeOfDay: EffectiveTimeOfDay,
  weather: EffectiveWeatherMode,
): FrogActivity {
  if (weather === 'thunderstorm' || weather === 'snow') {
    return { croakFactor: 0, sheltered: true };
  }
  let croakFactor =
    timeOfDay === 'golden'
      ? 1
      : timeOfDay === 'night'
        ? 0.9
        : timeOfDay === 'morning'
          ? 0.45
          : 0.2;
  if (weather === 'rain' || weather === 'light-rain') {
    croakFactor = clamp01(croakFactor * 1.25 + 0.1);
  } else if (weather === 'heavy-rain') {
    croakFactor *= 0.5;
  } else if (weather === 'foggy') {
    croakFactor *= 0.7;
  }
  return { croakFactor, sheltered: false };
}

/** Glühwürmchen: nur Abend/Nacht, Regen dämpft stark. */
export function getFireflyActivity(
  timeOfDay: EffectiveTimeOfDay,
  weather: EffectiveWeatherMode,
): number {
  const byTime =
    timeOfDay === 'night'
      ? 1
      : timeOfDay === 'golden'
        ? 0.85
        : timeOfDay === 'morning'
          ? 0.12
          : 0;
  const byWeather =
    weather === 'snow'
      ? 0
      : weather === 'thunderstorm' || weather === 'heavy-rain'
        ? 0.05
        : weather === 'rain'
          ? 0.25
          : weather === 'light-rain'
            ? 0.5
            : weather === 'foggy'
              ? 0.6
              : 1;
  return clamp01(byTime * byWeather);
}

/**
 * Pollen-/Staub-Motes (Wetter-Partikel, keine Glühwürmchen): nur
 * tagsüber/abends sichtbar, nachts übernehmen die echten Glühwürmchen.
 */
export function getPollenMoteActivity(
  timeOfDay: EffectiveTimeOfDay,
  weather: EffectiveWeatherMode,
): number {
  const byTime =
    timeOfDay === 'night'
      ? 0
      : timeOfDay === 'golden'
        ? 0.55
        : timeOfDay === 'morning'
          ? 0.85
          : 1;
  const byWeather =
    weather === 'thunderstorm' ||
    weather === 'heavy-rain' ||
    weather === 'rain' ||
    weather === 'snow'
      ? 0
      : weather === 'light-rain'
        ? 0.2
        : weather === 'foggy'
          ? 0.35
          : 1;
  return clamp01(byTime * byWeather);
}

/** Bienen/Hummeln: tagaktiv an Blüten, kein Flug bei Regen/Nacht. */
export function getBeeActivity(
  timeOfDay: EffectiveTimeOfDay,
  weather: EffectiveWeatherMode,
): number {
  const byTime =
    timeOfDay === 'night'
      ? 0
      : timeOfDay === 'golden'
        ? 0.45
        : timeOfDay === 'morning'
          ? 0.9
          : 1;
  const byWeather =
    weather === 'thunderstorm' ||
    weather === 'heavy-rain' ||
    weather === 'rain' ||
    weather === 'light-rain' ||
    weather === 'snow'
      ? 0
      : weather === 'foggy'
        ? 0.3
        : weather === 'cloudy'
          ? 0.75
          : 1;
  return clamp01(byTime * byWeather);
}

/** Eule: nachtaktiv (Flug/Ruf), dämmerungsaktiv, Schutz bei Gewitter. */
export function getOwlActivity(
  timeOfDay: EffectiveTimeOfDay,
  weather: EffectiveWeatherMode,
): number {
  const byTime =
    timeOfDay === 'night' ? 1 : timeOfDay === 'golden' ? 0.6 : 0;
  const byWeather =
    weather === 'thunderstorm'
      ? 0.15
      : weather === 'heavy-rain'
        ? 0.35
        : weather === 'rain'
          ? 0.6
          : 1;
  return clamp01(byTime * byWeather);
}

/** Fledermäuse: Dämmerung/Nacht, meiden Starkregen/Gewitter. */
export function getBatActivity(
  timeOfDay: EffectiveTimeOfDay,
  weather: EffectiveWeatherMode,
): number {
  const byTime =
    timeOfDay === 'night' ? 1 : timeOfDay === 'golden' ? 0.8 : 0;
  const byWeather =
    weather === 'thunderstorm' || weather === 'heavy-rain' || weather === 'snow'
      ? 0
      : weather === 'rain'
        ? 0.3
        : weather === 'light-rain'
          ? 0.6
          : 1;
  return clamp01(byTime * byWeather);
}

/**
 * Bodenfeuchte 0..1: steigt bei Regen schnell, trocknet danach über
 * ~2 Minuten ab. Schnecken erscheinen bei feuchtem Boden nach Regen.
 */
export function stepGroundWetness(
  wetness: number,
  weather: EffectiveWeatherMode,
  deltaSec: number,
): number {
  const raining =
    weather === 'light-rain' ||
    weather === 'rain' ||
    weather === 'heavy-rain' ||
    weather === 'thunderstorm';
  const rate = raining ? 0.25 : -1 / 120;
  return clamp01(wetness + rate * Math.max(0, deltaSec));
}

/** Schnecken: bei feuchtem Boden (nach Regen), nicht im Gewitter. */
export function getSnailActivity(
  wetness: number,
  weather: EffectiveWeatherMode,
): number {
  if (weather === 'thunderstorm' || weather === 'heavy-rain' || weather === 'snow') return 0;
  if (wetness < 0.25) return 0;
  return clamp01((wetness - 0.25) / 0.5);
}

/**
 * Singvögel: Morgenchor (höchste Rufaktivität), tagsüber ruhiger,
 * abends ausklingend, nachts schlafend (Eule übernimmt). Regen
 * dämpft, Gewitter/Starkregen verstummt sie ganz.
 */
export function getSongbirdActivity(
  timeOfDay: EffectiveTimeOfDay,
  weather: EffectiveWeatherMode,
): number {
  const byTime =
    timeOfDay === 'morning'
      ? 1
      : timeOfDay === 'day'
        ? 0.6
        : timeOfDay === 'golden'
          ? 0.4
          : 0;
  const byWeather =
    weather === 'thunderstorm' || weather === 'heavy-rain'
      ? 0
      : weather === 'rain'
        ? 0.3
        : weather === 'snow'
          ? 0.4
          : weather === 'light-rain'
            ? 0.55
            : weather === 'foggy'
              ? 0.7
              : weather === 'cloudy'
                ? 0.85
                : 1;
  return clamp01(byTime * byWeather);
}
