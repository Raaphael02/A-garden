/**
 * buildingMaterials.ts — Paket C (Gebäude, Innenräume, Möbel, Stoffe).
 *
 * Warum ein eigenes Modul statt nur `proceduralTextures.ts` (Paket A,
 * wird hier nur gelesen)? Die vorhandene API kennt Holz nur als
 * Plankenfläche mit Fugen, Putz mit grobem Webmuster und gar kein
 * Gewebe. Dadurch bekamen Balken, Türblätter, Fensterrahmen und Möbel
 * Plankenfugen quer durch ein einzelnes Brett, Kissen/Vorhänge/Teppiche
 * ein Putzmuster statt Webstruktur und das Dach eine einzige
 * Schindel-Textur über die ganze Fläche (gestreckte UVs, falscher
 * Maßstab). Dieses Modul ergänzt die fehlenden Oberflächen:
 *
 * - Massivholz ohne Fugen (Maserung längs/quer), Dielenboden mit
 *   Stoßfugen, Stülpschalung, Brett-und-Leiste, Tonziegel,
 *   Zedernschindeln, Backstein, Steinplatten, Kalkputz, Tapete,
 *   Leinen/Twill/Samt/Bouclé/Teppichflor/Teppichmuster/Steppdecke/
 *   Voile, Keramikfliesen, Terrakotta, Leder, Buchleinen, Seil,
 *   Papier und Kondenswasser fürs Gewächshausglas.
 * - Alle Texturen sind nahtlos kachelbar (periodisches Value-Noise,
 *   ganzzahlige Musterfrequenzen) und als neutrale Multiplikatoren
 *   nahe 1 angelegt, damit Material-/Instanzfarben die Grundfarbe
 *   bestimmen (Themenfarben der Hausgestaltung bleiben wirksam).
 * - Speicher: Roughness und AO teilen sich eine ORM-Textur
 *   (R = AO, G = Roughness; Three liest genau diese Kanäle), also
 *   3 statt 4 Uploads pro Oberfläche. Lazy generiert und gecacht;
 *   Wiederholungs-Klone teilen sich in Three denselben GPU-Upload
 *   (Sampling-Parameter identisch halten, siehe
 *   applyTextureSampling in proceduralTextures.ts).
 * - Schärfe (Renderfix Paket C): Die Größen waren 128–256 px für
 *   alle Geräte — Dielen 256 px/1,44 m = 178 px/m, Steinplatten
 *   160 px/m, Teppich 116 px/m, Kalkputz 192 px/1,4 m = 137 px/m.
 *   Dazu Albedo-Streuung teils nur 0,01–0,05 (Kalkputz, Papier,
 *   Terrakotta, Samt) und AO-Mittel 0,95–0,99. Jetzt Desktop
 *   256–512 px je nach Flächengröße/Nähe, Mobil 128–256 px (nie
 *   schlechter als vorher), breitere Shade-Formeln, Mikrokorn und
 *   kräftigere Cavity-AO. Normal-Stärken sind auf die Desktop-
 *   Auflösung normiert und werden größenabhängig skaliert, damit
 *   das Relief mobil/desktop gleich steil wirkt.
 * - Maßstab: Jede Oberfläche deklariert `tileMeters` (reale Kanten-
 *   länge einer Kachel). `repeatForSize` rechnet Bauteilmaße in
 *   Wiederholungen um; `applyWorldUv` gibt extrudierten Geometrien
 *   (Wände, Dach, Giebel) echte Welt-UVs statt der Extrude-Standard-
 *   UVs, die Schindelreihen entlang der Dachneigung strecken.
 * - Weiße Flächen: `capSunlitAlbedo` deckelt die Leuchtdichte heller
 *   Albedos, damit Cremeweiß im Sonnenlicht Struktur behält statt
 *   auszubrennen (ACES + helle Sonne). Glas kommt ohne Transmission
 *   aus (Android-Kosten/Sortierung): Reflexion über Umgebung,
 *   Clearcoat und niedrige Roughness, Transparenz über Opazität.
 */
import * as THREE from 'three';
import { getGraphicsCapabilities } from '../core/graphics';
import {
  applyTextureSampling,
  shareTextureSource,
  getProceduralTextureSet,
  resolveProceduralTextureAnisotropy,
  textureFromDecodedImage,
  type PrebakedTextureImages,
  type ProceduralSurfaceKind,
} from './proceduralTextures';

export type BuildingSurfaceKind =
  | 'timber'
  | 'timber-vertical'
  | 'floorboards'
  | 'siding'
  | 'board-batten'
  | 'roof-tile'
  | 'shingle-wood'
  | 'brick'
  | 'stone-flags'
  | 'limewash'
  | 'wallpaper'
  | 'linen'
  | 'twill'
  | 'velvet'
  | 'boucle'
  | 'carpet'
  | 'rug-pattern'
  | 'quilt'
  | 'curtain-sheer'
  | 'ceramic'
  | 'terracotta'
  | 'leather'
  | 'book-cloth'
  | 'rope'
  | 'paper'
  | 'condensation';

export type AnySurfaceKind = BuildingSurfaceKind | ProceduralSurfaceKind;

export interface SurfaceSpec {
  /** Reale Kantenlänge einer Texturkachel in Metern. */
  tileMeters: number;
  /** Texturkantenlänge Desktop in Pixeln (nur eigene Oberflächen). */
  textureSize: number;
  /** Texturkantenlänge Mobil/Software-GL in Pixeln. */
  mobileTextureSize: number;
  normalScale: number;
  /** Mittlere Roughness der Map; Material-Roughness wird darauf normiert. */
  roughAvg: number;
  roughMin: number;
  roughMax: number;
  aoIntensity: number;
  envMapIntensity: number;
  sheen: number;
  sheenRoughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  /** true = Stoff mit erkennbarer Web-/Florstruktur. */
  fabric: boolean;
}

function spec(partial: Partial<SurfaceSpec> & { tileMeters: number }): SurfaceSpec {
  return {
    textureSize: 512,
    mobileTextureSize: 256,
    normalScale: 0.6,
    roughAvg: 0.85,
    roughMin: 0.7,
    roughMax: 0.95,
    aoIntensity: 0.65,
    envMapIntensity: 0.35,
    sheen: 0,
    sheenRoughness: 0.6,
    clearcoat: 0,
    clearcoatRoughness: 0.3,
    fabric: false,
    ...partial,
  };
}

/**
 * Maßstäbe und Materialparameter aller Oberflächen, die Paket C
 * verbaut. `tileMeters` ist die verbindliche Referenz: Eine
 * Stülpschalungs-Kachel (1,2 m) enthält 8 Bretter à 15 cm Deckmaß,
 * eine Tonziegel-Kachel (0,96 m) 4×6 Ziegel à 24×16 cm Deckmaß,
 * Leinen (0,28 m, 64 Fäden) hat ~4,4 mm Fadenabstand — im Spielmaßstab
 * erkennbar, ohne in Moiré zu zerfallen.
 */
