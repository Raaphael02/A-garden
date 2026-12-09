import { characterMotionState } from '../character/characterState';
import { playGentleSurpriseSound, playPetSound } from '../audio/gentleSounds';
import { type PetCompanionRecord } from '../storage/personalContentSchema';
import { PET_PERSONALITY_MAP, PET_SPECIES_MAP, requestAllPetsCallToPlayer } from '../world/petCatalog';
import type {
  GameState,
  GameStateSlice,
} from './gameStateTypes';
import { gameRandom } from '../core/random';

/** Tiergefährten: Pflege, Simulation und Nachwuchs. */
export const createPetsSlice: GameStateSlice<
  Pick<
    GameState,
  | 'addPetCompanion'
  | 'updatePetCompanion'
  | 'deletePetCompanion'
  | 'interactWithPet'
  | 'callPetsToVanessa'
  | 'refillAreaBowls'
  | 'consumeAreaBowl'
  | 'feedPetCompanion'
  | 'syncPetSimulationBatch'
  | 'trySpawnOffspring'
  >
> = (set, get) => ({
  addPetCompanion: ({ type, name, personalityId, homeAreaId = 'all' }) => {
    const now = Date.now();
    const species = PET_SPECIES_MAP[type];
    const personalityDef = PET_PERSONALITY_MAP[personalityId];
    const record: PetCompanionRecord = {
      id: `pet-${now}-${gameRandom.idSuffix(4)}`,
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
      id: `pet-offspring-${now}-${gameRandom.idSuffix(4)}`,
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
});
