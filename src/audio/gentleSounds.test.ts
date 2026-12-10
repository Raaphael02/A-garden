import { describe, expect, it } from 'vitest';
import { getSecretGroveSpringAmbienceGain } from './gentleSounds';

describe('Quell-Ambience der geheimen Lichtung (Punkt 9)', () => {
  it('sprudelnde Quelle ist lauter und weiter hörbar als dünnes Rinnsal', () => {
    const thinNear = getSecretGroveSpringAmbienceGain(1.5, 0.45);
    const fullNear = getSecretGroveSpringAmbienceGain(1.5, 1);
    expect(fullNear).toBeGreaterThan(thinNear * 1.4);

    // In 9 m Entfernung ist das Rinnsal praktisch weg, die
    // sprudelnde Quelle noch hörbar.
    expect(getSecretGroveSpringAmbienceGain(9, 0.45)).toBeLessThan(0.004);
    expect(getSecretGroveSpringAmbienceGain(9, 1)).toBeGreaterThan(0.004);
  });

  it('Gain fällt monoton mit der Distanz und bleibt begrenzt', () => {
    let prev = Infinity;
    for (const d of [0, 1, 2, 4, 7, 12, 30]) {
      const gain = getSecretGroveSpringAmbienceGain(d, 1);
      expect(gain).toBeLessThanOrEqual(prev);
      expect(gain).toBeGreaterThanOrEqual(0);
      expect(gain).toBeLessThan(0.06);
      prev = gain;
    }
  });
});
