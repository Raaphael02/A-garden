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
  /**
   * Zeitpunkt des Max-Hitchs, s seit Seitenstart (-1 = keiner):
   * Ein 22,7-s-Blocker (A05s-Baseline 27.12.2026) ist ohne
   * Zeitpunkt/Phase nicht zuordenbar (Start? Veil? Laufzeit?).
   * Gemessen am Ende des blockierten Frames.
   */
  maxFrameAtSec: number;
  /** Phase des Max-Hitchs (resolveHitchPhase), '' = keiner. */
  maxFramePhase: string;
  /** Detail zur Phase (Flow-Art:Meilenstein), '' = keins. */
  maxFramePhaseDetail: string;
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
  /** Gelerntes Tier („low" | „high" | "" = keins, deviceTier.ts). */
  learnedTier: string;
  /** Quelle des gelernten Tiers ('' = keins). */
  learnedTierSource: string;
  /** Ablauf des gelernten Tiers (epoch ms), 0 = keins. */
  learnedTierExpiresAt: number;
  /** Herkunft des Start-Tiers (override/learned/classification/…). */
  deviceTierSource: string;
  /** Tier beim Sitzungsstart (vor jeder Laufzeit-Absenkung). */
  startDeviceTier: string;
  /** Erkennungsgrund des Start-Tiers. */
  startDeviceTierReason: string;
  /** Anzahl Tier-Wechsel in der Sitzung (max. 1: nur Absenkung). */
  tierChangeCount: number;
  /** Grund des letzten Tier-Wechsels ('' = keiner). */
  lastTierChangeReason: string;
  /** Zeitpunkt des letzten Wechsels, s seit Seitenstart (-1 = keiner). */
  lastTierChangeAtSec: number;
  /** Alle Tier-Wechsel der Sitzung (fürs JSON, s. recordTierTransition). */
  tierTransitions: TierTransitionRecord[];
  /** Meshes in der Szene (PerfProbe-Traverse, alle 30 Frames). */
  sceneMeshes: number;
  /** Davon sichtbar (inkl. Eltern-Sichtbarkeit). */
  sceneVisibleMeshes: number;
  /** InstancedMesh-Objekte in der Szene. */
  sceneInstancedMeshes: number;
  /** Summe der Instanzen aller InstancedMeshes (count). */
  sceneInstances: number;
  /**
   * Geschätzte Draw Calls des Schatten-Passes (-1 = unbekannt):
   * Differenz der Gesamt-Calls zwischen Frames mit und ohne
   * Schatten-Update (Low-Throttle). In High (Update jeden Frame)
   * gibt es keinen Vergleichsframe → -1 statt geratener Zahl.
   */
  shadowDrawCallsEstimate: number;
  /** Gesamt-Calls des letzten Frames mit Schatten-Update (-1 = keiner). */
  drawCallsWithShadowUpdate: number;
  /** Gesamt-Calls des letzten Frames ohne Schatten-Update (-1 = keiner). */
  drawCallsWithoutShadowUpdate: number;
  /**
   * Letzter Weltwechsel mit Phasen-Zeiten (Perf-Pass 4, Paket A;
   * Registry in areaSwitch.ts). null = noch kein Wechsel in dieser
   * Sitzung. Additive Felder: bestehende Export-Felder unverändert.
   */
  lastAreaSwitch: AreaSwitchRecord | null;
  /** Alle Wechsel der Sitzung (fürs JSON, Reihenfolge = Ablauf). */
  areaSwitchHistory: AreaSwitchRecord[];
  /** Nachbar-Preload-Statistik (areaSwitch.ts / AreaPreloadController). */
  preload: PreloadStats;
  /** StaticBatch-Cache-Statistik (staticBatchCache.ts). */
  batchCache: BatchCacheStats;
  /**
   * Prebaked-Texturen (Perf-Pass 5, Paket A): Laden vs. Cache-Hit
   * vs. Generierungs-Fallback getrennt gezählt (prebakedTextures.ts).
   * Additiv: bestehende Felder unverändert.
   */
  texturePrebake: TexturePrebakeStats;
}

/**
 * Zähler der Build-Zeit-Texturen. `setsLoaded` = Sets mit
 * mindestens einem Netzwerk-Download, `setsFromCache` = Sets
 * komplett aus der Cache API (zweiter Start ohne Download).
 * Generierung zählt weiter über die bestehenden Cache-Stats
 * (getProceduralTextureCacheStats.generations) plus
 * `fallbackSetsGenerated` hier für beide Familien.
 */
