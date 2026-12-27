import * as THREE from 'three';
import type { AreaId } from '../storage/saveSchema';
import {
  AREA_LIGHT_IDENTITIES,
  getAreaLightIdentity,
} from './areaLightIdentity';
import {
  getCurrentSeason,
  getSeasonState,
  type Season,
  type SeasonState,
} from './seasons';

export type TimeOfDayMode = 'auto' | 'morning' | 'day' | 'golden' | 'night';
export type WeatherMode =
  | 'auto'
  | 'clear'
  | 'cloudy'
  | 'foggy'
  | 'light-rain'
  | 'rain'
  | 'heavy-rain'
  | 'thunderstorm'
  | 'snow';

/** Tagesphase nach Auflösung von `'auto'` – nie `'auto'` selbst. */
export type EffectiveTimeOfDay = Exclude<TimeOfDayMode, 'auto'>;
/** Wetter nach Auflösung von `'auto'` – nie `'auto'` selbst. */
export type EffectiveWeatherMode = Exclude<WeatherMode, 'auto'>;

export const TIME_OF_DAY_OPTIONS: Array<{
  id: TimeOfDayMode;
  label: string;
}> = [
  { id: 'auto', label: 'Zyklus' },
  { id: 'morning', label: 'Morgen' },
  { id: 'day', label: 'Tag' },
  { id: 'golden', label: 'Abendlicht' },
  { id: 'night', label: 'Nacht' },
];

export const WEATHER_OPTIONS: Array<{
  id: WeatherMode;
  label: string;
  shortLabel: string;
  description: string;
  iconType: 'sparkles' | 'sun' | 'cloud' | 'cloud-fog' | 'cloud-drizzle' | 'cloud-rain' | 'cloud-lightning' | 'cloud-snow';
}> = [
  {
    id: 'auto',
    label: 'Dynamischer Wechsel',
    shortLabel: 'Zyklus',
    description: 'Natürlicher Wechsel zwischen Sonne, Wolken, Schauern und Dunst – im Winter mit Schnee statt Regen',
    iconType: 'sparkles',
  },
  {
    id: 'clear',
    label: 'Klarer Sonnenschein',
    shortLabel: 'Sonne',
    description: 'Goldenes Licht, klarer Himmel und tanzende Schmetterlinge',
    iconType: 'sun',
  },
  {
    id: 'cloudy',
    label: 'Märchenhafte Bewölkung',
    shortLabel: 'Bewölkt',
    description: 'Sanfte Wolkenbänke und weich gedämpftes Licht',
    iconType: 'cloud',
  },
  {
    id: 'foggy',
    label: 'Morgendlicher Nebel',
    shortLabel: 'Nebel',
    description: 'Verträumter Bodennebel und perlende Lichtstimmung',
    iconType: 'cloud-fog',
  },
  {
    id: 'light-rain',
    label: 'Leichter Nieselregen',
    shortLabel: 'Nieselregen',
    description: 'Feiner Sprühregen mit Sonnenstrahlen und Regenbogen-Potenzial',
    iconType: 'cloud-drizzle',
  },
  {
    id: 'rain',
    label: 'Sanfter Sommerregen',
    shortLabel: 'Regen',
    description: 'Gleichmäßiger Regenschauer mit Wassertropfen und Teichkräuseln',
    iconType: 'cloud-rain',
  },
  {
    id: 'heavy-rain',
    label: 'Starker Schauer',
    shortLabel: 'Starkregen',
    description: 'Kräftiger Regen mit dichten Tropfen und feuchtem Wind',
    iconType: 'cloud-rain',
  },
  {
    id: 'snow',
    label: 'Leiser Schneefall',
    shortLabel: 'Schnee',
    description: 'Sanft fallende Flocken, kühles Licht und gedämpfte Stille',
    iconType: 'cloud-snow',
  },
  {
    id: 'thunderstorm',
    label: 'Sommergewitter',
    shortLabel: 'Gewitter',
    description: 'Dunkler Himmel, plötzliche Blitze und fernes Donnergrollen',
    iconType: 'cloud-lightning',
  },
];

export function isWeatherRaining(weather: WeatherMode): boolean {
  return (
    weather === 'light-rain' ||
    weather === 'rain' ||
    weather === 'heavy-rain' ||
    weather === 'thunderstorm'
  );
}

export function isWeatherSnowing(weather: WeatherMode): boolean {
  return weather === 'snow';
}

export function getRainDropMultiplier(weather: WeatherMode): number {
  switch (weather) {
    case 'light-rain':
      return 0.38;
    case 'rain':
      return 0.72;
    case 'heavy-rain':
      return 1.0;
    case 'thunderstorm':
      return 1.25;
    default:
      return 0;
  }
}

/**
 * Fog-Distanzen je Wetter (Paket B). Vorher begann der Fog bei
 * klarem Wetter schon bei 34 m – das ist exakt der maximale
 * Kameraabstand (CAMERA_MAX_DISTANCE), die Spielfigur selbst
 * nebelte also beim Herauszoomen ein, und alles jenseits von
 * ~45 m lag unter einem hellgrauen Schleier Richtung
 * Horizontfarbe. Jetzt bleibt der bespielbare Bereich
 * (Radius 52 m) bei klarem/bewölktem Wetter praktisch fogfrei;
 * der Fog blendet nur noch die ferne Kulisse/Terrainkante
 * (105 m) in den Horizont. Nur echtes Nebelwetter bleibt dicht –
 * das ist dort die bewusste Stimmung, nicht der Normalzustand.
 */
const WEATHER_FOG_DISTANCES: Record<
  WeatherMode,
  { near: number; far: number }
> = {
  foggy: { near: 8, far: 44 },
  thunderstorm: { near: 20, far: 66 },
  'heavy-rain': { near: 24, far: 72 },
  rain: { near: 32, far: 88 },
  'light-rain': { near: 40, far: 98 },
  snow: { near: 24, far: 74 },
  cloudy: { near: 48, far: 110 },
  clear: { near: 60, far: 122 },
  auto: { near: 60, far: 122 },
};

/**
 * Fog-Distanzen pro Wetter. Gibt ein geteiltes Konstanten-Objekt
 * zurück (Frame-Pfad in SceneEnvironment) — nicht mutieren.
 */
export function getWeatherFogDistances(weather: WeatherMode): {
  near: number;
  far: number;
} {
  return WEATHER_FOG_DISTANCES[weather] ?? WEATHER_FOG_DISTANCES.clear;
}

/**
 * Nebeldistanzen inkl. Welt-Identität (areaLightIdentity): Wald,
 * Bachtal und Gewächshaus sind geschlossener, Abendfeld und
 * Sonnenlichtung offener. Der Sternengarten behält seine Kappen
 * (20/74, vorher 16/64 – Objekte in mittlerer Distanz bleiben klar lesbar) aus der
 * Nacht-Sonderbehandlung.
 */
export function getAreaFogDistances(
  weather: WeatherMode,
  areaId: AreaId | undefined,
): { near: number; far: number } {
  const base = getWeatherFogDistances(weather);
  if (areaId === 'star-garden') {
    return { near: Math.min(base.near, 20), far: Math.min(base.far, 74) };
  }
  const identity = getAreaLightIdentity(areaId);
  return {
    near: base.near * identity.fogNearScale,
    far: base.far * identity.fogFarScale,
  };
}

