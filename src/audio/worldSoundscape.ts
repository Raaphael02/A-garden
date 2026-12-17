import type { AreaId } from '../storage/saveSchema';
import type {
  EffectiveTimeOfDay,
  EffectiveWeatherMode,
} from '../world/atmosphereCatalog';
import {
  isWeatherRaining,
  isWeatherSnowing,
} from '../world/atmosphereCatalog';
import type { BirdVoiceSpecies } from './gentleSounds';

/**
 * Akustische Identität je Welt/Area als reine, testbare Logik.
 *
 * Bisher unterschieden sich die Gebiete fast nur durch die Tonleiter:
 * gleiches 2,1-s-Raster, gleiche Klangfarbe, gleicher Wind/Regen.
 * Dieses Profil gibt jeder Welt eigenes Tempo, Dichte, Timbre,
 * Vegetations-/Wind-/Regencharakter und eigene Tier-/Ereignisraten.
 * `gentleSounds.ts` spielt das Profil über das vorhandene
 * Audiosystem (Buses, Faltungshall, Raumakustik) – kein zweites
 * System. Alle Gewinne sind bewusst leise: Musik bleibt Hintergrund.
 */

export interface WorldMusicProfile {
  /** Beschreibung der Stimmung (Doku/UI, nicht abgespielt). */
  mood: string;
  /** Abstand zwischen Melodieschritten (ms), zufällig in diesem Bereich. */
  stepMsMin: number;
  stepMsMax: number;
  /** Wahrscheinlichkeit einer Pause statt eines Tons (Atem der Phrase). */
  restProbability: number;
  waveform: OscillatorType;
  /** Tiefpass der Melodie (Hz) – Klangfarbe/Instrumentierung. */
  filterHz: number;
  melodyGain: number;
  padGain: number;
  /** Pad-Akkord alle N Schritte. */
  padEverySteps: number;
  /** Wahrscheinlichkeit eines leisen Harmonietons zur Melodie. */
  harmonyProbability: number;
  /** Schritte pro Phrase; danach längere Atempause. */
  phraseSteps: number;
  attackSec: number;
  decaySec: number;
}

export interface WorldAmbienceProfile {
  /** Grundgewinn der Windschicht bei ruhigem Wetter. */
  windGain: number;
  windFilterHz: number;
  /** Blätter-/Vegetationsrascheln (eigene Schicht über dem Wind). */
  leafGain: number;
  leafFilterHz: number;
  /** Regencharakter der Oberfläche (Glas hell, Wald dumpf, Stein …). */
  rainGainScale: number;
  rainFilterHz: number;
  /** Ereignisraten 0..1 pro Detail-Tick (vor Zeit/Wetter-Modulation). */
  birdRate: number;
  cricketRate: number;
  dropletRate: number;
  frogRate: number;
  owlRate: number;
  chimeRate: number;
  /** Holzknarren (Baumhaus) / Glas- oder Steingeräusche. */
  creakRate: number;
  birdSpecies: readonly BirdVoiceSpecies[];
}

export interface WorldSoundscapeProfile {
  areaId: AreaId;
  music: WorldMusicProfile;
  ambience: WorldAmbienceProfile;
}

