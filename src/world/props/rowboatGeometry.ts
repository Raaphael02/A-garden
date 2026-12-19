import * as THREE from 'three';
import { clampWaterLevelOffset } from '../waterLevel';

/**
 * rowboatGeometry.ts — echtes kleines Ruderboot statt Box-Rumpf
 * (Paket D, Punkt 10).
 *
 * Der Rumpf wird aus Stationen geloftet: Heckspiegel (Transom),
 * breite Mitte, spitzer Bug mit ansteigendem Steven, geschwungene
 * Dollbord-Linie (Sheer) und V-förmiger Boden. Plankenbänder
 * (Strakes) folgen derselben Stations-Mathematik, damit Planken,
 * Spanten und Dollbord exakt auf der Rumpfform sitzen.
 *
 * Koordinaten: Bug = +Z, Heck = -Z, Wasserlinie = y 0 (die
 * Sitz-Gruppe sitzt auf der Bachoberfläche, siehe
 * worldInteractionCatalog: absoluteY -0.18).
 */

export const ROWBOAT_LENGTH = 2.05;
export const ROWBOAT_BEAM = 0.92;
export const ROWBOAT_DEPTH = 0.42;

/** Sitzbänke (Duchten): Hauptducht mittig, Heckbank, Bugbank. */
export const ROWBOAT_THWARTS = [
  { z: -0.62, width: 0.68, topY: 0.14 },
  { z: 0.02, width: 0.8, topY: 0.16 },
  { z: 0.58, width: 0.62, topY: 0.15 },
] as const;

/** Ruderlänge (Schaft + Blatt), paarweise an den Dollen. */
export const ROWBOAT_OAR_LENGTH = 1.55;

/**
 * Vertäuung als gemeinsame Spezifikation für Katalog, Steg und Seil.
 * Das Boot wird um diese Yaw gedreht; der Stegpfosten steht dagegen
 * im ungedrehten Gruppenraum südlich des Boots. Das Seilende muss
 * deshalb invers transformiert werden. Früher endete ein bootlokal
 * geschätztes Seil frei über dem Wasser statt am Pfosten.
 */
export const ROWBOAT_WATERLINE_BASE_Y = -0.18;
export const ROWBOAT_BOB_AMPLITUDE = 0.025;
export const ROWBOAT_BOB_SPEED = 1.45;
export const ROWBOAT_ROLL_AMPLITUDE = 0.032;
export const ROWBOAT_ROLL_SPEED = 1.1;

export const ROWBOAT_SEAT_YAW = -1.55;
export const ROWBOAT_MOORING_POST = {
  x: -0.45,
  z: 0.85,
  centerY: 0.22,
  height: 1.18,
  attachY: 0.62,
} as const;
export const ROWBOAT_BOW_CLEAT = { x: 0, y: 0.3, z: 0.92 } as const;

export interface RowboatPoint {
  x: number;
  y: number;
  z: number;
}

/** Bootlokaler Punkt in den ungedrehten Gruppenraum transformieren. */
export function transformRowboatLocalToGroup(
  point: RowboatPoint,
): RowboatPoint {
  const cos = Math.cos(ROWBOAT_SEAT_YAW);
  const sin = Math.sin(ROWBOAT_SEAT_YAW);
  return {
    x: cos * point.x + sin * point.z,
    y: point.y,
    z: -sin * point.x + cos * point.z,
  };
}

/** Gruppenpunkt in bootlokale Koordinaten zurücktransformieren. */
export function transformGroupToRowboatLocal(
  point: RowboatPoint,
): RowboatPoint {
  const cos = Math.cos(ROWBOAT_SEAT_YAW);
  const sin = Math.sin(ROWBOAT_SEAT_YAW);
  return {
    x: cos * point.x - sin * point.z,
    y: point.y,
    z: sin * point.x + cos * point.z,
  };
}

