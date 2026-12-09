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
      <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between p-3.5 sm:p-6">
        <HudHeader />

        {/* Bottom thumb-zone control dock */}
        {hudVisible && (
          <div className="flex flex-col items-center gap-2 pb-[env(safe-area-inset-bottom)] landscape:pb-1 landscape:max-w-[48vw] landscape:self-center">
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
