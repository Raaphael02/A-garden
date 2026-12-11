import * as THREE from 'three';
import type { AreaId } from '../storage/saveSchema';
import { groundFbm } from './groundScatter';
import {
  WATER_LEVEL_SPRING_SCALE,
  getCurrentWaterLevelOffset,
  getScaledWaterLevelOffset,
  getWaterFlowFactor,
} from './waterLevel';

export const FIRST_MEADOW_SIZE = 210;
export const POND_CENTER = { x: 5.4, z: -2.6 };
export const POND_RADIUS_X = 3.45;
export const POND_RADIUS_Z = 2.75;
/** Basis-Wasserhöhe des Teichs bei Pegel-Offset 0 (siehe waterLevel.ts). */
export const POND_WATER_Y = -0.16;

/** Aktuelle Teich-Wasserhöhe inkl. dynamischem Pegel-Offset. */
export function getPondWaterY(
  offset: number = getCurrentWaterLevelOffset(),
): number {
  return POND_WATER_Y + offset;
}
export const BENCH_KNOLL_CENTER = { x: -4.2, z: -3.4 };

export const TREEHOUSE_DECK_RADIUS = 4.05;
export const TREEHOUSE_DECK_HEIGHT = 2.25;
export const TREEHOUSE_CORNER_POST_OFFSET = 2.68;
export const TREEHOUSE_OAK_POS = { x: -3.6, z: -5.2 };
export const TREEHOUSE_STAIR_HALF_W = 0.95;
export const TREEHOUSE_STAIR_Z_TOP = 3.75;
export const TREEHOUSE_STAIR_Z_BOTTOM = 8.25;
export const SECRET_GROVE_SPRING_CENTER = { x: 2.4, z: -2.2 };
export const SECRET_GROVE_SPRING_RADIUS = 1.72;

// Sunlit Glade landmarks
export const SUNLIT_GLADE_OVERLOOK_CENTER = { x: 14.5, z: -9.5 };
export const SUNLIT_GLADE_OVERLOOK_HEIGHT = 1.05;

// Whispering Brook landmarks
// Bridge centre sits on the stream centreline (streamCenterZ(0) ~= -0.81)
// and its long axis runs across the channel, perpendicular to the local
// flow tangent (slope dz/dx = cos(-0.1) * 0.442 ~= 0.44 at x = 0), so both
// abutments land on dry banks. Previously the axis ran along +x (roughly
// parallel to the flow): both deck ends stayed inside the carved channel,
// the east end below the water surface.
export const WHISPERING_BROOK_BRIDGE_CENTER = { x: 0.0, z: -0.81 };
export const WHISPERING_BROOK_BRIDGE_ROT_Y = Math.atan2(
  1,
  Math.cos(-0.1) * 0.17 * 2.6,
);
export const WHISPERING_BROOK_BRIDGE_HALF_LEN = 3.15;
export const WHISPERING_BROOK_BRIDGE_HALF_W = 1.05;

/** World position of a bridge-local point (three.js rotationY convention:
 * local +x maps to (cos, -sin), local +z maps to (sin, cos)). */
export function getWhisperingBrookBridgeWorldPoint(
  localX: number,
  localZ: number,
): { x: number; z: number } {
  const cos = Math.cos(WHISPERING_BROOK_BRIDGE_ROT_Y);
  const sin = Math.sin(WHISPERING_BROOK_BRIDGE_ROT_Y);
  return {
    x: WHISPERING_BROOK_BRIDGE_CENTER.x + localX * cos + localZ * sin,
    z: WHISPERING_BROOK_BRIDGE_CENTER.z - localX * sin + localZ * cos,
  };
}

/** Inverse of getWhisperingBrookBridgeWorldPoint. */
export function getWhisperingBrookBridgeLocal(
  x: number,
  z: number,
): { localX: number; localZ: number } {
  const cos = Math.cos(WHISPERING_BROOK_BRIDGE_ROT_Y);
  const sin = Math.sin(WHISPERING_BROOK_BRIDGE_ROT_Y);
  const dx = x - WHISPERING_BROOK_BRIDGE_CENTER.x;
  const dz = z - WHISPERING_BROOK_BRIDGE_CENTER.z;
  return {
    localX: dx * cos - dz * sin,
    localZ: dx * sin + dz * cos,
  };
}
export const WHISPERING_BROOK_WATERFALL_POOL = { x: 13.8, z: -13.6 };
export const WHISPERING_BROOK_SPRING_HEAD = { x: 22.6, z: -22.2 };
export const WHISPERING_BROOK_WATERFALL_LIP = { x: 16.0, z: -15.6 };
export const WHISPERING_BROOK_SPRING_AXIS_LEN = Math.hypot(
  WHISPERING_BROOK_WATERFALL_LIP.x - WHISPERING_BROOK_SPRING_HEAD.x,
  WHISPERING_BROOK_WATERFALL_LIP.z - WHISPERING_BROOK_SPRING_HEAD.z,
);

const WB_FLOW_X = -Math.SQRT1_2;
const WB_FLOW_Z = Math.SQRT1_2;
const WB_ACROSS_X = Math.SQRT1_2;
const WB_ACROSS_Z = Math.SQRT1_2;

export function projectToWhisperingBrookSpring(x: number, z: number): {
  along: number;
  across: number;
} {
  const dx = x - WHISPERING_BROOK_SPRING_HEAD.x;
  const dz = z - WHISPERING_BROOK_SPRING_HEAD.z;
  return {
    along: dx * WB_FLOW_X + dz * WB_FLOW_Z,
    across: dx * WB_ACROSS_X + dz * WB_ACROSS_Z,
  };
}

/**
 * Wasserhöhe des Quellkanals über dem Wasserfall. Der Pegel wirkt hier
 * nur mit halber Amplitude (gefasster Fels-Kanal); Geometrie-Builder
 * übergeben `offset = 0` für die Basisform und verschieben das Mesh.
 */
export function getWhisperingBrookSpringWaterSurfaceY(
  along: number,
  offset: number = getCurrentWaterLevelOffset(),
): number {
  const level = getScaledWaterLevelOffset(WATER_LEVEL_SPRING_SCALE, offset);
  const clamped = THREE.MathUtils.clamp(along, -1.0, WHISPERING_BROOK_SPRING_AXIS_LEN + 0.35);
  if (clamped <= 0.15) {
    return 3.18 + level;
  }
  if (clamped <= 9.15) {
    const t = (clamped - 0.15) / 9.0;
    return THREE.MathUtils.lerp(3.18, 2.63, t) + level;
  }
  const lipT = THREE.MathUtils.clamp((clamped - 9.15) / 0.55, 0, 1);
  return THREE.MathUtils.lerp(2.63, 2.40, lipT * lipT) + level;
}

export interface WaterfallCascadePoint {
  x: number;
  y: number;
  z: number;
  along: number;
  across: number;
  halfW: number;
  shelfBump: number;
  tangentAlong: number;
  tangentY: number;
}

function evalCascadeBase(vRaw: number, uSigned: number) {
  const v = THREE.MathUtils.clamp(vRaw, 0, 1);
  const u = THREE.MathUtils.clamp(uSigned, -1, 1);
  const shelfBump = Math.exp(-Math.pow((v - 0.52) / 0.14, 2));
  const alongCenter =
    THREE.MathUtils.lerp(9.08, 11.55, Math.pow(v, 0.88)) + shelfBump * 0.22;
  const yBase = 2.639 - 2.979 * Math.pow(v, 1.72) + shelfBump * 0.09;
  const halfW = 0.84 + 0.34 * Math.pow(v, 0.9);
  const edgeTuck = Math.pow(Math.abs(u), 2.2) * 0.18 * (1 - 0.35 * v);
  const centerBow = (1 - u * u) * 0.12 * Math.sin(v * Math.PI);
  const sinV = Math.sin(v * Math.PI);
  const along = alongCenter + centerBow - edgeTuck;
  const y = yBase - Math.pow(Math.abs(u), 2.0) * 0.05 * sinV;
  return { along, y, halfW, shelfBump };
}

