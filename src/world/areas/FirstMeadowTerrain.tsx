import { useMemo, useRef } from 'react';
import { type ThreeEvent } from '@react-three/fiber';
import { getDecorationInventoryKey } from '../../editor/decorationCatalog';
import { getSeedInventoryKey } from '../../growth/starterGarden';
import type { PlantingHoverTarget } from '../../plants/PlantingGhostRing';
import { useGameStore } from '../../state/useGameStore';
import {
  checkDecorationPlacement,
  checkPlantPlacement,
} from '../placementValidation';
import { getExpandedAreaWalkSurfaceHeight, getAreaHeight } from '../terrainMath';
import { getTerrainResources } from './terrainResources';

const INVALID_REASON_MESSAGES = {
  'out-of-bounds': 'Hier ist der Rand der Wiese – bleib etwas näher bei der Lichtung.',
  water: 'Direkt im Teich kann das nicht platziert werden.',
  prop: 'Dieser Platz ist bereits belegt.',
  path: 'Der Gartenweg bleibt am besten frei.',
  crowded: 'Hier steht bereits etwas ganz nah.',
} as const;

export function FirstMeadowTerrain({
  hoverTargetRef,
}: {
  hoverTargetRef: React.MutableRefObject<PlantingHoverTarget>;
}) {
  const currentArea = useGameStore((state) => state.currentArea);
  const lastMoveTsRef = useRef(0);

  // Geometrie + Material kommen aus dem Gebiets-Cache
  // (terrainResources): einmal pro Welt erzeugt (oder idle
  // vorgeladen), beim Wiedereintritt ohne Neugenerierung,
  // Re-Upload und Shader-Rekompilierung wiederverwendet. Hier
  // wird bewusst nichts disposed – der Cache besitzt die
  // Ressourcen und gibt sie nur bei Eviction frei.
  const { geometry: terrainGeometry, material: terrainMaterial } =
    useMemo(() => getTerrainResources(currentArea), [currentArea]);

  const handlePointerMove = (event: ThreeEvent<PointerEvent>) => {
    const state = useGameStore.getState();
    if (state.activeTool !== 'plant' && state.activeTool !== 'edit') {
      hoverTargetRef.current.visible = false;
      return;
    }
    const now = performance.now();
    if (now - lastMoveTsRef.current < 32) return;
    lastMoveTsRef.current = now;

    hoverTargetRef.current.x = event.point.x;
    hoverTargetRef.current.z = event.point.z;
    hoverTargetRef.current.visible = true;
  };

  const handlePointerOut = () => {
    hoverTargetRef.current.visible = false;
  };

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;

    const state = useGameStore.getState();
    const x = event.point.x;
    const z = event.point.z;
    const baseTerrainY = getAreaHeight(state.currentArea, x, z);
    const y =
      state.currentArea === 'first-meadow'
        ? baseTerrainY
        : getExpandedAreaWalkSurfaceHeight(state.currentArea, x, z, baseTerrainY);

    if (state.activeTool === 'plant') {
      event.stopPropagation();

      const activeBredPacket = state.selectedBredSeedId
        ? (state.gardenSave.bredSeeds ?? []).find(
            (b) => b.id === state.selectedBredSeedId,
          )
        : null;

      if (state.selectedBredSeedId) {
        if (!activeBredPacket || activeBredPacket.count <= 0) {
          state.setActionFeedback('Keine dieser Kreuzungssamen mehr im Beutel.');
          return;
        }
      } else {
        const seedKey = getSeedInventoryKey(state.selectedSeedSpeciesId);
        const seedCount = state.gardenSave.inventory[seedKey] ?? 0;

        if (seedCount <= 0) {
          state.setActionFeedback('Keine Samen dieser Art im Beutel.');
          return;
        }
      }

      const check = checkPlantPlacement(
        x,
        z,
        state.gardenSave.plants,
        state.gardenSave.decorations,
        state.currentArea,
      );
      if (!check.valid && check.reason) {
        state.setActionFeedback(INVALID_REASON_MESSAGES[check.reason]);
        return;
      }

      const planted = state.plantSeed(
        state.selectedSeedSpeciesId,
        [x, y, z],
        state.selectedBredSeedId,
      );
      if (planted) {
        state.spawnWaterSplash([x, y, z]);
      }
      return;
    }

    if (state.activeTool === 'edit') {
      event.stopPropagation();

      if (state.movingDecorationId) {
        const movingDeco = state.gardenSave.decorations.find(
          (d) => d.id === state.movingDecorationId,
        );
        if (!movingDeco) {
          state.setMovingDecorationId(null);
          return;
        }
        const check = checkDecorationPlacement(
          x,
          z,
          movingDeco.itemId,
          state.gardenSave.decorations,
          state.gardenSave.plants,
          movingDeco.id,
          state.currentArea,
        );
        if (!check.valid && check.reason) {
          state.setActionFeedback(INVALID_REASON_MESSAGES[check.reason]);
          return;
        }
        state.moveDecoration(movingDeco.id, [x, y, z]);
        return;
      }

      const decoKey = getDecorationInventoryKey(state.selectedDecorationItemId);
      const decoCount = state.gardenSave.inventory[decoKey] ?? 0;
      if (decoCount <= 0) {
        state.setActionFeedback('Keine Dekoration dieser Art im Beutel.');
        return;
      }

      const check = checkDecorationPlacement(
        x,
        z,
        state.selectedDecorationItemId,
        state.gardenSave.decorations,
        state.gardenSave.plants,
        undefined,
        state.currentArea,
      );
      if (!check.valid && check.reason) {
        state.setActionFeedback(INVALID_REASON_MESSAGES[check.reason]);
        return;
      }

      state.placeDecoration(state.selectedDecorationItemId, [x, y, z]);
    }
  };

  return (
    <mesh
      geometry={terrainGeometry}
      material={terrainMaterial}
      receiveShadow
      onPointerMove={handlePointerMove}
      onPointerOut={handlePointerOut}
      onClick={handleClick}
    />
  );
}
