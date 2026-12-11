import * as THREE from 'three';
import { getGraphicsCapabilities } from '../core/graphics';

export type ProceduralSurfaceKind =
  | 'wood'
  | 'shingle'
  | 'stone'
  | 'granite'
  | 'sandstone'
  | 'slate'
  | 'limestone'
  | 'bark'
  | 'birch-bark'
  | 'plaster'
  | 'foliage'
  | 'fur'
  | 'meadow'
  | 'moss'
  | 'earth'
  | 'gravel'
  | 'metal'
  | 'water-normal';

export interface ProceduralTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  /** Cavity-AO aus der Height-Map (siehe generateSurfaceBuffers). */
  aoMap: THREE.CanvasTexture;
}

const TEXTURE_CACHE = new Map<string, ProceduralTextureSet>();

/**
 * Anisotropie pro Qualitätsstufe: Desktop 8 (schärfere Texturen in
 * flachem Blickwinkel, z. B. Pfad/Wiese), Mobile und Software-GL
 * bleiben beim bisherigen Wert 4. Three klemmt beim Upload selbst auf
 * `gl.capabilities.getMaxAnisotropy()`, ein zu hoher Wert ist also
 * ungefährlich. Rein und exportiert, damit die Stufen testbar sind,
 * ohne die öffentliche API von getProceduralTextureSet zu ändern.
 */
export function resolveProceduralTextureAnisotropy(capabilities: {
  isMobile: boolean;
  isSoftwareGl: boolean;
}): number {
  if (capabilities.isSoftwareGl || capabilities.isMobile) return 4;
  return 8;
}

function proceduralTextureAnisotropy(): number {
  return resolveProceduralTextureAnisotropy(getGraphicsCapabilities());
}

function createPrng(seed: number) {
  let state = seed >>> 0 || 1337;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/**
 * Tileable periodic multi-octave noise in [0, 1].
 */
function createTileableField(
  size: number,
  seed: number,
  baseFreq = 4,
  octaves = 4,
): Float32Array {
  const rand = createPrng(seed);
  const modes: Array<{ fx: number; fy: number; phase: number; amp: number }> = [];
  for (let oct = 0; oct < octaves; oct++) {
    const freq = baseFreq * Math.pow(2, oct);
    const amp = 1 / Math.pow(1.82, oct);
    for (let k = 0; k < 3; k++) {
      const fx = Math.max(1, Math.round((rand() * 0.8 + 0.2) * freq));
      const fy = Math.max(1, Math.round((rand() * 0.8 + 0.2) * freq));
      modes.push({
        fx: rand() > 0.5 ? fx : -fx,
        fy: rand() > 0.5 ? fy : -fy,
        phase: rand() * Math.PI * 2,
        amp,
      });
    }
  }

  const field = new Float32Array(size * size);
  let minVal = Infinity;
  let maxVal = -Infinity;

  // Separabel statt sin() pro Pixel und Modus:
  // sin(u*fx + v*fy + phase) = sin(u*fx+phase)*cos(v*fy)
  //                          + cos(u*fx+phase)*sin(v*fy).
  // Die vier 1D-Tabellen pro Modus kosten size*4 Trig-Aufrufe statt
  // size*size; bei 384² und 12 Modi sind das ~18k statt ~1,8 Mio.
  // sin()-Aufrufe pro Feld. Eine Oberfläche baut 5-6 Felder, also
  // war die synchrone Generierung auf Android ein spürbarer Hitch
  // beim ersten Betreten einer Area. Mathematisch identisch
  // (Float-Differenzen < 1e-6), Kachelbarkeit bleibt exakt, weil
  // fx/fy ganzzahlig sind und die Tabellen periodisch in size sind.
  const modeTables = modes.map((mode) => {
    const sinX = new Float32Array(size);
    const cosX = new Float32Array(size);
    const sinY = new Float32Array(size);
    const cosY = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      const angle = (i / size) * Math.PI * 2;
      sinX[i] = Math.sin(angle * mode.fx + mode.phase);
      cosX[i] = Math.cos(angle * mode.fx + mode.phase);
      sinY[i] = Math.sin(angle * mode.fy);
      cosY[i] = Math.cos(angle * mode.fy);
    }
    return { amp: mode.amp, sinX, cosX, sinY, cosY };
  });

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let m = 0; m < modeTables.length; m++) {
        const table = modeTables[m];
        sum +=
          (table.sinX[x] * table.cosY[y] + table.cosX[x] * table.sinY[y]) *
          table.amp;
      }
      field[y * size + x] = sum;
      if (sum < minVal) minVal = sum;
      if (sum > maxVal) maxVal = sum;
    }
  }

  const span = Math.max(1e-5, maxVal - minVal);
  for (let i = 0; i < field.length; i++) {
    field[i] = (field[i] - minVal) / span;
  }
  return field;
}

function buildNormalTextureFromHeight(
  height: Float32Array,
  size: number,
  strength: number,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    const sample = (x: number, y: number) => {
      const wx = ((x % size) + size) % size;
      const wy = ((y % size) + size) % size;
      return height[wy * size + wx];
    };

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const tl = sample(x - 1, y - 1);
        const t = sample(x, y - 1);
        const tr = sample(x + 1, y - 1);
        const l = sample(x - 1, y);
        const r = sample(x + 1, y);
        const bl = sample(x - 1, y + 1);
        const b = sample(x, y + 1);
        const br = sample(x + 1, y + 1);

        const dX = tr + 2 * r + br - (tl + 2 * l + bl);
        const dY = bl + 2 * b + br - (tl + 2 * t + tr);

        let nx = -dX * strength;
        let ny = -dY * strength;
        let nz = 1.0;
        const len = Math.hypot(nx, ny, nz) || 1;
        nx /= len;
        ny /= len;
        nz /= len;

        const idx = (y * size + x) * 4;
        d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
        d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
        d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = proceduralTextureAnisotropy();
  tex.needsUpdate = true;
  return tex;
}

