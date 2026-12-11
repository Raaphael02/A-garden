import * as THREE from 'three';
import { getGraphicsCapabilities } from '../core/graphics';
import {
  applyTextureSampling,
  getProceduralTextureSet,
  resolveProceduralTextureAnisotropy,
} from './proceduralTextures';

/**
 * PBR-Oberflächen für Spielfigur, Tiere und Naturwesen (Paket E).
 *
 * Warum ein eigenes Modul statt `proceduralTextures.ts` (Paket A,
 * unverändert): Dort gibt es nur Bau-/Landschaftsoberflächen plus
 * 'fur'. Kleidung wurde bisher mit Putz-Normalmaps („plaster“),
 * Leder und Haare mit Fell-Texturen und der Strohhut mit Holz
 * gerendert – falsche Struktur und falscher Maßstab. Dieses Modul
 * ergänzt die fehlenden Kreaturen-Oberflächen (Haut, Haare, Strick,
 * Leinen, Leder, Stroh, Federn, Schuppen, Chitin, Membranen …) und
 * nutzt für Fell weiterhin die vorhandene API aus Paket A.
 *
 * Konventionen (wichtig für alle Konsumenten):
 * - Die Albedo ist eine nahezu neutrale Multiplikationskarte
 *   (Mittelwert ~0,9, nie Reinweiß). Die eigentliche Farbe trägt
 *   weiterhin `color` des Materials, dadurch bleiben Art-/Individuen-
 *   farben und Spielstände unverändert, helle Federn/Stoffe behalten
 *   aber Struktur im Sonnenlicht statt auszubrennen.
 * - Roughness ist absolut in den G-Kanal der ORM-Textur kodiert
 *   (R = AO, G = Roughness, B = Height). Materialien müssen daher
 *   `roughness: 1` setzen (Three multipliziert Skalar × Texel);
 *   `creatureSurfaceProps` liefert das bereits korrekt.
 * - Eine Texturkachel deckt `tileMeters` Meter ab. Repeats werden
 *   aus Körperumfang/-länge abgeleitet (`creatureRepeatForSize`) und
 *   auf ganze Zahlen gerundet, damit geschlossene Lathe-/Kugel-UVs
 *   nahtlos schließen. Alle Muster sind exakt kachelbar (ganzzahlige
 *   Frequenzen / periodisches Rauschen), außer 'butterfly-wing'
 *   (Einzelmuster über die ganze Flügelfläche, Clamp-Wrapping).
 * - Speicher: je Art 3 Texturen (Albedo, Normal, ORM), global
 *   gecacht; Repeat-Klone teilen sich in Three denselben
 *   GPU-Upload (Sampling-Parameter identisch halten).
 * - Schärfe (Renderfix Paket C): 192 px für alle Geräte war für
 *   die Musterfrequenzen zu wenig (Haarsträhnen 72 Zyklen =
 *   2,7 px/Zyklus, Baumwolle 68 Fäden, Strohfasern 160 Zyklen =
 *   1,2 px/Zyklus -> Moiré/Matsch in den Mips), dazu Albedo-
 *   Streuung teils nur 0,01–0,02 (Haut, Ei, Keratin, Geist).
 *   Jetzt Desktop 256 px (coat-flake 192), Mobil wie bisher
 *   192/128, breitere Shade-Formeln, kräftigere AO und
 *   größen-normierte Normal-Stärke.
 */

export type CreatureSurfaceKind =
  | 'skin'
  | 'hair'
  | 'knit'
  | 'linen'
  | 'cotton'
  | 'leather'
  | 'straw'
  | 'feather'
  | 'quill'
  | 'scale'
  | 'chitin'
  | 'membrane'
  | 'butterfly-wing'
  | 'shell'
  | 'keratin'
  | 'egg'
  | 'coat-flake'
  | 'spirit';

export interface CreatureSurfaceSpec {
  /** Kantenlänge der Textur Desktop in px. */
  size: number;
  /** Kantenlänge Mobil/Software-GL in px. */
  mobileSize: number;
  /** Weltgröße (m), die eine Kachel abdeckt – Maßstabs-Anker. */
  tileMeters: number;
  /** Stärke der Normal-Map im Material (normalScale). */
  normalScale: number;
  /** Kodierter Roughness-Bereich [min, max] der ORM-Textur. */
  roughnessRange: readonly [number, number];
  /** AO-Intensität im Material. */
  aoIntensity: number;
  /** Exakt kachelbar (false = Einzelmuster mit Clamp). */
  tileable: boolean;
}

export const CREATURE_SURFACE_SPECS: Record<
  CreatureSurfaceKind,
  CreatureSurfaceSpec
