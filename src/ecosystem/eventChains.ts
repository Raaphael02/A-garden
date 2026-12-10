import type { RandomSource } from '../core/random';
import type { AreaId } from '../storage/saveSchema';
import type { EffectiveWeatherMode } from '../world/atmosphereCatalog';
import { clamp, clamp01 } from './ecosystemMath';

/**
 * Ereignisketten (reine Logik, Zustandsmaschine mit Cooldowns).
 *
 * Naturereignisse laufen als Kette statt als Einmal-Effekt, z. B.
 * Sturm → umgefallener Ast → neuer Lebensraum → Tieransiedlung →
 * etabliert → verrottet (Cooldown, erst danach wieder auslösbar).
 * Übergänge brauchen Mindestdauer plus Umgebungs-Bedingungen und
 * eine seedbare Zufallsziehung, damit Tests deterministisch sind.
 */

export type EventChainKind = 'storm-branch' | 'drought-seedbank' | 'bloom-pollinators';

export type EventChainStage =
  | 'impact'
  | 'habitat'
  | 'colonization'
  | 'established'
  | 'decayed';

export interface EventChainState {
  id: string;
  kind: EventChainKind;
  areaId: AreaId;
  stage: EventChainStage;
  /** Zeitpunkt (ms) des Eintritts in die aktuelle Stufe. */
  stageSinceMs: number;
  /** Vor diesem Zeitpunkt (ms) darf die Kette nicht neu starten. */
  cooldownUntilMs: number;
  /** Stärke des Auslösers 0..1. */
  intensity: number;
  /** Lebensraum-Qualität 0..1, wächst mit der Kette. */
  habitatQuality: number;
  /** Angesiedelte Tiere/Insekten (ab colonization > 0). */
  occupants: number;
}

interface ChainDefinition {
  /** Mindestdauer je Stufe in ms (decayed = Cooldown-Dauer). */
  stageDurationMs: Record<EventChainStage, number>;
  /** Übergangswahrscheinlichkeit pro Prüfung, wenn Bedingungen passen. */
  transitionChance: number;
}

export const EVENT_CHAIN_DEFINITIONS: Record<EventChainKind, ChainDefinition> = {
  'storm-branch': {
    stageDurationMs: {
      impact: 60_000,
      habitat: 240_000,
      colonization: 300_000,
      established: 900_000,
      decayed: 600_000,
    },
    transitionChance: 0.75,
  },
  'drought-seedbank': {
    stageDurationMs: {
      impact: 120_000,
      habitat: 300_000,
      colonization: 240_000,
      established: 720_000,
      decayed: 480_000,
    },
    transitionChance: 0.7,
  },
  'bloom-pollinators': {
    stageDurationMs: {
      impact: 45_000,
      habitat: 180_000,
      colonization: 180_000,
      established: 600_000,
      decayed: 420_000,
    },
    transitionChance: 0.8,
  },
};

const NEXT_STAGE: Record<EventChainStage, EventChainStage | null> = {
  impact: 'habitat',
  habitat: 'colonization',
  colonization: 'established',
  established: 'decayed',
  decayed: null,
};

export interface EventTriggerContext {
  weather: EffectiveWeatherMode;
  /** Windstärke ~0..1.6. */
  windStrength: number;
  /** Bodenfeuchte 0..1. */
  soilMoisture: number;
  temperatureC: number;
  /** Blühende Pflanzen in der Nähe. */
  bloomingPlants: number;
}

/**
 * Auslöse-Stärke 0..1 einer Kette unter den aktuellen Bedingungen;
 * 0 = Bedingungen reichen nicht (z. B. kein Sturm, kein Ast).
 */
export function eventTriggerIntensity(
  kind: EventChainKind,
  context: EventTriggerContext,
): number {
  switch (kind) {
    case 'storm-branch': {
      const storm =
        context.weather === 'thunderstorm'
          ? 0.55
          : context.weather === 'heavy-rain'
            ? 0.3
            : 0;
      return clamp01(storm + clamp01((context.windStrength - 0.85) / 0.8) * 0.6);
    }
    case 'drought-seedbank':
      return context.soilMoisture < 0.22 && context.temperatureC > 20
        ? clamp01((0.22 - context.soilMoisture) * 3 + (context.temperatureC - 20) / 30)
        : 0;
    case 'bloom-pollinators':
      return context.bloomingPlants >= 3 && context.temperatureC >= 12
        ? clamp01(0.35 + context.bloomingPlants * 0.09)
        : 0;
  }
}

export function canTriggerEventChain(
  existing: EventChainState | null,
  nowMs: number,
): boolean {
  if (!existing) return true;
  return existing.stage === 'decayed' && nowMs >= existing.cooldownUntilMs;
}

/** Startet eine Kette, oder `null` bei Cooldown/zu schwachem Auslöser. */
export function triggerEventChain(
  id: string,
  kind: EventChainKind,
  areaId: AreaId,
  nowMs: number,
  context: EventTriggerContext,
  existing: EventChainState | null = null,
): EventChainState | null {
  if (!canTriggerEventChain(existing, nowMs)) return null;
  const intensity = eventTriggerIntensity(kind, context);
  if (intensity < 0.35) return null;
  return {
    id,
    kind,
    areaId,
    stage: 'impact',
    stageSinceMs: nowMs,
    cooldownUntilMs: 0,
    intensity,
    habitatQuality: 0.15 + intensity * 0.25,
    occupants: 0,
  };
}

