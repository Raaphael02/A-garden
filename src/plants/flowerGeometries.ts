import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Ersatzmodelle (Paket E): Erdhügel, Keimling, Knospe,
 * Margeriten-Zentrum und Samen waren Kugel-/Kegel-Primitive und
 * sind jetzt vollständig neue Geometrie. Grundmaße bleiben wie
 * bisher, damit Wachstumsanimationen und Platzierung passen.
 */
function mergeFlowerParts(
  parts: THREE.BufferGeometry[],
): THREE.BufferGeometry {
  const normalized = parts.map((part) =>
    part.index ? part.toNonIndexed() : part,
  );
  const merged = mergeGeometries(normalized, false);
  parts.forEach((part) => part.dispose());
  normalized.forEach((part) => part.dispose());
  merged.computeBoundingSphere();
  return merged;
}

function paintFlowerGeometry(
  geo: THREE.BufferGeometry,
  colorAt: (x: number, y: number, z: number) => [number, number, number],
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

function createSoilMoundGeometry(): THREE.BufferGeometry {
  // Geschichteter Erdhügel: Ringprofil mit unregelmäßigem Rand,
  // Rillen und einzelnen Erdklumpen statt glatter Kugelkappe.
  // Radius ~0,14 m und Höhe ~0,06 m wie bisher.
  const profile = [
    new THREE.Vector2(0.0, 0.058),
    new THREE.Vector2(0.045, 0.055),
    new THREE.Vector2(0.085, 0.044),
    new THREE.Vector2(0.115, 0.028),
    new THREE.Vector2(0.136, 0.012),
    new THREE.Vector2(0.144, 0.0),
    new THREE.Vector2(0.13, -0.008),
    new THREE.Vector2(0.0, -0.008),
  ];
  const mound = new THREE.LatheGeometry(profile, 40);
  {
    const pos = mound.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const ang = Math.atan2(z, x);
      const rim = Math.pow(r / 0.144, 2);
      const lump =
        1 +
        rim * (0.07 * Math.sin(ang * 5 + 1.3) + 0.045 * Math.cos(ang * 9)) +
        0.03 * Math.sin(x * 55 + z * 47);
      const groove =
        y > 0 ? 0.0035 * Math.sin(ang * 12 + r * 60) * rim : 0;
      pos.setXYZ(i, x * lump, y + groove, z * lump);
    }
    mound.computeVertexNormals();
  }
  paintFlowerGeometry(mound, (x, y, z) => {
    const r = Math.hypot(x, z);
    const shade =
      THREE.MathUtils.lerp(1.08, 0.78, r / 0.144) *
      (0.94 + 0.06 * Math.sin(x * 80 + z * 65));
    return [shade, shade * 0.97, shade * 0.94];
  });
  const parts: THREE.BufferGeometry[] = [mound];

  // Erdklumpen auf der Oberfläche
  const clodSpots: Array<[number, number, number, number]> = [
    [0.07, 0.036, 0.03, 0.02],
    [-0.055, 0.04, 0.06, 0.016],
    [0.02, 0.03, -0.085, 0.018],
    [-0.095, 0.02, -0.035, 0.015],
    [0.105, 0.016, -0.04, 0.014],
    [-0.03, 0.048, -0.045, 0.013],
  ];
  clodSpots.forEach(([cx, cy, cz, cr], idx) => {
    const clod = new THREE.IcosahedronGeometry(cr, 1);
    const pos = clod.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const n =
        1 + 0.22 * Math.sin(x * 160 + idx * 2.4) * Math.cos(z * 140 - idx);
      pos.setXYZ(i, x * n * 1.15, y * n * 0.68, z * n * 0.95);
    }
    clod.computeVertexNormals();
    paintFlowerGeometry(clod, (_x, y) => {
      const shade = THREE.MathUtils.lerp(0.82, 1.14, (y / cr + 1) / 2);
      return [shade, shade * 0.96, shade * 0.92];
    });
    clod.rotateY(idx * 1.37);
    clod.translate(cx, cy, cz);
    parts.push(clod);
  });
  return mergeFlowerParts(parts);
}

