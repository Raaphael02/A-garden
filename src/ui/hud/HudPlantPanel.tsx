import { Droplets, GitMerge, Sparkles, X } from 'lucide-react';
import { GROWTH_STAGE_LABELS, getGrowthStage, getMoistureStatusInfo } from '../../growth/growthEngine';
import { canHarvestPlantSeeds, getHarvestCooldownRemainingSec } from '../../inventory/inventoryCatalog';
import { getPlantSpecies } from '../../plants/plantCatalog';
import { formatTraitSummary } from '../../plants/plantGenetics';
import { useGameStore } from '../../state/useGameStore';

/** Pflanzenpanel: ausgewählte Pflanze inspizieren, gießen, ernten, kreuzen. */
export function HudPlantPanel() {
  const activeTool = useGameStore((state) => state.activeTool);
  const selectedPlantId = useGameStore((state) => state.selectedPlantId);
  const breedingSourcePlantId = useGameStore(
    (state) => state.breedingSourcePlantId,
  );
  const selectPlant = useGameStore((state) => state.selectPlant);
  const startCrossbreed = useGameStore((state) => state.startCrossbreed);
  const cancelCrossbreed = useGameStore((state) => state.cancelCrossbreed);
  const waterPlant = useGameStore((state) => state.waterPlant);
  const harvestPlantSeeds = useGameStore((state) => state.harvestPlantSeeds);
  const plants = useGameStore((state) => state.gardenSave.plants);
  const selectedPlant = selectedPlantId
    ? plants.find((p) => p.id === selectedPlantId) ?? null
    : null;
  const selectedSpecies = selectedPlant
    ? getPlantSpecies(selectedPlant.speciesId) ?? null
    : null;
  const moistureInfo = selectedPlant
    ? getMoistureStatusInfo(selectedPlant)
    : null;
  const moisturePct = moistureInfo?.pct ?? 0;
  const selectedStage = selectedPlant
    ? getGrowthStage(selectedPlant.growthProgress)
    : null;
  const harvestable = selectedPlant ? canHarvestPlantSeeds(selectedPlant) : false;
  const harvestCooldownSec = selectedPlant
    ? getHarvestCooldownRemainingSec(selectedPlant)
    : 0;
  return (
    <>
            {/* Selected Plant Inspection, Watering, Seed Harvesting & Crossbreeding Card */}
            {selectedPlant && selectedSpecies && selectedStage && activeTool !== 'edit' && (
              <div className="pointer-events-auto relative z-30 flex w-[calc(100vw-1.75rem)] max-w-md landscape:max-h-[58vh] overflow-y-auto flex-col gap-2.5 rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/98 px-3.5 py-3 shadow-md backdrop-blur-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span
                        aria-hidden="true"
                        className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: selectedPlant.traits.petalColor }}
                      />
                      <h2 className="font-display truncate text-base font-semibold text-[#1f2e24]">
                        {selectedSpecies.name}
                      </h2>
                    </div>
                    <p className="mt-0.5 text-xs text-[#475b4e] tabular-nums">
                      <span>{GROWTH_STAGE_LABELS[selectedStage]}</span>
                      <span aria-hidden="true" className="mx-1.5">
                        ·
                      </span>
                      <span>{Math.round(selectedPlant.growthProgress * 100)}%</span>
                      <span aria-hidden="true" className="mx-1.5">
                        ·
                      </span>
                      <span
                        className={
                          moistureInfo?.status === 'overwatered'
                            ? 'font-medium text-[#2c5e8a]'
                            : moistureInfo?.status === 'ideal'
                              ? 'font-medium text-[#2f6e49]'
                              : moistureInfo?.status === 'dry'
                                ? 'font-medium text-[#9b6127]'
                                : ''
                        }
                      >
                        {moistureInfo?.label ?? 'Trocken'} ({moisturePct}%)
                      </span>
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#556b5d] tabular-nums">
                      {selectedPlant.traits.variantLabel
                        ? `${selectedPlant.traits.variantLabel} · `
                        : ''}
                      {formatTraitSummary(selectedPlant.traits)}
                      {moistureInfo
                        ? ` · Bedarf: ${moistureInfo.needLabel} (${Math.round(
                            moistureInfo.idealMin * 100,
                          )}–${Math.round(moistureInfo.idealMax * 100)}%)`
                        : ''}
                    </p>
                    <div className="relative mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#dfe6dc]">
                      {moistureInfo && (
                        <div
                          aria-hidden="true"
                          title={`Idealbereich ${Math.round(moistureInfo.idealMin * 100)}–${Math.round(moistureInfo.idealMax * 100)}%`}
                          className="absolute inset-y-0 border-x border-[#3b6b4c]/40 bg-[#3b6b4c]/12"
                          style={{
                            left: `${Math.round(moistureInfo.idealMin * 100)}%`,
                            width: `${Math.round((moistureInfo.idealMax - moistureInfo.idealMin) * 100)}%`,
                          }}
                        />
                      )}
                      <div
                        className={`relative h-full rounded-full transition-all duration-300 ${
                          moistureInfo?.status === 'overwatered'
                            ? 'bg-[#356ba3]'
                            : moistureInfo?.status === 'dry'
                              ? 'bg-[#c78b4a]'
                              : 'bg-[#5b9f9e]'
                        }`}
                        style={{ width: `${Math.max(4, moisturePct)}%` }}
                      />
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      selectPlant(null);
                      cancelCrossbreed();
                    }}
                    aria-label="Pflanzenansicht schließen"
                    className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-xl border border-[#26332b]/15 bg-white text-[#36473c] shadow-sm transition-colors hover:bg-[#e6ece4] active:scale-95"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {breedingSourcePlantId === selectedPlant.id ? (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-[#3b6b4c]/20 bg-[#edf3eb] px-3 py-2">
                    <p className="text-xs font-medium text-[#2b4935]">
                      Tippe jetzt eine zweite blühende Blume auf der Wiese an.
                    </p>
                    <button
                      type="button"
                      onClick={cancelCrossbreed}
                      className="min-h-[36px] shrink-0 whitespace-nowrap rounded-lg border border-[#26332b]/15 bg-white px-2.5 py-1 text-xs font-medium text-[#36473c] hover:bg-[#e6ece4]"
                    >
                      Abbrechen
                    </button>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => waterPlant(selectedPlant.id)}
                      className={`flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-medium text-white transition-colors active:scale-[0.98] ${
                        moistureInfo?.isOverwatered
                          ? 'bg-[#6b8fa3] hover:bg-[#5c7d91]'
                          : 'bg-[#4d8c8b] hover:bg-[#3f7a79]'
                      }`}
                    >
                      <Droplets className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {moistureInfo?.isOverwatered ? 'Sehr nass' : 'Gießen'}
                      </span>
                    </button>

                    {selectedStage === 'bloom' && (
                      <>
                        <button
                          type="button"
                          disabled={!harvestable}
                          onClick={() => harvestPlantSeeds(selectedPlant.id)}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#3b6b4c] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#31593f] disabled:bg-[#cfd6cf] disabled:text-[#5d6b61] tabular-nums"
                        >
                          <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {harvestable ? 'Samen' : `${harvestCooldownSec}s`}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => startCrossbreed(selectedPlant.id)}
                          className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#3b6b4c]/30 bg-white px-3 py-2 text-xs font-medium text-[#2f5a3e] transition-colors hover:bg-[#e6ece4] active:scale-[0.98]"
                        >
                          <GitMerge className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Kreuzen</span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </>
  );
}
