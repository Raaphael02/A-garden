import { useEffect, useState } from 'react';

/**
 * Responsive HUD-Logik als reine, testbare Funktionen.
 *
 * Ziel: Im Hochformat bleibt die Spielwelt in der Mitte sichtbar.
 * Statt alle Schaltflächen zu verkleinern, werden sekundäre Aktionen
 * in ein einklappbares „Mehr“-Menü verlagert, Panels werden zu
 * höhenbegrenzten Bottom-Sheets (dvh) und die Werkzeugleiste nutzt
 * die volle Breite mit gestapelten Icon+Label-Zielen (≥ 44 px).
 * Querformat und Desktop behalten die bisherige, ausgewogene
 * Anordnung mit allen Aktionen sichtbar.
 */

export type HudLayoutMode =
  | 'portrait-compact'
  | 'portrait'
  | 'landscape-compact'
  | 'landscape'
  | 'desktop';

export interface HudLayout {
  mode: HudLayoutMode;
  orientation: 'portrait' | 'landscape';
  /** Schmales Hochformat (Handy): Overflow-Menü + Bottom-Sheets. */
  isPortraitCompact: boolean;
  /** Niedriges Querformat (Handy quer): flache Leisten am Rand. */
  isLandscapeCompact: boolean;
  /** Wie viele Kopf-Aktionen direkt sichtbar sind (Rest im Menü). */
  headerPrimaryActionCount: number;
  /** Maximale Höhe kontextueller Panels in dvh. */
  panelMaxHeightDvh: number;
  /** Werkzeuge als gleich breite Spalten mit Icon über Label. */
  toolDockStackedLabels: boolean;
  /** Durchmesser des Bewegungs-Joysticks in px (Touch-Ziel). */
  joystickDiameterPx: number;
  /**
   * Reservierte Höhe über der Unterkante für Dock + Kontextleiste,
   * damit Touch-Controls nicht unter den Menüs liegen (px, ohne
   * Safe-Area – die kommt per CSS env() dazu).
   */
  bottomReservePx: number;
  /** Außenabstand des HUD-Rahmens in px (ohne Safe-Area). */
  hudPaddingPx: number;
  /** Mindestgröße aller Touch-Ziele in px. */
  minTouchTargetPx: number;
}

export const MIN_TOUCH_TARGET_PX = 44;

export function resolveHudLayout(
  width: number,
  height: number,
): HudLayout {
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 1024;
  const safeHeight = Number.isFinite(height) && height > 0 ? height : 768;
  const orientation = safeHeight > safeWidth ? 'portrait' : 'landscape';

  if (orientation === 'portrait' && safeWidth <= 640) {
    return {
      mode: 'portrait-compact',
      orientation,
      isPortraitCompact: true,
      isLandscapeCompact: false,
      // Atmosphäre, Karte, Buch, Foto direkt; Kamera/Reset/
      // Vollbild/Ausblenden wandern ins „Mehr“-Menü.
      headerPrimaryActionCount: 4,
      panelMaxHeightDvh: 42,
      toolDockStackedLabels: true,
      joystickDiameterPx: 88,
      bottomReservePx: 132,
      hudPaddingPx: 8,
      minTouchTargetPx: MIN_TOUCH_TARGET_PX,
    };
  }
  if (orientation === 'portrait') {
    return {
      mode: 'portrait',
      orientation,
      isPortraitCompact: false,
      isLandscapeCompact: false,
      headerPrimaryActionCount: 8,
      panelMaxHeightDvh: 46,
      toolDockStackedLabels: false,
      joystickDiameterPx: 96,
      bottomReservePx: 124,
      hudPaddingPx: 14,
      minTouchTargetPx: MIN_TOUCH_TARGET_PX,
    };
  }
  if (safeHeight <= 500) {
    return {
      mode: 'landscape-compact',
      orientation,
      isPortraitCompact: false,
      isLandscapeCompact: true,
      headerPrimaryActionCount: 8,
      panelMaxHeightDvh: 58,
      toolDockStackedLabels: false,
      joystickDiameterPx: 88,
      bottomReservePx: 12,
      hudPaddingPx: 10,
      minTouchTargetPx: MIN_TOUCH_TARGET_PX,
    };
  }
  if (safeWidth < 1024) {
    return {
      mode: 'landscape',
      orientation,
      isPortraitCompact: false,
      isLandscapeCompact: false,
      headerPrimaryActionCount: 8,
      panelMaxHeightDvh: 58,
      toolDockStackedLabels: false,
      joystickDiameterPx: 96,
      bottomReservePx: 112,
      hudPaddingPx: 16,
      minTouchTargetPx: MIN_TOUCH_TARGET_PX,
    };
  }
  return {
    mode: 'desktop',
    orientation,
    isPortraitCompact: false,
    isLandscapeCompact: false,
    headerPrimaryActionCount: 8,
    panelMaxHeightDvh: 62,
    toolDockStackedLabels: false,
    joystickDiameterPx: 96,
    bottomReservePx: 112,
    hudPaddingPx: 24,
    minTouchTargetPx: MIN_TOUCH_TARGET_PX,
  };
}

