import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { smoothVertexNormals } from '../organicGeometries';
import { applyBoxProjectedUvs } from '../vegetationMaterials';

function ensureUniformGeometry(
  geo: THREE.BufferGeometry,
  withColor = false,
): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  if (!nonIndexed.attributes.normal) {
    nonIndexed.computeVertexNormals();
  }
  const posCount = nonIndexed.attributes.position.count;
  if (!nonIndexed.attributes.uv) {
    nonIndexed.setAttribute(
      'uv',
      new THREE.BufferAttribute(new Float32Array(posCount * 2), 2),
    );
  }
  if (withColor && !nonIndexed.attributes.color) {
    const white = new Float32Array(posCount * 3);
    white.fill(1);
    nonIndexed.setAttribute('color', new THREE.BufferAttribute(white, 3));
  }
  if (!withColor && nonIndexed.attributes.color) {
    nonIndexed.deleteAttribute('color');
  }
  return nonIndexed;
}

function mergeUniform(
  parts: THREE.BufferGeometry[],
  withColor = false,
): THREE.BufferGeometry {
  const normalized = parts.map((p) => ensureUniformGeometry(p, withColor));
  const merged = mergeGeometries(normalized, false);
  parts.forEach((p) => p.dispose());
  normalized.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

function paintRgb(
  geo: THREE.BufferGeometry,
  colorAt: (x: number, y: number, z: number) => readonly [number, number, number],
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const [r, g, b] = colorAt(pos.getX(i), pos.getY(i), pos.getZ(i));
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function lathe(
  points: ReadonlyArray<readonly [number, number]>,
  segments = 20,
): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    points.map(([r, y]) => new THREE.Vector2(Math.max(0.0005, r), y)),
    segments,
  );
}

/**
 * Gedrechselte Holz- oder Messing-Zierknäufe (Bettpfosten, Halbwand,
 * Giebelspitzen, Vorhangstangen, Kuppeldach). Ursprung y = 0 am Fuß.
 */
