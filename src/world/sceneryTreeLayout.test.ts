import { describe, expect, it } from 'vitest';
import {
  MEMORY_FOREST_TREES,
  SUNLIT_GLADE_BIRCHES,
  WHISPERING_BROOK_TREES,
} from './sceneryTreeLayout';
import {
  CHARACTER_COLLIDER_RADIUS,
  resolveCharacterWorldCollision,
} from './worldCollision';

describe('sceneryTreeLayout (Paket E, Kollisions-Audit)', () => {
  it('covers every rendered tree (counts match scenery)', () => {
    expect(MEMORY_FOREST_TREES).toHaveLength(28);
    expect(SUNLIT_GLADE_BIRCHES).toHaveLength(13);
    expect(WHISPERING_BROOK_TREES).toHaveLength(11);
  });

  it('collider radius matches visible trunk foot, not a fat group circle', () => {
    for (const tree of MEMORY_FOREST_TREES) {
      expect(tree.colliderRadius).toBeCloseTo(0.24 * 1.55 * tree.scale, 6);
    }
    for (const tree of SUNLIT_GLADE_BIRCHES) {
      // Birkenfuß ~0,26*scale statt früher 0,40-0,46 pauschal.
      expect(tree.colliderRadius).toBeCloseTo(0.165 * 1.55 * tree.scale, 6);
      expect(tree.colliderRadius).toBeLessThan(0.36);
    }
    for (const tree of WHISPERING_BROOK_TREES) {
      expect(tree.colliderRadius).toBeCloseTo(0.24 * 1.55 * tree.scale, 6);
    }
  });

  it('memory-forest trees block the character (previously walk-through)', () => {
    for (const tree of MEMORY_FOREST_TREES.slice(0, 12)) {
      const out = { x: 0, z: 0 };
      resolveCharacterWorldCollision(
        'memory-forest',
        tree.x,
        tree.z,
        [],
        out,
      );
      expect(Math.hypot(out.x - tree.x, out.z - tree.z)).toBeGreaterThanOrEqual(
        tree.colliderRadius + CHARACTER_COLLIDER_RADIUS - 0.02,
      );
    }
  });

  it('outer birch/brook trees block too, inner birch no longer over-blocks', () => {
    const outerBirch = SUNLIT_GLADE_BIRCHES[SUNLIT_GLADE_BIRCHES.length - 1];
    const out = { x: 0, z: 0 };
    resolveCharacterWorldCollision(
      'sunlit-glade',
      outerBirch.x,
      outerBirch.z,
      [],
      out,
    );
    expect(
      Math.hypot(out.x - outerBirch.x, out.z - outerBirch.z),
    ).toBeGreaterThanOrEqual(
      outerBirch.colliderRadius + CHARACTER_COLLIDER_RADIUS - 0.02,
    );

    // Neben einer inneren Birke (0,55 m Abstand) bleibt man stehen:
    // früher drückte der 0,42er-Collider einen weg (unsichtbare Wand).
    const birch = SUNLIT_GLADE_BIRCHES[0];
    const beside = { x: 0, z: 0 };
    resolveCharacterWorldCollision(
      'sunlit-glade',
      birch.x + 0.55,
      birch.z,
      [],
      beside,
    );
    expect(Math.hypot(beside.x - (birch.x + 0.55), beside.z - birch.z)).toBeLessThan(0.05);

    const outerBrook = WHISPERING_BROOK_TREES[WHISPERING_BROOK_TREES.length - 1];
    const brookOut = { x: 0, z: 0 };
    resolveCharacterWorldCollision(
      'whispering-brook',
      outerBrook.x,
      outerBrook.z,
      [],
      brookOut,
    );
    expect(
      Math.hypot(brookOut.x - outerBrook.x, brookOut.z - outerBrook.z),
    ).toBeGreaterThanOrEqual(
      outerBrook.colliderRadius + CHARACTER_COLLIDER_RADIUS - 0.02,
    );
  });
});
