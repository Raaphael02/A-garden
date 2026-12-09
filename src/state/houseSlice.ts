import { advanceAllPlants } from '../growth/growthEngine';
import { characterMotionState } from '../character/characterState';
import { playGentleSurpriseSound } from '../audio/gentleSounds';
import {
  createDefaultHouseInterior,
  createDefaultWorldLighting,
  type HouseInteriorCustomization,
  type WorldLightingConfig,
} from '../storage/saveSchema';
import {
  GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_CENTER,
  GARDEN_HOUSE_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_ZONE_SPOTS,
} from '../world/gardenHouseLayout';
import { FIRST_MEADOW_PICNIC_SPOT } from '../world/props/firstMeadowPropLayout';
import { getFirstMeadowHeight } from '../world/terrainMath';
import {
  advanceWaterLevelOffset,
  getCurrentWaterLevelOffset,
  setCurrentWaterLevelOffset,
} from '../world/waterLevel';
import { initialSettings, persistSettingsSnapshot } from './storeShared';
import type {
  GameState,
  GameStateSlice,
} from './gameStateTypes';

/** Gartenhaus, Innenraum, Pose und Gartenaktivitäten. */
export const createHouseSlice: GameStateSlice<
  Pick<
    GameState,
  | 'houseInterior'
  | 'worldLighting'
  | 'gardenHouseDoorOpen'
  | 'gardenHouseWindowsOpen'
  | 'playerInsideGardenHouse'
  | 'gardenHouseFloor'
  | 'houseCustomizerOpen'
  | 'characterPose'
  | 'activePoseTargetLabel'
  | 'activeGardenActivity'
  | 'toggleGardenHouseDoor'
  | 'toggleGardenHouseWindows'
  | 'setGardenHouseDoorOpen'
  | 'setPlayerInsideGardenHouse'
  | 'setGardenHouseFloor'
  | 'openHouseCustomizer'
  | 'closeHouseCustomizer'
  | 'updateHouseInterior'
  | 'updateWorldLighting'
  | 'sitOnTarget'
  | 'lieInBedAndSleep'
  | 'standUpOrWakeUp'
  | 'sleepThroughNight'
  | 'startGardenActivity'
  | 'stopGardenActivity'
  >
