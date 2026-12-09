import { describe, expect, it } from 'vitest';
import type { DecorationRecord } from '../storage/saveSchema';
import { POND_CENTER, getNormalizedPondDistance } from './terrainMath';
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
});
