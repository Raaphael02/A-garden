import { useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../state/useGameStore';
import type { AreaId } from '../../storage/saveSchema';
import { characterMotionState } from '../../character/characterState';
import {
  getAreaAnimalStation,
  type AnimalHabitatSpot,
} from '../petCatalog';
import { getProceduralTextureSet } from '../proceduralTextures';
import { getAreaHeight } from '../terrainMath';
import { createPebbleVariantGeometries } from '../rockGeometries';

const WOOD_N = new THREE.Vector2(0.55, 0.55);
const STONE_N = new THREE.Vector2(0.6, 0.6);
const MOSS_N = new THREE.Vector2(0.65, 0.65);

function HabitatShelterMesh({
  habitat,
  areaId,
}: {
  habitat: AnimalHabitatSpot;
  areaId: AreaId;
}) {
  const mossTex = useMemo(() => getProceduralTextureSet('moss', 1, 1), []);
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  const stoneTex = useMemo(() => getProceduralTextureSet('granite', 1, 1), []);
  const archStoneGeos = useMemo(
    () => createPebbleVariantGeometries(3, 6.2, 0.095, 2, { kind: 'granite' }),
    [],
  );

  const y = useMemo(
    () => getAreaHeight(areaId, habitat.x, habitat.z),
    [areaId, habitat.x, habitat.z],
  );

  if (habitat.kind === 'burrow') {
    return (
      <group position={[habitat.x, y - 0.02, habitat.z]} rotation={[0, habitat.rotY, 0]}>
        {/* Earth & moss mound */}
        <mesh position={[0, 0.14, -0.05]} scale={[1.25, 0.72, 1.05]} castShadow receiveShadow>
          <sphereGeometry args={[0.52, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.58]} />
          <meshStandardMaterial
            color="#587043"
            map={mossTex.map}
            normalMap={mossTex.normalMap}
            normalScale={MOSS_N}
            roughness={0.94}
          />
        </mesh>
        {/* Warm stone arch stones & dark burrow entrance */}
        <mesh position={[0, 0.13, 0.34]} scale={[1.05, 0.85, 0.65]}>
          <sphereGeometry args={[0.19, 12, 10]} />
          <meshStandardMaterial color="#231c17" roughness={0.98} />
        </mesh>
        {[-0.2, 0, 0.2].map((sx, idx) => (
          <mesh
            key={idx}
            position={[sx, idx === 1 ? 0.31 : 0.16, 0.34]}
            rotation={[0.2, idx * 0.4, sx * 0.6]}
            geometry={archStoneGeos[idx]}
            scale={[1.15, 1.25, 1]}
            castShadow
          >
            <meshStandardMaterial
              vertexColors
              color="#9a9e94"
              map={stoneTex.map}
              normalMap={stoneTex.normalMap}
              normalScale={STONE_N}
              roughness={0.9}
            />
          </mesh>
        ))}
        {/* Dried hay & soft clover bedding at entrance */}
        <mesh position={[0, 0.025, 0.48]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[0.28, 14]} />
          <meshStandardMaterial color="#b99c62" roughness={0.95} />
        </mesh>
      </group>
    );
  }

  if (habitat.kind === 'reed-nest') {
    return (
      <group position={[habitat.x, y - 0.015, habitat.z]} rotation={[0, habitat.rotY, 0]}>
        {/* Woven reed & willow nest rim */}
        <mesh position={[0, 0.075, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
          <torusGeometry args={[0.36, 0.085, 10, 20]} />
          <meshStandardMaterial
            color="#a3824f"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={WOOD_N}
            roughness={0.92}
          />
        </mesh>
        {/* Soft down feather & dry grass cushion */}
        <mesh position={[0, 0.055, 0]} receiveShadow>
          <cylinderGeometry args={[0.3, 0.32, 0.06, 16]} />
          <meshStandardMaterial color="#ccb584" roughness={0.96} />
        </mesh>
        {/* Surrounding tall reed blades */}
        {[-0.36, -0.24, 0.28, 0.38].map((rx, idx) => (
          <mesh
            key={idx}
            position={[rx, 0.24, -0.22 + (idx % 2) * 0.1]}
            rotation={[0.14, 0, -rx * 0.35]}
            castShadow
          >
            <cylinderGeometry args={[0.01, 0.016, 0.48, 6]} />
            <meshStandardMaterial color="#587d44" roughness={0.86} />
          </mesh>
        ))}
      </group>
    );
  }

  if (habitat.kind === 'leaf-den') {
    return (
      <group position={[habitat.x, y - 0.015, habitat.z]} rotation={[0, habitat.rotY, 0]}>
        {/* Hollowed mossy log arch */}
        <mesh position={[0, 0.16, 0]} rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
          <cylinderGeometry args={[0.25, 0.29, 0.68, 12, 1, false, 0, Math.PI * 1.15]} />
          <meshStandardMaterial
            color="#5c422c"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={WOOD_N}
            roughness={0.92}
            side={THREE.DoubleSide}
          />
        </mesh>
        {/* Warm autumn leaf bedding inside hollow */}
        <mesh position={[0, 0.03, 0.05]} scale={[1.1, 0.25, 1.0]} receiveShadow>
          <sphereGeometry args={[0.26, 12, 8]} />
          <meshStandardMaterial color="#b87644" roughness={0.94} />
        </mesh>
        {/* Moss cap */}
        <mesh position={[0.06, 0.36, -0.04]} scale={[1.35, 0.35, 0.95]}>
          <sphereGeometry args={[0.2, 10, 8]} />
          <meshStandardMaterial
            color="#4f743b"
            map={mossTex.map}
            normalMap={mossTex.normalMap}
            normalScale={MOSS_N}
            roughness={0.92}
          />
        </mesh>
      </group>
    );
  }

  // 'cushion-nook': cozy woven willow basket & quilted linen cushion
  return (
    <group position={[habitat.x, y - 0.01, habitat.z]} rotation={[0, habitat.rotY, 0]}>
      <mesh position={[0, 0.075, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
        <torusGeometry args={[0.38, 0.075, 10, 22]} />
        <meshStandardMaterial
          color="#9b7549"
          map={woodTex.map}
          normalMap={woodTex.normalMap}
          normalScale={WOOD_N}
          roughness={0.88}
        />
      </mesh>
      <mesh position={[0, 0.055, 0]} scale={[1, 0.38, 1]} receiveShadow castShadow>
        <sphereGeometry args={[0.34, 16, 10]} />
        <meshPhysicalMaterial color="#e8dcc4" roughness={0.86} sheen={0.38} />
      </mesh>
    </group>
  );
}

export function PetHabitatsAndBowls({ areaId }: { areaId: AreaId }) {
  const station = useMemo(() => getAreaAnimalStation(areaId), [areaId]);
  const bowlState = useGameStore(
    (s) => s.gardenSave.areaBowlLevels?.[areaId],
  );
  const refillAreaBowls = useGameStore((s) => s.refillAreaBowls);

  const foodFill = bowlState?.food ?? 0.9;
  const waterFill = bowlState?.water ?? 0.9;

  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  const foodY = useMemo(
    () => getAreaHeight(areaId, station.foodBowl[0], station.foodBowl[1]),
    [areaId, station.foodBowl],
  );
  const waterY = useMemo(
    () => getAreaHeight(areaId, station.waterBowl[0], station.waterBowl[1]),
    [areaId, station.waterBowl],
  );

  const waterSurfaceRef = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    if (!waterSurfaceRef.current) return;
    const t = clock.getElapsedTime();
    const s = 0.96 + Math.sin(t * 2.2) * 0.025;
    waterSurfaceRef.current.scale.set(s, s, 1);
  });

  const handleFoodClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    e.stopPropagation();
    const state = useGameStore.getState();
    if (state.playerInsideGardenHouse && state.gardenHouseFloor === 'attic') return;
    if (
      state.cameraMode === 'character' &&
      Math.hypot(
        station.foodBowl[0] - characterMotionState.x,
        station.foodBowl[1] - characterMotionState.z,
      ) > 4.2
    ) {
      state.setActionFeedback('Tritt etwas näher an die Futterschale heran.');
      return;
    }
    refillAreaBowls(areaId, 'food');
  };

  const handleWaterClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    e.stopPropagation();
    const state = useGameStore.getState();
    if (state.playerInsideGardenHouse && state.gardenHouseFloor === 'attic') return;
    if (
      state.cameraMode === 'character' &&
      Math.hypot(
        station.waterBowl[0] - characterMotionState.x,
        station.waterBowl[1] - characterMotionState.z,
      ) > 4.2
    ) {
      state.setActionFeedback('Tritt etwas näher an die Trinkschale heran.');
      return;
    }
    refillAreaBowls(areaId, 'water');
  };

  return (
    <group>
      {/* Species habitat shelters */}
      {station.habitats.map((habitat) => (
        <HabitatShelterMesh key={habitat.id} habitat={habitat} areaId={areaId} />
      ))}

      {/* Terracotta feeding bowl with dynamic fill mound */}
      <group
        position={[station.foodBowl[0], foodY, station.foodBowl[1]]}
        onClick={handleFoodClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        {/* Flat flagstone base */}
        <mesh position={[0, 0.014, 0]} receiveShadow>
          <cylinderGeometry args={[0.25, 0.27, 0.028, 12]} />
          <meshStandardMaterial
            color="#8a8c84"
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={STONE_N}
            roughness={0.88}
          />
        </mesh>
        {/* Ceramic rim */}
        <mesh position={[0, 0.065, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.19, 0.15, 0.09, 18, 1, true]} />
          <meshStandardMaterial
            color="#b86944"
            roughness={0.55}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh position={[0, 0.032, 0]} receiveShadow>
          <cylinderGeometry args={[0.155, 0.145, 0.022, 16]} />
          <meshStandardMaterial color="#8f4e31" roughness={0.7} />
        </mesh>
        {/* Dynamic grain / herb / berry food level */}
        {foodFill > 0.04 && (
          <mesh
            position={[0, 0.042 + foodFill * 0.022, 0]}
            scale={[0.92, 0.35 + foodFill * 0.45, 0.92]}
            castShadow
          >
            <sphereGeometry args={[0.155, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
            <meshStandardMaterial color="#cfa056" roughness={0.88} />
          </mesh>
        )}
      </group>

      {/* Glazed stoneware water bowl with shimmering water surface */}
      <group
        position={[station.waterBowl[0], waterY, station.waterBowl[1]]}
        onClick={handleWaterClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        <mesh position={[0, 0.014, 0]} receiveShadow>
          <cylinderGeometry args={[0.25, 0.27, 0.028, 12]} />
          <meshStandardMaterial
            color="#848986"
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={STONE_N}
            roughness={0.88}
          />
        </mesh>
        <mesh position={[0, 0.065, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.19, 0.15, 0.09, 18, 1, true]} />
          <meshPhysicalMaterial
            color="#5c8a88"
            roughness={0.28}
            clearcoat={0.6}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh position={[0, 0.032, 0]}>
          <cylinderGeometry args={[0.155, 0.145, 0.022, 16]} />
          <meshStandardMaterial color="#3c6160" roughness={0.4} />
        </mesh>
        {waterFill > 0.04 && (
          <mesh
            ref={waterSurfaceRef}
            position={[0, 0.04 + waterFill * 0.045, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <circleGeometry args={[0.165, 18]} />
            <meshPhysicalMaterial
              color="#77cbe0"
              roughness={0.08}
              clearcoat={1}
              transparent
              opacity={0.78}
            />
          </mesh>
        )}
      </group>
    </group>
  );
}
