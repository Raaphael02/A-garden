import * as THREE from 'three';
import type { AreaId } from '../storage/saveSchema';
import { getArrivalPoseFromPortal } from '../world/areaConnections';
import { getAreaHeight } from '../world/terrainMath';

export const CHARACTER_WALK_SPEED = 1.65;
export const CHARACTER_JOG_SPEED = 3.45;
export const CHARACTER_RUN_SPEED = 5.4;
export const CHARACTER_JUMP_VELOCITY = 4.4;
export const CHARACTER_GRAVITY = 14.5;

export type CharacterLocomotionMode =
  | 'idle'
  | 'walk'
  | 'jog'
  | 'run'
  | 'jump'
  | 'sit'
  | 'sleep';

export type CharacterPoseMode = 'stand' | 'sit' | 'sleep';

export interface CharacterMotionState {
  areaId: AreaId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  vy: number;
  horizontalSpeed: number;
  grounded: boolean;
  locomotionMode: CharacterLocomotionMode;
  gaitPhase: number;
  landingSquash: number;
  interactionTimer: number;
  pose: CharacterPoseMode;
  sitBlend: number;
  sleepBlend: number;
  wakeTimer: number;
  targetPoseX: number;
  targetPoseY: number;
  targetPoseZ: number;
  targetPoseYaw: number;
  standReturnX: number;
  standReturnZ: number;
  consumeTimer: number;
  consumeMode: 'smoke' | 'bake' | null;
}

export interface CharacterVirtualInput {
  moveX: number;
  moveY: number;
  sprint: boolean;
  walk: boolean;
  jumpQueued: boolean;
  lookDeltaX: number;
  lookDeltaY: number;
}

function getAreaSpawnPoint(
  areaId: AreaId,
  fromAreaId?: AreaId | null,
): {
  x: number;
  y: number;
  z: number;
  yaw: number;
} {
  const portalArrival = getArrivalPoseFromPortal(areaId, fromAreaId);
  if (portalArrival) {
    return portalArrival;
  }

  let x = 0.25;
  let z = 3.4;
  if (areaId === 'first-meadow') {
    // (0,25|3,4) lag im Collider der Vogelbad-Laterne (0,45|3,15).
    z = 4.15;
  }
  if (areaId === 'star-garden') {
    x = 0.0;
    z = 3.6;
  } else if (areaId === 'greenhouse') {
    x = 0.0;
    z = 3.2;
  } else if (areaId === 'treehouse') {
    x = 0.0;
    z = 2.0;
    return {
      x,
      y: 2.25,
      z,
      yaw: Math.PI,
    };
  } else if (areaId === 'secret-grove') {
    x = -1.2;
    z = 2.6;
  } else if (areaId === 'sunlit-glade') {
    x = -1.4;
    z = 4.2;
  } else if (areaId === 'whispering-brook') {
    x = -4.2;
    z = 2.4;
  }
  return {
    x,
    y: getAreaHeight(areaId, x, z),
    z,
    yaw: Math.PI, // Facing north into the garden clearing
  };
}

export function getCharacterMaxRadius(areaId: AreaId): number {
  switch (areaId) {
    case 'greenhouse':
      return 36.0;
    case 'star-garden':
      return 42.0;
    case 'secret-grove':
      return 44.0;
    case 'treehouse':
      return 44.0;
    case 'first-meadow':
      return 48.0;
    case 'evening-field':
      return 48.0;
    case 'memory-forest':
      return 48.0;
    case 'whispering-brook':
      return 48.0;
    case 'sunlit-glade':
      return 48.0;
  }
}

const initialSpawn = getAreaSpawnPoint('first-meadow');

export const characterMotionState: CharacterMotionState = {
  areaId: 'first-meadow',
  x: initialSpawn.x,
  y: initialSpawn.y,
  z: initialSpawn.z,
  yaw: initialSpawn.yaw,
  vx: 0,
  vz: 0,
  vy: 0,
  horizontalSpeed: 0,
  grounded: true,
  locomotionMode: 'idle',
  gaitPhase: 0,
  landingSquash: 0,
  interactionTimer: 0,
  pose: 'stand',
  sitBlend: 0,
  sleepBlend: 0,
  wakeTimer: 0,
  targetPoseX: initialSpawn.x,
  targetPoseY: initialSpawn.y,
  targetPoseZ: initialSpawn.z,
  targetPoseYaw: initialSpawn.yaw,
  standReturnX: initialSpawn.x,
  standReturnZ: initialSpawn.z,
  consumeTimer: 0,
  consumeMode: null,
};

export const characterVirtualInput: CharacterVirtualInput = {
  moveX: 0,
  moveY: 0,
  sprint: false,
  walk: false,
  jumpQueued: false,
  lookDeltaX: 0,
  lookDeltaY: 0,
};

export function resetCharacterToAreaSpawn(
  areaId: AreaId,
  fromAreaId?: AreaId | null,
): void {
  const spawn = getAreaSpawnPoint(areaId, fromAreaId);
  teleportCharacterToPose(areaId, spawn.x, spawn.y, spawn.z, spawn.yaw);
}

export function teleportCharacterToPose(
  areaId: AreaId,
  x: number,
  y: number,
  z: number,
  yaw: number,
): void {
  characterMotionState.areaId = areaId;
  characterMotionState.x = x;
  characterMotionState.y = y;
  characterMotionState.z = z;
  characterMotionState.yaw = yaw;
  characterMotionState.vx = 0;
  characterMotionState.vz = 0;
  characterMotionState.vy = 0;
  characterMotionState.horizontalSpeed = 0;
  characterMotionState.grounded = true;
  characterMotionState.locomotionMode = 'idle';
  characterMotionState.landingSquash = 0;
  characterMotionState.pose = 'stand';
  characterMotionState.sitBlend = 0;
  characterMotionState.sleepBlend = 0;
  characterMotionState.wakeTimer = 0;
  characterMotionState.targetPoseX = x;
  characterMotionState.targetPoseY = y;
  characterMotionState.targetPoseZ = z;
  characterMotionState.targetPoseYaw = yaw;
  characterMotionState.standReturnX = x;
  characterMotionState.standReturnZ = z;
  characterMotionState.consumeTimer = 0;
  characterMotionState.consumeMode = null;
}

export function shortestAngleDelta(fromRad: number, toRad: number): number {
  let diff = (toRad - fromRad) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function lerpAngleDamp(
  currentRad: number,
  targetRad: number,
  lambda: number,
  delta: number,
): number {
  const diff = shortestAngleDelta(currentRad, targetRad);
  const t = 1 - Math.exp(-lambda * delta);
  return currentRad + diff * t;
}

export function resolveCharacterMoveVector(
  cameraForward: THREE.Vector3,
  cameraRight: THREE.Vector3,
  inputX: number,
  inputY: number,
  outDir: THREE.Vector3,
): boolean {
  outDir
    .set(0, 0, 0)
    .addScaledVector(cameraForward, inputY)
    .addScaledVector(cameraRight, inputX);

  const lenSq = outDir.lengthSq();
  if (lenSq < 0.0004) {
    outDir.set(0, 0, 0);
    return false;
  }
  outDir.divideScalar(Math.sqrt(lenSq));
  return true;
}
