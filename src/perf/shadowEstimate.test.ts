import { describe, expect, it } from 'vitest';
import { sanitizeDrawCallSplit } from './shadowEstimate';

describe('sanitizeDrawCallSplit (Overlay-Schätzung)', () => {
  it('gültige Schätzung: Summe = Gesamtzahl', () => {
    expect(sanitizeDrawCallSplit(372, 146)).toEqual({
      shadow: 146,
      main: 226,
    });
  });

  it('Export-Fall 277 gesamt / Schatten ~450: unbekannt statt Main ~0', () => {
    expect(sanitizeDrawCallSplit(277, 450)).toBeNull();
  });

  it('Schatten = Gesamt oder negativ/unbekannt: keine Aufteilung', () => {
    expect(sanitizeDrawCallSplit(277, 277)).toBeNull();
    expect(sanitizeDrawCallSplit(277, -1)).toBeNull();
    expect(sanitizeDrawCallSplit(0, 0)).toBeNull();
    expect(sanitizeDrawCallSplit(Number.NaN, 10)).toBeNull();
  });

  it('Schatten 0 ist eine gültige Aufteilung', () => {
    expect(sanitizeDrawCallSplit(200, 0)).toEqual({ shadow: 0, main: 200 });
  });
});
