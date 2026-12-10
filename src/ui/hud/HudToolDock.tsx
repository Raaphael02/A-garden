import { useMemo } from 'react';
import { Compass, Droplets, Hammer, Moon, Sparkles, Sprout, User } from 'lucide-react';
import { CAMERA_PRESETS, type CameraPresetId } from '../../camera/cameraPresets';
import { DECORATION_LIST, getDecorationInventoryKey } from '../../editor/decorationCatalog';
import { getSeedInventoryKey } from '../../growth/starterGarden';
import { WORKBENCH_RECIPES } from '../../inventory/workbenchCatalog';
import { PLANT_SPECIES_LIST } from '../../plants/plantCatalog';
import { useGameStore, type GardenToolMode } from '../../state/useGameStore';
import {
  useHasSelectedDecoration,
  useHasSelectedPlant,
} from './hudGuards';

const PRESET_ORDER: CameraPresetId[] = ['overview', 'bench', 'pond', 'meadow'];

const TOOL_ITEMS: Array<{
  id: GardenToolMode;
  label: string;
  Icon: typeof Compass;
}> = [
  { id: 'explore', label: 'Erkunden', Icon: Compass },
  { id: 'plant', label: 'Pflanzen', Icon: Sprout },
  { id: 'water', label: 'Gießen', Icon: Droplets },
  { id: 'edit', label: 'Gestalten', Icon: Hammer },
];

