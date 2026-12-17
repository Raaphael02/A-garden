import { describe, expect, it } from 'vitest';
import { createStaggerGate } from './staggerGate';

describe('createStaggerGate', () => {
  it('öffnet erst nach der angegebenen Frame-Anzahl und bleibt offen', () => {
    const gate = createStaggerGate(2);
    expect(gate.open).toBe(false);
    expect(gate.tick()).toBe(false);
    expect(gate.tick()).toBe(true);
    expect(gate.open).toBe(true);
    expect(gate.tick()).toBe(true);
  });

  it('ist bei Verzögerung 0 sofort offen', () => {
    const gate = createStaggerGate(0);
    expect(gate.open).toBe(true);
    expect(gate.tick()).toBe(true);
  });

  it('klemmt negative Verzögerungen auf sofort offen', () => {
    expect(createStaggerGate(-3).open).toBe(true);
  });
});
