import { Archive, Move, RotateCcw, RotateCw, X } from 'lucide-react';
import { getDecorationDefinition } from '../../editor/decorationCatalog';
import { useGameStore } from '../../state/useGameStore';

/** Dekorationspanel: ausgewählte Dekoration bewegen, drehen, einlagern. */
export function HudDecorationPanel() {
  const activeTool = useGameStore((state) => state.activeTool);
  const selectedDecorationId = useGameStore(
    (state) => state.selectedDecorationId,
  );
  const movingDecorationId = useGameStore((state) => state.movingDecorationId);
  const selectDecoration = useGameStore((state) => state.selectDecoration);
  const setMovingDecorationId = useGameStore(
    (state) => state.setMovingDecorationId,
  );
  const rotateDecoration = useGameStore((state) => state.rotateDecoration);
  const storeDecorationToInventory = useGameStore(
    (state) => state.storeDecorationToInventory,
  );
  const decorations = useGameStore(
    (state) => state.gardenSave.decorations,
  );
  const selectedDecoration = selectedDecorationId
    ? decorations.find((d) => d.id === selectedDecorationId) ?? null
    : null;
  const selectedDecorationDef = selectedDecoration
    ? getDecorationDefinition(selectedDecoration.itemId) ?? null
    : null;
  return (
    <>
            {/* Selected Decoration Editor Card */}
            {activeTool === 'edit' && selectedDecoration && selectedDecorationDef && (
              <div className="pointer-events-auto relative z-30 flex w-[calc(100vw-1.75rem)] max-w-md landscape:max-h-[58vh] overflow-y-auto flex-col gap-2.5 rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/98 px-3.5 py-3 shadow-md backdrop-blur-sm">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-base font-semibold text-[#1f2e24]">
                      {selectedDecorationDef.name}
                    </h2>
                    <p className="text-xs text-[#475b4e]">
                      {movingDecorationId === selectedDecoration.id
                        ? 'Tippe auf eine freie Wiesenstelle zum Versetzen'
                        : 'Drehen, verschieben oder zurück in den Beutel legen'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => selectDecoration(null)}
                    aria-label="Auswahl schließen"
                    className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-xl border border-[#26332b]/15 bg-white text-[#36473c] shadow-sm transition-colors hover:bg-[#e6ece4] active:scale-95"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      rotateDecoration(selectedDecoration.id, -Math.PI / 4)
                    }
                    aria-label="Links drehen"
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-[#26332b]/12 bg-white px-2.5 py-2 text-xs font-medium text-[#26332b] transition-colors hover:bg-[#e6ece4]"
                  >
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>-45°</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      rotateDecoration(selectedDecoration.id, Math.PI / 4)
                    }
                    aria-label="Rechts drehen"
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl border border-[#26332b]/12 bg-white px-2.5 py-2 text-xs font-medium text-[#26332b] transition-colors hover:bg-[#e6ece4]"
                  >
                    <RotateCw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>+45°</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setMovingDecorationId(
                        movingDecorationId === selectedDecoration.id
                          ? null
                          : selectedDecoration.id,
                      )
                    }
                    className={`flex min-h-[44px] flex-1 items-center justify-center gap-1 whitespace-nowrap rounded-xl px-2.5 py-2 text-xs font-medium transition-colors ${
                      movingDecorationId === selectedDecoration.id
                        ? 'bg-[#3b6b4c] text-white'
                        : 'border border-[#26332b]/12 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                    }`}
                  >
                    <Move className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Versetzen</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => storeDecorationToInventory(selectedDecoration.id)}
                    aria-label="Einpacken"
                    title="Zurück in den Beutel"
                    className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-[#26332b]/12 bg-white px-2.5 py-2 text-xs font-medium text-[#6c483d] transition-colors hover:bg-[#f2e5e0]"
                  >
                    <Archive className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </>
  );
}
