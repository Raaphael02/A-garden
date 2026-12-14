import * as THREE from 'three';
import { getGraphicsCapabilities } from '../core/graphics';

/**
 * Prozedurale PBR-Textur-Engine (Paket A: Textur-/Materialüberarbeitung).
 *
 * Audit-Befunde der Vorgängerversion und ihre Korrekturen:
 * 1. Roughness wurde doppelt skaliert: Die Generatoren schrieben bereits
 *    absolute Werte (z. B. Erde 0,86–1,0) in das Feld, danach bildete
 *    buildGrayTexture das Feld noch einmal auf [roughMin, roughMax] ab.
 *    Effektive Textur-Roughness war dadurch fast konstant (Erde
 *    0,966–0,990 statt 0,84–0,99; Wiese 0,951–0,980). Jetzt ist
 *    `buffers.rough` ein normiertes Muster in [0,1] und die Textur
 *    bildet es exakt auf [roughMin, roughMax] ab.
 * 2. Normal-Map-Grünkanal war invertiert (DirectX- statt OpenGL-
 *    Konvention, die Three.js erwartet): Relief wurde von oben
 *    beleuchtet wie Vertiefung statt Erhöhung. Siehe computeNormalField.
 * 3. Kein Metalness-/Height-Kanal: Metall konnte nicht metallisch
 *    reflektieren (nur Roughness), Displacement war unmöglich. Jetzt
 *    vollständiges Set: Albedo, Normal, ORM (AO=R, Roughness=G,
 *    Metalness=B in EINER Textur, wie Three.js sie liest) und Height
 *    (halbe Auflösung, für Displacement; als BumpMap wirkungslos,
 *    weil Three Bump neben NormalMap ignoriert).
 * 4. Stoff/Glas/Sand fehlten: Textilien missbrauchten 'plaster'
 *    (Webmuster im Putz), Glas hatte kein eigenes Set. Neue Kinds:
 *    'fabric', 'glass', 'sand' plus Boden-Kinds 'leaf-litter',
 *    'dry-grass', 'wet-earth', 'brook-bank' für eigene Weltprofile.
 * 5. Generierung war der Hitch: Voronoi-/Blatt-/Klumpen-Schleifen
 *    liefen über jedes Pixel × jedes Feature (Kies 110 Zellen,
 *    Laub 72 Blätter mit cos/sin pro Pixel). Jetzt Bucket-Grid für
 *    Nearest-Field und Splat-Rasterung nur in den Feature-Bounding-
 *    Boxen; Feldgenerierung modusweise statt pixelweise.
 * 6. Größen waren NPOT (384/192) und geräteunabhängig. Jetzt Katalog
 *    mit Desktop-/Mobil-Auflösung je Einsatzzweck und empfohlener
 *    Kachelgröße in Weltmetern (tileMeters) für korrekte Maßstäbe.
 *
 * Schärfe-Pass (Renderfix Paket C): Raphael meldete trotz PR #12
 * verwaschene/flache Texturen. Gemessene Ursachen und Korrekturen:
 * 7. Texeldichte zu niedrig: Boden-Kinds 512 px auf 4–5,5 m Kachel
 *    = 93–128 px/m (Mobil 47–64), Putz 256 px/2 m, Gebäude- und
 *    Kreaturen-Texturen noch kleiner (siehe dort). Jetzt Boden
 *    1024/512, Nahbereich 768/384, Rest 512/256, kleinere
 *    Boden-Kacheln (3,2–3,8 m) und Anisotropie 16/8/4 statt 8/4/4
 *    (Boden/Pfad/Dach werden im flachen Winkel gesehen; Three klemmt
 *    auf die Geräte-Capability). Filterung war NICHT die Ursache:
 *    Three-Defaults sind LinearMipmapLinear/Linear mit Mipmaps –
 *    sie werden jetzt explizit gesetzt (applyTextureSampling),
 *    damit Klone mit identischen Sampling-Parametern weiterhin
 *    denselben GPU-Upload teilen (Three dedupliziert über
 *    Source + Sampling-Parameter; Repeat zählt nicht dazu).
 * 8. Albedo/AO zu flach: Boden-Albedo-Streuung (Std) nur 0,03–0,05,
 *    AO-Mittel 0,88–0,96, danach noch aoMapIntensity 0,3–0,65 im
 *    Material. Jetzt breitere Shade-Formeln, stärkere Makro-/
 *    Detail-/Korn-Amplituden und kräftigere Cavity-AO.
 * 9. Relief war auflösungsabhängig: Normal-Stärke und AO-Radius
 *    waren in Texeln fixiert, also war das Relief mobil (256 px)
 *    doppelt so steil wie auf dem Desktop (512 px) und wäre bei
 *    1024 px halb so steil geworden. normalStrength ist jetzt auf
 *    die Desktop-Auflösung des Katalogs normiert und wird beim
 *    Bauen mit size/desktopSize skaliert; der AO-Radius ebenso.
 *
 * Albedo-Konvention (unverändert, andere Pakete verlassen sich darauf):
 * Die Albedo ist ein neutraler Multiplikator nahe 1; Material- und
 * Vertex-Farben bestimmen die Grundfarbe. Alle Muster sind exakt
 * periodisch (ganzzahlige Frequenzen / Wrap-Distanzen), also nahtlos
 * kachelbar; Makrovariation + Mikro-Korn brechen die Wiederholung.
 */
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
  | 'fabric'
  | 'glass'
  | 'foliage'
  | 'fur'
  | 'meadow'
  | 'moss'
  | 'earth'
  | 'wet-earth'
  | 'leaf-litter'
  | 'dry-grass'
  | 'sand'
  | 'brook-bank'
  | 'gravel'
  | 'metal'
  | 'water-normal';

export interface ProceduralTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  /**
   * ORM-Packing: roughnessMap, aoMap und metalnessMap sind dieselbe
   * Texturinstanz (R=AO, G=Roughness, B=Metalness) — genau die Kanäle,
   * die Three.js in den jeweiligen Shader-Chunks liest. Ein Upload
   * statt drei; Repeat/Offset deshalb nur gemeinsam verändern.
   */
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
  metalnessMap: THREE.CanvasTexture;
  /**
   * Height in halber Auflösung (Displacement-Kanal, Werte = Höhe).
   * Wird erst auf die GPU geladen, wenn ein Material sie bindet.
   */
  heightMap: THREE.CanvasTexture;
}

export interface ProceduralSurfaceSpec {
  /** Texturkantenlänge Desktop / Mobil (Android-Performance). */
  desktopSize: number;
  mobileSize: number;
  /**
   * Empfohlene Kachelgröße in Weltmetern: Bei dieser Größe haben die
   * Muster reale Maße (Holzplanke ~18 cm, Schindel-Reihe ~20 cm,
   * Kiessteinchen ~7 cm). Konsumenten: repeat = Fläche / tileMeters.
   */
  tileMeters: number;
  description: string;
}

/**
 * Auflösungsstufen (Paket C): Boden wird großflächig und im flachen
 * Winkel gesehen -> 1024/512. Nahbereich (Holz/Stein/Rinde/Laub/
 * Kies) 768/384. Kleine/nahe Muster 512/256, Glas bleibt 256
 * (fast strukturlos). Mobil ist damit nirgends schlechter als der
 * alte Desktop-Stand der Boden-Kinds (512) und sonst gleich oder
 * besser als vorher (256).
 */
const GROUND_1024 = { desktopSize: 1024, mobileSize: 512 } as const;
const HERO_768 = { desktopSize: 768, mobileSize: 384 } as const;
const MID_512 = { desktopSize: 512, mobileSize: 256 } as const;
const SMALL_256 = { desktopSize: 256, mobileSize: 256 } as const;

export const PROCEDURAL_SURFACE_CATALOG: Record<
  ProceduralSurfaceKind,
  ProceduralSurfaceSpec
> = {
  wood: { ...HERO_768, tileMeters: 0.9, description: 'Planken mit Maserung, Astknorren, Stoßfugen' },
  shingle: { ...MID_512, tileMeters: 1.2, description: 'Dachschindeln mit Granulat und Schattenfuge' },
  stone: { ...HERO_768, tileMeters: 2.4, description: 'Gebrochener Fels mit Rissen und Flechten' },
  granite: { ...HERO_768, tileMeters: 2.0, description: 'Granit mit Quarz-/Glimmer-Kristallen' },
  sandstone: { ...HERO_768, tileMeters: 2.4, description: 'Sandstein mit Schichtbändern' },
  slate: { ...HERO_768, tileMeters: 1.8, description: 'Schiefer mit feiner Lamination' },
  limestone: { ...HERO_768, tileMeters: 2.4, description: 'Kalkstein mit Lösungsporen' },
  bark: { ...HERO_768, tileMeters: 1.2, description: 'Längsfurchen-Rinde mit Plattenbrüchen' },
  'birch-bark': { ...MID_512, tileMeters: 1.2, description: 'Birkenrinde mit Lentizellen' },
  plaster: { ...MID_512, tileMeters: 1.4, description: 'Kalkputz mit Kellenstrich und Poren' },
  fabric: { ...MID_512, tileMeters: 0.6, description: 'Leinenbindung Kette/Schuss mit Faserstruktur' },
  glass: { ...SMALL_256, tileMeters: 1.5, description: 'Glas mit Wischspuren und Kondens-Schleier' },
  foliage: { ...HERO_768, tileMeters: 1.6, description: 'Blattwerk mit Adern und Tiefenstaffelung' },
  fur: { ...MID_512, tileMeters: 0.5, description: 'Fell mit Strähnen und Deckhaaren' },
  // Boden-Kacheln kleiner als früher (5,0/4,5/5,5 m): Die Muster
  // (Halmbüschel, Erdklumpen, Mooskissen, Blätter) waren dadurch
  // übergroß UND die Texeldichte niedrig (102 px/m). Jetzt
  // 1024 px auf ~3,5 m ≈ 290 px/m Desktop, 145 px/m Mobil.
  meadow: { ...GROUND_1024, tileMeters: 3.6, description: 'Wiese mit Halmen, Klee und Erdstellen' },
  moss: { ...GROUND_1024, tileMeters: 3.4, description: 'Moospolster mit Sporenkapseln' },
  earth: { ...GROUND_1024, tileMeters: 3.6, description: 'Gartenerde mit Klumpen und Humus' },
  'wet-earth': { ...GROUND_1024, tileMeters: 3.2, description: 'Feuchte Erde mit glänzenden Nassstellen' },
  'leaf-litter': { ...GROUND_1024, tileMeters: 3.4, description: 'Laubstreu mit Blättern und Zweigen' },
  'dry-grass': { ...GROUND_1024, tileMeters: 3.8, description: 'Trockenes Gras mit Strohhalmen' },
  sand: { ...GROUND_1024, tileMeters: 2.4, description: 'Sand mit Windrippeln und Korn' },
  'brook-bank': { ...GROUND_1024, tileMeters: 2.8, description: 'Bachufer: Sand, Kies und Moosflecken' },
  gravel: { ...HERO_768, tileMeters: 0.85, description: 'Kies mit Steinchen und Sandfugen' },
  metal: { ...MID_512, tileMeters: 0.8, description: 'Geschmiedetes Metall mit Patina und Kratzern' },
  'water-normal': { ...MID_512, tileMeters: 2.3, description: 'Wasser-Wellenfeld (Normal/Roughness)' },
};

export const ALL_PROCEDURAL_SURFACE_KINDS = Object.keys(
  PROCEDURAL_SURFACE_CATALOG,
) as ProceduralSurfaceKind[];

/** Auflösung je Gerät: Mobil/Software-GL halbiert die großen Sets. */
export function resolveProceduralTextureSize(
  kind: ProceduralSurfaceKind,
  capabilities: { isMobile: boolean; isSoftwareGl: boolean },
): number {
  const spec = PROCEDURAL_SURFACE_CATALOG[kind];
  return capabilities.isMobile || capabilities.isSoftwareGl
    ? spec.mobileSize
    : spec.desktopSize;
}

