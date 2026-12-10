import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { AreaId } from '../../storage/saveSchema';
import {
  createBrilliantCrystalGeometry,
  createOrganicBoulderGeometry,
  createOrganicShrubGeometry,
} from '../organicGeometries';
import { getProceduralTextureSet } from '../proceduralTextures';
import {
  getAreaHeight,
  getWhisperingBrookChannelMetrics,
  getWhisperingBrookStreamCenterZ,
  TREEHOUSE_DECK_HEIGHT,
  TREEHOUSE_OAK_POS,
  WHISPERING_BROOK_WATERFALL_POOL,
} from '../terrainMath';
import { FIRST_MEADOW_EAST_WHEELBARROW } from './firstMeadowPropLayout';
import { GARDEN_HOUSE_CENTER } from '../gardenHouseLayout';
import {
  ColumnFluting,
  currentArchitectureDetailTier,
  detailHash01,
  InstancedBoxes,
  type BoxTransform,
} from '../architectureDetail';
import {
  MEMORY_FOREST_RUIN,
  SECRET_GROVE_RUINS,
  SUNLIT_GLADE_WALLS,
} from '../monumentRuins';

const STONE_N = new THREE.Vector2(0.7, 0.7);
const FOLIAGE_N = new THREE.Vector2(0.45, 0.45);

interface ScatterSeed {
  x: number;
  z: number;
  scale: number;
  rotY: number;
  tint: string;
}

function buildAreaFoliageScatter(areaId: AreaId): ScatterSeed[] {
  const list: ScatterSeed[] = [];
  let s = areaId.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 193) % 2147483647;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };

  const count = areaId === 'greenhouse' ? 18 : 34;
  const palette =
    areaId === 'star-garden'
      ? ['#4f787d', '#63949c', '#74a8b0']
      : areaId === 'evening-field'
        ? ['#7d9e58', '#987ec2', '#b59d5e']
        : areaId === 'secret-grove'
          ? ['#4e8f6d', '#69ad88', '#7ac7b4']
          : areaId === 'sunlit-glade'
            ? ['#89b35d', '#b8c462', '#ffd466']
            : areaId === 'whispering-brook'
              ? ['#4d8558', '#689c6b', '#56806c']
              : ['#5f8c51', '#78a863', '#8fb872'];

  for (let i = 0; i < count; i++) {
    const ang = rand() * Math.PI * 2;
    const minR = areaId === 'greenhouse' ? 3.2 : 5.4;
    const maxR = areaId === 'greenhouse' ? 7.2 : 16.5;
    const r = minR + rand() * (maxR - minR);
    const x = Math.cos(ang) * r;
    const z = Math.sin(ang) * r;

    // Keep clear of the Whispering Brook channel (incl. the eastern
    // outflow curve and waterfall pool, which the old |z - streamZ(x)|
    // check missed: two tufts sat in the carved channel) and of the
    // First Meadow cottage/pond.
    if (areaId === 'whispering-brook') {
      if (getWhisperingBrookChannelMetrics(x, z).distFromCenter < 1.9) continue;
      if (
        Math.hypot(
          x - WHISPERING_BROOK_WATERFALL_POOL.x,
          z - WHISPERING_BROOK_WATERFALL_POOL.z,
        ) < 3.3
      ) {
        continue;
      }
    }
    if (areaId === 'first-meadow') {
      if (Math.hypot(x - GARDEN_HOUSE_CENTER.x, z - GARDEN_HOUSE_CENTER.z) < 4.1) continue;
      if (Math.hypot(x - 5.4, z + 2.6) < 4.2) continue;
    }

    list.push({
      x,
      z,
      scale: 0.42 + rand() * 0.45,
      rotY: rand() * Math.PI * 2,
      tint: palette[i % palette.length],
    });
  }
  return list;
}

