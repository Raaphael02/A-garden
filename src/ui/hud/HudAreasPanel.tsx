import { Check, Lock, Sparkles, X } from 'lucide-react';
import { useGameStore } from '../../state/useGameStore';
import { evaluateAreaUnlock, GARDEN_AREAS_LIST } from '../../world/areasCatalog';
import { useSternenpfadPortalStore } from '../../worlds/sternenpfad/portalBridge';

/** Gartenbereiche: Übersicht, Betreten und Freischalten. */
export function HudAreasPanel({ onClose }: { onClose: () => void }) {
  const currentArea = useGameStore((state) => state.currentArea);
  const gardenSave = useGameStore((state) => state.gardenSave);
  const switchArea = useGameStore((state) => state.switchArea);
  const unlockArea = useGameStore((state) => state.unlockArea);
  const plants = gardenSave.plants;
  return (
                <div className="hud-context-panel pointer-events-auto self-start w-full max-w-sm rounded-2xl border border-[#26332b]/10 bg-[#f6f4ee]/95 p-2.5 shadow-md sm:p-3">
              <div className="flex items-center justify-between gap-4">
                <p className="text-xs font-semibold text-[#1f2e24]">
                  Gartenbereiche
                </p>
                <button
                  type="button"
                  onClick={() => onClose()}
                  aria-label="Gartenbereiche schließen"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#475b4e] hover:bg-[#e6ece4]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="mt-2 flex flex-col gap-1.5">
                {GARDEN_AREAS_LIST.map((area) => {
                  const unlocked = gardenSave.unlockedAreas.includes(area.id);
                  const isCurrent = currentArea === area.id;
                  const areaPlantCount = plants.filter(
                    (p) => p.areaId === area.id,
                  ).length;

                  const evalRes = evaluateAreaUnlock(area, gardenSave);
                  const isSecret = Boolean(area.unlockRequirement?.secret);

                  return (
                    <div
                      key={area.id}
                      className={`flex flex-col gap-1.5 rounded-xl border p-2.5 ${
                        isCurrent
                          ? 'border-[#3b6b4c]/35 bg-[#eef4eb]'
                          : 'border-[#26332b]/10 bg-white'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span
                              aria-hidden="true"
                              className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                              style={{ backgroundColor: area.swatchColor }}
                            />
                            <h3 className="truncate text-xs font-semibold text-[#1f2e24]">
                              {area.name}
                            </h3>
                            {isSecret && (
                              <span className="shrink-0 rounded-md bg-[#eef3ef] px-1.5 py-0.5 text-[10px] font-medium text-[#3b6b4c]">
                                Geheim
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-[#4a5d51]">
                            {area.subtitle}
                          </p>
                          <p className="mt-0.5 text-[11px] text-[#5c6e62] tabular-nums">
                            {areaPlantCount} Blumen
                            {area.growthMultiplier > 1
                              ? ` · +${Math.round((area.growthMultiplier - 1) * 100)}% Wachstum`
                              : ''}
                          </p>
                        </div>

                        {isCurrent ? (
                          <span className="flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#3b6b4c]/12 px-2.5 py-1 text-[11px] font-semibold text-[#2b5239]">
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Aktiv</span>
                          </span>
                        ) : unlocked ? (
                          <button
                            type="button"
                            onClick={() => {
                              switchArea(area.id);
                              onClose();
                            }}
                            className="min-h-[34px] shrink-0 whitespace-nowrap rounded-lg bg-[#3b6b4c] px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-[#31593f]"
                          >
                            Betreten
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={!evalRes.canUnlock}
                            onClick={() => {
                              if (unlockArea(area.id)) {
                                onClose();
                              }
                            }}
                            className="flex min-h-[34px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#3b6b4c] px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-[#31593f] disabled:bg-[#d3dad3] disabled:text-[#5d6b61]"
                          >
                            <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>Freischalten</span>
                          </button>
                        )}
                      </div>

                      {!unlocked &&
                        (evalRes.costEntries.length > 0 ||
                          evalRes.conditionChecks.length > 0) && (
                          <div className="flex flex-col gap-0.5 text-[11px] text-[#4a5d51] tabular-nums">
                            {evalRes.conditionChecks.length > 0 && (
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                                {evalRes.conditionChecks.map((cond) => (
                                  <span
                                    key={cond.label}
                                    className={
                                      cond.met ? 'text-[#2b5239]' : 'text-[#7c5347]'
                                    }
                                  >
                                    {cond.met ? '✓ ' : ''}
                                    {cond.label}
                                  </span>
                                ))}
                              </div>
                            )}
                            {evalRes.costEntries.length > 0 && (
                              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                                {evalRes.costEntries.map((item) => (
                                  <span
                                    key={item.resId}
                                    className={
                                      item.enough ? 'text-[#2b5239]' : 'text-[#7c5347]'
                                    }
                                  >
                                    {item.have}/{item.cost} {item.name}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                    </div>
                  );
                })}

                <div className="mt-1 flex items-center justify-between gap-2 rounded-xl border border-[#4f46a8]/25 bg-[#191540] p-2.5 text-[#f0f1ff]">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <Sparkles
                        className="h-3.5 w-3.5 shrink-0 text-[#ffd88a]"
                        aria-hidden="true"
                      />
                      <h3 className="truncate text-xs font-semibold">
                        Sternenpfad der Erinnerungen
                      </h3>
                    </div>
                    <p className="mt-0.5 text-[11px] text-[#c0c3eb]">
                      Nebenwelt für Vanessa · Erinnerungsbaum & Ruhebank
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      useSternenpfadPortalStore.getState().enter();
                      onClose();
                    }}
                    className="min-h-[34px] shrink-0 whitespace-nowrap rounded-lg bg-[#ffd88a] px-3 py-1 text-xs font-semibold text-[#1a1438] transition-colors hover:bg-[#ffe5ad]"
                  >
                    Betreten
                  </button>
                </div>
              </div>
            </div>
  );
}
