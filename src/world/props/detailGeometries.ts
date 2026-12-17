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

function paintColor(
  geo: THREE.BufferGeometry,
  hex: number,
  shadeVariation = 0.06,
): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const pos = g.attributes.position as THREE.BufferAttribute;
  const base = new THREE.Color(hex);
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const wave =
      Math.sin(pos.getX(i) * 31 + pos.getY(i) * 47 + pos.getZ(i) * 23) *
      shadeVariation;
    colors[i * 3] = THREE.MathUtils.clamp(base.r + wave, 0, 1);
    colors[i * 3 + 1] = THREE.MathUtils.clamp(base.g + wave, 0, 1);
    colors[i * 3 + 2] = THREE.MathUtils.clamp(base.b + wave, 0, 1);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

/**
 * Vierblättriges Kleeblatt in der XZ-Ebene um y ≈ 0 (Blütenstiel endet darunter).
 */
export function createCloverLeafGeometry(
  leafRadius = 0.06,
): THREE.BufferGeometry {
  const r = leafRadius;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(-r * 0.35, r * 0.45, -r * 0.95, r * 0.72, -r * 0.52, r * 1.12);
  shape.bezierCurveTo(-r * 0.24, r * 1.32, -r * 0.06, r * 1.12, 0, r * 0.94);
  shape.bezierCurveTo(r * 0.06, r * 1.12, r * 0.24, r * 1.32, r * 0.52, r * 1.12);
  shape.bezierCurveTo(r * 0.95, r * 0.72, r * 0.35, r * 0.45, 0, 0);

  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 4; i++) {
    const leaf = new THREE.ExtrudeGeometry(shape, {
      depth: r * 0.14,
      bevelEnabled: true,
      bevelThickness: r * 0.04,
      bevelSize: r * 0.04,
      bevelSegments: 2,
      curveSegments: 8,
    });
    leaf.rotateX(-Math.PI / 2 + 0.14);
    leaf.rotateY((i * Math.PI) / 2 + 0.2);
    parts.push(leaf);
  }
  const hub = new THREE.SphereGeometry(r * 0.18, 10, 8);
  hub.scale(1, 0.55, 1);
  parts.push(hub);
  return merge(parts);
}

/**
 * Gartenzwerg-Skulptur mit Vertexfarben für Stiefel, Mantel, Gürtel, Bart, Gesicht und Zipfelmütze.
 * Basis-Origin, y ∈ [0, 0.42], Front +Z.
 */
