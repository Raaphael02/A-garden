import { useState } from 'react';
import { Camera, Download, Maximize2, Trash2, X } from 'lucide-react';
import { PHOTO_FILTER_MAP, type PhotoFilterId } from '../camera/photoCapture';
import { useGameStore } from '../state/useGameStore';
import type { PersonalPhotoAsset } from '../storage/personalContentSchema';
import { getGardenArea } from '../world/areasCatalog';

export function PhotoGalleryPanel() {
  const photos = useGameStore((s) => s.personalContent.keepsakePhotos);
  const deleteKeepsakePhoto = useGameStore((s) => s.deleteKeepsakePhoto);
  const openPhotoMode = useGameStore((s) => s.openPhotoMode);
  const [previewPhoto, setPreviewPhoto] = useState<PersonalPhotoAsset | null>(
    null,
  );

  const handleDownloadPhoto = (photo: PersonalPhotoAsset) => {
    const link = document.createElement('a');
    link.download = `a-garden-for-you-${photo.createdAt}.png`;
    link.href = photo.dataUrl;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-[#26332b]">
            Persönliche Gartengalerie
          </h3>
          <p className="mt-0.5 text-xs text-[#4a5d51]">
            Alle im Fotomodus aufgenommenen Erinnerungen bleiben dauerhaft erhalten.
          </p>
        </div>

        <button
          type="button"
          onClick={openPhotoMode}
          className="flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#3b6b4c] px-3.5 py-2 text-xs font-medium text-white shadow-sm transition-colors hover:bg-[#31593f]"
        >
          <Camera className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Neues Foto</span>
        </button>
      </div>

      {photos.length === 0 ? (
        <div className="rounded-2xl border border-[#26332b]/10 bg-[#fbfaf6] p-6 text-center">
          <p className="font-display text-base font-medium text-[#1f2e24]">
            Noch keine Fotos aufgenommen
          </p>
          <p className="mt-1 text-xs leading-relaxed text-[#4a5d51]">
            Öffne den Fotomodus, wähle Tageszeit, Filter und Blickwinkel und halte deine schönsten Gartenmomente hier fest.
          </p>
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {photos.map((photo) => {
            const areaName = photo.areaId
              ? getGardenArea(photo.areaId).shortName
              : 'Garten';
            const filterName =
              photo.filterId && photo.filterId !== 'normal'
                ? PHOTO_FILTER_MAP[photo.filterId as PhotoFilterId]?.label
                : null;
            const dateStr = new Date(photo.createdAt).toLocaleDateString(
              'de-DE',
              {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              },
            );

            return (
              <article
                key={photo.id}
                className="overflow-hidden rounded-2xl border border-[#26332b]/12 bg-[#fbfaf6]"
              >
                <button
                  type="button"
                  onClick={() => setPreviewPhoto(photo)}
                  className="group relative block aspect-video w-full overflow-hidden bg-[#dfe7df]"
                  aria-label="Foto groß anzeigen"
                >
                  <img
                    src={photo.dataUrl}
                    alt={photo.label ?? `Gartenfoto vom ${dateStr}`}
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                  <span className="absolute right-2 bottom-2 flex h-8 w-8 items-center justify-center rounded-lg bg-[#1f2e24]/75 text-white opacity-90">
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </span>
                </button>

                <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-[#1f2e24]">
                      {photo.label ?? areaName}
                    </p>
                    <p className="truncate text-[11px] text-[#5c6e62]">
                      {dateStr}
                      {filterName ? ` · ${filterName}` : ''}
                    </p>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => handleDownloadPhoto(photo)}
                      aria-label="Foto herunterladen"
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg border border-[#26332b]/12 bg-white text-[#2f5a3e] hover:bg-[#e6ece4]"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (previewPhoto?.id === photo.id) {
                          setPreviewPhoto(null);
                        }
                        deleteKeepsakePhoto(photo.id);
                      }}
                      aria-label="Foto löschen"
                      className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg text-[#7c6158] hover:bg-[#f2e5e0]"
                    >
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Lightbox Modal for full-size viewing */}
      {previewPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Fotoansicht"
          className="fixed inset-0 z-50 modal-safe-padding flex items-center justify-center bg-black/75"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="relative max-h-[90dvh] w-full max-w-4xl overflow-hidden rounded-2xl border border-white/15 bg-[#1b241e] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={previewPhoto.dataUrl}
              alt={previewPhoto.label ?? 'Gartenfoto'}
              className="max-h-[76dvh] w-full object-contain bg-black/40"
            />
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[#f6f4ee] px-4 py-3">
              <div className="text-xs text-[#26332b]">
                <span className="font-semibold">
                  {previewPhoto.label ??
                    (previewPhoto.areaId
                      ? getGardenArea(previewPhoto.areaId).name
                      : 'Mein Garten')}
                </span>
                <span className="mx-1.5 text-[#7c8c80]">·</span>
                <span className="text-[#4a5d51]">
                  {new Date(previewPhoto.createdAt).toLocaleString('de-DE', {
                    day: '2-digit',
                    month: 'long',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownloadPhoto(previewPhoto)}
                  className="flex min-h-[38px] items-center gap-1.5 rounded-xl bg-[#3b6b4c] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#31593f]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Herunterladen</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewPhoto(null)}
                  aria-label="Vorschau schließen"
                  className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-[#26332b]/15 bg-white text-[#26332b] hover:bg-[#e6ece4]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
