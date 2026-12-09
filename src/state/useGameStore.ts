import { create } from 'zustand';
import type { GameState } from './gameStateTypes';
import { createSaveSlice } from './saveSlice';
import { createUiSlice } from './uiSlice';
import { createCameraSlice } from './cameraSlice';
import { createPlantsSlice } from './plantsSlice';
import { createDecorationSlice } from './decorationSlice';
import { createHouseSlice } from './houseSlice';
import { createPersonalContentSlice } from './personalContentSlice';
import { createPetsSlice } from './petsSlice';
import { createProgressionSlice } from './progressionSlice';
import { createWorldInteractionSlice } from './worldInteractionSlice';
import { createAreaSlice } from './areaSlice';

export type {
  CameraMode,
  CameraTransitionRequest,
  GardenActivityId,
  GardenToolMode,
  HerbEffectState,
  InspectedWorldFeature,
  JournalMemoriesSection,
  JournalTab,
  WaterSplashBurst,
} from './gameStateTypes';
export { getHerbEffectStrength } from './progressionSlice';

/**
 * Zentraler Spielzustand, zusammengesetzt aus den Domänen-Slices in
 * diesem Verzeichnis. Öffentliche API und Persistenzformat (gardenSave /
 * personalContent) sind unverändert.
 */
export const useGameStore = create<GameState>()((set, get, api) => ({
  ...createSaveSlice(set, get, api),
  ...createUiSlice(set, get, api),
  ...createCameraSlice(set, get, api),
  ...createPlantsSlice(set, get, api),
  ...createDecorationSlice(set, get, api),
  ...createHouseSlice(set, get, api),
  ...createPersonalContentSlice(set, get, api),
  ...createPetsSlice(set, get, api),
  ...createProgressionSlice(set, get, api),
  ...createWorldInteractionSlice(set, get, api),
  ...createAreaSlice(set, get, api),
}));
