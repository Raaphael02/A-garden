/* eslint-disable react-hooks/purity -- Cooldown visibility intentionally reads the wall clock (Date.now) on tick-driven re-renders. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  getSurpriseWorldPosition,
  isSurpriseOnCooldown,
  isSurpriseVisibleInWorld,
} from '../../progression/surprisesHelpers';
import { useGameStore } from '../../state/useGameStore';
import { StaticBatch } from '../StaticBatch';
import { STATIC_BATCH_ROOT_NAME } from '../staticBatch';
import type {
  SurpriseCategory,
  SurpriseRecord,
} from '../../storage/personalContentSchema';
import { createBrilliantCrystalGeometry } from '../organicGeometries';
import {
  createRockClusterGeometry,
  createRockMaterial,
} from '../rockGeometries';
import { CrystalMaterial, PropMaterial } from './PropMaterials';

function SurpriseVisualModel({
  category,
  alreadyDiscovered,
}: {
  category: SurpriseCategory | undefined;
  alreadyDiscovered: boolean;
}) {
  const glowIntensity = alreadyDiscovered ? 0.25 : 0.95;
  const sproutCrystalGeo = useMemo(() => createBrilliantCrystalGeometry(0.055, 0.14), []);
  const prismCrystalGeo = useMemo(() => createBrilliantCrystalGeometry(0.095, 0.24), []);
  const mossyBaseGeo = useMemo(
    () =>
      createRockClusterGeometry(6, 0.19, 3, {
        kind: 'limestone',
        mossAmount: 1,
      }),
    [],
  );
  const mossyBaseMat = useMemo(
    () => createRockMaterial('limestone', { color: '#9aa294' }),
    [],
  );

  useEffect(() => {
    return () => {
      sproutCrystalGeo.dispose();
      prismCrystalGeo.dispose();
      mossyBaseGeo.dispose();
      mossyBaseMat.dispose();
    };
  }, [sproutCrystalGeo, prismCrystalGeo, mossyBaseGeo, mossyBaseMat]);

  switch (category) {
    case 'plant':
      return (
        <group position={[0, 0.14, 0]}>
          {/* Woven seed pouch body */}
          <mesh castShadow receiveShadow>
            <cylinderGeometry args={[0.1, 0.13, 0.22, 14]} />
            <PropMaterial surface="fabric" color="#b99364" roughness={0.9} cylinderM={{ radius: 0.12, height: 0.22 }} />
          </mesh>
          {/* Tied ribbon collar */}
          <mesh position={[0, 0.11, 0]} castShadow>
            <cylinderGeometry args={[0.068, 0.088, 0.04, 14]} />
            <PropMaterial surface="fabric" color="#4b7b56" roughness={0.8} cylinderM={{ radius: 0.08, height: 0.05 }} />
          </mesh>
          {/* Frilled pouch top */}
          <mesh position={[0, 0.15, 0]} castShadow>
            <coneGeometry args={[0.09, 0.08, 12]} />
            <PropMaterial surface="fabric" color="#c8a578" roughness={0.88} sizeM={[0.2, 0.15]} />
          </mesh>
          {/* Glowing golden sprout crystal emblem */}
          <mesh position={[0, 0.24, 0]} geometry={sproutCrystalGeo}>
            <CrystalMaterial color="#9be084" glow={glowIntensity * 0.55} />
          </mesh>
        </group>
      );

    case 'secret-place':
      return (
        <group position={[0, 0.12, 0]}>
          {/* Mossy base stone */}
          <mesh
            geometry={mossyBaseGeo}
            material={mossyBaseMat}
            scale={[1.15, 0.65, 1.05]}
            castShadow
            receiveShadow
          />
          {/* Brass star pedestal */}
          <mesh position={[0, 0.12, 0]} castShadow>
            <cylinderGeometry args={[0.06, 0.08, 0.04, 12]} />
            <PropMaterial surface="brass" color="#b48a46" roughness={0.38} cylinderM={{ radius: 0.07, height: 0.05 }} />
          </mesh>
          {/* Hovering brilliant prism crystal */}
          <mesh position={[0, 0.27, 0]} geometry={prismCrystalGeo}>
            <CrystalMaterial color="#f3d88e" glow={glowIntensity * 0.55} />
          </mesh>
        </group>
      );

    case 'situational':
      return (
        <group position={[0, 0.15, 0]}>
          {/* Resting stone disc */}
          <mesh position={[0, -0.09, 0]} receiveShadow>
            <cylinderGeometry args={[0.17, 0.19, 0.06, 14]} />
            <PropMaterial surface="stone" color="#8d9189" roughness={0.92} cylinderM={{ radius: 0.18, height: 0.07 }} weathering={0.5} />
          </mesh>
          {/* Brass chime keepsake */}
          <mesh castShadow>
            <cylinderGeometry args={[0.085, 0.085, 0.04, 16]} />
            <PropMaterial surface="brass" color="#cca252" roughness={0.32} cylinderM={{ radius: 0.085, height: 0.05 }} />
          </mesh>
          <mesh position={[0, 0.05, 0]}>
            <sphereGeometry args={[0.052, 12, 12]} />
            <PropMaterial
              surface="crystal"
              color="#fff1c4"
              emissive="#ffdf8a"
              emissiveIntensity={glowIntensity * 0.55}
              glowKind="crystal"
              roughness={0.2}
            />
          </mesh>
        </group>
      );

    case 'message':
    default:
      return (
        <group position={[0, 0.14, 0]} rotation={[0.08, 0.25, 0]}>
          {/* Linen-wrapped keepsake parcel */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[0.26, 0.06, 0.19]} />
            <PropMaterial surface="fabric" color="#faf2df" roughness={0.85} sizeM={[0.3, 0.2]} />
          </mesh>
          {/* Ribbon bands */}
          <mesh position={[0, 0.004, 0]}>
            <boxGeometry args={[0.27, 0.064, 0.032]} />
            <PropMaterial surface="fabric" color="#c97064" roughness={0.75} sizeM={[0.3, 0.1]} />
          </mesh>
          <mesh position={[0, 0.004, 0]}>
            <boxGeometry args={[0.032, 0.064, 0.2]} />
            <PropMaterial surface="fabric" color="#c97064" roughness={0.75} sizeM={[0.3, 0.1]} />
          </mesh>
          {/* Golden seal */}
          <mesh position={[0, 0.045, 0]}>
            <cylinderGeometry args={[0.03, 0.03, 0.014, 12]} />
            <PropMaterial
              surface="gold"
              color="#e6be6a"
              emissive="#ffe296"
              emissiveIntensity={glowIntensity * 0.45}
              glowKind="star-ornament"
              roughness={0.3}
              sizeM={[0.08, 0.08]}
            />
          </mesh>
        </group>
      );
  }
}

