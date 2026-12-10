import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  applyControlLimits,
  houseFollowTarget,
  HOUSE_FOLLOW_TARGET_HEIGHT,
  readControlLimits,
  shouldSnapCameraOnFloorChange,
  TRANSITION_CONTROL_LIMITS,
} from './atticCamera';
import {
  clampCameraInsideGardenHouse,
  GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_CENTER,
  GARDEN_HOUSE_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_ZONE_SPOTS,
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
});
