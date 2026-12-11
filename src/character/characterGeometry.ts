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
    // Kiefer verjüngt sich nach unten, Kinn leicht vor.
    if (ny < -0.12) {
      const k = Math.min(1, (-ny - 0.12) / 0.88);
      x *= 1 - k * 0.36;
      z = z * (1 - k * 0.16) + k * k * 0.014;
    }
    // Wangenknochen sanft betont.
    const cheek = Math.exp(-Math.pow((ny + 0.08) * 3.4, 2));
    x *= 1 + cheek * 0.03;
    // Stirn leicht abgeflacht, Augenpartie minimal zurückgenommen,
    // damit Augen/Brauen nicht auf einer Kugeloberfläche „kleben“.
    if (nz > 0) {
      const browBand = Math.exp(-Math.pow((ny - 0.34) * 4.5, 2));
      z -= browBand * 0.004 * nz;
      const eyeBand = Math.exp(-Math.pow((ny - 0.02) * 5.0, 2));
      z -= eyeBand * 0.005 * nz;
      if (ny > 0.5) z *= 0.965;
    }
    // Hinterkopf etwas voller als das Gesicht.
    if (nz < 0) z *= 1.04;
    pos.setXYZ(i, x * 0.94, y * 1.045, z * 0.985);
  }
  geo.computeVertexNormals();
  return geo;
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
    // Unterkante hinten/seitlich etwas verlängern (Haar fällt über
    // den Nacken), statt als Kugel abrupt zu enden.
    const backWeight = smoothstep(0.1, -0.8, nz) * smoothstep(-0.1, -0.9, ny);
    y -= backWeight * 0.03;
    // Strähnen-Wellen entlang der Fallrichtung.
    const az = Math.atan2(z, x);
    const wave = 1 + 0.014 * Math.sin(az * 16 + ny * 5.0) * (1 - faceWeight);
    pos.setXYZ(i, x * 1.01 * wave, y * 1.03, z * 1.05 * wave);
  }
  geo.computeVertexNormals();
  return geo;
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
    if (r > 0.01) {
      const nz = z / r;
      // Brust sanft nach vorn, Rücken flacher, Schulterblattbereich.
      const bust = Math.exp(-Math.pow((y - 0.085) * 9, 2));
      if (nz > 0) z += bust * 0.016 * nz * nz;
      const back = Math.exp(-Math.pow((y - 0.13) * 8, 2));
      if (nz < 0) z += back * 0.006 * nz;
    }
    pos.setXYZ(i, x * 1.05, y * 0.94, z * 0.86);
  }
  geo.computeVertexNormals();
  return geo;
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
  const segs = 14;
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
    const fold =
      1 +
      foldAmp * t * t * Math.sin(az * foldCount + t * 1.6) +
      foldAmp * 0.45 * t * Math.sin(az * (foldCount * 2 + 1) - t * 2.2);
    const hemWave =
      Math.sin(az * foldCount + 1.6) * 0.006 * Math.pow(t, 6);
    pos.setXYZ(i, x * fold, y + hemWave, z * fold);
  }
  geo.computeVertexNormals();
  return geo;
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
  return geo;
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
  return geo;
}

/** Finger als verjüngtes Profil mit gerundeter Kuppe, -Y ab Ursprung. */
export function createFingerGeometry(
  length: number,
  radius: number,
): THREE.BufferGeometry {
  return createTaperedLimbGeometry(
    length,
    radius,
    radius * 0.92,
    radius * 0.72,
    0.92,
  );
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
    pos.setY(i, y + toeLift - heelDrop);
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
  const geo = new THREE.TubeGeometry(curve, 16, 0.0042, 7, false);
  taperTube(geo, curve, 0.45);
  orientTubeUvsAlongLength(geo, 1, 1);
  return geo;
}

/**
 * Haarsträhne als verjüngte Tube entlang einer Wellenkurve
 * (früher konstante Röhre mit stumpfen offenen Enden).
 * Koordinaten relativ zum Kopfgruppen-Ursprung.
 */
export function createHairStrandGeometry(side: 1 | -1): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(side * 0.098, 0.215, 0.055),
    new THREE.Vector3(side * 0.132, 0.13, 0.05),
    new THREE.Vector3(side * 0.126, 0.045, 0.038),
    new THREE.Vector3(side * 0.13, -0.03, 0.026),
    new THREE.Vector3(side * 0.118, -0.095, 0.016),
  ]);
  const geo = new THREE.TubeGeometry(curve, 28, 0.0165, 9, false);
  taperTube(geo, curve, 0.28);
  // Haartextur-Strähnen laufen entlang v = Strähnenlänge (~0,32 m).
  orientTubeUvsAlongLength(geo, 2, 1);
  return geo;
}

/** Tube zum Ende hin verjüngen (uv.x läuft entlang der Kurve). */
function taperTube(
  geo: THREE.TubeGeometry,
  curve: THREE.Curve<THREE.Vector3>,
  endScale: number,
): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const center = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const t = uv.getX(i);
    curve.getPointAt(Math.min(1, Math.max(0, t)), center);
    const s = THREE.MathUtils.lerp(1, endScale, Math.pow(t, 1.4));
    pos.setXYZ(
      i,
      center.x + (pos.getX(i) - center.x) * s,
      center.y + (pos.getY(i) - center.y) * s,
      center.z + (pos.getZ(i) - center.z) * s,
    );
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
  const geo = new THREE.LatheGeometry(pts, 48);
  applyArcLengthLatheUvs(geo, pts);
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
      pos.setY(i, pos.getY(i) + wave);
    }
  }
  geo.computeVertexNormals();
  return geo;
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
  const geo = new THREE.LatheGeometry(pts, 40);
  applyArcLengthLatheUvs(geo, pts);
  geo.computeVertexNormals();
  return geo;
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
    const x = Math.sin(a) * 0.152;
    const z = Math.cos(a) * 0.133;
    const y = 0.155 + Math.sin(a) * -0.085 + Math.cos(a) * 0.012;
    pts.push(new THREE.Vector3(x, y, z));
  }
  const curve = new THREE.CatmullRomCurve3(pts, true);
  const geo = new THREE.TubeGeometry(curve, 64, 0.0115, 8, true);
  // Lederkachel ~0,14 m, Riemenlänge ~0,95 m -> 7 Kacheln längs.
  orientTubeUvsAlongLength(geo, 7, 1);
  geo.computeVertexNormals();
  return geo;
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