function InstancedAreaTufts({ areaId }: { areaId: AreaId }) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const foliageTex = useMemo(() => getProceduralTextureSet('foliage', 1, 1), []);
  const seeds = useMemo(() => buildAreaFoliageScatter(areaId), [areaId]);
  const tuftGeo = useMemo(() => createOrganicShrubGeometry(77), []);
  const tuftMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: foliageTex.map,
        normalMap: foliageTex.normalMap,
        normalScale: FOLIAGE_N,
        roughness: 0.85,
        sheen: 0.25,
      }),
    [foliageTex],
  );

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh || seeds.length === 0) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    for (let i = 0; i < seeds.length; i++) {
      const item = seeds[i];
      const y = getAreaHeight(areaId, item.x, item.z);
      dummy.position.set(item.x, y - 0.04, item.z);
      dummy.rotation.set(0, item.rotY, 0);
      dummy.scale.set(item.scale * 0.9, item.scale * 0.55, item.scale * 0.9);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      color.set(item.tint);
      mesh.setColorAt(i, color);
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [areaId, seeds]);

  useEffect(() => {
    return () => {
      tuftGeo.dispose();
      tuftMat.dispose();
    };
  }, [tuftGeo, tuftMat]);

  if (seeds.length === 0) return null;

  return (
    <instancedMesh
      ref={meshRef}
      args={[tuftGeo, tuftMat, seeds.length]}
      castShadow
      receiveShadow
    />
  );
}

