/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo, useRef } from 'react';
import { StaticBatch } from '../StaticBatch';
import { STATIC_BATCH_ROOT_NAME } from '../staticBatch';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import type { AreaId } from '../../storage/saveSchema';
import { useGameStore } from '../../state/useGameStore';
import { characterMotionState } from '../../character/characterState';
import {
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
  getRawTimeOfDayMode,
  getLanternGlowFactor,
} from '../atmosphereCatalog';
import {
  lanternPointLightIntensity,
  scaledLanternEmissive,
} from '../lightingCalibration';
import {
  getAreaHeight,
  SECRET_GROVE_SPRING_CENTER,
  TREEHOUSE_CORNER_POST_OFFSET,
  TREEHOUSE_DECK_HEIGHT,
  TREEHOUSE_OAK_POS,
  TREEHOUSE_STAIR_Z_BOTTOM,
  TREEHOUSE_STAIR_Z_TOP,
} from '../terrainMath';
import { GREENHOUSE_RADIUS } from '../weatherShelter';
import {
  DECK_CUSHIONS,
  DECK_CUSHION_TOP_Y,
  getGreenhouseGlassWallSegments,
  getHammockFabricLocalY,
  getHammockPillowPlacement,
  getSitRootYForSurface,
  GREENHOUSE_ENTRANCE_HEADER_BOTTOM_Y,
  GREENHOUSE_ENTRANCE_PHI,
  GREENHOUSE_GLAZING_RING_ARC,
  GREENHOUSE_GLAZING_RING_ROT_Y,
  GREENHOUSE_GLASS_RADIUS,
  GREENHOUSE_GLASS_TOP_Y,
  GREENHOUSE_WALL_THETA_LENGTH,
  GREENHOUSE_WALL_THETA_START,
  isGreenhouseEntrancePhi,
  HAMMOCK_ANCHOR_LOCAL_Y,
  HAMMOCK_HALF_WIDTH,
  HAMMOCK_POS,
  HAMMOCK_POST_OFFSET_Z,
  HAMMOCK_SEAT_POS,
  HAMMOCK_SEAT_YAW,
  HAMMOCK_SEAT_Y_OFFSET,
  HAMMOCK_SPREADER_LOCAL_Y,
  HAMMOCK_SPREADER_OFFSET_Z,
} from '../placementGeometry';
import {
  WATER_LEVEL_BASIN_SCALE,
  getScaledWaterLevelOffset,
} from '../waterLevel';
import { getFireflyActivity } from '../wildlifeActivity';
import { ExpandedAreasDecorations } from './ExpandedAreasDecorations';
import {
  createMemoryForestTreeGeometries,
  groupMemoryForestTrees,
  memoryForestTreePlacements,
  memoryForestTreeSpecies,
  type MemoryForestTreeGroup,
} from './memoryForestTrees';
import { isLowEndTier } from '../buildingMaterials';
import { TeacupModel, TeapotModel } from '../props/ObjectAuditModels';
import { StarGardenAtmosphere } from './StarGardenAtmosphere';
import { ZoneStreamingSection } from './ZoneStreamingSection';
import {
  SunlitGladeScenery,
  WhisperingBrookScenery,
} from './NewWorldRegionsScenery';
import { getBotanicalLeafSprayTextureSet, cloneProceduralTextureSet, disposeProceduralTextureSet, getProceduralTextureSet } from '../proceduralTextures';
import { createFoliageDepthMaterial } from '../foliageMaterial';
import {
  createCanopyMaterial,
  createLeafSprayMaterial,
  createPetalMaterial,
  sharedBarkMaterial,
  sharedCanopyMaterial,
  sharedLeafBladeMaterial,
  sharedLeafSprayDepthMaterial,
  sharedLeafSprayMaterial,
} from '../vegetationMaterials';
import {
  createBrilliantCrystalGeometry,
  createCrownLeafSprayShellGeometry,
  createLavenderClusterGeometry,
  createOrganicBoulderGeometry,
  createOrganicFernGeometry,
  createOrganicFoliageLobeGeometry,
  createOrganicPebbleGeometry,
  createOrganicShrubGeometry,
  createSculptedIvySprigGeometry,
  createSculptedTreeCrownGeometry,
  createSculptedTreeTrunkGeometry,
  createTaperedBranchGeometry,
  vegetationPlacementVariation,
  getSoftGlowHaloTexture,
  resolveCrownLobeLayout,
  type CrownLobeSpec,
} from '../organicGeometries';
import { RockInstances } from '../props/RockInstances';
import { createTurnedFinialGeometry } from '../props/detailGeometries';
import {
  ForgedLanternProp,
  PergolaFrameProp,
} from '../props/QualityProps';
import {
  BookRow,
  CasementSash,
  Cushion,
  GlassPane,
  InstancedBoxes,
  KneeBrace,
  TimberPeg,
  VoussoirArch,
  WindowSurround,
  buildFoundationStoneLayout,
  buildMossSkirtLayout,
  currentArchitectureDetailTier,
  type BoxTransform,
} from '../architectureDetail';
import { BuildingMaterial, GlassMaterial } from '../buildingMaterials.tsx';

const SHARED_BARK_N = new THREE.Vector2(0.88, 0.88);
const SHARED_STONE_N = new THREE.Vector2(0.75, 0.75);
const SHARED_WOOD_N = new THREE.Vector2(0.45, 0.45);
const SHARED_MOSS_N = new THREE.Vector2(0.65, 0.65);
const SHARED_WATER_N = new THREE.Vector2(0.42, 0.42);

function seededRand(seedStart: number) {
  let seed = seedStart;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

type MemoryForestTreeMeshRefs = Map<
  string,
  {
    trunk: THREE.InstancedMesh | null;
    crown: THREE.InstancedMesh | null;
    spray: THREE.InstancedMesh | null;
  }
>;

/** Ref-Callback-Fabrik (außerhalb der Komponente, Lint react-hooks/refs). */
function memoryForestTreeRefSetter(
  refs: { current: MemoryForestTreeMeshRefs },
  key: string,
  part: 'trunk' | 'crown' | 'spray',
) {
  return (el: THREE.InstancedMesh | null) => {
    let entry = refs.current.get(key);
    if (!entry) {
      entry = { trunk: null, crown: null, spray: null };
      refs.current.set(key, entry);
    }
    entry[part] = el;
  };
}

function MemoryForestScenery() {
  const fernMeshRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const treeMeshRefs = useRef<MemoryForestTreeMeshRefs>(new Map());
  // Low-End-LOD + Instancing (Perf-Pass 4, Paket C; Begründung und
  // Proxys: areas/memoryForestTrees.ts). High bleibt bildgleich.
  const lowTier = useMemo(() => isLowEndTier(), []);

  const treeGroups = useMemo(
    () => groupMemoryForestTrees(memoryForestTreePlacements()),
    [],
  );
  // High: ein Geometrie-Satz für beide Ringe (gleiche Parameter).
  // Low: innen/außen getrennt (detail 1 vs. Fern-LOD).
  const innerTreeGeos = useMemo(
    () => createMemoryForestTreeGeometries('inner', lowTier),
    [lowTier],
  );
  const outerTreeGeos = useMemo(
    () =>
      lowTier
        ? createMemoryForestTreeGeometries('outer', lowTier)
        : innerTreeGeos,
    [lowTier, innerTreeGeos],
  );

  const boulders = useMemo(() => {
    const coords: Array<[number, number, number]> = [
      [-6.5, -5.2, 0.85],
      [6.8, -4.6, 0.92],
      [-7.4, 3.8, 0.78],
      [5.9, 6.2, 0.72],
      [0.4, -7.8, 0.95],
    ];
    return coords.map(([x, z, scale]) => ({
      x,
      z,
      y: getAreaHeight('memory-forest', x, z) - 0.08,
      scale,
    }));
  }, []);

  const steppingStones = useMemo(() => {
    const pts: Array<[number, number, number]> = [
      [0.1, 7.6, 0.1],
      [-0.3, 6.1, -0.2],
      [0.2, 4.7, 0.18],
      [-0.2, 3.3, -0.1],
      [0.15, 1.9, 0.22],
    ];
    return pts.map(([x, z, rot]) => ({
      x,
      z,
      y: getAreaHeight('memory-forest', x, z) + 0.015,
      rot,
    }));
  }, []);

  const mossTex = useMemo(() => getProceduralTextureSet('moss', 1, 1), []);

  const fernGeos = useMemo(
    () => [createOrganicFernGeometry(6, 3.1), createOrganicFernGeometry(8, 9.7)],
    [],
  );
  // Paket B: je Fels/Trittstein ein eigenes Sandstein-Modell.
  const boulderGeos = useMemo(
    () =>
      [4, 9.5, 15.2, 21.8, 28.4].map((seed, idx) =>
        createOrganicBoulderGeometry(seed, 0.56, 3, {
          kind: 'sandstone',
          archetype: (['slab', 'blocky', 'dome', 'shard', 'slab'] as const)[idx],
        }),
      ),
    [],
  );
  const mossCapGeos = useMemo(
    () =>
      [7, 13.6, 19.1].map((seed) =>
        createOrganicPebbleGeometry(seed, 0.34, 2, {
          kind: 'sandstone',
          mossAmount: 1,
        }),
      ),
    [],
  );
  const stepStoneGeos = useMemo(
    () =>
      [2, 6.4, 10.9, 15.5, 20.2].map((seed) =>
        createOrganicPebbleGeometry(seed, 0.45, 2, { kind: 'sandstone' }),
      ),
    [],
  );
  const sandstoneTex = useMemo(
    () => getProceduralTextureSet('sandstone', 1, 1),
    [],
  );

  const fernMat = sharedLeafBladeMaterial('memory-forest', '#f2efe8');

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (const group of treeGroups) {
      const meshes = treeMeshRefs.current.get(group.key);
      if (!meshes) continue;
      group.trees.forEach((tree, i) => {
        dummy.position.set(tree.x, tree.y, tree.z);
        dummy.rotation.set(tree.tiltX, tree.rotY, tree.tiltZ);
        dummy.scale.set(tree.scaleX, tree.scaleY, tree.scaleZ);
        dummy.updateMatrix();
        meshes.trunk?.setMatrixAt(i, dummy.matrix);
        meshes.crown?.setMatrixAt(i, dummy.matrix);
        meshes.spray?.setMatrixAt(i, dummy.matrix);
        // Kronenfarbe als Instanzfarbe statt Materialfarbe
        // (Material Weiß wie im Horizontwald, Wert identisch).
        color.set(tree.canopyColor);
        meshes.crown?.setColorAt(i, color);
        meshes.spray?.setColorAt(i, color);
      });
      for (const mesh of [meshes.trunk, meshes.crown, meshes.spray]) {
        if (!mesh) continue;
        mesh.instanceMatrix.needsUpdate = true;
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.computeBoundingSphere();
      }
    }
  }, [treeGroups]);

  useEffect(() => {
    const meshes = fernMeshRefs.current;
    if (!meshes[0] || !meshes[1]) return;
    const rand = seededRand(8119);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const base = new THREE.Color('#669458');
    const warm = new THREE.Color('#8bb86d');

    for (let i = 0; i < 28; i++) {
      const angle = rand() * Math.PI * 2;
      const r = 10.8 + rand() * 5.8;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const y = getAreaHeight('memory-forest', x, z) - 0.02;
      const s = 0.8 + rand() * 0.75;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, (rand() - 0.5) * 0.12);
      dummy.scale.set(s * 1.15, s * 0.95, s * 1.15);
      dummy.updateMatrix();
      const mesh = meshes[i % 2]!;
      mesh.setMatrixAt(Math.floor(i / 2), dummy.matrix);
      color.copy(base).lerp(warm, rand() * 0.85);
      mesh.setColorAt(Math.floor(i / 2), color);
    }
    for (const mesh of meshes) {
      if (!mesh) continue;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }, []);

  useEffect(() => {
    return () => {
      fernGeos.forEach((geo) => geo.dispose());
      const geoSets =
        outerTreeGeos === innerTreeGeos
          ? [innerTreeGeos]
          : [innerTreeGeos, outerTreeGeos];
      for (const geos of geoSets) {
        geos.trunkGeos.forEach((geo) => geo.dispose());
        geos.crownGeos.forEach((geo) => geo.dispose());
        geos.sprayGeos.forEach((geo) => geo.dispose());
      }
      boulderGeos.forEach((geo) => geo.dispose());
      mossCapGeos.forEach((geo) => geo.dispose());
      stepStoneGeos.forEach((geo) => geo.dispose());
    };
  }, [
    fernGeos,
    innerTreeGeos,
    outerTreeGeos,
    boulderGeos,
    mossCapGeos,
    stepStoneGeos,
  ]);

  const renderTreeGroup = (group: MemoryForestTreeGroup) => {
    const geos = group.ring === 'inner' ? innerTreeGeos : outerTreeGeos;
    const species = memoryForestTreeSpecies(group.variant);
    const setRef = (part: 'trunk' | 'crown' | 'spray') =>
      memoryForestTreeRefSetter(treeMeshRefs, group.key, part);
    return (
      <group key={`forest-trees-${group.key}`}>
        <instancedMesh
          ref={setRef('trunk')}
          args={[
            geos.trunkGeos[group.variant % geos.trunkGeos.length],
            sharedBarkMaterial('memory-forest', species, '#7c6652'),
            group.trees.length,
          ]}
          castShadow
          receiveShadow
        />
        <instancedMesh
          ref={setRef('crown')}
          args={[
            geos.crownGeos[group.variant],
            sharedCanopyMaterial('memory-forest', '#ffffff'),
            group.trees.length,
          ]}
          castShadow
          receiveShadow
        />
        <instancedMesh
          ref={setRef('spray')}
          args={[
            geos.sprayGeos[group.variant],
            sharedLeafSprayMaterial('memory-forest', species, '#ffffff'),
            group.trees.length,
          ]}
          customDepthMaterial={sharedLeafSprayDepthMaterial(species, 1.6, 4.6)}
          castShadow
          receiveShadow
        />
      </group>
    );
  };

  return (
    <group>
      {/* Sculpted Woodland Trees, instanziert je Ring/Quadrant/Variante
          (memoryForestTrees.ts); Außenring weiter distanzgestreamt,
          jetzt je Gruppe statt je Baum. */}
      {treeGroups.map((group) =>
        group.ring === 'outer' ? (
          <ZoneStreamingSection
            key={`forest-stream-${group.key}`}
            centerX={group.centerX}
            centerZ={group.centerZ}
            loadRadius={30}
          >
            {renderTreeGroup(group)}
          </ZoneStreamingSection>
        ) : (
          renderTreeGroup(group)
        ),
      )}

      {/* Weathered Mossy Sandstone Boulders */}
      {boulders.map((b, idx) => (
        <group
          key={`forest-rock-${idx}`}
          position={[b.x, b.y, b.z]}
          rotation={[0, idx * 1.1, 0]}
          scale={b.scale}
        >
          <mesh position={[0, 0.24, 0]} geometry={boulderGeos[idx % boulderGeos.length]} castShadow receiveShadow>
            <meshStandardMaterial
              vertexColors
              color="#a89a86"
              map={sandstoneTex.map}
              normalMap={sandstoneTex.normalMap}
              normalScale={SHARED_STONE_N}
              roughnessMap={sandstoneTex.roughnessMap}
              aoMap={sandstoneTex.aoMap}
              aoMapIntensity={0.45}
              roughness={1.11}
            />
          </mesh>
          <mesh
            position={[0.08, 0.42, 0.04]}
            geometry={mossCapGeos[idx % mossCapGeos.length]}
            scale={[1.1, 0.45, 0.95]}
            receiveShadow
          >
            <meshStandardMaterial
              color="#669156"
              map={mossTex.map}
              normalMap={mossTex.normalMap}
              normalScale={SHARED_MOSS_N}
              roughnessMap={mossTex.roughnessMap}
              aoMap={mossTex.aoMap}
              aoMapIntensity={0.45}
              roughness={1.15}
            />
          </mesh>
        </group>
      ))}

      {/* Sculpted Forest Clearing Stepping Stones */}
      {steppingStones.map((stone, idx) => (
        <mesh
          key={`forest-step-${idx}`}
          geometry={stepStoneGeos[idx % stepStoneGeos.length]}
          position={[stone.x, stone.y, stone.z]}
          rotation={[0, stone.rot, 0]}
          scale={[1.1, 0.25, 0.95]}
          receiveShadow
        >
          <meshStandardMaterial
            vertexColors
            color="#b3a58e"
            map={sandstoneTex.map}
            normalMap={sandstoneTex.normalMap}
            normalScale={SHARED_STONE_N}
            roughnessMap={sandstoneTex.roughnessMap}
            aoMap={sandstoneTex.aoMap}
            aoMapIntensity={0.45}
            roughness={1.11}
          />
        </mesh>
      ))}

      {/* Instanced Organic Woodland Ferns. Low: kein Schatten — der
          Ring (r 10,8–16,6 m) liegt fast immer außerhalb der
          ±12-m-Schattenkarte, seine Bounding-Sphere erzwingt aber
          jeden Schatten-Pass (≈4,7k Dreiecke + 2 Calls). */}
      {fernGeos.map((geo, idx) => (
        <instancedMesh
          key={`forest-fern-${idx}`}
          name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
            fernMeshRefs.current[idx] = el;
          }}
          args={[geo, fernMat, 14]}
          castShadow={!lowTier}
          receiveShadow
        />
      ))}
    </group>
  );
}

