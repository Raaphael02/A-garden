import { GardenCanvas } from './world/GardenCanvas';
import { GardenHud } from './ui/GardenHud';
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

export default function App() {
  return (
    <main className="relative h-dvh w-full overflow-hidden">
      <GardenRuntimeControllers />
      <GardenCanvas />
      <GardenHud />
    </main>
  );
}