/** Vorberechnete Tint-Farben je Welt (keine Allokation im Frame-Pfad). */
const AREA_TINT_COLORS = Object.fromEntries(
  Object.entries(AREA_LIGHT_IDENTITIES).map(([areaId, identity]) => [
    areaId,
    {
      zenith: new THREE.Color(identity.zenithTint),
      midSky: new THREE.Color(identity.midSkyTint),
      horizon: new THREE.Color(identity.horizonTint),
      hemiGround: new THREE.Color(identity.hemiGroundTint),
      rim: new THREE.Color(identity.rimTint),
      sun: new THREE.Color(identity.sunTint),
    },
  ]),
) as Record<
  AreaId,
  {
    zenith: THREE.Color;
    midSky: THREE.Color;
    horizon: THREE.Color;
    hemiGround: THREE.Color;
    rim: THREE.Color;
    sun: THREE.Color;
  }
>;

/**
 * Bodennebel-Stärke aus dem `fogFactor` der Frame-Auflösung
 * (0 = klar, 1 = Nebelwetter). Die bodennahe Nebelschicht in
 * `WeatherAtmosphere` liest ausschließlich diesen Wert, damit
 * Beschreibung („Bodennebel“), Distanz-Fog und Schicht übereinstimmen.
 * Kleine Faktoren (Nieselregen 0.2) bleiben fast unsichtbar, erst
 * Regen/Gewitter/Nebel bilden eine sichtbare Schicht.
 */
export function getGroundFogOpacity(fogFactor: number): number {
  if (!Number.isFinite(fogFactor)) return 0;
  const clamped = Math.min(1, Math.max(0, fogFactor));
  // 0,28 statt 0,42 (Paket B): Überlappende, unbeleuchtete
  // Nebelkugeln mit 42 % Deckkraft ergaben eine fast solide
  // hellgraue Schicht statt Bodennebel.
  return clamped * clamped * 0.28;
}

/** Anzahl aktiver Nebelschwaden (von `maxPuffs`) für einen fogFactor. */
export function getGroundFogPuffCount(
  fogFactor: number,
  maxPuffs: number,
): number {
  if (!Number.isFinite(fogFactor) || maxPuffs <= 0) return 0;
  const clamped = Math.min(1, Math.max(0, fogFactor));
  if (clamped < 0.15) return 0;
  return Math.max(1, Math.round(maxPuffs * clamped));
}

interface TimePresetPalette {
  zenith: THREE.Color;
  midSky: THREE.Color;
  horizon: THREE.Color;
  groundHaze: THREE.Color;
  sunDir: THREE.Vector3;
  sunColor: THREE.Color;
  sunGlow: THREE.Color;
  sunIntensity: number;
  hemiSky: THREE.Color;
  hemiGround: THREE.Color;
  hemiIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  envIntensity: number;
  starIntensity: number;
  fireflyFactor: number;
  butterflyFactor: number;
  lanternGlowFactor: number;
}

/**
 * Lichtintensitäten sind gegen das Weißflächen-Budget in
 * `lightingCalibration.ts` kalibriert (Paket D): Sonne/Hemi/Rim/Env
 * am Tag zusammen so begrenzt, dass diffuse Weißflächen unter der
 * Bloom-Schwelle und außerhalb der ACES-Schulter bleiben. Rim ist
 * ein schattenloses Gegenlicht und deshalb bewusst schwach – als
 * zweite „Sonne" würde es weiße Flächen von hinten aufhellen.
 *
 * Paket B (hellgrauer Schleier): Horizont-/Dunstfarben sind
 * tiefer und gesättigter (sie sind zugleich die Fog-Farbe),
 * Hemi-/Env-Fülllicht ist reduziert, damit die gerichtete Sonne
 * modelliert statt alles flach aufzuhellen. Nachts ist das
 * Verhältnis umgekehrt worden: weniger Hemi (0,68 → 0,50) und
 * Env, dafür mehr Mond (0,56 → 0,62) und Rim (0,30 → 0,38) –
 * Konturen und Materialdetails statt grauem Matsch. Alle Werte
 * bleiben im Weißflächen-Budget (Tag wird eher dunkler im Füll-
 * licht, Sonne unverändert).
 */
const PRESETS: Record<Exclude<TimeOfDayMode, 'auto'>, TimePresetPalette> = {
  morning: {
    zenith: new THREE.Color('#7db3dd'),
    midSky: new THREE.Color('#c2e0ec'),
    horizon: new THREE.Color('#c9e2d8'),
    groundHaze: new THREE.Color('#bdd6c6'),
    // Tieferer Morgenstand (~28° statt 40°): längere Schatten,
    // wärmeres Streiflicht statt fast mittäglicher Sonne.
    sunDir: new THREE.Vector3(16, 11, 10).normalize(),
    sunColor: new THREE.Color('#fff1d6'),
    sunGlow: new THREE.Color('#fff5dc'),
    sunIntensity: 1.44,
    hemiSky: new THREE.Color('#dff0ff'),
    hemiGround: new THREE.Color('#7b8c6b'),
    hemiIntensity: 0.7,
    rimColor: new THREE.Color('#cde7f5'),
    rimIntensity: 0.3,
    envIntensity: 0.38,
    starIntensity: 0.0,
    fireflyFactor: 0.1,
    butterflyFactor: 0.9,
    lanternGlowFactor: 0.35,
  },
  day: {
    zenith: new THREE.Color('#4f93d4'),
    midSky: new THREE.Color('#9ecfe9'),
    horizon: new THREE.Color('#c2e0da'),
    groundHaze: new THREE.Color('#b4cec0'),
    sunDir: new THREE.Vector3(8, 25, 11).normalize(),
    sunColor: new THREE.Color('#fff8eb'),
    sunGlow: new THREE.Color('#fffbe8'),
    sunIntensity: 1.62,
    hemiSky: new THREE.Color('#e6f4ff'),
    hemiGround: new THREE.Color('#7f946c'),
    hemiIntensity: 0.74,
    rimColor: new THREE.Color('#d4ebfa'),
    rimIntensity: 0.3,
    envIntensity: 0.4,
    starIntensity: 0.0,
    fireflyFactor: 0.0,
    butterflyFactor: 1.0,
    lanternGlowFactor: 0.2,
  },
  golden: {
    zenith: new THREE.Color('#6c7cb2'),
    midSky: new THREE.Color('#e6a87d'),
    horizon: new THREE.Color('#f2c69c'),
    groundHaze: new THREE.Color('#cdb096'),
    sunDir: new THREE.Vector3(-18, 6.5, 12).normalize(),
    sunColor: new THREE.Color('#ffc17d'),
    sunGlow: new THREE.Color('#ffe0ab'),
    sunIntensity: 1.26,
    hemiSky: new THREE.Color('#f6cda8'),
    hemiGround: new THREE.Color('#676850'),
    hemiIntensity: 0.64,
    rimColor: new THREE.Color('#b6bfe8'),
    rimIntensity: 0.28,
    envIntensity: 0.34,
    starIntensity: 0.25,
    fireflyFactor: 0.82,
    butterflyFactor: 0.65,
    lanternGlowFactor: 0.92,
  },
  night: {
    zenith: new THREE.Color('#0b1526'),
    midSky: new THREE.Color('#1c2f4a'),
    horizon: new THREE.Color('#22364e'),
    groundHaze: new THREE.Color('#182634'),
    sunDir: new THREE.Vector3(-12, 18, -11).normalize(),
    sunColor: new THREE.Color('#a6c5f5'),
    sunGlow: new THREE.Color('#d9e8ff'),
    sunIntensity: 0.62,
    hemiSky: new THREE.Color('#53739e'),
    hemiGround: new THREE.Color('#25332b'),
    hemiIntensity: 0.5,
    rimColor: new THREE.Color('#688dc4'),
    rimIntensity: 0.38,
    envIntensity: 0.2,
    starIntensity: 1.0,
    fireflyFactor: 1.0,
    butterflyFactor: 0.0,
    lanternGlowFactor: 1.35,
  },
};

