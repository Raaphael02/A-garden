import * as THREE from 'three';
import type { PaperBoatSaveRecord } from '../../storage/saveSchema';
import {
  evalWhisperingBrookWaterfallCascade,
  getWhisperingBrookBridgeWorldPoint,
  getWhisperingBrookWaterSurfaceY,
  projectToWhisperingBrookSpring,
  sampleWhisperingBrookWaterCurrent,
  WHISPERING_BROOK_STEPPING_STONES,
  type BrookWaterCurrentSample,
  type WaterfallCascadePoint,
} from '../terrainMath';
import {
  WATER_LEVEL_SPRING_SCALE,
  getScaledWaterLevelOffset,
} from '../waterLevel';

export interface PaperBoatSpec {
  id: string;
  title: string;
  tintColor: string;
  defaultX: number;
  defaultZ: number;
}

export const PAPER_BOAT_SPECS: ReadonlyArray<PaperBoatSpec> = [
  {
    id: 'egg-paperboat-brook',
    title: 'Elfenbein-Papierboot',
    tintColor: '#ffffff',
    defaultX: 12.25,
    defaultZ: -11.95,
  },
  {
    id: 'paperboat-sky',
    title: 'Himmelblaues Papierboot',
    tintColor: '#c9e6fa',
    defaultX: 14.55,
    defaultZ: -12.35,
  },
  {
    id: 'paperboat-blossom',
    title: 'Kirschblüten-Papierboot',
    tintColor: '#fad6df',
    defaultX: 11.45,
    defaultZ: -12.65,
  },
];

export const PAPER_BOAT_MIN_SEPARATION = 0.5;

/**
 * Single interaction reach shared by E key, click pickup and click launch:
 * horizontal distance from the character plus a height window so a boat
 * below the cliff cannot be grabbed from the ridge (or vice versa). The
 * radius is generous enough to reach from the bank, the bridge deck and
 * the outer spring-ridge path, but prevents teleporting boats across
 * the valley.
 */
export const PAPER_BOAT_REACH_RADIUS = 3.2;
export const PAPER_BOAT_REACH_MAX_HEIGHT_DIFF = 1.75;

export function isWithinPaperBoatReach(
  charX: number,
  charY: number,
  charZ: number,
  targetX: number,
  targetY: number,
  targetZ: number,
): boolean {
  return (
    Math.hypot(targetX - charX, targetZ - charZ) <= PAPER_BOAT_REACH_RADIUS &&
    Math.abs(targetY - charY) <= PAPER_BOAT_REACH_MAX_HEIGHT_DIFF
  );
}

export const PAPER_BOAT_MIN_WATER_DEPTH = 0.035;

export interface BoatObstacleCircle {
  x: number;
  z: number;
  r: number;
  layer: 'lower' | 'upper';
}

// Solid water-level obstacles in Whispering Brook separated by elevation layer
// so cliff backing rocks never create invisible barriers above the spillway lip.
export const BROOK_BOAT_OBSTACLES: ReadonlyArray<BoatObstacleCircle> = [
  // Lower pool & brook obstacles (bridge pilings, outflow sill rocks, cliff wall, waterfall flanks)
  // Bridge trestle pilings follow the rotated bridge footprint
  // (local x = +/-1.15, local z = +/-0.89 in NewWorldRegionsScenery).
  ...[-1.15, 1.15].flatMap((localX) =>
    [-0.89, 0.89].map((localZ) => {
      const pt = getWhisperingBrookBridgeWorldPoint(localX, localZ);
      return { x: pt.x, z: pt.z, r: 0.34, layer: 'lower' as const };
    }),
  ),
  { x: 11.75, z: -10.55, r: 1.25, layer: 'lower' },
  { x: 15.35, z: -10.65, r: 1.38, layer: 'lower' },
  { x: 14.35, z: -7.2, r: 1.16, layer: 'lower' },
  { x: 14.36, z: -16.3, r: 1.62, layer: 'lower' },
  { x: 16.7, z: -13.96, r: 1.66, layer: 'lower' },
  { x: 16.35, z: -15.95, r: 2.28, layer: 'lower' },
  // Upper spring grotto & feeder channel bank boulders above the cliff
  { x: 23.8, z: -23.4, r: 2.05, layer: 'upper' },
  { x: 21.4, z: -23.1, r: 1.25, layer: 'upper' },
  { x: 23.4, z: -21.0, r: 1.25, layer: 'upper' },
  { x: 19.28, z: -21.63, r: 1.12, layer: 'upper' },
  { x: 22.0, z: -18.84, r: 1.12, layer: 'upper' },
  { x: 17.05, z: -19.55, r: 1.12, layer: 'upper' },
  { x: 19.88, z: -16.72, r: 1.12, layer: 'upper' },
  { x: 14.36, z: -16.3, r: 1.05, layer: 'upper' },
  { x: 16.7, z: -13.96, r: 1.05, layer: 'upper' },
  // Submerged west-bend stepping stone pedestals
  ...WHISPERING_BROOK_STEPPING_STONES.filter((s) => s.inWater).map((s) => ({
    x: s.x,
    z: s.z,
    r: s.obRadius,
    layer: 'lower' as const,
  })),
];