export const SURFACE_SPECS: Record<AnySurfaceKind, SurfaceSpec> = {
  // Eigene Oberflächen (Paket C)
  timber: spec({ tileMeters: 0.9, normalScale: 0.6, roughAvg: 0.75, roughMin: 0.6, roughMax: 0.9 }),
  'timber-vertical': spec({ textureSize: 384, mobileTextureSize: 192, tileMeters: 0.9, normalScale: 0.6, roughAvg: 0.75, roughMin: 0.6, roughMax: 0.9 }),
  floorboards: spec({ tileMeters: 1.44, normalScale: 0.65, roughAvg: 0.64, roughMin: 0.46, roughMax: 0.82, envMapIntensity: 0.45 }),
  siding: spec({ tileMeters: 1.2, normalScale: 0.8, roughAvg: 0.81, roughMin: 0.68, roughMax: 0.94 }),
  'board-batten': spec({ tileMeters: 1.0, normalScale: 0.8, roughAvg: 0.82, roughMin: 0.68, roughMax: 0.95 }),
  'roof-tile': spec({ tileMeters: 0.96, normalScale: 0.9, roughAvg: 0.82, roughMin: 0.66, roughMax: 0.96, aoIntensity: 0.8 }),
  'shingle-wood': spec({ tileMeters: 0.9, normalScale: 0.85, roughAvg: 0.86, roughMin: 0.72, roughMax: 0.97, aoIntensity: 0.8 }),
  brick: spec({ tileMeters: 1.05, normalScale: 0.9, roughAvg: 0.9, roughMin: 0.8, roughMax: 0.98, aoIntensity: 0.85 }),
  'stone-flags': spec({ tileMeters: 1.6, normalScale: 0.85, roughAvg: 0.84, roughMin: 0.66, roughMax: 0.96, aoIntensity: 0.8 }),
  limewash: spec({ textureSize: 384, mobileTextureSize: 192, tileMeters: 1.4, normalScale: 0.35, roughAvg: 0.9, roughMin: 0.82, roughMax: 0.97, aoIntensity: 0.45 }),
  wallpaper: spec({ textureSize: 384, mobileTextureSize: 192, tileMeters: 0.9, normalScale: 0.3, roughAvg: 0.9, roughMin: 0.83, roughMax: 0.97, aoIntensity: 0.4 }),
  linen: spec({ tileMeters: 0.28, textureSize: 256, mobileTextureSize: 192, normalScale: 0.55, roughAvg: 0.93, roughMin: 0.86, roughMax: 0.99, aoIntensity: 0.5, sheen: 0.35, fabric: true }),
  twill: spec({ tileMeters: 0.3, textureSize: 256, mobileTextureSize: 192, normalScale: 0.6, roughAvg: 0.92, roughMin: 0.85, roughMax: 0.99, aoIntensity: 0.5, sheen: 0.4, fabric: true }),
  velvet: spec({ tileMeters: 0.35, textureSize: 256, mobileTextureSize: 192, normalScale: 0.3, roughAvg: 0.96, roughMin: 0.9, roughMax: 1, aoIntensity: 0.45, sheen: 0.9, sheenRoughness: 0.55, fabric: true }),
  boucle: spec({ tileMeters: 0.32, textureSize: 256, mobileTextureSize: 192, normalScale: 0.75, roughAvg: 0.94, roughMin: 0.87, roughMax: 1, aoIntensity: 0.6, sheen: 0.5, fabric: true }),
  carpet: spec({ tileMeters: 0.5, textureSize: 256, mobileTextureSize: 192, normalScale: 0.7, roughAvg: 0.95, roughMin: 0.88, roughMax: 1, aoIntensity: 0.65, sheen: 0.3, fabric: true }),
  'rug-pattern': spec({ tileMeters: 2.2, normalScale: 0.65, roughAvg: 0.95, roughMin: 0.88, roughMax: 1, aoIntensity: 0.6, sheen: 0.3, fabric: true }),
  quilt: spec({ tileMeters: 0.72, normalScale: 0.65, roughAvg: 0.93, roughMin: 0.86, roughMax: 0.99, aoIntensity: 0.6, sheen: 0.35, fabric: true }),
  'curtain-sheer': spec({ tileMeters: 0.3, textureSize: 256, mobileTextureSize: 192, normalScale: 0.5, roughAvg: 0.92, roughMin: 0.85, roughMax: 0.99, aoIntensity: 0.45, sheen: 0.6, sheenRoughness: 0.5, fabric: true }),
  ceramic: spec({ textureSize: 256, mobileTextureSize: 192, tileMeters: 0.6, normalScale: 0.45, roughAvg: 0.24, roughMin: 0.12, roughMax: 0.42, aoIntensity: 0.55, envMapIntensity: 0.7, clearcoat: 0.6, clearcoatRoughness: 0.18 }),
  terracotta: spec({ textureSize: 256, mobileTextureSize: 192, tileMeters: 0.5, normalScale: 0.55, roughAvg: 0.87, roughMin: 0.76, roughMax: 0.96, aoIntensity: 0.55 }),
  leather: spec({ tileMeters: 0.4, textureSize: 256, mobileTextureSize: 192, normalScale: 0.6, roughAvg: 0.56, roughMin: 0.42, roughMax: 0.7, aoIntensity: 0.55, envMapIntensity: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.4 }),
  'book-cloth': spec({ tileMeters: 0.18, textureSize: 256, mobileTextureSize: 192, normalScale: 0.5, roughAvg: 0.9, roughMin: 0.83, roughMax: 0.97, aoIntensity: 0.45, sheen: 0.3, fabric: true }),
  rope: spec({ tileMeters: 0.12, textureSize: 256, mobileTextureSize: 192, normalScale: 0.8, roughAvg: 0.92, roughMin: 0.84, roughMax: 0.99, aoIntensity: 0.65, sheen: 0.25, fabric: true }),
  paper: spec({ tileMeters: 0.35, textureSize: 256, mobileTextureSize: 192, normalScale: 0.28, roughAvg: 0.9, roughMin: 0.84, roughMax: 0.97, aoIntensity: 0.35 }),
  condensation: spec({ tileMeters: 0.8, textureSize: 256, mobileTextureSize: 128, normalScale: 0.45, roughAvg: 0.28, roughMin: 0.06, roughMax: 0.55, aoIntensity: 0, envMapIntensity: 1.25 }),
  // Vorhandene Oberflächen (Paket A) mit Maßstab für Paket-C-Bauteile:
  // 'wood' = 5 Planken/Kachel => 1 m Kachel = 20 cm Plankenbreite.
  // Integration: roughMin/roughMax/roughAvg sind die echten Bereiche
  // der Paket-A-Generatoren (Map deckt den vollen Bereich ab, der
  // Material-Skalar wird in materialRoughnessFor darauf normiert).
  wood: spec({ tileMeters: 1.0, normalScale: 0.6, roughAvg: 0.79, roughMin: 0.62, roughMax: 0.96 }),
  shingle: spec({ tileMeters: 1.0, normalScale: 0.75, roughAvg: 0.82, roughMin: 0.66, roughMax: 0.97, aoIntensity: 0.75 }),
  stone: spec({ tileMeters: 1.2, normalScale: 0.8, roughAvg: 0.83, roughMin: 0.68, roughMax: 0.98, aoIntensity: 0.75 }),
  granite: spec({ tileMeters: 1.2, normalScale: 0.8, roughAvg: 0.83, roughMin: 0.68, roughMax: 0.98, aoIntensity: 0.75 }),
  sandstone: spec({ tileMeters: 1.2, normalScale: 0.8, roughAvg: 0.83, roughMin: 0.68, roughMax: 0.98, aoIntensity: 0.75 }),
  slate: spec({ tileMeters: 1.2, normalScale: 0.8, roughAvg: 0.83, roughMin: 0.68, roughMax: 0.98, aoIntensity: 0.75 }),
  limestone: spec({ tileMeters: 1.2, normalScale: 0.8, roughAvg: 0.83, roughMin: 0.68, roughMax: 0.98, aoIntensity: 0.75 }),
  bark: spec({ tileMeters: 1.0, normalScale: 0.8, roughAvg: 0.88, roughMin: 0.78, roughMax: 0.98 }),
  'birch-bark': spec({ tileMeters: 1.0, normalScale: 0.55, roughAvg: 0.75, roughMin: 0.55, roughMax: 0.94 }),
  // Paket A: plaster ist jetzt echter Kalkputz (kein Webmuster mehr).
  plaster: spec({ tileMeters: 1.4, normalScale: 0.4, roughAvg: 0.84, roughMin: 0.72, roughMax: 0.96, aoIntensity: 0.5 }),
  // Neue Paket-A-Kinds (Integration): Kachelmaße aus dem A-Katalog.
  fabric: spec({ tileMeters: 0.6, normalScale: 0.55, roughAvg: 0.88, roughMin: 0.78, roughMax: 0.98, aoIntensity: 0.55, sheen: 0.35, fabric: true }),
  glass: spec({ tileMeters: 1.5, normalScale: 0.2, roughAvg: 0.23, roughMin: 0.04, roughMax: 0.42, aoIntensity: 0, envMapIntensity: 1.1, clearcoat: 0.6, clearcoatRoughness: 0.15 }),
  foliage: spec({ tileMeters: 1.0, normalScale: 0.65, roughAvg: 0.71, roughMin: 0.52, roughMax: 0.9 }),
  fur: spec({ tileMeters: 0.6, normalScale: 0.5, roughAvg: 0.76, roughMin: 0.6, roughMax: 0.92 }),
  meadow: spec({ tileMeters: 2.0, normalScale: 0.65, roughAvg: 0.88, roughMin: 0.78, roughMax: 0.98 }),
  moss: spec({ tileMeters: 0.8, normalScale: 0.65, roughAvg: 0.79, roughMin: 0.58, roughMax: 0.99 }),
  earth: spec({ tileMeters: 1.2, normalScale: 0.75, roughAvg: 0.92, roughMin: 0.84, roughMax: 0.99 }),
  'wet-earth': spec({ tileMeters: 3.2, normalScale: 0.7, roughAvg: 0.6, roughMin: 0.28, roughMax: 0.92, envMapIntensity: 0.55 }),
  'leaf-litter': spec({ tileMeters: 3.4, normalScale: 0.75, roughAvg: 0.9, roughMin: 0.8, roughMax: 0.99 }),
  'dry-grass': spec({ tileMeters: 3.8, normalScale: 0.65, roughAvg: 0.92, roughMin: 0.84, roughMax: 0.99 }),
  sand: spec({ tileMeters: 2.4, normalScale: 0.55, roughAvg: 0.9, roughMin: 0.82, roughMax: 0.99 }),
  'brook-bank': spec({ tileMeters: 2.8, normalScale: 0.7, roughAvg: 0.79, roughMin: 0.6, roughMax: 0.98 }),
  gravel: spec({ tileMeters: 1.2, normalScale: 0.8, roughAvg: 0.83, roughMin: 0.66, roughMax: 0.99 }),
  metal: spec({ tileMeters: 0.6, normalScale: 0.42, roughAvg: 0.43, roughMin: 0.18, roughMax: 0.68, aoIntensity: 0.45, envMapIntensity: 0.9 }),
  'water-normal': spec({ tileMeters: 1.0, normalScale: 0.6, roughAvg: 0.1, roughMin: 0.04, roughMax: 0.16, aoIntensity: 0 }),
};

const BUILDING_KINDS = new Set<string>([
  'timber', 'timber-vertical', 'floorboards', 'siding', 'board-batten',
  'roof-tile', 'shingle-wood', 'brick', 'stone-flags', 'limewash',
  'wallpaper', 'linen', 'twill', 'velvet', 'boucle', 'carpet',
  'rug-pattern', 'quilt', 'curtain-sheer', 'ceramic', 'terracotta',
  'leather', 'book-cloth', 'rope', 'paper', 'condensation',
]);

export function isBuildingSurface(kind: AnySurfaceKind): kind is BuildingSurfaceKind {
  return BUILDING_KINDS.has(kind);
}

/** Alle eigenen Oberflächen (Prebake-Skript, Perf-Pass 5 Paket A). */
export const ALL_BUILDING_SURFACE_KINDS = [
  ...BUILDING_KINDS,
] as BuildingSurfaceKind[];

/**
 * Physical→Standard im Low-End-Tier (Paket A, zweiter Low-End-
 * Pass): Sheen/Clearcoat/Iridescence zwingen den
 * MeshPhysicalMaterial-Shader (eigene Programmvariante, mehr
 * Fragment-Arbeit je Licht) — bei 258–269 Programmen im Export
 * und 4+1 Lichtern auf dem Adreno 610 ist das Fragment-Budget
 * der Engpass. Im Low-Tier werden die drei Features auf 0
 * geklemmt; die vorhandene Verzweigung in BuildingMaterial/
 * PropMaterial fällt dann auf MeshStandardMaterial zurück.
 * Glas/Kristall/Laternenglas bleiben Physical (dort trägt
 * Clearcoat/IOR die Optik, wenige Flächen). High/Medium:
 * Werte unverändert. Keine Aufrufstelle ändert sich.
 */
export interface PhysicalFeatures {
  sheen: number;
  clearcoat: number;
  iridescence: number;
}

export function clampPhysicalFeaturesForTier(
  features: PhysicalFeatures,
  lowTier: boolean,
): PhysicalFeatures {
  if (!lowTier) return features;
  return { sheen: 0, clearcoat: 0, iridescence: 0 };
}

/** Low-End-Geräteklasse (A05s) aus den Capabilities. */
export function isLowEndTier(): boolean {
  return getGraphicsCapabilities().deviceTier === 'low';
}

