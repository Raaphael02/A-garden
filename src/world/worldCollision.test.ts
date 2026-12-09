import { describe, expect, it } from 'vitest';
import type { DecorationRecord } from '../storage/saveSchema';
import {
  POND_CENTER,
  WHISPERING_BROOK_STEPPING_STONES,
  getNormalizedPondDistance,
  getWhisperingBrookChannelMetrics,
  getWhisperingBrookSteppingStoneMetrics,
  getWhisperingBrookSteppingStoneSupport,
  getWhisperingBrookStreamCenterZ,
  projectToWhisperingBrookSpring,
} from './terrainMath';
import {
  resolveCharacterWorldCollision,
  resolvePetWorldCollision,
} from './worldCollision';

describe('resolveCharacterWorldCollision', () => {
  it('leaves a free position unchanged', () => {
    const out = { x: 0, z: 0 };
    resolveCharacterWorldCollision('first-meadow', 0, 5, [], out);
    expect(out).toEqual({ x: 0, z: 5 });
  });

  it('pushes the character out of the pond', () => {
    const out = { x: 0, z: 0 };
    resolveCharacterWorldCollision(
      'first-meadow',
      POND_CENTER.x,
      POND_CENTER.z,
      [],
      out,
    );
    expect(getNormalizedPondDistance(out.x, out.z)).toBeGreaterThan(1);
  });

  it('clamps positions to the walkable perimeter', () => {
    const out = { x: 0, z: 0 };
    resolveCharacterWorldCollision('first-meadow', 100, 0, [], out);
    expect(Math.hypot(out.x, out.z)).toBeLessThanOrEqual(48 + 1e-9);
    expect(out.x).toBeGreaterThan(0);
  });

  it('pushes the character away from placed decorations', () => {
    const decoration: DecorationRecord = {
      id: 'deco-1',
      itemId: 'garden-lantern',
      areaId: 'first-meadow',
      position: [0, 0, 5],
      rotationY: 0,
      scale: 1,
    };
    const out = { x: 0, z: 0 };
    resolveCharacterWorldCollision('first-meadow', 0, 5, [decoration], out);
    expect(Math.hypot(out.x - 0, out.z - 5)).toBeGreaterThan(0.3);
  });
});

describe('resolvePetWorldCollision', () => {
  it('keeps pets out of the pond unless the shallow rim is allowed', () => {
    const strict = { x: 0, z: 0 };
    resolvePetWorldCollision(
      'first-meadow',
      POND_CENTER.x,
      POND_CENTER.z,
      0.2,
      false,
      [],
      strict,
    );
    expect(getNormalizedPondDistance(strict.x, strict.z)).toBeGreaterThan(1);
  });

  it('lets a swimming duck into pond, brook channel and pool', () => {
    const pond = { x: 0, z: 0 };
    resolvePetWorldCollision(
      'first-meadow',
      POND_CENTER.x,
      POND_CENTER.z,
      0.22,
      true,
      [],
      pond,
      false,
      true,
    );
    expect(Math.hypot(pond.x - POND_CENTER.x, pond.z - POND_CENTER.z)).toBeLessThan(0.05);

    const channelX = -2.1;
    const channelZ = getWhisperingBrookStreamCenterZ(channelX);
    const channel = { x: 0, z: 0 };
    resolvePetWorldCollision(
      'whispering-brook',
      channelX,
      channelZ,
      0.22,
      true,
      [],
      channel,
      false,
      true,
    );
    expect(Math.hypot(channel.x - channelX, channel.z - channelZ)).toBeLessThan(0.05);

    const pool = { x: 0, z: 0 };
    resolvePetWorldCollision(
      'whispering-brook',
      13.8,
      -13.6,
      0.22,
      true,
      [],
      pool,
      false,
      true,
    );
    expect(Math.hypot(pool.x - 13.8, pool.z - -13.6)).toBeLessThan(0.05);

    // Without the swimming flag the same pool position is still excluded.
    const land = { x: 0, z: 0 };
    resolvePetWorldCollision(
      'whispering-brook',
      13.8,
      -13.6,
      0.22,
      true,
      [],
      land,
    );
    expect(Math.hypot(land.x - 13.8, land.z - -13.6)).toBeGreaterThan(2.5);
  });
});

