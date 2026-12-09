import { describe, expect, it } from 'vitest';
import type { PetCompanionRecord } from '../storage/personalContentSchema';
import {
  BREEDING_COOLDOWN_MS,
  BREEDING_MIN_HUNGER,
  arePetsRelated,
  checkBreedingEligibility,
} from './petBreeding';

const NOW = 1_800_000_000_000;

function pet(
  id: string,
  patch: Partial<PetCompanionRecord> = {},
): PetCompanionRecord {
  return {
    id,
    type: 'rabbit',
    name: id,
    personality: 'Neugierig & sanft',
    personalityId: 'curious',
    homeAreaId: 'all',
    createdAt: NOW - 10_000_000,
    hunger: 90,
    thirst: 90,
    energy: 90,
    mood: 90,
    growthStage: 'adult',
    coatVariant: 0,
    ...patch,
  };
}

describe('arePetsRelated', () => {
  it('blocks the same pet and parent-child pairs', () => {
    const parent = pet('a');
    const child = pet('c', { parentIds: ['a', 'b'] });
    const all = [parent, pet('b'), child];
    expect(arePetsRelated(parent, parent, all)).toBe(true);
    expect(arePetsRelated(parent, child, all)).toBe(true);
    expect(arePetsRelated(child, parent, all)).toBe(true);
  });

  it('blocks siblings and half-siblings, allows unrelated pets', () => {
    const sib1 = pet('s1', { parentIds: ['a', 'b'] });
    const sib2 = pet('s2', { parentIds: ['b', 'a'] });
    const half = pet('h', { parentIds: ['a', 'x'] });
    const stranger = pet('z', { parentIds: ['x', 'y'] });
    const all = [pet('a'), pet('b'), pet('x'), pet('y'), sib1, sib2, half, stranger];
    expect(arePetsRelated(sib1, sib2, all)).toBe(true);
    expect(arePetsRelated(sib1, half, all)).toBe(true);
    expect(arePetsRelated(sib1, stranger, all)).toBe(false);
  });

  it('blocks grandparents via the ancestor chain', () => {
    const grandparent = pet('gp');
    const parent = pet('p', { parentIds: ['gp', 'gm'] });
    const grandchild = pet('gc', { parentIds: ['p', 'q'] });
    const all = [grandparent, pet('gm'), parent, pet('q'), grandchild];
    expect(arePetsRelated(grandparent, grandchild, all)).toBe(true);
  });
});

