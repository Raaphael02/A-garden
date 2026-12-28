/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo, useRef } from 'react';
import { STATIC_BATCH_ROOT_NAME } from '../staticBatch';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../state/useGameStore';
import {
  getAtmosphereElapsedSec,
  getRawTimeOfDayMode,
  getLanternGlowFactor,
} from '../atmosphereCatalog';
import {
  lanternPointLightIntensity,
  scaledLanternEmissive,
} from '../lightingCalibration';
import {
  evalWhisperingBrookWaterfallCascade,
  getAreaHeight,
  getWhisperingBrookBridgeDeckY,
  getWhisperingBrookSpringWaterSurfaceY,
  getWhisperingBrookStreamCenterZ,
  SUNLIT_GLADE_OVERLOOK_CENTER,
  SUNLIT_GLADE_OVERLOOK_HEIGHT,
  WHISPERING_BROOK_BRIDGE_CENTER,
  WHISPERING_BROOK_BRIDGE_HALF_LEN,
  WHISPERING_BROOK_BRIDGE_HALF_W,
  WHISPERING_BROOK_BRIDGE_ROT_Y,
  WHISPERING_BROOK_OUTFLOW_SAMPLES,
  WHISPERING_BROOK_SPRING_AXIS_LEN,
  WHISPERING_BROOK_SPRING_HEAD,
  WHISPERING_BROOK_WATERFALL_POOL,
} from '../terrainMath';
import { ZoneStreamingSection } from './ZoneStreamingSection';
import { SlattedBenchModel } from '../props/ObjectAuditModels';
import {
  getSitRootYForSurface,
  SEAT_SURFACE_Y,
} from '../placementGeometry';
import {
  BROOK_ROWBOAT_CENTER,
  getBrookPebblePlacements,
} from './brookPebbleLayout';
import {
  composeRowboatWorldMatrix,
  ROWBOAT_SEAT_YAW,
} from '../props/rowboatGeometry';
import {
  SUNLIT_GLADE_BIRCHES,
  WHISPERING_BROOK_TREES,
} from '../sceneryTreeLayout';
import {
  WATER_LEVEL_MAX_OFFSET,
  WATER_LEVEL_SPRING_SCALE,
  getCurrentWaterLevelOffset,
  getScaledWaterLevelOffset,
  getWaterFlowFactor,
} from '../waterLevel';
import {
  cloneProceduralTextureSet,
  disposeProceduralTextureSet,
  getProceduralTextureSet,
} from '../proceduralTextures';
import {
  sharedBarkMaterial,
  sharedCanopyMaterial,
  sharedLeafSprayDepthMaterial,
  sharedLeafSprayMaterial,
  sharedPetalMaterial,
} from '../vegetationMaterials';
import {
  createCrownLeafSprayShellGeometry,
  createOrganicBoulderGeometry,
  createSculptedTreeCrownGeometry,
  createSculptedTreeTrunkGeometry,
  createWildflowerSprayGeometry,
  resolveCrownLobeLayout,
  vegetationPlacementVariation,
  type TreeSpeciesKind,
} from '../organicGeometries';
import { RockInstances } from '../props/RockInstances';
import { createTeardropGeometry } from '../props/detailGeometries';
import {
  InstancedBoxes,
  type BoxTransform,
} from '../architectureDetail';
import { BuildingMaterial } from '../buildingMaterials.tsx';
import { isLowEndTier } from '../buildingMaterials';

const SHARED_WOOD_N = new THREE.Vector2(0.45, 0.45);
const SHARED_STONE_N = new THREE.Vector2(0.75, 0.75);
const SHARED_WATER_N = new THREE.Vector2(0.5, 0.5);
const SHARED_MOSS_N = new THREE.Vector2(0.62, 0.62);
const NO_RAYCAST: THREE.Object3D['raycast'] = () => {};