export function createGardenGnomeGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Stiefel.
  for (const side of [-1, 1]) {
    const boot = new THREE.SphereGeometry(0.038, 12, 10);
    boot.scale(0.9, 0.72, 1.32);
    boot.translate(side * 0.048, 0.028, 0.018);
    parts.push(paintColor(boot, 0x4b3526));
  }

  // Mantel / Tunika.
  const coat = lathe(
    [
      [0.001, 0.03],
      [0.105, 0.035],
      [0.118, 0.09],
      [0.112, 0.17],
      [0.092, 0.23],
      [0.068, 0.26],
      [0.001, 0.265],
    ],
    20,
  );
  parts.push(paintColor(coat, 0x3b6f84));

  // Ledergürtel & Schnalle.
  const belt = cyl(0.114, 0.114, 0.026, 20, 0, 0.15, 0);
  parts.push(paintColor(belt, 0x5c3e26));
  const buckle = box(0.036, 0.032, 0.016, 0, 0.15, 0.114);
  parts.push(paintColor(buckle, 0xd4a94f));

  // Arme & Hände.
  for (const side of [-1, 1]) {
    const arm = cyl(0.024, 0.03, 0.11, 10);
    arm.rotateZ(side * 0.52);
    arm.rotateX(-0.22);
    arm.translate(side * 0.105, 0.185, 0.025);
    parts.push(paintColor(arm, 0x3b6f84));

    const hand = new THREE.SphereGeometry(0.023, 10, 8);
    hand.translate(side * 0.125, 0.135, 0.048);
    parts.push(paintColor(hand, 0xebc2a2));
  }

  // Kopf & Nase.
  const head = new THREE.SphereGeometry(0.068, 16, 14);
  head.translate(0, 0.285, 0.006);
  parts.push(paintColor(head, 0xebc2a2));

  const nose = new THREE.SphereGeometry(0.021, 10, 8);
  nose.scale(1.05, 0.9, 1.1);
  nose.translate(0, 0.282, 0.072);
  parts.push(paintColor(nose, 0xe29780));

  // Vollbart & Schnurrbart.
  const beard = new THREE.ConeGeometry(0.064, 0.125, 14);
  beard.rotateX(Math.PI - 0.16);
  beard.scale(1.02, 1, 0.65);
  beard.translate(0, 0.215, 0.056);
  parts.push(paintColor(beard, 0xf2ede4));

  for (const side of [-1, 1]) {
    const stache = new THREE.SphereGeometry(0.02, 10, 8);
    stache.scale(1.45, 0.65, 0.7);
    stache.rotateZ(-side * 0.28);
    stache.translate(side * 0.026, 0.264, 0.068);
    parts.push(paintColor(stache, 0xf5f1ea));
  }

  // Zipfelmütze + Krempe.
  const brim = new THREE.TorusGeometry(0.07, 0.015, 8, 20);
  brim.rotateX(Math.PI / 2 - 0.08);
  brim.translate(0, 0.318, 0.004);
  parts.push(paintColor(brim, 0x9b392e));

  const hat = lathe(
    [
      [0.074, 0],
      [0.064, 0.035],
      [0.046, 0.075],
      [0.028, 0.115],
      [0.012, 0.155],
      [0.001, 0.175],
    ],
    18,
  );
  hat.rotateX(-0.14);
  hat.translate(0, 0.315, 0.002);
  parts.push(paintColor(hat, 0xb8483c));

  return merge(parts);
}

/**
 * Kleine geschnitzte Holz-Eule. Basis-Origin, y ∈ [0, 0.37], Front +Z.
 * Passend zu den separaten Augen bei (±0.036, 0.28, 0.08) und Schnabel (0, 0.25, 0.095).
 */
export function createMiniCarvedOwlGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Sockel & Füße.
  parts.push(cyl(0.086, 0.096, 0.028, 16, 0, 0.014, 0));
  for (const side of [-1, 1]) {
    parts.push(box(0.036, 0.02, 0.048, side * 0.038, 0.028, 0.056));
  }

  // Körper-Lathe.
  const body = lathe(
    [
      [0.001, 0.026],
      [0.082, 0.032],
      [0.104, 0.09],
      [0.106, 0.15],
      [0.092, 0.21],
      [0.074, 0.235],
      [0.001, 0.24],
    ],
    22,
  );
  body.scale(1, 1, 0.86);
  parts.push(body);

  // Kopf.
  const head = new THREE.SphereGeometry(0.082, 20, 14);
  head.scale(1.04, 0.92, 0.9);
  head.translate(0, 0.275, 0.006);
  parts.push(head);

  // Flache Gesichtsscheibe unter den Augen.
  const disc = cyl(0.064, 0.068, 0.02, 18);
  disc.rotateX(Math.PI / 2);
  disc.translate(0, 0.274, 0.068);
  parts.push(disc);

  // Ohrbüschel, Brauen und angelegte Flügel.
  for (const side of [-1, 1]) {
    const tuft = new THREE.ConeGeometry(0.024, 0.07, 8);
    tuft.rotateZ(-side * 0.34);
    tuft.translate(side * 0.052, 0.345, 0);
    parts.push(tuft);

    const brow = box(0.048, 0.014, 0.018, side * 0.036, 0.305, 0.076, side * -0.28);
    parts.push(brow);

    const wing = new THREE.SphereGeometry(0.074, 14, 10);
    wing.scale(0.38, 1.32, 0.72);
    wing.rotateZ(side * 0.14);
    wing.translate(side * 0.098, 0.135, -0.006);
    parts.push(wing);
  }

  // Schwanzfedern hinten.
  const tail = box(0.078, 0.11, 0.024, 0, 0.072, -0.082);
  tail.rotateX(0.34);
  parts.push(tail);

  return merge(parts);
}