> = {
  skin: { size: 256, mobileSize: 192, tileMeters: 0.09, normalScale: 0.16, roughnessRange: [0.48, 0.7], aoIntensity: 0.35, tileable: true },
  hair: { size: 256, mobileSize: 192, tileMeters: 0.14, normalScale: 0.42, roughnessRange: [0.4, 0.72], aoIntensity: 0.55, tileable: true },
  knit: { size: 256, mobileSize: 192, tileMeters: 0.19, normalScale: 0.85, roughnessRange: [0.8, 0.96], aoIntensity: 0.8, tileable: true },
  linen: { size: 256, mobileSize: 192, tileMeters: 0.16, normalScale: 0.5, roughnessRange: [0.76, 0.93], aoIntensity: 0.6, tileable: true },
  cotton: { size: 256, mobileSize: 192, tileMeters: 0.12, normalScale: 0.36, roughnessRange: [0.68, 0.88], aoIntensity: 0.5, tileable: true },
  leather: { size: 256, mobileSize: 192, tileMeters: 0.14, normalScale: 0.55, roughnessRange: [0.44, 0.74], aoIntensity: 0.65, tileable: true },
  straw: { size: 256, mobileSize: 192, tileMeters: 0.16, normalScale: 0.65, roughnessRange: [0.68, 0.9], aoIntensity: 0.7, tileable: true },
  feather: { size: 256, mobileSize: 192, tileMeters: 0.1, normalScale: 0.6, roughnessRange: [0.6, 0.87], aoIntensity: 0.7, tileable: true },
  quill: { size: 256, mobileSize: 192, tileMeters: 0.1, normalScale: 0.7, roughnessRange: [0.62, 0.9], aoIntensity: 0.7, tileable: true },
  scale: { size: 256, mobileSize: 192, tileMeters: 0.07, normalScale: 0.7, roughnessRange: [0.28, 0.58], aoIntensity: 0.65, tileable: true },
  chitin: { size: 256, mobileSize: 192, tileMeters: 0.05, normalScale: 0.5, roughnessRange: [0.3, 0.62], aoIntensity: 0.55, tileable: true },
  membrane: { size: 256, mobileSize: 192, tileMeters: 0.09, normalScale: 0.3, roughnessRange: [0.18, 0.45], aoIntensity: 0.4, tileable: true },
  'butterfly-wing': { size: 256, mobileSize: 192, tileMeters: 0.1, normalScale: 0.18, roughnessRange: [0.35, 0.6], aoIntensity: 0.35, tileable: false },
  shell: { size: 256, mobileSize: 192, tileMeters: 0.06, normalScale: 0.45, roughnessRange: [0.32, 0.6], aoIntensity: 0.55, tileable: true },
  keratin: { size: 256, mobileSize: 192, tileMeters: 0.05, normalScale: 0.35, roughnessRange: [0.34, 0.62], aoIntensity: 0.45, tileable: true },
  egg: { size: 256, mobileSize: 192, tileMeters: 0.09, normalScale: 0.22, roughnessRange: [0.42, 0.68], aoIntensity: 0.4, tileable: true },
  'coat-flake': { size: 192, mobileSize: 128, tileMeters: 0.04, normalScale: 0.4, roughnessRange: [0.7, 0.95], aoIntensity: 0.6, tileable: true },
  spirit: { size: 256, mobileSize: 192, tileMeters: 0.22, normalScale: 0.3, roughnessRange: [0.5, 0.8], aoIntensity: 0.45, tileable: true },
};

/** Auflösung je Gerät (Mobil/Software-GL = kleinere Stufe). */
export function resolveCreatureTextureSize(
  kind: CreatureSurfaceKind,
  capabilities: { isMobile: boolean; isSoftwareGl: boolean },
): number {
  const spec = CREATURE_SURFACE_SPECS[kind];
  return capabilities.isMobile || capabilities.isSoftwareGl
    ? spec.mobileSize
    : spec.size;
}

export interface CreatureTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  /** ORM: R = AO, G = Roughness, B = Height. Als roughnessMap UND aoMap verwenden. */
  ormMap: THREE.CanvasTexture;
}

/** Roh-Puffer vor dem Canvas-Upload, damit Tests in Node prüfen können. */
export interface CreatureSurfaceBuffers {
  size: number;
  height: Float32Array;
  rough: Float32Array;
  ao: Float32Array;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  alpha: Float32Array;
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (e0: number, e1: number, x: number) => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** Deterministischer Hash in [0,1) für ganzzahlige Gitterkoordinaten. */
function hash2(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 974634211) | 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

/**
 * Periodisches Value-Noise: Gitter mit ganzzahliger Periode in beiden
 * Achsen, daher exakt kachelbar. fx/fy = Zellen je Kachel. Die
 * Gitterwerte werden gecacht (nur fx×fy Hashes statt 4 pro Pixel) –
 * das hält die synchrone Generierung beim ersten Mount auf Android
 * kurz; die Interpolation pro Pixel bleibt identisch.
 */
const NOISE_LATTICE_CACHE = new Map<number, Float32Array>();

function noiseLattice(fx: number, fy: number, seed: number): Float32Array {
  const key = (fx * 1024 + fy) * 1000003 + seed;
  let lattice = NOISE_LATTICE_CACHE.get(key);
  if (!lattice) {
    lattice = new Float32Array(fx * fy);
    for (let y = 0; y < fy; y++) {
      for (let x = 0; x < fx; x++) lattice[y * fx + x] = hash2(x, y, seed);
    }
    NOISE_LATTICE_CACHE.set(key, lattice);
  }
  return lattice;
}

function valueNoise(
  u: number,
  v: number,
  fx: number,
  fy: number,
  seed: number,
): number {
  const lattice = noiseLattice(fx, fy, seed);
  const x = u * fx;
  const y = v * fy;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const tx = x - ix;
  const ty = y - iy;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const x0 = ((ix % fx) + fx) % fx;
  const x1 = (x0 + 1) % fx;
  const y0 = ((iy % fy) + fy) % fy;
  const y1 = (y0 + 1) % fy;
  const a = lattice[y0 * fx + x0];
  const b = lattice[y0 * fx + x1];
  const c = lattice[y1 * fx + x0];
  const d = lattice[y1 * fx + x1];
  return lerp(lerp(a, b, sx), lerp(c, d, sx), sy);
}

function fbm(
  u: number,
  v: number,
  fx: number,
  fy: number,
  seed: number,
  octaves = 3,
): number {
  let sum = 0;
  let amp = 0.55;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(u, v, fx, fy, seed + o * 131) * amp;
    norm += amp;
    fx *= 2;
    fy *= 2;
    amp *= 0.55;
  }
  return sum / norm;
}