/** Auflösung je Gerät (Mobil/Software-GL = kleinere Stufe). */
export function resolveBuildingTextureSize(
  kind: BuildingSurfaceKind,
  capabilities: { isMobile: boolean; isSoftwareGl: boolean },
): number {
  const specForKind = SURFACE_SPECS[kind];
  return capabilities.isMobile || capabilities.isSoftwareGl
    ? specForKind.mobileTextureSize
    : specForKind.textureSize;
}

/* ------------------------------------------------------------------ */
/* Maßstab, Wiederholungs-Quantisierung, Albedo-Deckel                 */
/* ------------------------------------------------------------------ */

/**
 * Quantisiert eine Wiederholung auf wenige Stufen. Jede distincte
 * Wiederholung ist ein eigener GPU-Upload desselben Canvas; ohne
 * Quantisierung erzeugte jede Bauteilgröße (Fensterrahmen, Balken …)
 * eine neue Texturkopie. Unter 6 ist die Stufe feiner (0,25), weil
 * der Maßstabsfehler sonst zu groß wäre; darüber genügt 0,5.
 */
export function quantizeRepeat(value: number): number {
  const clamped = THREE.MathUtils.clamp(value, 0.125, 48);
  if (clamped < 0.1875) return 0.125;
  const step = clamped < 6 ? 0.25 : 0.5;
  return Math.max(0.25, Math.round(clamped / step) * step);
}

/** Wiederholungen für eine Bauteilfläche `sizeMeters` = [Breite, Höhe]. */
export function repeatForSize(
  kind: AnySurfaceKind,
  sizeMeters: readonly [number, number],
): [number, number] {
  const tile = SURFACE_SPECS[kind].tileMeters;
  return [
    quantizeRepeat(Math.abs(sizeMeters[0]) / tile),
    quantizeRepeat(Math.abs(sizeMeters[1]) / tile),
  ];
}

/** Relative Leuchtdichte (Rec. 709, sRGB-Werte) einer Hex-Farbe. */
export function relativeLuminance(hex: string): number {
  const c = new THREE.Color(hex);
  // THREE.Color hält sRGB-Hex als lineare Werte; für den Deckel zählt
  // die wahrgenommene Helligkeit, daher zurück in sRGB-Näherung.
  const toSrgb = (v: number) => Math.pow(THREE.MathUtils.clamp(v, 0, 1), 1 / 2.2);
  return 0.2126 * toSrgb(c.r) + 0.7152 * toSrgb(c.g) + 0.0722 * toSrgb(c.b);
}

/**
 * Deckelt helle Albedos (Cremeweiß, helle Vorhänge/Bettwäsche,
 * weißer Anstrich) auf eine Leuchtdichte, bei der Struktur im
 * Sonnenlicht sichtbar bleibt. Farben unterhalb der Schwelle und
 * gesättigte Farben bleiben unverändert; der Farbton bleibt erhalten,
 * weil alle Kanäle gleich skaliert werden.
 */
export const SUNLIT_ALBEDO_MAX_LUMINANCE = 0.8;

export function capSunlitAlbedo(
  hex: string,
  maxLuminance = SUNLIT_ALBEDO_MAX_LUMINANCE,
): string {
  const lum = relativeLuminance(hex);
  if (lum <= maxLuminance) return hex;
  const c = new THREE.Color(hex);
  const scale = Math.pow(maxLuminance / lum, 2.2);
  c.multiplyScalar(scale);
  return `#${c.getHexString(THREE.SRGBColorSpace)}`;
}

/**
 * Welt-UVs für eine Geometrie: UV = Position in der Tangentialebene
 * der jeweiligen Fläche, geteilt durch die Kachelgröße. Damit haben
 * extrudierte Wände/Dächer/Giebel überall denselben realen Maßstab,
 * Ziegelreihen laufen waagerecht zur Traufe und werden entlang der
 * Dachneigung nicht gestreckt (Extrude-Standard-UVs projizieren auf
 * die Shape-Ebene und strecken um 1/cos(Neigung)).
 * Die Geometrie wird bei Bedarf entindiziert (Flächen brauchen eigene
 * UVs); Position/Normale bleiben unverändert — Kollisionen und
 * Platzierungen hängen nicht an UVs.
 */
export function applyWorldUv(
  geometry: THREE.BufferGeometry,
  tileMeters: number,
): THREE.BufferGeometry {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uv = new Float32Array(pos.count * 2);
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const uAxis = new THREE.Vector3();
  const vAxis = new THREE.Vector3();
  for (let f = 0; f + 2 < pos.count; f += 3) {
    a.fromBufferAttribute(pos, f);
    b.fromBufferAttribute(pos, f + 1);
    c.fromBufferAttribute(pos, f + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac);
    if (n.lengthSq() < 1e-12) n.set(0, 1, 0);
    n.normalize();
    if (Math.abs(n.y) > 0.92) {
      uAxis.set(1, 0, 0);
    } else {
      uAxis.crossVectors(n, up).normalize();
    }
    vAxis.crossVectors(uAxis, n).normalize();
    // V muss auf geneigten/senkrechten Flächen nach oben zeigen,
    // sonst stehen Schindel-/Schalungsreihen auf Ost-/Westwänden kopf.
    if (Math.abs(n.y) <= 0.92 && vAxis.y < 0) {
      uAxis.negate();
      vAxis.crossVectors(uAxis, n).normalize();
    }
    for (let k = 0; k < 3; k++) {
      const p = k === 0 ? a : k === 1 ? b : c;
      uv[(f + k) * 2] = p.dot(uAxis) / tileMeters;
      uv[(f + k) * 2 + 1] = p.dot(vAxis) / tileMeters;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

/* ------------------------------------------------------------------ */
/* Glas-Spezifikationen (ohne Transmission, Android-tauglich)          */
/* ------------------------------------------------------------------ */

export interface GlassSpec {
  color: string;
  opacity: number;
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  envMapIntensity: number;
  specularIntensity: number;
  ior: number;
  depthWrite: false;
  side: 'front' | 'double';
  /** Kondenswasser-Maps (nur Gewächshaus). */
  condensation: boolean;
}

/**
 * Glas ist hier bewusst kein Transmissions-Material: Transmission
 * erzwingt einen zusätzlichen Render-Pass der Szene und sortiert auf
 * Mobilgeräten schlecht. Reflexion kommt aus der Szenen-Umgebung
 * (envMapIntensity + Clearcoat), Durchsicht aus Opazität; die
 * Opazität ist so gewählt, dass Innenräume/Vorhänge dahinter lesbar
 * bleiben, die Scheibe aber als Fläche erkennbar ist.
 */
export const GLASS_SPECS = {
  window: {
    color: '#c9ded8', opacity: 0.38, roughness: 0.06, clearcoat: 1,
    clearcoatRoughness: 0.06, envMapIntensity: 1.45, specularIntensity: 1,
    ior: 1.5, depthWrite: false, side: 'front', condensation: false,
  },
  door: {
    color: '#c9ded8', opacity: 0.42, roughness: 0.07, clearcoat: 1,
    clearcoatRoughness: 0.07, envMapIntensity: 1.4, specularIntensity: 1,
    ior: 1.5, depthWrite: false, side: 'front', condensation: false,
  },
  greenhouse: {
    color: '#d3eadf', opacity: 0.16, roughness: 0.1, clearcoat: 0.7,
    clearcoatRoughness: 0.12, envMapIntensity: 1.3, specularIntensity: 1,
    ior: 1.5, depthWrite: false, side: 'double', condensation: true,
  },
  greenhouseSoftware: {
    color: '#d3eadf', opacity: 0.23, roughness: 0.14, clearcoat: 0.5,
    clearcoatRoughness: 0.16, envMapIntensity: 1.05, specularIntensity: 0.9,
    ior: 1.5, depthWrite: false, side: 'double', condensation: true,
  },
  gableWarm: {
    color: '#e8d9b8', opacity: 0.62, roughness: 0.09, clearcoat: 1,
    clearcoatRoughness: 0.08, envMapIntensity: 1.2, specularIntensity: 1,
    ior: 1.5, depthWrite: false, side: 'front', condensation: false,
  },
  picture: {
    color: '#dfe9e4', opacity: 0.14, roughness: 0.05, clearcoat: 1,
    clearcoatRoughness: 0.05, envMapIntensity: 1.5, specularIntensity: 1,
    ior: 1.5, depthWrite: false, side: 'front', condensation: false,
  },
} as const satisfies Record<string, GlassSpec>;

export type GlassVariant = keyof typeof GLASS_SPECS;

/* ------------------------------------------------------------------ */
/* Prozedurale Oberflächen-Puffer (rein, in Node testbar)              */
/* ------------------------------------------------------------------ */

export interface BuildingSurfaceBuffers {
  size: number;
  height: Float32Array;
  /** Roughness-Faktor in [0,1], wird auf [roughMin, roughMax] abgebildet. */
  rough: Float32Array;
  ao: Float32Array;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  normalStrength: number;
}

function hash01(x: number, y: number, seed: number): number {
  let h = (seed ^ Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const clamp01 = (v: number) => THREE.MathUtils.clamp(v, 0, 1);
const lerp = THREE.MathUtils.lerp;

/**
 * Periodisches Value-Noise: nahtlos kachelbar, anisotrop möglich.
 * Die Gitterwerte werden je (Seed, Frequenz) einmalig in ein Array
 * gelegt statt pro Pixel vier Hashes zu rechnen — sonst kostete eine
 * 256²-Textur mit mehreren Noise-Oktaven auf Android spürbare
 * Hundertstel Sekunden beim ersten Betreten einer Area.
 */
const LATTICE_CACHE = new Map<number, Float32Array>();

function latticeFor(freqX: number, freqY: number, seed: number): Float32Array {
  const key = seed * 1000000 + freqX * 1000 + freqY;
  let lattice = LATTICE_CACHE.get(key);
  if (!lattice) {
    if (LATTICE_CACHE.size > 160) LATTICE_CACHE.clear();
    lattice = new Float32Array(freqX * freqY);
    for (let y = 0; y < freqY; y++) {
      for (let x = 0; x < freqX; x++) {
        lattice[y * freqX + x] = hash01(x, y, seed);
      }
    }
    LATTICE_CACHE.set(key, lattice);
  }
  return lattice;
}

function valueNoise(
  u: number,
  v: number,
  freqX: number,
  freqY: number,
  seed: number,
): number {
  const lattice = latticeFor(freqX, freqY, seed);
  const x = u * freqX;
  const y = v * freqY;
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smooth(x - xi);
  const yf = smooth(y - yi);
  const x0 = ((xi % freqX) + freqX) % freqX;
  const y0 = ((yi % freqY) + freqY) % freqY;
  const x1 = (x0 + 1) % freqX;
  const y1 = (y0 + 1) % freqY;
  const a = lattice[y0 * freqX + x0];
  const b = lattice[y0 * freqX + x1];
  const c = lattice[y1 * freqX + x0];
  const d = lattice[y1 * freqX + x1];
  return lerp(lerp(a, b, xf), lerp(c, d, xf), yf);
}

function fbm(u: number, v: number, freq: number, seed: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.55;
  let f = freq;
  for (let o = 0; o < octaves; o++) {
    sum += valueNoise(u, v, f, f, seed + o * 101) * amp;
    amp *= 0.5;
    f *= 2;
  }
  return clamp01(sum / 1.03);
}

interface BufferBuilder {
  size: number;
  height: Float32Array;
  rough: Float32Array;
  r: Float32Array;
  g: Float32Array;
  b: Float32Array;
  set: (
    i: number,
    shade: number,
    height: number,
    rough: number,
    warm?: number,
    cool?: number,
  ) => void;
}

function makeBuilder(size: number): BufferBuilder {
  const len = size * size;
  const height = new Float32Array(len);
  const rough = new Float32Array(len);
  const r = new Float32Array(len);
  const g = new Float32Array(len);
  const b = new Float32Array(len);
  return {
    size,
    height,
    rough,
    r,
    g,
    b,
    set(i, shade, h, ro, warm = 0, cool = 0) {
      height[i] = clamp01(h);
      rough[i] = clamp01(ro);
      r[i] = clamp01(shade * (1 + warm));
      g[i] = clamp01(shade * (1 + warm * 0.35 - cool * 0.3));
      b[i] = clamp01(shade * (1 - warm * 0.7 + cool));
    },
  };
}

/**
 * Cavity-AO aus der Height-Map (wrap-around, also kachelbar).
 * Radius in UV-Einheiten konstant (3 Texel bei Referenzgröße),
 * damit die Kavitätsskala nicht mit der Auflösung schrumpft.
 */
function computeAo(
  height: Float32Array,
  size: number,
  strength: number,
  referenceSize: number,
): Float32Array {
  const ao = new Float32Array(size * size).fill(1);
  if (strength <= 0) return ao;
  const radius = Math.max(1, Math.round((3 * size) / referenceSize));
  const tmp = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        sum += height[y * size + (((x + k) % size) + size) % size];
      }
      tmp[y * size + x] = sum / (2 * radius + 1);
    }
  }
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        sum += tmp[((((y + k) % size) + size) % size) * size + x];
      }
      const i = y * size + x;
      const cavity = Math.max(0, sum / (2 * radius + 1) - height[i]);
      const depth = 1 - height[i];
      ao[i] = THREE.MathUtils.clamp(
        1 - strength * (cavity * 3.2 + depth * depth * 0.3),
        0.42,
        1,
      );
    }
  }
  return ao;
}

