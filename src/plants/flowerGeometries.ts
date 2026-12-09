import * as THREE from 'three';

function createSoilMoundGeometry(): THREE.BufferGeometry {
  const geom = new THREE.SphereGeometry(0.14, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const lump = 1 + 0.08 * Math.sin(x * 24 + z * 19);
    pos.setXYZ(i, x * lump, y * 0.42 * lump, z * lump);
  }
  geom.computeVertexNormals();
  return geom;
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
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.0025,
    bevelSegments: 1,
    curveSegments: 8,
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
    bevelEnabled: true,
    bevelThickness: 0.0018,
    bevelSize: 0.0018,
    bevelSegments: 1,
    curveSegments: 6,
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
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 2,
    curveSegments: 8,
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
    bevelEnabled: true,
    bevelThickness: 0.0012,
    bevelSize: 0.0012,
    bevelSegments: 1,
    curveSegments: 6,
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
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 1,
    curveSegments: 8,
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
  const geom = new THREE.LatheGeometry(pts, 14);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const angle = Math.atan2(z, x);
    const rim = y < -0.02 ? 1 + 0.14 * Math.sin(angle * 5) : 1;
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
    bevelEnabled: true,
    bevelThickness: 0.0016,
    bevelSize: 0.0016,
    bevelSegments: 1,
    curveSegments: 8,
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

export interface FlowerGeometryBank {
  soilMound: THREE.BufferGeometry;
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

  const daisyCenter = new THREE.SphereGeometry(0.044, 14, 10);
  daisyCenter.scale(1, 0.52, 1);

  const budCap = new THREE.SphereGeometry(0.045, 12, 10);
  budCap.scale(0.82, 1.45, 0.82);
  budCap.translate(0, 0.055, 0);

  const sproutShoot = new THREE.ConeGeometry(0.022, 0.085, 8);
  sproutShoot.translate(0, 0.042, 0);

  const dewdrop = new THREE.SphereGeometry(0.012, 8, 6);
  dewdrop.scale(1, 0.72, 1);

  const crystalMote = new THREE.OctahedronGeometry(0.012, 0);

  cachedBank = {
    soilMound: createSoilMoundGeometry(),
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
