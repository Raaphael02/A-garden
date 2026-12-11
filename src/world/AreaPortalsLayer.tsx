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
import { getProceduralTextureSet } from './proceduralTextures';

const PORTAL_STONE_N = new THREE.Vector2(0.7, 0.7);
const PORTAL_FOLIAGE_N = new THREE.Vector2(0.45, 0.45);
const PORTAL_WOOD_N = new THREE.Vector2(0.42, 0.42);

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
  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  const foliageTex = useMemo(() => getProceduralTextureSet('foliage', 1, 1), []);
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);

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
        ? 1.15 * pulse
        : canUnlockNow
          ? 1.4 * pulse
          : 0.45 * pulse;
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
        <meshStandardMaterial
          vertexColors
          color="#b8b09c"
          map={stoneTex.map}
          normalMap={stoneTex.normalMap}
          normalScale={PORTAL_STONE_N}
          roughness={0.9}
        />
      </mesh>
      <mesh
        geometry={thresholdGeos[1]}
        position={[0, 0.015, -0.28]}
        rotation={[0, 0.8, 0]}
        scale={[0.92, 0.9, 0.78]}
        receiveShadow
      >
        <meshStandardMaterial
          vertexColors
          color="#aca48e"
          map={stoneTex.map}
          normalMap={stoneTex.normalMap}
          normalScale={PORTAL_STONE_N}
          roughness={0.9}
        />
      </mesh>

      {/* Left & Right Arch Posts */}
      <mesh position={[-0.78, 0.95, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.16, 1.9, 0.16]} />
        <meshStandardMaterial
          color={pillarColor}
          map={portal.style === 'star-arch' ? stoneTex.map : woodTex.map}
          normalMap={portal.style === 'star-arch' ? stoneTex.normalMap : woodTex.normalMap}
          normalScale={portal.style === 'star-arch' ? PORTAL_STONE_N : PORTAL_WOOD_N}
          roughness={0.85}
        />
      </mesh>
      <mesh position={[0.78, 0.95, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.16, 1.9, 0.16]} />
        <meshStandardMaterial
          color={pillarColor}
          map={portal.style === 'star-arch' ? stoneTex.map : woodTex.map}
          normalMap={portal.style === 'star-arch' ? stoneTex.normalMap : woodTex.normalMap}
          normalScale={portal.style === 'star-arch' ? PORTAL_STONE_N : PORTAL_WOOD_N}
          roughness={0.85}
        />
      </mesh>

      {/* Top Crossbeam / Archway */}
      <mesh position={[0, 1.92, 0]} castShadow receiveShadow>
        <boxGeometry args={[1.92, 0.14, 0.22]} />
        <meshStandardMaterial
          color={pillarColor}
          map={portal.style === 'star-arch' ? stoneTex.map : woodTex.map}
          normalMap={portal.style === 'star-arch' ? stoneTex.normalMap : woodTex.normalMap}
          normalScale={portal.style === 'star-arch' ? PORTAL_STONE_N : PORTAL_WOOD_N}
          roughness={0.84}
        />
      </mesh>

      {/* Organic Decorative Vine & Blossom Crests */}
      <mesh
        geometry={vineGeo}
        position={[-0.64, 1.78, 0.08]}
        scale={0.32}
      >
        <meshPhysicalMaterial
          color="#5e8d52"
          vertexColors
          map={foliageTex.map}
          normalMap={foliageTex.normalMap}
          normalScale={PORTAL_FOLIAGE_N}
          roughness={0.82}
          sheen={0.25}
        />
      </mesh>
      <mesh
        geometry={vineGeo}
        position={[0.64, 1.78, -0.06]}
        rotation={[0, 1.2, 0]}
        scale={0.3}
      >
        <meshPhysicalMaterial
          color={portal.style === 'moss-secret' ? '#f0b6c9' : '#659457'}
          vertexColors
          map={foliageTex.map}
          normalMap={foliageTex.normalMap}
          normalScale={PORTAL_FOLIAGE_N}
          roughness={0.82}
          sheen={0.28}
        />
      </mesh>

      {/* Hanging Guide Lantern */}
      <group position={[0.56, 1.62, 0.14]}>
        <mesh position={[0, 0.14, 0]}>
          <cylinderGeometry args={[0.014, 0.014, 0.26, 6]} />
          <meshStandardMaterial color="#3c3732" roughness={0.5} metalness={0.6} />
        </mesh>
        <mesh position={[0, -0.02, 0]}>
          <cylinderGeometry args={[0.075, 0.06, 0.15, 10]} />
          <meshStandardMaterial
            ref={lanternMatRef}
            color="#fff6d9"
            emissive={lanternColor}
            emissiveIntensity={1.2}
            roughness={0.22}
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
          <meshStandardMaterial
            color="#6e4f36"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={PORTAL_WOOD_N}
            roughness={0.86}
          />
        </mesh>
        <mesh position={[0.06, 0.72, 0]} castShadow>
          <boxGeometry args={[0.42, 0.16, 0.05]} />
          <meshStandardMaterial
            color="#a67c52"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={PORTAL_WOOD_N}
            roughness={0.82}
          />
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
