import * as THREE from 'three';
import { applyFoliageShader, createFoliageDepthMaterial, type FoliageShaderOptions } from './foliageMaterial';
import {
  getBotanicalLeafSprayTextureSet,
  getProceduralTextureSet,
  type BotanicalLeafSpraySpecies,
  type ProceduralSurfaceKind,
  type ProceduralTextureSet,
} from './proceduralTextures';

/**
 * Paket B (Textur-/Materialüberarbeitung Vegetation & Stein):
 * zentrale Materialfabriken + Weltstile + Weltmaß-UVs.
 *
 * Kernproblem vorher: Jede Komponente baute ihre Materialien selbst,
 * mit uneinheitlichen Normal-/AO-Stärken, teils ohne AO/Roughness-Map
 * und mit Textur-Repeats, die nicht zur Geometrie passten (z. B.
 * Rinde repeat 2×4 auf Tube-UVs, deren U-Achse längs statt um den
 * Stamm läuft – Furchen erschienen als Ringe). Jetzt gilt ein
 * Maßvertrag:
 *
 * - Geometrien tragen UVs in Weltmaß: 1 UV-Einheit = eine Texturkachel
 *   von `*_TILE_METERS` Metern (siehe organicGeometries/rockGeometries).
 * - Materialien nutzen deshalb immer repeat 1×1; die Texeldichte ist
 *   für Stamm, Ast, Wurzel, Krone und Fels gleich, unabhängig von
 *   Instanz-Skalierung (bis auf die bewusste Instanzskala selbst).
 * - Jede Welt hat einen eigenen, dezenten Materialstil (Farbtemperatur,
 *   Transluzenz, Moosanteil-Tönung, magisches Leuchten), statt dass
 *   alle Welten dieselben Grün-/Braunwerte teilen.
 *
 * Speicher: Es entstehen keine neuen Texturen. Alle Fabriken teilen
 * die gecachten Sets aus proceduralTextures.ts (repeat 1×1, also
 * genau ein Canvas-Set je Oberfläche); neue Repeats würden nur
 * zusätzliche GPU-Uploads desselben Canvas erzeugen.
 */

/** Meter pro Texturkachel je Oberfläche (Maßvertrag für UVs). */
export const BARK_TILE_METERS = 0.62;
export const FOLIAGE_TILE_METERS = 0.8;
export const MOSS_TILE_METERS = 0.5;
export const ROCK_TILE_METERS = 1.1;

export type VegetationAreaId =
  | 'first-meadow'
  | 'memory-forest'
  | 'evening-field'
  | 'treehouse'
  | 'star-garden'
  | 'greenhouse'
  | 'secret-grove'
  | 'sunlit-glade'
  | 'whispering-brook';

export interface WorldVegetationStyle {
  /** Rinden-Grundfarbe (Multiplikator auf die neutrale Bark-Albedo). */
  barkTint: string;
  /** Birkenrinde: hell, je Welt leicht anders getönt. */
  birchTint: string;
  /** Kronen-/Busch-Grundfarbe. */
  foliageTint: string;
  /** Sheen-Farbe der Blätter (Streiflicht). */
  sheenTint: string;
  mossTint: string;
  /** Gegenlicht-Transluzenz der Blätter (0..1). */
  translucency: number;
  /** Weltpositions-Farbvariation gegen Kachelung (0..1). */
  hueVariation: number;
  /** Dezentes Eigenleuchten magischer Pflanzen/Pilze (0 = keins). */
  magicGlow: number;
  /** Normal-Stärke der Rinde (Birke nutzt davon einen Bruchteil). */
  barkNormalScale: number;
  foliageNormalScale: number;
  /** Roughness der Rinde; feuchte Welten sind glatter/dunkler. */
  barkRoughness: number;
  foliageRoughness: number;
  /** Himmels-/Bodenfülllicht der Kronen (0..0.6, s. foliageMaterial). */
  skyFill: number;
}

/**
 * Eigener Materialstil je Welt. Unterschiede sind bewusst subtil
 * (Farbtemperatur/Feuchte/Lichtdurchlässigkeit), damit die Welten
 * zusammengehören, aber nicht identisch aussehen: Erinnerungswald
 * kühl-tiefgrün und feucht, Abendfeld warm-golden, Sternengarten
 * bläulich mit magischem Schimmer, Flüsterbach feucht-moosig,
 * Gewächshaus satt-tropisch, Lichtung hell-gelbgrün.
 */
