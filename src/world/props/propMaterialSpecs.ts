import type { AreaId } from '../../storage/saveSchema';
import type { ProceduralSurfaceKind } from '../proceduralTextures';

/**
 * propMaterialSpecs.ts — zentrales Material-/Textur-Regelwerk für
 * Paket D (Props, Dekoration, Boote, Ruinen, Monumente, Teleskope,
 * magische Objekte).
 *
 * Vorher definierte jede Datei ihre eigenen Roughness-/Normal-/
 * Emissive-Werte und fast überall galt „eine Texturwiederholung pro
 * Objekt“ — unabhängig davon, ob das Objekt 0,2 m oder 4 m groß war.
 * Das ergab gestreckte Maserung auf großen Teilen, matschige
 * Steinflächen auf Monumenten und überstrahlende Laternen/Kristalle
 * (Emissive bis 2,0). Dieses Modul legt fest:
 *
 * - PBR-Parameter je Oberflächenart (Roughness/Metalness/Normal/AO/
 *   Env-Intensität/Clearcoat/Sheen) an einer Stelle,
 * - eine weltmaßstäbliche Kachelgröße (tileMeters) je Oberfläche,
 *   aus der Wiederholungen aus der echten Bauteilgröße abgeleitet
 *   werden (keine gestreckten UVs, keine falschen Maßstäbe),
 * - Emissive-/Halo-/Licht-Budgets, damit Laternen warm statt weiß
 *   überstrahlen und Magie dezent bleibt,
 * - eigene Materialstile je Welt (Holz-/Stein-/Metall-/Stoffton,
 *   Verwitterung, Laternen-/Kristallfarbe).
 *
 * Rein und ohne Three-/DOM-Abhängigkeit, damit alles in Node
 * testbar ist. Das Rendering dazu steht in PropMaterials.tsx; die
 * Texturen selbst kommen aus proceduralTextures.ts (Paket A) plus
 * kleinen eigenen Web-/Keramik-/Pergament-Texturen in
 * PropMaterials.tsx.
 */

export type PropSurfaceKind =
  | 'wood-oak'
  | 'wood-dark'
  | 'wood-weathered'
  | 'wood-painted'
  | 'bark'
  | 'birch-bark'
  | 'stone'
  | 'granite'
  | 'sandstone'
  | 'limestone'
  | 'slate'
  | 'marble'
  | 'terracotta'
  | 'ceramic'
  | 'fabric'
  | 'leather'
  | 'parchment'
  | 'rope'
  | 'wicker'
  | 'iron'
  | 'steel'
  | 'brass'
  | 'bronze'
  | 'copper'
  | 'gold'
  | 'glass'
  | 'lantern-glass'
  | 'crystal'
  | 'moss'
  | 'earth'
  | 'shingle'
  | 'foliage';

export interface PropSurfaceSpec {
  /** Prozedurale Textur aus Paket A; null = eigene Textur (PropMaterials). */
  procedural: ProceduralSurfaceKind | null;
  /** Eigene Texturfamilie in PropMaterials.tsx, falls procedural null. */
  ownTexture: 'weave' | 'ceramic' | 'parchment' | null;
  defaultColor: string;
  roughness: number;
  metalness: number;
  /** Normal-Map-Stärke (beide Achsen). */
  normalScale: number;
  aoMapIntensity: number;
  envMapIntensity: number;
  /**
   * Weltgröße in Metern, die eine Texturkachel abdeckt. Daraus
   * folgen Wiederholungen je Bauteilgröße; kleine Werte = feinere
   * Struktur. Holz: eine Kachel enthält 5 Planken, 1,1 m ergibt
   * ~22 cm Plankenbreite — plausibel für Bänke/Boote/Truhen.
   */
  tileMeters: number;
  clearcoat: number;
  clearcoatRoughness: number;
  sheen: number;
  /** Albedo-Map mitnutzen? Bei Metallen nein (Farbe trägt, Map würde fleckig abdunkeln). */
  useAlbedoMap: boolean;
  /**
   * Kantenlänge der Quelltextur Desktop (für Texeldichte-Prüfung).
   * Paket C: echte Katalog-Größen — vorher standen hier teils
   * falsche Werte (Holz 256 statt 512, Terrakotta 192 statt 256),
   * die Texeldichte-Prüfung maß also gegen Phantomgrößen.
   */
  textureSizePx: number;
}

