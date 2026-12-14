/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useCallback, useEffect, useRef } from 'react';
// Direkt aus three/examples statt @react-three/drei: OrbitControls war
// die einzige drei-Nutzung im Projekt; der Umweg über drei/three-stdlib
// kostete Bundle- und Parse-Zeit auf dem Handy ohne Mehrfunktion
// (makeDefault wurde nirgends gelesen).
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import {
  characterMotionState,
  characterVirtualInput,
} from '../character/characterState';
import { getHerbEffectStrength, useGameStore } from '../state/useGameStore';
import {
  clampCameraInsideGardenHouse,
  GARDEN_HOUSE_CENTER,
  getGardenHouseCameraFloorRange,
  GARDEN_HOUSE_DOOR_WORLD_X,
  GARDEN_HOUSE_DOOR_WORLD_Z,
  isInsideGardenHouse,
  isOnGardenHousePorchOrInside,
} from '../world/gardenHouseLayout';
import { getAreaHeight, getFirstMeadowHeight } from '../world/terrainMath';
import {
  findBestIndoorGardenHouseCameraPose,
  resolveCameraObstructionFraction,
} from '../world/worldCollision';
import {
  CAMERA_MAX_DISTANCE,
  CAMERA_MIN_DISTANCE,
  CAMERA_PRESETS,
  WORLD_PLAYABLE_RADIUS,
} from './cameraPresets';
import { cameraFovForAspect } from '../ui/responsiveLayout';
import {
  applyControlLimits,
  clampCameraPoseToLimits,
  houseCameraBoxFraction,
  houseFollowTarget,
  HOUSE_CONTROL_LIMITS,
  HOUSE_CAMERA_LIMITS,
  readControlLimits,
  resolveCameraNearPlane,
  resolveHouseCameraDistance,
  shouldSnapCameraOnFloorChange,
  shouldSnapCameraOnFollowResume,
  TRANSITION_CONTROL_LIMITS,
  type GardenHouseFloor,
} from './atticCamera';

interface GardenCameraProps {
  isSoftwareGl: boolean;
}

const FOLLOW_TARGET_HEIGHT = 1.04;
const FOLLOW_DEFAULT_DISTANCE = 5.3;
const FOLLOW_DEFAULT_HEIGHT = 2.55;

// Pre-allocated math helpers for zero GC in useFrame
const _goalPosition = new THREE.Vector3();
const _goalTarget = new THREE.Vector3();
const _forward = new THREE.Vector3();
const _right = new THREE.Vector3();
const _moveDelta = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);
const _followTargetPos = new THREE.Vector3();
const _prevFollowTargetPos = new THREE.Vector3();
const _followDelta = new THREE.Vector3();
const _lookOffset = new THREE.Vector3();
const _lookSpherical = new THREE.Spherical();
const _obstructionDir = new THREE.Vector3();

const INITIAL_POSE = CAMERA_PRESETS.overview;

function clampCameraToGreenhouseInterior(pos: THREE.Vector3): void {
  const radial = Math.hypot(pos.x, pos.z);
  if (radial > 7.68) {
    const ratio = 7.68 / radial;
    pos.x *= ratio;
    pos.z *= ratio;
  }
  const clampR = Math.min(7.68, Math.hypot(pos.x, pos.z));
  const maxDomeY =
    3.56 + 0.29 * Math.sqrt(Math.max(0, 8.2 * 8.2 - clampR * clampR)) - 0.24;
  if (pos.y > maxDomeY) {
    pos.y = maxDomeY;
  }
}

function computeBehindCharacterPose(
  outPos: THREE.Vector3,
  outTarget: THREE.Vector3,
  areaId = useGameStore.getState().currentArea,
): void {
  const cx = characterMotionState.x;
  const cy = characterMotionState.y + FOLLOW_TARGET_HEIGHT;
  const cz = characterMotionState.z;
  const yaw = characterMotionState.yaw;

  const insideGreenhouseDome =
    areaId === 'greenhouse' && Math.hypot(cx, cz) < 8.4;
  const dist = insideGreenhouseDome ? 3.85 : FOLLOW_DEFAULT_DISTANCE;
  const height = insideGreenhouseDome ? 2.05 : FOLLOW_DEFAULT_HEIGHT;

  outTarget.set(cx, cy, cz);
  outPos.set(
    cx - Math.sin(yaw) * dist,
    characterMotionState.y + height,
    cz - Math.cos(yaw) * dist,
  );

  if (insideGreenhouseDome) {
    const frac = resolveCameraObstructionFraction(
      'greenhouse',
      outTarget,
      outPos,
      'ground',
    );
    if (frac < 0.999) {
      outPos.lerpVectors(outTarget, outPos, frac);
    }
    clampCameraToGreenhouseInterior(outPos);
  }
}

