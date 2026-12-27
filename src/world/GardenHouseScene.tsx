import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { characterMotionState } from '../character/characterState';
import { useGameStore } from '../state/useGameStore';
import type { HouseLightingWarmth, HouseRugStyle, HouseWallTheme } from '../storage/saveSchema';
import {
  GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_CENTER,
  GARDEN_HOUSE_DOOR_HEIGHT,
  GARDEN_HOUSE_DOOR_LOCAL_X,
  GARDEN_HOUSE_EAVE_OVERHANG_X,
  GARDEN_HOUSE_GABLE_OVERHANG_Z,
  GARDEN_HOUSE_ROOF_THICKNESS,
  GARDEN_HOUSE_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_HALF_D,
  GARDEN_HOUSE_HALF_W,
  GARDEN_HOUSE_WALL_HEIGHT,
  GARDEN_HOUSE_WALL_THICKNESS,
  isInsideGardenHouse,
  resolveHouseInteriorVisible,
} from './gardenHouseLayout';
import { GardenHouseInterior } from './GardenHouseInterior';
import { StaticBatch } from './StaticBatch';
import { NO_STATIC_BATCH_NAME } from './staticBatch';
import { buildAtticDetailLayout } from './houseInteriorDetail';
import {
  ATTIC_CUSHIONS,
  ATTIC_NEST_SEAT_SURFACE_Y,
  getSitRootYForSurface,
  GARDEN_HOUSE_DOOR_INTERIOR_TRIM,
  GARDEN_HOUSE_DOOR_LEAF,
  GARDEN_HOUSE_DOOR_OPEN_ANGLE,
  GARDEN_HOUSE_DOOR_OPENING,
} from './placementGeometry';
import {
  buildFoundationStoneLayout,
  buildMossSkirtLayout,
  buildRoofTileLayout,
  CasementSash,
  Cushion,
  currentArchitectureDetailTier,
  CurtainPanel,
  InstancedBoxes,
  InstancedRidgeTiles,
  KneeBrace,
  Railing,
  RingHandle,
  ShutterPanel,
  TimberPeg,
  WindowSurround,
  type BoxTransform,
} from './architectureDetail';
import { applyWorldUv, SURFACE_SPECS } from './buildingMaterials';
import { BuildingMaterial, GlassMaterial } from './buildingMaterials.tsx';
import {
  buildGardenHouseDoorLeafParts,
  GARDEN_HOUSE_DOOR_GLASS,
  GARDEN_HOUSE_DOOR_HANDLE,
  GARDEN_HOUSE_DOOR_HINGE_YS,
  GARDEN_HOUSE_DOOR_PIVOT_Z_OFFSET,
  GARDEN_HOUSE_WINDOW_SWING_SIGNS,
  SOUTH_WINDOW_CURTAIN,
} from './gardenHouseDoorCabinet';
import { getFirstMeadowHeight } from './terrainMath';
import { getGraphicsCapabilities } from '../core/graphics';
import { playGentleSurpriseSound } from '../audio/gentleSounds';
import { TelescopeProp } from './props/TelescopeProp';
import {
  createMeadowFlowerClusterGeometry,
  createMossCushionGeometry,
} from './organicGeometries';
import {
  createDriedHerbBundleGeometry,
  createTeardropGeometry,
  createTurnedFinialGeometry,
} from './props/detailGeometries';

const WALL_THEME_COLORS: Record<
  HouseWallTheme,
  { exterior: string; interiorPanel: string; trim: string }
> = {
  'warm-oak': { exterior: '#7f5c41', interiorPanel: '#967050', trim: '#533722' },
  'sage-cottage': { exterior: '#73654e', interiorPanel: '#8ea387', trim: '#4b5744' },
  'cream-linen': { exterior: '#856b52', interiorPanel: '#e2d7c3', trim: '#634935' },
  'lavender-dusk': { exterior: '#725d62', interiorPanel: '#a69ab5', trim: '#4d4158' },
};

const RUG_COLORS: Record<HouseRugStyle, { outer: string; inner: string }> = {
  'cream-woven': { outer: '#dfd1b8', inner: '#c9b496' },
  'rose-meadow': { outer: '#d9b5b9', inner: '#be8c94' },
  'moss-braid': { outer: '#a7ba9b', inner: '#7f9875' },
  'starry-navy': { outer: '#526582', inner: '#394863' },
};

const LIGHT_WARMTH_PALETTE: Record<
  HouseLightingWarmth,
  { color: string; emissive: string; baseIntensity: number }
> = {
  candle: { color: '#ffdba8', emissive: '#ffca72', baseIntensity: 1.8 },
  golden: { color: '#ffe6bd', emissive: '#ffdf93', baseIntensity: 2.15 },
  moonlight: { color: '#cde2ff', emissive: '#b8d7ff', baseIntensity: 1.55 },
};

const ATTIC_MOTE_OFFSETS: ReadonlyArray<[number, number, number, number]> = [
  [-0.85, 0.55, 0.9, 0.0],
  [-0.32, 0.85, 1.35, 1.2],
  [0.24, 0.72, 1.2, 2.5],
  [0.65, 1.02, 0.55, 0.8],
  [-0.55, 1.15, -0.45, 3.1],
  [0.12, 0.92, -0.95, 1.9],
  [0.82, 0.65, -0.25, 4.2],
  [-0.12, 1.28, 0.25, 5.0],
];

/**
 * Gartenhaus-Türblatt aus normalen Meshes (Planken, Friese, Riegel,
 * echte Glasöffnung, Querleisten und Griffe auf beiden Seiten).
 * Bewusst kein InstancedMesh und keine zustandsabhängige Farbe:
 * Früher wechselte die Blattfarbe beim Öffnen, das instanzierte
 * Planken-Mesh wurde dadurch neu aufgebaut, ohne dass seine
 * Instanzmatrizen neu gesetzt wurden — übrig blieb eine 1x1x1-Kiste
 * am Pivot und ein fehlendes Blatt.
 */
function GardenHouseDoorLeaf({ glassEmissive }: { glassEmissive: string }) {
  const parts = useMemo(() => buildGardenHouseDoorLeafParts(), []);
  const handle = GARDEN_HOUSE_DOOR_HANDLE;
  return (
    <group position={[0, 0, GARDEN_HOUSE_DOOR_PIVOT_Z_OFFSET]}>
      {parts.map((part) => (
        <mesh
          key={part.name}
          position={part.position}
          castShadow
          receiveShadow
          frustumCulled={false}
        >
          <boxGeometry args={part.size} />
          {/* Planken/Sprossen: Maserung senkrecht; Riegel/Leisten
              waagerecht. Beschläge (strap-hinge/kick-plate) Metall. */}
          {part.name.startsWith('strap-hinge') || part.name === 'kick-plate' ? (
            <BuildingMaterial surface="metal" color="#3a3d40" size={[part.size[0], part.size[1]]} roughness={0.46} metalness={0.82} />
          ) : (
            <BuildingMaterial
              surface={
                part.name.startsWith('plank') || part.name === 'muntin-vertical'
                  ? 'timber-vertical'
                  : 'timber'
              }
              color={part.side === 'core' ? '#6b4a30' : '#5d4029'}
              size={[part.size[0], part.size[1]]}
              roughness={0.78}
            />
          )}
        </mesh>
      ))}
      {/* Diagonalstrebe außen zwischen unterer und mittlerer Leiste */}
      <mesh
        position={[
          GARDEN_HOUSE_DOOR_LEAF.width / 2,
          0.4,
          0.045,
        ]}
        rotation={[
          0,
          0,
          Math.atan2(0.44, GARDEN_HOUSE_DOOR_LEAF.width - 0.1),
        ]}
        castShadow
      >
        <boxGeometry
          args={[
            Math.hypot(GARDEN_HOUSE_DOOR_LEAF.width - 0.1, 0.44),
            0.09,
            0.032,
          ]}
        />
        <BuildingMaterial surface="timber" color="#5d4029" roughness={0.8} />
      </mesh>
      {/* Glas in der echten Öffnung; depthWrite aus, damit dahinter
          nichts durchscheint bzw. falsch sortiert wird */}
      <mesh
        position={[
          GARDEN_HOUSE_DOOR_GLASS.centerX,
          GARDEN_HOUSE_DOOR_GLASS.centerY,
          0,
        ]}
        renderOrder={2}
      >
        <boxGeometry
          args={[
            GARDEN_HOUSE_DOOR_GLASS.width,
            GARDEN_HOUSE_DOOR_GLASS.height,
            GARDEN_HOUSE_DOOR_GLASS.depth,
          ]}
        />
        <GlassMaterial variant="door" emissive={glassEmissive} emissiveIntensity={0.28} />
      </mesh>
      {/* Ringgriffe außen und innen */}
      <RingHandle position={[handle.x, handle.y, handle.z]} radius={0.05} />
      <group position={[handle.x, handle.y, -handle.z]} rotation={[0, Math.PI, 0]}>
        <RingHandle position={[0, 0, 0]} radius={0.05} />
      </group>
      {/* Schlüsselschild außen */}
      <mesh position={[handle.x, handle.y - 0.17, 0.068]} castShadow>
        <boxGeometry args={[0.045, 0.09, 0.014]} />
        <BuildingMaterial surface="metal" color="#6e5a33" size={[0.045, 0.09]} roughness={0.34} metalness={0.86} />
      </mesh>
    </group>
  );
}

