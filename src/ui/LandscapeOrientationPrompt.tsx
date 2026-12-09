import { useEffect, useState } from 'react';
import { Smartphone, RotateCw, Check, X } from 'lucide-react';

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

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Querformat empfohlen"
      className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs"
    >
      <div className="relative w-full max-w-xs rounded-3xl border border-[#26332b]/15 bg-[#fbfaf6] p-5 shadow-2xl text-center">
        {/* Dismiss close button */}
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Hinweis schließen"
          className="absolute right-3.5 top-3.5 flex h-8 w-8 items-center justify-center rounded-xl text-[#5c6e62] hover:bg-[#e6ece4]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        {/* Animated Rotation Device Graphic */}
        <div className="mx-auto mb-3.5 flex h-16 w-16 items-center justify-center rounded-2xl bg-[#3b6b4c]/10 text-[#3b6b4c]">
          <div className="relative flex items-center justify-center">
            <Smartphone className="h-8 w-8 transition-transform duration-700 ease-in-out -rotate-90" aria-hidden="true" />
            <RotateCw className="absolute -bottom-1 -right-1 h-4 w-4 text-[#7c561c] animate-spin" style={{ animationDuration: '4s' }} aria-hidden="true" />
          </div>
        </div>

        <h2 className="font-display text-base font-semibold text-[#1f2e24]">
          Querformat empfohlen
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[#4a5d51]">
          „A Garden for You“ ist für das Querformat (Landscape) gestaltet – für weite Kamerasicht und entspannte Daumensteuerung links und rechts.
        </p>

        <div className="mt-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={handleRequestLandscape}
            className="flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-[#3b6b4c] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#31593f] active:scale-[0.98]"
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ins Querformat wechseln</span>
          </button>

          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="min-h-[38px] rounded-xl border border-[#26332b]/15 bg-white px-3 py-1.5 text-xs font-medium text-[#4a5d51] transition-colors hover:bg-[#e6ece4]"
          >
            Im Hochformat fortfahren
          </button>
        </div>
      </div>
    </div>
  );
}
