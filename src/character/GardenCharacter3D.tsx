/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { playFootstepSound } from '../audio/gentleSounds';
import {
  countFootfallsBetween,
  getFootstepSurface,
  getFootstepVolume,
  isFootstepAudible,
} from '../audio/footstepLogic';
import { getHerbEffectStrength, useGameStore } from '../state/useGameStore';
import { getPortalsForArea } from '../world/areaConnections';
import { evaluateAreaUnlock, getGardenArea } from '../world/areasCatalog';
import {
  GARDEN_HOUSE_CENTER,
  getGardenHouseWalkSurfaceHeight,
} from '../world/gardenHouseLayout';
import {
  getAreaHeight,
  getExpandedAreaWalkSurfaceHeight,
  getFirstMeadowGladeBridgeDeckY,
  getFirstMeadowHeight,
} from '../world/terrainMath';
import { FIRST_MEADOW_GLADE_BRIDGE } from '../world/props/firstMeadowPropLayout';
import { createOrigamiPaperBoatGeometry } from '../world/organicGeometries';
import { getPaperBoatSpec } from '../world/props/paperBoatState';
import {
  getContactShadowTexture,
  useContactShadowOpacity,
} from '../world/ContactShadow';
import { airborneContactShadow } from '../world/contactShadow';
import { getProceduralTextureSet } from '../world/proceduralTextures';
import { resolveCharacterWorldCollision } from '../world/worldCollision';
import {
  SIT_BODY_PIVOT_Y,
  SKIRT_SIT_FLARE,
  SKIRT_SIT_FORWARD_Z,
  SKIRT_SIT_ROT_X,
} from '../world/placementGeometry';
import {
  createGaitWeightShift,
  sampleGaitWeightShift,
  sampleGazeOffset,
  stepFollowThrough,
  type FollowThroughState,
  type GazeOffset,
} from '../world/microMotion';
import {
  checkAndDismissOutOfRangeInteractions,
  triggerNearestCharacterInteraction,
} from './characterInteractivity';
import {
  CHARACTER_GRAVITY,
  CHARACTER_JOG_SPEED,
  CHARACTER_JUMP_VELOCITY,
  CHARACTER_RUN_SPEED,
  CHARACTER_WALK_SPEED,
  characterMotionState,
  characterVirtualInput,
  lerpAngleDamp,
  resetCharacterToAreaSpawn,
  resolveCharacterMoveVector,
  shortestAngleDelta,
} from './characterState';

// Pre-allocated math helpers for zero GC inside useFrame
const _camForward = new THREE.Vector3();
const _camRight = new THREE.Vector3();
const _worldUp = new THREE.Vector3(0, 1, 0);
const _wishDir = new THREE.Vector3();
const _collisionOut = { x: 0, z: 0 };
const GARDEN_HOUSE_BASE_GROUND_Y =
  getFirstMeadowHeight(GARDEN_HOUSE_CENTER.x, GARDEN_HOUSE_CENTER.z) - 0.04;

function getFirstMeadowSurfaceHeight(
  x: number,
  z: number,
  terrainY: number,
  floorLevel: 'ground' | 'attic',
): number {
  let y = getGardenHouseWalkSurfaceHeight(
    x,
    z,
    terrainY,
    GARDEN_HOUSE_BASE_GROUND_Y,
    floorLevel,
  );
  const dx = x - FIRST_MEADOW_GLADE_BRIDGE.x;
  const dz = z - FIRST_MEADOW_GLADE_BRIDGE.z;
  const cos = Math.cos(FIRST_MEADOW_GLADE_BRIDGE.rotY);
  const sin = Math.sin(FIRST_MEADOW_GLADE_BRIDGE.rotY);
  const lx = dx * cos - dz * sin;
  const lz = dx * sin + dz * cos;
  if (Math.abs(lx) <= 1.55 && Math.abs(lz) <= 0.74) {
    const deckY = getFirstMeadowGladeBridgeDeckY(lx);
    if (deckY > y) y = deckY;
  }
  return y;
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  );
}

function createFlaredSkirtGeometry(
  topRadius: number,
  bottomRadius: number,
  height: number,
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const segs = 12;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const y = (0.5 - t) * height;
    const bell = Math.pow(t, 0.85);
    const r = THREE.MathUtils.lerp(topRadius, bottomRadius, bell);
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, 28);
  geo.computeVertexNormals();
  return geo;
}

function createWavySunHatBrimGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.145, 0.014),
    new THREE.Vector2(0.205, 0.008),
    new THREE.Vector2(0.255, -0.006),
    new THREE.Vector2(0.295, -0.022),
    new THREE.Vector2(0.292, -0.03),
    new THREE.Vector2(0.245, -0.014),
    new THREE.Vector2(0.145, 0.004),
  ];
  const geo = new THREE.LatheGeometry(pts, 32);
  // Subtle organic wave along the woven straw brim
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.16) {
      const ang = Math.atan2(z, x);
      const wave =
        Math.sin(ang * 2 + 0.4) * 0.012 * ((r - 0.16) / 0.14) +
        Math.cos(ang * 3) * 0.005 * ((r - 0.16) / 0.14);
      pos.setY(i, pos.getY(i) + wave);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/** Kopf aus deformierter Sphäre: Schädel, Wangenknochen, Kiefer-Taper, Kinn. */
function createCharacterHeadGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.142, 36, 28);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const ny = y / 0.142;
    // Kiefer verjüngt sich nach unten, Kinn leicht vor.
    if (ny < -0.15) {
      const k = Math.min(1, (-ny - 0.15) / 0.85);
      x *= 1 - k * 0.34;
      z = z * (1 - k * 0.18) + k * 0.012;
    }
    // Wangenknochen sanft betont, Stirn leicht abgeflacht.
    const cheek = Math.exp(-Math.pow((ny + 0.05) * 3.2, 2));
    x *= 1 + cheek * 0.045;
    if (ny > 0.45 && z > 0) z *= 0.96;
    pos.setXYZ(i, x * 0.96, y * 1.04, z * 0.98);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Torso als Lathe-Profil: Taille, Brust, Schultern statt Kapsel. */
function createCharacterTorsoGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.21),
    new THREE.Vector2(0.105, -0.19),
    new THREE.Vector2(0.128, -0.1),
    new THREE.Vector2(0.118, -0.01),
    new THREE.Vector2(0.132, 0.09),
    new THREE.Vector2(0.128, 0.16),
    new THREE.Vector2(0.1, 0.215),
    new THREE.Vector2(0.055, 0.245),
    new THREE.Vector2(0.0, 0.25),
  ];
  const geo = new THREE.LatheGeometry(pts, 30);
  geo.scale(1.04, 1, 0.86);
  geo.computeVertexNormals();
  return geo;
}

/** Gerundete Box (Schuhsohle/Tasche) aus Extrude mit Bevel. */
function createRoundedBoxGeometry(
  w: number, h: number, d: number, r: number,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const x = -w / 2 + r;
  const y = -h / 2 + r;
  shape.moveTo(x, -h / 2);
  shape.lineTo(w / 2 - r, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, y);
  shape.lineTo(w / 2, h / 2 - r);
  shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  shape.lineTo(x, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  shape.lineTo(-w / 2, y);
  shape.quadraticCurveTo(-w / 2, -h / 2, x, -h / 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.004, d - r * 2),
    bevelEnabled: true,
    bevelThickness: r,
    bevelSize: r * 0.9,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.translate(0, 0, -d / 2 + r);
  geo.computeVertexNormals();
  return geo;
}

/** Haarsträhne als Tube entlang einer Kurve (Follow-Through-fähig). */
function createHairStrandGeometry(side: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.1, 0.2, 0.05),
    new THREE.Vector3(side * 0.135, 0.1, 0.045),
    new THREE.Vector3(side * 0.128, -0.01, 0.03),
    new THREE.Vector3(side * 0.112, -0.1, 0.015),
  ]);
  const geo = new THREE.TubeGeometry(curve, 20, 0.017, 8, false);
  geo.computeVertexNormals();
  return geo;
}

