import type { CompanionPetType } from '../storage/personalContentSchema';
import type { EffectiveTimeOfDay } from './atmosphereCatalog';
import type { PetBehaviorState, PetPersonalityId } from './petCatalog';

/**
 * Reine Verhaltenslogik der Garten-Tiere (Begleiter und Wildtiere):
 * artabhängige Fress-/Trinkanimationen mit synchroner Aufnahme,
 * Persönlichkeits- und Tageszeit-Gewichte für autonomes Verhalten.
 * Deterministisch testbar; die 3D-Komponente wendet nur noch an.
 */

// ---------------------------------------------------------------------------
// A. Fress- und Trinkanimationen je Tierart
// ---------------------------------------------------------------------------

export type FeedingMode = 'eat' | 'drink';

export interface FeedingPose {
  /** Kopfneigung nach unten (rad, positiv = zur Schale). */
  headPitch: number;
  headYaw: number;
  headRoll: number;
  /** Rumpfneigung zur Schale (rad). */
  bodyPitch: number;
  /**
   * Aufnahme-Intensität 0..1 in diesem Moment: > 0 nur während des
   * eigentlichen Bisses/Schlabberns/Pickens, 0 während Kauen/Schlucken/
   * Umschauen. Hunger/Durst und Schalenstand ändern sich nur damit.
   */
  intake: number;
}

interface FeedingProfile {
  /** Dauer eines Biss-/Lap-Zyklus in Sekunden. */
  cycleSec: number;
  /** Anteil des Zyklus mit tatsächlicher Aufnahme (Rest: kauen/schlucken). */
  intakeFraction: number;
  dipPitch: number;
  /** Seitliches Wischen/Schütteln des Kopfes (Ente: Gründeln). */
  sweepYaw: number;
  /** Kau-/Schluck-Wippen des Kopfes in der Aufnahme-Pause. */
  chewAmp: number;
  chewHz: number;
  bodyPitch: number;
}

/**
 * Artprofile: Kaninchen knabbert schnell mit Kau-Pausen, Katze beißt
 * bedächtig, Hund frisst eifrig mit großen Bissen, Igel schnüffelt und
 * pickt kurz, Ente gründelt mit seitlichem Schnabel-Wischen.
 */
const EAT_PROFILES: Record<CompanionPetType, FeedingProfile> = {
  rabbit: { cycleSec: 0.9, intakeFraction: 0.45, dipPitch: 0.5, sweepYaw: 0.05, chewAmp: 0.045, chewHz: 9, bodyPitch: 0.2 },
  cat: { cycleSec: 1.6, intakeFraction: 0.4, dipPitch: 0.46, sweepYaw: 0.04, chewAmp: 0.03, chewHz: 5, bodyPitch: 0.22 },
  dog: { cycleSec: 1.1, intakeFraction: 0.55, dipPitch: 0.54, sweepYaw: 0.09, chewAmp: 0.05, chewHz: 6.5, bodyPitch: 0.26 },
  hedgehog: { cycleSec: 1.3, intakeFraction: 0.35, dipPitch: 0.42, sweepYaw: 0.16, chewAmp: 0.035, chewHz: 8, bodyPitch: 0.16 },
  duck: { cycleSec: 1.2, intakeFraction: 0.6, dipPitch: 0.48, sweepYaw: 0.34, chewAmp: 0.02, chewHz: 4, bodyPitch: 0.18 },
};

