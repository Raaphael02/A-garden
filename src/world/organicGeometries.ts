import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  createPebbleGeometry,
  createRiverSteppingStoneRockGeometry,
  createRockGeometry,
  type RockGeometryOptions,
} from './rockGeometries';
import {
  applyBoxProjectedUvs,
  BARK_TILE_METERS,
  FOLIAGE_TILE_METERS,
  MOSS_TILE_METERS,
} from './vegetationMaterials';

function ensureNonIndexedUniform(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
  if (!nonIndexed.attributes.uv) {
    const count = nonIndexed.attributes.position.count;
    nonIndexed.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
  }
  return nonIndexed;
}


/**
 * Glatte Vertex-Normalen für nicht-indizierte Geometrien.
 *
 * `IcosahedronGeometry` und `mergeGeometries(toNonIndexed())` liefern
 * duplizierte Vertices pro Dreieck; `computeVertexNormals()` erzeugt
 * darauf reine Facetten-Normalen – genau der Low-Poly-Look, den die
 * organischen Formen vermeiden sollen. Hier werden die flächen-
 * gewichteten Normalen aller Dreiecke gemittelt, die sich eine
 * Position teilen (UV-Nähte bleiben erhalten, weil nur die Normalen,
 * nicht die Vertices verschmolzen werden). Positionen ändern sich
 * nicht, Kollisionen/Spielstände sind also unberührt.
 */
export function smoothVertexNormals(
  geometry: THREE.BufferGeometry,
): THREE.BufferGeometry {
  const pos = geometry.attributes.position as THREE.BufferAttribute;
  const index = geometry.index;
  const triCount = index ? index.count / 3 : pos.count / 3;
  const sums = new Map<string, [number, number, number]>();
  const keyOf = (i: number) =>
    `${Math.round(pos.getX(i) * 1e5)},${Math.round(pos.getY(i) * 1e5)},${Math.round(pos.getZ(i) * 1e5)}`;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const cb = new THREE.Vector3();
  const ab = new THREE.Vector3();
  for (let t = 0; t < triCount; t++) {
    const i0 = index ? index.getX(t * 3) : t * 3;
    const i1 = index ? index.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = index ? index.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(pos, i0);
    b.fromBufferAttribute(pos, i1);
    c.fromBufferAttribute(pos, i2);
    cb.subVectors(c, b);
    ab.subVectors(a, b);
    cb.cross(ab); // flächengewichtet (2 * Dreiecksfläche)
    for (const i of [i0, i1, i2]) {
      const key = keyOf(i);
      const sum = sums.get(key);
      if (sum) {
        sum[0] += cb.x; sum[1] += cb.y; sum[2] += cb.z;
      } else {
        sums.set(key, [cb.x, cb.y, cb.z]);
      }
    }
  }
  const normals = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const sum = sums.get(keyOf(i)) ?? [0, 1, 0];
    const len = Math.hypot(sum[0], sum[1], sum[2]) || 1;
    normals[i * 3] = sum[0] / len;
    normals[i * 3 + 1] = sum[1] / len;
    normals[i * 3 + 2] = sum[2] / len;
  }
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  return geometry;
}

export type VegetationLodLevel = 'near' | 'mid' | 'far';

/**
 * Distanz-LOD für Vegetation/Modelle als wiederverwendbarer Helfer.
 * Schwellen je Qualitätsstufe (siehe core/graphics.ts): Auf `low`
 * wird früher vereinfacht, auf `high` bleibt Detail länger stehen.
 * Reine Funktion, damit Aufrufer (Instancing-Buckets, THREE.LOD)
 * sie ohne Szenen-Setup testen können.
 */
export function resolveVegetationLod(
  distance: number,
  tier: 'low' | 'medium' | 'high' = 'high',
): VegetationLodLevel {
  if (!Number.isFinite(distance)) return 'far';
  const [nearMax, midMax] =
    tier === 'high' ? [18, 38] : tier === 'medium' ? [14, 30] : [10, 22];
  if (distance <= nearMax) return 'near';
  if (distance <= midMax) return 'mid';
  return 'far';
}

export interface VegetationLodDetail {
  /** Icosahedron-Detail für Kronen/Felsen/Büsche. */
  icosahedronDetail: number;
  grassBladesPerCluster: number;
  fernFronds: number;
  castShadow: boolean;
}

export function vegetationLodDetail(
  level: VegetationLodLevel,
): VegetationLodDetail {
  switch (level) {
    case 'near':
      return { icosahedronDetail: 3, grassBladesPerCluster: 7, fernFronds: 8, castShadow: true };
    case 'mid':
      return { icosahedronDetail: 2, grassBladesPerCluster: 5, fernFronds: 6, castShadow: true };
    case 'far':
      return { icosahedronDetail: 1, grassBladesPerCluster: 3, fernFronds: 4, castShadow: false };
  }
}

function clampDetail(detail: number, max = 4): number {
  return THREE.MathUtils.clamp(Math.round(detail), 0, max);
}


/**
 * Deterministischer PRNG für Vegetations-Variation: gleicher Seed =>
 * exakt gleiche Form (wichtig, damit Bäume zwischen Sitzungen und in
 * Tests stabil bleiben), anderer Seed => sichtbar andere Wuchsform.
 * Seed darf eine Kommazahl sein (Bestandsaufrufe nutzen z. B. 1.7).
 */
function vegetationRandom(seed: number): () => number {
  let state = (Math.floor(Math.abs(seed) * 1000) * 2654435761) >>> 0 || 1337;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function smoothstep01(value: number): number {
  const t = THREE.MathUtils.clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

/** Baumarten mit eigener Wuchsform statt nur anderer Farbe. */
export type TreeSpeciesKind =
  | 'generic'
  | 'oak'
  | 'birch'
  | 'blossom'
  | 'conifer'
  | 'willow';

interface TreeSpeciesParams {
  trunkHeight: number;
  trunkRadius: number;
  /** Horizontale Ausladung der Äste/Krone relativ zur Eiche. */
  spread: number;
  /** Höhe, in der die Hauptäste ansetzen (Anteil der Stammhöhe). */
  branchBase: number;
  /** Kronenmitte (lokales Y), passend zur Stammhöhe. */
  crownCenterY: number;
  crownRadius: number;
  crownFlatten: number;
}

const TREE_SPECIES: Record<TreeSpeciesKind, TreeSpeciesParams> = {
  // generic = bisherige Proportionen (Bestandsaufrufer ohne Artangabe)
  generic: {
    trunkHeight: 2.95, trunkRadius: 0.24, spread: 1.0,
    branchBase: 0.64, crownCenterY: 3.45, crownRadius: 1.18, crownFlatten: 0.8,
  },
  oak: {
    trunkHeight: 2.9, trunkRadius: 0.27, spread: 1.08,
    branchBase: 0.6, crownCenterY: 3.42, crownRadius: 1.24, crownFlatten: 0.78,
  },
  // Birke: schlanker, höherer Stamm, schmalere, länglichere Krone
  birch: {
    trunkHeight: 3.35, trunkRadius: 0.165, spread: 0.72,
    branchBase: 0.68, crownCenterY: 3.78, crownRadius: 0.94, crownFlatten: 1.02,
  },
  // Blütenbaum: niedriger, weit ausladend, flache Krone
  blossom: {
    trunkHeight: 2.62, trunkRadius: 0.215, spread: 1.28,
    branchBase: 0.56, crownCenterY: 3.18, crownRadius: 1.3, crownFlatten: 0.66,
  },
  // Nadelbaum: gerader, höherer Stamm, etagierte schmale Krone.
  // trunkRadius = generic (0,24), damit Bestand-Collider
  // (sceneryTreeLayout: Fußradius 0,24*1,55) unverändert passen.
  conifer: {
    trunkHeight: 3.3, trunkRadius: 0.24, spread: 0.78,
    branchBase: 0.42, crownCenterY: 3.55, crownRadius: 1.05, crownFlatten: 0.62,
  },
  // Weide: niedriger, weit ausladend, hängende Kronenränder.
  willow: {
    trunkHeight: 2.55, trunkRadius: 0.24, spread: 1.22,
    branchBase: 0.52, crownCenterY: 3.05, crownRadius: 1.28, crownFlatten: 0.72,
  },
};

/**
 * Deterministische Platzierungs-Variation für Szenerie-Bäume/-Büsche:
 * ungleichmäßige Skalierung und minimale Neigung aus einem Seed
 * (Position/Index), damit dieselbe Geometrie-Variante nicht als
 * identische Kopie auffällt. Grenzen sind eng (Skala ±9 %, Neigung
 * < 1,5°), damit Collider und Bodenanschluss praktisch unverändert
 * bleiben. Reine Funktion, testbar.
 */
export interface VegetationPlacementVariation {
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  tiltX: number;
  tiltZ: number;
  variant: number;
}

export function vegetationPlacementVariation(
  seed: number,
  variantCount = 1,
): VegetationPlacementVariation {
  const rand = vegetationRandom(seed * 61 + 17);
  const count = Math.max(1, Math.floor(variantCount));
  return {
    scaleX: 0.93 + rand() * 0.15,
    scaleY: 0.94 + rand() * 0.14,
    scaleZ: 0.93 + rand() * 0.15,
    tiltX: (rand() * 2 - 1) * 0.024,
    tiltZ: (rand() * 2 - 1) * 0.024,
    // Goldwinkel-Folge statt reinem Zufall: benachbarte Indizes
    // landen fast nie auf derselben Variante.
    variant: Math.floor(
      ((Math.abs(seed) * 0.6180339887 + rand() * 0.31) % 1) * count,
    ) % count,
  };
}

/**
 * Helligkeits-Multiplikator eines Kronen-Clusters (reine Funktion).
 * Früher: Kern/Unterseite 0,62*0,78 ≈ 0,48 – multipliziert mit
 * dunkler Artfarbe, dunklen Blattzwischenräumen der Albedo und
 * AO-Map ergab das fast schwarze Blattmassen. Jetzt ist der Boden
 * angehoben (Kern bleibt erkennbar dunkler als die Hülle, aber
 * lesbar), die Spitze bleibt unter dem Ausbrennen.
 */
export function crownLobeShade(
  depth: number,
  heightNorm: number,
  tint: number,
  speckle = 1,
): number {
  const d = THREE.MathUtils.clamp(depth, 0, 1);
  const h = THREE.MathUtils.clamp(heightNorm, 0, 1);
  const shade =
    THREE.MathUtils.lerp(0.76, 1.06, d) *
    THREE.MathUtils.lerp(0.87, 1.14, h) *
    speckle *
    (0.95 + THREE.MathUtils.clamp(tint, 0, 1) * 0.11);
  return THREE.MathUtils.clamp(shade, 0.6, 1.24);
}

export interface TaperedBranchOptions {
  tubularSegments?: number;
  radialSegments?: number;
  /** Wurzelanlauf: Radiusaufweitung am Fuß (nur Stamm sinnvoll). */
  rootFlare?: number;
  /** Längsrippen der Rinde (Amplitude relativ zum Radius). */
  ridgeAmplitude?: number;
  ridgeCount?: number;
  seed?: number;
  /**
   * Moos an der Nordseite (lokal -Z) im unteren Bereich, als
   * Vertexfarben-Multiplikator. Wirkt nur mit `vertexColors: true`
   * im Material; ohne bleibt die Geometrie unverändert nutzbar.
   */
  mossAmount?: number;
}

/**
 * Verjüngter Ast/Stamm entlang einer Kurve statt Zylinder: Radius
 * läuft von der Basis zur Spitze aus, Längsrippen und leichte
 * Wachstumsring-Wellung brechen die perfekte Röhrenform, Vertexfarben
 * tragen Fuß-AO, Rinnen-Schattierung und Nordseiten-Moos.
 */
export function createTaperedBranchGeometry(
  points: ReadonlyArray<readonly [number, number, number]>,
  baseRadius: number,
  tipRadius: number,
  options: TaperedBranchOptions = {},
): THREE.BufferGeometry {
  const tubularSegments = options.tubularSegments ?? 12;
  const radialSegments = options.radialSegments ?? 9;
  const rootFlare = options.rootFlare ?? 0;
  const ridgeAmplitude = options.ridgeAmplitude ?? 0.045;
  const ridgeCount = options.ridgeCount ?? 7;
  const mossAmount = options.mossAmount ?? 0;
  const seed = options.seed ?? 1;

  const curve = new THREE.CatmullRomCurve3(
    points.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
  );
  const geom = new THREE.TubeGeometry(
    curve,
    tubularSegments,
    1,
    radialSegments,
    false,
  );
  const pos = geom.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  // Weltmaß-UVs für Rinde: TubeGeometry liefert u längs und v um den
  // Umfang – die Rindentextur (Furchen variieren mit u, Höhe ist v)
  // erschien damit als Ringe um den Stamm statt Längsfurchen.
  // Jetzt: u = Bogenlänge um den Umfang, v = Bogenlänge entlang der
  // Kurve, beides in Metern pro Texturkachel. Stamm, Ast, Zweig und
  // Wurzel teilen so dieselbe Texeldichte; die Naht-Duplikate bei
  // j = radialSegments bekommen u = voller Umfang (Wrap), damit die
  // letzte Quad-Spalte nicht über die ganze Textur interpoliert.
  const uvs = new Float32Array(pos.count * 2);
  const curveLength = curve.getLength();
  const ringStride = radialSegments + 1;
  const center = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const frameU = new THREE.Vector3();
  const frameV = new THREE.Vector3();
  const offset = new THREE.Vector3();
  const upHint = new THREE.Vector3(0, 1, 0);
  const sideHint = new THREE.Vector3(1, 0, 0);

  for (let i = 0; i <= tubularSegments; i++) {
    const t = i / tubularSegments;
    curve.getPointAt(t, center);
    curve.getTangentAt(t, tangent);
    frameU.crossVectors(
      Math.abs(tangent.y) > 0.9 ? sideHint : upHint,
      tangent,
    ).normalize();
    frameV.crossVectors(tangent, frameU).normalize();

    const flare =
      rootFlare > 0 && t < 0.2
        ? 1 + Math.pow(1 - t / 0.2, 1.6) * rootFlare
        : 1;
    // Leichte Ringwellung entlang der Länge (Wachstumsabschnitte)
    const ringWave = 1 + 0.022 * Math.sin(t * 21 + seed * 2.7);
    const radius =
      THREE.MathUtils.lerp(baseRadius, tipRadius, Math.pow(t, 0.85)) *
      flare *
      ringWave;

    for (let j = 0; j < ringStride; j++) {
      const idx = i * ringStride + j;
      offset.set(
        pos.getX(idx) - center.x,
        pos.getY(idx) - center.y,
        pos.getZ(idx) - center.z,
      );
      const angle = Math.atan2(offset.dot(frameV), offset.dot(frameU));
      // Zwei Harmonische + Längsdrift: Rindenrippen laufen nicht als
      // perfekte Schraube um den Stamm, sondern brechen organisch.
      const ridgePhase =
        Math.sin(angle * ridgeCount + t * 7.5 + seed * 1.7) * 0.78 +
        Math.sin(angle * (ridgeCount * 2 + 1) - t * 13.0 + seed * 0.6) * 0.22;
      const ridge = 1 + ridgeAmplitude * ridgePhase;
      const vx = center.x + offset.x * radius * ridge;
      const vy = center.y + offset.y * radius * ridge;
      const vz = center.z + offset.z * radius * ridge;
      pos.setXYZ(idx, vx, vy, vz);

      // Vertexfarben: Fuß dunkler, Rinnen dunkler, Nordseite moosig
      const footAo = THREE.MathUtils.lerp(0.82, 1.05, smoothstep01(t * 2.4));
      const crevice = 1 - Math.max(0, -ridgePhase) * 0.17;
      // Tiefe Längsrisse nur an wenigen Stellen (dunkle Fugen),
      // helle Flechtenflecken oben/seitlich als Alterszeichen.
      const crack =
        Math.pow(Math.max(0, Math.sin(angle * 3 + seed * 2.3 + t * 1.8)), 14) *
        0.22;
      const lichen =
        Math.pow(
          Math.max(0, Math.sin(angle * 2 - seed + t * 9.0) *
            Math.sin(t * 17.0 + seed * 3.1)),
          6,
        ) * smoothstep01((vy - 0.5) / 1.6) * 0.16;
      const shade = footAo * crevice * (1 - crack) + lichen;
      const offsetLen = offset.length() || 1;
      const northness = smoothstep01((-offset.z / offsetLen - 0.1) / 0.9);
      const lowBand = smoothstep01(1 - vy / 1.15);
      const moss = mossAmount * northness * lowBand;
      colors[idx * 3] = shade * (1 - moss * 0.42) * (1 - lichen * 0.12);
      colors[idx * 3 + 1] = shade * (1 - moss * 0.08);
      colors[idx * 3 + 2] = shade * (1 - moss * 0.38) * (1 + lichen * 0.1);
      uvs[idx * 2] =
        ((j / radialSegments) * 2 * Math.PI * radius) / BARK_TILE_METERS;
      uvs[idx * 2 + 1] = (t * curveLength) / BARK_TILE_METERS;
    }
  }

  geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  smoothVertexNormals(geom);
  geom.computeBoundingSphere();
  return geom;
}

/**
 * Einzelnes Blatt als gebogene, spitz zulaufende Fläche mit
 * Mittelrippe (V-Faltung) statt Rechteck-Karte: Ursprung am Stiel,
 * Spitze Richtung +Z, Vertexfarben von dunkler Basis zu heller,
 * leicht gelbgrüner Spitze mit hellerer Rippe. Multiplikatoren nahe
 * 1, damit Instanz-/Materialfarbe die Artfarbe bestimmt.
 */
export function createLeafBladeGeometry(
  length = 0.17,
  width = 0.082,
): THREE.BufferGeometry {
  const rows = 5;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r < rows; r++) {
    const t = r / (rows - 1);
    // Breitenprofil: schmal am Stiel, breit im ersten Drittel, spitz
    const halfWidth =
      (width / 2) * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.75);
    const z = t * length;
    const arch =
      Math.sin(t * Math.PI) * length * 0.16 - t * t * length * 0.3;
    const ridgeLift = width * 0.16 * (1 - t * 0.7);
    const baseShade = THREE.MathUtils.lerp(0.74, 1.1, Math.pow(t, 0.8));
    for (let c = -1; c <= 1; c++) {
      positions.push(c * halfWidth, arch + (c === 0 ? ridgeLift : 0), z);
      const vein = c === 0 ? 1.1 : 0.94;
      colors.push(
        baseShade * vein * (1 + t * 0.05),
        baseShade * vein * (1 + t * 0.09),
        baseShade * vein * (1 - t * 0.1),
      );
      // UV in Metern pro Kachel statt 0..1 über das Blatt: die
      // Ader-Normalmap behält so auf jedem Blatt dieselbe Dichte.
      uvs.push((c * halfWidth) / FOLIAGE_TILE_METERS, z / FOLIAGE_TILE_METERS);
    }
    if (r < rows - 1) {
      const a = r * 3;
      indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4);
      indices.push(a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
    }
  }

  const geom = new THREE.BufferGeometry();
  geom.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  geom.computeBoundingSphere();
  return geom;
}

