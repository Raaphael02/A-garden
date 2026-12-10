/* eslint-disable react-hooks/immutability -- PerfProbe mutates renderer.info (three.js) imperatively; React Compiler is not used. */
import { useEffect } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { perfStats } from './perfMode';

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
    gl.info.reset();
    // Clamp tab-switch / breakpoint spikes so they don't poison avg/p95.
    const frameMs = Math.min(delta * 1000, 250);
    if (frameMs > 0) {
      perfStats.frameTimesMs.push(frameMs);
      if (perfStats.frameTimesMs.length > MAX_FRAME_SAMPLES) {
        perfStats.frameTimesMs.shift();
      }
    }
  }, 0);

  useFrame(() => {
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
