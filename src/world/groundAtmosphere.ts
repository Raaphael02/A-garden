import type { AreaId } from '../storage/saveSchema';
import type {
  EffectiveTimeOfDay,
  EffectiveWeatherMode,
} from './atmosphereCatalog';

/**
 * Reine Logik der dynamischen Boden-Atmosphäre
 * (`AtmosphereGroundEffects`): Boden-Nässe/Pfützen, wandernde
 * Wolkenschatten, fallende Blätter und Lichtstrahlen.
 *
 * Alles hier ist deterministisch und ohne three.js testbar; die
 * Komponente liest nur noch Store-/Frame-Zustand und schreibt
 * Instanz-Matrizen. Die Nässe ist bewusst transienter Laufzeit-Zustand
 * (kein Spielstand-Feld), damit bestehende Saves unverändert bleiben.
 */

/** Obergrenzen der Instanz-Puffer (Desktop, hohe Qualität). */
export const GROUND_EFFECT_MAX_COUNTS = {
  puddles: 42,
  cloudShadows: 7,
  leaves: 90,
  godRays: 6,
} as const;

export interface GroundEffectCounts {
  puddles: number;
  cloudShadows: number;
  leaves: number;
  godRays: number;
}

/**
 * Qualitätsstufen wie in `WeatherAtmosphere`/`GardenCanvas`:
 * Software-GL am sparsamsten, mobil oder niedrige Qualität in der
 * Mitte, Desktop mit hoher Qualität voll.
 */
const SOFTWARE_GL_COUNTS: GroundEffectCounts = {
  puddles: 16,
  cloudShadows: 4,
  leaves: 28,
  godRays: 3,
};
const REDUCED_COUNTS: GroundEffectCounts = {
  puddles: 24,
  cloudShadows: 5,
  leaves: 48,
  godRays: 4,
};
/** Low-End-Geräte (A05s-Klasse): wie Software-GL-Stufe. */
const LOW_END_COUNTS: GroundEffectCounts = {
  puddles: 16,
  cloudShadows: 4,
  leaves: 28,
  godRays: 3,
};

/**
 * Gibt geteilte Konstanten-Objekte zurück (läuft pro Frame in
 * AtmosphereGroundEffects) — nicht mutieren.
 */
