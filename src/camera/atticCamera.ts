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

import {
  GARDEN_HOUSE_CENTER,
  GARDEN_HOUSE_INTERIOR_HALF_D,
  GARDEN_HOUSE_INTERIOR_HALF_W,
  getGardenHouseCameraFloorRange,
} from '../world/gardenHouseLayout';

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

/**
 * Orbit-Grenzen je Etage im Follow-Modus — eine Quelle für
 * GardenCamera (Limits-Sync) und die Snap-Pose, damit die geprüfte
 * Pose nicht im nächsten Frame von den Grenzen wieder verzogen wird.
 */
export const HOUSE_CONTROL_LIMITS: Record<GardenHouseFloor, ControlLimits> = {
  ground: {
    minDistance: 0.85,
    maxDistance: 2.75,
    minPolarAngle: 0.62,
    maxPolarAngle: Math.PI / 2 - 0.06,
  },
  attic: {
    minDistance: 0.75,
    maxDistance: 2.35,
    minPolarAngle: 0.72,
    maxPolarAngle: 1.72,
  },
};

/**
 * Klemmt eine Kamera-Pose (Position relativ zum Target) auf Distanz-
 * und Polarwinkel-Grenzen, Blickrichtung (Azimut) bleibt erhalten.
 * Ohne das schiebt OrbitControls.update() eine Snap-Pose, die z. B.
 * durch Obstruction-Kürzung unter minDistance liegt, entlang der
 * Achse wieder heraus — im Dachboden ggf. durch Dach/Wand, worauf
 * der Haus-Clamp sie seitlich verzieht (Kamera „kämpft“).
 */
export function clampCameraPoseToLimits(
  target: CharacterAnchor,
  position: CharacterAnchor,
  limits: ControlLimits,
): CharacterAnchor {
  const dx = position.x - target.x;
  const dy = position.y - target.y;
  const dz = position.z - target.z;
  const radius = Math.hypot(dx, dy, dz);
  if (radius < 1e-6) {
    return {
      x: target.x,
      y: target.y + limits.minDistance,
      z: target.z,
    };
  }
  const clampedRadius = Math.min(
    limits.maxDistance,
    Math.max(limits.minDistance, radius),
  );
  const polar = Math.acos(Math.min(1, Math.max(-1, dy / radius)));
  const clampedPolar = Math.min(
    limits.maxPolarAngle,
    Math.max(limits.minPolarAngle, polar),
  );
  const azimuth = Math.atan2(dx, dz);
  const sinPolar = Math.sin(clampedPolar);
  return {
    x: target.x + clampedRadius * sinPolar * Math.sin(azimuth),
    y: target.y + clampedRadius * Math.cos(clampedPolar),
    z: target.z + clampedRadius * sinPolar * Math.cos(azimuth),
  };
}

/**
 * Wechsel in den Follow-Modus, während die Figur im Haus steht, die
 * Kamera aber außerhalb des Höhenbands der aktuellen Etage ist
 * (z. B. Free-Kamera im Erdgeschoss, Figur auf dem Dachboden):
 * Snap statt Glide, sonst zieht der Recenter-Glide Kamera und
 * Target durch die Geschossdecke.
 */
