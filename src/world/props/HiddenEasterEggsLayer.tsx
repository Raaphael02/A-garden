/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { playGentleSurpriseSound } from '../../audio/gentleSounds';
import { useGameStore } from '../../state/useGameStore';
import { StaticBatch } from '../StaticBatch';
import { STATIC_BATCH_ROOT_NAME } from '../staticBatch';
import type { AreaId } from '../../storage/saveSchema';
import { getAreaHeight } from '../terrainMath';
import {
  createBrilliantCrystalGeometry,
  createOrigamiPaperBoatGeometry,
  getSoftGlowHaloTexture,
} from '../organicGeometries';
import {
  ensurePaperBoatRuntime,
  getPaperBoatRuntime,
  getPaperBoatSpec,
  stepPaperBoatSimulationFrame,
  type PaperBoatRuntime,
} from './paperBoatState';
import { PropMaterial } from './PropMaterials';
import {
  createCloverLeafGeometry,
  createGardenGnomeGeometry,
  createMiniCarvedOwlGeometry,
  createSleepingStoneFoxGeometry,
  createWishJarGeometry,
} from './detailGeometries';

export interface HiddenEasterEggSpec {
  id: string;
  areaId: AreaId;
  x: number;
  z: number;
  title: string;
  discoveryMessage: string;
  kind: 'gnome' | 'clover' | 'owl' | 'wishjar' | 'heart-lantern' | 'fox' | 'crystal' | 'boat';
}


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

export function isEasterEggDiscovered(id: string): boolean {
  return (
    useGameStore.getState().gardenSave.discoveredEasterEggIds?.includes(id) ??
    false
  );
}

