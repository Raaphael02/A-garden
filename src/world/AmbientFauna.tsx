import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { playOwlHootSound } from '../audio/gentleSounds';
import { characterMotionState } from '../character/characterState';
import { useGameStore } from '../state/useGameStore';
import type { PlantInstanceRecord } from '../storage/saveSchema';
import {
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
} from './atmosphereCatalog';
import { getAreaHeight } from './terrainMath';
import {
  getBatActivity,
  getBeeActivity,
  getOwlActivity,
  getSnailActivity,
  stepGroundWetness,
} from './wildlifeActivity';

/**
 * Zusätzliche Ambient-Fauna, die Texte/Statuen bisher nur versprachen:
 * Bienen/Hummeln an Blüten (Lavendeltext), eine nachts aktive Eule mit
 * Ruf (statt nur Moos-Statue), Fledermäuse in der Dämmerung und
 * Schnecken auf feuchtem Boden nach Regen. Aktivität kommt zentral aus
 * `wildlifeActivity`; alle Tiere sind kleine Gruppen ohne Schatten,
 * Updates laufen nur bei sichtbarer Aktivität.
 */

const BEE_COUNT = 6;
const BAT_COUNT = 5;
const SNAIL_COUNT = 4;

const BEE_CONFIGS = Array.from({ length: BEE_COUNT }, (_, i) => ({
  phase: i * 1.13,
  radius: 0.35 + (i % 3) * 0.16,
  speed: 1.5 + (i % 4) * 0.22,
  bumble: i >= BEE_COUNT - 2,
}));

const BAT_CONFIGS = Array.from({ length: BAT_COUNT }, (_, i) => ({
  phase: i * 1.71,
  radius: 3.2 + (i % 3) * 1.5,
  speed: 0.55 + (i % 3) * 0.14,
  height: 2.6 + (i % 4) * 0.55,
}));

const SNAIL_CONFIGS = Array.from({ length: SNAIL_COUNT }, (_, i) => ({
  phase: i * 1.93,
  centerX: [-2.6, 1.8, -0.8, 3.4][i],
  centerZ: [2.2, -1.6, 4.6, 1.2][i],
  radius: 0.7 + (i % 3) * 0.35,
  shellColor: ['#b98a5e', '#a4714f', '#c49a6b', '#9c7a56'][i],
}));

const FALLBACK_FLOWER_SPOTS: Array<[number, number]> = [
  [-1.8, 1.5],
  [1.3, 1.4],
  [-2.7, -2.3],
  [3.2, 0.2],
  [-4.1, 0.5],
  [0.2, -0.6],
];

