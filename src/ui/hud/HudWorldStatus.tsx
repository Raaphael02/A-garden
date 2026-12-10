import { X } from 'lucide-react';
import { useGameStore } from '../../state/useGameStore';
import { triggerNearestCharacterInteraction, useNearbyInteractiveTarget } from '../../character/characterInteractivity';
import { INTERACTIVE_INSPECTABLES, INTERACTIVE_PICKUPS } from '../../world/props/worldInteractionCatalog';
import { isEasterEggDiscovered } from '../../world/props/HiddenEasterEggsLayer';
import { getPaperBoatSpec } from '../../world/props/paperBoatState';
import {
  getAtmosphereElapsedSec,
  getEffectiveTimeOfDay,
} from '../../world/atmosphereCatalog';
import {
  useHasActiveCustomMoment,
  useHasActiveMemory,
  useHasActiveSurprise,
} from './hudGuards';

/** Weltstatus: inspizierte Orte, getragene Gegenstände, Papierboote, Nähe-Hinweis und Aktivität. */
export function HudWorldStatus() {
  const hudVisible = useGameStore((state) => state.hudVisible);
  const currentArea = useGameStore((state) => state.currentArea);
  const cameraMode = useGameStore((state) => state.cameraMode);
  const timeOfDay = useGameStore((state) => state.timeOfDay);
  const journalOpen = useGameStore((state) => state.journalOpen);
  const characterPose = useGameStore((state) => state.characterPose);
  const teleportMapOpen = useGameStore((state) => state.teleportMapOpen);
  const telescopeModalOpen = useGameStore((state) => state.telescopeModalOpen);
  const activeMemoryId = useGameStore((state) => state.activeMemoryId);
  const activeCustomMomentId = useGameStore(
    (state) => state.activeCustomMomentId,
  );
  const activeSurpriseId = useGameStore((state) => state.activeSurpriseId);
  const heldWorldItemId = useGameStore((state) => state.heldWorldItemId);
  const heldPaperBoatId = useGameStore((state) => state.heldPaperBoatId);
  const activePaperBoatIds = useGameStore((state) => state.activePaperBoatIds);
  const inspectedFeature = useGameStore((state) => state.inspectedFeature);
  const discoveredSecretFeatures = useGameStore(
    (state) => state.discoveredSecretFeatures,
  );
  const dropHeldWorldItemAtCharacter = useGameStore(
    (state) => state.dropHeldWorldItemAtCharacter,
  );
  const launchHeldPaperBoatNearCharacter = useGameStore(
    (state) => state.launchHeldPaperBoatNearCharacter,
  );
  const foldExtraPaperBoat = useGameStore((state) => state.foldExtraPaperBoat);
  const closeInspectedFeature = useGameStore(
    (state) => state.closeInspectedFeature,
  );
  const setTimeOfDay = useGameStore((state) => state.setTimeOfDay);
  const activeGardenActivity = useGameStore(
    (state) => state.activeGardenActivity,
  );
  const stopGardenActivity = useGameStore((state) => state.stopGardenActivity);
  const hasActiveMemory = useHasActiveMemory();
  const hasActiveCustomMoment = useHasActiveCustomMoment();
  const hasActiveSurprise = useHasActiveSurprise();
  const heldWorldItem = heldWorldItemId
    ? INTERACTIVE_PICKUPS.find((p) => p.id === heldWorldItemId) ?? null
    : null;
  const heldPaperBoat = heldPaperBoatId
    ? getPaperBoatSpec(heldPaperBoatId) ?? null
    : null;
  const canFoldExtraPaperBoat =
    currentArea === 'whispering-brook' &&
    !heldPaperBoatId &&
    !heldWorldItemId &&
    activePaperBoatIds.length < 3 &&
    isEasterEggDiscovered('egg-paperboat-brook');
  const totalSecretFeatures = INTERACTIVE_INSPECTABLES.filter((i) => i.isSecret).length;
  const nearbyTarget = useNearbyInteractiveTarget(
    hudVisible &&
      !journalOpen &&
      !teleportMapOpen &&
      !telescopeModalOpen &&
      !activeMemoryId &&
      !activeCustomMomentId &&
      !activeSurpriseId &&
      cameraMode === 'character',
  );
  return (
    <>
            {/* Inspected World Feature Lore Card */}
            {inspectedFeature &&
              !hasActiveMemory &&
              !hasActiveCustomMoment &&
              !hasActiveSurprise &&
              !journalOpen &&
              !teleportMapOpen &&
              !telescopeModalOpen && (
                <div className="pointer-events-auto relative z-30 flex hud-context-panel w-full max-w-md flex-col gap-2 rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/98 px-4 py-3 shadow-md">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex flex-wrap items-center gap-1.5">
                        <span className="inline-block rounded-md bg-[#e5eee3] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#2d583d]">
                          {inspectedFeature.loreTag}
                        </span>
                        {totalSecretFeatures > 0 &&
                          discoveredSecretFeatures.includes(inspectedFeature.id) && (
                            <span className="text-[11px] font-medium text-[#5c6f62]">
                              Geheimnisse: {discoveredSecretFeatures.length}/{totalSecretFeatures}
                            </span>
                          )}
                      </div>
                      <h2 className="font-display text-sm font-semibold text-[#1f2e24] sm:text-base">
                        {inspectedFeature.title}
                      </h2>
                      <p className="text-[11px] font-medium text-[#54685a]">
                        {inspectedFeature.subtitle}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={closeInspectedFeature}
                      aria-label="Hinweis schließen"
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#26332b]/12 bg-white text-[#36473c] transition-colors hover:bg-[#e6ece4]"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed text-[#2c3c31]">
                    {inspectedFeature.body}
                  </p>
                </div>
              )}

            {/* Contextual Proximity Interaction Chip (PC [E] / Click) –
                bewusst oberhalb der Abstell-Leiste, damit die
                Kontextaktion nicht unter „Abstellen“ rutscht. */}
            {nearbyTarget && !hasActiveMemory && !hasActiveCustomMoment && !hasActiveSurprise && (
              <button
                type="button"
                onClick={() => triggerNearestCharacterInteraction()}
                className="pointer-events-auto hidden items-center gap-2 rounded-xl border border-[#3b6b4c]/25 bg-[#f6f4ee]/95 min-h-[44px] px-3 py-1.5 text-xs font-medium text-[#1f2e24] shadow-sm transition-colors hover:bg-[#e6ece4] active:scale-[0.98] md:flex"
              >
                <span className="flex h-5 min-w-[20px] items-center justify-center rounded-md border border-[#26332b]/20 bg-white px-1 font-mono text-[11px] font-semibold text-[#2b5239]">
                  E
                </span>
                <span>{nearbyTarget.actionLabel}</span>
                <span className="text-[#556b5d]">· {nearbyTarget.title}</span>
              </button>
            )}

            {/* Carried World Item Bar */}
            {heldWorldItem &&
              characterPose === 'stand' &&
              !hasActiveMemory &&
              !hasActiveCustomMoment &&
              !hasActiveSurprise && (
                <div className="pointer-events-auto flex w-full max-w-md items-center justify-between gap-2.5 rounded-xl border border-[#3b6b4c]/25 bg-[#f6f4ee]/95 px-3 py-2 shadow-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#1f2e24]">
                      In der Hand: {heldWorldItem.title}
                    </p>
                    <p className="truncate text-[11px] text-[#4f6456]">
                      Leuchte auf einen Ablage-Ring oder stelle es direkt ab.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={dropHeldWorldItemAtCharacter}
                    className="min-h-[44px] shrink-0 whitespace-nowrap rounded-lg bg-[#3b6b4c] px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-[#31593f] active:scale-[0.98]"
                  >
                    Abstellen
                  </button>
                </div>
              )}

            {/* Carried Paper Boat Bar */}
            {heldPaperBoat &&
              characterPose === 'stand' &&
              !hasActiveMemory &&
              !hasActiveCustomMoment &&
              !hasActiveSurprise && (
                <div className="pointer-events-auto flex w-full max-w-md items-center justify-between gap-2.5 rounded-xl border border-[#3b6b4c]/25 bg-[#f6f4ee]/95 px-3 py-2 shadow-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-semibold text-[#1f2e24]">
                      In der Hand: {heldPaperBoat.title}
                    </p>
                    <p className="truncate text-[11px] text-[#4f6456]">
                      Klicke auf eine Wasserstelle in Reichweite (Bach, Becken oder Quelllauf) oder drücke E am Ufer.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={launchHeldPaperBoatNearCharacter}
                    className="min-h-[44px] shrink-0 whitespace-nowrap rounded-lg bg-[#3b6b4c] px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-[#31593f] active:scale-[0.98]"
                  >
                    Ins Wasser setzen
                  </button>
                </div>
              )}

            {/* Fold Extra Paper Boat Chip in Whispering Brook once discovered */}
            {canFoldExtraPaperBoat &&
              characterPose === 'stand' &&
              !hasActiveMemory &&
              !hasActiveCustomMoment &&
              !hasActiveSurprise && (
                <button
                  type="button"
                  onClick={foldExtraPaperBoat}
                  className="pointer-events-auto flex items-center gap-2 rounded-xl border border-[#26332b]/15 bg-[#f6f4ee]/95 px-3 py-1.5 text-xs font-medium text-[#1f2e24] shadow-sm transition-colors hover:bg-[#e6ece4] active:scale-[0.98]"
                >
                  <span>Weiteres Papierboot falten</span>
                  <span className="text-[#556b5d]">({activePaperBoatIds.length}/3)</span>
                </button>
              )}

            {/* Active Serene Garden Activity Banner */}
            {activeGardenActivity !== 'none' && (
              <div className="pointer-events-auto flex w-full max-w-md flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[#26332b]/12 bg-[#f6f4ee]/95 px-3.5 py-2.5 shadow-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-display text-sm font-semibold text-[#1f2e24]">
                    {activeGardenActivity === 'pond-relax'
                      ? 'Am Gartenteich entspannen'
                      : activeGardenActivity === 'picnic'
                        ? 'Picknick auf der Wiese'
                        : 'Sternenhimmel beobachten'}
                  </p>
                  <p className="text-[11px] text-[#4a5d51]">
                    {activeGardenActivity === 'pond-relax'
                      ? 'Kois ziehen leise Bahnen zwischen den Seerosen.'
                      : activeGardenActivity === 'picnic'
                        ? 'Warmer Tee und frische Beeren in der Sonne.'
                        : 'Schau in den ruhigen Himmel über deinem Garten.'}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {activeGardenActivity === 'stargaze' &&
                    getEffectiveTimeOfDay(
                      timeOfDay,
                      getAtmosphereElapsedSec(),
                    ) !== 'night' && (
                    <button
                      type="button"
                      onClick={() => setTimeOfDay('night')}
                      className="min-h-[36px] whitespace-nowrap rounded-xl border border-[#3b6b4c]/30 bg-white px-2.5 py-1 text-xs font-medium text-[#2f5a3e] hover:bg-[#e6ece4]"
                    >
                      Nachthimmel
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={stopGardenActivity}
                    className="min-h-[36px] whitespace-nowrap rounded-xl bg-[#3b6b4c] px-3 py-1 text-xs font-medium text-white hover:bg-[#31593f]"
                  >
                    Weitergehen
                  </button>
                </div>
              </div>
            )}
          </>
  );
}
