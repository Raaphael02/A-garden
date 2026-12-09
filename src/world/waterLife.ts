import type { AreaId } from '../storage/saveSchema';
import type { EffectiveTimeOfDay } from './atmosphereCatalog';
import {
  getPondWaterY,
  WHISPERING_BROOK_WATERFALL_POOL,
  getNormalizedPondDistance,
  getWhisperingBrookChannelMetrics,
  sampleWhisperingBrookWaterCurrent,
  type BrookWaterCurrentSample,
} from './terrainMath';

/**
 * Pure water-life logic shared by the duck pet (swimming) and the small
 * brook critters (fish / tadpoles / water striders). Rendering lives in
 * GardenPet3D / BrookWaterLife; everything testable lives here.
 */

/** How far the duck's group origin sits below the waterline while swimming. */
export const DUCK_SWIM_DRAFT = 0.05;

export interface DuckSwimSample {
  swimming: boolean;
  waterY: number;
  /** Group-origin Y while swimming (waterline minus draft). */
  swimY: number;
  /** Surface current pushing the duck (brook only, m/s). */
  currentVx: number;
  currentVz: number;
}

const _duckCurrentScratch: BrookWaterCurrentSample = {
  zone: 'bank',
  vx: 0,
  vz: 0,
  speed: 0,
  waterY: -0.18,
  terrainY: 0,
  depth: 0,
  turbulence: 0,
  distFromCenter: 0,
  nearestX: 0,
  nearestZ: 0,
};

/**
 * Whether a duck at (x, z) is on swimmable water, and at what height it
 * floats. Pond: inside the shoreline where the bed drops below the surface.
 * Brook: in the stream/pool zones with real depth (not the spring feeder
 * channel above the falls, and not the shallow bank fringe, so the
 * shore transition happens where the water actually gets deep).
 */
export function sampleDuckSwim(
  areaId: AreaId,
  x: number,
  z: number,
  out?: DuckSwimSample,
): DuckSwimSample {
  const target: DuckSwimSample = out ?? {
    swimming: false,
    waterY: 0,
    swimY: 0,
    currentVx: 0,
    currentVz: 0,
  };
  target.swimming = false;
  target.currentVx = 0;
  target.currentVz = 0;

  if (areaId === 'first-meadow') {
    if (getNormalizedPondDistance(x, z) <= 0.9) {
      target.swimming = true;
      target.waterY = getPondWaterY();
      target.swimY = target.waterY - DUCK_SWIM_DRAFT;
    }
    return target;
  }

  if (areaId === 'whispering-brook') {
    const current = sampleWhisperingBrookWaterCurrent(
      x,
      z,
      _duckCurrentScratch,
    );
    if (
      (current.zone === 'stream' || current.zone === 'pool') &&
      current.depth >= 0.08 &&
      current.distFromCenter <= 1.35
    ) {
      target.swimming = true;
      target.waterY = current.waterY;
      target.swimY = current.waterY - DUCK_SWIM_DRAFT;
      target.currentVx = current.vx;
      target.currentVz = current.vz;
    }
    return target;
  }

  return target;
}

export type BrookCritterKind = 'fish' | 'tadpole' | 'strider';

export interface BrookCritterState {
  kind: BrookCritterKind;
  x: number;
  z: number;
  /** Heading in the atan2(dx, dz) convention used across the pet/wildlife code. */
  heading: number;
  phase: number;
  /** Seconds of startle burst remaining. */
  startleTimer: number;
  /** Pool critters circle the waterfall basin instead of holding in the stream. */
  inPool: boolean;
}

interface BrookCritterProfile {
  /** Own swim speed at full activity (m/s). */
  speed: number;
  /** How strongly the current carries this critter (0..1). */
  currentInfluence: number;
  turnRate: number;
  startleRadius: number;
  startleSpeedFactor: number;
}

export const BROOK_CRITTER_PROFILES: Record<
  BrookCritterKind,
  BrookCritterProfile
> = {
  // Small fish hold station facing upstream, darting when startled.
  fish: {
    speed: 0.34,
    currentInfluence: 0.55,
    turnRate: 2.6,
    startleRadius: 1.7,
    startleSpeedFactor: 2.6,
  },
  // Tadpoles drift with the current in the calm pool, barely steering.
  tadpole: {
    speed: 0.07,
    currentInfluence: 0.85,
    turnRate: 1.2,
    startleRadius: 1.0,
    startleSpeedFactor: 2.2,
  },
  // Water striders skate on the surface in short bursts.
  strider: {
    speed: 0.42,
    currentInfluence: 0.35,
    turnRate: 4.5,
    startleRadius: 1.3,
    startleSpeedFactor: 2.0,
  },
};

/**
 * Day/night activity from the shared atmosphere clock (step 1): fish and
 * striders settle at night, tadpoles keep drifting; dawn/dusk are lively.
 */
export function getWaterLifeActivity(
  timeOfDay: EffectiveTimeOfDay,
  kind: BrookCritterKind,
): number {
  switch (timeOfDay) {
    case 'day':
      return 1;
    case 'morning':
      return kind === 'tadpole' ? 0.8 : 0.9;
    case 'golden':
      return kind === 'strider' ? 0.7 : 0.85;
    case 'night':
      return kind === 'tadpole' ? 0.45 : 0.22;
  }
}

