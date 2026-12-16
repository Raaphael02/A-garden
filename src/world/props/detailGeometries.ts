import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Rekonstruiertes Detail-Geometrie-Modul.
 *
 * Geminis Commit 0499f13 importierte diese Creator aus neun Dateien,
 * die Datei selbst wurde aber nie mit eingecheckt (main kompilierte
 * nicht). Die Origin-/Maß-Verträge unten sind aus den Platzierungen
 * an den Aufrufstellen deduziert und dort dokumentiert; die Formen
 * ersetzen die früheren Kugel-/Zylinder-Platzhalter durch gedrechselte
 * Lathe-, Extrude- und Tube-Profile.
 */

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((part) => {
    const geo = part.index ? part.toNonIndexed() : part;
    if (!geo.attributes.uv) {
      const count = geo.attributes.position.count;
      geo.setAttribute(
        'uv',
        new THREE.BufferAttribute(new Float32Array(count * 2), 2),
      );
    }
    // Einheitliche Attribute für mergeGeometries: Farbe nur, wenn alle
    // Teile sie haben – sonst entfernen.
    return geo;
  });
  const anyColor = normalized.some((g) => g.attributes.color);
  const allColor = normalized.every((g) => g.attributes.color);
  if (anyColor && !allColor) {
    for (const geo of normalized) {
      if (!geo.attributes.color) {
        const count = geo.attributes.position.count;
        const colors = new Float32Array(count * 3).fill(1);
        geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      }
    }
  }
  const merged = mergeGeometries(normalized, false);
  if (!merged) throw new Error('detailGeometries: merge failed');
  merged.computeBoundingSphere();
  return merged;
}

function lathe(
  profile: Array<[number, number]>,
  segments = 20,
): THREE.BufferGeometry {
  const points = profile.map(([x, y]) => new THREE.Vector2(Math.max(x, 0.0001), y));
  return new THREE.LatheGeometry(points, segments);
}

function box(
  w: number,
  h: number,
  d: number,
  x = 0,
  y = 0,
  z = 0,
  rotZ = 0,
): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d);
  if (rotZ) geo.rotateZ(rotZ);
  geo.translate(x, y, z);
  return geo;
}

function cyl(
  rTop: number,
  rBottom: number,
  h: number,
  segments = 14,
  x = 0,
  y = 0,
  z = 0,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(rTop, rBottom, h, segments);
  geo.translate(x, y, z);
  return geo;
}

/** Gedrechselter Abschlussknauf. Basis-Origin, +Y, y ∈ [0, height]. */
export function createTurnedFinialGeometry(
  radius: number,
  height: number,
  segments = 16,
): THREE.BufferGeometry {
  const r = radius;
  const h = height;
  return lathe(
    [
      [0.001, 0],
      [r * 0.92, 0],
      [r, h * 0.08],
      [r * 0.62, h * 0.16],
      [r * 0.58, h * 0.24],
      [r * 0.86, h * 0.38],
      [r * 0.94, h * 0.52],
      [r * 0.78, h * 0.66],
      [r * 0.42, h * 0.8],
      [r * 0.3, h * 0.88],
      [r * 0.16, h * 0.95],
      [0.001, h],
    ],
    segments,
  );
}

/** Tropfen/Flamme. Zentriert, y ∈ [-h/2, h/2], Spitze +Y. */
export function createTeardropGeometry(
  radius: number,
  height: number,
  segments = 12,
): THREE.BufferGeometry {
  const r = radius;
  const h = height;
  const geo = lathe(
    [
      [0.001, -h / 2],
      [r * 0.72, -h * 0.42],
      [r, -h * 0.22],
      [r * 0.92, 0],
      [r * 0.66, h * 0.22],
      [r * 0.38, h * 0.38],
      [r * 0.14, h * 0.47],
      [0.001, h / 2],
    ],
    segments,
  );
  return geo;
}

/**
 * Kräuterbündel, zentriert (Schnur darüber, Blattmasse unten),
 * Vertexfarben als Schattierung, Farbe kommt vom Material.
 */