/**
 * Holzmaserung entlang U. `across` ist die Koordinate quer zur
 * Maserung (0..1 über die Kachel), `along` längs. Spätholzlinien,
 * Porenstriche und Markstrahlen statt gleichmäßiger Wellen.
 */
function woodGrain(
  along: number,
  across: number,
  seed: number,
  ringFreq: number,
): { shade: number; height: number; rough: number } {
  const warp = fbm(along, across, 4, seed, 3) - 0.5;
  const phase = across * ringFreq + warp * 0.34 + Math.sin(along * Math.PI * 2) * 0.06;
  const ring = 0.5 + 0.5 * Math.sin(phase * Math.PI * 2);
  const latewood = Math.pow(ring, 6); // schmale dunkle Spätholzlinie
  const earlywood = Math.pow(1 - ring, 2);
  const pores = valueNoise(along, across, 3, 96, seed + 7);
  const poreLine = pores > 0.82 ? (pores - 0.82) * 2.4 : 0;
  const ray = valueNoise(along, across, 48, 6, seed + 13);
  const rayFleck = ray > 0.86 ? (ray - 0.86) * 1.1 : 0;
  const fibre = valueNoise(along, across, 8, 160, seed + 19);
  const shade =
    0.93 - latewood * 0.16 + earlywood * 0.06 - poreLine * 0.14 + rayFleck * 0.07 +
    (fibre - 0.5) * 0.09;
  const height = 0.58 - latewood * 0.26 - poreLine * 0.22 + (fibre - 0.5) * 0.14;
  const rough = 0.55 + latewood * 0.3 + poreLine * 0.2;
  return { shade, height, rough };
}

function knotField(
  u: number,
  v: number,
  knots: ReadonlyArray<{ x: number; y: number; r: number }>,
  stretchU: number,
): { shade: number; height: number } {
  let shade = 1;
  let height = 0;
  for (const knot of knots) {
    let dx = Math.abs(u - knot.x);
    let dy = Math.abs(v - knot.y);
    if (dx > 0.5) dx = 1 - dx;
    if (dy > 0.5) dy = 1 - dy;
    const dist = Math.hypot(dx / stretchU, dy);
    if (dist < knot.r * 2.6) {
      const fall = Math.exp(-dist / knot.r);
      shade *= 1 - fall * 0.26;
      height += Math.sin(dist * 170) * 0.03 * fall - fall * 0.05;
    }
  }
  return { shade, height };
}

const TIMBER_KNOTS = [
  { x: 0.24, y: 0.31, r: 0.032 },
  { x: 0.71, y: 0.78, r: 0.026 },
] as const;

function generateTimber(size: number, vertical: boolean): BufferBuilder {
  const out = makeBuilder(size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      // Maserung längs U (timber) bzw. längs V (timber-vertical).
      const along = vertical ? v : u;
      const across = vertical ? u : v;
      const grain = woodGrain(along, across, 5101, 10);
      const knot = knotField(u, v, TIMBER_KNOTS, vertical ? 0.55 : 1.8);
      const age = fbm(u, v, 3, 5209, 3);
      const shade = grain.shade * knot.shade * (0.95 + age * 0.09);
      out.set(i, shade, grain.height + knot.height, grain.rough, 0.035, 0);
    }
  }
  return out;
}

function generateFloorboards(size: number): BufferBuilder {
  const out = makeBuilder(size);
  const boards = 8;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const board = Math.floor(v * boards);
    const local = (v * boards) % 1;
    const seamDist = Math.min(local, 1 - local);
    const seam = seamDist < 0.035 ? 1 - seamDist / 0.035 : 0;
    const boardTint = 0.9 + hash01(board, 3, 6101) * 0.16;
    const jointU = hash01(board, 7, 6203);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      const grain = woodGrain(u, (board + local * 0.85) / boards, 6301 + board * 17, 30);
      // Stoßfuge je Diele, versetzt; Laufzone in Dielenmitte glatter/heller.
      let du = Math.abs(u - jointU);
      if (du > 0.5) du = 1 - du;
      const joint = du < 0.006 ? 1 - du / 0.006 : 0;
      const worn = Math.exp(-Math.pow((local - 0.5) / 0.3, 2));
      const shade =
        grain.shade * boardTint * (1 - seam * 0.34) * (1 - joint * 0.28) *
        (0.97 + worn * 0.05);
      const height = grain.height - seam * 0.4 - joint * 0.3;
      const rough = grain.rough * (1 - worn * 0.35) + seam * 0.25;
      out.set(i, shade, height, rough, 0.04, 0);
    }
  }
  return out;
}

function generateSiding(size: number): BufferBuilder {
  const out = makeBuilder(size);
  const boards = 8;
  for (let y = 0; y < size; y++) {
    const v = (size - 1 - y) / size; // flipY: Zeile 0 ist oben (v=1)
    const board = Math.floor(v * boards);
    const local = (v * boards) % 1; // 0 = Unterkante (sichtbar, dick)
    const boardTint = 0.93 + hash01(board, 11, 7101) * 0.11;
    // Profil: Unterkante steht vor, Fläche läuft nach oben zurück;
    // Schattenfuge direkt unter der Kante des darüberliegenden Bretts.
    const profile = 0.86 - local * 0.46;
    const shadowGap = local > 0.9 ? (local - 0.9) / 0.1 : 0;
    const edgeWear = local < 0.07 ? 1 - local / 0.07 : 0;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      const grain = woodGrain(u, v, 7207, 30);
      // Gestrichenes Holz: Maserung nur angedeutet, Abplatzungen zeigen
      // rohes Holz (wärmer, rauer), Wetterspuren laufen senkrecht.
      const peelField = fbm(u, v, 9, 7307, 3);
      const peel = peelField > 0.78 ? Math.min(1, (peelField - 0.78) * 4) : 0;
      const streak = valueNoise(u, v, 64, 3, 7411);
      const shade =
        (0.96 + (grain.shade - 0.93) * 0.45) * boardTint *
        (1 - shadowGap * 0.55) * (1 + edgeWear * 0.05) *
        (1 - peel * 0.1) * (0.97 + streak * 0.05);
      const height = profile + (grain.height - 0.58) * 0.25 - shadowGap * 0.35 - peel * 0.06;
      const rough = 0.5 + peel * 0.4 + shadowGap * 0.3;
      out.set(i, shade, height, rough, peel * 0.09, 0);
    }
  }
  return out;
}

function generateBoardBatten(size: number): BufferBuilder {
  const out = makeBuilder(size);
  const boards = 5;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      const pos = u * boards;
      const board = Math.floor(pos);
      const local = pos % 1;
      // Leiste über jeder Fuge (local nahe 0), Brettfläche daneben.
      const battenDist = Math.min(local, 1 - local);
      const batten = battenDist < 0.11 ? 1 : 0;
      const battenEdge = battenDist < 0.14 && battenDist >= 0.11 ? 1 : 0;
      const boardTint = 0.92 + hash01(board, 5, 8101) * 0.13;
      const grain = woodGrain(v, u, 8209, 34);
      const weather = fbm(u, v, 5, 8303, 3);
      const shade =
        (0.95 + (grain.shade - 0.93) * 0.85) * boardTint * (batten ? 1.03 : 1) *
        (1 - battenEdge * 0.3) * (0.94 + weather * 0.1);
      const height = (batten ? 0.82 : 0.52) + (grain.height - 0.58) * 0.5 - battenEdge * 0.25;
      out.set(i, shade, height, grain.rough + battenEdge * 0.2, 0.02, weather > 0.72 ? 0.04 : 0);
    }
  }
  return out;
}