export function createTurnedFinialGeometry(
  radius = 0.055,
  height = 0.14,
  segments = 18,
): THREE.BufferGeometry {
  const geo = lathe(
    [
      [radius * 0.72, 0.0],
      [radius * 0.78, height * 0.08],
      [radius * 0.42, height * 0.17],
      [radius * 0.96, height * 0.36],
      [radius * 1.0, height * 0.49],
      [radius * 0.76, height * 0.64],
      [radius * 0.34, height * 0.78],
      [radius * 0.2, height * 0.9],
      [0.001, height],
    ],
    segments,
  );
  applyBoxProjectedUvs(geo, Math.max(0.12, radius * 2.5), 11);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Gedrechselter Schubladen- oder Schrankknauf (+Z aus dem Möbel heraus).
 */
export function createTurnedKnobGeometry(
  radius = 0.02,
  depth = 0.032,
): THREE.BufferGeometry {
  const geo = lathe(
    [
      [radius * 0.56, 0.0],
      [radius * 0.62, depth * 0.14],
      [radius * 0.34, depth * 0.3],
      [radius * 0.4, depth * 0.48],
      [radius * 1.0, depth * 0.68],
      [radius * 0.92, depth * 0.88],
      [radius * 0.45, depth * 0.98],
      [0.001, depth],
    ],
    16,
  );
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Tropfen- oder Flammenform (Kerzenflammen, Feuerschalen, Wassertropfen).
 * Ursprung mittig entlang Y (-height/2 .. +height/2).
 */
export function createTeardropGeometry(
  radius = 0.022,
  height = 0.068,
  segments = 14,
): THREE.BufferGeometry {
  const geo = lathe(
    [
      [0.001, -height * 0.5],
      [radius * 0.72, -height * 0.42],
      [radius * 1.0, -height * 0.22],
      [radius * 0.86, 0.0],
      [radius * 0.52, height * 0.24],
      [radius * 0.2, height * 0.42],
      [0.001, height * 0.5],
    ],
    segments,
  );
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Gewölbter Metall-Lampenschirm mit Bördelrand und Messingkragen
 * für Pendelleuchten (Ursprung oben am Hals).
 */
export function createPendantShadeGeometry(
  radius = 0.175,
  height = 0.16,
): THREE.BufferGeometry {
  const geo = lathe(
    [
      [radius * 0.18, 0.0],
      [radius * 0.22, -height * 0.12],
      [radius * 0.46, -height * 0.32],
      [radius * 0.82, -height * 0.68],
      [radius * 1.0, -height * 0.94],
      [radius * 1.03, -height],
      [radius * 0.96, -height * 0.96],
      [radius * 0.76, -height * 0.66],
      [radius * 0.42, -height * 0.32],
      [radius * 0.17, -height * 0.12],
    ],
    24,
  );
  applyBoxProjectedUvs(geo, 0.35, 19);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Gedrechselter Messing-/Kupferkessel mit abgesetztem Deckelrand & Deckelknauf.
 */
export function createKettleBodyGeometry(
  radius = 0.09,
  height = 0.14,
): THREE.BufferGeometry {
  const geo = lathe(
    [
      [0.001, 0.0],
      [radius * 0.74, 0.0],
      [radius * 0.98, height * 0.24],
      [radius * 1.0, height * 0.46],
      [radius * 0.84, height * 0.68],
      [radius * 0.56, height * 0.8],
      [radius * 0.62, height * 0.84],
      [radius * 0.54, height * 0.88],
      [radius * 0.36, height * 0.93],
      [radius * 0.14, height * 0.95],
      [0.09 * 0.22, height * 1.02],
      [0.001, height * 1.05],
    ],
    22,
  );
  applyBoxProjectedUvs(geo, 0.24, 23);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Getrocknetes Kräuter-/Blütenbündel mit zusammengebundenem Stielende,
 * Schleifenband und aufgefächerten Spitzen (Ursprung in Mitte zum Aufhängen).
 */
export function createDriedHerbBundleGeometry(
  radius = 0.068,
  height = 0.24,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bundle = lathe(
    [
      [radius * 0.18, height * 0.5],
      [radius * 0.26, height * 0.32],
      [radius * 0.18, height * 0.2],
      [radius * 0.45, height * 0.08],
      [radius * 0.86, -height * 0.16],
      [radius * 1.0, -height * 0.38],
      [radius * 0.76, -height * 0.5],
      [0.001, -height * 0.48],
    ],
    14,
  );
  const bPos = bundle.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bPos.count; i++) {
    const x = bPos.getX(i);
    const y = bPos.getY(i);
    const z = bPos.getZ(i);
    const ang = Math.atan2(z, x);
    const tDown = THREE.MathUtils.clamp((height * 0.2 - y) / (height * 0.7), 0, 1);
    const rib = 1 + 0.14 * tDown * Math.sin(ang * 7 + y * 28);
    bPos.setXYZ(i, x * rib, y, z * rib);
  }
  bundle.computeVertexNormals();
  paintRgb(bundle, (_x, y) => {
    const shade = y > height * 0.16 ? 0.76 : y > height * 0.05 ? 0.88 : 1.02;
    return [shade, shade * 1.02, shade * 0.96];
  });
  parts.push(bundle);

  const tie = new THREE.TorusGeometry(radius * 0.24, radius * 0.075, 7, 14);
  tie.rotateX(Math.PI / 2);
  tie.translate(0, height * 0.22, 0);
  paintRgb(tie, () => [0.85, 0.72, 0.54]);
  parts.push(tie);

  const merged = mergeUniform(parts, true);
  applyBoxProjectedUvs(merged, 0.22, 7);
  return merged;
}

/**
 * Gerippte steinerne Gartenurne / Amphora mit Fußring und Lippe.
 */
export function createCarvedUrnGeometry(
  radius = 0.24,
  height = 0.62,
): THREE.BufferGeometry {
  const geo = lathe(
    [
      [0.001, 0.0],
      [radius * 0.68, 0.0],
      [radius * 0.72, height * 0.08],
      [radius * 0.44, height * 0.18],
      [radius * 0.4, height * 0.26],
      [radius * 0.88, height * 0.48],
      [radius * 0.96, height * 0.66],
      [radius * 0.74, height * 0.82],
      [radius * 0.82, height * 0.9],
      [radius * 1.04, height * 0.96],
      [radius * 0.98, height],
      [radius * 0.7, height * 0.95],
      [radius * 0.56, height * 0.74],
      [0.001, height * 0.7],
    ],
    22,
  );
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > height * 0.28 && y < height * 0.78) {
      const ang = Math.atan2(z, x);
      const flute = 1 + 0.042 * Math.sin(ang * 14);
      pos.setXYZ(i, x * flute, y, z * flute);
    }
  }
  applyBoxProjectedUvs(geo, 0.45, 31);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Erntefrucht (Apfel / Kürbis / Birne) mit leichter Rippenstruktur und
 * eingesunkener Stielgrube.
 */
export function createHarvestFruitGeometry(
  radius = 0.056,
  height = 0.102,
  ribs = 6,
): THREE.BufferGeometry {
  const fruit = lathe(
    [
      [0.001, -height * 0.4],
      [radius * 0.52, -height * 0.46],
      [radius * 0.96, -height * 0.22],
      [radius * 1.0, 0.05 * height],
      [radius * 0.82, height * 0.34],
      [radius * 0.42, height * 0.46],
      [0.001, height * 0.35],
    ],
    16,
  );
  const pos = fruit.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const rib = 1 + 0.055 * Math.sin(ang * ribs);
    pos.setXYZ(i, x * rib, y, z * rib);
  }
  fruit.computeVertexNormals();
  const stem = new THREE.CylinderGeometry(radius * 0.08, radius * 0.11, height * 0.26, 6);
  stem.rotateZ(0.18);
  stem.translate(0, height * 0.44, 0);
  const merged = mergeUniform([fruit, stem], false);
  applyBoxProjectedUvs(merged, 0.14, 17);
  return merged;
}

/**
 * Geschwungenes vierblättriges Kleeblatt aus herzförmigen Extrude-Blättchen.
 */
export function createCloverLeafGeometry(radius = 0.058): THREE.BufferGeometry {
  const heart = new THREE.Shape();
  heart.moveTo(0, 0);
  heart.bezierCurveTo(-radius * 0.35, radius * 0.45, -radius * 0.85, radius * 0.72, -radius * 0.42, radius * 1.05);
  heart.bezierCurveTo(-radius * 0.16, radius * 1.2, -radius * 0.04, radius * 0.98, 0, radius * 0.82);
  heart.bezierCurveTo(radius * 0.04, radius * 0.98, radius * 0.16, radius * 1.2, radius * 0.42, radius * 1.05);
  heart.bezierCurveTo(radius * 0.85, radius * 0.72, radius * 0.35, radius * 0.45, 0, 0);

  const leafletBase = new THREE.ExtrudeGeometry(heart, {
    depth: 0.008,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 2,
    curveSegments: 8,
  });
  leafletBase.rotateX(-Math.PI / 2);

  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const l = leafletBase.clone();
    l.rotateX(-0.12);
    l.rotateY((i / 4) * Math.PI * 2 + 0.18);
    l.translate(0, 0.004 * (i % 2), 0);
    parts.push(l);
  }
  leafletBase.dispose();
  const merged = mergeUniform(parts, false);
  applyBoxProjectedUvs(merged, 0.12, 5);
  return merged;
}

/**
 * Gepresster fünfblättriger Blütenabdruck für die Ton-Schreibtafel.
 */
export function createPressedFlowerGeometry(
  radius = 0.048,
): THREE.BufferGeometry {
  const petalShape = new THREE.Shape();
  petalShape.moveTo(0, 0);
  petalShape.quadraticCurveTo(-radius * 0.34, radius * 0.55, 0, radius * 0.96);
  petalShape.quadraticCurveTo(radius * 0.34, radius * 0.55, 0, 0);

  const petalBase = new THREE.ExtrudeGeometry(petalShape, {
    depth: 0.006,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.0025,
    bevelSegments: 2,
    curveSegments: 7,
  });
  petalBase.rotateX(-Math.PI / 2);

  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    const p = petalBase.clone();
    p.rotateY((i / 5) * Math.PI * 2);
    p.translate(0, 0.002, 0);
    parts.push(p);
  }
  petalBase.dispose();

  const center = new THREE.CylinderGeometry(radius * 0.22, radius * 0.24, 0.011, 12);
  center.translate(0, 0.0065, 0);
  parts.push(center);

  const stem = new THREE.BoxGeometry(radius * 0.12, 0.006, radius * 1.15);
  stem.rotateY(0.24);
  stem.translate(-radius * 0.22, 0.004, radius * 0.72);
  parts.push(stem);

  const merged = mergeUniform(parts, false);
  applyBoxProjectedUvs(merged, 0.12, 41);
  return merged;
}

