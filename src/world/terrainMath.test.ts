import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { AreaId } from '../storage/saveSchema';
import {
  BENCH_KNOLL_CENTER,
  POND_CENTER,
  POND_WATER_Y,
  TREEHOUSE_DECK_HEIGHT,
  WHISPERING_BROOK_BRIDGE_CENTER,
  WHISPERING_BROOK_STEPPING_STONES,
  WHISPERING_BROOK_STONE_SUPPORT_TOLERANCE,
  getAreaHeight,
  getExpandedAreaWalkSurfaceHeight,
  getFirstMeadowHeight,
  getFirstMeadowNormal,
  getNormalizedPondDistance,
  getPondContourScale,
  getWhisperingBrookBridgeDeckY,
  getWhisperingBrookSteppingStoneSupport,
} from './terrainMath';

const ALL_AREAS: AreaId[] = [
  'first-meadow',
  'memory-forest',
  'evening-field',
  'star-garden',
  'greenhouse',
  'treehouse',
  'secret-grove',
  'sunlit-glade',
  'whispering-brook',
];

describe('pond geometry', () => {
  it('normalized distance is 0 at the center and grows outwards', () => {
    expect(getNormalizedPondDistance(POND_CENTER.x, POND_CENTER.z)).toBe(0);
    const near = getNormalizedPondDistance(POND_CENTER.x + 1, POND_CENTER.z);
    const far = getNormalizedPondDistance(POND_CENTER.x + 10, POND_CENTER.z);
    expect(near).toBeGreaterThan(0);
    expect(near).toBeLessThan(1);
    expect(far).toBeGreaterThan(1);
  });

  it('contour scale stays close to 1 for all angles', () => {
    for (let i = 0; i < 64; i++) {
      const scale = getPondContourScale((i / 64) * Math.PI * 2);
      expect(scale).toBeGreaterThan(0.85);
      expect(scale).toBeLessThan(1.15);
    }
  });

  it('pond bed lies below the water surface', () => {
    expect(getFirstMeadowHeight(POND_CENTER.x, POND_CENTER.z)).toBeLessThan(
      POND_WATER_Y,
    );
  });
});

describe('getFirstMeadowHeight', () => {
  it('raises the bench knoll above its surroundings', () => {
    const knoll = getFirstMeadowHeight(BENCH_KNOLL_CENTER.x, BENCH_KNOLL_CENTER.z);
    const away = getFirstMeadowHeight(
      BENCH_KNOLL_CENTER.x + 8,
      BENCH_KNOLL_CENTER.z,
    );
    expect(knoll).toBeGreaterThan(away);
  });

  it('is deterministic and finite across the playable area', () => {
    for (let x = -40; x <= 40; x += 4) {
      for (let z = -40; z <= 40; z += 4) {
        const height = getFirstMeadowHeight(x, z);
        expect(Number.isFinite(height)).toBe(true);
        expect(getFirstMeadowHeight(x, z)).toBe(height);
      }
    }
  });

  it('rises towards the distant rim', () => {
    expect(getFirstMeadowHeight(100, 0)).toBeGreaterThan(
      getFirstMeadowHeight(0, 0),
    );
  });
});

describe('getFirstMeadowNormal', () => {
  it('returns a unit vector pointing upwards', () => {
    const normal = getFirstMeadowNormal(2, 3, new THREE.Vector3());
    expect(normal.length()).toBeCloseTo(1);
    expect(normal.y).toBeGreaterThan(0);
  });
});

describe('getAreaHeight', () => {
  it('delegates first-meadow to getFirstMeadowHeight', () => {
    expect(getAreaHeight('first-meadow', 3, -4)).toBe(getFirstMeadowHeight(3, -4));
  });

  it('returns finite heights for every area', () => {
    for (const areaId of ALL_AREAS) {
      for (const [x, z] of [
        [0, 0],
        [10, -10],
        [-25, 15],
        [60, 60],
      ] as const) {
        expect(Number.isFinite(getAreaHeight(areaId, x, z))).toBe(true);
      }
    }
  });
});

