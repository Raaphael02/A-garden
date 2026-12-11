import * as THREE from 'three';

/**
 * UV-Korrekturen für Kreaturen-Geometrien (Paket E).
 *
 * Ursachen, die hier behoben werden statt sie mit Material-Tricks zu
 * kaschieren:
 * 1. `ExtrudeGeometry`/`ShapeGeometry` liefern UVs in Shape-Koordinaten
 *    (Metern, z. B. 0…0,09). Mit Repeat 2×2 wurde davon nur eine winzige
 *    Ecke der Textur abgetastet – Ohren, Flügel und Schwanzfächer
 *    wirkten dadurch praktisch untexturiert/flach.
 * 2. `LatheGeometry` verteilt v gleichmäßig über die Profilpunkte,
 *    nicht über die Bogenlänge. Bei ungleichmäßig gesetzten Punkten
 *    (Tierkörper, Torso, Rock) wird die Textur in dichten Punktzonen
 *    gestaucht und in sparse Zonen gestreckt.
 * 3. `TubeGeometry` läuft uv.x längs der Kurve (0…1 über die ganze
 *    Länge), uv.y um den Umfang – für längs laufende Strukturen
 *    (Haarsträhnen, Schwänze) muss die Textur gedreht/skaliert werden.
 */

/**
 * Shape-/Extrude-UVs (Meter) in Kachel-Einheiten umrechnen: Eine
 * Texturkachel deckt danach exakt `tileMeters` Meter ab, unabhängig
 * von der Objektgröße. Wrapping muss Repeat sein.
 */
export function normalizeShapeUvs(
  geometry: THREE.BufferGeometry,
  tileMeters: number,
): THREE.BufferGeometry {
  const uv = geometry.attributes.uv as THREE.BufferAttribute | undefined;
  if (!uv || tileMeters <= 0) return geometry;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) / tileMeters, uv.getY(i) / tileMeters);
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * Shape-UVs auf die Bounding-Box normieren (0…1 über die ganze Form).
 * Für Einzelmuster wie das Schmetterlingsflügel-Muster, das über die
 * gesamte Flügelfläche laufen soll statt zu kacheln.
 */
export function normalizeShapeUvsToUnit(
  geometry: THREE.BufferGeometry,
): THREE.BufferGeometry {
  const uv = geometry.attributes.uv as THREE.BufferAttribute | undefined;
  if (!uv || uv.count === 0) return geometry;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    minX = Math.min(minX, uv.getX(i));
    maxX = Math.max(maxX, uv.getX(i));
    minY = Math.min(minY, uv.getY(i));
    maxY = Math.max(maxY, uv.getY(i));
  }
  const spanX = Math.max(1e-6, maxX - minX);
  const spanY = Math.max(1e-6, maxY - minY);
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (uv.getX(i) - minX) / spanX, (uv.getY(i) - minY) / spanY);
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * Lathe-v nach Profil-Bogenlänge statt Punktindex. Muss vor dem
 * Rotieren/Skalieren der Geometrie aufgerufen werden (oder mit dem
 * ursprünglichen Profil), weil v aus den Profilpunkten abgeleitet wird.
 * Die Lathe-Vertexreihenfolge ist (segments+1) × points, v = j/(points-1).
 */
export function applyArcLengthLatheUvs(
  geometry: THREE.BufferGeometry,
  profile: ReadonlyArray<THREE.Vector2>,
): THREE.BufferGeometry {
  const uv = geometry.attributes.uv as THREE.BufferAttribute | undefined;
  if (!uv || profile.length < 2) return geometry;
  const cumulative: number[] = [0];
  for (let i = 1; i < profile.length; i++) {
    cumulative.push(
      cumulative[i - 1] + profile[i].distanceTo(profile[i - 1]),
    );
  }
  const total = cumulative[cumulative.length - 1] || 1;
  const arcV = cumulative.map((d) => d / total);
  for (let i = 0; i < uv.count; i++) {
    const vIndex = Math.round(uv.getY(i) * (profile.length - 1));
    const clamped = Math.min(profile.length - 1, Math.max(0, vIndex));
    uv.setY(i, arcV[clamped]);
  }
  uv.needsUpdate = true;
  return geometry;
}

/** UVs gleichmäßig skalieren (z. B. Tube-Länge auf Kachelmaß bringen). */
export function scaleUvs(
  geometry: THREE.BufferGeometry,
  scaleX: number,
  scaleY: number,
): THREE.BufferGeometry {
  const uv = geometry.attributes.uv as THREE.BufferAttribute | undefined;
  if (!uv) return geometry;
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, uv.getX(i) * scaleX, uv.getY(i) * scaleY);
  }
  uv.needsUpdate = true;
  return geometry;
}

/**
 * Tube-UVs so drehen/skalieren, dass eine längs (v) laufende Textur
 * (Haar, Fell, Keratin) entlang der Kurve läuft: Tube-uv.x ist die
 * Länge, uv.y der Umfang; Texturen erwarten Strähnen entlang v.
 * Ergebnis: u = Umfang × umfangsKacheln, v = Länge × längsKacheln.
 */
export function orientTubeUvsAlongLength(
  geometry: THREE.BufferGeometry,
  lengthTiles: number,
  circumferenceTiles = 1,
): THREE.BufferGeometry {
  const uv = geometry.attributes.uv as THREE.BufferAttribute | undefined;
  if (!uv) return geometry;
  for (let i = 0; i < uv.count; i++) {
    const along = uv.getX(i);
    const around = uv.getY(i);
    uv.setXY(i, around * circumferenceTiles, along * lengthTiles);
  }
  uv.needsUpdate = true;
  return geometry;
}
