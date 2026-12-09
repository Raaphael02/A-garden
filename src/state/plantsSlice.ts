import {
  advanceAllPlants,
  getGrowthStage,
  getMoistureStatusInfo,
  waterPlantIncremental,
} from '../growth/growthEngine';
import { getSeedInventoryKey } from '../growth/starterGarden';
import {
  SEED_EXCHANGE_RECIPES,
  canHarvestPlantSeeds,
  getCutFlowerInventoryKey,
  getResourceInventoryKey,
  type ResourceId,
} from '../inventory/inventoryCatalog';
import { getPlantSpecies } from '../plants/plantCatalog';
import { crossbreedPlants, findNearestBloomingNeighbor } from '../plants/plantGenetics';
import { type BredSeedPacket, type PlantInstanceRecord } from '../storage/saveSchema';
import type {
  GameState,
  GameStateSlice,
} from './gameStateTypes';
import { gameRandom } from '../core/random';
import {
  advanceWaterLevelOffset,
  getCurrentWaterLevelOffset,
  setCurrentWaterLevelOffset,
} from '../world/waterLevel';

/** Pflanzen: Auswahl, Wachstum, Pflanzen, Gießen, Ernte und Kreuzung. */
export const createPlantsSlice: GameStateSlice<
  Pick<
    GameState,
  | 'selectedSeedSpeciesId'
  | 'selectedBredSeedId'
  | 'selectedPlantId'
  | 'breedingSourcePlantId'
  | 'setSelectedSeedSpeciesId'
  | 'setSelectedBredSeedId'
  | 'selectPlant'
  | 'startCrossbreed'
  | 'cancelCrossbreed'
  | 'completeCrossbreed'
  | 'tickPlantGrowth'
  | 'plantSeed'
  | 'waterPlant'
  | 'harvestPlantSeeds'
  | 'craftSeedPacket'
  >
> = (set, get) => ({
  selectedSeedSpeciesId: 'meadow-daisy',
  selectedBredSeedId: null,
  selectedPlantId: null,
  breedingSourcePlantId: null,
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
          id: `bred-${now}-${gameRandom.idSuffix(4)}`,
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

    // Dynamischer Wasserstand: gleicher Tick, gleiche Wetterbasis wie
    // das Wachstum (Foto-Overrides wirken nicht auf den Pegel). Der
    // Laufzeit-Snapshot ist die Basis, der Spielstand wird nur bei
    // Persistenz-Anlässen mitgeschrieben (kein Revision-Churn pro Sekunde).
    const nextWaterOffset = advanceWaterLevelOffset(
      getCurrentWaterLevelOffset(),
      prevTick,
      now,
      state.weatherMode,
      state.timeOfDay,
    );
    setCurrentWaterLevelOffset(nextWaterOffset);
    const savedWaterOffset = state.gardenSave.waterLevel?.offset ?? 0;
    const waterLevel = { offset: nextWaterOffset, updatedAt: now };
    const waterPersistDue =
      forcePersist && Math.abs(nextWaterOffset - savedWaterOffset) >= 0.0005;

    if (!summary.changed) {
      if (waterPersistDue) {
        set((prev) => ({
          lastGrowthTickAt: now,
          gardenSave: { ...prev.gardenSave, waterLevel, updatedAt: now },
          saveRevision: prev.saveRevision + 1,
        }));
        get().evaluateSurprises();
        return true;
      }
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
        waterLevel,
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
    const id = `plant-${now}-${gameRandom.idSuffix(5)}`;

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
        rotationY: gameRandom.range(0, Math.PI * 2),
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
      rotationY: gameRandom.range(0, Math.PI * 2),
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
                id: `bred-${now}-${gameRandom.idSuffix(4)}`,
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
});