describe('walk surfaces', () => {
  it('brook bridge deck arches above its banks', () => {
    const center = getWhisperingBrookBridgeDeckY(0);
    const end = getWhisperingBrookBridgeDeckY(3.15);
    expect(center).toBeGreaterThan(end);
  });

  it('uses the bridge deck as walk surface on the brook bridge', () => {
    const terrainY = getAreaHeight(
      'whispering-brook',
      WHISPERING_BROOK_BRIDGE_CENTER.x,
      WHISPERING_BROOK_BRIDGE_CENTER.z,
    );
    const walkY = getExpandedAreaWalkSurfaceHeight(
      'whispering-brook',
      WHISPERING_BROOK_BRIDGE_CENTER.x,
      WHISPERING_BROOK_BRIDGE_CENTER.z,
      terrainY,
    );
    expect(walkY).toBeGreaterThanOrEqual(getWhisperingBrookBridgeDeckY(0));
  });

  it('treehouse deck is walkable at deck height, ground stays terrain', () => {
    expect(getExpandedAreaWalkSurfaceHeight('treehouse', 0, 0, 0)).toBe(
      TREEHOUSE_DECK_HEIGHT,
    );
    // Under the deck (low current Y) the terrain height is kept.
    expect(getExpandedAreaWalkSurfaceHeight('treehouse', 0, 0, 0, 0)).toBe(0);
    // Outside any structure the terrain height passes through.
    expect(getExpandedAreaWalkSurfaceHeight('first-meadow', 1, 1, 0.42)).toBe(0.42);
  });
});

describe('whispering-brook stepping-stone support', () => {
  it('supports every stone centre at its top height', () => {
    for (const stone of WHISPERING_BROOK_STEPPING_STONES) {
      const support = getWhisperingBrookSteppingStoneSupport(stone.x, stone.z);
      expect(support.onStone).toBe(true);
      expect(support.stoneIndex).toBe(stone.idx);
      expect(support.surfaceY).toBe(stone.topY);
      expect(support.supportRadius).toBeCloseTo(
        stone.topRadius + WHISPERING_BROOK_STONE_SUPPORT_TOLERANCE,
      );
    }
  });

  it('adjacent stone tops nearly touch and their support discs overlap', () => {
    for (let i = 0; i < WHISPERING_BROOK_STEPPING_STONES.length - 1; i++) {
      const a = WHISPERING_BROOK_STEPPING_STONES[i];
      const b = WHISPERING_BROOK_STEPPING_STONES[i + 1];
      const centerDist = Math.hypot(b.x - a.x, b.z - a.z);
      // No visible gap worth floating over (middle pair was ~0.22 m).
      expect(centerDist - a.topRadius - b.topRadius).toBeLessThan(0.05);
      // Support discs overlap, so the midpoint of every step is supported.
      const mid = getWhisperingBrookSteppingStoneSupport(
        (a.x + b.x) / 2,
        (a.z + b.z) / 2,
      );
      expect(mid.onStone).toBe(true);
    }
  });

  it('does not support points in the water beside a stone', () => {
    const stone = WHISPERING_BROOK_STEPPING_STONES[2];
    // Lateral offset well past the top + tolerance, still in the channel.
    const support = getWhisperingBrookSteppingStoneSupport(
      stone.x - 0.75,
      stone.z + 0.35,
    );
    expect(support.onStone).toBe(false);
    expect(support.edgeDistance).toBeGreaterThan(0.15);
  });

  it('walk surface is the stone top on a stone and terrain off it', () => {
    const stone = WHISPERING_BROOK_STEPPING_STONES[2];
    const terrainY = getAreaHeight('whispering-brook', stone.x, stone.z);
    expect(terrainY).toBeLessThan(0);
    expect(
      getExpandedAreaWalkSurfaceHeight(
        'whispering-brook',
        stone.x,
        stone.z,
        terrainY,
      ),
    ).toBe(stone.topY);

    const offX = stone.x - 0.75;
    const offZ = stone.z + 0.35;
    const offTerrainY = getAreaHeight('whispering-brook', offX, offZ);
    expect(
      getExpandedAreaWalkSurfaceHeight(
        'whispering-brook',
        offX,
        offZ,
        offTerrainY,
      ),
    ).toBe(offTerrainY);
  });
});