export interface TexturePrebakeStats {
  setsLoaded: number;
  setsFromCache: number;
  filesDownloaded: number;
  filesFromCache: number;
  bytesDownloaded: number;
  /** Summe der Set-Ladezeiten (Wandzeit je Set, parallel überlappt). */
  loadMs: number;
  /** Sets, die trotz Prebake-Versuch synchron generiert wurden. */
  fallbackSetsGenerated: number;
  /** '' = noch nicht versucht, sonst loaded/missing/error/unavailable. */
  manifestState: string;
  /** Sets im geladenen Manifest (0 = keins). */
  manifestSets: number;
  /** Cache-API-Schreibfehler (z. B. Quota) — Laden lief weiter. */
  cacheWriteErrors: number;
}

/**
 * Phasen-Zeiten eines Weltwechsels (ms, -1 = Phase nicht gelaufen /
 * unbekannt statt geratener Zahl). `firstVisitSession` = erstes
 * Betreten in dieser Sitzung (Textur-/Terrain-/Batch-Caches sind
 * sitzungsweit, deshalb ist das die perf-relevante Unterscheidung;
 * `firstVisitEver` aus dem Spielstand, null = unbekannt).
 */
export interface AreaSwitchRecord {
  areaId: string;
  /** 1-basierte Nummer in Katalogreihenfolge (areasCatalog). */
  areaNumber: number;
  kind: 'switch' | 'unlock' | 'teleport' | 'initial';
  firstVisitSession: boolean;
  firstVisitEver: boolean | null;
  /** Veil-Paint abwarten. */
  veilMs: number;
  /** Kulissenmodul laden (Chunk). */
  moduleMs: number;
  /** Textur-Generierung in der Prepare-Phase (nur fehlende Kinds). */
  textureMs: number;
  /** Terrain-Bau in der Prepare-Phase (0 = Cache-Hit). */
  terrainMs: number;
  /** Store-Wechsel bis Szenen-Commit (Mount der Haupt-Layer). */
  mountMs: number;
  /** StaticBatch-Backen gesamt (Slices summiert, ohne Wartezeit). */
  batchMs: number;
  /** compileAsync-Warmup bis bereit (Wandzeit, parallel möglich). */
  compileMs: number;
  /** Store-Wechsel bis Enthüllung (Frames-Gate offen). */
  revealMs: number;
  /** Gesamt ab Wechsel-Start bis Enthüllung. */
  totalMs: number;
  /** In der Prepare-Phase generierte Textur-Kinds. */
  textureKindsGenerated: string[];
  /** Batch-Cache-Treffer/-Misses während dieses Wechsels. */
  batchCacheHits: number;
  batchCacheMisses: number;
  /** true, wenn ein Gate per Sicherheits-Timeout geöffnet wurde. */
  gateTimedOut: boolean;
  /** Sekunden seit Seitenstart (Wechsel-Start). */
  atSec: number;
}

export interface PreloadStats {
  /** Gebiete, deren Nachbar-Preload vollständig durchlief. */
  areasPrepared: string[];
  /** Ausgeführte Idle-Slices. */
  slicesRun: number;
  /** Wegen Last/Flow/Bewegung aufgeschobene Slices. */
  slicesDeferred: number;
  /** Abgebrochene Preload-Läufe (Wechsel/Tier/Unlock-Änderung). */
  runsAborted: number;
  /** Im Idle generierte Textur-Kinds (kumuliert). */
  textureKindsGenerated: number;
  /** Im Idle gebaute Terrains (kumuliert). */
  terrainsBuilt: number;
  /** Shader-Warmups für Nachbarn (kumuliert). */
  shaderWarmups: number;
}

export interface BatchCacheStats {
  entries: number;
  estimatedBytes: number;
  hits: number;
  misses: number;
  evictions: number;
  /** Verworfene Einträge wegen fehlgeschlagener Pfad-Validierung. */
  invalidations: number;
}

