import * as THREE from 'three';
import {
  applyArcLengthLatheUvs,
  normalizeShapeUvs,
  orientTubeUvsAlongLength,
} from '../world/creatureUvs';

/**
 * Prozedurale Geometrien der Spielfigur. Alle Maße in Metern, Figur
 * blickt nach +Z. Ersetzt die früheren Kapsel-/Kugel-Primitiven
 * (puppenartige Silhouette, Stiefelkapseln ragten unter die Sohle,
 * Haarkugel verdeckte Augen/Brauen, Rock als faltenloser Kegel).
 */

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Normalen coincidenter Vertices mitteln (UV-Naht/Pole von
 * Lathe-/Sphere-/Loft-Geometrien). `computeVertexNormals` sieht an
 * der Naht nur die Dreiecke einer Seite; die duplizierten
 * Naht-Vertices bekommen dadurch unterschiedliche Normalen und die
 * Schattierung zeigt eine sichtbare Kante/Treppchen entlang der
 * Naht (Ärmel, Rock, Hut). Positionen/UVs bleiben unverändert.
 */
export function weldCoincidentNormals(
  geo: THREE.BufferGeometry,
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const normal = geo.attributes.normal as THREE.BufferAttribute;
  if (!normal) return geo;
  const sums = new Map<string, [number, number, number, number]>();
  const keyOf = (i: number) =>
    `${Math.round(pos.getX(i) * 1e6)},${Math.round(pos.getY(i) * 1e6)},${Math.round(pos.getZ(i) * 1e6)}`;
  for (let i = 0; i < pos.count; i++) {
    const key = keyOf(i);
    const sum = sums.get(key) ?? [0, 0, 0, 0];
    sum[0] += normal.getX(i);
    sum[1] += normal.getY(i);
    sum[2] += normal.getZ(i);
    sum[3] += 1;
    sums.set(key, sum);
  }
  for (let i = 0; i < pos.count; i++) {
    const sum = sums.get(keyOf(i));
    if (!sum || sum[3] < 2) continue;
    const len = Math.hypot(sum[0], sum[1], sum[2]) || 1;
    normal.setXYZ(i, sum[0] / len, sum[1] / len, sum[2] / len);
  }
  return geo;
}

/**
 * Lathe-Profil per Spline dichter abtasten: Hutkrempe/-krone hatten
 * nur 7 Profilpunkte, die Silhouette zeigte Treppchen/Facetten
 * entlang des Profils (radial war sie mit 40-48 Segmenten fein).
 */
function smoothLatheProfile(
  pts: THREE.Vector2[],
  samples: number,
): THREE.Vector2[] {
  const curve = new THREE.SplineCurve(pts);
  return curve
    .getPoints(samples)
    .map((pt) => new THREE.Vector2(Math.max(0, pt.x), pt.y));
}

/**
 * Kopf aus deformierter Sphäre: Schädel, Wangenknochen, Kiefer-Taper,
 * Kinn, leichte Stirn-/Augenhöhlen-Modellierung statt reiner Kugel.
 * Zentrum = Geometrie-Ursprung, Radius ~0,14.
 */
export function createHeadGeometry(): THREE.BufferGeometry {
  const R = 0.142;
  const geo = new THREE.SphereGeometry(R, 40, 30);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const ny = y / R;
    const nz = z / R;
    // Kiefer verjüngt sich in zwei Stufen (Kieferwinkel -> Kinn),
    // statt linear in eine Spitze zu laufen: erst sanft, unterhalb
    // des Mundes stärker, Kinn bleibt gerundet und leicht vor.
    if (ny < -0.1) {
      const k = Math.min(1, (-ny - 0.1) / 0.9);
      x *= 1 - (k * 0.2 + k * k * 0.17);
      z = z * (1 - k * 0.15) + k * k * 0.012;
    }
    // Schläfen minimal schmaler als die Wangenknochen.
    const temple = Math.exp(-Math.pow((ny - 0.42) * 3.2, 2));
    x *= 1 - temple * 0.025;
    // Wangenknochen sanft betont, Wangen darunter weich gefüllt.
    const cheek = Math.exp(-Math.pow((ny + 0.05) * 3.6, 2));
    x *= 1 + cheek * 0.028;
    if (nz > 0.25) {
      const cheekFull = Math.exp(-Math.pow((ny + 0.3) * 3.4, 2));
      z += cheekFull * 0.0035 * nz;
    }
    // Stirn leicht abgeflacht, Augenpartie minimal zurückgenommen,
    // damit Augen/Brauen nicht auf einer Kugeloberfläche „kleben“.
    if (nz > 0) {
      const browBand = Math.exp(-Math.pow((ny - 0.34) * 4.5, 2));
      z -= browBand * 0.004 * nz;
      const eyeBand = Math.exp(-Math.pow((ny - 0.02) * 5.0, 2));
      z -= eyeBand * 0.005 * nz;
      // Flache Augenhöhlen um die Augenpositionen (±0,048 rel.
      // Kopfzentrum, ny ~ +0,04): das Auge sitzt darin statt als
      // Kugel auf der Stirnfläche zu kleben.
      const socketX = Math.exp(-Math.pow((Math.abs(x) - 0.048) * 26, 2));
      const socketY = Math.exp(-Math.pow((ny - 0.04) * 6.5, 2));
      z -= socketX * socketY * 0.0045 * nz;
      // Nasenwurzel sanft eingezogen, Philtrum/Kinnfalte angedeutet.
      const glabella = Math.exp(-Math.pow(x * 30, 2)) *
        Math.exp(-Math.pow((ny - 0.16) * 7, 2));
      z -= glabella * 0.0025 * nz;
      if (ny > 0.5) z *= 0.965;
    }
    // Hinterkopf etwas voller als das Gesicht.
    if (nz < 0) z *= 1.04;
    pos.setXYZ(i, x * 0.94, y * 1.045, z * 0.985);
  }
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/**
 * Haarkappe mit echter Haarlinie: Die frühere Vollkugel reichte vorn
 * bis auf Augenhöhe und schnitt in Augen/Brauen. Hier wird der
 * vordere untere Bereich glatt zurückgenommen (Gesichtsöffnung),
 * Strähnen-Wellen brechen die glatte Kugelsilhouette.
 * Ursprung = Kappenzentrum; Platzierung relativ zum Kopfzentrum
 * etwa (0, +0,03, -0,022).
 */
export function createHairCapGeometry(): THREE.BufferGeometry {
  const R = 0.149;
  const geo = new THREE.SphereGeometry(R, 40, 30);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const ny = y / R;
    const nz = z / R;
    // Gesichtsöffnung: vorn unten zur Kopfhaut zurückziehen und
    // leicht anheben -> geschwungene Haarlinie über der Stirn.
    const faceWeight = smoothstep(0.05, 0.75, nz) * smoothstep(0.42, -0.25, ny);
    const pull = faceWeight * 0.34;
    x *= 1 - pull * 0.55;
    z *= 1 - pull;
    y += faceWeight * 0.028;
    // Unterkante hinten/seitlich verlängern (Haar fällt über den
    // Nacken und an den Seiten bis auf Kieferhöhe), statt als
    // Kugel abrupt zu enden; unten zum Hals hin einziehen, damit
    // keine Glocke entsteht.
    const backWeight = smoothstep(0.1, -0.8, nz) * smoothstep(-0.1, -0.9, ny);
    y -= backWeight * 0.042;
    const sideWeight =
      Math.pow(Math.abs(x) / R, 2) * smoothstep(-0.2, -0.85, ny);
    y -= sideWeight * 0.02 * (1 - faceWeight);
    const hemTaper = 1 - 0.13 * smoothstep(-0.45, -1, ny) * (1 - faceWeight);
    // Strähnen-Wellen entlang der Fallrichtung, unten stärker.
    const az = Math.atan2(z, x);
    const wave =
      1 +
      (0.011 + 0.012 * smoothstep(0.2, -0.8, ny)) *
        Math.sin(az * 18 + ny * 6.0) *
        (1 - faceWeight);
    pos.setXYZ(
      i,
      x * 1.01 * wave * hemTaper,
      y * 1.03,
      z * 1.05 * wave * hemTaper,
    );
  }
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/**
 * Torso als Lathe-Profil mit Brust-/Rückenmodellierung statt
 * rotationssymmetrischer Kapsel. Ursprung = Profilmitte,
 * Höhe ~0,46, Taille unten, Schultern oben.
 */