export function GardenCamera({ isSoftwareGl }: GardenCameraProps) {
  const controlsRef = useRef<OrbitControls | null>(null);
  const transitionActiveRef = useRef(false);
  const recenterActiveRef = useRef(false);
  const interiorGlideActiveRef = useRef(false);
  const exteriorExitGlideRef = useRef(false);
  const followAnchorInitializedRef = useRef(false);
  const restoredInitialPoseRef = useRef(false);
  const keysPressedRef = useRef<Record<string, boolean>>({});
  const keySaveTimerRef = useRef<number | null>(null);
  const prevCameraModeRef = useRef(useGameStore.getState().cameraMode);
  const prevInsideHouseRef = useRef(useGameStore.getState().playerInsideGardenHouse);
  const obstructionScaleRef = useRef(1);
  const appliedObstructionScaleRef = useRef(1);
  // Wohnhaus: gewünschter Orbit-Offset (Target → Kamera) vor der
  // Wand-Kollision. Er wird gespeichert statt aus der geklemmten
  // Kameraposition zurückgerechnet – Letzteres verfälschte Radius
  // und Azimut und ließ die Kamera beim Drehen springen.
  const desiredHouseOffsetRef = useRef(new THREE.Vector3());
  const desiredHouseOffsetValidRef = useRef(false);
  const appliedHouseDistanceRef = useRef<number | null>(null);
  const skyGazeLiftRef = useRef(0);

  const { camera, gl } = useThree();
  const currentArea = useGameStore((state) => state.currentArea);
  const cameraMode = useGameStore((state) => state.cameraMode);
  const photoModeActive = useGameStore((state) => state.photoModeActive);
  const playerInsideGardenHouse = useGameStore(
    (state) => state.playerInsideGardenHouse,
  );
  const gardenHouseFloor = useGameStore((state) => state.gardenHouseFloor);
  const prevHouseFloorRef = useRef(gardenHouseFloor);
  const recenterCameraNonce = useGameStore((state) => state.recenterCameraNonce);
  const teleportSnapNonce = useGameStore((state) => state.teleportSnapNonce);
  const cameraTransition = useGameStore((state) => state.cameraTransition);
  const savedCameraPose = useGameStore((state) => state.savedCameraPose);
  const clearCameraTransition = useGameStore(
    (state) => state.clearCameraTransition,
  );
  const markCameraManualMove = useGameStore(
    (state) => state.markCameraManualMove,
  );
  const persistCameraPose = useGameStore((state) => state.persistCameraPose);

  const saveCurrentPose = useCallback(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    const state = useGameStore.getState();
    if (state.cameraMode !== 'free' || state.photoModeActive) return;
    persistCameraPose({
      position: [
        Number(camera.position.x.toFixed(3)),
        Number(camera.position.y.toFixed(3)),
        Number(camera.position.z.toFixed(3)),
      ],
      target: [
        Number(controls.target.x.toFixed(3)),
        Number(controls.target.y.toFixed(3)),
        Number(controls.target.z.toFixed(3)),
      ],
      presetId: state.activeCameraPreset,
    });
  }, [camera, persistCameraPose]);

  const isFollowMode = cameraMode === 'character' && !photoModeActive;
  const insideCottageFollow =
    isFollowMode && currentArea === 'first-meadow' && playerInsideGardenHouse;
  const insideTreehouseFollow = isFollowMode && currentArea === 'treehouse';

  // OrbitControls imperativ erzeugen (früher drei-Komponente). Der
  // Effekt steht vor dem Initial-Pose-Effekt, damit controlsRef dort
  // bereits gesetzt ist; Cleanup entfernt alle DOM-Listener.
  useEffect(() => {
    const controls = new OrbitControls(camera, gl.domElement);
    const initialTarget =
      useGameStore.getState().savedCameraPose?.target ?? INITIAL_POSE.target;
    controls.target.set(...initialTarget);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.08;
    controls.rotateSpeed = 0.78;
    controls.zoomSpeed = 0.85;
    controls.panSpeed = 0.8;
    controls.screenSpacePanning = false;
    const onStart = () => {
      if (transitionActiveRef.current) {
        transitionActiveRef.current = false;
        useGameStore.getState().clearCameraTransition();
      }
      recenterActiveRef.current = false;
      interiorGlideActiveRef.current = false;
      exteriorExitGlideRef.current = false;
      const state = useGameStore.getState();
      if (state.cameraMode !== 'character' && !state.photoModeActive) {
        state.markCameraManualMove();
      }
    };
    const onEnd = () => {
      saveCurrentPose();
    };
    controls.addEventListener('start', onStart);
    controls.addEventListener('end', onEnd);
    controlsRef.current = controls;
    controls.update();
    return () => {
      controls.removeEventListener('start', onStart);
      controls.removeEventListener('end', onEnd);
      controls.dispose();
      if (controlsRef.current === controls) {
        controlsRef.current = null;
      }
    };
    // isSoftwareGl/saveCurrentPose sind stabil genug; Neuerzeugung nur
    // bei Kamera/Canvas-Wechsel, sonst gingen Pose und Dämpfung verloren.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, gl]);

  // Modusabhängige Grenzen bei jedem Render synchronisieren (wie
  // früher die JSX-Props der drei-Komponente).
  useEffect(() => {
    const controls = controlsRef.current;
    if (!controls) return;
    controls.enablePan = !isFollowMode;
    controls.enableDamping = !isSoftwareGl;
    if (insideCottageFollow && !photoModeActive) {
      applyControlLimits(controls, HOUSE_CONTROL_LIMITS[gardenHouseFloor]);
    } else {
      controls.minDistance = photoModeActive
        ? 1.5
        : isFollowMode
          ? 2.2
          : CAMERA_MIN_DISTANCE;
      controls.maxDistance = photoModeActive
        ? 28
        : insideTreehouseFollow
          ? 8.5
          : isFollowMode
            ? 12.5
            : CAMERA_MAX_DISTANCE;
      controls.minPolarAngle = photoModeActive ? 0.15 : 0.25;
      controls.maxPolarAngle = photoModeActive
        ? Math.PI * 0.88
        : Math.PI * 0.88;
    }
    controls.touches = {
      ONE: THREE.TOUCH.ROTATE,
      TWO: isFollowMode ? THREE.TOUCH.DOLLY_ROTATE : THREE.TOUCH.DOLLY_PAN,
    };
  });

  // Kamera sofort auf die Figur der angegebenen Etage setzen
  // (Etagenwechsel / Follow-Wiedereinstieg von der falschen Etage).
  // Pose wird auf die Etagen-Grenzen geklemmt und OrbitControls-
  // Dämpfungsreste (sphericalDelta/panOffset aus dem Orbit davor)
  // werden mit einem update() ohne Dämpfung gelöscht — sonst dreht
  // die Kamera nach dem Snap noch nach und das Target wandert.
  const snapCameraToCharacterInsideHouse = useCallback(
    (floor: GardenHouseFloor) => {
      const controls = controlsRef.current;
      if (!controls) return;
      const houseGroundY =
        getFirstMeadowHeight(GARDEN_HOUSE_CENTER.x, GARDEN_HOUSE_CENTER.z) -
        0.04;
      const target = houseFollowTarget(characterMotionState, floor, true);
      _goalTarget.set(target.x, target.y, target.z);
      findBestIndoorGardenHouseCameraPose(
        _goalTarget,
        characterMotionState.yaw,
        houseGroundY,
        floor,
        _goalPosition,
      );
      clampCameraInsideGardenHouse(_goalPosition, houseGroundY, floor);
      const clamped = clampCameraPoseToLimits(
        _goalTarget,
        _goalPosition,
        HOUSE_CONTROL_LIMITS[floor],
      );
      _goalPosition.set(clamped.x, clamped.y, clamped.z);
      clampCameraInsideGardenHouse(_goalPosition, houseGroundY, floor);
      camera.position.copy(_goalPosition);
      controls.target.copy(_goalTarget);
      _prevFollowTargetPos.copy(_goalTarget);
      followAnchorInitializedRef.current = true;
      interiorGlideActiveRef.current = false;
      exteriorExitGlideRef.current = false;
      recenterActiveRef.current = false;
      obstructionScaleRef.current = 1;
      appliedObstructionScaleRef.current = 1;
      const savedLimits = readControlLimits(controls);
      applyControlLimits(controls, TRANSITION_CONTROL_LIMITS);
      controls.enableDamping = false;
      controls.update();
      applyControlLimits(controls, savedLimits);
      controls.enableDamping = !isSoftwareGl;
      controls.update();
    },
    [camera, isSoftwareGl],
  );

  // Set starting camera behind character or from saved free-camera pose
  useEffect(() => {
    if (restoredInitialPoseRef.current) return;
    restoredInitialPoseRef.current = true;

    const controls = controlsRef.current;
    if (!controls) return;

    const initialState = useGameStore.getState();
    if (initialState.cameraMode === 'character') {
      if (
        initialState.currentArea === 'first-meadow' &&
        initialState.playerInsideGardenHouse
      ) {
        const houseGroundY =
          getFirstMeadowHeight(GARDEN_HOUSE_CENTER.x, GARDEN_HOUSE_CENTER.z) -
          0.04;
        const initialTarget = houseFollowTarget(
          characterMotionState,
          initialState.gardenHouseFloor,
          true,
        );
        _goalTarget.set(initialTarget.x, initialTarget.y, initialTarget.z);
        findBestIndoorGardenHouseCameraPose(
          _goalTarget,
          characterMotionState.yaw,
          houseGroundY,
          initialState.gardenHouseFloor,
          _goalPosition,
        );
      } else {
        computeBehindCharacterPose(
          _goalPosition,
          _goalTarget,
          initialState.currentArea,
        );
      }
      camera.position.copy(_goalPosition);
      controls.target.copy(_goalTarget);
      _prevFollowTargetPos.copy(_goalTarget);
      followAnchorInitializedRef.current = true;
      controls.update();
      return;
    }

    if (!savedCameraPose) return;

    camera.position.set(...savedCameraPose.position);
    controls.target.set(...savedCameraPose.target);

    const dist = Math.hypot(controls.target.x, controls.target.z);
    if (dist > WORLD_PLAYABLE_RADIUS) {
      const ratio = WORLD_PLAYABLE_RADIUS / dist;
      controls.target.x *= ratio;
      controls.target.z *= ratio;
    }
    const groundY = getAreaHeight(
      useGameStore.getState().currentArea,
      camera.position.x,
      camera.position.z,
    );
    if (camera.position.y < groundY + 0.7) {
      camera.position.y = groundY + 0.7;
    }

    controls.update();
  }, [camera, savedCameraPose]);

  useEffect(() => {
    if (!cameraTransition) {
      return;
    }
    _goalPosition.set(...cameraTransition.position);
    _goalTarget.set(...cameraTransition.target);
    transitionActiveRef.current = true;
    recenterActiveRef.current = false;
  }, [cameraTransition]);

  // Trigger smooth glide to behind character on recenter or switch to character mode
  useEffect(() => {
    if (cameraMode === 'character') {
      const state = useGameStore.getState();
      const houseGroundY =
        getFirstMeadowHeight(GARDEN_HOUSE_CENTER.x, GARDEN_HOUSE_CENTER.z) -
        0.04;
      const floorRange = getGardenHouseCameraFloorRange(
        camera.position.x,
        houseGroundY,
        state.gardenHouseFloor,
      );
      if (
        !photoModeActive &&
        state.currentArea === 'first-meadow' &&
        shouldSnapCameraOnFollowResume({
          playerInsideHouse: state.playerInsideGardenHouse,
          cameraY: camera.position.y,
          floorMinY: floorRange.minY,
          floorMaxY: floorRange.maxY,
        })
      ) {
        // Kamera steht auf der anderen Etage: Snap statt Glide
        // durch die Geschossdecke.
        snapCameraToCharacterInsideHouse(state.gardenHouseFloor);
        transitionActiveRef.current = false;
      } else {
        recenterActiveRef.current = true;
        transitionActiveRef.current = false;
        followAnchorInitializedRef.current = false;
      }
    } else if (prevCameraModeRef.current === 'character') {
      recenterActiveRef.current = false;
    }
    prevCameraModeRef.current = cameraMode;
  }, [
    cameraMode,
    recenterCameraNonce,
    camera,
    photoModeActive,
    snapCameraToCharacterInsideHouse,
  ]);

  // Immediate collision-checked camera snap on teleport / area arrival (behind smooth fade veil)
  useEffect(() => {
    if (teleportSnapNonce === 0) return;
    const controls = controlsRef.current;
    if (!controls) return;
    const state = useGameStore.getState();
    if (state.cameraMode !== 'character') return;

    computeBehindCharacterPose(_goalPosition, _goalTarget, state.currentArea);
    const frac = resolveCameraObstructionFraction(
      state.currentArea,
      _goalTarget,
      _goalPosition,
      state.gardenHouseFloor,
    );
    if (frac < 0.999) {
      _goalPosition.lerpVectors(_goalTarget, _goalPosition, frac);
    }
    if (
      state.currentArea === 'greenhouse' &&
      Math.hypot(_goalTarget.x, _goalTarget.z) < 8.4
    ) {
      clampCameraToGreenhouseInterior(_goalPosition);
    }
    const groundAtCam = getAreaHeight(
      state.currentArea,
      _goalPosition.x,
      _goalPosition.z,
    );
    if (_goalPosition.y < groundAtCam + 0.55) {
      _goalPosition.y = groundAtCam + 0.55;
    }

    camera.position.copy(_goalPosition);
    controls.target.copy(_goalTarget);
    _prevFollowTargetPos.copy(_goalTarget);
    followAnchorInitializedRef.current = true;
    recenterActiveRef.current = false;
    interiorGlideActiveRef.current = false;
    exteriorExitGlideRef.current = false;
    obstructionScaleRef.current = 1;
    appliedObstructionScaleRef.current = 1;
    desiredHouseOffsetValidRef.current = false;
    appliedHouseDistanceRef.current = null;
    controls.update();
  }, [teleportSnapNonce, camera]);

  // Smooth interior framing when walking into / out of the GardenHouse or switching to attic
  useEffect(() => {
    const wasInside = prevInsideHouseRef.current;
    const prevFloor = prevHouseFloorRef.current;
    prevInsideHouseRef.current = playerInsideGardenHouse;
    prevHouseFloorRef.current = gardenHouseFloor;
    if (wasInside === playerInsideGardenHouse && prevFloor === gardenHouseFloor) {
      return;
    }
    if (cameraMode !== 'character' || photoModeActive) return;

    // Etagenwechsel: Die Figur teleportiert per Leiter, also Target
    // und Kamera sofort auf die Figur bzw. eine geprüfte Innenpose
    // der neuen Etage setzen. Ein Glide würde Target und Kamera
    // durch die Geschossdecke ziehen und auf einen Punkt in der
    // Geometrie schauen lassen.
    if (
      shouldSnapCameraOnFloorChange({
        prevFloor,
        nextFloor: gardenHouseFloor,
        playerInsideHouse: playerInsideGardenHouse,
        followMode: true,
      })
    ) {
      snapCameraToCharacterInsideHouse(gardenHouseFloor);
      desiredHouseOffsetValidRef.current = false;
      appliedHouseDistanceRef.current = null;
      return;
    }

    if (playerInsideGardenHouse) {
      interiorGlideActiveRef.current = true;
      exteriorExitGlideRef.current = false;
      recenterActiveRef.current = false;
    } else if (wasInside) {
      // Leaving the cottage through the south doorway: frame the front porch & meadow instead of snapping behind walls
      interiorGlideActiveRef.current = false;
      exteriorExitGlideRef.current = true;
      recenterActiveRef.current = false;
    }
  }, [playerInsideGardenHouse, gardenHouseFloor, cameraMode, photoModeActive, snapCameraToCharacterInsideHouse]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.code === 'KeyV' && !e.repeat) {
        useGameStore.getState().toggleCameraMode();
      }
      keysPressedRef.current[e.code] = true;
    };
    const onKeyUp = (e: KeyboardEvent) => {
      keysPressedRef.current[e.code] = false;
      if (keySaveTimerRef.current !== null) {
        window.clearTimeout(keySaveTimerRef.current);
      }
      keySaveTimerRef.current = window.setTimeout(() => {
        saveCurrentPose();
      }, 300);
    };
    const onBlur = () => {
      keysPressedRef.current = {};
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      if (keySaveTimerRef.current !== null) {
        window.clearTimeout(keySaveTimerRef.current);
      }
    };
  }, [saveCurrentPose]);

  useFrame(({ clock }, rawDelta) => {
    const controls = controlsRef.current;
    if (!controls) return;

    const delta = Math.min(rawDelta, 0.1);
    const elapsed = clock.getElapsedTime();
    const state = useGameStore.getState();
    const activeArea = state.currentArea;
    const herbStrength = getHerbEffectStrength(state.herbEffect, Date.now());

    // Smoothly apply Photo Mode optical zoom or subtle dreamy herbal FOV breathing
    if (camera instanceof THREE.PerspectiveCamera) {
      const herbFovOffset =
        herbStrength > 0.005 && !state.photoModeActive
          ? Math.sin(elapsed * 0.62) * 1.45 * herbStrength
          : 0;
      const baseFov = cameraFovForAspect(camera.aspect);
      const targetFov = state.photoModeActive
        ? THREE.MathUtils.clamp(
            baseFov / Math.max(0.5, state.photoZoom),
            24,
            72,
          )
        : baseFov + herbFovOffset;
      if (Math.abs(camera.fov - targetFov) > 0.01) {
        camera.fov = THREE.MathUtils.damp(camera.fov, targetFov, 9.5, delta);
        camera.updateProjectionMatrix();
      }
      // Im Haus kleinere Near-Plane, damit Vorhänge/Wände nahe der
      // Kamera nicht von der Near-Plane aufgeschnitten werden.
      const targetNear = resolveCameraNearPlane(
        activeArea === 'first-meadow' && state.playerInsideGardenHouse,
      );
      if (Math.abs(camera.near - targetNear) > 1e-6) {
        camera.near = targetNear;
        camera.updateProjectionMatrix();
      }
    }

    if (state.cameraMode === 'character' && !state.photoModeActive) {
      const insideHouse =
        activeArea === 'first-meadow' && state.playerInsideGardenHouse;
      const houseGroundY =
        activeArea === 'first-meadow'
          ? getFirstMeadowHeight(GARDEN_HOUSE_CENTER.x, GARDEN_HOUSE_CENTER.z) - 0.04
          : 0;

      // Restore unobstructed radius before OrbitControls processes orbit/zoom.
      // Im Wohnhaus aus dem gespeicherten Wunsch-Offset, nicht aus der
      // wandgeklemmten Position (die Rückrechnung verfälschte Radius
      // und Drehrichtung). Während eines Glides besitzt der Glide die
      // Position, also dort nicht restaurieren.
      const houseTransitionActive =
        interiorGlideActiveRef.current ||
        exteriorExitGlideRef.current ||
        recenterActiveRef.current;
      if (
        insideHouse &&
        !houseTransitionActive &&
        desiredHouseOffsetValidRef.current &&
        appliedObstructionScaleRef.current < 0.999
      ) {
        camera.position
          .copy(controls.target)
          .add(desiredHouseOffsetRef.current);
        appliedObstructionScaleRef.current = 1;
      } else if (
        !insideHouse &&
        appliedObstructionScaleRef.current < 0.999
      ) {
        // Außerhalb wie bisher. Im Haus ohne gültigen Wunsch-Offset
        // (z. B. direkt nach einem Glide) bleibt die Position stehen,
        // statt sie aus der geklemmten Pose aufzublähen.
        _obstructionDir
          .copy(camera.position)
          .sub(controls.target)
          .multiplyScalar(1 / appliedObstructionScaleRef.current);
        camera.position.copy(controls.target).add(_obstructionDir);
        appliedObstructionScaleRef.current = 1;
      }
      if (!insideHouse || houseTransitionActive) {
        desiredHouseOffsetValidRef.current = false;
        appliedHouseDistanceRef.current = null;
      }

      const herbSwayY =
        herbStrength > 0.005 && !insideHouse
          ? Math.sin(elapsed * 0.85) * 0.032 * herbStrength
          : 0;

      // Gently decay upward sky-gaze lift once camera returns to horizon or horizontal framing
      if (insideHouse || recenterActiveRef.current) {
        skyGazeLiftRef.current = 0;
      } else if (camera.position.y >= controls.target.y - 0.05) {
        skyGazeLiftRef.current = THREE.MathUtils.damp(
          skyGazeLiftRef.current,
          0,
          7.0,
          delta,
        );
      }

      const followAnchor = houseFollowTarget(
        characterMotionState,
        state.gardenHouseFloor,
        insideHouse,
      );
      _followTargetPos.set(
        followAnchor.x,
        followAnchor.y +
          (insideHouse ? 0 : skyGazeLiftRef.current) +
          herbSwayY,
        followAnchor.z,
      );

      if (interiorGlideActiveRef.current && insideHouse) {
        findBestIndoorGardenHouseCameraPose(
          _followTargetPos,
          characterMotionState.yaw,
          houseGroundY,
          state.gardenHouseFloor,
          _goalPosition,
        );
        // Pull quickly into the room through the doorway if camera is still outside
        const camAlreadyInside = isInsideGardenHouse(
          camera.position.x,
          camera.position.z,
          0.08,
        );
        const dampLambda = camAlreadyInside ? 7.0 : 10.5;
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          _goalPosition.x,
          dampLambda,
          delta,
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          _goalPosition.y,
          dampLambda,
          delta,
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          _goalPosition.z,
          dampLambda,
          delta,
        );
        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          _followTargetPos.x,
          dampLambda,
          delta,
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          _followTargetPos.y,
          dampLambda,
          delta,
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          _followTargetPos.z,
          dampLambda,
          delta,
        );

        _prevFollowTargetPos.copy(controls.target);
        followAnchorInitializedRef.current = true;

        if (
          camera.position.distanceTo(_goalPosition) < 0.08 &&
          controls.target.distanceTo(_followTargetPos) < 0.06
        ) {
          interiorGlideActiveRef.current = false;
        }
      } else if (exteriorExitGlideRef.current && !insideHouse) {
        obstructionScaleRef.current = 1;
        const porchGroundY = getFirstMeadowHeight(
          GARDEN_HOUSE_DOOR_WORLD_X,
          GARDEN_HOUSE_DOOR_WORLD_Z + 1.8,
        );
        _goalPosition.set(
          GARDEN_HOUSE_DOOR_WORLD_X + 2.05,
          porchGroundY + 2.45,
          GARDEN_HOUSE_DOOR_WORLD_Z + 4.35,
        );
        const dampLambda = 6.2;
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          _goalPosition.x,
          dampLambda,
          delta,
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          _goalPosition.y,
          dampLambda,
          delta,
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          _goalPosition.z,
          dampLambda,
          delta,
        );
        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          _followTargetPos.x,
          dampLambda,
          delta,
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          _followTargetPos.y,
          dampLambda,
          delta,
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          _followTargetPos.z,
          dampLambda,
          delta,
        );

        _prevFollowTargetPos.copy(controls.target);
        followAnchorInitializedRef.current = true;

        if (
          camera.position.distanceTo(_goalPosition) < 0.08 &&
          controls.target.distanceTo(_followTargetPos) < 0.06
        ) {
          exteriorExitGlideRef.current = false;
        }
      } else if (recenterActiveRef.current) {
        obstructionScaleRef.current = 1;
        if (insideHouse) {
          _goalTarget.copy(_followTargetPos);
          findBestIndoorGardenHouseCameraPose(
            _goalTarget,
            characterMotionState.yaw,
            houseGroundY,
            state.gardenHouseFloor,
            _goalPosition,
          );
        } else {
          computeBehindCharacterPose(_goalPosition, _goalTarget, activeArea);
        }
        const dampLambda = 6.2;
        camera.position.x = THREE.MathUtils.damp(
          camera.position.x,
          _goalPosition.x,
          dampLambda,
          delta,
        );
        camera.position.y = THREE.MathUtils.damp(
          camera.position.y,
          _goalPosition.y,
          dampLambda,
          delta,
        );
        camera.position.z = THREE.MathUtils.damp(
          camera.position.z,
          _goalPosition.z,
          dampLambda,
          delta,
        );
        controls.target.x = THREE.MathUtils.damp(
          controls.target.x,
          _goalTarget.x,
          dampLambda,
          delta,
        );
        controls.target.y = THREE.MathUtils.damp(
          controls.target.y,
          _goalTarget.y,
          dampLambda,
          delta,
        );
        controls.target.z = THREE.MathUtils.damp(
          controls.target.z,
          _goalTarget.z,
          dampLambda,
          delta,
        );

        _prevFollowTargetPos.copy(controls.target);
        followAnchorInitializedRef.current = true;

        if (
          camera.position.distanceTo(_goalPosition) < 0.05 &&
          controls.target.distanceTo(_goalTarget) < 0.04
        ) {
          recenterActiveRef.current = false;
        }
      } else {
        if (!followAnchorInitializedRef.current) {
          _prevFollowTargetPos.copy(_followTargetPos);
          followAnchorInitializedRef.current = true;
        } else {
          // Smoothly damp follow anchor and move camera+target together so free orbit remains unobstructed
          const prevX = _prevFollowTargetPos.x;
          const prevY = _prevFollowTargetPos.y;
          const prevZ = _prevFollowTargetPos.z;

          const nextAnchorX = THREE.MathUtils.damp(
            prevX,
            _followTargetPos.x,
            10.5,
            delta,
          );
          const nextAnchorY = THREE.MathUtils.damp(
            prevY,
            _followTargetPos.y,
            8.5,
            delta,
          );
          const nextAnchorZ = THREE.MathUtils.damp(
            prevZ,
            _followTargetPos.z,
            10.5,
            delta,
          );

          _followDelta.set(
            nextAnchorX - prevX,
            nextAnchorY - prevY,
            nextAnchorZ - prevZ,
          );
          camera.position.add(_followDelta);
          controls.target.add(_followDelta);

          // Gently pull target toward smoothed anchor if it drifted
          controls.target.x = THREE.MathUtils.damp(
            controls.target.x,
            nextAnchorX,
            9.0,
            delta,
          );
          controls.target.y = THREE.MathUtils.damp(
            controls.target.y,
            nextAnchorY,
            9.0,
            delta,
          );
          controls.target.z = THREE.MathUtils.damp(
            controls.target.z,
            nextAnchorZ,
            9.0,
            delta,
          );

          _prevFollowTargetPos.set(nextAnchorX, nextAnchorY, nextAnchorZ);

          // Smoothly tighten follow distance on the cottage porch approach for a seamless doorway entry
          if (
            activeArea === 'first-meadow' &&
            !insideHouse &&
            state.gardenHouseDoorOpen &&
            isOnGardenHousePorchOrInside(characterMotionState.x, characterMotionState.z)
          ) {
            _lookOffset.copy(camera.position).sub(controls.target);
            const curDist = _lookOffset.length();
            if (curDist > 3.1) {
              const targetDist = THREE.MathUtils.damp(curDist, 2.85, 4.5, delta);
              _lookOffset.setLength(targetDist);
              _lookOffset.y = THREE.MathUtils.damp(_lookOffset.y, 1.05, 4.5, delta);
              camera.position.copy(controls.target).add(_lookOffset);
            }
          }
        }
      }

      if (
        characterVirtualInput.lookDeltaX !== 0 ||
        characterVirtualInput.lookDeltaY !== 0
      ) {
        recenterActiveRef.current = false;
        exteriorExitGlideRef.current = false;
        _lookOffset.copy(camera.position).sub(controls.target);
        _lookSpherical.setFromVector3(_lookOffset);
        _lookSpherical.theta -= characterVirtualInput.lookDeltaX * 0.0055;
        const houseLimits = HOUSE_CAMERA_LIMITS[state.gardenHouseFloor];
        _lookSpherical.phi = THREE.MathUtils.clamp(
          _lookSpherical.phi - characterVirtualInput.lookDeltaY * 0.0045,
          insideHouse ? houseLimits.minPolarAngle : 0.22,
          insideHouse ? houseLimits.maxPolarAngle : Math.PI * 0.88,
        );
        _lookOffset.setFromSpherical(_lookSpherical);
        camera.position.copy(controls.target).add(_lookOffset);
        characterVirtualInput.lookDeltaX = 0;
        characterVirtualInput.lookDeltaY = 0;
      }

      const inCameraTransition =
        interiorGlideActiveRef.current ||
        exteriorExitGlideRef.current ||
        recenterActiveRef.current;
      const savedLimits = inCameraTransition
        ? readControlLimits(controls)
        : null;
      if (savedLimits) {
        applyControlLimits(controls, TRANSITION_CONTROL_LIMITS);
      }
      controls.update();
      if (savedLimits) {
        applyControlLimits(controls, savedLimits);
      }

      // Smoothly pull camera closer if solid walls, furniture, roof slopes, or terrain block sightline
      const rawObstruction = resolveCameraObstructionFraction(
        activeArea,
        controls.target,
        camera.position,
        state.gardenHouseFloor,
      );
      if (insideHouse && !inCameraTransition) {
        // Wohnhaus: Wand-/Deckenkollision entlang der Blickachse
        // (Richtung bleibt, nur Distanz schrumpft), Schrumpfen sofort
        // gegen Wanddurchschauen, Wachsen gedämpft gegen Weitspringen.
        // Möbel/Trennwand-Obstruction fließt über rawObstruction ein;
        // deren Mindestdistanz darf die Wandgrenze nicht überstimmen.
        _obstructionDir.copy(camera.position).sub(controls.target);
        const desiredDistance = _obstructionDir.length();
        const boxFraction = houseCameraBoxFraction(
          controls.target,
          _obstructionDir,
          state.gardenHouseFloor,
          houseGroundY,
        );
        const allowedDistance =
          desiredDistance * Math.min(rawObstruction, boxFraction);
        const appliedDistance = resolveHouseCameraDistance(
          appliedHouseDistanceRef.current,
          desiredDistance,
          allowedDistance,
          delta,
        );
        appliedHouseDistanceRef.current = appliedDistance;
        desiredHouseOffsetRef.current.copy(_obstructionDir);
        desiredHouseOffsetValidRef.current = true;
        const scale =
          desiredDistance > 1e-6 ? appliedDistance / desiredDistance : 1;
        camera.position
          .copy(controls.target)
          .addScaledVector(_obstructionDir, scale);
        obstructionScaleRef.current = scale;
        appliedObstructionScaleRef.current = scale;
      } else {
        const obstructionLambda =
          rawObstruction < obstructionScaleRef.current ? 16 : 5.5;
        obstructionScaleRef.current = THREE.MathUtils.damp(
          obstructionScaleRef.current,
          rawObstruction,
          obstructionLambda,
          delta,
        );
        if (obstructionScaleRef.current < 0.999) {
          _obstructionDir.copy(camera.position).sub(controls.target);
          camera.position
            .copy(controls.target)
            .addScaledVector(_obstructionDir, obstructionScaleRef.current);
          appliedObstructionScaleRef.current = obstructionScaleRef.current;
        } else {
          appliedObstructionScaleRef.current = 1;
        }
      }

      if (
        insideHouse &&
        (!interiorGlideActiveRef.current ||
          isInsideGardenHouse(camera.position.x, camera.position.z, 0.08))
      ) {
        clampCameraInsideGardenHouse(
          camera.position,
          houseGroundY,
          state.gardenHouseFloor,
        );
      } else if (
        activeArea === 'greenhouse' &&
        Math.hypot(controls.target.x, controls.target.z) < 8.4
      ) {
        clampCameraToGreenhouseInterior(camera.position);
      }

      const groundAtCam = getAreaHeight(
        activeArea,
        camera.position.x,
        camera.position.z,
      );
      const minCameraY = insideHouse
        ? camera.position.y
        : groundAtCam + 0.48;
      if (camera.position.y < minCameraY) {
        if (!insideHouse) {
          // Transfer excess terrain floor push upward onto the orbit target so looking at the zenith sky never clips underground
          const skyLift = Math.min(minCameraY - camera.position.y, 4.8);
          skyGazeLiftRef.current = THREE.MathUtils.clamp(
            skyGazeLiftRef.current + skyLift * 0.96,
            0,
            4.8,
          );
          controls.target.y += skyLift * 0.96;
        }
        camera.position.y = minCameraY;
      }
      return;
    }

    obstructionScaleRef.current = 1;
    appliedObstructionScaleRef.current = 1;

    // Free camera & Photo mode positioning:
    // Arrow keys always pan; in Photo Mode WASD also pans and Q/E adjusts height
    const keys = keysPressedRef.current;
    const isPhoto = state.photoModeActive;
    const moveZ =
      (keys['ArrowUp'] ? 1 : 0) -
      (keys['ArrowDown'] ? 1 : 0) +
      (isPhoto ? (keys['KeyW'] ? 1 : 0) - (keys['KeyS'] ? 1 : 0) : 0);
    const moveX =
      (keys['ArrowRight'] ? 1 : 0) -
      (keys['ArrowLeft'] ? 1 : 0) +
      (isPhoto ? (keys['KeyD'] ? 1 : 0) - (keys['KeyA'] ? 1 : 0) : 0);
    const moveY = isPhoto
      ? (keys['KeyE'] || keys['Space'] ? 1 : 0) -
        (keys['KeyQ'] || keys['ShiftLeft'] || keys['ShiftRight'] ? 1 : 0)
      : 0;

    if (moveX !== 0 || moveZ !== 0 || moveY !== 0) {
      if (transitionActiveRef.current) {
        transitionActiveRef.current = false;
        clearCameraTransition();
      }
      if (!isPhoto) {
        markCameraManualMove();
      }

      camera.getWorldDirection(_forward);
      _forward.y = 0;
      if (_forward.lengthSq() > 0.0001) {
        _forward.normalize();
      } else {
        _forward.set(0, 0, -1);
      }
      _right.crossVectors(_forward, _up).normalize();

      _moveDelta.set(0, 0, 0);
      if (moveX !== 0 || moveZ !== 0) {
        _moveDelta
          .addScaledVector(_forward, moveZ)
          .addScaledVector(_right, moveX)
          .normalize()
          .multiplyScalar((isPhoto ? 5.8 : 7.5) * delta);
      }
      if (moveY !== 0) {
        _moveDelta.y = moveY * 3.6 * delta;
      }

      controls.target.add(_moveDelta);
      camera.position.add(_moveDelta);
    }

    // 2. Smooth exponential damped focus transition
    if (transitionActiveRef.current) {
      const dampLambda = 5.5;
      camera.position.x = THREE.MathUtils.damp(
        camera.position.x,
        _goalPosition.x,
        dampLambda,
        delta,
      );
      camera.position.y = THREE.MathUtils.damp(
        camera.position.y,
        _goalPosition.y,
        dampLambda,
        delta,
      );
      camera.position.z = THREE.MathUtils.damp(
        camera.position.z,
        _goalPosition.z,
        dampLambda,
        delta,
      );

      controls.target.x = THREE.MathUtils.damp(
        controls.target.x,
        _goalTarget.x,
        dampLambda,
        delta,
      );
      controls.target.y = THREE.MathUtils.damp(
        controls.target.y,
        _goalTarget.y,
        dampLambda,
        delta,
      );
      controls.target.z = THREE.MathUtils.damp(
        controls.target.z,
        _goalTarget.z,
        dampLambda,
        delta,
      );

      const posDist = camera.position.distanceTo(_goalPosition);
      const targetDist = controls.target.distanceTo(_goalTarget);
      if (posDist < 0.03 && targetDist < 0.03) {
        camera.position.copy(_goalPosition);
        controls.target.copy(_goalTarget);
        transitionActiveRef.current = false;
        clearCameraTransition();
        saveCurrentPose();
      }
    }

    // 3. Soft playable meadow world boundary clamping on orbit target
    const targetDistFromCenter = Math.hypot(
      controls.target.x,
      controls.target.z,
    );
    if (targetDistFromCenter > WORLD_PLAYABLE_RADIUS) {
      const ratio = WORLD_PLAYABLE_RADIUS / targetDistFromCenter;
      const clampedX = controls.target.x * ratio;
      const clampedZ = controls.target.z * ratio;
      camera.position.x += clampedX - controls.target.x;
      camera.position.z += clampedZ - controls.target.z;
      controls.target.x = clampedX;
      controls.target.z = clampedZ;
    }

    const groundAtTarget = getAreaHeight(
      activeArea,
      controls.target.x,
      controls.target.z,
    );
    controls.target.y = THREE.MathUtils.clamp(
      controls.target.y,
      groundAtTarget + 0.1,
      state.photoModeActive ? 16.0 : 12.5,
    );

    controls.update();

    // 4. Prevent camera from dipping beneath rolling terrain while allowing full upward zenith sky gaze
    const groundAtCam = getAreaHeight(
      activeArea,
      camera.position.x,
      camera.position.z,
    );
    const minCameraY = groundAtCam + (state.photoModeActive ? 0.35 : 0.62);
    if (camera.position.y < minCameraY) {
      const skyLift = Math.min(minCameraY - camera.position.y, 5.2);
      controls.target.y += skyLift * 0.96;
      camera.position.y = minCameraY;
    }
  });

  return null;
}
