import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { playGentleSurpriseSound } from '../../audio/gentleSounds';
import { getResourceInventoryKey, type ResourceId } from '../../inventory/inventoryCatalog';
import { useGameStore } from '../../state/useGameStore';
import { StaticBatch } from '../StaticBatch';
import { STATIC_BATCH_ROOT_NAME } from '../staticBatch';
import type { AreaId } from '../../storage/saveSchema';
import { getAreaHeight } from '../terrainMath';
import { createBrilliantCrystalGeometry } from '../organicGeometries';
import { CrystalMaterial, PropMaterial } from './PropMaterials';

export interface BotanicalGatherSpot {
  id: string;
  areaId: AreaId;
  x: number;
  z: number;
  resourceId: Extract<ResourceId, 'herb-resin' | 'meadow-honey' | 'hemp-paper'>;
  title: string;
  amount: number;
  swatchColor: string;
}

export const BOTANICAL_GATHER_SPOTS: ReadonlyArray<BotanicalGatherSpot> = [
  {
    id: 'gather-meadow-honey',
    areaId: 'first-meadow',
    x: -4.15,
    z: 2.3,
    resourceId: 'meadow-honey',
    title: 'Wiesenhonig-Glas',
    amount: 2,
    swatchColor: '#e5a943',
  },
  {
    id: 'gather-meadow-paper',
    areaId: 'first-meadow',
    x: 4.55,
    z: 1.55,
    resourceId: 'hemp-paper',
    title: 'Gewürz- & Papierkästchen',
    amount: 2,
    swatchColor: '#d9c59a',
  },
  {
    id: 'gather-glade-resin',
    areaId: 'sunlit-glade',
    x: 2.2,
    z: -1.8,
    resourceId: 'herb-resin',
    title: 'Sonnige Harzschale',
    amount: 2,
    swatchColor: '#7da868',
  },
  {
    id: 'gather-evening-resin',
    areaId: 'evening-field',
    x: -2.4,
    z: 1.7,
    resourceId: 'herb-resin',
    title: 'Abendkraut-Körbchen',
    amount: 2,
    swatchColor: '#9c78c8',
  },
  {
    id: 'gather-greenhouse-resin',
    areaId: 'greenhouse',
    x: 2.35,
    z: -2.1,
    resourceId: 'herb-resin',
    title: 'Glashaus-Harzdose',
    amount: 2,
    swatchColor: '#d9b85f',
  },
  {
    id: 'gather-treehouse-paper',
    areaId: 'treehouse',
    x: -2.1,
    z: 1.4,
    resourceId: 'hemp-paper',
    title: 'Baumhaus-Kräuterrolle',
    amount: 2,
    swatchColor: '#d9c59a',
  },
  {
    id: 'gather-brook-honey',
    areaId: 'whispering-brook',
    x: 3.1,
    z: -1.6,
    resourceId: 'meadow-honey',
    title: 'Bachwiesenhonig',
    amount: 2,
    swatchColor: '#e5a943',
  },
];

export const GATHER_SPOT_COOLDOWN_MS = 45_000;
const gatherSpotCooldowns: Record<string, number> = {};

export function getGatherSpotCooldownRemainingSec(
  spotId: string,
  now = Date.now(),
): number {
  const readyAt = gatherSpotCooldowns[spotId] ?? 0;
  if (now >= readyAt) return 0;
  return Math.ceil((readyAt - now) / 1000);
}

export function collectBotanicalSpot(spot: BotanicalGatherSpot): boolean {
  const now = Date.now();
  const rem = getGatherSpotCooldownRemainingSec(spot.id, now);
  if (rem > 0) {
    useGameStore
      .getState()
      .setActionFeedback(`${spot.title} füllt sich noch auf (${rem}s).`);
    return false;
  }

  gatherSpotCooldowns[spot.id] = now + GATHER_SPOT_COOLDOWN_MS;
  const key = getResourceInventoryKey(spot.resourceId);

  useGameStore.getState().updateGardenSave((prev) => ({
    ...prev,
    updatedAt: now,
    inventory: {
      ...prev.inventory,
      [key]: (prev.inventory[key] ?? 0) + spot.amount,
    },
  }));

  const label =
    spot.resourceId === 'meadow-honey'
      ? 'Wiesenhonig'
      : spot.resourceId === 'hemp-paper'
        ? 'Blütenpapier & Gewürz'
        : 'Kräuterharz';

  playGentleSurpriseSound('chime-soft');
  useGameStore
    .getState()
    .setActionFeedback(`+${spot.amount}× ${label} gesammelt (${spot.title})`);
  return true;
}

