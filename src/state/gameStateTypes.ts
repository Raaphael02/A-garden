import type { StateCreator } from 'zustand';
import { type CameraPresetId } from '../camera/cameraPresets';
import type { PhotoFilterId, PhotoPetPoseId } from '../camera/photoCapture';
import {
  type CompanionPetType,
  type CustomMomentRecord,
  type PersonalContentVault,
  type PersonalPhotoAsset,
  type PetCompanionRecord,
  type PetGrowthStage,
  type SurpriseRecord,
} from '../storage/personalContentSchema';
import {
  type AreaId,
  type CameraPoseSave,
  type DecorationRecord,
  type GardenSaveData,
  type HouseInteriorCustomization,
  type PlantInstanceRecord,
  type WorldLightingConfig,
} from '../storage/saveSchema';
import type { TimeOfDayMode, WeatherMode } from '../world/atmosphereCatalog';
import { type PetPersonalityId } from '../world/petCatalog';

/**
 * Gemeinsame Typen des Spielzustands. Die eigentlichen Zustands- und
 * Aktions-Implementierungen liegen in den Domänen-Slices daneben
 * (saveSlice, uiSlice, plantsSlice, ...); useGameStore setzt sie zusammen.
 */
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


/** Ersteller eines Domänen-Slices mit Zugriff auf den Gesamtzustand. */
export type GameStateSlice<T> = StateCreator<GameState, [], [], T>;

export interface GameState {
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
  }) => PetCompanionRecord | null;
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
  hatchReadyEggs: () => boolean;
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
  syncPaperBoatPositionsToSave: () => void;
  inspectWorldFeature: (inspectId: string) => void;
  closeInspectedFeature: () => void;
  openTelescopeModal: () => void;
  closeTelescopeModal: () => void;
}