export const WORLD_VEGETATION_STYLES: Record<
  VegetationAreaId,
  WorldVegetationStyle
> = {
  'first-meadow': {
    barkTint: '#7d6249', birchTint: '#e8e2d2', foliageTint: '#6da352',
    sheenTint: '#b4dc8e', mossTint: '#5d8a49', translucency: 0.38,
    hueVariation: 0.5, magicGlow: 0.04, barkNormalScale: 1.05,
    foliageNormalScale: 0.67, barkRoughness: 0.94, foliageRoughness: 0.8, skyFill: 0.34,
  },
  'memory-forest': {
    barkTint: '#5f4a38', birchTint: '#d9d4c4', foliageTint: '#578552',
    sheenTint: '#8fc48a', mossTint: '#4a7a44', translucency: 0.3,
    hueVariation: 0.65, magicGlow: 0.1, barkNormalScale: 1.15,
    foliageNormalScale: 0.72, barkRoughness: 0.88, foliageRoughness: 0.76, skyFill: 0.3,
  },
  'evening-field': {
    barkTint: '#86644a', birchTint: '#eee0c8', foliageTint: '#7fa653',
    sheenTint: '#e3d492', mossTint: '#6d8a4e', translucency: 0.48,
    hueVariation: 0.55, magicGlow: 0.03, barkNormalScale: 0.95,
    foliageNormalScale: 0.62, barkRoughness: 0.95, foliageRoughness: 0.84, skyFill: 0.38,
  },
  treehouse: {
    barkTint: '#75563e', birchTint: '#e6ddca', foliageTint: '#679e57',
    sheenTint: '#a8d488', mossTint: '#557f46', translucency: 0.36,
    hueVariation: 0.6, magicGlow: 0.05, barkNormalScale: 1.1,
    foliageNormalScale: 0.7, barkRoughness: 0.92, foliageRoughness: 0.79, skyFill: 0.33,
  },
  'star-garden': {
    barkTint: '#5c5148', birchTint: '#dde2e4', foliageTint: '#5b856c',
    sheenTint: '#9fd0c0', mossTint: '#4e7d68', translucency: 0.34,
    hueVariation: 0.45, magicGlow: 0.22, barkNormalScale: 0.9,
    foliageNormalScale: 0.64, barkRoughness: 0.9, foliageRoughness: 0.74, skyFill: 0.28,
  },
  greenhouse: {
    barkTint: '#6e5138', birchTint: '#eae4d0', foliageTint: '#4f9a52',
    sheenTint: '#aee6a0', mossTint: '#4c8a4c', translucency: 0.52,
    hueVariation: 0.5, magicGlow: 0.06, barkNormalScale: 0.85,
    foliageNormalScale: 0.6, barkRoughness: 0.86, foliageRoughness: 0.7, skyFill: 0.4,
  },
  'secret-grove': {
    barkTint: '#63503c', birchTint: '#dcd8c6', foliageTint: '#5f9057',
    sheenTint: '#9ccc8e', mossTint: '#4f8448', translucency: 0.33,
    hueVariation: 0.7, magicGlow: 0.16, barkNormalScale: 1.12,
    foliageNormalScale: 0.72, barkRoughness: 0.87, foliageRoughness: 0.75, skyFill: 0.3,
  },
  'sunlit-glade': {
    barkTint: '#8a6c4e', birchTint: '#f0e8d4', foliageTint: '#7cb45c',
    sheenTint: '#d4ec9e', mossTint: '#6a9a50', translucency: 0.55,
    hueVariation: 0.5, magicGlow: 0.02, barkNormalScale: 0.92,
    foliageNormalScale: 0.62, barkRoughness: 0.95, foliageRoughness: 0.82, skyFill: 0.42,
  },
  'whispering-brook': {
    barkTint: '#5e4c3a', birchTint: '#d8dcc8', foliageTint: '#619262',
    sheenTint: '#a4d8a8', mossTint: '#4c8450', translucency: 0.4,
    hueVariation: 0.68, magicGlow: 0.12, barkNormalScale: 1.08,
    foliageNormalScale: 0.7, barkRoughness: 0.85, foliageRoughness: 0.73, skyFill: 0.34,
  },
};

