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
  GARDEN_HOUSE_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_HALF_D,
  GARDEN_HOUSE_HALF_W,
  GARDEN_HOUSE_WALL_HEIGHT,
  GARDEN_HOUSE_WALL_THICKNESS,
  isInsideGardenHouse,
} from './gardenHouseLayout';
import { GardenHouseInterior } from './GardenHouseInterior';
import { getProceduralTextureSet } from './proceduralTextures';
import { getFirstMeadowHeight } from './terrainMath';
import { playGentleSurpriseSound } from '../audio/gentleSounds';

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

export function GardenHouseScene() {
  const doorPivotRef = useRef<THREE.Group>(null);
  const roofGroupRef = useRef<THREE.Group>(null);
  const atticGroupRef = useRef<THREE.Group>(null);
  const indoorLightRef = useRef<THREE.PointLight>(null);
  const atticLightRef = useRef<THREE.PointLight>(null);
  const motesGroupRef = useRef<THREE.Group>(null);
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
  const gardenHouseDoorOpen = useGameStore((state) => state.gardenHouseDoorOpen);
  const gardenHouseFloor = useGameStore((state) => state.gardenHouseFloor);
  const houseInterior = useGameStore((state) => state.houseInterior);
  const setGardenHouseFloor = useGameStore((state) => state.setGardenHouseFloor);
  const sitOnTarget = useGameStore((state) => state.sitOnTarget);
  const openJournal = useGameStore((state) => state.openJournal);
  const setActionFeedback = useGameStore((state) => state.setActionFeedback);

  const wallPalette = WALL_THEME_COLORS[houseInterior.wallTheme];
  const rugPalette = RUG_COLORS[houseInterior.rugStyle];
  const lightPalette = LIGHT_WARMTH_PALETTE[houseInterior.lightingWarmth];

  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 2, 1), []);
  const shingleTex = useMemo(() => getProceduralTextureSet('shingle', 1, 1), []);
  const plasterTex = useMemo(() => getProceduralTextureSet('plaster', 1, 1), []);
  const woodNormalScale = useMemo(() => new THREE.Vector2(0.45, 0.45), []);
  const stoneNormalScale = useMemo(() => new THREE.Vector2(0.65, 0.65), []);
  const shingleNormalScale = useMemo(() => new THREE.Vector2(0.7, 0.7), []);
  const plasterNormalScale = useMemo(() => new THREE.Vector2(0.3, 0.3), []);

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

    // Smoothly swing hinged front door inward along west interior wall
    if (doorPivotRef.current) {
      const targetRot = state.gardenHouseDoorOpen ? Math.PI * 0.54 : 0;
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
        -winTarget,
        8.5,
        delta,
      );
    }
    if (southWinRightRef.current) {
      southWinRightRef.current.rotation.y = THREE.MathUtils.damp(
        southWinRightRef.current.rotation.y,
        winTarget,
        8.5,
        delta,
      );
    }
    if (eastWinNorthRef.current) {
      eastWinNorthRef.current.rotation.y = THREE.MathUtils.damp(
        eastWinNorthRef.current.rotation.y,
        -winTarget,
        8.5,
        delta,
      );
    }
    if (eastWinSouthRef.current) {
      eastWinSouthRef.current.rotation.y = THREE.MathUtils.damp(
        eastWinSouthRef.current.rotation.y,
        -winTarget,
        8.5,
        delta,
      );
    }
    if (westWinRef.current) {
      westWinRef.current.rotation.y = THREE.MathUtils.damp(
        westWinRef.current.rotation.y,
        winTarget,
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
      const targetIntensity = inside ? lightPalette.baseIntensity : 0.65;
      indoorLightRef.current.intensity = THREE.MathUtils.damp(
        indoorLightRef.current.intensity,
        targetIntensity,
        6,
        delta,
      );
    }

    if (atticLightRef.current) {
      const targetAtticIntensity =
        inside && state.gardenHouseFloor === 'attic'
          ? lightPalette.baseIntensity * 0.95
          : 0.35;
      atticLightRef.current.intensity = THREE.MathUtils.damp(
        atticLightRef.current.intensity,
        targetAtticIntensity,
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
    const westWallInt = createWallWithHoles(sideLen - 0.04, wallHeight - 0.16, 0.015, [
      { cx: 0.55, cy: windowLocalY + 0.05, w: 0.68, h: 0.72 },
    ]);
    westWallInt.rotateY(Math.PI / 2);

    const eastWallExt = createWallWithHoles(sideLen, wallHeight, wallT, [
      { cx: 0.52, cy: windowLocalY, w: 0.76, h: 0.78 }, // z = -0.52
      { cx: -0.92, cy: windowLocalY, w: 0.76, h: 0.78 }, // z = +0.92
    ]);
    eastWallExt.rotateY(Math.PI / 2);
    const eastWallInt = createWallWithHoles(sideLen - 0.04, wallHeight - 0.16, 0.015, [
      { cx: 0.52, cy: windowLocalY + 0.05, w: 0.76, h: 0.78 },
      { cx: -0.92, cy: windowLocalY + 0.05, w: 0.76, h: 0.78 },
    ]);
    eastWallInt.rotateY(Math.PI / 2);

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

  const roofSpecs = useMemo(() => {
    const halfW = GARDEN_HOUSE_HALF_W;
    const halfD = GARDEN_HOUSE_HALF_D;
    const pitch = Math.PI / 4.75; // ~37.9° generous cottage gable pitch for cozy attic
    const cosA = Math.cos(pitch);
    const sinA = Math.sin(pitch);
    const tanA = Math.tan(pitch);
    const roofThick = 0.14;
    const eaveOverhangX = 0.3;
    const gableOverhangZ = 0.26;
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

    return {
      roofLengthZ,
      peakTopY,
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

  const doorLeftEdge = GARDEN_HOUSE_DOOR_LOCAL_X - 0.49; // -1.79
  const doorRightEdge = GARDEN_HOUSE_DOOR_LOCAL_X + 0.49; // -0.81
  const southLeftLen = doorLeftEdge - -GARDEN_HOUSE_HALF_W; // 0.76
  const southRightLen = GARDEN_HOUSE_HALF_W - doorRightEdge; // 3.36

  return (
    <group position={[GARDEN_HOUSE_CENTER.x, groundY, GARDEN_HOUSE_CENTER.z]}>
      {/* Stone Cottage Foundation with deep terrain skirt (top at local y = 0.36) */}
      <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
        <boxGeometry
          args={[GARDEN_HOUSE_HALF_W * 2 + 0.1, 0.56, GARDEN_HOUSE_HALF_D * 2 + 0.1]}
        />
        <meshStandardMaterial
          color="#8d897f"
          map={stoneTex.map}
          normalMap={stoneTex.normalMap}
          normalScale={stoneNormalScale}
          roughnessMap={stoneTex.roughnessMap}
          roughness={0.92}
        />
      </mesh>

      {/* Expanded Cozy South Wooden Porch Deck, Cheek Stringers, & Uniform Grounded Steps */}
      <mesh
        position={[GARDEN_HOUSE_DOOR_LOCAL_X, 0.1, GARDEN_HOUSE_HALF_D + 0.3]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[1.86, 0.52, 0.62]} />
        <meshStandardMaterial
          color="#7b583d"
          map={woodTex.map}
          normalMap={woodTex.normalMap}
          normalScale={woodNormalScale}
          roughnessMap={woodTex.roughnessMap}
          roughness={0.84}
        />
      </mesh>
      {[
        { z: GARDEN_HOUSE_HALF_D + 0.73, topY: 0.25, color: '#745339' },
        { z: GARDEN_HOUSE_HALF_D + 0.99, topY: 0.14, color: '#6b4b33' },
        { z: GARDEN_HOUSE_HALF_D + 1.25, topY: 0.03, color: '#62442e' },
      ].map((step, sIdx) => {
        const baseBottom = -0.22;
        const stepH = step.topY - baseBottom;
        return (
          <mesh
            key={`porch-step-${sIdx}`}
            position={[GARDEN_HOUSE_DOOR_LOCAL_X, baseBottom + stepH * 0.5, step.z]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[1.54, stepH, 0.27]} />
            <meshStandardMaterial
              color={step.color}
              map={woodTex.map}
              normalMap={woodTex.normalMap}
              normalScale={woodNormalScale}
              roughnessMap={woodTex.roughnessMap}
              roughness={0.86}
            />
          </mesh>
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
          <meshStandardMaterial
            color="#5c402b"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.88}
          />
        </mesh>
      ))}
      {/* Grounded Stone Landing Slab at Foot of Steps */}
      <mesh
        position={[GARDEN_HOUSE_DOOR_LOCAL_X, -0.09, GARDEN_HOUSE_HALF_D + 1.38]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[1.76, 0.18, 0.42]} />
        <meshStandardMaterial
          color="#8f8b81"
          map={stoneTex.map}
          normalMap={stoneTex.normalMap}
          normalScale={stoneNormalScale}
          roughness={0.92}
        />
      </mesh>
      {/* Porch Lantern Post & Flower Pot */}
      <group position={[GARDEN_HOUSE_DOOR_LOCAL_X + 0.76, GARDEN_HOUSE_FLOOR_LOCAL_Y, GARDEN_HOUSE_HALF_D + 0.42]}>
        <mesh position={[0, 0.11, 0]} castShadow>
          <cylinderGeometry args={[0.12, 0.09, 0.22, 10]} />
          <meshStandardMaterial
            color="#b97252"
            normalMap={plasterTex.normalMap}
            normalScale={plasterNormalScale}
            roughness={0.84}
          />
        </mesh>
        <mesh position={[0, 0.26, 0]} castShadow>
          <sphereGeometry args={[0.14, 10, 8]} />
          <meshStandardMaterial color="#5e9152" roughness={0.78} />
        </mesh>
      </group>

      {/* Perimeter Walls */}
      {/* North Wall */}
      <mesh position={[0, wallCenterY, -wallZ]} castShadow receiveShadow>
        <boxGeometry args={[GARDEN_HOUSE_HALF_W * 2, wallHeight, wallT]} />
        <meshStandardMaterial
          color={wallPalette.exterior}
          map={woodTex.map}
          normalMap={woodTex.normalMap}
          normalScale={woodNormalScale}
          roughnessMap={woodTex.roughnessMap}
          roughness={0.82}
        />
      </mesh>
      {/* Interior North Accent Lining */}
      <mesh position={[0, wallCenterY - 0.05, -wallZ + wallT / 2 + 0.008]} receiveShadow>
        <boxGeometry args={[GARDEN_HOUSE_HALF_W * 2 - 0.28, wallHeight - 0.16, 0.015]} />
        <meshStandardMaterial
          color={wallPalette.interiorPanel}
          map={plasterTex.map}
          normalMap={plasterTex.normalMap}
          normalScale={plasterNormalScale}
          roughness={0.88}
        />
      </mesh>

      {/* West Wall (with Window Opening) & Sloped Eave Wall-Plate */}
      <mesh
        geometry={wallSpecs.westWallExt}
        position={[-wallX, wallCenterY, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          color={wallPalette.exterior}
          map={woodTex.map}
          normalMap={woodTex.normalMap}
          normalScale={woodNormalScale}
          roughnessMap={woodTex.roughnessMap}
          roughness={0.82}
        />
      </mesh>
      <mesh
        geometry={wallSpecs.westWallInt}
        position={[-wallX + wallT / 2 + 0.008, wallCenterY - 0.05, 0]}
        receiveShadow
      >
        <meshStandardMaterial
          color={wallPalette.interiorPanel}
          map={plasterTex.map}
          normalMap={plasterTex.normalMap}
          normalScale={plasterNormalScale}
          roughness={0.88}
        />
      </mesh>
      <mesh
        geometry={roofSpecs.westEavePlateGeometry}
        position={[0, wallTopY, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#674831" roughness={0.82} />
      </mesh>

      {/* East Wall (with 2 Window Openings) & Explicitly-Wound Sloped Eave Wall-Plate */}
      <mesh
        geometry={wallSpecs.eastWallExt}
        position={[wallX, wallCenterY, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          color={wallPalette.exterior}
          map={woodTex.map}
          normalMap={woodTex.normalMap}
          normalScale={woodNormalScale}
          roughnessMap={woodTex.roughnessMap}
          roughness={0.82}
        />
      </mesh>
      <mesh
        geometry={wallSpecs.eastWallInt}
        position={[wallX - wallT / 2 - 0.008, wallCenterY - 0.05, 0]}
        receiveShadow
      >
        <meshStandardMaterial
          color={wallPalette.interiorPanel}
          map={plasterTex.map}
          normalMap={plasterTex.normalMap}
          normalScale={plasterNormalScale}
          roughness={0.88}
        />
      </mesh>
      <mesh
        geometry={roofSpecs.eastEavePlateGeometry}
        position={[0, wallTopY, 0]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#674831" roughness={0.82} />
      </mesh>

      {/* South-West Wall (left of doorway) & Interior Lining */}
      <mesh
        position={[-GARDEN_HOUSE_HALF_W + southLeftLen / 2, wallCenterY, wallZ]}
        castShadow
        receiveShadow
      >
        <boxGeometry args={[southLeftLen, wallHeight, wallT]} />
        <meshStandardMaterial
          color={wallPalette.exterior}
          map={woodTex.map}
          normalMap={woodTex.normalMap}
          normalScale={woodNormalScale}
          roughnessMap={woodTex.roughnessMap}
          roughness={0.82}
        />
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
        <meshStandardMaterial
          color={wallPalette.interiorPanel}
          map={plasterTex.map}
          normalMap={plasterTex.normalMap}
          normalScale={plasterNormalScale}
          roughness={0.88}
        />
      </mesh>

      {/* South-East Wall (right of doorway, with Double Window Opening) */}
      <mesh
        geometry={wallSpecs.southEastWallExt}
        position={[doorRightEdge + southRightLen / 2, wallCenterY, wallZ]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          color={wallPalette.exterior}
          map={woodTex.map}
          normalMap={woodTex.normalMap}
          normalScale={woodNormalScale}
          roughnessMap={woodTex.roughnessMap}
          roughness={0.82}
        />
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
        <meshStandardMaterial
          color={wallPalette.interiorPanel}
          map={plasterTex.map}
          normalMap={plasterTex.normalMap}
          normalScale={plasterNormalScale}
          roughness={0.88}
        />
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
          <meshStandardMaterial
            color={wallPalette.trim}
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.82}
          />
        </mesh>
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
        <meshStandardMaterial
          color={wallPalette.exterior}
          map={woodTex.map}
          normalMap={woodTex.normalMap}
          normalScale={woodNormalScale}
          roughness={0.82}
        />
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
        <meshStandardMaterial
          color={wallPalette.interiorPanel}
          map={plasterTex.map}
          normalMap={plasterTex.normalMap}
          normalScale={plasterNormalScale}
          roughness={0.88}
        />
      </mesh>

      {/* Timber Door Jambs & Threshold */}
      <mesh position={[doorLeftEdge - 0.01, GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.86, wallZ]} castShadow>
        <boxGeometry args={[0.06, GARDEN_HOUSE_DOOR_HEIGHT, wallT + 0.04]} />
        <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
      </mesh>
      <mesh position={[doorRightEdge + 0.01, GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.86, wallZ]} castShadow>
        <boxGeometry args={[0.06, GARDEN_HOUSE_DOOR_HEIGHT, wallT + 0.04]} />
        <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
      </mesh>
      <mesh position={[GARDEN_HOUSE_DOOR_LOCAL_X, GARDEN_HOUSE_FLOOR_LOCAL_Y + 0.015, wallZ]} receiveShadow>
        <boxGeometry args={[0.98, 0.03, wallT + 0.04]} />
        <meshStandardMaterial color="#5d4029" roughness={0.82} />
      </mesh>

      {/* Interactive Hinged Wooden Entrance Door */}
      <group
        ref={doorPivotRef}
        position={[doorLeftEdge, GARDEN_HOUSE_FLOOR_LOCAL_Y, wallZ]}
        onClick={handleDoorClick}
        {...pointerHandlers}
      >
        <mesh position={[0.49, 0.85, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.95, 1.68, 0.06]} />
          <meshStandardMaterial
            color={gardenHouseDoorOpen ? '#65442b' : '#583b25'}
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughnessMap={woodTex.roughnessMap}
            roughness={0.78}
          />
        </mesh>
        <mesh position={[0.49, 1.28, 0]}>
          <boxGeometry args={[0.38, 0.42, 0.072]} />
          <meshStandardMaterial
            color="#fbebc3"
            emissive={lightPalette.emissive}
            emissiveIntensity={0.45}
            roughness={0.22}
          />
        </mesh>
        <mesh position={[0.84, 0.84, 0.045]}>
          <sphereGeometry args={[0.034, 10, 8]} />
          <meshStandardMaterial color="#d4ab5a" roughness={0.28} metalness={0.82} />
        </mesh>
        <mesh position={[0.84, 0.84, -0.045]}>
          <sphereGeometry args={[0.034, 10, 8]} />
          <meshStandardMaterial color="#d4ab5a" roughness={0.28} metalness={0.82} />
        </mesh>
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
          <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <mesh position={[0, -0.43, 0.01]} castShadow>
          <boxGeometry args={[1.42, 0.07, wallT + 0.07]} />
          <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <mesh position={[-0.655, 0, 0]} castShadow>
          <boxGeometry args={[0.07, 0.82, wallT + 0.035]} />
          <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <mesh position={[0.655, 0, 0]} castShadow>
          <boxGeometry args={[0.07, 0.82, wallT + 0.035]} />
          <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <mesh position={[0, 0, 0]} castShadow>
          <boxGeometry args={[0.05, 0.8, wallT + 0.025]} />
          <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <group ref={southWinLeftRef} position={[-0.62, 0, 0.02]}>
          <mesh position={[0.295, 0, 0]}>
            <boxGeometry args={[0.57, 0.77, 0.035]} />
            <meshStandardMaterial
              color="#fbebc3"
              emissive={lightPalette.emissive}
              emissiveIntensity={0.62}
              roughness={0.2}
              transparent
              opacity={0.78}
            />
          </mesh>
        </group>
        <group ref={southWinRightRef} position={[0.62, 0, 0.02]}>
          <mesh position={[-0.295, 0, 0]}>
            <boxGeometry args={[0.57, 0.77, 0.035]} />
            <meshStandardMaterial
              color="#fbebc3"
              emissive={lightPalette.emissive}
              emissiveIntensity={0.62}
              roughness={0.2}
              transparent
              opacity={0.78}
            />
          </mesh>
        </group>
      </group>
      {/* South Flower Box */}
      <group position={[1.15, 0.94, wallZ + 0.17]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[1.42, 0.22, 0.24]} />
          <meshStandardMaterial color="#6a4932" roughness={0.85} />
        </mesh>
        {[-0.48, -0.24, 0, 0.24, 0.48].map((fx, i) => (
          <mesh key={i} position={[fx, 0.15, 0]} castShadow>
            <sphereGeometry args={[0.075, 8, 6]} />
            <meshStandardMaterial
              color={i % 2 === 0 ? '#f3b7c8' : '#fff5d4'}
              roughness={0.65}
            />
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
            <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
          </mesh>
          <mesh position={[0.01, -0.42, 0]} castShadow>
            <boxGeometry args={[wallT + 0.07, 0.065, 0.92]} />
            <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
          </mesh>
          <mesh position={[0, 0, -0.405]} castShadow>
            <boxGeometry args={[wallT + 0.035, 0.8, 0.065]} />
            <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
          </mesh>
          <mesh position={[0, 0, 0.405]} castShadow>
            <boxGeometry args={[wallT + 0.035, 0.8, 0.065]} />
            <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
          </mesh>
          <group ref={refObj} position={[0.02, 0, -0.37]}>
            <mesh position={[0, 0, 0.37]}>
              <boxGeometry args={[0.035, 0.76, 0.74]} />
              <meshStandardMaterial
                color="#fbebc3"
                emissive={lightPalette.emissive}
                emissiveIntensity={0.6}
                roughness={0.2}
                transparent
                opacity={0.78}
              />
            </mesh>
          </group>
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
          <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <mesh position={[-0.01, -0.39, 0]} castShadow>
          <boxGeometry args={[wallT + 0.07, 0.065, 0.84]} />
          <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <mesh position={[0, 0, -0.365]} castShadow>
          <boxGeometry args={[wallT + 0.035, 0.74, 0.065]} />
          <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <mesh position={[0, 0, 0.365]} castShadow>
          <boxGeometry args={[wallT + 0.035, 0.74, 0.065]} />
          <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
        </mesh>
        <group ref={westWinRef} position={[-0.02, 0, -0.33]}>
          <mesh position={[0, 0, 0.33]}>
            <boxGeometry args={[0.035, 0.7, 0.66]} />
            <meshStandardMaterial
              color="#fbebc3"
              emissive={lightPalette.emissive}
              emissiveIntensity={0.58}
              roughness={0.2}
              transparent
              opacity={0.78}
            />
          </mesh>
        </group>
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
      <group ref={atticGroupRef} position={[0, GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y, 0]}>
        {/* Honey-pine attic floorboards with ladder hatch cut-out detail */}
        <mesh position={[0, -0.025, 0]} receiveShadow castShadow>
          <boxGeometry
            args={[
              GARDEN_HOUSE_HALF_W * 2 - wallT * 2 - 0.04,
              0.05,
              GARDEN_HOUSE_HALF_D * 2 - wallT * 2 - 0.04,
            ]}
          />
          <meshStandardMaterial
            color="#7d593c"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughnessMap={woodTex.roughnessMap}
            roughness={0.78}
          />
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
            <meshStandardMaterial color="#4b3220" roughness={0.85} />
          </mesh>
          <mesh position={[0, 0.035, 0]}>
            <boxGeometry args={[0.58, 0.02, 0.48]} />
            <meshStandardMaterial color="#271a12" roughness={0.95} />
          </mesh>
        </group>

        {/* Cozy Woven Attic Runner Rug */}
        <mesh position={[-0.1, 0.008, 0.25]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[2.1, 2.45]} />
          <meshStandardMaterial
            color={rugPalette.outer}
            map={plasterTex.map}
            normalMap={plasterTex.normalMap}
            normalScale={plasterNormalScale}
            roughness={0.92}
          />
        </mesh>
        <mesh position={[-0.1, 0.012, 0.25]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
          <planeGeometry args={[1.72, 2.08]} />
          <meshStandardMaterial
            color={rugPalette.inner}
            map={plasterTex.map}
            normalMap={plasterTex.normalMap}
            normalScale={plasterNormalScale}
            roughness={0.94}
          />
        </mesh>

        {/* Timber Attic Knee-Posts & Rafter Framing along West/East eaves */}
        {[-1.55, 0, 1.55].map((rz, idx) => (
          <group key={idx} position={[0, 0, rz]}>
            <mesh position={[-1.56, 0.45, 0]} castShadow>
              <boxGeometry args={[0.09, 0.9, 0.09]} />
              <meshStandardMaterial color="#583b26" roughness={0.82} />
            </mesh>
            <mesh position={[1.56, 0.45, 0]} castShadow>
              <boxGeometry args={[0.09, 0.9, 0.09]} />
              <meshStandardMaterial color="#583b26" roughness={0.82} />
            </mesh>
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
            <meshStandardMaterial color="#67462d" roughness={0.78} />
          </mesh>
          <mesh position={[0, 0.46, 0]} castShadow>
            <boxGeometry args={[0.72, 0.07, 0.49]} />
            <meshStandardMaterial color="#7a5438" roughness={0.74} />
          </mesh>
          <mesh position={[0, 0.42, 0.24]} castShadow>
            <boxGeometry args={[0.09, 0.08, 0.025]} />
            <meshStandardMaterial color="#d2a556" roughness={0.28} metalness={0.82} />
          </mesh>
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
              seatY: atticFloorY + 0.02,
              seatZ: GARDEN_HOUSE_CENTER.z + 1.05,
              seatYaw: 0.48,
              returnX: GARDEN_HOUSE_CENTER.x - 0.25,
              returnZ: GARDEN_HOUSE_CENTER.z + 0.82,
            });
          }}
          {...pointerHandlers}
        >
          <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.42, 0.45, 0.14, 16]} />
            <meshStandardMaterial color="#e7dcc9" roughness={0.94} />
          </mesh>
          <mesh position={[0.14, 0.16, -0.08]} rotation={[0.25, 0.2, 0.1]} castShadow>
            <boxGeometry args={[0.28, 0.1, 0.26]} />
            <meshStandardMaterial color="#c99387" roughness={0.92} />
          </mesh>
          <mesh position={[-0.14, 0.15, 0.08]} rotation={[-0.1, -0.25, 0.12]} castShadow>
            <boxGeometry args={[0.26, 0.09, 0.24]} />
            <meshStandardMaterial color="#9fb39b" roughness={0.92} />
          </mesh>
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
          {[0, 2.09, 4.18].map((ang, i) => (
            <mesh
              key={i}
              position={[Math.cos(ang) * 0.12, 0.34, Math.sin(ang) * 0.12]}
              rotation={[Math.sin(ang) * 0.22, 0, -Math.cos(ang) * 0.22]}
              castShadow
            >
              <cylinderGeometry args={[0.016, 0.02, 0.72, 6]} />
              <meshStandardMaterial color="#583c26" roughness={0.82} />
            </mesh>
          ))}
          <mesh position={[0, 0.72, 0.06]} rotation={[-0.38, 0, 0]} castShadow>
            <cylinderGeometry args={[0.055, 0.04, 0.56, 12]} />
            <meshStandardMaterial color="#cda158" roughness={0.3} metalness={0.8} />
          </mesh>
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
            <meshStandardMaterial color="#6a4931" roughness={0.82} />
          </mesh>
          <mesh position={[0, 0.41, 0]} castShadow>
            <cylinderGeometry args={[0.14, 0.14, 0.03, 14]} />
            <meshStandardMaterial color="#2c2522" roughness={0.5} />
          </mesh>
          <mesh position={[0.04, 0.56, -0.05]} rotation={[0.45, 0, -0.25]} castShadow>
            <coneGeometry args={[0.14, 0.24, 14, 1, true]} />
            <meshStandardMaterial
              color="#d4aa5a"
              roughness={0.28}
              metalness={0.82}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>

        {/* Attic Candle Lantern & Cozy Book Stack */}
        <group position={[-0.22, 0, 1.32]}>
          <mesh position={[0, 0.06, 0]} castShadow>
            <boxGeometry args={[0.26, 0.05, 0.2]} />
            <meshStandardMaterial color="#875f50" roughness={0.8} />
          </mesh>
          <mesh position={[0.01, 0.11, -0.01]} rotation={[0, 0.25, 0]} castShadow>
            <boxGeometry args={[0.22, 0.045, 0.17]} />
            <meshStandardMaterial color="#5c7a62" roughness={0.8} />
          </mesh>
          <mesh position={[0.32, 0.14, -0.08]} castShadow>
            <cylinderGeometry args={[0.08, 0.09, 0.22, 8]} />
            <meshStandardMaterial
              color="#ffdf9a"
              emissive={lightPalette.emissive}
              emissiveIntensity={0.85}
              roughness={0.3}
            />
          </mesh>
        </group>

        {/* Warm Attic Fairy-Light Garland pinned cleanly to South Gable Wall Pegs */}
        {houseInterior.extraFairyLights && (
          <group position={[0, 0, 1.98]}>
            {[-1.25, 1.25].map((px, idx) => (
              <mesh key={`peg-${idx}`} position={[px, 0.92, -0.02]} rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.016, 0.018, 0.06, 6]} />
                <meshStandardMaterial color="#4b3222" roughness={0.8} />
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
          <meshStandardMaterial color="#583c26" roughness={0.82} />
        </mesh>
        {[-0.45, 0.15, 0.72].map((hx, idx) => (
          <group key={idx} position={[-1.42, 0.88, hx]}>
            <mesh position={[0, 0.11, 0]}>
              <cylinderGeometry args={[0.008, 0.008, 0.08, 6]} />
              <meshStandardMaterial color="#8d7252" roughness={0.9} />
            </mesh>
            <mesh rotation={[0, 0, 0.1]} castShadow>
              <coneGeometry args={[0.065, 0.22, 7]} />
              <meshStandardMaterial
                color={idx === 1 ? '#b894b9' : '#6c8759'}
                roughness={0.86}
              />
            </mesh>
          </group>
        ))}

        {/* Floating Soft Dust-Motes in Attic Light */}
        <group ref={motesGroupRef}>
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

        <pointLight
          ref={atticLightRef}
          position={[0, 1.15, 0.2]}
          color={lightPalette.color}
          intensity={0.35}
          distance={6.0}
          decay={1.8}
        />
      </group>

      {/* Watertight Pitched Cottage Roof & Sealed North/South Gable Walls */}
      <group ref={roofGroupRef} position={[0, wallTopY, 0]}>
        {/* Main Extruded Roof Shell */}
        <mesh geometry={roofSpecs.roofGeometry} castShadow receiveShadow>
          <meshStandardMaterial
            color="#5f412e"
            map={shingleTex.map}
            normalMap={shingleTex.normalMap}
            normalScale={shingleNormalScale}
            roughnessMap={shingleTex.roughnessMap}
            roughness={0.78}
          />
        </mesh>

        {/* Warm Timber Interior Roof Ceiling Lining */}
        <mesh geometry={roofSpecs.innerCeilingGeometry} receiveShadow>
          <meshStandardMaterial
            color="#7d593e"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughness={0.84}
          />
        </mesh>

        {/* West & East Eave Fascia Trim closing the overhanging roof edge cleanly */}
        <mesh
          position={[-roofSpecs.eaveX + 0.02, (roofSpecs.eaveUnderY + roofSpecs.eaveTopY) / 2, 0]}
          castShadow
        >
          <boxGeometry args={[0.055, 0.14, roofSpecs.roofLengthZ + 0.02]} />
          <meshStandardMaterial color="#4a3121" roughness={0.78} />
        </mesh>
        <mesh
          position={[roofSpecs.eaveX - 0.02, (roofSpecs.eaveUnderY + roofSpecs.eaveTopY) / 2, 0]}
          castShadow
        >
          <boxGeometry args={[0.055, 0.14, roofSpecs.roofLengthZ + 0.02]} />
          <meshStandardMaterial color="#4a3121" roughness={0.78} />
        </mesh>

        {/* North & South Solid Gable Walls (flush with perimeter walls, sealed to roof) */}
        <mesh
          geometry={roofSpecs.gableGeometry}
          position={[0, 0, -wallZ]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color={wallPalette.exterior}
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughnessMap={woodTex.roughnessMap}
            roughness={0.82}
          />
        </mesh>
        <mesh
          geometry={roofSpecs.interiorGableGeometry}
          position={[0, 0, -wallZ + wallT / 2 + 0.008]}
          receiveShadow
        >
          <meshStandardMaterial
            color={wallPalette.interiorPanel}
            map={plasterTex.map}
            normalMap={plasterTex.normalMap}
            normalScale={plasterNormalScale}
            roughness={0.88}
          />
        </mesh>
        <mesh
          geometry={roofSpecs.gableGeometry}
          position={[0, 0, wallZ]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            color={wallPalette.exterior}
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={woodNormalScale}
            roughnessMap={woodTex.roughnessMap}
            roughness={0.82}
          />
        </mesh>
        <mesh
          geometry={roofSpecs.interiorGableGeometry}
          position={[0, 0, wallZ - wallT / 2 - 0.008]}
          receiveShadow
        >
          <meshStandardMaterial
            color={wallPalette.interiorPanel}
            map={plasterTex.map}
            normalMap={plasterTex.normalMap}
            normalScale={plasterNormalScale}
            roughness={0.88}
          />
        </mesh>

        {/* Horizontal Timber Tie-Beam Trim along North & South Gable Base */}
        <mesh position={[0, 0, -wallZ]} castShadow receiveShadow>
          <boxGeometry args={[GARDEN_HOUSE_HALF_W * 2 + 0.04, 0.08, wallT + 0.035]} />
          <meshStandardMaterial color="#5b3e28" roughness={0.82} />
        </mesh>
        <mesh position={[0, 0, wallZ]} castShadow receiveShadow>
          <boxGeometry args={[GARDEN_HOUSE_HALF_W * 2 + 0.04, 0.08, wallT + 0.035]} />
          <meshStandardMaterial color="#5b3e28" roughness={0.82} />
        </mesh>

        {/* Round Cozy Attic Gable Windows recessed cleanly inside the Gable Cutout */}
        {[-wallZ, wallZ].map((gz, idx) => (
          <group key={idx} position={[0, 0.82, gz]}>
            <mesh position={[0, 0, wallT / 2 + 0.005]}>
              <torusGeometry args={[0.245, 0.034, 10, 24]} />
              <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
            </mesh>
            <mesh position={[0, 0, -wallT / 2 - 0.005]}>
              <torusGeometry args={[0.245, 0.034, 10, 24]} />
              <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
            </mesh>
            {/* Crossed wooden window mullions */}
            <mesh>
              <boxGeometry args={[0.45, 0.025, 0.035]} />
              <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
            </mesh>
            <mesh>
              <boxGeometry args={[0.025, 0.45, 0.035]} />
              <meshStandardMaterial color={wallPalette.trim} roughness={0.82} />
            </mesh>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.228, 0.228, 0.022, 18]} />
              <meshPhysicalMaterial
                color="#fbebc3"
                emissive={lightPalette.emissive}
                emissiveIntensity={0.65}
                roughness={0.14}
                clearcoat={0.85}
                reflectivity={0.8}
                transparent
                opacity={0.78}
              />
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
              <meshStandardMaterial color="#4a3121" roughness={0.78} />
            </mesh>
          ),
        )}

        {/* Ridge Beam */}
        <mesh position={[0, roofSpecs.peakTopY + 0.015, 0]} castShadow>
          <boxGeometry args={[0.16, 0.12, roofSpecs.roofLengthZ + 0.05]} />
          <meshStandardMaterial color="#472f20" roughness={0.76} />
        </mesh>

        {/* Grounded Stone Chimney with Roof Flashing Collar & Flue Cap */}
        <group position={[-0.44, 0, -1.76]}>
          {/* Continuous chimney shaft seated cleanly onto attic floor */}
          <mesh position={[0, 1.15, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.46, 2.74, 0.46]} />
            <meshStandardMaterial
              color="#7d7970"
              map={stoneTex.map}
              normalMap={stoneTex.normalMap}
              normalScale={stoneNormalScale}
              roughnessMap={stoneTex.roughnessMap}
              roughness={0.92}
            />
          </mesh>
          {/* Sloped slate roof flashing collar sealing roof-to-chimney junction */}
          <mesh position={[0, 1.72, 0]} rotation={[0, 0, 0.66]} castShadow>
            <boxGeometry args={[0.68, 0.1, 0.56]} />
            <meshStandardMaterial color="#585550" roughness={0.86} />
          </mesh>
          {/* Stone chimney crown */}
          <mesh position={[0, 2.54, 0]} castShadow>
            <boxGeometry args={[0.56, 0.09, 0.56]} />
            <meshStandardMaterial
              color="#6b675f"
              map={stoneTex.map}
              normalMap={stoneTex.normalMap}
              normalScale={stoneNormalScale}
              roughness={0.9}
            />
          </mesh>
          {/* Terracotta chimney pot */}
          <mesh position={[0, 2.66, 0]} castShadow>
            <cylinderGeometry args={[0.11, 0.13, 0.18, 12]} />
            <meshStandardMaterial
              color="#a66246"
              normalMap={plasterTex.normalMap}
              normalScale={plasterNormalScale}
              roughness={0.82}
            />
          </mesh>
        </group>
      </group>

      <GardenHouseInterior />
    </group>
  );
}