function buildGrayTexture(
  values: Float32Array,
  size: number,
  minOut: number,
  maxOut: number,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let i = 0; i < size * size; i++) {
      const v = Math.round(
        THREE.MathUtils.clamp(
          THREE.MathUtils.lerp(minOut, maxOut, values[i]),
          0,
          1,
        ) * 255,
      );
      const idx = i * 4;
      d[idx] = v;
      d[idx + 1] = v;
      d[idx + 2] = v;
      d[idx + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = proceduralTextureAnisotropy();
  tex.needsUpdate = true;
  return tex;
}

function buildAlbedoTexture(
  rField: Float32Array,
  gField: Float32Array,
  bField: Float32Array,
  size: number,
  repeatX: number,
  repeatY: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let i = 0; i < size * size; i++) {
      const idx = i * 4;
      d[idx] = Math.round(THREE.MathUtils.clamp(rField[i], 0, 1) * 255);
      d[idx + 1] = Math.round(THREE.MathUtils.clamp(gField[i], 0, 1) * 255);
      d[idx + 2] = Math.round(THREE.MathUtils.clamp(bField[i], 0, 1) * 255);
      d[idx + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = proceduralTextureAnisotropy();
  tex.needsUpdate = true;
  return tex;
}

/**
 * Roh-Puffer einer Oberfläche vor dem Canvas-Upload. Exportiert, damit
 * Tests die generierten Felder (Wertebereiche, Kachelbarkeit, Farb-
 * verhältnisse) in Node prüfen können, wo es kein Canvas gibt.
 */
export interface ProceduralSurfaceBuffers {
  size: number;
  height: Float32Array;
  rough: Float32Array;
  /** Ambient Occlusion in [0,1]: 1 = offen, dunkler in Vertiefungen. */
  ao: Float32Array;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  normalStrength: number;
  roughMin: number;
  roughMax: number;
}

type ProceduralSurfaceBuffersBase = Omit<ProceduralSurfaceBuffers, 'ao'>;

function generateSurfaceBuffersBase(
  kind: ProceduralSurfaceKind,
): ProceduralSurfaceBuffersBase {
  const size =
    kind === 'meadow' || kind === 'stone' || kind === 'granite' || kind === 'sandstone' || kind === 'slate' || kind === 'limestone' || kind === 'bark' || kind === 'earth'
      ? 384
      : kind === 'plaster'
        ? 192
        : 256;
  const len = size * size;
  const height = new Float32Array(len);
  const rough = new Float32Array(len);
  const r = new Float32Array(len);
  const g = new Float32Array(len);
  const b = new Float32Array(len);

  if (kind === 'wood') {
    const baseNoise = createTileableField(size, 101, 4, 4);
    const fineNoise = createTileableField(size, 203, 16, 4);
    const knotNoise = createTileableField(size, 251, 3, 3);
    const planks = 5;
    const knotRand = createPrng(271);
    const knots: Array<{ x: number; y: number; r: number }> = [];
    for (let k = 0; k < 5; k++) {
      knots.push({ x: knotRand(), y: knotRand(), r: 0.035 + knotRand() * 0.03 });
    }
    for (let y = 0; y < size; y++) {
      const v = y / size;
      const plankIdx = Math.floor(v * planks);
      const plankLocal = (v * planks) % 1;
      const seam = Math.min(plankLocal, 1 - plankLocal);
      const seamDip = seam < 0.042 ? (1 - seam / 0.042) * 0.78 : 0;
      const plankTint = 0.92 + ((plankIdx * 37) % 11) * 0.015;

      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        const grainWave = Math.sin(
          (v * 28 +
            baseNoise[i] * 2.6 +
            knotNoise[i] * 1.1 +
            Math.sin(u * Math.PI * 2 + plankIdx) * 0.35) *
            Math.PI,
        );
        const grain = grainWave * 0.5 + 0.5;
        // Astknorren: konzentrische Ringe + dunkler Kern, elliptisch
        // in Maserungsrichtung gestreckt.
        let knotRelief = 0;
        let knotShade = 1;
        for (const knot of knots) {
          let dx = Math.abs(u - knot.x);
          let dy = Math.abs(v - knot.y);
          if (dx > 0.5) dx = 1 - dx;
          if (dy > 0.5) dy = 1 - dy;
          const dist = Math.hypot(dx * 0.62, dy);
          if (dist < knot.r * 2.4) {
            const falloff = Math.exp(-dist / knot.r);
            knotRelief += Math.sin(dist * 150) * 0.045 * falloff - falloff * 0.05;
            knotShade *= 1 - falloff * 0.3;
          }
        }
        const h = THREE.MathUtils.clamp(
          0.6 * grain + 0.28 * fineNoise[i] + 0.12 * baseNoise[i] - seamDip + knotRelief,
          0,
          1,
        );
        const tone = plankTint * (0.82 + h * 0.26) * (1 - seamDip * 0.5) * knotShade;
        height[i] = h;
        rough[i] = 1 - h * 0.45;
        r[i] = tone;
        g[i] = tone * 0.96;
        b[i] = tone * 0.91;
      }
    }
    return {
      size,
      height,
      rough,
      r,
      g,
      b,
      normalStrength: 2.0,
      roughMin: 0.66,
      roughMax: 0.96,
    };
  }

  if (kind === 'shingle') {
    const noise = createTileableField(size, 307, 6, 4);
    const rows = 6;
    const cols = 4;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      const row = Math.floor(v * rows);
      const rowLocal = (v * rows) % 1;
      const rowShadow = rowLocal < 0.1 ? (1 - rowLocal / 0.1) * 0.65 : 0;
      const stagger = (row % 2) * 0.5;

      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        const colPos = (u * cols + stagger) % 1;
        const colIdx = Math.floor(u * cols + stagger);
        const colSeam = Math.min(colPos, 1 - colPos);
        const colDip = colSeam < 0.04 ? (1 - colSeam / 0.04) * 0.55 : 0;
        const shingleHash = ((row * 17 + colIdx * 31) % 9) * 0.022;
        const bevel = Math.min(1, rowLocal * 1.15);
        const h = THREE.MathUtils.clamp(
          0.52 * bevel + 0.35 * noise[i] - rowShadow - colDip,
          0,
          1,
        );
        const shade = (0.8 + h * 0.26 + shingleHash) * (1 - rowShadow * 0.45);
        height[i] = h;
        rough[i] = 0.85 - h * 0.25;
        r[i] = shade;
        g[i] = shade * 0.97;
        b[i] = shade * 0.94;
      }
    }
    return {
      size,
      height,
      rough,
      r,
      g,
      b,
      normalStrength: 2.35,
      roughMin: 0.66,
      roughMax: 0.95,
    };
  }

  if (
    kind === 'stone' ||
    kind === 'granite' ||
    kind === 'sandstone' ||
    kind === 'slate' ||
    kind === 'limestone'
  ) {
    // Paket B: Gesteinsarten statt einer generischen Steinfarbe.
    // Granit = Kristall-Sprenkel, Sandstein = Schichtbänder,
    // Schiefer = feine Lamination, Kalkstein = Poren/Grübchen.
    const rockSeed =
      kind === 'granite' ? 1103 : kind === 'sandstone' ? 2207 : kind === 'slate' ? 3313 : kind === 'limestone' ? 4421 : 0;
    const macro = createTileableField(size, 419 + rockSeed, 5, 4);
    const micro = createTileableField(size, 521 + rockSeed, kind === 'granite' ? 34 : 20, 4);
    const lichen = createTileableField(size, 631 + rockSeed, 7, 3);
    const rand = createPrng(613 + rockSeed);
    const cellCount =
      kind === 'slate' ? 10 : kind === 'limestone' ? 26 : kind === 'granite' ? 14 : 18;
    const pts: Array<{ x: number; y: number; tint: number }> = [];
    for (let k = 0; k < cellCount; k++) {
      pts.push({ x: rand(), y: rand(), tint: 0.84 + rand() * 0.24 });
    }
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        let d1 = 9;
        let d2 = 9;
        let bestTint = 1;
        for (let k = 0; k < cellCount; k++) {
          const p = pts[k];
          let dx = Math.abs(u - p.x);
          let dy = Math.abs(v - p.y);
          if (dx > 0.5) dx = 1 - dx;
          if (dy > 0.5) dy = 1 - dy;
          const dist = Math.hypot(dx, dy);
          if (dist < d1) {
            d2 = d1;
            d1 = dist;
            bestTint = p.tint;
          } else if (dist < d2) {
            d2 = dist;
          }
        }
        const i = y * size + x;
        const edgeDist = d2 - d1;
        const fracture = THREE.MathUtils.smoothstep(edgeDist, 0.005, 0.036);
        const mineral = macro[i] * 0.45 + micro[i] * 0.55;
        // Art-spezifisches Relief/Farbmuster (v = Höhe auf dem Fels).
        let kindRelief = 0;
        let kindShade = 1;
        let warmShift = 0;
        let coolShift = 0;
        if (kind === 'granite') {
          // Helle Quarz-/dunkle Glimmer-Kristalle als feines Sprenkel.
          const crystal = micro[i] > 0.78 ? (micro[i] - 0.78) * 2.2 : micro[i] < 0.2 ? (0.2 - micro[i]) * -1.8 : 0;
          kindRelief = crystal * 0.12;
          kindShade = 1 + crystal * 0.16;
          warmShift = crystal > 0 ? 0.03 : -0.02;
        } else if (kind === 'sandstone') {
          const band = Math.sin((v * 7 + macro[i] * 0.9) * Math.PI * 2) * 0.5 + 0.5;
          kindRelief = (band - 0.5) * 0.16;
          kindShade = 0.92 + band * 0.14;
          warmShift = 0.07;
          coolShift = -0.05;
        } else if (kind === 'slate') {
          const lamina = Math.sin((v * 30 + macro[i] * 2.4) * Math.PI * 2) * 0.5 + 0.5;
          kindRelief = (Math.pow(lamina, 3) - 0.4) * 0.14;
          kindShade = 0.88 + lamina * 0.16;
          coolShift = 0.07;
          warmShift = -0.04;
        } else if (kind === 'limestone') {
          // Lösungsporchen: kleine dunkle Grübchen.
          const pit = micro[i] > 0.82 ? (micro[i] - 0.82) * 3.2 : 0;
          kindRelief = -pit * 0.22;
          kindShade = 1.04 - pit * 0.3;
          warmShift = 0.035;
        }
        const h = THREE.MathUtils.clamp(
          fracture * (0.48 + 0.3 * macro[i] + 0.22 * micro[i]) + kindRelief,
          0,
          1,
        );
        const mossPatch = lichen[i] > 0.72 ? (lichen[i] - 0.72) * 1.4 : 0;
        const shade =
          THREE.MathUtils.lerp(0.7, bestTint, fracture) *
          (0.82 + mineral * 0.22) *
          kindShade;
        height[i] = h;
        rough[i] = THREE.MathUtils.lerp(0.96, 0.64, fracture * (0.65 + micro[i] * 0.35));
        r[i] = Math.min(1, shade * (1 - mossPatch * 0.16 + warmShift));
        g[i] = shade * (1 + mossPatch * 0.08);
        b[i] = Math.min(1, shade * (0.95 - mossPatch * 0.18 + coolShift));
      }
    }
    return {
      size,
      height,
      rough,
      r,
      g,
      b,
      normalStrength: 2.35,
      roughMin: 0.7,
      roughMax: 0.98,
    };
  }

  if (kind === 'bark') {
    const warp = createTileableField(size, 709, 5, 4);
    const fine = createTileableField(size, 811, 22, 4);
    const lichen = createTileableField(size, 887, 9, 3);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        const primaryRidge =
          Math.sin((u * 14 + warp[i] * 1.65 + Math.sin(v * Math.PI * 4) * 0.22) * Math.PI * 2) *
            0.5 +
          0.5;
        const secondaryFurrow =
          Math.sin((u * 32 + fine[i] * 1.2 + v * 3.0) * Math.PI * 2) * 0.5 + 0.5;
        // Tiefe Längsfurchen zwischen den Rippen: kubisch vertieft,
        // damit schmale dunkle Risse entstehen statt weicher Wellen.
        const furrow = Math.pow(1 - primaryRidge, 3) * 0.2;
        const h = THREE.MathUtils.clamp(
          primaryRidge * 0.52 + secondaryFurrow * 0.2 + fine[i] * 0.2 + warp[i] * 0.08 - furrow,
          0,
          1,
        );
        const mossSpot = lichen[i] > 0.73 ? (lichen[i] - 0.73) * 1.45 : 0;
        const furrowShade = 1 - furrow * 0.9;
        height[i] = h;
        rough[i] = 1 - h * 0.24;
        r[i] = (0.72 + h * 0.32) * furrowShade * (1 - mossSpot * 0.25);
        g[i] = (0.7 + h * 0.32) * furrowShade * (1 + mossSpot * 0.14);
        b[i] = (0.66 + h * 0.3) * furrowShade * (1 - mossSpot * 0.28);
      }
    }
    return {
      size,
      height,
      rough,
      r,
      g,
      b,
      normalStrength: 2.8,
      roughMin: 0.78,
      roughMax: 0.98,
    };
  }

  if (kind === 'birch-bark') {
    // Birkenrinde (Paket E): helle, glatte Rinde mit dunklen
    // horizontalen Lentizellen-Strichen und abblätternden Streifen.
    // Vorher bekamen Birken die generische Längsfurchen-Rinde und
    // lasen sich als helle Eichen. u = Umfang, v = Stammhöhe;
    // alle Frequenzen ganzzahlig => nahtlos kachelbar.
    const warp = createTileableField(size, 4703, 4, 3);
    const fine = createTileableField(size, 4801, 20, 4);
    const rows = 26;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      const rowIdx = Math.floor(v * rows);
      const rowLocal = (v * rows) % 1;
      // Lentizellen sitzen in schmalen Bändern je Reihe.
      const band = Math.exp(-Math.pow((rowLocal - 0.5) / 0.16, 2));
      // Segmentierung entlang des Umfangs, je Reihe versetzt.
      const rowPhase = ((rowIdx * 37) % 11) / 11;
      const segs = 7 + (rowIdx % 3);
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        const segWave =
          Math.sin((u * segs + rowPhase + warp[i] * 0.35) * Math.PI * 2) * 0.5 + 0.5;
        const dash = band * THREE.MathUtils.smoothstep(segWave, 0.62, 0.85);
        // Abblätternde horizontale Streifen: sanfte Höhenstufe je Reihe.
        const peel = Math.sin((v * 9 + warp[i] * 0.8) * Math.PI * 2) * 0.5 + 0.5;
        const h = THREE.MathUtils.clamp(
          0.55 + peel * 0.14 + fine[i] * 0.16 - dash * 0.34,
          0,
          1,
        );
        const shade = (0.9 + h * 0.12) * (1 - dash * 0.72);
        height[i] = h;
        rough[i] = 0.62 + (1 - h) * 0.3 + dash * 0.12;
        r[i] = shade;
        g[i] = shade * (0.985 - dash * 0.04);
        b[i] = shade * (0.95 - dash * 0.02);
      }
    }
    return {
      size,
      height,
      rough,
      r,
      g,
      b,
      normalStrength: 1.35,
      roughMin: 0.58,
      roughMax: 0.94,
    };
  }

  if (kind === 'plaster') {
    const macro = createTileableField(size, 919, 4, 4);
    const fine = createTileableField(size, 977, 16, 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const weave =
          ((Math.sin((x / size) * Math.PI * 48) + Math.sin((y / size) * Math.PI * 48)) * 0.25 +
            0.5) *
          0.32;
        const h = THREE.MathUtils.clamp(macro[i] * 0.45 + fine[i] * 0.35 + weave, 0, 1);
        const shade = 0.9 + h * 0.14;
        height[i] = h;
        rough[i] = 0.8 + (1 - h) * 0.2;
        r[i] = shade;
        g[i] = shade * 0.99;
        b[i] = shade * 0.97;
      }
    }
    return {
      size,
      height,
      rough,
      r,
      g,
      b,
      normalStrength: 1.0,
      roughMin: 0.78,
      roughMax: 0.96,
    };
  }

  if (kind === 'foliage') {
    const macro = createTileableField(size, 1103, 6, 4);
    const fine = createTileableField(size, 1217, 20, 4);
    const rand = createPrng(1249);
    const leafSpots: Array<{
      x: number; y: number; r: number; tone: number; angle: number;
    }> = [];
    for (let k = 0; k < 72; k++) {
      leafSpots.push({
        x: rand(),
        y: rand(),
        r: 0.055 + rand() * 0.055,
        tone: 0.82 + rand() * 0.28,
        angle: rand() * Math.PI,
      });
    }

    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        let leafRelief = 0;
        let leafTone = 0.92;
        let leafVein = 0;
        for (let k = 0; k < leafSpots.length; k++) {
          const s = leafSpots[k];
          let dx = u - s.x;
          let dy = v - s.y;
          if (dx > 0.5) dx -= 1;
          if (dx < -0.5) dx += 1;
          if (dy > 0.5) dy -= 1;
          if (dy < -0.5) dy += 1;
          // Elliptisches Blatt in eigener Orientierung statt Kreis:
          // Länge r, Breite r/2.3, spitz zulaufend über das Relief.
          const cosA = Math.cos(s.angle);
          const sinA = Math.sin(s.angle);
          const along = dx * cosA + dy * sinA;
          const across = -dx * sinA + dy * cosA;
          const dist = Math.hypot(along, across * 2.3);
          if (dist < s.r) {
            const w = 1 - dist / s.r;
            if (w > leafRelief) {
              leafRelief = w;
              leafTone = s.tone;
              // Mittelader: schmale Linie entlang der Blattlängsachse.
              leafVein = Math.exp(-Math.abs(across) * 260) * w;
            }
          }
        }
        const h = THREE.MathUtils.clamp(
          0.35 * macro[i] + 0.25 * fine[i] + 0.4 * leafRelief - leafVein * 0.08,
          0,
          1,
        );
        const shade =
          THREE.MathUtils.lerp(0.8, leafTone, 0.65) *
          (0.88 + h * 0.2) *
          (1 - leafVein * 0.16);
        height[i] = h;
        rough[i] = 0.62 + (1 - h) * 0.28;
        r[i] = shade * 0.97;
        g[i] = shade;
        b[i] = shade * 0.93;
      }
    }
    return {
      size,
      height,
      rough,
      r,
      g,
      b,
      normalStrength: 1.75,
      roughMin: 0.6,
      roughMax: 0.9,
    };
  }

  if (kind === 'fur') {
    const macro = createTileableField(size, 1301, 6, 4);
    const fine = createTileableField(size, 1409, 24, 4);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        const strandA =
          Math.sin((u * 42 + macro[i] * 2.4) * Math.PI * 2 + v * Math.PI * 6) * 0.5 +
          0.5;
        const strandB =
          Math.sin((u * 78 - fine[i] * 1.8) * Math.PI * 2 + v * Math.PI * 10) * 0.5 +
          0.5;
        const h = THREE.MathUtils.clamp(
          strandA * 0.42 + strandB * 0.26 + fine[i] * 0.2 + macro[i] * 0.12,
          0,
          1,
        );
        const shade = 0.89 + h * 0.15;
        height[i] = h;
        rough[i] = 0.68 + (1 - h) * 0.24;
        r[i] = shade;
        g[i] = shade;
        b[i] = shade;
      }
    }
    return {
      size,
      height,
      rough,
      r,
      g,
      b,
      normalStrength: 1.25,
      roughMin: 0.68,
      roughMax: 0.92,
    };
  }

  if (kind === 'moss') {
    const macro = createTileableField(size, 1709, 6, 4);
    const fine = createTileableField(size, 1811, 24, 4);
    const tufts = createTileableField(size, 1907, 14, 3);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const h = THREE.MathUtils.clamp(
          macro[i] * 0.38 + tufts[i] * 0.36 + fine[i] * 0.26,
          0,
          1,
        );
        const shade = 0.78 + h * 0.28;
        height[i] = h;
        rough[i] = 0.88 + (1 - h) * 0.12;
        r[i] = shade * 0.88;
        g[i] = shade * 1.03;
        b[i] = shade * 0.82;
      }
    }
    return {
      size,
      height,
      rough,
      r,
      g,
      b,
      normalStrength: 2.1,
      roughMin: 0.84,
      roughMax: 0.99,
    };
  }

  if (kind === 'water-normal') {
    const waveA = createTileableField(size, 2111, 4, 4);
    const waveB = createTileableField(size, 2221, 9, 4);
    const ripples = createTileableField(size, 2333, 18, 3);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        const swell =
          Math.sin((u * 3 + v * 2 + waveA[i] * 0.8) * Math.PI * 2) * 0.5 + 0.5;
        const h = THREE.MathUtils.clamp(
          swell * 0.35 + waveA[i] * 0.28 + waveB[i] * 0.22 + ripples[i] * 0.15,
          0,
          1,
        );
        height[i] = h;
        rough[i] = 0.08;
        r[i] = 0.92;
        g[i] = 0.96;
        b[i] = 1.0;
      }
    }
    return {
      size,
      height,
      rough,
      r,
      g,
      b,
      normalStrength: 1.15,
      roughMin: 0.05,
      roughMax: 0.14,
    };
  }


  if (kind === 'earth') {
    // Garten-Erde: Erdklumpen-Relief, feines Korn und dunkle
    // Humus-Flecken. Albedo bleibt wie bei den anderen Kinds ein
    // warmer Multiplikator nahe 1, damit Material-/Vertex-Farben
    // (Pfad-Sand, Erdhügel-Braun) die Grundfarbe bestimmen.
    const macro = createTileableField(size, 2411, 5, 4);
    const fine = createTileableField(size, 2521, 24, 4);
    const humus = createTileableField(size, 2633, 8, 3);
    const rand = createPrng(2711);
    const clods: Array<{ x: number; y: number; r: number; tone: number }> = [];
    for (let k = 0; k < 110; k++) {
      clods.push({
        x: rand(),
        y: rand(),
        r: 0.028 + rand() * 0.05,
        tone: 0.86 + rand() * 0.24,
      });
    }
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        let clodRelief = 0;
        let clodTone = 0.95;
        for (let k = 0; k < clods.length; k++) {
          const c = clods[k];
          let dx = Math.abs(u - c.x);
          let dy = Math.abs(v - c.y);
          if (dx > 0.5) dx = 1 - dx;
          if (dy > 0.5) dy = 1 - dy;
          if (dx >= c.r || dy >= c.r) continue;
          const dist = Math.hypot(dx, dy);
          if (dist < c.r) {
            const w = 1 - dist / c.r;
            // Abgerundete Kuppe statt Kegel, damit Klumpen weich wirken.
            const dome = w * w * (3 - 2 * w);
            if (dome > clodRelief) {
              clodRelief = dome;
              clodTone = c.tone;
            }
          }
        }
        const h = THREE.MathUtils.clamp(
          macro[i] * 0.32 + fine[i] * 0.28 + clodRelief * 0.4,
          0,
          1,
        );
        const humusSpot = humus[i] > 0.68 ? (humus[i] - 0.68) * 1.1 : 0;
        const shade =
          (0.7 + h * 0.34) *
          THREE.MathUtils.lerp(1, clodTone, clodRelief * 0.7) *
          (1 - humusSpot * 0.22);
        height[i] = h;
        rough[i] = 0.86 + (1 - h) * 0.14;
        r[i] = Math.min(1, shade * 1.04);
        g[i] = shade * 0.94;
        b[i] = shade * 0.82;
      }
    }
    return {
      size,
      height,
      rough,
      r,
      g,
      b,
      normalStrength: 2.2,
      roughMin: 0.84,
      roughMax: 0.99,
    };
  }

  if (kind === 'metal') {
    // Geschmiedetes/gestrichenes Metall: feine Bürstlinien, dezente
    // Patina-Flecken (matter + leicht grünlich-braun) und wenige
    // Kratzer. Albedo fast neutral-kühl als Multiplikator, damit
    // Eisen-/Messingfarben der Materialien erhalten bleiben; die
    // Roughness liegt deutlich unter den Nicht-Metallen.
    const macro = createTileableField(size, 2819, 4, 4);
    const fine = createTileableField(size, 2927, 20, 4);
    const patinaField = createTileableField(size, 3037, 7, 3);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        const brushed =
          Math.sin((u * 90 + macro[i] * 3.2 + v * 2.0) * Math.PI * 2) * 0.5 + 0.5;
        const scratchWave =
          Math.sin((u * 6 + v * 46 + fine[i] * 2.4) * Math.PI * 2) * 0.5 + 0.5;
        const scratch = scratchWave > 0.965 ? (scratchWave - 0.965) * 14 : 0;
        const patina = patinaField[i] > 0.66 ? (patinaField[i] - 0.66) * 1.6 : 0;
        const h = THREE.MathUtils.clamp(
          0.42 + brushed * 0.16 + fine[i] * 0.24 + macro[i] * 0.18 - patina * 0.12 - scratch * 0.08,
          0,
          1,
        );
        const shade = (0.84 + h * 0.2) * (1 - patina * 0.14) + scratch * 0.05;
        height[i] = h;
        rough[i] = THREE.MathUtils.clamp(
          0.18 + patina * 0.62 + fine[i] * 0.22 - scratch * 0.1,
          0,
          1,
        );
        r[i] = Math.min(1, shade * (0.98 - patina * 0.05));
        g[i] = Math.min(1, shade * (1.0 + patina * 0.03));
        b[i] = Math.min(1, shade * (1.03 - patina * 0.09));
      }
    }
    return {
      size,
      height,
      rough,
      r,
      g,
      b,
      normalStrength: 0.9,
      roughMin: 0.22,
      roughMax: 0.62,
    };
  }

  if (kind === 'gravel') {
    // Kiesweg: viele kleine, abgerundete Steinchen (Voronoi-Zellen
    // mit Kuppen-Relief) in sandigen Fugen. Albedo bleibt ein warmer
    // Multiplikator nahe 1, damit die Vertex-Farben des Wegs
    // (Sand-Mitte, Moos-Rand) den Übergang ins Gras bestimmen; die
    // Fugen sind relativ wärmer/dunkler als die Steinchen.
    const macro = createTileableField(size, 4409, 5, 4);
    const fine = createTileableField(size, 4513, 26, 4);
    const rand = createPrng(4603);
    const cellCount = 110;
    const pts: Array<{ x: number; y: number; tint: number; warm: number }> = [];
    for (let k = 0; k < cellCount; k++) {
      pts.push({
        x: rand(),
        y: rand(),
        tint: 0.8 + rand() * 0.3,
        warm: rand(),
      });
    }
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        let d1 = 9;
        let d2 = 9;
        let best = pts[0];
        for (let k = 0; k < cellCount; k++) {
          const pt = pts[k];
          let dx = Math.abs(u - pt.x);
          let dy = Math.abs(v - pt.y);
          if (dx > 0.5) dx = 1 - dx;
          if (dy > 0.5) dy = 1 - dy;
          // Leicht elliptische Steinchen statt perfekter Kreise.
          const dist = Math.hypot(dx * 1.18, dy * 0.86);
          if (dist < d1) {
            d2 = d1;
            d1 = dist;
            best = pt;
          } else if (dist < d2) {
            d2 = dist;
          }
        }
        const i = y * size + x;
        const edgeDist = d2 - d1;
        const pebble = THREE.MathUtils.smoothstep(edgeDist, 0.004, 0.03);
        // Kuppe: in Zellmitte hoch, zur Fuge hin abfallend.
        const dome = Math.max(0, 1 - d1 * 7.5);
        const h = THREE.MathUtils.clamp(
          pebble * (0.34 + dome * 0.42 + fine[i] * 0.16 + macro[i] * 0.08),
          0,
          1,
        );
        const pebbleShade = best.tint * (0.84 + h * 0.24);
        const gapShade = 0.66 + fine[i] * 0.18;
        const shade = THREE.MathUtils.lerp(gapShade, pebbleShade, pebble);
        height[i] = h;
        rough[i] = THREE.MathUtils.lerp(0.98, 0.72, pebble * (0.5 + fine[i] * 0.5));
        // Steinchen: kühl-grau bis warm-beige je nach Zelle;
        // Fugen: sandig-warm.
        r[i] = Math.min(1, shade * THREE.MathUtils.lerp(1.06, 0.96 + best.warm * 0.1, pebble));
        g[i] = shade * THREE.MathUtils.lerp(0.97, 0.95 + best.warm * 0.04, pebble);
        b[i] = shade * THREE.MathUtils.lerp(0.82, 0.9 - best.warm * 0.06, pebble);
      }
    }
    return {
      size,
      height,
      rough,
      r,
      g,
      b,
      normalStrength: 2.4,
      roughMin: 0.7,
      roughMax: 0.99,
    };
  }

  // 'meadow' lush natural turf micro-relief with grass blades, clover & subtle soil flecks
  const macro = createTileableField(size, 1511, 5, 4);
  const fine = createTileableField(size, 1607, 22, 4);
  const clover = createTileableField(size, 1669, 11, 3);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      const bladeA =
        Math.sin((u * 28 + v * 16 + fine[i] * 2.8) * Math.PI * 2) * 0.5 + 0.5;
      const bladeB =
        Math.sin((u * 14 - v * 32 + macro[i] * 2.2) * Math.PI * 2) * 0.5 + 0.5;
      const h = THREE.MathUtils.clamp(
        macro[i] * 0.35 + fine[i] * 0.3 + bladeA * 0.2 + bladeB * 0.15,
        0,
        1,
      );
      const soilSpot = macro[i] < 0.22 ? (0.22 - macro[i]) * 1.1 : 0;
      const cloverSpot = clover[i] > 0.72 ? (clover[i] - 0.72) * 0.8 : 0;
      const shade = 0.86 + h * 0.18;
      height[i] = h;
      rough[i] = 0.82 + (1 - h) * 0.16;
      r[i] = shade * (0.97 + soilSpot * 0.1 - cloverSpot * 0.08);
      g[i] = shade * (1.01 - soilSpot * 0.1 + cloverSpot * 0.06);
      b[i] = shade * (0.93 - soilSpot * 0.08 - cloverSpot * 0.04);
    }
  }
  return {
    size,
    height,
    rough,
    r,
    g,
    b,
    normalStrength: 1.7,
    roughMin: 0.82,
    roughMax: 0.98,
  };
}