export interface PaperBoatRuntime {
  id: string;
  location: 'water' | 'held';
  mode: 'float' | 'cascade';
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  prevYaw: number;
  lastSpeed: number;
  cascadeV: number;
  cascadeAcross: number;
  bobY: number;
  pitch: number;
  roll: number;
  wakeScaleX: number;
  wakeScaleY: number;
  /** Seconds spent in bank/shallow water; drives stranded recovery. */
  strandedForSec: number;
}

const WB_FLOW_X = -Math.SQRT1_2;
const WB_FLOW_Z = Math.SQRT1_2;
const WB_PLUNGE_CENTER = { x: 14.48, z: -14.08 };

const paperBoatRuntimeMap = new Map<string, PaperBoatRuntime>();

const _currentScratch: BrookWaterCurrentSample = {
  zone: 'pool',
  vx: 0,
  vz: 0,
  speed: 0,
  waterY: -0.18,
  terrainY: -0.38,
  depth: 0.2,
  turbulence: 0.15,
  distFromCenter: 0,
  nearestX: 12.25,
  nearestZ: -11.95,
};

const _validateScratch: BrookWaterCurrentSample = {
  zone: 'pool',
  vx: 0,
  vz: 0,
  speed: 0,
  waterY: -0.18,
  terrainY: -0.38,
  depth: 0.2,
  turbulence: 0.15,
  distFromCenter: 0,
  nearestX: 12.25,
  nearestZ: -11.95,
};

const _cascadeScratch: WaterfallCascadePoint = evalWhisperingBrookWaterfallCascade(0, 0);

export function getPaperBoatSpec(id: string): PaperBoatSpec | undefined {
  return PAPER_BOAT_SPECS.find((b) => b.id === id);
}

export function getPaperBoatRuntime(id: string): PaperBoatRuntime | undefined {
  return paperBoatRuntimeMap.get(id);
}

export function ensurePaperBoatRuntime(id: string): PaperBoatRuntime {
  const existing = paperBoatRuntimeMap.get(id);
  if (existing) return existing;

  const spec = getPaperBoatSpec(id) ?? PAPER_BOAT_SPECS[0];
  const initial = sampleWhisperingBrookWaterCurrent(spec.defaultX, spec.defaultZ);
  const initYaw =
    initial.speed > 0.02 ? Math.atan2(initial.vx, initial.vz) : 0.58;
  const runtime: PaperBoatRuntime = {
    id,
    location: 'water',
    mode: 'float',
    x: spec.defaultX,
    y: initial.waterY,
    z: spec.defaultZ,
    vx: initial.vx,
    vz: initial.vz,
    yaw: initYaw,
    prevYaw: initYaw,
    lastSpeed: initial.speed,
    cascadeV: 0,
    cascadeAcross: 0,
    bobY: 0,
    pitch: 0,
    roll: 0,
    wakeScaleX: 1,
    wakeScaleY: 1,
    strandedForSec: 0,
  };
  paperBoatRuntimeMap.set(id, runtime);
  return runtime;
}

export function resetAllPaperBoatRuntimes(): void {
  paperBoatRuntimeMap.clear();
  ensurePaperBoatRuntime('egg-paperboat-brook');
}

export function setPaperBoatHeldRuntime(id: string): void {
  const rt = ensurePaperBoatRuntime(id);
  rt.location = 'held';
  rt.mode = 'float';
  rt.vx = 0;
  rt.vz = 0;
  rt.strandedForSec = 0;
}

