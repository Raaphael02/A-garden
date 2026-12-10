import type { AreaId } from '../storage/saveSchema';
import { isOnGardenHousePorchOrInside } from '../world/gardenHouseLayout';
import {
  SECRET_GROVE_SPRING_CENTER,
  TREEHOUSE_DECK_RADIUS,
  getNormalizedPondDistance,
  getWhisperingBrookChannelMetrics,
} from '../world/terrainMath';

/**
 * Reine Logik für Schrittgeräusche: Untergrund-Heuristik aus
 * Area/Position, Schritt-Timing aus der `gaitPhase` des Charakters
 * und Lautstärke aus dem Tempo. Die eigentliche Klangsynthese liegt
 * in `gentleSounds.playFootstepSound`.
 *
 * Untergrund-Heuristik (bewusst einfach und dokumentiert, keine
 * Kollisions-/Materialdatenbank):
 * - Gartenhaus (innen + Veranda) und die Holzbrücke auf der ersten
 *   Wiese sowie das Baumhaus-Deck (erhöht, `y > 1.2`) → `wood`.
 * - Gewächshaus-Innenraum und Teich-/Bach-/Quellufer → `gravel`
 *   (Kies bzw. Ufersteine).
 * - Sternengarten-Terrasse um das Becken → `stone`.
 * - Erdwege auf der ersten Wiese (Polylinien wie in `GardenPath`)
 *   → `earth` in der Wegmitte, `gravel` am Wegrand.
 * - Erinnerungswald und geheime Lichtung → `earth` (Waldboden).
 * - Alles andere (Wiesen, Abendfeld, Sonnenlichtung …) → `grass`.
 */

export type FootstepSurface = 'grass' | 'earth' | 'stone' | 'wood' | 'gravel';

export interface FootstepSurfaceOptions {
  /** Spielfigur steht im Gartenhaus (Holzfußboden). */
  insideHouse?: boolean;
  /** Höhe der Spielfigur – unterscheidet Baumhaus-Deck vom Boden darunter. */
  y?: number;
}

// Erdweg-Polylinien der ersten Wiese (Hauptweg + Teich-Abzweig,
// Koordinaten wie in `world/props/GardenPath.tsx`).
const FIRST_MEADOW_PATHS: Array<Array<[number, number]>> = [
  [
    [0.4, 9.2],
    [-0.35, 5.4],
    [-1.15, 1.8],
    [-2.35, -0.8],
    [-3.3, -2.1],
  ],
  [
    [-0.95, 2.1],
    [0.1, 0.5],
    [1.15, -0.95],
    [1.85, -1.95],
  ],
];

function distanceToSegment(
  x: number,
  z: number,
  ax: number,
  az: number,
  bx: number,
  bz: number,
): number {
  const abx = bx - ax;
  const abz = bz - az;
  const lengthSq = abx * abx + abz * abz;
  const t =
    lengthSq > 0
      ? Math.min(1, Math.max(0, ((x - ax) * abx + (z - az) * abz) / lengthSq))
      : 0;
  return Math.hypot(x - (ax + abx * t), z - (az + abz * t));
}

function distanceToFirstMeadowPaths(x: number, z: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (const path of FIRST_MEADOW_PATHS) {
    for (let i = 0; i < path.length - 1; i++) {
      const [ax, az] = path[i];
      const [bx, bz] = path[i + 1];
      best = Math.min(best, distanceToSegment(x, z, ax, az, bx, bz));
    }
  }
  return best;
}

/** Holzbrücke zur Sonnenlichtung (Position/Drehung wie in GardenCharacter3D). */
function isOnFirstMeadowBridge(x: number, z: number): boolean {
  const dx = x - 14.0;
  const dz = z - -10.8;
  const cos = Math.cos(0.62);
  const sin = Math.sin(0.62);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  return Math.abs(lx) <= 1.55 && Math.abs(lz) <= 0.74;
}

