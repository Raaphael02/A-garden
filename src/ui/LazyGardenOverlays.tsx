import { Suspense, useEffect, useState } from 'react';
import {
  DynamicImportBoundary,
  lazyWithRetry,
} from '../core/lazyWithRetry';
import { useGameStore } from '../state/useGameStore';

/**
 * Rarely used overlays are split into separate chunks and are not downloaded
 * during the initial garden load. Once opened, an overlay stays mounted so
 * its local UI state behaves as it did before code-splitting.
 */
const GardenJournalModal = lazyWithRetry(async () => {
  const module = await import('./GardenJournalModal');
  return { default: module.GardenJournalModal };
}, 'garden-journal-modal');

const TeleportMapModal = lazyWithRetry(async () => {
  const module = await import('./TeleportMapModal');
  return { default: module.TeleportMapModal };
}, 'teleport-map-modal');

const StarTelescopeModal = lazyWithRetry(async () => {
  const module = await import('./StarTelescopeModal');
  return { default: module.StarTelescopeModal };
}, 'star-telescope-modal');

const PhotoModeOverlay = lazyWithRetry(async () => {
  const module = await import('./PhotoModeOverlay');
  return { default: module.PhotoModeOverlay };
}, 'photo-mode-overlay');

const NewGardenDialog = lazyWithRetry(async () => {
  const module = await import('./NewGardenDialog');
  return { default: module.NewGardenDialog };
}, 'new-garden-dialog');

function useHasBeenOpened(open: boolean): boolean {
  const [hasBeenOpened, setHasBeenOpened] = useState(open);

  useEffect(() => {
    if (open) {
      // Latch: mount the overlay once it has been opened the first time.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setHasBeenOpened(true);
    }
  }, [open]);

  return open || hasBeenOpened;
}

function OverlayLoadingIndicator() {
  return (
    <div
      role="status"
      className="pointer-events-none fixed bottom-24 left-1/2 z-[80] -translate-x-1/2 rounded-full border border-[#26332b]/10 bg-[#f6f4ee]/95 px-4 py-2 text-sm font-medium text-[#26332b] shadow-sm"
    >
      Lädt …
    </div>
  );
}

export function LazyGardenOverlays() {
  const journalOpen = useGameStore((state) => state.journalOpen);
  const teleportMapOpen = useGameStore((state) => state.teleportMapOpen);
  const telescopeModalOpen = useGameStore(
    (state) => state.telescopeModalOpen,
  );
  const photoModeActive = useGameStore((state) => state.photoModeActive);
  const newGardenModalOpen = useGameStore(
    (state) => state.newGardenModalOpen,
  );

  const journalMounted = useHasBeenOpened(journalOpen);
  const teleportMapMounted = useHasBeenOpened(teleportMapOpen);
  const telescopeMounted = useHasBeenOpened(telescopeModalOpen);
  const photoModeMounted = useHasBeenOpened(photoModeActive);
  const newGardenMounted = useHasBeenOpened(newGardenModalOpen);

  const anyOverlayOpen =
    journalOpen ||
    teleportMapOpen ||
    telescopeModalOpen ||
    photoModeActive ||
    newGardenModalOpen;

  return (
    <DynamicImportBoundary>
      <Suspense fallback={anyOverlayOpen ? <OverlayLoadingIndicator /> : null}>
        {photoModeMounted ? <PhotoModeOverlay /> : null}
        {journalMounted ? <GardenJournalModal /> : null}
        {teleportMapMounted ? <TeleportMapModal /> : null}
        {telescopeMounted ? <StarTelescopeModal /> : null}
        {newGardenMounted ? <NewGardenDialog /> : null}
      </Suspense>
    </DynamicImportBoundary>
  );
}
