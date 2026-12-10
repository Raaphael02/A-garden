import { describe, expect, it } from 'vitest';
import {
  buildSprayMistAttributes,
  sprayMistAlphaEnvelope,
  sprayMistDropletRadius,
  sprayMistParticleBudget,
} from './sprayMist';

describe('sprayMistParticleBudget', () => {
  it('deckelt das Budget auf schwächeren Stufen (Android)', () => {
    expect(sprayMistParticleBudget('low')).toBeLessThan(sprayMistParticleBudget('medium'));
    expect(sprayMistParticleBudget('medium')).toBeLessThan(sprayMistParticleBudget('high'));
    expect(sprayMistParticleBudget('medium')).toBeLessThanOrEqual(450);
  });
});

describe('sprayMistDropletRadius', () => {
  it('ist stark rechtsschief: die meisten Tropfen sind fein', () => {
    const radii = Array.from({ length: 1000 }, (_, i) =>
      sprayMistDropletRadius(i / 1000),
    );
    const fine = radii.filter((r) => r < 0.006).length;
    expect(fine).toBeGreaterThan(750);
    expect(Math.max(...radii)).toBeLessThan(0.017);
    expect(Math.min(...radii)).toBeGreaterThan(0);
  });
});

describe('sprayMistAlphaEnvelope', () => {
  it('blendet weich ein und aus statt zu poppen', () => {
    expect(sprayMistAlphaEnvelope(0)).toBe(0);
    expect(sprayMistAlphaEnvelope(1)).toBe(0);
    expect(sprayMistAlphaEnvelope(0.3)).toBeGreaterThan(0.9);
    expect(sprayMistAlphaEnvelope(0.05)).toBeLessThan(sprayMistAlphaEnvelope(0.12));
    expect(sprayMistAlphaEnvelope(Number.NaN)).toBe(0);
  });
});

describe('buildSprayMistAttributes', () => {
  it('liefert deterministische Arrays in Budgetgröße', () => {
    const a = buildSprayMistAttributes(120);
    const b = buildSprayMistAttributes(120);
    expect(a.count).toBe(120);
    expect(a.origins).toHaveLength(360);
    expect(a.seeds).toHaveLength(480);
    expect(Array.from(a.seeds.slice(0, 16))).toEqual(Array.from(b.seeds.slice(0, 16)));
  });

  it('feine Tropfen schweben länger als große', () => {
    const { seeds, count } = buildSprayMistAttributes(600);
    let fineLife = 0;
    let fineN = 0;
    let coarseLife = 0;
    let coarseN = 0;
    for (let i = 0; i < count; i++) {
      const radius = seeds[i * 4 + 1];
      const life = seeds[i * 4 + 2];
      if (radius < 0.004) {
        fineLife += life;
        fineN++;
      } else if (radius > 0.01) {
        coarseLife += life;
        coarseN++;
      }
    }
    expect(fineN).toBeGreaterThan(0);
    expect(coarseN).toBeGreaterThan(0);
    expect(fineLife / fineN).toBeGreaterThan(coarseLife / coarseN);
  });
});
