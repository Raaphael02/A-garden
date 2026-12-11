import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  createPondWaterGeometry,
  POND_WATER_TILE_METERS,
} from './pondWaterGeometry';
import { POND_RADIUS_X, POND_RADIUS_Z } from '../terrainMath';

describe('createPondWaterGeometry (Paket A)', () => {
  const geometry = createPondWaterGeometry();
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  const uv = geometry.attributes.uv as THREE.BufferAttribute;
  const shore = geometry.attributes.aShore as THREE.BufferAttribute;

  it('UVs are isotropic world meters (no ellipse stretch)', () => {
    for (let i = 0; i < pos.count; i++) {
      expect(uv.getX(i)).toBeCloseTo(pos.getX(i) / POND_WATER_TILE_METERS, 6);
      expect(uv.getY(i)).toBeCloseTo(pos.getZ(i) / POND_WATER_TILE_METERS, 6);
    }
    let maxAbsU = 0;
    let maxAbsV = 0;
    for (let i = 0; i < uv.count; i++) {
      maxAbsU = Math.max(maxAbsU, Math.abs(uv.getX(i)));
      maxAbsV = Math.max(maxAbsV, Math.abs(uv.getY(i)));
    }
    // Ausdehnung folgt den Ellipsenradien, Maßstab ist in x/z gleich.
    expect(maxAbsU).toBeGreaterThan((POND_RADIUS_X * 0.95) / POND_WATER_TILE_METERS);
    expect(maxAbsV).toBeGreaterThan((POND_RADIUS_Z * 0.95) / POND_WATER_TILE_METERS);
    expect(maxAbsU / maxAbsV).toBeCloseTo(POND_RADIUS_X / POND_RADIUS_Z, 1);
  });

  it('aShore runs 0 at the center to 1 at the bank', () => {
    expect(shore.getX(0)).toBe(0);
    let maxShore = 0;
    for (let i = 0; i < shore.count; i++) {
      expect(shore.getX(i)).toBeGreaterThanOrEqual(0);
      expect(shore.getX(i)).toBeLessThanOrEqual(1);
      maxShore = Math.max(maxShore, shore.getX(i));
    }
    expect(maxShore).toBe(1);
  });
});