const base = {
  ownTexture: null,
  metalness: 0,
  clearcoat: 0,
  clearcoatRoughness: 0.6,
  sheen: 0,
  useAlbedoMap: true,
} as const;

export const PROP_SURFACES: Record<PropSurfaceKind, PropSurfaceSpec> = {
  'wood-oak': { ...base, procedural: 'wood', defaultColor: '#9a744e', roughness: 0.78, normalScale: 0.5, aoMapIntensity: 0.6, envMapIntensity: 0.45, tileMeters: 1.1, textureSizePx: 768 },
  'wood-dark': { ...base, procedural: 'wood', defaultColor: '#6b4c30', roughness: 0.82, normalScale: 0.5, aoMapIntensity: 0.6, envMapIntensity: 0.4, tileMeters: 1.1, textureSizePx: 768 },
  // Verwittertes Holz: grauer, rauer, stärkere Maserung, etwas
  // größere Kachel (alte Planken sind breiter geschnitten).
  'wood-weathered': { ...base, procedural: 'wood', defaultColor: '#8d7f6d', roughness: 0.94, normalScale: 0.65, aoMapIntensity: 0.65, envMapIntensity: 0.3, tileMeters: 1.3, textureSizePx: 768 },
  // Lackiertes/gestrichenes Holz: Maserung nur als feines Relief.
  'wood-painted': { ...base, procedural: 'wood', defaultColor: '#7d9a8a', roughness: 0.58, normalScale: 0.22, aoMapIntensity: 0.42, envMapIntensity: 0.6, tileMeters: 1.1, clearcoat: 0.25, clearcoatRoughness: 0.5, textureSizePx: 768 },
  bark: { ...base, procedural: 'bark', defaultColor: '#7a5c42', roughness: 0.94, normalScale: 0.8, aoMapIntensity: 0.65, envMapIntensity: 0.3, tileMeters: 0.9, textureSizePx: 768 },
  'birch-bark': { ...base, procedural: 'birch-bark', defaultColor: '#ddd6c8', roughness: 0.85, normalScale: 0.45, aoMapIntensity: 0.5, envMapIntensity: 0.45, tileMeters: 0.9, textureSizePx: 512 },
  stone: { ...base, procedural: 'stone', defaultColor: '#9a968c', roughness: 0.92, normalScale: 0.75, aoMapIntensity: 0.65, envMapIntensity: 0.35, tileMeters: 1.6, textureSizePx: 768 },
  granite: { ...base, procedural: 'granite', defaultColor: '#8a9096', roughness: 0.88, normalScale: 0.62, aoMapIntensity: 0.6, envMapIntensity: 0.45, tileMeters: 1.4, textureSizePx: 768 },
  sandstone: { ...base, procedural: 'sandstone', defaultColor: '#c2a878', roughness: 0.9, normalScale: 0.58, aoMapIntensity: 0.6, envMapIntensity: 0.4, tileMeters: 1.5, textureSizePx: 768 },
  limestone: { ...base, procedural: 'limestone', defaultColor: '#cfc8b4', roughness: 0.86, normalScale: 0.52, aoMapIntensity: 0.6, envMapIntensity: 0.45, tileMeters: 1.5, textureSizePx: 768 },
  slate: { ...base, procedural: 'slate', defaultColor: '#5c646c', roughness: 0.82, normalScale: 0.58, aoMapIntensity: 0.6, envMapIntensity: 0.55, tileMeters: 1.2, textureSizePx: 768 },
  // Marmor: Kalkstein-Textur, aber poliert (niedrige Roughness,
  // Clearcoat-Glanz, schwächeres Relief) — Brunnen/Monumente.
  marble: { ...base, procedural: 'limestone', defaultColor: '#e3ded2', roughness: 0.42, normalScale: 0.26, aoMapIntensity: 0.42, envMapIntensity: 0.85, tileMeters: 1.6, clearcoat: 0.35, clearcoatRoughness: 0.35, textureSizePx: 768 },
  terracotta: { ...base, procedural: 'plaster', defaultColor: '#b46b4b', roughness: 0.84, normalScale: 0.38, aoMapIntensity: 0.55, envMapIntensity: 0.4, tileMeters: 0.55, textureSizePx: 512 },
  // Glasierte Keramik: eigene feine Sprenkel-Textur + Clearcoat.
  ceramic: { ...base, procedural: null, ownTexture: 'ceramic', defaultColor: '#e8e2d4', roughness: 0.32, normalScale: 0.22, aoMapIntensity: 0.4, envMapIntensity: 0.9, tileMeters: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.22, textureSizePx: 256 },
  // Stoff: Integration — Paket A liefert jetzt echtes 'fabric'
  // (Leinenbindung); die eigene Webtextur bleibt für Seil/Weide.
  fabric: { ...base, procedural: 'fabric', defaultColor: '#b8a888', roughness: 0.92, normalScale: 0.58, aoMapIntensity: 0.5, envMapIntensity: 0.35, tileMeters: 0.45, sheen: 0.55, textureSizePx: 512 },
  leather: { ...base, procedural: 'plaster', defaultColor: '#7a5238', roughness: 0.66, normalScale: 0.36, aoMapIntensity: 0.5, envMapIntensity: 0.55, tileMeters: 0.5, clearcoat: 0.18, clearcoatRoughness: 0.55, textureSizePx: 512 },
  parchment: { ...base, procedural: null, ownTexture: 'parchment', defaultColor: '#e6d9b8', roughness: 0.88, normalScale: 0.3, aoMapIntensity: 0.45, envMapIntensity: 0.35, tileMeters: 0.6, textureSizePx: 256 },
  // Seil/Weide: Webtextur gröber gekachelt (Flechtstruktur).
  rope: { ...base, procedural: null, ownTexture: 'weave', defaultColor: '#a98f66', roughness: 0.95, normalScale: 0.7, aoMapIntensity: 0.6, envMapIntensity: 0.3, tileMeters: 0.22, textureSizePx: 256 },
  wicker: { ...base, procedural: null, ownTexture: 'weave', defaultColor: '#b08d5a', roughness: 0.88, normalScale: 0.65, aoMapIntensity: 0.6, envMapIntensity: 0.35, tileMeters: 0.34, textureSizePx: 256 },
  iron: { ...base, procedural: 'metal', defaultColor: '#3d4045', roughness: 0.52, metalness: 0.85, normalScale: 0.3, aoMapIntensity: 0.5, envMapIntensity: 0.85, tileMeters: 0.7, useAlbedoMap: false, textureSizePx: 512 },
  steel: { ...base, procedural: 'metal', defaultColor: '#9aa2a8', roughness: 0.34, metalness: 0.92, normalScale: 0.16, aoMapIntensity: 0.42, envMapIntensity: 1.05, tileMeters: 0.7, useAlbedoMap: false, textureSizePx: 512 },
  brass: { ...base, procedural: 'metal', defaultColor: '#c79a4b', roughness: 0.3, metalness: 0.94, normalScale: 0.18, aoMapIntensity: 0.42, envMapIntensity: 1.2, tileMeters: 0.6, useAlbedoMap: false, textureSizePx: 512 },
  bronze: { ...base, procedural: 'metal', defaultColor: '#8a6a42', roughness: 0.46, metalness: 0.9, normalScale: 0.26, aoMapIntensity: 0.5, envMapIntensity: 0.95, tileMeters: 0.7, useAlbedoMap: false, textureSizePx: 512 },
  copper: { ...base, procedural: 'metal', defaultColor: '#b0704a', roughness: 0.38, metalness: 0.92, normalScale: 0.2, aoMapIntensity: 0.48, envMapIntensity: 1.1, tileMeters: 0.6, useAlbedoMap: false, textureSizePx: 512 },
  gold: { ...base, procedural: 'metal', defaultColor: '#d9a84e', roughness: 0.28, metalness: 0.95, normalScale: 0.14, aoMapIntensity: 0.38, envMapIntensity: 1.25, tileMeters: 0.5, useAlbedoMap: false, textureSizePx: 512 },
  glass: { ...base, procedural: null, defaultColor: '#cfe4ea', roughness: 0.06, normalScale: 0, aoMapIntensity: 0, envMapIntensity: 1.6, tileMeters: 1, clearcoat: 1, clearcoatRoughness: 0.08, useAlbedoMap: false, textureSizePx: 0 },
  'lantern-glass': { ...base, procedural: null, defaultColor: '#ffd9a0', roughness: 0.18, normalScale: 0, aoMapIntensity: 0, envMapIntensity: 0.9, tileMeters: 1, clearcoat: 0.6, clearcoatRoughness: 0.25, useAlbedoMap: false, textureSizePx: 0 },
  crystal: { ...base, procedural: null, defaultColor: '#a8d8e8', roughness: 0.12, normalScale: 0, aoMapIntensity: 0, envMapIntensity: 1.7, tileMeters: 1, clearcoat: 0.8, clearcoatRoughness: 0.15, useAlbedoMap: false, textureSizePx: 0 },
  moss: { ...base, procedural: 'moss', defaultColor: '#5d7d45', roughness: 0.96, normalScale: 0.65, aoMapIntensity: 0.65, envMapIntensity: 0.28, tileMeters: 0.8, textureSizePx: 1024 },
  earth: { ...base, procedural: 'earth', defaultColor: '#6b5138', roughness: 0.97, normalScale: 0.68, aoMapIntensity: 0.65, envMapIntensity: 0.28, tileMeters: 1.0, textureSizePx: 1024 },
  shingle: { ...base, procedural: 'shingle', defaultColor: '#8a6a52', roughness: 0.88, normalScale: 0.62, aoMapIntensity: 0.6, envMapIntensity: 0.35, tileMeters: 1.2, textureSizePx: 512 },
  foliage: { ...base, procedural: 'foliage', defaultColor: '#5d8a4e', roughness: 0.85, normalScale: 0.48, aoMapIntensity: 0.55, envMapIntensity: 0.4, tileMeters: 0.9, sheen: 0.25, textureSizePx: 768 },
};