/** Trinken: Schlabbern (Hund/Katze), Tupfen (Kaninchen/Igel), Schöpfen+Kopf heben (Ente). */
const DRINK_PROFILES: Record<CompanionPetType, FeedingProfile> = {
  rabbit: { cycleSec: 0.8, intakeFraction: 0.5, dipPitch: 0.46, sweepYaw: 0.03, chewAmp: 0.03, chewHz: 8, bodyPitch: 0.18 },
  cat: { cycleSec: 0.7, intakeFraction: 0.65, dipPitch: 0.44, sweepYaw: 0.02, chewAmp: 0.015, chewHz: 6, bodyPitch: 0.2 },
  dog: { cycleSec: 0.6, intakeFraction: 0.7, dipPitch: 0.5, sweepYaw: 0.05, chewAmp: 0.02, chewHz: 7, bodyPitch: 0.24 },
  hedgehog: { cycleSec: 1.0, intakeFraction: 0.45, dipPitch: 0.4, sweepYaw: 0.1, chewAmp: 0.025, chewHz: 7, bodyPitch: 0.15 },
  duck: { cycleSec: 1.4, intakeFraction: 0.45, dipPitch: 0.52, sweepYaw: 0.12, chewAmp: 0.01, chewHz: 3, bodyPitch: 0.16 },
};

export function getFeedingProfile(
  type: CompanionPetType,
  mode: FeedingMode,
): FeedingProfile {
  return mode === 'eat' ? EAT_PROFILES[type] : DRINK_PROFILES[type];
}

/**
 * Pose + Aufnahme zu einem Zeitpunkt der Fress-/Trinkanimation.
 * `elapsedSec` läuft ab Animationsbeginn; ein Zyklus besteht aus
 * Eintauchen/Aufnahme und Kopf heben/Kauen (intake = 0).
 */
export function sampleFeedingPose(
  type: CompanionPetType,
  mode: FeedingMode,
  elapsedSec: number,
): FeedingPose {
  const p = getFeedingProfile(type, mode);
  const phase = ((elapsedSec % p.cycleSec) + p.cycleSec) % p.cycleSec / p.cycleSec;
  if (phase < p.intakeFraction) {
    // Eintauchen und aufnehmen: weiche Glocke, Maximum in der Mitte.
    const u = phase / p.intakeFraction;
    const bell = Math.sin(u * Math.PI);
    return {
      headPitch: p.dipPitch * (0.55 + 0.45 * bell),
      headYaw: Math.sin(u * Math.PI * 2) * p.sweepYaw,
      headRoll: Math.sin(u * Math.PI * 2) * p.sweepYaw * 0.35,
      bodyPitch: p.bodyPitch * (0.7 + 0.3 * bell),
      intake: bell,
    };
  }
  // Kauen/Schlucken/Umschauen: Kopf oben, kleines Kau-Wippen, keine Aufnahme.
  const u = (phase - p.intakeFraction) / (1 - p.intakeFraction);
  const chew = Math.sin(elapsedSec * p.chewHz * Math.PI * 2) * p.chewAmp;
  const lift = Math.sin(u * Math.PI);
  return {
    headPitch: p.dipPitch * 0.45 - lift * 0.14 + chew,
    headYaw: Math.sin(u * Math.PI * 2) * p.sweepYaw * 0.6,
    headRoll: chew * 0.6,
    bodyPitch: p.bodyPitch * 0.75,
    intake: 0,
  };
}

export interface FeedingStepInput {
  /** Hunger bzw. Durst 0..100 (100 = satt). */
  need: number;
  /** Schalenstand 0..1, oder null bei Handfütterung ohne Schale. */
  bowlLevel: number | null;
  deltaSec: number;
  /** Aufnahme-Intensität aus sampleFeedingPose (0..1). */
  intake: number;
  /** Bedarfspunkte pro Sekunde bei voller Aufnahme. */
  needRatePerSec: number;
  /** Schalenverbrauch (0..1) pro Sekunde bei voller Aufnahme. */
  bowlRatePerSec: number;
}

export interface FeedingStepResult {
  need: number;
  /** Tatsächlich entnommene Schalenmenge (>= 0). */
  bowlUsed: number;
  /** Schale leer: Tier hört auf, auch wenn noch hungrig. */
  bowlEmpty: boolean;
  satiated: boolean;
}

/**
 * Ein Zeitschritt Fressen/Trinken: Bedarf steigt und Schale leert sich
 * ausschließlich proportional zur Aufnahme der Animation. Reicht die
 * Schale nicht, wird beides anteilig gekappt.
 */
