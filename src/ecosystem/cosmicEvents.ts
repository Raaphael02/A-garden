import { createSeededRandom, hashSeed } from '../core/random';
import { clamp, clamp01, smoothstep } from './ecosystemMath';

/**
 * Kosmische Ereignisse (reine Logik): Sternschnuppen, Meteorschauer
 * und Polarlichter als terminierte Ereignisse einer Nacht statt
 * fester Periodik. Der Nachtplan ist deterministisch aus Seed +
 * Nacht-Index abgeleitet (gleiche Nacht ⇒ gleicher Himmel, auch nach
 * Neuladen), das Sampling liefert Welt-Effekt-Parameter für Himmel,
 * Licht und magisches Wachstum.
 */

export type CosmicEventKind = 'shooting-star' | 'meteor-shower' | 'aurora';

export interface CosmicEvent {
  id: string;
  kind: CosmicEventKind;
  /** Start in Sekunden seit Nachtbeginn. */
  startSec: number;
  durationSec: number;
  /** Spitzen-Intensität 0..1. */
  peakIntensity: number;
  /** Himmelsrichtung des Ereignisses (Radiant) für Renderer. */
  azimuthRad: number;
}

export interface CosmicNightSchedule {
  seed: number;
  nightIndex: number;
  nightDurationSec: number;
  events: CosmicEvent[];
}

export const DEFAULT_NIGHT_DURATION_SEC = 600;

/**
 * Erzeugt den Plan einer Nacht: 2–5 einzelne Sternschnuppen, mit
 * Wahrscheinlichkeit ein Meteorschauer-Fenster und ein Polarlicht-
 * Fenster. Alle Zeiten liegen innerhalb der Nacht.
 */
export function scheduleCosmicNight(
  seed: number | string,
  nightIndex: number,
  nightDurationSec: number = DEFAULT_NIGHT_DURATION_SEC,
): CosmicNightSchedule {
  const duration = Math.max(60, nightDurationSec);
  const seedNumber = hashSeed(seed);
  const rng = createSeededRandom(
    (seedNumber ^ Math.imul(Math.trunc(nightIndex) + 1, 0x9e3779b9)) >>> 0,
  );
  const events: CosmicEvent[] = [];

  const shootingStars = rng.int(2, 6);
  for (let i = 0; i < shootingStars; i++) {
    events.push({
      id: `shooting-star-${nightIndex}-${i}`,
      kind: 'shooting-star',
      startSec: rng.range(10, duration - 20),
      durationSec: rng.range(1.2, 2.6),
      peakIntensity: rng.range(0.45, 1),
      azimuthRad: rng.range(0, Math.PI * 2),
    });
  }

  if (rng.chance(0.45)) {
    const showerDuration = rng.range(45, 110);
    events.push({
      id: `meteor-shower-${nightIndex}`,
      kind: 'meteor-shower',
      startSec: rng.range(20, Math.max(21, duration - showerDuration - 10)),
      durationSec: showerDuration,
      peakIntensity: rng.range(0.5, 1),
      azimuthRad: rng.range(0, Math.PI * 2),
    });
  }

  if (rng.chance(0.55)) {
    const auroraDuration = rng.range(90, 240);
    events.push({
      id: `aurora-${nightIndex}`,
      kind: 'aurora',
      startSec: rng.range(0, Math.max(1, duration - auroraDuration)),
      durationSec: auroraDuration,
      peakIntensity: rng.range(0.35, 1),
      azimuthRad: rng.range(-0.7, 0.7), // Polarlicht Richtung Norden
    });
  }

  events.sort((a, b) => a.startSec - b.startSec || a.id.localeCompare(b.id));
  return { seed: seedNumber, nightIndex, nightDurationSec: duration, events };
}

export interface CosmicSampleConditions {
  /** Sternen-Sichtbarkeit 0..1 (Nacht/Tageszeit), Standard 1. */
  starIntensity?: number;
  /** Bewölkung 0..1, Standard 0. */
  cloudCover?: number;
  /** Mond-Beleuchtung 0..1, Standard 0.3. */
  moonIllumination?: number;
  /** Polarlicht-Affinität der Fläche 0..1, Standard 0.3. */
  auroraAffinity?: number;
}