function seededRand(seedStart: number) {
  let seed = seedStart;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

export function SunlitGladeScenery() {
  const lowTier = useMemo(() => isLowEndTier(), []);
  const flowerMeshRef = useRef<THREE.InstancedMesh>(null);
  const lanternMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const lanternLightRef = useRef<THREE.PointLight>(null);

  // Positionen aus sceneryTreeLayout (dieselbe Quelle wie die
  // Collider – vorher fehlte der Außenring in der Kollision).
  const birchTrees = useMemo(
    () =>
      SUNLIT_GLADE_BIRCHES.map((tree) => ({
        ...tree,
        y: getAreaHeight('sunlit-glade', tree.x, tree.z) - 0.08,
      })),
    [],
  );

  const woodTex = useMemo(() => getProceduralTextureSet('wood', 2, 2), []);

  const flowerGeo = useMemo(
    () => createWildflowerSprayGeometry(1, lowTier ? 0 : 1),
    [lowTier],
  );
  // 2 Stamm- × 3 Kronen-Varianten mit Blatt-Hülle statt eines
  // Modells für alle 13 Birken (deterministisch kombiniert).
  // Low-LOD (Perf-Pass 5): Birken hatten keine Tier-Stufe
  // (Stamm/Krone detail 2, leafCount 64 wie High).
  const birchTrunkGeos = useMemo(
    () => [
      createSculptedTreeTrunkGeometry(23, {
        species: 'birch',
        detail: lowTier ? -1 : 2,
      }),
      createSculptedTreeTrunkGeometry(41.6, {
        species: 'birch',
        detail: lowTier ? -1 : 2,
      }),
    ],
    [lowTier],
  );
  const birchCrownGeos = useMemo(
    () =>
      [29, 37.4, 47.9].map((seed) =>
        createSculptedTreeCrownGeometry(seed, 0.98, lowTier ? 0 : 2, {
          species: 'birch',
          leafCount: lowTier ? 12 : 64,
          leafLength: 0.15,
        }),
      ),
    [lowTier],
  );
  // Blattspray je Kronen-Variante (gleicher Seed wie die Krone,
  // damit die Spray-Hülle auf deren Loben-Layout sitzt).
  const birchSprayGeos = useMemo(
    () =>
      [29, 37.4, 47.9].map((seed) =>
        createCrownLeafSprayShellGeometry(
          resolveCrownLobeLayout(seed, 'birch', 0.98),
          seed,
          lowTier ? 16 : 46,
          0.56,
        ),
      ),
    [lowTier],
  );

  const flowerMat = sharedPetalMaterial('sunlit-glade', '#f2efe8');

  useEffect(() => {
    const mesh = flowerMeshRef.current;
    if (!mesh) return;
    const rand = seededRand(5317);
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    const palette = [
      new THREE.Color('#fff5cf'),
      new THREE.Color('#f7d56a'),
      new THREE.Color('#f4c7d7'),
      new THREE.Color('#c8dff7'),
    ];
    for (let i = 0; i < 64; i++) {
      const ang = rand() * Math.PI * 2;
      const r = 4.2 + rand() * 19.5;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      const y = getAreaHeight('sunlit-glade', x, z) - 0.015;
      const s = 0.82 + rand() * 0.75;
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, rand() * Math.PI * 2, (rand() - 0.5) * 0.12);
      dummy.scale.set(s, s * (0.88 + rand() * 0.35), s);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.copy(palette[i % palette.length]);
      mesh.setColorAt(i, color);
    }
    if (lowTier) mesh.count = 40;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();

    return () => {
      flowerGeo.dispose();
      // flowerMat ist ein Shared-Material (sharedPetalMaterial)
      // und wird bewusst nie disposed (Cache-Lebensdauer = App).
      birchTrunkGeos.forEach((geo) => geo.dispose());
      birchCrownGeos.forEach((geo) => geo.dispose());
      birchSprayGeos.forEach((geo) => geo.dispose());
    };
  }, [flowerGeo, birchTrunkGeos, birchCrownGeos, birchSprayGeos, lowTier]);

  useFrame(() => {
    const elapsed = getAtmosphereElapsedSec();
    const rawTimeOfDay = getRawTimeOfDayMode(useGameStore.getState());
    const glow = Math.max(0.28, getLanternGlowFactor(rawTimeOfDay, elapsed));
    if (lanternMatRef.current) lanternMatRef.current.emissiveIntensity = scaledLanternEmissive(1.55, glow);
    if (lanternLightRef.current) lanternLightRef.current.intensity = lanternPointLightIntensity(glow);
  });

  const overlookY = SUNLIT_GLADE_OVERLOOK_HEIGHT + 0.08;

  // Plattform: Deckplanken mit Fugen + Geländer-Baluster (Rampe SW frei)
  const { platformPlanks, platformBalusters } = useMemo(() => {
    const planks: BoxTransform[] = [];
    for (let i = 0; i < 11; i++) {
      planks.push({
        position: [0, 0.025, -2.1 + i * 0.42],
        scale: [4.55, 0.03, 0.375],
        color: i % 2 === 0 ? '#e9e2d4' : '#d9c9ac',
      });
    }
    const balusters: BoxTransform[] = [];
    const runs: Array<{ from: [number, number]; to: [number, number] }> = [
      { from: [-1.9, -1.9], to: [1.9, -1.9] }, // Nord
      { from: [1.9, -1.9], to: [1.9, 1.9] }, // Ost
      { from: [1.9, 1.9], to: [-0.25, 1.9] }, // Süd (Rampenlücke SW)
      { from: [-1.9, 0.25], to: [-1.9, -1.9] }, // West (Rampenlücke SW)
    ];
    for (const run of runs) {
      const len = Math.hypot(run.to[0] - run.from[0], run.to[1] - run.from[1]);
      const count = Math.floor(len / 0.26);
      for (let i = 1; i < count; i++) {
        const t = i / count;
        balusters.push({
          position: [
            run.from[0] + (run.to[0] - run.from[0]) * t,
            0.47,
            run.from[1] + (run.to[1] - run.from[1]) * t,
          ],
          scale: [0.04, 0.86, 0.04],
          color: '#e9e2d4',
        });
      }
    }
    return { platformPlanks: planks, platformBalusters: balusters };
  }, []);
  // Trittstein-Weg von der Rampenbasis Richtung Lichtungsmitte
  const overlookPathStones = useMemo<BoxTransform[]>(() => {
    const items: BoxTransform[] = [];
    const startX = SUNLIT_GLADE_OVERLOOK_CENTER.x - 3.4;
    const startZ = SUNLIT_GLADE_OVERLOOK_CENTER.z + 2.2;
    for (let i = 0; i < 7; i++) {
      const t = i / 6;
      const x = startX + (5.5 - startX) * t + Math.sin(t * 5.2) * 0.35;
      const z = startZ + (-4.2 - startZ) * t;
      items.push({
        position: [x, getAreaHeight('sunlit-glade', x, z) + 0.03, z],
        rotation: [0, 0.7 + Math.sin(t * 5.2) * 0.3, 0],
        scale: [0.58, 0.07, 0.44],
        color: i % 2 === 0 ? '#e6e0d2' : '#cfc8b8',
      });
    }
    return items;
  }, []);

  return (
    <group>
      {/* Sculpted Sunlit Birch Grove Trees (inner + streamed outer belt) */}
      {birchTrees.map((tree, idx) => {
        const variation = vegetationPlacementVariation(idx * 4.1 + 3, 3);
        const treeNode = (
          <group
            key={`glade-birch-${idx}`}
            position={[tree.x, tree.y, tree.z]}
            rotation={[variation.tiltX, tree.rotY, variation.tiltZ]}
            scale={[
              tree.scale * variation.scaleX,
              tree.scale * variation.scaleY,
              tree.scale * variation.scaleZ,
            ]}
          >
            <mesh geometry={birchTrunkGeos[idx % birchTrunkGeos.length]} material={sharedBarkMaterial('sunlit-glade', 'birch', '#e4dbc6')} castShadow receiveShadow />
            <mesh geometry={birchCrownGeos[variation.variant]} material={sharedCanopyMaterial('sunlit-glade', tree.canopyColor)} castShadow receiveShadow />
            <mesh
              geometry={birchSprayGeos[variation.variant]}
              material={sharedLeafSprayMaterial('sunlit-glade', 'birch', tree.canopyColor)}
              customDepthMaterial={sharedLeafSprayDepthMaterial('birch', 1.6, 4.6)}
              castShadow
              receiveShadow
            />
          </group>
        );

        if (Math.hypot(tree.x, tree.z) > 21) {
          return (
            <ZoneStreamingSection
              key={`glade-stream-tree-${idx}`}
              centerX={tree.x}
              centerZ={tree.z}
              loadRadius={30}
            >
              {treeNode}
            </ZoneStreamingSection>
          );
        }
        return treeNode;
      })}

      {/* Elevated Talblick Overlook Timber Platform (Northeast Ridge) */}
      <ZoneStreamingSection
        centerX={SUNLIT_GLADE_OVERLOOK_CENTER.x}
        centerZ={SUNLIT_GLADE_OVERLOOK_CENTER.z}
        loadRadius={32}
      >
        <group
          position={[
            SUNLIT_GLADE_OVERLOOK_CENTER.x,
            overlookY,
            SUNLIT_GLADE_OVERLOOK_CENTER.z,
          ]}
        >
          {/* Platform deck & timber planks */}
          <mesh position={[0, -0.06, 0]} receiveShadow castShadow>
            <boxGeometry args={[4.6, 0.18, 4.6]} />
            <meshStandardMaterial
              color="#a87e54"
              map={woodTex.map}
              normalMap={woodTex.normalMap}
              normalScale={SHARED_WOOD_N}
              roughness={0.86}
            />
          </mesh>
          <InstancedBoxes items={platformPlanks} surface="wood" tint="#a87e54" roughness={0.86} />
          {/* Stützpfosten + Schürze unter dem Deck (Hangseite) */}
          {[
            [-2.0, -2.0],
            [2.0, -2.0],
            [-2.0, 2.0],
            [2.0, 2.0],
          ].map(([px, pz], idx) => (
            <mesh key={`overlook-support-${idx}`} position={[px, -0.45, pz]} castShadow>
              <boxGeometry args={[0.16, 0.75, 0.16]} />
              <meshStandardMaterial color="#6e4d32" map={woodTex.map} normalMap={woodTex.normalMap} normalScale={SHARED_WOOD_N} roughness={0.88} />
            </mesh>
          ))}
          {[
            { pos: [0, -0.2, -2.28] as const, size: [4.6, 0.16, 0.06] as const },
            { pos: [2.28, -0.2, 0] as const, size: [0.06, 0.16, 4.6] as const },
            { pos: [0, -0.2, 2.28] as const, size: [4.6, 0.16, 0.06] as const },
            { pos: [-2.28, -0.2, 0] as const, size: [0.06, 0.16, 4.6] as const },
          ].map((skirt, idx) => (
            <mesh key={`overlook-skirt-${idx}`} position={[...skirt.pos]} castShadow>
              <boxGeometry args={[...skirt.size]} />
              <meshStandardMaterial color="#7d5838" map={woodTex.map} normalMap={woodTex.normalMap} normalScale={SHARED_WOOD_N} roughness={0.88} />
            </mesh>
          ))}
          {/* Geländer: Hand-/Mittelholm zwischen den Eckpfosten, SW offen */}
          {[
            { pos: [0, -1.9] as const, len: 3.8, rotY: 0 },
            { pos: [1.9, 0] as const, len: 3.8, rotY: Math.PI / 2 },
            { pos: [0.825, 1.9] as const, len: 2.15, rotY: 0 },
            { pos: [-1.9, -0.825] as const, len: 2.15, rotY: Math.PI / 2 },
          ].map((rail, idx) => (
            <group key={`overlook-rail-${idx}`} position={[rail.pos[0], 0, rail.pos[1]]} rotation={[0, rail.rotY, 0]}>
              <mesh position={[0, 0.92, 0]} castShadow>
                <boxGeometry args={[rail.len, 0.07, 0.1]} />
                <meshStandardMaterial color="#7d5334" map={woodTex.map} normalMap={woodTex.normalMap} normalScale={SHARED_WOOD_N} roughness={0.84} />
              </mesh>
              <mesh position={[0, 0.48, 0]}>
                <boxGeometry args={[rail.len, 0.05, 0.06]} />
                <meshStandardMaterial color="#6a462b" map={woodTex.map} normalMap={woodTex.normalMap} normalScale={SHARED_WOOD_N} roughness={0.86} />
              </mesh>
            </group>
          ))}
          <InstancedBoxes items={platformBalusters} surface="wood" tint="#6e4d32" roughness={0.86} />
          {/* Gentle approach ramp on southwest corner facing clearing */}
          <mesh
            position={[-2.65, -0.22, 1.55]}
            rotation={[0, -0.45, 0.24]}
            receiveShadow
            castShadow
          >
            <boxGeometry args={[1.8, 0.12, 1.6]} />
            <meshStandardMaterial
              color="#9a724b"
              map={woodTex.map}
              normalMap={woodTex.normalMap}
              normalScale={SHARED_WOOD_N}
              roughness={0.88}
            />
          </mesh>
          {/* Corner timber posts & hanging guide lantern */}
          {[
            [-1.9, -1.9],
            [1.9, -1.9],
            [-1.9, 1.9],
            [1.9, 1.9],
          ].map(([px, pz], idx) => (
            <group key={`overlook-post-${idx}`} position={[px, 0.65, pz]}>
              <mesh castShadow>
                <boxGeometry args={[0.16, 1.3, 0.16]} />
                <meshStandardMaterial
                  color="#805b3e"
                  map={woodTex.map}
                  normalMap={woodTex.normalMap}
                  normalScale={SHARED_WOOD_N}
                  roughness={0.88}
                />
              </mesh>
              <mesh position={[0, 0.67, 0]} castShadow>
                <boxGeometry args={[0.21, 0.05, 0.21]} />
                <meshStandardMaterial color="#5e402a" map={woodTex.map} roughness={0.88} />
              </mesh>
            </group>
          ))}
          <group position={[1.9, 1.18, 1.9]}>
            <mesh position={[0, -0.095, 0]} castShadow>
              <cylinderGeometry args={[0.072, 0.088, 0.024, 8]} />
              <BuildingMaterial surface="metal" color="#2e3136" size={[0.2, 0.025]} roughness={0.42} metalness={0.82} />
            </mesh>
            {[0, 1, 2, 3].map((li) => {
              const la = (li / 4) * Math.PI * 2 + Math.PI / 4;
              return (
                <mesh
                  key={`glade-lantern-bar-${li}`}
                  position={[Math.cos(la) * 0.074, 0, Math.sin(la) * 0.074]}
                  castShadow
                >
                  <boxGeometry args={[0.012, 0.19, 0.012]} />
                  <BuildingMaterial surface="metal" color="#2e3136" size={[0.02, 0.19]} roughness={0.42} metalness={0.82} />
                </mesh>
              );
            })}
            <mesh>
              <cylinderGeometry args={[0.068, 0.052, 0.175, 8]} />
              <meshStandardMaterial
                ref={lanternMatRef}
                color="#fff4d5"
                emissive="#ffca6d"
                emissiveIntensity={1.1}
                roughness={0.25}
              />
            </mesh>
            <mesh position={[0, 0.115, 0]} castShadow>
              <coneGeometry args={[0.105, 0.07, 8]} />
              <BuildingMaterial surface="metal" color="#2e3136" size={[0.24, 0.07]} roughness={0.4} metalness={0.84} />
            </mesh>
            <mesh position={[0, 0.165, 0]}>
              <torusGeometry args={[0.022, 0.005, 6, 12]} />
              <BuildingMaterial surface="metal" color="#8c6e3b" size={[0.08, 0.02]} roughness={0.35} metalness={0.84} />
            </mesh>
          </group>
          <pointLight
            ref={lanternLightRef}
            position={[1.7, 1.35, 1.7]}
            color="#ffdba0"
            intensity={0.9}
            distance={11}
            decay={1.8}
          />
          {/* Lattenbank statt Sitzplatte auf zwei Wangen. Sitzpunkt
              war overlookY+0,28 (Plattenmitte) statt Sitzfläche
              minus Sitz-Offset – die Figur schwebte 4,5 cm. */}
          <group
            position={[0.6, 0, -1.25]}
            rotation={[0, 0.35, 0]}
            onClick={(e) => {
              if (e.delta > 6) return;
              e.stopPropagation();
              useGameStore.getState().sitOnTarget({
                label: 'die Talblick-Bank',
                seatX: SUNLIT_GLADE_OVERLOOK_CENTER.x + 0.6,
                seatY: overlookY + getSitRootYForSurface(SEAT_SURFACE_Y.overlookBench),
                seatZ: SUNLIT_GLADE_OVERLOOK_CENTER.z - 1.25,
                seatYaw: -2.2,
                returnX: SUNLIT_GLADE_OVERLOOK_CENTER.x - 0.1,
                returnZ: SUNLIT_GLADE_OVERLOOK_CENTER.z - 0.3,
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
            <SlattedBenchModel
              length={1.45}
              depth={0.52}
              seatTopY={SEAT_SURFACE_Y.overlookBench}
              withBackrest={false}
              woodColor="#b6885e"
              frameColor="#7d5838"
            />
          </group>
        </group>
      </ZoneStreamingSection>

      <InstancedBoxes items={overlookPathStones} surface="stone" tint="#9a958a" roughness={0.92} />

      {/* Instanced Sunlit Wildflower Clusters. Low: kein
          Schatten (Ring-Bounding-Sphere erzwingt sonst jeden
          Schatten-Pass mit allen Instanzen). */}
      <instancedMesh
        ref={flowerMeshRef} name={STATIC_BATCH_ROOT_NAME}
        args={[flowerGeo, flowerMat, 64]}
        castShadow={!lowTier}
        receiveShadow
      />
    </group>
  );
}

export function WhisperingBrookScenery() {
  const lowTier = useMemo(() => isLowEndTier(), []);
  const splashDropsRef = useRef<THREE.InstancedMesh>(null);
  const mistPuffsRef = useRef<THREE.InstancedMesh>(null);
  const splashRingRefs = useRef<Array<THREE.Mesh | null>>([]);
  const springFoamRef = useRef<THREE.Mesh>(null);
  const brookWaterMeshRef = useRef<THREE.Mesh>(null);
  const poolWaterMeshRef = useRef<THREE.Mesh>(null);
  const springWaterMeshRef = useRef<THREE.Mesh>(null);
  const springOutletRef = useRef<THREE.Group>(null);
  const waterfallCurtainGroupRef = useRef<THREE.Group>(null);
  const waterfallChurnRef = useRef<THREE.Mesh>(null);
  const waterFlowTimeRef = useRef(0);
  const springFoamMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const splashBoundsReadyRef = useRef(false);
  const mistBoundsReadyRef = useRef(false);
  const splashDummy = useMemo(() => new THREE.Object3D(), []);
  const boatMatrixScratch = useMemo(
    () => ({
      world: new THREE.Matrix4(),
      inv: new THREE.Matrix4(),
      pos: new THREE.Vector3(),
      quat: new THREE.Quaternion(),
      euler: new THREE.Euler(),
      scale: new THREE.Vector3(),
    }),
    [],
  );
  const bridgeLanternMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#fff2ce',
        emissive: '#ffb852',
        emissiveIntensity: 1.4,
        roughness: 0.2,
      }),
    [],
  );
  const heldPaperBoatId = useGameStore((state) => state.heldPaperBoatId);
  const launchHeldPaperBoatAt = useGameStore(
    (state) => state.launchHeldPaperBoatAt,
  );
  const mossTex = useMemo(() => getProceduralTextureSet('moss', 1, 1), []);
  // Each water body scrolls its normal map at its own rate, so each needs an
  // independent clone — the cached set is shared with the waterwheel flume
  // and other areas and must never be offset-animated directly.
  const brookWaterTex = useMemo(
    () => cloneProceduralTextureSet(getProceduralTextureSet('water-normal', 2, 2)),
    [],
  );
  const poolWaterTex = useMemo(
    () => cloneProceduralTextureSet(getProceduralTextureSet('water-normal', 2, 2)),
    [],
  );
  const springWaterTex = useMemo(
    () => cloneProceduralTextureSet(getProceduralTextureSet('water-normal', 2, 2)),
    [],
  );

  useEffect(() => {
    if (!heldPaperBoatId) {
      document.body.style.cursor = 'auto';
    }
  }, [heldPaperBoatId]);

  const waterLaunchProps = heldPaperBoatId
    ? {
        onClick: (e: ThreeEvent<MouseEvent>) => {
          if (e.delta > 6) return;
          if (e.intersections[0]?.object !== e.eventObject) return;
          e.stopPropagation();
          launchHeldPaperBoatAt(e.point.x, e.point.z);
        },
        onPointerOver: (e: ThreeEvent<PointerEvent>) => {
          if (e.intersections[0]?.object !== e.eventObject) return;
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        },
        onPointerOut: () => {
          document.body.style.cursor = 'auto';
        },
      }
    : undefined;

  // Build winding brook water ribbon seamlessly connecting the waterfall pool outflow to the western woodland stream
  const brookWaterGeo = useMemo(() => {
    const westSegments = 72;
    const xStart = -50;
    const xJunction = 6.0;
    // Cross-section columns as fractions of halfW. The outermost pair is a
    // bank skirt: it reaches past the waterline and drops to (below) the
    // terrain, so the ribbon edge ends inside the bank instead of floating
    // above the carved channel wall.
    const crossFracs = [-1.3, -1, -0.5, 0, 0.5, 1, 1.3];
    const crossCols = crossFracs.length - 1;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const stations: Array<{
      x: number;
      z: number;
      nx: number;
      nz: number;
      halfW: number;
      y: number;
      arcLen: number;
    }> = [];

    let totalArc = 0;
    for (let i = 0; i <= westSegments; i++) {
      const t = i / westSegments;
      const x = THREE.MathUtils.lerp(xStart, xJunction, t);
      const cz = getWhisperingBrookStreamCenterZ(x);
      const slope = Math.cos(x * 0.17 - 0.1) * 0.17 * 2.6;
      const len = Math.hypot(1, slope) || 1;
      const tx = 1 / len;
      const tz = slope / len;
      if (i > 0) {
        const prev = stations[stations.length - 1];
        totalArc += Math.hypot(x - prev.x, cz - prev.z);
      }
      stations.push({
        x,
        z: cz,
        nx: -tz,
        nz: tx,
        halfW: 1.42,
        y: -0.18,
        arcLen: totalArc,
      });
    }

    const baseEastArc = totalArc;
    const eastEndIdx = WHISPERING_BROOK_OUTFLOW_SAMPLES.length - 1;
    for (let i = 1; i <= eastEndIdx; i++) {
      const s = WHISPERING_BROOK_OUTFLOW_SAMPLES[i];
      const frac = i / eastEndIdx;
      const flare = THREE.MathUtils.smoothstep(frac, 0.72, 0.96) * 0.34;
      const tuckUnderPool = THREE.MathUtils.smoothstep(frac, 0.88, 1.0) * 0.028;
      stations.push({
        x: s.x,
        z: s.z,
        nx: -s.tz,
        nz: s.tx,
        halfW: 1.42 + flare,
        y: -0.18 - tuckUnderPool,
        arcLen: baseEastArc + s.arcLen,
      });
    }

    for (let i = 0; i < stations.length; i++) {
      const st = stations[i];
      const u = st.arcLen * 0.28;
      for (let col = 0; col <= crossCols; col++) {
        const frac = crossFracs[col];
        const offset = frac * st.halfW;
        const vx = st.x + st.nx * offset;
        const vz = st.z + st.nz * offset;
        const isSkirt = Math.abs(frac) > 1;
        // Skirt um den maximalen Pegel vertieft: Das Mesh wird um den
        // Offset angehoben, die Kante bleibt trotzdem im Ufer.
        const vy = isSkirt
          ? Math.min(
              st.y,
              getAreaHeight('whispering-brook', vx, vz) -
                0.03 -
                WATER_LEVEL_MAX_OFFSET,
            )
          : st.y;
        positions.push(vx, vy, vz);
        uvs.push(u, (frac + 1) / 2);
      }
    }

    const stride = crossCols + 1;
    for (let i = 0; i < stations.length - 1; i++) {
      for (let col = 0; col < crossCols; col++) {
        const r = i * stride + col;
        indices.push(r, r + 1, r + stride);
        indices.push(r + 1, r + stride + 1, r + stride);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }, []);

  // Build organic waterfall basin surface gently sloping from the plunge pool into the southern brook outflow
  const waterfallPoolGeo = useMemo(() => {
    const rings = 14;
    const radial = 48;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    const angleDiff = (a: number, b: number) => {
      let d = (a - b + Math.PI) % (Math.PI * 2);
      if (d < 0) d += Math.PI * 2;
      return d - Math.PI;
    };

    // Center vertex
    positions.push(0, -0.165, 0);
    uvs.push(0.5, 0.5);

    // One extra skirt ring past the rim drops to (below) the terrain so the
    // pool edge ends inside the bank/cliff instead of floating over the
    // carved basin wall; against the high north/east cliff it stays at water
    // level and disappears into the rock.
    for (let ir = 1; ir <= rings + 1; ir++) {
      const isSkirt = ir > rings;
      const rNorm = isSkirt ? 1.16 : ir / rings;
      for (let ia = 0; ia <= radial; ia++) {
        const theta = (ia / radial) * Math.PI * 2;
        const contour =
          2.84 +
          0.13 * Math.sin(theta * 3 + 0.4) +
          0.08 * Math.cos(theta * 5 - 0.7);
        const southDiff = angleDiff(theta, Math.PI * 0.51);
        const outflowTongue = Math.exp(-Math.pow(southDiff / 0.46, 2)) * 0.62;
        const maxR = contour + outflowTongue;
        const r = maxR * rNorm;
        const lx = Math.cos(theta) * r;
        const lz = Math.sin(theta) * r;
        const edgeSlope = THREE.MathUtils.lerp(
          -0.165,
          -0.18,
          Math.pow(Math.min(rNorm, 1), 1.35),
        );
        const vy = isSkirt
          ? Math.min(
              edgeSlope,
              getAreaHeight(
                'whispering-brook',
                WHISPERING_BROOK_WATERFALL_POOL.x + lx,
                WHISPERING_BROOK_WATERFALL_POOL.z + lz,
              ) -
                0.03 -
                WATER_LEVEL_MAX_OFFSET,
            )
          : edgeSlope;
        positions.push(lx, vy, lz);
        // Increasing U northward toward waterfall so +normalMap.offset.x flows southward out of the pool
        uvs.push(0.5 - lz * 0.28, 0.5 + lx * 0.28);
      }
    }

    const ringStride = radial + 1;
    // Inner fan
    for (let ia = 0; ia < radial; ia++) {
      indices.push(0, 1 + ia + 1, 1 + ia);
    }
    // Outer rings (including the skirt ring)
    for (let ir = 1; ir <= rings; ir++) {
      const ringStart = 1 + (ir - 1) * ringStride;
      const nextRingStart = 1 + ir * ringStride;
      for (let ia = 0; ia < radial; ia++) {
        const a = ringStart + ia;
        const b = ringStart + ia + 1;
        const c = nextRingStart + ia;
        const d = nextRingStart + ia + 1;
        indices.push(a, b, c);
        indices.push(b, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }, []);

  // Build upper spring basin & carved feeder channel water surface flowing out of the rock cleft to the cliff lip
  const upperSourceWaterGeo = useMemo(() => {
    const segments = 28;
    // Start tucked into the grotto rock face so the band has no open end cap;
    // the visible source is the rivulet landing in front of it (below).
    const alongStart = -1.02;
    // Cross-section columns as fractions of halfW; the outermost pair is a
    // bank skirt dropping to (below) the terrain, embedding the ribbon edge
    // in the channel wall instead of leaving it floating above it.
    const crossFracs = [-1.45, -1, -0.5, 0, 0.5, 1, 1.45];
    const alongEnd = WHISPERING_BROOK_SPRING_AXIS_LEN - 0.02;
    const flowX = -Math.SQRT1_2;
    const flowZ = Math.SQRT1_2;
    const acrossX = Math.SQRT1_2;
    const acrossZ = Math.SQRT1_2;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segments; i++) {
      const t = i / segments;
      const along = THREE.MathUtils.lerp(alongStart, alongEnd, t);
      const wander = Math.sin(t * Math.PI * 2.1) * 0.12 * Math.sin(t * Math.PI);
      const poolBulge = Math.exp(-Math.pow((along - 0.35) / 1.35, 2)) * 0.34;
      const halfW = 0.82 + poolBulge;
      const cx = WHISPERING_BROOK_SPRING_HEAD.x + flowX * along + acrossX * wander;
      const cz = WHISPERING_BROOK_SPRING_HEAD.z + flowZ * along + acrossZ * wander;
      const y = getWhisperingBrookSpringWaterSurfaceY(along, 0);

      for (const frac of crossFracs) {
        const vx = cx + acrossX * frac * halfW;
        const vz = cz + acrossZ * frac * halfW;
        const vy =
          Math.abs(frac) > 1
            ? Math.min(
                y,
                getAreaHeight('whispering-brook', vx, vz) -
                  0.04 -
                  WATER_LEVEL_MAX_OFFSET * WATER_LEVEL_SPRING_SCALE,
              )
            : y;
        positions.push(vx, vy, vz);
        // U decreases downstream so +normalMap.offset.x scrolls ripples toward cliff lip
        uvs.push((1 - t) * 5.2, (frac + 1) / 2);
      }
    }
    const stride = crossFracs.length;
    for (let i = 0; i < segments; i++) {
      for (let col = 0; col < stride - 1; col++) {
        const r = i * stride + col;
        indices.push(r, r + stride, r + 1);
        indices.push(r + 1, r + stride, r + stride + 1);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }, []);

  // Visible spring outlet: a rivulet (plus a thinner side trickle) arcs out
  // of the grotto cleft above the spring basin and lands in it with foam, so
  // the feeder channel has a readable source instead of starting mid-pool.
  // Coordinates are in spring-axis space (along/across from the spring head).
  const springRivuletGeos = useMemo(() => {
    const flowX = -Math.SQRT1_2;
    const flowZ = Math.SQRT1_2;
    const acrossX = Math.SQRT1_2;
    const acrossZ = Math.SQRT1_2;
    const axisPoint = (along: number, across: number, y: number) =>
      new THREE.Vector3(
        WHISPERING_BROOK_SPRING_HEAD.x + flowX * along + acrossX * across,
        y,
        WHISPERING_BROOK_SPRING_HEAD.z + flowZ * along + acrossZ * across,
      );
    const basinY = getWhisperingBrookSpringWaterSurfaceY(-0.3, 0);
    // Starts inside the grotto rock, exits under the mossy arch lip and
    // falls into the spring basin.
    const mainCurve = new THREE.CatmullRomCurve3([
      axisPoint(-1.05, 0, basinY + 0.55),
      axisPoint(-0.8, 0, basinY + 0.5),
      axisPoint(-0.6, 0.02, basinY + 0.34),
      axisPoint(-0.42, 0.02, basinY + 0.14),
      axisPoint(-0.3, 0.02, basinY - 0.03),
    ]);
    const trickleCurve = new THREE.CatmullRomCurve3([
      axisPoint(-0.95, 0.34, basinY + 0.42),
      axisPoint(-0.72, 0.36, basinY + 0.3),
      axisPoint(-0.52, 0.38, basinY + 0.12),
      axisPoint(-0.4, 0.4, basinY - 0.03),
    ]);
    const main = new THREE.TubeGeometry(mainCurve, 20, 0.085, 10, false);
    const trickle = new THREE.TubeGeometry(trickleCurve, 16, 0.042, 8, false);
    main.computeBoundingSphere();
    trickle.computeBoundingSphere();
    return { main, trickle };
  }, []);

  // Build sculpted 3D waterfall curtain hugging the spillway lip, mid-cliff rock shelf, and plunging below pool surface
  const waterfallCurtainGeo = useMemo(() => {
    const rows = 28;
    const cols = 14;
    const flowX = -Math.SQRT1_2;
    const flowZ = Math.SQRT1_2;
    const acrossX = Math.SQRT1_2;
    const acrossZ = Math.SQRT1_2;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const pt = evalWhisperingBrookWaterfallCascade(0, 0);

    for (let iy = 0; iy <= rows; iy++) {
      const v = iy / rows;
      const halfW = 0.84 + 0.34 * Math.pow(v, 0.9);

      for (let ix = 0; ix <= cols; ix++) {
        const u01 = ix / cols;
        const u = u01 * 2 - 1;
        const across = u * halfW;
        evalWhisperingBrookWaterfallCascade(v, across, pt);
        const flute =
          Math.sin(u * Math.PI * 3.5 + v * 2.2) * 0.032 * Math.sin(v * Math.PI);
        const along = pt.along + flute;

        const x = WHISPERING_BROOK_SPRING_HEAD.x + flowX * along + acrossX * across;
        const z = WHISPERING_BROOK_SPRING_HEAD.z + flowZ * along + acrossZ * across;
        positions.push(x, pt.y, z);
        uvs.push(u01, v);
      }
    }

    const stride = cols + 1;
    for (let iy = 0; iy < rows; iy++) {
      for (let ix = 0; ix < cols; ix++) {
        const r = iy * stride + ix;
        indices.push(r, r + stride, r + 1);
        indices.push(r + 1, r + stride, r + stride + 1);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }, []);

  // Build narrower outer water veil for multi-layer depth and distinct cascade speed
  const waterfallVeilGeo = useMemo(() => {
    const rows = 24;
    const cols = 10;
    const flowX = -Math.SQRT1_2;
    const flowZ = Math.SQRT1_2;
    const acrossX = Math.SQRT1_2;
    const acrossZ = Math.SQRT1_2;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let iy = 0; iy <= rows; iy++) {
      const v = iy / rows;
      const vEff = 0.04 + v * 0.96;
      const shelfBump = Math.exp(-Math.pow((vEff - 0.52) / 0.14, 2));
      const alongCenter =
        THREE.MathUtils.lerp(9.08, 11.55, Math.pow(vEff, 0.88)) + shelfBump * 0.22;
      const yBase = 2.639 - 2.949 * Math.pow(vEff, 1.72) + shelfBump * 0.1;
      const halfW = 0.62 + 0.28 * Math.pow(vEff, 0.9);
      const veilOffset = 0.075 * Math.sin(v * Math.PI * 0.92 + 0.12);

      for (let ix = 0; ix <= cols; ix++) {
        const u01 = ix / cols;
        const u = u01 * 2 - 1;
        const edgeTuck = Math.pow(Math.abs(u), 2.1) * 0.11;
        const veilFlute =
          Math.cos(u * Math.PI * 4.5 - v * 2.8) * 0.028 * Math.sin(v * Math.PI);
        const along = alongCenter + veilOffset - edgeTuck + veilFlute;
        const across = u * halfW;
        const y = yBase - Math.pow(Math.abs(u), 2.0) * 0.03 * Math.sin(v * Math.PI);

        const x = WHISPERING_BROOK_SPRING_HEAD.x + flowX * along + acrossX * across;
        const z = WHISPERING_BROOK_SPRING_HEAD.z + flowZ * along + acrossZ * across;
        positions.push(x, y, z);
        uvs.push(u01, v);
      }
    }

    const stride = cols + 1;
    for (let iy = 0; iy < rows; iy++) {
      for (let ix = 0; ix < cols; ix++) {
        const r = iy * stride + ix;
        indices.push(r, r + stride, r + 1);
        indices.push(r + 1, r + stride, r + stride + 1);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    return geo;
  }, []);

  const valleyTrees = useMemo(
    () =>
      WHISPERING_BROOK_TREES.map((tree) => ({
        ...tree,
        canopy: tree.canopyColor,
        y: getAreaHeight('whispering-brook', tree.x, tree.z) - 0.1,
      })),
    [],
  );

  const bridgeBalusters = useMemo<BoxTransform[]>(() => {
    const items: BoxTransform[] = [];
    const postXs = [-2.85, -1.75, -0.6, 0.6, 1.75, 2.85];
    for (let x = -2.68; x <= 2.68; x += 0.335) {
      if (postXs.some((px) => Math.abs(px - x) < 0.14)) continue;
      for (const side of [-1, 1]) {
        items.push({
          position: [
            x,
            getWhisperingBrookBridgeDeckY(x) + 0.44,
            side * WHISPERING_BROOK_BRIDGE_HALF_W,
          ],
          scale: [0.04, 0.84, 0.04],
          color: '#e9e2d4',
        });
      }
    }
    return items;
  }, []);
  const abutmentFacing = useMemo<BoxTransform[]>(() => {
    const items: BoxTransform[] = [];
    const palette = ['#e6e0d2', '#cfc8b8', '#dcd4c2', '#c2baa6'];
    for (const dir of [-1, 1]) {
      const bankY = getWhisperingBrookBridgeDeckY(
        dir * WHISPERING_BROOK_BRIDGE_HALF_LEN,
      );
      const faceX =
        dir * (WHISPERING_BROOK_BRIDGE_HALF_LEN + 0.32) - dir * 0.42;
      for (let row = 0; row < 3; row++) {
        for (let col = 0; col < 6; col++) {
          items.push({
            position: [
              faceX,
              bankY - 0.52 + row * 0.21,
              -1.05 + col * 0.42 + (row % 2) * 0.18,
            ],
            scale: [0.09, 0.18, 0.37],
            color: palette[(row * 6 + col + (dir > 0 ? 2 : 0)) % palette.length],
          });
        }
      }
    }
    return items;
  }, []);
  const abutmentMoss = useMemo<BoxTransform[]>(() => {
    const items: BoxTransform[] = [];
    for (const dir of [-1, 1]) {
      const bankY = getWhisperingBrookBridgeDeckY(
        dir * WHISPERING_BROOK_BRIDGE_HALF_LEN,
      );
      for (let col = 0; col < 5; col++) {
        items.push({
          position: [
            dir * (WHISPERING_BROOK_BRIDGE_HALF_LEN + 0.32) - dir * 0.44,
            bankY - 0.62,
            -0.9 + col * 0.45,
          ],
          scale: [0.1, 0.06, 0.34],
          color: col % 2 === 0 ? '#5d7d4a' : '#4c6b3e',
        });
      }
    }
    return items;
  }, []);

  const bridgePlanks = useMemo(() => {
    const count = 17;
    return Array.from({ length: count }, (_, idx) => {
      const t = idx / (count - 1);
      const lx = THREE.MathUtils.lerp(
        -WHISPERING_BROOK_BRIDGE_HALF_LEN + 0.16,
        WHISPERING_BROOK_BRIDGE_HALF_LEN - 0.16,
        t,
      );
      const archY = getWhisperingBrookBridgeDeckY(lx);
      const delta = 0.06;
      const yPrev = getWhisperingBrookBridgeDeckY(lx - delta);
      const yNext = getWhisperingBrookBridgeDeckY(lx + delta);
      const slopeRotZ = Math.atan2(yNext - yPrev, delta * 2);
      return { lx, archY, slopeRotZ };
    });
  }, []);

  // Paket B: Klippen-Bank aus 6+3 unterschiedlichen Schiefer-Modellen
  // (Archetypen/Bruchflächen/Schichtung) statt 2 Modellen × 15.
  const cliffBoulderGeos = useMemo(
    () =>
      [21, 27.4, 33.9, 40.2, 46.8, 53.1].map((seed, idx) =>
        createOrganicBoulderGeometry(seed, 1.55, lowTier ? 1 : 3, {
          kind: 'slate',
          archetype: (['shard', 'blocky', 'slab', 'tooth', 'dome', 'shard'] as const)[idx],
          wetBase: true,
        }),
      ),
    [lowTier],
  );
  const cliffBoulderGeosLarge = useMemo(
    () =>
      [14, 19.6, 25.3].map((seed, idx) =>
        createOrganicBoulderGeometry(seed, 2.35, lowTier ? 1 : 3, {
          kind: 'slate',
          archetype: (['blocky', 'shard', 'dome'] as const)[idx],
          wetBase: true,
        }),
      ),
    [lowTier],
  );
  const slateTex = useMemo(() => getProceduralTextureSet('slate', 1, 1), []);
  const brookPebbles = useMemo(
    () =>
      getBrookPebblePlacements().map((pebble, idx) => ({
        x: pebble.x,
        y: pebble.y,
        z: pebble.z,
        rotX: pebble.rotX,
        rotY: pebble.rotY,
        rotZ: pebble.rotZ,
        scaleX: pebble.scaleX,
        scaleY: pebble.scaleY,
        scaleZ: pebble.scaleX * 0.9,
        color: ['#a7b2a8', '#93a29a', '#b5b3a4', '#87988e'][idx % 4],
      })),
    [],
  );
  // Talbäume als Artenmix: innen Laubbaum/Weide am Wasser, außen
  // Nadelbäume als Rahmung – wie im Layout-Kommentar vorgesehen,
  // vorher aber alle generisch mit demselben Modell. Stammradius
  // aller Arten = 0,24, Collider bleiben exakt gültig. Blattspray-
  // Hülle je Art mit demselben Seed/Layout wie die Krone.
  const valleyTreeGeos = useMemo(() => {
    // Low-LOD (Perf-Pass 5): Talbäume hatten keine Tier-Stufe.
    const make = (species: TreeSpeciesKind, seed: number) => ({
      species,
      trunk: createSculptedTreeTrunkGeometry(seed, {
        species,
        detail: lowTier ? -1 : 2,
      }),
      crown: createSculptedTreeCrownGeometry(
        seed + 6.3,
        1.02,
        lowTier ? 0 : 2,
        {
          species,
          leafCount: lowTier
            ? 12
            : species === 'conifer'
              ? 48
              : 76,
          leafLength: species === 'willow' ? 0.15 : 0.18,
        },
      ),
      spray: createCrownLeafSprayShellGeometry(
        resolveCrownLobeLayout(seed + 6.3, species, 1.02),
        seed + 6.3,
        lowTier ? 16 : 48,
        0.62,
      ),
    });
    return {
      generic: make('generic', 31),
      genericB: make('oak', 43.7),
      willow: make('willow', 53.1),
      conifer: make('conifer', 61.9),
      coniferB: make('conifer', 71.4),
    };
  }, [lowTier]);


  const waterfallCurtainMat = useMemo(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: '#a8e6e6',
      emissive: '#4ea8a8',
      emissiveIntensity: 0.24,
      transparent: true,
      opacity: 0.88,
      roughness: 0.16,
      metalness: 0.08,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      ior: 1.333,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const uTime = { value: 0 };
    mat.userData.uTime = uTime;
    mat.customProgramCacheKey = () => 'wb-waterfall-curtain-v2';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
varying vec2 vWfUv;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
vWfUv = uv;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float vPos = uv.y;
float accelV = vPos * 0.62 + vPos * vPos * 0.78;
float shelfEnergy = exp(-pow((vPos - 0.52) / 0.14, 2.0));
float impactEnergy = smoothstep(0.68, 1.0, vPos);
float crestCalm = smoothstep(0.03, 0.24, vPos);
float wfWave = sin(accelV * 14.5 - uTime * 5.9 + uv.x * 9.2) * (0.012 + 0.015 * shelfEnergy)
             + cos(accelV * 23.0 - uTime * 9.43 - uv.x * 13.7) * (0.008 + 0.012 * impactEnergy)
             + sin(vPos * 9.0 + uv.x * 17.0 - uTime * 4.17) * 0.007;
transformed += objectNormal * (wfWave * crestCalm * (1.0 - smoothstep(0.92, 1.0, vPos) * 0.45));`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
varying vec2 vWfUv;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
float vNorm = vWfUv.y;
float acrossSigned = vWfUv.x * 2.0 - 1.0;
// Gravity acceleration downward + viscous drag near side cliff boulders
float accelV = vNorm * 0.62 + vNorm * vNorm * 0.78;
float rockDrag = 1.0 - 0.34 * pow(abs(acrossSigned), 2.1);
float flowV = accelV * rockDrag;

// Mid-cliff shelf deflection bends streamlines gently outward around rock bulge
float shelfZone = exp(-pow((vNorm - 0.52) / 0.13, 2.0));
float deflectedU = vWfUv.x + acrossSigned * shelfZone * 0.075;

// Incommensurable speeds & frequencies avoid rhythmic synchronization
float streamCore = 0.5 + 0.5 * sin(deflectedU * 24.0 + sin(flowV * 6.5 - uTime * 2.13) * 1.15 + flowV * 13.5 - uTime * 5.37);
float streamFine = 0.5 + 0.5 * cos(deflectedU * 41.0 - flowV * 19.2 + uTime * 8.11 + sin(deflectedU * 11.0) * 0.7);
float streamDrift = 0.5 + 0.5 * sin(deflectedU * 15.0 + flowV * 9.8 - uTime * 3.41 + 1.4);
float ribbon = smoothstep(0.24, 0.89, streamCore * 0.48 + streamFine * 0.31 + streamDrift * 0.21);

float edgeTurbulence = pow(abs(acrossSigned), 2.4) * (0.28 + 0.24 * streamFine);
float crestFoam = smoothstep(0.18, 0.0, vNorm) * (0.52 + 0.24 * streamDrift);
float shelfFoam = shelfZone * (0.44 + 0.44 * streamFine * streamCore);
float plungeFoam = smoothstep(0.73, 0.98, vNorm) * (0.52 + 0.42 * (0.5 + 0.5 * sin(deflectedU * 29.0 - uTime * 7.63)));
float foam = clamp(ribbon * 0.30 + crestFoam + shelfFoam + plungeFoam + edgeTurbulence, 0.0, 1.0);

vec3 deepAqua = vec3(0.28, 0.65, 0.69);
vec3 brightCyan = vec3(0.64, 0.90, 0.90);
vec3 foamWhite = vec3(0.94, 0.99, 0.99);
vec3 waterCol = mix(deepAqua, brightCyan, ribbon);
diffuseColor.rgb = mix(waterCol, foamWhite, foam * 0.80);

float edgeFeather = smoothstep(0.0, 0.16, vWfUv.x) * smoothstep(1.0, 0.84, vWfUv.x);
float crestFade = smoothstep(0.0, 0.08, vNorm);
float plungeFade = 1.0 - smoothstep(0.91, 1.0, vNorm) * 0.45;
diffuseColor.a *= clamp(edgeFeather * (0.70 + 0.30 * ribbon + foam * 0.25), 0.14, 0.96) * mix(0.35, 1.0, crestFade) * plungeFade;`,
        );
    };
    return mat;
  }, []);

  const waterfallVeilMat = useMemo(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: '#d8f8f7',
      emissive: '#7ad8d5',
      emissiveIntensity: 0.32,
      transparent: true,
      opacity: 0.72,
      roughness: 0.12,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
      ior: 1.333,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const uTime = { value: 0 };
    mat.userData.uTime = uTime;
    mat.customProgramCacheKey = () => 'wb-waterfall-veil-v2';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
varying vec2 vWfUv;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
vWfUv = uv;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float vPos = uv.y;
float accelV = vPos * 0.58 + vPos * vPos * 0.88;
float shelfEnergy = exp(-pow((vPos - 0.50) / 0.15, 2.0));
float veilWave = cos(accelV * 19.0 - uTime * 8.71 + uv.x * 11.4) * (0.013 + 0.014 * shelfEnergy)
               + sin(accelV * 28.0 - uTime * 11.83 - uv.x * 15.0) * 0.008;
float veilMask = smoothstep(0.02, 0.20, vPos) * smoothstep(1.0, 0.82, vPos);
transformed += objectNormal * (veilWave * veilMask);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
varying vec2 vWfUv;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
float vNorm = vWfUv.y;
float acrossSigned = vWfUv.x * 2.0 - 1.0;
float accelV = vNorm * 0.58 + vNorm * vNorm * 0.88;
float rockDrag = 1.0 - 0.26 * pow(abs(acrossSigned), 2.0);
float flowV = accelV * rockDrag;
float shelfZone = exp(-pow((vNorm - 0.50) / 0.14, 2.0));
float deflectedU = vWfUv.x + acrossSigned * shelfZone * 0.095;

float filamentA = 0.5 + 0.5 * sin(deflectedU * 33.0 + flowV * 17.5 - uTime * 7.89);
float filamentB = 0.5 + 0.5 * cos(deflectedU * 49.0 - flowV * 25.0 + uTime * 10.67 + sin(flowV * 5.0));
float filamentC = 0.5 + 0.5 * sin(deflectedU * 21.0 + flowV * 12.0 - uTime * 4.53 + 2.1);
float streak = smoothstep(0.40, 0.94, filamentA * 0.46 + filamentB * 0.34 + filamentC * 0.20);
float sprayBand = shelfZone * (0.48 + 0.34 * filamentB) + smoothstep(0.72, 0.98, vNorm) * (0.56 + 0.32 * filamentA);

vec3 mistCyan = vec3(0.72, 0.94, 0.94);
vec3 crestWhite = vec3(0.96, 1.0, 1.0);
diffuseColor.rgb = mix(mistCyan, crestWhite, clamp(streak * 0.64 + sprayBand * 0.48, 0.0, 1.0));

float sideFade = smoothstep(0.0, 0.22, vWfUv.x) * smoothstep(1.0, 0.78, vWfUv.x);
float verticalFade = smoothstep(0.0, 0.10, vNorm) * (1.0 - smoothstep(0.90, 1.0, vNorm) * 0.5);
diffuseColor.a *= sideFade * verticalFade * clamp(streak * 0.85 + sprayBand * 0.45, 0.08, 0.95);`,
        );
    };
    return mat;
  }, []);

  // Churning pool impact vortex & irregular foam surface shader
  const waterfallChurnGeo = useMemo(() => new THREE.CircleGeometry(2.1, 44), []);
  const waterfallChurnMat = useMemo(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: '#bfeff0',
      emissive: '#8fe3e0',
      emissiveIntensity: 0.36,
      transparent: true,
      opacity: 0.82,
      roughness: 0.16,
      clearcoat: 0.95,
      ior: 1.333,
      depthWrite: false,
    });
    const uTime = { value: 0 };
    mat.userData.uTime = uTime;
    mat.customProgramCacheKey = () => 'wb-waterfall-churn-v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
varying vec2 vChurnPos;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
vChurnPos = position.xy;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float r = length(position.xy);
float angle = atan(position.y, position.x);
float edgeFade = 1.0 - smoothstep(0.95, 2.05, r);
float churnRipple = sin(r * 10.5 - uTime * 5.2 + angle * 2.0) * 0.022
                  + cos(r * 16.0 - uTime * 7.7 - angle * 3.0) * 0.012;
transformed.z += churnRipple * edgeFade;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
varying vec2 vChurnPos;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
// Impact line is elongated laterally across the waterfall plunge width
vec2 localImpact = vChurnPos;
float r = length(localImpact);
float ang = atan(localImpact.y, localImpact.x);
float downstream = clamp(dot(normalize(localImpact + vec2(0.0001)), vec2(-0.7071, -0.7071)) * 0.5 + 0.5, 0.0, 1.0);

// Counter-rotating dual eddies on left and right of plunge zone
float swirlA = sin(r * 7.8 - uTime * 4.4 + ang * 3.0 + sin(r * 3.2 - uTime * 1.9) * 1.4);
float swirlB = cos(r * 12.2 - uTime * 6.3 - ang * 4.0 + cos(ang * 2.0 + uTime * 1.7));
float boil = smoothstep(-0.2, 0.85, swirlA * 0.55 + swirlB * 0.45);

float coreZone = exp(-pow(r / 0.72, 2.0));
float midRing = exp(-pow((r - 0.92 - 0.18 * downstream) / 0.45, 2.0)) * (0.45 + 0.55 * boil);
float radialMask = 1.0 - smoothstep(0.65, 2.02, r - downstream * 0.25);

float foamMix = clamp(coreZone * 0.85 + midRing * 0.75 + boil * 0.28 * radialMask, 0.0, 1.0);
vec3 poolCyan = vec3(0.45, 0.82, 0.83);
vec3 churnWhite = vec3(0.94, 0.99, 0.99);
diffuseColor.rgb = mix(poolCyan, churnWhite, foamMix);
diffuseColor.a *= clamp(radialMask * (0.28 + 0.68 * foamMix), 0.0, 0.92);`,
        );
    };
    return mat;
  }, []);

  const splashRingGeo = useMemo(() => new THREE.RingGeometry(0.42, 0.62, 32), []);
  const splashRingMatA = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#e8fbfb',
        transparent: true,
        opacity: 0.34,
        depthWrite: false,
      }),
    [],
  );
  const splashRingMatB = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#d9f6f6',
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
    [],
  );

  // Ballistic water droplet & rising spray mist particles
  const dropletGeo = useMemo(() => createTeardropGeometry(0.032, 0.078, 8), []);
  const dropletMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#defbfb',
        emissive: '#8ae3e2',
        emissiveIntensity: 0.42,
        roughness: 0.14,
        clearcoat: 1.0,
        transparent: true,
        opacity: 0.86,
      }),
    [],
  );

  const mistPuffGeo = useMemo(() => new THREE.DodecahedronGeometry(0.21, 1), []);
  const mistPuffMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#ecfcfc',
        transparent: true,
        opacity: 0.17,
        depthWrite: false,
      }),
    [],
  );

  const brookWaterMat = useMemo(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: '#3f7c7c',
      emissive: '#5ca8a4',
      emissiveIntensity: 0.22,
      normalMap: brookWaterTex.normalMap,
      normalScale: SHARED_WATER_N,
      roughness: 0.06,
      metalness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      ior: 1.333,
    });
    const uTime = { value: 0 };
    const initialBoatInv = new THREE.Matrix4();
    composeRowboatWorldMatrix(
      boatMatrixScratch.world,
      BROOK_ROWBOAT_CENTER.x,
      BROOK_ROWBOAT_CENTER.z,
      getCurrentWaterLevelOffset(),
      0,
      boatMatrixScratch.pos,
      boatMatrixScratch.quat,
      boatMatrixScratch.euler,
      boatMatrixScratch.scale,
      ROWBOAT_SEAT_YAW,
    );
    initialBoatInv.copy(boatMatrixScratch.world).invert();
    const uBoatInvMatrix = { value: initialBoatInv };
    mat.userData.uTime = uTime;
    mat.userData.uBoatInvMatrix = uBoatInvMatrix;
    mat.customProgramCacheKey = () => 'wb-brook-water-v2';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.uniforms.uBoatInvMatrix = uBoatInvMatrix;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
