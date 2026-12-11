import { useEffect, useMemo, useRef } from 'react';
import { type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { getDecorationInventoryKey } from '../../editor/decorationCatalog';
import { getSeedInventoryKey } from '../../growth/starterGarden';
import type { PlantingHoverTarget } from '../../plants/PlantingGhostRing';
import { useGameStore } from '../../state/useGameStore';
import {
  checkDecorationPlacement,
  checkPlantPlacement,
} from '../placementValidation';
import { getProceduralTextureSet } from '../proceduralTextures';
import {
  buildTerrainShaderChunks,
  getAreaGroundProfile,
  groundTextureRepeat,
} from '../areaGroundProfile';
import {
  FIRST_MEADOW_SIZE,
  getAreaHeight,
  getAreaVertexColor,
  getExpandedAreaWalkSurfaceHeight,
} from '../terrainMath';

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

  const terrainGeometry = useMemo(() => {
    const segments = 192;
    const geometry = new THREE.PlaneGeometry(
      FIRST_MEADOW_SIZE,
      FIRST_MEADOW_SIZE,
      segments,
      segments,
    );
    geometry.rotateX(-Math.PI / 2);

    const posAttr = geometry.attributes.position as THREE.BufferAttribute;
    const vertexCount = posAttr.count;
    const colors = new Float32Array(vertexCount * 3);
    const tempColor = new THREE.Color();

    for (let i = 0; i < vertexCount; i++) {
      const x = posAttr.getX(i);
      const z = posAttr.getZ(i);
      const y = getAreaHeight(currentArea, x, z);
      posAttr.setY(i, y);

      getAreaVertexColor(currentArea, x, z, y, tempColor);
      colors[i * 3] = tempColor.r;
      colors[i * 3 + 1] = tempColor.g;
      colors[i * 3 + 2] = tempColor.b;
    }

    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();

    return geometry;
  }, [currentArea]);

  // Boden-Identität je Welt (areaGroundProfile): eigenes Material,
  // Weltmaß-Kachelung und Akzente statt überall derselben Wiese.
  const groundProfile = getAreaGroundProfile(currentArea);
  const groundTex = useMemo(() => {
    const repeat = groundTextureRepeat(groundProfile, FIRST_MEADOW_SIZE);
    // Anisotropie/Filter kommen aus dem Textur-System (Paket C:
    // 16/8/4 je Stufe, Three klemmt auf die Geräte-Capability).
    // Kein lokaler Override mehr: Der alte Cap auf 8 hat die
    // Boden-Schärfe im flachen Winkel begrenzt und durch abweichende
    // Sampling-Parameter einen zweiten GPU-Upload derselben Textur
    // erzeugt.
    return getProceduralTextureSet(groundProfile.textureKind, repeat, repeat);
  }, [groundProfile]);

  const normalScale = useMemo(
    () =>
      new THREE.Vector2(groundProfile.normalScale, groundProfile.normalScale),
    [groundProfile],
  );

  const terrainMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: groundTex.map,
      normalMap: groundTex.normalMap,
      normalScale,
      roughnessMap: groundTex.roughnessMap,
      aoMap: groundTex.aoMap,
      aoMapIntensity: groundProfile.aoMapIntensity,
      roughness: groundProfile.roughness,
      metalness: 0.0,
    });

    // Weltprofil-Shader (areaGroundProfile): Akzentfarben, Hang- und
    // Nässe-Verhalten, Anti-Kachel-Detail je Welt statt globaler
    // Konstanten für alle 9 Welten.
    const chunks = buildTerrainShaderChunks(groundProfile);
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', chunks.vertexCommon)
        .replace('#include <worldpos_vertex>', chunks.vertexWorldPos);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', chunks.fragmentCommon)
        .replace('#include <color_fragment>', chunks.fragmentColor)
        .replace(
          '#include <roughnessmap_fragment>',
          chunks.fragmentRoughness,
        );
    };
    mat.customProgramCacheKey = () => `garden-terrain-micro-v4-${currentArea}`;
    return mat;
  }, [groundTex, normalScale, groundProfile, currentArea]);

  useEffect(() => {
    return () => {
      terrainGeometry.dispose();
      terrainMaterial.dispose();
    };
  }, [terrainGeometry, terrainMaterial]);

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