/**
 * Geschätzter GPU-Speicher eines Sets in Bytes (RGBA + Mip-Kette,
 * ORM einmal, Height halbe Kante). Repeat-Klone teilen sich in
 * Three (0.187) denselben GPU-Upload, solange Sampling-Parameter
 * (Filter/Anisotropie/Wrap/Farbraum) identisch sind — Repeat/Offset
 * gehören nicht zum GPU-Cache-Key. Wer die Anisotropie eines Klons
 * nachträglich ändert, erzeugt dagegen einen zweiten Upload.
 * Height zählt nur, wenn ein Material sie bindet (derzeit nie);
 * die Schätzung ist damit eine Obergrenze.
 */
export function estimateProceduralTextureSetBytes(size: number): number {
  const full = size * size * 4 * (4 / 3);
  const height = (size / 2) * (size / 2) * 4 * (4 / 3);
  return Math.round(full * 3 + height);
}

interface TextureCacheEntry {
  set: ProceduralTextureSet;
  kind: ProceduralSurfaceKind;
  size: number;
}

const TEXTURE_CACHE = new Map<string, TextureCacheEntry>();

export interface ProceduralTextureCacheStats {
  cachedSets: number;
  baseKinds: number;
  estimatedGpuBytes: number;
}

export function getProceduralTextureCacheStats(): ProceduralTextureCacheStats {
  let estimatedGpuBytes = 0;
  const kinds = new Set<ProceduralSurfaceKind>();
  // Nur je (Kind, Größe) ein GPU-Set: Repeat-Varianten teilen den
  // Upload (siehe estimateProceduralTextureSetBytes).
  const counted = new Set<string>();
  for (const entry of TEXTURE_CACHE.values()) {
    kinds.add(entry.kind);
    const sourceKey = `${entry.kind}:${entry.size}`;
    if (counted.has(sourceKey)) continue;
    counted.add(sourceKey);
    estimatedGpuBytes += estimateProceduralTextureSetBytes(entry.size);
  }
  return {
    cachedSets: TEXTURE_CACHE.size,
    baseKinds: kinds.size,
    estimatedGpuBytes,
  };
}

/**
 * Anisotropie pro Qualitätsstufe (Paket C): Boden, Pfade und Dächer
 * werden fast immer im flachen Winkel gesehen; dort entscheidet die
 * Anisotropie, ob die Textur in Blickrichtung scharf bleibt oder zu
 * Matsch wird. Desktop 16, Mobil 8 (praktisch alle Android-GPUs
 * können 8–16), Software-GL 4. Three klemmt beim Upload selbst auf
 * `gl.capabilities.getMaxAnisotropy()`, ein zu hoher Wert ist also
 * ungefährlich. Kosten entstehen nur an stark verkürzten Flächen.
 */
export function resolveProceduralTextureAnisotropy(capabilities: {
  isMobile: boolean;
  isSoftwareGl: boolean;
}): number {
  if (capabilities.isSoftwareGl) return 4;
  if (capabilities.isMobile) return 8;
  return 16;
}

/**
 * Explizite Sampling-Parameter für alle prozeduralen Texturen:
 * trilinear (LinearMipmapLinear) für Verkleinerung, linear für
 * Vergrößerung, Mipmaps an, Anisotropie nach Qualitätsstufe.
 * Das sind auch die Three-Defaults — explizit gesetzt, damit (a)
 * kein Konsument versehentlich mit Linear-Filter ohne Mipmaps
 * (Flimmern) oder Nearest (Treppen) endet und (b) alle Klone
 * identische Sampling-Parameter haben und sich dadurch einen
 * GPU-Upload teilen.
 */
export function applyTextureSampling<T extends THREE.Texture>(
  tex: T,
  anisotropy: number = proceduralTextureAnisotropy(),
): T {
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  return tex;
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
 * Separabel: sin(u·fx + v·fy + φ) = sin(u·fx+φ)·cos(v·fy)
 * + cos(u·fx+φ)·sin(v·fy). Akkumulation modusweise (Zeilen am Stück,
 * Tabellen bleiben im Cache) statt pixelweise über alle Modi.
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
  const sinX = new Float32Array(size);
  const cosX = new Float32Array(size);
  for (const mode of modes) {
    for (let i = 0; i < size; i++) {
      const angle = (i / size) * Math.PI * 2;
      sinX[i] = Math.sin(angle * mode.fx + mode.phase);
      cosX[i] = Math.cos(angle * mode.fx + mode.phase);
    }
    for (let y = 0; y < size; y++) {
      const angleY = (y / size) * Math.PI * 2 * mode.fy;
      const a = mode.amp * Math.cos(angleY);
      const b = mode.amp * Math.sin(angleY);
      const row = y * size;
      for (let x = 0; x < size; x++) {
        field[row + x] += a * sinX[x] + b * cosX[x];
      }
    }
  }

  let minVal = Infinity;
  let maxVal = -Infinity;
  for (let i = 0; i < field.length; i++) {
    if (field[i] < minVal) minVal = field[i];
    if (field[i] > maxVal) maxVal = field[i];
  }
  const span = Math.max(1e-5, maxVal - minVal);
  for (let i = 0; i < field.length; i++) {
    field[i] = (field[i] - minVal) / span;
  }
  return field;
}

/**
 * Deterministisches Pixel-Korn in [0,1] (Integer-Hash). Bricht die
 * weiche Sinus-Matschigkeit auf Pixelebene; kachelbar, weil das
 * Muster selbst pixelgenau wiederholt wird.
 */
function pixelGrain(x: number, y: number, seed: number): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 974634211)) | 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

export interface PeriodicNearestField {
  /** Abstand zum nächsten / zweitnächsten Punkt (skalierte Einheiten). */
  d1: Float32Array;
  d2: Float32Array;
  /** Index des nächsten Punkts. */
  index: Int32Array;
}

/**
 * Voronoi-Nearest-Field über periodischen Punkten mit Bucket-Grid
 * statt Brute-Force über alle Punkte pro Pixel. Ring-Erweiterung mit
 * konservativer Abbruchschranke liefert exakt dasselbe Ergebnis wie
 * Brute-Force (per Test gegengeprüft), auch mit elliptischer
 * Metrik (scaleX/scaleY). Das war der teuerste Teil von Kies/Stein.
 */
export function createPeriodicNearestField(
  size: number,
  points: ReadonlyArray<{ x: number; y: number }>,
  scaleX = 1,
  scaleY = 1,
): PeriodicNearestField {
  const d1 = new Float32Array(size * size);
  const d2 = new Float32Array(size * size);
  const index = new Int32Array(size * size);
  // Wenige Punkte: Brute-Force mit quadrierten Distanzen ist
  // schneller als Ring-Suche über fast leere Buckets.
  if (points.length <= 40) {
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        let best1 = Infinity;
        let best2 = Infinity;
        let bestIdx = 0;
        for (let pi = 0; pi < points.length; pi++) {
          const p = points[pi];
          let dx = Math.abs(u - p.x);
          if (dx > 0.5) dx = 1 - dx;
          const dxs = dx * scaleX;
          if (dxs * dxs > best2) continue;
          let dy = Math.abs(v - p.y);
          if (dy > 0.5) dy = 1 - dy;
          const dys = dy * scaleY;
          const distSq = dxs * dxs + dys * dys;
          if (distSq < best1) {
            best2 = best1;
            best1 = distSq;
            bestIdx = pi;
          } else if (distSq < best2) {
            best2 = distSq;
          }
        }
        const i = y * size + x;
        d1[i] = Math.sqrt(best1);
        d2[i] = Math.sqrt(best2);
        index[i] = bestIdx;
      }
    }
    return { d1, d2, index };
  }
  const grid = Math.max(
    4,
    Math.min(24, Math.round(Math.sqrt(points.length) * 1.6)),
  );
  const buckets: number[][] = Array.from({ length: grid * grid }, () => []);
  points.forEach((p, i) => {
    const bx = Math.min(grid - 1, Math.floor(p.x * grid));
    const by = Math.min(grid - 1, Math.floor(p.y * grid));
    buckets[by * grid + bx].push(i);
  });
  // Kandidatenliste je Bucket: Punkte aus der 5x5-Umgebung, einmal
  // vorberechnet statt Ring-Suche mit Modulo pro Pixel. Punkte
  // außerhalb liegen mindestens 2 Bucket-Breiten entfernt; ist der
  // zweitnächste Kandidat näher, ist das Ergebnis exakt wie
  // Brute-Force, sonst greift der Brute-Force-Fallback pro Pixel.
  const ring = 2;
  const candidates: number[][] = new Array(grid * grid);
  for (let by = 0; by < grid; by++) {
    for (let bx = 0; bx < grid; bx++) {
      const list: number[] = [];
      for (let oy = -ring; oy <= ring; oy++) {
        for (let ox = -ring; ox <= ring; ox++) {
          const gx = (((bx + ox) % grid) + grid) % grid;
          const gy = (((by + oy) % grid) + grid) % grid;
          for (const pi of buckets[gy * grid + gx]) list.push(pi);
        }
      }
      candidates[by * grid + bx] = list;
    }
  }
  const outsideBoundSq = Math.pow(ring * (1 / grid) * Math.min(scaleX, scaleY), 2);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const by = Math.min(grid - 1, Math.floor(v * grid));
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const bx = Math.min(grid - 1, Math.floor(u * grid));
      let best1 = Infinity;
      let best2 = Infinity;
      let bestIdx = 0;
      const list = candidates[by * grid + bx];
      for (let li = 0; li < list.length; li++) {
        const pi = list[li];
        const p = points[pi];
        let dx = Math.abs(u - p.x);
        if (dx > 0.5) dx = 1 - dx;
        const dxs = dx * scaleX;
        if (dxs * dxs > best2) continue;
        let dy = Math.abs(v - p.y);
        if (dy > 0.5) dy = 1 - dy;
        const dys = dy * scaleY;
        const distSq = dxs * dxs + dys * dys;
        if (distSq < best1) {
          best2 = best1;
          best1 = distSq;
          bestIdx = pi;
        } else if (distSq < best2) {
          best2 = distSq;
        }
      }
      if (best2 > outsideBoundSq) {
        // Selten (dünn besetzte Region): exakt per Brute-Force.
        best1 = Infinity;
        best2 = Infinity;
        for (let pi = 0; pi < points.length; pi++) {
          const p = points[pi];
          let dx = Math.abs(u - p.x);
          if (dx > 0.5) dx = 1 - dx;
          const dxs = dx * scaleX;
          if (dxs * dxs > best2) continue;
          let dy = Math.abs(v - p.y);
          if (dy > 0.5) dy = 1 - dy;
          const dys = dy * scaleY;
          const distSq = dxs * dxs + dys * dys;
          if (distSq < best1) {
            best2 = best1;
            best1 = distSq;
            bestIdx = pi;
          } else if (distSq < best2) {
            best2 = distSq;
          }
        }
      }
      const i = y * size + x;
      d1[i] = Math.sqrt(best1);
      d2[i] = Math.sqrt(best2);
      index[i] = bestIdx;
    }
  }
  return { d1, d2, index };
}

interface SplatSpot {
  x: number;
  y: number;
  /** Radius in UV-Einheiten (Bounding-Box-Kante = 2·r). */
  r: number;
}

/**
 * Rastert Features (Blätter, Klumpen, Mooskissen) nur in ihren
 * Bounding-Boxen statt jedes Pixel gegen jedes Feature zu prüfen.
 * Callback bekommt Wrap-Distanzen dx/dy in UV-Einheiten und den
 * Pixelindex; Reihenfolge = Spot-Reihenfolge (deterministisch).
 */
function splatSpots<S extends SplatSpot>(
  size: number,
  spots: ReadonlyArray<S>,
  visit: (spot: S, dx: number, dy: number, pixelIndex: number) => void,
): void {
  for (const spot of spots) {
    const cx = spot.x * size;
    const cy = spot.y * size;
    const reach = Math.ceil(spot.r * size);
    for (let oy = -reach; oy <= reach; oy++) {
      const py = ((Math.round(cy) + oy) % size + size) % size;
      const dy = oy / size;
      for (let ox = -reach; ox <= reach; ox++) {
        const px = ((Math.round(cx) + ox) % size + size) % size;
        visit(spot, ox / size, dy, py * size + px);
      }
    }
  }
}