const PROFILES: Record<AreaId, WorldSoundscapeProfile> = {
  'first-meadow': {
    areaId: 'first-meadow',
    music: {
      mood: 'Helle pastorale Harfe, entspanntes Gehen',
      stepMsMin: 1900, stepMsMax: 2900, restProbability: 0.22,
      waveform: 'sine', filterHz: 2600, melodyGain: 0.026, padGain: 0.017,
      padEverySteps: 4, harmonyProbability: 0.18, phraseSteps: 8,
      attackSec: 0.05, decaySec: 2.6,
    },
    ambience: {
      windGain: 0.015, windFilterHz: 320, leafGain: 0.006, leafFilterHz: 2400,
      rainGainScale: 1, rainFilterHz: 2200,
      birdRate: 0.5, cricketRate: 0.55, dropletRate: 0.4, frogRate: 0.3,
      owlRate: 0.05, chimeRate: 0.08, creakRate: 0,
      birdSpecies: ['robin', 'blue-tit', 'goldfinch'],
    },
  },
  'memory-forest': {
    areaId: 'memory-forest',
    music: {
      mood: 'Tiefe, langsame Holzflöten-/Dulcimer-Töne, viel Stille',
      stepMsMin: 2800, stepMsMax: 4600, restProbability: 0.42,
      waveform: 'triangle', filterHz: 1100, melodyGain: 0.024, padGain: 0.02,
      padEverySteps: 3, harmonyProbability: 0.1, phraseSteps: 6,
      attackSec: 0.12, decaySec: 3.8,
    },
    ambience: {
      windGain: 0.011, windFilterHz: 240, leafGain: 0.013, leafFilterHz: 1700,
      rainGainScale: 0.72, rainFilterHz: 1300,
      birdRate: 0.34, cricketRate: 0.18, dropletRate: 0.22, frogRate: 0,
      owlRate: 0.4, chimeRate: 0, creakRate: 0.06,
      birdSpecies: ['wren', 'robin'],
    },
  },
  'evening-field': {
    areaId: 'evening-field',
    music: {
      mood: 'Warmes, gedämpftes Streich-/Sägezahn-Pad im Abendlicht',
      stepMsMin: 2400, stepMsMax: 3800, restProbability: 0.3,
      waveform: 'sawtooth', filterHz: 520, melodyGain: 0.02, padGain: 0.022,
      padEverySteps: 3, harmonyProbability: 0.26, phraseSteps: 8,
      attackSec: 0.18, decaySec: 3.4,
    },
    ambience: {
      windGain: 0.02, windFilterHz: 380, leafGain: 0.008, leafFilterHz: 2000,
      rainGainScale: 0.95, rainFilterHz: 2000,
      birdRate: 0.3, cricketRate: 0.75, dropletRate: 0.05, frogRate: 0,
      owlRate: 0.12, chimeRate: 0.05, creakRate: 0.03,
      birdSpecies: ['swallow', 'goldfinch'],
    },
  },
  treehouse: {
    areaId: 'treehouse',
    music: {
      mood: 'Luftige Kalimba in der Krone, etwas verspielter',
      stepMsMin: 1500, stepMsMax: 2400, restProbability: 0.16,
      waveform: 'sine', filterHz: 3400, melodyGain: 0.024, padGain: 0.012,
      padEverySteps: 5, harmonyProbability: 0.22, phraseSteps: 10,
      attackSec: 0.02, decaySec: 1.9,
    },
    ambience: {
      windGain: 0.026, windFilterHz: 460, leafGain: 0.02, leafFilterHz: 2800,
      rainGainScale: 0.85, rainFilterHz: 2400,
      birdRate: 0.55, cricketRate: 0.3, dropletRate: 0.08, frogRate: 0,
      owlRate: 0.2, chimeRate: 0.3, creakRate: 0.34,
      birdSpecies: ['blue-tit', 'wren', 'swallow'],
    },
  },
  'star-garden': {
    areaId: 'star-garden',
    music: {
      mood: 'Kristalline Glocken, sehr sparsam, lange Ausklänge',
      stepMsMin: 3200, stepMsMax: 5400, restProbability: 0.48,
      waveform: 'sine', filterHz: 4200, melodyGain: 0.022, padGain: 0.014,
      padEverySteps: 4, harmonyProbability: 0.14, phraseSteps: 5,
      attackSec: 0.03, decaySec: 4.6,
    },
    ambience: {
      windGain: 0.009, windFilterHz: 280, leafGain: 0.002, leafFilterHz: 1500,
      rainGainScale: 0.8, rainFilterHz: 2600,
      birdRate: 0.12, cricketRate: 0.4, dropletRate: 0.5, frogRate: 0.08,
      owlRate: 0.18, chimeRate: 0.16, creakRate: 0,
      birdSpecies: ['robin'],
    },
  },
  greenhouse: {
    areaId: 'greenhouse',
    music: {
      mood: 'Warme Glasharmonika, feucht und geborgen',
      stepMsMin: 2200, stepMsMax: 3400, restProbability: 0.28,
      waveform: 'sine', filterHz: 1900, melodyGain: 0.023, padGain: 0.019,
      padEverySteps: 4, harmonyProbability: 0.3, phraseSteps: 8,
      attackSec: 0.09, decaySec: 3.1,
    },
    ambience: {
      windGain: 0.004, windFilterHz: 200, leafGain: 0.005, leafFilterHz: 1900,
      // Regen prasselt hell aufs Glas statt dumpf auf Erde.
      rainGainScale: 1.35, rainFilterHz: 3800,
      birdRate: 0.16, cricketRate: 0.1, dropletRate: 0.62, frogRate: 0.14,
      owlRate: 0, chimeRate: 0.06, creakRate: 0.1,
      birdSpecies: ['blue-tit'],
    },
  },
  'secret-grove': {
    areaId: 'secret-grove',
    music: {
      mood: 'Heilige Quelle: weiche Glocken über Wasser',
      stepMsMin: 2600, stepMsMax: 4200, restProbability: 0.38,
      waveform: 'sine', filterHz: 3000, melodyGain: 0.023, padGain: 0.016,
      padEverySteps: 4, harmonyProbability: 0.2, phraseSteps: 6,
      attackSec: 0.07, decaySec: 4.0,
    },
    ambience: {
      windGain: 0.008, windFilterHz: 260, leafGain: 0.011, leafFilterHz: 2100,
      rainGainScale: 0.7, rainFilterHz: 1400,
      birdRate: 0.28, cricketRate: 0.24, dropletRate: 0.58, frogRate: 0.2,
      owlRate: 0.24, chimeRate: 0.1, creakRate: 0.04,
      birdSpecies: ['wren', 'robin'],
    },
  },
  'sunlit-glade': {
    areaId: 'sunlit-glade',
    music: {
      mood: 'Helle akustische Zupftöne, offen und sonnig',
      stepMsMin: 1700, stepMsMax: 2600, restProbability: 0.18,
      waveform: 'triangle', filterHz: 3000, melodyGain: 0.025, padGain: 0.014,
      padEverySteps: 4, harmonyProbability: 0.2, phraseSteps: 9,
      attackSec: 0.03, decaySec: 2.2,
    },
    ambience: {
      windGain: 0.018, windFilterHz: 360, leafGain: 0.012, leafFilterHz: 2600,
      rainGainScale: 0.92, rainFilterHz: 2100,
      birdRate: 0.6, cricketRate: 0.5, dropletRate: 0.1, frogRate: 0,
      owlRate: 0.04, chimeRate: 0.04, creakRate: 0.02,
      birdSpecies: ['goldfinch', 'swallow', 'blue-tit'],
    },
  },
  'whispering-brook': {
    areaId: 'whispering-brook',
    music: {
      mood: 'Fließende Wassertropfen-Chimes, Musik tritt hinter den Bach',
      stepMsMin: 2300, stepMsMax: 3700, restProbability: 0.36,
      waveform: 'sine', filterHz: 2400, melodyGain: 0.019, padGain: 0.013,
      padEverySteps: 5, harmonyProbability: 0.16, phraseSteps: 7,
      attackSec: 0.04, decaySec: 3.0,
    },
    ambience: {
      windGain: 0.01, windFilterHz: 250, leafGain: 0.014, leafFilterHz: 1800,
      rainGainScale: 0.75, rainFilterHz: 1500,
      birdRate: 0.36, cricketRate: 0.22, dropletRate: 0.66, frogRate: 0.26,
      owlRate: 0.22, chimeRate: 0.03, creakRate: 0.05,
      birdSpecies: ['wren', 'robin', 'blue-tit'],
    },
  },
};

