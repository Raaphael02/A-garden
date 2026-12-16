import { describe, expect, it } from 'vitest';
import {
  getLanternCageBarPositions,
  LANTERN_MODEL,
} from './lanternModelSpec';

describe('Platzierbare Laterne', () => {
  it('Aufhängering trifft exakt das Schäferhaken-Ende', () => {
    expect(LANTERN_MODEL.groupPosition[1] + LANTERN_MODEL.handleCenterY).toBeCloseTo(
      LANTERN_MODEL.hookEnd.y,
      10,
    );
    expect(LANTERN_MODEL.groupPosition[2]).toBe(LANTERN_MODEL.hookEnd.z);
  });

  it('Käfig umschließt Glas und Flamme ohne den bisherigen Fußabdruck zu vergrößern', () => {
    const bars = getLanternCageBarPositions();
    expect(bars).toHaveLength(LANTERN_MODEL.cageBarCount);
    for (const bar of bars) {
      expect(Math.hypot(bar.x, bar.z)).toBeCloseTo(LANTERN_MODEL.cageRadius, 10);
      expect(bar.y - bar.height / 2).toBeCloseTo(LANTERN_MODEL.cageBottomY, 10);
      expect(bar.y + bar.height / 2).toBeCloseTo(LANTERN_MODEL.cageTopY, 10);
    }
    expect(LANTERN_MODEL.cageRadius).toBeGreaterThan(LANTERN_MODEL.glassRadiusTop);
    expect(LANTERN_MODEL.flameRadius).toBeLessThan(LANTERN_MODEL.glassRadiusBottom);
    expect(LANTERN_MODEL.flameCenterY + LANTERN_MODEL.flameHeight / 2).toBeLessThan(
      LANTERN_MODEL.glassCenterY + LANTERN_MODEL.glassHeight / 2,
    );
    expect(LANTERN_MODEL.capRadius).toBe(0.09);
    expect(LANTERN_MODEL.trayRadius).toBeLessThan(LANTERN_MODEL.capRadius);
  });
});
