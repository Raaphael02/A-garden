import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { getFlowerGeometryBank } from './flowerGeometries';

function bounds(geo: THREE.BufferGeometry) {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < pos.count; i++) {
    minX = Math.min(minX, pos.getX(i)); maxX = Math.max(maxX, pos.getX(i));
    minY = Math.min(minY, pos.getY(i)); maxY = Math.max(maxY, pos.getY(i));
  }
  return { minX, maxX, minY, maxY };
}

describe('flower replacement models (Paket E)', () => {
  it('soil mound, sprout, bud, daisy centre and seed keep old footprint', () => {
    const bank = getFlowerGeometryBank();
    const cases: Array<[THREE.BufferGeometry, number, number, number]> = [
      [bank.soilMound, 0.17, -0.02, 0.07],
      [bank.sproutShoot, 0.08, -0.01, 0.09],
      [bank.budCap, 0.055, -0.02, 0.14],
      [bank.daisyCenter, 0.048, -0.012, 0.036],
      [bank.seedPod, 0.028, -0.03, 0.03],
    ];
    for (const [geo, maxX, minY, maxY] of cases) {
      const b = bounds(geo);
      expect(Math.max(Math.abs(b.minX), b.maxX)).toBeLessThan(maxX);
      expect(b.minY).toBeGreaterThan(minY);
      expect(b.maxY).toBeLessThan(maxY);
      expect(geo.attributes.position.count).toBeGreaterThan(50);
    }
    expect(bank.soilMound.attributes.color).toBeDefined();
    expect(bank.seedPod.attributes.color).toBeDefined();
  });
});