export function createDriedHerbBundleGeometry(
  radius: number,
  height: number,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stems = 9;
  for (let i = 0; i < stems; i++) {
    const angle = (i / stems) * Math.PI * 2;
    const spread = radius * (0.35 + ((i * 37) % 10) / 18);
    const topX = Math.cos(angle) * radius * 0.12;
    const topZ = Math.sin(angle) * radius * 0.12;
    const botX = Math.cos(angle) * spread;
    const botZ = Math.sin(angle) * spread;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(topX, height / 2, topZ),
      new THREE.Vector3(botX * 0.55, height * 0.12, botZ * 0.55),
      new THREE.Vector3(botX, -height * 0.28, botZ),
      new THREE.Vector3(botX * 0.82, -height / 2, botZ * 0.82),
    ]);
    parts.push(new THREE.TubeGeometry(curve, 8, radius * 0.07, 5));
    // Blattmasse als flaches Ellipsoid am unteren Ende.
    const leaf = new THREE.SphereGeometry(radius * 0.34, 8, 6);
    leaf.scale(1, 1.7, 0.55);
    leaf.rotateY(-angle);
    leaf.translate(botX * 0.9, -height * 0.3, botZ * 0.9);
    parts.push(leaf);
  }
  // Bindung oben.
  parts.push(cyl(radius * 0.3, radius * 0.34, height * 0.09, 12, 0, height * 0.4, 0));
  const geo = merge(parts);
  // Vertexfarben: oben heller (Stängel), unten dunkler (Blätter).
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp(pos.getY(i) / height + 0.5, 0, 1);
    const shade = 0.55 + t * 0.45;
    colors[i * 3] = shade;
    colors[i * 3 + 1] = shade;
    colors[i * 3 + 2] = shade * 0.92;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/** Kesselkörper. Basis-Origin, y ∈ [0, height]. */
export function createKettleBodyGeometry(
  radius: number,
  height: number,
): THREE.BufferGeometry {
  const r = radius;
  const h = height;
  return merge([
    lathe(
      [
        [0.001, 0],
        [r * 0.78, 0],
        [r * 0.97, h * 0.12],
        [r, h * 0.34],
        [r * 0.92, h * 0.58],
        [r * 0.68, h * 0.78],
        [r * 0.52, h * 0.86],
        [r * 0.55, h * 0.92],
        [r * 0.4, h * 0.96],
        [0.001, h],
      ],
      24,
    ),
    // Deckelknauf.
    (() => {
      const knob = new THREE.SphereGeometry(r * 0.14, 10, 8);
      knob.translate(0, h * 0.99, 0);
      return knob;
    })(),
  ]);
}

/** Pendelschirm. Top-Origin, y ∈ [-height, 0], offene Unterkante. */
export function createPendantShadeGeometry(
  radius: number,
  height: number,
): THREE.BufferGeometry {
  const r = radius;
  const h = height;
  return lathe(
    [
      [r * 0.16, 0],
      [r * 0.2, -h * 0.06],
      [r * 0.34, -h * 0.22],
      [r * 0.62, -h * 0.52],
      [r * 0.88, -h * 0.82],
      [r, -h * 0.97],
      [r * 0.985, -h],
      [r * 0.94, -h * 0.94],
      [r * 0.8, -h * 0.72],
      [r * 0.5, -h * 0.4],
      [r * 0.24, -h * 0.14],
    ],
    28,
  );
}

/** Schubladenknopf. Achse +Z, Origin an Rückplatte, z ∈ [0, depth]. */
export function createTurnedKnobGeometry(
  radius: number,
  depth: number,
): THREE.BufferGeometry {
  const r = radius;
  const d = depth;
  const geo = lathe(
    [
      [0.001, 0],
      [r * 0.72, 0],
      [r * 0.72, d * 0.14],
      [r * 0.42, d * 0.3],
      [r * 0.45, d * 0.45],
      [r * 0.92, d * 0.62],
      [r, d * 0.78],
      [r * 0.8, d * 0.94],
      [0.001, d],
    ],
    18,
  );
  geo.rotateX(Math.PI / 2); // +Y -> +Z
  return geo;
}

/** Gefaster Zaunpfosten. Zentriert, y ∈ [-h/2, h/2], quadratisch. */
export function createChamferedFencePostGeometry(
  halfWidth: number,
  height: number,
): THREE.BufferGeometry {
  const w = halfWidth;
  const chamfer = w * 0.38;
  const shape = new THREE.Shape();
  const pts: Array<[number, number]> = [
    [-w + chamfer, -w],
    [w - chamfer, -w],
    [w, -w + chamfer],
    [w, w - chamfer],
    [w - chamfer, w],
    [-w + chamfer, w],
    [-w, w - chamfer],
    [-w, -w + chamfer],
  ];
  shape.moveTo(pts[0][0], pts[0][1]);
  for (const [x, y] of pts.slice(1)) shape.lineTo(x, y);
  shape.closePath();
  const body = new THREE.ExtrudeGeometry(shape, {
    depth: height * 0.92,
    bevelEnabled: false,
  });
  body.rotateX(-Math.PI / 2); // Extrude +Z -> +Y
  body.translate(0, -height / 2, 0);
  // Pyramidenkappe oben.
  const cap = new THREE.ConeGeometry(w * 1.32, height * 0.08, 4);
  cap.rotateY(Math.PI / 4);
  cap.translate(0, height / 2 - height * 0.04, 0);
  return merge([body, cap]);
}

