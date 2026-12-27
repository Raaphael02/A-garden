import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../state/useGameStore';
import type { HouseLightingWarmth, HouseRugStyle } from '../storage/saveSchema';
import {
  GARDEN_HOUSE_CENTER,
  GARDEN_HOUSE_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_INTERIOR_HALF_D,
  GARDEN_HOUSE_INTERIOR_HALF_W,
  GARDEN_HOUSE_WALL_HEIGHT,
} from './gardenHouseLayout';
import { BuildingMaterial, GlassMaterial } from './buildingMaterials.tsx';
import { getFirstMeadowHeight } from './terrainMath';
import { HousePhotoWall } from './HousePhotoWall';
import { StaticBatch } from './StaticBatch';
import { NO_STATIC_BATCH_NAME } from './staticBatch';
import {
  ARMCHAIR_CUSHION,
  ARMCHAIR_CUSHION_TOP_Y,
  BED_PILLOWS,
  GARDEN_HOUSE_COAT_STAND_LOCAL,
  getSitRootYForSurface,
} from './placementGeometry';
import { buildInteriorDetailLayout } from './houseInteriorDetail';
import {
  APOTHECARY_CABINET,
  APOTHECARY_JARS,
  buildHollowCarcass,
} from './gardenHouseDoorCabinet';
import {
  BookRow,
  Cushion,
  currentArchitectureDetailTier,
  FairyWire,
  InstancedBoxes,
  RingHandle,
  TurnedLeg,
  VoussoirArch,
  type BoxTransform,
} from './architectureDetail';
import {
  createMeadowFlowerClusterGeometry,
  createOrganicFernGeometry,
} from './organicGeometries';
import { WateringCanModel } from './props/ObjectAuditModels';
import {
  createArmrestPlaidGeometry,
  createKettleBodyGeometry,
  createPendantShadeGeometry,
  createTurnedFinialGeometry,
  createTurnedKnobGeometry,
} from './props/detailGeometries';

const BOOK_COLORS = [
  '#8b5d4e',
  '#5c7a62',
  '#d2a45c',
  '#6a7c96',
  '#b67878',
  '#7e6d56',
];

const RUG_STYLES: Record<HouseRugStyle, { outer: string; inner: string }> = {
  'cream-woven': { outer: '#dfd1b8', inner: '#c9b496' },
  'rose-meadow': { outer: '#ddb9be', inner: '#c48f98' },
  'moss-braid': { outer: '#a8bc9c', inner: '#819a77' },
  'starry-navy': { outer: '#526582', inner: '#3b4a66' },
};

const LIGHT_EMISSIVE: Record<HouseLightingWarmth, string> = {
  candle: '#ffcf77',
  golden: '#ffdf93',
  moonlight: '#b8d7ff',
};

