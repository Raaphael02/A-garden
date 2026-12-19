import { create } from 'zustand';
import {
  ANCHOR_SLOTS,
  MEMORIES_CATALOG,
  MEMORY_BY_ID,
  MEMORY_BY_SLOT_ID,
} from './anchorSlots';
import {
  createInitialSaveData,
  loadSternenpfadSave,
  saveSternenpfadSave,
} from './persistence';
import type {
  MemoryCategory,
  ResolvedMemory,
  SternenpfadMode,
  SternenpfadSaveData,
  UnlockedMemoryRecord,
} from './types';

export interface BranchPulseEvent {
  slotId: string;
  startedAt: number;
}

export interface ReplayWaveState {
  active: boolean;
  startedAt: number;
  orderedSlotIds: string[];
  /** Sekunden pro Blüte während der Rückblick-Welle. */
  stepDurationSec: number;
}

interface SternenpfadStoreState {
  hydrated: boolean;
  memories: UnlockedMemoryRecord[];
  selectedSlotId: string | null;
  mode: SternenpfadMode;
  audioMuted: boolean;
  audioPlaying: boolean;
  customNoteOpen: boolean;
  shootingStarNonce: number;
  branchPulse: BranchPulseEvent | null;
  replayWave: ReplayWaveState | null;

  hydrate: () => Promise<void>;
  selectSlot: (slotId: string | null) => void;
  unlockNextMemory: (textSeed?: string, preferredCategory?: MemoryCategory) => UnlockedMemoryRecord | null;
  triggerShootingStar: () => void;
  triggerReplayWave: () => void;
  stopReplayWave: () => void;
  enterMissingYouSpot: () => void;
  exitMissingYouSpot: () => void;
  setCustomNoteOpen: (open: boolean) => void;
  toggleAudioMuted: () => void;
  setAudioPlaying: (playing: boolean) => void;
  clearTransientEffects: () => void;
}

function persistSnapshot(
  memories: UnlockedMemoryRecord[],
  audioMuted: boolean,
): void {
  const payload: SternenpfadSaveData = {
    version: 1,
    memories,
    audioMuted,
    lastVisitedAt: Date.now(),
  };
  void saveSternenpfadSave(payload);
}

export function resolveMemoryForRecord(
  record: UnlockedMemoryRecord,
): ResolvedMemory {
  const seed = MEMORY_BY_ID.get(record.id) ?? MEMORY_BY_SLOT_ID.get(record.slotId);
  const title = seed?.title ?? 'Ein leuchtender Moment';
  const message =
    record.textSeed && record.textSeed.trim().length > 0
      ? record.textSeed.trim()
      : (seed?.message ??
          'Ein ruhiger Augenblick, der unter diesem Baum weiterleuchtet.');
  const dateHint = seed?.dateHint ?? 'Erinnerung';
  return {
    id: record.id,
    slotId: record.slotId,
    category: record.category,
    title,
    message,
    dateHint,
    unlockedAt: record.unlockedAt,
    textSeed: record.textSeed,
  };
}

export const useSternenpfadStore = create<SternenpfadStoreState>((set, get) => {
  const initial = createInitialSaveData();

  return {
    hydrated: false,
    memories: initial.memories,
    selectedSlotId: null,
    mode: 'explore',
    audioMuted: initial.audioMuted,
    audioPlaying: false,
    customNoteOpen: false,
    shootingStarNonce: 0,
    branchPulse: null,
    replayWave: null,

    hydrate: async () => {
      const loaded = await loadSternenpfadSave();
      set({
        hydrated: true,
        memories: loaded.memories,
        audioMuted: loaded.audioMuted,
      });
    },

    selectSlot: (slotId) => {
      if (!slotId) {
        set({ selectedSlotId: null });
        return;
      }
      const unlocked = get().memories.some((m) => m.slotId === slotId);
      set({
        selectedSlotId: slotId,
        customNoteOpen: false,
        branchPulse: unlocked
          ? { slotId, startedAt: performance.now() }
          : get().branchPulse,
      });
    },

    unlockNextMemory: (textSeed, preferredCategory) => {
      const state = get();
      const usedSlotIds = new Set(state.memories.map((m) => m.slotId));

      // Erst versuchen, einen passenden freien Slot nach Kategorie zu finden.
      const nextCatalogItem =
        (preferredCategory
          ? MEMORIES_CATALOG.find(
              (item) =>
                item.category === preferredCategory &&
                !usedSlotIds.has(item.slotId),
            )
          : undefined) ??
        MEMORIES_CATALOG.find((item) => !usedSlotIds.has(item.slotId));

      const fallbackSlot = ANCHOR_SLOTS.find(
        (slot) => !usedSlotIds.has(slot.id),
      );
      const targetSlotId = nextCatalogItem?.slotId ?? fallbackSlot?.id;
      if (!targetSlotId) {
        return null;
      }

      const category: MemoryCategory =
        preferredCategory ??
        nextCatalogItem?.category ??
        fallbackSlot?.category ??
        'alltag';

      const cleanSeed =
        textSeed && textSeed.trim().length > 0
          ? textSeed.trim().slice(0, 320)
          : undefined;

      const record: UnlockedMemoryRecord = {
        id: nextCatalogItem?.id ?? `mem-slot-${targetSlotId}`,
        slotId: targetSlotId,
        category,
        unlockedAt: Date.now(),
        ...(cleanSeed ? { textSeed: cleanSeed } : {}),
      };

      const nextMemories = [...state.memories, record].sort(
        (a, b) => a.unlockedAt - b.unlockedAt,
      );

      set({
        memories: nextMemories,
        selectedSlotId: record.slotId,
        customNoteOpen: false,
        mode: 'explore',
        shootingStarNonce: state.shootingStarNonce + 1,
        branchPulse: { slotId: record.slotId, startedAt: performance.now() },
      });

      persistSnapshot(nextMemories, state.audioMuted);
      return record;
    },

    triggerShootingStar: () =>
      set((state) => ({ shootingStarNonce: state.shootingStarNonce + 1 })),

    triggerReplayWave: () => {
      const sorted = [...get().memories].sort(
        (a, b) => a.unlockedAt - b.unlockedAt,
      );
      if (sorted.length === 0) return;
      set({
        selectedSlotId: null,
        customNoteOpen: false,
        mode: 'explore',
        replayWave: {
          active: true,
          startedAt: performance.now(),
          orderedSlotIds: sorted.map((m) => m.slotId),
          stepDurationSec: 0.72,
        },
      });
    },

    stopReplayWave: () => set({ replayWave: null }),

    enterMissingYouSpot: () =>
      set((state) => ({
        mode: 'missing-you',
        selectedSlotId: null,
        customNoteOpen: false,
        audioPlaying: !state.audioMuted,
        shootingStarNonce: state.shootingStarNonce + 1,
      })),

    exitMissingYouSpot: () =>
      set({
        mode: 'explore',
      }),

    setCustomNoteOpen: (open) =>
      set({
        customNoteOpen: open,
        ...(open ? { selectedSlotId: null } : {}),
      }),

    toggleAudioMuted: () => {
      const nextMuted = !get().audioMuted;
      set((state) => ({
        audioMuted: nextMuted,
        audioPlaying: nextMuted ? false : state.mode === 'missing-you',
      }));
      persistSnapshot(get().memories, nextMuted);
    },

    setAudioPlaying: (playing) => set({ audioPlaying: playing }),

    clearTransientEffects: () =>
      set({
        branchPulse: null,
        replayWave: null,
        selectedSlotId: null,
        customNoteOpen: false,
        mode: 'explore',
        audioPlaying: false,
      }),
  };
});
