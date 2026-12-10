import { Home, Moon, Palette, Sun, X } from 'lucide-react';
import { useGameStore } from '../../state/useGameStore';
import type { HouseLightingWarmth, HouseRugStyle, HouseWallTheme } from '../../storage/saveSchema';
import {
  useHasActiveCustomMoment,
  useHasActiveMemory,
  useHasActiveSurprise,
} from './hudGuards';
import {
  useHasSelectedDecoration,
  useHasSelectedPlant,
} from './hudGuards';

/** Gartenhaus: Innenraum-Gestaltung, Sitzen/Schlafen und Etagen-Leiste. */
export function HudHousePanel() {
  const playerInsideGardenHouse = useGameStore(
    (state) => state.playerInsideGardenHouse,
  );
  const gardenHouseFloor = useGameStore((state) => state.gardenHouseFloor);
  const houseCustomizerOpen = useGameStore((state) => state.houseCustomizerOpen);
  const houseInterior = useGameStore((state) => state.houseInterior);
  const characterPose = useGameStore((state) => state.characterPose);
  const activePoseTargetLabel = useGameStore(
    (state) => state.activePoseTargetLabel,
  );
  const setGardenHouseFloor = useGameStore((state) => state.setGardenHouseFloor);
  const openHouseCustomizer = useGameStore((state) => state.openHouseCustomizer);
  const closeHouseCustomizer = useGameStore(
    (state) => state.closeHouseCustomizer,
  );
  const updateHouseInterior = useGameStore((state) => state.updateHouseInterior);
  const standUpOrWakeUp = useGameStore((state) => state.standUpOrWakeUp);
  const sleepThroughNight = useGameStore((state) => state.sleepThroughNight);
  const hasActiveMemory = useHasActiveMemory();
  const hasActiveCustomMoment = useHasActiveCustomMoment();
  const hasActiveSurprise = useHasActiveSurprise();
  const hasSelectedPlant = useHasSelectedPlant();
  const hasSelectedDecoration = useHasSelectedDecoration();
  return (
    <>
            {/* Garden House Interior Customizer Card */}
            {playerInsideGardenHouse && houseCustomizerOpen && (
              <div className="pointer-events-auto relative z-30 flex hud-context-panel w-full max-w-md flex-col gap-2.5 rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/98 p-3.5 shadow-lg">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#1f2e24]">
                      Gartenhaus gestalten
                    </h2>
                    <p className="text-[11px] text-[#4a5d51]">
                      Wähle Wandton, Teppich und Lichtstimmung für dein Zuhause
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={closeHouseCustomizer}
                    aria-label="Gestaltung schließen"
                    className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-xl border border-[#26332b]/15 bg-white text-[#36473c] shadow-sm transition-colors hover:bg-[#e6ece4] active:scale-95"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div>
                  <p className="mb-1 text-[11px] font-medium text-[#4a5d51]">
                    Wandfarbe & Holzton
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {(
                      [
                        ['warm-oak', 'Eiche'],
                        ['sage-cottage', 'Salbei'],
                        ['cream-linen', 'Creme'],
                        ['lavender-dusk', 'Lavendel'],
                      ] as Array<[HouseWallTheme, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => updateHouseInterior({ wallTheme: id })}
                        className={`min-h-[34px] rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                          houseInterior.wallTheme === id
                            ? 'bg-[#3b6b4c] text-white'
                            : 'border border-[#26332b]/12 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1 text-[11px] font-medium text-[#4a5d51]">
                    Teppiche (Erdgeschoss & Dachboden)
                  </p>
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                    {(
                      [
                        ['cream-woven', 'Natur'],
                        ['rose-meadow', 'Rosa'],
                        ['moss-braid', 'Moos'],
                        ['starry-navy', 'Abendblau'],
                      ] as Array<[HouseRugStyle, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => updateHouseInterior({ rugStyle: id })}
                        className={`min-h-[34px] rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                          houseInterior.rugStyle === id
                            ? 'bg-[#3b6b4c] text-white'
                            : 'border border-[#26332b]/12 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {(
                      [
                        ['candle', 'Kerzenschein'],
                        ['golden', 'Goldlicht'],
                        ['moonlight', 'Mondschein'],
                      ] as Array<[HouseLightingWarmth, string]>
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => updateHouseInterior({ lightingWarmth: id })}
                        className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          houseInterior.lightingWarmth === id
                            ? 'bg-[#3b6b4c] text-white'
                            : 'border border-[#26332b]/12 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        updateHouseInterior({
                          extraFairyLights: !houseInterior.extraFairyLights,
                        })
                      }
                      className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        houseInterior.extraFairyLights
                          ? 'bg-[#3b6b4c] text-white'
                          : 'border border-[#26332b]/12 bg-white text-[#26332b]'
                      }`}
                    >
                      Lichterketten
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateHouseInterior({
                          freshBouquets: !houseInterior.freshBouquets,
                        })
                      }
                      className={`min-h-[34px] rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                        houseInterior.freshBouquets
                          ? 'bg-[#3b6b4c] text-white'
                          : 'border border-[#26332b]/12 bg-white text-[#26332b]'
                      }`}
                    >
                      Blumensträuße
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Serene Sitting & Sleeping Card (with Skip-Night option when in bed) */}
            {characterPose !== 'stand' &&
              !hasActiveMemory &&
              !hasActiveCustomMoment &&
              !hasActiveSurprise && (
                <div className="pointer-events-auto relative z-30 flex hud-context-panel w-full max-w-md flex-col gap-2.5 rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/98 px-3.5 py-3 shadow-md backdrop-blur-sm">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#e7efe4] text-[#3b6b4c]">
                        {characterPose === 'sleep' ? (
                          <Moon className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Sun className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>
                      <div>
                        <h2 className="font-display text-sm font-semibold text-[#1f2e24] sm:text-base">
                          {characterPose === 'sleep'
                            ? 'Im warmen Holzbett'
                            : 'Gemütlich hingesetzt'}
                        </h2>
                        <p className="text-[11px] text-[#4a5d51]">
                          {characterPose === 'sleep'
                            ? 'Schlaf bis zum Morgen – deine Pflanzen wachsen sanft über Nacht.'
                            : `Du ruhst dich auf ${activePoseTargetLabel ?? 'einem gemütlichen Platz'} aus.`}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {characterPose === 'sleep' && (
                      <button
                        type="button"
                        onClick={sleepThroughNight}
                        className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#3b6b4c] px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-[#31593f] active:scale-[0.98]"
                      >
                        <Sun className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Nacht überspringen</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={standUpOrWakeUp}
                      className={`flex min-h-[42px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-3 py-2 text-xs font-medium transition-colors active:scale-[0.98] ${
                        characterPose === 'sleep'
                          ? 'border border-[#26332b]/15 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                          : 'bg-[#3b6b4c] text-white hover:bg-[#31593f]'
                      }`}
                    >
                      <span>
                        {characterPose === 'sleep' ? 'Aufwachen' : 'Aufstehen'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

            {/* Garden House Indoor Floor & Customizer Bar */}
            {playerInsideGardenHouse &&
              characterPose === 'stand' &&
              !houseCustomizerOpen &&
              !hasSelectedPlant &&
              !hasSelectedDecoration &&
              !hasActiveMemory &&
              !hasActiveCustomMoment &&
              !hasActiveSurprise && (
                <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-[#26332b]/12 bg-[#f6f4ee]/95 px-2.5 py-1 shadow-sm">
                  <Home className="h-3.5 w-3.5 text-[#3b6b4c]" aria-hidden="true" />
                  <button
                    type="button"
                    onClick={() =>
                      setGardenHouseFloor(
                        gardenHouseFloor === 'attic' ? 'ground' : 'attic',
                      )
                    }
                    className="min-h-[32px] whitespace-nowrap rounded-lg bg-[#e6ece4] px-2.5 py-1 text-xs font-medium text-[#1f2e24] transition-colors hover:bg-[#d7e3d6]"
                  >
                    {gardenHouseFloor === 'attic'
                      ? 'Zum Erdgeschoss'
                      : 'Zum Dachboden'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openHouseCustomizer()}
                    className="flex min-h-[32px] items-center gap-1 whitespace-nowrap rounded-lg bg-[#3b6b4c] px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-[#31593f]"
                  >
                    <Palette className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Gestalten</span>
                  </button>
                </div>
              )}
          </>
  );
}
