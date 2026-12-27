import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../state/useGameStore';
import { shadowBudgetSyncer } from './shadowBudget';

/**
 * Schatten-Caster-Budget (shadowBudget.ts), einmal in GardenCanvas
 * gemountet. Nur im Low-Tier aktiv (`enabled`); High/Medium
 * synchronisiert nie und ändert nichts — außer ein vorher aktives
 * Budget wiederherzustellen (Laufzeit-Absenkung rückwärts gibt es
 * nicht, aber Tier-/Qualitätswechsel in derselben Sitzung schon).
 *
 * Sync-Timing wie LightPool: useFrame-Priorität 0,6 (nach den
 * Szenen-useFrames mit 0 und dem Lichtpool mit 0,5, vor dem
 * Render mit 1), aber nur bei Bedarf: Gebietswechsel (gestaffelte
 * Layer: Rescans nach 5/30/90 Frames), Deko-Änderungen und als
 * Sicherheitsnetz alle 180 Frames für spät gemountete Layer
 * (lazy Expanded-Areas-Chunk). Ein Scan traversiert die Szene
 * einmal — im Intervall unkritisch, pro Frame wäre er es nicht.
 */
const SAFETY_RESCAN_FRAMES = 180;

export function ShadowBudget({ enabled }: { enabled: boolean }) {
  const scene = useThree((state) => state.scene);
  const currentArea = useGameStore((state) => state.currentArea);
  const decorations = useGameStore(
    (state) => state.gardenSave.decorations,
  );
  const rescanCountdownsRef = useRef<number[]>([]);
  const framesSinceSyncRef = useRef(0);

  useEffect(() => {
    shadowBudgetSyncer.invalidate();
    rescanCountdownsRef.current = [5, 30, 90];
  }, [currentArea]);

  useEffect(() => {
    shadowBudgetSyncer.invalidate();
  }, [decorations, enabled]);

  useFrame(() => {
    const countdowns = rescanCountdownsRef.current;
    if (countdowns.length > 0) {
      countdowns[0] -= 1;
      if (countdowns[0] <= 0) {
        countdowns.shift();
        shadowBudgetSyncer.invalidate();
      }
    }
    framesSinceSyncRef.current += 1;
    if (framesSinceSyncRef.current >= SAFETY_RESCAN_FRAMES) {
      framesSinceSyncRef.current = 0;
      if (enabled) shadowBudgetSyncer.invalidate();
    }
    if (shadowBudgetSyncer.needsSync) {
      framesSinceSyncRef.current = 0;
      shadowBudgetSyncer.sync(scene, enabled);
    }
  }, 0.6);

  return null;
}
