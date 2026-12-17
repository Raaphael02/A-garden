import { LazyGardenOverlays } from '../LazyGardenOverlays';
import { TouchControlsOverlay } from '../TouchControlsOverlay';
import { VanessaWelcomeCard } from '../VanessaWelcomeCard';
import { LandscapeOrientationPrompt } from '../LandscapeOrientationPrompt';

/** Anbindung der Overlays und Modals über dem HUD. */
export function HudOverlays({
  houseMenuCollapsed = false,
}: {
  houseMenuCollapsed?: boolean;
}) {
  return (
    <>
      <TouchControlsOverlay houseMenuCollapsed={houseMenuCollapsed} />
      <VanessaWelcomeCard />
      <LazyGardenOverlays />
      {/* Lade-/Teleport-Ansicht: GardenLoadingScreen in App.tsx */}
      <LandscapeOrientationPrompt />
    </>
  );
}
