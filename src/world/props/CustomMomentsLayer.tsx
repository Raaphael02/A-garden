/* eslint-disable react-hooks/purity -- Cooldown visibility intentionally reads the wall clock (Date.now) on tick-driven re-renders. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  getMomentWorldPosition,
  isCustomMomentUnlocked,
  isMomentOnCooldown,
} from '../../progression/customMomentsHelpers';
import { useGameStore } from '../../state/useGameStore';
import type {
  CustomMomentRecord,
  MomentPresentationStyle,
} from '../../storage/personalContentSchema';
import { createBrilliantCrystalGeometry } from '../organicGeometries';
import {
  createRockClusterGeometry,
  createRockMaterial,
} from '../rockGeometries';

function MomentVisualModel({
  style,
  unlocked,
  alreadyRead,
}: {
  style: MomentPresentationStyle;
  unlocked: boolean;
  alreadyRead: boolean;
}) {
  const glowColor = unlocked ? '#ffe194' : '#aeb5ae';
  const glowIntensity = alreadyRead ? 0.28 : unlocked ? 0.85 : 0.12;
  const stoneCarvingGeo = useMemo(
    () => createRockClusterGeometry(8, 0.22, 3, { kind: 'granite' }),
    [],
  );
  const stoneCarvingMat = useMemo(
    () => createRockMaterial('granite', { color: '#a8ada2' }),
    [],
  );
  const secretCrystalGeo = useMemo(() => createBrilliantCrystalGeometry(0.11, 0.28), []);

  useEffect(() => {
    return () => {
      stoneCarvingGeo.dispose();
      stoneCarvingMat.dispose();
      secretCrystalGeo.dispose();
    };
  }, [stoneCarvingGeo, stoneCarvingMat, secretCrystalGeo]);

  switch (style) {
    case 'letter':
      return (
        <group position={[0, 0.26, 0]} rotation={[0.18, 0.2, 0.06]}>
          {/* Cream folded letter envelope */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.28, 0.028, 0.2]} />
            <meshStandardMaterial color="#fbf4e2" roughness={0.75} />
          </mesh>
          {/* Warm gold-crimson wax seal */}
          <mesh position={[0, 0.02, 0.02]}>
            <cylinderGeometry args={[0.032, 0.032, 0.012, 12]} />
            <meshStandardMaterial
              color="#c85c54"
              emissive={glowColor}
              emissiveIntensity={glowIntensity * 0.45}
              roughness={0.35}
            />
          </mesh>
        </group>
      );

    case 'book-page':
      return (
        <group position={[0, 0.24, 0]} rotation={[0.2, -0.15, 0]}>
          {/* Leather cover */}
          <mesh position={[0, -0.012, 0]} castShadow>
            <boxGeometry args={[0.32, 0.018, 0.23]} />
            <meshStandardMaterial color="#7b583d" roughness={0.72} />
          </mesh>
          {/* Left & right open cream pages */}
          <mesh position={[-0.072, 0.01, 0]} rotation={[0, 0, 0.12]} castShadow>
            <boxGeometry args={[0.14, 0.014, 0.2]} />
            <meshStandardMaterial color="#faf3df" roughness={0.82} />
          </mesh>
          <mesh position={[0.072, 0.01, 0]} rotation={[0, 0, -0.12]} castShadow>
            <boxGeometry args={[0.14, 0.014, 0.2]} />
            <meshStandardMaterial
              color="#faf3df"
              emissive={glowColor}
              emissiveIntensity={glowIntensity * 0.2}
              roughness={0.82}
            />
          </mesh>
        </group>
      );

    case 'photo-frame':
      return (
        <group position={[0, 0.22, 0]} rotation={[-0.18, 0, 0]}>
          {/* Wooden frame border */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.28, 0.23, 0.032]} />
            <meshStandardMaterial color="#835b3d" roughness={0.62} />
          </mesh>
          {/* Inner warm photo canvas */}
          <mesh position={[0, 0, 0.018]}>
            <boxGeometry args={[0.21, 0.16, 0.008]} />
            <meshStandardMaterial
              color="#f6efe0"
              emissive={glowColor}
              emissiveIntensity={glowIntensity * 0.35}
              roughness={0.55}
            />
          </mesh>
        </group>
      );

    case 'bottle-message':
      return (
        <group position={[0, 0.14, 0]} rotation={[0.15, 0.35, 1.38]}>
          {/* Glass bottle body */}
          <mesh castShadow>
            <cylinderGeometry args={[0.068, 0.072, 0.24, 14]} />
            <meshPhysicalMaterial
              color="#9fd3cf"
              transparent
              opacity={0.78}
              roughness={0.12}
              metalness={0}
              clearcoat={0.8}
              clearcoatRoughness={0.1}
              envMapIntensity={1.3}
            />
          </mesh>
          {/* Bottle neck & cork */}
          <mesh position={[0, 0.15, 0]}>
            <cylinderGeometry args={[0.028, 0.042, 0.07, 10]} />
            <meshPhysicalMaterial
              color="#9fd3cf"
              transparent
              opacity={0.82}
              roughness={0.15}
            />
          </mesh>
          <mesh position={[0, 0.19, 0]}>
            <cylinderGeometry args={[0.025, 0.022, 0.035, 8]} />
            <meshStandardMaterial color="#b48458" roughness={0.85} />
          </mesh>
          {/* Rolled note inside */}
          <mesh position={[0, -0.01, 0]}>
            <cylinderGeometry args={[0.028, 0.028, 0.15, 8]} />
            <meshStandardMaterial
              color="#fbf3dc"
              emissive={glowColor}
              emissiveIntensity={glowIntensity * 0.35}
              roughness={0.8}
            />
          </mesh>
        </group>
      );

    case 'stone-carving':
      return (
        <group position={[0, 0.13, 0]}>
          {/* Rounded mossy stone */}
          <mesh
            geometry={stoneCarvingGeo}
            material={stoneCarvingMat}
            scale={[1.15, 0.72, 0.95]}
            castShadow
            receiveShadow
          />
          {/* Engraved golden plaque */}
          <mesh position={[0, 0.12, 0.04]} rotation={[-0.2, 0, 0]}>
            <boxGeometry args={[0.14, 0.025, 0.1]} />
            <meshStandardMaterial
              color="#e3c06f"
              emissive={glowColor}
              emissiveIntensity={glowIntensity * 0.6}
              roughness={0.35}
              metalness={0.55}
            />
          </mesh>
        </group>
      );

    case 'tree-note':
      return (
        <group position={[0, 0.25, 0]}>
          {/* Small wooden stake */}
          <mesh position={[0, -0.1, 0]} castShadow>
            <cylinderGeometry args={[0.024, 0.028, 0.36, 8]} />
            <meshStandardMaterial color="#7a573d" roughness={0.88} />
          </mesh>
          {/* Pinned cream note board */}
          <mesh position={[0, 0.1, 0.02]} rotation={[-0.1, 0, 0]} castShadow>
            <boxGeometry args={[0.24, 0.18, 0.024]} />
            <meshStandardMaterial color="#8b6244" roughness={0.78} />
          </mesh>
          <mesh position={[0, 0.1, 0.036]} rotation={[-0.1, 0, 0]}>
            <boxGeometry args={[0.19, 0.13, 0.008]} />
            <meshStandardMaterial
              color="#fcf5e3"
              emissive={glowColor}
              emissiveIntensity={glowIntensity * 0.3}
              roughness={0.82}
            />
          </mesh>
        </group>
      );

    case 'secret-note':
      return (
        <group position={[0, 0.32, 0]}>
          <mesh geometry={secretCrystalGeo} rotation={[0.15, 0.35, 0]} castShadow>
            <meshPhysicalMaterial
              color="#cdb7ec"
              emissive={unlocked ? '#c5a5f2' : '#7b748a'}
              emissiveIntensity={alreadyRead ? 0.42 : unlocked ? 1.05 : 0.18}
              roughness={0.12}
              metalness={0.12}
              clearcoat={0.95}
              iridescence={0.65}
            />
          </mesh>
        </group>
      );

    case 'special-object':
    default:
      return (
        <group position={[0, 0.26, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <torusGeometry args={[0.095, 0.022, 8, 18]} />
            <meshStandardMaterial
              color="#e6bd64"
              emissive={glowColor}
              emissiveIntensity={glowIntensity * 0.55}
              roughness={0.25}
              metalness={0.72}
            />
          </mesh>
          <mesh castShadow>
            <sphereGeometry args={[0.06, 12, 10]} />
            <meshStandardMaterial
              color="#fff1c4"
              emissive="#ffd273"
              emissiveIntensity={glowIntensity * 0.75}
              roughness={0.2}
            />
          </mesh>
        </group>
      );
  }
}