export function createTorsoGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.215),
    new THREE.Vector2(0.098, -0.2),
    new THREE.Vector2(0.124, -0.12),
    new THREE.Vector2(0.117, -0.03),
    new THREE.Vector2(0.124, 0.045),
    new THREE.Vector2(0.133, 0.105),
    new THREE.Vector2(0.126, 0.16),
    new THREE.Vector2(0.104, 0.205),
    new THREE.Vector2(0.06, 0.232),
    new THREE.Vector2(0.0, 0.238),
  ];
  const geo = new THREE.LatheGeometry(pts, 36);
  // v nach Bogenlänge: sonst wird das Strickmuster an den dicht
  // gesetzten Schulter-/Taillenpunkten gestaucht (Paket E).
  applyArcLengthLatheUvs(geo, pts);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    let z = pos.getZ(i);
    const r = Math.hypot(x, z);
    let shoulderPush = 0;
    if (r > 0.01) {
      const nz = z / r;
      // Schulterlinie: Die Torsoflanken weiten sich auf
      // Schulterhöhe (Profil-y ~0,135 = Schulterpivot) glatt nach
      // außen und bilden den Übergang in die Ärmelkappe. Vorher
      // endete der Torso bei |x| ~0,14 und eine separate
      // Schulterkugel musste die Lücke zum Arm (Pivot |x| 0,172)
      // als abgesetzter Ball überbrücken.
      const sideWeight = Math.pow(Math.abs(x) / r, 3);
      const shoulderBand = Math.exp(-Math.pow((y - 0.135) / 0.08, 2));
      shoulderPush = sideWeight * shoulderBand * 0.024;
      // Brust sanft nach vorn, Rücken flacher, Schulterblattbereich.
      const bust = Math.exp(-Math.pow((y - 0.085) * 9, 2));
      if (nz > 0) z += bust * 0.016 * nz * nz;
      const back = Math.exp(-Math.pow((y - 0.13) * 8, 2));
      if (nz < 0) z += back * 0.006 * nz;
    }
    pos.setXYZ(i, x * 1.05 + Math.sign(x) * shoulderPush, y * 0.94, z * 0.86);
  }
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/**
 * Rock mit Faltenwurf: radiale Falten wachsen zum Saum, Saumkante
 * wellt leicht. Früher faltenloser Lathe-Kegel (Lampenschirm).
 * Ursprung = Rockmitte, Saum bei -height/2.
 */
export function createSkirtGeometry(
  topRadius: number,
  bottomRadius: number,
  height: number,
  foldCount = 9,
  foldAmp = 0.055,
): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [];
  const segs = 28;
  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const y = (0.5 - t) * height;
    const bell = Math.pow(t, 0.82);
    const r = THREE.MathUtils.lerp(topRadius, bottomRadius, bell);
    pts.push(new THREE.Vector2(r, y));
  }
  const geo = new THREE.LatheGeometry(pts, 64);
  applyArcLengthLatheUvs(geo, pts);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = 0.5 - y / height; // 0 Bund -> 1 Saum
    const az = Math.atan2(z, x);
    // Falten: feine Bundfältchen oben (eingehaltene Weite), zum
    // Saum hin große, leicht asymmetrische Falten statt eines
    // rotationssymmetrischen Lampenschirms. Vorn flacher, hinten
    // etwas mehr Fülle (Ellipse + Rückversatz wächst zum Saum).
    const gather =
      0.016 * (1 - t) * Math.sin(az * foldCount * 2 + 0.7);
    const fold =
      1 +
      gather +
      foldAmp * t * t * Math.sin(az * foldCount + t * 1.6) +
      foldAmp * 0.45 * t * Math.sin(az * (foldCount * 2 + 1) - t * 2.2) +
      foldAmp * 0.3 * t * Math.sin(az * 3 - 0.8);
    const hemWave =
      Math.sin(az * foldCount + 1.6) * 0.005 * Math.pow(t, 6);
    pos.setXYZ(
      i,
      x * fold * 1.015,
      y + hemWave,
      z * fold * 0.93 - 0.008 * t * t,
    );
  }
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/**
 * Verjüngtes Gliedmaß (Ober-/Unterschenkel, Ober-/Unterarm) als
 * Lathe-Profil mit Muskelbauch. Ursprung = oberes Gelenk,
 * erstreckt sich nach -Y bis -length. Elliptischer Querschnitt
 * (tiefer als breit bei Beinen, umgekehrt bei Armen via ellipseZ).
 */
