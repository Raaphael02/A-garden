import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGameStore } from '../state/useGameStore';
import {
  shadowBudgetSyncer,
  type ShadowBudgetMode,
} from './shadowBudget';

/**
 * Schatten-Caster-Budget (shadowBudget.ts), einmal in GardenCanvas
 * gemountet. Low-Tier: volles Budget; High: `safe`-Modus (nur
 * nachweislich unsichtbare/falsche Schatten); ohne Schatten
 * `off` (stellt ggf. ein vorher aktives Budget wieder her).
 *
 * Sync-Timing wie LightPool: useFrame-Priorität 0,6 (nach den
 * Szenen-useFrames mit 0 und dem Lichtpool mit 0,5, vor dem
 * Render mit 1), aber nur bei Bedarf: Gebietswechsel (gestaffelte
 * Layer: Rescans nach 5/30/90 Frames), Deko-Änderungen und als
 * Sicherheitsnetz im Intervall für spät gemountete Layer (lazy
 * Expanded-Areas-Chunk). Ein Scan traversiert die Szene einmal —
 * im Intervall unkritisch, pro Frame wäre er es nicht. Im
 * Safe-Modus ist das Netz seltener (600 Frames): Spät-Caster
 * werfen bis dahin einfach normal ihren Schatten, es fehlt
 * nichts Sichtbares — nur die Ersparnis kommt später.
 */
const SAFETY_RESCAN_FRAMES_LOW = 180;
const SAFETY_RESCAN_FRAMES_SAFE = 600;

export function ShadowBudget({ mode }: { mode: ShadowBudgetMode }) {
  const enabled = mode !== 'off';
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
  }, [decorations, mode]);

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
    const safetyInterval =
      mode === 'low'
        ? SAFETY_RESCAN_FRAMES_LOW
        : SAFETY_RESCAN_FRAMES_SAFE;
    if (framesSinceSyncRef.current >= safetyInterval) {
      framesSinceSyncRef.current = 0;
      if (enabled) shadowBudgetSyncer.invalidate();
    }
    if (shadowBudgetSyncer.needsSync) {
      framesSinceSyncRef.current = 0;
      shadowBudgetSyncer.sync(scene, mode);
    }
  }, 0.6);

  return null;
}
