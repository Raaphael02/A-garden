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
import type { AreaId } from '../storage/saveSchema';
import type { GardenAreaDefinition } from '../world/areasCatalog';
import {
  beginAreaSwitchRecord,
  discardAreaSwitchRecord,
  markAreaSwitchApplied,
  noteSwitchPhase,
} from '../perf/areaSwitch';
import { prepareAreaResources } from '../world/areaPrepare';
import { loadExpandedAreasModule, useLoadingStore } from './loadingStore';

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


/**
 * Weltwechsel mit Ladeansicht: switchArea/unlockArea wechseln das
 * Gebiet nicht mehr synchron (das zeigte die neue Welt halb aufgebaut
 * bzw. ohne Kulisse, solange der ExpandedAreasScenery-Chunk noch lud,
 * und blockierte den ersten Paint der Übergangsansicht). Stattdessen:
 * 1. Übergangsansicht anzeigen und Paint abwarten (vorherige Welt
 *    bleibt bis dahin sichtbar bzw. verdeckt),
 * 2. Weltmodul des Zielgebiets laden (Suspense zeigt nie leer),
 * 3. erst dann den Wechsel mit exakt denselben Zustands-/Save-Werten
 *    anwenden wie zuvor.
 * Die Freigabe der Ansicht (Frames der neuen Welt) übernimmt der
 * Loading-Controller. Spielstand und Mechaniken bleiben unverändert:
 * Solange der Wechsel aussteht, ist noch nichts persistiert.
 */
let pendingAreaSwitchToken = 0;
let pendingAreaSwitchTarget: AreaId | null = null;

type AreaSliceKeys =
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
  | 'teleportToWaypoint';
type AreaSliceCreator = GameStateSlice<Pick<GameState, AreaSliceKeys>>;
type AreaSliceSet = Parameters<AreaSliceCreator>[0];
type AreaSliceGet = Parameters<AreaSliceCreator>[1];

function afterNextPaint(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'undefined') {
      setTimeout(resolve, 0);
      return;
    }
    requestAnimationFrame(() => {
      requestAnimationFrame(() => resolve());
    });
  });
}