export function createTaperedLimbGeometry(
  length: number,
  rTop: number,
  rMid: number,
  rBottom: number,
  ellipseZ = 0.9,
): THREE.BufferGeometry {
  const profile: Array<[number, number]> = [
    [0.0, 0.012],
    [rTop * 0.82, 0.0],
    [rTop, -length * 0.1],
    [rMid, -length * 0.38],
    [THREE.MathUtils.lerp(rMid, rBottom, 0.55), -length * 0.68],
    [rBottom * 1.06, -length * 0.9],
    [rBottom * 0.8, -length * 0.985],
    [0.0, -length],
  ];
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, 24);
  applyArcLengthLatheUvs(geo, pts);
  geo.scale(1, 1, ellipseZ);
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/** Handfläche: am Handgelenk schmal, zu den Knöcheln breiter/flach. */
export function createPalmGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.034, 20, 16);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = 0.5 - y / 0.068; // 0 Handgelenk -> 1 Fingeransatz
    const width = THREE.MathUtils.lerp(0.72, 1.02, t);
    const thick = THREE.MathUtils.lerp(0.7, 0.46, t);
    pos.setXYZ(i, x * width, y * 1.18, z * thick);
  }
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/** Finger als leicht gekrümmtes, verjüngtes Profil mit gerundeter Kuppe, -Y ab Ursprung. */
export function createFingerGeometry(
  length: number,
  radius: number,
): THREE.BufferGeometry {
  const geo = createTaperedLimbGeometry(
    length,
    radius,
    radius * 0.92,
    radius * 0.72,
    0.92,
  );
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = Math.min(1, Math.max(0, -y / Math.max(0.001, length)));
    // Natürliche Entspannungskrümmung zur Handinnenfläche (+Z).
    pos.setZ(i, pos.getZ(i) + t * t * length * 0.18);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Gerundete Box (Sohle/Tasche) aus Extrude mit Bevel. */
export function createRoundedBoxGeometry(
  w: number,
  h: number,
  d: number,
  r: number,
): THREE.BufferGeometry {
  // Bevel erweitert die Kontur um bevelSize: Shape entsprechend
  // einziehen, damit die Bounding-Box exakt w x h x d ist (früher
  // war z. B. die Sohle 1,4 cm dicker als angegeben).
  const bs = r * 0.9;
  const sw = Math.max(0.004, w - bs * 2);
  const sh = Math.max(0.004, h - bs * 2);
  const sr = Math.max(0.001, r - bs);
  const shape = new THREE.Shape();
  const x = -sw / 2 + sr;
  const y = -sh / 2 + sr;
  shape.moveTo(x, -sh / 2);
  shape.lineTo(sw / 2 - sr, -sh / 2);
  shape.quadraticCurveTo(sw / 2, -sh / 2, sw / 2, y);
  shape.lineTo(sw / 2, sh / 2 - sr);
  shape.quadraticCurveTo(sw / 2, sh / 2, sw / 2 - sr, sh / 2);
  shape.lineTo(x, sh / 2);
  shape.quadraticCurveTo(-sw / 2, sh / 2, -sw / 2, sh / 2 - sr);
  shape.lineTo(-sw / 2, y);
  shape.quadraticCurveTo(-sw / 2, -sh / 2, x, -sh / 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(0.004, d - r * 2),
    bevelEnabled: true,
    bevelThickness: r,
    bevelSize: r * 0.9,
    bevelSegments: 3,
    curveSegments: 8,
  });
  geo.translate(0, 0, -d / 2 + r);
  // Extrude-UVs sind Shape-Meter: ohne Normierung wurde nur eine
  // winzige Texturecke abgetastet (Tasche/Sohle wirkten glatt).
  normalizeShapeUvs(geo, 0.14);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Stiefelsohle mit leichter Zehenfeder (vorn angehoben) und
 * Absatz. Ursprung = Sohlenmitte; Unterkante bei -0,0085, damit
 * die Sohle bei Fußgelenkhöhe 0,035 und Platzierung y=-0,0265
 * exakt auf dem Boden endet statt einzusinken.
 */
export function createBootSoleGeometry(): THREE.BufferGeometry {
  const geo = createRoundedBoxGeometry(0.082, 0.017, 0.158, 0.008);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Zehenfeder vorn, Absatz hinten minimal tiefer.
    const toeLift = smoothstep(0.035, 0.079, z) * 0.007;
    const heelDrop = smoothstep(-0.04, -0.079, z) * 0.002;
    // +0,0025 kompensiert Absatzabzug + Bevel-Überstand: Unterkante -0,0085,
    // sonst sank die Ferse 2 mm unter den Boden (Test erlaubte es).
    pos.setY(i, y + toeLift - heelDrop + 0.0025);
    // Taille der Sohle (Mittelteil schmaler als Ballen/Ferse).
    const waist = 1 - 0.1 * Math.exp(-Math.pow(z * 14, 2));
    pos.setX(i, pos.getX(i) * waist);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Augenbraue als gebogene, verjüngte Tube (Ursprung = Brauenmitte). */
export function createBrowGeometry(side: 1 | -1): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * -0.024, -0.002, 0.001),
    new THREE.Vector3(side * -0.008, 0.0045, 0.004),
    new THREE.Vector3(side * 0.01, 0.004, 0.003),
    new THREE.Vector3(side * 0.026, -0.003, -0.002),
  ]);
  const geo = new THREE.TubeGeometry(curve, 16, 0.0031, 7, false);
  taperTube(geo, curve, 0.35);
  orientTubeUvsAlongLength(geo, 1, 1);
  return geo;
}

/**
 * Haarsträhne als verjüngte Tube entlang einer Wellenkurve
 * (früher konstante Röhre mit stumpfen offenen Enden).
 * Koordinaten relativ zum Kopfgruppen-Ursprung.
 */
export function createHairStrandGeometry(
  side: 1 | -1,
  variant: 0 | 1 = 0,
): THREE.BufferGeometry {
  // Variante 1: dünnere, weiter hinten liegende Begleitsträhne,
  // damit die Seitenpartie aus gestaffelten Strähnen statt einer
  // einzelnen Röhre besteht.
  const back = variant === 1 ? -0.028 : 0;
  const out = variant === 1 ? 0.008 : 0;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * (0.098 + out), 0.215, 0.055 + back),
    new THREE.Vector3(side * (0.132 + out), 0.13, 0.05 + back),
    new THREE.Vector3(side * (0.126 + out), 0.045, 0.038 + back),
    new THREE.Vector3(side * (0.13 + out), -0.03, 0.026 + back),
    new THREE.Vector3(
      side * (0.118 + out),
      variant === 1 ? -0.075 : -0.095,
      0.016 + back,
    ),
  ]);
  const geo = new THREE.TubeGeometry(
    curve,
    28,
    variant === 1 ? 0.011 : 0.0165,
    9,
    false,
  );
  taperTube(geo, curve, 0.28);
  // Haartextur-Strähnen laufen entlang v = Strähnenlänge (~0,32 m).
  orientTubeUvsAlongLength(geo, 2, 1);
  return geo;
}

/**
 * Tube verjüngen (uv.x läuft entlang der Kurve): zum Ende hin auf
 * `endScale`, optional auch am Anfang (`startScale`) und in z
 * abgeflacht (`flattenZ`, für Pony-/Lippenformen).
 */
function taperTube(
  geo: THREE.TubeGeometry,
  curve: THREE.Curve<THREE.Vector3>,
  endScale: number,
  startScale = 1,
  flattenZ = 1,
): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const t = uv.getX(i);
    curve.getPointAt(Math.min(1, Math.max(0, t)), center);
    const endTaper = THREE.MathUtils.lerp(
      1,
      endScale,
      Math.pow(t, 1.4),
    );
    const startTaper = THREE.MathUtils.lerp(
      startScale,
      1,
      smoothstep(0, 0.22, t),
    );
    const s = endTaper * startTaper;
    pos.setXYZ(
      i,
      center.x + (pos.getX(i) - center.x) * s,
      center.y + (pos.getY(i) - center.y) * s,
      center.z + (pos.getZ(i) - center.z) * s * flattenZ,
    );
  }
  geo.computeVertexNormals();
}

/**
 * Offenes Tube-Ende kappen: den Endring (uv.x = 0 bzw. 1) auf den
 * Kurvenendpunkt kollabieren, sodass über das letzte Segment ein
 * geschlossener Kegel entsteht statt eines sichtbaren Lochs.
 */
function capTubeEnd(
  geo: THREE.TubeGeometry,
  curve: THREE.Curve<THREE.Vector3>,
  end: 'start' | 'end',
): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const center = curve.getPointAt(end === 'start' ? 0 : 1);
  const targetU = end === 'start' ? 0 : 1;
  for (let i = 0; i < pos.count; i++) {
    if (Math.abs(uv.getX(i) - targetU) < 1e-6) {
      pos.setXYZ(i, center.x, center.y, center.z);
    }
  }
  geo.computeVertexNormals();
}

