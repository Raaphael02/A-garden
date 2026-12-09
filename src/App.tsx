import { Profiler, type ReactNode } from 'react';
import { GardenCanvas } from './world/GardenCanvas';
import { GardenHud } from './ui/GardenHud';
import { PerfOverlay } from './perf/PerfOverlay';
import { isPerfModeEnabled, recordProfilerRender } from './perf/perfMode';
import { useGardenPersistence } from './storage/useGardenPersistence';
import { useGrowthSimulation } from './growth/useGrowthSimulation';

/**
 * Keeps store subscriptions for persistence and growth inside a leaf
 * component. State changes therefore do not re-render the canvas or HUD
 * merely because autosave bookkeeping changed.
 */
function GardenRuntimeControllers() {
  useGardenPersistence();
  useGrowthSimulation();
  return null;
}

/**
 * React <Profiler> around Canvas/HUD for perf mode (?perf=1 / Shift+P,
 * see docs/performance.md). The Profiler stays mounted permanently and
 * only its onRender recording is gated on perf mode: conditionally
 * inserting it would remount the subtree on toggle, recreating the
 * WebGL canvas. In production builds Profiler is a no-op anyway; in
 * development it adds only commit timing. Note the Canvas profiler
 * measures the DOM commit of <GardenCanvas>, not the R3F scene tree
 * (separate reconciler root inside the canvas).
 */
function PerfProfiler({
  id,
  children,
}: {
  id: string;
  children: ReactNode;
}) {
  return (
    <Profiler
      id={id}
      onRender={(profilerId, phase, actualDuration, baseDuration) => {
        if (isPerfModeEnabled()) {
          recordProfilerRender(
            profilerId,
            phase,
            actualDuration,
            baseDuration,
          );
        }
      }}
    >
      {children}
    </Profiler>
  );
}

export default function App() {
  return (
    <main className="relative h-dvh w-full overflow-hidden">
      <GardenRuntimeControllers />
      <PerfProfiler id="GardenCanvas">
        <GardenCanvas />
      </PerfProfiler>
      <PerfProfiler id="GardenHud">
        <GardenHud />
      </PerfProfiler>
      <PerfOverlay />
    </main>
  );
}
