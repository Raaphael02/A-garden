import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  createBootSoleGeometry,
  createHairCapGeometry,
  createHairStrandGeometry,
  createHatBrimGeometry,
  createHeadGeometry,
  createPalmGeometry,
  createSkirtGeometry,
  createTaperedLimbGeometry,
  createTorsoGeometry,
} from './characterGeometry';
import { CHARACTER_COLLIDER_RADIUS, HEAD_SCALE } from './characterGait';

function bounds(geo: THREE.BufferGeometry): THREE.Box3 {
  geo.computeBoundingBox();
  return geo.boundingBox as THREE.Box3;
}

describe('Kopf/Haar', () => {
  it('Kopf ist höher als breit und schmaler als die alte Kugel', () => {
    const b = bounds(createHeadGeometry());
    const size = b.getSize(new THREE.Vector3());
    expect(size.y).toBeGreaterThan(size.x);
    expect(size.x).toBeLessThan(0.28);
    expect(size.y).toBeGreaterThan(0.27);
    expect(size.y).toBeLessThan(0.31);
  });

  it('Haarkappe verdeckt die Augenpartie nicht mehr', () => {
    // Augen relativ zum Kappenzentrum: x ±0,05, y -0,026, z +0,14
    // (Kappe sitzt bei Kopfzentrum + (0, 0,03, -0,022), Augen bei
    // Kopfzentrum + (±0,05, 0,004, 0,118)). Kein Haarvertex darf in
    // diesem Fenster vor z = 0,125 liegen.
    const geo = createHairCapGeometry();
    const pos = geo.attributes.position as THREE.BufferAttribute;
    let maxZ = -Infinity;
    for (let i = 0; i < pos.count; i++) {
      const x = Math.abs(pos.getX(i));
      const y = pos.getY(i);
      if (x > 0.02 && x < 0.085 && y > -0.06 && y < 0.01) {
        maxZ = Math.max(maxZ, pos.getZ(i));
      }
    }
    expect(maxZ).toBeLessThan(0.125);
  });

  it('Haarsträhnen verjüngen sich zur Spitze', () => {
    const geo = createHairStrandGeometry(1);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    let topSpread = 0;
    let tipSpread = 0;
    for (let i = 0; i < pos.count; i++) {
      const t = uv.getX(i);
      if (t < 0.05) topSpread = Math.max(topSpread, Math.abs(pos.getX(i) - 0.098));
      if (t > 0.95) tipSpread = Math.max(tipSpread, Math.abs(pos.getX(i) - 0.118));
    }
    expect(tipSpread).toBeLessThan(topSpread * 0.6);
  });
});

describe('Körper/Kleidung', () => {
  it('Torso bleibt innerhalb des Kollisionsradius', () => {
    const b = bounds(createTorsoGeometry());
    expect(Math.max(Math.abs(b.min.x), Math.abs(b.max.x))).toBeLessThan(
      CHARACTER_COLLIDER_RADIUS,
    );
    expect(b.max.y - b.min.y).toBeGreaterThan(0.4);
  });

  it('Rocksaum hat Falten und bleibt im Kollisionsradius', () => {
    const geo = createSkirtGeometry(0.128, 0.242, 0.32);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    let minHemR = Infinity;
    let maxHemR = 0;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getY(i) < -0.15) {
        const r = Math.hypot(pos.getX(i), pos.getZ(i));
        minHemR = Math.min(minHemR, r);
        maxHemR = Math.max(maxHemR, r);
      }
    }
    // Faltenwurf: Saumradius variiert sichtbar (kein Kegel).
    expect(maxHemR - minHemR).toBeGreaterThan(0.015);
    expect(maxHemR).toBeLessThan(CHARACTER_COLLIDER_RADIUS);
  });

  it('Hutkrempe ragt mit Kopfskalierung nicht über den Collider', () => {
    const b = bounds(createHatBrimGeometry());
    const maxR = Math.max(Math.abs(b.min.x), Math.abs(b.max.x));
    // Früher 0,295 > 0,28: Krempe schnitt in Wände, bevor die
    // Kollision griff. Mit HEAD_SCALE bleibt sie darunter.
    expect(maxR * HEAD_SCALE).toBeLessThan(CHARACTER_COLLIDER_RADIUS);
  });
});

describe('Gliedmaßen/Stiefel', () => {
  it('verjüngtes Bein: Länge exakt, unten schmaler als oben', () => {
    const geo = createTaperedLimbGeometry(0.24, 0.062, 0.056, 0.044);
    const b = bounds(geo);
    expect(b.max.y).toBeLessThanOrEqual(0.013);
    expect(b.min.y).toBeCloseTo(-0.24, 3);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    let topR = 0;
    let bottomR = 0;
    for (let i = 0; i < pos.count; i++) {
      const r = Math.hypot(pos.getX(i), pos.getZ(i));
      if (pos.getY(i) > -0.03) topR = Math.max(topR, r);
      if (pos.getY(i) < -0.21) bottomR = Math.max(bottomR, r);
    }
    expect(bottomR).toBeLessThan(topR);
  });

  it('Sohlenunterkante ist definiert (kein Einsinken wie Kapselstiefel)', () => {
    const b = bounds(createBootSoleGeometry());
    // Unterkante -0,0105..-0,0075: mit Platzierung Fußgelenk 0,035
    // und Sohlenoffset -0,0265 endet die Sohle bei ~0 (Boden).
    expect(b.min.y).toBeGreaterThan(-0.011);
    expect(b.min.y).toBeLessThan(-0.007);
    expect(0.035 - 0.0265 + b.min.y).toBeGreaterThan(-0.003);
    expect(0.035 - 0.0265 + b.min.y).toBeLessThan(0.002);
    // Zehenfeder: vordere Unterkante höher als Ferse.
    const geo = createBootSoleGeometry();
    const pos = geo.attributes.position as THREE.BufferAttribute;
    let toeMinY = Infinity;
    let heelMinY = Infinity;
    for (let i = 0; i < pos.count; i++) {
      if (pos.getZ(i) > 0.06) toeMinY = Math.min(toeMinY, pos.getY(i));
      if (pos.getZ(i) < -0.06) heelMinY = Math.min(heelMinY, pos.getY(i));
    }
    expect(toeMinY).toBeGreaterThan(heelMinY);
  });

  it('Handfläche ist flach und länglich (keine Kugelhand)', () => {
    const b = bounds(createPalmGeometry());
    const size = b.getSize(new THREE.Vector3());
    expect(size.y).toBeGreaterThan(size.x);
    expect(size.z).toBeLessThan(size.x * 0.75);
  });
});
