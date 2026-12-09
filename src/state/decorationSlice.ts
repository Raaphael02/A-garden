import { getDecorationDefinition, getDecorationInventoryKey } from '../editor/decorationCatalog';
import { getResourceInventoryKey, type ResourceId } from '../inventory/inventoryCatalog';
import { type DecorationRecord } from '../storage/saveSchema';
import type {
  GameState,
  GameStateSlice,
} from './gameStateTypes';
import { gameRandom } from '../core/random';

/** Dekoration: Auswahl, Platzieren, Bewegen und Herstellen. */
export const createDecorationSlice: GameStateSlice<
  Pick<
    GameState,
  | 'selectedDecorationItemId'
  | 'selectedDecorationId'
  | 'movingDecorationId'
  | 'setSelectedDecorationItemId'
  | 'selectDecoration'
  | 'setMovingDecorationId'
  | 'placeDecoration'
  | 'moveDecoration'
  | 'rotateDecoration'
  | 'storeDecorationToInventory'
  | 'craftDecoration'
  >
> = (set, get) => ({
  selectedDecorationItemId: 'garden-lantern',
  selectedDecorationId: null,
  movingDecorationId: null,
  setSelectedDecorationItemId: (itemId) =>
    set({
      selectedDecorationItemId: itemId,
      selectedDecorationId: null,
      movingDecorationId: null,
      actionFeedback: null,
    }),
  selectDecoration: (decorationId) => {
    if (decorationId) {
      set({
        selectedDecorationId: decorationId,
        movingDecorationId: null,
        selectedPlantId: null,
        breedingSourcePlantId: null,
        activeMemoryId: null,
        activeCustomMomentId: null,
        activeSurpriseId: null,
      });
    } else {
      set({
        selectedDecorationId: null,
        movingDecorationId: null,
      });
    }
  },
  setMovingDecorationId: (decorationId) =>
    set({
      movingDecorationId: decorationId,
      actionFeedback: decorationId
        ? 'Tippe auf eine freie Stelle zum Verschieben'
        : null,
    }),
  placeDecoration: (itemId, position) => {
    const def = getDecorationDefinition(itemId);
    if (!def) return null;

    const state = get();
    const key = getDecorationInventoryKey(itemId);
    const count = state.gardenSave.inventory[key] ?? 0;
    if (count <= 0) return null;

    const now = Date.now();
    const id = `deco-${now}-${gameRandom.idSuffix(5)}`;
    const record: DecorationRecord = {
      id,
      itemId,
      areaId: state.currentArea,
      position,
      rotationY: 0,
      scale: 1,
    };

    set((prev) => ({
      selectedDecorationId: id,
      movingDecorationId: null,
      actionFeedback: `${def.name} platziert`,
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: now,
        decorations: [...prev.gardenSave.decorations, record],
        inventory: {
          ...prev.gardenSave.inventory,
          [key]: Math.max(0, count - 1),
        },
      },
      saveRevision: prev.saveRevision + 1,
    }));

    return record;
  },
  moveDecoration: (decorationId, position) => {
    const state = get();
    const target = state.gardenSave.decorations.find((d) => d.id === decorationId);
    if (!target) return false;
    const def = getDecorationDefinition(target.itemId);

    set((prev) => ({
      movingDecorationId: null,
      actionFeedback: def ? `${def.name} verschoben` : 'Dekoration verschoben',
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: Date.now(),
        decorations: prev.gardenSave.decorations.map((d) =>
          d.id === decorationId ? { ...d, position } : d,
        ),
      },
      saveRevision: prev.saveRevision + 1,
    }));

    return true;
  },
  rotateDecoration: (decorationId, deltaRad) => {
    set((prev) => ({
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: Date.now(),
        decorations: prev.gardenSave.decorations.map((d) =>
          d.id === decorationId ? { ...d, rotationY: d.rotationY + deltaRad } : d,
        ),
      },
      saveRevision: prev.saveRevision + 1,
    }));
  },
  storeDecorationToInventory: (decorationId) => {
    const state = get();
    const target = state.gardenSave.decorations.find((d) => d.id === decorationId);
    if (!target) return false;

    const def = getDecorationDefinition(target.itemId);
    const key = getDecorationInventoryKey(target.itemId);
    const prevCount = state.gardenSave.inventory[key] ?? 0;

    set((prev) => ({
      selectedDecorationId: null,
      movingDecorationId: null,
      actionFeedback: def ? `${def.name} eingepackt` : 'Dekoration eingepackt',
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: Date.now(),
        decorations: prev.gardenSave.decorations.filter((d) => d.id !== decorationId),
        inventory: {
          ...prev.gardenSave.inventory,
          [key]: prevCount + 1,
        },
      },
      saveRevision: prev.saveRevision + 1,
    }));

    return true;
  },
  craftDecoration: (itemId) => {
    const def = getDecorationDefinition(itemId);
    if (!def) return false;

    const state = get();
    const inv = state.gardenSave.inventory;

    for (const [resId, cost] of Object.entries(def.craftCosts) as Array<
      [ResourceId, number]
    >) {
      const key = getResourceInventoryKey(resId);
      if ((inv[key] ?? 0) < cost) {
        return false;
      }
    }

    const nextInv = { ...inv };
    for (const [resId, cost] of Object.entries(def.craftCosts) as Array<
      [ResourceId, number]
    >) {
      const key = getResourceInventoryKey(resId);
      nextInv[key] = Math.max(0, (nextInv[key] ?? 0) - cost);
    }

    const decoKey = getDecorationInventoryKey(itemId);
    nextInv[decoKey] = (nextInv[decoKey] ?? 0) + 1;

    set((prev) => ({
      selectedDecorationItemId: itemId,
      actionFeedback: `1× ${def.name} hergestellt`,
      gardenSave: {
        ...prev.gardenSave,
        updatedAt: Date.now(),
        inventory: nextInv,
      },
      saveRevision: prev.saveRevision + 1,
    }));

    return true;
  },
});