const RAIN_ZENITH = new THREE.Color('#7c94a3');
const RAIN_MID = new THREE.Color('#9db4bc');
const RAIN_HORIZON = new THREE.Color('#a9c2bf');
const RAIN_HAZE = new THREE.Color('#99b0aa');
const RAIN_HEMI_SKY = new THREE.Color('#bed0d8');
const RAIN_NIGHT_HORIZON = new THREE.Color('#243445');

const CLOUDY_ZENITH = new THREE.Color('#7894a8');
const CLOUDY_MID = new THREE.Color('#a8bfcc');
const CLOUDY_HORIZON = new THREE.Color('#b9ccd4');
const CLOUDY_HAZE = new THREE.Color('#a4b8c2');
const CLOUDY_HEMI_SKY = new THREE.Color('#b8cad6');

const FOGGY_ZENITH = new THREE.Color('#8fa4ad');
const FOGGY_MID = new THREE.Color('#b8cad1');
const FOGGY_HORIZON = new THREE.Color('#c3d4d6');
const FOGGY_HAZE = new THREE.Color('#c2d2d4');
const FOGGY_HEMI_SKY = new THREE.Color('#cedde2');

const THUNDER_ZENITH = new THREE.Color('#384152');
const THUNDER_MID = new THREE.Color('#4c5666');
const THUNDER_HORIZON = new THREE.Color('#5d6878');
const THUNDER_HAZE = new THREE.Color('#586270');
const THUNDER_HEMI_SKY = new THREE.Color('#5e6978');

const SNOW_ZENITH = new THREE.Color('#8fa8bf');
const SNOW_MID = new THREE.Color('#b9cbd8');
const SNOW_HORIZON = new THREE.Color('#d7e4ea');
const SNOW_HAZE = new THREE.Color('#ccdbe2');
const SNOW_HEMI_SKY = new THREE.Color('#cfdde8');
const SNOW_HEMI_GROUND = new THREE.Color('#e8eef0');

// Saison-Farben für die weiche Farbverschiebung je Jahreszeit.
const SPRING_BLOSSOM_TINT = new THREE.Color('#f2d7dd');
const SPRING_GREEN_TINT = new THREE.Color('#b9d9ae');
const AUTUMN_TINT = new THREE.Color('#e8b07d');
const AUTUMN_GROUND_TINT = new THREE.Color('#b98a5a');
const WINTER_TINT = new THREE.Color('#c3d5e6');
const WINTER_GROUND_TINT = new THREE.Color('#e6edf2');
const STAR_GARDEN_ZENITH = new THREE.Color('#0c1529');
const STAR_GARDEN_MID = new THREE.Color('#192b4c');
const STAR_GARDEN_HORIZON = new THREE.Color('#253b5a');
const STAR_GARDEN_HEMI_SKY = new THREE.Color('#5f83bd');
const STAR_GARDEN_HEMI_GROUND = new THREE.Color('#233238');
const STAR_GARDEN_SUN = new THREE.Color('#c2dcff');
const STAR_GARDEN_SUN_GLOW = new THREE.Color('#e4f0ff');
const STAR_GARDEN_RIM = new THREE.Color('#86aef0');
const LIGHTNING_FLASH_COLOR = new THREE.Color('#eaf4ff');
/** Scratch für die stetig gemischte Regen-Horizontfarbe (Frame-Pfad). */
const RAIN_HORIZON_SCRATCH = new THREE.Color();

const CYCLE_DURATION_SEC = 200;
const WEATHER_CYCLE_DURATION_SEC = 240;
const CYCLE_STOPS: Array<{
  at: number;
  key: Exclude<TimeOfDayMode, 'auto'>;
}> = [
  { at: 0.0, key: 'morning' },
  { at: 0.26, key: 'day' },
  { at: 0.55, key: 'golden' },
  { at: 0.78, key: 'night' },
  { at: 1.0, key: 'morning' },
];

export interface AtmosphereFrameState {
  zenithColor: THREE.Color;
  midSkyColor: THREE.Color;
  horizonColor: THREE.Color;
  groundHazeColor: THREE.Color;
  sunDirection: THREE.Vector3;
  sunPosition: THREE.Vector3;
  sunColor: THREE.Color;
  sunGlowColor: THREE.Color;
  sunIntensity: number;
  hemiSkyColor: THREE.Color;
  hemiGroundColor: THREE.Color;
  hemiIntensity: number;
  rimColor: THREE.Color;
  rimIntensity: number;
  envIntensity: number;
  starIntensity: number;
  fireflyFactor: number;
  butterflyFactor: number;
  lanternGlowFactor: number;
  cloudFactor: number;
  fogFactor: number;
  rainFactor: number;
  /** Schneefall-Stärke 0..1 (nur Wetter 'snow'). */
  snowFactor: number;
  /** Saison-Faktoren des aktuellen Datums (siehe seasons.ts). */
  blossomFactor: number;
  autumnColorFactor: number;
  leafFallFactor: number;
  snowCoverFactor: number;
  rainbowFactor: number;
  lightningFlash: number;
  /** Himmels-Charakter der Welt (areaLightIdentity) für SkyDome. */
  cloudCoverBias: number;
  cloudScale: number;
  starDensityScale: number;
  auroraHueShift: number;
  horizonGlowScale: number;
}

export function createAtmosphereFrameState(): AtmosphereFrameState {
  const m = PRESETS.morning;
  return {
    zenithColor: m.zenith.clone(),
    midSkyColor: m.midSky.clone(),
    horizonColor: m.horizon.clone(),
    groundHazeColor: m.groundHaze.clone(),
    sunDirection: m.sunDir.clone(),
    sunPosition: m.sunDir.clone().multiplyScalar(28),
    sunColor: m.sunColor.clone(),
    sunGlowColor: m.sunGlow.clone(),
    sunIntensity: m.sunIntensity,
    hemiSkyColor: m.hemiSky.clone(),
    hemiGroundColor: m.hemiGround.clone(),
    hemiIntensity: m.hemiIntensity,
    rimColor: m.rimColor.clone(),
    rimIntensity: m.rimIntensity,
    envIntensity: m.envIntensity,
    starIntensity: m.starIntensity,
    fireflyFactor: m.fireflyFactor,
    butterflyFactor: m.butterflyFactor,
    lanternGlowFactor: m.lanternGlowFactor,
    cloudFactor: 0,
    fogFactor: 0,
    rainFactor: 0,
    snowFactor: 0,
    blossomFactor: 0,
    autumnColorFactor: 0,
    leafFallFactor: 0,
    snowCoverFactor: 0,
    rainbowFactor: 0,
    lightningFlash: 0,
    cloudCoverBias: 0,
    cloudScale: 1,
    starDensityScale: 1,
    auroraHueShift: 0,
    horizonGlowScale: 1,
  };
}

