/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects/materials are created once (useMemo/refs) and mutated imperatively in useFrame. */
import { CrystalMaterial, PropMaterial } from './props/PropMaterials';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { characterMotionState } from '../character/characterState';
import { useGameStore } from '../state/useGameStore';
import type { AreaId } from '../storage/saveSchema';
import {
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
} from './atmosphereCatalog';
import { getSoftGlowHaloTexture } from './organicGeometries';
import {
  creatureIndividualTint,
  creatureSurfaceProps,
} from './creatureTextures';
import {
  applyImpulse,
  createPhysicsBody,
  stepFloatingBody,
  stepRollingBody,
} from './physicsObjects';
import {
  DREAM_CENTER,
  NATURE_SPIRITS,
  createNatureSpiritState,
  getDistortedDelta,
  getDreamState,
  getNatureSpiritActivity,
  getUnderwaterImmersion,
  getUnderwaterQuality,
  setSharedUnderwaterImmersion,
  stepNatureSpirit,
  type NatureSpiritSpecies,
} from './specialContents';
import {
  getAreaStaticCircleColliders,
  getAreaStaticObbColliders,
} from './worldCollision';
import {
  POND_CENTER,
  POND_RADIUS_X,
  POND_RADIUS_Z,
  getAreaHeight,
  getNormalizedPondDistance,
  getPondWaterY,
} from './terrainMath';

/**
 * Darstellung der besonderen Inhalte (Paket D). Alle Verhaltens-/
 * Zustandslogik ist pure Logik in specialContents.ts /
 * physicsObjects.ts; hier wird nur gerendert und pro Frame ein
 * günstiger Schritt für wenige Objekte ausgeführt. Der Layer wird
 * in GardenCanvas im gebietsspezifischen Fragment gemountet und
 * unmountet beim Gebietswechsel vollständig.
 */

/* ---------------- Geisterhafte Naturwesen ---------------- */

const SPIRIT_HOMES: Record<string, { x: number; z: number; radius: number }> = {
  'dew-fox:secret-grove': { x: -1.5, z: -4.5, radius: 6 },
  'dew-fox:memory-forest': { x: -4, z: -2, radius: 6.5 },
  'moss-sprite:memory-forest': { x: 3.5, z: 3, radius: 5.5 },
  'moss-sprite:whispering-brook': { x: -4.5, z: 3.2, radius: 5.5 },
  'star-moth:star-garden': { x: 3, z: -3, radius: 6 },
  'star-moth:evening-field': { x: 0, z: -4.5, radius: 6.5 },
};