/** Richtungsschild. Zentriert, Spitze +X, Front +Z. */
export function createDirectionalSignGeometry(
  length: number,
  height: number,
): THREE.BufferGeometry {
  const l = length;
  const h = height;
  const shape = new THREE.Shape();
  shape.moveTo(-l / 2, -h / 2);
  shape.lineTo(l * 0.22, -h / 2);
  shape.lineTo(l / 2, 0);
  shape.lineTo(l * 0.22, h / 2);
  shape.lineTo(-l / 2, h / 2);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.045,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -0.0225);
  return geo;
}

/**
 * Laternenkäfig inkl. Bodenring, Streben und Kappe.
 * Basis-Origin, y ∈ [0, height], Radius = Glasradius.
 */
export function createLanternCageAssemblyGeometry(
  radius: number,
  height: number,
): THREE.BufferGeometry {
  const r = radius;
  const h = height;
  const parts: THREE.BufferGeometry[] = [];
  // Bodenring + Bodenplatte.
  parts.push(cyl(r * 1.08, r * 1.14, h * 0.07, 18, 0, h * 0.035, 0));
  // Streben.
  const bars = 6;
  for (let i = 0; i < bars; i++) {
    const angle = (i / bars) * Math.PI * 2;
    parts.push(
      box(
        r * 0.09,
        h * 0.72,
        r * 0.09,
        Math.cos(angle) * r * 1.02,
        h * 0.43,
        Math.sin(angle) * r * 1.02,
      ),
    );
  }
  // Mittelring.
  const ring = new THREE.TorusGeometry(r * 1.02, r * 0.045, 6, 24);
  ring.rotateX(Math.PI / 2);
  ring.translate(0, h * 0.45, 0);
  parts.push(ring);
  // Kappe (innerhalb der Höhe) + Aufhängeöse.
  parts.push(cyl(r * 0.34, r * 1.18, h * 0.16, 18, 0, h * 0.87, 0));
  const loop = new THREE.TorusGeometry(r * 0.22, r * 0.05, 6, 14);
  loop.translate(0, h * 0.98, 0);
  parts.push(loop);
  return merge(parts);
}

/**
 * Portal-Korbel. Origin an innerer Oberkante, erstreckt sich nach
 * +X (einwärts) und -Y (abwärts), ~0,3 × 0,3 m.
 */
export function createPortalCorbelGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(0.3, 0);
  shape.quadraticCurveTo(0.1, -0.06, 0.055, -0.2);
  shape.lineTo(0.04, -0.3);
  shape.lineTo(0, -0.3);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.01,
    bevelSegments: 1,
  });
  geo.translate(0, 0, -0.09);
  return geo;
}

/** Kompass-Medaillon. Flache Scheibe, Basis-Origin, Dicke ~0,02. */
export function createCompassMedallionGeometry(
  radius: number,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    cyl(radius, radius * 1.02, 0.02, 36, 0, 0.01, 0),
  ];
  // Gravierte Kompassrose als erhabene Strahlen.
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2;
    const len = radius * (i % 2 === 0 ? 0.82 : 0.52);
    const ray = box(len, 0.006, radius * 0.07, len / 2, 0.023, 0);
    ray.rotateY(-angle);
    parts.push(ray);
  }
  const hub = cyl(radius * 0.14, radius * 0.14, 0.01, 16, 0, 0.025, 0);
  parts.push(hub);
  const ring = new THREE.TorusGeometry(radius * 0.92, radius * 0.03, 6, 40);
  ring.rotateX(Math.PI / 2);
  ring.translate(0, 0.021, 0);
  parts.push(ring);
  return merge(parts);
}

/** Vogelhaus-Körper. Zentriert, ~0,26 × 0,24 × 0,24, Front +Z. */
export function createCottageBirdhouseBodyGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    box(0.26, 0.24, 0.24),
    // Bodenplatte + Frontleisten.
    box(0.3, 0.025, 0.28, 0, -0.13, 0),
    box(0.035, 0.24, 0.02, -0.112, 0, 0.125),
    box(0.035, 0.24, 0.02, 0.112, 0, 0.125),
    box(0.26, 0.035, 0.02, 0, -0.102, 0.125),
  ];
  return merge(parts);
}

