import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  applyControlLimits,
  clampCameraPoseToLimits,
  houseCameraBoxFraction,
  houseFollowTarget,
  HOUSE_CONTROL_LIMITS,
  HOUSE_CAMERA_LIMITS,
  HOUSE_CAMERA_WALL_MARGIN,
  HOUSE_FOLLOW_TARGET_HEIGHT,
  readControlLimits,
  CAMERA_NEAR_HOUSE,
  CAMERA_NEAR_OUTDOOR,
  resolveCameraNearPlane,
  resolveHouseCameraDistance,
  shouldSnapCameraOnFloorChange,
  shouldSnapCameraOnFollowResume,
  TRANSITION_CONTROL_LIMITS,
} from './atticCamera';
import {
  clampCameraInsideGardenHouse,
  GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_CENTER,
  GARDEN_HOUSE_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_INTERIOR_HALF_D,
  GARDEN_HOUSE_INTERIOR_HALF_W,
  GARDEN_HOUSE_ZONE_SPOTS,
  getGardenHouseCameraFloorRange,
} from '../world/gardenHouseLayout';

describe('Dachboden-Kamera-Target', () => {
  const baseGroundY = 1.25;

  it('Target liegt exakt auf der Spielfigur auf dem Dachboden', () => {
    const character = {
      x: GARDEN_HOUSE_ZONE_SPOTS.atticHatch.x,
      y: baseGroundY + GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y,
      z: GARDEN_HOUSE_ZONE_SPOTS.atticHatch.z,
    };
    const target = houseFollowTarget(character, 'attic', true);
    expect(target.x).toBe(character.x);
    expect(target.z).toBe(character.z);
    expect(target.y).toBeCloseTo(
      character.y + HOUSE_FOLLOW_TARGET_HEIGHT.attic,
    );
    // Target ist über dem Dachbodenboden, nicht im Erdgeschoss.
    expect(target.y).toBeGreaterThan(baseGroundY + GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y);
  });

  it('Erdgeschoss- und Außen-Target bleiben wie bisher', () => {
    const character = { x: -9, y: baseGroundY + GARDEN_HOUSE_FLOOR_LOCAL_Y, z: -6 };
    expect(houseFollowTarget(character, 'ground', true).y).toBeCloseTo(
      character.y + 0.96,
    );
    expect(houseFollowTarget(character, 'ground', false).y).toBeCloseTo(
      character.y + 1.04,
    );
  });

  it('Etagenwechsel im Haus snappt statt durch die Decke zu gleiten', () => {
    expect(
      shouldSnapCameraOnFloorChange({
        prevFloor: 'ground',
        nextFloor: 'attic',
        playerInsideHouse: true,
        followMode: true,
      }),
    ).toBe(true);
    expect(
      shouldSnapCameraOnFloorChange({
        prevFloor: 'attic',
        nextFloor: 'ground',
        playerInsideHouse: true,
        followMode: true,
      }),
    ).toBe(true);
    // Kein Snap ohne Etagenwechsel, außerhalb oder in Free/Photo.
    expect(
      shouldSnapCameraOnFloorChange({
        prevFloor: 'attic',
        nextFloor: 'attic',
        playerInsideHouse: true,
        followMode: true,
      }),
    ).toBe(false);
    expect(
      shouldSnapCameraOnFloorChange({
        prevFloor: 'ground',
        nextFloor: 'attic',
        playerInsideHouse: false,
        followMode: true,
      }),
    ).toBe(false);
    expect(
      shouldSnapCameraOnFloorChange({
        prevFloor: 'ground',
        nextFloor: 'attic',
        playerInsideHouse: true,
        followMode: false,
      }),
    ).toBe(false);
  });

  it('Kamera wird im Dachboden ins Hausinnere geklemmt', () => {
    const cam = new THREE.Vector3(
      GARDEN_HOUSE_CENTER.x + 4,
      baseGroundY + 9,
      GARDEN_HOUSE_CENTER.z - 4,
    );
    clampCameraInsideGardenHouse(cam, baseGroundY, 'attic');
    expect(Math.abs(cam.x - GARDEN_HOUSE_CENTER.x)).toBeLessThanOrEqual(1.481);
    expect(Math.abs(cam.z - GARDEN_HOUSE_CENTER.z)).toBeLessThanOrEqual(1.811);
    expect(cam.y).toBeGreaterThan(
      baseGroundY + GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y,
    );
    expect(cam.y).toBeLessThan(baseGroundY + GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y + 2);
  });

  it('Transition-Grenzen öffnen Polarwinkel/Distanz und lassen sich zurücksetzen', () => {
    const controls = {
      minDistance: 0.78,
      maxDistance: 3.25,
      minPolarAngle: 0.56,
      maxPolarAngle: Math.PI * 0.58,
    };
    const saved = readControlLimits(controls);
    applyControlLimits(controls, TRANSITION_CONTROL_LIMITS);
    expect(controls.minPolarAngle).toBe(0);
    expect(controls.maxPolarAngle).toBe(Math.PI);
    expect(controls.maxDistance).toBeGreaterThan(saved.maxDistance);
    applyControlLimits(controls, saved);
    expect(controls).toEqual(saved);
  });

  it('Snap-Pose wird auf die Dachboden-Grenzen geklemmt (kein Nachschieben durch OrbitControls)', () => {
    const target = { x: -8.79, y: 4.71, z: -7.8 };
    const limits = HOUSE_CONTROL_LIMITS.attic;
    // Zu nah (Obstruction-Kürzung) und zu steil von oben:
    const tooClose = clampCameraPoseToLimits(
      target,
      { x: target.x, y: target.y + 0.5, z: target.z + 0.1 },
      limits,
    );
    const dist = Math.hypot(
      tooClose.x - target.x,
      tooClose.y - target.y,
      tooClose.z - target.z,
    );
    expect(dist).toBeCloseTo(limits.minDistance, 6);
    const polar = Math.acos((tooClose.y - target.y) / dist);
    expect(polar).toBeGreaterThanOrEqual(limits.minPolarAngle - 1e-9);
    expect(polar).toBeLessThanOrEqual(limits.maxPolarAngle + 1e-9);
    // Zu weit und unter Target-Höhe:
    const tooFar = clampCameraPoseToLimits(
      target,
      { x: target.x + 4, y: target.y - 2, z: target.z },
      limits,
    );
    const distFar = Math.hypot(
      tooFar.x - target.x,
      tooFar.y - target.y,
      tooFar.z - target.z,
    );
    expect(distFar).toBeCloseTo(limits.maxDistance, 6);
    expect(Math.acos((tooFar.y - target.y) / distFar)).toBeCloseTo(
      limits.maxPolarAngle,
      6,
    );
    // Gültige Pose bleibt unverändert.
    const ok = { x: target.x + 0.4, y: target.y + 0.44, z: target.z + 1.6 };
    const clampedOk = clampCameraPoseToLimits(target, ok, limits);
    expect(clampedOk.x).toBeCloseTo(ok.x, 6);
    expect(clampedOk.y).toBeCloseTo(ok.y, 6);
    expect(clampedOk.z).toBeCloseTo(ok.z, 6);
  });

  it('Follow-Wiedereinstieg von der falschen Etage snappt statt durch die Decke zu gleiten', () => {
    const atticBand = { floorMinY: 3.0, floorMaxY: 4.6 };
    expect(
      shouldSnapCameraOnFollowResume({
        playerInsideHouse: true,
        cameraY: 1.8,
        ...atticBand,
      }),
    ).toBe(true);
    expect(
      shouldSnapCameraOnFollowResume({
        playerInsideHouse: true,
        cameraY: 3.8,
        ...atticBand,
      }),
    ).toBe(false);
    expect(
      shouldSnapCameraOnFollowResume({
        playerInsideHouse: false,
        cameraY: 1.8,
        ...atticBand,
      }),
    ).toBe(false);
  });
});