export function resolveVegetationStyle(
  areaId: string | undefined,
): WorldVegetationStyle {
  if (areaId && areaId in WORLD_VEGETATION_STYLES) {
    return WORLD_VEGETATION_STYLES[areaId as VegetationAreaId];
  }
  return WORLD_VEGETATION_STYLES['first-meadow'];
}

/**
 * Box-Projektion (harte Triplanar-Variante) für organische Volumen
 * ohne sinnvolle UVs (Icosahedron-Kronen/Büsche/Moos/Felsen): Je
 * Dreieck bestimmt die dominante Flächennormale die Projektionsebene,
 * UV = die beiden anderen Welt-/Lokal-Koordinaten in Metern pro
 * Kachel. Damit gibt es keine Pol-Klemmung (Icosahedron-UVs quetschen
 * die Textur an den Polen zu Matsch), keine gestreckten Flächen und
 * überall dieselbe Texeldichte. Nähte an Ebenenwechseln liegen auf
 * Dreieckskanten und fallen bei Foliage/Stein nicht auf, weil Albedo
 * und Vertexfarben dort ohnehin kleinteilig variieren.
 *
 * `seedOffset` verschiebt die Kachelphase deterministisch, damit
 * Varianten nicht dasselbe Texturstück zeigen.
 */