export function getWorldSoundscapeProfile(
  areaId: AreaId,
): WorldSoundscapeProfile {
  return PROFILES[areaId] ?? PROFILES['first-meadow'];
}

export interface SoundscapeMix {
  /** Faktor auf den Musik-Bus (Nacht/Wetter/Innen leiser). */
  musicGainScale: number;
  /** Faktor auf das Schritt-Intervall (>1 = langsamer). */
  stepMsScale: number;
  windGain: number;
  windFilterHz: number;
  leafGain: number;
  leafFilterHz: number;
  rainGain: number;
  rainFilterHz: number;
  birdRate: number;
  cricketRate: number;
  dropletRate: number;
  frogRate: number;
  owlRate: number;
  chimeRate: number;
  creakRate: number;
}

const WEATHER_WIND: Record<EffectiveWeatherMode, number> = {
  clear: 1,
  cloudy: 1.8,
  foggy: 1.3,
  'light-rain': 2.2,
  rain: 3.4,
  'heavy-rain': 4.6,
  thunderstorm: 6.5,
  snow: 1.9,
};

const WEATHER_RAIN_GAIN: Partial<Record<EffectiveWeatherMode, number>> = {
  'light-rain': 0.035,
  rain: 0.065,
  'heavy-rain': 0.095,
  thunderstorm: 0.12,
};