/** Ein Blatt-Cluster (Kronen-„Wolke") mit Tiefenstaffelung. */
export interface CrownLobeSpec {
  pos: [number, number, number];
  scale: [number, number, number];
  /** 0 = dunkles Inneres, 1 = helle Außenschicht. */
  depth: number;
  /** Deterministische Farb-/Formvariation dieses Clusters. */
  tint: number;
}

/**
 * Deterministisches Kronen-Layout je Seed und Art: innerer dunkler
 * Kern, tragende Haupt-Cluster und kleinere helle Außen-Cluster mit
 * Lücken dazwischen, statt einer einzigen geometrischen Kugel.
 * Krone und Blatt-Hülle teilen sich dieses Layout, damit die
 * Einzelblätter auf der Cluster-Oberfläche sitzen.
 */
export function resolveCrownLobeLayout(
  seed = 1,
  species: TreeSpeciesKind = 'generic',
  canopyScale = 1,
): CrownLobeSpec[] {
  const params = TREE_SPECIES[species];
  const rand = vegetationRandom(seed * 31 + species.length * 7);
  const lobes: CrownLobeSpec[] = [];
  const jitter = (amount: number) => (rand() * 2 - 1) * amount;
  // Kronen-Schwerpunkt je Baum leicht versetzt (Licht-/Windseite),
  // statt dass jede Krone exakt über der Stammachse zentriert ist.
  const leanX = jitter(0.16);
  const leanZ = jitter(0.16);

  const push = (
    x: number,
    y: number,
    z: number,
    radius: number,
    depth: number,
    flatten = params.crownFlatten,
  ) => {
    lobes.push({
      pos: [
        (x + leanX * depth + jitter(0.1)) * canopyScale * params.spread,
        y + jitter(0.09),
        (z + leanZ * depth + jitter(0.1)) * canopyScale * params.spread,
      ],
      scale: [
        radius * canopyScale * (0.88 + rand() * 0.28),
        radius * canopyScale * flatten * (0.88 + rand() * 0.26),
        radius * canopyScale * (0.88 + rand() * 0.28),
      ],
      depth,
      tint: rand(),
    });
  };

  const cy = params.crownCenterY;
  const cr = params.crownRadius;

  if (species === 'conifer') {
    // Etagierte Nadelkrone: breite, flache Astquirle unten, zur
    // Spitze schmaler und höher – keine Laubbaum-Kugel.
    push(0, cy - 0.55, 0, cr * 0.72, 0, 0.5);
    const tiers = 5;
    for (let i = 0; i < tiers; i++) {
      const t = i / (tiers - 1); // 0 unten -> 1 Spitze
      const tierRadius = cr * (1.02 - t * 0.62);
      const tierY = cy - 0.85 + t * 1.55;
      const ringCount = i === tiers - 1 ? 1 : 3;
      const startAngle = rand() * Math.PI * 2;
      for (let k = 0; k < ringCount; k++) {
        const ang = startAngle + (k / ringCount) * Math.PI * 2 + jitter(0.35);
        const dist = tierRadius * (ringCount === 1 ? 0 : 0.42 + rand() * 0.14);
        push(
          Math.cos(ang) * dist,
          tierY + jitter(0.07),
          Math.sin(ang) * dist,
          tierRadius * (0.62 + rand() * 0.14),
          0.25 + t * 0.75,
          0.42 + t * 0.2,
        );
      }
    }
    return lobes;
  }

  if (species === 'willow') {
    // Weide: flacher Schirm oben plus hängende Außen-Cluster, die
    // deutlich unter die Kronenmitte fallen (Vorhang statt Kugel).
    push(0, cy + 0.05, 0, cr * 0.82, 0, 0.58);
    push(jitter(0.3), cy + 0.34, jitter(0.3), cr * 0.68, 0.35, 0.55);
    const startAngle = rand() * Math.PI * 2;
    const mainCount = 6;
    for (let i = 0; i < mainCount; i++) {
      const ang = startAngle + (i / mainCount) * Math.PI * 2 + jitter(0.24);
      const dist = cr * (0.66 + rand() * 0.2);
      push(
        Math.cos(ang) * dist,
        cy + 0.02 + rand() * 0.3,
        Math.sin(ang) * dist,
        cr * (0.52 + rand() * 0.14),
        0.6,
        0.6,
      );
      // Hängender Vorhang-Cluster am selben Ast, länglich nach unten
      push(
        Math.cos(ang) * dist * 1.08,
        cy - 0.62 - rand() * 0.3,
        Math.sin(ang) * dist * 1.08,
        cr * (0.34 + rand() * 0.1),
        1,
        1.35,
      );
    }
    push(jitter(0.25), cy + cr * 0.48, jitter(0.25), cr * 0.6, 0.85, 0.58);
    return lobes;
  }

  // Dunkler Kern (Tiefenstaffelung, füllt Lücken von innen)
  push(0, cy - 0.12, 0, cr * 0.86, 0);
  push(jitter(0.3), cy + 0.18, jitter(0.3), cr * 0.72, 0.15);
  // Tragende Haupt-Cluster: Anzahl und Höhen je Seed verschieden,
  // ein Cluster dominiert (Hauptast), gegenüber bleibt eine Lücke.
  const mainCount = 5 + Math.floor(rand() * 2); // 5-6
  const startAngle = rand() * Math.PI * 2;
  const dominant = Math.floor(rand() * mainCount);
  for (let i = 0; i < mainCount; i++) {
    const ang = startAngle + (i / mainCount) * Math.PI * 2 + jitter(0.3);
    const dist = cr * (0.58 + rand() * 0.24);
    push(
      Math.cos(ang) * dist,
      cy - 0.34 + rand() * 0.55,
      Math.sin(ang) * dist,
      cr * (0.54 + rand() * 0.16) * (i === dominant ? 1.18 : 1),
      0.5 + rand() * 0.18,
    );
  }
  // Krone oben, leicht zur Lichtseite versetzt
  push(leanX + jitter(0.22), cy + cr * 0.52, leanZ + jitter(0.22), cr * 0.66, 0.8);
  // Kleine helle Außen-Cluster: unregelmäßige Silhouette mit Lücken,
  // einzelne Triebe ragen weiter heraus als der Rest.
  const outerCount = 4 + Math.floor(rand() * 3); // 4-6
  for (let i = 0; i < outerCount; i++) {
    const ang = startAngle + 0.6 + (i / outerCount) * Math.PI * 2 + jitter(0.38);
    const dist = cr * (0.9 + rand() * 0.34);
    push(
      Math.cos(ang) * dist,
      cy - 0.18 + rand() * 0.72,
      Math.sin(ang) * dist,
      cr * (0.32 + rand() * 0.15),
      1,
    );
  }
  return lobes;
}

/**
 * Blatt-Hülle: viele einzelne Blätter auf der Oberfläche der
 * Cluster aus {@link resolveCrownLobeLayout} (oder einem eigenen
 * Layout, z. B. dem Heldenbaum). Eine gemergte Geometrie = ein
 * Draw Call bzw. in die Krone gemergt gar keiner extra.
 */
export function createLeafShellGeometry(
  lobes: readonly CrownLobeSpec[],
  seed = 1,
  leafCount = 120,
  leafLength = 0.19,
): THREE.BufferGeometry {
  const count = THREE.MathUtils.clamp(Math.round(leafCount), 0, 900);
  if (count === 0 || lobes.length === 0) {
    const empty = new THREE.BufferGeometry();
    empty.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([], 3),
    );
    empty.setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
    empty.setAttribute('uv', new THREE.Float32BufferAttribute([], 2));
    empty.setAttribute('color', new THREE.Float32BufferAttribute([], 3));
    empty.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0);
    return empty;
  }

  const rand = vegetationRandom(seed * 57 + 11);
  const blade = createLeafBladeGeometry(leafLength, leafLength * 0.48);
  // Gewichtung nach Cluster-Oberfläche und Tiefe (außen mehr Blätter)
  const weights = lobes.map(
    (l) => l.scale[0] * l.scale[2] * (0.35 + l.depth),
  );
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);

  const parts: THREE.BufferGeometry[] = [];
  const dir = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const zAxis = new THREE.Vector3();
  const xAxis = new THREE.Vector3();
  const yAxis = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const matrix = new THREE.Matrix4();
  const rollMatrix = new THREE.Matrix4();

  for (let i = 0; i < count; i++) {
    let pick = rand() * totalWeight;
    let lobe = lobes[0];
    for (let li = 0; li < lobes.length; li++) {
      pick -= weights[li];
      if (pick <= 0) {
        lobe = lobes[li];
        break;
      }
    }
    // Richtung auf der Cluster-Oberfläche, Unterseite ausgedünnt
    const theta = rand() * Math.PI * 2;
    const yDir = -0.45 + rand() * 1.45;
    const horiz = Math.sqrt(Math.max(0, 1 - yDir * yDir));
    dir.set(Math.cos(theta) * horiz, yDir, Math.sin(theta) * horiz);
    pos.set(
      lobe.pos[0] + dir.x * lobe.scale[0] * 0.97,
      lobe.pos[1] + dir.y * lobe.scale[1] * 0.97,
      lobe.pos[2] + dir.z * lobe.scale[2] * 0.97,
    );
    // Blatt zeigt nach außen und hängt je Blatt verschieden herab
    // (oben eher aufrecht zum Licht, unten stärker hängend).
    zAxis.copy(dir);
    zAxis.y -= 0.22 + rand() * 0.38 + Math.max(0, -dir.y) * 0.25;
    zAxis.normalize();
    xAxis.crossVectors(up, zAxis);
    if (xAxis.lengthSq() < 0.001) xAxis.set(1, 0, 0);
    xAxis.normalize();
    yAxis.crossVectors(zAxis, xAxis).normalize();
    const leafScale = 0.72 + rand() * 0.68;
    matrix.makeBasis(
      xAxis.multiplyScalar(leafScale * (0.85 + rand() * 0.3)),
      yAxis.multiplyScalar(leafScale),
      zAxis.multiplyScalar(leafScale),
    );
    rollMatrix.makeRotationZ((rand() * 2 - 1) * 0.9);
    matrix.multiply(rollMatrix);
    matrix.setPosition(pos);
    const leaf = blade.clone();
    leaf.applyMatrix4(matrix);
    // Farbvariation je Einzelblatt: Tiefe (innen dunkler/kühler),
    // Zufalls-Nuance und Warm/Kühl-Achse. Vorher hatten alle
    // Blätter exakt dieselben Vertexfarben – die Hülle wirkte wie
    // ein gleichmäßig gefärbter Kunststoff-Belag.
    const leafColor = leaf.attributes.color as THREE.BufferAttribute;
    const depthShade = THREE.MathUtils.lerp(0.72, 1.08, lobe.depth);
    const nuance = 0.86 + rand() * 0.3;
    const warm = (rand() * 2 - 1) * 0.09;
    const sunSide = 0.92 + Math.max(0, dir.y) * 0.16;
    const mul = depthShade * nuance * sunSide;
    for (let v = 0; v < leafColor.count; v++) {
      leafColor.setXYZ(
        v,
        leafColor.getX(v) * mul * (1 + warm),
        leafColor.getY(v) * mul,
        leafColor.getZ(v) * mul * (1 - warm),
      );
    }
    parts.push(leaf);
  }
  blade.dispose();

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Weiches Moos-Kissen mit unregelmäßigem Rand und Farbverlauf
 * (dunkler Rand, hellere Mitte) für Wurzelbereiche und Nordseiten.
 */