describe('checkBreedingEligibility', () => {
  it('accepts two healthy unrelated adults of the same species', () => {
    const all = [pet('a'), pet('b')];
    expect(checkBreedingEligibility(all, 'a', 'b', NOW).ok).toBe(true);
  });

  it('rejects same pet, other species and non-adults', () => {
    const all = [pet('a'), pet('b', { type: 'cat' }), pet('c', { growthStage: 'juvenile' })];
    expect(checkBreedingEligibility(all, 'a', 'a', NOW)).toEqual({ ok: false, reason: 'same-pet' });
    expect(checkBreedingEligibility(all, 'a', 'b', NOW)).toEqual({ ok: false, reason: 'species' });
    expect(checkBreedingEligibility(all, 'a', 'c', NOW)).toEqual({ ok: false, reason: 'not-adult' });
    expect(checkBreedingEligibility(all, 'a', 'nope', NOW)).toEqual({ ok: false, reason: 'missing' });
  });

  it('uses the unified hunger/thirst threshold', () => {
    const hungry = [pet('a', { hunger: BREEDING_MIN_HUNGER - 1 }), pet('b')];
    expect(checkBreedingEligibility(hungry, 'a', 'b', NOW)).toEqual({ ok: false, reason: 'hungry' });
    const thirsty = [pet('a'), pet('b', { thirst: BREEDING_MIN_HUNGER - 1 })];
    expect(checkBreedingEligibility(thirsty, 'a', 'b', NOW)).toEqual({ ok: false, reason: 'thirsty' });
    const exactly = [pet('a', { hunger: BREEDING_MIN_HUNGER, thirst: BREEDING_MIN_HUNGER }), pet('b')];
    expect(checkBreedingEligibility(exactly, 'a', 'b', NOW).ok).toBe(true);
  });

  it('enforces the companion cap', () => {
    const all = [pet('a'), pet('b'), pet('c'), pet('d'), pet('e'), pet('f')];
    expect(checkBreedingEligibility(all, 'a', 'b', NOW)).toEqual({ ok: false, reason: 'cap' });
  });

  it('blocks only while a juvenile of the pair lives, not for life', () => {
    const juvenile = pet('kid', { growthStage: 'juvenile', parentIds: ['a', 'b'] });
    expect(checkBreedingEligibility([pet('a'), pet('b'), juvenile], 'a', 'b', NOW))
      .toEqual({ ok: false, reason: 'juvenile-litter' });
    const adolescent = pet('kid', { growthStage: 'adolescent', parentIds: ['b', 'a'] });
    expect(checkBreedingEligibility([pet('a'), pet('b'), adolescent], 'a', 'b', NOW).ok).toBe(true);
    const adult = pet('kid', { growthStage: 'adult', parentIds: ['a', 'b'] });
    expect(checkBreedingEligibility([pet('a'), pet('b'), adult], 'a', 'b', NOW).ok).toBe(true);
  });

  it('honours the persisted cooldown of either parent', () => {
    const recent = [pet('a', { lastBredAt: NOW - BREEDING_COOLDOWN_MS + 1 }), pet('b')];
    expect(checkBreedingEligibility(recent, 'a', 'b', NOW)).toEqual({ ok: false, reason: 'cooldown' });
    const elapsed = [pet('a'), pet('b', { lastBredAt: NOW - BREEDING_COOLDOWN_MS })];
    expect(checkBreedingEligibility(elapsed, 'a', 'b', NOW).ok).toBe(true);
  });
});

import { createSeededRandom } from '../core/random';
import {
  breedingChanceMultiplier,
  courtshipChance,
  decideBreedingAttempt,
  inheritCoatVariant,
  inheritPersonalityId,
  offspringChance,
} from './petBreeding';

describe('decideBreedingAttempt', () => {
  const springMorning = { month: 3, timeOfDay: 'morning' as const };

  it('courts first: unbonded pairs bond before any offspring', () => {
    const all = [pet('a'), pet('b')];
    expect(decideBreedingAttempt(all, 'a', 'b', NOW, () => 0, springMorning).outcome).toBe('bond');
    expect(decideBreedingAttempt(all, 'a', 'b', NOW, () => 0.99, springMorning).outcome).toBe('courtship-failed');
  });

  it('bonded pairs may have offspring, with probability', () => {
    const all = [pet('a', { partnerId: 'b' }), pet('b', { partnerId: 'a' })];
    expect(decideBreedingAttempt(all, 'a', 'b', NOW, () => 0, springMorning).outcome).toBe('offspring');
    expect(decideBreedingAttempt(all, 'a', 'b', NOW, () => 0.99, springMorning).outcome).toBe('no-offspring');
  });

  it('does not court when bonded to someone else', () => {
    const all = [pet('a', { partnerId: 'c' }), pet('b'), pet('c', { partnerId: 'a' })];
    expect(decideBreedingAttempt(all, 'a', 'b', NOW, () => 0, springMorning))
      .toEqual({ outcome: 'rejected', reason: 'bonded-elsewhere' });
  });

  it('is reproducible with a seeded random source', () => {
    const all = [pet('a', { partnerId: 'b' }), pet('b', { partnerId: 'a' })];
    const run = () => {
      const rng = createSeededRandom('vanessa-garten');
      return Array.from({ length: 12 }, () =>
        decideBreedingAttempt(all, 'a', 'b', NOW, rng.next, springMorning).outcome,
      );
    };
    expect(run()).toEqual(run());
    expect(run()).toContain('offspring');
    expect(run()).toContain('no-offspring');
  });

  it('season and night soften but never block the chance', () => {
    const winterNight = { month: 0, timeOfDay: 'night' as const };
    expect(breedingChanceMultiplier(springMorning)).toBeGreaterThan(1);
    expect(breedingChanceMultiplier(winterNight)).toBeLessThan(1);
    expect(courtshipChance(winterNight)).toBeGreaterThan(0);
    expect(offspringChance(winterNight)).toBeGreaterThan(0);
    expect(offspringChance(springMorning)).toBeGreaterThan(offspringChance(winterNight));
  });
});