export function discoverEasterEgg(
  egg: HiddenEasterEggSpec,
  suffix = '',
): void {
  const state = useGameStore.getState();
  const existing = state.gardenSave.discoveredEasterEggIds ?? [];
  const isNew = !existing.includes(egg.id);
  if (isNew) {
    // Im Spielstand speichern (Backup inklusive) statt im alten
    // separaten localStorage-Key; Migration siehe saveSlice.
    state.updateGardenSave((prev) => ({
      ...prev,
      discoveredEasterEggIds: [
        ...(prev.discoveredEasterEggIds ?? []),
        egg.id,
      ],
      updatedAt: Date.now(),
    }));
  }
  playGentleSurpriseSound();
  const count = isNew ? existing.length + 1 : existing.length;
  state.setActionFeedback(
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
  const cloverGeo = useMemo(
    () => (egg.kind === 'clover' ? createCloverLeafGeometry(0.06) : null),
    [egg.kind],
  );
  const gnomeGeo = useMemo(
    () => (egg.kind === 'gnome' ? createGardenGnomeGeometry() : null),
    [egg.kind],
  );
  const owlGeo = useMemo(
    () => (egg.kind === 'owl' ? createMiniCarvedOwlGeometry() : null),
    [egg.kind],
  );
  const foxGeo = useMemo(
    () => (egg.kind === 'fox' ? createSleepingStoneFoxGeometry() : null),
    [egg.kind],
  );
  const wishJarGeo = useMemo(
    () =>
      egg.kind === 'wishjar' || egg.kind === 'heart-lantern'
        ? createWishJarGeometry(0.1, 0.24)
        : null,
    [egg.kind],
  );
  const haloTex = useMemo(() => getSoftGlowHaloTexture(), []);

  useEffect(() => {
    return () => {
      crystalGeo?.dispose();
      cloverGeo?.dispose();
      gnomeGeo?.dispose();
      owlGeo?.dispose();
      foxGeo?.dispose();
      wishJarGeo?.dispose();
    };
  }, [crystalGeo, cloverGeo, gnomeGeo, owlGeo, foxGeo, wishJarGeo]);

  useFrame(({ clock }) => {
    const elapsed = clock.getElapsedTime();
    if (glowRef.current) {
      const pulse = found ? 0.9 : 1 + Math.sin(elapsed * 2.4 + egg.x) * 0.14;
      glowRef.current.scale.setScalar(pulse);
    }
  });

  return (
    <group
      ref={rootRef} name={STATIC_BATCH_ROOT_NAME}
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
      <mesh ref={glowRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.18, 0.24, 18]} />
        <meshBasicMaterial
          color={found ? '#a8cca0' : '#ffe38a'}
          transparent
          opacity={found ? 0.35 : 0.72}
          side={THREE.DoubleSide}
        />
      </mesh>

      {egg.kind === 'gnome' && gnomeGeo && (
        <mesh geometry={gnomeGeo} castShadow receiveShadow>
          <PropMaterial surface="fabric" color="#ffffff" roughness={0.78} vertexColors sizeM={[0.3, 0.3]} />
        </mesh>
      )}

      {egg.kind === 'clover' && cloverGeo && (
        <group position={[0, 0.11, 0]}>
          <mesh position={[0, -0.04, 0]}>
            <cylinderGeometry args={[0.011, 0.014, 0.14, 8]} />
            <PropMaterial surface="foliage" color="#5f8f4d" roughness={0.78} sizeM={[0.3, 0.3]} />
          </mesh>
          <mesh geometry={cloverGeo} position={[0, 0.032, 0]} castShadow>
            <PropMaterial surface="crystal" color="#e5cb62" roughness={0.32} emissive="#f5d96f" emissiveIntensity={found ? 0.3 : 0.85} glowKind="magic-rune" />
          </mesh>
        </group>
      )}

      {egg.kind === 'owl' && owlGeo && (
        <group>
          <mesh geometry={owlGeo} castShadow receiveShadow>
            <PropMaterial surface="wood-oak" color="#7d644c" roughness={0.86} sizeM={[0.35, 0.35]} />
          </mesh>
          <mesh position={[0, 0.25, 0.095]} rotation={[Math.PI * 0.55, 0, 0]}>
            <coneGeometry args={[0.018, 0.035, 6]} />
            <PropMaterial surface="ceramic" color="#d8a24a" roughness={0.5} sizeM={[0.3, 0.3]} />
          </mesh>
          <mesh position={[-0.036, 0.28, 0.08]}>
            <sphereGeometry args={[0.022, 10, 8]} />
            <PropMaterial surface="crystal" color="#f5d67a" emissive="#ffd966" emissiveIntensity={0.55} glowKind="magic-rune" />
          </mesh>
          <mesh position={[0.036, 0.28, 0.08]}>
            <sphereGeometry args={[0.022, 10, 8]} />
            <PropMaterial surface="crystal" color="#f5d67a" emissive="#ffd966" emissiveIntensity={0.55} glowKind="magic-rune" />
          </mesh>
        </group>
      )}

      {(egg.kind === 'wishjar' || egg.kind === 'heart-lantern') && wishJarGeo && (
        <group>
          <mesh geometry={wishJarGeo} position={[0, 0.04, 0]} castShadow>
            <PropMaterial surface="lantern-glass" color={egg.kind === 'heart-lantern' ? '#ffd9d2' : '#dff5ff'} roughness={0.16} emissive={egg.kind === 'heart-lantern' ? '#ff9b8f' : '#ffe18c'} emissiveIntensity={1.15} glowKind="magic-rune" />
          </mesh>
          <mesh position={[0, 0.285, 0]} castShadow>
            <cylinderGeometry args={[0.068, 0.062, 0.04, 14]} />
            <PropMaterial surface="wood-dark" color="#78563a" roughness={0.78} cylinderM={{ radius: 0.068, height: 0.05 }} />
          </mesh>
        </group>
      )}

      {egg.kind === 'fox' && foxGeo && (
        <mesh geometry={foxGeo} castShadow receiveShadow>
          <PropMaterial surface="sandstone" color="#be8f76" roughness={0.86} sizeM={[0.4, 0.4]} weathering={0.5} />
        </mesh>
      )}

      {egg.kind === 'crystal' && crystalGeo && (
        <group position={[0, 0.24, 0]}>
          <mesh geometry={crystalGeo} rotation={[0.15, 0.3, 0.08]}>
            <PropMaterial surface="crystal" color="#fff2c4" roughness={0.08} emissive="#ffe078" emissiveIntensity={found ? 0.45 : 1.45} glowKind="magic-rune" />
          </mesh>
          <sprite scale={[0.9, 0.9, 1]}>
            <spriteMaterial
              map={haloTex}
              color="#ffe58c"
              transparent
              opacity={found ? 0.18 : 0.38}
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
  const lastBoatSaveSyncRef = useRef(-10);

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

    // Persist drifted boat positions throttled (only writes on movement).
    if (elapsed - lastBoatSaveSyncRef.current > 8) {
      lastBoatSaveSyncRef.current = elapsed;
      useGameStore.getState().syncPaperBoatPositionsToSave();
    }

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
    const rt = ensurePaperBoatRuntime(boatId);
    if (rt.location !== 'water') return;

    // Reach (incl. height window, also in free camera) is enforced
    // centrally in pickUpPaperBoat, identical to the E key.

    if (
      boatId === 'egg-paperboat-brook' &&
      primaryBoatEgg &&
      !isEasterEggDiscovered('egg-paperboat-brook')
    ) {
      const picked = pickUpPaperBoat(boatId, { silentFeedback: true });
      if (!picked) return;
      discoverEasterEgg(
        primaryBoatEgg,
        ' — Du hältst das Boot nun in der Hand.',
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
            name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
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
              name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
                floatRefs.current[boatId] = el;
              }}
            >
              <mesh geometry={paperBoatGeo} castShadow receiveShadow>
                <PropMaterial surface="parchment" color={spec.tintColor} roughness={0.76} side={THREE.DoubleSide} vertexColors sizeM={[0.3, 0.3]} />
              </mesh>
              <mesh
                name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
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
  // Reaktiv auf entdeckte Eggs (Spielstand), statt localStorage zu pollen.
  useGameStore((state) => state.gardenSave.discoveredEasterEggIds);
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
    <StaticBatch
      batchKey={`${currentArea}|${areaEggs.map((e) => `${e.id}:${isEasterEggDiscovered(e.id)}`).join(',')}`}
      cellSizeM={12}
    >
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
    </StaticBatch>
  );
}