/**
 * Tangent-Space-Normalen (OpenGL-Konvention, wie Three.js sie liest)
 * aus einem Height-Feld. Canvas-Zeile 0 liegt bei v=1 (flipY), also
 * zeigt +v entgegen der Canvas-y-Richtung: ny = +dY·strength.
 * Die Vorgängerversion hatte ny = −dY (DirectX) und damit vertikal
 * invertiertes Relief. Exportiert für Tests.
 */
export function computeNormalField(
  height: Float32Array,
  size: number,
  strength: number,
): Float32Array {
  const normals = new Float32Array(size * size * 3);
  // Zeilen-Offsets mit Wrap einmal pro Zeile statt Modulo pro Tap
  // (8 Taps × 1M Pixel bei 1024er-Böden); Ergebnis identisch.
  for (let y = 0; y < size; y++) {
    const rowUp = ((y - 1 + size) % size) * size;
    const rowMid = y * size;
    const rowDown = ((y + 1) % size) * size;
    for (let x = 0; x < size; x++) {
      const xl = x === 0 ? size - 1 : x - 1;
      const xr = x === size - 1 ? 0 : x + 1;
      const tl = height[rowUp + xl];
      const t = height[rowUp + x];
      const tr = height[rowUp + xr];
      const l = height[rowMid + xl];
      const r = height[rowMid + xr];
      const bl = height[rowDown + xl];
      const b = height[rowDown + x];
      const br = height[rowDown + xr];
      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);
      let nx = -dX * strength;
      let ny = dY * strength;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const idx = (y * size + x) * 3;
      normals[idx] = nx;
      normals[idx + 1] = ny;
      normals[idx + 2] = nz;
    }
  }
  return normals;
}

function makeCanvasTexture(
  size: number,
  fill: (data: Uint8ClampedArray) => void,
  isColor: boolean,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    fill(img.data);
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  applyTextureSampling(tex);
  tex.needsUpdate = true;
  return tex;
}

const toByte = (v: number) =>
  Math.round(THREE.MathUtils.clamp(v, 0, 1) * 255);

/**
 * Roh-Puffer einer Oberfläche vor dem Canvas-Upload. Exportiert, damit
 * Tests die generierten Felder (Wertebereiche, Kachelbarkeit, Farb-
 * verhältnisse) in Node prüfen können, wo es kein Canvas gibt.
 */
export interface ProceduralSurfaceBuffers {
  kind: ProceduralSurfaceKind;
  size: number;
  /** Empfohlene Kachelgröße in Weltmetern (siehe Katalog). */
  tileMeters: number;
  height: Float32Array;
  /**
   * Normiertes Roughness-Muster in [0,1]; die Textur bildet es exakt
   * auf [roughMin, roughMax] ab (früher doppelt skaliert, s. o.).
   */
  rough: Float32Array;
  /** Metalness in [0,1] (ORM-B-Kanal); 0 für Nicht-Metalle. */
  metal: Float32Array;
  /** Ambient Occlusion in [0,1]: 1 = offen, dunkler in Vertiefungen. */
  ao: Float32Array;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  /**
   * Normal-Stärke, normiert auf die Desktop-Auflösung des Katalogs
   * (wird beim Texturbau mit size/desktopSize skaliert).
   */
  normalStrength: number;
  roughMin: number;
  roughMax: number;
}

type ProceduralSurfaceBuffersBase = Omit<
  ProceduralSurfaceBuffers,
  'ao' | 'kind' | 'tileMeters'
>;

interface SurfaceAccumulator {
  size: number;
  height: Float32Array;
  rough: Float32Array;
  metal: Float32Array;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
}

function makeAccumulator(size: number): SurfaceAccumulator {
  const len = size * size;
  return {
    size,
    height: new Float32Array(len),
    rough: new Float32Array(len),
    metal: new Float32Array(len),
    r: new Float32Array(len),
    g: new Float32Array(len),
    b: new Float32Array(len),
  };
}

function finish(
  acc: SurfaceAccumulator,
  normalStrength: number,
  roughMin: number,
  roughMax: number,
): ProceduralSurfaceBuffersBase {
  return { ...acc, normalStrength, roughMin, roughMax };
}