describe('inheritance', () => {
  const parentA = pet('a', { personalityId: 'curious', coatVariant: 1 });
  const parentB = pet('b', { personalityId: 'cozy', coatVariant: 2 });

  it('inherits personality from either parent or develops its own', () => {
    expect(inheritPersonalityId(parentA, parentB, () => 0.1)).toBe('curious');
    expect(inheritPersonalityId(parentA, parentB, () => 0.6)).toBe('cozy');
    // Eigene Ausprägung: zweiter Wurf wählt aus allen Persönlichkeiten.
    const rolls = [0.9, 0.45];
    expect(inheritPersonalityId(parentA, parentB, () => rolls.shift() ?? 0)).toBe('playful');
  });

  it('inherits coat variant from either parent or its own', () => {
    expect(inheritCoatVariant(parentA, parentB, () => 0.1)).toBe(1);
    expect(inheritCoatVariant(parentA, parentB, () => 0.6)).toBe(2);
    const rolls = [0.9, 0.1];
    expect(inheritCoatVariant(parentA, parentB, () => rolls.shift() ?? 0)).toBe(0);
  });

  it('seeded inheritance is reproducible and varied', () => {
    const run = () => {
      const rng = createSeededRandom(42);
      return Array.from({ length: 20 }, () =>
        inheritPersonalityId(parentA, parentB, rng.next),
      );
    };
    expect(run()).toEqual(run());
    expect(new Set(run()).size).toBeGreaterThan(1);
  });
});

import { resolveOffspringHomeArea } from './petBreeding';

describe('resolveOffspringHomeArea', () => {
  it('follows the parents instead of the birth area', () => {
    const birth = 'whispering-brook' as const;
    expect(resolveOffspringHomeArea(pet('a'), pet('b'), birth)).toBe('all');
    expect(
      resolveOffspringHomeArea(pet('a'), pet('b', { homeAreaId: 'secret-grove' }), birth),
    ).toBe('secret-grove');
    expect(
      resolveOffspringHomeArea(
        pet('a', { homeAreaId: 'secret-grove' }),
        pet('b', { homeAreaId: 'secret-grove' }),
        birth,
      ),
    ).toBe('secret-grove');
    expect(
      resolveOffspringHomeArea(
        pet('a', { homeAreaId: 'secret-grove' }),
        pet('b', { homeAreaId: 'star-garden' }),
        birth,
      ),
    ).toBe(birth);
  });
});

import { getPetFamilyRelations } from './petBreeding';

describe('getPetFamilyRelations', () => {
  it('resolves partner, parents, siblings and children', () => {
    const a = pet('a', { partnerId: 'b' });
    const b = pet('b', { partnerId: 'a' });
    const kid = pet('kid', { growthStage: 'juvenile', parentIds: ['a', 'b'] });
    const sib = pet('sib', { parentIds: ['b', 'a'] });
    const all = [a, b, kid, sib];
    const familyA = getPetFamilyRelations(a, all);
    expect(familyA.partner?.id).toBe('b');
    expect(familyA.children.map((p) => p.id)).toEqual(['kid', 'sib']);
    const familyKid = getPetFamilyRelations(kid, all);
    expect(familyKid.parents.map((p) => p.id)).toEqual(['a', 'b']);
    expect(familyKid.siblings.map((p) => p.id)).toEqual(['sib']);
    expect(familyKid.partner).toBeUndefined();
  });

  it('distinguishes full and half siblings per juvenile', () => {
    const kid = pet('kid', { growthStage: 'juvenile', parentIds: ['a', 'b'] });
    const full = pet('full', { parentIds: ['b', 'a'] });
    const half = pet('half', { parentIds: ['a', 'x'] });
    const stranger = pet('stranger', { parentIds: ['x', 'y'] });
    const all = [pet('a'), pet('b'), pet('x'), pet('y'), kid, full, half, stranger];
    const family = getPetFamilyRelations(kid, all);
    expect(family.fullSiblings.map((p) => p.id)).toEqual(['full']);
    expect(family.halfSiblings.map((p) => p.id)).toEqual(['half']);
    // siblings bleibt die bisherige Gesamtliste (Kompatibilität).
    expect(family.siblings.map((p) => p.id)).toEqual(['full', 'half']);
    // Elternlose Tiere haben keine Geschwister.
    expect(getPetFamilyRelations(all[0], all).siblings).toEqual([]);
  });
});

