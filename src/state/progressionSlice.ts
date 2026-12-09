import { getSeedInventoryKey } from '../growth/starterGarden';
import {
  getCraftedItemInventoryKey,
  getCutFlowerInventoryKey,
  getResourceInventoryKey,
  type ResourceId,
} from '../inventory/inventoryCatalog';
import { WORKBENCH_RECIPE_MAP, canAffordWorkbenchRecipe } from '../inventory/workbenchCatalog';
import { GARDEN_TASKS, isTaskReadyToClaim } from '../progression/tasksCatalog';
import { characterMotionState } from '../character/characterState';
import { playGentleSurpriseSound } from '../audio/gentleSounds';
import type {
  GameState,
  GameStateSlice,
  HerbEffectState,
} from './gameStateTypes';

/** Progression: Aufgaben, Werkbank und Kräuterwirkung. */
export function getHerbEffectStrength(
  effect: HerbEffectState | null,
  now = Date.now(),
): number {
  if (!effect || now >= effect.endsAt) return 0;
  const elapsedSec = Math.max(0, (now - effect.startedAt) / 1000);
  const remainingSec = Math.max(0, (effect.endsAt - now) / 1000);
  const fadeIn = Math.min(1, elapsedSec / 2.6);
  const fadeOut = Math.min(1, remainingSec / 8.0);
  const sIn = fadeIn * fadeIn * (3 - 2 * fadeIn);
  const sOut = fadeOut * fadeOut * (3 - 2 * fadeOut);
  return Math.max(0, Math.min(1, sIn * sOut));
}

export const createProgressionSlice: GameStateSlice<
  Pick<
    GameState,
  | 'herbEffect'
  | 'craftWorkbenchRecipe'
  | 'claimTaskReward'
  | 'consumeHerbalItem'
  | 'clearHerbEffect'
  >
> = (set, get) => ({
  herbEffect: null,
  craftWorkbenchRecipe: (recipeId) => {
    const recipe = WORKBENCH_RECIPE_MAP[recipeId];
    if (!recipe) return false;

    const state = get();
    const inv = state.gardenSave.inventory;
    if (!canAffordWorkbenchRecipe(recipe, inv)) {
      return false;
    }

    const nextInv = { ...inv };
    for (const fc of recipe.flowerCosts) {
      const key = getCutFlowerInventoryKey(fc.speciesId);
      nextInv[key] = Math.max(0, (nextInv[key] ?? 0) - fc.amount);
    }
    if (recipe.craftCosts) {
      for (const cc of recipe.craftCosts) {
        const key = getCraftedItemInventoryKey(cc.craftId);
        nextInv[key] = Math.max(0, (nextInv[key] ?? 0) - cc.amount);
      }
    }
    for (const [resId, cost] of Object.entries(recipe.resourceCosts) as Array<
      [ResourceId, number]
    >) {
      const key = getResourceInventoryKey(resId);
      nextInv[key] = Math.max(0, (nextInv[key] ?? 0) - cost);
    }

    nextInv[recipe.outputInventoryKey] =
      (nextInv[recipe.outputInventoryKey] ?? 0) + 1;

    set((prev) => ({
      selectedDecorationItemId:
        recipe.placeableDecorationId ?? prev.selectedDecorationItemId,
      actionFeedback: recipe.placeableDecorationId
        ? `1× ${recipe.name} gefertigt – im Gestalten-Modus platzierbar!`
        : `1× ${recipe.name} an der Werkbank gefertigt!`,
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: Date.now(),
        inventory: nextInv,
      },
      saveRevision: prev.saveRevision + 1,
    }));

    get().evaluateSurprises();
    return true;
  },
  claimTaskReward: (taskId) => {
    const task = GARDEN_TASKS.find((t) => t.id === taskId);
    if (!task) return false;

    const state = get();
    if (!isTaskReadyToClaim(task, state.gardenSave)) return false;

    const nextInv = { ...state.gardenSave.inventory };
    const discovered = new Set(state.gardenSave.discoveredSpeciesIds);

    if (task.rewardSeeds) {
      for (const reward of task.rewardSeeds) {
        const key = getSeedInventoryKey(reward.speciesId);
        nextInv[key] = (nextInv[key] ?? 0) + reward.amount;
        discovered.add(reward.speciesId);
      }
    }

    if (task.rewardResources) {
      for (const [resId, amount] of Object.entries(task.rewardResources) as Array<
        [ResourceId, number]
      >) {
        const key = getResourceInventoryKey(resId);
        nextInv[key] = (nextInv[key] ?? 0) + amount;
      }
    }

    set((prev) => ({
      actionFeedback: `Entdeckung abgeschlossen: ${task.title}`,
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: Date.now(),
        inventory: nextInv,
        discoveredSpeciesIds: Array.from(discovered),
        completedTaskIds: prev.gardenSave.completedTaskIds.includes(taskId)
          ? prev.gardenSave.completedTaskIds
          : [...prev.gardenSave.completedTaskIds, taskId],
        claimedTaskIds: [...prev.gardenSave.claimedTaskIds, taskId],
      },
      saveRevision: prev.saveRevision + 1,
    }));

    return true;
  },
  consumeHerbalItem: (recipeId) => {
    const recipe = WORKBENCH_RECIPE_MAP[recipeId];
    if (!recipe || !recipe.consumable) return false;

    const state = get();
    const inv = state.gardenSave.inventory;
    const owned = inv[recipe.outputInventoryKey] ?? 0;
    if (owned <= 0) return false;

    const now = Date.now();
    const spec = recipe.consumable;
    characterMotionState.consumeTimer = 2.5;
    characterMotionState.consumeMode = spec.mode;
    playGentleSurpriseSound(spec.mode === 'smoke' ? 'wind-bell' : 'harp-warm');

    set((prev) => ({
      journalOpen: false,
      actionFeedback: `${recipe.name} – ${spec.effectLabel} (${spec.durationSec}s)`,
      herbEffect: {
        recipeId: recipe.id,
        itemName: recipe.name,
        mode: spec.mode,
        effectLabel: spec.effectLabel,
        accentColor: recipe.accentColor,
        secondaryColor: recipe.secondaryColor,
        hueWarmth: spec.hueWarmth,
        startedAt: now,
        endsAt: now + spec.durationSec * 1000,
        durationSec: spec.durationSec,
      },
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: now,
        inventory: {
          ...prev.gardenSave.inventory,
          [recipe.outputInventoryKey]: Math.max(0, owned - 1),
        },
      },
      saveRevision: prev.saveRevision + 1,
    }));

    return true;
  },
  clearHerbEffect: () => set({ herbEffect: null }),
});
