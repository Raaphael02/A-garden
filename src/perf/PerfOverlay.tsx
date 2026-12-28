import { useEffect, useState } from 'react';
import { useGameStore } from '../state/useGameStore';
import { getProceduralTextureCacheStats } from '../world/proceduralTextures';
import { getTerrainCacheStats } from '../world/areas/terrainResources';
import {
  areaLabel,
  batchCacheEventsSnapshot,
  computeSwitchSegments,
  isBackgroundCompileActive,
  lastSwitchPhaseDetail,
  preloadDetailSnapshot,
  switchPhaseDetailHistory,
  type SwitchPhaseDetail,
} from './areaSwitch';
import { sanitizeDrawCallSplit } from './shadowEstimate';
import type { AreaSwitchRecord } from './perfMode';
import {
  BUILD_ID,
  installPerfModeShortcut,
  perfStats,
  profilerStats,
  resetPerfStats,
  summarizeFrameTimes,
  usePerfMode,
} from './perfMode';

interface OverlaySnapshot {
  fps: number;
  avgMs: number;
  p95Ms: number;
  sampleCount: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  programs: number;
  dpr: number;
  lastAreaSwitchMs: number;
  areaSwitchCount: number;
  cacheHits: number;
  cacheGenerations: number;
  cacheGenerationMs: number;
  cachedTextureSets: number;
  estimatedTextureMb: number;
  realPointLights: number;
  realSpotLights: number;
  totalPointLights: number;
  totalSpotLights: number;
  lightPoolOverflow: number;
  suppressedPointLights: number;
  suppressedSpotLights: number;
  deviceTier: string;
  deviceTierReason: string;
  qualityOverride: string;
  renderer: string;
  lastCompileMs: number;
  compileCount: number;
  cpuAvgMs: number;
  cpuP95Ms: number;
  maxFrameMs: number;
  maxFrameAtSec: number;
  maxFramePhase: string;
  maxFramePhaseDetail: string;
  hitchOver50Count: number;
  hitchOver100Count: number;
  dprLadderIndex: number;
  dprLadderLength: number;
  dprAtFloor: boolean;
  dprEmaMs: number;
  qualityOverrideExpiresAt: number;
  learnedTier: string;
  learnedTierSource: string;
  learnedTierExpiresAt: number;
  deviceTierSource: string;
  deviceMemoryGb: number;
  hardwareConcurrency: number;
  startDeviceTier: string;
  tierChangeCount: number;
  lastTierChangeReason: string;
  lastTierChangeAtSec: number;
  tierTransitions: Array<{
    from: string;
    to: string;
    reason: string;
    atSec: number;
  }>;
  sceneMeshes: number;
  sceneVisibleMeshes: number;
  sceneInstancedMeshes: number;
  sceneInstances: number;
  shadowDrawCallsEstimate: number;
  terrainCacheEntries: number;
  terrainCacheHits: number;
  terrainCacheMisses: number;
  lastAreaSwitch: AreaSwitchRecord | null;
  preloadAreasPrepared: string[];
  preloadSlicesRun: number;
  preloadSlicesDeferred: number;
  preloadRunsAborted: number;
  preloadTextureKinds: number;
  preloadTerrains: number;
  preloadShaderWarmups: number;
  batchCacheEntries: number;
  batchCacheMb: number;
  batchCacheHits: number;
  batchCacheMisses: number;
  batchCacheEvictions: number;
  batchCacheEvents: ReturnType<typeof batchCacheEventsSnapshot>;
  switchDetail: SwitchPhaseDetail | null;
  preloadDetail: ReturnType<typeof preloadDetailSnapshot>;
  backgroundCompileActive: boolean;
  hasSample: boolean;
  profilerLines: string[];
}

