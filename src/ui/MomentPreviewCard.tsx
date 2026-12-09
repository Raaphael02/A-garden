import { useState } from 'react';
import {
  BookOpen,
  Calendar,
  Compass,
  Feather,
  ImageOff,
  Lock,
  MapPin,
  RefreshCw,
  Sparkles,
  Sprout,
  Trees,
} from 'lucide-react';
import { getDecorationDefinition } from '../editor/decorationCatalog';
import { getPlantSpecies } from '../plants/plantCatalog';
import {
  formatCooldownDuration,
  getPresentationLabel,
} from '../progression/customMomentsHelpers';
import type {
  CustomMomentRecord,
  MomentPresentationStyle,
} from '../storage/personalContentSchema';
import { GARDEN_AREAS_MAP } from '../world/areasCatalog';

const STYLE_THEMES: Record<
  MomentPresentationStyle,
  {
    borderClass: string;
    bgClass: string;
    badgeBgClass: string;
    badgeTextClass: string;
    Icon: typeof Feather;
  }
> = {
  letter: {
    borderClass: 'border-[#c99b4d]/35',
    bgClass: 'bg-[#fbf8f1]',
    badgeBgClass: 'bg-[#f3e6cb]',
    badgeTextClass: 'text-[#8c6021]',
    Icon: Feather,
  },
  'book-page': {
    borderClass: 'border-[#a7997f]/35',
    bgClass: 'bg-[#faf6ea]',
    badgeBgClass: 'bg-[#ede5cf]',
    badgeTextClass: 'text-[#6c5b3e]',
    Icon: BookOpen,
  },
  'photo-frame': {
    borderClass: 'border-[#8a6a4b]/35',
    bgClass: 'bg-[#faf7f2]',
    badgeBgClass: 'bg-[#efe4d5]',
    badgeTextClass: 'text-[#6e4f35]',
    Icon: Compass,
  },
  'bottle-message': {
    borderClass: 'border-[#4d8c8b]/35',
    bgClass: 'bg-[#f3f9f8]',
    badgeBgClass: 'bg-[#d9eded]',
    badgeTextClass: 'text-[#2c6261]',
    Icon: Sparkles,
  },
  'stone-carving': {
    borderClass: 'border-[#7a847c]/35',
    bgClass: 'bg-[#f4f5f2]',
    badgeBgClass: 'bg-[#e3e6e0]',
    badgeTextClass: 'text-[#48534b]',
    Icon: Compass,
  },
  'tree-note': {
    borderClass: 'border-[#5a844f]/35',
    bgClass: 'bg-[#f4f8f1]',
    badgeBgClass: 'bg-[#e1ecd9]',
    badgeTextClass: 'text-[#395b32]',
    Icon: Trees,
  },
  'special-object': {
    borderClass: 'border-[#b98a3f]/35',
    bgClass: 'bg-[#fbf7ec]',
    badgeBgClass: 'bg-[#f2e5c2]',
    badgeTextClass: 'text-[#7b581e]',
    Icon: Sparkles,
  },
  'secret-note': {
    borderClass: 'border-[#736496]/35',
    bgClass: 'bg-[#f6f4fa]',
    badgeBgClass: 'bg-[#e6e1f2]',
    badgeTextClass: 'text-[#4e416e]',
    Icon: Lock,
  },
};

export function MomentPreviewCard({
  moment,
  compact = false,
}: {
  moment: CustomMomentRecord;
  compact?: boolean;
}) {
  const [imageError, setImageError] = useState(false);

  const styleKey = moment.presentation ?? 'letter';
  const theme = STYLE_THEMES[styleKey] ?? STYLE_THEMES.letter;
  const Icon = theme.Icon;

  const linkedPlant = moment.linkedSpeciesId
    ? getPlantSpecies(moment.linkedSpeciesId)
    : null;
  const linkedDeco = moment.linkedDecorationId
    ? getDecorationDefinition(moment.linkedDecorationId)
    : null;
  const areaLabel = moment.areaId ? GARDEN_AREAS_MAP[moment.areaId]?.shortName : null;

  return (
    <article
      className={`rounded-2xl border ${theme.borderClass} ${theme.bgClass} ${
        compact ? 'p-3.5' : 'p-4'
      } shadow-sm`}
    >
      <div className="flex items-start gap-2.5">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${theme.badgeBgClass} ${theme.badgeTextClass}`}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-[#6c6556]">
            <span>{getPresentationLabel(moment.presentation)}</span>
            {(moment.locationLabel || areaLabel) && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5">
                  <MapPin className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {moment.locationLabel || areaLabel}
                </span>
              </>
            )}
            {moment.dateLabel && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-0.5">
                  <Calendar className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {moment.dateLabel}
                </span>
              </>
            )}
          </div>
          <h4 className="mt-0.5 font-display text-base font-semibold text-[#1f2e24]">
            {moment.title}
          </h4>
        </div>
      </div>

      {moment.photoDataUrl && (
        <div className="mt-3 overflow-hidden rounded-xl border border-[#26332b]/10 bg-white">
          {imageError ? (
            <div className="flex items-center justify-center gap-2 py-6 text-xs text-[#6d746e]">
              <ImageOff className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Foto konnte nicht geladen werden</span>
            </div>
          ) : (
            <img
              src={moment.photoDataUrl}
              alt={moment.title}
              onError={() => setImageError(true)}
              className="max-h-56 w-full object-cover"
            />
          )}
        </div>
      )}

      {moment.quote && (
        <blockquote className="mt-3 border-l-2 border-[#c99b4d]/50 pl-3 font-display text-sm italic leading-relaxed text-[#463f33]">
          „{moment.quote}“
        </blockquote>
      )}

      {moment.story && (
        <p className="mt-2.5 whitespace-pre-wrap text-xs leading-relaxed text-[#34453a] sm:text-sm">
          {moment.story}
        </p>
      )}

      {(linkedPlant || linkedDeco || moment.secret || moment.repeatable) && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-[#4a5d51]">
          {linkedPlant && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-[#26332b]/10 bg-white/80 px-2 py-0.5">
              <Sprout className="h-3 w-3 text-[#3b6b4c]" aria-hidden="true" />
              <span>{linkedPlant.name}</span>
            </span>
          )}
          {linkedDeco && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-[#26332b]/10 bg-white/80 px-2 py-0.5">
              <span>{linkedDeco.name}</span>
            </span>
          )}
          {moment.repeatable && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-[#3b6b4c]/25 bg-[#eef5ec] px-2 py-0.5 text-[#2f5a3e]">
              <RefreshCw className="h-3 w-3" aria-hidden="true" />
              <span>
                {moment.cooldownSec && moment.cooldownSec > 0
                  ? `Wiederholbar (${formatCooldownDuration(moment.cooldownSec)})`
                  : 'Wiederholbar'}
              </span>
            </span>
          )}
          {moment.secret && (
            <span className="inline-flex items-center gap-1 rounded-lg border border-[#736496]/25 bg-[#f0ecf8] px-2 py-0.5 text-[#4e416e]">
              <Lock className="h-3 w-3" aria-hidden="true" />
              <span>Geheim</span>
            </span>
          )}
        </div>
      )}
    </article>
  );
}