export function applyBoxProjectedUvs(
  geometry: THREE.BufferGeometry,
  tileMeters: number,
  seedOffset = 0,
): THREE.BufferGeometry {
  const geo = geometry.index ? geometry.toNonIndexed() : geometry;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const uvs = new Float32Array(pos.count * 2);
  const inv = 1 / Math.max(0.05, tileMeters);
  const offU = (seedOffset * 0.6180339887) % 1;
  const offV = (seedOffset * 0.3819660113) % 1;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const ab = new THREE.Vector3();
  const ac = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let t = 0; t + 2 < pos.count; t += 3) {
    a.fromBufferAttribute(pos, t);
    b.fromBufferAttribute(pos, t + 1);
    c.fromBufferAttribute(pos, t + 2);
    ab.subVectors(b, a);
    ac.subVectors(c, a);
    n.crossVectors(ab, ac);
    const ax = Math.abs(n.x);
    const ay = Math.abs(n.y);
    const az = Math.abs(n.z);
    for (let k = 0; k < 3; k++) {
      const p = k === 0 ? a : k === 1 ? b : c;
      let u: number;
      let v: number;
      if (ay >= ax && ay >= az) {
        u = p.x; v = p.z;
      } else if (ax >= az) {
        u = p.z; v = p.y;
      } else {
        u = p.x; v = p.y;
      }
      uvs[(t + k) * 2] = u * inv + offU;
      uvs[(t + k) * 2 + 1] = v * inv + offV;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Deterministische Instanz-Farbnuance: gleicher Seed => gleiche
 * Nuance (kein Flackern zwischen Sitzungen), begrenzte HSL-Streuung,
 * damit Bäume/Büsche/Steine nicht alle denselben Ton haben, aber
 * keiner aus der Weltpalette fällt.
 */
export function vegetationInstanceTint(
  seed: number,
  base = '#ffffff',
): THREE.Color {
  let state = (Math.floor(Math.abs(seed) * 1000) * 2654435761) >>> 0 || 1337;
  const rand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const color = new THREE.Color(base);
  color.offsetHSL(
    (rand() * 2 - 1) * 0.026,
    (rand() * 2 - 1) * 0.07,
    (rand() * 2 - 1) * 0.05,
  );
  // Warm/Kühl-Achse zusätzlich zur HSL-Streuung (sonnige vs.
  // schattige Standorte), begrenzt, damit keine Artfarbe kippt.
  const warm = (rand() * 2 - 1) * 0.045;
  color.r *= 1 + warm;
  color.b *= 1 - warm;
  return color;
}

function textureSet(kind: ProceduralSurfaceKind): ProceduralTextureSet | null {
  // Node-Tests haben kein Canvas; Materialien bleiben dann
  // Vertexfarben-/Farbmaterialien mit denselben PBR-Parametern.
  if (typeof document === 'undefined') return null;
  return getProceduralTextureSet(kind, 1, 1);
}

function applyTextureSet(
  material: THREE.MeshStandardMaterial,
  kind: ProceduralSurfaceKind,
  options: {
    map?: boolean;
    normalScale: number;
    aoIntensity: number;
  },
): void {
  const tex = textureSet(kind);
  if (!tex) return;
  if (options.map !== false) material.map = tex.map;
  material.normalMap = tex.normalMap;
  material.normalScale = new THREE.Vector2(
    options.normalScale,
    options.normalScale,
  );
  material.roughnessMap = tex.roughnessMap;
  // Integration (Paket A): Die Map deckt jetzt den vollen
  // Roughness-Bereich ab; Skalar auf das Map-Mittel normieren,
  // damit der eingestellte Zielwert im Mittel gilt statt
  // Zielwert × Map (zu glänzend).
  const roughAvg: Partial<Record<ProceduralSurfaceKind, number>> = {
    bark: 0.88, 'birch-bark': 0.75, foliage: 0.71, moss: 0.79, fur: 0.76,
  };
  const avg = roughAvg[kind];
  if (avg) {
    material.roughness = Math.max(
      0.05,
      Math.min(1.3, material.roughness / avg),
    );
  }
  material.aoMap = tex.aoMap;
  material.aoMapIntensity = options.aoIntensity;
}

export type BarkSpeciesKind =
  | 'oak'
  | 'birch'
  | 'blossom'
  | 'conifer'
  | 'willow'
  | 'generic';

export interface BarkMaterialOptions {
  species?: BarkSpeciesKind;
  areaId?: string;
  /** Überschreibt die Welt-Tönung (z. B. Blütenbaum-Rinde). */
  color?: string;
}

/**
 * Rindenmaterial je Art + Welt: Birke = helle Lentizellen-Rinde
 * (birch-bark, flacheres Relief, glatter), Eiche/Generisch = tiefe
 * Längsfurchen, Blütenbaum = dunklere, feinere Rinde. Vertexfarben
 * (Fuß-AO, Nord-Moos, Rinnen) bleiben aktiv.
 */
export function createBarkMaterial(
  options: BarkMaterialOptions = {},
): THREE.MeshStandardMaterial {
  const style = resolveVegetationStyle(options.areaId);
  const species = options.species ?? 'generic';
  const isBirch = species === 'birch';
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    color:
      options.color ??
      (isBirch
        ? style.birchTint
        : species === 'blossom'
          ? '#6b4e3e'
          : species === 'conifer'
            ? '#5d4634'
            : species === 'willow'
              ? '#6a563e'
              : style.barkTint),
    roughness: isBirch
      ? Math.max(0.72, style.barkRoughness - 0.1)
      : style.barkRoughness,
    metalness: 0,
    envMapIntensity: 0.35,
  });
  applyTextureSet(material, isBirch ? 'birch-bark' : 'bark', {
    // Birkenrelief ist flach; volle Normal-Stärke würde die
    // Lentizellen zu Kratern machen.
    normalScale: isBirch
      ? style.barkNormalScale * 0.45
      : style.barkNormalScale,
    aoIntensity: isBirch ? 0.45 : 0.58,
  });
  return material;
}

export interface CanopyMaterialOptions {
  areaId?: string;
  color?: string;
  /** Wind-/Transluzenz-Parameter; Defaults aus dem Weltstil. */
  shader?: FoliageShaderOptions;
  doubleSide?: boolean;
}

/**
 * Kronen-/Buschmaterial: Foliage-PBR (Albedo/Normal/Roughness/AO),
 * Sheen für Streiflicht auf Blättern, Gegenlicht-Transluzenz und
 * Weltpositions-Farbvariation gegen sichtbare Kachelung.
 */
