import { clamp, clamp01, layeredNoise } from './ecosystemMath';

/**
 * Räumliches Windfeld (reine Logik).
 *
 * Das globale Windsystem (`world/windSystem`) liefert Stärke und
 * Richtung; dieses Feld macht daraus einen ortsabhängigen Zustand:
 * Böenfronten wandern mit dem Wind über die Fläche (Phase aus der
 * Projektion der Position auf die Windrichtung), Turbulenz aus
 * geschichtetem Rauschen lenkt die Richtung lokal ab, und Hindernisse
 * (Baum, Haus, Hecke) erzeugen Windschatten. Pflanzen an verschiedenen
 * Orten schwingen dadurch versetzt statt synchron, nahe Pflanzen
 * bleiben ähnlich.
 */

export interface BaseWind {
  /** Globale Windstärke inkl. Böen, ~0.1..1.6 (siehe windSystem). */
  strength: number;
  /** Richtung, in die der Wind weht (Radiant, XZ-Ebene). */
  directionRad: number;
}

export interface WindObstacle {
  x: number;
  z: number;
  radius: number;
  /** Abschirmung im Kern 0..1. */
  shelter: number;
}

export interface WindFieldSample {
  /** Lokale Stärke inkl. Böe und Windschatten. */
  strength: number;
  /** Lokale Richtung (Radiant, XZ-Ebene). */
  directionRad: number;
  vectorX: number;
  vectorZ: number;
  /** Böenfaktor um 1 an diesem Ort. */
  gustFactor: number;
  /** Windschatten-Faktor 0..1 (1 = ungeschützt). */
  shelterFactor: number;
  /**
   * Schwing-Phase für Pflanzenbewegung: enthält die wandernde
   * Böenfront, daher ortsabhängig statt global synchron.
   */
  phase: number;
}

/** Geschwindigkeit, mit der Böenfronten über die Fläche laufen (m/s). */
export const GUST_FRONT_SPEED = 3.2;

export function sampleWindField(
  base: BaseWind,
  x: number,
  z: number,
  elapsedSec: number,
  obstacles: readonly WindObstacle[] = [],
): WindFieldSample {
  const t = Number.isFinite(elapsedSec) ? elapsedSec : 0;
  const baseStrength = Math.max(0, base.strength);
  const dirX = Math.cos(base.directionRad);
  const dirZ = Math.sin(base.directionRad);

  // Böenfront: Punkte weiter windabwärts erleben die Böe später.
  const alongWind = x * dirX + z * dirZ;
  const acrossWind = -x * dirZ + z * dirX;
  const frontPhase = alongWind * 0.42 - t * (0.55 + baseStrength * 0.9);
  const gustWave =
    Math.sin(frontPhase) * 0.55 +
    Math.sin(frontPhase * 0.37 + acrossWind * 0.21 + 1.3) * 0.45;
  const turbulence = layeredNoise(x, z, t * 0.35);
  const gustFactor = clamp(1 + gustWave * 0.32 + turbulence * 0.14, 0.45, 1.65);

  // Windschatten: stärkstes Hindernis zählt, weich auslaufend.
  let shelterFactor = 1;
  for (const obstacle of obstacles) {
    const distance = Math.hypot(x - obstacle.x, z - obstacle.z);
    const reach = Math.max(0.1, obstacle.radius) * 2.2;
    if (distance >= reach) continue;
    const falloff = 1 - distance / reach;
    const local = 1 - clamp01(obstacle.shelter) * falloff * falloff;
    shelterFactor = Math.min(shelterFactor, local);
  }

  const strength = baseStrength * gustFactor * shelterFactor;
  // Lokale Ablenkung durch Turbulenz, stärker bei schwachem Grundwind.
  const deflection =
    turbulence * 0.38 * clamp(1.1 - baseStrength * 0.55, 0.25, 1);
  const directionRad = base.directionRad + deflection;

  return {
    strength,
    directionRad,
    vectorX: Math.cos(directionRad),
    vectorZ: Math.sin(directionRad),
    gustFactor,
    shelterFactor,
    phase: frontPhase + turbulence * 0.8,
  };
}

export interface PlantSway {
  /** Neigung um die X-Achse (Radiant). */
  tiltX: number;
  /** Neigung um die Z-Achse (Radiant). */
  tiltZ: number;
  /** Drehung um die Y-Achse (Torsion, Radiant). */
  twistY: number;
  /** Amplitude 0..~0.16, für Blüten-Nachlauf etc. */
  amplitude: number;
}

/**
 * Pflanzenbewegung aus einem Windfeld-Sample: Dauerneigung in
 * Windrichtung plus Schwingen mit der ortsabhängigen Phase.
 * `flexibility` 0..1 (steifer Stängel..weiches Gras), `heightScale`
 * skaliert mit der Pflanzenhöhe.
 */
export function plantSwayFromWind(
  sample: WindFieldSample,
  elapsedSec: number,
  flexibility = 0.6,
  heightScale = 1,
): PlantSway {
  const flex = clamp01(flexibility);
  const t = Number.isFinite(elapsedSec) ? elapsedSec : 0;
  const amplitude =
    (0.012 + sample.strength * 0.075) * (0.35 + flex) * Math.max(0, heightScale);
  const swing = Math.sin(t * 1.45 + sample.phase);
  const swingCross = Math.cos(t * 1.08 + sample.phase * 0.72);
  return {
    tiltZ: swing * amplitude + sample.vectorX * sample.strength * 0.035 * flex,
    tiltX:
      swingCross * amplitude * 0.72 -
      sample.vectorZ * sample.strength * 0.035 * flex,
    twistY: Math.sin(t * 0.65 + sample.phase * 0.55) * amplitude * 0.22,
    amplitude,
  };
}
