import { useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Eye, Minus, Moon, Plus, Sparkles, X } from 'lucide-react';
import { useGameStore } from '../state/useGameStore';
import {
  GARDEN_CONSTELLATIONS,
  getAreaBaseAuroraAffinity,
  getCelestialSkySnapshot,
} from '../world/celestialCatalog';
import {
  createAtmosphereFrameState,
  getAtmosphereElapsedSec,
  getEffectiveTimeOfDay,
  resolveAtmosphereFrame,
} from '../world/atmosphereCatalog';
import {
  nextCosmicEvent,
  sampleCosmicEvents,
  scheduleCosmicNight,
} from '../ecosystem/cosmicEvents';
import {
  azimuthDeltaDeg,
  compassLabel,
  moonIlluminatedPath,
  moonSkyPosition,
  panTelescopeView,
  projectToEyepiece,
  skyAzimuthAt,
  telescopeMoonVisibility,
  telescopeStarVisibility,
  zoomTelescopeView,
  type TelescopeViewState,
} from './telescopeView';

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
  // Echte Blickrichtung der Röhre (Azimut/Höhe/Zoom), Start: Silberfarn.
  const [view, setView] = useState<TelescopeViewState>({
    azimuthDeg: GARDEN_CONSTELLATIONS[0].azimuthDeg,
    altitudeDeg: GARDEN_CONSTELLATIONS[0].altitudeDeg,
    zoom: 1,
  });
  const dragRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const [tickSec, setTickSec] = useState(() =>
    Math.floor(getAtmosphereElapsedSec()),
  );

  useEffect(() => {
    if (!open) return;
    // Show the current second immediately, then tick via the interval.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTickSec(Math.floor(getAtmosphereElapsedSec()));
    // Röhre auf das Silberfarn an seiner aktuellen Himmelsposition
    // schwenken (Sternbilder wandern mit der Himmelsdrehung, Punkt 15).
    const sidereal = getCelestialSkySnapshot(
      getAtmosphereElapsedSec(),
      useGameStore.getState().currentArea,
      1,
    ).siderealDegrees;
    setSelectedId(GARDEN_CONSTELLATIONS[0].id);
    setView({
      azimuthDeg: skyAzimuthAt(GARDEN_CONSTELLATIONS[0].azimuthDeg, sidereal),
      altitudeDeg: GARDEN_CONSTELLATIONS[0].altitudeDeg,
      zoom: 1,
    });
    const timer = window.setInterval(() => {
      setTickSec(Math.floor(getAtmosphereElapsedSec()));
    }, 1000);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeTelescopeModal();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setView((v) => panTelescopeView(v, -42, 0, 340));
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setView((v) => panTelescopeView(v, 42, 0, 340));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setView((v) => panTelescopeView(v, 0, 42, 340));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setView((v) => panTelescopeView(v, 0, -42, 340));
      } else if (e.key === '+' || e.key === '=') {
        setView((v) => zoomTelescopeView(v, 1.25));
      } else if (e.key === '-') {
        setView((v) => zoomTelescopeView(v, 0.8));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open, closeTelescopeModal]);

  const { snapshot, starIntensity, cloudFactor } = useMemo(() => {
    const atmo = createAtmosphereFrameState();
    resolveAtmosphereFrame(timeOfDay, weatherMode, tickSec, atmo, currentArea);
    return {
      snapshot: getCelestialSkySnapshot(tickSec, currentArea, atmo.starIntensity),
      starIntensity: atmo.starIntensity,
      cloudFactor: atmo.cloudFactor,
    };
  }, [tickSec, timeOfDay, weatherMode, currentArea]);

  // Deterministisches Hintergrund-Sternfeld über den ganzen Himmel;
  // ins Okular projiziert wird nur, was im Sichtfeld liegt.
  const starField = useMemo(
    () =>
      Array.from({ length: 260 }, (_, i) => ({
        azimuthDeg: (i * 137.508) % 360,
        altitudeDeg: 13 + ((i * 53.7) % 69),
        r: 0.55 + ((i * 29) % 10) / 9,
        warm: i % 5 === 0,
      })),
    [],
  );

  if (!open) return null;

  const activeConstellation =
    GARDEN_CONSTELLATIONS.find((c) => c.id === selectedId) ?? GARDEN_CONSTELLATIONS[0];
  const visibility = telescopeStarVisibility(starIntensity, cloudFactor);
  const moonPos = moonSkyPosition(snapshot.siderealDegrees);
  const moonPoint = projectToEyepiece(view, moonPos.azimuthDeg, moonPos.altitudeDeg);
  const toSvg = (pt: { x: number; y: number }) => ({
    cx: 106 + pt.x * 80,
    cy: 84 + pt.y * 80,
  });
  const moonSvg = toSvg(moonPoint);
  // Kosmische Ereignisse der laufenden Nacht (deterministischer Plan).
  const cosmicSchedule = scheduleCosmicNight('a-garden', Math.floor(tickSec / 600));
  const cosmic = sampleCosmicEvents(cosmicSchedule, tickSec % 600, {
    starIntensity,
    cloudCover: cloudFactor,
    moonIllumination: snapshot.moonIlluminationPct / 100,
    auroraAffinity: getAreaBaseAuroraAffinity(currentArea),
  });
  const upcomingCosmic = nextCosmicEvent(cosmicSchedule, tickSec % 600);
  // Ereignisse erscheinen auch im Okular, nicht nur als Text (Punkt 15):
  // Polarlicht aus Snapshot oder kosmischem Plan, Meteore schon bei
  // einzelner Sternschnuppe statt erst ab Rate > 4.
  const auroraStrength = Math.max(
    snapshot.auroraActive ? snapshot.auroraStrength : 0,
    cosmic.auroraStrength,
  );
  const meteorCount =
    cosmic.meteorRatePerMin > 20 ? 3 : cosmic.meteorRatePerMin > 4 ? 2 : 1;
  const meteorVisible =
    visibility > 0.15 &&
    (snapshot.meteorShowerActive || cosmic.meteorRatePerMin > 0.5);
  const moonVisibility = telescopeMoonVisibility(starIntensity, cloudFactor);
  // Sternbild-Positionen an der aktuellen Himmelsdrehung.
  const constellationAzimuth = (baseAzimuthDeg: number) =>
    skyAzimuthAt(baseAzimuthDeg, snapshot.siderealDegrees);
  // Was steht gerade in der Okularmitte?
  const candidates = [
    ...GARDEN_CONSTELLATIONS.map((c) => ({
      label: c.name,
      dist: projectToEyepiece(view, constellationAzimuth(c.azimuthDeg), c.altitudeDeg)
        .angularDistanceDeg,
    })),
    ...(moonVisibility > 0.05
      ? [{ label: snapshot.moonPhaseName, dist: moonPoint.angularDistanceDeg }]
      : []),
  ].sort((a, b) => a.dist - b.dist);
  const inEyepiece = candidates[0] && candidates[0].dist < 9 ? candidates[0].label : null;
  const slewTo = (azimuthDeg: number, altitudeDeg: number) =>
    setView((v) => ({ ...v, azimuthDeg, altitudeDeg }));


  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sternwarten-Teleskop"
      className="fixed inset-0 z-50 modal-safe-padding flex items-center justify-center bg-[#090f1d]/78"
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
                <span>
                  {inEyepiece ? `Im Okular: ${inEyepiece}` : `${compassLabel(view.azimuthDeg)} · ${Math.round(view.altitudeDeg)}° Höhe`}
                </span>
                <span>{view.zoom.toFixed(1)}× · Azimut {Math.round(view.azimuthDeg)}°</span>
              </div>
              {/* Okular: ziehen schwenkt die Röhre, Rad/Buttons zoomen */}
              <div
                role="application"
                aria-label="Teleskop-Okular: ziehen zum Schwenken, Pfeiltasten und Plus/Minus gehen auch"
                className="touch-none select-none"
                style={{ cursor: 'grab' }}
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture(e.pointerId);
                  dragRef.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
                }}
                onPointerMove={(e) => {
                  const drag = dragRef.current;
                  if (!drag || drag.id !== e.pointerId) return;
                  const dx = e.clientX - drag.x;
                  const dy = e.clientY - drag.y;
                  drag.x = e.clientX;
                  drag.y = e.clientY;
                  const rect = e.currentTarget.getBoundingClientRect();
                  setView((v) => panTelescopeView(v, dx, dy, rect.width));
                }}
                onPointerUp={(e) => {
                  if (dragRef.current?.id === e.pointerId) dragRef.current = null;
                }}
                onPointerCancel={() => {
                  dragRef.current = null;
                }}
                onWheel={(e) => {
                  setView((v) => zoomTelescopeView(v, e.deltaY < 0 ? 1.12 : 0.89));
                }}
              >
                <svg
                  viewBox="0 0 212 168"
                  className="h-52 w-full rounded-xl bg-[#04070f]"
                  role="img"
                  aria-label={`Blick durchs Teleskop Richtung ${compassLabel(view.azimuthDeg)}`}
                >
                  <defs>
                    <clipPath id="eyepiece-clip">
                      <circle cx="106" cy="84" r="80" />
                    </clipPath>
                    <radialGradient id="eyepiece-vignette" cx="50%" cy="50%" r="50%">
                      <stop offset="72%" stopColor="#000000" stopOpacity="0" />
                      <stop offset="100%" stopColor="#000000" stopOpacity="0.72" />
                    </radialGradient>
                  </defs>
                  <g clipPath="url(#eyepiece-clip)">
                    <rect x="26" y="4" width="160" height="160" fill={visibility > 0.15 ? '#081226' : '#2a3850'} />
                    {/* Polarlicht-Bogen, wenn aktiv und Blick nach Norden */}
                    {auroraStrength > 0.04 && visibility > 0.03 && Math.abs(azimuthDeltaDeg(view.azimuthDeg, 0)) < 70 && (
                      <path
                        d="M 30 62 Q 106 18 182 62 L 182 84 Q 106 42 30 84 Z"
                        fill="#3fe0b0"
                        opacity={0.08 + auroraStrength * 0.3 * visibility}
                      />
                    )}
                    {/* Hintergrundsterne (nur im Sichtfeld, Sichtbarkeit je Tageszeit/Wetter) */}
                    {visibility > 0.03 &&
                      starField.map((star, idx) => {
                        const pt = projectToEyepiece(view, constellationAzimuth(star.azimuthDeg), star.altitudeDeg);
                        if (!pt.inside) return null;
                        const { cx, cy } = toSvg(pt);
                        return (
                          <circle
                            key={idx}
                            cx={cx}
                            cy={cy}
                            r={star.r * (0.8 + view.zoom * 0.25)}
                            fill={star.warm ? '#ffe6ba' : '#cfe0ff'}
                            opacity={visibility * 0.85}
                          />
                        );
                      })}
                    {/* Sternbilder an ihren Himmelskoordinaten */}
                    {visibility > 0.03 &&
                      GARDEN_CONSTELLATIONS.map((c) => {
                        const pat = CONSTELLATION_PATTERNS[c.id];
                        if (!pat) return null;
                        const pts = pat.points.map((pt) =>
                          projectToEyepiece(
                            view,
                            constellationAzimuth(c.azimuthDeg) + (pt.x - 106) / 6,
                            c.altitudeDeg - (pt.y - 84) / 6,
                          ),
                        );
                        if (!pts.some((pt) => pt.inside)) return null;
                        const isSelected = c.id === activeConstellation.id;
                        return (
                          <g key={c.id} opacity={visibility}>
                            {pat.lines.map(([a, b], idx) => {
                              const p1 = pts[a];
                              const p2 = pts[b];
                              if (!p1 || !p2) return null;
                              const s1 = toSvg(p1);
                              const s2 = toSvg(p2);
                              return (
                                <line
                                  key={idx}
                                  x1={s1.cx}
                                  y1={s1.cy}
                                  x2={s2.cx}
                                  y2={s2.cy}
                                  stroke="#7ea9eb"
                                  strokeOpacity={isSelected ? 0.55 : 0.28}
                                  strokeWidth={1.1}
                                  strokeDasharray="3 3"
                                />
                              );
                            })}
                            {pat.points.map((pt, idx) => {
                              const proj = pts[idx];
                              if (!proj.inside) return null;
                              const { cx, cy } = toSvg(proj);
                              return (
                                <g key={idx}>
                                  <circle cx={cx} cy={cy} r={pt.r * view.zoom * 1.7} fill={pt.color} opacity={0.16} />
                                  <circle cx={cx} cy={cy} r={pt.r * (0.75 + view.zoom * 0.3)} fill={pt.color} />
                                </g>
                              );
                            })}
                          </g>
                        );
                      })}
                    {/* Mond an seiner wandernden Position, mit Phase */}
                    {moonPoint.inside && moonVisibility > 0.05 && (
                      <g opacity={moonVisibility}>
                        <circle cx={moonSvg.cx} cy={moonSvg.cy} r={13 * view.zoom} fill="#e9f0ff" opacity={0.16} />
                        <circle cx={moonSvg.cx} cy={moonSvg.cy} r={9 * view.zoom} fill="#2a3850" />
                        <path
                          d={moonIlluminatedPath(moonSvg.cx, moonSvg.cy, 9 * view.zoom, snapshot.moonPhase)}
                          fill="#eef3ff"
                        />
                      </g>
                    )}
                    {/* Meteore, wenn Schauer/Ereignis aktiv */}
                    {meteorVisible &&
                      Array.from({ length: snapshot.meteorShowerActive ? 3 : meteorCount }, (_, i) => i).map((i) => {
                        const mx = 50 + ((tickSec * 37 + i * 61) % 110);
                        const my = 34 + ((tickSec * 23 + i * 41) % 70);
                        return (
                          <line
                            key={i}
                            x1={mx}
                            y1={my}
                            x2={mx + 16}
                            y2={my + 7}
                            stroke="#ffe9b8"
                            strokeWidth={1.6}
                            strokeLinecap="round"
                            opacity={0.75 * visibility}
                          />
                        );
                      })}
                    <circle cx="106" cy="84" r="80" fill="url(#eyepiece-vignette)" />
                    {/* Fadenkreuz */}
                    <line x1="98" y1="84" x2="114" y2="84" stroke="#9fc5ff" strokeOpacity={0.35} />
                    <line x1="106" y1="76" x2="106" y2="92" stroke="#9fc5ff" strokeOpacity={0.35} />
                  </g>
                  <circle cx="106" cy="84" r="80" fill="none" stroke="#7ea4db" strokeOpacity={0.5} strokeWidth={2} />
                </svg>
              </div>
              <div className="mt-2 flex items-center gap-1.5">
                <button
                  type="button"
                  aria-label="Vergrößerung verringern"
                  onClick={() => setView((v) => zoomTelescopeView(v, 0.8))}
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[#d7e5fa] hover:bg-white/15"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Vergrößerung erhöhen"
                  onClick={() => setView((v) => zoomTelescopeView(v, 1.25))}
                  className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-[#d7e5fa] hover:bg-white/15"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => slewTo(moonPos.azimuthDeg, moonPos.altitudeDeg)}
                  className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-2 text-xs font-medium text-[#d7e5fa] hover:bg-white/15"
                >
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  Mond anfahren
                </button>
                <span className="px-1 text-[10px] leading-tight text-[#91aad0]">
                  Ziehen schwenkt
                </span>
              </div>
              {visibility <= 0.15 && (
                <p className="mt-2 text-[11px] leading-relaxed text-[#c8d6f2]">
                  {starIntensity <= 0.15
                    ? 'Es ist zu hell für Sterne – das Teleskop zeigt erst in der Dämmerung und Nacht sein Bild.'
                    : 'Bewölkung verdeckt den Himmel – Sterne sind gerade kaum zu sehen.'}
                </p>
              )}
              <p className="mt-2.5 text-xs leading-relaxed text-[#d3e0f5]">
                {activeConstellation.story}
              </p>
              <p className="mt-1.5 text-[11px] text-[#91aad0]">
                Leitstern: <span className="text-[#eef4ff]">{activeConstellation.brightestStar}</span>
                {cosmic.active.length > 0
                  ? ` · Ereignis aktiv: ${cosmic.active[0].kind === 'aurora' ? 'Polarlicht' : cosmic.active[0].kind === 'meteor-shower' ? 'Meteorschauer' : 'Sternschnuppe'}`
                  : upcomingCosmic
                    ? ` · Nächstes Ereignis in ${Math.max(1, Math.round(upcomingCosmic.startSec - (tickSec % 600)))} s`
                    : ''}
              </p>
            </div>

            {/* Live Lunar & Sky Events Readout */}
            <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#17233b] p-3">
              <svg viewBox="0 0 44 44" className="h-11 w-11 shrink-0" aria-hidden="true">
                <circle cx="22" cy="22" r="20" fill="#131d33" stroke="#c9dcf7" strokeOpacity={0.35} />
                <path d={moonIlluminatedPath(22, 22, 20, snapshot.moonPhase)} fill="#e6eeff" />
              </svg>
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
                    onClick={() => { setSelectedId(c.id); slewTo(constellationAzimuth(c.azimuthDeg), c.altitudeDeg); }}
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