/* ------------------------------------------------------------------ */
/* Roughness-Semantik (Integration mit Paket A)                        */
/* ------------------------------------------------------------------ */

/**
 * Mittlere Roughness der gebundenen Map je Oberfläche. Paket A bildet
 * die Roughness-Map jetzt auf den vollen Bereich ab (z. B. Holz
 * 0,62–0,96, Metall 0,18–0,68); Three multipliziert Skalar × Texel.
 * Ohne Normierung würde ein Zielwert wie 0,52 (Eisen) effektiv
 * ~0,22 ergeben — viel zu glänzend. `propRoughnessScalar` rechnet
 * den Zielwert deshalb auf den Skalar um, bei dem der Zielwert im
 * Mittel gilt (gleiches Verfahren wie Paket C). Werte sind die
 * Bereichsmittel der Paket-A-Generatoren bzw. der eigenen Texturen.
 */
export const PROP_MAP_ROUGH_AVG: Record<PropSurfaceKind, number> = {
  'wood-oak': 0.79, 'wood-dark': 0.79, 'wood-weathered': 0.79,
  'wood-painted': 0.79, bark: 0.88, 'birch-bark': 0.75,
  stone: 0.83, granite: 0.83, sandstone: 0.83, limestone: 0.83,
  slate: 0.83, marble: 0.83, terracotta: 0.84, ceramic: 0.58,
  fabric: 0.88, leather: 0.84, parchment: 0.85, rope: 0.85,
  wicker: 0.85, iron: 0.43, steel: 0.43, brass: 0.43, bronze: 0.43,
  copper: 0.43, gold: 0.43, glass: 1, 'lantern-glass': 1, crystal: 1,
  moss: 0.79, earth: 0.92, shingle: 0.82, foliage: 0.71,
};