/**
 * Gepolstertes Kissen mit abgerundeter Squircle-Form und mittlerer Heftung.
 */
export function createTuftedCushionGeometry(
  radius = 0.33,
  height = 0.12,
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 3);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const rNorm = Math.min(1, Math.hypot(x, z) / radius);
    const ang = Math.atan2(z, x);
    // Leichte Quadratformung + Kissennaht + Tuft-Delle in der Mitte
    const squircle = 1 + 0.05 * Math.cos(ang * 4);
    const tuftPinch = Math.exp(-(rNorm * rNorm) * 14) * 0.36;
    const pleat = 1 + 0.04 * Math.sin(ang * 12) * rNorm;
    const yScale = (height * 0.5) / radius;
    pos.setXYZ(
      i,
      x * squircle,
      y * yScale * pleat * (1 - tuftPinch),
      z * squircle,
    );
  }
  applyBoxProjectedUvs(geo, 0.45, 13);
  smoothVertexNormals(geo);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Körniger Futter- und Beerenhaufen für die Terrakotta-Futterschalen.
 */
export function createKibbleMoundGeometry(
  radius = 0.145,
  height = 0.072,
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1, 3);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const seedColA = new THREE.Color('#cfa056');
  const seedColB = new THREE.Color('#b67d3d');
  const berryCol = new THREE.Color('#9e4f48');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const clampedY = Math.max(0, y);
    const r = Math.hypot(x, z);
    const grain =
      0.08 * Math.sin(x * 23 + z * 19) * Math.cos(z * 21 - x * 17) +
      0.045 * Math.sin(r * 34 + Math.atan2(z, x) * 9);
    const domeY = clampedY * height * (1 + grain * 1.8);
    pos.setXYZ(i, x * radius * (1 + grain * 0.35), domeY, z * radius * (1 + grain * 0.35));

    const speckle = Math.sin(x * 29 - z * 23);
    if (speckle > 0.72 && clampedY > 0.25) {
      tmp.copy(berryCol);
    } else {
      tmp.copy(seedColA).lerp(seedColB, THREE.MathUtils.clamp((speckle + 1) * 0.5, 0, 1));
    }
    const ao = THREE.MathUtils.lerp(0.74, 1.08, clampedY);
    colors[i * 3] = tmp.r * ao;
    colors[i * 3 + 1] = tmp.g * ao;
    colors[i * 3 + 2] = tmp.b * ao;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  applyBoxProjectedUvs(geo, 0.22, 9);
  smoothVertexNormals(geo);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Gedrechseltes Einmach-/Wunschglas mit verjüngtem Hals und Schraublippe.
 */
