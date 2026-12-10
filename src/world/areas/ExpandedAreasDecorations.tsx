/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getGraphicsCapabilities } from '../../core/graphics';
import { useGameStore } from '../../state/useGameStore';
import type { AreaId } from '../../storage/saveSchema';
import {
  createAtmosphereFrameState,
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
  resolveAtmosphereFrame,
} from '../atmosphereCatalog';
import {
  lanternEmissiveIntensity,
} from '../lightingCalibration';
import { FairyLightString } from '../props/FairyLightString';
import {
  getSitRootYForSurface,
  SEAT_SURFACE_Y,
} from '../placementGeometry';
import {
  getAreaHeight,
  getWhisperingBrookBridgeDeckY,
  getWhisperingBrookBridgeWorldPoint,
  getWhisperingBrookChannelMetrics,
  getWhisperingBrookSteppingStoneMetrics,
  SECRET_GROVE_SPRING_CENTER,
  SUNLIT_GLADE_OVERLOOK_CENTER,
  SUNLIT_GLADE_OVERLOOK_HEIGHT,
  TREEHOUSE_CORNER_POST_OFFSET,
  TREEHOUSE_DECK_HEIGHT,
  WHISPERING_BROOK_BRIDGE_HALF_W,
  WHISPERING_BROOK_STEPPING_STONES,
  WHISPERING_BROOK_WATERFALL_POOL,
} from '../terrainMath';
import {
  EXPANDED_AREA_BENCHES,
  EXPANDED_AREA_BIRDHOUSES,
  EXPANDED_AREA_FENCES,
  EXPANDED_AREA_LANTERNS,
  EXPANDED_AREA_SHRUBS,
} from './expandedAreaPropLayout';
import {
  createOrganicBoulderGeometry,
  createOrganicGrassClusterGeometry,
  createOrganicMushroomGeometry,
  createOrganicPebbleGeometry,
  createOrganicShrubGeometry,
  createRiverSteppingStoneGeometry,
  createWildflowerSprayGeometry,
} from '../organicGeometries';
import { getProceduralTextureSet } from '../proceduralTextures';

const DECOR_STONE_N = new THREE.Vector2(0.75, 0.75);
const DECOR_WOOD_N = new THREE.Vector2(0.45, 0.45);
const DECOR_FOLIAGE_N = new THREE.Vector2(0.42, 0.42);
const DECOR_MOSS_N = new THREE.Vector2(0.6, 0.6);