/** Werkzeug-Dock: kontextuelle Leiste (Kamera/Samen/Dekoration) und die vier Werkzeuge. */
export function HudToolDock() {
  const currentArea = useGameStore((state) => state.currentArea);
  const cameraMode = useGameStore((state) => state.cameraMode);
  const activeTool = useGameStore((state) => state.activeTool);
  const selectedSeedSpeciesId = useGameStore(
    (state) => state.selectedSeedSpeciesId,
  );
  const selectedBredSeedId = useGameStore((state) => state.selectedBredSeedId);
  const selectedDecorationItemId = useGameStore(
    (state) => state.selectedDecorationItemId,
  );
  const activeCameraPreset = useGameStore((state) => state.activeCameraPreset);
  const gardenSave = useGameStore((state) => state.gardenSave);
  const herbEffect = useGameStore((state) => state.herbEffect);
  const consumeHerbalItem = useGameStore((state) => state.consumeHerbalItem);
  const setCameraMode = useGameStore((state) => state.setCameraMode);
  const setActiveTool = useGameStore((state) => state.setActiveTool);
  const setSelectedSeedSpeciesId = useGameStore(
    (state) => state.setSelectedSeedSpeciesId,
  );
  const setSelectedBredSeedId = useGameStore(
    (state) => state.setSelectedBredSeedId,
  );
  const setSelectedDecorationItemId = useGameStore(
    (state) => state.setSelectedDecorationItemId,
  );
  const focusCameraPreset = useGameStore((state) => state.focusCameraPreset);
  const activeGardenActivity = useGameStore(
    (state) => state.activeGardenActivity,
  );
  const startGardenActivity = useGameStore((state) => state.startGardenActivity);
  const hasSelectedPlant = useHasSelectedPlant();
  const hasSelectedDecoration = useHasSelectedDecoration();
  const bredSeeds = gardenSave.bredSeeds ?? [];
  const inventory = gardenSave.inventory;
  const firstOwnedConsumable = useMemo(
    () =>
      WORKBENCH_RECIPES.find(
        (r) =>
          Boolean(r.consumable) && (inventory[r.outputInventoryKey] ?? 0) > 0,
      ) ?? null,
    [inventory],
  );
  return (
    <>
            {/* Contextual Strip */}
            {activeTool === 'explore' && !hasSelectedPlant && (
              <div
                role="group"
                aria-label="Kameraansichten"
                className="pointer-events-auto flex scrollbar-none w-full max-w-full items-center gap-1 overflow-x-auto landscape:w-auto landscape:max-w-[min(560px,64dvw)] rounded-xl border border-[#26332b]/10 bg-[#f6f4ee]/92 p-1 shadow-sm"
              >
                <button
                  type="button"
                  onClick={() => setCameraMode('character')}
                  className={`flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    cameraMode === 'character'
                      ? 'bg-[#3b6b4c] text-white'
                      : 'text-[#36473c] hover:bg-[#e6ece4]'
                  }`}
                >
                  <User className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Spielfigur</span>
                </button>
                <span aria-hidden="true" className="h-4 w-px bg-[#26332b]/12" />
                {(currentArea === 'first-meadow'
                  ? PRESET_ORDER
                  : (['overview', 'meadow'] as CameraPresetId[])
                ).map((presetId) => {
                  const isActive =
                    cameraMode === 'free' && activeCameraPreset === presetId;
                  return (
                    <button
                      key={presetId}
                      type="button"
                      onClick={() => focusCameraPreset(presetId)}
                      className={`min-h-[44px] shrink-0 whitespace-nowrap rounded-lg px-3 py-1 text-xs font-medium transition-colors ${
                        isActive
                          ? 'bg-[#3b6b4c] text-white'
                          : 'text-[#36473c] hover:bg-[#e6ece4]'
                      }`}
                    >
                      {CAMERA_PRESETS[presetId].label}
                    </button>
                  );
                })}
                <span aria-hidden="true" className="h-4 w-px bg-[#26332b]/12" />
                <button
                  type="button"
                  onClick={() => startGardenActivity('stargaze')}
                  className={`flex min-h-[44px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    activeGardenActivity === 'stargaze'
                      ? 'bg-[#3b6b4c] text-white'
                      : 'text-[#36473c] hover:bg-[#e6ece4]'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Sterne</span>
                </button>
                {firstOwnedConsumable && firstOwnedConsumable.consumable && !herbEffect && (
                  <>
                    <span aria-hidden="true" className="h-4 w-px bg-[#26332b]/12" />
                    <button
                      type="button"
                      onClick={() => consumeHerbalItem(firstOwnedConsumable.id)}
                      title={firstOwnedConsumable.consumable.effectLabel}
                      className="flex min-h-[44px] shrink-0 items-center gap-1 whitespace-nowrap rounded-lg bg-[#e9e3f0] px-2.5 py-1 text-xs font-medium text-[#4e3b63] transition-colors hover:bg-[#dfd6ea]"
                    >
                      <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>
                        {firstOwnedConsumable.consumable.actionLabel} (
                        {inventory[firstOwnedConsumable.outputInventoryKey] ?? 0})
                      </span>
                    </button>
                  </>
                )}
              </div>
            )}

            {activeTool === 'plant' && (
              <div
                role="group"
                aria-label="Samenauswahl"
                className="pointer-events-auto flex scrollbar-none w-full max-w-full items-center gap-1 overflow-x-auto landscape:w-auto landscape:max-w-[min(560px,64dvw)] rounded-xl border border-[#26332b]/10 bg-[#f6f4ee]/95 p-1 shadow-sm"
              >
                {bredSeeds.map((packet) => {
                  const isSelected = selectedBredSeedId === packet.id;
                  return (
                    <button
                      key={packet.id}
                      type="button"
                      onClick={() => setSelectedBredSeedId(packet.id)}
                      className={`flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                        isSelected
                          ? 'bg-[#3b6b4c] text-white'
                          : 'text-[#26332b] hover:bg-[#e6ece4]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: packet.traits.petalColor }}
                      />
                      <span>{packet.label}</span>
                      <span className="opacity-80">({packet.count})</span>
                    </button>
                  );
                })}

                {PLANT_SPECIES_LIST.map((species) => {
                  const count = inventory[getSeedInventoryKey(species.id)] ?? 0;
                  const discovered = gardenSave.discoveredSpeciesIds.includes(species.id);
                  if (count <= 0 && !species.isStarter && !discovered) return null;
                  const isSelected =
                    !selectedBredSeedId && selectedSeedSpeciesId === species.id;
                  return (
                    <button
                      key={species.id}
                      type="button"
                      disabled={count <= 0}
                      onClick={() => setSelectedSeedSpeciesId(species.id)}
                      className={`flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                        isSelected
                          ? 'bg-[#3b6b4c] text-white'
                          : count > 0
                            ? 'text-[#26332b] hover:bg-[#e6ece4]'
                            : 'text-[#8b988e] opacity-60'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                        style={{ backgroundColor: species.defaultTraits.petalColor }}
                      />
                      <span>{species.name}</span>
                      <span className="opacity-80">({count})</span>
                    </button>
                  );
                })}
              </div>
            )}

            {activeTool === 'water' && !hasSelectedPlant && (
              <div className="pointer-events-auto rounded-xl border border-[#26332b]/10 bg-[#f6f4ee]/92 px-3.5 py-1.5 text-xs font-medium text-[#3b5243] shadow-sm">
                Tippe auf eine Pflanze auf der Wiese, um sie zu gießen
              </div>
            )}

            {activeTool === 'edit' && !hasSelectedDecoration && (
              <div
                role="group"
                aria-label="Dekorationsauswahl"
                className="pointer-events-auto flex scrollbar-none w-full max-w-full items-center gap-1 overflow-x-auto landscape:w-auto landscape:max-w-[min(560px,64dvw)] rounded-xl border border-[#26332b]/10 bg-[#f6f4ee]/95 p-1 shadow-sm"
              >
                {DECORATION_LIST.map((deco) => {
                  const count = inventory[getDecorationInventoryKey(deco.id)] ?? 0;
                  if (deco.workbenchCraftedOnly && count <= 0) return null;
                  const isSelected = selectedDecorationItemId === deco.id;
                  return (
                    <button
                      key={deco.id}
                      type="button"
                      disabled={count <= 0}
                      onClick={() => setSelectedDecorationItemId(deco.id)}
                      className={`flex min-h-[44px] shrink-0 items-center gap-2 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium transition-colors tabular-nums ${
                        isSelected
                          ? 'bg-[#3b6b4c] text-white'
                          : count > 0
                            ? 'text-[#26332b] hover:bg-[#e6ece4]'
                            : 'text-[#8b988e] opacity-60'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2.5 w-2.5 shrink-0 rounded-sm border border-black/15"
                        style={{ backgroundColor: deco.swatchColor }}
                      />
                      <span>{deco.name}</span>
                      <span className="opacity-80">({count})</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Primary 4-Tool Thumb Bar */}
            <div className="pointer-events-auto w-full max-w-full rounded-2xl border border-[#26332b]/10 bg-[#f6f4ee]/95 p-1 shadow-sm landscape:w-auto sm:p-1.5">
              <div role="group" aria-label="Werkzeuge" className="grid grid-cols-4 items-stretch gap-1 landscape:flex landscape:items-center">
                {TOOL_ITEMS.map(({ id, label, Icon }) => {
                  const isActive = activeTool === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setActiveTool(id)}
                      className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 whitespace-nowrap rounded-xl px-1 py-1.5 text-[11px] font-medium transition-colors active:scale-[0.98] landscape:min-h-[44px] landscape:flex-row landscape:gap-1.5 landscape:px-3 landscape:py-2 landscape:text-xs sm:px-4 sm:text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b6b4c] ${
                        isActive
                          ? 'bg-[#3b6b4c] text-white'
                          : 'text-[#26332b] hover:bg-[#e6ece4]'
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </>
  );
}