/** Sonnenhut-Krempe mit organischer Welle (Ursprung = Hutmitte). */
export function createHatBrimGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.142, 0.016),
    new THREE.Vector2(0.2, 0.01),
    new THREE.Vector2(0.25, -0.004),
    new THREE.Vector2(0.29, -0.02),
    new THREE.Vector2(0.287, -0.028),
    new THREE.Vector2(0.24, -0.013),
    new THREE.Vector2(0.142, 0.005),
  ];
  const profile = smoothLatheProfile(pts, 30);
  const geo = new THREE.LatheGeometry(profile, 56);
  applyArcLengthLatheUvs(geo, profile);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.16) {
      const ang = Math.atan2(z, x);
      const k = (r - 0.16) / 0.13;
      const wave =
        Math.sin(ang * 2 + 0.4) * 0.011 * k +
        Math.cos(ang * 3) * 0.0045 * k;
      // Vorn leicht angehoben (Blick frei), hinten tiefer fallend
      // (Nackenschutz) statt rotationssymmetrischer Scheibe.
      const frontBack = (z / r) * 0.009 * k;
      pos.setY(i, pos.getY(i) + wave + frontBack);
    }
  }
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/** Hutkrone als gewölbtes Lathe-Profil statt Zylinder+Kugelkappe. */
export function createHatCrownGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.158, 0.0),
    new THREE.Vector2(0.152, 0.035),
    new THREE.Vector2(0.14, 0.075),
    new THREE.Vector2(0.118, 0.105),
    new THREE.Vector2(0.082, 0.126),
    new THREE.Vector2(0.04, 0.136),
    new THREE.Vector2(0.0, 0.139),
  ];
  const profile = smoothLatheProfile(pts, 28);
  const geo = new THREE.LatheGeometry(profile, 48);
  applyArcLengthLatheUvs(geo, profile);
  // Leichter Pinch vorn und ovale Grundform wie bei einem
  // getragenen Strohhut statt gedrechselter Kuppel.
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.02 && y > 0.05) {
      const front = Math.max(0, z / r);
      const pinch =
        1 - 0.05 * front * front * smoothstep(0.05, 0.13, y);
      pos.setXYZ(i, x * 0.97 * pinch, y, z * 1.03 * pinch);
    } else {
      pos.setXYZ(i, x * 0.97, y, z * 1.03);
    }
  }
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/**
 * Umhängetaschen-Riemen als geschlossene Tube, die diagonal über
 * Brust und Rücken liegt und der Torsoform folgt (früher ein
 * starrer Torus, der seitlich durch den Körper schnitt).
 * Koordinaten relativ zum Oberkörper-Pivot.
 */
export function createSatchelStrapGeometry(): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const N = 28;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    // Ellipse um den Torso, in der Frontansicht diagonal geneigt:
    // rechte Schulter hoch, linke Hüfte tief (Tasche rechts unten
    // wird über die Neigung angenähert, Riemen endet an der Tasche).
    const x = Math.sin(a) * 0.159;
    const z = Math.cos(a) * 0.136;
    const y = 0.155 + Math.sin(a) * -0.085 + Math.cos(a) * 0.012;
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  const geo = new THREE.TubeGeometry(curve, 64, 0.0115, 8, true);
  // Lederkachel ~0,14 m, Riemenlänge ~0,95 m -> 7 Kacheln längs.
  orientTubeUvsAlongLength(geo, 7, 1);
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/** Band-Ende (Haarschleife/Hutband) als verjüngte flache Form. */
export function createRibbonTailGeometry(): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(0.02, 0.095, 0.006, 1, 6, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = 0.5 - y / 0.095; // 0 oben -> 1 unten
    pos.setX(i, pos.getX(i) * (1 - t * 0.35));
    pos.setZ(i, pos.getZ(i) + Math.sin(t * Math.PI) * 0.006);
  }
  geo.computeVertexNormals();
  return geo;
}

/* ------------------------------------------------------------------ */
/* Durchgehende Ärmel / Gliedmaßen als Loft (Paket A)                  */
/*                                                                     */
/* Ursache der puppenartigen Arme: separate Schulterkugel (r 0,052)    */
/* und Ellbogenkugel (r 0,037) saßen auf stumpf geschlossenen          */
/* Lathe-Tuben; der Torso endete bei |x| ~0,14, der Armpivot bei       */
/* |x| 0,172 – die Kugel musste die Lücke als abgesetzter Ball         */
/* überbrücken, mit sichtbarer Nahtkante zur Tube.                     */
/*                                                                     */
/* Jetzt: ein einziges Loft pro Ärmelabschnitt. Die Schulterkappe ist  */
/* Teil derselben Geometrie und läuft medial in den (auf               */
/* Schulterhöhe geweiteten) Torso hinein; Ober- und Unterarm haben    */
/* am Ellbogen exakt denselben Querschnitt und überlappen im Gelenk,   */
/* sodass Beugung eine Stoff-Falte statt einer Kugel zeigt.            */
/* ------------------------------------------------------------------ */

/** Oberarmlänge Schulterpivot -> Ellbogenpivot (m). */
export const UPPER_ARM_LENGTH = 0.155;
/** Unterarmlänge Ellbogenpivot -> Handgelenk (m). */
export const FOREARM_LENGTH = 0.145;

/**
 * Gesichtsproportionen relativ zum Kopfgruppen-Ursprung (Kopfzentrum
 * bei y 0,128). Eine Quelle für Geometrie, Platzierung, Animation
 * (Blick/Blinzeln) und Tests – vorher standen die Werte verstreut
 * in JSX und useFrame und drifteten auseinander.
 * Augenabstand 0,096 bei Kopfbreite ~0,266; Irisdurchmesser 0,017
 * (~45 % der Augenbreite, natürlich) statt früher 0,027 (64 %,
 * puppenhaft-starr).
 */
export const FACE = {
  eyeX: 0.048,
  eyeY: 0.134,
  eyeZ: 0.117,
  eyeWidth: 0.038,
  eyeHeight: 0.021,
  irisRadius: 0.0086,
  pupilRadius: 0.0039,
  browY: 0.163,
  browZ: 0.119,
  noseTipY: 0.106,
  noseTipZ: 0.151,
  mouthY: 0.071,
  mouthZ: 0.121,
  mouthWidth: 0.036,
} as const;

interface LoftStation {
  x: number;
  y: number;
  z: number;
  rx: number;
  rz: number;
}

/**
 * Loft aus elliptischen Ringen entlang einer (überwiegend
 * vertikalen) Mittellinie, mit gerundeten Endkappen. `shape`
 * moduliert den Radius je Winkel/Position (Medial-Abflachung,
 * Muskelbäuche, Stoff-Falten, Bündchen-Rippen). UV: u = Umfang,
 * v = Bogenlänge (0..1), wie bei den Lathe-Geometrien.
 */
