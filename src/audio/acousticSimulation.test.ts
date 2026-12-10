import { describe, expect, it } from 'vitest';
import {
  getAcousticProfile,
  getBlendedAcousticProfile,
  getDistanceAttenuation,
  getOcclusionFactor,
  getSpatialAudio,
  getStereoPan,
  resolveAcousticRoomType,
} from './acousticSimulation';

describe('acoustic profiles per room type', () => {
  it('maps areas and context to room types', () => {
    expect(resolveAcousticRoomType('first-meadow')).toBe('open-meadow');
    expect(resolveAcousticRoomType('memory-forest')).toBe('forest');
    expect(resolveAcousticRoomType('greenhouse')).toBe('glasshouse');
    expect(resolveAcousticRoomType('treehouse')).toBe('canopy');
    expect(resolveAcousticRoomType('first-meadow', { insideHouse: true })).toBe('wooden-house');
    expect(
      resolveAcousticRoomType('first-meadow', { underwaterImmersion: 0.9 }),
    ).toBe('underwater');
  });

  it('grotto/glasshouse reverberate longer than open meadow', () => {
    expect(getAcousticProfile('stone-grotto').reverbTimeSec).toBeGreaterThan(
      getAcousticProfile('open-meadow').reverbTimeSec,
    );
    expect(getAcousticProfile('glasshouse').wetMix).toBeGreaterThan(
      getAcousticProfile('forest').wetMix,
    );
    expect(getAcousticProfile('underwater').lowpassHz).toBeLessThan(1000);
  });

  it('blends underwater and dream smoothly instead of switching hard', () => {
    const dry = getBlendedAcousticProfile('first-meadow');
    const half = getBlendedAcousticProfile('first-meadow', { underwaterImmersion: 0.5 });
    const full = getBlendedAcousticProfile('first-meadow', { underwaterImmersion: 1 });
    expect(half.lowpassHz).toBeLessThan(dry.lowpassHz);
    expect(full.lowpassHz).toBeLessThan(half.lowpassHz);
    expect(full.roomType).toBe('underwater');
    const dream = getBlendedAcousticProfile('secret-grove', { dreamStrength: 1 });
    const awake = getBlendedAcousticProfile('secret-grove');
    expect(dream.reverbTimeSec).toBeGreaterThan(awake.reverbTimeSec);
    expect(dream.wetMix).toBeGreaterThan(awake.wetMix);
    expect(dream.lowpassHz).toBeLessThan(awake.lowpassHz);
  });
});

describe('distance attenuation', () => {
  it('is full near, decays with distance and loses highs first', () => {
    expect(getDistanceAttenuation(1).gain).toBe(1);
    const mid = getDistanceAttenuation(8);
    const far = getDistanceAttenuation(20);
    expect(mid.gain).toBeLessThan(1);
    expect(far.gain).toBeLessThan(mid.gain);
    expect(far.lowpassHz).toBeLessThan(mid.lowpassHz);
    expect(getDistanceAttenuation(40).gain).toBe(0);
    expect(getDistanceAttenuation(Number.NaN).gain).toBe(0);
  });
});

describe('occlusion', () => {
  it('detects obstacles between source and listener only', () => {
    const wall = [{ x: 5, z: 0, radius: 1.2, solidity: 1 }];
    expect(getOcclusionFactor(0, 0, 10, 0, wall)).toBeGreaterThan(0.8);
    expect(getOcclusionFactor(0, 0, 10, 0, [{ x: 5, z: 4, radius: 1 }])).toBe(0);
    // Hindernis hinter dem Hörer / an der Quelle zählt nicht.
    expect(getOcclusionFactor(0, 0, 10, 0, [{ x: 12, z: 0, radius: 2 }])).toBe(0);
    expect(getOcclusionFactor(0, 0, 10, 0, [{ x: 0, z: 0, radius: 2 }])).toBe(0);
    // Hecke (niedrige Solidität) dämpft weniger als Stein.
    const hedge = getOcclusionFactor(0, 0, 10, 0, [{ x: 5, z: 0, radius: 1.2, solidity: 0.25 }]);
    expect(hedge).toBeLessThan(getOcclusionFactor(0, 0, 10, 0, wall));
  });

  it('combines distance and occlusion into gain/lowpass', () => {
    const open = getSpatialAudio(0, 0, 6, 0, []);
    const blocked = getSpatialAudio(0, 0, 6, 0, [{ x: 3, z: 0, radius: 1, solidity: 1 }]);
    expect(blocked.gain).toBeLessThan(open.gain);
    expect(blocked.lowpassHz).toBeLessThan(open.lowpassHz);
    expect(blocked.occlusion).toBeGreaterThan(0);
  });
});

describe('stereo pan', () => {
  it('Quelle voraus = Mitte, rechts = positiv, links = negativ', () => {
    // yaw=0: Figur blickt nach +Z, rechts ist -X.
    expect(getStereoPan(0, 5, 0, 0, 0)).toBeCloseTo(0);
    expect(getStereoPan(-5, 0, 0, 0, 0)).toBeCloseTo(1);
    expect(getStereoPan(5, 0, 0, 0, 0)).toBeCloseTo(-1);
    // Hinter der Figur gedämpft.
    expect(Math.abs(getStereoPan(-5, -5, 0, 0, 0))).toBeLessThan(0.6);
    expect(getStereoPan(0, 0, 0, 0, 0)).toBe(0);
  });
});
