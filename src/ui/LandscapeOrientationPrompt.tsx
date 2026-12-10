import { useEffect, useState } from 'react';
import { Smartphone, RotateCw, X } from 'lucide-react';

export function LandscapeOrientationPrompt() {
  const [isPortraitTouch, setIsPortraitTouch] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const checkOrientation = () => {
      if (typeof window === 'undefined') return;
      const isTouch =
        (window.matchMedia?.('(pointer: coarse)').matches ?? false) ||
        (navigator.maxTouchPoints ?? 0) > 0;
      const isPortrait = window.innerHeight > window.innerWidth;
      setIsPortraitTouch(isTouch && isPortrait);
    };

    checkOrientation();
    window.addEventListener('resize', checkOrientation);
    window.addEventListener('orientationchange', checkOrientation);

    return () => {
      window.removeEventListener('resize', checkOrientation);
      window.removeEventListener('orientationchange', checkOrientation);
    };
  }, []);

  const handleRequestLandscape = async () => {
    try {
      if (document.documentElement.requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      }
      if ('orientation' in screen && 'lock' in (screen.orientation as unknown as { lock: (mode: string) => Promise<void> })) {
        await (screen.orientation as unknown as { lock: (mode: string) => Promise<void> }).lock('landscape');
      }
    } catch {
      // Browsers may restrict orientation locking without native install;
      // prompt remains visible or user simply rotates physically.
    }
    setDismissed(true);
  };

  if (!isPortraitTouch || dismissed) {
    return null;
  }

  // Kein blockierendes Modal mehr: Das Hochformat ist voll spielbar
  // (kompakte Menüs), Querformat ist nur ein Angebot für mehr Sicht.
  // Der Hinweis sitzt als schmale Leiste unter dem Kopfbereich und
  // verdeckt weder die Bildmitte noch die Daumen-Zonen.
  return (
    <div
      role="status"
      aria-label="Querformat empfohlen"
      className="pointer-events-auto fixed left-1/2 top-[calc(var(--safe-top)+6.5rem)] z-40 flex w-[calc(100dvw-1rem)] max-w-sm -translate-x-1/2 items-center gap-2 rounded-2xl border border-[#26332b]/15 bg-[#fbfaf6]/96 py-1.5 pl-3 pr-1.5 shadow-md"
    >
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#3b6b4c]/10 text-[#3b6b4c]">
        <Smartphone className="-rotate-90" size={18} aria-hidden="true" />
      </span>
      <p className="min-w-0 flex-1 text-[11px] leading-snug text-[#4a5d51]">
        <span className="font-semibold text-[#1f2e24]">Querformat</span>{' '}
        gibt mehr Sicht – Hochformat geht genauso.
      </p>
      <button
        type="button"
        onClick={handleRequestLandscape}
        aria-label="Ins Querformat wechseln"
        className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#3b6b4c] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#31593f] active:scale-[0.98]"
      >
        <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Drehen</span>
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Hinweis schließen"
        className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-[#5c6e62] hover:bg-[#e6ece4]"
      >
        <X className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