export function createCanopyMaterial(
  options: CanopyMaterialOptions = {},
): THREE.MeshPhysicalMaterial {
  const style = resolveVegetationStyle(options.areaId);
  const material = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    color: options.color ?? style.foliageTint,
    roughness: style.foliageRoughness,
    metalness: 0,
    sheen: 0.4,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color(style.sheenTint),
    envMapIntensity: 0.58,
    side: options.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
  // AO bewusst niedriger als früher: Vertex-Tiefenstaffelung und
  // die dunklen Blattzwischenräume der Albedo dunkeln bereits ab;
  // volle AO obendrauf machte Kronen zu fast schwarzen Massen.
  applyTextureSet(material, 'foliage', {
    normalScale: style.foliageNormalScale,
    aoIntensity: 0.48,
  });
  applyFoliageShader(material, {
    windAmplitude: 0.04,
    windHeightMin: 0,
    windHeightMax: 1,
    flutterAmplitude: 0.008,
    translucency: style.translucency,
    hueVariation: style.hueVariation,
    skyFill: style.skyFill,
    ...options.shader,
  });
  return material;
}

/**
 * Einzelblatt-/Gras-/Farnmaterial: Vertexfarben tragen die echte
 * Farbe (Verlauf Basis→Spitze), die Foliage-Normal/Roughness/AO gibt
 * Blattader-Struktur, ohne die Farbe zu verfälschen (keine Albedo-Map,
 * weil Blatt-UVs 0..1 über ein einzelnes Blatt laufen).
 */
export function createLeafBladeMaterial(
  options: CanopyMaterialOptions & {
    roughness?: number;
    vertexColors?: boolean;
  } = {},
): THREE.MeshPhysicalMaterial {
  const style = resolveVegetationStyle(options.areaId);
  const material = new THREE.MeshPhysicalMaterial({
    vertexColors: options.vertexColors ?? true,
    color: options.color ?? '#ffffff',
    roughness: options.roughness ?? 0.74,
    metalness: 0,
    sheen: 0.38,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(style.sheenTint),
    envMapIntensity: 0.4,
    side: THREE.DoubleSide,
  });
  applyTextureSet(material, 'foliage', {
    map: false,
    normalScale: style.foliageNormalScale * 0.7,
    aoIntensity: 0.34,
  });
  applyFoliageShader(material, {
    windAmplitude: 0.05,
    windHeightMin: 0,
    windHeightMax: 1,
    flutterAmplitude: 0.012,
    translucency: Math.min(0.65, style.translucency + 0.14),
    hueVariation: style.hueVariation * 0.7,
    skyFill: style.skyFill * 0.85,
    ...options.shader,
  });
  return material;
}

/** Moos: samtig-matt, starke AO in den Polstern, Welt-Tönung. */
export function createMossMaterial(
  options: { areaId?: string; color?: string } = {},
): THREE.MeshStandardMaterial {
  const style = resolveVegetationStyle(options.areaId);
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    color: options.color ?? style.mossTint,
    roughness: 0.96,
    metalness: 0,
    envMapIntensity: 0.25,
  });
  applyTextureSet(material, 'moss', { normalScale: 0.9, aoIntensity: 0.78 });
  return material;
}

export interface PetalMaterialOptions {
  color: string;
  areaId?: string;
  /** Magisches Eigenleuchten; wird auf dezente Werte gedeckelt. */
  glow?: number;
  vertexColors?: boolean;
  roughness?: number;
}

/**
 * Blütenblattmaterial: seidiges Sheen, feine Ader-Normal, starke
 * Gegenlicht-Transluzenz. Eigenleuchten nur dezent (magische Arten),
 * gedeckelt, damit Blüten nicht zur Lichtquelle werden.
 */
export function createPetalMaterial(
  options: PetalMaterialOptions,
): THREE.MeshPhysicalMaterial {
  const style = resolveVegetationStyle(options.areaId);
  const glow = THREE.MathUtils.clamp(
    options.glow ?? style.magicGlow * 0.5,
    0,
    0.5,
  );
  const material = new THREE.MeshPhysicalMaterial({
    vertexColors: options.vertexColors ?? false,
    color: options.color,
    roughness: options.roughness ?? 0.46,
    metalness: 0,
    sheen: 0.45,
    sheenRoughness: 0.62,
    sheenColor: new THREE.Color(options.color).lerp(
      new THREE.Color('#ffffff'),
      0.35,
    ),
    emissive: new THREE.Color(options.color),
    emissiveIntensity: glow,
    envMapIntensity: 0.5,
    side: THREE.DoubleSide,
  });
  applyTextureSet(material, 'foliage', {
    map: false,
    normalScale: 0.16,
    aoIntensity: 0.25,
  });
  applyFoliageShader(material, {
    windAmplitude: 0.008,
    windHeightMin: -0.05,
    windHeightMax: 0.15,
    flutterAmplitude: 0.004,
    translucency: 0.58,
    hueVariation: 0.18,
  });
  return material;
}

