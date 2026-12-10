import { describe, expect, it } from 'vitest';
import {
  cameraFovForAspect,
  MIN_TOUCH_TARGET_PX,
  resolveHouseMenuVisibility,
  resolveHudLayout,
} from './responsiveLayout';

describe('resolveHudLayout', () => {
  it('klassifiziert schmales Hochformat als portrait-compact mit Overflow-Menü', () => {
    const layout = resolveHudLayout(390, 844);
    expect(layout.mode).toBe('portrait-compact');
    expect(layout.isPortraitCompact).toBe(true);
    expect(layout.headerPrimaryActionCount).toBeLessThan(8);
    expect(layout.toolDockStackedLabels).toBe(true);
    // Panel darf höchstens gut zwei Fünftel der Höhe belegen,
    // damit die Welt in der Mitte sichtbar bleibt.
    expect(layout.panelMaxHeightDvh).toBeLessThanOrEqual(45);
  });

  it('hält Touch-Ziele in jedem Modus bei mindestens 44 px', () => {
    for (const [w, h] of [
      [320, 568],
      [390, 844],
      [768, 1024],
      [844, 390],
      [1024, 768],
      [1920, 1080],
    ]) {
      const layout = resolveHudLayout(w, h);
      expect(layout.minTouchTargetPx).toBe(MIN_TOUCH_TARGET_PX);
      expect(layout.joystickDiameterPx).toBeGreaterThanOrEqual(88);
    }
  });

  it('reserviert im Hochformat Platz über dem Dock für die Daumen', () => {
    const portrait = resolveHudLayout(390, 844);
    const landscapePhone = resolveHudLayout(844, 390);
    expect(portrait.bottomReservePx).toBeGreaterThan(
      landscapePhone.bottomReservePx,
    );
    expect(landscapePhone.mode).toBe('landscape-compact');
    expect(landscapePhone.isLandscapeCompact).toBe(true);
  });

  it('lässt Desktop und Tablet-Querformat unverändert ausgewogen', () => {
    expect(resolveHudLayout(1440, 900).mode).toBe('desktop');
    expect(resolveHudLayout(1440, 900).headerPrimaryActionCount).toBe(8);
    expect(resolveHudLayout(768, 1024).mode).toBe('portrait');
    expect(resolveHudLayout(900, 600).mode).toBe('landscape');
  });

  it('fällt bei ungültigen Maßen auf ein sicheres Layout zurück', () => {
    expect(resolveHudLayout(Number.NaN, 0).mode).toBe('desktop');
    expect(resolveHudLayout(-5, -5).minTouchTargetPx).toBe(44);
  });
});

describe('cameraFovForAspect', () => {
  it('lässt Querformat bei 44° und weitet Hochformat moderat', () => {
    expect(cameraFovForAspect(16 / 9)).toBe(44);
    expect(cameraFovForAspect(1)).toBe(44);
    expect(cameraFovForAspect(9 / 19.5)).toBeGreaterThan(56);
    expect(cameraFovForAspect(9 / 19.5)).toBeLessThanOrEqual(58);
    expect(cameraFovForAspect(0.3)).toBe(58);
    expect(cameraFovForAspect(Number.NaN)).toBe(44);
  });
});

describe('resolveHouseMenuVisibility (Punkt 5)', () => {
  it('blendet im Haus oben und unten aus, Toggle und Touch-Steuerung bleiben', () => {
    const v = resolveHouseMenuVisibility({
      insideHouse: true,
      collapsed: true,
      hudVisible: true,
    });
    expect(v.collapsed).toBe(true);
    expect(v.showTopBar).toBe(false);
    expect(v.showBottomDock).toBe(false);
    expect(v.showToggle).toBe(true);
    expect(v.touchControlsAtBottom).toBe(true);
  });

  it('zeigt im Haus ohne Einklappen alles wie bisher', () => {
    const v = resolveHouseMenuVisibility({
      insideHouse: true,
      collapsed: false,
      hudVisible: true,
    });
    expect(v.showTopBar).toBe(true);
    expect(v.showBottomDock).toBe(true);
    expect(v.showToggle).toBe(true);
    expect(v.touchControlsAtBottom).toBe(false);
  });

  it('wirkt außerhalb des Hauses nicht und verdeckt den globalen Rückweg nicht', () => {
    const outside = resolveHouseMenuVisibility({
      insideHouse: false,
      collapsed: true,
      hudVisible: true,
    });
    expect(outside.collapsed).toBe(false);
    expect(outside.showTopBar).toBe(true);
    expect(outside.showBottomDock).toBe(true);
    expect(outside.showToggle).toBe(false);

    const hudHidden = resolveHouseMenuVisibility({
      insideHouse: true,
      collapsed: true,
      hudVisible: false,
    });
    // Kopfleiste mit „Menü zeigen“ bleibt der Rückweg, kein zweiter Toggle.
    expect(hudHidden.showTopBar).toBe(true);
    expect(hudHidden.showBottomDock).toBe(false);
    expect(hudHidden.showToggle).toBe(false);
  });
});
