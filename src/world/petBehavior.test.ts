import { describe, expect, it } from 'vitest';
import {
  autonomousWeights,
  getFeedingProfile,
  pickAutonomousState,
  sampleFeedingPose,
  shouldSeekSleep,
  socialApproachDistance,
  speciesActivityFactor,
  stepFeedingIntake,
} from './petBehavior';
import { PET_PERSONALITY_MAP } from './petCatalog';

const SPECIES = ['rabbit', 'cat', 'dog', 'hedgehog', 'duck'] as const;

describe('sampleFeedingPose', () => {
  it('has intake only during the bite/lap phase, never while chewing', () => {
    for (const type of SPECIES) {
      for (const mode of ['eat', 'drink'] as const) {
        const profile = getFeedingProfile(type, mode);
        let sawIntake = false;
        let sawChewPause = false;
        for (let t = 0; t < profile.cycleSec * 2; t += 0.02) {
          const pose = sampleFeedingPose(type, mode, t);
          const phase = (t % profile.cycleSec) / profile.cycleSec;
          if (phase >= profile.intakeFraction) {
            expect(pose.intake).toBe(0);
            sawChewPause = true;
          } else if (pose.intake > 0.5) {
            sawIntake = true;
            // Kopf ist beim Aufnehmen tiefer als beim Kauen.
            expect(pose.headPitch).toBeGreaterThan(profile.dipPitch * 0.75);
          }
        }
        expect(sawIntake).toBe(true);
        expect(sawChewPause).toBe(true);
      }
    }
  });

  it('gives each species a distinct feeding motion', () => {
    // Ente gründelt seitlich, Katze kaum; Hund taucht tiefer als Igel.
    const duck = getFeedingProfile('duck', 'eat');
    const cat = getFeedingProfile('cat', 'eat');
    expect(duck.sweepYaw).toBeGreaterThan(cat.sweepYaw * 4);
    expect(getFeedingProfile('dog', 'eat').dipPitch).toBeGreaterThan(
      getFeedingProfile('hedgehog', 'eat').dipPitch,
    );
    // Kaninchen knabbert schneller als die Katze beißt.
    expect(getFeedingProfile('rabbit', 'eat').cycleSec).toBeLessThan(
      cat.cycleSec,
    );
    // Ente hebt beim Trinken den Kopf (langer Zyklus, kurze Aufnahme).
    const duckDrink = getFeedingProfile('duck', 'drink');
    expect(duckDrink.cycleSec).toBeGreaterThan(
      getFeedingProfile('dog', 'drink').cycleSec,
    );
    expect(duckDrink.intakeFraction).toBeLessThan(0.5);
  });
});

describe('stepFeedingIntake', () => {
  const base = {
    need: 50,
    bowlLevel: 0.9,
    deltaSec: 1,
    needRatePerSec: 15,
    bowlRatePerSec: 0.02,
  };

  it('raises need and drains the bowl only while intake happens', () => {
    const chewing = stepFeedingIntake({ ...base, intake: 0 });
    expect(chewing.need).toBe(50);
    expect(chewing.bowlUsed).toBe(0);

    const biting = stepFeedingIntake({ ...base, intake: 1 });
    expect(biting.need).toBe(65);
    expect(biting.bowlUsed).toBeCloseTo(0.02);
    expect(biting.bowlEmpty).toBe(false);
  });

  it('caps both need gain and bowl use when the bowl runs dry', () => {
    const result = stepFeedingIntake({ ...base, bowlLevel: 0.01, intake: 1 });
    expect(result.bowlUsed).toBeCloseTo(0.01);
    expect(result.need).toBeCloseTo(57.5);
    expect(result.bowlEmpty).toBe(true);
  });

  it('hand feeding works without a bowl and stops at satiation', () => {
    const result = stepFeedingIntake({
      ...base,
      need: 95,
      bowlLevel: null,
      intake: 1,
    });
    expect(result.need).toBe(100);
    expect(result.bowlUsed).toBe(0);
    expect(result.satiated).toBe(true);
  });
});

