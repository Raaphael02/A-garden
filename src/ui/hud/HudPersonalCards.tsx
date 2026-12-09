import { Heart, X } from 'lucide-react';
import { isCustomMomentUnlocked } from '../../progression/customMomentsHelpers';
import { getGardenMemory } from '../../progression/memoriesCatalog';
import { getSurpriseCooldownRemainingSec, isSurpriseConditionMet } from '../../progression/surprisesHelpers';
import { useGameStore } from '../../state/useGameStore';
import { MomentPreviewCard } from '../MomentPreviewCard';
import { SurpriseDiscoveryCard } from '../SurpriseDiscoveryCard';

/** Persönliche Karten: Erinnerung, eigener Moment, Überraschung und Flüster-Hinweis. */
export function HudPersonalCards() {
  const currentArea = useGameStore((state) => state.currentArea);
  const timeOfDay = useGameStore((state) => state.timeOfDay);
  const weatherMode = useGameStore((state) => state.weatherMode);
  const activeMemoryId = useGameStore((state) => state.activeMemoryId);
  const activeCustomMomentId = useGameStore(
    (state) => state.activeCustomMomentId,
  );
  const activeSurpriseId = useGameStore((state) => state.activeSurpriseId);
  const discoveredWhisperSurpriseId = useGameStore(
    (state) => state.discoveredWhisperSurpriseId,
  );
  const dismissedWhisperIds = useGameStore(
    (state) => state.dismissedWhisperIds,
  );
  const gardenSave = useGameStore((state) => state.gardenSave);
  const customMoments = useGameStore(
    (state) => state.personalContent.customMoments,
  );
  const surprises = useGameStore((state) => state.personalContent.surprises);
  const openJournal = useGameStore((state) => state.openJournal);
  const closeMemory = useGameStore((state) => state.closeMemory);
  const openCustomMoment = useGameStore((state) => state.openCustomMoment);
  const closeCustomMoment = useGameStore((state) => state.closeCustomMoment);
  const openSurprise = useGameStore((state) => state.openSurprise);
  const closeSurprise = useGameStore((state) => state.closeSurprise);
  const dismissSurpriseWhisper = useGameStore(
    (state) => state.dismissSurpriseWhisper,
  );
  const activeMemory = activeMemoryId ? getGardenMemory(activeMemoryId) ?? null : null;
  const activeCustomMoment = activeCustomMomentId
    ? customMoments.find((m) => m.id === activeCustomMomentId) ?? null
    : null;
  const activeSurprise = activeSurpriseId
    ? surprises.find((s) => s.id === activeSurpriseId) ?? null
    : null;
  const whisperSurprise = discoveredWhisperSurpriseId
    ? surprises.find((s) => s.id === discoveredWhisperSurpriseId && s.enabled) ?? null
    : null;
  const unlockedAreaMoments = customMoments.filter(
    (m) =>
      m.enabled &&
      (m.areaId ?? 'first-meadow') === currentArea &&
      isCustomMomentUnlocked(m, gardenSave, timeOfDay, weatherMode, currentArea),
  );
  const activeMomentIndex = activeCustomMoment
    ? unlockedAreaMoments.findIndex((m) => m.id === activeCustomMoment.id)
    : -1;
  const nextAreaMoment =
    activeMomentIndex >= 0 && unlockedAreaMoments.length > 1
      ? unlockedAreaMoments[(activeMomentIndex + 1) % unlockedAreaMoments.length]
      : null;
  const extraReadyWhisperCount = whisperSurprise
    ? Math.max(
        0,
        surprises.filter((s) => {
          if (
            s.id === whisperSurprise.id ||
            !s.enabled ||
            !s.hiddenUntilTriggered ||
            dismissedWhisperIds.includes(s.id)
          ) {
            return false;
          }
          const triggered =
            gardenSave.triggeredSurpriseIds?.includes(s.id) ?? false;
          if (triggered) {
            if (!s.repeatable) return false;
            if (getSurpriseCooldownRemainingSec(s, gardenSave) > 0) return false;
          }
          return isSurpriseConditionMet(s, {
            currentArea,
            gardenSave,
            timeOfDay,
            weatherMode,
          });
        }).length,
      )
    : 0;
  return (
    <>
            {/* Personal Memory Letter Card */}
            {activeMemory && (
              <article className="pointer-events-auto relative z-30 flex w-[calc(100vw-1.75rem)] max-w-md landscape:max-h-[58vh] overflow-y-auto flex-col gap-2.5 rounded-2xl border border-[#c99b4d]/35 bg-[#fbf8f1] px-4 py-3.5 shadow-md">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#f3e6cb] text-[#9b6c29]">
                      <Heart className="h-4 w-4" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-[11px] font-medium text-[#7b6745]">
                        {activeMemory.locationLabel}
                      </p>
                      <h2 className="font-display text-base font-semibold text-[#1f2e24]">
                        {activeMemory.title}
                      </h2>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={closeMemory}
                    aria-label="Erinnerung schließen"
                    className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-xl border border-[#c99b4d]/25 bg-white text-[#475b4e] shadow-sm hover:bg-[#ebe4d5] active:scale-95"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <p className="text-xs leading-relaxed text-[#34453a] sm:text-sm">
                  {activeMemory.message}
                </p>

                <div className="flex items-center justify-between gap-2 pt-0.5">
                  <span className="font-display text-xs italic text-[#7b6745]">
                    {activeMemory.closing}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      closeMemory();
                      openJournal('memories');
                    }}
                    className="min-h-[36px] shrink-0 whitespace-nowrap rounded-lg border border-[#26332b]/12 bg-white px-2.5 py-1 text-xs font-medium text-[#2f5a3e] hover:bg-[#e6ece4]"
                  >
                    Alle Momente
                  </button>
                </div>
              </article>
            )}

            {/* Custom Creator Moment Card */}
            {activeCustomMoment && (
              <div className="pointer-events-auto relative z-30 w-full max-w-md landscape:max-h-[58vh] overflow-y-auto">
                <MomentPreviewCard moment={activeCustomMoment} />
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                  {nextAreaMoment ? (
                    <div className="flex items-center gap-1.5">
                      <span className="rounded-lg border border-[#26332b]/12 bg-[#f6f4ee] px-2.5 py-1 text-[11px] font-medium text-[#4a5d51] tabular-nums">
                        {activeMomentIndex + 1} / {unlockedAreaMoments.length} in diesem Bereich
                      </span>
                      <button
                        type="button"
                        onClick={() => openCustomMoment(nextAreaMoment.id, true)}
                        className="min-h-[34px] rounded-xl border border-[#3b6b4c]/30 bg-[#f6f4ee] px-2.5 py-1 text-xs font-medium text-[#2f5a3e] shadow-sm hover:bg-[#e6ece4]"
                      >
                        Nächster Moment
                      </button>
                    </div>
                  ) : (
                    <span />
                  )}

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        closeCustomMoment();
                        openJournal('memories');
                      }}
                      className="min-h-[36px] rounded-xl border border-[#26332b]/15 bg-[#f6f4ee] px-3 py-1 text-xs font-medium text-[#2f5a3e] shadow-sm hover:bg-[#e6ece4]"
                    >
                      Momente öffnen
                    </button>
                    <button
                      type="button"
                      onClick={closeCustomMoment}
                      className="flex min-h-[36px] items-center gap-1 rounded-xl bg-[#3b6b4c] px-3.5 py-1 text-xs font-medium text-white shadow-sm hover:bg-[#31593f]"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Schließen</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Discovered Personal Surprise Card */}
            {activeSurprise && (
              <SurpriseDiscoveryCard
                surprise={activeSurprise}
                hasLinkedMoment={Boolean(
                  activeSurprise.linkedMomentId &&
                    customMoments.some(
                      (m) => m.id === activeSurprise.linkedMomentId && m.enabled,
                    ),
                )}
                onOpenLinkedMoment={() => {
                  if (activeSurprise.linkedMomentId) {
                    const targetMomentId = activeSurprise.linkedMomentId;
                    closeSurprise();
                    openCustomMoment(targetMomentId, false);
                  }
                }}
                onClose={closeSurprise}
              />
            )}

            {/* Gentle non-intrusive surprise whisper hint */}
            {whisperSurprise &&
              !activeSurprise &&
              !activeMemory &&
              !activeCustomMoment && (
                <div className="pointer-events-auto flex w-full max-w-md items-center justify-between gap-2 rounded-2xl border border-[#c99b4d]/35 bg-[#fbf8f1] px-3.5 py-2.5 shadow-sm">
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-medium text-[#7b6745]">
                      Ein leiser Fund im Garten
                      {extraReadyWhisperCount > 0
                        ? ` (+${extraReadyWhisperCount} weitere bereit)`
                        : ''}
                    </p>
                    <p className="truncate font-display text-sm font-semibold text-[#1f2e24]">
                      {whisperSurprise.title}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => openSurprise(whisperSurprise.id, false)}
                    className="min-h-[38px] shrink-0 whitespace-nowrap rounded-xl bg-[#3b6b4c] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#31593f]"
                  >
                    Entdecken
                  </button>
                  <button
                    type="button"
                    onClick={() => dismissSurpriseWhisper(whisperSurprise.id)}
                    aria-label="Hinweis ausblenden"
                    className="flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-xl text-[#475b4e] hover:bg-[#ebe4d5]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              )}
          </>
  );
}