function createLoftGeometry(
  stations: LoftStation[],
  radialSegments = 28,
  shape?: (angle: number, t: number) => number,
): THREE.BufferGeometry {
  const ringSize = radialSegments + 1;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const cumulative: number[] = [0];
  for (let i = 1; i < stations.length; i++) {
    const a = stations[i - 1];
    const b = stations[i];
    cumulative.push(
      cumulative[i - 1] +
        Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z),
    );
  }
  const total = cumulative[cumulative.length - 1] || 1;
  stations.forEach((st, si) => {
    const t = cumulative[si] / total;
    for (let j = 0; j < ringSize; j++) {
      const angle = (j / radialSegments) * Math.PI * 2;
      const s = shape ? shape(angle, t) : 1;
      positions.push(
        st.x + Math.cos(angle) * st.rx * s,
        st.y,
        st.z + Math.sin(angle) * st.rz * s,
      );
      uvs.push(j / radialSegments, t);
    }
  });
  for (let si = 0; si < stations.length - 1; si++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = si * ringSize + j;
      const b = a + ringSize;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  // Gerundete Endkappen als Polfächer entlang der Mittellinie.
  const addCap = (stationIdx: number, dirSign: 1 | -1) => {
    const st = stations[stationIdx];
    const other = stations[stationIdx + (dirSign > 0 ? 1 : -1)];
    const dx = st.x - other.x;
    const dy = st.y - other.y;
    const dz = st.z - other.z;
    const len = Math.hypot(dx, dy, dz) || 1;
    const reach = Math.max(st.rx, st.rz) * 0.72;
    const poleIndex = positions.length / 3;
    positions.push(
      st.x + (dx / len) * reach,
      st.y + (dy / len) * reach,
      st.z + (dz / len) * reach,
    );
    uvs.push(0.5, dirSign > 0 ? 0 : 1);
    const ringStart = stationIdx * ringSize;
    for (let j = 0; j < radialSegments; j++) {
      if (dirSign > 0) {
        indices.push(poleIndex, ringStart + j + 1, ringStart + j);
      } else {
        indices.push(poleIndex, ringStart + j, ringStart + j + 1);
      }
    }
  };
  addCap(0, 1);
  addCap(stations.length - 1, -1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/**
 * Oberarm-Ärmel inkl. Schulterkappe als eine Geometrie.
 * Ursprung = Schulterpivot, Ellbogen bei y = -UPPER_ARM_LENGTH.
 * Die Kappe steigt medial an (Schulterlinie vom Hals zum
 * Akromion) und taucht in den Torso ein; lateral fällt sie als
 * Deltamuskel in den Oberarm ab – keine Kugel, keine Nahtkante.
 * Eine flache Rille bei t ~0,18 markiert die Armlochnaht der
 * Kleidungskonstruktion, ohne die Silhouette zu brechen.
 */
export function createUpperArmSleeveGeometry(
  side: 1 | -1,
): THREE.BufferGeometry {
  const s = side;
  const stations: LoftStation[] = [
    { x: s * -0.062, y: 0.056, z: -0.002, rx: 0.02, rz: 0.018 },
    { x: s * -0.056, y: 0.053, z: -0.001, rx: 0.027, rz: 0.024 },
    { x: s * -0.05, y: 0.05, z: -0.001, rx: 0.033, rz: 0.029 },
    { x: s * -0.034, y: 0.04, z: 0, rx: 0.043, rz: 0.038 },
    // Armlochnaht-Rille (Kleidungskonstruktion, kein Gelenk).
    { x: s * -0.02, y: 0.029, z: 0, rx: 0.0475, rz: 0.0415 },
    { x: s * -0.008, y: 0.016, z: 0, rx: 0.051, rz: 0.045 },
    { x: s * 0.001, y: -0.002, z: 0.001, rx: 0.052, rz: 0.046 },
    { x: s * 0.004, y: -0.026, z: 0.001, rx: 0.049, rz: 0.043 },
    { x: s * 0.004, y: -0.055, z: 0.001, rx: 0.0455, rz: 0.0405 },
    { x: s * 0.002, y: -0.088, z: 0, rx: 0.0415, rz: 0.0375 },
    { x: 0, y: -0.118, z: -0.001, rx: 0.0375, rz: 0.034 },
    { x: 0, y: -0.14, z: -0.001, rx: 0.035, rz: 0.032 },
    { x: 0, y: -UPPER_ARM_LENGTH, z: -0.001, rx: 0.034, rz: 0.031 },
  ];
  return createLoftGeometry(stations, 30, (angle, t) => {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    // Mediale Seite (zum Torso, cos*side < 0) oben abgeflacht:
    // Achsel-/Brustwand-Anschluss statt Rundum-Kugel.
    const medial = Math.max(0, -cos * s);
    let scale = 1 - medial * medial * 0.16 * (1 - smoothstep(0.05, 0.45, t));
    // Bizeps vorn (obere Hälfte), Trizeps hinten (untere Hälfte).
    const front = Math.max(0, sin);
    const back = Math.max(0, -sin);
    scale += front * front * 0.045 * Math.exp(-Math.pow((t - 0.42) * 3.2, 2));
    scale += back * back * 0.04 * Math.exp(-Math.pow((t - 0.68) * 3.2, 2));
    // Weiche Stoff-Falten in der Armbeuge nahe dem Ellbogen.
    scale +=
      front * 0.018 * Math.sin(t * 46) *
      Math.exp(-Math.pow((t - 0.9) * 5, 2));
    return scale;
  });
}

/**
 * Unterarm-Ärmel. Ursprung = Ellbogenpivot. Der Abschnitt oberhalb
 * des Pivots liegt im Oberarm-Ärmel und wird bei Beugung zum
 * stoffbedeckten Ellbogenpunkt (Olekranon) statt zur Kugel;
 * am Pivot exakt derselbe Querschnitt wie der Oberarm (0,034).
 */
export function createForearmSleeveGeometry(
  side: 1 | -1,
): THREE.BufferGeometry {
  const s = side;
  const stations: LoftStation[] = [
    { x: 0, y: 0.036, z: -0.005, rx: 0.015, rz: 0.014 },
    { x: 0, y: 0.024, z: -0.004, rx: 0.026, rz: 0.024 },
    { x: 0, y: 0.008, z: -0.002, rx: 0.0325, rz: 0.0295 },
    // Exakt am Pivot derselbe Querschnitt wie das Oberarm-Ende
    // (vorher nur interpoliert ~0,033 statt 0,034).
    { x: 0, y: 0, z: -0.001, rx: 0.034, rz: 0.031 },
    { x: 0, y: -0.01, z: -0.001, rx: 0.034, rz: 0.031 },
    { x: 0, y: -0.038, z: 0.001, rx: 0.033, rz: 0.0305 },
    { x: 0, y: -0.072, z: 0.001, rx: 0.0305, rz: 0.0275 },
    { x: 0, y: -0.104, z: 0, rx: 0.0275, rz: 0.0245 },
    { x: 0, y: -0.128, z: 0, rx: 0.0255, rz: 0.0225 },
    { x: 0, y: -FOREARM_LENGTH, z: 0, rx: 0.0235, rz: 0.0205 },
  ];
  return createLoftGeometry(stations, 28, (angle, t) => {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    // Unterarm-Muskelbauch radial (Außenseite) oben, zum
    // Handgelenk hin flacher (Sehnenpartie).
    const radial = Math.max(0, cos * s);
    let scale =
      1 + radial * radial * 0.05 * Math.exp(-Math.pow((t - 0.34) * 2.8, 2));
    const frontBack = Math.abs(sin);
    scale -= frontBack * 0.03 * smoothstep(0.65, 1, t);
    // Beugefalte innen am Ellbogen.
    const front = Math.max(0, sin);
    scale -=
      front * 0.02 * Math.exp(-Math.pow((t - 0.2) * 6, 2));
    return scale;
  });
}

/**
 * Ärmelbündchen als Fortsetzung des Unterarms (statt Zylinder +
 * Torus-Ringe): leicht ausgestellt, gerippt, mit gerollter Kante.
 * Ursprung = Ellbogenpivot, sitzt über dem Handgelenk.
 */
export function createSleeveCuffGeometry(): THREE.BufferGeometry {
  const stations: LoftStation[] = [
    { x: 0, y: -0.108, z: 0, rx: 0.0265, rz: 0.0235 },
    { x: 0, y: -0.12, z: 0, rx: 0.0285, rz: 0.0255 },
    { x: 0, y: -0.133, z: 0, rx: 0.0305, rz: 0.0275 },
    { x: 0, y: -0.143, z: 0, rx: 0.032, rz: 0.029 },
    { x: 0, y: -0.149, z: 0, rx: 0.0295, rz: 0.0265 },
  ];
  return createLoftGeometry(stations, 36, (angle) => {
    // Vertikale Rippen des Bündchenstricks.
    return 1 + 0.022 * Math.sin(angle * 24);
  });
}

/**
 * Unterschenkel inkl. Kniepartie als ein Loft (ersetzt die
 * separate Kniekugel, gleiches Prinzip wie am Ellbogen).
 * Ursprung = Kniepivot, Fußgelenk bei y = -length.
 */
export function createCalfGeometry(length: number): THREE.BufferGeometry {
  const L = length;
  const stations: LoftStation[] = [
    { x: 0, y: 0.034, z: -0.004, rx: 0.02, rz: 0.019 },
    { x: 0, y: 0.02, z: -0.002, rx: 0.036, rz: 0.034 },
    { x: 0, y: 0.004, z: 0.002, rx: 0.044, rz: 0.041 },
    { x: 0, y: -L * 0.09, z: 0.001, rx: 0.046, rz: 0.042 },
    { x: 0, y: -L * 0.26, z: -0.002, rx: 0.049, rz: 0.045 },
    { x: 0, y: -L * 0.48, z: -0.001, rx: 0.042, rz: 0.039 },
    { x: 0, y: -L * 0.72, z: 0, rx: 0.035, rz: 0.032 },
    { x: 0, y: -L * 0.92, z: 0, rx: 0.031, rz: 0.028 },
    { x: 0, y: -L, z: 0, rx: 0.029, rz: 0.026 },
  ];
  return createLoftGeometry(stations, 26, (angle, t) => {
    const sin = Math.sin(angle);
    // Kniescheibe vorn oben, Wadenbauch hinten darunter,
    // Schienbein vorn flach.
    const front = Math.max(0, sin);
    const back = Math.max(0, -sin);
    let scale =
      1 + front * front * 0.07 * Math.exp(-Math.pow((t - 0.16) * 5, 2));
    scale += back * back * 0.06 * Math.exp(-Math.pow((t - 0.36) * 3, 2));
    scale -= front * 0.025 * smoothstep(0.35, 0.8, t);
    return scale;
  });
}

/** Hals mit Trapez-Übergang in die Schultern statt Zylinder. */
export function createNeckGeometry(): THREE.BufferGeometry {
  const stations: LoftStation[] = [
    { x: 0, y: 0.052, z: 0.004, rx: 0.039, rz: 0.035 },
    { x: 0, y: 0.018, z: 0.002, rx: 0.041, rz: 0.037 },
    { x: 0, y: -0.02, z: 0, rx: 0.046, rz: 0.041 },
    { x: 0, y: -0.055, z: -0.002, rx: 0.06, rz: 0.05 },
    { x: 0, y: -0.082, z: -0.004, rx: 0.082, rz: 0.064 },
  ];
  return createLoftGeometry(stations, 24, (angle, t) => {
    // Kehlkopfpartie vorn flach, Nacken hinten voller.
    const sin = Math.sin(angle);
    return 1 - Math.max(0, sin) * 0.05 * (1 - t) +
      Math.max(0, -sin) * 0.04 * t;
  });
}

/** Handgelenk: elliptisch verjüngt statt Zylinder. */
export function createWristGeometry(): THREE.BufferGeometry {
  const stations: LoftStation[] = [
    { x: 0, y: 0.03, z: 0, rx: 0.022, rz: 0.019 },
    { x: 0, y: 0.008, z: 0, rx: 0.021, rz: 0.0175 },
    { x: 0, y: -0.014, z: 0.001, rx: 0.023, rz: 0.018 },
  ];
  return createLoftGeometry(stations, 20);
}

/* ------------------------------------------------------------------ */
/* Gesicht (Paket A)                                                   */
/* ------------------------------------------------------------------ */

/**
 * Mandelförmiges Auge (Sklera): breiter als hoch, zu den
 * Augenwinkeln verjüngt, flach in der Augenhöhle statt
 * Kugel r 0,021 mit 64-%-Iris.
 */
export function createEyeScleraGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 28, 20);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);
    const canthus = 1 - 0.42 * Math.pow(Math.abs(nx), 3);
    pos.setXYZ(
      i,
      nx * (FACE.eyeWidth / 2),
      ny * (FACE.eyeHeight / 2) * canthus,
      nz * 0.0068 * (1 - 0.25 * Math.abs(nx)),
    );
  }
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/** Iris als leicht gewölbte Scheibe mit zentrierten Polar-UVs (0..1) für die Iris-Textur. */
export function createIrisGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(FACE.irisRadius, 28, 18);
  geo.scale(1, 1, 0.34);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(
      i,
      0.5 + (x / (FACE.irisRadius * 2)) * 0.96,
      0.5 + (y / (FACE.irisRadius * 2)) * 0.96,
    );
  }
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/**
 * Oberlid in Mandelform (etwas größer als die Sklera), senkt sich
 * beim Blinzeln über das Auge. Ersetzt die Linsen-Kugel.
 */
