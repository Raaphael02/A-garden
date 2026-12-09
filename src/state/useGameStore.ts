import { create } from 'zustand';
import { CAMERA_PRESETS, type CameraPresetId } from '../camera/cameraPresets';
import type { PhotoFilterId, PhotoPetPoseId } from '../camera/photoCapture';
import {
  getDecorationDefinition,
  getDecorationInventoryKey,
} from '../editor/decorationCatalog';
import {
  advanceAllPlants,
  getGrowthStage,
  getMoistureStatusInfo,
  waterPlantIncremental,
} from '../growth/growthEngine';
import {
  ensureStarterGardenInitialized,
  getSeedInventoryKey,
} from '../growth/starterGarden';
import {
  SEED_EXCHANGE_RECIPES,
  canHarvestPlantSeeds,
  getCraftedItemInventoryKey,
  getCutFlowerInventoryKey,
  getResourceInventoryKey,
  type ResourceId,
} from '../inventory/inventoryCatalog';
import {
  WORKBENCH_RECIPE_MAP,
  canAffordWorkbenchRecipe,
} from '../inventory/workbenchCatalog';
import { getPlantSpecies } from '../plants/plantCatalog';
import {
  crossbreedPlants,
  findNearestBloomingNeighbor,
} from '../plants/plantGenetics';
import { GARDEN_TASKS, isTaskReadyToClaim } from '../progression/tasksCatalog';
import {
  clearCameraPose,
  loadCameraPose,
  loadUserSettings,
  saveCameraPose,
  saveUserSettings,
} from '../storage/localSettingsStorage';
import {
  loadPreResetBackup,
  saveGardenSave,
  savePreResetBackup,
} from '../storage/indexedDbStorage';
import {
  characterMotionState,
  resetCharacterToAreaSpawn,
  teleportCharacterToPose,
} from '../character/characterState';
import {
  playAeolianHarpSound,
  playCrystalResonanceSound,
  playGentleSurpriseSound,
  playHerbGatherSound,
  playPaperRustleSound,
  playPetSound,
  playWaterMechanismSound,
  playWoodenLatchSound,
  type GentleSoundId,
} from '../audio/gentleSounds';
import {
  formatCooldownDuration,
  getMomentCooldownRemainingSec,
  getMomentWorldPosition,
  isCustomMomentUnlocked,
} from '../progression/customMomentsHelpers';
import { getGardenMemory } from '../progression/memoriesCatalog';
import {
  getSurpriseCooldownRemainingSec,
  getSurpriseWorldPosition,
  isSurpriseConditionMet,
} from '../progression/surprisesHelpers';
import {
  createDefaultPersonalContentVault,
  type CompanionPetType,
  type CustomMomentRecord,
  type PersonalContentVault,
  type PersonalPhotoAsset,
  type PetCompanionRecord,
  type PetGrowthStage,
  type SurpriseRecord,
} from '../storage/personalContentSchema';
import {
  createDefaultGardenSaveData,
  createDefaultHouseInterior,
  createDefaultWorldLighting,
  type AreaId,
  type BredSeedPacket,
  type CameraPoseSave,
  type DecorationRecord,
  type GardenSaveData,
  type HouseInteriorCustomization,
  type PersonalMemoryNote,
  type PlantInstanceRecord,
  type UserSettingsSave,
  type WorldLightingConfig,
} from '../storage/saveSchema';
import type { TimeOfDayMode, WeatherMode } from '../world/atmosphereCatalog';
import {
  evaluateAreaUnlock,
  GARDEN_AREAS_MAP,
} from '../world/areasCatalog';
import {
  GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_CENTER,
  GARDEN_HOUSE_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_ZONE_SPOTS,
} from '../world/gardenHouseLayout';
import {
  getWaypointById,
  resolveSafeTeleportPose,
} from '../world/teleportCatalog';
import {
  PET_PERSONALITY_MAP,
  PET_SPECIES_MAP,
  requestAllPetsCallToPlayer,
  type PetPersonalityId,
} from '../world/petCatalog';
import { FIRST_MEADOW_PICNIC_SPOT } from '../world/props/firstMeadowPropLayout';
import { getFirstMeadowHeight } from '../world/terrainMath';
import {
  INTERACTIVE_GATHER_SPOTS,
  INTERACTIVE_INSPECTABLES,
  INTERACTIVE_LIGHTS,
  INTERACTIVE_MECHANISMS,
  INTERACTIVE_OPENABLES,
  INTERACTIVE_PICKUPS,
  INTERACTIVE_PLACE_SPOTS,
  resolvePropWorldY,
} from '../world/props/worldInteractionCatalog';
import {
  PAPER_BOAT_SPECS,
  findNearestValidWaterLaunchPoint,
  getPaperBoatSpec,
  placePaperBoatInWaterRuntime,
  resetAllPaperBoatRuntimes,
  resolveBoatWaterPlacement,
  setPaperBoatHeldRuntime,
} from '../world/props/paperBoatState';

export type GardenToolMode = 'explore' | 'plant' | 'water' | 'edit';
export type GardenActivityId = 'none' | 'pond-relax' | 'picnic' | 'stargaze';
export type JournalTab = 'pouch' | 'workbench' | 'tasks' | 'lexikon' | 'memories';
export type JournalMemoriesSection =
  | 'moments'
  | 'companions'
  | 'gallery'
  | 'surprises'
  | 'vault';
export type CameraMode = 'character' | 'free';

export interface WaterSplashBurst {
  id: string;
  position: [number, number, number];
  createdAt: number;
}

export interface CameraTransitionRequest {
  position: [number, number, number];
  target: [number, number, number];
  presetId: CameraPresetId | null;
  nonce: number;
}

export interface InspectedWorldFeature {
  id: string;
  title: string;
  subtitle: string;
  body: string;
  loreTag: string;
}

export interface HerbEffectState {
  recipeId: string;
  itemName: string;
  mode: 'smoke' | 'bake';
  effectLabel: string;
  accentColor: string;
  secondaryColor: string;
  hueWarmth: number;
  startedAt: number;
  endsAt: number;
  durationSec: number;
}

export function getHerbEffectStrength(
  effect: HerbEffectState | null,
  now = Date.now(),
): number {
  if (!effect || now >= effect.endsAt) return 0;
  const elapsedSec = Math.max(0, (now - effect.startedAt) / 1000);
  const remainingSec = Math.max(0, (effect.endsAt - now) / 1000);
  const fadeIn = Math.min(1, elapsedSec / 2.6);
  const fadeOut = Math.min(1, remainingSec / 8.0);
  const sIn = fadeIn * fadeIn * (3 - 2 * fadeIn);
  const sOut = fadeOut * fadeOut * (3 - 2 * fadeOut);
  return Math.max(0, Math.min(1, sIn * sOut));
}

const initialSettings = loadUserSettings();
const initialCameraPose = loadCameraPose();

interface GameState {
  currentArea: AreaId;
  hudVisible: boolean;
  highQuality: boolean;
  timeOfDay: TimeOfDayMode;
  weatherMode: WeatherMode;
  houseInterior: HouseInteriorCustomization;
  worldLighting: WorldLightingConfig;
  slowWalkEnabled: boolean;
  activeTool: GardenToolMode;
  journalOpen: boolean;
  journalTab: JournalTab;
  journalMemoriesSection: JournalMemoriesSection;
  selectedSeedSpeciesId: string;
  selectedBredSeedId: string | null;
  selectedPlantId: string | null;
  breedingSourcePlantId: string | null;
  selectedDecorationItemId: string;
  selectedDecorationId: string | null;
  movingDecorationId: string | null;
  activeMemoryId: string | null;
  activeCustomMomentId: string | null;
  activeSurpriseId: string | null;
  discoveredWhisperSurpriseId: string | null;
  dismissedWhisperIds: string[];
  actionFeedback: string | null;
  waterSplashes: WaterSplashBurst[];
  activeCameraPreset: CameraPresetId | null;
  cameraMode: CameraMode;
  recenterCameraNonce: number;
  teleportSnapNonce: number;
  teleportMapOpen: boolean;
  teleportSelectedArea: AreaId;
  teleportTransition: {
    phase: 'fading-out' | 'fading-in';
    targetLabel: string;
  } | null;
  savedCameraPose: CameraPoseSave | null;
  cameraTransition: CameraTransitionRequest | null;
  photoModeActive: boolean;
  photoFilter: PhotoFilterId;
  photoZoom: number;
  photoTimeOverride: TimeOfDayMode | null;
  photoWeatherOverride: WeatherMode | null;
  photoPetPose: PhotoPetPoseId;
  gardenHouseDoorOpen: boolean;
  gardenHouseWindowsOpen: boolean;
  playerInsideGardenHouse: boolean;
  gardenHouseFloor: 'ground' | 'attic';
  houseCustomizerOpen: boolean;
  characterPose: 'stand' | 'sit' | 'sleep';
  activePoseTargetLabel: string | null;
  activeGardenActivity: GardenActivityId;
  toggledWorldLights: Record<string, boolean>;
  openedWorldObjects: Record<string, boolean>;
  activatedMechanisms: Record<string, boolean>;
  gatherSpotTimestamps: Record<string, number>;
  heldWorldItemId: string | null;
  heldPaperBoatId: string | null;
  activePaperBoatIds: string[];
  placedWorldItems: Record<string, { x: number; y: number; z: number; spotId?: string }>;
  inspectedFeature: InspectedWorldFeature | null;
  discoveredSecretFeatures: string[];
  telescopeModalOpen: boolean;
  worldInteractionRevision: number;
  herbEffect: HerbEffectState | null;
  gardenSave: GardenSaveData;
  personalContent: PersonalContentVault;
  storageReady: boolean;
  personalContentReady: boolean;
  saveRevision: number;
  personalContentRevision: number;
  lastSavedAt: number | null;
  lastGrowthTickAt: number;
  newGardenModalOpen: boolean;
  preResetBackupInfo: { updatedAt: number; plantCount: number } | null;
  openNewGardenModal: () => void;
  closeNewGardenModal: () => void;
  refreshPreResetBackupStatus: () => Promise<void>;
  startNewGardenForVanessa: () => Promise<void>;
  restorePreResetGarden: () => Promise<boolean>;
  dismissWelcomeIntro: () => void;
  toggleHud: () => void;
  setHudVisible: (visible: boolean) => void;
  setHighQuality: (highQuality: boolean) => void;
  setTimeOfDay: (mode: TimeOfDayMode) => void;
  setWeatherMode: (mode: WeatherMode) => void;
  toggleSlowWalk: () => void;
  setCameraMode: (mode: CameraMode) => void;
  toggleCameraMode: () => void;
  recenterCharacterCamera: () => void;
  setActiveTool: (tool: GardenToolMode) => void;
  openJournal: (tab?: JournalTab, section?: JournalMemoriesSection) => void;
  closeJournal: () => void;
  setJournalTab: (tab: JournalTab) => void;
  setJournalMemoriesSection: (section: JournalMemoriesSection) => void;
  setSelectedSeedSpeciesId: (speciesId: string) => void;
  setSelectedBredSeedId: (bredSeedId: string | null) => void;
  selectPlant: (plantId: string | null) => void;
  startCrossbreed: (plantId: string) => void;
  cancelCrossbreed: () => void;
  completeCrossbreed: (partnerPlantId: string) => boolean;
  setSelectedDecorationItemId: (itemId: string) => void;
  selectDecoration: (decorationId: string | null) => void;
  setMovingDecorationId: (decorationId: string | null) => void;
  openMemory: (memoryId: string) => void;
  closeMemory: () => void;
  openCustomMoment: (momentId: string, focusCamera?: boolean) => void;
  closeCustomMoment: () => void;
  evaluateSurprises: () => void;
  openSurprise: (surpriseId: string, focusCamera?: boolean) => void;
  closeSurprise: () => void;
  dismissSurpriseWhisper: (surpriseId: string) => void;
  addPersonalNote: (title: string, text: string) => boolean;
  deletePersonalNote: (noteId: string) => void;
  upsertCustomMoment: (
    input: Partial<CustomMomentRecord> & { id?: string },
  ) => CustomMomentRecord;
  deleteCustomMoment: (momentId: string) => void;
  toggleCustomMomentEnabled: (momentId: string) => void;
  toggleCustomMomentSecret: (momentId: string) => void;
  upsertSurprise: (
    input: Partial<SurpriseRecord> & { id?: string },
  ) => SurpriseRecord;
  deleteSurprise: (surpriseId: string) => void;
  toggleSurpriseEnabled: (surpriseId: string) => void;
  importGardenBackup: (
    data: GardenSaveData,
    importedPersonalContent?: PersonalContentVault,
  ) => void;
  setActionFeedback: (message: string | null) => void;
  spawnWaterSplash: (position: [number, number, number]) => void;
  removeWaterSplash: (id: string) => void;
  focusCameraPreset: (presetId: CameraPresetId) => void;
  focusCameraOnPoint: (
    target: [number, number, number],
    offset?: [number, number, number],
  ) => void;
  clearCameraTransition: () => void;
  markCameraManualMove: () => void;
  persistCameraPose: (pose: CameraPoseSave) => void;
  openPhotoMode: () => void;
  closePhotoMode: () => void;
  setPhotoFilter: (filter: PhotoFilterId) => void;
  setPhotoZoom: (zoom: number) => void;
  setPhotoTimeOverride: (timeMode: TimeOfDayMode | null) => void;
  setPhotoWeatherOverride: (weatherMode: WeatherMode | null) => void;
  setPhotoPetPose: (pose: PhotoPetPoseId) => void;
  saveKeepsakePhoto: (
    dataUrl: string,
    label?: string,
    areaId?: AreaId,
    filterId?: string,
  ) => PersonalPhotoAsset;
  deleteKeepsakePhoto: (photoId: string) => void;
  addPetCompanion: (input: {
    type: CompanionPetType;
    name: string;
    personalityId: PetPersonalityId;
    homeAreaId?: AreaId | 'all';
  }) => PetCompanionRecord;
  updatePetCompanion: (
    petId: string,
    patch: {
      name?: string;
      type?: CompanionPetType;
      personalityId?: PetPersonalityId;
      homeAreaId?: AreaId | 'all';
    },
  ) => void;
  deletePetCompanion: (petId: string) => void;
  interactWithPet: (petId: string, mode?: 'pet' | 'play') => void;
  callPetsToVanessa: () => void;
  refillAreaBowls: (areaId: AreaId, kind?: 'food' | 'water' | 'both') => void;
  consumeAreaBowl: (areaId: AreaId, kind: 'food' | 'water', amount?: number) => void;
  feedPetCompanion: (petId: string) => void;
  syncPetSimulationBatch: (
    updates: Array<{
      id: string;
      hunger: number;
      thirst: number;
      energy: number;
      mood: number;
      growthStage?: PetGrowthStage;
    }>,
  ) => void;
  trySpawnOffspring: (
    parentAId: string,
    parentBId: string,
    areaId: AreaId,
  ) => boolean;
  hydrateGardenSave: (data: GardenSaveData) => void;
  hydratePersonalContent: (vault: PersonalContentVault) => void;
  updateGardenSave: (updater: (prev: GardenSaveData) => GardenSaveData) => void;
  markGardenSaved: () => void;
  tickPlantGrowth: (now?: number, forcePersist?: boolean) => boolean;
  plantSeed: (
    speciesId: string,
    position: [number, number, number],
    bredSeedId?: string | null,
  ) => PlantInstanceRecord | null;
  waterPlant: (plantId: string) => boolean;
  harvestPlantSeeds: (plantId: string) => boolean;
  craftSeedPacket: (speciesId: string) => boolean;
  craftWorkbenchRecipe: (recipeId: string) => boolean;
  claimTaskReward: (taskId: string) => boolean;
  placeDecoration: (itemId: string, position: [number, number, number]) => DecorationRecord | null;
  moveDecoration: (decorationId: string, position: [number, number, number]) => boolean;
  rotateDecoration: (decorationId: string, deltaRad: number) => void;
  storeDecorationToInventory: (decorationId: string) => boolean;
  craftDecoration: (itemId: string) => boolean;
  switchArea: (areaId: AreaId, fromPortalAreaId?: AreaId) => boolean;
  unlockArea: (areaId: AreaId, fromPortalAreaId?: AreaId) => boolean;
  openTeleportMap: (areaId?: AreaId) => void;
  closeTeleportMap: () => void;
  setTeleportSelectedArea: (areaId: AreaId) => void;
  teleportToWaypoint: (waypointId: string) => boolean;
  toggleGardenHouseDoor: () => void;
  toggleGardenHouseWindows: () => void;
  setGardenHouseDoorOpen: (open: boolean) => void;
  setPlayerInsideGardenHouse: (inside: boolean) => void;
  setGardenHouseFloor: (floor: 'ground' | 'attic') => void;
  openHouseCustomizer: () => void;
  closeHouseCustomizer: () => void;
  updateHouseInterior: (patch: Partial<HouseInteriorCustomization>) => void;
  updateWorldLighting: (patch: Partial<WorldLightingConfig>) => void;
  sitOnTarget: (spot: {
    label: string;
    seatX: number;
    seatY: number;
    seatZ: number;
    seatYaw: number;
    returnX: number;
    returnZ: number;
    focusPreset?: CameraPresetId;
  }) => void;
  lieInBedAndSleep: () => void;
  standUpOrWakeUp: () => void;
  sleepThroughNight: () => void;
  startGardenActivity: (activity: Exclude<GardenActivityId, 'none'>) => void;
  stopGardenActivity: () => void;
  consumeHerbalItem: (recipeId: string) => boolean;
  clearHerbEffect: () => void;
  toggleWorldLight: (lightId: string) => void;
  toggleOpenedWorldObject: (openableId: string) => void;
  triggerWorldMechanism: (mechanismId: string) => void;
  gatherWorldSpot: (spotId: string) => boolean;
  pickUpWorldItem: (pickupId: string) => void;
  placeHeldWorldItemAt: (spotId: string) => void;
  dropHeldWorldItemAtCharacter: () => void;
  pickUpPaperBoat: (boatId: string, options?: { silentFeedback?: boolean }) => boolean;
  launchHeldPaperBoatAt: (x: number, z: number) => boolean;
  launchHeldPaperBoatNearCharacter: () => boolean;
  foldExtraPaperBoat: () => boolean;
  inspectWorldFeature: (inspectId: string) => void;
  closeInspectedFeature: () => void;
  openTelescopeModal: () => void;
  closeTelescopeModal: () => void;
}