function EveningFieldScenery() {
  const lowTier = useMemo(() => isLowEndTier(), []);
  const lavenderMeshRef = useRef<THREE.InstancedMesh>(null);
  const lanternLightARef = useRef<THREE.PointLight>(null);
  const lanternLightBRef = useRef<THREE.PointLight>(null);
  const lanternGlassARef = useRef<THREE.MeshStandardMaterial>(null);
  const lanternGlassBRef = useRef<THREE.MeshStandardMaterial>(null);

  const pergolaLeftY = useMemo(() => getAreaHeight('evening-field', -1.8, -3.8), []);
  const pergolaRightY = useMemo(() => getAreaHeight('evening-field', 1.8, -3.8), []);
  const pergolaBaseY = Math.min(pergolaLeftY, pergolaRightY) - 0.04;

  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);

  const lavenderGeo = useMemo(() => createLavenderClusterGeometry(), []);
  const vineIvyGeo = useMemo(() => createSculptedIvySprigGeometry(14, 0.24), []);
  const vineBlossomGeo = useMemo(
    () => createSculptedIvySprigGeometry(22, 0.2, '#f0b8c6'),
    [],
  );
  // Rankenstämme, die sich um die Pergola-Pfosten winden und über den
  // Sturz laufen — die Blattloben sitzen daran statt frei zu schweben.
  const vineStemGeos = useMemo(() => {
    const helix = (postX: number, phase: number) => {
      const pts: Array<readonly [number, number, number]> = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const a = phase + t * Math.PI * 5;
        pts.push([
          postX + Math.cos(a) * 0.15,
          0.1 + t * 2.42,
          Math.sin(a) * 0.15,
        ]);
      }
      return createTaperedBranchGeometry(pts, 0.035, 0.014, {
        tubularSegments: 28,
        radialSegments: 6,
        seed: phase * 10,
      });
    };
    return [
      helix(-1.8, 0.4),
      helix(1.8, 2.6),
      createTaperedBranchGeometry(
        [
          [-1.95, 2.52, 0.1],
          [-0.9, 2.68, 0.14],
          [0.1, 2.58, 0.12],
          [1.0, 2.7, 0.1],
          [1.95, 2.54, 0.08],
        ],
        0.03,
        0.016,
        { tubularSegments: 20, radialSegments: 6, seed: 7 },
      ),
    ];
  }, []);

  const lavenderMat = useMemo(
    () =>
      createPetalMaterial({
        color: '#a38ed1',
        areaId: 'evening-field',
        vertexColors: true,
        roughness: 0.66,
        glow: 0.02,
      }),
    [],
  );

  useEffect(() => {
    const mesh = lavenderMeshRef.current;
    if (!mesh) return;
    const rand = seededRand(6123);
    const dummy = new THREE.Object3D();
    const c = new THREE.Color();
    const violet = new THREE.Color('#a692d6');
    const plum = new THREE.Color('#836db3');

    for (let i = 0; i < 64; i++) {
      const angle = rand() * Math.PI * 2;
      const r = 10.5 + rand() * 14.5;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      const y = getAreaHeight('evening-field', x, z) - 0.02;
      const scale = 0.8 + rand() * 0.65;
      dummy.position.set(x, y, z);
      dummy.rotation.set((rand() - 0.5) * 0.14, rand() * Math.PI, (rand() - 0.5) * 0.14);
      dummy.scale.set(scale, scale * (0.9 + rand() * 0.35), scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      c.copy(violet).lerp(plum, rand());
      mesh.setColorAt(i, c);
    }
    // Low-Dichte: Lavendel-Cluster ~1,56k Dreiecke × 64 =
    // ~100k Main-Dreiecke; 40 Instanzen (Zufallsreihenfolge →
    // gleichmäßige Ausdünnung) sparen ~37k.
    if (lowTier) mesh.count = 40;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();

    return () => {
      lavenderGeo.dispose();
      lavenderMat.dispose();
      vineIvyGeo.dispose();
      vineBlossomGeo.dispose();
      vineStemGeos.forEach((g) => g.dispose());
    };
  }, [lavenderGeo, lavenderMat, vineIvyGeo, vineBlossomGeo, vineStemGeos, lowTier]);

  useFrame(() => {
    const elapsed = getAtmosphereElapsedSec();
    const rawTimeOfDay = getRawTimeOfDayMode(useGameStore.getState());
    const glow = Math.max(0.2, getLanternGlowFactor(rawTimeOfDay, elapsed));

    if (lanternLightARef.current) lanternLightARef.current.intensity = lanternPointLightIntensity(glow);
    if (lanternLightBRef.current) lanternLightBRef.current.intensity = lanternPointLightIntensity(glow);
    if (lanternGlassARef.current) lanternGlassARef.current.emissiveIntensity = scaledLanternEmissive(1.75, glow);
    if (lanternGlassBRef.current) lanternGlassBRef.current.emissiveIntensity = scaledLanternEmissive(1.75, glow);
  });

  return (
    <group>
      {/* Romantic Wooden Pergola Archway (posts align with placementValidation at ±1.8, -3.8) */}
      <group position={[0, pergolaBaseY, -3.8]}>
        {/* Paket D: Gebälk mit Kapitellen, Kniebändern, Holznägeln und
            gestuften Sparrenfüßen statt glatter Boxen (Pfostenmaße und
            -positionen unverändert, Collider bei ±1.8) */}
        <PergolaFrameProp />

        {/* Forged iron eyehooks on pergola column front faces below lintel */}
        {[-1.72, 1.72].map((hx, idx) => (
          <mesh key={`pergola-hook-${idx}`} position={[hx, 2.34, 0.11]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.032, 0.009, 6, 12]} />
            <meshStandardMaterial color="#34373a" roughness={0.4} metalness={0.82} />
          </mesh>
        ))}

        {/* Rankenstämme an Pfosten/Sturz, daran die Blattloben */}
        {vineStemGeos.map((geo, idx) => (
          <mesh key={`vine-stem-${idx}`} geometry={geo} castShadow>
            <meshStandardMaterial
              color="#5a4632"
              map={woodTex.map}
              normalMap={woodTex.normalMap}
              normalScale={SHARED_WOOD_N}
              roughness={0.92}
              vertexColors
            />
          </mesh>
        ))}
        {/* Climbing Organic Blossom & Ivy Clusters along arch */}
        {[
          [-1.72, 1.85, 0.12, '#7da868', 1.1, false],
          [-1.55, 2.38, 0.08, '#f2dfe6', 0.92, true],
          [1.72, 1.92, -0.1, '#7da868', 1.04, false],
          [1.55, 2.42, 0.1, '#f2dfe6', 0.92, true],
          [-0.45, 2.62, 0.14, '#88b572', 1.04, false],
          [0.52, 2.64, -0.12, '#f5e2e8', 0.95, true],
        ].map(([cx, cy, cz, col, r, hasBlossom], idx) => (
          <mesh
            key={`vine-${idx}`}
            geometry={hasBlossom ? vineBlossomGeo : vineIvyGeo}
            material={sharedCanopyMaterial('evening-field', col as string, {
              windAmplitude: 0.014,
              windHeightMin: 1.5,
              windHeightMax: 2.8,
            })}
            position={[cx as number, cy as number, cz as number]}
            scale={r as number}
            rotation={[0, idx * 0.9, 0]}
            castShadow
          />
        ))}

        {/* Two Hanging Pergola Lanterns (Paket D: geschmiedete Laterne
            mit Kerze statt Sechskant-Prisma; Lichtsteuerung unverändert) */}
        {[-1.15, 1.15].map((lx, idx) => (
          <group key={`pergola-lantern-${idx}`} position={[lx, 2.24, 0]}>
            <ForgedLanternProp glassRef={idx === 0 ? lanternGlassARef : lanternGlassBRef}>
              <pointLight
                ref={idx === 0 ? lanternLightARef : lanternLightBRef} name={STATIC_BATCH_ROOT_NAME}
                position={[0, -0.05, 0.1]}
                color="#ffd28a"
                intensity={0.5}
                distance={5.5}
                decay={2}
              />
            </ForgedLanternProp>
          </group>
        ))}
      </group>

      {/* Instanced Lavender Tufts along the Expanded Hills.
          Low: kein Schatten — Ring r 10,5–25 m liegt außerhalb
          der ±9,5-m-Schattenkarte, die Ring-Bounding-Sphere
          erzwingt aber jeden Schatten-Pass mit allen Instanzen
          (~100k Dreiecke je Update). */}
      <instancedMesh
        ref={lavenderMeshRef} name={STATIC_BATCH_ROOT_NAME}
        args={[lavenderGeo, lavenderMat, 64]}
        castShadow={!lowTier}
        receiveShadow
      />
    </group>
  );
}