export function WorldAmbientThemedProps({ areaId }: { areaId: AreaId }) {
  const detailTier = useMemo(() => currentArchitectureDetailTier(), []);
  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  const rockGeo = useMemo(() => createOrganicBoulderGeometry(513), []);
  const crystalGeo = useMemo(() => createBrilliantCrystalGeometry(0.11, 0.36), []);

  useEffect(() => {
    return () => {
      rockGeo.dispose();
      crystalGeo.dispose();
    };
  }, [rockGeo, crystalGeo]);

  return (
    <group>
      <InstancedAreaTufts areaId={areaId} />

      {/* 1. First Meadow: Wheelbarrow & Terracotta Pots near the east path */}
      {areaId === 'first-meadow' && (
        <group>
          {/* NOTE: the firewood stack beside the east cottage wall is
              rendered once by MeadowPerimeterScenery; a second copy here
              interpenetrated it (centres 0.37 m apart). */}
          {/* Rustic Wooden Wheelbarrow & Terracotta Planters near East Path */}
          <group
            position={[
              FIRST_MEADOW_EAST_WHEELBARROW.x,
              getAreaHeight(
                'first-meadow',
                FIRST_MEADOW_EAST_WHEELBARROW.x,
                FIRST_MEADOW_EAST_WHEELBARROW.z,
              ),
              FIRST_MEADOW_EAST_WHEELBARROW.z,
            ]}
            rotation={[0, FIRST_MEADOW_EAST_WHEELBARROW.rotY, 0]}
          >
            <mesh position={[0, 0.32, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.58, 0.28, 0.85]} />
              <meshStandardMaterial color="#7b583a" map={woodTex.map} roughness={0.84} />
            </mesh>
            <mesh position={[0, 0.16, -0.52]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.16, 0.16, 0.06, 14]} />
              <meshStandardMaterial color="#464442" roughness={0.6} metalness={0.5} />
            </mesh>
            <mesh position={[0, 0.44, 0.08]}>
              <sphereGeometry args={[0.22, 10, 8]} />
              <meshStandardMaterial color="#597d49" roughness={0.9} />
            </mesh>
            <mesh position={[0.52, 0.14, 0.15]} castShadow>
              <cylinderGeometry args={[0.15, 0.11, 0.26, 12]} />
              <meshStandardMaterial color="#b36846" roughness={0.82} />
            </mesh>
          </group>
        </group>
      )}

      {/* 2. Memory Forest: eingestürztes Ruinen-Tor — ein Pfeiler
          gebrochen, Sturz am Boden, Pilze und Efeu (Punkt 9) */}
      {areaId === 'memory-forest' && (
        <group
          position={[
            MEMORY_FOREST_RUIN.x,
            getAreaHeight('memory-forest', MEMORY_FOREST_RUIN.x, MEMORY_FOREST_RUIN.z),
            MEMORY_FOREST_RUIN.z,
          ]}
          rotation={[0, MEMORY_FOREST_RUIN.rotY, 0]}
        >
          {/* Hoher Pfeiler aus Quaderlagen mit Kapitell */}
          <group position={[-MEMORY_FOREST_RUIN.pierOffset, 0, 0]}>
            {[0.32, 0.95, 1.55].map((cy, i) => (
              <mesh key={i} position={[i % 2 === 0 ? 0.015 : -0.015, cy, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.42, 0.62, 0.42]} />
                <meshStandardMaterial color={i % 2 === 0 ? '#68736a' : '#5d685f'} map={stoneTex.map} normalMap={stoneTex.normalMap} normalScale={STONE_N} roughness={0.92} />
              </mesh>
            ))}
            <mesh position={[0, 1.92, 0]} rotation={[0, 0.06, 0.03]} castShadow>
              <boxGeometry args={[0.56, 0.14, 0.56]} />
              <meshStandardMaterial color="#778275" map={stoneTex.map} roughness={0.92} />
            </mesh>
          </group>
          {/* Gebrochener Pfeiler: nur zwei Lagen + schiefer Bruchstein */}
          <group position={[MEMORY_FOREST_RUIN.pierOffset, 0, 0]} rotation={[0, 0, -0.04]}>
            {[0.26, 0.76].map((cy, i) => (
              <mesh key={i} position={[i % 2 === 0 ? -0.012 : 0.012, cy, 0]} castShadow receiveShadow>
                <boxGeometry args={[0.42, 0.5, 0.42]} />
                <meshStandardMaterial color="#626e63" map={stoneTex.map} normalMap={stoneTex.normalMap} normalScale={STONE_N} roughness={0.94} />
              </mesh>
            ))}
            <mesh position={[0.06, 1.06, 0.03]} rotation={[0.12, 0.4, 0.18]} castShadow>
              <boxGeometry args={[0.34, 0.16, 0.36]} />
              <meshStandardMaterial color="#778275" map={stoneTex.map} roughness={0.94} />
            </mesh>
          </group>
          {/* Gefallener Sturzbalken vor dem Tor (eigener Collider) */}
          <mesh
            position={[MEMORY_FOREST_RUIN.fallenLintel.lx, 0.17, MEMORY_FOREST_RUIN.fallenLintel.lz]}
            rotation={[0.05, 0.42, 0.03]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[1.7, 0.34, 0.46]} />
            <meshStandardMaterial color="#5d685f" map={stoneTex.map} normalMap={stoneTex.normalMap} normalScale={STONE_N} roughness={0.94} />
          </mesh>
          <mesh position={[-0.3, 0.37, 0.78]} scale={[1.6, 0.35, 0.8]}>
            <sphereGeometry args={[0.22, 8, 6]} />
            <meshStandardMaterial color="#52703f" roughness={0.96} />
          </mesh>
          {/* Efeu am hohen Pfeiler + Pilzgruppe am Fuß */}
          {[
            [-1.28, 1.5, 0.16],
            [-1.22, 1.05, 0.2],
            [-0.86, 0.6, 0.18],
          ].map(([vx, vy, vz], i) => (
            <mesh key={i} position={[vx, vy, vz]} scale={[0.8, 1.1, 0.5]}>
              <sphereGeometry args={[0.17, 8, 6]} />
              <meshStandardMaterial color="#4d6e42" roughness={0.96} />
            </mesh>
          ))}
          {[
            [-0.72, 0.34, 0.12],
            [-0.6, 0.42, 0.09],
            [1.34, 0.3, 0.1],
          ].map(([mx, mz, ms], i) => (
            <group key={i} position={[mx, 0, mz]}>
              <mesh position={[0, ms * 0.5, 0]} castShadow>
                <cylinderGeometry args={[ms * 0.32, ms * 0.42, ms, 7]} />
                <meshStandardMaterial color="#e2d7c2" roughness={0.9} />
              </mesh>
              <mesh position={[0, ms + 0.02, 0]} castShadow>
                <coneGeometry args={[ms * 0.95, ms * 0.7, 9]} />
                <meshStandardMaterial color="#a85f4a" roughness={0.82} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {/* 3. Evening Field: Lavender Drying Rack & Terracotta Olive Amphorae */}
      {areaId === 'evening-field' && (
        <group>
          <group position={[6.8, getAreaHeight('evening-field', 6.8, -4.6), -4.6]} rotation={[0, -0.45, 0]}>
            <mesh position={[-0.55, 0.56, 0]} castShadow>
              <cylinderGeometry args={[0.035, 0.045, 1.12, 8]} />
              <meshStandardMaterial color="#704f35" map={woodTex.map} roughness={0.84} />
            </mesh>
            <mesh position={[0.55, 0.56, 0]} castShadow>
              <cylinderGeometry args={[0.035, 0.045, 1.12, 8]} />
              <meshStandardMaterial color="#704f35" map={woodTex.map} roughness={0.84} />
            </mesh>
            <mesh position={[0, 1.04, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.028, 0.028, 1.24, 8]} />
              <meshStandardMaterial color="#7d5a3d" map={woodTex.map} roughness={0.84} />
            </mesh>
            {[-0.36, -0.12, 0.12, 0.36].map((bx, idx) => (
              <mesh key={idx} position={[bx, 0.86, 0]} castShadow>
                <coneGeometry args={[0.075, 0.32, 8]} />
                <meshStandardMaterial color="#9c7fc4" roughness={0.86} />
              </mesh>
            ))}
          </group>
          {/* Terracotta Amphorae beside Pergola */}
          <group position={[-2.5, getAreaHeight('evening-field', -2.5, -4.2), -4.2]}>
            <mesh position={[0, 0.28, 0]} castShadow>
              <cylinderGeometry args={[0.14, 0.12, 0.56, 14]} />
              <meshStandardMaterial color="#b46b4b" roughness={0.8} />
            </mesh>
            <mesh position={[0.32, 0.21, 0.14]} castShadow>
              <cylinderGeometry args={[0.11, 0.09, 0.42, 12]} />
              <meshStandardMaterial color="#a65f40" roughness={0.82} />
            </mesh>
          </group>
        </group>
      )}

      {/* 4. Treehouse: Hanging Woven Fern Planters on Deck Corner Brackets & Grounded Owl Totem */}
      {areaId === 'treehouse' && (
        <group>
          {[
            [-2.48, 2.48],
            [2.48, -2.48],
          ].map(([hx, hz], idx) => (
            <group key={idx} position={[hx, TREEHOUSE_DECK_HEIGHT + 1.65, hz]}>
              <mesh position={[0, 0.22, 0]}>
                <cylinderGeometry args={[0.012, 0.012, 0.44, 6]} />
                <meshStandardMaterial color="#b39a74" roughness={0.9} />
              </mesh>
              <mesh castShadow>
                <cylinderGeometry args={[0.18, 0.11, 0.2, 12]} />
                <meshStandardMaterial color="#9e7448" roughness={0.86} />
              </mesh>
              <mesh position={[0, 0.08, 0]}>
                <sphereGeometry args={[0.2, 10, 8]} />
                <meshStandardMaterial color="#588a4f" roughness={0.86} />
              </mesh>
            </group>
          ))}
          <group
            position={[
              TREEHOUSE_OAK_POS.x + 1.1,
              getAreaHeight('treehouse', TREEHOUSE_OAK_POS.x + 1.1, TREEHOUSE_OAK_POS.z + 0.8) - 0.02,
              TREEHOUSE_OAK_POS.z + 0.8,
            ]}
          >
            <mesh position={[0, 0.48, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.12, 0.15, 0.96, 10]} />
              <meshStandardMaterial color="#6e4d32" map={woodTex.map} roughness={0.86} />
            </mesh>
          </group>
        </group>
      )}

      {/* 5. Star Garden: Prism Crystal Outcrops & Engraved Moon Pavers */}
      {areaId === 'star-garden' && (
        <group>
          {[
            [-7.6, 1.8],
            [7.8, -1.6],
            [-1.6, -7.8],
            [2.2, 7.6],
          ].map(([cx, cz], idx) => (
            <group key={idx} position={[cx, getAreaHeight('star-garden', cx, cz), cz]}>
              <mesh geometry={rockGeo} scale={[0.7, 0.45, 0.7]} position={[0, 0.12, 0]} castShadow>
                <meshStandardMaterial color="#566575" map={stoneTex.map} roughness={0.88} />
              </mesh>
              <mesh position={[0.06, 0.36, 0]} geometry={crystalGeo}>
                <meshPhysicalMaterial
                  color="#9ed9ff"
                  emissive="#6bb8ff"
                  emissiveIntensity={0.95}
                  roughness={0.14}
                  clearcoat={1}
                />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {/* 6. Greenhouse: Hanging Orchid Baskets & Terracotta Potting Stacks */}
      {areaId === 'greenhouse' && (
        <group>
          {[
            [-4.6, -4.6],
            [4.6, -4.6],
            [-4.6, 4.6],
            [4.6, 4.6],
          ].map(([gx, gz], idx) => (
            <group key={idx} position={[gx, 2.75, gz]}>
              <mesh position={[0, 0.35, 0]}>
                <cylinderGeometry args={[0.01, 0.01, 0.7, 6]} />
                <meshStandardMaterial color="#4e5951" metalness={0.6} roughness={0.4} />
              </mesh>
              <mesh castShadow>
                <cylinderGeometry args={[0.2, 0.12, 0.22, 12]} />
                <meshStandardMaterial color="#b36b4b" roughness={0.82} />
              </mesh>
              <mesh position={[0, 0.09, 0]}>
                <sphereGeometry args={[0.22, 10, 8]} />
                <meshStandardMaterial color="#4d8556" roughness={0.84} />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {/* 7. Secret Grove: zwei verschiedene Ruinen — kannelierte
          Bruchsäule vs. quadratischer Nischenpfeiler (Punkt 9) */}
      {areaId === 'secret-grove' && (
        <group>
          {SECRET_GROVE_RUINS.map((ruin) => (
            <group
              key={ruin.kind}
              position={[ruin.x, getAreaHeight('secret-grove', ruin.x, ruin.z), ruin.z]}
            >
              {ruin.kind === 'fluted-column' ? (
                <group>
                  <mesh position={[0, 0.1, 0]} castShadow receiveShadow>
                    <cylinderGeometry args={[0.34, 0.4, 0.2, 14]} />
                    <meshStandardMaterial color="#6b7a74" map={stoneTex.map} roughness={0.9} />
                  </mesh>
                  <mesh position={[0, 0.2 + (ruin.height - 0.2) / 2, 0]} castShadow receiveShadow>
                    <cylinderGeometry args={[0.23, 0.29, ruin.height - 0.2, 14]} />
                    <meshStandardMaterial color="#74847a" map={stoneTex.map} normalMap={stoneTex.normalMap} normalScale={STONE_N} roughness={0.9} />
                  </mesh>
                  <group position={[0, ruin.height / 2 + 0.1, 0]}>
                    <ColumnFluting radius={0.27} height={ruin.height - 0.3} tier={detailTier} />
                  </group>
                  {/* Schief abgebrochene Trommel obenauf */}
                  <mesh position={[0.05, ruin.height + 0.08, 0.02]} rotation={[0.16, 0.3, 0.22]} castShadow>
                    <cylinderGeometry args={[0.2, 0.22, 0.24, 12]} />
                    <meshStandardMaterial color="#66756c" map={stoneTex.map} roughness={0.92} />
                  </mesh>
                  {/* Kapitell-Fragment am Fuß */}
                  <mesh position={[0.48, 0.12, 0.3]} rotation={[0.4, 0.8, 0.2]} castShadow receiveShadow>
                    <boxGeometry args={[0.42, 0.16, 0.42]} />
                    <meshStandardMaterial color="#7d8b80" map={stoneTex.map} roughness={0.92} />
                  </mesh>
                </group>
              ) : (
                <group rotation={[0, 0.5, 0]}>
                  {/* Quadratischer Pfeiler aus Lagen mit Rundbogen-Nische */}
                  {[0.26, 0.72, 1.18].map((cy, i) => (
                    <mesh key={i} position={[i % 2 === 0 ? 0.012 : -0.012, cy, 0]} castShadow receiveShadow>
                      <boxGeometry args={[0.56, 0.45, 0.56]} />
                      <meshStandardMaterial color={i % 2 === 0 ? '#7a8478' : '#6d7a6e'} map={stoneTex.map} normalMap={stoneTex.normalMap} normalScale={STONE_N} roughness={0.92} />
                    </mesh>
                  ))}
                  <mesh position={[0, ruin.height + 0.05, 0]} rotation={[0, 0.04, 0.02]} castShadow>
                    <boxGeometry args={[0.68, 0.12, 0.68]} />
                    <meshStandardMaterial color="#87917f" map={stoneTex.map} roughness={0.92} />
                  </mesh>
                  <mesh position={[0, ruin.height + 0.14, 0]} scale={[1.4, 0.3, 1.4]}>
                    <sphereGeometry args={[0.24, 8, 6]} />
                    <meshStandardMaterial color="#52703f" roughness={0.96} />
                  </mesh>
                  {/* Nische: dunkle Vertiefung + Bogenrahmen + Kristall darin */}
                  <mesh position={[0, 0.95, 0.27]}>
                    <boxGeometry args={[0.3, 0.52, 0.05]} />
                    <meshStandardMaterial color="#39423c" roughness={0.97} />
                  </mesh>
                  <mesh position={[0, 1.21, 0.28]} rotation={[0, 0, 0]}>
                    <torusGeometry args={[0.16, 0.035, 7, 14, Math.PI]} />
                    <meshStandardMaterial color="#87917f" map={stoneTex.map} roughness={0.92} />
                  </mesh>
                  <mesh position={[0, 0.92, 0.3]} geometry={crystalGeo} scale={0.85}>
                    <meshPhysicalMaterial
                      color="#9af0d8"
                      emissive="#58d6b8"
                      emissiveIntensity={1.05}
                      roughness={0.14}
                      clearcoat={1}
                    />
                  </mesh>
                </group>
              )}
              {ruin.kind === 'fluted-column' && (
                <mesh position={[0.2, 0.3, 0.18]} geometry={crystalGeo}>
                  <meshPhysicalMaterial
                    color="#9af0d8"
                    emissive="#58d6b8"
                    emissiveIntensity={1.05}
                    roughness={0.14}
                    clearcoat={1}
                  />
                </mesh>
              )}
            </group>
          ))}
        </group>
      )}

      {/* 8. Sunlit Glade: zwei Trockenmauern — mit Decksteinen vs.
          teilweise eingestürzt (Punkt 9) */}
      {areaId === 'sunlit-glade' &&
        SUNLIT_GLADE_WALLS.map((wall) => {
          const courses = Math.round(wall.height / 0.145);
          const stones: BoxTransform[] = [];
          for (let row = 0; row < courses; row++) {
            const offset = row % 2 === 0 ? 0 : 0.16;
            for (let i = 0; i < 6; i++) {
              const sx = -0.8 + i * 0.32 + offset;
              if (sx > 0.88) continue;
              // Eingestürzte Mauer: obere Lage lückenhaft
              if (wall.kind === 'collapsed' && row === courses - 1 && i % 2 === 1) continue;
              stones.push({
                position: [sx, 0.075 + row * 0.145, (detailHash01(row * 31 + i * 7) - 0.5) * 0.03],
                rotation: [0, (detailHash01(row * 17 + i * 11) - 0.5) * 0.06, 0],
                scale: [0.3, 0.135, 0.4],
                color: ['#a8a296', '#97917f', '#b0aa9c', '#8f8c82'][(row + i) % 4],
              });
            }
          }
          if (wall.kind === 'coped') {
            for (let i = 0; i < 6; i++) {
              stones.push({
                position: [-0.8 + i * 0.32, wall.height + 0.05, 0],
                rotation: [0, 0, i % 2 === 0 ? 0.1 : -0.1],
                scale: [0.3, 0.09, 0.46],
                color: '#b5b0a2',
              });
            }
          }
          return (
            <group
              key={wall.kind}
              position={[wall.x, getAreaHeight('sunlit-glade', wall.x, wall.z), wall.z]}
              rotation={[0, wall.rotY, 0]}
            >
              <InstancedBoxes items={stones} surface="stone" tint="#c9c2b2" roughness={0.94} />
              {wall.kind === 'collapsed' && (
                <>
                  <mesh position={[0.55, 0.09, 0.42]} rotation={[0.3, 0.7, 0.15]} castShadow receiveShadow>
                    <boxGeometry args={[0.32, 0.16, 0.3]} />
                    <meshStandardMaterial color="#97917f" map={stoneTex.map} roughness={0.94} />
                  </mesh>
                  <mesh position={[-0.3, wall.height + 0.02, 0]} scale={[1.8, 0.3, 1]}>
                    <sphereGeometry args={[0.2, 8, 6]} />
                    <meshStandardMaterial color="#5d7d4a" roughness={0.96} />
                  </mesh>
                </>
              )}
            </group>
          );
        })}

      {/* 9. Whispering Brook: Tall Riverside Cattail Reeds along stream bends & pool */}
      {areaId === 'whispering-brook' && (
        <group>
          {[
            { x: -14.4, z: getWhisperingBrookStreamCenterZ(-14.4) - 1.55 },
            { x: -7.2, z: getWhisperingBrookStreamCenterZ(-7.2) + 1.52 },
            { x: -3.9, z: getWhisperingBrookStreamCenterZ(-3.9) - 1.58 },
            { x: 3.9, z: getWhisperingBrookStreamCenterZ(3.9) + 1.55 },
            { x: 6.9, z: getWhisperingBrookStreamCenterZ(6.9) - 1.54 },
            { x: 9.79, z: 1.46 },
            { x: 10.04, z: -4.64 },
            { x: 14.75, z: -8.01 },
            { x: 11.2, z: -13.15 },
          ].map((pos, idx) => {
            const ry = getAreaHeight('whispering-brook', pos.x, pos.z) - 0.04;
            return (
              <group key={idx} position={[pos.x, ry, pos.z]}>
                {[-0.14, 0, 0.14].map((ox, cIdx) => (
                  <group key={cIdx} position={[ox, 0, (cIdx - 1) * 0.08]}>
                    <mesh position={[0, 0.45, 0]} castShadow>
                      <cylinderGeometry args={[0.012, 0.018, 0.9, 6]} />
                      <meshStandardMaterial color="#58824c" roughness={0.86} />
                    </mesh>
                    <mesh position={[0, 0.78, 0]}>
                      <cylinderGeometry args={[0.03, 0.03, 0.22, 8]} />
                      <meshStandardMaterial color="#5e3e28" roughness={0.94} />
                    </mesh>
                  </group>
                ))}
              </group>
            );
          })}
        </group>
      )}
    </group>
  );
}
