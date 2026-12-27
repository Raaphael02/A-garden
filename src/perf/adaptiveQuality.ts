/**
 * Adaptive Renderauflösung (DPR) mit Hysterese — reine Logik, ohne
 * React/three.js, damit sie deterministisch testbar ist.
 *
 * Ausgangslage: Die DPR war bisher statisch (`src/core/graphics.ts`:
 * mobil max. 1.35, Desktop max. 1.75, „Sparsam" 1). Auf schwächeren
 * Android-Geräten ist die Szene damit dauerhaft GPU-gebunden, auf
 * starken Geräten verschenkt eine pauschale Senkung Schärfe. Dieser
 * Regler senkt die DPR deshalb nur bei anhaltend langsamen Frames
 * stufenweise ab und hebt sie bei anhaltend stabilen Frames wieder an
 * — nie über das bisherige Maximum der jeweiligen Qualitätsstufe.
 *
 * Regeln (alle Zeiten in Sekunden, Framezeiten in Millisekunden):
 * - Anlaufphase: Die ersten {@link WARMUP_SEC} s zählen nicht
 *   (Shader-Kompilierung, Textur-Uploads beim Start/Gebietswechsel).
 * - Bewertet wird ein EMA der Framezeit (Zeitkonstante 0.5 s).
 *   Einzelne Spitzen (Tab-Wechsel, GC) werden auf 50 ms gekappt und
 *   können allein keine Stufe auslösen, weil zusätzlich eine
 *   Mindestdauer im langsamen Bereich nötig ist.
 * - Absenken: EMA > {@link SLOW_FRAME_MS} für {@link SLOW_SUSTAIN_SEC} s
 *   (bei EMA > {@link SEVERE_FRAME_MS} genügen
 *   {@link SEVERE_SUSTAIN_SEC} s), dann eine Stufe runter.
 * - Anheben: EMA ≤ {@link STABLE_FRAME_MS} für
 *   {@link STABLE_SUSTAIN_SEC} s, dann eine Stufe rauf. Die Schwelle
 *   liegt bewusst bei ~60 fps statt darunter: Auf 60-Hz-Displays ist
 *   das Frame-Delta vsync-gebunden (~16,7 ms), auch wenn die GPU
 *   längst wieder Luft hat — eine „schneller als 12 ms"-Bedingung
 *   würde dort nie wieder anheben. Das Anheben ist deshalb ein
 *   vorsichtiger Probe-Schritt; schlägt er fehl (kurz danach wieder
 *   Absenken), greift ein wachsender Backoff, damit die Auflösung
 *   nicht zwischen zwei Stufen pendelt.
 * - Zwischen {@link STABLE_FRAME_MS} und {@link SLOW_FRAME_MS} liegt
 *   die Hysterese-Zone: Dort ändert sich nichts.
 * - Nach jeder Stufenänderung gilt eine Abkühlzeit
 *   ({@link CHANGE_COOLDOWN_SEC} s), in der nur gemessen wird.
 *   Ausnahme Severe-EMA (> {@link SEVERE_COOLDOWN_FRAME_MS} ms, also
 *   < 25 fps): verkürzte Abkühlzeit und bei
 *   > {@link DOUBLE_STEP_FRAME_MS} ms eine Doppelstufe — gemessen
 *   27.12.2026 brauchte die Leiter bei ~15 fps sonst ~11 s bis zum
 *   Boden (Cooldown 2,5 s × 3 Stufen + Timer in gekappter Zeit).
 * - Alle Timer (Warmup, Sustain, Cooldown, Backoff) laufen in
 *   ECHTER Zeit (gedeckelt auf {@link MAX_TIMER_FRAME_MS} ms gegen
 *   Tab-Wechsel-Sprünge); nur der EMA-Eingang bleibt auf 50 ms
 *   gekappt, damit Einzelspitzen die EMA nicht sprengen. Vorher
 *   lief die Regler-Uhr bei 66-ms-Frames mit 0,75×, bei
 *   200-ms-Hängern mit 0,25× — die Leiter reagierte am langsamsten,
 *   wenn es am schlimmsten war.
 * - Low-End startet nicht am Deckel: `startDpr` (1,0 bei Deckel
 *   1,25) wird als eigene Stufe in die Leiter eingefügt; Erholung
 *   bis zum Deckel bleibt möglich.
 *
 * Der Zustand ist ein mutables Objekt (keine Allokation pro Frame);
 * `stepAdaptiveDpr` gibt die aktuell gültige DPR zurück.
 */

