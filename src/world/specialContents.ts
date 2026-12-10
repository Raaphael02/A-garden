import type { AreaId } from '../storage/saveSchema';
import type {
  EffectiveTimeOfDay,
  EffectiveWeatherMode,
} from './atmosphereCatalog';

/**
 * Pure Logik der besonderen Inhalte (Paket D):
 * geisterhafte Naturwesen, Traumzustand der Quelllichtung,
 * Unterwasser-Ansicht des Teichs und die Zeitverzerrung des
 * Sternengartens. Darstellung lebt in SpecialContentsLayer,
 * Wachstum liest den Zeitfaktor in growthEngine, Audio liest
 * Traum-/Unterwasser-Stärke über die geteilten Werte unten
 * (gleiches Muster wie der Wasserstand in waterLevel.ts).
 */

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/* ------------------------------------------------------------------ */
/* Geisterhafte Naturwesen                                             */
/* ------------------------------------------------------------------ */

export type NatureSpiritSpeciesId = 'dew-fox' | 'moss-sprite' | 'star-moth';

export interface NatureSpiritSpecies {
  id: NatureSpiritSpeciesId;
  name: string;
  areaIds: ReadonlyArray<AreaId>;
  /** Grundfarbe / Leuchtfarbe für die Darstellung. */
  color: string;
  glowColor: string;
  scale: number;
  /** Abstand, ab dem das Wesen neugierig näher kommt / flieht. */
  curiousRadius: number;
  shyRadius: number;
  hoverHeight: number;
}

export const NATURE_SPIRITS: ReadonlyArray<NatureSpiritSpecies> = [
  {
    id: 'dew-fox',
    name: 'Taufuchs',
    areaIds: ['secret-grove', 'memory-forest'],
    color: '#bfe6dd',
    glowColor: '#7fe8c8',
    scale: 1,
    curiousRadius: 6.5,
    shyRadius: 1.6,
    hoverHeight: 0.42,
  },
  {
    id: 'moss-sprite',
    name: 'Mooswichtel',
    areaIds: ['memory-forest', 'whispering-brook'],
    color: '#cdeac0',
    glowColor: '#a5e88a',
    scale: 0.72,
    curiousRadius: 5.5,
    shyRadius: 1.3,
    hoverHeight: 0.55,
  },
  {
    id: 'star-moth',
    name: 'Sternenfalter',
    areaIds: ['star-garden', 'evening-field'],
    color: '#e3dcff',
    glowColor: '#b9a5ff',
    scale: 0.6,
    curiousRadius: 7,
    shyRadius: 1.8,
    hoverHeight: 1.05,
  },
];

/**
 * Sichtbarkeit 0..1: Wesen sind Dämmerungs-/Nachtbewohner, mögen
 * Nebel und leichten Regen, verschwinden bei Gewitter/Starkregen
 * und tagsüber fast vollständig (selten = nicht Dauer-Deko).
 */
export function getNatureSpiritActivity(
  species: NatureSpiritSpecies,
  areaId: AreaId,
  timeOfDay: EffectiveTimeOfDay,
  weather: EffectiveWeatherMode,
): number {
  if (!species.areaIds.includes(areaId)) return 0;
  const timeFactor =
    timeOfDay === 'night'
      ? 1
      : timeOfDay === 'golden'
        ? 0.85
        : timeOfDay === 'morning'
          ? 0.35
          : 0.05;
  const weatherFactor =
    weather === 'foggy'
      ? 1
      : weather === 'clear'
        ? 0.9
        : weather === 'cloudy'
          ? 0.8
          : weather === 'light-rain'
            ? 0.65
            : weather === 'snow'
              ? 0.45
              : weather === 'rain'
                ? 0.3
                : 0.05; // heavy-rain / thunderstorm
  return clamp01(timeFactor * weatherFactor);
}

export type NatureSpiritMood = 'wander' | 'curious' | 'play' | 'flee';

export interface NatureSpiritState {
  speciesId: NatureSpiritSpeciesId;
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  mood: NatureSpiritMood;
  /** Verbleibende Zeit im aktuellen Verhalten (s). */
  moodTimer: number;
  phase: number;
}

export function createNatureSpiritState(
  speciesId: NatureSpiritSpeciesId,
  x: number,
  z: number,
  phase = 0,
): NatureSpiritState {
  return {
    speciesId,
    x,
    z,
    vx: 0,
    vz: 0,
    yaw: phase,
    mood: 'wander',
    moodTimer: 4,
    phase,
  };
}

export interface NatureSpiritStepInput {
  deltaSec: number;
  elapsedSec: number;
  playerX: number;
  playerZ: number;
  /** Spielergeschwindigkeit (m/s) – schnelles Nähern verscheucht. */
  playerSpeed: number;
  homeX: number;
  homeZ: number;
  homeRadius: number;
}

/**
 * Eigenständiges Verhalten: umherstreifen, bei ruhigem Spieler
 * neugierig näher kommen und um ihn spielen, bei zu nahem/schnellem
 * Spieler fliehen. Deterministisch (Phase statt Zufall), träge
 * Beschleunigung statt Teleport/Springen. Mutiert `state`.
 */