export function createEyelidGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 24, 16);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);
    const canthus = 1 - 0.38 * Math.pow(Math.abs(nx), 3);
    pos.setXYZ(
      i,
      nx * (FACE.eyeWidth / 2 + 0.0016),
      ny * (FACE.eyeHeight / 2 + 0.0018) * canthus,
      nz * 0.0076 * (1 - 0.22 * Math.abs(nx)),
    );
  }
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/**
 * Nase als ein Loft: Nasenrücken -> Spitze -> Flügel/Basis ->
 * Unterseite, statt Kapsel + Spitzenkugel + Nasenloch-Kugeln.
 * Koordinaten relativ zum Kopfgruppen-Ursprung.
 */
export function createNoseGeometry(): THREE.BufferGeometry {
  const stations: LoftStation[] = [
    { x: 0, y: 0.154, z: 0.124, rx: 0.0052, rz: 0.005 },
    { x: 0, y: 0.141, z: 0.131, rx: 0.0062, rz: 0.006 },
    { x: 0, y: 0.128, z: 0.137, rx: 0.0072, rz: 0.0068 },
    { x: 0, y: 0.116, z: 0.142, rx: 0.0088, rz: 0.0078 },
    { x: 0, y: FACE.noseTipY, z: 0.143, rx: 0.0102, rz: 0.0082 },
    { x: 0, y: 0.099, z: 0.138, rx: 0.0138, rz: 0.0078 },
    { x: 0, y: 0.094, z: 0.13, rx: 0.0125, rz: 0.0062 },
    { x: 0, y: 0.091, z: 0.121, rx: 0.0085, rz: 0.0048 },
  ];
  return createLoftGeometry(stations, 22, (angle, t) => {
    // Nasenflügel: seitlich an der Basis (t ~0,78) ausgestellt,
    // Rücken oben schmaler.
    const side = Math.abs(Math.cos(angle));
    return (
      1 +
      side * side * 0.16 * Math.exp(-Math.pow((t - 0.78) * 4.5, 2)) -
      side * 0.08 * (1 - smoothstep(0, 0.4, t))
    );
  });
}

/**
 * Lippe als gebogene, zu den Mundwinkeln verjüngte Tube entlang
 * der Mundlinie (statt zweier abgeflachter Kugeln). Ursprung =
 * Mundzentrum, Platzierung bei (0, FACE.mouthY, FACE.mouthZ).
 * Oberlippe schmaler mit Amorbogen-Andeutung, Unterlippe voller.
 */
export function createLipGeometry(upper: boolean): THREE.BufferGeometry {
  const w = FACE.mouthWidth / 2;
  const pts: THREE.Vector3[] = [];
  const N = 8;
  for (let i = 0; i <= N; i++) {
    const u = (i / N) * 2 - 1; // -1..1 Mundwinkel..Mundwinkel
    const arc = 1 - u * u;
    const y = upper
      ? 0.0032 + arc * 0.0012 - Math.exp(-Math.pow(u * 4, 2)) * 0.0012
      : -0.0036 - arc * 0.0016;
    // Mundwinkel leicht angehoben (ruhiges, freundliches Gesicht,
    // keine starre Linie) und der Gesichtskrümmung folgend zurück.
    const cornerLift = Math.pow(Math.abs(u), 3) * 0.0022;
    pts.push(
      new THREE.Vector3(u * w, y + cornerLift, arc * 0.0045 - 0.001),
    );
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(
    curve,
    28,
    upper ? 0.0036 : 0.0046,
    10,
    false,
  );
  taperTube(geo, curve, 0.3, 0.3, 0.78);
  orientTubeUvsAlongLength(geo, 1, 1);
  return geo;
}

/** Mundlinie als feine, sanft geschwungene Tube. */
export function createMouthLineGeometry(): THREE.BufferGeometry {
  const w = FACE.mouthWidth / 2 - 0.001;
  const pts: THREE.Vector3[] = [];
  const N = 8;
  for (let i = 0; i <= N; i++) {
    const u = (i / N) * 2 - 1;
    const arc = 1 - u * u;
    pts.push(
      new THREE.Vector3(
        u * w,
        0.0004 + Math.pow(Math.abs(u), 3) * 0.0024,
        arc * 0.0048 + 0.0012,
      ),
    );
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 24, 0.0011, 6, false);
  taperTube(geo, curve, 0.35, 0.35, 0.8);
  orientTubeUvsAlongLength(geo, 1, 1);
  return geo;
}

/** Ohr als flache, oben/unten verjüngte Muschel statt Kugel. */
export function createEarGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 20, 16);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);
    // Ohrläppchen unten schmaler, Oberrand leicht nach hinten.
    const taper = 1 - 0.3 * smoothstep(-0.2, -1, ny);
    pos.setXYZ(
      i,
      nx * 0.0105,
      ny * 0.026,
      nz * 0.0165 * taper - smoothstep(0.3, 1, ny) * 0.003,
    );
  }
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/* ------------------------------------------------------------------ */
/* Haare / Hut / Kleidung Details (Paket A)                            */
/* ------------------------------------------------------------------ */

