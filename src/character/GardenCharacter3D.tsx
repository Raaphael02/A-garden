/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo, useRef } from 'react';
import { StaticBatch } from '../world/StaticBatch';
import { STATIC_BATCH_ROOT_NAME } from '../world/staticBatch';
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
import {
  creatureRepeatForSize,
  creatureSurfaceProps,
} from '../world/creatureTextures';
import { resolveCharacterWorldCollision } from '../world/worldCollision';
import {
  SIT_BODY_PIVOT_Y,
  SKIRT_SIT_FLARE,
  SKIRT_SIT_FORWARD_Z,
  SKIRT_SIT_ROT_X,
} from '../world/placementGeometry';
import {
  createGaitWeightShift,
  getBlinkFactor,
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
import {
  HEAD_GROUP_Y,
  HEAD_SCALE,
  HIP_Y,
  SHIN_LEN,
  SIT_PIVOT_COMPENSATION,
  THIGH_LEN,
  WAIST_Y,
  createLegPose,
  createPelvisPose,
  createSitLegPose,
  crouchLegPose,
  easeBlend,
  gaitParamsForSpeed,
  sampleLegPose,
  samplePelvisPose,
  sitLegPose,
} from './characterGait';
import {
  FACE,
  FOREARM_LENGTH,
  UPPER_ARM_LENGTH,
  createBlouseFrontGeometry,
  createBootCuffGeometry,
  createBootSoleGeometry,
  createBootUpperGeometry,
  createBrowGeometry,
  createButtonGeometry,
  createCalfGeometry,
  createCardiganPlacketGeometry,
  createCheekBlushGeometry,
  createCollarGeometry,
  createCookieGeometry,
  createCorneaDomeGeometry,
  createEarGeometry,
  createEyeScleraGeometry,
  createEyelidGeometry,
  createFingerGeometry,
  createForearmSleeveGeometry,
  createFringeLockGeometry,
  createHairBunBraidGeometry,
  createHairBunGeometry,
  createHairCapGeometry,
  createHairStrandGeometry,
  createHatBandGeometry,
  createHatBrimGeometry,
  createHatCrownGeometry,
  createHeadGeometry,
  createIrisGeometry,
  createLipGeometry,
  createLowerEyelashGeometry,
  createMouthLineGeometry,
  createNeckGeometry,
  createNoseGeometry,
  createPalmGeometry,
  createPetalGeometry,
  createRibbonKnotGeometry,
  createRibbonLoopGeometry,
  createRibbonTailGeometry,
  createRoundedBoxGeometry,
  createSatchelStrapGeometry,
  createSkirtGeometry,
  createSkirtWaistbandGeometry,
  createSleeveCuffGeometry,
  createTaperedLimbGeometry,
  createTempleCurlGeometry,
  createTorsoGeometry,
  createUpperArmSleeveGeometry,
  createWristGeometry,
} from './characterGeometry';

/** Schulterhöhe relativ zum Oberkörper-Pivot. */
const SHOULDER_Y = 0.24;
/** Rockmitte im Stand (Saum ~0,41, über dem Knie, Bund unter Gürtel). */
const SKIRT_STAND_Y = 0.56;
/** Finger: Ansatz x, Länge, Spreizung (Zeige- bis Kleinfinger). */
const FINGER_SPECS = [
  { x: -0.0195, length: 0.044, spread: 0.07 },
  { x: -0.0065, length: 0.05, spread: 0.02 },
  { x: 0.0065, length: 0.047, spread: -0.02 },
  { x: 0.019, length: 0.037, spread: -0.08 },
] as const;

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
  const leftAnkleRef = useRef<THREE.Group>(null);
  const rightAnkleRef = useRef<THREE.Group>(null);
  const leftHandRef = useRef<THREE.Group>(null);
  const rightHandRef = useRef<THREE.Group>(null);
  const leftFingersRef = useRef<THREE.Group>(null);
  const rightFingersRef = useRef<THREE.Group>(null);
  const ribbonRef = useRef<THREE.Group>(null);
  const waterStreamRef = useRef<THREE.Group>(null);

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
  const portalCooldownUntilRef = useRef(0);
  const prevGaitPhaseRef = useRef(characterMotionState.gaitPhase);
  const footstepFootRef = useRef<'left' | 'right'>('left');
  const lockedPortalHintAtRef = useRef(0);
  const gaitShift = useMemo(() => createGaitWeightShift(), []);
  const armLagRef = useRef<FollowThroughState>({ value: 0, velocity: 0 });
  const hairLagRef = useRef<FollowThroughState>({ value: 0, velocity: 0 });
  const gazeRef = useRef<GazeOffset>({ x: 0, y: 0 });
  const skirtLagRef = useRef<FollowThroughState>({ value: 0, velocity: 0 });
  const accelLeanRef = useRef(0);
  const leanPrevSpeedRef = useRef(0);
  /** Sitzhöhe über dem Boden (für sitzhöhenabhängige Beinpose). */
  const sitSeatAboveRef = useRef(0.45);
  const legPoseL = useMemo(() => createLegPose(), []);
  const legPoseR = useMemo(() => createLegPose(), []);
  const pelvisPose = useMemo(() => createPelvisPose(), []);
  const crouchPose = useMemo(() => createLegPose(), []);
  const sitPose = useMemo(() => createSitLegPose(), []);

  const geometries = useMemo(() => {
    return {
      outerSkirt: createSkirtGeometry(0.128, 0.242, 0.3),
      innerSkirt: createSkirtGeometry(0.124, 0.228, 0.325, 9, 0.062),
      hatBrim: createHatBrimGeometry(),
      hatCrown: createHatCrownGeometry(),
      paperBoat: createOrigamiPaperBoatGeometry(),
      head: createHeadGeometry(),
      hairCap: createHairCapGeometry(),
      torso: createTorsoGeometry(),
      thigh: createTaperedLimbGeometry(THIGH_LEN, 0.064, 0.058, 0.045, 0.9),
      // Unterschenkel inkl. Knie als ein Loft (keine Kniekugel).
      calf: createCalfGeometry(SHIN_LEN),
      // Ärmel als durchgehende Lofts inkl. Schulterkappe bzw.
      // Ellbogenüberlappung (keine Schulter-/Ellbogenkugeln).
      upperArmL: createUpperArmSleeveGeometry(-1),
      upperArmR: createUpperArmSleeveGeometry(1),
      forearmL: createForearmSleeveGeometry(-1),
      forearmR: createForearmSleeveGeometry(1),
      sleeveCuff: createSleeveCuffGeometry(),
      neck: createNeckGeometry(),
      wrist: createWristGeometry(),
      eyeSclera: createEyeScleraGeometry(),
      iris: createIrisGeometry(),
      eyelid: createEyelidGeometry(),
      nose: createNoseGeometry(),
      lipUpper: createLipGeometry(true),
      lipLower: createLipGeometry(false),
      mouthLine: createMouthLineGeometry(),
      ear: createEarGeometry(),
      fringeL: createFringeLockGeometry(-1),
      fringeR: createFringeLockGeometry(1),
      hairBun: createHairBunGeometry(),
      hatBand: createHatBandGeometry(),
      petal: createPetalGeometry(),
      ribbonLoop: createRibbonLoopGeometry(),
      blouseFront: createBlouseFrontGeometry(),
      collar: createCollarGeometry(),
      skirtWaistband: createSkirtWaistbandGeometry(),
      palm: createPalmGeometry(),
      fingers: FINGER_SPECS.map((f) => createFingerGeometry(f.length, 0.0072)),
      thumb: createFingerGeometry(0.04, 0.0085),
      bootSole: createBootSoleGeometry(),
      bootUpper: createBootUpperGeometry(),
      bootCuff: createBootCuffGeometry(),
      placketL: createCardiganPlacketGeometry(-1),
      placketR: createCardiganPlacketGeometry(1),
      button: createButtonGeometry(),
      ribbonKnot: createRibbonKnotGeometry(),
      bunBraid1: createHairBunBraidGeometry(0.05, 0.014),
      bunBraid2: createHairBunBraidGeometry(0.046, 0.0125),
      templeCurlL: createTempleCurlGeometry(-1),
      templeCurlR: createTempleCurlGeometry(1),
      cornea: createCorneaDomeGeometry(),
      lowerLash: createLowerEyelashGeometry(),
      cheekBlush: createCheekBlushGeometry(),
      cookie: createCookieGeometry(),
      satchel: createRoundedBoxGeometry(0.075, 0.15, 0.16, 0.022),
      satchelFlap: createRoundedBoxGeometry(0.082, 0.072, 0.165, 0.02),
      buckle: createRoundedBoxGeometry(0.042, 0.036, 0.014, 0.006),
      satchelStrap: createSatchelStrapGeometry(),
      hairStrandL: createHairStrandGeometry(-1),
      hairStrandR: createHairStrandGeometry(1),
      hairStrand2L: createHairStrandGeometry(-1, 1),
      hairStrand2R: createHairStrandGeometry(1, 1),
      browL: createBrowGeometry(-1),
      browR: createBrowGeometry(1),
      ribbonTail: createRibbonTailGeometry(),
    };
  }, []);

  const faceTextures = useMemo(() => {
    const irisCanvas = document.createElement('canvas');
    irisCanvas.width = 128;
    irisCanvas.height = 128;
    const ictx = irisCanvas.getContext('2d');
    if (ictx) {
      const cx = 64;
      const cy = 64;
      const R = 60;
      ictx.fillStyle = '#243621';
      ictx.fillRect(0, 0, 128, 128);

      const baseGrad = ictx.createRadialGradient(cx, cy, 12, cx, cy, R);
      baseGrad.addColorStop(0, '#6a7f4a');
      baseGrad.addColorStop(0.38, '#54784d');
      baseGrad.addColorStop(0.76, '#395738');
      baseGrad.addColorStop(0.92, '#223520');
      baseGrad.addColorStop(1, '#1a2919');
      ictx.fillStyle = baseGrad;
      ictx.beginPath();
      ictx.arc(cx, cy, R, 0, Math.PI * 2);
      ictx.fill();

      // Radiale Iris-Fasern und warmer Hasel-Kranz um die Pupille
      for (let i = 0; i < 64; i++) {
        const ang = (i / 64) * Math.PI * 2;
        const innerR = 16 + (i % 3) * 2;
        const outerR = 51 - ((i * 7) % 6);
        ictx.strokeStyle =
          i % 2 === 0
            ? 'rgba(134, 169, 108, 0.34)'
            : 'rgba(42, 68, 42, 0.38)';
        ictx.lineWidth = i % 3 === 0 ? 2 : 1.2;
        ictx.beginPath();
        ictx.moveTo(cx + Math.cos(ang) * innerR, cy + Math.sin(ang) * innerR);
        ictx.lineTo(cx + Math.cos(ang) * outerR, cy + Math.sin(ang) * outerR);
        ictx.stroke();
      }

      const collarette = ictx.createRadialGradient(cx, cy, 14, cx, cy, 31);
      collarette.addColorStop(0, 'rgba(181, 139, 73, 0.52)');
      collarette.addColorStop(0.6, 'rgba(155, 118, 58, 0.25)');
      collarette.addColorStop(1, 'rgba(155, 118, 58, 0)');
      ictx.fillStyle = collarette;
      ictx.beginPath();
      ictx.arc(cx, cy, 31, 0, Math.PI * 2);
      ictx.fill();

      // Pupille
      const pupilGrad = ictx.createRadialGradient(cx, cy, 4, cx, cy, 19);
      pupilGrad.addColorStop(0, '#120e0c');
      pupilGrad.addColorStop(0.84, '#1b1512');
      pupilGrad.addColorStop(1, 'rgba(27, 21, 18, 0.05)');
      ictx.fillStyle = pupilGrad;
      ictx.beginPath();
      ictx.arc(cx, cy, 19, 0, Math.PI * 2);
      ictx.fill();

      // Sanfter Lidschatten oben für natürliche Augentiefe
      const lidShadow = ictx.createLinearGradient(0, 4, 0, 56);
      lidShadow.addColorStop(0, 'rgba(18, 14, 12, 0.45)');
      lidShadow.addColorStop(0.65, 'rgba(18, 14, 12, 0.14)');
      lidShadow.addColorStop(1, 'rgba(18, 14, 12, 0)');
      ictx.fillStyle = lidShadow;
      ictx.fillRect(0, 0, 128, 60);

      // Kein gebackener Catchlight: der transparente Cornea-Dome über der
      // Iris liefert den echten, blickabhängigen Lichtreflex.
    }
    const eyeIrisTexture = new THREE.CanvasTexture(irisCanvas);
    eyeIrisTexture.colorSpace = THREE.SRGBColorSpace;
    eyeIrisTexture.anisotropy = 4;

    const blushCanvas = document.createElement('canvas');
    blushCanvas.width = 64;
    blushCanvas.height = 64;
    const bctx = blushCanvas.getContext('2d');
    if (bctx) {
      const grad = bctx.createRadialGradient(32, 32, 2, 32, 32, 30);
      grad.addColorStop(0, 'rgba(226, 128, 122, 0.48)');
      grad.addColorStop(0.55, 'rgba(228, 140, 134, 0.22)');
      grad.addColorStop(1, 'rgba(228, 140, 134, 0)');
      bctx.fillStyle = grad;
      bctx.fillRect(0, 0, 64, 64);
    }
    const cheekBlushTexture = new THREE.CanvasTexture(blushCanvas);
    cheekBlushTexture.colorSpace = THREE.SRGBColorSpace;

    return { eyeIrisTexture, cheekBlushTexture };
  }, []);

  const materials = useMemo(() => {
    // Paket E: echte Kreaturen-Oberflächen statt Putz- („plaster“),
    // Fell- und Holz-Texturen. Repeats aus Körpermaßen abgeleitet
    // (creatureRepeatForSize), damit Maschen-/Web-/Strähnenmaßstab
    // absolut stimmt; Albedo ist neutrale Multiplikationskarte,
    // die Farbe trägt weiterhin `color`.
    const metalTex = getProceduralTextureSet('metal', 1, 1);
    const skinRep = creatureRepeatForSize('skin', 0.85, 0.3);
    const knitRep = creatureRepeatForSize('knit', 0.8, 0.43);
    const sleeveRep = creatureRepeatForSize('knit', 0.29, 0.26);
    const blouseRep = creatureRepeatForSize('cotton', 0.62, 0.36);
    const skirtRep = creatureRepeatForSize('linen', 1.16, 0.3);
    const leggingRep = creatureRepeatForSize('cotton', 0.36, 0.62);
    const leatherRep = creatureRepeatForSize('leather', 0.42, 0.28);
    const hairRep = creatureRepeatForSize('hair', 0.94, 0.3);
    const strawRep = creatureRepeatForSize('straw', 1.28, 0.32);

    const skin = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('skin', skinRep.repeatX, skinRep.repeatY),
      color: '#f4cfb6',
      // Leichte Lichtstreuung im Material statt Lack-Glanz:
      // wirkt wie Haut statt wie bemalter Kunststoff.
      thickness: 0.35,
      attenuationColor: new THREE.Color('#e8a58c'),
      attenuationDistance: 0.6,
      sheen: 0.18,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color('#ffd9c8'),
      clearcoat: 0.06,
      clearcoatRoughness: 0.8,
    });
    const cheekBlush = new THREE.MeshStandardMaterial({
      map: faceTextures.cheekBlushTexture,
      roughness: 0.9,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    // Strickjacke: echte V-Maschen (Normal/AO aus der Stricktextur),
    // Woll-Sheen statt glatter Fläche.
    const knit = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('knit', knitRep.repeatX, knitRep.repeatY),
      color: '#c97962',
      sheen: 0.55,
      sheenRoughness: 0.82,
      sheenColor: new THREE.Color('#f2b6a4'),
    });
    // Ärmel mit eigenem Repeat: gleicher Maschenmaßstab wie am Torso
    // statt zusammengestauchter Maschen am schmalen Arm.
    const knitSleeve = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('knit', sleeveRep.repeatX, sleeveRep.repeatY),
      color: '#c97962',
      sheen: 0.55,
      sheenRoughness: 0.82,
      sheenColor: new THREE.Color('#f2b6a4'),
    });
    const knitDark = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('knit', knitRep.repeatX, knitRep.repeatY),
      color: '#b26652',
      sheen: 0.5,
      sheenRoughness: 0.85,
      sheenColor: new THREE.Color('#e8a58f'),
    });
    // Bündchen/Bund/Hutband: eigener Repeat nach Umfang/Länge,
    // sonst wird das Muster auf den kleinen Teilen gestreckt.
    const cuffRep = creatureRepeatForSize('cotton', 0.19, 0.05);
    const cuff = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('cotton', cuffRep.repeatX, cuffRep.repeatY),
      color: '#f5efe2',
      sheen: 0.42,
      sheenRoughness: 0.75,
      sheenColor: new THREE.Color('#f7ecd9'),
    });
    const waistbandRep = creatureRepeatForSize('linen', 0.82, 0.07);
    const waistband = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps(
        'linen',
        waistbandRep.repeatX,
        waistbandRep.repeatY,
      ),
      color: '#eae0ca',
      sheen: 0.45,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color('#fff8eb'),
    });
    const hatBandRep = creatureRepeatForSize('cotton', 1.0, 0.05);
    const hatBand = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps(
        'cotton',
        hatBandRep.repeatX,
        hatBandRep.repeatY,
      ),
      color: '#5c8460',
      roughness: 0.78,
      sheen: 0.55,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color('#9ec4a2'),
      side: THREE.DoubleSide,
    });
    const blouse = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('cotton', blouseRep.repeatX, blouseRep.repeatY),
      color: '#f5efe2',
      sheen: 0.42,
      sheenRoughness: 0.75,
      sheenColor: new THREE.Color('#f7ecd9'),
    });
    // Rock: Leinwandbindung mit Slubs; helle Albedo-Multiplikation
    // hält die Webstruktur im Sonnenlicht statt auszubrennen.
    const skirtLinen = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('linen', skirtRep.repeatX, skirtRep.repeatY),
      color: '#eae0ca',
      sheen: 0.45,
      sheenRoughness: 0.8,
      sheenColor: new THREE.Color('#fff8eb'),
      side: THREE.DoubleSide,
    });
    const underHem = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('linen', skirtRep.repeatX, skirtRep.repeatY),
      color: '#739478',
      sheen: 0.35,
      sheenColor: new THREE.Color('#aac8ad'),
      side: THREE.DoubleSide,
    });
    const legging = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('cotton', leggingRep.repeatX, leggingRep.repeatY),
      color: '#4b6355',
      sheen: 0.24,
      sheenColor: new THREE.Color('#779683'),
    });
    // Leder (Stiefel, Gürtel, Tasche, Riemen): Narbenkorn + Falten,
    // polierte Kuppen glänzen über die Roughness-Map.
    const leather = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('leather', leatherRep.repeatX, leatherRep.repeatY),
      color: '#6b4734',
      clearcoat: 0.22,
      clearcoatRoughness: 0.55,
      sheen: 0.2,
      sheenColor: new THREE.Color('#a97c5f'),
    });
    const leatherDark = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('leather', leatherRep.repeatX, leatherRep.repeatY),
      color: '#54382a',
      clearcoat: 0.16,
      clearcoatRoughness: 0.6,
    });
    const skinShadow = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('skin', 3, 2),
      color: '#dfa98d',
      sheen: 0.15,
      sheenColor: new THREE.Color('#f0c4ac'),
    });
    const lip = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('skin', 2, 1),
      color: '#c98a7c',
      roughness: 0.65,
      clearcoat: 0.35,
      clearcoatRoughness: 0.5,
      sheen: 0.3,
      sheenColor: new THREE.Color('#e8a294'),
    });
    const lipLine = new THREE.MeshStandardMaterial({
      color: '#9d5a50',
      roughness: 0.6,
    });
    const sclera = new THREE.MeshPhysicalMaterial({
      color: '#f4ecdc',
      roughness: 0.22,
      clearcoat: 0.7,
      clearcoatRoughness: 0.25,
    });
    const iris = new THREE.MeshPhysicalMaterial({
      map: faceTextures.eyeIrisTexture,
      color: '#ffffff',
      roughness: 0.22,
      clearcoat: 0.65,
      clearcoatRoughness: 0.16,
      iridescence: 0.14,
      iridescenceIOR: 1.32,
    });
    const cornea = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: 0.03,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      envMapIntensity: 1.45,
    });
    const lash = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('hair', 2, 1),
      color: '#3d2a20',
      sheen: 0.3,
      sheenColor: new THREE.Color('#6b4c38'),
    });
    const petal = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('cotton', 1, 1),
      color: '#fff9eb',
      sheen: 0.5,
      sheenColor: new THREE.Color('#fff3d9'),
      side: THREE.DoubleSide,
    });
    const petalCenter = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('cotton', 1, 1),
      color: '#ebc053',
      sheen: 0.35,
    });
    const bootSole = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('leather', 2, 1),
      color: '#422c21',
      roughness: 1.25,
    });
    // Haare: Strähnenbündel mit Glanzkämmen + Anisotropie statt Fell.
    const hair = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('hair', hairRep.repeatX, hairRep.repeatY),
      color: '#5a3b2c',
      sheen: 0.45,
      sheenRoughness: 0.6,
      sheenColor: new THREE.Color('#9a725b'),
      anisotropy: 0.55,
    });
    const hairDark = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('hair', hairRep.repeatX, hairRep.repeatY),
      color: '#4c3023',
      sheen: 0.38,
      sheenColor: new THREE.Color('#84604c'),
      anisotropy: 0.45,
    });
    // Strohhut: geflochtene Bänder statt Holzmaserung.
    const straw = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('straw', strawRep.repeatX, strawRep.repeatY),
      color: '#e8cd96',
      sheen: 0.3,
      sheenColor: new THREE.Color('#f7e3b4'),
      side: THREE.DoubleSide,
    });
    const sageRibbon = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('cotton', 3, 1),
      color: '#5c8460',
      roughness: 0.78,
      sheen: 0.55,
      sheenRoughness: 0.55,
      sheenColor: new THREE.Color('#9ec4a2'),
      side: THREE.DoubleSide,
    });
    const brass = new THREE.MeshStandardMaterial({
      color: '#d6ae5f',
      normalMap: metalTex.normalMap,
      normalScale: new THREE.Vector2(0.12, 0.12),
      roughness: 0.3,
      metalness: 0.76,
    });
    const wateringCan = new THREE.MeshStandardMaterial({
      color: '#527763',
      normalMap: metalTex.normalMap,
      normalScale: new THREE.Vector2(0.14, 0.14),
      roughness: 0.42,
      metalness: 0.22,
    });
    const brassNozzle = new THREE.MeshStandardMaterial({
      color: '#d6ae5f',
      normalMap: metalTex.normalMap,
      normalScale: new THREE.Vector2(0.12, 0.12),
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
    const herbRoll = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('cotton', 2, 1),
      color: '#f2e8cf',
    });
    const herbEmber = new THREE.MeshStandardMaterial({
      color: '#e57b42',
      emissive: '#ff8a3d',
      emissiveIntensity: 1.3,
      roughness: 0.5,
    });
    const herbCookie = new THREE.MeshPhysicalMaterial({
      ...creatureSurfaceProps('egg', 2, 2),
      color: '#c98e4b',
      roughness: 1.2,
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
      ...creatureSurfaceProps('cotton', 2, 2),
      color: '#f6efe0',
      vertexColors: true,
      sheen: 0.24,
      sheenColor: new THREE.Color('#fff9ef'),
      side: THREE.DoubleSide,
    });

    return {
      skin,
      skinShadow,
      cheekBlush,
      lip,
      lipLine,
      sclera,
      iris,
      cornea,
      lash,
      petal,
      petalCenter,
      knit,
      knitSleeve,
      knitDark,
      cuff,
      waistband,
      hatBand,
      blouse,
      skirtLinen,
      underHem,
      legging,
      leather,
      leatherDark,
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
  }, [faceTextures]);

  useEffect(() => {
    const spec = heldPaperBoatId ? getPaperBoatSpec(heldPaperBoatId) : undefined;
    materials.heldPaperBoat.color.set(spec?.tintColor ?? '#f6efe0');
  }, [heldPaperBoatId, materials]);

  useEffect(() => {
    return () => {
      (
        Object.values(geometries) as Array<
          THREE.BufferGeometry | THREE.BufferGeometry[]
        >
      ).forEach((g) => {
        if (Array.isArray(g)) g.forEach((item) => item.dispose());
        else g.dispose();
      });
      Object.values(materials).forEach((m) => m.dispose());
      Object.values(faceTextures).forEach((tex) => tex.dispose());
    };
  }, [faceTextures, geometries, materials]);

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
      // Sitzhöhe über dem tatsächlichen Boden ableiten (Sitzpunkt
      // liegt 0,105 m unter der Sitzfläche, placementGeometry),
      // damit niedrige Sitze die Füße auf den Boden stellen statt
      // sie darunter zu drücken. Schatten gehört auf den Boden,
      // nicht auf Sitzhöhe.
      const poseTerrainY = getAreaHeight(
        state.currentArea,
        characterMotionState.targetPoseX,
        characterMotionState.targetPoseZ,
      );
      const poseGroundY =
        state.currentArea === 'first-meadow'
          ? getFirstMeadowSurfaceHeight(
              characterMotionState.targetPoseX,
              characterMotionState.targetPoseZ,
              poseTerrainY,
              state.gardenHouseFloor,
            )
          : getExpandedAreaWalkSurfaceHeight(
              state.currentArea,
              characterMotionState.targetPoseX,
              characterMotionState.targetPoseZ,
              poseTerrainY,
              characterMotionState.targetPoseY,
            );
      sitSeatAboveRef.current = THREE.MathUtils.clamp(
        characterMotionState.targetPoseY + 0.105 - poseGroundY,
        0,
        0.85,
      );
      groundY =
        characterMotionState.pose === 'sit'
          ? poseGroundY
          : characterMotionState.y;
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
        characterMotionState,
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
        const cadence = gaitParamsForSpeed(hSpeed).cadence;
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

    // Blinzeln inkl. gelegentlichem Doppelblinzeln (microMotion).
    const blinkAmount =
      characterMotionState.pose === 'sleep' ? 0 : getBlinkFactor(t, 4242);

    // Smootherstep: Posenübergänge laufen weich an UND aus
    // (reines Dampen hat maximale Geschwindigkeit am Anfang = Pop).
    const sitBlend = easeBlend(characterMotionState.sitBlend);
    const sleepBlend = easeBlend(characterMotionState.sleepBlend);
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
    const gaitParams = gaitParamsForSpeed(hSpeed);
    const strideSin = Math.sin(gait);
    const grounded = characterMotionState.grounded;
    const airborne = grounded ? 0 : 1;
    // Ruhe-Blend: Beim Anhalten kehren die Beine weich in die
    // Neutralstellung zurück, statt in Schrittstellung einzufrieren
    // und dann seitlich zu rutschen.
    const idleWeight =
      grounded && characterMotionState.pose === 'stand'
        ? THREE.MathUtils.clamp(1 - hSpeed / 0.55, 0, 1)
        : 0;
    const gaitWeight = (1 - idleWeight) * (1 - sitBlend) * (1 - sleepBlend);
    const sleepBreath = Math.sin(t * 1.45) * 0.011;
    const breathPhase = Math.sin(t * 2.1);
    const stopForwardBob = stopImpulseRef.current * 0.12;

    // Beschleunigungs-Neigung: Anlaufen lehnt vor, Abbremsen zurück.
    const accelRaw =
      delta > 0.0001
        ? THREE.MathUtils.clamp(
            (hSpeed - leanPrevSpeedRef.current) / delta,
            -6,
            6,
          )
        : 0;
    leanPrevSpeedRef.current = hSpeed;
    accelLeanRef.current = THREE.MathUtils.damp(
      accelLeanRef.current,
      accelRaw * 0.016,
      7,
      delta,
    );

    sampleGaitWeightShift(gait, gaitParams.intensity * gaitWeight, gaitShift);
    sampleLegPose(gait, 1, gaitParams, legPoseL);
    sampleLegPose(gait, -1, gaitParams, legPoseR);
    samplePelvisPose(gait, gaitParams, pelvisPose);
    // Hocke (Landung/Interaktion): Becken senkt sich, Füße bleiben
    // per IK flach am Boden (früher sank der ganze Pivot inkl. Füße).
    const crouchDip =
      characterMotionState.landingSquash * 0.034 +
      interactPulse * 0.042 * idleWeight +
      stopImpulseRef.current * 0.012;
    crouchLegPose(crouchDip, crouchPose);
    const crouchWeight = THREE.MathUtils.clamp(crouchDip / 0.04, 0, 1);
    // Anteil der Hocke, der per Bein-IK kompensiert wird (im Lauf
    // federt der Gang einen Teil selbst ab).
    const crouchApply = idleWeight + (1 - idleWeight) * 0.45;
    sitLegPose(sitSeatAboveRef.current, sitPose);

    const armLag = stepFollowThrough(
      armLagRef.current, strideSin * gaitWeight, 42, 8, delta,
    );
    const hairLag = stepFollowThrough(
      hairLagRef.current, strideSin * gaitWeight, 30, 6.5, delta,
    );
    const skirtLag = stepFollowThrough(
      skirtLagRef.current, strideSin * gaitWeight, 22, 5.2, delta,
    );
    sampleGazeOffset(t, 4242, gazeRef.current);

    if (bodyPivotRef.current) {
      // Stand: nur Beckenabsenkung im Gang + Hocke. Atmung bewegt
      // ausschließlich den Oberkörper (früher hoben/senkten sich die
      // Füße mit der Atmung und dem Bounce über/unter den Boden).
      const standY = -pelvisPose.dip * gaitWeight - crouchDip * crouchApply;
      const sitY =
        SIT_BODY_PIVOT_Y - SIT_PIVOT_COMPENSATION + Math.sin(t * 1.9) * 0.004;
      let posY = THREE.MathUtils.lerp(standY, sitY, sitBlend);
      posY = THREE.MathUtils.lerp(posY, 0.1 + sleepBreath * 0.4, sleepBlend);
      bodyPivotRef.current.position.y = posY;
      // Hüftverlagerung zur Standbeinseite + ruhiges Gewichtsverlagern
      // im Stand (langsam, asymmetrisch, ohne Fußbewegung).
      const idleSway = Math.sin(t * 0.34) * 0.009 * idleWeight;
      bodyPivotRef.current.position.x =
        (pelvisPose.swayX * gaitWeight + idleSway) *
        (1 - sitBlend) *
        (1 - sleepBlend);
      bodyPivotRef.current.rotation.y =
        pelvisPose.yaw * gaitWeight * (1 - sitBlend) * (1 - sleepBlend);
      bodyPivotRef.current.position.z = THREE.MathUtils.lerp(0, 0.12, sleepBlend);
      // Interaktions-Beugung gehört in den Oberkörper, nicht in den
      // Pivot (der kippte sonst Beine/Füße mit).
      let rotX = THREE.MathUtils.lerp(0, -0.05, sitBlend);
      rotX = THREE.MathUtils.lerp(rotX, -Math.PI / 2, sleepBlend);
      bodyPivotRef.current.rotation.x = rotX;
      bodyPivotRef.current.rotation.z =
        (pelvisPose.roll * gaitWeight +
          turnBankRef.current +
          Math.sin(t * 0.34 + 0.6) * 0.012 * idleWeight) *
        (1 - sitBlend) *
        (1 - sleepBlend);
    }

    if (upperBodyRef.current) {
      const standPitch =
        (grounded
          ? Math.min(0.17, moveFactor * 0.095) +
            accelLeanRef.current +
            stopForwardBob +
            interactPulse * 0.34
          : THREE.MathUtils.clamp(-characterMotionState.vy * 0.026, -0.13, 0.15)) +
        breathPhase * 0.013 * idleWeight;
      const sitPitch = -0.04 + Math.sin(t * 1.9) * 0.012;
      upperBodyRef.current.rotation.x = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(standPitch, sitPitch, sitBlend),
        0.02 + sleepBreath * 0.5,
        sleepBlend,
      );
      upperBodyRef.current.rotation.y =
        (pelvisPose.shoulderYaw * gaitWeight +
          Math.sin(t * 0.42) * 0.03 * idleWeight) *
        (1 - sitBlend) *
        (1 - sleepBlend);
      upperBodyRef.current.rotation.z =
        (turnBankRef.current * 0.85 -
          pelvisPose.roll * 0.5 * gaitWeight +
          Math.sin(t * 0.8) * 0.022 * herbStrength) *
        (1 - sitBlend) *
        (1 - sleepBlend);
      // Atmung: Brustkorb weitet sich, Schultern heben sich minimal.
      const breathe =
        breathPhase * (0.011 * idleWeight + 0.005 * sitBlend) +
        sleepBreath * 0.7 * sleepBlend;
      upperBodyRef.current.scale.set(
        1 + breathe * 0.7,
        1 + breathe * 0.35,
        1 + breathe,
      );
      upperBodyRef.current.position.y =
        WAIST_Y + breathe * 0.35 - crouchDip * 0.25;
    }

    // Beine: Gangpose -> Hocke -> Sitz/Schlaf, jeweils weich geblendet.
    const legTargets = [
      { pose: legPoseL, hip: leftLegRef, knee: leftKneeRef, ankle: leftAnkleRef, side: -1 },
      { pose: legPoseR, hip: rightLegRef, knee: rightKneeRef, ankle: rightAnkleRef, side: 1 },
    ];
    for (const leg of legTargets) {
      if (!leg.hip.current || !leg.knee.current || !leg.ankle.current) continue;
      // Sprung: Beine gestaffelt nach hinten gestreckt, Zehen gestreckt.
      const jumpHip = leg.side < 0 ? -0.34 : 0.22;
      const jumpKnee = leg.side < 0 ? 0.5 : 0.32;
      let hip = THREE.MathUtils.lerp(
        leg.pose.hip * gaitWeight + crouchPose.hip * crouchWeight * crouchApply,
        jumpHip,
        airborne,
      );
      let knee = THREE.MathUtils.lerp(
        leg.pose.knee * gaitWeight +
          crouchPose.knee * crouchWeight * crouchApply +
          // Stand: ein Knie minimal weich (Gewichtsverlagerung).
          (leg.side < 0 ? 0.035 + Math.sin(t * 0.34) * 0.02 : 0.02) *
            idleWeight,
        jumpKnee,
        airborne,
      );
      let ankle = THREE.MathUtils.lerp(
        leg.pose.ankle * gaitWeight +
          crouchPose.ankle * crouchWeight * crouchApply,
        0.42,
        airborne,
      );
      // Sitzen: Beinpose aus Sitzhöhe; baumelnde Beine schwingen
      // sanft gegenphasig, Füße auf dem Boden bleiben ruhig.
      const dangleSwing =
        Math.sin(t * 1.7 + (leg.side < 0 ? 0 : Math.PI)) *
        0.09 *
        sitPose.dangling;
      hip = THREE.MathUtils.lerp(hip, sitPose.hip + dangleSwing * 0.35, sitBlend);
      knee = THREE.MathUtils.lerp(knee, sitPose.knee + dangleSwing, sitBlend);
      ankle = THREE.MathUtils.lerp(
        ankle,
        sitPose.ankle + dangleSwing * 0.5,
        sitBlend,
      );
      hip = THREE.MathUtils.lerp(hip, leg.side < 0 ? 0.14 : 0.07, sleepBlend);
      knee = THREE.MathUtils.lerp(knee, leg.side < 0 ? 0.12 : 0.19, sleepBlend);
      ankle = THREE.MathUtils.lerp(ankle, 0.38, sleepBlend);
      leg.hip.current.rotation.x = hip;
      leg.knee.current.rotation.x = knee;
      leg.ankle.current.rotation.x = ankle;
      // Füße leicht auswärts gedreht, im Sitz etwas weiter geöffnet.
      leg.hip.current.rotation.z =
        leg.side * (0.035 + sitBlend * 0.05) * (1 - sleepBlend);
    }

    const holdingBoat = Boolean(state.heldPaperBoatId) && sleepBlend < 0.35;

    // Arme: gegenphasig zu den Beinen, mit Nachlauf (Follow-Through),
    // Ellbogenbeugung wächst mit Tempo; Ruhepose asymmetrisch.
    if (leftArmRef.current && rightArmRef.current) {
      const idleArmL = Math.sin(t * 1.35) * 0.028 * idleWeight;
      const idleArmR = Math.sin(t * 1.35 + 1.1) * 0.024 * idleWeight;
      const standLeftX =
        (legPoseR.hip * 0.72 - armLag * 0.16) * (holdingBoat ? 0.3 : 1) *
          Math.min(1, gaitWeight + 0.001) +
        idleArmL -
        stopForwardBob * 0.35 -
        (holdingBoat ? 0.36 : 0);
      const standRightX =
        (legPoseL.hip * 0.72 + armLag * 0.16) *
          Math.min(1, gaitWeight + 0.001) +
        idleArmR -
        interactPulse * 0.92 -
        stopForwardBob * 0.35;
      const standLeftZ = 0.085 + moveFactor * 0.045 + airborne * 0.34;
      const standRightZ = -0.085 - moveFactor * 0.045 - airborne * 0.34 +
        interactPulse * 0.14;
      const jumpArmX = -0.55;
      leftArmRef.current.rotation.x =
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(
            THREE.MathUtils.lerp(standLeftX, jumpArmX, airborne),
            -0.3,
            sitBlend,
          ),
          -0.14 + sleepBreath,
          sleepBlend,
        ) -
        wakePulse * 1.25;
      rightArmRef.current.rotation.x =
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(
            THREE.MathUtils.lerp(standRightX, jumpArmX, airborne),
            -0.3,
            sitBlend,
          ),
          -0.18 - sleepBreath,
          sleepBlend,
        ) -
        wakePulse * 1.25 -
        consumePulse * 1.08;
      leftArmRef.current.rotation.z = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(standLeftZ, 0.15, sitBlend),
        0.22,
        sleepBlend,
      );
      rightArmRef.current.rotation.z =
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(standRightZ, -0.15, sitBlend),
          -0.22,
          sleepBlend,
        ) -
        consumePulse * 0.14;
      // Schultern heben sich mit der Atmung, senken sich im Lauf leicht.
      const shoulderLift =
        breathPhase * 0.004 * idleWeight - moveFactor * 0.006;
      leftArmRef.current.position.y = SHOULDER_Y + shoulderLift;
      rightArmRef.current.position.y = SHOULDER_Y + shoulderLift;
    }

    if (leftElbowRef.current && rightElbowRef.current) {
      const runBend = -0.24 - gaitParams.intensity * 0.52;
      const standElbowL =
        THREE.MathUtils.lerp(-0.17, runBend, gaitWeight) -
        Math.max(0, -strideSin) * 0.16 * gaitWeight -
        (holdingBoat ? 0.5 : 0);
      const standElbowR =
        THREE.MathUtils.lerp(-0.2, runBend, gaitWeight) -
        Math.max(0, strideSin) * 0.16 * gaitWeight -
        interactPulse * 0.32;
      leftElbowRef.current.rotation.x = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(standElbowL, -0.6, sitBlend),
        -0.36,
        sleepBlend,
      );
      rightElbowRef.current.rotation.x =
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(standElbowR, -0.6, sitBlend),
          -0.44,
          sleepBlend,
        ) -
        consumePulse * 0.92;
    }

    // Hände: Handgelenk-Nachlauf + Fingerkrümmung je nach Tätigkeit
    // (ruhend leicht gekrümmt, greifend stärker, im Schlaf entspannt).
    const fingerCurl =
      0.22 +
      interactPulse * 0.38 +
      (holdingBoat ? 0.34 : 0) +
      sitBlend * 0.08 -
      sleepBlend * 0.14 +
      airborne * 0.18;
    if (leftFingersRef.current) leftFingersRef.current.rotation.x = fingerCurl;
    if (rightFingersRef.current) {
      rightFingersRef.current.rotation.x =
        fingerCurl + consumePulse * 0.3;
    }
    if (leftHandRef.current) {
      leftHandRef.current.rotation.x = -0.12 - armLag * 0.14 * gaitWeight;
    }
    if (rightHandRef.current) {
      rightHandRef.current.rotation.x =
        -0.12 + armLag * 0.14 * gaitWeight - interactPulse * 0.2;
    }

    // Kopf: Blickführung, Dreh-Vorlauf, Stabilisierung gegen
    // Beckenroll/Bob (Blick bleibt ruhig, statt mitzuwippen).
    if (headGroupRef.current) {
      const lookIdle = Math.sin(t * 0.62) * 0.11 * idleWeight +
        Math.sin(t * 0.23 + 1.7) * 0.06 * idleWeight;
      const sitLook = Math.sin(t * 0.5) * 0.15;
      headGroupRef.current.rotation.y =
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(lookIdle, sitLook, sitBlend),
          0.16,
          sleepBlend,
        ) +
        headLeadRef.current * (1 - sitBlend) * (1 - sleepBlend);
      const standHeadX =
        breathPhase * 0.02 * idleWeight -
        accelLeanRef.current * 0.55 +
        interactPulse * 0.14 +
        pelvisPose.dip * gaitWeight * 1.1;
      headGroupRef.current.rotation.x =
        THREE.MathUtils.lerp(
          THREE.MathUtils.lerp(standHeadX, 0.05, sitBlend),
          0.14,
          sleepBlend,
        ) -
        wakePulse * 0.12 +
        consumePulse * 0.14;
      headGroupRef.current.rotation.z =
        (Math.sin(t * 0.58) * 0.032 * idleWeight +
          Math.sin(t * 0.9) * 0.03 * herbStrength +
          gaitShift.headCounterRoll -
          turnBankRef.current * 0.45) *
        (1 - sleepBlend);
      headGroupRef.current.position.y =
        HEAD_GROUP_Y + gaitShift.headBob * 0.6 - crouchDip * 0.1;
    }

    const eyeCloseFactor = Math.max(sleepBlend, blinkAmount);
    if (leftEyeRef.current && rightEyeRef.current) {
      const eyeOpenScale = Math.max(0.07, 1 - eyeCloseFactor * 0.93);
      leftEyeRef.current.scale.y = eyeOpenScale;
      rightEyeRef.current.scale.y = eyeOpenScale;
      const gazeWeight = idleWeight * 0.9 + sitBlend * 0.7;
      // Blickamplitude auf die kleinere, natürliche Iris abgestimmt
      // (vorher wanderte das ganze Kugelauge um 7 mm).
      const gazeX = gazeRef.current.x * 0.0034 * gazeWeight;
      const gazeY = gazeRef.current.y * 0.0022 * gazeWeight;
      leftEyeRef.current.position.x = -FACE.eyeX + gazeX;
      rightEyeRef.current.position.x = FACE.eyeX + gazeX;
      leftEyeRef.current.position.y = FACE.eyeY + gazeY;
      rightEyeRef.current.position.y = FACE.eyeY + gazeY;
    }
    if (leftEyelidRef.current && rightEyelidRef.current) {
      // Lider senken sich über das Auge statt per Sichtbarkeit zu
      // poppen; Skalierung folgt dem Schließfaktor.
      const lidVisible = eyeCloseFactor > 0.04;
      leftEyelidRef.current.visible = lidVisible;
      rightEyelidRef.current.visible = lidVisible;
      const lidY = FACE.eyeY + 0.015 - eyeCloseFactor * 0.014;
      const lidScaleY = THREE.MathUtils.lerp(0.35, 1.05, eyeCloseFactor);
      leftEyelidRef.current.position.y = lidY;
      rightEyelidRef.current.position.y = lidY;
      leftEyelidRef.current.scale.set(1, lidScaleY, 1);
      rightEyelidRef.current.scale.set(1, lidScaleY, 1);
    }

    if (hairBunRef.current) {
      hairBunRef.current.rotation.x =
        (-pelvisPose.dip * gaitWeight * 2.2 -
          Math.min(0.15, moveFactor * 0.07) -
          accelLeanRef.current * 1.4) *
        (1 - sleepBlend);
      hairBunRef.current.rotation.z =
        hairLag * 0.1 * (1 - sitBlend) * (1 - sleepBlend);
    }
    if (ribbonRef.current) {
      ribbonRef.current.rotation.x =
        Math.sin(t * 2.3) * 0.05 * idleWeight -
        moveFactor * 0.22 +
        hairLag * 0.12;
      ribbonRef.current.rotation.z = hairLag * 0.16 * (1 - sleepBlend);
    }

    if (hatGroupRef.current) {
      hatGroupRef.current.visible = sleepBlend < 0.45;
      hatGroupRef.current.rotation.x =
        -0.1 -
        Math.min(0.07, moveFactor * 0.045) +
        pelvisPose.dip * gaitWeight * 1.5 -
        accelLeanRef.current * 0.8;
      hatGroupRef.current.rotation.z = hairLag * 0.035 * (1 - sleepBlend);
      hatGroupRef.current.position.y =
        0.22 + Math.abs(strideSin) * 0.004 * gaitWeight;
    }

    if (skirtMeshRef.current && underSkirtRef.current) {
      // Rock: Fahrtwind drückt den Saum nach hinten, Schwungphase
      // lässt ihn mit Feder-Nachlauf seitlich schwingen; im Sitz
      // fällt er vorn über die Oberschenkel (siehe placementGeometry).
      const standSkirtX =
        Math.min(0.16, moveFactor * 0.085) +
        stopForwardBob * 0.3 -
        airborne * 0.1;
      const skirtSwayZ = -skirtLag * 0.055 * (1 - sitBlend) * (1 - sleepBlend);
      const skirtRotX = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(standSkirtX, SKIRT_SIT_ROT_X, sitBlend),
        0.04,
        sleepBlend,
      );
      const skirtForwardZ = SKIRT_SIT_FORWARD_Z * sitBlend * (1 - sleepBlend);
      const skirtFlare = THREE.MathUtils.lerp(
        1 + airborne * 0.1 + moveFactor * 0.03,
        SKIRT_SIT_FLARE,
        sitBlend * (1 - sleepBlend),
      );
      // Sitzhöhe des Rocks bleibt wie vor der Skelett-Anpassung
      // (Pivot senkt sich kompensiert, Rock hebt sich lokal an).
      const skirtY = THREE.MathUtils.lerp(
        SKIRT_STAND_Y,
        SKIRT_STAND_Y + SIT_PIVOT_COMPENSATION,
        sitBlend,
      );
      skirtMeshRef.current.rotation.x = skirtRotX;
      skirtMeshRef.current.rotation.z = skirtSwayZ;
      skirtMeshRef.current.position.set(0, skirtY, skirtForwardZ);
      skirtMeshRef.current.scale.set(skirtFlare, 1, skirtFlare);
      underSkirtRef.current.rotation.x = skirtRotX * 0.94;
      underSkirtRef.current.rotation.z = skirtSwayZ * 1.18;
      underSkirtRef.current.position.set(
        0,
        skirtY - 0.018,
        skirtForwardZ * 0.9,
      );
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
    if (waterStreamRef.current) {
      waterStreamRef.current.visible =
        activeTool === 'water' &&
        characterMotionState.interactionTimer > 0 &&
        sleepBlend < 0.35;
    }

    if (heldPaperBoatRef.current) {
      heldPaperBoatRef.current.visible = holdingBoat;
    }

    if (shadowRef.current) {
      const airHeight = Math.max(0, characterMotionState.y - groundY);
      shadowRef.current.position.y = groundY - characterMotionState.y + 0.018;
      const air = airborneContactShadow(airHeight);
      // Elliptisch und posenabhängig: im Schlaf länglich unter dem
      // liegenden Körper, im Sitz kompakter unter Sitz+Beinen.
      const shadowLen = THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(1.18, 1.45, sitBlend),
        2.6,
        sleepBlend,
      );
      const shadowWidth = THREE.MathUtils.lerp(1, 0.82, sleepBlend);
      shadowRef.current.scale.set(
        air.scale * shadowWidth,
        air.scale * shadowLen,
        1,
      );
      shadowRef.current.position.z = THREE.MathUtils.lerp(
        sitBlend * 0.1,
        -0.42,
        sleepBlend,
      );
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
      ref={rootRef} name={STATIC_BATCH_ROOT_NAME}
      position={[
        characterMotionState.x,
        characterMotionState.y,
        characterMotionState.z,
      ]}
      rotation={[0, characterMotionState.yaw, 0]}
    >
      <StaticBatch batchKey={`${currentArea}|${activeTool}|${heldPaperBoatId}`}>
      {/* Weicher Kontaktschatten (Blob-Textur, kein harter Kreisrand) */}
      <mesh
        ref={shadowRef} name={STATIC_BATCH_ROOT_NAME}
        position={[0, 0.018, 0]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={materials.shadow}
        renderOrder={1}
      >
        <planeGeometry args={[0.66, 0.66]} />
      </mesh>

      {/* Körper-Pivot am Boden (y=0 = Sohlenunterkante im Stand) */}
      <group ref={bodyPivotRef} name={STATIC_BATCH_ROOT_NAME}>
        {([-1, 1] as const).map((side) => (
          <group
            key={`leg-${side}`}
            ref={side < 0 ? leftLegRef : rightLegRef} name={STATIC_BATCH_ROOT_NAME}
            position={[side * 0.086, HIP_Y, 0]}
          >
            {/* Oberschenkel: verjüngtes Profil statt Kapsel */}
            <mesh geometry={geometries.thigh} material={materials.legging} castShadow receiveShadow />
            <group
              ref={side < 0 ? leftKneeRef : rightKneeRef} name={STATIC_BATCH_ROOT_NAME}
              position={[0, -THIGH_LEN, 0]}
            >
              {/* Knie + Wade als ein Loft (Kniescheibe/Wadenbauch
                  in der Geometrie, keine separate Kniekugel) */}
              <mesh geometry={geometries.calf} material={materials.legging} castShadow receiveShadow />
              {/* Sockenbund mit Rippenringen über dem Stiefelschaft */}
              <mesh position={[0, -0.132, 0]} material={materials.blouse} castShadow>
                <cylinderGeometry args={[0.04, 0.042, 0.042, 20]} />
              </mesh>
              {[0, 1, 2].map((i) => (
                <mesh
                  key={`sock-rib-${i}`}
                  position={[0, -0.118 - i * 0.013, 0]}
                  rotation={[Math.PI / 2, 0, 0]}
                  material={materials.blouse}
                >
                  <torusGeometry args={[0.0415, 0.0028, 6, 24]} />
                </mesh>
              ))}
              {/* Fußgelenk: Stiefel bleibt in der Standphase flach.
                  Schaft/Fuß sind so gebaut, dass nichts unter die
                  Sohlenunterkante ragt (früher -4,5 cm). */}
              <group
                ref={side < 0 ? leftAnkleRef : rightAnkleRef} name={STATIC_BATCH_ROOT_NAME}
                position={[0, -SHIN_LEN, 0]}
              >
                {/* Durchgehender Lederstiefel-Oberschuh (Schaft + Spann + Zehen-/Fersenkappe) */}
                <mesh geometry={geometries.bootUpper} material={materials.leather} castShadow receiveShadow />
                <mesh position={[0, 0.094, -0.004]} geometry={geometries.bootCuff} material={materials.leatherDark} castShadow />
                {/* Sohle mit Zehenfeder; Unterkante exakt bei -ANKLE_Y */}
                <mesh position={[0, -0.0265, 0.026]} geometry={geometries.bootSole} material={materials.bootSole} castShadow receiveShadow />
                {/* Schnürsenkel-Kreuzung am Schaft */}
                {[0, 1, 2].map((i) => (
                  <mesh
                    key={`lace-${i}`}
                    position={[0, 0.028 + i * 0.024, 0.04 - i * 0.002]}
                    rotation={[0.25, 0, i % 2 === 0 ? 0.5 : -0.5]}
                    material={materials.leatherDark}
                  >
                    <capsuleGeometry args={[0.0035, 0.038, 4, 8]} />
                  </mesh>
                ))}
              </group>
            </group>
          </group>
        ))}

        {/* Zweilagiger Leinenrock mit Faltenwurf + Saumborte */}
        <mesh
          ref={underSkirtRef} name={STATIC_BATCH_ROOT_NAME}
          position={[0, SKIRT_STAND_Y - 0.018, 0]}
          geometry={geometries.innerSkirt}
          material={materials.underHem}
          castShadow
          receiveShadow
        />
        <mesh
          ref={skirtMeshRef} name={STATIC_BATCH_ROOT_NAME}
          position={[0, SKIRT_STAND_Y, 0]}
          geometry={geometries.outerSkirt}
          material={materials.skirtLinen}
          castShadow
          receiveShadow
        />

        {/* Oberkörper-Pivot an der Taille */}
        <group ref={upperBodyRef} name={STATIC_BATCH_ROOT_NAME} position={[0, WAIST_Y, 0]}>
          {/* Rockbund + Gürtel mit gerundeter Schnalle */}
          <mesh position={[0, 0.052, 0]} geometry={geometries.skirtWaistband} material={materials.waistband} castShadow />
          <mesh position={[0, 0.018, 0]} scale={[1.05, 1, 0.88]} material={materials.leather} castShadow>
            <cylinderGeometry args={[0.133, 0.14, 0.046, 28]} />
          </mesh>
          <mesh position={[0, 0.018, 0.124]} geometry={geometries.buckle} material={materials.brass} castShadow />
          <mesh position={[0, 0.018, 0.13]} material={materials.leatherDark}>
            <boxGeometry args={[0.026, 0.02, 0.006]} />
          </mesh>

          {/* Strickjacke: modellierter Torso, offene Vorderkanten,
              Bluseneinsatz, Schalkragen, Saumbündchen, Knöpfe */}
          <mesh position={[0, 0.15, 0]} geometry={geometries.torso} material={materials.knit} castShadow receiveShadow />
          <mesh position={[0, 0.148, 0.094]} geometry={geometries.blouseFront} material={materials.blouse} castShadow />
          <mesh geometry={geometries.placketL} material={materials.knitDark} castShadow />
          <mesh geometry={geometries.placketR} material={materials.knitDark} castShadow />
          <mesh position={[0, 0.045, 0]} scale={[1.05, 1, 0.87]} material={materials.knitDark} castShadow>
            <cylinderGeometry args={[0.128, 0.134, 0.045, 28]} />
          </mesh>
          {[0, 1, 2].map((i) => (
            <mesh
              key={`hem-rib-${i}`}
              position={[0, 0.032 + i * 0.014, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              scale={[1.05, 0.87, 1]}
              material={materials.knitDark}
            >
              <torusGeometry args={[0.131, 0.0026, 6, 36]} />
            </mesh>
          ))}
          <mesh position={[0, 0.312, 0.006]} rotation={[0.14, 0, 0]} geometry={geometries.collar} material={materials.blouse} castShadow />
          {/* Knopf-z je Höhe auf die Leistenfront abgestimmt (Front bei
              y=0,092/0,158/0,222 ≈ z 0,120/0,127/0,119): Knopfrückseite
              (z-0,002) sitzt ~0,5 mm in der Leiste, die Front steht vor.
              Einheitlich z=0,121 versenkte den mittleren Knopf komplett. */}
          {(
            [
              [0.092, 0.122],
              [0.158, 0.1285],
              [0.222, 0.121],
            ] as const
          ).map(([by, bz], idx) => (
            <group key={`button-${idx}`} position={[0.052, by, bz]} rotation={[-0.08, 0.22, 0]}>
              <mesh geometry={geometries.button} material={materials.leatherDark} castShadow />
              <mesh position={[0, 0, 0.003]} rotation={[0, 0, 0.78]} material={materials.blouse}>
                <boxGeometry args={[0.0046, 0.0014, 0.0012]} />
              </mesh>
              <mesh position={[0, 0, 0.003]} rotation={[0, 0, -0.78]} material={materials.blouse}>
                <boxGeometry args={[0.0046, 0.0014, 0.0012]} />
              </mesh>
            </group>
          ))}

          {/* Umhängetasche: Riemen folgt der Torsoform, Klappe+Schnalle */}
          <mesh geometry={geometries.satchelStrap} material={materials.leather} castShadow />
          <group position={[0.158, -0.015, 0.01]} rotation={[0.04, -0.12, -0.08]}>
            <mesh geometry={geometries.satchel} material={materials.leather} castShadow receiveShadow />
            <mesh position={[0.004, 0.045, 0]} geometry={geometries.satchelFlap} material={materials.leatherDark} castShadow />
            <mesh position={[0.04, 0.01, 0]} geometry={geometries.buckle} scale={0.72} material={materials.brass} castShadow />
            {/* Zierstiche an der Klappenkante */}
            {[-0.05, -0.025, 0, 0.025, 0.05].map((sz, i) => (
              <mesh key={`stitch-${i}`} position={[0.037, 0.028, sz]} rotation={[0, 0, Math.PI / 2]} material={materials.blouse}>
                <capsuleGeometry args={[0.0018, 0.008, 3, 6]} />
              </mesh>
            ))}
          </group>

          {([-1, 1] as const).map((side) => (
            <group
              key={`arm-${side}`}
              ref={side < 0 ? leftArmRef : rightArmRef} name={STATIC_BATCH_ROOT_NAME}
              position={[side * 0.172, SHOULDER_Y, 0]}
            >
              {/* Durchgehender Ärmel: Schulterkappe ist Teil der
                  Geometrie und läuft medial in den geweiteten
                  Torso (keine abgesetzte Schulterkugel). */}
              <mesh
                geometry={side < 0 ? geometries.upperArmL : geometries.upperArmR}
                material={materials.knitSleeve}
                castShadow
                receiveShadow
              />
              <group
                ref={side < 0 ? leftElbowRef : rightElbowRef} name={STATIC_BATCH_ROOT_NAME}
                position={[0, -UPPER_ARM_LENGTH, 0]}
              >
                {/* Unterarm überlappt im Ellbogen; Beugung zeigt
                    eine Stoff-Falte statt einer Ellbogenkugel. */}
                <mesh
                  geometry={side < 0 ? geometries.forearmL : geometries.forearmR}
                  material={materials.knitSleeve}
                  castShadow
                  receiveShadow
                />
                {/* Geripptes Ärmelbündchen als Fortsetzung des
                    Unterarms (kein Zylinder + Torus-Ringe) */}
                <mesh geometry={geometries.sleeveCuff} material={materials.cuff} castShadow />
                {/* Hand: Handgelenk, geformte Handfläche, verjüngte
                    Finger mit Krümmungs-Gruppe, Daumen innen */}
                <group
                  ref={side < 0 ? leftHandRef : rightHandRef} name={STATIC_BATCH_ROOT_NAME}
                  position={[0, -(FOREARM_LENGTH + 0.007), 0.004]}
                >
                  <mesh position={[0, 0.01, 0]} geometry={geometries.wrist} material={materials.skin} castShadow />
                  <mesh position={[0, -0.026, 0.002]} geometry={geometries.palm} material={materials.skin} castShadow />
                  <group
                    ref={side < 0 ? leftFingersRef : rightFingersRef} name={STATIC_BATCH_ROOT_NAME}
                    position={[0, -0.052, 0.006]}
                  >
                    {FINGER_SPECS.map((finger, fi) => (
                      <mesh
                        key={`finger-${fi}`}
                        position={[side < 0 ? -finger.x : finger.x, 0, 0.002]}
                        rotation={[0, 0, side < 0 ? -finger.spread : finger.spread]}
                        geometry={geometries.fingers[fi]}
                        material={materials.skin}
                        castShadow
                      />
                    ))}
                  </group>
                  <mesh
                    position={[side * -0.026, -0.032, 0.014]}
                    rotation={[0.35, 0, side * 0.62]}
                    geometry={geometries.thumb}
                    material={materials.skin}
                    castShadow
                  />
                  {side < 0 ? (
                    <group
                      ref={heldPaperBoatRef} name={STATIC_BATCH_ROOT_NAME}
                      position={[0.02, -0.055, 0.07]}
                      rotation={[0.78, 0.15, 0.08]}
                      scale={0.58}
                      visible={false}
                    >
                      <mesh geometry={geometries.paperBoat} material={materials.heldPaperBoat} castShadow />
                    </group>
                  ) : (
                    <>
                      <group
                        ref={wateringCanRef} name={STATIC_BATCH_ROOT_NAME}
                        position={[0.015, -0.085, 0.08]}
                        rotation={[0.3, 0.2, 0]}
                        visible={activeTool === 'water'}
                      >
                        <mesh material={materials.wateringCan} castShadow>
                          <cylinderGeometry args={[0.042, 0.048, 0.082, 20]} />
                        </mesh>
                        <mesh position={[0, 0.038, 0]} rotation={[Math.PI / 2, 0, 0]} material={materials.brassNozzle}>
                          <torusGeometry args={[0.043, 0.004, 8, 24]} />
                        </mesh>
                        <mesh position={[0, 0.02, 0.055]} rotation={[-0.65, 0, 0]} material={materials.wateringCan} castShadow>
                          <cylinderGeometry args={[0.009, 0.015, 0.085, 12]} />
                        </mesh>
                        <mesh position={[0, 0.052, 0.088]} rotation={[-0.65, 0, 0]} material={materials.brassNozzle}>
                          <cylinderGeometry args={[0.018, 0.012, 0.015, 16]} />
                        </mesh>
                        <mesh position={[0, 0.055, -0.01]} rotation={[0, 0, Math.PI / 2]} material={materials.wateringCan}>
                          <torusGeometry args={[0.038, 0.006, 8, 20, Math.PI]} />
                        </mesh>
                        {/* Wasserstrahl: Sichtbarkeit per Ref im Frame
                            (früher Render-Bedingung auf mutiertem State,
                            die nie reaktiv aktualisierte). */}
                        <group ref={waterStreamRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.062, 0.096]} visible={false}>
                          <mesh rotation={[0.42, 0, 0]} material={materials.waterStream}>
                            <cylinderGeometry args={[0.004, 0.014, 0.22, 8]} />
                          </mesh>
                        </group>
                      </group>
                      <group
                        ref={consumeRollRef} name={STATIC_BATCH_ROOT_NAME}
                        position={[-0.01, -0.05, 0.04]}
                        rotation={[0.5, 0, -0.2]}
                        visible={false}
                      >
                        <mesh material={materials.herbRoll} castShadow>
                          <cylinderGeometry args={[0.0055, 0.0075, 0.068, 10]} />
                        </mesh>
                        <mesh position={[0, 0.036, 0]} material={materials.herbEmber}>
                          <sphereGeometry args={[0.0065, 10, 8]} />
                        </mesh>
                      </group>
                      <group
                        ref={consumeCookieRef} name={STATIC_BATCH_ROOT_NAME}
                        position={[-0.008, -0.048, 0.034]}
                        rotation={[0.35, 0.2, 0]}
                        visible={false}
                      >
                        <mesh geometry={geometries.cookie} material={materials.herbCookie} />
                        <mesh position={[0.008, 0.0065, 0.006]} rotation={[0.4, 0.6, 0.2]} material={materials.hairDark}>
                          <dodecahedronGeometry args={[0.0042, 0]} />
                        </mesh>
                        <mesh position={[-0.009, 0.0065, -0.005]} rotation={[0.2, 1.1, 0.5]} material={materials.hairDark}>
                          <dodecahedronGeometry args={[0.0038, 0]} />
                        </mesh>
                      </group>
                    </>
                  )}
                </group>
              </group>
            </group>
          ))}

          {/* Kopf (leicht verkleinert: weniger puppenhaft, Hutkrempe
              bleibt innerhalb des Kollisionsradius) */}
          <group ref={headGroupRef} name={STATIC_BATCH_ROOT_NAME} position={[0, HEAD_GROUP_Y, 0]} scale={HEAD_SCALE}>
            {/* Hals mit Trapez-Übergang zu Kiefer/Schultern */}
            <mesh position={[0, -0.005, 0.002]} geometry={geometries.neck} material={materials.skin} castShadow />
            <mesh position={[0, 0.128, 0]} geometry={geometries.head} material={materials.skin} castShadow />

            {/* Ohren mit Innenmuschel */}
            {([-1, 1] as const).map((side) => (
              <group
                key={`ear-${side}`}
                position={[side * 0.128, 0.122, -0.004]}
                rotation={[0, 0, side * -0.08]}
              >
                <mesh geometry={geometries.ear} material={materials.skin} castShadow />
                <mesh position={[side * 0.006, 0.001, 0.002]} scale={0.55} geometry={geometries.ear} material={materials.skinShadow} />
              </group>
            ))}

            {/* Nase als ein Loft (Rücken/Spitze/Flügel) */}
            <mesh geometry={geometries.nose} material={materials.skin} castShadow />

            {/* Wangenröte, flach und weich verblendet auf dem Wangenknochen */}
            {([-1, 1] as const).map((side) => (
              <mesh
                key={`cheek-${side}`}
                position={[side * 0.068, 0.092, 0.111]}
                rotation={[0.06, side * 0.48, 0]}
                geometry={geometries.cheekBlush}
                material={materials.cheekBlush}
                renderOrder={2}
              />
            ))}

            {/* Lippen als verjüngte Bögen entlang der Mundlinie,
                Mundwinkel leicht angehoben statt starrer Linie */}
            <group position={[0, FACE.mouthY, FACE.mouthZ]}>
              <mesh geometry={geometries.lipUpper} material={materials.lip} />
              <mesh geometry={geometries.lipLower} material={materials.lip} />
              <mesh geometry={geometries.mouthLine} material={materials.lipLine} />
            </group>

            {/* Augen: mandelförmig in flachen Höhlen, texturierte Iris
                mit glänzender Hornhaut-Linse; Lider senken sich beim Blinzeln */}
            {([-1, 1] as const).map((side) => (
              <group key={`eye-${side}`}>
                <group
                  ref={side < 0 ? leftEyeRef : rightEyeRef} name={STATIC_BATCH_ROOT_NAME}
                  position={[side * FACE.eyeX, FACE.eyeY, FACE.eyeZ]}
                  rotation={[0, side * 0.13, side * 0.05]}
                >
                  <mesh geometry={geometries.eyeSclera} material={materials.sclera} />
                  <mesh position={[0, 0, 0.0044]} geometry={geometries.iris} material={materials.iris} />
                  <mesh position={[0, 0, 0.0048]} geometry={geometries.cornea} material={materials.cornea} renderOrder={2} />
                  {/* Oberer und zarter unterer Wimpernkranz */}
                  <mesh position={[0, 0.0022, 0.0055]} rotation={[0.25, 0, Math.PI * 0.06]} scale={[1.08, 0.62, 0.6]} material={materials.lash}>
                    <torusGeometry args={[0.0175, 0.002, 6, 26, Math.PI * 0.88]} />
                  </mesh>
                  <mesh position={[0, 0, 0.0055]} geometry={geometries.lowerLash} material={materials.lash} />
                </group>
                <mesh
                  ref={side < 0 ? leftEyelidRef : rightEyelidRef} name={STATIC_BATCH_ROOT_NAME}
                  position={[side * FACE.eyeX, FACE.eyeY + 0.015, FACE.eyeZ + 0.002]}
                  rotation={[0, side * 0.13, side * 0.05]}
                  scale={[1, 0.35, 1]}
                  geometry={geometries.eyelid}
                  material={materials.skin}
                  visible={false}
                />
                {/* Braue als gebogene, verjüngte Tube */}
                <mesh
                  position={[side * 0.05, FACE.browY, FACE.browZ]}
                  rotation={[0, side * 0.13, 0]}
                  geometry={side < 0 ? geometries.browL : geometries.browR}
                  material={materials.hairDark}
                />
              </group>
            ))}

            {/* Haar: Kappe mit Haarlinie, Pony-Schwung, Seitensträhnen,
                Dutt mit Flechtringen und Schleife */}
            <mesh position={[0, 0.158, -0.022]} geometry={geometries.hairCap} material={materials.hair} castShadow />
            {/* Pony als zwei abgeflachte, verjüngte Schwünge statt
                Klumpen-Kugeln auf der Stirn */}
            <mesh geometry={geometries.fringeL} material={materials.hair} castShadow />
            <mesh geometry={geometries.fringeR} material={materials.hairDark} castShadow />
            <mesh geometry={geometries.hairStrandL} material={materials.hair} castShadow />
            <mesh geometry={geometries.hairStrandR} material={materials.hair} castShadow />
            <mesh geometry={geometries.hairStrand2L} material={materials.hairDark} castShadow />
            <mesh geometry={geometries.hairStrand2R} material={materials.hairDark} castShadow />
            <mesh geometry={geometries.templeCurlL} material={materials.hairDark} castShadow />
            <mesh geometry={geometries.templeCurlR} material={materials.hairDark} castShadow />
            <group ref={hairBunRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.1, -0.148]}>
              <mesh geometry={geometries.hairBun} material={materials.hairDark} castShadow />
              <mesh position={[0, 0.012, -0.018]} rotation={[0.35, 0.4, 0]} geometry={geometries.bunBraid1} material={materials.hair} castShadow />
              <mesh position={[0, -0.014, -0.026]} rotation={[-0.3, -0.5, 0.3]} geometry={geometries.bunBraid2} material={materials.hair} castShadow />
              <group ref={ribbonRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.045, 0.012]}>
                <mesh geometry={geometries.ribbonKnot} material={materials.sageRibbon} castShadow />
                {([-1, 1] as const).map((side) => (
                  <mesh
                    key={`ribbon-loop-${side}`}
                    position={[side * 0.028, 0.008, 0]}
                    rotation={[0, side * 0.3, side * 0.45]}
                    scale={[side, 1, 1]}
                    geometry={geometries.ribbonLoop}
                    material={materials.sageRibbon}
                    castShadow
                  />
                ))}
                {([-1, 1] as const).map((side) => (
                  <mesh
                    key={`ribbon-tail-${side}`}
                    position={[side * 0.018, -0.055, -0.012]}
                    rotation={[0.22, 0, side * 0.16]}
                    geometry={geometries.ribbonTail}
                    material={materials.sageRibbon}
                    castShadow
                  />
                ))}
              </group>
            </group>

            {/* Strohhut: gewellte Krempe, gewölbte Krone, Band+Schleife,
                Gänseblümchen (im Schlaf ausgeblendet) */}
            <group ref={hatGroupRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.22, -0.01]} rotation={[-0.1, 0, 0]}>
              <mesh geometry={geometries.hatBrim} material={materials.straw} castShadow receiveShadow />
              <mesh position={[0, 0.004, 0]} geometry={geometries.hatCrown} material={materials.straw} castShadow />
              <mesh position={[0, 0.004, 0]} geometry={geometries.hatBand} material={materials.hatBand} castShadow />
              <group position={[-0.15, 0.04, 0.055]} rotation={[0.2, -0.85, 0.25]}>
                {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
                  const ang = (i / 8) * Math.PI * 2;
                  return (
                    <mesh
                      key={`hat-petal-${i}`}
                      position={[Math.cos(ang) * 0.015, Math.sin(ang) * 0.015, 0]}
                      rotation={[0, 0, ang]}
                      geometry={geometries.petal}
                      material={materials.petal}
                    />
                  );
                })}
                <mesh position={[0, 0, 0.004]} scale={[1, 1, 0.6]} material={materials.petalCenter}>
                  <sphereGeometry args={[0.0085, 14, 10]} />
                </mesh>
              </group>
            </group>

            {/* Aroma-Wölkchen beim Genießen */}
            <mesh ref={smokeWisp1Ref} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.09, 0.15]} material={materials.herbWisp} visible={false}>
              <sphereGeometry args={[0.018, 12, 10]} />
            </mesh>
            <mesh ref={smokeWisp2Ref} name={STATIC_BATCH_ROOT_NAME} position={[0.02, 0.14, 0.17]} material={materials.herbWisp} visible={false}>
              <sphereGeometry args={[0.024, 12, 10]} />
            </mesh>
            <mesh ref={smokeWisp3Ref} name={STATIC_BATCH_ROOT_NAME} position={[-0.02, 0.2, 0.18]} material={materials.herbWisp} visible={false}>
              <sphereGeometry args={[0.03, 12, 10]} />
            </mesh>
          </group>
        </group>
      </group>

      {/* Lichtpartikel während der Kräuterwirkung */}
      <group ref={herbAuraRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.92, 0]} visible={false}>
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
              <sphereGeometry args={[0.014, 10, 8]} />
            </mesh>
          );
        })}
      </group>
      </StaticBatch>
    </group>
  );
}