function SurpriseSpotNode({
  surprise,
  position,
  alreadyDiscovered,
  onOpen,
}: {
  surprise: SurpriseRecord;
  position: [number, number, number];
  alreadyDiscovered: boolean;
  onOpen: (id: string) => void;
}) {
  const floatRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const moteARef = useRef<THREE.Mesh>(null);
  const moteBRef = useRef<THREE.Mesh>(null);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    if (floatRef.current) {
      floatRef.current.position.y = Math.sin(t * 1.9 + position[0]) * 0.03;
      floatRef.current.rotation.y += delta * (alreadyDiscovered ? 0.15 : 0.42);
    }
    if (ringRef.current) {
      const pulse = 1 + Math.sin(t * 2.2) * 0.08;
      ringRef.current.scale.set(pulse, pulse, 1);
    }
    if (!alreadyDiscovered) {
      if (moteARef.current) {
        const p = (t * 0.45) % 1;
        moteARef.current.position.set(
          Math.cos(t * 1.4) * 0.12,
          0.35 + p * 0.55,
          Math.sin(t * 1.4) * 0.12,
        );
        moteARef.current.scale.setScalar(1 - Math.abs(p - 0.5) * 1.4);
      }
      if (moteBRef.current) {
        const p = (t * 0.45 + 0.5) % 1;
        moteBRef.current.position.set(
          Math.cos(t * 1.4 + Math.PI) * 0.12,
          0.35 + p * 0.55,
          Math.sin(t * 1.4 + Math.PI) * 0.12,
        );
        moteBRef.current.scale.setScalar(1 - Math.abs(p - 0.5) * 1.4);
      }
    }
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    onOpen(surprise.id);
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
      {/* Subtle golden ground shimmer ring */}
      <mesh
        ref={ringRef} name={STATIC_BATCH_ROOT_NAME}
        position={[0, 0.02, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <ringGeometry args={[0.24, 0.31, 24]} />
        <meshBasicMaterial
          color={alreadyDiscovered ? '#b7c7b0' : '#f2ce72'}
          transparent
          opacity={alreadyDiscovered ? 0.3 : 0.65}
          side={THREE.DoubleSide}
        />
      </mesh>

      <group ref={floatRef} name={STATIC_BATCH_ROOT_NAME}>
        <SurpriseVisualModel
          category={surprise.category}
          alreadyDiscovered={alreadyDiscovered}
        />
      </group>

      {!alreadyDiscovered && (
        <>
          <mesh ref={moteARef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.5, 0]}>
            <sphereGeometry args={[0.025, 6, 6]} />
            <meshBasicMaterial color="#fff0a8" transparent opacity={0.85} />
          </mesh>
          <mesh ref={moteBRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.7, 0]}>
            <sphereGeometry args={[0.02, 6, 6]} />
            <meshBasicMaterial color="#ffd982" transparent opacity={0.75} />
          </mesh>
        </>
      )}
    </group>
  );
}

