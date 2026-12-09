import { useRef, useState } from 'react';
import {
  Camera,
  Eye,
  EyeOff,
  MapPin,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import { playGentleSurpriseSound, type GentleSoundId } from '../audio/gentleSounds';
import { characterMotionState } from '../character/characterState';
import { DECORATION_LIST } from '../editor/decorationCatalog';
import { PLANT_SPECIES_LIST } from '../plants/plantCatalog';
import {
  GARDEN_SPOT_PRESETS,
  formatCooldownDuration,
  pickFreeSpotForArea,
  resolveSpotPosition,
} from '../progression/customMomentsHelpers';
import { GARDEN_MEMORIES } from '../progression/memoriesCatalog';
import {
  SURPRISE_CATEGORY_OPTIONS,
  SURPRISE_QUICK_TEMPLATES,
  SURPRISE_SOUND_OPTIONS,
  SURPRISE_TRIGGER_OPTIONS,
  formatSurpriseTriggerSummary,
  getSurpriseCategoryLabel,
  type SurpriseQuickTemplate,
} from '../progression/surprisesHelpers';
import { useGameStore } from '../state/useGameStore';
import type {
  SurpriseCategory,
  SurpriseRecord,
  SurpriseTriggerType,
} from '../storage/personalContentSchema';
import type { AreaId } from '../storage/saveSchema';
import { readAndCompressPhotoFile } from '../utils/imageUpload';
import { GARDEN_AREAS_LIST } from '../world/areasCatalog';
import { TIME_OF_DAY_OPTIONS } from '../world/atmosphereCatalog';

interface DraftSurpriseState {
  editingId?: string;
  category: SurpriseCategory;
  title: string;
  content: string;
  imageDataUrl?: string;
  soundId: GentleSoundId;
  triggerType: SurpriseTriggerType;
  targetAreaId: AreaId;
  targetSpeciesId: string;
  targetMomentId: string;
  targetTimeOfDay: 'morning' | 'day' | 'golden' | 'night';
  targetCount: number;
  scheduledAtIso: string;
  areaId: AreaId;
  position?: [number, number, number];
  hiddenUntilTriggered: boolean;
  repeatable: boolean;
  cooldownSec: number;
  linkedMomentId: string;
  rewardSpeciesId: string;
  rewardDecorationId: string;
  enabled: boolean;
}

function createEmptyDraft(
  targetArea: AreaId = 'first-meadow',
  existingSurprises: ReadonlyArray<SurpriseRecord> = [],
  existingMoments: ReadonlyArray<{ areaId?: AreaId; gardenPosition?: [number, number, number] }> = [],
): DraftSurpriseState {
  const occupiedInArea: Array<[number, number]> = [
    ...existingSurprises
      .filter((s) => (s.areaId ?? 'first-meadow') === targetArea && s.position)
      .map((s): [number, number] => [s.position![0], s.position![2]]),
    ...existingMoments
      .filter((m) => (m.areaId ?? 'first-meadow') === targetArea && m.gardenPosition)
      .map((m): [number, number] => [m.gardenPosition![0], m.gardenPosition![2]]),
  ];
  const freePos = pickFreeSpotForArea(targetArea, occupiedInArea);
  return {
    category: 'message',
    title: '',
    content: '',
    imageDataUrl: undefined,
    soundId: 'chime-soft',
    triggerType: 'visit-area',
    targetAreaId: targetArea,
    targetSpeciesId: PLANT_SPECIES_LIST[0]?.id ?? 'meadow-daisy',
    targetMomentId: GARDEN_MEMORIES[0]?.id ?? 'memory-bench',
    targetTimeOfDay: 'golden',
    targetCount: 2,
    scheduledAtIso: new Date().toISOString().slice(0, 10),
    areaId: targetArea,
    position: freePos,
    hiddenUntilTriggered: true,
    repeatable: false,
    cooldownSec: 0,
    linkedMomentId: '',
    rewardSpeciesId: '',
    rewardDecorationId: '',
    enabled: true,
  };
}

function draftFromSurprise(s: SurpriseRecord): DraftSurpriseState {
  return {
    editingId: s.id,
    category: s.category ?? 'message',
    title: s.title,
    content: s.content,
    imageDataUrl: s.imageDataUrl,
    soundId: (s.soundId as GentleSoundId) ?? 'chime-soft',
    triggerType: s.triggerType,
    targetAreaId: s.targetAreaId ?? 'memory-forest',
    targetSpeciesId:
      s.targetSpeciesId ?? PLANT_SPECIES_LIST[0]?.id ?? 'meadow-daisy',
    targetMomentId:
      s.targetMomentId ?? GARDEN_MEMORIES[0]?.id ?? 'memory-bench',
    targetTimeOfDay: s.targetTimeOfDay ?? 'golden',
    targetCount: s.targetCount ?? 2,
    scheduledAtIso: s.scheduledAtIso ?? new Date().toISOString().slice(0, 10),
    areaId: s.areaId,
    position: s.position,
    hiddenUntilTriggered: s.hiddenUntilTriggered,
    repeatable: s.repeatable,
    cooldownSec: s.cooldownSec ?? 0,
    linkedMomentId: s.linkedMomentId ?? '',
    rewardSpeciesId: s.rewardSpeciesId ?? '',
    rewardDecorationId: s.rewardDecorationId ?? '',
    enabled: s.enabled,
  };
}

export function SurprisesEditorPanel() {
  const currentArea = useGameStore((state) => state.currentArea);
  const surprises = useGameStore((state) => state.personalContent.surprises);
  const customMoments = useGameStore(
    (state) => state.personalContent.customMoments,
  );
  const upsertSurprise = useGameStore((state) => state.upsertSurprise);
  const deleteSurprise = useGameStore((state) => state.deleteSurprise);
  const toggleSurpriseEnabled = useGameStore(
    (state) => state.toggleSurpriseEnabled,
  );

  const [editorOpen, setEditorOpen] = useState(false);
  const [draft, setDraft] = useState<DraftSurpriseState>(() => createEmptyDraft());
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [spotFeedback, setSpotFeedback] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const openCreate = () => {
    setDraft(createEmptyDraft(currentArea, surprises, customMoments));
    setPhotoError(null);
    setSpotFeedback(null);
    setEditorOpen(true);
  };

  const openEdit = (surprise: SurpriseRecord) => {
    setDraft(draftFromSurprise(surprise));
    setPhotoError(null);
    setSpotFeedback(null);
    setEditorOpen(true);
  };

  const handlePhotoChange = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setPhotoError(null);
    setPhotoLoading(true);
    try {
      const compressed = await readAndCompressPhotoFile(file);
      setDraft((prev) => ({ ...prev, imageDataUrl: compressed }));
    } catch (err) {
      setPhotoError(
        err instanceof Error ? err.message : 'Bild konnte nicht geladen werden.',
      );
    } finally {
      setPhotoLoading(false);
    }
  };

  const handleUseCharacterSpot = () => {
    const areaId = characterMotionState.areaId;
    const pos: [number, number, number] = [
      Number(characterMotionState.x.toFixed(2)),
      Number(characterMotionState.y.toFixed(2)),
      Number(characterMotionState.z.toFixed(2)),
    ];
    setDraft((prev) => ({
      ...prev,
      areaId,
      position: pos,
    }));
    setSpotFeedback(
      `Standort übernommen (${pos[0]}, ${pos[2]}) in ${
        GARDEN_AREAS_LIST.find((a) => a.id === areaId)?.shortName ?? areaId
      }.`,
    );
  };

  const applyTemplate = (tpl: SurpriseQuickTemplate) => {
    const spot =
      GARDEN_SPOT_PRESETS.find((p) => p.id === tpl.spotId) ??
      GARDEN_SPOT_PRESETS[0];
    const pos = resolveSpotPosition(spot.areaId, spot.x, spot.z);
    setDraft((prev) => ({
      ...prev,
      category: tpl.category,
      title: tpl.title,
      content: tpl.content,
      triggerType: tpl.triggerType,
      targetTimeOfDay: tpl.targetTimeOfDay ?? prev.targetTimeOfDay,
      targetAreaId: tpl.targetAreaId ?? spot.areaId,
      areaId: spot.areaId,
      position: pos,
      rewardSpeciesId: tpl.rewardSpeciesId ?? '',
      rewardDecorationId: tpl.rewardDecorationId ?? '',
      soundId: tpl.soundId,
    }));
    setSpotFeedback(`Vorlage übernommen (${spot.label})`);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    upsertSurprise({
      id: draft.editingId,
      category: draft.category,
      title: draft.title,
      content: draft.content,
      imageDataUrl: draft.imageDataUrl,
      soundId: draft.soundId,
      triggerType: draft.triggerType,
      targetAreaId: draft.targetAreaId,
      targetSpeciesId: draft.targetSpeciesId,
      targetMomentId: draft.targetMomentId,
      targetTimeOfDay: draft.targetTimeOfDay,
      targetCount: draft.targetCount,
      scheduledAtIso: draft.scheduledAtIso,
      areaId: draft.areaId,
      position: draft.position,
      hiddenUntilTriggered: draft.hiddenUntilTriggered,
      repeatable: draft.repeatable,
      cooldownSec:
        draft.repeatable && draft.cooldownSec > 0
          ? Math.round(draft.cooldownSec)
          : undefined,
      linkedMomentId: draft.linkedMomentId || undefined,
      rewardSpeciesId: draft.rewardSpeciesId || undefined,
      rewardDecorationId: draft.rewardDecorationId || undefined,
      enabled: draft.enabled,
    });
    setEditorOpen(false);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#26332b]">
            Persönliche Überraschungen vorbereiten
          </h3>
          <p className="mt-0.5 text-xs text-[#4a5d51]">
            Lege versteckte Nachrichten, besondere Samen-Geschenke, geheime Plätze oder ruhige Ereignisse für Vanessa an – ohne aufdringliche Pop-ups.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[#3b6b4c] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#31593f]"
        >
          <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Neue Überraschung</span>
        </button>
      </div>

      {editorOpen && (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-2xl border border-[#3b6b4c]/25 bg-[#fbfaf6] p-4 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display text-base font-semibold text-[#1f2e24]">
              {draft.editingId
                ? 'Überraschung bearbeiten'
                : 'Neue Überraschung anlegen'}
            </h4>
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              aria-label="Formular schließen"
              className="flex h-8 w-8 items-center justify-center rounded-lg text-[#475b4e] hover:bg-[#e6ece4]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {!draft.editingId && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#26332b]/10 bg-white px-3 py-2">
              <span className="text-[11px] font-medium text-[#556b5d]">
                Vorlage einfügen:
              </span>
              {SURPRISE_QUICK_TEMPLATES.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl)}
                  className="rounded-lg border border-[#3b6b4c]/25 bg-[#f4f8f3] px-2 py-1 text-[11px] font-medium text-[#2f5a3e] hover:bg-[#e4efe1]"
                >
                  {tpl.label}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#4a5d51]">
                Art der Überraschung
              </span>
              <select
                value={draft.category}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    category: e.target.value as SurpriseCategory,
                  }))
                }
                className="w-full rounded-xl border border-[#26332b]/12 bg-white px-2.5 py-2 text-xs text-[#1f2e24]"
              >
                {SURPRISE_CATEGORY_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#4a5d51]">
                Titel (optional)
              </span>
              <input
                type="text"
                value={draft.title}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder="z. B. Eine Flaschenpost für dich"
                maxLength={80}
                className="w-full rounded-xl border border-[#26332b]/12 bg-white px-3 py-2 text-xs text-[#1f2e24]"
              />
            </label>

            <label className="block space-y-1 sm:col-span-2">
              <span className="text-[11px] font-medium text-[#4a5d51]">
                Inhalt / Nachricht
              </span>
              <textarea
                value={draft.content}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, content: e.target.value }))
                }
                rows={3}
                maxLength={1000}
                placeholder="Was soll Vanessa entdecken, wenn der Moment eintritt?"
                className="w-full resize-y rounded-xl border border-[#26332b]/12 bg-white px-3 py-2 text-xs text-[#1f2e24]"
              />
            </label>
          </div>

          {/* Optional Image & Gentle Sound */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="space-y-1.5 rounded-xl border border-[#26332b]/10 bg-white p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#26332b]">
                  Bild (optional)
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    disabled={photoLoading}
                    onClick={() => photoInputRef.current?.click()}
                    className="flex min-h-[32px] items-center gap-1 rounded-lg border border-[#3b6b4c]/30 bg-[#f5f8f4] px-2.5 py-1 text-[11px] font-medium text-[#2f5a3e] hover:bg-[#e6ece4]"
                  >
                    <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{photoLoading ? 'Lädt...' : 'Foto wählen'}</span>
                  </button>
                  {draft.imageDataUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((prev) => ({
                          ...prev,
                          imageDataUrl: undefined,
                        }))
                      }
                      className="min-h-[32px] rounded-lg border border-[#26332b]/12 px-2 py-1 text-[11px] text-[#6c483d]"
                    >
                      Entfernen
                    </button>
                  )}
                </div>
                <input
                  ref={photoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoChange}
                  className="hidden"
                />
              </div>
              {photoError && (
                <p className="text-[11px] text-[#8f3f33]">{photoError}</p>
              )}
              {draft.imageDataUrl && (
                <img
                  src={draft.imageDataUrl}
                  alt="Überraschungsbild"
                  className="max-h-24 w-full rounded-lg object-cover"
                />
              )}
            </div>

            <div className="space-y-1.5 rounded-xl border border-[#26332b]/10 bg-white p-3">
              <span className="block text-xs font-medium text-[#26332b]">
                Sanfter Klang (optional)
              </span>
              <div className="flex items-center gap-1.5">
                <select
                  value={draft.soundId}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      soundId: e.target.value as GentleSoundId,
                    }))
                  }
                  className="min-w-0 flex-1 rounded-xl border border-[#26332b]/12 bg-[#fbfaf6] px-2.5 py-1.5 text-xs text-[#1f2e24]"
                >
                  {SURPRISE_SOUND_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={draft.soundId === 'none'}
                  onClick={() => playGentleSurpriseSound(draft.soundId)}
                  title="Klang anhören"
                  aria-label="Klang anhören"
                  className="flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg border border-[#26332b]/15 bg-white px-2.5 py-1 text-xs text-[#2f5a3e] hover:bg-[#e6ece4] disabled:opacity-45"
                >
                  <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Test</span>
                </button>
              </div>
            </div>
          </div>

          {/* Trigger Condition */}
          <div className="space-y-2 rounded-xl border border-[#26332b]/10 bg-white p-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26332b]">
                Auslösebedingung
              </span>
              <select
                value={draft.triggerType}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    triggerType: e.target.value as SurpriseTriggerType,
                  }))
                }
                className="w-full rounded-xl border border-[#26332b]/12 bg-[#fbfaf6] px-2.5 py-2 text-xs text-[#1f2e24]"
              >
                {SURPRISE_TRIGGER_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            {draft.triggerType === 'visit-area' && (
              <select
                value={draft.targetAreaId}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    targetAreaId: e.target.value as AreaId,
                  }))
                }
                className="w-full rounded-xl border border-[#26332b]/12 bg-[#fbfaf6] px-2.5 py-2 text-xs text-[#1f2e24]"
              >
                {GARDEN_AREAS_LIST.map((a) => (
                  <option key={a.id} value={a.id}>
                    Bereich: {a.name}
                  </option>
                ))}
              </select>
            )}

            {draft.triggerType === 'plant-species' && (
              <select
                value={draft.targetSpeciesId}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    targetSpeciesId: e.target.value,
                  }))
                }
                className="w-full rounded-xl border border-[#26332b]/12 bg-[#fbfaf6] px-2.5 py-2 text-xs text-[#1f2e24]"
              >
                {PLANT_SPECIES_LIST.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    Blumenart: {sp.name}
                  </option>
                ))}
              </select>
            )}

            {draft.triggerType === 'time-of-day' && (
              <select
                value={draft.targetTimeOfDay}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    targetTimeOfDay: e.target.value as
                      | 'morning'
                      | 'day'
                      | 'golden'
                      | 'night',
                  }))
                }
                className="w-full rounded-xl border border-[#26332b]/12 bg-[#fbfaf6] px-2.5 py-2 text-xs text-[#1f2e24]"
              >
                {TIME_OF_DAY_OPTIONS.filter((t) => t.id !== 'auto').map(
                  (opt) => (
                    <option key={opt.id} value={opt.id}>
                      Tageszeit: {opt.label}
                    </option>
                  ),
                )}
              </select>
            )}

            {draft.triggerType === 'discover-moment' && (
              <select
                value={draft.targetMomentId}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    targetMomentId: e.target.value,
                  }))
                }
                className="w-full rounded-xl border border-[#26332b]/12 bg-[#fbfaf6] px-2.5 py-2 text-xs text-[#1f2e24]"
              >
                {GARDEN_MEMORIES.map((m) => (
                  <option key={m.id} value={m.id}>
                    Erinnerung: {m.title}
                  </option>
                ))}
                {customMoments.map((m) => (
                  <option key={m.id} value={m.id}>
                    Eigener Moment: {m.title}
                  </option>
                ))}
              </select>
            )}

            {draft.triggerType === 'explore-count' && (
              <label className="flex items-center gap-2 text-xs text-[#36473c]">
                <span>Anzahl besuchter Bereiche:</span>
                <input
                  type="number"
                  min={1}
                  max={7}
                  value={draft.targetCount}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      targetCount: Math.max(
                        1,
                        Math.min(7, Number(e.target.value) || 1),
                      ),
                    }))
                  }
                  className="w-20 rounded-lg border border-[#26332b]/15 px-2 py-1 text-xs tabular-nums"
                />
              </label>
            )}

            {draft.triggerType === 'scheduled-date' && (
              <label className="flex items-center gap-2 text-xs text-[#36473c]">
                <span>Ab Datum:</span>
                <input
                  type="date"
                  value={draft.scheduledAtIso}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      scheduledAtIso: e.target.value,
                    }))
                  }
                  className="rounded-lg border border-[#26332b]/15 px-2.5 py-1 text-xs"
                />
              </label>
            )}

            {draft.triggerType === 'rainy-day' && (
              <p className="text-[11px] leading-relaxed text-[#4f6756]">
                Diese Überraschung wird sichtbar, sobald sanfter Regen über dem
                Garten niedergeht oder in den Wettereinstellungen aktiviert wird.
              </p>
            )}

            {draft.triggerType === 'workbench-craft' && (
              <p className="text-[11px] leading-relaxed text-[#4f6756]">
                Diese Überraschung wird sichtbar, sobald an der Werkbank ein
                Strauß, ein gepresstes Blumenbild oder ein Duftbeutel gefertigt
                wurde.
              </p>
            )}
          </div>

          {/* Location + Links */}
          <div className="space-y-2 rounded-xl border border-[#26332b]/10 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#26332b]">
                Fundort im Garten
              </span>
              <button
                type="button"
                onClick={handleUseCharacterSpot}
                className="flex min-h-[32px] items-center gap-1 rounded-lg border border-[#3b6b4c]/30 bg-[#f5f8f4] px-2.5 py-1 text-[11px] font-medium text-[#2f5a3e] hover:bg-[#e6ece4]"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Spielfigur-Position</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {GARDEN_SPOT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    const pos = resolveSpotPosition(
                      preset.areaId,
                      preset.x,
                      preset.z,
                    );
                    setDraft((prev) => ({
                      ...prev,
                      areaId: preset.areaId,
                      position: pos,
                    }));
                    setSpotFeedback(`Fundort: ${preset.label}`);
                  }}
                  className="rounded-lg border border-[#26332b]/12 bg-[#fbfaf6] px-2 py-1 text-[11px] text-[#36473c] hover:bg-[#e6ece4]"
                >
                  {preset.label}
                </button>
              ))}
            </div>
            {spotFeedback && (
              <p className="text-[11px] text-[#2f5a3e]">{spotFeedback}</p>
            )}

            <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-3">
              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[#4a5d51]">
                  Mit Moment verknüpfen (optional)
                </span>
                <select
                  value={draft.linkedMomentId}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      linkedMomentId: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-[#26332b]/12 bg-[#fbfaf6] px-2.5 py-1.5 text-xs text-[#1f2e24]"
                >
                  <option value="">Keiner</option>
                  {customMoments.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[#4a5d51]">
                  Samengeschenk (optional)
                </span>
                <select
                  value={draft.rewardSpeciesId}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      rewardSpeciesId: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-[#26332b]/12 bg-[#fbfaf6] px-2.5 py-1.5 text-xs text-[#1f2e24]"
                >
                  <option value="">Keines</option>
                  {PLANT_SPECIES_LIST.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      1× {sp.name}-Samen
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[#4a5d51]">
                  Deko-Andenken (optional)
                </span>
                <select
                  value={draft.rewardDecorationId}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      rewardDecorationId: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-[#26332b]/12 bg-[#fbfaf6] px-2.5 py-1.5 text-xs text-[#1f2e24]"
                >
                  <option value="">Keines</option>
                  {DECORATION_LIST.map((d) => (
                    <option key={d.id} value={d.id}>
                      1× {d.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#26332b]">
                <input
                  type="checkbox"
                  checked={draft.hiddenUntilTriggered}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      hiddenUntilTriggered: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-[#3b6b4c]"
                />
                <span>Versteckt bis zur Auslösung</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#26332b]">
                <input
                  type="checkbox"
                  checked={draft.repeatable}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      repeatable: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-[#3b6b4c]"
                />
                <span>Wiederholbar</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#26332b]">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      enabled: e.target.checked,
                    }))
                  }
                  className="h-4 w-4 accent-[#3b6b4c]"
                />
                <span>Aktiv</span>
              </label>
            </div>

            {draft.repeatable && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-[#26332b]/10 bg-[#fbfaf6] px-2.5 py-2 text-xs text-[#36473c]">
                <span>Abklingzeit (Sek.):</span>
                <input
                  type="number"
                  min={0}
                  max={86400}
                  step={10}
                  value={draft.cooldownSec}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      cooldownSec: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                  className="w-20 rounded-lg border border-[#26332b]/15 bg-white px-2 py-1 text-xs tabular-nums"
                />
                {[0, 30, 120, 300].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, cooldownSec: sec }))
                    }
                    className={`rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors ${
                      draft.cooldownSec === sec
                        ? 'bg-[#3b6b4c] text-white'
                        : 'border border-[#26332b]/12 bg-white text-[#36473c] hover:bg-[#e6ece4]'
                    }`}
                  >
                    {sec === 0 ? 'Ohne' : formatCooldownDuration(sec)}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="min-h-[40px] rounded-xl border border-[#26332b]/15 bg-white px-3.5 py-1.5 text-xs font-medium text-[#26332b] hover:bg-[#e6ece4]"
            >
              Abbrechen
            </button>
            <button
              type="submit"
              className="min-h-[40px] rounded-xl bg-[#3b6b4c] px-4 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#31593f]"
            >
              {draft.editingId ? 'Änderungen speichern' : 'Überraschung speichern'}
            </button>
          </div>
        </form>
      )}

      {surprises.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#26332b]/15 bg-[#fbfaf6] px-4 py-4 text-center text-xs text-[#556b5d]">
          Noch keine persönlichen Überraschungen vorbereitet. Lege hier versteckte Botschaften, seltene Blumen-Momente oder geheime Plätze für Vanessa an.
        </div>
      ) : (
        <div className="space-y-2">
          {surprises.map((surprise) => (
            <div
              key={surprise.id}
              className={`rounded-2xl border p-3.5 transition-opacity ${
                surprise.enabled
                  ? 'border-[#26332b]/10 bg-[#fbfaf6]'
                  : 'border-[#26332b]/10 bg-[#f1efe8] opacity-70'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#6d7c71]">
                    <Sparkles
                      className="h-3 w-3 shrink-0 text-[#9b6c29]"
                      aria-hidden="true"
                    />
                    <span>{getSurpriseCategoryLabel(surprise.category)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{formatSurpriseTriggerSummary(surprise)}</span>
                    {surprise.repeatable && (
                      <span className="rounded bg-[#e7efe5] px-1.5 py-0.5 text-[10px] text-[#2f5a3e]">
                        {surprise.cooldownSec && surprise.cooldownSec > 0
                          ? `Wiederholbar · ${formatCooldownDuration(surprise.cooldownSec)}`
                          : 'Wiederholbar'}
                      </span>
                    )}
                  </div>
                  <h4 className="mt-0.5 truncate font-display text-sm font-semibold text-[#1f2e24]">
                    {surprise.title}
                  </h4>
                  {surprise.content && (
                    <p className="mt-0.5 line-clamp-2 text-xs text-[#4a5d51]">
                      {surprise.content}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {surprise.soundId && surprise.soundId !== 'none' && (
                    <button
                      type="button"
                      onClick={() =>
                        playGentleSurpriseSound(surprise.soundId as GentleSoundId)
                      }
                      title="Klang anhören"
                      aria-label="Klang anhören"
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[#4d756f] hover:bg-[#e6ece4]"
                    >
                      <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => toggleSurpriseEnabled(surprise.id)}
                    title={
                      surprise.enabled
                        ? 'Überraschung deaktivieren'
                        : 'Überraschung aktivieren'
                    }
                    aria-label={
                      surprise.enabled
                        ? 'Überraschung deaktivieren'
                        : 'Überraschung aktivieren'
                    }
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#36473c] hover:bg-[#e6ece4]"
                  >
                    {surprise.enabled ? (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5 opacity-55" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => openEdit(surprise)}
                    title="Überraschung bearbeiten"
                    aria-label="Überraschung bearbeiten"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#2f5a3e] hover:bg-[#e6ece4]"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => deleteSurprise(surprise.id)}
                    title="Überraschung löschen"
                    aria-label="Überraschung löschen"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7c6158] hover:bg-[#f2e5e0]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