function StarGardenScenery() {
  const lowTier = useMemo(() => isLowEndTier(), []);
  const waterMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const basinWaterMeshRef = useRef<THREE.Mesh>(null);
  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  // Own clone: offset is animated below and must not scroll other waters sharing the cache.
  const waterTex = useMemo(
    () => cloneProceduralTextureSet(getProceduralTextureSet('water-normal', 2, 2)),
    [],
  );
  const haloTex = useMemo(() => getSoftGlowHaloTexture(), []);
  const starCrystalGeo = useMemo(() => createBrilliantCrystalGeometry(0.16, 0.38), []);

  const arches = useMemo(() => {
    return [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5].map((angle) => {
      const r = 10.8;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      return {
        x,
        z,
        y: getAreaHeight('star-garden', x, z) - 0.05,
        rotY: -angle + Math.PI / 2,
      };
    });
  }, []);

  const detailTier = useMemo(() => currentArchitectureDetailTier(), []);
  const pillarFoundation = useMemo(
    () =>
      buildFoundationStoneLayout({
        halfW: 0.46,
        halfD: 0.28,
        baseY: -0.02,
        tier: detailTier,
      }),
    [detailTier],
  );
  const pillarMoss = useMemo(
    () =>
      buildMossSkirtLayout({
        halfW: 0.46,
        halfD: 0.28,
        baseY: 0,
        tier: detailTier,
      }),
    [detailTier],
  );
  // Paket B: Schieferkiesel-Varianten um das Mondbecken.
  const basinPebbles = useMemo(() => {
    const rand = seededRand(9031);
    return Array.from({ length: 24 }, (_, i) => {
      const angle = (i / 24) * Math.PI * 2 + (rand() - 0.5) * 0.12;
      const radius = 2.28 + rand() * 0.32;
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const sx = 0.75 + rand() * 0.65;
      return {
        x,
        y: getAreaHeight('star-garden', x, z) + 0.02,
        z,
        rotX: rand() * 0.25,
        rotY: rand() * Math.PI * 2,
        rotZ: rand() * 0.25,
        scaleX: sx,
        scaleY: 0.65 + rand() * 0.3,
        scaleZ: sx * 0.9,
        color: ['#aebac2', '#98a8b4', '#bcc4c8', '#8fa0ae'][i % 4],
      };
    });
  }, []);

  useEffect(() => {
    return () => {
      starCrystalGeo.dispose();
      disposeProceduralTextureSet(waterTex);
    };
  }, [starCrystalGeo, waterTex]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    waterTex.normalMap.offset.x = (t * 0.015) % 1;
    waterTex.normalMap.offset.y = (t * 0.011) % 1;
    if (waterMatRef.current) {
      waterMatRef.current.emissiveIntensity = 0.24 + Math.sin(t * 1.4) * 0.06;
    }
    // Gefasstes Mondbecken: Pegel nur mit halber Amplitude, bleibt
    // unter dem Sandsteinrand (-0.02).
    if (basinWaterMeshRef.current) {
      basinWaterMeshRef.current.position.y =
        -0.075 + getScaledWaterLevelOffset(WATER_LEVEL_BASIN_SCALE);
    }
  });

  return (
    <group>
      {/* Circular Sandstone Reflection Basin Rim */}
      <mesh position={[0, -0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <ringGeometry args={[2.05, 2.38, lowTier ? 32 : 48]} />
        <meshStandardMaterial
          color="#c0c8cc"
          map={stoneTex.map}
          normalMap={stoneTex.normalMap}
          normalScale={SHARED_STONE_N}
          roughness={0.85}
        />
      </mesh>
      <mesh position={[0, -0.06, 0]} castShadow receiveShadow>
        <torusGeometry args={[2.16, 0.13, lowTier ? 10 : 14, lowTier ? 32 : 48]} />
        <meshStandardMaterial
          color="#aeb8be"
          map={stoneTex.map}
          normalMap={stoneTex.normalMap}
          normalScale={SHARED_STONE_N}
          roughness={0.82}
        />
      </mesh>

      {/* Luminous Moon Mirror Water Disc with Animated Ripples */}
      <mesh ref={basinWaterMeshRef} name={STATIC_BATCH_ROOT_NAME} position={[0, -0.075, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <circleGeometry args={[2.12, lowTier ? 32 : 48]} />
        <meshPhysicalMaterial
          ref={waterMatRef}
          color="#264359"
          emissive="#5888b5"
          emissiveIntensity={0.24}
          normalMap={waterTex.normalMap}
          normalScale={SHARED_WATER_N}
          roughness={0.06}
          metalness={0.0}
          clearcoat={1.0}
          clearcoatRoughness={0.04}
          ior={1.333}
          envMapIntensity={1.25}
        />
      </mesh>

      {/* Four Cardinal Carved Star Stone Pillars with Faceted Star Crystals */}
      {arches.map((a, idx) => (
        <group
          key={`star-pillar-${idx}`}
          position={[a.x, a.y, a.z]}
          rotation={[0, a.rotY, 0]}
        >
          <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.92, 0.32, 0.56]} />
            <meshStandardMaterial
              color="#a4aeb4"
              map={stoneTex.map}
              normalMap={stoneTex.normalMap}
              normalScale={SHARED_STONE_N}
              roughness={0.88}
            />
          </mesh>
          <mesh position={[0, 1.05, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.56, 1.5, 0.34]} />
            <meshStandardMaterial
              color="#bac4ca"
              map={stoneTex.map}
              normalMap={stoneTex.normalMap}
              normalScale={SHARED_STONE_N}
              roughness={0.82}
            />
          </mesh>
          {/* Kapitellplatte + Sockelprofil + Fundamentsteine/Moos */}
          <mesh position={[0, 1.86, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.72, 0.12, 0.48]} />
            <meshStandardMaterial
              color="#a8b2b8"
              map={stoneTex.map}
              normalMap={stoneTex.normalMap}
              normalScale={SHARED_STONE_N}
              roughness={0.86}
            />
          </mesh>
          <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.68, 0.1, 0.46]} />
            <meshStandardMaterial
              color="#a8b2b8"
              map={stoneTex.map}
              normalMap={stoneTex.normalMap}
              normalScale={SHARED_STONE_N}
              roughness={0.86}
            />
          </mesh>
          <InstancedBoxes items={pillarFoundation} surface="stone" tint="#a8a296" roughness={0.94} />
          <InstancedBoxes items={pillarMoss} surface="moss" tint="#7d9a66" roughness={0.96} castShadow={false} />
          {/* Faceted brilliant star crystal crest + soft halo */}
          <mesh position={[0, 2.02, 0]} geometry={starCrystalGeo}>
            <meshPhysicalMaterial
              color="#eef6ff"
              emissive="#9ed0ff"
              emissiveIntensity={1.25}
              roughness={0.08}
              metalness={0.1}
              clearcoat={1.0}
              iridescence={0.65}
            />
          </mesh>
          <sprite position={[0, 2.04, 0]} scale={[1.05, 1.05, 1]}>
            <spriteMaterial
              map={haloTex}
              color="#9fd0ff"
              transparent
              opacity={0.3}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </sprite>
        </group>
      ))}

      {/* Paket B: Schieferkiesel-Varianten statt eines Modells ×24 */}
      <RockInstances
        placements={basinPebbles}
        kind="slate"
        radius={0.16}
        seedBase={5}
        variantCount={lowTier ? 2 : 4}
        detail={lowTier ? 1 : 2}
        form="pebble"
      />

      {/* Dreamy Moon, Shooting Stars, Mist, Bioluminescent Flora, Moon Bench & Ambient Music */}
      <StarGardenAtmosphere />
    </group>
  );
}