/** Vogelhaus-Dach, gleicher Origin wie Body, Giebel intern versetzt. */
export function createCottageBirdhouseRoofGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const slope = Math.atan2(0.15, 0.17);
  const panelLen = Math.hypot(0.17, 0.15) + 0.03;
  for (const side of [-1, 1]) {
    const panel = box(panelLen, 0.025, 0.34, side * 0.085, 0.185, 0, -side * slope);
    parts.push(panel);
  }
  // Firstbalken.
  parts.push(box(0.05, 0.04, 0.36, 0, 0.265, 0));
  // Giebel-Dreiecke vorn/hinten.
  for (const z of [-0.12, 0.12]) {
    const shape = new THREE.Shape();
    shape.moveTo(-0.13, 0.12);
    shape.lineTo(0.13, 0.12);
    shape.lineTo(0, 0.26);
    shape.closePath();
    const gable = new THREE.ExtrudeGeometry(shape, {
      depth: 0.02,
      bevelEnabled: false,
    });
    gable.translate(0, 0, z - 0.01);
    parts.push(gable);
  }
  return merge(parts);
}

/** Sitzstange, Origin an der Wand, +Z. */
export function createBirdhousePerchGeometry(): THREE.BufferGeometry {
  const perch = cyl(0.011, 0.013, 0.11, 10);
  perch.rotateX(Math.PI / 2);
  perch.translate(0, 0, 0.055);
  const brace = box(0.016, 0.07, 0.016, 0, -0.03, 0.045, 0);
  brace.rotateX(0.6);
  return merge([perch, brace]);
}

/** Terracotta-Topf mit ausgestelltem Rand. Basis-Origin. */
export function createFlaredTerracottaPotGeometry(
  topRadius: number,
  bottomRadius: number,
  height: number,
): THREE.BufferGeometry {
  const t = topRadius;
  const b = bottomRadius;
  const h = height;
  return lathe(
    [
      [0.001, 0],
      [b * 0.92, 0],
      [b, h * 0.06],
      [b + (t - b) * 0.55, h * 0.62],
      [t * 0.94, h * 0.8],
      [t * 1.06, h * 0.88],
      [t * 1.08, h * 0.97],
      [t, h],
      [t * 0.9, h * 0.96],
      [t * 0.86, h * 0.84],
    ],
    24,
  );
}

/** Laternen-Sockel, gestuftes Steinprofil. Basis-Origin. */
export function createLanternPedestalGeometry(
  topRadius: number,
  bottomRadius: number,
  height: number,
): THREE.BufferGeometry {
  const t = topRadius;
  const b = bottomRadius;
  const h = height;
  return lathe(
    [
      [0.001, 0],
      [b, 0],
      [b, h * 0.18],
      [b * 0.88, h * 0.3],
      [t * 1.12, h * 0.52],
      [t * 1.05, h * 0.72],
      [t, h * 0.9],
      [t * 0.94, h],
      [0.001, h],
    ],
    22,
  );
}

/** Gerippte Urne mit Lippe. Basis-Origin, y ∈ [0, height]. */
export function createCarvedUrnGeometry(
  radius: number,
  height: number,
): THREE.BufferGeometry {
  const r = radius;
  const h = height;
  const body = lathe(
    [
      [0.001, 0],
      [r * 0.52, 0],
      [r * 0.56, h * 0.05],
      [r * 0.4, h * 0.12],
      [r * 0.62, h * 0.3],
      [r * 0.94, h * 0.52],
      [r, h * 0.68],
      [r * 0.88, h * 0.84],
      [r * 0.72, h * 0.92],
      [r * 0.82, h * 0.97],
      [r * 0.84, h],
      [r * 0.7, h * 0.98],
      [r * 0.64, h * 0.9],
    ],
    28,
  );
  // Rippen als schmale vertikale Leisten auf dem Bauch.
  const parts = [body];
  for (let i = 0; i < 12; i++) {
    const angle = (i / 12) * Math.PI * 2;
    const rib = box(r * 0.07, h * 0.42, r * 0.07);
    rib.translate(Math.cos(angle) * r * 0.97, h * 0.58, Math.sin(angle) * r * 0.97);
    parts.push(rib);
  }
  return merge(parts);
}