export interface ActiveCosmicEvent extends CosmicEvent {
  /** Aktuelle Intensität inkl. Hüllkurve und Sichtbarkeit, 0..1. */
  intensity: number;
  /** Fortschritt 0..1 innerhalb des Ereignisses. */
  progress: number;
}

export interface CosmicWorldEffects {
  active: ActiveCosmicEvent[];
  /** Zusätzliche Himmelshelligkeit 0..~0.35. */
  skyBrightness: number;
  /** Polarlicht-Stärke 0..1. */
  auroraStrength: number;
  /** Meteore pro Minute (Schauer + Einzelereignisse). */
  meteorRatePerMin: number;
  /** Sanfter Wachstums-Bonus magischer Pflanzen, 1..~1.06. */
  magicGrowthFactor: number;
  /** Aktivitäts-Faktor nachtaktiver Tiere, 1..~1.2. */
  nocturnalActivityFactor: number;
}

/** Weiche Hüllkurve: Anstieg, Plateau, Abklingen (kein hartes Blinken). */
export function cosmicEventEnvelope(event: CosmicEvent, timeSec: number): number {
  if (timeSec < event.startSec || timeSec > event.startSec + event.durationSec) {
    return 0;
  }
  const progress = (timeSec - event.startSec) / event.durationSec;
  const fadeIn = event.kind === 'shooting-star' ? 0.18 : 0.25;
  return smoothstep(0, fadeIn, progress) * (1 - smoothstep(1 - fadeIn, 1, progress));
}

export function sampleCosmicEvents(
  schedule: CosmicNightSchedule,
  timeSec: number,
  conditions: CosmicSampleConditions = {},
): CosmicWorldEffects {
  const starIntensity = clamp01(conditions.starIntensity ?? 1);
  const cloudCover = clamp01(conditions.cloudCover ?? 0);
  const moon = clamp01(conditions.moonIllumination ?? 0.3);
  const auroraAffinity = clamp01(conditions.auroraAffinity ?? 0.3);
  // Wolken und Vollmond schlucken schwache Ereignisse zuerst.
  const visibility = starIntensity * (1 - cloudCover * 0.9) * (1 - moon * 0.35);

  const active: ActiveCosmicEvent[] = [];
  let auroraStrength = 0;
  let meteorRatePerMin = 0;
  let skyBrightness = 0;

  for (const event of schedule.events) {
    const envelope = cosmicEventEnvelope(event, timeSec);
    if (envelope <= 0) continue;
    const kindVisibility =
      event.kind === 'aurora' ? visibility * auroraAffinity : visibility;
    const intensity = clamp01(event.peakIntensity * envelope * kindVisibility);
    if (intensity <= 0.01) continue;
    active.push({
      ...event,
      intensity,
      progress: clamp01((timeSec - event.startSec) / event.durationSec),
    });
    if (event.kind === 'aurora') {
      auroraStrength = Math.max(auroraStrength, intensity);
      skyBrightness += intensity * 0.22;
    } else if (event.kind === 'meteor-shower') {
      meteorRatePerMin += intensity * 42;
      skyBrightness += intensity * 0.08;
    } else {
      meteorRatePerMin += intensity * 6;
      skyBrightness += intensity * 0.12;
    }
  }

  const wonder = clamp01(auroraStrength * 0.7 + Math.min(1, meteorRatePerMin / 42) * 0.5);
  return {
    active,
    skyBrightness: clamp(skyBrightness, 0, 0.35),
    auroraStrength,
    meteorRatePerMin,
    magicGrowthFactor: 1 + wonder * 0.06,
    nocturnalActivityFactor: 1 + wonder * 0.2,
  };
}

/** Nächstes Ereignis nach `timeSec` (für Hinweise/Teleskop), oder null. */
export function nextCosmicEvent(
  schedule: CosmicNightSchedule,
  timeSec: number,
): CosmicEvent | null {
  return schedule.events.find((event) => event.startSec > timeSec) ?? null;
}