/**
 * Pony-Schwung als abgeflachte, beidseitig verjüngte Strähne
 * entlang der Stirn (statt zweier abgeflachter Kugeln, die als
 * Klumpen auf der Stirn saßen). Koordinaten relativ zum
 * Kopfgruppen-Ursprung; Scheitel versetzt, Schwung zur Seite.
 */
export function createFringeLockGeometry(
  side: 1 | -1,
): THREE.BufferGeometry {
  const s = side;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(s * -0.052, 0.252, 0.052),
    new THREE.Vector3(s * -0.018, 0.244, 0.09),
    new THREE.Vector3(s * 0.032, 0.226, 0.108),
    new THREE.Vector3(s * 0.082, 0.2, 0.098),
    new THREE.Vector3(s * 0.112, 0.17, 0.072),
    new THREE.Vector3(s * 0.124, 0.138, 0.05),
  ]);
  const geo = new THREE.TubeGeometry(curve, 32, 0.025, 12, false);
  taperTube(geo, curve, 0.32, 0.55, 0.6);
  orientTubeUvsAlongLength(geo, 2, 1);
  return geo;
}

/** Dutt mit spiraliger Flecht-Rille statt glatter Kugel. */
export function createHairBunGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.066, 28, 22);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const az = Math.atan2(y, x);
    const groove =
      1 + 0.032 * Math.sin(az * 3 + z * 55) +
      0.018 * Math.sin(az * 7 - z * 30);
    // Vorderseite (zum Kopf) abgeflacht, damit der Dutt anliegt.
    const frontFlat = z > 0 ? 0.78 : 1;
    pos.setXYZ(i, x * groove, y * 0.92 * groove, z * frontFlat * groove);
  }
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/** Hutband als der Kronenform folgendes Lathe-Profil statt Zylinder. */
export function createHatBandGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.161, -0.004),
    new THREE.Vector2(0.16, 0.012),
    new THREE.Vector2(0.156, 0.028),
    new THREE.Vector2(0.15, 0.04),
    new THREE.Vector2(0.147, 0.03),
    new THREE.Vector2(0.152, 0.008),
    new THREE.Vector2(0.154, -0.006),
  ];
  const geo = new THREE.LatheGeometry(pts, 44);
  applyArcLengthLatheUvs(geo, pts);
  geo.scale(0.97, 1, 1.03);
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/** Blütenblatt: spitz zulaufend und leicht gewölbt statt Kugel. */
export function createPetalGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 16, 12);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);
    const tipTaper = 1 - 0.55 * smoothstep(0.1, 1, nx);
    pos.setXYZ(
      i,
      nx * 0.0135,
      ny * 0.0068 * tipTaper,
      nz * 0.0032 + Math.pow(Math.max(0, nx), 2) * 0.0022,
    );
  }
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/** Schleifen-Schlaufe als abgeflachte Tropfenform statt Kugel. */
export function createRibbonLoopGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 18, 14);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);
    // Innen (nx < 0, zum Knoten) eingezogen, außen gerundet.
    const pinch = 1 - 0.45 * smoothstep(0, -1, nx);
    pos.setXYZ(
      i,
      nx * 0.026,
      ny * 0.0135 * pinch,
      nz * 0.0085 * pinch + Math.abs(nx) * 0.002,
    );
  }
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/**
 * Bluseneinsatz als flaches, oben schmaleres Panel zwischen den
 * Strickjacken-Kanten statt Kugel, die aus der Brust ragte.
 */
export function createBlouseFrontGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 26, 22);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const nx = pos.getX(i);
    const ny = pos.getY(i);
    const nz = pos.getZ(i);
    const widthProfile = THREE.MathUtils.lerp(0.78, 1, 0.5 - ny * 0.5);
    pos.setXYZ(
      i,
      nx * 0.054 * widthProfile,
      ny * 0.108,
      nz * 0.027 * (1 - 0.25 * Math.abs(nx)),
    );
  }
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/** Schalkragen als Lathe-Profil mit vorderem Ausschnitt statt Torus. */
export function createCollarGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.05, 0.038),
    new THREE.Vector2(0.068, 0.026),
    new THREE.Vector2(0.086, 0.008),
    new THREE.Vector2(0.096, -0.014),
    new THREE.Vector2(0.09, -0.03),
    new THREE.Vector2(0.07, -0.026),
    new THREE.Vector2(0.054, -0.006),
  ];
  const geo = new THREE.LatheGeometry(pts, 36);
  applyArcLengthLatheUvs(geo, pts);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    // Vorn tieferer Ausschnitt, hinten höherer Kragenstand.
    const front = r > 0.01 ? Math.max(0, z / r) : 0;
    const back = r > 0.01 ? Math.max(0, -z / r) : 0;
    pos.setXYZ(
      i,
      x,
      y - front * front * 0.026 + back * back * 0.008,
      z * 0.88,
    );
  }
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/** Rockbund als elliptisches Lathe-Profil statt Zylinder. */
export function createSkirtWaistbandGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.126, -0.028),
    new THREE.Vector2(0.132, -0.012),
    new THREE.Vector2(0.133, 0.008),
    new THREE.Vector2(0.128, 0.026),
    new THREE.Vector2(0.12, 0.03),
  ];
  const geo = new THREE.LatheGeometry(pts, 40);
  applyArcLengthLatheUvs(geo, pts);
  geo.scale(1.04, 1, 0.9);
  geo.computeVertexNormals();
  return weldCoincidentNormals(geo);
}

/* ------------------------------------------------------------------ */
/* Detail-Upgrade: Stiefel, Auge, Kleidung, Haar (Meister-Pass)       */
/* ------------------------------------------------------------------ */

/**
 * Durchgehender Lederstiefel-Oberschuh (Schaft + Spann + Zehenkappe +
 * Fersenkappe als ein Loft) ohne abgesetzte Kugeln und Zylinder-Naht.
 * Ursprung = Fußgelenkpivot; Unterkante liegt bei y = -0,019 (bündig
 * auf der Sohle bei y = -0,0265).
 */