/**
 * Zusammengerollter schlafender Steinfuchs. Basis-Origin, y ∈ [0, 0.18].
 */
export function createSleepingStoneFoxGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];

  // Rundlicher Liege-Torso.
  const torso = new THREE.SphereGeometry(0.15, 20, 14);
  torso.scale(1.16, 0.54, 0.92);
  torso.translate(-0.02, 0.072, -0.01);
  parts.push(torso);

  // Eingekuschelter Kopf.
  const head = new THREE.SphereGeometry(0.076, 16, 12);
  head.scale(1.06, 0.82, 0.94);
  head.translate(0.1, 0.096, 0.075);
  parts.push(head);

  // Spitzschnauze seitlich eingerollt.
  const snout = new THREE.ConeGeometry(0.036, 0.092, 12);
  snout.rotateZ(Math.PI / 2 - 0.18);
  snout.rotateY(0.55);
  snout.translate(0.04, 0.086, 0.122);
  parts.push(snout);

  // Zwei Fuchsohren.
  for (const [ox, oz, rz] of [
    [0.082, 0.036, 0.25],
    [0.138, 0.042, -0.22],
  ] as const) {
    const ear = new THREE.ConeGeometry(0.026, 0.056, 6);
    ear.scale(0.85, 1, 0.55);
    ear.rotateZ(rz);
    ear.rotateY(-0.2);
    ear.translate(ox, 0.155, oz);
    parts.push(ear);
  }

  // Buschiger Schwanz um den Körper geschlungen.
  const tailCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.15, 0.06, -0.04),
    new THREE.Vector3(-0.17, 0.055, 0.08),
    new THREE.Vector3(-0.07, 0.052, 0.16),
    new THREE.Vector3(0.04, 0.055, 0.155),
  ]);
  const tail = new THREE.TubeGeometry(tailCurve, 16, 0.046, 10, false);
  tail.scale(1, 0.72, 1);
  parts.push(tail);

  const tailTip = new THREE.SphereGeometry(0.036, 10, 8);
  tailTip.scale(1.2, 0.72, 0.9);
  tailTip.translate(0.045, 0.04, 0.155);
  parts.push(tailTip);

  return merge(parts);
}

/**
 * Wunschglas / Apothekerflasche. Basis-Origin, y ∈ [0, height].
 */
export function createWishJarGeometry(
  radius = 0.1,
  height = 0.24,
): THREE.BufferGeometry {
  const r = radius;
  const h = height;
  const jar = lathe(
    [
      [0.001, 0],
      [r * 0.72, 0],
      [r * 0.92, h * 0.06],
      [r, h * 0.24],
      [r * 0.98, h * 0.56],
      [r * 0.86, h * 0.74],
      [r * 0.64, h * 0.84],
      [r * 0.62, h * 0.93],
      [r * 0.74, h * 0.97],
      [r * 0.72, h],
      [r * 0.58, h * 0.98],
      [r * 0.56, h * 0.86],
    ],
    24,
  );
  // Kleiner gefalteter Wunschzettel im Inneren.
  const scroll = cyl(r * 0.14, r * 0.14, h * 0.42, 10);
  scroll.rotateZ(0.28);
  scroll.rotateX(0.15);
  scroll.translate(0, h * 0.34, 0);
  return merge([jar, scroll]);
}

/**
 * Futterhügel mit Korn-/Pellet-Struktur und Vertexfarben.
 * Basis-Origin, y ∈ [0, height].
 */