const MACRO_SEED: Record<ProceduralSurfaceKind, number> = {
  wood: 3101, shingle: 3203, stone: 3301, granite: 3351, sandstone: 3373,
  slate: 3391, limestone: 3413, bark: 3407, plaster: 3511,
  foliage: 3607, fur: 3701, meadow: 3803, moss: 3907, earth: 4001,
  metal: 4099, 'water-normal': 4201, gravel: 4307, 'birch-bark': 4409,
};

/** AO-Stärke je Oberfläche: tiefe Strukturen (Rinde/Stein) mehr, Metall/Wasser fast keine. */
const AO_STRENGTH: Record<ProceduralSurfaceKind, number> = {
  wood: 0.55, shingle: 0.7, stone: 0.85, granite: 0.8, sandstone: 0.85,
  slate: 0.9, limestone: 0.85, bark: 1, plaster: 0.35,
  foliage: 0.75, fur: 0.4, meadow: 0.5, moss: 0.8, earth: 0.85,
  metal: 0.3, 'water-normal': 0, gravel: 0.9, 'birch-bark': 0.55,
};

/**
 * Cavity-AO: Stellen, die unter dem lokalen Höhenmittel (Box-Blur,
 * wrap-around = kachelbar) liegen, werden abgedunkelt. Das gibt
 * Rindenfurchen, Steinfugen und Blattzwischenräumen Tiefe, ohne dass
 * ein Screen-Space-AO-Pass nötig wäre.
 */