/**
 * Profil + Tageszeit + Wetter + Innen/Außen → konkrete Gewinne/Raten.
 * Morgen: Vogelchor, Musik etwas heller/präsenter. Abend: Grillen,
 * Musik wärmer/langsamer. Nacht: Musik deutlich sparsamer/leiser,
 * Eulen statt Vögel. Regen/Schnee dämpfen Tiere und Musik, Wind und
 * Blätter steigen; im Haus bleiben nur gedämpfte Außenreste.
 */
export function resolveSoundscapeMix(
  areaId: AreaId,
  weather: EffectiveWeatherMode,
  timeOfDay: EffectiveTimeOfDay,
  insideHouse = false,
): SoundscapeMix {
  const { ambience } = getWorldSoundscapeProfile(areaId);
  const raining = isWeatherRaining(weather);
  const snowing = isWeatherSnowing(weather);
  const wet = raining || snowing;

  const timeMusic =
    timeOfDay === 'night' ? 0.55 : timeOfDay === 'golden' ? 0.85 : timeOfDay === 'morning' ? 1.05 : 1;
  const timeStep =
    timeOfDay === 'night' ? 1.45 : timeOfDay === 'golden' ? 1.18 : timeOfDay === 'morning' ? 0.92 : 1;
  const weatherMusic = weather === 'thunderstorm' ? 0.6 : raining ? 0.8 : snowing ? 0.85 : 1;

  const birdTime =
    timeOfDay === 'morning' ? 1.5 : timeOfDay === 'day' ? 1 : timeOfDay === 'golden' ? 0.35 : 0;
  const cricketTime =
    timeOfDay === 'golden' ? 1.4 : timeOfDay === 'night' ? 1.15 : timeOfDay === 'morning' ? 0.25 : 0.1;
  const owlTime = timeOfDay === 'night' ? 1.3 : timeOfDay === 'golden' ? 0.7 : 0;
  const frogTime =
    timeOfDay === 'golden' || timeOfDay === 'night' ? 1.25 : 0.55;

  const outdoor = insideHouse ? 0.22 : 1;
  const animalWeather = wet ? 0.08 : weather === 'foggy' ? 0.55 : 1;

  return {
    musicGainScale: timeMusic * weatherMusic * (insideHouse ? 0.8 : 1),
    stepMsScale: timeStep * (raining ? 1.12 : 1),
    windGain: ambience.windGain * WEATHER_WIND[weather] * outdoor,
    windFilterHz: ambience.windFilterHz * (weather === 'thunderstorm' ? 1.5 : 1),
    leafGain:
      ambience.leafGain *
      Math.min(3.2, WEATHER_WIND[weather]) *
      (snowing ? 0.35 : 1) *
      outdoor,
    leafFilterHz: ambience.leafFilterHz,
    rainGain: (WEATHER_RAIN_GAIN[weather] ?? 0) * ambience.rainGainScale,
    rainFilterHz: insideHouse ? 900 : ambience.rainFilterHz,
    birdRate: clamp01(ambience.birdRate * birdTime * animalWeather * outdoor),
    cricketRate: clamp01(
      ambience.cricketRate * cricketTime * animalWeather * outdoor,
    ),
    dropletRate: clamp01(
      ambience.dropletRate * (raining ? 1.3 : 1) * (insideHouse ? 0.3 : 1),
    ),
    frogRate: clamp01(ambience.frogRate * frogTime * animalWeather * outdoor),
    owlRate: clamp01(ambience.owlRate * owlTime * animalWeather * outdoor),
    chimeRate: clamp01(
      ambience.chimeRate *
        Math.min(2.4, WEATHER_WIND[weather]) *
        outdoor,
    ),
    // Holzknarren ist im Haus kein Außenrest, sondern das Haus
    // selbst: drinnen seltenes Gebälk-Knarren statt Stille,
    // draußen windabhängig (Baumhaus/Stege).
    creakRate: insideHouse
      ? clamp01(0.05 + ambience.creakRate * 0.5)
      : clamp01(ambience.creakRate * Math.min(2, WEATHER_WIND[weather])),
  };
}

