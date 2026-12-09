import { useEffect, useState } from 'react';
import {
  Archive,
  BookOpen,
  Camera,
  Check,
  ChevronDown,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  Compass,
  Droplets,
  Eye,
  EyeOff,
  GitMerge,
  Hammer,
  Heart,
  Home,
  Lock,
  Map as MapIcon,
  Maximize,
  Moon,
  Move,
  Palette,
  RotateCcw,
  RotateCw,
  Smartphone,
  Sparkles,
  Sprout,
  Sun,
  Sunset,
  User,
  Video,
  X,
} from 'lucide-react';
import { CAMERA_PRESETS, type CameraPresetId } from '../camera/cameraPresets';
import {
  DECORATION_LIST,
  getDecorationDefinition,
  getDecorationInventoryKey,
} from '../editor/decorationCatalog';
import {
  GROWTH_STAGE_LABELS,
  getGrowthStage,
  getMoistureStatusInfo,
} from '../growth/growthEngine';
import { getSeedInventoryKey } from '../growth/starterGarden';
import {
  canHarvestPlantSeeds,
  getHarvestCooldownRemainingSec,
} from '../inventory/inventoryCatalog';
import { WORKBENCH_RECIPES } from '../inventory/workbenchCatalog';
import { PLANT_SPECIES_LIST, getPlantSpecies } from '../plants/plantCatalog';
import { formatTraitSummary } from '../plants/plantGenetics';
import { isCustomMomentUnlocked } from '../progression/customMomentsHelpers';
import { getGardenMemory } from '../progression/memoriesCatalog';
import {
  getSurpriseCooldownRemainingSec,
  isSurpriseConditionMet,
} from '../progression/surprisesHelpers';
import { countReadyTasks } from '../progression/tasksCatalog';
import { useGameStore, type GardenToolMode } from '../state/useGameStore';
import type {
  HouseLightingWarmth,
  HouseRugStyle,
  HouseWallTheme,
  WorldLightingWarmth,
} from '../storage/saveSchema';
import {
  evaluateAreaUnlock,
  GARDEN_AREAS_LIST,
  getGardenArea,
} from '../world/areasCatalog';
import {
  TIME_OF_DAY_OPTIONS,
  WEATHER_OPTIONS,
} from '../world/atmosphereCatalog';
import {
  triggerNearestCharacterInteraction,
  useNearbyInteractiveTarget,
} from '../character/characterInteractivity';
import {
  INTERACTIVE_INSPECTABLES,
  INTERACTIVE_PICKUPS,
} from '../world/props/worldInteractionCatalog';
import { isEasterEggDiscovered } from '../world/props/HiddenEasterEggsLayer';
import { getPaperBoatSpec } from '../world/props/paperBoatState';
import { GardenJournalModal } from './GardenJournalModal';
import { MomentPreviewCard } from './MomentPreviewCard';
import { NewGardenDialog } from './NewGardenDialog';
import { PhotoModeOverlay } from './PhotoModeOverlay';
import { StarTelescopeModal } from './StarTelescopeModal';
import { SurpriseDiscoveryCard } from './SurpriseDiscoveryCard';
import { TouchControlsOverlay } from './TouchControlsOverlay';
import { TeleportMapModal } from './TeleportMapModal';
import { TeleportTransitionOverlay } from './TeleportTransitionOverlay';
import { VanessaWelcomeCard } from './VanessaWelcomeCard';
import { LandscapeOrientationPrompt } from './LandscapeOrientationPrompt';

const PRESET_ORDER: CameraPresetId[] = ['overview', 'bench', 'pond', 'meadow'];

const TOOL_ITEMS: Array<{
  id: GardenToolMode;
  label: string;
  Icon: typeof Compass;
}> = [
  { id: 'explore', label: 'Erkunden', Icon: Compass },
  { id: 'plant', label: 'Pflanzen', Icon: Sprout },
  { id: 'water', label: 'Gießen', Icon: Droplets },
  { id: 'edit', label: 'Gestalten', Icon: Hammer },
];

