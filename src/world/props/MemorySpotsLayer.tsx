import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  GARDEN_MEMORIES,
  type GardenMemoryDefinition,
} from '../../progression/memoriesCatalog';
import { useGameStore } from '../../state/useGameStore';
import { StaticBatch } from '../StaticBatch';
import { STATIC_BATCH_ROOT_NAME } from '../staticBatch';
import { PropMaterial } from './PropMaterials';

function createKeepsakeHeartGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -0.055);
  s.bezierCurveTo(0.068, 0.0, 0.082, 0.075, 0.035, 0.09);
  s.bezierCurveTo(0.012, 0.096, 0, 0.072, 0, 0.058);
  s.bezierCurveTo(0, 0.072, -0.012, 0.096, -0.035, 0.09);
  s.bezierCurveTo(-0.082, 0.075, -0.068, 0.0, 0, -0.055);

  const geom = new THREE.ExtrudeGeometry(s, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.008,
    bevelSegments: 2,
  });
  geom.translate(0, 0, -0.011);
  geom.computeVertexNormals();
  return geom;
}

function MemoryOrb({
  memory,
  unlocked,
  alreadyRead,
  active,
  heartGeometry,
}: {
  memory: GardenMemoryDefinition;
  unlocked: boolean;
  alreadyRead: boolean;
  active: boolean;
  heartGeometry: THREE.BufferGeometry;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const openMemory = useGameStore((state) => state.openMemory);
  const activeTool = useGameStore((state) => state.activeTool);
  const breedingSourcePlantId = useGameStore(
    (state) => state.breedingSourcePlantId,
  );

  const phase = useMemo(
    () => memory.position[0] * 0.7 + memory.position[2] * 0.5,
    [memory.position],
  );

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (groupRef.current) {
      groupRef.current.position.y =
        memory.position[1] + Math.sin(t * 1.45 + phase) * 0.065;
      groupRef.current.rotation.y = t * 0.65 + phase;
      const targetScale = active ? 1.24 : unlocked ? 1.0 : 0.84;
      groupRef.current.scale.setScalar(targetScale);
    }
    if (haloRef.current) {
      const pulse = alreadyRead
        ? 1.0 + Math.sin(t * 1.8 + phase) * 0.06
        : 1.0 + Math.sin(t * 2.8 + phase) * 0.14;
      haloRef.current.scale.setScalar(pulse);
    }
  });

  if (activeTool === 'plant' || activeTool === 'edit' || breedingSourcePlantId) {
    return null;
  }

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();
    openMemory(memory.id);
  };

  return (
    <group
      ref={groupRef} name={STATIC_BATCH_ROOT_NAME}
      position={memory.position}
      onClick={handleClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Brass-gold Keepsake Heart */}
      <mesh geometry={heartGeometry} castShadow>
        <PropMaterial surface="brass" color={unlocked ? '#f5d27b' : '#b7b9b2'} roughness={0.28} emissive={unlocked ? '#ffcb66' : '#859088'} emissiveIntensity={alreadyRead ? 0.35 : unlocked ? 0.72 : 0.12} glowKind="magic-rune" sizeM={[0.3, 0.3]} />
      </mesh>

      {/* Soft translucent warm halo sphere */}
      <mesh ref={haloRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.02, 0]}>
        <sphereGeometry args={[0.14, 14, 10]} />
        <meshBasicMaterial
          color={unlocked ? '#ffe79e' : '#cfd5cd'}
          transparent
          opacity={alreadyRead ? 0.16 : unlocked ? 0.28 : 0.1}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

export function MemorySpotsLayer() {
  const currentArea = useGameStore((state) => state.currentArea);
  const gardenSave = useGameStore((state) => state.gardenSave);
  const activeMemoryId = useGameStore((state) => state.activeMemoryId);
  const heartGeometry = useMemo(() => createKeepsakeHeartGeometry(), []);

  useEffect(() => {
    return () => {
      heartGeometry.dispose();
    };
  }, [heartGeometry]);

  const visibleMemories = useMemo(
    () =>
      GARDEN_MEMORIES.filter(
        (m) => (m.areaId ?? 'first-meadow') === currentArea,
      ),
    [currentArea],
  );

  return (
    <StaticBatch
      batchKey={`${currentArea}|${activeMemoryId}|${visibleMemories.map((m) => `${m.id}:${m.isUnlocked(gardenSave)}:${gardenSave.unlockedMemoryIds.includes(m.id)}`).join(',')}`}
      cellSizeM={12}
    >
      {visibleMemories.map((memory) => {
        const unlocked = memory.isUnlocked(gardenSave);
        const alreadyRead = gardenSave.unlockedMemoryIds.includes(memory.id);
        return (
          <MemoryOrb
            key={memory.id}
            memory={memory}
            unlocked={unlocked}
            alreadyRead={alreadyRead}
            active={activeMemoryId === memory.id}
            heartGeometry={heartGeometry}
          />
        );
      })}
    </StaticBatch>
  );
}
