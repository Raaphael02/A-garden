import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  getProceduralTextureSet,
  type ProceduralSurfaceKind,
} from './proceduralTextures';
import {
  applyBoxProjectedUvs,
  ROCK_TILE_METERS,
} from './vegetationMaterials';

/**
 * Paket B: vollständiges Stein-/Fels-System.
 *
 * Vorher teilten sich alle Felsen dieselbe Ellipsoid-Silhouette
 * (1.08/0.76/0.94) mit Sinus-Wölbung und glatten Normalen; Seeds
 * änderten nur die Phase, Instanzen wiederholten ein einziges Modell,
 * und die Moos-Vertexfarben wurden von den meisten Materialien
 * (ohne `vertexColors`) ignoriert.
 *
 * Jetzt: deterministische Archetypen (Block, Platte, Kuppel, Scherbe,
 * Zahn/Spitze, Flussgeröll) mit eigenen Proportionen, Bruchflächen
 * (Ebenen-Schnitte), Rissfurchen, Abplatzungen, Schichtstufen je
 * Gesteinsart, 3D-Value-Noise statt Sinus-Produkten, Crease-Normalen
 * (scharfe Bruchkanten, runde Verwitterung) und Vertexfarben für
 * Moos (oben/Nordseite), Flechten, Erd-/Feuchtzone am Fuß und helle
 * frische Bruchflächen.
 *
 * Maßvertrag (damit Platzierungen/Collider gültig bleiben):
 * - Fels: maxY <= 0.78·radius, minY >= -0.62·radius,
 *   max. Horizontalradius <= 1.14·radius.
 * - Kiesel: maxY <= 0.60·radius, minY >= -0.55·radius,
 *   max. Horizontalradius <= 1.18·radius.
 * - Trittstein (Fluss): Krone bei y≈0, Fuß bei y=-1, Radius <= 1.15.
 *
 * Die Bounds sind Obergrenzen, keine Zielwerte: Früher wurde jede
 * Geometrie exakt auf maxY = 0.78·r und Horizontalradius = 1.14·r
 * normiert – Platte und Zahn waren dadurch exakt gleich hoch und
 * gleich breit, die Archetyp-Proportionen (sy 0.4–1.55) wurden von
 * der Normalisierung wieder eingeebnet. Jetzt bekommt jeder
 * Archetyp sein eigenes Höhen-/Breitenziel innerhalb des Vertrags
 * (`rockArchetypeBounds`), Collider bleiben gültig, weil sie mit
 * den Obergrenzen rechnen.
 */

export type RockKind =
  | 'granite'
  | 'sandstone'
  | 'slate'
  | 'limestone'
  | 'river'
  | 'basalt';

export type RockArchetype =
  | 'blocky'
  | 'slab'
  | 'dome'
  | 'shard'
  | 'tooth'
  | 'rounded'
  /** Gespaltener Block: tiefe Kluft teilt die Krone in zwei Loben. */
  | 'split'
  /** Keil: eine Steilseite, eine flache Rampe, geneigte Krone. */
  | 'wedge';

export const ROCK_MAX_Y_FACTOR = 0.78;
export const ROCK_MIN_Y_FACTOR = -0.62;
export const ROCK_HORIZONTAL_FACTOR = 1.14;
export const PEBBLE_MAX_Y_FACTOR = 0.6;
export const PEBBLE_MIN_Y_FACTOR = -0.55;
export const PEBBLE_HORIZONTAL_FACTOR = 1.18;

/** Gesteinsart je Welt (geologisch plausibel, farblich abgestimmt). */
export const ROCK_KIND_BY_AREA: Record<string, RockKind> = {
  // Findlinge (glaziale Granitblöcke) auf der Wiese
  'first-meadow': 'granite',
  // Warmer, geschichteter Sandstein im Erinnerungswald
  'memory-forest': 'sandstone',
  // Heller Kalkstein am Abendfeld
  'evening-field': 'limestone',
  treehouse: 'granite',
  // Blau-grauer Schiefer im Sternengarten
  'star-garden': 'slate',
  greenhouse: 'limestone',
  // Feuchter, moosiger Kalkstein an der Quelle
  'secret-grove': 'limestone',
  'sunlit-glade': 'granite',
  // Schiefer + Flussgeröll am Flüsterbach/Wasserfall
  'whispering-brook': 'slate',
};

export function rockKindForArea(areaId: string | undefined): RockKind {
  return (areaId && ROCK_KIND_BY_AREA[areaId]) || 'granite';
}

interface RockKindParams {
  texture: ProceduralSurfaceKind;
  /** Stärke der Noise-Verwitterung. */
  displacement: number;
  /** Anzahl/Stärke der Bruchflächen-Schnitte. */
  fractures: number;
  fractureStrength: number;
  /** Schichtstufen (Sandstein/Schiefer stark, Granit keine). */
  strata: number;
  strataBands: number;
  /** Moos-/Flechtenanteil 0..1. */
  moss: number;
  lichen: number;
  /** Crease-Winkel in Grad: kleiner = schärfere Kanten. */
  creaseAngle: number;
  /** Farb-Multiplikator (wird mit Material-/Instanzfarbe verrechnet). */
  tint: [number, number, number];
  roughness: number;
  archetypes: RockArchetype[];
}

export const ROCK_KIND_PARAMS: Record<RockKind, RockKindParams> = {
  granite: {
    texture: 'granite',
    displacement: 0.13,
    fractures: 3,
    fractureStrength: 0.75,
    strata: 0.15,
    strataBands: 3,
    moss: 0.55,
    lichen: 0.7,
    creaseAngle: 46,
    tint: [0.98, 0.97, 0.96],
    roughness: 0.92,
    archetypes: ['blocky', 'dome', 'shard', 'split', 'tooth', 'wedge'],
  },
  sandstone: {
    texture: 'sandstone',
    displacement: 0.1,
    fractures: 2,
    fractureStrength: 0.6,
    strata: 0.85,
    strataBands: 6,
    moss: 0.8,
    lichen: 0.35,
    creaseAngle: 52,
    tint: [1.04, 0.99, 0.9],
    roughness: 0.95,
    archetypes: ['slab', 'blocky', 'dome', 'wedge', 'shard', 'split'],
  },
  slate: {
    texture: 'slate',
    displacement: 0.08,
    fractures: 4,
    fractureStrength: 0.9,
    strata: 1,
    strataBands: 10,
    moss: 0.6,
    lichen: 0.3,
    creaseAngle: 38,
    tint: [0.9, 0.96, 1.04],
    roughness: 0.88,
    archetypes: ['shard', 'slab', 'tooth', 'wedge', 'shard', 'split'],
  },
  limestone: {
    texture: 'limestone',
    displacement: 0.16,
    fractures: 2,
    fractureStrength: 0.5,
    strata: 0.4,
    strataBands: 4,
    moss: 0.9,
    lichen: 0.55,
    creaseAngle: 56,
    tint: [1.05, 1.03, 0.97],
    roughness: 0.94,
    archetypes: ['dome', 'blocky', 'rounded', 'slab', 'split', 'wedge'],
  },
  river: {
    texture: 'stone',
    displacement: 0.07,
    fractures: 0,
    fractureStrength: 0,
    strata: 0.1,
    strataBands: 3,
    moss: 0.45,
    lichen: 0.2,
    creaseAngle: 72,
    tint: [0.94, 0.98, 0.97],
    roughness: 0.78,
    archetypes: ['rounded', 'dome', 'rounded', 'slab'],
  },
  basalt: {
    texture: 'slate',
    displacement: 0.06,
    fractures: 5,
    fractureStrength: 0.95,
    strata: 0.3,
    strataBands: 5,
    moss: 0.35,
    lichen: 0.25,
    creaseAngle: 34,
    tint: [0.82, 0.86, 0.9],
    roughness: 0.9,
    archetypes: ['tooth', 'blocky', 'shard', 'wedge', 'split'],
  },
};