export function evalWhisperingBrookWaterfallCascade(
  vRaw: number,
  acrossWorld: number,
  out?: WaterfallCascadePoint,
): WaterfallCascadePoint {
  const v = THREE.MathUtils.clamp(vRaw, 0, 1);
  const halfW = 0.84 + 0.34 * Math.pow(v, 0.9);
  const u = THREE.MathUtils.clamp(acrossWorld / halfW, -1, 1);
  const cur = evalCascadeBase(v, u);
  const vPrev = evalCascadeBase(Math.max(0, v - 0.015), u);
  const vNext = evalCascadeBase(Math.min(1, v + 0.015), u);
  const dAlong = vNext.along - vPrev.along;
  const dY = vNext.y - vPrev.y;
  const tLen = Math.hypot(dAlong, dY) || 1;
  const clampedAcross = u * cur.halfW;

  const pt: WaterfallCascadePoint = out ?? {
    x: 0,
    y: 0,
    z: 0,
    along: 0,
    across: 0,
    halfW: cur.halfW,
    shelfBump: cur.shelfBump,
    tangentAlong: 0,
    tangentY: 0,
  };
  pt.x =
    WHISPERING_BROOK_SPRING_HEAD.x +
    WB_FLOW_X * cur.along +
    WB_ACROSS_X * clampedAcross;
  pt.y = cur.y;
  pt.z =
    WHISPERING_BROOK_SPRING_HEAD.z +
    WB_FLOW_Z * cur.along +
    WB_ACROSS_Z * clampedAcross;
  pt.along = cur.along;
  pt.across = clampedAcross;
  pt.halfW = cur.halfW;
  pt.shelfBump = cur.shelfBump;
  pt.tangentAlong = dAlong / tLen;
  pt.tangentY = dY / tLen;
  return pt;
}

