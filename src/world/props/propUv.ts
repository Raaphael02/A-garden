import * as THREE from 'three';

/**
 * propUv.ts — UV-Korrekturen für Paket-D-Props.
 *
 * Ursache vieler „matschiger/gestreckter“ Oberflächen war nicht die
 * Textur, sondern die UV-Geometrie: BoxGeometry gibt jeder Fläche
 * UV 0..1, egal ob die Fläche 0,05 m oder 3 m groß ist; Custom-
 * Geometrien (Rumpf, Ruinenplatten) hatten oft anisotrope UVs.
 * Diese Helfer skalieren UVs auf Weltmaßstab, sodass eine
 * Texturkachel überall dieselbe Größe hat (siehe tileMeters in
 * propMaterialSpecs.ts). Danach gehört die Textur mit Repeat 1×1
 * auf das Material — die Wiederholung steckt in den UVs.
 */

/** UVs gleichmäßig skalieren (z. B. Zylinderumfang × Höhe). */
export function scaleGeometryUVs<T extends THREE.BufferGeometry>(
  geometry: T,
  scaleU: number,
  scaleV: number,
): T {
  const uv = geometry.getAttribute('uv');
  if (!uv) return geometry;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * scaleU, uv.getY(i) * scaleV);
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * Box-UVs flächenweise auf Weltmaßstab bringen: Jede der sechs
 * BoxGeometry-Flächen bekommt UVs entsprechend ihrer echten
 * Kantenlängen / tileMeters. Ohne das wird dieselbe Holzmaserung
 * auf der schmalen Kante eines Balkens extrem gestreckt und auf
 * der breiten Seite gequetscht.
 */
export function worldScaleBoxUVs<T extends THREE.BufferGeometry>(
  geometry: T,
  widthM: number,
  heightM: number,
  depthM: number,
  tileMeters: number,
): T {
  const uv = geometry.getAttribute('uv');
  const normal = geometry.getAttribute('normal');
  if (!uv || !normal || tileMeters <= 0) return geometry;
  // Flächenmaße je Normalenachse: (u-Kante, v-Kante) in Metern.
  const faceSize = (nx: number, ny: number, nz: number): [number, number] => {
    const ax = Math.abs(nx);
    const ay = Math.abs(ny);
    const az = Math.abs(nz);
    if (ax >= ay && ax >= az) return [depthM, heightM];
    if (ay >= ax && ay >= az) return [widthM, depthM];
    return [widthM, heightM];
  };
  for (let i = 0; i < uv.count; i++) {
    const [uM, vM] = faceSize(normal.getX(i), normal.getY(i), normal.getZ(i));
    uv.setXY(i, (uv.getX(i) * uM) / tileMeters, (uv.getY(i) * vM) / tileMeters);
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * Weltmaßstäbliche Projektions-UVs für Custom-/Extrude-/Prisma-
 * Geometrien ohne brauchbare UVs: UV aus der Position entlang der
 * dominanten Normalenachse (vereinfachtes Triplanar ohne Blending —
 * für Stein/Holz an Ruinen, Sockeln und Platten ausreichend und
 * ohne Shader-Kosten). `seed` verschiebt das Muster deterministisch,
 * damit gleiche Bauteile nicht im Gleichtakt kacheln.
 */
export function projectWorldUVs<T extends THREE.BufferGeometry>(
  geometry: T,
  tileMeters: number,
  seed = 0,
): T {
  const position = geometry.getAttribute('position');
  if (!position || tileMeters <= 0) return geometry;
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals();
  const normal = geometry.getAttribute('normal');
  const offsetU = ((seed * 37) % 100) / 100;
  const offsetV = ((seed * 53) % 100) / 100;
  const uvs = new Float32Array(position.count * 2);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    const ax = Math.abs(normal.getX(i));
    const ay = Math.abs(normal.getY(i));
    const az = Math.abs(normal.getZ(i));
    let u: number;
    let v: number;
    if (ay >= ax && ay >= az) {
      u = x;
      v = z;
    } else if (ax >= az) {
      u = z;
      v = y;
    } else {
      u = x;
      v = y;
    }
    uvs[i * 2] = u / tileMeters + offsetU;
    uvs[i * 2 + 1] = v / tileMeters + offsetV;
  }
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return geometry;
}

/** UV-Spannweite einer Geometrie (für Tests/Diagnose). */
export function geometryUvSpan(geometry: THREE.BufferGeometry): {
  u: number;
  v: number;
} {
  const uv = geometry.getAttribute('uv');
  if (!uv || uv.count === 0) return { u: 0, v: 0 };
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    minU = Math.min(minU, uv.getX(i));
    maxU = Math.max(maxU, uv.getX(i));
    minV = Math.min(minV, uv.getY(i));
    maxV = Math.max(maxV, uv.getY(i));
  }
  return { u: maxU - minU, v: maxV - minV };
}