/**
 * Kachelbares zelluläres Rauschen (Worley) auf jittertem Gitter.
 * Liefert F1/F2 (Abstände in Zelleneinheiten) und den Zell-Hash.
 * Zellpunkte werden gecacht statt pro Pixel gehasht.
 */
interface CellularGrid {
  px: Float32Array;
  py: Float32Array;
  id: Float32Array;
}
const CELLULAR_CACHE = new Map<number, CellularGrid>();

function cellularGrid(cellsX: number, cellsY: number, seed: number): CellularGrid {
  const key = (cellsX * 1024 + cellsY) * 1000003 + seed;
  let grid = CELLULAR_CACHE.get(key);
  if (!grid) {
    const px = new Float32Array(cellsX * cellsY);
    const py = new Float32Array(cellsX * cellsY);
    const id = new Float32Array(cellsX * cellsY);
    for (let y = 0; y < cellsY; y++) {
      for (let x = 0; x < cellsX; x++) {
        const i = y * cellsX + x;
        px[i] = 0.15 + hash2(x, y, seed) * 0.7;
        py[i] = 0.15 + hash2(x, y, seed + 57) * 0.7;
        id[i] = hash2(x, y, seed + 113);
      }
    }
    grid = { px, py, id };
    CELLULAR_CACHE.set(key, grid);
  }
  return grid;
}

function cellular(
  u: number,
  v: number,
  cellsX: number,
  cellsY: number,
  seed: number,
): { f1: number; f2: number; id: number } {
  const grid = cellularGrid(cellsX, cellsY, seed);
  const x = u * cellsX;
  const y = v * cellsY;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let f1 = 1e9;
  let f2 = 1e9;
  let id = 0;
  for (let dy = -1; dy <= 1; dy++) {
    const cy = iy + dy;
    const wy = ((cy % cellsY) + cellsY) % cellsY;
    for (let dx = -1; dx <= 1; dx++) {
      const cx = ix + dx;
      const wx = ((cx % cellsX) + cellsX) % cellsX;
      const gi = wy * cellsX + wx;
      const ddx = cx + grid.px[gi] - x;
      const ddy = cy + grid.py[gi] - y;
      const dist = Math.sqrt(ddx * ddx + ddy * ddy);
      if (dist < f1) {
        f2 = f1;
        f1 = dist;
        id = grid.id[gi];
      } else if (dist < f2) {
        f2 = dist;
      }
    }
  }
  return { f1, f2, id };
}

interface PatternSample {
  height: number;
  /** Albedo-Multiplikator (neutral ~0,9). */
  shade: number;
  /** 0 = roughMin, 1 = roughMax der Art. */
  roughT: number;
  tintR: number;
  tintG: number;
  tintB: number;
  alpha: number;
}

function resetSample(s: PatternSample): PatternSample {
  s.height = 0.5;
  s.shade = 0.92;
  s.roughT = 0.5;
  s.tintR = 1;
  s.tintG = 1;
  s.tintB = 1;
  s.alpha = 1;
  return s;
}

/** Dreieckswelle in [0,1] für Strähnen-/Fadenprofile. */
const tri = (x: number) => 1 - Math.abs(1 - 2 * (x - Math.floor(x)));