function getCycleSegment(phase: number): {
  a: TimePresetPalette;
  b: TimePresetPalette;
  t: number;
} {
  for (let i = 0; i < CYCLE_STOPS.length - 1; i++) {
    const start = CYCLE_STOPS[i];
    const end = CYCLE_STOPS[i + 1];
    if (phase >= start.at && phase <= end.at) {
      const span = end.at - start.at;
      const rawT = span > 0 ? (phase - start.at) / span : 0;
      const smoothT = rawT * rawT * (3 - 2 * rawT);
      return {
        a: PRESETS[start.key],
        b: PRESETS[end.key],
        t: smoothT,
      };
    }
  }
  return { a: PRESETS.morning, b: PRESETS.morning, t: 0 };
}

/**
 * Einzige Zeitbasis der Atmosphäre: Sekunden seit Sitzungsstart
 * (Modul-Laden). Bild, Audio, Wachstum und Trigger teilen sich diese
 * Uhr, damit Auto-Tageszeit und Auto-Wetter überall dieselbe Phase
 * haben. Der Zyklus startet wie bisher mit der R3F-Clock bei Morgen
 * bzw. klarem Wetter. Wanduhr-Zeitstempel vor Sitzungsstart (z. B.
 * Offline-Wachstum) ergeben negative Werte; die reine Auflösung unten
 * rechnet sie per Modulo in den Zyklus zurück.
 */
const ATMOSPHERE_SESSION_START_MS = Date.now();

export function getAtmosphereElapsedSec(nowMs: number = Date.now()): number {
  return (nowMs - ATMOSPHERE_SESSION_START_MS) / 1000;
}

/** Position im Zyklus in Sekunden, immer in [0, durationSec). */
function cycleElapsedSec(elapsedSec: number, durationSec: number): number {
  if (!Number.isFinite(elapsedSec)) return 0;
  return ((elapsedSec % durationSec) + durationSec) % durationSec;
}

/**
 * Reine Auflösung der Tagesphase: manuelle Modi bleiben unverändert,
 * `'auto'` folgt dem 200-s-Zyklus (Schwellen wie bisher: Morgen bis
 * 44 s, Tag bis 100 s, Abendlicht bis 152 s, Nacht bis 192 s, dann
 * wieder Morgen). `elapsedSec` kommt von `getAtmosphereElapsedSec`.
 */
export function getEffectiveTimeOfDay(
  timeMode: TimeOfDayMode,
  elapsedSec: number = 0,
): EffectiveTimeOfDay {
  if (timeMode !== 'auto') return timeMode;
  const phaseSec = cycleElapsedSec(elapsedSec, CYCLE_DURATION_SEC);
  if (phaseSec < 44) return 'morning';
  if (phaseSec < 100) return 'day';
  if (phaseSec < 152) return 'golden';
  if (phaseSec < 192) return 'night';
  return 'morning';
}

/**
 * Auflösung des Wetters: manuelle Modi bleiben unverändert, `'auto'`
 * folgt dem 240-s-Zyklus. `elapsedSec` kommt von
 * `getAtmosphereElapsedSec`. Im Winter ersetzt Schnee die
 * Regenphase (155–190 s); alle anderen Phasen bleiben gleich.
 * `season` ist für Tests injizierbar und folgt sonst dem
 * Kalenderdatum des Geräts (siehe `seasons.ts`).
 */
export function getEffectiveWeatherMode(
  mode: WeatherMode,
  elapsedSec: number = 0,
  season: Season = getCurrentSeason(),
): EffectiveWeatherMode {
  if (mode !== 'auto') return mode;
  const phaseSec = cycleElapsedSec(elapsedSec, WEATHER_CYCLE_DURATION_SEC);
  if (phaseSec < 75) return 'clear';
  if (phaseSec < 120) return 'cloudy';
  if (phaseSec < 155) return 'light-rain'; // soft sun shower with rainbow
  if (phaseSec < 190) return season === 'winter' ? 'snow' : 'rain';
  if (phaseSec < 215) return 'foggy';
  return 'clear';
}

export interface EffectiveAtmosphereModes {
  /**
   * Rohwerte inkl. `'auto'` (nach Foto-Override). Nur für die weiche
   * Frame-Interpolation in `resolveAtmosphereFrame` und die Anzeige
   * des gewählten Modus – diskrete Verbraucher (Vögel, Haustiere,
   * Audio, Motes) müssen die `resolved*`-Werte nutzen.
   */
  rawTimeOfDay: TimeOfDayMode;
  rawWeatherMode: WeatherMode;
  resolvedTimeOfDay: EffectiveTimeOfDay;
  resolvedWeather: EffectiveWeatherMode;
}

type AtmosphereModeState = {
  timeOfDay: TimeOfDayMode;
  weatherMode: WeatherMode;
  photoModeActive?: boolean;
  photoTimeOverride?: TimeOfDayMode | null;
  photoWeatherOverride?: WeatherMode | null;
};

export function getEffectiveAtmosphereModes(
  state: AtmosphereModeState,
  elapsedSec: number = 0,
  season: Season = getCurrentSeason(),
): EffectiveAtmosphereModes {
  return resolveEffectiveAtmosphereModes(state, elapsedSec, {
    rawTimeOfDay: 'auto',
    rawWeatherMode: 'auto',
    resolvedTimeOfDay: 'day',
    resolvedWeather: 'clear',
  }, season);
}

/**
 * Wie {@link getEffectiveAtmosphereModes}, schreibt aber in `out`
 * statt zu allokieren — für heiße Frame-Pfade, die das Ergebnis nur
 * synchron lesen (z. B. Wind-Auflösung pro Pflanze und Frame).
 */
export function resolveEffectiveAtmosphereModes(
  state: AtmosphereModeState,
  elapsedSec: number,
  out: EffectiveAtmosphereModes,
  season: Season = getCurrentSeason(),
): EffectiveAtmosphereModes {
  out.rawTimeOfDay = state.photoModeActive
    ? state.photoTimeOverride ?? state.timeOfDay
    : state.timeOfDay;
  out.rawWeatherMode = state.photoModeActive
    ? state.photoWeatherOverride ?? state.weatherMode
    : state.weatherMode;
  out.resolvedTimeOfDay = getEffectiveTimeOfDay(out.rawTimeOfDay, elapsedSec);
  out.resolvedWeather = getEffectiveWeatherMode(
    out.rawWeatherMode,
    elapsedSec,
    season,
  );
  return out;
}

/**
 * Nur der Laternen-Glow-Faktor, ohne die volle Frame-Interpolation.
 * Laternen und Lichterketten (potenziell viele Instanzen) brauchen
 * ausschließlich diesen Wert; `resolveAtmosphereFrame` pro Instanz
 * und Frame würde dafür zehn Farb-Lerps plus Saison-/Wetterlogik
 * rechnen. Der Wert entspricht exakt dem `lanternGlowFactor` der
 * vollen Auflösung (Preset-Interpolation, im Sternengarten auf
 * mindestens 1,42 angehoben; Wetter/Saison ändern ihn nicht).
 */
/**
 * Roh-Tageszeit (inkl. `'auto'`, nach Foto-Override) ohne
 * Ergebnisobjekt — für Per-Instanz-Verbraucher pro Frame
 * (Laternen, Lichterketten), die nur diesen Wert brauchen.
 * Entspricht `getEffectiveAtmosphereModes(state).rawTimeOfDay`.
 */