function computeAoField(
  height: Float32Array,
  size: number,
  strength: number,
): Float32Array {
  const ao = new Float32Array(size * size).fill(1);
  if (strength <= 0) return ao;
  const radius = 3;
  const tmp = new Float32Array(size * size);
  const blur = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        sum += height[y * size + (((x + k) % size) + size) % size];
      }
      tmp[y * size + x] = sum / (2 * radius + 1);
    }
  }
  let minH = Infinity;
  let maxH = -Infinity;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        sum += tmp[((((y + k) % size) + size) % size) * size + x];
      }
      const i = y * size + x;
      blur[i] = sum / (2 * radius + 1);
      if (height[i] < minH) minH = height[i];
      if (height[i] > maxH) maxH = height[i];
    }
  }
  const span = Math.max(1e-5, maxH - minH);
  for (let i = 0; i < ao.length; i++) {
    const cavity = Math.max(0, blur[i] - height[i]);
    const depth = 1 - (height[i] - minH) / span;
    ao[i] = THREE.MathUtils.clamp(
      1 - strength * (cavity * 2.6 + depth * depth * 0.3),
      0.42,
      1,
    );
  }
  return ao;
}

/**
 * Zwei überlagerte Skalen gegen sichtbare Kachelung: eine grobe
 * Makro-Variation (Albedo/Roughness, Frequenz 2) plus eine feinere
 * zweite Skala (Albedo/Height, Frequenz 7) über dem eigentlichen
 * Oberflächenmuster. Beide Felder sind periodisch, die Textur bleibt
 * also nahtlos kachelbar, wirkt aber nicht mehr wie ein Stempel.
 */
