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
import { getProceduralTextureSet } from './proceduralTextures';
import { getFirstMeadowHeight } from './terrainMath';
import { HousePhotoWall } from './HousePhotoWall';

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

  const floorWoodTex = useMemo(() => getProceduralTextureSet('wood', 3, 3), []);
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  const textileTex = useMemo(() => getProceduralTextureSet('plaster', 2, 2), []);
  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  const woodNormalScale = useMemo(() => new THREE.Vector2(0.45, 0.45), []);
  const textileNormalScale = useMemo(() => new THREE.Vector2(0.32, 0.32), []);
  const stoneNormalScale = useMemo(() => new THREE.Vector2(0.6, 0.6), []);

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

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
      const targetRot = apothecaryOpen ? -1.42 : 0;
      cabinetLeftDoorRef.current.rotation.y = THREE.MathUtils.lerp(
        cabinetLeftDoorRef.current.rotation.y,
        targetRot,
        alpha,
      );
    }
    if (cabinetRightDoorRef.current) {
      const targetRot = apothecaryOpen ? 1.42 : 0;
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

  return (
    <group ref={interiorRef} position={[0, GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.006, 0]}>
      {/* Warm Wooden Plank Floor */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry
          args={[
            GARDEN_HOUSE_INTERIOR_HALF_W * 2,
            GARDEN_HOUSE_INTERIOR_HALF_D * 2,
          ]}
        />
        <meshStandardMaterial
          color="#725238"
          map={floorWoodTex.map}
          normalMap={floorWoodTex.normalMap}
          normalScale={woodNormalScale}
          roughnessMap={floorWoodTex.roughnessMap}
          roughness={0.76}
        />
      </mesh>

      {/* Living Room Woven Area Rug (West Wing) */}
      <mesh position={[-1.28, 0.008, -0.32]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1.95, 2.05]} />
        <meshPhysicalMaterial
          color={rugPalette.outer}
          map={textileTex.map}
          normalMap={textileTex.normalMap}
          normalScale={textileNormalScale}
          roughness={0.92}
          sheen={0.35}
        />
      </mesh>
      <mesh position={[-1.28, 0.011, -0.32]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1.64, 1.74]} />
        <meshPhysicalMaterial
          color={rugPalette.inner}
          map={textileTex.map}
          normalMap={textileTex.normalMap}
          normalScale={textileNormalScale}
          roughness={0.94}
          sheen={0.35}
        />
      </mesh>

      {/* Study / Sunroom Runner Rug (East Wing) */}
      <mesh position={[1.18, 0.008, 0.05]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1.42, 2.35]} />
        <meshPhysicalMaterial
          color={rugPalette.outer}
          map={textileTex.map}
          normalMap={textileTex.normalMap}
          normalScale={textileNormalScale}
          roughness={0.92}
          sheen={0.35}
        />
      </mesh>
      <mesh position={[1.18, 0.011, 0.05]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[1.16, 2.05]} />
        <meshPhysicalMaterial
          color={rugPalette.inner}
          map={textileTex.map}
          normalMap={textileTex.normalMap}
          normalScale={textileNormalScale}
          roughness={0.94}
          sheen={0.35}
        />
      </mesh>

      {/* Interior Timber Partition Walls & Open Central Archway */}
      {/* North-Center Partition */}
      <mesh position={[0.08, 0.92, -1.58]} castShadow receiveShadow>
        <boxGeometry args={[0.12, 1.84, 0.86]} />
        <meshStandardMaterial
          color="#674831"
          map={woodTex.map}
          normalMap={woodTex.normalMap}
          normalScale={woodNormalScale}
          roughness={0.82}
        />
      </mesh>
      {/* South-Center Partition */}
      <mesh position={[0.08, 0.92, 1.63]} castShadow receiveShadow>
        <boxGeometry args={[0.12, 1.84, 0.76]} />
        <meshStandardMaterial
          color="#674831"
          map={woodTex.map}
          normalMap={woodTex.normalMap}
          normalScale={woodNormalScale}
          roughness={0.82}
        />
      </mesh>
      {/* Overhead Archway Timber Beam spanning the wide passage */}
      <mesh position={[0.08, GARDEN_HOUSE_WALL_HEIGHT - 0.16, 0.05]} castShadow>
        <boxGeometry args={[0.14, 0.18, 2.48]} />
        <meshStandardMaterial
          color="#583c26"
          map={woodTex.map}
          normalMap={woodTex.normalMap}
          normalScale={woodNormalScale}
          roughness={0.82}
        />
      </mesh>
      {/* East Wing Half-Wall Divider between Study & Sunroom */}
      <group position={[1.805, 0, 0.06]}>
        <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.21, 1.04, 0.12]} />
          <meshStandardMaterial
            color="#674831"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.82}
          />
        </mesh>
        <mesh position={[0, 1.06, 0]} castShadow>
          <boxGeometry args={[1.24, 0.06, 0.16]} />
          <meshStandardMaterial color="#533722" roughness={0.8} />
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
          <meshStandardMaterial
            color="#67462d"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.8}
          />
        </mesh>
        {/* Headboard */}
        <mesh position={[-0.53, 0.48, 0]} castShadow>
          <boxGeometry args={[0.08, 0.68, 0.74]} />
          <meshStandardMaterial
            color="#593b24"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.82}
          />
        </mesh>
        {/* Soft cream mattress */}
        <mesh position={[0.02, 0.33, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.06, 0.15, 0.66]} />
          <meshPhysicalMaterial
            color="#eee6d8"
            normalMap={textileTex.normalMap}
            normalScale={textileNormalScale}
            roughness={0.92}
            sheen={0.35}
          />
        </mesh>
        {/* Knit throw blanket */}
        <mesh position={[0.28, 0.42, 0]} castShadow>
          <boxGeometry args={[0.5, 0.06, 0.68]} />
          <meshPhysicalMaterial
            color="#c88c7f"
            normalMap={textileTex.normalMap}
            normalScale={textileNormalScale}
            roughness={0.94}
            sheen={0.45}
          />
        </mesh>
        {/* Pillows */}
        <mesh position={[-0.35, 0.44, -0.14]} rotation={[0.1, 0.12, 0.2]} castShadow>
          <boxGeometry args={[0.26, 0.1, 0.26]} />
          <meshPhysicalMaterial
            color="#f6efe2"
            normalMap={textileTex.normalMap}
            normalScale={textileNormalScale}
            roughness={0.9}
            sheen={0.3}
          />
        </mesh>
        <mesh position={[-0.35, 0.44, 0.15]} rotation={[-0.08, -0.1, 0.22]} castShadow>
          <boxGeometry args={[0.26, 0.1, 0.26]} />
          <meshPhysicalMaterial
            color="#d8c3a5"
            normalMap={textileTex.normalMap}
            normalScale={textileNormalScale}
            roughness={0.9}
            sheen={0.3}
          />
        </mesh>
      </group>

      {/* Bedside Table & Warm Lantern Lamp */}
      <group position={[-0.92, 0, -1.72]}>
        <mesh position={[0, 0.26, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.36, 0.52, 0.36]} />
          <meshStandardMaterial
            color="#64442c"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.82}
          />
        </mesh>
        <mesh position={[0, 0.62, 0]} castShadow>
          <cylinderGeometry args={[0.08, 0.09, 0.18, 10]} />
          <meshStandardMaterial
            color="#f8e3ac"
            emissive={lampEmissive}
            emissiveIntensity={0.8}
            roughness={0.3}
          />
        </mesh>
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
          <meshStandardMaterial
            color="#7e7970"
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={stoneNormalScale}
            roughnessMap={stoneTex.roughnessMap}
            roughness={0.92}
          />
        </mesh>
        {/* Mantel shelf */}
        <mesh position={[0, 1.06, 0.04]} castShadow>
          <boxGeometry args={[0.8, 0.07, 0.48]} />
          <meshStandardMaterial
            color="#583b26"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.8}
          />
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
            seatY: floorWorldY + 0.2,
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
          <meshPhysicalMaterial
            color="#8f6c58"
            normalMap={textileTex.normalMap}
            normalScale={textileNormalScale}
            roughness={0.9}
            sheen={0.42}
          />
        </mesh>
        <mesh position={[-0.24, 0.44, 0]} castShadow>
          <boxGeometry args={[0.14, 0.46, 0.6]} />
          <meshPhysicalMaterial
            color="#7c5c49"
            normalMap={textileTex.normalMap}
            normalScale={textileNormalScale}
            roughness={0.9}
            sheen={0.42}
          />
        </mesh>
        <mesh position={[0, 0.38, -0.25]} castShadow>
          <boxGeometry args={[0.56, 0.22, 0.1]} />
          <meshPhysicalMaterial
            color="#7c5c49"
            normalMap={textileTex.normalMap}
            normalScale={textileNormalScale}
            roughness={0.9}
            sheen={0.42}
          />
        </mesh>
        <mesh position={[0, 0.38, 0.25]} castShadow>
          <boxGeometry args={[0.56, 0.22, 0.1]} />
          <meshPhysicalMaterial
            color="#7c5c49"
            normalMap={textileTex.normalMap}
            normalScale={textileNormalScale}
            roughness={0.9}
            sheen={0.42}
          />
        </mesh>
      </group>
      <group position={[-1.18, 0, 0.12]}>
        <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.27, 0.27, 0.045, 16]} />
          <meshStandardMaterial
            color="#7a563a"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.76}
          />
        </mesh>
        <mesh position={[0, 0.18, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.1, 0.36, 10]} />
          <meshStandardMaterial
            color="#5a3f2b"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.82}
          />
        </mesh>
        {/* Fresh flower vase (interactive teacup rendered by WorldThemedDecorAndInteractions) */}
        {houseInterior.freshBouquets && (
          <group position={[0.08, 0.4, -0.05]}>
            <mesh position={[0, 0.07, 0]} castShadow>
              <cylinderGeometry args={[0.045, 0.036, 0.14, 10]} />
              <meshStandardMaterial color="#e6ded0" roughness={0.5} />
            </mesh>
            <mesh position={[0, 0.17, 0]} castShadow>
              <sphereGeometry args={[0.075, 8, 6]} />
              <meshStandardMaterial color="#f2b2c4" roughness={0.6} />
            </mesh>
          </group>
        )}
      </group>

      {/* Photo Gallery Wall */}
      <HousePhotoWall />

      {/* ROOM 2 (NE): Arbeits- & Lesezimmer + Dachboden-Leiter */}
      {/* Tall Packed Bookshelf */}
      <group position={[1.22, 0, -1.82]}>
        <mesh position={[0, 0.84, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.02, 1.68, 0.32]} />
          <meshStandardMaterial
            color="#684931"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.82}
          />
        </mesh>
        {[0.42, 0.84, 1.26].map((sy, idx) => (
          <mesh key={idx} position={[0, sy, 0.04]} castShadow>
            <boxGeometry args={[0.94, 0.035, 0.26]} />
            <meshStandardMaterial
              color="#7a563a"
              map={woodTex.map}
              normalMap={woodTex.normalMap}
              normalScale={woodNormalScale}
              roughness={0.78}
            />
          </mesh>
        ))}
        {BOOK_COLORS.map((color, idx) => (
          <mesh
            key={`book-top-${idx}`}
            position={[-0.32 + idx * 0.1, 1.38, 0.05]}
            rotation={[0, 0, idx === 4 ? -0.14 : 0]}
            castShadow
          >
            <boxGeometry args={[0.06, 0.2 + (idx % 2) * 0.03, 0.17]} />
            <meshStandardMaterial
              color={color}
              normalMap={textileTex.normalMap}
              normalScale={textileNormalScale}
              roughness={0.8}
            />
          </mesh>
        ))}
        {BOOK_COLORS.slice(0, 5).map((color, idx) => (
          <mesh
            key={`book-mid-${idx}`}
            position={[-0.28 + idx * 0.11, 0.96, 0.05]}
            castShadow
          >
            <boxGeometry args={[0.065, 0.19, 0.17]} />
            <meshStandardMaterial
              color={color}
              normalMap={textileTex.normalMap}
              normalScale={textileNormalScale}
              roughness={0.82}
            />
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
          <meshStandardMaterial
            color="#7a563b"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.8}
          />
        </mesh>
        <mesh position={[0.19, 1.14, 0]} rotation={[0.14, 0, 0]} castShadow>
          <boxGeometry args={[0.045, 2.34, 0.065]} />
          <meshStandardMaterial
            color="#7a563b"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.8}
          />
        </mesh>
        {[0.28, 0.62, 0.96, 1.3, 1.64, 1.98].map((ry, idx) => (
          <mesh
            key={idx}
            position={[0, ry, 0.16 - ry * 0.14]}
            castShadow
          >
            <boxGeometry args={[0.36, 0.036, 0.06]} />
            <meshStandardMaterial
              color="#8f6647"
              map={woodTex.map}
              normalMap={woodTex.normalMap}
              normalScale={woodNormalScale}
              roughness={0.78}
            />
          </mesh>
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
          <meshStandardMaterial
            color="#724f35"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.68}
          />
        </mesh>
        {[
          [-0.45, 0.26, -0.25],
          [0.45, 0.26, -0.25],
          [-0.45, 0.26, 0.25],
          [0.45, 0.26, 0.25],
        ].map(([lx, ly, lz], i) => (
          <mesh key={i} position={[lx, ly, lz]} castShadow>
            <boxGeometry args={[0.065, 0.52, 0.065]} />
            <meshStandardMaterial
              color="#4f3624"
              map={woodTex.map}
              normalMap={woodTex.normalMap}
              normalScale={woodNormalScale}
              roughness={0.82}
            />
          </mesh>
        ))}
        {/* Interactive Sliding Study Drawer */}
        <group
          ref={deskDrawerRef}
          position={[0, 0.45, 0]}
          onClick={handleZoneClick(() => toggleOpenedWorldObject('open-gh-drawer'))}
          {...pointerHandlers}
        >
          <mesh position={[0, 0, 0.16]} castShadow>
            <boxGeometry args={[0.56, 0.11, 0.34]} />
            <meshStandardMaterial
              color="#63422b"
              map={woodTex.map}
              normalMap={woodTex.normalMap}
              normalScale={woodNormalScale}
              roughness={0.78}
            />
          </mesh>
          <mesh position={[0, 0, 0.34]} castShadow>
            <boxGeometry args={[0.6, 0.12, 0.03]} />
            <meshStandardMaterial
              color="#7a5337"
              map={woodTex.map}
              roughness={0.72}
            />
          </mesh>
          {/* Brass drawer pull */}
          <mesh position={[0, 0, 0.365]}>
            <sphereGeometry args={[0.022, 10, 8]} />
            <meshStandardMaterial color="#cca252" roughness={0.28} metalness={0.84} />
          </mesh>
          {/* Pressed clover letter tucked inside drawer */}
          <mesh position={[0.04, 0.062, 0.16]} rotation={[0, 0.18, 0]}>
            <boxGeometry args={[0.22, 0.012, 0.16]} />
            <meshStandardMaterial color="#f5ecd4" roughness={0.88} />
          </mesh>
        </group>
        {/* Wooden Stool */}
        <group position={[-0.08, 0, 0.44]}>
          <mesh position={[0, 0.31, 0]} castShadow>
            <cylinderGeometry args={[0.17, 0.17, 0.04, 12]} />
            <meshStandardMaterial color="#755237" roughness={0.78} />
          </mesh>
          <mesh position={[0, 0.155, 0]} castShadow>
            <cylinderGeometry args={[0.04, 0.09, 0.31, 8]} />
            <meshStandardMaterial color="#4e3523" roughness={0.84} />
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
          <meshStandardMaterial color="#f6f0df" roughness={0.86} />
        </mesh>
        {/* Toggleable Brass Desk Lamp */}
        <group
          onClick={handleZoneClick(() => toggleWorldLight('light-gh-desk'))}
          {...pointerHandlers}
        >
          <mesh position={[0.34, 0.6, -0.15]} castShadow>
            <cylinderGeometry args={[0.07, 0.085, 0.04, 10]} />
            <meshStandardMaterial color="#bfa05e" roughness={0.32} metalness={0.78} />
          </mesh>
          <mesh position={[0.34, 0.74, -0.15]} castShadow>
            <cylinderGeometry args={[0.016, 0.016, 0.26, 8]} />
            <meshStandardMaterial color="#bfa05e" roughness={0.34} metalness={0.78} />
          </mesh>
          <mesh position={[0.31, 0.87, -0.12]}>
            <coneGeometry args={[0.11, 0.12, 12]} />
            <meshStandardMaterial
              color={deskLampOn ? '#f6dfaa' : '#857d6e'}
              emissive={deskLampOn ? lampEmissive : '#000000'}
              emissiveIntensity={deskLampOn ? 0.92 : 0}
              roughness={0.45}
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
          <meshStandardMaterial color="#67462d" roughness={0.82} />
        </mesh>
        <mesh position={[0.14, 0.52, -0.04]} rotation={[0.14, 0, 0.08]} castShadow>
          <boxGeometry args={[0.04, 1.06, 0.04]} />
          <meshStandardMaterial color="#67462d" roughness={0.82} />
        </mesh>
        <mesh position={[0, 0.52, 0.14]} rotation={[-0.24, 0, 0]} castShadow>
          <boxGeometry args={[0.04, 1.06, 0.04]} />
          <meshStandardMaterial color="#583c26" roughness={0.84} />
        </mesh>
        {/* Palette swatch canvas */}
        <mesh position={[0, 0.72, -0.02]} rotation={[0.12, 0, 0]} castShadow>
          <boxGeometry args={[0.38, 0.34, 0.035]} />
          <meshStandardMaterial color="#f4ecdc" roughness={0.88} />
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
            <meshStandardMaterial color={scol as string} roughness={0.6} />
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
          <meshStandardMaterial
            color="#8a6548"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.78}
          />
        </mesh>
        <mesh position={[-0.54, 0.19, 0]} castShadow>
          <boxGeometry args={[0.07, 0.38, 0.44]} />
          <meshStandardMaterial
            color="#735138"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.84}
          />
        </mesh>
        <mesh position={[0.54, 0.19, 0]} castShadow>
          <boxGeometry args={[0.07, 0.38, 0.44]} />
          <meshStandardMaterial
            color="#735138"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.84}
          />
        </mesh>

        {/* Terracotta Fern */}
        <group position={[-0.44, 0.41, 0.02]}>
          <mesh position={[0, 0.09, 0]} castShadow>
            <cylinderGeometry args={[0.11, 0.08, 0.18, 12]} />
            <meshStandardMaterial color="#bc7353" roughness={0.82} />
          </mesh>
          {[0, 1.2, 2.4, 3.6, 4.8].map((angle, idx) => (
            <mesh
              key={idx}
              position={[Math.cos(angle) * 0.08, 0.24, Math.sin(angle) * 0.08]}
              rotation={[Math.sin(angle) * 0.45, angle, Math.cos(angle) * 0.45]}
              scale={[0.8, 1.35, 0.4]}
              castShadow
            >
              <sphereGeometry args={[0.09, 8, 6]} />
              <meshStandardMaterial color="#588d4f" roughness={0.78} />
            </mesh>
          ))}
        </group>

        {/* Cream Ceramic Flowering Pot */}
        <group position={[-0.04, 0.41, -0.04]}>
          <mesh position={[0, 0.11, 0]} castShadow>
            <cylinderGeometry args={[0.1, 0.075, 0.22, 12]} />
            <meshStandardMaterial color="#e6ded0" roughness={0.62} />
          </mesh>
          <mesh position={[0, 0.27, 0]} castShadow>
            <sphereGeometry args={[0.13, 10, 8]} />
            <meshStandardMaterial color="#679b58" roughness={0.8} />
          </mesh>
          {[
            [-0.06, 0.37, 0.04],
            [0.05, 0.38, -0.03],
            [0.01, 0.4, 0.06],
          ].map(([bx, by, bz], idx) => (
            <mesh key={idx} position={[bx, by, bz]} castShadow>
              <sphereGeometry args={[0.045, 8, 6]} />
              <meshStandardMaterial color="#f2b8c9" roughness={0.55} />
            </mesh>
          ))}
        </group>

        {/* Optional Fresh Sunroom Vase Bouquet */}
        {houseInterior.freshBouquets && (
          <group position={[0.28, 0.41, -0.03]}>
            <mesh position={[0, 0.1, 0]} castShadow>
              <cylinderGeometry args={[0.07, 0.055, 0.2, 10]} />
              <meshStandardMaterial color="#87a9a5" roughness={0.45} />
            </mesh>
            {[
              [-0.04, 0.25, 0.02, '#fff1b8'],
              [0.04, 0.26, -0.02, '#e8a8be'],
              [0, 0.28, 0.04, '#b8c8f2'],
            ].map(([fx, fy, fz, fcol], idx) => (
              <mesh key={idx} position={[fx as number, fy as number, fz as number]} castShadow>
                <sphereGeometry args={[0.052, 8, 6]} />
                <meshStandardMaterial color={fcol as string} roughness={0.55} />
              </mesh>
            ))}
          </group>
        )}

        {/* Brass Indoor Watering Can */}
        <group position={[0.5, 0.41, 0.06]} rotation={[0, -0.5, 0]}>
          <mesh position={[0, 0.09, 0]} castShadow>
            <cylinderGeometry args={[0.07, 0.085, 0.18, 10]} />
            <meshStandardMaterial color="#c99f57" roughness={0.34} metalness={0.78} />
          </mesh>
          <mesh position={[-0.1, 0.14, 0]} rotation={[0, 0, 0.6]} castShadow>
            <cylinderGeometry args={[0.012, 0.02, 0.16, 8]} />
            <meshStandardMaterial color="#c99f57" roughness={0.34} metalness={0.78} />
          </mesh>
        </group>
      </group>

      {/* Herbal Apothecary Cabinet along Sunroom North Divider */}
      <group
        position={[1.82, 0, 0.24]}
        onClick={handleZoneClick(() => toggleOpenedWorldObject('open-gh-cabinet'))}
        {...pointerHandlers}
      >
        <mesh position={[0, 0.56, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.62, 1.12, 0.24]} />
          <meshStandardMaterial
            color="#65462f"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.8}
          />
        </mesh>
        {/* Shelf & Apothecary Jars inside */}
        <mesh position={[0, 0.58, 0.02]}>
          <boxGeometry args={[0.56, 0.03, 0.19]} />
          <meshStandardMaterial color="#7d583a" roughness={0.76} />
        </mesh>
        {[
          [-0.17, 0.67, '#b58de0'],
          [0, 0.67, '#8bc48a'],
          [0.17, 0.67, '#f2cf72'],
          [-0.12, 0.34, '#d98a8a'],
          [0.12, 0.34, '#92c7b8'],
        ].map(([jx, jy, jcol], idx) => (
          <mesh key={idx} position={[jx as number, jy as number, 0.03]}>
            <cylinderGeometry args={[0.038, 0.042, 0.12, 10]} />
            <meshStandardMaterial color={jcol as string} roughness={0.32} />
          </mesh>
        ))}
        {/* Hinged Left & Right Doors */}
        <group ref={cabinetLeftDoorRef} position={[-0.29, 0.56, 0.125]}>
          <mesh position={[0.14, 0, 0]} castShadow>
            <boxGeometry args={[0.28, 0.98, 0.025]} />
            <meshStandardMaterial color="#7b563a" map={woodTex.map} roughness={0.76} />
          </mesh>
          <mesh position={[0.24, 0, 0.02]}>
            <sphereGeometry args={[0.016, 8, 8]} />
            <meshStandardMaterial color="#cca252" roughness={0.3} metalness={0.82} />
          </mesh>
        </group>
        <group ref={cabinetRightDoorRef} position={[0.29, 0.56, 0.125]}>
          <mesh position={[-0.14, 0, 0]} castShadow>
            <boxGeometry args={[0.28, 0.98, 0.025]} />
            <meshStandardMaterial color="#7b563a" map={woodTex.map} roughness={0.76} />
          </mesh>
          <mesh position={[-0.24, 0, 0.02]}>
            <sphereGeometry args={[0.016, 8, 8]} />
            <meshStandardMaterial color="#cca252" roughness={0.3} metalness={0.82} />
          </mesh>
        </group>
      </group>

      {/* Wooden Storage Chest along East Sunroom Wall */}
      <group
        position={[2.12, 0, 0.78]}
        onClick={handleZoneClick(() => openJournal('pouch'))}
        {...pointerHandlers}
      >
        <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.44, 0.44, 0.78]} />
          <meshStandardMaterial
            color="#785439"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.8}
          />
        </mesh>
        <mesh position={[0, 0.47, 0]} castShadow>
          <boxGeometry args={[0.47, 0.07, 0.81]} />
          <meshStandardMaterial
            color="#8a6344"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.75}
          />
        </mesh>
        <mesh position={[-0.24, 0.41, 0]} castShadow>
          <boxGeometry args={[0.025, 0.09, 0.08]} />
          <meshStandardMaterial color="#cfa258" roughness={0.28} metalness={0.82} />
        </mesh>
      </group>

      {/* ROOM 4 (SW): Eingangsbereich & Haustierecke */}
      {/* Welcoming Entrance Mat */}
      <mesh position={[-1.3, 0.008, 1.78]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[0.92, 0.46]} />
        <meshPhysicalMaterial
          color="#a88662"
          map={textileTex.map}
          normalMap={textileTex.normalMap}
          normalScale={textileNormalScale}
          roughness={0.94}
          sheen={0.28}
        />
      </mesh>

      {/* Coat & Straw Hat Stand */}
      <group position={[-2.14, 0, 1.74]}>
        <mesh position={[0, 0.04, 0]} castShadow>
          <cylinderGeometry args={[0.18, 0.22, 0.07, 12]} />
          <meshStandardMaterial
            color="#68472e"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.84}
          />
        </mesh>
        <mesh position={[0, 0.76, 0]} castShadow>
          <cylinderGeometry args={[0.028, 0.036, 1.48, 8]} />
          <meshStandardMaterial
            color="#7a5438"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.82}
          />
        </mesh>
        {/* Woven straw garden hat on top peg */}
        <mesh position={[0.08, 1.46, 0.04]} rotation={[0.3, 0, -0.45]} castShadow>
          <cylinderGeometry args={[0.18, 0.2, 0.025, 14]} />
          <meshStandardMaterial
            color="#dfcb9c"
            normalMap={textileTex.normalMap}
            normalScale={textileNormalScale}
            roughness={0.88}
          />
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
          <meshPhysicalMaterial
            color="#b48d6d"
            map={textileTex.map}
            normalMap={textileTex.normalMap}
            normalScale={textileNormalScale}
            roughness={0.92}
            sheen={0.35}
          />
        </mesh>
        <mesh position={[0, 0.075, 0]} receiveShadow>
          <cylinderGeometry args={[0.21, 0.22, 0.04, 14]} />
          <meshPhysicalMaterial
            color="#f3e8d7"
            normalMap={textileTex.normalMap}
            normalScale={textileNormalScale}
            roughness={0.95}
            sheen={0.35}
          />
        </mesh>
        <mesh position={[0.16, 0.035, 0.28]} castShadow>
          <cylinderGeometry args={[0.08, 0.065, 0.065, 12]} />
          <meshStandardMaterial color="#87a9a5" roughness={0.42} />
        </mesh>
        <mesh position={[0.16, 0.062, 0.28]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.065, 12]} />
          <meshStandardMaterial color="#679ea3" roughness={0.18} />
        </mesh>
      </group>

      {/* Cozy Warm Fairy Lights strung along the West & North Interior Beams */}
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
    </group>
  );
}
