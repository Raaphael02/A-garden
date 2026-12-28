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
  consumeLearnedHighConfirmation,
  createTierDemotionState,
  grantTierDemotionGrace,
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
   * Laufzeit-Absenkung (deviceTier.ts): Feuert einmalig mit dem
   * Grund, wenn die Leiter am Boden ist und Frames trotzdem
   * anhaltend langsam bleiben oder die CPU anhaltend über dem
   * Frame-Budget liegt. Nur setzen, wenn das Tier automatisch als
   * „high" erkannt wurde — manuelle Übersteuerung wird nie
   * überstimmt. Ist der Callback gesetzt, misst der Controller
   * zusätzlich die CPU-Zeit pro Frame (Priorität 0 → 2, wie
   * PerfProbe); ohne Callback kostet die Demotion nichts.
   */
  onSustainedSlowAtFloor?: (reason: string) => void;
  /**
   * Anhaltend schnelle High-Sitzung (deviceTier.ts): Feuert
   * einmalig, wenn „high" als gelerntes Tier persistiert werden
   * darf. Nur zusammen mit der Demotion setzen (Auto + high).
   */
  onSustainedHighConfirmed?: () => void;
  /**
   * Gebiets-ID: Wechsel gewährt der Demotion eine kurze Grace
   * (Compile-/Mount-Hitches des Wechsels lösen keine Absenkung
   * aus, echte Überlast im neuen Gebiet schon, deviceTier.ts).
   */
  demotionGraceKey?: string;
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
  onSustainedHighConfirmed,
  demotionGraceKey,
}: AdaptiveDprControllerProps) {
  const stateRef = useRef<AdaptiveDprState | null>(null);
  const appliedRef = useRef<number | null>(null);
  const demotionRef = useRef<TierDemotionState>(createTierDemotionState());
  const demotionCallbackRef = useRef(onSustainedSlowAtFloor);
  useEffect(() => {
    demotionCallbackRef.current = onSustainedSlowAtFloor;
  }, [onSustainedSlowAtFloor]);
  const highConfirmedCallbackRef = useRef(onSustainedHighConfirmed);
  useEffect(() => {
    highConfirmedCallbackRef.current = onSustainedHighConfirmed;
  }, [onSustainedHighConfirmed]);
  // CPU-Zeit des Vorframes (Priorität 2 misst, Priorität 0 wertet
  // im nächsten Frame aus). 0 = kein Sample.
  const cpuStartRef = useRef(0);
  const lastCpuMsRef = useRef(0);
  const graceKeyRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    // Erster Key = Startgebiet (Warmup deckt es ab), danach jeder
    // Wechsel = Grace gegen Compile-/Mount-Hitches.
    if (
      graceKeyRef.current !== undefined &&
      demotionGraceKey !== undefined &&
      demotionGraceKey !== graceKeyRef.current
    ) {
      grantTierDemotionGrace(demotionRef.current);
    }
    graceKeyRef.current = demotionGraceKey;
  }, [demotionGraceKey]);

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

  // Low-Profil (Leiterboden unter CSS-Auflösung): CPU-Bindungs-
  // Logik der Leiter aktiv (adaptiveQuality.ts). High/Medium/
  // Sparsam haben minDpr 1 und bekommen keine CPU-Werte —
  // Verhalten dort exakt wie bisher, ohne GardenCanvas-Änderung.
  const cpuBoundLogic = (minDpr ?? 1) < 1;
  useFrame((_, delta) => {
    const state = stateRef.current;
    if (!state) return;
    // CPU-Messstart nur, wenn Demotion scharf ist oder die
    // Low-Leiter CPU-Werte braucht (zwei performance.now()/Frame).
    if (demotionCallbackRef.current || cpuBoundLogic) {
      cpuStartRef.current = performance.now();
    }
    const frameMs = delta * 1000;
    const dpr = stepAdaptiveDpr(
      state,
      frameMs,
      cpuBoundLogic && lastCpuMsRef.current > 0
        ? lastCpuMsRef.current
        : undefined,
    );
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
    if (demotionCallbackRef.current) {
      const demoted = stepTierDemotion(
        demotionRef.current,
        frameMs,
        isAtDprFloor(state),
        lastCpuMsRef.current > 0 ? lastCpuMsRef.current : undefined,
      );
      if (demoted) {
        demotionCallbackRef.current(demotionRef.current.demotionReason);
      } else if (
        highConfirmedCallbackRef.current &&
        consumeLearnedHighConfirmation(demotionRef.current)
      ) {
        highConfirmedCallbackRef.current();
      }
    }
  });

  // CPU-Zeit bis nach dem Render-Submit (Priorität 1 rendert,
  // PostProcessingEffects). Ein Priorität->0-Subscriber schaltet
  // R3Fs Auto-Render ab — der Composer-Pfad rendert selbst (wie
  // PerfProbe, die dieselbe Priorität nutzt), also kein
  // Verhaltenswechsel. Ohne Demotion/Low-Logik ist das ein No-op.
  useFrame(() => {
    if (cpuStartRef.current > 0) {
      const cpuMs = performance.now() - cpuStartRef.current;
      if (cpuMs > 0 && cpuMs < 1000) lastCpuMsRef.current = cpuMs;
      cpuStartRef.current = 0;
    }
  }, 2);

  return null;
}
