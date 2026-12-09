/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { playGentleSurpriseSound } from '../../audio/gentleSounds';
import { characterMotionState } from '../../character/characterState';
import { useGameStore } from '../../state/useGameStore';
import type { AreaId } from '../../storage/saveSchema';
import { getAreaHeight } from '../terrainMath';
import {
  createBrilliantCrystalGeometry,
  createOrigamiPaperBoatGeometry,
  getSoftGlowHaloTexture,
} from '../organicGeometries';
import { getProceduralTextureSet } from '../proceduralTextures';
import {
  ensurePaperBoatRuntime,
  getPaperBoatRuntime,
  getPaperBoatSpec,
  stepPaperBoatSimulationFrame,
  type PaperBoatRuntime,
} from './paperBoatState';

export interface HiddenEasterEggSpec {
  id: string;
  areaId: AreaId;
  x: number;
  z: number;
  title: string;
  discoveryMessage: string;
  kind: 'gnome' | 'clover' | 'owl' | 'wishjar' | 'heart-lantern' | 'fox' | 'crystal' | 'boat';
}

const EASTER_EGG_STORAGE_KEY = 'a-garden-for-you:easter-eggs-v1';

const dynamicEggPositions = new Map<string, { x: number; z: number }>();

export function getEasterEggPosition(
  egg: HiddenEasterEggSpec,
  out?: { x: number; z: number },
): { x: number; z: number } {
  const boatRt = egg.kind === 'boat' ? getPaperBoatRuntime(egg.id) : undefined;
  const dyn = dynamicEggPositions.get(egg.id);
  const x = boatRt ? boatRt.x : dyn ? dyn.x : egg.x;
  const z = boatRt ? boatRt.z : dyn ? dyn.z : egg.z;
  if (out) {
    out.x = x;
    out.z = z;
    return out;
  }
  return { x, z };
}

export const HIDDEN_EASTER_EGGS: HiddenEasterEggSpec[] = [
  {
    id: 'egg-gnome-cottage',
    areaId: 'first-meadow',
    x: -13.4,
    z: -7.8,
    title: 'Moos-Gartenzwerg',
    discoveryMessage:
      'Geheimnis entdeckt: Ein winziger Gartenzwerg wacht lächelnd hinter dem Häuschen über die Blumen!',
    kind: 'gnome',
  },
  {
    id: 'egg-clover-meadow',
    areaId: 'first-meadow',
    x: 17.6,
    z: 4.4,
    title: 'Glückskleeblatt',
    discoveryMessage:
      'Geheimnis entdeckt: Ein vierblättriges goldenes Kleeblatt glitzert verborgen im hohen Wiesengras.',
    kind: 'clover',
  },
  {
    id: 'egg-owl-forest',
    areaId: 'memory-forest',
    x: -10.4,
    z: -8.2,
    title: 'Moos-Eulenstatue',
    discoveryMessage:
      'Geheimnis entdeckt: Eine uralte kleine Holz-Eule blinzelt still zwischen den Waldfelsen hervor.',
    kind: 'owl',
  },
  {
    id: 'egg-wishjar-evening',
    areaId: 'evening-field',
    x: 12.8,
    z: -10.4,
    title: 'Wunschglas',
    discoveryMessage:
      'Geheimnis entdeckt: Im Lavendel-Hügel liegt ein leuchtendes Wunschglas mit einem leisen Glücksversprechen.',
    kind: 'wishjar',
  },
  {
    id: 'egg-lantern-treehouse',
    areaId: 'treehouse',
    x: -6.2,
    z: -5.8,
    title: 'Herz-Papierlaterne',
    discoveryMessage:
      'Geheimnis entdeckt: Hinter den Wurzeln der großen Eiche schwebt eine warme kleine Herz-Laterne.',
    kind: 'heart-lantern',
  },
  {
    id: 'egg-fox-grove',
    areaId: 'secret-grove',
    x: 9.8,
    z: -7.4,
    title: 'Schlummernder Steinfuchs',
    discoveryMessage:
      'Geheimnis entdeckt: Ein kleiner zusammengerollter Steinfuchs träumt friedlich unter den Kirschblüten.',
    kind: 'fox',
  },
  {
    id: 'egg-suncrystal-glade',
    areaId: 'sunlit-glade',
    x: -13.6,
    z: 11.4,
    title: 'Sonnenfänger-Kristall',
    discoveryMessage:
      'Geheimnis entdeckt: Ein kleiner Sonnenfänger bricht das Licht der Birkenlichtung in warme Funken.',
    kind: 'crystal',
  },
  {
    id: 'egg-paperboat-brook',
    areaId: 'whispering-brook',
    x: 12.25,
    z: -11.95,
    title: 'Papierboot am Wasserfall',
    discoveryMessage:
      'Geheimnis entdeckt: Ein kleines gefaltetes Papierboot schaukelt sanft im ruhigen Wasser am Wasserfall.',
    kind: 'boat',
  },
];