/** Nächster Melodie-Index als Random-Walk (keine erkennbare Schleife). */
export function nextMelodyIndex(
  currentIndex: number,
  scaleLength: number,
  randomValue: number,
): number {
  if (scaleLength <= 1) return 0;
  const r = clamp01(randomValue);
  // Schritte: meist ±1, seltener ±2 oder Sprung zur Mitte (Phrase-Anker).
  const step =
    r < 0.34 ? 1 : r < 0.68 ? -1 : r < 0.82 ? 2 : r < 0.94 ? -2 : 0;
  if (step === 0) {
    return Math.floor(scaleLength / 2);
  }
  let next = currentIndex + step;
  // An den Rändern reflektieren statt klemmen (kein Kleben am Randton).
  if (next < 0) next = -next;
  if (next >= scaleLength) next = 2 * (scaleLength - 1) - next;
  return Math.min(scaleLength - 1, Math.max(0, next));
}

/** Abstand bis zum nächsten Musikschritt inkl. Phrasen-Atempause. */
export function nextMusicStepDelayMs(
  profile: WorldMusicProfile,
  stepMsScale: number,
  stepInPhrase: number,
  randomValue: number,
): number {
  const r = clamp01(randomValue);
  const base =
    profile.stepMsMin + r * (profile.stepMsMax - profile.stepMsMin);
  const phraseBreath =
    stepInPhrase > 0 && stepInPhrase % profile.phraseSteps === 0
      ? 1.9
      : 1;
  return Math.round(base * Math.max(0.5, stepMsScale) * phraseBreath);
}

/**
 * Stereo-Pan einer Quelle relativ zur Blickrichtung der Figur.
 * yaw-Konvention wie characterState: Blickrichtung (sin yaw, cos yaw)
 * in der XZ-Ebene. Ergebnis -0.8..0.8, mit Entfernung abgeschwächt,
 * damit ferne Quellen eher mittig/ruhig wirken.
 */
export function relativeStereoPan(
  listenerX: number,
  listenerZ: number,
  listenerYaw: number,
  sourceX: number,
  sourceZ: number,
): number {
  const dx = sourceX - listenerX;
  const dz = sourceZ - listenerZ;
  const distance = Math.hypot(dx, dz);
  if (!Number.isFinite(distance) || distance < 0.001) return 0;
  // Rechtsvektor zur Blickrichtung (sin, cos) ist (-cos, sin)… geprüft:
  // yaw=π (Blick -Z/nördlich) → rechts = +X; yaw=0 (Blick +Z) → -X.
  const rightX = -Math.cos(listenerYaw);
  const rightZ = Math.sin(listenerYaw);
  const side = (dx * rightX + dz * rightZ) / distance;
  const distanceWeight = 1 / (1 + distance * 0.08);
  return clamp(side, -1, 1) * 0.8 * Math.max(0.35, distanceWeight);
}

/**
 * Langsame, deterministische Windböen 0.55..1.45 (Summe zweier
 * Sinusse mit inkommensurablen Perioden – keine hörbare Schleife,
 * aber ohne Zufalls-Sprünge). `phase` trennt Welten/Schichten.
 */
export function gustFactor(elapsedSec: number, phase = 0): number {
  const t = Number.isFinite(elapsedSec) ? elapsedSec : 0;
  const value =
    1 +
    0.28 * Math.sin(t * 0.11 + phase) +
    0.17 * Math.sin(t * 0.043 + phase * 1.7 + 1.3);
  return clamp(value, 0.55, 1.45);
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}
function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}