function takeSnapshot(): OverlaySnapshot {
  const summary = summarizeFrameTimes(perfStats.frameTimesMs);
  const cpuSummary = summarizeFrameTimes(perfStats.cpuTimesMs);
  const nav = navigator as Navigator & { deviceMemory?: number };
  const cache = getProceduralTextureCacheStats();
  const terrainCache = getTerrainCacheStats();
  return {
    ...summary,
    lastAreaSwitchMs: perfStats.lastAreaSwitchMs,
    areaSwitchCount: perfStats.areaSwitchCount,
    cacheHits: cache.hits,
    cacheGenerations: cache.generations,
    cacheGenerationMs: cache.generationMs,
    cachedTextureSets: cache.cachedSets,
    estimatedTextureMb: cache.estimatedGpuBytes / (1024 * 1024),
    realPointLights: perfStats.realPointLights,
    realSpotLights: perfStats.realSpotLights,
    totalPointLights: perfStats.totalPointLights,
    totalSpotLights: perfStats.totalSpotLights,
    lightPoolOverflow: perfStats.lightPoolOverflow,
    suppressedPointLights: perfStats.suppressedPointLights,
    suppressedSpotLights: perfStats.suppressedSpotLights,
    deviceTier: perfStats.deviceTier,
    deviceTierReason: perfStats.deviceTierReason,
    qualityOverride: perfStats.qualityOverride,
    renderer: perfStats.renderer,
    lastCompileMs: perfStats.lastCompileMs,
    compileCount: perfStats.compileCount,
    cpuAvgMs: cpuSummary.avgMs,
    cpuP95Ms: cpuSummary.p95Ms,
    maxFrameMs: perfStats.maxFrameMs,
    maxFrameAtSec: perfStats.maxFrameAtSec,
    maxFramePhase: perfStats.maxFramePhase,
    maxFramePhaseDetail: perfStats.maxFramePhaseDetail,
    hitchOver50Count: perfStats.hitchOver50Count,
    hitchOver100Count: perfStats.hitchOver100Count,
    dprLadderIndex: perfStats.dprLadderIndex,
    dprLadderLength: perfStats.dprLadderLength,
    dprAtFloor: perfStats.dprAtFloor,
    dprEmaMs: perfStats.dprEmaMs,
    qualityOverrideExpiresAt: perfStats.qualityOverrideExpiresAt,
    learnedTier: perfStats.learnedTier,
    learnedTierSource: perfStats.learnedTierSource,
    learnedTierExpiresAt: perfStats.learnedTierExpiresAt,
    deviceTierSource: perfStats.deviceTierSource,
    startDeviceTier: perfStats.startDeviceTier,
    tierChangeCount: perfStats.tierChangeCount,
    lastTierChangeReason: perfStats.lastTierChangeReason,
    lastTierChangeAtSec: perfStats.lastTierChangeAtSec,
    tierTransitions: perfStats.tierTransitions.map((t) => ({ ...t })),
    sceneMeshes: perfStats.sceneMeshes,
    sceneVisibleMeshes: perfStats.sceneVisibleMeshes,
    sceneInstancedMeshes: perfStats.sceneInstancedMeshes,
    sceneInstances: perfStats.sceneInstances,
    shadowDrawCallsEstimate: perfStats.shadowDrawCallsEstimate,
    deviceMemoryGb: nav.deviceMemory ?? 0,
    hardwareConcurrency: nav.hardwareConcurrency ?? 0,
    terrainCacheEntries: terrainCache.entries,
    terrainCacheHits: terrainCache.hits,
    terrainCacheMisses: terrainCache.misses,
    lastAreaSwitch: perfStats.lastAreaSwitch
      ? { ...perfStats.lastAreaSwitch }
      : null,
    preloadAreasPrepared: [...perfStats.preload.areasPrepared],
    preloadSlicesRun: perfStats.preload.slicesRun,
    preloadSlicesDeferred: perfStats.preload.slicesDeferred,
    preloadRunsAborted: perfStats.preload.runsAborted,
    preloadTextureKinds: perfStats.preload.textureKindsGenerated,
    preloadTerrains: perfStats.preload.terrainsBuilt,
    preloadShaderWarmups: perfStats.preload.shaderWarmups,
    batchCacheEntries: perfStats.batchCache.entries,
    batchCacheMb: perfStats.batchCache.estimatedBytes / (1024 * 1024),
    batchCacheHits: perfStats.batchCache.hits,
    batchCacheMisses: perfStats.batchCache.misses,
    batchCacheEvictions: perfStats.batchCache.evictions,
    batchCacheEvents: batchCacheEventsSnapshot(),
    switchDetail: lastSwitchPhaseDetail()
      ? { ...lastSwitchPhaseDetail()! }
      : null,
    preloadDetail: preloadDetailSnapshot(),
    backgroundCompileActive: isBackgroundCompileActive(),
    drawCalls: perfStats.drawCalls,
    triangles: perfStats.triangles,
    geometries: perfStats.geometries,
    textures: perfStats.textures,
    programs: perfStats.programs,
    dpr: perfStats.dpr,
    hasSample: perfStats.updatedAt > 0,
    profilerLines: [...profilerStats.entries()].map(
      ([id, aggregate]) =>
        `${id}: ${aggregate.commits} commits, avg ${(
          aggregate.totalActualMs / Math.max(1, aggregate.commits)
        ).toFixed(2)} ms, max ${aggregate.maxActualMs.toFixed(2)} ms`,
    ),
  };
}