export const WARMUP_SEC = 1.5;
export const SLOW_FRAME_MS = 19;
export const SEVERE_FRAME_MS = 28;
export const SLOW_SUSTAIN_SEC = 1.2;
export const SEVERE_SUSTAIN_SEC = 0.6;
export const STABLE_FRAME_MS = 17.2;
export const STABLE_SUSTAIN_SEC = 4;
export const CHANGE_COOLDOWN_SEC = 2.5;
/** Ab dieser EMA (< 25 fps) verkürzte Abkühlzeit nach Absenken. */
export const SEVERE_COOLDOWN_FRAME_MS = 40;
export const SEVERE_COOLDOWN_SEC = 0.8;
/** Ab dieser EMA (< ~22 fps) zwei Stufen auf einmal absenken. */
export const DOUBLE_STEP_FRAME_MS = 45;
/** Timer-Deckung pro Frame (Tab-Wechsel zählt nicht als Spielzeit). */
export const MAX_TIMER_FRAME_MS = 250;
/** Untergrenze der Leiter: nie unter CSS-Auflösung (1,0) — darunter
 * wird es sichtbar matschig (früher 0,75 × Composer-Skalierung). */
export const MIN_ADAPTIVE_DPR = 1;
/** Stufen als Anteil der Maximal-DPR der Qualitätsstufe. */
const LADDER_FRACTIONS = [1, 0.88, 0.76, 0.65] as const;
const EMA_TAU_SEC = 0.5;
const MAX_COUNTED_FRAME_MS = 50;
const UP_BACKOFF_INITIAL_SEC = 10;
const UP_BACKOFF_MAX_SEC = 120;
/** Absenken innerhalb dieser Zeit nach einem Anheben = Probe gescheitert. */
const UP_FAILURE_WINDOW_SEC = 15;

/**
 * DPR-Leiter für eine Maximal-DPR, absteigend, ohne Duplikate und nie
 * unter {@link MIN_ADAPTIVE_DPR} (außer das Maximum selbst liegt
 * darunter, dann bleibt es bei genau dieser einen Stufe).
 */
export function buildDprLadder(
  maxDpr: number,
  minDpr: number = MIN_ADAPTIVE_DPR,
  startDpr?: number,
): number[] {
  const floor =
    Number.isFinite(minDpr) && minDpr > 0 ? minDpr : MIN_ADAPTIVE_DPR;
  if (!Number.isFinite(maxDpr) || maxDpr <= floor) {
    return [Number.isFinite(maxDpr) && maxDpr > 0 ? maxDpr : 1];
  }
  const ladder: number[] = [];
  for (const fraction of LADDER_FRACTIONS) {
    const value =
      Math.round(Math.max(floor, maxDpr * fraction) * 1000) / 1000;
    if (ladder.length === 0 || value < ladder[ladder.length - 1] - 1e-9) {
      ladder.push(value);
    }
  }
  // Start-DPR unter dem Deckel (Low-End: 1,0 bei Deckel 1,25) als
  // eigene Stufe einfügen, damit Start, Absenken und Erholung
  // dieselbe Leiter benutzen (kein Sonderzustand neben der Leiter).
  if (
    typeof startDpr === 'number' &&
    Number.isFinite(startDpr) &&
    startDpr > floor &&
    startDpr < maxDpr &&
    !ladder.some((value) => Math.abs(value - startDpr) < 1e-9)
  ) {
    ladder.push(Math.round(startDpr * 1000) / 1000);
    ladder.sort((a, b) => b - a);
  }
  return ladder;
}

/** Startindex in der Leiter: Stufe == startDpr, sonst 0 (Deckel). */
export function ladderStartIndex(
  ladder: readonly number[],
  startDpr?: number,
): number {
  if (typeof startDpr !== 'number' || !Number.isFinite(startDpr)) return 0;
  const index = ladder.findIndex(
    (value) => Math.abs(value - startDpr) < 1e-9,
  );
  return index >= 0 ? index : 0;
}

export interface AdaptiveDprState {
  readonly ladder: readonly number[];
  /** Index in `ladder`; 0 = volle Auflösung der Qualitätsstufe. */
  index: number;
  emaMs: number | null;
  elapsedSec: number;
  slowSec: number;
  stableSec: number;
  cooldownSec: number;
  /** Restliche Sperrzeit für Anhebe-Proben nach gescheiterter Probe. */
  upBlockedSec: number;
  upBackoffSec: number;
  /** Sekunden seit dem letzten Anheben, `null` = keins offen. */
  secSinceUp: number | null;
}