export function createMossCushionGeometry(seed = 1): THREE.BufferGeometry {
  const rand = vegetationRandom(seed * 13 + 3);
  const phase = rand() * Math.PI * 2;
  const geo = new THREE.IcosahedronGeometry(0.32, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const rim =
      1 +
      0.24 * Math.sin(ang * 3 + phase) +
      0.13 * Math.cos(ang * 5 - phase) +
      0.07 * Math.sin(ang * 9 + phase * 2.0);
    const bump = 1 + 0.16 * Math.sin(x * 14 + phase) * Math.cos(z * 12);
    pos.setXYZ(
      i,
      x * rim * 1.18,
      (y < 0 ? 0 : y * 0.24) * bump,
      z * rim * 0.96,
    );
    const center = THREE.MathUtils.clamp(1 - Math.hypot(x, z) / 0.34, 0, 1);
    // Fleckige Polster statt gleichmäßigem Farbverlauf.
    const patch =
      0.92 + 0.14 * Math.sin(x * 21 + phase * 3.0) * Math.cos(z * 19 - phase);
    const shade = THREE.MathUtils.lerp(0.78, 1.14, center) * patch;
    colors[i * 3] = shade * 0.94;
    colors[i * 3 + 1] = shade * 1.05;
    colors[i * 3 + 2] = shade * 0.9;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // Icosahedron-UVs klemmen an den Polen; Box-Projektion in
  // Weltmaß gibt gleichmäßige Moos-Texeldichte.
  applyBoxProjectedUvs(geo, MOSS_TILE_METERS, seed);
  smoothVertexNormals(geo);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Gefallenes Blatt / Blütenblatt am Boden: gebogene Blattform mit
 * Rippe, flach liegend (lokal XZ-Ebene), Farbverlauf Basis→Spitze.
 */
export function createFallenLeafGeometry(seed = 1): THREE.BufferGeometry {
  const rand = vegetationRandom(seed * 7 + 1);
  const geo = createLeafBladeGeometry(0.13, 0.075);
  geo.rotateX(-Math.PI / 2 + (rand() - 0.5) * 0.12);
  geo.translate(0, 0.008, -0.05);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Blüten-/Beeren-Tupfen auf Büschen: tropfenförmige, gerippte
 * Knospen mit Kelchstern in organischer Verteilung statt
 * gleicher Kugeln auf festen Punkten. Farbe kommt von der Instanz.
 */
export function createShrubAccentClusterGeometry(
  seed = 1,
  // Low-End-LOD (Perf-Pass 4, Paket C): weniger Knospen je Busch
  // (11 → 6 ≈ −45 % Dreiecke), Default unverändert.
  budCount = 11,
): THREE.BufferGeometry {
  const rand = vegetationRandom(seed * 19 + 5);
  const parts: THREE.BufferGeometry[] = [];
  const count = Math.max(1, Math.round(budCount));
  for (let i = 0; i < count; i++) {
    const theta = rand() * Math.PI * 2;
    const yDir = -0.15 + rand() * 1.1;
    const horiz = Math.sqrt(Math.max(0, 1 - yDir * yDir));
    const radius = 0.032 + rand() * 0.03;
    const cx = Math.cos(theta) * horiz * 0.47;
    const cy = 0.31 + yDir * 0.25;
    const cz = Math.sin(theta) * horiz * 0.45;
    // Tropfenförmige Knospe/Beere mit fünf Längsrippen statt Kugel:
    // unten breit, zur Spitze verjüngt, leicht nach außen geneigt.
    const bud = new THREE.SphereGeometry(radius, 8, 6);
    const pos = bud.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    for (let v = 0; v < pos.count; v++) {
      const x = pos.getX(v);
      const y = pos.getY(v);
      const z = pos.getZ(v);
      const t = THREE.MathUtils.clamp((y / radius + 1) / 2, 0, 1);
      const ang = Math.atan2(z, x);
      const rib = 1 + 0.07 * Math.sin(ang * 5 + seed);
      const taper = 1 - Math.pow(t, 2.2) * 0.42;
      pos.setXYZ(v, x * rib * taper, y * 1.22, z * rib * taper);
      const shade = THREE.MathUtils.lerp(0.72, 1.16, t);
      colors[v * 3] = shade;
      colors[v * 3 + 1] = shade * 0.99;
      colors[v * 3 + 2] = shade * 0.98;
    }
    bud.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    bud.computeVertexNormals();
    bud.rotateZ(Math.cos(theta) * 0.35);
    bud.rotateX(-Math.sin(theta) * 0.35);
    bud.translate(cx, cy, cz);
    parts.push(bud);
    // Kelchstern aus fünf kleinen Blättern unter jeder Knospe
    for (let k = 0; k < 5; k++) {
      const sepal = createLeafBladeGeometry(radius * 1.15, radius * 0.62);
      const sc = sepal.attributes.color as THREE.BufferAttribute;
      for (let v = 0; v < sc.count; v++) {
        sc.setXYZ(v, sc.getX(v) * 0.42, sc.getY(v) * 0.5, sc.getZ(v) * 0.4);
      }
      sepal.rotateX(0.85);
      sepal.rotateY((k / 5) * Math.PI * 2 + theta);
      sepal.translate(cx, cy - radius * 1.05, cz);
      parts.push(sepal);
    }
  }
  const normalized = parts.map((part) => ensureNonIndexedUniform(part));
  const merged = mergeGeometries(normalized, false);
  parts.forEach((part) => part.dispose());
  normalized.forEach((part) => part.dispose());
  applyBoxProjectedUvs(merged, FOLIAGE_TILE_METERS, seed);
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Natürlicher Fels (Paket B: Archetypen/Bruchflächen/Risse/Gesteins-
 * arten in rockGeometries.ts statt einheitlichem Ellipsoid).
 * Signatur + Maßvertrag bleiben kompatibel.
 */
export function createOrganicBoulderGeometry(
  seed = 1,
  radius = 0.44,
  detail = 3,
  options: RockGeometryOptions = {},
): THREE.BufferGeometry {
  return createRockGeometry(seed, radius, detail, options);
}

/** Flussgeröll/Kiesel (Paket B, siehe rockGeometries.ts). */
export function createOrganicPebbleGeometry(
  seed = 1,
  radius = 0.16,
  detail = 2,
  options: RockGeometryOptions = {},
): THREE.BufferGeometry {
  return createPebbleGeometry(seed, radius, detail, options);
}

/**
 * Fluss-Trittstein: Krone bei y≈0, Fuß bei y=-1 (Paket B).
 */
export function createRiverSteppingStoneGeometry(
  seed = 1,
  detail = 3,
  options: RockGeometryOptions = {},
): THREE.BufferGeometry {
  return createRiverSteppingStoneRockGeometry(seed, detail, options);
}

/**
 * Wurzelhals-/Erdhügel-Scheibe um den Stammfuß: unregelmäßiger,
 * flacher Hügel mit dunkler Erde innen, Moosring in der Mitte und
 * auslaufendem Rand. Wird in die Stamm-Geometrie gemergt (kein
 * Extra-Draw-Call); Vertexfarben sind Multiplikatoren auf die
 * Rindenfarbe (dunkel-oliv = beschattete Erde/Moos). Ohne sie
 * steckte der Stamm mit harter Schnittkante im Boden – besonders
 * sichtbar, weil Szenerie-Bäume 6-14 cm eingesunken platziert
 * werden (Hang-Sicherheit) und der Wurzelanlauf dann vergraben ist.
 */
export function createTreeRootCollarGeometry(
  seed = 1,
  radius = 0.74,
): THREE.BufferGeometry {
  const rand = vegetationRandom(seed * 47 + 5);
  const phaseA = rand() * Math.PI * 2;
  const phaseB = rand() * Math.PI * 2;
  const segments = 30;
  const rings = 4;
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  // Zentrum
  positions.push(0, 0.145, 0);
  colors.push(0.42, 0.5, 0.36);
  for (let ring = 1; ring <= rings; ring++) {
    const t = ring / rings; // 0 innen -> 1 Rand
    for (let i = 0; i < segments; i++) {
      const ang = (i / segments) * Math.PI * 2;
      const rim =
        1 +
        0.16 * Math.sin(ang * 3 + phaseA) +
        0.09 * Math.cos(ang * 5 + phaseB) +
        0.05 * Math.sin(ang * 8 - phaseA);
      const r = radius * Math.pow(t, 0.82) * rim;
      // Hügelprofil: innen angehoben, Rand läuft in den Boden aus
      const y = 0.145 * Math.pow(1 - t, 1.6) + 0.012;
      positions.push(Math.cos(ang) * r, y, Math.sin(ang) * r);
      // Erde (innen, dunkel-warm) -> Moos (Mitte) -> Boden (Rand)
      const mossBand = Math.sin(Math.min(1, t * 1.15) * Math.PI);
      const patch = 0.9 + 0.18 * Math.sin(ang * 7 + phaseB + t * 6);
      colors.push(
        (0.44 + mossBand * -0.06 + t * 0.2) * patch,
        (0.5 + mossBand * 0.22 + t * 0.12) * patch,
        (0.36 + mossBand * -0.02 + t * 0.16) * patch,
      );
    }
  }
  for (let i = 0; i < segments; i++) {
    indices.push(0, 1 + ((i + 1) % segments), 1 + i);
  }
  for (let ring = 0; ring < rings - 1; ring++) {
    const inner = 1 + ring * segments;
    const outer = inner + segments;
    for (let i = 0; i < segments; i++) {
      const next = (i + 1) % segments;
      indices.push(inner + i, outer + next, outer + i);
      indices.push(inner + i, inner + next, outer + next);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  // Große Kachel: Rindentextur wird zur weichen Schattierung statt
  // Furchen auf dem Erdhügel zu zeigen.
  applyBoxProjectedUvs(geo, 2.6, seed);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

export interface SculptedTreeTrunkOptions {
  species?: TreeSpeciesKind;
  /** Segmentdichte (1 = reduziert für ferne/niedrige Stufe). */
  detail?: number;
}

/**
 * Organischer Baumstamm mit Wurzelanläufen, Hauptästen und
 * Verzweigungen zweiter Ordnung. Jeder Seed ergibt eine eigene,
 * deterministische Wuchsform (Neigung, Astwinkel, Wurzellängen);
 * die Art steuert Proportionen (Birke schlank/hoch, Blütenbaum
 * niedrig/ausladend). Ohne Artangabe bleiben die bisherigen
 * Proportionen erhalten. Vertexfarben: Fuß-AO + Nordseiten-Moos.
 */
export function createSculptedTreeTrunkGeometry(
  seed = 1,
  options: SculptedTreeTrunkOptions = {},
): THREE.BufferGeometry {
  const species = options.species ?? 'generic';
  const params = TREE_SPECIES[species];
  const detail = options.detail ?? 2;
  const rand = vegetationRandom(seed * 41 + species.length * 3);
  const parts: THREE.BufferGeometry[] = [];
  const h = params.trunkHeight;
  // Nadelbäume wachsen gerade, Weiden krumm – Neigung je Art.
  const leanAmp = species === 'conifer' ? 0.03 : species === 'willow' ? 0.13 : 0.09;
  const leanX = (rand() * 2 - 1) * leanAmp;
  const leanZ = (rand() * 2 - 1) * leanAmp;
  // detail 0 = Fern-LOD fürs Low-End-Profil (Horizontwald):
  // weniger Segmente, gleiche Wuchsform/Silhouette.
  // detail -1 = reine Fern-Silhouette (nur Low, Horizontwald ab
  // ~27 m): keine Zweige 2. Ordnung, grobe Röhren — am Horizont
  // zählt die Kronenform, nicht die Astverzweigung.
  const radial = detail >= 2 ? 11 : detail === 1 ? 8 : detail === 0 ? 6 : 5;

  // Stamm mit leichter S-Kurve statt gerader Röhre
  parts.push(
    createTaperedBranchGeometry(
      [
        [0, -0.06, 0],
        [leanX * 0.4, h * 0.32, leanZ * 0.4],
        [-leanX * 0.35, h * 0.64, -leanZ * 0.3],
        [leanX * 0.55, h * 0.88, leanZ * 0.5],
        [leanX * 0.7, h, leanZ * 0.65],
      ],
      params.trunkRadius,
      params.trunkRadius * 0.38,
      {
        tubularSegments: detail >= 2 ? 16 : detail === 1 ? 10 : detail === 0 ? 7 : 5,
        radialSegments: radial,
        rootFlare: 0.55,
        ridgeAmplitude:
          species === 'birch' ? 0.02 : species === 'conifer' ? 0.065 : 0.05,
        ridgeCount: species === 'birch' ? 5 : species === 'conifer' ? 11 : 8,
        seed,
        mossAmount: species === 'birch' ? 0.35 : 0.8,
      },
    ),
  );

  // Hauptäste mit je 1–2 Zweigen zweiter Ordnung in die Krone.
  // Nadelbaum: viele waagerechte Quirläste in Etagen; Weide: wenige,
  // stark ausladende, erst steigende dann hängende Äste.
  const boughCountRaw =
    species === 'conifer' ? 9 + Math.floor(rand() * 3) : 4 + Math.floor(rand() * 3);
  const boughCount = detail < 0 ? Math.min(boughCountRaw, 4) : boughCountRaw;
  const startAngle = rand() * Math.PI * 2;
  for (let b = 0; b < boughCount; b++) {
    const ang =
      startAngle + (b / boughCount) * Math.PI * 2 + (rand() * 2 - 1) * 0.35;
    const baseY =
      species === 'conifer'
        ? h * (0.4 + (b / boughCount) * 0.52)
        : h * (params.branchBase + rand() * 0.2);
    const reach =
      species === 'conifer'
        ? (0.95 - (b / boughCount) * 0.45 + rand() * 0.12) * params.spread
        : (0.72 + rand() * 0.34) * params.spread;
    const rise =
      species === 'birch'
        ? 0.95
        : species === 'conifer'
          ? 0.12
          : species === 'willow'
            ? 0.5
            : 0.72;
    const mid: [number, number, number] = [
      Math.cos(ang) * reach * 0.52,
      baseY + reach * rise * 0.52,
      Math.sin(ang) * reach * 0.52,
    ];
    const tip: [number, number, number] = [
      Math.cos(ang) * reach,
      baseY +
        reach * rise * (0.92 + rand() * 0.18) -
        (species === 'willow' ? reach * 0.34 : 0),
      Math.sin(ang) * reach,
    ];
    const boughRadius = params.trunkRadius * (0.34 + rand() * 0.1);
    parts.push(
      createTaperedBranchGeometry(
        [
          // Astansatz taucht in den Stamm ein (Astkragen statt
          // aufgesetzter Röhre mit sichtbarer Schnittkante).
          [leanX * 0.3, baseY - 0.1, leanZ * 0.3],
          [
            Math.cos(ang) * reach * 0.2,
            baseY + reach * rise * 0.16,
            Math.sin(ang) * reach * 0.2,
          ],
          mid,
          tip,
        ],
        boughRadius * 1.22,
        boughRadius * 0.32,
        {
          tubularSegments: detail >= 2 ? 9 : detail === 1 ? 6 : detail === 0 ? 4 : 3,
          radialSegments: detail >= 2 ? 8 : detail === 1 ? 6 : detail === 0 ? 5 : 4,
          ridgeAmplitude: 0.04,
          seed: seed + b * 1.3,
          mossAmount: 0.25,
        },
      ),
    );
    const twigCount = detail >= 2 ? 2 : detail === 1 || detail === 0 ? 1 : 0;
    for (let tw = 0; tw < twigCount; tw++) {
      const twigAng = ang + (rand() * 2 - 1) * 0.85;
      const twigReach = reach * (0.34 + rand() * 0.2);
      const from = tw === 0 ? mid : tip;
      parts.push(
        createTaperedBranchGeometry(
          [
            from,
            [
              from[0] + Math.cos(twigAng) * twigReach * 0.55,
              from[1] + twigReach * 0.42,
              from[2] + Math.sin(twigAng) * twigReach * 0.55,
            ],
            [
              from[0] + Math.cos(twigAng) * twigReach,
              from[1] + twigReach * (0.72 + rand() * 0.25),
              from[2] + Math.sin(twigAng) * twigReach,
            ],
          ],
          boughRadius * 0.42,
          0.012,
          {
            tubularSegments: detail === 0 ? 4 : 6,
            radialSegments: detail === 0 ? 4 : 6,
            ridgeAmplitude: 0.03,
            seed: seed + b * 2.1 + tw,
          },
        ),
      );
      // Zweig dritter Ordnung (nur Nahdetail): feine Verzweigung
      // Richtung Kronenrand, eher waagerecht/hängend als aufrecht,
      // damit die Krone nicht höher wird als bisher.
      if (detail >= 2 && species !== 'conifer') {
        const fineAng = twigAng + (rand() * 2 - 1) * 0.9;
        const fineReach = twigReach * (0.4 + rand() * 0.22);
        const fineFrom: [number, number, number] = [
          from[0] + Math.cos(twigAng) * twigReach * 0.8,
          from[1] + twigReach * 0.6,
          from[2] + Math.sin(twigAng) * twigReach * 0.8,
        ];
        parts.push(
          createTaperedBranchGeometry(
            [
              fineFrom,
              [
                fineFrom[0] + Math.cos(fineAng) * fineReach,
                fineFrom[1] +
                  fineReach * (species === 'willow' ? -0.32 : 0.14),
                fineFrom[2] + Math.sin(fineAng) * fineReach,
              ],
            ],
            0.016,
            0.006,
            {
              tubularSegments: 4,
              radialSegments: 5,
              ridgeAmplitude: 0.02,
              seed: seed + b * 3.7 + tw * 1.9,
            },
          ),
        );
      }
    }
  }

  // Wurzelanläufe: ungleich lange, in den Boden auslaufende Wurzeln
  const rootCountRaw = 5 + Math.floor(rand() * 3); // 5–7
  const rootCount = detail < 0 ? 3 : rootCountRaw;
  const rootStart = rand() * Math.PI * 2;
  for (let r = 0; r < rootCount; r++) {
    const ang =
      rootStart + (r / rootCount) * Math.PI * 2 + (rand() * 2 - 1) * 0.3;
    const reach = 0.5 + rand() * 0.34;
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    parts.push(
      createTaperedBranchGeometry(
        [
          [cos * params.trunkRadius * 0.55, 0.46 + rand() * 0.14, sin * params.trunkRadius * 0.55],
          [cos * reach * 0.55, 0.14, sin * reach * 0.55],
          [cos * reach, 0.015, sin * reach],
          [cos * (reach + 0.22), -0.07, sin * (reach + 0.22)],
        ],
        params.trunkRadius * 0.42,
        0.018,
        {
          tubularSegments: detail < 0 ? 3 : detail === 0 ? 5 : 8,
          radialSegments: detail < 0 ? 4 : detail === 0 ? 5 : 7,
          ridgeAmplitude: 0.05,
          seed: seed + r * 0.7,
          mossAmount: 0.9,
        },
      ),
    );
    // Seitenwurzeln zweiter Ordnung, flach in den Boden auslaufend:
    // bricht die gleichmäßige Wurzel-Sternform und verankert den
    // Stamm optisch im Erdreich statt aufgesetzt zu wirken.
    if (detail >= 2) {
      for (let side = -1; side <= 1; side += 2) {
        const rootletAng = ang + side * (0.42 + rand() * 0.3);
        const rootletReach = reach * (0.55 + rand() * 0.3);
        const rc = Math.cos(rootletAng);
        const rs = Math.sin(rootletAng);
        parts.push(
          createTaperedBranchGeometry(
            [
              [cos * reach * 0.42, 0.09, sin * reach * 0.42],
              [rc * rootletReach * 0.7, 0.025, rs * rootletReach * 0.7],
              [rc * rootletReach, -0.05, rs * rootletReach],
            ],
            params.trunkRadius * 0.16,
            0.008,
            {
              tubularSegments: 5,
              radialSegments: 5,
              ridgeAmplitude: 0.04,
              seed: seed + r * 1.3 + side,
              mossAmount: 0.95,
            },
          ),
        );
      }
    }
  }

  // Erdhügel/Wurzelhals für organischen Bodenanschluss (s. o.)
  parts.push(
    createTreeRootCollarGeometry(
      seed,
      0.62 + params.trunkRadius * 0.55,
    ),
  );

  const normalized = parts.map((p) => ensureNonIndexedUniform(p));
  const merged = mergeGeometries(normalized, false);
  parts.forEach((p) => p.dispose());
  normalized.forEach((p) => p.dispose());
  smoothVertexNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Blatt-Cluster verformen und einfärben: mehrfrequente Wölbung
 * (keine Kugel-Silhouette), abgeflachte Unterseite, Vertexfarben mit
 * Tiefenstaffelung – innen/ unten kühl-dunkel, außen/oben warm-hell,
 * plus feine Sprenkelung als Blattgruppen-Andeutung. Multiplikatoren
 * nahe 1, damit Material-/Instanzfarbe die Artfarbe bestimmt
 * (Blütenrosa wird nicht durch Grün verfälscht).
 */
function sculptFoliageLobe(
  geo: THREE.BufferGeometry,
  seed: number,
  depth: number,
  tint: number,
): void {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const s = seed * 1.93 + tint * 6.1;
  const puffAmp = 0.12 + depth * 0.09;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const len = Math.hypot(x, y, z) || 1;
    const nx = x / len;
    const ny = y / len;
    const nz = z / len;
    const puff =
      1 +
      puffAmp * Math.sin(nx * 3.4 + s) * Math.cos(nz * 3.1 - s * 0.8) +
      0.08 * Math.sin(ny * 4.6 + nx * 2.3 + s) +
      0.045 * Math.cos((nx + nz) * 7.4 - s) +
      0.022 * Math.sin(nx * 13.0 + ny * 11.0 + nz * 9.0);
    const yFactor = ny < 0 ? 0.72 : 0.92;
    pos.setXYZ(i, x * puff, y * puff * yFactor, z * puff);

    const heightNorm = THREE.MathUtils.clamp((ny + 1) * 0.5, 0, 1);
    // Blattgruppen-Sprenkelung in zwei Frequenzen statt einer:
    // grobe helle/dunkle Blattbüschel plus feines Korn.
    const speckle =
      0.95 +
      0.09 * Math.sin(nx * 9.0 + s * 2.0) * Math.cos(nz * 8.0 - s) +
      0.05 * Math.sin(nx * 21.0 + s * 3.0) * Math.cos(nz * 19.0 + ny * 7.0);
    const shade = crownLobeShade(depth, heightNorm, tint, speckle);
    // Schatten kühler, Licht wärmer (subtil, artfarb-neutral)
    const warm = heightNorm * depth;
    colors[i * 3] = shade * (0.94 + warm * 0.1);
    colors[i * 3 + 1] = shade * (0.99 + warm * 0.06);
    colors[i * 3 + 2] = shade * (1.03 - warm * 0.12);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

export interface SculptedTreeCrownOptions {
  species?: TreeSpeciesKind;
  /**
   * Einzelblätter auf der Cluster-Oberfläche, in dieselbe Geometrie
   * gemergt (kein Extra-Draw-Call). 0 = aus (Bestandsverhalten).
   * Material sollte dann `side: DoubleSide` nutzen.
   */
  leafCount?: number;
  leafLength?: number;
}

/**
 * Natürlich gewachsene Krone aus überlappenden Blatt-Clustern mit
 * Tiefenstaffelung (dunkler Kern, helle Außenschicht, Lücken in der
 * Silhouette) statt einfacher geometrischer Krone. Layout je Seed
 * und Art deterministisch verschieden; optional mit Einzelblatt-
 * Hülle für Nahansicht.
 */
export function createSculptedTreeCrownGeometry(
  seed = 1,
  canopyScale = 1,
  detail = 2,
  options: SculptedTreeCrownOptions = {},
): THREE.BufferGeometry {
  const species = options.species ?? 'generic';
  const lobes = resolveCrownLobeLayout(seed, species, canopyScale);
  const parts: THREE.BufferGeometry[] = lobes.map((lobe, idx) => {
    // Kleine Außen-Cluster brauchen weniger Unterteilung als der Kern
    const lobeDetail =
      lobe.depth > 0.9 ? Math.max(1, detail - 1) : clampDetail(detail, 3);
    const g = new THREE.IcosahedronGeometry(1, lobeDetail);
    sculptFoliageLobe(g, seed + idx * 0.37, lobe.depth, lobe.tint);
    g.rotateY(lobe.tint * Math.PI * 2);
    g.scale(lobe.scale[0], lobe.scale[1], lobe.scale[2]);
    g.translate(lobe.pos[0], lobe.pos[1], lobe.pos[2]);
    return g;
  });

  const leafCount = options.leafCount ?? 0;
  if (leafCount > 0) {
    const shell = createLeafShellGeometry(
      lobes,
      seed,
      leafCount,
      options.leafLength ?? 0.19,
    );
    parts.push(ensureNonIndexedUniform(shell));
    shell.dispose();
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  // Box-Projektion erst nach allen Cluster-Transforms: UVs in
  // lokalen Metern, keine Pol-Klemmung der Icosahedron-UVs und
  // gleiche Blatt-Texeldichte in Kern und Außen-Clustern.
  applyBoxProjectedUvs(merged, FOLIAGE_TILE_METERS, seed);
  smoothVertexNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Single sculpted organic foliage lobe for bespoke hero trees (e.g. Treehouse oak, Secret Grove).
 */
export function createOrganicFoliageLobeGeometry(
  seed = 1,
  radius = 1,
  detail = 3,
): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, clampDetail(detail));
  const rand = vegetationRandom(seed * 3.7);
  sculptFoliageLobe(geo, seed, 0.72, rand());
  applyBoxProjectedUvs(geo, FOLIAGE_TILE_METERS, seed);
  smoothVertexNormals(geo);
  geo.computeBoundingSphere();
  return geo;
}

export interface OrganicShrubOptions {
  /** Einzelblätter auf der Oberfläche, in die Geometrie gemergt. */
  leafCount?: number;
}

/**
 * Organischer Busch aus mehreren, je Seed verschieden angeordneten
 * Blatt-Clustern (dunkler Kern, helle Außenschicht) statt einer
 * Kugel. Grundmaß bleibt wie bisher (~1,1 m breit, ~0,7 m hoch),
 * damit Bestandplatzierungen und Kollisionen passen.
 */
export function createOrganicShrubGeometry(
  seed = 1,
  detail = 2,
  options: OrganicShrubOptions = {},
): THREE.BufferGeometry {
  const rand = vegetationRandom(seed * 23 + 2);
  const lobes: CrownLobeSpec[] = [
    {
      pos: [0, 0.3, 0],
      scale: [0.5, 0.38, 0.48],
      depth: 0.1,
      tint: rand(),
    },
  ];
  const ringCount = 5 + Math.floor(rand() * 3); // 5–7
  const startAngle = rand() * Math.PI * 2;
  for (let i = 0; i < ringCount; i++) {
    const ang =
      startAngle + (i / ringCount) * Math.PI * 2 + (rand() * 2 - 1) * 0.3;
    const dist = 0.26 + rand() * 0.1;
    const radius = 0.27 + rand() * 0.1;
    lobes.push({
      pos: [
        Math.cos(ang) * dist,
        0.18 + rand() * 0.16,
        Math.sin(ang) * dist,
      ],
      scale: [radius, radius * (0.72 + rand() * 0.2), radius],
      depth: 0.55 + rand() * 0.45,
      tint: rand(),
    });
  }
  // Flacher, dunkler Bodensaum: verdeckt die schwebende Unterkante
  // der Ring-Cluster und stellt den Bodenkontakt her (Schattenzone
  // unter dem Busch statt sichtbarer Lücke zum Erdreich).
  lobes.push({
    pos: [(rand() * 2 - 1) * 0.08, 0.07, (rand() * 2 - 1) * 0.08],
    scale: [0.52, 0.13, 0.5],
    depth: 0.05,
    tint: rand(),
  });
  // Ein höherer Trieb bricht die gleichmäßige Kuppelform
  lobes.push({
    pos: [(rand() * 2 - 1) * 0.2, 0.46 + rand() * 0.08, (rand() * 2 - 1) * 0.2],
    scale: [0.27, 0.23, 0.27],
    depth: 0.9,
    tint: rand(),
  });

  const parts: THREE.BufferGeometry[] = lobes.map((lobe, idx) => {
    const g = new THREE.IcosahedronGeometry(
      1,
      lobe.depth < 0.2 ? clampDetail(detail, 3) : Math.max(1, detail - 1),
    );
    sculptFoliageLobe(g, seed + idx * 0.53, lobe.depth, lobe.tint);
    g.rotateY(lobe.tint * Math.PI * 2);
    g.scale(lobe.scale[0], lobe.scale[1], lobe.scale[2]);
    g.translate(lobe.pos[0], lobe.pos[1], lobe.pos[2]);
    return g;
  });

  const leafCount = options.leafCount ?? 0;
  if (leafCount > 0) {
    const shell = createLeafShellGeometry(lobes, seed, leafCount, 0.13);
    parts.push(ensureNonIndexedUniform(shell));
    shell.dispose();
  }

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  applyBoxProjectedUvs(merged, FOLIAGE_TILE_METERS, seed);
  smoothVertexNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Grasbüschel aus gebogenen, gefalteten Halmen (V-Querschnitt mit
 * Mittelrippe) in je Seed verschiedener Höhe, Neigung und
 * Farbnuance – Wurzel dunkel, Spitze hell, einzelne Halme
 * gelbgrün oder salbeifarben statt einheitlichem Grün.
 */
export function createOrganicGrassClusterGeometry(
  bladeCount = 5,
  seed = 1,
): THREE.BufferGeometry {
  const rand = vegetationRandom(seed * 29 + 4);
  const count = THREE.MathUtils.clamp(Math.round(bladeCount), 3, 12);
  const blades: THREE.BufferGeometry[] = [];
  const rootColor = new THREE.Color('#446636');
  const tipColors = [
    new THREE.Color('#a8cf7c'),
    new THREE.Color('#93c46e'),
    new THREE.Color('#c2d488'),
    new THREE.Color('#7fb069'),
  ];
  const temp = new THREE.Color();

  for (let b = 0; b < count; b++) {
    const angle = b * 2.39996 + (rand() * 2 - 1) * 0.5; // Goldwinkel + Jitter
    // Höhenklassen: kurze Füllhalme, normale Halme, wenige hohe
    // überhängende Samenhalme statt einheitlicher Büschelhöhe.
    const heightClass = rand();
    const h =
      heightClass < 0.3
        ? 0.17 + rand() * 0.08
        : heightClass > 0.85
          ? 0.36 + rand() * 0.09
          : 0.24 + rand() * 0.15;
    const w = 0.04 + rand() * 0.018;
    const bend = (0.05 + rand() * 0.07) * (heightClass > 0.85 ? 1.7 : 1);
    const twist = (rand() * 2 - 1) * 0.5;
    const dist = 0.012 + rand() * 0.032;
    const tipColor = tipColors[Math.floor(rand() * tipColors.length)];

    const geom = new THREE.PlaneGeometry(w, h, 2, 2);
    geom.translate(0, h * 0.5, 0);
    const pos = geom.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = THREE.MathUtils.clamp(y / h, 0, 1);
      const taperedX = x * (1 - t * 0.9);
      const ridge = Math.abs(x) < w * 0.01 ? 0.011 * (1 - t * 0.6) : 0;
      const bendZ = t * t * bend + ridge;
      const twistX = taperedX * Math.cos(twist * t) - bendZ * Math.sin(twist * t) * 0.4;
      pos.setXYZ(i, twistX, y - t * t * bend * 0.22, bendZ);

      temp.copy(rootColor).lerp(tipColor, Math.pow(t, 0.85));
      if (heightClass > 0.85 && t > 0.78) {
        // Strohfarbene Samenähre an der Spitze hoher Halme.
        temp.lerp(new THREE.Color('#d8c488'), (t - 0.78) * 2.6);
      }
      const ridgeLight = Math.abs(x) < w * 0.01 ? 1.08 : 0.96;
      colors[i * 3] = temp.r * ridgeLight;
      colors[i * 3 + 1] = temp.g * ridgeLight;
      colors[i * 3 + 2] = temp.b * ridgeLight;
    }
    geom.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    // UV von 0..1 (ganze Textur auf 4-cm-Halm = Matsch) auf
    // Weltmaß: der Halm tastet nur einen kleinen Texturausschnitt ab.
    const guv = geom.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < guv.count; i++) {
      guv.setXY(i, (guv.getX(i) * w) / FOLIAGE_TILE_METERS, (guv.getY(i) * h) / FOLIAGE_TILE_METERS);
    }
    geom.rotateY(angle);
    geom.translate(Math.cos(angle) * dist, 0, Math.sin(angle) * dist);
    geom.computeVertexNormals();
    blades.push(geom);
  }

  const merged = mergeGeometries(blades, false);
  blades.forEach((g) => g.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Waldfarn-Rosette: bogenförmige Wedel mit V-Faltung, gezähntem
 * Blättchen-Rand und Farbverlauf von dunkler Basis zu heller
 * Spitze; Länge und Winkel je Seed verschieden.
 */
export function createOrganicFernGeometry(
  frondCount = 6,
  seed = 1,
): THREE.BufferGeometry {
  const rand = vegetationRandom(seed * 17 + 6);
  const count = THREE.MathUtils.clamp(Math.round(frondCount), 4, 12);
  const fronds: THREE.BufferGeometry[] = [];
  const baseColor = new THREE.Color('#33582f');
  const tipColor = new THREE.Color('#83b562');
  const tmp = new THREE.Color();
  const startAngle = rand() * Math.PI * 2;

  for (let f = 0; f < count; f++) {
    const ang =
      startAngle + (f / count) * Math.PI * 2 + (rand() * 2 - 1) * 0.18;
    // Jeder dritte Wedel ist ein junger, aufrechterer und hellerer
    // Austrieb aus der Rosettenmitte statt gleich alter Wedel.
    const young = f % 3 === 2;
    const len = (0.36 + rand() * 0.15) * (young ? 0.62 : 1);
    const width = (0.13 + rand() * 0.035) * (young ? 0.78 : 1);
    const g = new THREE.PlaneGeometry(width, len, 2, 6);
    g.translate(0, len * 0.5, 0);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const t = THREE.MathUtils.clamp(y / len, 0, 1);
      // Breite: an der Basis schmal, Mitte breit, Spitze auslaufend;
      // Sägezahn simuliert die Fiederblättchen
      const widthEnv =
        Math.sin(Math.min(1, t * 1.12) * Math.PI) * (1 - t * 0.3);
      const serrate = 1 + 0.22 * Math.sin(t * Math.PI * 9 + f);
      const isRib = Math.abs(x) < width * 0.01;
      const fold = isRib ? 0.014 * (1 - t) : -Math.abs(x) * 0.32;
      // Wedel steigt auf und neigt sich dann nach außen herab
      const out = Math.pow(t, 1.3) * len * (young ? 0.38 : 0.74);
      const up = len * (t * (young ? 1.08 : 0.92) - 0.52 * Math.pow(t, 2.3));
      pos.setXYZ(i, x * widthEnv * serrate, up, out + fold);

      tmp.copy(baseColor).lerp(tipColor, Math.pow(t, 0.9));
      if (young) tmp.lerp(new THREE.Color('#a8cf7c'), 0.35);
      const ribLight = isRib ? 1.14 : 0.95;
      colors[i * 3] = tmp.r * ribLight;
      colors[i * 3 + 1] = tmp.g * ribLight;
      colors[i * 3 + 2] = tmp.b * ribLight;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const fuv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < fuv.count; i++) {
      fuv.setXY(i, (fuv.getX(i) * width) / FOLIAGE_TILE_METERS, (fuv.getY(i) * len) / FOLIAGE_TILE_METERS);
    }
    g.rotateY(ang);
    g.computeVertexNormals();
    fronds.push(g);
  }

  const merged = mergeGeometries(fronds, false);
  fronds.forEach((g) => g.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Lavendel-Büschel aus mehreren, je Seed verschieden geneigten
 * Blütenähren mit gestuften Knospenquirlen und schmalen Blättern
 * an der Basis. Vertexfarben trennen Stängel (dunkler) und Blüten
 * (heller) als Multiplikatoren für die Materialfarbe.
 */
export function createLavenderClusterGeometry(
  seed = 1,
): THREE.BufferGeometry {
  const rand = vegetationRandom(seed * 37 + 8);
  const parts: THREE.BufferGeometry[] = [];
  const spikeCount = 5 + Math.floor(rand() * 3);

  const addColors = (geo: THREE.BufferGeometry, shade: number) => {
    const count = geo.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = shade;
      colors[i * 3 + 1] = shade;
      colors[i * 3 + 2] = shade;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  };

  for (let sIdx = 0; sIdx < spikeCount; sIdx++) {
    const ang = (sIdx / spikeCount) * Math.PI * 2 + rand() * 0.6;
    const dist = sIdx === 0 ? 0 : 0.035 + rand() * 0.04;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    const h = 0.36 + rand() * 0.14;
    const leanX = Math.cos(ang) * (0.05 + rand() * 0.12);
    const leanZ = Math.sin(ang) * (0.05 + rand() * 0.12);

    const stem = new THREE.CylinderGeometry(0.006, 0.011, h * 0.66, 5);
    stem.translate(0, h * 0.33, 0);
    stem.rotateZ(-leanX);
    stem.rotateX(leanZ);
    stem.translate(x, 0, z);
    parts.push(addColors(stem, 0.55));

    const whorls = 4;
    for (let w = 0; w < whorls; w++) {
      const wt = w / (whorls - 1);
      const bud = new THREE.SphereGeometry(0.03 - wt * 0.011, 7, 5);
      bud.scale(0.88, 1.5, 0.88);
      bud.translate(
        x + leanX * h * (0.5 + wt * 0.34),
        h * (0.56 + wt * 0.36),
        z + leanZ * h * (0.5 + wt * 0.34),
      );
      parts.push(addColors(bud, 0.88 + wt * 0.3));
    }
  }

  // Schmale Basisblätter
  for (let l = 0; l < 6; l++) {
    const leaf = createLeafBladeGeometry(0.17, 0.035);
    leaf.rotateX(-0.9 - rand() * 0.4);
    leaf.rotateY((l / 6) * Math.PI * 2 + rand() * 0.5);
    leaf.translate(0, 0.015, 0);
    parts.push(leaf);
  }

  const normalized = parts.map((p) => ensureNonIndexedUniform(p));
  const merged = mergeGeometries(normalized, false);
  parts.forEach((p) => p.dispose());
  normalized.forEach((p) => p.dispose());
  smoothVertexNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Wildblumen-Gruppe: mehrere Blüten mit gebogenen Einzelblättern
 * (Blattform statt Kugel-Segmenten) und warmem Zentrum.
 * Vertexfarben als Multiplikatoren: Blütenblätter hell, Zentrum
 * warm-dunkler – die Instanzfarbe bestimmt die Blütenfarbe.
 * Bewusst ohne Stängel wie bisher: Bestandsmaterialien ohne
 * Vertexfarben würden Stängel in Blütenfarbe zeigen.
 */
export function createWildflowerSprayGeometry(
  seed = 1,
  detail = 1,
): THREE.BufferGeometry {
  const rand = vegetationRandom(seed * 43 + 9);
  const parts: THREE.BufferGeometry[] = [];
  // detail 0 = Low-End-Fern-LOD (Horizont-Blumenkolonien):
  // 2 Blüten, 5 Petalen, gröbere Mitte (~1/3 der Dreiecke),
  // gleiche Farben/Größe. Default 1 unverändert.
  const blossomCount = detail === 0 ? 2 : 3 + Math.floor(rand() * 2);

  const tinted = (geo: THREE.BufferGeometry, r: number, g: number, b: number) => {
    const count = geo.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = r;
      colors[i * 3 + 1] = g;
      colors[i * 3 + 2] = b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return geo;
  };

  for (let bIdx = 0; bIdx < blossomCount; bIdx++) {
    const ang = (bIdx / blossomCount) * Math.PI * 2 + rand() * 0.8;
    const dist = bIdx === 0 ? 0 : 0.045 + rand() * 0.035;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    const h = 0.19 + rand() * 0.09;
    const tilt = (rand() * 2 - 1) * 0.16;

    const petalCount = detail === 0 ? 5 : 5 + Math.floor(rand() * 3);
    for (let p = 0; p < petalCount; p++) {
      const petalAng = (p / petalCount) * Math.PI * 2 + rand() * 0.15;
      const petal = createLeafBladeGeometry(0.055, 0.04);
      petal.rotateX(-1.15 - rand() * 0.25);
      petal.rotateY(petalAng);
      petal.rotateZ(tilt);
      petal.translate(x, h + 0.004, z);
      parts.push(petal);
    }
    const center =
      detail === 0
        ? new THREE.SphereGeometry(0.016, 5, 4)
        : new THREE.SphereGeometry(0.016, 8, 6);
    center.scale(1, 0.62, 1);
    center.translate(x, h + 0.008, z);
    parts.push(tinted(center, 0.95, 0.72, 0.34));
  }

  const normalized = parts.map((p) => ensureNonIndexedUniform(p));
  const merged = mergeGeometries(normalized, false);
  parts.forEach((p) => p.dispose());
  normalized.forEach((p) => p.dispose());
  smoothVertexNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Multi-faceted brilliant prism crystal / diamond geometry.
 */
export function createBrilliantCrystalGeometry(
  radius = 0.18,
  height = 0.42,
): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.0, -height * 0.5),
    new THREE.Vector2(radius * 0.65, -height * 0.16),
    new THREE.Vector2(radius, height * 0.08),
    new THREE.Vector2(radius * 0.72, height * 0.34),
    new THREE.Vector2(0.0, height * 0.5),
  ];
  const geo = new THREE.LatheGeometry(profile, 8);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Natural organic woodland mushroom with curved stem, flared gill rim, and domed cap.
 */
export function createOrganicMushroomGeometry(): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.02, 0.005),
    new THREE.Vector2(0.016, 0.038),
    new THREE.Vector2(0.014, 0.076),
    new THREE.Vector2(0.015, 0.092),
    new THREE.Vector2(0.062, 0.086),
    new THREE.Vector2(0.074, 0.095),
    new THREE.Vector2(0.066, 0.114),
    new THREE.Vector2(0.038, 0.132),
    new THREE.Vector2(0.0, 0.14),
  ];
  const geo = new THREE.LatheGeometry(profile, 14);
  applyBoxProjectedUvs(geo, MOSS_TILE_METERS, 1);
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * --- Ersatzmodelle für die Wiesen-Hauptwelt (Paket E) ---
 * Die folgenden Builder ersetzen die ältesten primitiven Modelle
 * (Lathe-Pilze, Zylinder/Box-Zaun, Torus-Nest, Kugel-Büsche in
 * Töpfen/Schubkarre, Box-Brennholz) durch vollständig neue
 * Geometrie. Grundmaße und Standflächen bleiben wie bisher,
 * damit Platzierungen und Kollisionen unverändert passen.
 * Vertexfarben sind Multiplikatoren, sofern nicht anders vermerkt.
 */

type Rgb = readonly [number, number, number];

function paintGeometry(
  geo: THREE.BufferGeometry,
  colorAt: (x: number, y: number, z: number) => Rgb,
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

function mergePaintedParts(
  parts: THREE.BufferGeometry[],
): THREE.BufferGeometry {
  const normalized = parts.map((part) => ensureNonIndexedUniform(part));
  const merged = mergeGeometries(normalized, false);
  parts.forEach((part) => part.dispose());
  normalized.forEach((part) => part.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Pilzstiel neu: leicht gebogener, verjüngter Stiel mit knolliger
 * Basis (Volva), hängendem Ring und radial gerippten Lamellen
 * unter dem Hut statt rotationssymmetrischem Lathe-Profil.
 * Maße wie bisher: Höhe ~0,12 m, Lamellenradius ~0,055 m.
 */
export function createMeadowMushroomStemGeometry(
  seed = 1,
): THREE.BufferGeometry {
  const rand = vegetationRandom(seed * 23 + 7);
  const lean = (rand() * 2 - 1) * 0.01;
  const parts: THREE.BufferGeometry[] = [
    createTaperedBranchGeometry(
      [
        [0, -0.004, 0],
        [lean * 0.4, 0.05, lean * 0.2],
        [lean, 0.1, lean * 0.35],
        [lean, 0.118, lean * 0.35],
      ],
      0.02,
      0.0125,
      { tubularSegments: 9, radialSegments: 9, ridgeAmplitude: 0.035, seed },
    ),
  ];

  const volva = new THREE.SphereGeometry(0.027, 12, 8);
  {
    const pos = volva.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const ang = Math.atan2(z, x);
      const lobe = 1 + 0.13 * Math.sin(ang * 4 + seed * 2);
      pos.setXYZ(i, x * lobe, pos.getY(i) * 0.52, z * lobe);
    }
    volva.computeVertexNormals();
  }
  paintGeometry(volva, (_x, y) => {
    const shade = THREE.MathUtils.lerp(0.78, 0.98, (y / 0.014 + 1) / 2);
    return [shade, shade * 0.95, shade * 0.86];
  });
  volva.translate(0, 0.006, 0);
  parts.push(volva);

  const ringProfile = [
    new THREE.Vector2(0.012, 0.09),
    new THREE.Vector2(0.027, 0.083),
    new THREE.Vector2(0.035, 0.072),
    new THREE.Vector2(0.031, 0.067),
    new THREE.Vector2(0.013, 0.078),
  ];
  const ring = new THREE.LatheGeometry(ringProfile, 18);
  {
    const pos = ring.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const ang = Math.atan2(z, x);
      pos.setY(i, pos.getY(i) + Math.sin(ang * 7 + seed) * 0.0028 * (r / 0.035));
    }
    ring.computeVertexNormals();
  }
  paintGeometry(ring, (x, _y, z) => {
    const stripe = 0.86 + 0.1 * Math.sin(Math.atan2(z, x) * 18 + seed);
    return [stripe, stripe * 0.94, stripe * 0.84];
  });
  ring.translate(lean * 0.9, 0, lean * 0.3);
  parts.push(ring);

  const gillProfile = [
    new THREE.Vector2(0.004, 0.113),
    new THREE.Vector2(0.02, 0.111),
    new THREE.Vector2(0.04, 0.108),
    new THREE.Vector2(0.054, 0.105),
    new THREE.Vector2(0.055, 0.1),
    new THREE.Vector2(0.04, 0.099),
    new THREE.Vector2(0.02, 0.1),
    new THREE.Vector2(0.004, 0.102),
  ];
  const gills = new THREE.LatheGeometry(gillProfile, 48);
  {
    const pos = gills.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const ang = Math.atan2(z, x);
      // Feine Radialrippen der Lamellen
      pos.setY(i, pos.getY(i) + Math.sin(ang * 16) * 0.0013 * (r / 0.055));
    }
    gills.computeVertexNormals();
  }
  paintGeometry(gills, (x, _y, z) => {
    const stripe = Math.sin(Math.atan2(z, x) * 16) > 0 ? 0.98 : 0.7;
    return [stripe, stripe * 0.9, stripe * 0.76];
  });
  gills.translate(lean, 0, lean * 0.35);
  parts.push(gills);

  const merged = mergePaintedParts(parts);
  applyBoxProjectedUvs(merged, 0.3, seed);
  return merged;
}

/**
 * Pilzhut neu: asymmetrisch gewellter Hut mit unregelmäßigem Rand,
 * Farbverlauf zur Kante und erhabenen hellen Flocken statt
 * glattem Lathe-Dom. Maße wie bisher: Radius ~0,064 m, Oberkante
 * ~0,16 m. Flocken sind helle Multiplikatoren auf der Hutfarbe.
 */
export function createMeadowMushroomCapGeometry(
  seed = 1,
): THREE.BufferGeometry {
  const rand = vegetationRandom(seed * 29 + 3);
  const phase = rand() * Math.PI * 2;
  // Gleicher Lean wie der Stiel desselben Seeds, damit der Hut
  // auf der gebogenen Stielspitze sitzt statt daneben.
  const lean = (vegetationRandom(seed * 23 + 7)() * 2 - 1) * 0.01;
  const profile = [
    new THREE.Vector2(0.0, 0.16),
    new THREE.Vector2(0.02, 0.157),
    new THREE.Vector2(0.04, 0.148),
    new THREE.Vector2(0.055, 0.134),
    new THREE.Vector2(0.064, 0.118),
    new THREE.Vector2(0.063, 0.108),
    new THREE.Vector2(0.05, 0.104),
    new THREE.Vector2(0.03, 0.105),
    new THREE.Vector2(0.0, 0.108),
  ];
  const cap = new THREE.LatheGeometry(profile, 24);
  {
    const pos = cap.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      const ang = Math.atan2(z, x);
      const rimFactor = Math.pow(r / 0.064, 2);
      const wave =
        1 +
        rimFactor *
          (0.035 * Math.sin(ang * 3 + phase) +
            0.02 * Math.sin(ang * 7 - phase));
      pos.setXYZ(
        i,
        x * wave * 1.02,
        y + Math.sin(ang * 5 + phase) * 0.0032 * rimFactor,
        z * wave * 0.98,
      );
    }
    cap.computeVertexNormals();
  }
  paintGeometry(cap, (_x, y) => {
    if (y < 0.11) return [0.78, 0.72, 0.64];
    const shade = THREE.MathUtils.lerp(0.84, 1.1, (y - 0.108) / 0.052);
    return [shade, shade * 0.98, shade * 0.96];
  });
  const parts: THREE.BufferGeometry[] = [cap];

  const spotCount = 8;
  for (let i = 0; i < spotCount; i++) {
    const ang = rand() * Math.PI * 2;
    const r = 0.014 + rand() * 0.036;
    const spotRadius = 0.006 + rand() * 0.005;
    const spot = new THREE.SphereGeometry(spotRadius, 8, 6);
    paintGeometry(spot, () => [1.5, 1.42, 1.28]);
    spot.scale(1, 0.3, 0.85);
    spot.rotateY(ang);
    const surfaceY = 0.16 - Math.pow(r / 0.064, 2) * 0.04;
    spot.translate(Math.cos(ang) * r * 1.02, surfaceY + 0.001, Math.sin(ang) * r * 0.98);
    parts.push(spot);
  }
  parts.forEach((part) => part.translate(lean, 0, lean * 0.35));
  const merged = mergePaintedParts(parts);
  applyBoxProjectedUvs(merged, MOSS_TILE_METERS, seed);
  return merged;
}

/**
 * Rustikales Kantholz: verjüngte, leicht verdrehte Balken mit
 * unregelmäßigem Querschnitt, Durchhang und Maserung/Knoten als
 * Vertexfarben statt perfekter Box. Achse ist lokal +X.
 */
function createRusticTimberGeometry(
  length: number,
  thickness: number,
  seed: number,
  sag = 0,
): THREE.BufferGeometry {
  const rand = vegetationRandom(seed * 17 + length * 10);
  const knotT = 0.25 + rand() * 0.5;
  const geo = new THREE.BoxGeometry(length, thickness, thickness * 0.92, 10, 2, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const t = x / length + 0.5;
    const cross =
      (1 + 0.055 * Math.sin(t * 19 + seed * 3)) *
      (1 - 0.16 * Math.pow(Math.abs(t - 0.5) * 2, 6));
    const twist = 0.07 * Math.sin(t * Math.PI * 1.4 + seed);
    const cy = y * cross;
    const cz = z * cross;
    const ry = cy * Math.cos(twist) - cz * Math.sin(twist);
    const rz = cy * Math.sin(twist) + cz * Math.cos(twist);
    pos.setXYZ(i, x, ry - sag * Math.sin(t * Math.PI), rz);
    const grain = 0.92 + 0.08 * Math.sin((y + z) * 160 + t * 7 + seed);
    const knot =
      1 -
      0.38 *
        Math.exp(-Math.pow((t - knotT) * 9, 2)) *
        Math.exp(-Math.pow(Math.hypot(y, z) / (thickness * 0.5), 2));
    const shade = grain * knot;
    colors[i * 3] = shade * 1.0;
    colors[i * 3 + 1] = shade * 0.96;
    colors[i * 3 + 2] = shade * 0.9;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Zaunsegment neu: zwei verjüngte Pfosten mit Pyramidenkappen,
 * durchhängende Riegel, Diagonalstrebe und Holzstifte als eine
 * gemergte Geometrie statt Zylinderpfosten + Boxriegeln.
 * Maße wie bisher: Pfosten bei x=±0,75, Riegel bei y=0,52/0,28.
 */
export function createMeadowFenceSegmentGeometry(
  seed = 1,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1]) {
    const post = createRusticTimberGeometry(0.72, 0.105, seed + side * 2.3);
    post.rotateZ(Math.PI / 2 + side * 0.018);
    post.translate(side * 0.75, 0.34, 0);
    parts.push(post);
    const cap = new THREE.ConeGeometry(0.078, 0.075, 4);
    paintGeometry(cap, () => [0.82, 0.78, 0.72]);
    cap.rotateY(Math.PI / 4);
    cap.scale(1, 1, 0.92);
    cap.translate(side * 0.75 - side * 0.007, 0.725, 0);
    parts.push(cap);
  }
  const topRail = createRusticTimberGeometry(1.68, 0.062, seed + 5.1, 0.02);
  topRail.translate(0, 0.52, 0.055);
  parts.push(topRail);
  const lowRail = createRusticTimberGeometry(1.68, 0.056, seed + 7.7, 0.013);
  lowRail.translate(0, 0.28, 0.055);
  parts.push(lowRail);
  const brace = createRusticTimberGeometry(1.42, 0.045, seed + 9.3);
  brace.rotateZ(Math.atan2(0.24, 1.42));
  brace.translate(0, 0.4, -0.052);
  parts.push(brace);
  for (const side of [-1, 1]) {
    for (const railY of [0.52, 0.28]) {
      const peg = new THREE.CylinderGeometry(0.016, 0.018, 0.17, 8);
      paintGeometry(peg, () => [0.68, 0.62, 0.55]);
      peg.rotateX(Math.PI / 2);
      peg.translate(side * 0.75, railY - 0.012, 0.02);
      parts.push(peg);
    }
  }
  return mergePaintedParts(parts);
}

/**
 * Vogelnest neu: geflochtene Schale mit Webstreifen, einzeln
 * gewundenen Zweigen am Rand, abstehenden Halmen und Moosfutter
 * statt Torus + Zylinderscheibe. Außenradius ~0,17 m wie bisher.
 */
export function createMeadowBirdNestGeometry(
  seed = 1,
): THREE.BufferGeometry {
  const rand = vegetationRandom(seed * 31 + 5);
  const profile = [
    new THREE.Vector2(0.02, -0.055),
    new THREE.Vector2(0.09, -0.05),
    new THREE.Vector2(0.14, -0.02),
    new THREE.Vector2(0.165, 0.025),
    new THREE.Vector2(0.17, 0.045),
    new THREE.Vector2(0.15, 0.05),
    new THREE.Vector2(0.125, 0.02),
    new THREE.Vector2(0.09, -0.005),
    new THREE.Vector2(0.04, -0.012),
    new THREE.Vector2(0.0, -0.012),
  ];
  const bowl = new THREE.LatheGeometry(profile, 22);
  {
    const pos = bowl.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ang = Math.atan2(z, x);
      const weave = 1 + 0.035 * Math.sin(ang * 14 + y * 90 + seed);
      pos.setXYZ(i, x * weave, y + 0.004 * Math.sin(ang * 9 + seed), z * weave);
    }
    bowl.computeVertexNormals();
  }
  paintGeometry(bowl, (x, y, z) => {
    const band = Math.sin(Math.atan2(z, x) * 14 + y * 90 + seed) > 0 ? 0.96 : 0.72;
    return [band, band * 0.92, band * 0.82];
  });
  const parts: THREE.BufferGeometry[] = [bowl];

  // Gewundene Zweige entlang des Rands
  for (let i = 0; i < 15; i++) {
    const a0 = rand() * Math.PI * 2;
    const span = 1.1 + rand() * 0.9;
    const radius = 0.145 + rand() * 0.028;
    const baseY = 0.028 + rand() * 0.032;
    const points: Array<[number, number, number]> = [];
    for (let k = 0; k <= 3; k++) {
      const a = a0 + (span * k) / 3;
      const r = radius + Math.sin(k * 2.1 + i) * 0.008;
      points.push([
        Math.cos(a) * r,
        baseY + Math.sin(k * 1.7 + i * 0.8) * 0.009,
        Math.sin(a) * r,
      ]);
    }
    parts.push(
      createTaperedBranchGeometry(points, 0.011, 0.005, {
        tubularSegments: 10,
        radialSegments: 6,
        ridgeAmplitude: 0.05,
        seed: seed + i * 1.3,
      }),
    );
  }
  // Abstehende Halme
  for (let i = 0; i < 6; i++) {
    const a = rand() * Math.PI * 2;
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    parts.push(
      createTaperedBranchGeometry(
        [
          [cos * 0.13, 0.03, sin * 0.13],
          [cos * 0.19, 0.055 + rand() * 0.02, sin * 0.19],
          [cos * 0.23, 0.045 + rand() * 0.03, sin * 0.23],
        ],
        0.006,
        0.002,
        { tubularSegments: 6, radialSegments: 5, seed: seed + 20 + i },
      ),
    );
  }
  const lining = createMossCushionGeometry(seed + 4);
  lining.scale(0.4, 0.55, 0.4);
  lining.translate(0, -0.008, 0);
  parts.push(lining);
  return mergePaintedParts(parts);
}

/**
 * Ei neu: asymmetrisches Lathe-Profil (stumpfes/spitzes Ende)
 * mit Sprenkelung als Vertexfarben statt skalierter Kugel.
 */
export function createMeadowEggGeometry(seed = 1): THREE.BufferGeometry {
  const points: THREE.Vector2[] = [];
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const r =
      0.027 *
      Math.pow(Math.sin(Math.PI * Math.pow(t, 0.82)), 0.72) *
      (1 - 0.22 * t);
    points.push(new THREE.Vector2(Math.max(0.0001, r), -0.036 + t * 0.072));
  }
  const geo = new THREE.LatheGeometry(points, 16);
  paintGeometry(geo, (x, y, z) => {
    const speckle =
      Math.sin(x * 420 + seed * 9) * Math.cos(z * 380 - y * 300) > 0.72
        ? 0.66
        : 1.0;
    return [speckle, speckle * 0.94, speckle * 0.88];
  });
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Terrakottatopf neu: gedrehtes Profil mit Wulstrand, gerippter
 * Wand, Untersetzer und dunkler Erde statt offenem Zylinder.
 * Maße wie bisher: Höhe ~0,32 m, oberer Radius ~0,175 m,
 * Ursprung in der Mitte (Mesh-Position y=0,16 bleibt gültig).
 */
export function createTerracottaPotGeometry(
  seed = 1,
): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.0, -0.145),
    new THREE.Vector2(0.1, -0.145),
    new THREE.Vector2(0.112, -0.13),
    new THREE.Vector2(0.128, -0.02),
    new THREE.Vector2(0.144, 0.085),
    new THREE.Vector2(0.172, 0.1),
    new THREE.Vector2(0.178, 0.145),
    new THREE.Vector2(0.162, 0.16),
    new THREE.Vector2(0.14, 0.146),
    new THREE.Vector2(0.134, 0.1),
    new THREE.Vector2(0.118, 0.086),
    new THREE.Vector2(0.0, 0.086),
  ];
  const pot = new THREE.LatheGeometry(profile, 26);
  {
    const pos = pot.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ang = Math.atan2(z, x);
      const flute = y < 0.095 ? 1 + 0.014 * Math.sin(ang * 18 + seed) : 1;
      const wobble = 1 + 0.006 * Math.sin(ang * 3 + seed * 2);
      pos.setXYZ(i, x * flute * wobble, y, z * flute * wobble);
    }
    pot.computeVertexNormals();
  }
  paintGeometry(pot, (x, y, z) => {
    const r = Math.hypot(x, z);
    // Erdoberfläche im Inneren
    if (y > 0.08 && y < 0.095 && r < 0.125) return [0.3, 0.24, 0.2];
    const band = 0.9 + 0.1 * Math.sin(y * 95 + seed);
    const shade = band * THREE.MathUtils.lerp(0.82, 1.06, (y + 0.16) / 0.32);
    return [shade, shade * 0.97, shade * 0.94];
  });
  const saucerProfile = [
    new THREE.Vector2(0.0, -0.16),
    new THREE.Vector2(0.13, -0.16),
    new THREE.Vector2(0.162, -0.138),
    new THREE.Vector2(0.166, -0.126),
    new THREE.Vector2(0.14, -0.132),
    new THREE.Vector2(0.11, -0.142),
    new THREE.Vector2(0.0, -0.142),
  ];
  const saucer = new THREE.LatheGeometry(saucerProfile, 26);
  paintGeometry(saucer, () => [0.86, 0.83, 0.8]);
  saucer.computeVertexNormals();
  return mergePaintedParts([pot, saucer]);
}

/**
 * Blumencluster neu (Topfpflanze/Schubkarre): geschichtete
 * Blatt-Cluster mit Tiefenstaffelung, herabhängenden Blättern
 * und einzelnen Blüten aus gebogenen Blütenblättern statt
 * Icosahedron-Kugel. Echte Farben in den Vertexfarben
 * (Materialfarbe bleibt Weiß), Blütenfarbe wird eingebacken.
 * Ursprung an der Basis, `radius` ist der ungefähre Außenradius.
 */
export function createMeadowFlowerClusterGeometry(
  seed = 1,
  blossomColor = '#eb9fb2',
  radius = 0.18,
): THREE.BufferGeometry {
  const rand = vegetationRandom(seed * 37 + 11);
  const blossom = new THREE.Color(blossomColor);
  const parts: THREE.BufferGeometry[] = [];
  const greens = ['#3f6b38', '#4d7d42', '#5d8f4c', '#6da356'].map(
    (c) => new THREE.Color(c),
  );

  const lobeSpecs: Array<[number, number, number, number, number]> = [
    [0, 0.52, 0, 0.78, 0.1],
    [0.52, 0.34, 0.2, 0.55, 0.55],
    [-0.5, 0.36, 0.28, 0.52, 0.6],
    [0.18, 0.32, -0.52, 0.54, 0.5],
    [-0.3, 0.3, -0.42, 0.48, 0.7],
    [0.05, 0.78, -0.08, 0.5, 0.95],
  ];
  lobeSpecs.forEach(([lx, ly, lz, ls, depth], idx) => {
    const lobe = new THREE.IcosahedronGeometry(1, 2);
    sculptFoliageLobe(lobe, seed + idx * 0.61, depth, rand());
    const base = greens[Math.min(greens.length - 1, Math.floor(depth * greens.length))];
    const existing = lobe.attributes.color as THREE.BufferAttribute;
    for (let v = 0; v < existing.count; v++) {
      existing.setXYZ(
        v,
        existing.getX(v) * base.r,
        existing.getY(v) * base.g,
        existing.getZ(v) * base.b,
      );
    }
    lobe.rotateY(rand() * Math.PI * 2);
    lobe.scale(radius * ls, radius * ls * 0.78, radius * ls);
    lobe.translate(lx * radius, ly * radius, lz * radius);
    parts.push(lobe);
  });

  // Herabhängende Blätter am Rand
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2 + rand() * 0.4;
    const leaf = createLeafBladeGeometry(radius * 0.72, radius * 0.34);
    const base = greens[1 + (i % 3)];
    const existing = leaf.attributes.color as THREE.BufferAttribute;
    for (let v = 0; v < existing.count; v++) {
      existing.setXYZ(
        v,
        existing.getX(v) * base.r,
        existing.getY(v) * base.g,
        existing.getZ(v) * base.b,
      );
    }
    leaf.rotateX(-0.55 - rand() * 0.45);
    leaf.rotateY(ang);
    leaf.translate(
      Math.cos(ang) * radius * 0.55,
      radius * 0.42,
      Math.sin(ang) * radius * 0.55,
    );
    parts.push(leaf);
  }

  // Einzelblüten aus gebogenen Blütenblättern mit warmem Zentrum
  const blossomCount = 7;
  for (let b = 0; b < blossomCount; b++) {
    const ang = rand() * Math.PI * 2;
    const dist = b === 0 ? 0 : radius * (0.35 + rand() * 0.45);
    const bx = Math.cos(ang) * dist;
    const bz = Math.sin(ang) * dist;
    const by = radius * (0.95 - dist / radius * 0.35) + rand() * radius * 0.12;
    const petalLen = radius * 0.3;
    for (let p = 0; p < 6; p++) {
      const petal = createLeafBladeGeometry(petalLen, petalLen * 0.72);
      const existing = petal.attributes.color as THREE.BufferAttribute;
      const tint = 0.88 + rand() * 0.2;
      for (let v = 0; v < existing.count; v++) {
        existing.setXYZ(
          v,
          existing.getX(v) * blossom.r * tint,
          existing.getY(v) * blossom.g * tint,
          existing.getZ(v) * blossom.b * tint,
        );
      }
      petal.rotateX(-0.42 - rand() * 0.2);
      petal.rotateY((p / 6) * Math.PI * 2 + rand() * 0.2);
      petal.translate(bx, by, bz);
      parts.push(petal);
    }
    const center = new THREE.SphereGeometry(petalLen * 0.3, 8, 6);
    paintGeometry(center, () => [0.92, 0.7, 0.3]);
    center.scale(1, 0.62, 1);
    center.translate(bx, by + petalLen * 0.08, bz);
    parts.push(center);
  }
  const merged = mergePaintedParts(parts);
  applyBoxProjectedUvs(merged, FOLIAGE_TILE_METERS, seed);
  return merged;
}

/**
 * Brennholzstapel neu: einzeln geschichtete, leicht gebogene
 * Stämme mit Jahresring-Endscheiben und Holzrahmen statt
 * Box-Block mit drei Zylindern. Maße wie bisher (~0,36 × 0,56 ×
 * 0,92 m), Ursprung am Boden.
 */
export function createFirewoodStackGeometry(
  seed = 1,
): THREE.BufferGeometry {
  const rand = vegetationRandom(seed * 41 + 13);
  const parts: THREE.BufferGeometry[] = [];
  const rows: Array<[number, number[]]> = [
    [0.075, [-0.34, -0.115, 0.115, 0.34]],
    [0.205, [-0.23, 0, 0.23]],
    [0.335, [-0.34, -0.115, 0.115, 0.34]],
    [0.46, [-0.18, 0.05]],
  ];
  rows.forEach(([rowY, zs], rowIdx) => {
    zs.forEach((z, logIdx) => {
      const r = 0.062 + rand() * 0.012;
      const bend = (rand() * 2 - 1) * 0.012;
      const log = createTaperedBranchGeometry(
        [
          [-0.18, rowY, z],
          [0, rowY + bend, z + (rand() * 2 - 1) * 0.008],
          [0.18, rowY, z],
        ],
        r,
        r * 0.92,
        {
          tubularSegments: 8,
          radialSegments: 10,
          ridgeAmplitude: 0.06,
          ridgeCount: 9,
          seed: seed + rowIdx * 3 + logIdx,
          mossAmount: rowIdx === 0 ? 0.35 : 0.08,
        },
      );
      parts.push(log);
      // Jahresringe an beiden Enden
      for (const side of [-1, 1]) {
        const rings: Array<[number, Rgb]> = [
          [r * 0.94, [1.32, 1.16, 0.94]],
          [r * 0.62, [1.18, 1.0, 0.78]],
          [r * 0.34, [1.36, 1.2, 0.98]],
          [r * 0.14, [1.05, 0.88, 0.66]],
        ];
        rings.forEach(([ringR, rgb], ringIdx) => {
          const disc = new THREE.CircleGeometry(ringR, 14);
          paintGeometry(disc, () => rgb);
          disc.rotateY(side > 0 ? Math.PI / 2 : -Math.PI / 2);
          disc.translate(side * (0.181 + ringIdx * 0.0008), rowY, z);
          parts.push(disc);
        });
      }
    });
  });
  // Rahmen: Eckpfosten und Seitenriegel
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = createRusticTimberGeometry(0.56, 0.055, seed + sx * sz * 3);
      post.rotateZ(Math.PI / 2);
      post.translate(sx * 0.2, 0.28, sz * 0.44);
      parts.push(post);
    }
    const rail = createRusticTimberGeometry(0.92, 0.045, seed + sx * 6, 0.008);
    rail.rotateY(Math.PI / 2);
    rail.translate(sx * 0.2, 0.53, 0);
    parts.push(rail);
  }
  return mergePaintedParts(parts);
}