/**
 * Seilpunkte vom Bugbeschlag zum Stegpfosten in bootlokalen
 * Koordinaten. Der letzte Punkt trifft nach der Yaw-Transformation
 * exakt den Pfosten; die Zwischenpunkte hängen unter der Sehne,
 * bleiben aber über Wasser und außerhalb des Rumpfs.
 */
export function getRowboatMooringRopePoints(): RowboatPoint[] {
  const start = { ...ROWBOAT_BOW_CLEAT };
  const end = transformGroupToRowboatLocal({
    x: ROWBOAT_MOORING_POST.x,
    y: ROWBOAT_MOORING_POST.attachY,
    z: ROWBOAT_MOORING_POST.z,
  });
  return [0, 0.34, 0.68, 1].map((t) => ({
    x: start.x + (end.x - start.x) * t,
    y:
      start.y +
      (end.y - start.y) * t -
      Math.sin(Math.PI * t) * 0.16,
    z: start.z + (end.z - start.z) * t,
  }));
}

/**
 * UV-Maßstab des Rumpfs (Paket D Texturen): Eine Holz-Texturkachel
 * deckt 1,1 m ab (tileMeters 'wood-oak' in propMaterialSpecs).
 * Vorher war u = t*3 (Kachel = 0,68 m längs) bei v = 0..1 über
 * ~1,1 m Bogenlänge quer — die Maserung war längs um Faktor ~1,6
 * gestreckt. Jetzt sind beide Achsen weltmaßstäblich.
 */
export const ROWBOAT_UV_TILE_METERS = 1.1;
/** Bogenlänge des Rumpfquerschnitts (Dollbord→Kiel→Dollbord), m. */
export const ROWBOAT_SECTION_ARC_METERS = 1.1;

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Halbe Bootsbreite an Station t (0 = Heckspiegel, 1 = Bugspitze).
 * Heck bleibt breit (Transom), Mitte ist am breitesten, Bug läuft
 * spitz zu.
 */
export function rowboatHalfBeamAt(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  const stern = 0.34;
  const mid = ROWBOAT_BEAM / 2;
  if (clamped < 0.45) {
    return stern + (mid - stern) * smoothstep(0, 0.45, clamped);
  }
  const bowT = (clamped - 0.45) / 0.55;
  return mid * Math.pow(1 - Math.pow(bowT, 2.1), 0.62) + 0.012 * bowT * (1 - bowT);
}

/** Dollbord-Höhe (Sheer) an Station t: Heck/Bug höher als die Mitte. */
export function rowboatSheerYAt(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  return 0.2 + 0.05 * Math.pow(Math.abs(clamped - 0.42) / 0.58, 2) + (clamped > 0.85 ? (clamped - 0.85) * 0.35 : 0);
}

/** Kiel-Linie an Station t: steigt zum Bug steil an (Steven). */
export function rowboatKeelYAt(t: number): number {
  const clamped = Math.min(1, Math.max(0, t));
  const base = -0.15 + 0.05 * Math.pow(Math.abs(clamped - 0.4) / 0.6, 2);
  const stemRise = smoothstep(0.78, 1, clamped) * 0.34;
  const sternRise = (1 - smoothstep(0, 0.18, clamped)) * 0.05;
  return base + stemRise + sternRise;
}

/**
 * Punkt auf der Rumpfoberfläche: t = Station (Heck→Bug),
 * s = -1..1 quer (Backbord-Dollbord → Kiel → Steuerbord-Dollbord).
 */
export function rowboatHullPoint(
  t: number,
  s: number,
): { x: number; y: number; z: number } {
  const halfBeam = rowboatHalfBeamAt(t);
  const sheerY = rowboatSheerYAt(t);
  const keelY = rowboatKeelYAt(t);
  const absS = Math.min(1, Math.abs(s));
  // V/U-Querschnitt: flacher Boden, steile Bordwände.
  const y = keelY + (sheerY - keelY) * Math.pow(absS, 2.4);
  return {
    x: s * halfBeam,
    y,
    z: (t - 0.5) * ROWBOAT_LENGTH,
  };
}

