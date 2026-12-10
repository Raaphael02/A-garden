import {
  WHISPERING_BROOK_OUTFLOW_SAMPLES,
  getAreaHeight,
  getWhisperingBrookBridgeLocal,
  getWhisperingBrookChannelMetrics,
  getWhisperingBrookSteppingStoneMetrics,
  getWhisperingBrookStreamCenterZ,
} from '../terrainMath';

export interface BrookPebblePlacement {
  x: number;
  y: number;
  z: number;
  scaleX: number;
  scaleY: number;
  rotX: number;
  rotY: number;
  rotZ: number;
}

/** Waterwheel centre in the channel (mech-wb-wheel, x = -5.8). */
export const BROOK_WATERWHEEL_CENTER = {
  x: -5.8,
  z: getWhisperingBrookStreamCenterZ(-5.8),
} as const;

/** Moored rowboat / jetty centre (seat-wb-boat, x = 5.4). */
export const BROOK_ROWBOAT_CENTER = {
  x: 5.4,
  z: getWhisperingBrookStreamCenterZ(5.4),
} as const;

function seededRand(seedStart: number) {
  let seed = seedStart;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

/**
 * Deterministic riverbank pebble placements for Whispering Brook.
 *
 * Extracted from NewWorldRegionsScenery so the keep-clear zones are
 * testable. The previous inline scatter only avoided the (then
 * axis-aligned) bridge by pushing pebbles to x in [-5.5, -4.1] / [4.1, 5.5],
 * which piled a cluster of large stones directly in front of the
 * waterwheel and around the sluice post (one sat exactly on the post at
 * (-5.78, -1.05)). Pebbles now keep clear of the waterwheel structure,
 * the rotated bridge footprint, the stepping stones and the rowboat.
 */
export function getBrookPebblePlacements(): BrookPebblePlacement[] {
  const rand = seededRand(7249);
  const placements: BrookPebblePlacement[] = [];

  for (let i = 0; i < 52; i++) {
    let x: number;
    let z: number;
    const side = i % 2 === 0 ? 1 : -1;
    if (i < 38) {
      x = -22 + rand() * 28;
      const sideOffset = side * (1.28 + rand() * 0.55);
      z = getWhisperingBrookStreamCenterZ(x) + sideOffset;
      if (getWhisperingBrookSteppingStoneMetrics(x, z).distToPath < 0.88) {
        x = x < -10.85 ? -13.2 - rand() * 1.4 : -8.5 + rand() * 1.2;
        z =
          getWhisperingBrookStreamCenterZ(x) +
          side * (1.32 + rand() * 0.48);
      }
      // Keep-clear shifts along the bank (no extra rand() calls, so the
      // remaining sequence stays deterministic and stable).
      for (let attempt = 0; attempt < 4; attempt++) {
        const nearWheel =
          Math.hypot(x - BROOK_WATERWHEEL_CENTER.x, z - BROOK_WATERWHEEL_CENTER.z) <
          2.35;
        const bridgeLocal = getWhisperingBrookBridgeLocal(x, z);
        const nearBridge =
          Math.abs(bridgeLocal.localX) < 3.9 &&
          Math.abs(bridgeLocal.localZ) < 1.7;
        const nearBoat =
          Math.hypot(x - BROOK_ROWBOAT_CENTER.x, z - BROOK_ROWBOAT_CENTER.z) < 1.8;
        if (!nearWheel && !nearBridge && !nearBoat) break;
        x += nearBoat ? 3.0 : -3.0;
        z = getWhisperingBrookStreamCenterZ(x) + sideOffset;
      }
    } else {
      const sampleIdx = Math.min(
        WHISPERING_BROOK_OUTFLOW_SAMPLES.length - 3,
        Math.max(
          1,
          Math.floor(rand() * (WHISPERING_BROOK_OUTFLOW_SAMPLES.length - 4)),
        ),
      );
      const s = WHISPERING_BROOK_OUTFLOW_SAMPLES[sampleIdx];
      const offset = side * (1.42 + rand() * 0.55);
      x = s.x + -s.tz * offset;
      z = s.z + s.tx * offset;
      if (getWhisperingBrookChannelMetrics(x, z).distFromCenter < 1.25) {
        x += -s.tz * side * 0.45;
        z += s.tx * side * 0.45;
      }
    }
    const y = getAreaHeight('whispering-brook', x, z) - 0.01;
    const scaleX = 0.75 + rand() * 0.85;
    const rotX = rand() * 0.25;
    const rotY = rand() * Math.PI;
    const rotZ = rand() * 0.25;
    const scaleY = 0.65 + rand() * 0.3;
    placements.push({ x, y, z, scaleX, scaleY, rotX, rotY, rotZ });
  }

  return placements;
}
