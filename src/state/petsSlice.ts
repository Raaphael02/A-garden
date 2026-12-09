import { characterMotionState } from '../character/characterState';
import { playGentleSurpriseSound, playPetSound } from '../audio/gentleSounds';
import {
  MAX_PET_COMPANIONS,
  sanitizePetCompanionReferences,
  type PetCompanionRecord,
  type PetEggRecord,
} from '../storage/personalContentSchema';
import {
  EGG_INCUBATION_MS,
  decideBreedingAttempt,
  eggHatchState,
  inheritCoatVariant,
  inheritPersonalityId,
  resolveOffspringHomeArea,
  rollLitterSize,
} from '../world/petBreeding';
import {
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
} from '../world/atmosphereCatalog';
import {
  PET_PERSONALITY_MAP,
  PET_SPECIES_MAP,
  getPreferredHabitatForSpecies,
  petRuntimeRegistry,
  requestAllPetsCallToPlayer,
} from '../world/petCatalog';
import type {
  GameState,
  GameStateSlice,
} from './gameStateTypes';
import { gameRandom } from '../core/random';

const BABY_NAMES_BY_SPECIES: Record<string, string[]> = {
  rabbit: ['Hoppel', 'Flocke', 'Kleechen', 'Wuschel', 'Möhrchen'],
  cat: ['Miezchen', 'Samtpfote', 'Sternchen', 'Krümel', 'Mondchen'],
  dog: ['Welpi', 'Taps', 'Bello', 'Fleck', 'Keks'],
  hedgehog: ['Stachelchen', 'Krümel', 'Nuss', 'Piekser', 'Mooschen'],
  duck: ['Küken', 'Platsch', 'Flausch', 'Watschel', 'Seerosen'],
};

function pickBabyName(
  type: PetCompanionRecord['type'],
  usedNames: ReadonlySet<string>,
): string {
  const pool = BABY_NAMES_BY_SPECIES[type] ?? ['Kleines'];
  const free = pool.filter((name) => !usedNames.has(name));
  return gameRandom.pick(free.length > 0 ? free : pool) ?? pool[0];
}

/** Jungtier erscheint bei den Eltern, ersatzweise im Art-Habitat. */
function offspringSpawnHint(
  parentAId: string,
  parentBId: string,
  areaId: Parameters<typeof getPreferredHabitatForSpecies>[0],
  type: PetCompanionRecord['type'],
): PetCompanionRecord['spawnHint'] {
  const rtA = petRuntimeRegistry.get(parentAId);
  const rtB = petRuntimeRegistry.get(parentBId);
  if (rtA && rtB) {
    return { areaId, x: (rtA.x + rtB.x) / 2, z: (rtA.z + rtB.z) / 2 };
  }
  const rt = rtA ?? rtB;
  if (rt) return { areaId, x: rt.x, z: rt.z };
  const habitat = getPreferredHabitatForSpecies(areaId, type);
  return { areaId, x: habitat.x, z: habitat.z };
}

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
  | 'hatchReadyEggs'
  >