export function AmbientFauna() {
  const beeRefs = useRef<Array<THREE.Group | null>>([]);
  const beeWingRefs = useRef<Array<THREE.Group | null>>([]);
  const batRefs = useRef<Array<THREE.Group | null>>([]);
  const batWingRefs = useRef<Array<THREE.Group | null>>([]);
  const snailRefs = useRef<Array<THREE.Group | null>>([]);
  const owlRef = useRef<THREE.Group | null>(null);
  const owlWingRefs = useRef<Array<THREE.Group | null>>([]);
  const beeFadeRef = useRef(0);
  const batFadeRef = useRef(0);
  const owlFadeRef = useRef(0);
  const wetnessRef = useRef(0);
  const owlCallTimerRef = useRef(9);
  // Bienen-Anker (blühende Pflanzen des Gebiets, Lavendel bevorzugt)
  // ändern sich nur mit dem Pflanzen-Array; Store-Updates sind
  // immutabel, daher ist die Array-Referenz ein exakter Cache-Schlüssel
  // statt zwei filter()-Allokationen pro Frame.
  const beeAnchorCacheRef = useRef<{
    plants: PlantInstanceRecord[];
    areaId: string;
    anchors: PlantInstanceRecord[];
  } | null>(null);

  const beeBodyGeo = useMemo(() => {
    const geo = new THREE.SphereGeometry(0.032, 10, 8);
    geo.scale(0.85, 0.8, 1.25);
    return geo;
  }, []);
  const beeStripeGeo = useMemo(() => {
    const geo = new THREE.TorusGeometry(0.026, 0.008, 6, 12);
    return geo;
  }, []);
  const wingGeo = useMemo(() => {
    const geo = new THREE.SphereGeometry(0.03, 8, 6);
    geo.scale(1.5, 0.12, 0.7);
    return geo;
  }, []);
  const batWingGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.quadraticCurveTo(0.14, 0.07, 0.26, 0.02);
    shape.quadraticCurveTo(0.19, -0.03, 0.13, -0.015);
    shape.quadraticCurveTo(0.07, -0.05, 0, -0.03);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape, 6);
    geo.rotateX(-Math.PI / 2);
    return geo;
  }, []);
  const snailShellGeo = useMemo(() => {
    const geo = new THREE.SphereGeometry(0.055, 12, 10);
    geo.scale(1, 0.9, 1);
    return geo;
  }, []);

  useEffect(() => {
    return () => {
      beeBodyGeo.dispose();
      beeStripeGeo.dispose();
      wingGeo.dispose();
      batWingGeo.dispose();
      snailShellGeo.dispose();
    };
  }, [beeBodyGeo, beeStripeGeo, wingGeo, batWingGeo, snailShellGeo]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.08);
    const t = clock.getElapsedTime();
    const state = useGameStore.getState();
    const areaId = state.currentArea;
    const { resolvedTimeOfDay, resolvedWeather } =
      getEffectiveAtmosphereModes(state, getAtmosphereElapsedSec());
    const indoors =
      areaId === 'greenhouse' || state.playerInsideGardenHouse;

    wetnessRef.current = stepGroundWetness(
      wetnessRef.current,
      resolvedWeather,
      delta,
    );

    // --- Bienen/Hummeln an Blüten (Lavendel bevorzugt) ---
    beeFadeRef.current = THREE.MathUtils.damp(
      beeFadeRef.current,
      indoors ? 0 : getBeeActivity(resolvedTimeOfDay, resolvedWeather),
      2.2,
      delta,
    );
    const beeFade = beeFadeRef.current;
    if (beeFade > 0.02) {
      const plants = state.gardenSave.plants;
      let anchorCache = beeAnchorCacheRef.current;
      if (
        !anchorCache ||
        anchorCache.plants !== plants ||
        anchorCache.areaId !== areaId
      ) {
        const areaPlants = plants.filter(
          (p) => p.areaId === areaId && p.growthProgress > 0.55,
        );
        const lavender = areaPlants.filter(
          (p) =>
            p.speciesId === 'forest-lavender' ||
            p.speciesId === 'lavender-haze',
        );
        anchorCache = {
          plants,
          areaId,
          anchors: lavender.length > 0 ? lavender : areaPlants,
        };
        beeAnchorCacheRef.current = anchorCache;
      }
      const anchors = anchorCache.anchors;
      for (let i = 0; i < BEE_COUNT; i++) {
        const group = beeRefs.current[i];
        if (!group) continue;
        const cfg = BEE_CONFIGS[i];
        const anchor =
          anchors.length > 0 ? anchors[i % anchors.length] : null;
        const [ax, az] = anchor
          ? [anchor.position[0], anchor.position[2]]
          : FALLBACK_FLOWER_SPOTS[i % FALLBACK_FLOWER_SPOTS.length];
        const a = t * cfg.speed + cfg.phase;
        const x = ax + Math.cos(a) * cfg.radius;
        const z = az + Math.sin(a * 1.3) * cfg.radius * 0.8;
        const y =
          getAreaHeight(areaId, ax, az) +
          0.62 +
          Math.sin(t * 3.1 + cfg.phase) * 0.09;
        group.visible = true;
        group.position.set(x, y, z);
        group.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a * 1.3));
        group.scale.setScalar((cfg.bumble ? 1.55 : 1) * beeFade);
        const wings = beeWingRefs.current[i];
        if (wings) wings.rotation.z = Math.sin(t * 42 + cfg.phase) * 0.55;
      }
    } else {
      beeRefs.current.forEach((g) => g && (g.visible = false));
    }

    // --- Eule: langsamer Nachtflug + gelegentlicher Ruf ---
    owlFadeRef.current = THREE.MathUtils.damp(
      owlFadeRef.current,
      indoors ? 0 : getOwlActivity(resolvedTimeOfDay, resolvedWeather),
      1.6,
      delta,
    );
    const owlFade = owlFadeRef.current;
    const owl = owlRef.current;
    if (owl) {
      owl.visible = owlFade > 0.03;
      if (owl.visible) {
        const cx = characterMotionState.x;
        const cz = characterMotionState.z;
        const a = t * 0.14;
        const x = cx + Math.cos(a) * 7.5;
        const z = cz + Math.sin(a) * 7.5;
        const y =
          getAreaHeight(areaId, x, z) + 3.6 + Math.sin(t * 0.5) * 0.5;
        owl.position.set(x, y, z);
        owl.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a));
        owl.scale.setScalar(owlFade);
        const flap =
          Math.sin(t * 2.6) * (Math.sin(t * 0.35) > 0 ? 0.5 : 0.08);
        owlWingRefs.current.forEach((wing, idx) => {
          if (wing) wing.rotation.z = (idx === 0 ? 1 : -1) * flap;
        });
        owlCallTimerRef.current -= delta;
        if (owlCallTimerRef.current <= 0) {
          owlCallTimerRef.current = 16 + ((t * 7) % 11);
          if (owlFade > 0.5) playOwlHootSound();
        }
      }
    }

    // --- Fledermäuse in Dämmerung/Nacht ---
    batFadeRef.current = THREE.MathUtils.damp(
      batFadeRef.current,
      indoors ? 0 : getBatActivity(resolvedTimeOfDay, resolvedWeather),
      2.0,
      delta,
    );
    const batFade = batFadeRef.current;
    if (batFade > 0.02) {
      for (let i = 0; i < BAT_COUNT; i++) {
        const group = batRefs.current[i];
        if (!group) continue;
        const cfg = BAT_CONFIGS[i];
        const a = t * cfg.speed + cfg.phase;
        const x =
          characterMotionState.x +
          Math.cos(a) * cfg.radius +
          Math.sin(t * 1.7 + cfg.phase) * 0.7;
        const z =
          characterMotionState.z +
          Math.sin(a * 1.2) * cfg.radius * 0.85;
        const y =
          getAreaHeight(areaId, x, z) +
          cfg.height +
          Math.sin(t * 2.3 + cfg.phase) * 0.35;
        group.visible = true;
        group.position.set(x, y, z);
        group.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a * 1.2));
        group.scale.setScalar(batFade);
        const wings = batWingRefs.current[i];
        if (wings) wings.rotation.z = Math.sin(t * 13 + cfg.phase) * 0.65;
      }
    } else {
      batRefs.current.forEach((g) => g && (g.visible = false));
    }

    // --- Schnecken auf feuchtem Boden nach Regen ---
    const snailActivity = indoors
      ? 0
      : getSnailActivity(wetnessRef.current, resolvedWeather);
    for (let i = 0; i < SNAIL_COUNT; i++) {
      const group = snailRefs.current[i];
      if (!group) continue;
      group.visible = snailActivity > 0.02;
      if (!group.visible) continue;
      const cfg = SNAIL_CONFIGS[i];
      const a = t * 0.016 + cfg.phase;
      const x = cfg.centerX + Math.cos(a) * cfg.radius;
      const z = cfg.centerZ + Math.sin(a) * cfg.radius;
      group.position.set(x, getAreaHeight(areaId, x, z) + 0.015, z);
      group.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a));
      group.scale.setScalar(0.6 + snailActivity * 0.4);
    }
  });

  return (
    <group>
      {/* Bienen & Hummeln */}
      {BEE_CONFIGS.map((cfg, i) => (
        <group
          key={`bee-${i}`}
          ref={(el) => {
            beeRefs.current[i] = el;
          }}
          visible={false}
        >
          <mesh geometry={beeBodyGeo}>
            <meshStandardMaterial
              color={cfg.bumble ? '#d9a84e' : '#e8bc4a'}
              roughness={0.85}
            />
          </mesh>
          <mesh geometry={beeStripeGeo} position={[0, 0, -0.012]}>
            <meshStandardMaterial color="#3a2f22" roughness={0.8} />
          </mesh>
          <mesh geometry={beeStripeGeo} position={[0, 0, 0.016]} scale={0.85}>
            <meshStandardMaterial color="#3a2f22" roughness={0.8} />
          </mesh>
          <group
            ref={(el) => {
              beeWingRefs.current[i] = el;
            }}
            position={[0, 0.028, 0]}
          >
            <mesh geometry={wingGeo} position={[-0.035, 0, 0]}>
              <meshBasicMaterial
                color="#ffffff"
                transparent
                opacity={0.45}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh geometry={wingGeo} position={[0.035, 0, 0]}>
              <meshBasicMaterial
                color="#ffffff"
                transparent
                opacity={0.45}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        </group>
      ))}

      {/* Eule (nachtaktiv) */}
      <group ref={owlRef} visible={false}>
        <mesh scale={[0.9, 1.05, 1.15]}>
          <capsuleGeometry args={[0.11, 0.16, 6, 12]} />
          <meshStandardMaterial color="#8a6f52" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.1, 0.1]} scale={[1, 0.92, 0.55]}>
          <sphereGeometry args={[0.105, 14, 12]} />
          <meshStandardMaterial color="#c9b18c" roughness={0.9} />
        </mesh>
        {[-0.04, 0.04].map((x) => (
          <mesh key={x} position={[x, 0.12, 0.17]}>
            <sphereGeometry args={[0.021, 10, 8]} />
            <meshStandardMaterial
              color="#2c2118"
              emissive="#ffb84d"
              emissiveIntensity={0.55}
              roughness={0.3}
            />
          </mesh>
        ))}
        <mesh position={[0, 0.05, 0.18]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.018, 0.04, 8]} />
          <meshStandardMaterial color="#5c4630" roughness={0.7} />
        </mesh>
        {[-1, 1].map((side, idx) => (
          <group
            key={side}
            ref={(el) => {
              owlWingRefs.current[idx] = el;
            }}
            position={[side * 0.09, 0.06, 0]}
          >
            <mesh
              position={[side * 0.24, 0, -0.02]}
              scale={[1.6, 0.14, 0.85]}
            >
              <sphereGeometry args={[0.16, 12, 8]} />
              <meshStandardMaterial color="#7a6046" roughness={0.92} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Fledermäuse */}
      {BAT_CONFIGS.map((cfg, i) => (
        <group
          key={`bat-${i}`}
          ref={(el) => {
            batRefs.current[i] = el;
          }}
          visible={false}
        >
          <mesh scale={[0.8, 0.75, 1.2]}>
            <sphereGeometry args={[0.045, 10, 8]} />
            <meshStandardMaterial color="#4a3b4d" roughness={0.9} />
          </mesh>
          <group
            ref={(el) => {
              batWingRefs.current[i] = el;
            }}
          >
            <mesh geometry={batWingGeo}>
              <meshStandardMaterial
                color="#5a4763"
                roughness={0.9}
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh geometry={batWingGeo} scale={[-1, 1, 1]}>
              <meshStandardMaterial
                color="#5a4763"
                roughness={0.9}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        </group>
      ))}

      {/* Schnecken nach Regen */}
      {SNAIL_CONFIGS.map((cfg, i) => (
        <group
          key={`snail-${i}`}
          ref={(el) => {
            snailRefs.current[i] = el;
          }}
          visible={false}
        >
          <mesh position={[0, 0.02, 0.01]} scale={[0.75, 0.45, 1.5]}>
            <sphereGeometry args={[0.045, 10, 8]} />
            <meshStandardMaterial color="#cbb59a" roughness={0.65} />
          </mesh>
          <mesh geometry={snailShellGeo} position={[0, 0.055, -0.035]}>
            <meshStandardMaterial color={cfg.shellColor} roughness={0.55} />
          </mesh>
          <mesh
            position={[0, 0.06, -0.035]}
            rotation={[0, Math.PI / 2, 0]}
            scale={[1, 1, 0.45]}
          >
            <torusGeometry args={[0.032, 0.011, 8, 16]} />
            <meshStandardMaterial color="#8a6544" roughness={0.6} />
          </mesh>
          {[-0.014, 0.014].map((x) => (
            <group key={x} position={[x, 0.045, 0.07]} rotation={[0.5, 0, 0]}>
              <mesh position={[0, 0.02, 0]}>
                <cylinderGeometry args={[0.0035, 0.0045, 0.045, 6]} />
                <meshStandardMaterial color="#cbb59a" roughness={0.65} />
              </mesh>
              <mesh position={[0, 0.045, 0]}>
                <sphereGeometry args={[0.007, 8, 6]} />
                <meshStandardMaterial color="#4a3a2c" roughness={0.5} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </group>
  );
}