function samplePattern(
  kind: CreatureSurfaceKind,
  u: number,
  v: number,
  out: PatternSample,
  macro: number,
  detail: number,
): PatternSample {
  const s = resetSample(out);
  switch (kind) {
    case 'skin': {
      // Großflächige Durchblutungs-Flecken + feine Poren + Mikrolinien.
      const blotch = fbm(u, v, 5, 5, 11, 3);
      const fine = fbm(u, v, 36, 36, 23, 2);
      const pore = cellular(u, v, 44, 44, 37);
      const poreDip = smoothstep(0.16, 0.02, pore.f1);
      s.height = 0.55 + (fine - 0.5) * 0.22 - poreDip * 0.3;
      s.shade = 0.93 + (blotch - 0.5) * 0.14 + (fine - 0.5) * 0.09 - poreDip * 0.08;
      // Wärmere (rötlichere) Flecken, kühlere Schattenpartien.
      s.tintR = 1 + (blotch - 0.5) * 0.07;
      s.tintB = 1 - (blotch - 0.5) * 0.06;
      s.roughT = clamp01(0.55 - (blotch - 0.5) * 0.5 + poreDip * 0.3);
      break;
    }
    case 'hair': {
      // Strähnenbündel laufen entlang v (Kopf: oben→unten,
      // Tube-Strähnen: uv.x wird am Konsumenten gedreht, s. dort).
      const warp = (fbm(u, v, 6, 3, 41, 2) - 0.5) * 0.03;
      const strand = tri((u + warp) * 72);
      const bundle = tri((u + warp * 0.5) * 9 + 0.13);
      const streak = fbm(u, v, 28, 3, 53, 2);
      s.height = 0.3 + strand * 0.45 + bundle * 0.25;
      s.shade = 0.68 + strand * 0.2 + bundle * 0.1 + (streak - 0.5) * 0.16;
      s.tintR = 1.02;
      s.tintB = 0.96;
      // Glanz auf den Strähnenkämmen, matt in den Furchen.
      s.roughT = clamp01(0.85 - strand * 0.55 - bundle * 0.2);
      break;
    }
    case 'knit': {
      // Glatt-rechts-Strick: V-Maschen, 14 Spalten × 18 Reihen.
      const cols = 14;
      const rows = 18;
      const cx = (u * cols) % 1;
      const cy = (v * rows) % 1;
      const colIdx = Math.floor(u * cols);
      const rowIdx = Math.floor(v * rows);
      const jitter = (hash2(colIdx, rowIdx, 61) - 0.5) * 0.05;
      // Zwei Schenkel des V: oben außen, unten Mitte.
      const legX = 0.36 * (1 - cy) + 0.03;
      const dLeg = Math.abs(Math.abs(cx - 0.5 + jitter) - legX);
      const ridge = smoothstep(0.17, 0.02, dLeg);
      // Garnzwirnung entlang der Schenkel + Flaum.
      const twist = tri((cy * 3 + Math.abs(cx - 0.5) * 2.2) % 1);
      const fuzz = fbm(u, v, 48, 48, 67, 2);
      s.height = 0.18 + ridge * (0.62 + twist * 0.14) + (fuzz - 0.5) * 0.1;
      s.shade = 0.74 + ridge * 0.24 + (fuzz - 0.5) * 0.07;
      s.roughT = clamp01(0.75 - ridge * 0.25 + (fuzz - 0.5) * 0.3);
      break;
    }
    case 'linen':
    case 'cotton': {
      // Leinwandbindung: Kette/Schuss im Wechsel oben, mit Slubs
      // (dickeren Garnstellen) beim Leinen, feiner bei Baumwolle.
      const threads = kind === 'linen' ? 52 : 68;
      const tx = u * threads;
      const ty = v * threads;
      const ix = Math.floor(tx);
      const iy = Math.floor(ty);
      const warpOnTop = (ix + iy) % 2 === 0;
      const fx = tx - ix;
      const fy = ty - iy;
      const profile = warpOnTop ? Math.sin(fx * Math.PI) : Math.sin(fy * Math.PI);
      const slub =
        kind === 'linen'
          ? 0.85 + hash2(warpOnTop ? ix : iy, 7, 71) * 0.3
          : 0.95 + hash2(warpOnTop ? ix : iy, 7, 71) * 0.1;
      const fiber = fbm(u, v, kind === 'linen' ? 90 : 110, 14, 73, 2);
      s.height = 0.25 + profile * 0.55 * slub + (fiber - 0.5) * 0.12;
      s.shade = 0.8 + profile * 0.17 + (fiber - 0.5) * 0.06;
      s.roughT = clamp01(0.7 - profile * 0.3 + (fiber - 0.5) * 0.35);
      break;
    }
    case 'leather': {
      // Narbenkorn: Zellen mit Faltenrändern, Poren, große Knickfalten.
      const grain = cellular(u, v, 20, 20, 83);
      const border = smoothstep(0.1, 0.0, grain.f2 - grain.f1);
      const pore = cellular(u, v, 64, 64, 89);
      const poreDip = smoothstep(0.14, 0.02, pore.f1);
      const crease = Math.pow(1 - Math.abs(fbm(u, v, 4, 4, 97, 3) * 2 - 1), 6);
      s.height =
        0.62 - border * 0.34 - poreDip * 0.22 - crease * 0.2 +
        (grain.id - 0.5) * 0.12;
      s.shade = 0.88 - border * 0.18 - crease * 0.12 + (grain.id - 0.5) * 0.13;
      s.tintR = 1.02;
      s.tintB = 0.95;
      // Polierte Kornkuppen glänzen, Falten bleiben matt.
      s.roughT = clamp01(0.45 + border * 0.4 + crease * 0.3 - grain.id * 0.15);
      break;
    }
    case 'straw': {
      // Geflochtene Strohbänder: diagonale Streifen im Wechsel
      // über/unter, Fasern längs zum Band.
      const diag = (u + v) * 9;
      const band = Math.floor(diag);
      const across = diag - band;
      const along = (u - v) * 9;
      const seg = Math.floor(along);
      const over = (band + seg) % 2 === 0;
      const crown = Math.sin(across * Math.PI);
      const fiber = tri((u - v) * 96 + hash2(band, seg, 101) * 0.4);
      const tone = 0.9 + hash2(band, seg, 103) * 0.14;
      s.height = (over ? 0.42 : 0.2) + crown * 0.42 + fiber * 0.06;
      s.shade = (0.72 + crown * 0.26 + fiber * 0.07) * tone;
      s.tintR = 1.03;
      s.tintG = 1.0;
      s.tintB = 0.9;
      s.roughT = clamp01(0.75 - crown * 0.35);
      break;
    }
    case 'feather': {
      // Überlappende Deckfedern: Reihen versetzt, Spitzen zeigen
      // nach -v (zum Schwanz), Kiel in der Mitte, Bärte diagonal.
      const rows = 7;
      const cols = 5;
      const rowFloat = v * rows;
      const row = Math.floor(rowFloat);
      const ry = rowFloat - row; // 0 = Spitze, 1 = Basis
      const offset = row % 2 === 0 ? 0 : 0.5;
      const colFloat = u * cols + offset;
      const col = Math.floor(colFloat);
      const cx = colFloat - col - 0.5;
      const width = 0.46 * (0.55 + 0.45 * Math.sin(Math.min(1, ry * 1.15) * Math.PI * 0.72));
      const edge = smoothstep(width, width - 0.14, Math.abs(cx));
      const rachis = smoothstep(0.045, 0.008, Math.abs(cx));
      const barbs = tri((Math.abs(cx) * 2.4 - ry * 1.6) * 7 + hash2(col, row, 107) * 0.3);
      const overlapShadow = smoothstep(0.16, 0.0, ry) * 0.5;
      const tone = 0.88 + hash2(col, row, 109) * 0.18;
      s.height =
        0.25 + edge * (0.3 + ry * 0.25) + rachis * 0.22 + barbs * 0.07 -
        overlapShadow * 0.25;
      s.shade =
        (0.76 + edge * 0.19 + barbs * 0.07 - overlapShadow * 0.22 +
          rachis * 0.05) * tone;
      s.roughT = clamp01(0.72 - rachis * 0.3 - edge * 0.12);
      break;
    }
    case 'quill': {
      // Stachel: dunkle Basis, helle Mitte, dunkle Spitze (entlang v),
      // Längsriefen entlang u. Auf der Mantel-Kugel wirkt das als
      // natürliches Banding-Mosaik, auf Flocken als echter Stachel.
      const band =
        smoothstep(0.05, 0.38, v) * (1 - smoothstep(0.72, 0.98, v));
      const ribs = tri(u * 56);
      const mottle = fbm(u, v, 10, 10, 113, 2);
      s.height = 0.35 + ribs * 0.3 + band * 0.15;
      s.shade = 0.58 + band * 0.42 + (mottle - 0.5) * 0.1;
      s.tintR = 1 + band * 0.04;
      s.tintB = 1 - band * 0.05;
      s.roughT = clamp01(0.8 - band * 0.3 - ribs * 0.15);
      break;
    }
    case 'scale': {
      // Fischschuppen: versetzte Bogenreihen, Spitzen nach -v,
      // feine Wachstumsringe, leichter Irisierungs-Tint je Schuppe.
      const rows = 8;
      const cols = 8;
      const rowFloat = v * rows;
      const row = Math.floor(rowFloat);
      const ry = rowFloat - row;
      const offset = row % 2 === 0 ? 0 : 0.5;
      const colFloat = u * cols + offset;
      const col = Math.floor(colFloat);
      const cx = colFloat - col - 0.5;
      const arc = Math.hypot(cx * 1.15, (ry - 0.92) * 0.95);
      const rim = smoothstep(0.52, 0.4, arc);
      const rings = tri(arc * 9);
      const id = hash2(col, row, 127);
      s.height = 0.3 + rim * (0.34 + ry * 0.2) + rings * 0.05;
      s.shade = 0.76 + rim * 0.24 + rings * 0.06 + (id - 0.5) * 0.11;
      // Dezenter Farbwechsel Silber↔Grün↔Blau je Schuppe.
      s.tintR = 0.96 + id * 0.07;
      s.tintG = 1.0;
      s.tintB = 1.05 - id * 0.09;
      s.roughT = clamp01(0.55 - rim * 0.35 + rings * 0.12);
      break;
    }
    case 'chitin': {
      // Insektenpanzer: feine Facettenzellen + Segmentfugen (v-Bänder).
      const cell = cellular(u, v, 30, 30, 131);
      const border = smoothstep(0.08, 0.0, cell.f2 - cell.f1);
      const seg = tri(v * 6);
      const groove = smoothstep(0.1, 0.0, seg);
      s.height = 0.58 - border * 0.26 - groove * 0.3 + (cell.id - 0.5) * 0.1;
      s.shade = 0.86 - border * 0.14 - groove * 0.18 + (cell.id - 0.5) * 0.12;
      s.roughT = clamp01(0.4 + border * 0.35 + groove * 0.3);
      break;
    }
    case 'membrane': {
      // Flügelmembran: Adernetz (Zellränder) über irisierender Haut.
      const cell = cellular(u, v, 7, 7, 137);
      const vein = smoothstep(0.07, 0.012, cell.f2 - cell.f1);
      const sheen = fbm(u, v, 6, 6, 139, 2);
      s.height = 0.42 + vein * 0.4;
      s.shade = 0.95 - vein * 0.3 + (sheen - 0.5) * 0.09;
      s.tintR = 0.97 + sheen * 0.06;
      s.tintB = 1.04 - sheen * 0.05;
      s.alpha = 0.72 + vein * 0.28;
      s.roughT = clamp01(0.35 + vein * 0.4);
      break;
    }
    case 'butterfly-wing': {
      // Einzelmuster über die Flügelfläche: Basis bei (0, 0.45),
      // Adern fächerförmig, dunkler Saum, Fleckenreihe, Farbverlauf.
      const dx = u;
      const dy = v - 0.45;
      const dist = Math.hypot(dx * 0.92, dy * 1.25);
      const angle = Math.atan2(dy, Math.max(0.02, dx));
      const veins = Math.pow(Math.abs(Math.sin(angle * 7)), 24);
      const border = smoothstep(0.78, 0.98, dist);
      const spots =
        smoothstep(0.09, 0.045, Math.abs(dist - 0.68)) *
        smoothstep(0.45, 0.75, Math.abs(Math.sin(angle * 5 + 0.4)));
      const scales = fbm(u, v, 60, 60, 149, 2);
      s.height = 0.45 + veins * 0.25 + (scales - 0.5) * 0.12;
      s.shade =
        (0.82 + (1 - dist) * 0.18 + (scales - 0.5) * 0.07) *
        (1 - border * 0.62) *
        (1 - spots * 0.35) *
        (1 - veins * 0.18);
      s.tintR = 1 + (1 - dist) * 0.04;
      s.tintB = 0.97 + dist * 0.05;
      s.roughT = clamp01(0.55 - (scales - 0.5) * 0.3 + border * 0.2);
      break;
    }
    case 'shell': {
      // Schneckenhaus (Tube-UV: u längs der Spirale, v um die Röhre):
      // Wachstumsriefen quer, dunkles Spiralband längs.
      const growth = tri(u * 44 + fbm(u, v, 8, 8, 151, 2) * 1.4);
      const band = Math.exp(-Math.pow((v - 0.32) * 4.2, 2));
      const band2 = Math.exp(-Math.pow((v - 0.78) * 6.5, 2)) * 0.6;
      const mottle = fbm(u, v, 14, 6, 157, 2);
      s.height = 0.5 + growth * 0.22;
      s.shade = 0.9 + growth * 0.07 - band * 0.3 - band2 * 0.18 + (mottle - 0.5) * 0.08;
      s.tintR = 1.02;
      s.tintB = 0.94;
      s.roughT = clamp01(0.5 - growth * 0.2 + band * 0.15);
      break;
    }
    case 'keratin': {
      // Schnabel/Kralle/Horn: Längsstreifen entlang v, feine Riefen.
      const streak = fbm(u, v, 30, 3, 163, 2);
      const ribs = tri(u * 64 + streak * 1.6);
      s.height = 0.45 + ribs * 0.2 + (streak - 0.5) * 0.16;
      s.shade = 0.76 + streak * 0.26 + ribs * 0.07;
      s.tintR = 1.02;
      s.tintB = 0.95;
      s.roughT = clamp01(0.9 - streak * 0.85);
      break;
    }
    case 'egg': {
      // Eierschale: feine Poren + unregelmäßige Sprenkel.
      const pore = cellular(u, v, 56, 56, 167);
      const poreDip = smoothstep(0.13, 0.02, pore.f1);
      const speckleCell = cellular(u, v, 11, 11, 173);
      const speckle =
        smoothstep(0.3, 0.08, speckleCell.f1) *
        smoothstep(0.35, 0.7, speckleCell.id);
      const mottle = fbm(u, v, 7, 7, 179, 2);
      s.height = 0.56 - poreDip * 0.24 + speckle * 0.06;
      s.shade = 0.95 + (mottle - 0.5) * 0.09 - speckle * 0.36 - poreDip * 0.06;
      s.tintR = 1 + speckle * 0.05;
      s.tintB = 1 - speckle * 0.09;
      s.roughT = clamp01(0.5 + poreDip * 0.3 - speckle * 0.1);
      break;
    }
    case 'coat-flake': {
      // Fell-/Federflocke (Lathe-UV: v 0 = Basis, 1 = Spitze):
      // Strähnen mit Alpha-Ausfransung zur Spitze, Wurzel dunkler
      // (AO), Spitze heller – bricht die glatte Flockensilhouette.
      const strands = tri(u * 26 + (fbm(u, v, 8, 2, 181, 2) - 0.5) * 1.2);
      const clump = fbm(u, v, 12, 3, 191, 2);
      const tipFade = smoothstep(1.0, 0.55, v);
      s.height = 0.35 + strands * 0.4;
      s.shade = 0.72 + v * 0.3 + strands * 0.08 + (clump - 0.5) * 0.1;
      s.alpha = clamp01(
        (0.35 + strands * 0.75) * (0.25 + tipFade * 0.75) +
          (clump - 0.5) * 0.25,
      );
      s.roughT = clamp01(0.8 - strands * 0.25);
      break;
    }
    case 'spirit': {
      // Naturwesen: weiche, wolkige Fell-/Moosmottlung mit seltenen
      // Lichtpunkten – magisch, aber dezent (kein Neon).
      const cloud = fbm(u, v, 5, 5, 197, 3);
      const strands = tri(u * 40 + (cloud - 0.5) * 2.2);
      const sparkleCell = cellular(u, v, 22, 22, 199);
      const sparkle =
        smoothstep(0.07, 0.01, sparkleCell.f1) *
        smoothstep(0.82, 0.97, sparkleCell.id);
      s.height = 0.4 + strands * 0.25 + (cloud - 0.5) * 0.2;
      s.shade = 0.78 + cloud * 0.24 + strands * 0.08 + sparkle * 0.35;
      s.tintG = 1 + sparkle * 0.06;
      s.tintB = 1 + sparkle * 0.1;
      s.roughT = clamp01(0.98 - cloud * 0.8 - sparkle * 0.4);
      break;
    }
  }
  // Makro-Variation gegen sichtbares Kacheln (zwei Skalen, periodisch;
  // Felder werden je Größe einmal vorberechnet und geteilt).
  if (CREATURE_SURFACE_SPECS[kind].tileable) {
    s.shade *= 0.94 + macro * 0.12;
    s.shade *= 0.98 + detail * 0.04;
    s.height = clamp01(s.height + (detail - 0.5) * 0.04);
  }
  s.shade = clamp01(s.shade);
  s.height = clamp01(s.height);
  return s;
}

