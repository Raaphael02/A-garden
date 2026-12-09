import { advanceAllPlants } from '../growth/growthEngine';
import { ensureStarterGardenInitialized } from '../growth/starterGarden';
import { clearCameraPose } from '../storage/localSettingsStorage';
import { loadPreResetBackup, saveGardenSave, savePreResetBackup } from '../storage/indexedDbStorage';
import { resetCharacterToAreaSpawn } from '../character/characterState';
import { createDefaultGardenSaveData, type GardenSaveData } from '../storage/saveSchema';
import {
  clearLegacyEasterEggIds,
  loadLegacyEasterEggIds,
  mergeDiscoveredIds,
} from '../storage/secretDiscovery';
import { restorePaperBoatRuntimes } from '../world/props/paperBoatState';
import {
  advanceWaterLevelOffset,
  setCurrentWaterLevelOffset,
} from '../world/waterLevel';
import {
  MAX_PET_COMPANIONS,
  sanitizePetCompanionReferences,
} from '../storage/personalContentSchema';
import type {
  GameState,
  GameStateSlice,
} from './gameStateTypes';

/** Spielstand: Laden, Sichern, Backup und Neustart. */
export const createSaveSlice: GameStateSlice<
  Pick<
    GameState,
  | 'gardenSave'
  | 'storageReady'
  | 'saveRevision'
  | 'lastSavedAt'
  | 'lastGrowthTickAt'
  | 'newGardenModalOpen'
  | 'preResetBackupInfo'
  | 'openNewGardenModal'
  | 'closeNewGardenModal'
  | 'refreshPreResetBackupStatus'
  | 'startNewGardenForVanessa'
  | 'restorePreResetGarden'
  | 'dismissWelcomeIntro'
  | 'hydrateGardenSave'
  | 'updateGardenSave'
  | 'markGardenSaved'
  | 'importGardenBackup'
  >