describe('whispering-brook spring channel & bank path', () => {
  // Spring-axis coordinates: head (22.6, -22.2), flow (-SQRT1_2, +SQRT1_2),
  // across axis (SQRT1_2, SQRT1_2).
  const springPoint = (along: number, across: number) => ({
    x: 22.6 - Math.SQRT1_2 * along + Math.SQRT1_2 * across,
    z: -22.2 + Math.SQRT1_2 * along + Math.SQRT1_2 * across,
  });

  it('pushes the character out of the spring channel onto the bank', () => {
    for (const along of [0, 2, 4, 6, 8, 9.3]) {
      const p = springPoint(along, 0);
      const out = { x: 0, z: 0 };
      resolveCharacterWorldCollision('whispering-brook', p.x, p.z, [], out);
      expect(
        Math.abs(projectToWhisperingBrookSpring(out.x, out.z).across),
      ).toBeGreaterThanOrEqual(1.23 - 1e-9);
    }
  });

  it('keeps the outer ridge bank path walkable on both sides', () => {
    for (const side of [3.15, -3.15]) {
      for (let along = -0.5; along <= 9.01; along += 0.5) {
        const p = springPoint(along, side);
        const out = { x: 0, z: 0 };
        resolveCharacterWorldCollision('whispering-brook', p.x, p.z, [], out);
        expect(Math.hypot(out.x - p.x, out.z - p.z)).toBeLessThan(0.05);
      }
    }
  });

  it('still pushes the character out of the lower stream channel', () => {
    const x = -4;
    const out = { x: 0, z: 0 };
    resolveCharacterWorldCollision(
      'whispering-brook',
      x,
      getWhisperingBrookStreamCenterZ(x),
      [],
      out,
    );
    expect(getWhisperingBrookChannelMetrics(out.x, out.z).distFromCenter).toBeGreaterThanOrEqual(1.5);
  });

  it('keeps the stepping-stone crossing walkable', () => {
    const a = WHISPERING_BROOK_STEPPING_STONES[2];
    const b = WHISPERING_BROOK_STEPPING_STONES[3];
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2;
    const out = { x: 0, z: 0 };
    resolveCharacterWorldCollision('whispering-brook', mx, mz, [], out);
    expect(Math.hypot(out.x - mx, out.z - mz)).toBeLessThan(0.05);
    expect(getWhisperingBrookSteppingStoneSupport(out.x, out.z).onStone).toBe(true);
  });

  it('leaves every stone centre untouched', () => {
    for (const stone of WHISPERING_BROOK_STEPPING_STONES) {
      const out = { x: 0, z: 0 };
      resolveCharacterWorldCollision('whispering-brook', stone.x, stone.z, [], out);
      expect(Math.hypot(out.x - stone.x, out.z - stone.z)).toBeLessThan(0.01);
    }
  });

  it('allows free lateral movement on a stone (no invisible rail)', () => {
    // Point on stone 2, offset sideways past the former 0.42 m lane clamp
    // but still on the stone top: it must not be pulled to the centreline.
    const prev = WHISPERING_BROOK_STEPPING_STONES[1];
    const stone = WHISPERING_BROOK_STEPPING_STONES[2];
    const next = WHISPERING_BROOK_STEPPING_STONES[3];
    const dirX = next.x - prev.x;
    const dirZ = next.z - prev.z;
    const dirLen = Math.hypot(dirX, dirZ);
    const px = stone.x + (-dirZ / dirLen) * 0.45;
    const pz = stone.z + (dirX / dirLen) * 0.45;
    expect(getWhisperingBrookSteppingStoneSupport(px, pz).onStone).toBe(true);
    expect(getWhisperingBrookSteppingStoneMetrics(px, pz).distToPath).toBeGreaterThan(0.42);
    const out = { x: 0, z: 0 };
    resolveCharacterWorldCollision('whispering-brook', px, pz, [], out);
    expect(Math.hypot(out.x - px, out.z - pz)).toBeLessThan(0.01);
  });

  it('sets a step just past a stone edge back onto the stone, not into the water', () => {
    const stone = WHISPERING_BROOK_STEPPING_STONES[2];
    // 0.10 m past the support edge, sideways into the channel.
    const px = stone.x - (stone.topRadius + 0.14);
    const pz = stone.z;
    expect(getWhisperingBrookSteppingStoneSupport(px, pz).onStone).toBe(false);
    const out = { x: 0, z: 0 };
    resolveCharacterWorldCollision('whispering-brook', px, pz, [], out);
    expect(getWhisperingBrookSteppingStoneSupport(out.x, out.z).onStone).toBe(true);
    // Still out in the channel on the stone, not flung to the bank.
    expect(getWhisperingBrookChannelMetrics(out.x, out.z).distFromCenter).toBeLessThan(1.53);
  });

  it('pushes a wade attempt far from the stones back to the bank', () => {
    const stone = WHISPERING_BROOK_STEPPING_STONES[2];
    const px = stone.x - (stone.topRadius + 0.55);
    const pz = stone.z + 0.2;
    expect(getWhisperingBrookSteppingStoneSupport(px, pz).edgeDistance).toBeGreaterThan(0.18);
    const out = { x: 0, z: 0 };
    resolveCharacterWorldCollision('whispering-brook', px, pz, [], out);
    // On the bank line (1.25 + actor radius, modulo centreline curvature).
    expect(getWhisperingBrookChannelMetrics(out.x, out.z).distFromCenter).toBeGreaterThanOrEqual(1.49);
  });

  it('crossing stone to stone is continuously possible in small steps', () => {
    const stones = WHISPERING_BROOK_STEPPING_STONES;
    let pos = { x: stones[0].x, z: stones[0].z };
    for (let i = 1; i < stones.length; i++) {
      const target = stones[i];
      for (let step = 0; step < 200; step++) {
        const dx = target.x - pos.x;
        const dz = target.z - pos.z;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.03) break;
        const stride = Math.min(0.06, dist);
        const out = { x: 0, z: 0 };
        resolveCharacterWorldCollision(
          'whispering-brook',
          pos.x + (dx / dist) * stride,
          pos.z + (dz / dist) * stride,
          [],
          out,
        );
        pos = out;
        // Never unsupported in the channel: always on a stone while crossing.
        expect(getWhisperingBrookSteppingStoneSupport(pos.x, pos.z).onStone).toBe(true);
      }
      expect(Math.hypot(pos.x - target.x, pos.z - target.z)).toBeLessThan(0.1);
    }
  });
});