export function generateSurfaceBuffers(
  kind: ProceduralSurfaceKind,
): ProceduralSurfaceBuffers {
  const base = generateSurfaceBuffersBase(kind);
  if (kind !== 'water-normal') {
    const macro = createTileableField(base.size, MACRO_SEED[kind], 2, 3);
    const detail = createTileableField(base.size, MACRO_SEED[kind] + 17, 7, 3);
    for (let i = 0; i < base.r.length; i++) {
      const factor = (0.93 + macro[i] * 0.14) * (0.982 + detail[i] * 0.036);
      base.r[i] = THREE.MathUtils.clamp(base.r[i] * factor, 0, 1);
      base.g[i] = THREE.MathUtils.clamp(base.g[i] * factor, 0, 1);
      base.b[i] = THREE.MathUtils.clamp(base.b[i] * factor, 0, 1);
      base.rough[i] = THREE.MathUtils.clamp(
        base.rough[i] + (macro[i] - 0.5) * 0.09,
        0,
        1,
      );
      base.height[i] = THREE.MathUtils.clamp(
        base.height[i] + (detail[i] - 0.5) * 0.035,
        0,
        1,
      );
    }
  }
  return {
    ...base,
    ao: computeAoField(base.height, base.size, AO_STRENGTH[kind]),
  };
}

