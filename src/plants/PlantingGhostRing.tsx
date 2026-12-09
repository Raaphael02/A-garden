import { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getDecorationDefinition } from '../editor/decorationCatalog';
import { useGameStore } from '../state/useGameStore';
import {
  checkDecorationPlacement,
  checkPlantPlacement,
} from '../world/placementValidation';
import { getAreaHeight } from '../world/terrainMath';

export interface PlantingHoverTarget {
  x: number;
  z: number;
  visible: boolean;
}

export function PlantingGhostRing({
  hoverTargetRef,
}: {
  hoverTargetRef: React.MutableRefObject<PlantingHoverTarget>;
}) {
  const currentArea = useGameStore((state) => state.currentArea);
  const activeTool = useGameStore((state) => state.activeTool);
  const selectedDecorationItemId = useGameStore(
    (state) => state.selectedDecorationItemId,
  );
  const movingDecorationId = useGameStore((state) => state.movingDecorationId);
  const plants = useGameStore((state) => state.gardenSave.plants);
  const decorations = useGameStore((state) => state.gardenSave.decorations);

  const ringRef = useRef<THREE.Mesh>(null);
  const matRef = useRef<THREE.MeshBasicMaterial>(null);

  useFrame(() => {
    const ring = ringRef.current;
    const mat = matRef.current;
    if (!ring || !mat) return;

    const hover = hoverTargetRef.current;
    const isPlacementTool = activeTool === 'plant' || activeTool === 'edit';
    if (!isPlacementTool || !hover.visible) {
      ring.visible = false;
      return;
    }

    const y = getAreaHeight(currentArea, hover.x, hover.z) + 0.032;
    ring.visible = true;
    ring.position.set(hover.x, y, hover.z);

    if (activeTool === 'plant') {
      ring.scale.setScalar(1);
      const check = checkPlantPlacement(
        hover.x,
        hover.z,
        plants,
        decorations,
        currentArea,
      );
      mat.color.set(check.valid ? '#e6f5cc' : '#e88b7d');
    } else {
      const movingDeco = movingDecorationId
        ? decorations.find((d) => d.id === movingDecorationId)
        : null;
      const itemId = movingDeco ? movingDeco.itemId : selectedDecorationItemId;
      const def = getDecorationDefinition(itemId);
      const scale = ((def?.footprintRadius ?? 0.5) / 0.22) * 0.88;
      ring.scale.setScalar(Math.max(1.2, scale));

      const check = checkDecorationPlacement(
        hover.x,
        hover.z,
        itemId,
        decorations,
        plants,
        movingDecorationId ?? undefined,
        currentArea,
      );
      mat.color.set(check.valid ? '#f7eab2' : '#e88b7d');
    }
  });

  return (
    <mesh ref={ringRef} visible={false} rotation={[-Math.PI / 2, 0, 0]}>
      <ringGeometry args={[0.16, 0.22, 28]} />
      <meshBasicMaterial ref={matRef} color="#e6f5cc" transparent opacity={0.85} />
    </mesh>
  );
}