function NatureSpiritMesh({
  species,
  areaId,
}: {
  species: NatureSpiritSpecies;
  areaId: AreaId;
}) {
  const home = SPIRIT_HOMES[`${species.id}:${areaId}`] ?? { x: 0, z: 0, radius: 6 };
  const groupRef = useRef<THREE.Group>(null);
  const wingRefs = useRef<Array<THREE.Group | null>>([]);
  const tailRef = useRef<THREE.Group>(null);
  const fadeRef = useRef(0);
  const stateRef = useRef(
    createNatureSpiritState(species.id, home.x, home.z, home.x * 1.7 + home.z),
  );
  const haloTex = useMemo(() => getSoftGlowHaloTexture(), []);
  const bodyMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        // Weiche Fell-/Moosmottlung mit Lichtpunkten statt glatter
        // Leuchtkugel; Emission bewusst dezent (Paket E).
        ...creatureSurfaceProps('spirit', 3, 2),
        color: species.color,
        emissive: species.glowColor,
        emissiveIntensity: 0.38,
        transparent: true,
        opacity: 0,
        clearcoat: 0.35,
        clearcoatRoughness: 0.5,
        sheen: 0.55,
        sheenRoughness: 0.7,
        sheenColor: new THREE.Color(species.glowColor),
        iridescence: 0.28,
        iridescenceIOR: 1.3,
        depthWrite: false,
      }),
    [species],
  );
  const eyeMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#22303a',
        roughness: 0.3,
        transparent: true,
        opacity: 0,
      }),
    [],
  );

  useEffect(
    () => () => {
      bodyMaterial.dispose();
      eyeMaterial.dispose();
    },
    [bodyMaterial, eyeMaterial],
  );

  useFrame(({ clock }, rawDelta) => {
    const group = groupRef.current;
    if (!group) return;
    const delta = Math.min(rawDelta, 0.08);
    const state = useGameStore.getState();
    const modes = getEffectiveAtmosphereModes(state, getAtmosphereElapsedSec());
    const indoors = state.playerInsideGardenHouse;
    const target = indoors
      ? 0
      : getNatureSpiritActivity(
          species,
          areaId,
          modes.resolvedTimeOfDay,
          modes.resolvedWeather,
        );
    fadeRef.current = THREE.MathUtils.damp(fadeRef.current, target, 1.4, delta);
    const fade = fadeRef.current;
    group.visible = fade > 0.03;
    if (!group.visible) return;

    const spirit = stateRef.current;
    stepNatureSpirit(spirit, species, {
      deltaSec: delta,
      elapsedSec: clock.getElapsedTime(),
      playerX: characterMotionState.x,
      playerZ: characterMotionState.z,
      playerSpeed: characterMotionState.horizontalSpeed,
      homeX: home.x,
      homeZ: home.z,
      homeRadius: home.radius,
    });
    const t = clock.getElapsedTime();
    const playBounce = spirit.mood === 'play' ? Math.abs(Math.sin(t * 5.2)) * 0.14 : 0;
    const groundY = getAreaHeight(areaId, spirit.x, spirit.z);
    group.position.set(
      spirit.x,
      groundY + species.hoverHeight + Math.sin(t * 2.1 + spirit.phase) * 0.07 + playBounce,
      spirit.z,
    );
    group.rotation.y = spirit.yaw;
    group.scale.setScalar(species.scale * (0.55 + fade * 0.45));
    bodyMaterial.opacity = fade * 0.82;
    bodyMaterial.emissiveIntensity = 0.22 + fade * 0.34;
    eyeMaterial.opacity = fade;
    wingRefs.current.forEach((wing, i) => {
      if (wing) wing.rotation.z = (i === 0 ? 1 : -1) * (0.25 + Math.sin(t * 9) * 0.45);
    });
    if (tailRef.current) {
      tailRef.current.rotation.y = Math.sin(t * 3.4 + spirit.phase) * 0.4;
    }
  });

  return (
    <group
      ref={groupRef}
      visible={false}
      onClick={(e) => {
        if (e.delta > 6) return;
        e.stopPropagation();
        useGameStore
          .getState()
          .setActionFeedback(
            `Ein ${species.name} schwebt neugierig um dich – bleib ruhig stehen, dann spielt er mit dir.`,
          );
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      <sprite scale={[1.15, 1.15, 1]}>
        <spriteMaterial
          map={haloTex}
          color={species.glowColor}
          transparent
          opacity={0.4}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </sprite>
      {/* Körper + Kopf */}
      <mesh material={bodyMaterial} scale={[0.92, 0.85, 1.15]}>
        <sphereGeometry args={[0.21, 18, 14]} />
      </mesh>
      <mesh material={bodyMaterial} position={[0, 0.16, 0.17]}>
        <sphereGeometry args={[0.155, 18, 14]} />
      </mesh>
      {/* Schnauze */}
      <mesh material={bodyMaterial} position={[0, 0.1, 0.3]} scale={[0.7, 0.55, 0.9]}>
        <sphereGeometry args={[0.09, 14, 10]} />
      </mesh>
      {/* Ohren / Fühler */}
      {[-1, 1].map((side) => (
        <mesh
          key={side}
          material={bodyMaterial}
          position={[side * 0.09, 0.34, 0.13]}
          rotation={[0, 0, side * -0.28]}
        >
          <coneGeometry args={[0.05, 0.19, 10]} />
        </mesh>
      ))}
      {/* Augen */}
      {[-1, 1].map((side) => (
        <mesh key={side} material={eyeMaterial} position={[side * 0.065, 0.19, 0.3]}>
          <sphereGeometry args={[0.026, 10, 8]} />
        </mesh>
      ))}
      {/* Schweif */}
      <group ref={tailRef} position={[0, 0.05, -0.2]}>
        <mesh material={bodyMaterial} position={[0, 0.06, -0.16]} rotation={[1.15, 0, 0]}>
          <capsuleGeometry args={[0.07, 0.24, 6, 12]} />
        </mesh>
      </group>
      {/* Flügel (Sternenfalter) bzw. Blattflügel (Mooswichtel) */}
      {species.id !== 'dew-fox' &&
        [-1, 1].map((side, i) => (
          <group
            key={side}
            ref={(el) => {
              wingRefs.current[i] = el;
            }}
            position={[side * 0.12, 0.16, -0.02]}
          >
            <mesh
              material={bodyMaterial}
              position={[side * 0.2, 0.05, 0]}
              scale={[1.5, 0.14, 0.85]}
            >
              <sphereGeometry args={[0.16, 14, 10]} />
            </mesh>
          </group>
        ))}
      {/* Pfötchen */}
      {[-1, 1].map((side) => (
        <mesh key={side} material={bodyMaterial} position={[side * 0.11, -0.19, 0.1]}>
          <sphereGeometry args={[0.06, 10, 8]} />
        </mesh>
      ))}
    </group>
  );
}

function NatureSpirits({ areaId }: { areaId: AreaId }) {
  const species = NATURE_SPIRITS.filter((s) => s.areaIds.includes(areaId));
  if (species.length === 0) return null;
  return (
    <group>
      {species.map((s) => (
        <NatureSpiritMesh key={s.id} species={s} areaId={areaId} />
      ))}
    </group>
  );
}

/* ---------------- Traumzustand der Quelllichtung ---------------- */

function DreamGrove({ highQuality }: { highQuality: boolean }) {
  const groupRef = useRef<THREE.Group>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const ringRefs = useRef<Array<THREE.Mesh | null>>([]);
  const orbRefs = useRef<Array<THREE.Mesh | null>>([]);
  const particleCount = highQuality ? 110 : 40;

  const particleGeometry = useMemo(() => {
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const a = (i / particleCount) * Math.PI * 2 + Math.sin(i * 12.9898) * 0.7;
      const r = 0.6 + ((i * 37) % 53) / 53 * 5.6;
      const x = DREAM_CENTER.x + Math.cos(a) * r;
      const z = DREAM_CENTER.z + Math.sin(a) * r;
      positions[i * 3] = x;
      positions[i * 3 + 1] =
        getAreaHeight('secret-grove', x, z) + 0.35 + ((i * 29) % 41) / 41 * 2.1;
      positions[i * 3 + 2] = z;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geometry;
  }, [particleCount]);
  const particleMaterial = useMemo(
    () =>
      new THREE.PointsMaterial({
        color: '#c9b8ff',
        size: 0.075,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      }),
    [],
  );
  const ringMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#a8e6ff',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );
  const orbMaterial = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#e6dcff',
        emissive: '#9d7bff',
        emissiveIntensity: 0,
        roughness: 0.2,
        transparent: true,
        opacity: 0,
        clearcoat: 0.8,
        depthWrite: false,
      }),
    [],
  );

  useEffect(
    () => () => {
      particleGeometry.dispose();
      particleMaterial.dispose();
      ringMaterial.dispose();
      orbMaterial.dispose();
    },
    [particleGeometry, particleMaterial, ringMaterial, orbMaterial],
  );

  useFrame(({ clock }) => {
    const group = groupRef.current;
    if (!group) return;
    const state = useGameStore.getState();
    const elapsed = getAtmosphereElapsedSec();
    const modes = getEffectiveAtmosphereModes(state, elapsed);
    const dream = getDreamState(
      elapsed,
      modes.resolvedTimeOfDay,
      modes.resolvedWeather,
    );
    const strength = dream.strength;
    group.visible = strength > 0.02;
    if (!group.visible) return;
    const t = clock.getElapsedTime();
    particleMaterial.opacity = strength * 0.85;
    particleMaterial.color.setHSL(0.72 + Math.sin(t * 0.23) * 0.08, 0.75, 0.78);
    ringMaterial.opacity = strength * 0.32;
    ringMaterial.color.setHSL(0.55 + Math.sin(t * 0.17 + 1) * 0.1, 0.8, 0.75);
    orbMaterial.opacity = strength * 0.9;
    orbMaterial.emissiveIntensity = strength * 0.65;
    if (lightRef.current) {
      lightRef.current.intensity = strength * 8;
      lightRef.current.color.setHSL(0.74 + Math.sin(t * 0.19) * 0.07, 0.7, 0.72);
    }
    ringRefs.current.forEach((ring, i) => {
      if (!ring) return;
      ring.rotation.z = t * (0.05 + i * 0.03) * (i % 2 === 0 ? 1 : -1);
      const s = 1 + Math.sin(t * 0.6 + i * 1.4) * 0.05;
      ring.scale.set(s, s, 1);
    });
    orbRefs.current.forEach((orb, i) => {
      if (!orb) return;
      const a = t * 0.24 + (i / 7) * Math.PI * 2;
      const x = DREAM_CENTER.x + Math.cos(a) * (1.6 + (i % 3) * 0.9);
      const z = DREAM_CENTER.z + Math.sin(a) * (1.6 + (i % 3) * 0.9);
      orb.position.set(
        x,
        getAreaHeight('secret-grove', x, z) + 1 + Math.sin(t * 0.9 + i * 1.7) * 0.3,
        z,
      );
    });
  });

  const centerY = getAreaHeight('secret-grove', DREAM_CENTER.x, DREAM_CENTER.z);
  return (
    <group ref={groupRef} visible={false}>
      <pointLight
        ref={lightRef}
        position={[DREAM_CENTER.x, centerY + 1.7, DREAM_CENTER.z]}
        distance={13}
        decay={2}
        intensity={0}
      />
      <points geometry={particleGeometry} material={particleMaterial} />
      {[1.5, 2.7, 4.1].map((radius, i) => (
        <mesh
          key={radius}
          ref={(el) => {
            ringRefs.current[i] = el;
          }}
          position={[DREAM_CENTER.x, centerY + 0.32 + i * 0.22, DREAM_CENTER.z]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={ringMaterial}
        >
          <ringGeometry args={[radius - 0.045, radius, 56]} />
        </mesh>
      ))}
      {Array.from({ length: 7 }, (_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            orbRefs.current[i] = el;
          }}
          material={orbMaterial}
        >
          <sphereGeometry args={[0.09 + (i % 3) * 0.03, 14, 10]} />
        </mesh>
      ))}
    </group>
  );
}

