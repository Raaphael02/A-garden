import { useEffect, useMemo, useState } from 'react';
import { Compass, Eye, Moon, Sparkles, X } from 'lucide-react';
import { useGameStore } from '../state/useGameStore';
import {
  GARDEN_CONSTELLATIONS,
  getCelestialSkySnapshot,
} from '../world/celestialCatalog';
import {
  createAtmosphereFrameState,
  getAtmosphereElapsedSec,
  getEffectiveTimeOfDay,
  resolveAtmosphereFrame,
} from '../world/atmosphereCatalog';

const CONSTELLATION_PATTERNS: Record<
  string,
  { points: Array<{ x: number; y: number; r: number; color: string }>; lines: Array<[number, number]> }
> = {
  silberfarn: {
    points: [
      { x: 34, y: 148, r: 2.2, color: '#cfe0ff' },
      { x: 58, y: 122, r: 2.6, color: '#e6f0ff' },
      { x: 86, y: 98, r: 3.1, color: '#fff7e8' },
      { x: 118, y: 78, r: 4.0, color: '#9fc5ff' },
      { x: 148, y: 66, r: 2.8, color: '#eef4ff' },
      { x: 102, y: 60, r: 2.1, color: '#dce8ff' },
      { x: 136, y: 96, r: 2.1, color: '#ffe6ba' },
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
      [2, 5],
      [3, 6],
    ],
  },
  gartenlaterne: {
    points: [
      { x: 74, y: 54, r: 2.8, color: '#bdd8ff' },
      { x: 138, y: 54, r: 2.7, color: '#cfe2ff' },
      { x: 144, y: 118, r: 2.9, color: '#bdd8ff' },
      { x: 68, y: 118, r: 2.6, color: '#cfe2ff' },
      { x: 106, y: 86, r: 4.3, color: '#ffcf7d' },
      { x: 106, y: 34, r: 2.2, color: '#fff5e0' },
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 0],
      [0, 5],
      [1, 5],
    ],
  },
  mondboot: {
    points: [
      { x: 40, y: 88, r: 3.6, color: '#fff9ef' },
      { x: 74, y: 120, r: 2.8, color: '#d8e7ff' },
      { x: 114, y: 128, r: 3.0, color: '#ffe8bd' },
      { x: 152, y: 112, r: 2.9, color: '#d8e7ff' },
      { x: 178, y: 78, r: 2.5, color: '#b7d4ff' },
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  },
  taukrone: {
    points: [
      { x: 48, y: 106, r: 2.4, color: '#d7e6ff' },
      { x: 72, y: 74, r: 2.9, color: '#f3f7ff' },
      { x: 106, y: 60, r: 4.2, color: '#e6f2ff' },
      { x: 140, y: 74, r: 2.9, color: '#ffe5b8' },
      { x: 164, y: 106, r: 2.4, color: '#d7e6ff' },
    ],
    lines: [
      [0, 1],
      [1, 2],
      [2, 3],
      [3, 4],
    ],
  },
  bachschwan: {
    points: [
      { x: 106, y: 38, r: 3.0, color: '#e5efff' },
      { x: 106, y: 84, r: 4.1, color: '#fff8ec' },
      { x: 106, y: 136, r: 2.7, color: '#ffd99e' },
      { x: 50, y: 76, r: 2.8, color: '#bfd8ff' },
      { x: 162, y: 76, r: 2.8, color: '#bfd8ff' },
    ],
    lines: [
      [0, 1],
      [1, 2],
      [3, 1],
      [1, 4],
    ],
  },
};