// Deterministic smooth pseudo-noise helpers for organic terrain sculpting
function wave2D(x: number, z: number): number {
  return (
    Math.sin(x * 0.14 + z * 0.09) * 0.5 +
    Math.cos(x * 0.08 - z * 0.17) * 0.35 +
    Math.sin((x + z) * 0.05) * 0.65
  );
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

const WB_WEST_JUNCTION_X = 6.0;
const WB_WEST_JUNCTION_Z = Math.sin(WB_WEST_JUNCTION_X * 0.17 - 0.1) * 2.6 - 0.55;
const WB_OUTFLOW_P1 = { x: 8.5, z: 2.19 };
const WB_OUTFLOW_P2 = { x: 13.8, z: -5.2 };

export interface BrookOutflowSample {
  x: number;
  z: number;
  tx: number;
  tz: number;
  arcLen: number;
}

function evalCubicBezier(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

export const WHISPERING_BROOK_OUTFLOW_SAMPLES: ReadonlyArray<BrookOutflowSample> = (() => {
  const steps = 28;
  const raw: Array<{ x: number; z: number; arcLen: number }> = [];
  let totalArc = 0;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = evalCubicBezier(
      WB_WEST_JUNCTION_X,
      WB_OUTFLOW_P1.x,
      WB_OUTFLOW_P2.x,
      WHISPERING_BROOK_WATERFALL_POOL.x,
      t,
    );
    const z = evalCubicBezier(
      WB_WEST_JUNCTION_Z,
      WB_OUTFLOW_P1.z,
      WB_OUTFLOW_P2.z,
      WHISPERING_BROOK_WATERFALL_POOL.z,
      t,
    );
    if (i > 0) {
      totalArc += Math.hypot(x - raw[i - 1].x, z - raw[i - 1].z);
    }
    raw.push({ x, z, arcLen: totalArc });
  }
  return raw.map((pt, idx) => {
    const prev = raw[Math.max(0, idx - 1)];
    const next = raw[Math.min(raw.length - 1, idx + 1)];
    const dx = next.x - prev.x;
    const dz = next.z - prev.z;
    const len = Math.hypot(dx, dz) || 1;
    return {
      x: pt.x,
      z: pt.z,
      tx: dx / len,
      tz: dz / len,
      arcLen: pt.arcLen,
    };
  });
})();

/**
 * Center Z coordinate of the winding woodland stream in Whispering Brook for a given X.
 */
export function getWhisperingBrookStreamCenterZ(x: number): number {
  if (x <= WB_WEST_JUNCTION_X) {
    return Math.sin(x * 0.17 - 0.1) * 2.6 - 0.55;
  }
  if (x >= WHISPERING_BROOK_WATERFALL_POOL.x) {
    return WHISPERING_BROOK_WATERFALL_POOL.z;
  }
  for (let i = 0; i < WHISPERING_BROOK_OUTFLOW_SAMPLES.length - 1; i++) {
    const a = WHISPERING_BROOK_OUTFLOW_SAMPLES[i];
    const b = WHISPERING_BROOK_OUTFLOW_SAMPLES[i + 1];
    if (x >= a.x && x <= b.x) {
      const span = b.x - a.x || 1;
      const frac = THREE.MathUtils.clamp((x - a.x) / span, 0, 1);
      return THREE.MathUtils.lerp(a.z, b.z, frac);
    }
  }
  return WHISPERING_BROOK_WATERFALL_POOL.z;
}

export interface BrookChannelMetrics {
  distFromCenter: number;
  nearestX: number;
  nearestZ: number;
}

export function getWhisperingBrookChannelMetrics(
  x: number,
  z: number,
  out?: BrookChannelMetrics,
): BrookChannelMetrics {
  const result: BrookChannelMetrics = out ?? {
    distFromCenter: 0,
    nearestX: x,
    nearestZ: z,
  };

  // West & bridge reach (x <= 6.0)
  const westX = Math.min(x, WB_WEST_JUNCTION_X);
  const westZ = Math.sin(westX * 0.17 - 0.1) * 2.6 - 0.55;
  const slope = Math.cos(westX * 0.17 - 0.1) * 0.17 * 2.6;
  const slopeNorm = Math.hypot(1, slope);
  let bestDist =
    x <= WB_WEST_JUNCTION_X
      ? Math.abs(z - westZ) / slopeNorm
      : Math.hypot(x - westX, z - westZ);
  let bestX = westX;
  let bestZ = westZ;

  // East outflow curve connecting (6.0, 1.52) smoothly into waterfall pool (13.8, -13.6)
  if (x >= 4.2 && z <= 4.5) {
    for (let i = 0; i < WHISPERING_BROOK_OUTFLOW_SAMPLES.length - 1; i++) {
      const a = WHISPERING_BROOK_OUTFLOW_SAMPLES[i];
      const b = WHISPERING_BROOK_OUTFLOW_SAMPLES[i + 1];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const lenSq = vx * vx + vz * vz;
      const proj =
        lenSq > 1e-8
          ? THREE.MathUtils.clamp(((x - a.x) * vx + (z - a.z) * vz) / lenSq, 0, 1)
          : 0;
      const px = a.x + vx * proj;
      const pz = a.z + vz * proj;
      const d = Math.hypot(x - px, z - pz);
      if (d < bestDist) {
        bestDist = d;
        bestX = px;
        bestZ = pz;
      }
    }
  }

  result.distFromCenter = bestDist;
  result.nearestX = bestX;
  result.nearestZ = bestZ;
  return result;
}

const _brookMetricScratch: BrookChannelMetrics = {
  distFromCenter: 0,
  nearestX: 0,
  nearestZ: 0,
};

/**
 * Wasserhöhe von Bach und Wasserfallbecken inkl. dynamischem Pegel
 * (volle Amplitude). Geometrie-Builder nutzen die Basiswerte direkt
 * und verschieben ihre Meshes um den Offset.
 */
export function getWhisperingBrookWaterSurfaceY(
  x: number,
  z: number,
  offset: number = getCurrentWaterLevelOffset(),
): number {
  const poolDist = Math.hypot(
    x - WHISPERING_BROOK_WATERFALL_POOL.x,
    z - WHISPERING_BROOK_WATERFALL_POOL.z,
  );
  if (poolDist < 3.05) {
    const rNorm = THREE.MathUtils.clamp(poolDist / 2.95, 0, 1);
    return THREE.MathUtils.lerp(-0.165, -0.18, Math.pow(rNorm, 1.35)) + offset;
  }
  return -0.18 + offset;
}

export type BrookWaterCurrentZone = 'spring' | 'pool' | 'stream' | 'bank';

export interface BrookWaterCurrentSample {
  zone: BrookWaterCurrentZone;
  vx: number;
  vz: number;
  speed: number;
  waterY: number;
  terrainY: number;
  depth: number;
  turbulence: number;
  distFromCenter: number;
  nearestX: number;
  nearestZ: number;
}

const _currentMetricScratch: BrookChannelMetrics = {
  distFromCenter: 0,
  nearestX: 0,
  nearestZ: 0,
};

const WB_PLUNGE_CENTER = { x: 14.48, z: -14.08 };
const WB_DOWNSTREAM_BASIN = { x: -13.1, z: -2.44 };

/**
 * Unified hydrodynamic water-current sampler for Whispering Brook:
 * covers the upper cliff spring channel, waterfall plunge pool + southern outflow funnel,
 * S-bend chute, bridge narrows, and the tranquil western settling basin
 * behind the stepping stones where the current comes to rest.
 */
export function sampleWhisperingBrookWaterCurrent(
  x: number,
  z: number,
  out?: BrookWaterCurrentSample,
): BrookWaterCurrentSample {
  const sample: BrookWaterCurrentSample = out ?? {
    zone: 'bank',
    vx: 0,
    vz: 0,
    speed: 0,
    waterY: -0.18,
    terrainY: 0,
    depth: 0,
    turbulence: 0,
    distFromCenter: 0,
    nearestX: x,
    nearestZ: z,
  };

  const terrainY = getAreaHeight('whispering-brook', x, z);
  sample.terrainY = terrainY;

  // 1. Upper spring & cliff feeder channel above the waterfall crest
  const { along, across } = projectToWhisperingBrookSpring(x, z);
  if (
    along >= -0.95 &&
    along <= WHISPERING_BROOK_SPRING_AXIS_LEN + 0.3 &&
    Math.abs(across) <= 1.2 &&
    terrainY > 1.25
  ) {
    const springWaterY = getWhisperingBrookSpringWaterSurfaceY(along);
    const depth = Math.max(0, springWaterY - terrainY);
    const bankNorm = THREE.MathUtils.clamp(Math.abs(across) / 1.05, 0, 1);
    const bankFactor = 1 - 0.52 * bankNorm * bankNorm;
    const lipBoost = smoothstep(5.5, WHISPERING_BROOK_SPRING_AXIS_LEN, along);
    const baseSpeed =
      along < 1.0
        ? THREE.MathUtils.lerp(0.16, 0.42, smoothstep(-0.6, 1.0, along))
        : THREE.MathUtils.lerp(0.42, 0.92, lipBoost);
    const speed =
      baseSpeed * bankFactor * getWaterFlowFactor(getCurrentWaterLevelOffset());
    const centerPull = -across * 0.28;
    const dirX = WB_FLOW_X + WB_ACROSS_X * centerPull;
    const dirZ = WB_FLOW_Z + WB_ACROSS_Z * centerPull;
    const dirLen = Math.hypot(dirX, dirZ) || 1;

    sample.zone = depth > 0.01 ? 'spring' : 'bank';
    sample.vx = (dirX / dirLen) * speed;
    sample.vz = (dirZ / dirLen) * speed;
    sample.speed = speed;
    sample.waterY = springWaterY;
    sample.depth = depth;
    sample.turbulence = THREE.MathUtils.clamp(0.2 + lipBoost * 0.65, 0, 1);
    sample.distFromCenter = Math.abs(across);
    sample.nearestX = WHISPERING_BROOK_SPRING_HEAD.x + WB_FLOW_X * along;
    sample.nearestZ = WHISPERING_BROOK_SPRING_HEAD.z + WB_FLOW_Z * along;
    return sample;
  }

  const waterY = getWhisperingBrookWaterSurfaceY(x, z);
  const depth = Math.max(0, waterY - terrainY);
  const metrics = getWhisperingBrookChannelMetrics(x, z, _currentMetricScratch);
  const poolDx = x - WHISPERING_BROOK_WATERFALL_POOL.x;
  const poolDz = z - WHISPERING_BROOK_WATERFALL_POOL.z;
  const poolDist = Math.hypot(poolDx, poolDz);

  sample.waterY = waterY;
  sample.depth = depth;
  sample.distFromCenter = metrics.distFromCenter;
  sample.nearestX = metrics.nearestX;
  sample.nearestZ = metrics.nearestZ;

  // Downstream tangent vector along the main brook channel (pool -> S-bend -> west)
  let streamTx: number;
  let streamTz: number;
  let streamSpeed: number;
  let streamTurb: number;

  if (x > WB_WEST_JUNCTION_X) {
    // Interpolate reverse tangent along WHISPERING_BROOK_OUTFLOW_SAMPLES (pool -> junction)
    let bestSeg = 0;
    let bestSegDist = Infinity;
    let bestProj = 0;
    for (let i = 0; i < WHISPERING_BROOK_OUTFLOW_SAMPLES.length - 1; i++) {
      const a = WHISPERING_BROOK_OUTFLOW_SAMPLES[i];
      const b = WHISPERING_BROOK_OUTFLOW_SAMPLES[i + 1];
      const vx = b.x - a.x;
      const vz = b.z - a.z;
      const lenSq = vx * vx + vz * vz;
      const proj =
        lenSq > 1e-8
          ? THREE.MathUtils.clamp(((x - a.x) * vx + (z - a.z) * vz) / lenSq, 0, 1)
          : 0;
      const d = Math.hypot(x - (a.x + vx * proj), z - (a.z + vz * proj));
      if (d < bestSegDist) {
        bestSegDist = d;
        bestSeg = i;
        bestProj = proj;
      }
    }
    const sa = WHISPERING_BROOK_OUTFLOW_SAMPLES[bestSeg];
    const sb = WHISPERING_BROOK_OUTFLOW_SAMPLES[bestSeg + 1];
    const txUp = THREE.MathUtils.lerp(sa.tx, sb.tx, bestProj);
    const tzUp = THREE.MathUtils.lerp(sa.tz, sb.tz, bestProj);
    const tLen = Math.hypot(txUp, tzUp) || 1;
    streamTx = -txUp / tLen;
    streamTz = -tzUp / tLen;

    // Faster down the steeper upper S-bend chute, calmer around wide bend at junction (x ~ 6)
    const chuteWeight = smoothstep(7.2, 12.2, x) * (1 - smoothstep(12.8, 14.2, x));
    const wideGlide = 1 - smoothstep(2.0, 4.8, Math.abs(x - 6.2));
    streamSpeed = 0.38 + chuteWeight * 0.34 - wideGlide * 0.1;
    streamTurb = 0.22 + chuteWeight * 0.38;
  } else {
    const slope = Math.cos(x * 0.17 - 0.1) * 0.17 * 2.6;
    const len = Math.hypot(1, slope) || 1;
    streamTx = -1 / len;
    streamTz = -slope / len;

    // Faster through the narrow bridge arch (x ~ 0), calmer in wider woodland reaches
    const bridgeVenturi = Math.exp(-Math.pow(x / 2.2, 2));
    const riffle = Math.exp(-Math.pow((x + 6.8) / 1.8, 2));
    const downstreamCalm = smoothstep(-10.0, -13.2, x);
    streamSpeed =
      THREE.MathUtils.lerp(0.32, 0.13, downstreamCalm) +
      bridgeVenturi * 0.28 +
      riffle * 0.12;
    streamTurb = 0.14 + bridgeVenturi * 0.28 + riffle * 0.14 - downstreamCalm * 0.08;
  }

  // Parabolic cross-stream profile (fastest in thalweg center, calmer near banks)
  const channelBankNorm = THREE.MathUtils.clamp(metrics.distFromCenter / 1.25, 0, 1);
  const crossProfile = 1 - 0.56 * channelBankNorm * channelBankNorm;

  // Gentle centering vector keeping craft away from scraping banks
  const toCenterX = metrics.nearestX - x;
  const toCenterZ = metrics.nearestZ - z;
  const centerPullWeight = smoothstep(0.18, 1.05, metrics.distFromCenter) * 0.42;
  let dirStreamX = streamTx + toCenterX * centerPullWeight;
  let dirStreamZ = streamTz + toCenterZ * centerPullWeight;
  const dirStreamLen = Math.hypot(dirStreamX, dirStreamZ) || 1;
  dirStreamX /= dirStreamLen;
  dirStreamZ /= dirStreamLen;

  let finalStreamVx = dirStreamX * streamSpeed * crossProfile;
  let finalStreamVz = dirStreamZ * streamSpeed * crossProfile;

  // Tranquil settling basin around (-13.1, -2.44), the brook's downstream
  // end behind the stepping stones. The current decays into a gentle sink
  // toward the basin centre proportional to the offset from the centre, so
  // the speed tends to zero there and floating craft glide in, slow down
  // and come to rest bobbing in calm, reachable water. (The previous
  // constant-speed swirl around a fixed ring was a closed orbit: boats
  // circled endlessly with
  // no way out.) The sink also keeps craft from drifting out past the
  // playable valley or into the western willow at (-16.2, -1.4).
  if (x < -10.4) {
    const basinWeight = smoothstep(-10.6, -13.0, x);
    const ex = x - WB_DOWNSTREAM_BASIN.x;
    const ez = z - WB_DOWNSTREAM_BASIN.z;
    // No tangential component: even a weak swirl would keep a cluster of
    // resting boats slowly orbiting the centre forever.
    let basinVx = -ex * 0.1;
    let basinVz = -ez * 0.1;
    const basinSpeed = Math.hypot(basinVx, basinVz);
    if (basinSpeed > 0.13) {
      const capScale = 0.13 / basinSpeed;
      basinVx *= capScale;
      basinVz *= capScale;
    }
    finalStreamVx = THREE.MathUtils.lerp(finalStreamVx, basinVx, basinWeight);
    finalStreamVz = THREE.MathUtils.lerp(finalStreamVz, basinVz, basinWeight);
  }

  // 2. Waterfall pool zone with radial plunge push, dipolar bay eddies, and outflow funnel
  if (poolDist < 3.05) {
    const pDx = x - WB_PLUNGE_CENTER.x;
    const pDz = z - WB_PLUNGE_CENTER.z;
    const pDist = Math.hypot(pDx, pDz) || 0.001;
    const radX = pDx / pDist;
    const radZ = pDz / pDist;

    // Dipolar basin circulation: water fans radially from the plunge, swirls around both
    // west (counter-clockwise) and east (clockwise) bays, and converges at the southern outflow
    const normPoolX = poolDx / (poolDist || 1);
    const normPoolZ = poolDz / (poolDist || 1);
    // Split axis runs diagonally along waterfall flow (-0.707, +0.707) -> signed side via cross
    const sideSign = poolDx * WB_FLOW_Z - poolDz * WB_FLOW_X >= 0 ? -1 : 1;
    const eddyTx = normPoolZ * sideSign;
    const eddyTz = -normPoolX * sideSign;

    // Southern outflow mouth around (13.6, -10.85) pulls water into the stream bend
    const mouthDx = 13.55 - x;
    const mouthDz = -10.85 - z;
    const mouthLen = Math.hypot(mouthDx, mouthDz) || 1;
    const mouthPull = smoothstep(-13.8, -10.8, z) * (1 - smoothstep(0.6, 2.5, Math.abs(x - 13.6)));

    const plungeForce = Math.exp(-Math.pow(pDist / 1.15, 2)) * 0.92;
    const curtainZone =
      along > 10.4 && along < 11.85 && Math.abs(across) < 1.35
        ? smoothstep(11.85, 11.2, along) * (1 - smoothstep(0.85, 1.35, Math.abs(across)))
        : 0;
    const eddySpeed = THREE.MathUtils.lerp(0.11, 0.19, 1 - smoothstep(1.2, 2.7, poolDist));
    // Gentle downstream drift along pool axis toward southern mouth so sheltered bays still slowly feed the brook
    const basinDriftZ = 0.09;
    const poolVx =
      radX * plungeForce +
      WB_FLOW_X * curtainZone * 0.65 +
      eddyTx * eddySpeed * (1 - mouthPull * 0.55) +
      (mouthDx / mouthLen) * mouthPull * 0.3;
    const poolVz =
      radZ * plungeForce +
      WB_FLOW_Z * curtainZone * 0.65 +
      eddyTz * eddySpeed * (1 - mouthPull * 0.55) +
      (mouthDz / mouthLen) * mouthPull * 0.3 +
      basinDriftZ;

    // Soft containment inside shallow pool perimeter (except southern outflow throat)
    const rimPush =
      poolDist > 2.15 && mouthPull < 0.45
        ? smoothstep(2.15, 2.75, poolDist) * 0.28
        : 0;
    const poolCompVx = poolVx - normPoolX * rimPush;
    const poolCompVz = poolVz - normPoolZ * rimPush;

    // Blend seamlessly into the outflow stream near the southern mouth
    const outflowBlend =
      smoothstep(-12.0, -10.55, z) * (1 - smoothstep(0.45, 1.55, metrics.distFromCenter));
    const flowFactor = getWaterFlowFactor(getCurrentWaterLevelOffset());
    const finalVx =
      THREE.MathUtils.lerp(poolCompVx, finalStreamVx, outflowBlend) * flowFactor;
    const finalVz =
      THREE.MathUtils.lerp(poolCompVz, finalStreamVz, outflowBlend) * flowFactor;
    const finalSpeed = Math.hypot(finalVx, finalVz);

    sample.zone = depth > 0.01 ? 'pool' : 'bank';
    sample.vx = finalVx;
    sample.vz = finalVz;
    sample.speed = finalSpeed;
    sample.turbulence = THREE.MathUtils.clamp(
      0.14 + Math.exp(-Math.pow(pDist / 1.45, 2)) * 0.8 + outflowBlend * 0.2,
      0,
      1,
    );
    return sample;
  }

  if (metrics.distFromCenter < 1.52) {
    const flowFactor = getWaterFlowFactor(getCurrentWaterLevelOffset());
    finalStreamVx *= flowFactor;
    finalStreamVz *= flowFactor;
    const finalSpeed = Math.hypot(finalStreamVx, finalStreamVz);
    sample.zone = depth > 0.01 ? 'stream' : 'bank';
    sample.vx = finalStreamVx;
    sample.vz = finalStreamVz;
    sample.speed = finalSpeed;
    sample.turbulence = THREE.MathUtils.clamp(streamTurb * crossProfile, 0.06, 0.85);
    return sample;
  }

  sample.zone = 'bank';
  sample.vx = 0;
  sample.vz = 0;
  sample.speed = 0;
  sample.turbulence = 0;
  return sample;
}

/**
 * Organic radial modulation of the pond contour so it reads naturally
 * rather than as a geometric ellipse.
 */
export function getPondContourScale(angle: number): number {
  return (
    1 +
    0.065 * Math.sin(angle * 3 + 0.45) +
    0.04 * Math.cos(angle * 5 - 0.8) +
    0.025 * Math.sin(angle * 2 - 1.1)
  );
}

/**
 * Normalized radial distance from pond center (1.0 = nominal pond shoreline).
 */
export function getNormalizedPondDistance(x: number, z: number): number {
  const dx = x - POND_CENTER.x;
  const dz = z - POND_CENTER.z;
  const angle = Math.atan2(dz, dx);
  const contour = getPondContourScale(angle);
  const nx = dx / (POND_RADIUS_X * contour);
  const nz = dz / (POND_RADIUS_Z * contour);
  return Math.hypot(nx, nz);
}

/**
 * Computes the exact ground elevation Y at world coordinates (x, z)
 * for "Die erste Wiese". Inner clearing (<13m) is preserved identically for existing saves;
 * outer meadow expands out to r~26m with sunlit overlook knolls and woodland transitions.
 */
export function getFirstMeadowHeight(x: number, z: number): number {
  const distFromOrigin = Math.hypot(x, z);

  // Gentle micro-undulation across the playable meadow
  const gentleRoll =
    Math.sin(x * 0.22) * Math.cos(z * 0.2) * 0.11 +
    Math.sin(x * 0.45 + z * 0.35) * 0.04;

  // Softly elevated knoll for the bench & old tree
  const benchDist = Math.hypot(
    x - BENCH_KNOLL_CENTER.x,
    z - BENCH_KNOLL_CENTER.z,
  );
  const benchKnoll = (1 - smoothstep(0.5, 5.2, benchDist)) * 0.42;

  // Natural shallow basin for the garden pond with level 360-degree shoreline
  const pondNormDist = getNormalizedPondDistance(x, z);
  const pondDepth = (1 - smoothstep(0.32, 1.18, pondNormDist)) * -0.58;
  const rollAttenuation = smoothstep(0.75, 1.45, pondNormDist);

  // Outer meadow viewpoints (zero effect inside inner r < 12.8m so existing saves stay flush)
  const outerExploreMask = smoothstep(13.2, 17.5, distFromOrigin);
  const sunOverlookDist = Math.hypot(x - 16.5, z - -13.5);
  const sunOverlookRise =
    outerExploreMask * (1 - smoothstep(1.2, 6.8, sunOverlookDist)) * 0.95;

  const westKnollDist = Math.hypot(x - -17.5, z - 11.8);
  const westKnollRise =
    outerExploreMask * (1 - smoothstep(1.0, 6.2, westKnollDist)) * 0.72;

  // Distant rolling hills framing the expanded 48m meadow clearing
  const hillMask = smoothstep(46.0, 84.0, distFromOrigin);
  const outerHills =
    hillMask *
    (3.1 +
      wave2D(x * 0.44, z * 0.44) * 2.5 +
      Math.max(0, Math.sin(Math.atan2(z, x) * 3.0 + 0.7)) * 1.9);

  // Far rim framing the 210m horizon
  const farRim = smoothstep(68, 102, distFromOrigin) * 4.2;

  // Walkable scenic outer ridge overlooks (r ~ 34m)
  const outerSouthRidge =
    smoothstep(24, 30, distFromOrigin) *
    (1 - smoothstep(2.5, 9.5, Math.hypot(x - 22.0, z - 24.0))) *
    1.15;

  return (
    gentleRoll * rollAttenuation +
    benchKnoll +
    pondDepth +
    sunOverlookRise +
    westKnollRise +
    outerSouthRidge +
    outerHills +
    farRim
  );
}

/**
 * Computes approximate terrain surface normal at (x, z) for aligning stones/props.
 */
export function getFirstMeadowNormal(
  x: number,
  z: number,
  target: THREE.Vector3,
): THREE.Vector3 {
  const eps = 0.15;
  const hL = getFirstMeadowHeight(x - eps, z);
  const hR = getFirstMeadowHeight(x + eps, z);
  const hD = getFirstMeadowHeight(x, z - eps);
  const hU = getFirstMeadowHeight(x, z + eps);
  return target.set(hL - hR, 2 * eps, hD - hU).normalize();
}

const _colorLush = new THREE.Color('#7fa95e');
const _colorSunlit = new THREE.Color('#9bc071');
const _colorCoolSage = new THREE.Color('#6b935b');
const _colorShoreEarth = new THREE.Color('#7a7d58');
const _colorPondBed = new THREE.Color('#64654f');
const _colorDistantHill = new THREE.Color('#7e9f76');

/**
 * Aperiodisches Flecken-Feld für die Boden-Vertexfarben (Paket D).
 *
 * Vorher: `sin(x*0,31+0,4) * cos(z*0,27-0,3)` – exakt dieselbe
 * Formel in allen 9 Welten, ein perfektes Schachbrett mit
 * 20,3 m × 23,3 m Periode. Zusammen mit der Texturkachelung war das
 * die stärkste sichtbare Wiederholung des Bodens. Jetzt: rotiertes,
 * domänen-verzerrtes FBM mit eigenem Seed/Maßstab je Welt; die
 * Fleckengröße ist inkommensurabel zu Kachel- und Makro-Maß.
 */
const GROUND_PATCH_PARAMS: Record<
  AreaId,
  { seed: number; scaleMeters: number; rotation: number }
> = {
  'first-meadow': { seed: 0x1a2b, scaleMeters: 11.7, rotation: 0.41 },
  'memory-forest': { seed: 0x2c3d, scaleMeters: 9.1, rotation: -0.73 },
  'evening-field': { seed: 0x3e4f, scaleMeters: 13.9, rotation: 1.02 },
  treehouse: { seed: 0x4f50, scaleMeters: 8.3, rotation: -0.28 },
  'star-garden': { seed: 0x5061, scaleMeters: 15.1, rotation: 0.87 },
  greenhouse: { seed: 0x6172, scaleMeters: 7.7, rotation: -1.14 },
  'secret-grove': { seed: 0x7283, scaleMeters: 10.3, rotation: 0.19 },
  'sunlit-glade': { seed: 0x8394, scaleMeters: 12.3, rotation: -0.59 },
  'whispering-brook': { seed: 0x94a5, scaleMeters: 9.7, rotation: 1.27 },
};

/** Fleckenwert 0..1 (Mittel ~0,5) für die Boden-Grundfarbe einer Welt. */
export function groundPatchNoise(areaId: AreaId, x: number, z: number): number {
  const params = GROUND_PATCH_PARAMS[areaId] ?? GROUND_PATCH_PARAMS['first-meadow'];
  const cos = Math.cos(params.rotation);
  const sin = Math.sin(params.rotation);
  const rx = x * cos - z * sin;
  const rz = x * sin + z * cos;
  const inv = 1 / params.scaleMeters;
  const warpX =
    (groundFbm(rx * inv * 0.47 + 23.1, rz * inv * 0.47 - 9.4, params.seed ^ 0x77aa, 2) - 0.5) *
    params.scaleMeters *
    0.34;
  const warpZ =
    (groundFbm(rx * inv * 0.47 - 14.6, rz * inv * 0.47 + 18.2, params.seed ^ 0x33cc, 2) - 0.5) *
    params.scaleMeters *
    0.34;
  const n =
    groundFbm((rx + warpX) * inv, (rz + warpZ) * inv, params.seed, 3) * 0.72 +
    groundFbm((rx - warpZ) * inv * 0.41, (rz + warpX) * inv * 0.41, params.seed ^ 0x55e1, 2) *
      0.28;
  return Math.min(1, Math.max(0, (n - 0.5) * 1.55 + 0.5));
}

/**
 * Computes natural vertex tinting for the First Meadow based on elevation,
 * moisture near the pond basin, and distance from the central clearing.
 */
function getFirstMeadowVertexColor(
  x: number,
  z: number,
  height: number,
  target: THREE.Color,
): THREE.Color {
  const distFromOrigin = Math.hypot(x, z);
  const pondNormDist = getNormalizedPondDistance(x, z);

  // Aperiodische Sonnen-/Schattenflecken (groundPatchNoise statt
  // Sinus-Schachbrett); etwas stärkerer Kontrast für schwaches Licht.
  const patchWave = groundPatchNoise('first-meadow', x, z);
  target.copy(_colorLush).lerp(_colorSunlit, patchWave * 0.72);

  // Subtle cooler sage in lower folds
  const coolMix = smoothstep(0.15, -0.18, height) * 0.45;
  target.lerp(_colorCoolSage, coolMix);

  // Warm sunlit crest on knolls
  const crestMix =
    smoothstep(0.2, 0.65, height) * (1 - smoothstep(24, 34, distFromOrigin));
  target.lerp(_colorSunlit, crestMix * 0.45);

  // Pond shoreline and submerged basin earth tones
  const shoreMask = 1 - smoothstep(0.82, 1.24, pondNormDist);
  target.lerp(_colorShoreEarth, shoreMask * 0.72);

  const bedMask = 1 - smoothstep(0.28, 0.78, pondNormDist);
  target.lerp(_colorPondBed, bedMask * 0.85);

  // Softly muted greens on distant perimeter hills to blend with horizon fog
  const hillFade = smoothstep(32, 78, distFromOrigin);
  target.lerp(_colorDistantHill, hillFade * 0.6);

  return target;
}

const _forestMoss = new THREE.Color('#608e54');
const _forestShade = new THREE.Color('#4e7449');
const _eveningMeadow = new THREE.Color('#8daa5e');
const _eveningGold = new THREE.Color('#b6b267');
const _eveningHeather = new THREE.Color('#8e8496');
const _starSage = new THREE.Color('#628473');
const _starSlate = new THREE.Color('#546a70');
const _greenhouseGrass = new THREE.Color('#7ca362');
const _greenhouseLoam = new THREE.Color('#6f5e4b');
const _treehouseGold = new THREE.Color('#95ae5d');
const _treehouseOak = new THREE.Color('#7a8e4e');
const _treehouseDeckSoil = new THREE.Color('#8c744f');
const _secretEmerald = new THREE.Color('#5a986d');
const _secretBlossom = new THREE.Color('#82aa82');
const _secretSpringShore = new THREE.Color('#648276');
const _gladeSunGold = new THREE.Color('#9ec16a');
const _gladeBirchMeadow = new THREE.Color('#78a65a');
const _brookMossBank = new THREE.Color('#5d8e5b');
const _brookPebbleBed = new THREE.Color('#686d60');
const _brookValleyGreen = new THREE.Color('#558052');

export function getAreaHeight(areaId: AreaId, x: number, z: number): number {
  if (areaId === 'first-meadow') {
    return getFirstMeadowHeight(x, z);
  }

  const dist = Math.hypot(x, z);
  const hillStart = areaId === 'star-garden' ? 42.0 : 46.0;
  const hillEnd = areaId === 'star-garden' ? 78.0 : 84.0;
  const hillMask = smoothstep(hillStart, hillEnd, dist);
  const outerHills =
    hillMask * (2.9 + wave2D(x * 0.46, z * 0.46) * 2.3);
  const farRim = smoothstep(68, 102, dist) * 4.0;

  if (areaId === 'memory-forest') {
    const mossyRoll =
      Math.sin(x * 0.22) * Math.cos(z * 0.21) * 0.16 +
      Math.cos((x - z) * 0.14) * 0.1;
    const clearingFlatten = smoothstep(3.5, 11.0, dist);
    const northLookout =
      (1 - smoothstep(1.5, 6.2, Math.hypot(x - -14.0, z - -14.5))) * 0.85;
    return (
      mossyRoll * clearingFlatten +
      northLookout +
      outerHills * 1.2 +
      farRim
    );
  }

  if (areaId === 'evening-field') {
    const slope =
      Math.sin(x * 0.16 + 0.5) * 0.24 +
      Math.cos(z * 0.19) * 0.16;
    const ridgeRise =
      (1 - smoothstep(1.8, 7.5, Math.hypot(x - 14.5, z - -13.0))) * 1.05;
    return slope * smoothstep(2.4, 14.0, dist) + ridgeRise + outerHills + farRim;
  }

  if (areaId === 'star-garden') {
    // Shallow center reflection basin for moon water + broad outer stone terrace
    const basin = (1 - smoothstep(1.3, 2.35, dist)) * -0.24;
    const outerRoll =
      Math.sin(x * 0.18) *
      Math.cos(z * 0.18) *
      0.12 *
      smoothstep(10.5, 19.0, dist);
    return basin + outerRoll + outerHills * 0.9 + farRim;
  }

  if (areaId === 'treehouse') {
    // Natural mossy forest floor underneath the elevated stilted treehouse + gnarled oak root mound
    const oakMoundDist = Math.hypot(x - TREEHOUSE_OAK_POS.x, z - TREEHOUSE_OAK_POS.z);
    const oakRootRise = (1 - smoothstep(1.2, 4.2, oakMoundDist)) * 0.34;
    const outerRoll =
      Math.sin(x * 0.19) * Math.cos(z * 0.18) * 0.16 * smoothstep(5.5, 16.5, dist);
    return oakRootRise + outerRoll + outerHills * 1.1 + farRim;
  }

  if (areaId === 'secret-grove') {
    const springDist = Math.hypot(
      x - SECRET_GROVE_SPRING_CENTER.x,
      z - SECRET_GROVE_SPRING_CENTER.z,
    );
    const springBasin =
      (1 - smoothstep(0.6, SECRET_GROVE_SPRING_RADIUS + 0.35, springDist)) * -0.34;
    const clearingRoll =
      Math.sin(x * 0.21) * Math.cos(z * 0.19) * 0.14 * smoothstep(3.0, 13.0, dist);
    const easternBlossomSlope =
      (1 - smoothstep(1.5, 6.5, Math.hypot(x - 14.0, z - 6.0))) * 0.65;
    return (
      springBasin +
      clearingRoll +
      easternBlossomSlope +
      outerHills * 1.25 +
      farRim
    );
  }

  if (areaId === 'sunlit-glade') {
    const meadowWave =
      Math.sin(x * 0.18 + 0.3) * Math.cos(z * 0.16 - 0.2) * 0.2 +
      Math.sin(x * 0.09 - z * 0.11) * 0.18;
    const overlookDist = Math.hypot(
      x - SUNLIT_GLADE_OVERLOOK_CENTER.x,
      z - SUNLIT_GLADE_OVERLOOK_CENTER.z,
    );
    const overlookPlateau =
      (1 - smoothstep(2.6, 7.2, overlookDist)) * SUNLIT_GLADE_OVERLOOK_HEIGHT;
    const centerFlatten = smoothstep(2.5, 9.5, dist);
    return meadowWave * centerFlatten + overlookPlateau + outerHills + farRim;
  }

  if (areaId === 'whispering-brook') {
    const distFromStream = getWhisperingBrookChannelMetrics(
      x,
      z,
      _brookMetricScratch,
    ).distFromCenter;
    const streamCarve = (1 - smoothstep(0.55, 2.25, distFromStream)) * -0.46;

    const poolDist = Math.hypot(
      x - WHISPERING_BROOK_WATERFALL_POOL.x,
      z - WHISPERING_BROOK_WATERFALL_POOL.z,
    );
    const poolCarve = (1 - smoothstep(1.85, 3.45, poolDist)) * -0.46;
    const poolDeepKolk = (1 - smoothstep(0.5, 2.2, poolDist)) * -0.22;
    const waterBasinCarve = Math.min(streamCarve, poolCarve) + poolDeepKolk;

    // Continuous rocky spring ridge & carved upper feeder channel behind the waterfall
    const { along, across } = projectToWhisperingBrookSpring(x, z);
    const frontMask = 1 - smoothstep(9.05, 11.15, along);
    const backMask = smoothstep(-9.4, -3.2, along);
    const sideMask = 1 - smoothstep(2.6, 6.8, Math.abs(across));
    const ridgeSlopeDrop = THREE.MathUtils.clamp(along, 0, 9.2) * 0.062;
    const ridgeShelf = frontMask * backMask * sideMask * Math.max(0, 3.45 - ridgeSlopeDrop);

    const rearCleftWall =
      backMask *
      (1 - smoothstep(-2.4, -0.55, along)) *
      (1 - smoothstep(1.8, 5.6, Math.abs(across))) *
      1.35;

    const channelMask =
      smoothstep(-1.4, -0.15, along) *
      (1 - smoothstep(9.05, 10.15, along)) *
      (1 - smoothstep(0.68, 1.85, Math.abs(across)));
    const springPoolMask = 1 - smoothstep(0.95, 2.35, Math.hypot(along, across));
    const springCarve = Math.max(channelMask * 0.58, springPoolMask * 0.72) * frontMask;

    const waterfallCliff = ridgeShelf + rearCleftWall - springCarve;

    const bankRoll =
      Math.sin(x * 0.2) * Math.cos(z * 0.22) * 0.14 * smoothstep(2.2, 5.5, distFromStream);

    return (
      waterBasinCarve +
      waterfallCliff +
      bankRoll +
      outerHills * 1.18 +
      farRim
    );
  }

  // Greenhouse: calm cultivated loam floor inside octagonal glasshouse + lush outer grounds
  const ghHillMask = smoothstep(38, 74, dist);
  const ghOuterHills = ghHillMask * (2.5 + wave2D(x * 0.48, z * 0.48) * 2.1);
  const ghFarRim = smoothstep(64, 98, dist) * 3.4;
  const outsideRoll =
    Math.sin(x * 0.2) * Math.cos(z * 0.2) * 0.14 * smoothstep(9.2, 16.0, dist);
  return outsideRoll + ghOuterHills * 0.9 + ghFarRim;
}

export const FIRST_MEADOW_GLADE_BRIDGE_POS = { x: 14.0, z: -10.8, rotY: 0.62 };
export const FIRST_MEADOW_GLADE_BRIDGE_HALF_LEN = 1.55;
export const FIRST_MEADOW_GLADE_BRIDGE_HALF_W = 0.74;

export function getFirstMeadowGladeBridgeDeckY(localX: number): number {
  const cos = Math.cos(FIRST_MEADOW_GLADE_BRIDGE_POS.rotY);
  const sin = Math.sin(FIRST_MEADOW_GLADE_BRIDGE_POS.rotY);
  // three.js rotationY: local +x maps to world (cos, -sin). The z signs
  // were previously mirrored, which sampled the bank heights on the wrong
  // side of the slope: the east deck end sat ~0.37 m under the terrain
  // ("bridge stuck in the ground") and the west end floated ~0.30 m.
  const worldAx =
    FIRST_MEADOW_GLADE_BRIDGE_POS.x -
    FIRST_MEADOW_GLADE_BRIDGE_HALF_LEN * cos;
  const worldAz =
    FIRST_MEADOW_GLADE_BRIDGE_POS.z +
    FIRST_MEADOW_GLADE_BRIDGE_HALF_LEN * sin;
  const worldBx =
    FIRST_MEADOW_GLADE_BRIDGE_POS.x +
    FIRST_MEADOW_GLADE_BRIDGE_HALF_LEN * cos;
  const worldBz =
    FIRST_MEADOW_GLADE_BRIDGE_POS.z -
    FIRST_MEADOW_GLADE_BRIDGE_HALF_LEN * sin;
  const heightA = getFirstMeadowHeight(worldAx, worldAz);
  const heightB = getFirstMeadowHeight(worldBx, worldBz);
  const t = THREE.MathUtils.clamp(
    (localX + FIRST_MEADOW_GLADE_BRIDGE_HALF_LEN) /
      (FIRST_MEADOW_GLADE_BRIDGE_HALF_LEN * 2),
    0,
    1,
  );
  const bankBaseY = THREE.MathUtils.lerp(heightA, heightB, t);
  const u = THREE.MathUtils.clamp(
    localX / FIRST_MEADOW_GLADE_BRIDGE_HALF_LEN,
    -1,
    1,
  );
  return bankBaseY + 0.015 + (1 - u * u) * 0.34;
}

export function getWhisperingBrookBridgeDeckY(localX: number): number {
  const leftEnd = getWhisperingBrookBridgeWorldPoint(
    -WHISPERING_BROOK_BRIDGE_HALF_LEN,
    0,
  );
  const rightEnd = getWhisperingBrookBridgeWorldPoint(
    WHISPERING_BROOK_BRIDGE_HALF_LEN,
    0,
  );
  const leftBankY = getAreaHeight('whispering-brook', leftEnd.x, leftEnd.z);
  const rightBankY = getAreaHeight('whispering-brook', rightEnd.x, rightEnd.z);
  const t = THREE.MathUtils.clamp(
    (localX + WHISPERING_BROOK_BRIDGE_HALF_LEN) /
      (WHISPERING_BROOK_BRIDGE_HALF_LEN * 2),
    0,
    1,
  );
  const bankBaseY = THREE.MathUtils.lerp(leftBankY, rightBankY, t);
  const u = THREE.MathUtils.clamp(
    localX / WHISPERING_BROOK_BRIDGE_HALF_LEN,
    -1,
    1,
  );
  return bankBaseY + 0.04 + (1 - u * u) * 0.56;
}

export interface WhisperingBrookSteppingStoneSpec {
  id: string;
  idx: number;
  x: number;
  z: number;
  dzOffset: number;
  terrainY: number;
  topY: number;
  topRadius: number;
  obRadius: number;
  slabDepth: number;
  rotY: number;
  inWater: boolean;
}

export interface BrookSteppingStoneMetrics {
  onPath: boolean;
  distToPath: number;
  surfaceY: number;
  nearestX: number;
  nearestZ: number;
}

export const WHISPERING_BROOK_STEPPING_STONES: ReadonlyArray<WhisperingBrookSteppingStoneSpec> =
  (() => {
    const baseX = -10.85;
    const rawSpecs: ReadonlyArray<{
      dx: number;
      dzOffset: number;
      topY: number;
      topRadius: number;
      obRadius: number;
      minBottomY: number;
      rotY: number;
    }> = [
      { dx: -1.15, dzOffset: -2.18, topY: 0.035, topRadius: 0.48, obRadius: 0.42, minBottomY: -0.14, rotY: 0.35 },
      // Spacing is evened out so every adjacent pair of stone tops nearly
      // touches (max nominal edge gap ~0.02 m between the middle stones,
      // previously ~0.22 m): the crossing is stepped stone to stone, with
      // no invisible walkable lane bridging a visible gap.
      { dx: -0.78, dzOffset: -1.26, topY: 0.035, topRadius: 0.46, obRadius: 0.40, minBottomY: -0.38, rotY: 1.42 },
      { dx: -0.30, dzOffset: -0.40, topY: 0.050, topRadius: 0.45, obRadius: 0.36, minBottomY: -0.56, rotY: 2.38 },
      { dx: 0.30, dzOffset: 0.40, topY: 0.050, topRadius: 0.45, obRadius: 0.36, minBottomY: -0.56, rotY: 0.92 },
      { dx: 0.78, dzOffset: 1.26, topY: 0.035, topRadius: 0.46, obRadius: 0.40, minBottomY: -0.38, rotY: 1.98 },
      { dx: 1.15, dzOffset: 2.18, topY: 0.035, topRadius: 0.48, obRadius: 0.42, minBottomY: -0.14, rotY: 2.86 },
    ];

    return rawSpecs.map((spec, idx) => {
      const x = baseX + spec.dx;
      const z = getWhisperingBrookStreamCenterZ(x) + spec.dzOffset;
      const metrics = getWhisperingBrookChannelMetrics(x, z);
      const streamCarve = (1 - smoothstep(0.55, 2.25, metrics.distFromCenter)) * -0.46;
      const bankRoll =
        Math.sin(x * 0.2) *
        Math.cos(z * 0.22) *
        0.14 *
        smoothstep(2.2, 5.5, metrics.distFromCenter);
      const terrainY = streamCarve + bankRoll;
      const bottomY = Math.min(spec.minBottomY, terrainY - 0.10);
      return {
        id: `brook-step-stone-${idx}`,
        idx,
        x,
        z,
        dzOffset: spec.dzOffset,
        terrainY,
        topY: spec.topY,
        topRadius: spec.topRadius,
        obRadius: spec.obRadius,
        slabDepth: spec.topY - bottomY,
        rotY: spec.rotY,
        inWater: terrainY < -0.20,
      };
    });
  })();

/**
 * Distance-to-centreline metric for the stepping-stone crossing. This is a
 * keep-clear / placement-exclusion measure only; walkability is governed by
 * the per-stone support discs from getWhisperingBrookSteppingStoneSupport,
 * not by this lane.
 */
export function getWhisperingBrookSteppingStoneMetrics(
  x: number,
  z: number,
  out?: BrookSteppingStoneMetrics,
): BrookSteppingStoneMetrics {
  const target = out ?? {
    onPath: false,
    distToPath: 99,
    surfaceY: 0,
    nearestX: 0,
    nearestZ: 0,
  };

  if (x < -14.0 || x > -7.5 || z < -7.5 || z > 1.5) {
    target.onPath = false;
    target.distToPath = 99;
    target.surfaceY = 0;
    target.nearestX = x;
    target.nearestZ = z;
    return target;
  }

  let bestDistSq = Infinity;
  let bestX = x;
  let bestZ = z;
  let bestY = 0;

  for (let i = 0; i < WHISPERING_BROOK_STEPPING_STONES.length - 1; i++) {
    const a = WHISPERING_BROOK_STEPPING_STONES[i];
    const b = WHISPERING_BROOK_STEPPING_STONES[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const abLenSq = abx * abx + abz * abz || 1;
    const t = THREE.MathUtils.clamp(
      ((x - a.x) * abx + (z - a.z) * abz) / abLenSq,
      0,
      1,
    );
    const px = a.x + abx * t;
    const pz = a.z + abz * t;
    const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestX = px;
      bestZ = pz;
      bestY = THREE.MathUtils.lerp(a.topY, b.topY, t);
    }
  }

  const dist = Math.sqrt(bestDistSq);
  target.onPath = dist <= 0.56;
  target.distToPath = dist;
  target.surfaceY = bestY;
  target.nearestX = bestX;
  target.nearestZ = bestZ;
  return target;
}

/** Small foothold tolerance beyond a stone's visible top radius. */
export const WHISPERING_BROOK_STONE_SUPPORT_TOLERANCE = 0.04;

export interface BrookSteppingStoneSupport {
  /** True when the point stands on a stone top (plus tolerance). */
  onStone: boolean;
  /** Index of the stone whose support disc is closest (signed edge distance). */
  stoneIndex: number;
  stoneX: number;
  stoneZ: number;
  /** Walkable radius around the stone centre: topRadius + tolerance. */
  supportRadius: number;
  distToStoneCenter: number;
  /** Signed distance past the support edge: <= 0 on the stone. */
  edgeDistance: number;
  /** Top height of the nearest stone. */
  surfaceY: number;
}

const _brookSteppingStoneSupportScratch: BrookSteppingStoneSupport = {
  onStone: false,
  stoneIndex: -1,
  stoneX: 0,
  stoneZ: 0,
  supportRadius: 0,
  distToStoneCenter: 99,
  edgeDistance: 99,
  surfaceY: 0,
};

/**
 * Per-stone foothold query for the brook crossing: a point is supported only
 * on an actual stone top (plus WHISPERING_BROOK_STONE_SUPPORT_TOLERANCE).
 * Adjacent support discs overlap, so stepping stone to stone is continuous,
 * but there is no walkable surface in the water beside or between stones.
 */
export function getWhisperingBrookSteppingStoneSupport(
  x: number,
  z: number,
  out?: BrookSteppingStoneSupport,
): BrookSteppingStoneSupport {
  const target = out ?? {
    onStone: false,
    stoneIndex: -1,
    stoneX: 0,
    stoneZ: 0,
    supportRadius: 0,
    distToStoneCenter: 99,
    edgeDistance: 99,
    surfaceY: 0,
  };

  let bestEdge = Infinity;
  for (const stone of WHISPERING_BROOK_STEPPING_STONES) {
    const supportRadius = stone.topRadius + WHISPERING_BROOK_STONE_SUPPORT_TOLERANCE;
    const dist = Math.hypot(x - stone.x, z - stone.z);
    const edge = dist - supportRadius;
    if (edge < bestEdge) {
      bestEdge = edge;
      target.stoneIndex = stone.idx;
      target.stoneX = stone.x;
      target.stoneZ = stone.z;
      target.supportRadius = supportRadius;
      target.distToStoneCenter = dist;
      target.edgeDistance = edge;
      target.surfaceY = stone.topY;
    }
  }
  target.onStone = bestEdge <= 0;
  return target;
}

/**
 * Resolves walk surface height including elevated wooden bridges, stairs, and decks in expanded areas.
 */
export function getExpandedAreaWalkSurfaceHeight(
  areaId: AreaId,
  x: number,
  z: number,
  terrainY: number,
  currentCharY?: number,
): number {
  if (areaId === 'whispering-brook') {
    const { localX, localZ } = getWhisperingBrookBridgeLocal(x, z);
    if (
      Math.abs(localX) <= WHISPERING_BROOK_BRIDGE_HALF_LEN &&
      Math.abs(localZ) <= WHISPERING_BROOK_BRIDGE_HALF_W
    ) {
      const deckY = getWhisperingBrookBridgeDeckY(localX);
      return Math.max(terrainY, deckY);
    }
    // Stepping stones support only their own tops: off a stone the walk
    // surface is the terrain (channel bed), never an invisible lane.
    const support = getWhisperingBrookSteppingStoneSupport(
      x,
      z,
      _brookSteppingStoneSupportScratch,
    );
    if (support.onStone) {
      return Math.max(terrainY, support.surfaceY);
    }
  }
  if (areaId === 'treehouse') {
    // Walkable south staircase connecting forest floor to raised 2.25m deck
    if (
      Math.abs(x - 0.15) <= TREEHOUSE_STAIR_HALF_W &&
      z >= TREEHOUSE_STAIR_Z_TOP &&
      z <= TREEHOUSE_STAIR_Z_BOTTOM
    ) {
      const t = THREE.MathUtils.clamp(
        (TREEHOUSE_STAIR_Z_BOTTOM - z) /
          (TREEHOUSE_STAIR_Z_BOTTOM - TREEHOUSE_STAIR_Z_TOP),
        0,
        1,
      );
      return Math.max(terrainY, THREE.MathUtils.lerp(terrainY, TREEHOUSE_DECK_HEIGHT, t));
    }
    // Raised circular timber deck (allow walking underneath if character is on ground level)
    if (Math.hypot(x, z) <= 3.92) {
      if (currentCharY === undefined || currentCharY >= TREEHOUSE_DECK_HEIGHT - 0.85) {
        return TREEHOUSE_DECK_HEIGHT;
      }
    }
  }
  if (areaId === 'sunlit-glade') {
    const dx = Math.abs(x - SUNLIT_GLADE_OVERLOOK_CENTER.x);
    const dz = Math.abs(z - SUNLIT_GLADE_OVERLOOK_CENTER.z);
    if (dx <= 2.35 && dz <= 2.35) {
      return Math.max(terrainY, SUNLIT_GLADE_OVERLOOK_HEIGHT + 0.12);
    }
  }
  if (areaId === 'greenhouse') {
    if (Math.abs(x) <= 1.25 && z >= 7.5 && z <= 9.0) {
      return Math.max(terrainY, 0.04);
    }
  }
  return terrainY;
}

export function getAreaVertexColor(
  areaId: AreaId,
  x: number,
  z: number,
  height: number,
  target: THREE.Color,
): THREE.Color {
  if (areaId === 'first-meadow') {
    return getFirstMeadowVertexColor(x, z, height, target);
  }

  const dist = Math.hypot(x, z);
  const patch = groundPatchNoise(areaId, x, z);

  if (areaId === 'memory-forest') {
    target.copy(_forestMoss).lerp(_forestShade, patch * 0.55);
    target.lerp(_colorSunlit, (1 - smoothstep(2.5, 11.5, dist)) * 0.28);
    target.lerp(_colorDistantHill, smoothstep(32, 76, dist) * 0.48);
    return target;
  }

  if (areaId === 'evening-field') {
    target.copy(_eveningMeadow).lerp(_eveningGold, patch * 0.6);
    target.lerp(_eveningHeather, smoothstep(14, 38, dist) * 0.38);
    return target;
  }

  if (areaId === 'star-garden') {
    target.copy(_starSage).lerp(_starSlate, patch * 0.42);
    if (dist < 2.3) {
      target.lerp(_colorPondBed, (1 - smoothstep(1.2, 2.3, dist)) * 0.78);
    }
    target.lerp(_colorDistantHill, smoothstep(28, 74, dist) * 0.45);
    return target;
  }

  if (areaId === 'treehouse') {
    target.copy(_treehouseGold).lerp(_treehouseOak, patch * 0.5);
    const deckWarmth = 1 - smoothstep(3.8, 6.2, dist);
    target.lerp(_treehouseDeckSoil, deckWarmth * 0.26);
    target.lerp(_colorDistantHill, smoothstep(30, 76, dist) * 0.5);
    return target;
  }

  if (areaId === 'secret-grove') {
    target.copy(_secretEmerald).lerp(_secretBlossom, patch * 0.45);
    const springDist = Math.hypot(
      x - SECRET_GROVE_SPRING_CENTER.x,
      z - SECRET_GROVE_SPRING_CENTER.z,
    );
    if (springDist < SECRET_GROVE_SPRING_RADIUS + 0.4) {
      target.lerp(
        _secretSpringShore,
        (1 - smoothstep(0.9, SECRET_GROVE_SPRING_RADIUS + 0.4, springDist)) * 0.75,
      );
    }
    target.lerp(_colorDistantHill, smoothstep(30, 72, dist) * 0.48);
    return target;
  }

  if (areaId === 'sunlit-glade') {
    target.copy(_gladeBirchMeadow).lerp(_gladeSunGold, patch * 0.65);
    const crestBoost = smoothstep(0.3, 1.05, height) * 0.35;
    target.lerp(_colorSunlit, crestBoost);
    target.lerp(_colorDistantHill, smoothstep(34, 80, dist) * 0.5);
    return target;
  }

  if (areaId === 'whispering-brook') {
    target.copy(_brookMossBank).lerp(_brookValleyGreen, patch * 0.55);
    const distFromStream = getWhisperingBrookChannelMetrics(
      x,
      z,
      _brookMetricScratch,
    ).distFromCenter;
    const shoreMask = 1 - smoothstep(0.9, 2.35, distFromStream);
    target.lerp(_brookPebbleBed, shoreMask * 0.78);
    const poolDist = Math.hypot(
      x - WHISPERING_BROOK_WATERFALL_POOL.x,
      z - WHISPERING_BROOK_WATERFALL_POOL.z,
    );
    if (poolDist < 3.6) {
      target.lerp(_brookPebbleBed, (1 - smoothstep(1.2, 3.6, poolDist)) * 0.75);
    }
    const { along, across } = projectToWhisperingBrookSpring(x, z);
    if (along > -1.8 && along < 10.2 && Math.abs(across) < 2.2) {
      const bedMask =
        smoothstep(-1.8, -0.2, along) *
        (1 - smoothstep(9.1, 10.2, along)) *
        (1 - smoothstep(0.65, 2.1, Math.abs(across)));
      target.lerp(_brookPebbleBed, bedMask * 0.85);
    }
    target.lerp(_colorDistantHill, smoothstep(34, 78, dist) * 0.48);
    return target;
  }

  // Greenhouse
  target.copy(_greenhouseGrass).lerp(_colorLush, patch * 0.4);
  if (dist < 8.4) {
    const insideMix = 1 - smoothstep(7.2, 8.4, dist);
    target.lerp(_greenhouseLoam, insideMix * 0.34);
  }
  target.lerp(_colorDistantHill, smoothstep(22, 58, dist) * 0.55);
  return target;
}