function loadFoundEasterEggIds(): string[] {
  try {
    const raw = window.localStorage.getItem(EASTER_EGG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string')
      : [];
  } catch {
    return [];
  }
}

export function isEasterEggDiscovered(id: string): boolean {
  return loadFoundEasterEggIds().includes(id);
}

export function discoverEasterEgg(
  egg: HiddenEasterEggSpec,
  suffix = '',
): void {
  const existing = loadFoundEasterEggIds();
  const isNew = !existing.includes(egg.id);
  if (isNew) {
    try {
      window.localStorage.setItem(
        EASTER_EGG_STORAGE_KEY,
        JSON.stringify([...existing, egg.id]),
      );
    } catch {
      // Ignore quota errors cleanly
    }
  }
  playGentleSurpriseSound();
  const count = isNew ? existing.length + 1 : existing.length;
  useGameStore
    .getState()
    .setActionFeedback(
      `${egg.discoveryMessage} (${count}/${HIDDEN_EASTER_EGGS.length})${suffix}`,
    );
}

function EasterEggMesh({
  egg,
  found,
  onDiscover,
}: {
  egg: HiddenEasterEggSpec;
  found: boolean;
  onDiscover: () => void;
}) {
  const rootRef = useRef<THREE.Group>(null);
  const glowRef = useRef<THREE.Mesh>(null);

  const y = useMemo(
    () => getAreaHeight(egg.areaId, egg.x, egg.z) + 0.01,
    [egg.areaId, egg.x, egg.z],
  );
  const crystalGeo = useMemo(
    () => (egg.kind === 'crystal' ? createBrilliantCrystalGeometry(0.14, 0.36) : null),
    [egg.kind],
  );
  const haloTex = useMemo(() => getSoftGlowHaloTexture(), []);
  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);

  useEffect(() => {
    return () => {
      crystalGeo?.dispose();
    };
  }, [crystalGeo]);

  useFrame(({ clock }) => {
    const elapsed = clock.getElapsedTime();
    if (glowRef.current) {
      const pulse = found ? 0.9 : 1 + Math.sin(elapsed * 2.4 + egg.x) * 0.14;
      glowRef.current.scale.setScalar(pulse);
    }
  });

  return (
    <group
      ref={rootRef}
      position={[egg.x, y, egg.z]}
      onClick={(e) => {
        if (e.delta > 6) return;
        e.stopPropagation();
        onDiscover();
      }}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Subtle tiny shimmer ring on ground */}
      <mesh ref={glowRef} position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.18, 0.24, 18]} />
        <meshBasicMaterial
          color={found ? '#a8cca0' : '#ffe38a'}
          transparent
          opacity={found ? 0.35 : 0.72}
          side={THREE.DoubleSide}
        />
      </mesh>

      {egg.kind === 'gnome' && (
        <group>
          <mesh position={[0, 0.13, 0]} castShadow>
            <cylinderGeometry args={[0.085, 0.115, 0.22, 14]} />
            <meshStandardMaterial color="#587b9c" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.27, 0]} castShadow>
            <sphereGeometry args={[0.075, 14, 10]} />
            <meshStandardMaterial color="#efd2ba" roughness={0.74} />
          </mesh>
          <mesh position={[0, 0.21, 0.068]} scale={[0.9, 1.15, 0.7]}>
            <sphereGeometry args={[0.048, 10, 8]} />
            <meshStandardMaterial color="#f5f1e8" roughness={0.88} />
          </mesh>
          <mesh position={[0, 0.34, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <torusGeometry args={[0.076, 0.016, 8, 16]} />
            <meshStandardMaterial color="#b94f40" roughness={0.78} />
          </mesh>
          <mesh position={[0, 0.43, 0]} castShadow>
            <coneGeometry args={[0.086, 0.22, 14]} />
            <meshStandardMaterial color="#c95b4b" roughness={0.76} />
          </mesh>
        </group>
      )}

      {egg.kind === 'clover' && (
        <group position={[0, 0.12, 0]}>
          <mesh position={[0, -0.04, 0]}>
            <cylinderGeometry args={[0.012, 0.015, 0.14, 8]} />
            <meshStandardMaterial color="#5f8f4d" roughness={0.78} />
          </mesh>
          {[0, Math.PI * 0.5, Math.PI, Math.PI * 1.5].map((a, idx) => (
            <mesh
              key={idx}
              position={[Math.cos(a) * 0.055, 0.04, Math.sin(a) * 0.055]}
              scale={[1, 0.35, 1]}
            >
              <sphereGeometry args={[0.05, 10, 8]} />
              <meshPhysicalMaterial
                color="#e5cb62"
                emissive="#f5d96f"
                emissiveIntensity={found ? 0.3 : 0.85}
                roughness={0.32}
                clearcoat={0.4}
              />
            </mesh>
          ))}
        </group>
      )}

      {egg.kind === 'owl' && (
        <group>
          <mesh position={[0, 0.16, 0]} castShadow>
            <capsuleGeometry args={[0.1, 0.14, 10, 14]} />
            <meshStandardMaterial
              color="#7d644c"
              map={woodTex.map}
              normalMap={woodTex.normalMap}
              roughness={0.88}
            />
          </mesh>
          <mesh position={[-0.055, 0.31, 0.01]} rotation={[0, 0, 0.25]} castShadow>
            <coneGeometry args={[0.025, 0.055, 8]} />
            <meshStandardMaterial color="#6b533e" roughness={0.86} />
          </mesh>
          <mesh position={[0.055, 0.31, 0.01]} rotation={[0, 0, -0.25]} castShadow>
            <coneGeometry args={[0.025, 0.055, 8]} />
            <meshStandardMaterial color="#6b533e" roughness={0.86} />
          </mesh>
          <mesh position={[0, 0.21, 0.105]} rotation={[Math.PI * 0.55, 0, 0]}>
            <coneGeometry args={[0.018, 0.035, 6]} />
            <meshStandardMaterial color="#d8a24a" roughness={0.5} />
          </mesh>
          <mesh position={[-0.04, 0.24, 0.092]}>
            <sphereGeometry args={[0.026, 10, 8]} />
            <meshStandardMaterial color="#f5d67a" emissive="#ffd966" emissiveIntensity={0.55} />
          </mesh>
          <mesh position={[0.04, 0.24, 0.092]}>
            <sphereGeometry args={[0.026, 10, 8]} />
            <meshStandardMaterial color="#f5d67a" emissive="#ffd966" emissiveIntensity={0.55} />
          </mesh>
        </group>
      )}

      {(egg.kind === 'wishjar' || egg.kind === 'heart-lantern') && (
        <group>
          <mesh position={[0, 0.16, 0]} castShadow>
            <cylinderGeometry args={[0.09, 0.1, 0.24, 14]} />
            <meshPhysicalMaterial
              color={egg.kind === 'heart-lantern' ? '#ffd9d2' : '#dff5ff'}
              emissive={egg.kind === 'heart-lantern' ? '#ff9b8f' : '#ffe18c'}
              emissiveIntensity={1.15}
              roughness={0.18}
              clearcoat={0.75}
            />
          </mesh>
          <mesh position={[0, 0.3, 0]}>
            <cylinderGeometry args={[0.095, 0.095, 0.04, 14]} />
            <meshStandardMaterial
              color="#78563a"
              map={woodTex.map}
              normalMap={woodTex.normalMap}
              roughness={0.75}
            />
          </mesh>
        </group>
      )}

      {egg.kind === 'fox' && (
        <group>
          {/* Curled sleeping stone fox */}
          <mesh position={[0, 0.095, 0]} scale={[1.22, 0.72, 1.04]} castShadow>
            <sphereGeometry args={[0.155, 16, 12]} />
            <meshStandardMaterial
              color="#b98b73"
              map={stoneTex.map}
              normalMap={stoneTex.normalMap}
              roughness={0.86}
            />
          </mesh>
          <mesh position={[-0.08, 0.09, 0.1]} rotation={[Math.PI / 2, 0, -0.55]} castShadow>
            <capsuleGeometry args={[0.046, 0.13, 6, 10]} />
            <meshStandardMaterial
              color="#c89e88"
              map={stoneTex.map}
              normalMap={stoneTex.normalMap}
              roughness={0.84}
            />
          </mesh>
          <mesh position={[0.11, 0.17, 0.04]} castShadow>
            <sphereGeometry args={[0.078, 14, 10]} />
            <meshStandardMaterial
              color="#c4947a"
              map={stoneTex.map}
              normalMap={stoneTex.normalMap}
              roughness={0.84}
            />
          </mesh>
          <mesh position={[0.1, 0.25, 0.0]} rotation={[0, 0, 0.18]} castShadow>
            <coneGeometry args={[0.025, 0.06, 8]} />
            <meshStandardMaterial color="#b07f66" roughness={0.84} />
          </mesh>
          <mesh position={[0.14, 0.25, 0.07]} rotation={[0, 0, -0.18]} castShadow>
            <coneGeometry args={[0.025, 0.06, 8]} />
            <meshStandardMaterial color="#b07f66" roughness={0.84} />
          </mesh>
        </group>
      )}

      {egg.kind === 'crystal' && crystalGeo && (
        <group position={[0, 0.24, 0]}>
          <mesh geometry={crystalGeo} rotation={[0.15, 0.3, 0.08]}>
            <meshPhysicalMaterial
              color="#fff2c4"
              emissive="#ffe078"
              emissiveIntensity={found ? 0.45 : 1.45}
              roughness={0.08}
              metalness={0.08}
              clearcoat={1.0}
              iridescence={0.75}
            />
          </mesh>
          <sprite scale={[0.9, 0.9, 1]}>
            <spriteMaterial
              map={haloTex}
              color="#ffe58c"
              transparent
              opacity={found ? 0.2 : 0.48}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </sprite>
        </group>
      )}

    </group>
  );
}