function seededRandom(seed: number): () => number {
  let state = (Math.floor(Math.abs(seed) * 1000) + 0x9e3779b9) >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

/** Deterministisches 3D-Value-Noise (keine Sinus-Wiederholungen). */
function hash3(x: number, y: number, z: number, seed: number): number {
  let h = seed >>> 0;
  h = Math.imul(h ^ Math.imul(x | 0, 374761393), 668265263);
  h = Math.imul(h ^ Math.imul(y | 0, 2246822519), 3266489917);
  h = Math.imul(h ^ Math.imul(z | 0, 3266489917), 668265263);
  h ^= h >>> 13;
  h = Math.imul(h, 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

function valueNoise3(
  x: number,
  y: number,
  z: number,
  seed: number,
): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = x - xi;
  const yf = y - yi;
  const zf = z - zi;
  const sx = xf * xf * (3 - 2 * xf);
  const sy = yf * yf * (3 - 2 * yf);
  const sz = zf * zf * (3 - 2 * zf);
  const lerp = THREE.MathUtils.lerp;
  return lerp(
    lerp(
      lerp(hash3(xi, yi, zi, seed), hash3(xi + 1, yi, zi, seed), sx),
      lerp(hash3(xi, yi + 1, zi, seed), hash3(xi + 1, yi + 1, zi, seed), sx),
      sy,
    ),
    lerp(
      lerp(hash3(xi, yi, zi + 1, seed), hash3(xi + 1, yi, zi + 1, seed), sx),
      lerp(
        hash3(xi, yi + 1, zi + 1, seed),
        hash3(xi + 1, yi + 1, zi + 1, seed),
        sx,
      ),
      sy,
    ),
    sz,
  );
}

function fbm3(x: number, y: number, z: number, seed: number): number {
  return (
    valueNoise3(x, y, z, seed) * 0.55 +
    valueNoise3(x * 2.13 + 5.2, y * 2.13 + 1.3, z * 2.13 + 2.8, seed + 7) *
      0.3 +
    valueNoise3(x * 4.31 + 9.1, y * 4.31 + 3.7, z * 4.31 + 6.4, seed + 13) *
      0.15
  );
}

function smoothstep01(t: number): number {
  const c = THREE.MathUtils.clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Crease-Normalen: Flächennormalen werden nur über Kanten gemittelt,
 * deren Winkel unter `creaseAngleDeg` liegt. Bruchflächen behalten
 * scharfe Kanten, verwitterte Rundungen bleiben glatt.
 */
export function creaseVertexNormals(
  geometry: THREE.BufferGeometry,
  creaseAngleDeg: number,
): THREE.BufferGeometry {
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  const index = geometry.index;
  const triCount = index ? index.count / 3 : pos.count / 3;
  const faceNormals = new Float32Array(triCount * 3);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const keyOf = (i: number) =>
    `${Math.round(pos.getX(i) * 1e5)},${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
  const byPosition = new Map<string, number[]>();
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    cb.subVectors(c, b);
    ab.subVectors(a, b);
    cb.cross(ab);
    const len = cb.length() || 1;
    faceNormals[t * 3] = cb.x / len;
    faceNormals[t * 3 + 1] = cb.y / len;
    faceNormals[t * 3 + 2] = cb.z / len;
    for (const i of [i0, i1, i2]) {
      const key = keyOf(i);
      const list = byPosition.get(key);
      if (list) list.push(t);
      else byPosition.set(key, [t]);
    }
  }
  const cosLimit = Math.cos(THREE.MathUtils.degToRad(creaseAngleDeg));
  const normals = new Float32Array(pos.count * 3);
  for (let t = 0; t < triCount; t++) {
    const fx = faceNormals[t * 3];
    const fy = faceNormals[t * 3 + 1];
    const fz = faceNormals[t * 3 + 2];
    const indices = index
      ? [index.getX(t * 3), index.getX(t * 3 + 1), index.getX(t * 3 + 2)]
      : [t * 3, t * 3 + 1, t * 3 + 2];
    for (const i of indices) {
      let sx = 0;
      let sy = 0;
      let sz = 0;
      for (const other of byPosition.get(keyOf(i)) ?? [t]) {
        const ox = faceNormals[other * 3];
        const oy = faceNormals[other * 3 + 1];
        const oz = faceNormals[other * 3 + 2];
        if (fx * ox + fy * oy + fz * oz >= cosLimit) {
          sx += ox;
          sy += oy;
          sz += oz;
        }
      }
      const len = Math.hypot(sx, sy, sz) || 1;
      normals[i * 3] = sx / len;
      normals[i * 3 + 1] = sy / len;
      normals[i * 3 + 2] = sz / len;
    }
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return geometry;
}

export interface RockGeometryOptions {
  kind?: RockKind;
  archetype?: RockArchetype;
  /** 0..1, überschreibt den Moosanteil der Gesteinsart. */
  mossAmount?: number;
  /** Feucht-/Wasserlinie am Fuß (dunkler, glatter Eindruck). */
  wetBase?: boolean;
}

interface ArchetypeShape {
  sx: number;
  sy: number;
  sz: number;
  /** Verjüngung zur Spitze (Zahn/Scherbe). */
  taper: number;
  /** Scherung: Spitze seitlich versetzt. */
  shearX: number;
  shearZ: number;
  /** Abflachung der Krone. */
  crownFlat: number;
  /** Geneigte Krone (Keil): Höhenversatz pro lokalem x, -0.45..0.45. */
  crownSlope: number;
  /** Klufttiefe (split): 0 = keine, sonst 0.16..0.3. */
  cleftDepth: number;
}

function archetypeShape(
  archetype: RockArchetype,
  rand: () => number,
): ArchetypeShape {
  const r = (lo: number, hi: number) => lo + rand() * (hi - lo);
  switch (archetype) {
    case 'slab':
      return { sx: r(1.25, 1.55), sy: r(0.4, 0.58), sz: r(0.85, 1.1), taper: 0.08, shearX: r(-0.08, 0.08), shearZ: r(-0.06, 0.06), crownFlat: 0.55, crownSlope: 0, cleftDepth: 0 };
    case 'tooth':
      return { sx: r(0.6, 0.8), sy: r(1.2, 1.55), sz: r(0.6, 0.85), taper: r(0.38, 0.55), shearX: r(-0.22, 0.22), shearZ: r(-0.16, 0.16), crownFlat: 0, crownSlope: 0, cleftDepth: 0 };
    case 'shard':
      return { sx: r(1.05, 1.3), sy: r(0.75, 1.0), sz: r(0.55, 0.75), taper: r(0.15, 0.3), shearX: r(-0.18, 0.18), shearZ: r(-0.1, 0.1), crownFlat: 0.15, crownSlope: 0, cleftDepth: 0 };
    case 'dome':
      return { sx: r(1.05, 1.25), sy: r(0.6, 0.78), sz: r(0.95, 1.12), taper: 0.05, shearX: r(-0.06, 0.06), shearZ: r(-0.06, 0.06), crownFlat: 0.25, crownSlope: 0, cleftDepth: 0 };
    case 'rounded':
      return { sx: r(1.0, 1.2), sy: r(0.66, 0.82), sz: r(0.88, 1.05), taper: 0.03, shearX: r(-0.05, 0.05), shearZ: r(-0.05, 0.05), crownFlat: 0.2, crownSlope: 0, cleftDepth: 0 };
    case 'split':
      return { sx: r(1.0, 1.22), sy: r(0.78, 1.0), sz: r(0.85, 1.05), taper: r(0.05, 0.15), shearX: r(-0.07, 0.07), shearZ: r(-0.06, 0.06), crownFlat: r(0.1, 0.3), crownSlope: r(-0.08, 0.08), cleftDepth: r(0.17, 0.3) };
    case 'wedge':
      return { sx: r(1.1, 1.35), sy: r(0.72, 0.95), sz: r(0.8, 1.0), taper: r(0.1, 0.24), shearX: r(-0.16, 0.16), shearZ: r(-0.08, 0.08), crownFlat: r(0.05, 0.2), crownSlope: (rand() > 0.5 ? 1 : -1) * r(0.24, 0.42), cleftDepth: 0 };
    case 'blocky':
    default:
      return { sx: r(0.92, 1.18), sy: r(0.72, 0.98), sz: r(0.82, 1.05), taper: r(0.05, 0.18), shearX: r(-0.1, 0.1), shearZ: r(-0.08, 0.08), crownFlat: r(0.2, 0.45), crownSlope: r(-0.1, 0.1), cleftDepth: 0 };
  }
}

export function resolveRockArchetype(
  seed: number,
  kind: RockKind = 'granite',
): RockArchetype {
  const rand = seededRandom(seed * 31 + kind.length * 101);
  const list = ROCK_KIND_PARAMS[kind].archetypes;
  return list[Math.floor(rand() * list.length) % list.length];
}

export interface RockArchetypeBounds {
  /** Ziel-Kronenhöhe als Faktor von radius (<= Vertragsobergrenze). */
  maxYFactor: number;
  /** Ziel-Fußtiefe als Faktor von radius (negativ, >= Vertragsgrenze). */
  minYFactor: number;
  /** Ziel-Horizontalradius als Faktor von radius (<= Obergrenze). */
  horizontalFactor: number;
}

/**
 * Höhen-/Breitenziel je Archetyp (deterministisch je Seed).
 * Platten bleiben flach und breit, Zähne hoch und schmal, Kuppeln
 * mittel – statt dass die Normalisierung alle auf dieselben
 * Außenmaße zwingt. Alle Werte bleiben innerhalb des Maßvertrags,
 * damit Platzierungen und Collider (Obergrenzen) gültig bleiben.
 */
export function rockArchetypeBounds(
  archetype: RockArchetype,
  seed: number,
  pebble = false,
): RockArchetypeBounds {
  const rand = seededRandom(seed * 53 + archetype.length * 977 + (pebble ? 31 : 7));
  const r = (lo: number, hi: number) => lo + rand() * (hi - lo);
  if (pebble) {
    switch (archetype) {
      case 'slab':
        return { maxYFactor: r(0.34, 0.44), minYFactor: r(-0.5, -0.4), horizontalFactor: r(1.08, 1.18) };
      case 'dome':
        return { maxYFactor: r(0.48, 0.58), minYFactor: r(-0.55, -0.46), horizontalFactor: r(0.98, 1.1) };
      default:
        return { maxYFactor: r(0.42, 0.56), minYFactor: r(-0.55, -0.44), horizontalFactor: r(1.0, 1.16) };
    }
  }
  switch (archetype) {
    case 'slab':
      return { maxYFactor: r(0.4, 0.52), minYFactor: r(-0.52, -0.42), horizontalFactor: r(1.04, 1.14) };
    case 'tooth':
      return { maxYFactor: r(0.7, 0.78), minYFactor: r(-0.62, -0.52), horizontalFactor: r(0.82, 0.95) };
    case 'shard':
      return { maxYFactor: r(0.58, 0.72), minYFactor: r(-0.58, -0.48), horizontalFactor: r(0.95, 1.08) };
    case 'dome':
      return { maxYFactor: r(0.54, 0.66), minYFactor: r(-0.6, -0.5), horizontalFactor: r(1.0, 1.12) };
    case 'rounded':
      return { maxYFactor: r(0.56, 0.68), minYFactor: r(-0.6, -0.5), horizontalFactor: r(0.98, 1.1) };
    case 'split':
      return { maxYFactor: r(0.62, 0.74), minYFactor: r(-0.62, -0.52), horizontalFactor: r(1.0, 1.12) };
    case 'wedge':
      return { maxYFactor: r(0.58, 0.72), minYFactor: r(-0.58, -0.48), horizontalFactor: r(1.02, 1.14) };
    case 'blocky':
    default:
      return { maxYFactor: r(0.6, 0.74), minYFactor: r(-0.62, -0.52), horizontalFactor: r(0.98, 1.12) };
  }
}

function clampDetail(detail: number): number {
  return THREE.MathUtils.clamp(Math.round(detail), 0, 4);
}

interface ShapedRock {
  geometry: THREE.BufferGeometry;
  archetype: RockArchetype;
}

function shapeRock(
  seed: number,
  radius: number,
  detail: number,
  options: RockGeometryOptions,
  pebble: boolean,
): ShapedRock {
  const kind = options.kind ?? (pebble ? 'river' : 'granite');
  const params = ROCK_KIND_PARAMS[kind];
  const rand = seededRandom(seed * 17 + radius * 131 + (pebble ? 7 : 3));
  const archetype =
    options.archetype ??
    (pebble
      ? (['rounded', 'dome', 'slab', 'rounded'] as RockArchetype[])[
          Math.floor(rand() * 4) % 4
        ]
      : resolveRockArchetype(seed, kind));
  const shape = archetypeShape(archetype, rand);
  if (pebble) {
    // Geröll bleibt flach-rund, aber mit eigener Silhouette je Seed.
    shape.sy = Math.min(shape.sy, 0.72);
    shape.taper *= 0.3;
  }
  const noiseSeed = Math.floor(rand() * 1e9);
  const offset = [rand() * 40, rand() * 40, rand() * 40];

  // Bruchflächen: Ebenen, die Kappen abschneiden (Abplatzungen).
  const fracturePlanes: Array<{ n: THREE.Vector3; d: number }> = [];
  const fractureCount = pebble ? 0 : params.fractures;
  for (let i = 0; i < fractureCount; i++) {
    const theta = rand() * Math.PI * 2;
    const ny = rand() * 1.1 - 0.25; // eher Seiten-/Kronenflächen
    const horiz = Math.sqrt(Math.max(0, 1 - ny * ny));
    fracturePlanes.push({
      n: new THREE.Vector3(Math.cos(theta) * horiz, ny, Math.sin(theta) * horiz),
      d: 0.52 + rand() * 0.38,
    });
  }
  // Rissfurchen: Ebenen durchs Zentrum, Vertiefung entlang der Linie.
  const cracks: Array<{ n: THREE.Vector3; width: number; depth: number }> = [];
  const crackCount = pebble ? 1 : 2 + Math.floor(rand() * 3);
  for (let i = 0; i < crackCount; i++) {
    const theta = rand() * Math.PI * 2;
    const ny = rand() * 0.9 - 0.45;
    const horiz = Math.sqrt(Math.max(0, 1 - ny * ny));
    cracks.push({
      n: new THREE.Vector3(Math.cos(theta) * horiz, ny, Math.sin(theta) * horiz),
      width: 0.035 + rand() * 0.05,
      depth: (pebble ? 0.02 : 0.05) + rand() * 0.05,
    });
  }
  // Abplatzungs-Dellen (kleine konkave Narben).
  const chips: Array<{ dir: THREE.Vector3; cos: number; depth: number }> = [];
  const chipCount = pebble ? 2 : 3 + Math.floor(rand() * 4);
  for (let i = 0; i < chipCount; i++) {
    const theta = rand() * Math.PI * 2;
    const ny = rand() * 1.3 - 0.3;
    const horiz = Math.sqrt(Math.max(0, 1 - Math.min(1, ny * ny)));
    chips.push({
      dir: new THREE.Vector3(Math.cos(theta) * horiz, ny, Math.sin(theta) * horiz).normalize(),
      cos: Math.cos(0.22 + rand() * 0.3),
      depth: 0.04 + rand() * 0.07,
    });
  }

  const cleftOffset = (rand() - 0.5) * 0.36;
  const geo = new THREE.IcosahedronGeometry(1, clampDetail(detail));
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const fractureFactor = new Float32Array(pos.count);
  const crackFactor = new Float32Array(pos.count);
  const dir = new THREE.Vector3();
  const p = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    dir.fromBufferAttribute(pos, i).normalize();
    // Verwitterung: mehrskaliges Noise, unten ruhiger (eingebettet).
    const weather =
      (fbm3(
        dir.x * 1.9 + offset[0],
        dir.y * 1.9 + offset[1],
        dir.z * 1.9 + offset[2],
        noiseSeed,
      ) -
        0.5) *
      2;
    const fine =
      (fbm3(dir.x * 5.5 + offset[1], dir.y * 5.5, dir.z * 5.5 + offset[0], noiseSeed + 31) - 0.5) * 2;
    let disp =
      1 +
      weather * params.displacement * (pebble ? 0.7 : 1) +
      fine * params.displacement * 0.35;
    // Schichtstufen: quantisierte Bänder mit weicher Kante.
    if (params.strata > 0.05) {
      const bandPos = (dir.y * 0.5 + 0.5) * params.strataBands +
        weather * 0.35;
      const band = Math.floor(bandPos);
      const bandFrac = bandPos - band;
      const step = smoothstep01((bandFrac - 0.72) / 0.28);
      const bandLevel = hash3(band, noiseSeed % 997, 3, noiseSeed) - 0.5;
      disp += params.strata * 0.045 * (bandLevel + step * 0.6 - 0.3);
    }
    p.copy(dir).multiplyScalar(disp);

    // Bruchflächen-Schnitte. Die erste Ebene schneidet fast voll
    // (echte ebene Bruchfläche mit scharfer Kante), die übrigen
    // graduell (ältere, verwitterte Abplatzungen). Vorher schnitten
    // alle nur zu 50–90 %, die "Bruchfläche" blieb eine gestauchte
    // Wölbung ohne Kante.
    let fracture = 0;
    for (let fi = 0; fi < fracturePlanes.length; fi++) {
      const plane = fracturePlanes[fi];
      const dist = p.dot(plane.n);
      if (dist > plane.d) {
        const strength =
          fi === 0
            ? Math.min(1, params.fractureStrength + 0.28)
            : params.fractureStrength * (fi === 1 ? 1 : 0.8);
        const cut = (dist - plane.d) * strength;
        p.addScaledVector(plane.n, -cut);
        fracture = Math.max(fracture, Math.min(1, cut * 4));
      }
    }
    fractureFactor[i] = fracture;

    // Kluft (split): tiefe Furche durch die Krone, teilt den Block
    // in zwei Loben. Ebene senkrecht zur lokalen x-Achse mit
    // Seed-Versatz, nur oberhalb der Mitte wirksam.
    if (shape.cleftDepth > 0) {
      const cleftDist = Math.abs(p.x - cleftOffset);
      const groove = Math.exp(-(cleftDist * cleftDist) / (0.16 * 0.16));
      const upper = smoothstep01((dir.y + 0.15) / 0.75);
      const amount = groove * upper;
      if (amount > 0.01) {
        p.y -= shape.cleftDepth * amount;
        p.x += Math.sign(p.x - cleftOffset || 1) * shape.cleftDepth * 0.22 * amount;
        crackFactor[i] = Math.max(crackFactor[i], amount * 0.9);
      }
    }

    // Risse: Furche nur, wo das Noise den Riss nicht unterbricht.
    let crack = 0;
    for (const c of cracks) {
      const dist = Math.abs(p.dot(c.n));
      const groove = Math.exp(-(dist * dist) / (c.width * c.width));
      const continuity = smoothstep01(
        (fbm3(p.x * 3 + offset[2], p.y * 3, p.z * 3, noiseSeed + 57) - 0.32) /
          0.3,
      );
      const upperMask = smoothstep01((dir.y + 0.55) / 0.9);
      const amount = groove * continuity * upperMask;
      if (amount > 0.01) {
        p.addScaledVector(dir, -c.depth * amount);
        crack = Math.max(crack, amount);
      }
    }
    crackFactor[i] = Math.max(crackFactor[i], crack);

    // Abplatzungen.
    for (const chip of chips) {
      const alignment = dir.dot(chip.dir);
      if (alignment > chip.cos) {
        const t = (alignment - chip.cos) / (1 - chip.cos);
        p.addScaledVector(dir, -chip.depth * t * t);
        fractureFactor[i] = Math.max(fractureFactor[i], t * 0.7);
      }
    }

    // Archetyp-Proportionen, Verjüngung + Scherung.
    const heightT = THREE.MathUtils.clamp(dir.y * 0.5 + 0.5, 0, 1);
    const taperScale = 1 - shape.taper * heightT * heightT;
    let x = p.x * shape.sx * taperScale + shape.shearX * Math.max(0, p.y);
    let z = p.z * shape.sz * taperScale + shape.shearZ * Math.max(0, p.y);
    let y = p.y * shape.sy;
    // Krone abflachen (Platten/Blöcke), Fuß einbetten statt Kugelende.
    if (y > 0.45 && shape.crownFlat > 0) {
      y = 0.45 + (y - 0.45) * (1 - shape.crownFlat * 0.55);
    }
    // Geneigte Krone (Keil/Block): eine Seite hoch/steil, die
    // andere als Rampe – bricht die symmetrische Kuppel-Silhouette.
    if (shape.crownSlope !== 0 && y > 0) {
      y += shape.crownSlope * (x / Math.max(0.001, shape.sx)) * Math.min(1, y * 1.6) * 0.55;
    }
    if (y < -0.32) {
      y = -0.32 + (y + 0.32) * 0.55;
      x *= 1.04;
      z *= 1.04;
    }
    pos.setXYZ(i, x, y, z);
  }

  // Maßvertrag normalisieren (Silhouette bleibt, Außenmaße fix).
  let maxRadial = 0;
  let maxY = -Infinity;
  let minY = Infinity;
  for (let i = 0; i < pos.count; i++) {
    maxRadial = Math.max(maxRadial, Math.hypot(pos.getX(i), pos.getZ(i)));
    maxY = Math.max(maxY, pos.getY(i));
    minY = Math.min(minY, pos.getY(i));
  }
  // Archetyp-eigene Ziele innerhalb des Maßvertrags (siehe
  // rockArchetypeBounds): Platte flach/breit, Zahn hoch/schmal.
  const bounds = rockArchetypeBounds(archetype, seed, pebble);
  const targetRadial = bounds.horizontalFactor * radius;
  const targetMaxY = bounds.maxYFactor * radius;
  const targetMinY = bounds.minYFactor * radius;
  const scaleXZ = targetRadial / (maxRadial || 1);
  const scaleYUp = targetMaxY / (maxY || 1);
  const scaleYDown = Math.min(scaleYUp, targetMinY / (minY || -1));
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    pos.setXYZ(
      i,
      pos.getX(i) * scaleXZ,
      y >= 0 ? y * scaleYUp : y * scaleYDown,
      pos.getZ(i) * scaleXZ,
    );
  }

  // Vertexfarben: Gestein, Schichtbänder, Moos, Flechten, Erde/Feuchte.
  const mossAmount = options.mossAmount ?? params.moss;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = y / (radius || 1);
    const nz = z / (radius || 1);
    const grain = fbm3(
      x / radius * 4 + offset[0],
      y / radius * 4,
      z / radius * 4 + offset[1],
      noiseSeed + 71,
    );
    let shade = 0.78 + grain * 0.34;
    // Schichtband-Tönung
    if (params.strata > 0.05) {
      const band = Math.floor((ny * 0.5 + 0.5) * params.strataBands + grain);
      shade *= 1 + (hash3(band, 17, noiseSeed % 499, noiseSeed) - 0.5) *
        0.16 * params.strata;
    }
    // Fuß: dunkler (AO/Erdkontakt), Krone heller verwittert.
    shade *= THREE.MathUtils.lerp(0.62, 1.06, smoothstep01((ny + 0.62) / 1.4));
    // Frische Bruchfläche heller, Riss dunkler.
    shade *= 1 + fractureFactor[i] * 0.22;
    shade *= 1 - crackFactor[i] * 0.62;
    let r = shade * params.tint[0];
    let g = shade * params.tint[1];
    let b = shade * params.tint[2];
    // Großfleck-Tönung: warme/kühle Verwitterungszonen über den
    // ganzen Block (Eisen-/Algenfilm), damit die Fläche nicht als
    // gleichmäßig getöntes Grau liest.
    const patch = fbm3(
      x / radius * 1.4 + offset[1],
      y / radius * 1.4,
      z / radius * 1.4 + offset[2],
      noiseSeed + 131,
    );
    r *= 0.94 + patch * 0.13;
    g *= 0.97 + patch * 0.05;
    b *= 1.05 - patch * 0.11;
    // Regenstreifen: dunkle Ablaufspuren unter der Krone, an den
    // Winkel um die Hochachse gebunden (vertikal, nicht fleckig).
    const streakAngle = Math.atan2(z, x);
    const streakNoise = fbm3(
      Math.cos(streakAngle) * 3.4 + offset[0],
      0,
      Math.sin(streakAngle) * 3.4 + offset[1],
      noiseSeed + 149,
    );
    const streak =
      smoothstep01((streakNoise - 0.58) / 0.2) *
      smoothstep01((0.55 - ny) / 0.5) *
      smoothstep01((ny + 0.5) / 0.45) *
      (pebble ? 0.25 : 1);
    const streakDark = 1 - streak * 0.3;
    r *= streakDark;
    g *= streakDark * (1 - streak * 0.04);
    b *= streakDark;

    // Moos: oben + Nordseite (-z) + feuchte Risse, fleckig.
    const mossNoise = fbm3(
      x / radius * 3.2 + offset[2],
      y / radius * 3.2,
      z / radius * 3.2,
      noiseSeed + 97,
    );
    const moss =
      mossAmount *
      Math.max(
        smoothstep01((ny - 0.05) / 0.7),
        smoothstep01((-nz - 0.1) / 0.9) * smoothstep01((ny + 0.35) / 0.8),
      ) *
      smoothstep01((mossNoise - 0.3) / 0.32) *
      (0.85 + crackFactor[i] * 0.5) *
      // Frische Bruchflächen sind noch unbewachsen.
      (1 - fractureFactor[i] * 0.75);
    const m = THREE.MathUtils.clamp(moss, 0, 0.92);
    r = THREE.MathUtils.lerp(r, 0.34 * shade + 0.08, m * 0.85);
    g = THREE.MathUtils.lerp(g, 0.62 * shade + 0.1, m * 0.85);
    b = THREE.MathUtils.lerp(b, 0.3 * shade + 0.05, m * 0.85);

    // Flechten: helle salbei-/ockerfarbene Tupfen auf trockenen Flächen.
    const lichenNoise = fbm3(
      x / radius * 7 + offset[1],
      y / radius * 7,
      z / radius * 7 + offset[0],
      noiseSeed + 113,
    );
    const lichen =
      params.lichen *
      smoothstep01((lichenNoise - 0.68) / 0.16) *
      smoothstep01((ny + 0.1) / 0.7) *
      (1 - m);
    if (lichen > 0.02) {
      const warm = hash3(i % 89, noiseSeed % 331, 5, noiseSeed) > 0.72;
      const lr = warm ? 0.78 : 0.62;
      const lg = warm ? 0.62 : 0.72;
      const lb = warm ? 0.4 : 0.55;
      r = THREE.MathUtils.lerp(r, lr, lichen * 0.55);
      g = THREE.MathUtils.lerp(g, lg, lichen * 0.55);
      b = THREE.MathUtils.lerp(b, lb, lichen * 0.55);
    }

    // Erd-/Feuchtzone am eingebetteten Fuß (Übergang Stein→Erde).
    const soil = smoothstep01((-ny - 0.08) / 0.5);
    const wet = options.wetBase ? smoothstep01((-ny + 0.05) / 0.55) : soil * 0.5;
    r = THREE.MathUtils.lerp(r, 0.42, soil * 0.45);
    g = THREE.MathUtils.lerp(g, 0.36, soil * 0.45);
    b = THREE.MathUtils.lerp(b, 0.27, soil * 0.45);
    const wetDark = 1 - wet * 0.32;
    colors[i * 3] = r * wetDark;
    colors[i * 3 + 1] = g * wetDark;
    colors[i * 3 + 2] = b * wetDark;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

  // Weltmaß-UVs per Box-Projektion statt Icosahedron-Azimut-UVs:
  // Letztere klemmen die Textur an den Polen (Krone/Fuß matschig
  // gestreckt) und ihre Dichte hing nur grob am Radius. Jetzt hat
  // jeder Fels – Kiesel wie Klippe, jede Archetyp-Fläche – dieselbe
  // Texeldichte in Metern pro Kachel; Seed-Offset bricht die
  // Wiederholung desselben Texturausschnitts zwischen Varianten.
  applyBoxProjectedUvs(geo, ROCK_TILE_METERS, seed);

  creaseVertexNormals(geo, pebble ? 68 : params.creaseAngle);
  geo.computeBoundingSphere();
  return { geometry: geo, archetype };
}

/** Natürlicher Fels/Findling mit Archetyp + Gesteinsart je Seed. */
export function createRockGeometry(
  seed = 1,
  radius = 0.44,
  detail = 3,
  options: RockGeometryOptions = {},
): THREE.BufferGeometry {
  return shapeRock(seed, radius, detail, options, false).geometry;
}

/** Flussgeröll/Kiesel: rund, aber je Seed eigene Silhouette. */
export function createPebbleGeometry(
  seed = 1,
  radius = 0.16,
  detail = 2,
  options: RockGeometryOptions = {},
): THREE.BufferGeometry {
  return shapeRock(seed, radius, detail, options, true).geometry;
}

/**
 * Varianten-Bank für Instancing: `count` unterschiedliche Modelle
 * (Archetypen rotieren, Seeds streuen), damit keine sichtbare
 * Wiederholung desselben Modells entsteht.
 */
export function createRockVariantGeometries(
  count: number,
  seedBase: number,
  radius: number,
  detail = 3,
  options: RockGeometryOptions = {},
): THREE.BufferGeometry[] {
  const kind = options.kind ?? 'granite';
  const archetypes = ROCK_KIND_PARAMS[kind].archetypes;
  return Array.from({ length: Math.max(1, count) }, (_, i) =>
    createRockGeometry(seedBase + i * 13.73, radius, detail, {
      ...options,
      archetype: options.archetype ?? archetypes[i % archetypes.length],
    }),
  );
}

export function createPebbleVariantGeometries(
  count: number,
  seedBase: number,
  radius: number,
  detail = 2,
  options: RockGeometryOptions = {},
): THREE.BufferGeometry[] {
  const archetypes: RockArchetype[] = ['rounded', 'dome', 'slab', 'rounded'];
  return Array.from({ length: Math.max(1, count) }, (_, i) =>
    createPebbleGeometry(seedBase + i * 11.31, radius, detail, {
      ...options,
      archetype: options.archetype ?? archetypes[i % archetypes.length],
    }),
  );
}

/**
 * Felsgruppe als ein Modell: Hauptfels + zwei Satelliten + Kies am
 * Fuß (Übergang Stein→Erde/Vegetation), alle teilweise eingebettet.
 * Für Instancing von Clustern statt Einzelkugeln.
 */
export function createRockClusterGeometry(
  seed = 1,
  radius = 0.46,
  detail = 3,
  options: RockGeometryOptions = {},
): THREE.BufferGeometry {
  const rand = seededRandom(seed * 43 + 5);
  const parts: THREE.BufferGeometry[] = [];
  const main = createRockGeometry(seed, radius, detail, options);
  parts.push(main);
  const satellites = 2 + Math.floor(rand() * 2);
  for (let i = 0; i < satellites; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = radius * (1.05 + rand() * 0.55);
    const satRadius = radius * (0.38 + rand() * 0.3);
    const sat = createRockGeometry(
      seed + 7.7 * (i + 1),
      satRadius,
      Math.max(1, detail - 1),
      options,
    );
    sat.rotateY(rand() * Math.PI * 2);
    // Satellit sitzt tiefer: nur die Krone ragt aus der Erde,
    // Einsinktiefe je Satellit verschieden (keine gleiche Linie).
    sat.translate(
      Math.cos(angle) * dist,
      -satRadius * (0.14 + rand() * 0.3),
      Math.sin(angle) * dist,
    );
    parts.push(sat);
  }
  // Kies-/Geröllsaum am Fuß.
  const gravel = 5 + Math.floor(rand() * 4);
  for (let i = 0; i < gravel; i++) {
    const angle = rand() * Math.PI * 2;
    const dist = radius * (1.0 + rand() * 0.85);
    const pebbleRadius = radius * (0.1 + rand() * 0.13);
    const pebble = createPebbleGeometry(seed + 3.1 * (i + 1), pebbleRadius, 1, {
      kind: options.kind ?? 'granite',
      mossAmount: (options.mossAmount ?? 0.5) * 0.7,
    });
    pebble.rotateY(rand() * Math.PI * 2);
    // Kies am Fuß: teilweise eingebettet, Krone über dem Boden.
    // Vorher lag die Mitte bei -0.52·radius, die Krone damit bei
    // ca. -0.4·radius – der gesamte Kiessaum war unsichtbar unter
    // dem Gelände vergraben (tote Geometrie, kein Übergang).
    pebble.translate(
      Math.cos(angle) * dist,
      -pebbleRadius * (0.1 + rand() * 0.35),
      Math.sin(angle) * dist,
    );
    parts.push(pebble);
  }
  const normalized = parts.map((part) =>
    part.index ? part.toNonIndexed() : part,
  );
  const merged = mergeGeometries(normalized, false);
  parts.forEach((part) => part.dispose());
  normalized.forEach((part) => {
    if (!parts.includes(part)) part.dispose();
  });
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Fluss-Trittstein: begehbare Krone bei y≈0, verjüngter Fuß bis
 * y=-1 (im Flussbett verankert). Kontur, Risse und Moosrand je Seed;
 * Horizontalradius <= 1.15, damit Support-Scheiben gültig bleiben.
 */
export function createRiverSteppingStoneRockGeometry(
  seed = 1,
  detail = 3,
  options: RockGeometryOptions = {},
): THREE.BufferGeometry {
  const kind = options.kind ?? 'river';
  const params = ROCK_KIND_PARAMS[kind];
  const rand = seededRandom(seed * 29 + 11);
  const lobes = 3 + Math.floor(rand() * 3);
  const lobePhase = rand() * Math.PI * 2;
  const noiseSeed = Math.floor(rand() * 1e9);
  const geo = new THREE.IcosahedronGeometry(1, clampDetail(detail));
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const contour =
      1 +
      0.07 * Math.sin(ang * lobes + lobePhase) +
      0.04 * Math.cos(ang * (lobes + 2) - lobePhase) +
      (fbm3(Math.cos(ang) * 2 + seed, Math.sin(ang) * 2, y * 2, noiseSeed) -
        0.5) *
        0.09;
    const radialScale =
      y >= 0.28
        ? 1 - Math.max(0, (y - 0.55) * 0.08)
        : THREE.MathUtils.lerp(
            0.6,
            1,
            THREE.MathUtils.clamp((y + 1) / 1.28, 0, 1),
          );
    const strata =
      y < 0.28
        ? 1 +
          params.strata * 0.03 * Math.sin(y * 11 + ang * 2 + lobePhase) +
          (fbm3(x * 3, y * 3 + seed, z * 3, noiseSeed + 5) - 0.5) * 0.05
        : 1;
    let outY: number;
    if (y >= 0.34) {
      const edgeDrop =
        (1 - THREE.MathUtils.clamp((y - 0.34) / 0.66, 0, 1)) * 0.024;
      // Feines Relief + flache Risslinie auf der Krone (nicht stolperig).
      const relief =
        (fbm3(x * 5 + seed, 0, z * 5, noiseSeed + 9) - 0.5) * 0.012;
      const crackLine = Math.exp(
        -Math.pow((x * Math.cos(lobePhase) + z * Math.sin(lobePhase)) / 0.045, 2),
      );
      outY = -edgeDrop + relief - crackLine * 0.006 * Math.hypot(x, z);
    } else {
      const lowerT = THREE.MathUtils.clamp((0.34 - y) / 1.34, 0, 1);
      outY = -0.024 - Math.pow(lowerT, 0.92) * 0.976;
    }
    const outX = x * contour * radialScale * strata * 1.04;
    const outZ = z * contour * radialScale * strata * 0.95;
    pos.setXYZ(i, outX, outY, outZ);

    // Krone: trocken-hell, Rand: Moos, unter Wasserlinie: dunkel-feucht.
    const radial = Math.hypot(outX, outZ);
    const grain = fbm3(outX * 5, outY * 5, outZ * 5 + seed, noiseSeed + 21);
    let shade = 0.8 + grain * 0.3;
    shade *= THREE.MathUtils.lerp(0.5, 1.05, smoothstep01((outY + 0.85) / 0.9));
    let r = shade * params.tint[0];
    let g = shade * params.tint[1];
    let b = shade * params.tint[2];
    const moss =
      (options.mossAmount ?? 0.55) *
      smoothstep01((radial - 0.55) / 0.45) *
      smoothstep01((outY + 0.35) / 0.4) *
      smoothstep01((grain - 0.35) / 0.35);
    r = THREE.MathUtils.lerp(r, 0.36, moss * 0.7);
    g = THREE.MathUtils.lerp(g, 0.6, moss * 0.7);
    b = THREE.MathUtils.lerp(b, 0.32, moss * 0.7);
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  applyBoxProjectedUvs(geo, ROCK_TILE_METERS, seed);
  creaseVertexNormals(geo, 62);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Flache Tritt-/Wegplatte mit unregelmäßiger Kontur, gewölbter Krone,
 * Bruchkante und Moosrand. Ersetzt Extrude-/Zylinder-Platten.
 * Pivot in der Plattenmitte, Krone bei +thickness/2.
 */
export function createFlatSlabGeometry(
  seed = 1,
  radiusX = 0.43,
  radiusZ = 0.32,
  thickness = 0.09,
  options: RockGeometryOptions = {},
): THREE.BufferGeometry {
  const kind = options.kind ?? 'sandstone';
  const params = ROCK_KIND_PARAMS[kind];
  const rand = seededRandom(seed * 37 + 3);
  const lobes = 3 + Math.floor(rand() * 3);
  const phase = rand() * Math.PI * 2;
  const noiseSeed = Math.floor(rand() * 1e9);
  const segments = 36;
  const rings = 5;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const contourAt = (ang: number) =>
    1 +
    0.08 * Math.sin(ang * lobes + phase) +
    0.045 * Math.cos(ang * (lobes + 2) - phase * 0.7) +
    (fbm3(Math.cos(ang) * 2.4 + seed, Math.sin(ang) * 2.4, 0, noiseSeed) -
      0.5) *
      0.1;

  const pushVertex = (
    x: number,
    y: number,
    z: number,
    radial: number,
    top: boolean,
  ) => {
    positions.push(x, y, z);
    // UV in Metern pro Kachel (vorher 0..1 über die Platte: kleine
    // und große Platten hatten völlig verschiedene Texeldichten).
    uvs.push(x / ROCK_TILE_METERS, z / ROCK_TILE_METERS);
    const grain = fbm3(x * 9 + seed, y * 9, z * 9, noiseSeed + 33);
    let shade = (top ? 0.86 : 0.62) + grain * 0.26;
    // Riss über die Krone.
    if (top) {
      const crack = Math.exp(
        -Math.pow((x * Math.cos(phase) + z * Math.sin(phase)) / 0.02, 2),
      );
      shade *= 1 - crack * 0.4 * radial;
    }
    let r = shade * params.tint[0];
    let g = shade * params.tint[1];
    let b = shade * params.tint[2];
    const moss =
      (options.mossAmount ?? params.moss) *
      smoothstep01((radial - 0.62) / 0.38) *
      smoothstep01((grain - 0.4) / 0.32);
    r = THREE.MathUtils.lerp(r, 0.37, moss * 0.75);
    g = THREE.MathUtils.lerp(g, 0.6, moss * 0.75);
    b = THREE.MathUtils.lerp(b, 0.33, moss * 0.75);
    if (!top) {
      // Erdiger Fuß-Übergang.
      r = THREE.MathUtils.lerp(r, 0.44, 0.4);
      g = THREE.MathUtils.lerp(g, 0.38, 0.4);
      b = THREE.MathUtils.lerp(b, 0.29, 0.4);
    }
    colors.push(r, g, b);
    return positions.length / 3 - 1;
  };

  // Krone: Ringe von innen nach außen, Rand fällt zur Bruchkante ab.
  const topGrid: number[][] = [];
  for (let ring = 0; ring <= rings; ring++) {
    const t = ring / rings;
    const row: number[] = [];
    for (let s = 0; s < segments; s++) {
      const ang = (s / segments) * Math.PI * 2;
      const contour = contourAt(ang);
      const x = Math.cos(ang) * radiusX * contour * t;
      const z = Math.sin(ang) * radiusZ * contour * t;
      const crown =
        thickness / 2 -
        Math.pow(t, 3) * thickness * 0.42 +
        (fbm3(x * 7 + seed, 0, z * 7, noiseSeed + 41) - 0.5) *
          thickness *
          0.16 *
          (1 - t * 0.5);
      row.push(pushVertex(x, crown, z, t, true));
    }
    topGrid.push(row);
  }
  for (let ring = 0; ring < rings; ring++) {
    for (let s = 0; s < segments; s++) {
      const s2 = (s + 1) % segments;
      const a = topGrid[ring][s];
      const b = topGrid[ring][s2];
      const c = topGrid[ring + 1][s];
      const d = topGrid[ring + 1][s2];
      indices.push(a, c, b, b, c, d);
    }
  }
  // Seite (Bruchkante, leicht eingezogen) + Unterseite.
  const sideRow: number[] = [];
  const bottomRow: number[] = [];
  for (let s = 0; s < segments; s++) {
    const ang = (s / segments) * Math.PI * 2;
    const contour = contourAt(ang) * 0.97;
    const x = Math.cos(ang) * radiusX * contour;
    const z = Math.sin(ang) * radiusZ * contour;
    sideRow.push(
      pushVertex(x, -thickness * 0.18, z, 1, false),
    );
    bottomRow.push(
      pushVertex(x * 0.88, -thickness / 2, z * 0.88, 1, false),
    );
  }
  const topEdge = topGrid[rings];
  for (let s = 0; s < segments; s++) {
    const s2 = (s + 1) % segments;
    indices.push(topEdge[s], sideRow[s], topEdge[s2]);
    indices.push(topEdge[s2], sideRow[s], sideRow[s2]);
    indices.push(sideRow[s], bottomRow[s], sideRow[s2]);
    indices.push(sideRow[s2], bottomRow[s], bottomRow[s2]);
  }
  const bottomCenter = pushVertex(0, -thickness / 2, 0, 0, false);
  for (let s = 0; s < segments; s++) {
    const s2 = (s + 1) % segments;
    indices.push(bottomCenter, bottomRow[s2], bottomRow[s]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  const nonIndexed = geo.toNonIndexed();
  geo.dispose();
  creaseVertexNormals(nonIndexed, 50);
  nonIndexed.computeBoundingSphere();
  return nonIndexed;
}

/** Collider-Radius passend zur sichtbaren Felsgeometrie. */
export function rockColliderRadius(
  radius: number,
  scale = 1,
  tolerance = 0.96,
): number {
  return radius * ROCK_HORIZONTAL_FACTOR * scale * tolerance;
}

/**
 * Y-Offset des Pivots über dem Gelände, damit der Fels teilweise
 * eingebettet sitzt statt aufzuliegen: `embed` = Anteil der
 * Unterhälfte, der unter der Oberfläche verschwindet (0..1).
 */
export function rockGroundOffsetY(
  radius: number,
  scaleY = 1,
  embed = 0.55,
): number {
  const below = Math.abs(ROCK_MIN_Y_FACTOR) * radius * scaleY;
  return below * (1 - THREE.MathUtils.clamp(embed, 0, 1));
}

export interface RockInstanceVariation {
  /** Spiegelung der x-Achse: verdoppelt die Silhouetten je Variante. */
  mirrorX: boolean;
  /** Multiplikative Skalen-Jitter je Achse (0.92..1.1). */
  scaleJitter: [number, number, number];
  /** Zusätzliche Neigung in Radiant (±0.045). */
  tiltX: number;
  tiltZ: number;
  /** Zusätzliche Einsinkung als Anteil von radius·scaleY (0.02..0.07). */
  sinkFactor: number;
}

/**
 * Deterministische Variation je Instanz aus der Position (kein
 * Index-Zyklus): Dieselbe Varianten-Geometrie liest sich gespiegelt,
 * ungleichmäßig skaliert und leicht geneigt als anderer Stein.
 * Ohne das wiederholte sich bei 4–6 Varianten und Dutzenden
 * Instanzen dieselbe Silhouette erkennbar, nur rotiert.
 */
export function rockInstanceVariation(
  x: number,
  z: number,
  seedBase: number,
): RockInstanceVariation {
  const h = (salt: number) =>
    hash3(
      Math.round(x * 512),
      Math.round(z * 512),
      salt,
      Math.floor(Math.abs(seedBase) * 1000) + 0x51ab,
    );
  return {
    mirrorX: h(11) > 0.5,
    scaleJitter: [
      0.92 + h(23) * 0.18,
      0.9 + h(37) * 0.2,
      0.92 + h(41) * 0.18,
    ],
    tiltX: (h(53) - 0.5) * 0.09,
    tiltZ: (h(67) - 0.5) * 0.09,
    sinkFactor: 0.02 + h(71) * 0.05,
  };
}

/**
 * Instanzfarbe als Tönung normalisieren. Die Platzierungs-Paletten
 * sind als Endfarben gewählt (z. B. #9aa294), wurden aber mit
 * Vertexfarben (~0.85), Albedo-Map und Materialfarbe multipliziert
 * – in linearen Werten ca. 0.33·0.85·0.8 ≈ 0.22 statt der gemeinten
 * ~0.6: Steine lasen deutlich dunkler/flacher als ihre Palette und
 * Moos/Flechten wurden mit abgedunkelt. Die Potenz hebt die Tönung
 * Richtung 1, erhält aber Farbton und relative Helligkeit der
 * Palette (Weiß bleibt Weiß, dunkle Paletten bleiben dunkler).
 */
export function normalizeRockInstanceTint(
  color: THREE.Color,
  target: THREE.Color = new THREE.Color(),
): THREE.Color {
  const lift = (c: number) =>
    Math.min(1.06, Math.pow(Math.max(0, c), 0.62));
  target.setRGB(lift(color.r), lift(color.g), lift(color.b));
  return target;
}

export interface RockMaterialOptions {
  color?: string;
  roughness?: number;
  /** Nasser Stein (Ufer/Quelle): dunkler + glatter. */
  wet?: boolean;
}

/**
 * Steinmaterial je Gesteinsart: prozedurale PBR-Textur der Art +
 * Vertexfarben (Moos/Flechten/Risse). Ohne Canvas (Node-Tests)
 * entsteht ein reines Vertexfarben-Material.
 */
export function createRockMaterial(
  kind: RockKind = 'granite',
  options: RockMaterialOptions = {},
): THREE.MeshStandardMaterial {
  const params = ROCK_KIND_PARAMS[kind];
  const material = new THREE.MeshStandardMaterial({
    color: options.color ?? '#f2efe8',
    vertexColors: true,
    roughness: options.roughness ?? (options.wet ? 0.52 : params.roughness),
    metalness: 0.0,
    // Stein ist dielektrisch: nur dezentes Umgebungslicht, nasser
    // Stein reflektiert etwas mehr (feuchter Glanz statt Plastik).
    envMapIntensity: options.wet ? 0.65 : 0.38,
  });
  if (typeof document !== 'undefined') {
    const tex = getProceduralTextureSet(params.texture, 1, 1);
    material.map = tex.map;
    material.normalMap = tex.normalMap;
    // Relief je Gesteinsart: Schiefer-Lamination und Granit-Kristalle
    // brauchen mehr Normal-Tiefe als runder Flussstein.
    const normalScale =
      kind === 'slate' || kind === 'basalt'
        ? 1.0
        : kind === 'river'
          ? 0.55
          : kind === 'limestone'
            ? 0.8
            : 0.9;
    material.normalScale = new THREE.Vector2(normalScale, normalScale);
    material.roughnessMap = tex.roughnessMap;
    // Integration (Paket A): Map deckt 0,68–0,98 ab (Mittel 0,83);
    // Skalar normieren, damit Ziel-Roughness im Mittel gilt.
    material.roughness = Math.max(
      0.05,
      Math.min(1.3, material.roughness / 0.83),
    );
    material.aoMap = tex.aoMap;
    material.aoMapIntensity = 0.55;
  }
  return material;
}
