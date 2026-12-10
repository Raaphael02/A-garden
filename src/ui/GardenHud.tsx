import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useGameStore } from '../state/useGameStore';
import { HudDecorationPanel } from './hud/HudDecorationPanel';
import { HudHeader } from './hud/HudHeader';
import { HudHousePanel } from './hud/HudHousePanel';
import { HudOverlays } from './hud/HudOverlays';
import { HudPersonalCards } from './hud/HudPersonalCards';
import { HudPlantPanel } from './hud/HudPlantPanel';
import { HudToolDock } from './hud/HudToolDock';
import { HudWorldStatus } from './hud/HudWorldStatus';
import { resolveHouseMenuVisibility } from './responsiveLayout';

/**
 * Schlanke Komposition des HUD. Jeder Bereich unter ./hud abonniert nur
 * seinen eigenen Zustand; Verhalten, Styling und Texte sind unverändert.
 *
 * Wohnhaus-Menü (Punkt 5): Im Haus lassen sich Kopfleiste (oben) und
 * Dock (unten) per Toggle gemeinsam ausblenden. Der Zustand ist
 * bewusst sitzungsgebunden (kein Spielstand/keine Einstellung) und
 * wird beim Verlassen des Hauses zurückgesetzt, damit das Menü beim
 * nächsten Betreten wieder sichtbar ist. Die Touch-Steuerung bleibt
 * dabei aktiv und rückt in die unteren Ecken.
 */
export function GardenHud() {
  const hudVisible = useGameStore((state) => state.hudVisible);
  const playerInsideGardenHouse = useGameStore(
    (state) => state.playerInsideGardenHouse,
  );
  const [houseMenuCollapsed, setHouseMenuCollapsed] = useState(false);

  // Beim Verlassen zurücksetzen (Render-Anpassung statt Effekt).
  const [wasInsideGardenHouse, setWasInsideGardenHouse] = useState(
    playerInsideGardenHouse,
  );
  if (wasInsideGardenHouse !== playerInsideGardenHouse) {
    setWasInsideGardenHouse(playerInsideGardenHouse);
    if (!playerInsideGardenHouse) {
      setHouseMenuCollapsed(false);
    }
  }

  const houseMenu = resolveHouseMenuVisibility({
    insideHouse: playerInsideGardenHouse,
    collapsed: houseMenuCollapsed,
    hudVisible,
  });

  return (
    <>
      <div className="garden-hud-shell pointer-events-none fixed inset-0 z-10 flex flex-col justify-between gap-2">
        {houseMenu.showTopBar && <HudHeader />}

        {/* Bottom thumb-zone control dock */}
        {houseMenu.showBottomDock && (
          <div className="flex w-full flex-col items-center gap-1.5 self-center landscape:w-auto landscape:max-w-[min(560px,64dvw)] sm:gap-2">
            <HudPersonalCards />
            <HudPlantPanel />
            <HudDecorationPanel />
            <HudHousePanel />
            <HudWorldStatus />
            <HudToolDock />
          </div>
        )}
      </div>

      {houseMenu.showToggle && (
        <button
          type="button"
          onClick={() => setHouseMenuCollapsed((collapsed) => !collapsed)}
          aria-expanded={!houseMenu.collapsed}
          aria-label={
            houseMenu.collapsed
              ? 'Wohnhaus-Menü einblenden'
              : 'Wohnhaus-Menü ausblenden'
          }
          title={
            houseMenu.collapsed
              ? 'Wohnhaus-Menü einblenden'
              : 'Wohnhaus-Menü ausblenden (oben und unten)'
          }
          className="pointer-events-auto fixed right-[calc(var(--safe-right)+0.5rem)] top-1/2 z-20 flex min-h-[48px] -translate-y-1/2 items-center gap-1.5 rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/95 px-3 py-2 text-xs font-medium text-[#26332b] shadow-md transition-colors hover:bg-[#e6ece4] active:scale-95"
        >
          {houseMenu.collapsed ? (
            <>
              <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Menü</span>
            </>
          ) : (
            <EyeOff className="h-4 w-4 shrink-0" aria-hidden="true" />
          )}
        </button>
      )}

      <HudOverlays houseMenuCollapsed={houseMenu.collapsed} />
    </>
  );
}
