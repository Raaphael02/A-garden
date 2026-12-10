import { useEffect, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import { useGameStore } from '../../state/useGameStore';

/** Statusanzeigen: Aktions-Rückmeldung und Kräuterwirkungs-Timer. */
export function HudStatusChips() {
  const hudVisible = useGameStore((state) => state.hudVisible);
  const actionFeedback = useGameStore((state) => state.actionFeedback);
  const herbEffect = useGameStore((state) => state.herbEffect);
  const clearHerbEffect = useGameStore((state) => state.clearHerbEffect);
  const setActionFeedback = useGameStore((state) => state.setActionFeedback);
  const [herbTimerState, setHerbTimerState] = useState<{
    remainingSec: number;
    pct: number;
  } | null>(null);
  useEffect(() => {
    if (!actionFeedback) return;
    const timer = window.setTimeout(() => {
      setActionFeedback(null);
    }, 2600);
    return () => window.clearTimeout(timer);
  }, [actionFeedback, setActionFeedback]);

  useEffect(() => {
    if (!herbEffect) {
      // Clear the countdown when the effect ends.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setHerbTimerState(null);
      return;
    }
    const update = () => {
      const now = Date.now();
      const total = Math.max(1000, herbEffect.endsAt - herbEffect.startedAt);
      const remainingMs = Math.max(0, herbEffect.endsAt - now);
      if (remainingMs <= 0) {
        clearHerbEffect();
        setHerbTimerState(null);
        return;
      }
      const next = {
        remainingSec: Math.ceil(remainingMs / 1000),
        pct: Math.round((remainingMs / total) * 100),
      };
      // Kein Re-Render, wenn sich die Anzeige nicht geändert hat.
      setHerbTimerState((prev) =>
        prev &&
        prev.remainingSec === next.remainingSec &&
        prev.pct === next.pct
          ? prev
          : next,
      );
    };
    update();
    const timer = window.setInterval(update, 500);
    return () => window.clearInterval(timer);
  }, [herbEffect, clearHerbEffect]);
  return (
    <>
          {hudVisible && actionFeedback && (
            <div className="self-center max-w-full rounded-xl border border-[#26332b]/10 bg-[#f6f4ee]/95 px-3 py-1.5 text-center text-xs font-medium text-[#26332b] shadow-sm">
              {actionFeedback}
            </div>
          )}

          {hudVisible && herbEffect && herbTimerState && (
            <div className="pointer-events-auto self-center flex min-w-[210px] max-w-xs items-center gap-2.5 rounded-xl border border-[#7f6a93]/25 bg-[#f7f3ea]/95 px-3 py-1.5 shadow-sm">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#725a8c]" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-[#3b2f47]">
                  <span className="truncate">{herbEffect.itemName}</span>
                  <span className="shrink-0 tabular-nums text-[#67527c]">
                    {herbTimerState.remainingSec}s
                  </span>
                </div>
                <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-[#e6dfd1]">
                  <div
                    className="h-full rounded-full bg-[#8b73a5] transition-all duration-300"
                    style={{ width: `${herbTimerState.pct}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={clearHerbEffect}
                aria-label="Kräuterwirkung beenden"
                title="Sofort abklingen"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[#5d4c6e] hover:bg-[#eae2d3]"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </>
  );
}
