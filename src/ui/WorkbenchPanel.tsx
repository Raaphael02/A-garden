import { useState } from 'react';
import { Flower2, Hammer, Sparkles } from 'lucide-react';
import {
  RESOURCE_LIST,
  getCraftedItemInventoryKey,
  getCutFlowerInventoryKey,
  getResourceInventoryKey,
  type ResourceId,
} from '../inventory/inventoryCatalog';
import {
  WORKBENCH_CATEGORY_META,
  WORKBENCH_RECIPES,
  canAffordWorkbenchRecipe,
  type WorkbenchCategory,
} from '../inventory/workbenchCatalog';
import { PLANT_SPECIES_LIST, getPlantSpecies } from '../plants/plantCatalog';
import { useGameStore } from '../state/useGameStore';

export function WorkbenchPanel() {
  const [categoryFilter, setCategoryFilter] = useState<'all' | WorkbenchCategory>('all');
  const inventory = useGameStore((s) => s.gardenSave.inventory);
  const discoveredSpeciesIds = useGameStore((s) => s.gardenSave.discoveredSpeciesIds);
  const craftWorkbenchRecipe = useGameStore((s) => s.craftWorkbenchRecipe);
  const consumeHerbalItem = useGameStore((s) => s.consumeHerbalItem);
  const setSelectedDecorationItemId = useGameStore(
    (s) => s.setSelectedDecorationItemId,
  );
  const setActiveTool = useGameStore((s) => s.setActiveTool);
  const closeJournal = useGameStore((s) => s.closeJournal);

  const visibleCutSpecies = PLANT_SPECIES_LIST.filter(
    (sp) =>
      sp.isStarter ||
      discoveredSpeciesIds.includes(sp.id) ||
      (inventory[getCutFlowerInventoryKey(sp.id)] ?? 0) > 0,
  );

  const visibleRecipes =
    categoryFilter === 'all'
      ? WORKBENCH_RECIPES
      : WORKBENCH_RECIPES.filter((r) => r.category === categoryFilter);

  const handlePlaceCrafted = (decoId: string) => {
    setSelectedDecorationItemId(decoId);
    setActiveTool('edit');
    closeJournal();
  };

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-sm font-semibold text-[#26332b]">
          Florale Werkbank
        </h3>
        <p className="mt-0.5 text-xs text-[#4a5d51]">
          Sammle Schnittblumen von blühenden Pflanzen und binde Sträuße, arrangiere 3D-Vasen oder presse zarte Erinnerungsblüten.
        </p>
      </div>

      {/* Cut flowers & resources overview */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {visibleCutSpecies.map((sp) => {
          const count = inventory[getCutFlowerInventoryKey(sp.id)] ?? 0;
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
                {count}×
              </p>
            </div>
          );
        })}
      </div>

      {/* Category Filter */}
      <div
        role="group"
        aria-label="Werkbank-Kategorien"
        className="grid grid-cols-2 gap-1 rounded-xl border border-[#26332b]/10 bg-[#efece2] p-1 sm:grid-cols-5"
      >
        <button
          type="button"
          onClick={() => setCategoryFilter('all')}
          className={`min-h-[36px] whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
            categoryFilter === 'all'
              ? 'bg-[#3b6b4c] text-white'
              : 'text-[#36473c] hover:text-[#1f2e24]'
          }`}
        >
          Alle ({WORKBENCH_RECIPES.length})
        </button>
        {WORKBENCH_CATEGORY_META.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategoryFilter(cat.id)}
            className={`min-h-[36px] whitespace-nowrap rounded-lg px-2 py-1 text-xs font-medium transition-colors ${
              categoryFilter === cat.id
                ? 'bg-[#3b6b4c] text-white'
                : 'text-[#36473c] hover:text-[#1f2e24]'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {/* Recipes */}
      <div className="space-y-2.5">
        {visibleRecipes.map((recipe) => {
          const ownedCount = inventory[recipe.outputInventoryKey] ?? 0;
          const affordable = canAffordWorkbenchRecipe(recipe, inventory);

          const requirementItems: Array<{
            label: string;
            have: number;
            need: number;
          }> = [
            ...recipe.flowerCosts.map((fc) => {
              const sp = getPlantSpecies(fc.speciesId);
              return {
                label: sp?.name ?? fc.speciesId,
                have: inventory[getCutFlowerInventoryKey(fc.speciesId)] ?? 0,
                need: fc.amount,
              };
            }),
            ...(recipe.craftCosts ?? []).map((cc) => ({
              label: cc.label,
              have: inventory[getCraftedItemInventoryKey(cc.craftId)] ?? 0,
              need: cc.amount,
            })),
            ...(
              Object.entries(recipe.resourceCosts) as Array<[ResourceId, number]>
            ).map(([resId, amount]) => {
              const res = RESOURCE_LIST.find((r) => r.id === resId);
              return {
                label: res?.name ?? resId,
                have: inventory[getResourceInventoryKey(resId)] ?? 0,
                need: amount,
              };
            }),
          ];

          return (
            <div
              key={recipe.id}
              className="rounded-2xl border border-[#26332b]/12 bg-[#fbfaf6] p-3.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span
                    aria-hidden="true"
                    className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-[#26332b]/12"
                    style={{
                      background: `linear-gradient(135deg, ${recipe.accentColor}, ${recipe.secondaryColor})`,
                    }}
                  >
                    <Flower2 className="h-4 w-4 text-[#26332b]/75" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="font-display text-sm font-semibold text-[#1f2e24]">
                        {recipe.name}
                      </h4>
                      {ownedCount > 0 && (
                        <span className="rounded-md bg-[#e6ece4] px-2 py-0.5 text-[11px] font-medium text-[#2f5a3e] tabular-nums">
                          {ownedCount} im Beutel
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-xs leading-relaxed text-[#4a5d51]">
                      {recipe.description}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {requirementItems.map((req, idx) => {
                        const met = req.have >= req.need;
                        return (
                          <span
                            key={idx}
                            className={`rounded-lg border px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                              met
                                ? 'border-[#3b6b4c]/25 bg-[#edf3eb] text-[#2b5239]'
                                : 'border-[#26332b]/12 bg-white text-[#6a756e]'
                            }`}
                          >
                            {req.have}/{req.need} {req.label}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!affordable}
                    onClick={() => craftWorkbenchRecipe(recipe.id)}
                    className="flex min-h-[38px] items-center gap-1 whitespace-nowrap rounded-xl bg-[#3b6b4c] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#31593f] disabled:bg-[#cfd6cf] disabled:text-[#6e7b71]"
                  >
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Fertigen</span>
                  </button>

                  {recipe.placeableDecorationId && ownedCount > 0 && (
                    <button
                      type="button"
                      onClick={() =>
                        handlePlaceCrafted(recipe.placeableDecorationId!)
                      }
                      className="flex min-h-[38px] items-center gap-1 whitespace-nowrap rounded-xl border border-[#3b6b4c]/30 bg-white px-2.5 py-1.5 text-xs font-medium text-[#2f5a3e] transition-colors hover:bg-[#e6ece4]"
                    >
                      <Hammer className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Stellen</span>
                    </button>
                  )}

                  {recipe.consumable && ownedCount > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        consumeHerbalItem(recipe.id);
                        closeJournal();
                      }}
                      className="flex min-h-[38px] items-center gap-1 whitespace-nowrap rounded-xl border border-[#3b6b4c]/30 bg-white px-2.5 py-1.5 text-xs font-medium text-[#2f5a3e] transition-colors hover:bg-[#e6ece4]"
                    >
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{recipe.consumable.actionLabel}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
