import { useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  createAdaptiveDprState,
  stepAdaptiveDpr,
  type AdaptiveDprState,
} from './adaptiveQuality';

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
}: AdaptiveDprControllerProps) {
  const stateRef = useRef<AdaptiveDprState | null>(null);
  const appliedRef = useRef<number | null>(null);

  // Qualitätswechsel (neue Obergrenze): Regler frisch aufsetzen und
  // wieder bei der vollen Auflösung der Stufe starten — wie bisher
  // beim Umschalten, nur dass danach adaptiv abgesenkt werden kann.
  useEffect(() => {
    const cap = initialAdaptiveDpr(maxDpr);
    stateRef.current = createAdaptiveDprState(cap);
    appliedRef.current = cap;
    onDprChange(cap);
  }, [maxDpr, onDprChange]);

  useFrame((_, delta) => {
    const state = stateRef.current;
    if (!state) return;
    const dpr = stepAdaptiveDpr(state, delta * 1000);
    if (dpr !== appliedRef.current) {
      appliedRef.current = dpr;
      onDprChange(dpr);
    }
  });

  return null;
}