/**
 * Pilzhut: glatt-feuchte Cuticula (niedrige Roughness + leichter
 * Clearcoat), dezentes Leuchten nur in magischen Welten/Arten.
 * Vertexfarben tragen Verlauf + Flocken.
 */
export function createMushroomCapMaterial(
  options: {
    color?: string;
    areaId?: string;
    glow?: number;
    vertexColors?: boolean;
  } = {},
): THREE.MeshPhysicalMaterial {
  const style = resolveVegetationStyle(options.areaId);
  const color = options.color ?? '#b0563e';
  const glow = THREE.MathUtils.clamp(
    options.glow ?? style.magicGlow,
    0,
    0.4,
  );
  const material = new THREE.MeshPhysicalMaterial({
    vertexColors: options.vertexColors ?? true,
    color,
    roughness: 0.42,
    metalness: 0,
    clearcoat: 0.35,
    clearcoatRoughness: 0.5,
    sheen: 0.18,
    sheenRoughness: 0.8,
    emissive: new THREE.Color(color),
    emissiveIntensity: glow,
    envMapIntensity: 0.55,
  });
  applyTextureSet(material, 'moss', {
    map: false,
    normalScale: 0.18,
    aoIntensity: 0.3,
  });
  return material;
}

/** Pilzstiel/Lamellen: faserig-matt, warm-hell, kein Glanz. */
export function createMushroomStemMaterial(
  options: { color?: string; vertexColors?: boolean } = {},
): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    vertexColors: options.vertexColors ?? true,
    color: options.color ?? '#e3d5bc',
    roughness: 0.88,
    metalness: 0,
    envMapIntensity: 0.3,
  });
  applyTextureSet(material, 'fur', {
    map: false,
    normalScale: 0.22,
    aoIntensity: 0.35,
  });
  return material;
}

/**
 * Geteilte Materialien für Szenerie-Komponenten, die viele gleichartige
 * Meshes rendern (Welt-Bäume/Büsche): ein Material je
 * (Art, Welt, Farbe) statt eines neuen Materials pro Mesh/Render.
 * Bewusst nie disposed – Lebensdauer = App, Anzahl durch die
 * Farbpalette der Welten begrenzt. Das spart Programm-/Uniform-
 * Wechsel und hält die Shader-Variante (Wind/Transluzenz/Hue)
 * überall identisch.
 */
const sharedMaterialCache = new Map<string, THREE.Material>();

function shared<T extends THREE.Material>(key: string, create: () => T): T {
  const existing = sharedMaterialCache.get(key);
  if (existing) return existing as T;
  const material = create();
  sharedMaterialCache.set(key, material);
  return material;
}

export function sharedBarkMaterial(
  areaId: string,
  species: BarkSpeciesKind = 'generic',
  color?: string,
): THREE.MeshStandardMaterial {
  return shared(`bark:${areaId}:${species}:${color ?? ''}`, () =>
    createBarkMaterial({ areaId, species, color }),
  );
}

export function sharedCanopyMaterial(
  areaId: string,
  color?: string,
  shader?: FoliageShaderOptions,
): THREE.MeshPhysicalMaterial {
  // Shader-Parameter gehören in den Cache-Key, sonst gewinnt der
  // erste Aufruf pro area+color und andere Wind-Einstellungen
  // (Büsche/Ranken mit niedriger Höhe) werden still ignoriert.
  const shaderKey = shader
    ? `${shader.windAmplitude ?? ''}:${shader.windHeightMin ?? ''}:${shader.windHeightMax ?? ''}:${shader.flutterAmplitude ?? ''}`
    : '';
  return shared(`canopy:${areaId}:${color ?? ''}:${shaderKey}`, () =>
    createCanopyMaterial({
      areaId,
      color,
      doubleSide: true,
      shader: {
        windAmplitude: 0.04,
        windHeightMin: 1.6,
        windHeightMax: 4.6,
        flutterAmplitude: 0.009,
        ...shader,
      },
    }),
  );
}