function generateSurfaceBuffersBase(
  kind: ProceduralSurfaceKind,
  size: number,
): ProceduralSurfaceBuffersBase {
  const acc = makeAccumulator(size);
  const { height, rough, metal, r, g, b } = acc;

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
    // Astknorren per Splat statt pro Pixel × Knoten.
    const knotRelief = new Float32Array(size * size);
    const knotShade = new Float32Array(size * size).fill(1);
    splatSpots(
      size,
      knots.map((k) => ({ ...k, r: k.r * 2.4 })),
      (knot, dx, dy, i) => {
        const dist = Math.hypot(dx * 0.62, dy);
        if (dist < knot.r * 2.4) {
          const falloff = Math.exp(-dist / knot.r);
          knotRelief[i] += Math.sin(dist * 150) * 0.045 * falloff - falloff * 0.05;
          knotShade[i] *= 1 - falloff * 0.3;
        }
      },
    );
    // Stoßfugen: je Planke ein versetzter Längsstoß (Wrap-Distanz).
    const jointX = [0.18, 0.62, 0.38, 0.84, 0.5];
    const sinU = new Float32Array(size);
    for (let x = 0; x < size; x++) sinU[x] = Math.sin((x / size) * Math.PI * 2);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      const plankIdx = Math.floor(v * planks);
      const plankLocal = (v * planks) % 1;
      const seam = Math.min(plankLocal, 1 - plankLocal);
      const seamDip = seam < 0.042 ? (1 - seam / 0.042) * 0.78 : 0;
      const plankTint = 0.92 + ((plankIdx * 37) % 11) * 0.015;
      // Plankenmitte leicht gewölbt (Cupping), Ränder tiefer.
      const cup = Math.sin(plankLocal * Math.PI) * 0.05;

      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        const grainWave = Math.sin(
          (v * 28 +
            baseNoise[i] * 2.6 +
            knotNoise[i] * 1.1 +
            (sinU[x] * Math.cos(plankIdx) + Math.cos((x / size) * Math.PI * 2) * Math.sin(plankIdx)) * 0.35) *
            Math.PI,
        );
        // Früh-/Spätholz-Kontrast: Spätholzlinien schärfer und dunkler.
        const grainRaw = grainWave * 0.5 + 0.5;
        const grain = grainRaw * (0.65 + 0.35 * grainRaw);
        const lateBase = 1 - grainRaw;
        const latewood = lateBase * lateBase * lateBase;
        let jointDip = 0;
        {
          let dx = Math.abs(u - jointX[plankIdx]);
          if (dx > 0.5) dx = 1 - dx;
          if (dx < 0.006) jointDip = (1 - dx / 0.006) * 0.6;
        }
        const h = THREE.MathUtils.clamp(
          0.6 * grain + 0.28 * fineNoise[i] + 0.12 * baseNoise[i] + cup -
            seamDip - jointDip + knotRelief[i],
          0,
          1,
        );
        const tone =
          plankTint * (0.8 + h * 0.3 - latewood * 0.17) *
          (1 - seamDip * 0.5) * (1 - jointDip * 0.45) * knotShade[i];
        height[i] = h;
        rough[i] = 1 - h * 0.45 + latewood * 0.1;
        r[i] = tone;
        g[i] = tone * 0.96;
        b[i] = tone * 0.91;
      }
    }
    return finish(acc, 3.0, 0.62, 0.96);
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
      // Unterkante der Schindel: helle Materialstärke-Linie.
      const edgeLip =
        rowLocal > 0.9 ? Math.sin(((rowLocal - 0.9) / 0.1) * Math.PI) * 0.16 : 0;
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
        // Granulat: mineralische Körnung auf der Schindeloberfläche.
        const granule = pixelGrain(x, y, 313);
        const h = THREE.MathUtils.clamp(
          0.52 * bevel + 0.3 * noise[i] + granule * 0.09 + edgeLip -
            rowShadow - colDip,
          0,
          1,
        );
        // Moos/Algen in der feuchten Schattenfuge.
        const algae = rowShadow > 0.2 && noise[i] > 0.55 ? (noise[i] - 0.55) * 0.5 : 0;
        const shade =
          (0.74 + h * 0.32 + shingleHash + (granule - 0.5) * 0.1) *
          (1 - rowShadow * 0.45);
        height[i] = h;
        rough[i] = 0.85 - h * 0.25 + algae * 0.2;
        r[i] = shade * (1 - algae * 0.18);
        g[i] = shade * (0.97 + algae * 0.1);
        b[i] = shade * (0.94 - algae * 0.16);
      }
    }
    return finish(acc, 3.45, 0.66, 0.97);
  }

  if (
    kind === 'stone' ||
    kind === 'granite' ||
    kind === 'sandstone' ||
    kind === 'slate' ||
    kind === 'limestone'
  ) {
    // Gesteinsarten statt einer generischen Steinfarbe.
    // Granit = Kristall-Sprenkel, Sandstein = Schichtbänder,
    // Schiefer = feine Lamination, Kalkstein = Poren/Grübchen.
    const rockSeed =
      kind === 'granite' ? 1103 : kind === 'sandstone' ? 2207 : kind === 'slate' ? 3313 : kind === 'limestone' ? 4421 : 0;
    const macro = createTileableField(size, 419 + rockSeed, 5, 4);
    const micro = createTileableField(size, 521 + rockSeed, kind === 'granite' ? 34 : 20, 4);
    const lichen = createTileableField(size, 631 + rockSeed, 7, 3);
    // Verwitterungs-Laufspuren: vertikal gestrecktes Feld (Regenrinnen).
    const streak = createTileableField(size, 733 + rockSeed, 9, 3);
    const rand = createPrng(613 + rockSeed);
    const cellCount =
      kind === 'slate' ? 10 : kind === 'limestone' ? 26 : kind === 'granite' ? 14 : 18;
    const pts: Array<{ x: number; y: number; tint: number }> = [];
    for (let k = 0; k < cellCount; k++) {
      pts.push({ x: rand(), y: rand(), tint: 0.84 + rand() * 0.24 });
    }
    const nearest = createPeriodicNearestField(size, pts);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const edgeDist = nearest.d2[i] - nearest.d1[i];
        const fracture = THREE.MathUtils.smoothstep(edgeDist, 0.005, 0.036);
        // Haarrisse entlang der Zellgrenzen: schmale dunkle Linie.
        const crack = 1 - THREE.MathUtils.smoothstep(edgeDist, 0.0, 0.008);
        const bestTint = pts[nearest.index[i]].tint;
        const mineral = macro[i] * 0.45 + micro[i] * 0.55;
        let kindRelief = 0;
        let kindShade = 1;
        let warmShift = 0;
        let coolShift = 0;
        if (kind === 'granite') {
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
          const pit = micro[i] > 0.82 ? (micro[i] - 0.82) * 3.2 : 0;
          kindRelief = -pit * 0.22;
          kindShade = 1.04 - pit * 0.3;
          warmShift = 0.035;
        }
        const h = THREE.MathUtils.clamp(
          fracture * (0.48 + 0.3 * macro[i] + 0.22 * micro[i]) + kindRelief -
            crack * 0.18,
          0,
          1,
        );
        const mossPatch = lichen[i] > 0.72 ? (lichen[i] - 0.72) * 1.4 : 0;
        // Dunkle Laufspuren unter Kanten (streak-Feld, v-abhängig).
        const runnel = Math.max(0, streak[i] - 0.68) * 0.55 * (0.4 + v * 0.6);
        const shade =
          THREE.MathUtils.lerp(0.65, bestTint, fracture) *
          (0.78 + mineral * 0.3) *
          kindShade *
          (1 - crack * 0.34) *
          (1 - runnel * 0.3);
        height[i] = h;
        rough[i] = THREE.MathUtils.lerp(0.96, 0.64, fracture * (0.65 + micro[i] * 0.35)) + mossPatch * 0.1;
        r[i] = Math.min(1, shade * (1 - mossPatch * 0.16 + warmShift));
        g[i] = shade * (1 + mossPatch * 0.08);
        b[i] = Math.min(1, shade * (0.95 - mossPatch * 0.18 + coolShift));
      }
    }
    return finish(acc, 4.05, 0.68, 0.98);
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
        const furrowBase = 1 - primaryRidge;
        const furrow = furrowBase * furrowBase * furrowBase * 0.2;
        // Plattenbrüche quer zur Längsrichtung: Rindenplatten enden
        // in horizontalen Rissen statt endlos durchzulaufen.
        const plateWave =
          Math.sin((v * 7 + warp[i] * 1.4 + u * 2.0) * Math.PI * 2) * 0.5 + 0.5;
        const plateBase = 1 - plateWave;
        const plateCubed = plateBase * plateBase * plateBase;
        const plateBreak = plateCubed * plateCubed * 0.16;
        const h = THREE.MathUtils.clamp(
          primaryRidge * 0.52 + secondaryFurrow * 0.2 + fine[i] * 0.2 +
            warp[i] * 0.08 - furrow - plateBreak,
          0,
          1,
        );
        const mossSpot = lichen[i] > 0.73 ? (lichen[i] - 0.73) * 1.45 : 0;
        const furrowShade = 1 - furrow * 0.9 - plateBreak * 0.8;
        height[i] = h;
        rough[i] = 1 - h * 0.24;
        r[i] = (0.66 + h * 0.4) * furrowShade * (1 - mossSpot * 0.25);
        g[i] = (0.64 + h * 0.4) * furrowShade * (1 + mossSpot * 0.14);
        b[i] = (0.6 + h * 0.38) * furrowShade * (1 - mossSpot * 0.28);
      }
    }
    return finish(acc, 4.2, 0.78, 0.98);
  }

  if (kind === 'birch-bark') {
    // Birkenrinde: helle, glatte Rinde mit dunklen horizontalen
    // Lentizellen-Strichen und abblätternden Streifen.
    // u = Umfang, v = Stammhöhe; Frequenzen ganzzahlig => kachelbar.
    const warp = createTileableField(size, 4703, 4, 3);
    const fine = createTileableField(size, 4801, 20, 4);
    const rows = 26;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      const rowIdx = Math.floor(v * rows);
      const rowLocal = (v * rows) % 1;
      const band = Math.exp(-Math.pow((rowLocal - 0.5) / 0.16, 2));
      const rowPhase = ((rowIdx * 37) % 11) / 11;
      const segs = 7 + (rowIdx % 3);
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        const segWave =
          Math.sin((u * segs + rowPhase + warp[i] * 0.35) * Math.PI * 2) * 0.5 + 0.5;
        const dash = band * THREE.MathUtils.smoothstep(segWave, 0.62, 0.85);
        const peel = Math.sin((v * 9 + warp[i] * 0.8) * Math.PI * 2) * 0.5 + 0.5;
        // Feine horizontale Wachstumsstreifen der Papierrinde.
        const striation =
          Math.sin((v * 90 + warp[i] * 3.0) * Math.PI * 2) * 0.5 + 0.5;
        const h = THREE.MathUtils.clamp(
          0.55 + peel * 0.14 + fine[i] * 0.14 + striation * 0.04 - dash * 0.34,
          0,
          1,
        );
        const shade = (0.86 + h * 0.16) * (1 - dash * 0.78);
        height[i] = h;
        rough[i] = 0.62 + (1 - h) * 0.3 + dash * 0.12;
        r[i] = shade;
        g[i] = shade * (0.985 - dash * 0.04);
        b[i] = shade * (0.95 - dash * 0.02);
      }
    }
    return finish(acc, 1.8, 0.55, 0.94);
  }

  if (kind === 'plaster') {
    // Kalkputz (vorher fälschlich mit Webmuster — das ist jetzt
    // 'fabric'): Kellenstrich-Bögen, Poren, dezente Feuchteflecken.
    const macro = createTileableField(size, 919, 4, 4);
    const fine = createTileableField(size, 977, 16, 4);
    const stain = createTileableField(size, 991, 3, 3);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        // Kellenbögen: überlagerte Sinus-Bänder in zwei Richtungen.
        const trowel =
          Math.sin((u * 3 + v * 5 + macro[i] * 2.2) * Math.PI * 2) * 0.5 + 0.5;
        const trowel2 =
          Math.sin((u * 6 - v * 2 + fine[i] * 1.6) * Math.PI * 2) * 0.5 + 0.5;
        const pinhole = fine[i] > 0.86 ? (fine[i] - 0.86) * 2.4 : 0;
        const h = THREE.MathUtils.clamp(
          macro[i] * 0.4 + fine[i] * 0.3 + trowel * 0.18 + trowel2 * 0.12 -
            pinhole * 0.14,
          0,
          1,
        );
        const damp = Math.max(0, stain[i] - 0.72) * 0.8;
        const shade = (0.83 + h * 0.22) * (1 - damp * 0.2 - pinhole * 0.16);
        height[i] = h;
        rough[i] = 0.8 + (1 - h) * 0.2 - damp * 0.18;
        r[i] = shade;
        g[i] = shade * (0.99 - damp * 0.02);
        b[i] = shade * (0.97 - damp * 0.05);
      }
    }
    return finish(acc, 2.5, 0.72, 0.96);
  }

  if (kind === 'fabric') {
    // Leinenbindung: Kette und Schuss wechseln sich über/unter ab.
    // Fadenstärke variiert leicht (Handweb-Charakter), Fasern laufen
    // in Fadenrichtung. tileMeters 0,6 => Faden ~1,9 mm.
    const warp = createTileableField(size, 5101, 5, 3);
    const fine = createTileableField(size, 5209, 24, 4);
    const threads = 128;
    for (let y = 0; y < size; y++) {
      const v = y / size;
      const rowF = v * threads;
      const row = Math.floor(rowF);
      const rowLocal = rowF % 1;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        const colF = u * threads;
        const col = Math.floor(colF);
        const colLocal = colF % 1;
        const warpOver = (row + col) % 2 === 0;
        // Fadenquerschnitt: runde Kuppe über dem Kreuzungspunkt.
        const across = warpOver ? colLocal : rowLocal;
        const dome = Math.sin(across * Math.PI);
        const along = warpOver ? rowLocal : colLocal;
        const fiber =
          Math.sin((along * 3 + fine[i] * 2.0) * Math.PI * 2) * 0.5 + 0.5;
        const threadTone =
          0.94 + (((warpOver ? col : row) * 29) % 7) * 0.012;
        const h = THREE.MathUtils.clamp(
          0.34 + dome * 0.42 + fiber * 0.1 + warp[i] * 0.14,
          0,
          1,
        );
        const shade = (0.75 + h * 0.3) * threadTone;
        height[i] = h;
        rough[i] = 0.78 + (1 - dome) * 0.18;
        r[i] = shade;
        g[i] = shade * 0.99;
        b[i] = shade * 0.97;
      }
    }
    return finish(acc, 1.9, 0.78, 0.98);
  }

  if (kind === 'glass') {
    // Glas: fast glatt, Wischspuren (Roughness-Bänder), Kondens-
    // Schleier an Flecken, feinste Kratzer. Albedo fast Weiß mit
    // leichtem Grünstich; Transparenz/Transmission macht das Material.
    const smudge = createTileableField(size, 5303, 4, 4);
    const fine = createTileableField(size, 5407, 18, 3);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        const wipe =
          Math.sin((u * 2 + v * 7 + smudge[i] * 2.6) * Math.PI * 2) * 0.5 + 0.5;
        const condensation = Math.max(0, smudge[i] - 0.7) * 1.8;
        const scratchWave =
          Math.sin((u * 34 + v * 5 + fine[i] * 2.2) * Math.PI * 2) * 0.5 + 0.5;
        const scratch = scratchWave > 0.985 ? (scratchWave - 0.985) * 30 : 0;
        height[i] = THREE.MathUtils.clamp(
          0.5 + (wipe - 0.5) * 0.05 + condensation * 0.04 - scratch * 0.03,
          0,
          1,
        );
        rough[i] = THREE.MathUtils.clamp(
          0.06 + wipe * 0.16 + condensation * 0.55 + scratch * 0.2,
          0,
          1,
        );
        const shade = 0.97 + condensation * 0.03;
        r[i] = shade * 0.985;
        g[i] = shade;
        b[i] = shade * 0.995;
      }
    }
    return finish(acc, 0.35, 0.04, 0.42);
  }

  if (kind === 'foliage') {
    const macro = createTileableField(size, 1103, 6, 4);
    const fine = createTileableField(size, 1217, 20, 4);
    const rand = createPrng(1249);
    interface LeafSpot extends SplatSpot {
      tone: number;
      cosA: number;
      sinA: number;
    }
    const leafSpots: LeafSpot[] = [];
    // Drei gestaffelte Blattschichten mit klaren Adern für Tiefenwirkung ohne dunkle Masse.
    for (let k = 0; k < 132; k++) {
      const angle = rand() * Math.PI;
      const upper = k >= 68;
      leafSpots.push({
        x: rand(),
        y: rand(),
        r: upper ? 0.036 + rand() * 0.038 : 0.055 + rand() * 0.05,
        tone: (upper ? 1.04 : 0.9) + rand() * 0.22,
        cosA: Math.cos(angle),
        sinA: Math.sin(angle),
      });
    }
    const leafRelief = new Float32Array(size * size);
    const leafTone = new Float32Array(size * size).fill(0.9);
    const leafVein = new Float32Array(size * size);
    splatSpots(size, leafSpots, (s, dx, dy, i) => {
      const along = dx * s.cosA + dy * s.sinA;
      const across = -dx * s.sinA + dy * s.cosA;
      const serration = 1 + 0.08 * Math.sin((along / Math.max(0.01, s.r)) * 18);
      const dist = Math.hypot(along, across * 2.25) / serration;
      if (dist < s.r) {
        const w = 1 - dist / s.r;
        if (w >= leafRelief[i]) {
          leafRelief[i] = w;
          leafTone[i] = s.tone;
          const midVein = Math.exp(-Math.abs(across) * 240);
          const sideVein = Math.exp(
            -Math.abs((Math.abs(across) * 1.6 - (along + s.r * 0.5) * 0.65) % 0.022 - 0.011) * 320,
          ) * 0.45;
          leafVein[i] = Math.min(1, midVein + sideVein) * w;
        }
      }
    });
    for (let i = 0; i < size * size; i++) {
      const h = THREE.MathUtils.clamp(
        0.26 * macro[i] + 0.2 * fine[i] + 0.54 * leafRelief[i] -
          leafVein[i] * 0.06,
        0,
        1,
      );
      // Helle, farbkräftige Tiefenstaffelung ohne schwarze Zwischenräume.
      const gapShade = 0.78 + leafRelief[i] * 0.24;
      const shade =
        THREE.MathUtils.lerp(0.88, leafTone[i], 0.72) *
        (0.86 + h * 0.26) *
        (1 + leafVein[i] * 0.1) *
        gapShade;
      height[i] = h;
      rough[i] = 0.52 + (1 - h) * 0.34;
      r[i] = Math.min(1, shade * 0.96);
      g[i] = Math.min(1, shade * 1.01);
      b[i] = Math.min(1, shade * 0.9);
    }
    return finish(acc, 3.28, 0.48, 0.86);
  }

  if (kind === 'fur') {
    const macro = createTileableField(size, 1301, 6, 4);
    const fine = createTileableField(size, 1409, 24, 4);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        // Strähnenbündel: grobe Bündel + feine Einzelhaare, beide in
        // Wuchsrichtung (v) gestreckt und durch Makro gewellt.
        const clump =
          Math.sin((u * 18 + macro[i] * 2.8) * Math.PI * 2 + v * Math.PI * 4) * 0.5 +
          0.5;
        const strandA =
          Math.sin((u * 42 + macro[i] * 2.4) * Math.PI * 2 + v * Math.PI * 6) * 0.5 +
          0.5;
        const strandB =
          Math.sin((u * 78 - fine[i] * 1.8) * Math.PI * 2 + v * Math.PI * 10) * 0.5 +
          0.5;
        const guardHair = pixelGrain(x, y, 1423) > 0.93 ? 0.14 : 0;
        const h = THREE.MathUtils.clamp(
          clump * 0.24 + strandA * 0.34 + strandB * 0.2 + fine[i] * 0.14 +
            macro[i] * 0.08 + guardHair,
          0,
          1,
        );
        const shade = 0.79 + h * 0.26;
        height[i] = h;
        rough[i] = 0.66 + (1 - h) * 0.26;
        r[i] = shade;
        g[i] = shade;
        b[i] = shade;
      }
    }
    return finish(acc, 1.67, 0.6, 0.92);
  }

  if (kind === 'moss') {
    const macro = createTileableField(size, 1709, 6, 4);
    const fine = createTileableField(size, 1811, 24, 4);
    const tufts = createTileableField(size, 1907, 14, 3);
    // Mooskissen als gesplattete Kuppeln statt reiner Sinus-Wolken.
    const rand = createPrng(1951);
    const cushions: Array<SplatSpot & { tone: number }> = [];
    for (let k = 0; k < 130; k++) {
      cushions.push({
        x: rand(),
        y: rand(),
        r: 0.03 + rand() * 0.055,
        tone: 0.86 + rand() * 0.26,
      });
    }
    const cushionRelief = new Float32Array(size * size);
    const cushionTone = new Float32Array(size * size).fill(0.95);
    splatSpots(size, cushions, (s, dx, dy, i) => {
      const dist = Math.hypot(dx, dy);
      if (dist < s.r) {
        const w = 1 - dist / s.r;
        const dome = w * w * (3 - 2 * w);
        if (dome > cushionRelief[i]) {
          cushionRelief[i] = dome;
          cushionTone[i] = s.tone;
        }
      }
    });
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const h = THREE.MathUtils.clamp(
          macro[i] * 0.3 + tufts[i] * 0.26 + fine[i] * 0.2 +
            cushionRelief[i] * 0.24,
          0,
          1,
        );
        // Sporenkapseln: seltene helle Punkte auf den Kissen.
        const spore =
          cushionRelief[i] > 0.55 && pixelGrain(x, y, 1973) > 0.986 ? 0.22 : 0;
        // Feuchte Senken glänzen leicht (nasses Moos).
        const wet = Math.max(0, 0.34 - h) * 1.4;
        const shade =
          (0.7 + h * 0.42) *
          THREE.MathUtils.lerp(1, cushionTone[i], cushionRelief[i] * 0.6) +
          spore;
        height[i] = h;
        rough[i] = 0.9 - wet * 0.34 + (1 - h) * 0.08;
        r[i] = shade * (0.88 + spore * 0.5);
        g[i] = shade * 1.03;
        b[i] = shade * 0.82;
      }
    }
    return finish(acc, 5.25, 0.58, 0.99);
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
        // Kapillarwellen: feine, windgerichtete Kräuselung.
        const capillary =
          Math.sin((u * 26 + v * 9 + ripples[i] * 3.2) * Math.PI * 2) * 0.5 + 0.5;
        const h = THREE.MathUtils.clamp(
          swell * 0.32 + waveA[i] * 0.26 + waveB[i] * 0.2 +
            ripples[i] * 0.12 + capillary * 0.1,
          0,
          1,
        );
        height[i] = h;
        // Roughness variiert mit Wellenkämmen (Glitzer statt Spiegel).
        rough[i] = 0.25 + Math.abs(h - 0.5) * 0.9 + capillary * 0.18;
        r[i] = 0.92;
        g[i] = 0.96;
        b[i] = 1.0;
      }
    }
    return finish(acc, 2.53, 0.04, 0.16);
  }

  if (kind === 'earth' || kind === 'wet-earth') {
    // Garten-Erde: Erdklumpen-Relief, feines Korn, dunkle Humus-
    // Flecken, Wurzelfasern. 'wet-earth' (Gewächshaus) ist dunkler,
    // weicher und hat glänzende Nassstellen (Pfützen-Schimmer).
    const wet = kind === 'wet-earth';
    const macro = createTileableField(size, wet ? 6101 : 2411, 5, 4);
    const fine = createTileableField(size, wet ? 6203 : 2521, 24, 4);
    const humus = createTileableField(size, wet ? 6301 : 2633, 8, 3);
    const rand = createPrng(wet ? 6407 : 2711);
    const clods: Array<SplatSpot & { tone: number }> = [];
    for (let k = 0; k < 110; k++) {
      clods.push({
        x: rand(),
        y: rand(),
        r: 0.028 + rand() * 0.05,
        tone: 0.86 + rand() * 0.24,
      });
    }
    const clodRelief = new Float32Array(size * size);
    const clodTone = new Float32Array(size * size).fill(0.95);
    splatSpots(size, clods, (s, dx, dy, i) => {
      const dist = Math.hypot(dx, dy);
      if (dist < s.r) {
        const w = 1 - dist / s.r;
        const dome = w * w * (3 - 2 * w);
        if (dome > clodRelief[i]) {
          clodRelief[i] = dome;
          clodTone[i] = s.tone;
        }
      }
    });
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        // Wurzelfasern: dünne helle Linien in zwei Richtungen.
        const fiberWave =
          Math.sin((u * 22 + v * 30 + fine[i] * 3.0) * Math.PI * 2) * 0.5 + 0.5;
        const fiber = fiberWave > 0.96 ? (fiberWave - 0.96) * 9 : 0;
        const h = THREE.MathUtils.clamp(
          macro[i] * 0.32 + fine[i] * 0.28 +
            clodRelief[i] * (wet ? 0.3 : 0.4) + fiber * 0.04,
          0,
          1,
        );
        const humusSpot = humus[i] > 0.68 ? (humus[i] - 0.68) * 1.1 : 0;
        // Nassstellen nur in Senken der feuchten Erde.
        const puddle = wet
          ? Math.max(0, 0.36 - h) * Math.max(0, humus[i] - 0.45) * 2.6
          : 0;
        const shade =
          (0.64 + h * 0.46) *
          THREE.MathUtils.lerp(1, clodTone[i], clodRelief[i] * 0.7) *
          (1 - humusSpot * 0.28) *
          (wet ? 0.82 : 1) *
          (1 - puddle * 0.24) +
          fiber * 0.05;
        height[i] = h;
        rough[i] = (wet ? 0.62 : 0.86) + (1 - h) * 0.14 - puddle * 0.55;
        r[i] = Math.min(1, shade * 1.04);
        g[i] = shade * 0.94;
        b[i] = shade * (wet ? 0.86 : 0.82);
      }
    }
    return wet ? finish(acc, 4.56, 0.28, 0.92) : finish(acc, 5.2, 0.84, 0.99);
  }

  if (kind === 'leaf-litter') {
    // Waldboden-Laubstreu: überlappende Blätter in Herbsttönen
    // (Multiplikator warm), Zweige, dunkle Zwischenräume.
    const macro = createTileableField(size, 6503, 5, 4);
    const fine = createTileableField(size, 6607, 22, 4);
    const rand = createPrng(6701);
    interface LitterLeaf extends SplatSpot {
      tone: number;
      warm: number;
      cosA: number;
      sinA: number;
    }
    const leaves: LitterLeaf[] = [];
    for (let k = 0; k < 210; k++) {
      const angle = rand() * Math.PI;
      leaves.push({
        x: rand(),
        y: rand(),
        r: 0.026 + rand() * 0.04,
        tone: 0.72 + rand() * 0.42,
        warm: rand(),
        cosA: Math.cos(angle),
        sinA: Math.sin(angle),
      });
    }
    const leafRelief = new Float32Array(size * size);
    const leafTone = new Float32Array(size * size).fill(0.7);
    const leafWarm = new Float32Array(size * size).fill(0.5);
    const leafVein = new Float32Array(size * size);
    splatSpots(size, leaves, (s, dx, dy, i) => {
      const along = dx * s.cosA + dy * s.sinA;
      const across = -dx * s.sinA + dy * s.cosA;
      const dist = Math.hypot(along, across * 1.9);
      if (dist < s.r) {
        const w = 1 - dist / s.r;
        // Gewölbtes, an den Rändern aufgerolltes Blatt.
        const curl = Math.sin(Math.min(1, w * 1.15) * Math.PI * 0.5);
        if (curl >= leafRelief[i]) {
          leafRelief[i] = curl;
          leafTone[i] = s.tone;
          leafWarm[i] = s.warm;
          leafVein[i] = Math.exp(-Math.abs(across) * 300) * w;
        }
      }
    });
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        // Zweige: wenige lange dunkle Linien.
        const twigWave =
          Math.sin((u * 4 + v * 26 + macro[i] * 2.4) * Math.PI * 2) * 0.5 + 0.5;
        const twig = twigWave > 0.975 ? (twigWave - 0.975) * 22 : 0;
        const h = THREE.MathUtils.clamp(
          macro[i] * 0.24 + fine[i] * 0.18 + leafRelief[i] * 0.52 +
            twig * 0.1 - leafVein[i] * 0.06,
          0,
          1,
        );
        const gapShade = 0.54 + leafRelief[i] * 0.46;
        const shade =
          leafTone[i] * (0.79 + h * 0.32) * gapShade *
          (1 - leafVein[i] * 0.14) * (1 - twig * 0.3);
        height[i] = h;
        rough[i] = 0.84 + (1 - h) * 0.14;
        // Von Ocker (warm=1) bis Braungrün (warm=0).
        r[i] = Math.min(1, shade * (0.98 + leafWarm[i] * 0.14));
        g[i] = shade * (0.9 - leafWarm[i] * 0.06);
        b[i] = shade * (0.74 - leafWarm[i] * 0.1);
      }
    }
    return finish(acc, 5.06, 0.8, 0.99);
  }

  if (kind === 'dry-grass') {
    // Trockenes Feld: strohige Halme in Windrichtung, Samenstände,
    // helle trockene Erde dazwischen.
    const macro = createTileableField(size, 6803, 5, 4);
    const fine = createTileableField(size, 6907, 22, 4);
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        const bladeA =
          Math.sin((u * 34 + v * 10 + fine[i] * 3.0) * Math.PI * 2) * 0.5 + 0.5;
        const bladeB =
          Math.sin((u * 16 - v * 26 + macro[i] * 2.4) * Math.PI * 2) * 0.5 + 0.5;
        const straw = bladeA * bladeA * (0.8 + 0.2 * bladeA);
        const seedHead =
          bladeB > 0.9 && pixelGrain(x, y, 7013) > 0.9 ? 0.16 : 0;
        const drySoil = macro[i] < 0.3 ? (0.3 - macro[i]) * 1.2 : 0;
        const h = THREE.MathUtils.clamp(
          macro[i] * 0.3 + fine[i] * 0.24 + straw * 0.3 + bladeB * 0.16 +
            seedHead,
          0,
          1,
        );
        const shade = (0.78 + h * 0.32) * (1 - drySoil * 0.14) + seedHead * 0.4;
        height[i] = h;
        rough[i] = 0.88 + (1 - h) * 0.1;
        r[i] = Math.min(1, shade * (1.04 - drySoil * 0.04));
        g[i] = shade * (0.98 - drySoil * 0.08);
        b[i] = shade * (0.8 - drySoil * 0.1);
      }
    }
    return finish(acc, 3.6, 0.84, 0.99);
  }

  if (kind === 'sand' || kind === 'brook-bank') {
    // Sand mit Wind-/Wasserrippeln und Korn; Bachufer mischt
    // zusätzlich Kiessteinchen und Moosflecken in den Sand.
    const bank = kind === 'brook-bank';
    const macro = createTileableField(size, bank ? 7103 : 7207, 5, 4);
    const fine = createTileableField(size, bank ? 7307 : 7409, 26, 4);
    const mossField = bank ? createTileableField(size, 7507, 7, 3) : null;
    let pebbleField: PeriodicNearestField | null = null;
    const pebbleTints: number[] = [];
    if (bank) {
      const rand = createPrng(7603);
      const pts: Array<{ x: number; y: number }> = [];
      for (let k = 0; k < 70; k++) {
        pts.push({ x: rand(), y: rand() });
        pebbleTints.push(0.78 + rand() * 0.34);
      }
      pebbleField = createPeriodicNearestField(size, pts, 1.15, 0.88);
    }
    for (let y = 0; y < size; y++) {
      const v = y / size;
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const i = y * size + x;
        // Rippeln: asymmetrische Wellen (steil auf der Leeseite).
        const ripplePhase = (u * 7 + v * 3 + macro[i] * 1.8) * Math.PI * 2;
        const rippleRaw = Math.sin(ripplePhase) * 0.5 + 0.5;
        const ripple = rippleRaw * rippleRaw * (0.4 + 0.6 * rippleRaw);
        const grain = pixelGrain(x, y, bank ? 7703 : 7801);
        let h = THREE.MathUtils.clamp(
          ripple * 0.34 + macro[i] * 0.3 + fine[i] * 0.22 + grain * 0.14,
          0,
          1,
        );
        let shade = 0.76 + h * 0.34 + (grain - 0.5) * 0.09;
        let mossPatch = 0;
        if (bank && pebbleField && mossField) {
          const edgeDist = pebbleField.d2[i] - pebbleField.d1[i];
          const pebble = THREE.MathUtils.smoothstep(edgeDist, 0.004, 0.028);
          const dome = Math.max(0, 1 - pebbleField.d1[i] * 9);
          const pebbleH = pebble * (0.3 + dome * 0.5 + fine[i] * 0.14);
          h = THREE.MathUtils.clamp(Math.max(h * 0.72, pebbleH), 0, 1);
          shade = THREE.MathUtils.lerp(
            shade,
            pebbleTints[pebbleField.index[i]] * (0.8 + h * 0.26),
            pebble * 0.85,
          );
          mossPatch =
            mossField[i] > 0.7 ? (mossField[i] - 0.7) * 1.5 * (1 - pebble) : 0;
          rough[i] = THREE.MathUtils.lerp(0.92, 0.66, pebble) - mossPatch * 0.12;
        } else {
          rough[i] = 0.88 + (1 - ripple) * 0.1;
        }
        height[i] = h;
        r[i] = Math.min(1, shade * (1.05 - mossPatch * 0.2));
        g[i] = shade * (0.97 + mossPatch * 0.08);
        b[i] = shade * (0.84 - mossPatch * 0.18);
      }
    }
    return bank ? finish(acc, 4.84, 0.6, 0.98) : finish(acc, 3.84, 0.82, 0.99);
  }

  if (kind === 'metal') {
    // Geschmiedetes/gestrichenes Metall: Bürstlinien, Hammerschlag-
    // Dellen, Patina (oxidiert: matter, weniger metallisch, grünlich-
    // braun) und Kratzer (blank: glatter, voll metallisch).
    // Metalness-Feld speist den ORM-B-Kanal — vorher konnte Metall
    // gar nicht metallisch reflektieren.
    const macro = createTileableField(size, 2819, 4, 4);
    const fine = createTileableField(size, 2927, 20, 4);
    const patinaField = createTileableField(size, 3037, 7, 3);
    const rand = createPrng(3109);
    const dents: Array<SplatSpot & { depth: number }> = [];
    for (let k = 0; k < 46; k++) {
      dents.push({
        x: rand(),
        y: rand(),
        r: 0.04 + rand() * 0.06,
        depth: 0.05 + rand() * 0.09,
      });
    }
    const dentField = new Float32Array(size * size);
    splatSpots(size, dents, (s, dx, dy, i) => {
      const dist = Math.hypot(dx, dy);
      if (dist < s.r) {
        const w = 1 - dist / s.r;
        dentField[i] = Math.max(dentField[i], w * w * s.depth);
      }
    });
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
          0.46 + brushed * 0.14 + fine[i] * 0.22 + macro[i] * 0.18 -
            patina * 0.12 - scratch * 0.08 - dentField[i],
          0,
          1,
        );
        const shade = (0.79 + h * 0.26) * (1 - patina * 0.2) + scratch * 0.06;
        height[i] = h;
        rough[i] = THREE.MathUtils.clamp(
          0.16 + patina * 0.66 + fine[i] * 0.2 - scratch * 0.12 +
            dentField[i] * 0.4,
          0,
          1,
        );
        metal[i] = THREE.MathUtils.clamp(
          1 - patina * 0.78 + scratch * 0.1,
          0.05,
          1,
        );
        r[i] = Math.min(1, shade * (0.98 - patina * 0.06));
        g[i] = Math.min(1, shade * (1.0 + patina * 0.04));
        b[i] = Math.min(1, shade * (1.03 - patina * 0.1));
      }
    }
    return finish(acc, 1.2, 0.18, 0.68);
  }

  if (kind === 'gravel') {
    // Kiesweg: kleine abgerundete Steinchen (Voronoi-Kuppen) in
    // sandigen Fugen. Albedo bleibt warmer Multiplikator nahe 1,
    // damit Vertex-Farben (Sand-Mitte, Moos-Rand) den Übergang
    // bestimmen; Fugen wärmer/dunkler als die Steinchen.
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
    const nearest = createPeriodicNearestField(size, pts, 1.18, 0.86);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const best = pts[nearest.index[i]];
        const edgeDist = nearest.d2[i] - nearest.d1[i];
        const pebble = THREE.MathUtils.smoothstep(edgeDist, 0.004, 0.03);
        const dome = Math.max(0, 1 - nearest.d1[i] * 7.5);
        // Steinchen-Sprenkel (Mineralkorn) + Sandkorn in den Fugen.
        const speckle = pixelGrain(x, y, 4703);
        const h = THREE.MathUtils.clamp(
          pebble * (0.34 + dome * 0.42 + fine[i] * 0.14 + macro[i] * 0.08) +
            (1 - pebble) * speckle * 0.06,
          0,
          1,
        );
        const pebbleShade =
          best.tint * (0.78 + h * 0.3) * (0.92 + speckle * 0.14);
        const gapShade = 0.56 + fine[i] * 0.2 + speckle * 0.1;
        const shade = THREE.MathUtils.lerp(gapShade, pebbleShade, pebble);
        height[i] = h;
        rough[i] = THREE.MathUtils.lerp(0.98, 0.7, pebble * (0.5 + fine[i] * 0.5));
        r[i] = Math.min(1, shade * THREE.MathUtils.lerp(1.06, 0.96 + best.warm * 0.1, pebble));
        g[i] = shade * THREE.MathUtils.lerp(0.97, 0.95 + best.warm * 0.04, pebble);
        b[i] = shade * THREE.MathUtils.lerp(0.82, 0.9 - best.warm * 0.06, pebble);
      }
    }
    return finish(acc, 3.6, 0.66, 0.99);
  }

  // 'meadow': organische Wiese mit gekrümmten Grashalm-Büscheln,
  // Klee-Kleeblättern und feinen Humusstellen statt Diagonalwellen.
  const macro = createTileableField(size, 1511, 5, 4);
  const fine = createTileableField(size, 1607, 22, 4);
  const clover = createTileableField(size, 1669, 11, 3);
  const rand = createPrng(1721);

  const tuftRelief = new Float32Array(size * size);
  const tuftShade = new Float32Array(size * size).fill(1);
  const tuftWarmth = new Float32Array(size * size);
  const tufts: Array<{
    x: number;
    y: number;
    r: number;
    ang: number;
    bend: number;
    tint: number;
  }> = [];
  for (let k = 0; k < 260; k++) {
    tufts.push({
      x: rand(),
      y: rand(),
      r: 0.022 + rand() * 0.024,
      ang: rand() * Math.PI * 2,
      bend: (rand() - 0.5) * 1.4,
      tint: (rand() - 0.5) * 0.14,
    });
  }
  splatSpots(size, tufts, (tuft, dx, dy, i) => {
    const ca = Math.cos(tuft.ang);
    const sa = Math.sin(tuft.ang);
    const u = dx * ca + dy * sa;
    const v = -dx * sa + dy * ca;
    const radial = Math.hypot(dx, dy) / tuft.r;
    if (radial > 1) return;
    // Drei gekrümmte Halme pro Büschel (Mitte + zwei Seitenhalme).
    const curve = u * u * tuft.bend * 12;
    const blade1 = Math.exp(-Math.pow((v - curve) / (tuft.r * 0.19), 2));
    const blade2 = Math.exp(-Math.pow((v + tuft.r * 0.28 - curve * 0.8) / (tuft.r * 0.17), 2));
    const blade3 = Math.exp(-Math.pow((v - tuft.r * 0.28 - curve * 1.1) / (tuft.r * 0.17), 2));
    const taper = Math.max(0, 1 - radial);
    const blades = Math.max(blade1, Math.max(blade2, blade3) * 0.88) * taper;
    const rootShadow = (1 - radial) * 0.28 * (1 - blades * 0.7);
    if (blades > tuftRelief[i]) {
      tuftRelief[i] = blades;
      tuftWarmth[i] = tuft.tint;
    }
    tuftShade[i] = Math.min(tuftShade[i], 1 - rootShadow);
  });

  const cloverMask = new Float32Array(size * size);
  const cloverPts: Array<{ x: number; y: number; r: number; rot: number }> = [];
  for (let k = 0; k < 56; k++) {
    cloverPts.push({
      x: rand(),
      y: rand(),
      r: 0.018 + rand() * 0.018,
      rot: rand() * Math.PI * 2,
    });
  }
  splatSpots(size, cloverPts, (c, dx, dy, i) => {
    const d = Math.hypot(dx, dy);
    if (d > c.r) return;
    const a = Math.atan2(dy, dx) + c.rot;
    const lobe = 0.56 + 0.44 * Math.cos(a * 3);
    const leaf = THREE.MathUtils.smoothstep(c.r * lobe - d, 0, c.r * 0.26);
    if (leaf > cloverMask[i]) cloverMask[i] = leaf;
  });

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x;
      const blade = tuftRelief[i];
      const clov = cloverMask[i];
      const h = THREE.MathUtils.clamp(
        0.24 * macro[i] +
          0.26 * fine[i] +
          0.38 * blade +
          0.16 * clov -
          (1 - tuftShade[i]) * 0.22,
        0,
        1,
      );
      const soilSpot = macro[i] < 0.22 ? (0.22 - macro[i]) * 1.15 : 0;
      const cloverSpot = Math.max(
        clov * 0.72,
        clover[i] > 0.74 ? (clover[i] - 0.74) * 0.65 : 0,
      );
      // Feine Blütenpunkte sehr sparsam in Kleenestern.
      const blossom =
        cloverSpot > 0.22 && pixelGrain(x, y, 1693) > 0.993 ? 0.28 : 0;
      const shade = (0.76 + h * 0.34) * tuftShade[i];
      height[i] = h;
      rough[i] = THREE.MathUtils.clamp(0.84 - blade * 0.22 - clov * 0.12 + (1 - h) * 0.16, 0, 1);
      r[i] = THREE.MathUtils.clamp(
        shade * (0.96 + soilSpot * 0.15 - cloverSpot * 0.09 + tuftWarmth[i]) + blossom,
        0,
        1,
      );
      g[i] = THREE.MathUtils.clamp(
        shade * (1.02 - soilSpot * 0.15 + cloverSpot * 0.08 + tuftWarmth[i] * 0.5) + blossom * 0.93,
        0,
        1,
      );
      b[i] = THREE.MathUtils.clamp(
        shade * (0.91 - soilSpot * 0.09 - cloverSpot * 0.04) + blossom * 0.8,
        0,
        1,
      );
    }
  }
  return finish(acc, 3.5, 0.76, 0.98);
}