export function createWishJarGeometry(
  radius = 0.1,
  height = 0.24,
): THREE.BufferGeometry {
  const geo = lathe(
    [
      [0.001, 0.0],
      [radius * 0.88, 0.0],
      [radius * 1.0, height * 0.1],
      [radius * 1.0, height * 0.66],
      [radius * 0.82, height * 0.82],
      [radius * 0.72, height * 0.88],
      [radius * 0.76, height * 0.94],
      [radius * 0.7, height],
      [0.001, height],
    ],
    20,
  );
  applyBoxProjectedUvs(geo, 0.24, 15);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Fliegenpilz-Sitzbank (toadstool-seat): geschwungener Stiel mit Stielring
 * plus asymmetrisch gewellter Hut bei exakt SEAT_SURFACE_Y.toadstool = 0.58 m.
 */
export function createToadstoolSeatStemGeometry(): THREE.BufferGeometry {
  const stem = lathe(
    [
      [0.001, 0.0],
      [0.24, 0.0],
      [0.23, 0.08],
      [0.185, 0.19],
      [0.155, 0.3],
      [0.18, 0.38],
      [0.37, 0.375],
      [0.001, 0.375],
    ],
    22,
  );
  const pos = stem.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = THREE.MathUtils.clamp(y / 0.38, 0, 1);
    const curveX = Math.sin(t * Math.PI) * 0.022;
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const flute = 1 + 0.03 * Math.sin(ang * 11) * (1 - t * 0.5);
    pos.setXYZ(i, x * flute + curveX, y, z * flute);
  }
  applyBoxProjectedUvs(stem, 0.45, 7);
  stem.computeVertexNormals();
  stem.computeBoundingSphere();
  return stem;
}

export function createToadstoolSeatCapGeometry(): THREE.BufferGeometry {
  // Oberkante in der Mitte bleibt genau bei y ~ 0.60, Sitzfläche ~ 0.58.
  const cap = lathe(
    [
      [0.001, 0.37],
      [0.39, 0.368],
      [0.46, 0.395],
      [0.42, 0.46],
      [0.31, 0.535],
      [0.16, 0.582],
      [0.001, 0.6],
    ],
    28,
  );
  const pos = cap.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    const ang = Math.atan2(z, x);
    const rimWave = Math.max(0, (r - 0.18) / 0.28);
    const wave =
      0.015 * rimWave * Math.sin(ang * 5 + 0.6) +
      0.008 * rimWave * Math.cos(ang * 3 - 0.4);
    pos.setY(i, y + wave);
  }
  applyBoxProjectedUvs(cap, 0.42, 29);
  cap.computeVertexNormals();
  cap.computeBoundingSphere();
  return cap;
}

/**
 * Gemeißelte Wächter-Reliefplatte für die Quellwächter-Stele (Archäologie):
 * Nischenbogen, gefalteter Mantel, erhobene Flügel-/Lorbeerarme statt Kugelfigur.
 */
export function createCarvedSteleReliefGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Gestufte Nischen-Umrahmung
  const archFrame = new THREE.TorusGeometry(0.165, 0.022, 8, 18, Math.PI);
  archFrame.translate(0, 0.88, 0.068);
  parts.push(archFrame);

  // Kopf / Kapuzen-Silhouette (leicht abgeflachtes Relief, kein Schneemann-Ball)
  const hood = lathe(
    [
      [0.001, 0.8],
      [0.065, 0.81],
      [0.08, 0.89],
      [0.068, 0.97],
      [0.028, 1.02],
      [0.001, 1.03],
    ],
    14,
  );
  hood.scale(1.0, 1.0, 0.42);
  hood.translate(0, 0, 0.065);
  parts.push(hood);

  // Gewandeter Körper mit senkrechten Faltenrillen
  const robe = lathe(
    [
      [0.001, 0.46],
      [0.145, 0.46],
      [0.125, 0.62],
      [0.11, 0.74],
      [0.078, 0.81],
      [0.001, 0.81],
    ],
    16,
  );
  const rPos = robe.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < rPos.count; i++) {
    const x = rPos.getX(i);
    const z = rPos.getZ(i);
    const ang = Math.atan2(z, x);
    const fold = 1 + 0.08 * Math.sin(ang * 9);
    rPos.setXYZ(i, x * fold, rPos.getY(i), z * fold);
  }
  robe.scale(1.0, 1.0, 0.42);
  robe.translate(0, 0, 0.062);
  parts.push(robe);

  // Eingemeißelte Gewandärmel zur Opferschale
  for (const side of [-1, 1]) {
    const sleeve = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.095, 0.76, 0.075),
        new THREE.Vector3(side * 0.155, 0.64, 0.095),
        new THREE.Vector3(side * 0.11, 0.5, 0.115),
      ]),
      10,
      0.028,
      8,
      false,
    );
    parts.push(sleeve);
  }

  const merged = mergeUniform(parts, false);
  applyBoxProjectedUvs(merged, 0.45, 53);
  smoothVertexNormals(merged);
  return merged;
}

