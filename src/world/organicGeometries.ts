import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

function ensureNonIndexedUniform(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  if (!nonIndexed.attributes.uv) {
    const count = nonIndexed.attributes.position.count;
    nonIndexed.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return nonIndexed;
}


/**
 * Glatte Vertex-Normalen für nicht-indizierte Geometrien.
 *
 * `IcosahedronGeometry` und `mergeGeometries(toNonIndexed())` liefern
 * duplizierte Vertices pro Dreieck; `computeVertexNormals()` erzeugt
 * darauf reine Facetten-Normalen – genau der Low-Poly-Look, den die
 * organischen Formen vermeiden sollen. Hier werden die flächen-
 * gewichteten Normalen aller Dreiecke gemittelt, die sich eine
 * Position teilen (UV-Nähte bleiben erhalten, weil nur die Normalen,
 * nicht die Vertices verschmolzen werden). Positionen ändern sich
 * nicht, Kollisionen/Spielstände sind also unberührt.
 */
export function smoothVertexNormals(
  geometry: THREE.BufferGeometry,
): THREE.BufferGeometry {
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  const index = geometry.index;
  const triCount = index ? index.count / 3 : pos.count / 3;
  const sums = new Map<string, [number, number, number]>();
  const keyOf = (i: number) =>
    `${Math.round(pos.getX(i) * 1e5)},${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    cb.subVectors(c, b);
    ab.subVectors(a, b);
    cb.cross(ab); // flächengewichtet (2 * Dreiecksfläche)
    for (const i of [i0, i1, i2]) {
      const key = keyOf(i);
      const sum = sums.get(key);
      if (sum) {
        sum[0] += cb.x; sum[1] += cb.y; sum[2] += cb.z;
      } else {
        sums.set(key, [cb.x, cb.y, cb.z]);
      }
    }
  }
  const normals = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const sum = sums.get(keyOf(i)) ?? [0, 1, 0];
    const len = Math.hypot(sum[0], sum[1], sum[2]) || 1;
    normals[i * 3] = sum[0] / len;
    normals[i * 3 + 1] = sum[1] / len;
    normals[i * 3 + 2] = sum[2] / len;
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return geometry;
}

export type VegetationLodLevel = 'near' | 'mid' | 'far';

/**
 * Distanz-LOD für Vegetation/Modelle als wiederverwendbarer Helfer.
 * Schwellen je Qualitätsstufe (siehe core/graphics.ts): Auf `low`
 * wird früher vereinfacht, auf `high` bleibt Detail länger stehen.
 * Reine Funktion, damit Aufrufer (Instancing-Buckets, THREE.LOD)
 * sie ohne Szenen-Setup testen können.
 */
export function resolveVegetationLod(
  distance: number,
  tier: 'low' | 'medium' | 'high' = 'high',
): VegetationLodLevel {
  if (!Number.isFinite(distance)) return 'far';
  const [nearMax, midMax] =
    tier === 'high' ? [18, 38] : tier === 'medium' ? [14, 30] : [10, 22];
  if (distance <= nearMax) return 'near';
  if (distance <= midMax) return 'mid';
  return 'far';
}

export interface VegetationLodDetail {
  /** Icosahedron-Detail für Kronen/Felsen/Büsche. */
  icosahedronDetail: number;
  grassBladesPerCluster: number;
  fernFronds: number;
  castShadow: boolean;
}

export function vegetationLodDetail(
  level: VegetationLodLevel,
): VegetationLodDetail {
  switch (level) {
    case 'near':
      return { icosahedronDetail: 3, grassBladesPerCluster: 7, fernFronds: 8, castShadow: true };
    case 'mid':
      return { icosahedronDetail: 2, grassBladesPerCluster: 5, fernFronds: 6, castShadow: true };
    case 'far':
      return { icosahedronDetail: 1, grassBladesPerCluster: 3, fernFronds: 4, castShadow: false };
  }
}

function clampDetail(detail: number, max = 4): number {
  return THREE.MathUtils.clamp(Math.round(detail), 0, max);
}

/**
 * Natural weathered organic boulder (high subdivision + multi-octave strata displacement).
 * Zero low-poly faceted look.
 */
export function createOrganicBoulderGeometry(
  seed = 1,
  radius = 0.44,
  detail = 3,
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, clampDetail(detail));
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const s = seed * 1.73;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;

    // Multi-frequency organic strata and soft erosion
    const macro =
      0.16 * Math.sin(nx * 2.7 + s) * Math.cos(nz * 2.4 - s * 0.7) +
      0.1 * Math.cos(ny * 3.5 + nx * 2.1 + s * 1.3);
    const strata = 0.055 * Math.sin(ny * 8.5 + nx * 3.0 + s * 0.5);
    const micro = 0.025 * Math.sin(nx * 14.0 + nz * 12.0 - ny * 9.0);
    const disp = 1 + macro + strata + micro;

    // Slightly flatter underside for natural ground seating
    const yScale = ny < 0 ? 0.56 : 0.76;
    pos.setXYZ(i, x * disp * 1.08, y * disp * yScale, z * disp * 0.94);
  }

  smoothVertexNormals(geo);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * River-smoothed organic pebble stone.
 */
export function createOrganicPebbleGeometry(
  seed = 1,
  radius = 0.16,
  detail = 2,
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, clampDetail(detail));
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const s = seed * 2.1;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 1 + 0.11 * Math.sin(x * 16 + s) * Math.cos(z * 14 - s);
    pos.setXYZ(i, x * n * 1.15, y * n * 0.62, z * n * 0.95);
  }
  smoothVertexNormals(geo);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Flat-topped, weathered river stepping stone whose local y=0 sits at the
 * walkable crown and tapers down to y=-1.0 so submerged pedestals anchor cleanly
 * into the riverbed without floating.
 */
export function createRiverSteppingStoneGeometry(
  seed = 1,
  detail = 3,
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.0, clampDetail(detail));
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const s = seed * 1.91;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const horizLen = Math.hypot(x, z);
    const ang = Math.atan2(z, x);

    const contour =
      1 +
      0.08 * Math.sin(ang * 3 + s) +
      0.045 * Math.cos(ang * 5 - s * 0.7) +
      0.028 * Math.sin(ang * 2 + 0.8);

    // Taper smoothly inward below the shoulder so underwater bases look like natural river boulders
    const radialScale =
      y >= 0.28
        ? 1.0 - Math.max(0, (y - 0.55) * 0.08)
        : THREE.MathUtils.lerp(0.64, 1.0, THREE.MathUtils.clamp((y + 1.0) / 1.28, 0, 1));

    const strataRipple =
      y < 0.28 ? 1 + 0.04 * Math.sin(y * 9.5 + ang * 2.0 + s) : 1.0;

    let outY: number;
    if (y >= 0.34) {
      // Gentle weathered walkable river-slab crown around y = 0
      const edgeDrop = (1 - THREE.MathUtils.clamp((y - 0.34) / 0.66, 0, 1)) * 0.022;
      const microRelief = 0.004 * Math.sin(x * 6.5 + z * 5.8 + s);
      outY = -edgeDrop + microRelief * (1 - horizLen * 0.3);
    } else {
      const lowerT = THREE.MathUtils.clamp((0.34 - y) / 1.34, 0, 1);
      outY = -0.022 - Math.pow(lowerT, 0.92) * 0.978;
    }

    pos.setXYZ(
      i,
      x * contour * radialScale * strataRipple * 1.05,
      outY,
      z * contour * radialScale * strataRipple * 0.94,
    );
  }

  smoothVertexNormals(geo);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Organic multi-bough tree trunk with root buttresses.
 */
export function createSculptedTreeTrunkGeometry(seed = 1): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const leanX = Math.sin(seed * 1.9) * 0.06;
  const leanZ = Math.cos(seed * 2.3) * 0.06;

  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.05 + leanX, 0.92, 0.03 + leanZ),
    new THREE.Vector3(-0.04 + leanX * 0.5, 1.95, 0.05 - leanZ * 0.5),
    new THREE.Vector3(0.02, 2.95, 0.01),
  ]);
  const trunk = new THREE.TubeGeometry(trunkCurve, 14, 1, 10, false);
  const pos = trunk.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const c = trunkCurve.getPointAt(t);
    const flare = t < 0.22 ? 1 + Math.pow(1 - t / 0.22, 1.5) * 0.52 : 1;
    const radius = THREE.MathUtils.lerp(0.24, 0.095, t) * flare;
    for (let j = 0; j < 11; j++) {
      const idx = i * 11 + j;
      const ox = pos.getX(idx) - c.x;
      const oy = pos.getY(idx) - c.y;
      const oz = pos.getZ(idx) - c.z;
      // Längsrippen der Rinde: Radius wellt sich um den Umfang und
      // wandert langsam mit der Höhe, statt ein perfekter Zylinder
      // zu bleiben. Amplitude klein genug, dass Silhouette/Kollision
      // (Stammradius) praktisch gleich bleiben.
      const ridge =
        1 + 0.045 * Math.sin(Math.atan2(oz, ox) * 7 + t * 9 + seed * 1.7);
      pos.setXYZ(
        idx,
        c.x + ox * radius * ridge,
        c.y + oy * radius,
        c.z + oz * radius * ridge,
      );
    }
  }
  parts.push(trunk);

  // Three natural ascending boughs
  const boughs: Array<Array<[number, number, number]>> = [
    [
      [0, 1.9, 0.03],
      [-0.44, 2.45, 0.25],
      [-0.84, 3.02, 0.42],
    ],
    [
      [0, 2.08, 0],
      [0.48, 2.58, -0.2],
      [0.86, 3.08, -0.36],
    ],
    [
      [0, 2.25, -0.02],
      [0.12, 2.75, 0.45],
      [0.24, 3.22, 0.78],
    ],
  ];

  for (const pts of boughs) {
    const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
    const bough = new THREE.TubeGeometry(curve, 8, 1, 7, false);
    const bPos = bough.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i <= 8; i++) {
      const t = i / 8;
      const c = curve.getPointAt(t);
      const r = THREE.MathUtils.lerp(0.088, 0.032, t);
      for (let j = 0; j < 8; j++) {
        const idx = i * 8 + j;
        bPos.setXYZ(
          idx,
          c.x + (bPos.getX(idx) - c.x) * r,
          c.y + (bPos.getY(idx) - c.y) * r,
          c.z + (bPos.getZ(idx) - c.z) * r,
        );
      }
    }
    parts.push(bough);
  }

  // Four organic root buttresses grounding the trunk
  for (let r = 0; r < 4; r++) {
    const ang = r * (Math.PI * 0.5) + seed * 0.4;
    const rootCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(ang) * 0.14, 0.42, Math.sin(ang) * 0.14),
      new THREE.Vector3(Math.cos(ang) * 0.34, 0.12, Math.sin(ang) * 0.34),
      new THREE.Vector3(Math.cos(ang) * 0.52, -0.02, Math.sin(ang) * 0.52),
    ]);
    const root = new THREE.TubeGeometry(rootCurve, 6, 0.085, 6, false);
    parts.push(root);
  }

  const normalized = parts.map((p) => ensureNonIndexedUniform(p));
  const merged = mergeGeometries(normalized, false);
  parts.forEach((p) => p.dispose());
  normalized.forEach((p) => p.dispose());
  smoothVertexNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Multi-layered organic tree crown with vertex AO shading (darker interior/underside, sunlit crown).
 */
export function createSculptedTreeCrownGeometry(
  seed = 1,
  canopyScale = 1,
  detail = 2,
): THREE.BufferGeometry {
  const lobes: Array<{ pos: [number, number, number]; scale: [number, number, number] }> = [
    { pos: [0, 3.45, 0], scale: [1.18, 0.94, 1.16] },
    { pos: [-0.86, 3.04, 0.42], scale: [0.88, 0.72, 0.86] },
    { pos: [0.88, 3.1, -0.36], scale: [0.92, 0.74, 0.9] },
    { pos: [0.22, 3.16, 0.8], scale: [0.84, 0.68, 0.82] },
    { pos: [-0.26, 3.22, -0.76], scale: [0.86, 0.7, 0.84] },
    { pos: [0.06, 4.02, 0.05], scale: [0.86, 0.68, 0.84] },
    { pos: [0.58, 3.68, 0.48], scale: [0.74, 0.62, 0.74] },
    { pos: [-0.62, 3.62, -0.44], scale: [0.74, 0.62, 0.72] },
  ];

  const parts = lobes.map((l, idx) => {
    const g = new THREE.IcosahedronGeometry(1, clampDetail(detail, 3));
    const pos = g.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      // Leafy billowing profile
      const puff =
        1 +
        0.15 * Math.sin(vx * 3.4 + idx + seed) * Math.cos(vz * 3.1 - idx) +
        0.09 * Math.sin(vy * 4.5 + vx * 2.2) +
        0.05 * Math.cos(vz * 6.2 + vy * 5.0);
      const yFlat = vy < 0 ? 0.74 : 0.92;
      pos.setXYZ(i, vx * puff, vy * puff * yFlat, vz * puff);

      // Subtle canopy self-occlusion & sunlit top brightness
      const heightNorm = THREE.MathUtils.clamp((vy + 1) * 0.5, 0, 1);
      const shade = THREE.MathUtils.lerp(0.74, 1.12, heightNorm);
      colors[i * 3] = shade;
      colors[i * 3 + 1] = shade * (0.99 + heightNorm * 0.04);
      colors[i * 3 + 2] = shade * (0.96 - heightNorm * 0.03);
    }

    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.scale(
      l.scale[0] * canopyScale,
      l.scale[1] * canopyScale,
      l.scale[2] * canopyScale,
    );
    g.translate(l.pos[0] * canopyScale, l.pos[1], l.pos[2] * canopyScale);
    return g;
  });

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  smoothVertexNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Single sculpted organic foliage lobe for bespoke hero trees (e.g. Treehouse oak, Secret Grove).
 */
export function createOrganicFoliageLobeGeometry(
  seed = 1,
  radius = 1,
  detail = 3,
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, clampDetail(detail));
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;

    const billow =
      1 +
      0.16 * Math.sin(nx * 3.6 + seed) * Math.cos(nz * 3.2 - seed) +
      0.1 * Math.sin(ny * 4.8 + nx * 2.5) +
      0.05 * Math.cos((nx + nz) * 7.2);
    const yFactor = ny < 0 ? 0.72 : 0.9;
    pos.setXYZ(i, x * billow, y * billow * yFactor, z * billow);

    const h = THREE.MathUtils.clamp((ny + 1) * 0.5, 0, 1);
    const ao = THREE.MathUtils.lerp(0.75, 1.12, h);
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao * (0.99 + h * 0.04);
    colors[i * 3 + 2] = ao * 0.96;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  smoothVertexNormals(geo);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Organic multi-cluster garden shrub.
 */
export function createOrganicShrubGeometry(seed = 1, detail = 2): THREE.BufferGeometry {
  const puffs: Array<{ pos: [number, number, number]; scale: [number, number, number] }> = [
    { pos: [0, 0.31, 0], scale: [0.54, 0.4, 0.52] },
    { pos: [-0.32, 0.24, 0.16], scale: [0.39, 0.3, 0.37] },
    { pos: [0.33, 0.23, -0.14], scale: [0.41, 0.32, 0.39] },
    { pos: [0.12, 0.25, 0.31], scale: [0.35, 0.28, 0.35] },
    { pos: [-0.14, 0.27, -0.29], scale: [0.37, 0.29, 0.35] },
  ];
  const parts = puffs.map((p, idx) => {
    const g = new THREE.IcosahedronGeometry(1, clampDetail(detail, 3));
    const pos = g.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const bump =
        1 +
        0.13 * Math.sin(vx * 4.5 + idx + seed) * Math.cos(vz * 4.2) +
        0.07 * Math.sin(vy * 6.0);
      pos.setXYZ(i, vx * bump, vy * bump, vz * bump);
      const h = THREE.MathUtils.clamp((vy + 1) * 0.5, 0, 1);
      const ao = THREE.MathUtils.lerp(0.76, 1.1, h);
      colors[i * 3] = ao;
      colors[i * 3 + 1] = ao;
      colors[i * 3 + 2] = ao;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.scale(p.scale[0], p.scale[1], p.scale[2]);
    g.translate(p.pos[0], p.pos[1], p.pos[2]);
    return g;
  });

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  smoothVertexNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Multi-blade natural grass cluster with varied heights, curvature, and root-to-tip shading.
 */
export function createOrganicGrassClusterGeometry(bladeCount = 5): THREE.BufferGeometry {
  const blades: THREE.BufferGeometry[] = [];
  const specs = [
    { angle: 0.0, h: 0.34, w: 0.052, bend: 0.08, dist: 0.02 },
    { angle: 1.35, h: 0.28, w: 0.048, bend: 0.065, dist: 0.032 },
    { angle: 2.55, h: 0.37, w: 0.05, bend: 0.095, dist: 0.026 },
    { angle: 3.9, h: 0.24, w: 0.045, bend: 0.055, dist: 0.034 },
    { angle: 5.15, h: 0.31, w: 0.048, bend: 0.075, dist: 0.028 },
    { angle: 0.72, h: 0.26, w: 0.042, bend: 0.06, dist: 0.04 },
    { angle: 2.05, h: 0.33, w: 0.046, bend: 0.085, dist: 0.018 },
    { angle: 3.35, h: 0.29, w: 0.044, bend: 0.07, dist: 0.038 },
    { angle: 4.65, h: 0.35, w: 0.047, bend: 0.09, dist: 0.022 },
  ].slice(0, THREE.MathUtils.clamp(Math.round(bladeCount), 3, 9));

  const rootColor = new THREE.Color('#4c723b');
  const tipColor = new THREE.Color('#a4cc76');
  const temp = new THREE.Color();

  for (const sp of specs) {
    const geom = new THREE.PlaneGeometry(sp.w, sp.h, 1, 4);
    geom.translate(0, sp.h * 0.5, 0);
    const pos = geom.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = THREE.MathUtils.clamp(y / sp.h, 0, 1);
      const x = pos.getX(i) * (1 - t * 0.88);
      const bend = t * t * sp.bend;
      pos.setXYZ(i, x, y, bend);

      temp.copy(rootColor).lerp(tipColor, Math.pow(t, 0.85));
      colors[i * 3] = temp.r;
      colors[i * 3 + 1] = temp.g;
      colors[i * 3 + 2] = temp.b;
    }

    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geom.rotateY(sp.angle);
    geom.translate(Math.cos(sp.angle) * sp.dist, 0, Math.sin(sp.angle) * sp.dist);
    geom.computeVertexNormals();
    blades.push(geom);
  }

  const merged = mergeGeometries(blades, false);
  blades.forEach((g) => g.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Arched woodland fern rosette (6 curved tapered fronds, zero cone primitives).
 */
export function createOrganicFernGeometry(frondCount = 6): THREE.BufferGeometry {
  const fronds: THREE.BufferGeometry[] = [];
  const count = THREE.MathUtils.clamp(Math.round(frondCount), 4, 10);
  for (let f = 0; f < count; f++) {
    const ang = (f / count) * Math.PI * 2 + (f % 2) * 0.14;
    const len = f % 2 === 0 ? 0.44 : 0.36;
    const g = new THREE.PlaneGeometry(0.14, len, 2, 5);
    g.translate(0, len * 0.5, 0);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const baseC = new THREE.Color('#3c6638');
    const tipC = new THREE.Color('#7aad5c');
    const tmp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = THREE.MathUtils.clamp(y / len, 0, 1);
      const widthEnv = Math.sin(t * Math.PI) * (1 - t * 0.35);
      // Leaflets serration wave
      const serrate = 1 + 0.18 * Math.sin(t * Math.PI * 7);
      const archOut = Math.pow(t, 1.35) * len * 0.72;
      const droopY = y * (1 - t * 0.42);
      pos.setXYZ(i, x * widthEnv * serrate, droopY, archOut);

      tmp.copy(baseC).lerp(tipC, t);
      colors[i * 3] = tmp.r;
      colors[i * 3 + 1] = tmp.g;
      colors[i * 3 + 2] = tmp.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.rotateX(0.32);
    g.rotateY(ang);
    g.computeVertexNormals();
    fronds.push(g);
  }

  const merged = mergeGeometries(fronds, false);
  fronds.forEach((g) => g.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Multi-spike sculpted lavender tuft (instead of a single capsule).
 */
export function createLavenderClusterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const spikes = [
    { x: 0, z: 0, h: 0.46, leanX: 0.05, leanZ: 0.03 },
    { x: 0.06, z: 0.04, h: 0.39, leanX: 0.14, leanZ: 0.08 },
    { x: -0.05, z: 0.05, h: 0.42, leanX: -0.12, leanZ: 0.11 },
    { x: 0.02, z: -0.06, h: 0.37, leanX: 0.04, leanZ: -0.14 },
  ];

  for (const sp of spikes) {
    const stem = new THREE.CylinderGeometry(0.008, 0.012, sp.h * 0.62, 5);
    stem.translate(sp.x, sp.h * 0.31, sp.z);
    stem.rotateZ(sp.leanX);
    stem.rotateX(sp.leanZ);
    parts.push(stem);

    for (let w = 0; w < 3; w++) {
      const whorl = new THREE.SphereGeometry(0.034 - w * 0.004, 7, 5);
      whorl.scale(0.85, 1.45, 0.85);
      whorl.translate(
        sp.x + sp.leanX * 0.25,
        sp.h * (0.58 + w * 0.14),
        sp.z + sp.leanZ * 0.25,
      );
      parts.push(whorl);
    }
  }

  const normalized = parts.map((p) => ensureNonIndexedUniform(p));
  const merged = mergeGeometries(normalized, false);
  parts.forEach((p) => p.dispose());
  normalized.forEach((p) => p.dispose());
  smoothVertexNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Natural 3-blossom wildflower cluster with delicate petals (instead of CylinderGeometry).
 */
export function createWildflowerSprayGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const offsets = [
    { x: 0, z: 0, h: 0.26, tilt: 0.06 },
    { x: 0.055, z: 0.035, h: 0.21, tilt: -0.12 },
    { x: -0.045, z: 0.04, h: 0.19, tilt: 0.14 },
  ];

  for (const o of offsets) {
    for (let p = 0; p < 5; p++) {
      const ang = (p / 5) * Math.PI * 2;
      const petal = new THREE.SphereGeometry(0.024, 7, 5);
      petal.scale(0.7, 0.26, 1.4);
      petal.translate(0, 0, 0.03);
      petal.rotateY(ang);
      petal.rotateZ(o.tilt);
      petal.translate(o.x, o.h, o.z);
      parts.push(petal);
    }
    const center = new THREE.SphereGeometry(0.018, 7, 5);
    center.scale(1, 0.65, 1);
    center.translate(o.x, o.h + 0.005, o.z);
    parts.push(center);
  }

  const normalized = parts.map((p) => ensureNonIndexedUniform(p));
  const merged = mergeGeometries(normalized, false);
  parts.forEach((p) => p.dispose());
  normalized.forEach((p) => p.dispose());
  smoothVertexNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Multi-faceted brilliant prism crystal / diamond geometry.
 */
export function createBrilliantCrystalGeometry(
  radius = 0.18,
  height = 0.42,
): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.0, -height * 0.5),
    new THREE.Vector2(radius * 0.65, -height * 0.16),
    new THREE.Vector2(radius, height * 0.08),
    new THREE.Vector2(radius * 0.72, height * 0.34),
    new THREE.Vector2(0.0, height * 0.5),
  ];
  const geo = new THREE.LatheGeometry(profile, 8);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Natural organic woodland mushroom with curved stem, flared gill rim, and domed cap.
 */
export function createOrganicMushroomGeometry(): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.02, 0.005),
    new THREE.Vector2(0.016, 0.038),
    new THREE.Vector2(0.014, 0.076),
    new THREE.Vector2(0.015, 0.092),
    new THREE.Vector2(0.062, 0.086),
    new THREE.Vector2(0.074, 0.095),
    new THREE.Vector2(0.066, 0.114),
    new THREE.Vector2(0.038, 0.132),
    new THREE.Vector2(0.0, 0.14),
  ];
  const geo = new THREE.LatheGeometry(profile, 14);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Soft radial additive halo texture for luminous crystals, moon, and lanterns.
 */
let cachedHaloTex: THREE.CanvasTexture | null = null;
export function getSoftGlowHaloTexture(): THREE.CanvasTexture {
  if (cachedHaloTex) return cachedHaloTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      1,
      size * 0.5,
      size * 0.5,
      size * 0.5,
    );
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.22, 'rgba(255, 248, 232, 0.68)');
    grad.addColorStop(0.55, 'rgba(220, 236, 255, 0.22)');
    grad.addColorStop(1.0, 'rgba(200, 224, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedHaloTex = tex;
  return tex;
}

/**
 * Crisp folded origami paper boat with pointed bow/stern, flared hull sides,
 * recessed inner cockpit folds, and central peaked sail triangle.
 */
export function createOrigamiPaperBoatGeometry(): THREE.BufferGeometry {
  type V3 = [number, number, number];
  const positions: number[] = [];
  const colors: number[] = [];

  const cEdge = new THREE.Color('#fbf5ea');
  const cKeel = new THREE.Color('#e5dccb');
  const cCrease = new THREE.Color('#ded2bc');
  const cSail = new THREE.Color('#fffaf0');

  const pushTri = (
    a: V3,
    b: V3,
    c: V3,
    ca: THREE.Color,
    cb: THREE.Color,
    cc: THREE.Color,
  ) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  };

  const bow: V3 = [0, 0.115, 0.24];
  const stern: V3 = [0, 0.115, -0.24];
  const keelMid: V3 = [0, -0.016, 0];
  const keelFore: V3 = [0, -0.012, 0.145];
  const keelAft: V3 = [0, -0.012, -0.145];

  const rimLM: V3 = [-0.115, 0.068, 0];
  const rimLF: V3 = [-0.086, 0.082, 0.125];
  const rimLA: V3 = [-0.086, 0.082, -0.125];
  const rimRM: V3 = [0.115, 0.068, 0];
  const rimRF: V3 = [0.086, 0.082, 0.125];
  const rimRA: V3 = [0.086, 0.082, -0.125];

  const inLM: V3 = [-0.056, 0.016, 0];
  const inLF: V3 = [-0.036, 0.022, 0.105];
  const inLA: V3 = [-0.036, 0.022, -0.105];
  const inRM: V3 = [0.056, 0.016, 0];
  const inRF: V3 = [0.036, 0.022, 0.105];
  const inRA: V3 = [0.036, 0.022, -0.105];
  const inFore: V3 = [0, 0.028, 0.145];
  const inAft: V3 = [0, 0.028, -0.145];

  const sailPeak: V3 = [0, 0.21, 0];
  const sailFore: V3 = [0, 0.024, 0.105];
  const sailAft: V3 = [0, 0.024, -0.105];
  const sailLeft: V3 = [-0.046, 0.022, 0];
  const sailRight: V3 = [0.046, 0.022, 0];

  // Outer hull - port (left)
  pushTri(bow, keelFore, rimLF, cEdge, cKeel, cEdge);
  pushTri(rimLF, keelFore, keelMid, cEdge, cKeel, cKeel);
  pushTri(rimLF, keelMid, rimLM, cEdge, cKeel, cEdge);
  pushTri(rimLM, keelMid, keelAft, cEdge, cKeel, cKeel);
  pushTri(rimLM, keelAft, rimLA, cEdge, cKeel, cEdge);
  pushTri(rimLA, keelAft, stern, cEdge, cKeel, cEdge);

  // Outer hull - starboard (right)
  pushTri(bow, rimRF, keelFore, cEdge, cEdge, cKeel);
  pushTri(rimRF, rimRM, keelMid, cEdge, cEdge, cKeel);
  pushTri(rimRF, keelMid, keelFore, cEdge, cKeel, cKeel);
  pushTri(rimRM, rimRA, keelAft, cEdge, cEdge, cKeel);
  pushTri(rimRM, keelAft, keelMid, cEdge, cKeel, cKeel);
  pushTri(rimRA, stern, keelAft, cEdge, cEdge, cKeel);

  // Inner folded walls - port
  pushTri(bow, rimLF, inFore, cEdge, cEdge, cCrease);
  pushTri(rimLF, inLF, inFore, cEdge, cCrease, cCrease);
  pushTri(rimLF, rimLM, inLM, cEdge, cEdge, cCrease);
  pushTri(rimLF, inLM, inLF, cEdge, cCrease, cCrease);
  pushTri(rimLM, rimLA, inLA, cEdge, cEdge, cCrease);
  pushTri(rimLM, inLA, inLM, cEdge, cCrease, cCrease);
  pushTri(rimLA, stern, inAft, cEdge, cEdge, cCrease);
  pushTri(rimLA, inAft, inLA, cEdge, cCrease, cCrease);

  // Inner folded walls - starboard
  pushTri(bow, inFore, rimRF, cEdge, cCrease, cEdge);
  pushTri(rimRF, inFore, inRF, cEdge, cCrease, cCrease);
  pushTri(rimRF, inRM, rimRM, cEdge, cCrease, cEdge);
  pushTri(rimRF, inRF, inRM, cEdge, cCrease, cCrease);
  pushTri(rimRM, inRA, rimRA, cEdge, cCrease, cEdge);
  pushTri(rimRM, inRM, inRA, cEdge, cCrease, cCrease);
  pushTri(rimRA, inAft, stern, cEdge, cCrease, cEdge);
  pushTri(rimRA, inRA, inAft, cEdge, cCrease, cCrease);

  // Recessed deck floor connecting inner walls to central pyramid base
  pushTri(inFore, inLF, sailFore, cCrease, cCrease, cCrease);
  pushTri(inFore, sailFore, inRF, cCrease, cCrease, cCrease);
  pushTri(inLF, inLM, sailLeft, cCrease, cCrease, cCrease);
  pushTri(inLF, sailLeft, sailFore, cCrease, cCrease, cCrease);
  pushTri(inLM, inLA, sailLeft, cCrease, cCrease, cCrease);
  pushTri(inLA, sailAft, sailLeft, cCrease, cCrease, cCrease);
  pushTri(inLA, inAft, sailAft, cCrease, cCrease, cCrease);
  pushTri(inAft, inRA, sailAft, cCrease, cCrease, cCrease);
  pushTri(inRF, sailFore, sailRight, cCrease, cCrease, cCrease);
  pushTri(inRF, sailRight, inRM, cCrease, cCrease, cCrease);
  pushTri(inRM, sailRight, sailAft, cCrease, cCrease, cCrease);
  pushTri(inRM, sailAft, inRA, cCrease, cCrease, cCrease);

  // Central origami sail pyramid (4 crisp triangles)
  pushTri(sailPeak, sailFore, sailLeft, cSail, cCrease, cCrease);
  pushTri(sailPeak, sailLeft, sailAft, cSail, cCrease, cCrease);
  pushTri(sailPeak, sailAft, sailRight, cSail, cCrease, cCrease);
  pushTri(sailPeak, sailRight, sailFore, cSail, cCrease, cCrease);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}
