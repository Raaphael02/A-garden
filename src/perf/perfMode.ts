import { useSyncExternalStore } from 'react';

/**
 * Opt-in performance measurement mode.
 *
 * Enabled only via `?perf=1` in the URL or the Shift+P keyboard shortcut;
 * off by default so normal play pays no overlay/profiler cost. See
 * docs/performance.md for the measurement protocol.
 */

function initialPerfMode(): boolean {
  if (typeof window === 'undefined') return false;
  return new URLSearchParams(window.location.search).get('perf') === '1';
}

declare const __BUILD_ID__: string;

/**
 * Build-Kennung aus dem Vite-Define (GitHub-SHA kurz, sonst
 * dev+Datum, siehe vite.config.ts). Steht im Overlay/JSON, damit
 * ein Mess-Export eindeutig einem Deploy zugeordnet werden kann —
 * ohne sie war am 27.12.2026 nicht belegbar, welcher Stand auf dem
 * Handy lief. In Tests (kein Define) greift der Fallback.
 */
export const BUILD_ID: string =
  typeof __BUILD_ID__ !== 'undefined' ? __BUILD_ID__ : 'dev (kein Define)';

let perfEnabled = initialPerfMode();
const listeners = new Set<() => void>();

export function isPerfModeEnabled(): boolean {
  return perfEnabled;
}

export function setPerfModeEnabled(next: boolean): void {
  if (next === perfEnabled) return;
  perfEnabled = next;
  for (const listener of listeners) listener();
}