export function GardenCharacter3D() {
  const { camera } = useThree();
  const currentArea = useGameStore((state) => state.currentArea);
  const activeTool = useGameStore((state) => state.activeTool);
  const heldPaperBoatId = useGameStore((state) => state.heldPaperBoatId);
  const contactShadowOpacity = useContactShadowOpacity();
  const contactShadowOpacityRef = useRef(contactShadowOpacity);
  useEffect(() => {
    contactShadowOpacityRef.current = contactShadowOpacity;
  }, [contactShadowOpacity]);

  const keysRef = useRef<Record<string, boolean>>({});
  const rootRef = useRef<THREE.Group>(null);
  const bodyPivotRef = useRef<THREE.Group>(null);
  const upperBodyRef = useRef<THREE.Group>(null);
  const headGroupRef = useRef<THREE.Group>(null);
  const wateringCanRef = useRef<THREE.Group>(null);
  const heldPaperBoatRef = useRef<THREE.Group>(null);

  const leftArmRef = useRef<THREE.Group>(null);
  const rightArmRef = useRef<THREE.Group>(null);
  const leftElbowRef = useRef<THREE.Group>(null);
  const rightElbowRef = useRef<THREE.Group>(null);

  const leftLegRef = useRef<THREE.Group>(null);
  const rightLegRef = useRef<THREE.Group>(null);
  const leftKneeRef = useRef<THREE.Group>(null);
  const rightKneeRef = useRef<THREE.Group>(null);

  const skirtMeshRef = useRef<THREE.Mesh>(null);
  const underSkirtRef = useRef<THREE.Mesh>(null);
  const hairBunRef = useRef<THREE.Group>(null);
  const hatGroupRef = useRef<THREE.Group>(null);
  const leftEyeRef = useRef<THREE.Group>(null);
  const rightEyeRef = useRef<THREE.Group>(null);
  const leftEyelidRef = useRef<THREE.Mesh>(null);
  const rightEyelidRef = useRef<THREE.Mesh>(null);
  const shadowRef = useRef<THREE.Mesh>(null);
  const consumeRollRef = useRef<THREE.Group>(null);
  const consumeCookieRef = useRef<THREE.Group>(null);
  const smokeWisp1Ref = useRef<THREE.Mesh>(null);
  const smokeWisp2Ref = useRef<THREE.Mesh>(null);
  const smokeWisp3Ref = useRef<THREE.Mesh>(null);
  const herbAuraRef = useRef<THREE.Group>(null);

  // Secondary motion state refs for smooth turns, stops, and blinking
  const prevYawRef = useRef(characterMotionState.yaw);
  const turnBankRef = useRef(0);
  const headLeadRef = useRef(0);
  const prevSpeedRef = useRef(0);
  const stopImpulseRef = useRef(0);
  const blinkTimerRef = useRef(2.8);
  const blinkPhaseRef = useRef(0);
  const portalCooldownUntilRef = useRef(0);
  const prevGaitPhaseRef = useRef(characterMotionState.gaitPhase);
  const footstepFootRef = useRef<'left' | 'right'>('left');
  const lockedPortalHintAtRef = useRef(0);
  const gaitShift = useMemo(() => createGaitWeightShift(), []);
  const armLagRef = useRef<FollowThroughState>({ value: 0, velocity: 0 });
  const hairLagRef = useRef<FollowThroughState>({ value: 0, velocity: 0 });
  const gazeRef = useRef<GazeOffset>({ x: 0, y: 0 });

  const geometries = useMemo(() => {
    return {
      outerSkirt: createFlaredSkirtGeometry(0.142, 0.245, 0.35),
      innerSkirt: createFlaredSkirtGeometry(0.138, 0.23, 0.37),
      hatBrim: createWavySunHatBrimGeometry(),
      paperBoat: createOrigamiPaperBoatGeometry(),
      head: createCharacterHeadGeometry(),
      torso: createCharacterTorsoGeometry(),
      bootSole: createRoundedBoxGeometry(0.088, 0.02, 0.155, 0.009),
      satchel: createRoundedBoxGeometry(0.07, 0.14, 0.15, 0.02),
      hairStrandL: createHairStrandGeometry(-1),
      hairStrandR: createHairStrandGeometry(1),
    };
  }, []);

  const materials = useMemo(() => {
    const textileTex = getProceduralTextureSet('plaster', 2, 2);
    const woodTex = getProceduralTextureSet('wood', 2, 2);
    const furTex = getProceduralTextureSet('fur', 2, 2);

    const skin = new THREE.MeshPhysicalMaterial({
      color: '#f4cfb6',
      normalMap: textileTex.normalMap,
      normalScale: new THREE.Vector2(0.06, 0.06),
      roughness: 0.62,
      metalness: 0.0,
      sheen: 0.3,
      sheenRoughness: 0.7,
      sheenColor: new THREE.Color('#ffd9c8'),
      clearcoat: 0.12,
      clearcoatRoughness: 0.65,
    });
    const cheekBlush = new THREE.MeshStandardMaterial({
      color: '#e6948a',
      roughness: 0.85,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const knit = new THREE.MeshPhysicalMaterial({
      color: '#c97962',
      normalMap: textileTex.normalMap,
      normalScale: new THREE.Vector2(0.32, 0.32),
      roughnessMap: textileTex.roughnessMap,
      aoMap: textileTex.aoMap,
      aoMapIntensity: 0.45,
      roughness: 0.86,
      sheen: 0.55,
      sheenRoughness: 0.82,
      sheenColor: new THREE.Color('#f2b6a4'),
    });
    const blouse = new THREE.MeshPhysicalMaterial({
      color: '#f5efe2',
      normalMap: textileTex.normalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: textileTex.roughnessMap,
      aoMap: textileTex.aoMap,
      aoMapIntensity: 0.45,
      roughness: 0.78,
      sheen: 0.42,
      sheenRoughness: 0.75,
      sheenColor: new THREE.Color('#f7ecd9'),
    });
    const skirtLinen = new THREE.MeshPhysicalMaterial({
      color: '#eae0ca',
      normalMap: textileTex.normalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughnessMap: textileTex.roughnessMap,
      aoMap: textileTex.aoMap,
      aoMapIntensity: 0.45,
      roughness: 0.84,
      sheen: 0.45,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color('#fff8eb'),
      side: THREE.DoubleSide,
    });
    const underHem = new THREE.MeshPhysicalMaterial({
      color: '#739478',
      normalMap: textileTex.normalMap,
      normalScale: new THREE.Vector2(0.26, 0.26),
      roughnessMap: textileTex.roughnessMap,
      aoMap: textileTex.aoMap,
      aoMapIntensity: 0.45,
      roughness: 0.85,
      sheen: 0.35,
      sheenColor: new THREE.Color('#aac8ad'),
      side: THREE.DoubleSide,
    });
    const legging = new THREE.MeshPhysicalMaterial({
      color: '#4b6355',
      normalMap: textileTex.normalMap,
      normalScale: new THREE.Vector2(0.22, 0.22),
      roughnessMap: textileTex.roughnessMap,
      aoMap: textileTex.aoMap,
      aoMapIntensity: 0.45,
      roughness: 0.84,
      sheen: 0.24,
      sheenColor: new THREE.Color('#779683'),
    });
    const leather = new THREE.MeshStandardMaterial({
      color: '#6b4734',
      normalMap: furTex.normalMap,
      normalScale: new THREE.Vector2(0.26, 0.26),
      roughnessMap: furTex.roughnessMap,
      aoMap: furTex.aoMap,
      aoMapIntensity: 0.45,
      roughness: 0.56,
      metalness: 0.05,
    });
    const bootSole = new THREE.MeshStandardMaterial({
      color: '#422c21',
      normalMap: textileTex.normalMap,
      normalScale: new THREE.Vector2(0.3, 0.3),
      roughness: 0.8,
    });
    const hair = new THREE.MeshPhysicalMaterial({
      color: '#5a3b2c',
      normalMap: furTex.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: furTex.roughnessMap,
      aoMap: furTex.aoMap,
      aoMapIntensity: 0.45,
      roughness: 0.72,
      sheen: 0.45,
      sheenRoughness: 0.6,
      sheenColor: new THREE.Color('#9a725b'),
    });
    const hairDark = new THREE.MeshPhysicalMaterial({
      color: '#4c3023',
      normalMap: furTex.normalMap,
      normalScale: new THREE.Vector2(0.24, 0.24),
      roughnessMap: furTex.roughnessMap,
      aoMap: furTex.aoMap,
      aoMapIntensity: 0.45,
      roughness: 0.76,
      sheen: 0.38,
      sheenColor: new THREE.Color('#84604c'),
    });
    const straw = new THREE.MeshStandardMaterial({
      color: '#e8cd96',
      map: woodTex.map,
      normalMap: woodTex.normalMap,
      normalScale: new THREE.Vector2(0.38, 0.38),
      roughness: 0.82,
      side: THREE.DoubleSide,
    });
    const sageRibbon = new THREE.MeshPhysicalMaterial({
      color: '#5c8460',
      normalMap: textileTex.normalMap,
      normalScale: new THREE.Vector2(0.2, 0.2),
      roughness: 0.68,
      sheen: 0.45,
      sheenColor: new THREE.Color('#9ec4a2'),
    });
    const brass = new THREE.MeshStandardMaterial({
      color: '#d6ae5f',
      normalMap: textileTex.normalMap,
      normalScale: new THREE.Vector2(0.1, 0.1),
      roughness: 0.3,
      metalness: 0.76,
    });
    const wateringCan = new THREE.MeshStandardMaterial({
      color: '#527763',
      normalMap: textileTex.normalMap,
      normalScale: new THREE.Vector2(0.12, 0.12),
      roughness: 0.42,
      metalness: 0.22,
    });
    const brassNozzle = new THREE.MeshStandardMaterial({
      color: '#d6ae5f',
      normalMap: textileTex.normalMap,
      normalScale: new THREE.Vector2(0.1, 0.1),
      roughness: 0.28,
      metalness: 0.84,
    });
    const waterStream = new THREE.MeshBasicMaterial({
      color: '#bde7f7',
      transparent: true,
      opacity: 0.72,
    });
    // Weicher Blob statt harter Kreisscheibe (Kontaktschatten-System).
    const shadow = new THREE.MeshBasicMaterial({
      map: getContactShadowTexture(),
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    const herbRoll = new THREE.MeshStandardMaterial({
      color: '#f2e8cf',
      roughness: 0.85,
    });
    const herbEmber = new THREE.MeshStandardMaterial({
      color: '#e57b42',
      emissive: '#ff8a3d',
      emissiveIntensity: 1.3,
      roughness: 0.5,
    });
    const herbCookie = new THREE.MeshStandardMaterial({
      color: '#c98e4b',
      roughness: 0.82,
    });
    const herbWisp = new THREE.MeshBasicMaterial({
      color: '#f3eef8',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const herbAuraMote = new THREE.MeshBasicMaterial({
      color: '#f8e6b4',
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const heldPaperBoat = new THREE.MeshPhysicalMaterial({
      color: '#f6efe0',
      vertexColors: true,
      roughness: 0.76,
      metalness: 0.0,
      sheen: 0.24,
      sheenColor: new THREE.Color('#fff9ef'),
      side: THREE.DoubleSide,
    });

    return {
      skin,
      cheekBlush,
      knit,
      blouse,
      skirtLinen,
      underHem,
      legging,
      leather,
      bootSole,
      hair,
      hairDark,
      straw,
      sageRibbon,
      brass,
      wateringCan,
      brassNozzle,
      waterStream,
      shadow,
      herbRoll,
      herbEmber,
      herbCookie,
      herbWisp,
      herbAuraMote,
      heldPaperBoat,
    };
  }, []);

  useEffect(() => {
    const spec = heldPaperBoatId ? getPaperBoatSpec(heldPaperBoatId) : undefined;
    materials.heldPaperBoat.color.set(spec?.tintColor ?? '#f6efe0');
  }, [heldPaperBoatId, materials]);

  useEffect(() => {
    return () => {
      geometries.outerSkirt.dispose();
      geometries.innerSkirt.dispose();
      geometries.hatBrim.dispose();
      geometries.paperBoat.dispose();
      geometries.head.dispose();
      geometries.torso.dispose();
      geometries.bootSole.dispose();
      geometries.satchel.dispose();
      geometries.hairStrandL.dispose();
      geometries.hairStrandR.dispose();
      Object.values(materials).forEach((m) => m.dispose());
    };
  }, [geometries, materials]);

  useEffect(() => {
    if (characterMotionState.areaId !== currentArea) {
      resetCharacterToAreaSpawn(currentArea);
      portalCooldownUntilRef.current = performance.now() + 2100;
    }
  }, [currentArea]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isEditableElement(event.target)) return;

      if (event.code === 'KeyC' && !event.repeat) {
        useGameStore.getState().toggleSlowWalk();
      }

      if ((event.code === 'KeyE' || event.code === 'Enter') && !event.repeat) {
        triggerNearestCharacterInteraction();
      }

      if (event.code === 'Space') {
        event.preventDefault();
        if (!event.repeat) {
          characterVirtualInput.jumpQueued = true;
        }
      }

      keysRef.current[event.code] = true;
    };

    const onKeyUp = (event: KeyboardEvent) => {
      keysRef.current[event.code] = false;
    };

    const onBlur = () => {
      keysRef.current = {};
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.08);
    const t = clock.getElapsedTime();
    const state = useGameStore.getState();

    if (characterMotionState.areaId !== state.currentArea) {
      resetCharacterToAreaSpawn(state.currentArea);
    }

    const keys = keysRef.current;
    const modalBlocking = state.journalOpen || state.photoModeActive;

    let rawX = modalBlocking ? 0 : characterVirtualInput.moveX;
    let rawY = modalBlocking ? 0 : characterVirtualInput.moveY;

    if (!modalBlocking) {
      rawX +=
        (keys['KeyD'] || keys['ArrowRight'] ? 1 : 0) -
        (keys['KeyA'] || keys['ArrowLeft'] ? 1 : 0);
      rawY +=
        (keys['KeyW'] || keys['ArrowUp'] ? 1 : 0) -
        (keys['KeyS'] || keys['ArrowDown'] ? 1 : 0);
    }

    rawX = THREE.MathUtils.clamp(rawX, -1, 1);
    rawY = THREE.MathUtils.clamp(rawY, -1, 1);

    const isSprinting =
      !modalBlocking &&
      Boolean(
        keys['ShiftLeft'] || keys['ShiftRight'] || characterVirtualInput.sprint,
      );
    const isSlowWalking =
      !modalBlocking &&
      Boolean(
        state.slowWalkEnabled ||
          keys['AltLeft'] ||
          keys['AltRight'] ||
          characterVirtualInput.walk,
      );

    camera.getWorldDirection(_camForward);
    _camForward.y = 0;
    if (_camForward.lengthSq() > 0.0001) {
      _camForward.normalize();
    } else {
      _camForward.set(0, 0, -1);
    }
    _camRight.crossVectors(_camForward, _worldUp).normalize();

    const hasInput = resolveCharacterMoveVector(
      _camForward,
      _camRight,
      rawX,
      rawY,
      _wishDir,
    );

    if (hasInput && state.activeGardenActivity !== 'none') {
      state.stopGardenActivity();
    }

    // Automatically stand up / wake up on movement or jump
    if (
      characterMotionState.pose !== 'stand' &&
      !modalBlocking &&
      (hasInput || characterVirtualInput.jumpQueued)
    ) {
      characterVirtualInput.jumpQueued = false;
      state.standUpOrWakeUp();
    }

    let groundY: number;

    if (characterMotionState.pose !== 'stand') {
      characterMotionState.vx = 0;
      characterMotionState.vz = 0;
      characterMotionState.vy = 0;
      characterMotionState.horizontalSpeed = 0;
      characterMotionState.grounded = true;
      characterMotionState.locomotionMode = characterMotionState.pose;
      characterMotionState.x = THREE.MathUtils.damp(
        characterMotionState.x,
        characterMotionState.targetPoseX,
        10,
        delta,
      );
      characterMotionState.y = THREE.MathUtils.damp(
        characterMotionState.y,
        characterMotionState.targetPoseY,
        10,
        delta,
      );
      characterMotionState.z = THREE.MathUtils.damp(
        characterMotionState.z,
        characterMotionState.targetPoseZ,
        10,
        delta,
      );
      characterMotionState.yaw = lerpAngleDamp(
        characterMotionState.yaw,
        characterMotionState.targetPoseYaw,
        9.5,
        delta,
      );
      groundY = characterMotionState.y;
    } else {
      const targetSpeed = hasInput
        ? isSprinting
          ? CHARACTER_RUN_SPEED
          : isSlowWalking
            ? CHARACTER_WALK_SPEED
            : CHARACTER_JOG_SPEED
        : 0;

      const targetVx = _wishDir.x * targetSpeed;
      const targetVz = _wishDir.z * targetSpeed;

      const accelLambda = hasInput ? 11.5 : 10.0;
      characterMotionState.vx = THREE.MathUtils.damp(
        characterMotionState.vx,
        targetVx,
        accelLambda,
        delta,
      );
      characterMotionState.vz = THREE.MathUtils.damp(
        characterMotionState.vz,
        targetVz,
        accelLambda,
        delta,
      );

      if (Math.abs(characterMotionState.vx) < 0.01 && !hasInput) {
        characterMotionState.vx = 0;
      }
      if (Math.abs(characterMotionState.vz) < 0.01 && !hasInput) {
        characterMotionState.vz = 0;
      }

      const attemptedX = characterMotionState.x + characterMotionState.vx * delta;
      const attemptedZ = characterMotionState.z + characterMotionState.vz * delta;

      resolveCharacterWorldCollision(
        state.currentArea,
        attemptedX,
        attemptedZ,
        state.gardenSave.decorations,
        _collisionOut,
        state.gardenHouseDoorOpen,
        state.gardenHouseFloor,
        characterMotionState.y,
      );
      const nextX = _collisionOut.x;
      const nextZ = _collisionOut.z;

      if (Math.abs(nextX - attemptedX) > 0.002) {
        characterMotionState.vx *= 0.25;
      }
      if (Math.abs(nextZ - attemptedZ) > 0.002) {
        characterMotionState.vz *= 0.25;
      }

      const terrainY = getAreaHeight(state.currentArea, nextX, nextZ);
      groundY =
        state.currentArea === 'first-meadow'
          ? getFirstMeadowSurfaceHeight(
              nextX,
              nextZ,
              terrainY,
              state.gardenHouseFloor,
            )
          : getExpandedAreaWalkSurfaceHeight(
              state.currentArea,
              nextX,
              nextZ,
              terrainY,
              characterMotionState.y,
            );

      if (characterVirtualInput.jumpQueued) {
        characterVirtualInput.jumpQueued = false;
        if (!modalBlocking && characterMotionState.grounded) {
          characterMotionState.vy = CHARACTER_JUMP_VELOCITY;
          characterMotionState.grounded = false;
        }
      }

      if (!characterMotionState.grounded) {
        characterMotionState.vy -= CHARACTER_GRAVITY * delta;
        characterMotionState.y += characterMotionState.vy * delta;

        if (characterMotionState.y <= groundY) {
          characterMotionState.y = groundY;
          characterMotionState.vy = 0;
          characterMotionState.grounded = true;
          characterMotionState.landingSquash = 1.0;
        }
      } else {
        characterMotionState.y = THREE.MathUtils.damp(
          characterMotionState.y,
          groundY,
          24,
          delta,
        );
      }

      characterMotionState.landingSquash = THREE.MathUtils.damp(
        characterMotionState.landingSquash,
        0,
        12,
        delta,
      );

      characterMotionState.x = nextX;
      characterMotionState.z = nextZ;

      checkAndDismissOutOfRangeInteractions(
        currentArea,
        characterMotionState.x,
        characterMotionState.z,
      );

      // Seamless Open-World Trail Crossing across area portal arches
      const hSpeed = Math.hypot(
        characterMotionState.vx,
        characterMotionState.vz,
      );
      characterMotionState.horizontalSpeed = hSpeed;

      const nowMs = performance.now();
      if (
        !state.playerInsideGardenHouse &&
        !state.teleportTransition &&
        hSpeed > 0.28 &&
        nowMs >= portalCooldownUntilRef.current
      ) {
        const portals = getPortalsForArea(state.currentArea);
        for (let p = 0; p < portals.length; p++) {
          const portal = portals[p];
          const [px, pz] = portal.position;
          const distToArch = Math.hypot(nextX - px, nextZ - pz);
          if (distToArch < 1.28) {
            const unlocked = state.gardenSave.unlockedAreas.includes(portal.toArea);
            const areaDef = getGardenArea(portal.toArea);
            const evalRes = evaluateAreaUnlock(areaDef, state.gardenSave);
            if (portal.secretOnlyWhenReady && !unlocked && !evalRes.conditionsMet) {
              continue;
            }
            if (unlocked) {
              portalCooldownUntilRef.current = nowMs + 2200;
              state.switchArea(portal.toArea, portal.fromArea);
              break;
            }
            const unlockedNow = state.unlockArea(portal.toArea, portal.fromArea);
            if (unlockedNow) {
              portalCooldownUntilRef.current = nowMs + 2200;
              break;
            }
            if (nowMs - lockedPortalHintAtRef.current > 3600) {
              lockedPortalHintAtRef.current = nowMs;
              state.setActionFeedback(
                evalRes.missingSummary
                  ? `${areaDef.name}: ${evalRes.missingSummary}`
                  : `${areaDef.name} ist noch verschlossen.`,
              );
            }
            break;
          }
        }
      }

      // Detect natural deceleration stop impulse for soft momentum settle
      if (prevSpeedRef.current > 0.9 && hSpeed < 0.28 && !hasInput) {
        stopImpulseRef.current = Math.min(1, prevSpeedRef.current / CHARACTER_RUN_SPEED);
      }
      prevSpeedRef.current = hSpeed;
      stopImpulseRef.current = THREE.MathUtils.damp(
        stopImpulseRef.current,
        0,
        8.5,
        delta,
      );

      if (!characterMotionState.grounded) {
        characterMotionState.locomotionMode = 'jump';
      } else if (hSpeed < 0.14) {
        characterMotionState.locomotionMode = 'idle';
      } else if (hSpeed < 2.2) {
        characterMotionState.locomotionMode = 'walk';
      } else if (hSpeed < 4.35) {
        characterMotionState.locomotionMode = 'jog';
      } else {
        characterMotionState.locomotionMode = 'run';
      }

      if (hSpeed > 0.16) {
        const desiredYaw = Math.atan2(
          characterMotionState.vx,
          characterMotionState.vz,
        );
        characterMotionState.yaw = lerpAngleDamp(
          characterMotionState.yaw,
          desiredYaw,
          10.5,
          delta,
        );
      }

      if (hSpeed > 0.08) {
        const cadence = 3.2 + hSpeed * 1.45;
        characterMotionState.gaitPhase =
          (characterMotionState.gaitPhase + delta * cadence) % (Math.PI * 2);
      }
    }

    // Schrittgeräusche: Fußaufsätze aus der gaitPhase (π/2, 3π/2),
    // Untergrund aus Area/Position, Lautstärke aus dem Tempo.
    {
      const gaitPhase = characterMotionState.gaitPhase;
      const footfalls = countFootfallsBetween(
        prevGaitPhaseRef.current,
        gaitPhase,
      );
      prevGaitPhaseRef.current = gaitPhase;
      if (
        footfalls > 0 &&
        isFootstepAudible({
          grounded: characterMotionState.grounded,
          pose: characterMotionState.pose,
          horizontalSpeed: characterMotionState.horizontalSpeed,
        })
      ) {
        const surface = getFootstepSurface(
          state.currentArea,
          characterMotionState.x,
          characterMotionState.z,
          {
            insideHouse: state.playerInsideGardenHouse,
            y: characterMotionState.y,
          },
        );
        const volume = getFootstepVolume(characterMotionState.horizontalSpeed);
        for (let i = 0; i < footfalls; i++) {
          playFootstepSound(surface, volume, footstepFootRef.current);
          footstepFootRef.current =
            footstepFootRef.current === 'left' ? 'right' : 'left';
        }
      }
    }

    // Compute smooth turning lean & head anticipation
    const yawDelta = shortestAngleDelta(prevYawRef.current, characterMotionState.yaw);
    prevYawRef.current = characterMotionState.yaw;
    const yawRate = delta > 0.0001 ? THREE.MathUtils.clamp(yawDelta / delta, -6, 6) : 0;
    const speedWeight = THREE.MathUtils.clamp(
      characterMotionState.horizontalSpeed / CHARACTER_JOG_SPEED,
      0,
      1,
    );
    turnBankRef.current = THREE.MathUtils.damp(
      turnBankRef.current,
      -yawRate * 0.032 * speedWeight,
      9,
      delta,
    );
    headLeadRef.current = THREE.MathUtils.damp(
      headLeadRef.current,
      yawRate * 0.055 * (0.35 + speedWeight * 0.65),
      9,
      delta,
    );

    // Smooth pose blend curves (sit / sleep / wake-up stretch)
    characterMotionState.sitBlend = THREE.MathUtils.damp(
      characterMotionState.sitBlend,
      characterMotionState.pose === 'sit' ? 1 : 0,
      8.5,
      delta,
    );
    characterMotionState.sleepBlend = THREE.MathUtils.damp(
      characterMotionState.sleepBlend,
      characterMotionState.pose === 'sleep' ? 1 : 0,
      7.0,
      delta,
    );
    if (characterMotionState.wakeTimer > 0) {
      characterMotionState.wakeTimer = Math.max(
        0,
        characterMotionState.wakeTimer - delta,
      );
    }

    // Natural eye blink timer
    if (characterMotionState.pose !== 'sleep') {
      blinkTimerRef.current -= delta;
      if (blinkTimerRef.current <= 0) {
        blinkPhaseRef.current = 1.0;
        blinkTimerRef.current = 2.6 + ((Math.sin(t * 7.3) + 1) * 0.5) * 3.1;
      }
    }
    if (blinkPhaseRef.current > 0) {
      blinkPhaseRef.current = Math.max(0, blinkPhaseRef.current - delta * 6.5);
    }
    const blinkAmount =
      blinkPhaseRef.current > 0
        ? Math.sin(blinkPhaseRef.current * Math.PI)
        : 0;

    const sitBlend = characterMotionState.sitBlend;
    const sleepBlend = characterMotionState.sleepBlend;
    const wakePulse =
      characterMotionState.wakeTimer > 0
        ? Math.sin((1 - characterMotionState.wakeTimer / 1.05) * Math.PI)
        : 0;

    const root = rootRef.current;
    if (root) {
      root.position.set(
        characterMotionState.x,
        characterMotionState.y,
        characterMotionState.z,
      );
      root.rotation.y = characterMotionState.yaw;
    }

    if (characterMotionState.interactionTimer > 0) {
      characterMotionState.interactionTimer = Math.max(
        0,
        characterMotionState.interactionTimer - delta,
      );
    }
    const interactProgress =
      characterMotionState.interactionTimer > 0
        ? 1 - characterMotionState.interactionTimer / 0.46
        : 0;
    const interactPulse =
      characterMotionState.interactionTimer > 0
        ? Math.sin(interactProgress * Math.PI)
        : 0;

    if (characterMotionState.consumeTimer > 0) {
      characterMotionState.consumeTimer = Math.max(
        0,
        characterMotionState.consumeTimer - delta,
      );
      if (characterMotionState.consumeTimer === 0) {
        characterMotionState.consumeMode = null;
      }
    }
    const consumeProgress =
      characterMotionState.consumeTimer > 0
        ? 1 - characterMotionState.consumeTimer / 2.5
        : 0;
    const consumePulse =
      characterMotionState.consumeTimer > 0
        ? Math.sin(consumeProgress * Math.PI)
        : 0;
    const herbStrength = getHerbEffectStrength(state.herbEffect, Date.now());

    const hSpeed = characterMotionState.horizontalSpeed;
    const moveFactor = THREE.MathUtils.clamp(hSpeed / CHARACTER_JOG_SPEED, 0, 1.35);
    const gait = characterMotionState.gaitPhase;
    const swingAmp = 0.58 * Math.min(1.22, moveFactor);
    const strideSin = Math.sin(gait);
    const strideCos = Math.cos(gait);
    const strideBounce =
      Math.abs(strideCos) * 0.032 * Math.min(1.15, moveFactor);
    const idleBreath = Math.sin(t * 2.1) * 0.01 * (1 - Math.min(1, moveFactor));
    const sleepBreath = Math.sin(t * 1.45) * 0.011;
    const squashOffset = -characterMotionState.landingSquash * 0.055;
    const stopForwardBob = stopImpulseRef.current * 0.14;

    sampleGaitWeightShift(gait, Math.min(1, moveFactor), gaitShift);
    const armLag = stepFollowThrough(
      armLagRef.current, strideSin * Math.min(1, moveFactor), 42, 8, delta,
    );
    const hairLag = stepFollowThrough(
      hairLagRef.current, strideSin * Math.min(1, moveFactor), 30, 6.5, delta,
    );
    sampleGazeOffset(t, 4242, gazeRef.current);

    if (bodyPivotRef.current) {
      const standY =
        strideBounce + idleBreath + squashOffset - interactPulse * 0.12 - stopImpulseRef.current * 0.025;
      const sitY = SIT_BODY_PIVOT_Y + Math.sin(t * 1.9) * 0.005;

      let posY = THREE.MathUtils.lerp(standY, sitY, sitBlend);
      posY = THREE.MathUtils.lerp(posY, 0.1 + sleepBreath, sleepBlend);
      bodyPivotRef.current.position.y = posY;
      // Hüftverlagerung zur Standbeinseite (Gewicht sichtbar verlagern).
      bodyPivotRef.current.position.x =
        gaitShift.hipSway * 1.4 * (1 - sitBlend) * (1 - sleepBlend);
      bodyPivotRef.current.rotation.y =
        -gaitShift.shoulderYaw * 0.7 * (1 - sitBlend) * (1 - sleepBlend);
      bodyPivotRef.current.position.z = THREE.MathUtils.lerp(0, 0.12, sleepBlend);

      const standRootPitch = interactPulse * 0.24;
      let rotX = THREE.MathUtils.lerp(standRootPitch, -0.05, sitBlend);
      rotX = THREE.MathUtils.lerp(rotX, -Math.PI / 2, sleepBlend);
      bodyPivotRef.current.rotation.x = rotX;
      bodyPivotRef.current.rotation.z =
        (gaitShift.roll * 0.85 + turnBankRef.current) * (1 - sitBlend) * (1 - sleepBlend);
    }

    if (upperBodyRef.current) {
      const standPitch =
        (characterMotionState.grounded
          ? Math.min(0.2, moveFactor * 0.11) + stopForwardBob + interactPulse * 0.18
          : THREE.MathUtils.clamp(-characterMotionState.vy * 0.028, -0.14, 0.16)) +
        Math.sin(t * 2.1) * 0.014 * (1 - Math.min(1, moveFactor));
      const sitPitch = -0.04 + Math.sin(t * 1.9) * 0.012;
      upperBodyRef.current.rotation.x = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(standPitch, sitPitch, sitBlend),
        0.02 + sleepBreath * 0.5,
        sleepBlend,
      );
      upperBodyRef.current.rotation.y =
        -strideSin * 0.075 * Math.min(1, moveFactor) * (1 - sitBlend) * (1 - sleepBlend);
      upperBodyRef.current.rotation.z =
        (turnBankRef.current * 0.85 - gaitShift.roll * 0.45 + Math.sin(t * 0.8) * 0.022 * herbStrength) *
        (1 - sitBlend) *
        (1 - sleepBlend);
      const breatheScale =
        Math.sin(t * 2.1) * 0.012 * (1 - Math.min(0.6, moveFactor));
      upperBodyRef.current.scale.set(
        1 + breatheScale * 0.6,
        1 + breatheScale * 0.4,
        1 + breatheScale * 0.8,
      );
    }

    // Articulated Legs + Knees
    if (leftLegRef.current && rightLegRef.current) {
      const standLeftHip = !characterMotionState.grounded
        ? -0.38
        : strideSin * swingAmp - interactPulse * 0.16;
      const standRightHip = !characterMotionState.grounded
        ? 0.24
        : -strideSin * swingAmp + interactPulse * 0.1;

      const sitHip = -Math.PI * 0.46;
      leftLegRef.current.rotation.x = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(standLeftHip, sitHip, sitBlend),
        0.16,
        sleepBlend,
      );
      rightLegRef.current.rotation.x = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(standRightHip, sitHip, sitBlend),
        0.08,
        sleepBlend,
      );
    }

    if (leftKneeRef.current && rightKneeRef.current) {
      // Natural knee bend during stride recovery & landing & sitting!
      const leftSwingFlex =
        Math.max(0, -strideCos) * (0.28 + Math.min(1.1, moveFactor) * 0.55) * Math.min(1, moveFactor * 1.6);
      const rightSwingFlex =
        Math.max(0, strideCos) * (0.28 + Math.min(1.1, moveFactor) * 0.55) * Math.min(1, moveFactor * 1.6);
      const jumpKneeL = !characterMotionState.grounded ? 0.55 : 0;
      const jumpKneeR = !characterMotionState.grounded ? 0.35 : 0;
      const crouchKnee = characterMotionState.landingSquash * 0.35 + interactPulse * 0.28;

      const standLeftKnee = Math.min(1.25, leftSwingFlex + jumpKneeL + crouchKnee);
      const standRightKnee = Math.min(1.25, rightSwingFlex + jumpKneeR + crouchKnee);
      const sitKnee = Math.PI * 0.45; // Hangs shins neatly downward off bench/chair!

      leftKneeRef.current.rotation.x = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(standLeftKnee, sitKnee, sitBlend),
        0.12,
        sleepBlend,
      );
      rightKneeRef.current.rotation.x = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(standRightKnee, sitKnee, sitBlend),
        0.2,
        sleepBlend,
      );
    }

    const holdingBoat = Boolean(state.heldPaperBoatId) && sleepBlend < 0.35;

    // Articulated Arms + Elbows
    if (leftArmRef.current && rightArmRef.current) {
      const idleArm = Math.sin(t * 1.6) * 0.032;
      const standLeftX =
        (!characterMotionState.grounded
          ? -0.45
          : (-strideSin * 0.6 - armLag * 0.4) * swingAmp * (holdingBoat ? 0.25 : 0.78) +
            idleArm -
            stopForwardBob * 0.4) - (holdingBoat ? 0.34 : 0);
      const standRightX = !characterMotionState.grounded
        ? -0.45
        : (strideSin * 0.6 + armLag * 0.4) * swingAmp * 0.78 - idleArm - interactPulse * 0.95 - stopForwardBob * 0.4;
      const standLeftZ = !characterMotionState.grounded
        ? 0.26
        : 0.1 + moveFactor * 0.05;
      const standRightZ = !characterMotionState.grounded
        ? -0.26
        : -0.1 - moveFactor * 0.05 + interactPulse * 0.16;

      leftArmRef.current.rotation.x =
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(standLeftX, -0.28, sitBlend),
          -0.14 + sleepBreath,
          sleepBlend,
        ) -
        wakePulse * 1.25;
      rightArmRef.current.rotation.x =
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(standRightX, -0.28, sitBlend),
          -0.18 - sleepBreath,
          sleepBlend,
        ) -
        wakePulse * 1.25 -
        consumePulse * 1.08;
      leftArmRef.current.rotation.z = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(standLeftZ, 0.14, sitBlend),
        0.22,
        sleepBlend,
      );
      rightArmRef.current.rotation.z =
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(standRightZ, -0.14, sitBlend),
          -0.22,
          sleepBlend,
        ) -
        consumePulse * 0.14;
    }

    if (leftElbowRef.current && rightElbowRef.current) {
      const baseIdleBend = -0.16 - Math.sin(t * 1.6) * 0.03;
      const runElbowL = -0.22 - Math.min(1.1, moveFactor) * 0.45 - Math.max(0, -strideSin) * 0.22;
      const runElbowR =
        -0.22 -
        Math.min(1.1, moveFactor) * 0.45 -
        Math.max(0, strideSin) * 0.22 -
        interactPulse * 0.35;
      const standElbowL =
        THREE.MathUtils.lerp(baseIdleBend, runElbowL, Math.min(1, moveFactor)) -
        (holdingBoat ? 0.52 : 0);
      const standElbowR = THREE.MathUtils.lerp(baseIdleBend, runElbowR, Math.min(1, moveFactor));
      const sitElbow = -0.58; // Forearms rest gracefully over lap

      leftElbowRef.current.rotation.x = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(standElbowL, sitElbow, sitBlend),
        -0.36,
        sleepBlend,
      );
      rightElbowRef.current.rotation.x =
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(standElbowR, sitElbow, sitBlend),
          -0.44,
          sleepBlend,
        ) -
        consumePulse * 0.92;
    }

    // Expressive Head, Blinking & Secondary Hair/Skirt Sway
    if (headGroupRef.current) {
      const lookIdle = Math.sin(t * 0.85) * 0.09 * (1 - Math.min(1, moveFactor));
      const sitLook = Math.sin(t * 0.55) * 0.14;
      headGroupRef.current.rotation.y =
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(lookIdle, sitLook, sitBlend),
          0.16,
          sleepBlend,
        ) +
        headLeadRef.current * (1 - sitBlend) * (1 - sleepBlend);

      const standHeadX =
        Math.sin(t * 2.1) * 0.024 - squashOffset * 0.55 + interactPulse * 0.16;
      headGroupRef.current.rotation.x =
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(standHeadX, 0.05, sitBlend),
          0.14,
          sleepBlend,
        ) -
        wakePulse * 0.12 +
        consumePulse * 0.14;
      headGroupRef.current.rotation.z =
        (Math.sin(t * 0.65) * 0.035 * (1 - Math.min(1, moveFactor)) +
          Math.sin(t * 0.9) * 0.03 * herbStrength +
          gaitShift.headCounterRoll) *
        (1 - sleepBlend);
      headGroupRef.current.position.y = 0.39 + gaitShift.headBob * 0.7;
    }

    const eyeCloseFactor = Math.max(sleepBlend, blinkAmount);
    if (leftEyeRef.current && rightEyeRef.current) {
      const eyeOpenScale = Math.max(0.28, 1 - eyeCloseFactor * 0.72);
      leftEyeRef.current.scale.y = eyeOpenScale;
      rightEyeRef.current.scale.y = eyeOpenScale;
      const gazeX = gazeRef.current.x * 0.006 * (1 - Math.min(1, moveFactor));
      const gazeY = gazeRef.current.y * 0.004 * (1 - Math.min(1, moveFactor));
      leftEyeRef.current.position.x = -0.05 + gazeX;
      rightEyeRef.current.position.x = 0.05 + gazeX;
      leftEyeRef.current.position.y = 0.132 + gazeY;
      rightEyeRef.current.position.y = 0.132 + gazeY;
    }
    if (leftEyelidRef.current && rightEyelidRef.current) {
      leftEyelidRef.current.visible = eyeCloseFactor > 0.12;
      rightEyelidRef.current.visible = eyeCloseFactor > 0.12;
      const lidScaleY = THREE.MathUtils.lerp(0.25, 1.05, eyeCloseFactor);
      leftEyelidRef.current.scale.set(1.18, lidScaleY, 0.72);
      rightEyelidRef.current.scale.set(1.18, lidScaleY, 0.72);
    }

    if (hairBunRef.current) {
      hairBunRef.current.rotation.x =
        (-strideBounce * 1.4 - Math.min(0.16, moveFactor * 0.08)) * (1 - sleepBlend);
      hairBunRef.current.rotation.z =
        hairLag * 0.09 * (1 - sitBlend) * (1 - sleepBlend);
    }

    if (hatGroupRef.current) {
      hatGroupRef.current.visible = sleepBlend < 0.45;
      hatGroupRef.current.rotation.x =
        -0.1 - Math.min(0.06, moveFactor * 0.04) + strideBounce * 0.6;
    }

    if (skirtMeshRef.current && underSkirtRef.current) {
      const standSkirtX = -Math.min(0.14, moveFactor * 0.065) - stopForwardBob * 0.25;
      const skirtSwayZ =
        -strideSin * 0.045 * Math.min(1, moveFactor) * (1 - sitBlend) * (1 - sleepBlend);
      // Sitzpose: Rock fällt vorn über die Oberschenkel (positive
      // X-Rotation senkt den vorderen Saum) und ruht hinten auf der
      // Sitzfläche. Die frühere negative Rotation hob den vorderen
      // Saum an und drückte den hinteren durch die Sitzfläche.
      // Zusätzlich rückt der Rock leicht vor und spreizt sich, wie
      // Stoff auf gespreizten Oberschenkeln.
      const skirtRotX = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(standSkirtX, SKIRT_SIT_ROT_X, sitBlend),
        0.04,
        sleepBlend,
      );
      const skirtForwardZ =
        SKIRT_SIT_FORWARD_Z * sitBlend * (1 - sleepBlend);
      const skirtFlare = THREE.MathUtils.lerp(
        1,
        SKIRT_SIT_FLARE,
        sitBlend * (1 - sleepBlend),
      );
      skirtMeshRef.current.rotation.x = skirtRotX;
      skirtMeshRef.current.rotation.z = skirtSwayZ;
      skirtMeshRef.current.position.z = skirtForwardZ;
      skirtMeshRef.current.scale.set(skirtFlare, 1, skirtFlare);
      underSkirtRef.current.rotation.x = skirtRotX * 0.94;
      underSkirtRef.current.rotation.z = skirtSwayZ * 1.15;
      underSkirtRef.current.position.z = skirtForwardZ * 0.9;
      underSkirtRef.current.scale.set(skirtFlare, 1, skirtFlare);
    }

    if (wateringCanRef.current) {
      wateringCanRef.current.visible =
        activeTool === 'water' && sleepBlend < 0.35;
      const canTilt = 0.28 - interactPulse * 0.65;
      wateringCanRef.current.rotation.x = canTilt;
      wateringCanRef.current.rotation.y = 0.18 + interactPulse * 0.15;
      wateringCanRef.current.position.y = -0.055 - interactPulse * 0.045;
      wateringCanRef.current.position.z = 0.075 + interactPulse * 0.055;
    }

    if (heldPaperBoatRef.current) {
      heldPaperBoatRef.current.visible = holdingBoat;
    }

    if (shadowRef.current) {
      const airHeight = Math.max(0, characterMotionState.y - groundY);
      shadowRef.current.position.y = groundY - characterMotionState.y + 0.018;
      const air = airborneContactShadow(airHeight);
      // Leicht elliptisch (Standfläche ist länger als breit).
      shadowRef.current.scale.set(air.scale, air.scale * 1.18, 1);
      materials.shadow.opacity =
        contactShadowOpacityRef.current *
        air.opacityFactor *
        (1 - sleepBlend * 0.78);
    }

    const isConsuming = characterMotionState.consumeTimer > 0 && sleepBlend < 0.35;
    if (consumeRollRef.current) {
      consumeRollRef.current.visible =
        isConsuming && characterMotionState.consumeMode === 'smoke';
    }
    if (consumeCookieRef.current) {
      consumeCookieRef.current.visible =
        isConsuming && characterMotionState.consumeMode === 'bake';
    }
    const wispRefs = [smokeWisp1Ref, smokeWisp2Ref, smokeWisp3Ref];
    for (let i = 0; i < wispRefs.length; i++) {
      const mesh = wispRefs[i].current;
      if (!mesh) continue;
      mesh.visible = isConsuming;
      if (isConsuming) {
        const phase = (consumeProgress * 2.4 + i * 0.33) % 1;
        mesh.position.set(
          Math.sin(phase * Math.PI * 2 + i) * 0.04,
          0.08 + phase * 0.32,
          0.15 + phase * 0.08,
        );
        const wispScale = 0.5 + phase * 1.15;
        mesh.scale.setScalar(wispScale);
      }
    }
    materials.herbWisp.opacity = isConsuming
      ? (characterMotionState.consumeMode === 'smoke' ? 0.42 : 0.3) * consumePulse
      : 0;

    if (herbAuraRef.current) {
      herbAuraRef.current.visible = herbStrength > 0.02;
      if (herbStrength > 0.02) {
        herbAuraRef.current.rotation.y = t * 0.32;
        herbAuraRef.current.position.y = 0.92 + Math.sin(t * 1.1) * 0.05;
        materials.herbAuraMote.opacity = herbStrength * 0.5;
      }
    }
  });

  return (
    <group
      ref={rootRef}
      position={[
        characterMotionState.x,
        characterMotionState.y,
        characterMotionState.z,
      ]}
      rotation={[0, characterMotionState.yaw, 0]}
    >
      {/* Weicher Kontaktschatten (Blob-Textur, kein harter Kreisrand) */}
      <mesh
        ref={shadowRef}
        position={[0, 0.018, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.shadow}
        renderOrder={1}
      >
        <planeGeometry args={[0.66, 0.66]} />
      </mesh>

      {/* Articulated character body (bottom pivot at 0) */}
      <group ref={bodyPivotRef}>
        {/* Left Leg (hip at y = 0.44, knee at -0.21, foot lands cleanly at y = 0) */}
        <group ref={leftLegRef} position={[-0.088, 0.44, 0]}>
          {/* Thigh */}
          <mesh position={[0, -0.105, 0]} material={materials.legging} castShadow receiveShadow>
            <capsuleGeometry args={[0.056, 0.125, 10, 18]} />
          </mesh>
          {/* Knee Joint + Lower Leg + Boot */}
          <group ref={leftKneeRef} position={[0, -0.21, 0]}>
            <mesh material={materials.legging} castShadow>
              <sphereGeometry args={[0.048, 10, 10]} />
            </mesh>
            <mesh position={[0, -0.09, 0]} material={materials.legging} castShadow receiveShadow>
              <capsuleGeometry args={[0.044, 0.11, 10, 18]} />
            </mesh>
            {/* Cozy Cream Sock Cuff */}
            <mesh position={[0, -0.155, 0]} material={materials.blouse}>
              <cylinderGeometry args={[0.048, 0.046, 0.036, 14]} />
            </mesh>
            {/* Sculpted Rounded Garden Boot */}
            <group position={[0, -0.195, 0.022]}>
              <mesh material={materials.leather} castShadow receiveShadow>
                <capsuleGeometry args={[0.048, 0.065, 8, 12]} />
              </mesh>
              <mesh
                position={[0, -0.01, 0.038]}
                rotation={[Math.PI / 2, 0, 0]}
                material={materials.leather}
                castShadow
                receiveShadow
              >
                <capsuleGeometry args={[0.044, 0.048, 8, 12]} />
              </mesh>
              <mesh position={[0, -0.027, 0.025]} geometry={geometries.bootSole} material={materials.bootSole} receiveShadow />
            </group>
          </group>
        </group>

        {/* Right Leg */}
        <group ref={rightLegRef} position={[0.088, 0.44, 0]}>
          <mesh position={[0, -0.105, 0]} material={materials.legging} castShadow receiveShadow>
            <capsuleGeometry args={[0.056, 0.125, 10, 18]} />
          </mesh>
          <group ref={rightKneeRef} position={[0, -0.21, 0]}>
            <mesh material={materials.legging} castShadow>
              <sphereGeometry args={[0.048, 10, 10]} />
            </mesh>
            <mesh position={[0, -0.09, 0]} material={materials.legging} castShadow receiveShadow>
              <capsuleGeometry args={[0.044, 0.11, 10, 18]} />
            </mesh>
            <mesh position={[0, -0.155, 0]} material={materials.blouse}>
              <cylinderGeometry args={[0.048, 0.046, 0.036, 14]} />
            </mesh>
            <group position={[0, -0.195, 0.022]}>
              <mesh material={materials.leather} castShadow receiveShadow>
                <capsuleGeometry args={[0.048, 0.065, 8, 12]} />
              </mesh>
              <mesh
                position={[0, -0.01, 0.038]}
                rotation={[Math.PI / 2, 0, 0]}
                material={materials.leather}
                castShadow
                receiveShadow
              >
                <capsuleGeometry args={[0.044, 0.048, 8, 12]} />
              </mesh>
              <mesh position={[0, -0.027, 0.025]} geometry={geometries.bootSole} material={materials.bootSole} receiveShadow />
            </group>
          </group>
        </group>

        {/* Flowing Two-Layer Linen Skirt & Sage Under-Hem */}
        <mesh
          ref={underSkirtRef}
          position={[0, 0.55, 0]}
          geometry={geometries.innerSkirt}
          material={materials.underHem}
          castShadow
          receiveShadow
        />
        <mesh
          ref={skirtMeshRef}
          position={[0, 0.57, 0]}
          geometry={geometries.outerSkirt}
          material={materials.skirtLinen}
          castShadow
          receiveShadow
        />

        {/* Upper Body Pivot at Waist (y = 0.62) for natural torso counter-twist & turn banking */}
        <group ref={upperBodyRef} position={[0, 0.62, 0]}>
          {/* Fitted Waist Sash / Leather Belt */}
          <mesh position={[0, 0.02, 0]} material={materials.leather} castShadow>
            <cylinderGeometry args={[0.136, 0.144, 0.048, 18]} />
          </mesh>
          <mesh position={[0, 0.02, 0.14]} material={materials.brass}>
            <boxGeometry args={[0.04, 0.034, 0.016]} />
          </mesh>

          {/* Warm Knit Cardigan / Sweater Torso */}
          <mesh position={[0, 0.16, 0]} geometry={geometries.torso} material={materials.knit} castShadow receiveShadow />
          {/* Soft Blouse Collar & Front Placket */}
          <mesh position={[0, 0.29, 0.015]} rotation={[0.14, 0, 0]} material={materials.blouse} castShadow>
            <cylinderGeometry args={[0.082, 0.108, 0.055, 16]} />
          </mesh>
          {[0.1, 0.17, 0.24].map((by, idx) => (
            <mesh key={idx} position={[0, by, 0.122]} material={materials.leather}>
              <sphereGeometry args={[0.011, 8, 8]} />
            </mesh>
          ))}

          {/* Crossbody Woven Satchel Strap & Side Garden Pouch */}
          <mesh position={[0.01, 0.16, 0]} rotation={[0, 0, -0.58]} material={materials.leather}>
            <torusGeometry args={[0.15, 0.012, 8, 22]} />
          </mesh>
          <group position={[0.155, 0.03, -0.01]} rotation={[0.06, 0, -0.1]}>
            <mesh geometry={geometries.satchel} material={materials.leather} castShadow receiveShadow />
            <mesh position={[0.036, 0.022, 0]} material={materials.brass}>
              <boxGeometry args={[0.012, 0.032, 0.032]} />
            </mesh>
          </group>

          {/* Left Arm (Shoulder + Upper Arm + Elbow + Forearm + Shaped Hand) */}
          <group ref={leftArmRef} position={[-0.178, 0.265, 0]}>
            <mesh material={materials.knit} castShadow>
              <sphereGeometry args={[0.05, 10, 10]} />
            </mesh>
            <mesh position={[0, -0.075, 0]} material={materials.knit} castShadow receiveShadow>
              <capsuleGeometry args={[0.04, 0.105, 10, 16]} />
            </mesh>
            <group ref={leftElbowRef} position={[0, -0.145, 0]}>
              <mesh material={materials.knit} castShadow>
                <sphereGeometry args={[0.036, 10, 8]} />
              </mesh>
              <mesh position={[0, -0.065, 0]} material={materials.knit} castShadow receiveShadow>
                <capsuleGeometry args={[0.034, 0.085, 10, 16]} />
              </mesh>
              {/* Soft Cream Sleeve Cuff */}
              <mesh position={[0, -0.115, 0]} material={materials.blouse}>
                <cylinderGeometry args={[0.038, 0.041, 0.028, 12]} />
              </mesh>
              {/* Delicate Hand with Palm, Fingers & Thumb */}
              <group position={[0, -0.148, 0.005]}>
                <mesh scale={[0.8, 1.0, 0.56]} material={materials.skin} castShadow>
                  <sphereGeometry args={[0.036, 12, 10]} />
                </mesh>
                {[-0.018, -0.006, 0.006, 0.018].map((fx, fi) => (
                  <mesh key={fi} position={[fx, -0.038, 0.006]} rotation={[0.18, 0, fx * 1.6]} material={materials.skin} castShadow>
                    <capsuleGeometry args={[0.0062, 0.02 - Math.abs(fi - 1.5) * 0.003, 4, 8]} />
                  </mesh>
                ))}
                <mesh position={[0.02, -0.008, 0.015]} rotation={[0.3, 0, -0.45]} material={materials.skin}>
                  <capsuleGeometry args={[0.009, 0.018, 4, 6]} />
                </mesh>

                {/* Cradled Folded Paper Boat when carried in hand */}
                <group
                  ref={heldPaperBoatRef}
                  position={[0.02, -0.028, 0.072]}
                  rotation={[0.78, 0.15, 0.08]}
                  scale={0.58}
                  visible={false}
                >
                  <mesh
                    geometry={geometries.paperBoat}
                    material={materials.heldPaperBoat}
                    castShadow
                  />
                </group>
              </group>
            </group>
          </group>

          {/* Right Arm */}
          <group ref={rightArmRef} position={[0.178, 0.265, 0]}>
            <mesh material={materials.knit} castShadow>
              <sphereGeometry args={[0.05, 10, 10]} />
            </mesh>
            <mesh position={[0, -0.075, 0]} material={materials.knit} castShadow receiveShadow>
              <capsuleGeometry args={[0.04, 0.105, 10, 16]} />
            </mesh>
            <group ref={rightElbowRef} position={[0, -0.145, 0]}>
              <mesh material={materials.knit} castShadow>
                <sphereGeometry args={[0.036, 10, 8]} />
              </mesh>
              <mesh position={[0, -0.065, 0]} material={materials.knit} castShadow receiveShadow>
                <capsuleGeometry args={[0.034, 0.085, 10, 16]} />
              </mesh>
              <mesh position={[0, -0.115, 0]} material={materials.blouse}>
                <cylinderGeometry args={[0.038, 0.041, 0.028, 12]} />
              </mesh>
              <group position={[0, -0.148, 0.005]}>
                <mesh scale={[0.8, 1.0, 0.56]} material={materials.skin} castShadow>
                  <sphereGeometry args={[0.036, 12, 10]} />
                </mesh>
                {[-0.018, -0.006, 0.006, 0.018].map((fx, fi) => (
                  <mesh key={fi} position={[fx, -0.038, 0.006]} rotation={[0.18, 0, fx * 1.6]} material={materials.skin} castShadow>
                    <capsuleGeometry args={[0.0062, 0.02 - Math.abs(fi - 1.5) * 0.003, 4, 8]} />
                  </mesh>
                ))}
                <mesh position={[-0.02, -0.008, 0.015]} rotation={[0.3, 0, 0.45]} material={materials.skin}>
                  <capsuleGeometry args={[0.009, 0.018, 4, 6]} />
                </mesh>

                {/* Cozy Vintage Watering Can */}
                <group
                  ref={wateringCanRef}
                  position={[0.015, -0.06, 0.08]}
                  rotation={[0.3, 0.2, 0]}
                  visible={activeTool === 'water'}
                >
                  {/* Can Body */}
                  <mesh material={materials.wateringCan} castShadow>
                    <cylinderGeometry args={[0.042, 0.048, 0.082, 14]} />
                  </mesh>
                  {/* Spout */}
                  <mesh
                    position={[0, 0.02, 0.055]}
                    rotation={[-0.65, 0, 0]}
                    material={materials.wateringCan}
                    castShadow
                  >
                    <cylinderGeometry args={[0.009, 0.015, 0.085, 10]} />
                  </mesh>
                  {/* Brass Rosette Rose / Nozzle */}
                  <mesh
                    position={[0, 0.052, 0.088]}
                    rotation={[-0.65, 0, 0]}
                    material={materials.brassNozzle}
                  >
                    <cylinderGeometry args={[0.018, 0.012, 0.015, 12]} />
                  </mesh>
                  {/* Arched Top Handle */}
                  <mesh
                    position={[0, 0.055, -0.01]}
                    rotation={[0, 0, Math.PI / 2]}
                    material={materials.wateringCan}
                  >
                    <torusGeometry args={[0.038, 0.006, 6, 14, Math.PI]} />
                  </mesh>
                  {/* Sparkling Water stream when pouring */}
                  {characterMotionState.interactionTimer > 0 && (
                    <group position={[0, 0.062, 0.096]}>
                      <mesh rotation={[0.42, 0, 0]} material={materials.waterStream}>
                        <cylinderGeometry args={[0.004, 0.014, 0.22, 6]} />
                      </mesh>
                    </group>
                  )}
                </group>

                {/* Hand-held Herbal Roll / Pipe during consume animation */}
                <group
                  ref={consumeRollRef}
                  position={[-0.01, -0.025, 0.038]}
                  rotation={[0.5, 0, -0.2]}
                  visible={false}
                >
                  <mesh material={materials.herbRoll} castShadow>
                    <cylinderGeometry args={[0.0055, 0.0075, 0.068, 8]} />
                  </mesh>
                  <mesh position={[0, 0.036, 0]} material={materials.herbEmber}>
                    <sphereGeometry args={[0.0065, 8, 8]} />
                  </mesh>
                </group>

                {/* Hand-held Warm Baked Cookie during consume animation */}
                <group
                  ref={consumeCookieRef}
                  position={[-0.008, -0.022, 0.032]}
                  rotation={[0.35, 0.2, 0]}
                  visible={false}
                >
                  <mesh material={materials.herbCookie}>
                    <cylinderGeometry args={[0.026, 0.026, 0.012, 12]} />
                  </mesh>
                  <mesh position={[0.008, 0.006, 0.006]} material={materials.hairDark}>
                    <sphereGeometry args={[0.005, 6, 6]} />
                  </mesh>
                  <mesh position={[-0.009, 0.006, -0.005]} material={materials.hairDark}>
                    <sphereGeometry args={[0.0045, 6, 6]} />
                  </mesh>
                </group>
              </group>
            </group>
          </group>

          {/* Head, Expressive Face, Layered Hair & Woven Garden Sunhat */}
          <group ref={headGroupRef} position={[0, 0.39, 0]}>
            {/* Slender Neck */}
            <mesh position={[0, -0.005, 0]} material={materials.skin}>
              <cylinderGeometry args={[0.048, 0.058, 0.095, 14]} />
            </mesh>

            {/* Sculpted Head & Gentle Jaw/Chin Taper */}
            <mesh position={[0, 0.128, 0]} geometry={geometries.head} material={materials.skin} castShadow />

            {/* Ears */}
            {[-1, 1].map((side) => (
              <mesh
                key={`ear-${side}`}
                position={[side * 0.132, 0.122, -0.006]}
                scale={[0.45, 0.85, 0.65]}
                material={materials.skin}
              >
                <sphereGeometry args={[0.034, 10, 8]} />
              </mesh>
            ))}

            {/* Soft Nose */}
            <mesh position={[0, 0.114, 0.137]} scale={[0.85, 1.1, 0.9]} material={materials.skin}>
              <sphereGeometry args={[0.016, 10, 8]} />
            </mesh>

            {/* Gentle Rosy Cheek Blushes */}
            {[-1, 1].map((side) => (
              <mesh
                key={`cheek-${side}`}
                position={[side * 0.072, 0.096, 0.112]}
                rotation={[0, side * 0.42, 0]}
                scale={[1.25, 0.75, 0.4]}
                material={materials.cheekBlush}
              >
                <sphereGeometry args={[0.022, 10, 8]} />
              </mesh>
            ))}

            {/* Warm Subtle Smile */}
            <mesh position={[0, 0.072, 0.128]} rotation={[0.15, 0, Math.PI * 1.11]}>
              <torusGeometry args={[0.018, 0.004, 6, 14, Math.PI * 0.78]} />
              <meshStandardMaterial color="#b96d62" roughness={0.65} />
            </mesh>

            {/* Expressive Multi-Part Eyes (Sclera, Forest-Hazel Iris, Pupil, Catchlight & Blink Lid) */}
            <group ref={leftEyeRef} position={[-0.05, 0.132, 0.118]} rotation={[0, -0.14, 0]}>
              <mesh scale={[1.15, 0.95, 0.55]}>
                <sphereGeometry args={[0.021, 12, 10]} />
                <meshStandardMaterial color="#f2ead9" roughness={0.25} />
              </mesh>
              <mesh position={[0, 0, 0.008]} scale={[1, 1, 0.5]}>
                <sphereGeometry args={[0.014, 18, 14]} />
                <meshPhysicalMaterial color="#557554" roughness={0.18} clearcoat={0.8} />
              </mesh>
              <mesh position={[0, 0, 0.0135]}>
                <torusGeometry args={[0.0132, 0.0018, 6, 22]} />
                <meshStandardMaterial color="#2e4429" roughness={0.35} />
              </mesh>
              <mesh position={[0, 0.016, 0.01]} rotation={[0.4, 0, 0]} scale={[1.15, 0.28, 0.5]}>
                <sphereGeometry args={[0.019, 14, 8]} />
                <meshStandardMaterial color="#4c3023" roughness={0.75} />
              </mesh>
              <mesh position={[0, 0, 0.0115]} scale={[1, 1, 0.45]}>
                <sphereGeometry args={[0.0085, 10, 8]} />
                <meshStandardMaterial color="#231c19" roughness={0.18} />
              </mesh>
              <mesh position={[0.0048, 0.0055, 0.014]}>
                <sphereGeometry args={[0.0032, 6, 6]} />
                <meshBasicMaterial color="#fff4e0" />
              </mesh>
            </group>
            <mesh
              ref={leftEyelidRef}
              position={[-0.05, 0.133, 0.122]}
              rotation={[0, -0.14, 0]}
              scale={[1.18, 1.0, 0.72]}
              material={materials.skin}
              visible={false}
            >
              <sphereGeometry args={[0.022, 12, 10]} />
            </mesh>

            <group ref={rightEyeRef} position={[0.05, 0.132, 0.118]} rotation={[0, 0.14, 0]}>
              <mesh scale={[1.15, 0.95, 0.55]}>
                <sphereGeometry args={[0.021, 12, 10]} />
                <meshStandardMaterial color="#f2ead9" roughness={0.25} />
              </mesh>
              <mesh position={[0, 0, 0.008]} scale={[1, 1, 0.5]}>
                <sphereGeometry args={[0.014, 18, 14]} />
                <meshPhysicalMaterial color="#557554" roughness={0.18} clearcoat={0.8} />
              </mesh>
              <mesh position={[0, 0, 0.0135]}>
                <torusGeometry args={[0.0132, 0.0018, 6, 22]} />
                <meshStandardMaterial color="#2e4429" roughness={0.35} />
              </mesh>
              <mesh position={[0, 0.016, 0.01]} rotation={[0.4, 0, 0]} scale={[1.15, 0.28, 0.5]}>
                <sphereGeometry args={[0.019, 14, 8]} />
                <meshStandardMaterial color="#4c3023" roughness={0.75} />
              </mesh>
              <mesh position={[0, 0, 0.0115]} scale={[1, 1, 0.45]}>
                <sphereGeometry args={[0.0085, 10, 8]} />
                <meshStandardMaterial color="#231c19" roughness={0.18} />
              </mesh>
              <mesh position={[0.0048, 0.0055, 0.014]}>
                <sphereGeometry args={[0.0032, 6, 6]} />
                <meshBasicMaterial color="#fff4e0" />
              </mesh>
            </group>
            <mesh
              ref={rightEyelidRef}
              position={[0.05, 0.133, 0.122]}
              rotation={[0, 0.14, 0]}
              scale={[1.18, 1.0, 0.72]}
              material={materials.skin}
              visible={false}
            >
              <sphereGeometry args={[0.022, 12, 10]} />
            </mesh>

            {/* Soft Arched Horizontal Eyebrows */}
            <mesh position={[-0.052, 0.164, 0.124]} rotation={[0, -0.14, Math.PI / 2 - 0.14]} material={materials.hairDark}>
              <capsuleGeometry args={[0.0045, 0.022, 4, 6]} />
            </mesh>
            <mesh position={[0.052, 0.164, 0.124]} rotation={[0, 0.14, Math.PI / 2 + 0.14]} material={materials.hairDark}>
              <capsuleGeometry args={[0.0045, 0.022, 4, 6]} />
            </mesh>

            {/* Layered Chestnut Hairstyle: Crown, Swept Fringe, Side Framing Locks & Braided Bun */}
            <mesh position={[0, 0.158, -0.022]} scale={[1.02, 1.02, 1.05]} material={materials.hair} castShadow>
              <sphereGeometry args={[0.146, 30, 22]} />
            </mesh>
            {/* Side-swept bangs */}
            <mesh position={[-0.06, 0.2, 0.085]} rotation={[0.35, -0.3, 0.55]} scale={[1.25, 0.72, 0.8]} material={materials.hair} castShadow>
              <sphereGeometry args={[0.068, 12, 10]} />
            </mesh>
            <mesh position={[0.06, 0.2, 0.085]} rotation={[0.35, 0.3, -0.55]} scale={[1.25, 0.72, 0.8]} material={materials.hair} castShadow>
              <sphereGeometry args={[0.068, 12, 10]} />
            </mesh>
            {/* Soft face-framing side curls */}
            {[-1, 1].map((side) => (
              <mesh
                key={`lock-${side}`}
                position={[side * 0.118, 0.095, 0.042]}
                rotation={[0.15, 0, side * -0.14]}
                material={materials.hair}
                castShadow
              >
                <capsuleGeometry args={[0.032, 0.11, 6, 10]} />
              </mesh>
            ))}

            <mesh geometry={geometries.hairStrandL} material={materials.hair} castShadow />
            <mesh geometry={geometries.hairStrandR} material={materials.hair} castShadow />
            {/* Back Hair Bun with Sage Hair Ribbon */}
            <group ref={hairBunRef} position={[0, 0.095, -0.15]}>
              <mesh material={materials.hairDark} castShadow>
                <sphereGeometry args={[0.072, 14, 12]} />
              </mesh>
              <mesh position={[0, 0.01, -0.02]} rotation={[0.2, 0, 0]} material={materials.hair} castShadow>
                <torusGeometry args={[0.056, 0.022, 8, 16]} />
              </mesh>
              {/* Ribbon tie & trailing tails */}
              <mesh position={[0, 0.042, 0.02]} material={materials.sageRibbon}>
                <sphereGeometry args={[0.018, 8, 8]} />
              </mesh>
              <mesh position={[-0.02, -0.03, -0.02]} rotation={[0.25, 0, -0.18]} material={materials.sageRibbon}>
                <boxGeometry args={[0.016, 0.09, 0.008]} />
              </mesh>
              <mesh position={[0.02, -0.03, -0.02]} rotation={[0.25, 0, 0.18]} material={materials.sageRibbon}>
                <boxGeometry args={[0.016, 0.09, 0.008]} />
              </mesh>
            </group>

            {/* Woven Wavy Straw Garden Hat with Ribbon & Daisy Accent (hidden when sleeping) */}
            <group ref={hatGroupRef} position={[0, 0.22, -0.01]} rotation={[-0.1, 0, 0]}>
              <mesh geometry={geometries.hatBrim} material={materials.straw} castShadow receiveShadow />
              <mesh position={[0, 0.058, 0]} material={materials.straw} castShadow>
                <cylinderGeometry args={[0.132, 0.156, 0.105, 22]} />
              </mesh>
              <mesh position={[0, 0.108, 0]} scale={[1, 0.28, 1]} material={materials.straw} castShadow>
                <sphereGeometry args={[0.132, 18, 10]} />
              </mesh>
              <mesh position={[0, 0.026, 0]} material={materials.sageRibbon}>
                <cylinderGeometry args={[0.157, 0.16, 0.03, 22]} />
              </mesh>
              {/* Tiny Meadow Daisy tucked into the hat ribbon */}
              <group position={[-0.155, 0.042, 0.045]} rotation={[0.2, -0.8, 0.25]}>
                {[0, 1, 2, 3, 4, 5].map((i) => {
                  const ang = (i / 6) * Math.PI * 2;
                  return (
                    <mesh
                      key={`hat-petal-${i}`}
                      position={[Math.cos(ang) * 0.017, Math.sin(ang) * 0.017, 0]}
                      scale={[1, 0.65, 0.5]}
                    >
                      <sphereGeometry args={[0.011, 6, 6]} />
                      <meshStandardMaterial color="#fff9eb" roughness={0.6} />
                    </mesh>
                  );
                })}
                <mesh position={[0, 0, 0.004]}>
                  <sphereGeometry args={[0.009, 8, 8]} />
                  <meshStandardMaterial color="#ebc053" roughness={0.5} />
                </mesh>
              </group>
            </group>
            {/* Rising aromatic wisps / sparkles when enjoying herbal items */}
            <mesh ref={smokeWisp1Ref} position={[0, 0.09, 0.15]} material={materials.herbWisp} visible={false}>
              <sphereGeometry args={[0.018, 8, 8]} />
            </mesh>
            <mesh ref={smokeWisp2Ref} position={[0.02, 0.14, 0.17]} material={materials.herbWisp} visible={false}>
              <sphereGeometry args={[0.024, 8, 8]} />
            </mesh>
            <mesh ref={smokeWisp3Ref} position={[-0.02, 0.2, 0.18]} material={materials.herbWisp} visible={false}>
              <sphereGeometry args={[0.03, 8, 8]} />
            </mesh>
          </group>
        </group>
      </group>

      {/* Subtle orbiting light motes during relaxed herbal effect */}
      <group ref={herbAuraRef} position={[0, 0.92, 0]} visible={false}>
        {[0, 1, 2, 3, 4, 5].map((idx) => {
          const ang = (idx / 6) * Math.PI * 2;
          return (
            <mesh
              key={`herb-mote-${idx}`}
              position={[
                Math.cos(ang) * 0.42,
                Math.sin(ang * 2) * 0.22,
                Math.sin(ang) * 0.42,
              ]}
              material={materials.herbAuraMote}
            >
              <sphereGeometry args={[0.014, 6, 6]} />
            </mesh>
          );
        })}
      </group>
    </group>
  );
}