function wrapAngle(angle: number): number {
  let a = angle;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

const _critterCurrentScratch: BrookWaterCurrentSample = {
  zone: 'bank',
  vx: 0,
  vz: 0,
  speed: 0,
  waterY: -0.18,
  terrainY: 0,
  depth: 0,
  turbulence: 0,
  distFromCenter: 0,
  nearestX: 0,
  nearestZ: 0,
};

const _critterChannelScratch = { distFromCenter: 0, nearestX: 0, nearestZ: 0 };

export interface BrookCritterStepOptions {
  /** Elapsed scene time, for wander oscillation. */
  time: number;
  /** 0..1 day/night activity (see getWaterLifeActivity). */
  activity: number;
  playerX: number;
  playerZ: number;
}

/**
 * Advances one brook critter in place. Fish face into the current and hold
 * roughly station (own speed against a fraction of the current), tadpoles
 * mostly drift with it around the pool, striders skate in bursts. All are
 * kept inside the channel/pool and dart away from a nearby player.
 * Returns the surface Y at the critter's position.
 */
export function stepBrookCritter(
  critter: BrookCritterState,
  delta: number,
  options: BrookCritterStepOptions,
): number {
  const profile = BROOK_CRITTER_PROFILES[critter.kind];
  const current = sampleWhisperingBrookWaterCurrent(
    critter.x,
    critter.z,
    _critterCurrentScratch,
  );

  const playerDist = Math.hypot(
    options.playerX - critter.x,
    options.playerZ - critter.z,
  );
  if (playerDist < profile.startleRadius) {
    critter.startleTimer = Math.max(critter.startleTimer, 0.55);
  }
  const startled = critter.startleTimer > 0;
  critter.startleTimer = Math.max(0, critter.startleTimer - delta);

  // Desired heading: startle flees the player; otherwise fish face upstream
  // with a wander sway, pool critters circle the basin, striders pick a new
  // skating line every few seconds (phase-offset sine quantised by bursts).
  let desiredHeading: number;
  if (startled && playerDist > 1e-4) {
    desiredHeading = Math.atan2(
      critter.x - options.playerX,
      critter.z - options.playerZ,
    );
  } else if (critter.inPool) {
    const angle = Math.atan2(
      critter.z - WHISPERING_BROOK_WATERFALL_POOL.z,
      critter.x - WHISPERING_BROOK_WATERFALL_POOL.x,
    );
    // Tangential heading around the pool, same atan2(dx, dz) convention.
    desiredHeading = Math.atan2(-Math.sin(angle), Math.cos(angle));
    if (critter.kind === 'fish') {
      desiredHeading += Math.sin(options.time * 0.7 + critter.phase) * 0.35;
    }
  } else if (critter.kind === 'strider') {
    const burstIndex = Math.floor(options.time / 2.4 + critter.phase);
    desiredHeading =
      critter.phase * 2.1 + burstIndex * 2.399963; // golden-angle hops
  } else {
    // Face into the current (upstream) so the critter holds its reach.
    desiredHeading =
      Math.atan2(-current.vx, -current.vz) +
      Math.sin(options.time * 0.9 + critter.phase) * 0.65;
  }

  // Keep inside the water: steer back toward the channel centre / pool
  // centre when drifting toward a bank.
  if (critter.inPool) {
    const poolDist = Math.hypot(
      critter.x - WHISPERING_BROOK_WATERFALL_POOL.x,
      critter.z - WHISPERING_BROOK_WATERFALL_POOL.z,
    );
    if (poolDist > 2.25) {
      desiredHeading = Math.atan2(
        WHISPERING_BROOK_WATERFALL_POOL.x - critter.x,
        WHISPERING_BROOK_WATERFALL_POOL.z - critter.z,
      );
    }
  } else {
    const metrics = getWhisperingBrookChannelMetrics(
      critter.x,
      critter.z,
      _critterChannelScratch,
    );
    if (metrics.distFromCenter > 0.92) {
      desiredHeading = Math.atan2(
        metrics.nearestX - critter.x,
        metrics.nearestZ - critter.z,
      );
    }
  }

  const headingDelta = wrapAngle(desiredHeading - critter.heading);
  const maxTurn = profile.turnRate * delta * (startled ? 2.2 : 1);
  critter.heading += Math.max(-maxTurn, Math.min(maxTurn, headingDelta));

  const activity = Math.max(0, Math.min(1, options.activity));
  const ownSpeed =
    profile.speed *
    (startled ? profile.startleSpeedFactor : 0.25 + 0.75 * activity);
  let vx =
    Math.sin(critter.heading) * ownSpeed +
    current.vx * profile.currentInfluence;
  let vz =
    Math.cos(critter.heading) * ownSpeed +
    current.vz * profile.currentInfluence;

  // Soft containment velocity: weak swimmers (tadpoles) cannot out-swim the
  // outflow current by steering alone, so the bank/basin rim pushes back.
  if (critter.inPool) {
    const dx = critter.x - WHISPERING_BROOK_WATERFALL_POOL.x;
    const dz = critter.z - WHISPERING_BROOK_WATERFALL_POOL.z;
    const poolDist = Math.hypot(dx, dz);
    if (poolDist > 2.0 && poolDist > 1e-4) {
      const push = (poolDist - 2.0) * 0.55;
      vx -= (dx / poolDist) * push;
      vz -= (dz / poolDist) * push;
    }
  } else {
    const metrics = getWhisperingBrookChannelMetrics(
      critter.x,
      critter.z,
      _critterChannelScratch,
    );
    if (metrics.distFromCenter > 0.92) {
      const push = (metrics.distFromCenter - 0.92) * 0.8;
      vx += ((metrics.nearestX - critter.x) / metrics.distFromCenter) * push;
      vz += ((metrics.nearestZ - critter.z) / metrics.distFromCenter) * push;
    }
  }

  critter.x += vx * delta;
  critter.z += vz * delta;

  return current.waterY;
}