export function StarTelescopeModal() {
  const open = useGameStore((state) => state.telescopeModalOpen);
  const closeTelescopeModal = useGameStore((state) => state.closeTelescopeModal);
  const currentArea = useGameStore((state) => state.currentArea);
  const timeOfDay = useGameStore((state) => state.timeOfDay);
  const weatherMode = useGameStore((state) => state.weatherMode);
  const setTimeOfDay = useGameStore((state) => state.setTimeOfDay);
  const setActionFeedback = useGameStore((state) => state.setActionFeedback);

  const [selectedId, setSelectedId] = useState(GARDEN_CONSTELLATIONS[0].id);
  const [tickSec, setTickSec] = useState(() =>
    Math.floor(getAtmosphereElapsedSec()),
  );

  useEffect(() => {
    if (!open) return;
    // Show the current second immediately, then tick via the interval.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTickSec(Math.floor(getAtmosphereElapsedSec()));
    const timer = window.setInterval(() => {
      setTickSec(Math.floor(getAtmosphereElapsedSec()));
    }, 1000);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeTelescopeModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, closeTelescopeModal]);

  const snapshot = useMemo(() => {
    const atmo = createAtmosphereFrameState();
    resolveAtmosphereFrame(timeOfDay, weatherMode, tickSec, atmo, currentArea);
    return getCelestialSkySnapshot(tickSec, currentArea, atmo.starIntensity);
  }, [tickSec, timeOfDay, weatherMode, currentArea]);

  if (!open) return null;

  const activeConstellation =
    GARDEN_CONSTELLATIONS.find((c) => c.id === selectedId) ?? GARDEN_CONSTELLATIONS[0];
  const pattern =
    CONSTELLATION_PATTERNS[activeConstellation.id] ?? CONSTELLATION_PATTERNS.silberfarn;

  // Waxing/waning visual shadow offset for the lunar disc preview
  const phaseCos = Math.cos(snapshot.moonPhase * Math.PI * 2);
  const shadowOffsetPct = Math.round(phaseCos * 54);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sternwarten-Teleskop"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#090f1d]/78 p-3 sm:p-5"
      onClick={closeTelescopeModal}
    >
      <div
        className="flex max-h-[90dvh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#8fb2e8]/25 bg-[#111a2e] text-[#eef3fc] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#1c2b4a] text-[#a9ccff]">
              <Eye className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <h2 className="font-display text-base font-semibold text-white sm:text-lg">
                Sternwarten-Teleskop
              </h2>
              <p className="text-[11px] text-[#9bb3d8]">
                Beobachtung des Sternengartens · Himmelsdrehung {snapshot.siderealDegrees.toFixed(1)}°
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeTelescopeModal}
            aria-label="Teleskop verlassen"
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[#d7e5fa] transition-colors hover:bg-white/15"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid gap-4 overflow-y-auto p-4 sm:grid-cols-[1.05fr_1fr] sm:p-5">
          {/* Left: Eyepiece View + Live Moon / Aurora / Meteor Status */}
          <div className="flex flex-col gap-3">
            <div className="relative overflow-hidden rounded-2xl border border-[#7ea4db]/30 bg-gradient-to-b from-[#070d1c] via-[#0e1b35] to-[#162749] p-3">
              <div className="mb-1.5 flex items-center justify-between text-[11px] text-[#a7bfe3]">
                <span>{activeConstellation.name}</span>
                <span>{activeConstellation.azimuthLabel}</span>
              </div>
              <svg
                viewBox="0 0 212 168"
                className="h-44 w-full rounded-xl bg-[#070c18]/80"
                role="img"
                aria-label={`Sternbild ${activeConstellation.name}`}
              >
                {/* Faint background star dust */}
                {[
                  [22, 24],
                  [46, 40],
                  [174, 28],
                  [192, 136],
                  [28, 130],
                  [90, 22],
                  [160, 146],
                  [122, 148],
                  [188, 52],
                  [18, 86],
                ].map(([bx, by], idx) => (
                  <circle
                    key={idx}
                    cx={bx}
                    cy={by}
                    r={idx % 2 === 0 ? 0.9 : 1.3}
                    fill="#9ab8e8"
                    opacity={0.45}
                  />
                ))}
                {/* Constellation Lines */}
                {pattern.lines.map(([a, b], idx) => {
                  const p1 = pattern.points[a];
                  const p2 = pattern.points[b];
                  if (!p1 || !p2) return null;
                  return (
                    <line
                      key={idx}
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke="#7ea9eb"
                      strokeOpacity={0.45}
                      strokeWidth={1.3}
                      strokeDasharray="3 3"
                    />
                  );
                })}
                {/* Constellation Stars */}
                {pattern.points.map((pt, idx) => (
                  <g key={idx}>
                    <circle cx={pt.x} cy={pt.y} r={pt.r * 2.2} fill={pt.color} opacity={0.18} />
                    <circle cx={pt.x} cy={pt.y} r={pt.r} fill={pt.color} />
                  </g>
                ))}
              </svg>
              <p className="mt-2.5 text-xs leading-relaxed text-[#d3e0f5]">
                {activeConstellation.story}
              </p>
              <p className="mt-1.5 text-[11px] text-[#91aad0]">
                Leitstern: <span className="text-[#eef4ff]">{activeConstellation.brightestStar}</span>
              </p>
            </div>

            {/* Live Lunar & Sky Events Readout */}
            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#17233b] p-3">
              <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-full border border-[#c9dcf7]/35 bg-[#e6eeff]">
                <div
                  className="absolute inset-0 rounded-full bg-[#131d33]"
                  style={{ transform: `translateX(${shadowOffsetPct}%)` }}
                />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">
                    {snapshot.moonPhaseName}
                  </span>
                  <span className="text-[11px] tabular-nums text-[#9eb7de]">
                    {snapshot.moonIlluminationPct}% beleuchtet
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap gap-1.5 text-[10px]">
                  <span
                    className={`rounded-md px-1.5 py-0.5 ${
                      snapshot.auroraActive
                        ? 'bg-[#1f4c46] text-[#9ef5dc]'
                        : 'bg-white/5 text-[#8ea4c9]'
                    }`}
                  >
                    {snapshot.auroraActive ? 'Polarlicht sichtbar' : 'Ruhiger Nordhorizont'}
                  </span>
                  <span
                    className={`rounded-md px-1.5 py-0.5 ${
                      snapshot.meteorShowerActive
                        ? 'bg-[#46361f] text-[#ffe19c]'
                        : 'bg-white/5 text-[#8ea4c9]'
                    }`}
                  >
                    {snapshot.meteorShowerActive
                      ? 'Meteorschauer aktiv'
                      : 'Einzelne Sternschnuppen'}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right: Selectable Garden Constellations & Quick Night Toggle */}
          <div className="flex flex-col justify-between gap-3">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-1.5 text-xs font-medium text-[#b5c9e8]">
                <Compass className="h-3.5 w-3.5 text-[#8fb8ff]" aria-hidden="true" />
                <span>Sternbilder des Gartens</span>
              </div>
              {GARDEN_CONSTELLATIONS.map((c) => {
                const isSelected = c.id === activeConstellation.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={`flex min-h-[46px] items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left transition-colors ${
                      isSelected
                        ? 'border-[#88b3f5]/60 bg-[#20335a] text-white'
                        : 'border-white/10 bg-[#162138] text-[#c7d6ee] hover:bg-[#1b2946]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold">{c.name}</div>
                      <div className="truncate text-[10px] text-[#8ca4ca]">
                        {c.latinName} · {c.seasonHint}
                      </div>
                    </div>
                    <Sparkles
                      className={`h-3.5 w-3.5 shrink-0 ${
                        isSelected ? 'text-[#ffd88a]' : 'text-[#6c84ad]'
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
              {getEffectiveTimeOfDay(timeOfDay, tickSec) !== 'night' && (
                <button
                  type="button"
                  onClick={() => {
                    setTimeOfDay('night');
                    setActionFeedback('Der Himmel über dem Garten verdunkelt sich zur Sternennacht.');
                  }}
                  className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#88b3f5]/35 bg-[#1c2d4f] px-3 py-2 text-xs font-medium text-[#dbe9ff] transition-colors hover:bg-[#253b66]"
                >
                  <Moon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Auf Nachthimmel umschalten</span>
                </button>
              )}
              <button
                type="button"
                onClick={closeTelescopeModal}
                className="flex min-h-[42px] flex-1 items-center justify-center rounded-xl bg-[#3b6b4c] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-[#31593f]"
              >
                Blick beenden
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
