import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Download,
  Heart,
  History,
  RotateCcw,
  ShieldCheck,
  Sprout,
  X,
} from 'lucide-react';
import { useGameStore } from '../state/useGameStore';
import { downloadGardenBackup } from '../storage/backupStorage';

export function NewGardenDialog() {
  const [confirmed, setConfirmed] = useState(false);
  const [exportedBeforeReset, setExportedBeforeReset] = useState(false);
  const [busy, setBusy] = useState(false);

  const open = useGameStore((state) => state.newGardenModalOpen);
  const gardenSave = useGameStore((state) => state.gardenSave);
  const personalContent = useGameStore((state) => state.personalContent);
  const preResetBackupInfo = useGameStore((state) => state.preResetBackupInfo);

  const closeNewGardenModal = useGameStore(
    (state) => state.closeNewGardenModal,
  );
  const startNewGardenForVanessa = useGameStore(
    (state) => state.startNewGardenForVanessa,
  );
  const restorePreResetGarden = useGameStore(
    (state) => state.restorePreResetGarden,
  );

  if (!open) return null;

  const personalTotal =
    personalContent.personalNotes.length +
    personalContent.customMoments.length +
    personalContent.surprises.length +
    personalContent.keepsakePhotos.length;

  const handleClose = () => {
    if (busy) return;
    setConfirmed(false);
    setExportedBeforeReset(false);
    closeNewGardenModal();
  };

  const handleConfirmReset = async () => {
    if (!confirmed || busy) return;
    setBusy(true);
    try {
      await startNewGardenForVanessa();
      setConfirmed(false);
      setExportedBeforeReset(false);
    } finally {
      setBusy(false);
    }
  };

  const handleRestorePrevious = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await restorePreResetGarden();
      setConfirmed(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 modal-safe-padding flex items-end justify-center bg-[#1c2820]/50 sm:items-center"
      onClick={handleClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Neuen Garten beginnen"
        className="flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl border border-[#26332b]/15 bg-[#f6f4ee] shadow-2xl sm:rounded-3xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#26332b]/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#e7efe5] text-[#2f5a3e]">
              <Sprout className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-lg font-semibold text-[#1f2e24]">
                Neuen Garten beginnen
              </h2>
              <p className="text-xs text-[#4a5d51]">
                Kontrollierter Neustart für Vanessas ersten Besuch
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Dialog schließen"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-[#475b4e] hover:bg-[#e6ece4]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable details */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Step 1: Optional Export before Reset */}
          <div className="rounded-2xl border border-[#26332b]/10 bg-[#fbfaf6] p-3.5">
            <p className="text-xs font-semibold text-[#1f2e24]">
              1. Optional: Aktuellen Stand vorher sichern
            </p>
            <p className="mt-0.5 text-xs text-[#4a5d51]">
              Vor dem Zurücksetzen wird automatisch eine interne Sicherung angelegt. Zusätzlich kannst du hier eine vollständige JSON-Kopie herunterladen.
            </p>
            <button
              type="button"
              onClick={() => {
                downloadGardenBackup(gardenSave, personalContent);
                setExportedBeforeReset(true);
              }}
              className="mt-2.5 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[#3b6b4c]/30 bg-white px-3 py-2 text-xs font-medium text-[#2f5a3e] transition-colors hover:bg-[#e6ece4]"
            >
              {exportedBeforeReset ? (
                <>
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Backup heruntergeladen</span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Aktuellen Spielstand exportieren (.json)</span>
                </>
              )}
            </button>
          </div>

          {/* Step 2: Explicit comparison of what resets vs what stays */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-2xl border border-[#8e5347]/20 bg-[#fbf5f2] p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#744036]">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Wird zurückgesetzt</span>
              </div>
              <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-[#5c433d] tabular-nums">
                <li>• Testpflanzen ({gardenSave.plants.length}) & Beete</li>
                <li>• Testdekorationen ({gardenSave.decorations.length})</li>
                <li>• Inventar, Samen & Kreuzungen</li>
                <li>• Freigeschaltete Bereiche & Ziele</li>
                <li>• Figur- & Kameraposition</li>
              </ul>
            </div>

            <div className="rounded-2xl border border-[#3b6b4c]/25 bg-[#f1f6ef] p-3.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#2b5239]">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Bleibt sicher erhalten</span>
              </div>
              <ul className="mt-2 space-y-1 text-[11px] leading-relaxed text-[#355240] tabular-nums">
                <li>
                  • Persönliche Notizen ({personalContent.personalNotes.length})
                </li>
                <li>
                  • Eigene Momente ({personalContent.customMoments.length})
                </li>
                <li>
                  • Vorbereitete Überraschungen ({personalContent.surprises.length})
                </li>
                <li>
                  • Hochgeladene Fotos & Texte
                </li>
                <li>• Grafik-, Licht- & Wettereinstellungen</li>
              </ul>
            </div>
          </div>

          {personalTotal > 0 && (
            <div className="flex items-center gap-2 rounded-xl border border-[#c99b4d]/30 bg-[#fbf6ea] px-3.5 py-2.5 text-xs text-[#6e5225]">
              <Heart className="h-4 w-4 shrink-0 text-[#9b6c29]" aria-hidden="true" />
              <span>
                Alle {personalTotal} persönlichen Inhalte liegen im geschützten Speicherbereich und bleiben beim Neustart vollständig erhalten.
              </span>
            </div>
          )}

          {/* Restore previous backup shortcut if present */}
          {preResetBackupInfo && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#26332b]/12 bg-[#fbfaf6] px-3.5 py-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[#1f2e24]">
                  Vorab-Sicherung gefunden
                </p>
                <p className="text-[11px] text-[#4a5d51] tabular-nums">
                  {new Date(preResetBackupInfo.updatedAt).toLocaleString('de-DE')} ·{' '}
                  {preResetBackupInfo.plantCount} Pflanzen
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={handleRestorePrevious}
                className="flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-xl border border-[#26332b]/15 bg-white px-3 py-1.5 text-xs font-medium text-[#26332b] hover:bg-[#e6ece4]"
              >
                <History className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Wiederherstellen</span>
              </button>
            </div>
          )}

          {/* Safety confirmation checkbox */}
          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#26332b]/12 bg-white px-3.5 py-3 text-xs text-[#26332b]">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 accent-[#3b6b4c]"
            />
            <span>
              Ja, ich möchte den Garten für Vanessa in den frischen Startzustand zurücksetzen (persönliche Inhalte bleiben erhalten).
            </span>
          </label>
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-end gap-2 border-t border-[#26332b]/10 px-5 py-3.5 pb-[calc(0.9rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={busy}
            onClick={handleClose}
            className="min-h-[44px] rounded-xl border border-[#26332b]/15 bg-white px-4 py-2 text-xs font-medium text-[#26332b] hover:bg-[#e6ece4]"
          >
            Abbrechen
          </button>
          <button
            type="button"
            disabled={!confirmed || busy}
            onClick={handleConfirmReset}
            className="flex min-h-[44px] items-center gap-1.5 rounded-xl bg-[#3b6b4c] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#31593f] disabled:bg-[#cfd6cf] disabled:text-[#6e7b71]"
          >
            <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{busy ? 'Wird vorbereitet...' : 'Neuen Garten beginnen'}</span>
          </button>
        </div>
      </section>
    </div>
  );
}