const MACRO_SEED: Record<ProceduralSurfaceKind, number> = {
  wood: 3101, shingle: 3203, stone: 3301, granite: 3351, sandstone: 3373,
  slate: 3391, limestone: 3413, bark: 3407, plaster: 3511, fabric: 3527,
  glass: 3541, foliage: 3607, fur: 3701, meadow: 3803, moss: 3907,
  earth: 4001, 'wet-earth': 4013, 'leaf-litter': 4027, 'dry-grass': 4049,
  sand: 4057, 'brook-bank': 4073, metal: 4099, 'water-normal': 4201,
  gravel: 4307, 'birch-bark': 4409,
};

/** AO-Stärke je Oberfläche: tiefe Strukturen (Rinde/Stein) mehr, Glas/Metall/Wasser fast keine. */
const AO_STRENGTH: Record<ProceduralSurfaceKind, number> = {
  wood: 0.65, shingle: 0.8, stone: 0.95, granite: 0.9, sandstone: 0.95,
  slate: 1, limestone: 0.95, bark: 1, plaster: 0.45, fabric: 0.6,
  glass: 0.05, foliage: 0.85, fur: 0.5, meadow: 0.65, moss: 0.9,
  earth: 0.95, 'wet-earth': 0.8, 'leaf-litter': 1, 'dry-grass': 0.7,
  sand: 0.6, 'brook-bank': 0.95, metal: 0.4, 'water-normal': 0,
  gravel: 1, 'birch-bark': 0.65,
};

