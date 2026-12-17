import { describe, expect, it } from 'vitest';
import type { AreaId } from '../storage/saveSchema';
import {
  getWorldSoundscapeProfile,
  gustFactor,
  nextMelodyIndex,
  nextMusicStepDelayMs,
  relativeStereoPan,
  resolveSoundscapeMix,
} from './worldSoundscape';

const ALL_AREAS: AreaId[] = [
  'first-meadow',
  'memory-forest',
  'evening-field',
  'treehouse',
  'star-garden',
  'greenhouse',
  'secret-grove',
  'sunlit-glade',
  'whispering-brook',
];

describe('worldSoundscape profiles', () => {
  it('gibt jeder Welt eine eigene musikalische Identität', () => {
    const signatures = ALL_AREAS.map((area) => {
      const { music } = getWorldSoundscapeProfile(area);
      return [
        music.stepMsMin,
        music.restProbability,
        music.waveform,
        music.filterHz,
        music.phraseSteps,
      ].join('|');
    });
    expect(new Set(signatures).size).toBe(ALL_AREAS.length);
    // Musik bleibt Hintergrund: kein Profil ist laut oder hektisch.
    for (const area of ALL_AREAS) {
      const { music } = getWorldSoundscapeProfile(area);
      expect(music.melodyGain).toBeLessThanOrEqual(0.03);
      expect(music.stepMsMin).toBeGreaterThanOrEqual(1400);
      expect(music.restProbability).toBeGreaterThan(0.1);
    }
  });

  it('unterscheidet Vegetation/Wind/Regenoberfläche je Welt', () => {
    const treehouse = getWorldSoundscapeProfile('treehouse').ambience;
    const greenhouse = getWorldSoundscapeProfile('greenhouse').ambience;
    const forest = getWorldSoundscapeProfile('memory-forest').ambience;
    // Baumhaus: Wind + Blätter + Holzknarren; Gewächshaus: kaum Wind,
    // dafür heller Glasregen; Wald: dumpfer Regen unterm Blätterdach.
    expect(treehouse.leafGain).toBeGreaterThan(greenhouse.leafGain);
    expect(treehouse.creakRate).toBeGreaterThan(0.2);
    expect(greenhouse.rainFilterHz).toBeGreaterThan(forest.rainFilterHz);
    expect(greenhouse.windGain).toBeLessThan(treehouse.windGain);
  });
});

describe('resolveSoundscapeMix', () => {
  it('macht Nachtmusik leiser/langsamer und ersetzt Vögel durch Eulen', () => {
    const day = resolveSoundscapeMix('memory-forest', 'clear', 'day');
    const night = resolveSoundscapeMix('memory-forest', 'clear', 'night');
    expect(night.musicGainScale).toBeLessThan(day.musicGainScale);
    expect(night.stepMsScale).toBeGreaterThan(day.stepMsScale);
    expect(night.birdRate).toBe(0);
    expect(night.owlRate).toBeGreaterThan(day.owlRate);
  });

  it('gibt morgens Vogelchor und abends Grillen', () => {
    const morning = resolveSoundscapeMix('first-meadow', 'clear', 'morning');
    const golden = resolveSoundscapeMix('evening-field', 'clear', 'golden');
    const day = resolveSoundscapeMix('evening-field', 'clear', 'day');
    expect(morning.birdRate).toBeGreaterThan(0.5);
    expect(golden.cricketRate).toBeGreaterThan(day.cricketRate);
  });

  it('lässt Wetter Wind/Blätter steigen und Tiere verstummen', () => {
    const clear = resolveSoundscapeMix('treehouse', 'clear', 'day');
    const storm = resolveSoundscapeMix('treehouse', 'thunderstorm', 'day');
    expect(storm.windGain).toBeGreaterThan(clear.windGain * 3);
    expect(storm.leafGain).toBeGreaterThan(clear.leafGain);
    expect(storm.birdRate).toBeLessThan(clear.birdRate * 0.2);
    expect(storm.rainGain).toBeGreaterThan(0);
    expect(clear.rainGain).toBe(0);
  });

  it('lässt im Haus das Gebälk knarren statt Außenreste', () => {
    const outside = resolveSoundscapeMix('first-meadow', 'clear', 'day');
    const inside = resolveSoundscapeMix('first-meadow', 'clear', 'day', true);
    // Erste Wiese hat draußen kein Holzknarren, drinnen knarrt das Haus.
    expect(outside.creakRate).toBe(0);
    expect(inside.creakRate).toBeGreaterThan(0);
    expect(inside.creakRate).toBeLessThan(0.2);
  });

  it('dämpft Außenwelt im Haus und macht Regen zum Dachgeräusch', () => {
    const outside = resolveSoundscapeMix('first-meadow', 'rain', 'day');
    const inside = resolveSoundscapeMix('first-meadow', 'rain', 'day', true);
    expect(inside.windGain).toBeLessThan(outside.windGain);
    expect(inside.birdRate).toBeLessThan(outside.birdRate);
    expect(inside.rainFilterHz).toBeLessThan(outside.rainFilterHz);
  });
});

describe('generative music helpers', () => {
  it('Random-Walk bleibt in der Skala und reflektiert an Rändern', () => {
    for (let current = 0; current < 6; current++) {
      for (const r of [0, 0.2, 0.5, 0.75, 0.9, 0.99]) {
        const next = nextMelodyIndex(current, 6, r);
        expect(next).toBeGreaterThanOrEqual(0);
        expect(next).toBeLessThan(6);
      }
    }
    expect(nextMelodyIndex(0, 6, 0.5)).toBe(1); // -1 reflektiert
    expect(nextMelodyIndex(5, 6, 0.1)).toBe(4); // +1 reflektiert
  });

  it('Phrasenende bekommt eine längere Atempause', () => {
    const profile = getWorldSoundscapeProfile('star-garden').music;
    const normal = nextMusicStepDelayMs(profile, 1, 1, 0.5);
    const breath = nextMusicStepDelayMs(profile, 1, profile.phraseSteps, 0.5);
    expect(breath).toBeGreaterThan(normal * 1.5);
  });
});

describe('spatial helpers', () => {
  it('pannt Quellen rechts/links relativ zur Blickrichtung', () => {
    // Blick nach Norden (-Z, yaw=π): Quelle im Osten (+X) ist rechts.
    expect(relativeStereoPan(0, 0, Math.PI, 5, 0)).toBeGreaterThan(0.3);
    expect(relativeStereoPan(0, 0, Math.PI, -5, 0)).toBeLessThan(-0.3);
    // Quelle direkt voraus bleibt mittig.
    expect(Math.abs(relativeStereoPan(0, 0, Math.PI, 0, -5))).toBeLessThan(0.01);
    expect(relativeStereoPan(0, 0, 0, 0, 0)).toBe(0);
  });

  it('Böen bleiben im ruhigen Bereich und variieren', () => {
    const values = [0, 7, 23, 61, 140].map((t) => gustFactor(t, 1.2));
    for (const value of values) {
      expect(value).toBeGreaterThanOrEqual(0.55);
      expect(value).toBeLessThanOrEqual(1.45);
    }
    expect(new Set(values.map((v) => v.toFixed(3))).size).toBeGreaterThan(3);
  });
});
