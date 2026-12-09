import { useEffect } from 'react';
import {
  setHerbalAudioModulation,
  stopAllAmbientSoundscapes,
  updateAmbientSoundscape,
} from '../audio/gentleSounds';
import {
  getHerbEffectStrength,
  useGameStore,
} from '../state/useGameStore';

export function AmbientSoundscapeController() {
  const currentArea = useGameStore((state) => state.currentArea);
  const weatherMode = useGameStore((state) => state.weatherMode);
  const timeOfDay = useGameStore((state) => state.timeOfDay);
  const playerInsideGardenHouse = useGameStore(
    (state) => state.playerInsideGardenHouse,
  );
  const herbEffect = useGameStore((state) => state.herbEffect);

  useEffect(() => {
    updateAmbientSoundscape({
      areaId: currentArea,
      weatherMode,
      timeOfDay,
      isInsideHouse: playerInsideGardenHouse,
    });
  }, [currentArea, weatherMode, timeOfDay, playerInsideGardenHouse]);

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
      updateAmbientSoundscape({
        areaId: useGameStore.getState().currentArea,
        weatherMode: useGameStore.getState().weatherMode,
        timeOfDay: useGameStore.getState().timeOfDay,
        isInsideHouse: useGameStore.getState().playerInsideGardenHouse,
      });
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
  }, []);

  return null;
}
