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