function GatherSpotMesh({ spot }: { spot: BotanicalGatherSpot }) {
  const beaconRef = useRef<THREE.Mesh>(null);
  const y = useMemo(
    () => getAreaHeight(spot.areaId, spot.x, spot.z),
    [spot.areaId, spot.x, spot.z],
  );
  const beaconGeo = useMemo(() => createBrilliantCrystalGeometry(0.032, 0.085), []);

  useEffect(() => {
    return () => {
      beaconGeo.dispose();
    };
  }, [beaconGeo]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const ready = getGatherSpotCooldownRemainingSec(spot.id) === 0;
    if (beaconRef.current) {
      beaconRef.current.visible = ready;
      beaconRef.current.position.y = 0.24 + Math.sin(t * 2.1 + spot.x) * 0.03;
      beaconRef.current.rotation.y = t * 1.1;
    }
  });

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    e.stopPropagation();
    collectBotanicalSpot(spot);
  };

  return (
    <group
      position={[spot.x, y, spot.z]}
      onClick={handleClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Woven coaster / wooden tray base */}
      <mesh position={[0, 0.025, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.19, 0.21, 0.05, 14]} />
        <PropMaterial surface="wicker" color="#8c6443" roughness={0.88} cylinderM={{ radius: 0.2, height: 0.06 }} />
      </mesh>

      {spot.resourceId === 'meadow-honey' && (
        <group position={[0, 0.05, 0]}>
          <mesh position={[0, 0.075, 0]} castShadow>
            <cylinderGeometry args={[0.075, 0.085, 0.14, 12]} />
            {/* Kein transmission: Das war die einzige
                Transmission-Stelle der Szene und zwang Three,
                die komplette opake Szene ein zweites Mal in ein
                MSAA-HalfFloat-Target zu rendern, sobald das Glas
                im Frustum war (first-meadow/whispering-brook).
                Wie GlassMaterial (buildingMaterials.tsx):
                Durchsicht über Opazität, Glanz über Clearcoat.
                Bei 15 cm Glasgröße ist die Brechung am
                Spielabstand nicht sichtbar, der Honigkörper
                bleibt. Gilt für alle Tiers — auch Medium/High
                zahlten den doppelten Opaque-Pass. */}
            <meshPhysicalMaterial
              color="#eab044"
              roughness={0.14}
              transparent
              opacity={0.86}
              ior={1.5}
              clearcoat={0.8}
              clearcoatRoughness={0.15}
              envMapIntensity={1.4}
            />
          </mesh>
          <mesh position={[0, 0.155, 0]} castShadow>
            <cylinderGeometry args={[0.068, 0.072, 0.03, 12]} />
            <PropMaterial surface="wood-dark" color="#704a2d" roughness={0.75} cylinderM={{ radius: 0.07, height: 0.04 }} />
          </mesh>
        </group>
      )}

      {spot.resourceId === 'hemp-paper' && (
        <group position={[0, 0.05, 0]}>
          <mesh position={[-0.03, 0.045, 0.01]} rotation={[0.05, 0.3, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.025, 0.025, 0.16, 10]} />
            <PropMaterial surface="parchment" color="#efe3c8" roughness={0.82} cylinderM={{ radius: 0.025, height: 0.16 }} />
          </mesh>
          <mesh position={[0.04, 0.06, -0.03]} castShadow>
            <cylinderGeometry args={[0.05, 0.055, 0.09, 10]} />
            <PropMaterial surface="wicker" color="#a67c52" roughness={0.82} cylinderM={{ radius: 0.055, height: 0.09 }} />
          </mesh>
        </group>
      )}

      {spot.resourceId === 'herb-resin' && (
        <group position={[0, 0.05, 0]}>
          <mesh position={[0, 0.04, 0]} castShadow>
            <cylinderGeometry args={[0.11, 0.07, 0.07, 12]} />
            <PropMaterial surface="ceramic" color="#5c7056" roughness={0.5} cylinderM={{ radius: 0.1, height: 0.08 }} />
          </mesh>
          <mesh position={[0, 0.065, 0]}>
            <sphereGeometry args={[0.055, 10, 8]} />
            <PropMaterial
              surface="ceramic"
              color={spot.swatchColor}
              roughness={0.4}
              emissive={spot.swatchColor}
              emissiveIntensity={0.18}
              glowKind="bioluminescent"
              sizeM={[0.12, 0.12]}
            />
          </mesh>
        </group>
      )}

      {/* Gentle glowing pickup crystal mote when ready */}
      <mesh ref={beaconRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.24, 0]} geometry={beaconGeo}>
        <CrystalMaterial color={spot.swatchColor} glow={0.5} />
      </mesh>
    </group>
  );
}

export function BotanicalGatherSpotsLayer() {
  const currentArea = useGameStore((s) => s.currentArea);
  const spots = useMemo(
    () => BOTANICAL_GATHER_SPOTS.filter((s) => s.areaId === currentArea),
    [currentArea],
  );

  if (spots.length === 0) return null;

  return (
    <StaticBatch batchKey={currentArea} cacheId="botanical" cellSizeM={12}>
      {spots.map((spot) => (
        <GatherSpotMesh key={spot.id} spot={spot} />
      ))}
    </StaticBatch>
  );
}