varying vec2 vBrookUv;
varying vec3 vBrookWorldPos;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
vBrookUv = uv;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
float bankCalm = sin(clamp(uv.y, 0.0, 1.0) * 3.14159265);
float outflowBoost = 1.0 + smoothstep(16.2, 20.6, uv.x) * 0.85;
float waveL = sin(uv.x * 8.5 + uTime * 2.35 + sin(uv.y * 5.0) * 0.6) * 0.0085
            + cos(uv.x * 14.5 + uTime * 3.45 - uv.y * 6.5) * 0.0055;
transformed.y += waveL * bankCalm * outflowBoost;`,
        )
        .replace(
          '#include <project_vertex>',
          `#include <project_vertex>
vBrookWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
uniform mat4 uBoatInvMatrix;
varying vec2 vBrookUv;
varying vec3 vBrookWorldPos;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
vec3 pBoat = (uBoatInvMatrix * vec4(vBrookWorldPos, 1.0)).xyz;
if (abs(pBoat.x) < 0.48 && abs(pBoat.z) < 1.035 && pBoat.y > -0.17 && pBoat.y < 0.28) {
  float boatT = pBoat.z / 2.05 + 0.5;
  if (boatT > 0.002 && boatT < 0.992) {
    float hb;
    if (boatT < 0.45) {
      hb = 0.34 + 0.12 * smoothstep(0.0, 0.45, boatT);
    } else {
      float bowT = clamp((boatT - 0.45) / 0.55, 0.0, 1.0);
      float innerTerm = max(1e-5, 1.0 - pow(max(bowT, 1e-5), 2.1));
      hb = 0.46 * pow(innerTerm, 0.62) + 0.012 * bowT * (1.0 - bowT);
    }
    float dSheer = (boatT - 0.42) / 0.58;
    float sheerY = 0.2 + 0.05 * (dSheer * dSheer) + max(0.0, boatT - 0.85) * 0.35;
    float dKeel = (boatT - 0.4) / 0.6;
    float keelY = -0.15 + 0.05 * (dKeel * dKeel) + smoothstep(0.78, 1.0, boatT) * 0.34 + (1.0 - smoothstep(0.0, 0.18, boatT)) * 0.05;
    float hHull = max(0.001, sheerY - keelY);
    if (pBoat.y > keelY - 0.002 && pBoat.y < sheerY) {
      float normY = clamp((pBoat.y - keelY) / hHull, 0.0, 1.0);
      float xHull = normY > 0.0001 ? hb * pow(normY, 0.4166667) : 0.0;
      if (abs(pBoat.x) < max(0.0, xHull - 0.0015)) {
        discard;
      }
    }
  }
}
float centerStream = sin(clamp(vBrookUv.y, 0.0, 1.0) * 3.14159265);
float threadA = 0.5 + 0.5 * sin(vBrookUv.x * 11.0 + uTime * 3.1 + sin(vBrookUv.y * 9.0 - uTime * 0.9) * 1.1);
float threadB = 0.5 + 0.5 * cos(vBrookUv.x * 18.0 + uTime * 4.4 - vBrookUv.y * 13.0);
float streamShimmer = smoothstep(0.58, 0.95, threadA * 0.55 + threadB * 0.45) * centerStream;
float outflowFoam = smoothstep(16.6, 20.6, vBrookUv.x) * (0.16 + 0.32 * streamShimmer);
vec3 glintCol = vec3(0.76, 0.95, 0.94);
diffuseColor.rgb = mix(diffuseColor.rgb, glintCol, clamp(streamShimmer * 0.14 + outflowFoam, 0.0, 0.48));`,
        );
    };
    return mat;
  }, [boatMatrixScratch, brookWaterTex]);

  const poolWaterMat = useMemo(() => {
    const mat = new THREE.MeshPhysicalMaterial({
      color: '#438b8c',
      emissive: '#6ac2be',
      emissiveIntensity: 0.26,
      normalMap: poolWaterTex.normalMap,
      normalScale: SHARED_WATER_N,
      roughness: 0.05,
      metalness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      ior: 1.333,
    });
    const uTime = { value: 0 };
    mat.userData.uTime = uTime;
    mat.customProgramCacheKey = () => 'wb-pool-water-v1';
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = uTime;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
varying vec2 vPoolLocal;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
vPoolLocal = position.xz;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vec2 impactCenter = vec2(0.68, -0.48);
float dImpact = length(position.xz - impactCenter);
float edgeDamp = 1.0 - smoothstep(1.9, 3.05, length(position.xz));
float rippleWave = sin(dImpact * 6.5 - uTime * 3.8) * 0.011
                 + cos(position.z * 4.2 - uTime * 2.5 + position.x * 2.8) * 0.006;
transformed.y += rippleWave * edgeDamp;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform float uTime;
varying vec2 vPoolLocal;`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
float southFlow = smoothstep(-0.2, 2.6, vPoolLocal.y) * (1.0 - smoothstep(0.6, 2.2, abs(vPoolLocal.x)));
float eddyStreak = 0.5 + 0.5 * sin(vPoolLocal.y * 5.5 - uTime * 2.9 + sin(vPoolLocal.x * 3.8) * 1.4);
float gentleWave = 0.5 + 0.5 * cos(length(vPoolLocal) * 4.8 - uTime * 2.4);
vec3 mistFoam = vec3(0.84, 0.98, 0.97);
diffuseColor.rgb = mix(diffuseColor.rgb, mistFoam, clamp(southFlow * eddyStreak * 0.24 + gentleWave * 0.06, 0.0, 0.34));`,
        );
    };
    return mat;
  }, [poolWaterTex]);

  const splashDroplets = useMemo(() => {
    const rand = seededRand(8419);
    const flowX = -Math.SQRT1_2;
    const flowZ = Math.SQRT1_2;
    const acrossX = Math.SQRT1_2;
    const acrossZ = Math.SQRT1_2;
    return Array.from({ length: 52 }, (_, idx) => {
      const fromShelf = idx >= 34;
      const across = fromShelf ? (rand() * 2 - 1) * 0.72 : (rand() * 2 - 1) * 0.98;
      const along = fromShelf ? 10.65 + (rand() - 0.5) * 0.18 : 11.42 + (rand() - 0.5) * 0.36;
      const originX = WHISPERING_BROOK_SPRING_HEAD.x + flowX * along + acrossX * across;
      const originZ = WHISPERING_BROOK_SPRING_HEAD.z + flowZ * along + acrossZ * across;
      const originY = fromShelf ? 1.72 + (rand() - 0.5) * 0.12 : -0.14;
      const outSpeed = fromShelf ? 0.65 + rand() * 0.75 : 0.75 + rand() * 1.15;
      const sideBias = across * (0.45 + rand() * 0.55) + (rand() - 0.5) * 0.4;
      return {
        originX,
        originY,
        originZ,
        vx: flowX * outSpeed + acrossX * sideBias,
        vy: fromShelf ? 0.55 + rand() * 0.85 : 1.35 + rand() * 1.45,
        vz: flowZ * outSpeed + acrossZ * sideBias,
        gravity: fromShelf ? 5.8 : 6.4,
        phase: rand() * 4.0,
        duration: fromShelf ? 0.55 + rand() * 0.32 : 0.48 + rand() * 0.38,
        baseScale: fromShelf ? 0.58 + rand() * 0.5 : 0.68 + rand() * 0.65,
      };
    });
  }, []);

  const mistPuffs = useMemo(() => {
    const rand = seededRand(9137);
    const flowX = -Math.SQRT1_2;
    const flowZ = Math.SQRT1_2;
    const acrossX = Math.SQRT1_2;
    const acrossZ = Math.SQRT1_2;
    return Array.from({ length: 18 }, (_, idx) => {
      const fromShelf = idx >= 12;
      const across = (rand() * 2 - 1) * (fromShelf ? 0.65 : 0.95);
      const along = fromShelf ? 10.68 : 11.48 + (rand() - 0.5) * 0.45;
      return {
        originX: WHISPERING_BROOK_SPRING_HEAD.x + flowX * along + acrossX * across,
        originY: fromShelf ? 1.65 : -0.07,
        originZ: WHISPERING_BROOK_SPRING_HEAD.z + flowZ * along + acrossZ * across,
        driftX: flowX * (0.35 + rand() * 0.4) + acrossX * (rand() - 0.5) * 0.35,
        driftY: 0.42 + rand() * 0.38,
        driftZ: flowZ * (0.35 + rand() * 0.4) + acrossZ * (rand() - 0.5) * 0.35,
        phase: rand() * 5.0,
        duration: 1.4 + rand() * 0.9,
        baseScale: 0.72 + rand() * 0.75,
        rotOffset: rand() * Math.PI * 2,
      };
    });
  }, []);

  useEffect(() => {
    return () => {
      brookWaterGeo.dispose();
      waterfallPoolGeo.dispose();
      brookWaterMat.dispose();
      poolWaterMat.dispose();
      upperSourceWaterGeo.dispose();
      waterfallCurtainGeo.dispose();
      waterfallVeilGeo.dispose();
      waterfallCurtainMat.dispose();
      waterfallVeilMat.dispose();
      waterfallChurnGeo.dispose();
      waterfallChurnMat.dispose();
      splashRingGeo.dispose();
      splashRingMatA.dispose();
      splashRingMatB.dispose();
      dropletGeo.dispose();
      dropletMat.dispose();
      mistPuffGeo.dispose();
      mistPuffMat.dispose();
      bridgeLanternMat.dispose();
      cliffBoulderGeos.forEach((geo) => geo.dispose());
      cliffBoulderGeosLarge.forEach((geo) => geo.dispose());
      Object.values(valleyTreeGeos).forEach(({ trunk, crown, spray }) => {
        trunk.dispose();
        crown.dispose();
        spray.dispose();
      });
      springRivuletGeos.main.dispose();
      springRivuletGeos.trickle.dispose();
      disposeProceduralTextureSet(brookWaterTex);
      disposeProceduralTextureSet(poolWaterTex);
      disposeProceduralTextureSet(springWaterTex);
    };
  }, [
    brookWaterGeo,
    waterfallPoolGeo,
    brookWaterMat,
    poolWaterMat,
    upperSourceWaterGeo,
    waterfallCurtainGeo,
    waterfallVeilGeo,
    waterfallCurtainMat,
    waterfallVeilMat,
    waterfallChurnGeo,
    waterfallChurnMat,
    splashRingGeo,
    splashRingMatA,
    splashRingMatB,
    dropletGeo,
    dropletMat,
    mistPuffGeo,
    mistPuffMat,
    bridgeLanternMat,
    cliffBoulderGeos,
    cliffBoulderGeosLarge,
    valleyTreeGeos,
    springRivuletGeos,
    brookWaterTex,
    poolWaterTex,
    springWaterTex,
  ]);

  useFrame(({ clock }, rawDelta) => {
    const elapsed = clock.getElapsedTime();
    const delta = Math.min(rawDelta, 0.08);

    // Dynamischer Pegel: Bach/Becken folgen voll, Quellkanal und
    // Wasserfall-Krone mit halber Amplitude; Durchfluss (Scroll- und
    // Shader-Tempo, Schaum) skaliert mit dem Pegel. Die akkumulierte
    // Flusszeit verhindert Phasensprünge bei Tempoänderungen.
    const levelOffset = getCurrentWaterLevelOffset();
    const springOffset = getScaledWaterLevelOffset(
      WATER_LEVEL_SPRING_SCALE,
      levelOffset,
    );
    const flowFactor = getWaterFlowFactor(levelOffset);
    waterFlowTimeRef.current += delta * flowFactor;
    const flowTime = waterFlowTimeRef.current;
    if (brookWaterMeshRef.current) {
      brookWaterMeshRef.current.position.y = levelOffset;
    }
    if (poolWaterMeshRef.current) {
      poolWaterMeshRef.current.position.y = levelOffset;
    }
    if (springWaterMeshRef.current) {
      springWaterMeshRef.current.position.y = springOffset;
    }
    if (springOutletRef.current) {
      springOutletRef.current.position.y = springOffset;
    }
    if (waterfallCurtainGroupRef.current) {
      waterfallCurtainGroupRef.current.position.y = springOffset;
    }
    if (waterfallChurnRef.current) {
      waterfallChurnRef.current.position.y = -0.148 + levelOffset;
    }
    waterfallCurtainMat.opacity = Math.min(0.96, 0.88 * flowFactor);
    waterfallVeilMat.opacity = Math.min(0.9, 0.72 * flowFactor);
    waterfallChurnMat.opacity = Math.min(0.95, 0.82 * flowFactor);
    dropletMat.opacity = Math.min(0.95, 0.86 * flowFactor);
    mistPuffMat.opacity = Math.min(0.24, 0.17 * flowFactor);

    // Independent clones, independent flow rates: brook fastest, pool calm,
    // spring feeder in between (its U runs against the flow, see geometry).
    brookWaterTex.normalMap.offset.x = (flowTime * 0.16) % 1;
    brookWaterTex.normalMap.offset.y = (flowTime * 0.03) % 1;
    poolWaterTex.normalMap.offset.x = (flowTime * 0.055) % 1;
    poolWaterTex.normalMap.offset.y = (flowTime * 0.012) % 1;
    springWaterTex.normalMap.offset.x = (flowTime * 0.11) % 1;
    springWaterTex.normalMap.offset.y = (flowTime * 0.02) % 1;
    if (springFoamRef.current && springFoamMatRef.current) {
      const pulse = (elapsed * 0.9) % 1;
      const foamScale = 0.75 + pulse * 0.85;
      springFoamRef.current.scale.set(foamScale, foamScale, 1);
      springFoamMatRef.current.opacity = (1 - pulse) * 0.5;
    }
    brookWaterMat.emissiveIntensity = 0.22 + Math.sin(elapsed * 1.9) * 0.05;
    poolWaterMat.emissiveIntensity = 0.25 + Math.cos(elapsed * 2.2) * 0.05;
    brookWaterMat.userData.uTime.value = flowTime;
    composeRowboatWorldMatrix(
      boatMatrixScratch.world,
      BROOK_ROWBOAT_CENTER.x,
      BROOK_ROWBOAT_CENTER.z,
      levelOffset,
      elapsed,
      boatMatrixScratch.pos,
      boatMatrixScratch.quat,
      boatMatrixScratch.euler,
      boatMatrixScratch.scale,
      ROWBOAT_SEAT_YAW,
    );
    brookWaterMat.userData.uBoatInvMatrix.value
      .copy(boatMatrixScratch.world)
      .invert();
    poolWaterMat.userData.uTime.value = flowTime;
    waterfallCurtainMat.userData.uTime.value = flowTime;
    waterfallVeilMat.userData.uTime.value = flowTime;
    waterfallChurnMat.userData.uTime.value = flowTime;

    // Expanding asymmetric foam wave rings at pool impact
    const ring0 = splashRingRefs.current[0];
    if (ring0) {
      const p0 = (elapsed * 0.58) % 1;
      const s0 = 0.72 + p0 * 1.65;
      ring0.scale.set(s0, s0 * (0.88 + 0.08 * Math.sin(elapsed * 1.7)), 1);
      ring0.rotation.z = elapsed * 0.25;
      ring0.position.y = -0.141 + levelOffset;
      splashRingMatA.opacity = (1 - p0) * (1 - p0) * 0.34 * flowFactor;
    }
    const ring1 = splashRingRefs.current[1];
    if (ring1) {
      const p1 = (elapsed * 0.43 + 0.52) % 1;
      const s1 = 0.75 + p1 * 1.85;
      ring1.scale.set(s1 * (0.94 + 0.06 * Math.cos(elapsed * 1.4)), s1, 1);
      ring1.rotation.z = -elapsed * 0.19;
      ring1.position.y = -0.139 + levelOffset;
      splashRingMatB.opacity = (1 - p1) * (1 - p1) * 0.28 * flowFactor;
    }

    // Ballistic water droplets at mid-cliff shelf & pool plunge
    const dropsMesh = splashDropsRef.current;
    if (dropsMesh) {
      for (let i = 0; i < splashDroplets.length; i++) {
        const d = splashDroplets[i];
        const age = ((elapsed + d.phase) % d.duration);
        const life = age / d.duration;
        const px = d.originX + d.vx * age;
        const py =
          d.originY +
          (d.originY < 0.5 ? levelOffset : 0) +
          d.vy * age -
          0.5 * d.gravity * age * age;
        const pz = d.originZ + d.vz * age;
        const fadeScale = Math.sin(life * Math.PI) * d.baseScale * flowFactor;
        splashDummy.position.set(px, py, pz);
        splashDummy.rotation.set(elapsed * 2.4 + i, i * 0.7, 0);
        splashDummy.scale.set(fadeScale, fadeScale * 1.35, fadeScale);
        splashDummy.updateMatrix();
        dropsMesh.setMatrixAt(i, splashDummy.matrix);
      }
      dropsMesh.instanceMatrix.needsUpdate = true;
      if (!splashBoundsReadyRef.current) {
        dropsMesh.computeBoundingSphere();
        splashBoundsReadyRef.current = true;
      }
    } else {
      splashBoundsReadyRef.current = false;
    }

    // Rising fine spray mist puffs around shelf & plunge zone
    const mistMesh = mistPuffsRef.current;
    if (mistMesh) {
      for (let i = 0; i < mistPuffs.length; i++) {
        const m = mistPuffs[i];
        const age = (elapsed + m.phase) % m.duration;
        const life = age / m.duration;
        const px = m.originX + m.driftX * age + Math.sin(elapsed * 1.4 + i) * 0.08;
        const py =
          m.originY + (m.originY < 0.5 ? levelOffset : 0) + m.driftY * age;
        const pz = m.originZ + m.driftZ * age + Math.cos(elapsed * 1.2 + i) * 0.08;
        const envelope = Math.sin(life * Math.PI);
        const s =
          m.baseScale *
          (0.45 + life * 0.95) *
          Math.max(0.01, envelope) *
          flowFactor;
        splashDummy.position.set(px, py, pz);
        splashDummy.rotation.set(0, m.rotOffset + elapsed * 0.45, 0);
        splashDummy.scale.set(s, s * 0.72, s);
        splashDummy.updateMatrix();
        mistMesh.setMatrixAt(i, splashDummy.matrix);
      }
      mistMesh.instanceMatrix.needsUpdate = true;
      if (!mistBoundsReadyRef.current) {
        mistMesh.computeBoundingSphere();
        mistBoundsReadyRef.current = true;
      }
    } else {
      mistBoundsReadyRef.current = false;
    }

    const atmosphereElapsed = getAtmosphereElapsedSec();
    const rawTimeOfDay = getRawTimeOfDayMode(useGameStore.getState());
    const glow = Math.max(0.3, getLanternGlowFactor(rawTimeOfDay, atmosphereElapsed));
    bridgeLanternMat.emissiveIntensity = scaledLanternEmissive(1.6, glow);
  });

  return (
    <group>
      {/* Flowing Woodland Stream Surface with Animated Surface Waves & Outflow Connection */}
      <mesh
        ref={brookWaterMeshRef} name={STATIC_BATCH_ROOT_NAME}
        geometry={brookWaterGeo}
        material={brookWaterMat}
        receiveShadow
        {...waterLaunchProps}
      />

      {/* Paket B: Flussgeröll-Varianten (nass, Moosrand) statt 1×52 */}
      <RockInstances
        placements={brookPebbles}
        kind="river"
        radius={0.19}
        seedBase={12}
        variantCount={lowTier ? 3 : 5}
        detail={lowTier ? 1 : 2}
        form="pebble"
        wet
      />

      {/* Arched Wooden Footbridge at Center Crossing */}
      <group
        position={[
          WHISPERING_BROOK_BRIDGE_CENTER.x,
          0,
          WHISPERING_BROOK_BRIDGE_CENTER.z,
        ]}
        rotation={[0, WHISPERING_BROOK_BRIDGE_ROT_Y, 0]}
      >
        {/* Stone Masonry Abutments on West and East Riverbanks */}
        {[-1, 1].map((dir) => {
          const abutmentX = dir * (WHISPERING_BROOK_BRIDGE_HALF_LEN + 0.32);
          const bankY = getWhisperingBrookBridgeDeckY(dir * WHISPERING_BROOK_BRIDGE_HALF_LEN);
          return (
            <group key={`bridge-abutment-${dir}`} position={[abutmentX, bankY - 0.32, 0]}>
              {/* Main Masonry Foundation Block */}
              <mesh position={[0, 0, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.78, 0.68, WHISPERING_BROOK_BRIDGE_HALF_W * 2 + 0.52]} />
                <BuildingMaterial surface="sandstone" color="#7a7872" size={[2.6, 0.68]} roughness={0.9} />
              </mesh>
              {/* Stone Approach Step */}
              <mesh position={[dir * 0.42, -0.12, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.42, 0.32, WHISPERING_BROOK_BRIDGE_HALF_W * 2 + 0.22]} />
                <BuildingMaterial surface="stone-flags" color="#84827c" size={[2.3, 0.42]} roughness={0.88} />
              </mesh>
              {/* Retaining Wingwalls */}
              {[-1, 1].map((side) => (
                <mesh
                  key={`wing-${side}`}
                  position={[dir * 0.18, 0.22, side * (WHISPERING_BROOK_BRIDGE_HALF_W + 0.22)]}
                  rotation={[0, dir * side * 0.35, 0]}
                  castShadow
                  receiveShadow
                >
                  <boxGeometry args={[0.54, 0.46, 0.28]} />
                  <BuildingMaterial surface="sandstone" color="#6f6d68" size={[0.54, 0.46]} roughness={0.9} />
                </mesh>
              ))}
            </group>
          );
        })}

        {/* Riverbed Timber Trestle Piers with Cross-caps and Diagonal Bracing */}
        {[-1.15, 1.15].map((tx) => {
          const pierTopY = getWhisperingBrookBridgeDeckY(tx) - 0.08;
          return (
            <group key={`trestle-${tx}`} position={[tx, 0, 0]}>
              {/* Heavy Vertical Pilings into Gravel Bed */}
              {[-WHISPERING_BROOK_BRIDGE_HALF_W + 0.16, WHISPERING_BROOK_BRIDGE_HALF_W - 0.16].map(
                (pz, pIdx) => (
                  <mesh
                    key={`piling-${pIdx}`}
                    position={[0, (pierTopY - 0.42) / 2, pz]}
                    castShadow
                  >
                    <cylinderGeometry args={[0.075, 0.085, pierTopY + 0.42, 8]} />
                    <BuildingMaterial surface="timber-vertical" color="#4e3825" size={[0.47, pierTopY + 0.42]} roughness={0.92} />
                  </mesh>
                ),
              )}
              {/* Horizontal Cross Cap Timber */}
              <mesh position={[0, pierTopY - 0.06, 0]} castShadow>
                <boxGeometry args={[0.16, 0.14, WHISPERING_BROOK_BRIDGE_HALF_W * 2]} />
                <BuildingMaterial surface="timber" color="#5a422d" size={[2.1, 0.14]} roughness={0.88} />
              </mesh>
              {/* Diagonal Knee-Braces */}
              {[-1, 1].map((side) => (
                <mesh
                  key={`brace-${side}`}
                  position={[0, pierTopY - 0.26, side * 0.48]}
                  rotation={[side * 0.48, 0, 0]}
                  castShadow
                >
                  <boxGeometry args={[0.08, 0.48, 0.08]} />
                  <BuildingMaterial surface="timber-vertical" color="#523c28" size={[0.08, 0.48]} roughness={0.9} />
                </mesh>
              ))}
            </group>
          );
        })}

        {/* Longitudinal Support Stringers running along the deck curve */}
        {[-WHISPERING_BROOK_BRIDGE_HALF_W + 0.14, WHISPERING_BROOK_BRIDGE_HALF_W - 0.14].map(
          (sz, sIdx) => (
            <group key={`stringer-${sIdx}`}>
              {Array.from({ length: 8 }, (_, idx) => {
                const t0 = idx / 8;
                const t1 = (idx + 1) / 8;
                const lx0 = THREE.MathUtils.lerp(
                  -WHISPERING_BROOK_BRIDGE_HALF_LEN,
                  WHISPERING_BROOK_BRIDGE_HALF_LEN,
                  t0,
                );
                const lx1 = THREE.MathUtils.lerp(
                  -WHISPERING_BROOK_BRIDGE_HALF_LEN,
                  WHISPERING_BROOK_BRIDGE_HALF_LEN,
                  t1,
                );
                const midLx = (lx0 + lx1) / 2;
                const midY = getWhisperingBrookBridgeDeckY(midLx) - 0.07;
                const y0 = getWhisperingBrookBridgeDeckY(lx0);
                const y1 = getWhisperingBrookBridgeDeckY(lx1);
                const segLen = Math.hypot(lx1 - lx0, y1 - y0);
                const segAngle = Math.atan2(y1 - y0, lx1 - lx0);
                return (
                  <mesh
                    key={`seg-${idx}`}
                    position={[midLx, midY, sz]}
                    rotation={[0, 0, segAngle]}
                    castShadow
                  >
                    <boxGeometry args={[segLen, 0.12, 0.12]} />
                    <BuildingMaterial surface="timber" color="#6e4d32" size={[segLen, 0.12]} roughness={0.88} />
                  </mesh>
                );
              })}
            </group>
          ),
        )}

        {/* Deck Planks */}
        {bridgePlanks.map((p, idx) => (
          <mesh
            key={`brook-plank-${idx}`}
            position={[p.lx, p.archY, 0]}
            rotation={[0, 0, p.slopeRotZ]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[0.34, 0.075, WHISPERING_BROOK_BRIDGE_HALF_W * 2]} />
            <BuildingMaterial surface="timber-vertical" color={idx % 2 === 0 ? '#9b7049' : '#8c623d'} size={[0.34, WHISPERING_BROOK_BRIDGE_HALF_W * 2]} roughness={0.84} />
          </mesh>
        ))}

        <InstancedBoxes items={bridgeBalusters} surface="timber-vertical" repeat={[0.125, 0.75]} tint="#6a462b" roughness={0.86} />
        <InstancedBoxes items={abutmentFacing} surface="sandstone" repeat={[0.5, 0.25]} tint="#8a877e" roughness={0.92} />
        <InstancedBoxes items={abutmentMoss} surface="moss" repeat={[0.5, 0.5]} tint="#7d9a66" roughness={0.96} castShadow={false} />

        {/* Balustrade Posts along Bridge Flanks */}
        {[-2.85, -1.75, -0.6, 0.6, 1.75, 2.85].map((px, pIdx) => {
          const isCorner = pIdx === 0 || pIdx === 5;
          const postY = getWhisperingBrookBridgeDeckY(px);
          const postH = isCorner ? 1.35 : 0.88;
          return (
            <group key={`balustrade-col-${pIdx}`}>
              {[-WHISPERING_BROOK_BRIDGE_HALF_W, WHISPERING_BROOK_BRIDGE_HALF_W].map(
                (pz, sideIdx) => (
                  <group
                    key={`post-${sideIdx}`}
                    position={[px, postY + postH / 2, pz]}
                  >
                    {/* Timber Post */}
                    <mesh castShadow>
                      <boxGeometry args={[isCorner ? 0.15 : 0.11, postH, isCorner ? 0.15 : 0.11]} />
                      <BuildingMaterial surface="timber-vertical" color={isCorner ? '#5a3d27' : '#734e32'} size={[0.15, postH]} roughness={0.86} />
                    </mesh>
                    {/* Pyramid Cap */}
                    <mesh position={[0, postH / 2 + 0.045, 0]}>
                      <coneGeometry args={[isCorner ? 0.11 : 0.08, 0.09, 4]} />
                      <BuildingMaterial surface="shingle-wood" color="#5a4230" size={[0.5, 0.09]} roughness={0.86} />
                    </mesh>
                    {/* Iron Collar Band at Deck Level */}
                    <mesh position={[0, -postH / 2 + 0.05, 0]}>
                      <boxGeometry args={[isCorner ? 0.17 : 0.13, 0.04, isCorner ? 0.17 : 0.13]} />
                      <BuildingMaterial surface="metal" color="#323438" size={[0.17, 0.04]} roughness={0.42} metalness={0.8} />
                    </mesh>
                    {/* Forged Lantern Mount on 4 Corner Posts */}
                    {isCorner && (
                      <group position={[0, postH / 2 - 0.12, (sideIdx === 0 ? -1 : 1) * 0.16]}>
                        <mesh rotation={[0, 0, Math.PI / 2]}>
                          <cylinderGeometry args={[0.015, 0.015, 0.22, 8]} />
                          <BuildingMaterial surface="metal" color="#2c2e32" size={[0.0942, 0.22]} roughness={0.4} metalness={0.85} />
                        </mesh>
                        <group position={[0, -0.15, 0]}>
                          <mesh position={[0, 0.092, 0]}>
                            <coneGeometry args={[0.085, 0.055, 6]} />
                            <BuildingMaterial surface="metal" color="#2c2e32" size={[0.2, 0.06]} roughness={0.4} metalness={0.85} />
                          </mesh>
                          <mesh position={[0, -0.082, 0]}>
                            <cylinderGeometry args={[0.056, 0.036, 0.022, 6]} />
                            <BuildingMaterial surface="metal" color="#2c2e32" size={[0.16, 0.025]} roughness={0.4} metalness={0.85} />
                          </mesh>
                          {[0, 1, 2, 3].map((bi) => {
                            const ba = (bi / 4) * Math.PI * 2 + Math.PI / 4;
                            return (
                              <mesh
                                key={`bridge-lbar-${bi}`}
                                position={[Math.cos(ba) * 0.058, 0, Math.sin(ba) * 0.058]}
                              >
                                <boxGeometry args={[0.01, 0.15, 0.01]} />
                                <BuildingMaterial surface="metal" color="#2c2e32" size={[0.02, 0.15]} roughness={0.4} metalness={0.85} />
                              </mesh>
                            );
                          })}
                          <mesh material={bridgeLanternMat}>
                            <cylinderGeometry args={[0.056, 0.04, 0.145, 6]} />
                          </mesh>
                        </group>
                      </group>
                    )}
                  </group>
                ),
              )}
            </group>
          );
        })}

        {/* Segmented Curved Top Handrails and Mid Guardrails */}
        {[-WHISPERING_BROOK_BRIDGE_HALF_W, WHISPERING_BROOK_BRIDGE_HALF_W].map(
          (rz, rIdx) => (
            <group key={`handrail-side-${rIdx}`}>
              {Array.from({ length: 6 }, (_, idx) => {
                const t0 = idx / 6;
                const t1 = (idx + 1) / 6;
                const lx0 = THREE.MathUtils.lerp(
                  -WHISPERING_BROOK_BRIDGE_HALF_LEN + 0.15,
                  WHISPERING_BROOK_BRIDGE_HALF_LEN - 0.15,
                  t0,
                );
                const lx1 = THREE.MathUtils.lerp(
                  -WHISPERING_BROOK_BRIDGE_HALF_LEN + 0.15,
                  WHISPERING_BROOK_BRIDGE_HALF_LEN - 0.15,
                  t1,
                );
                const midLx = (lx0 + lx1) / 2;
                const midDeckY = getWhisperingBrookBridgeDeckY(midLx);
                const y0 = getWhisperingBrookBridgeDeckY(lx0);
                const y1 = getWhisperingBrookBridgeDeckY(lx1);
                const segLen = Math.hypot(lx1 - lx0, y1 - y0);
                const segAngle = Math.atan2(y1 - y0, lx1 - lx0);
                return (
                  <group key={`rail-seg-${idx}`}>
                    {/* Top Handrail */}
                    <mesh
                      position={[midLx, midDeckY + 0.88, rz]}
                      rotation={[0, 0, segAngle]}
                      castShadow
                    >
                      <boxGeometry args={[segLen, 0.065, 0.095]} />
                      <BuildingMaterial surface="timber" color="#7d5334" size={[segLen, 0.065]} roughness={0.78} />
                    </mesh>
                    {/* Knee Guardrail */}
                    <mesh
                      position={[midLx, midDeckY + 0.44, rz]}
                      rotation={[0, 0, segAngle]}
                      castShadow
                    >
                      <boxGeometry args={[segLen, 0.045, 0.065]} />
                      <BuildingMaterial surface="timber" color="#6a462b" size={[segLen, 0.045]} roughness={0.84} />
                    </mesh>
                  </group>
                );
              })}
            </group>
          ),
        )}
      </group>

      {/* Waterfall Grotto & Pool (Northeast Valley Corner) */}
      <ZoneStreamingSection
        centerX={WHISPERING_BROOK_WATERFALL_POOL.x}
        centerZ={WHISPERING_BROOK_WATERFALL_POOL.z}
        loadRadius={30}
      >
        <group>
          {/* Organically Contoured Waterfall Pool Surface flowing seamlessly southward into the Brook */}
          <mesh
            ref={poolWaterMeshRef} name={STATIC_BATCH_ROOT_NAME}
            position={[
              WHISPERING_BROOK_WATERFALL_POOL.x,
              0,
              WHISPERING_BROOK_WATERFALL_POOL.z,
            ]}
            geometry={waterfallPoolGeo}
            material={poolWaterMat}
            receiveShadow
            {...waterLaunchProps}
          />

          {/* Outflow Sill & Bank Framing Stones guiding Pool Water into the Stream Bend */}
          {[
            { x: 11.75, z: -10.55, rot: 0.55, scale: [0.55, 0.34, 0.62] as [number, number, number] },
            { x: 15.35, z: -10.65, rot: 1.85, scale: [0.62, 0.38, 0.65] as [number, number, number] },
            { x: 14.35, z: -7.2, rot: 2.6, scale: [0.52, 0.3, 0.56] as [number, number, number] },
          ].map((b, idx) => (
            <mesh
              key={`outflow-bank-stone-${idx}`}
              position={[b.x, getAreaHeight('whispering-brook', b.x, b.z) - 0.14, b.z]}
              geometry={cliffBoulderGeos[0]}
              rotation={[0, b.rot, 0]}
              scale={b.scale}
              castShadow
              receiveShadow
            >
              <meshStandardMaterial
                vertexColors
                color={idx % 2 === 0 ? '#77847a' : '#6c7a71'}
                map={slateTex.map}
                normalMap={slateTex.normalMap}
                normalScale={SHARED_STONE_N}
                roughnessMap={slateTex.roughnessMap}
                aoMap={slateTex.aoMap}
                aoMapIntensity={0.45}
                roughness={1.08}
              />
            </mesh>
          ))}
          {/* Upper Spring Basin & Feeder Stream Surface inside Carved Rock Channel */}
          <mesh ref={springWaterMeshRef} name={STATIC_BATCH_ROOT_NAME} geometry={upperSourceWaterGeo} receiveShadow {...waterLaunchProps}>
            <meshPhysicalMaterial
              color="#479393"
              emissive="#64b8b4"
              emissiveIntensity={0.24}
              normalMap={springWaterTex.normalMap}
              normalScale={SHARED_WATER_N}
              roughness={0.05}
              metalness={0}
              clearcoat={1.0}
              clearcoatRoughness={0.05}
              ior={1.333}
            />
          </mesh>

          {/* Visible Spring Outlet: dark cleft mouth under the arch, wet rock
              streak, rivulet + side trickle falling into the basin, foam ring */}
          <mesh
            position={[23.11, 3.66, -22.71]}
            rotation={[0, -Math.PI / 4, 0]}
            scale={[1, 1.35, 1]}
            raycast={NO_RAYCAST}
          >
            <circleGeometry args={[0.21, 20]} />
            <meshStandardMaterial color="#22302c" roughness={0.65} />
          </mesh>
          <mesh
            position={[23.04, 3.4, -22.64]}
            rotation={[0, -Math.PI / 4, 0]}
            raycast={NO_RAYCAST}
          >
            <planeGeometry args={[0.52, 0.58]} />
            <meshStandardMaterial
              color="#33463e"
              roughness={0.35}
              transparent
              opacity={0.42}
              depthWrite={false}
              side={THREE.DoubleSide}
            />
          </mesh>
          <group ref={springOutletRef} name={STATIC_BATCH_ROOT_NAME}>
          <mesh geometry={springRivuletGeos.main} raycast={NO_RAYCAST}>
            <meshPhysicalMaterial
              color="#c2eff4"
              emissive="#8ae0e8"
              emissiveIntensity={0.5}
              normalMap={springWaterTex.normalMap}
              roughness={0.06}
              clearcoat={1.0}
              transparent
              opacity={0.85}
            />
          </mesh>
          <mesh geometry={springRivuletGeos.trickle} raycast={NO_RAYCAST}>
            <meshPhysicalMaterial
              color="#d8f5f9"
              emissive="#98e6ee"
              emissiveIntensity={0.42}
              normalMap={springWaterTex.normalMap}
              roughness={0.08}
              clearcoat={0.95}
              transparent
              opacity={0.72}
            />
          </mesh>
          {/* Foam where the rivulet lands in the spring basin */}
          <mesh
            position={[22.83, 3.192, -22.4]}
            rotation={[-Math.PI / 2, 0, 0]}
            raycast={NO_RAYCAST}
          >
            <circleGeometry args={[0.3, 24]} />
            <meshBasicMaterial
              color="#eafcfc"
              transparent
              opacity={0.4}
              depthWrite={false}
            />
          </mesh>
          <mesh
            ref={springFoamRef} name={STATIC_BATCH_ROOT_NAME}
            position={[22.83, 3.198, -22.4]}
            rotation={[-Math.PI / 2, 0, 0]}
            raycast={NO_RAYCAST}
          >
            <ringGeometry args={[0.2, 0.3, 28]} />
            <meshBasicMaterial
              ref={springFoamMatRef}
              color="#f2ffff"
              transparent
              opacity={0.5}
              depthWrite={false}
            />
          </mesh>
          </group>

          {/* Spring Grotto Backdrop Cleft & Mossy Rock Arch (Seals Water Source Origin) */}
          <mesh
            position={[23.8, getAreaHeight('whispering-brook', 23.8, -23.4) - 0.15, -23.4]}
            geometry={cliffBoulderGeosLarge[0]}
            rotation={[0.08, 0.85, 0]}
            scale={[1.32, 1.12, 1.24]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              vertexColors
              color="#717c75"
              map={slateTex.map}
              normalMap={slateTex.normalMap}
              normalScale={SHARED_STONE_N}
              roughnessMap={slateTex.roughnessMap}
              aoMap={slateTex.aoMap}
              aoMapIntensity={0.45}
              roughness={1.11}
            />
          </mesh>
          <mesh
            position={[21.4, getAreaHeight('whispering-brook', 21.4, -23.1) - 0.18, -23.1]}
            geometry={cliffBoulderGeos[1]}
            rotation={[0, 1.35, 0]}
            scale={[1.18, 1.05, 1.15]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              vertexColors
              color="#77847a"
              map={slateTex.map}
              normalMap={slateTex.normalMap}
              normalScale={SHARED_STONE_N}
              roughnessMap={slateTex.roughnessMap}
              aoMap={slateTex.aoMap}
              aoMapIntensity={0.45}
              roughness={1.11}
            />
          </mesh>
          <mesh
            position={[23.4, getAreaHeight('whispering-brook', 23.4, -21.0) - 0.18, -21.0]}
            geometry={cliffBoulderGeos[2]}
            rotation={[0, 2.45, 0]}
            scale={[1.15, 1.02, 1.18]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              vertexColors
              color="#79877d"
              map={slateTex.map}
              normalMap={slateTex.normalMap}
              normalScale={SHARED_STONE_N}
              roughnessMap={slateTex.roughnessMap}
              aoMap={slateTex.aoMap}
              aoMapIntensity={0.45}
              roughness={1.11}
            />
          </mesh>
          <mesh
            position={[22.9, 4.18, -22.5]}
            geometry={cliffBoulderGeos[3]}
            rotation={[0.05, 0.72, -0.06]}
            scale={[1.22, 0.46, 1.1]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              vertexColors
              color="#58824b"
              map={mossTex.map}
              normalMap={mossTex.normalMap}
              normalScale={SHARED_MOSS_N}
              roughness={0.94}
            />
          </mesh>

          {/* Upper Feeder Channel Bank Boulders Interlocking Water & Ridge Terrain */}
          {[
            { x: 19.28, z: -21.63, rot: 0.4, scale: [0.82, 0.62, 0.78] as [number, number, number] },
            { x: 22.0, z: -18.84, rot: 1.7, scale: [0.8, 0.6, 0.78] as [number, number, number] },
            { x: 17.05, z: -19.55, rot: 2.3, scale: [0.82, 0.65, 0.78] as [number, number, number] },
            { x: 19.88, z: -16.72, rot: 0.95, scale: [0.82, 0.64, 0.8] as [number, number, number] },
          ].map((b, idx) => (
            <mesh
              key={`spring-bank-boulder-${idx}`}
              position={[b.x, getAreaHeight('whispering-brook', b.x, b.z) - 0.16, b.z]}
              geometry={cliffBoulderGeos[4]}
              rotation={[0, b.rot, 0]}
              scale={b.scale}
              castShadow
              receiveShadow
            >
              <meshStandardMaterial
                vertexColors
                color={idx % 2 === 0 ? '#79857b' : '#6f7c73'}
                map={slateTex.map}
                normalMap={slateTex.normalMap}
                normalScale={SHARED_STONE_N}
                roughnessMap={slateTex.roughnessMap}
                aoMap={slateTex.aoMap}
                aoMapIntensity={0.45}
                roughness={1.1}
              />
            </mesh>
          ))}

          {/* Weathered Cliff Spillway Sill Stone directly beneath Waterfall Crest */}
          <mesh
            position={[16.1, 1.88, -15.7]}
            geometry={cliffBoulderGeos[5]}
            rotation={[0.08, 0.78, 0]}
            scale={[0.92, 0.44, 0.96]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              vertexColors
              color="#68776e"
              map={slateTex.map}
              normalMap={slateTex.normalMap}
              normalScale={SHARED_STONE_N}
              roughnessMap={slateTex.roughnessMap}
              aoMap={slateTex.aoMap}
              aoMapIntensity={0.45}
              roughness={1.04}
            />
          </mesh>

          {/* Wet Cliff Backing Wall directly behind the Waterfall Curtain */}
          <mesh
            position={[16.35, 0.35, -15.95]}
            geometry={cliffBoulderGeosLarge[1]}
            rotation={[0, 0.78, 0]}
            scale={[0.95, 0.85, 0.95]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              vertexColors
              color="#69756d"
              map={slateTex.map}
              normalMap={slateTex.normalMap}
              normalScale={SHARED_STONE_N}
              roughnessMap={slateTex.roughnessMap}
              aoMap={slateTex.aoMap}
              aoMapIntensity={0.45}
              roughness={1.04}
            />
          </mesh>

          {/* Mid-Cliff Rock Shelf cradling the Cascade Deflection */}
          <mesh
            position={[15.71, 1.12, -15.31]}
            geometry={cliffBoulderGeos[0]}
            rotation={[0.12, 0.78, 0]}
            scale={[0.76, 0.36, 0.8]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              vertexColors
              color="#637269"
              map={slateTex.map}
              normalMap={slateTex.normalMap}
              normalScale={SHARED_STONE_N}
              roughnessMap={slateTex.roughnessMap}
              aoMap={slateTex.aoMap}
              aoMapIntensity={0.45}
              roughness={1.01}
            />
          </mesh>

          {/* Left & Right Mossy Chute Flank Boulders hugging Waterfall Side Edges */}
          <mesh
            position={[14.36, 0.82, -16.3]}
            geometry={cliffBoulderGeos[1]}
            rotation={[0, 1.25, 0]}
            scale={[0.92, 1.15, 0.95]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              vertexColors
              color="#748479"
              map={slateTex.map}
              normalMap={slateTex.normalMap}
              normalScale={SHARED_STONE_N}
              roughnessMap={slateTex.roughnessMap}
              aoMap={slateTex.aoMap}
              aoMapIntensity={0.45}
              roughness={1.11}
            />
          </mesh>
          <mesh
            position={[16.7, 0.82, -13.96]}
            geometry={cliffBoulderGeos[2]}
            rotation={[0, 2.05, 0]}
            scale={[0.95, 1.18, 0.92]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              vertexColors
              color="#7a887d"
              map={slateTex.map}
              normalMap={slateTex.normalMap}
              normalScale={SHARED_STONE_N}
              roughnessMap={slateTex.roughnessMap}
              aoMap={slateTex.aoMap}
              aoMapIntensity={0.45}
              roughness={1.11}
            />
          </mesh>
          <mesh
            position={[14.36, 2.38, -16.3]}
            geometry={cliffBoulderGeos[3]}
            scale={[0.72, 0.24, 0.72]}
            receiveShadow
          >
            <meshStandardMaterial
              vertexColors
              color="#5f8a4f"
              map={mossTex.map}
              normalMap={mossTex.normalMap}
              normalScale={SHARED_MOSS_N}
              roughness={0.94}
            />
          </mesh>
          <mesh
            position={[16.7, 2.42, -13.96]}
            geometry={cliffBoulderGeos[4]}
            scale={[0.72, 0.24, 0.72]}
            receiveShadow
          >
            <meshStandardMaterial
              vertexColors
              color="#5f8a4f"
              map={mossTex.map}
              normalMap={mossTex.normalMap}
              normalScale={SHARED_MOSS_N}
              roughness={0.94}
            />
          </mesh>

          {/* Outer Framing Cliff Boulders */}
          <mesh
            position={[14.8, 1.15, -17.2]}
            geometry={cliffBoulderGeos[5]}
            rotation={[0, 1.4, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              vertexColors
              color="#748479"
              map={slateTex.map}
              normalMap={slateTex.normalMap}
              normalScale={SHARED_STONE_N}
              roughnessMap={slateTex.roughnessMap}
              aoMap={slateTex.aoMap}
              aoMapIntensity={0.45}
              roughness={1.11}
            />
          </mesh>
          <mesh
            position={[18.1, 1.05, -13.9]}
            geometry={cliffBoulderGeos[0]}
            rotation={[0, 2.2, 0]}
            castShadow
            receiveShadow
          >
            <meshStandardMaterial
              vertexColors
              color="#7a887d"
              map={slateTex.map}
              normalMap={slateTex.normalMap}
              normalScale={SHARED_STONE_N}
              roughnessMap={slateTex.roughnessMap}
              aoMap={slateTex.aoMap}
              aoMapIntensity={0.45}
              roughness={1.11}
            />
          </mesh>

          {/* Sculpted Dual-Layer 3D Waterfall Curtain & Sunlit Veil;
              die Gruppe folgt dem (skalierten) Quellpegel an der Krone,
              das untere Ende bleibt bei jedem Pegel im Becken getaucht */}
          <group ref={waterfallCurtainGroupRef} name={STATIC_BATCH_ROOT_NAME}>
            <mesh
              geometry={waterfallCurtainGeo}
              material={waterfallCurtainMat}
              raycast={NO_RAYCAST}
            />
            <mesh
              geometry={waterfallVeilGeo}
              material={waterfallVeilMat}
              raycast={NO_RAYCAST}
            />
          </group>

          {/* Churning Plunge Impact Vortex & Foam Surface */}
          <mesh
            ref={waterfallChurnRef} name={STATIC_BATCH_ROOT_NAME}
            position={[14.48, -0.148, -14.08]}
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={waterfallChurnGeo}
            material={waterfallChurnMat}
            raycast={NO_RAYCAST}
          />

          {/* Asynchronous Expanding Splash Foam Wave Rings */}
          <mesh
            name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
              splashRingRefs.current[0] = el;
            }}
            position={[14.42, -0.141, -14.02]}
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={splashRingGeo}
            material={splashRingMatA}
            raycast={NO_RAYCAST}
          />
          <mesh
            name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
              splashRingRefs.current[1] = el;
            }}
            position={[14.36, -0.139, -13.96]}
            rotation={[-Math.PI / 2, 0, 0.9]}
            geometry={splashRingGeo}
            material={splashRingMatB}
            raycast={NO_RAYCAST}
          />

          {/* Ballistic Water Droplets & Rising Mist Spray */}
          <instancedMesh
            ref={splashDropsRef} name={STATIC_BATCH_ROOT_NAME}
            args={[dropletGeo, dropletMat, splashDroplets.length]}
            raycast={NO_RAYCAST}
          />
          <instancedMesh
            ref={mistPuffsRef} name={STATIC_BATCH_ROOT_NAME}
            args={[mistPuffGeo, mistPuffMat, mistPuffs.length]}
            raycast={NO_RAYCAST}
          />
        </group>
      </ZoneStreamingSection>

      {/* Sculpted Valley Trees */}
      {valleyTrees.map((tree, idx) => {
        // Innen (0-5): Weide/Laubbaum im Wechsel, außen (6-10):
        // Nadelbäume als Talrahmung.
        const speciesKey =
          idx >= 6
            ? idx % 2 === 0
              ? 'conifer'
              : 'coniferB'
            : idx % 3 === 1
              ? 'willow'
              : idx % 3 === 2
                ? 'genericB'
                : 'generic';
        const geos = valleyTreeGeos[speciesKey];
        const barkSpecies =
          speciesKey === 'willow'
            ? 'willow'
            : speciesKey.startsWith('conifer')
              ? 'conifer'
              : 'generic';
        const variation = vegetationPlacementVariation(idx * 6.7 + 19, 2);
        const treeGroup = (
          <group
            key={`brook-tree-${idx}`}
            position={[tree.x, tree.y, tree.z]}
            rotation={[variation.tiltX, tree.rotY, variation.tiltZ]}
            scale={[
              tree.scale * variation.scaleX,
              tree.scale * variation.scaleY,
              tree.scale * variation.scaleZ,
            ]}
          >
            <mesh geometry={geos.trunk} material={sharedBarkMaterial('whispering-brook', barkSpecies, '#765a45')} castShadow receiveShadow />
            <mesh geometry={geos.crown} material={sharedCanopyMaterial('whispering-brook', tree.canopy)} castShadow receiveShadow />
            <mesh
              geometry={geos.spray}
              material={sharedLeafSprayMaterial('whispering-brook', geos.species, tree.canopy)}
              customDepthMaterial={sharedLeafSprayDepthMaterial(geos.species, 1.6, 4.6)}
              castShadow
              receiveShadow
            />
          </group>
        );
        if (Math.hypot(tree.x, tree.z) > 21) {
          return (
            <ZoneStreamingSection
              key={`brook-stream-tree-${idx}`}
              centerX={tree.x}
              centerZ={tree.z}
              loadRadius={30}
            >
              {treeGroup}
            </ZoneStreamingSection>
          );
        }
        return treeGroup;
      })}
    </group>
  );
}