function releaseHeldPaperBoatToSafeWater(boatId: string): void {
  const spec = getPaperBoatSpec(boatId);
  if (!spec) return;
  const safe =
    resolveBoatWaterPlacement(spec.defaultX, spec.defaultZ, boatId) ?? {
      x: spec.defaultX,
      z: spec.defaultZ,
    };
  placePaperBoatInWaterRuntime(boatId, safe.x, safe.z);
}

function persistSettingsSnapshot(settings: UserSettingsSave) {
  saveUserSettings(settings);
}

let teleportOutTimer: number | null = null;
let teleportInTimer: number | null = null;

export const useGameStore = create<GameState>((set, get) => ({
  currentArea: 'first-meadow',
  hudVisible: initialSettings.hudVisible,
  highQuality: initialSettings.highQuality,
  timeOfDay: initialSettings.timeOfDay,
  weatherMode: initialSettings.weatherMode,
  houseInterior: initialSettings.houseInterior ?? createDefaultHouseInterior(),
  worldLighting: initialSettings.worldLighting ?? createDefaultWorldLighting(),
  slowWalkEnabled: false,
  activeTool: 'explore',
  journalOpen: false,
  journalTab: 'pouch',
  journalMemoriesSection: 'moments',
  selectedSeedSpeciesId: 'meadow-daisy',
  selectedBredSeedId: null,
  selectedPlantId: null,
  breedingSourcePlantId: null,
  selectedDecorationItemId: 'garden-lantern',
  selectedDecorationId: null,
  movingDecorationId: null,
  activeMemoryId: null,
  activeCustomMomentId: null,
  activeSurpriseId: null,
  discoveredWhisperSurpriseId: null,
  dismissedWhisperIds: [],
  actionFeedback: null,
  waterSplashes: [],
  activeCameraPreset: initialCameraPose ? initialCameraPose.presetId : 'overview',
  cameraMode: 'character',
  recenterCameraNonce: 0,
  teleportSnapNonce: 0,
  teleportMapOpen: false,
  teleportSelectedArea: 'first-meadow',
  teleportTransition: null,
  savedCameraPose: initialCameraPose,
  cameraTransition: null,
  photoModeActive: false,
  photoFilter: 'normal',
  photoZoom: 1.0,
  photoTimeOverride: null,
  photoWeatherOverride: null,
  photoPetPose: 'auto',
  gardenHouseDoorOpen: false,
  gardenHouseWindowsOpen: false,
  playerInsideGardenHouse: false,
  gardenHouseFloor: 'ground',
  houseCustomizerOpen: false,
  characterPose: 'stand',
  activePoseTargetLabel: null,
  activeGardenActivity: 'none',
  toggledWorldLights: {},
  openedWorldObjects: {},
  activatedMechanisms: {},
  gatherSpotTimestamps: {},
  heldWorldItemId: null,
  heldPaperBoatId: null,
  activePaperBoatIds: ['egg-paperboat-brook'],
  placedWorldItems: {},
  inspectedFeature: null,
  discoveredSecretFeatures: [],
  telescopeModalOpen: false,
  worldInteractionRevision: 0,
  herbEffect: null,
  gardenSave: createDefaultGardenSaveData(),
  personalContent: createDefaultPersonalContentVault(),
  storageReady: false,
  personalContentReady: false,
  saveRevision: 0,
  personalContentRevision: 0,
  lastSavedAt: null,
  lastGrowthTickAt: Date.now(),
  newGardenModalOpen: false,
  preResetBackupInfo: null,
  openNewGardenModal: () => set({ newGardenModalOpen: true }),
  closeNewGardenModal: () => set({ newGardenModalOpen: false }),
  refreshPreResetBackupStatus: async () => {
    const backup = await loadPreResetBackup();
    set({
      preResetBackupInfo: backup
        ? { updatedAt: backup.updatedAt, plantCount: backup.plants.length }
        : null,
    });
  },
  startNewGardenForVanessa: async () => {
    const state = get();
    const now = Date.now();

    // 1. Always preserve a pre-reset snapshot of gameplay state first
    await savePreResetBackup(state.gardenSave);
    const snapshotInfo = {
      updatedAt: now,
      plantCount: state.gardenSave.plants.length,
    };

    // 2. Build fresh Vanessa starter garden (personalContent vault remains 100% untouched)
    const freshSave = ensureStarterGardenInitialized(
      createDefaultGardenSaveData(now),
      now,
    );
    freshSave.hasSeenWelcome = false;

    clearCameraPose();
    resetCharacterToAreaSpawn('first-meadow');
    await saveGardenSave(freshSave);

    set((prev) => ({
      currentArea: 'first-meadow',
      activeTool: 'explore',
      cameraMode: 'character',
      recenterCameraNonce: prev.recenterCameraNonce + 1,
      savedCameraPose: null,
      cameraTransition: null,
      activeCameraPreset: 'overview',
      selectedPlantId: null,
      selectedDecorationId: null,
      movingDecorationId: null,
      breedingSourcePlantId: null,
      activeMemoryId: null,
      activeCustomMomentId: null,
      activeSurpriseId: null,
      discoveredWhisperSurpriseId: null,
      dismissedWhisperIds: [],
      selectedBredSeedId: null,
      journalOpen: false,
      newGardenModalOpen: false,
      gardenHouseDoorOpen: false,
      playerInsideGardenHouse: false,
      gardenHouseFloor: 'ground',
      houseCustomizerOpen: false,
      preResetBackupInfo: snapshotInfo,
      heldPaperBoatId: null,
      activePaperBoatIds: ['egg-paperboat-brook'],
      actionFeedback: 'Ein neuer Garten für Vanessa ist bereit',
      lastGrowthTickAt: now,
      lastSavedAt: now,
      gardenSave: freshSave,
      saveRevision: prev.saveRevision + 1,
    }));
    resetAllPaperBoatRuntimes();
  },
  restorePreResetGarden: async () => {
    const backup = await loadPreResetBackup();
    if (!backup) {
      set({ actionFeedback: 'Keine vorherige Sicherung vorhanden.' });
      return false;
    }

    const now = Date.now();
    const restored: GardenSaveData = {
      ...backup,
      updatedAt: now,
    };
    resetCharacterToAreaSpawn(restored.lastSavedArea);
    await saveGardenSave(restored);

    set((prev) => ({
      currentArea: restored.lastSavedArea,
      activeTool: 'explore',
      cameraMode: 'character',
      recenterCameraNonce: prev.recenterCameraNonce + 1,
      selectedPlantId: null,
      selectedDecorationId: null,
      movingDecorationId: null,
      breedingSourcePlantId: null,
      activeMemoryId: null,
      activeCustomMomentId: null,
      activeSurpriseId: null,
      discoveredWhisperSurpriseId: null,
      dismissedWhisperIds: [],
      selectedBredSeedId: null,
      journalOpen: false,
      newGardenModalOpen: false,
      heldPaperBoatId: null,
      activePaperBoatIds: ['egg-paperboat-brook'],
      actionFeedback: 'Vorheriger Spielstand wiederhergestellt',
      lastGrowthTickAt: now,
      lastSavedAt: now,
      gardenSave: restored,
      saveRevision: prev.saveRevision + 1,
    }));
    resetAllPaperBoatRuntimes();
    return true;
  },
  dismissWelcomeIntro: () =>
    set((prev) => ({
      gardenSave: {
        ...prev.gardenSave,
        hasSeenWelcome: true,
        updatedAt: Date.now(),
      },
      saveRevision: prev.saveRevision + 1,
    })),
  setActiveTool: (tool) =>
    set({
      activeTool: tool,
      selectedPlantId: tool === 'edit' ? null : get().selectedPlantId,
      breedingSourcePlantId: null,
      activeMemoryId: null,
      activeCustomMomentId: null,
      activeSurpriseId: null,
      selectedDecorationId: tool === 'edit' ? get().selectedDecorationId : null,
      movingDecorationId: null,
      actionFeedback: null,
    }),
  openJournal: (tab, section) =>
    set((state) => ({
      journalOpen: true,
      journalTab: tab ?? state.journalTab,
      journalMemoriesSection: section ?? state.journalMemoriesSection,
    })),
  closeJournal: () => set({ journalOpen: false }),
  setJournalTab: (tab) => set({ journalTab: tab }),
  setJournalMemoriesSection: (section) =>
    set({ journalMemoriesSection: section }),
  setSelectedSeedSpeciesId: (speciesId) =>
    set({
      selectedSeedSpeciesId: speciesId,
      selectedBredSeedId: null,
      actionFeedback: null,
    }),
  setSelectedBredSeedId: (bredSeedId) =>
    set((state) => {
      const packet = bredSeedId
        ? (state.gardenSave.bredSeeds ?? []).find((b) => b.id === bredSeedId)
        : null;
      return {
        selectedBredSeedId: bredSeedId,
        selectedSeedSpeciesId: packet ? packet.speciesId : state.selectedSeedSpeciesId,
        actionFeedback: null,
      };
    }),
  selectPlant: (plantId) => {
    if (plantId) {
      set({
        selectedPlantId: plantId,
        selectedDecorationId: null,
        activeMemoryId: null,
        activeCustomMomentId: null,
        activeSurpriseId: null,
      });
    } else {
      set({
        selectedPlantId: null,
        breedingSourcePlantId: null,
      });
    }
  },
  startCrossbreed: (plantId) => {
    const state = get();
    const plant = state.gardenSave.plants.find((p) => p.id === plantId);
    if (!plant || getGrowthStage(plant.growthProgress) !== 'bloom') return;
    set({
      breedingSourcePlantId: plantId,
      selectedPlantId: plantId,
      actionFeedback: 'Tippe eine zweite blühende Blume auf der Wiese an',
    });
  },
  cancelCrossbreed: () =>
    set({
      breedingSourcePlantId: null,
      actionFeedback: null,
    }),
  completeCrossbreed: (partnerPlantId) => {
    const state = get();
    const sourceId = state.breedingSourcePlantId;
    if (!sourceId || sourceId === partnerPlantId) return false;

    const plantA = state.gardenSave.plants.find((p) => p.id === sourceId);
    const plantB = state.gardenSave.plants.find((p) => p.id === partnerPlantId);
    if (!plantA || !plantB) return false;

    if (
      getGrowthStage(plantA.growthProgress) !== 'bloom' ||
      getGrowthStage(plantB.growthProgress) !== 'bloom'
    ) {
      return false;
    }

    const outcome = crossbreedPlants(plantA, plantB);
    if (!outcome) return false;

    const now = Date.now();
    const nextInv = { ...state.gardenSave.inventory };
    let nextBredSeeds = [...(state.gardenSave.bredSeeds ?? [])];
    const discovered = new Set(state.gardenSave.discoveredSpeciesIds);
    const newlyDiscovered =
      outcome.isNewHybridSpecies && !discovered.has(outcome.speciesId);

    if (outcome.isNewHybridSpecies) {
      const seedKey = getSeedInventoryKey(outcome.speciesId);
      nextInv[seedKey] = (nextInv[seedKey] ?? 0) + outcome.seedAmount;
      discovered.add(outcome.speciesId);
    } else {
      const existingIdx = nextBredSeeds.findIndex(
        (b) =>
          b.speciesId === outcome.speciesId &&
          b.label === outcome.label &&
          b.traits.petalColor === outcome.traits.petalColor,
      );
      if (existingIdx >= 0) {
        const existing = nextBredSeeds[existingIdx];
        nextBredSeeds[existingIdx] = {
          ...existing,
          count: existing.count + outcome.seedAmount,
        };
      } else {
        const packet: BredSeedPacket = {
          id: `bred-${now}-${Math.random().toString(36).slice(2, 6)}`,
          speciesId: outcome.speciesId,
          label: outcome.label,
          traits: outcome.traits,
          count: outcome.seedAmount,
          createdAt: now,
        };
        nextBredSeeds = [packet, ...nextBredSeeds];
      }
    }

    const feedback = newlyDiscovered
      ? `Neue Art entdeckt: ${outcome.label} (+${outcome.seedAmount} Samen)`
      : `Kreuzung gelungen: +${outcome.seedAmount}× ${outcome.label}`;

    set((prev) => ({
      breedingSourcePlantId: null,
      selectedPlantId: partnerPlantId,
      actionFeedback: feedback,
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: now,
        inventory: nextInv,
        bredSeeds: nextBredSeeds,
        discoveredSpeciesIds: Array.from(discovered),
        stats: {
          ...prev.gardenSave.stats,
          crossbredCount: (prev.gardenSave.stats.crossbredCount ?? 0) + 1,
        },
      },
      saveRevision: prev.saveRevision + 1,
    }));

    get().spawnWaterSplash(plantA.position);
    get().spawnWaterSplash(plantB.position);
    return true;
  },
  setSelectedDecorationItemId: (itemId) =>
    set({
      selectedDecorationItemId: itemId,
      selectedDecorationId: null,
      movingDecorationId: null,
      actionFeedback: null,
    }),
  selectDecoration: (decorationId) => {
    if (decorationId) {
      set({
        selectedDecorationId: decorationId,
        movingDecorationId: null,
        selectedPlantId: null,
        breedingSourcePlantId: null,
        activeMemoryId: null,
        activeCustomMomentId: null,
        activeSurpriseId: null,
      });
    } else {
      set({
        selectedDecorationId: null,
        movingDecorationId: null,
      });
    }
  },
  setMovingDecorationId: (decorationId) =>
    set({
      movingDecorationId: decorationId,
      actionFeedback: decorationId
        ? 'Tippe auf eine freie Stelle zum Verschieben'
        : null,
    }),
  setActionFeedback: (message) => set({ actionFeedback: message }),
  spawnWaterSplash: (position) =>
    set((state) => ({
      waterSplashes: [
        ...state.waterSplashes.slice(-8),
        {
          id: `splash-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          position,
          createdAt: Date.now(),
        },
      ],
    })),
  removeWaterSplash: (id) =>
    set((state) => ({
      waterSplashes: state.waterSplashes.filter((b) => b.id !== id),
    })),
  toggleHud: () =>
    set((state) => {
      const nextHud = !state.hudVisible;
      persistSettingsSnapshot({
        hudVisible: nextHud,
        highQuality: state.highQuality,
        timeOfDay: state.timeOfDay,
        weatherMode: state.weatherMode,
        houseInterior: state.houseInterior,
        worldLighting: state.worldLighting,
      });
      return { hudVisible: nextHud };
    }),
  setHudVisible: (visible) =>
    set((state) => {
      persistSettingsSnapshot({
        hudVisible: visible,
        highQuality: state.highQuality,
        timeOfDay: state.timeOfDay,
        weatherMode: state.weatherMode,
        houseInterior: state.houseInterior,
        worldLighting: state.worldLighting,
      });
      return { hudVisible: visible };
    }),
  setHighQuality: (highQuality) =>
    set((state) => {
      persistSettingsSnapshot({
        hudVisible: state.hudVisible,
        highQuality,
        timeOfDay: state.timeOfDay,
        weatherMode: state.weatherMode,
        houseInterior: state.houseInterior,
        worldLighting: state.worldLighting,
      });
      return { highQuality };
    }),
  setTimeOfDay: (timeOfDay) => {
    set((state) => {
      persistSettingsSnapshot({
        hudVisible: state.hudVisible,
        highQuality: state.highQuality,
        timeOfDay,
        weatherMode: state.weatherMode,
        houseInterior: state.houseInterior,
        worldLighting: state.worldLighting,
      });
      return { timeOfDay };
    });
    get().evaluateSurprises();
  },
  setWeatherMode: (weatherMode) => {
    set((state) => {
      persistSettingsSnapshot({
        hudVisible: state.hudVisible,
        highQuality: state.highQuality,
        timeOfDay: state.timeOfDay,
        weatherMode,
        houseInterior: state.houseInterior,
        worldLighting: state.worldLighting,
      });
      const feedbackMap: Record<WeatherMode, string> = {
        auto: 'Dynamischer Wetterwechsel aktiviert',
        clear: 'Die Sonne scheint wieder warm über dem Garten',
        cloudy: 'Weiche Wolken ziehen gemütlich vorüber',
        foggy: 'Ein verträumter Nebelschleier legt sich über die Wiese',
        'light-rain': 'Feiner Sprühregen befeuchtet langsam den Boden',
        rain: 'Sanfter Regen durchfeuchtet allmählich die Blumenbeete',
        'heavy-rain': 'Ein kräftiger Sommerschauer erfrischt den Garten',
        thunderstorm: 'Ein Sommergewitter zieht mit Blitz und Donner auf',
      };

      return {
        weatherMode,
        actionFeedback: feedbackMap[weatherMode],
      };
    });
    get().evaluateSurprises();
  },
  toggleSlowWalk: () =>
    set((state) => {
      const next = !state.slowWalkEnabled;
      return {
        slowWalkEnabled: next,
        actionFeedback: next ? 'Ruhiges Gehen aktiv (C)' : 'Normales Tempo (C)',
      };
    }),
  setCameraMode: (mode) =>
    set((state) => ({
      cameraMode: mode,
      recenterCameraNonce:
        mode === 'character'
          ? state.recenterCameraNonce + 1
          : state.recenterCameraNonce,
      cameraTransition: mode === 'character' ? null : state.cameraTransition,
      actionFeedback:
        mode === 'character'
          ? 'Kamera folgt der Spielfigur (V)'
          : 'Freie Kamera aktiv (V)',
    })),
  toggleCameraMode: () => {
    const nextMode = get().cameraMode === 'character' ? 'free' : 'character';
    get().setCameraMode(nextMode);
  },
  recenterCharacterCamera: () =>
    set((state) => ({
      cameraMode: 'character',
      cameraTransition: null,
      recenterCameraNonce: state.recenterCameraNonce + 1,
    })),
  focusCameraPreset: (presetId) =>
    set((state) => {
      const pose = CAMERA_PRESETS[presetId];
      return {
        cameraMode: 'free',
        activeCameraPreset: presetId,
        cameraTransition: {
          position: pose.position,
          target: pose.target,
          presetId,
          nonce: (state.cameraTransition?.nonce ?? 0) + 1,
        },
      };
    }),
  focusCameraOnPoint: (target, offset = [3.2, 2.4, 3.6]) =>
    set((state) => ({
      cameraMode: 'free',
      activeCameraPreset: null,
      cameraTransition: {
        position: [
          target[0] + offset[0],
          target[1] + offset[1],
          target[2] + offset[2],
        ],
        target,
        presetId: null,
        nonce: (state.cameraTransition?.nonce ?? 0) + 1,
      },
    })),
  clearCameraTransition: () => set({ cameraTransition: null }),
  markCameraManualMove: () => set({ activeCameraPreset: null }),
  persistCameraPose: (pose) => {
    saveCameraPose(pose);
    if (get().savedCameraPose !== pose) {
      set({ savedCameraPose: pose });
    }
  },
  openPhotoMode: () =>
    set({
      photoModeActive: true,
      activeMemoryId: null,
      activeCustomMomentId: null,
      activeSurpriseId: null,
      inspectedFeature: null,
      telescopeModalOpen: false,
      journalOpen: false,
    }),
  closePhotoMode: () =>
    set({
      photoModeActive: false,
      photoZoom: 1.0,
      photoTimeOverride: null,
      photoWeatherOverride: null,
      photoPetPose: 'auto',
    }),
  setPhotoFilter: (filter) => set({ photoFilter: filter }),
  setPhotoZoom: (zoom) => set({ photoZoom: zoom }),
  setPhotoTimeOverride: (timeMode) => set({ photoTimeOverride: timeMode }),
  setPhotoWeatherOverride: (weatherMode) =>
    set({ photoWeatherOverride: weatherMode }),
  setPhotoPetPose: (pose) => set({ photoPetPose: pose }),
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
        gardenSave: summary.changed
          ? {
              ...prev.gardenSave,
              updatedAt: now,
              plants: summary.plants,
            }
          : prev.gardenSave,
        saveRevision: summary.changed ? prev.saveRevision + 1 : prev.saveRevision,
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
  saveKeepsakePhoto: (dataUrl, label, areaId, filterId) => {
    const now = Date.now();
    const asset: PersonalPhotoAsset = {
      id: `photo-${now}-${Math.random().toString(36).slice(2, 6)}`,
      label: label?.trim() || undefined,
      dataUrl,
      areaId: areaId ?? get().currentArea,
      filterId,
      createdAt: now,
    };
    set((prev) => ({
      actionFeedback: 'Foto in deiner Garten-Galerie gespeichert!',
      personalContent: {
        ...prev.personalContent,
        updatedAt: now,
        keepsakePhotos: [asset, ...prev.personalContent.keepsakePhotos],
      },
      personalContentRevision: prev.personalContentRevision + 1,
    }));
    return asset;
  },
  deleteKeepsakePhoto: (photoId) => {
    set((prev) => ({
      actionFeedback: 'Foto aus der Galerie entfernt',
      personalContent: {
        ...prev.personalContent,
        updatedAt: Date.now(),
        keepsakePhotos: prev.personalContent.keepsakePhotos.filter(
          (p) => p.id !== photoId,
        ),
      },
      personalContentRevision: prev.personalContentRevision + 1,
    }));
  },
  addPetCompanion: ({ type, name, personalityId, homeAreaId = 'all' }) => {
    const now = Date.now();
    const species = PET_SPECIES_MAP[type];
    const personalityDef = PET_PERSONALITY_MAP[personalityId];
    const record: PetCompanionRecord = {
      id: `pet-${now}-${Math.random().toString(36).slice(2, 6)}`,
      type,
      name: name.trim() || species.defaultName,
      personality: personalityDef.label,
      personalityId,
      homeAreaId,
      createdAt: now,
      hunger: 88,
      thirst: 90,
      energy: 92,
      mood: 94,
      growthStage: 'adult',
      coatVariant: (get().personalContent.petCompanions?.length ?? 0) % 3,
    };
    set((prev) => {
      const existing = prev.personalContent.petCompanions ?? [];
      return {
        actionFeedback: `${record.name} (${species.label}) ist in deinen Garten eingezogen!`,
        personalContent: {
          ...prev.personalContent,
          updatedAt: now,
          petCompanions: [...existing, record],
        },
        personalContentRevision: prev.personalContentRevision + 1,
      };
    });
    return record;
  },
  updatePetCompanion: (petId, patch) => {
    const now = Date.now();
    set((prev) => {
      const existing = prev.personalContent.petCompanions ?? [];
      const nextPets = existing.map((pet) => {
        if (pet.id !== petId) return pet;
        const nextPersonalityId = patch.personalityId ?? pet.personalityId;
        const nextPersonality =
          nextPersonalityId && PET_PERSONALITY_MAP[nextPersonalityId]
            ? PET_PERSONALITY_MAP[nextPersonalityId].label
            : pet.personality;
        return {
          ...pet,
          type: patch.type ?? pet.type,
          name:
            patch.name !== undefined && patch.name.trim()
              ? patch.name.trim()
              : pet.name,
          personalityId: nextPersonalityId,
          personality: nextPersonality,
          homeAreaId: patch.homeAreaId ?? pet.homeAreaId ?? 'all',
        };
      });
      return {
        actionFeedback: 'Begleiter aktualisiert',
        personalContent: {
          ...prev.personalContent,
          updatedAt: now,
          petCompanions: nextPets,
        },
        personalContentRevision: prev.personalContentRevision + 1,
      };
    });
  },
  deletePetCompanion: (petId) => {
    const now = Date.now();
    set((prev) => {
      const existing = prev.personalContent.petCompanions ?? [];
      const removed = existing.find((p) => p.id === petId);
      return {
        actionFeedback: removed
          ? `${removed.name} macht nun Pause im Gartenhaus`
          : 'Begleiter entfernt',
        personalContent: {
          ...prev.personalContent,
          updatedAt: now,
          petCompanions: existing.filter((p) => p.id !== petId),
        },
        personalContentRevision: prev.personalContentRevision + 1,
      };
    });
  },
  interactWithPet: (petId, mode = 'pet') => {
    const pet = get().personalContent.petCompanions?.find((p) => p.id === petId);
    const petName = pet?.name ?? 'Dein Begleiter';
    playPetSound(pet?.type ?? 'rabbit', mode);
    if (mode === 'play') {
      set({
        actionFeedback: `${petName} macht einen fröhlichen Luftsprung und spielt mit dir!`,
      });
    } else {
      set({
        actionFeedback: `${petName} freut sich sehr über deine Streicheleinheit!`,
      });
    }
  },
  callPetsToVanessa: () => {
    const count = requestAllPetsCallToPlayer(
      characterMotionState.x,
      characterMotionState.z,
    );
    playGentleSurpriseSound('wind-bell');
    set({
      actionFeedback:
        count > 0
          ? 'Deine tierischen Begleiter trippeln fröhlich zu dir!'
          : 'Momentan ist kein Begleiter in diesem Gartenbereich unterwegs.',
    });
  },
  refillAreaBowls: (areaId, kind = 'both') => {
    const now = Date.now();
    playGentleSurpriseSound('chime-soft');
    set((prev) => {
      const currentBowls = prev.gardenSave.areaBowlLevels ?? {};
      const existing = currentBowls[areaId] ?? {
        food: 0.9,
        water: 0.9,
        updatedAt: now,
      };
      const nextEntry = {
        food: kind === 'water' ? existing.food : 1.0,
        water: kind === 'food' ? existing.water : 1.0,
        updatedAt: now,
      };
      return {
        actionFeedback:
          kind === 'food'
            ? 'Die Futterschale wurde frisch aufgefüllt!'
            : kind === 'water'
              ? 'Frisches, klares Wasser plätschert in der Trinkschale.'
              : 'Futter- und Wasserschale sind wieder randvoll aufgefüllt!',
        gardenSave: {
          ...prev.gardenSave,
          updatedAt: now,
          areaBowlLevels: {
            ...currentBowls,
            [areaId]: nextEntry,
          },
        },
        saveRevision: prev.saveRevision + 1,
      };
    });
  },
  consumeAreaBowl: (areaId, kind, amount = 0.08) => {
    const now = Date.now();
    set((prev) => {
      const currentBowls = prev.gardenSave.areaBowlLevels ?? {};
      const existing = currentBowls[areaId] ?? {
        food: 0.9,
        water: 0.9,
        updatedAt: now,
      };
      const nextEntry = {
        food:
          kind === 'food'
            ? Math.max(0, Number((existing.food - amount).toFixed(3)))
            : existing.food,
        water:
          kind === 'water'
            ? Math.max(0, Number((existing.water - amount).toFixed(3)))
            : existing.water,
        updatedAt: now,
      };
      return {
        gardenSave: {
          ...prev.gardenSave,
          areaBowlLevels: {
            ...currentBowls,
            [areaId]: nextEntry,
          },
        },
        saveRevision: prev.saveRevision + 1,
      };
    });
  },
  feedPetCompanion: (petId) => {
    const now = Date.now();
    const target = get().personalContent.petCompanions?.find((p) => p.id === petId);
    if (!target) return;
    playPetSound(target.type, 'pet');
    set((prev) => {
      const existing = prev.personalContent.petCompanions ?? [];
      const nextPets = existing.map((pet) =>
        pet.id === petId
          ? {
              ...pet,
              hunger: Math.min(100, (pet.hunger ?? 75) + 32),
              thirst: Math.min(100, (pet.thirst ?? 80) + 28),
              mood: Math.min(100, (pet.mood ?? 85) + 12),
            }
          : pet,
      );
      return {
        actionFeedback: `${target.name} knabbert vergnügt an einem Leckerbissen!`,
        personalContent: {
          ...prev.personalContent,
          updatedAt: now,
          petCompanions: nextPets,
        },
        personalContentRevision: prev.personalContentRevision + 1,
      };
    });
  },
  syncPetSimulationBatch: (updates) => {
    if (updates.length === 0) return;
    const now = Date.now();
    set((prev) => {
      const existing = prev.personalContent.petCompanions ?? [];
      let changed = false;
      const nextPets = existing.map((pet) => {
        const upd = updates.find((u) => u.id === pet.id);
        if (!upd) return pet;
        changed = true;
        return {
          ...pet,
          hunger: Math.max(0, Math.min(100, Math.round(upd.hunger))),
          thirst: Math.max(0, Math.min(100, Math.round(upd.thirst))),
          energy: Math.max(0, Math.min(100, Math.round(upd.energy))),
          mood: Math.max(0, Math.min(100, Math.round(upd.mood))),
          growthStage: upd.growthStage ?? pet.growthStage ?? 'adult',
        };
      });
      if (!changed) return prev;
      return {
        personalContent: {
          ...prev.personalContent,
          updatedAt: now,
          petCompanions: nextPets,
        },
        personalContentRevision: prev.personalContentRevision + 1,
      };
    });
  },
  trySpawnOffspring: (parentAId, parentBId, areaId) => {
    const state = get();
    const existing = state.personalContent.petCompanions ?? [];
    if (existing.length >= 6) return false;
    const parentA = existing.find((p) => p.id === parentAId);
    const parentB = existing.find((p) => p.id === parentBId);
    if (!parentA || !parentB || parentA.type !== parentB.type) return false;
    if (
      (parentA.growthStage ?? 'adult') !== 'adult' ||
      (parentB.growthStage ?? 'adult') !== 'adult'
    ) {
      return false;
    }
    if ((parentA.hunger ?? 80) < 60 || (parentB.hunger ?? 80) < 60) return false;
    if ((parentA.thirst ?? 80) < 60 || (parentB.thirst ?? 80) < 60) return false;
    // Prevent uncontrolled multiplication: max 1 juvenile per parent pair
    const hasExistingOffspring = existing.some(
      (p) =>
        p.parentIds &&
        ((p.parentIds[0] === parentAId && p.parentIds[1] === parentBId) ||
          (p.parentIds[0] === parentBId && p.parentIds[1] === parentAId)),
    );
    if (hasExistingOffspring) return false;

    const babyNamesBySpecies: Record<string, string[]> = {
      rabbit: ['Hoppel', 'Flocke', 'Kleechen'],
      cat: ['Miezchen', 'Samtpfote', 'Sternchen'],
      dog: ['Welpi', 'Taps', 'Bello'],
      hedgehog: ['Stachelchen', 'Krümel', 'Nuss'],
      duck: ['Küken', 'Platsch', 'Flausch'],
    };
    const pool = babyNamesBySpecies[parentA.type] ?? ['Kleines'];
    const babyName = pool[existing.length % pool.length];
    const now = Date.now();
    const species = PET_SPECIES_MAP[parentA.type];
    const offspring: PetCompanionRecord = {
      id: `pet-offspring-${now}-${Math.random().toString(36).slice(2, 6)}`,
      type: parentA.type,
      name: babyName,
      personality: 'Verspielt & munter',
      personalityId: 'playful',
      homeAreaId: areaId,
      createdAt: now,
      hunger: 85,
      thirst: 85,
      energy: 95,
      mood: 96,
      growthStage: 'juvenile',
      parentIds: [parentAId, parentBId],
      coatVariant: ((parentA.coatVariant ?? 0) + 1) % 3,
    };

    playGentleSurpriseSound('harp-warm');
    set((prev) => ({
      actionFeedback: `Nachwuchs im Garten! ${offspring.name} (kleines ${species.label}) erkundet nun behütet den Bereich.`,
      personalContent: {
        ...prev.personalContent,
        updatedAt: now,
        petCompanions: [...(prev.personalContent.petCompanions ?? []), offspring],
      },
      personalContentRevision: prev.personalContentRevision + 1,
    }));
    return true;
  },
  hydrateGardenSave: (rawLoaded) => {
    const now = Date.now();
    const seeded = ensureStarterGardenInitialized(rawLoaded, now);
    const offlineSummary = advanceAllPlants(
      seeded.plants,
      seeded.updatedAt,
      now,
      get().weatherMode,
    );
    const hydrated: GardenSaveData = {
      ...seeded,
      plants: offlineSummary.plants,
      updatedAt: now,
    };

    const needsInitialSave =
      !rawLoaded.initializedStarter ||
      !rawLoaded.initializedDecorations ||
      offlineSummary.changed;

    set((state) => ({
      gardenSave: hydrated,
      currentArea: hydrated.lastSavedArea,
      storageReady: true,
      lastSavedAt: now,
      lastGrowthTickAt: now,
      saveRevision: needsInitialSave ? state.saveRevision + 1 : state.saveRevision,
    }));
    get().evaluateSurprises();
  },
  hydratePersonalContent: (vault) => {
    set({
      personalContent: vault,
      personalContentReady: true,
    });
    get().evaluateSurprises();
  },
  updateGardenSave: (updater) =>
    set((state) => ({
      gardenSave: updater(state.gardenSave),
      saveRevision: state.saveRevision + 1,
    })),
  markGardenSaved: () => set({ lastSavedAt: Date.now() }),
  tickPlantGrowth: (now = Date.now(), forcePersist = false) => {
    const state = get();
    if (state.herbEffect && now >= state.herbEffect.endsAt) {
      set({ herbEffect: null });
    }
    if (!state.storageReady) return false;

    const prevTick = state.lastGrowthTickAt;
    if (now <= prevTick) return false;

    const summary = advanceAllPlants(
      state.gardenSave.plants,
      prevTick,
      now,
      state.weatherMode,
    );
    if (!summary.changed) {
      set({ lastGrowthTickAt: now });
      get().evaluateSurprises();
      return false;
    }

    const shouldBumpRevision = summary.stageTransitioned || forcePersist;
    set((prev) => ({
      lastGrowthTickAt: now,
      gardenSave: {
        ...prev.gardenSave,
        plants: summary.plants,
        updatedAt: now,
      },
      saveRevision: shouldBumpRevision ? prev.saveRevision + 1 : prev.saveRevision,
    }));
    get().evaluateSurprises();

    return shouldBumpRevision;
  },
  plantSeed: (speciesId, position, bredSeedId) => {
    const state = get();
    const activeBredId =
      bredSeedId !== undefined ? bredSeedId : state.selectedBredSeedId;
    const now = Date.now();
    const id = `plant-${now}-${Math.random().toString(36).slice(2, 7)}`;

    if (activeBredId) {
      const packet = (state.gardenSave.bredSeeds ?? []).find(
        (b) => b.id === activeBredId,
      );
      if (!packet || packet.count <= 0) return null;

      const species = getPlantSpecies(packet.speciesId);
      if (!species) return null;

      const newPlant: PlantInstanceRecord = {
        id,
        speciesId: packet.speciesId,
        areaId: state.currentArea,
        position,
        rotationY: Math.random() * Math.PI * 2,
        plantedAt: now,
        lastWateredAt: now,
        moisture: 0.55,
        growthProgress: 0.03,
        traits: { ...packet.traits },
      };

      const nextBred = (state.gardenSave.bredSeeds ?? [])
        .map((b) =>
          b.id === activeBredId ? { ...b, count: b.count - 1 } : b,
        )
        .filter((b) => b.count > 0);

      set((prev) => ({
        selectedPlantId: id,
        selectedBredSeedId:
          nextBred.some((b) => b.id === activeBredId) ? activeBredId : null,
        actionFeedback: `${packet.label} gepflanzt`,
        gardenSave: {
          ...prev.gardenSave,
          updatedAt: now,
          plants: [...prev.gardenSave.plants, newPlant],
          bredSeeds: nextBred,
          discoveredSpeciesIds: prev.gardenSave.discoveredSpeciesIds.includes(
            packet.speciesId,
          )
            ? prev.gardenSave.discoveredSpeciesIds
            : [...prev.gardenSave.discoveredSpeciesIds, packet.speciesId],
          stats: {
            ...prev.gardenSave.stats,
            plantedCount: prev.gardenSave.stats.plantedCount + 1,
          },
        },
        saveRevision: prev.saveRevision + 1,
      }));

      return newPlant;
    }

    const species = getPlantSpecies(speciesId);
    if (!species) return null;

    const seedKey = getSeedInventoryKey(speciesId);
    const seedCount = state.gardenSave.inventory[seedKey] ?? 0;
    if (seedCount <= 0) return null;

    const newPlant: PlantInstanceRecord = {
      id,
      speciesId,
      areaId: state.currentArea,
      position,
      rotationY: Math.random() * Math.PI * 2,
      plantedAt: now,
      lastWateredAt: now,
      moisture: 0.55,
      growthProgress: 0.03,
      traits: { ...species.defaultTraits },
    };

    const remaining = Math.max(0, seedCount - 1);
    set((prev) => ({
      selectedPlantId: id,
      actionFeedback: `${species.name} gepflanzt`,
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: now,
        plants: [...prev.gardenSave.plants, newPlant],
        inventory: {
          ...prev.gardenSave.inventory,
          [seedKey]: remaining,
        },
        discoveredSpeciesIds: prev.gardenSave.discoveredSpeciesIds.includes(speciesId)
          ? prev.gardenSave.discoveredSpeciesIds
          : [...prev.gardenSave.discoveredSpeciesIds, speciesId],
        stats: {
          ...prev.gardenSave.stats,
          plantedCount: prev.gardenSave.stats.plantedCount + 1,
        },
      },
      saveRevision: prev.saveRevision + 1,
    }));

    get().evaluateSurprises();
    return newPlant;
  },
  waterPlant: (plantId) => {
    const state = get();
    const target = state.gardenSave.plants.find((p) => p.id === plantId);
    if (!target) return false;

    const species = getPlantSpecies(target.speciesId);
    const plantName = species?.name ?? 'Pflanze';
    const now = Date.now();
    const result = waterPlantIncremental(target, now);

    if (result.alreadySaturated) {
      set({
        selectedPlantId: plantId,
        actionFeedback: `Der Boden bei ${plantName} ist bereits gesättigt (${Math.round(
          result.beforeRatio * 100,
        )}%) – kurz abtrocknen lassen`,
      });
      return false;
    }

    const statusInfo = getMoistureStatusInfo(result.plant, now);
    const beforePct = Math.round(result.beforeRatio * 100);
    const afterPct = Math.round(result.afterRatio * 100);
    const dewKey = getResourceInventoryKey('dewdrop');
    const prevDew = state.gardenSave.inventory[dewKey] ?? 0;

    const feedback = result.isNowOverwatered
      ? `${plantName} gegossen (${beforePct}% → ${afterPct}% · sehr nass)`
      : `${plantName} gegossen (${beforePct}% → ${afterPct}% · ${statusInfo.label}, +1 Morgentau)`;

    set((prev) => ({
      selectedPlantId: plantId,
      actionFeedback: feedback,
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: now,
        plants: prev.gardenSave.plants.map((p) =>
          p.id === plantId ? result.plant : p,
        ),
        inventory: {
          ...prev.gardenSave.inventory,
          [dewKey]: result.isNowOverwatered ? prevDew : prevDew + 1,
        },
        stats: {
          ...prev.gardenSave.stats,
          wateredCount: prev.gardenSave.stats.wateredCount + 1,
        },
      },
      saveRevision: prev.saveRevision + 1,
    }));

    get().spawnWaterSplash(target.position);
    return true;
  },
  harvestPlantSeeds: (plantId) => {
    const state = get();
    const target = state.gardenSave.plants.find((p) => p.id === plantId);
    if (!target) return false;

    const now = Date.now();
    if (!canHarvestPlantSeeds(target, now)) return false;

    const species = getPlantSpecies(target.speciesId);
    const seedKey = getSeedInventoryKey(target.speciesId);
    const cutKey = getCutFlowerInventoryKey(target.speciesId);
    const pollenKey = getResourceInventoryKey('pollen');
    const isHerbal = species?.morphology === 'herbal';
    const resinKey = getResourceInventoryKey('herb-resin');

    const nextInv: Record<string, number> = {
      ...state.gardenSave.inventory,
      [seedKey]: (state.gardenSave.inventory[seedKey] ?? 0) + 2,
      [cutKey]: (state.gardenSave.inventory[cutKey] ?? 0) + 1,
      [pollenKey]: (state.gardenSave.inventory[pollenKey] ?? 0) + 1,
    };

    if (isHerbal) {
      nextInv[resinKey] = (nextInv[resinKey] ?? 0) + 1;
    }

    const discovered = new Set(state.gardenSave.discoveredSpeciesIds);
    let nextBredSeeds = [...(state.gardenSave.bredSeeds ?? [])];
    let crossBonusCount = 0;
    let feedback = species
      ? isHerbal
        ? `+2 ${species.name}-Samen, +1 Ernte-Blüte, +1 Kräuterharz`
        : `+2 ${species.name}-Samen, +1 Schnittblume & +1 Blütenstaub`
      : '+2 Samen, +1 Schnittblume & +1 Blütenstaub';

    // Gentle automatic neighbor pollination if another bloom stands nearby
    const neighbor = findNearestBloomingNeighbor(
      target,
      state.gardenSave.plants,
      2.8,
    );
    if (neighbor && neighbor.speciesId !== target.speciesId) {
      const crossOutcome = crossbreedPlants(target, neighbor);
      if (crossOutcome) {
        crossBonusCount = 1;
        if (crossOutcome.isNewHybridSpecies) {
          const crossKey = getSeedInventoryKey(crossOutcome.speciesId);
          nextInv[crossKey] = (nextInv[crossKey] ?? 0) + 1;
          const isNew = !discovered.has(crossOutcome.speciesId);
          discovered.add(crossOutcome.speciesId);
          feedback = isNew
            ? `Ernte & Bestäubung: +1 neue Art „${crossOutcome.label}“!`
            : `Ernte & Bestäubung: +1× ${crossOutcome.label}`;
        } else {
          const existingIdx = nextBredSeeds.findIndex(
            (b) =>
              b.speciesId === crossOutcome.speciesId &&
              b.label === crossOutcome.label &&
              b.traits.petalColor === crossOutcome.traits.petalColor,
          );
          if (existingIdx >= 0) {
            nextBredSeeds[existingIdx] = {
              ...nextBredSeeds[existingIdx],
              count: nextBredSeeds[existingIdx].count + 1,
            };
          } else {
            nextBredSeeds = [
              {
                id: `bred-${now}-${Math.random().toString(36).slice(2, 6)}`,
                speciesId: crossOutcome.speciesId,
                label: crossOutcome.label,
                traits: crossOutcome.traits,
                count: 1,
                createdAt: now,
              },
              ...nextBredSeeds,
            ];
          }
          feedback = `Ernte & Nachbar-Bestäubung: +1× ${crossOutcome.label}`;
        }
      }
    }

    set((prev) => ({
      actionFeedback: feedback,
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: now,
        plants: prev.gardenSave.plants.map((p) =>
          p.id === plantId ? { ...p, lastHarvestedAt: now } : p,
        ),
        inventory: nextInv,
        bredSeeds: nextBredSeeds,
        discoveredSpeciesIds: Array.from(discovered),
        stats: {
          ...prev.gardenSave.stats,
          harvestedCount: prev.gardenSave.stats.harvestedCount + 1,
          crossbredCount:
            (prev.gardenSave.stats.crossbredCount ?? 0) + crossBonusCount,
        },
      },
      saveRevision: prev.saveRevision + 1,
    }));

    return true;
  },
  craftSeedPacket: (speciesId) => {
    const recipe = SEED_EXCHANGE_RECIPES.find((r) => r.speciesId === speciesId);
    const species = getPlantSpecies(speciesId);
    if (!recipe || !species) return false;

    const state = get();
    const inv = state.gardenSave.inventory;

    for (const [resId, cost] of Object.entries(recipe.costs) as Array<
      [ResourceId, number]
    >) {
      const key = getResourceInventoryKey(resId);
      if ((inv[key] ?? 0) < cost) {
        return false;
      }
    }

    const nextInv = { ...inv };
    for (const [resId, cost] of Object.entries(recipe.costs) as Array<
      [ResourceId, number]
    >) {
      const key = getResourceInventoryKey(resId);
      nextInv[key] = Math.max(0, (nextInv[key] ?? 0) - cost);
    }

    const seedKey = getSeedInventoryKey(speciesId);
    nextInv[seedKey] = (nextInv[seedKey] ?? 0) + recipe.seedAmount;

    set((prev) => ({
      selectedSeedSpeciesId: speciesId,
      actionFeedback: `${recipe.seedAmount}× ${species.name}-Samen erhalten`,
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: Date.now(),
        inventory: nextInv,
        discoveredSpeciesIds: prev.gardenSave.discoveredSpeciesIds.includes(speciesId)
          ? prev.gardenSave.discoveredSpeciesIds
          : [...prev.gardenSave.discoveredSpeciesIds, speciesId],
      },
      saveRevision: prev.saveRevision + 1,
    }));

    return true;
  },
  claimTaskReward: (taskId) => {
    const task = GARDEN_TASKS.find((t) => t.id === taskId);
    if (!task) return false;

    const state = get();
    if (!isTaskReadyToClaim(task, state.gardenSave)) return false;

    const nextInv = { ...state.gardenSave.inventory };
    const discovered = new Set(state.gardenSave.discoveredSpeciesIds);

    if (task.rewardSeeds) {
      for (const reward of task.rewardSeeds) {
        const key = getSeedInventoryKey(reward.speciesId);
        nextInv[key] = (nextInv[key] ?? 0) + reward.amount;
        discovered.add(reward.speciesId);
      }
    }

    if (task.rewardResources) {
      for (const [resId, amount] of Object.entries(task.rewardResources) as Array<
        [ResourceId, number]
      >) {
        const key = getResourceInventoryKey(resId);
        nextInv[key] = (nextInv[key] ?? 0) + amount;
      }
    }

    set((prev) => ({
      actionFeedback: `Entdeckung abgeschlossen: ${task.title}`,
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: Date.now(),
        inventory: nextInv,
        discoveredSpeciesIds: Array.from(discovered),
        completedTaskIds: prev.gardenSave.completedTaskIds.includes(taskId)
          ? prev.gardenSave.completedTaskIds
          : [...prev.gardenSave.completedTaskIds, taskId],
        claimedTaskIds: [...prev.gardenSave.claimedTaskIds, taskId],
      },
      saveRevision: prev.saveRevision + 1,
    }));

    return true;
  },
  placeDecoration: (itemId, position) => {
    const def = getDecorationDefinition(itemId);
    if (!def) return null;

    const state = get();
    const key = getDecorationInventoryKey(itemId);
    const count = state.gardenSave.inventory[key] ?? 0;
    if (count <= 0) return null;

    const now = Date.now();
    const id = `deco-${now}-${Math.random().toString(36).slice(2, 7)}`;
    const record: DecorationRecord = {
      id,
      itemId,
      areaId: state.currentArea,
      position,
      rotationY: 0,
      scale: 1,
    };

    set((prev) => ({
      selectedDecorationId: id,
      movingDecorationId: null,
      actionFeedback: `${def.name} platziert`,
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: now,
        decorations: [...prev.gardenSave.decorations, record],
        inventory: {
          ...prev.gardenSave.inventory,
          [key]: Math.max(0, count - 1),
        },
      },
      saveRevision: prev.saveRevision + 1,
    }));

    return record;
  },
  moveDecoration: (decorationId, position) => {
    const state = get();
    const target = state.gardenSave.decorations.find((d) => d.id === decorationId);
    if (!target) return false;
    const def = getDecorationDefinition(target.itemId);

    set((prev) => ({
      movingDecorationId: null,
      actionFeedback: def ? `${def.name} verschoben` : 'Dekoration verschoben',
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: Date.now(),
        decorations: prev.gardenSave.decorations.map((d) =>
          d.id === decorationId ? { ...d, position } : d,
        ),
      },
      saveRevision: prev.saveRevision + 1,
    }));

    return true;
  },
  rotateDecoration: (decorationId, deltaRad) => {
    set((prev) => ({
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: Date.now(),
        decorations: prev.gardenSave.decorations.map((d) =>
          d.id === decorationId ? { ...d, rotationY: d.rotationY + deltaRad } : d,
        ),
      },
      saveRevision: prev.saveRevision + 1,
    }));
  },
  storeDecorationToInventory: (decorationId) => {
    const state = get();
    const target = state.gardenSave.decorations.find((d) => d.id === decorationId);
    if (!target) return false;

    const def = getDecorationDefinition(target.itemId);
    const key = getDecorationInventoryKey(target.itemId);
    const prevCount = state.gardenSave.inventory[key] ?? 0;

    set((prev) => ({
      selectedDecorationId: null,
      movingDecorationId: null,
      actionFeedback: def ? `${def.name} eingepackt` : 'Dekoration eingepackt',
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: Date.now(),
        decorations: prev.gardenSave.decorations.filter((d) => d.id !== decorationId),
        inventory: {
          ...prev.gardenSave.inventory,
          [key]: prevCount + 1,
        },
      },
      saveRevision: prev.saveRevision + 1,
    }));

    return true;
  },
  craftDecoration: (itemId) => {
    const def = getDecorationDefinition(itemId);
    if (!def) return false;

    const state = get();
    const inv = state.gardenSave.inventory;

    for (const [resId, cost] of Object.entries(def.craftCosts) as Array<
      [ResourceId, number]
    >) {
      const key = getResourceInventoryKey(resId);
      if ((inv[key] ?? 0) < cost) {
        return false;
      }
    }

    const nextInv = { ...inv };
    for (const [resId, cost] of Object.entries(def.craftCosts) as Array<
      [ResourceId, number]
    >) {
      const key = getResourceInventoryKey(resId);
      nextInv[key] = Math.max(0, (nextInv[key] ?? 0) - cost);
    }

    const decoKey = getDecorationInventoryKey(itemId);
    nextInv[decoKey] = (nextInv[decoKey] ?? 0) + 1;

    set((prev) => ({
      selectedDecorationItemId: itemId,
      actionFeedback: `1× ${def.name} hergestellt`,
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: Date.now(),
        inventory: nextInv,
      },
      saveRevision: prev.saveRevision + 1,
    }));

    return true;
  },
  craftWorkbenchRecipe: (recipeId) => {
    const recipe = WORKBENCH_RECIPE_MAP[recipeId];
    if (!recipe) return false;

    const state = get();
    const inv = state.gardenSave.inventory;
    if (!canAffordWorkbenchRecipe(recipe, inv)) {
      return false;
    }

    const nextInv = { ...inv };
    for (const fc of recipe.flowerCosts) {
      const key = getCutFlowerInventoryKey(fc.speciesId);
      nextInv[key] = Math.max(0, (nextInv[key] ?? 0) - fc.amount);
    }
    if (recipe.craftCosts) {
      for (const cc of recipe.craftCosts) {
        const key = getCraftedItemInventoryKey(cc.craftId);
        nextInv[key] = Math.max(0, (nextInv[key] ?? 0) - cc.amount);
      }
    }
    for (const [resId, cost] of Object.entries(recipe.resourceCosts) as Array<
      [ResourceId, number]
    >) {
      const key = getResourceInventoryKey(resId);
      nextInv[key] = Math.max(0, (nextInv[key] ?? 0) - cost);
    }

    nextInv[recipe.outputInventoryKey] =
      (nextInv[recipe.outputInventoryKey] ?? 0) + 1;

    set((prev) => ({
      selectedDecorationItemId:
        recipe.placeableDecorationId ?? prev.selectedDecorationItemId,
      actionFeedback: recipe.placeableDecorationId
        ? `1× ${recipe.name} gefertigt – im Gestalten-Modus platzierbar!`
        : `1× ${recipe.name} an der Werkbank gefertigt!`,
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: Date.now(),
        inventory: nextInv,
      },
      saveRevision: prev.saveRevision + 1,
    }));

    get().evaluateSurprises();
    return true;
  },
  consumeHerbalItem: (recipeId) => {
    const recipe = WORKBENCH_RECIPE_MAP[recipeId];
    if (!recipe || !recipe.consumable) return false;

    const state = get();
    const inv = state.gardenSave.inventory;
    const owned = inv[recipe.outputInventoryKey] ?? 0;
    if (owned <= 0) return false;

    const now = Date.now();
    const spec = recipe.consumable;
    characterMotionState.consumeTimer = 2.5;
    characterMotionState.consumeMode = spec.mode;
    playGentleSurpriseSound(spec.mode === 'smoke' ? 'wind-bell' : 'harp-warm');

    set((prev) => ({
      journalOpen: false,
      actionFeedback: `${recipe.name} – ${spec.effectLabel} (${spec.durationSec}s)`,
      herbEffect: {
        recipeId: recipe.id,
        itemName: recipe.name,
        mode: spec.mode,
        effectLabel: spec.effectLabel,
        accentColor: recipe.accentColor,
        secondaryColor: recipe.secondaryColor,
        hueWarmth: spec.hueWarmth,
        startedAt: now,
        endsAt: now + spec.durationSec * 1000,
        durationSec: spec.durationSec,
      },
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: now,
        inventory: {
          ...prev.gardenSave.inventory,
          [recipe.outputInventoryKey]: Math.max(0, owned - 1),
        },
      },
      saveRevision: prev.saveRevision + 1,
    }));

    return true;
  },
  clearHerbEffect: () => set({ herbEffect: null }),
  toggleWorldLight: (lightId) => {
    const def = INTERACTIVE_LIGHTS.find((l) => l.id === lightId);
    if (!def) return;
    set((prev) => {
      const current = prev.toggledWorldLights[lightId] ?? (def.defaultOn ?? true);
      const next = !current;
      playWoodenLatchSound(next);
      return {
        toggledWorldLights: {
          ...prev.toggledWorldLights,
          [lightId]: next,
        },
        worldInteractionRevision: prev.worldInteractionRevision + 1,
        actionFeedback: next
          ? `${def.title} eingeschaltet`
          : `${def.title} ausgeschaltet`,
      };
    });
  },
  toggleOpenedWorldObject: (openableId) => {
    const def = INTERACTIVE_OPENABLES.find((o) => o.id === openableId);
    if (!def) return;
    set((prev) => {
      const current = Boolean(prev.openedWorldObjects[openableId]);
      const next = !current;
      playWoodenLatchSound(next);
      const inspectPatch =
        next && def.inspectTitle && def.inspectBody
          ? {
              inspectedFeature: {
                id: def.id,
                title: def.inspectTitle,
                subtitle: def.inspectSubtitle ?? def.title,
                body: def.inspectBody,
                loreTag: def.title,
              },
            }
          : {};
      return {
        openedWorldObjects: {
          ...prev.openedWorldObjects,
          [openableId]: next,
        },
        worldInteractionRevision: prev.worldInteractionRevision + 1,
        actionFeedback: next ? `${def.title} geöffnet` : `${def.title} geschlossen`,
        ...inspectPatch,
      };
    });
  },
  triggerWorldMechanism: (mechanismId) => {
    const def = INTERACTIVE_MECHANISMS.find((m) => m.id === mechanismId);
    if (!def) return;
    set((prev) => {
      const current = Boolean(prev.activatedMechanisms[mechanismId]);
      const next = def.kind === 'wind-harp' || def.kind === 'moon-fountain' || def.kind === 'water-touch' ? true : !current;
      if (def.soundKind === 'water') {
        playWaterMechanismSound();
      } else if (def.soundKind === 'harp') {
        playAeolianHarpSound();
      } else if (def.soundKind === 'crystal') {
        playCrystalResonanceSound(def.crystalIndex ?? 0);
      } else if (def.soundKind === 'latch') {
        playWoodenLatchSound(next);
      } else {
        playGentleSurpriseSound('wind-bell');
      }

      if (def.kind === 'moon-fountain' || def.kind === 'water-touch' || def.kind === 'birdbath-fountain' || def.kind === 'moon-well') {
        const y = resolvePropWorldY(def.areaId, def.x, def.z, { absoluteY: def.absoluteY });
        get().spawnWaterSplash([def.x, y + 0.12, def.z]);
      }

      return {
        activatedMechanisms: {
          ...prev.activatedMechanisms,
          [mechanismId]: next,
        },
        worldInteractionRevision: prev.worldInteractionRevision + 1,
        actionFeedback: next ? def.feedbackOn : (def.feedbackOff ?? def.feedbackOn),
      };
    });
  },
  gatherWorldSpot: (spotId) => {
    const def = INTERACTIVE_GATHER_SPOTS.find((s) => s.id === spotId);
    if (!def) return false;
    const now = Date.now();
    const last = get().gatherSpotTimestamps[spotId] ?? 0;
    const remSec = Math.ceil((last + def.cooldownSec * 1000 - now) / 1000);
    if (remSec > 0) {
      set({
        actionFeedback: `${def.title} blüht bald wieder nach (${remSec}s).`,
      });
      return false;
    }

    playHerbGatherSound();
    set((prev) => {
      const nextInv = { ...prev.gardenSave.inventory };
      if (def.rewardKey.startsWith('seed:')) {
        const speciesId = def.rewardKey.slice('seed:'.length);
        const seedKey = getSeedInventoryKey(speciesId);
        nextInv[seedKey] = (nextInv[seedKey] ?? 0) + 1;
        const dewKey = getResourceInventoryKey('dewdrop');
        nextInv[dewKey] = (nextInv[dewKey] ?? 0) + 1;
      } else if (def.rewardKey.startsWith('resource:')) {
        const resId = def.rewardKey.slice('resource:'.length) as ResourceId;
        const resKey = getResourceInventoryKey(resId);
        nextInv[resKey] = (nextInv[resKey] ?? 0) + 1;
        const pollenKey = getResourceInventoryKey('pollen');
        nextInv[pollenKey] = (nextInv[pollenKey] ?? 0) + 1;
      }
      return {
        gatherSpotTimestamps: {
          ...prev.gatherSpotTimestamps,
          [spotId]: now,
        },
        worldInteractionRevision: prev.worldInteractionRevision + 1,
        actionFeedback: `Gesammelt: ${def.rewardLabel}`,
        gardenSave: {
          ...prev.gardenSave,
          updatedAt: now,
          inventory: nextInv,
        },
        saveRevision: prev.saveRevision + 1,
      };
    });
    return true;
  },
  pickUpWorldItem: (pickupId) => {
    if (get().heldPaperBoatId) {
      set({
        actionFeedback: 'Setze zuerst das Papierboot ins Wasser, bevor du etwas anderes trägst.',
      });
      return;
    }
    const def = INTERACTIVE_PICKUPS.find((p) => p.id === pickupId);
    if (!def) return;
    playWoodenLatchSound(true);
    set((prev) => ({
      heldWorldItemId: pickupId,
      worldInteractionRevision: prev.worldInteractionRevision + 1,
      actionFeedback: `${def.title} aufgenommen – wähle eine Ablage oder drücke E zum Abstellen.`,
    }));
  },
  placeHeldWorldItemAt: (spotId) => {
    const heldId = get().heldWorldItemId;
    if (!heldId) return;
    const itemDef = INTERACTIVE_PICKUPS.find((p) => p.id === heldId);
    const spotDef = INTERACTIVE_PLACE_SPOTS.find((s) => s.id === spotId);
    if (!itemDef || !spotDef) return;
    const y = resolvePropWorldY(spotDef.areaId, spotDef.x, spotDef.z, {
      absoluteY: spotDef.absoluteY,
      yOffset: spotDef.yOffset,
      insideHouse: spotDef.insideHouse,
    });
    playWoodenLatchSound(false);
    set((prev) => ({
      heldWorldItemId: null,
      placedWorldItems: {
        ...prev.placedWorldItems,
        [heldId]: { x: spotDef.x, y, z: spotDef.z, spotId },
      },
      worldInteractionRevision: prev.worldInteractionRevision + 1,
      actionFeedback: `${itemDef.title} auf ${spotDef.title} abgestellt.`,
    }));
  },
  dropHeldWorldItemAtCharacter: () => {
    const heldId = get().heldWorldItemId;
    if (!heldId) return;
    const itemDef = INTERACTIVE_PICKUPS.find((p) => p.id === heldId);
    if (!itemDef) return;
    const x = characterMotionState.x + Math.sin(characterMotionState.yaw) * 0.55;
    const z = characterMotionState.z + Math.cos(characterMotionState.yaw) * 0.55;
    const y = characterMotionState.y;
    playWoodenLatchSound(false);
    set((prev) => ({
      heldWorldItemId: null,
      placedWorldItems: {
        ...prev.placedWorldItems,
        [heldId]: { x, y, z },
      },
      worldInteractionRevision: prev.worldInteractionRevision + 1,
      actionFeedback: `${itemDef.title} behutsam abgestellt.`,
    }));
  },
  pickUpPaperBoat: (boatId, options) => {
    const state = get();
    if (state.heldWorldItemId) {
      set({ actionFeedback: 'Stelle zuerst den getragenen Gegenstand ab.' });
      return false;
    }
    if (state.heldPaperBoatId && state.heldPaperBoatId !== boatId) {
      set({ actionFeedback: 'Setze zuerst dein aktuelles Papierboot ins Wasser.' });
      return false;
    }
    const spec = getPaperBoatSpec(boatId);
    if (!spec) return false;
    setPaperBoatHeldRuntime(boatId);
    playPaperRustleSound();
    set((prev) => ({
      heldPaperBoatId: boatId,
      activePaperBoatIds: prev.activePaperBoatIds.includes(boatId)
        ? prev.activePaperBoatIds
        : [...prev.activePaperBoatIds, boatId],
      worldInteractionRevision: prev.worldInteractionRevision + 1,
      actionFeedback: options?.silentFeedback
        ? prev.actionFeedback
        : `${spec.title} aufgenommen — klicke ins Wasser oder drücke E am Ufer zum Aussetzen.`,
    }));
    return true;
  },
  launchHeldPaperBoatAt: (x, z) => {
    const heldId = get().heldPaperBoatId;
    if (!heldId) return false;
    const spec = getPaperBoatSpec(heldId);
    if (!spec) return false;

    const placement = resolveBoatWaterPlacement(x, z, heldId);
    if (!placement) {
      set({
        actionFeedback:
          'Hier ist kein geeignetes Wasser — wähle eine freie Stelle im Bach, Becken oder Quelllauf.',
      });
      return false;
    }

    placePaperBoatInWaterRuntime(heldId, placement.x, placement.z);
    playWaterMechanismSound();
    const zoneMsg =
      placement.cur.zone === 'spring'
        ? `${spec.title} gleitet im Quelllauf Richtung Wasserfall!`
        : `${spec.title} gleitet sanft aufs Wasser!`;

    set((prev) => ({
      heldPaperBoatId: null,
      worldInteractionRevision: prev.worldInteractionRevision + 1,
      actionFeedback: zoneMsg,
    }));
    return true;
  },
  launchHeldPaperBoatNearCharacter: () => {
    const heldId = get().heldPaperBoatId;
    if (!heldId) return false;
    const spec = getPaperBoatSpec(heldId);
    if (!spec) return false;

    const spot = findNearestValidWaterLaunchPoint(
      characterMotionState.x,
      characterMotionState.z,
      characterMotionState.y,
      characterMotionState.yaw,
      heldId,
    );
    if (!spot) {
      set({
        actionFeedback:
          'Tritt näher ans Wasser, auf die Brücke oder an den Quelllauf (oder klicke direkt aufs Wasser).',
      });
      return false;
    }

    placePaperBoatInWaterRuntime(heldId, spot.x, spot.z);
    playWaterMechanismSound();
    const zoneMsg =
      spot.cur.zone === 'spring'
        ? `${spec.title} gleitet im Quelllauf Richtung Wasserfall!`
        : `${spec.title} gleitet sanft aufs Wasser!`;

    set((prev) => ({
      heldPaperBoatId: null,
      worldInteractionRevision: prev.worldInteractionRevision + 1,
      actionFeedback: zoneMsg,
    }));
    return true;
  },
  foldExtraPaperBoat: () => {
    const state = get();
    if (state.currentArea !== 'whispering-brook') return false;
    if (state.heldWorldItemId) {
      set({ actionFeedback: 'Stelle zuerst den getragenen Gegenstand ab.' });
      return false;
    }
    if (state.heldPaperBoatId) {
      set({ actionFeedback: 'Setze zuerst das Papierboot in deiner Hand ins Wasser.' });
      return false;
    }
    const nextSpec = PAPER_BOAT_SPECS.find(
      (b) => !state.activePaperBoatIds.includes(b.id),
    );
    if (!nextSpec) {
      set({ actionFeedback: 'Alle drei Papierboote sind bereits gefaltet.' });
      return false;
    }
    setPaperBoatHeldRuntime(nextSpec.id);
    playPaperRustleSound();
    set((prev) => ({
      heldPaperBoatId: nextSpec.id,
      activePaperBoatIds: [...prev.activePaperBoatIds, nextSpec.id],
      worldInteractionRevision: prev.worldInteractionRevision + 1,
      actionFeedback: `${nextSpec.title} gefaltet — wähle eine Wasserstelle im Bach oder an der Quelle!`,
    }));
    return true;
  },
  inspectWorldFeature: (inspectId) => {
    const def = INTERACTIVE_INSPECTABLES.find((i) => i.id === inspectId);
    if (!def) return;
    if (def.opensTelescopeModal) {
      playCrystalResonanceSound(3);
      set({
        telescopeModalOpen: true,
        inspectedFeature: null,
        journalOpen: false,
        actionFeedback: 'Du blickst durch das Messing-Teleskop in die Tiefen des Nachthimmels.',
      });
      return;
    }
    playPaperRustleSound();
    set((prev) => {
      const alreadyFound = prev.discoveredSecretFeatures.includes(def.id);
      const nextFound =
        def.isSecret && !alreadyFound
          ? [...prev.discoveredSecretFeatures, def.id]
          : prev.discoveredSecretFeatures;
      return {
        inspectedFeature: {
          id: def.id,
          title: def.title,
          subtitle: def.subtitle,
          body: def.body,
          loreTag: def.loreTag,
        },
        discoveredSecretFeatures: nextFound,
        worldInteractionRevision: prev.worldInteractionRevision + 1,
        actionFeedback:
          def.isSecret && !alreadyFound
            ? `Verborgener Ort entdeckt: ${def.title}!`
            : def.title,
      };
    });
  },
  closeInspectedFeature: () => set({ inspectedFeature: null }),
  openTelescopeModal: () =>
    set({
      telescopeModalOpen: true,
      inspectedFeature: null,
      journalOpen: false,
    }),
  closeTelescopeModal: () => set({ telescopeModalOpen: false }),
  switchArea: (areaId, fromPortalAreaId) => {
    const state = get();
    const areaDef = GARDEN_AREAS_MAP[areaId];
    if (!areaDef) return false;
    if (!state.gardenSave.unlockedAreas.includes(areaId)) {
      set({ actionFeedback: `${areaDef.name} ist noch verschlossen.` });
      return false;
    }
    if (state.currentArea === areaId) return true;
    if (state.heldPaperBoatId) {
      releaseHeldPaperBoatToSafeWater(state.heldPaperBoatId);
    }

    resetCharacterToAreaSpawn(areaId, fromPortalAreaId);

    const now = Date.now();
    set((prev) => {
      const prevVisited = prev.gardenSave.visitedAreaIds ?? ['first-meadow'];
      const nextVisited = prevVisited.includes(areaId)
        ? prevVisited
        : [...prevVisited, areaId];
      return {
        currentArea: areaId,
        selectedPlantId: null,
        selectedDecorationId: null,
        movingDecorationId: null,
        breedingSourcePlantId: null,
        activeMemoryId: null,
        activeCustomMomentId: null,
        activeSurpriseId: null,
        gardenHouseDoorOpen: false,
        playerInsideGardenHouse: false,
        gardenHouseFloor: 'ground',
        houseCustomizerOpen: false,
        characterPose: 'stand',
        activePoseTargetLabel: null,
        activeGardenActivity: 'none',
        inspectedFeature: null,
        telescopeModalOpen: false,
        heldWorldItemId: null,
        heldPaperBoatId: null,
        actionFeedback: `${areaDef.name} betreten`,
        recenterCameraNonce:
          prev.cameraMode === 'character'
            ? prev.recenterCameraNonce + 1
            : prev.recenterCameraNonce,
        teleportSnapNonce: prev.teleportSnapNonce + 1,
        gardenSave: {
          ...prev.gardenSave,
          lastSavedArea: areaId,
          visitedAreaIds: nextVisited,
          updatedAt: now,
        },
        saveRevision: prev.saveRevision + 1,
      };
    });
    if (get().cameraMode === 'free') {
      get().focusCameraPreset('overview');
    }
    get().evaluateSurprises();
    return true;
  },
  openTeleportMap: (areaId) => {
    set((prev) => ({
      teleportMapOpen: true,
      teleportSelectedArea: areaId ?? prev.currentArea,
      journalOpen: false,
      houseCustomizerOpen: false,
    }));
  },
  closeTeleportMap: () => set({ teleportMapOpen: false }),
  setTeleportSelectedArea: (areaId) => set({ teleportSelectedArea: areaId }),
  teleportToWaypoint: (waypointId) => {
    const state = get();
    const waypoint = getWaypointById(waypointId);
    if (!waypoint) return false;
    const areaDef = GARDEN_AREAS_MAP[waypoint.areaId];
    if (!areaDef) return false;
    if (!state.gardenSave.unlockedAreas.includes(waypoint.areaId)) {
      set({
        actionFeedback: `${areaDef.name} ist noch nicht entdeckt.`,
      });
      return false;
    }

    if (teleportOutTimer !== null) {
      window.clearTimeout(teleportOutTimer);
      teleportOutTimer = null;
    }
    if (teleportInTimer !== null) {
      window.clearTimeout(teleportInTimer);
      teleportInTimer = null;
    }

    playGentleSurpriseSound('wind-bell');
    set({
      teleportMapOpen: false,
      teleportTransition: {
        phase: 'fading-out',
        targetLabel: `${areaDef.shortName} · ${waypoint.name}`,
      },
    });

    teleportOutTimer = window.setTimeout(() => {
      teleportOutTimer = null;
      const latest = get();
      if (latest.heldPaperBoatId) {
        releaseHeldPaperBoatToSafeWater(latest.heldPaperBoatId);
      }
      const pose = resolveSafeTeleportPose(
        waypoint,
        latest.gardenSave.decorations,
      );
      teleportCharacterToPose(
        waypoint.areaId,
        pose.x,
        pose.y,
        pose.z,
        pose.yaw,
      );

      const now = Date.now();
      set((prev) => {
        const prevVisited = prev.gardenSave.visitedAreaIds ?? ['first-meadow'];
        const nextVisited = prevVisited.includes(waypoint.areaId)
          ? prevVisited
          : [...prevVisited, waypoint.areaId];
        return {
          currentArea: waypoint.areaId,
          selectedPlantId: null,
          selectedDecorationId: null,
          movingDecorationId: null,
          breedingSourcePlantId: null,
          activeMemoryId: null,
          activeCustomMomentId: null,
          activeSurpriseId: null,
          gardenHouseDoorOpen: false,
          playerInsideGardenHouse: false,
          gardenHouseFloor: 'ground',
          houseCustomizerOpen: false,
          characterPose: 'stand',
          activePoseTargetLabel: null,
          activeGardenActivity: 'none',
          inspectedFeature: null,
          telescopeModalOpen: false,
          heldWorldItemId: null,
          heldPaperBoatId: null,
          actionFeedback: `Angekommen: ${waypoint.name}`,
          teleportSnapNonce: prev.teleportSnapNonce + 1,
          teleportTransition: {
            phase: 'fading-in',
            targetLabel: `${areaDef.shortName} · ${waypoint.name}`,
          },
          gardenSave: {
            ...prev.gardenSave,
            lastSavedArea: waypoint.areaId,
            visitedAreaIds: nextVisited,
            updatedAt: now,
          },
          saveRevision: prev.saveRevision + 1,
        };
      });

      if (get().cameraMode === 'free') {
        get().focusCameraPreset('overview');
      }
      get().evaluateSurprises();

      teleportInTimer = window.setTimeout(() => {
        teleportInTimer = null;
        set({ teleportTransition: null });
      }, 340);
    }, 230);

    return true;
  },
  unlockArea: (areaId, fromPortalAreaId) => {
    const state = get();
    const areaDef = GARDEN_AREAS_MAP[areaId];
    if (!areaDef) return false;
    if (state.gardenSave.unlockedAreas.includes(areaId)) {
      return state.switchArea(areaId, fromPortalAreaId);
    }

    const evaluation = evaluateAreaUnlock(areaDef, state.gardenSave);
    if (!evaluation.canUnlock) {
      set({
        actionFeedback:
          evaluation.missingSummary ??
          'Voraussetzungen zum Freischalten noch nicht erfüllt.',
      });
      return false;
    }

    const nextInv = { ...state.gardenSave.inventory };
    for (const item of evaluation.costEntries) {
      const key = getResourceInventoryKey(item.resId);
      nextInv[key] = Math.max(0, (nextInv[key] ?? 0) - item.cost);
    }

    if (state.heldPaperBoatId) {
      releaseHeldPaperBoatToSafeWater(state.heldPaperBoatId);
    }
    resetCharacterToAreaSpawn(areaId, fromPortalAreaId);

    const now = Date.now();
    set((prev) => {
      const prevVisited = prev.gardenSave.visitedAreaIds ?? ['first-meadow'];
      const nextVisited = prevVisited.includes(areaId)
        ? prevVisited
        : [...prevVisited, areaId];
      return {
        currentArea: areaId,
        selectedPlantId: null,
        selectedDecorationId: null,
        movingDecorationId: null,
        breedingSourcePlantId: null,
        activeMemoryId: null,
        activeCustomMomentId: null,
        activeSurpriseId: null,
        gardenHouseDoorOpen: false,
        playerInsideGardenHouse: false,
        gardenHouseFloor: 'ground',
        houseCustomizerOpen: false,
        characterPose: 'stand',
        activePoseTargetLabel: null,
        activeGardenActivity: 'none',
        inspectedFeature: null,
        telescopeModalOpen: false,
        heldWorldItemId: null,
        heldPaperBoatId: null,
        actionFeedback: `${areaDef.name} freigeschaltet!`,
        recenterCameraNonce:
          prev.cameraMode === 'character'
            ? prev.recenterCameraNonce + 1
            : prev.recenterCameraNonce,
        teleportSnapNonce: prev.teleportSnapNonce + 1,
        gardenSave: {
          ...prev.gardenSave,
          lastSavedArea: areaId,
          unlockedAreas: [...prev.gardenSave.unlockedAreas, areaId],
          visitedAreaIds: nextVisited,
          inventory: nextInv,
          updatedAt: now,
        },
        saveRevision: prev.saveRevision + 1,
      };
    });
    if (get().cameraMode === 'free') {
      get().focusCameraPreset('overview');
    }
    get().evaluateSurprises();
    return true;
  },
  openMemory: (memoryId) => {
    const memory = getGardenMemory(memoryId);
    if (!memory) return;

    const state = get();
    const unlocked = memory.isUnlocked(state.gardenSave);
    if (!unlocked) {
      set({
        actionFeedback: memory.unlockHint
          ? `Noch verborgen: ${memory.unlockHint}`
          : 'Diese Erinnerung erwacht bald.',
      });
      return;
    }

    const alreadyUnlocked = state.gardenSave.unlockedMemoryIds.includes(memoryId);
    const targetArea = memory.areaId ?? 'first-meadow';
    if (state.currentArea !== targetArea) {
      if (state.gardenSave.unlockedAreas.includes(targetArea)) {
        state.switchArea(targetArea);
      } else {
        set({
          actionFeedback: `Dieses Kapitel wartet in einem noch verschlossenen Bereich (${memory.locationLabel}).`,
        });
        return;
      }
    }

    const latestState = get();
    latestState.focusCameraOnPoint(memory.position, memory.cameraOffset);

    set((prev) => ({
      activeMemoryId: memoryId,
      activeCustomMomentId: null,
      activeSurpriseId: null,
      selectedPlantId: null,
      selectedDecorationId: null,
      journalOpen: false,
      gardenSave: alreadyUnlocked
        ? prev.gardenSave
        : {
            ...prev.gardenSave,
            updatedAt: Date.now(),
            unlockedMemoryIds: [...prev.gardenSave.unlockedMemoryIds, memoryId],
          },
      saveRevision: alreadyUnlocked ? prev.saveRevision : prev.saveRevision + 1,
    }));
    get().evaluateSurprises();
  },
  closeMemory: () => set({ activeMemoryId: null }),
  openCustomMoment: (momentId, focusCamera = false) => {
    const state = get();
    const moment = state.personalContent.customMoments.find(
      (m) => m.id === momentId && m.enabled,
    );
    if (!moment) return;

    const targetArea = moment.areaId ?? 'first-meadow';
    if (focusCamera && state.currentArea !== targetArea) {
      if (state.gardenSave.unlockedAreas.includes(targetArea)) {
        state.switchArea(targetArea);
      } else {
        set({
          actionFeedback: 'Dieser Moment wartet in einem noch verschlossenen Gartenbereich.',
        });
        return;
      }
    }

    const latestState = get();
    const unlocked = isCustomMomentUnlocked(
      moment,
      latestState.gardenSave,
      latestState.timeOfDay,
      latestState.weatherMode,
      latestState.currentArea,
    );

    if (!unlocked) {
      set({
        actionFeedback: moment.secret
          ? 'Hier schlummert noch ein stiller Moment für später.'
          : 'Dieser Moment öffnet sich erst, wenn seine Zeit gekommen ist.',
      });
      return;
    }

    const now = Date.now();
    const cooldownRemaining = getMomentCooldownRemainingSec(
      moment,
      latestState.gardenSave,
      now,
    );
    if (cooldownRemaining > 0 && !focusCamera) {
      set({
        actionFeedback: `„${moment.title}“ ruht noch (${formatCooldownDuration(cooldownRemaining)}).`,
      });
      return;
    }

    if (focusCamera) {
      const worldPos = getMomentWorldPosition(
        moment,
        latestState.gardenSave.plants,
        latestState.personalContent.customMoments,
      );
      latestState.focusCameraOnPoint(worldPos, [2.6, 1.9, 3.0]);
    }

    const alreadyFound = latestState.gardenSave.unlockedMemoryIds.includes(moment.id);
    const shouldRecordCooldown =
      Boolean(moment.repeatable && moment.cooldownSec && moment.cooldownSec > 0) &&
      cooldownRemaining === 0;
    const shouldSave = !alreadyFound || shouldRecordCooldown;

    set((prev) => ({
      activeCustomMomentId: moment.id,
      activeMemoryId: null,
      activeSurpriseId: null,
      selectedPlantId: null,
      selectedDecorationId: null,
      journalOpen: false,
      gardenSave: shouldSave
        ? {
            ...prev.gardenSave,
            updatedAt: now,
            unlockedMemoryIds: alreadyFound
              ? prev.gardenSave.unlockedMemoryIds
              : [...prev.gardenSave.unlockedMemoryIds, moment.id],
            momentTriggerTimestamps: shouldRecordCooldown
              ? {
                  ...(prev.gardenSave.momentTriggerTimestamps ?? {}),
                  [moment.id]: now,
                }
              : prev.gardenSave.momentTriggerTimestamps,
          }
        : prev.gardenSave,
      saveRevision: shouldSave ? prev.saveRevision + 1 : prev.saveRevision,
    }));
    get().evaluateSurprises();
  },
  closeCustomMoment: () => set({ activeCustomMomentId: null }),
  evaluateSurprises: () => {
    const state = get();
    if (!state.storageReady || !state.personalContentReady) return;
    if (state.discoveredWhisperSurpriseId) return;

    const now = Date.now();
    const triggeredSet = new Set(state.gardenSave.triggeredSurpriseIds ?? []);
    const dismissedSet = new Set(state.dismissedWhisperIds);
    const ctx = {
      currentArea: state.currentArea,
      gardenSave: state.gardenSave,
      timeOfDay: state.timeOfDay,
      weatherMode: state.weatherMode,
      now,
    };

    const readyList = state.personalContent.surprises.filter((s) => {
      if (!s.enabled || !s.hiddenUntilTriggered || dismissedSet.has(s.id)) {
        return false;
      }
      const alreadyTriggered = triggeredSet.has(s.id);
      if (alreadyTriggered) {
        if (!s.repeatable) return false;
        if (getSurpriseCooldownRemainingSec(s, state.gardenSave, now) > 0) {
          return false;
        }
      }
      return isSurpriseConditionMet(s, ctx);
    });

    if (readyList.length > 0) {
      const localMatch = readyList.find(
        (s) => (s.areaId ?? 'first-meadow') === state.currentArea,
      );
      set({ discoveredWhisperSurpriseId: (localMatch ?? readyList[0]).id });
    }
  },
  openSurprise: (surpriseId, focusCamera = false) => {
    const state = get();
    const surprise = state.personalContent.surprises.find(
      (s) => s.id === surpriseId && s.enabled,
    );
    if (!surprise) return;

    const now = Date.now();
    const ctx = {
      currentArea: state.currentArea,
      gardenSave: state.gardenSave,
      timeOfDay: state.timeOfDay,
      weatherMode: state.weatherMode,
      now,
    };

    if (!isSurpriseConditionMet(surprise, ctx)) {
      set({
        actionFeedback:
          'Diese kleine Überraschung wartet noch auf den passenden Augenblick.',
      });
      return;
    }

    const prevTriggered = state.gardenSave.triggeredSurpriseIds ?? [];
    const alreadyTriggered = prevTriggered.includes(surprise.id);
    const cooldownRemaining =
      alreadyTriggered && surprise.repeatable
        ? getSurpriseCooldownRemainingSec(surprise, state.gardenSave, now)
        : 0;

    if (cooldownRemaining > 0 && !focusCamera) {
      set({
        actionFeedback: `„${surprise.title}“ ruht noch (${formatCooldownDuration(cooldownRemaining)}).`,
      });
      return;
    }

    if (focusCamera) {
      const targetPos = getSurpriseWorldPosition(
        surprise,
        state.personalContent.surprises,
        state.personalContent.customMoments,
      );
      state.focusCameraOnPoint(targetPos, [2.6, 1.9, 3.0]);
    }

    playGentleSurpriseSound(surprise.soundId as GentleSoundId);

    const nextInv = { ...state.gardenSave.inventory };
    const nextDiscovered = new Set(state.gardenSave.discoveredSpeciesIds);
    const rewardLabels: string[] = [];

    if (surprise.rewardSpeciesId && !alreadyTriggered) {
      const species = getPlantSpecies(surprise.rewardSpeciesId);
      if (species) {
        const seedKey = getSeedInventoryKey(species.id);
        nextInv[seedKey] = (nextInv[seedKey] ?? 0) + 1;
        nextDiscovered.add(species.id);
        rewardLabels.push(`+1 ${species.name}-Samen`);
      }
    }

    if (surprise.rewardDecorationId && !alreadyTriggered) {
      const decoDef = getDecorationDefinition(surprise.rewardDecorationId);
      if (decoDef) {
        const decoKey = getDecorationInventoryKey(decoDef.id);
        nextInv[decoKey] = (nextInv[decoKey] ?? 0) + 1;
        rewardLabels.push(`+1 ${decoDef.name}`);
      }
    }

    const shouldUpdateCooldown =
      Boolean(surprise.repeatable) && cooldownRemaining === 0;
    const shouldSave = !alreadyTriggered || shouldUpdateCooldown;

    set((prev) => ({
      activeSurpriseId: surprise.id,
      discoveredWhisperSurpriseId:
        prev.discoveredWhisperSurpriseId === surprise.id
          ? null
          : prev.discoveredWhisperSurpriseId,
      dismissedWhisperIds: prev.dismissedWhisperIds.filter(
        (id) => id !== surprise.id,
      ),
      activeMemoryId: null,
      activeCustomMomentId: null,
      selectedPlantId: null,
      selectedDecorationId: null,
      journalOpen: false,
      actionFeedback:
        rewardLabels.length > 0
          ? `Überraschung gefunden · ${rewardLabels.join(', ')}`
          : prev.actionFeedback,
      gardenSave: shouldSave
        ? {
            ...prev.gardenSave,
            updatedAt: now,
            triggeredSurpriseIds: alreadyTriggered
              ? prevTriggered
              : [...prevTriggered, surprise.id],
            surpriseTriggerTimestamps: shouldUpdateCooldown || !alreadyTriggered
              ? {
                  ...(prev.gardenSave.surpriseTriggerTimestamps ?? {}),
                  [surprise.id]: now,
                }
              : prev.gardenSave.surpriseTriggerTimestamps,
            inventory: nextInv,
            discoveredSpeciesIds: Array.from(nextDiscovered),
          }
        : prev.gardenSave,
      saveRevision: shouldSave ? prev.saveRevision + 1 : prev.saveRevision,
    }));
    get().evaluateSurprises();
  },
  closeSurprise: () => set({ activeSurpriseId: null }),
  dismissSurpriseWhisper: (surpriseId) => {
    set((prev) => ({
      discoveredWhisperSurpriseId:
        prev.discoveredWhisperSurpriseId === surpriseId
          ? null
          : prev.discoveredWhisperSurpriseId,
      dismissedWhisperIds: prev.dismissedWhisperIds.includes(surpriseId)
        ? prev.dismissedWhisperIds
        : [...prev.dismissedWhisperIds, surpriseId],
    }));
    get().evaluateSurprises();
  },
  addPersonalNote: (title, text) => {
    const trimmedText = text.trim();
    if (!trimmedText) return false;

    const now = Date.now();
    const note: PersonalMemoryNote = {
      id: `note-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title: title.trim() || 'Kleiner Gartenmoment',
      text: trimmedText,
      createdAt: now,
    };

    set((prev) => ({
      actionFeedback: 'Notiz im Gartenbuch gespeichert',
      personalContent: {
        ...prev.personalContent,
        updatedAt: now,
        personalNotes: [note, ...prev.personalContent.personalNotes],
      },
      personalContentRevision: prev.personalContentRevision + 1,
    }));
    return true;
  },
  deletePersonalNote: (noteId) => {
    set((prev) => ({
      personalContent: {
        ...prev.personalContent,
        updatedAt: Date.now(),
        personalNotes: prev.personalContent.personalNotes.filter(
          (n) => n.id !== noteId,
        ),
      },
      personalContentRevision: prev.personalContentRevision + 1,
    }));
  },
  upsertCustomMoment: (input) => {
    const now = Date.now();
    const state = get();
    const existing = input.id
      ? state.personalContent.customMoments.find((m) => m.id === input.id)
      : undefined;

    const autoTitle = `Moment vom ${new Date(now).toLocaleDateString('de-DE')}`;
    const resolvedTitle =
      input.title !== undefined && input.title.trim()
        ? input.title.trim()
        : existing?.title || autoTitle;

    const record: CustomMomentRecord = {
      id:
        existing?.id ??
        input.id ??
        `moment-${now}-${Math.random().toString(36).slice(2, 6)}`,
      title: resolvedTitle,
      quote: input.quote?.trim() ? input.quote.trim() : undefined,
      story: input.story?.trim() ? input.story.trim() : undefined,
      photoDataUrl: input.photoDataUrl || undefined,
      dateLabel: input.dateLabel?.trim() ? input.dateLabel.trim() : undefined,
      locationLabel: input.locationLabel?.trim()
        ? input.locationLabel.trim()
        : undefined,
      linkedSpeciesId: input.linkedSpeciesId || undefined,
      linkedDecorationId: input.linkedDecorationId || undefined,
      areaId: input.areaId ?? existing?.areaId ?? 'first-meadow',
      gardenPosition: input.gardenPosition ?? existing?.gardenPosition,
      presentation: input.presentation ?? existing?.presentation ?? 'letter',
      unlockCondition: input.unlockCondition ??
        existing?.unlockCondition ?? { type: 'always' },
      secret: input.secret ?? existing?.secret ?? false,
      repeatable: input.repeatable ?? existing?.repeatable ?? false,
      cooldownSec:
        input.cooldownSec !== undefined
          ? input.cooldownSec && input.cooldownSec > 0
            ? Math.round(input.cooldownSec)
            : undefined
          : existing?.cooldownSec,
      enabled: input.enabled ?? existing?.enabled ?? true,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    set((prev) => {
      const nextMoments = existing
        ? prev.personalContent.customMoments.map((m) =>
            m.id === record.id ? record : m,
          )
        : [record, ...prev.personalContent.customMoments];

      return {
        actionFeedback: existing
          ? `Moment „${record.title}“ aktualisiert`
          : `Moment „${record.title}“ gespeichert`,
        personalContent: {
          ...prev.personalContent,
          updatedAt: now,
          customMoments: nextMoments,
        },
        personalContentRevision: prev.personalContentRevision + 1,
      };
    });

    return record;
  },
  deleteCustomMoment: (momentId) => {
    set((prev) => ({
      actionFeedback: 'Moment gelöscht',
      personalContent: {
        ...prev.personalContent,
        updatedAt: Date.now(),
        customMoments: prev.personalContent.customMoments.filter(
          (m) => m.id !== momentId,
        ),
      },
      personalContentRevision: prev.personalContentRevision + 1,
    }));
  },
  toggleCustomMomentEnabled: (momentId) => {
    set((prev) => ({
      personalContent: {
        ...prev.personalContent,
        updatedAt: Date.now(),
        customMoments: prev.personalContent.customMoments.map((m) =>
          m.id === momentId ? { ...m, enabled: !m.enabled, updatedAt: Date.now() } : m,
        ),
      },
      personalContentRevision: prev.personalContentRevision + 1,
    }));
  },
  toggleCustomMomentSecret: (momentId) => {
    set((prev) => ({
      personalContent: {
        ...prev.personalContent,
        updatedAt: Date.now(),
        customMoments: prev.personalContent.customMoments.map((m) =>
          m.id === momentId ? { ...m, secret: !m.secret, updatedAt: Date.now() } : m,
        ),
      },
      personalContentRevision: prev.personalContentRevision + 1,
    }));
  },
  upsertSurprise: (input) => {
    const now = Date.now();
    const state = get();
    const existing = input.id
      ? state.personalContent.surprises.find((s) => s.id === input.id)
      : undefined;

    const autoTitle = `Überraschung vom ${new Date(now).toLocaleDateString('de-DE')}`;
    const resolvedTitle =
      input.title !== undefined && input.title.trim()
        ? input.title.trim()
        : existing?.title || autoTitle;

    const record: SurpriseRecord = {
      id:
        existing?.id ??
        input.id ??
        `surprise-${now}-${Math.random().toString(36).slice(2, 6)}`,
      category: input.category ?? existing?.category ?? 'message',
      title: resolvedTitle,
      content: input.content?.trim() ? input.content.trim() : existing?.content ?? '',
      imageDataUrl:
        input.imageDataUrl !== undefined
          ? input.imageDataUrl
          : existing?.imageDataUrl,
      soundId: input.soundId ?? existing?.soundId ?? 'chime-soft',
      triggerType: input.triggerType ?? existing?.triggerType ?? 'visit-area',
      targetAreaId:
        input.targetAreaId !== undefined
          ? input.targetAreaId
          : existing?.targetAreaId,
      targetSpeciesId:
        input.targetSpeciesId !== undefined
          ? input.targetSpeciesId
          : existing?.targetSpeciesId,
      targetMomentId:
        input.targetMomentId !== undefined
          ? input.targetMomentId
          : existing?.targetMomentId,
      targetTimeOfDay:
        input.targetTimeOfDay !== undefined
          ? input.targetTimeOfDay
          : existing?.targetTimeOfDay,
      targetCount:
        input.targetCount !== undefined
          ? input.targetCount
          : existing?.targetCount,
      scheduledAtIso:
        input.scheduledAtIso !== undefined
          ? input.scheduledAtIso
          : existing?.scheduledAtIso,
      areaId: input.areaId ?? existing?.areaId ?? 'first-meadow',
      position: input.position ?? existing?.position,
      hiddenUntilTriggered:
        input.hiddenUntilTriggered ?? existing?.hiddenUntilTriggered ?? true,
      repeatable: input.repeatable ?? existing?.repeatable ?? false,
      cooldownSec:
        input.cooldownSec !== undefined
          ? input.cooldownSec && input.cooldownSec > 0
            ? Math.round(input.cooldownSec)
            : undefined
          : existing?.cooldownSec,
      linkedMomentId: input.linkedMomentId || undefined,
      rewardSpeciesId: input.rewardSpeciesId || undefined,
      rewardDecorationId: input.rewardDecorationId || undefined,
      enabled: input.enabled ?? existing?.enabled ?? true,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    set((prev) => {
      const nextList = existing
        ? prev.personalContent.surprises.map((s) =>
            s.id === record.id ? record : s,
          )
        : [record, ...prev.personalContent.surprises];

      return {
        actionFeedback: existing
          ? `Überraschung „${record.title}“ aktualisiert`
          : `Überraschung „${record.title}“ gespeichert`,
        personalContent: {
          ...prev.personalContent,
          updatedAt: now,
          surprises: nextList,
        },
        personalContentRevision: prev.personalContentRevision + 1,
      };
    });

    get().evaluateSurprises();
    return record;
  },
  deleteSurprise: (surpriseId) => {
    set((prev) => ({
      actionFeedback: 'Überraschung gelöscht',
      personalContent: {
        ...prev.personalContent,
        updatedAt: Date.now(),
        surprises: prev.personalContent.surprises.filter(
          (s) => s.id !== surpriseId,
        ),
      },
      personalContentRevision: prev.personalContentRevision + 1,
    }));
  },
  toggleSurpriseEnabled: (surpriseId) => {
    set((prev) => ({
      personalContent: {
        ...prev.personalContent,
        updatedAt: Date.now(),
        surprises: prev.personalContent.surprises.map((s) =>
          s.id === surpriseId
            ? { ...s, enabled: !s.enabled, updatedAt: Date.now() }
            : s,
        ),
      },
      personalContentRevision: prev.personalContentRevision + 1,
    }));
  },
  importGardenBackup: (data, importedPersonalContent) => {
    const now = Date.now();
    set((prev) => {
      // Merge incoming personal content cleanly without ever erasing existing memories/notes
      const existingNotes = prev.personalContent.personalNotes;
      const existingNoteIds = new Set(existingNotes.map((n) => n.id));
      const incomingNotes = [
        ...(importedPersonalContent?.personalNotes ?? []),
        ...(data.personalNotes ?? []),
      ].filter((n) => !existingNoteIds.has(n.id));

      const existingMomentIds = new Set(
        prev.personalContent.customMoments.map((m) => m.id),
      );
      const incomingMoments = (
        importedPersonalContent?.customMoments ?? []
      ).filter((m) => !existingMomentIds.has(m.id));

      const existingSurpriseIds = new Set(
        prev.personalContent.surprises.map((s) => s.id),
      );
      const incomingSurprises = (
        importedPersonalContent?.surprises ?? []
      ).filter((s) => !existingSurpriseIds.has(s.id));

      const existingPhotoIds = new Set(
        prev.personalContent.keepsakePhotos.map((p) => p.id),
      );
      const incomingPhotos = (
        importedPersonalContent?.keepsakePhotos ?? []
      ).filter((p) => !existingPhotoIds.has(p.id));

      const existingPets = prev.personalContent.petCompanions ?? [];
      const existingPetIds = new Set(existingPets.map((p) => p.id));
      const incomingPets = (
        importedPersonalContent?.petCompanions ?? []
      ).filter((p) => !existingPetIds.has(p.id));

      const personalChanged =
        incomingNotes.length > 0 ||
        incomingMoments.length > 0 ||
        incomingSurprises.length > 0 ||
        incomingPhotos.length > 0 ||
        incomingPets.length > 0;

      return {
        currentArea: data.lastSavedArea,
        selectedPlantId: null,
        selectedDecorationId: null,
        movingDecorationId: null,
        breedingSourcePlantId: null,
        activeMemoryId: null,
        activeCustomMomentId: null,
        activeSurpriseId: null,
        discoveredWhisperSurpriseId: null,
        dismissedWhisperIds: [],
        selectedBredSeedId: null,
        actionFeedback: 'Garten-Backup erfolgreich geladen',
        lastGrowthTickAt: now,
        gardenSave: {
          ...data,
          updatedAt: now,
        },
        saveRevision: prev.saveRevision + 1,
        personalContent: personalChanged
          ? {
              ...prev.personalContent,
              updatedAt: now,
              personalNotes: [...existingNotes, ...incomingNotes].sort(
                (a, b) => b.createdAt - a.createdAt,
              ),
              customMoments: [
                ...prev.personalContent.customMoments,
                ...incomingMoments,
              ],
              surprises: [...prev.personalContent.surprises, ...incomingSurprises],
              keepsakePhotos: [
                ...prev.personalContent.keepsakePhotos,
                ...incomingPhotos,
              ],
              petCompanions: [...existingPets, ...incomingPets],
            }
          : prev.personalContent,
        personalContentRevision: personalChanged
          ? prev.personalContentRevision + 1
          : prev.personalContentRevision,
      };
    });
  },
}));