export interface TierTransitionRecord {
  from: string;
  to: string;
  reason: string;
  /** Sekunden seit Seitenstart (performance.now()/1000). */
  atSec: number;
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
  maxFrameAtSec: -1,
  maxFramePhase: '',
  maxFramePhaseDetail: '',
  hitchOver50Count: 0,
  hitchOver100Count: 0,
  dprLadderIndex: -1,
  dprLadderLength: 0,
  dprAtFloor: false,
  dprEmaMs: 0,
  qualityOverrideExpiresAt: 0,
  learnedTier: '',
  learnedTierSource: '',
  learnedTierExpiresAt: 0,
  deviceTierSource: '',
  startDeviceTier: '',
  startDeviceTierReason: '',
  tierChangeCount: 0,
  lastTierChangeReason: '',
  lastTierChangeAtSec: -1,
  tierTransitions: [],
  sceneMeshes: 0,
  sceneVisibleMeshes: 0,
  sceneInstancedMeshes: 0,
  sceneInstances: 0,
  shadowDrawCallsEstimate: -1,
  drawCallsWithShadowUpdate: -1,
  drawCallsWithoutShadowUpdate: -1,
  lastAreaSwitch: null,
  areaSwitchHistory: [],
  preload: {
    areasPrepared: [],
    slicesRun: 0,
    slicesDeferred: 0,
    runsAborted: 0,
    textureKindsGenerated: 0,
    terrainsBuilt: 0,
    shaderWarmups: 0,
  },
  batchCache: {
    entries: 0,
    estimatedBytes: 0,
    hits: 0,
    misses: 0,
    evictions: 0,
    invalidations: 0,
  },
  texturePrebake: {
    setsLoaded: 0,
    setsFromCache: 0,
    filesDownloaded: 0,
    filesFromCache: 0,
    bytesDownloaded: 0,
    loadMs: 0,
    fallbackSetsGenerated: 0,
    manifestState: '',
    manifestSets: 0,
    cacheWriteErrors: 0,
  },
};

/** Ergebnis eines Prebaked-Sets für die Statistik (reine Logik). */
export interface TexturePrebakeSetResult {
  /** Dateien aus dem Netzwerk (0 = komplett Cache-Hit). */
  filesDownloaded: number;
  filesFromCache: number;
  bytesDownloaded: number;
  loadMs: number;
}

/**
 * Ein geladenes Prebaked-Set eintragen: komplett aus dem Cache
 * zählt als Cache-Hit-Set, sonst als geladenes Set — so ist im
 * Export direkt ablesbar, ob der zweite Start ohne Download lief.
 */
export function recordTexturePrebakeSet(
  stats: TexturePrebakeStats,
  result: TexturePrebakeSetResult,
): void {
  if (result.filesDownloaded > 0) {
    stats.setsLoaded += 1;
  } else if (result.filesFromCache > 0) {
    stats.setsFromCache += 1;
  }
  stats.filesDownloaded += Math.max(0, result.filesDownloaded);
  stats.filesFromCache += Math.max(0, result.filesFromCache);
  stats.bytesDownloaded += Math.max(0, result.bytesDownloaded);
  if (Number.isFinite(result.loadMs) && result.loadMs > 0) {
    stats.loadMs += result.loadMs;
  }
}

/**
 * Tier-Wechsel protokollieren (reine Logik, testbar). Gleiches Tier
 * zählt nicht (Re-Renders/Effects dürfen den Zähler nicht
 * aufblähen); gibt true zurück, wenn ein Wechsel eingetragen wurde.
 */
export function recordTierTransition(
  stats: Pick<
    PerfStats,
    | 'tierChangeCount'
    | 'lastTierChangeReason'
    | 'lastTierChangeAtSec'
    | 'tierTransitions'
  >,
  from: string,
  to: string,
  reason: string,
  atSec: number,
): boolean {
  if (!from || !to || from === to) return false;
  stats.tierTransitions.push({
    from,
    to,
    reason,
    atSec: Number.isFinite(atSec) ? atSec : -1,
  });
  stats.tierChangeCount = stats.tierTransitions.length;
  stats.lastTierChangeReason = reason;
  stats.lastTierChangeAtSec = Number.isFinite(atSec) ? atSec : -1;
  return true;
}

/**
 * Schatten-Call-Schätzung aus zwei Vergleichsframes (reine Logik):
 * Gesamt-Calls mit Schatten-Update minus ohne. -1 (unbekannt),
 * wenn ein Vergleichsframe fehlt — keine geratene Aufteilung.
 * Szenenänderungen zwischen den Frames machen sie zur Schätzung,
 * deshalb heißt das Feld Estimate und nicht ShadowCalls.
 */
