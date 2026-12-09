import { getGardenMemory } from '../../progression/memoriesCatalog';
import { useGameStore } from '../../state/useGameStore';

/**
 * Schlanke Sichtbarkeits-Abfragen für HUD-Bereiche, die nur wissen müssen,
 * ob eine persönliche Karte bzw. eine Auswahl gerade offen ist. Die
 * Selektoren liefern Primitive, sodass diese Bereiche nicht bei jeder
 * Änderung der zugrunde liegenden Listen neu rendern. Die Bedingungen
 * entsprechen exakt den bisherigen Ableitungen in GardenHud
 * (z. B. `activeMemoryId ? getGardenMemory(activeMemoryId) ?? null : null`).
 */
export function useHasActiveMemory(): boolean {
  return useGameStore((state) =>
    Boolean(state.activeMemoryId && getGardenMemory(state.activeMemoryId)),
  );
}

export function useHasActiveCustomMoment(): boolean {
  return useGameStore((state) =>
    Boolean(
      state.activeCustomMomentId &&
        state.personalContent.customMoments.some(
          (m) => m.id === state.activeCustomMomentId,
        ),
    ),
  );
}

export function useHasActiveSurprise(): boolean {
  return useGameStore((state) =>
    Boolean(
      state.activeSurpriseId &&
        state.personalContent.surprises.some(
          (s) => s.id === state.activeSurpriseId,
        ),
    ),
  );
}

export function useHasSelectedPlant(): boolean {
  return useGameStore((state) =>
    Boolean(
      state.selectedPlantId &&
        state.gardenSave.plants.some((p) => p.id === state.selectedPlantId),
    ),
  );
}

export function useHasSelectedDecoration(): boolean {
  return useGameStore((state) =>
    Boolean(
      state.selectedDecorationId &&
        state.gardenSave.decorations.some(
          (d) => d.id === state.selectedDecorationId,
        ),
    ),
  );
}