/**
 * Steinerne Wächter-Eule (Monument `guardian-statue`):
 * durchgehende gedrechselte Körper-Kopf-Silhouette mit gefächerten
 * Brustschuppen, geschnitzten Brauenbögen, angelegten Flügelplatten und
 * gefächertem Schwanzfächer statt aufeinandergesetzten Kugeln.
 */
export function createCarvedGuardianOwlGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Durchgehender Körper-Hals-Kopf-Korpus
  const body = lathe(
    [
      [0.001, 1.08],
      [0.32, 1.1],
      [0.44, 1.32],
      [0.45, 1.56],
      [0.38, 1.82],
      [0.29, 1.96],
      [0.33, 2.15],
      [0.3, 2.34],
      [0.2, 2.46],
      [0.001, 2.48],
    ],
    22,
  );
  body.scale(0.96, 1, 0.86);
  const bPos = body.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < bPos.count; i++) {
    const x = bPos.getX(i);
    const y = bPos.getY(i);
    const z = bPos.getZ(i);
    // Brustfedern-Schuppen vorne und leichte Federrippen rundum
    const ang = Math.atan2(z, x);
    if (y > 1.2 && y < 1.85 && z > 0.06) {
      const scallop = Math.sin(y * 34 + Math.cos(ang * 10)) * 0.012;
      bPos.setZ(i, z + scallop);
    }
  }
  body.computeVertexNormals();
  parts.push(body);

  // Ohrbüschel (geschwungene Stein-Hörner) & Brauenkämme
  for (const sd of [-1, 1]) {
    const tuft = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(sd * 0.14, 2.36, 0.05),
        new THREE.Vector3(sd * 0.22, 2.52, -0.01),
        new THREE.Vector3(sd * 0.29, 2.64, -0.07),
      ]),
      8,
      0.065,
      8,
      false,
    );
    parts.push(tuft);

    const brow = new THREE.TorusGeometry(0.115, 0.024, 7, 14, Math.PI * 0.88);
    brow.rotateZ(sd > 0 ? 0.22 : Math.PI - 0.22 - Math.PI * 0.88);
    brow.translate(sd * 0.13, 2.24, 0.26);
    parts.push(brow);

    // Geflügelte Seitenplatte (geschwungenes Profil)
    const wingShape = new THREE.Shape();
    wingShape.moveTo(0, 0.42);
    wingShape.bezierCurveTo(0.18, 0.34, 0.22, -0.05, 0.06, -0.45);
    wingShape.bezierCurveTo(-0.08, -0.35, -0.14, 0.05, 0, 0.42);
    const wing = new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.08,
      bevelEnabled: true,
      bevelThickness: 0.025,
      bevelSize: 0.02,
      bevelSegments: 2,
      curveSegments: 10,
    });
    wing.rotateY(sd * Math.PI * 0.46);
    wing.rotateZ(-sd * 0.14);
    wing.translate(sd * 0.39, 1.54, -0.04);
    parts.push(wing);
  }

  // Gefächerter Schwanz
  for (let f = -1; f <= 1; f++) {
    const feather = new THREE.BoxGeometry(0.12, 0.46, 0.06);
    feather.rotateX(0.55);
    feather.rotateZ(f * 0.16);
    feather.translate(f * 0.09, 1.2, -0.38);
    parts.push(feather);
  }

  const merged = mergeUniform(parts, false);
  applyBoxProjectedUvs(merged, 0.85, 61);
  smoothVertexNormals(merged);
  return merged;
}

/**
 * Geschnitzte kleine Garteneule (Easter-Egg-Fundstück), ohne Kugelaugen-Kapsel.
 */