function blurField(field: Float32Array, size: number, radius: number): Float32Array {
  const tmp = new Float32Array(field.length);
  const out = new Float32Array(field.length);
  const wrap = (i: number) => ((i % size) + size) % size;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += field[y * size + wrap(x + k)];
      tmp[y * size + x] = sum / (2 * radius + 1);
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += tmp[wrap(y + k) * size + x];
      out[y * size + x] = sum / (2 * radius + 1);
    }
  }
  return out;
}

const MACRO_FIELD_CACHE = new Map<
  number,
  { macro: Float32Array; detail: Float32Array }
>();

function macroFields(size: number): {
  macro: Float32Array;
  detail: Float32Array;
} {
  let fields = MACRO_FIELD_CACHE.get(size);
  if (!fields) {
    const macro = new Float32Array(size * size);
    const detail = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        macro[i] = fbm(x / size, y / size, 2, 2, 211, 2);
        detail[i] = fbm(x / size, y / size, 9, 9, 223, 2);
      }
    }
    fields = { macro, detail };
    MACRO_FIELD_CACHE.set(size, fields);
  }
  return fields;
}

export function generateCreatureSurfaceBuffers(
  kind: CreatureSurfaceKind,
  sizeOverride?: number,
): CreatureSurfaceBuffers {
  const spec = CREATURE_SURFACE_SPECS[kind];
  const size = sizeOverride ?? spec.size;
  const len = size * size;
  const height = new Float32Array(len);
  const rough = new Float32Array(len);
  const r = new Float32Array(len);
  const g = new Float32Array(len);
  const b = new Float32Array(len);
  const alpha = new Float32Array(len);
  const [roughMin, roughMax] = spec.roughnessRange;
  const { macro, detail } = macroFields(size);
  const sample: PatternSample = {
    height: 0,
    shade: 0,
    roughT: 0,
    tintR: 1,
    tintG: 1,
    tintB: 1,
    alpha: 1,
  };
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      const s = samplePattern(kind, u, v, sample, macro[i], detail[i]);
      height[i] = s.height;
      rough[i] = lerp(roughMin, roughMax, clamp01(s.roughT));
      r[i] = clamp01(s.shade * s.tintR);
      g[i] = clamp01(s.shade * s.tintG);
      b[i] = clamp01(s.shade * s.tintB);
      alpha[i] = clamp01(s.alpha);
    }
  }
  // Kavitäts-AO: Vertiefungen gegenüber der Umgebung abdunkeln.
  // Radius in UV-Einheiten konstant (3 Texel bei 192 px Referenz).
  const blurred = blurField(
    height,
    size,
    Math.max(1, Math.round((3 * size) / 192)),
  );
  const ao = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const cavity = Math.max(0, blurred[i] - height[i]);
    ao[i] = clamp01(1 - cavity * 3.0 - (1 - height[i]) * 0.16);
    if (ao[i] < 0.42) ao[i] = 0.42;
  }
  return { size, height, rough, ao, r, g, b, alpha };
}

