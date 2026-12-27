/* eslint-disable react-hooks/immutability -- PerfProbe mutates renderer.info (three.js) imperatively; React Compiler is not used. */
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import {
  countSceneObjects,
  estimateShadowDrawCalls,
  perfStats,
  recordHitchSample,
  resolveHitchPhase,
  type SceneCountNode,
} from './perfMode';
import { currentMilestone, useLoadingStore } from '../state/loadingStore';

const MAX_FRAME_SAMPLES = 240;
/** Szenen-Traverse nur alle n Frames (nur Perf-Modus, ~2k Objekte). */
const SCENE_COUNT_INTERVAL_FRAMES = 30;

/**
 * In-canvas half of the perf overlay; mounted only in perf mode.
 *
 * renderer.info normally auto-resets on every gl.render() call, so with
 * the EffectComposer (RenderPass + bloom mips + OutputPass) it would only
 * describe the final fullscreen quad. While mounted we therefore disable
 * autoReset, reset manually before the render pass (priority 0) and read
 * the accumulated counters after it (priority 2, i.e. after
 * PostProcessingEffects' priority-1 render). Draw calls / triangles thus
 * include the shadow pass and all post-processing passes — comparable
 * across scenes, but not "scene-only" numbers. See docs/performance.md.
 */
export function PerfProbe() {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  // CPU-Messung: Zeitstempel in Priorität 0 (vor Sim/Render-Submit,
  // Render läuft Priorität 1), Auswertung in Priorität 2. Misst die
  // Main-Thread-Arbeit pro Frame ohne Vsync-Warten/GPU-Zeit — genau
  // die Größe, die bei DPR am Boden und trotzdem ~20 fps entscheidet,
  // ob CPU oder GPU der Engpass ist. Nur im Perf-Modus gemountet.
  const cpuStartRef = useRef(0);
  const seenFirstFrameRef = useRef(false);
  const frameCountRef = useRef(0);
  /**
   * Rendert der kommende Frame die Schattenkarte neu? Abgelesen in
   * Priorität 0,75 — nach ShadowUpdateThrottle (0,5, setzt
   * needsUpdate), vor dem Composer-Render (1). three.js bietet
   * keinen Hook zwischen Schatten- und Hauptpass; die Aufteilung
   * Main/Schatten entsteht deshalb aus dem Vergleich von Frames
   * mit/ohne Schatten-Update (Low-Throttle: jeder zweite Frame),
   * ohne Eingriff in den Renderpfad. In High (Update jeden Frame)
   * bleibt die Schätzung ehrlich „unbekannt" (-1).
   */
  const shadowWillUpdateRef = useRef(false);

  useEffect(() => {
    const previousAutoReset = gl.info.autoReset;
    gl.info.autoReset = false;
    gl.info.reset();
    return () => {
      gl.info.autoReset = previousAutoReset;
      gl.info.reset();
    };
  }, [gl]);

  useFrame((_, delta) => {
    cpuStartRef.current = performance.now();
    gl.info.reset();
    const rawFrameMs = delta * 1000;
    // Erster Frame nach Mount: Delta ist Anlaufzeit, kein Hänger.
    if (seenFirstFrameRef.current) {
      // Phase/Zeitpunkt nur für einen neuen Max-Hitch bestimmen
      // (Store-Lesung nicht pro Frame): So wird ein Sekunden-
      // Blocker Start/Veil/Area-Wechsel/Laufzeit zuordenbar.
      if (rawFrameMs > perfStats.maxFrameMs) {
        const flow = useLoadingStore.getState().flow;
        const milestone = currentMilestone(flow);
        recordHitchSample(perfStats, rawFrameMs, {
          atSec: performance.now() / 1000,
          phase: resolveHitchPhase(flow?.kind ?? null, milestone?.id ?? null),
          detail: flow
            ? `${flow.kind}:${milestone?.id ?? 'complete'}`
            : 'runtime',
        });
      } else {
        recordHitchSample(perfStats, rawFrameMs);
      }
    } else {
      seenFirstFrameRef.current = true;
    }
    // Clamp tab-switch / breakpoint spikes so they don't poison avg/p95.
    const frameMs = Math.min(rawFrameMs, 250);
    if (frameMs > 0) {
      perfStats.frameTimesMs.push(frameMs);
      if (perfStats.frameTimesMs.length > MAX_FRAME_SAMPLES) {
        perfStats.frameTimesMs.shift();
      }
    }
  }, 0);

  useFrame(() => {
    shadowWillUpdateRef.current =
      gl.shadowMap.enabled &&
      (gl.shadowMap.autoUpdate || gl.shadowMap.needsUpdate);
  }, 0.75);

  useFrame(() => {
    if (cpuStartRef.current > 0) {
      const cpuMs = performance.now() - cpuStartRef.current;
      if (cpuMs > 0 && cpuMs < 1000) {
        perfStats.cpuTimesMs.push(cpuMs);
        if (perfStats.cpuTimesMs.length > MAX_FRAME_SAMPLES) {
          perfStats.cpuTimesMs.shift();
        }
      }
      cpuStartRef.current = 0;
    }
    perfStats.drawCalls = gl.info.render.calls;
    perfStats.triangles = gl.info.render.triangles;
    perfStats.geometries = gl.info.memory.geometries;
    perfStats.textures = gl.info.memory.textures;
    perfStats.programs = gl.info.programs?.length ?? 0;
    perfStats.dpr = gl.getPixelRatio();
    perfStats.updatedAt = performance.now();
    if (shadowWillUpdateRef.current) {
      perfStats.drawCallsWithShadowUpdate = perfStats.drawCalls;
    } else if (gl.shadowMap.enabled) {
      perfStats.drawCallsWithoutShadowUpdate = perfStats.drawCalls;
    }
    perfStats.shadowDrawCallsEstimate = estimateShadowDrawCalls(
      perfStats.drawCallsWithShadowUpdate,
      perfStats.drawCallsWithoutShadowUpdate,
    );
    frameCountRef.current += 1;
    if (frameCountRef.current % SCENE_COUNT_INTERVAL_FRAMES === 1) {
      const counts = countSceneObjects(
        scene as unknown as SceneCountNode,
      );
      perfStats.sceneMeshes = counts.meshes;
      perfStats.sceneVisibleMeshes = counts.visibleMeshes;
      perfStats.sceneInstancedMeshes = counts.instancedMeshes;
      perfStats.sceneInstances = counts.instances;
    }
  }, 2);

  return null;
}
