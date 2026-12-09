import { LazyGardenOverlays } from '../LazyGardenOverlays';
import { TouchControlsOverlay } from '../TouchControlsOverlay';
import { TeleportTransitionOverlay } from '../TeleportTransitionOverlay';
import { VanessaWelcomeCard } from '../VanessaWelcomeCard';
import { LandscapeOrientationPrompt } from '../LandscapeOrientationPrompt';

/** Anbindung der Overlays und Modals über dem HUD. */
export function HudOverlays() {
  return (
    <>
      <TouchControlsOverlay />
      <VanessaWelcomeCard />
      <LazyGardenOverlays />
      <TeleportTransitionOverlay />
      <LandscapeOrientationPrompt />
    </>
  );
}