function creatureAnisotropy(): number {
  return resolveProceduralTextureAnisotropy(getGraphicsCapabilities());
}

function buildCanvasTexture(
  size: number,
  fill: (data: Uint8ClampedArray, i: number) => void,
  options: { srgb: boolean; tileable: boolean },
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    for (let i = 0; i < size * size; i++) fill(img.data, i);
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  if (options.srgb) tex.colorSpace = THREE.SRGBColorSpace;
  const wrap = options.tileable ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapS = wrap;
  tex.wrapT = wrap;
  applyTextureSampling(tex, creatureAnisotropy());
  tex.needsUpdate = true;
  return tex;
}

function buildNormalTexture(
  buf: CreatureSurfaceBuffers,
  tileable: boolean,
): THREE.CanvasTexture {
  const { size, height } = buf;
  // Stärke auf 192 px normiert (Gradient pro Texel ~ 1/size).
  const strength = 2.4 * (size / 192);
  const sample = (x: number, y: number) => {
    if (tileable) {
      const wx = ((x % size) + size) % size;
      const wy = ((y % size) + size) % size;
      return height[wy * size + wx];
    }
    const cx = Math.min(size - 1, Math.max(0, x));
    const cy = Math.min(size - 1, Math.max(0, y));
    return height[cy * size + cx];
  };
  return buildCanvasTexture(
    size,
    (data, i) => {
      const x = i % size;
      const y = Math.floor(i / size);
      const dx =
        sample(x + 1, y - 1) + 2 * sample(x + 1, y) + sample(x + 1, y + 1) -
        (sample(x - 1, y - 1) + 2 * sample(x - 1, y) + sample(x - 1, y + 1));
      const dy =
        sample(x - 1, y + 1) + 2 * sample(x, y + 1) + sample(x + 1, y + 1) -
        (sample(x - 1, y - 1) + 2 * sample(x, y - 1) + sample(x + 1, y - 1));
      // Vorzeichen wie in proceduralTextures.ts (Paket A), damit
      // Reliefrichtung und flipY-Verhalten konsistent bleiben.
      let nx = -dx * strength;
      let ny = dy * strength;
      const nz = 1;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      const idx = i * 4;
      data[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    },
    { srgb: false, tileable },
  );
}

const TEXTURE_CACHE = new Map<string, CreatureTextureSet>();

export function getCreatureTextureSet(
  kind: CreatureSurfaceKind,
  repeatX = 1,
  repeatY = 1,
): CreatureTextureSet {
  const rx = Math.max(1, Math.round(repeatX));
  const ry = Math.max(1, Math.round(repeatY));
  const size = resolveCreatureTextureSize(kind, getGraphicsCapabilities());
  const key = `${kind}:${size}:${rx}x${ry}`;
  const existing = TEXTURE_CACHE.get(key);
  if (existing) return existing;

  const baseKey = `${kind}:${size}:1x1`;
  let baseSet = TEXTURE_CACHE.get(baseKey);
  if (!baseSet) {
    const spec = CREATURE_SURFACE_SPECS[kind];
    const buf = generateCreatureSurfaceBuffers(kind, size);
    baseSet = {
      map: buildCanvasTexture(
        buf.size,
        (data, i) => {
          const idx = i * 4;
          data[idx] = Math.round(buf.r[i] * 255);
          data[idx + 1] = Math.round(buf.g[i] * 255);
          data[idx + 2] = Math.round(buf.b[i] * 255);
          data[idx + 3] = Math.round(buf.alpha[i] * 255);
        },
        { srgb: true, tileable: spec.tileable },
      ),
      normalMap: buildNormalTexture(buf, spec.tileable),
      ormMap: buildCanvasTexture(
        buf.size,
        (data, i) => {
          const idx = i * 4;
          data[idx] = Math.round(buf.ao[i] * 255);
          data[idx + 1] = Math.round(buf.rough[i] * 255);
          data[idx + 2] = Math.round(buf.height[i] * 255);
          data[idx + 3] = 255;
        },
        { srgb: false, tileable: spec.tileable },
      ),
    };
    TEXTURE_CACHE.set(baseKey, baseSet);
  }
  if (rx === 1 && ry === 1) return baseSet;

  const cloneWithRepeat = (src: THREE.CanvasTexture) => {
    const tex = src.clone();
    tex.image = src.image;
    tex.repeat.set(rx, ry);
    applyTextureSampling(tex, creatureAnisotropy());
    tex.needsUpdate = true;
    return tex;
  };
  const repeated: CreatureTextureSet = {
    map: cloneWithRepeat(baseSet.map),
    normalMap: cloneWithRepeat(baseSet.normalMap),
    ormMap: cloneWithRepeat(baseSet.ormMap),
  };
  TEXTURE_CACHE.set(key, repeated);
  return repeated;
}

/**
 * Maßstabsgerechte, ganzzahlige Repeats aus Körpermaßen: Eine Kachel
 * deckt `tileMeters` ab, also bekommt ein Vogelkopf (Umfang ~0,15 m)
 * weniger Wiederholungen als ein Hundekörper (~0,85 m) – die
 * Feder-/Fellstruktur bleibt absolut gleich groß statt mit dem Tier
 * zu wachsen. Ganze Zahlen halten geschlossene UVs nahtlos.
 */
export function creatureRepeatForSize(
  kind: CreatureSurfaceKind,
  circumferenceMeters: number,
  lengthMeters: number,
): { repeatX: number; repeatY: number } {
  const tile = CREATURE_SURFACE_SPECS[kind].tileMeters;
  const clampRepeat = (meters: number) =>
    Math.min(14, Math.max(1, Math.round(meters / tile)));
  return {
    repeatX: clampRepeat(circumferenceMeters),
    repeatY: clampRepeat(lengthMeters),
  };
}

/**
 * Fertige Material-Props für JSX (`<meshPhysicalMaterial {...props} />`)
 * bzw. Material-Konstruktoren. Enthält bewusst `roughness: 1`, weil
 * die absolute Roughness in der ORM-Textur steckt.
 */
export function creatureSurfaceProps(
  kind: CreatureSurfaceKind,
  repeatX = 1,
  repeatY = 1,
): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  normalScale: THREE.Vector2;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  aoMapIntensity: number;
  roughness: number;
} {
  const spec = CREATURE_SURFACE_SPECS[kind];
  const set = getCreatureTextureSet(kind, repeatX, repeatY);
  return {
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(spec.normalScale, spec.normalScale),
    roughnessMap: set.ormMap,
    aoMap: set.ormMap,
    aoMapIntensity: spec.aoIntensity,
    roughness: 1,
  };
}

