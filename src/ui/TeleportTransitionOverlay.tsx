import { Compass } from 'lucide-react';
import { useGameStore } from '../state/useGameStore';

export function TeleportTransitionOverlay() {
  const teleportTransition = useGameStore((s) => s.teleportTransition);

  if (!teleportTransition) return null;

  const isVeiled = teleportTransition.phase === 'fading-out';

  return (
    <div
      aria-live="polite"
      className={`fixed inset-0 z-50 flex items-center justify-center transition-opacity duration-300 ${
        isVeiled
          ? 'pointer-events-auto bg-[#efeadd]/96 opacity-100'
          : 'pointer-events-none bg-[#efeadd]/96 opacity-0'
      }`}
    >
      <div className="flex flex-col items-center gap-2.5 rounded-2xl border border-[#26332b]/10 bg-[#f6f4ee] px-6 py-4 shadow-md">
        <Compass className="h-6 w-6 text-[#3b6b4c]" aria-hidden="true" />
        <p className="font-display text-base font-semibold text-[#1f2e24]">
          {teleportTransition.targetLabel}
        </p>
        <p className="text-xs text-[#4a5d51]">Sanfter Übergang …</p>
      </div>
    </div>
  );
}
