import { X } from 'lucide-react';
import { useGameStore } from '../../state/useGameStore';
import type { WorldLightingWarmth } from '../../storage/saveSchema';
import { TIME_OF_DAY_OPTIONS, WEATHER_OPTIONS } from '../../world/atmosphereCatalog';
import { SEASON_LABELS, getSeasonState } from '../../world/seasons';

/** Licht & Tageszeit, Wetter und Außenlicht. */
export function HudAtmospherePanel({ onClose }: { onClose: () => void }) {
  const timeOfDay = useGameStore((state) => state.timeOfDay);
  const weatherMode = useGameStore((state) => state.weatherMode);
  const worldLighting = useGameStore((state) => state.worldLighting);
  const updateWorldLighting = useGameStore((state) => state.updateWorldLighting);
  const setTimeOfDay = useGameStore((state) => state.setTimeOfDay);
  const setWeatherMode = useGameStore((state) => state.setWeatherMode);
  return (
                <div className="hud-context-panel pointer-events-auto w-full max-w-sm self-end rounded-2xl border border-[#26332b]/10 bg-[#f6f4ee]/95 p-2.5 shadow-md sm:p-3">
              <div className="flex items-center justify-between gap-4">
                <p className="text-xs font-semibold text-[#1f2e24]">
                  Licht & Tageszeit
                </p>
                <button
                  type="button"
                  onClick={() => onClose()}
                  aria-label="Schließen"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#475b4e] hover:bg-[#e6ece4]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {TIME_OF_DAY_OPTIONS.map((opt) => {
                  const active = timeOfDay === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setTimeOfDay(opt.id)}
                      className={`min-h-[36px] rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#3b6b4c] text-white'
                          : 'border border-[#26332b]/10 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <p className="mt-3 text-xs font-semibold text-[#1f2e24]">Wetter</p>
              <div className="mt-1.5 grid grid-cols-2 gap-1 sm:grid-cols-4">
                {WEATHER_OPTIONS.map((opt) => {
                  const active = weatherMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setWeatherMode(opt.id)}
                      title={opt.label}
                      className={`min-h-[34px] whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'bg-[#4d8c8b] text-white'
                          : 'border border-[#26332b]/10 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                      }`}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 max-w-[300px] text-[11px] leading-snug text-[#4a5d51]">
                Jahreszeit: {SEASON_LABELS[getSeasonState().season]} (nach Kalenderdatum)
              </p>
              <p className="mt-0.5 max-w-[300px] text-[11px] leading-snug text-[#4a5d51]">
                {WEATHER_OPTIONS.find((w) => w.id === weatherMode)?.description ??
                  'Regen gießt alle Pflanzen auf der Wiese.'}
              </p>

              <div className="mt-3 border-t border-[#26332b]/10 pt-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#1f2e24]">
                    Außenlicht &amp; Lichterketten
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      updateWorldLighting({
                        fairyLightsOn: !worldLighting.fairyLightsOn,
                      })
                    }
                    className={`min-h-[30px] rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      worldLighting.fairyLightsOn
                        ? 'bg-[#c58f3d] text-white'
                        : 'border border-[#26332b]/12 bg-white text-[#3c4d42] hover:bg-[#e6ece4]'
                    }`}
                  >
                    {worldLighting.fairyLightsOn
                      ? 'Lichterketten An'
                      : 'Lichterketten Aus'}
                  </button>
                </div>

                <label className="mt-2 block">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[#3c4d42]">
                    <span>Helligkeit</span>
                    <span className="tabular-nums">
                      {Math.round(worldLighting.outdoorBrightness * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.25}
                    max={1.9}
                    step={0.05}
                    value={worldLighting.outdoorBrightness}
                    onChange={(event) =>
                      updateWorldLighting({
                        outdoorBrightness: Number(event.target.value),
                      })
                    }
                    className="mt-1 h-1.5 w-full cursor-pointer accent-[#3b6b4c]"
                  />
                </label>

                <div className="mt-2 flex flex-wrap gap-1">
                  {(
                    [
                      { id: 'candle', label: 'Kerze' },
                      { id: 'amber', label: 'Bernstein' },
                      { id: 'moonlight', label: 'Mondlicht' },
                      { id: 'rose', label: 'Rosé' },
                      { id: 'emerald', label: 'Smaragd' },
                    ] as Array<{ id: WorldLightingWarmth; label: string }>
                  ).map((opt) => {
                    const active = worldLighting.outdoorWarmth === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateWorldLighting({ outdoorWarmth: opt.id })
                        }
                        className={`min-h-[28px] rounded-lg px-2 py-0.5 text-[11px] font-medium transition-colors ${
                          active
                            ? 'bg-[#3b6b4c] text-white'
                            : 'border border-[#26332b]/10 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
  );
}
