import { useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Heart,
  Pause,
  Play,
  Plus,
  Sparkles,
  Volume2,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import {
  ANCHOR_SLOTS,
  CATEGORY_SIGNATURES,
  getActiveMilestones,
  MILESTONE_DEFINITIONS,
} from './anchorSlots';
import { sternenpfadAudio } from './audio';
import { resolveMemoryForRecord, useSternenpfadStore } from './store';
import type { MemoryCategory } from './types';

interface SternenpfadOverlayProps {
  onExit: () => void;
}

function formatDateShort(ts: number): string {
  try {
    return new Intl.DateTimeFormat('de-DE', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function SternenpfadOverlay({ onExit }: SternenpfadOverlayProps) {
  const memories = useSternenpfadStore((s) => s.memories);
  const selectedSlotId = useSternenpfadStore((s) => s.selectedSlotId);
  const mode = useSternenpfadStore((s) => s.mode);
  const audioMuted = useSternenpfadStore((s) => s.audioMuted);
  const audioPlaying = useSternenpfadStore((s) => s.audioPlaying);
  const customNoteOpen = useSternenpfadStore((s) => s.customNoteOpen);
  const replayWave = useSternenpfadStore((s) => s.replayWave);

  const selectSlot = useSternenpfadStore((s) => s.selectSlot);
  const unlockNextMemory = useSternenpfadStore((s) => s.unlockNextMemory);
  const triggerShootingStar = useSternenpfadStore((s) => s.triggerShootingStar);
  const triggerReplayWave = useSternenpfadStore((s) => s.triggerReplayWave);
  const stopReplayWave = useSternenpfadStore((s) => s.stopReplayWave);
  const enterMissingYouSpot = useSternenpfadStore((s) => s.enterMissingYouSpot);
  const exitMissingYouSpot = useSternenpfadStore((s) => s.exitMissingYouSpot);
  const setCustomNoteOpen = useSternenpfadStore((s) => s.setCustomNoteOpen);
  const toggleAudioMuted = useSternenpfadStore((s) => s.toggleAudioMuted);
  const setAudioPlaying = useSternenpfadStore((s) => s.setAudioPlaying);

  const [noteCategory, setNoteCategory] = useState<MemoryCategory>('alltag');
  const [noteText, setNoteText] = useState('');

  const totalSlots = ANCHOR_SLOTS.length;
  const activeMilestones = getActiveMilestones(memories.length);
  const highestMilestone = activeMilestones[activeMilestones.length - 1] ?? null;

  const selectedRecord = selectedSlotId
    ? memories.find((m) => m.slotId === selectedSlotId) ?? null
    : null;
  const resolvedSelected = selectedRecord
    ? resolveMemoryForRecord(selectedRecord)
    : null;

  const allUnlocked = memories.length >= totalSlots;

  const handleToggleAudioMute = () => {
    const nextMuted = !audioMuted;
    sternenpfadAudio.setMuted(nextMuted);
    if (nextMuted) {
      sternenpfadAudio.stopAmbientPad();
    } else if (mode === 'missing-you') {
      sternenpfadAudio.startAmbientPad();
    }
    toggleAudioMuted();
  };

  const handleOpenMissingYou = () => {
    if (mode === 'missing-you') {
      sternenpfadAudio.stopAmbientPad();
      setAudioPlaying(false);
      exitMissingYouSpot();
      return;
    }
    enterMissingYouSpot();
    sternenpfadAudio.playShootingStarSweep();
    if (!audioMuted) {
      sternenpfadAudio.startAmbientPad();
      setAudioPlaying(true);
    }
  };

  const handleToggleMissingYouPlayPause = () => {
    if (audioMuted) {
      sternenpfadAudio.setMuted(false);
      toggleAudioMuted();
      sternenpfadAudio.startAmbientPad();
      setAudioPlaying(true);
      return;
    }
    if (audioPlaying) {
      sternenpfadAudio.stopAmbientPad();
      setAudioPlaying(false);
    } else {
      sternenpfadAudio.startAmbientPad();
      setAudioPlaying(true);
    }
  };

  const handleTriggerShootingStar = () => {
    triggerShootingStar();
    sternenpfadAudio.playShootingStarSweep();
  };

  const handleDiscoverSubmit = (e: FormEvent) => {
    e.preventDefault();
    const created = unlockNextMemory(noteText, noteCategory);
    if (created) {
      sternenpfadAudio.playBlossomChime(memories.length);
      sternenpfadAudio.playShootingStarSweep();
      setNoteText('');
    }
  };

  const handleQuickDiscover = () => {
    const created = unlockNextMemory();
    if (created) {
      sternenpfadAudio.playBlossomChime(memories.length);
      sternenpfadAudio.playShootingStarSweep();
    }
  };

  return (
    <div className="garden-hud-shell pointer-events-none fixed inset-0 z-20 flex flex-col justify-between gap-2 text-[#eef0ff]">
      {/* Kompakte obere Leiste */}
      <header className="flex items-start justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-[#8e8cff]/20 bg-[#100d29]/90 px-2.5 py-2 shadow-lg">
          <button
            type="button"
            onClick={onExit}
            aria-label="Zurück zum Garten"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#d7d8ff] transition-colors hover:bg-[#221d4f] active:scale-95"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <div className="pr-2">
            <h1 className="font-display text-sm font-semibold leading-tight text-[#f6f4ff] sm:text-base">
              Sternenpfad der Erinnerungen
            </h1>
            <p className="mt-0.5 text-[11px] text-[#b4b7e8] tabular-nums">
              {memories.length}/{totalSlots} Blüten
              {highestMilestone
                ? ` · Meilenstein ${highestMilestone}`
                : ' · Für Vanessa'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleToggleAudioMute}
          aria-label={audioMuted ? 'Klang einschalten' : 'Klang stummschalten'}
          title={audioMuted ? 'Klang einschalten' : 'Klang stummschalten'}
          className="pointer-events-auto flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl border border-[#8e8cff]/20 bg-[#100d29]/90 text-[#e1e3ff] shadow-lg transition-colors hover:bg-[#221d4f] active:scale-95"
        >
          {audioMuted ? (
            <VolumeX className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Volume2 className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </header>

      {/* Untere Daumen-Zone (Bottom Sheets + Aktionsleiste) */}
      <div className="flex w-full flex-col items-center gap-2 self-center sm:max-w-md">
        {/* Rückblick-Welle Banner */}
        {replayWave?.active && (
          <div className="pointer-events-auto flex w-full items-center justify-between gap-3 rounded-2xl border border-[#ffd88a]/30 bg-[#141036]/92 px-3.5 py-2.5 shadow-lg">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#ffe8ad]">
                Rückblick-Welle läuft
              </p>
              <p className="text-[11px] text-[#c5c7ef]">
                Von der ältesten bis zur neuesten Erinnerung
              </p>
            </div>
            <button
              type="button"
              onClick={stopReplayWave}
              className="min-h-[44px] shrink-0 rounded-xl border border-[#ffd88a]/30 px-3 text-xs font-medium text-[#ffe8ad] hover:bg-[#261f5c]"
            >
              Beenden
            </button>
          </div>
        )}

        {/* Geöffnete Erinnerung einer angetippten Blüte */}
        {resolvedSelected && (
          <section
            aria-label="Ausgewählte Erinnerung"
            className="hud-context-panel pointer-events-auto w-full rounded-2xl border border-[#9d9bff]/25 bg-[#100d29]/94 p-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 text-[11px] text-[#b9bce8] tabular-nums">
                  <span
                    aria-hidden="true"
                    className="inline-block h-2 w-2 rounded-full"
                    style={{
                      backgroundColor:
                        CATEGORY_SIGNATURES[resolvedSelected.category]
                          .uiAccentHex,
                    }}
                  />
                  <span>
                    {CATEGORY_SIGNATURES[resolvedSelected.category].label}
                    {' · '}
                    {formatDateShort(resolvedSelected.unlockedAt)}
                  </span>
                </p>
                <h2 className="font-display mt-1 text-base font-semibold text-[#faf8ff]">
                  {resolvedSelected.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => selectSlot(null)}
                aria-label="Erinnerung schließen"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#b9bce8] hover:bg-[#231e54]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-2.5 text-sm leading-relaxed text-[#e3e5ff]">
              {resolvedSelected.message}
            </p>

            <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#8e8cff]/15 pt-2.5">
              <span className="text-[11px] text-[#9fa3d8]">
                {MILESTONE_DEFINITIONS.filter(
                  (m) => memories.length >= m.threshold,
                )
                  .slice(-1)[0]
                  ?.title ?? 'Jede Blüte bleibt an ihrem Ast'}
              </span>
              <button
                type="button"
                onClick={handleTriggerShootingStar}
                className="flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#27225f] px-3 text-xs font-medium text-[#dce9ff] transition-colors hover:bg-[#322b78]"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sternschnuppe</span>
              </button>
            </div>
          </section>
        )}

        {/* „Wenn du mich vermisst“-Spot Ansicht */}
        {mode === 'missing-you' && !resolvedSelected && (
          <section
            aria-label="Wenn du mich vermisst"
            className="hud-context-panel pointer-events-auto w-full rounded-2xl border border-[#ffd88a]/25 bg-[#120e30]/94 p-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-medium text-[#ffd88a]">
                  Ruhebank vor dem Erinnerungsbaum
                </p>
                <h2 className="font-display mt-0.5 text-base font-semibold text-[#fff9eb]">
                  Wenn du mich vermisst, Vanessa
                </h2>
              </div>
              <button
                type="button"
                onClick={() => {
                  sternenpfadAudio.stopAmbientPad();
                  setAudioPlaying(false);
                  exitMissingYouSpot();
                }}
                aria-label="Ruhebank verlassen"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#c5c7ef] hover:bg-[#231e54]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-2.5 text-sm leading-relaxed text-[#eceeff]">
              Atme kurz durch und schau hoch in die Krone. Jede Blüte hier
              gehört zu uns – egal wie weit der Tag oder die Kilometer gerade
              sind, ein kleiner Teil von mir sitzt genau hier neben dir.
            </p>

            <div className="mt-3.5 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleToggleMissingYouPlayPause}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#ffd88a] px-3.5 text-xs font-semibold text-[#1a1438] transition-colors hover:bg-[#ffe4ad]"
              >
                {audioPlaying && !audioMuted ? (
                  <>
                    <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Klang pausieren</span>
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Ruhiger Klang</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleTriggerShootingStar}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#8e8cff]/30 bg-[#1e194c] px-3.5 text-xs font-medium text-[#e4e6ff] transition-colors hover:bg-[#2b2469]"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sternschnuppe</span>
              </button>
            </div>
          </section>
        )}

        {/* Erinnerung entdecken / persönlichen Text-Seed hinzufügen */}
        {customNoteOpen && (
          <form
            onSubmit={handleDiscoverSubmit}
            className="hud-context-panel pointer-events-auto w-full rounded-2xl border border-[#8e8cff]/25 bg-[#100d29]/95 p-4 shadow-xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-sm font-semibold text-[#faf8ff]">
                Neue Blüte erwecken
              </h2>
              <button
                type="button"
                onClick={() => setCustomNoteOpen(false)}
                aria-label="Formular schließen"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#b9bce8] hover:bg-[#231e54]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {(['alltag', 'insider', 'meilenstein'] as MemoryCategory[]).map(
                (cat) => {
                  const sig = CATEGORY_SIGNATURES[cat];
                  const active = noteCategory === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setNoteCategory(cat)}
                      className={`flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-medium transition-colors ${
                        active
                          ? 'border-white/45 bg-[#292364] text-white'
                          : 'border-[#8e8cff]/20 bg-[#17133c] text-[#c2c5f0]'
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: sig.uiAccentHex }}
                      />
                      <span>{sig.label}</span>
                    </button>
                  );
                },
              )}
            </div>

            <textarea
              value={noteText}
              onChange={(e) => setNoteText(e.target.value)}
              rows={2}
              maxLength={300}
              placeholder="Optional: eigener Erinnerungssatz für diese Blüte …"
              className="mt-2.5 w-full rounded-xl border border-[#8e8cff]/25 bg-[#17133b] px-3 py-2 text-xs text-[#f2f3ff] placeholder:text-[#8c90c9] focus:border-[#b7b4ff] focus:outline-none"
            />

            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="submit"
                disabled={allUnlocked}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#e879f9] px-3.5 text-xs font-semibold text-[#180d2c] transition-colors hover:bg-[#f09cff] disabled:bg-[#3a386b] disabled:text-[#9698c7]"
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  {allUnlocked ? 'Alle Blüten blühen' : 'Blüte erwecken'}
                </span>
              </button>
            </div>
          </form>
        )}

        {/* Primäre untere Steuerleiste */}
        <nav
          aria-label="Sternenpfad Aktionen"
          className="pointer-events-auto grid w-full grid-cols-3 gap-1.5 rounded-2xl border border-[#8e8cff]/20 bg-[#100d29]/92 p-1.5 shadow-xl"
        >
          <button
            type="button"
            onClick={() => {
              if (allUnlocked) {
                handleTriggerShootingStar();
              } else if (customNoteOpen) {
                setCustomNoteOpen(false);
              } else {
                handleQuickDiscover();
              }
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              if (!allUnlocked) setCustomNoteOpen(true);
            }}
            className="flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl bg-[#221c56] px-2 py-1.5 text-[11px] font-medium text-[#f2f3ff] transition-colors hover:bg-[#2e2672] active:scale-[0.98]"
          >
            <Plus className="h-4 w-4 text-[#ffd88a]" aria-hidden="true" />
            <span>{allUnlocked ? 'Sternschnuppe' : 'Erinnerung'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              if (replayWave?.active) {
                stopReplayWave();
              } else {
                triggerReplayWave();
              }
            }}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-[11px] font-medium transition-colors active:scale-[0.98] ${
              replayWave?.active
                ? 'bg-[#3b2f80] text-[#ffe9b3]'
                : 'bg-[#181441] text-[#d9dcff] hover:bg-[#251f5f]'
            }`}
          >
            <Waves className="h-4 w-4 text-[#7ef3ff]" aria-hidden="true" />
            <span>Rückblick</span>
          </button>

          <button
            type="button"
            onClick={handleOpenMissingYou}
            className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-2 py-1.5 text-[11px] font-medium transition-colors active:scale-[0.98] ${
              mode === 'missing-you'
                ? 'bg-[#412866] text-[#ffd88a]'
                : 'bg-[#181441] text-[#d9dcff] hover:bg-[#251f5f]'
            }`}
          >
            <Heart className="h-4 w-4 text-[#eb8cff]" aria-hidden="true" />
            <span>Vermissen</span>
          </button>
        </nav>

        {/* Dezenter Link zum Verfassen eines eigenen Text-Seeds */}
        {!allUnlocked && !customNoteOpen && (
          <button
            type="button"
            onClick={() => setCustomNoteOpen(true)}
            className="pointer-events-auto min-h-[44px] px-3 text-[11px] font-medium text-[#b9bce8] underline decoration-[#8e8cff]/40 underline-offset-4 hover:text-white"
          >
            Eigene Erinnerung aufschreiben
          </button>
        )}
      </div>
    </div>
  );
}
