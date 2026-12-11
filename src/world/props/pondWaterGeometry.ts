import * as THREE from 'three';
import { PROCEDURAL_SURFACE_CATALOG } from '../proceduralTextures';
import {
  getPondContourScale,
  POND_RADIUS_X,
  POND_RADIUS_Z,
} from '../terrainMath';

/**
 * Teich-Wasserfläche (Paket A: Wasser).
 *
 * UV-Ursachenfix: Vorher waren die UVs ein Einheitskreis (0..1 über
 * den Durchmesser), die Wasser-Normal-Textur wurde dadurch auf der
 * Ellipse (6,9 m × 5,5 m) anisotrop verzerrt — Wellen in x um ~25 %
 * gestreckt gegenüber z. Jetzt sind die UVs Weltmeter / Kachelgröße
 * (isotrop), und die radiale Ufer-Nähe liegt als eigenes Attribut
 * `aShore` (0 = Mitte, 1 = Ufer) für Tiefen-/Schaum-Shader vor,
 * statt aus den UVs zurückgerechnet zu werden.
 */
export const POND_WATER_TILE_METERS =
  PROCEDURAL_SURFACE_CATALOG['water-normal'].tileMeters;

export function createPondWaterGeometry(): THREE.BufferGeometry {
  const rings = 18;
  const segments = 64;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const shore: number[] = [];
  const indices: number[] = [];

  positions.push(0, 0, 0);
  normals.push(0, 1, 0);
  uvs.push(0, 0);
  shore.push(0);

  for (let r = 1; r <= rings; r++) {
    const radialRatio = r / rings;
    for (let s = 0; s < segments; s++) {
      const angle = (s / segments) * Math.PI * 2;
      const contour = getPondContourScale(angle);
      // Extend slightly past nominal shore (1.02) so edges tuck cleanly into the rising earth bank
      const x = Math.cos(angle) * POND_RADIUS_X * contour * radialRatio * 1.02;
      const z = Math.sin(angle) * POND_RADIUS_Z * contour * radialRatio * 1.02;

      positions.push(x, 0, z);
      normals.push(0, 1, 0);
      uvs.push(x / POND_WATER_TILE_METERS, z / POND_WATER_TILE_METERS);
      shore.push(radialRatio);
    }
  }

  for (let s = 0; s < segments; s++) {
    const next = (s + 1) % segments;
    indices.push(0, 1 + next, 1 + s);
  }

  for (let r = 1; r < rings; r++) {
    const ringStart = 1 + (r - 1) * segments;
    const nextRingStart = 1 + r * segments;
    for (let s = 0; s < segments; s++) {
      const next = (s + 1) % segments;
      const a = ringStart + s;
      const b = ringStart + next;
      const c = nextRingStart + s;
      const d = nextRingStart + next;
      indices.push(a, b, d);
      indices.push(a, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('aShore', new THREE.Float32BufferAttribute(shore, 1));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  return geometry;
}