function GreenhouseScenery({ isSoftwareGl }: { isSoftwareGl: boolean }) {
  const pillarCount = 8;
  const radius = GREENHOUSE_RADIUS;
  const warmLightRef = useRef<THREE.PointLight>(null);

  const pillars = useMemo(() => {
    return Array.from({ length: pillarCount }, (_, idx) => {
      const angle = (idx / pillarCount) * Math.PI * 2 + Math.PI / 8;
      return {
        angle,
        x: Math.cos(angle) * radius,
        z: Math.sin(angle) * radius,
        isEntranceGap: idx === 1 || idx === 2,
      };
    });
  }, [radius]);

  // Reconcile: dichterer Topfstrauch meines Passes (leafCount 36) plus
  // Geminis Hängefarn und gedrechselte Kuppel-Finial (beide werden
  // unten gerendert und disposed).
  const potShrubGeo = useMemo(() => createOrganicShrubGeometry(9, 2, { leafCount: 36 }), []);
  const hangingFernGeo = useMemo(() => createOrganicFernGeometry(7, 19), []);
  const cupolaFinialGeo = useMemo(
    () => createTurnedFinialGeometry(0.14, 0.36, 18),
    [],
  );

  // Sprossenpfosten zwischen den Säulen (Eingangsbucht bleibt frei),
  // segmentierte Kuppelrippen entlang der Ellipse und Fundamentsteine
  // um den Sockel — alles instanziert (je 1 Draw-Call).
  const { glazingMullions, domeRibs, plinthStones, pillarBases } =
    useMemo(() => {
      const mullions: BoxTransform[] = [];
      for (let i = 0; i < 24; i++) {
        const angle = (i / 24) * Math.PI * 2;
        if (isGreenhouseEntrancePhi(angle)) continue; // Südeingang
        mullions.push({
          position: [Math.cos(angle) * (radius - 0.02), 1.98, Math.sin(angle) * (radius - 0.02)],
          rotation: [0, Math.PI / 2 - angle, 0],
          scale: [0.045, 3.25, 0.06],
          color: '#e9e2d4',
        });
      }
      const ribs: BoxTransform[] = [];
      const domeR = radius - 0.02;
      for (let r = 0; r < 16; r++) {
        const angle = (r / 16) * Math.PI * 2 + Math.PI / 8;
        const segs = 5;
        for (let k = 0; k < segs; k++) {
          const p0 = (k / segs) * Math.PI * 0.46;
          const p1 = ((k + 1) / segs) * Math.PI * 0.46;
          const x0 = Math.cos(p0) * domeR;
          const y0 = 3.65 + Math.sin(p0) * domeR * 0.29;
          const x1 = Math.cos(p1) * domeR;
          const y1 = 3.65 + Math.sin(p1) * domeR * 0.29;
          const midR = (x0 + x1) / 2;
          ribs.push({
            position: [Math.cos(angle) * midR, (y0 + y1) / 2, Math.sin(angle) * midR],
            rotation: [0, -angle, Math.atan2(y1 - y0, x1 - x0)],
            scale: [Math.hypot(x1 - x0, y1 - y0) + 0.03, 0.065, 0.065],
            color: '#e9e2d4',
          });
        }
      }
      const stones: BoxTransform[] = [];
      for (let i = 0; i < 44; i++) {
        const angle = (i / 44) * Math.PI * 2;
        for (let course = 0; course < 2; course++) {
          const a = angle + course * 0.07;
          // Kein Sockelstein in der Türöffnung (halbe Steinbreite
          // 0,525 m als Winkel-Clearance), sonst blockiert er den Eingang.
          if (isGreenhouseEntrancePhi(a, 0.525 / (radius + 0.16))) continue;
          stones.push({
            position: [
              Math.cos(a) * (radius + 0.16),
              0.02 + course * 0.2,
              Math.sin(a) * (radius + 0.16),
            ],
            rotation: [0, Math.PI / 2 - a, 0],
            scale: [1.05, 0.18, 0.12],
            color: course === 0 ? '#cfc8b8' : '#e0d9c8',
          });
        }
      }
      const bases: BoxTransform[] = pillars.flatMap((pl) => [
        {
          position: [pl.x, 0.32, pl.z] as [number, number, number],
          rotation: [0, Math.PI / 2 - pl.angle, 0] as [number, number, number],
          scale: [0.34, 0.22, 0.34] as [number, number, number],
          color: '#cfc8b8',
        },
        {
          position: [pl.x, 3.52, pl.z] as [number, number, number],
          rotation: [0, Math.PI / 2 - pl.angle, 0] as [number, number, number],
          scale: [0.24, 0.14, 0.24] as [number, number, number],
          color: '#e9e2d4',
        },
      ]);
      return {
        glazingMullions: mullions,
        domeRibs: ribs,
        plinthStones: stones,
        pillarBases: bases,
      };
    }, [pillars, radius]);
  useEffect(() => {
    return () => {
      potShrubGeo.dispose();
      hangingFernGeo.dispose();
      cupolaFinialGeo.dispose();
    };
  }, [potShrubGeo, hangingFernGeo, cupolaFinialGeo]);

  useFrame(({ clock }) => {
    if (warmLightRef.current) {
      warmLightRef.current.intensity =
        0.75 + Math.sin(clock.getElapsedTime() * 1.2) * 0.08;
    }
  });

  return (
    <group>
      {/* Low octagonal sandstone plinth base with open south entrance gap.
          Theta-Start aus placementGeometry: Zylinder-Theta != Phi,
          sonst liegt die Lücke im Osten statt am Südeingang. */}
      <mesh position={[0, 0.16, 0]} receiveShadow castShadow>
        <cylinderGeometry
          args={[
            radius + 0.12,
            radius + 0.2,
            0.42,
            40,
            1,
            true,
            GREENHOUSE_WALL_THETA_START,
            GREENHOUSE_WALL_THETA_LENGTH,
          ]}
        />
        <BuildingMaterial surface="sandstone" color="#b5aa98" size={[40, 0.42]} roughness={0.9} side={THREE.DoubleSide} />
      </mesh>

      {/* South Entrance Doorway Threshold Flagstone Ramp */}
      <group position={[0, 0.08, radius]}>
        <mesh receiveShadow castShadow>
          <boxGeometry args={[3.2, 0.14, 1.85]} />
          <BuildingMaterial surface="stone-flags" color="#a89d8c" size={[3.2, 1.85]} roughness={0.88} />
        </mesh>
        {/* Entrance Portal Arched Lintel Frame over the path */}
        <mesh position={[0, 2.85, 0]}>
          <boxGeometry args={[3.15, 0.12, 0.14]} />
          <BuildingMaterial surface="metal" color="#2c3e37" size={[3.15, 0.12]} roughness={0.4} metalness={0.65} />
        </mesh>
        {/* Offene Französische Türen: Rahmenflügel mit Sprossen+Glas,
            an den Türpfosten angeschlagen (statt massiver Box) */}
        {[-1.35, 1.35].map((dx, dIdx) => (
          <group
            key={`door-${dIdx}`}
            position={[dx, 1.35, 0]}
            rotation={[0, dIdx === 0 ? 1.25 : -1.25, 0]}
          >
            <group position={[dIdx === 0 ? 0.6 : -0.6, 0, 0]}>
              <CasementSash
                width={1.2}
                height={2.5}
                frameSurface="metal"
                frameColor="#2d3d36"
                glassEmissive="#ffe9c4"
                handleSide={dIdx === 0 ? 1 : -1}
              />
            </group>
          </group>
        ))}
        {/* Türpfosten + Oberlicht über den Flügeln */}
        {[-1.38, 1.38].map((dx, jIdx) => (
          <mesh key={`door-jamb-${jIdx}`} position={[dx, 1.45, 0]} castShadow>
            <boxGeometry args={[0.1, 2.9, 0.12]} />
            <BuildingMaterial surface="metal" color="#2c3e37" size={[0.1, 2.9]} roughness={0.42} metalness={0.62} />
          </mesh>
        ))}
        <group position={[0, 2.72, 0]}>
          <GlassPane width={2.62} height={0.24} emissive="#ffe9c4" opacity={0.3} />
          <mesh position={[0, -0.14, 0]} castShadow>
            <boxGeometry args={[2.72, 0.06, 0.1]} />
            <BuildingMaterial surface="metal" color="#2c3e37" size={[2.72, 0.06]} roughness={0.42} metalness={0.62} />
          </mesh>
          {[-0.87, 0, 0.87].map((mx, mIdx) => (
            <mesh key={`transom-mullion-${mIdx}`} position={[mx, 0, 0.01]}>
              <boxGeometry args={[0.04, 0.26, 0.06]} />
              <BuildingMaterial surface="metal" color="#2c3e37" size={[0.04, 0.26]} roughness={0.42} metalness={0.62} />
            </mesh>
          ))}
        </group>
      </group>

      {/* Wrought-iron upright columns */}
      {pillars.map((p, idx) => (
        <mesh
          key={`gh-pillar-${idx}`}
          position={[p.x, 1.85, p.z]}
          castShadow
        >
          <cylinderGeometry args={[0.075, 0.095, 3.6, 10]} />
          <BuildingMaterial surface="metal" color="#364a42" size={[0.471, 3.6]} roughness={0.42} metalness={0.62} />
        </mesh>
      ))}

      {/* Oberer Kranzring + horizontale Sprossenringe (Eingang ausgespart) */}
      <mesh position={[0, 3.65, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[radius, 0.085, 10, 48]} />
        <BuildingMaterial surface="metal" color="#364a42" size={[40, 0.17]} roughness={0.44} metalness={0.62} />
      </mesh>
      {[1.15, 1.98, 2.78].map((ringY, rIdx) => (
        <group key={`gh-glazing-ring-${rIdx}`} rotation={[0, GREENHOUSE_GLAZING_RING_ROT_Y, 0]}>
          <mesh position={[0, ringY, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[radius - 0.02, 0.032, 8, 64, GREENHOUSE_GLAZING_RING_ARC]} />
            <BuildingMaterial surface="metal" color="#364a42" size={[40, 0.17]} roughness={0.44} metalness={0.62} />
          </mesh>
        </group>
      ))}
      {/* Kuppel-Sprossenringe auf der Ellipse */}
      {[
        [6.2, 5.22],
        [3.6, 5.8],
      ].map(([ringR, ringY], rIdx) => (
        <mesh
          key={`gh-dome-ring-${rIdx}`}
          position={[0, ringY, 0]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <torusGeometry args={[ringR, 0.035, 8, 48]} />
          <BuildingMaterial surface="metal" color="#364a42" size={[40, 0.17]} roughness={0.44} metalness={0.62} />
        </mesh>
      ))}
      {/* Instanzierte Sprossenpfosten, Kuppelrippen, Sockelsteine, Säulenbasen */}
      <InstancedBoxes items={glazingMullions} surface="metal" repeat={[0.25, 2]} tint="#364a42" roughness={0.45} metalness={0.6} />
      <InstancedBoxes items={domeRibs} surface="metal" repeat={[0.25, 2]} tint="#364a42" roughness={0.45} metalness={0.6} />
      <InstancedBoxes items={plinthStones} surface="sandstone" repeat={[0.5, 0.25]} tint="#a89d8c" roughness={0.92} />
      <InstancedBoxes items={pillarBases} surface="limestone" repeat={[0.5, 0.5]} tint="#9a917e" roughness={0.9} />

      {/* Glaswand aus der gemeinsamen Segmentliste
          (placementGeometry): 360° geschlossen außer Türöffnung
          unter dem Kopfband und Klappen-Aussparung. */}
      {getGreenhouseGlassWallSegments().map((band, bandIdx) => (
        <mesh
          key={`gh-glass-band-${bandIdx}`}
          position={[0, band.centerY, 0]}
          renderOrder={4}
        >
          <cylinderGeometry
            args={[
              GREENHOUSE_GLASS_RADIUS,
              GREENHOUSE_GLASS_RADIUS,
              band.height,
              48,
              1,
              true,
              band.thetaStart,
              band.thetaLength,
            ]}
          />
          <GlassMaterial
            variant={isSoftwareGl ? 'greenhouseSoftware' : 'greenhouse'}
            size={[GREENHOUSE_GLASS_RADIUS * band.thetaLength, band.height]}
          />
        </mesh>
      ))}
      {/* Sprossen im Kopfband über der Tür (Anschluss Sturz/Kuppel) */}
      {[-0.095, 0, 0.095].map((dPhi, mIdx) => {
        const phi = GREENHOUSE_ENTRANCE_PHI + dPhi;
        return (
          <mesh
            key={`gh-header-mullion-${mIdx}`}
            position={[
              Math.cos(phi) * (GREENHOUSE_GLASS_RADIUS - 0.01),
              (GREENHOUSE_ENTRANCE_HEADER_BOTTOM_Y + GREENHOUSE_GLASS_TOP_Y) / 2,
              Math.sin(phi) * (GREENHOUSE_GLASS_RADIUS - 0.01),
            ]}
            rotation={[0, Math.PI / 2 - phi, 0]}
            castShadow
          >
            <boxGeometry
              args={[
                0.045,
                GREENHOUSE_GLASS_TOP_Y - GREENHOUSE_ENTRANCE_HEADER_BOTTOM_Y,
                0.06,
              ]}
            />
            <BuildingMaterial surface="metal" color="#364a42" size={[40, 0.17]} roughness={0.44} metalness={0.62} />
          </mesh>
        );
      })}

      <mesh position={[0, 3.65, 0]} scale={[1, 0.29, 1]} renderOrder={5}>
        <sphereGeometry args={[radius - 0.02, 40, 14, 0, Math.PI * 2, 0, Math.PI * 0.5]} />
        <GlassMaterial
          variant={isSoftwareGl ? 'greenhouseSoftware' : 'greenhouse'}
          opacity={isSoftwareGl ? 0.25 : 0.19}
          repeat={[36, 9]}
        />
      </mesh>

      {/* Cupola Crown Finial & Warm Hanging Conservatory Lamp */}
      <mesh position={[0, 6.02, 0]} castShadow>
        <cylinderGeometry args={[0.18, 0.55, 0.36, 14]} />
        <BuildingMaterial surface="metal" color="#364a42" size={[1.13, 0.36]} roughness={0.4} metalness={0.65} />
      </mesh>
      <mesh position={[0, 6.18, 0]} geometry={cupolaFinialGeo} castShadow>
        <BuildingMaterial surface="metal" color="#d2ab67" size={[0.28, 0.36]} roughness={0.28} metalness={0.78} />
      </mesh>

      <mesh position={[0, 4.95, 0]}>
        <cylinderGeometry args={[0.015, 0.015, 1.8, 8]} />
        <BuildingMaterial surface="metal" color="#364a42" size={[0.0942, 1.8]} roughness={0.45} metalness={0.6} />
      </mesh>
      <group position={[0, 3.98, 0]}>
        <mesh position={[0, 0.21, 0]}>
          <cylinderGeometry args={[0.06, 0.22, 0.1, 8]} />
          <BuildingMaterial surface="metal" color="#364a42" size={[0.5, 0.12]} roughness={0.4} metalness={0.68} />
        </mesh>
        <mesh position={[0, -0.2, 0]}>
          <cylinderGeometry args={[0.16, 0.06, 0.06, 8]} />
          <BuildingMaterial surface="metal" color="#364a42" size={[0.4, 0.08]} roughness={0.4} metalness={0.68} />
        </mesh>
        {/* Finial-Top (Geometrie y∈[0,h], per π-Flip nach unten) muss
            in die Bodenkappe (y −0,23…−0,17) ragen; bei −0,26 schwebte
            der Tropfen 0,03 unter der Lampe. */}
        <mesh position={[0, -0.22, 0]} rotation={[Math.PI, 0, 0]} scale={0.42} geometry={cupolaFinialGeo}>
          <BuildingMaterial surface="metal" color="#d2ab67" size={[0.2, 0.2]} roughness={0.3} metalness={0.76} />
        </mesh>
        {[0, 1, 2, 3, 4, 5].map((ri) => {
          const ra = (ri / 6) * Math.PI * 2;
          return (
            <mesh
              key={`gh-lamp-rib-${ri}`}
              position={[Math.cos(ra) * 0.195, 0.01, Math.sin(ra) * 0.195]}
              rotation={[0, -ra, 0]}
            >
              <boxGeometry args={[0.016, 0.36, 0.018]} />
              <BuildingMaterial surface="metal" color="#364a42" size={[0.02, 0.36]} roughness={0.42} metalness={0.66} />
            </mesh>
          );
        })}
        <mesh>
          <cylinderGeometry args={[0.155, 0.135, 0.32, 12]} />
          <meshStandardMaterial
            color="#fff4d4"
            emissive="#ffd68a"
            emissiveIntensity={1.45}
            roughness={0.22}
          />
        </mesh>
      </group>
      <pointLight
        ref={warmLightRef}
        position={[0, 3.85, 0]}
        color="#ffe2ae"
        intensity={0.75}
        distance={14}
        decay={1.8}
      />

      {/* Hängekörbe an den Säulen: Kette vom Kranzring zum Korb */}
      {pillars
        .filter((pl) => !pl.isEntranceGap)
        .map((pl, idx) => {
          const bx = Math.cos(pl.angle) * (radius - 0.85);
          const bz = Math.sin(pl.angle) * (radius - 0.85);
          return (
            <group key={`gh-basket-${idx}`} position={[bx, 0, bz]}>
              <mesh position={[0, 3.28, 0]}>
                <cylinderGeometry args={[0.012, 0.012, 0.74, 6]} />
                <BuildingMaterial surface="metal" color="#2c3e37" size={[0.0754, 0.74]} roughness={0.45} metalness={0.65} />
              </mesh>
              <mesh position={[0, 2.82, 0]} castShadow>
                <cylinderGeometry args={[0.3, 0.19, 0.26, 14]} />
                <BuildingMaterial surface="terracotta" color="#a96a4c" size={[1.88, 0.26]} roughness={0.86} />
              </mesh>
              <mesh
                position={[0, 2.89, 0]}
                geometry={hangingFernGeo}
                material={sharedLeafBladeMaterial('greenhouse', '#72ad68')}
                scale={[0.78, 0.72, 0.78]}
                castShadow
              />
            </group>
          );
        })}

      {/* Perimeter Potted Terracotta Planters inside Glasshouse */}
      {[
        [-5.9, -4.1],
        [5.9, -4.1],
        [-5.8, 4.2],
        [5.8, 4.2],
      ].map(([px, pz], idx) => (
        <group
          key={`gh-pot-${idx}`}
          position={[px, getAreaHeight('greenhouse', px, pz), pz]}
        >
          <mesh position={[0, 0.24, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.34, 0.24, 0.48, 16]} />
            <BuildingMaterial surface="terracotta" color="#c27c5b" size={[2.14, 0.48]} roughness={0.84} />
          </mesh>
          <mesh
            position={[0, 0.42, 0]}
            geometry={potShrubGeo}
            material={sharedCanopyMaterial('greenhouse', '#68a460', {
              windAmplitude: 0.008,
              windHeightMin: 0.3,
              windHeightMax: 1.2,
            })}
            scale={0.58}
            castShadow
          />
        </group>
      ))}
    </group>
  );
}

const _beamUp = new THREE.Vector3(0, 1, 0);
const _beamDir = new THREE.Vector3();
const _beamQuat = new THREE.Quaternion();

function computeBeamBetween(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
): {
  position: [number, number, number];
  quaternion: [number, number, number, number];
  length: number;
} {
  _beamDir.set(bx - ax, by - ay, bz - az);
  const length = _beamDir.length();
  if (length > 0.0001) {
    _beamDir.divideScalar(length);
    _beamQuat.setFromUnitVectors(_beamUp, _beamDir);
  } else {
    _beamQuat.identity();
  }
  return {
    position: [(ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5],
    quaternion: [_beamQuat.x, _beamQuat.y, _beamQuat.z, _beamQuat.w],
    length,
  };
}

function TreehouseScenery() {
  const shutterOpen = useGameStore((s) => Boolean(s.openedWorldObjects['open-th-shutter']));
  const floorboardOpen = useGameStore((s) => Boolean(s.openedWorldObjects['open-th-floorboard']));
  const lanternARef = useRef<THREE.MeshStandardMaterial>(null);
  const lanternBRef = useRef<THREE.MeshStandardMaterial>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const leftShutterRef = useRef<THREE.Group>(null);
  const rightShutterRef = useRef<THREE.Group>(null);
  const floorLidRef = useRef<THREE.Group>(null);
  const hammockSwayRef = useRef<THREE.Group>(null);
  const hammockPillowRef = useRef<THREE.Group>(null);
  const hammockOccupancyRef = useRef(0);
  // Stoffflaeche mit Laengs-Durchhang und Muldenform (placementGeometry)
  const hammockFabricGeo = useMemo(() => {
    const segX = 10;
    const segZ = 18;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let iz = 0; iz <= segZ; iz++) {
      const z =
        -HAMMOCK_SPREADER_OFFSET_Z +
        (iz / segZ) * HAMMOCK_SPREADER_OFFSET_Z * 2;
      for (let ix = 0; ix <= segX; ix++) {
        const x = -HAMMOCK_HALF_WIDTH + (ix / segX) * HAMMOCK_HALF_WIDTH * 2;
        positions.push(x, getHammockFabricLocalY(x, z), z);
        uvs.push(ix / segX, iz / segZ);
      }
    }
    for (let iz = 0; iz < segZ; iz++) {
      for (let ix = 0; ix < segX; ix++) {
        const a = iz * (segX + 1) + ix;
        const b = a + 1;
        const c = a + segX + 1;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }, []);
  const barkTex = useMemo(() => getProceduralTextureSet('bark', 1, 1), []);


  const oakGroundY = getAreaHeight(
    'treehouse',
    TREEHOUSE_OAK_POS.x,
    TREEHOUSE_OAK_POS.z,
  );
  const deckY = TREEHOUSE_DECK_HEIGHT;
  const stairFootTerrainY = getAreaHeight('treehouse', 0.15, TREEHOUSE_STAIR_Z_BOTTOM);
  const stairBottomStepY = stairFootTerrainY + 0.18;
  const stairTopStepY = deckY - 0.04;

  const oakLobePlacements = useMemo(
    () =>
      [
        [0.1, 6.2, 0.0, 2.35, 0.2, '#76a958'],
        [2.1, 5.6, 2.0, 1.98, 0.55, '#88ba64'],
        [-1.8, 5.7, 1.1, 1.82, 0.5, '#6d9e52'],
        [0.7, 6.9, -0.8, 1.88, 0.85, '#95c66b'],
        [3.1, 5.3, 3.2, 1.56, 0.95, '#8ebf64'],
      ] as const,
    [],
  );

  const oakLobeGeos = useMemo(
    () =>
      oakLobePlacements.map(([, , , radius], idx) =>
        createOrganicFoliageLobeGeometry(idx + 1, radius, 3),
      ),
    [oakLobePlacements],
  );

  const oakSprayShellGeo = useMemo(() => {
    const lobes: CrownLobeSpec[] = oakLobePlacements.map(
      ([x, y, z, radius, depth], idx) => ({
        pos: [x, y, z],
        scale: [radius * 1.04, radius * 0.78, radius * 1.02],
        depth,
        tint: (idx * 0.23) % 1,
      }),
    );
    return createCrownLeafSprayShellGeometry(lobes, 19, 88, 0.92);
  }, [oakLobePlacements]);

  const oakCanopyMats = useMemo(
    () =>
      oakLobePlacements.map(([, , , , , col]) =>
        createCanopyMaterial({
          areaId: 'treehouse',
          color: col,
          shader: {
            windAmplitude: 0.03,
            windHeightMin: 4.5,
            windHeightMax: 8.5,
            translucency: 0.48,
          },
        }),
      ),
    [oakLobePlacements],
  );

  const oakSprayMat = useMemo(
    () =>
      createLeafSprayMaterial({
        areaId: 'treehouse',
        species: 'oak',
        color: '#88bc64',
        shader: {
          windAmplitude: 0.036,
          windHeightMin: 4.5,
          windHeightMax: 8.5,
        },
      }),
    [],
  );

  const oakSprayDepthMat = useMemo(
    () =>
      createFoliageDepthMaterial(
        typeof document !== 'undefined'
          ? getBotanicalLeafSprayTextureSet('oak').map
          : null,
        0.42,
        {
          windAmplitude: 0.036,
          windHeightMin: 4.5,
          windHeightMax: 8.5,
          flutterAmplitude: 0.014,
        },
      ),
    [],
  );

  // Skulptierte Eiche (Wurzelanläufe, Hauptäste) statt Zylinder-Stamm,
  // plus verjüngte Äste, die in die Kronenloben laufen.
  const oakTrunkGeo = useMemo(
    () => createSculptedTreeTrunkGeometry(5, { species: 'oak' }),
    [],
  );
  const oakBranchGeos = useMemo(
    () => [
      createTaperedBranchGeometry(
        [
          [0.1, 4.1, 0.1],
          [1.3, 4.9, 1.2],
          [2.6, 5.35, 2.7],
          [3.1, 5.3, 3.2],
        ],
        0.34,
        0.08,
        { tubularSegments: 14, radialSegments: 9, seed: 3, mossAmount: 0.5 },
      ),
      createTaperedBranchGeometry(
        [
          [-0.1, 4.4, 0],
          [-1.1, 5.2, 0.7],
          [-1.8, 5.7, 1.1],
        ],
        0.3,
        0.08,
        { tubularSegments: 12, radialSegments: 9, seed: 9, mossAmount: 0.5 },
      ),
      createTaperedBranchGeometry(
        [
          [0, 4.8, -0.1],
          [0.4, 6.0, -0.5],
          [0.7, 6.9, -0.8],
        ],
        0.28,
        0.07,
        { tubularSegments: 12, radialSegments: 9, seed: 14, mossAmount: 0.4 },
      ),
    ],
    [],
  );
  const detailTier = useMemo(() => currentArchitectureDetailTier(), []);

  useEffect(() => {
    return () => {
      hammockFabricGeo.dispose();
      oakLobeGeos.forEach((g) => g.dispose());
      oakSprayShellGeo.dispose();
      oakCanopyMats.forEach((m) => m.dispose());
      oakSprayMat.dispose();
      oakSprayDepthMat.dispose();
      oakTrunkGeo.dispose();
      oakBranchGeos.forEach((g) => g.dispose());
    };
  }, [
    hammockFabricGeo,
    oakLobeGeos,
    oakSprayShellGeo,
    oakCanopyMats,
    oakSprayMat,
    oakSprayDepthMat,
    oakTrunkGeo,
    oakBranchGeos,
  ]);

  const plankAngles = useMemo(
    () => [-3.1, -2.5, -1.9, -1.3, -0.7, -0.1, 0.5, 1.1, 1.7, 2.3, 2.9],
    [],
  );

  // Structural piling knee braces, oak cradle struts, exact stair stringers/rails, and post-to-post balustrade chords
  const {
    pilingBraces,
    oakCradleBraces,
    stairStringers,
    stairHandrails,
    balustradePosts,
    balustradeSpans,
  } = useMemo(() => {
    const pilingAngs = [-2.8, -1.9, -0.9, 0.9, 1.9, 2.8];
    const braces = pilingAngs.flatMap((ang) => {
      const px = Math.cos(ang) * 3.35;
      const pz = Math.sin(ang) * 3.35;
      const outer = computeBeamBetween(
        px,
        deckY - 1.05,
        pz,
        Math.cos(ang) * 3.85,
        deckY - 0.12,
        Math.sin(ang) * 3.85,
      );
      const inner = computeBeamBetween(
        px,
        deckY - 1.15,
        pz,
        Math.cos(ang) * 1.95,
        deckY - 0.12,
        Math.sin(ang) * 1.95,
      );
      return [outer, inner];
    });

    const oakOriginX = TREEHOUSE_OAK_POS.x + 0.42;
    const oakOriginY = oakGroundY + 1.02;
    const oakOriginZ = TREEHOUSE_OAK_POS.z + 0.52;
    const cradle = [
      computeBeamBetween(oakOriginX, oakOriginY, oakOriginZ, -1.75, deckY - 0.12, -2.95),
      computeBeamBetween(oakOriginX, oakOriginY, oakOriginZ, -2.95, deckY - 0.12, -1.75),
      computeBeamBetween(oakOriginX, oakOriginY + 0.28, oakOriginZ, -2.15, deckY - 0.12, -2.15),
    ];

    const stringers = [-0.88, 0.88].map((sx) =>
      computeBeamBetween(
        sx,
        stairBottomStepY - 0.14,
        TREEHOUSE_STAIR_Z_BOTTOM,
        sx,
        stairTopStepY - 0.14,
        TREEHOUSE_STAIR_Z_TOP,
      ),
    );
    const handrails = [-0.88, 0.88].map((sx) =>
      computeBeamBetween(
        sx,
        stairBottomStepY + 0.84,
        TREEHOUSE_STAIR_Z_BOTTOM,
        sx,
        stairTopStepY + 0.84,
        TREEHOUSE_STAIR_Z_TOP,
      ),
    );

    // 14 evenly spaced ring balustrade posts sweeping from east gate post around to west gate post (no gap mismatch)
    const gateRightX = 0.15 + 0.88;
    const gateLeftX = 0.15 - 0.88;
    const gateRightZ = Math.sqrt(Math.max(1, 3.88 * 3.88 - gateRightX * gateRightX));
    const gateLeftZ = Math.sqrt(Math.max(1, 3.88 * 3.88 - gateLeftX * gateLeftX));
    const startAng = Math.atan2(gateLeftZ, gateLeftX);
    const endAng = Math.atan2(gateRightZ, gateRightX);
    // Walk counter-clockwise around the perimeter from gateRight -> north -> gateLeft
    const sweepCount = 13;
    const posts: Array<{ x: number; z: number }> = [];
    for (let i = 0; i <= sweepCount; i++) {
      const t = i / sweepCount;
      // From gateRight (smaller positive angle ~1.30) through 0 -> -PI -> gateLeft (~1.84) => delta is -(2*PI - (startAng - endAng))
      const totalArc = Math.PI * 2 - (startAng - endAng);
      const ang = endAng - t * totalArc;
      posts.push({ x: Math.cos(ang) * 3.88, z: Math.sin(ang) * 3.88 });
    }
    const spans = [];
    for (let i = 0; i < posts.length - 1; i++) {
      const a = posts[i];
      const b = posts[i + 1];
      spans.push({
        top: computeBeamBetween(a.x, 0.86, a.z, b.x, 0.86, b.z),
        mid: computeBeamBetween(a.x, 0.43, a.z, b.x, 0.43, b.z),
      });
    }

    return {
      pilingBraces: braces,
      oakCradleBraces: cradle,
      stairStringers: stringers,
      stairHandrails: handrails,
      balustradePosts: posts,
      balustradeSpans: spans,
    };
  }, [deckY, oakGroundY, stairBottomStepY, stairTopStepY]);

  const deckBalusters = useMemo<BoxTransform[]>(() => {
    const items: BoxTransform[] = [];
    for (let i = 0; i < balustradePosts.length - 1; i++) {
      const a = balustradePosts[i];
      const b = balustradePosts[i + 1];
      for (let k = 1; k <= 4; k++) {
        const t = k / 5;
        items.push({
          position: [a.x + (b.x - a.x) * t, 0.44, a.z + (b.z - a.z) * t],
          scale: [0.038, 0.82, 0.038],
          color: '#e9e2d4',
        });
      }
    }
    return items;
  }, [balustradePosts]);
  const stairBalusters = useMemo<BoxTransform[]>(() => {
    const items: BoxTransform[] = [];
    for (let i = 0; i < 10; i++) {
      const t = i / 9;
      const sz =
        TREEHOUSE_STAIR_Z_BOTTOM +
        (TREEHOUSE_STAIR_Z_TOP - TREEHOUSE_STAIR_Z_BOTTOM) * t;
      const sy = stairBottomStepY + (stairTopStepY - stairBottomStepY) * t;
      for (const bx of [-0.88, 0.88]) {
        items.push({
          position: [bx, sy + 0.42, sz],
          scale: [0.045, 0.84, 0.045],
          color: '#e9e2d4',
        });
      }
    }
    return items;
  }, [stairBottomStepY, stairTopStepY]);
  const cabinShingles = useMemo<BoxTransform[]>(() => {
    const items: BoxTransform[] = [];
    const palette = ['#e9e2d4', '#d8cbb2', '#c9b896', '#e2d6c0'];
    for (let row = 0; row < 8; row++) {
      const z = -1.02 + row * 0.29;
      for (let col = 0; col < 6; col++) {
        items.push({
          position: [-1.08 + col * 0.43 + (row % 2) * 0.2, 0.065, z],
          scale: [0.39, 0.032, 0.32],
          color: palette[(row * 6 + col) % palette.length],
        });
      }
    }
    return items;
  }, []);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.08);
    const elapsed = getAtmosphereElapsedSec();
    const rawTimeOfDay = getRawTimeOfDayMode(useGameStore.getState());
    const glow = Math.max(0.32, getLanternGlowFactor(rawTimeOfDay, elapsed));
    if (lanternARef.current) lanternARef.current.emissiveIntensity = scaledLanternEmissive(1.65, glow);
    if (lanternBRef.current) lanternBRef.current.emissiveIntensity = scaledLanternEmissive(1.65, glow);
    if (lightRef.current) lightRef.current.intensity = lanternPointLightIntensity(glow);

    const shutterTarget = shutterOpen ? 1.38 : 0;
    if (leftShutterRef.current) {
      leftShutterRef.current.rotation.y = THREE.MathUtils.damp(
        leftShutterRef.current.rotation.y,
        -shutterTarget,
        7,
        dt,
      );
    }
    if (rightShutterRef.current) {
      rightShutterRef.current.rotation.y = THREE.MathUtils.damp(
        rightShutterRef.current.rotation.y,
        shutterTarget,
        7,
        dt,
      );
    }
    if (floorLidRef.current) {
      floorLidRef.current.rotation.x = THREE.MathUtils.damp(
        floorLidRef.current.rotation.x,
        floorboardOpen ? -1.15 : 0,
        7,
        dt,
      );
    }
    // Hängematte: Sitzt die Figur darin, vertieft sich der Durchhang
    // unter ihrem Gewicht (Stoff-Geometrie folgt der Besetzt-Kurve aus
    // placementGeometry) und das Kopfkissen sinkt mit der Stofffläche.
    // Das Pendeln wird besetzt ruhiger, damit Figur und Stoff
    // beieinander bleiben statt gegeneinander zu schwingen.
    {
      const seatedInHammock =
        characterMotionState.pose === 'sit' &&
        Math.abs(characterMotionState.x - HAMMOCK_SEAT_POS.x) < 0.35 &&
        Math.abs(characterMotionState.z - HAMMOCK_SEAT_POS.z) < 0.35 &&
        characterMotionState.y > TREEHOUSE_DECK_HEIGHT - 0.85;
      const occupancy = THREE.MathUtils.damp(
        hammockOccupancyRef.current,
        seatedInHammock ? 1 : 0,
        5,
        dt,
      );
      if (Math.abs(occupancy - hammockOccupancyRef.current) > 0.0005) {
        hammockOccupancyRef.current = occupancy;
        const posAttr = hammockFabricGeo.attributes
          .position as THREE.BufferAttribute;
        for (let i = 0; i < posAttr.count; i++) {
          posAttr.setY(
            i,
            getHammockFabricLocalY(
              posAttr.getX(i),
              posAttr.getZ(i),
              occupancy,
            ),
          );
        }
        posAttr.needsUpdate = true;
        hammockFabricGeo.computeVertexNormals();
        if (hammockPillowRef.current) {
          const pillow = getHammockPillowPlacement(occupancy);
          hammockPillowRef.current.position.set(...pillow.position);
          hammockPillowRef.current.rotation.set(...pillow.rotation);
        }
      }
      if (hammockSwayRef.current) {
        hammockSwayRef.current.rotation.z =
          Math.sin(elapsed * 1.1) *
          (0.018 - 0.009 * hammockOccupancyRef.current);
      }
    }
  });

  return (
    <group>
      {/* Towering Ancient Treehouse Oak at north-west edge of deck */}
      <group position={[TREEHOUSE_OAK_POS.x, oakGroundY - 0.1, TREEHOUSE_OAK_POS.z]}>
        {/* Skulptierter Stamm mit Wurzelanläufen (skaliert auf Deckhöhe) */}
        <mesh geometry={oakTrunkGeo} scale={[2.15, 1.95, 2.15]} castShadow receiveShadow>
          <meshStandardMaterial
            color="#7e5c43"
            map={barkTex.map}
            normalMap={barkTex.normalMap}
            normalScale={SHARED_BARK_N}
            roughnessMap={barkTex.roughnessMap}
            aoMap={barkTex.aoMap}
            aoMapIntensity={0.45}
            roughness={1.03}
            vertexColors
          />
        </mesh>
        {/* Verjüngte Äste in die Kronenloben */}
        {oakBranchGeos.map((geo, idx) => (
          <mesh key={`oak-branch-${idx}`} geometry={geo} castShadow receiveShadow>
            <meshStandardMaterial
              color="#7a5840"
              map={barkTex.map}
              normalMap={barkTex.normalMap}
              normalScale={SHARED_BARK_N}
              roughness={0.9}
              vertexColors
            />
          </mesh>
        ))}

        {oakLobePlacements.map(([cx, cy, cz], idx) => (
          <mesh
            key={`oak-leaf-${idx}`}
            geometry={oakLobeGeos[idx]}
            material={oakCanopyMats[idx]}
            position={[cx, cy, cz]}
            scale={[1.04, 0.78, 1.02]}
            castShadow
            receiveShadow
          />
        ))}
        <mesh
          geometry={oakSprayShellGeo}
          material={oakSprayMat}
          customDepthMaterial={oakSprayDepthMat}
          castShadow
          receiveShadow
        />
      </group>

      {/* Structural Ground Support Pilings, Exact Vector Knee-Braces & Oak Cradle Struts */}
      <group position={[0, 0, 0]}>
        {[-2.8, -1.9, -0.9, 0.9, 1.9, 2.8].map((ang, pIdx) => {
          const px = Math.cos(ang) * 3.35;
          const pz = Math.sin(ang) * 3.35;
          const pGroundY = getAreaHeight('treehouse', px, pz) - 0.18;
          const pilingH = deckY - pGroundY;
          return (
            <group key={`th-piling-${pIdx}`} position={[px, pGroundY, pz]}>
              <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
                <cylinderGeometry args={[0.22, 0.28, 0.34, 10]} />
                <BuildingMaterial surface="granite" color="#6b6f75" size={[1.38, 0.34]} roughness={0.9} />
              </mesh>
              <mesh position={[0, pilingH / 2, 0]} castShadow receiveShadow>
                <cylinderGeometry args={[0.13, 0.15, pilingH, 10]} />
                <BuildingMaterial surface="timber-vertical" color="#523824" size={[0.82, pilingH]} roughness={0.88} />
              </mesh>
              <mesh position={[0, pilingH - 0.05, 0]}>
                <cylinderGeometry args={[0.16, 0.16, 0.08, 10]} />
                <BuildingMaterial surface="metal" color="#2d3034" size={[1.01, 0.08]} roughness={0.4} metalness={0.8} />
              </mesh>
            </group>
          );
        })}

        {pilingBraces.map((b, bIdx) => (
          <mesh
            key={`th-piling-brace-${bIdx}`}
            position={b.position}
            quaternion={b.quaternion}
            castShadow
          >
            <boxGeometry args={[0.12, b.length, 0.12]} />
            <BuildingMaterial surface="timber-vertical" color="#5d402b" size={[0.12, b.length]} roughness={0.88} />
          </mesh>
        ))}

        {oakCradleBraces.map((b, bIdx) => (
          <mesh
            key={`th-oak-cradle-${bIdx}`}
            position={b.position}
            quaternion={b.quaternion}
            castShadow
          >
            <boxGeometry args={[0.16, b.length, 0.16]} />
            <BuildingMaterial surface="timber-vertical" color="#563b27" size={[0.16, b.length]} roughness={0.88} />
          </mesh>
        ))}

        {/* Under-deck Structural Cross Joists & Ring Beam */}
        {[0, Math.PI / 3, (Math.PI * 2) / 3].map((ang, jIdx) => (
          <mesh
            key={`deck-joist-${jIdx}`}
            position={[0, deckY - 0.14, 0]}
            rotation={[0, ang, 0]}
            castShadow
          >
            <boxGeometry args={[7.5, 0.12, 0.14]} />
            <BuildingMaterial surface="timber" color="#553a25" size={[7.5, 0.12]} roughness={0.88} />
          </mesh>
        ))}
        <mesh position={[0, deckY - 0.12, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[3.85, 0.095, 8, 24]} />
          <BuildingMaterial surface="timber" color="#553a25" size={[24.2, 0.19]} roughness={0.88} />
        </mesh>
      </group>

      {/* Full 10-Step South Staircase with Vector-Aligned Stringers, Handrails, & Grounded Stone Base */}
      <group position={[0.15, 0, 0]}>
        {Array.from({ length: 10 }, (_, sIdx) => {
          const t = sIdx / 9;
          const sz = THREE.MathUtils.lerp(TREEHOUSE_STAIR_Z_BOTTOM, TREEHOUSE_STAIR_Z_TOP, t);
          const sy = THREE.MathUtils.lerp(stairBottomStepY, stairTopStepY, t);
          return (
            <group key={`stair-step-${sIdx}`} position={[0, sy, sz]}>
              <mesh position={[0, -0.055, 0]} receiveShadow castShadow>
                <boxGeometry args={[1.72, 0.11, 0.48]} />
                <BuildingMaterial surface="timber" color={sIdx % 2 === 0 ? '#9b7049' : '#8d643e'} size={[1.72, 0.11]} roughness={0.86} />
              </mesh>
              {(sIdx === 0 || sIdx === 3 || sIdx === 6 || sIdx === 9) &&
                [-0.88, 0.88].map((bx, bIdx) => (
                  <mesh key={`baluster-${bIdx}`} position={[bx, 0.42, 0]} castShadow>
                    <boxGeometry args={[0.075, 0.9, 0.075]} />
                    <BuildingMaterial surface="timber-vertical" color="#68472f" size={[0.075, 0.9]} roughness={0.86} />
                  </mesh>
                ))}
            </group>
          );
        })}

        <InstancedBoxes items={stairBalusters} surface="timber-vertical" repeat={[0.125, 0.75]} tint="#68472f" roughness={0.86} />
        {stairStringers.map((st, sIdx) => (
          <mesh
            key={`stair-stringer-${sIdx}`}
            position={st.position}
            quaternion={st.quaternion}
            castShadow
          >
            <boxGeometry args={[0.11, st.length + 0.18, 0.18]} />
            <BuildingMaterial surface="timber-vertical" color="#553a25" size={[0.18, st.length]} roughness={0.88} />
          </mesh>
        ))}

        {stairHandrails.map((hr, sIdx) => (
          <mesh
            key={`stair-handrail-${sIdx}`}
            position={hr.position}
            quaternion={hr.quaternion}
            castShadow
          >
            <boxGeometry args={[0.085, hr.length + 0.14, 0.08]} />
            <BuildingMaterial surface="timber-vertical" color="#7a5437" size={[0.08, hr.length]} roughness={0.78} />
          </mesh>
        ))}

        {/* Stone Footing Sleeper Sunk Cleanly into Forest Floor at Foot of Stairs */}
        <mesh position={[0, stairFootTerrainY + 0.02, TREEHOUSE_STAIR_Z_BOTTOM + 0.12]} castShadow receiveShadow>
          <boxGeometry args={[2.08, 0.28, 0.56]} />
          <BuildingMaterial surface="stone-flags" color="#7a7872" size={[2.08, 0.56]} roughness={0.9} />
        </mesh>
      </group>

      {/* Cozy Timber Treehouse Deck Floor centered on plateau */}
      <group position={[0, deckY, 0]}>
        <mesh position={[0, -0.08, 0]} receiveShadow castShadow>
          <cylinderGeometry args={[3.95, 4.1, 0.18, 24]} />
          <BuildingMaterial surface="floorboards" color="#946c48" size={[7.9, 7.9]} roughness={0.86} />
        </mesh>
        {plankAngles.map((pz, idx) => (
          <mesh key={`deck-plank-${idx}`} position={[0, 0.015, pz]} receiveShadow>
            <boxGeometry args={[6.3 - Math.abs(pz) * 0.48, 0.03, 0.46]} />
            <BuildingMaterial surface="timber" color={idx % 2 === 0 ? '#b6895d' : '#a97d52'} size={[6.3 - Math.abs(pz) * 0.48, 0.46]} roughness={0.84} />
          </mesh>
        ))}

        {/* Continuous Chord Balustrade Rails Meeting Stair Entrance Posts */}
        {balustradePosts.map((p, idx) => (
          <mesh key={`balustrade-post-${idx}`} position={[p.x, 0.44, p.z]} castShadow>
            <boxGeometry args={[0.09, 0.88, 0.09]} />
            <BuildingMaterial surface="timber-vertical" color="#6a492f" size={[0.09, 0.88]} roughness={0.86} />
          </mesh>
        ))}
        {balustradeSpans.map((span, idx) => (
          <group key={`balustrade-span-${idx}`}>
            <mesh position={span.top.position} quaternion={span.top.quaternion} castShadow>
              <boxGeometry args={[0.075, span.top.length, 0.07]} />
              <BuildingMaterial surface="timber-vertical" color="#7f5838" size={[0.07, span.top.length]} roughness={0.8} />
            </mesh>
            <mesh position={span.mid.position} quaternion={span.mid.quaternion}>
              <boxGeometry args={[0.05, span.mid.length, 0.05]} />
              <BuildingMaterial surface="timber-vertical" color="#6a482e" size={[0.05, span.mid.length]} roughness={0.86} />
            </mesh>
          </group>
        ))}

        <InstancedBoxes items={deckBalusters} surface="timber-vertical" repeat={[0.125, 0.75]} tint="#6a482e" roughness={0.86} />

        {/* Warm Woven Circular Rug in center */}
        <mesh position={[-0.25, 0.035, 0.25]} receiveShadow>
          <cylinderGeometry args={[1.65, 1.65, 0.02, 24]} />
          <BuildingMaterial surface="rug-pattern" color="#ebd5b8" repeat={[1, 1]} roughness={0.94} />
        </mesh>
        <mesh position={[-0.25, 0.04, 0.25]} receiveShadow>
          <cylinderGeometry args={[1.18, 1.18, 0.02, 24]} />
          <BuildingMaterial surface="carpet" color="#d09572" size={[2.36, 2.36]} roughness={0.94} />
        </mesh>

        {/* Four Corner Timber Posts Seated Inside Deck Bounds (±2.68) + Overhead Tie-Beams */}
        {[
          [-TREEHOUSE_CORNER_POST_OFFSET, TREEHOUSE_CORNER_POST_OFFSET],
          [TREEHOUSE_CORNER_POST_OFFSET, TREEHOUSE_CORNER_POST_OFFSET],
          [-TREEHOUSE_CORNER_POST_OFFSET, -TREEHOUSE_CORNER_POST_OFFSET],
          [TREEHOUSE_CORNER_POST_OFFSET, -TREEHOUSE_CORNER_POST_OFFSET],
        ].map(([px, pz], idx) => (
          <group key={`deck-post-${idx}`} position={[px, 0, pz]}>
            <mesh position={[0, 1.15, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.2, 2.3, 0.2]} />
              <BuildingMaterial surface="timber-vertical" color="#825e40" size={[0.2, 2.3]} roughness={0.88} />
            </mesh>
            <mesh position={[0, 2.32, 0]} castShadow>
              <boxGeometry args={[0.3, 0.1, 0.3]} />
              <BuildingMaterial surface="timber" color="#6d4c33" size={[0.3, 0.1]} roughness={0.88} />
            </mesh>
            {(idx === 0 || idx === 3) && (
              <mesh position={[idx === 0 ? 0.24 : -0.24, 1.92, 0]}>
                <cylinderGeometry args={[0.085, 0.065, 0.18, 6]} />
                <meshStandardMaterial
                  ref={idx === 0 ? lanternARef : lanternBRef} name={STATIC_BATCH_ROOT_NAME}
                  color="#fff3d2"
                  emissive="#ffca6d"
                  emissiveIntensity={1.2}
                  roughness={0.25}
                />
              </mesh>
            )}
          </group>
        ))}

        {/* Overhead Pergola Tie-Beams Connecting Deck Posts & Supporting Fairy Lights/Planters */}
        <mesh position={[0, 2.22, TREEHOUSE_CORNER_POST_OFFSET]} castShadow>
          <boxGeometry args={[TREEHOUSE_CORNER_POST_OFFSET * 2 + 0.18, 0.11, 0.12]} />
          <BuildingMaterial surface="timber" color="#735035" size={[5.54, 0.11]} roughness={0.86} />
        </mesh>
        <mesh position={[TREEHOUSE_CORNER_POST_OFFSET, 2.22, 0]} castShadow>
          <boxGeometry args={[0.12, 0.11, TREEHOUSE_CORNER_POST_OFFSET * 2 + 0.18]} />
          <BuildingMaterial surface="timber" color="#735035" size={[5.54, 0.11]} roughness={0.86} />
        </mesh>
        <mesh position={[-TREEHOUSE_CORNER_POST_OFFSET, 2.22, 1.06]} castShadow>
          <boxGeometry args={[0.12, 0.11, 3.25]} />
          <BuildingMaterial surface="timber" color="#735035" size={[3.25, 0.11]} roughness={0.86} />
        </mesh>
        {/* Kniebänder Pfosten→Riegel (Süd- und Ostseite) mit Holznägeln */}
        <KneeBrace position={[-TREEHOUSE_CORNER_POST_OFFSET + 0.3, 1.94, TREEHOUSE_CORNER_POST_OFFSET]} rotationZ={Math.PI / 4} length={0.82} color="#6d4c33" />
        <KneeBrace position={[TREEHOUSE_CORNER_POST_OFFSET - 0.3, 1.94, TREEHOUSE_CORNER_POST_OFFSET]} rotationZ={-Math.PI / 4} length={0.82} color="#6d4c33" />
        <group rotation={[0, Math.PI / 2, 0]}>
          <KneeBrace position={[-TREEHOUSE_CORNER_POST_OFFSET + 0.3, 1.94, TREEHOUSE_CORNER_POST_OFFSET]} rotationZ={Math.PI / 4} length={0.82} color="#6d4c33" />
          <KneeBrace position={[TREEHOUSE_CORNER_POST_OFFSET - 0.3, 1.94, TREEHOUSE_CORNER_POST_OFFSET]} rotationZ={-Math.PI / 4} length={0.82} color="#6d4c33" />
        </group>
        <TimberPeg position={[-TREEHOUSE_CORNER_POST_OFFSET, 2.22, TREEHOUSE_CORNER_POST_OFFSET + 0.11]} />
        <TimberPeg position={[TREEHOUSE_CORNER_POST_OFFSET, 2.22, TREEHOUSE_CORNER_POST_OFFSET + 0.11]} />
        <TimberPeg position={[TREEHOUSE_CORNER_POST_OFFSET + 0.11, 2.22, -TREEHOUSE_CORNER_POST_OFFSET]} axis="x" />

        {/* Front Cabin Porch Beam Post anchoring west fairy light string */}
        <group position={[-TREEHOUSE_CORNER_POST_OFFSET, 0, -0.55]}>
          <mesh position={[0, 1.15, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.18, 2.3, 0.18]} />
            <BuildingMaterial surface="timber-vertical" color="#7c573a" size={[0.18, 2.3]} roughness={0.88} />
          </mesh>
          <mesh position={[0, 2.32, 0]} castShadow>
            <boxGeometry args={[0.26, 0.09, 0.26]} />
            <BuildingMaterial surface="timber" color="#67462d" size={[0.26, 0.09]} roughness={0.88} />
          </mesh>
        </group>

        {/* North-West Timber Cabin Nook with Post-Supported Roof, Pierced Window & Hinged Shutters */}
        <group position={[-1.75, 0, -1.75]}>
          {/* 4 Structural Cabin Corner Posts bearing the slanted Cedar Roof */}
          {[
            [-1.08, -0.92, 2.52],
            [1.08, -0.92, 2.52],
            [-1.08, 0.92, 2.12],
            [1.08, 0.92, 2.12],
          ].map(([cx, cz, ch], idx) => (
            <mesh key={`cabin-post-${idx}`} position={[cx, ch * 0.5, cz]} castShadow>
              <boxGeometry args={[0.14, ch, 0.14]} />
              <BuildingMaterial surface="timber-vertical" color="#6a482f" size={[0.14, ch]} roughness={0.86} />
            </mesh>
          ))}
          {/* Slanted Cedar Shake Roof Canopy Resting Directly on Cabin Posts */}
          <mesh position={[0, 2.35, 0]} rotation={[0.22, 0, 0]} castShadow>
            <boxGeometry args={[2.52, 0.09, 2.28]} />
            <BuildingMaterial surface="shingle-wood" color="#7a5a40" size={[2.52, 2.28]} roughness={0.88} />
          </mesh>
          <group position={[0, 2.35, 0]} rotation={[0.22, 0, 0]}>
            <InstancedBoxes items={cabinShingles} surface="shingle-wood" repeat={[0.5, 0.5]} tint="#a8845f" roughness={0.9} useMap={false} />
          </group>
          {/* Back North Timber Wall */}
          <mesh position={[0, 1.18, -0.92]} castShadow>
            <boxGeometry args={[2.16, 2.32, 0.08]} />
            <BuildingMaterial surface="board-batten" color="#7b563b" size={[2.16, 2.32]} roughness={0.86} />
          </mesh>
          {/* Framed West Window Wall with Real Open Cutout & Hinged Double Shutters */}
          <group position={[-1.08, 0, 0]}>
            {/* Lower Sill Wall & Upper Header Lintel */}
            <mesh position={[0, 0.44, 0]} castShadow>
              <boxGeometry args={[0.09, 0.88, 1.84]} />
              <BuildingMaterial surface="board-batten" color="#78543a" size={[1.84, 0.88]} roughness={0.86} />
            </mesh>
            <mesh position={[0, 1.94, 0]} castShadow>
              <boxGeometry args={[0.09, 0.56, 1.84]} />
              <BuildingMaterial surface="board-batten" color="#78543a" size={[1.84, 0.56]} roughness={0.86} />
            </mesh>
            {/* Left & Right Window Jamb Walls leaving clear center 0.78m window cutout */}
            <mesh position={[0, 1.27, -0.66]} castShadow>
              <boxGeometry args={[0.09, 0.78, 0.52]} />
              <BuildingMaterial surface="timber-vertical" color="#78543a" size={[0.52, 0.78]} roughness={0.86} />
            </mesh>
            <mesh position={[0, 1.27, 0.66]} castShadow>
              <boxGeometry args={[0.09, 0.78, 0.52]} />
              <BuildingMaterial surface="timber-vertical" color="#78543a" size={[0.52, 0.78]} roughness={0.86} />
            </mesh>
            {/* Window Trim Frame & Sill */}
            <mesh position={[-0.03, 0.89, 0]} castShadow>
              <boxGeometry args={[0.16, 0.05, 0.88]} />
              <BuildingMaterial surface="timber" color="#5e3e28" size={[0.88, 0.05]} roughness={0.84} />
            </mesh>
            {/* Sprossenfenster in der Öffnung + Einfassung außen (-x) */}
            <group position={[-0.05, 1.27, 0]} rotation={[0, Math.PI, 0]}>
              <CasementSash
                width={0.74}
                height={0.74}
                frameColor="#5e3e28"
                glassEmissive="#ffd9a0"
                axis="x"
              />
              <WindowSurround width={0.74} height={0.74} color="#5e3e28" axis="x" />
            </group>
            {/* Interactive Hinged Left & Right Wooden Shutters */}
            <group
              position={[0.05, 1.27, 0]}
              onClick={(e) => {
                if (e.delta > 6) return;
                e.stopPropagation();
                if (characterMotionState.y < TREEHOUSE_DECK_HEIGHT - 0.85) {
                  useGameStore
                    .getState()
                    .setActionFeedback('Gehe die Holztreppe hinauf, um die Fensterläden zu öffnen.');
                  return;
                }
                useGameStore.getState().toggleOpenedWorldObject('open-th-shutter');
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                document.body.style.cursor = 'pointer';
              }}
              onPointerOut={() => {
                document.body.style.cursor = 'auto';
              }}
            >
              <group ref={leftShutterRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0, -0.39]}>
                <mesh position={[0, 0, 0.19]} castShadow>
                  <boxGeometry args={[0.045, 0.74, 0.37]} />
                  <BuildingMaterial surface="timber-vertical" color="#62422a" size={[0.045, 0.74]} roughness={0.84} />
                </mesh>
              </group>
              <group ref={rightShutterRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0, 0.39]}>
                <mesh position={[0, 0, -0.19]} castShadow>
                  <boxGeometry args={[0.045, 0.74, 0.37]} />
                  <BuildingMaterial surface="timber-vertical" color="#62422a" size={[0.045, 0.74]} roughness={0.84} />
                </mesh>
              </group>
            </group>
          </group>

          {/* Hanging Wooden Bookshelf Mounted Cleanly onto Back Wall */}
          <group position={[0.15, 1.38, -0.8]}>
            <mesh castShadow>
              <boxGeometry args={[0.98, 0.05, 0.24]} />
              <BuildingMaterial surface="timber" color="#6a482f" size={[0.98, 0.05]} roughness={0.8} />
            </mesh>
            <BookRow width={0.86} seed={23} tier={detailTier} position={[0, 0.03, 0]} />
          </group>
        </group>

        {/* Lesehaengematte im SW-Deck: einzige Konstruktion (Pfosten,
            Seilfaecher, Spreizstaebe, durchhaengender Stoff). Sitzpunkt
            und Blickrichtung aus placementGeometry. */}
        <group
          position={[HAMMOCK_POS.x, 0, HAMMOCK_POS.z]}
          onClick={(e) => {
            if (e.delta > 6) return;
            e.stopPropagation();
            if (characterMotionState.y < TREEHOUSE_DECK_HEIGHT - 0.85) {
              useGameStore
                .getState()
                .setActionFeedback('Gehe die Holztreppe hinauf, um die Hängematte zu nutzen.');
              return;
            }
            useGameStore.getState().sitOnTarget({
              label: 'die Lesehängematte',
              seatX: HAMMOCK_SEAT_POS.x,
              seatY: deckY + HAMMOCK_SEAT_Y_OFFSET,
              seatZ: HAMMOCK_SEAT_POS.z,
              seatYaw: HAMMOCK_SEAT_YAW,
              returnX: -0.75,
              returnZ: 0.85,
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
          {/* Pfosten mit Basisschuhen auf den Deckplanken */}
          {[-HAMMOCK_POST_OFFSET_Z, HAMMOCK_POST_OFFSET_Z].map((hz, idx) => (
            <group key={`hammock-post-${idx}`} position={[0, 0, hz]}>
              <mesh position={[0, 0.04, 0]} castShadow>
                <boxGeometry args={[0.22, 0.08, 0.22]} />
                <BuildingMaterial surface="metal" color="#35383c" size={[0.22, 0.08]} roughness={0.5} metalness={0.7} />
              </mesh>
              <mesh position={[0, 0.58, 0]} castShadow receiveShadow>
                <cylinderGeometry args={[0.065, 0.08, 1.16, 10]} />
                <BuildingMaterial surface="timber-vertical" color="#67462e" size={[0.408, 1.16]} roughness={0.86} />
              </mesh>
              <mesh
                position={[0, HAMMOCK_ANCHOR_LOCAL_Y, hz < 0 ? 0.07 : -0.07]}
                rotation={[Math.PI / 2, 0, 0]}
              >
                <torusGeometry args={[0.04, 0.011, 6, 12]} />
                <BuildingMaterial surface="metal" color="#2f3236" size={[0.251, 0.022]} roughness={0.4} metalness={0.82} />
              </mesh>
            </group>
          ))}
          {/* Pendelnder Teil: Drehpunkt auf Ankerhoehe */}
          <group ref={hammockSwayRef} name={STATIC_BATCH_ROOT_NAME} position={[0, HAMMOCK_ANCHOR_LOCAL_Y, 0]}>
            <group position={[0, -HAMMOCK_ANCHOR_LOCAL_Y, 0]}>
              {/* Seilfaecher: Augbolzen -> Spreizstab-Enden und -Mitte */}
              {[-1, 1].flatMap((dir) =>
                [-0.3, 0, 0.3].map((rx) => {
                  const rope = computeBeamBetween(
                    0,
                    HAMMOCK_ANCHOR_LOCAL_Y,
                    dir * (HAMMOCK_POST_OFFSET_Z - 0.07),
                    rx,
                    HAMMOCK_SPREADER_LOCAL_Y,
                    dir * HAMMOCK_SPREADER_OFFSET_Z,
                  );
                  return (
                    <mesh
                      key={`hammock-rope-${dir}-${rx}`}
                      position={rope.position}
                      quaternion={rope.quaternion}
                    >
                      <cylinderGeometry args={[0.011, 0.011, rope.length, 6]} />
                      <BuildingMaterial surface="rope" color="#b39a74" size={[0.05, 0.8]} roughness={0.92} />
                    </mesh>
                  );
                }),
              )}
              {/* Spreizstaebe */}
              {[-HAMMOCK_SPREADER_OFFSET_Z, HAMMOCK_SPREADER_OFFSET_Z].map((sz, bIdx) => (
                <mesh
                  key={`spreader-${bIdx}`}
                  position={[0, HAMMOCK_SPREADER_LOCAL_Y, sz]}
                  rotation={[0, 0, Math.PI / 2]}
                  castShadow
                >
                  <cylinderGeometry args={[0.025, 0.025, 0.68, 8]} />
                  <BuildingMaterial surface="timber" color="#7b5538" size={[0.157, 0.68]} roughness={0.84} />
                </mesh>
              ))}
              {/* Durchhaengende Stoffflaeche zwischen den Spreizstaeben */}
              <mesh geometry={hammockFabricGeo} castShadow receiveShadow>
                <BuildingMaterial surface="linen" color="#d8c5aa" size={[1.1, 2.2]} roughness={0.92} side={THREE.DoubleSide} />
              </mesh>
              {/* Kissen am Kopfende, tangential auf der ansteigenden
                  Stoffflaeche (placementGeometry); sinkt besetzt mit. */}
              <group
                ref={hammockPillowRef} name={STATIC_BATCH_ROOT_NAME}
                position={getHammockPillowPlacement(0).position}
                rotation={getHammockPillowPlacement(0).rotation}
              >
                <Cushion
                  size={getHammockPillowPlacement(0).size}
                  color={getHammockPillowPlacement(0).color}
                />
              </group>
            </group>
          </group>
        </group>

        {/* Secret Loose Floorboard Compartment on the Deck */}
        <group
          position={[-0.65, 0.02, -1.45]}
          onClick={(e) => {
            if (e.delta > 6) return;
            e.stopPropagation();
            if (characterMotionState.y < TREEHOUSE_DECK_HEIGHT - 0.85) {
              useGameStore
                .getState()
                .setActionFeedback('Gehe die Holztreppe hinauf, um das Baumhaus zu betreten.');
              return;
            }
            useGameStore.getState().toggleOpenedWorldObject('open-th-floorboard');
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            document.body.style.cursor = 'auto';
          }}
        >
          <group ref={floorLidRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.01, -0.21]}>
            <mesh position={[0, 0, 0.21]} castShadow receiveShadow>
              <boxGeometry args={[0.62, 0.035, 0.44]} />
              <BuildingMaterial surface="floorboards" color="#88603e" size={[0.62, 0.035]} roughness={0.82} />
            </mesh>
          </group>
          <mesh position={[0, -0.05, 0]} castShadow>
            <boxGeometry args={[0.38, 0.11, 0.26]} />
            <BuildingMaterial surface="metal" color="#cda85c" size={[0.38, 0.11]} roughness={0.3} metalness={0.82} />
          </mesh>
        </group>

        {/* Low Reading Cushions & Cozy Tea Table: Kissen liegen direkt
            auf den Deckplanken (placementGeometry), Sitzpunkt aus der
            Kissenoberkante abgeleitet. */}
        {DECK_CUSHIONS.map((cushion, idx) => (
          <group
            key={`deck-cushion-${idx}`}
            position={[cushion.position[0], 0, cushion.position[2]]}
            onClick={(e) => {
              if (e.delta > 6) return;
              e.stopPropagation();
              if (characterMotionState.y < TREEHOUSE_DECK_HEIGHT - 0.85) {
                useGameStore
                  .getState()
                  .setActionFeedback('Gehe die Holztreppe hinauf, um das Baumhaus zu betreten.');
                return;
              }
              useGameStore.getState().sitOnTarget({
                label: 'das Baumhaus-Kissen',
                seatX: cushion.position[0],
                seatY: deckY + getSitRootYForSurface(DECK_CUSHION_TOP_Y),
                seatZ: cushion.position[2],
                seatYaw: cushion.seatYaw,
                returnX: cushion.position[0] * 0.35,
                returnZ: cushion.position[2] * 0.35,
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
            <Cushion
              size={cushion.size}
              color={cushion.color}
              position={[0, cushion.position[1], 0]}
              rotation={cushion.rotation}
            />
          </group>
        ))}

        {/* Low Cedar Tea Table with Teapot */}
        <group
          position={[1.45, 0, -0.65]}
          onClick={(e) => {
            if (e.delta > 6) return;
            e.stopPropagation();
            if (characterMotionState.y < TREEHOUSE_DECK_HEIGHT - 0.85) {
              useGameStore
                .getState()
                .setActionFeedback('Gehe die Holztreppe hinauf, um das Baumhaus zu betreten.');
              return;
            }
            useGameStore.getState().setActionFeedback('Vom Teetisch im Baumhaus hast du einen weiten Blick über die Wiesen.');
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            document.body.style.cursor = 'auto';
          }}
        >
          <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.48, 0.44, 0.08, 16]} />
            <BuildingMaterial surface="timber" color="#876143" size={[0.96, 0.96]} roughness={0.74} />
          </mesh>
          <mesh position={[0, 0.14, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.22, 0.26, 10]} />
            <BuildingMaterial surface="timber" color="#755237" size={[0.88, 0.26]} roughness={0.86} />
          </mesh>
          {/* Teekanne mit Tülle/Henkel statt Kugel (Paket D) */}
          <group position={[0.06, 0.32, 0.04]} rotation={[0, -0.8, 0]}>
            <TeapotModel color="#f1ede3" scale={1.05} />
          </group>
          <group position={[-0.16, 0.32, -0.08]}>
            <TeacupModel color="#f6efdd" />
          </group>
        </group>

        <pointLight
          ref={lightRef} name={STATIC_BATCH_ROOT_NAME}
          position={[0.4, 2.2, 0.2]}
          color="#ffdca0"
          intensity={1.1}
          distance={13}
          decay={1.8}
        />
      </group>
    </group>
  );
}

function SecretGroveScenery() {
  const detailTier = useMemo(() => currentArchitectureDetailTier(), []);
  // Quellteich reagiert auf die Quelle (Punkt 9): Nach dem Trinken
  // fließt die Oberfläche sichtbar schneller und leuchtet stärker.
  const springActive = useGameStore((s) =>
    Boolean(s.activatedMechanisms['mech-sec-moonwell']),
  );
  const springFlowRef = useRef(0.45);
  const springScrollRef = useRef(0);
  const springWaterRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const springWaterMeshRef = useRef<THREE.Mesh>(null);
  const shrineCrystalRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const fireflyMeshRef = useRef<THREE.InstancedMesh>(null);
  const shrineLightRef = useRef<THREE.PointLight>(null);
  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  // Own clone: offset is animated below and must not scroll other waters sharing the cache.
  const waterTex = useMemo(
    () => cloneProceduralTextureSet(getProceduralTextureSet('water-normal', 2, 2)),
    [],
  );
  const haloTex = useMemo(() => getSoftGlowHaloTexture(), []);

  const springStoneGeos = useMemo(
    () =>
      [8, 14.7, 21.3, 27.9].map((seed) =>
        createOrganicPebbleGeometry(seed, 0.3, 2, {
          kind: 'limestone',
          mossAmount: 0.95,
          wetBase: true,
        }),
      ),
    [],
  );
  const limestoneTex = useMemo(
    () => getProceduralTextureSet('limestone', 1, 1),
    [],
  );
  const shrineCrystalGeo = useMemo(() => createBrilliantCrystalGeometry(0.24, 0.56), []);
  // Kirschblüte (rosa) als Blütenbaum, grüne als Weide – vorher
  // hatten alle sechs denselben generischen Stamm/Krone, nur die
  // Farbe unterschied sie (Kommentar versprach Cherry/Willow).
  // Reconcile: Art-/Variantenwahl meines Passes (blossom/willow statt
  // Geminis blossom/oak) plus Geminis Blattspray-Schicht, je Krone mit
  // identischem Seed/Art/Skala erzeugt, damit die Hülle deckt.
  const groveTreeGeos = useMemo(
    () => ({
      blossomTrunk: createSculptedTreeTrunkGeometry(17.3, { species: 'blossom' }),
      blossomCrown: createSculptedTreeCrownGeometry(19.1, 1.0, 2, {
        species: 'blossom',
        leafCount: 84,
        leafLength: 0.16,
      }),
      blossomCrownB: createSculptedTreeCrownGeometry(29.7, 0.96, 2, {
        species: 'blossom',
        leafCount: 84,
        leafLength: 0.16,
      }),
      willowTrunk: createSculptedTreeTrunkGeometry(23.9, { species: 'willow' }),
      willowCrown: createSculptedTreeCrownGeometry(31.3, 1.0, 2, {
        species: 'willow',
        leafCount: 96,
        leafLength: 0.15,
      }),
      blossomSpray: createCrownLeafSprayShellGeometry(
        resolveCrownLobeLayout(19.1, 'blossom', 1.0),
        19.1,
        48,
        0.6,
      ),
      blossomSprayB: createCrownLeafSprayShellGeometry(
        resolveCrownLobeLayout(29.7, 'blossom', 0.96),
        29.7,
        48,
        0.6,
      ),
      willowSpray: createCrownLeafSprayShellGeometry(
        resolveCrownLobeLayout(31.3, 'willow', 1.0),
        31.3,
        46,
        0.6,
      ),
    }),
    [],
  );

  const springGroundY = getAreaHeight(
    'secret-grove',
    SECRET_GROVE_SPRING_CENTER.x,
    SECRET_GROVE_SPRING_CENTER.z,
  );
  const shrineY = getAreaHeight('secret-grove', -3.2, -3.6);

  const blossomTrees = useMemo(() => {
    const coords: Array<[number, number, string, number]> = [
      [-7.2, -6.4, '#f3b9cb', 0.96],
      [7.4, -6.2, '#f0aecd', 1.02],
      [7.2, 5.8, '#e9b7d0', 0.9],
      [-11.8, -8.8, '#8ab782', 1.08],
      [11.6, 8.8, '#7ca979', 1.05],
      [-0.6, -12.6, '#f2bed0', 1.04],
    ];
    return coords.map(([x, z, canopyColor, scale], idx) => ({
      x,
      z,
      y: getAreaHeight('secret-grove', x, z) - 0.08,
      canopyColor,
      scale,
      rotY: idx * 1.15,
    }));
  }, []);

  const springStones = useMemo(() => {
    return Array.from({ length: 14 }, (_, idx) => {
      const ang = (idx / 14) * Math.PI * 2;
      const r = 1.72 + (idx % 2) * 0.14;
      const x = SECRET_GROVE_SPRING_CENTER.x + Math.cos(ang) * r;
      const z = SECRET_GROVE_SPRING_CENTER.z + Math.sin(ang) * r;
      return {
        x,
        z,
        y: getAreaHeight('secret-grove', x, z) + 0.04,
        scale: 0.72 + (idx % 3) * 0.24,
        rotY: ang,
      };
    });
  }, []);

  const fireflyGeo = useMemo(() => new THREE.SphereGeometry(0.055, 8, 6), []);
  const fireflyMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#ffefad',
        transparent: true,
        opacity: 0.92,
      }),
    [],
  );
  const fireflySeeds = useMemo(() => {
    const rand = seededRand(8102);
    return Array.from({ length: 22 }, () => ({
      baseX: (rand() - 0.5) * 18,
      baseY: 0.7 + rand() * 1.9,
      baseZ: (rand() - 0.5) * 18,
      phase: rand() * Math.PI * 2,
      speed: 0.6 + rand() * 0.7,
    }));
  }, []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const fireflyFadeRef = useRef(0);

  useEffect(() => {
    return () => {
      fireflyGeo.dispose();
      fireflyMat.dispose();
      springStoneGeos.forEach((geo) => geo.dispose());
      shrineCrystalGeo.dispose();
      Object.values(groveTreeGeos).forEach((geo) => geo.dispose());
      disposeProceduralTextureSet(waterTex);
    };
  }, [
    fireflyGeo,
    fireflyMat,
    springStoneGeos,
    shrineCrystalGeo,
    groveTreeGeos,
    waterTex,
  ]);

  useFrame(({ clock }, rawDelta) => {
    const t = clock.getElapsedTime();
    const delta = Math.min(rawDelta, 0.08);
    // Flow-Phase akkumulieren (kein Offset-Sprung beim Umschalten).
    springFlowRef.current = THREE.MathUtils.damp(
      springFlowRef.current,
      springActive ? 1 : 0.45,
      2.4,
      delta,
    );
    const springFlow = springFlowRef.current;
    springScrollRef.current =
      (springScrollRef.current + delta * (0.014 + springFlow * 0.05)) % 1;
    waterTex.normalMap.offset.x = springScrollRef.current * 1.3;
    waterTex.normalMap.offset.y = -springScrollRef.current;
    if (springWaterRef.current) {
      springWaterRef.current.emissiveIntensity =
        0.08 + springFlow * 0.16 + Math.sin(t * (1.5 + springFlow)) * 0.04;
    }
    if (springWaterMeshRef.current) {
      springWaterMeshRef.current.position.y =
        Math.max(springGroundY + 0.16, -0.14) +
        getScaledWaterLevelOffset(WATER_LEVEL_BASIN_SCALE);
    }
    if (shrineCrystalRef.current) {
      shrineCrystalRef.current.emissiveIntensity = 1.05 + Math.sin(t * 2.1) * 0.24;
    }
    if (shrineLightRef.current) {
      shrineLightRef.current.intensity = 1.05 + Math.sin(t * 1.8) * 0.18;
    }
    const mesh = fireflyMeshRef.current;
    if (mesh) {
      // Glühwürmchen nur abends/nachts (vorher leuchteten sie immer).
      const { resolvedTimeOfDay, resolvedWeather } =
        getEffectiveAtmosphereModes(
          useGameStore.getState(),
          getAtmosphereElapsedSec(),
        );
      fireflyFadeRef.current = THREE.MathUtils.damp(
        fireflyFadeRef.current,
        getFireflyActivity(resolvedTimeOfDay, resolvedWeather),
        2.0,
        delta,
      );
      const fireflyFade = fireflyFadeRef.current;
      mesh.visible = fireflyFade > 0.02;
      fireflyMat.opacity = 0.92 * fireflyFade;
      for (let i = 0; i < fireflySeeds.length; i++) {
        const f = fireflySeeds[i];
        const x = f.baseX + Math.sin(t * f.speed + f.phase) * 0.45;
        const z = f.baseZ + Math.cos(t * f.speed * 0.9 + f.phase) * 0.45;
        const y =
          getAreaHeight('secret-grove', x, z) +
          f.baseY +
          Math.sin(t * 1.6 + f.phase) * 0.25;
        const pulse = 0.65 + Math.sin(t * 3.1 + f.phase) * 0.35;
        dummy.position.set(x, y, z);
        dummy.scale.setScalar(pulse * fireflyFade);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {/* Crystal Spring Water Disc & Organic Mossy Stone Ring */}
      <mesh
        ref={springWaterMeshRef} name={STATIC_BATCH_ROOT_NAME}
        position={[
          SECRET_GROVE_SPRING_CENTER.x,
          Math.max(springGroundY + 0.16, -0.14),
          SECRET_GROVE_SPRING_CENTER.z,
        ]}
        rotation={[-Math.PI / 2, 0, 0]}
        receiveShadow
      >
        <circleGeometry args={[1.66, 40]} />
        <meshPhysicalMaterial
          ref={springWaterRef} name={STATIC_BATCH_ROOT_NAME}
          color="#4c9792"
          emissive="#7bd4ca"
          emissiveIntensity={0.13}
          normalMap={waterTex.normalMap}
          normalScale={SHARED_WATER_N}
          roughness={0.05}
          metalness={0.0}
          clearcoat={1.0}
          clearcoatRoughness={0.05}
          ior={1.333}
        />
      </mesh>
      {springStones.map((s, idx) => (
        <mesh
          key={`spring-stone-${idx}`}
          geometry={springStoneGeos[idx % springStoneGeos.length]}
          position={[s.x, s.y, s.z]}
          rotation={[0, s.rotY, 0]}
          scale={[s.scale * 1.1, s.scale * 0.62, s.scale * 0.92]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            vertexColors
            color="#a9b4a4"
            map={limestoneTex.map}
            normalMap={limestoneTex.normalMap}
            normalScale={SHARED_STONE_N}
            roughnessMap={limestoneTex.roughnessMap}
            aoMap={limestoneTex.aoMap}
            aoMapIntensity={0.45}
            roughness={0.87}
          />
        </mesh>
      ))}

      {/* Carved Ancient Moonstone Shrine with Brilliant Faceted Crystal */}
      <group position={[-3.2, shrineY, -3.6]} rotation={[0, 0.48, 0]}>
        <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.72, 0.86, 0.32, 12]} />
          <meshStandardMaterial
            color="#9ba8a1"
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={SHARED_STONE_N}
            roughness={0.88}
          />
        </mesh>
        <mesh position={[-0.38, 1.02, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.26, 1.5, 0.26]} />
          <meshStandardMaterial
            color="#aab7ab"
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={SHARED_STONE_N}
            roughness={0.85}
          />
        </mesh>
        <mesh position={[0.38, 1.02, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.26, 1.5, 0.26]} />
          <meshStandardMaterial
            color="#aab7ab"
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={SHARED_STONE_N}
            roughness={0.85}
          />
        </mesh>
        <mesh position={[0, 1.82, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.22, 0.22, 0.34]} />
          <meshStandardMaterial
            color="#98a59b"
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={SHARED_STONE_N}
            roughness={0.86}
          />
        </mesh>
        {/* Keilsteinbogen zwischen den Pfosten, trägt den Sturz */}
        <group position={[0, 1.3, 0]}>
          <VoussoirArch radius={0.38} depth={0.3} color="#a8b3a6" tier={detailTier} />
        </group>
        <mesh position={[0, 1.12, 0]} geometry={shrineCrystalGeo}>
          <meshPhysicalMaterial
            ref={shrineCrystalRef} name={STATIC_BATCH_ROOT_NAME}
            color="#e7fbf6"
            emissive="#8be8d5"
            emissiveIntensity={1.1}
            roughness={0.08}
            metalness={0.08}
            clearcoat={1.0}
            iridescence={0.7}
          />
        </mesh>
        <sprite position={[0, 1.12, 0]} scale={[1.35, 1.35, 1]}>
          <spriteMaterial
            map={haloTex}
            color="#9bf2e2"
            transparent
            opacity={0.32}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </sprite>
        <pointLight
          ref={shrineLightRef}
          position={[0, 1.25, 0.4]}
          color="#b9f5e6"
          intensity={1.05}
          distance={9}
          decay={1.8}
        />
      </group>

      {/* Sculpted Cherry Blossom & Willow Perimeter Trees */}
      {blossomTrees.map((tree, idx) => {
        const isWillow = idx === 3 || idx === 4; // grüne Weiden, Rest Kirschblüte
        const species = isWillow ? 'willow' : 'blossom';
        const variation = vegetationPlacementVariation(idx * 5.3 + 7, 2);
        return (
          <group
            key={`grove-tree-${idx}`}
            position={[tree.x, tree.y, tree.z]}
            rotation={[variation.tiltX, tree.rotY, variation.tiltZ]}
            scale={[
              tree.scale * variation.scaleX,
              tree.scale * variation.scaleY,
              tree.scale * variation.scaleZ,
            ]}
          >
            <mesh geometry={isWillow ? groveTreeGeos.willowTrunk : groveTreeGeos.blossomTrunk} material={sharedBarkMaterial('secret-grove', species, '#7a5e4e')} castShadow receiveShadow />
            <mesh geometry={isWillow ? groveTreeGeos.willowCrown : variation.variant === 0 ? groveTreeGeos.blossomCrown : groveTreeGeos.blossomCrownB} material={sharedCanopyMaterial('secret-grove', tree.canopyColor)} castShadow receiveShadow />
            <mesh
              geometry={isWillow ? groveTreeGeos.willowSpray : variation.variant === 0 ? groveTreeGeos.blossomSpray : groveTreeGeos.blossomSprayB}
              material={sharedLeafSprayMaterial('secret-grove', species, tree.canopyColor)}
              customDepthMaterial={sharedLeafSprayDepthMaterial(species, 1.6, 4.6)}
              castShadow
              receiveShadow
            />
          </group>
        );
      })}

      {/* Gentle Golden Fireflies */}
      <instancedMesh
        ref={fireflyMeshRef} name={STATIC_BATCH_ROOT_NAME}
        args={[fireflyGeo, fireflyMat, fireflySeeds.length]}
      />
    </group>
  );
}

export function ExpandedAreasScenery({
  areaId,
  isSoftwareGl,
}: {
  areaId: AreaId;
  isSoftwareGl: boolean;
}) {
  const highQuality = useGameStore((s) => s.highQuality);
  // Zustands-Flags, die das Aussehen von Kulissen-Teilen ändern
  // (Baumhaus-Läden/Bodenklappe, Quell-Aktivierung): Sie gehören in
  // den batchKey, damit Batch-Cache (Perf-Pass 4 A) und Rebake bei
  // Änderung korrekt invalidieren statt ein altes Bild zu zeigen.
  const shutterOpen = useGameStore((s) =>
    Boolean(s.openedWorldObjects['open-th-shutter']),
  );
  const floorboardOpen = useGameStore((s) =>
    Boolean(s.openedWorldObjects['open-th-floorboard']),
  );
  const springActive = useGameStore((s) =>
    Boolean(s.activatedMechanisms['mech-sec-moonwell']),
  );
  if (areaId === 'first-meadow') return null;

  return (
    <StaticBatch
      batchKey={`${areaId}|${isSoftwareGl}|${highQuality}|${shutterOpen ? 1 : 0}${floorboardOpen ? 1 : 0}${springActive ? 1 : 0}`}
      cacheId="expanded-scenery"
      // Low: 24-m-Zellen statt 12 m. Gruppen = Material-Signatur
      // × Zelle × Schatten-Flags; gemessen memory-forest Low
      // Main ~592 Calls (CPU-Treiber). Größere Zellen = weniger
      // Gruppen/Calls, dafür mehr Dreiecke je gezeichneter
      // Gruppe (Culling gröber) — bei DPR-Boden ist CPU der
      // Engpass, nicht Fragmentlast. High unverändert 12 m.
      cellSizeM={isLowEndTier() ? 24 : 12}
    >
      {areaId === 'memory-forest' && <MemoryForestScenery />}
      {areaId === 'evening-field' && <EveningFieldScenery />}
      {areaId === 'star-garden' && <StarGardenScenery />}
      {areaId === 'greenhouse' && <GreenhouseScenery isSoftwareGl={isSoftwareGl} />}
      {areaId === 'treehouse' && <TreehouseScenery />}
      {areaId === 'secret-grove' && <SecretGroveScenery />}
      {areaId === 'sunlit-glade' && <SunlitGladeScenery />}
      {areaId === 'whispering-brook' && <WhisperingBrookScenery />}
      <ExpandedAreasDecorations areaId={areaId} />
    </StaticBatch>
  );
}