function CustomMomentSpot({
  moment,
  position,
  unlocked,
  alreadyRead,
  onCooldown,
  active,
}: {
  moment: CustomMomentRecord;
  position: [number, number, number];
  unlocked: boolean;
  alreadyRead: boolean;
  onCooldown: boolean;
  active: boolean;
}) {
  const animGroupRef = useRef<THREE.Group>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const sparkleRef = useRef<THREE.Mesh>(null);
  const openCustomMoment = useGameStore((state) => state.openCustomMoment);

  const style = moment.presentation ?? 'letter';
  const floatsInAir =
    style === 'letter' ||
    style === 'secret-note' ||
    style === 'special-object';

  const phase = useMemo(
    () => position[0] * 0.55 + position[2] * 0.45,
    [position],
  );

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (animGroupRef.current) {
      if (floatsInAir) {
        animGroupRef.current.position.y = Math.sin(t * 1.5 + phase) * 0.045;
        animGroupRef.current.rotation.y = t * 0.45 + phase;
      } else {
        animGroupRef.current.position.y = 0;
        animGroupRef.current.rotation.y = phase * 0.3;
      }
      animGroupRef.current.scale.setScalar(active ? 1.18 : 1.0);
    }
    if (haloRef.current) {
      const pulse = alreadyRead
        ? 1.0 + Math.sin(t * 1.8 + phase) * 0.06
        : 1.0 + Math.sin(t * 2.6 + phase) * 0.14;
      haloRef.current.scale.setScalar(pulse);
    }
    if (sparkleRef.current && unlocked && !alreadyRead) {
      const cycle = (t * 0.5 + phase) % 1;
      sparkleRef.current.position.y = 0.42 + cycle * 0.45;
      sparkleRef.current.scale.setScalar(1 - Math.abs(cycle - 0.5) * 1.4);
    }
  });

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();
    openCustomMoment(moment.id, false);
  };

  return (
    <group
      position={position}
      onClick={handleClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      <group ref={animGroupRef}>
        <MomentVisualModel
          style={style}
          unlocked={unlocked}
          alreadyRead={alreadyRead}
        />
      </group>

      {/* Soft ground highlight shimmer */}
      <mesh
        ref={haloRef}
        position={[0, 0.025, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[0.16, 0.24, 20]} />
        <meshBasicMaterial
          color={
            style === 'secret-note'
              ? '#cdb7ec'
              : unlocked && !onCooldown
                ? '#ffe296'
                : '#cfd5cd'
          }
          transparent
          opacity={onCooldown ? 0.14 : alreadyRead ? 0.18 : unlocked ? 0.38 : 0.12}
          depthWrite={false}
        />
      </mesh>
      {unlocked && (!alreadyRead || (moment.repeatable && !onCooldown)) && (
        <mesh ref={sparkleRef} position={[0, 0.55, 0]}>
          <sphereGeometry args={[0.022, 6, 6]} />
          <meshBasicMaterial
            color={style === 'secret-note' ? '#d9c5f7' : '#ffe89e'}
            transparent
            opacity={0.8}
          />
        </mesh>
      )}
    </group>
  );
}

export function CustomMomentsLayer() {
  const currentArea = useGameStore((state) => state.currentArea);
  const timeOfDay = useGameStore((state) => state.timeOfDay);
  const weatherMode = useGameStore((state) => state.weatherMode);
  const gardenSave = useGameStore((state) => state.gardenSave);
  const customMoments = useGameStore(
    (state) => state.personalContent.customMoments,
  );
  const activeCustomMomentId = useGameStore(
    (state) => state.activeCustomMomentId,
  );
  const activeTool = useGameStore((state) => state.activeTool);
  const breedingSourcePlantId = useGameStore(
    (state) => state.breedingSourcePlantId,
  );

  const hasCooldownInArea = useMemo(
    () =>
      customMoments.some(
        (m) =>
          m.enabled &&
          (m.areaId ?? 'first-meadow') === currentArea &&
          m.repeatable &&
          (m.cooldownSec ?? 0) > 0,
      ),
    [customMoments, currentArea],
  );

  const [cooldownTick, setCooldownTick] = useState(0);
  useEffect(() => {
    if (!hasCooldownInArea) return;
    const id = window.setInterval(() => {
      setCooldownTick((n) => n + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasCooldownInArea]);

  if (activeTool === 'plant' || activeTool === 'edit' || breedingSourcePlantId) {
    return null;
  }

  const now = cooldownTick >= 0 ? Date.now() : Date.now();

  return (
    <group>
      {customMoments.map((moment) => {
        if (!moment.enabled) return null;
        if ((moment.areaId ?? 'first-meadow') !== currentArea) return null;

        const unlocked = isCustomMomentUnlocked(
          moment,
          gardenSave,
          timeOfDay,
          weatherMode,
          currentArea,
        );
        // Secret moments remain invisible in 3D until their unlock condition is met
        if (moment.secret && !unlocked) return null;

        const position = getMomentWorldPosition(
          moment,
          gardenSave.plants,
          customMoments,
        );
        const alreadyRead = gardenSave.unlockedMemoryIds.includes(moment.id);
        const onCooldown = isMomentOnCooldown(moment, gardenSave, now);

        return (
          <CustomMomentSpot
            key={moment.id}
            moment={moment}
            position={position}
            unlocked={unlocked}
            alreadyRead={alreadyRead}
            onCooldown={onCooldown}
            active={activeCustomMomentId === moment.id}
          />
        );
      })}
    </group>
  );
}
