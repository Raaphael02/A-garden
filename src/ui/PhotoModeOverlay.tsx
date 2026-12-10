import { useState } from 'react';
import { Camera, Download, Image as ImageIcon, X } from 'lucide-react';
import {
  PHOTO_FILTER_LIST,
  PHOTO_PET_POSE_OPTIONS,
  captureScenePhoto,
  renderFilteredCanvasSnapshotSet,
  type PhotoFilterId,
  type PhotoPetPoseId,
} from '../camera/photoCapture';
import { useGameStore } from '../state/useGameStore';
import {
  TIME_OF_DAY_OPTIONS,
  WEATHER_OPTIONS,
  type TimeOfDayMode,
  type WeatherMode,
} from '../world/atmosphereCatalog';
import { getGardenArea } from '../world/areasCatalog';

export type { PhotoFilterId, PhotoPetPoseId };

export function PhotoModeOverlay() {
  const photoModeActive = useGameStore((state) => state.photoModeActive);
  const photoFilter = useGameStore((state) => state.photoFilter);
  const photoZoom = useGameStore((state) => state.photoZoom);
  const photoTimeOverride = useGameStore((state) => state.photoTimeOverride);
  const photoWeatherOverride = useGameStore(
    (state) => state.photoWeatherOverride,
  );
  const photoPetPose = useGameStore((state) => state.photoPetPose);
  const currentArea = useGameStore((state) => state.currentArea);
  const photoCount = useGameStore(
    (state) => state.personalContent.keepsakePhotos.length,
  );

  const closePhotoMode = useGameStore((state) => state.closePhotoMode);
  const setPhotoFilter = useGameStore((state) => state.setPhotoFilter);
  const setPhotoZoom = useGameStore((state) => state.setPhotoZoom);
  const setPhotoTimeOverride = useGameStore(
    (state) => state.setPhotoTimeOverride,
  );
  const setPhotoWeatherOverride = useGameStore(
    (state) => state.setPhotoWeatherOverride,
  );
  const setPhotoPetPose = useGameStore((state) => state.setPhotoPetPose);
  const saveKeepsakePhoto = useGameStore((state) => state.saveKeepsakePhoto);
  const openJournal = useGameStore((state) => state.openJournal);
  const setActionFeedback = useGameStore((state) => state.setActionFeedback);

  const [capturing, setCapturing] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);

  const captureAndSave = async (alsoDownload: boolean) => {
    if (capturing) return;
    setCapturing(true);
    setControlsVisible(false);

    await new Promise((resolve) => window.setTimeout(resolve, 60));

    try {
      let captured = captureScenePhoto(photoFilter);
      if (!captured) {
        const canvasEl = document.querySelector('canvas');
        if (!canvasEl) {
          throw new Error('Canvas not found');
        }
        captured = renderFilteredCanvasSnapshotSet(canvasEl, photoFilter);
      }

      const areaName = getGardenArea(currentArea).shortName;
      saveKeepsakePhoto(captured.galleryUrl, areaName, currentArea, photoFilter);

      if (alsoDownload) {
        const link = document.createElement('a');
        link.download = `a-garden-for-you-${Date.now()}.png`;
        link.href = captured.downloadUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setActionFeedback('Foto in Galerie & als PNG gespeichert!');
      }
    } catch {
      setActionFeedback('Foto konnte nicht aufgenommen werden.');
    } finally {
      setCapturing(false);
      setControlsVisible(true);
    }
  };

  if (!photoModeActive) return null;

  return (
    <div className="pointer-events-none fixed inset-0 z-30 garden-hud-shell flex flex-col justify-between select-none">
      {/* Top Bar: Title + Gallery shortcut + Exit */}
      <header className="flex items-center justify-between gap-3">
        <div
          className={`pointer-events-auto flex items-center gap-2.5 rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/95 px-4 py-2 shadow-md transition-opacity ${
            controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <Camera className="h-5 w-5 text-[#3b6b4c]" aria-hidden="true" />
          <div>
            <h2 className="font-display text-sm font-semibold text-[#1f2e24]">
              Fotomodus
            </h2>
            <p className="text-[11px] text-[#4a5d51]">
              Maus/Touch: Drehen &amp; Zoom · WASD / Q-E: Position &amp; Höhe
            </p>
          </div>
        </div>

        <div
          className={`pointer-events-auto flex items-center gap-2 transition-opacity ${
            controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          <button
            type="button"
            onClick={() => {
              closePhotoMode();
              openJournal('memories', 'gallery');
            }}
            className="flex min-h-[44px] items-center gap-1.5 rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/95 px-3.5 py-2 text-xs font-medium text-[#26332b] shadow-md hover:bg-[#e6ece4]"
          >
            <ImageIcon className="h-4 w-4 text-[#3b6b4c]" aria-hidden="true" />
            <span>Galerie ({photoCount})</span>
          </button>

          <button
            type="button"
            onClick={closePhotoMode}
            aria-label="Fotomodus schließen"
            className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/95 text-[#26332b] shadow-md hover:bg-[#e6ece4]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Center Cinematic Viewfinder Frame */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-6 sm:inset-8 rounded-3xl border border-white/25 shadow-[inset_0_0_60px_rgba(0,0,0,0.16)]"
      />

      {/* Bottom Photo Controls Dock */}
      <div className="flex flex-col items-center gap-3 pb-[env(safe-area-inset-bottom)]">
        <div
          className={`pointer-events-auto flex w-full max-w-xl flex-col gap-2.5 rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee]/95 p-3.5 sm:p-4 shadow-lg transition-opacity ${
            controlsVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        >
          {/* Filter Buttons */}
          <div>
            <p className="text-[11px] font-semibold text-[#4a5d51]">
              Lichtstimmung &amp; Filter
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {PHOTO_FILTER_LIST.map((f) => {
                const active = photoFilter === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPhotoFilter(f.id)}
                    className={`min-h-[34px] rounded-xl px-2.5 py-1 text-xs font-medium transition-colors ${
                      active
                        ? 'bg-[#3b6b4c] text-white shadow-sm'
                        : 'border border-[#26332b]/12 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                    }`}
                  >
                    {f.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Time & Weather Override */}
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-semibold text-[#4a5d51]">
                Tageszeit
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setPhotoTimeOverride(null)}
                  className={`min-h-[32px] rounded-xl px-2 py-1 text-[11px] font-medium transition-colors ${
                    photoTimeOverride === null
                      ? 'bg-[#3b6b4c] text-white shadow-sm'
                      : 'border border-[#26332b]/12 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                  }`}
                >
                  Live
                </button>
                {TIME_OF_DAY_OPTIONS.filter((o) => o.id !== 'auto').map(
                  (opt) => {
                    const active = photoTimeOverride === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setPhotoTimeOverride(opt.id as TimeOfDayMode)
                        }
                        className={`min-h-[32px] rounded-xl px-2 py-1 text-[11px] font-medium transition-colors ${
                          active
                            ? 'bg-[#3b6b4c] text-white shadow-sm'
                            : 'border border-[#26332b]/12 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  },
                )}
              </div>
            </div>

            <div>
              <p className="text-[11px] font-semibold text-[#4a5d51]">Wetter</p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => setPhotoWeatherOverride(null)}
                  className={`min-h-[32px] rounded-xl px-2 py-1 text-[11px] font-medium transition-colors ${
                    photoWeatherOverride === null
                      ? 'bg-[#3b6b4c] text-white shadow-sm'
                      : 'border border-[#26332b]/12 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                  }`}
                >
                  Live
                </button>
                {WEATHER_OPTIONS.map((opt) => {
                  const active = photoWeatherOverride === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() =>
                        setPhotoWeatherOverride(opt.id as WeatherMode)
                      }
                      className={`min-h-[32px] rounded-xl px-2 py-1 text-[11px] font-medium transition-colors ${
                        active
                          ? 'bg-[#3b6b4c] text-white shadow-sm'
                          : 'border border-[#26332b]/12 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                      }`}
                      title={opt.label}
                    >
                      {opt.shortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Pet Pose Controls */}
          <div>
            <p className="text-[11px] font-semibold text-[#4a5d51]">Tierpose</p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {PHOTO_PET_POSE_OPTIONS.map((pose) => {
                const active = photoPetPose === pose.id;
                return (
                  <button
                    key={pose.id}
                    type="button"
                    onClick={() => setPhotoPetPose(pose.id)}
                    className={`min-h-[32px] rounded-xl px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-[#3b6b4c] text-white shadow-sm'
                        : 'border border-[#26332b]/12 bg-white text-[#26332b] hover:bg-[#e6ece4]'
                    }`}
                  >
                    {pose.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Zoom Slider */}
          <div className="flex items-center gap-3">
            <span className="shrink-0 text-xs font-semibold text-[#4a5d51]">
              Zoom / Brennweite
            </span>
            <input
              type="range"
              min={0.7}
              max={1.6}
              step={0.05}
              value={photoZoom}
              onChange={(e) => setPhotoZoom(Number.parseFloat(e.target.value))}
              className="h-1.5 flex-1 cursor-pointer accent-[#3b6b4c]"
            />
            <span className="w-10 shrink-0 text-right font-mono text-xs tabular-nums text-[#5c6e62]">
              {Math.round(photoZoom * 100)}%
            </span>
          </div>

          {/* Action Row */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => setControlsVisible(false)}
              className="min-h-[40px] rounded-xl border border-[#26332b]/12 bg-white px-3 py-2 text-xs font-medium text-[#2f5a3e] hover:bg-[#e6ece4]"
            >
              Menü ausblenden
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={capturing}
                onClick={() => captureAndSave(true)}
                aria-label="Foto zusätzlich als PNG herunterladen"
                title="In Galerie speichern & als PNG laden"
                className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#26332b]/15 bg-white px-3.5 py-2 text-xs font-medium text-[#26332b] hover:bg-[#e6ece4] disabled:opacity-60"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>PNG laden</span>
              </button>

              <button
                type="button"
                disabled={capturing}
                onClick={() => captureAndSave(false)}
                className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#3b6b4c] px-4 py-2.5 text-sm font-medium text-white shadow-md transition-colors hover:bg-[#31593f] disabled:opacity-60"
              >
                <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{capturing ? 'Wird gespeichert…' : 'Foto aufnehmen'}</span>
              </button>
            </div>
          </div>
        </div>

        {!controlsVisible && (
          <button
            type="button"
            onClick={() => setControlsVisible(true)}
            className="pointer-events-auto min-h-[44px] rounded-2xl border border-white/30 bg-[#1f2e24]/85 px-5 py-2.5 text-xs font-medium text-white shadow-lg transition-colors hover:bg-[#1f2e24]"
          >
            Menü anzeigen
          </button>
        )}
      </div>
    </div>
  );
}
