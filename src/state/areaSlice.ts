import { getResourceInventoryKey } from '../inventory/inventoryCatalog';
import { resetCharacterToAreaSpawn, teleportCharacterToPose } from '../character/characterState';
import { playGentleSurpriseSound } from '../audio/gentleSounds';
import { evaluateAreaUnlock, GARDEN_AREAS_MAP } from '../world/areasCatalog';
import { getWaypointById, resolveSafeTeleportPose } from '../world/teleportCatalog';
import {
  getPaperBoatSpec,
  placePaperBoatInWaterRuntime,
  resolveBoatWaterPlacement,
} from '../world/props/paperBoatState';
import type {
  GameState,
  GameStateSlice,
} from './gameStateTypes';

/** Bereiche und Schnellreise (Teleport). */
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

let teleportOutTimer: number | null = null;
let teleportInTimer: number | null = null;

export const createAreaSlice: GameStateSlice<
  Pick<
    GameState,
  | 'currentArea'
  | 'teleportSnapNonce'
  | 'teleportMapOpen'
  | 'teleportSelectedArea'
  | 'teleportTransition'
  | 'switchArea'
  | 'unlockArea'
  | 'openTeleportMap'
  | 'closeTeleportMap'
  | 'setTeleportSelectedArea'
  | 'teleportToWaypoint'
  >
> = (set, get) => ({
  currentArea: 'first-meadow',
  teleportSnapNonce: 0,
  teleportMapOpen: false,
  teleportSelectedArea: 'first-meadow',
  teleportTransition: null,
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
});