/* ---------------- Unterwasser-Zone des Teichs ---------------- */

function UnderwaterPond({ highQuality }: { highQuality: boolean }) {
  const quality = getUnderwaterQuality(highQuality);
  const immersionRef = useRef(0);
  const plantRefs = useRef<Array<THREE.Group | null>>([]);
  const fishRefs = useRef<Array<THREE.Group | null>>([]);
  const bubbleRef = useRef<THREE.Points>(null);

  const plants = useMemo(
    () =>
      Array.from({ length: quality.plantCount }, (_, i) => {
        const a = (i / quality.plantCount) * Math.PI * 2 + Math.sin(i * 7.3) * 0.35;
        const r = 0.38 + ((i * 31) % 47) / 47 * 0.48;
        const x = POND_CENTER.x + Math.cos(a) * POND_RADIUS_X * r;
        const z = POND_CENTER.z + Math.sin(a) * POND_RADIUS_Z * r;
        const y = getAreaHeight('first-meadow', x, z);
        return {
          x,
          z,
          y,
          // Spitzen bleiben unter der Wasserfläche (Unterwasserpflanzen).
          height: Math.min(
            0.34 + ((i * 17) % 29) / 29 * 0.3,
            Math.max(0.16, getPondWaterY() - y - 0.07),
          ),
          phase: i * 1.37,
          color: ['#3f7d5a', '#57936a', '#2f6b63', '#6aa873'][i % 4],
        };
      }),
    [quality.plantCount],
  );
  const fishes = useMemo(
    () =>
      Array.from({ length: quality.fishCount }, (_, i) => ({
        radiusX: 1 + (i % 3) * 0.55,
        radiusZ: 0.75 + (i % 3) * 0.4,
        speed: (i % 2 === 0 ? 1 : -1) * (0.22 + (i % 3) * 0.05),
        phase: i * 1.9,
        color: ['#d98a4b', '#b8c4c9', '#7d9b6a', '#e3b45c', '#9db8c4'][i % 5],
      })),
    [quality.fishCount],
  );
  const bubbleGeometry = useMemo(() => {
    const positions = new Float32Array(quality.bubbleCount * 3);
    for (let i = 0; i < quality.bubbleCount; i++) {
      const a = Math.sin(i * 12.9898) * Math.PI;
      const r = ((i * 41) % 61) / 61;
      positions[i * 3] = POND_CENTER.x + Math.cos(a) * POND_RADIUS_X * r * 0.85;
      positions[i * 3 + 1] = -0.5 + ((i * 23) % 37) / 37 * 0.42;
      positions[i * 3 + 2] = POND_CENTER.z + Math.sin(a) * POND_RADIUS_Z * r * 0.85;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return geometry;
  }, [quality.bubbleCount]);
  const bubbleMaterial = useMemo(
    () =>
      new THREE.PointsMaterial({
        color: '#dff6ff',
        size: 0.035,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    [],
  );
  const rayMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#bfeaff',
        transparent: true,
        opacity: 0,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      setSharedUnderwaterImmersion(0);
      bubbleGeometry.dispose();
      bubbleMaterial.dispose();
      rayMaterial.dispose();
    };
  }, [bubbleGeometry, bubbleMaterial, rayMaterial]);

  useFrame(({ camera, clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.08);
    const pondY = getPondWaterY();
    const target = getUnderwaterImmersion(
      getNormalizedPondDistance(camera.position.x, camera.position.z),
      camera.position.y - pondY,
    );
    immersionRef.current = THREE.MathUtils.damp(
      immersionRef.current,
      target,
      2.4,
      delta,
    );
    const immersion = immersionRef.current;
    setSharedUnderwaterImmersion(immersion);
    const t = clock.getElapsedTime();
    const state = useGameStore.getState();
    const modes = getEffectiveAtmosphereModes(state, getAtmosphereElapsedSec());
    const daylight =
      modes.resolvedTimeOfDay === 'night'
        ? 0.18
        : modes.resolvedTimeOfDay === 'golden'
          ? 0.55
          : 1;
    rayMaterial.opacity = immersion * daylight * 0.15;
    bubbleMaterial.opacity = immersion * 0.75;
    if (bubbleRef.current) {
      bubbleRef.current.position.y = (t * 0.09) % 0.34;
      bubbleRef.current.visible = immersion > 0.03;
    }
    plantRefs.current.forEach((plant, i) => {
      if (!plant) return;
      plant.rotation.z = Math.sin(t * 0.9 + plants[i].phase) * 0.09;
      plant.rotation.x = Math.cos(t * 0.7 + plants[i].phase) * 0.06;
    });
    fishRefs.current.forEach((fish, i) => {
      if (!fish) return;
      const cfg = fishes[i];
      const a = t * cfg.speed + cfg.phase;
      const x = POND_CENTER.x + Math.cos(a) * cfg.radiusX;
      const z = POND_CENTER.z + Math.sin(a) * cfg.radiusZ;
      fish.position.set(x, pondY - 0.24 + Math.sin(t * 1.3 + cfg.phase) * 0.03, z);
      fish.rotation.y = Math.atan2(
        -Math.sin(a) * cfg.radiusX * Math.sign(cfg.speed),
        Math.cos(a) * cfg.radiusZ * Math.sign(cfg.speed),
      );
    });
  });

  return (
    <group>
      {plants.map((plant, i) => (
        <group
          key={i}
          ref={(el) => {
            plantRefs.current[i] = el;
          }}
          position={[plant.x, plant.y, plant.z]}
        >
          {[-0.09, 0, 0.09].map((offset, blade) => (
            <mesh
              key={blade}
              position={[offset, plant.height / 2, offset * 0.6]}
              rotation={[offset * 1.6, 0, offset * 2.2]}
            >
              <coneGeometry args={[0.035, plant.height, 7]} />
              <meshStandardMaterial
                color={plant.color}
                roughness={0.65}
                transparent
                opacity={0.92}
              />
            </mesh>
          ))}
        </group>
      ))}
      {fishes.map((fish, i) => (
        <group
          key={i}
          ref={(el) => {
            fishRefs.current[i] = el;
          }}
        >
          <mesh scale={[0.55, 0.7, 1.5]}>
            <sphereGeometry args={[0.075, 14, 10]} />
            <meshPhysicalMaterial
              {...creatureSurfaceProps('scale', 4, 3)}
              color={creatureIndividualTint(fish.color, 300 + i)}
              roughness={0.8}
              metalness={0.15}
              iridescence={0.35}
              clearcoat={0.5}
              clearcoatRoughness={0.25}
            />
          </mesh>
          <mesh position={[0, 0, -0.14]} rotation={[Math.PI / 2, 0, 0]} scale={[0.35, 1, 1]}>
            <coneGeometry args={[0.07, 0.13, 8]} />
            <meshPhysicalMaterial
              {...creatureSurfaceProps('membrane', 2, 1)}
              color={creatureIndividualTint(fish.color, 300 + i)}
              transparent
              opacity={0.92}
              iridescence={0.3}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}
      {Array.from({ length: quality.lightRayCount }, (_, i) => {
        const x = POND_CENTER.x + (i - (quality.lightRayCount - 1) / 2) * 0.85;
        return (
          <mesh
            key={i}
            position={[x, getPondWaterY() - 0.42, POND_CENTER.z + (i % 2) * 0.7 - 0.35]}
            rotation={[0.12, 0, 0.34]}
            material={rayMaterial}
          >
            <cylinderGeometry args={[0.1, 0.42, 0.95, 12, 1, true]} />
          </mesh>
        );
      })}
      <points ref={bubbleRef} geometry={bubbleGeometry} material={bubbleMaterial} />
    </group>
  );
}

/* ---------------- Zeitverzerrung im Sternengarten ---------------- */

function TimeDistortion() {
  const groupRef = useRef<THREE.Group>(null);
  const shardRefs = useRef<Array<THREE.Mesh | null>>([]);
  const phaseRef = useRef(0);
  const ringMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#bcd8ff',
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      }),
    [],
  );

  useEffect(() => () => ringMaterial.dispose(), [ringMaterial]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.08);
    // Lokale Zeit akkumulieren: im Kern läuft sie mit 35 %.
    phaseRef.current += getDistortedDelta(delta, 'star-garden', 0, 0);
    const phase = phaseRef.current;
    if (groupRef.current) groupRef.current.rotation.y = phase * 0.22;
    const t = clock.getElapsedTime();
    shardRefs.current.forEach((shard, i) => {
      if (!shard) return;
      const a = phase * 0.5 + (i / 8) * Math.PI * 2;
      const radius = 2.1 + (i % 3) * 1.15;
      const x = Math.cos(a) * radius;
      const z = Math.sin(a) * radius;
      shard.position.set(
        x,
        getAreaHeight('star-garden', x, z) + 0.85 + Math.sin(phase * 1.4 + i) * 0.16,
        z,
      );
      shard.rotation.y = phase * 0.8 + i;
      shard.rotation.x = Math.sin(t * 0.1 + i) * 0.3;
    });
  });

  const centerY = getAreaHeight('star-garden', 0, 0);
  return (
    <group>
      <group ref={groupRef} position={[0, centerY + 0.14, 0]}>
        {[2.1, 3.25, 4.4].map((radius) => (
          <mesh
            key={radius}
            rotation={[-Math.PI / 2, 0, 0]}
            material={ringMaterial}
          >
            <ringGeometry args={[radius - 0.035, radius, 64]} />
          </mesh>
        ))}
      </group>
      {Array.from({ length: 8 }, (_, i) => (
        <mesh
          key={i}
          ref={(el) => {
            shardRefs.current[i] = el;
          }}
        >
          <octahedronGeometry args={[0.09, 0]} />
          <CrystalMaterial color="#d7e6ff" glow={0.5} />
        </mesh>
      ))}
    </group>
  );
}

