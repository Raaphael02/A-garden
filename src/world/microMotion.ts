/**
 * Reine Logik für kleine Lebendigkeits-Animationen (Blinzeln,
 * Ohrzucken, Atem). Deterministisch aus Zeit + Seed, damit sie
 * testbar ist und keine Spielmechanik berührt.
 */

/** Deterministischer Pseudo-Zufall in [0, 1) aus Seed und Index. */
export function microHash(seed: number, index: number): number {
  let h = (seed * 374761393 + index * 668265263) >>> 0;
  h = (h ^ (h >> 13)) >>> 0;
  h = Math.imul(h, 1274126177) >>> 0;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

/**
 * Lid-Schließfaktor in [0, 1]: 0 = offen, 1 = geschlossen.
 * Blinzelt alle ~2,4–5,5 s für ~0,22 s, gelegentlich doppelt.
 */
export function getBlinkFactor(timeSec: number, seed: number): number {
  if (!Number.isFinite(timeSec)) return 0;
  const cycle = 2.4 + microHash(seed, 1) * 3.1;
  const phase = ((timeSec + microHash(seed, 2) * cycle) % cycle + cycle) % cycle;
  const blinkDuration = 0.22;
  const single = (start: number) => {
    const t = (phase - start) / blinkDuration;
    if (t < 0 || t > 1) return 0;
    return Math.sin(t * Math.PI);
  };
  let factor = single(0);
  // ~18 % der Zyklen: zweites Blinzeln kurz danach.
  const cycleIndex = Math.floor(
    (timeSec + microHash(seed, 2) * cycle) / cycle,
  );
  if (microHash(seed, 100 + cycleIndex) < 0.18) {
    factor = Math.max(factor, single(0.34));
  }
  return Math.min(1, Math.max(0, factor));
}

/** Augen-Skalierung Y aus dem Blinzelfaktor (nie ganz flach). */
export function getEyeScaleY(blinkFactor: number): number {
  const clamped = Math.min(1, Math.max(0, blinkFactor));
  return 1 - clamped * 0.88;
}

/**
 * Ohrzucken: kurze Impulse in unregelmäßigen Abständen, sonst 0.
 * Rückgabe ist ein Winkel-Offset in Radiant.
 */
export function getEarTwitch(timeSec: number, seed: number): number {
  if (!Number.isFinite(timeSec)) return 0;
  const cycle = 3.2 + microHash(seed, 7) * 4.5;
  const offset = microHash(seed, 8) * cycle;
  const phase = (((timeSec + offset) % cycle) + cycle) % cycle;
  const duration = 0.28;
  if (phase > duration) return 0;
  const t = phase / duration;
  return Math.sin(t * Math.PI * 2) * 0.16 * (1 - t);
}

/** Sanftes Atmen: Skalierungsfaktor um 1, frequenzabhängig je Art. */
export function getBreathScale(
  timeSec: number,
  breathsPerMinute: number,
  amplitude = 0.012,
): number {
  if (!Number.isFinite(timeSec) || breathsPerMinute <= 0) return 1;
  const omega = (breathsPerMinute / 60) * Math.PI * 2;
  return 1 + Math.sin(timeSec * omega) * amplitude;
}

/** Stabiler Seed aus einer vorhandenen ID (kein Save-Feld nötig). */
export function hashStringSeed(id: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h % 1000003;
}

export interface IndividualVariation {
  /** Gesamtgröße 0.94..1.06. */
  scale: number;
  /** Körperfülle (Breite/Tiefe) 0.95..1.07. */
  bulk: number;
  /** Kopfproportion 0.96..1.05. */
  headScale: number;
  /** Ohr-/Anhanglänge 0.92..1.1. */
  appendageScale: number;
  /** Farbnuance -1..1 (Hue/Wärme), klein gehalten. */
  tintShift: number;
  /** Helligkeitsnuance -1..1. */
  lightnessShift: number;
  /** Seed für Fellzeichnung/Flockenverteilung. */
  markingSeed: number;
  /** Atemfrequenz-Faktor 0.9..1.12. */
  breathRate: number;
  /** Gangphasen-Versatz, damit Individuen nicht synchron laufen. */
  gaitPhaseOffset: number;
}

/**
 * Deterministische Individualität aus vorhandener ID/Seed: Größe,
 * Fülle, Kopfproportion, Farbnuance und Zeichnung unterscheiden
 * Individuen, ohne Spielstände zu verändern.
 */
export function getIndividualVariation(seed: number): IndividualVariation {
  const r = (i: number) => microHash(seed, 500 + i);
  return {
    scale: 0.94 + r(0) * 0.12,
    bulk: 0.95 + r(1) * 0.12,
    headScale: 0.96 + r(2) * 0.09,
    appendageScale: 0.92 + r(3) * 0.18,
    tintShift: r(4) * 2 - 1,
    lightnessShift: r(5) * 2 - 1,
    markingSeed: Math.floor(r(6) * 100000),
    breathRate: 0.9 + r(7) * 0.22,
    gaitPhaseOffset: r(8) * Math.PI * 2,
  };
}

export interface GaitWeightShift {
  /** Körperroll zur belasteten Seite (rad). */
  roll: number;
  /** Nickbewegung Hüfte/Schulter (rad). */
  pitch: number;
  /** Seitliche Hüftverlagerung (m, relativ zur Körpergröße). */
  hipSway: number;
  /** Gegenrotation der Schulterpartie (rad). */
  shoulderYaw: number;
  /** Kopf-Bob gegenphasig zum Rumpf (m). */
  headBob: number;
  /** Kopf-Gegenroll zur Blickstabilisierung (rad). */
  headCounterRoll: number;
  /** Vertikales Federn des Rumpfs (m). */
  verticalBob: number;
}

export function createGaitWeightShift(): GaitWeightShift {
  return {
    roll: 0, pitch: 0, hipSway: 0, shoulderYaw: 0,
    headBob: 0, headCounterRoll: 0, verticalBob: 0,
  };
}

/**
 * Gewichtsverlagerung im Gang: Rumpf rollt/nickt zur Standbeinseite,
 * Hüfte wandert seitlich, Schultern rotieren gegen, Kopf bobt
 * gegenphasig und stabilisiert den Blick. `out` wird wiederverwendet
 * (keine Allokation pro Frame). intensity 0..1 skaliert alles.
 */
export function sampleGaitWeightShift(
  phase: number,
  intensity: number,
  out: GaitWeightShift,
): GaitWeightShift {
  const k = Math.min(1, Math.max(0, intensity));
  const s = Math.sin(phase);
  const c = Math.cos(phase);
  out.roll = s * 0.055 * k;
  out.pitch = c * 0.035 * k;
  out.hipSway = s * 0.016 * k;
  out.shoulderYaw = -s * 0.06 * k;
  out.headBob = -Math.abs(c) * 0.012 * k + c * 0.004 * k;
  out.headCounterRoll = -s * 0.04 * k;
  out.verticalBob = Math.abs(s) * 0.014 * k;
  return out;
}

export interface FollowThroughState {
  value: number;
  velocity: number;
}

/**
 * Feder-Dämpfer für Ohr-/Schwanz-/Haar-Follow-Through: hinkt dem
 * Ziel hinterher und schwingt leicht nach, statt starr zu folgen.
 * Stabil für dt bis ~0.08 s (geclamped), mutiert `state`.
 */
export function stepFollowThrough(
  state: FollowThroughState,
  target: number,
  stiffness: number,
  damping: number,
  deltaSec: number,
): number {
  const dt = Math.min(0.05, Math.max(0, deltaSec));
  if (dt === 0) return state.value;
  const accel =
    (target - state.value) * stiffness - state.velocity * damping;
  state.velocity += accel * dt;
  state.value += state.velocity * dt;
  return state.value;
}

export interface GazeOffset { x: number; y: number }

/**
 * Ruhige Blick-Sakkaden: Blickpunkt wechselt alle ~1,6–3,4 s weich
 * die Richtung (deterministisch), statt starr geradeaus zu starren.
 */
export function sampleGazeOffset(
  timeSec: number,
  seed: number,
  out: GazeOffset,
): GazeOffset {
  if (!Number.isFinite(timeSec)) { out.x = 0; out.y = 0; return out; }
  const cycle = 1.6 + microHash(seed, 21) * 1.8;
  const idx = Math.floor(timeSec / cycle);
  const frac = timeSec / cycle - idx;
  // Weicher Übergang in den ersten 18 % jedes Zyklus.
  const blend = Math.min(1, frac / 0.18);
  const smooth = blend * blend * (3 - 2 * blend);
  const px = microHash(seed, 1000 + idx - 1) * 2 - 1;
  const py = microHash(seed, 2000 + idx - 1) * 2 - 1;
  const nx = microHash(seed, 1000 + idx) * 2 - 1;
  const ny = microHash(seed, 2000 + idx) * 2 - 1;
  out.x = (px + (nx - px) * smooth) * 0.55;
  out.y = (py + (ny - py) * smooth) * 0.35;
  return out;
}

/**
 * Detailbudget je Qualitätsstufe: Segmentzahlen und Anzahl
 * instanzierter Fell-/Federflocken. `low` bleibt Android-sparsam.
 */
export function getAnimalDetailBudget(
  tier: 'low' | 'medium' | 'high',
): { radialSegments: number; flakeCount: number; eyeSegments: number } {
  if (tier === 'high') return { radialSegments: 28, flakeCount: 130, eyeSegments: 20 };
  if (tier === 'medium') return { radialSegments: 20, flakeCount: 70, eyeSegments: 16 };
  return { radialSegments: 14, flakeCount: 34, eyeSegments: 12 };
}
