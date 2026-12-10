import { useCallback, useEffect, useRef } from 'react';
import {
  setAcousticModulation,
  setHerbalAudioModulation,
  stopAllAmbientSoundscapes,
  updateAmbientSoundscape,
  updateSpatialWaterAudio,
} from '../audio/gentleSounds';
import { characterMotionState } from '../character/characterState';
import {
  getHerbEffectStrength,
  useGameStore,
} from '../state/useGameStore';
import {
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
} from './atmosphereCatalog';
import {
  DREAM_AREA_ID,
  getDreamSpatialFactor,
  getDreamState,
  getSharedUnderwaterImmersion,
  setSharedDreamStrength,
} from './specialContents';

export function AmbientSoundscapeController() {
  const currentArea = useGameStore((state) => state.currentArea);
  const weatherMode = useGameStore((state) => state.weatherMode);
  const timeOfDay = useGameStore((state) => state.timeOfDay);
  const photoModeActive = useGameStore((state) => state.photoModeActive);
  const photoTimeOverride = useGameStore((state) => state.photoTimeOverride);
  const photoWeatherOverride = useGameStore(
    (state) => state.photoWeatherOverride,
  );
  const playerInsideGardenHouse = useGameStore(
    (state) => state.playerInsideGardenHouse,
  );
  const herbEffect = useGameStore((state) => state.herbEffect);
  const lastSoundscapeKeyRef = useRef<string | null>(null);

  // Das Audio bekommt nur aufgelöste Modi (nie 'auto'), damit Vogel-/
  // Grillen- und Regengeräusche zur sichtbaren Tagesphase und zum
  // sichtbaren Wetter passen. `force` umgeht die Deduplizierung, z. B.
  // nach der ersten Nutzer-Geste, wenn der AudioContext erst läuft.
  const syncAmbientSoundscape = useCallback((force = false) => {
    const state = useGameStore.getState();
    const { resolvedTimeOfDay, resolvedWeather } =
      getEffectiveAtmosphereModes(state, getAtmosphereElapsedSec());
    const key = [
      state.currentArea,
      resolvedWeather,
      resolvedTimeOfDay,
      state.playerInsideGardenHouse,
    ].join('|');
    if (!force && lastSoundscapeKeyRef.current === key) return;
    lastSoundscapeKeyRef.current = key;
    updateAmbientSoundscape({
      areaId: state.currentArea,
      weatherMode: resolvedWeather,
      timeOfDay: resolvedTimeOfDay,
      isInsideHouse: state.playerInsideGardenHouse,
    });
  }, []);

  useEffect(() => {
    syncAmbientSoundscape();
    updateSpatialWaterAudio(
      currentArea,
      characterMotionState.x,
      characterMotionState.z,
      characterMotionState.y,
      playerInsideGardenHouse,
      characterMotionState.yaw,
    );
  }, [
    currentArea,
    weatherMode,
    timeOfDay,
    photoModeActive,
    photoTimeOverride,
    photoWeatherOverride,
    playerInsideGardenHouse,
    syncAmbientSoundscape,
  ]);

  // Der Auto-Zyklus läuft ohne Store-Änderung weiter: regelmäßig neu
  // auflösen, gesendet wird nur bei einem tatsächlichen Phasenwechsel.
  useEffect(() => {
    const timer = window.setInterval(() => {
      syncAmbientSoundscape();
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, [syncAmbientSoundscape]);

  useEffect(() => {
    const waterTimer = window.setInterval(() => {
      // Im Hintergrund ist Audio suspendiert; keine Arbeit nötig.
      if (document.hidden) return;
      const state = useGameStore.getState();
      updateSpatialWaterAudio(
        state.currentArea,
        characterMotionState.x,
        characterMotionState.z,
        characterMotionState.y,
        state.playerInsideGardenHouse,
        characterMotionState.yaw,
      );
      // Akustik: Traum der Quelllichtung + Unterwasser-Ansicht des
      // Teichs dämpfen Höhen und erhöhen den Hall (acousticSimulation).
      const elapsed = getAtmosphereElapsedSec();
      const modes = getEffectiveAtmosphereModes(state, elapsed);
      const dream =
        state.currentArea === DREAM_AREA_ID
          ? getDreamState(elapsed, modes.resolvedTimeOfDay, modes.resolvedWeather)
              .strength *
            getDreamSpatialFactor(characterMotionState.x, characterMotionState.z)
          : 0;
      setSharedDreamStrength(dream);
      setAcousticModulation(
        state.currentArea === 'first-meadow' ? getSharedUnderwaterImmersion() : 0,
        dream,
      );
    }, 220);
    return () => {
      window.clearInterval(waterTimer);
    };
  }, []);

  useEffect(() => {
    if (!herbEffect) {
      setHerbalAudioModulation(0);
      return;
    }

    const syncModulation = () => {
      const now = Date.now();
      const strength = getHerbEffectStrength(herbEffect, now);
      setHerbalAudioModulation(strength);
      if (now >= herbEffect.endsAt) {
        useGameStore.getState().clearHerbEffect();
      }
    };

    syncModulation();
    const timer = window.setInterval(syncModulation, 600);
    return () => {
      window.clearInterval(timer);
      setHerbalAudioModulation(0);
    };
  }, [herbEffect]);

  useEffect(() => {
    const handleFirstGesture = () => {
      const state = useGameStore.getState();
      syncAmbientSoundscape(true);
      updateSpatialWaterAudio(
        state.currentArea,
        characterMotionState.x,
        characterMotionState.z,
        characterMotionState.y,
        state.playerInsideGardenHouse,
        characterMotionState.yaw,
      );
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };

    window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
    window.addEventListener('keydown', handleFirstGesture, { passive: true });

    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
      stopAllAmbientSoundscapes();
    };
  }, [syncAmbientSoundscape]);

  return null;
}