export function createKibbleMoundGeometry(
  radius = 0.148,
  height = 0.075,
): THREE.BufferGeometry {
  const r = radius;
  const h = height;
  const parts: THREE.BufferGeometry[] = [];

  const dome = lathe(
    [
      [0.001, 0],
      [r, 0],
      [r * 0.94, h * 0.28],
      [r * 0.74, h * 0.58],
      [r * 0.44, h * 0.8],
      [0.001, h * 0.88],
    ],
    22,
  );
  parts.push(paintColor(dome, 0xb8864b, 0.05));

  const pelletColors = [0xc99652, 0xa8723a, 0xd8b26e, 0x8f5b38];
  const count = 24;
  for (let i = 0; i < count; i++) {
    const ringT = Math.sqrt((i + 0.5) / count);
    const angle = i * 2.3999632; // Goldener Winkel
    const radial = ringT * r * 0.78;
    const domeY = h * 0.82 * (1 - ringT * ringT * 0.85);
    const pellet = new THREE.IcosahedronGeometry(r * 0.115, 0);
    pellet.scale(1.15, 0.68, 0.92);
    pellet.rotateY(angle);
    pellet.translate(
      Math.cos(angle) * radial,
      Math.min(h * 0.95, domeY),
      Math.sin(angle) * radial,
    );
    parts.push(paintColor(pellet, pelletColors[i % pelletColors.length], 0.04));
  }

  return merge(parts);
}

/**
 * Gestepptes rundes Tierkissen mit zentralem Knopf-Einzug und Kedernaht.
 * Vertikal zentriert: y ∈ [-height/2, height/2].
 */
export function createTuftedCushionGeometry(
  radius = 0.34,
  height = 0.13,
): THREE.BufferGeometry {
  const r = radius;
  const halfH = height / 2;

  const body = lathe(
    [
      [0.001, -halfH * 0.55],
      [r * 0.25, -halfH * 0.82],
      [r * 0.65, -halfH * 0.96],
      [r * 0.94, -halfH * 0.68],
      [r, 0],
      [r * 0.94, halfH * 0.68],
      [r * 0.65, halfH * 0.98],
      [r * 0.28, halfH * 0.78],
      [r * 0.09, halfH * 0.42],
      [0.001, halfH * 0.36],
    ],
    32,
  );

  // Sanfte radiale Steppfalten (8 Segmente).
  const pos = body.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const dist = Math.hypot(x, z);
    if (dist > 0.02 && y > 0) {
      const ang = Math.atan2(z, x);
      const radialFactor = Math.sin(Math.min(1, dist / r) * Math.PI);
      const pleat = Math.cos(ang * 8) * halfH * 0.12 * radialFactor;
      pos.setY(i, y + pleat);
    }
  }
  body.computeVertexNormals();

  // Kedernaht rundherum & Steppknopf oben in der Mitte.
  const piping = new THREE.TorusGeometry(r * 0.985, halfH * 0.12, 8, 32);
  piping.rotateX(Math.PI / 2);

  const button = cyl(r * 0.08, r * 0.075, halfH * 0.2, 14, 0, halfH * 0.44, 0);
  return merge([body, piping, button]);
}

/**
 * Weich über die linke Sessel-Armlehne (Zentrum y=0.52, z=-0.25, r=0.06)
 * drapiertes Plaid mit Faltenwurf und Fransen. Alle Punkte halten klaren
 * Abstand außerhalb der Armlehne (kein Clipping/Z-Fighting).
 */