function createCurvedStemGeometry(height: number, bend: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(bend * 0.4, height * 0.35, bend * 0.2),
    new THREE.Vector3(bend, height * 0.72, -bend * 0.15),
    new THREE.Vector3(bend * 0.6, height, 0),
  ]);
  const geom = new THREE.TubeGeometry(curve, 12, 0.014, 7, false);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = THREE.MathUtils.clamp(y / height, 0, 1);
    const center = curve.getPointAt(t);
    const taper = THREE.MathUtils.lerp(1.15, 0.72, t);
    pos.setX(i, center.x + (pos.getX(i) - center.x) * taper);
    pos.setZ(i, center.z + (pos.getZ(i) - center.z) * taper);
  }
  geom.computeVertexNormals();
  return geom;
}

function createArchedLeafGeometry(length = 0.2, width = 0.065): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(width, length * 0.35, width * 0.45, length * 0.78);
  shape.quadraticCurveTo(width * 0.12, length * 0.96, 0, length);
  shape.quadraticCurveTo(-width * 0.12, length * 0.96, -width * 0.45, length * 0.78);
  shape.quadraticCurveTo(-width, length * 0.35, 0, 0);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.006,
    steps: 5,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.0025,
    bevelSegments: 1,
    curveSegments: 12,
  });

  // Arch the leaf outward along +Z and fold slightly along its midrib
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp(y / length, 0, 1);
    const archForward = t * length * 0.65;
    const droopY = y * (1 - t * 0.28);
    const midribV = Math.abs(x) * 0.25;
    pos.setXYZ(i, x, droopY - t * t * 0.04, z + archForward + midribV);
  }
  geom.computeVertexNormals();
  return geom;
}

function createDaisyPetalGeometry(): THREE.BufferGeometry {
  const length = 0.145;
  const width = 0.026;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(width, length * 0.4, width * 0.78, length * 0.85);
  shape.quadraticCurveTo(0, length * 1.05, -width * 0.78, length * 0.85);
  shape.quadraticCurveTo(-width, length * 0.4, 0, 0);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.004,
    steps: 5,
    bevelEnabled: true,
    bevelThickness: 0.0018,
    bevelSize: 0.0018,
    bevelSegments: 1,
    curveSegments: 10,
  });

  // Rotate to lie horizontally along +Z and give a delicate upward cup
  geom.rotateX(Math.PI / 2);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp(z / length, 0, 1);
    const cup = Math.sin(t * Math.PI) * 0.014 + Math.abs(x) * 0.16;
    pos.setXYZ(i, x, y + cup, z);
  }
  geom.computeVertexNormals();
  return geom;
}

function createTulipPetalGeometry(): THREE.BufferGeometry {
  const length = 0.165;
  const width = 0.056;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(width * 0.9, length * 0.18, width, length * 0.65, width * 0.35, length * 0.94);
  shape.quadraticCurveTo(0, length * 1.04, -width * 0.35, length * 0.94);
  shape.bezierCurveTo(-width, length * 0.65, -width * 0.9, length * 0.18, 0, 0);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.005,
    steps: 5,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 2,
    curveSegments: 12,
  });

  // Cup the petal inward into a chalice shell
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp(y / length, 0, 1);
    const lateralCurve = (x * x) / (width * width) * 0.022;
    const chaliceBow = Math.sin(t * Math.PI) * 0.032;
    pos.setXYZ(i, x, y, z + chaliceBow - lateralCurve);
  }
  geom.computeVertexNormals();
  return geom;
}

function createForgetMeNotPetalGeometry(): THREE.BufferGeometry {
  const length = 0.044;
  const width = 0.026;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(width * 0.85, length * 0.25, width, length * 0.78, 0, length);
  shape.bezierCurveTo(-width, length * 0.78, -width * 0.85, length * 0.25, 0, 0);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.003,
    steps: 5,
    bevelEnabled: true,
    bevelThickness: 0.0012,
    bevelSize: 0.0012,
    bevelSegments: 1,
    curveSegments: 10,
  });
  geom.rotateX(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createPeonyPetalGeometry(): THREE.BufferGeometry {
  const length = 0.135;
  const width = 0.068;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(width * 0.95, length * 0.22, width * 1.05, length * 0.7, width * 0.42, length * 0.96);
  shape.quadraticCurveTo(0, length * 1.06, -width * 0.42, length * 0.96);
  shape.bezierCurveTo(-width * 1.05, length * 0.7, -width * 0.95, length * 0.22, 0, 0);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.004,
    steps: 5,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 1,
    curveSegments: 12,
  });

  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp(y / length, 0, 1);
    const ruffle = Math.sin(x * 46 + t * 5) * 0.005 * t;
    const cup = Math.sin(t * Math.PI) * 0.028 - (x * x) * 3.8;
    pos.setXYZ(i, x, y, z + cup + ruffle);
  }
  geom.computeVertexNormals();
  return geom;
}

function createBellCupGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.008, 0.048),
    new THREE.Vector2(0.022, 0.042),
    new THREE.Vector2(0.036, 0.022),
    new THREE.Vector2(0.048, -0.01),
    new THREE.Vector2(0.062, -0.042),
    new THREE.Vector2(0.068, -0.056),
  ];
  const geom = new THREE.LatheGeometry(pts, 30);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    // Weicher Übergang statt harter Stufe bei y = -0,02 (sichtbarer Knick)
    const rimBlend = THREE.MathUtils.smoothstep(-y, 0.005, 0.045);
    const rim = 1 + 0.14 * Math.sin(angle * 5) * rimBlend;
    pos.setXYZ(i, x * rim, y, z * rim);
  }
  geom.computeVertexNormals();
  return geom;
}

function createStarLilyPetalGeometry(): THREE.BufferGeometry {
  const length = 0.175;
  const width = 0.042;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(width * 0.9, length * 0.22, width * 0.85, length * 0.65, width * 0.24, length * 0.92);
  shape.quadraticCurveTo(0, length * 1.06, -width * 0.24, length * 0.92);
  shape.bezierCurveTo(-width * 0.85, length * 0.65, -width * 0.9, length * 0.22, 0, 0);

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.004,
    steps: 5,
    bevelEnabled: true,
    bevelThickness: 0.0016,
    bevelSize: 0.0016,
    bevelSegments: 1,
    curveSegments: 12,
  });

  geom.rotateX(Math.PI / 2);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp(z / length, 0, 1);
    const arch = Math.sin(t * Math.PI * 0.85) * 0.032 - t * t * 0.038;
    const ridge = Math.abs(x) * 0.18;
    pos.setXYZ(i, x, y + arch + ridge, z);
  }
  geom.computeVertexNormals();
  return geom;
}

function createBellArchStemGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.01, 0.19, 0),
    new THREE.Vector3(0.025, 0.38, 0),
    new THREE.Vector3(0.075, 0.48, 0),
    new THREE.Vector3(0.115, 0.45, 0),
  ]);
  const geom = new THREE.TubeGeometry(curve, 14, 0.011, 7, false);
  geom.computeVertexNormals();
  return geom;
}

function createHerbalLeafletGeometry(): THREE.BufferGeometry {
  const length = 0.14;
  const width = 0.022;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  // Subtle serrated silhouette on right side
  shape.lineTo(width * 0.42, length * 0.16);
  shape.lineTo(width * 0.78, length * 0.28);
  shape.lineTo(width * 0.64, length * 0.36);
  shape.lineTo(width * 0.96, length * 0.48);
  shape.lineTo(width * 0.74, length * 0.57);
  shape.lineTo(width * 0.85, length * 0.69);
  shape.lineTo(width * 0.52, length * 0.79);
  shape.lineTo(width * 0.56, length * 0.88);
  shape.lineTo(0, length);
  // Mirrored serrated silhouette on left side
  shape.lineTo(-width * 0.56, length * 0.88);
  shape.lineTo(-width * 0.52, length * 0.79);
  shape.lineTo(-width * 0.85, length * 0.69);
  shape.lineTo(-width * 0.74, length * 0.57);
  shape.lineTo(-width * 0.96, length * 0.48);
  shape.lineTo(-width * 0.64, length * 0.36);
  shape.lineTo(-width * 0.78, length * 0.28);
  shape.lineTo(-width * 0.42, length * 0.16);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.0028,
    steps: 5,
    bevelEnabled: true,
    bevelThickness: 0.001,
    bevelSize: 0.001,
    bevelSegments: 1,
    curveSegments: 4,
  });

  geom.rotateX(Math.PI / 2);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp(z / length, 0, 1);
    const arch = Math.sin(t * Math.PI * 0.85) * 0.014 - t * t * 0.024;
    const vFold = Math.abs(x) * 0.22;
    pos.setXYZ(i, x, y + arch + vFold, z);
  }
  geom.computeVertexNormals();
  return geom;
}

