import { PropMaterial } from './props/PropMaterials';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../state/useGameStore';
import {
  getPortalsForArea,
  type AreaPortalDefinition,
} from './areaConnections';
import { evaluateAreaUnlock, getGardenArea } from './areasCatalog';
import { getAreaHeight } from './terrainMath';
import { createOrganicShrubGeometry } from './organicGeometries';
import { createFlatSlabGeometry, rockKindForArea } from './rockGeometries';


function PortalArchMesh({
  portal,
  isUnlocked,
  canUnlockNow,
}: {
  portal: AreaPortalDefinition;
  isUnlocked: boolean;
  canUnlockNow: boolean;
}) {
  const lanternMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const veilMatRef = useRef<THREE.MeshBasicMaterial>(null);

  const y = getAreaHeight(portal.fromArea, portal.position[0], portal.position[1]);
  const vineGeo = useMemo(() => createOrganicShrubGeometry(5), []);
  const thresholdGeos = useMemo(
    () =>
      [3.4, 9.1].map((seed) =>
        createFlatSlabGeometry(seed, 0.78, 0.62, 0.11, {
          kind: rockKindForArea(portal.fromArea),
        }),
      ),
    [portal.fromArea],
  );

  useEffect(() => {
    return () => {
      vineGeo.dispose();
      thresholdGeos.forEach((geo) => geo.dispose());
      document.body.style.cursor = 'auto';
    };
  }, [vineGeo, thresholdGeos]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (lanternMatRef.current) {
      const pulse = 0.65 + Math.sin(t * 2.2 + portal.position[0]) * 0.25;
      lanternMatRef.current.emissiveIntensity = isUnlocked
        ? 0.85 * pulse
        : canUnlockNow
          ? 0.85 * pulse
          : 0.4 * pulse;
    }
    if (veilMatRef.current) {
      veilMatRef.current.opacity = isUnlocked
        ? 0.14 + Math.sin(t * 1.8) * 0.04
        : 0.22 + Math.sin(t * 2.4) * 0.05;
    }
  });

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    const state = useGameStore.getState();
    if (state.activeTool === 'plant' || state.activeTool === 'edit') return;
    event.stopPropagation();

    if (isUnlocked) {
      state.switchArea(portal.toArea, portal.fromArea);
      return;
    }

    const unlockedNow = state.unlockArea(portal.toArea, portal.fromArea);
    if (!unlockedNow) {
      const areaDef = getGardenArea(portal.toArea);
      const evalRes = evaluateAreaUnlock(areaDef, state.gardenSave);
      state.setActionFeedback(
        evalRes.missingSummary
          ? `${areaDef.name}: ${evalRes.missingSummary}`
          : `${areaDef.name} ist noch verschlossen.`,
      );
    }
  };

  const pillarColor =
    portal.style === 'star-arch'
      ? '#9ca8b0'
      : portal.style === 'glass-arch'
        ? '#435a50'
        : portal.style === 'moss-secret'
          ? '#6f8572'
          : '#7b583d';

  const lanternColor = isUnlocked
    ? '#ffe6a3'
    : canUnlockNow
      ? '#a8f2c8'
      : '#e0a97b';

  return (
    <group
      position={[portal.position[0], y, portal.position[1]]}
      rotation={[0, portal.rotationY, 0]}
      onClick={handleClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Organic Stepping Stone Threshold */}
      <mesh
        geometry={thresholdGeos[0]}
        position={[0, 0.015, 0.32]}
        scale={[1.05, 1, 0.88]}
        receiveShadow
      >
        <PropMaterial surface="limestone" color="#b8b09c" roughness={0.9} vertexColors sizeM={[0.7, 0.7]} weathering={0.5} />
      </mesh>
      <mesh
        geometry={thresholdGeos[1]}
        position={[0, 0.015, -0.28]}
        rotation={[0, 0.8, 0]}
        scale={[0.92, 0.9, 0.78]}
        receiveShadow
      >
        <PropMaterial surface="limestone" color="#aca48e" roughness={0.9} vertexColors sizeM={[0.7, 0.7]} weathering={0.5} />
      </mesh>

      {/* Left & Right Arch Posts */}
      <mesh position={[-0.78, 0.95, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.16, 1.9, 0.16]} />
        <PropMaterial
          surface={
            portal.style === 'star-arch'
              ? 'granite'
              : portal.style === 'glass-arch'
                ? 'steel'
                : portal.style === 'moss-secret'
                  ? 'limestone'
                  : 'wood-weathered'
          }
          color={pillarColor}
          roughness={0.85}
          weathering={portal.style === 'moss-secret' ? 0.8 : 0.4}
          sizeM={[0.35, 1.9]}
        />
      </mesh>
      <mesh position={[0.78, 0.95, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.16, 1.9, 0.16]} />
        <PropMaterial
          surface={
            portal.style === 'star-arch'
              ? 'granite'
              : portal.style === 'glass-arch'
                ? 'steel'
                : portal.style === 'moss-secret'
                  ? 'limestone'
                  : 'wood-weathered'
          }
          color={pillarColor}
          roughness={0.85}
          weathering={portal.style === 'moss-secret' ? 0.8 : 0.4}
          sizeM={[0.35, 1.9]}
        />
      </mesh>

      {/* Top Crossbeam / Archway */}
      <mesh position={[0, 1.92, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.92, 0.14, 0.22]} />
        <PropMaterial
          surface={
            portal.style === 'star-arch'
              ? 'granite'
              : portal.style === 'glass-arch'
                ? 'steel'
                : portal.style === 'moss-secret'
                  ? 'limestone'
                  : 'wood-weathered'
          }
          color={pillarColor}
          roughness={0.85}
          weathering={portal.style === 'moss-secret' ? 0.8 : 0.4}
          sizeM={[0.35, 1.9]}
        />
      </mesh>

      {/* Organic Decorative Vine & Blossom Crests */}
      <mesh
        geometry={vineGeo}
        position={[-0.64, 1.78, 0.08]}
        scale={0.32}
      >
        <PropMaterial surface="foliage" color="#5e8d52" roughness={0.82} vertexColors sizeM={[0.3, 0.3]} />
      </mesh>
      <mesh
        geometry={vineGeo}
        position={[0.64, 1.78, -0.06]}
        rotation={[0, 1.2, 0]}
        scale={0.3}
      >
        <PropMaterial surface="foliage" color={portal.style === 'moss-secret' ? '#f0b6c9' : '#659457'} roughness={0.82} vertexColors sizeM={[0.3, 0.3]} />
      </mesh>

      {/* Hanging Guide Lantern */}
      <group position={[0.56, 1.62, 0.14]}>
        <mesh position={[0, 0.14, 0]}>
          <cylinderGeometry args={[0.014, 0.014, 0.26, 6]} />
          <PropMaterial surface="iron" color="#3c3732" roughness={0.5} sizeM={[0.3, 0.3]} />
        </mesh>
        <mesh position={[0, -0.02, 0]}>
          <cylinderGeometry args={[0.075, 0.06, 0.15, 10]} />
          <meshStandardMaterial
            ref={lanternMatRef}
            color="#ffd9a0"
            emissive={lanternColor}
            emissiveIntensity={0.85}
            roughness={0.18}
            envMapIntensity={0.9}
          />
        </mesh>
      </group>

      {/* Soft Translucent Path Veil */}
      <mesh position={[0, 0.95, 0]}>
        <planeGeometry args={[1.38, 1.78]} />
        <meshBasicMaterial
          ref={veilMatRef}
          color={isUnlocked ? '#d9f0df' : canUnlockNow ? '#b5ecd0' : '#d5c1a3'}
          transparent
          opacity={0.14}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </mesh>

      {/* Wooden Signpost Marker */}
      <group position={[-1.08, 0, 0.28]} rotation={[0, 0.24, 0]}>
        <mesh position={[0, 0.42, 0]} castShadow>
          <cylinderGeometry args={[0.04, 0.045, 0.84, 8]} />
          <PropMaterial surface="wood-weathered" color="#6e4f36" roughness={0.88} cylinderM={{ radius: 0.045, height: 0.84 }} />
        </mesh>
        <mesh position={[0.06, 0.72, 0]} castShadow>
          <boxGeometry args={[0.42, 0.16, 0.05]} />
          <PropMaterial surface="wood-oak" color="#a67c52" roughness={0.82} sizeM={[0.45, 0.2]} />
        </mesh>
      </group>
    </group>
  );
}

export function AreaPortalsLayer() {
  const currentArea = useGameStore((state) => state.currentArea);
  const gardenSave = useGameStore((state) => state.gardenSave);

  const visiblePortals = useMemo(() => {
    const portals = getPortalsForArea(currentArea);
    return portals.filter((portal) => {
      if (!portal.secretOnlyWhenReady) return true;
      const unlocked = gardenSave.unlockedAreas.includes(portal.toArea);
      if (unlocked) return true;
      const evalRes = evaluateAreaUnlock(getGardenArea(portal.toArea), gardenSave);
      // Reveal the hidden mossy path once its discovery condition is met
      return evalRes.conditionsMet;
    });
  }, [currentArea, gardenSave]);

  return (
    <group>
      {visiblePortals.map((portal) => {
        const isUnlocked = gardenSave.unlockedAreas.includes(portal.toArea);
        const evalRes = evaluateAreaUnlock(getGardenArea(portal.toArea), gardenSave);
        return (
          <PortalArchMesh
            key={portal.id}
            portal={portal}
            isUnlocked={isUnlocked}
            canUnlockNow={evalRes.canUnlock}
          />
        );
      })}
    </group>
  );
}