export function getGroundEffectCounts(options: {
  isMobile: boolean;
  isSoftwareGl: boolean;
  highQuality: boolean;
  deviceTier?: 'low' | 'high';
}): GroundEffectCounts {
  if (options.isSoftwareGl) {
    return SOFTWARE_GL_COUNTS;
  }
  if (options.deviceTier === 'low') {
    return LOW_END_COUNTS;
  }
  if (options.isMobile || !options.highQuality) {
    return REDUCED_COUNTS;
  }
  return GROUND_EFFECT_MAX_COUNTS;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/**
 * Zeitkonstanten der Nässe: Regen sättigt den Boden in gut einer
 * Minute, Trocknen dauert mehrere Minuten – Pfützen bleiben nach dem
 * Schauer also eine Weile stehen und schrumpfen dann langsam.
 */
export const GROUND_WETTING_TAU_SEC = 45;
export const GROUND_DRYING_TAU_SEC = 300;

/**
 * Ein Integrationsschritt der Boden-Nässe in [0, 1].
 *
 * Modell: dw/dt = (rainFactor / WETTING_TAU) * (1 - w)
 *               - (dryingMultiplier / DRYING_TAU) * w.
 * Gelöst als Exponential-Annäherung ans Gleichgewicht, damit das
 * Ergebnis (bei konstantem Regen) unabhängig von der Schrittweite ist
 * und nie überschießt. `rainFactor` kommt aus der Frame-Auflösung
 * (0 = trocken, 0.38 Niesel, 0.72 Regen, 1 Starkregen, 1.25 Gewitter).
 */
export function stepGroundWetness(
  wetness: number,
  rainFactor: number,
  dtSec: number,
  dryingMultiplier: number = 1,
): number {
  const current = clamp01(wetness);
  if (!Number.isFinite(dtSec) || dtSec <= 0) return current;
  const rain = Number.isFinite(rainFactor) ? Math.max(0, rainFactor) : 0;
  const drying = Number.isFinite(dryingMultiplier)
    ? Math.max(0, dryingMultiplier)
    : 1;
  const wettingRate = rain / GROUND_WETTING_TAU_SEC;
  const dryingRate = drying / GROUND_DRYING_TAU_SEC;
  const totalRate = wettingRate + dryingRate;
  if (totalRate <= 0) return current;
  const equilibrium = wettingRate / totalRate;
  const next =
    equilibrium + (current - equilibrium) * Math.exp(-totalRate * dtSec);
  return clamp01(next);
}

/**
 * Trocknungsgeschwindigkeit je Wetter/Tageszeit: Sonne am Tag
 * verdunstet am schnellsten, Nacht und Nebel halten die Nässe.
 */
export function getGroundDryingMultiplier(
  weather: EffectiveWeatherMode,
  timeOfDay: EffectiveTimeOfDay,
): number {
  if (weather === 'foggy') return 0.35;
  if (weather === 'cloudy') return 0.7;
  if (weather !== 'clear') return 0.55; // Regenwetter: kaum Trocknung
  switch (timeOfDay) {
    case 'day':
      return 1.7;
    case 'morning':
    case 'golden':
      return 1.15;
    case 'night':
    default:
      return 0.5;
  }
}

/**
 * Pfützen nur draußen: Gewächshaus und Baumhaus werden komplett
 * ausgelassen (Innenräume bzw. Deck über dem Boden). Geschützte
 * Einzelpositionen (Gartenhaus) filtert die Komponente zusätzlich
 * über `isShelteredFromRain`.
 */
export function isPuddleAreaAllowed(areaId: AreaId): boolean {
  return areaId !== 'greenhouse' && areaId !== 'treehouse';
}

/**
 * Wachstumsfaktor einer Pfütze in [0, 1]: unter ihrer individuellen
 * Nässe-Schwelle unsichtbar, darüber weich (Smoothstep) bis zur
 * vollen Größe. Niedrige Schwellen = Senken, die zuerst volllaufen
 * und zuletzt trocknen.
 */
export function getPuddleGrowth(wetness: number, threshold: number): number {
  const w = clamp01(wetness);
  const t = Math.min(0.95, Math.max(0, Number.isFinite(threshold) ? threshold : 0));
  if (w <= t) return 0;
  const x = Math.min(1, (w - t) / (1 - t));
  return x * x * (3 - 2 * x);
}

/** Deckkraft der Pfützenfläche aus der Nässe (nie voll deckend). */
export function getPuddleOpacity(wetness: number): number {
  return 0.55 * clamp01(wetness);
}

export interface PuddleCellPlacement {
  /** Versatz des Pfützen-Mittelpunkts in der Zelle, je Achse [-1, 1] * halbe Zelle. */
  jitterX: number;
  jitterZ: number;
  /** Basisradius in Metern bei voller Nässe. */
  radius: number;
  /** Ellipsen-Streckung der Z-Achse relativ zu X. */
  aspect: number;
  rotationRad: number;
  /** Nässe-Schwelle, ab der diese Pfütze erscheint. */
  threshold: number;
  /** false = diese Zelle bleibt trocken (Lücke im Muster). */
  exists: boolean;
}

/** Kantenlänge der Welt-Zellen, in denen Pfützen fest verankert sind. */
export const PUDDLE_CELL_SIZE = 4.5;

function hashCell(areaSeed: number, cellX: number, cellZ: number): number {
  let h = (areaSeed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (cellX | 0), 0x85ebca6b);
  h = Math.imul(h ^ (cellZ | 0), 0xc2b2ae35);
  h ^= h >>> 13;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 15;
  return h >>> 0;
}

function hashToUnit(hash: number, salt: number): number {
  let h = Math.imul(hash ^ salt, 0x9e3779b1) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** Stabiler numerischer Seed je Gebiet, damit Pfützenmuster nicht zwischen Gebieten gleich aussehen. */
export function getPuddleAreaSeed(areaId: AreaId): number {
  let seed = 0;
  for (let i = 0; i < areaId.length; i++) {
    seed = Math.imul(seed ^ areaId.charCodeAt(i), 0x01000193);
  }
  return seed >>> 0;
}

/**
 * Deterministische Pfützen-Platzierung pro Welt-Zelle: dieselbe Zelle
 * ergibt immer dieselbe Pfütze, sodass Pfützen beim Laufen an ihrem
 * Ort bleiben statt mit der Spielfigur zu wandern.
 */
export function getPuddleCellPlacement(
  areaSeed: number,
  cellX: number,
  cellZ: number,
): PuddleCellPlacement {
  const hash = hashCell(areaSeed, cellX, cellZ);
  const exists = hashToUnit(hash, 0x51ab) < 0.78;
  return {
    jitterX: (hashToUnit(hash, 0x1234) - 0.5) * PUDDLE_CELL_SIZE * 0.72,
    jitterZ: (hashToUnit(hash, 0x2345) - 0.5) * PUDDLE_CELL_SIZE * 0.72,
    radius: 0.45 + hashToUnit(hash, 0x3456) * 0.85,
    aspect: 0.62 + hashToUnit(hash, 0x4567) * 0.5,
    rotationRad: hashToUnit(hash, 0x5678) * Math.PI * 2,
    threshold: 0.12 + hashToUnit(hash, 0x6789) * 0.55,
    exists,
  };
}

/**
 * Stärke der Wolkenschatten in [0, 1] aus `cloudFactor` und
 * Tageslicht (1 = Tag, 0 = Nacht, von der Komponente aus
 * `starIntensity` abgeleitet). Nachts und bei klarem Himmel gibt es
 * keine Schattenflecken.
 */
export function getCloudShadowStrength(
  cloudFactor: number,
  daylightFactor: number,
): number {
  return clamp01(cloudFactor) * clamp01(daylightFactor);
}

/** Deckkraft eines Schattenflecks (weich auslaufender Rand via Alpha-Textur). */
export function getCloudShadowOpacity(strength: number): number {
  return 0.2 * clamp01(strength);
}

const LEAF_DENSITY_BY_WEATHER: Record<EffectiveWeatherMode, number> = {
  clear: 0.35,
  cloudy: 0.5,
  foggy: 0.2,
  'light-rain': 0.45,
  rain: 0.6,
  'heavy-rain': 0.85,
  thunderstorm: 1,
  snow: 0.15,
};

/**
 * Anteil aktiver Blätter in [0, 1] je Wetter und Windstärke
 * (`WindState.strength`, ~0.1 Nebel bis ~1.6 Gewitterböe): Sturm
 * reißt deutlich mehr Blätter los als Windstille.
 */
export function getLeafDensityFactor(
  weather: EffectiveWeatherMode,
  windStrength: number,
): number {
  const wind = Number.isFinite(windStrength) ? Math.max(0, windStrength) : 0;
  const windScale = Math.min(1.15, 0.45 + wind * 0.55);
  return clamp01(LEAF_DENSITY_BY_WEATHER[weather] * windScale);
}

/**
 * Sichtbarkeits-Skalierung eines Blatts mit Rang `rank01` (0 = zuerst
 * aktiv) bei gegebener Dichte – mit weicher Kante, damit Blätter bei
 * Wetterwechseln nicht hart ein-/auspoppen.
 */
export function getLeafVisibilityScale(
  rank01: number,
  densityFactor: number,
): number {
  const density = clamp01(densityFactor);
  const edge = 0.08;
  const x = (density - clamp01(rank01) + edge) / (2 * edge);
  const clamped = Math.min(1, Math.max(0, x));
  return clamped * clamped * (3 - 2 * clamped);
}

/**
 * Zielstärke der Lichtstrahlen in [0, 1]: nur morgens/abends bei
 * klarem Wetter. Die Komponente dämpft den Wert über die Zeit, damit
 * Phasenwechsel weich überblenden statt zu springen.
 */
export function getGodRayStrength(
  timeOfDay: EffectiveTimeOfDay,
  weather: EffectiveWeatherMode,
): number {
  if (weather !== 'clear') return 0;
  switch (timeOfDay) {
    case 'golden':
      return 1;
    case 'morning':
      return 0.8;
    default:
      return 0;
  }
}

/** Deckkraft der additiven Strahlen-Kegel – bewusst sehr dezent. */
export function getGodRayOpacity(strength: number): number {
  return 0.085 * clamp01(strength);
}