/**
 * Soft radial additive halo texture for luminous crystals, moon, and lanterns.
 */
let cachedHaloTex: THREE.CanvasTexture | null = null;
export function getSoftGlowHaloTexture(): THREE.CanvasTexture {
  if (cachedHaloTex) return cachedHaloTex;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(
      size * 0.5,
      size * 0.5,
      1,
      size * 0.5,
      size * 0.5,
      size * 0.5,
    );
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.22, 'rgba(255, 248, 232, 0.68)');
    grad.addColorStop(0.55, 'rgba(220, 236, 255, 0.22)');
    grad.addColorStop(1.0, 'rgba(200, 224, 255, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedHaloTex = tex;
  return tex;
}

/**
 * Crisp folded origami paper boat with pointed bow/stern, flared hull sides,
 * recessed inner cockpit folds, and central peaked sail triangle.
 */
export function createOrigamiPaperBoatGeometry(): THREE.BufferGeometry {
  type V3 = [number, number, number];
  const positions: number[] = [];
  const colors: number[] = [];

  const cEdge = new THREE.Color('#fbf5ea');
  const cKeel = new THREE.Color('#e5dccb');
  const cCrease = new THREE.Color('#ded2bc');
  const cSail = new THREE.Color('#fffaf0');

  const pushTri = (
    a: V3,
    b: V3,
    c: V3,
    ca: THREE.Color,
    cb: THREE.Color,
    cc: THREE.Color,
  ) => {
    positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    colors.push(ca.r, ca.g, ca.b, cb.r, cb.g, cb.b, cc.r, cc.g, cc.b);
  };

  const bow: V3 = [0, 0.115, 0.24];
  const stern: V3 = [0, 0.115, -0.24];
  const keelMid: V3 = [0, -0.016, 0];
  const keelFore: V3 = [0, -0.012, 0.145];
  const keelAft: V3 = [0, -0.012, -0.145];

  const rimLM: V3 = [-0.115, 0.068, 0];
  const rimLF: V3 = [-0.086, 0.082, 0.125];
  const rimLA: V3 = [-0.086, 0.082, -0.125];
  const rimRM: V3 = [0.115, 0.068, 0];
  const rimRF: V3 = [0.086, 0.082, 0.125];
  const rimRA: V3 = [0.086, 0.082, -0.125];

  const inLM: V3 = [-0.056, 0.016, 0];
  const inLF: V3 = [-0.036, 0.022, 0.105];
  const inLA: V3 = [-0.036, 0.022, -0.105];
  const inRM: V3 = [0.056, 0.016, 0];
  const inRF: V3 = [0.036, 0.022, 0.105];
  const inRA: V3 = [0.036, 0.022, -0.105];
  const inFore: V3 = [0, 0.028, 0.145];
  const inAft: V3 = [0, 0.028, -0.145];

  const sailPeak: V3 = [0, 0.21, 0];
  const sailFore: V3 = [0, 0.024, 0.105];
  const sailAft: V3 = [0, 0.024, -0.105];
  const sailLeft: V3 = [-0.046, 0.022, 0];
  const sailRight: V3 = [0.046, 0.022, 0];

  // Outer hull - port (left)
  pushTri(bow, keelFore, rimLF, cEdge, cKeel, cEdge);
  pushTri(rimLF, keelFore, keelMid, cEdge, cKeel, cKeel);
  pushTri(rimLF, keelMid, rimLM, cEdge, cKeel, cEdge);
  pushTri(rimLM, keelMid, keelAft, cEdge, cKeel, cKeel);
  pushTri(rimLM, keelAft, rimLA, cEdge, cKeel, cEdge);
  pushTri(rimLA, keelAft, stern, cEdge, cKeel, cEdge);

  // Outer hull - starboard (right)
  pushTri(bow, rimRF, keelFore, cEdge, cEdge, cKeel);
  pushTri(rimRF, rimRM, keelMid, cEdge, cEdge, cKeel);
  pushTri(rimRF, keelMid, keelFore, cEdge, cKeel, cKeel);
  pushTri(rimRM, rimRA, keelAft, cEdge, cEdge, cKeel);
  pushTri(rimRM, keelAft, keelMid, cEdge, cKeel, cKeel);
  pushTri(rimRA, stern, keelAft, cEdge, cEdge, cKeel);

  // Inner folded walls - port
  pushTri(bow, rimLF, inFore, cEdge, cEdge, cCrease);
  pushTri(rimLF, inLF, inFore, cEdge, cCrease, cCrease);
  pushTri(rimLF, rimLM, inLM, cEdge, cEdge, cCrease);
  pushTri(rimLF, inLM, inLF, cEdge, cCrease, cCrease);
  pushTri(rimLM, rimLA, inLA, cEdge, cEdge, cCrease);
  pushTri(rimLM, inLA, inLM, cEdge, cCrease, cCrease);
  pushTri(rimLA, stern, inAft, cEdge, cEdge, cCrease);
  pushTri(rimLA, inAft, inLA, cEdge, cCrease, cCrease);

  // Inner folded walls - starboard
  pushTri(bow, inFore, rimRF, cEdge, cCrease, cEdge);
  pushTri(rimRF, inFore, inRF, cEdge, cCrease, cCrease);
  pushTri(rimRF, inRM, rimRM, cEdge, cCrease, cEdge);
  pushTri(rimRF, inRF, inRM, cEdge, cCrease, cCrease);
  pushTri(rimRM, inRA, rimRA, cEdge, cCrease, cEdge);
  pushTri(rimRM, inRM, inRA, cEdge, cCrease, cCrease);
  pushTri(rimRA, inAft, stern, cEdge, cCrease, cEdge);
  pushTri(rimRA, inRA, inAft, cEdge, cCrease, cCrease);

  // Recessed deck floor connecting inner walls to central pyramid base
  pushTri(inFore, inLF, sailFore, cCrease, cCrease, cCrease);
  pushTri(inFore, sailFore, inRF, cCrease, cCrease, cCrease);
  pushTri(inLF, inLM, sailLeft, cCrease, cCrease, cCrease);
  pushTri(inLF, sailLeft, sailFore, cCrease, cCrease, cCrease);
  pushTri(inLM, inLA, sailLeft, cCrease, cCrease, cCrease);
  pushTri(inLA, sailAft, sailLeft, cCrease, cCrease, cCrease);
  pushTri(inLA, inAft, sailAft, cCrease, cCrease, cCrease);
  pushTri(inAft, inRA, sailAft, cCrease, cCrease, cCrease);
  pushTri(inRF, sailFore, sailRight, cCrease, cCrease, cCrease);
  pushTri(inRF, sailRight, inRM, cCrease, cCrease, cCrease);
  pushTri(inRM, sailRight, sailAft, cCrease, cCrease, cCrease);
  pushTri(inRM, sailAft, inRA, cCrease, cCrease, cCrease);

  // Central origami sail pyramid (4 crisp triangles)
  pushTri(sailPeak, sailFore, sailLeft, cSail, cCrease, cCrease);
  pushTri(sailPeak, sailLeft, sailAft, cSail, cCrease, cCrease);
  pushTri(sailPeak, sailAft, sailRight, cSail, cCrease, cCrease);
  pushTri(sailPeak, sailRight, sailFore, cSail, cCrease, cCrease);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Blattspray-Schale (Rekonstruktion): texturierte Karten auf den
 * Cluster-Oberflächen des Kronen-Layouts, UV 0..1 je Karte für die
 * botanische Spray-Alpha-Textur, Vertexfarben aus Tiefe/Tint.
 * Geminis Commit importierte den Creator, lieferte ihn aber nicht mit.
 */
export function createCrownLeafSprayShellGeometry(
  lobes: readonly CrownLobeSpec[],
  seed = 1,
  cardCount = 46,
  cardSize = 0.58,
): THREE.BufferGeometry {
  const count = THREE.MathUtils.clamp(Math.round(cardCount), 0, 400);
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  if (count === 0 || lobes.length === 0) {
    const empty = new THREE.BufferGeometry();
    empty.setAttribute('position', new THREE.Float32BufferAttribute([], 3));
    empty.setAttribute('normal', new THREE.Float32BufferAttribute([], 3));
    empty.setAttribute('uv', new THREE.Float32BufferAttribute([], 2));
    empty.setAttribute('color', new THREE.Float32BufferAttribute([], 3));
    empty.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0);
    return empty;
  }
  const rand = vegetationRandom(seed * 83 + 5);
  const weights = lobes.map((l) => l.scale[0] * l.scale[2] * (0.3 + l.depth));
  const totalWeight = weights.reduce((s, w) => s + w, 0);
  const dir = new THREE.Vector3();
  const center = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const bitangent = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < count; i++) {
    let pick = rand() * totalWeight;
    let lobe = lobes[0];
    for (let li = 0; li < lobes.length; li++) {
      pick -= weights[li];
      if (pick <= 0) { lobe = lobes[li]; break; }
    }
    const theta = rand() * Math.PI * 2;
    const yDir = -0.5 + rand() * 1.5;
    const horiz = Math.sqrt(Math.max(0, 1 - yDir * yDir));
    dir.set(Math.cos(theta) * horiz, yDir, Math.sin(theta) * horiz);
    center.set(
      lobe.pos[0] + dir.x * lobe.scale[0] * 0.98,
      lobe.pos[1] + dir.y * lobe.scale[1] * 0.98,
      lobe.pos[2] + dir.z * lobe.scale[2] * 0.98,
    );
    tangent.crossVectors(up, dir);
    if (tangent.lengthSq() < 0.001) tangent.set(1, 0, 0);
    tangent.normalize();
    bitangent.crossVectors(dir, tangent).normalize();
    // Karte leicht aus der Oberfläche kippen + Roll, gegen Platten-Look.
    const roll = (rand() * 2 - 1) * 0.7;
    const cosR = Math.cos(roll);
    const sinR = Math.sin(roll);
    const tx = tangent.clone().multiplyScalar(cosR).addScaledVector(bitangent, sinR);
    const ty = bitangent.clone().multiplyScalar(cosR).addScaledVector(tangent, -sinR);
    const half = cardSize * (0.42 + rand() * 0.22);
    const base = positions.length / 3;
    const shade = THREE.MathUtils.lerp(0.68, 1.1, lobe.depth) * (0.88 + lobe.tint * 0.24);
    const warm = (lobe.tint - 0.5) * 0.1;
    for (const [sx, sy, u, v] of [[-1, -1, 0, 0], [1, -1, 1, 0], [1, 1, 1, 1], [-1, 1, 0, 1]] as const) {
      positions.push(
        center.x + tx.x * sx * half + ty.x * sy * half,
        center.y + tx.y * sx * half + ty.y * sy * half,
        center.z + tx.z * sx * half + ty.z * sy * half,
      );
      normals.push(dir.x, dir.y, dir.z);
      uvs.push(u, v);
      colors.push(shade * (1 + warm), shade, shade * (1 - warm));
    }
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Efeu-Zweig (Rekonstruktion): Ranken mit Blättern, zentriert,
 * Durchmesser ≈ 2×radius, Vertexfarben (Material setzt vertexColors).
 */
export function createSculptedIvySprigGeometry(
  seed = 1,
  radius = 0.22,
  blossomColor?: string,
): THREE.BufferGeometry {
  const rand = vegetationRandom(seed * 41 + 3);
  const parts: THREE.BufferGeometry[] = [];
  const vines = 5;
  for (let v = 0; v < vines; v++) {
    const angle = (v / vines) * Math.PI * 2 + rand() * 0.8;
    const lean = 0.35 + rand() * 0.45;
    const points: THREE.Vector3[] = [];
    for (let s = 0; s <= 4; s++) {
      const t = s / 4;
      points.push(new THREE.Vector3(
        Math.cos(angle) * radius * lean * t + Math.sin(t * 5 + v) * radius * 0.08,
        -radius * 0.85 + t * radius * 1.7,
        Math.sin(angle) * radius * lean * t,
      ));
    }
    parts.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 10, radius * 0.035, 5));
    const leaves = 7;
    for (let li = 0; li < leaves; li++) {
      const t = 0.15 + (li / leaves) * 0.85;
      const p = points[Math.min(4, Math.floor(t * 4))];
      const leaf = new THREE.SphereGeometry(radius * (0.16 + rand() * 0.1), 8, 6);
      leaf.scale(1, 0.55, 0.8);
      leaf.rotateY(rand() * Math.PI * 2);
      leaf.translate(
        p.x + (rand() * 2 - 1) * radius * 0.3,
        p.y + (rand() * 2 - 1) * radius * 0.12,
        p.z + (rand() * 2 - 1) * radius * 0.3,
      );
      parts.push(leaf);
    }
  }
  const merged = mergeGeometries(
    parts.map((p) => {
      const g = p.index ? p.toNonIndexed() : p;
      if (!g.attributes.uv) {
        g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      }
      return g;
    }),
    false,
  );
  if (!merged) throw new Error('ivy merge failed');
  const pos = merged.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const blossom = blossomColor ? new THREE.Color(blossomColor) : null;
  for (let i = 0; i < pos.count; i++) {
    const t = THREE.MathUtils.clamp(pos.getY(i) / (radius * 2) + 0.5, 0, 1);
    const shade = 0.62 + t * 0.45;
    // Wenige Blüten-Akzente oben, deterministisch per Vertex-Hash.
    const hash = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
    if (blossom && t > 0.55 && hash > 0.93) {
      colors[i * 3] = blossom.r;
      colors[i * 3 + 1] = blossom.g;
      colors[i * 3 + 2] = blossom.b;
    } else {
      colors[i * 3] = shade * 0.92;
      colors[i * 3 + 1] = shade;
      colors[i * 3 + 2] = shade * 0.9;
    }
  }
  merged.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  merged.computeBoundingSphere();
  return merged;
}