export function createBootUpperGeometry(): THREE.BufferGeometry {
  const stations: LoftStation[] = [
    { x: 0, y: 0.098, z: -0.004, rx: 0.0445, rz: 0.045 },
    { x: 0, y: 0.072, z: -0.004, rx: 0.043, rz: 0.0435 },
    { x: 0, y: 0.04, z: -0.002, rx: 0.0415, rz: 0.043 },
    { x: 0, y: 0.014, z: 0.008, rx: 0.041, rz: 0.056 },
    { x: 0, y: -0.004, z: 0.02, rx: 0.04, rz: 0.068 },
    { x: 0, y: -0.016, z: 0.026, rx: 0.039, rz: 0.074 },
    { x: 0, y: -0.02, z: 0.026, rx: 0.0365, rz: 0.071 },
    { x: 0, y: -0.0215, z: 0.026, rx: 0.003, rz: 0.003 },
  ];
  return createLoftGeometry(stations, 28, (angle, t) => {
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const front = Math.max(0, sin);
    const back = Math.max(0, -sin);
    // Zehenbox vorn im Fußbereich etwas schmaler (natürliche Leistenform),
    // Ferse hinten gerundet, Mittelfuß-Taille leicht eingezogen.
    const footBlend = smoothstep(0.42, 0.9, t);
    const toeTaper = 1 - Math.abs(cos) * 0.14 * front * footBlend;
    const heelCup = 1 + back * back * 0.06 * footBlend * (1 - smoothstep(0.82, 1, t));
    const instep = 1 + front * 0.08 * Math.exp(-Math.pow((t - 0.58) * 6.5, 2));
    const ankleIndent = 1 - Math.abs(cos) * 0.04 * Math.exp(-Math.pow((t - 0.36) * 7, 2));
    return toeTaper * heelCup * instep * ankleIndent;
  });
}

/** Weich umgeschlagener Stiefelkragen am Schaftabschluss. */
export function createBootCuffGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.042, -0.012),
    new THREE.Vector2(0.049, -0.004),
    new THREE.Vector2(0.05, 0.009),
    new THREE.Vector2(0.046, 0.018),
    new THREE.Vector2(0.041, 0.012),
  ];
  const geo = new THREE.LatheGeometry(pts, 28);
  applyArcLengthLatheUvs(geo, pts);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    // Vorn leichte Zungenkerbe, hinten etwas tiefer.
    const r = Math.hypot(x, z) || 1;
    const dip = (z / r) * 0.004;
    pos.setY(i, y + dip);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Konturierte Strickjacken-Knopfleiste entlang der Torso-Wölbung
 * (ersetzt die geraden Kapseln an den Brustkanten).
 */
export function createCardiganPlacketGeometry(
  side: 1 | -1,
): THREE.BufferGeometry {
  const s = side;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(s * 0.044, 0.258, 0.089),
    new THREE.Vector3(s * 0.051, 0.215, 0.114),
    new THREE.Vector3(s * 0.052, 0.158, 0.119),
    new THREE.Vector3(s * 0.051, 0.1, 0.113),
    new THREE.Vector3(s * 0.053, 0.056, 0.112),
  ]);
  const geo = new THREE.TubeGeometry(curve, 24, 0.0125, 10, false);
  taperTube(geo, curve, 0.92, 0.72, 0.65);
  // Oberes Ende liegt frei am Ausschnitt: kappen statt offenes Loch
  // (unteres Ende steckt im Saumbündchen).
  capTubeEnd(geo, curve, 'start');
  orientTubeUvsAlongLength(geo, 3, 1);
  return geo;
}

/** Geraffter Schleifen-Mittelknoten mit Faltenkerbe statt Kugel. */
export function createRibbonKnotGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.014, 18, 14);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = x / 0.014;
    const ny = y / 0.014;
    // Leichte mittige Raffung durch das Band.
    const pinch = 1 - 0.16 * Math.exp(-nx * nx * 6);
    const crease = 1 + 0.08 * Math.sin(ny * 8);
    pos.setXYZ(i, x * 0.84, y * 1.04 * pinch * crease, z * 0.72 * pinch);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Gedrehter Zopfkranz um den Haardutt statt starrer Torus-Ringe. */
export function createHairBunBraidGeometry(
  ringRadius: number,
  tubeRadius: number,
): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const N = 40;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    const wave = Math.sin(a * 6) * 0.0038;
    const zWave = Math.cos(a * 6) * 0.0028;
    pts.push(
      new THREE.Vector3(
        Math.cos(a) * (ringRadius + wave),
        Math.sin(a) * (ringRadius - wave * 0.5),
        zWave,
      ),
    );
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  const geo = new THREE.TubeGeometry(curve, 44, tubeRadius, 9, true);
  orientTubeUvsAlongLength(geo, 5, 1);
  geo.computeVertexNormals();
  return geo;
}

/** Feine Schläfensträhne vor dem Ohr für weichere Haar-Rahmung. */
export function createTempleCurlGeometry(side: 1 | -1): THREE.BufferGeometry {
  const s = side;
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(s * 0.104, 0.172, 0.056),
    new THREE.Vector3(s * 0.116, 0.132, 0.042),
    new THREE.Vector3(s * 0.118, 0.095, 0.036),
    new THREE.Vector3(s * 0.108, 0.068, 0.044),
  ]);
  const geo = new THREE.TubeGeometry(curve, 20, 0.009, 8, false);
  taperTube(geo, curve, 0.25, 0.75, 0.7);
  // Beide Enden liegen frei (oben nicht sicher in der Haarkappe
  // versenkt, unten als Strähnenspitze): kappen statt offene Löcher.
  capTubeEnd(geo, curve, 'start');
  capTubeEnd(geo, curve, 'end');
  orientTubeUvsAlongLength(geo, 1.5, 1);
  return geo;
}

/** Transparente Hornhaut-Linse über der Iris für natürliche Lichtreflexe. */
export function createCorneaDomeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(FACE.irisRadius * 1.12, 24, 16);
  geo.scale(1, 1, 0.44);
  geo.computeVertexNormals();
  return geo;
}

/** Zarte untere Lidkante für warmen Augenabschluss (kein starrer Blick). */
export function createLowerEyelashGeometry(): THREE.BufferGeometry {
  const w = FACE.eyeWidth * 0.45;
  const pts: THREE.Vector3[] = [];
  const N = 6;
  for (let i = 0; i <= N; i++) {
    const u = (i / N) * 2 - 1;
    const arc = 1 - u * u;
    pts.push(
      new THREE.Vector3(
        u * w,
        -FACE.eyeHeight * 0.44 * arc - 0.0008,
        arc * 0.0038 + 0.0012,
      ),
    );
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const geo = new THREE.TubeGeometry(curve, 16, 0.0009, 6, false);
  taperTube(geo, curve, 0.3, 0.3, 0.7);
  return geo;
}

/** Leicht gewölbtes Wangenröte-Patch statt kugelförmiger Wangen-Kapsel. */
export function createCheekBlushGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(0.044, 0.025, 6, 4);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const distSq = (x / 0.022) ** 2 + (y / 0.0125) ** 2;
    pos.setZ(i, -distSq * 0.0022);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Gewölbter Holz-/Hornknopf für die Strickjacke statt Zylinder+Kugel. */
export function createButtonGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.002),
    new THREE.Vector2(0.011, -0.002),
    new THREE.Vector2(0.0112, 0.0018),
    new THREE.Vector2(0.0082, 0.0034),
    new THREE.Vector2(0.004, 0.0026),
    new THREE.Vector2(0.0, 0.0028),
  ];
  const geo = new THREE.LatheGeometry(pts, 18);
  geo.rotateX(Math.PI / 2);
  applyArcLengthLatheUvs(geo, pts);
  geo.computeVertexNormals();
  return geo;
}

/** Handgebackener Keks mit unregelmäßigem Rand für Backgenuss-Animation. */
export function createCookieGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.026, 0.027, 0.011, 20, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const rim = 1 + 0.07 * Math.sin(a * 5 + 0.4) + 0.04 * Math.cos(a * 7);
    const dome = y > 0 ? Math.max(0, 1 - Math.hypot(x, z) / 0.03) * 0.004 : 0;
    pos.setXYZ(i, x * rim, y + dome, z * rim);
  }
  geo.computeVertexNormals();
  return geo;
}