function createHerbalBudGeometry(): THREE.BufferGeometry {
  const geom = new THREE.SphereGeometry(0.044, 12, 10);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    const bump = 1 + 0.16 * Math.sin(angle * 5 + y * 55) + 0.09 * Math.cos(y * 85);
    const taper = y > 0 ? 1 - (y / 0.044) * 0.28 : 1;
    pos.setXYZ(i, x * bump * taper, y * 1.48 * bump, z * bump * taper);
  }
  geom.computeVertexNormals();
  return geom;
}


/**
 * Keimling neu: gebogener Stiel mit zwei gegenüberstehenden
 * Keimblättern und Triebknospe statt Kegel. Höhe ~0,085 m wie
 * bisher, Ursprung am Boden.
 */
function createSproutShootGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.004, 0.03, 0.002),
    new THREE.Vector3(0.001, 0.058, 0),
  ]);
  const stem = new THREE.TubeGeometry(stemCurve, 8, 0.006, 7, false);
  stem.computeVertexNormals();
  parts.push(stem);
  for (const side of [0, Math.PI]) {
    const cotyledon = createArchedLeafGeometry(0.062, 0.03);
    cotyledon.rotateX(0.5);
    cotyledon.rotateY(side + 0.35);
    cotyledon.translate(0.001, 0.052, 0);
    parts.push(cotyledon);
  }
  const tip = new THREE.SphereGeometry(0.009, 8, 6);
  tip.scale(0.8, 1.5, 0.8);
  tip.translate(0.001, 0.068, 0);
  parts.push(tip);
  return mergeFlowerParts(parts);
}

/**
 * Geschlossene Knospe neu: sechs überlappende, gewölbte
 * Blütenblätter, deren Spitzen zusammenlaufen, um einen
 * gerippten Kern statt skalierter Kugel. Maße wie bisher:
 * Breite ~0,075 m, Höhe ~0,13 m ab y≈-0,01.
 */
function createBudCapGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const core = new THREE.SphereGeometry(0.032, 12, 10);
  {
    const pos = core.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ang = Math.atan2(z, x);
      const rib = 1 + 0.06 * Math.sin(ang * 6);
      const taper = y > 0 ? 1 - (y / 0.032) * 0.3 : 1;
      pos.setXYZ(i, x * rib * taper, y * 1.7, z * rib * taper);
    }
    core.computeVertexNormals();
  }
  core.translate(0, 0.052, 0);
  parts.push(core);
  for (let i = 0; i < 6; i++) {
    const petal = createTulipPetalGeometry();
    petal.scale(0.62, 0.74, 0.62);
    petal.rotateX(0.16);
    petal.rotateY((i / 6) * Math.PI * 2 + 0.26);
    petal.translate(
      Math.sin((i / 6) * Math.PI * 2 + 0.26) * 0.014,
      -0.004,
      Math.cos((i / 6) * Math.PI * 2 + 0.26) * 0.014,
    );
    parts.push(petal);
  }
  return mergeFlowerParts(parts);
}

/**
 * Margeriten-Zentrum neu: gewölbte Scheibe mit einzelnen
 * Röhrenblüten in Spiralanordnung statt abgeflachter Kugel.
 * Radius ~0,044 m wie bisher.
 */
function createDaisyCenterGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const domeProfile = [
    new THREE.Vector2(0.0, 0.024),
    new THREE.Vector2(0.02, 0.021),
    new THREE.Vector2(0.036, 0.014),
    new THREE.Vector2(0.044, 0.004),
    new THREE.Vector2(0.042, -0.006),
    new THREE.Vector2(0.0, -0.008),
  ];
  const dome = new THREE.LatheGeometry(domeProfile, 20);
  dome.computeVertexNormals();
  parts.push(dome);
  for (let i = 0; i < 26; i++) {
    const ang = i * 2.39996;
    const dist = 0.036 * Math.sqrt((i + 0.5) / 26);
    const floret = new THREE.SphereGeometry(0.0052, 6, 5);
    floret.scale(0.85, 1.4, 0.85);
    const domeY = 0.024 - Math.pow(dist / 0.044, 2) * 0.018;
    floret.translate(Math.cos(ang) * dist, domeY, Math.sin(ang) * dist);
    parts.push(floret);
  }
  return mergeFlowerParts(parts);
}

/**
 * Samen neu: tropfenförmiger Körper mit Nahtrippe und
 * Sprenkelung statt Kugel. Ersetzt die Inline-Kugel im
 * Samen-Stadium von FlowerPlant3D.
 */
function createSeedPodGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.022, 14, 10);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = THREE.MathUtils.clamp((y / 0.022 + 1) / 2, 0, 1);
    const taper = 1 - Math.pow(t, 2.4) * 0.45;
    const seam = 1 + 0.05 * Math.exp(-Math.pow(x / 0.004, 2));
    pos.setXYZ(i, x * taper * seam * 1.05, y * 1.18, z * taper * 0.88);
  }
  geo.computeVertexNormals();
  return paintFlowerGeometry(geo, (x, y, z) => {
    const speckle =
      Math.sin(x * 620) * Math.cos(z * 540 + y * 300) > 0.55 ? 0.72 : 1.05;
    return [speckle, speckle * 0.95, speckle * 0.88];
  });
}

export interface FlowerGeometryBank {
  soilMound: THREE.BufferGeometry;
  seedPod: THREE.BufferGeometry;
  sproutShoot: THREE.BufferGeometry;
  mainStem: THREE.BufferGeometry;
  tallStem: THREE.BufferGeometry;
  bellStem: THREE.BufferGeometry;
  leafSmall: THREE.BufferGeometry;
  leafBroad: THREE.BufferGeometry;
  budCap: THREE.BufferGeometry;
  daisyPetal: THREE.BufferGeometry;
  daisyCenter: THREE.BufferGeometry;
  tulipPetal: THREE.BufferGeometry;
  forgetPetal: THREE.BufferGeometry;
  peonyPetal: THREE.BufferGeometry;
  bellCup: THREE.BufferGeometry;
  starLilyPetal: THREE.BufferGeometry;
  herbalLeaflet: THREE.BufferGeometry;
  herbalBud: THREE.BufferGeometry;
  dewdrop: THREE.BufferGeometry;
  crystalMote: THREE.BufferGeometry;
}

let cachedBank: FlowerGeometryBank | null = null;

export function getFlowerGeometryBank(): FlowerGeometryBank {
  if (cachedBank) return cachedBank;

  const daisyCenter = createDaisyCenterGeometry();
  const budCap = createBudCapGeometry();
  const sproutShoot = createSproutShootGeometry();
  const seedPod = createSeedPodGeometry();

  const dewdrop = new THREE.SphereGeometry(0.012, 8, 6);
  dewdrop.scale(1, 0.72, 1);

  const crystalMote = new THREE.OctahedronGeometry(0.012, 0);

  cachedBank = {
    soilMound: createSoilMoundGeometry(),
    seedPod,
    sproutShoot,
    mainStem: createCurvedStemGeometry(0.42, 0.028),
    tallStem: createCurvedStemGeometry(0.5, 0.022),
    bellStem: createBellArchStemGeometry(),
    leafSmall: createArchedLeafGeometry(0.14, 0.045),
    leafBroad: createArchedLeafGeometry(0.22, 0.072),
    budCap,
    daisyPetal: createDaisyPetalGeometry(),
    daisyCenter,
    tulipPetal: createTulipPetalGeometry(),
    forgetPetal: createForgetMeNotPetalGeometry(),
    peonyPetal: createPeonyPetalGeometry(),
    bellCup: createBellCupGeometry(),
    starLilyPetal: createStarLilyPetalGeometry(),
    herbalLeaflet: createHerbalLeafletGeometry(),
    herbalBud: createHerbalBudGeometry(),
    dewdrop,
    crystalMote,
  };

  return cachedBank;
}
