import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  createAdaptiveDprState,
  isAtDprFloor,
  stepAdaptiveDpr,
  type AdaptiveDprState,
} from './adaptiveQuality';
import { isPerfModeEnabled, perfStats } from './perfMode';
import {
  createTierDemotionState,
  stepTierDemotion,
  type TierDemotionState,
} from '../core/deviceTier';

interface AdaptiveDprControllerProps {
  /**
   * Obergrenze der aktuellen Qualitätsstufe (wie bisher statisch:
   * `capabilities.maxDpr` bzw. 1 bei „Sparsam"). Der Regler senkt nur
   * darunter ab und hebt nie darüber an.
   */
  maxDpr: number;
  /**
   * Meldet die gültige DPR an `GardenCanvas`, das sie als Canvas-`dpr`-
   * Prop führt. Bewusst kein imperatives `setDpr`: R3F setzt
   * `viewport.dpr` bei jedem Canvas-Re-Render auf den Prop-Wert
   * zurück, eine nur imperativ gesetzte Stufe würde also z. B. beim
   * Gebietswechsel still verworfen. Der Callback feuert nur bei
   * Stufenwechseln (mit Abkühlzeit), nicht pro Frame.
   */
  onDprChange: (dpr: number) => void;
  /** Boden der Leiter (Low-End-Profil 0,8, sonst 1). */
  minDpr?: number;
  /**
   * Start-DPR unter dem Deckel (Low-End: 1,0 bei Deckel 1,25, damit
   * die ersten Sekunden nicht mit der teuersten Stufe laufen und
   * die Leiter erst ~11 s bis zum Boden braucht). Erholung bis zum
   * Deckel bleibt über die Leiter möglich. Ohne Angabe: Deckel
   * (High-End unverändert).
   */
  startDpr?: number;
  /**
   * Laufzeit-Absenkung (deviceTier.ts): Feuert einmalig, wenn die
   * Leiter am Boden ist und Frames trotzdem anhaltend langsam
   * bleiben. Nur setzen, wenn das Tier automatisch als „high"
   * erkannt wurde — manuelle Übersteuerung wird nie überstimmt.
   */
  onSustainedSlowAtFloor?: () => void;
}

/**
 * Start-DPR: Geräte-DPR, geklemmt auf [1, maxDpr]; mit `startDpr`
 * (Low-End) zusätzlich auf diese Stufe gedeckelt.
 */
export function initialAdaptiveDpr(
  maxDpr: number,
  startDpr?: number,
): number {
  const deviceDpr =
    typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const cap =
    typeof startDpr === 'number' && startDpr > 0
      ? Math.min(maxDpr, startDpr)
      : maxDpr;
  return Math.min(Math.max(1, deviceDpr), cap);
}

/**
 * In-Canvas-Hälfte der adaptiven Renderauflösung (Logik:
 * `adaptiveQuality.ts`). Läuft immer, kostet aber nur wenige
 * Rechenoperationen pro Frame und keine Allokationen; React-State
 * ändert sich ausschließlich bei einem Stufenwechsel.
 */
export function AdaptiveDprController({
  maxDpr,
  onDprChange,
  minDpr,
  startDpr,
  onSustainedSlowAtFloor,
}: AdaptiveDprControllerProps) {
  const stateRef = useRef<AdaptiveDprState | null>(null);
  const appliedRef = useRef<number | null>(null);
  const demotionRef = useRef<TierDemotionState>(createTierDemotionState());
  const demotionCallbackRef = useRef(onSustainedSlowAtFloor);
  useEffect(() => {
    demotionCallbackRef.current = onSustainedSlowAtFloor;
  }, [onSustainedSlowAtFloor]);

  // Qualitätswechsel (neue Obergrenze): Regler frisch aufsetzen und
  // wieder bei der vollen Auflösung der Stufe starten — wie bisher
  // beim Umschalten, nur dass danach adaptiv abgesenkt werden kann.
  useEffect(() => {
    const cap = initialAdaptiveDpr(maxDpr);
    const start = initialAdaptiveDpr(maxDpr, startDpr);
    stateRef.current = createAdaptiveDprState(cap, minDpr, start);
    appliedRef.current = start;
    onDprChange(start);
  }, [maxDpr, minDpr, startDpr, onDprChange]);

  useFrame((_, delta) => {
    const state = stateRef.current;
    if (!state) return;
    const frameMs = delta * 1000;
    const dpr = stepAdaptiveDpr(state, frameMs);
    if (dpr !== appliedRef.current) {
      appliedRef.current = dpr;
      onDprChange(dpr);
    }
    if (isPerfModeEnabled()) {
      // Nur Perf-Pfad: Leiterstand fürs Overlay (vier Zahlen).
      perfStats.dprLadderIndex = state.index;
      perfStats.dprLadderLength = state.ladder.length;
      perfStats.dprAtFloor = isAtDprFloor(state);
      perfStats.dprEmaMs = state.emaMs ?? 0;
    }
    if (
      demotionCallbackRef.current &&
      stepTierDemotion(demotionRef.current, frameMs, isAtDprFloor(state))
    ) {
      demotionCallbackRef.current();
    }
  });

  return null;
}