export function propRoughnessScalar(
  surface: PropSurfaceKind,
  targetRoughness: number,
): number {
  const avg = PROP_MAP_ROUGH_AVG[surface];
  return Math.max(0.05, Math.min(1.3, targetRoughness / Math.max(0.05, avg)));
}

/* ------------------------------------------------------------------ */
/* Maßstäbliche Wiederholungen                                        */
/* ------------------------------------------------------------------ */

/**
 * Erlaubte Wiederholungswerte. Bewusst grob gerastert: Jeder Wert
 * erzeugt im Textur-Cache von Paket A einen eigenen GPU-Upload
 * (geteiltes Canvas, aber eigene Textur). Das Raster begrenzt die
 * Zahl der Varianten je Oberfläche auf höchstens 8 statt beliebig
 * vieler Fließkomma-Werte — Speicher-/Android-Budget.
 */
export const PROP_REPEAT_STEPS = [0.5, 1, 1.5, 2, 3, 4, 6, 8] as const;

export function snapPropRepeat(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  let best: number = PROP_REPEAT_STEPS[0];
  for (const step of PROP_REPEAT_STEPS) {
    if (Math.abs(step - value) < Math.abs(best - value)) best = step;
  }
  return best;
}

/**
 * Wiederholung für eine Fläche der Größe widthM × heightM, sodass
 * die Textur überall dieselbe Weltgröße hat (keine Streckung auf
 * großen, kein Matsch auf kleinen Teilen).
 */