/** Mikro-Korn-Amplitude (Albedo) je Oberfläche; Wasser/Glas fast keins. */
const GRAIN_AMPLITUDE: Record<ProceduralSurfaceKind, number> = {
  wood: 0.035, shingle: 0.03, stone: 0.06, granite: 0.065,
  sandstone: 0.065, slate: 0.05, limestone: 0.055, bark: 0.055,
  plaster: 0.045, fabric: 0.05, glass: 0.008, foliage: 0.04, fur: 0.04,
  meadow: 0.05, moss: 0.055, earth: 0.07, 'wet-earth': 0.055,
  'leaf-litter': 0.055, 'dry-grass': 0.055, sand: 0.075, 'brook-bank': 0.065,
  metal: 0.035, 'water-normal': 0, gravel: 0.055, 'birch-bark': 0.035,
};

/**
 * Cavity-AO: Stellen unter dem lokalen Höhenmittel (Box-Blur mit
 * Sliding-Window, wrap-around = kachelbar) werden abgedunkelt.
 */
function computeAoField(
  height: Float32Array,
  size: number,
  strength: number,
  referenceSize: number,
): Float32Array {
  const ao = new Float32Array(size * size).fill(1);
  if (strength <= 0) return ao;
  // Radius in UV-Einheiten konstant halten (3 Texel bei
  // Referenzauflösung), sonst schrumpft die Kavitätsskala mit
  // wachsender Texturgröße und das Relief wirkt flacher.
  const radius = Math.max(1, Math.round((3 * size) / referenceSize));
  const windowSize = 2 * radius + 1;
  const tmp = new Float32Array(size * size);
  const blur = new Float32Array(size * size);
  // Horizontaler Sliding-Window-Blur (O(1) pro Pixel statt 7 Taps).
  for (let y = 0; y < size; y++) {
    const row = y * size;
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      sum += height[row + (((k % size) + size) % size)];
    }
    for (let x = 0; x < size; x++) {
      tmp[row + x] = sum / windowSize;
      const outIdx = (((x - radius) % size) + size) % size;
      const inIdx = (x + radius + 1) % size;
      sum += height[row + inIdx] - height[row + outIdx];
    }
  }
  let minH = Infinity;
  let maxH = -Infinity;
  for (let x = 0; x < size; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) {
      sum += tmp[((((k % size) + size) % size) * size) + x];
    }
    for (let y = 0; y < size; y++) {
      const i = y * size + x;
      blur[i] = sum / windowSize;
      if (height[i] < minH) minH = height[i];
      if (height[i] > maxH) maxH = height[i];
      const outRow = (((y - radius) % size) + size) % size;
      const inRow = (y + radius + 1) % size;
      sum += tmp[inRow * size + x] - tmp[outRow * size + x];
    }
  }
  const span = Math.max(1e-5, maxH - minH);
  for (let i = 0; i < ao.length; i++) {
    const cavity = Math.max(0, blur[i] - height[i]);
    const depth = 1 - (height[i] - minH) / span;
    ao[i] = THREE.MathUtils.clamp(
      1 - strength * (cavity * 3.4 + depth * depth * 0.38),
      0.38,
      1,
    );
  }
  return ao;
}