export function shouldSnapCameraOnFollowResume(options: {
  playerInsideHouse: boolean;
  cameraY: number;
  floorMinY: number;
  floorMaxY: number;
}): boolean {
  return (
    options.playerInsideHouse &&
    (options.cameraY < options.floorMinY || options.cameraY > options.floorMaxY)
  );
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

/**
 * Orbit-Grenzen im Wohnhaus. Der Raum ist nur ca. 4,8 × 4,0 m groß
 * (Dachboden schmaler); die früheren Maximaldistanzen (3,45/3,25 m)
 * und steilen Polarwinkel lagen fast immer außerhalb von Wänden,
 * Decke oder Dachschräge. Die Kamera wurde dann per Achsen-Clamping
 * seitlich an der Wand entlanggeschoben, was Drehzentrum und
 * Abstand scheinbar springen ließ. Die engeren Grenzen halten die
 * Figur in naher Perspektive im Bild; die verbleibende Kollision
 * löst `houseCameraBoxFraction` entlang der Blickachse.
 *
 * Bewusst dieselbe Objektidentität wie HOUSE_CONTROL_LIMITS: Zwei
 * gleich aussehende Kopien könnten bei einer späteren Anpassung
 * auseinanderlaufen und Snap-Pose gegen OrbitControls kämpfen lassen.
 */
export const HOUSE_CAMERA_LIMITS = HOUSE_CONTROL_LIMITS;

/**
 * Near-Plane der Kamera. Außen bleibt 0,20 m für gute Tiefenpräzision
 * bei far = 240 m. Im Gartenhaus darf die Kamera aber bis 0,14 m an
 * Innenwände und noch näher an vorstehende Vorhänge/Möbel kommen;
 * mit near = 0,20 m schnitt die Near-Plane diese opaken Flächen auf
 * und ließ Geometrie scheinbar durch Vorhänge/Wände scheinen. Innen
 * genügen 0,05 m, weil die Sichtweite dort durch den Raum begrenzt ist.
 */
export const CAMERA_NEAR_OUTDOOR = 0.2;
export const CAMERA_NEAR_HOUSE = 0.05;

export function resolveCameraNearPlane(insideHouse: boolean): number {
  return insideHouse ? CAMERA_NEAR_HOUSE : CAMERA_NEAR_OUTDOOR;
}

/** Abstand der Kamera zur Innenwandfläche (Wandstärke). */
export const HOUSE_CAMERA_WALL_MARGIN = 0.14;

export interface CameraOffset {
  x: number;
  y: number;
  z: number;
}

/**
 * Größte Fraktion des gewünschten Kamera-Offsets (Target → Kamera),
 * bei der die Kamera noch im Hausinneren bleibt: Seitenwände,
 * Boden/Decke bzw. Dachschräge. Die Richtung vom Target zur Kamera
 * bleibt erhalten – nur die Distanz schrumpft. Dadurch bleibt die
 * Figur exakt im Drehzentrum, statt dass ein Achsen-Clamp die
 * Kamera seitlich versetzt und die nächste Orbit-Drehung von einer
 * verfälschten Pose aus startet.
 */
export function houseCameraBoxFraction(
  target: CameraOffset,
  offset: CameraOffset,
  floor: GardenHouseFloor,
  baseGroundY: number,
): number {
  const length = Math.hypot(offset.x, offset.y, offset.z);
  if (length < 1e-6) return 1;

  let halfW = GARDEN_HOUSE_INTERIOR_HALF_W - HOUSE_CAMERA_WALL_MARGIN;
  if (floor === 'attic') halfW = Math.min(halfW, 1.48);
  const halfD = GARDEN_HOUSE_INTERIOR_HALF_D - HOUSE_CAMERA_WALL_MARGIN;

  let fraction = 1;
  const clampAxis = (
    targetCoord: number,
    offsetCoord: number,
    min: number,
    max: number,
  ) => {
    if (offsetCoord > 1e-9) {
      fraction = Math.min(fraction, (max - targetCoord) / offsetCoord);
    } else if (offsetCoord < -1e-9) {
      fraction = Math.min(fraction, (min - targetCoord) / offsetCoord);
    }
  };
  clampAxis(
    target.x,
    offset.x,
    GARDEN_HOUSE_CENTER.x - halfW,
    GARDEN_HOUSE_CENTER.x + halfW,
  );
  clampAxis(
    target.z,
    offset.z,
    GARDEN_HOUSE_CENTER.z - halfD,
    GARDEN_HOUSE_CENTER.z + halfD,
  );

  // Höhenbereich hängt im Dachboden von der x-Position (Dachschräge)
  // ab. Der Höhen-Clamp verkürzt die Fraktion und verschiebt damit
  // die Endposition (und die dortige Dachhöhe), also iterieren, bis
  // die Endposition stabil im erlaubten Höhenbereich liegt.
  for (let iteration = 0; iteration < 24; iteration++) {
    const endX = target.x + offset.x * Math.max(0, fraction);
    const { minY, maxY } = getGardenHouseCameraFloorRange(
      endX,
      baseGroundY,
      floor,
    );
    const before = fraction;
    clampAxis(target.y, offset.y, minY, maxY);
    if (Math.abs(fraction - before) < 1e-10) break;
  }
  // Kleine Sicherheits-Schrumpfung: An der Dachschräge konvergiert
  // die Iteration nur langsam; 0,1 % Distanz (ca. 2 mm) stellt
  // sicher, dass die Endposition wirklich unter der Schräge liegt.
  if (floor === 'attic' && fraction < 1) fraction *= 0.999;

  return Math.min(1, Math.max(0, fraction));
}

/**
 * Angewandte Kamera-Distanz im Haus: Schrumpfen (Wand/Möbel im Weg,
 * Zoom-in) wirkt sofort, damit die Kamera nie durch eine Wand sieht;
 * Wachsen (Drehung in den freien Raum) wird gedämpft, damit sie
 * nicht weit herausspringt. Gearbeitet wird mit der Distanz statt
 * einer Fraktion, damit ein Zoom die Glättung nicht verfälscht.
 */
export function resolveHouseCameraDistance(
  previousAppliedDistance: number | null,
  desiredDistance: number,
  allowedDistance: number,
  deltaSeconds: number,
): number {
  const target = Math.min(desiredDistance, allowedDistance);
  if (previousAppliedDistance === null || target <= previousAppliedDistance) {
    return target;
  }
  const lambda = 5.5;
  const t = 1 - Math.exp(-lambda * Math.max(0, deltaSeconds));
  return Math.min(
    target,
    previousAppliedDistance + (target - previousAppliedDistance) * t,
  );
}
