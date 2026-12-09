import { describe, expect, it } from 'vitest';
import {
  POND_CENTER,
  POND_WATER_Y,
  WHISPERING_BROOK_WATERFALL_POOL,
  getWhisperingBrookChannelMetrics,
  getWhisperingBrookStreamCenterZ,
  sampleWhisperingBrookWaterCurrent,
} from './terrainMath';
import {
  DUCK_SWIM_DRAFT,
  getWaterLifeActivity,
  sampleDuckSwim,
  stepBrookCritter,
  type BrookCritterState,
} from './waterLife';

describe('sampleDuckSwim', () => {
  it('floats the duck on the pond surface at swim draft', () => {
    const sample = sampleDuckSwim('first-meadow', POND_CENTER.x, POND_CENTER.z);
    expect(sample.swimming).toBe(true);
    expect(sample.waterY).toBe(POND_WATER_Y);
    expect(sample.swimY).toBeCloseTo(POND_WATER_Y - DUCK_SWIM_DRAFT);
    expect(sample.currentVx).toBe(0);
    expect(sample.currentVz).toBe(0);
  });

  it('does not swim on the pond shore or dry meadow', () => {
    // Just outside the shoreline and well away from the pond.
    expect(
      sampleDuckSwim('first-meadow', POND_CENTER.x + 3.6, POND_CENTER.z)
        .swimming,
    ).toBe(false);
    expect(sampleDuckSwim('first-meadow', 0, 5).swimming).toBe(false);
  });

  it('swims in the brook channel and reports the current', () => {
    const x = -2.1;
    const z = getWhisperingBrookStreamCenterZ(x);
    const sample = sampleDuckSwim('whispering-brook', x, z);
    expect(sample.swimming).toBe(true);
    expect(sample.swimY).toBeCloseTo(sample.waterY - DUCK_SWIM_DRAFT);
    const current = sampleWhisperingBrookWaterCurrent(x, z);
    expect(sample.currentVx).toBeCloseTo(current.vx);
    expect(sample.currentVz).toBeCloseTo(current.vz);
    expect(Math.hypot(sample.currentVx, sample.currentVz)).toBeGreaterThan(0.1);
  });

  it('swims in the waterfall pool but not on the bank or spring channel', () => {
    expect(
      sampleDuckSwim(
        'whispering-brook',
        WHISPERING_BROOK_WATERFALL_POOL.x,
        WHISPERING_BROOK_WATERFALL_POOL.z,
      ).swimming,
    ).toBe(true);
    // Bank beside the stream.
    const bankX = -2.1;
    expect(
      sampleDuckSwim(
        'whispering-brook',
        bankX,
        getWhisperingBrookStreamCenterZ(bankX) + 2.6,
      ).swimming,
    ).toBe(false);
    // Upper spring feeder channel above the falls stays walk-only terrain.
    const spring = sampleWhisperingBrookWaterCurrent(20.5, -20.0);
    if (spring.zone === 'spring') {
      expect(sampleDuckSwim('whispering-brook', 20.5, -20.0).swimming).toBe(
        false,
      );
    }
  });

  it('never swims in dry areas', () => {
    expect(sampleDuckSwim('memory-forest', 0, 0).swimming).toBe(false);
    expect(sampleDuckSwim('star-garden', 0, 0).swimming).toBe(false);
  });
});

describe('getWaterLifeActivity', () => {
  it('is full by day and reduced at night', () => {
    expect(getWaterLifeActivity('day', 'fish')).toBe(1);
    expect(getWaterLifeActivity('night', 'fish')).toBeLessThan(0.4);
    expect(getWaterLifeActivity('night', 'strider')).toBeLessThan(
      getWaterLifeActivity('golden', 'strider'),
    );
    // Tadpoles keep drifting at night.
    expect(getWaterLifeActivity('night', 'tadpole')).toBeGreaterThan(
      getWaterLifeActivity('night', 'fish'),
    );
  });
});

function makeCritter(
  overrides: Partial<BrookCritterState>,
): BrookCritterState {
  const x = -4;
  return {
    kind: 'fish',
    x,
    z: getWhisperingBrookStreamCenterZ(x),
    heading: 0,
    phase: 1.3,
    startleTimer: 0,
    inPool: false,
    ...overrides,
  };
}

describe('stepBrookCritter', () => {
  it('fish holds its reach against the current instead of washing away', () => {
    const fish = makeCritter({});
    const startX = fish.x;
    for (let i = 0; i < 600; i++) {
      stepBrookCritter(fish, 1 / 60, {
        time: i / 60,
        activity: 1,
        playerX: 100,
        playerZ: 100,
      });
    }
    // Ten seconds in the stream: still in the channel, near its reach.
    expect(
      getWhisperingBrookChannelMetrics(fish.x, fish.z).distFromCenter,
    ).toBeLessThan(1.1);
    expect(Math.abs(fish.x - startX)).toBeLessThan(2.5);
  });

  it('tadpole drifts with the pool current and stays in the basin', () => {
    const tadpole = makeCritter({
      kind: 'tadpole',
      x: WHISPERING_BROOK_WATERFALL_POOL.x + 1.2,
      z: WHISPERING_BROOK_WATERFALL_POOL.z,
      inPool: true,
    });
    const start = { x: tadpole.x, z: tadpole.z };
    for (let i = 0; i < 600; i++) {
      stepBrookCritter(tadpole, 1 / 60, {
        time: i / 60,
        activity: 0.8,
        playerX: 100,
        playerZ: 100,
      });
    }
    expect(Math.hypot(tadpole.x - start.x, tadpole.z - start.z)).toBeGreaterThan(
      0.2,
    );
    expect(
      Math.hypot(
        tadpole.x - WHISPERING_BROOK_WATERFALL_POOL.x,
        tadpole.z - WHISPERING_BROOK_WATERFALL_POOL.z,
      ),
    ).toBeLessThan(2.9);
  });

  it('startles away from a nearby player', () => {
    const fish = makeCritter({});
    const playerX = fish.x + 0.8;
    const playerZ = fish.z;
    const distBefore = Math.hypot(fish.x - playerX, fish.z - playerZ);
    for (let i = 0; i < 45; i++) {
      stepBrookCritter(fish, 1 / 60, {
        time: i / 60,
        activity: 1,
        playerX,
        playerZ,
      });
    }
    expect(fish.startleTimer).toBeGreaterThan(0);
    expect(Math.hypot(fish.x - playerX, fish.z - playerZ)).toBeGreaterThan(
      distBefore,
    );
  });

  it('night activity slows a fish compared to day', () => {
    const swim = (activity: number) => {
      const fish = makeCritter({ heading: Math.PI / 2 });
      let travelled = 0;
      let prev = { x: fish.x, z: fish.z };
      for (let i = 0; i < 300; i++) {
        stepBrookCritter(fish, 1 / 60, {
          time: i / 60,
          activity,
          playerX: 100,
          playerZ: 100,
        });
        travelled += Math.hypot(fish.x - prev.x, fish.z - prev.z);
        prev = { x: fish.x, z: fish.z };
      }
      return travelled;
    };
    expect(swim(getWaterLifeActivity('night', 'fish'))).toBeLessThan(
      swim(getWaterLifeActivity('day', 'fish')),
    );
  });

  it('returns the water surface Y', () => {
    const fish = makeCritter({});
    const waterY = stepBrookCritter(fish, 1 / 60, {
      time: 0,
      activity: 1,
      playerX: 100,
      playerZ: 100,
    });
    expect(waterY).toBeCloseTo(-0.18);
  });
});