export function getFootstepSurface(
  areaId: AreaId,
  x: number,
  z: number,
  options: FootstepSurfaceOptions = {},
): FootstepSurface {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return 'grass';
  if (options.insideHouse) return 'wood';

  switch (areaId) {
    case 'first-meadow': {
      if (isOnGardenHousePorchOrInside(x, z)) return 'wood';
      if (isOnFirstMeadowBridge(x, z)) return 'wood';
      const pondDist = getNormalizedPondDistance(x, z);
      if (pondDist >= 0.92 && pondDist <= 1.3) return 'gravel';
      const pathDist = distanceToFirstMeadowPaths(x, z);
      if (pathDist <= 0.45) return 'earth';
      if (pathDist <= 0.85) return 'gravel';
      return 'grass';
    }
    case 'treehouse': {
      const onDeck =
        (options.y ?? 0) > 1.2 && Math.hypot(x, z) <= TREEHOUSE_DECK_RADIUS + 0.4;
      return onDeck ? 'wood' : 'grass';
    }
    case 'greenhouse':
      // Glasradius wie in `weatherShelter` (8.25).
      return Math.hypot(x, z) <= 8.25 ? 'gravel' : 'grass';
    case 'star-garden':
      return Math.hypot(x, z) <= 3.4 ? 'stone' : 'grass';
    case 'memory-forest':
      return 'earth';
    case 'secret-grove': {
      const springDist = Math.hypot(
        x - SECRET_GROVE_SPRING_CENTER.x,
        z - SECRET_GROVE_SPRING_CENTER.z,
      );
      return springDist <= 2.4 ? 'gravel' : 'earth';
    }
    case 'whispering-brook': {
      const { distFromCenter } = getWhisperingBrookChannelMetrics(x, z);
      return distFromCenter <= 1.7 ? 'gravel' : 'grass';
    }
    case 'evening-field':
    case 'sunlit-glade':
    default:
      return 'grass';
  }
}

const TWO_PI = Math.PI * 2;
/**
 * Fußaufsatz-Phasen im Gangzyklus: Die Beinschwingung folgt
 * `sin(gaitPhase)` (siehe GardenCharacter3D), der Fuß setzt bei den
 * Extrema (π/2 und 3π/2) auf – zwei Schritte pro vollem Zyklus.
 */
export const FOOTFALL_PHASES = [Math.PI / 2, (3 * Math.PI) / 2] as const;

/**
 * Anzahl der Fußaufsätze, die zwischen zwei aufeinanderfolgenden
 * `gaitPhase`-Werten (jeweils modulo 2π) überschritten wurden.
 * Annahme: Die Phase läuft nur vorwärts und pro Frame um weniger als
 * einen vollen Zyklus weiter (im Spiel: max. ~0.9 rad/Frame).
 * Gleiche Phase (Stillstand) ergibt 0.
 */
export function countFootfallsBetween(
  previousPhase: number,
  nextPhase: number,
): number {
  if (!Number.isFinite(previousPhase) || !Number.isFinite(nextPhase)) return 0;
  const advance = (((nextPhase - previousPhase) % TWO_PI) + TWO_PI) % TWO_PI;
  if (advance === 0) return 0;
  const start = ((previousPhase % TWO_PI) + TWO_PI) % TWO_PI;
  let count = 0;
  for (const phase of FOOTFALL_PHASES) {
    const offset = (((phase - start) % TWO_PI) + TWO_PI) % TWO_PI;
    // Aufsätze strikt nach der Startphase bis einschließlich Zielphase.
    if (offset > 0 && offset <= advance) count += 1;
  }
  return count;
}

/**
 * Lautstärke 0..1 aus dem horizontalen Tempo: unterhalb von
 * ~0.25 m/s (Schleichen/Anlaufen) unhörbar, Gehen (~1.65 m/s)
 * deutlich leiser als Rennen (~5.4 m/s).
 */
export function getFootstepVolume(horizontalSpeed: number): number {
  if (!Number.isFinite(horizontalSpeed) || horizontalSpeed <= 0.25) return 0;
  const t = Math.min(1, (horizontalSpeed - 0.25) / 4.6);
  return 0.25 + t * 0.75;
}

/** Schritte nur am Boden, stehend und mit Mindesttempo hörbar machen. */
export function isFootstepAudible(params: {
  grounded: boolean;
  pose: string;
  horizontalSpeed: number;
}): boolean {
  return (
    params.grounded &&
    params.pose === 'stand' &&
    getFootstepVolume(params.horizontalSpeed) > 0
  );
}
