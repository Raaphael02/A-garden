import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../state/useGameStore';
import { StaticBatch } from '../StaticBatch';
import { STATIC_BATCH_ROOT_NAME } from '../staticBatch';
import type { AreaId } from '../../storage/saveSchema';
import { characterMotionState } from '../../character/characterState';
import {
  getAreaAnimalStation,
  type AnimalHabitatSpot,
} from '../petCatalog';
import { getAreaHeight } from '../terrainMath';
import { createPebbleVariantGeometries } from '../rockGeometries';
import { createMossCushionGeometry } from '../organicGeometries';
import {
  createKibbleMoundGeometry,
  createTuftedCushionGeometry,
} from './detailGeometries';
import { PropMaterial } from './PropMaterials';


function HabitatShelterMesh({
  habitat,
  areaId,
}: {
  habitat: AnimalHabitatSpot;
  areaId: AreaId;
}) {
  const archStoneGeos = useMemo(
    () => createPebbleVariantGeometries(3, 6.2, 0.095, 2, { kind: 'granite' }),
    [],
  );
  const mossMoundGeo = useMemo(() => createMossCushionGeometry(11), []);
  const leafBedGeo = useMemo(() => createMossCushionGeometry(23), []);
  const cushionGeo = useMemo(() => createTuftedCushionGeometry(0.34, 0.13), []);

  useEffect(() => {
    return () => {
      archStoneGeos.forEach((g) => g.dispose());
      mossMoundGeo.dispose();
      leafBedGeo.dispose();
      cushionGeo.dispose();
    };
  }, [archStoneGeos, mossMoundGeo, leafBedGeo, cushionGeo]);

  const y = useMemo(
    () => getAreaHeight(areaId, habitat.x, habitat.z),
    [areaId, habitat.x, habitat.z],
  );

  if (habitat.kind === 'burrow') {
    return (
      <group position={[habitat.x, y - 0.02, habitat.z]} rotation={[0, habitat.rotY, 0]}>
        {/* Sculpted earth & moss mound */}
        <mesh
          geometry={mossMoundGeo}
          position={[0, 0.0, -0.06]}
          scale={[1.85, 5.2, 1.85]}
          castShadow
          receiveShadow
        >
          <PropMaterial surface="moss" color="#587043" roughness={0.94} vertexColors sizeM={[0.7, 0.7]} weathering={0.5} />
        </mesh>
        {/* Stone-framed recessed burrow entrance */}
        <mesh position={[0, 0.14, 0.34]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.175, 0.195, 0.22, 14]} />
          <PropMaterial surface="earth" color="#1b1511" roughness={0.98} sizeM={[0.3, 0.3]} />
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
            <PropMaterial surface="granite" color="#9a9e94" roughness={0.9} vertexColors sizeM={[0.7, 0.7]} weathering={0.5} />
          </mesh>
        ))}
        {/* Dried hay & soft clover bedding at entrance */}
        <mesh position={[0, 0.025, 0.48]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <circleGeometry args={[0.28, 14]} />
          <PropMaterial surface="wicker" color="#b99c62" roughness={0.95} sizeM={[0.3, 0.3]} />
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
          <PropMaterial surface="wicker" color="#a3824f" roughness={0.92} sizeM={[0.7, 0.7]} weathering={0.5} />
        </mesh>
        {/* Soft down feather & dry grass cushion */}
        <mesh position={[0, 0.055, 0]} receiveShadow>
          <cylinderGeometry args={[0.3, 0.32, 0.06, 16]} />
          <PropMaterial surface="wicker" color="#ccb584" roughness={0.96} sizeM={[0.3, 0.3]} />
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
            <PropMaterial surface="foliage" color="#587d44" roughness={0.86} sizeM={[0.3, 0.3]} />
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
          <PropMaterial surface="bark" color="#5c422c" roughness={0.92} side={THREE.DoubleSide} sizeM={[0.7, 0.7]} weathering={0.5} />
        </mesh>
        {/* Warm autumn leaf bedding inside hollow */}
        <mesh geometry={leafBedGeo} position={[0, 0.008, 0.05]} scale={[0.82, 0.9, 0.86]} receiveShadow>
          <PropMaterial surface="terracotta" color="#b87644" roughness={0.94} vertexColors sizeM={[0.3, 0.3]} />
        </mesh>
        {/* Sculpted moss cap */}
        <mesh geometry={mossMoundGeo} position={[0.04, 0.34, -0.04]} scale={[0.75, 0.95, 0.64]} castShadow>
          <PropMaterial surface="moss" color="#4f743b" roughness={0.92} vertexColors sizeM={[0.7, 0.7]} weathering={0.5} />
        </mesh>
      </group>
    );
  }

  // 'cushion-nook': cozy woven willow basket & quilted tufted linen cushion
  return (
    <group position={[habitat.x, y - 0.01, habitat.z]} rotation={[0, habitat.rotY, 0]}>
      <mesh position={[0, 0.075, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
        <torusGeometry args={[0.38, 0.075, 10, 22]} />
        <PropMaterial surface="wicker" color="#9b7549" roughness={0.88} sizeM={[0.7, 0.7]} weathering={0.5} />
      </mesh>
      <mesh geometry={cushionGeo} position={[0, 0.065, 0]} receiveShadow castShadow>
        <PropMaterial surface="fabric" color="#e8dcc4" roughness={0.86} sizeM={[0.3, 0.3]} />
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

  const foodY = useMemo(
    () => getAreaHeight(areaId, station.foodBowl[0], station.foodBowl[1]),
    [areaId, station.foodBowl],
  );
  const waterY = useMemo(
    () => getAreaHeight(areaId, station.waterBowl[0], station.waterBowl[1]),
    [areaId, station.waterBowl],
  );

  const waterSurfaceRef = useRef<THREE.Mesh>(null);
  const kibbleGeo = useMemo(() => createKibbleMoundGeometry(0.148, 0.075), []);
  useEffect(() => () => kibbleGeo.dispose(), [kibbleGeo]);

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
    <StaticBatch batchKey={`${areaId}|${foodFill}|${waterFill}`} cellSizeM={12}>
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
          <PropMaterial surface="granite" color="#8a8c84" roughness={0.88} sizeM={[0.7, 0.7]} weathering={0.5} />
        </mesh>
        {/* Ceramic rim */}
        <mesh position={[0, 0.065, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.19, 0.15, 0.09, 18, 1, true]} />
          <PropMaterial surface="ceramic" color="#b86944" roughness={0.55} side={THREE.DoubleSide} sizeM={[0.3, 0.3]} />
        </mesh>
        <mesh position={[0, 0.032, 0]} receiveShadow>
          <cylinderGeometry args={[0.155, 0.145, 0.022, 16]} />
          <PropMaterial surface="terracotta" color="#8f4e31" roughness={0.7} sizeM={[0.3, 0.3]} />
        </mesh>
        {/* Dynamic grain / herb / berry food level */}
        {foodFill > 0.04 && (
          <mesh
            geometry={kibbleGeo}
            position={[0, 0.042, 0]}
            scale={[0.96, 0.35 + foodFill * 0.72, 0.96]}
            castShadow
          >
            <PropMaterial surface="wood-oak" color="#e8d6bc" roughness={0.88} vertexColors sizeM={[0.3, 0.3]} />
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
          <PropMaterial surface="granite" color="#848986" roughness={0.88} sizeM={[0.7, 0.7]} weathering={0.5} />
        </mesh>
        <mesh position={[0, 0.065, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.19, 0.15, 0.09, 18, 1, true]} />
          <PropMaterial surface="ceramic" color="#5c8a88" roughness={0.28} side={THREE.DoubleSide} sizeM={[0.3, 0.3]} />
        </mesh>
        <mesh position={[0, 0.032, 0]}>
          <cylinderGeometry args={[0.155, 0.145, 0.022, 16]} />
          <PropMaterial surface="ceramic" color="#3c6160" roughness={0.4} sizeM={[0.3, 0.3]} />
        </mesh>
        {waterFill > 0.04 && (
          <mesh
            ref={waterSurfaceRef} name={STATIC_BATCH_ROOT_NAME}
            position={[0, 0.04 + waterFill * 0.045, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <circleGeometry args={[0.165, 18]} />
            <PropMaterial surface="glass" color="#77cbe0" roughness={0.08} opacity={0.78} transparent />
          </mesh>
        )}
      </group>
    </StaticBatch>
  );
}