/**
 * DOM half of the perf overlay. Always mounted (it owns the Shift+P
 * shortcut) but renders nothing and runs no timers while perf mode is
 * off. While on, it polls the probe's stats bag twice a second instead
 * of subscribing per frame, to keep measurement overhead negligible.
 */
export function PerfOverlay() {
  const perfEnabled = usePerfMode();
  const currentArea = useGameStore((state) => state.currentArea);
  const [snapshot, setSnapshot] = useState<OverlaySnapshot>(takeSnapshot);
  const [copied, setCopied] = useState(false);

  useEffect(() => installPerfModeShortcut(), []);

  useEffect(() => {
    if (!perfEnabled) return;
    resetPerfStats();
    // Show the first snapshot immediately instead of after one interval.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setSnapshot(takeSnapshot());
    const timer = window.setInterval(() => {
      setSnapshot(takeSnapshot());
    }, 500);
    return () => window.clearInterval(timer);
  }, [perfEnabled]);

  if (!perfEnabled) return null;

  const copySnapshot = async () => {
    const payload = {
      buildId: BUILD_ID,
      area: currentArea,
      areaLabel: areaLabel(currentArea),
      fps: Number(snapshot.fps.toFixed(1)),
      frameAvgMs: Number(snapshot.avgMs.toFixed(2)),
      frameP95Ms: Number(snapshot.p95Ms.toFixed(2)),
      frameSamples: snapshot.sampleCount,
      drawCalls: snapshot.drawCalls,
      triangles: snapshot.triangles,
      geometries: snapshot.geometries,
      textures: snapshot.textures,
      programs: snapshot.programs,
      dpr: Number(snapshot.dpr.toFixed(3)),
      cpuAvgMs: Number(snapshot.cpuAvgMs.toFixed(2)),
      cpuP95Ms: Number(snapshot.cpuP95Ms.toFixed(2)),
      hitches: {
        maxFrameMs: Number(snapshot.maxFrameMs.toFixed(1)),
        maxAtSec:
          snapshot.maxFrameAtSec >= 0
            ? Number(snapshot.maxFrameAtSec.toFixed(1))
            : null,
        maxPhase: snapshot.maxFramePhase || null,
        maxPhaseDetail: snapshot.maxFramePhaseDetail || null,
        over50: snapshot.hitchOver50Count,
        over100: snapshot.hitchOver100Count,
      },
      dprLadder: {
        index: snapshot.dprLadderIndex,
        length: snapshot.dprLadderLength,
        atFloor: snapshot.dprAtFloor,
        emaMs: Number(snapshot.dprEmaMs.toFixed(1)),
      },
      lastAreaSwitchMs: Number(snapshot.lastAreaSwitchMs.toFixed(1)),
      areaSwitchCount: snapshot.areaSwitchCount,
      deviceTier: snapshot.deviceTier,
      deviceTierReason: snapshot.deviceTierReason,
      startDeviceTier: snapshot.startDeviceTier || null,
      tierChangeCount: snapshot.tierChangeCount,
      lastTierChangeReason: snapshot.lastTierChangeReason || null,
      lastTierChangeAtSec:
        snapshot.lastTierChangeAtSec >= 0
          ? Number(snapshot.lastTierChangeAtSec.toFixed(1))
          : null,
      tierTransitions: snapshot.tierTransitions.map((t) => ({
        from: t.from,
        to: t.to,
        reason: t.reason,
        atSec: Number(t.atSec.toFixed(1)),
      })),
      sceneCounts: {
        meshes: snapshot.sceneMeshes,
        visibleMeshes: snapshot.sceneVisibleMeshes,
        instancedMeshes: snapshot.sceneInstancedMeshes,
        instances: snapshot.sceneInstances,
      },
      // Sanitisiert: Schätzung aus fremden Frames (größer als
      // Gesamtzahl) wird null statt Schatten ~450/Main ~0.
      shadowDrawCallsEstimate:
        sanitizeDrawCallSplit(
          snapshot.drawCalls,
          snapshot.shadowDrawCallsEstimate,
        )?.shadow ?? null,
      mainDrawCallsEstimate:
        sanitizeDrawCallSplit(
          snapshot.drawCalls,
          snapshot.shadowDrawCallsEstimate,
        )?.main ?? null,
      deviceTierSource: snapshot.deviceTierSource || null,
      learnedTier: snapshot.learnedTier || null,
      learnedTierSource: snapshot.learnedTierSource || null,
      learnedTierExpiresAt:
        snapshot.learnedTierExpiresAt > 0
          ? new Date(snapshot.learnedTierExpiresAt).toISOString()
          : null,
      qualityOverride: snapshot.qualityOverride,
      qualityOverrideExpiresAt:
        snapshot.qualityOverrideExpiresAt > 0
          ? new Date(snapshot.qualityOverrideExpiresAt).toISOString()
          : null,
      renderer: snapshot.renderer,
      deviceMemoryGb: snapshot.deviceMemoryGb || null,
      hardwareConcurrency: snapshot.hardwareConcurrency || null,
      screen: [window.screen?.width ?? 0, window.screen?.height ?? 0],
      lights: {
        realPoint: snapshot.realPointLights,
        realSpot: snapshot.realSpotLights,
        totalPoint: snapshot.totalPointLights,
        totalSpot: snapshot.totalSpotLights,
        poolOverflow: snapshot.lightPoolOverflow,
        suppressedPoint: snapshot.suppressedPointLights,
        suppressedSpot: snapshot.suppressedSpotLights,
      },
      shaderCompile: {
        lastMs: Number(snapshot.lastCompileMs.toFixed(1)),
        count: snapshot.compileCount,
      },
      terrainCache: {
        entries: snapshot.terrainCacheEntries,
        hits: snapshot.terrainCacheHits,
        misses: snapshot.terrainCacheMisses,
      },
      textureCache: {
        hits: snapshot.cacheHits,
        generations: snapshot.cacheGenerations,
        generationMs: Number(snapshot.cacheGenerationMs.toFixed(1)),
        cachedSets: snapshot.cachedTextureSets,
        estimatedMb: Number(snapshot.estimatedTextureMb.toFixed(1)),
      },
      // Perf-Pass 5, Paket A (additiv): Prebake-Laden vs. Cache-Hit
      // vs. Generierungs-Fallback.
      texturePrebake: {
        ...perfStats.texturePrebake,
        loadMs: Math.round(perfStats.texturePrebake.loadMs),
      },
      // Perf-Pass 4, Paket A (additiv): letzter Wechsel mit
      // Phasen-Zeiten, Historie, Nachbar-Preload, Batch-Cache.
      areaSwitch: snapshot.lastAreaSwitch
        ? {
            ...snapshot.lastAreaSwitch,
            veilMs: Math.round(snapshot.lastAreaSwitch.veilMs),
            moduleMs: Math.round(snapshot.lastAreaSwitch.moduleMs),
            textureMs: Math.round(snapshot.lastAreaSwitch.textureMs),
            terrainMs: Math.round(snapshot.lastAreaSwitch.terrainMs),
            mountMs: Math.round(snapshot.lastAreaSwitch.mountMs),
            batchMs: Math.round(snapshot.lastAreaSwitch.batchMs),
            compileMs: Math.round(snapshot.lastAreaSwitch.compileMs),
            revealMs: Math.round(snapshot.lastAreaSwitch.revealMs),
            totalMs: Math.round(snapshot.lastAreaSwitch.totalMs),
            atSec: Number(snapshot.lastAreaSwitch.atSec.toFixed(1)),
          }
        : null,
      areaSwitchHistory: perfStats.areaSwitchHistory.map((record) => ({
        areaId: record.areaId,
        areaNumber: record.areaNumber,
        kind: record.kind,
        firstVisitSession: record.firstVisitSession,
        firstVisitEver: record.firstVisitEver,
        totalMs: Math.round(record.totalMs),
        textureMs: Math.round(record.textureMs),
        terrainMs: Math.round(record.terrainMs),
        mountMs: Math.round(record.mountMs),
        batchMs: Math.round(record.batchMs),
        compileMs: Math.round(record.compileMs),
        textureKindsGenerated: record.textureKindsGenerated,
        batchCacheHits: record.batchCacheHits,
        batchCacheMisses: record.batchCacheMisses,
        gateTimedOut: record.gateTimedOut,
        atSec: Number(record.atSec.toFixed(1)),
      })),
      preload: {
        areasPrepared: snapshot.preloadAreasPrepared,
        slicesRun: snapshot.preloadSlicesRun,
        slicesDeferred: snapshot.preloadSlicesDeferred,
        runsAborted: snapshot.preloadRunsAborted,
        textureKindsGenerated: snapshot.preloadTextureKinds,
        terrainsBuilt: snapshot.preloadTerrains,
        shaderWarmups: snapshot.preloadShaderWarmups,
      },
      batchCache: {
        entries: snapshot.batchCacheEntries,
        estimatedMb: Number(snapshot.batchCacheMb.toFixed(1)),
        hits: snapshot.batchCacheHits,
        misses: snapshot.batchCacheMisses,
        hitRate:
          snapshot.batchCacheHits + snapshot.batchCacheMisses > 0
            ? Number(
                (
                  snapshot.batchCacheHits /
                  (snapshot.batchCacheHits + snapshot.batchCacheMisses)
                ).toFixed(3),
              )
            : null,
        evictions: snapshot.batchCacheEvictions,
        events: snapshot.batchCacheEvents,
      },
      // Perf-Pass 5, Paket B (additiv): Phasen-Detail des letzten
      // Wechsels mit Segmenten (Rest explizit), Compile-Split
      // Sync/Warten, Batch-Wandzeit/Plan, Preload-Gründe.
      switchDetail: snapshot.switchDetail
        ? {
            ...snapshot.switchDetail,
            segments: snapshot.lastAreaSwitch
              ? computeSwitchSegments(
                  snapshot.switchDetail,
                  snapshot.lastAreaSwitch.totalMs,
                )
              : null,
            batchWallMs:
              snapshot.switchDetail.batchFirstStartAtMs > 0 &&
              snapshot.switchDetail.batchLastFinishAtMs > 0
                ? Math.round(
                    snapshot.switchDetail.batchLastFinishAtMs -
                      snapshot.switchDetail.batchFirstStartAtMs,
                  )
                : null,
          }
        : null,
      switchDetailHistory: switchPhaseDetailHistory().map((detail) => ({
        areaId: detail.areaId,
        kind: detail.kind,
        compileSyncMs: Math.round(detail.compileSyncMs),
        compileWaitMs: Math.round(detail.compileWaitMs),
        compileCollectMs: Math.round(detail.compileCollectMs),
        compileVariantsNew: detail.compileVariantsNew,
        compileVariantsCritical: detail.compileVariantsCritical,
        compileVariantsDeferred: detail.compileVariantsDeferred,
        compileProgramsBefore: detail.compileProgramsBefore,
        compileProgramsAfter: detail.compileProgramsAfter,
        compileGateBudgetExceeded: detail.compileGateBudgetExceeded,
        batchPlanMs: Math.round(detail.batchPlanMs),
        gateTimeouts: detail.gateTimeouts,
      })),
      preloadDetail: snapshot.preloadDetail,
      backgroundCompileActive: snapshot.backgroundCompileActive,
      userAgent: navigator.userAgent,
      devicePixelRatio: window.devicePixelRatio,
      viewport: [window.innerWidth, window.innerHeight],
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const lastSwitch = snapshot.lastAreaSwitch;
  const phaseText = (ms: number) => (ms < 0 ? '—' : `${ms.toFixed(0)}`);
  const rows: Array<[string, string]> = snapshot.hasSample
    ? [
        ['Gebiet', areaLabel(currentArea)],
        ['Build', BUILD_ID],
        [
          'Geräteklasse',
          `${snapshot.deviceTier || '?'} (${snapshot.deviceTierReason || 'unbekannt'})${
            snapshot.qualityOverride !== 'auto'
              ? ` ⚠ OVERRIDE=${snapshot.qualityOverride}${
                  snapshot.qualityOverrideExpiresAt > 0
                    ? ` bis ${new Date(
                        snapshot.qualityOverrideExpiresAt,
                      ).toLocaleDateString('de-DE')}`
                    : ''
                }`
              : ''
          }`,
        ],
        [
          'Renderer',
          `${snapshot.renderer || '—'} · RAM ${
            snapshot.deviceMemoryGb > 0
              ? `${snapshot.deviceMemoryGb} GiB`
              : '?'
          } · ${snapshot.hardwareConcurrency || '?'} Kerne`,
        ],
        ['FPS (avg)', snapshot.fps.toFixed(1)],
        ['Frame avg', `${snapshot.avgMs.toFixed(2)} ms`],
        ['Frame p95', `${snapshot.p95Ms.toFixed(2)} ms`],
        [
          'CPU avg/p95',
          snapshot.cpuAvgMs > 0
            ? `${snapshot.cpuAvgMs.toFixed(2)} / ${snapshot.cpuP95Ms.toFixed(2)} ms`
            : '—',
        ],
        [
          'Hänger >50/>100',
          `${snapshot.hitchOver50Count} / ${snapshot.hitchOver100Count} (max ${snapshot.maxFrameMs.toFixed(0)} ms)`,
        ],
        ['Samples', String(snapshot.sampleCount)],
        [
          'Draw Calls',
          (() => {
            const split = sanitizeDrawCallSplit(
              snapshot.drawCalls,
              snapshot.shadowDrawCallsEstimate,
            );
            return `${snapshot.drawCalls}${
              split
                ? ` (Schatten ~${split.shadow}, Main ~${split.main})`
                : ''
            }`;
          })(),
        ],
        [
          'Tier-Start/Wechsel',
          `${snapshot.startDeviceTier || '?'} → ${snapshot.deviceTier || '?'} (#${snapshot.tierChangeCount}${
            snapshot.lastTierChangeAtSec >= 0
              ? ` @ ${snapshot.lastTierChangeAtSec.toFixed(0)} s`
              : ''
          })`,
        ],
        [
          'Gelerntes Tier',
          snapshot.learnedTier
            ? `${snapshot.learnedTier} (${snapshot.learnedTierSource || '?'}${
                snapshot.learnedTierExpiresAt > 0
                  ? `, bis ${new Date(
                      snapshot.learnedTierExpiresAt,
                    ).toLocaleDateString('de-DE')}`
                  : ''
              })`
            : '—',
        ],
        ...(snapshot.lastTierChangeReason
          ? [
              [
                'Demotion',
                `${snapshot.lastTierChangeReason}${
                  snapshot.lastTierChangeAtSec >= 0
                    ? ` @ ${snapshot.lastTierChangeAtSec.toFixed(1)} s`
                    : ''
                }`,
              ] as [string, string],
            ]
          : []),
        [
          'Szene Meshes/Instanzen',
          `${snapshot.sceneVisibleMeshes}/${snapshot.sceneMeshes} sichtbar, ${snapshot.sceneInstancedMeshes} Instanced (${snapshot.sceneInstances.toLocaleString('de-DE')} Inst.)`,
        ],
        ['Dreiecke', snapshot.triangles.toLocaleString('de-DE')],
        ['Geometrien', String(snapshot.geometries)],
        ['Texturen', String(snapshot.textures)],
        ['Programme', String(snapshot.programs)],
        [
          'DPR (adaptiv)',
          `${snapshot.dpr.toFixed(3)}${
            snapshot.dprLadderLength > 0
              ? ` Stufe ${snapshot.dprLadderIndex + 1}/${snapshot.dprLadderLength}${
                  snapshot.dprAtFloor ? ' BODEN' : ''
                } EMA ${snapshot.dprEmaMs.toFixed(0)} ms`
              : ''
          }`,
        ],
        [
          'Weltwechsel',
          snapshot.areaSwitchCount > 0
            ? `${snapshot.lastAreaSwitchMs.toFixed(0)} ms (#${snapshot.areaSwitchCount})`
            : '—',
        ],
        [
          'Letzter Wechsel',
          lastSwitch
            ? `${lastSwitch.areaNumber} · ${lastSwitch.areaId} ${
                lastSwitch.firstVisitSession
                  ? 'ERSTBESUCH (Sitzung)'
                  : 'Wiederbesuch'
              } gesamt ${phaseText(lastSwitch.totalMs)} ms`
            : '—',
        ],
        [
          'Wechsel-Phasen ms',
          lastSwitch
            ? `Veil ${phaseText(lastSwitch.veilMs)} Modul ${phaseText(lastSwitch.moduleMs)} Textur ${phaseText(lastSwitch.textureMs)} Terrain ${phaseText(lastSwitch.terrainMs)} Mount ${phaseText(lastSwitch.mountMs)} Batch ${phaseText(lastSwitch.batchMs)} Compile ${phaseText(lastSwitch.compileMs)}`
            : '—',
        ],
        ...(snapshot.switchDetail && lastSwitch
          ? (() => {
              const detail = snapshot.switchDetail;
              const segments = computeSwitchSegments(
                detail,
                lastSwitch.totalMs,
              );
              const batchWall =
                detail.batchFirstStartAtMs > 0 &&
                detail.batchLastFinishAtMs > 0
                  ? detail.batchLastFinishAtMs - detail.batchFirstStartAtMs
                  : -1;
              return [
                [
                  'Wechsel-Segmente ms',
                  `Veil ${phaseText(segments.veilMs)} Modul ${phaseText(segments.moduleMs)} Prepare ${phaseText(segments.prepareMs)} Apply→Commit ${phaseText(segments.applyToCommitMs)} Commit→Reveal ${phaseText(segments.commitToRevealMs)} Rest ${phaseText(segments.restMs)}`,
                ],
                [
                  'Compile-Split',
                  `Sync ${detail.compileSyncMs.toFixed(0)} ms, Warten ${detail.compileWaitMs.toFixed(0)} ms, Sammeln ${detail.compileCollectMs.toFixed(0)} ms, Varianten neu ${detail.compileVariantsNew} (kritisch ${detail.compileVariantsCritical}, Hintergrund ${detail.compileVariantsDeferred}), Programme ${detail.compileProgramsBefore}→${detail.compileProgramsAfter}${
                    detail.compileGateBudgetExceeded
                      ? ' BUDGET-ABLAUF'
                      : ''
                  }${snapshot.backgroundCompileActive ? ' (Hintergrund läuft)' : ''}`,
                ],
                [
                  'Batch-Wand/Plan',
                  `Wand ${phaseText(batchWall)} ms, Plan ${detail.batchPlanMs.toFixed(0)} ms, CPU-Slices ${lastSwitch.batchMs.toFixed(0)} ms${
                    detail.gateTimeouts.length > 0
                      ? `, Gate-Timeout: ${detail.gateTimeouts.join(',')}`
                      : ''
                  }`,
                ],
              ] as Array<[string, string]>;
            })()
          : []),
        [
          'Preload (Nachbarn)',
          `${snapshot.preloadAreasPrepared.length} Gebiete, ${snapshot.preloadTextureKinds} Texturen, ${snapshot.preloadTerrains} Terrain, ${snapshot.preloadShaderWarmups} Shader, Slices ${snapshot.preloadSlicesRun}/${snapshot.preloadSlicesDeferred} defer${
            snapshot.preloadDetail.stepsTotal > 0
              ? `, Schritt ${snapshot.preloadDetail.stepsDone}/${snapshot.preloadDetail.stepsTotal} ${snapshot.preloadDetail.currentStep}`
              : ''
          }${
            snapshot.preloadDetail.lastDeferReason
              ? `, wartet: ${snapshot.preloadDetail.lastDeferReason}`
              : ''
          }`,
        ],
        [
          'Batch-Cache',
          `${snapshot.batchCacheEntries} Einträge, ${snapshot.batchCacheMb.toFixed(1)} MB, ${snapshot.batchCacheHits} Hits/${snapshot.batchCacheMisses} Misses${
            snapshot.batchCacheHits + snapshot.batchCacheMisses > 0
              ? ` (${Math.round(
                  (snapshot.batchCacheHits /
                    (snapshot.batchCacheHits + snapshot.batchCacheMisses)) *
                    100,
                )} %)`
              : ''
          } (neu ${snapshot.batchCacheEvents['miss-no-entry']}, in-use ${snapshot.batchCacheEvents['miss-in-use']}, invalid ${snapshot.batchCacheEvents['miss-invalid']})`,
        ],
        [
          'Textur-Cache',
          `${snapshot.cachedTextureSets} Sets, ${snapshot.cacheHits} Hits, ${snapshot.cacheGenerations} Gen. (${snapshot.cacheGenerationMs.toFixed(0)} ms)`,
        ],
        ['Textur-VRAM (Schätz.)', `${snapshot.estimatedTextureMb.toFixed(1)} MB`],
        [
          'Lichter (echt/gesamt)',
          `${snapshot.realPointLights}+${snapshot.realSpotLights}S / ${snapshot.totalPointLights}+${snapshot.totalSpotLights}S${
            snapshot.lightPoolOverflow > 0
              ? ` OVERFLOW +${snapshot.lightPoolOverflow}`
              : ''
          }${
            snapshot.suppressedPointLights + snapshot.suppressedSpotLights > 0
              ? ` (Budget: -${snapshot.suppressedPointLights}P/-${snapshot.suppressedSpotLights}S)`
              : ''
          }`,
        ],
        [
          'Shader-Compile',
          snapshot.compileCount > 0
            ? `${snapshot.lastCompileMs.toFixed(0)} ms (#${snapshot.compileCount})`
            : '—',
        ],
        [
          'Terrain-Cache',
          `${snapshot.terrainCacheEntries} Gebiete, ${snapshot.terrainCacheHits} Hits, ${snapshot.terrainCacheMisses} Misses`,
        ],
      ]
    : [
        ['Build', BUILD_ID],
        ['Gebiet', areaLabel(currentArea)],
        [
          'Geräteklasse',
          `${snapshot.deviceTier || '?'} (${snapshot.deviceTierReason || 'unbekannt'})`,
        ],
      ];

  return (
    <div
      className="pointer-events-none fixed left-2 top-2 z-[9999] rounded-md bg-black/70 px-3 py-2 font-mono text-[11px] leading-5 text-lime-200"
      aria-label="Performance-Messwerte"
    >
      <div className="font-bold text-white">Perf (Shift+P aus)</div>
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4">
          <span className="text-lime-200/70">{label}</span>
          <span>{value}</span>
        </div>
      ))}
      {!snapshot.hasSample && <div>warte auf Frames …</div>}
      {snapshot.profilerLines.length > 0 && (
        <div className="mt-1 border-t border-white/20 pt-1">
          {snapshot.profilerLines.map((line) => (
            <div key={line}>{line}</div>
          ))}
        </div>
      )}
      <div className="pointer-events-auto mt-1 flex gap-2">
        <button
          type="button"
          onClick={copySnapshot}
          className="rounded bg-white/15 px-2 py-0.5 text-white"
        >
          {copied ? 'Kopiert' : 'JSON kopieren'}
        </button>
        <button
          type="button"
          onClick={() => {
            resetPerfStats();
            setSnapshot(takeSnapshot());
          }}
          className="rounded bg-white/15 px-2 py-0.5 text-white"
        >
          Reset
        </button>
      </div>
    </div>
  );
}
