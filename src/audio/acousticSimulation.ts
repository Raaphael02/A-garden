import type { AreaId } from '../storage/saveSchema';

/**
 * Akustische Simulation als pure Logik:
 * - Entfernungsdämpfung (invers + Luftabsorption als Tiefpass),
 * - Hindernis-Dämpfung (Okklusion durch Kreis-Hindernisse),
 * - Hall-Parameter je Raumtyp (Nachhallzeit, Wet-Anteil, Early
 *   Reflections, Tiefpass).
 * Angeschlossen in gentleSounds.ts (Convolver + Filter) und in der
 * räumlichen Wasser-Audio-Berechnung. Kein AudioContext hier.
 */

export type AcousticRoomType =
  | 'open-meadow'
  | 'forest'
  | 'canopy'
  | 'glasshouse'
  | 'wooden-house'
  | 'stone-grotto'
  | 'underwater';

export interface AcousticProfile {
  roomType: AcousticRoomType;
  /** Nachhallzeit RT60 (s). */
  reverbTimeSec: number;
  /** Hall-Anteil 0..1 (Wet-Gain relativ zum Dry-Signal). */
  wetMix: number;
  /** Verzögerung der ersten Reflexionen (ms). */
  earlyReflectionMs: number;
  /** Tiefpass-Grenzfrequenz des Raums (Hz). */
  lowpassHz: number;
}

const PROFILES: Record<AcousticRoomType, AcousticProfile> = {
  'open-meadow': { roomType: 'open-meadow', reverbTimeSec: 0.7, wetMix: 0.08, earlyReflectionMs: 18, lowpassHz: 18000 },
  forest: { roomType: 'forest', reverbTimeSec: 1.4, wetMix: 0.16, earlyReflectionMs: 32, lowpassHz: 9000 },
  canopy: { roomType: 'canopy', reverbTimeSec: 1.1, wetMix: 0.13, earlyReflectionMs: 26, lowpassHz: 11000 },
  glasshouse: { roomType: 'glasshouse', reverbTimeSec: 2.2, wetMix: 0.3, earlyReflectionMs: 12, lowpassHz: 14000 },
  'wooden-house': { roomType: 'wooden-house', reverbTimeSec: 0.9, wetMix: 0.18, earlyReflectionMs: 9, lowpassHz: 4200 },
  'stone-grotto': { roomType: 'stone-grotto', reverbTimeSec: 2.8, wetMix: 0.38, earlyReflectionMs: 22, lowpassHz: 6500 },
  underwater: { roomType: 'underwater', reverbTimeSec: 1.8, wetMix: 0.34, earlyReflectionMs: 6, lowpassHz: 750 },
};

export function getAcousticProfile(roomType: AcousticRoomType): AcousticProfile {
  return PROFILES[roomType];
}

/** Raumtyp aus Gebiet + Kontext (Haus innen / Unterwasser dominieren). */
export function resolveAcousticRoomType(
  areaId: AreaId,
  options?: { insideHouse?: boolean; underwaterImmersion?: number },
): AcousticRoomType {
  if ((options?.underwaterImmersion ?? 0) > 0.55) return 'underwater';
  if (options?.insideHouse) return 'wooden-house';
  switch (areaId) {
    case 'memory-forest':
    case 'secret-grove':
    case 'whispering-brook':
      return 'forest';
    case 'treehouse':
      return 'canopy';
    case 'greenhouse':
      return 'glasshouse';
    case 'star-garden':
      return 'stone-grotto';
    default:
      return 'open-meadow';
  }
}

/**
 * Profil inkl. weicher Übergänge: Unterwasser-Eintauchung und
 * Traumzustand senken die Grenzfrequenz und erhöhen den Hall,
 * statt hart umzuschalten.
 */
export function getBlendedAcousticProfile(
  areaId: AreaId,
  options?: {
    insideHouse?: boolean;
    underwaterImmersion?: number;
    dreamStrength?: number;
  },
): AcousticProfile {
  const immersion = clamp01(options?.underwaterImmersion ?? 0);
  const dream = clamp01(options?.dreamStrength ?? 0);
  const base = getAcousticProfile(
    resolveAcousticRoomType(areaId, { insideHouse: options?.insideHouse }),
  );
  const underwater = PROFILES.underwater;
  const lowpassHz = Math.min(
    base.lowpassHz,
    lerp(base.lowpassHz, underwater.lowpassHz, immersion),
  ) * (1 - dream * 0.45);
  return {
    roomType: immersion > 0.55 ? 'underwater' : base.roomType,
    reverbTimeSec: lerp(base.reverbTimeSec, underwater.reverbTimeSec, immersion) + dream * 1.1,
    wetMix: clamp01(lerp(base.wetMix, underwater.wetMix, immersion) + dream * 0.22),
    earlyReflectionMs: lerp(base.earlyReflectionMs, underwater.earlyReflectionMs, immersion),
    lowpassHz: Math.max(320, lowpassHz),
  };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}
function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export interface DistanceAttenuation {
  /** Gain 0..1. */
  gain: number;
  /** Luftabsorption: empfohlener Tiefpass (Hz). */
  lowpassHz: number;
}

