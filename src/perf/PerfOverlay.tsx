import { useEffect, useState } from 'react';
import { useGameStore } from '../state/useGameStore';
import { getProceduralTextureCacheStats } from '../world/proceduralTextures';
import { getTerrainCacheStats } from '../world/areas/terrainResources';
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
      shadowDrawCallsEstimate:
        snapshot.shadowDrawCallsEstimate >= 0
          ? snapshot.shadowDrawCallsEstimate
          : null,
      mainDrawCallsEstimate:
        snapshot.shadowDrawCallsEstimate >= 0
          ? Math.max(
              0,
              snapshot.drawCalls - snapshot.shadowDrawCallsEstimate,
            )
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

  const rows: Array<[string, string]> = snapshot.hasSample
    ? [
        ['Gebiet', currentArea],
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
          `${snapshot.drawCalls}${
            snapshot.shadowDrawCallsEstimate >= 0
              ? ` (Schatten ~${snapshot.shadowDrawCallsEstimate}, Main ~${Math.max(
                  0,
                  snapshot.drawCalls - snapshot.shadowDrawCallsEstimate,
                )})`
              : ''
          }`,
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
        ['Gebiet', currentArea],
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
