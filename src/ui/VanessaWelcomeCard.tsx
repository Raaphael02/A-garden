import { Heart, Sprout } from 'lucide-react';
import { useGameStore } from '../state/useGameStore';

export function VanessaWelcomeCard() {
  const storageReady = useGameStore((state) => state.storageReady);
  const hasSeenWelcome = useGameStore(
    (state) => state.gardenSave.hasSeenWelcome,
  );
  const hudVisible = useGameStore((state) => state.hudVisible);
  const journalOpen = useGameStore((state) => state.journalOpen);
  const newGardenModalOpen = useGameStore((state) => state.newGardenModalOpen);
  const activeMemoryId = useGameStore((state) => state.activeMemoryId);
  const dismissWelcomeIntro = useGameStore(
    (state) => state.dismissWelcomeIntro,
  );

  if (
    !storageReady ||
    hasSeenWelcome !== false ||
    !hudVisible ||
    journalOpen ||
    newGardenModalOpen ||
    activeMemoryId
  ) {
    return null;
  }

  return (
    <div className="pointer-events-auto fixed inset-x-3.5 top-20 z-20 mx-auto max-w-md sm:inset-x-6 sm:top-24">
      <article className="rounded-2xl border border-[#c99b4d]/35 bg-[#fbf8f1] p-4 shadow-lg">
        <div className="flex items-start gap-3">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#f3e6cb] text-[#9b6c29]">
            <Heart className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-base font-semibold text-[#1f2e24] sm:text-lg">
              Willkommen in deinem Garten, Vanessa
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-[#36473c]">
              Hier gibt es keine Eile und keine festen Pflichten. Laufe mit{' '}
              <span className="font-medium text-[#1f2e24]">WASD</span> oder dem{' '}
              <span className="font-medium text-[#1f2e24]">Joystick</span> über die Wiese, schau dich um und untersuche Blumen oder leuchtende Herzen mit{' '}
              <span className="font-medium text-[#1f2e24]">E</span> bzw. per Tippen.
            </p>
          </div>
        </div>

        <div className="mt-3 flex items-center justify-end">
          <button
            type="button"
            onClick={dismissWelcomeIntro}
            className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#3b6b4c] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#31593f]"
          >
            <Sprout className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Wiese erkunden</span>
          </button>
        </div>
      </article>
    </div>
  );
}
