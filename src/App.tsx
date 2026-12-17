import { Profiler, type ReactNode } from 'react';
import { GardenHud } from './ui/GardenHud';
import { GardenErrorBoundary } from './ui/GardenErrorBoundary';
import { GardenLoadingScreen } from './ui/GardenLoadingScreen';
import { useGardenLoadingController } from './ui/useGardenLoadingController';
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
  // GardenCanvas (Three/R3F + gesamte Szene) wird dynamisch geladen,
  // damit der Ladebildschirm vor der schweren Szeneninitialisierung
  // steht und der Chunk-Download ein echter Fortschritts-Meilenstein
  // ist. Bis dahin liegt die Gartenkulisse des Ladebildschirms über
  // einem farbigen Platzhalter – keine weiße/leere Fläche.
  const { GardenCanvasComponent, prepareSceneRemount } =
    useGardenLoadingController();

  return (
    <main
      className="relative h-dvh w-full overflow-hidden"
      style={{ backgroundColor: '#1d3b30' }}
    >
      <GardenErrorBoundary onRetry={prepareSceneRemount}>
        <GardenRuntimeControllers />
        <PerfProfiler id="GardenCanvas">
          {GardenCanvasComponent ? (
            <GardenCanvasComponent />
          ) : (
            <div
              aria-hidden="true"
              className="h-dvh w-full"
              style={{
                background:
                  'linear-gradient(180deg, #17352b 0%, #2e5d4b 45%, #7fae8b 78%, #e8d9ae 100%)',
              }}
            />
          )}
        </PerfProfiler>
        <PerfProfiler id="GardenHud">
          <GardenHud />
        </PerfProfiler>
        <PerfOverlay />
      </GardenErrorBoundary>
      <GardenLoadingScreen />
    </main>
  );
}