export interface EventChainAdvanceContext extends EventTriggerContext {
  nowMs: number;
  rng: RandomSource;
}

export interface EventChainAdvanceResult {
  state: EventChainState;
  /** Neue Stufe, falls in diesem Schritt gewechselt wurde. */
  transitionedTo: EventChainStage | null;
}

function stageConditionsMet(
  state: EventChainState,
  next: EventChainStage,
  context: EventChainAdvanceContext,
): boolean {
  if (next === 'decayed') return true;
  switch (state.kind) {
    case 'storm-branch':
      // Ansiedlung braucht Ruhe nach dem Sturm und etwas Feuchte.
      return next !== 'colonization' || (context.windStrength < 0.9 && context.soilMoisture > 0.18);
    case 'drought-seedbank':
      // Samenbank keimt erst, wenn wieder Wasser kommt.
      return next !== 'colonization' || context.soilMoisture > 0.35;
    case 'bloom-pollinators':
      return context.temperatureC >= 10 && context.weather !== 'thunderstorm';
  }
}

/**
 * Ein Prüf-Schritt der Zustandsmaschine. Wechsel nur nach
 * Mindestdauer, bei passenden Bedingungen und bestandener
 * Zufallsziehung; `decayed` setzt den Cooldown. Reine Funktion:
 * der Eingabezustand wird nicht verändert.
 */
export function advanceEventChain(
  state: EventChainState,
  context: EventChainAdvanceContext,
): EventChainAdvanceResult {
  const definition = EVENT_CHAIN_DEFINITIONS[state.kind];
  const next = NEXT_STAGE[state.stage];
  if (!next) return { state, transitionedTo: null };
  const elapsed = context.nowMs - state.stageSinceMs;
  if (elapsed < definition.stageDurationMs[state.stage]) {
    return { state, transitionedTo: null };
  }
  if (!stageConditionsMet(state, next, context)) {
    return { state, transitionedTo: null };
  }
  if (context.rng() >= definition.transitionChance) {
    return { state, transitionedTo: null };
  }

  const habitatQuality = clamp01(
    state.habitatQuality +
      (next === 'habitat' ? 0.3 : next === 'colonization' ? 0.2 : next === 'established' ? 0.15 : -0.5),
  );
  const occupants =
    next === 'colonization'
      ? Math.max(1, Math.round(2 + state.intensity * 5))
      : next === 'established'
        ? state.occupants + Math.max(1, Math.round(state.occupants * 0.5))
        : next === 'decayed'
          ? 0
          : state.occupants;

  return {
    state: {
      ...state,
      stage: next,
      stageSinceMs: context.nowMs,
      cooldownUntilMs:
        next === 'decayed'
          ? context.nowMs + definition.stageDurationMs.decayed
          : state.cooldownUntilMs,
      habitatQuality,
      occupants,
    },
    transitionedTo: next,
  };
}

export interface EventChainEffects {
  /** Nährstoff-Bonus für Pflanzen der Zone, 0..~0.25. */
  nutrientBonus: number;
  /** Zusätzliche Feuchte-Rückhaltung 0..~0.2. */
  moistureRetention: number;
  /** Anziehung für Wildtiere 0..1. */
  wildlifeAttraction: number;
  /** Wachstums-Multiplikator 1..~1.08. */
  growthFactor: number;
}

/** Welt-Effekte der aktuellen Stufe (für Wachstum/Wildlife-Verbraucher). */
export function eventChainEffects(state: EventChainState): EventChainEffects {
  const q = clamp01(state.habitatQuality);
  switch (state.stage) {
    case 'impact':
      return { nutrientBonus: 0, moistureRetention: 0, wildlifeAttraction: 0.1 * q, growthFactor: 1 };
    case 'habitat':
      return { nutrientBonus: 0.08 * q, moistureRetention: 0.12 * q, wildlifeAttraction: 0.45 * q, growthFactor: 1 + 0.03 * q };
    case 'colonization':
      return { nutrientBonus: 0.14 * q, moistureRetention: 0.16 * q, wildlifeAttraction: 0.75 * q, growthFactor: 1 + 0.05 * q };
    case 'established':
      return { nutrientBonus: 0.2 * q, moistureRetention: 0.2 * q, wildlifeAttraction: q, growthFactor: 1 + 0.08 * q };
    case 'decayed':
      return { nutrientBonus: 0.1 * q, moistureRetention: 0.05 * q, wildlifeAttraction: 0.15 * q, growthFactor: 1 + 0.02 * q };
  }
}

/** Summe der Effekte mehrerer Ketten einer Zone, gedeckelt. */
export function combinedEventChainEffects(
  states: readonly EventChainState[],
): EventChainEffects {
  const total: EventChainEffects = {
    nutrientBonus: 0,
    moistureRetention: 0,
    wildlifeAttraction: 0,
    growthFactor: 1,
  };
  for (const state of states) {
    const effects = eventChainEffects(state);
    total.nutrientBonus += effects.nutrientBonus;
    total.moistureRetention += effects.moistureRetention;
    total.wildlifeAttraction += effects.wildlifeAttraction;
    total.growthFactor *= effects.growthFactor;
  }
  total.nutrientBonus = clamp(total.nutrientBonus, 0, 0.35);
  total.moistureRetention = clamp(total.moistureRetention, 0, 0.3);
  total.wildlifeAttraction = clamp01(total.wildlifeAttraction);
  total.growthFactor = clamp(total.growthFactor, 1, 1.15);
  return total;
}