export function placePaperBoatInWaterRuntime(
  id: string,
  x: number,
  z: number,
): PaperBoatRuntime {
  const rt = ensurePaperBoatRuntime(id);
  const sample = sampleWhisperingBrookWaterCurrent(x, z);
  rt.location = 'water';
  rt.mode = 'float';
  rt.x = x;
  rt.y = sample.waterY;
  rt.z = z;
  rt.vx = sample.vx * 0.45;
  rt.vz = sample.vz * 0.45;
  rt.lastSpeed = Math.hypot(rt.vx, rt.vz);
  if (sample.speed > 0.025) {
    rt.yaw = Math.atan2(sample.vx, sample.vz);
    rt.prevYaw = rt.yaw;
  }
  rt.cascadeV = 0;
  rt.cascadeAcross = 0;
  rt.strandedForSec = 0;
  rt.bobY = 0;
  rt.pitch = 0;
  rt.roll = 0;
  return rt;
}

export interface BoatWaterValidationResult {
  valid: boolean;
  reason?: 'bank' | 'obstacle' | 'plunge' | 'boat';
  cur: BrookWaterCurrentSample;
}

export function isValidPaperBoatWaterPoint(
  x: number,
  z: number,
  excludeBoatId?: string,
  outSample?: BrookWaterCurrentSample,
): BoatWaterValidationResult {
  const cur = sampleWhisperingBrookWaterCurrent(x, z, outSample);
  if (cur.zone === 'bank' || cur.depth < PAPER_BOAT_MIN_WATER_DEPTH) {
    return { valid: false, reason: 'bank', cur };
  }

  // Keep launches inside upper spring banks & lower stream channel bounds
  if (cur.zone === 'spring') {
    const springProj = projectToWhisperingBrookSpring(x, z);
    if (
      springProj.along < -0.55 ||
      springProj.along > 8.95 ||
      Math.abs(springProj.across) > 0.68
    ) {
      return { valid: false, reason: 'bank', cur };
    }
  } else if (cur.zone === 'stream' && cur.distFromCenter > 1.12) {
    return { valid: false, reason: 'bank', cur };
  }

  // Keep clear of the direct waterfall plunge impact core on the lower pool
  if (
    cur.zone === 'pool' &&
    Math.hypot(x - WB_PLUNGE_CENTER.x, z - WB_PLUNGE_CENTER.z) < 0.84
  ) {
    return { valid: false, reason: 'plunge', cur };
  }

  const activeLayer: 'upper' | 'lower' = cur.zone === 'spring' ? 'upper' : 'lower';
  for (let i = 0; i < BROOK_BOAT_OBSTACLES.length; i++) {
    const ob = BROOK_BOAT_OBSTACLES[i];
    if (ob.layer !== activeLayer) continue;
    if (Math.hypot(x - ob.x, z - ob.z) < ob.r + 0.04) {
      return { valid: false, reason: 'obstacle', cur };
    }
  }

  let blockedByBoat = false;
  paperBoatRuntimeMap.forEach((other) => {
    if (blockedByBoat) return;
    if (other.id === excludeBoatId || other.location !== 'water') return;
    if (Math.abs(other.y - cur.waterY) > 0.85) return;
    if (Math.hypot(x - other.x, z - other.z) < PAPER_BOAT_MIN_SEPARATION) {
      blockedByBoat = true;
    }
  });
  if (blockedByBoat) {
    return { valid: false, reason: 'boat', cur };
  }

  return { valid: true, cur };
}

/**
 * Resolves an exact clicked water point or gently nudges clear of a rock edge /
 * another boat within a tight radius. Rejects dry meadow / distant terrain clicks.
 */