function seededRand(seedStart: number) {
  let seed = seedStart;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function getAreaSeedOffset(areaId: AreaId): number {
  switch (areaId) {
    case 'memory-forest':
      return 1031;
    case 'evening-field':
      return 2053;
    case 'star-garden':
      return 3079;
    case 'greenhouse':
      return 4099;
    case 'treehouse':
      return 5113;
    case 'secret-grove':
      return 6143;
    case 'sunlit-glade':
      return 7177;
    case 'whispering-brook':
      return 8209;
    default:
      return 9001;
  }
}

export function ExpandedAreasDecorations({ areaId }: { areaId: AreaId }) {
  const capabilities = useMemo(() => getGraphicsCapabilities(), []);
  const highQuality = useGameStore((state) => state.highQuality);
  const grassRef = useRef<THREE.InstancedMesh>(null);
  const mushroomRef = useRef<THREE.InstancedMesh>(null);
  const rockRef = useRef<THREE.InstancedMesh>(null);
  const flowerRef = useRef<THREE.InstancedMesh>(null);
  const mossRef = useRef<THREE.InstancedMesh>(null);
  const atmosphereState = useMemo(() => createAtmosphereFrameState(), []);

  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  const foliageTex = useMemo(() => getProceduralTextureSet('foliage', 1, 1), []);
  const mossTex = useMemo(() => getProceduralTextureSet('moss', 1, 1), []);
  const plasterTex = useMemo(() => getProceduralTextureSet('plaster', 1, 1), []);

  const benches = useMemo(
    () => EXPANDED_AREA_BENCHES.filter((b) => b.areaId === areaId),
    [areaId],
  );
  const birdhouses = useMemo(
    () => EXPANDED_AREA_BIRDHOUSES.filter((b) => b.areaId === areaId),
    [areaId],
  );
  const lanterns = useMemo(
    () => EXPANDED_AREA_LANTERNS.filter((l) => l.areaId === areaId),
    [areaId],
  );
  const shrubs = useMemo(
    () => EXPANDED_AREA_SHRUBS.filter((s) => s.areaId === areaId),
    [areaId],
  );
  const fences = useMemo(
    () => EXPANDED_AREA_FENCES.filter((f) => f.areaId === areaId),
    [areaId],
  );

  // Skip outdoor instanced meadow grass/rocks inside the conservatory glasshouse
  const outdoor = areaId !== 'greenhouse';

  const grassGeo = useMemo(() => createOrganicGrassClusterGeometry(), []);
  const mushroomGeo = useMemo(() => createOrganicMushroomGeometry(), []);
  const rockGeo = useMemo(() => createOrganicBoulderGeometry(3, 0.34), []);
  const flowerGeo = useMemo(() => createWildflowerSprayGeometry(), []);
  const mossGeo = useMemo(() => createOrganicPebbleGeometry(9, 0.24), []);
  const shrubGeo = useMemo(() => createOrganicShrubGeometry(7), []);
  const brookStepGeoA = useMemo(() => createRiverSteppingStoneGeometry(5), []);
  const brookStepGeoB = useMemo(() => createRiverSteppingStoneGeometry(11), []);

  const grassMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#f2efe8',
        vertexColors: true,
        normalMap: foliageTex.normalMap,
        normalScale: DECOR_FOLIAGE_N,
        roughnessMap: foliageTex.roughnessMap,
        aoMap: foliageTex.aoMap,
        aoMapIntensity: 0.45,
        roughness: 0.8,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    [foliageTex],
  );
  const mushroomMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#f2efe8',
        normalMap: plasterTex.normalMap,
        roughness: 0.54,
        metalness: 0.02,
        sheen: 0.2,
      }),
    [plasterTex],
  );
  const rockMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#f2efe8',
        map: stoneTex.map,
        normalMap: stoneTex.normalMap,
        normalScale: DECOR_STONE_N,
        roughnessMap: stoneTex.roughnessMap,
        aoMap: stoneTex.aoMap,
        aoMapIntensity: 0.45,
        roughness: 0.9,
        metalness: 0.03,
      }),
    [stoneTex],
  );
  const flowerMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#f2efe8',
        roughness: 0.62,
        sheen: 0.28,
        sheenColor: '#fff6e8',
      }),
    [],
  );
  const mossMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#f2efe8',
        map: mossTex.map,
        normalMap: mossTex.normalMap,
        normalScale: DECOR_MOSS_N,
        roughnessMap: mossTex.roughnessMap,
        aoMap: mossTex.aoMap,
        aoMapIntensity: 0.45,
        roughness: 0.94,
      }),
    [mossTex],
  );

  const sharedPropResources = useMemo(() => {
    const lanternPedestalGeo = new THREE.CylinderGeometry(0.13, 0.17, 0.14, 12);
    const lanternPostGeo = new THREE.CylinderGeometry(0.046, 0.062, 1.04, 10);
    const lanternCollarGeo = new THREE.TorusGeometry(0.078, 0.015, 6, 12);
    const lanternGlassGeo = new THREE.CylinderGeometry(0.095, 0.075, 0.23, 10);
    const lanternCapGeo = new THREE.ConeGeometry(0.145, 0.12, 10);
    const lanternStoneMat = new THREE.MeshStandardMaterial({
      color: '#918e84',
      map: stoneTex.map,
      normalMap: stoneTex.normalMap,
      normalScale: DECOR_STONE_N,
      roughness: 0.9,
    });
    const lanternWoodMat = new THREE.MeshStandardMaterial({
      color: '#6b4d35',
      map: woodTex.map,
      normalMap: woodTex.normalMap,
      normalScale: DECOR_WOOD_N,
      roughness: 0.84,
    });
    const lanternIronMat = new THREE.MeshStandardMaterial({
      color: '#3c433d',
      roughness: 0.36,
      metalness: 0.74,
    });
    const lanternGlassMat = new THREE.MeshStandardMaterial({
      color: '#fff3d4',
      emissive: '#ffca6b',
      emissiveIntensity: 1.1,
      roughness: 0.2,
    });

    const bhPostGeo = new THREE.CylinderGeometry(0.042, 0.054, 1.3, 10);
    const bhBodyGeo = new THREE.BoxGeometry(0.26, 0.24, 0.24);
    const bhRoofGeo = new THREE.ConeGeometry(0.24, 0.17, 4);
    const bhHoleGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.02, 12);
    const bhPostMat = new THREE.MeshStandardMaterial({
      color: '#6e4e38',
      map: woodTex.map,
      normalMap: woodTex.normalMap,
      normalScale: DECOR_WOOD_N,
      roughness: 0.86,
    });
    const bhRoofMat = new THREE.MeshStandardMaterial({
      color: '#65432e',
      map: woodTex.map,
      normalMap: woodTex.normalMap,
      normalScale: DECOR_WOOD_N,
      roughness: 0.78,
    });
    const bhHoleMat = new THREE.MeshStandardMaterial({ color: '#211914', roughness: 0.95 });

    const fencePostGeo = new THREE.CylinderGeometry(0.055, 0.068, 0.74, 10);
    const fenceTopRailGeo = new THREE.BoxGeometry(1.68, 0.06, 0.055);
    const fenceLowRailGeo = new THREE.BoxGeometry(1.68, 0.055, 0.05);
    const fencePostMat = new THREE.MeshStandardMaterial({
      color: '#6c4f39',
      map: woodTex.map,
      normalMap: woodTex.normalMap,
      normalScale: DECOR_WOOD_N,
      roughness: 0.88,
    });
    const fenceTopRailMat = new THREE.MeshStandardMaterial({
      color: '#7d5d43',
      map: woodTex.map,
      normalMap: woodTex.normalMap,
      normalScale: DECOR_WOOD_N,
      roughness: 0.84,
    });
    const fenceLowRailMat = new THREE.MeshStandardMaterial({
      color: '#75563e',
      map: woodTex.map,
      normalMap: woodTex.normalMap,
      normalScale: DECOR_WOOD_N,
      roughness: 0.86,
    });

    return {
      lanternPedestalGeo,
      lanternPostGeo,
      lanternCollarGeo,
      lanternGlassGeo,
      lanternCapGeo,
      lanternStoneMat,
      lanternWoodMat,
      lanternIronMat,
      lanternGlassMat,
      bhPostGeo,
      bhBodyGeo,
      bhRoofGeo,
      bhHoleGeo,
      bhPostMat,
      bhRoofMat,
      bhHoleMat,
      fencePostGeo,
      fenceTopRailGeo,
      fenceLowRailGeo,
      fencePostMat,
      fenceTopRailMat,
      fenceLowRailMat,
    };
  }, [stoneTex, woodTex]);

  const grassSpots = useMemo(() => {
    if (!outdoor) return [];
    const rand = seededRand(getAreaSeedOffset(areaId) + 17);
    const items: Array<{ x: number; y: number; z: number; scale: number; rotY: number; color: string }> = [];
    const palette =
      areaId === 'star-garden'
        ? ['#4d6f67', '#5a8278', '#68938b']
        : areaId === 'evening-field'
          ? ['#67874b', '#799959', '#8aa564']
          : ['#5f8d49', '#6e9c54', '#7ea95f'];

    let attempts = 0;
    const targetCount = areaId === 'treehouse' ? 140 : 210;
    while (items.length < targetCount && attempts < 1400) {
      attempts++;
      const angle = rand() * Math.PI * 2;
      const minR = areaId === 'treehouse' ? 4.4 : 2.6;
      const maxR = areaId === 'star-garden' ? 19.5 : 24.5;
      const r = minR + rand() * (maxR - minR);
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;

      if (areaId === 'whispering-brook') {
        if (
          getWhisperingBrookChannelMetrics(x, z).distFromCenter < 1.85 ||
          getWhisperingBrookSteppingStoneMetrics(x, z).distToPath < 0.72 ||
          Math.hypot(
            x - WHISPERING_BROOK_WATERFALL_POOL.x,
            z - WHISPERING_BROOK_WATERFALL_POOL.z,
          ) < 3.2
        ) {
          continue;
        }
      }
      if (areaId === 'secret-grove') {
        if (
          Math.hypot(
            x - SECRET_GROVE_SPRING_CENTER.x,
            z - SECRET_GROVE_SPRING_CENTER.z,
          ) < 2.4
        ) {
          continue;
        }
      }
      if (areaId === 'sunlit-glade') {
        if (
          Math.abs(x - SUNLIT_GLADE_OVERLOOK_CENTER.x) < 2.8 &&
          Math.abs(z - SUNLIT_GLADE_OVERLOOK_CENTER.z) < 2.8
        ) {
          continue;
        }
      }

      items.push({
        x,
        y: getAreaHeight(areaId, x, z) - 0.02,
        z,
        scale: 0.72 + rand() * 0.78,
        rotY: rand() * Math.PI * 2,
        color: palette[items.length % palette.length],
      });
    }
    return items;
  }, [areaId, outdoor]);

  const mushroomSpots = useMemo(() => {
    if (!outdoor) return [];
    const rand = seededRand(getAreaSeedOffset(areaId) + 91);
    const items: Array<{ x: number; y: number; z: number; scale: number; color: string }> = [];
    const capColors =
      areaId === 'star-garden' || areaId === 'secret-grove'
        ? ['#83c8e6', '#a7d7ef', '#e2b98a']
        : ['#d97b62', '#e4b777', '#d89b6e'];

    for (let i = 0; i < 24; i++) {
      const angle = rand() * Math.PI * 2;
      const r = (areaId === 'treehouse' ? 4.8 : 4.2) + rand() * 14.5;
      const cx = Math.cos(angle) * r;
      const cz = Math.sin(angle) * r;
      if (
        areaId === 'whispering-brook' &&
        (getWhisperingBrookChannelMetrics(cx, cz).distFromCenter < 2.0 ||
          getWhisperingBrookSteppingStoneMetrics(cx, cz).distToPath < 0.75 ||
          Math.hypot(
            cx - WHISPERING_BROOK_WATERFALL_POOL.x,
            cz - WHISPERING_BROOK_WATERFALL_POOL.z,
          ) < 3.3)
      ) {
        continue;
      }
      const col = capColors[i % capColors.length];
      items.push({
        x: cx,
        y: getAreaHeight(areaId, cx, cz) - 0.01,
        z: cz,
        scale: 0.8 + rand() * 0.55,
        color: col,
      });
      items.push({
        x: cx + 0.14,
        y: getAreaHeight(areaId, cx + 0.14, cz + 0.09) - 0.01,
        z: cz + 0.09,
        scale: 0.62 + rand() * 0.35,
        color: col,
      });
    }
    return items;
  }, [areaId, outdoor]);

  const rockSpots = useMemo(() => {
    if (!outdoor) return [];
    const rand = seededRand(getAreaSeedOffset(areaId) + 173);
    const items: Array<{ x: number; y: number; z: number; scale: number; rotY: number; color: string }> = [];
    for (let i = 0; i < 16; i++) {
      const ang = (i / 16) * Math.PI * 2 + (rand() - 0.5) * 0.3;
      const r = 7.2 + rand() * 14.5;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (
        areaId === 'sunlit-glade' &&
        Math.abs(x - SUNLIT_GLADE_OVERLOOK_CENTER.x) < 3.2 &&
        Math.abs(z - SUNLIT_GLADE_OVERLOOK_CENTER.z) < 3.2
      ) {
        continue;
      }
      // Rocks previously had no brook exclusion (unlike grass/flowers):
      // one boulder sat in the carved channel bank at (-9.4, -4.84).
      if (
        areaId === 'whispering-brook' &&
        (getWhisperingBrookChannelMetrics(x, z).distFromCenter < 2.0 ||
          getWhisperingBrookSteppingStoneMetrics(x, z).distToPath < 0.88 ||
          Math.hypot(
            x - WHISPERING_BROOK_WATERFALL_POOL.x,
            z - WHISPERING_BROOK_WATERFALL_POOL.z,
          ) < 3.4)
      ) {
        continue;
      }
      items.push({
        x,
        y: getAreaHeight(areaId, x, z) + 0.03,
        z,
        scale: 0.7 + rand() * 0.85,
        rotY: rand() * Math.PI,
        color: i % 2 === 0 ? '#858d83' : '#6c8168',
      });
    }
    return items;
  }, [areaId, outdoor]);

  const flowerSpots = useMemo(() => {
    if (!outdoor) return [];
    const rand = seededRand(getAreaSeedOffset(areaId) + 211);
    const items: Array<{ x: number; y: number; z: number; scale: number; rotY: number; color: string }> = [];
    const palette =
      areaId === 'star-garden'
        ? ['#a7d5f2', '#c8b8f5', '#f5e4b8']
        : areaId === 'evening-field'
          ? ['#bfa6e6', '#e6b2c6', '#f7d58b']
          : ['#f7df8d', '#f4c0d0', '#f2efe8', '#bfd8f8'];

    // Natural clustered flower colonies
    const clusterCount = 12;
    for (let c = 0; c < clusterCount; c++) {
      const ang = rand() * Math.PI * 2;
      const r = (areaId === 'treehouse' ? 4.8 : 3.2) + rand() * 14.5;
      const cx = Math.cos(ang) * r;
      const cz = Math.sin(ang) * r;
      const col = palette[c % palette.length];
      for (let k = 0; k < 4; k++) {
        const x = cx + (rand() - 0.5) * 1.1;
        const z = cz + (rand() - 0.5) * 1.1;
        if (
          areaId === 'whispering-brook' &&
          (getWhisperingBrookChannelMetrics(x, z).distFromCenter < 1.9 ||
            getWhisperingBrookSteppingStoneMetrics(x, z).distToPath < 0.72 ||
            Math.hypot(
              x - WHISPERING_BROOK_WATERFALL_POOL.x,
              z - WHISPERING_BROOK_WATERFALL_POOL.z,
            ) < 3.2)
        ) {
          continue;
        }
        items.push({
          x,
          y: getAreaHeight(areaId, x, z) - 0.015,
          z,
          scale: 0.8 + rand() * 0.6,
          rotY: rand() * Math.PI * 2,
          color: col,
        });
      }
    }
    return items;
  }, [areaId, outdoor]);

  const mossSpots = useMemo(() => {
    if (!outdoor) return [];
    const rand = seededRand(getAreaSeedOffset(areaId) + 331);
    const items: Array<{ x: number; y: number; z: number; scale: number; rotY: number; color: string }> = [];
    for (let i = 0; i < 28; i++) {
      const ang = rand() * Math.PI * 2;
      const r = 4.5 + rand() * 16.5;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      if (
        areaId === 'sunlit-glade' &&
        Math.abs(x - SUNLIT_GLADE_OVERLOOK_CENTER.x) < 3.0 &&
        Math.abs(z - SUNLIT_GLADE_OVERLOOK_CENTER.z) < 3.0
      ) {
        continue;
      }
      // Moss cushions previously had no water exclusion either: several
      // sat submerged in the brook channel / waterfall pool (terrain
      // -0.46, below the -0.18 water surface).
      if (
        areaId === 'whispering-brook' &&
        (getWhisperingBrookChannelMetrics(x, z).distFromCenter < 1.9 ||
          getWhisperingBrookSteppingStoneMetrics(x, z).distToPath < 0.8 ||
          Math.hypot(
            x - WHISPERING_BROOK_WATERFALL_POOL.x,
            z - WHISPERING_BROOK_WATERFALL_POOL.z,
          ) < 3.3)
      ) {
        continue;
      }
      if (
        areaId === 'secret-grove' &&
        Math.hypot(
          x - SECRET_GROVE_SPRING_CENTER.x,
          z - SECRET_GROVE_SPRING_CENTER.z,
        ) < 2.4
      ) {
        continue;
      }
      if (areaId === 'star-garden' && Math.hypot(x, z) < 2.6) {
        continue;
      }
      if (areaId === 'treehouse' && Math.hypot(x, z) < 4.4) {
        continue;
      }
      items.push({
        x,
        y: getAreaHeight(areaId, x, z) - 0.04,
        z,
        scale: 0.9 + rand() * 1.3,
        rotY: rand() * Math.PI * 2,
        color: i % 2 === 0 ? '#5c844a' : '#6c9253',
      });
    }
    return items;
  }, [areaId, outdoor]);

  useEffect(() => {
    const mesh = grassRef.current;
    if (!mesh || grassSpots.length === 0) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    grassSpots.forEach((g, idx) => {
      dummy.position.set(g.x, g.y, g.z);
      dummy.rotation.set(0, g.rotY, 0);
      dummy.scale.set(g.scale, g.scale * 1.08, g.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      color.set(g.color);
      mesh.setColorAt(idx, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [grassSpots]);

  useEffect(() => {
    const mesh = grassRef.current;
    if (!mesh || grassSpots.length === 0) return;
    mesh.count =
      highQuality && !capabilities.isMobile
        ? grassSpots.length
        : Math.max(1, Math.floor(grassSpots.length * 0.65));
  }, [capabilities.isMobile, grassSpots.length, highQuality]);

  useEffect(() => {
    const mesh = mushroomRef.current;
    if (!mesh || mushroomSpots.length === 0) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    mushroomSpots.forEach((m, idx) => {
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set((idx % 3 - 1) * 0.04, idx * 1.1, 0);
      dummy.scale.setScalar(m.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      color.set(m.color);
      mesh.setColorAt(idx, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [mushroomSpots]);

  useEffect(() => {
    const mesh = rockRef.current;
    if (!mesh || rockSpots.length === 0) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    rockSpots.forEach((r, idx) => {
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(0.08, r.rotY, -0.06);
      dummy.scale.set(r.scale * 1.15, r.scale * 0.72, r.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      color.set(r.color);
      mesh.setColorAt(idx, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [rockSpots]);

  useEffect(() => {
    const mesh = flowerRef.current;
    if (!mesh || flowerSpots.length === 0) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    flowerSpots.forEach((f, idx) => {
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.set(0, f.rotY, 0);
      dummy.scale.setScalar(f.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      color.set(f.color);
      mesh.setColorAt(idx, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [flowerSpots]);

  useEffect(() => {
    const mesh = mossRef.current;
    if (!mesh || mossSpots.length === 0) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    mossSpots.forEach((m, idx) => {
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set(0, m.rotY, 0);
      dummy.scale.set(m.scale, m.scale * 0.28, m.scale * 0.9);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      color.set(m.color);
      mesh.setColorAt(idx, color);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [mossSpots]);

  useEffect(() => {
    return () => {
      grassGeo.dispose();
      mushroomGeo.dispose();
      rockGeo.dispose();
      flowerGeo.dispose();
      mossGeo.dispose();
      shrubGeo.dispose();
      brookStepGeoA.dispose();
      brookStepGeoB.dispose();
      grassMat.dispose();
      mushroomMat.dispose();
      rockMat.dispose();
      flowerMat.dispose();
      mossMat.dispose();
      Object.values(sharedPropResources).forEach((res) => res.dispose());
    };
  }, [
    grassGeo,
    mushroomGeo,
    rockGeo,
    flowerGeo,
    mossGeo,
    shrubGeo,
    brookStepGeoA,
    brookStepGeoB,
    grassMat,
    mushroomMat,
    rockMat,
    flowerMat,
    mossMat,
    sharedPropResources,
  ]);

  useFrame(() => {
    const elapsed = getAtmosphereElapsedSec();
    const { rawTimeOfDay, rawWeatherMode } = getEffectiveAtmosphereModes(
      useGameStore.getState(),
      elapsed,
    );
    resolveAtmosphereFrame(rawTimeOfDay, rawWeatherMode, elapsed, atmosphereState);
    const glow = Math.max(0.28, atmosphereState.lanternGlowFactor);
    sharedPropResources.lanternGlassMat.emissiveIntensity = lanternEmissiveIntensity(glow);
  });

  if (areaId === 'first-meadow') return null;

  return (
    <group>
      {/* Instanced Natural Grass Clusters */}
      {grassSpots.length > 0 && (
        <instancedMesh
          ref={grassRef}
          args={[grassGeo, grassMat, grassSpots.length]}
          receiveShadow
        />
      )}

      {/* Instanced Woodland Mushrooms */}
      {mushroomSpots.length > 0 && (
        <instancedMesh
          ref={mushroomRef}
          args={[mushroomGeo, mushroomMat, mushroomSpots.length]}
          castShadow
        />
      )}

      {/* Instanced Weathered Boulders */}
      {rockSpots.length > 0 && (
        <instancedMesh
          ref={rockRef}
          args={[rockGeo, rockMat, rockSpots.length]}
          castShadow
          receiveShadow
        />
      )}

      {/* Instanced Clustered Wildflower Colonies */}
      {flowerSpots.length > 0 && (
        <instancedMesh
          ref={flowerRef}
          args={[flowerGeo, flowerMat, flowerSpots.length]}
          castShadow
        />
      )}

      {/* Instanced Soft Ground Moss Cushions */}
      {mossSpots.length > 0 && (
        <instancedMesh
          ref={mossRef}
          args={[mossGeo, mossMat, mossSpots.length]}
          receiveShadow
        />
      )}

      {/* Sculpted Organic Flowering Shrubs */}
      {shrubs.map((sh) => {
        const y = getAreaHeight(areaId, sh.x, sh.z) - 0.03;
        return (
          <group
            key={sh.id}
            position={[sh.x, y, sh.z]}
            rotation={[0, sh.rotY, 0]}
            scale={sh.scale}
          >
            <mesh geometry={shrubGeo} castShadow receiveShadow>
              <meshPhysicalMaterial
                color={sh.tint}
                vertexColors
                map={foliageTex.map}
                normalMap={foliageTex.normalMap}
                normalScale={DECOR_FOLIAGE_N}
                roughness={0.82}
                sheen={0.26}
                sheenColor="#c6e5a3"
              />
            </mesh>
            {[
              [0.08, 0.56, 0.14, '#f5cfe0'],
              [-0.22, 0.45, 0.2, '#fae49e'],
              [0.24, 0.42, -0.16, '#f6d8e6'],
            ].map(([fx, fy, fz, col], bIdx) => (
              <mesh key={`sh-fl-${bIdx}`} position={[fx as number, fy as number, fz as number]}>
                <sphereGeometry args={[0.062, 10, 8]} />
                <meshPhysicalMaterial color={col as string} roughness={0.55} sheen={0.25} />
              </mesh>
            ))}
          </group>
        );
      })}

      {/* Garden Lantern Posts */}
      {lanterns.map((lan) => {
        const y = getAreaHeight(areaId, lan.x, lan.z) - 0.02;
        return (
          <group key={lan.id} position={[lan.x, y, lan.z]}>
            <mesh
              position={[0, 0.07, 0]}
              geometry={sharedPropResources.lanternPedestalGeo}
              material={sharedPropResources.lanternStoneMat}
              castShadow
              receiveShadow
            />
            <mesh
              position={[0, 0.62, 0]}
              geometry={sharedPropResources.lanternPostGeo}
              material={sharedPropResources.lanternWoodMat}
              castShadow
              receiveShadow
            />
            <mesh
              position={[0, 1.15, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              geometry={sharedPropResources.lanternCollarGeo}
              material={sharedPropResources.lanternIronMat}
            />
            <mesh
              position={[0, 1.27, 0]}
              geometry={sharedPropResources.lanternGlassGeo}
              material={sharedPropResources.lanternGlassMat}
            />
            <mesh
              position={[0, 1.44, 0]}
              geometry={sharedPropResources.lanternCapGeo}
              material={sharedPropResources.lanternIronMat}
              castShadow
            />
          </group>
        );
      })}

      {/* Birdhouses on Timber Posts */}
      {birdhouses.map((bh) => {
        const y = getAreaHeight(areaId, bh.x, bh.z) - 0.02;
        return (
          <group key={bh.id} position={[bh.x, y, bh.z]} rotation={[0, bh.rotY, 0]}>
            <mesh
              position={[0, 0.65, 0]}
              geometry={sharedPropResources.bhPostGeo}
              material={sharedPropResources.bhPostMat}
              castShadow
              receiveShadow
            />
            <mesh
              position={[0, 1.38, 0]}
              geometry={sharedPropResources.bhBodyGeo}
              castShadow
              receiveShadow
            >
              <meshStandardMaterial color={bh.tint} roughness={0.76} />
            </mesh>
            <mesh
              position={[0, 1.56, 0]}
              rotation={[0, Math.PI / 4, 0]}
              geometry={sharedPropResources.bhRoofGeo}
              material={sharedPropResources.bhRoofMat}
              castShadow
            />
            <mesh
              position={[0, 1.38, 0.125]}
              geometry={sharedPropResources.bhHoleGeo}
              material={sharedPropResources.bhHoleMat}
            />
          </group>
        );
      })}

      {/* Cozy Benches & Tea Side-Tables */}
      {benches.map((b) => {
        const y = getAreaHeight(areaId, b.x, b.z) - 0.02;
        const sideTableX = b.x + Math.cos(b.rotY) * 1.12;
        const sideTableZ = b.z - Math.sin(b.rotY) * 1.12;
        const tableY = getAreaHeight(areaId, sideTableX, sideTableZ) - 0.02;
        return (
          <group key={b.id}>
            <group
              position={[b.x, y, b.z]}
              rotation={[0, b.rotY, 0]}
              onClick={(e) => {
                if (e.delta > 6) return;
                e.stopPropagation();
                useGameStore.getState().sitOnTarget({
                  label: b.label,
                  seatX: b.x,
                  seatY: y + getSitRootYForSurface(SEAT_SURFACE_Y.expandedBench),
                  seatZ: b.z,
                  seatYaw: b.rotY,
                  returnX: b.x + Math.sin(b.rotY) * 0.9,
                  returnZ: b.z + Math.cos(b.rotY) * 0.9,
                });
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                document.body.style.cursor = 'auto';
              }}
            >
              <mesh position={[-0.55, 0.2, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.1, 0.4, 0.4]} />
                <meshStandardMaterial
                  color="#5d422d"
                  map={woodTex.map}
                  normalMap={woodTex.normalMap}
                  normalScale={DECOR_WOOD_N}
                  roughness={0.86}
                />
              </mesh>
              <mesh position={[0.55, 0.2, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.1, 0.4, 0.4]} />
                <meshStandardMaterial
                  color="#5d422d"
                  map={woodTex.map}
                  normalMap={woodTex.normalMap}
                  normalScale={DECOR_WOOD_N}
                  roughness={0.86}
                />
              </mesh>
              <mesh position={[-0.64, 0.48, 0]} castShadow>
                <boxGeometry args={[0.07, 0.14, 0.44]} />
                <meshStandardMaterial
                  color="#6c4d35"
                  map={woodTex.map}
                  normalMap={woodTex.normalMap}
                  normalScale={DECOR_WOOD_N}
                  roughness={0.84}
                />
              </mesh>
              <mesh position={[0.64, 0.48, 0]} castShadow>
                <boxGeometry args={[0.07, 0.14, 0.44]} />
                <meshStandardMaterial
                  color="#6c4d35"
                  map={woodTex.map}
                  normalMap={woodTex.normalMap}
                  normalScale={DECOR_WOOD_N}
                  roughness={0.84}
                />
              </mesh>
              <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
                <boxGeometry args={[1.4, 0.075, 0.44]} />
                <meshStandardMaterial
                  color={b.woodColor}
                  map={woodTex.map}
                  normalMap={woodTex.normalMap}
                  normalScale={DECOR_WOOD_N}
                  roughness={0.82}
                />
              </mesh>
              <mesh position={[0, 0.72, -0.18]} castShadow receiveShadow>
                <boxGeometry args={[1.4, 0.28, 0.065]} />
                <meshStandardMaterial
                  color={b.woodColor}
                  map={woodTex.map}
                  normalMap={woodTex.normalMap}
                  normalScale={DECOR_WOOD_N}
                  roughness={0.82}
                />
              </mesh>
            </group>

            {b.hasTeaTable && (
              <group position={[sideTableX, tableY, sideTableZ]}>
                <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
                  <cylinderGeometry args={[0.09, 0.15, 0.56, 12]} />
                  <meshStandardMaterial
                    color="#674931"
                    map={woodTex.map}
                    normalMap={woodTex.normalMap}
                    normalScale={DECOR_WOOD_N}
                    roughness={0.86}
                  />
                </mesh>
                <mesh position={[0, 0.57, 0]} castShadow receiveShadow>
                  <cylinderGeometry args={[0.38, 0.36, 0.055, 18]} />
                  <meshStandardMaterial
                    color={b.woodColor}
                    map={woodTex.map}
                    normalMap={woodTex.normalMap}
                    normalScale={DECOR_WOOD_N}
                    roughness={0.8}
                  />
                </mesh>
                <mesh position={[0.06, 0.65, -0.02]} castShadow>
                  <sphereGeometry args={[0.085, 14, 10]} />
                  <meshPhysicalMaterial color="#f5efe3" roughness={0.28} clearcoat={0.55} />
                </mesh>
                <mesh position={[-0.12, 0.615, 0.09]}>
                  <cylinderGeometry args={[0.045, 0.036, 0.055, 12]} />
                  <meshPhysicalMaterial color="#f3ede0" roughness={0.3} clearcoat={0.5} />
                </mesh>
              </group>
            )}
          </group>
        );
      })}

      {/* Split-Rail Trailhead Fences */}
      {fences.map((f) => {
        const y = getAreaHeight(areaId, f.x, f.z) - 0.02;
        return (
          <group key={f.id} position={[f.x, y, f.z]} rotation={[0, f.rotY, 0]}>
            <mesh
              position={[-0.75, 0.34, 0]}
              geometry={sharedPropResources.fencePostGeo}
              material={sharedPropResources.fencePostMat}
              castShadow
              receiveShadow
            />
            <mesh
              position={[0.75, 0.34, 0]}
              geometry={sharedPropResources.fencePostGeo}
              material={sharedPropResources.fencePostMat}
              castShadow
              receiveShadow
            />
            <mesh
              position={[0, 0.52, 0]}
              geometry={sharedPropResources.fenceTopRailGeo}
              material={sharedPropResources.fenceTopRailMat}
              castShadow
              receiveShadow
            />
            <mesh
              position={[0, 0.28, 0]}
              geometry={sharedPropResources.fenceLowRailGeo}
              material={sharedPropResources.fenceLowRailMat}
              castShadow
              receiveShadow
            />
          </group>
        );
      })}

      {/* Area-Specific Fairy Light Strings anchored cleanly to post/beam geometry */}
      {areaId === 'treehouse' && (
        <>
          <FairyLightString
            start={[
              -TREEHOUSE_CORNER_POST_OFFSET,
              TREEHOUSE_DECK_HEIGHT + 2.05,
              TREEHOUSE_CORNER_POST_OFFSET,
            ]}
            end={[
              TREEHOUSE_CORNER_POST_OFFSET,
              TREEHOUSE_DECK_HEIGHT + 2.05,
              TREEHOUSE_CORNER_POST_OFFSET,
            ]}
            sag={0.26}
            bulbCount={12}
          />
          <FairyLightString
            start={[
              TREEHOUSE_CORNER_POST_OFFSET,
              TREEHOUSE_DECK_HEIGHT + 2.05,
              TREEHOUSE_CORNER_POST_OFFSET,
            ]}
            end={[
              TREEHOUSE_CORNER_POST_OFFSET,
              TREEHOUSE_DECK_HEIGHT + 2.05,
              -TREEHOUSE_CORNER_POST_OFFSET,
            ]}
            sag={0.26}
            bulbCount={12}
          />
          <FairyLightString
            start={[
              -TREEHOUSE_CORNER_POST_OFFSET,
              TREEHOUSE_DECK_HEIGHT + 2.05,
              TREEHOUSE_CORNER_POST_OFFSET,
            ]}
            end={[
              -TREEHOUSE_CORNER_POST_OFFSET,
              TREEHOUSE_DECK_HEIGHT + 2.05,
              -0.55,
            ]}
            sag={0.18}
            bulbCount={8}
          />
        </>
      )}

      {areaId === 'evening-field' && (
        <FairyLightString
          start={[
            -1.72,
            getAreaHeight('evening-field', 0, -3.8) - 0.04 + 2.34,
            -3.69,
          ]}
          end={[
            1.72,
            getAreaHeight('evening-field', 0, -3.8) - 0.04 + 2.34,
            -3.69,
          ]}
          sag={0.22}
          bulbCount={10}
        />
      )}

      {areaId === 'sunlit-glade' && (
        <>
          <FairyLightString
            start={[
              SUNLIT_GLADE_OVERLOOK_CENTER.x - 1.82,
              SUNLIT_GLADE_OVERLOOK_HEIGHT + 1.32,
              SUNLIT_GLADE_OVERLOOK_CENTER.z - 1.9,
            ]}
            end={[
              SUNLIT_GLADE_OVERLOOK_CENTER.x + 1.82,
              SUNLIT_GLADE_OVERLOOK_HEIGHT + 1.32,
              SUNLIT_GLADE_OVERLOOK_CENTER.z - 1.9,
            ]}
            sag={0.24}
            bulbCount={10}
          />
          <FairyLightString
            start={[
              SUNLIT_GLADE_OVERLOOK_CENTER.x + 1.9,
              SUNLIT_GLADE_OVERLOOK_HEIGHT + 1.32,
              SUNLIT_GLADE_OVERLOOK_CENTER.z - 1.82,
            ]}
            end={[
              SUNLIT_GLADE_OVERLOOK_CENTER.x + 1.9,
              SUNLIT_GLADE_OVERLOOK_HEIGHT + 1.32,
              SUNLIT_GLADE_OVERLOOK_CENTER.z + 1.82,
            ]}
            sag={0.24}
            bulbCount={10}
          />
        </>
      )}

      {areaId === 'whispering-brook' && (
        <>
          {[-WHISPERING_BROOK_BRIDGE_HALF_W, WHISPERING_BROOK_BRIDGE_HALF_W].map(
            (sideZ, sIdx) => {
              const startPt = getWhisperingBrookBridgeWorldPoint(-2.85, sideZ);
              const endPt = getWhisperingBrookBridgeWorldPoint(2.85, sideZ);
              return (
                <FairyLightString
                  key={`brook-bridge-lights-${sIdx}`}
                  start={[
                    startPt.x,
                    getWhisperingBrookBridgeDeckY(-2.85) + 1.28,
                    startPt.z,
                  ]}
                  end={[
                    endPt.x,
                    getWhisperingBrookBridgeDeckY(2.85) + 1.28,
                    endPt.z,
                  ]}
                  sag={0.22}
                  bulbCount={11}
                />
              );
            },
          )}
          {/* Grounded flat-topped river stepping stones across the west bend */}
          {WHISPERING_BROOK_STEPPING_STONES.map((stone, idx) => (
            <group key={stone.id}>
              <mesh
                geometry={idx % 2 === 0 ? brookStepGeoA : brookStepGeoB}
                position={[stone.x, stone.topY, stone.z]}
                rotation={[0, stone.rotY, 0]}
                scale={[stone.topRadius, stone.slabDepth, stone.topRadius]}
                receiveShadow
                castShadow
              >
                <meshStandardMaterial
                  color={
                    idx % 3 === 0
                      ? '#969d94'
                      : idx % 3 === 1
                        ? '#8b9289'
                        : '#9aa097'
                  }
                  map={stoneTex.map}
                  normalMap={stoneTex.normalMap}
                  normalScale={DECOR_STONE_N}
                  roughnessMap={stoneTex.roughnessMap}
                  aoMap={stoneTex.aoMap}
                  aoMapIntensity={0.45}
                  roughness={0.86}
                />
              </mesh>
              {(idx === 0 || idx === WHISPERING_BROOK_STEPPING_STONES.length - 1) && (
                <mesh
                  geometry={mossGeo}
                  position={[
                    stone.x + (idx === 0 ? -0.34 : 0.34),
                    stone.terrainY - 0.015,
                    stone.z + (idx === 0 ? -0.22 : 0.22),
                  ]}
                  rotation={[0, stone.rotY + 0.6, 0]}
                  scale={[0.92, 0.42, 0.78]}
                  receiveShadow
                >
                  <meshStandardMaterial
                    color="#628a53"
                    map={mossTex.map}
                    normalMap={mossTex.normalMap}
                    normalScale={DECOR_MOSS_N}
                    roughnessMap={mossTex.roughnessMap}
                    aoMap={mossTex.aoMap}
                    aoMapIntensity={0.45}
                    roughness={0.93}
                  />
                </mesh>
              )}
            </group>
          ))}
        </>
      )}

      {/* Interior Conservatory Herb Table & Sculpted Herb Pots inside Greenhouse */}
      {areaId === 'greenhouse' && (
        <group position={[0, 0, -5.8]}>
          <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.6, 0.84, 0.64]} />
            <meshStandardMaterial
              color="#7d593c"
              map={woodTex.map}
              normalMap={woodTex.normalMap}
              normalScale={DECOR_WOOD_N}
              roughness={0.84}
            />
          </mesh>
          {[-0.45, 0, 0.45].map((px, idx) => (
            <group key={`gh-herb-${idx}`} position={[px, 0.84, 0]}>
              <mesh position={[0, 0.1, 0]} castShadow>
                <cylinderGeometry args={[0.12, 0.09, 0.2, 12]} />
                <meshStandardMaterial
                  color="#bc7352"
                  map={plasterTex.map}
                  normalMap={plasterTex.normalMap}
                  roughness={0.8}
                />
              </mesh>
              <mesh
                position={[0, 0.18, 0]}
                geometry={shrubGeo}
                scale={0.28}
                castShadow
              >
                <meshPhysicalMaterial
                  color={idx === 1 ? '#87b86f' : '#5e9656'}
                  vertexColors
                  map={foliageTex.map}
                  normalMap={foliageTex.normalMap}
                  normalScale={DECOR_FOLIAGE_N}
                  roughness={0.82}
                  sheen={0.25}
                />
              </mesh>
            </group>
          ))}
        </group>
      )}
    </group>
  );
}