export function stepFeedingIntake(input: FeedingStepInput): FeedingStepResult {
  const delta = Math.max(0, input.deltaSec);
  const intake = Math.min(1, Math.max(0, input.intake));
  const wantedNeed = delta * intake * input.needRatePerSec;
  const wantedBowl = delta * intake * input.bowlRatePerSec;
  let scale = 1;
  if (input.bowlLevel !== null && wantedBowl > 0) {
    scale = Math.min(1, Math.max(0, input.bowlLevel) / wantedBowl);
  }
  const need = Math.min(100, input.need + wantedNeed * scale);
  const bowlUsed = input.bowlLevel === null ? 0 : wantedBowl * scale;
  return {
    need,
    bowlUsed,
    bowlEmpty:
      input.bowlLevel !== null && input.bowlLevel - bowlUsed <= 0.001,
    satiated: need >= 99.5,
  };
}

// ---------------------------------------------------------------------------
// C/D. Persönlichkeit + Tageszeit: autonome Verhaltensgewichte
// ---------------------------------------------------------------------------

export type Chronotype = 'diurnal' | 'crepuscular' | 'nocturnal';

/** Igel sind nachtaktiv, Kaninchen/Katze dämmerungsaktiv, Hund/Ente tagaktiv. */
export const SPECIES_CHRONOTYPE: Record<CompanionPetType, Chronotype> = {
  rabbit: 'crepuscular',
  cat: 'crepuscular',
  dog: 'diurnal',
  hedgehog: 'nocturnal',
  duck: 'diurnal',
};

/** Aktivitätsfaktor der Art zur Tageszeit (1 = normal). */
export function speciesActivityFactor(
  type: CompanionPetType,
  timeOfDay: EffectiveTimeOfDay,
): number {
  const chrono = SPECIES_CHRONOTYPE[type];
  if (chrono === 'nocturnal') {
    return timeOfDay === 'night'
      ? 1.6
      : timeOfDay === 'golden'
        ? 1.3
        : timeOfDay === 'morning'
          ? 0.5
          : 0.4;
  }
  if (chrono === 'crepuscular') {
    return timeOfDay === 'morning' || timeOfDay === 'golden'
      ? 1.35
      : timeOfDay === 'night'
        ? type === 'cat'
          ? 1.15
          : 0.55
        : 0.9;
  }
  return timeOfDay === 'night'
    ? 0.3
    : timeOfDay === 'golden'
      ? 0.95
      : 1.15;
}

/**
 * Ob das Tier jetzt sein Habitat zum Schlafen aufsucht. Nachtaktive
 * ruhen tagsüber, Tagaktive nachts, Dämmerungsaktive nur bei wenig
 * Energie nachts. Wildtiere folgen dem Rhythmus strenger.
 */
export function shouldSeekSleep(
  type: CompanionPetType,
  timeOfDay: EffectiveTimeOfDay,
  energy: number,
  isWild: boolean,
): boolean {
  if (energy < 34) return true;
  const chrono = SPECIES_CHRONOTYPE[type];
  if (chrono === 'nocturnal') {
    return (
      (timeOfDay === 'day' || timeOfDay === 'morning') &&
      energy < (isWild ? 82 : 68)
    );
  }
  if (chrono === 'crepuscular') {
    return timeOfDay === 'night' && energy < (isWild ? 72 : 60);
  }
  return timeOfDay === 'night' && (isWild || energy < 76);
}

export interface AutonomousWeights {
  walk: number;
  forage: number;
  idle: number;
  groom: number;
  play: number;
  sit: number;
  sleep: number;
}

const PLAYFULNESS: Record<PetPersonalityId, number> = {
  playful: 0.18,
  curious: 0.09,
  cuddly: 0.07,
  'water-lover': 0.06,
  cozy: 0.03,
};

