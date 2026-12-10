import { useMemo } from 'react';
import { useGameStore } from '../state/useGameStore';
import {
  InstancedContactShadows,
  type ContactShadowPlacement,
} from '../world/ContactShadow';
import { contactShadowRadiusForPlant } from '../world/contactShadow';
import { FlowerPlant3D } from './FlowerPlant3D';

export function GardenPlantsLayer() {
  const currentArea = useGameStore((state) => state.currentArea);
  const plants = useGameStore((state) => state.gardenSave.plants);

  const areaPlants = useMemo(
    () => plants.filter((plant) => plant.areaId === currentArea),
    [plants, currentArea],
  );

  // Ein instanzierter Blob pro Pflanze: verankert Stängel/Blattwerk
  // am Boden, wo die Shadow-Map zu grob ist (oder Schatten aus sind).
  const contactShadows = useMemo<ContactShadowPlacement[]>(
    () =>
      areaPlants.map((plant) => ({
        x: plant.position[0],
        y: plant.position[1] + 0.02,
        z: plant.position[2],
        radius: contactShadowRadiusForPlant(plant.growthProgress),
      })),
    [areaPlants],
  );

  return (
    <group>
      <InstancedContactShadows placements={contactShadows} opacityScale={0.85} />
      {areaPlants.map((plant) => (
        <FlowerPlant3D key={plant.id} plant={plant} />
      ))}
    </group>
  );
}