function generateRoofTile(size: number): BufferBuilder {
  const out = makeBuilder(size);
  const rows = 6;
  const cols = 4;
  for (let y = 0; y < size; y++) {
    const v = (size - 1 - y) / size; // flipY: Zeile 0 ist oben (v=1)
    const row = Math.floor(v * rows);
    const rowLocal = (v * rows) % 1; // 0 = Unterkante des Ziegels
    const stagger = (row % 2) * 0.5;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      const colPos = u * cols + stagger;
      const col = Math.floor(colPos);
      const colLocal = colPos % 1;
      const tileTint = 0.88 + hash01(col % cols, row, 9101) * 0.2;
      // Zwei Längsrillen (Wasserführung) + gewölbte Ziegelmitte.
      const rib = Math.sin(colLocal * Math.PI * 4) * 0.5 + 0.5;
      const crown = Math.sin(colLocal * Math.PI);
      const sideGap = Math.min(colLocal, 1 - colLocal);
      const sideShadow = sideGap < 0.045 ? 1 - sideGap / 0.045 : 0;
      // Überlappung: Schatten unter der Unterkante, Kante selbst hell.
      const overlapShadow = rowLocal > 0.82 ? (rowLocal - 0.82) / 0.18 : 0;
      const lip = rowLocal < 0.07 ? 1 - rowLocal / 0.07 : 0;
      const granule = valueNoise(u, v, 128, 128, 9209);
      const mossField = fbm(u, v, 7, 9311, 3);
      const moss = mossField > 0.74 ? Math.min(1, (mossField - 0.74) * 3.2) : 0;
      const shade =
        tileTint * (0.84 + rib * 0.14 + crown * 0.1) *
        (1 - sideShadow * 0.2) * (1 - overlapShadow * 0.52) *
        (1 + lip * 0.09) * (0.95 + granule * 0.09) * (1 - moss * 0.16);
      const height =
        0.42 + crown * 0.3 + rib * 0.1 + rowLocal * 0.12 -
        sideShadow * 0.3 - overlapShadow * 0.35;
      const rough = 0.55 + granule * 0.3 + moss * 0.35;
      out.set(i, shade, height, rough, 0.05 - moss * 0.12, moss * 0.02);
    }
  }
  return out;
}

function generateShingleWood(size: number): BufferBuilder {
  const out = makeBuilder(size);
  const rows = 6;
  const cols = 5;
  for (let y = 0; y < size; y++) {
    const v = (size - 1 - y) / size; // flipY: Zeile 0 ist oben (v=1)
    const row = Math.floor(v * rows);
    const rowLocal = (v * rows) % 1;
    const stagger = (row % 2) * 0.5;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      const colPos = u * cols + stagger;
      const col = Math.floor(colPos);
      const colLocal = colPos % 1;
      // Verwitterung: jede Schindel silbrig-braun anders.
      const weathered = hash01(col % cols, row, 10101);
      const tint = 0.86 + weathered * 0.22;
      const grain = woodGrain(v, (col + colLocal) / cols, 10211, 60);
      const sideGap = Math.min(colLocal, 1 - colLocal);
      const sideShadow = sideGap < 0.05 ? 1 - sideGap / 0.05 : 0;
      const overlapShadow = rowLocal > 0.82 ? (rowLocal - 0.82) / 0.18 : 0;
      const split = valueNoise(u, v, 90, 4, 10313);
      const splitLine = split > 0.9 ? (split - 0.9) * 5 : 0;
      const mossField = fbm(u, v, 8, 10427, 3);
      const moss = mossField > 0.76 ? Math.min(1, (mossField - 0.76) * 3) : 0;
      const shade =
        (0.94 + (grain.shade - 0.93) * 0.8) * tint * (1 - sideShadow * 0.3) *
        (1 - overlapShadow * 0.52) * (1 - splitLine * 0.25) * (1 - moss * 0.15);
      const height =
        0.4 + rowLocal * 0.18 + (grain.height - 0.58) * 0.6 -
        sideShadow * 0.3 - overlapShadow * 0.35;
      out.set(i, shade, height, 0.7 + moss * 0.3, 0.02 - weathered * 0.05, weathered * 0.045);
    }
  }
  return out;
}

function generateBrick(size: number): BufferBuilder {
  const out = makeBuilder(size);
  const rows = 12;
  const cols = 4;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = Math.floor(v * rows);
    const rowLocal = (v * rows) % 1;
    const stagger = (row % 2) * 0.5;
    const mortarY = Math.min(rowLocal, 1 - rowLocal) < 0.09;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      const colPos = u * cols + stagger;
      const col = Math.floor(colPos);
      const colLocal = colPos % 1;
      const mortarX = Math.min(colLocal, 1 - colLocal) < 0.028;
      const grain = valueNoise(u, v, 96, 96, 11101);
      const pits = valueNoise(u, v, 48, 48, 11213);
      if (mortarX || mortarY) {
        // Kalkmörtel: hell, sandig, zurückliegend.
        const shade = 1.02 * (0.86 + grain * 0.2);
        out.set(i, shade, 0.3 + grain * 0.08, 0.95, 0.01, 0);
      } else {
        const burnt = hash01(col % cols, row, 11317);
        const tint = burnt > 0.9 ? 0.8 : 0.9 + burnt * 0.18;
        const efflorescence = fbm(u, v, 6, 11423, 3);
        const salt = efflorescence > 0.8 ? (efflorescence - 0.8) * 1.6 : 0;
        const shade = tint * (0.88 + grain * 0.2 - (pits > 0.85 ? 0.12 : 0)) * (1 + salt * 0.12);
        out.set(i, shade, 0.62 + grain * 0.16 - (pits > 0.85 ? 0.14 : 0), 0.82 + grain * 0.15, 0.06 - salt * 0.05, salt * 0.02);
      }
    }
  }
  return out;
}

function generateStoneFlags(size: number): BufferBuilder {
  const out = makeBuilder(size);
  const cells = 3;
  const pts: Array<{ x: number; y: number; tint: number }> = [];
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      pts.push({
        x: (cx + 0.28 + hash01(cx, cy, 12101) * 0.44) / cells,
        y: (cy + 0.28 + hash01(cx, cy, 12211) * 0.44) / cells,
        tint: 0.88 + hash01(cx, cy, 12313) * 0.2,
      });
    }
  }
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      let d1 = 9;
      let d2 = 9;
      let tint = 1;
      for (const p of pts) {
        let dx = Math.abs(u - p.x);
        let dy = Math.abs(v - p.y);
        if (dx > 0.5) dx = 1 - dx;
        if (dy > 0.5) dy = 1 - dy;
        const d = Math.hypot(dx, dy);
        if (d < d1) { d2 = d1; d1 = d; tint = p.tint; }
        else if (d < d2) { d2 = d; }
      }
      const joint = smooth(THREE.MathUtils.clamp((d2 - d1 - 0.012) / 0.03, 0, 1));
      const grain = fbm(u, v, 18, 12421, 4);
      const worn = Math.max(0, 1 - d1 * 3.2);
      const shade = lerp(0.58, tint * (0.85 + grain * 0.24), joint) * (0.96 + worn * 0.06);
      const height = lerp(0.28, 0.6 + grain * 0.2, joint);
      const rough = lerp(0.97, 0.72 - worn * 0.18 + grain * 0.2, joint);
      out.set(i, shade, height, rough, 0.015, 0.01);
    }
  }
  return out;
}

function generateLimewash(size: number, wallpaper: boolean): BufferBuilder {
  const out = makeBuilder(size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      // Kellenbögen + feines Korn + warme/kühle Wolken (Kalkfarbe).
      const warp = fbm(u, v, 4, 13101, 3);
      const trowel = Math.sin((u * 3 + v * 5 + warp * 2.2) * Math.PI * 2) * 0.5 + 0.5;
      const grain = valueNoise(u, v, 160, 160, 13211);
      const cloud = fbm(u, v, 3, 13313, 3);
      let shade = (0.94 + trowel * 0.05 + (grain - 0.5) * 0.07) * (0.96 + cloud * 0.08);
      let height = 0.52 + trowel * 0.1 + (grain - 0.5) * 0.14;
      if (wallpaper) {
        // Dezentes Rauten-Trellis mit Punktmotiv, Kontrast bewusst
        // niedrig, damit Themenfarben lesbar bleiben.
        const du = Math.abs(((u * 6 + v * 6) % 1) - 0.5);
        const dv = Math.abs(((u * 6 - v * 6 + 1) % 1) - 0.5);
        const line = Math.min(du, dv);
        const trellis = line < 0.045 ? 1 - line / 0.045 : 0;
        const dotU = Math.abs(((u * 6) % 1) - 0.5);
        const dotV = Math.abs(((v * 6) % 1) - 0.5);
        const dot = Math.hypot(dotU, dotV) < 0.09 ? 1 : 0;
        shade *= 1 - trellis * 0.2 - dot * 0.14;
        height += trellis * 0.05 + dot * 0.04;
      }
      out.set(i, shade, height, 0.55 + grain * 0.3, cloud > 0.6 ? 0.015 : 0, cloud < 0.4 ? 0.012 : 0);
    }
  }
  return out;
}