/**
 * Zwei überlagerte Skalen gegen sichtbare Kachelung (grobe Makro-
 * Variation + feinere Detail-Skala, beide periodisch) plus Mikro-
 * Korn. Danach wird das Roughness-Muster auf [0,1] normiert, damit
 * die Textur exakt [roughMin, roughMax] abdeckt (Audit-Fix 1).
 *
 * `sizeOverride` für Tests/kleine Vorschauen; Standard ist die
 * Desktop-Auflösung aus dem Katalog.
 */
export function generateSurfaceBuffers(
  kind: ProceduralSurfaceKind,
  sizeOverride?: number,
): ProceduralSurfaceBuffers {
  const size = sizeOverride ?? PROCEDURAL_SURFACE_CATALOG[kind].desktopSize;
  const base = generateSurfaceBuffersBase(kind, size);
  if (kind !== 'water-normal') {
    // Makro (max. ~8 Zyklen/Kachel) und Detail (max. ~28) sind
    // glatte Sinus-Felder: in 1/8- bzw. 1/4-Auflösung erzeugen und
    // bilinear hochskalieren statt 18 Modus-Pässe in voller
    // Auflösung zu rechnen (bei 1024er-Böden der größte
    // Einzelposten). Das Ergebnis ist praktisch identisch, die
    // Generierung deutlich schneller.
    const macroSize = Math.max(64, Math.floor(size / 8));
    const detailSize = Math.max(128, Math.floor(size / 4));
    const macro = createTileableField(macroSize, MACRO_SEED[kind], 2, 3);
    const detail = createTileableField(detailSize, MACRO_SEED[kind] + 17, 7, 3);
    const grainAmp = GRAIN_AMPLITUDE[kind];
    const grainSeed = MACRO_SEED[kind] + 101;
    // Spalten-Mapping (Index + Fraktion) einmalig statt pro Pixel.
    const mapAxis = (fieldSize: number) => {
      const idx = new Int32Array(size);
      const frac = new Float32Array(size);
      const scale = fieldSize / size;
      for (let i = 0; i < size; i++) {
        const f = i * scale;
        const i0 = Math.floor(f);
        idx[i] = i0 % fieldSize;
        frac[i] = f - i0;
      }
      return { idx, frac };
    };
    const macroAxis = mapAxis(macroSize);
    const detailAxis = mapAxis(detailSize);
    const sampleField = (
      field: Float32Array,
      fieldSize: number,
      axis: { idx: Int32Array; frac: Float32Array },
      x: number,
      y: number,
    ): number => {
      const x0 = axis.idx[x];
      const y0 = axis.idx[y];
      const x1 = x0 + 1 === fieldSize ? 0 : x0 + 1;
      const y1 = y0 + 1 === fieldSize ? 0 : y0 + 1;
      const fx = axis.frac[x];
      const fy = axis.frac[y];
      const top = field[y0 * fieldSize + x0] * (1 - fx) + field[y0 * fieldSize + x1] * fx;
      const bottom =
        field[y1 * fieldSize + x0] * (1 - fx) + field[y1 * fieldSize + x1] * fx;
      return top * (1 - fy) + bottom * fy;
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const macroV = sampleField(macro, macroSize, macroAxis, x, y);
        const detailV = sampleField(detail, detailSize, detailAxis, x, y);
        const grain = (pixelGrain(x, y, grainSeed) - 0.5) * 2 * grainAmp;
        const factor =
          (0.9 + macroV * 0.2) * (0.965 + detailV * 0.07) + grain;
        base.r[i] = THREE.MathUtils.clamp(base.r[i] * factor, 0, 1);
        base.g[i] = THREE.MathUtils.clamp(base.g[i] * factor, 0, 1);
        base.b[i] = THREE.MathUtils.clamp(base.b[i] * factor, 0, 1);
        base.rough[i] = THREE.MathUtils.clamp(
          base.rough[i] + (macroV - 0.5) * 0.09 + grain * 0.6,
          0,
          1,
        );
        base.height[i] = THREE.MathUtils.clamp(
          base.height[i] + (detailV - 0.5) * 0.05,
          0,
          1,
        );
      }
    }
  }
  // Roughness-Muster normieren (konstantes Muster -> Mitte).
  let roughLo = Infinity;
  let roughHi = -Infinity;
  for (const v of base.rough) {
    if (v < roughLo) roughLo = v;
    if (v > roughHi) roughHi = v;
  }
  const roughSpan = roughHi - roughLo;
  for (let i = 0; i < base.rough.length; i++) {
    base.rough[i] =
      roughSpan > 1e-4 ? (base.rough[i] - roughLo) / roughSpan : 0.5;
  }
  return {
    ...base,
    kind,
    tileMeters: PROCEDURAL_SURFACE_CATALOG[kind].tileMeters,
    ao: computeAoField(
      base.height,
      size,
      AO_STRENGTH[kind],
      PROCEDURAL_SURFACE_CATALOG[kind].desktopSize,
    ),
  };
}

function buildTextureSetFromBuffers(
  buf: ProceduralSurfaceBuffers,
): ProceduralTextureSet {
  const { size } = buf;
  const map = makeCanvasTexture(
    size,
    (d) => {
      for (let i = 0; i < size * size; i++) {
        const idx = i * 4;
        d[idx] = toByte(buf.r[i]);
        d[idx + 1] = toByte(buf.g[i]);
        d[idx + 2] = toByte(buf.b[i]);
        d[idx + 3] = 255;
      }
    },
    true,
  );
// normalStrength ist auf die Desktop-Auflösung normiert; der
  // Höhen-Gradient pro Texel skaliert mit 1/size, also muss die
  // Stärke mit size/desktopSize wachsen, damit das Relief auf
  // Mobil (halbe Größe) und Desktop gleich steil wirkt.
  const normals = computeNormalField(
    buf.height,
    buf.size,
    buf.normalStrength *
      (size / PROCEDURAL_SURFACE_CATALOG[buf.kind].desktopSize),
  );
  const normalMap = makeCanvasTexture(
    size,
    (d) => {
      for (let i = 0; i < size * size; i++) {
        const idx = i * 4;
        const nIdx = i * 3;
        d[idx] = toByte(normals[nIdx] * 0.5 + 0.5);
        d[idx + 1] = toByte(normals[nIdx + 1] * 0.5 + 0.5);
        d[idx + 2] = toByte(normals[nIdx + 2] * 0.5 + 0.5);
        d[idx + 3] = 255;
      }
    },
    false,
  );
  // ORM: R=AO, G=Roughness (exakt roughMin..roughMax), B=Metalness.
  const orm = makeCanvasTexture(
    size,
    (d) => {
      for (let i = 0; i < size * size; i++) {
        const idx = i * 4;
        d[idx] = toByte(buf.ao[i]);
        d[idx + 1] = toByte(
          THREE.MathUtils.lerp(buf.roughMin, buf.roughMax, buf.rough[i]),
        );
        d[idx + 2] = toByte(buf.metal[i]);
        d[idx + 3] = 255;
      }
    },
    false,
  );
  // Height in halber Auflösung (Box-Downsample, wrap-sicher weil
  // gerade Kantenlänge): Displacement braucht keine Pixel-Details.
  const heightSize = Math.max(64, Math.floor(size / 2));
  const step = size / heightSize;
  const heightMap = makeCanvasTexture(
    heightSize,
    (d) => {
      for (let y = 0; y < heightSize; y++) {
        for (let x = 0; x < heightSize; x++) {
          let sum = 0;
          let count = 0;
          const y0 = Math.floor(y * step);
          const x0 = Math.floor(x * step);
          for (let oy = 0; oy < step; oy++) {
            for (let ox = 0; ox < step; ox++) {
              sum += buf.height[(y0 + oy) * size + (x0 + ox)];
              count++;
            }
          }
          const v = toByte(sum / count);
          const idx = (y * heightSize + x) * 4;
          d[idx] = v;
          d[idx + 1] = v;
          d[idx + 2] = v;
          d[idx + 3] = 255;
        }
      }
    },
    false,
  );
  return {
    map,
    normalMap,
    roughnessMap: orm,
    aoMap: orm,
    metalnessMap: orm,
    heightMap,
  };
}

export interface ProceduralTextureSetOptions {
  /** Auflösung erzwingen (Standard: geräteabhängig aus dem Katalog). */
  size?: number;
}

