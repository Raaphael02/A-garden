import { useEffect, useMemo, useRef } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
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
  const { gl } = useThree();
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
    const set = getProceduralTextureSet(
      groundProfile.textureKind,
      repeat,
      repeat,
    );
    const maxAniso = Math.min(8, gl.capabilities.getMaxAnisotropy());
    set.map.anisotropy = maxAniso;
    set.normalMap.anisotropy = maxAniso;
    set.roughnessMap.anisotropy = maxAniso;
    set.aoMap.anisotropy = maxAniso;
    return set;
  }, [gl, groundProfile]);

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

    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vTerrainWorldPos;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vTerrainWorldPos;
           float tNoise(vec2 p) {
             return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
           }
           float tSmoothNoise(vec2 p) {
             vec2 i = floor(p);
             vec2 f = fract(p);
             f = f * f * (3.0 - 2.0 * f);
             float a = tNoise(i);
             float b = tNoise(i + vec2(1.0, 0.0));
             float c = tNoise(i + vec2(0.0, 1.0));
             float d = tNoise(i + vec2(1.0, 1.0));
             return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
           }
           float tFbm(vec2 p) {
             float v = 0.0;
             float a = 0.5;
             for (int k = 0; k < 3; k++) {
               v += a * tSmoothNoise(p);
               p *= 2.07;
               a *= 0.5;
             }
             return v;
           }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           vec2 wp = vTerrainWorldPos.xz;
           float macroPatch = tFbm(wp * 0.19);
           float mossNoise = tFbm(wp * 0.62 + vec2(13.7, -8.2));
           float bladeDetail = tSmoothNoise(wp * 3.8 + vec2(macroPatch * 2.0));
           float dampHollow = smoothstep(0.08, -0.24, vTerrainWorldPos.y);
           // Lush moss pockets in shaded/lower hollows and natural grass variation
           float mossMask = clamp((mossNoise - 0.54) * 2.1 + dampHollow * 0.45, 0.0, 0.65);
           vec3 mossTint = vec3(0.46, 0.64, 0.41);
           vec3 sunlitClover = vec3(0.76, 0.88, 0.54);
           vec3 loamFlecks = vec3(0.62, 0.54, 0.42);
           diffuseColor.rgb *= mix(0.88, 1.12, macroPatch * 0.65 + bladeDetail * 0.35);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * mossTint * 1.38, mossMask * 0.62 * ${groundProfile.mossAccent.toFixed(2)});
           float cloverMask = smoothstep(0.66, 0.86, tSmoothNoise(wp * 0.44 + vec2(-5.1, 9.3)));
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * sunlitClover * 1.16, cloverMask * 0.35 * ${groundProfile.cloverAccent.toFixed(2)});
           float earthMask = smoothstep(0.76, 0.94, tSmoothNoise(wp * 0.92 + vec2(4.4, 2.2))) * (1.0 - dampHollow * 0.5);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * loamFlecks * 1.24, earthMask * 0.38 * ${groundProfile.earthAccent.toFixed(2)});`,
        );
    };
    mat.customProgramCacheKey = () => `garden-terrain-micro-v2-${currentArea}`;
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