export function getProceduralTextureSet(
  kind: ProceduralSurfaceKind,
  repeatX = 1,
  repeatY = 1,
): ProceduralTextureSet {
  const key = `${kind}:${repeatX}x${repeatY}`;
  const existing = TEXTURE_CACHE.get(key);
  if (existing) {
    return existing;
  }

  const baseKey = `${kind}:1x1`;
  let baseSet = TEXTURE_CACHE.get(baseKey);
  if (!baseSet) {
    const buf = generateSurfaceBuffers(kind);
    baseSet = {
      map: buildAlbedoTexture(buf.r, buf.g, buf.b, buf.size, 1, 1),
      normalMap: buildNormalTextureFromHeight(
        buf.height,
        buf.size,
        buf.normalStrength,
        1,
        1,
      ),
      roughnessMap: buildGrayTexture(
        buf.rough,
        buf.size,
        buf.roughMin,
        buf.roughMax,
        1,
        1,
      ),
      aoMap: buildGrayTexture(buf.ao, buf.size, 0, 1, 1, 1),
    };
    TEXTURE_CACHE.set(baseKey, baseSet);
  }

  if (repeatX === 1 && repeatY === 1) {
    return baseSet;
  }

  const cloneWithRepeat = (
    src: THREE.CanvasTexture,
    isColor: boolean,
  ): THREE.CanvasTexture => {
    const tex = src.clone();
    tex.image = src.image;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    tex.anisotropy = proceduralTextureAnisotropy();
    tex.needsUpdate = true;
    return tex;
  };

  const repeated: ProceduralTextureSet = {
    map: cloneWithRepeat(baseSet.map, true),
    normalMap: cloneWithRepeat(baseSet.normalMap, false),
    roughnessMap: cloneWithRepeat(baseSet.roughnessMap, false),
    aoMap: cloneWithRepeat(baseSet.aoMap, false),
  };
  TEXTURE_CACHE.set(key, repeated);
  return repeated;
}