export function GardenHud() {
  const [atmosphereOpen, setAtmosphereOpen] = useState(false);
  const [areasOpen, setAreasOpen] = useState(false);

  const hudVisible = useGameStore((state) => state.hudVisible);
  const currentArea = useGameStore((state) => state.currentArea);
  const cameraMode = useGameStore((state) => state.cameraMode);
  const timeOfDay = useGameStore((state) => state.timeOfDay);
  const weatherMode = useGameStore((state) => state.weatherMode);
  const activeTool = useGameStore((state) => state.activeTool);
  const selectedSeedSpeciesId = useGameStore(
    (state) => state.selectedSeedSpeciesId,
  );
  const selectedBredSeedId = useGameStore((state) => state.selectedBredSeedId);
  const selectedDecorationItemId = useGameStore(
    (state) => state.selectedDecorationItemId,
  );
  const selectedDecorationId = useGameStore(
    (state) => state.selectedDecorationId,
  );
  const movingDecorationId = useGameStore((state) => state.movingDecorationId);
  const activeMemoryId = useGameStore((state) => state.activeMemoryId);
  const activeCustomMomentId = useGameStore(
    (state) => state.activeCustomMomentId,
  );
  const activeSurpriseId = useGameStore((state) => state.activeSurpriseId);
  const discoveredWhisperSurpriseId = useGameStore(
    (state) => state.discoveredWhisperSurpriseId,
  );
  const dismissedWhisperIds = useGameStore(
    (state) => state.dismissedWhisperIds,
  );
  const activeCameraPreset = useGameStore((state) => state.activeCameraPreset);
  const selectedPlantId = useGameStore((state) => state.selectedPlantId);
  const breedingSourcePlantId = useGameStore(
    (state) => state.breedingSourcePlantId,
  );
  const actionFeedback = useGameStore((state) => state.actionFeedback);
  const gardenSave = useGameStore((state) => state.gardenSave);
  const customMoments = useGameStore(
    (state) => state.personalContent.customMoments,
  );
  const surprises = useGameStore((state) => state.personalContent.surprises);
  const journalOpen = useGameStore((state) => state.journalOpen);
  const playerInsideGardenHouse = useGameStore(
    (state) => state.playerInsideGardenHouse,
  );
  const gardenHouseFloor = useGameStore((state) => state.gardenHouseFloor);
  const houseCustomizerOpen = useGameStore((state) => state.houseCustomizerOpen);
  const houseInterior = useGameStore((state) => state.houseInterior);
  const characterPose = useGameStore((state) => state.characterPose);
  const activePoseTargetLabel = useGameStore(
    (state) => state.activePoseTargetLabel,
  );

  const teleportMapOpen = useGameStore((state) => state.teleportMapOpen);
  const openTeleportMap = useGameStore((state) => state.openTeleportMap);
  const closeTeleportMap = useGameStore((state) => state.closeTeleportMap);
  const telescopeModalOpen = useGameStore((state) => state.telescopeModalOpen);
  const heldWorldItemId = useGameStore((state) => state.heldWorldItemId);
  const heldPaperBoatId = useGameStore((state) => state.heldPaperBoatId);
  const activePaperBoatIds = useGameStore((state) => state.activePaperBoatIds);
  const inspectedFeature = useGameStore((state) => state.inspectedFeature);
  const discoveredSecretFeatures = useGameStore(
    (state) => state.discoveredSecretFeatures,
  );
  const dropHeldWorldItemAtCharacter = useGameStore(
    (state) => state.dropHeldWorldItemAtCharacter,
  );
  const launchHeldPaperBoatNearCharacter = useGameStore(
    (state) => state.launchHeldPaperBoatNearCharacter,
  );
  const foldExtraPaperBoat = useGameStore((state) => state.foldExtraPaperBoat);
  const closeInspectedFeature = useGameStore(
    (state) => state.closeInspectedFeature,
  );
  const herbEffect = useGameStore((state) => state.herbEffect);
  const consumeHerbalItem = useGameStore((state) => state.consumeHerbalItem);
  const clearHerbEffect = useGameStore((state) => state.clearHerbEffect);
  const [herbTimerState, setHerbTimerState] = useState<{
    remainingSec: number;
    pct: number;
  } | null>(null);

  const nearbyTarget = useNearbyInteractiveTarget(
    hudVisible &&
      !journalOpen &&
      !teleportMapOpen &&
      !telescopeModalOpen &&
      !activeMemoryId &&
      !activeCustomMomentId &&
      !activeSurpriseId &&
      cameraMode === 'character',
  );

  const toggleHud = useGameStore((state) => state.toggleHud);
  const switchArea = useGameStore((state) => state.switchArea);
  const unlockArea = useGameStore((state) => state.unlockArea);
  const setCameraMode = useGameStore((state) => state.setCameraMode);
  const toggleCameraMode = useGameStore((state) => state.toggleCameraMode);
  const recenterCharacterCamera = useGameStore(
    (state) => state.recenterCharacterCamera,
  );
  const openPhotoMode = useGameStore((state) => state.openPhotoMode);
  const worldLighting = useGameStore((state) => state.worldLighting);
  const updateWorldLighting = useGameStore((state) => state.updateWorldLighting);
  const setTimeOfDay = useGameStore((state) => state.setTimeOfDay);
  const setWeatherMode = useGameStore((state) => state.setWeatherMode);
  const setActiveTool = useGameStore((state) => state.setActiveTool);
  const openJournal = useGameStore((state) => state.openJournal);
  const closeMemory = useGameStore((state) => state.closeMemory);
  const openCustomMoment = useGameStore((state) => state.openCustomMoment);
  const closeCustomMoment = useGameStore((state) => state.closeCustomMoment);
  const openSurprise = useGameStore((state) => state.openSurprise);
  const closeSurprise = useGameStore((state) => state.closeSurprise);
  const dismissSurpriseWhisper = useGameStore(
    (state) => state.dismissSurpriseWhisper,
  );
  const setSelectedSeedSpeciesId = useGameStore(
    (state) => state.setSelectedSeedSpeciesId,
  );
  const setSelectedBredSeedId = useGameStore(
    (state) => state.setSelectedBredSeedId,
  );
  const setSelectedDecorationItemId = useGameStore(
    (state) => state.setSelectedDecorationItemId,
  );
  const selectDecoration = useGameStore((state) => state.selectDecoration);
  const setMovingDecorationId = useGameStore(
    (state) => state.setMovingDecorationId,
  );
  const rotateDecoration = useGameStore((state) => state.rotateDecoration);
  const storeDecorationToInventory = useGameStore(
    (state) => state.storeDecorationToInventory,
  );
  const setGardenHouseFloor = useGameStore((state) => state.setGardenHouseFloor);
  const openHouseCustomizer = useGameStore((state) => state.openHouseCustomizer);
  const closeHouseCustomizer = useGameStore(
    (state) => state.closeHouseCustomizer,
  );
  const updateHouseInterior = useGameStore((state) => state.updateHouseInterior);
  const standUpOrWakeUp = useGameStore((state) => state.standUpOrWakeUp);
  const sleepThroughNight = useGameStore((state) => state.sleepThroughNight);
  const focusCameraPreset = useGameStore((state) => state.focusCameraPreset);
  const selectPlant = useGameStore((state) => state.selectPlant);
  const startCrossbreed = useGameStore((state) => state.startCrossbreed);
  const cancelCrossbreed = useGameStore((state) => state.cancelCrossbreed);
  const waterPlant = useGameStore((state) => state.waterPlant);
  const harvestPlantSeeds = useGameStore((state) => state.harvestPlantSeeds);
  const setActionFeedback = useGameStore((state) => state.setActionFeedback);
  const activeGardenActivity = useGameStore(
    (state) => state.activeGardenActivity,
  );
  const startGardenActivity = useGameStore((state) => state.startGardenActivity);
  const stopGardenActivity = useGameStore((state) => state.stopGardenActivity);

  const currentAreaDef = getGardenArea(currentArea);
  const activeMemory = activeMemoryId ? getGardenMemory(activeMemoryId) ?? null : null;
  const activeCustomMoment = activeCustomMomentId
    ? customMoments.find((m) => m.id === activeCustomMomentId) ?? null
    : null;
  const activeSurprise = activeSurpriseId
    ? surprises.find((s) => s.id === activeSurpriseId) ?? null
    : null;
  const whisperSurprise = discoveredWhisperSurpriseId
    ? surprises.find((s) => s.id === discoveredWhisperSurpriseId && s.enabled) ?? null
    : null;
  const heldWorldItem = heldWorldItemId
    ? INTERACTIVE_PICKUPS.find((p) => p.id === heldWorldItemId) ?? null
    : null;
  const heldPaperBoat = heldPaperBoatId
    ? getPaperBoatSpec(heldPaperBoatId) ?? null
    : null;
  const canFoldExtraPaperBoat =
    currentArea === 'whispering-brook' &&
    !heldPaperBoatId &&
    !heldWorldItemId &&
    activePaperBoatIds.length < 3 &&
    isEasterEggDiscovered('egg-paperboat-brook');
  const totalSecretFeatures = INTERACTIVE_INSPECTABLES.filter((i) => i.isSecret).length;

  const unlockedAreaMoments = customMoments.filter(
    (m) =>
      m.enabled &&
      (m.areaId ?? 'first-meadow') === currentArea &&
      isCustomMomentUnlocked(m, gardenSave, timeOfDay, weatherMode, currentArea),
  );
  const activeMomentIndex = activeCustomMoment
    ? unlockedAreaMoments.findIndex((m) => m.id === activeCustomMoment.id)
    : -1;
  const nextAreaMoment =
    activeMomentIndex >= 0 && unlockedAreaMoments.length > 1
      ? unlockedAreaMoments[(activeMomentIndex + 1) % unlockedAreaMoments.length]
      : null;

  const extraReadyWhisperCount = whisperSurprise
    ? Math.max(
        0,
        surprises.filter((s) => {
          if (
            s.id === whisperSurprise.id ||
            !s.enabled ||
            !s.hiddenUntilTriggered ||
            dismissedWhisperIds.includes(s.id)
          ) {
            return false;
          }
          const triggered =
            gardenSave.triggeredSurpriseIds?.includes(s.id) ?? false;
          if (triggered) {
            if (!s.repeatable) return false;
            if (getSurpriseCooldownRemainingSec(s, gardenSave) > 0) return false;
          }
          return isSurpriseConditionMet(s, {
            currentArea,
            gardenSave,
            timeOfDay,
            weatherMode,
          });
        }).length,
      )
    : 0;

  const AtmosphereIcon =
    weatherMode === 'thunderstorm'
      ? CloudLightning
      : weatherMode === 'foggy'
        ? CloudFog
        : weatherMode === 'cloudy'
          ? Cloud
          : weatherMode === 'light-rain'
            ? CloudDrizzle
            : weatherMode === 'rain' || weatherMode === 'heavy-rain'
              ? CloudRain
              : weatherMode === 'auto'
                ? Sparkles
                : timeOfDay === 'night'
                  ? Moon
                  : timeOfDay === 'golden'
                    ? Sunset
                    : Sun;

  const plants = gardenSave.plants;
  const decorations = gardenSave.decorations;
  const bredSeeds = gardenSave.bredSeeds ?? [];
  const inventory = gardenSave.inventory;
  const readyTasksCount = countReadyTasks(gardenSave);

  useEffect(() => {
    if (!actionFeedback) return;
    const timer = window.setTimeout(() => {
      setActionFeedback(null);
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [actionFeedback, setActionFeedback]);

  useEffect(() => {
    if (!herbEffect) {
      setHerbTimerState(null);
      return;
    }
    const update = () => {
      const now = Date.now();
      const total = Math.max(1000, herbEffect.endsAt - herbEffect.startedAt);
      const remainingMs = Math.max(0, herbEffect.endsAt - now);
      if (remainingMs <= 0) {
        clearHerbEffect();
        setHerbTimerState(null);
        return;
      }
      setHerbTimerState({
        remainingSec: Math.ceil(remainingMs / 1000),
        pct: Math.round((remainingMs / total) * 100),
      });
    };
    update();
    const timer = window.setInterval(update, 500);
    return () => window.clearInterval(timer);
  }, [herbEffect, clearHerbEffect]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.code === 'KeyM' && !e.repeat) {
        if (useGameStore.getState().teleportMapOpen) {
          closeTeleportMap();
        } else {
          setAtmosphereOpen(false);
          setAreasOpen(false);
          openTeleportMap();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openTeleportMap, closeTeleportMap]);

  const selectedPlant = selectedPlantId
    ? plants.find((p) => p.id === selectedPlantId) ?? null
    : null;
  const selectedSpecies = selectedPlant
    ? getPlantSpecies(selectedPlant.speciesId) ?? null
    : null;

  const selectedDecoration = selectedDecorationId
    ? decorations.find((d) => d.id === selectedDecorationId) ?? null
    : null;
  const selectedDecorationDef = selectedDecoration
    ? getDecorationDefinition(selectedDecoration.itemId) ?? null
    : null;

  const moistureInfo = selectedPlant
    ? getMoistureStatusInfo(selectedPlant)
    : null;
  const moisturePct = moistureInfo?.pct ?? 0;
  const selectedStage = selectedPlant
    ? getGrowthStage(selectedPlant.growthProgress)
    : null;
  const harvestable = selectedPlant ? canHarvestPlantSeeds(selectedPlant) : false;
  const harvestCooldownSec = selectedPlant
    ? getHarvestCooldownRemainingSec(selectedPlant)
    : 0;
  const ownedConsumables = WORKBENCH_RECIPES.filter(
    (r) => Boolean(r.consumable) && (inventory[r.outputInventoryKey] ?? 0) > 0,
  );
  const firstOwnedConsumable = ownedConsumables[0] ?? null;

  return (
    <>
      <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3.5 sm:p-6">
        {/* Top bar: Brand left + utility buttons right */}
        <header className="flex flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            <div
              className={`rounded-2xl border border-[#26332b]/10 bg-[#f6f4ee]/92 px-3 py-1.5 shadow-sm transition-opacity duration-200 sm:px-3.5 sm:py-2 ${
                hudVisible
                  ? 'pointer-events-auto opacity-100'
                  : 'pointer-events-none opacity-0'
              }`}
            >
              <h1 className="font-display text-base font-semibold tracking-tight text-[#1f2e24] sm:text-xl">
                A Garden for You
              </h1>
              <button
                type="button"
                onClick={() => {
                  setAtmosphereOpen(false);
                  setAreasOpen((open) => !open);
                }}
                aria-expanded={areasOpen}
                aria-label="Gartenbereiche öffnen"
                className="mt-0.5 flex min-h-[28px] items-center gap-1 rounded-lg px-1 -ml-1 text-left text-[11px] font-medium text-[#3b5243] transition-colors hover:bg-[#e6ece4] sm:text-xs"
              >
                <span>Für Vanessa</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#2b5239]">
                  {currentAreaDef.shortName}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                    areasOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
            </div>

            <div className="pointer-events-auto flex items-center gap-0.5 rounded-2xl border border-[#26332b]/10 bg-[#f6f4ee]/95 p-1 shadow-sm sm:gap-1">
              {hudVisible && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setAreasOpen(false);
                      setAtmosphereOpen((open) => !open);
                    }}
                    aria-label="Tageszeit und Wetter"
                    title="Tageszeit & Wetter"
                    className={`flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl transition-colors sm:min-h-[44px] sm:min-w-[44px] ${
                      atmosphereOpen
                        ? 'bg-[#3b6b4c] text-white'
                        : 'text-[#26332b] hover:bg-[#e6ece4]'
                    }`}
                  >
                    <AtmosphereIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAtmosphereOpen(false);
                      setAreasOpen(false);
                      openTeleportMap();
                    }}
                    aria-label="Gartenkarte und Schnellreise öffnen"
                    title="Gartenkarte & Teleport (M)"
                    className={`flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-1.5 text-xs font-medium transition-colors active:scale-[0.98] sm:min-h-[44px] sm:min-w-[44px] sm:px-3 sm:text-sm ${
                      teleportMapOpen
                        ? 'bg-[#3b6b4c] text-white'
                        : 'text-[#26332b] hover:bg-[#e6ece4]'
                    }`}
                  >
                    <MapIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">Karte</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAtmosphereOpen(false);
                      setAreasOpen(false);
                      openJournal(readyTasksCount > 0 ? 'tasks' : 'pouch');
                    }}
                    aria-label="Gartenbuch öffnen"
                    title="Gartenbuch"
                    className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-1.5 text-xs font-medium text-[#26332b] transition-colors hover:bg-[#e6ece4] active:scale-[0.98] sm:min-h-[44px] sm:min-w-[44px] sm:px-3 sm:text-sm"
                  >
                    <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">Buch</span>
                    {readyTasksCount > 0 && (
                      <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#3b6b4c] px-1 text-[10px] font-semibold text-white tabular-nums">
                        {readyTasksCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAtmosphereOpen(false);
                      setAreasOpen(false);
                      openPhotoMode();
                    }}
                    aria-label="Fotomodus öffnen"
                    title="Fotomodus"
                    className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-1.5 text-xs font-medium text-[#26332b] transition-colors hover:bg-[#e6ece4] active:scale-[0.98] sm:min-h-[44px] sm:min-w-[44px] sm:px-3 sm:text-sm"
                  >
                    <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="hidden md:inline">Foto</span>
                  </button>

                  <button
                    type="button"
                    onClick={toggleCameraMode}
                    aria-label={
                      cameraMode === 'character'
                        ? 'Zur freien Kamera wechseln'
                        : 'Zur Spielfigur-Kamera wechseln'
                    }
                    title={
                      cameraMode === 'character'
                        ? 'Freie Kamera (V)'
                        : 'Spielfigur-Kamera (V)'
                    }
                    className={`flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-1.5 text-xs font-medium transition-colors sm:min-h-[44px] sm:min-w-[44px] sm:px-2.5 sm:text-sm ${
                      cameraMode === 'free'
                        ? 'bg-[#3b6b4c] text-white'
                        : 'text-[#26332b] hover:bg-[#e6ece4]'
                    }`}
                  >
                    {cameraMode === 'character' ? (
                      <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Video className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    <span className="hidden md:inline">
                      {cameraMode === 'character' ? 'Figur' : 'Frei'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (cameraMode === 'character') {
                        recenterCharacterCamera();
                      } else {
                        focusCameraPreset('overview');
                      }
                    }}
                    aria-label="Kamera zurücksetzen"
                    title={
                      cameraMode === 'character'
                        ? 'Kamera hinter Figur ausrichten'
                        : 'Kamera zurücksetzen'
                    }
                    className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl text-[#26332b] transition-colors hover:bg-[#e6ece4] active:scale-[0.98] sm:min-h-[44px] sm:min-w-[44px]"
                  >
                    <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={async () => {
                  try {
                    if (!document.fullscreenElement) {
                      if (document.documentElement.requestFullscreen) {
                        await document.documentElement.requestFullscreen();
                      }
                      if (
                        'orientation' in screen &&
                        'lock' in
                          (
                            screen.orientation as unknown as {
                              lock: (mode: string) => Promise<void>;
                            }
                          )
                      ) {
                        await (
                          screen.orientation as unknown as {
                            lock: (mode: string) => Promise<void>;
                          }
                        ).lock('landscape');
                      }
                    } else if (document.exitFullscreen) {
                      await document.exitFullscreen();
                    }
                  } catch {
                    // Non-blocking
                  }
                }}
                aria-label="Vollbild-Querformat"
                title="Vollbild / Querformat"
                className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center rounded-xl text-[#26332b] transition-colors hover:bg-[#e6ece4] active:scale-[0.98] sm:min-h-[44px] sm:min-w-[44px]"
              >
                <Maximize className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setAtmosphereOpen(false);
                  setAreasOpen(false);
                  toggleHud();
                }}
                aria-label={hudVisible ? 'Oberfläche ausblenden' : 'Oberfläche einblenden'}
                title={hudVisible ? 'Ansicht frei' : 'Menü zeigen'}
                className="flex min-h-[40px] min-w-[40px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-1.5 text-xs font-medium text-[#3b5243] transition-colors hover:bg-[#e6ece4] active:scale-[0.98] sm:min-h-[44px] sm:min-w-[44px] sm:px-2.5 sm:text-sm"
              >
                {hudVisible ? (
                  <EyeOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <>
                    <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Menü</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {hudVisible && areasOpen && (
            <div className="pointer-events-auto self-start w-full max-w-sm rounded-2xl border border-[#26332b]/10 bg-[#f6f4ee]/95 p-3 shadow-md">
              <div className="flex items-center justify-between gap-4">
                <p className="text-xs font-semibold text-[#1f2e24]">
                  Gartenbereiche
                </p>
                <button
                  type="button"
                  onClick={() => setAreasOpen(false)}
                  aria-label="Gartenbereiche schließen"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#475b4e] hover:bg-[#e6ece4]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-2 flex max-h-[55dvh] flex-col gap-1.5 overflow-y-auto">
                {GARDEN_AREAS_LIST.map((area) => {
                  const unlocked = gardenSave.unlockedAreas.includes(area.id);
                  const isCurrent = currentArea === area.id;
                  const areaPlantCount = plants.filter(
                    (p) => p.areaId === area.id,
                  ).length;

                  const evalRes = evaluateAreaUnlock(area, gardenSave);
                  const isSecret = Boolean(area.unlockRequirement?.secret);

                  return (
                    <div
                      key={area.id}
                      className={`flex flex-col gap-1.5 rounded-xl border p-2.5 ${
                        isCurrent
                          ? 'border-[#3b6b4c]/35 bg-[#eef4eb]'
                          : 'border-[#26332b]/10 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              aria-hidden="true"
                              className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                              style={{ backgroundColor: area.swatchColor }}
                            />
                            <h3 className="truncate text-xs font-semibold text-[#1f2e24]">
                              {area.name}
                            </h3>
                            {isSecret && (
                              <span className="shrink-0 rounded-md bg-[#eef3ef] px-1.5 py-0.5 text-[10px] font-medium text-[#3b6b4c]">
                                Geheim
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#4a5d51]">
                            {area.subtitle}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#5c6e62] tabular-nums">
                            {areaPlantCount} Blumen
                            {area.growthMultiplier > 1
                              ? ` · +${Math.round((area.growthMultiplier - 1) * 100)}% Wachstum`
                              : ''}
                          </p>
                        </div>

                        {isCurrent ? (
                          <span className="flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#3b6b4c]/12 px-2.5 py-1 text-[11px] font-semibold text-[#2b5239]">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Aktiv</span>
                          </span>
                        ) : unlocked ? (
                          <button
                            type="button"
                            onClick={() => {
                              switchArea(area.id);
                              setAreasOpen(false);
                            }}
                            className="min-h-[34px] shrink-0 whitespace-nowrap rounded-lg bg-[#3b6b4c] px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-[#31593f]"
                          >
                            Betreten
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!evalRes.canUnlock}
                            onClick={() => {
                              if (unlockArea(area.id)) {
                                setAreasOpen(false);
                              }
                            }}
                            className="flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#3b6b4c] px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-[#31593f] disabled:bg-[#d3dad3] disabled:text-[#5d6b61]"
                          >
                            <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>Freischalten</span>
                          </button>
                        )}
                      </div>

                      {!unlocked &&
                        (evalRes.costEntries.length > 0 ||
                          evalRes.conditionChecks.length > 0) && (
                          <div className="flex flex-col gap-0.5 text-[11px] text-[#4a5d51] tabular-nums">
                            {evalRes.conditionChecks.length > 0 && (
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                                {evalRes.conditionChecks.map((cond) => (
                                  <span
                                    key={cond.label}
                                    className={
                                      cond.met ? 'text-[#2b5239]' : 'text-[#7c5347]'
                                    }
                                  >
                                    {cond.met ? '✓ ' : ''}
                                    {cond.label}
                                  </span>
                                ))}
                              </div>
                            )}
                            {evalRes.costEntries.length > 0 && (
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                                {evalRes.costEntries.map((item) => (
                                  <span
                                    key={item.resId}
                                    className={
                                      item.enough ? 'text-[#2b5239]' : 'text-[#7c5347]'
                                    }
                                  >
                                    {item.have}/{item.cost} {item.name}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {hudVisible && atmosphereOpen && (
            <div className="pointer-events-auto self-end rounded-2xl border border-[#26332b]/10 bg-[#f6f4ee]/95 p-3 shadow-md">
              <div className="flex items-center justify-between gap-4">
                <p className="text-xs font-semibold text-[#1f2e24]">
                  Licht & Tageszeit
                </p>
                <button
                  type="button"
                  onClick={() => setAtmosphereOpen(false)}
                  aria-label="Schließen"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#475b4e] hover:bg-[#e6ece4]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {TIME_OF_DAY_OPTIONS.map((opt) => {
                  const active = timeOfDay === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTimeOfDay(opt.id)}
                      className={`min-h-[36px] rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#3b6b4c] text-white'
                          : 'border border-[#26332b]/10 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <p className="mt-3 text-xs font-semibold text-[#1f2e24]">Wetter</p>
              <div className="mt-1.5 grid grid-cols-2 gap-1 sm:grid-cols-4">
                {WEATHER_OPTIONS.map((opt) => {
                  const active = weatherMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setWeatherMode(opt.id)}
                      title={opt.label}
                      className={`min-h-[34px] whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#4d8c8b] text-white'
                          : 'border border-[#26332b]/10 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 max-w-[300px] text-[11px] leading-snug text-[#4a5d51]">
                {WEATHER_OPTIONS.find((w) => w.id === weatherMode)?.description ??
                  'Regen gießt alle Pflanzen auf der Wiese.'}
              </p>

              <div className="mt-3 border-t border-[#26332b]/10 pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#1f2e24]">
                    Außenlicht &amp; Lichterketten
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      updateWorldLighting({
                        fairyLightsOn: !worldLighting.fairyLightsOn,
                      })
                    }
                    className={`min-h-[30px] rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      worldLighting.fairyLightsOn
                        ? 'bg-[#c58f3d] text-white'
                        : 'border border-[#26332b]/12 bg-white text-[#3c4d42] hover:bg-[#e6ece4]'
                    }`}
                  >
                    {worldLighting.fairyLightsOn
                      ? 'Lichterketten An'
                      : 'Lichterketten Aus'}
                  </button>
                </div>

                <label className="mt-2 block">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[#3c4d42]">
                    <span>Helligkeit</span>
                    <span className="tabular-nums">
                      {Math.round(worldLighting.outdoorBrightness * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={1.9}
                    step={0.05}
                    value={worldLighting.outdoorBrightness}
                    onChange={(event) =>
                      updateWorldLighting({
                        outdoorBrightness: Number(event.target.value),
                      })
                    }
                    className="mt-1 h-1.5 w-full cursor-pointer accent-[#3b6b4c]"
                  />
                </label>

                <div className="mt-2 flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'candle', label: 'Kerze' },
                      { id: 'amber', label: 'Bernstein' },
                      { id: 'moonlight', label: 'Mondlicht' },
                      { id: 'rose', label: 'Rosé' },
                      { id: 'emerald', label: 'Smaragd' },
                    ] as Array<{ id: WorldLightingWarmth; label: string }>
                  ).map((opt) => {
                    const active = worldLighting.outdoorWarmth === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateWorldLighting({ outdoorWarmth: opt.id })
                        }
                        className={`min-h-[28px] rounded-lg px-2 py-0.5 text-[11px] font-medium transition-colors ${
                          active
                            ? 'bg-[#3b6b4c] text-white'
                            : 'border border-[#26332b]/10 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {hudVisible && actionFeedback && (
            <div className="self-center rounded-xl border border-[#26332b]/10 bg-[#f6f4ee]/95 px-3.5 py-1.5 text-xs font-medium text-[#26332b] shadow-sm">
              {actionFeedback}
            </div>
          )}

          {hudVisible && herbEffect && herbTimerState && (
            <div className="pointer-events-auto self-center flex min-w-[210px] max-w-xs items-center gap-2.5 rounded-xl border border-[#7f6a93]/25 bg-[#f7f3ea]/95 px-3 py-1.5 shadow-sm">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#725a8c]" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#3b2f47]">
                  <span className="truncate">{herbEffect.itemName}</span>
                  <span className="shrink-0 tabular-nums text-[#67527c]">
                    {herbTimerState.remainingSec}s
                  </span>
                </div>
                <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[#e6dfd1]">
                  <div
                    className="h-full rounded-full bg-[#8b73a5] transition-all duration-300"
                    style={{ width: `${herbTimerState.pct}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={clearHerbEffect}
                aria-label="Kräuterwirkung beenden"
                title="Sofort abklingen"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[#5d4c6e] hover:bg-[#eae2d3]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </header>

        {/* Bottom thumb-zone control dock */}
        {hudVisible && (
          <div className="flex flex-col items-center gap-2 pb-[env(safe-area-inset-bottom)] landscape:pb-1 landscape:max-w-[48vw] landscape:self-center">
            {/* Personal Memory Letter Card */}
            {activeMemory && (
              <article className="pointer-events-auto relative z-30 flex w-[calc(100vw-1.75rem)] max-w-md landscape:max-h-[58vh] overflow-y-auto flex-col gap-2.5 rounded-2xl border border-[#c99b4d]/35 bg-[#fbf8f1] px-4 py-3.5 shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#f3e6cb] text-[#9b6c29]">
                      <Heart className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-[11px] font-medium text-[#7b6745]">
                        {activeMemory.locationLabel}
                      </p>
                      <h2 className="font-display text-base font-semibold text-[#1f2e24]">
                        {activeMemory.title}
                      </h2>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={closeMemory}
                    aria-label="Erinnerung schließen"
                    className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-xl border border-[#c99b4d]/25 bg-white text-[#475b4e] shadow-sm hover:bg-[#ebe4d5] active:scale-95"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <p className="text-xs leading-relaxed text-[#34453a] sm:text-sm">
                  {activeMemory.message}
                </p>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="font-display text-xs italic text-[#7b6745]">
                    {activeMemory.closing}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      closeMemory();
                      openJournal('memories');
                    }}
                    className="min-h-[36px] shrink-0 whitespace-nowrap rounded-lg border border-[#26332b]/12 bg-white px-2.5 py-1 text-xs font-medium text-[#2f5a3e] hover:bg-[#e6ece4]"
                  >
                    Alle Momente
                  </button>
                </div>
              </article>
            )}

            {/* Custom Creator Moment Card */}
            {activeCustomMoment && (
              <div className="pointer-events-auto relative z-30 w-full max-w-md landscape:max-h-[58vh] overflow-y-auto">
                <MomentPreviewCard moment={activeCustomMoment} />
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  {nextAreaMoment ? (
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-lg border border-[#26332b]/12 bg-[#f6f4ee] px-2.5 py-1 text-[11px] font-medium text-[#4a5d51] tabular-nums">
                        {activeMomentIndex + 1} / {unlockedAreaMoments.length} in diesem Bereich
                      </span>
                      <button
                        type="button"
                        onClick={() => openCustomMoment(nextAreaMoment.id, true)}
                        className="min-h-[34px] rounded-xl border border-[#3b6b4c]/30 bg-[#f6f4ee] px-2.5 py-1 text-xs font-medium text-[#2f5a3e] shadow-sm hover:bg-[#e6ece4]"
                      >
                        Nächster Moment
                      </button>
                    </div>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        closeCustomMoment();
                        openJournal('memories');
                      }}
                      className="min-h-[36px] rounded-xl border border-[#26332b]/15 bg-[#f6f4ee] px-3 py-1 text-xs font-medium text-[#2f5a3e] shadow-sm hover:bg-[#e6ece4]"
                    >
                      Momente öffnen
                    </button>
                    <button
                      type="button"
                      onClick={closeCustomMoment}
                      className="flex min-h-[36px] items-center gap-1 rounded-xl bg-[#3b6b4c] px-3.5 py-1 text-xs font-medium text-white shadow-sm hover:bg-[#31593f]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Schließen</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Discovered Personal Surprise Card */}
            {activeSurprise && (
              <SurpriseDiscoveryCard
                surprise={activeSurprise}
                hasLinkedMoment={Boolean(
                  activeSurprise.linkedMomentId &&
                    customMoments.some(
                      (m) => m.id === activeSurprise.linkedMomentId && m.enabled,
                    ),
                )}
                onOpenLinkedMoment={() => {
                  if (activeSurprise.linkedMomentId) {
                    const targetMomentId = activeSurprise.linkedMomentId;
                    closeSurprise();
                    openCustomMoment(targetMomentId, false);
                  }
                }}
                onClose={closeSurprise}
              />
            )}

            {/* Gentle non-intrusive surprise whisper hint */}
            {whisperSurprise &&
              !activeSurprise &&
              !activeMemory &&
              !activeCustomMoment && (
                <div className="pointer-events-auto flex w-full max-w-md items-center justify-between gap-2 rounded-2xl border border-[#c99b4d]/35 bg-[#fbf8f1] px-3.5 py-2.5 shadow-sm">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium text-[#7b6745]">
                      Ein leiser Fund im Garten
                      {extraReadyWhisperCount > 0
                        ? ` (+${extraReadyWhisperCount} weitere bereit)`
                        : ''}
                    </p>
                    <p className="truncate font-display text-sm font-semibold text-[#1f2e24]">
                      {whisperSurprise.title}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openSurprise(whisperSurprise.id, false)}
                    className="min-h-[38px] shrink-0 whitespace-nowrap rounded-xl bg-[#3b6b4c] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#31593f]"
                  >
                    Entdecken
                  </button>
                  <button
                    type="button"
                    onClick={() => dismissSurpriseWhisper(whisperSurprise.id)}
                    aria-label="Hinweis ausblenden"
                    className="flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-xl text-[#475b4e] hover:bg-[#ebe4d5]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}

            {/* Selected Plant Inspection, Watering, Seed Harvesting & Crossbreeding Card */}
            {selectedPlant && selectedSpecies && selectedStage && activeTool !== 'edit' && (
              <div className="pointer-events-auto relative z-30 flex w-[calc(100vw-1.75rem)] max-w-md landscape:max-h-[58vh] overflow-y-auto flex-col gap-2.5 rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/98 px-3.5 py-3 shadow-md backdrop-blur-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: selectedPlant.traits.petalColor }}
                      />
                      <h2 className="font-display truncate text-base font-semibold text-[#1f2e24]">
                        {selectedSpecies.name}
                      </h2>
                    </div>
                    <p className="mt-0.5 text-xs text-[#475b4e] tabular-nums">
                      <span>{GROWTH_STAGE_LABELS[selectedStage]}</span>
                      <span aria-hidden="true" className="mx-1.5">
                        ·
                      </span>
                      <span>{Math.round(selectedPlant.growthProgress * 100)}%</span>
                      <span aria-hidden="true" className="mx-1.5">
                        ·
                      </span>
                      <span
                        className={
                          moistureInfo?.status === 'overwatered'
                            ? 'font-medium text-[#2c5e8a]'
                            : moistureInfo?.status === 'ideal'
                              ? 'font-medium text-[#2f6e49]'
                              : moistureInfo?.status === 'dry'
                                ? 'font-medium text-[#9b6127]'
                                : ''
                        }
                      >
                        {moistureInfo?.label ?? 'Trocken'} ({moisturePct}%)
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#556b5d] tabular-nums">
                      {selectedPlant.traits.variantLabel
                        ? `${selectedPlant.traits.variantLabel} · `
                        : ''}
                      {formatTraitSummary(selectedPlant.traits)}
                      {moistureInfo
                        ? ` · Bedarf: ${moistureInfo.needLabel} (${Math.round(
                            moistureInfo.idealMin * 100,
                          )}–${Math.round(moistureInfo.idealMax * 100)}%)`
                        : ''}
                    </p>
                    <div className="relative mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#dfe6dc]">
                      {moistureInfo && (
                        <div
                          aria-hidden="true"
                          title={`Idealbereich ${Math.round(moistureInfo.idealMin * 100)}–${Math.round(moistureInfo.idealMax * 100)}%`}
                          className="absolute inset-y-0 border-x border-[#3b6b4c]/40 bg-[#3b6b4c]/12"
                          style={{
                            left: `${Math.round(moistureInfo.idealMin * 100)}%`,
                            width: `${Math.round((moistureInfo.idealMax - moistureInfo.idealMin) * 100)}%`,
                          }}
                        />
                      )}
                      <div
                        className={`relative h-full rounded-full transition-all duration-300 ${
                          moistureInfo?.status === 'overwatered'
                            ? 'bg-[#356ba3]'
                            : moistureInfo?.status === 'dry'
                              ? 'bg-[#c78b4a]'
                              : 'bg-[#5b9f9e]'
                        }`}
                        style={{ width: `${Math.max(4, moisturePct)}%` }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      selectPlant(null);
                      cancelCrossbreed();
                    }}
                    aria-label="Pflanzenansicht schließen"
                    className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-xl border border-[#26332b]/15 bg-white text-[#36473c] shadow-sm transition-colors hover:bg-[#e6ece4] active:scale-95"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {breedingSourcePlantId === selectedPlant.id ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[#3b6b4c]/20 bg-[#edf3eb] px-3 py-2">
                    <p className="text-xs font-medium text-[#2b4935]">
                      Tippe jetzt eine zweite blühende Blume auf der Wiese an.
                    </p>
                    <button
                      type="button"
                      onClick={cancelCrossbreed}
                      className="min-h-[36px] shrink-0 whitespace-nowrap rounded-lg border border-[#26332b]/15 bg-white px-2.5 py-1 text-xs font-medium text-[#36473c] hover:bg-[#e6ece4]"
                    >
                      Abbrechen
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => waterPlant(selectedPlant.id)}
                      className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-medium text-white transition-colors active:scale-[0.98] ${
                        moistureInfo?.isOverwatered
                          ? 'bg-[#6b8fa3] hover:bg-[#5c7d91]'
                          : 'bg-[#4d8c8b] hover:bg-[#3f7a79]'
                      }`}
                    >
                      <Droplets className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {moistureInfo?.isOverwatered ? 'Sehr nass' : 'Gießen'}
                      </span>
                    </button>

                    {selectedStage === 'bloom' && (
                      <>
                        <button
                          type="button"
                          disabled={!harvestable}
                          onClick={() => harvestPlantSeeds(selectedPlant.id)}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#3b6b4c] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#31593f] disabled:bg-[#cfd6cf] disabled:text-[#5d6b61] tabular-nums"
                        >
                          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {harvestable ? 'Samen' : `${harvestCooldownSec}s`}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => startCrossbreed(selectedPlant.id)}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#3b6b4c]/30 bg-white px-3 py-2 text-xs font-medium text-[#2f5a3e] transition-colors hover:bg-[#e6ece4] active:scale-[0.98]"
                        >
                          <GitMerge className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Kreuzen</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Selected Decoration Editor Card */}
            {activeTool === 'edit' && selectedDecoration && selectedDecorationDef && (
              <div className="pointer-events-auto relative z-30 flex w-[calc(100vw-1.75rem)] max-w-md landscape:max-h-[58vh] overflow-y-auto flex-col gap-2.5 rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/98 px-3.5 py-3 shadow-md backdrop-blur-sm">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#1f2e24]">
                      {selectedDecorationDef.name}
                    </h2>
                    <p className="text-xs text-[#475b4e]">
                      {movingDecorationId === selectedDecoration.id
                        ? 'Tippe auf eine freie Wiesenstelle zum Versetzen'
                        : 'Drehen, verschieben oder zurück in den Beutel legen'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectDecoration(null)}
                    aria-label="Auswahl schließen"
                    className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-xl border border-[#26332b]/15 bg-white text-[#36473c] shadow-sm transition-colors hover:bg-[#e6ece4] active:scale-95"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      rotateDecoration(selectedDecoration.id, -Math.PI / 4)
                    }
                    aria-label="Links drehen"
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-[#26332b]/12 bg-white px-2.5 py-2 text-xs font-medium text-[#26332b] transition-colors hover:bg-[#e6ece4]"
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>-45°</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      rotateDecoration(selectedDecoration.id, Math.PI / 4)
                    }
                    aria-label="Rechts drehen"
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-[#26332b]/12 bg-white px-2.5 py-2 text-xs font-medium text-[#26332b] transition-colors hover:bg-[#e6ece4]"
                  >
                    <RotateCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>+45°</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setMovingDecorationId(
                        movingDecorationId === selectedDecoration.id
                          ? null
                          : selectedDecoration.id,
                      )
                    }
                    className={`flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-2 text-xs font-medium transition-colors ${
                      movingDecorationId === selectedDecoration.id
                        ? 'bg-[#3b6b4c] text-white'
                        : 'border border-[#26332b]/12 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                    }`}
                  >
                    <Move className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Versetzen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => storeDecorationToInventory(selectedDecoration.id)}
                    aria-label="Einpacken"
                    title="Zurück in den Beutel"
                    className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[#26332b]/12 bg-white px-2.5 py-2 text-xs font-medium text-[#6c483d] transition-colors hover:bg-[#f2e5e0]"
                  >
                    <Archive className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}

            {/* Garden House Interior Customizer Card */}
            {playerInsideGardenHouse && houseCustomizerOpen && (
              <div className="pointer-events-auto relative z-30 flex w-[calc(100vw-1.75rem)] max-w-md flex-col gap-2.5 rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/98 p-3.5 shadow-lg">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#1f2e24]">
                      Gartenhaus gestalten
                    </h2>
                    <p className="text-[11px] text-[#4a5d51]">
                      Wähle Wandton, Teppich und Lichtstimmung für dein Zuhause
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closeHouseCustomizer}
                    aria-label="Gestaltung schließen"
                    className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-xl border border-[#26332b]/15 bg-white text-[#36473c] shadow-sm transition-colors hover:bg-[#e6ece4] active:scale-95"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div>
                  <p className="mb-1 text-[11px] font-medium text-[#4a5d51]">
                    Wandfarbe & Holzton
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {(
                      [
                        ['warm-oak', 'Eiche'],
                        ['sage-cottage', 'Salbei'],
                        ['cream-linen', 'Creme'],
                        ['lavender-dusk', 'Lavendel'],
                      ] as Array<[HouseWallTheme, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => updateHouseInterior({ wallTheme: id })}
                        className={`min-h-[34px] rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                          houseInterior.wallTheme === id
                            ? 'bg-[#3b6b4c] text-white'
                            : 'border border-[#26332b]/12 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1 text-[11px] font-medium text-[#4a5d51]">
                    Teppiche (Erdgeschoss & Dachboden)
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {(
                      [
                        ['cream-woven', 'Natur'],
                        ['rose-meadow', 'Rosa'],
                        ['moss-braid', 'Moos'],
                        ['starry-navy', 'Abendblau'],
                      ] as Array<[HouseRugStyle, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => updateHouseInterior({ rugStyle: id })}
                        className={`min-h-[34px] rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                          houseInterior.rugStyle === id
                            ? 'bg-[#3b6b4c] text-white'
                            : 'border border-[#26332b]/12 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {(
                      [
                        ['candle', 'Kerzenschein'],
                        ['golden', 'Goldlicht'],
                        ['moonlight', 'Mondschein'],
                      ] as Array<[HouseLightingWarmth, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => updateHouseInterior({ lightingWarmth: id })}
                        className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          houseInterior.lightingWarmth === id
                            ? 'bg-[#3b6b4c] text-white'
                            : 'border border-[#26332b]/12 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateHouseInterior({
                          extraFairyLights: !houseInterior.extraFairyLights,
                        })
                      }
                      className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        houseInterior.extraFairyLights
                          ? 'bg-[#3b6b4c] text-white'
                          : 'border border-[#26332b]/12 bg-white text-[#26332b]'
                      }`}
                    >
                      Lichterketten
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateHouseInterior({
                          freshBouquets: !houseInterior.freshBouquets,
                        })
                      }
                      className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        houseInterior.freshBouquets
                          ? 'bg-[#3b6b4c] text-white'
                          : 'border border-[#26332b]/12 bg-white text-[#26332b]'
                      }`}
                    >
                      Blumensträuße
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Serene Sitting & Sleeping Card (with Skip-Night option when in bed) */}
            {characterPose !== 'stand' &&
              !activeMemory &&
              !activeCustomMoment &&
              !activeSurprise && (
                <div className="pointer-events-auto relative z-30 flex w-[calc(100vw-1.75rem)] max-w-md flex-col gap-2.5 rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/98 px-3.5 py-3 shadow-md backdrop-blur-sm">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e7efe4] text-[#3b6b4c]">
                        {characterPose === 'sleep' ? (
                          <Moon className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Sun className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>
                      <div>
                        <h2 className="font-display text-sm font-semibold text-[#1f2e24] sm:text-base">
                          {characterPose === 'sleep'
                            ? 'Im warmen Holzbett'
                            : 'Gemütlich hingesetzt'}
                        </h2>
                        <p className="text-[11px] text-[#4a5d51]">
                          {characterPose === 'sleep'
                            ? 'Schlaf bis zum Morgen – deine Pflanzen wachsen sanft über Nacht.'
                            : `Du ruhst dich auf ${activePoseTargetLabel ?? 'einem gemütlichen Platz'} aus.`}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {characterPose === 'sleep' && (
                      <button
                        type="button"
                        onClick={sleepThroughNight}
                        className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#3b6b4c] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#31593f] active:scale-[0.98]"
                      >
                        <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Nacht überspringen</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={standUpOrWakeUp}
                      className={`flex min-h-[42px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-medium transition-colors active:scale-[0.98] ${
                        characterPose === 'sleep'
                          ? 'border border-[#26332b]/15 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                          : 'bg-[#3b6b4c] text-white hover:bg-[#31593f]'
                      }`}
                    >
                      <span>
                        {characterPose === 'sleep' ? 'Aufwachen' : 'Aufstehen'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

            {/* Garden House Indoor Floor & Customizer Bar */}
            {playerInsideGardenHouse &&
              characterPose === 'stand' &&
              !houseCustomizerOpen &&
              !selectedPlant &&
              !selectedDecoration &&
              !activeMemory &&
              !activeCustomMoment &&
              !activeSurprise && (
                <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-[#26332b]/12 bg-[#f6f4ee]/95 px-2.5 py-1 shadow-sm">
                  <Home className="h-3.5 w-3.5 text-[#3b6b4c]" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() =>
                      setGardenHouseFloor(
                        gardenHouseFloor === 'attic' ? 'ground' : 'attic',
                      )
                    }
                    className="min-h-[32px] whitespace-nowrap rounded-lg bg-[#e6ece4] px-2.5 py-1 text-xs font-medium text-[#1f2e24] transition-colors hover:bg-[#d7e3d6]"
                  >
                    {gardenHouseFloor === 'attic'
                      ? 'Zum Erdgeschoss'
                      : 'Zum Dachboden'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openHouseCustomizer()}
                    className="flex min-h-[32px] items-center gap-1 whitespace-nowrap rounded-lg bg-[#3b6b4c] px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-[#31593f]"
                  >
                    <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Gestalten</span>
                  </button>
                </div>
              )}

            {/* Inspected World Feature Lore Card */}
            {inspectedFeature &&
              !activeMemory &&
              !activeCustomMoment &&
              !activeSurprise &&
              !journalOpen &&
              !teleportMapOpen &&
              !telescopeModalOpen && (
                <div className="pointer-events-auto relative z-30 flex w-[calc(100vw-1.75rem)] max-w-md flex-col gap-2 rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/98 px-4 py-3 shadow-md">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-1.5">
                        <span className="inline-block rounded-md bg-[#e5eee3] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#2d583d]">
                          {inspectedFeature.loreTag}
                        </span>
                        {totalSecretFeatures > 0 &&
                          discoveredSecretFeatures.includes(inspectedFeature.id) && (
                            <span className="text-[11px] font-medium text-[#5c6f62]">
                              Geheimnisse: {discoveredSecretFeatures.length}/{totalSecretFeatures}
                            </span>
                          )}
                      </div>
                      <h2 className="font-display text-sm font-semibold text-[#1f2e24] sm:text-base">
                        {inspectedFeature.title}
                      </h2>
                      <p className="text-[11px] font-medium text-[#54685a]">
                        {inspectedFeature.subtitle}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={closeInspectedFeature}
                      aria-label="Hinweis schließen"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#26332b]/12 bg-white text-[#36473c] transition-colors hover:bg-[#e6ece4]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed text-[#2c3c31]">
                    {inspectedFeature.body}
                  </p>
                </div>
              )}

            {/* Carried World Item Bar */}
            {heldWorldItem &&
              characterPose === 'stand' &&
              !activeMemory &&
              !activeCustomMoment &&
              !activeSurprise && (
                <div className="pointer-events-auto flex w-[calc(100vw-1.75rem)] max-w-md items-center justify-between gap-2.5 rounded-xl border border-[#3b6b4c]/25 bg-[#f6f4ee]/95 px-3 py-2 shadow-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#1f2e24]">
                      In der Hand: {heldWorldItem.title}
                    </p>
                    <p className="truncate text-[11px] text-[#4f6456]">
                      Leuchte auf einen Ablage-Ring oder stelle es direkt ab.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={dropHeldWorldItemAtCharacter}
                    className="min-h-[36px] shrink-0 whitespace-nowrap rounded-lg bg-[#3b6b4c] px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-[#31593f] active:scale-[0.98]"
                  >
                    Abstellen
                  </button>
                </div>
              )}

            {/* Carried Paper Boat Bar */}
            {heldPaperBoat &&
              characterPose === 'stand' &&
              !activeMemory &&
              !activeCustomMoment &&
              !activeSurprise && (
                <div className="pointer-events-auto flex w-[calc(100vw-1.75rem)] max-w-md items-center justify-between gap-2.5 rounded-xl border border-[#3b6b4c]/25 bg-[#f6f4ee]/95 px-3 py-2 shadow-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#1f2e24]">
                      In der Hand: {heldPaperBoat.title}
                    </p>
                    <p className="truncate text-[11px] text-[#4f6456]">
                      Klicke auf eine Wasserstelle (Bach, Becken oder Quelle) oder drücke E am Ufer.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={launchHeldPaperBoatNearCharacter}
                    className="min-h-[36px] shrink-0 whitespace-nowrap rounded-lg bg-[#3b6b4c] px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-[#31593f] active:scale-[0.98]"
                  >
                    Ins Wasser setzen
                  </button>
                </div>
              )}

            {/* Fold Extra Paper Boat Chip in Whispering Brook once discovered */}
            {canFoldExtraPaperBoat &&
              characterPose === 'stand' &&
              !activeMemory &&
              !activeCustomMoment &&
              !activeSurprise && (
                <button
                  type="button"
                  onClick={foldExtraPaperBoat}
                  className="pointer-events-auto flex items-center gap-2 rounded-xl border border-[#26332b]/15 bg-[#f6f4ee]/95 px-3 py-1.5 text-xs font-medium text-[#1f2e24] shadow-sm transition-colors hover:bg-[#e6ece4] active:scale-[0.98]"
                >
                  <span>Weiteres Papierboot falten</span>
                  <span className="text-[#556b5d]">({activePaperBoatIds.length}/3)</span>
                </button>
              )}

            {/* Contextual Proximity Interaction Chip (PC [E] / Click) */}
            {nearbyTarget && !activeMemory && !activeCustomMoment && !activeSurprise && (
              <button
                type="button"
                onClick={() => triggerNearestCharacterInteraction()}
                className="pointer-events-auto hidden items-center gap-2 rounded-xl border border-[#3b6b4c]/25 bg-[#f6f4ee]/95 px-3 py-1.5 text-xs font-medium text-[#1f2e24] shadow-sm transition-colors hover:bg-[#e6ece4] active:scale-[0.98] md:flex"
              >
                <span className="flex h-5 min-w-[20px] items-center justify-center rounded-md border border-[#26332b]/20 bg-white px-1 font-mono text-[11px] font-semibold text-[#2b5239]">
                  E
                </span>
                <span>{nearbyTarget.actionLabel}</span>
                <span className="text-[#556b5d]">· {nearbyTarget.title}</span>
              </button>
            )}

            {/* Active Serene Garden Activity Banner */}
            {activeGardenActivity !== 'none' && (
              <div className="pointer-events-auto flex w-full max-w-md flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#26332b]/12 bg-[#f6f4ee]/95 px-3.5 py-2.5 shadow-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-display text-sm font-semibold text-[#1f2e24]">
                    {activeGardenActivity === 'pond-relax'
                      ? 'Am Gartenteich entspannen'
                      : activeGardenActivity === 'picnic'
                        ? 'Picknick auf der Wiese'
                        : 'Sternenhimmel beobachten'}
                  </p>
                  <p className="text-[11px] text-[#4a5d51]">
                    {activeGardenActivity === 'pond-relax'
                      ? 'Kois ziehen leise Bahnen zwischen den Seerosen.'
                      : activeGardenActivity === 'picnic'
                        ? 'Warmer Tee und frische Beeren in der Sonne.'
                        : 'Schau in den ruhigen Himmel über deinem Garten.'}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {activeGardenActivity === 'stargaze' && timeOfDay !== 'night' && (
                    <button
                      type="button"
                      onClick={() => setTimeOfDay('night')}
                      className="min-h-[36px] whitespace-nowrap rounded-xl border border-[#3b6b4c]/30 bg-white px-2.5 py-1 text-xs font-medium text-[#2f5a3e] hover:bg-[#e6ece4]"
                    >
                      Nachthimmel
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={stopGardenActivity}
                    className="min-h-[36px] whitespace-nowrap rounded-xl bg-[#3b6b4c] px-3 py-1 text-xs font-medium text-white hover:bg-[#31593f]"
                  >
                    Weitergehen
                  </button>
                </div>
              </div>
            )}

            {/* Contextual Strip */}
            {activeTool === 'explore' && !selectedPlant && (
              <div
                role="group"
                aria-label="Kameraansichten"
                className="pointer-events-auto flex max-w-[94vw] items-center gap-1 overflow-x-auto rounded-xl border border-[#26332b]/10 bg-[#f6f4ee]/92 p-1 shadow-sm"
              >
                <button
                  type="button"
                  onClick={() => setCameraMode('character')}
                  className={`flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    cameraMode === 'character'
                      ? 'bg-[#3b6b4c] text-white'
                      : 'text-[#36473c] hover:bg-[#e6ece4]'
                  }`}
                >
                  <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Spielfigur</span>
                </button>
                <span aria-hidden="true" className="h-4 w-px bg-[#26332b]/12" />
                {(currentArea === 'first-meadow'
                  ? PRESET_ORDER
                  : (['overview', 'meadow'] as CameraPresetId[])
                ).map((presetId) => {
                  const isActive =
                    cameraMode === 'free' && activeCameraPreset === presetId;
                  return (
                    <button
                      key={presetId}
                      type="button"
                      onClick={() => focusCameraPreset(presetId)}
                      className={`min-h-[36px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                        isActive
                          ? 'bg-[#3b6b4c] text-white'
                          : 'text-[#36473c] hover:bg-[#e6ece4]'
                      }`}
                    >
                      {CAMERA_PRESETS[presetId].label}
                    </button>
                  );
                })}
                <span aria-hidden="true" className="h-4 w-px bg-[#26332b]/12" />
                <button
                  type="button"
                  onClick={() => startGardenActivity('stargaze')}
                  className={`flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    activeGardenActivity === 'stargaze'
                      ? 'bg-[#3b6b4c] text-white'
                      : 'text-[#36473c] hover:bg-[#e6ece4]'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Sterne</span>
                </button>
                {firstOwnedConsumable && firstOwnedConsumable.consumable && !herbEffect && (
                  <>
                    <span aria-hidden="true" className="h-4 w-px bg-[#26332b]/12" />
                    <button
                      type="button"
                      onClick={() => consumeHerbalItem(firstOwnedConsumable.id)}
                      title={firstOwnedConsumable.consumable.effectLabel}
                      className="flex min-h-[36px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#e9e3f0] px-2.5 py-1 text-xs font-medium text-[#4e3b63] transition-colors hover:bg-[#dfd6ea]"
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {firstOwnedConsumable.consumable.actionLabel} (
                        {inventory[firstOwnedConsumable.outputInventoryKey] ?? 0})
                      </span>
                    </button>
                  </>
                )}
              </div>
            )}

            {activeTool === 'plant' && (
              <div
                role="group"
                aria-label="Samenauswahl"
                className="pointer-events-auto flex max-w-[94vw] items-center gap-1 overflow-x-auto rounded-xl border border-[#26332b]/10 bg-[#f6f4ee]/95 p-1 shadow-sm"
              >
                {bredSeeds.map((packet) => {
                  const isSelected = selectedBredSeedId === packet.id;
                  return (
                    <button
                      key={packet.id}
                      type="button"
                      onClick={() => setSelectedBredSeedId(packet.id)}
                      className={`flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                        isSelected
                          ? 'bg-[#3b6b4c] text-white'
                          : 'text-[#26332b] hover:bg-[#e6ece4]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: packet.traits.petalColor }}
                      />
                      <span>{packet.label}</span>
                      <span className="opacity-80">({packet.count})</span>
                    </button>
                  );
                })}

                {PLANT_SPECIES_LIST.map((species) => {
                  const count = inventory[getSeedInventoryKey(species.id)] ?? 0;
                  const discovered = gardenSave.discoveredSpeciesIds.includes(species.id);
                  if (count <= 0 && !species.isStarter && !discovered) return null;
                  const isSelected =
                    !selectedBredSeedId && selectedSeedSpeciesId === species.id;
                  return (
                    <button
                      key={species.id}
                      type="button"
                      disabled={count <= 0}
                      onClick={() => setSelectedSeedSpeciesId(species.id)}
                      className={`flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                        isSelected
                          ? 'bg-[#3b6b4c] text-white'
                          : count > 0
                            ? 'text-[#26332b] hover:bg-[#e6ece4]'
                            : 'text-[#8b988e] opacity-60'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: species.defaultTraits.petalColor }}
                      />
                      <span>{species.name}</span>
                      <span className="opacity-80">({count})</span>
                    </button>
                  );
                })}
              </div>
            )}

            {activeTool === 'water' && !selectedPlant && (
              <div className="pointer-events-auto rounded-xl border border-[#26332b]/10 bg-[#f6f4ee]/92 px-3.5 py-1.5 text-xs font-medium text-[#3b5243] shadow-sm">
                Tippe auf eine Pflanze auf der Wiese, um sie zu gießen
              </div>
            )}

            {activeTool === 'edit' && !selectedDecoration && (
              <div
                role="group"
                aria-label="Dekorationsauswahl"
                className="pointer-events-auto flex max-w-[94vw] items-center gap-1 overflow-x-auto rounded-xl border border-[#26332b]/10 bg-[#f6f4ee]/95 p-1 shadow-sm"
              >
                {DECORATION_LIST.map((deco) => {
                  const count = inventory[getDecorationInventoryKey(deco.id)] ?? 0;
                  if (deco.workbenchCraftedOnly && count <= 0) return null;
                  const isSelected = selectedDecorationItemId === deco.id;
                  return (
                    <button
                      key={deco.id}
                      type="button"
                      disabled={count <= 0}
                      onClick={() => setSelectedDecorationItemId(deco.id)}
                      className={`flex min-h-[40px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                        isSelected
                          ? 'bg-[#3b6b4c] text-white'
                          : count > 0
                            ? 'text-[#26332b] hover:bg-[#e6ece4]'
                            : 'text-[#8b988e] opacity-60'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-sm border border-black/15"
                        style={{ backgroundColor: deco.swatchColor }}
                      />
                      <span>{deco.name}</span>
                      <span className="opacity-80">({count})</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Primary 4-Tool Thumb Bar */}
            <div className="pointer-events-auto flex max-w-[96vw] items-center gap-1 rounded-2xl border border-[#26332b]/10 bg-[#f6f4ee]/95 p-1.5 shadow-sm">
              <div role="group" aria-label="Werkzeuge" className="flex items-center gap-1">
                {TOOL_ITEMS.map(({ id, label, Icon }) => {
                  const isActive = activeTool === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveTool(id)}
                      className={`flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-medium transition-colors active:scale-[0.98] sm:px-4 sm:text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b6b4c] ${
                        isActive
                          ? 'bg-[#3b6b4c] text-white'
                          : 'text-[#26332b] hover:bg-[#e6ece4]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      <TouchControlsOverlay />
      <PhotoModeOverlay />
      <VanessaWelcomeCard />
      <GardenJournalModal />
      <TeleportMapModal />
      <StarTelescopeModal />
      <TeleportTransitionOverlay />
      <NewGardenDialog />
      <LandscapeOrientationPrompt />
    </>
  );
}