export function createMiniCarvedOwlGeometry(): THREE.BufferGeometry {
  const body = lathe(
    [
      [0.001, 0.0],
      [0.085, 0.0],
      [0.105, 0.09],
      [0.1, 0.19],
      [0.084, 0.24],
      [0.094, 0.29],
      [0.082, 0.34],
      [0.036, 0.37],
      [0.001, 0.375],
    ],
    18,
  );
  const parts: THREE.BufferGeometry[] = [body];
  for (const sd of [-1, 1]) {
    const ear = new THREE.ConeGeometry(0.024, 0.06, 7);
    ear.rotateZ(-sd * 0.3);
    ear.translate(sd * 0.062, 0.365, 0.01);
    parts.push(ear);

    const wing = new THREE.SphereGeometry(0.085, 10, 8);
    wing.scale(0.32, 1.12, 0.65);
    wing.rotateZ(sd * 0.14);
    wing.translate(sd * 0.092, 0.15, -0.01);
    parts.push(wing);
  }
  const merged = mergeUniform(parts, false);
  applyBoxProjectedUvs(merged, 0.22, 67);
  smoothVertexNormals(merged);
  return merged;
}

/**
 * Schlafender Sandstein-Fuchs mit weichem Rückenbogen, Schnauze und
 * um den Körper gelegtem buschigem Schwanz (Easter-Egg-Fundstück).
 */
export function createSleepingStoneFoxGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  const body = new THREE.IcosahedronGeometry(0.145, 2);
  body.scale(1.24, 0.68, 0.96);
  body.translate(0, 0.085, 0);
  parts.push(body);

  // Weicher Kopf mit verjüngter Schnauze
  const head = lathe(
    [
      [0.001, -0.04],
      [0.068, -0.025],
      [0.072, 0.015],
      [0.048, 0.055],
      [0.024, 0.092],
      [0.001, 0.105],
    ],
    14,
  );
  head.rotateX(Math.PI * 0.56);
  head.rotateY(0.45);
  head.translate(0.11, 0.155, 0.045);
  parts.push(head);

  // Spitze Fuchsohren
  for (const [ox, oz, rz] of [
    [0.085, 0.005, 0.22],
    [0.135, 0.06, -0.2],
  ] as const) {
    const ear = new THREE.ConeGeometry(0.024, 0.062, 8);
    ear.rotateZ(rz);
    ear.translate(ox, 0.225, oz);
    parts.push(ear);
  }

  // Um die Flanke gelegter Schwanz
  const tail = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.14, 0.07, -0.03),
      new THREE.Vector3(-0.12, 0.085, 0.11),
      new THREE.Vector3(0.01, 0.08, 0.145),
      new THREE.Vector3(0.13, 0.075, 0.115),
    ]),
    14,
    0.044,
    10,
    false,
  );
  parts.push(tail);

  const merged = mergeUniform(parts, false);
  applyBoxProjectedUvs(merged, 0.35, 73);
  smoothVertexNormals(merged);
  return merged;
}

/**
 * Gedrechselte Gartenwichtel-Figur mit verjüngtem Mantel, Bart und Zipfelmütze.
 */
export function createGardenGnomeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const cloak = lathe(
    [
      [0.001, 0.0],
      [0.115, 0.0],
      [0.12, 0.03],
      [0.098, 0.16],
      [0.082, 0.23],
      [0.07, 0.31],
      [0.086, 0.33],
      [0.095, 0.345],
      [0.068, 0.42],
      [0.032, 0.51],
      [0.01, 0.565],
      [0.001, 0.575],
    ],
    18,
  );
  paintRgb(cloak, (_x, y) => {
    if (y < 0.235) return [0.35, 0.48, 0.61]; // Mantelblau
    if (y < 0.325) return [0.94, 0.82, 0.73]; // Gesicht
    return [0.78, 0.35, 0.29]; // Zipfelmütze
  });
  parts.push(cloak);

  // Bart & Nase
  const beard = lathe(
    [
      [0.001, -0.07],
      [0.025, -0.045],
      [0.046, 0.0],
      [0.042, 0.035],
      [0.001, 0.045],
    ],
    12,
  );
  beard.scale(1.0, 1.0, 0.6);
  beard.translate(0, 0.205, 0.062);
  paintRgb(beard, () => [0.96, 0.94, 0.9]);
  parts.push(beard);

  const merged = mergeUniform(parts, true);
  applyBoxProjectedUvs(merged, 0.28, 83);
  smoothVertexNormals(merged);
  return merged;
}

/**
 * Gedrechselter Steinsockel mit Fußplatte und Tropfkante für Gartenlaternen.
 * Ursprung y = 0 unten, Gesamthöhe `height`.
 */
