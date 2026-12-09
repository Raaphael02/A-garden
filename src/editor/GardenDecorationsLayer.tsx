import { useGameStore } from '../state/useGameStore';
import { DecorationItem3D } from './DecorationItem3D';

export function GardenDecorationsLayer() {
  const currentArea = useGameStore((state) => state.currentArea);
  const decorations = useGameStore((state) => state.gardenSave.decorations);

  const areaDecorations = decorations.filter((d) => d.areaId === currentArea);

  return (
    <group>
      {areaDecorations.map((deco) => (
        <DecorationItem3D key={deco.id} decoration={deco} />
      ))}
    </group>
  );
}
