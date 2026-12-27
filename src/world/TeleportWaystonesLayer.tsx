import { PropMaterial } from './props/PropMaterials';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../state/useGameStore';
import { StaticBatch } from './StaticBatch';
import { getAreaHeight } from './terrainMath';
import { getWaypointsForArea, type TeleportWaypoint } from './teleportCatalog';
import {
  createFlatSlabGeometry,
  createRockMaterial,
  rockKindForArea,
} from './rockGeometries';
import { createCompassMedallionGeometry } from './props/detailGeometries';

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
  // Paket B: unregelmäßige Steinplatte je Wegpunkt statt Zylinderscheibe.
  const slabGeo = useMemo(
    () =>
      createFlatSlabGeometry(
        waypoint.position[0] * 3.1 + waypoint.position[1] * 7.7,
        0.42,
        0.38,
        0.07,
        { kind: rockKindForArea(waypoint.areaId) },
      ),
    [waypoint.areaId, waypoint.position],
  );
  const medallionGeo = useMemo(() => createCompassMedallionGeometry(0.245), []);
  const slabMat = useMemo(
    () =>
      createRockMaterial(rockKindForArea(waypoint.areaId), {
        color: '#b5b0a0',
      }),
    [waypoint.areaId],
  );
  useEffect(
    () => () => {
      slabGeo.dispose();
      medallionGeo.dispose();
      slabMat.dispose();
    },
    [slabGeo, medallionGeo, slabMat],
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
      <StaticBatch>
      {/* Moosrand-Steinplatte mit Bruchkante */}
      <mesh
        geometry={slabGeo}
        material={slabMat}
        position={[0, 0.015, 0]}
        receiveShadow
      />
      {/* Carved Compass Medallion Inlay */}
      <mesh geometry={medallionGeo} position={[0, 0.032, 0]} receiveShadow castShadow>
        <PropMaterial surface="limestone" color="#b4ad9a" roughness={0.82} sizeM={[0.5, 0.5]} weathering={0.4} />
      </mesh>
      {/* Gentle warm shimmer ring (polygonOffset avoids Z-fighting at grazing camera angles) */}
      <mesh position={[0, 0.056, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.255, 0.305, 24]} />
        <meshBasicMaterial
          ref={ringMatRef}
          color="#d9f0c7"
          transparent
          opacity={0.22}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-2}
          polygonOffsetUnits={-2}
        />
      </mesh>
      </StaticBatch>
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