const primaryBoatEgg = HIDDEN_EASTER_EGGS.find((e) => e.id === 'egg-paperboat-brook') ?? null;

function PaperBoatsFleetLayer({
  onBoatEggDiscovered,
}: {
  onBoatEggDiscovered: () => void;
}) {
  const activePaperBoatIds = useGameStore((state) => state.activePaperBoatIds);
  const heldPaperBoatId = useGameStore((state) => state.heldPaperBoatId);
  const pickUpPaperBoat = useGameStore((state) => state.pickUpPaperBoat);

  const paperBoatGeo = useMemo(() => createOrigamiPaperBoatGeometry(), []);
  const rippleGeo = useMemo(() => new THREE.RingGeometry(0.21, 0.27, 24), []);

  const rootRefs = useRef<Record<string, THREE.Group | null>>({});
  const floatRefs = useRef<Record<string, THREE.Group | null>>({});
  const glowRefs = useRef<Record<string, THREE.Mesh | null>>({});
  const runtimesScratchRef = useRef<PaperBoatRuntime[]>([]);

  useEffect(() => {
    for (let i = 0; i < activePaperBoatIds.length; i++) {
      const id = activePaperBoatIds[i];
      const rt = ensurePaperBoatRuntime(id);
      const root = rootRefs.current[id];
      const fl = floatRefs.current[id];
      if (root) {
        root.visible = rt.location === 'water';
        root.position.set(rt.x, rt.y + rt.bobY, rt.z);
      }
      if (fl) {
        fl.rotation.order = 'YXZ';
        fl.rotation.set(rt.pitch, rt.yaw, rt.roll);
      }
      if (id === 'egg-paperboat-brook' && rt.location === 'water') {
        dynamicEggPositions.set(id, { x: rt.x, z: rt.z });
      }
    }
  }, [activePaperBoatIds, heldPaperBoatId]);

  useEffect(() => {
    return () => {
      dynamicEggPositions.delete('egg-paperboat-brook');
      paperBoatGeo.dispose();
      rippleGeo.dispose();
    };
  }, [paperBoatGeo, rippleGeo]);

  useFrame(({ clock }, delta) => {
    const elapsed = clock.getElapsedTime();
    const list = runtimesScratchRef.current;
    list.length = 0;
    for (let i = 0; i < activePaperBoatIds.length; i++) {
      list.push(ensurePaperBoatRuntime(activePaperBoatIds[i]));
    }

    stepPaperBoatSimulationFrame(list, elapsed, delta);

    for (let i = 0; i < list.length; i++) {
      const rt = list[i];
      const root = rootRefs.current[rt.id];
      const fl = floatRefs.current[rt.id];
      const glow = glowRefs.current[rt.id];

      if (root) {
        root.visible = rt.location === 'water';
        if (rt.location === 'water') {
          root.position.set(rt.x, rt.y + rt.bobY, rt.z);
        }
      }
      if (fl && rt.location === 'water') {
        fl.rotation.order = 'YXZ';
        fl.rotation.set(rt.pitch, rt.yaw, rt.roll);
      }
      if (glow && rt.location === 'water') {
        glow.scale.set(rt.wakeScaleX, rt.wakeScaleY, 1);
      }

      if (rt.id === 'egg-paperboat-brook') {
        if (rt.location === 'water') {
          const livePos = dynamicEggPositions.get(rt.id);
          if (livePos) {
            livePos.x = rt.x;
            livePos.z = rt.z;
          } else {
            dynamicEggPositions.set(rt.id, { x: rt.x, z: rt.z });
          }
        } else {
          dynamicEggPositions.delete(rt.id);
        }
      }
    }
  });

  const handleBoatClick = (e: ThreeEvent<MouseEvent>, boatId: string) => {
    if (e.delta > 6) return;
    e.stopPropagation();
    const state = useGameStore.getState();
    const rt = ensurePaperBoatRuntime(boatId);
    if (rt.location !== 'water') return;

    if (state.cameraMode === 'character') {
      const dist = Math.hypot(
        rt.x - characterMotionState.x,
        rt.z - characterMotionState.z,
      );
      if (dist > 4.6 || Math.abs(rt.y - characterMotionState.y) > 1.9) {
        state.setActionFeedback(
          'Tritt näher ans Wasser oder auf die Brücke, um das Papierboot aufzunehmen.',
        );
        return;
      }
    }

    if (
      boatId === 'egg-paperboat-brook' &&
      primaryBoatEgg &&
      !isEasterEggDiscovered('egg-paperboat-brook')
    ) {
      const picked = pickUpPaperBoat(boatId, { silentFeedback: true });
      discoverEasterEgg(
        primaryBoatEgg,
        picked ? ' — Du hältst das Boot nun in der Hand.' : '',
      );
      onBoatEggDiscovered();
      document.body.style.cursor = 'auto';
      return;
    }

    if (pickUpPaperBoat(boatId)) {
      document.body.style.cursor = 'auto';
    }
  };

  return (
    <group>
      {activePaperBoatIds.map((boatId) => {
        const spec = getPaperBoatSpec(boatId);
        if (!spec) return null;
        const isPrimaryEgg = boatId === 'egg-paperboat-brook';
        const found = !isPrimaryEgg || isEasterEggDiscovered(boatId);
        return (
          <group
            key={boatId}
            ref={(el) => {
              rootRefs.current[boatId] = el;
            }}
            onClick={(e) => handleBoatClick(e, boatId)}
            onPointerOver={(e) => {
              e.stopPropagation();
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              document.body.style.cursor = 'auto';
            }}
          >
            <group
              ref={(el) => {
                floatRefs.current[boatId] = el;
              }}
            >
              <mesh geometry={paperBoatGeo} castShadow receiveShadow>
                <meshPhysicalMaterial
                  color={spec.tintColor}
                  vertexColors
                  roughness={0.76}
                  metalness={0.0}
                  sheen={0.24}
                  sheenColor="#fff9ef"
                  side={THREE.DoubleSide}
                />
              </mesh>
              <mesh
                ref={(el) => {
                  glowRefs.current[boatId] = el;
                }}
                position={[0, 0.005, 0]}
                rotation={[-Math.PI / 2, 0, 0]}
                geometry={rippleGeo}
              >
                <meshBasicMaterial
                  color={found ? '#a8e2de' : '#fff0ab'}
                  transparent
                  opacity={found ? 0.24 : 0.54}
                  depthWrite={false}
                  side={THREE.DoubleSide}
                />
              </mesh>
            </group>
          </group>
        );
      })}
    </group>
  );
}

export function HiddenEasterEggsLayer() {
  const currentArea = useGameStore((state) => state.currentArea);
  const [, setFoundVersion] = useState(0);

  const areaEggs = useMemo(
    () =>
      HIDDEN_EASTER_EGGS.filter(
        (e) => e.areaId === currentArea && e.kind !== 'boat',
      ),
    [currentArea],
  );

  const isBrook = currentArea === 'whispering-brook';
  if (areaEggs.length === 0 && !isBrook) return null;

  return (
    <group>
      {areaEggs.map((egg) => (
        <EasterEggMesh
          key={egg.id}
          egg={egg}
          found={isEasterEggDiscovered(egg.id)}
          onDiscover={() => {
            discoverEasterEgg(egg);
            setFoundVersion((v) => v + 1);
          }}
        />
      ))}
      {isBrook && (
        <PaperBoatsFleetLayer
          onBoatEggDiscovered={() => setFoundVersion((v) => v + 1)}
        />
      )}
    </group>
  );
}