export function GardenHouseScene() {
  const doorPivotRef = useRef<THREE.Group>(null);
  const roofGroupRef = useRef<THREE.Group>(null);
  const atticGroupRef = useRef<THREE.Group>(null);
  const indoorLightRef = useRef<THREE.PointLight>(null);
  const atticLightRef = useRef<THREE.PointLight>(null);
  const atticWindowSpotRef = useRef<THREE.SpotLight>(null);
  const atticSpotTarget = useMemo(() => new THREE.Object3D(), []);
  const motesGroupRef = useRef<THREE.Group>(null);
  const interiorGroupRef = useRef<THREE.Group>(null);
  const southWinLeftRef = useRef<THREE.Group>(null);
  const southWinRightRef = useRef<THREE.Group>(null);
  const eastWinNorthRef = useRef<THREE.Group>(null);
  const eastWinSouthRef = useRef<THREE.Group>(null);
  const westWinRef = useRef<THREE.Group>(null);
  const roofOpenAmountRef = useRef(0);
  const atticCutawayRef = useRef(0);

  const groundY = useMemo(
    () => getFirstMeadowHeight(GARDEN_HOUSE_CENTER.x, GARDEN_HOUSE_CENTER.z) - 0.04,
    [],
  );

  const toggleGardenHouseDoor = useGameStore(
    (state) => state.toggleGardenHouseDoor,
  );
  const toggleGardenHouseWindows = useGameStore(
    (state) => state.toggleGardenHouseWindows,
  );
  const gardenHouseFloor = useGameStore((state) => state.gardenHouseFloor);
  const houseInterior = useGameStore((state) => state.houseInterior);
  const setGardenHouseFloor = useGameStore((state) => state.setGardenHouseFloor);
  const sitOnTarget = useGameStore((state) => state.sitOnTarget);
  const openJournal = useGameStore((state) => state.openJournal);
  const setActionFeedback = useGameStore((state) => state.setActionFeedback);

  const wallPalette = WALL_THEME_COLORS[houseInterior.wallTheme];
  const rugPalette = RUG_COLORS[houseInterior.rugStyle];
  const lightPalette = LIGHT_WARMTH_PALETTE[houseInterior.lightingWarmth];

  const detailTier = useMemo(() => currentArchitectureDetailTier(), []);
  const lowTier = useMemo(
    () => getGraphicsCapabilities().deviceTier === 'low',
    [],
  );
  const foundationStones = useMemo(
    () =>
      buildFoundationStoneLayout({
        halfW: GARDEN_HOUSE_HALF_W,
        halfD: GARDEN_HOUSE_HALF_D,
        baseY: -0.06,
        tier: detailTier,
      }),
    [detailTier],
  );
  const mossSkirt = useMemo(
    () =>
      buildMossSkirtLayout({
        halfW: GARDEN_HOUSE_HALF_W,
        halfD: GARDEN_HOUSE_HALF_D,
        baseY: -0.05,
        tier: detailTier,
      }),
    [detailTier],
  );
  // Fachwerk-Overlay: Schwelle, Rähm, Ständer und Eckstreben je Wand.
  // Öffnungen (Tür/Fenster) werden ausgespart, damit kein Balken eine
  // Öffnung kreuzt; alle Balken sitzen bündig auf der Außenwand.
  const timberFrame = useMemo<BoxTransform[]>(() => {
    const items: BoxTransform[] = [];
    const y0 = GARDEN_HOUSE_FLOOR_LOCAL_Y;
    const y1 = y0 + GARDEN_HOUSE_WALL_HEIGHT;
    const out = 0.028;
    const beam = (
      position: [number, number, number],
      scale: [number, number, number],
      rotation: [number, number, number] = [0, 0, 0],
    ) => items.push({ position, scale, rotation, color: '#e9e2d4' });
    const wallRun = (
      axis: 'x' | 'z',
      fixed: number,
      from: number,
      to: number,
      studs: number[],
      sillGap?: [number, number],
    ) => {
      const mid = (from + to) / 2;
      const len = to - from;
      // Rähm läuft durch, Schwelle wird an der Türöffnung ausgespart
      if (axis === 'x') beam([mid, y1 - 0.07, fixed], [len, 0.13, 0.055]);
      else beam([fixed, y1 - 0.07, mid], [0.055, 0.13, len]);
      const sillRuns: Array<[number, number]> = sillGap
        ? [
            [from, sillGap[0]],
            [sillGap[1], to],
          ]
        : [[from, to]];
      for (const [a, b] of sillRuns) {
        if (b - a < 0.05) continue;
        if (axis === 'x') beam([(a + b) / 2, y0 + 0.07, fixed], [b - a, 0.13, 0.055]);
        else beam([fixed, y0 + 0.07, (a + b) / 2], [0.055, 0.13, b - a]);
      }
      // Mittelriegel nur in geschlossenen Wandfeldern (Ständerliste markiert sie)
      for (const at of studs) {
        if (axis === 'x')
          beam([at, (y0 + y1) / 2, fixed], [0.11, GARDEN_HOUSE_WALL_HEIGHT - 0.1, 0.055]);
        else
          beam([fixed, (y0 + y1) / 2, at], [0.055, GARDEN_HOUSE_WALL_HEIGHT - 0.1, 0.11]);
      }
    };
    const zS = GARDEN_HOUSE_HALF_D + out;
    const zN = -GARDEN_HOUSE_HALF_D - out;
    const xE = GARDEN_HOUSE_HALF_W + out;
    const xW = -GARDEN_HOUSE_HALF_W - out;
    // Süd: Tür bei x=-1.3 (Öffnung -1.79..-0.81), Fenster x=1.15 (0.53..1.77)
    wallRun('x', zS, -2.55, 2.55, [-2.42, -0.68, 0.02, 2.42], [-1.82, -0.78]);
    // Nord: geschlossen
    wallRun('x', zN, -2.55, 2.55, [-2.42, -1.28, 0, 1.28, 2.42]);
    // Ost: Fenster z=-0.52 und z=0.92
    wallRun('z', xE, -2.15, 2.15, [-2.02, -1.62, 1.88, 2.02]);
    // West: Fenster z=-0.55
    wallRun('z', xW, -2.15, 2.15, [-2.02, -1.62, 0.55, 1.35, 2.02]);
    // Eckstreben (Kopfbänder) an allen vier Ecken, Süd- und Nordseite
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        beam(
          [sx * (GARDEN_HOUSE_HALF_W - 0.34), y1 - 0.36, sz * (GARDEN_HOUSE_HALF_D + out)],
          [0.62, 0.09, 0.05],
          [0, 0, sx * 0.72],
        );
        beam(
          [sx * (GARDEN_HOUSE_HALF_W + out), y1 - 0.36, sz * (GARDEN_HOUSE_HALF_D - 0.34)],
          [0.05, 0.09, 0.62],
          [sz * -0.72, 0, 0],
        );
      }
    }
    return items;
  }, []);
  // Veranda-Bodendielen mit Fugen + abgenutzter Laufzone vor der Tür
  const porchPlanks = useMemo<BoxTransform[]>(() => {
    const items: BoxTransform[] = [];
    for (let i = 0; i < 7; i++) {
      const x = GARDEN_HOUSE_DOOR_LOCAL_X - 0.78 + i * 0.26;
      const worn = Math.abs(i - 3) <= 1;
      items.push({
        position: [x, GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.012, GARDEN_HOUSE_HALF_D + 0.3],
        scale: [0.235, 0.028, 0.6],
        color: worn ? '#cbb693' : '#e9e2d4',
      });
    }
    return items;
  }, []);

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

  useFrame((stateFrame, rawDelta) => {
    const delta = Math.min(rawDelta, 0.08);
    const state = useGameStore.getState();

    // Update indoor presence flag cleanly from character world position
    const inside =
      state.currentArea === 'first-meadow' &&
      isInsideGardenHouse(
        characterMotionState.x,
        characterMotionState.z,
        0.04,
      );
    if (state.playerInsideGardenHouse !== inside) {
      state.setPlayerInsideGardenHouse(inside);
    }

    // Interior-Gate (nur Low-Tier, gardenHouseLayout): 136
    // Interior-Meshes nicht zeichnen/castern, wenn die Figur
    // draußen und die Kamera weit vom Haus ist. Nah/drin wie
    // bisher; unsichtbare Interior-Lichter füllt der Lichtpool.
    if (interiorGroupRef.current) {
      const camPos = stateFrame.camera.position;
      interiorGroupRef.current.visible = resolveHouseInteriorVisible({
        lowTier,
        playerInside: inside,
        cameraDistanceM: Math.hypot(
          camPos.x - GARDEN_HOUSE_CENTER.x,
          camPos.z - GARDEN_HOUSE_CENTER.z,
        ),
        wasVisible: interiorGroupRef.current.visible,
      });
    }

    // Tuer schwingt nach innen; Winkel so begrenzt, dass das Blatt
    // weder Moebel im Eingangsbereich noch die Innenzierleiste trifft
    if (doorPivotRef.current) {
      const targetRot = state.gardenHouseDoorOpen ? GARDEN_HOUSE_DOOR_OPEN_ANGLE : 0;
      doorPivotRef.current.rotation.y = THREE.MathUtils.damp(
        doorPivotRef.current.rotation.y,
        targetRot,
        8.5,
        delta,
      );
    }

    // Smoothly swing cottage casement windows outward when opened
    const winTarget = state.gardenHouseWindowsOpen ? 0.52 : 0;
    if (southWinLeftRef.current) {
      southWinLeftRef.current.rotation.y = THREE.MathUtils.damp(
        southWinLeftRef.current.rotation.y,
        GARDEN_HOUSE_WINDOW_SWING_SIGNS.southLeft * winTarget,
        8.5,
        delta,
      );
    }
    if (southWinRightRef.current) {
      southWinRightRef.current.rotation.y = THREE.MathUtils.damp(
        southWinRightRef.current.rotation.y,
        GARDEN_HOUSE_WINDOW_SWING_SIGNS.southRight * winTarget,
        8.5,
        delta,
      );
    }
    if (eastWinNorthRef.current) {
      eastWinNorthRef.current.rotation.y = THREE.MathUtils.damp(
        eastWinNorthRef.current.rotation.y,
        GARDEN_HOUSE_WINDOW_SWING_SIGNS.east * winTarget,
        8.5,
        delta,
      );
    }
    if (eastWinSouthRef.current) {
      eastWinSouthRef.current.rotation.y = THREE.MathUtils.damp(
        eastWinSouthRef.current.rotation.y,
        GARDEN_HOUSE_WINDOW_SWING_SIGNS.east * winTarget,
        8.5,
        delta,
      );
    }
    if (westWinRef.current) {
      westWinRef.current.rotation.y = THREE.MathUtils.damp(
        westWinRef.current.rotation.y,
        GARDEN_HOUSE_WINDOW_SWING_SIGNS.west * winTarget,
        8.5,
        delta,
      );
    }

    // Roof & attic ceiling stay closed inside true indoor follow-cam (both ground & attic), lifting smoothly only in Free/Photo cutaway views or high downstairs zoom
    const wallTopY = GARDEN_HOUSE_FLOOR_LOCAL_Y + GARDEN_HOUSE_WALL_HEIGHT;
    const cam = stateFrame.camera.position;
    const useDollhouseCutaway =
      inside &&
      (state.cameraMode !== 'character' ||
        state.photoModeActive ||
        (state.gardenHouseFloor === 'ground' && cam.y > groundY + wallTopY + 0.35));

    const targetRoofOpen = useDollhouseCutaway ? 1 : 0;
    roofOpenAmountRef.current = THREE.MathUtils.damp(
      roofOpenAmountRef.current,
      targetRoofOpen,
      10,
      delta,
    );

    if (roofGroupRef.current) {
      const openAmt = roofOpenAmountRef.current;
      roofGroupRef.current.position.y = wallTopY + openAmt * 1.45;
      const s = Math.max(0.01, 1 - openAmt * 0.95);
      roofGroupRef.current.scale.set(1, s, 1);
      roofGroupRef.current.visible = openAmt < 0.92;
    }

    // Attic loft ceiling stays solid in downstairs indoor follow-cam, lifts cleanly in Free/Photo overhead cutaway
    const targetAtticHide =
      useDollhouseCutaway && state.gardenHouseFloor === 'ground' ? 1 : 0;
    atticCutawayRef.current = THREE.MathUtils.damp(
      atticCutawayRef.current,
      targetAtticHide,
      10,
      delta,
    );

    if (atticGroupRef.current) {
      const hideAmt = atticCutawayRef.current;
      atticGroupRef.current.position.y =
        GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y + hideAmt * 1.35;
      const s = Math.max(0.01, 1 - hideAmt * 0.95);
      atticGroupRef.current.scale.set(1, s, 1);
      atticGroupRef.current.visible = hideAmt < 0.92;
    }

    if (indoorLightRef.current) {
      const distFromHouse = Math.hypot(
        characterMotionState.x - GARDEN_HOUSE_CENTER.x,
        characterMotionState.z - GARDEN_HOUSE_CENTER.z,
      );
      const targetIntensity = inside
        ? lightPalette.baseIntensity
        : distFromHouse < 9.5
          ? 0.32
          : 0;
      indoorLightRef.current.intensity = THREE.MathUtils.damp(
        indoorLightRef.current.intensity,
        targetIntensity,
        6,
        delta,
      );
    }

    if (atticLightRef.current) {
      const distFromHouse = Math.hypot(
        characterMotionState.x - GARDEN_HOUSE_CENTER.x,
        characterMotionState.z - GARDEN_HOUSE_CENTER.z,
      );
      const targetAtticIntensity =
        inside && state.gardenHouseFloor === 'attic'
          ? lightPalette.baseIntensity * 0.95
          : distFromHouse < 9.5
            ? 0.22
            : 0;
      atticLightRef.current.intensity = THREE.MathUtils.damp(
        atticLightRef.current.intensity,
        targetAtticIntensity,
        6,
        delta,
      );
    }

    if (atticWindowSpotRef.current) {
      const targetSpot =
        inside && state.gardenHouseFloor === 'attic' ? 1.15 : 0;
      atticWindowSpotRef.current.intensity = THREE.MathUtils.damp(
        atticWindowSpotRef.current.intensity,
        targetSpot,
        6,
        delta,
      );
    }
    if (motesGroupRef.current && state.gardenHouseFloor === 'attic') {
      const t = stateFrame.clock.elapsedTime;
      for (let i = 0; i < motesGroupRef.current.children.length; i++) {
        const child = motesGroupRef.current.children[i];
        const base = ATTIC_MOTE_OFFSETS[i];
        if (!base) continue;
        child.position.y = base[1] + Math.sin(t * 0.9 + base[3]) * 0.08;
        child.position.x = base[0] + Math.cos(t * 0.65 + base[3]) * 0.05;
      }
    }
  });

  const wallHeight = GARDEN_HOUSE_WALL_HEIGHT;
  const wallCenterY = GARDEN_HOUSE_FLOOR_LOCAL_Y + wallHeight / 2;
  const wallT = GARDEN_HOUSE_WALL_THICKNESS;
  const wallZ = GARDEN_HOUSE_HALF_D - wallT / 2;
  const wallX = GARDEN_HOUSE_HALF_W - wallT / 2;
  const wallTopY = GARDEN_HOUSE_FLOOR_LOCAL_Y + wallHeight;

  const wallSpecs = useMemo(() => {
    const createWallWithHoles = (
      width: number,
      height: number,
      depth: number,
      holes: Array<{ cx: number; cy: number; w: number; h: number }>,
    ): THREE.BufferGeometry => {
      const shape = new THREE.Shape();
      const hw = width / 2;
      const hh = height / 2;
      shape.moveTo(-hw, -hh);
      shape.lineTo(hw, -hh);
      shape.lineTo(hw, hh);
      shape.lineTo(-hw, hh);
      shape.closePath();

      for (const hole of holes) {
        const path = new THREE.Path();
        const x0 = hole.cx - hole.w / 2;
        const x1 = hole.cx + hole.w / 2;
        const y0 = hole.cy - hole.h / 2;
        const y1 = hole.cy + hole.h / 2;
        path.moveTo(x0, y0);
        path.lineTo(x0, y1);
        path.lineTo(x1, y1);
        path.lineTo(x1, y0);
        path.closePath();
        shape.holes.push(path);
      }

      const geom = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: false,
      });
      geom.translate(0, 0, -depth / 2);
      geom.computeVertexNormals();
      return geom;
    };

    const windowLocalY = 1.56 - wallCenterY; // -0.04 relative to wall center

    // Side walls run along Z (depth along X), so rotateY(PI/2) maps shape X -> -Z
    const sideLen = GARDEN_HOUSE_HALF_D * 2 - wallT * 2;
    const westWallExt = createWallWithHoles(sideLen, wallHeight, wallT, [
      { cx: 0.55, cy: windowLocalY, w: 0.68, h: 0.72 }, // z = -0.55 maps to +0.55 before rotateY(PI/2)
    ]);
    westWallExt.rotateY(Math.PI / 2);
    // Welt-UVs im Schalungs-Maßstab statt Extrude-Standard-UVs.
    applyWorldUv(westWallExt, SURFACE_SPECS.siding.tileMeters);
    const westWallInt = createWallWithHoles(sideLen - 0.04, wallHeight - 0.16, 0.015, [
      { cx: 0.55, cy: windowLocalY + 0.05, w: 0.68, h: 0.72 },
    ]);
    westWallInt.rotateY(Math.PI / 2);
    applyWorldUv(westWallInt, SURFACE_SPECS.wallpaper.tileMeters);

    const eastWallExt = createWallWithHoles(sideLen, wallHeight, wallT, [
      { cx: 0.52, cy: windowLocalY, w: 0.76, h: 0.78 }, // z = -0.52
      { cx: -0.92, cy: windowLocalY, w: 0.76, h: 0.78 }, // z = +0.92
    ]);
    eastWallExt.rotateY(Math.PI / 2);
    applyWorldUv(eastWallExt, SURFACE_SPECS.siding.tileMeters);
    const eastWallInt = createWallWithHoles(sideLen - 0.04, wallHeight - 0.16, 0.015, [
      { cx: 0.52, cy: windowLocalY + 0.05, w: 0.76, h: 0.78 },
      { cx: -0.92, cy: windowLocalY + 0.05, w: 0.76, h: 0.78 },
    ]);
    eastWallInt.rotateY(Math.PI / 2);
    applyWorldUv(eastWallInt, SURFACE_SPECS.wallpaper.tileMeters);

    const doorRightEdgeLocal = GARDEN_HOUSE_DOOR_LOCAL_X + 0.49;
    const southRightLenLocal = GARDEN_HOUSE_HALF_W - doorRightEdgeLocal;
    const southRightCenterX = doorRightEdgeLocal + southRightLenLocal / 2;
    const southWinOffset = 1.15 - southRightCenterX;

    const southEastWallExt = createWallWithHoles(southRightLenLocal, wallHeight, wallT, [
      { cx: southWinOffset, cy: windowLocalY, w: 1.24, h: 0.8 },
    ]);
    const southEastWallInt = createWallWithHoles(
      southRightLenLocal - 0.16,
      wallHeight - 0.16,
      0.015,
      [{ cx: southWinOffset, cy: windowLocalY + 0.05, w: 1.24, h: 0.8 }],
    );
    applyWorldUv(southEastWallExt, SURFACE_SPECS.siding.tileMeters);
    applyWorldUv(southEastWallInt, SURFACE_SPECS.wallpaper.tileMeters);

    return {
      westWallExt,
      westWallInt,
      eastWallExt,
      eastWallInt,
      southEastWallExt,
      southEastWallInt,
    };
  }, [wallCenterY, wallHeight, wallT]);

  useEffect(() => {
    return () => {
      wallSpecs.westWallExt.dispose();
      wallSpecs.westWallInt.dispose();
      wallSpecs.eastWallExt.dispose();
      wallSpecs.eastWallInt.dispose();
      wallSpecs.southEastWallExt.dispose();
      wallSpecs.southEastWallInt.dispose();
    };
  }, [wallSpecs]);

  const botanicalDecorGeos = useMemo(
    () => ({
      porchPlant: createMeadowFlowerClusterGeometry(7, '#f09db6', 0.14),
      windowBoxPink: createMeadowFlowerClusterGeometry(11, '#f3b7c8', 0.105),
      windowBoxCream: createMeadowFlowerClusterGeometry(15, '#fff0b8', 0.1),
      chimneyMoss: createMossCushionGeometry(19),
      curtainFinial: createTurnedFinialGeometry(0.025, 0.055, 14),
      gableFinial: createTurnedFinialGeometry(0.068, 0.26, 18),
      herbBundle: createDriedHerbBundleGeometry(0.068, 0.24),
      atticFlame: createTeardropGeometry(0.016, 0.044, 10),
    }),
    [],
  );

  useEffect(() => {
    return () => {
      Object.values(botanicalDecorGeos).forEach((g) => g.dispose());
    };
  }, [botanicalDecorGeos]);

  const roofSpecs = useMemo(() => {
    const halfW = GARDEN_HOUSE_HALF_W;
    const halfD = GARDEN_HOUSE_HALF_D;
    const pitch = Math.PI / 4.75; // ~37.9° generous cottage gable pitch for cozy attic
    const cosA = Math.cos(pitch);
    const sinA = Math.sin(pitch);
    const tanA = Math.tan(pitch);
    const roofThick = GARDEN_HOUSE_ROOF_THICKNESS;
    const eaveOverhangX = GARDEN_HOUSE_EAVE_OVERHANG_X;
    const gableOverhangZ = GARDEN_HOUSE_GABLE_OVERHANG_Z;
    const eaveX = halfW + eaveOverhangX;
    const roofLengthZ = halfD * 2 + gableOverhangZ * 2;
    const eaveUnderY = -eaveOverhangX * tanA;
    const peakUnderY = halfW * tanA;
    const peakTopY = peakUnderY + roofThick / cosA;
    const eaveTopX = eaveX + roofThick * sinA;
    const eaveTopY = eaveUnderY + roofThick * cosA;

    // Seamless one-piece pitched roof cross-section extruded along Z
    const roofShape = new THREE.Shape();
    roofShape.moveTo(-eaveX, eaveUnderY);
    roofShape.lineTo(0, peakUnderY);
    roofShape.lineTo(eaveX, eaveUnderY);
    roofShape.lineTo(eaveTopX, eaveTopY);
    roofShape.lineTo(0, peakTopY);
    roofShape.lineTo(-eaveTopX, eaveTopY);
    roofShape.closePath();

    const roofGeometry = new THREE.ExtrudeGeometry(roofShape, {
      depth: roofLengthZ,
      bevelEnabled: false,
    });
    roofGeometry.translate(0, 0, -roofLengthZ / 2);
    roofGeometry.computeVertexNormals();
    // Ziegelreihen im realen Deckmaß entlang der Schräge (nicht projiziert).
    applyWorldUv(roofGeometry, SURFACE_SPECS['roof-tile'].tileMeters);

    // Warm interior timber ceiling lining bonded under the roof inside the walls
    const innerSpanX = halfW - wallT * 0.65;
    const innerUnderY = (halfW - innerSpanX) * tanA - 0.018;
    const innerRoofTopY = peakUnderY + 0.008;
    const innerCeilingShape = new THREE.Shape();
    innerCeilingShape.moveTo(-innerSpanX, innerUnderY);
    innerCeilingShape.lineTo(0, innerRoofTopY - 0.018);
    innerCeilingShape.lineTo(innerSpanX, innerUnderY);
    innerCeilingShape.lineTo(innerSpanX, innerUnderY + 0.026);
    innerCeilingShape.lineTo(0, innerRoofTopY);
    innerCeilingShape.lineTo(-innerSpanX, innerUnderY + 0.026);
    innerCeilingShape.closePath();

    const innerCeilingLen = halfD * 2 - wallT * 1.4;
    const innerCeilingGeometry = new THREE.ExtrudeGeometry(innerCeilingShape, {
      depth: innerCeilingLen,
      bevelEnabled: false,
    });
    innerCeilingGeometry.translate(0, 0, -innerCeilingLen / 2);
    innerCeilingGeometry.computeVertexNormals();
    applyWorldUv(innerCeilingGeometry, SURFACE_SPECS.floorboards.tileMeters);

    // Matching front/back gable bargeboard fascia wrapping the roof edge cleanly
    const fasciaThick = 0.165;
    const fasciaDepth = 0.07;
    const fasciaEaveX = eaveX + 0.015;
    const fasciaEaveUnderY = -(eaveOverhangX + 0.015) * tanA - 0.015;
    const fasciaPeakUnderY = peakUnderY - 0.015;
    const fasciaPeakTopY = fasciaPeakUnderY + fasciaThick / cosA;
    const fasciaEaveTopX = fasciaEaveX + fasciaThick * sinA;
    const fasciaEaveTopY = fasciaEaveUnderY + fasciaThick * cosA;

    const bargeboardShape = new THREE.Shape();
    bargeboardShape.moveTo(-fasciaEaveX, fasciaEaveUnderY);
    bargeboardShape.lineTo(0, fasciaPeakUnderY);
    bargeboardShape.lineTo(fasciaEaveX, fasciaEaveUnderY);
    bargeboardShape.lineTo(fasciaEaveTopX, fasciaEaveTopY);
    bargeboardShape.lineTo(0, fasciaPeakTopY);
    bargeboardShape.lineTo(-fasciaEaveTopX, fasciaEaveTopY);
    bargeboardShape.closePath();

    const bargeboardGeometry = new THREE.ExtrudeGeometry(bargeboardShape, {
      depth: fasciaDepth,
      bevelEnabled: false,
    });
    bargeboardGeometry.translate(0, 0, -fasciaDepth / 2);
    bargeboardGeometry.computeVertexNormals();
    applyWorldUv(bargeboardGeometry, SURFACE_SPECS.timber.tileMeters);

    // Exact triangular gable wall geometry overlapping walls & roof core with round attic window hole
    const gableShape = new THREE.Shape();
    gableShape.moveTo(-halfW, -0.025);
    gableShape.lineTo(halfW, -0.025);
    gableShape.lineTo(halfW, 0.06);
    gableShape.lineTo(0, peakUnderY + 0.08);
    gableShape.lineTo(-halfW, 0.06);
    gableShape.closePath();

    const gableWindowHole = new THREE.Path();
    gableWindowHole.absarc(0, 0.82, 0.23, 0, Math.PI * 2, true);
    gableShape.holes.push(gableWindowHole);

    const gableGeometry = new THREE.ExtrudeGeometry(gableShape, {
      depth: wallT,
      bevelEnabled: false,
    });
    gableGeometry.translate(0, 0, -wallT / 2);
    gableGeometry.computeVertexNormals();
    applyWorldUv(gableGeometry, SURFACE_SPECS.siding.tileMeters);

    // Interior gable wall lining matching room theme (zero exterior color bleed indoors)
    const intGableW = halfW - wallT * 0.95;
    const intGablePeakY = intGableW * tanA;
    const intGableShape = new THREE.Shape();
    intGableShape.moveTo(-intGableW, 0.04);
    intGableShape.lineTo(intGableW, 0.04);
    intGableShape.lineTo(0, intGablePeakY + 0.03);
    intGableShape.closePath();
    const intGableHole = new THREE.Path();
    intGableHole.absarc(0, 0.82, 0.23, 0, Math.PI * 2, true);
    intGableShape.holes.push(intGableHole);

    const interiorGableGeometry = new THREE.ExtrudeGeometry(intGableShape, {
      depth: 0.015,
      bevelEnabled: false,
    });
    interiorGableGeometry.translate(0, 0, -0.0075);
    interiorGableGeometry.computeVertexNormals();
    applyWorldUv(interiorGableGeometry, SURFACE_SPECS.wallpaper.tileMeters);

    // Sloped West & East eave wall-plate wedges with explicit CCW winding (no negative scale!)
    const eaveWallLen = halfD * 2 - wallT * 2 + 0.02;
    const westEavePlateShape = new THREE.Shape();
    westEavePlateShape.moveTo(-halfW, -0.018);
    westEavePlateShape.lineTo(-halfW + wallT, -0.018);
    westEavePlateShape.lineTo(-halfW + wallT, wallT * tanA + 0.022);
    westEavePlateShape.lineTo(-halfW, 0.022);
    westEavePlateShape.closePath();

    const westEavePlateGeometry = new THREE.ExtrudeGeometry(westEavePlateShape, {
      depth: eaveWallLen,
      bevelEnabled: false,
    });
    westEavePlateGeometry.translate(0, 0, -eaveWallLen / 2);
    westEavePlateGeometry.computeVertexNormals();
    applyWorldUv(westEavePlateGeometry, SURFACE_SPECS.timber.tileMeters);

    const eastEavePlateShape = new THREE.Shape();
    eastEavePlateShape.moveTo(halfW - wallT, -0.018);
    eastEavePlateShape.lineTo(halfW, -0.018);
    eastEavePlateShape.lineTo(halfW, 0.022);
    eastEavePlateShape.lineTo(halfW - wallT, wallT * tanA + 0.022);
    eastEavePlateShape.closePath();

    const eastEavePlateGeometry = new THREE.ExtrudeGeometry(eastEavePlateShape, {
      depth: eaveWallLen,
      bevelEnabled: false,
    });
    eastEavePlateGeometry.translate(0, 0, -eaveWallLen / 2);
    eastEavePlateGeometry.computeVertexNormals();
    applyWorldUv(eastEavePlateGeometry, SURFACE_SPECS.timber.tileMeters);

    return {
      roofLengthZ,
      peakTopY,
      eaveTopX,
      eaveX,
      eaveUnderY,
      eaveTopY,
      roofGeometry,
      innerCeilingGeometry,
      bargeboardGeometry,
      gableGeometry,
      interiorGableGeometry,
      westEavePlateGeometry,
      eastEavePlateGeometry,
    };
  }, [wallT]);

  useEffect(() => {
    return () => {
      roofSpecs.roofGeometry.dispose();
      roofSpecs.innerCeilingGeometry.dispose();
      roofSpecs.bargeboardGeometry.dispose();
      roofSpecs.gableGeometry.dispose();
      roofSpecs.interiorGableGeometry.dispose();
      roofSpecs.westEavePlateGeometry.dispose();
      roofSpecs.eastEavePlateGeometry.dispose();
    };
  }, [roofSpecs]);

  const roofTiles = useMemo(
    () =>
      buildRoofTileLayout({
        eaveTopX: roofSpecs.eaveTopX,
        eaveTopY: roofSpecs.eaveTopY,
        peakTopY: roofSpecs.peakTopY,
        roofLengthZ: roofSpecs.roofLengthZ,
        tier: detailTier,
      }),
    [roofSpecs, detailTier],
  );
  // Sparrenköpfe unter beiden Traufen (sichtbare Dachkonstruktion)
  const rafterTails = useMemo<BoxTransform[]>(() => {
    const items: BoxTransform[] = [];
    const pitch = Math.PI / 4.75;
    const step = detailTier === 'full' ? 0.46 : 0.62;
    for (const side of [-1, 1]) {
      for (let z = -roofSpecs.roofLengthZ / 2 + 0.24; z < roofSpecs.roofLengthZ / 2 - 0.1; z += step) {
        items.push({
          position: [side * (roofSpecs.eaveX - 0.1), roofSpecs.eaveUnderY + 0.02, z],
          rotation: [0, 0, -side * pitch],
          scale: [0.52, 0.075, 0.07],
          color: '#e9e2d4',
        });
      }
    }
    return items;
  }, [roofSpecs, detailTier]);
  // Dachboden-Sparren + Kehlbalken (innen sichtbare Konstruktion)
  const atticRafters = useMemo<BoxTransform[]>(() => {
    const items: BoxTransform[] = [];
    const pitch = Math.PI / 4.75;
    for (const rz of [-1.8, -1.2, -0.6, 0, 0.6, 1.2, 1.8]) {
      for (const side of [-1, 1]) {
        items.push({
          position: [side * 1.18, 1.18, rz],
          rotation: [0, 0, -side * pitch],
          scale: [3.0, 0.09, 0.07],
          color: '#e9e2d4',
        });
      }
      items.push({
        position: [0, 1.52, rz],
        scale: [1.66, 0.08, 0.07],
        color: '#ded2bd',
      });
    }
    return items;
  }, []);

  // Punkt 11: instanzierte Dachboden-Detail-Lage (Binder, Pfetten,
  // Giebel-Fachwerk, Drempel, Traufen-Lager, Regal, Bilder).
  const atticDetailLayout = useMemo(
    () => buildAtticDetailLayout(detailTier),
    [detailTier],
  );

  const handleDoorClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();
    toggleGardenHouseDoor();
  };

  const handleWindowClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();
    if (useGameStore.getState().gardenHouseFloor === 'attic') return;
    toggleGardenHouseWindows();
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

  // Statisches Batching (staticBatch.ts): Thema/Teppich/Lichtfarbe/
  // Lichterkette ändern Aussehen bzw. Struktur → Batch neu bauen.
  const houseBatchKey = `${houseInterior.wallTheme}|${houseInterior.rugStyle}|${houseInterior.lightingWarmth}|${houseInterior.extraFairyLights ? 1 : 0}`;

  const doorLeftEdge = GARDEN_HOUSE_DOOR_LOCAL_X - 0.49; // -1.79
  const doorRightEdge = GARDEN_HOUSE_DOOR_LOCAL_X + 0.49; // -0.81
  const southLeftLen = doorLeftEdge - -GARDEN_HOUSE_HALF_W; // 0.76
  const southRightLen = GARDEN_HOUSE_HALF_W - doorRightEdge; // 3.36

  return (
    <group position={[GARDEN_HOUSE_CENTER.x, groundY, GARDEN_HOUSE_CENTER.z]}>
      <StaticBatch batchKey={houseBatchKey} cacheId="house-1">
      {/* Stone Cottage Foundation with deep terrain skirt (top at local y = 0.36) */}
      <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
        <boxGeometry
          args={[GARDEN_HOUSE_HALF_W * 2 + 0.1, 0.56, GARDEN_HOUSE_HALF_D * 2 + 0.1]}
        />
        <BuildingMaterial surface="sandstone" color="#8d897f" size={[5.2, 0.56]} roughness={0.92} />
      </mesh>

      {/* Bruchstein-Sockel: zwei Steinlagen, Abdeckgesims, Moos am Fuß */}
      <InstancedBoxes items={foundationStones} surface="sandstone" repeat={[0.5, 0.25]} tint="#a8a296" roughness={0.94} />
      <InstancedBoxes items={mossSkirt} surface="moss" repeat={[0.5, 0.5]} tint="#7d9a66" roughness={0.96} castShadow={false} />
      {[
        { pos: [0, 0.335, -GARDEN_HOUSE_HALF_D - 0.045] as const, size: [GARDEN_HOUSE_HALF_W * 2 + 0.22, 0.055, 0.16] as const },
        // Süd-Gesims endet beidseits der Türöffnung statt quer vor
        // dem unteren Türblatt durchzulaufen.
        { pos: [(-GARDEN_HOUSE_HALF_W - 0.11 + doorLeftEdge - 0.02) / 2, 0.335, GARDEN_HOUSE_HALF_D + 0.045] as const, size: [doorLeftEdge - 0.02 - (-GARDEN_HOUSE_HALF_W - 0.11), 0.055, 0.16] as const },
        { pos: [(doorRightEdge + 0.02 + GARDEN_HOUSE_HALF_W + 0.11) / 2, 0.335, GARDEN_HOUSE_HALF_D + 0.045] as const, size: [GARDEN_HOUSE_HALF_W + 0.11 - (doorRightEdge + 0.02), 0.055, 0.16] as const },
        { pos: [-GARDEN_HOUSE_HALF_W - 0.045, 0.335, 0] as const, size: [0.16, 0.055, GARDEN_HOUSE_HALF_D * 2 + 0.22] as const },
        { pos: [GARDEN_HOUSE_HALF_W + 0.045, 0.335, 0] as const, size: [0.16, 0.055, GARDEN_HOUSE_HALF_D * 2 + 0.22] as const },
      ].map((ledge, i) => (
        <mesh key={`plinth-ledge-${i}`} position={[ledge.pos[0], ledge.pos[1], ledge.pos[2]]} castShadow receiveShadow>
          <boxGeometry args={[ledge.size[0], ledge.size[1], ledge.size[2]]} />
          <BuildingMaterial surface="limestone" color="#8f8b81" size={[ledge.size[0], 0.16]} roughness={0.88} />
        </mesh>
      ))}

      {/* Veranda vor der Tür als Rahmenkonstruktion (Wangen, Front-
          blende, Pfosten, Balken unter den Dielen) statt massiver
          Kiste, die wie ein Block vor dem unteren Türblatt stand. */}
      <group position={[GARDEN_HOUSE_DOOR_LOCAL_X, 0, GARDEN_HOUSE_HALF_D + 0.3]}>
        {[-0.88, 0.88].map((sx, i) => (
          <mesh key={`porch-stringer-${i}`} position={[sx, 0.17, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.07, 0.34, 0.62]} />
            <BuildingMaterial surface="timber" color="#6e4f33" size={[0.62, 0.34]} roughness={0.84} />
          </mesh>
        ))}
        <mesh position={[0, 0.17, 0.285]} castShadow receiveShadow>
          <boxGeometry args={[1.83, 0.34, 0.06]} />
          <BuildingMaterial surface="timber" color="#75563c" size={[1.83, 0.34]} roughness={0.84} />
        </mesh>
        {[-0.78, 0, 0.78].map((px, i) => (
          <mesh key={`porch-post-${i}`} position={[px, 0.02, 0.24]} castShadow>
            <boxGeometry args={[0.09, 0.4, 0.09]} />
            <BuildingMaterial surface="timber" color="#5d4029" size={[0.09, 0.4]} roughness={0.86} />
          </mesh>
        ))}
        {[-0.6, -0.2, 0.2, 0.6].map((px, i) => (
          <mesh key={`porch-joist-${i}`} position={[px, 0.325, 0]} castShadow>
            <boxGeometry args={[0.06, 0.07, 0.6]} />
            <BuildingMaterial surface="timber" color="#65462e" size={[0.6, 0.07]} roughness={0.85} />
          </mesh>
        ))}
      </group>
      <InstancedBoxes items={porchPlanks} surface="timber-vertical" repeat={[0.25, 0.75]} tint="#8a6544" roughness={0.84} />
      {/* Veranda-Geländer beidseitig (außerhalb der Treppenbreite) */}
      {[-0.88, 0.88].map((rx, i) => (
        <group
          key={`porch-rail-${i}`}
          position={[GARDEN_HOUSE_DOOR_LOCAL_X + rx, GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.02, GARDEN_HOUSE_HALF_D + 0.32]}
        >
          <Railing length={0.58} height={0.62} color={wallPalette.trim} tier={detailTier} />
        </group>
      ))}
      {[
        { z: GARDEN_HOUSE_HALF_D + 0.73, topY: 0.25, color: '#745339' },
        { z: GARDEN_HOUSE_HALF_D + 0.99, topY: 0.14, color: '#6b4b33' },
        { z: GARDEN_HOUSE_HALF_D + 1.25, topY: 0.03, color: '#62442e' },
      ].map((step, sIdx) => {
        const baseBottom = -0.22;
        const stepH = step.topY - baseBottom;
        return (
          <group key={`porch-step-${sIdx}`}>
          <mesh
            position={[GARDEN_HOUSE_DOOR_LOCAL_X, baseBottom + stepH * 0.5, step.z]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[1.54, stepH, 0.27]} />
            <BuildingMaterial surface="floorboards" color={step.color} size={[1.54, 0.27]} roughness={0.84} />
          </mesh>
          {/* Abgenutzte Stufenkante (heller, wo Füße auftreten) */}
          <mesh position={[GARDEN_HOUSE_DOOR_LOCAL_X, step.topY + 0.006, step.z + 0.1]} receiveShadow>
            <boxGeometry args={[1.3, 0.014, 0.09]} />
            <BuildingMaterial surface="timber" color="#a07c55" size={[1.3, 0.014]} roughness={0.7} />
          </mesh>
          </group>
        );
      })}
      {/* Sloped Porch Stair Side Cheek Stringers */}
      {[-0.81, 0.81].map((sx, sIdx) => (
        <mesh
          key={`porch-stringer-${sIdx}`}
          position={[GARDEN_HOUSE_DOOR_LOCAL_X + sx, 0.14, GARDEN_HOUSE_HALF_D + 0.96]}
          rotation={[0.39, 0, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[0.08, 0.2, 0.96]} />
          <BuildingMaterial surface="timber" color="#5c402b" size={[0.96, 0.2]} roughness={0.88} />
        </mesh>
      ))}
      {/* Grounded Stone Landing Slab at Foot of Steps */}
      <mesh
        position={[GARDEN_HOUSE_DOOR_LOCAL_X, -0.09, GARDEN_HOUSE_HALF_D + 1.38]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[1.76, 0.18, 0.42]} />
        <BuildingMaterial surface="stone-flags" color="#8f8b81" size={[1.76, 0.18]} roughness={0.9} />
      </mesh>
      {/* Porch Lantern Post & Flower Pot */}
      <group position={[GARDEN_HOUSE_DOOR_LOCAL_X + 0.76, GARDEN_HOUSE_FLOOR_LOCAL_Y, GARDEN_HOUSE_HALF_D + 0.42]}>
        <mesh position={[0, 0.11, 0]} castShadow>
          <cylinderGeometry args={[0.12, 0.09, 0.22, 10]} />
          <BuildingMaterial surface="terracotta" color="#b97252" size={[0.754, 0.22]} roughness={0.84} />
        </mesh>
        <mesh position={[0, 0.21, 0]} geometry={botanicalDecorGeos.porchPlant} castShadow>
          <meshStandardMaterial vertexColors roughness={0.76} />
        </mesh>
      </group>

      {/* Perimeter Walls */}
      {/* North Wall */}
      <mesh position={[0, wallCenterY, -wallZ]} castShadow receiveShadow>
        <boxGeometry args={[GARDEN_HOUSE_HALF_W * 2, wallHeight, wallT]} />
        <BuildingMaterial surface="siding" color={wallPalette.exterior} size={[5.1, wallHeight]} roughness={0.82} />
      </mesh>
      {/* Interior North Accent Lining */}
      <mesh position={[0, wallCenterY - 0.05, -wallZ + wallT / 2 + 0.008]} receiveShadow>
        <boxGeometry args={[GARDEN_HOUSE_HALF_W * 2 - 0.28, wallHeight - 0.16, 0.015]} />
        <BuildingMaterial surface="wallpaper" color={wallPalette.interiorPanel} size={[4.8, wallHeight - 0.16]} roughness={0.9} />
      </mesh>

      {/* West Wall (with Window Opening) & Sloped Eave Wall-Plate */}
      <mesh
        geometry={wallSpecs.westWallExt}
        position={[-wallX, wallCenterY, 0]}
        castShadow
        receiveShadow
      >
        <BuildingMaterial surface="siding" color={wallPalette.exterior} worldUv roughness={0.82} />
      </mesh>
      <mesh
        geometry={wallSpecs.westWallInt}
        position={[-wallX + wallT / 2 + 0.008, wallCenterY - 0.05, 0]}
        receiveShadow
      >
        <BuildingMaterial surface="wallpaper" color={wallPalette.interiorPanel} worldUv roughness={0.9} />
      </mesh>
      <mesh
        geometry={roofSpecs.westEavePlateGeometry}
        position={[0, wallTopY, 0]}
        castShadow
        receiveShadow
      >
        <BuildingMaterial surface="timber" color="#674831" worldUv roughness={0.82} />
      </mesh>

      {/* East Wall (with 2 Window Openings) & Explicitly-Wound Sloped Eave Wall-Plate */}
      <mesh
        geometry={wallSpecs.eastWallExt}
        position={[wallX, wallCenterY, 0]}
        castShadow
        receiveShadow
      >
        <BuildingMaterial surface="siding" color={wallPalette.exterior} worldUv roughness={0.82} />
      </mesh>
      <mesh
        geometry={wallSpecs.eastWallInt}
        position={[wallX - wallT / 2 - 0.008, wallCenterY - 0.05, 0]}
        receiveShadow
      >
        <BuildingMaterial surface="wallpaper" color={wallPalette.interiorPanel} worldUv roughness={0.9} />
      </mesh>
      <mesh
        geometry={roofSpecs.eastEavePlateGeometry}
        position={[0, wallTopY, 0]}
        castShadow
        receiveShadow
      >
        <BuildingMaterial surface="timber" color="#674831" worldUv roughness={0.82} />
      </mesh>

      {/* South-West Wall (left of doorway) & Interior Lining */}
      <mesh
        position={[-GARDEN_HOUSE_HALF_W + southLeftLen / 2, wallCenterY, wallZ]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[southLeftLen, wallHeight, wallT]} />
        <BuildingMaterial surface="siding" color={wallPalette.exterior} size={[southLeftLen, wallHeight]} roughness={0.82} />
      </mesh>
      <mesh
        position={[
          -GARDEN_HOUSE_HALF_W + wallT + (southLeftLen - wallT) / 2,
          wallCenterY - 0.05,
          wallZ - wallT / 2 - 0.008,
        ]}
        receiveShadow
      >
        <boxGeometry args={[southLeftLen - wallT - 0.04, wallHeight - 0.16, 0.015]} />
        <BuildingMaterial surface="wallpaper" color={wallPalette.interiorPanel} size={[southLeftLen, wallHeight - 0.16]} roughness={0.9} />
      </mesh>

      {/* South-East Wall (right of doorway, with Double Window Opening) */}
      <mesh
        geometry={wallSpecs.southEastWallExt}
        position={[doorRightEdge + southRightLen / 2, wallCenterY, wallZ]}
        castShadow
        receiveShadow
      >
        <BuildingMaterial surface="siding" color={wallPalette.exterior} worldUv roughness={0.82} />
      </mesh>
      <mesh
        geometry={wallSpecs.southEastWallInt}
        position={[
          doorRightEdge + southRightLen / 2,
          wallCenterY - 0.05,
          wallZ - wallT / 2 - 0.008,
        ]}
        receiveShadow
      >
        <BuildingMaterial surface="wallpaper" color={wallPalette.interiorPanel} worldUv roughness={0.9} />
      </mesh>

      {/* Exterior Corner Timber Posts sealing all 4 wall junctions */}
      {[
        [-wallX, -wallZ],
        [wallX, -wallZ],
        [-wallX, wallZ],
        [wallX, wallZ],
      ].map(([cx, cz], idx) => (
        <mesh
          key={`corner-post-${idx}`}
          position={[cx, wallCenterY, cz]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[wallT + 0.03, wallHeight + 0.02, wallT + 0.03]} />
          <BuildingMaterial surface="timber-vertical" color={wallPalette.trim} size={[0.15, wallHeight]} roughness={0.8} />
        </mesh>
      ))}

      {/* Fachwerk: Schwelle/Rähm/Ständer/Eckstreben (instanziert) + Holznägel */}
      <InstancedBoxes items={timberFrame} surface="timber" repeat={[1.5, 0.25]} tint={wallPalette.trim} roughness={0.8} />
      {[-2.42, -0.68, 0.02, 2.42].map((px, i) => (
        <TimberPeg key={`peg-s-${i}`} position={[px, GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.07, GARDEN_HOUSE_HALF_D + 0.062]} />
      ))}
      {[-2.42, -1.28, 0, 1.28, 2.42].map((px, i) => (
        <TimberPeg key={`peg-n-${i}`} position={[px, GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.07, -GARDEN_HOUSE_HALF_D - 0.062]} />
      ))}

      {/* Doorway Lintel above Door + Matching Interior Panel */}
      <mesh
        position={[
          GARDEN_HOUSE_DOOR_LOCAL_X,
          GARDEN_HOUSE_FLOOR_LOCAL_Y + GARDEN_HOUSE_DOOR_HEIGHT + 0.38,
          wallZ,
        ]}
        castShadow
        receiveShadow
      >
        <boxGeometry
          args={[
            0.98,
            wallHeight - GARDEN_HOUSE_DOOR_HEIGHT,
            wallT,
          ]}
        />
        <BuildingMaterial surface="siding" color={wallPalette.exterior} size={[0.98, wallHeight - GARDEN_HOUSE_DOOR_HEIGHT]} roughness={0.82} />
      </mesh>
      <mesh
        position={[
          GARDEN_HOUSE_DOOR_LOCAL_X,
          GARDEN_HOUSE_FLOOR_LOCAL_Y + GARDEN_HOUSE_DOOR_HEIGHT + 0.36,
          wallZ - wallT / 2 - 0.008,
        ]}
        receiveShadow
      >
        <boxGeometry args={[0.94, wallHeight - GARDEN_HOUSE_DOOR_HEIGHT - 0.08, 0.015]} />
        <BuildingMaterial surface="wallpaper" color={wallPalette.interiorPanel} size={[0.94, wallHeight - GARDEN_HOUSE_DOOR_HEIGHT]} roughness={0.9} />
      </mesh>

      {/* Timber Door Jambs & Threshold */}
      <mesh position={[doorLeftEdge - 0.03, GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.86, wallZ]} castShadow>
        <boxGeometry args={[0.06, GARDEN_HOUSE_DOOR_HEIGHT, wallT + 0.04]} />
        <BuildingMaterial surface="timber-vertical" color={wallPalette.trim} size={[0.06, GARDEN_HOUSE_DOOR_HEIGHT]} roughness={0.8} />
      </mesh>
      <mesh position={[doorRightEdge + 0.03, GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.86, wallZ]} castShadow>
        <boxGeometry args={[0.06, GARDEN_HOUSE_DOOR_HEIGHT, wallT + 0.04]} />
        <BuildingMaterial surface="timber-vertical" color={wallPalette.trim} size={[0.06, GARDEN_HOUSE_DOOR_HEIGHT]} roughness={0.8} />
      </mesh>
      <mesh position={[GARDEN_HOUSE_DOOR_LOCAL_X, GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.015, wallZ]} receiveShadow>
        <boxGeometry args={[0.98, 0.03, wallT + 0.04]} />
        <BuildingMaterial surface="timber" color="#5d4029" roughness={0.82} />
      </mesh>

      {/* Innere Tuerzierleisten (Architrav) auf der Raumseite: decken den
          Uebergang Zarge/Wandverkleidung ab, statt roher Wandkanten */}
      {[GARDEN_HOUSE_DOOR_INTERIOR_TRIM.leftCenterX, GARDEN_HOUSE_DOOR_INTERIOR_TRIM.rightCenterX].map(
        (trimX, i) => (
          <mesh
            key={`door-interior-trim-${i}`}
            position={[
              trimX,
              GARDEN_HOUSE_FLOOR_LOCAL_Y + GARDEN_HOUSE_DOOR_HEIGHT / 2,
              GARDEN_HOUSE_DOOR_INTERIOR_TRIM.faceZ,
            ]}
            castShadow
            receiveShadow
          >
            <boxGeometry
              args={[
                GARDEN_HOUSE_DOOR_INTERIOR_TRIM.width,
                GARDEN_HOUSE_DOOR_HEIGHT,
                GARDEN_HOUSE_DOOR_INTERIOR_TRIM.depth,
              ]}
            />
            <BuildingMaterial surface="timber" color={wallPalette.trim} roughness={0.8} />
          </mesh>
        ),
      )}
      <mesh
        position={[
          GARDEN_HOUSE_DOOR_LOCAL_X,
          GARDEN_HOUSE_DOOR_INTERIOR_TRIM.headCenterY,
          GARDEN_HOUSE_DOOR_INTERIOR_TRIM.faceZ,
        ]}
        castShadow
        receiveShadow
      >
        <boxGeometry
          args={[
            GARDEN_HOUSE_DOOR_OPENING.rightX -
              GARDEN_HOUSE_DOOR_OPENING.leftX +
              GARDEN_HOUSE_DOOR_INTERIOR_TRIM.width * 2 + 0.04,
            GARDEN_HOUSE_DOOR_INTERIOR_TRIM.width,
            GARDEN_HOUSE_DOOR_INTERIOR_TRIM.depth,
          ]}
        />
        <BuildingMaterial surface="timber" color={wallPalette.trim} roughness={0.8} />
      </mesh>

      {/* Tür-Einfassung: Sturzbalken mit Konsolen + Wandlaterne daneben */}
      <mesh
        position={[GARDEN_HOUSE_DOOR_LOCAL_X, GARDEN_HOUSE_FLOOR_LOCAL_Y + GARDEN_HOUSE_DOOR_HEIGHT + 0.055, wallZ + 0.03]}
        castShadow
      >
        <boxGeometry args={[1.24, 0.11, wallT + 0.1]} />
        <BuildingMaterial surface="timber" color={wallPalette.trim} roughness={0.8} />
      </mesh>
      {[-1, 1].map((sd) => (
        <KneeBrace
          key={`door-corbel-${sd}`}
          position={[GARDEN_HOUSE_DOOR_LOCAL_X + sd * 0.52, GARDEN_HOUSE_FLOOR_LOCAL_Y + GARDEN_HOUSE_DOOR_HEIGHT - 0.12, wallZ + 0.06]}
          rotationZ={sd * 0.78}
          length={0.34}
          color={wallPalette.trim}
        />
      ))}
      {/* Wandlaterne rechts der Tür (Halter + Käfig + warmes Glas, kein Zusatzlicht) */}
      <group position={[doorRightEdge + 0.34, GARDEN_HOUSE_FLOOR_LOCAL_Y + 1.52, wallZ + 0.1]}>
        <mesh position={[0, 0.14, -0.05]} castShadow>
          <boxGeometry args={[0.04, 0.3, 0.04]} />
          <BuildingMaterial surface="metal" color="#33363a" size={[0.04, 0.3]} roughness={0.45} metalness={0.8} />
        </mesh>
        <mesh position={[0, 0.28, 0.03]} rotation={[0.5, 0, 0]} castShadow>
          <cylinderGeometry args={[0.014, 0.014, 0.2, 8]} />
          <BuildingMaterial surface="metal" color="#33363a" size={[0.04, 0.3]} roughness={0.45} metalness={0.8} />
        </mesh>
        <mesh position={[0, 0.16, 0.1]} castShadow>
          <coneGeometry args={[0.11, 0.09, 8]} />
          <BuildingMaterial surface="metal" color="#3a3d40" size={[0.691, 0.09]} roughness={0.42} metalness={0.82} />
        </mesh>
        <mesh position={[0, 0.02, 0.1]}>
          <cylinderGeometry args={[0.062, 0.052, 0.17, 8]} />
          <GlassMaterial variant="gableWarm" emissive={lightPalette.emissive} emissiveIntensity={0.85} opacity={0.85} />
        </mesh>
        {[0, 1.57, 3.14, 4.71].map((a, i) => (
          <mesh key={i} position={[Math.cos(a) * 0.068, 0.02, 0.1 + Math.sin(a) * 0.068]}>
            <boxGeometry args={[0.012, 0.19, 0.012]} />
            <BuildingMaterial surface="metal" color="#33363a" size={[0.012, 0.19]} roughness={0.45} metalness={0.8} />
          </mesh>
        ))}
        <mesh position={[0, -0.08, 0.1]} castShadow>
          <cylinderGeometry args={[0.07, 0.055, 0.035, 8]} />
          <BuildingMaterial surface="metal" color="#3a3d40" size={[0.012, 0.19]} roughness={0.42} metalness={0.82} />
        </mesh>
      </group>

      {/* Interactive Hinged Plank Entrance Door (Planken, Leisten, Beschläge) */}
      <group
        ref={doorPivotRef}
        name={NO_STATIC_BATCH_NAME}
        position={[
          GARDEN_HOUSE_DOOR_LEAF.pivotX,
          GARDEN_HOUSE_DOOR_LEAF.pivotY,
          wallZ - GARDEN_HOUSE_DOOR_PIVOT_Z_OFFSET,
        ]}
        onClick={handleDoorClick}
        {...pointerHandlers}
      >
        <StaticBatch batchKey={houseBatchKey} cacheId="house-2">
          <GardenHouseDoorLeaf glassEmissive={lightPalette.emissive} />
        {/* Scharnierrollen exakt auf der Drehachse */}
        {GARDEN_HOUSE_DOOR_HINGE_YS.map((hy) => (
          <mesh key={`door-hinge-barrel-${hy}`} position={[0, hy, 0]} castShadow>
            <cylinderGeometry args={[0.028, 0.028, 0.16, 10]} />
            <BuildingMaterial surface="metal" color="#3a3d40" size={[0.176, 0.16]} roughness={0.42} metalness={0.82} />
          </mesh>
        ))}
        </StaticBatch>
      </group>

      {/* South Sunroom Double Window (Open 4-Bar Frame + Hinged Casements) */}
      <group
        position={[1.15, 1.56, wallZ]}
        onClick={handleWindowClick}
        {...pointerHandlers}
      >
        {/* Top lintel, bottom sill, left/right jambs & center mullion */}
        <mesh position={[0, 0.43, 0]} castShadow>
          <boxGeometry args={[1.38, 0.07, wallT + 0.04]} />
          <BuildingMaterial surface="timber" color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <mesh position={[0, -0.43, 0.01]} castShadow>
          <boxGeometry args={[1.42, 0.07, wallT + 0.07]} />
          <BuildingMaterial surface="timber" color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <mesh position={[-0.655, 0, 0]} castShadow>
          <boxGeometry args={[0.07, 0.82, wallT + 0.035]} />
          <BuildingMaterial surface="timber" color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <mesh position={[0.655, 0, 0]} castShadow>
          <boxGeometry args={[0.07, 0.82, wallT + 0.035]} />
          <BuildingMaterial surface="timber" color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <mesh position={[0, 0, 0]} castShadow>
          <boxGeometry args={[0.05, 0.8, wallT + 0.025]} />
          <BuildingMaterial surface="timber" color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <WindowSurround width={1.24} height={0.8} color={wallPalette.trim} />
        <group ref={southWinLeftRef} name={NO_STATIC_BATCH_NAME} position={[-0.62, 0, 0.02]}>
          <StaticBatch batchKey={houseBatchKey} cacheId="house-3" position={[0.295, 0, 0]}>
            <CasementSash width={0.57} height={0.77} frameColor={wallPalette.trim} glassEmissive={lightPalette.emissive} handleSide={1} />
          </StaticBatch>
        </group>
        <group ref={southWinRightRef} name={NO_STATIC_BATCH_NAME} position={[0.62, 0, 0.02]}>
          <StaticBatch batchKey={houseBatchKey} cacheId="house-4" position={[-0.295, 0, 0]}>
            <CasementSash width={0.57} height={0.77} frameColor={wallPalette.trim} glassEmissive={lightPalette.emissive} handleSide={-1} />
          </StaticBatch>
        </group>
        {/* Leinen-Vorhänge innen, an den Seiten gerafft */}
        {[-1, 1].map((sd) => (
          <group
            key={`curtain-s-${sd}`}
            position={[sd * 0.52, 0.06, SOUTH_WINDOW_CURTAIN.zOffsetFromWallCenter]}
          >
            <CurtainPanel width={0.24} height={0.8} color="#e7dcc6" />
          </group>
        ))}
        {/* Vorhangstange mit Endknöpfen und Wandhaltern, an der die
            Vorhänge hängen statt frei vor der Verkleidung zu schweben */}
        <group
          position={[
            0,
            SOUTH_WINDOW_CURTAIN.rodY - 1.56,
            SOUTH_WINDOW_CURTAIN.zOffsetFromWallCenter,
          ]}
        >
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry
              args={[0.014, 0.014, SOUTH_WINDOW_CURTAIN.rodLength, 8]}
            />
            <BuildingMaterial surface="metal" color="#6e5a33" roughness={0.36} metalness={0.84} />
          </mesh>
          {[-1, 1].map((sd) => (
            <group key={`curtain-rod-end-${sd}`}>
              <mesh
                position={[sd * (SOUTH_WINDOW_CURTAIN.rodLength / 2), 0, 0]}
                rotation={[0, 0, -sd * Math.PI / 2]}
                geometry={botanicalDecorGeos.curtainFinial}
                castShadow
              >
                <BuildingMaterial surface="metal" color="#6e5a33" size={[0.056, 0.056]} roughness={0.34} metalness={0.86} />
              </mesh>
              <mesh
                position={[sd * 0.68, 0, 0.045]}
                rotation={[Math.PI / 2, 0, 0]}
                castShadow
              >
                <cylinderGeometry args={[0.01, 0.01, 0.09, 8]} />
                <BuildingMaterial surface="metal" color="#3a3d40" size={[0.0628, 0.09]} roughness={0.44} metalness={0.8} />
              </mesh>
            </group>
          ))}
        </group>
      </group>
      {/* Fensterläden Süd (an die Wand geklappt) */}
      {[-1, 1].map((sd) => (
        <group key={`shutter-s-${sd}`} position={[1.15 + sd * 0.86, 1.56, wallZ + 0.045]}>
          <ShutterPanel width={0.36} height={0.84} color={wallPalette.trim} />
        </group>
      ))}
      {/* South Flower Box */}
      <group position={[1.15, 0.94, wallZ + 0.17]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.42, 0.22, 0.24]} />
          <BuildingMaterial surface="timber" color="#6a4932" size={[1.42, 0.22]} roughness={0.85} />
        </mesh>
        {/* Erde, Eisenbänder und Wandkonsolen des Blumenkastens */}
        <mesh position={[0, 0.105, 0]} receiveShadow>
          <boxGeometry args={[1.36, 0.03, 0.19]} />
          <BuildingMaterial surface="timber" color="#3d2c20" size={[1.36, 0.03]} roughness={0.98} />
        </mesh>
        {[-0.5, 0.5].map((bx, i) => (
          <group key={`fb-bracket-${i}`}>
            <mesh position={[bx, -0.02, -0.1]} rotation={[0.7, 0, 0]} castShadow>
              <boxGeometry args={[0.045, 0.3, 0.045]} />
              <BuildingMaterial surface="metal" color="#33363a" size={[0.045, 0.3]} roughness={0.45} metalness={0.8} />
            </mesh>
            <mesh position={[bx, 0, 0.125]}>
              <boxGeometry args={[0.05, 0.23, 0.015]} />
              <BuildingMaterial surface="metal" color="#33363a" size={[0.05, 0.23]} roughness={0.45} metalness={0.8} />
            </mesh>
          </group>
        ))}
        {[-0.48, -0.24, 0, 0.24, 0.48].map((fx, i) => (
          <mesh
            key={i}
            position={[fx, 0.115, 0]}
            rotation={[0, i * 1.25, 0]}
            geometry={
              i % 2 === 0
                ? botanicalDecorGeos.windowBoxPink
                : botanicalDecorGeos.windowBoxCream
            }
            castShadow
          >
            <meshStandardMaterial vertexColors roughness={0.74} />
          </mesh>
        ))}
      </group>

      {/* East Windows (Study & Sunroom, Open Frames + Interactive Casements) */}
      {[
        { z: -0.52, refObj: eastWinNorthRef },
        { z: 0.92, refObj: eastWinSouthRef },
      ].map(({ z, refObj }, idx) => (
        <group
          key={`east-win-${idx}`}
          position={[wallX, 1.56, z]}
          onClick={handleWindowClick}
          {...pointerHandlers}
        >
          <mesh position={[0, 0.42, 0]} castShadow>
            <boxGeometry args={[wallT + 0.04, 0.065, 0.88]} />
            <BuildingMaterial surface="timber" color={wallPalette.trim} roughness={0.82} />
          </mesh>
          <mesh position={[0.01, -0.42, 0]} castShadow>
            <boxGeometry args={[wallT + 0.07, 0.065, 0.92]} />
            <BuildingMaterial surface="timber" color={wallPalette.trim} roughness={0.82} />
          </mesh>
          <mesh position={[0, 0, -0.405]} castShadow>
            <boxGeometry args={[wallT + 0.035, 0.8, 0.065]} />
            <BuildingMaterial surface="timber" color={wallPalette.trim} roughness={0.82} />
          </mesh>
          <mesh position={[0, 0, 0.405]} castShadow>
            <boxGeometry args={[wallT + 0.035, 0.8, 0.065]} />
            <BuildingMaterial surface="timber" color={wallPalette.trim} roughness={0.82} />
          </mesh>
          <WindowSurround width={0.76} height={0.78} color={wallPalette.trim} axis="x" />
          <group ref={refObj} name={NO_STATIC_BATCH_NAME} position={[0.02, 0, -0.37]}>
            <StaticBatch batchKey={houseBatchKey} cacheId="house-5" position={[0, 0, 0.37]}>
              <CasementSash width={0.74} height={0.76} frameColor={wallPalette.trim} glassEmissive={lightPalette.emissive} axis="x" />
            </StaticBatch>
          </group>
          {[-1, 1].map((sd) => (
            <group key={`shutter-e-${sd}`} position={[0.045, 0, sd * 0.56]}>
              <ShutterPanel width={0.28} height={0.82} color={wallPalette.trim} axis="x" />
            </group>
          ))}
          {/* Leinen-Vorhänge innen (Flügel schwingt nach außen) */}
          {[-1, 1].map((sd) => (
            <group key={`curtain-e-${sd}`} position={[-0.16, 0.04, sd * 0.3]}>
              <CurtainPanel width={0.2} height={0.78} color="#e7dcc6" axis="x" />
            </group>
          ))}
          <mesh position={[-0.16, 0.47, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.012, 0.012, 0.98, 8]} />
            <BuildingMaterial surface="metal" color="#6e5a33" size={[0.0754, 0.98]} roughness={0.36} metalness={0.84} />
          </mesh>
          {[-1, 1].map((sd) => (
            <mesh
              key={`curtain-e-finial-${sd}`}
              position={[-0.16, 0.47, sd * 0.49]}
              rotation={[sd * Math.PI / 2, 0, 0]}
              geometry={botanicalDecorGeos.curtainFinial}
              castShadow
            >
              <BuildingMaterial surface="metal" color="#6e5a33" size={[0.056, 0.056]} roughness={0.34} metalness={0.86} />
            </mesh>
          ))}
        </group>
      ))}

      {/* West Bedroom Window (Open Frame + Interactive Casement) */}
      <group
        position={[-wallX, 1.56, -0.55]}
        onClick={handleWindowClick}
        {...pointerHandlers}
      >
        <mesh position={[0, 0.39, 0]} castShadow>
          <boxGeometry args={[wallT + 0.04, 0.065, 0.8]} />
          <BuildingMaterial surface="timber" color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <mesh position={[-0.01, -0.39, 0]} castShadow>
          <boxGeometry args={[wallT + 0.07, 0.065, 0.84]} />
          <BuildingMaterial surface="timber" color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <mesh position={[0, 0, -0.365]} castShadow>
          <boxGeometry args={[wallT + 0.035, 0.74, 0.065]} />
          <BuildingMaterial surface="timber" color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <mesh position={[0, 0, 0.365]} castShadow>
          <boxGeometry args={[wallT + 0.035, 0.74, 0.065]} />
          <BuildingMaterial surface="timber" color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <WindowSurround width={0.68} height={0.72} color={wallPalette.trim} axis="x" />
        <group ref={westWinRef} name={NO_STATIC_BATCH_NAME} position={[-0.02, 0, -0.33]}>
          <StaticBatch batchKey={houseBatchKey} cacheId="house-6" position={[0, 0, 0.33]}>
            <CasementSash width={0.66} height={0.7} frameColor={wallPalette.trim} glassEmissive={lightPalette.emissive} axis="x" />
          </StaticBatch>
        </group>
        {[-1, 1].map((sd) => (
          <group key={`shutter-w-${sd}`} position={[-0.045, 0, sd * 0.54]}>
            <ShutterPanel width={0.3} height={0.76} color={wallPalette.trim} axis="x" />
          </group>
        ))}
        {/* Leinen-Vorhänge innen (Flügel schwingt nach außen) */}
        {[-1, 1].map((sd) => (
          <group key={`curtain-w-${sd}`} position={[0.16, 0.04, sd * 0.28]}>
            <CurtainPanel width={0.2} height={0.74} color="#e7dcc6" axis="x" />
          </group>
        ))}
        <mesh position={[0.16, 0.45, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.012, 0.012, 0.92, 8]} />
          <BuildingMaterial surface="metal" color="#6e5a33" size={[0.0754, 0.92]} roughness={0.36} metalness={0.84} />
        </mesh>
        {[-1, 1].map((sd) => (
          <mesh
            key={`curtain-w-finial-${sd}`}
            position={[0.16, 0.45, sd * 0.46]}
            rotation={[sd * Math.PI / 2, 0, 0]}
            geometry={botanicalDecorGeos.curtainFinial}
            castShadow
          >
            <BuildingMaterial surface="metal" color="#6e5a33" size={[0.056, 0.056]} roughness={0.34} metalness={0.86} />
          </mesh>
        ))}
      </group>

      {/* Soft Warm Ground-Floor Indoor Lighting */}
      <pointLight
        ref={indoorLightRef}
        position={[0, 2.25, 0]}
        color={lightPalette.color}
        intensity={0.65}
        distance={8.5}
        decay={1.7}
      />

      {/* Atmospheric Attic Loft (stays solid when upstairs, lifts with roof when downstairs) */}
      <group ref={atticGroupRef} name={NO_STATIC_BATCH_NAME} position={[0, GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y, 0]}>
        <StaticBatch batchKey={houseBatchKey} cacheId="house-7">
        {/* Honey-pine attic floorboards with ladder hatch cut-out detail */}
        <mesh position={[0, -0.025, 0]} receiveShadow castShadow>
          <boxGeometry
            args={[
              GARDEN_HOUSE_HALF_W * 2 - wallT * 2 - 0.04,
              0.05,
              GARDEN_HOUSE_HALF_D * 2 - wallT * 2 - 0.04,
            ]}
          />
          <BuildingMaterial surface="floorboards" color="#7d593c" size={[4.8, 4.0]} roughness={0.72} />
        </mesh>
        {/* Attic Ladder Hatch Coaming & Return-to-Ground Hatch */}
        <group
          position={[0.36, 0.01, -1.38]}
          onClick={(e) => {
            if (e.delta > 6) return;
            e.stopPropagation();
            if (gardenHouseFloor === 'attic') {
              setGardenHouseFloor('ground');
            }
          }}
          {...pointerHandlers}
        >
          <mesh position={[0, 0.015, 0]} receiveShadow>
            <boxGeometry args={[0.72, 0.03, 0.62]} />
            <BuildingMaterial surface="timber" color="#4b3220" size={[0.72, 0.03]} roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.035, 0]}>
            <boxGeometry args={[0.58, 0.02, 0.48]} />
            <BuildingMaterial surface="timber" color="#271a12" size={[0.58, 0.02]} roughness={0.95} />
          </mesh>
        </group>

        {/* Cozy Woven Attic Runner Rug */}
        <mesh position={[-0.1, 0.008, 0.25]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[2.1, 2.45]} />
          <BuildingMaterial surface="rug-pattern" color={rugPalette.outer} repeat={[1, 1]} roughness={0.94} />
        </mesh>
        <mesh position={[-0.1, 0.012, 0.25]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[1.72, 2.08]} />
          <BuildingMaterial surface="carpet" color={rugPalette.inner} size={[1.72, 2.08]} roughness={0.94} />
        </mesh>

        {/* Sparren + Kehlbalken der Dachkonstruktion (instanziert) */}
        <InstancedBoxes items={atticRafters} surface="timber" repeat={[1, 0.25]} tint="#5f4129" roughness={0.84} />
        {/* Timber Attic Knee-Posts & Rafter Framing along West/East eaves */}
        {[-1.55, 0, 1.55].map((rz, idx) => (
          <group key={idx} position={[0, 0, rz]}>
            <mesh position={[-1.56, 0.45, 0]} castShadow>
              <boxGeometry args={[0.09, 0.9, 0.09]} />
              <BuildingMaterial surface="timber" color="#583b26" size={[0.09, 0.9]} roughness={0.82} />
            </mesh>
            <mesh position={[1.56, 0.45, 0]} castShadow>
              <boxGeometry args={[0.09, 0.9, 0.09]} />
              <BuildingMaterial surface="timber" color="#583b26" size={[0.09, 0.9]} roughness={0.82} />
            </mesh>
            <KneeBrace position={[-1.4, 0.82, 0]} rotationZ={0.72} length={0.46} color="#583b26" />
            <KneeBrace position={[1.4, 0.82, 0]} rotationZ={-0.72} length={0.46} color="#583b26" />
          </group>
        ))}

        {/* Attic Keepsake Trunk (opens Memories Vault) */}
        <group
          position={[-0.98, 0, -1.15]}
          rotation={[0, 0.12, 0]}
          onClick={(e) => {
            if (e.delta > 6) return;
            e.stopPropagation();
            openJournal('memories', 'vault');
          }}
          {...pointerHandlers}
        >
          <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.68, 0.44, 0.46]} />
            <BuildingMaterial surface="timber" color="#67462d" size={[0.68, 0.44]} roughness={0.78} />
          </mesh>
          <mesh position={[0, 0.46, 0]} castShadow>
            <boxGeometry args={[0.72, 0.07, 0.49]} />
            <BuildingMaterial surface="timber" color="#7a5438" size={[0.72, 0.07]} roughness={0.74} />
          </mesh>
          <mesh position={[0, 0.42, 0.24]} castShadow>
            <boxGeometry args={[0.09, 0.08, 0.025]} />
            <BuildingMaterial surface="metal" color="#d2a556" size={[0.09, 0.08]} roughness={0.28} metalness={0.82} />
          </mesh>
          {/* Eisenbänder + seitliche Tragegriffe der Truhe */}
          {[-0.22, 0.22].map((bx, i) => (
            <mesh key={`trunk-strap-${i}`} position={[bx, 0.25, 0]} castShadow>
              <boxGeometry args={[0.055, 0.52, 0.485]} />
              <BuildingMaterial surface="metal" color="#3a3d40" size={[0.055, 0.52]} roughness={0.44} metalness={0.8} />
            </mesh>
          ))}
          {[-1, 1].map((sd) => (
            <group key={`trunk-handle-${sd}`} position={[sd * 0.36, 0.3, 0]} rotation={[0, sd * Math.PI / 2, 0]}>
              <RingHandle position={[0, 0, 0]} radius={0.045} />
            </group>
          ))}
        </group>

        {/* Attic Reading Cushion Nest & Starry Throw Blanket */}
        <group
          position={[-0.85, 0, 1.05]}
          rotation={[0, 0.2, 0]}
          onClick={(e) => {
            if (e.delta > 6) return;
            e.stopPropagation();
            if (useGameStore.getState().gardenHouseFloor !== 'attic') return;
            const atticFloorY = groundY + GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y;
            sitOnTarget({
              label: 'das Dachboden-Kissennest',
              seatX: GARDEN_HOUSE_CENTER.x - 0.85,
              seatY: atticFloorY + getSitRootYForSurface(ATTIC_NEST_SEAT_SURFACE_Y),
              seatZ: GARDEN_HOUSE_CENTER.z + 1.05,
              seatYaw: 0.48,
              returnX: GARDEN_HOUSE_CENTER.x - 0.25,
              returnZ: GARDEN_HOUSE_CENTER.z + 0.82,
            });
          }}
          {...pointerHandlers}
        >
          <mesh position={[0, 0.07, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.42, 0.45, 0.14, 16]} />
            <BuildingMaterial surface="boucle" color="#e7dcc9" size={[2.64, 0.14]} roughness={0.95} />
          </mesh>
          {ATTIC_CUSHIONS.map((cushion, i) => (
            <Cushion
              key={`attic-cushion-${i}`}
              size={cushion.size}
              color={cushion.color}
              position={cushion.position}
              rotation={cushion.rotation}
            />
          ))}
        </group>

        {/* Brass Sky Telescope by the South Gable Window */}
        <group
          position={[0.75, 0, 1.18]}
          rotation={[0, -0.45, 0]}
          onClick={(e) => {
            if (e.delta > 6) return;
            e.stopPropagation();
            if (useGameStore.getState().gardenHouseFloor !== 'attic') return;
            setActionFeedback(
              'Durch das Dachboden-Teleskop siehst du weit über den ganzen Garten.',
            );
          }}
          {...pointerHandlers}
        >
          {/* Hochwertiges Teleskop-Modell (Paket C); rotationY PI
              erhaelt die bisherige Blickrichtung des Altmodells. */}
          <TelescopeProp variant="attic" rotationY={Math.PI} />
        </group>

        {/* Old Gramophone / Music Crate on East Side */}
        <group
          position={[1.02, 0, -0.82]}
          rotation={[0, -0.2, 0]}
          onClick={(e) => {
            if (e.delta > 6) return;
            e.stopPropagation();
            if (useGameStore.getState().gardenHouseFloor !== 'attic') return;
            playGentleSurpriseSound('harp-warm');
            setActionFeedback('Die alte Musikschatulle auf dem Dachboden spielt eine zarte Melodie.');
          }}
          {...pointerHandlers}
        >
          <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.42, 0.36, 0.42]} />
            <BuildingMaterial surface="timber" color="#6a4931" size={[0.42, 0.36]} roughness={0.82} />
          </mesh>
          <mesh position={[0, 0.41, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.14, 0.03, 14]} />
            <BuildingMaterial surface="leather" color="#2c2522" size={[0.88, 0.03]} roughness={0.42} />
          </mesh>
          <mesh position={[0.04, 0.56, -0.05]} rotation={[0.45, 0, -0.25]} castShadow>
            <coneGeometry args={[0.14, 0.24, 14, 1, true]} />
            <BuildingMaterial surface="metal" color="#d4aa5a" size={[0.88, 0.24]} roughness={0.28} metalness={0.82} side={THREE.DoubleSide} />
          </mesh>
          {/* Tragarm des Trichters + Aufziehkurbel */}
          <mesh position={[0.1, 0.48, -0.12]} rotation={[0.3, 0, -0.35]} castShadow>
            <cylinderGeometry args={[0.012, 0.012, 0.3, 8]} />
            <BuildingMaterial surface="metal" color="#3a3d40" size={[0.0754, 0.3]} roughness={0.42} metalness={0.8} />
          </mesh>
          <group position={[0.23, 0.2, 0.08]} rotation={[0, 0, 0.6]}>
            <mesh rotation={[0, 0, Math.PI / 2]}>
              <cylinderGeometry args={[0.011, 0.011, 0.12, 8]} />
              <BuildingMaterial surface="metal" color="#3a3d40" size={[0.0691, 0.12]} roughness={0.42} metalness={0.8} />
            </mesh>
            <mesh position={[0.06, -0.05, 0]}>
              <cylinderGeometry args={[0.016, 0.016, 0.09, 8]} />
              <BuildingMaterial surface="timber" color="#67462d" size={[0.101, 0.09]} roughness={0.8} />
            </mesh>
          </group>
        </group>

        {/* Attic Candle Lantern & Cozy Book Stack */}
        <group position={[-0.22, 0, 1.32]}>
          <mesh position={[0, 0.06, 0]} castShadow>
            <boxGeometry args={[0.26, 0.05, 0.2]} />
            <BuildingMaterial surface="book-cloth" color="#875f50" size={[0.26, 0.2]} roughness={0.8} />
          </mesh>
          <mesh position={[0.01, 0.11, -0.01]} rotation={[0, 0.25, 0]} castShadow>
            <boxGeometry args={[0.22, 0.045, 0.17]} />
            <BuildingMaterial surface="book-cloth" color="#5c7a62" size={[0.22, 0.17]} roughness={0.88} />
          </mesh>
          <group position={[0.32, 0.01, -0.08]}>
            <mesh position={[0, 0.016, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.082, 0.092, 0.032, 12]} />
              <BuildingMaterial surface="metal" color="#35373b" size={[0.25, 0.032]} roughness={0.46} metalness={0.78} />
            </mesh>
            {[0, 1, 2, 3].map((ci) => {
              const ca = (ci / 4) * Math.PI * 2 + Math.PI / 4;
              return (
                <mesh
                  key={`attic-lantern-bar-${ci}`}
                  position={[Math.cos(ca) * 0.07, 0.125, Math.sin(ca) * 0.07]}
                  castShadow
                >
                  <boxGeometry args={[0.012, 0.19, 0.012]} />
                  <BuildingMaterial surface="metal" color="#35373b" size={[0.02, 0.19]} roughness={0.46} metalness={0.78} />
                </mesh>
              );
            })}
            <mesh position={[0, 0.125, 0]}>
              <cylinderGeometry args={[0.058, 0.062, 0.165, 10]} />
              <meshStandardMaterial
                color="#ffdf9a"
                emissive={lightPalette.emissive}
                emissiveIntensity={0.85}
                transparent
                opacity={0.78}
                roughness={0.25}
              />
            </mesh>
            <mesh position={[0, 0.12, 0]} geometry={botanicalDecorGeos.atticFlame}>
              <meshBasicMaterial color="#fff3cf" />
            </mesh>
            <mesh position={[0, 0.23, 0]} castShadow>
              <coneGeometry args={[0.092, 0.058, 8]} />
              <BuildingMaterial surface="metal" color="#35373b" size={[0.25, 0.06]} roughness={0.44} metalness={0.78} />
            </mesh>
            <mesh position={[0, 0.275, 0]}>
              <torusGeometry args={[0.024, 0.0055, 6, 14]} />
              <BuildingMaterial surface="metal" color="#8c6e3b" size={[0.1, 0.02]} roughness={0.35} metalness={0.82} />
            </mesh>
          </group>
        </group>

        {/* Warm Attic Fairy-Light Garland pinned cleanly to South Gable Wall Pegs */}
        {houseInterior.extraFairyLights && (
          <group position={[0, 0, 1.98]}>
            {[-1.25, 1.25].map((px, idx) => (
              <mesh key={`peg-${idx}`} position={[px, 0.92, -0.02]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[0.016, 0.018, 0.06, 6]} />
                <BuildingMaterial surface="timber" color="#4b3222" size={[0.101, 0.06]} roughness={0.8} />
              </mesh>
            ))}
            {[-1.25, -0.75, -0.25, 0.25, 0.75, 1.25].map((lx, idx) => {
              const sag = 0.18 * (1 - (lx / 1.25) * (lx / 1.25));
              return (
                <mesh
                  key={idx}
                  position={[lx, 0.92 - sag, -0.04]}
                >
                  <sphereGeometry args={[0.032, 8, 6]} />
                  <meshStandardMaterial
                    color="#fff3d1"
                    emissive={lightPalette.emissive}
                    emissiveIntensity={1.2}
                  />
                </mesh>
              );
            })}
          </group>
        )}

        {/* Hanging Dried Herb & Flower Bundles mounted on West Rafter Peg Rail */}
        <mesh position={[-1.42, 1.0, 0.14]} castShadow>
          <boxGeometry args={[0.055, 0.055, 1.48]} />
          <BuildingMaterial surface="timber" color="#583c26" size={[1.48, 0.055]} roughness={0.82} />
        </mesh>
        {[-0.45, 0.15, 0.72].map((hx, idx) => (
          <group key={idx} position={[-1.42, 0.88, hx]}>
            <mesh position={[0, 0.11, 0]}>
              <cylinderGeometry args={[0.008, 0.008, 0.08, 6]} />
              <BuildingMaterial surface="rope" color="#8d7252" size={[0.05, 0.08]} roughness={0.92} />
            </mesh>
            <mesh rotation={[0, idx * 0.85, 0.08]} geometry={botanicalDecorGeos.herbBundle} castShadow>
              <meshStandardMaterial
                color={idx === 1 ? '#c79ec8' : '#789660'}
                vertexColors
                roughness={0.86}
              />
            </mesh>
          </group>
        ))}

        {/* Floating Soft Dust-Motes in Attic Light */}
        <group ref={motesGroupRef} name={NO_STATIC_BATCH_NAME}>
          {ATTIC_MOTE_OFFSETS.map(([mx, my, mz], idx) => (
            <mesh key={idx} position={[mx, my, mz]}>
              <sphereGeometry args={[0.022, 6, 5]} />
              <meshStandardMaterial
                color="#fff5d4"
                emissive={lightPalette.emissive}
                emissiveIntensity={0.95}
                transparent
                opacity={0.72}
              />
            </mesh>
          ))}
        </group>

        {/* Punkt 11: Detail-Lage (instanziert je Material) */}
        <InstancedBoxes items={atticDetailLayout.timber} surface="timber" repeat={[0.5, 0.5]} tint="#e9e2d4" roughness={0.84} />
        <InstancedBoxes items={atticDetailLayout.textile} surface="twill" repeat={[1, 1]} tint="#e9e2d4" roughness={0.94} castShadow={false} />
        <InstancedBoxes items={atticDetailLayout.ceramic} surface="ceramic" repeat={[0.5, 0.5]} tint="#e9e2d4" roughness={0.32} />
        <InstancedBoxes items={atticDetailLayout.metal} surface="metal" repeat={[0.5, 0.5]} tint="#c9c2b2" roughness={0.45} metalness={0.7} />
        <InstancedBoxes items={atticDetailLayout.paper} surface="paper" repeat={[0.5, 0.5]} tint="#e9e2d4" roughness={0.9} castShadow={false} />
        <InstancedBoxes items={atticDetailLayout.stone} surface="stone" repeat={[0.5, 0.5]} tint="#e9e2d4" roughness={0.92} />

        {/* Gerollte Teppiche unter der Ost-Traufe (auf dem Boden) */}
        {[
          [1.88, 0.13, -0.92, '#b67878'],
          [1.9, 0.11, -1.18, '#6a7c96'],
        ].map(([rx, ry, rz, col], i) => (
          <group key={i} position={[rx as number, ry as number, rz as number]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[ry as number, ry as number, 0.85, 12]} />
              <BuildingMaterial surface="carpet" color={col as string} size={[0.8, 0.85]} roughness={0.95} />
            </mesh>
            {[-0.25, 0.25].map((dz, j) => (
              <mesh key={j} position={[0, 0, dz]} rotation={[0, 0, 0]}>
                <torusGeometry args={[(ry as number) + 0.004, 0.012, 6, 16]} />
                <BuildingMaterial surface="timber" color="#6e4f33" roughness={0.85} />
              </mesh>
            ))}
          </group>
        ))}

        {/* Warmes Fensterlicht vom Südgiebel + Laternenlicht */}
        <primitive object={atticSpotTarget} position={[-0.15, 0, 0.1]} />
        <spotLight
          ref={atticWindowSpotRef}
          position={[0, 1.05, 1.92]}
          target={atticSpotTarget}
          color="#ffe0ae"
          intensity={0}
          distance={6.5}
          angle={0.72}
          penumbra={0.85}
          decay={1.6}
        />
        <pointLight position={[0.1, 0.42, 1.24]} color={lightPalette.color} intensity={0.3} distance={2.4} decay={1.9} />

        <pointLight
          ref={atticLightRef}
          position={[0, 1.15, 0.2]}
          color={lightPalette.color}
          intensity={0.35}
          distance={6.0}
          decay={1.8}
        />
        </StaticBatch>
      </group>

      {/* Watertight Pitched Cottage Roof & Sealed North/South Gable Walls */}
      <group ref={roofGroupRef} name={NO_STATIC_BATCH_NAME} position={[0, wallTopY, 0]}>
        <StaticBatch batchKey={houseBatchKey} cacheId="house-8">
        {/* Main Extruded Roof Shell */}
        <mesh geometry={roofSpecs.roofGeometry} castShadow receiveShadow>
          <BuildingMaterial surface="roof-tile" color="#8a5f47" worldUv roughness={0.86} />
        </mesh>

        {/* Ziegelreihen + Firstziegel (instanziert) über der Dachschale */}
        <InstancedBoxes items={roofTiles.tiles} surface="terracotta" repeat={[0.5, 0.5]} tint="#e9e2d4" roughness={0.86} useMap={false} />
        <InstancedRidgeTiles items={roofTiles.ridge} />
        {/* Sparrenköpfe an der Traufe */}
        <InstancedBoxes items={rafterTails} surface="timber" repeat={[0.5, 0.25]} tint="#4f3624" roughness={0.84} />
        {/* Regenrinnen beidseitig mit Rinnenhaltern */}
        {[-1, 1].map((sd) => (
          <group key={`gutter-${sd}`}>
            <mesh
              position={[sd * (roofSpecs.eaveX + 0.06), roofSpecs.eaveUnderY - 0.045, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              castShadow
            >
              <cylinderGeometry args={[0.055, 0.055, roofSpecs.roofLengthZ - 0.06, 12, 1, true]} />
              <BuildingMaterial surface="metal" color="#4a4d4a" size={[4.8, 0.35]} roughness={0.46} metalness={0.72} side={THREE.DoubleSide} />
            </mesh>
            {[-1.9, -0.95, 0, 0.95, 1.9].map((gz, i) => (
              <mesh key={i} position={[sd * (roofSpecs.eaveX + 0.02), roofSpecs.eaveUnderY + 0.01, gz]} rotation={[0, 0, sd * 0.5]}>
                <boxGeometry args={[0.16, 0.02, 0.03]} />
                <BuildingMaterial surface="metal" color="#3a3d40" size={[0.16, 0.02]} roughness={0.45} metalness={0.78} />
              </mesh>
            ))}
          </group>
        ))}

        {/* Warm Timber Interior Roof Ceiling Lining */}
        <mesh geometry={roofSpecs.innerCeilingGeometry} receiveShadow>
          <BuildingMaterial surface="floorboards" color="#7d593e" worldUv roughness={0.8} />
        </mesh>

        {/* West & East Eave Fascia Trim closing the overhanging roof edge cleanly */}
        <mesh
          position={[-roofSpecs.eaveX + 0.02, (roofSpecs.eaveUnderY + roofSpecs.eaveTopY) / 2, 0]}
          castShadow
        >
          <boxGeometry args={[0.055, 0.14, roofSpecs.roofLengthZ + 0.02]} />
          <BuildingMaterial surface="timber" color="#4a3121" size={[4.8, 0.14]} roughness={0.78} />
        </mesh>
        <mesh
          position={[roofSpecs.eaveX - 0.02, (roofSpecs.eaveUnderY + roofSpecs.eaveTopY) / 2, 0]}
          castShadow
        >
          <boxGeometry args={[0.055, 0.14, roofSpecs.roofLengthZ + 0.02]} />
          <BuildingMaterial surface="timber" color="#4a3121" size={[4.8, 0.14]} roughness={0.78} />
        </mesh>

        {/* North & South Solid Gable Walls (flush with perimeter walls, sealed to roof) */}
        <mesh
          geometry={roofSpecs.gableGeometry}
          position={[0, 0, -wallZ]}
          castShadow
          receiveShadow
        >
          <BuildingMaterial surface="siding" color={wallPalette.exterior} worldUv roughness={0.82} />
        </mesh>
        <mesh
          geometry={roofSpecs.interiorGableGeometry}
          position={[0, 0, -wallZ + wallT / 2 + 0.008]}
          receiveShadow
        >
          <BuildingMaterial surface="wallpaper" color={wallPalette.interiorPanel} worldUv roughness={0.9} />
        </mesh>
        <mesh
          geometry={roofSpecs.gableGeometry}
          position={[0, 0, wallZ]}
          castShadow
          receiveShadow
        >
          <BuildingMaterial surface="siding" color={wallPalette.exterior} worldUv roughness={0.82} />
        </mesh>
        <mesh
          geometry={roofSpecs.interiorGableGeometry}
          position={[0, 0, wallZ - wallT / 2 - 0.008]}
          receiveShadow
        >
          <BuildingMaterial surface="wallpaper" color={wallPalette.interiorPanel} worldUv roughness={0.9} />
        </mesh>

        {/* Horizontal Timber Tie-Beam Trim along North & South Gable Base */}
        <mesh position={[0, 0, -wallZ]} castShadow receiveShadow>
          <boxGeometry args={[GARDEN_HOUSE_HALF_W * 2 + 0.04, 0.08, wallT + 0.035]} />
          <BuildingMaterial surface="timber" color="#5b3e28" size={[5.14, 0.08]} roughness={0.8} />
        </mesh>
        <mesh position={[0, 0, wallZ]} castShadow receiveShadow>
          <boxGeometry args={[GARDEN_HOUSE_HALF_W * 2 + 0.04, 0.08, wallT + 0.035]} />
          <BuildingMaterial surface="timber" color="#5b3e28" size={[5.14, 0.08]} roughness={0.8} />
        </mesh>

        {/* Round Cozy Attic Gable Windows recessed cleanly inside the Gable Cutout */}
        {[-wallZ, wallZ].map((gz, idx) => (
          <group key={idx} position={[0, 0.82, gz]}>
            <mesh position={[0, 0, wallT / 2 + 0.005]}>
              <torusGeometry args={[0.245, 0.034, 10, 24]} />
              <BuildingMaterial surface="timber" color={wallPalette.trim} size={[1.54, 0.068]} roughness={0.82} />
            </mesh>
            <mesh position={[0, 0, -wallT / 2 - 0.005]}>
              <torusGeometry args={[0.245, 0.034, 10, 24]} />
              <BuildingMaterial surface="timber" color={wallPalette.trim} size={[1.54, 0.068]} roughness={0.82} />
            </mesh>
            {/* Crossed wooden window mullions */}
            <mesh>
              <boxGeometry args={[0.45, 0.025, 0.035]} />
              <BuildingMaterial surface="timber" color={wallPalette.trim} size={[0.45, 0.025]} roughness={0.82} />
            </mesh>
            <mesh>
              <boxGeometry args={[0.025, 0.45, 0.035]} />
              <BuildingMaterial surface="timber" color={wallPalette.trim} size={[0.025, 0.45]} roughness={0.82} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.228, 0.228, 0.022, 18]} />
              <GlassMaterial variant="gableWarm" emissive={lightPalette.emissive} emissiveIntensity={0.55} />
            </mesh>
          </group>
        ))}

        {/* Front & Back Gable Bargeboard Trim */}
        {[-roofSpecs.roofLengthZ / 2 + 0.02, roofSpecs.roofLengthZ / 2 - 0.02].map(
          (fz, idx) => (
            <mesh
              key={idx}
              geometry={roofSpecs.bargeboardGeometry}
              position={[0, 0, fz]}
              castShadow
              receiveShadow
            >
              <BuildingMaterial surface="timber" color="#4a3121" worldUv roughness={0.78} />
            </mesh>
          ),
        )}

        {/* Giebelbinder: Queen-Posts + Kehlbalken (Fenster bleibt frei) */}
        {[-1, 1].map((sz) => (
          <group key={`gable-truss-${sz}`} position={[0, 0, sz * (wallZ + 0.085)]}>
            {[-0.58, 0.58].map((px, i) => (
              <mesh key={i} position={[px, 0.72, 0]} castShadow>
                <boxGeometry args={[0.09, 1.44, 0.06]} />
                <BuildingMaterial surface="timber" color={wallPalette.trim} size={[0.09, 1.44]} roughness={0.82} />
              </mesh>
            ))}
            <mesh position={[0, 1.32, 0]} castShadow>
              <boxGeometry args={[1.3, 0.09, 0.06]} />
              <BuildingMaterial surface="timber" color={wallPalette.trim} size={[1.3, 0.09]} roughness={0.82} />
            </mesh>
            {[-1, 1].map((sd) => (
              <KneeBrace key={sd} position={[sd * 0.34, 1.12, 0]} rotationZ={sd * 0.72} length={0.52} color={wallPalette.trim} />
            ))}
          </group>
        ))}
        {/* First-Endstücke (gedrechselte Spitzen an beiden Giebeln) */}
        {[-1, 1].map((sz) => (
          <mesh
            key={`finial-${sz}`}
            position={[0, roofSpecs.peakTopY + 0.02, sz * (roofSpecs.roofLengthZ / 2 - 0.02)]}
            geometry={botanicalDecorGeos.gableFinial}
            castShadow
          >
            <BuildingMaterial surface="timber" color="#4a3121" size={[0.14, 0.26]} roughness={0.78} />
          </mesh>
        ))}

        {/* Ridge Beam */}
        <mesh position={[0, roofSpecs.peakTopY + 0.015, 0]} castShadow>
          <boxGeometry args={[0.16, 0.12, roofSpecs.roofLengthZ + 0.05]} />
          <BuildingMaterial surface="timber" color="#472f20" size={[4.87, 0.12]} roughness={0.76} />
        </mesh>

        {/* Grounded Stone Chimney with Roof Flashing Collar & Flue Cap */}
        <group position={[-0.44, 0, -1.76]}>
          {/* Continuous chimney shaft seated cleanly onto attic floor */}
          <mesh position={[0, 1.15, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.46, 2.74, 0.46]} />
            <BuildingMaterial surface="brick" color="#9a6a58" size={[0.46, 2.74]} roughness={0.92} />
          </mesh>
          {/* Sloped slate roof flashing collar sealing roof-to-chimney junction */}
          <mesh position={[0, 1.72, 0]} rotation={[0, 0, 0.66]} castShadow>
            <boxGeometry args={[0.68, 0.1, 0.56]} />
            <BuildingMaterial surface="slate" color="#585550" size={[0.68, 0.1]} roughness={0.82} />
          </mesh>
          {/* Stone chimney crown */}
          <mesh position={[0, 2.54, 0]} castShadow>
            <boxGeometry args={[0.56, 0.09, 0.56]} />
            <BuildingMaterial surface="limestone" color="#6b675f" size={[0.56, 0.09]} roughness={0.88} />
          </mesh>
          {/* Terracotta chimney pot */}
          <mesh position={[0, 2.66, 0]} castShadow>
            <cylinderGeometry args={[0.11, 0.13, 0.18, 12]} />
            <BuildingMaterial surface="terracotta" color="#a66246" size={[0.691, 0.18]} roughness={0.84} />
          </mesh>
          {/* Topfrand, Rußband, Steinlagen-Gesimse und Moos an der Nordseite */}
          <mesh position={[0, 2.755, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <torusGeometry args={[0.115, 0.022, 8, 18]} />
            <BuildingMaterial surface="terracotta" color="#96573d" size={[0.723, 0.044]} roughness={0.84} />
          </mesh>
          <mesh position={[0, 2.44, 0]}>
            <boxGeometry args={[0.475, 0.1, 0.475]} />
            <BuildingMaterial surface="brick" color="#4c463f" size={[0.475, 0.1]} roughness={0.96} />
          </mesh>
          {[1.95, 2.2].map((cy, i) => (
            <mesh key={`chimney-course-${i}`} position={[0, cy, 0]} castShadow>
              <boxGeometry args={[0.5, 0.045, 0.5]} />
              <BuildingMaterial surface="limestone" color="#6b675f" size={[0.5, 0.045]} roughness={0.88} />
            </mesh>
          ))}
          <mesh
            position={[0.08, 2.05, -0.242]}
            rotation={[-Math.PI / 2, 0.2, 0]}
            scale={[0.92, 0.85, 1.45]}
            geometry={botanicalDecorGeos.chimneyMoss}
          >
            <meshStandardMaterial color="#678c52" roughness={0.95} />
          </mesh>
        </group>
        </StaticBatch>
      </group>

      {/* Fallrohre an den Süd-Ecken mit Schellen und Spritzstein */}
      {[-1, 1].map((sd) => (
        <group key={`downspout-${sd}`} position={[sd * (GARDEN_HOUSE_HALF_W + 0.34), 0, GARDEN_HOUSE_HALF_D - 0.28]}>
          <mesh position={[0, 1.28, 0]} castShadow>
            <cylinderGeometry args={[0.04, 0.04, 2.62, 10]} />
            <BuildingMaterial surface="metal" color="#4a4d4a" size={[0.251, 2.62]} roughness={0.42} metalness={0.72} />
          </mesh>
          <mesh position={[-sd * 0.05, 2.62, 0]} rotation={[0, 0, sd * 0.7]} castShadow>
            <cylinderGeometry args={[0.04, 0.04, 0.22, 10]} />
            <BuildingMaterial surface="metal" color="#4a4d4a" size={[0.251, 0.22]} roughness={0.42} metalness={0.72} />
          </mesh>
          {[0.55, 1.45, 2.3].map((cy, i) => (
            <mesh key={i} position={[0, cy, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[0.046, 0.01, 6, 14]} />
              <BuildingMaterial surface="metal" color="#33363a" size={[0.289, 0.02]} roughness={0.45} metalness={0.78} />
            </mesh>
          ))}
          <mesh position={[0, 0.02, 0.08]} rotation={[0.5, 0, 0]} castShadow>
            <cylinderGeometry args={[0.04, 0.045, 0.22, 10]} />
            <BuildingMaterial surface="metal" color="#4a4d4a" size={[0.251, 0.22]} roughness={0.42} metalness={0.72} />
          </mesh>
          <mesh position={[0, -0.08, 0.22]} receiveShadow castShadow>
            <cylinderGeometry args={[0.24, 0.3, 0.12, 12]} />
            <BuildingMaterial surface="stone-flags" color="#8f8b81" size={[1.51, 0.12]} roughness={0.9} />
          </mesh>
        </group>
      ))}

      {/* Interior eigener Batch: Das Low-Interior-Gate schaltet die
          Gruppe sichtbar/unsichtbar, gemergte Meshes erben das. */}
      <group ref={interiorGroupRef} name={NO_STATIC_BATCH_NAME}>
        <GardenHouseInterior />
      </group>
      </StaticBatch>
    </group>
  );
}