export function stepNatureSpirit(
  state: NatureSpiritState,
  species: NatureSpiritSpecies,
  input: NatureSpiritStepInput,
): NatureSpiritState {
  const dt = Math.min(Math.max(input.deltaSec, 0), 0.1);
  if (dt <= 0) return state;
  const dx = state.x - input.playerX;
  const dz = state.z - input.playerZ;
  const playerDist = Math.hypot(dx, dz);

  state.moodTimer -= dt;
  if (playerDist < species.shyRadius || (playerDist < 3 && input.playerSpeed > 3.2)) {
    state.mood = 'flee';
    state.moodTimer = Math.max(state.moodTimer, 1.6);
  } else if (state.moodTimer <= 0) {
    if (playerDist < species.curiousRadius && input.playerSpeed < 1.2) {
      state.mood = state.mood === 'curious' ? 'play' : 'curious';
      state.moodTimer = 5;
    } else {
      state.mood = 'wander';
      state.moodTimer = 6;
    }
  } else if (state.mood === 'flee' && playerDist > species.curiousRadius) {
    state.mood = 'wander';
    state.moodTimer = 4;
  }

  let targetX: number;
  let targetZ: number;
  let speed = 0.55;
  const t = input.elapsedSec;
  if (state.mood === 'wander') {
    const a = t * 0.11 + state.phase;
    targetX = input.homeX + Math.cos(a) * input.homeRadius * 0.75;
    targetZ = input.homeZ + Math.sin(a * 1.31) * input.homeRadius * 0.6;
  } else if (state.mood === 'curious') {
    // In respektvollem Abstand vor dem Spieler schweben.
    const inv = playerDist > 0.001 ? 1 / playerDist : 0;
    targetX = input.playerX + dx * inv * (species.shyRadius + 0.9);
    targetZ = input.playerZ + dz * inv * (species.shyRadius + 0.9);
    speed = 0.9;
  } else if (state.mood === 'play') {
    const a = t * 0.9 + state.phase;
    targetX = input.playerX + Math.cos(a) * (species.shyRadius + 1.1);
    targetZ = input.playerZ + Math.sin(a) * (species.shyRadius + 1.1);
    speed = 1.5;
  } else {
    const inv = playerDist > 0.001 ? 1 / playerDist : 0;
    targetX = state.x + dx * inv * 4;
    targetZ = state.z + dz * inv * 4;
    speed = 2.4;
  }

  // Zuhause-Leine: Wesen verlassen ihr Gebiet nicht.
  const homeDx = targetX - input.homeX;
  const homeDz = targetZ - input.homeZ;
  const homeDist = Math.hypot(homeDx, homeDz);
  if (homeDist > input.homeRadius) {
    targetX = input.homeX + (homeDx / homeDist) * input.homeRadius;
    targetZ = input.homeZ + (homeDz / homeDist) * input.homeRadius;
  }

  const tx = targetX - state.x;
  const tz = targetZ - state.z;
  const dist = Math.hypot(tx, tz);
  const desiredVx = dist > 0.05 ? (tx / dist) * Math.min(speed, dist) : 0;
  const desiredVz = dist > 0.05 ? (tz / dist) * Math.min(speed, dist) : 0;
  const blend = 1 - Math.exp(-dt * 2.2);
  state.vx += (desiredVx - state.vx) * blend;
  state.vz += (desiredVz - state.vz) * blend;
  state.x += state.vx * dt;
  state.z += state.vz * dt;
  if (Math.hypot(state.vx, state.vz) > 0.08) {
    state.yaw = Math.atan2(state.vx, state.vz);
  }
  return state;
}

/* ------------------------------------------------------------------ */
/* Traumzustand (geheime Lichtung / Quelllichtung)                     */
/* ------------------------------------------------------------------ */

export const DREAM_AREA_ID: AreaId = 'secret-grove';
export const DREAM_CENTER = { x: 2.4, z: -2.2 }; // = SECRET_GROVE_SPRING_CENTER
export const DREAM_RADIUS = 7.5;
export const DREAM_PERIOD_SEC = 300;
export const DREAM_ACTIVE_SEC = 75;

export interface DreamState {
  /** 0 = wach, 1 = voller Traum (weich ein-/ausgeblendet). */
  strength: number;
  active: boolean;
  /** Farbton-Drehung für Licht/Partikel (Grad, nur im Traum wirksam). */
  hueShiftDeg: number;
}

/**
 * Die Lichtung „träumt“ einmal pro Periode für ~75 s, am stärksten
 * nachts/in der Dämmerung und bei Nebel; tagsüber bleibt es ein
 * kaum merklicher Schimmer. Deterministisch aus der Atmosphärenzeit.
 */
