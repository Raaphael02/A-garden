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
  getWhisperingBrookStreamCenterZ,
  TREEHOUSE_DECK_HEIGHT,
  TREEHOUSE_OAK_POS,
} from '../terrainMath';
import { GARDEN_HOUSE_CENTER } from '../gardenHouseLayout';

const STONE_N = new THREE.Vector2(0.7, 0.7);
const WOOD_N = new THREE.Vector2(0.5, 0.5);
const FOLIAGE_N = new THREE.Vector2(0.45, 0.45);
const BARK_N = new THREE.Vector2(0.75, 0.75);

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

    // Keep clear of Whispering Brook stream center and First Meadow cottage/pond
    if (areaId === 'whispering-brook') {
      const sz = getWhisperingBrookStreamCenterZ(x);
      if (Math.abs(z - sz) < 1.9) continue;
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
  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  const barkTex = useMemo(() => getProceduralTextureSet('bark', 1, 1), []);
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

      {/* 1. First Meadow: Woodpile beside cottage, Wheelbarrow & Terracotta Pots, Mossy Border Rocks */}
      {areaId === 'first-meadow' && (
        <group>
          {/* Stacked split-oak firewood shelter beside cottage East wall */}
          <group
            position={[
              GARDEN_HOUSE_CENTER.x + 3.05,
              getAreaHeight('first-meadow', GARDEN_HOUSE_CENTER.x + 3.05, GARDEN_HOUSE_CENTER.z - 0.4),
              GARDEN_HOUSE_CENTER.z - 0.4,
            ]}
          >
            <mesh position={[0, 0.24, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.45, 0.48, 1.05]} />
              <meshStandardMaterial color="#6e4b30" map={woodTex.map} normalMap={woodTex.normalMap} normalScale={WOOD_N} roughness={0.88} />
            </mesh>
            {[0, 1, 2, 3].map((row) =>
              [-0.32, 0, 0.32].map((lz, col) => (
                <mesh
                  key={`${row}-${col}`}
                  position={[0.04, 0.1 + row * 0.1, lz]}
                  rotation={[0, 0, Math.PI / 2]}
                  castShadow
                >
                  <cylinderGeometry args={[0.045, 0.048, 0.42, 8]} />
                  <meshStandardMaterial color="#875f3d" map={barkTex.map} roughness={0.9} />
                </mesh>
              )),
            )}
          </group>

          {/* Rustic Wooden Wheelbarrow & Terracotta Planters near East Path */}
          <group
            position={[7.2, getAreaHeight('first-meadow', 7.2, 2.8), 2.8]}
            rotation={[0, -0.55, 0]}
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

      {/* 2. Memory Forest: Ancient Mossy Stone Ruin Arch & Woodland Fungi */}
      {areaId === 'memory-forest' && (
        <group>
          <group position={[-8.8, getAreaHeight('memory-forest', -8.8, 0.2), 0.2]} rotation={[0, 0.72, 0]}>
            <mesh position={[-1.05, 0.95, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.42, 1.9, 0.42]} />
              <meshStandardMaterial color="#68736a" map={stoneTex.map} normalMap={stoneTex.normalMap} normalScale={STONE_N} roughness={0.92} />
            </mesh>
            <mesh position={[1.05, 0.82, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.42, 1.65, 0.42]} />
              <meshStandardMaterial color="#68736a" map={stoneTex.map} normalMap={stoneTex.normalMap} normalScale={STONE_N} roughness={0.92} />
            </mesh>
            <mesh position={[0, 1.92, 0]} rotation={[0, 0, 0.06]} castShadow>
              <boxGeometry args={[2.55, 0.34, 0.46]} />
              <meshStandardMaterial color="#5d685f" map={stoneTex.map} roughness={0.94} />
            </mesh>
          </group>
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

      {/* 7. Secret Grove: Overgrown Ruin Pillars & Luminous Crystal Clusters */}
      {areaId === 'secret-grove' && (
        <group>
          {[
            [-7.8, 1.4, 2.1],
            [7.9, -1.6, 1.75],
          ].map(([rx, rz, h], idx) => (
            <group key={idx} position={[rx, getAreaHeight('secret-grove', rx, rz), rz]}>
              <mesh position={[0, h / 2, 0]} castShadow receiveShadow>
                <cylinderGeometry args={[0.24, 0.3, h, 10]} />
                <meshStandardMaterial color="#6b7a74" map={stoneTex.map} roughness={0.9} />
              </mesh>
              <mesh position={[0.18, 0.28, 0.16]} geometry={crystalGeo}>
                <meshPhysicalMaterial
                  color="#9af0d8"
                  emissive="#58d6b8"
                  emissiveIntensity={1.05}
                  roughness={0.14}
                  clearcoat={1}
                />
              </mesh>
            </group>
          ))}
        </group>
      )}

      {/* 8. Sunlit Glade: Dry-Stone Meadow Wall Segments */}
      {areaId === 'sunlit-glade' && (
        <group>
          {[
            [6.8, -2.9, 0.42],
            [3.6, -1.9, 0.42],
          ].map(([wx, wz, rot], idx) => (
            <group
              key={idx}
              position={[wx, getAreaHeight('sunlit-glade', wx, wz), wz]}
              rotation={[0, rot, 0]}
            >
              <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
                <boxGeometry args={[1.9, 0.56, 0.42]} />
                <meshStandardMaterial
                  color="#9d9b8f"
                  map={stoneTex.map}
                  normalMap={stoneTex.normalMap}
                  normalScale={STONE_N}
                  roughness={0.92}
                />
              </mesh>
            </group>
          ))}
        </group>
      )}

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