/** Webstruktur: Fadenprofile mit Über-/Unterbindung je Bindungsart. */
function weaveField(
  u: number,
  v: number,
  threads: number,
  kind: 'plain' | 'twill' | 'sheer' | 'book',
  seed: number,
): { shade: number; height: number; rough: number } {
  const tu = u * threads;
  const tv = v * threads;
  const iu = Math.floor(tu);
  const iv = Math.floor(tv);
  const fu = tu - iu;
  const fv = tv - iv;
  // Gerundetes Fadenprofil (Krone in der Mitte, Tal an den Rändern).
  const warpProfile = Math.sin(fu * Math.PI);
  const weftProfile = Math.sin(fv * Math.PI);
  let warpOnTop: boolean;
  if (kind === 'twill') {
    warpOnTop = (((iu - iv) % 4) + 4) % 4 < 2;
  } else {
    warpOnTop = (iu + iv) % 2 === 0;
  }
  const crown = warpOnTop ? warpProfile : weftProfile;
  const valley = warpOnTop ? weftProfile : warpProfile;
  // Dickstellen (Slubs) und Faserrauschen entlang der Fäden.
  const slub = hash01(kind === 'sheer' ? iu : iv, 1, seed);
  const slubBoost = slub > 0.9 ? (slub - 0.9) * 1.4 : 0;
  const fibre = valueNoise(u, v, threads * 2, threads * 2, seed + 3);
  const shade =
    0.85 + crown * 0.17 - (1 - valley) * 0.08 + slubBoost * 0.06 +
    (fibre - 0.5) * 0.07;
  const height = 0.34 + crown * 0.5 + slubBoost * 0.12 + (fibre - 0.5) * 0.1;
  const rough = 0.72 + (1 - crown) * 0.22;
  return { shade, height, rough };
}

const BOUCLE_OFFSETS = new Float32Array(22 * 22);
const BOUCLE_OFFSETS_Y = new Float32Array(22 * 22);
for (let y = 0; y < 22; y++) {
  for (let x = 0; x < 22; x++) {
    BOUCLE_OFFSETS[y * 22 + x] = hash01(x, y, 16101);
    BOUCLE_OFFSETS_Y[y * 22 + x] = hash01(x, y, 16211);
  }
}

function generateFabric(
  size: number,
  kind: BuildingSurfaceKind,
): BufferBuilder {
  const out = makeBuilder(size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      if (kind === 'linen' || kind === 'twill' || kind === 'curtain-sheer' || kind === 'book-cloth') {
        const threads = kind === 'curtain-sheer' ? 96 : kind === 'book-cloth' ? 80 : 64;
        const weaveKind =
          kind === 'twill' ? 'twill' : kind === 'curtain-sheer' ? 'sheer' : kind === 'book-cloth' ? 'book' : 'plain';
        const w = weaveField(u, v, threads, weaveKind, 14101);
        // Leichte Farbwolken (Naturfaser), bei Voile senkrechte Streifen.
        const cloud = fbm(u, v, 4, 14211, 3);
        const stripe = kind === 'curtain-sheer'
          ? Math.sin(u * Math.PI * 24) * 0.02
          : 0;
        out.set(i, w.shade * (0.96 + cloud * 0.07) + stripe, w.height, w.rough, 0.012, 0);
      } else if (kind === 'velvet') {
        // Flor: Strichrichtung in Wolken, kein sichtbares Gewebe.
        const nap = fbm(u, v, 5, 15101, 4);
        const fibre = valueNoise(u, v, 180, 60, 15211);
        const shade = 0.88 + nap * 0.16 + (fibre - 0.5) * 0.07;
        out.set(i, shade, 0.5 + nap * 0.22 + (fibre - 0.5) * 0.1, 0.85 + (1 - nap) * 0.15, 0.01, 0);
      } else if (kind === 'boucle') {
        // Garnschlingen: Ringe um versetzte Rasterpunkte.
        const cells = 15;
        const cu = u * cells;
        const cv = v * cells;
        const iu = Math.floor(cu);
        const iv = Math.floor(cv);
        let best = 9;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const gx = iu + dx;
            const gy = iv + dy;
            const px = gx + BOUCLE_OFFSETS[(((gy % cells) + cells) % cells) * cells + (((gx % cells) + cells) % cells)] * 0.5 + 0.25;
            const py = gy + BOUCLE_OFFSETS_Y[(((gy % cells) + cells) % cells) * cells + (((gx % cells) + cells) % cells)] * 0.5 + 0.25;
            const d = Math.hypot(cu - px, cv - py);
            if (d < best) best = d;
          }
        }
        const loop = Math.exp(-Math.pow((best - 0.3) / 0.16, 2));
        const fibre = valueNoise(u, v, 140, 140, 16313);
        const shade = 0.83 + loop * 0.19 + (fibre - 0.5) * 0.08;
        out.set(i, shade, 0.3 + loop * 0.55, 0.8 + (1 - loop) * 0.18, 0.015, 0);
      } else if (kind === 'carpet') {
        // Schlingenflor: versetzte Büschel mit Richtungsglanz.
        const cells = 30;
        const cu = u * cells + (Math.floor(v * cells) % 2) * 0.5;
        const cv = v * cells;
        const fu = cu - Math.floor(cu) - 0.5;
        const fv = cv - Math.floor(cv) - 0.5;
        const tuft = Math.max(0, 1 - Math.hypot(fu, fv * 1.25) * 2.1);
        const tuftTint = 0.9 + hash01(Math.floor(cu) % cells, Math.floor(cv) % cells, 17101) * 0.16;
        const fibre = valueNoise(u, v, 160, 160, 17211);
        const shade = (0.74 + tuft * 0.28) * tuftTint + (fibre - 0.5) * 0.08;
        out.set(i, shade, 0.28 + tuft * 0.6, 0.82 + (1 - tuft) * 0.16, 0.02, 0);
      } else if (kind === 'rug-pattern') {
        // Gewebter Teppich: Bordüre, Rautenfeld, Mittelmedaillon.
        // Multiplikatoren relativ zur Themenfarbe (dunkler/heller).
        const edge = Math.min(u, 1 - u, v, 1 - v);
        const weave = weaveField(u, v, 72, 'plain', 18101);
        let pattern: number;
        if (edge < 0.045) pattern = 0.6;
        else if (edge < 0.07) pattern = 1.02;
        else if (edge < 0.13) {
          const along = edge === u || edge === 1 - u ? v : u;
          const diamond = Math.abs(((along * 14) % 1) - 0.5) + Math.abs((edge - 0.1) / 0.03);
          pattern = diamond < 0.42 ? 1.0 : 0.68;
        } else if (edge < 0.155) pattern = 1.02;
        else {
          const du = Math.abs(((u * 5 + v * 5) % 1) - 0.5);
          const dv = Math.abs(((u * 5 - v * 5 + 1) % 1) - 0.5);
          const lattice = Math.min(du, dv) < 0.06 ? 0.74 : 0.92;
          const medallion = Math.abs(u - 0.5) + Math.abs(v - 0.5);
          pattern = medallion < 0.16 ? 0.7 : medallion < 0.2 ? 1.02 : lattice;
        }
        const shade = pattern * (0.92 + (weave.shade - 0.9) * 0.8);
        out.set(i, shade, 0.35 + weave.height * 0.45, weave.rough, 0.015, 0);
      } else if (kind === 'quilt') {
        // Gesteppte Quadrate: aufgepolstert, Nahtstiche an den Fugen.
        const squares = 4;
        const su = u * squares;
        const sv = v * squares;
        const iu = Math.floor(su);
        const iv = Math.floor(sv);
        const fu = su - iu;
        const fv = sv - iv;
        const puff = Math.sin(fu * Math.PI) * Math.sin(fv * Math.PI);
        const seamDist = Math.min(fu, 1 - fu, fv, 1 - fv);
        const seam = seamDist < 0.045 ? 1 - seamDist / 0.045 : 0;
        const stitchPhase = seamDist === Math.min(fu, 1 - fu) ? fv : fu;
        const stitch = seam > 0 && (stitchPhase * 14) % 1 < 0.45 ? 1 : 0;
        const squareTint = 0.95 + hash01(iu, iv, 19101) * 0.09;
        const weave = weaveField(u, v, 64, 'plain', 19211);
        const shade =
          squareTint * (0.9 + puff * 0.1) * (0.95 + (weave.shade - 0.9) * 0.7) *
          (1 - seam * 0.14) * (1 - stitch * 0.22);
        const height = 0.24 + puff * 0.62 - seam * 0.2 + weave.height * 0.08;
        out.set(i, shade, height, weave.rough, 0.012, 0);
      }
    }
  }
  return out;
}

function generateCeramic(size: number): BufferBuilder {
  const out = makeBuilder(size);
  const tiles = 4;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const tv = v * tiles;
    const iv = Math.floor(tv);
    const fv = tv - iv;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      const tu = u * tiles;
      const iu = Math.floor(tu);
      const fu = tu - iu;
      const groutDist = Math.min(fu, 1 - fu, fv, 1 - fv);
      const grain = valueNoise(u, v, 128, 128, 20101);
      if (groutDist < 0.035) {
        out.set(i, 0.82 + grain * 0.16, 0.34, 0.95, 0.01, 0);
      } else {
        const tileTint = 0.97 + hash01(iu, iv, 20211) * 0.05;
        // Glasur: Orangenhaut + feine Krakelee-Linien, Kantenfase hell.
        const crackle = valueNoise(u, v, 22, 22, 20313);
        const crack = Math.abs(crackle - 0.5) < 0.012 ? 1 : 0;
        const bevel = groutDist < 0.09 ? (0.09 - groutDist) / 0.09 : 0;
        const shade = tileTint * (0.97 + (grain - 0.5) * 0.06) * (1 - crack * 0.12) * (1 + bevel * 0.04);
        out.set(i, shade, 0.66 + bevel * 0.1 + (grain - 0.5) * 0.06, 0.16 + grain * 0.22 + crack * 0.3, 0, 0.012);
      }
    }
  }
  return out;
}

function generateTerracotta(size: number): BufferBuilder {
  const out = makeBuilder(size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    // Drehringe der Töpferscheibe (waagerecht).
    const ring = Math.sin(v * Math.PI * 36 + fbm(0.5, v, 4, 21101, 2) * 2) * 0.5 + 0.5;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      const grain = valueNoise(u, v, 140, 140, 21211);
      const cloud = fbm(u, v, 4, 21313, 3);
      const salt = cloud > 0.78 ? (cloud - 0.78) * 1.8 : 0;
      const shade = (0.9 + ring * 0.06 + (grain - 0.5) * 0.11) * (0.9 + cloud * 0.16) * (1 + salt * 0.1);
      out.set(i, shade, 0.52 + ring * 0.14 + (grain - 0.5) * 0.12, 0.62 + grain * 0.3, 0.05 - salt * 0.04, salt * 0.02);
    }
  }
  return out;
}