/**
 * Fell über die vorhandene Paket-A-API, aber mit maßstabsgerechtem
 * Repeat statt pauschal 2×2 für Kaninchen bis Hund. Die Fellkachel
 * von Paket A deckt erfahrungsgemäß ~0,22 m ab (Strähnenpitch ~5 mm).
 */
export const FUR_TILE_METERS = 0.22;

export function furSurfaceProps(
  circumferenceMeters: number,
  lengthMeters: number,
): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  normalScale: THREE.Vector2;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  aoMapIntensity: number;
  roughness: number;
} {
  const rx = Math.min(8, Math.max(1, Math.round(circumferenceMeters / FUR_TILE_METERS)));
  const ry = Math.min(8, Math.max(1, Math.round(lengthMeters / FUR_TILE_METERS)));
  const set = getProceduralTextureSet('fur', rx, ry);
  return {
    map: set.map,
    normalMap: set.normalMap,
    normalScale: new THREE.Vector2(0.38, 0.38),
    roughnessMap: set.roughnessMap,
    aoMap: set.aoMap,
    aoMapIntensity: 0.5,
    // Paket-A-RoughnessMap kodiert absolut (0,68–0,92): Skalar 1.
    roughness: 1,
  };
}

/**
 * Deterministische Individuen-Nuance: kleine, natürliche Farb- und
 * Helligkeitsvariation je Seed (kein Zufall pro Render, kein
 * Spielstand-Einfluss). `amount` 1 = dezent, 2 = deutlich.
 */
