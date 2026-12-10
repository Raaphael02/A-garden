import { useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  Compass,
  Download,
  Hammer,
  Heart,
  History,
  Lock,
  Music,
  Package,
  RotateCcw,
  Sparkles,
  Sprout,
  Trash2,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import {
  isAmbientMusicEnabled,
  isAmbientNatureEnabled,
  setAmbientMusicEnabled,
  setAmbientNatureEnabled,
} from '../audio/gentleSounds';
import {
  DECORATION_LIST,
  getDecorationInventoryKey,
} from '../editor/decorationCatalog';
import { getSeedInventoryKey } from '../growth/starterGarden';
import {
  RESOURCE_LIST,
  SEED_EXCHANGE_RECIPES,
  getCraftedItemInventoryKey,
  getCutFlowerInventoryKey,
  getResourceInventoryKey,
  type ResourceId,
} from '../inventory/inventoryCatalog';
import { WORKBENCH_RECIPES } from '../inventory/workbenchCatalog';
import {
  BASE_SPECIES_LIST,
  HYBRID_SPECIES_LIST,
  PLANT_SPECIES_LIST,
  getPlantSpecies,
} from '../plants/plantCatalog';
import { formatTraitSummary } from '../plants/plantGenetics';
import { GARDEN_MEMORIES } from '../progression/memoriesCatalog';
import { GARDEN_TASKS, isTaskReadyToClaim } from '../progression/tasksCatalog';
import { useGameStore, type JournalTab } from '../state/useGameStore';
import { GARDEN_AREAS_LIST } from '../world/areasCatalog';
import {
  downloadGardenBackup,
  parseGardenBackupText,
} from '../storage/backupStorage';
import { MomentsEditorPanel } from './MomentsEditorPanel';
import { PetCompanionsPanel } from './PetCompanionsPanel';
import { PhotoGalleryPanel } from './PhotoGalleryPanel';
import { SurprisesEditorPanel } from './SurprisesEditorPanel';
import { WorkbenchPanel } from './WorkbenchPanel';

const TABS: Array<{ id: JournalTab; label: string; Icon: typeof Package }> = [
  { id: 'pouch', label: 'Beutel', Icon: Package },
  { id: 'workbench', label: 'Werkbank', Icon: Hammer },
  { id: 'tasks', label: 'Ziele', Icon: Compass },
  { id: 'lexikon', label: 'Lexikon', Icon: BookOpen },
  { id: 'memories', label: 'Momente', Icon: Heart },
];

const MORPHOLOGY_LABELS = {
  daisy: 'Korbblütler',
  tulip: 'Kelchblüte',
  cluster: 'Doldenblüte',
  peony: 'Edelblüte',
  bell: 'Glockenblüte',
  starlily: 'Sternlilie',
  herbal: 'Kräuterpflanze',
} as const;

export function GardenJournalModal() {
  const [noteTitle, setNoteTitle] = useState('');
  const [noteText, setNoteText] = useState('');
  const [backupFeedback, setBackupFeedback] = useState<string | null>(null);
  const [ambientMusicOn, setAmbientMusicOn] = useState(() =>
    isAmbientMusicEnabled(),
  );
  const [ambientNatureOn, setAmbientNatureOn] = useState(() =>
    isAmbientNatureEnabled(),
  );
  const fileInputRef = useRef<HTMLInputElement>(null);

  const toggleAmbientMusic = () => {
    const next = !ambientMusicOn;
    setAmbientMusicEnabled(next);
    setAmbientMusicOn(next);
  };

  const toggleAmbientNature = () => {
    const next = !ambientNatureOn;
    setAmbientNatureEnabled(next);
    setAmbientNatureOn(next);
  };

  const journalOpen = useGameStore((state) => state.journalOpen);
  const journalTab = useGameStore((state) => state.journalTab);
  const memoriesSection = useGameStore(
    (state) => state.journalMemoriesSection,
  );
  const highQuality = useGameStore((state) => state.highQuality);
  const gardenSave = useGameStore((state) => state.gardenSave);
  const personalContent = useGameStore((state) => state.personalContent);

  const closeJournal = useGameStore((state) => state.closeJournal);
  const setJournalTab = useGameStore((state) => state.setJournalTab);
  const setMemoriesSection = useGameStore(
    (state) => state.setJournalMemoriesSection,
  );
  const setHighQuality = useGameStore((state) => state.setHighQuality);
  const setSelectedSeedSpeciesId = useGameStore(
    (state) => state.setSelectedSeedSpeciesId,
  );
  const setSelectedBredSeedId = useGameStore(
    (state) => state.setSelectedBredSeedId,
  );
  const setSelectedDecorationItemId = useGameStore(
    (state) => state.setSelectedDecorationItemId,
  );
  const setActiveTool = useGameStore((state) => state.setActiveTool);
  const craftSeedPacket = useGameStore((state) => state.craftSeedPacket);
  const craftDecoration = useGameStore((state) => state.craftDecoration);
  const consumeHerbalItem = useGameStore((state) => state.consumeHerbalItem);
  const claimTaskReward = useGameStore((state) => state.claimTaskReward);
  const openMemory = useGameStore((state) => state.openMemory);
  const addPersonalNote = useGameStore((state) => state.addPersonalNote);
  const deletePersonalNote = useGameStore((state) => state.deletePersonalNote);
  const importGardenBackup = useGameStore((state) => state.importGardenBackup);
  const openNewGardenModal = useGameStore((state) => state.openNewGardenModal);
  const restorePreResetGarden = useGameStore(
    (state) => state.restorePreResetGarden,
  );
  const preResetBackupInfo = useGameStore((state) => state.preResetBackupInfo);

  if (!journalOpen) return null;

  const inventory = gardenSave.inventory;
  const bredSeeds = gardenSave.bredSeeds ?? [];
  const personalNotes = personalContent.personalNotes;

  const handlePlantFromPouch = (speciesId: string) => {
    setSelectedSeedSpeciesId(speciesId);
    setActiveTool('plant');
    closeJournal();
  };

  const handlePlantBredFromPouch = (bredSeedId: string) => {
    setSelectedBredSeedId(bredSeedId);
    setActiveTool('plant');
    closeJournal();
  };

  const handlePlaceDecorationFromPouch = (itemId: string) => {
    setSelectedDecorationItemId(itemId);
    setActiveTool('edit');
    closeJournal();
  };

  const handleSaveNote = (event: React.FormEvent) => {
    event.preventDefault();
    if (addPersonalNote(noteTitle, noteText)) {
      setNoteTitle('');
      setNoteText('');
    }
  };

  const handleBackupImportChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    try {
      const text = await file.text();
      const imported = parseGardenBackupText(text);
      importGardenBackup(imported.gardenSave, imported.personalContent);
      setBackupFeedback('Garten-Backup erfolgreich geladen.');
    } catch (err) {
      setBackupFeedback(
        err instanceof Error ? err.message : 'Backup konnte nicht gelesen werden.',
      );
    }
  };

  return (
    <div
      className="fixed inset-0 z-30 modal-safe-padding flex items-end justify-center bg-[#1c2820]/40 sm:items-center"
      onClick={closeJournal}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Gartenbuch"
        className="flex max-h-[82dvh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl border border-[#26332b]/12 bg-[#f6f4ee] shadow-xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drag handle on mobile */}
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="h-1.5 w-10 rounded-full bg-[#26332b]/15" />
        </div>

        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-[#26332b]/10 px-5 py-3.5">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#1f2e24] sm:text-xl">
              Gartenbuch
            </h2>
            <p className="text-xs text-[#4a5d51] tabular-nums">
              <span>{gardenSave.plants.length} Pflanzen</span>
              <span aria-hidden="true" className="mx-1.5">
                ·
              </span>
              <span>{gardenSave.decorations.length} Dekorationen</span>
              <span aria-hidden="true" className="mx-1.5">
                ·
              </span>
              <span>
                {gardenSave.discoveredSpeciesIds.length} / {PLANT_SPECIES_LIST.length} Arten
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={closeJournal}
            aria-label="Gartenbuch schließen"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#475b4e] transition-colors hover:bg-[#e6ece4]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Tab Bar */}
        <div className="border-b border-[#26332b]/10 px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-1 rounded-xl bg-[#eae6dc] p-1">
            {TABS.map(({ id, label, Icon }) => {
              const active = journalTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setJournalTab(id)}
                  className={`flex min-h-[40px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-lg px-1.5 py-1.5 text-[11px] font-medium transition-colors sm:gap-1.5 sm:px-3 sm:text-sm ${
                    active
                      ? 'bg-[#3b6b4c] text-white shadow-sm'
                      : 'text-[#36473c] hover:text-[#1f2e24]'
                  }`}
                >
                  <Icon className="hidden h-3.5 w-3.5 shrink-0 sm:inline sm:h-4 sm:w-4" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-5 py-4 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
          {journalTab === 'pouch' && (
            <div className="space-y-6">
              {/* Gentle Resources */}
              <div>
                <h3 className="text-sm font-semibold text-[#26332b]">
                  Gesammelte Schätze
                </h3>
                <div className="mt-2.5 grid grid-cols-3 gap-2.5">
                  {RESOURCE_LIST.map((res) => {
                    const count = inventory[getResourceInventoryKey(res.id)] ?? 0;
                    return (
                      <div
                        key={res.id}
                        className="rounded-xl border border-[#26332b]/10 bg-[#fbfaf6] p-3"
                      >
                        <div className="flex items-center gap-2">
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: res.color }}
                          />
                          <span className="truncate text-xs font-medium text-[#36473c]">
                            {res.name}
                          </span>
                        </div>
                        <p className="mt-1 font-display text-xl font-semibold text-[#1f2e24] tabular-nums">
                          {count}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Custom Crossbred Seeds */}
              {bredSeeds.length > 0 && (
                <div>
                  <h3 className="text-sm font-semibold text-[#26332b]">
                    Eigene Kreuzungssamen
                  </h3>
                  <div className="mt-2.5 divide-y divide-[#26332b]/8 rounded-2xl border border-[#26332b]/10 bg-[#fbfaf6]">
                    {bredSeeds.map((packet) => (
                      <div
                        key={packet.id}
                        className="flex items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            aria-hidden="true"
                            className="h-4 w-4 shrink-0 rounded-full border border-black/15"
                            style={{ backgroundColor: packet.traits.petalColor }}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-[#1f2e24]">
                              {packet.label}
                            </p>
                            <p className="text-xs text-[#4a5d51] tabular-nums">
                              {packet.count} Samen · {formatTraitSummary(packet.traits)}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={packet.count <= 0}
                          onClick={() => handlePlantBredFromPouch(packet.id)}
                          className="flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#3b6b4c] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#31593f]"
                        >
                          <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Pflanzen</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Owned Seeds */}
              <div>
                <h3 className="text-sm font-semibold text-[#26332b]">Samenbeutel</h3>
                <div className="mt-2.5 divide-y divide-[#26332b]/8 rounded-2xl border border-[#26332b]/10 bg-[#fbfaf6]">
                  {PLANT_SPECIES_LIST.map((species) => {
                    const count = inventory[getSeedInventoryKey(species.id)] ?? 0;
                    const discovered = gardenSave.discoveredSpeciesIds.includes(species.id);
                    if (!discovered && count === 0) return null;

                    return (
                      <div
                        key={species.id}
                        className="flex items-center justify-between gap-3 px-4 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            aria-hidden="true"
                            className="h-4 w-4 shrink-0 rounded-full border border-black/15"
                            style={{ backgroundColor: species.defaultTraits.petalColor }}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-[#1f2e24]">
                              {species.name}
                            </p>
                            <p className="text-xs text-[#4a5d51] tabular-nums">
                              {count} Samen vorrätig
                              {species.isHybrid ? ' · Kreuzungsart' : ''}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={count <= 0}
                          onClick={() => handlePlantFromPouch(species.id)}
                          className="flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#3b6b4c] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#31593f] disabled:bg-[#cfd6cf] disabled:text-[#6e7b71]"
                        >
                          <Sprout className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Pflanzen</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Cut Flowers & Floral Keepsakes */}
              <div>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-[#26332b]">
                    Schnittblumen, Sträuße & Gepresstes
                  </h3>
                  <button
                    type="button"
                    onClick={() => setJournalTab('workbench')}
                    className="text-xs font-medium text-[#3b6b4c] underline-offset-2 hover:underline"
                  >
                    Zur Werkbank
                  </button>
                </div>
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {PLANT_SPECIES_LIST.map((sp) => {
                    const count = inventory[getCutFlowerInventoryKey(sp.id)] ?? 0;
                    if (count <= 0 && !sp.isStarter) return null;
                    return (
                      <div
                        key={sp.id}
                        className="rounded-xl border border-[#26332b]/10 bg-[#fbfaf6] px-3 py-2"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            aria-hidden="true"
                            className="h-2.5 w-2.5 shrink-0 rounded-full border border-black/15"
                            style={{ backgroundColor: sp.defaultTraits.petalColor }}
                          />
                          <span className="truncate text-[11px] font-medium text-[#36473c]">
                            {sp.name}
                          </span>
                        </div>
                        <p className="mt-0.5 font-display text-base font-semibold text-[#1f2e24] tabular-nums">
                          {count}
                        </p>
                      </div>
                    );
                  })}
                </div>
                {WORKBENCH_RECIPES.some(
                  (r) => !r.placeableDecorationId && (inventory[getCraftedItemInventoryKey(r.id)] ?? 0) > 0,
                ) && (
                  <div className="mt-2.5 grid gap-2 sm:grid-cols-2">
                    {WORKBENCH_RECIPES.filter((r) => !r.placeableDecorationId).map(
                      (r) => {
                        const count = inventory[getCraftedItemInventoryKey(r.id)] ?? 0;
                        if (count <= 0) return null;
                        return (
                          <div
                            key={r.id}
                            className="flex items-center justify-between gap-2 rounded-xl border border-[#26332b]/10 bg-[#fbfaf6] px-3 py-2"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="block truncate text-xs font-medium text-[#1f2e24]">
                                {r.name}
                              </span>
                              <span className="font-display text-xs font-semibold text-[#3b6b4c] tabular-nums">
                                {count}× im Beutel
                              </span>
                            </div>
                            {r.consumable && (
                              <button
                                type="button"
                                onClick={() => {
                                  consumeHerbalItem(r.id);
                                  closeJournal();
                                }}
                                className="min-h-[34px] shrink-0 whitespace-nowrap rounded-lg bg-[#3b6b4c] px-2.5 py-1 text-xs font-medium text-white transition-colors hover:bg-[#31593f]"
                              >
                                {r.consumable.actionLabel}
                              </button>
                            )}
                          </div>
                        );
                      },
                    )}
                  </div>
                )}
              </div>

              {/* Decorations Inventory & Crafting */}
              <div>
                <h3 className="text-sm font-semibold text-[#26332b]">
                  Dekorationen & Gestaltung
                </h3>
                <div className="mt-2.5 divide-y divide-[#26332b]/8 rounded-2xl border border-[#26332b]/10 bg-[#fbfaf6]">
                  {DECORATION_LIST.map((deco) => {
                    const count = inventory[getDecorationInventoryKey(deco.id)] ?? 0;
                    if (deco.workbenchCraftedOnly && count <= 0) return null;
                    const canAfford = (
                      Object.entries(deco.craftCosts) as Array<[ResourceId, number]>
                    ).every(
                      ([resId, cost]) =>
                        (inventory[getResourceInventoryKey(resId)] ?? 0) >= cost,
                    );
                    const costLabel = (
                      Object.entries(deco.craftCosts) as Array<[ResourceId, number]>
                    )
                      .map(([resId, cost]) => {
                        const res = RESOURCE_LIST.find((r) => r.id === resId);
                        return `${cost}× ${res?.name ?? resId}`;
                      })
                      .join(' · ');

                    return (
                      <div
                        key={deco.id}
                        className="flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            aria-hidden="true"
                            className="h-4 w-4 shrink-0 rounded-md border border-black/15"
                            style={{ backgroundColor: deco.swatchColor }}
                          />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-[#1f2e24]">
                              {deco.name}
                            </p>
                            <p className="text-xs text-[#4a5d51] tabular-nums">
                              <span>{count} im Beutel</span>
                              <span aria-hidden="true" className="mx-1.5">
                                ·
                              </span>
                              <span>Fertigen: {costLabel}</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5">
                          {!deco.workbenchCraftedOnly && (
                            <button
                              type="button"
                              disabled={!canAfford}
                              onClick={() => craftDecoration(deco.id)}
                              className="min-h-[38px] shrink-0 whitespace-nowrap rounded-xl border border-[#3b6b4c]/30 bg-white px-2.5 py-1.5 text-xs font-medium text-[#2f5a3e] transition-colors hover:bg-[#e6ece4] disabled:border-[#26332b]/10 disabled:bg-[#efefea] disabled:text-[#8b988e]"
                            >
                              +1 Fertigen
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={count <= 0}
                            onClick={() => handlePlaceDecorationFromPouch(deco.id)}
                            className="flex min-h-[38px] shrink-0 items-center gap-1 whitespace-nowrap rounded-xl bg-[#3b6b4c] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#31593f] disabled:bg-[#cfd6cf] disabled:text-[#6e7b71]"
                          >
                            <Hammer className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Stellen</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Seed Replenishment / Crafting */}
              <div>
                <h3 className="text-sm font-semibold text-[#26332b]">
                  Neue Samen gewinnen
                </h3>
                <p className="mt-0.5 text-xs text-[#4a5d51]">
                  Tausche Morgentau und Blütenstaub gegen frische Samenpäckchen.
                </p>
                <div className="mt-2.5 space-y-2">
                  {SEED_EXCHANGE_RECIPES.map((recipe) => {
                    const species = getPlantSpecies(recipe.speciesId);
                    if (!species) return null;

                    const canAfford = (
                      Object.entries(recipe.costs) as Array<[ResourceId, number]>
                    ).every(
                      ([resId, cost]) =>
                        (inventory[getResourceInventoryKey(resId)] ?? 0) >= cost,
                    );

                    const costLabel = (
                      Object.entries(recipe.costs) as Array<[ResourceId, number]>
                    )
                      .map(([resId, cost]) => {
                        const res = RESOURCE_LIST.find((r) => r.id === resId);
                        return `${cost}× ${res?.name ?? resId}`;
                      })
                      .join(' · ');

                    return (
                      <div
                        key={recipe.speciesId}
                        className="flex items-center justify-between gap-3 rounded-xl border border-[#26332b]/10 bg-[#fbfaf6] px-4 py-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-[#1f2e24] tabular-nums">
                            {recipe.seedAmount}× {species.name}
                          </p>
                          <p className="text-xs text-[#4a5d51] tabular-nums">{costLabel}</p>
                        </div>
                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() => craftSeedPacket(recipe.speciesId)}
                          className="min-h-[40px] shrink-0 whitespace-nowrap rounded-xl border border-[#3b6b4c]/30 bg-white px-3 py-1.5 text-xs font-medium text-[#2f5a3e] transition-colors hover:bg-[#e6ece4] disabled:border-[#26332b]/10 disabled:bg-[#efefea] disabled:text-[#8b988e]"
                        >
                          Eintauschen
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {journalTab === 'workbench' && <WorkbenchPanel />}

          {journalTab === 'tasks' && (
            <div className="space-y-3">
              {GARDEN_TASKS.map((task) => {
                const claimed = gardenSave.claimedTaskIds.includes(task.id);
                const ready = isTaskReadyToClaim(task, gardenSave);
                const current = Math.min(task.target, task.getProgress(gardenSave));
                const pct = Math.round((current / task.target) * 100);

                return (
                  <div
                    key={task.id}
                    className="rounded-2xl border border-[#26332b]/10 bg-[#fbfaf6] p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-semibold text-[#1f2e24]">
                          {task.title}
                        </h3>
                        <p className="mt-0.5 text-xs text-[#4a5d51]">{task.description}</p>
                        <p className="mt-2 text-xs font-medium text-[#3b5243]">
                          Geschenk: {task.rewardSummary}
                        </p>
                      </div>

                      {claimed ? (
                        <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-[#3b6b4c]">
                          <Check className="h-4 w-4" aria-hidden="true" />
                          <span>Erhalten</span>
                        </span>
                      ) : ready ? (
                        <button
                          type="button"
                          onClick={() => claimTaskReward(task.id)}
                          className="flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#3b6b4c] px-3.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#31593f]"
                        >
                          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Annehmen</span>
                        </button>
                      ) : (
                        <span className="shrink-0 text-xs font-medium text-[#4a5d51] tabular-nums">
                          {current} / {task.target}
                        </span>
                      )}
                    </div>

                    {!claimed && (
                      <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-[#e4e9e0]">
                        <div
                          className="h-full rounded-full bg-[#4e8a64] transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {journalTab === 'lexikon' && (
            <div className="space-y-6">
              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-[#26332b]">
                  Wiesenblumen
                </h3>
                {BASE_SPECIES_LIST.map((species) => {
                  const discovered = gardenSave.discoveredSpeciesIds.includes(species.id);
                  const plantedNow = gardenSave.plants.filter(
                    (p) => p.speciesId === species.id,
                  ).length;

                  return (
                    <div
                      key={species.id}
                      className="rounded-2xl border border-[#26332b]/10 bg-[#fbfaf6] p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <span
                            aria-hidden="true"
                            className="mt-1 h-4 w-4 shrink-0 rounded-full border border-black/15"
                            style={{
                              backgroundColor: discovered
                                ? species.defaultTraits.petalColor
                                : '#d6d4cc',
                            }}
                          />
                          <div>
                            <h4 className="font-display text-base font-semibold text-[#1f2e24]">
                              {discovered ? species.name : 'Unentdeckte Blume'}
                            </h4>
                            <p className="text-xs text-[#4a5d51] tabular-nums">
                              {discovered ? (
                                <>
                                  <span>{species.latinName}</span>
                                  <span aria-hidden="true" className="mx-1.5">
                                    ·
                                  </span>
                                  <span>{MORPHOLOGY_LABELS[species.morphology]}</span>
                                  <span aria-hidden="true" className="mx-1.5">
                                    ·
                                  </span>
                                  <span>{species.bloomDurationSec}s Reifezeit</span>
                                </>
                              ) : (
                                <span>
                                  Sammle Samen oder erfülle Entdeckungen, um diese Art zu finden
                                </span>
                              )}
                            </p>
                          </div>
                        </div>

                        {discovered && (
                          <span className="shrink-0 text-xs font-medium text-[#3b5243] tabular-nums">
                            {plantedNow} im Garten
                          </span>
                        )}
                      </div>

                      {discovered && (
                        <p className="mt-2.5 text-xs leading-relaxed text-[#36473c]">
                          {species.description}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#26332b]">
                    Besondere Kreuzungen
                  </h3>
                  <p className="mt-0.5 text-xs text-[#4a5d51]">
                    Kreuze zwei blühende Arten direkt auf der Wiese oder ernte dicht nebeneinander.
                  </p>
                </div>
                {HYBRID_SPECIES_LIST.map((species) => {
                  const discovered = gardenSave.discoveredSpeciesIds.includes(species.id);
                  const plantedNow = gardenSave.plants.filter(
                    (p) => p.speciesId === species.id,
                  ).length;
                  const parentNames = species.parentSpeciesIds
                    ?.map((pid) => getPlantSpecies(pid)?.name ?? pid)
                    .join(' × ');

                  return (
                    <div
                      key={species.id}
                      className="rounded-2xl border border-[#26332b]/10 bg-[#fbfaf6] p-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <span
                            aria-hidden="true"
                            className="mt-1 h-4 w-4 shrink-0 rounded-full border border-black/15"
                            style={{
                              backgroundColor: discovered
                                ? species.defaultTraits.petalColor
                                : '#d6d4cc',
                            }}
                          />
                          <div>
                            <h4 className="font-display text-base font-semibold text-[#1f2e24]">
                              {discovered ? species.name : 'Geheime Zuchtblume'}
                            </h4>
                            <p className="text-xs text-[#4a5d51] tabular-nums">
                              {discovered ? (
                                <>
                                  <span>{species.latinName}</span>
                                  {parentNames && (
                                    <>
                                      <span aria-hidden="true" className="mx-1.5">
                                        ·
                                      </span>
                                      <span>{parentNames}</span>
                                    </>
                                  )}
                                </>
                              ) : (
                                <span>
                                  Tipp: Kreuze zwei verschiedene blühende Blumen auf der Wiese
                                </span>
                              )}
                            </p>
                          </div>
                        </div>

                        {discovered && (
                          <span className="shrink-0 text-xs font-medium text-[#3b5243] tabular-nums">
                            {plantedNow} im Garten
                          </span>
                        )}
                      </div>

                      {discovered && (
                        <p className="mt-2.5 text-xs leading-relaxed text-[#36473c]">
                          {species.description}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {journalTab === 'memories' && (
            <div className="space-y-5">
              {/* Sub-navigation inside Momente tab */}
              <div
                role="group"
                aria-label="Momente-Bereiche"
                className="grid grid-cols-2 gap-1 rounded-xl border border-[#26332b]/10 bg-[#efece2] p-1 sm:grid-cols-5"
              >
                <button
                  type="button"
                  onClick={() => setMemoriesSection('moments')}
                  className={`min-h-[36px] whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                    memoriesSection === 'moments'
                      ? 'bg-[#3b6b4c] text-white'
                      : 'text-[#36473c] hover:text-[#1f2e24]'
                  }`}
                >
                  Momente ({GARDEN_MEMORIES.length + personalContent.customMoments.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMemoriesSection('companions')}
                  className={`min-h-[36px] whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                    memoriesSection === 'companions'
                      ? 'bg-[#3b6b4c] text-white'
                      : 'text-[#36473c] hover:text-[#1f2e24]'
                  }`}
                >
                  Tiere ({personalContent.petCompanions?.length ?? 0})
                </button>
                <button
                  type="button"
                  onClick={() => setMemoriesSection('gallery')}
                  className={`min-h-[36px] whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                    memoriesSection === 'gallery'
                      ? 'bg-[#3b6b4c] text-white'
                      : 'text-[#36473c] hover:text-[#1f2e24]'
                  }`}
                >
                  Galerie ({personalContent.keepsakePhotos.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMemoriesSection('surprises')}
                  className={`min-h-[36px] whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                    memoriesSection === 'surprises'
                      ? 'bg-[#3b6b4c] text-white'
                      : 'text-[#36473c] hover:text-[#1f2e24]'
                  }`}
                >
                  Überraschungen ({personalContent.surprises.length})
                </button>
                <button
                  type="button"
                  onClick={() => setMemoriesSection('vault')}
                  className={`min-h-[36px] whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
                    memoriesSection === 'vault'
                      ? 'bg-[#3b6b4c] text-white'
                      : 'text-[#36473c] hover:text-[#1f2e24]'
                  }`}
                >
                  Notizen & Reset
                </button>
              </div>

              {memoriesSection === 'moments' && (
                <>
                  {/* Built-in Personal Garden Letters & Story Chapters */}
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-[#26332b]">
                          Vanessas Gartenreise – 10 Kapitel der Erinnerung
                        </h3>
                        <p className="mt-0.5 text-xs text-[#4a5d51]">
                          Versteckte Briefe und Meilensteine an den leuchtenden Sternenherzen in allen Gartenregionen.
                        </p>
                      </div>
                      <span className="rounded-full border border-[#c99b4d]/35 bg-[#fbf4e3] px-3 py-1 text-xs font-semibold text-[#7f5920]">
                        {GARDEN_MEMORIES.filter((m) => m.isUnlocked(gardenSave)).length} / {GARDEN_MEMORIES.length} entdeckt
                      </span>
                    </div>

                    {GARDEN_MEMORIES.map((memory) => {
                      const unlocked = memory.isUnlocked(gardenSave);
                      const areaDef = GARDEN_AREAS_LIST.find(
                        (a) => a.id === (memory.areaId ?? 'first-meadow'),
                      );
                      return (
                        <div
                          key={memory.id}
                          className={`rounded-2xl border p-4 transition-all ${
                            unlocked
                              ? 'border-[#26332b]/12 bg-[#fbfaf6]'
                              : 'border-[#26332b]/8 bg-[#f5f4ef] opacity-80'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="mb-1 flex flex-wrap items-center gap-1.5">
                                <span className="rounded-md bg-[#c99b4d]/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#7c561c]">
                                  {memory.chapterLabel ??
                                    `Kapitel ${memory.chapterNumber}`}
                                </span>
                                <span className="rounded-md bg-[#26332b]/8 px-2 py-0.5 text-[10px] font-medium text-[#4a5d51]">
                                  {areaDef?.shortName ?? memory.locationLabel}
                                </span>
                              </div>
                              <h4 className="font-display text-base font-semibold text-[#1f2e24]">
                                {unlocked
                                  ? memory.title
                                  : 'Noch verborgenes Kapitel'}
                              </h4>
                              <p className="mt-1 text-xs leading-relaxed text-[#4a5d51]">
                                {unlocked
                                  ? memory.message
                                  : memory.unlockHint ??
                                    'Erkunde weitere Ecken deines Gartens, um diese Erinnerung zu wecken.'}
                              </p>
                            </div>

                            {unlocked ? (
                              <button
                                type="button"
                                onClick={() => openMemory(memory.id)}
                                className="flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#c99b4d]/40 bg-[#fbf4e3] px-3.5 py-1.5 text-xs font-medium text-[#7f5920] transition-colors hover:bg-[#f4e8ca]"
                              >
                                <Heart
                                  className="h-3.5 w-3.5 fill-[#c99b4d]/30"
                                  aria-hidden="true"
                                />
                                <span>Besuchen</span>
                              </button>
                            ) : (
                              <span
                                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#eceae2] text-[#7b857e]"
                                title="Noch gesperrt"
                              >
                                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Personal Momente Editor (Creator Management) */}
                  <div className="border-t border-[#26332b]/10 pt-4">
                    <MomentsEditorPanel />
                  </div>
                </>
              )}

              {memoriesSection === 'companions' && <PetCompanionsPanel />}

              {memoriesSection === 'gallery' && <PhotoGalleryPanel />}

              {memoriesSection === 'surprises' && <SurprisesEditorPanel />}

              {memoriesSection === 'vault' && (
                <>
                  {/* Custom Personal Notes */}
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-semibold text-[#26332b]">
                    Eigene Gartennotizen
                  </h3>
                  <p className="mt-0.5 text-xs text-[#4a5d51]">
                    Halte kleine Gedanken, Daten oder liebevolle Momente direkt in deinem Garten fest.
                  </p>
                </div>

                <form
                  onSubmit={handleSaveNote}
                  className="space-y-2 rounded-2xl border border-[#26332b]/10 bg-[#fbfaf6] p-3.5"
                >
                  <input
                    type="text"
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="Überschrift (optional)"
                    maxLength={60}
                    className="w-full rounded-xl border border-[#26332b]/12 bg-white px-3 py-2 text-xs text-[#1f2e24] placeholder:text-[#869289] focus:border-[#3b6b4c] focus:outline-none sm:text-sm"
                  />
                  <textarea
                    value={noteText}
                    onChange={(e) => setNoteText(e.target.value)}
                    placeholder="Schreibe eine kleine Erinnerung für später..."
                    rows={2}
                    maxLength={320}
                    className="w-full resize-none rounded-xl border border-[#26332b]/12 bg-white px-3 py-2 text-xs text-[#1f2e24] placeholder:text-[#869289] focus:border-[#3b6b4c] focus:outline-none sm:text-sm"
                  />
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={!noteText.trim()}
                      className="min-h-[40px] rounded-xl bg-[#3b6b4c] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#31593f] disabled:bg-[#cfd6cf] disabled:text-[#6e7b71]"
                    >
                      Notiz aufheben
                    </button>
                  </div>
                </form>

                {personalNotes.length > 0 && (
                  <div className="space-y-2">
                    {personalNotes.map((note) => (
                      <div
                        key={note.id}
                        className="rounded-2xl border border-[#26332b]/10 bg-[#fbfaf6] px-4 py-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h4 className="font-display text-sm font-semibold text-[#1f2e24]">
                              {note.title}
                            </h4>
                            <p className="text-[11px] text-[#6d7c71] tabular-nums">
                              {new Date(note.createdAt).toLocaleDateString('de-DE', {
                                day: '2-digit',
                                month: 'long',
                                year: 'numeric',
                              })}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => deletePersonalNote(note.id)}
                            aria-label="Notiz löschen"
                            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#7c6158] hover:bg-[#f2e5e0]"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                        <p className="mt-1.5 whitespace-pre-wrap text-xs leading-relaxed text-[#36473c]">
                          {note.text}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Local Save Backup & Quality Settings */}
              <div className="space-y-3 border-t border-[#26332b]/10 pt-4">
                <div>
                  <h3 className="text-sm font-semibold text-[#26332b]">
                    Sicherung & Grafik
                  </h3>
                  <p className="mt-0.5 text-xs text-[#4a5d51]">
                    Dein Garten wird automatisch lokal im Browser gespeichert. Hier kannst du jederzeit eine Sicherheitskopie herunterladen oder wiederherstellen.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      downloadGardenBackup(gardenSave, personalContent);
                      setBackupFeedback('Sicherungsdatei (.json) heruntergeladen.');
                    }}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#3b6b4c]/30 bg-white px-3 py-2 text-xs font-medium text-[#2f5a3e] hover:bg-[#e6ece4]"
                  >
                    <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Backup speichern</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#26332b]/15 bg-white px-3 py-2 text-xs font-medium text-[#26332b] hover:bg-[#e6ece4]"
                  >
                    <Upload className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Backup laden</span>
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".json,application/json"
                    onChange={handleBackupImportChange}
                    className="hidden"
                  />
                </div>

                {backupFeedback && (
                  <p className="text-xs font-medium text-[#3b6b4c]">
                    {backupFeedback}
                  </p>
                )}

                {/* Klanglandschaft & Musik Toggles */}
                <div className="space-y-2 rounded-xl border border-[#26332b]/10 bg-[#fbfaf6] p-3.5">
                  <div>
                    <p className="text-xs font-semibold text-[#1f2e24]">
                      Klanglandschaft & Musik
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#4a5d51]">
                      Prozedurale Melodien und Naturgeräusche (Wind, Regen, Vögel, Wasser), gedämpft im Gartenhaus.
                    </p>
                  </div>

                  <div className="grid gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={toggleAmbientMusic}
                      className={`flex min-h-[38px] items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                        ambientMusicOn
                          ? 'border border-[#3b6b4c]/30 bg-[#e4ede7] text-[#244b34]'
                          : 'border border-[#26332b]/15 bg-white text-[#526359]'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <Music className="h-4 w-4" aria-hidden="true" />
                        <span>Gebiets-Musik</span>
                      </span>
                      <span className="text-[11px] font-semibold">
                        {ambientMusicOn ? 'Aktiv' : 'Stumm'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={toggleAmbientNature}
                      className={`flex min-h-[38px] items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors ${
                        ambientNatureOn
                          ? 'border border-[#3b6b4c]/30 bg-[#e4ede7] text-[#244b34]'
                          : 'border border-[#26332b]/15 bg-white text-[#526359]'
                      }`}
                    >
                      <span className="flex items-center gap-2">
                        <Volume2 className="h-4 w-4" aria-hidden="true" />
                        <span>Naturklänge</span>
                      </span>
                      <span className="text-[11px] font-semibold">
                        {ambientNatureOn ? 'Aktiv' : 'Stumm'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#26332b]/10 bg-[#fbfaf6] px-4 py-3">
                  <div>
                    <p className="text-xs font-semibold text-[#1f2e24]">
                      Hohe Darstellungsqualität
                    </p>
                    <p className="text-[11px] text-[#4a5d51]">
                      Weiche Schatten und volle Auflösung (bei Bedarf sparsamer stellen)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setHighQuality(!highQuality)}
                    className={`min-h-[38px] shrink-0 rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                      highQuality
                        ? 'bg-[#3b6b4c] text-white'
                        : 'border border-[#26332b]/15 bg-white text-[#36473c]'
                    }`}
                  >
                    {highQuality ? 'Aktiv' : 'Sparsam'}
                  </button>
                </div>

                {/* Controlled New Garden Reset & Pre-Reset Restore */}
                <div className="space-y-2.5 rounded-2xl border border-[#26332b]/10 bg-[#fbfaf6] p-3.5">
                  <div>
                    <p className="text-xs font-semibold text-[#1f2e24]">
                      Garten für den ersten Besuch vorbereiten
                    </p>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-[#4a5d51]">
                      Setzt Testpflanzen, Inventar und Spielfortschritt auf den frischen Startzustand zurück. Alle persönlichen Notizen, Momente und Überraschungen bleiben sicher erhalten.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        closeJournal();
                        openNewGardenModal();
                      }}
                      className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#8e5347]/30 bg-white px-3 py-2 text-xs font-medium text-[#744036] transition-colors hover:bg-[#fbf2ef]"
                    >
                      <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>Neuen Garten beginnen</span>
                    </button>

                    {preResetBackupInfo && (
                      <button
                        type="button"
                        onClick={() => {
                          void restorePreResetGarden();
                        }}
                        className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl border border-[#3b6b4c]/30 bg-white px-3 py-2 text-xs font-medium text-[#2f5a3e] transition-colors hover:bg-[#e6ece4]"
                      >
                        <History className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Vorherigen Stand laden</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
                </>
              )}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