function generateLeather(size: number): BufferBuilder {
  const out = makeBuilder(size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      const cells = fbm(u, v, 38, 22101, 3);
      const creaseNoise = fbm(u, v, 7, 22211, 4);
      const crease = Math.pow(1 - Math.abs(creaseNoise * 2 - 1), 8);
      const pores = valueNoise(u, v, 160, 160, 22313);
      const shade = 0.89 + cells * 0.14 - crease * 0.15 + (pores - 0.5) * 0.08;
      const height = 0.5 + cells * 0.2 - crease * 0.22;
      const rough = 0.42 + cells * 0.3 + crease * 0.2;
      out.set(i, shade, height, rough, 0.03, 0);
    }
  }
  return out;
}

function generateRope(size: number): BufferBuilder {
  const out = makeBuilder(size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      // Drei gedrehte Stränge: diagonale Bänder mit Schattenfuge.
      const phase = (u * 3 + v * 6) % 1;
      const strand = Math.sin(phase * Math.PI);
      const groove = phase < 0.08 || phase > 0.92 ? 1 : 0;
      const fibre = valueNoise(u, v, 24, 120, 23101);
      const shade = (0.82 + strand * 0.2) * (1 - groove * 0.3) * (0.94 + fibre * 0.1);
      out.set(i, shade, 0.3 + strand * 0.55 - groove * 0.2, 0.68 + (1 - strand) * 0.28, 0.04, 0);
    }
  }
  return out;
}

function generatePaper(size: number): BufferBuilder {
  const out = makeBuilder(size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      const fibreA = valueNoise(u, v, 90, 18, 24101);
      const fibreB = valueNoise(u, v, 18, 90, 24211);
      const cloud = fbm(u, v, 4, 24313, 3);
      const shade = 0.96 + (fibreA - 0.5) * 0.06 + (fibreB - 0.5) * 0.06 + (cloud - 0.5) * 0.05;
      out.set(i, shade, 0.52 + (fibreA - 0.5) * 0.18 + (fibreB - 0.5) * 0.1, 0.6 + fibreB * 0.25, 0.015, 0);
    }
  }
  return out;
}

function generateCondensation(size: number): BufferBuilder {
  const out = makeBuilder(size);
  const cells = 14;
  const drops: Array<{ x: number; y: number; r: number }> = [];
  for (let cy = 0; cy < cells; cy++) {
    for (let cx = 0; cx < cells; cx++) {
      if (hash01(cx, cy, 25101) < 0.35) continue;
      drops.push({
        x: (cx + 0.2 + hash01(cx, cy, 25211) * 0.6) / cells,
        y: (cy + 0.2 + hash01(cx, cy, 25313) * 0.6) / cells,
        r: 0.012 + hash01(cx, cy, 25421) * 0.02,
      });
    }
  }
  // Tropfen in ein Feld stempeln (nur ihre Bounding-Box), statt pro
  // Pixel alle Tropfen zu prüfen.
  const dropField = new Float32Array(size * size);
  for (const d of drops) {
    const cx = d.x * size;
    const cy = d.y * size;
    const rad = Math.ceil(d.r * size) + 1;
    for (let py = -rad; py <= rad; py++) {
      for (let px = -rad; px <= rad; px++) {
        const dist = Math.hypot(px / size, (py / size) * 0.82);
        if (dist >= d.r) continue;
        const wx = (((Math.round(cx) + px) % size) + size) % size;
        const wy = (((Math.round(cy) + py) % size) + size) % size;
        const idx = wy * size + wx;
        dropField[idx] = Math.max(dropField[idx], 1 - dist / d.r);
      }
    }
  }
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const i = y * size + x;
      const drop = dropField[i];
      // Ablaufspuren: senkrechte Streifen geringerer Benetzung.
      const streak = valueNoise(u, v, 42, 3, 25523);
      const film = fbm(u, v, 6, 25627, 3);
      // Albedo bleibt neutral (wird nicht als Map genutzt); Roughness:
      // klare Scheibe glatt, beschlagener Film + Tropfen streuen.
      const rough = clamp01(0.08 + film * 0.34 + drop * 0.42 - streak * 0.08);
      out.set(i, 1, 0.5 + drop * 0.42, rough, 0, 0);
    }
  }
  return out;
}

/**
 * Normal-Stärken, normiert auf die Desktop-Auflösung der Spec
 * (Paket C: gegenüber den alten 128–256-px-Werten mit dem
 * Größenfaktor skaliert, weil der Höhen-Gradient pro Texel mit
 * 1/size fällt; beim Texturbau wird mit size/textureSize
 * zurückskaliert, damit Mobil und Desktop gleich steil wirken).
 */
const NORMAL_STRENGTH: Record<BuildingSurfaceKind, number> = {
  timber: 3.74, 'timber-vertical': 3.74, floorboards: 3.8, siding: 4.6,
  'board-batten': 4.6, 'roof-tile': 5.2, 'shingle-wood': 5.0, brick: 5.2,
  'stone-flags': 5.28, limewash: 2.04, wallpaper: 1.68, linen: 2.0,
  twill: 2.13, velvet: 1.2, boucle: 2.8, carpet: 2.67, 'rug-pattern': 3.6,
  quilt: 3.8, 'curtain-sheer': 1.73, ceramic: 1.47, terracotta: 2.0,
  leather: 2.27, 'book-cloth': 1.73, rope: 3.2, paper: 0.96, condensation: 2.4,
};

const AO_STRENGTH: Record<BuildingSurfaceKind, number> = {
  timber: 0.8, 'timber-vertical': 0.8, floorboards: 0.85, siding: 0.9,
  'board-batten': 0.9, 'roof-tile': 1, 'shingle-wood': 0.95, brick: 1,
  'stone-flags': 1, limewash: 0.55, wallpaper: 0.5, linen: 0.6,
  twill: 0.6, velvet: 0.6, boucle: 0.75, carpet: 0.8, 'rug-pattern': 0.8,
  quilt: 0.8, 'curtain-sheer': 0.55, ceramic: 0.75, terracotta: 0.7,
  leather: 0.7, 'book-cloth': 0.55, rope: 0.85, paper: 0.45, condensation: 0,
};

const MACRO_FIELD_CACHE = new Map<number, Float32Array>();

function macroFieldFor(size: number): Float32Array {
  let field = MACRO_FIELD_CACHE.get(size);
  if (!field) {
    field = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        field[y * size + x] = fbm(x / size, y / size, 2, 26101, 3);
      }
    }
    MACRO_FIELD_CACHE.set(size, field);
  }
  return field;
}

/**
 * Roh-Puffer einer eigenen Oberfläche (Tests prüfen Maßstab/
 * Struktur). `sizeOverride` für die Mobil-Stufe/Tests; Standard ist
 * die Desktop-Auflösung der Spec.
 */
export function generateBuildingSurfaceBuffers(
  kind: BuildingSurfaceKind,
  sizeOverride?: number,
): BuildingSurfaceBuffers {
  const size = sizeOverride ?? SURFACE_SPECS[kind].textureSize;
  let built: BufferBuilder;
  switch (kind) {
    case 'timber': built = generateTimber(size, false); break;
    case 'timber-vertical': built = generateTimber(size, true); break;
    case 'floorboards': built = generateFloorboards(size); break;
    case 'siding': built = generateSiding(size); break;
    case 'board-batten': built = generateBoardBatten(size); break;
    case 'roof-tile': built = generateRoofTile(size); break;
    case 'shingle-wood': built = generateShingleWood(size); break;
    case 'brick': built = generateBrick(size); break;
    case 'stone-flags': built = generateStoneFlags(size); break;
    case 'limewash': built = generateLimewash(size, false); break;
    case 'wallpaper': built = generateLimewash(size, true); break;
    case 'ceramic': built = generateCeramic(size); break;
    case 'terracotta': built = generateTerracotta(size); break;
    case 'leather': built = generateLeather(size); break;
    case 'rope': built = generateRope(size); break;
    case 'paper': built = generatePaper(size); break;
    case 'condensation': built = generateCondensation(size); break;
    default: built = generateFabric(size, kind); break;
  }
  // Makro-Variation gegen sichtbare Kachelung (periodisch, bleibt
  // nahtlos) + Mikrokorn gegen die weiche Value-Noise-Matschigkeit
  // (Paket C: Korn-Amplitude je nach Oberfläche, Kondenswasser und
  // Teppichmuster bleiben kornfrei bzw. fast kornfrei).
  if (kind !== 'condensation') {
    const macroField = macroFieldFor(size);
    const grainAmp = kind === 'rug-pattern' ? 0.015 : 0.028;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const i = y * size + x;
        const macro = macroField[i];
        const grain = (hash01(x, y, 31337) - 0.5) * 2 * grainAmp;
        const factor =
          (kind === 'rug-pattern' ? 1 : 0.93 + macro * 0.14) + grain;
        built.r[i] = clamp01(built.r[i] * factor);
        built.g[i] = clamp01(built.g[i] * factor);
        built.b[i] = clamp01(built.b[i] * factor);
        built.rough[i] = clamp01(
          built.rough[i] + (macro - 0.5) * 0.07 + grain * 0.5,
        );
      }
    }
  }
  return {
    size,
    height: built.height,
    rough: built.rough,
    ao: computeAo(
      built.height,
      size,
      AO_STRENGTH[kind],
      SURFACE_SPECS[kind].textureSize,
    ),
    r: built.r,
    g: built.g,
    b: built.b,
    normalStrength: NORMAL_STRENGTH[kind],
  };
}

/**
 * Geschätzter GPU-Speicher aller eigenen Oberflächen, falls alle
 * geladen wären (3 Maps je Oberfläche inkl. Mipmaps; Repeat-Klone
 * teilen den Upload). Lazy Loading pro Area hält den realen Wert
 * deutlich darunter. Standard ist die Desktop-Stufe.
 */
export function buildingTextureBudgetBytes(capabilities?: {
  isMobile: boolean;
  isSoftwareGl: boolean;
}): number {
  let total = 0;
  for (const kind of BUILDING_KINDS) {
    const size = capabilities
      ? resolveBuildingTextureSize(kind as BuildingSurfaceKind, capabilities)
      : SURFACE_SPECS[kind as BuildingSurfaceKind].textureSize;
    total += size * size * 4 * (4 / 3) * 3;
  }
  return Math.round(total);
}