export function createLanternPedestalGeometry(
  topR = 0.125,
  bottomR = 0.175,
  height = 0.15,
): THREE.BufferGeometry {
  const geo = lathe(
    [
      [0.001, 0.0],
      [bottomR, 0.0],
      [bottomR, height * 0.28],
      [bottomR * 0.88, height * 0.45],
      [topR * 1.04, height * 0.78],
      [topR * 1.1, height * 0.9],
      [topR, height],
      [0.001, height],
    ],
    12,
  );
  applyBoxProjectedUvs(geo, 0.32, 89);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Schmiedeeiserner Laternenkäfig (Unterschale, 4 Eckstreben, geschwungenes
 * Pagodendach und gedrechselter Knauf) passend um einen Glaszylinder mit
 * Höhe `glassHeight` und Radius `glassRadius` (Ursprung y = 0 am Glasfuß).
 */
export function createLanternCageAssemblyGeometry(
  glassRadius = 0.095,
  glassHeight = 0.23,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const cageR = glassRadius * 1.08;

  // Untere Fassungsschale
  const baseCup = lathe(
    [
      [0.001, -0.025],
      [glassRadius * 0.62, -0.025],
      [glassRadius * 0.92, -0.005],
      [cageR * 1.04, 0.015],
      [glassRadius * 0.82, 0.018],
      [0.001, 0.015],
    ],
    12,
  );
  parts.push(baseCup);

  // 4 schmiedeeiserne Eckstreben
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const x0 = Math.cos(a) * (glassRadius * 0.88);
    const z0 = Math.sin(a) * (glassRadius * 0.88);
    const x1 = Math.cos(a) * (cageR * 1.06);
    const z1 = Math.sin(a) * (cageR * 1.06);
    const strut = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(x0, 0.005, z0),
        new THREE.Vector3(x1, glassHeight * 0.52, z1),
        new THREE.Vector3(x1 * 0.96, glassHeight + 0.015, z1 * 0.96),
      ]),
      6,
      0.009,
      6,
      false,
    );
    parts.push(strut);
  }

  // Geschwungene Haube + gedrechselter Knauf
  const cap = lathe(
    [
      [0.001, glassHeight + 0.008],
      [cageR * 1.52, glassHeight + 0.012],
      [cageR * 1.56, glassHeight + 0.026],
      [cageR * 1.12, glassHeight + 0.068],
      [cageR * 0.56, glassHeight + 0.115],
      [cageR * 0.24, glassHeight + 0.145],
      [cageR * 0.32, glassHeight + 0.162],
      [cageR * 0.14, glassHeight + 0.188],
      [0.001, glassHeight + 0.205],
    ],
    12,
  );
  parts.push(cap);

  const merged = mergeUniform(parts, false);
  applyBoxProjectedUvs(merged, 0.32, 91);
  smoothVertexNormals(merged);
  return merged;
}

/**
 * Gefaster Holzpfosten mit abgeschrägter Regenkappe für Zaunpfähle (Ursprung Mitte Y).
 */
export function createChamferedFencePostGeometry(
  radius = 0.062,
  height = 0.74,
): THREE.BufferGeometry {
  const half = height * 0.5;
  const geo = lathe(
    [
      [0.001, -half],
      [radius * 1.08, -half],
      [radius * 1.04, -half + 0.08],
      [radius * 0.92, half - 0.12],
      [radius * 0.88, half - 0.06],
      [radius * 0.98, half - 0.04],
      [radius * 0.65, half + 0.01],
      [0.001, half + 0.032],
    ],
    10,
  );
  applyBoxProjectedUvs(geo, 0.35, 97);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Giebelhaus-Korpus für Vogelhäuschen (gefaste Vorder-/Rückwand, Ursprung Mitte).
 */
export function createCottageBirdhouseBodyGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.12, -0.115);
  s.lineTo(0.12, -0.115);
  s.lineTo(0.125, 0.03);
  s.lineTo(0, 0.135);
  s.lineTo(-0.125, 0.03);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.11);
  applyBoxProjectedUvs(geo, 0.35, 101);
  smoothVertexNormals(geo);
  return geo;
}

/**
 * Überhängendes Schindeldach für Vogelhäuschen mit Firstleiste (Ursprung wie Korpus).
 */
export function createCottageBirdhouseRoofGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const slope = new THREE.BoxGeometry(0.19, 0.028, 0.295);
    slope.rotateZ(side * -0.68);
    slope.translate(side * 0.072, 0.095, 0);
    parts.push(slope);
  }
  const ridge = new THREE.CylinderGeometry(0.018, 0.018, 0.305, 8);
  ridge.rotateX(Math.PI / 2);
  ridge.translate(0, 0.158, 0);
  parts.push(ridge);

  const merged = mergeUniform(parts, false);
  applyBoxProjectedUvs(merged, 0.35, 103);
  merged.computeVertexNormals();
  return merged;
}

/**
 * Gedrechselte Sitzstange vor dem Vogelhaus-Einflugloch (+Z nach außen).
 */
