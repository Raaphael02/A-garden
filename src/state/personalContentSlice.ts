import { getDecorationDefinition, getDecorationInventoryKey } from '../editor/decorationCatalog';
import { getSeedInventoryKey } from '../growth/starterGarden';
import { getPlantSpecies } from '../plants/plantCatalog';
import { playGentleSurpriseSound, type GentleSoundId } from '../audio/gentleSounds';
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
  type CustomMomentRecord,
  type PersonalPhotoAsset,
  type SurpriseRecord,
} from '../storage/personalContentSchema';
import { type PersonalMemoryNote } from '../storage/saveSchema';
import type {
  GameState,
  GameStateSlice,
} from './gameStateTypes';
import { gameRandom } from '../core/random';

/** Persönliche Inhalte: Erinnerungen, Momente, Überraschungen, Notizen und Fotos. */
export const createPersonalContentSlice: GameStateSlice<
  Pick<
    GameState,
  | 'personalContent'
  | 'personalContentReady'
  | 'personalContentRevision'
  | 'activeMemoryId'
  | 'activeCustomMomentId'
  | 'activeSurpriseId'
  | 'discoveredWhisperSurpriseId'
  | 'dismissedWhisperIds'
  | 'hydratePersonalContent'
  | 'openMemory'
  | 'closeMemory'
  | 'openCustomMoment'
  | 'closeCustomMoment'
  | 'evaluateSurprises'
  | 'openSurprise'
  | 'closeSurprise'
  | 'dismissSurpriseWhisper'
  | 'addPersonalNote'
  | 'deletePersonalNote'
  | 'upsertCustomMoment'
  | 'deleteCustomMoment'
  | 'toggleCustomMomentEnabled'
  | 'toggleCustomMomentSecret'
  | 'upsertSurprise'
  | 'deleteSurprise'
  | 'toggleSurpriseEnabled'
  | 'saveKeepsakePhoto'
  | 'deleteKeepsakePhoto'
  >
> = (set, get) => ({
  personalContent: createDefaultPersonalContentVault(),
  personalContentReady: false,
  personalContentRevision: 0,
  activeMemoryId: null,
  activeCustomMomentId: null,
  activeSurpriseId: null,
  discoveredWhisperSurpriseId: null,
  dismissedWhisperIds: [],
  hydratePersonalContent: (vault) => {
    set({
      personalContent: vault,
      personalContentReady: true,
    });
    get().evaluateSurprises();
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
      id: `note-${now}-${gameRandom.idSuffix(4)}`,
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
        `moment-${now}-${gameRandom.idSuffix(4)}`,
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
        `surprise-${now}-${gameRandom.idSuffix(4)}`,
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
  saveKeepsakePhoto: (dataUrl, label, areaId, filterId) => {
    const now = Date.now();
    const asset: PersonalPhotoAsset = {
      id: `photo-${now}-${gameRandom.idSuffix(4)}`,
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
});