/** Wendet den Gebietswechsel an (identische Werte wie vor dem Lade-Pass). */
function applyAreaSwitch(
  set: AreaSliceSet,
  get: AreaSliceGet,
  areaId: AreaId,
  fromPortalAreaId: AreaId | undefined,
  areaDef: GardenAreaDefinition,
  mode: 'switch' | 'unlock',
): void {
  const state = get();
  // Freischaltkosten erst beim Anwenden abbuchen; während der
  // Ladeansicht ist die Eingabe verdeckt, der Bestand also gleich.
  let nextInv: Record<string, number> | null = null;
  if (mode === 'unlock') {
    const evaluation = evaluateAreaUnlock(areaDef, state.gardenSave);
    nextInv = { ...state.gardenSave.inventory };
    for (const item of evaluation.costEntries) {
      const key = getResourceInventoryKey(item.resId);
      nextInv[key] = Math.max(0, (nextInv[key] ?? 0) - item.cost);
    }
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
      actionFeedback:
        mode === 'unlock'
          ? `${areaDef.name} freigeschaltet!`
          : `${areaDef.name} betreten`,
      recenterCameraNonce:
        prev.cameraMode === 'character'
          ? prev.recenterCameraNonce + 1
          : prev.recenterCameraNonce,
      teleportSnapNonce: prev.teleportSnapNonce + 1,
      gardenSave: {
        ...prev.gardenSave,
        lastSavedArea: areaId,
        ...(mode === 'unlock'
          ? {
              unlockedAreas: [...prev.gardenSave.unlockedAreas, areaId],
              inventory: nextInv ?? prev.gardenSave.inventory,
            }
          : {}),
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
}

/**
 * Plant einen Weltwechsel hinter der Ladeansicht. Gibt true zurück,
 * wenn der Wechsel angenommen wurde (auch wenn er noch aussteht –
 * Portal-Checks rufen switchArea jeden Frame, solange die Figur in
 * der Portalzone steht; der Guard verhindert Doppelwechsel).
 */
function scheduleAreaSwitch(
  set: AreaSliceSet,
  get: AreaSliceGet,
  areaId: AreaId,
  fromPortalAreaId: AreaId | undefined,
  areaDef: GardenAreaDefinition,
  mode: 'switch' | 'unlock',
): boolean {
  if (pendingAreaSwitchTarget === areaId) return true;
  if (pendingAreaSwitchTarget !== null) return false;

  const token = ++pendingAreaSwitchToken;
  pendingAreaSwitchTarget = areaId;
  const loading = useLoadingStore.getState();
  loading.beginFlow('area', areaDef.shortName);
  // Phasen-Messung (Perf-Pass 4, Paket A): Erstbesuch der Sitzung
  // vs. Wiederbesuch + Zeiten je Phase fürs Perf-Overlay.
  const visitedEver = get().gardenSave.visitedAreaIds;
  const record = beginAreaSwitchRecord(
    areaId,
    mode,
    visitedEver ? !visitedEver.includes(areaId) : null,
  );

  void (async () => {
    const veilStart = performance.now();
    await afterNextPaint();
    if (token !== pendingAreaSwitchToken) return;
    record.veilMs = performance.now() - veilStart;
    noteSwitchPhase('veilDone');
    loading.complete('veil');
    const moduleStart = performance.now();
    try {
      if (areaId !== 'first-meadow') {
        await loadExpandedAreasModule();
      }
    } catch {
      if (token !== pendingAreaSwitchToken) return;
      pendingAreaSwitchTarget = null;
      discardAreaSwitchRecord();
      loading.fail(
        `Die Kulisse von ${areaDef.shortName} konnte nicht geladen werden. Du bleibst in deiner bisherigen Welt. Prüfe deine Verbindung und versuche es erneut.`,
        () => {
          if (mode === 'unlock') {
            get().unlockArea(areaId, fromPortalAreaId);
          } else {
            get().switchArea(areaId, fromPortalAreaId);
          }
        },
      );
      return;
    }
    if (token !== pendingAreaSwitchToken) return;
    record.moduleMs = performance.now() - moduleStart;
    noteSwitchPhase('moduleDone');
    loading.complete('world-module');
    // Prepare-Phase: fehlende Texturen/Terrain gesliced hinter dem
    // Veil erzeugen, bevor die Welt wechselt (areaPrepare.ts).
    // Vorher bezahlte der Mount-Commit sie synchron (Erstbesuch-
    // Freeze). Abbruch nur durch einen neueren Wechsel/Teleport.
    const prepared = await prepareAreaResources(areaId, {
      isCancelled: () => token !== pendingAreaSwitchToken,
      onDetail: (detail) => {
        if (token === pendingAreaSwitchToken) {
          loading.setPhaseDetail(detail);
        }
      },
    });
    if (token !== pendingAreaSwitchToken || prepared.cancelled) return;
    record.textureMs = prepared.textureMs;
    record.terrainMs = prepared.terrainMs;
    record.textureKindsGenerated = [
      ...prepared.textureKindsGenerated,
      ...prepared.buildingKindsGenerated,
    ];
    noteSwitchPhase('prepareDone');
    loading.complete('prepare');
    pendingAreaSwitchTarget = null;
    markAreaSwitchApplied();
    applyAreaSwitch(set, get, areaId, fromPortalAreaId, areaDef, mode);
    loading.complete('scene-applied');
  })();

  return true;
}

/** Bricht einen ausstehenden Weltwechsel ab (z. B. Teleport gewinnt). */
function cancelPendingAreaSwitch(): void {
  pendingAreaSwitchToken += 1;
  pendingAreaSwitchTarget = null;
}

export const createAreaSlice: AreaSliceCreator = (set, get) => ({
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
    if (state.currentArea === areaId && pendingAreaSwitchTarget === null) {
      return true;
    }
    // Wechsel hinter der Ladeansicht anwenden (siehe scheduleAreaSwitch).
    return scheduleAreaSwitch(
      set,
      get,
      areaId,
      fromPortalAreaId,
      areaDef,
      'switch',
    );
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

    // Freischaltung + Wechsel hinter der Ladeansicht anwenden; die
    // Kosten werden erst beim Anwenden abgebucht (applyAreaSwitch).
    return scheduleAreaSwitch(
      set,
      get,
      areaId,
      fromPortalAreaId,
      areaDef,
      'unlock',
    );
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

    // Ein ausstehender Weltwechsel darf den Teleport nicht später
    // überschreiben.
    cancelPendingAreaSwitch();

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

    // Prepare-Phase wie beim Weltwechsel (Perf-Pass 4, Paket A):
    // Fehlende Texturen/Terrain des Zielgebiets gesliced hinter dem
    // Veil erzeugen, statt sie im Apply-Commit synchron zu bezahlen.
    // Die bisherige Mindest-Ausblendzeit (230 ms) bleibt; der
    // Loading-Controller führt den Flow (beginFlow bei fading-out)
    // und gibt erst nach Batch/Compile/Frames frei.
    const visitedEver = state.gardenSave.visitedAreaIds;
    const record = beginAreaSwitchRecord(
      waypoint.areaId,
      'teleport',
      visitedEver ? !visitedEver.includes(waypoint.areaId) : null,
    );
    const teleportToken = ++pendingAreaSwitchToken;
    // Wie beim Weltwechsel: Ziel blockieren, damit ein paralleler
    // switchArea (HUD) den Teleport nicht halb abbricht und die
    // Transition in fading-out hängen bleibt.
    pendingAreaSwitchTarget = waypoint.areaId;
    const loading = useLoadingStore.getState();
    void (async () => {
      const [prepared] = await Promise.all([
        prepareAreaResources(waypoint.areaId, {
          isCancelled: () => teleportToken !== pendingAreaSwitchToken,
          onDetail: (detail) => {
            if (teleportToken === pendingAreaSwitchToken) {
              loading.setPhaseDetail(detail);
            }
          },
        }),
        new Promise((resolve) => {
          teleportOutTimer = window.setTimeout(resolve, 230);
        }),
      ]);
      teleportOutTimer = null;
      if (teleportToken !== pendingAreaSwitchToken || prepared.cancelled) {
        return;
      }
      pendingAreaSwitchTarget = null;
      record.textureMs = prepared.textureMs;
      record.terrainMs = prepared.terrainMs;
      record.textureKindsGenerated = [
        ...prepared.textureKindsGenerated,
        ...prepared.buildingKindsGenerated,
      ];
      noteSwitchPhase('prepareDone');
      loading.complete('prepare');
      markAreaSwitchApplied();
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
    })();

    return true;
  },
});
