import {
  getAtmosphereElapsedSec,
  getEffectiveTimeOfDay,
  getEffectiveWeatherMode,
  type EffectiveTimeOfDay,
  type EffectiveWeatherMode,
  type TimeOfDayMode,
  type WeatherMode,
} from './atmosphereCatalog';

/**
 * Dynamischer Wasserstand aller offenen Gewässer (Teich, Flüsterbach
 * inkl. Wasserfallbecken und Quellkanal, Mondbecken, Kristallquelle).
 *
 * Zentrale, reine Logik: Der Pegel ist ein Offset in Metern gegenüber
 * den Basis-Wasserhöhen in `terrainMath.ts` (0 = bisheriges Aussehen).
 * Er nähert sich träge einem wetterabhängigen Gleichgewicht:
 * anhaltender Regen/Gewitter hebt ihn langsam, Trockenheit und Sonne
 * senken ihn noch langsamer (Verdunstung). Die Exponential-Annäherung
 * springt nie, überschießt nie und bleibt hart in
 * [WATER_LEVEL_MIN_OFFSET, WATER_LEVEL_MAX_OFFSET].
 *
 * Die Grenzen sind geometrisch begründet (siehe terrainMath):
 * - Max +0.09 m: Bachwasser steigt von -0.18 auf -0.09 und bleibt
 *   damit deutlich unter den Trittsteinen (Oberkante >= +0.035) und
 *   unter der Teichuferkante (Gelände am Teichrand >= -0.042 bei
 *   Basis -0.16); die Band-Skirts der Wasserflächen sind um
 *   MAX_OFFSET vertieft, sodass ihre Kanten auch bei Höchststand
 *   im Gelände enden.
 * - Min -0.07 m: Bachmitte behält ~0.21 m Tiefe (Sohle -0.46),
 *   Teichmitte ~0.35 m (Sohle -0.58) – nichts fällt trocken,
 *   Papierboot und Ente schwimmen weiter.
 *
 * Kleinere, gefasste Gewässer (Quellkanal über dem Wasserfall,
 * Mondbecken, Kristallquelle) folgen nur mit halber Amplitude,
 * damit sie in ihren Stein-/Felsfassungen bleiben.
 */

export const WATER_LEVEL_MIN_OFFSET = -0.07;
export const WATER_LEVEL_MAX_OFFSET = 0.09;

/** Amplituden-Skalierung je Gewässertyp (1 = Teich/Bach/Becken). */
export const WATER_LEVEL_SPRING_SCALE = 0.5;
export const WATER_LEVEL_BASIN_SCALE = 0.5;

/** Zeitkonstanten der Annäherung: Anstieg flotter als Absinken. */
export const WATER_LEVEL_RISE_TAU_SEC = 150;
export const WATER_LEVEL_FALL_TAU_SEC = 300;

/** Harte Obergrenze der Pegelgeschwindigkeit (m/s), gegen Sprünge. */
export const WATER_LEVEL_MAX_RATE_PER_SEC = 0.0006;

export interface WaterLevelSaveState {
  /** Pegel-Offset in Metern gegenüber den Basis-Wasserhöhen. */
  offset: number;
  /** Wanduhr-Zeitpunkt (ms), zu dem `offset` zuletzt fortgeschrieben wurde. */
  updatedAt: number;
}

export function clampWaterLevelOffset(offset: number): number {
  if (!Number.isFinite(offset)) return 0;
  return Math.min(
    WATER_LEVEL_MAX_OFFSET,
    Math.max(WATER_LEVEL_MIN_OFFSET, offset),
  );
}

/**
 * Gleichgewichts-Pegel für ein (aufgelöstes) Wetter. Regen hebt den
 * Pegel, Trockenheit senkt ihn; Sonne am Tag verdunstet am stärksten,
 * nachts kaum. Nebel hält den Pegel ungefähr.
 */
export function getWaterLevelEquilibrium(
  weather: EffectiveWeatherMode,
  timeOfDay: EffectiveTimeOfDay,
): number {
  switch (weather) {
    case 'thunderstorm':
      return WATER_LEVEL_MAX_OFFSET;
    case 'heavy-rain':
      return 0.075;
    case 'rain':
      return 0.05;
    case 'light-rain':
      return 0.02;
    case 'snow':
      // Schnee speist den Pegel nur langsam über Schmelzwasser.
      return 0.015;
    case 'foggy':
      return 0.005;
    case 'cloudy':
      return -0.01;
    case 'clear':
    default:
      if (timeOfDay === 'day') return -0.045;
      if (timeOfDay === 'night') return -0.015;
      return -0.03; // morning / golden
  }
}

/**
 * Ein Integrationsschritt der reinen Pegel-Logik über `dtSec` bei
 * konstantem Wetter. Exponential-Annäherung ans Gleichgewicht mit
 * Raten- und Grenzwert-Clamp; für dt <= 0 oder ungültige Werte bleibt
 * der (geclampte) Ausgangspegel unverändert.
 */