/**
 * Inverse Entfernungsdämpfung: 1 innerhalb der Referenzdistanz,
 * danach ~ref/dist, bei maxDistance praktisch still. Hohe Frequenzen
 * gehen mit der Distanz zuerst verloren.
 */
export function getDistanceAttenuation(
  distance: number,
  referenceDistance = 2.5,
  maxDistance = 26,
): DistanceAttenuation {
  const d = Number.isFinite(distance) ? Math.max(0, distance) : maxDistance;
  if (d <= referenceDistance) return { gain: 1, lowpassHz: 18000 };
  if (d >= maxDistance) return { gain: 0, lowpassHz: 900 };
  const inverse = referenceDistance / d;
  const fade = 1 - (d - referenceDistance) / (maxDistance - referenceDistance);
  const gain = clamp01(inverse * (0.35 + 0.65 * fade));
  const lowpassHz = 900 + 17100 * Math.pow(fade, 1.6);
  return { gain, lowpassHz };
}

export interface AcousticObstacle {
  x: number;
  z: number;
  radius: number;
  /** 0 = durchlässig (Hecke), 1 = massiv (Stein/Hauswand). */
  solidity?: number;
}

/**
 * Okklusion der Strecke Quelle→Hörer durch Kreis-Hindernisse.
 * Rückgabe 0 (frei) .. 1 (voll verdeckt). Hindernisse an den
 * Endpunkten (Quelle/Hörer selbst) zählen nicht.
 */
export function getOcclusionFactor(
  sourceX: number,
  sourceZ: number,
  listenerX: number,
  listenerZ: number,
  obstacles: ReadonlyArray<AcousticObstacle>,
): number {
  const dx = listenerX - sourceX;
  const dz = listenerZ - sourceZ;
  const lengthSq = dx * dx + dz * dz;
  if (lengthSq <= 0.0001) return 0;
  let occlusion = 0;
  for (const obstacle of obstacles) {
    const t =
      ((obstacle.x - sourceX) * dx + (obstacle.z - sourceZ) * dz) / lengthSq;
    if (t <= 0.04 || t >= 0.96) continue;
    const closestX = sourceX + dx * t;
    const closestZ = sourceZ + dz * t;
    const dist = Math.hypot(obstacle.x - closestX, obstacle.z - closestZ);
    if (dist >= obstacle.radius) continue;
    const depth = 1 - dist / obstacle.radius;
    const solidity = clamp01(obstacle.solidity ?? 0.8);
    occlusion = Math.max(occlusion, depth * solidity);
  }
  return clamp01(occlusion);
}

export interface SpatialAudioResult {
  gain: number;
  lowpassHz: number;
  occlusion: number;
}

/** Entfernung + Hindernis kombiniert (für räumliche Quellen). */
export function getSpatialAudio(
  sourceX: number,
  sourceZ: number,
  listenerX: number,
  listenerZ: number,
  obstacles: ReadonlyArray<AcousticObstacle> = [],
  referenceDistance = 2.5,
  maxDistance = 26,
): SpatialAudioResult {
  const distance = Math.hypot(listenerX - sourceX, listenerZ - sourceZ);
  const attenuation = getDistanceAttenuation(distance, referenceDistance, maxDistance);
  const occlusion = getOcclusionFactor(sourceX, sourceZ, listenerX, listenerZ, obstacles);
  return {
    gain: attenuation.gain * (1 - occlusion * 0.82),
    lowpassHz: Math.max(420, attenuation.lowpassHz * (1 - occlusion * 0.78)),
    occlusion,
  };
}

/**
 * Stereo-Pan einer Quelle relativ zur Blickrichtung des Hörers
 * (-1 links .. 1 rechts). `listenerYawRad` folgt der Figuren-Konvention
 * (Blickvektor = sin(yaw), cos(yaw) in XZ). Quelle direkt ahead → 0,
 * rechts → positiv, hinter dem Hörer gedämpft Richtung Mitte.
 */
export function getStereoPan(
  sourceX: number,
  sourceZ: number,
  listenerX: number,
  listenerZ: number,
  listenerYawRad: number,
): number {
  const dx = sourceX - listenerX;
  const dz = sourceZ - listenerZ;
  const dist = Math.hypot(dx, dz);
  if (dist < 0.001 || !Number.isFinite(listenerYawRad)) return 0;
  const fwdX = Math.sin(listenerYawRad);
  const fwdZ = Math.cos(listenerYawRad);
  // Rechtsvektor der Figur (Modell blickt bei yaw=0 nach +Z, rechte
  // Hand dann nach -X): R_y(yaw) auf (-1, 0).
  const rightX = -Math.cos(listenerYawRad);
  const rightZ = Math.sin(listenerYawRad);
  const rightAmount = (dx * rightX + dz * rightZ) / dist;
  const forwardAmount = (dx * fwdX + dz * fwdZ) / dist;
  const behindDamp = forwardAmount < 0 ? 0.55 : 1;
  return Math.min(1, Math.max(-1, rightAmount * behindDamp));
}