export function createBirdhousePerchGeometry(): THREE.BufferGeometry {
  const geo = lathe(
    [
      [0.012, 0.0],
      [0.01, 0.04],
      [0.014, 0.062],
      [0.008, 0.072],
      [0.001, 0.075],
    ],
    10,
  );
  geo.rotateX(Math.PI / 2);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Klassischer Terrakotta-Blumentopf mit Standfuß und gerolltem Oberrand (y = 0 unten).
 */
export function createFlaredTerracottaPotGeometry(
  topRadius = 0.125,
  bottomRadius = 0.084,
  height = 0.2,
): THREE.BufferGeometry {
  const geo = lathe(
    [
      [0.001, 0.0],
      [bottomRadius, 0.0],
      [bottomRadius * 1.03, height * 0.08],
      [bottomRadius * 0.98, height * 0.12],
      [topRadius * 0.9, height * 0.74],
      [topRadius * 1.02, height * 0.78],
      [topRadius * 1.05, height * 0.96],
      [topRadius * 0.96, height],
      [topRadius * 0.84, height * 0.92],
      [0.001, height * 0.86],
    ],
    16,
  );
  applyBoxProjectedUvs(geo, 0.32, 107);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Gemeißelte Kompass-Scheibe mit gefastem Rand und Mittelrosette (Wegsteine).
 */
export function createCompassMedallionGeometry(radius = 0.245): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const disc = lathe(
    [
      [0.001, 0.0],
      [radius, 0.0],
      [radius * 0.98, 0.01],
      [radius * 0.9, 0.018],
      [radius * 0.78, 0.016],
      [radius * 0.72, 0.013],
      [0.04, 0.013],
      [0.032, 0.02],
      [0.001, 0.022],
    ],
    16,
  );
  parts.push(disc);

  // 4 erhabene Kompass-Kerben (N/S/O/W)
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const tick = new THREE.BoxGeometry(0.018, 0.008, radius * 0.34);
    tick.rotateY(a);
    tick.translate(Math.sin(a) * radius * 0.48, 0.015, Math.cos(a) * radius * 0.48);
    parts.push(tick);
  }

  const merged = mergeUniform(parts, false);
  applyBoxProjectedUvs(merged, 0.45, 109);
  smoothVertexNormals(merged);
  return merged;
}

/**
 * Geschwungene Stützkonsole / Kopfband zwischen Portalpfosten und Sturzbalken.
 */
export function createPortalCorbelGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.lineTo(0.28, 0);
  s.lineTo(0.28, -0.055);
  s.bezierCurveTo(0.14, -0.08, 0.07, -0.15, 0.05, -0.3);
  s.lineTo(0, -0.3);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.11,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.translate(0, 0, -0.055);
  applyBoxProjectedUvs(geo, 0.4, 113);
  smoothVertexNormals(geo);
  return geo;
}

/**
 * Abgeschrägtes hölzernes Wegweiser-Schild mit Pfeilspitze (+X).
 */
export function createDirectionalSignGeometry(
  length = 0.46,
  height = 0.16,
): THREE.BufferGeometry {
  const hw = length * 0.5;
  const hh = height * 0.5;
  const s = new THREE.Shape();
  s.moveTo(-hw, -hh);
  s.lineTo(hw - 0.075, -hh);
  s.lineTo(hw + 0.02, 0);
  s.lineTo(hw - 0.075, hh);
  s.lineTo(-hw, hh);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.038,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.007,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.019);
  applyBoxProjectedUvs(geo, 0.45, 127);
  smoothVertexNormals(geo);
  return geo;
}

/**
 * Gedrechselte Sandstein-Säule mit Plinthe und Kapitell für die Mondsteinbank
 * (Ursprung y = 0 am Fuß, Gesamthöhe 0.38 m bis unter die Sitzplatte).
 */
export function createSandstoneColumnGeometry(height = 0.38): THREE.BufferGeometry {
  const geo = lathe(
    [
      [0.001, 0.0],
      [0.165, 0.0],
      [0.165, 0.035],
      [0.135, 0.06],
      [0.106, 0.09],
      [0.098, height * 0.54],
      [0.108, height - 0.075],
      [0.145, height - 0.04],
      [0.148, height],
      [0.001, height],
    ],
    18,
  );
  applyBoxProjectedUvs(geo, 0.45, 131);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Schmiedeeiserne Fassung mit 4 gebogenen Halteklauen für Kristalllaternen.
 */
export function createCrystalLanternCradleGeometry(radius = 0.115): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const ring = lathe(
    [
      [0.001, -0.04],
      [radius * 0.56, -0.04],
      [radius * 0.85, -0.015],
      [radius * 1.05, 0.01],
      [radius * 0.8, 0.016],
      [0.001, 0.012],
    ],
    14,
  );
  parts.push(ring);

  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const prong = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(Math.cos(a) * radius * 0.82, 0.0, Math.sin(a) * radius * 0.82),
        new THREE.Vector3(Math.cos(a) * radius * 1.08, 0.075, Math.sin(a) * radius * 1.08),
        new THREE.Vector3(Math.cos(a) * radius * 0.94, 0.145, Math.sin(a) * radius * 0.94),
      ]),
      6,
      0.01,
      6,
      false,
    );
    parts.push(prong);
  }

  const merged = mergeUniform(parts, false);
  applyBoxProjectedUvs(merged, 0.3, 137);
  smoothVertexNormals(merged);
  return merged;
}

