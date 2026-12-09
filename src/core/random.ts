/**
 * Seedbarer Zufall für Spielmechanik und Weltgenerierung.
 *
 * Alles, was in Spielstände einfließt oder reproduzierbar sein soll
 * (Pflanzengenetik, Gießmenge, IDs, Pflanzrotation), zieht seine
 * Zufallszahlen von hier statt direkt aus `Math.random`. Funktionen
 * akzeptieren eine injizierbare {@link RandomSource}; ohne Angabe nutzen
 * sie den geteilten {@link gameRandom}-Generator, der beim Start aus
 * Entropie geseedet wird – das bisherige, nicht-deterministische
 * Spielverhalten bleibt damit erhalten. Tests übergeben einen festen
 * Seed und bekommen exakt reproduzierbare Ergebnisse.
 *
 * Rein kosmetischer Zufall (Audio, Wetter-Partikel, Pet-Animation) darf
 * weiterhin `Math.random` nutzen und ist an den jeweiligen Stellen als
 * kosmetisch kommentiert.
 */

/** Liefert eine gleichverteilte Zufallszahl in [0, 1), wie `Math.random`. */
export type RandomSource = () => number;

export interface SeededRandom {
  /** Nächste Zufallszahl in [0, 1). */
  next: RandomSource;
  /** Zufallszahl in [min, max). */
  range(min: number, max: number): number;
  /** Ganze Zahl in [min, maxExclusive). */
  int(min: number, maxExclusive: number): number;
  /** `true` mit Wahrscheinlichkeit `probability` (wird auf [0, 1] geklemmt). */
  chance(probability: number): boolean;
  /** Zufälliges Element oder `undefined` bei leerem Array. */
  pick<T>(items: readonly T[]): T | undefined;
  /**
   * Base36-Suffix fester Länge für IDs, z. B. `plant-<timestamp>-<suffix>`.
   * Anders als `Math.random().toString(36).slice(...)` ist die Länge
   * garantiert, das Format bleibt für bestehende Spielstände gleich.
   */
  idSuffix(length?: number): string;
}

/**
 * Hashes einen Seed (Zahl oder String) auf eine uint32-Zahl (FNV-1a für
 * Strings), damit auch sprechende Seeds wie `"vanessa-garten"` gehen.
 */
export function hashSeed(seed: number | string): number {
  if (typeof seed === 'number') {
    return Math.floor(seed) >>> 0;
  }
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/**
 * mulberry32: kleiner, schneller 32-Bit-PRNG mit guter Verteilung für
 * Spielzwecke. Gleicher Seed ⇒ exakt gleiche Sequenz.
 */
export function mulberry32(seed: number): RandomSource {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ID_SUFFIX_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

export function createSeededRandom(seed: number | string): SeededRandom {
  const next = mulberry32(hashSeed(seed));
  return {
    next,
    range(min, max) {
      return min + next() * (max - min);
    },
    int(min, maxExclusive) {
      return min + Math.floor(next() * (maxExclusive - min));
    },
    chance(probability) {
      return next() < Math.max(0, Math.min(1, probability));
    },
    pick(items) {
      if (items.length === 0) return undefined;
      return items[Math.floor(next() * items.length)];
    },
    idSuffix(length = 4) {
      let suffix = '';
      for (let i = 0; i < length; i++) {
        suffix += ID_SUFFIX_ALPHABET[Math.floor(next() * ID_SUFFIX_ALPHABET.length)];
      }
      return suffix;
    },
  };
}

/**
 * Geteilter Generator für die laufende Spielsitzung. Wird einmalig aus
 * Zeitstempel und `Math.random` geseedet, damit sich das Spiel wie bisher
 * bei jedem Start anders anfühlt; alle Mechanik-Ziehungen laufen danach
 * über diese eine, bei Bedarf reproduzierbare Sequenz.
 */
export const gameRandom: SeededRandom = createSeededRandom(
  (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0,
);