/* ------------------------------------------------------------------ */
/* Canvas-Texturen mit Cache (ORM-Packung)                             */
/* ------------------------------------------------------------------ */

export interface BuildingTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  /** R = AO, G = Roughness (Three liest genau diese Kanäle). */
  ormMap: THREE.CanvasTexture;
}

export interface ResolvedSurfaceTextures {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  aoMap: THREE.Texture;
  /**
   * ORM-B-Kanal (Paket A). Bei eigenen Paket-C-Oberflächen ist B=1,
   * der Material-Skalar wirkt dann als Obergrenze; bei Paket-A-Metall
   * trägt die Map Patina (wenig metallisch) bis blank (voll).
   */
  metalnessMap: THREE.Texture;
}

const TEXTURE_CACHE = new Map<string, BuildingTextureSet>();

function anisotropy(): number {
  return resolveProceduralTextureAnisotropy(getGraphicsCapabilities());
}

function canvasTexture(
  size: number,
  repeatX: number,
  repeatY: number,
  fill: (data: Uint8ClampedArray) => void,
  srgb: boolean,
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
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  applyTextureSampling(tex, anisotropy());
  tex.needsUpdate = true;
  return tex;
}

/**
 * RGBA-Bytes der drei Maps einer eigenen Oberfläche (Albedo,
 * Normal, ORM mit B=255). Eine Quelle für Runtime-Generierung UND
 * Build-Zeit-Prebake (scripts/prebake-textures.mjs, Perf-Pass 5
 * Paket A) — kein Drift zwischen beiden Wegen.
 */
export interface BuildingTextureRgba {
  albedo: Uint8ClampedArray;
  normal: Uint8ClampedArray;
  orm: Uint8ClampedArray;
}

export function buildBuildingTextureRgba(
  kind: BuildingSurfaceKind,
  buf: BuildingSurfaceBuffers,
): BuildingTextureRgba {
  const { size } = buf;
  const specForKind = SURFACE_SPECS[kind];
  const count = size * size;
  const albedo = new Uint8ClampedArray(count * 4);
  for (let i = 0; i < count; i++) {
    albedo[i * 4] = Math.round(clamp01(buf.r[i]) * 255);
    albedo[i * 4 + 1] = Math.round(clamp01(buf.g[i]) * 255);
    albedo[i * 4 + 2] = Math.round(clamp01(buf.b[i]) * 255);
    albedo[i * 4 + 3] = 255;
  }
  const normal = new Uint8ClampedArray(count * 4);
  // normalStrength ist auf die Desktop-Auflösung normiert.
  const strength =
    buf.normalStrength * (size / specForKind.textureSize);
  for (let y = 0; y < size; y++) {
    const rowUp = ((y - 1 + size) % size) * size;
    const rowMid = y * size;
    const rowDown = ((y + 1) % size) * size;
    for (let x = 0; x < size; x++) {
      const xl = x === 0 ? size - 1 : x - 1;
      const xr = x === size - 1 ? 0 : x + 1;
      const dX =
        buf.height[rowUp + xr] + 2 * buf.height[rowMid + xr] + buf.height[rowDown + xr] -
        (buf.height[rowUp + xl] + 2 * buf.height[rowMid + xl] + buf.height[rowDown + xl]);
      const dY =
        buf.height[rowDown + xl] + 2 * buf.height[rowDown + x] + buf.height[rowDown + xr] -
        (buf.height[rowUp + xl] + 2 * buf.height[rowUp + x] + buf.height[rowUp + xr]);
      let nx = -dX * strength;
      // Integration (Paket A): Grünkanal-Vorzeichen wie in
      // proceduralTextures.computeNormalField (OpenGL-Konvention).
      let ny = dY * strength;
      let nz = 1;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len; ny /= len; nz /= len;
      const idx = (y * size + x) * 4;
      normal[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      normal[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      normal[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      normal[idx + 3] = 255;
    }
  }
  const orm = new Uint8ClampedArray(count * 4);
  for (let i = 0; i < count; i++) {
    const rough = lerp(specForKind.roughMin, specForKind.roughMax, clamp01(buf.rough[i]));
    orm[i * 4] = Math.round(clamp01(buf.ao[i]) * 255);
    orm[i * 4 + 1] = Math.round(clamp01(rough) * 255);
    orm[i * 4 + 2] = 255;
    orm[i * 4 + 3] = 255;
  }
  return { albedo, normal, orm };
}

const buildingCacheCounters = {
  generations: 0,
  generationMs: 0,
  prebakedSets: 0,
  prebakedCacheHitSets: 0,
};

/** Generierung vs. Prebake-Laden getrennt (Perf-Pass 5, Paket A). */
export interface BuildingTextureCacheStats {
  generations: number;
  generationMs: number;
  prebakedSets: number;
  prebakedCacheHitSets: number;
}

export function getBuildingTextureCacheStats(): BuildingTextureCacheStats {
  return { ...buildingCacheCounters };
}

function buildBaseSet(
  kind: BuildingSurfaceKind,
  size: number,
): BuildingTextureSet {
  const startedAt =
    typeof performance !== 'undefined' ? performance.now() : 0;
  const rgba = buildBuildingTextureRgba(
    kind,
    generateBuildingSurfaceBuffers(kind, size),
  );
  const map = canvasTexture(size, 1, 1, (d) => d.set(rgba.albedo), true);
  const normalMap = canvasTexture(
    size,
    1,
    1,
    (d) => d.set(rgba.normal),
    false,
  );
  const ormMap = canvasTexture(size, 1, 1, (d) => d.set(rgba.orm), false);
  buildingCacheCounters.generations += 1;
  if (startedAt > 0) {
    buildingCacheCounters.generationMs += performance.now() - startedAt;
  }
  return { map, normalMap, ormMap };
}

/**
 * Geladenes Prebake-Set in den Cache installieren (synchroner
 * Zugriff danach wie bisher über getBuildingTextureSet).
 * false = Basis-Set existierte schon; Aufrufer schließt Bitmaps.
 */
export function installPrebakedBuildingTextureSet(
  kind: BuildingSurfaceKind,
  size: number,
  images: PrebakedTextureImages,
  source: 'network' | 'cache',
): boolean {
  const baseKey = `${kind}:${size}:1x1`;
  if (TEXTURE_CACHE.has(baseKey)) return false;
  const set: BuildingTextureSet = {
    map: textureFromDecodedImage(images.albedo, true),
    normalMap: textureFromDecodedImage(images.normal, false),
    ormMap: textureFromDecodedImage(images.orm, false),
  };
  TEXTURE_CACHE.set(baseKey, set);
  buildingCacheCounters.prebakedSets += 1;
  if (source === 'cache') buildingCacheCounters.prebakedCacheHitSets += 1;
  return true;
}

/**
 * Textur-Set einer eigenen Oberfläche. Wiederholungen werden hier
 * quantisiert (siehe `quantizeRepeat`), damit Aufrufer mit exakten
 * Bauteilmaßen nicht unbegrenzt viele GPU-Uploads erzeugen. Gecachte
 * Sets sind geteilt — Offset/Repeat nie mutieren.
 */
export function getBuildingTextureSet(
  kind: BuildingSurfaceKind,
  repeatX = 1,
  repeatY = 1,
): BuildingTextureSet {
  const qx = quantizeRepeat(repeatX);
  const qy = quantizeRepeat(repeatY);
  const size = resolveBuildingTextureSize(kind, getGraphicsCapabilities());
  const key = `${kind}:${size}:${qx}x${qy}`;
  const existing = TEXTURE_CACHE.get(key);
  if (existing) return existing;
  let base = TEXTURE_CACHE.get(`${kind}:${size}:1x1`);
  if (!base) {
    base = buildBaseSet(kind, size);
    TEXTURE_CACHE.set(`${kind}:${size}:1x1`, base);
  }
  if (qx === 1 && qy === 1) return base;
  const clone = (src: THREE.CanvasTexture, srgb: boolean) => {
    const tex = shareTextureSource(src);
    tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(qx, qy);
    return tex;
  };
  const repeated: BuildingTextureSet = {
    map: clone(base.map, true),
    normalMap: clone(base.normalMap, false),
    ormMap: clone(base.ormMap, false),
  };
  TEXTURE_CACHE.set(key, repeated);
  return repeated;
}

/**
 * Ob das Basis-Set einer eigenen Oberfläche in Geräteauflösung
 * schon generiert ist (Perf-Pass 4, Paket A: Prepare-/Preload-
 * Planung je Gebiet, ohne Generierung auszulösen). Additive
 * Schnittstelle zu Paket C.
 */
export function hasBuildingTextureSet(kind: BuildingSurfaceKind): boolean {
  const size = resolveBuildingTextureSize(kind, getGraphicsCapabilities());
  return TEXTURE_CACHE.has(`${kind}:${size}:1x1`);
}

/**
 * Einheitlicher Zugriff für eigene und vorhandene Oberflächen.
 * Bei eigenen Oberflächen zeigen Roughness- und AO-Map auf dieselbe
 * ORM-Textur (ein Upload statt zwei).
 */
export function resolveSurfaceTextures(
  kind: AnySurfaceKind,
  repeatX = 1,
  repeatY = 1,
): ResolvedSurfaceTextures {
  if (isBuildingSurface(kind)) {
    const set = getBuildingTextureSet(kind, repeatX, repeatY);
    return {
      map: set.map,
      normalMap: set.normalMap,
      roughnessMap: set.ormMap,
      aoMap: set.ormMap,
      metalnessMap: set.ormMap,
    };
  }
  const set = getProceduralTextureSet(
    kind,
    quantizeRepeat(repeatX),
    quantizeRepeat(repeatY),
  );
  return {
    map: set.map,
    normalMap: set.normalMap,
    roughnessMap: set.roughnessMap,
    aoMap: set.aoMap,
    metalnessMap: set.metalnessMap,
  };
}

/** Material-Roughness so normieren, dass der Zielwert im Mittel gilt. */
export function materialRoughnessFor(
  kind: AnySurfaceKind,
  targetRoughness: number,
): number {
  const avg = SURFACE_SPECS[kind].roughAvg;
  return THREE.MathUtils.clamp(targetRoughness / Math.max(0.05, avg), 0.05, 1.3);
}