export function getRawTimeOfDayMode(
  state: AtmosphereModeState,
): TimeOfDayMode {
  return state.photoModeActive
    ? state.photoTimeOverride ?? state.timeOfDay
    : state.timeOfDay;
}

// Laternen-Glow wird pro Laterne/Lichterkette und Frame gelesen,
// hängt aber nur von Modus/Gebiet und der langsamen Zyklusphase ab:
// 50-ms-Bucket-Cache wie beim Wind (windSystem.ts). Die Phase
// bewegt sich in 50 ms um 0,025 % des 200-s-Zyklus — unsichtbar.
let lanternGlowCache: {
  timeMode: TimeOfDayMode;
  areaId: AreaId | undefined;
  bucket: number;
  glow: number;
} | null = null;

export function getLanternGlowFactor(
  timeMode: TimeOfDayMode,
  elapsedSec: number,
  areaId?: AreaId,
): number {
  const bucket = Math.floor(elapsedSec * 20);
  if (
    lanternGlowCache &&
    lanternGlowCache.timeMode === timeMode &&
    lanternGlowCache.areaId === areaId &&
    lanternGlowCache.bucket === bucket
  ) {
    return lanternGlowCache.glow;
  }
  const glow = computeLanternGlowFactor(timeMode, elapsedSec, areaId);
  lanternGlowCache = { timeMode, areaId, bucket, glow };
  return glow;
}

function computeLanternGlowFactor(
  timeMode: TimeOfDayMode,
  elapsedSec: number,
  areaId?: AreaId,
): number {
  let glow: number;
  if (timeMode === 'auto') {
    const phase =
      cycleElapsedSec(elapsedSec, CYCLE_DURATION_SEC) / CYCLE_DURATION_SEC;
    const { a, b, t } = getCycleSegment(phase);
    glow = THREE.MathUtils.lerp(a.lanternGlowFactor, b.lanternGlowFactor, t);
  } else {
    glow = PRESETS[timeMode].lanternGlowFactor;
  }
  if (areaId === 'star-garden') return Math.max(glow, 1.42);
  // Beschattete Welten: Laternen leuchten dort auch tagsüber dezent
  // (areaLightIdentity), statt wie auf der offenen Wiese auszugehen.
  return Math.max(glow, getAreaLightIdentity(areaId).lanternGlowFloor);
}

/**
 * Weiche Frame-Interpolation der Atmosphäre. Erwartet die Rohwerte
 * (`rawTimeOfDay`/`rawWeatherMode`), damit `'auto'` kontinuierlich
 * zwischen den Presets überblendet statt an den Phasengrenzen zu
 * springen. `elapsedSec` kommt von `getAtmosphereElapsedSec`.
 */
export function resolveAtmosphereFrame(
  timeMode: TimeOfDayMode,
  weatherMode: WeatherMode,
  elapsedSec: number,
  out: AtmosphereFrameState,
  areaId?: AreaId,
  seasonState: SeasonState = getSeasonState(),
): void {
  // Frame-Cache (Perf-Pass 3, Paket B): ~15 Verbraucher lösen pro
  // Frame dieselbe Atmosphäre auf (SceneEnvironment, SkyDome,
  // Wetter, Boden-Effekte, Wildlife, Magic, Post-Grading, …), jede
  // Auflösung sind ~40 Farb-Lerps plus Saison-/Gebietslogik. Die
  // Eingaben ändern sich nur mit der langsamen Zyklusphase
  // (200 s/240 s), deshalb 50-ms-Buckets wie beim Wind: In 50 ms
  // bewegt sich die Phase um 0,025 % — kein sichtbarer Schritt,
  // aber alle Verbraucher eines Frames teilen eine Berechnung.
  // `lightningFlash` ist Eingabe (SceneEnvironment setzt ihn vor
  // dem Aufruf) und Teil des Schlüssels (1/64-Quantisierung; der
  // Blitz-Boost bleibt framegenau genug, er klingt über ~0,3 s ab).
  // Kopiert wird in `out`, weil Verbraucher ihr Ergebnis danach
  // mutieren (Herb-/Wärme-Tints in SceneEnvironment).
  const bucket = Math.floor(elapsedSec * 20);
  const flashBucket = Math.round(out.lightningFlash * 64);
  const cache = atmosphereFrameCache;
  if (
    cache &&
    cache.timeMode === timeMode &&
    cache.weatherMode === weatherMode &&
    cache.areaId === areaId &&
    cache.bucket === bucket &&
    cache.flashBucket === flashBucket &&
    cache.season === seasonState.season &&
    cache.blossomFactor === seasonState.blossomFactor &&
    cache.autumnColorFactor === seasonState.autumnColorFactor &&
    cache.leafFallFactor === seasonState.leafFallFactor &&
    cache.snowCoverFactor === seasonState.snowCoverFactor &&
    cache.greennessFactor === seasonState.greennessFactor
  ) {
    copyAtmosphereFrame(cache.state, out);
    return;
  }
  const state = cache?.state ?? createAtmosphereFrameState();
  state.lightningFlash = out.lightningFlash;
  computeAtmosphereFrame(
    timeMode,
    weatherMode,
    bucket / 20,
    state,
    areaId,
    seasonState,
  );
  atmosphereFrameCache = {
    timeMode,
    weatherMode,
    areaId,
    bucket,
    flashBucket,
    season: seasonState.season,
    blossomFactor: seasonState.blossomFactor,
    autumnColorFactor: seasonState.autumnColorFactor,
    leafFallFactor: seasonState.leafFallFactor,
    snowCoverFactor: seasonState.snowCoverFactor,
    greennessFactor: seasonState.greennessFactor,
    state,
  };
  copyAtmosphereFrame(state, out);
}

interface AtmosphereFrameCache {
  timeMode: TimeOfDayMode;
  weatherMode: WeatherMode;
  areaId: AreaId | undefined;
  bucket: number;
  flashBucket: number;
  season: Season;
  blossomFactor: number;
  autumnColorFactor: number;
  leafFallFactor: number;
  snowCoverFactor: number;
  greennessFactor: number;
  state: AtmosphereFrameState;
}

let atmosphereFrameCache: AtmosphereFrameCache | null = null;

/** Alle Felder außer `lightningFlash` (Eingabe des Aufrufers). */
function copyAtmosphereFrame(
  from: AtmosphereFrameState,
  out: AtmosphereFrameState,
): void {
  out.zenithColor.copy(from.zenithColor);
  out.midSkyColor.copy(from.midSkyColor);
  out.horizonColor.copy(from.horizonColor);
  out.groundHazeColor.copy(from.groundHazeColor);
  out.sunDirection.copy(from.sunDirection);
  out.sunPosition.copy(from.sunPosition);
  out.sunColor.copy(from.sunColor);
  out.sunGlowColor.copy(from.sunGlowColor);
  out.sunIntensity = from.sunIntensity;
  out.hemiSkyColor.copy(from.hemiSkyColor);
  out.hemiGroundColor.copy(from.hemiGroundColor);
  out.hemiIntensity = from.hemiIntensity;
  out.rimColor.copy(from.rimColor);
  out.rimIntensity = from.rimIntensity;
  out.envIntensity = from.envIntensity;
  out.starIntensity = from.starIntensity;
  out.fireflyFactor = from.fireflyFactor;
  out.butterflyFactor = from.butterflyFactor;
  out.lanternGlowFactor = from.lanternGlowFactor;
  out.cloudFactor = from.cloudFactor;
  out.fogFactor = from.fogFactor;
  out.rainFactor = from.rainFactor;
  out.snowFactor = from.snowFactor;
  out.blossomFactor = from.blossomFactor;
  out.autumnColorFactor = from.autumnColorFactor;
  out.leafFallFactor = from.leafFallFactor;
  out.snowCoverFactor = from.snowCoverFactor;
  out.rainbowFactor = from.rainbowFactor;
  out.cloudCoverBias = from.cloudCoverBias;
  out.cloudScale = from.cloudScale;
  out.starDensityScale = from.starDensityScale;
  out.auroraHueShift = from.auroraHueShift;
  out.horizonGlowScale = from.horizonGlowScale;
}

