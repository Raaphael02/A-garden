import {
  resolveEffectiveAtmosphereModes,
  type EffectiveAtmosphereModes,
  type EffectiveWeatherMode,
} from './atmosphereCatalog';

/**
 * Zentrales Windsystem: ein gemeinsamer, wetterabhängiger Windzustand
 * für Gras, Bäume, Blumen, Lichterketten und Regenschrägstellung.
 * Vorher schwang jede Komponente mit eigener Amplitude, sodass es bei
 * Gewitter genauso aussah wie bei Windstille.
 *
 * Reine Logik: `getWindState` ist deterministisch aus Wetter und
 * Atmosphären-Zeit (siehe `getAtmosphereElapsedSec`) ableitbar und
 * damit testbar. `getSharedWindState` cached kurz, damit viele
 * Verbraucher pro Frame denselben Zustand teilen.
 */
export interface WindState {
  /** Windstärke inkl. Böen: ~0.1 (Nebel) bis ~1.6 (Gewitterböe). */
  strength: number;
  /** Böenfaktor um 1 (0.65–1.35). */
  gustFactor: number;
  /** Richtung, in die der Wind weht (Radiant, XZ-Ebene). */
  directionRad: number;
  /** Einheitsvektor der Windrichtung in der XZ-Ebene. */
  vectorX: number;
  vectorZ: number;
  /** Multiplikator für Schwing-Amplituden (Gras/Baum/Blumen). */
  swayMultiplier: number;
  /** Neigung der Regentropfen gegen die Vertikale (Radiant). */
  rainSlantRad: number;
  /** Horizontale Driftgeschwindigkeit der Tropfen (m/s). */
  rainDriftSpeed: number;
}

const BASE_STRENGTH: Record<EffectiveWeatherMode, number> = {
  clear: 0.18,
  cloudy: 0.34,
  foggy: 0.1,
  'light-rain': 0.4,
  rain: 0.58,
  'heavy-rain': 0.85,
  thunderstorm: 1.18,
  snow: 0.3,
};

export function getWindState(
  weather: EffectiveWeatherMode,
  elapsedSec: number,
): WindState {
  const t = Number.isFinite(elapsedSec) ? elapsedSec : 0;
  const gustFactor =
    1 + Math.sin(t * 0.35) * 0.22 + Math.cos(t * 0.83 + 1.7) * 0.13;
  const strength = BASE_STRENGTH[weather] * gustFactor;
  // Der Wind weht überwiegend Richtung -X (wie bisher der Regen) und
  // dreht langsam, damit Gras/Regen nicht starr in eine Richtung zeigen.
  const directionRad =
    Math.PI + Math.sin(t * 0.021) * 0.55 + Math.sin(t * 0.007 + 2) * 0.3;
  return {
    strength,
    gustFactor,
    directionRad,
    vectorX: Math.cos(directionRad),
    vectorZ: Math.sin(directionRad),
    swayMultiplier: 0.3 + strength * 1.45,
    rainSlantRad: Math.min(0.24, strength * 0.17),
    rainDriftSpeed: strength * 2.6,
  };
}

let sharedCache: {
  weather: EffectiveWeatherMode;
  bucket: number;
  state: WindState;
} | null = null;

/** Gecachter Windzustand (50-ms-Buckets) für viele Verbraucher/Frame. */
export function getSharedWindState(
  weather: EffectiveWeatherMode,
  elapsedSec: number,
): WindState {
  const bucket = Math.floor(elapsedSec * 20);
  if (
    sharedCache &&
    sharedCache.weather === weather &&
    sharedCache.bucket === bucket
  ) {
    return sharedCache.state;
  }
  const state = getWindState(weather, elapsedSec);
  sharedCache = { weather, bucket, state };
  return state;
}

/**
 * Windzustand direkt aus dem Store-Zustand (löst `auto`/Foto-Override
 * über dieselbe Atmosphären-Uhr auf wie alle anderen Verbraucher).
 */
// Nur synchron gelesen, daher als geteiltes Scratch-Objekt sicher:
// Diese Funktion läuft pro Pflanze/Baum und Frame.
const modesScratch: EffectiveAtmosphereModes = {
  rawTimeOfDay: 'auto',
  rawWeatherMode: 'auto',
  resolvedTimeOfDay: 'day',
  resolvedWeather: 'clear',
};

export function resolveWindForStoreState(
  state: Parameters<typeof resolveEffectiveAtmosphereModes>[0],
  elapsedSec: number,
): WindState {
  const { resolvedWeather } = resolveEffectiveAtmosphereModes(
    state,
    elapsedSec,
    modesScratch,
  );
  return getSharedWindState(resolvedWeather, elapsedSec);
}