export function resolveBoatWaterPlacement(
  targetX: number,
  targetZ: number,
  excludeBoatId?: string,
): { x: number; z: number; cur: BrookWaterCurrentSample } | null {
  const direct = isValidPaperBoatWaterPoint(targetX, targetZ, excludeBoatId);
  if (direct.valid) {
    return { x: targetX, z: targetZ, cur: direct.cur };
  }

  // Only allow small corrective nudging if the click itself was on or right beside water
  if (direct.cur.zone === 'bank' && direct.cur.distFromCenter > 1.45) {
    const springCheck = projectToWhisperingBrookSpring(targetX, targetZ);
    const nearSpring =
      springCheck.along >= -0.8 &&
      springCheck.along <= 9.2 &&
      Math.abs(springCheck.across) <= 1.05 &&
      direct.cur.terrainY > 1.5;
    if (!nearSpring) {
      return null;
    }
  }

  const radii = [0.22, 0.44, 0.68, 0.94];
  let bestScore = Infinity;
  let best: { x: number; z: number; cur: BrookWaterCurrentSample } | null = null;

  for (let ir = 0; ir < radii.length; ir++) {
    const r = radii[ir];
    const steps = 12;
    for (let ia = 0; ia < steps; ia++) {
      const ang = (ia / steps) * Math.PI * 2;
      const cx = targetX + Math.cos(ang) * r;
      const cz = targetZ + Math.sin(ang) * r;
      const check = isValidPaperBoatWaterPoint(cx, cz, excludeBoatId);
      if (!check.valid) continue;
      if (Math.abs(check.cur.waterY - direct.cur.waterY) > 1.15 && direct.cur.zone !== 'bank') {
        continue;
      }
      if (r < bestScore) {
        bestScore = r;
        best = { x: cx, z: cz, cur: check.cur };
      }
    }
  }

  return best;
}

/**
 * Finds the nearest reachable valid water launch spot around the character
 * (works from riverbanks, bridge deck, and upper spring ridge).
 */
export function findNearestValidWaterLaunchPoint(
  charX: number,
  charZ: number,
  charY: number,
  yaw: number,
  excludeBoatId?: string,
  maxRadius = PAPER_BOAT_REACH_RADIUS,
): { x: number; z: number; dist: number; cur: BrookWaterCurrentSample } | null {
  const fwdX = Math.sin(yaw);
  const fwdZ = Math.cos(yaw);

  let bestScore = Infinity;
  let best: { x: number; z: number; dist: number; cur: BrookWaterCurrentSample } | null = null;

  const radii = [0.65, 1.05, 1.45, 1.85, 2.3, 2.75, maxRadius];
  const angleSteps = 16;

  for (let ir = 0; ir < radii.length; ir++) {
    const r = radii[ir];
    if (r > maxRadius) continue;
    for (let ia = 0; ia < angleSteps; ia++) {
      const relAng = (ia / angleSteps) * Math.PI * 2;
      const ang = yaw + relAng;
      const cx = charX + Math.sin(ang) * r;
      const cz = charZ + Math.cos(ang) * r;

      const check = isValidPaperBoatWaterPoint(cx, cz, excludeBoatId, _validateScratch);
      if (!check.valid) continue;

      // Require launch water surface to be within arm/bridge/cliff-edge reach
      if (Math.abs(check.cur.waterY - charY) > PAPER_BOAT_REACH_MAX_HEIGHT_DIFF) continue;

      const ux = (cx - charX) / (r || 1);
      const uz = (cz - charZ) / (r || 1);
      const forwardAlign = ux * fwdX + uz * fwdZ;
      const score = r - forwardAlign * 0.45;
      if (score < bestScore) {
        bestScore = score;
        best = {
          x: cx,
          z: cz,
          dist: r,
          cur: { ...check.cur },
        };
      }
    }
  }

  return best;
}

/**
 * Serializes the active fleet for the garden save. Cascade boats store
 * their waterfall position; on restore they are nudged to the nearest
 * valid water (pool or spring) instead of resuming mid-cascade.
 */
export function snapshotPaperBoatRuntimes(
  activeBoatIds: ReadonlyArray<string>,
  heldBoatId: string | null,
): PaperBoatSaveRecord[] {
  const records: PaperBoatSaveRecord[] = [];
  for (const id of activeBoatIds) {
    const spec = getPaperBoatSpec(id);
    if (!spec) continue;
    const rt = paperBoatRuntimeMap.get(id);
    records.push({
      id,
      location: id === heldBoatId || rt?.location === 'held' ? 'held' : 'water',
      x: Math.round((rt?.x ?? spec.defaultX) * 1000) / 1000,
      z: Math.round((rt?.z ?? spec.defaultZ) * 1000) / 1000,
      yaw: Math.round((rt?.yaw ?? 0) * 1000) / 1000,
    });
  }
  return records;
}

/**
 * Rebuilds runtimes from save records (legacy saves without the field get
 * the default primary boat via normalizePaperBoatSaveRecords). Unknown ids
 * are dropped, water positions are re-validated and fall back to the spec
 * spawn when they no longer sit on valid water.
 */
