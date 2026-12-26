import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  createAdaptiveDprState,
  isAtDprFloor,
  stepAdaptiveDpr,
  type AdaptiveDprState,
} from './adaptiveQuality';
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
   * Laufzeit-Absenkung (deviceTier.ts): Feuert einmalig, wenn die
   * Leiter am Boden ist und Frames trotzdem anhaltend langsam
   * bleiben. Nur setzen, wenn das Tier automatisch als „high"
   * erkannt wurde — manuelle Übersteuerung wird nie überstimmt.
   */
  onSustainedSlowAtFloor?: () => void;
}

/** Start-DPR wie bisher: Geräte-DPR, geklemmt auf [1, maxDpr]. */
export function initialAdaptiveDpr(maxDpr: number): number {
  const deviceDpr =
    typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  return Math.min(Math.max(1, deviceDpr), maxDpr);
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
    stateRef.current = createAdaptiveDprState(cap, minDpr);
    appliedRef.current = cap;
    onDprChange(cap);
  }, [maxDpr, minDpr, onDprChange]);

  useFrame((_, delta) => {
    const state = stateRef.current;
    if (!state) return;
    const frameMs = delta * 1000;
    const dpr = stepAdaptiveDpr(state, frameMs);
    if (dpr !== appliedRef.current) {
      appliedRef.current = dpr;
      onDprChange(dpr);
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