export function stepWaterLevelOffset(
  offset: number,
  weather: EffectiveWeatherMode,
  timeOfDay: EffectiveTimeOfDay,
  dtSec: number,
): number {
  const current = clampWaterLevelOffset(offset);
  if (!Number.isFinite(dtSec) || dtSec <= 0) return current;
  const equilibrium = getWaterLevelEquilibrium(weather, timeOfDay);
  const diff = equilibrium - current;
  if (diff === 0) return current;
  const tau =
    diff > 0 ? WATER_LEVEL_RISE_TAU_SEC : WATER_LEVEL_FALL_TAU_SEC;
  let delta = diff * (1 - Math.exp(-dtSec / tau));
  const maxDelta = WATER_LEVEL_MAX_RATE_PER_SEC * dtSec;
  delta = Math.min(maxDelta, Math.max(-maxDelta, delta));
  return clampWaterLevelOffset(current + delta);
}

/**
 * Schreibt den Pegel zwischen zwei Wanduhr-Zeitpunkten fort – identisch
 * für den 1-s-Tick im Spiel und das Offline-Aufholen beim Laden.
 * Wetter/Tageszeit werden wie im Wachstumssystem über die gemeinsame
 * Atmosphären-Uhr aufgelöst (`'auto'` folgt den Zyklen), in
 * 10-s-Schritten integriert und für sehr lange Offline-Spannen
 * (> 2 h) analytisch ans Gleichgewicht des Endwetters herangeführt.
 */
export function advanceWaterLevelOffset(
  offset: number,
  fromTimeMs: number,
  toTimeMs: number,
  weatherMode: WeatherMode,
  timeOfDay: TimeOfDayMode,
): number {
  let current = clampWaterLevelOffset(offset);
  if (
    !Number.isFinite(fromTimeMs) ||
    !Number.isFinite(toTimeMs) ||
    toTimeMs <= fromTimeMs
  ) {
    return current;
  }

  const MAX_SIM_SPAN_MS = 7_200_000; // 2 Stunden Schrittintegration
  const STEP_MS = 10_000;
  const simEndMs = Math.min(toTimeMs, fromTimeMs + MAX_SIM_SPAN_MS);

  let cursorMs = fromTimeMs;
  while (cursorMs < simEndMs) {
    const dtMs = Math.min(STEP_MS, simEndMs - cursorMs);
    const midElapsedSec = getAtmosphereElapsedSec(cursorMs + dtMs * 0.5);
    current = stepWaterLevelOffset(
      current,
      getEffectiveWeatherMode(weatherMode, midElapsedSec),
      getEffectiveTimeOfDay(timeOfDay, midElapsedSec),
      dtMs / 1000,
    );
    cursorMs += dtMs;
  }

  if (toTimeMs > simEndMs) {
    // Lange Offline-Spanne: ein analytischer Schritt ans Gleichgewicht
    // des Wetters am Zielzeitpunkt (der Pegel ist dann längst träge
    // eingeschwungen; die Ratenkappe gilt hier nicht, weil sie nur
    // sichtbare Sprünge im laufenden Spiel verhindern soll – über
    // Stunden wäre sie wirkungslos groß).
    const endElapsedSec = getAtmosphereElapsedSec(toTimeMs);
    const equilibrium = getWaterLevelEquilibrium(
      getEffectiveWeatherMode(weatherMode, endElapsedSec),
      getEffectiveTimeOfDay(timeOfDay, endElapsedSec),
    );
    const diff = equilibrium - current;
    const tau =
      diff > 0 ? WATER_LEVEL_RISE_TAU_SEC : WATER_LEVEL_FALL_TAU_SEC;
    const tailSec = (toTimeMs - simEndMs) / 1000;
    current = clampWaterLevelOffset(
      current + diff * (1 - Math.exp(-tailSec / tau)),
    );
  }

  return current;
}

/**
 * Strömungs-/Durchflussfaktor aus dem Pegel: Hochwasser fließt
 * spürbar kräftiger, Niedrigwasser ruhiger. Skaliert die
 * Strömungsgeschwindigkeit des Bach-Samplers sowie Wasserfall-
 * Intensität/Schaum und die Scroll-Geschwindigkeit der Wasserflächen.
 */
export function getWaterFlowFactor(offset: number): number {
  const clamped = clampWaterLevelOffset(offset);
  return Math.min(1.2, Math.max(0.82, 1 + clamped * 2.2));
}

/** Pegel-Offset eines Gewässers mit eigener Amplituden-Skalierung. */
export function getScaledWaterLevelOffset(
  scale: number,
  offset: number = getCurrentWaterLevelOffset(),
): number {
  return clampWaterLevelOffset(offset) * scale;
}

/**
 * Laufzeit-Snapshot des Pegels für die Render-/Physik-Schicht
 * (gleiches Muster wie `characterMotionState`). Geschrieben wird er
 * ausschließlich vom Spielstand-Tick bzw. beim Laden eines
 * Spielstands; gelesen wird er pro Frame. Startwert 0 = Basispegel,
 * damit Tests und der erste Frame ohne Spielstand unverändert sind.
 */
let currentWaterLevelOffset = 0;

export function getCurrentWaterLevelOffset(): number {
  return currentWaterLevelOffset;
}

export function setCurrentWaterLevelOffset(offset: number): void {
  currentWaterLevelOffset = clampWaterLevelOffset(offset);
}