export function getProceduralTextureSet(
  kind: ProceduralSurfaceKind,
  repeatX = 1,
  repeatY = 1,
  options?: ProceduralTextureSetOptions,
): ProceduralTextureSet {
  const size =
    options?.size ??
    resolveProceduralTextureSize(kind, getGraphicsCapabilities());
  const key = `${kind}:${size}:${repeatX}x${repeatY}`;
  const existing = TEXTURE_CACHE.get(key);
  if (existing) {
    return existing.set;
  }

  const baseKey = `${kind}:${size}:1x1`;
  let baseEntry = TEXTURE_CACHE.get(baseKey);
  if (!baseEntry) {
    baseEntry = {
      set: buildTextureSetFromBuffers(generateSurfaceBuffers(kind, size)),
      kind,
      size,
    };
    TEXTURE_CACHE.set(baseKey, baseEntry);
  }

  if (repeatX === 1 && repeatY === 1) {
    return baseEntry.set;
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
    applyTextureSampling(tex);
    tex.needsUpdate = true;
    return tex;
  };

  const orm = cloneWithRepeat(baseEntry.set.roughnessMap, false);
  const repeated: ProceduralTextureSet = {
    map: cloneWithRepeat(baseEntry.set.map, true),
    normalMap: cloneWithRepeat(baseEntry.set.normalMap, false),
    roughnessMap: orm,
    aoMap: orm,
    metalnessMap: orm,
    heightMap: cloneWithRepeat(baseEntry.set.heightMap, false),
  };
  TEXTURE_CACHE.set(key, { set: repeated, kind, size });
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
 * the cached original. ORM sharing (roughness=ao=metalness) is preserved.
 */
export function cloneProceduralTextureSet(
  source: ProceduralTextureSet,
): ProceduralTextureSet {
  const cloneOne = (src: THREE.CanvasTexture): THREE.CanvasTexture => {
    const tex = src.clone();
    tex.image = src.image;
    // Sampling des Originals übernehmen (identische Parameter =
    // geteilter GPU-Upload, siehe applyTextureSampling).
    applyTextureSampling(tex, src.anisotropy);
    tex.needsUpdate = true;
    return tex;
  };
  const orm = cloneOne(source.roughnessMap);
  return {
    map: cloneOne(source.map),
    normalMap: cloneOne(source.normalMap),
    roughnessMap: orm,
    aoMap: source.aoMap === source.roughnessMap ? orm : cloneOne(source.aoMap),
    metalnessMap:
      source.metalnessMap === source.roughnessMap
        ? orm
        : cloneOne(source.metalnessMap),
    heightMap: cloneOne(source.heightMap),
  };
}

/** Disposes a cloned texture set (see cloneProceduralTextureSet). */
export function disposeProceduralTextureSet(set: ProceduralTextureSet): void {
  const unique = new Set([
    set.map,
    set.normalMap,
    set.roughnessMap,
    set.aoMap,
    set.metalnessMap,
    set.heightMap,
  ]);
  for (const tex of unique) tex.dispose();
}

export type LeafSpraySpecies = 'generic' | 'oak' | 'birch' | 'blossom';

export interface BotanicalLeafSprayTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

const LEAF_SPRAY_CACHE = new Map<string, BotanicalLeafSprayTextureSet>();

/**
 * Mipmap-sichere Alpha-Cutout-Blattzweig-Textur für Baumkronen & Büsche:
 * Zeichnet 13–17 gezähnte bzw. gelappte Einzelblätter mit Mittelrippe
 * und Zwischenräumen auf einen neutralen, alpha-gebleedeten Canvas (kein
 * schwarzer Mipmap-Saum), sodass Sonnenlicht durch echte Lücken fällt.
 */
export function getBotanicalLeafSprayTextureSet(
  species: LeafSpraySpecies = 'generic',
): BotanicalLeafSprayTextureSet {
  const caps = getGraphicsCapabilities();
  const size = caps.isMobile || caps.isSoftwareGl ? 256 : 512;
  const key = `${species}:${size}`;
  const cached = LEAF_SPRAY_CACHE.get(key);
  if (cached) return cached;

  const aniso = resolveProceduralTextureAnisotropy(caps);
  const rand = createPrng(
    species === 'oak' ? 911 : species === 'birch' ? 1723 : species === 'blossom' ? 2539 : 409,
  );

  const heightBuf = new Float32Array(size * size).fill(0.35);
  const alphaBuf = new Float32Array(size * size);
  const toneBuf = new Float32Array(size * size).fill(0.95);
  const veinBuf = new Float32Array(size * size);
  const warmBuf = new Float32Array(size * size);

  interface SprigLeaf {
    cx: number;
    cy: number;
    angle: number;
    len: number;
    width: number;
    tone: number;
    warm: number;
    layer: number;
  }

  const leaves: SprigLeaf[] = [];
  const count = species === 'birch' ? 16 : species === 'blossom' ? 15 : 13;
  for (let k = 0; k < count; k++) {
    // Kranz + Seitenzweige mit luftigen Lichtlücken in der Mitte und am Rand
    const t = k / count;
    const ring = k < 4 ? 0.14 : k < 10 ? 0.26 : 0.34;
    const ang = t * Math.PI * 2 + (rand() - 0.5) * 0.42;
    const cx = 0.5 + Math.cos(ang) * ring * (0.85 + rand() * 0.3);
    const cy = 0.52 + Math.sin(ang) * ring * (0.85 + rand() * 0.3) - (1 - t) * 0.04;
    const leafAng = ang + (rand() - 0.5) * 0.65;
    const len =
      species === 'oak'
        ? 0.21 + rand() * 0.08
        : species === 'birch'
          ? 0.15 + rand() * 0.06
          : species === 'blossom'
            ? 0.16 + rand() * 0.06
            : 0.18 + rand() * 0.07;
    const width =
      species === 'oak'
        ? len * 0.54
        : species === 'birch'
          ? len * 0.62
          : species === 'blossom'
            ? len * 0.56
            : len * 0.52;
    leaves.push({
      cx,
      cy,
      angle: leafAng,
      len,
      width,
      tone: 0.88 + rand() * 0.24,
      warm: (rand() - 0.35) * 0.22,
      layer: k / count,
    });
  }

  for (const leaf of leaves) {
    const cosA = Math.cos(leaf.angle);
    const sinA = Math.sin(leaf.angle);
    const bound = Math.ceil((leaf.len * 0.72 + leaf.width * 0.6) * size);
    const minX = Math.max(0, Math.floor(leaf.cx * size) - bound);
    const maxX = Math.min(size - 1, Math.floor(leaf.cx * size) + bound);
    const minY = Math.max(0, Math.floor(leaf.cy * size) - bound);
    const maxY = Math.min(size - 1, Math.floor(leaf.cy * size) + bound);

    for (let y = minY; y <= maxY; y++) {
      const py = y / size - leaf.cy;
      for (let x = minX; x <= maxX; x++) {
        const px = x / size - leaf.cx;
        // Lokales Blattkoordinatensystem: u entlang Mittelrippe (-0.5..0.5), v quer
        const u = px * cosA + py * sinA;
        const v = -px * sinA + py * cosA;
        const un = u / leaf.len + 0.5;
        if (un < -0.04 || un > 1.04) continue;

        const baseEnv = Math.sin(Math.pow(THREE.MathUtils.clamp(un, 0, 1), 0.74) * Math.PI);
        let profile = baseEnv;
        if (species === 'oak') {
          // Charakteristische tiefe Eichenlappen
          profile *= 0.8 + 0.24 * Math.cos(un * Math.PI * 7.0);
        } else if (species === 'birch') {
          // Fein doppelt gesägter Rand
          profile *= 0.92 + 0.1 * Math.sin(un * Math.PI * 16.0);
        } else {
          profile *= 0.94 + 0.08 * Math.sin(un * Math.PI * 12.0);
        }
        const halfW = Math.max(0.002, leaf.width * 0.5 * profile);
        const normDist = Math.abs(v) / halfW;
        if (normDist > 1.0) continue;

        const i = y * size + x;
        const edgeFade = THREE.MathUtils.smoothstep(1.0, 0.84, normDist);
        const cup = 1.0 - normDist * normDist;
        const midrib = Math.exp(-Math.abs(v) / (leaf.width * 0.045));
        const lateralPhase = Math.abs(
          ((un * 6.5 - Math.abs(v) / Math.max(0.004, leaf.width * 0.36)) % 1 + 1) % 1 - 0.5,
        );
        const lateralVein =
          Math.exp(-lateralPhase * 14.0) * (1 - normDist * 0.65) * 0.45;
        const vein = Math.min(1, midrib * 0.85 + lateralVein);
        const h = THREE.MathUtils.clamp(
          0.42 + leaf.layer * 0.24 + cup * 0.24 + vein * 0.1,
          0,
          1,
        );
        // Obere Blattschichten überdecken untere sauber
        const newAlpha = Math.max(alphaBuf[i], edgeFade);
        if (h >= heightBuf[i] - 0.12 || alphaBuf[i] < 0.25) {
          heightBuf[i] = h;
          alphaBuf[i] = newAlpha;
          toneBuf[i] = leaf.tone * (0.9 + un * 0.16);
          veinBuf[i] = vein;
          warmBuf[i] = leaf.warm + un * 0.08;
        } else {
          alphaBuf[i] = newAlpha;
        }
      }
    }
  }

  // Alpha-Bleed-sicherer Color-Canvas (Hintergrund in mittlerer Blattfarbe mit Alpha=0)
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const colorCtx = colorCanvas.getContext('2d');
  if (colorCtx) {
    const img = colorCtx.createImageData(size, size);
    const d = img.data;
    for (let i = 0; i < size * size; i++) {
      const a = alphaBuf[i];
      const shade = THREE.MathUtils.clamp(
        toneBuf[i] * (0.9 + heightBuf[i] * 0.16) + veinBuf[i] * 0.08,
        0.72,
        1.0,
      );
      const warm = warmBuf[i];
      const r = a > 0.02 ? THREE.MathUtils.clamp(shade * (0.96 + warm * 0.14), 0, 1) : 0.9;
      const g = a > 0.02 ? THREE.MathUtils.clamp(shade * 1.02, 0, 1) : 0.94;
      const b = a > 0.02 ? THREE.MathUtils.clamp(shade * (0.88 - warm * 0.12), 0, 1) : 0.84;
      const idx = i * 4;
      d[idx] = Math.round(r * 255);
      d[idx + 1] = Math.round(g * 255);
      d[idx + 2] = Math.round(b * 255);
      d[idx + 3] = Math.round(THREE.MathUtils.clamp(a, 0, 1) * 255);
    }
    colorCtx.putImageData(img, 0, 0);
  }
  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  applyTextureSampling(map, aniso);
  map.needsUpdate = true;

  const normals = computeNormalField(heightBuf, size, 2.8 * (size / 512));
  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = size;
  normalCanvas.height = size;
  const normalCtx = normalCanvas.getContext('2d');
  if (normalCtx) {
    const img = normalCtx.createImageData(size, size);
    const d = img.data;
    for (let i = 0; i < size * size; i++) {
      const idx = i * 4;
      d[idx] = Math.round((normals[i * 3] * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((normals[i * 3 + 1] * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((normals[i * 3 + 2] * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
    normalCtx.putImageData(img, 0, 0);
  }
  const normalMap = new THREE.CanvasTexture(normalCanvas);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.ClampToEdgeWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;
  applyTextureSampling(normalMap, aniso);
  normalMap.needsUpdate = true;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const roughCtx = roughCanvas.getContext('2d');
  if (roughCtx) {
    const img = roughCtx.createImageData(size, size);
    const d = img.data;
    for (let i = 0; i < size * size; i++) {
      const val = Math.round(
        THREE.MathUtils.clamp(0.46 + (1 - heightBuf[i]) * 0.34, 0, 1) * 255,
      );
      const idx = i * 4;
      d[idx] = val;
      d[idx + 1] = val;
      d[idx + 2] = val;
      d[idx + 3] = 255;
    }
    roughCtx.putImageData(img, 0, 0);
  }
  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  applyTextureSampling(roughnessMap, aniso);
  roughnessMap.needsUpdate = true;

  const set: BotanicalLeafSprayTextureSet = { map, normalMap, roughnessMap };
  LEAF_SPRAY_CACHE.set(key, set);
  return set;
}