export function creatureIndividualTint(
  baseColor: string,
  seed: number,
  amount = 1,
): string {
  const h1 = hash2(seed | 0, 17, 307) * 2 - 1;
  const h2 = hash2(seed | 0, 29, 311) * 2 - 1;
  const h3 = hash2(seed | 0, 43, 313) * 2 - 1;
  const color = new THREE.Color(baseColor);
  color.offsetHSL(
    h1 * 0.014 * amount,
    h2 * 0.035 * amount,
    h3 * 0.03 * amount,
  );
  return `#${color.getHexString()}`;
}

/** Geschätzter GPU-Speicher aller bisher erzeugten Kreaturen-Sets (MB, inkl. Mips). */
export function creatureTextureMemoryMb(): number {
  const seen = new Set<unknown>();
  let bytes = 0;
  for (const [key, set] of TEXTURE_CACHE) {
    // Key: kind:size:repeat — Repeat-Klone teilen den GPU-Upload,
    // deshalb je Textur-Objekt nur einmal zählen (Basis-Set).
    const size = Number(key.split(':')[1]) || 192;
    for (const tex of [set.map, set.normalMap, set.ormMap]) {
      if (seen.has(tex)) continue;
      seen.add(tex);
      // Nur das Basis-Set (1x1) repräsentiert den Upload; Klone
      // zeigen auf dieselbe Source mit gleichen Sampling-Parametern.
      if (!key.endsWith(':1x1')) continue;
      bytes += size * size * 4 * (4 / 3);
    }
  }
  return bytes / (1024 * 1024);
}
