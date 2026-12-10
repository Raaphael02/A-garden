import { describe, expect, it } from 'vitest';
import {
  FIRST_MEADOW_GLADE_BRIDGE_HALF_LEN,
  WHISPERING_BROOK_BRIDGE_CENTER,
  WHISPERING_BROOK_BRIDGE_HALF_LEN,
  WHISPERING_BROOK_BRIDGE_ROT_Y,
  getAreaHeight,
  getExpandedAreaWalkSurfaceHeight,
  getFirstMeadowGladeBridgeDeckY,
  getFirstMeadowHeight,
  getWhisperingBrookBridgeDeckY,
  getWhisperingBrookBridgeLocal,
  getWhisperingBrookBridgeWorldPoint,
  getWhisperingBrookChannelMetrics,
  getWhisperingBrookStreamCenterZ,
} from './terrainMath';
import { FIRST_MEADOW_GLADE_BRIDGE } from './props/firstMeadowPropLayout';
import {
  BROOK_ROWBOAT_CENTER,
  BROOK_WATERWHEEL_CENTER,
  getBrookPebblePlacements,
} from './areas/brookPebbleLayout';
import {
  INTERACTIVE_MECHANISMS,
  INTERACTIVE_SEATS,
} from './props/worldInteractionCatalog';
import { resolveCharacterWorldCollision } from './worldCollision';

const BROOK_WATER_Y = -0.18;

describe('first-meadow glade bridge (was stuck in the ground)', () => {
  const { x, z, rotY } = FIRST_MEADOW_GLADE_BRIDGE;
  // three.js rotationY: local +x -> world (cos, -sin)
  const worldAt = (localX: number) => ({
    x: x + localX * Math.cos(rotY),
    z: z - localX * Math.sin(rotY),
  });

  it('deck ends sit just above the terrain at their true world positions', () => {
    for (const localX of [
      -FIRST_MEADOW_GLADE_BRIDGE_HALF_LEN,
      FIRST_MEADOW_GLADE_BRIDGE_HALF_LEN,
    ]) {
      const end = worldAt(localX);
      const terrainY = getFirstMeadowHeight(end.x, end.z);
      const deckY = getFirstMeadowGladeBridgeDeckY(localX);
      expect(deckY).toBeGreaterThan(terrainY);
      expect(deckY - terrainY).toBeLessThan(0.06);
    }
  });

  it('deck stays above the terrain along the whole span', () => {
    for (let localX = -1.55; localX <= 1.55; localX += 0.25) {
      const pt = worldAt(localX);
      expect(getFirstMeadowGladeBridgeDeckY(localX)).toBeGreaterThan(
        getFirstMeadowHeight(pt.x, pt.z),
      );
    }
  });
});

describe('whispering-brook bridge (was parallel to the flow)', () => {
  it('centre sits on the stream centreline', () => {
    expect(
      Math.abs(
        WHISPERING_BROOK_BRIDGE_CENTER.z -
          getWhisperingBrookStreamCenterZ(WHISPERING_BROOK_BRIDGE_CENTER.x),
      ),
    ).toBeLessThan(0.02);
  });

  it('long axis is perpendicular to the local flow tangent', () => {
    const slope =
      Math.cos(WHISPERING_BROOK_BRIDGE_CENTER.x * 0.17 - 0.1) * 0.17 * 2.6;
    const tangent = { x: 1, z: slope };
    const axis = {
      x: Math.cos(WHISPERING_BROOK_BRIDGE_ROT_Y),
      z: -Math.sin(WHISPERING_BROOK_BRIDGE_ROT_Y),
    };
    const dot =
      (tangent.x * axis.x + tangent.z * axis.z) /
      Math.hypot(tangent.x, tangent.z);
    expect(Math.abs(dot)).toBeLessThan(0.01);
  });

  it('both abutments land on dry banks and the deck ends meet them', () => {
    for (const localX of [
      -WHISPERING_BROOK_BRIDGE_HALF_LEN,
      WHISPERING_BROOK_BRIDGE_HALF_LEN,
    ]) {
      const end = getWhisperingBrookBridgeWorldPoint(localX, 0);
      const terrainY = getAreaHeight('whispering-brook', end.x, end.z);
      expect(terrainY).toBeGreaterThan(BROOK_WATER_Y);
      expect(
        getWhisperingBrookChannelMetrics(end.x, end.z).distFromCenter,
      ).toBeGreaterThan(2.5);
      const deckY = getWhisperingBrookBridgeDeckY(localX);
      expect(deckY).toBeGreaterThan(terrainY);
      expect(deckY - terrainY).toBeLessThan(0.1);
    }
  });

  it('deck centre clears the water and is the walk surface', () => {
    expect(getWhisperingBrookBridgeDeckY(0)).toBeGreaterThan(
      BROOK_WATER_Y + 0.5,
    );
    const terrainY = getAreaHeight(
      'whispering-brook',
      WHISPERING_BROOK_BRIDGE_CENTER.x,
      WHISPERING_BROOK_BRIDGE_CENTER.z,
    );
    expect(
      getExpandedAreaWalkSurfaceHeight(
        'whispering-brook',
        WHISPERING_BROOK_BRIDGE_CENTER.x,
        WHISPERING_BROOK_BRIDGE_CENTER.z,
        terrainY,
      ),
    ).toBeCloseTo(getWhisperingBrookBridgeDeckY(0));
  });

  it('local/world transforms round-trip', () => {
    const world = getWhisperingBrookBridgeWorldPoint(1.8, -0.6);
    const local = getWhisperingBrookBridgeLocal(world.x, world.z);
    expect(local.localX).toBeCloseTo(1.8);
    expect(local.localZ).toBeCloseTo(-0.6);
  });
});