export function GardenHouseInterior() {
  const interiorRef = useRef<THREE.Group>(null);
  const deskDrawerRef = useRef<THREE.Group>(null);
  const cabinetLeftDoorRef = useRef<THREE.Group>(null);
  const cabinetRightDoorRef = useRef<THREE.Group>(null);

  const openJournal = useGameStore((state) => state.openJournal);
  const setActionFeedback = useGameStore((state) => state.setActionFeedback);
  const setGardenHouseFloor = useGameStore((state) => state.setGardenHouseFloor);
  const openHouseCustomizer = useGameStore((state) => state.openHouseCustomizer);
  const sitOnTarget = useGameStore((state) => state.sitOnTarget);
  const lieInBedAndSleep = useGameStore((state) => state.lieInBedAndSleep);
  const houseInterior = useGameStore((state) => state.houseInterior);
  const deskLampOn = useGameStore(
    (state) => state.toggledWorldLights['light-gh-desk'] ?? true,
  );
  const deskDrawerOpen = useGameStore(
    (state) => Boolean(state.openedWorldObjects['open-gh-drawer']),
  );
  const apothecaryOpen = useGameStore(
    (state) => Boolean(state.openedWorldObjects['open-gh-cabinet']),
  );
  const toggleWorldLight = useGameStore((state) => state.toggleWorldLight);
  const toggleOpenedWorldObject = useGameStore(
    (state) => state.toggleOpenedWorldObject,
  );

  const rugPalette = RUG_STYLES[houseInterior.rugStyle];
  const lampEmissive = LIGHT_EMISSIVE[houseInterior.lightingWarmth];

  const detailTier = useMemo(() => currentArchitectureDetailTier(), []);
  // Punkt 13: instanzierte Detail-Lage (Deckenbalken, Vertäfelung,
  // Regale, Bordüren) — wenige Draw-Calls, keine Frame-Allokationen.
  const detailLayout = useMemo(
    () => buildInteriorDetailLayout(detailTier),
    [detailTier],
  );
  const hearthLightRef = useRef<THREE.PointLight>(null);
  // Dielenfugen + versetzte Stoßfugen des Holzfußbodens (instanziert)
  const floorSeams = useMemo<BoxTransform[]>(() => {
    const items: BoxTransform[] = [];
    const w = GARDEN_HOUSE_INTERIOR_HALF_W * 2;
    const d = GARDEN_HOUSE_INTERIOR_HALF_D * 2;
    for (let i = 1; i < 12; i++) {
      const z = -d / 2 + (d / 12) * i;
      items.push({ position: [0, 0.004, z], scale: [w, 0.006, 0.014], color: '#4c3524' });
      const jointX = -w / 2 + ((i * 1.37) % w);
      items.push({ position: [jointX, 0.004, z - d / 24], scale: [0.014, 0.006, d / 12], color: '#4c3524' });
    }
    return items;
  }, []);
  // Teppichfransen an den Schmalseiten beider Läufer
  const rugFringe = useMemo<BoxTransform[]>(() => {
    const items: BoxTransform[] = [];
    const rugs: Array<[number, number, number, number]> = [
      [-1.28, -0.32, 1.95, 2.05],
      [1.18, 0.05, 1.42, 2.35],
    ];
    for (const [cx, cz, rw, rd] of rugs) {
      for (const end of [-1, 1]) {
        for (let i = 0; i < 16; i++) {
          const x = cx - rw / 2 + (rw / 16) * (i + 0.5);
          items.push({
            position: [x, 0.006, cz + end * (rd / 2 + 0.035)],
            scale: [0.016, 0.005, 0.07],
            color: '#e9e2d4',
          });
        }
      }
    }
    return items;
  }, []);

  const bouquetGeo = useMemo(
    () => createMeadowFlowerClusterGeometry(21, '#f2b2c4', 0.088),
    [],
  );
  const interiorCraftGeos = useMemo(
    () => ({
      halfWallFinial: createTurnedFinialGeometry(0.06, 0.14),
      bedPostFinial: createTurnedFinialGeometry(0.048, 0.115),
      drawerKnob: createTurnedKnobGeometry(0.019, 0.03),
      andironFinial: createTurnedFinialGeometry(0.025, 0.068),
      terracottaFern: createOrganicFernGeometry(6, 17),
      ceramicBloomPot: createMeadowFlowerClusterGeometry(19, '#f2b8c9', 0.125),
      westShade: createPendantShadeGeometry(0.175, 0.16),
      eastShade: createPendantShadeGeometry(0.165, 0.15),
      kettleBody: createKettleBodyGeometry(0.09, 0.14),
      armrestPlaid: createArmrestPlaidGeometry(),
    }),
    [],
  );

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
      bouquetGeo.dispose();
      Object.values(interiorCraftGeos).forEach((g) => g.dispose());
    };
  }, [bouquetGeo, interiorCraftGeos]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const alpha = 1 - Math.exp(-8 * dt);
    if (deskDrawerRef.current) {
      const targetZ = deskDrawerOpen ? 0.24 : 0;
      deskDrawerRef.current.position.z = THREE.MathUtils.lerp(
        deskDrawerRef.current.position.z,
        targetZ,
        alpha,
      );
    }
    if (cabinetLeftDoorRef.current) {
      const targetRot = apothecaryOpen ? -APOTHECARY_CABINET.doorOpenAngle : 0;
      cabinetLeftDoorRef.current.rotation.y = THREE.MathUtils.lerp(
        cabinetLeftDoorRef.current.rotation.y,
        targetRot,
        alpha,
      );
    }
    if (hearthLightRef.current) {
      const t = performance.now() * 0.001;
      hearthLightRef.current.intensity =
        0.55 + Math.sin(t * 7.3) * 0.06 + Math.sin(t * 13.7) * 0.04;
    }
    if (cabinetRightDoorRef.current) {
      const targetRot = apothecaryOpen ? APOTHECARY_CABINET.doorOpenAngle : 0;
      cabinetRightDoorRef.current.rotation.y = THREE.MathUtils.lerp(
        cabinetRightDoorRef.current.rotation.y,
        targetRot,
        alpha,
      );
    }
  });

  const handleZoneClick =
    (action: () => void) => (event: ThreeEvent<MouseEvent>) => {
      if (event.delta > 6) return;
      event.stopPropagation();
      if (useGameStore.getState().gardenHouseFloor === 'attic') return;
      action();
    };

  const pointerHandlers = {
    onPointerOver: (e: ThreeEvent<PointerEvent>) => {
      e.stopPropagation();
      document.body.style.cursor = 'pointer';
    },
    onPointerOut: () => {
      document.body.style.cursor = 'auto';
    },
  };

  // Statisches Batching (staticBatch.ts): Teppich/Lichtfarbe/
  // Schreibtischlampe/Lichterkette ändern das Aussehen → neu bauen.
  const interiorBatchKey = `${houseInterior.rugStyle}|${houseInterior.lightingWarmth}|${deskLampOn ? 1 : 0}|${houseInterior.extraFairyLights ? 1 : 0}`;

  return (
    <group ref={interiorRef} position={[0, GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.006, 0]}>
      <StaticBatch batchKey={interiorBatchKey} cacheId="house-interior">
      {/* Warm Wooden Plank Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry
          args={[
            GARDEN_HOUSE_INTERIOR_HALF_W * 2,
            GARDEN_HOUSE_INTERIOR_HALF_D * 2,
          ]}
        />
        <BuildingMaterial surface="floorboards" color="#725238" size={[GARDEN_HOUSE_INTERIOR_HALF_W * 2, GARDEN_HOUSE_INTERIOR_HALF_D * 2]} roughness={0.68} />
      </mesh>

      <InstancedBoxes items={floorSeams} surface="timber" repeat={[1, 0.125]} tint="#6b4a30" roughness={0.9} castShadow={false} />
      {/* Sockelleisten rundum (Wandanschluss ohne Fuge) */}
      {[
        { pos: [0, 0.055, -GARDEN_HOUSE_INTERIOR_HALF_D + 0.02] as const, size: [GARDEN_HOUSE_INTERIOR_HALF_W * 2, 0.11, 0.035] as const },
        // Suedwand: Sockelleiste endet beidseits der Tueroeffnung
        // (x -1,79..-0,81), statt als Kasten durch den Durchgang zu laufen
        { pos: [-2.115, 0.055, GARDEN_HOUSE_INTERIOR_HALF_D - 0.02] as const, size: [0.59, 0.11, 0.035] as const },
        { pos: [0.815, 0.055, GARDEN_HOUSE_INTERIOR_HALF_D - 0.02] as const, size: [3.19, 0.11, 0.035] as const },
        { pos: [-GARDEN_HOUSE_INTERIOR_HALF_W + 0.02, 0.055, 0] as const, size: [0.035, 0.11, GARDEN_HOUSE_INTERIOR_HALF_D * 2] as const },
        { pos: [GARDEN_HOUSE_INTERIOR_HALF_W - 0.02, 0.055, 0] as const, size: [0.035, 0.11, GARDEN_HOUSE_INTERIOR_HALF_D * 2] as const },
      ].map((skirt, i) => (
        <mesh key={`skirting-${i}`} position={[skirt.pos[0], skirt.pos[1], skirt.pos[2]]} receiveShadow>
          <boxGeometry args={[skirt.size[0], skirt.size[1], skirt.size[2]]} />
          <BuildingMaterial surface="timber" color="#533722" size={[skirt.size[0] + skirt.size[2], 0.11]} roughness={0.8} />
        </mesh>
      ))}
      <InstancedBoxes items={rugFringe} surface="linen" repeat={[0.25, 0.5]} tint="#d8cbb2" roughness={0.95} castShadow={false} />

      {/* Living Room Woven Area Rug (West Wing) */}
      <mesh position={[-1.28, 0.008, -0.32]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1.95, 2.05]} />
        <BuildingMaterial surface="rug-pattern" color={rugPalette.outer} repeat={[1, 1]} roughness={0.94} />
      </mesh>
      <mesh position={[-1.28, 0.011, -0.32]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1.64, 1.74]} />
        <BuildingMaterial surface="carpet" color={rugPalette.inner} size={[1.64, 1.74]} roughness={0.94} />
      </mesh>

      {/* Study / Sunroom Runner Rug (East Wing) */}
      <mesh position={[1.18, 0.008, 0.05]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1.42, 2.35]} />
        <BuildingMaterial surface="rug-pattern" color={rugPalette.outer} repeat={[1, 1]} roughness={0.94} />
      </mesh>
      <mesh position={[1.18, 0.011, 0.05]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1.16, 2.05]} />
        <BuildingMaterial surface="carpet" color={rugPalette.inner} size={[1.16, 2.05]} roughness={0.94} />
      </mesh>

      {/* Interior Timber Partition Walls & Open Central Archway */}
      {/* North-Center Partition */}
      <mesh position={[0.08, 0.92, -1.58]} castShadow receiveShadow>
        <boxGeometry args={[0.12, 1.84, 0.86]} />
        <BuildingMaterial surface="board-batten" color="#674831" size={[0.86, 1.84]} roughness={0.84} />
      </mesh>
      {/* South-Center Partition */}
      <mesh position={[0.08, 0.92, 1.63]} castShadow receiveShadow>
        <boxGeometry args={[0.12, 1.84, 0.76]} />
        <BuildingMaterial surface="board-batten" color="#674831" size={[0.86, 1.84]} roughness={0.84} />
      </mesh>
      {/* Overhead Archway Timber Beam spanning the wide passage */}
      <mesh position={[0.08, GARDEN_HOUSE_WALL_HEIGHT - 0.16, 0.05]} castShadow>
        <boxGeometry args={[0.14, 0.18, 2.48]} />
        <BuildingMaterial surface="timber" color="#583c26" size={[2.48, 0.18]} roughness={0.82} />
      </mesh>
      {/* Durchgangspfosten mit Konsolen unter dem Architrav */}
      {[-1.16, 1.26].map((pz, i) => (
        <group key={`arch-post-${i}`}>
          <mesh position={[0.08, 1.12, pz]} castShadow receiveShadow>
            <boxGeometry args={[0.16, 2.24, 0.16]} />
            <BuildingMaterial surface="timber-vertical" color="#533722" size={[0.16, 2.24]} roughness={0.8} />
          </mesh>
          <mesh position={[0.08, 0.06, pz]} castShadow>
            <boxGeometry args={[0.22, 0.12, 0.22]} />
            <BuildingMaterial surface="timber" color="#4a3121" size={[0.22, 0.12]} roughness={0.84} />
          </mesh>
          <mesh position={[0.08, 2.16, pz]} castShadow>
            <boxGeometry args={[0.22, 0.1, 0.22]} />
            <BuildingMaterial surface="timber" color="#4a3121" size={[0.22, 0.1]} roughness={0.84} />
          </mesh>
        </group>
      ))}
      {/* East Wing Half-Wall Divider between Study & Sunroom */}
      <group position={[1.805, 0, 0.06]}>
        <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.21, 1.04, 0.12]} />
          <BuildingMaterial surface="board-batten" color="#674831" size={[1.21, 1.04]} roughness={0.84} />
        </mesh>
        <mesh position={[0, 1.06, 0]} castShadow>
          <boxGeometry args={[1.24, 0.06, 0.16]} />
          <BuildingMaterial surface="timber" color="#533722" size={[1.24, 0.06]} roughness={0.8} />
        </mesh>
        {/* Kassettierung der Halbwand + Endpfosten mit Kugelknauf */}
        {[-0.3, 0.3].map((px, i) => (
          <mesh key={`panel-${i}`} position={[px, 0.52, 0.068]} receiveShadow>
            <boxGeometry args={[0.46, 0.72, 0.02]} />
            <BuildingMaterial surface="timber" color="#7a5638" size={[0.46, 0.72]} roughness={0.82} />
          </mesh>
        ))}
        <mesh position={[-0.62, 0.58, 0]} castShadow>
          <boxGeometry args={[0.11, 1.16, 0.15]} />
          <BuildingMaterial surface="timber-vertical" color="#533722" size={[0.11, 1.16]} roughness={0.8} />
        </mesh>
        <mesh position={[-0.62, 1.15, 0]} geometry={interiorCraftGeos.halfWallFinial} castShadow>
          <BuildingMaterial surface="timber-vertical" color="#533722" size={[0.13, 0.14]} roughness={0.8} />
        </mesh>
      </group>

      {/* ROOM 1 (NW): Wohn- & Schlafzimmer */}
      {/* Cozy Timber Bed / Daybed */}
      <group
        position={[-1.72, 0, -1.32]}
        onClick={handleZoneClick(() => lieInBedAndSleep())}
        {...pointerHandlers}
      >
        <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.14, 0.26, 0.72]} />
          <BuildingMaterial surface="timber" color="#67462d" size={[1.14, 0.26]} roughness={0.8} />
        </mesh>
        {/* Headboard */}
        <mesh position={[-0.53, 0.48, 0]} castShadow>
          <boxGeometry args={[0.08, 0.68, 0.74]} />
          <BuildingMaterial surface="timber" color="#593b24" size={[0.74, 0.68]} roughness={0.82} />
        </mesh>
        {/* Soft cream mattress */}
        <mesh position={[0.02, 0.33, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.06, 0.15, 0.66]} />
          <BuildingMaterial surface="linen" color="#eee6d8" size={[1.06, 0.15]} roughness={0.92} />
        </mesh>
        {/* Knit throw blanket */}
        <mesh position={[0.28, 0.42, 0]} castShadow>
          <boxGeometry args={[0.5, 0.06, 0.68]} />
          <BuildingMaterial surface="quilt" color="#c88c7f" size={[0.5, 0.68]} roughness={0.94} />
        </mesh>
        {/* Bettpfosten mit Kugelknäufen + Fußbrett + Seitenleisten */}
        {[-0.53, 0.53].map((px) =>
          [-0.34, 0.34].map((pz) => (
            <group key={`bed-post-${px}-${pz}`} position={[px, 0, pz]}>
              <mesh position={[0, 0.42, 0]} castShadow>
                <boxGeometry args={[0.07, 0.84, 0.07]} />
                <BuildingMaterial surface="timber-vertical" color="#533722" size={[0.07, 0.84]} roughness={0.8} />
              </mesh>
              <mesh position={[0, 0.84, 0]} geometry={interiorCraftGeos.bedPostFinial} castShadow>
                <BuildingMaterial surface="timber-vertical" color="#533722" size={[0.1, 0.12]} roughness={0.8} />
              </mesh>
            </group>
          )),
        )}
        <mesh position={[0.53, 0.34, 0]} castShadow>
          <boxGeometry args={[0.06, 0.42, 0.68]} />
          <BuildingMaterial surface="timber" color="#593b24" size={[0.68, 0.42]} roughness={0.82} />
        </mesh>
        {/* Umgeschlagene Deckenkante mit Nahtstreifen */}
        <mesh position={[0.05, 0.455, 0]} castShadow>
          <boxGeometry args={[0.09, 0.035, 0.68]} />
          <BuildingMaterial surface="linen" color="#e3d3bd" size={[0.68, 0.035]} roughness={0.92} />
        </mesh>
        {/* Pillows: vollständig auf der Matratze, ohne Kopfteil- oder
            Bettkanten-Kontakt (placementGeometry) */}
        {BED_PILLOWS.map((pillow, i) => (
          <Cushion
            key={`bed-pillow-${i}`}
            fabric="linen"
            size={pillow.size}
            color={pillow.color}
            position={pillow.position}
            rotation={pillow.rotation}
          />
        ))}
      </group>

      {/* Bedside Table & Warm Lantern Lamp */}
      <group position={[-0.92, 0, -1.72]}>
        <mesh position={[0, 0.26, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.36, 0.52, 0.36]} />
          <BuildingMaterial surface="timber" color="#64442c" size={[0.36, 0.52]} roughness={0.82} />
        </mesh>
        {/* Schubladenfront mit Knopf + Tischplatte mit Profilkante */}
        <mesh position={[0, 0.545, 0]} castShadow>
          <boxGeometry args={[0.42, 0.04, 0.42]} />
          <BuildingMaterial surface="timber" color="#533722" size={[0.42, 0.04]} roughness={0.78} />
        </mesh>
        <mesh position={[0, 0.36, 0.185]} castShadow>
          <boxGeometry args={[0.28, 0.18, 0.025]} />
          <BuildingMaterial surface="timber" color="#7a5638" size={[0.28, 0.18]} roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.36, 0.197]} geometry={interiorCraftGeos.drawerKnob}>
          <BuildingMaterial surface="metal" color="#cca252" size={[0.28, 0.18]} roughness={0.28} metalness={0.84} />
        </mesh>
        <mesh position={[0, 0.66, 0]} castShadow>
          <cylinderGeometry args={[0.075, 0.085, 0.17, 10]} />
          <GlassMaterial variant="gableWarm" emissive={lampEmissive} emissiveIntensity={0.75} opacity={0.88} />
        </mesh>
        {/* Laternenkäfig: Deckel, Boden, Streben, Henkel */}
        <mesh position={[0, 0.765, 0]} castShadow>
          <coneGeometry args={[0.105, 0.07, 10]} />
          <BuildingMaterial surface="metal" color="#3a3d40" size={[0.66, 0.07]} roughness={0.42} metalness={0.8} />
        </mesh>
        <mesh position={[0, 0.565, 0]} castShadow>
          <cylinderGeometry args={[0.1, 0.09, 0.03, 10]} />
          <BuildingMaterial surface="metal" color="#3a3d40" size={[0.628, 0.03]} roughness={0.42} metalness={0.8} />
        </mesh>
        {[0, 1.57, 3.14, 4.71].map((a, i) => (
          <mesh key={i} position={[Math.cos(a) * 0.088, 0.66, Math.sin(a) * 0.088]}>
            <boxGeometry args={[0.012, 0.2, 0.012]} />
            <BuildingMaterial surface="metal" color="#3a3d40" size={[0.012, 0.2]} roughness={0.42} metalness={0.8} />
          </mesh>
        ))}
      </group>

      {/* Cozy Stone Hearth Fireplace */}
      <group
        position={[-0.44, 0, -1.78]}
        onClick={handleZoneClick(() =>
          setActionFeedback('Im Kamin knistert wohlig warmes Holzfeuer.'),
        )}
        {...pointerHandlers}
      >
        <mesh position={[0, 0.56, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.72, 1.12, 0.42]} />
          <BuildingMaterial surface="sandstone" color="#7e7970" size={[0.72, 1.12]} roughness={0.92} />
        </mesh>
        {/* Mantel shelf */}
        <mesh position={[0, 1.06, 0.04]} castShadow>
          <boxGeometry args={[0.8, 0.07, 0.48]} />
          <BuildingMaterial surface="timber" color="#583b26" size={[0.8, 0.07]} roughness={0.8} />
        </mesh>
        {/* Glowing hearth firebox */}
        <mesh position={[0, 0.3, 0.17]}>
          <boxGeometry args={[0.42, 0.36, 0.12]} />
          <meshStandardMaterial
            color="#4a2216"
            emissive="#ff7f36"
            emissiveIntensity={1.1}
            roughness={0.6}
          />
        </mesh>
        {/* Herdplatte, Keilsteinbogen, Scheite und Feuerböcke */}
        <mesh position={[0, 0.018, 0.34]} receiveShadow castShadow>
          <boxGeometry args={[0.92, 0.036, 0.42]} />
          <BuildingMaterial surface="stone-flags" color="#7d7970" size={[0.92, 0.42]} roughness={0.88} />
        </mesh>
        <group position={[0, 0.34, 0.225]}>
          <VoussoirArch radius={0.27} depth={0.07} color="#8d897e" tier={detailTier} />
        </group>
        {[-0.09, 0.02, 0.1].map((lx, i) => (
          <mesh key={`log-${i}`} position={[lx, 0.14 + (i === 1 ? 0.07 : 0), 0.2]} rotation={[0, 0.3 - i * 0.25, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.045, 0.05, 0.34, 9]} />
            <BuildingMaterial surface="bark" color="#4c3524" size={[0.283, 0.34]} roughness={0.94} />
          </mesh>
        ))}
        {[-0.16, 0.16].map((ax, i) => (
          <group key={`andiron-${i}`} position={[ax, 0.05, 0.26]}>
            <mesh position={[0, 0.09, 0]} castShadow>
              <cylinderGeometry args={[0.014, 0.014, 0.18, 8]} />
              <BuildingMaterial surface="metal" color="#2c2f33" size={[0.088, 0.18]} roughness={0.4} metalness={0.85} />
            </mesh>
            <mesh position={[0, 0.175, 0]} geometry={interiorCraftGeos.andironFinial} castShadow>
              <BuildingMaterial surface="metal" color="#8a6f3f" size={[0.06, 0.07]} roughness={0.3} metalness={0.85} />
            </mesh>
          </group>
        ))}
        {[-0.3, 0.3].map((cx, i) => (
          <mesh key={`mantel-corbel-${i}`} position={[cx, 0.96, 0.18]} rotation={[0.6, 0, 0]} castShadow>
            <boxGeometry args={[0.07, 0.2, 0.07]} />
            <BuildingMaterial surface="timber" color="#533722" size={[0.07, 0.2]} roughness={0.82} />
          </mesh>
        ))}
        {/* Mantel candles */}
        {[-0.22, 0.22].map((cx, idx) => (
          <mesh key={idx} position={[cx, 1.16, 0.1]} castShadow>
            <cylinderGeometry args={[0.032, 0.035, 0.12, 8]} />
            <meshStandardMaterial
              color="#fff5df"
              emissive={lampEmissive}
              emissiveIntensity={0.65}
            />
          </mesh>
        ))}
      </group>

      {/* Reading Armchair & Round Tea Table */}
      <group
        position={[-1.92, 0, 0.18]}
        rotation={[0, 0.32, 0]}
        onClick={handleZoneClick(() => {
          const baseGroundY =
            getFirstMeadowHeight(GARDEN_HOUSE_CENTER.x, GARDEN_HOUSE_CENTER.z) - 0.04;
          const floorWorldY = baseGroundY + GARDEN_HOUSE_FLOOR_LOCAL_Y;
          sitOnTarget({
            label: 'den Lesesessel',
            seatX: GARDEN_HOUSE_CENTER.x - 1.88,
            seatY: floorWorldY + getSitRootYForSurface(ARMCHAIR_CUSHION_TOP_Y),
            seatZ: GARDEN_HOUSE_CENTER.z + 0.17,
            seatYaw: Math.PI / 2 + 0.32,
            returnX: GARDEN_HOUSE_CENTER.x - 1.28,
            returnZ: GARDEN_HOUSE_CENTER.z + 0.18,
          });
        })}
        {...pointerHandlers}
      >
        <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.62, 0.24, 0.6]} />
          <BuildingMaterial surface="velvet" color="#8f6c58" size={[0.62, 0.6]} roughness={0.96} />
        </mesh>
        <mesh position={[-0.24, 0.5, 0]} castShadow>
          <boxGeometry args={[0.14, 0.36, 0.6]} />
          <BuildingMaterial surface="velvet" color="#7c5c49" size={[0.6, 0.36]} roughness={0.96} />
        </mesh>
        <mesh position={[0.06, 0.42, -0.25]} castShadow>
          <boxGeometry args={[0.46, 0.2, 0.1]} />
          <BuildingMaterial surface="velvet" color="#7c5c49" size={[0.46, 0.2]} roughness={0.96} />
        </mesh>
        <mesh position={[0.06, 0.42, 0.25]} castShadow>
          <boxGeometry args={[0.46, 0.2, 0.1]} />
          <BuildingMaterial surface="velvet" color="#7c5c49" size={[0.46, 0.2]} roughness={0.96} />
        </mesh>
        {/* Sitzkissen, gerollte Armlehnen, gedrechselte Füße, drapiertes Plaid */}
        <Cushion
          fabric="velvet"
          size={ARMCHAIR_CUSHION.size}
          color={ARMCHAIR_CUSHION.color}
          position={ARMCHAIR_CUSHION.position}
          rotation={ARMCHAIR_CUSHION.rotation}
        />
        {[-0.25, 0.25].map((az, i) => (
          <group key={`arm-roll-${i}`}>
            <mesh position={[0.06, 0.52, az]} rotation={[0, 0, Math.PI / 2]} castShadow>
              <cylinderGeometry args={[0.06, 0.06, 0.46, 16]} />
              <BuildingMaterial surface="velvet" color="#7c5c49" size={[0.377, 0.46]} roughness={0.96} />
            </mesh>
            <mesh position={[0.29, 0.52, az]} scale={[0.35, 1, 1]} castShadow>
              <sphereGeometry args={[0.059, 12, 10]} />
              <BuildingMaterial surface="velvet" color="#7c5c49" size={[0.12, 0.12]} roughness={0.96} />
            </mesh>
          </group>
        ))}
        {[[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]].map(([lx, lz], i) => (
          <group key={`chair-leg-${i}`} position={[lx, 0, lz]}>
            <TurnedLeg height={0.14} radius={0.035} color="#4a3121" />
          </group>
        ))}
        <mesh geometry={interiorCraftGeos.armrestPlaid} castShadow receiveShadow>
          <BuildingMaterial surface="quilt" color="#b58a7a" size={[0.42, 0.3]} roughness={0.94} />
        </mesh>
      </group>
      <group position={[-1.18, 0, 0.12]}>
        <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.27, 0.27, 0.045, 16]} />
          <BuildingMaterial surface="timber" color="#7a563a" size={[1.7, 0.045]} roughness={0.66} />
        </mesh>
        <TurnedLeg height={0.35} radius={0.11} color="#5a3f2b" />
        <mesh position={[0, 0.385, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.265, 0.012, 8, 28]} />
          <BuildingMaterial surface="timber" color="#8a6544" size={[1.67, 0.024]} roughness={0.72} />
        </mesh>
        {/* Fresh flower vase (interactive teacup rendered by WorldThemedDecorAndInteractions) */}
        {houseInterior.freshBouquets && (
          <group position={[0.08, 0.4, -0.05]}>
            <mesh position={[0, 0.07, 0]} castShadow>
              <cylinderGeometry args={[0.045, 0.036, 0.14, 10]} />
              <BuildingMaterial surface="ceramic" color="#e6ded0" size={[0.283, 0.14]} roughness={0.5} />
            </mesh>
            <mesh position={[0, 0.135, 0]} geometry={bouquetGeo} castShadow>
              <meshStandardMaterial vertexColors roughness={0.68} />
            </mesh>
          </group>
        )}
      </group>

      {/* Photo Gallery Wall */}
      {/* Fotos laden asynchron nach — nicht batchen, sonst bliebe
          der Platzhalter im gemergten Mesh stehen. */}
      <group name={NO_STATIC_BATCH_NAME}>
        <HousePhotoWall />
      </group>

      {/* ROOM 2 (NE): Arbeits- & Lesezimmer + Dachboden-Leiter */}
      {/* Tall Packed Bookshelf */}
      <group position={[1.22, 0, -1.82]}>
        {/* Hohler Korpus statt massivem Kasten: Bücher stehen im
            offenen Innenraum, nicht im Inneren eines Vollkörpers */}
        {buildHollowCarcass({
          width: 1.02,
          height: 1.68,
          depth: 0.32,
          centerY: 0.84,
          thickness: 0.04,
        }).map((part) => (
          <mesh
            key={`bookshelf-${part.name}`}
            position={part.position}
            castShadow
            receiveShadow
          >
            <boxGeometry args={part.size} />
            <BuildingMaterial
              surface={part.name === 'back' ? 'board-batten' : part.size[1] > part.size[0] ? 'timber-vertical' : 'timber'}
              color={part.name === 'back' ? '#5d4029' : '#684931'}
              size={[part.size[0], part.size[1]]}
              roughness={0.8}
            />
          </mesh>
        ))}
        {[0.42, 0.84, 1.26].map((sy, idx) => (
          <mesh key={idx} position={[0, sy, 0.01]} castShadow>
            <boxGeometry args={[0.94, 0.035, 0.26]} />
            <BuildingMaterial surface="timber" color="#7a563a" size={[0.94, 0.035]} roughness={0.78} />
          </mesh>
        ))}
        {/* Dichte Bücherreihen auf allen Böden (instanziert) */}
        <BookRow width={0.88} seed={11} tier={detailTier} position={[0, 1.2775, 0.03]} />
        <BookRow width={0.88} seed={47} tier={detailTier} position={[0, 0.8575, 0.03]} />
        <BookRow width={0.62} seed={83} tier={detailTier} position={[-0.13, 0.4375, 0.03]} />
        {/* Liegender Stapel + Buchstütze unten rechts */}
        {[0, 1, 2].map((i) => (
          <mesh key={`stack-${i}`} position={[0.33, 0.4575 + i * 0.045, 0.03]} rotation={[0, (i - 1) * 0.14, 0]} castShadow>
            <boxGeometry args={[0.24, 0.04, 0.17]} />
            <BuildingMaterial surface="book-cloth" color={BOOK_COLORS[i + 2]} size={[0.24, 0.17]} roughness={0.88} />
          </mesh>
        ))}
        <mesh position={[0.18, 0.5175, 0.03]} castShadow>
          <boxGeometry args={[0.025, 0.16, 0.18]} />
          <BuildingMaterial surface="metal" color="#8a6f3f" size={[0.18, 0.16]} roughness={0.32} metalness={0.82} />
        </mesh>
        {/* Gesims, Sockel und Rahmenstiles des Regals */}
        <mesh position={[0, 1.71, 0.02]} castShadow>
          <boxGeometry args={[1.1, 0.07, 0.38]} />
          <BuildingMaterial surface="timber" color="#533722" size={[1.1, 0.07]} roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.045, 0.02]} castShadow>
          <boxGeometry args={[1.08, 0.09, 0.37]} />
          <BuildingMaterial surface="timber" color="#533722" size={[1.08, 0.09]} roughness={0.82} />
        </mesh>
        {[-0.5, 0.5].map((px, i) => (
          <mesh key={`shelf-stile-${i}`} position={[px, 0.86, 0.165]} castShadow>
            <boxGeometry args={[0.05, 1.62, 0.035]} />
            <BuildingMaterial surface="timber" color="#7a5638" size={[0.05, 1.62]} roughness={0.8} />
          </mesh>
        ))}
      </group>

      {/* Wooden Attic Ladder leading up to the Dachboden */}
      <group
        position={[0.36, 0, -1.62]}
        onClick={handleZoneClick(() => setGardenHouseFloor('attic'))}
        {...pointerHandlers}
      >
        <mesh position={[-0.19, 1.14, 0]} rotation={[0.14, 0, 0]} castShadow>
          <boxGeometry args={[0.045, 2.34, 0.065]} />
          <BuildingMaterial surface="timber-vertical" color="#7a563b" size={[0.045, 2.34]} roughness={0.8} />
        </mesh>
        <mesh position={[0.19, 1.14, 0]} rotation={[0.14, 0, 0]} castShadow>
          <boxGeometry args={[0.045, 2.34, 0.065]} />
          <BuildingMaterial surface="timber-vertical" color="#7a563b" size={[0.045, 2.34]} roughness={0.8} />
        </mesh>
        {[0.28, 0.62, 0.96, 1.3, 1.64, 1.98].map((ry, idx) => (
          <mesh
            key={idx}
            position={[0, ry, 0.16 - ry * 0.14]}
            rotation={[0, 0, Math.PI / 2]}
            castShadow
          >
            <cylinderGeometry args={[0.024, 0.024, 0.38, 10]} />
            <BuildingMaterial surface="timber-vertical" color="#8f6647" size={[0.15, 0.38]} roughness={0.72} />
          </mesh>
        ))}
        {/* Wandhaken oben + Gummifüße unten */}
        {[-0.19, 0.19].map((hx, i) => (
          <group key={`ladder-hook-${i}`}>
            <mesh position={[hx, 2.28, -0.2]} rotation={[0.5, 0, 0]} castShadow>
              <cylinderGeometry args={[0.014, 0.014, 0.18, 8]} />
              <BuildingMaterial surface="metal" color="#3a3d40" size={[0.088, 0.18]} roughness={0.42} metalness={0.8} />
            </mesh>
            <mesh position={[hx, 0.025, 0.17]} castShadow>
              <boxGeometry args={[0.07, 0.05, 0.11]} />
              <BuildingMaterial surface="leather" color="#33302c" size={[0.07, 0.11]} roughness={0.9} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Working Desk with Garden Journal, Sliding Drawer & Toggleable Brass Lamp */}
      <group
        position={[1.86, 0, -0.92]}
        rotation={[0, -Math.PI / 2, 0]}
      >
        <mesh
          position={[0, 0.54, 0]}
          castShadow
          receiveShadow
          onClick={handleZoneClick(() => openJournal('memories', 'moments'))}
          {...pointerHandlers}
        >
          <boxGeometry args={[1.04, 0.065, 0.64]} />
          <BuildingMaterial surface="timber" color="#724f35" size={[1.04, 0.065]} roughness={0.68} />
        </mesh>
        {[
          [-0.45, 0.26, -0.25],
          [0.45, 0.26, -0.25],
          [-0.45, 0.26, 0.25],
          [0.45, 0.26, 0.25],
        ].map(([lx, ly, lz], i) => (
          <mesh key={i} position={[lx, ly, lz]} castShadow>
            <boxGeometry args={[0.065, 0.52, 0.065]} />
            <BuildingMaterial surface="timber" color="#4f3624" size={[0.065, 0.52]} roughness={0.82} />
          </mesh>
        ))}
        {/* Interactive Sliding Study Drawer */}
        <group
          ref={deskDrawerRef}
          name={NO_STATIC_BATCH_NAME}
          position={[0, 0.45, 0]}
          onClick={handleZoneClick(() => toggleOpenedWorldObject('open-gh-drawer'))}
          {...pointerHandlers}
        >
          {/* Hohler Schubladenkasten (Boden, Seiten, Rückwand) statt
              Vollkörper: Der Brief liegt darin, nicht auf einem Block,
              und schiebt sich geschlossen unter die Tischplatte. */}
          <mesh position={[0, -0.045, 0.16]} castShadow receiveShadow>
            <boxGeometry args={[0.52, 0.02, 0.32]} />
            <BuildingMaterial surface="timber" color="#63422b" size={[0.52, 0.02]} roughness={0.78} />
          </mesh>
          {[-0.26, 0.26].map((sx, i) => (
            <mesh key={`drawer-side-${i}`} position={[sx, 0, 0.16]} castShadow>
              <boxGeometry args={[0.02, 0.09, 0.32]} />
              <BuildingMaterial surface="timber" color="#6e4a30" size={[0.32, 0.09]} roughness={0.78} />
            </mesh>
          ))}
          <mesh position={[0, 0, 0.01]} castShadow>
            <boxGeometry args={[0.52, 0.09, 0.02]} />
            <BuildingMaterial surface="timber" color="#6e4a30" size={[0.52, 0.09]} roughness={0.78} />
          </mesh>
          <mesh position={[0, 0, 0.34]} castShadow>
            <boxGeometry args={[0.6, 0.12, 0.03]} />
            <BuildingMaterial surface="timber" color="#7a5337" size={[0.6, 0.12]} roughness={0.72} />
          </mesh>
          {/* Brass drawer pull */}
          <mesh position={[0, 0, 0.354]} geometry={interiorCraftGeos.drawerKnob}>
            <BuildingMaterial surface="metal" color="#cca252" size={[0.6, 0.12]} roughness={0.28} metalness={0.84} />
          </mesh>
          {/* Pressed clover letter tucked inside drawer */}
          <mesh position={[0.04, -0.028, 0.16]} rotation={[0, 0.18, 0]}>
            <boxGeometry args={[0.22, 0.012, 0.16]} />
            <BuildingMaterial surface="paper" color="#f5ecd4" size={[0.22, 0.16]} roughness={0.9} />
          </mesh>
        </group>
        {/* Wooden Stool */}
        <group position={[-0.08, 0, 0.44]}>
          <mesh position={[0, 0.31, 0]} castShadow>
            <cylinderGeometry args={[0.17, 0.17, 0.04, 12]} />
            <BuildingMaterial surface="timber" color="#755237" size={[1.07, 0.04]} roughness={0.72} />
          </mesh>
          <mesh position={[0, 0.155, 0]} castShadow>
            <cylinderGeometry args={[0.04, 0.09, 0.31, 8]} />
            <BuildingMaterial surface="timber" color="#4e3523" size={[0.251, 0.31]} roughness={0.84} />
          </mesh>
        </group>
        {/* Open Journal */}
        <mesh
          position={[0.02, 0.59, 0.04]}
          castShadow
          onClick={handleZoneClick(() => openJournal('memories', 'moments'))}
          {...pointerHandlers}
        >
          <boxGeometry args={[0.34, 0.036, 0.24]} />
          <BuildingMaterial surface="paper" color="#f6f0df" size={[0.34, 0.24]} roughness={0.9} />
        </mesh>
        {/* Journal-Schriftlinien, Tintenfass und Feder */}
        {[-0.06, -0.02, 0.02, 0.06].map((lz, i) => (
          <mesh key={`journal-line-${i}`} position={[-0.06, 0.612, 0.04 + lz]}>
            <boxGeometry args={[0.12, 0.004, 0.012]} />
            <BuildingMaterial surface="timber" color="#8a7a62" size={[0.12, 0.004]} roughness={0.9} />
          </mesh>
        ))}
        <mesh position={[0.3, 0.6, 0.14]} castShadow>
          <cylinderGeometry args={[0.032, 0.038, 0.055, 10]} />
          <BuildingMaterial surface="ceramic" color="#2e3a4a" size={[0.2, 0.055]} roughness={0.22} />
        </mesh>
        <mesh position={[0.24, 0.6, 0.1]} rotation={[0, 0.6, 1.25]} castShadow>
          <coneGeometry args={[0.02, 0.2, 8]} />
          <BuildingMaterial surface="linen" color="#e9e2d4" size={[0.126, 0.2]} roughness={0.9} />
        </mesh>
        {/* Toggleable Brass Desk Lamp */}
        <group
          onClick={handleZoneClick(() => toggleWorldLight('light-gh-desk'))}
          {...pointerHandlers}
        >
          <mesh position={[0.34, 0.6, -0.15]} castShadow>
            <cylinderGeometry args={[0.07, 0.085, 0.04, 10]} />
            <BuildingMaterial surface="metal" color="#bfa05e" size={[0.44, 0.04]} roughness={0.32} metalness={0.78} />
          </mesh>
          <mesh position={[0.34, 0.74, -0.15]} castShadow>
            <cylinderGeometry args={[0.016, 0.016, 0.26, 8]} />
            <BuildingMaterial surface="metal" color="#bfa05e" size={[0.101, 0.26]} roughness={0.34} metalness={0.78} />
          </mesh>
          <mesh position={[0.31, 0.87, -0.12]}>
            <coneGeometry args={[0.11, 0.12, 12]} />
            <BuildingMaterial
              surface="metal"
              color={deskLampOn ? '#f6dfaa' : '#857d6e'}
              size={[0.5, 0.14]}
              roughness={0.42}
              metalness={0.5}
              emissive={deskLampOn ? lampEmissive : undefined}
              emissiveIntensity={deskLampOn ? 0.55 : 0}
              side={THREE.DoubleSide}
            />
          </mesh>
          {deskLampOn && (
            <pointLight
              position={[0.31, 0.78, -0.1]}
              color={lampEmissive}
              intensity={0.75}
              distance={3.2}
              decay={2}
            />
          )}
        </group>
      </group>

      {/* ROOM 3 (SE): Botanisches Wintergarten-Eck & Gestaltungsecke */}
      {/* Interior Customizer Easel / Design Board */}
      <group
        position={[0.48, 0, 1.68]}
        rotation={[0, -0.2, 0]}
        onClick={handleZoneClick(() => openHouseCustomizer())}
        {...pointerHandlers}
      >
        <mesh position={[-0.14, 0.52, -0.04]} rotation={[0.14, 0, -0.08]} castShadow>
          <boxGeometry args={[0.04, 1.06, 0.04]} />
          <BuildingMaterial surface="timber" color="#67462d" size={[0.04, 1.06]} roughness={0.82} />
        </mesh>
        <mesh position={[0.14, 0.52, -0.04]} rotation={[0.14, 0, 0.08]} castShadow>
          <boxGeometry args={[0.04, 1.06, 0.04]} />
          <BuildingMaterial surface="timber" color="#67462d" size={[0.04, 1.06]} roughness={0.82} />
        </mesh>
        <mesh position={[0, 0.52, 0.14]} rotation={[-0.24, 0, 0]} castShadow>
          <boxGeometry args={[0.04, 1.06, 0.04]} />
          <BuildingMaterial surface="timber" color="#583c26" size={[0.04, 1.06]} roughness={0.84} />
        </mesh>
        {/* Ablageleiste + Querstrebe der Staffelei */}
        <mesh position={[0, 0.5, -0.06]} rotation={[0.12, 0, 0]} castShadow>
          <boxGeometry args={[0.44, 0.035, 0.07]} />
          <BuildingMaterial surface="timber" color="#67462d" size={[0.44, 0.035]} roughness={0.82} />
        </mesh>
        <mesh position={[0, 0.24, 0.02]} castShadow>
          <boxGeometry args={[0.36, 0.03, 0.03]} />
          <BuildingMaterial surface="timber" color="#583c26" size={[0.36, 0.03]} roughness={0.84} />
        </mesh>
        {/* Palette swatch canvas */}
        <mesh position={[0, 0.72, -0.02]} rotation={[0.12, 0, 0]} castShadow>
          <boxGeometry args={[0.38, 0.34, 0.035]} />
          <BuildingMaterial surface="linen" color="#f4ecdc" size={[0.38, 0.34]} roughness={0.88} />
        </mesh>
        {[
          [-0.09, 0.76, '#967050'],
          [0.02, 0.76, '#8ea387'],
          [0.11, 0.76, '#a69ab5'],
          [-0.05, 0.66, '#d9b5b9'],
          [0.06, 0.66, '#ffcf77'],
        ].map(([sx, sy, scol], idx) => (
          <mesh key={idx} position={[sx as number, sy as number, -0.04]} rotation={[0.12, 0, 0]}>
            <cylinderGeometry args={[0.036, 0.036, 0.015, 10]} />
            <BuildingMaterial surface="ceramic" color={scol as string} size={[0.07, 0.07]} roughness={0.45} />
          </mesh>
        ))}
      </group>

      {/* Large Sunny Botanical Plant Bench */}
      <group
        position={[1.52, 0, 1.7]}
        onClick={handleZoneClick(() => openJournal('lexikon'))}
        {...pointerHandlers}
      >
        <mesh position={[0, 0.38, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.32, 0.055, 0.52]} />
          <BuildingMaterial surface="timber" color="#8a6548" size={[1.32, 0.055]} roughness={0.78} />
        </mesh>
        <mesh position={[-0.54, 0.19, 0]} castShadow>
          <boxGeometry args={[0.07, 0.38, 0.44]} />
          <BuildingMaterial surface="timber" color="#735138" size={[0.44, 0.38]} roughness={0.84} />
        </mesh>
        <mesh position={[0.54, 0.19, 0]} castShadow>
          <boxGeometry args={[0.07, 0.38, 0.44]} />
          <BuildingMaterial surface="timber" color="#735138" size={[0.44, 0.38]} roughness={0.84} />
        </mesh>

        {/* Untere Lattenablage mit Ersatz-Töpfen */}
        {[0, 1, 2, 3].map((i) => (
          <mesh key={`bench-slat-${i}`} position={[0, 0.12, -0.18 + i * 0.12]} castShadow>
            <boxGeometry args={[1.2, 0.03, 0.085]} />
            <BuildingMaterial surface="timber" color="#735138" size={[1.2, 0.03]} roughness={0.84} />
          </mesh>
        ))}
        {[-0.35, 0.05, 0.4].map((px, i) => (
          <mesh key={`spare-pot-${i}`} position={[px, 0.2, 0]} castShadow>
            <cylinderGeometry args={[0.075, 0.055, 0.13, 10]} />
            <BuildingMaterial surface={i === 1 ? 'ceramic' : 'terracotta'} color={i === 1 ? '#e0d6c2' : '#b06a4a'} size={[0.47, 0.13]} roughness={0.8} />
          </mesh>
        ))}
        {/* Terracotta Fern */}
        <group position={[-0.44, 0.41, 0.02]}>
          <mesh position={[0, 0.09, 0]} castShadow>
            <cylinderGeometry args={[0.11, 0.08, 0.18, 14]} />
            <BuildingMaterial surface="terracotta" color="#bc7353" size={[0.691, 0.18]} roughness={0.82} />
          </mesh>
          <mesh position={[0, 0.172, 0]} geometry={interiorCraftGeos.terracottaFern} castShadow>
            <meshStandardMaterial vertexColors roughness={0.76} />
          </mesh>
        </group>

        {/* Cream Ceramic Flowering Pot */}
        <group position={[-0.04, 0.41, -0.04]}>
          <mesh position={[0, 0.11, 0]} castShadow>
            <cylinderGeometry args={[0.1, 0.075, 0.22, 14]} />
            <BuildingMaterial surface="ceramic" color="#e6ded0" size={[0.628, 0.22]} roughness={0.58} />
          </mesh>
          <mesh position={[0, 0.212, 0]} geometry={interiorCraftGeos.ceramicBloomPot} castShadow>
            <meshStandardMaterial vertexColors roughness={0.74} />
          </mesh>
        </group>

        {/* Optional Fresh Sunroom Vase Bouquet */}
        {houseInterior.freshBouquets && (
          <group position={[0.28, 0.41, -0.03]}>
            <mesh position={[0, 0.1, 0]} castShadow>
              <cylinderGeometry args={[0.07, 0.055, 0.2, 14]} />
              <BuildingMaterial surface="ceramic" color="#87a9a5" size={[0.44, 0.2]} roughness={0.32} />
            </mesh>
            <mesh position={[0, 0.195, 0]} geometry={bouquetGeo} castShadow>
              <meshStandardMaterial vertexColors roughness={0.7} />
            </mesh>
          </group>
        )}

        {/* Brass Indoor Watering Can */}
        <group position={[0.5, 0.41, 0.06]} rotation={[0, -0.5, 0]} scale={0.76}>
          <WateringCanModel color="#c99f57" />
        </group>
      </group>

      {/* Herbal Apothecary Cabinet along Sunroom North Divider.
          Hohler Korpus: Früher war der Schrank ein massiver Kasten,
          Böden und Gläser steckten in seinem Inneren — nach dem
          Öffnen der Türen sah man nur die massive Frontfläche. */}
      <group
        position={[1.82, 0, 0.24]}
        onClick={handleZoneClick(() => toggleOpenedWorldObject('open-gh-cabinet'))}
        {...pointerHandlers}
      >
        {buildHollowCarcass({
          width: APOTHECARY_CABINET.width,
          height: APOTHECARY_CABINET.height,
          depth: APOTHECARY_CABINET.depth,
          centerY: APOTHECARY_CABINET.centerY,
          thickness: APOTHECARY_CABINET.thickness,
        }).map((part) => (
          <mesh
            key={`cabinet-${part.name}`}
            position={part.position}
            castShadow
            receiveShadow
          >
            <boxGeometry args={part.size} />
            <BuildingMaterial
              surface={part.name === 'back' ? 'board-batten' : part.size[1] > part.size[0] ? 'timber-vertical' : 'timber'}
              color={part.name === 'back' ? '#7d583a' : '#65462f'}
              size={[part.size[0], part.size[1]]}
              roughness={0.8}
            />
          </mesh>
        ))}
        {/* Regalböden, bündig an der Rückwand, Front hinter den Türen */}
        {APOTHECARY_CABINET.shelfTopYs.map((topY) => (
          <mesh
            key={`cabinet-shelf-${topY}`}
            position={[
              0,
              topY - APOTHECARY_CABINET.shelfThickness / 2,
              -0.0025,
            ]}
            castShadow
            receiveShadow
          >
            <boxGeometry
              args={[0.55, APOTHECARY_CABINET.shelfThickness, 0.185]}
            />
            <BuildingMaterial surface="timber" color="#7d583a" roughness={0.76} />
          </mesh>
        ))}
        {/* Apotheker-Gläser stehen auf Boden bzw. Regalböden */}
        {APOTHECARY_JARS.map(([jx, standY, jcol], idx) => (
          <group key={`cabinet-jar-${idx}`} position={[jx, standY, APOTHECARY_CABINET.jarZ]}>
            <mesh position={[0, APOTHECARY_CABINET.jarHeight / 2, 0]} castShadow>
              <cylinderGeometry
                args={[
                  APOTHECARY_CABINET.jarRadius - 0.004,
                  APOTHECARY_CABINET.jarRadius,
                  APOTHECARY_CABINET.jarHeight,
                  10,
                ]}
              />
              <BuildingMaterial surface="ceramic" color={jcol} size={[0.3, 0.16]} roughness={0.24} />
            </mesh>
            <mesh position={[0, APOTHECARY_CABINET.jarHeight + 0.012, 0]} castShadow>
              <cylinderGeometry args={[0.04, 0.04, 0.024, 10]} />
              <BuildingMaterial surface="timber" color="#533722" size={[0.251, 0.024]} roughness={0.7} />
            </mesh>
          </group>
        ))}
        {/* Gesims und Sockel, ohne koplanare Flächen zu den Türen */}
        <mesh position={[0, 1.15, 0]} castShadow>
          <boxGeometry args={[0.68, 0.06, 0.3]} />
          <BuildingMaterial surface="timber" color="#533722" size={[0.68, 0.06]} roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.03, 0]} castShadow>
          <boxGeometry args={[0.66, 0.06, 0.28]} />
          <BuildingMaterial surface="timber" color="#533722" size={[0.66, 0.06]} roughness={0.82} />
        </mesh>
        {/* Scharniertüren: Achse vor der Korpusfront, damit die
            Türkante beim Schwingen nie in den Korpus läuft */}
        {([-1, 1] as const).map((sd) => (
          <group
            key={`cabinet-door-${sd}`}
            ref={sd < 0 ? cabinetLeftDoorRef : cabinetRightDoorRef}
            name={NO_STATIC_BATCH_NAME}
            position={[
              sd * APOTHECARY_CABINET.doorPivotX,
              APOTHECARY_CABINET.centerY,
              APOTHECARY_CABINET.doorPivotZ,
            ]}
          >
            <mesh
              position={[-sd * (APOTHECARY_CABINET.doorPanelWidth / 2), 0, 0]}
              castShadow
              receiveShadow
            >
              <boxGeometry
                args={[
                  APOTHECARY_CABINET.doorPanelWidth,
                  APOTHECARY_CABINET.doorPanelHeight,
                  APOTHECARY_CABINET.doorPanelThickness,
                ]}
              />
              <BuildingMaterial surface="timber" color="#7b563a" roughness={0.76} />
            </mesh>
            {/* Füllung außen und innen, jeweils stolzer als das Blatt */}
            {[0.018, -0.018].map((pz) => (
              <mesh
                key={`cabinet-door-panel-${sd}-${pz}`}
                position={[-sd * (APOTHECARY_CABINET.doorPanelWidth / 2), 0.1, pz]}
                receiveShadow
              >
                <boxGeometry args={[0.19, 0.62, 0.012]} />
                <BuildingMaterial surface="timber" color="#8a6544" size={[0.19, 0.62]} roughness={0.78} />
              </mesh>
            ))}
            <mesh
              position={[
                -sd * (APOTHECARY_CABINET.doorPanelWidth - 0.045),
                0,
                0.017,
              ]}
              geometry={interiorCraftGeos.drawerKnob}
              castShadow
            >
              <BuildingMaterial surface="metal" color="#cca252" size={[0.19, 0.62]} roughness={0.3} metalness={0.82} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Wooden Storage Chest along East Sunroom Wall */}
      <group
        position={[2.12, 0, 0.78]}
        onClick={handleZoneClick(() => openJournal('pouch'))}
        {...pointerHandlers}
      >
        <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.44, 0.44, 0.78]} />
          <BuildingMaterial surface="timber" color="#785439" size={[0.78, 0.44]} roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.47, 0]} castShadow>
          <boxGeometry args={[0.47, 0.07, 0.81]} />
          <BuildingMaterial surface="timber" color="#8a6344" size={[0.81, 0.07]} roughness={0.75} />
        </mesh>
        <mesh position={[-0.24, 0.41, 0]} castShadow>
          <boxGeometry args={[0.025, 0.09, 0.08]} />
          <BuildingMaterial surface="metal" color="#cfa258" size={[0.025, 0.09]} roughness={0.28} metalness={0.82} />
        </mesh>
        {[-0.24, 0.24].map((bz, i) => (
          <mesh key={`chest-strap-${i}`} position={[0, 0.26, bz]} castShadow>
            <boxGeometry args={[0.465, 0.54, 0.05]} />
            <BuildingMaterial surface="metal" color="#3a3d40" size={[0.465, 0.54]} roughness={0.44} metalness={0.8} />
          </mesh>
        ))}
        <group position={[-0.25, 0.3, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <RingHandle position={[0, 0, 0]} radius={0.04} />
        </group>
      </group>

      {/* ROOM 4 (SW): Eingangsbereich & Haustierecke */}
      {/* Welcoming Entrance Mat */}
      <mesh position={[-1.3, 0.008, 1.78]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[0.92, 0.46]} />
        <BuildingMaterial surface="carpet" color="#a88662" size={[0.92, 0.46]} roughness={0.94} />
      </mesh>

      {/* Garderobenstaender oestlich der Tuer (frueher westlich mitten
          im Schwenkbereich des Tuerblatts) */}
      <group position={[GARDEN_HOUSE_COAT_STAND_LOCAL.x, 0, GARDEN_HOUSE_COAT_STAND_LOCAL.z]}>
        <mesh position={[0, 0.04, 0]} castShadow>
          <cylinderGeometry args={[0.18, 0.22, 0.07, 12]} />
          <BuildingMaterial surface="timber" color="#68472e" size={[1.13, 0.07]} roughness={0.84} />
        </mesh>
        <mesh position={[0, 0.76, 0]} castShadow>
          <cylinderGeometry args={[0.028, 0.036, 1.48, 8]} />
          <BuildingMaterial surface="timber-vertical" color="#7a5438" size={[0.176, 1.48]} roughness={0.82} />
        </mesh>
        {/* Garderobenhaken + Schal */}
        {[0.6, 2.4, 4.2].map((a, i) => (
          <mesh
            key={`coat-peg-${i}`}
            position={[Math.cos(a) * 0.09, 1.32, Math.sin(a) * 0.09]}
            rotation={[Math.sin(a) * 1.1, 0, -Math.cos(a) * 1.1]}
            castShadow
          >
            <cylinderGeometry args={[0.014, 0.018, 0.2, 8]} />
            <BuildingMaterial surface="timber" color="#7a5438" size={[0.088, 0.2]} roughness={0.82} />
          </mesh>
        ))}
        <mesh position={[0.14, 1.02, 0.05]} rotation={[0.08, 0.2, 0.12]} castShadow>
          <boxGeometry args={[0.11, 0.58, 0.035]} />
          <BuildingMaterial surface="twill" color="#9db08e" size={[0.11, 0.58]} roughness={0.94} />
        </mesh>
        {/* Woven straw garden hat on top peg */}
        <mesh position={[0.08, 1.46, 0.04]} rotation={[0.3, 0, -0.45]} castShadow>
          <cylinderGeometry args={[0.18, 0.2, 0.025, 14]} />
          <BuildingMaterial surface="linen" color="#dfcb9c" size={[1.13, 0.025]} roughness={0.9} />
        </mesh>
      </group>

      {/* Cozy Pet Cushion & Bowl */}
      <group
        position={[-2.06, 0, 1.05]}
        onClick={handleZoneClick(() => openJournal('memories', 'companions'))}
        {...pointerHandlers}
      >
        <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.28, 0.3, 0.08, 16]} />
          <BuildingMaterial surface="boucle" color="#b48d6d" size={[1.76, 0.08]} roughness={0.95} />
        </mesh>
        <mesh position={[0, 0.075, 0]} receiveShadow>
          <cylinderGeometry args={[0.21, 0.22, 0.04, 14]} />
          <BuildingMaterial surface="linen" color="#f3e8d7" size={[1.32, 0.04]} roughness={0.95} />
        </mesh>
        <mesh position={[0.16, 0.035, 0.28]} castShadow>
          <cylinderGeometry args={[0.08, 0.065, 0.065, 12]} />
          <BuildingMaterial surface="ceramic" color="#87a9a5" size={[0.5, 0.065]} roughness={0.32} />
        </mesh>
        <mesh position={[0.16, 0.062, 0.28]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.065, 12]} />
          <BuildingMaterial surface="ceramic" color="#679ea3" size={[0.13, 0.13]} roughness={0.18} />
        </mesh>
      </group>


      {/* Punkt 13: Detail-Lage (instanziert je Material) */}
      <InstancedBoxes items={detailLayout.timber} surface="timber" repeat={[0.5, 0.5]} tint="#e9e2d4" roughness={0.82} />
      <InstancedBoxes items={detailLayout.textile} surface="twill" repeat={[1, 1]} tint="#e9e2d4" roughness={0.94} castShadow={false} />
      <InstancedBoxes items={detailLayout.ceramic} surface="ceramic" repeat={[0.5, 0.5]} tint="#e9e2d4" roughness={0.32} />
      <InstancedBoxes items={detailLayout.metal} surface="metal" repeat={[0.5, 0.5]} tint="#c9c2b2" roughness={0.42} metalness={0.72} />
      <InstancedBoxes items={detailLayout.paper} surface="paper" repeat={[0.5, 0.5]} tint="#e9e2d4" roughness={0.9} castShadow={false} />
      <InstancedBoxes items={detailLayout.stone} surface="stone" repeat={[0.5, 0.5]} tint="#e9e2d4" roughness={0.92} />

      {/* Pendelleuchte über dem Teetisch, am Deckenbalken verankert */}
      <group position={[-1.18, 0, 0.12]}>
        <mesh position={[0, 1.88, 0]}>
          <cylinderGeometry args={[0.008, 0.008, 0.38, 8]} />
          <BuildingMaterial surface="metal" color="#3a3d40" size={[0.0503, 0.38]} roughness={0.45} metalness={0.7} />
        </mesh>
        <mesh position={[0, 1.71, 0]} geometry={interiorCraftGeos.westShade} castShadow>
          <BuildingMaterial surface="metal" color="#7d5a3d" size={[1.07, 0.16]} roughness={0.44} metalness={0.58} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 1.6, 0]}>
          <sphereGeometry args={[0.045, 12, 10]} />
          <meshStandardMaterial color="#fff3d1" emissive={lampEmissive} emissiveIntensity={1.2} roughness={0.3} />
        </mesh>
        <pointLight position={[0, 1.52, 0]} color={lampEmissive} intensity={0.4} distance={3.2} decay={1.9} />
      </group>

      {/* Pendelleuchte über dem Ost-Läufer (Arbeits-/Pflanzenzimmer),
          am Deckenbalken verankert wie die West-Pendelleuchte */}
      <group position={[1.18, 0, 0.05]}>
        <mesh position={[0, 1.9, 0]}>
          <cylinderGeometry args={[0.008, 0.008, 0.34, 8]} />
          <BuildingMaterial surface="metal" color="#3a3d40" size={[0.0503, 0.34]} roughness={0.45} metalness={0.7} />
        </mesh>
        <mesh position={[0, 1.73, 0]} geometry={interiorCraftGeos.eastShade} castShadow>
          <BuildingMaterial surface="metal" color="#5f6f5a" size={[1.01, 0.15]} roughness={0.44} metalness={0.58} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[0, 1.62, 0]}>
          <sphereGeometry args={[0.042, 12, 10]} />
          <meshStandardMaterial color="#fff3d1" emissive={lampEmissive} emissiveIntensity={1.15} roughness={0.3} />
        </mesh>
        <pointLight position={[0, 1.54, 0]} color={lampEmissive} intensity={0.36} distance={3.0} decay={1.9} />
      </group>

      {/* Wandleuchte neben der Eingangstür (innen, Südwand) */}
      <group position={[-0.55, 1.62, GARDEN_HOUSE_INTERIOR_HALF_D - 0.06]}>
        <mesh position={[0, 0, 0.02]} castShadow>
          <boxGeometry args={[0.05, 0.22, 0.04]} />
          <BuildingMaterial surface="metal" color="#3a3d40" size={[0.05, 0.22]} roughness={0.45} metalness={0.8} />
        </mesh>
        <mesh position={[0, 0.08, -0.06]} rotation={[0.6, 0, 0]} castShadow>
          <cylinderGeometry args={[0.011, 0.011, 0.16, 8]} />
          <BuildingMaterial surface="metal" color="#3a3d40" size={[0.05, 0.22]} roughness={0.45} metalness={0.8} />
        </mesh>
        <mesh position={[0, 0.16, -0.11]}>
          <sphereGeometry args={[0.045, 10, 8]} />
          <meshStandardMaterial color="#fff3d1" emissive={lampEmissive} emissiveIntensity={1.1} roughness={0.3} />
        </mesh>
        <pointLight position={[0, 0.16, -0.16]} color={lampEmissive} intensity={0.28} distance={2.4} decay={1.9} />
      </group>

      {/* Kamin-Glutlicht (flackernd) + warmes Fensterlicht Süd */}
      <pointLight
        ref={hearthLightRef}
        position={[-0.44, 0.55, -1.42]}
        color="#ff9a4d"
        intensity={0.55}
        distance={2.8}
        decay={2}
      />
      <pointLight position={[1.15, 1.3, 1.72]} color="#ffe3b3" intensity={0.32} distance={3.4} decay={1.9} />

      {/* Messingkessel auf der Herdplatte */}
      <group position={[-0.44, 0.185, -1.52]}>
        <mesh geometry={interiorCraftGeos.kettleBody} castShadow>
          <BuildingMaterial surface="metal" color="#b08d4f" size={[0.18, 0.18]} roughness={0.3} metalness={0.86} />
        </mesh>
        <mesh position={[0.092, 0.088, 0]} rotation={[0, 0, -0.72]} castShadow>
          <cylinderGeometry args={[0.012, 0.022, 0.105, 10]} />
          <BuildingMaterial surface="metal" color="#967740" size={[0.088, 0.105]} roughness={0.32} metalness={0.86} />
        </mesh>
        <mesh position={[0, 0.145, 0]}>
          <torusGeometry args={[0.058, 0.0085, 8, 18, Math.PI]} />
          <BuildingMaterial surface="metal" color="#3a3d40" size={[0.346, 0.018]} roughness={0.42} metalness={0.8} />
        </mesh>
      </group>

      {/* Cozy Warm Fairy Lights strung along the West & North Interior Beams */}
      {houseInterior.extraFairyLights && (
        <FairyWire
          points={[
            [-2.05, 2.08, -1.97],
            [-1.6, 1.98, -1.97],
            [-1.1, 2.06, -1.97],
            [-0.6, 1.98, -1.97],
            [-0.15, 2.08, -1.97],
          ]}
        />
      )}
      {houseInterior.extraFairyLights &&
        [-1.85, -1.35, -0.85, -0.35].map((fx, idx) => (
          <mesh key={idx} position={[fx, 2.02 - (idx % 2) * 0.04, -1.97]}>
            <sphereGeometry args={[0.03, 8, 6]} />
            <meshStandardMaterial
              color="#fff3d1"
              emissive={lampEmissive}
              emissiveIntensity={1.15}
            />
          </mesh>
        ))}
      </StaticBatch>
    </group>
  );
}