export function getDreamState(
  elapsedSec: number,
  timeOfDay: EffectiveTimeOfDay,
  weather: EffectiveWeatherMode,
): DreamState {
  const t = Number.isFinite(elapsedSec) ? elapsedSec : 0;
  const phase = ((t % DREAM_PERIOD_SEC) + DREAM_PERIOD_SEC) % DREAM_PERIOD_SEC;
  const fadeIn = smoothstep(0, 14, phase);
  const fadeOut = 1 - smoothstep(DREAM_ACTIVE_SEC - 14, DREAM_ACTIVE_SEC, phase);
  const windowFactor = phase < DREAM_ACTIVE_SEC ? Math.min(fadeIn, fadeOut) : 0;
  const timeFactor =
    timeOfDay === 'night' ? 1 : timeOfDay === 'golden' ? 0.8 : timeOfDay === 'morning' ? 0.45 : 0.18;
  const weatherFactor = weather === 'foggy' ? 1 : weather === 'thunderstorm' ? 0.35 : 0.85;
  const strength = clamp01(windowFactor * timeFactor * weatherFactor);
  return {
    strength,
    active: strength > 0.03,
    hueShiftDeg: strength * 42,
  };
}

/** Räumlicher Abfall des Traums um die Quelle (0..1). */
export function getDreamSpatialFactor(x: number, z: number): number {
  const dist = Math.hypot(x - DREAM_CENTER.x, z - DREAM_CENTER.z);
  return 1 - smoothstep(DREAM_RADIUS * 0.45, DREAM_RADIUS, dist);
}

/* ------------------------------------------------------------------ */
/* Unterwasser-Ansicht (Teich der ersten Wiese)                        */
/* ------------------------------------------------------------------ */

/**
 * Eintauchtiefe der Ansicht 0..1: steigt, wenn die Kamera tief über
 * dem Teich steht (die Kamera kann nicht unter die Wasserfläche –
 * die Ansicht wird stattdessen „klar“ und gedämpft, siehe
 * GardenPond-Opacity und Akustik). `normalizedPondDistance` kommt
 * aus terrainMath (1 = Uferlinie).
 */
export function getUnderwaterImmersion(
  normalizedPondDistance: number,
  cameraHeightAboveWater: number,
): number {
  const nearFactor = 1 - smoothstep(0.85, 1.9, normalizedPondDistance);
  const lowFactor = 1 - smoothstep(0.25, 1.6, cameraHeightAboveWater);
  return clamp01(nearFactor * lowFactor);
}

export interface UnderwaterQuality {
  plantCount: number;
  bubbleCount: number;
  lightRayCount: number;
  fishCount: number;
}

export function getUnderwaterQuality(highQuality: boolean): UnderwaterQuality {
  return highQuality
    ? { plantCount: 14, bubbleCount: 60, lightRayCount: 5, fishCount: 5 }
    : { plantCount: 7, bubbleCount: 20, lightRayCount: 2, fishCount: 3 };
}

/* ------------------------------------------------------------------ */
/* Zeitverzerrung (Sternengarten)                                      */
/* ------------------------------------------------------------------ */

export const TIME_DISTORTION_AREA_ID: AreaId = 'star-garden';
export const TIME_DISTORTION_CENTER = { x: 0, z: 0 };
export const TIME_DISTORTION_RADIUS = 6.5;
/** Zeit läuft im Kern mit 35 % – Wachstum & lokale Animationen. */
export const TIME_DISTORTION_MIN_FACTOR = 0.35;

/**
 * Lokaler Zeitfaktor 0.35..1 mit weichem Rand. Außerhalb des
 * Sternengartens immer 1 (keine globale Zeitänderung).
 */
export function getTimeDistortionFactor(
  areaId: AreaId,
  x: number,
  z: number,
): number {
  if (areaId !== TIME_DISTORTION_AREA_ID) return 1;
  const dist = Math.hypot(
    x - TIME_DISTORTION_CENTER.x,
    z - TIME_DISTORTION_CENTER.z,
  );
  const core = 1 - smoothstep(TIME_DISTORTION_RADIUS * 0.55, TIME_DISTORTION_RADIUS, dist);
  return 1 - core * (1 - TIME_DISTORTION_MIN_FACTOR);
}

/** Lokale Animationszeit aus realer Zeit (für Phasen-Akkumulation). */
export function getDistortedDelta(
  deltaSec: number,
  areaId: AreaId,
  x: number,
  z: number,
): number {
  if (!Number.isFinite(deltaSec) || deltaSec <= 0) return 0;
  return deltaSec * getTimeDistortionFactor(areaId, x, z);
}

/* ------------------------------------------------------------------ */
/* Geteilte Laufzeitwerte für Audio/Teich (kein Store-Render)          */
/* ------------------------------------------------------------------ */

let sharedUnderwaterImmersion = 0;
let sharedDreamStrength = 0;

export function setSharedUnderwaterImmersion(value: number): void {
  sharedUnderwaterImmersion = clamp01(value);
}
export function getSharedUnderwaterImmersion(): number {
  return sharedUnderwaterImmersion;
}
export function setSharedDreamStrength(value: number): void {
  sharedDreamStrength = clamp01(value);
}
export function getSharedDreamStrength(): number {
  return sharedDreamStrength;
}