> = (set, get) => ({
  gardenSave: createDefaultGardenSaveData(),
  storageReady: false,
  saveRevision: 0,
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
    clearLegacyEasterEggIds();
    resetCharacterToAreaSpawn('first-meadow');
    const freshBoats = restorePaperBoatRuntimes(freshSave.paperBoats);
    setCurrentWaterLevelOffset(freshSave.waterLevel?.offset ?? 0);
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
      discoveredSecretFeatures: [],
      dismissedWhisperIds: [],
      selectedBredSeedId: null,
      journalOpen: false,
      newGardenModalOpen: false,
      gardenHouseDoorOpen: false,
      playerInsideGardenHouse: false,
      gardenHouseFloor: 'ground',
      houseCustomizerOpen: false,
      preResetBackupInfo: snapshotInfo,
      heldPaperBoatId: freshBoats.heldBoatId,
      activePaperBoatIds: freshBoats.activeBoatIds,
      actionFeedback: 'Ein neuer Garten für Vanessa ist bereit',
      lastGrowthTickAt: now,
      lastSavedAt: now,
      gardenSave: freshSave,
      saveRevision: prev.saveRevision + 1,
    }));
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
    const restoredBoats = restorePaperBoatRuntimes(restored.paperBoats);
    const restoredWaterOffset = advanceWaterLevelOffset(
      restored.waterLevel?.offset ?? 0,
      restored.waterLevel?.updatedAt ?? restored.updatedAt,
      now,
      get().weatherMode,
      get().timeOfDay,
    );
    restored.waterLevel = { offset: restoredWaterOffset, updatedAt: now };
    setCurrentWaterLevelOffset(restoredWaterOffset);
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
      discoveredSecretFeatures: restored.discoveredSecretFeatureIds ?? [],
      dismissedWhisperIds: [],
      selectedBredSeedId: null,
      journalOpen: false,
      newGardenModalOpen: false,
      heldPaperBoatId: restoredBoats.heldBoatId,
      activePaperBoatIds: restoredBoats.activeBoatIds,
      actionFeedback: 'Vorheriger Spielstand wiederhergestellt',
      lastGrowthTickAt: now,
      lastSavedAt: now,
      gardenSave: restored,
      saveRevision: prev.saveRevision + 1,
    }));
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
  hydrateGardenSave: (rawLoaded) => {
    const now = Date.now();
    const seeded = ensureStarterGardenInitialized(rawLoaded, now);
    const offlineSummary = advanceAllPlants(
      seeded.plants,
      seeded.updatedAt,
      now,
      get().weatherMode,
    );
    // Easter Eggs aus dem alten localStorage-Key in den Spielstand
    // übernehmen (idempotent; Key wird danach entfernt).
    const legacyEggIds = loadLegacyEasterEggIds();
    const mergedEggIds = mergeDiscoveredIds(
      seeded.discoveredEasterEggIds,
      legacyEggIds,
    );
    const eggsMigrated =
      mergedEggIds.length !== (seeded.discoveredEasterEggIds?.length ?? 0);
    if (legacyEggIds.length > 0) clearLegacyEasterEggIds();

    const hydratedWaterOffset = advanceWaterLevelOffset(
      seeded.waterLevel?.offset ?? 0,
      seeded.waterLevel?.updatedAt ?? seeded.updatedAt,
      now,
      get().weatherMode,
      get().timeOfDay,
    );
    setCurrentWaterLevelOffset(hydratedWaterOffset);

    const hydrated: GardenSaveData = {
      ...seeded,
      plants: offlineSummary.plants,
      waterLevel: { offset: hydratedWaterOffset, updatedAt: now },
      discoveredEasterEggIds: mergedEggIds,
      discoveredSecretFeatureIds: seeded.discoveredSecretFeatureIds ?? [],
      updatedAt: now,
    };

    const needsInitialSave =
      !rawLoaded.initializedStarter ||
      !rawLoaded.initializedDecorations ||
      !rawLoaded.paperBoats ||
      eggsMigrated ||
      !rawLoaded.waterLevel ||
      Math.abs(hydratedWaterOffset - (seeded.waterLevel?.offset ?? 0)) >=
        0.0005 ||
      offlineSummary.changed;
    // Legacy saves without paperBoats were backfilled by normalization.
    const boats = restorePaperBoatRuntimes(hydrated.paperBoats);

    set((state) => ({
      gardenSave: hydrated,
      discoveredSecretFeatures: hydrated.discoveredSecretFeatureIds ?? [],
      heldPaperBoatId: boats.heldBoatId,
      activePaperBoatIds: boats.activeBoatIds,
      currentArea: hydrated.lastSavedArea,
      storageReady: true,
      lastSavedAt: now,
      lastGrowthTickAt: now,
      saveRevision: needsInitialSave ? state.saveRevision + 1 : state.saveRevision,
    }));
    get().evaluateSurprises();
  },
  updateGardenSave: (updater) =>
    set((state) => ({
      gardenSave: updater(state.gardenSave),
      saveRevision: state.saveRevision + 1,
    })),
  markGardenSaved: () => set({ lastSavedAt: Date.now() }),
  importGardenBackup: (data, importedPersonalContent) => {
    const now = Date.now();
    const boats = restorePaperBoatRuntimes(data.paperBoats);
    const importedWaterOffset = advanceWaterLevelOffset(
      data.waterLevel?.offset ?? 0,
      data.waterLevel?.updatedAt ?? data.updatedAt,
      now,
      get().weatherMode,
      get().timeOfDay,
    );
    setCurrentWaterLevelOffset(importedWaterOffset);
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
      // The companion cap also holds for backup imports: only as many
      // new pets move in as there are free places.
      const incomingPets = (
        importedPersonalContent?.petCompanions ?? []
      )
        .filter((p) => !existingPetIds.has(p.id))
        .slice(0, Math.max(0, MAX_PET_COMPANIONS - existingPets.length));

      const existingEggs = prev.personalContent.petEggs ?? [];
      const existingEggIds = new Set(existingEggs.map((e) => e.id));
      const incomingEggs = (importedPersonalContent?.petEggs ?? [])
        .filter((e) => !existingEggIds.has(e.id))
        .slice(0, Math.max(0, 3 - existingEggs.length));

      const personalChanged =
        incomingEggs.length > 0 ||
        incomingNotes.length > 0 ||
        incomingMoments.length > 0 ||
        incomingSurprises.length > 0 ||
        incomingPhotos.length > 0 ||
        incomingPets.length > 0;

      return {
        currentArea: data.lastSavedArea,
        heldPaperBoatId: boats.heldBoatId,
        activePaperBoatIds: boats.activeBoatIds,
        selectedPlantId: null,
        selectedDecorationId: null,
        movingDecorationId: null,
        breedingSourcePlantId: null,
        activeMemoryId: null,
        activeCustomMomentId: null,
        activeSurpriseId: null,
        discoveredWhisperSurpriseId: null,
        discoveredSecretFeatures: data.discoveredSecretFeatureIds ?? [],
        dismissedWhisperIds: [],
        selectedBredSeedId: null,
        actionFeedback: 'Garten-Backup erfolgreich geladen',
        lastGrowthTickAt: now,
        gardenSave: {
          ...data,
          waterLevel: { offset: importedWaterOffset, updatedAt: now },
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
              petCompanions: sanitizePetCompanionReferences([
                ...existingPets,
                ...incomingPets,
              ]),
              petEggs: [...existingEggs, ...incomingEggs],
            }
          : prev.personalContent,
        personalContentRevision: personalChanged
          ? prev.personalContentRevision + 1
          : prev.personalContentRevision,
      };
    });
  },
});