> = (set, get) => ({
  houseInterior: initialSettings.houseInterior ?? createDefaultHouseInterior(),
  worldLighting: initialSettings.worldLighting ?? createDefaultWorldLighting(),
  gardenHouseDoorOpen: false,
  gardenHouseWindowsOpen: false,
  playerInsideGardenHouse: false,
  gardenHouseFloor: 'ground',
  houseCustomizerOpen: false,
  characterPose: 'stand',
  activePoseTargetLabel: null,
  activeGardenActivity: 'none',
  toggleGardenHouseDoor: () =>
    set((prev) => {
      const next = !prev.gardenHouseDoorOpen;
      return {
        gardenHouseDoorOpen: next,
        actionFeedback: next
          ? 'Gartenhaustür geöffnet'
          : 'Gartenhaustür geschlossen',
      };
    }),
  toggleGardenHouseWindows: () =>
    set((prev) => {
      const next = !prev.gardenHouseWindowsOpen;
      return {
        gardenHouseWindowsOpen: next,
        actionFeedback: next
          ? 'Fenster geöffnet – frische Gartenluft strömt herein.'
          : 'Fenster geschlossen.',
      };
    }),
  setGardenHouseDoorOpen: (open) => set({ gardenHouseDoorOpen: open }),
  setPlayerInsideGardenHouse: (inside) =>
    set((prev) => {
      if (prev.playerInsideGardenHouse === inside) return prev;
      return inside
        ? { playerInsideGardenHouse: true }
        : {
            playerInsideGardenHouse: false,
            gardenHouseFloor: 'ground',
            houseCustomizerOpen: false,
          };
    }),
  setGardenHouseFloor: (floor) => {
    const baseGroundY =
      getFirstMeadowHeight(GARDEN_HOUSE_CENTER.x, GARDEN_HOUSE_CENTER.z) - 0.04;
    if (floor === 'attic') {
      characterMotionState.x = GARDEN_HOUSE_ZONE_SPOTS.atticHatch.x;
      characterMotionState.z = GARDEN_HOUSE_ZONE_SPOTS.atticHatch.z;
      characterMotionState.y = baseGroundY + GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y;
    } else {
      characterMotionState.x = GARDEN_HOUSE_ZONE_SPOTS.atticLadder.x;
      characterMotionState.z = GARDEN_HOUSE_ZONE_SPOTS.atticLadder.z;
      characterMotionState.y = baseGroundY + GARDEN_HOUSE_FLOOR_LOCAL_Y;
    }
    characterMotionState.vx = 0;
    characterMotionState.vz = 0;
    characterMotionState.vy = 0;
    characterMotionState.grounded = true;
    playGentleSurpriseSound('wind-bell');
    set({
      gardenHouseFloor: floor,
      playerInsideGardenHouse: true,
      actionFeedback:
        floor === 'attic'
          ? 'Willkommen auf dem gemütlichen Dachboden.'
          : 'Zurück im Erdgeschoss des Gartenhauses.',
    });
  },
  openHouseCustomizer: () =>
    set({
      houseCustomizerOpen: true,
      selectedPlantId: null,
      selectedDecorationId: null,
      movingDecorationId: null,
      breedingSourcePlantId: null,
      activeMemoryId: null,
      activeCustomMomentId: null,
      activeSurpriseId: null,
    }),
  closeHouseCustomizer: () => set({ houseCustomizerOpen: false }),
  updateHouseInterior: (patch) =>
    set((state) => {
      const nextInterior: HouseInteriorCustomization = {
        ...state.houseInterior,
        ...patch,
      };
      persistSettingsSnapshot({
        hudVisible: state.hudVisible,
        highQuality: state.highQuality,
        timeOfDay: state.timeOfDay,
        weatherMode: state.weatherMode,
        houseInterior: nextInterior,
        worldLighting: state.worldLighting,
      });
      return {
        houseInterior: nextInterior,
        actionFeedback: 'Innenbereich angepasst',
      };
    }),
  updateWorldLighting: (patch) =>
    set((state) => {
      const nextLighting: WorldLightingConfig = {
        ...state.worldLighting,
        ...patch,
      };
      persistSettingsSnapshot({
        hudVisible: state.hudVisible,
        highQuality: state.highQuality,
        timeOfDay: state.timeOfDay,
        weatherMode: state.weatherMode,
        houseInterior: state.houseInterior,
        worldLighting: nextLighting,
      });
      return {
        worldLighting: nextLighting,
      };
    }),
  sitOnTarget: (spot) => {
    characterMotionState.pose = 'sit';
    characterMotionState.targetPoseX = spot.seatX;
    characterMotionState.targetPoseY = spot.seatY;
    characterMotionState.targetPoseZ = spot.seatZ;
    characterMotionState.targetPoseYaw = spot.seatYaw;
    characterMotionState.standReturnX = spot.returnX;
    characterMotionState.standReturnZ = spot.returnZ;
    characterMotionState.vx = 0;
    characterMotionState.vz = 0;
    characterMotionState.vy = 0;
    characterMotionState.grounded = true;
    playGentleSurpriseSound('chime-soft');
    set({
      characterPose: 'sit',
      activePoseTargetLabel: spot.label,
      activeGardenActivity: 'none',
      selectedPlantId: null,
      selectedDecorationId: null,
      houseCustomizerOpen: false,
      actionFeedback: `Du setzt dich gemütlich auf ${spot.label}.`,
    });
    if (spot.focusPreset) {
      get().focusCameraPreset(spot.focusPreset);
    }
  },
  lieInBedAndSleep: () => {
    const baseGroundY =
      getFirstMeadowHeight(GARDEN_HOUSE_CENTER.x, GARDEN_HOUSE_CENTER.z) - 0.04;
    const floorWorldY = baseGroundY + GARDEN_HOUSE_FLOOR_LOCAL_Y;
    characterMotionState.pose = 'sleep';
    // Feet toward +X blanket, head resting cleanly on -X pillows
    characterMotionState.targetPoseX = GARDEN_HOUSE_CENTER.x - 1.05;
    characterMotionState.targetPoseY = floorWorldY + 0.51;
    characterMotionState.targetPoseZ = GARDEN_HOUSE_CENTER.z - 1.32;
    characterMotionState.targetPoseYaw = Math.PI / 2;
    characterMotionState.standReturnX = GARDEN_HOUSE_ZONE_SPOTS.rest.x;
    characterMotionState.standReturnZ = GARDEN_HOUSE_ZONE_SPOTS.rest.z;
    characterMotionState.vx = 0;
    characterMotionState.vz = 0;
    characterMotionState.vy = 0;
    characterMotionState.grounded = true;
    playGentleSurpriseSound('wind-bell');
    set({
      characterPose: 'sleep',
      activePoseTargetLabel: 'Holzbett',
      gardenHouseFloor: 'ground',
      playerInsideGardenHouse: true,
      activeGardenActivity: 'none',
      selectedPlantId: null,
      selectedDecorationId: null,
      houseCustomizerOpen: false,
      actionFeedback: 'Du kuschelst dich ins warme Bett und ruhst dich aus.',
    });
  },
  standUpOrWakeUp: () => {
    const wasSleeping = characterMotionState.pose === 'sleep';
    characterMotionState.pose = 'stand';
    if (wasSleeping) {
      characterMotionState.wakeTimer = 0.85;
    }
    characterMotionState.x = characterMotionState.standReturnX;
    characterMotionState.z = characterMotionState.standReturnZ;
    characterMotionState.vx = 0;
    characterMotionState.vz = 0;
    characterMotionState.vy = 0;
    characterMotionState.grounded = true;
    set({
      characterPose: 'stand',
      activePoseTargetLabel: null,
      actionFeedback: wasSleeping ? 'Ausgeruht aufgewacht.' : 'Aufgestanden.',
    });
  },
  sleepThroughNight: () => {
    const state = get();
    const now = Date.now();
    // Simulate a peaceful 4-hour night rest on garden plants
    const nightSimulatedFrom = now - 4 * 60 * 60 * 1000;
    const summary = advanceAllPlants(
      state.gardenSave.plants,
      nightSimulatedFrom,
      now,
      state.weatherMode,
    );
    // Der Pegel erlebt dieselbe simulierte Nacht (Regen hebt ihn,
    // klare Nacht senkt ihn nur wenig).
    const nightWaterOffset = advanceWaterLevelOffset(
      getCurrentWaterLevelOffset(),
      nightSimulatedFrom,
      now,
      state.weatherMode,
      'night',
    );
    setCurrentWaterLevelOffset(nightWaterOffset);
    playGentleSurpriseSound('harp-warm');
    characterMotionState.pose = 'stand';
    characterMotionState.wakeTimer = 1.05;
    characterMotionState.x = characterMotionState.standReturnX;
    characterMotionState.z = characterMotionState.standReturnZ;
    characterMotionState.vx = 0;
    characterMotionState.vz = 0;
    characterMotionState.vy = 0;
    characterMotionState.grounded = true;

    set((prev) => {
      persistSettingsSnapshot({
        hudVisible: prev.hudVisible,
        highQuality: prev.highQuality,
        timeOfDay: 'morning',
        weatherMode: prev.weatherMode,
        houseInterior: prev.houseInterior,
      });
      return {
        timeOfDay: 'morning',
        characterPose: 'stand',
        activePoseTargetLabel: null,
        lastGrowthTickAt: now,
        actionFeedback:
          'Eine erholsame Nacht ist vergangen – ein frischer Morgen bricht an!',
        gardenSave: {
          ...prev.gardenSave,
          updatedAt: now,
          plants: summary.changed ? summary.plants : prev.gardenSave.plants,
          waterLevel: { offset: nightWaterOffset, updatedAt: now },
        },
        saveRevision: prev.saveRevision + 1,
      };
    });
    get().evaluateSurprises();
  },
  startGardenActivity: (activity) => {
    const state = get();
    if (activity === 'pond-relax') {
      playGentleSurpriseSound('wind-bell');
      set({
        activeGardenActivity: 'pond-relax',
        actionFeedback: 'Du lauschst dem leisen Plätschern am Gartenteich.',
      });
      state.focusCameraPreset('pond');
      return;
    }

    if (activity === 'picnic') {
      playGentleSurpriseSound('harp-warm');
      const py = getFirstMeadowHeight(
        FIRST_MEADOW_PICNIC_SPOT.x,
        FIRST_MEADOW_PICNIC_SPOT.z,
      );
      set({
        activeGardenActivity: 'picnic',
        actionFeedback: 'Gemütliches Picknick mit Tee und Beerentörtchen.',
      });
      state.focusCameraOnPoint(
        [FIRST_MEADOW_PICNIC_SPOT.x, py + 0.28, FIRST_MEADOW_PICNIC_SPOT.z],
        [-2.05, 1.45, 2.25],
      );
      return;
    }

    if (activity === 'stargaze') {
      playGentleSurpriseSound('chime-soft');
      set({
        activeGardenActivity: 'stargaze',
        actionFeedback: 'Du schaust ruhig hinauf in den weiten Gartenhimmel.',
      });
      state.focusCameraOnPoint(
        [characterMotionState.x, 3.6, characterMotionState.z - 2.6],
        [0, -2.55, 3.4],
      );
    }
  },
  stopGardenActivity: () => {
    if (get().activeGardenActivity === 'none') return;
    set({ activeGardenActivity: 'none' });
    get().recenterCharacterCamera();
  },
});