export function SurprisesLayer() {
  const currentArea = useGameStore((state) => state.currentArea);
  const timeOfDay = useGameStore((state) => state.timeOfDay);
  const weatherMode = useGameStore((state) => state.weatherMode);
  const gardenSave = useGameStore((state) => state.gardenSave);
  const surprises = useGameStore((state) => state.personalContent.surprises);
  const customMoments = useGameStore(
    (state) => state.personalContent.customMoments,
  );
  const openSurprise = useGameStore((state) => state.openSurprise);

  const hasRepeatableCooldownInArea = useMemo(
    () =>
      surprises.some(
        (s) =>
          s.enabled &&
          (s.areaId ?? 'first-meadow') === currentArea &&
          s.repeatable &&
          (s.cooldownSec ?? 0) > 0,
      ),
    [surprises, currentArea],
  );

  const [cooldownTick, setCooldownTick] = useState(0);
  useEffect(() => {
    if (!hasRepeatableCooldownInArea) return;
    const id = window.setInterval(() => {
      setCooldownTick((n) => n + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [hasRepeatableCooldownInArea]);

  const visibleEntries = useMemo(() => {
    const now = cooldownTick >= 0 ? Date.now() : Date.now();
    const ctx = { currentArea, gardenSave, timeOfDay, weatherMode, now };
    return surprises
      .filter((s) => isSurpriseVisibleInWorld(s, ctx))
      .map((s) => {
        const triggered =
          gardenSave.triggeredSurpriseIds?.includes(s.id) ?? false;
        const onCooldown =
          triggered && s.repeatable && isSurpriseOnCooldown(s, gardenSave, now);
        const readyToRepeat =
          triggered &&
          s.repeatable &&
          !isSurpriseOnCooldown(s, gardenSave, now);
        return {
          surprise: s,
          position: getSurpriseWorldPosition(s, surprises, customMoments),
          alreadyDiscovered: triggered && (!readyToRepeat || onCooldown),
        };
      });
  }, [
    surprises,
    customMoments,
    currentArea,
    gardenSave,
    timeOfDay,
    weatherMode,
    cooldownTick,
  ]);

  if (visibleEntries.length === 0) return null;

  return (
    <StaticBatch
      batchKey={visibleEntries
        .map(
          (e) =>
            `${e.surprise.id}:${e.alreadyDiscovered}:${e.position.join(',')}`,
        )
        .join('|')}
      cellSizeM={12}
    >
      {visibleEntries.map((entry) => (
        <SurpriseSpotNode
          key={entry.surprise.id}
          surprise={entry.surprise}
          position={entry.position}
          alreadyDiscovered={entry.alreadyDiscovered}
          onOpen={(id) => openSurprise(id, false)}
        />
      ))}
    </StaticBatch>
  );
}