/**
 * Wasser-Bandpflanze (Rekonstruktion): Basis-Origin, y ∈ [0, height],
 * Vertexfarben, DoubleSide-Bänder.
 */
export function createAquaticRibbonPlantGeometry(
  height = 0.42,
  ribbonCount = 7,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const rand = vegetationRandom(97);
  const segments = 6;
  for (let r = 0; r < ribbonCount; r++) {
    const angle = (r / ribbonCount) * Math.PI * 2 + rand() * 0.6;
    const lean = 0.12 + rand() * 0.3;
    const width = height * (0.045 + rand() * 0.03);
    const phase = rand() * Math.PI * 2;
    const base = positions.length / 3;
    for (let s = 0; s <= segments; s++) {
      const t = s / segments;
      const sway = Math.sin(t * 3.2 + phase) * height * 0.06 * t;
      const cx = Math.cos(angle) * lean * height * t * t + sway;
      const cz = Math.sin(angle) * lean * height * t * t;
      const cy = t * height;
      const px = -Math.sin(angle);
      const pz = Math.cos(angle);
      const w = width * (1 - t * 0.75);
      positions.push(cx - px * w, cy, cz - pz * w, cx + px * w, cy, cz + pz * w);
      normals.push(Math.cos(angle), 0.25, Math.sin(angle), Math.cos(angle), 0.25, Math.sin(angle));
      uvs.push(0, t, 1, t);
      const shade = 0.55 + t * 0.55;
      colors.push(shade * 0.85, shade, shade * 0.8, shade * 0.85, shade, shade * 0.8);
    }
    for (let s = 0; s < segments; s++) {
      const a = base + s * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Lotusblüte (Rekonstruktion): eine Geometrie mit Vertexfarben,
 * Ursprung an der Blütenbasis, Durchmesser ≈ 2×radius.
 */
export function createBotanicalLotusFlowerGeometry(
  petalColor = '#ffffff',
  centerColor = '#ffe285',
  radius = 0.08,
): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const petal = new THREE.Color(petalColor);
  const center = new THREE.Color(centerColor);
  const paint = (geo: THREE.BufferGeometry, color: THREE.Color, tip?: THREE.Color) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    }
    const pos = g.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const t = tip ? THREE.MathUtils.clamp(pos.getY(i) / (radius * 1.2) + 0.4, 0, 1) : 0;
      const c = tip ? color.clone().lerp(tip, t * 0.55) : color;
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return g;
  };
  const rings: Array<[number, number, number]> = [
    [8, radius * 0.95, 0.95],
    [6, radius * 0.68, 0.55],
    [5, radius * 0.42, 0.25],
  ];
  for (const [count, dist, tilt] of rings) {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + dist * 4;
      const p = new THREE.SphereGeometry(radius * 0.52, 10, 8);
      p.scale(0.62, 1.25, 0.34);
      p.translate(0, radius * 0.42, 0);
      p.rotateX(tilt);
      p.rotateY(angle);
      p.translate(Math.cos(angle) * dist * 0.4, 0, Math.sin(angle) * dist * 0.4);
      parts.push(paint(p, petal, center));
    }
  }
  const pod = new THREE.CylinderGeometry(radius * 0.3, radius * 0.16, radius * 0.5, 12);
  pod.translate(0, radius * 0.32, 0);
  parts.push(paint(pod, center));
  const merged = mergeGeometries(parts, false);
  if (!merged) throw new Error('lotus merge failed');
  merged.computeBoundingSphere();
  return merged;
}