/* ---------------- Physikalische Objekte ---------------- */

const ROLLING_BALL_RADIUS = 0.32;

/**
 * Ball-Collider aus derselben Registry wie die Figur (vorher nur ein
 * hartkodierter Kreis bei (9|8) – die Kugel rollte durch Bäume,
 * Bänke, Staffelei und Ruinenwände). OBBs werden als Kreis-Kette
 * entlang ihrer Längsachse angenähert; niedrige Kreise (< Ballhöhe)
 * darf die Kugel überrollen.
 */
const ROLLING_BALL_COLLIDERS = (() => {
  const colliders: Array<{ x: number; z: number; radius: number }> = [];
  for (const c of getAreaStaticCircleColliders('sunlit-glade')) {
    if ((c.height ?? 1) >= 0.4) {
      colliders.push({ x: c.x, z: c.z, radius: c.radius });
    }
  }
  for (const obb of getAreaStaticObbColliders('sunlit-glade')) {
    const steps = Math.max(1, Math.round(obb.halfWidth / Math.max(obb.halfDepth, 0.1)));
    for (let i = 0; i <= steps; i++) {
      const localX = -obb.halfWidth + (2 * obb.halfWidth * i) / steps;
      colliders.push({
        x: obb.x + localX * Math.cos(obb.rotY),
        z: obb.z - localX * Math.sin(obb.rotY),
        radius: obb.halfDepth,
      });
    }
  }
  return colliders;
})();

