/* eslint-disable react-hooks/immutability -- PerfProbe mutates renderer.info (three.js) imperatively; React Compiler is not used. */
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { perfStats, recordHitchSample } from './perfMode';

const MAX_FRAME_SAMPLES = 240;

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
  // CPU-Messung: Zeitstempel in Priorität 0 (vor Sim/Render-Submit,
  // Render läuft Priorität 1), Auswertung in Priorität 2. Misst die
  // Main-Thread-Arbeit pro Frame ohne Vsync-Warten/GPU-Zeit — genau
  // die Größe, die bei DPR am Boden und trotzdem ~20 fps entscheidet,
  // ob CPU oder GPU der Engpass ist. Nur im Perf-Modus gemountet.
  const cpuStartRef = useRef(0);
  const seenFirstFrameRef = useRef(false);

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
      recordHitchSample(perfStats, rawFrameMs);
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
  }, 2);

  return null;
}