/**
 * Verhaltensgewichte aus Persönlichkeit, Art-Chronotyp, Tageszeit und
 * Energie. Erhält die bisherigen Anteile (Forage als Teil von Walk,
 * Groom als Teil von Idle) und ergänzt autonomes Spielen, das vorher
 * nie von selbst eintrat. Ergebnis ist auf Summe 1 normiert.
 */
export function autonomousWeights(input: {
  personalityId: PetPersonalityId;
  baseWeights: { walk: number; idle: number; sit: number; sleep: number };
  type: CompanionPetType;
  timeOfDay: EffectiveTimeOfDay;
  energy: number;
  growthStage: 'juvenile' | 'adolescent' | 'adult';
}): AutonomousWeights {
  const { baseWeights } = input;
  const activity = speciesActivityFactor(input.type, input.timeOfDay);
  const tired = input.energy < 40 ? 0.45 : input.energy < 60 ? 0.75 : 1;
  const youngBoost =
    input.growthStage === 'juvenile'
      ? 1.8
      : input.growthStage === 'adolescent'
        ? 1.35
        : 1;

  const weights: AutonomousWeights = {
    walk: baseWeights.walk * 0.72 * activity * tired,
    forage: baseWeights.walk * 0.28 * activity,
    idle: baseWeights.idle * 0.6,
    groom: baseWeights.idle * 0.4,
    play:
      PLAYFULNESS[input.personalityId] * activity * tired * youngBoost,
    sit: baseWeights.sit,
    // Ruhephase der Art: Schlafgewicht steigt, wenn Aktivität sinkt.
    sleep: baseWeights.sleep * Math.max(0.25, 1.7 - activity) * (2 - tired),
  };
  const total = Object.values(weights).reduce((sum, w) => sum + w, 0);
  for (const key of Object.keys(weights) as Array<keyof AutonomousWeights>) {
    weights[key] /= total;
  }
  return weights;
}

/** Zustand zu einem Zufallswert r in [0,1) gemäß den Gewichten. */
export function pickAutonomousState(
  weights: AutonomousWeights,
  r: number,
): PetBehaviorState {
  const order: Array<keyof AutonomousWeights> = [
    'walk',
    'forage',
    'play',
    'idle',
    'groom',
    'sit',
    'sleep',
  ];
  let acc = 0;
  for (const key of order) {
    acc += weights[key];
    if (r < acc) return key;
  }
  return 'idle';
}

/**
 * Sozialer Abstand, den eine Persönlichkeit zu anderen Tieren sucht:
 * Verschmuste/Verspielte nähern sich, Gemütliche halten Abstand.
 */
export function socialApproachDistance(personalityId: PetPersonalityId): number {
  switch (personalityId) {
    case 'cuddly':
      return 1.1;
    case 'playful':
      return 1.4;
    case 'curious':
      return 1.8;
    case 'water-lover':
      return 2.2;
    case 'cozy':
      return 3.2;
  }
}

/** Artabhängiges Gang-/Atemprofil für die 3D-Animation. */
export interface GaitProfile {
  /** Beinschwung-Amplitude (rad); 0 = Hoppeln statt Schritte. */
  legSwing: number;
  /** Skalierung der Gewichtsverlagerung (Ente watschelt stärker). */
  weightShiftScale: number;
  /** Atemzüge pro Minute in Ruhe. */
  breathsPerMinute: number;
}

const GAIT_PROFILES: Record<CompanionPetType, GaitProfile> = {
  rabbit: { legSwing: 0, weightShiftScale: 0.55, breathsPerMinute: 42 },
  cat: { legSwing: 0.4, weightShiftScale: 0.8, breathsPerMinute: 26 },
  dog: { legSwing: 0.46, weightShiftScale: 1.0, breathsPerMinute: 22 },
  hedgehog: { legSwing: 0.3, weightShiftScale: 0.7, breathsPerMinute: 34 },
  duck: { legSwing: 0.52, weightShiftScale: 1.45, breathsPerMinute: 28 },
};

export function getGaitProfile(type: CompanionPetType): GaitProfile {
  return GAIT_PROFILES[type];
}