export function estimateShadowDrawCalls(
  callsWithShadowUpdate: number,
  callsWithoutShadowUpdate: number,
): number {
  if (callsWithShadowUpdate < 0 || callsWithoutShadowUpdate < 0) return -1;
  return Math.max(0, callsWithShadowUpdate - callsWithoutShadowUpdate);
}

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
  perfStats.maxFrameAtSec = -1;
  perfStats.maxFramePhase = '';
  perfStats.maxFramePhaseDetail = '';
  perfStats.hitchOver50Count = 0;
  perfStats.hitchOver100Count = 0;
  // Schatten-Schätzung gehört zur Messperiode (Vergleichsframes
  // müssen aus derselben Szene/Dichte stammen).
  perfStats.shadowDrawCallsEstimate = -1;
  perfStats.drawCallsWithShadowUpdate = -1;
  perfStats.drawCallsWithoutShadowUpdate = -1;
  // Leiterstand/Tier/Override/Start-Tier/Tier-Wechsel/Szenen-Counts
  // bleiben: Sie beschreiben den Zustand, nicht die Messperiode —
  // ein Reset nach der Demotion darf deren Protokoll nicht löschen.
  // Ebenso bleiben Weltwechsel-Historie, Preload- und Batch-Cache-
  // Statistik (Sitzungszustand, Pass 4 A).
}

export interface SceneCountNode {
  isMesh?: boolean;
  isInstancedMesh?: boolean;
  count?: number;
  visible: boolean;
  children: SceneCountNode[];
}

/**
 * Mesh-/Instanz-Counts der Szene (Diagnose: Dichte vor/nach
 * Demotion direkt im Export vergleichbar, statt nur über Draw
 * Calls zu raten). Sichtbarkeit inkl. Eltern-Kette. Iterativ,
 * ohne Allokationen pro Objekt (ein Stack-Array pro Traverse).
 */
export function countSceneObjects(root: SceneCountNode): {
  meshes: number;
  visibleMeshes: number;
  instancedMeshes: number;
  instances: number;
} {
  let meshes = 0;
  let visibleMeshes = 0;
  let instancedMeshes = 0;
  let instances = 0;
  const stack: Array<[SceneCountNode, boolean]> = [[root, true]];
  while (stack.length > 0) {
    const [node, parentVisible] = stack.pop() as [
      SceneCountNode,
      boolean,
    ];
    const visible = parentVisible && node.visible;
    if (node.isMesh) {
      meshes += 1;
      if (visible) visibleMeshes += 1;
      if (node.isInstancedMesh) {
        instancedMeshes += 1;
        instances += typeof node.count === 'number' ? node.count : 0;
      }
    }
    for (const child of node.children) {
      stack.push([child, visible]);
    }
  }
  return { meshes, visibleMeshes, instancedMeshes, instances };
}

/**
 * Ungekappte Hitch-Zählung (reine Logik, testbar): avg/p95 laufen
 * über gekappte Samples (250 ms), aber ob es 80-ms- oder
 * 800-ms-Hänger waren, entscheidet die Diagnose — deshalb Max und
 * Schwellen-Zähler ohne Kappung, seit letztem Reset.
 */
export type HitchPhase = 'start' | 'veil' | 'area-switch' | 'runtime';

/**
 * Phase eines Hitchs aus dem Lade-Flow (loadingStore.ts):
 * Erststart-Flow = Start, Weltwechsel/Teleport mit offenem
 * Veil-Meilenstein = Veil (Übergang wird vorbereitet/gepaintet),
 * danach Area-Wechsel (Modul/Szenenaufbau/erste Frames), kein
 * Flow = Laufzeit. Reine Logik, testbar.
 */
export function resolveHitchPhase(
  flowKind: string | null,
  pendingMilestoneId: string | null,
): HitchPhase {
  if (!flowKind) return 'runtime';
  if (flowKind === 'initial') return 'start';
  if (pendingMilestoneId === 'veil') return 'veil';
  return 'area-switch';
}

export interface HitchContext {
  /** Sekunden seit Seitenstart (Ende des blockierten Frames). */
  atSec: number;
  phase: HitchPhase;
  /** z. B. „initial:first-frames" oder „area:scene-applied". */
  detail: string;
}

export function recordHitchSample(
  stats: Pick<
    PerfStats,
    | 'maxFrameMs'
    | 'maxFrameAtSec'
    | 'maxFramePhase'
    | 'maxFramePhaseDetail'
    | 'hitchOver50Count'
    | 'hitchOver100Count'
  >,
  frameMs: number,
  context?: HitchContext,
): void {
  if (!Number.isFinite(frameMs) || frameMs <= 0) return;
  if (frameMs > stats.maxFrameMs) {
    stats.maxFrameMs = frameMs;
    stats.maxFrameAtSec =
      context && Number.isFinite(context.atSec) ? context.atSec : -1;
    stats.maxFramePhase = context?.phase ?? '';
    stats.maxFramePhaseDetail = context?.detail ?? '';
  }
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