> = (set, get) => ({
  addPetCompanion: ({ type, name, personalityId, homeAreaId = 'all' }) => {
    if ((get().personalContent.petCompanions?.length ?? 0) >= MAX_PET_COMPANIONS) {
      set({
        actionFeedback: `Der Garten ist mit ${MAX_PET_COMPANIONS} Begleitern voll – erst muss jemand ins Gartenhaus umziehen.`,
      });
      return null;
    }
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
          petCompanions: sanitizePetCompanionReferences(
            existing.filter((p) => p.id !== petId),
          ),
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
    // Ist das Tier in der Welt unterwegs, frisst es sichtbar: Hunger
    // und Durst steigen dann nur während der Fressanimation und
    // werden über den Simulations-Sync persistiert. Nur wenn es gar
    // nicht gespawnt ist (anderes Heimatgebiet), gilt der alte
    // Sofort-Effekt als Fallback, damit die Aktion nicht verloren geht.
    const runtime = petRuntimeRegistry.get(petId);
    if (runtime) {
      runtime.pendingAction = 'feed';
      set({
        actionFeedback: `${target.name} knabbert vergnügt an einem Leckerbissen!`,
      });
      return;
    }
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
    const now = Date.now();
    const { resolvedTimeOfDay } = getEffectiveAtmosphereModes(
      state,
      getAtmosphereElapsedSec(),
    );
    const attempt = decideBreedingAttempt(
      existing,
      parentAId,
      parentBId,
      now,
      gameRandom.next,
      { month: new Date(now).getMonth(), timeOfDay: resolvedTimeOfDay },
      state.personalContent.petEggs ?? [],
    );
    if (attempt.outcome === 'bond') {
      // Paarbindung: beide Partner merken sich einander (persistiert).
      playGentleSurpriseSound('wind-bell');
      set((prev) => ({
        actionFeedback: `${attempt.parentA.name} und ${attempt.parentB.name} haben sich gefunden und bleiben nun ein Paar!`,
        personalContent: {
          ...prev.personalContent,
          updatedAt: now,
          petCompanions: (prev.personalContent.petCompanions ?? []).map((pet) =>
            pet.id === parentAId
              ? { ...pet, partnerId: parentBId }
              : pet.id === parentBId
                ? { ...pet, partnerId: parentAId }
                : pet,
          ),
        },
        personalContentRevision: prev.personalContentRevision + 1,
      }));
      return true;
    }
    if (attempt.outcome !== 'offspring') return false;
    const { parentA, parentB } = attempt;

    const species = PET_SPECIES_MAP[parentA.type];
    const markParentsBred = (pets: PetCompanionRecord[]) =>
      pets.map((pet) =>
        pet.id === parentAId || pet.id === parentBId
          ? { ...pet, lastBredAt: now }
          : pet,
      );

    if (parentA.type === 'duck') {
      // Enten legen ein Ei ins Nest; das Küken schlüpft nach der Brutzeit.
      const nest = getPreferredHabitatForSpecies(areaId, 'duck');
      const egg: PetEggRecord = {
        id: `pet-egg-${now}-${gameRandom.idSuffix(4)}`,
        type: 'duck',
        parentIds: [parentAId, parentBId],
        areaId,
        nestId: nest.id,
        x: nest.x,
        z: nest.z,
        laidAt: now,
        hatchAt: now + EGG_INCUBATION_MS,
        homeAreaId: resolveOffspringHomeArea(parentA, parentB, areaId),
      };
      playGentleSurpriseSound('harp-warm');
      set((prev) => ({
        actionFeedback: `${parentA.name} hat ein Ei ins Nest (${nest.label}) gelegt – nun wird gebrütet!`,
        personalContent: {
          ...prev.personalContent,
          updatedAt: now,
          petCompanions: markParentsBred(
            prev.personalContent.petCompanions ?? [],
          ),
          petEggs: [...(prev.personalContent.petEggs ?? []), egg],
        },
        personalContentRevision: prev.personalContentRevision + 1,
      }));
      return true;
    }

    const litterSize = rollLitterSize(
      parentA.type,
      gameRandom.next,
      MAX_PET_COMPANIONS - existing.length,
    );
    if (litterSize <= 0) return false;
    const usedNames = new Set(existing.map((p) => p.name));
    const baseSpawn = offspringSpawnHint(parentAId, parentBId, areaId, parentA.type);
    const litter: PetCompanionRecord[] = [];
    for (let i = 0; i < litterSize; i++) {
      const babyName = pickBabyName(parentA.type, usedNames);
      usedNames.add(babyName);
      const personalityId = inheritPersonalityId(parentA, parentB, gameRandom.next);
      const angle = (i / Math.max(1, litterSize)) * Math.PI * 2;
      litter.push({
        id: `pet-offspring-${now}-${gameRandom.idSuffix(4)}`,
        type: parentA.type,
        name: babyName,
        personality: PET_PERSONALITY_MAP[personalityId].label,
        personalityId,
        homeAreaId: resolveOffspringHomeArea(parentA, parentB, areaId),
        spawnHint: baseSpawn
          ? {
              areaId,
              x: baseSpawn.x + Math.cos(angle) * 0.35 * i,
              z: baseSpawn.z + Math.sin(angle) * 0.35 * i,
            }
          : undefined,
        createdAt: now,
        hunger: 85,
        thirst: 85,
        energy: 95,
        mood: 96,
        growthStage: 'juvenile',
        parentIds: [parentAId, parentBId],
        coatVariant: inheritCoatVariant(parentA, parentB, gameRandom.next),
      });
    }

    playGentleSurpriseSound('harp-warm');
    set((prev) => ({
      actionFeedback:
        litter.length === 1
          ? `Nachwuchs im Garten! ${litter[0].name} (kleines ${species.label}) erkundet nun behütet den Bereich.`
          : `Nachwuchs im Garten! ${litter.map((p) => p.name).join(', ')} (${litter.length} kleine ${species.label}) erkunden nun behütet den Bereich.`,
      personalContent: {
        ...prev.personalContent,
        updatedAt: now,
        petCompanions: [
          ...markParentsBred(prev.personalContent.petCompanions ?? []),
          ...litter,
        ],
      },
      personalContentRevision: prev.personalContentRevision + 1,
    }));
    return true;
  },
  hatchReadyEggs: () => {
    const state = get();
    const eggs = state.personalContent.petEggs ?? [];
    if (eggs.length === 0) return false;
    const now = Date.now();
    const companions = state.personalContent.petCompanions ?? [];
    const ready = eggs.filter(
      (egg) => eggHatchState(egg, now, companions.length) === 'ready',
    );
    if (ready.length === 0) return false;
    // Nur so viele Küken schlüpfen, wie Plätze frei sind; der Rest wartet.
    const hatching = ready.slice(
      0,
      Math.max(0, MAX_PET_COMPANIONS - companions.length),
    );
    if (hatching.length === 0) return false;
    const usedNames = new Set(companions.map((p) => p.name));
    const chicks: PetCompanionRecord[] = hatching.map((egg) => {
      const parentA = companions.find((p) => p.id === egg.parentIds[0]);
      const parentB = companions.find((p) => p.id === egg.parentIds[1]);
      const name = pickBabyName('duck', usedNames);
      usedNames.add(name);
      const personalityId =
        parentA && parentB
          ? inheritPersonalityId(parentA, parentB, gameRandom.next)
          : 'water-lover';
      return {
        id: `pet-offspring-${now}-${gameRandom.idSuffix(4)}`,
        type: 'duck' as const,
        name,
        personality: PET_PERSONALITY_MAP[personalityId].label,
        personalityId,
        homeAreaId: egg.homeAreaId,
        spawnHint: { areaId: egg.areaId, x: egg.x, z: egg.z },
        createdAt: now,
        hunger: 85,
        thirst: 85,
        energy: 95,
        mood: 96,
        growthStage: 'juvenile' as const,
        parentIds: egg.parentIds,
        coatVariant:
          parentA && parentB
            ? inheritCoatVariant(parentA, parentB, gameRandom.next)
            : 0,
      };
    });
    const hatchedIds = new Set(hatching.map((e) => e.id));
    playGentleSurpriseSound('harp-warm');
    set((prev) => ({
      actionFeedback: `Ein Küken ist geschlüpft! ${chicks.map((c) => c.name).join(', ')} watschelt nun behütet am Nest.`,
      personalContent: {
        ...prev.personalContent,
        updatedAt: now,
        petCompanions: sanitizePetCompanionReferences([
          ...(prev.personalContent.petCompanions ?? []),
          ...chicks,
        ]),
        petEggs: (prev.personalContent.petEggs ?? []).filter(
          (egg) => !hatchedIds.has(egg.id),
        ),
      },
      personalContentRevision: prev.personalContentRevision + 1,
    }));
    return true;
  },
});
