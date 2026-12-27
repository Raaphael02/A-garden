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
import { StaticBatch } from '../StaticBatch';
import { STATIC_BATCH_ROOT_NAME } from '../staticBatch';
import type {
  CustomMomentRecord,
  MomentPresentationStyle,
} from '../../storage/personalContentSchema';
import { createBrilliantCrystalGeometry } from '../organicGeometries';
import {
  createRockClusterGeometry,
  createRockMaterial,
} from '../rockGeometries';
import { PropMaterial } from './PropMaterials';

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
            <PropMaterial surface="parchment" color="#fbf4e2" roughness={0.75} sizeM={[0.3, 0.3]} />
          </mesh>
          {/* Warm gold-crimson wax seal */}
          <mesh position={[0, 0.02, 0.02]}>
            <cylinderGeometry args={[0.032, 0.032, 0.012, 12]} />
            <PropMaterial surface="ceramic" color="#c85c54" roughness={0.35} emissive={glowColor} emissiveIntensity={glowIntensity * 0.45} glowKind="magic-rune" sizeM={[0.3, 0.3]} />
          </mesh>
        </group>
      );

    case 'book-page':
      return (
        <group position={[0, 0.24, 0]} rotation={[0.2, -0.15, 0]}>
          {/* Leather cover */}
          <mesh position={[0, -0.012, 0]} castShadow>
            <boxGeometry args={[0.32, 0.018, 0.23]} />
            <PropMaterial surface="leather" color="#7b583d" roughness={0.72} sizeM={[0.3, 0.3]} />
          </mesh>
          {/* Left & right open cream pages */}
          <mesh position={[-0.072, 0.01, 0]} rotation={[0, 0, 0.12]} castShadow>
            <boxGeometry args={[0.14, 0.014, 0.2]} />
            <PropMaterial surface="parchment" color="#faf3df" roughness={0.82} sizeM={[0.3, 0.3]} />
          </mesh>
          <mesh position={[0.072, 0.01, 0]} rotation={[0, 0, -0.12]} castShadow>
            <boxGeometry args={[0.14, 0.014, 0.2]} />
            <PropMaterial surface="parchment" color="#faf3df" sizeM={[0.3, 0.3]} roughness={0.82} emissive={glowColor} emissiveIntensity={glowIntensity * 0.2} glowKind="magic-rune" />
          </mesh>
        </group>
      );

    case 'photo-frame':
      return (
        <group position={[0, 0.22, 0]} rotation={[-0.18, 0, 0]}>
          {/* Wooden frame border */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.28, 0.23, 0.032]} />
            <PropMaterial surface="wood-oak" color="#835b3d" roughness={0.62} sizeM={[0.3, 0.3]} />
          </mesh>
          {/* Inner warm photo canvas */}
          <mesh position={[0, 0, 0.018]}>
            <boxGeometry args={[0.21, 0.16, 0.008]} />
            <PropMaterial surface="parchment" color="#f6efe0" sizeM={[0.3, 0.3]} roughness={0.55} emissive={glowColor} emissiveIntensity={glowIntensity * 0.35} glowKind="magic-rune" />
          </mesh>
        </group>
      );

    case 'bottle-message':
      return (
        <group position={[0, 0.14, 0]} rotation={[0.15, 0.35, 1.38]}>
          {/* Glass bottle body */}
          <mesh castShadow>
            <cylinderGeometry args={[0.068, 0.072, 0.24, 14]} />
            <PropMaterial surface="glass" color="#9fd3cf" roughness={0.12} opacity={0.78} transparent />
          </mesh>
          {/* Bottle neck & cork */}
          <mesh position={[0, 0.15, 0]}>
            <cylinderGeometry args={[0.028, 0.042, 0.07, 10]} />
            <PropMaterial surface="glass" color="#9fd3cf" roughness={0.15} opacity={0.82} transparent />
          </mesh>
          <mesh position={[0, 0.19, 0]}>
            <cylinderGeometry args={[0.025, 0.022, 0.035, 8]} />
            <PropMaterial surface="wood-weathered" color="#b48458" roughness={0.85} sizeM={[0.3, 0.3]} />
          </mesh>
          {/* Rolled note inside */}
          <mesh position={[0, -0.01, 0]}>
            <cylinderGeometry args={[0.028, 0.028, 0.15, 8]} />
            <PropMaterial surface="parchment" color="#fbf3dc" sizeM={[0.3, 0.3]} roughness={0.8} emissive={glowColor} emissiveIntensity={glowIntensity * 0.35} glowKind="magic-rune" />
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
            <PropMaterial surface="gold" color="#e3c06f" roughness={0.35} emissive={glowColor} emissiveIntensity={glowIntensity * 0.6} glowKind="magic-rune" sizeM={[0.3, 0.3]} />
          </mesh>
        </group>
      );

    case 'tree-note':
      return (
        <group position={[0, 0.25, 0]}>
          {/* Small wooden stake */}
          <mesh position={[0, -0.1, 0]} castShadow>
            <cylinderGeometry args={[0.024, 0.028, 0.36, 8]} />
            <PropMaterial surface="wood-dark" color="#7a573d" roughness={0.88} sizeM={[0.3, 0.3]} />
          </mesh>
          {/* Pinned cream note board */}
          <mesh position={[0, 0.1, 0.02]} rotation={[-0.1, 0, 0]} castShadow>
            <boxGeometry args={[0.24, 0.18, 0.024]} />
            <PropMaterial surface="wood-oak" color="#8b6244" roughness={0.78} sizeM={[0.3, 0.3]} />
          </mesh>
          <mesh position={[0, 0.1, 0.036]} rotation={[-0.1, 0, 0]}>
            <boxGeometry args={[0.19, 0.13, 0.008]} />
            <PropMaterial surface="parchment" color="#fcf5e3" sizeM={[0.3, 0.3]} roughness={0.82} emissive={glowColor} emissiveIntensity={glowIntensity * 0.3} glowKind="magic-rune" />
          </mesh>
        </group>
      );

    case 'secret-note':
      return (
        <group position={[0, 0.32, 0]}>
          <mesh geometry={secretCrystalGeo} rotation={[0.15, 0.35, 0]} castShadow>
            <PropMaterial surface="crystal" color="#cdb7ec" roughness={0.12} emissive={unlocked ? '#c5a5f2' : '#7b748a'} emissiveIntensity={alreadyRead ? 0.42 : unlocked ? 1.05 : 0.18} glowKind="magic-rune" />
          </mesh>
        </group>
      );

    case 'special-object':
    default:
      return (
        <group position={[0, 0.26, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <torusGeometry args={[0.095, 0.022, 8, 18]} />
            <PropMaterial surface="gold" color="#e6bd64" roughness={0.25} emissive={glowColor} emissiveIntensity={glowIntensity * 0.55} glowKind="magic-rune" sizeM={[0.3, 0.3]} />
          </mesh>
          <mesh castShadow>
            <sphereGeometry args={[0.06, 12, 10]} />
            <PropMaterial surface="crystal" color="#fff1c4" roughness={0.2} emissive="#ffd273" emissiveIntensity={glowIntensity * 0.75} glowKind="magic-rune" />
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
      <group ref={animGroupRef} name={STATIC_BATCH_ROOT_NAME}>
        <MomentVisualModel
          style={style}
          unlocked={unlocked}
          alreadyRead={alreadyRead}
        />
      </group>

      {/* Soft ground highlight shimmer */}
      <mesh
        ref={haloRef} name={STATIC_BATCH_ROOT_NAME}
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
        <mesh ref={sparkleRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.55, 0]}>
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
    <StaticBatch
      batchKey={`${currentArea}|${timeOfDay}|${weatherMode}|${activeCustomMomentId}|${customMoments.map((m) => `${m.id}:${m.enabled}:${gardenSave.unlockedMemoryIds.includes(m.id)}:${isMomentOnCooldown(m, gardenSave, now)}`).join(',')}`}
      cellSizeM={12}
    >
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
    </StaticBatch>
  );
}
