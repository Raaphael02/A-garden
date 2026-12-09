import { GardenCanvas } from './world/GardenCanvas';
import { GardenHud } from './ui/GardenHud';
import { useGardenPersistence } from './storage/useGardenPersistence';
import { useGrowthSimulation } from './growth/useGrowthSimulation';

export default function App() {
  useGardenPersistence();
  useGrowthSimulation();

  return (
    <main className="relative h-dvh w-full overflow-hidden">
      <GardenCanvas />
      <GardenHud />
    </main>
  );
}
