import { describe, expect, it } from 'vitest';
import {
  getCurrentSeason,
  getSeasonForDate,
  getSeasonForMonth,
  getSeasonState,
} from './seasons';

// Lokale Daten (Konstruktor mit Jahr/Monat/Tag = lokale Zeit), damit
// die Tests unabhängig von der Zeitzone der Testmaschine sind.
const on = (month: number, day = 15) => new Date(2026, month - 1, day);

describe('getSeasonForMonth / getSeasonForDate', () => {
  it('maps meteorological seasons', () => {
    expect(getSeasonForMonth(12)).toBe('winter');
    expect(getSeasonForMonth(1)).toBe('winter');
    expect(getSeasonForMonth(2)).toBe('winter');
    expect(getSeasonForMonth(3)).toBe('spring');
    expect(getSeasonForMonth(5)).toBe('spring');
    expect(getSeasonForMonth(6)).toBe('summer');
    expect(getSeasonForMonth(8)).toBe('summer');
    expect(getSeasonForMonth(9)).toBe('autumn');
    expect(getSeasonForMonth(11)).toBe('autumn');
  });

  it('wraps out-of-range months instead of crashing', () => {
    expect(getSeasonForMonth(13)).toBe('winter');
    expect(getSeasonForMonth(0)).toBe('winter');
  });

  it('resolves dates at season boundaries', () => {
    expect(getSeasonForDate(on(2, 28))).toBe('winter');
    expect(getSeasonForDate(on(3, 1))).toBe('spring');
    expect(getSeasonForDate(on(11, 30))).toBe('autumn');
    expect(getSeasonForDate(on(12, 1))).toBe('winter');
    expect(getCurrentSeason(on(7))).toBe('summer');
  });
});

describe('getSeasonState transition factors', () => {
  it('peaks blossom in spring and keeps it near zero in winter', () => {
    expect(getSeasonState(on(4)).blossomFactor).toBeGreaterThan(0.85);
    expect(getSeasonState(on(1)).blossomFactor).toBeLessThan(0.1);
    expect(getSeasonState(on(10)).blossomFactor).toBeLessThan(0.05);
    // Übergang: März liegt zwischen Februar und April.
    const feb = getSeasonState(on(2)).blossomFactor;
    const mar = getSeasonState(on(3)).blossomFactor;
    const apr = getSeasonState(on(4)).blossomFactor;
    expect(mar).toBeGreaterThan(feb);
    expect(mar).toBeLessThan(apr);
  });

  it('peaks autumn colour and leaf fall in October', () => {
    expect(getSeasonState(on(10)).autumnColorFactor).toBeGreaterThan(0.85);
    expect(getSeasonState(on(10)).leafFallFactor).toBeGreaterThan(0.85);
    expect(getSeasonState(on(5)).autumnColorFactor).toBeLessThan(0.05);
    expect(getSeasonState(on(9)).leafFallFactor).toBeGreaterThan(
      getSeasonState(on(8)).leafFallFactor,
    );
    expect(getSeasonState(on(11)).leafFallFactor).toBeLessThan(
      getSeasonState(on(10)).leafFallFactor,
    );
  });

  it('peaks snow cover in January and removes it in summer', () => {
    expect(getSeasonState(on(1)).snowCoverFactor).toBeGreaterThan(0.8);
    expect(getSeasonState(on(12)).snowCoverFactor).toBeGreaterThan(0.55);
    expect(getSeasonState(on(7)).snowCoverFactor).toBe(0);
    expect(getSeasonState(on(3)).snowCoverFactor).toBeLessThan(
      getSeasonState(on(2)).snowCoverFactor,
    );
  });

  it('keeps greenness highest in late spring / summer', () => {
    expect(getSeasonState(on(5)).greennessFactor).toBeGreaterThan(0.9);
    expect(getSeasonState(on(1)).greennessFactor).toBeLessThan(0.4);
  });

  it('is continuous across the year boundary and stays within 0..1', () => {
    const dec31 = getSeasonState(new Date(2026, 11, 31));
    const jan1 = getSeasonState(new Date(2027, 0, 1));
    expect(Math.abs(dec31.snowCoverFactor - jan1.snowCoverFactor)).toBeLessThan(0.05);
    expect(Math.abs(dec31.greennessFactor - jan1.greennessFactor)).toBeLessThan(0.05);

    for (let month = 1; month <= 12; month++) {
      for (const day of [1, 10, 20, 28]) {
        const state = getSeasonState(on(month, day));
        for (const factor of [
          state.blossomFactor,
          state.autumnColorFactor,
          state.leafFallFactor,
          state.snowCoverFactor,
          state.greennessFactor,
        ]) {
          expect(factor).toBeGreaterThanOrEqual(0);
          expect(factor).toBeLessThanOrEqual(1);
          expect(Number.isFinite(factor)).toBe(true);
        }
      }
    }
  });

  it('falls back to a neutral summer state for invalid dates', () => {
    const state = getSeasonState(new Date(Number.NaN));
    expect(state.season).toBe('summer');
    expect(state.snowCoverFactor).toBe(0);
    expect(getSeasonForDate(new Date(Number.NaN))).toBe('summer');
  });
});