/**
 * Returns an independent copy of a (cached, shared) texture set.
 *
 * The cached sets from getProceduralTextureSet are shared between every
 * consumer with the same kind/repeat, so animating `offset`/`repeat` on one
 * would move the texture for all of them. Any consumer that scrolls a
 * texture (e.g. flowing water normals) must work on its own clone; the
 * underlying canvas image is still shared, so this costs no extra memory
 * beyond one GPU texture upload. Dispose the clone with
 * disposeProceduralTextureSet when the consumer unmounts — never dispose
 * the cached original.
 */
export function cloneProceduralTextureSet(
  source: ProceduralTextureSet,
): ProceduralTextureSet {
  const cloneOne = (src: THREE.CanvasTexture): THREE.CanvasTexture => {
    const tex = src.clone();
    tex.image = src.image;
    tex.needsUpdate = true;
    return tex;
  };
  return {
    map: cloneOne(source.map),
    normalMap: cloneOne(source.normalMap),
    roughnessMap: cloneOne(source.roughnessMap),
    aoMap: cloneOne(source.aoMap),
  };
}

/** Disposes a cloned texture set (see cloneProceduralTextureSet). */
export function disposeProceduralTextureSet(set: ProceduralTextureSet): void {
  set.map.dispose();
  set.normalMap.dispose();
  set.roughnessMap.dispose();
  set.aoMap.dispose();
}