export function restorePaperBoatRuntimes(
  records: ReadonlyArray<PaperBoatSaveRecord> | undefined,
): { activeBoatIds: string[]; heldBoatId: string | null } {
  paperBoatRuntimeMap.clear();
  const activeBoatIds: string[] = [];
  let heldBoatId: string | null = null;
  for (const record of records ?? []) {
    const spec = getPaperBoatSpec(record.id);
    if (!spec || activeBoatIds.includes(record.id)) continue;
    activeBoatIds.push(record.id);
    if (record.location === 'held' && heldBoatId === null) {
      const rt = ensurePaperBoatRuntime(record.id);
      rt.x = record.x;
      rt.z = record.z;
      rt.yaw = record.yaw;
      rt.prevYaw = record.yaw;
      setPaperBoatHeldRuntime(record.id);
      heldBoatId = record.id;
      continue;
    }
    const placement =
      resolveBoatWaterPlacement(record.x, record.z, record.id) ??
      resolveBoatWaterPlacement(spec.defaultX, spec.defaultZ, record.id);
    if (placement) {
      placePaperBoatInWaterRuntime(record.id, placement.x, placement.z);
    } else {
      ensurePaperBoatRuntime(record.id);
    }
    const rt = ensurePaperBoatRuntime(record.id);
    rt.yaw = record.yaw;
    rt.prevYaw = record.yaw;
  }
  if (activeBoatIds.length === 0) {
    resetAllPaperBoatRuntimes();
    return { activeBoatIds: ['egg-paperboat-brook'], heldBoatId: null };
  }
  return { activeBoatIds, heldBoatId };
}

/**
 * Nearest valid water a stranded (bank/shallow) boat can glide back to:
 * first a small corrective nudge around the hull, then the nearest point
 * on the channel/spring axis from the current sample.
 */
export function findStrandedBoatRecoveryPoint(
  phys: PaperBoatRuntime,
  cur: BrookWaterCurrentSample,
): { x: number; z: number } | null {
  const nearby = resolveBoatWaterPlacement(phys.x, phys.z, phys.id);
  if (nearby) return { x: nearby.x, z: nearby.z };
  const axis = resolveBoatWaterPlacement(cur.nearestX, cur.nearestZ, phys.id);
  if (axis) return { x: axis.x, z: axis.z };
  return null;
}

function constrainFloatBoatToObstaclesAndBanks(
  phys: PaperBoatRuntime,
  cur: BrookWaterCurrentSample,
  activeLayer: 'upper' | 'lower',
): void {
  for (let i = 0; i < BROOK_BOAT_OBSTACLES.length; i++) {
    const ob = BROOK_BOAT_OBSTACLES[i];
    if (ob.layer !== activeLayer) continue;
    const dx = phys.x - ob.x;
    const dz = phys.z - ob.z;
    const dist = Math.hypot(dx, dz);
    if (dist < ob.r && dist > 1e-4) {
      const ux = dx / dist;
      const uz = dz / dist;
      phys.x = ob.x + ux * ob.r;
      phys.z = ob.z + uz * ob.r;
      const vn = phys.vx * ux + phys.vz * uz;
      if (vn < 0) {
        phys.vx -= ux * vn * 1.12;
        phys.vz -= uz * vn * 1.12;
      }
    }
  }

  if (cur.zone === 'stream' && cur.distFromCenter > 1.08) {
    const toCx = cur.nearestX - phys.x;
    const toCz = cur.nearestZ - phys.z;
    const toCLen = Math.hypot(toCx, toCz) || 1;
    const excess = cur.distFromCenter - 1.08;
    phys.x += (toCx / toCLen) * excess * 0.5;
    phys.z += (toCz / toCLen) * excess * 0.5;
    const outDot = (phys.vx * -toCx + phys.vz * -toCz) / toCLen;
    if (outDot > 0) {
      phys.vx += (toCx / toCLen) * outDot * 0.85;
      phys.vz += (toCz / toCLen) * outDot * 0.85;
    }
  } else if (cur.zone === 'spring') {
    const springProj = projectToWhisperingBrookSpring(phys.x, phys.z);
    if (Math.abs(springProj.across) > 0.68) {
      const clampedAcross = THREE.MathUtils.clamp(springProj.across, -0.68, 0.68);
      const corr = clampedAcross - springProj.across;
      phys.x += Math.SQRT1_2 * corr * 0.65;
      phys.z += Math.SQRT1_2 * corr * 0.65;
    }
  }
}

/**
 * Advances all floating/cascading paper boats in Whispering Brook and enforces
 * gentle hull-to-hull separation so boats never overlap.
 */