describe('Wohnhaus-Kamera beim Drehen (Punkt 6)', () => {
  const baseGroundY = 1.25;

  it('Orbit-Grenzen passen zur Raumgröße und halten die Figur nah', () => {
    for (const floor of ['ground', 'attic'] as const) {
      const limits = HOUSE_CAMERA_LIMITS[floor];
      expect(limits.maxDistance).toBeLessThanOrEqual(2.75);
      expect(limits.minDistance).toBeGreaterThanOrEqual(0.7);
      expect(limits.minDistance).toBeLessThan(limits.maxDistance);
      // Kein Blick fast senkrecht von oben/unten: Decke/Boden lägen
      // sonst näher als die Mindestdistanz.
      expect(limits.minPolarAngle).toBeGreaterThanOrEqual(0.6);
      expect(limits.maxPolarAngle).toBeLessThanOrEqual(1.75);
    }
    expect(HOUSE_CAMERA_LIMITS.attic.maxDistance).toBeLessThan(
      HOUSE_CAMERA_LIMITS.ground.maxDistance,
    );
  });

  it('Box-Fraktion hält die Kamera bei jeder Drehrichtung im Raum und erhält die Richtung', () => {
    const targets = [
      { x: GARDEN_HOUSE_CENTER.x, z: GARDEN_HOUSE_CENTER.z },
      { x: GARDEN_HOUSE_CENTER.x + 1.9, z: GARDEN_HOUSE_CENTER.z + 1.5 },
      { x: GARDEN_HOUSE_CENTER.x - 2.0, z: GARDEN_HOUSE_CENTER.z - 1.6 },
    ];
    for (const floor of ['ground', 'attic'] as const) {
      const floorY =
        baseGroundY +
        (floor === 'attic'
          ? GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y
          : GARDEN_HOUSE_FLOOR_LOCAL_Y);
      for (const t of targets) {
        const target = {
          x: floor === 'attic' ? GARDEN_HOUSE_CENTER.x + (t.x - GARDEN_HOUSE_CENTER.x) * 0.6 : t.x,
          y: floorY + HOUSE_FOLLOW_TARGET_HEIGHT[floor],
          z: t.z,
        };
        for (let i = 0; i < 72; i++) {
          const azimuth = (i / 72) * Math.PI * 2;
          for (const polar of [
            HOUSE_CAMERA_LIMITS[floor].minPolarAngle,
            1.1,
            HOUSE_CAMERA_LIMITS[floor].maxPolarAngle,
          ]) {
            const dist = HOUSE_CAMERA_LIMITS[floor].maxDistance;
            const offset = {
              x: dist * Math.sin(polar) * Math.sin(azimuth),
              y: dist * Math.cos(polar),
              z: dist * Math.sin(polar) * Math.cos(azimuth),
            };
            const fraction = houseCameraBoxFraction(
              target,
              offset,
              floor,
              baseGroundY,
            );
            expect(fraction).toBeGreaterThan(0);
            expect(fraction).toBeLessThanOrEqual(1);
            const cam = {
              x: target.x + offset.x * fraction,
              y: target.y + offset.y * fraction,
              z: target.z + offset.z * fraction,
            };
            const halfW =
              floor === 'attic'
                ? 1.48
                : GARDEN_HOUSE_INTERIOR_HALF_W - HOUSE_CAMERA_WALL_MARGIN;
            expect(Math.abs(cam.x - GARDEN_HOUSE_CENTER.x)).toBeLessThanOrEqual(halfW + 1e-9);
            expect(Math.abs(cam.z - GARDEN_HOUSE_CENTER.z)).toBeLessThanOrEqual(
              GARDEN_HOUSE_INTERIOR_HALF_D - HOUSE_CAMERA_WALL_MARGIN + 1e-9,
            );
            const { minY, maxY } = getGardenHouseCameraFloorRange(
              cam.x,
              baseGroundY,
              floor,
            );
            expect(cam.y).toBeGreaterThanOrEqual(minY - 1e-9);
            expect(cam.y).toBeLessThanOrEqual(maxY + 1e-9);
            // Richtung Target → Kamera unverändert (Figur bleibt
            // Drehzentrum), nur die Distanz schrumpft.
            const applied = Math.hypot(
              cam.x - target.x,
              cam.y - target.y,
              cam.z - target.z,
            );
            if (applied > 1e-6) {
              expect((cam.x - target.x) / applied).toBeCloseTo(offset.x / dist, 9);
              expect((cam.z - target.z) / applied).toBeCloseTo(offset.z / dist, 9);
            }
          }
        }
      }
    }
  });

  it('Distanz schrumpft sofort (kein Wanddurchschauen) und wächst gedämpft (kein Weitspringen)', () => {
    // Wand rückt in den Weg: sofort auf die erlaubte Distanz.
    expect(resolveHouseCameraDistance(2.4, 2.4, 0.9, 1 / 60)).toBe(0.9);
    // Zoom-in wirkt sofort, ohne Nachpumpen der Glättung.
    expect(resolveHouseCameraDistance(1.2, 0.9, 2.0, 1 / 60)).toBe(0.9);
    // Drehung in den freien Raum: nur ein Teil des Wegs pro Frame,
    // monoton und ohne Überschwingen über Wunsch/erlaubt hinaus.
    let applied = 0.9;
    for (let frame = 0; frame < 240; frame++) {
      const next = resolveHouseCameraDistance(applied, 2.4, 2.4, 1 / 60);
      expect(next).toBeGreaterThanOrEqual(applied);
      expect(next).toBeLessThanOrEqual(2.4);
      applied = next;
    }
    expect(applied).toBeCloseTo(2.4, 2);
    // Erster Frame im Haus übernimmt die geprüfte Pose direkt.
    expect(resolveHouseCameraDistance(null, 2.15, 2.15, 1 / 60)).toBe(2.15);
  });
});

describe('Hauskamera Near-Plane und Limits-Quelle', () => {
  it('verwendet innen eine kleinere Near-Plane als außen', () => {
    expect(resolveCameraNearPlane(true)).toBe(CAMERA_NEAR_HOUSE);
    expect(resolveCameraNearPlane(false)).toBe(CAMERA_NEAR_OUTDOOR);
    expect(CAMERA_NEAR_HOUSE).toBeLessThan(HOUSE_CAMERA_WALL_MARGIN);
    expect(CAMERA_NEAR_OUTDOOR).toBe(0.2);
  });

  it('Haus-Orbitlimits haben nur eine gemeinsame Quelle', () => {
    expect(HOUSE_CAMERA_LIMITS).toBe(HOUSE_CONTROL_LIMITS);
  });
});