function computeAtmosphereFrame(
  timeMode: TimeOfDayMode,
  weatherMode: WeatherMode,
  elapsedSec: number,
  out: AtmosphereFrameState,
  areaId?: AreaId,
  seasonState: SeasonState = getSeasonState(),
): void {
  const resolvedWeather = getEffectiveWeatherMode(
    weatherMode,
    elapsedSec,
    seasonState.season,
  );

  if (timeMode === 'auto') {
    const phase =
      cycleElapsedSec(elapsedSec, CYCLE_DURATION_SEC) / CYCLE_DURATION_SEC;
    const { a, b, t } = getCycleSegment(phase);

    out.zenithColor.copy(a.zenith).lerp(b.zenith, t);
    out.midSkyColor.copy(a.midSky).lerp(b.midSky, t);
    out.horizonColor.copy(a.horizon).lerp(b.horizon, t);
    out.groundHazeColor.copy(a.groundHaze).lerp(b.groundHaze, t);
    out.sunDirection.copy(a.sunDir).lerp(b.sunDir, t).normalize();
    out.sunColor.copy(a.sunColor).lerp(b.sunColor, t);
    out.sunGlowColor.copy(a.sunGlow).lerp(b.sunGlow, t);
    out.sunIntensity = THREE.MathUtils.lerp(a.sunIntensity, b.sunIntensity, t);
    out.hemiSkyColor.copy(a.hemiSky).lerp(b.hemiSky, t);
    out.hemiGroundColor.copy(a.hemiGround).lerp(b.hemiGround, t);
    out.hemiIntensity = THREE.MathUtils.lerp(a.hemiIntensity, b.hemiIntensity, t);
    out.rimColor.copy(a.rimColor).lerp(b.rimColor, t);
    out.rimIntensity = THREE.MathUtils.lerp(a.rimIntensity, b.rimIntensity, t);
    out.envIntensity = THREE.MathUtils.lerp(a.envIntensity, b.envIntensity, t);
    out.starIntensity = THREE.MathUtils.lerp(a.starIntensity, b.starIntensity, t);
    out.fireflyFactor = THREE.MathUtils.lerp(a.fireflyFactor, b.fireflyFactor, t);
    out.butterflyFactor = THREE.MathUtils.lerp(a.butterflyFactor, b.butterflyFactor, t);
    out.lanternGlowFactor = THREE.MathUtils.lerp(a.lanternGlowFactor, b.lanternGlowFactor, t);
  } else {
    const p = PRESETS[timeMode];
    out.zenithColor.copy(p.zenith);
    out.midSkyColor.copy(p.midSky);
    out.horizonColor.copy(p.horizon);
    out.groundHazeColor.copy(p.groundHaze);
    out.sunDirection.copy(p.sunDir);
    out.sunColor.copy(p.sunColor);
    out.sunGlowColor.copy(p.sunGlow);
    out.sunIntensity = p.sunIntensity;
    out.hemiSkyColor.copy(p.hemiSky);
    out.hemiGroundColor.copy(p.hemiGround);
    out.hemiIntensity = p.hemiIntensity;
    out.rimColor.copy(p.rimColor);
    out.rimIntensity = p.rimIntensity;
    out.envIntensity = p.envIntensity;
    out.starIntensity = p.starIntensity;
    out.fireflyFactor = p.fireflyFactor;
    out.butterflyFactor = p.butterflyFactor;
    out.lanternGlowFactor = p.lanternGlowFactor;
  }

  // Reset transient weather factors
  out.cloudFactor = 0;
  out.fogFactor = 0;
  out.rainFactor = 0;
  out.snowFactor = 0;
  out.rainbowFactor = 0;
  out.blossomFactor = seasonState.blossomFactor;
  out.autumnColorFactor = seasonState.autumnColorFactor;
  out.leafFallFactor = seasonState.leafFallFactor;
  out.snowCoverFactor = seasonState.snowCoverFactor;

  const nightWeight = THREE.MathUtils.clamp(out.starIntensity, 0, 1);
  // Paket B: Wetterfarben sind Tages-Grautöne. Ihre Lerps waren
  // teilweise gar nicht nacht-skaliert (Horizont bei bewölkt/
  // neblig/Gewitter, Hemi fast überall) – nachts wurde die
  // Horizont- und damit Fog-Farbe hellgrau (Nebel nachts fast
  // weiß) und legte einen Schleier über die ganze Szene. Alle
  // Wetter-Farb-Lerps laufen jetzt über dayWeight; nachts bleibt
  // die dunkle Nachtpalette führen, das Wetter wirkt dann über
  // Fog-Distanzen, Partikel und Intensitäten statt über helle
  // Grautöne.
  // Nichtlinear: Helle Wetterziele (Schnee-/Nebelhorizont) würden
  // selbst mit 12 % Lerp-Gewicht die lineare Nacht-Luminanz
  // verdoppeln; mit der Potenz sind sie bei voller Nacht aus und
  // in der Dämmerung schon deutlich zurückgenommen.
  const dayWeight = Math.pow(1 - nightWeight, 1.6);
  // Regen-Horizont: Tag-/Nachtziel stetig mischen. Vorher schaltete
  // `nightWeight > 0.5` binär zwischen hellem Regen-Grau und dunklem
  // Nacht-Horizont um – im Auto-Zyklus sprang die Fog-/Horizontfarbe
  // in der Dämmerung sichtbar in einem Frame. Jetzt blendet das Ziel
  // über die Dämmerung und das Lerp-Gewicht folgt derselben Kurve.
  const rainNightBlend = THREE.MathUtils.smoothstep(nightWeight, 0.35, 0.75);
  RAIN_HORIZON_SCRATCH.copy(RAIN_HORIZON).lerp(RAIN_NIGHT_HORIZON, rainNightBlend);
  const rainHorizonWeight = Math.max(dayWeight, rainNightBlend);

  if (resolvedWeather === 'cloudy') {
    out.zenithColor.lerp(CLOUDY_ZENITH, 0.62 * dayWeight);
    out.midSkyColor.lerp(CLOUDY_MID, 0.65 * dayWeight);
    out.horizonColor.lerp(CLOUDY_HORIZON, 0.65 * dayWeight);
    out.groundHazeColor.lerp(CLOUDY_HAZE, 0.55 * dayWeight);
    out.hemiSkyColor.lerp(CLOUDY_HEMI_SKY, 0.52 * dayWeight);
    out.sunIntensity *= 0.72;
    out.envIntensity *= 0.88;
    out.starIntensity *= 0.18;
    out.butterflyFactor *= 0.45;
    out.cloudFactor = 0.82;
  } else if (resolvedWeather === 'foggy') {
    out.zenithColor.lerp(FOGGY_ZENITH, 0.78 * dayWeight);
    out.midSkyColor.lerp(FOGGY_MID, 0.82 * dayWeight);
    out.horizonColor.lerp(FOGGY_HORIZON, 0.88 * dayWeight);
    out.groundHazeColor.lerp(FOGGY_HAZE, 0.88 * dayWeight);
    out.hemiSkyColor.lerp(FOGGY_HEMI_SKY, 0.75 * dayWeight);
    out.sunIntensity *= 0.52;
    out.envIntensity *= 0.78;
    out.starIntensity *= 0.05;
    out.butterflyFactor *= 0.22;
    out.fogFactor = 1.0;
    out.cloudFactor = 0.42;
  } else if (resolvedWeather === 'light-rain') {
    // Gentle sun shower: radiant sunlight + fine raindrops => rainbow conditions!
    out.zenithColor.lerp(RAIN_ZENITH, 0.38 * dayWeight);
    out.midSkyColor.lerp(RAIN_MID, 0.42 * dayWeight);
    out.horizonColor.lerp(RAIN_HORIZON_SCRATCH, 0.48 * rainHorizonWeight);
    out.groundHazeColor.lerp(RAIN_HAZE, 0.4 * dayWeight);
    out.hemiSkyColor.lerp(RAIN_HEMI_SKY, 0.38 * dayWeight);
    out.sunIntensity *= 0.86;
    out.envIntensity *= 0.9;
    out.butterflyFactor *= 0.25;
    out.rainFactor = 0.38;
    out.fogFactor = 0.2;
    out.cloudFactor = 0.35;
    // Regenbogen stetig ein-/ausblenden (vorher Binärschalter:
    // sprang in der Dämmerung in einem Frame an/aus).
    out.rainbowFactor =
      THREE.MathUtils.clamp((out.sunIntensity - 0.35) / 0.4, 0, 1) *
      THREE.MathUtils.clamp((0.7 - nightWeight) / 0.35, 0, 1);
  } else if (resolvedWeather === 'rain') {
    out.zenithColor.lerp(RAIN_ZENITH, 0.58 * dayWeight);
    out.midSkyColor.lerp(RAIN_MID, 0.62 * dayWeight);
    out.horizonColor.lerp(RAIN_HORIZON_SCRATCH, 0.65 * rainHorizonWeight);
    out.groundHazeColor.lerp(RAIN_HAZE, 0.55 * dayWeight);
    out.hemiSkyColor.lerp(RAIN_HEMI_SKY, 0.48 * dayWeight);
    out.sunIntensity *= 0.6;
    out.envIntensity *= 0.82;
    out.starIntensity *= 0.12;
    out.butterflyFactor *= 0.08;
    out.fireflyFactor *= 0.25;
    out.rainFactor = 0.72;
    out.cloudFactor = 0.65;
    out.fogFactor = 0.35;
    out.rainbowFactor =
      0.65 *
      THREE.MathUtils.clamp((out.sunIntensity - 0.45) / 0.4, 0, 1) *
      THREE.MathUtils.clamp((0.55 - nightWeight) / 0.3, 0, 1);
  } else if (resolvedWeather === 'heavy-rain') {
    out.zenithColor.lerp(RAIN_ZENITH, 0.78 * dayWeight);
    out.midSkyColor.lerp(RAIN_MID, 0.8 * dayWeight);
    out.horizonColor.lerp(RAIN_HORIZON_SCRATCH, 0.82 * rainHorizonWeight);
    out.groundHazeColor.lerp(RAIN_HAZE, 0.72 * dayWeight);
    out.hemiSkyColor.lerp(RAIN_HEMI_SKY, 0.65 * dayWeight);
    out.sunIntensity *= 0.35;
    out.envIntensity *= 0.7;
    out.starIntensity *= 0.02;
    out.butterflyFactor = 0;
    out.fireflyFactor *= 0.1;
    out.rainFactor = 1.0;
    out.cloudFactor = 0.88;
    out.fogFactor = 0.55;
    out.rainbowFactor = 0.0;
  } else if (resolvedWeather === 'snow') {
    // Kühles, helles Winterlicht mit Nebel – aber kein Regen.
    out.zenithColor.lerp(SNOW_ZENITH, 0.66 * dayWeight);
    out.midSkyColor.lerp(SNOW_MID, 0.7 * dayWeight);
    out.horizonColor.lerp(SNOW_HORIZON, 0.72 * dayWeight);
    out.groundHazeColor.lerp(SNOW_HAZE, 0.68 * dayWeight);
    out.hemiSkyColor.lerp(SNOW_HEMI_SKY, 0.6 * dayWeight);
    out.hemiGroundColor.lerp(SNOW_HEMI_GROUND, 0.45 * dayWeight);
    out.sunIntensity *= 0.55;
    out.envIntensity *= 0.85;
    out.starIntensity *= 0.08;
    out.butterflyFactor = 0;
    out.fireflyFactor *= 0.1;
    out.rainFactor = 0;
    out.snowFactor = 1.0;
    out.cloudFactor = 0.72;
    out.fogFactor = 0.45;
    out.rainbowFactor = 0.0;
  } else if (resolvedWeather === 'thunderstorm') {
    out.zenithColor.lerp(THUNDER_ZENITH, 0.88 * dayWeight);
    out.midSkyColor.lerp(THUNDER_MID, 0.9 * dayWeight);
    out.horizonColor.lerp(THUNDER_HORIZON, 0.92 * dayWeight);
    out.groundHazeColor.lerp(THUNDER_HAZE, 0.82 * dayWeight);
    out.hemiSkyColor.lerp(THUNDER_HEMI_SKY, 0.82 * dayWeight);
    out.sunIntensity *= 0.22;
    out.envIntensity *= 0.62;
    out.starIntensity = 0;
    out.butterflyFactor = 0;
    out.fireflyFactor *= 0.05;
    out.rainFactor = 1.25;
    out.cloudFactor = 0.96;
    out.fogFactor = 0.68;
    out.rainbowFactor = 0.0;
  }

  // Saisonale Farbverschiebung (siehe seasons.ts): Blüte im Frühling,
  // warmes Laub im Herbst, kühles Schneelicht im Winter. Bewusst
  // dezent und nachts abgeschwächt, damit Tageszeit/Wetter führen.
  const seasonTintWeight = 1 - nightWeight * 0.85;
  if (seasonState.blossomFactor > 0.01) {
    out.horizonColor.lerp(
      SPRING_BLOSSOM_TINT,
      seasonState.blossomFactor * 0.16 * seasonTintWeight,
    );
    out.hemiGroundColor.lerp(
      SPRING_GREEN_TINT,
      seasonState.blossomFactor * 0.14 * seasonTintWeight,
    );
  }
  if (seasonState.autumnColorFactor > 0.01) {
    out.horizonColor.lerp(
      AUTUMN_TINT,
      seasonState.autumnColorFactor * 0.2 * seasonTintWeight,
    );
    out.groundHazeColor.lerp(
      AUTUMN_TINT,
      seasonState.autumnColorFactor * 0.12 * seasonTintWeight,
    );
    out.hemiGroundColor.lerp(
      AUTUMN_GROUND_TINT,
      seasonState.autumnColorFactor * 0.22 * seasonTintWeight,
    );
    out.butterflyFactor *= 1 - seasonState.autumnColorFactor * 0.5;
  }
  if (seasonState.snowCoverFactor > 0.01) {
    out.zenithColor.lerp(
      WINTER_TINT,
      seasonState.snowCoverFactor * 0.14 * seasonTintWeight,
    );
    out.horizonColor.lerp(
      WINTER_GROUND_TINT,
      seasonState.snowCoverFactor * 0.16 * seasonTintWeight,
    );
    out.hemiGroundColor.lerp(
      WINTER_GROUND_TINT,
      seasonState.snowCoverFactor * 0.28 * seasonTintWeight,
    );
    out.butterflyFactor *= 1 - seasonState.snowCoverFactor * 0.85;
  }

  // Welt-Lichtidentität (areaLightIdentity): Tints/Skalen über
  // Tageszeit+Wetter+Saison. Nachts abgeschwächt, damit die
  // Tageszeit führt; Intensitäts-Skalen gelten immer (Wald bleibt
  // auch nachts dunkler als die offene Wiese). Erste Wiese und
  // Sternengarten sind neutral, dort ändert sich nichts.
  if (areaId && areaId !== 'star-garden') {
    const identity = getAreaLightIdentity(areaId);
    const tints = AREA_TINT_COLORS[areaId];
    const tintWeight = 1 - nightWeight * 0.8;
    if (tints) {
      out.zenithColor.lerp(tints.zenith, identity.zenithTintWeight * tintWeight);
      out.midSkyColor.lerp(tints.midSky, identity.midSkyTintWeight * tintWeight);
      out.horizonColor.lerp(tints.horizon, identity.horizonTintWeight * tintWeight);
      out.groundHazeColor.lerp(tints.horizon, identity.horizonTintWeight * 0.6 * tintWeight);
      out.hemiGroundColor.lerp(tints.hemiGround, identity.hemiGroundTintWeight * tintWeight);
      out.rimColor.lerp(tints.rim, identity.rimTintWeight * tintWeight);
      out.sunColor.lerp(tints.sun, identity.sunTintWeight * tintWeight);
    }
    out.sunIntensity *= identity.sunScale;
    out.hemiIntensity *= identity.hemiScale;
    out.rimIntensity *= identity.rimScale;
    out.envIntensity *= identity.envScale;
    out.lanternGlowFactor = Math.max(
      out.lanternGlowFactor,
      identity.lanternGlowFloor,
    );
    // Glühwürmchen in feuchten Schattenwelten auch in der Dämmerung;
    // bei Starkregen/Gewitter hat das Wetter sie oben schon
    // heruntergeregelt – der Boden gilt nur, wenn sie nicht
    // wetterbedingt fast aus sind.
    if (out.fireflyFactor > 0.02) {
      out.fireflyFactor = Math.max(out.fireflyFactor, identity.fireflyFloor);
    }
  }

  // Himmels-Charakter der Welt in den Frame (SkyDome-Uniforms).
  // Gilt auch für den Sternengarten, dessen Licht-Skalen oben
  // bewusst neutral bleiben.
  const skyIdentity = getAreaLightIdentity(areaId);
  out.cloudCoverBias = skyIdentity.cloudCoverBias;
  out.cloudScale = skyIdentity.cloudScale;
  out.starDensityScale = skyIdentity.starDensityScale;
  out.auroraHueShift = skyIdentity.auroraHueShift;
  out.horizonGlowScale = skyIdentity.horizonGlowScale;

  // Star Garden dreamy nocturnal moonlit sanctuary infusion
  if (areaId === 'star-garden') {
    const nightPreset = PRESETS.night;
    // Stetig statt Binärschalter bei 0,7 (sichtbarer Farbpop beim
    // Wetter-/Tageszeitwechsel im Sternengarten).
    const starMoodBlend = THREE.MathUtils.lerp(
      0.84,
      0.55,
      THREE.MathUtils.smoothstep(out.starIntensity, 0.55, 0.85),
    );
    out.zenithColor.lerp(STAR_GARDEN_ZENITH, starMoodBlend);
    out.midSkyColor.lerp(STAR_GARDEN_MID, starMoodBlend);
    out.horizonColor.lerp(STAR_GARDEN_HORIZON, starMoodBlend * 0.94);
    out.groundHazeColor.lerp(nightPreset.groundHaze, starMoodBlend * 0.92);
    out.hemiSkyColor.lerp(STAR_GARDEN_HEMI_SKY, starMoodBlend * 0.82);
    out.hemiGroundColor.lerp(STAR_GARDEN_HEMI_GROUND, starMoodBlend * 0.8);
    out.sunColor.lerp(STAR_GARDEN_SUN, starMoodBlend * 0.85);
    out.sunGlowColor.lerp(STAR_GARDEN_SUN_GLOW, starMoodBlend * 0.9);
    out.rimColor.lerp(STAR_GARDEN_RIM, 0.72);
    out.sunIntensity = THREE.MathUtils.lerp(out.sunIntensity, 0.74, starMoodBlend * 0.7);
    out.hemiIntensity = THREE.MathUtils.lerp(out.hemiIntensity, 0.56, starMoodBlend * 0.65);
    // Mond-Rim bleibt sichtbar, aber unter dem Weißflächen-Budget
    // (lightingCalibration.ts); vorher 0,52.
    out.rimIntensity = Math.max(out.rimIntensity, 0.42);
    out.envIntensity = THREE.MathUtils.lerp(out.envIntensity, 0.24, starMoodBlend * 0.65);
    out.starIntensity = Math.max(
      out.starIntensity,
      resolvedWeather === 'thunderstorm' ? 0.2 : 0.94,
    );
    out.fireflyFactor = Math.max(
      out.fireflyFactor,
      resolvedWeather === 'heavy-rain' || resolvedWeather === 'thunderstorm' ? 0.28 : 1.0,
    );
    out.lanternGlowFactor = Math.max(out.lanternGlowFactor, 1.42);
  }

  // Momentary lightning flash boost during thunderstorm. Einzige
  // Quelle des Blitz-Boosts: SceneEnvironment darf ihn nicht noch
  // einmal addieren (tat es früher mit +3,4/+1,8 obendrauf – das
  // ergab ein vollständig ausgebranntes Weißbild pro Blitz).
  // Werte so gewählt, dass der Blitz als heller Moment lesbar
  // bleibt, ohne jede Weißfläche in die Sättigung zu fahren.
  if (out.lightningFlash > 0.01) {
    out.horizonColor.lerp(LIGHTNING_FLASH_COLOR, out.lightningFlash * 0.85);
    out.midSkyColor.lerp(LIGHTNING_FLASH_COLOR, out.lightningFlash * 0.88);
    out.zenithColor.lerp(LIGHTNING_FLASH_COLOR, out.lightningFlash * 0.92);
    out.hemiSkyColor.lerp(LIGHTNING_FLASH_COLOR, out.lightningFlash * 0.9);
    out.sunIntensity += out.lightningFlash * 2.2;
    out.hemiIntensity += out.lightningFlash * 1.2;
  }

  out.sunPosition.copy(out.sunDirection).multiplyScalar(28);
}
