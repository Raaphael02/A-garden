import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  cloneProceduralTextureSet,
  type ProceduralTextureSet,
} from './proceduralTextures';

function makeSet(): ProceduralTextureSet {
  const make = () => {
    const tex = new THREE.CanvasTexture(
      undefined as unknown as HTMLCanvasElement,
    );
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(2, 2);
    return tex;
  };
  return { map: make(), normalMap: make(), roughnessMap: make() };
}

describe('cloneProceduralTextureSet', () => {
  it('gives each consumer an independent offset (no shared-cache scrolling)', () => {
    const shared = makeSet();
    const brook = cloneProceduralTextureSet(shared);
    const wheel = cloneProceduralTextureSet(shared);

    brook.normalMap.offset.set(0.4, 0.1);
    wheel.normalMap.offset.y = 0.9;

    expect(shared.normalMap.offset.x).toBe(0);
    expect(shared.normalMap.offset.y).toBe(0);
    expect(brook.normalMap.offset.y).toBeCloseTo(0.1);
    expect(wheel.normalMap.offset.x).toBe(0);
    expect(wheel.normalMap.offset.y).toBeCloseTo(0.9);
  });

  it('preserves repeat/wrapping and shares the canvas image', () => {
    const shared = makeSet();
    const clone = cloneProceduralTextureSet(shared);

    expect(clone.normalMap).not.toBe(shared.normalMap);
    expect(clone.normalMap.image).toBe(shared.normalMap.image);
    expect(clone.normalMap.repeat.x).toBe(2);
    expect(clone.normalMap.repeat.y).toBe(2);
    expect(clone.normalMap.wrapS).toBe(THREE.RepeatWrapping);
    expect(clone.normalMap.wrapT).toBe(THREE.RepeatWrapping);
  });
});