/**
 * Wächter-Eule als ein Monument-Mesh in absoluten Koordinaten
 * (Mesh wird ohne Position platziert): Körper ~1,05–2,63, Front +Z,
 * Augen separat bei (±0,13, 2,19, 0,275), Schnabel (0, 2,09, 0,31).
 */
export function createCarvedGuardianOwlGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Körper: Lathe, auf Monument-Maße skaliert/versetzt.
  const bodyProfile: Array<[number, number]> = [
    [0.001, 0],
    [0.34, 0],
    [0.45, 0.18],
    [0.47, 0.45],
    [0.42, 0.72],
    [0.34, 0.92],
    [0.3, 1.02],
  ];
  const body = lathe(bodyProfile, 24);
  body.scale(1, 1, 0.82);
  body.translate(0, 1.08, 0);
  parts.push(body);
  // Kopf.
  const head = new THREE.SphereGeometry(0.31, 24, 18);
  head.scale(1.05, 0.95, 0.88);
  head.translate(0, 2.18, 0.02);
  parts.push(head);
  // Gesichtsscheibe (flach, Front z≈0,27 unter den Augen).
  const disc = cyl(0.24, 0.26, 0.07, 24);
  disc.rotateX(Math.PI / 2);
  disc.translate(0, 2.17, 0.23);
  parts.push(disc);
  // Ohrbüschel.
  for (const side of [-1, 1]) {
    const tuft = new THREE.ConeGeometry(0.085, 0.3, 10);
    tuft.rotateZ(-side * 0.28);
    tuft.translate(side * 0.21, 2.5, 0);
    parts.push(tuft);
    // Brauenwulst über den Augen.
    const brow = box(0.2, 0.055, 0.06, side * 0.13, 2.32, 0.26, side * -0.35);
    parts.push(brow);
    // Flügel an den Seiten.
    const wing = new THREE.SphereGeometry(0.3, 16, 12);
    wing.scale(0.42, 1.35, 0.72);
    wing.rotateZ(side * 0.16);
    wing.translate(side * 0.44, 1.55, -0.02);
    parts.push(wing);
    // Fuß auf dem Sockel (y≈1,12).
    parts.push(box(0.16, 0.07, 0.24, side * 0.17, 1.1, 0.1));
  }
  // Schwanz hinten unten.
  const tail = box(0.34, 0.5, 0.09, 0, 1.28, -0.34);
  tail.rotateX(0.35);
  parts.push(tail);
  // Brust-Federschuppen als Ringe.
  for (let i = 0; i < 3; i++) {
    const ring = new THREE.TorusGeometry(0.3 - i * 0.045, 0.022, 6, 24);
    ring.rotateX(Math.PI / 2 - 0.5);
    ring.translate(0, 1.78 - i * 0.17, 0.16 - i * 0.03);
    parts.push(ring);
  }
  return merge(parts);
}

/** Sandstein-Säule für die Sterngarten-Bank. Basis-Origin. */
export function createSandstoneColumnGeometry(
  height: number,
): THREE.BufferGeometry {
  const h = height;
  return lathe(
    [
      [0.001, 0],
      [0.15, 0],
      [0.15, h * 0.1],
      [0.115, h * 0.2],
      [0.105, h * 0.45],
      [0.115, h * 0.72],
      [0.14, h * 0.86],
      [0.145, h * 0.96],
      [0.13, h],
      [0.001, h],
    ],
    20,
  );
}

/** Kristall-Wiege: Schale mit drei Armen unter dem Kristall. */
export function createCrystalLanternCradleGeometry(
  radius: number,
): THREE.BufferGeometry {
  const r = radius;
  const parts: THREE.BufferGeometry[] = [];
  const bowl = lathe(
    [
      [0.001, -r * 0.55],
      [r * 0.55, -r * 0.5],
      [r * 0.9, -r * 0.28],
      [r, 0],
      [r * 0.92, r * 0.06],
      [r * 0.7, -r * 0.18],
      [r * 0.3, -r * 0.34],
    ],
    20,
  );
  parts.push(bowl);
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2;
    const arm = box(r * 0.14, r * 0.85, r * 0.14);
    arm.rotateZ(0.32);
    arm.rotateY(-angle);
    arm.translate(Math.cos(angle) * r * 0.95, r * 0.32, Math.sin(angle) * r * 0.95);
    parts.push(arm);
  }
  parts.push(cyl(r * 0.22, r * 0.3, r * 0.5, 12, 0, -r * 0.75, 0));
  return merge(parts);
}