import {
  EGG_INCUBATION_MS,
  eggHatchState,
  rollLitterSize,
} from './petBreeding';
import type { PetEggRecord } from '../storage/personalContentSchema';

describe('litter size and duck egg', () => {
  it('rolls species-dependent litter sizes within the cap', () => {
    expect(rollLitterSize('rabbit', () => 0, 6)).toBe(2);
    expect(rollLitterSize('rabbit', () => 0.99, 6)).toBe(3);
    expect(rollLitterSize('cat', () => 0, 6)).toBe(1);
    expect(rollLitterSize('cat', () => 0.99, 6)).toBe(3);
    expect(rollLitterSize('dog', () => 0.99, 6)).toBe(2);
    expect(rollLitterSize('hedgehog', () => 0, 6)).toBe(1);
    expect(rollLitterSize('duck', () => 0.99, 6)).toBe(1);
    // Cap begrenzt den Wurf.
    expect(rollLitterSize('rabbit', () => 0.99, 1)).toBe(1);
    expect(rollLitterSize('rabbit', () => 0.99, 0)).toBe(0);
  });

  const egg: PetEggRecord = {
    id: 'egg-1',
    type: 'duck',
    parentIds: ['a', 'b'],
    areaId: 'first-meadow',
    x: 5.3,
    z: -3.1,
    laidAt: NOW,
    hatchAt: NOW + EGG_INCUBATION_MS,
    homeAreaId: 'all',
  };

  it('egg incubates, then hatches, and waits when the garden is full', () => {
    expect(eggHatchState(egg, NOW, 2)).toBe('incubating');
    expect(eggHatchState(egg, NOW + EGG_INCUBATION_MS, 2)).toBe('ready');
    expect(eggHatchState(egg, NOW + EGG_INCUBATION_MS, 6)).toBe('waiting-cap');
  });

  it('an egg of the pair blocks further breeding like a juvenile litter', () => {
    const ducks = [pet('a', { type: 'duck' }), pet('b', { type: 'duck' })];
    expect(checkBreedingEligibility(ducks, 'a', 'b', NOW, [egg]))
      .toEqual({ ok: false, reason: 'juvenile-litter' });
    expect(checkBreedingEligibility(ducks, 'a', 'b', NOW, []).ok).toBe(true);
  });
});

import {
  ADOLESCENT_TO_ADULT_MS,
  JUVENILE_TO_ADOLESCENT_MS,
  nextGrowthStage,
  wildGrowthStage,
} from './petBreeding';

describe('growth stages', () => {
  it('grows juveniles monotonically and never demotes adults', () => {
    expect(nextGrowthStage('juvenile', 0)).toBe('juvenile');
    expect(nextGrowthStage('juvenile', JUVENILE_TO_ADOLESCENT_MS)).toBe('adolescent');
    expect(nextGrowthStage('adolescent', ADOLESCENT_TO_ADULT_MS)).toBe('adult');
    expect(nextGrowthStage('adult', 0)).toBe('adult');
  });

  it('wild juveniles and adolescents grow during the session', () => {
    expect(wildGrowthStage('juvenile', 0)).toBe('juvenile');
    expect(wildGrowthStage('juvenile', JUVENILE_TO_ADOLESCENT_MS)).toBe('adolescent');
    expect(wildGrowthStage('juvenile', ADOLESCENT_TO_ADULT_MS)).toBe('adult');
    expect(wildGrowthStage('adolescent', 0)).toBe('adolescent');
    expect(
      wildGrowthStage('adolescent', ADOLESCENT_TO_ADULT_MS - JUVENILE_TO_ADOLESCENT_MS),
    ).toBe('adult');
    expect(wildGrowthStage('adult', 0)).toBe('adult');
  });
});