export function togglePerfMode(): void {
  setPerfModeEnabled(!perfEnabled);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePerfMode(): boolean {
  return useSyncExternalStore(subscribe, isPerfModeEnabled, () => false);
}

/** Installs the Shift+P toggle once; returns an uninstall function. */
export function installPerfModeShortcut(): () => void {
  const onKeyDown = (event: KeyboardEvent) => {
    if (
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement ||
      (event.target instanceof HTMLElement && event.target.isContentEditable)
    ) {
      return;
    }
    if (event.code === 'KeyP' && event.shiftKey && !event.repeat) {
      togglePerfMode();
    }
  };
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}

/**
 * Mutable stats bag written by the in-canvas probe (PerfProbe) once per
 * frame and read by the DOM overlay a few times per second. Deliberately
 * not React state: per-frame setState would distort the measurement.
 */
export interface PerfStats {
  /** Ring buffer of recent frame durations in milliseconds. */
  frameTimesMs: number[];
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  /** Aktuelle Render-DPR (adaptiv, siehe adaptiveQuality.ts), 0 = unbekannt. */
  dpr: number;
  /** performance.now() of the last probe write, 0 = no sample yet. */
  updatedAt: number;
  /** Dauer des letzten Weltwechsels (Store-Wechsel bis 2. Frame), ms. */
  lastAreaSwitchMs: number;
  /** Anzahl gemessener Weltwechsel seit Start. */
  areaSwitchCount: number;
  /** Sichtbare echte PointLights (ohne Pool-Füller, lightPool.ts). */
  realPointLights: number;
  /** Sichtbare echte SpotLights (ohne Pool-Füller). */
  realSpotLights: number;
  /** Gesamtzahl sichtbarer PointLights inkl. Füller (Ziel: konstant). */
  totalPointLights: number;
  /** Gesamtzahl sichtbarer SpotLights inkl. Füller (Ziel: konstant). */
  totalSpotLights: number;
  /** Echte Lichter über dem Pool-Ziel (0 = Pool hält die Zahl konstant). */
  lightPoolOverflow: number;
  /** Im Low-End-Budget unterdrückte echte PointLights. */
  suppressedPointLights: number;
  /** Im Low-End-Budget unterdrückte echte SpotLights. */
  suppressedSpotLights: number;
  /** Aktive Geräteklasse („low" | „high" | "" = noch nicht gesetzt). */
  deviceTier: string;
  /** Erkennungsgrund der Geräteklasse (deviceTier.ts). */
  deviceTierReason: string;
  /** Manuelle Quality-Übersteuerung („auto" | „low" | „high"). */
  qualityOverride: string;
  /** WebGL-Renderer-String des Geräts. */
  renderer: string;
  /** Dauer des letzten compileAsync-Warmups, ms (0 = noch keiner). */
  lastCompileMs: number;
  /** Anzahl compileAsync-Warmups seit Start. */
  compileCount: number;
  /** Ringpuffer CPU-Zeit pro Frame (Sim+Render-Submit, PerfProbe). */
  cpuTimesMs: number[];
  /** Größte ungekappt gemessene Framezeit seit Reset, ms. */
  maxFrameMs: number;
  /** Frames > 50 ms (ungekappt) seit Reset. */
  hitchOver50Count: number;
  /** Frames > 100 ms (ungekappt) seit Reset. */
  hitchOver100Count: number;
  /** Index in der adaptiven DPR-Leiter (0 = Deckel), -1 unbekannt. */
  dprLadderIndex: number;
  /** Stufenzahl der DPR-Leiter, 0 unbekannt. */
  dprLadderLength: number;
  /** Leiter am Boden (weitere Entlastung nur per Tier). */
  dprAtFloor: boolean;
  /** Framezeit-EMA des DPR-Reglers, ms (0 unbekannt). */
  dprEmaMs: number;
  /** Ablauf der Quality-Übersteuerung (epoch ms), 0 = auto/keine. */
  qualityOverrideExpiresAt: number;
}

export const perfStats: PerfStats = {
  frameTimesMs: [],
  drawCalls: 0,
  triangles: 0,
  geometries: 0,
  textures: 0,
  programs: 0,
  dpr: 0,
  updatedAt: 0,
  lastAreaSwitchMs: 0,
  areaSwitchCount: 0,
  realPointLights: 0,
  realSpotLights: 0,
  totalPointLights: 0,
  totalSpotLights: 0,
  lightPoolOverflow: 0,
  suppressedPointLights: 0,
  suppressedSpotLights: 0,
  deviceTier: '',
  deviceTierReason: '',
  qualityOverride: 'auto',
  renderer: '',
  lastCompileMs: 0,
  compileCount: 0,
  cpuTimesMs: [],
  maxFrameMs: 0,
  hitchOver50Count: 0,
  hitchOver100Count: 0,
  dprLadderIndex: -1,
  dprLadderLength: 0,
  dprAtFloor: false,
  dprEmaMs: 0,
  qualityOverrideExpiresAt: 0,
};

export function resetPerfStats(): void {
  perfStats.frameTimesMs.length = 0;
  perfStats.drawCalls = 0;
  perfStats.triangles = 0;
  perfStats.geometries = 0;
  perfStats.textures = 0;
  perfStats.programs = 0;
  perfStats.dpr = 0;
  perfStats.updatedAt = 0;
  perfStats.lastAreaSwitchMs = 0;
  perfStats.areaSwitchCount = 0;
  perfStats.realPointLights = 0;
  perfStats.realSpotLights = 0;
  perfStats.totalPointLights = 0;
  perfStats.totalSpotLights = 0;
  perfStats.lightPoolOverflow = 0;
  perfStats.suppressedPointLights = 0;
  perfStats.suppressedSpotLights = 0;
  perfStats.lastCompileMs = 0;
  perfStats.compileCount = 0;
  perfStats.cpuTimesMs.length = 0;
  perfStats.maxFrameMs = 0;
  perfStats.hitchOver50Count = 0;
  perfStats.hitchOver100Count = 0;
  // Leiterstand/Tier/Override bleiben: Sie beschreiben den Zustand,
  // nicht die Messperiode, und werden laufend neu geschrieben.
}

/**
 * Ungekappte Hitch-Zählung (reine Logik, testbar): avg/p95 laufen
 * über gekappte Samples (250 ms), aber ob es 80-ms- oder
 * 800-ms-Hänger waren, entscheidet die Diagnose — deshalb Max und
 * Schwellen-Zähler ohne Kappung, seit letztem Reset.
 */
export function recordHitchSample(
  stats: Pick<
    PerfStats,
    'maxFrameMs' | 'hitchOver50Count' | 'hitchOver100Count'
  >,
  frameMs: number,
): void {
  if (!Number.isFinite(frameMs) || frameMs <= 0) return;
  if (frameMs > stats.maxFrameMs) stats.maxFrameMs = frameMs;
  if (frameMs > 50) stats.hitchOver50Count += 1;
  if (frameMs > 100) stats.hitchOver100Count += 1;
}

export interface FrameTimeSummary {
  fps: number;
  avgMs: number;
  p95Ms: number;
  sampleCount: number;
}

export function summarizeFrameTimes(
  frameTimesMs: readonly number[],
): FrameTimeSummary {
  if (frameTimesMs.length === 0) {
    return { fps: 0, avgMs: 0, p95Ms: 0, sampleCount: 0 };
  }
  const sorted = [...frameTimesMs].sort((a, b) => a - b);
  const total = sorted.reduce((sum, value) => sum + value, 0);
  const avgMs = total / sorted.length;
  const p95Index = Math.min(
    sorted.length - 1,
    Math.floor(sorted.length * 0.95),
  );
  return {
    fps: avgMs > 0 ? 1000 / avgMs : 0,
    avgMs,
    p95Ms: sorted[p95Index],
    sampleCount: sorted.length,
  };
}

/**
 * React <Profiler> aggregation. Note: React only invokes Profiler
 * onRender in development / profiling builds; in a production build this
 * stays empty (the frame/renderer metrics above still work there).
 */
export interface ProfilerAggregate {
  commits: number;
  totalActualMs: number;
  maxActualMs: number;
  lastActualMs: number;
}

export const profilerStats = new Map<string, ProfilerAggregate>();

export function recordProfilerRender(
  id: string,
  phase: 'mount' | 'update' | 'nested-update',
  actualDuration: number,
  baseDuration: number,
): void {
  const aggregate = profilerStats.get(id) ?? {
    commits: 0,
    totalActualMs: 0,
    maxActualMs: 0,
    lastActualMs: 0,
  };
  aggregate.commits += 1;
  aggregate.totalActualMs += actualDuration;
  aggregate.maxActualMs = Math.max(aggregate.maxActualMs, actualDuration);
  aggregate.lastActualMs = actualDuration;
  profilerStats.set(id, aggregate);
  console.debug(
    `[perf:profiler] ${id} ${phase} actual=${actualDuration.toFixed(2)}ms base=${baseDuration.toFixed(2)}ms`,
  );
}
