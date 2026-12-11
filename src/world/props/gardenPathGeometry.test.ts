import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  createPathRibbonGeometry,
  PATH_TILE_METERS,
} from './gardenPathGeometry';

describe('createPathRibbonGeometry (Paket A)', () => {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(1, 0, 4),
    new THREE.Vector3(0, 0, 8),
  ]);
  const geometry = createPathRibbonGeometry(curve, 0.78, 20, () => 1.5);
  const uv = geometry.attributes.uv as THREE.BufferAttribute;
  const color = geometry.attributes.color as THREE.BufferAttribute;
  const lateral = geometry.attributes.aLateral as THREE.BufferAttribute;
  const pos = geometry.attributes.position as THREE.BufferAttribute;

  it('UVs are in world meters / tile size (isotropic gravel)', () => {
    // V läuft über die Bogenlänge / Kachelgröße.
    let maxV = 0;
    let maxAbsU = 0;
    for (let i = 0; i < uv.count; i++) {
      maxV = Math.max(maxV, uv.getY(i));
      maxAbsU = Math.max(maxAbsU, Math.abs(uv.getX(i)));
    }
    expect(maxV).toBeCloseTo(curve.getLength() / PATH_TILE_METERS, 1);
    // U: halbe Wegbreite (mit Rand-Wobble) / Kachelgröße.
    expect(maxAbsU).toBeGreaterThan(0.78 / PATH_TILE_METERS);
    expect(maxAbsU).toBeLessThan((0.78 * 1.25) / PATH_TILE_METERS);
    expect(PATH_TILE_METERS).toBeCloseTo(0.85, 5);
  });

  it('alpha fades to zero at both edges, opaque-ish in the center', () => {
    const cols = 9;
    for (let row = 0; row <= 20; row++) {
      expect(color.getW(row * cols)).toBe(0);
      expect(color.getW(row * cols + cols - 1)).toBe(0);
      expect(color.getW(row * cols + 4)).toBeCloseTo(0.96);
    }
  });

  it('aLateral spans -1..1 and height follows terrain + crown', () => {
    let minLat = Infinity;
    let maxLat = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < lateral.count; i++) {
      minLat = Math.min(minLat, lateral.getX(i));
      maxLat = Math.max(maxLat, lateral.getX(i));
      minY = Math.min(minY, pos.getY(i));
      maxY = Math.max(maxY, pos.getY(i));
    }
    expect(minLat).toBe(-1);
    expect(maxLat).toBe(1);
    expect(minY).toBeCloseTo(1.502, 5);
    expect(maxY).toBeCloseTo(1.516, 5);
  });
});
