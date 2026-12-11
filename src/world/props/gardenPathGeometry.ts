import * as THREE from 'three';
import { PROCEDURAL_SURFACE_CATALOG } from '../proceduralTextures';

/**
 * Wegband-Geometrie (Paket A: Wege).
 *
 * UVs sind in Weltmetern / Kachelgröße angegeben, nicht mehr in
 * willkürlichen Faktoren (vorher: U 0..1 über die Wegbreite ×
 * Repeat 2, V Länge×0,62 × Repeat 2 — zufällig ungefähr quadratisch,
 * aber an die Repeat-Wahl des Materials gekoppelt und bei anderer
 * Wegbreite verzerrt). Jetzt gilt: Textur-Repeat 1, ein Kies-
 * Steinchen ist überall ~7 cm, unabhängig von Wegbreite/-länge.
 *
 * 9 Spalten statt 5 für weicheren Alpha-/Farbverlauf zum Gras;
 * `aLateral` (-1..1) steuert im Shader Abnutzung in der Mitte und
 * Moos am Rand.
 */
export const PATH_TILE_METERS = PROCEDURAL_SURFACE_CATALOG.gravel.tileMeters;

const COL_FRACS = [-1, -0.78, -0.52, -0.26, 0, 0.26, 0.52, 0.78, 1];
const COL_ALPHAS = [0, 0.34, 0.68, 0.88, 0.96, 0.88, 0.68, 0.34, 0];
const COL_HEIGHTS = [0.002, 0.006, 0.01, 0.014, 0.016, 0.014, 0.01, 0.006, 0.002];

export function createPathRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  halfWidth: number,
  segments: number,
  heightAt: (x: number, z: number) => number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const laterals: number[] = [];
  const indices: number[] = [];

  const centerColor = new THREE.Color('#c8baa0');
  const midColor = new THREE.Color('#b6ac8f');
  const outerColor = new THREE.Color('#98a67b');
  const tmpColor = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  const length = curve.getLength();
  const cols = COL_FRACS.length;

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    curve.getTangentAt(t, tangent);
    side.crossVectors(tangent, up).normalize();
    const edgeWobble =
      1 + 0.14 * Math.sin(t * 26.0 + p.x) + 0.08 * Math.cos(t * 41.0 - p.z);

    for (let k = 0; k < cols; k++) {
      const frac = COL_FRACS[k];
      const lateral =
        frac * halfWidth * (Math.abs(frac) > 0.7 ? edgeWobble : 1.0);
      const wx = p.x + side.x * lateral;
      const wz = p.z + side.z * lateral;
      const wy = heightAt(wx, wz) + COL_HEIGHTS[k];
      positions.push(wx, wy, wz);

      const edgeMix = Math.abs(frac);
      tmpColor
        .copy(centerColor)
        .lerp(midColor, Math.min(1, edgeMix * 1.6))
        .lerp(outerColor, Math.max(0, edgeMix - 0.55) * 1.8);
      colors.push(tmpColor.r, tmpColor.g, tmpColor.b, COL_ALPHAS[k]);
      // Weltmeter-UV: U quer (Meter), V entlang der Bogenlänge.
      uvs.push(lateral / PATH_TILE_METERS, (t * length) / PATH_TILE_METERS);
      laterals.push(frac);
    }
  }

  for (let i = 0; i < segments; i++) {
    const row = i * cols;
    const nextRow = (i + 1) * cols;
    for (let k = 0; k < cols - 1; k++) {
      indices.push(row + k, nextRow + k, row + k + 1);
      indices.push(row + k + 1, nextRow + k, nextRow + k + 1);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute(
    'aLateral',
    new THREE.Float32BufferAttribute(laterals, 1),
  );
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