export function createAdaptiveDprState(
  maxDpr: number,
  minDpr: number = MIN_ADAPTIVE_DPR,
  startDpr?: number,
): AdaptiveDprState {
  const ladder = buildDprLadder(maxDpr, minDpr, startDpr);
  return {
    ladder,
    index: ladderStartIndex(ladder, startDpr),
    emaMs: null,
    elapsedSec: 0,
    slowSec: 0,
    stableSec: 0,
    cooldownSec: 0,
    upBlockedSec: 0,
    upBackoffSec: UP_BACKOFF_INITIAL_SEC,
    secSinceUp: null,
  };
}

export function currentAdaptiveDpr(state: AdaptiveDprState): number {
  return state.ladder[state.index];
}

/** Leiter ist an der untersten Stufe (weitere Entlastung nur per Tier). */
export function isAtDprFloor(state: AdaptiveDprState): boolean {
  return state.index >= state.ladder.length - 1;
}

/**
 * Ein Frame-Schritt. Mutiert `state`, gibt die gültige DPR zurück.
 * Ungültige Framezeiten (≤ 0, NaN, ∞) werden ignoriert.
 */
export function stepAdaptiveDpr(
  state: AdaptiveDprState,
  frameMs: number,
): number {
  if (!Number.isFinite(frameMs) || frameMs <= 0) {
    return currentAdaptiveDpr(state);
  }
  const countedMs = Math.min(frameMs, MAX_COUNTED_FRAME_MS);
  // Timer in echter Zeit (siehe Kopfkommentar), EMA-Eingang und
  // EMA-Zeitkonstante bleiben gekappt (Spitzenimmunität).
  const dtSec = Math.min(frameMs, MAX_TIMER_FRAME_MS) / 1000;
  state.elapsedSec += dtSec;

  const alpha = 1 - Math.exp(-countedMs / 1000 / EMA_TAU_SEC);
  state.emaMs =
    state.emaMs === null
      ? countedMs
      : state.emaMs + (countedMs - state.emaMs) * alpha;
  const emaMs = state.emaMs;

  if (state.secSinceUp !== null) {
    state.secSinceUp += dtSec;
    if (state.secSinceUp > UP_FAILURE_WINDOW_SEC) {
      // Probe hat gehalten: Backoff zurücksetzen.
      state.secSinceUp = null;
      state.upBackoffSec = UP_BACKOFF_INITIAL_SEC;
    }
  }
  if (state.upBlockedSec > 0) {
    state.upBlockedSec = Math.max(0, state.upBlockedSec - dtSec);
  }

  if (state.elapsedSec < WARMUP_SEC) {
    return currentAdaptiveDpr(state);
  }
  if (state.cooldownSec > 0) {
    state.cooldownSec = Math.max(0, state.cooldownSec - dtSec);
    state.slowSec = 0;
    state.stableSec = 0;
    return currentAdaptiveDpr(state);
  }

  if (emaMs > SLOW_FRAME_MS) {
    state.slowSec += dtSec;
    state.stableSec = 0;
    const requiredSec =
      emaMs > SEVERE_FRAME_MS ? SEVERE_SUSTAIN_SEC : SLOW_SUSTAIN_SEC;
    if (state.slowSec >= requiredSec && state.index < state.ladder.length - 1) {
      const steps = emaMs > DOUBLE_STEP_FRAME_MS ? 2 : 1;
      state.index = Math.min(state.ladder.length - 1, state.index + steps);
      state.slowSec = 0;
      state.cooldownSec =
        emaMs > SEVERE_COOLDOWN_FRAME_MS
          ? SEVERE_COOLDOWN_SEC
          : CHANGE_COOLDOWN_SEC;
      if (state.secSinceUp !== null) {
        // Anhebe-Probe ist gescheitert: nächste Probe erst nach
        // wachsendem Backoff, damit es nicht pendelt.
        state.upBlockedSec = state.upBackoffSec;
        state.upBackoffSec = Math.min(
          UP_BACKOFF_MAX_SEC,
          state.upBackoffSec * 2,
        );
        state.secSinceUp = null;
      }
    }
  } else if (emaMs <= STABLE_FRAME_MS) {
    // Während der Backoff-Sperre zählt die Stabilphase nicht mit,
    // sonst würde die Probe sofort bei Sperrende feuern.
    if (state.upBlockedSec <= 0) state.stableSec += dtSec;
    state.slowSec = 0;
    if (
      state.stableSec >= STABLE_SUSTAIN_SEC &&
      state.index > 0 &&
      state.upBlockedSec <= 0
    ) {
      state.index -= 1;
      state.stableSec = 0;
      state.cooldownSec = CHANGE_COOLDOWN_SEC;
      state.secSinceUp = 0;
    }
  } else {
    // Hysterese-Zone: weder langsam noch stabil genug.
    state.slowSec = 0;
    state.stableSec = 0;
  }

  return currentAdaptiveDpr(state);
}