function currentLayout(): HudLayout {
  if (typeof window === 'undefined') return resolveHudLayout(1024, 768);
  return resolveHudLayout(window.innerWidth, window.innerHeight);
}

/**
 * Aktuelles HUD-Layout. Re-Rendert nur, wenn sich der Modus ändert
 * (nicht bei jedem Resize-Pixel), damit Drehen/Resizen keine
 * Render-Kaskade im HUD auslöst.
 */
export function useHudLayout(): HudLayout {
  const [layout, setLayout] = useState<HudLayout>(currentLayout);

  useEffect(() => {
    const update = () => {
      setLayout((previous) => {
        const next = currentLayout();
        return next.mode === previous.mode ? previous : next;
      });
    };
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  return layout;
}

/**
 * Vertikales Kamera-FOV je Seitenverhältnis. Bei festen 44° wird das
 * horizontale Sichtfeld im Hochformat zum Tunnel (~21° bei 9:19,5);
 * ein moderat größeres vertikales FOV gibt der Welt in der Mitte
 * wieder Breite, ohne Fischaugen-Verzerrung. Querformat/Desktop
 * bleiben bei den bisherigen 44°.
 */
export function cameraFovForAspect(aspect: number): number {
  if (!Number.isFinite(aspect) || aspect <= 0) return 44;
  if (aspect >= 1) return 44;
  // aspect 1 → 44°, aspect 0,46 (9:19,5) → ~58°, darunter gedeckelt.
  const t = Math.min(1, (1 - aspect) / 0.54);
  return 44 + t * 14;
}

/**
 * Wohnhaus-Menü (Punkt 5): Kopfleiste (oben) und Dock (unten) lassen
 * sich im Haus gemeinsam ausblenden, damit der kleine Innenraum
 * sichtbar bleibt. Anders als das globale, persistierte
 * `hudVisible` ist das sitzungsgebunden und nur im Haus wirksam:
 * - Die Touch-Steuerung (Joystick/Kamera/Aktion) bleibt aktiv –
 *   globales Ausblenden nahm sie bisher mit, sodass man im Haus auf
 *   dem Handy weder laufen noch drehen konnte.
 * - Beim Verlassen des Hauses und beim Neustart ist das Menü wieder
 *   da (kein versteckter Zustand im Spielstand/den Einstellungen).
 * - Ist das HUD global ausgeblendet, bleibt dessen eigene
 *   „Menü zeigen“-Schaltfläche der Rückweg; der Haus-Toggle tritt
 *   dann nicht zusätzlich auf.
 */
export interface HouseMenuVisibility {
  /** Haus-Menü ist eingeklappt (nur im Haus und bei sichtbarem HUD). */
  collapsed: boolean;
  showTopBar: boolean;
  showBottomDock: boolean;
  showToggle: boolean;
  /** Touch-Steuerung darf in die unteren Ecken rücken (kein Dock). */
  touchControlsAtBottom: boolean;
}

export function resolveHouseMenuVisibility(options: {
  insideHouse: boolean;
  collapsed: boolean;
  hudVisible: boolean;
}): HouseMenuVisibility {
  const collapsed =
    options.insideHouse && options.collapsed && options.hudVisible;
  return {
    collapsed,
    showTopBar: !collapsed,
    showBottomDock: options.hudVisible && !collapsed,
    showToggle: options.insideHouse && options.hudVisible,
    touchControlsAtBottom: collapsed,
  };
}