export function textureRepeatForSize(
  surface: PropSurfaceKind,
  widthM: number,
  heightM: number,
): [number, number] {
  const tile = PROP_SURFACES[surface].tileMeters;
  return [snapPropRepeat(widthM / tile), snapPropRepeat(heightM / tile)];
}

/**
 * Wiederholung für Zylinder/Lathe-Körper: Um den Umfang muss die
 * Wiederholung ganzzahlig sein, sonst entsteht an der UV-Naht ein
 * sichtbarer Sprung in Maserung/Steinstruktur.
 */
export function cylinderRepeatForSize(
  surface: PropSurfaceKind,
  radiusM: number,
  heightM: number,
): [number, number] {
  const tile = PROP_SURFACES[surface].tileMeters;
  const around = Math.max(1, Math.min(8, Math.round((2 * Math.PI * radiusM) / tile)));
  return [around, snapPropRepeat(heightM / tile)];
}

/** Texeldichte (px pro Meter) einer Oberfläche bei Nenn-Kachel. */
export function propTexelDensity(surface: PropSurfaceKind): number {
  const spec = PROP_SURFACES[surface];
  if (spec.textureSizePx === 0) return Infinity;
  return spec.textureSizePx / spec.tileMeters;
}

/* ------------------------------------------------------------------ */
/* Emissive-/Licht-Budgets (kein Überstrahlen)                        */
/* ------------------------------------------------------------------ */

export type PropGlowKind =
  | 'lantern-glass'
  | 'flame'
  | 'ember'
  | 'fairy-bulb'
  | 'crystal'
  | 'magic-rune'
  | 'portal'
  | 'bioluminescent'
  | 'star-ornament';

/**
 * Obergrenzen für emissiveIntensity. Vorher standen in Paket D
 * Werte bis 2,0 (Kristalle/Laternen) — mit Bloom ergab das weiße
 * Kleckse statt warmem Licht. Die Budgets halten alles im
 * „dezent leuchtend“-Bereich; Flammen dürfen am hellsten sein,
 * bleiben aber unter der Bloom-Schwelle für Weiß.
 */
export const PROP_EMISSIVE_BUDGET: Record<PropGlowKind, number> = {
  'lantern-glass': 0.85,
  flame: 1.1,
  ember: 0.9,
  'fairy-bulb': 0.8,
  crystal: 0.55,
  'magic-rune': 0.65,
  portal: 0.7,
  bioluminescent: 0.6,
  'star-ornament': 0.45,
};

export function clampPropEmissive(kind: PropGlowKind, value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.min(value, PROP_EMISSIVE_BUDGET[kind]);
}

/** Warme Laternenfarben (nie neutral-/kaltweiß). */
export const LANTERN_WARM_COLORS = {
  glass: '#ffd9a0',
  emissive: '#ffb45e',
  flameCore: '#ffdca8',
  flameOuter: '#ff9a3c',
  halo: '#ffbe78',
  light: '#ffb066',
} as const;

/**
 * Punktlicht-Budget je Laterne: Intensität/Distanz gedeckelt,
 * damit viele Laternen weder ausbrennen noch das Lichtbudget
 * (Anzahl bleibt unverändert, nur Stärke) sprengen.
 */
export const LANTERN_LIGHT_BUDGET = {
  maxIntensity: 1.2,
  maxDistance: 7,
  haloMaxOpacity: 0.4,
} as const;

export function clampLanternLight(intensity: number, distance: number): {
  intensity: number;
  distance: number;
} {
  return {
    intensity: Math.max(0, Math.min(intensity, LANTERN_LIGHT_BUDGET.maxIntensity)),
    distance: Math.max(0, Math.min(distance, LANTERN_LIGHT_BUDGET.maxDistance)),
  };
}

/* ------------------------------------------------------------------ */
/* Materialstile je Welt                                              */
/* ------------------------------------------------------------------ */

