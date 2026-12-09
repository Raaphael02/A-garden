import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../state/useGameStore';
import { getAreaHeight } from './terrainMath';
import { getWaypointsForArea, type TeleportWaypoint } from './teleportCatalog';

function WaystoneMarker({
  waypoint,
  onOpenMap,
}: {
  waypoint: TeleportWaypoint;
  onOpenMap: (areaId: TeleportWaypoint['areaId']) => void;
}) {
  const ringMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const y = useMemo(
    () => getAreaHeight(waypoint.areaId, waypoint.position[0], waypoint.position[1]),
    [waypoint.areaId, waypoint.position],
  );

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

  useFrame(({ clock }) => {
    if (ringMatRef.current) {
      const t = clock.getElapsedTime();
      ringMatRef.current.opacity =
        0.24 + Math.sin(t * 2.0 + waypoint.position[0]) * 0.1;
    }
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    const state = useGameStore.getState();
    if (state.activeTool === 'plant' || state.activeTool === 'edit') return;
    e.stopPropagation();
    onOpenMap(waypoint.areaId);
  };

  return (
    <group
      position={[waypoint.position[0], y, waypoint.position[1]]}
      onClick={handleClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Moss-rimmed carved flat stepping stone */}
      <mesh position={[0, 0.015, 0]} receiveShadow>
        <cylinderGeometry args={[0.38, 0.44, 0.032, 12]} />
        <meshStandardMaterial color="#969285" roughness={0.92} />
      </mesh>
      {/* Inner carved compass inlay */}
      <mesh position={[0, 0.033, 0]} receiveShadow>
        <cylinderGeometry args={[0.24, 0.25, 0.01, 12]} />
        <meshStandardMaterial color="#b4ad9a" roughness={0.85} />
      </mesh>
      {/* Gentle warm shimmer ring */}
      <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.26, 0.31, 24]} />
        <meshBasicMaterial
          ref={ringMatRef}
          color="#d9f0c7"
          transparent
          opacity={0.26}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

export function TeleportWaystonesLayer() {
  const currentArea = useGameStore((s) => s.currentArea);
  const openTeleportMap = useGameStore((s) => s.openTeleportMap);

  const waystones = useMemo(
    () => getWaypointsForArea(currentArea).filter((wp) => wp.showWaystone),
    [currentArea],
  );

  return (
    <group>
      {waystones.map((wp) => (
        <WaystoneMarker
          key={wp.id}
          waypoint={wp}
          onOpenMap={openTeleportMap}
        />
      ))}
    </group>
  );
}
