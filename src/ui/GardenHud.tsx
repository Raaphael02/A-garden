import { useGameStore } from '../state/useGameStore';
import { HudDecorationPanel } from './hud/HudDecorationPanel';
import { HudHeader } from './hud/HudHeader';
import { HudHousePanel } from './hud/HudHousePanel';
import { HudOverlays } from './hud/HudOverlays';
import { HudPersonalCards } from './hud/HudPersonalCards';
import { HudPlantPanel } from './hud/HudPlantPanel';
import { HudToolDock } from './hud/HudToolDock';
import { HudWorldStatus } from './hud/HudWorldStatus';

/**
 * Schlanke Komposition des HUD. Jeder Bereich unter ./hud abonniert nur
 * seinen eigenen Zustand; Verhalten, Styling und Texte sind unverändert.
 */
export function GardenHud() {
  const hudVisible = useGameStore((state) => state.hudVisible);

  return (
    <>
      <div className="garden-hud-shell pointer-events-none fixed inset-0 z-10 flex flex-col justify-between gap-2">
        <HudHeader />

        {/* Bottom thumb-zone control dock */}
        {hudVisible && (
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

      <HudOverlays />
    </>
  );
}
