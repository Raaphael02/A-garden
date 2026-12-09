import { useRef, useState } from 'react';
import {
  Camera,
  Eye,
  EyeOff,
  Lock,
  LockOpen,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from 'lucide-react';
import { characterMotionState } from '../character/characterState';
import { DECORATION_LIST } from '../editor/decorationCatalog';
import { PLANT_SPECIES_LIST } from '../plants/plantCatalog';
import { GARDEN_MEMORIES } from '../progression/memoriesCatalog';
import {
  GARDEN_SPOT_PRESETS,
  MOMENT_PRESENTATION_OPTIONS,
  MOMENT_QUICK_TEMPLATES,
  MOMENT_UNLOCK_OPTIONS,
  formatCooldownDuration,
  getMomentCooldownRemainingSec,
  getMomentWorldPosition,
  getPresentationLabel,
  pickFreeSpotForArea,
  resolveSpotPosition,
  type MomentQuickTemplate,
} from '../progression/customMomentsHelpers';
import { useGameStore } from '../state/useGameStore';
import type {
  CustomMomentRecord,
  MomentPresentationStyle,
  MomentUnlockConditionType,
} from '../storage/personalContentSchema';
import type { AreaId } from '../storage/saveSchema';
import { readAndCompressPhotoFile } from '../utils/imageUpload';
import { GARDEN_AREAS_LIST } from '../world/areasCatalog';
import { TIME_OF_DAY_OPTIONS } from '../world/atmosphereCatalog';
import { MomentPreviewCard } from './MomentPreviewCard';

interface DraftMomentState {
  editingId?: string;
  title: string;
  quote: string;
  story: string;
  photoDataUrl?: string;
  dateLabel: string;
  locationLabel: string;
  linkedSpeciesId: string;
  linkedDecorationId: string;
  areaId: AreaId;
  gardenPosition?: [number, number, number];
  presentation: MomentPresentationStyle;
  unlockType: MomentUnlockConditionType;
  targetAreaId: AreaId;
  targetSpeciesId: string;
  targetCount: number;
  targetMemoryId: string;
  targetTimeOfDay: 'morning' | 'day' | 'golden' | 'night';
  secret: boolean;
  repeatable: boolean;
  cooldownSec: number;
  enabled: boolean;
}

function createEmptyDraft(
  targetArea: AreaId = 'first-meadow',
  existingMoments: ReadonlyArray<CustomMomentRecord> = [],
): DraftMomentState {
  const occupiedInArea: Array<[number, number]> = existingMoments
    .filter((m) => (m.areaId ?? 'first-meadow') === targetArea && m.gardenPosition)
    .map((m) => [m.gardenPosition![0], m.gardenPosition![2]]);

  const freePos = pickFreeSpotForArea(targetArea, occupiedInArea);
  return {
    title: '',
    quote: '',
    story: '',
    photoDataUrl: undefined,
    dateLabel: '',
    locationLabel: '',
    linkedSpeciesId: '',
    linkedDecorationId: '',
    areaId: targetArea,
    gardenPosition: freePos,
    presentation: 'letter',
    unlockType: 'always',
    targetAreaId: targetArea,
    targetSpeciesId: PLANT_SPECIES_LIST[0]?.id ?? 'meadow-daisy',
    targetCount: 4,
    targetMemoryId: GARDEN_MEMORIES[0]?.id ?? 'memory-bench',
    targetTimeOfDay: 'golden',
    secret: false,
    repeatable: false,
    cooldownSec: 0,
    enabled: true,
  };
}

function draftFromRecord(m: CustomMomentRecord): DraftMomentState {
  return {
    editingId: m.id,
    title: m.title,
    quote: m.quote ?? '',
    story: m.story ?? '',
    photoDataUrl: m.photoDataUrl,
    dateLabel: m.dateLabel ?? '',
    locationLabel: m.locationLabel ?? '',
    linkedSpeciesId: m.linkedSpeciesId ?? '',
    linkedDecorationId: m.linkedDecorationId ?? '',
    areaId: m.areaId ?? 'first-meadow',
    gardenPosition: m.gardenPosition,
    presentation: m.presentation ?? 'letter',
    unlockType: m.unlockCondition?.type ?? 'always',
    targetAreaId: m.unlockCondition?.targetAreaId ?? 'first-meadow',
    targetSpeciesId:
      m.unlockCondition?.targetSpeciesId ??
      PLANT_SPECIES_LIST[0]?.id ??
      'meadow-daisy',
    targetCount: m.unlockCondition?.targetCount ?? 4,
    targetMemoryId:
      m.unlockCondition?.targetMemoryId ??
      GARDEN_MEMORIES[0]?.id ??
      'memory-bench',
    targetTimeOfDay: m.unlockCondition?.targetTimeOfDay ?? 'golden',
    secret: Boolean(m.secret),
    repeatable: Boolean(m.repeatable),
    cooldownSec: m.cooldownSec ?? 0,
    enabled: m.enabled,
  };
}

function draftToRecordPreview(draft: DraftMomentState): CustomMomentRecord {
  const now = Date.now();
  return {
    id: draft.editingId ?? 'preview',
    title:
      draft.title.trim() ||
      `Moment vom ${new Date(now).toLocaleDateString('de-DE')}`,
    quote: draft.quote.trim() || undefined,
    story: draft.story.trim() || undefined,
    photoDataUrl: draft.photoDataUrl,
    dateLabel: draft.dateLabel.trim() || undefined,
    locationLabel: draft.locationLabel.trim() || undefined,
    linkedSpeciesId: draft.linkedSpeciesId || undefined,
    linkedDecorationId: draft.linkedDecorationId || undefined,
    areaId: draft.areaId,
    gardenPosition: draft.gardenPosition,
    presentation: draft.presentation,
    unlockCondition: {
      type: draft.unlockType,
      targetAreaId: draft.targetAreaId,
      targetSpeciesId: draft.targetSpeciesId,
      targetCount: draft.targetCount,
      targetMemoryId: draft.targetMemoryId,
      targetTimeOfDay: draft.targetTimeOfDay,
    },
    secret: draft.secret,
    repeatable: draft.repeatable,
    cooldownSec:
      draft.repeatable && draft.cooldownSec > 0
        ? Math.round(draft.cooldownSec)
        : undefined,
    enabled: draft.enabled,
    createdAt: now,
    updatedAt: now,
  };
}

export function MomentsEditorPanel() {
  const currentArea = useGameStore((state) => state.currentArea);
  const gardenSave = useGameStore((state) => state.gardenSave);
  const customMoments = useGameStore(
    (state) => state.personalContent.customMoments,
  );
  const upsertCustomMoment = useGameStore((state) => state.upsertCustomMoment);
  const deleteCustomMoment = useGameStore((state) => state.deleteCustomMoment);
  const toggleCustomMomentEnabled = useGameStore(
    (state) => state.toggleCustomMomentEnabled,
  );
  const toggleCustomMomentSecret = useGameStore(
    (state) => state.toggleCustomMomentSecret,
  );
  const openCustomMoment = useGameStore((state) => state.openCustomMoment);

  const [editorOpen, setEditorOpen] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [areaFilter, setAreaFilter] = useState<AreaId | 'all'>('all');
  const [draft, setDraft] = useState<DraftMomentState>(() => createEmptyDraft());
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [spotFeedback, setSpotFeedback] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const openCreateForm = () => {
    setDraft(createEmptyDraft(currentArea, customMoments));
    setPhotoError(null);
    setSpotFeedback(null);
    setShowPreview(false);
    setEditorOpen(true);
  };

  const openEditForm = (moment: CustomMomentRecord) => {
    setDraft(draftFromRecord(moment));
    setPhotoError(null);
    setSpotFeedback(null);
    setShowPreview(false);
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
      setDraft((prev) => ({ ...prev, photoDataUrl: compressed }));
    } catch (err) {
      setPhotoError(
        err instanceof Error
          ? err.message
          : 'Foto konnte nicht verarbeitet werden.',
      );
    } finally {
      setPhotoLoading(false);
    }
  };

  const handleUseCharacterPosition = () => {
    const areaId = characterMotionState.areaId;
    const pos: [number, number, number] = [
      Number(characterMotionState.x.toFixed(2)),
      Number(characterMotionState.y.toFixed(2)),
      Number(characterMotionState.z.toFixed(2)),
    ];
    setDraft((prev) => ({
      ...prev,
      areaId,
      gardenPosition: pos,
    }));
    setSpotFeedback(
      `Position übernommen (${pos[0]}, ${pos[2]}) in ${
        GARDEN_AREAS_LIST.find((a) => a.id === areaId)?.shortName ?? areaId
      }.`,
    );
  };

  const applyTemplate = (tpl: MomentQuickTemplate) => {
    const spot =
      GARDEN_SPOT_PRESETS.find((p) => p.id === tpl.spotId) ??
      GARDEN_SPOT_PRESETS[0];
    const pos = resolveSpotPosition(spot.areaId, spot.x, spot.z);
    setDraft((prev) => ({
      ...prev,
      title: tpl.title,
      quote: tpl.quote,
      story: tpl.story,
      locationLabel: tpl.locationLabel,
      presentation: tpl.presentation,
      unlockType: tpl.unlockType,
      targetTimeOfDay: tpl.targetTimeOfDay ?? prev.targetTimeOfDay,
      targetAreaId: spot.areaId,
      areaId: spot.areaId,
      gardenPosition: pos,
      secret: tpl.secret,
    }));
    setSpotFeedback(`Vorlage übernommen (${spot.label})`);
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    const previewRecord = draftToRecordPreview(draft);
    upsertCustomMoment({
      ...previewRecord,
      id: draft.editingId,
    });
    setEditorOpen(false);
    setShowPreview(false);
  };

  const areaCounts = GARDEN_AREAS_LIST.map((area) => ({
    area,
    count: customMoments.filter(
      (m) => (m.areaId ?? 'first-meadow') === area.id,
    ).length,
  })).filter((entry) => entry.count > 0);

  const visibleMoments =
    areaFilter === 'all'
      ? customMoments
      : customMoments.filter((m) => (m.areaId ?? 'first-meadow') === areaFilter);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#26332b]">
            Eigene „Momente“ verwalten
          </h3>
          <p className="mt-0.5 text-xs text-[#4a5d51]">
            Erstelle Briefe, Fotos, Zitate oder versteckte Botschaften. Alle Felder sind optional und überleben jeden Garten-Neustart.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateForm}
          className="flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-[#3b6b4c] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#31593f]"
        >
          <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Neuer Moment</span>
        </button>
      </div>

      {/* Create / Edit Form */}
      {editorOpen && (
        <form
          onSubmit={handleSubmit}
          className="space-y-3 rounded-2xl border border-[#3b6b4c]/25 bg-[#fbfaf6] p-4 shadow-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="font-display text-base font-semibold text-[#1f2e24]">
              {draft.editingId ? 'Moment bearbeiten' : 'Neuen Moment anlegen'}
            </h4>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowPreview((p) => !p)}
                className={`flex min-h-[34px] items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  showPreview
                    ? 'border-[#3b6b4c] bg-[#3b6b4c] text-white'
                    : 'border-[#26332b]/15 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                }`}
              >
                <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Vorschau</span>
              </button>
              <button
                type="button"
                onClick={() => setEditorOpen(false)}
                aria-label="Editor schließen"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-[#475b4e] hover:bg-[#e6ece4]"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          {!draft.editingId && (
            <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-[#26332b]/10 bg-white px-3 py-2">
              <span className="text-[11px] font-medium text-[#556b5d]">
                Vorlage einfügen:
              </span>
              {MOMENT_QUICK_TEMPLATES.map((tpl) => (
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

          {showPreview && (
            <div className="rounded-2xl border border-[#26332b]/10 bg-[#efece2] p-3">
              <p className="mb-2 text-[11px] font-medium text-[#5c6b60]">
                Live-Vorschau im Spiel:
              </p>
              <MomentPreviewCard moment={draftToRecordPreview(draft)} compact />
            </div>
          )}

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <label className="block space-y-1 sm:col-span-2">
              <span className="text-[11px] font-medium text-[#4a5d51]">
                Titel (optional – wird sonst automatisch erzeugt)
              </span>
              <input
                type="text"
                value={draft.title}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, title: e.target.value }))
                }
                placeholder="z. B. Unser Sommerabend am See"
                maxLength={80}
                className="w-full rounded-xl border border-[#26332b]/12 bg-white px-3 py-2 text-xs text-[#1f2e24] focus:border-[#3b6b4c] focus:outline-none sm:text-sm"
              />
            </label>

            <label className="block space-y-1 sm:col-span-2">
              <span className="text-[11px] font-medium text-[#4a5d51]">
                Zitat (optional)
              </span>
              <input
                type="text"
                value={draft.quote}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, quote: e.target.value }))
                }
                placeholder="Ein kurzer Satz oder Gedanke..."
                maxLength={220}
                className="w-full rounded-xl border border-[#26332b]/12 bg-white px-3 py-2 text-xs text-[#1f2e24] focus:border-[#3b6b4c] focus:outline-none sm:text-sm"
              />
            </label>

            <label className="block space-y-1 sm:col-span-2">
              <span className="text-[11px] font-medium text-[#4a5d51]">
                Beschreibung oder kleine Geschichte (optional)
              </span>
              <textarea
                value={draft.story}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, story: e.target.value }))
                }
                rows={3}
                maxLength={1200}
                placeholder="Erzähle eine Erinnerung oder hinterlasse liebevolle Worte..."
                className="w-full resize-y rounded-xl border border-[#26332b]/12 bg-white px-3 py-2 text-xs text-[#1f2e24] focus:border-[#3b6b4c] focus:outline-none sm:text-sm"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#4a5d51]">
                Datum (optional)
              </span>
              <input
                type="text"
                value={draft.dateLabel}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, dateLabel: e.target.value }))
                }
                placeholder="z. B. 14. Juli 2024"
                maxLength={40}
                className="w-full rounded-xl border border-[#26332b]/12 bg-white px-3 py-2 text-xs text-[#1f2e24] focus:border-[#3b6b4c] focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#4a5d51]">
                Ortsname (optional)
              </span>
              <input
                type="text"
                value={draft.locationLabel}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    locationLabel: e.target.value,
                  }))
                }
                placeholder="z. B. Bank unter der Eiche"
                maxLength={50}
                className="w-full rounded-xl border border-[#26332b]/12 bg-white px-3 py-2 text-xs text-[#1f2e24] focus:border-[#3b6b4c] focus:outline-none"
              />
            </label>
          </div>

          {/* Optional Photo Upload */}
          <div className="space-y-2 rounded-xl border border-[#26332b]/10 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#26332b]">
                Foto (optional)
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={photoLoading}
                  onClick={() => photoInputRef.current?.click()}
                  className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#3b6b4c]/30 bg-[#f5f8f4] px-2.5 py-1 text-xs font-medium text-[#2f5a3e] hover:bg-[#e6ece4]"
                >
                  <Camera className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {photoLoading
                      ? 'Wird geladen...'
                      : draft.photoDataUrl
                        ? 'Anderes Foto'
                        : 'Foto wählen'}
                  </span>
                </button>
                {draft.photoDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({ ...prev, photoDataUrl: undefined }))
                    }
                    className="min-h-[34px] rounded-lg border border-[#26332b]/12 px-2.5 py-1 text-xs text-[#6c483d] hover:bg-[#f2e5e0]"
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
              <p className="text-xs text-[#8f3f33]">{photoError}</p>
            )}

            {draft.photoDataUrl && (
              <img
                src={draft.photoDataUrl}
                alt="Ausgewähltes Moment-Foto"
                className="max-h-36 w-full rounded-lg object-cover"
              />
            )}
          </div>

          {/* Presentation, Plant & Item Links */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#4a5d51]">
                Darstellung
              </span>
              <select
                value={draft.presentation}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    presentation: e.target.value as MomentPresentationStyle,
                  }))
                }
                className="w-full rounded-xl border border-[#26332b]/12 bg-white px-2.5 py-2 text-xs text-[#1f2e24]"
              >
                {MOMENT_PRESENTATION_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#4a5d51]">
                Zugehörige Blume (optional)
              </span>
              <select
                value={draft.linkedSpeciesId}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    linkedSpeciesId: e.target.value,
                  }))
                }
                className="w-full rounded-xl border border-[#26332b]/12 bg-white px-2.5 py-2 text-xs text-[#1f2e24]"
              >
                <option value="">Keine</option>
                {PLANT_SPECIES_LIST.map((sp) => (
                  <option key={sp.id} value={sp.id}>
                    {sp.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-[11px] font-medium text-[#4a5d51]">
                Gegenstand (optional)
              </span>
              <select
                value={draft.linkedDecorationId}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    linkedDecorationId: e.target.value,
                  }))
                }
                className="w-full rounded-xl border border-[#26332b]/12 bg-white px-2.5 py-2 text-xs text-[#1f2e24]"
              >
                <option value="">Keiner</option>
                {DECORATION_LIST.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Garden Placement */}
          <div className="space-y-2 rounded-xl border border-[#26332b]/10 bg-white p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#26332b]">
                Fundort im Garten
              </span>
              <button
                type="button"
                onClick={handleUseCharacterPosition}
                className="flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[#3b6b4c]/30 bg-[#f5f8f4] px-2.5 py-1 text-xs font-medium text-[#2f5a3e] hover:bg-[#e6ece4]"
              >
                <MapPin className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Position der Spielfigur übernehmen</span>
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
                      gardenPosition: pos,
                      locationLabel: prev.locationLabel || preset.label,
                    }));
                    setSpotFeedback(`Ort gewählt: ${preset.label}`);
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
            {draft.gardenPosition && (
              <p className="text-[11px] text-[#5b6a5f] tabular-nums">
                Bereich:{' '}
                {GARDEN_AREAS_LIST.find((a) => a.id === draft.areaId)?.name ??
                  draft.areaId}{' '}
                · Koordinate ({draft.gardenPosition[0]}, {draft.gardenPosition[2]})
              </p>
            )}
          </div>

          {/* Unlock Condition & Flags */}
          <div className="space-y-2.5 rounded-xl border border-[#26332b]/10 bg-white p-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#26332b]">
                Freischaltbedingung
              </span>
              <select
                value={draft.unlockType}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    unlockType: e.target.value as MomentUnlockConditionType,
                  }))
                }
                className="w-full rounded-xl border border-[#26332b]/12 bg-[#fbfaf6] px-2.5 py-2 text-xs text-[#1f2e24]"
              >
                {MOMENT_UNLOCK_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            {draft.unlockType === 'visit-area' && (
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

            {draft.unlockType === 'plant-count' && (
              <label className="flex items-center gap-2 text-xs text-[#36473c]">
                <span>Mindestanzahl Blumen im Garten:</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={draft.targetCount}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      targetCount: Math.max(1, Number(e.target.value) || 1),
                    }))
                  }
                  className="w-20 rounded-lg border border-[#26332b]/15 px-2 py-1 text-xs tabular-nums"
                />
              </label>
            )}

            {draft.unlockType === 'bloom-species' && (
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
                    Blühende Art: {sp.name}
                  </option>
                ))}
              </select>
            )}

            {draft.unlockType === 'unlock-memory' && (
              <select
                value={draft.targetMemoryId}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    targetMemoryId: e.target.value,
                  }))
                }
                className="w-full rounded-xl border border-[#26332b]/12 bg-[#fbfaf6] px-2.5 py-2 text-xs text-[#1f2e24]"
              >
                {GARDEN_MEMORIES.map((m) => (
                  <option key={m.id} value={m.id}>
                    Erinnerung: {m.title}
                  </option>
                ))}
                {customMoments
                  .filter((m) => m.id !== draft.editingId)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      Eigener Moment: {m.title}
                    </option>
                  ))}
              </select>
            )}

            {draft.unlockType === 'time-of-day' && (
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

            {draft.unlockType === 'rainy-day' && (
              <p className="text-[11px] text-[#4a5d51]">
                Wird sichtbar, sobald im Garten sanfter Regen eingestellt oder aktiv ist.
              </p>
            )}

            {draft.unlockType === 'workbench-craft' && (
              <p className="text-[11px] text-[#4a5d51]">
                Wird sichtbar, sobald an der floralen Werkbank ein Strauß oder Andenken gefertigt wurde.
              </p>
            )}

            <div className="flex flex-wrap gap-4 pt-1">
              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#26332b]">
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, enabled: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[#3b6b4c]"
                />
                <span>Im Garten aktiv</span>
              </label>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-[#26332b]">
                <input
                  type="checkbox"
                  checked={draft.secret}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, secret: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[#3b6b4c]"
                />
                <span>Als geheim markieren</span>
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
              {draft.editingId ? 'Änderungen speichern' : 'Moment speichern'}
            </button>
          </div>
        </form>
      )}

      {/* List of Created Moments */}
      {customMoments.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[#26332b]/15 bg-[#fbfaf6] px-4 py-4 text-center text-xs text-[#556b5d]">
          Noch keine eigenen Momente angelegt. Klicke oben auf „Neuer Moment“, um einen Brief, ein Foto oder ein Zitat im Garten zu verstecken.
        </div>
      ) : (
        <div className="space-y-2">
          {areaCounts.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 pb-1">
              <button
                type="button"
                onClick={() => setAreaFilter('all')}
                className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  areaFilter === 'all'
                    ? 'bg-[#3b6b4c] text-white'
                    : 'border border-[#26332b]/12 bg-[#fbfaf6] text-[#36473c] hover:bg-[#e6ece4]'
                }`}
              >
                Alle ({customMoments.length})
              </button>
              {areaCounts.map(({ area, count }) => (
                <button
                  key={area.id}
                  type="button"
                  onClick={() => setAreaFilter(area.id)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-medium transition-colors ${
                    areaFilter === area.id
                      ? 'bg-[#3b6b4c] text-white'
                      : 'border border-[#26332b]/12 bg-[#fbfaf6] text-[#36473c] hover:bg-[#e6ece4]'
                  }`}
                >
                  {area.shortName} ({count})
                </button>
              ))}
            </div>
          )}

          {visibleMoments.map((moment) => {
            const cooldownRem = getMomentCooldownRemainingSec(moment, gardenSave);
            const resolvedPos = getMomentWorldPosition(
              moment,
              gardenSave.plants,
              customMoments,
            );
            return (
            <div
              key={moment.id}
              className={`rounded-2xl border p-3.5 transition-opacity ${
                moment.enabled
                  ? 'border-[#26332b]/10 bg-[#fbfaf6]'
                  : 'border-[#26332b]/10 bg-[#f1efe8] opacity-70'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#6d7c71]">
                    <span>{getPresentationLabel(moment.presentation)}</span>
                    {moment.areaId && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {GARDEN_AREAS_LIST.find((a) => a.id === moment.areaId)
                            ?.shortName ?? moment.areaId}
                        </span>
                      </>
                    )}
                    <span className="tabular-nums text-[10px] text-[#7c8a80]">
                      ({resolvedPos[0]}, {resolvedPos[2]})
                    </span>
                    {moment.repeatable && (
                      <span className="inline-flex items-center gap-0.5 rounded-md bg-[#e7efe5] px-1.5 py-0.5 text-[10px] font-medium text-[#2f5a3e]">
                        <RefreshCw className="h-2.5 w-2.5" aria-hidden="true" />
                        {moment.cooldownSec && moment.cooldownSec > 0
                          ? cooldownRem > 0
                            ? `Ruht ${formatCooldownDuration(cooldownRem)}`
                            : formatCooldownDuration(moment.cooldownSec)
                          : 'Wiederholbar'}
                      </span>
                    )}
                    {moment.secret && (
                      <span className="rounded-md bg-[#ebe6f5] px-1.5 py-0.5 text-[10px] font-medium text-[#4e416e]">
                        Geheim
                      </span>
                    )}
                    {!moment.enabled && (
                      <span className="rounded-md bg-[#e4e1d7] px-1.5 py-0.5 text-[10px] font-medium text-[#5c594f]">
                        Deaktiviert
                      </span>
                    )}
                  </div>
                  <h4 className="mt-0.5 truncate font-display text-sm font-semibold text-[#1f2e24]">
                    {moment.title}
                  </h4>
                  {(moment.quote || moment.story) && (
                    <p className="mt-0.5 line-clamp-2 text-xs text-[#4a5d51]">
                      {moment.quote ? `„${moment.quote}“` : moment.story}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  {moment.enabled && (
                    <button
                      type="button"
                      onClick={() => openCustomMoment(moment.id, true)}
                      title="Im Garten ansehen"
                      aria-label="Im Garten ansehen"
                      className="flex h-8 items-center gap-1 rounded-lg border border-[#3b6b4c]/25 bg-white px-2 text-[11px] font-medium text-[#2f5a3e] hover:bg-[#e6ece4]"
                    >
                      <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                      <span className="hidden sm:inline">Zeigen</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => toggleCustomMomentSecret(moment.id)}
                    title={moment.secret ? 'Nicht mehr geheim' : 'Als geheim markieren'}
                    aria-label={moment.secret ? 'Geheimstatus entfernen' : 'Als geheim markieren'}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#4e416e] hover:bg-[#ebe6f5]"
                  >
                    {moment.secret ? (
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <LockOpen className="h-3.5 w-3.5 opacity-55" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleCustomMomentEnabled(moment.id)}
                    title={moment.enabled ? 'Moment deaktivieren' : 'Moment aktivieren'}
                    aria-label={moment.enabled ? 'Moment deaktivieren' : 'Moment aktivieren'}
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#36473c] hover:bg-[#e6ece4]"
                  >
                    {moment.enabled ? (
                      <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <EyeOff className="h-3.5 w-3.5 opacity-55" aria-hidden="true" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditForm(moment)}
                    title="Moment bearbeiten"
                    aria-label="Moment bearbeiten"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#2f5a3e] hover:bg-[#e6ece4]"
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => deleteCustomMoment(moment.id)}
                    title="Moment löschen"
                    aria-label="Moment löschen"
                    className="flex h-8 w-8 items-center justify-center rounded-lg text-[#7c6158] hover:bg-[#f2e5e0]"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