export function sharedLeafBladeMaterial(
  areaId: string,
  color = '#ffffff',
  vertexColors = true,
): THREE.MeshPhysicalMaterial {
  return shared(`leaf:${areaId}:${color}:${vertexColors}`, () =>
    createLeafBladeMaterial({
      areaId,
      color,
      vertexColors,
      shader: {
        windAmplitude: 0.035,
        windHeightMin: 0.03,
        windHeightMax: 0.6,
        flutterAmplitude: 0.008,
      },
    }),
  );
}

export function sharedMossMaterial(
  areaId: string,
  color?: string,
): THREE.MeshStandardMaterial {
  return shared(`moss:${areaId}:${color ?? ''}`, () =>
    createMossMaterial({ areaId, color }),
  );
}

/** Nur für Tests: Cache-Größe/Determinismus prüfen. */
export function sharedVegetationMaterialCount(): number {
  return sharedMaterialCache.size;
}

export function sharedPetalMaterial(
  areaId: string,
  color = '#ffffff',
): THREE.MeshPhysicalMaterial {
  return shared(`petal:${areaId}:${color}`, () =>
    createPetalMaterial({
      areaId,
      color,
      vertexColors: true,
      roughness: 0.56,
      glow: resolveVegetationStyle(areaId).magicGlow * 0.6,
    }),
  );
}

/**
 * Blattspray-Materialien (Rekonstruktion): Alpha-Karten der
 * Kronen-Spray-Schale. Wind-Amplitude ist fix 0,04 in Farb- und
 * Tiefenmaterial, damit Schatten und Karten nicht auseinanderwandern
 * (die Depth-Signatur übergibt keine Amplitude).
 */
export const LEAF_SPRAY_WIND_AMPLITUDE = 0.04;
export const LEAF_SPRAY_ALPHA_TEST = 0.42;

export interface LeafSprayMaterialOptions {
  areaId?: string;
  species?: BotanicalLeafSpraySpecies;
  color?: string;
  shader?: FoliageShaderOptions;
}

export function createLeafSprayMaterial(
  options: LeafSprayMaterialOptions = {},
): THREE.MeshPhysicalMaterial {
  const style = resolveVegetationStyle(options.areaId);
  const species = options.species ?? 'generic';
  const material = new THREE.MeshPhysicalMaterial({
    vertexColors: true,
    color: options.color ?? style.foliageTint,
    roughness: style.foliageRoughness,
    metalness: 0,
    sheen: 0.4,
    sheenRoughness: 0.7,
    sheenColor: new THREE.Color(style.sheenTint),
    envMapIntensity: 0.5,
    side: THREE.DoubleSide,
    alphaTest: LEAF_SPRAY_ALPHA_TEST,
  });
  if (typeof document !== 'undefined') {
    material.map = getBotanicalLeafSprayTextureSet(species).map;
  }
  applyFoliageShader(material, {
    windAmplitude: LEAF_SPRAY_WIND_AMPLITUDE,
    windHeightMin: 1.6,
    windHeightMax: 4.6,
    flutterAmplitude: 0.009,
    translucency: style.translucency,
    hueVariation: style.hueVariation,
    skyFill: style.skyFill,
    ...options.shader,
  });
  return material;
}

export function sharedLeafSprayMaterial(
  areaId: string,
  species: BotanicalLeafSpraySpecies = 'generic',
  color?: string,
): THREE.MeshPhysicalMaterial {
  return shared(`spray:${areaId}:${species}:${color ?? ''}`, () =>
    createLeafSprayMaterial({ areaId, species, color }),
  );
}

export function sharedLeafSprayDepthMaterial(
  species: BotanicalLeafSpraySpecies = 'generic',
  windHeightMin = 1.6,
  windHeightMax = 4.6,
): THREE.MeshDepthMaterial {
  return shared(
    `spray-depth:${species}:${windHeightMin}:${windHeightMax}`,
    () =>
      createFoliageDepthMaterial(
        typeof document === 'undefined'
          ? null
          : getBotanicalLeafSprayTextureSet(species).map,
        LEAF_SPRAY_ALPHA_TEST,
        {
          windAmplitude: LEAF_SPRAY_WIND_AMPLITUDE,
          windHeightMin,
          windHeightMax,
          flutterAmplitude: 0.009,
        },
      ),
  );
}
