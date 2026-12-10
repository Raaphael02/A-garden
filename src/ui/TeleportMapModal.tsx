import { useEffect } from 'react';
import { Check, Compass, Lock, MapPin, Navigation, Sparkles, X } from 'lucide-react';
import { useGameStore } from '../state/useGameStore';
import {
  evaluateAreaUnlock,
  GARDEN_AREAS_MAP,
  getGardenArea,
} from '../world/areasCatalog';
import {
  getWaypointsForArea,
  WORLD_MAP_EDGES,
  WORLD_MAP_NODES,
} from '../world/teleportCatalog';

export function TeleportMapModal() {
  const teleportMapOpen = useGameStore((s) => s.teleportMapOpen);
  const teleportSelectedArea = useGameStore((s) => s.teleportSelectedArea);
  const currentArea = useGameStore((s) => s.currentArea);
  const gardenSave = useGameStore((s) => s.gardenSave);
  const closeTeleportMap = useGameStore((s) => s.closeTeleportMap);
  const setTeleportSelectedArea = useGameStore((s) => s.setTeleportSelectedArea);
  const teleportToWaypoint = useGameStore((s) => s.teleportToWaypoint);
  const unlockArea = useGameStore((s) => s.unlockArea);

  useEffect(() => {
    if (!teleportMapOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Escape') {
        closeTeleportMap();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [teleportMapOpen, closeTeleportMap]);

  if (!teleportMapOpen) return null;

  const selectedAreaDef = getGardenArea(teleportSelectedArea);
  const isSelectedUnlocked = gardenSave.unlockedAreas.includes(teleportSelectedArea);
  const isSelectedVisited =
    gardenSave.visitedAreaIds?.includes(teleportSelectedArea) ??
    teleportSelectedArea === 'first-meadow';
  const unlockEval = evaluateAreaUnlock(selectedAreaDef, gardenSave);
  const waypoints = getWaypointsForArea(teleportSelectedArea);
  const areaPlantCount = gardenSave.plants.filter(
    (p) => p.areaId === teleportSelectedArea,
  ).length;

  const nodeMap = new Map(WORLD_MAP_NODES.map((n) => [n.areaId, n]));

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Gartenkarte und Schnellreise"
      className="fixed inset-0 z-40 modal-safe-padding flex items-center justify-center bg-[#1b2820]/45"
      onClick={closeTeleportMap}
    >
      <div
        className="flex max-h-[92dvh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[#26332b]/15 bg-[#f6f4ee] text-[#1f2e24] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[#26332b]/10 bg-[#efeadd] px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-2.5">
            <Compass className="h-5 w-5 text-[#3b6b4c]" aria-hidden="true" />
            <div>
              <h2 className="font-display text-base font-semibold text-[#1f2e24] sm:text-lg">
                Gartenkarte & Wegsteine
              </h2>
              <p className="text-[11px] text-[#4a5d51]">
                Wähle ein entdecktes Gebiet oder einen besonderen Ort für eine sanfte Schnellreise.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeTeleportMap}
            aria-label="Karte schließen"
            className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl text-[#3b5243] transition-colors hover:bg-[#e1e9de]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Landscape 2-Column Content */}
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-3 overflow-y-auto p-3 sm:grid-cols-[1.2fr_1fr] sm:gap-4 sm:p-4">
          {/* Left: Illustrated Interactive World Map */}
          <div className="relative flex min-h-[240px] flex-col justify-between overflow-hidden rounded-xl border border-[#26332b]/10 bg-[#e9efe3] p-3">
            <div className="relative flex-1 min-h-[210px] w-full">
              {/* Soft organic background hill contours */}
              <svg
                viewBox="0 0 100 100"
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full"
                aria-hidden="true"
              >
                <ellipse cx="42" cy="66" rx="20" ry="14" fill="#dce7d2" opacity="0.7" />
                <ellipse cx="36" cy="35" rx="16" ry="13" fill="#d3e1c9" opacity="0.7" />
                <ellipse cx="68" cy="54" rx="15" ry="12" fill="#e2e9c7" opacity="0.68" />
                <ellipse cx="68" cy="28" rx="15" ry="11" fill="#cce2dd" opacity="0.65" />
                <ellipse cx="83" cy="75" rx="14" ry="12" fill="#dfd9e6" opacity="0.55" />
                <ellipse cx="50" cy="14" rx="15" ry="10" fill="#d3dee4" opacity="0.6" />
                <ellipse cx="14" cy="48" rx="13" ry="11" fill="#e5dcc8" opacity="0.6" />
                <ellipse cx="18" cy="84" rx="13" ry="10" fill="#d5e5dc" opacity="0.65" />
                <ellipse cx="86" cy="24" rx="13" ry="10" fill="#d1e3d8" opacity="0.6" />

                {/* Garden Path Connections */}
                {WORLD_MAP_EDGES.map(([fromId, toId]) => {
                  const a = nodeMap.get(fromId);
                  const b = nodeMap.get(toId);
                  if (!a || !b) return null;
                  const bothUnlocked =
                    gardenSave.unlockedAreas.includes(fromId) &&
                    gardenSave.unlockedAreas.includes(toId);
                  const hideSecret =
                    (fromId === 'secret-grove' || toId === 'secret-grove') &&
                    !gardenSave.unlockedAreas.includes('secret-grove') &&
                    !evaluateAreaUnlock(
                      getGardenArea('secret-grove'),
                      gardenSave,
                    ).conditionsMet;
                  if (hideSecret) return null;

                  return (
                    <line
                      key={`${fromId}-${toId}`}
                      x1={a.xPct}
                      y1={a.yPct}
                      x2={b.xPct}
                      y2={b.yPct}
                      stroke={bothUnlocked ? '#6b8c6e' : '#a8b3a6'}
                      strokeWidth={bothUnlocked ? '1.3' : '0.9'}
                      strokeDasharray={bothUnlocked ? undefined : '2.2 2'}
                      strokeLinecap="round"
                    />
                  );
                })}
              </svg>

              {/* Clickable Area Nodes */}
              {WORLD_MAP_NODES.map((node) => {
                const area = GARDEN_AREAS_MAP[node.areaId];
                if (!area) return null;
                const unlocked = gardenSave.unlockedAreas.includes(node.areaId);
                const isSecretLocked =
                  Boolean(area.unlockRequirement?.secret) &&
                  !unlocked &&
                  !evaluateAreaUnlock(area, gardenSave).conditionsMet;

                if (isSecretLocked) {
                  return (
                    <button
                      key={node.areaId}
                      type="button"
                      onClick={() => setTeleportSelectedArea(node.areaId)}
                      style={{ left: `${node.xPct}%`, top: `${node.yPct}%` }}
                      className="absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-0.5 rounded-xl px-1.5 py-1 text-center opacity-70 transition-transform hover:scale-105"
                      title="Verborgener Ort"
                    >
                      <span className="flex h-7 w-7 items-center justify-center rounded-full border border-dashed border-[#6b7b70] bg-[#e2e7df] text-[#4f5f54]">
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                      </span>
                      <span className="rounded-md bg-[#f6f4ee]/90 px-1.5 py-0.5 text-[10px] font-medium text-[#4a5d51]">
                        ???
                      </span>
                    </button>
                  );
                }

                const isCurrent = currentArea === node.areaId;
                const isSelected = teleportSelectedArea === node.areaId;

                return (
                  <button
                    key={node.areaId}
                    type="button"
                    onClick={() => setTeleportSelectedArea(node.areaId)}
                    style={{ left: `${node.xPct}%`, top: `${node.yPct}%` }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center gap-0.5 rounded-xl px-1 py-0.5 text-center transition-transform ${
                      isSelected ? 'z-20 scale-110' : 'z-10 hover:scale-105'
                    }`}
                  >
                    <span
                      className={`relative flex h-8 w-8 items-center justify-center rounded-full border-2 shadow-sm transition-colors ${
                        isSelected
                          ? 'border-[#1f2e24] ring-2 ring-[#3b6b4c]/40'
                          : isCurrent
                            ? 'border-[#3b6b4c]'
                            : 'border-white/90'
                      }`}
                      style={{
                        backgroundColor: unlocked ? area.swatchColor : '#cfd6ce',
                      }}
                    >
                      {!unlocked ? (
                        <Lock className="h-3.5 w-3.5 text-[#3b473f]" aria-hidden="true" />
                      ) : isCurrent ? (
                        <Navigation className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                      ) : (
                        <MapPin className="h-3.5 w-3.5 text-white" aria-hidden="true" />
                      )}
                    </span>
                    <span
                      className={`whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-semibold shadow-xs ${
                        isSelected
                          ? 'bg-[#26332b] text-white'
                          : isCurrent
                            ? 'bg-[#3b6b4c] text-white'
                            : 'bg-[#f6f4ee]/95 text-[#1f2e24]'
                      }`}
                    >
                      {area.shortName}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#26332b]/10 pt-2 text-[11px] text-[#4a5d51]">
              <span className="flex items-center gap-1.5">
                <Navigation className="h-3.5 w-3.5 text-[#3b6b4c]" aria-hidden="true" />
                <span>Dein Standort: {getGardenArea(currentArea).shortName}</span>
              </span>
              <span className="tabular-nums">
                {gardenSave.unlockedAreas.length}/7 Gebiete entdeckt
              </span>
            </div>
          </div>

          {/* Right: Selected Area Info & Special Teleport Waypoints */}
          <div className="flex min-h-0 flex-col gap-2.5 rounded-xl border border-[#26332b]/10 bg-white p-3">
            <div className="flex items-start justify-between gap-2 border-b border-[#26332b]/10 pb-2.5">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className="h-3 w-3 shrink-0 rounded-full border border-black/15"
                    style={{ backgroundColor: selectedAreaDef.swatchColor }}
                    aria-hidden="true"
                  />
                  <h3 className="truncate font-display text-base font-semibold text-[#1f2e24]">
                    {selectedAreaDef.name}
                  </h3>
                </div>
                <p className="mt-0.5 text-xs text-[#4a5d51]">
                  {selectedAreaDef.subtitle}
                </p>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[#55685b] tabular-nums">
                  <span>{areaPlantCount} Blumen</span>
                  {selectedAreaDef.growthMultiplier > 1 && (
                    <span>
                      · +{Math.round((selectedAreaDef.growthMultiplier - 1) * 100)}% Wachstum
                    </span>
                  )}
                  {isSelectedUnlocked && (
                    <span className="inline-flex items-center gap-1 text-[#2b5239]">
                      <Check className="h-3 w-3" aria-hidden="true" />
                      {isSelectedVisited ? 'Entdeckt' : 'Freigeschaltet'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {isSelectedUnlocked ? (
              <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto pr-0.5">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#55685b]">
                  Teleportationspunkte ({waypoints.length})
                </p>
                {waypoints.map((wp) => (
                  <div
                    key={wp.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[#26332b]/10 bg-[#f9f8f4] px-3 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-[#1f2e24]">
                        {wp.name}
                      </p>
                      <p className="truncate text-[11px] text-[#4a5d51]">
                        {wp.subtitle}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => teleportToWaypoint(wp.id)}
                      className="min-h-[36px] shrink-0 whitespace-nowrap rounded-lg bg-[#3b6b4c] px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-[#31593f] active:scale-[0.98]"
                    >
                      Hinreisen
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex flex-1 flex-col justify-between gap-3 rounded-xl border border-[#26332b]/10 bg-[#f7f5ef] p-3">
                <div>
                  <p className="text-xs font-semibold text-[#1f2e24]">
                    Gebiet noch nicht entdeckt
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-[#4a5d51]">
                    {selectedAreaDef.description}
                  </p>

                  {(unlockEval.conditionChecks.length > 0 ||
                    unlockEval.costEntries.length > 0) && (
                    <div className="mt-2.5 flex flex-col gap-1 text-[11px] text-[#4a5d51] tabular-nums">
                      {unlockEval.conditionChecks.map((cond) => (
                        <span
                          key={cond.label}
                          className={cond.met ? 'text-[#2b5239]' : 'text-[#7c5347]'}
                        >
                          {cond.met ? '✓ ' : '· '}
                          {cond.label}
                        </span>
                      ))}
                      {unlockEval.costEntries.length > 0 && (
                        <div className="flex flex-wrap gap-x-2.5 gap-y-0.5">
                          {unlockEval.costEntries.map((c) => (
                            <span
                              key={c.resId}
                              className={c.enough ? 'text-[#2b5239]' : 'text-[#7c5347]'}
                            >
                              {c.name}: {c.have}/{c.cost}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  disabled={!unlockEval.canUnlock}
                  onClick={() => {
                    if (unlockArea(teleportSelectedArea)) {
                      closeTeleportMap();
                    }
                  }}
                  className="flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#3b6b4c] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#31593f] disabled:bg-[#d3dad3] disabled:text-[#5d6b61]"
                >
                  <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Gebiet jetzt freischalten & betreten</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
