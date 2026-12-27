import { useEffect, useRef } from 'react';
import { useGameStore } from '../state/useGameStore';
import { getGraphicsCapabilities } from '../core/graphics';

const GROWTH_TICK_INTERVAL_MS = 1000;
const GROWTH_TICK_INTERVAL_LOW_MS = 5000;
const PERIODIC_PERSIST_INTERVAL_MS = 10_000;

/**
 * Advances active plant growth every second while the garden is open
 * and schedules periodic persistence when plants mature.
 */
export function useGrowthSimulation(): void {
  const storageReady = useGameStore((state) => state.storageReady);
  const tickPlantGrowth = useGameStore((state) => state.tickPlantGrowth);
  const lastPersistTriggerRef = useRef(0);

  useEffect(() => {
    if (!storageReady) return;

    const intervalId = window.setInterval(() => {
      const now = Date.now();
      const shouldPersist =
        now - lastPersistTriggerRef.current >= PERIODIC_PERSIST_INTERVAL_MS;
      const persisted = tickPlantGrowth(now, shouldPersist);
      if (persisted) {
        lastPersistTriggerRef.current = now;
      }
    }, getGraphicsCapabilities().deviceTier === 'low'
      ? GROWTH_TICK_INTERVAL_LOW_MS
      : GROWTH_TICK_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [storageReady, tickPlantGrowth]);
}
