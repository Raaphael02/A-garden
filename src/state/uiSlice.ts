import type { WeatherMode } from '../world/atmosphereCatalog';
import { initialSettings, persistSettingsSnapshot } from './storeShared';
import type {
  GameState,
  GameStateSlice,
} from './gameStateTypes';
import { gameRandom } from '../core/random';

/** Oberfläche: HUD, Tageszeit/Wetter, Werkzeug, Gartenbuch und Rückmeldungen. */
export const createUiSlice: GameStateSlice<
  Pick<
    GameState,
  | 'hudVisible'
  | 'highQuality'
  | 'timeOfDay'
  | 'weatherMode'
  | 'slowWalkEnabled'
  | 'activeTool'
  | 'journalOpen'
  | 'journalTab'
  | 'journalMemoriesSection'
  | 'actionFeedback'
  | 'waterSplashes'
  | 'telescopeModalOpen'
  | 'toggleHud'
  | 'setHudVisible'
  | 'setHighQuality'
  | 'setTimeOfDay'
  | 'setWeatherMode'
  | 'toggleSlowWalk'
  | 'setActiveTool'
  | 'openJournal'
  | 'closeJournal'
  | 'setJournalTab'
  | 'setJournalMemoriesSection'
  | 'setActionFeedback'
  | 'spawnWaterSplash'
  | 'removeWaterSplash'
  | 'openTelescopeModal'
  | 'closeTelescopeModal'
  >
> = (set, get) => ({
  hudVisible: initialSettings.hudVisible,
  highQuality: initialSettings.highQuality,
  timeOfDay: initialSettings.timeOfDay,
  weatherMode: initialSettings.weatherMode,
  slowWalkEnabled: false,
  activeTool: 'explore',
  journalOpen: false,
  journalTab: 'pouch',
  journalMemoriesSection: 'moments',
  actionFeedback: null,
  waterSplashes: [],
  telescopeModalOpen: false,
  toggleHud: () =>
    set((state) => {
      const nextHud = !state.hudVisible;
      persistSettingsSnapshot({
        hudVisible: nextHud,
        highQuality: state.highQuality,
        timeOfDay: state.timeOfDay,
        weatherMode: state.weatherMode,
        houseInterior: state.houseInterior,
        worldLighting: state.worldLighting,
      });
      return { hudVisible: nextHud };
    }),
  setHudVisible: (visible) =>
    set((state) => {
      persistSettingsSnapshot({
        hudVisible: visible,
        highQuality: state.highQuality,
        timeOfDay: state.timeOfDay,
        weatherMode: state.weatherMode,
        houseInterior: state.houseInterior,
        worldLighting: state.worldLighting,
      });
      return { hudVisible: visible };
    }),
  setHighQuality: (highQuality) =>
    set((state) => {
      persistSettingsSnapshot({
        hudVisible: state.hudVisible,
        highQuality,
        timeOfDay: state.timeOfDay,
        weatherMode: state.weatherMode,
        houseInterior: state.houseInterior,
        worldLighting: state.worldLighting,
      });
      return { highQuality };
    }),
  setTimeOfDay: (timeOfDay) => {
    set((state) => {
      persistSettingsSnapshot({
        hudVisible: state.hudVisible,
        highQuality: state.highQuality,
        timeOfDay,
        weatherMode: state.weatherMode,
        houseInterior: state.houseInterior,
        worldLighting: state.worldLighting,
      });
      return { timeOfDay };
    });
    get().evaluateSurprises();
  },
  setWeatherMode: (weatherMode) => {
    set((state) => {
      persistSettingsSnapshot({
        hudVisible: state.hudVisible,
        highQuality: state.highQuality,
        timeOfDay: state.timeOfDay,
        weatherMode,
        houseInterior: state.houseInterior,
        worldLighting: state.worldLighting,
      });
      const feedbackMap: Record<WeatherMode, string> = {
        auto: 'Dynamischer Wetterwechsel aktiviert',
        clear: 'Die Sonne scheint wieder warm über dem Garten',
        cloudy: 'Weiche Wolken ziehen gemütlich vorüber',
        foggy: 'Ein verträumter Nebelschleier legt sich über die Wiese',
        'light-rain': 'Feiner Sprühregen befeuchtet langsam den Boden',
        rain: 'Sanfter Regen durchfeuchtet allmählich die Blumenbeete',
        'heavy-rain': 'Ein kräftiger Sommerschauer erfrischt den Garten',
        thunderstorm: 'Ein Sommergewitter zieht mit Blitz und Donner auf',
        snow: 'Leise Schneeflocken tanzen durch die kühle Luft',
      };

      return {
        weatherMode,
        actionFeedback: feedbackMap[weatherMode],
      };
    });
    get().evaluateSurprises();
  },
  toggleSlowWalk: () =>
    set((state) => {
      const next = !state.slowWalkEnabled;
      return {
        slowWalkEnabled: next,
        actionFeedback: next ? 'Ruhiges Gehen aktiv (C)' : 'Normales Tempo (C)',
      };
    }),
  setActiveTool: (tool) =>
    set({
      activeTool: tool,
      selectedPlantId: tool === 'edit' ? null : get().selectedPlantId,
      breedingSourcePlantId: null,
      activeMemoryId: null,
      activeCustomMomentId: null,
      activeSurpriseId: null,
      selectedDecorationId: tool === 'edit' ? get().selectedDecorationId : null,
      movingDecorationId: null,
      actionFeedback: null,
    }),
  openJournal: (tab, section) =>
    set((state) => ({
      journalOpen: true,
      journalTab: tab ?? state.journalTab,
      journalMemoriesSection: section ?? state.journalMemoriesSection,
    })),
  closeJournal: () => set({ journalOpen: false }),
  setJournalTab: (tab) => set({ journalTab: tab }),
  setJournalMemoriesSection: (section) =>
    set({ journalMemoriesSection: section }),
  setActionFeedback: (message) => set({ actionFeedback: message }),
  spawnWaterSplash: (position) =>
    set((state) => ({
      waterSplashes: [
        ...state.waterSplashes.slice(-8),
        {
          id: `splash-${Date.now()}-${gameRandom.idSuffix(4)}`,
          position,
          createdAt: Date.now(),
        },
      ],
    })),
  removeWaterSplash: (id) =>
    set((state) => ({
      waterSplashes: state.waterSplashes.filter((b) => b.id !== id),
    })),
  openTelescopeModal: () =>
    set({
      telescopeModalOpen: true,
      inspectedFeature: null,
      journalOpen: false,
    }),
  closeTelescopeModal: () => set({ telescopeModalOpen: false }),
});