describe('speciesActivityFactor / shouldSeekSleep', () => {
  it('hedgehogs are nocturnal, ducks diurnal, rabbits crepuscular', () => {
    expect(speciesActivityFactor('hedgehog', 'night')).toBeGreaterThan(
      speciesActivityFactor('hedgehog', 'day'),
    );
    expect(speciesActivityFactor('duck', 'day')).toBeGreaterThan(
      speciesActivityFactor('duck', 'night'),
    );
    expect(speciesActivityFactor('rabbit', 'golden')).toBeGreaterThan(
      speciesActivityFactor('rabbit', 'night'),
    );
    expect(speciesActivityFactor('cat', 'night')).toBeGreaterThan(1);
  });

  it('sleep seeking follows the chronotype instead of only the night', () => {
    // Wilder Igel ruht tagsüber, ist nachts unterwegs.
    expect(shouldSeekSleep('hedgehog', 'day', 70, true)).toBe(true);
    expect(shouldSeekSleep('hedgehog', 'night', 70, true)).toBe(false);
    // Ente schläft nachts, tagsüber nicht.
    expect(shouldSeekSleep('duck', 'night', 90, true)).toBe(true);
    expect(shouldSeekSleep('duck', 'day', 90, true)).toBe(false);
    // Begleiter-Kaninchen bleibt abends/nachts wach, solange Energie reicht.
    expect(shouldSeekSleep('rabbit', 'night', 80, false)).toBe(false);
    expect(shouldSeekSleep('rabbit', 'night', 50, false)).toBe(true);
    // Erschöpfung schlägt jeden Rhythmus.
    expect(shouldSeekSleep('hedgehog', 'night', 20, false)).toBe(true);
  });
});

describe('autonomousWeights', () => {
  const weightsFor = (
    personalityId: keyof typeof PET_PERSONALITY_MAP,
    patch: Partial<Parameters<typeof autonomousWeights>[0]> = {},
  ) =>
    autonomousWeights({
      personalityId,
      baseWeights: PET_PERSONALITY_MAP[personalityId].weights,
      type: 'dog',
      timeOfDay: 'day',
      energy: 90,
      growthStage: 'adult',
      ...patch,
    });

  it('is normalized and includes autonomous play', () => {
    const w = weightsFor('playful');
    const total = Object.values(w).reduce((s, v) => s + v, 0);
    expect(total).toBeCloseTo(1);
    expect(w.play).toBeGreaterThan(0.05);
  });

  it('personality visibly shapes behaviour', () => {
    expect(weightsFor('playful').play).toBeGreaterThan(
      weightsFor('cozy').play * 2,
    );
    expect(weightsFor('cozy').sleep).toBeGreaterThan(
      weightsFor('playful').sleep,
    );
    expect(socialApproachDistance('cuddly')).toBeLessThan(
      socialApproachDistance('cozy'),
    );
  });

  it('juveniles play more, tired and night-time diurnal pets sleep more', () => {
    expect(weightsFor('curious', { growthStage: 'juvenile' }).play).toBeGreaterThan(
      weightsFor('curious').play,
    );
    expect(weightsFor('playful', { energy: 30 }).sleep).toBeGreaterThan(
      weightsFor('playful').sleep,
    );
    const duckNight = weightsFor('water-lover', {
      type: 'duck',
      timeOfDay: 'night',
    });
    const duckDay = weightsFor('water-lover', { type: 'duck' });
    expect(duckNight.sleep).toBeGreaterThan(duckDay.sleep);
    expect(duckNight.walk).toBeLessThan(duckDay.walk);
    // Igel dagegen wird nachts aktiver.
    const hedgehogNight = weightsFor('curious', {
      type: 'hedgehog',
      timeOfDay: 'night',
    });
    const hedgehogDay = weightsFor('curious', { type: 'hedgehog' });
    expect(hedgehogNight.walk).toBeGreaterThan(hedgehogDay.walk);
    expect(hedgehogNight.sleep).toBeLessThan(hedgehogDay.sleep);
  });

  it('pickAutonomousState maps the full range', () => {
    const w = weightsFor('playful');
    expect(pickAutonomousState(w, 0)).toBe('walk');
    expect(pickAutonomousState(w, 0.999)).toBe('sleep');
    const seen = new Set(
      Array.from({ length: 200 }, (_, i) => pickAutonomousState(w, i / 200)),
    );
    expect(seen.has('play')).toBe(true);
    expect(seen.has('forage')).toBe(true);
    expect(seen.has('groom')).toBe(true);
  });
});
