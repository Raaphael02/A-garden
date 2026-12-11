import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  geometryUvSpan,
  projectWorldUVs,
  scaleGeometryUVs,
  worldScaleBoxUVs,
} from './propUv';

describe('propUv', () => {
  it('scaleGeometryUVs skaliert die Spannweite', () => {
    const geo = scaleGeometryUVs(new THREE.BoxGeometry(1, 1, 1), 3, 2);
    expect(geometryUvSpan(geo)).toEqual({ u: 3, v: 2 });
  });

  it('worldScaleBoxUVs: große Fläche bekommt mehr Kacheln als schmale Kante', () => {
    // Balken 2 m × 0,1 m × 0,1 m, Holzkachel 1,1 m.
    const geo = worldScaleBoxUVs(new THREE.BoxGeometry(2, 0.1, 0.1), 2, 0.1, 0.1, 1.1);
    const span = geometryUvSpan(geo);
    // Längsfläche: 2/1,1 ≈ 1,82 Kacheln statt vorher 1 (gestreckt).
    expect(span.u).toBeCloseTo(2 / 1.1, 5);
    // Keine Fläche überschreitet die Weltmaßstab-Spanne.
    expect(span.v).toBeLessThanOrEqual(2 / 1.1 + 1e-6);
  });

  it('worldScaleBoxUVs ist für Würfel gleichmäßig (keine Anisotropie)', () => {
    const geo = worldScaleBoxUVs(new THREE.BoxGeometry(1.6, 1.6, 1.6), 1.6, 1.6, 1.6, 1.6);
    expect(geometryUvSpan(geo)).toEqual({ u: 1, v: 1 });
  });

  it('projectWorldUVs erzeugt weltmaßstäbliche UVs für Custom-Geometrie', () => {
    const geo = new THREE.BoxGeometry(3.2, 0.4, 1.6);
    geo.deleteAttribute('uv');
    projectWorldUVs(geo, 1.6, 5);
    const span = geometryUvSpan(geo);
    expect(span.u).toBeGreaterThanOrEqual(2); // 3,2 m / 1,6 m Kachel
    expect(span.v).toBeGreaterThan(0.99);
  });

  it('projectWorldUVs: Seed verschiebt das Muster deterministisch', () => {
    const a = projectWorldUVs(new THREE.BoxGeometry(1, 1, 1), 1, 1);
    const b = projectWorldUVs(new THREE.BoxGeometry(1, 1, 1), 1, 2);
    const a2 = projectWorldUVs(new THREE.BoxGeometry(1, 1, 1), 1, 1);
    expect(a.getAttribute('uv').getX(0)).toBe(a2.getAttribute('uv').getX(0));
    expect(a.getAttribute('uv').getX(0)).not.toBe(b.getAttribute('uv').getX(0));
  });
});
