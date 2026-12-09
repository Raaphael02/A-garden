import { useState } from 'react';
import {
  BookOpen,
  ImageOff,
  MapPin,
  Sparkles,
  Sprout,
  X,
} from 'lucide-react';
import { getDecorationDefinition } from '../editor/decorationCatalog';
import { getPlantSpecies } from '../plants/plantCatalog';
import { getSurpriseCategoryLabel } from '../progression/surprisesHelpers';
import type { SurpriseRecord } from '../storage/personalContentSchema';
import { GARDEN_AREAS_MAP } from '../world/areasCatalog';

export function SurpriseDiscoveryCard({
  surprise,
  hasLinkedMoment,
  onOpenLinkedMoment,
  onClose,
}: {
  surprise: SurpriseRecord;
  hasLinkedMoment: boolean;
  onOpenLinkedMoment: () => void;
  onClose: () => void;
}) {
  const [imageError, setImageError] = useState(false);

  const areaLabel =
    GARDEN_AREAS_MAP[surprise.areaId]?.shortName ?? 'Garten';
  const rewardSpecies = surprise.rewardSpeciesId
    ? getPlantSpecies(surprise.rewardSpeciesId) ?? null
    : null;
  const rewardDecoration = surprise.rewardDecorationId
    ? getDecorationDefinition(surprise.rewardDecorationId) ?? null
    : null;

  return (
    <article className="pointer-events-auto relative z-30 flex w-[calc(100vw-1.75rem)] max-w-md landscape:max-h-[58vh] overflow-y-auto flex-col gap-3 rounded-2xl border border-[#c99b4d]/35 bg-[#fbf8f1] p-4 shadow-md">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#f3e6cb] text-[#8c6021]">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#6c6556]">
              <span>{getSurpriseCategoryLabel(surprise.category)}</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-0.5">
                <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{areaLabel}</span>
              </span>
            </div>
            <h2 className="mt-0.5 font-display text-base font-semibold text-[#1f2e24]">
              {surprise.title}
            </h2>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Überraschung schließen"
          className="flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center rounded-xl border border-[#c99b4d]/25 bg-white text-[#475b4e] shadow-sm hover:bg-[#ebe4d5] active:scale-95"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {surprise.imageDataUrl && (
        <div className="overflow-hidden rounded-xl border border-[#26332b]/10 bg-white">
          {imageError ? (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-[#6d746e]">
              <ImageOff className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Bild konnte nicht geladen werden</span>
            </div>
          ) : (
            <img
              src={surprise.imageDataUrl}
              alt={surprise.title}
              referrerPolicy="no-referrer"
              onError={() => setImageError(true)}
              className="max-h-56 w-full object-cover"
            />
          )}
        </div>
      )}

      {surprise.content && (
        <p className="whitespace-pre-wrap text-xs leading-relaxed text-[#34453a] sm:text-sm">
          {surprise.content}
        </p>
      )}

      {rewardSpecies && (
        <div className="flex items-center gap-2 rounded-xl border border-[#3b6b4c]/20 bg-[#eef4eb] px-3 py-2 text-xs text-[#2b5239]">
          <Sprout className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            In deinem Samenbeutel wartet nun <strong>{rewardSpecies.name}</strong>.
          </span>
        </div>
      )}

      {rewardDecoration && (
        <div className="flex items-center gap-2 rounded-xl border border-[#c99b4d]/25 bg-[#f7efe0] px-3 py-2 text-xs text-[#694c20]">
          <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Im Gestalten-Beutel wartet nun <strong>{rewardDecoration.name}</strong>.
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-0.5">
        {hasLinkedMoment && (
          <button
            type="button"
            onClick={onOpenLinkedMoment}
            className="flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border border-[#26332b]/15 bg-white px-3.5 py-2 text-xs font-medium text-[#2f5a3e] transition-colors hover:bg-[#e6ece4]"
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Verknüpften Moment öffnen</span>
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="flex min-h-[40px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-[#3b6b4c] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#31593f]"
        >
          <span>Schließen</span>
        </button>
      </div>
    </article>
  );
}