export interface WorldPropStyle {
  /** Holzton der Welt (Bänke, Schilder, Truhen, Boote). */
  woodColor: string;
  woodSurface: PropSurfaceKind;
  /** Steinart/-ton für Laternen, Ruinen, Sockel, Wegweiser-Basen. */
  stoneSurface: PropSurfaceKind;
  stoneColor: string;
  /** Metallakzent (Beschläge, Laternenrahmen, Mechanismen). */
  metalSurface: PropSurfaceKind;
  metalColor: string;
  /** Stoff-/Akzentfarbe (Picknick, Kissen, Fahnen, Tee-Props). */
  fabricColor: string;
  mossColor: string;
  /** 0..1 Verwitterung: erhöht Roughness/Normal, senkt Env-Glanz. */
  weathering: number;
  lanternEmissive: string;
  crystalColor: string;
}

/**
 * Jede Welt hat ihren eigenen Materialstil, statt überall dasselbe
 * Eichenbraun + Einheitsgrau zu wiederholen.
 */
export const WORLD_PROP_STYLES: Record<AreaId, WorldPropStyle> = {
  'first-meadow': {
    woodColor: '#9a744e', woodSurface: 'wood-oak',
    stoneSurface: 'sandstone', stoneColor: '#c8b088',
    metalSurface: 'iron', metalColor: '#45484d',
    fabricColor: '#c46a5a', mossColor: '#6d8a4f',
    weathering: 0.25, lanternEmissive: '#ffb45e', crystalColor: '#a8d8c8',
  },
  'memory-forest': {
    woodColor: '#5d4630', woodSurface: 'wood-dark',
    stoneSurface: 'slate', stoneColor: '#5d6862',
    metalSurface: 'bronze', metalColor: '#7d6240',
    fabricColor: '#6d7d9a', mossColor: '#4d7a4a',
    weathering: 0.8, lanternEmissive: '#ffab52', crystalColor: '#9ac8b8',
  },
  'evening-field': {
    woodColor: '#8a5a3c', woodSurface: 'wood-oak',
    stoneSurface: 'sandstone', stoneColor: '#c49a72',
    metalSurface: 'copper', metalColor: '#a86a48',
    fabricColor: '#d08a4e', mossColor: '#7d8a4f',
    weathering: 0.45, lanternEmissive: '#ff9e4a', crystalColor: '#e8c898',
  },
  'star-garden': {
    woodColor: '#4e4238', woodSurface: 'wood-dark',
    stoneSurface: 'granite', stoneColor: '#7e8a96',
    metalSurface: 'brass', metalColor: '#c79a4b',
    fabricColor: '#5a6a9a', mossColor: '#5d7d6a',
    weathering: 0.35, lanternEmissive: '#ffc478', crystalColor: '#a8c8e8',
  },
  greenhouse: {
    woodColor: '#a8845e', woodSurface: 'wood-oak',
    stoneSurface: 'limestone', stoneColor: '#d4ccba',
    metalSurface: 'steel', metalColor: '#8a949a',
    fabricColor: '#7da87d', mossColor: '#5d9a5a',
    weathering: 0.15, lanternEmissive: '#ffd088', crystalColor: '#b8e0c0',
  },
  treehouse: {
    woodColor: '#7d5c3a', woodSurface: 'wood-oak',
    stoneSurface: 'stone', stoneColor: '#9a9484',
    metalSurface: 'iron', metalColor: '#4a4238',
    fabricColor: '#b87d4e', mossColor: '#5d8a52',
    weathering: 0.55, lanternEmissive: '#ffb45e', crystalColor: '#c8d8a8',
  },
  'secret-grove': {
    woodColor: '#6d5a42', woodSurface: 'wood-weathered',
    stoneSurface: 'limestone', stoneColor: '#a8b09a',
    metalSurface: 'bronze', metalColor: '#6d7d5e',
    fabricColor: '#7d9a7d', mossColor: '#4d8a52',
    weathering: 0.9, lanternEmissive: '#a8d89a', crystalColor: '#8ad8b0',
  },
  'sunlit-glade': {
    woodColor: '#b08a5c', woodSurface: 'wood-oak',
    stoneSurface: 'limestone', stoneColor: '#e0d8c2',
    metalSurface: 'brass', metalColor: '#d0a858',
    fabricColor: '#e0b45e', mossColor: '#7da85a',
    weathering: 0.2, lanternEmissive: '#ffd088', crystalColor: '#f0e0a8',
  },
  'whispering-brook': {
    woodColor: '#6a5138', woodSurface: 'wood-weathered',
    stoneSurface: 'slate', stoneColor: '#6d7a80',
    metalSurface: 'iron', metalColor: '#3e464c',
    fabricColor: '#5d8a9a', mossColor: '#527d5e',
    weathering: 0.7, lanternEmissive: '#ffb878', crystalColor: '#98d0d8',
  },
};

