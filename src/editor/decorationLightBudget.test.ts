import { describe, expect, it } from 'vitest';
import type { DecorationRecord } from '../storage/saveSchema';
import {
  MAX_DECORATION_POINT_LIGHTS,
  isLightBearingDecoration,
  selectDecorationLightIds,
} from './decorationLightBudget';

function deco(
  id: string,
  itemId: string,
  x: number,
  z: number,
): DecorationRecord {
  return { id, itemId, areaId: 'first-meadow', position: [x, 0, z], rotationY: 0, scale: 1 };
}

describe('decoration light budget', () => {
  it('only lanterns and fairy arches bear real point lights', () => {
    expect(isLightBearingDecoration('garden-lantern')).toBe(true);
    expect(isLightBearingDecoration('fairy-arch-trellis')).toBe(true);
    expect(isLightBearingDecoration('garden-bench-deco')).toBe(false);
  });

  it('caps the number of real lights at the nearest pieces', () => {
    const decorations = Array.from({ length: 12 }, (_, i) =>
      deco(`lantern-${i}`, 'garden-lantern', i * 2, 0),
    );
    const selected = selectDecorationLightIds(decorations, { x: 0, z: 0 });
    expect(selected.size).toBe(MAX_DECORATION_POINT_LIGHTS);
    expect(selected.has('lantern-0')).toBe(true);
    expect(selected.has('lantern-11')).toBe(false);
  });

  it('prefers pieces near the origin over placement order', () => {
    const decorations = [
      deco('far', 'garden-lantern', 20, 0),
      deco('near', 'fairy-arch-trellis', 1, 1),
      deco('bench', 'garden-bench-deco', 0, 0),
    ];
    const selected = selectDecorationLightIds(decorations, { x: 0, z: 0 }, 1);
    expect([...selected]).toEqual(['near']);
  });

  it('is deterministic on ties and honours cap 0 / empty input', () => {
    const decorations = [
      deco('b', 'garden-lantern', 1, 0),
      deco('a', 'garden-lantern', -1, 0),
    ];
    expect([...selectDecorationLightIds(decorations, { x: 0, z: 0 }, 1)]).toEqual(['a']);
    expect(selectDecorationLightIds(decorations, { x: 0, z: 0 }, 0).size).toBe(0);
    expect(selectDecorationLightIds([], { x: 0, z: 0 }).size).toBe(0);
  });
});