function RollingMossBall() {
  const meshRef = useRef<THREE.Group>(null);
  const bodyRef = useRef(
    createPhysicsBody(3.6, getAreaHeight('sunlit-glade', 3.6, 4.6) + ROLLING_BALL_RADIUS, 4.6),
  );

  useFrame((_, rawDelta) => {
    const body = bodyRef.current;
    const eps = 0.35;
    const gradX =
      (getAreaHeight('sunlit-glade', body.x + eps, body.z) -
        getAreaHeight('sunlit-glade', body.x - eps, body.z)) /
      (2 * eps);
    const gradZ =
      (getAreaHeight('sunlit-glade', body.x, body.z + eps) -
        getAreaHeight('sunlit-glade', body.x, body.z - eps)) /
      (2 * eps);
    stepRollingBody(body, {
      deltaSec: Math.min(rawDelta, 0.05),
      radius: ROLLING_BALL_RADIUS,
      groundY: getAreaHeight('sunlit-glade', body.x, body.z),
      slopeAccelX: THREE.MathUtils.clamp(-gradX * 5.2, -2.4, 2.4),
      slopeAccelZ: THREE.MathUtils.clamp(-gradZ * 5.2, -2.4, 2.4),
      colliders: ROLLING_BALL_COLLIDERS,
      bounds: { x: 1.5, z: 2.5, radius: 11.5 },
    });
    const mesh = meshRef.current;
    if (mesh) {
      mesh.position.set(body.x, body.y, body.z);
      mesh.rotation.order = 'YXZ';
      mesh.rotation.y = body.yaw;
      mesh.rotation.x = body.rollAngle;
    }
  });

  return (
    <group
      ref={meshRef}
      onClick={(e) => {
        if (e.delta > 6) return;
        e.stopPropagation();
        const body = bodyRef.current;
        const dx = body.x - characterMotionState.x;
        const dz = body.z - characterMotionState.z;
        const dist = Math.hypot(dx, dz) || 1;
        applyImpulse(body, (dx / dist) * 2.4, 0.85, (dz / dist) * 2.4);
        useGameStore
          .getState()
          .setActionFeedback('Die Mooskugel rollt los – Trägheit und Hang bestimmen ihren Weg.');
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      <mesh castShadow receiveShadow>
        <sphereGeometry args={[ROLLING_BALL_RADIUS, 22, 16]} />
        <PropMaterial surface="moss" color="#6f9a58" roughness={0.95} sizeM={[0.65, 0.65]} />
      </mesh>
      {[0, Math.PI / 2].map((rot) => (
        <mesh key={rot} rotation={[rot, 0, 0]}>
          <torusGeometry args={[ROLLING_BALL_RADIUS * 0.99, 0.028, 8, 28]} />
          <PropMaterial surface="rope" color="#8a6a44" roughness={0.9} sizeM={[0.6, 0.15]} />
        </mesh>
      ))}
      <mesh position={[0, ROLLING_BALL_RADIUS * 0.92, 0]} scale={[1, 0.5, 1]}>
        <sphereGeometry args={[0.09, 12, 8]} />
        <PropMaterial surface="moss" color="#a8c686" roughness={0.92} sizeM={[0.25, 0.25]} />
      </mesh>
    </group>
  );
}

const FLOATING_RADIUS = 0.2;

function FloatingCork() {
  const meshRef = useRef<THREE.Group>(null);
  const bodyRef = useRef(
    createPhysicsBody(POND_CENTER.x - 1.1, getPondWaterY() + 0.09, POND_CENTER.z + 0.8),
  );

  useFrame(({ clock }, rawDelta) => {
    const body = bodyRef.current;
    const t = clock.getElapsedTime();
    stepFloatingBody(body, {
      deltaSec: Math.min(rawDelta, 0.05),
      radius: FLOATING_RADIUS,
      waterY: getPondWaterY(),
      draftRatio: 0.55,
      // Langsame Kreisdrift im Teich.
      currentX: -(body.z - POND_CENTER.z) * 0.022,
      currentZ: (body.x - POND_CENTER.x) * 0.022,
      bounds: { x: POND_CENTER.x, z: POND_CENTER.z, radius: 2.35 },
    });
    const mesh = meshRef.current;
    if (mesh) {
      mesh.position.set(body.x, body.y, body.z);
      mesh.rotation.y = body.yaw + Math.sin(t * 0.4) * 0.12;
      mesh.rotation.z = Math.sin(t * 1.15) * 0.07 + body.rollAngle * 0.15;
      mesh.rotation.x = Math.cos(t * 0.95) * 0.06;
    }
  });

  return (
    <group
      ref={meshRef}
      onClick={(e) => {
        if (e.delta > 6) return;
        e.stopPropagation();
        const body = bodyRef.current;
        const dx = body.x - characterMotionState.x;
        const dz = body.z - characterMotionState.z;
        const dist = Math.hypot(dx, dz) || 1;
        applyImpulse(body, (dx / dist) * 0.85, -0.55, (dz / dist) * 0.85);
        useGameStore
          .getState()
          .setActionFeedback('Der Korken taucht kurz unter und schaukelt sich wieder ein.');
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      <mesh castShadow scale={[1, 0.82, 1]}>
        <sphereGeometry args={[FLOATING_RADIUS, 18, 14]} />
        <PropMaterial surface="wood-weathered" color="#c8a06a" roughness={0.88} sizeM={[0.4, 0.4]} />
      </mesh>
      <mesh position={[0, 0.17, 0]} rotation={[0.25, 0.4, 0.15]} scale={[1, 0.28, 0.62]}>
        <sphereGeometry args={[0.13, 14, 10]} />
        <PropMaterial surface="foliage" color="#7fae62" roughness={0.82} sizeM={[0.3, 0.3]} />
      </mesh>
    </group>
  );
}

/* ---------------- Layer ---------------- */

export function SpecialContentsLayer({ areaId }: { areaId: AreaId }) {
  const highQuality = useGameStore((state) => state.highQuality);
  return (
    <group>
      <NatureSpirits areaId={areaId} />
      {areaId === 'secret-grove' && <DreamGrove highQuality={highQuality} />}
      {areaId === 'first-meadow' && (
        <>
          <UnderwaterPond highQuality={highQuality} />
          <FloatingCork />
        </>
      )}
      {areaId === 'star-garden' && <TimeDistortion />}
      {areaId === 'sunlit-glade' && <RollingMossBall />}
    </group>
  );
}