export function getWorldPropStyle(areaId: AreaId): WorldPropStyle {
  return WORLD_PROP_STYLES[areaId];
}

/**
 * Verwitterung auf PBR-Parameter anwenden: rauer, stärkeres Relief,
 * weniger Umgebungsganz. Gibt neue Werte zurück (Spec bleibt rein).
 */
export function applyWeathering(
  surface: PropSurfaceKind,
  weathering: number,
): { roughness: number; normalScale: number; envMapIntensity: number; aoMapIntensity: number } {
  const spec = PROP_SURFACES[surface];
  const w = Math.max(0, Math.min(1, weathering));
  return {
    roughness: Math.min(0.98, spec.roughness + w * 0.08),
    normalScale: spec.normalScale * (1 + w * 0.35),
    envMapIntensity: spec.envMapIntensity * (1 - w * 0.3),
    aoMapIntensity: Math.min(0.75, spec.aoMapIntensity + w * 0.15),
  };
}

/* ------------------------------------------------------------------ */
/* Eigene Texturfelder (Weben/Keramik/Pergament) — reine Erzeugung    */
/* ------------------------------------------------------------------ */

/**
 * Leinwandbindung als Height-Feld: Kette und Schuss wechseln sich
 * fadenweise ab, jeder Faden ist gewölbt (Sinus-Profil). Periodisch
 * in beiden Achsen, solange `threads` ganzzahlig ist — nahtlos
 * kachelbar. Daraus baut PropMaterials Normal-/Roughness-Maps.
 */
export function generateWeaveHeightField(size: number, threads = 24): Float32Array {
  const field = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = (y / size) * threads;
    const threadY = Math.floor(v);
    const fy = v - threadY;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * threads;
      const threadX = Math.floor(u);
      const fx = u - threadX;
      const warpOver = (threadX + threadY) % 2 === 0;
      // Gewölbtes Fadenprofil quer zur Laufrichtung.
      const profile = warpOver
        ? Math.sin(fx * Math.PI)
        : Math.sin(fy * Math.PI);
      // Leichte Unregelmäßigkeit je Faden (handgewebt statt Plastik).
      // Periodisch mit 8 Fäden (teilt die 24 Fäden/Kachel), sonst Naht.
      const jitter = (((threadX % 8) * 31 + (threadY % 8) * 17) % 7) / 7;
      field[y * size + x] = 0.25 + profile * 0.6 + jitter * 0.08;
    }
  }
  return field;
}

/** Deterministisches, kachelbares Sprenkel-/Faserfeld (Keramik/Pergament). */
export function generateSpeckleField(size: number, seed = 7, cells = 48): Float32Array {
  const field = new Float32Array(size * size);
  const hash = (cx: number, cy: number) => {
    let h = (cx * 374761393 + cy * 668265263 + seed * 974634) >>> 0;
    h = Math.imul(h ^ (h >> 13), 1274126177) >>> 0;
    return ((h ^ (h >> 16)) >>> 0) / 4294967296;
  };
  for (let y = 0; y < size; y++) {
    const v = (y / size) * cells;
    const cy = Math.floor(v);
    const fy = v - cy;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * cells;
      const cx = Math.floor(u);
      const fx = u - cx;
      // Bilineare Interpolation der Zellwerte, periodisch gewrappt.
      const x0 = ((cx % cells) + cells) % cells;
      const x1 = (x0 + 1) % cells;
      const y0 = ((cy % cells) + cells) % cells;
      const y1 = (y0 + 1) % cells;
      const top = hash(x0, y0) * (1 - fx) + hash(x1, y0) * fx;
      const bottom = hash(x0, y1) * (1 - fx) + hash(x1, y1) * fx;
      field[y * size + x] = top * (1 - fy) + bottom * fy;
    }
  }
  return field;
}

/** Feldstatistik für Tests (Wertebereich, Nahtlosigkeit). */
export function fieldRange(field: Float32Array): { min: number; max: number } {
  let min = Infinity;
  let max = -Infinity;
  for (const value of field) {
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return { min, max };
}