const STATIONS = 24;
const SECTION_POINTS = 17;

/** Geschlossene Rumpfschale (außen + innen sichtbar, DoubleSide). */
export function createRowboatHullGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= STATIONS; i++) {
    const t = i / STATIONS;
    for (let j = 0; j < SECTION_POINTS; j++) {
      const s = (j / (SECTION_POINTS - 1)) * 2 - 1;
      const p = rowboatHullPoint(t, s);
      positions.push(p.x, p.y, p.z);
      uvs.push((t * ROWBOAT_LENGTH) / ROWBOAT_UV_TILE_METERS, ((s + 1) / 2) * (ROWBOAT_SECTION_ARC_METERS / ROWBOAT_UV_TILE_METERS));
    }
  }
  for (let i = 0; i < STATIONS; i++) {
    for (let j = 0; j < SECTION_POINTS - 1; j++) {
      const a = i * SECTION_POINTS + j;
      const b = a + SECTION_POINTS;
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Ein Plankenband (Straoke) auf einer Bordwand: s-Band zwischen
 * sInner und sOuter (Beträge 0..1), leicht nach außen versetzt,
 * damit es als aufgesetzte Planke lesbar ist.
 */
export function createRowboatStrakeGeometry(
  side: -1 | 1,
  sInner: number,
  sOuter: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= STATIONS; i++) {
    const t = i / STATIONS;
    for (const sAbs of [sInner, sOuter]) {
      const p = rowboatHullPoint(t, side * sAbs);
      positions.push(p.x + side * 0.006, p.y + 0.002, p.z);
      uvs.push((t * ROWBOAT_LENGTH) / ROWBOAT_UV_TILE_METERS, sAbs * (ROWBOAT_SECTION_ARC_METERS / 2 / ROWBOAT_UV_TILE_METERS));
    }
  }
  for (let i = 0; i < STATIONS; i++) {
    const a = i * 2;
    if (side > 0) {
      indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
    } else {
      indices.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** Heckspiegel: flache Platte, die den Querschnitt bei t=0 schließt. */
export function createRowboatTransomGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const center = rowboatHullPoint(0, 0);
  const centerY = (rowboatSheerYAt(0) + rowboatKeelYAt(0)) / 2;
  positions.push(0, centerY, center.z);
  uvs.push((ROWBOAT_BEAM * 0.37) / ROWBOAT_UV_TILE_METERS, ROWBOAT_DEPTH / 2 / ROWBOAT_UV_TILE_METERS);
  for (let j = 0; j < SECTION_POINTS; j++) {
    const s = (j / (SECTION_POINTS - 1)) * 2 - 1;
    const p = rowboatHullPoint(0, s);
    positions.push(p.x, p.y, p.z);
    uvs.push(((s + 1) / 2) * ((ROWBOAT_BEAM * 0.74) / ROWBOAT_UV_TILE_METERS), ((p.y - rowboatKeelYAt(0)) / ROWBOAT_UV_TILE_METERS));
  }
  // Oberkante des Spiegels schließen (Dollbord-Linie).
  const port = rowboatHullPoint(0, -1);
  const starboard = rowboatHullPoint(0, 1);
  positions.push(port.x, port.y, port.z, starboard.x, starboard.y, starboard.z);
  uvs.push(0, ROWBOAT_DEPTH / ROWBOAT_UV_TILE_METERS, (ROWBOAT_BEAM * 0.74) / ROWBOAT_UV_TILE_METERS, ROWBOAT_DEPTH / ROWBOAT_UV_TILE_METERS);
  for (let j = 0; j < SECTION_POINTS - 1; j++) {
    indices.push(0, j + 2, j + 1);
  }
  const topA = SECTION_POINTS + 1;
  indices.push(0, topA, SECTION_POINTS, 0, 1, topA + 1, 0, topA + 1, topA);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** Dollbord-Leiste entlang der Sheer-Linie einer Seite (Tube-Punkte). */
export function rowboatGunwalePoints(side: -1 | 1): THREE.Vector3[] {
  const points: THREE.Vector3[] = [];
  for (let i = 0; i <= 16; i++) {
    const t = i / 16;
    const p = rowboatHullPoint(t, side);
    points.push(new THREE.Vector3(p.x + side * 0.008, p.y + 0.012, p.z));
  }
  return points;
}

/** Spant-Positionen (Rippen innen) als z-Werte. */
export const ROWBOAT_RIB_Z = [-0.78, -0.42, -0.05, 0.32, 0.66] as const;

/** Stations-t zu einem z-Wert (für Spanten/Sitzbreiten). */
export function rowboatStationAtZ(z: number): number {
  return Math.min(1, Math.max(0, z / ROWBOAT_LENGTH + 0.5));
}

export function getRowboatBobOffset(elapsedSec: number): number {
  return Math.sin(elapsedSec * ROWBOAT_BOB_SPEED) * ROWBOAT_BOB_AMPLITUDE;
}

export function getRowboatRollAngle(elapsedSec: number): number {
  return Math.sin(elapsedSec * ROWBOAT_ROLL_SPEED) * ROWBOAT_ROLL_AMPLITUDE;
}

export function getRowboatWorldY(
  waterLevelOffset: number = 0,
  elapsedSec: number = 0,
): number {
  return (
    ROWBOAT_WATERLINE_BASE_Y +
    clampWaterLevelOffset(waterLevelOffset) +
    getRowboatBobOffset(elapsedSec)
  );
}

export function composeRowboatWorldMatrix(
  target: THREE.Matrix4,
  boatX: number,
  boatZ: number,
  waterLevelOffset: number,
  elapsedSec: number,
  scratchPos: THREE.Vector3,
  scratchQuat: THREE.Quaternion,
  scratchEuler: THREE.Euler,
  scratchScale: THREE.Vector3,
  seatYaw: number = ROWBOAT_SEAT_YAW,
): THREE.Matrix4 {
  scratchPos.set(
    boatX,
    getRowboatWorldY(waterLevelOffset, elapsedSec),
    boatZ,
  );
  scratchEuler.set(0, seatYaw, getRowboatRollAngle(elapsedSec), 'XYZ');
  scratchQuat.setFromEuler(scratchEuler);
  scratchScale.set(1, 1, 1);
  return target.compose(scratchPos, scratchQuat, scratchScale);
}

/**
 * Exaktes Gegenstück zum Fragment-Shader-Cutout auf der Bachoberfläche:
 * Prüft in bootlokalen Koordinaten, ob ein Wasserpunkt innerhalb der
 * offenen Rumpfschale liegt (zwischen Kiel und Dollbord, innerhalb von
 * Heckspiegel und Steven). Wasser außerhalb des Rumpfs sowie unter dem
 * ansteigenden Bug-Kiel bleibt vollständig sichtbar.
 */
export function isPointInsideRowboatHull(point: RowboatPoint): boolean {
  const t = point.z / ROWBOAT_LENGTH + 0.5;
  if (t <= 0.002 || t >= 0.992) return false;
  const hb = rowboatHalfBeamAt(t);
  const sheerY = rowboatSheerYAt(t);
  const keelY = rowboatKeelYAt(t);
  const h = Math.max(0.001, sheerY - keelY);
  if (point.y <= keelY - 0.002 || point.y >= sheerY) return false;
  const normY = Math.min(1, Math.max(0, (point.y - keelY) / h));
  const xHull = normY > 0.0001 ? hb * Math.pow(normY, 1 / 2.4) : 0;
  return Math.abs(point.x) < Math.max(0, xHull - 0.0015);
}