export function createArmrestPlaidGeometry(): THREE.BufferGeometry {
  const rollY = 0.52;
  const rollZ = -0.25;
  const wrapR = 0.071; // 11 mm über r=0.06 der Armlehne
  const xMin = -0.07;
  const xMax = 0.21;
  const segX = 16;

  // Profil-Mittelkurve (Y, Z) von innen (oberhalb Kissen) über die Rolle bis außen hängend
  const profilePoints: Array<[number, number]> = [
    [0.472, -0.181],
    [0.502, -0.179],
    [0.52, -0.179],
  ];
  const arcSteps = 12;
  for (let i = 1; i <= arcSteps; i++) {
    const theta = (i / arcSteps) * Math.PI; // 0 (innen) -> PI (außen)
    profilePoints.push([
      rollY + Math.sin(theta) * wrapR,
      rollZ + Math.cos(theta) * wrapR,
    ]);
  }
  profilePoints.push(
    [0.45, -0.323],
    [0.375, -0.326],
    [0.305, -0.328],
  );

  const nP = profilePoints.length;
  // Normals entlang des Profils (nach außen gerichtet)
  const normals2D: Array<[number, number]> = profilePoints.map((_, idx) => {
    const prev = profilePoints[Math.max(0, idx - 1)];
    const next = profilePoints[Math.min(nP - 1, idx + 1)];
    const dy = next[0] - prev[0];
    const dz = next[1] - prev[1];
    // Tangente (dy, dz) läuft innen->oben->außen->unten; äußere Normale ist (-dz, dy)
    const ny = -dz;
    const nz = dy;
    const len = Math.hypot(ny, nz) || 1;
    return [ny / len, nz / len];
  });

  const thickness = 0.011;
  const halfT = thickness / 2;
  const cols = segX + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Erzeuge Oberseite (layer 0) und Unterseite (layer 1)
  for (let layer = 0; layer < 2; layer++) {
    const offsetSign = layer === 0 ? 1 : -1;
    for (let ip = 0; ip < nP; ip++) {
      const [py, pz] = profilePoints[ip];
      const [ny, nz] = normals2D[ip];
      const v = ip / (nP - 1);
      // Unterer Hängeanteil bekommt sanften Faltenwurf
      const drapeFactor = Math.max(0, (v - 0.65) / 0.35);
      for (let ix = 0; ix <= segX; ix++) {
        const u = ix / segX;
        const x = THREE.MathUtils.lerp(xMin, xMax, u);
        const fold =
          Math.sin(u * Math.PI * 3.5) * 0.005 * drapeFactor;
        const yEdge = v > 0.92 ? -Math.cos(u * Math.PI * 2) * 0.005 : 0;
        positions.push(
          x,
          py + ny * (halfT * offsetSign) + yEdge,
          pz + nz * (halfT * offsetSign) + fold,
        );
        uvs.push(u, v);
      }
    }
  }

  const layerVerts = nP * cols;
  for (let ip = 0; ip < nP - 1; ip++) {
    for (let ix = 0; ix < segX; ix++) {
      const a = ip * cols + ix;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      // Oberseite
      indices.push(a, c, b, b, c, d);
      // Unterseite (umgekehrte Winding-Order)
      const a2 = layerVerts + a;
      const b2 = layerVerts + b;
      const c2 = layerVerts + c;
      const d2 = layerVerts + d;
      indices.push(a2, b2, c2, b2, d2, c2);
    }
  }
  // Kanten schließen (Anfang ip=0, Ende ip=nP-1, Seiten ix=0 und ix=segX)
  for (let ix = 0; ix < segX; ix++) {
    const t0 = ix;
    const t1 = ix + 1;
    const b0 = layerVerts + ix;
    const b1 = layerVerts + ix + 1;
    indices.push(t0, t1, b0, t1, b1, b0);

    const row = (nP - 1) * cols;
    const et0 = row + ix;
    const et1 = row + ix + 1;
    const eb0 = layerVerts + row + ix;
    const eb1 = layerVerts + row + ix + 1;
    indices.push(et0, eb0, et1, et1, eb0, eb1);
  }
  for (let ip = 0; ip < nP - 1; ip++) {
    const lt0 = ip * cols;
    const lt1 = (ip + 1) * cols;
    const lb0 = layerVerts + lt0;
    const lb1 = layerVerts + lt1;
    indices.push(lt0, lb0, lt1, lt1, lb0, lb1);

    const rt0 = ip * cols + segX;
    const rt1 = (ip + 1) * cols + segX;
    const rb0 = layerVerts + rt0;
    const rb1 = layerVerts + rt1;
    indices.push(rt0, rt1, rb0, rt1, rb1, rb0);
  }

  const sheet = new THREE.BufferGeometry();
  sheet.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  sheet.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  sheet.setIndex(indices);
  sheet.computeVertexNormals();

  // Kurze gewebte Fransen am unteren äußeren Saum
  const parts: THREE.BufferGeometry[] = [sheet];
  const fringeCount = 9;
  for (let i = 0; i < fringeCount; i++) {
    const u = (i + 0.5) / fringeCount;
    const fx = THREE.MathUtils.lerp(xMin + 0.012, xMax - 0.012, u);
    const fold = Math.sin(u * Math.PI * 3.5) * 0.0055 * 1.25;
    const fringe = cyl(0.004, 0.003, 0.026, 6, fx, 0.292, -0.327 + fold);
    parts.push(fringe);
  }
  return merge(parts);
}