describe('brook pebble scatter keep-clear zones', () => {
  const pebbles = getBrookPebblePlacements();

  it('keeps every pebble clear of the waterwheel structure', () => {
    expect(pebbles).toHaveLength(52);
    for (const pebble of pebbles) {
      expect(
        Math.hypot(
          pebble.x - BROOK_WATERWHEEL_CENTER.x,
          pebble.z - BROOK_WATERWHEEL_CENTER.z,
        ),
      ).toBeGreaterThan(2.0);
    }
  });

  it('keeps pebbles out of the bridge footprint and away from the boat', () => {
    for (const pebble of pebbles) {
      const local = getWhisperingBrookBridgeLocal(pebble.x, pebble.z);
      const inFootprint =
        Math.abs(local.localX) < 3.9 && Math.abs(local.localZ) < 1.7;
      expect(inFootprint).toBe(false);
      expect(
        Math.hypot(
          pebble.x - BROOK_ROWBOAT_CENTER.x,
          pebble.z - BROOK_ROWBOAT_CENTER.z,
        ),
      ).toBeGreaterThan(1.5);
    }
  });
});

describe('rowboat and water-touch marker heights', () => {
  it('rowboat floats on the water surface instead of the channel bed', () => {
    const boat = INTERACTIVE_SEATS.find((s) => s.id === 'seat-wb-boat');
    expect(boat?.absoluteY).toBe(BROOK_WATER_Y);
  });

  it('water-touch marker stands on the bank above the water', () => {
    const touch = INTERACTIVE_MECHANISMS.find((m) => m.id === 'mech-wb-touch');
    expect(touch).toBeDefined();
    const terrainY = getAreaHeight(
      'whispering-brook',
      touch!.x,
      touch!.z,
    );
    expect(terrainY).toBeGreaterThan(BROOK_WATER_Y);
  });
});

describe('previously walk-through props now collide', () => {
  const pushedOut = (
    areaId: Parameters<typeof resolveCharacterWorldCollision>[0],
    x: number,
    z: number,
  ) => {
    const out = { x: 0, z: 0 };
    resolveCharacterWorldCollision(areaId, x, z, [], out);
    return Math.hypot(out.x - x, out.z - z);
  };

  it('east-meadow wheelbarrow/crate', () => {
    expect(pushedOut('first-meadow', 7.2, 2.8)).toBeGreaterThan(0.4);
  });

  it('first-meadow split-rail fence segment', () => {
    expect(pushedOut('first-meadow', -13.1, -3.2)).toBeGreaterThan(0.2);
  });

  it('sunlit-glade dry-stone wall', () => {
    expect(pushedOut('sunlit-glade', 6.8, -2.9)).toBeGreaterThan(0.2);
  });

  it('memory-forest ruin arch pillar', () => {
    const pillarX = -8.8 + 1.05 * Math.cos(0.72);
    const pillarZ = 0.2 - 1.05 * Math.sin(0.72);
    expect(pushedOut('memory-forest', pillarX, pillarZ)).toBeGreaterThan(0.2);
  });
});
