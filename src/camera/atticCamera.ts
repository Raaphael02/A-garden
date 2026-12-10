/**
 * Reine Logik für die Kamera im Gartenhaus (Erdgeschoss/Dachboden).
 *
 * Fehlerbild: Beim Betreten des Dachbodens schaute die Kamera auf
 * einen falschen Punkt bzw. durch die Decke. Ursache: Die Spielfigur
 * teleportiert per Leiter-Klick auf die andere Etage, Kamera und
 * Orbit-Target wurden aber per Dämpfung (Glide) vom Erdgeschoss
 * durch die Geschossdecke zum Dachboden gezogen — das Target lag
 * währenddessen in der Geometrie, und die OrbitControls-Grenzen
 * (Polarwinkel/Distanz der neuen Etage) kämpften gegen den Glide.
 *
 * Regeln hier:
 * - Etagenwechsel im Haus (Figur teleportiert): Target sofort auf die
 *   Figur setzen und Kamera direkt auf eine geprüfte Innenpose
 *   setzen, kein Glide durch die Decke.
 * - Glide nur beim Betreten/Verlassen durch die Tür (gleiche Etage),
 *   dabei OrbitControls-Grenzen vorübergehend öffnen, damit sie die
 *   interpolierte Pose nicht verdrehen.
 */

export type GardenHouseFloor = 'ground' | 'attic';

/** Höhe des Kamera-Targets über den Füßen der Spielfigur. */
export const HOUSE_FOLLOW_TARGET_HEIGHT: Record<GardenHouseFloor, number> = {
  ground: 0.96,
  attic: 0.82,
};

export const OUTDOOR_FOLLOW_TARGET_HEIGHT = 1.04;

export interface CharacterAnchor {
  x: number;
  y: number;
  z: number;
}

export function houseFollowTarget(
  character: CharacterAnchor,
  floor: GardenHouseFloor,
  insideHouse: boolean,
): CharacterAnchor {
  return {
    x: character.x,
    y:
      character.y +
      (insideHouse
        ? HOUSE_FOLLOW_TARGET_HEIGHT[floor]
        : OUTDOOR_FOLLOW_TARGET_HEIGHT),
    z: character.z,
  };
}

/**
 * Etagenwechsel, bei dem die Figur teleportiert wurde und die Kamera
 * ohne Glide neu auf die Figur ausgerichtet werden muss. Nur im
 * Follow-Modus und wenn die Figur im Haus ist; in Free/Photo bleibt
 * die vom Spieler gewählte Kadrierung unangetastet.
 */
export function shouldSnapCameraOnFloorChange(options: {
  prevFloor: GardenHouseFloor;
  nextFloor: GardenHouseFloor;
  playerInsideHouse: boolean;
  followMode: boolean;
}): boolean {
  return (
    options.prevFloor !== options.nextFloor &&
    options.playerInsideHouse &&
    options.followMode
  );
}

/** OrbitControls-Grenzen während eines Kamera-Glides (Tür-Eintritt). */
export const TRANSITION_CONTROL_LIMITS = {
  minDistance: 0.1,
  maxDistance: 24,
  minPolarAngle: 0,
  maxPolarAngle: Math.PI,
} as const;

export interface ControlLimits {
  minDistance: number;
  maxDistance: number;
  minPolarAngle: number;
  maxPolarAngle: number;
}

export function applyControlLimits(
  controls: ControlLimits,
  limits: ControlLimits,
): void {
  controls.minDistance = limits.minDistance;
  controls.maxDistance = limits.maxDistance;
  controls.minPolarAngle = limits.minPolarAngle;
  controls.maxPolarAngle = limits.maxPolarAngle;
}

export function readControlLimits(controls: ControlLimits): ControlLimits {
  return {
    minDistance: controls.minDistance,
    maxDistance: controls.maxDistance,
    minPolarAngle: controls.minPolarAngle,
    maxPolarAngle: controls.maxPolarAngle,
  };
}