export function stepPaperBoatSimulationFrame(
  boats: PaperBoatRuntime[],
  elapsed: number,
  rawDt: number,
): void {
  const dt = Math.min(rawDt, 0.05);

  // 1. Individual hydrodynamic integration (float & cascade)
  for (let bi = 0; bi < boats.length; bi++) {
    const phys = boats[bi];
    if (phys.location !== 'water') continue;

    if (phys.mode === 'cascade') {
      const prevX = phys.x;
      const prevZ = phys.z;
      evalWhisperingBrookWaterfallCascade(
        phys.cascadeV,
        phys.cascadeAcross,
        _cascadeScratch,
      );
      const shelfBump = _cascadeScratch.shelfBump;
      const dv = (0.34 + 0.56 * phys.cascadeV - 0.08 * shelfBump) * dt;
      phys.cascadeV = Math.min(1, phys.cascadeV + dv);
      phys.cascadeAcross +=
        (-phys.cascadeAcross * 0.35 + Math.sin(elapsed * 5.6 + bi * 1.3) * 0.08) * dt;
      phys.cascadeAcross = THREE.MathUtils.clamp(phys.cascadeAcross, -0.68, 0.68);

      evalWhisperingBrookWaterfallCascade(
        phys.cascadeV,
        phys.cascadeAcross,
        _cascadeScratch,
      );

      const outAlong = -_cascadeScratch.tangentY * 0.038;
      const outY = _cascadeScratch.tangentAlong * 0.038;
      const nextX = _cascadeScratch.x + WB_FLOW_X * outAlong;
      const nextZ = _cascadeScratch.z + WB_FLOW_Z * outAlong;
      // Kaskaden-Geometrie ist Basisform; Boot folgt dem Quellpegel
      // wie das Wasserfall-Mesh (halbe Amplitude).
      const nextY =
        _cascadeScratch.y +
        outY +
        getScaledWaterLevelOffset(WATER_LEVEL_SPRING_SCALE);
      const poolSurfaceY = getWhisperingBrookWaterSurfaceY(nextX, nextZ);

      if (nextY <= poolSurfaceY) {
        phys.mode = 'float';
        phys.x = nextX;
        phys.z = nextZ;
        phys.y = poolSurfaceY;
        phys.vx = WB_FLOW_X * 1.05;
        phys.vz = WB_FLOW_Z * 1.05;
        phys.lastSpeed = 1.05;
        phys.bobY = 0;
        phys.pitch = 0;
        phys.roll = 0;
      } else {
        phys.x = nextX;
        phys.z = nextZ;
        phys.y = nextY;
        if (dt > 1e-4) {
          phys.vx = (phys.x - prevX) / dt;
          phys.vz = (phys.z - prevZ) / dt;
        }
        const targetYaw = Math.atan2(WB_FLOW_X, WB_FLOW_Z);
        const yawDiff = Math.atan2(
          Math.sin(targetYaw - phys.yaw),
          Math.cos(targetYaw - phys.yaw),
        );
        phys.prevYaw = phys.yaw;
        phys.yaw += yawDiff * (1 - Math.exp(-5.0 * dt));

        phys.bobY = 0;
        phys.pitch =
          Math.atan2(-_cascadeScratch.tangentY, _cascadeScratch.tangentAlong) * 0.85 +
          Math.sin(elapsed * 14.0 + bi) * (0.05 + _cascadeScratch.shelfBump * 0.09);
        phys.roll =
          Math.cos(elapsed * 11.5 + bi) * (0.07 + _cascadeScratch.shelfBump * 0.12);
        const sprayPulse =
          1.05 + _cascadeScratch.shelfBump * 0.35 + Math.sin(elapsed * 9.0) * 0.14;
        phys.wakeScaleX = sprayPulse;
        phys.wakeScaleY = sprayPulse * 1.25;
        continue;
      }
    }

    const cur = sampleWhisperingBrookWaterCurrent(phys.x, phys.z, _currentScratch);
    const isUpper = cur.zone === 'spring';
    const activeLayer: 'upper' | 'lower' = isUpper ? 'upper' : 'lower';

    const curSpeed = Math.hypot(cur.vx, cur.vz);
    const dirLen = curSpeed > 1e-4 ? curSpeed : 1;
    const sideNx = -cur.vz / dirLen;
    const sideNz = cur.vx / dirLen;
    const meander =
      Math.sin(elapsed * 0.46 + phys.x * 0.34 + bi * 1.9) * (0.02 + curSpeed * 0.06);

    const targetVx = cur.vx + sideNx * meander;
    const targetVz = cur.vz + sideNz * meander;

    const blend = 1 - Math.exp(-1.75 * dt);
    phys.vx += (targetVx - phys.vx) * blend;
    phys.vz += (targetVz - phys.vz) * blend;

    phys.x += phys.vx * dt;
    phys.z += phys.vz * dt;

    constrainFloatBoatToObstaclesAndBanks(phys, cur, activeLayer);

    // Stranded recovery: a hull pushed into the bank zone or shallows has
    // no current to carry it, so it gently glides back to the nearest
    // valid water (faster the longer it is stuck, with a hard snap as a
    // last resort). It also stays pickable from the shore within reach.
    const postCur = sampleWhisperingBrookWaterCurrent(
      phys.x,
      phys.z,
      _validateScratch,
    );
    if (postCur.zone === 'bank' || postCur.depth < PAPER_BOAT_MIN_WATER_DEPTH) {
      phys.strandedForSec += dt;
      const recovery = findStrandedBoatRecoveryPoint(phys, postCur);
      if (recovery) {
        const dx = recovery.x - phys.x;
        const dz = recovery.z - phys.z;
        const dist = Math.hypot(dx, dz);
        if (phys.strandedForSec > 6) {
          placePaperBoatInWaterRuntime(phys.id, recovery.x, recovery.z);
          continue;
        }
        if (dist > 1e-4) {
          const glideSpeed = 0.32 + Math.min(0.5, phys.strandedForSec * 0.12);
          const step = Math.min(dist, glideSpeed * dt);
          phys.x += (dx / dist) * step;
          phys.z += (dz / dist) * step;
          phys.vx = (dx / dist) * glideSpeed;
          phys.vz = (dz / dist) * glideSpeed;
        }
      }
    } else {
      phys.strandedForSec = 0;
    }

    if (isUpper) {
      const springProj = projectToWhisperingBrookSpring(phys.x, phys.z);
      if (springProj.along >= 9.08) {
        phys.mode = 'cascade';
        phys.cascadeV = 0;
        phys.cascadeAcross = THREE.MathUtils.clamp(springProj.across, -0.68, 0.68);
        evalWhisperingBrookWaterfallCascade(0, phys.cascadeAcross, _cascadeScratch);
        phys.x = _cascadeScratch.x + WB_FLOW_X * (-_cascadeScratch.tangentY * 0.038);
        phys.y =
          _cascadeScratch.y +
          _cascadeScratch.tangentAlong * 0.038 +
          getScaledWaterLevelOffset(WATER_LEVEL_SPRING_SCALE);
        phys.z = _cascadeScratch.z + WB_FLOW_Z * (-_cascadeScratch.tangentY * 0.038);
        phys.bobY = 0;
        phys.pitch =
          Math.atan2(-_cascadeScratch.tangentY, _cascadeScratch.tangentAlong) * 0.85;
        phys.roll = 0;
        continue;
      }
    }

    const speed = Math.hypot(phys.vx, phys.vz);
    if (speed > 0.025) {
      const flowYaw = Math.atan2(phys.vx, phys.vz);
      const eddyWobble =
        Math.sin(elapsed * 0.62 + phys.x * 0.25 + bi * 1.4) *
        THREE.MathUtils.lerp(0.28, 0.08, THREE.MathUtils.clamp(speed / 0.65, 0, 1));
      const targetYaw = flowYaw + eddyWobble;
      const yawDiff = Math.atan2(
        Math.sin(targetYaw - phys.yaw),
        Math.cos(targetYaw - phys.yaw),
      );
      const yawRate = 2.1 + speed * 1.8;
      phys.prevYaw = phys.yaw;
      phys.yaw += yawDiff * (1 - Math.exp(-yawRate * dt));
    }

    const yawTurnRate =
      dt > 1e-4
        ? Math.atan2(
            Math.sin(phys.yaw - phys.prevYaw),
            Math.cos(phys.yaw - phys.prevYaw),
          ) / dt
        : 0;
    const speedAccel = dt > 1e-4 ? (speed - phys.lastSpeed) / dt : 0;
    phys.lastSpeed = speed;

    phys.y += (cur.waterY - phys.y) * (1 - Math.exp(-12.0 * dt));
    const chop = 0.72 + cur.turbulence * 0.88;
    phys.bobY =
      (Math.sin(elapsed * 1.95 + phys.x * 0.4 + bi * 1.2) * 0.01 +
        Math.cos(elapsed * 2.85 + phys.z * 0.5 + bi * 0.8) * 0.0055) *
      chop;
    phys.pitch =
      Math.cos(elapsed * 1.42 + phys.z * 0.3 + bi) * 0.036 * chop -
      THREE.MathUtils.clamp(speedAccel * 0.05, -0.04, 0.04);
    phys.roll =
      Math.sin(elapsed * 1.65 + phys.x * 0.3 + bi) * 0.046 * chop +
      THREE.MathUtils.clamp(yawTurnRate * 0.06, -0.07, 0.07);

    const wakePulse =
      0.95 + Math.sin(elapsed * (2.2 + speed * 1.6) + bi) * (0.11 + speed * 0.09);
    phys.wakeScaleX = wakePulse;
    phys.wakeScaleY = wakePulse * (1 + speed * 0.16);
  }

  // 2. Pairwise hull-to-hull separation (2 relaxation passes, zero overlap)
  if (boats.length > 1) {
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < boats.length; i++) {
        const a = boats[i];
        if (a.location !== 'water') continue;
        for (let j = i + 1; j < boats.length; j++) {
          const b = boats[j];
          if (b.location !== 'water') continue;

          if (a.mode === 'cascade' && b.mode === 'cascade') {
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dz = b.z - a.z;
            const dist3 = Math.hypot(dx, dy, dz);
            if (dist3 < PAPER_BOAT_MIN_SEPARATION) {
              const overlap = PAPER_BOAT_MIN_SEPARATION - dist3;
              const acrossSep = a.cascadeAcross <= b.cascadeAcross ? 1 : -1;
              const pushAcross = Math.min(0.18, overlap * 0.55) * acrossSep;
              a.cascadeAcross = THREE.MathUtils.clamp(a.cascadeAcross - pushAcross, -0.68, 0.68);
              b.cascadeAcross = THREE.MathUtils.clamp(b.cascadeAcross + pushAcross, -0.68, 0.68);

              const vSep = a.cascadeV <= b.cascadeV ? 1 : -1;
              const pushV = Math.min(0.03, overlap * 0.05) * vSep;
              a.cascadeV = THREE.MathUtils.clamp(a.cascadeV - pushV, 0, 1);
              b.cascadeV = THREE.MathUtils.clamp(b.cascadeV + pushV, 0, 1);
            }
            continue;
          }

          if (Math.abs(a.y - b.y) > 0.85) continue;

          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const dist = Math.hypot(dx, dz);
          if (dist < PAPER_BOAT_MIN_SEPARATION) {
            const ux = dist > 1e-4 ? dx / dist : Math.cos(i * 1.7);
            const uz = dist > 1e-4 ? dz / dist : Math.sin(i * 1.7);
            const push = (PAPER_BOAT_MIN_SEPARATION - dist) * 0.52;

            if (a.mode === 'float') {
              a.x -= ux * push;
              a.z -= uz * push;
            }
            if (b.mode === 'float') {
              b.x += ux * push;
              b.z += uz * push;
            }

            // Soft elastic-damped tangential deflection along collision normal
            const rvx = b.vx - a.vx;
            const rvz = b.vz - a.vz;
            const relNorm = rvx * ux + rvz * uz;
            if (relNorm < 0) {
              const impulse = relNorm * 0.62;
              if (a.mode === 'float') {
                a.vx += ux * impulse;
                a.vz += uz * impulse;
              }
              if (b.mode === 'float') {
                b.vx -= ux * impulse;
                b.vz -= uz * impulse;
              }
            }

            if (a.mode === 'float') {
              const curA = sampleWhisperingBrookWaterCurrent(a.x, a.z, _currentScratch);
              constrainFloatBoatToObstaclesAndBanks(
                a,
                curA,
                curA.zone === 'spring' ? 'upper' : 'lower',
              );
            }
            if (b.mode === 'float') {
              const curB = sampleWhisperingBrookWaterCurrent(b.x, b.z, _currentScratch);
              constrainFloatBoatToObstaclesAndBanks(
                b,
                curB,
                curB.zone === 'spring' ? 'upper' : 'lower',
              );
            }
          }
        }
      }
    }
  }
}
