import { useGameStore } from '../state/useGameStore';
import { FlowerPlant3D } from './FlowerPlant3D';

export function GardenPlantsLayer() {
  const currentArea = useGameStore((state) => state.currentArea);
  const plants = useGameStore((state) => state.gardenSave.plants);

  const areaPlants = plants.filter((plant) => plant.areaId === currentArea);

  return (
    <group>
      {areaPlants.map((plant) => (
        <FlowerPlant3D key={plant.id} plant={plant} />
      ))}
    </group>
  );
}
