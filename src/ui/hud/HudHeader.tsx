import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Camera,
  ChevronDown,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSnow,
  Eye,
  EyeOff,
  Map as MapIcon,
  Maximize,
  Moon,
  MoreHorizontal,
  RotateCcw,
  Sparkles,
  Sun,
  Sunset,
  User,
  Video,
} from 'lucide-react';
import { countReadyTasks } from '../../progression/tasksCatalog';
import { useGameStore } from '../../state/useGameStore';
import { getGardenArea } from '../../world/areasCatalog';
import { HudAreasPanel } from './HudAreasPanel';
import { HudAtmospherePanel } from './HudAtmospherePanel';
import { HudStatusChips } from './HudStatusChips';
import { useHudLayout } from '../responsiveLayout';

/** Kopfbereich: Marke, Bereichs-/Atmosphären-Panels und Schnellzugriffe (Karte, Buch, Foto, Kamera). */
export function HudHeader() {
  const [atmosphereOpen, setAtmosphereOpen] = useState(false);
  const [areasOpen, setAreasOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const { isPortraitCompact } = useHudLayout();
  // Schmales Hochformat: sekundäre Aktionen (Kamera, Reset, Vollbild,
  // Ausblenden) erst auf Wunsch – die Welt bleibt im Mittelpunkt,
  // statt dass acht Schaltflächen die ganze Breite belegen.
  const hudVisible = useGameStore((state) => state.hudVisible);
  const showSecondary = !isPortraitCompact || moreOpen || !hudVisible;
  const currentArea = useGameStore((state) => state.currentArea);
  const cameraMode = useGameStore((state) => state.cameraMode);
  const timeOfDay = useGameStore((state) => state.timeOfDay);
  const weatherMode = useGameStore((state) => state.weatherMode);
  const teleportMapOpen = useGameStore((state) => state.teleportMapOpen);
  const openTeleportMap = useGameStore((state) => state.openTeleportMap);
  const closeTeleportMap = useGameStore((state) => state.closeTeleportMap);
  const gardenSave = useGameStore((state) => state.gardenSave);
  const toggleHud = useGameStore((state) => state.toggleHud);
  const toggleCameraMode = useGameStore((state) => state.toggleCameraMode);
  const recenterCharacterCamera = useGameStore(
    (state) => state.recenterCharacterCamera,
  );
  const openPhotoMode = useGameStore((state) => state.openPhotoMode);
  const openJournal = useGameStore((state) => state.openJournal);
  const focusCameraPreset = useGameStore((state) => state.focusCameraPreset);
  const currentAreaDef = getGardenArea(currentArea);
  const AtmosphereIcon =
    weatherMode === 'thunderstorm'
      ? CloudLightning
      : weatherMode === 'foggy'
        ? CloudFog
        : weatherMode === 'cloudy'
          ? Cloud
          : weatherMode === 'light-rain'
            ? CloudDrizzle
            : weatherMode === 'rain' || weatherMode === 'heavy-rain'
              ? CloudRain
              : weatherMode === 'snow'
                ? CloudSnow
                : weatherMode === 'auto'
                  ? Sparkles
                  : timeOfDay === 'night'
                    ? Moon
                    : timeOfDay === 'golden'
                      ? Sunset
                      : Sun;
  const readyTasksCount = useMemo(
    () => countReadyTasks(gardenSave),
    [gardenSave],
  );
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      if (e.code === 'KeyM' && !e.repeat) {
        if (useGameStore.getState().teleportMapOpen) {
          closeTeleportMap();
        } else {
          setAtmosphereOpen(false);
          setAreasOpen(false);
          openTeleportMap();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openTeleportMap, closeTeleportMap]);
  return (
    <>
        {/* Top bar: Brand left + utility buttons right */}
        <header className="flex flex-col gap-2">
          <div className="flex items-start justify-between gap-2">
            <div
              className={`min-w-0 shrink rounded-2xl border border-[#26332b]/10 bg-[#f6f4ee]/92 px-2.5 py-1 shadow-sm transition-opacity duration-200 sm:px-3.5 sm:py-2 ${
                hudVisible
                  ? 'pointer-events-auto opacity-100'
                  : 'pointer-events-none opacity-0'
              }`}
            >
              <h1
                className={`font-display text-sm font-semibold tracking-tight text-[#1f2e24] sm:text-xl ${
                  isPortraitCompact ? 'sr-only' : ''
                }`}
              >
                A Garden for You
              </h1>
              <button
                type="button"
                onClick={() => {
                  setAtmosphereOpen(false);
                  setAreasOpen((open) => !open);
                }}
                aria-expanded={areasOpen}
                aria-label="Gartenbereiche öffnen"
                className="mt-0.5 flex min-h-[28px] min-w-0 max-w-full items-center gap-1 rounded-lg px-1 -ml-1 text-left text-[11px] font-medium text-[#3b5243] transition-colors hover:bg-[#e6ece4] sm:text-xs"
              >
                <span className="portrait:max-sm:hidden">Für Vanessa</span>
                <span aria-hidden="true" className="portrait:max-sm:hidden">·</span>
                <span className="truncate font-semibold text-[#2b5239]">
                  {currentAreaDef.shortName}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 shrink-0 transition-transform ${
                    areasOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>
            </div>

            <div
              className={`pointer-events-auto flex shrink-0 items-center justify-end gap-0.5 rounded-2xl border border-[#26332b]/10 bg-[#f6f4ee]/95 p-1 shadow-sm sm:max-w-none sm:gap-1 ${
                isPortraitCompact && !moreOpen
                  ? 'flex-nowrap'
                  : 'max-w-[62dvw] flex-wrap sm:max-w-none'
              }`}
            >
              {hudVisible && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setAreasOpen(false);
                      setAtmosphereOpen((open) => !open);
                    }}
                    aria-label="Tageszeit und Wetter"
                    title="Tageszeit & Wetter"
                    className={`flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl transition-colors sm:min-h-[44px] sm:min-w-[44px] ${
                      atmosphereOpen
                        ? 'bg-[#3b6b4c] text-white'
                        : 'text-[#26332b] hover:bg-[#e6ece4]'
                    }`}
                  >
                    <AtmosphereIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAtmosphereOpen(false);
                      setAreasOpen(false);
                      openTeleportMap();
                    }}
                    aria-label="Gartenkarte und Schnellreise öffnen"
                    title="Gartenkarte & Teleport (M)"
                    className={`flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-1.5 text-xs font-medium transition-colors active:scale-[0.98] sm:min-h-[44px] sm:min-w-[44px] sm:px-3 sm:text-sm ${
                      teleportMapOpen
                        ? 'bg-[#3b6b4c] text-white'
                        : 'text-[#26332b] hover:bg-[#e6ece4]'
                    }`}
                  >
                    <MapIcon className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">Karte</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAtmosphereOpen(false);
                      setAreasOpen(false);
                      openJournal(readyTasksCount > 0 ? 'tasks' : 'pouch');
                    }}
                    aria-label="Gartenbuch öffnen"
                    title="Gartenbuch"
                    className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-1.5 text-xs font-medium text-[#26332b] transition-colors hover:bg-[#e6ece4] active:scale-[0.98] sm:min-h-[44px] sm:min-w-[44px] sm:px-3 sm:text-sm"
                  >
                    <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">Buch</span>
                    {readyTasksCount > 0 && (
                      <span className="flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#3b6b4c] px-1 text-[10px] font-semibold text-white tabular-nums">
                        {readyTasksCount}
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAtmosphereOpen(false);
                      setAreasOpen(false);
                      openPhotoMode();
                    }}
                    aria-label="Fotomodus öffnen"
                    title="Fotomodus"
                    className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-1.5 text-xs font-medium text-[#26332b] transition-colors hover:bg-[#e6ece4] active:scale-[0.98] sm:min-h-[44px] sm:min-w-[44px] sm:px-3 sm:text-sm"
                  >
                    <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="hidden md:inline">Foto</span>
                  </button>

                  {isPortraitCompact && (
                    <button
                      type="button"
                      onClick={() => setMoreOpen((open) => !open)}
                      aria-expanded={moreOpen}
                      aria-label="Weitere Aktionen"
                      title="Weitere Aktionen"
                      className={`flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl transition-colors ${
                        moreOpen
                          ? 'bg-[#3b6b4c] text-white'
                          : 'text-[#26332b] hover:bg-[#e6ece4]'
                      }`}
                    >
                      <MoreHorizontal className="h-4 w-4 shrink-0" aria-hidden="true" />
                    </button>
                  )}

                  {showSecondary && (
                    <>
                  <button
                    type="button"
                    onClick={toggleCameraMode}
                    aria-label={
                      cameraMode === 'character'
                        ? 'Zur freien Kamera wechseln'
                        : 'Zur Spielfigur-Kamera wechseln'
                    }
                    title={
                      cameraMode === 'character'
                        ? 'Freie Kamera (V)'
                        : 'Spielfigur-Kamera (V)'
                    }
                    className={`flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-1.5 text-xs font-medium transition-colors sm:min-h-[44px] sm:min-w-[44px] sm:px-2.5 sm:text-sm ${
                      cameraMode === 'free'
                        ? 'bg-[#3b6b4c] text-white'
                        : 'text-[#26332b] hover:bg-[#e6ece4]'
                    }`}
                  >
                    {cameraMode === 'character' ? (
                      <User className="h-4 w-4 shrink-0" aria-hidden="true" />
                    ) : (
                      <Video className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    <span className="hidden md:inline">
                      {cameraMode === 'character' ? 'Figur' : 'Frei'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (cameraMode === 'character') {
                        recenterCharacterCamera();
                      } else {
                        focusCameraPreset('overview');
                      }
                    }}
                    aria-label="Kamera zurücksetzen"
                    title={
                      cameraMode === 'character'
                        ? 'Kamera hinter Figur ausrichten'
                        : 'Kamera zurücksetzen'
                    }
                    className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-[#26332b] transition-colors hover:bg-[#e6ece4] active:scale-[0.98] sm:min-h-[44px] sm:min-w-[44px]"
                  >
                    <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                  </button>
                    </>
                  )}
                </>
              )}

              {showSecondary && (
                <>
              <button
                type="button"
                onClick={async () => {
                  try {
                    if (!document.fullscreenElement) {
                      if (document.documentElement.requestFullscreen) {
                        await document.documentElement.requestFullscreen();
                      }
                      if (
                        window.innerWidth > window.innerHeight &&
                        'orientation' in screen &&
                        'lock' in
                          (
                            screen.orientation as unknown as {
                              lock: (mode: string) => Promise<void>;
                            }
                          )
                      ) {
                        await (
                          screen.orientation as unknown as {
                            lock: (mode: string) => Promise<void>;
                          }
                        ).lock('landscape');
                      }
                    } else if (document.exitFullscreen) {
                      await document.exitFullscreen();
                    }
                  } catch {
                    // Non-blocking
                  }
                }}
                aria-label="Vollbild"
                title="Vollbild"
                className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-[#26332b] transition-colors hover:bg-[#e6ece4] active:scale-[0.98] sm:min-h-[44px] sm:min-w-[44px]"
              >
                <Maximize className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setAtmosphereOpen(false);
                  setAreasOpen(false);
                  toggleHud();
                }}
                aria-label={hudVisible ? 'Oberfläche ausblenden' : 'Oberfläche einblenden'}
                title={hudVisible ? 'Ansicht frei' : 'Menü zeigen'}
                className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2 py-1.5 text-xs font-medium text-[#3b5243] transition-colors hover:bg-[#e6ece4] active:scale-[0.98] sm:min-h-[44px] sm:min-w-[44px] sm:px-2.5 sm:text-sm"
              >
                {hudVisible ? (
                  <EyeOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <>
                    <Eye className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Menü</span>
                  </>
                )}
              </button>
                </>
              )}
            </div>
          </div>
          {hudVisible && areasOpen && (
            <HudAreasPanel onClose={() => setAreasOpen(false)} />
          )}

          {hudVisible && atmosphereOpen && (
            <HudAtmospherePanel onClose={() => setAtmosphereOpen(false)} />
          )}

          <HudStatusChips />
        </header>
        </>
  );
}
