import type { AreaId } from '../storage/saveSchema';
import type { PropSurfaceKind } from './props/propMaterialSpecs';

/**
 * monumentRuins.ts — reine, deterministische Logik für Paket B
 * (Monument-Varianten & Ruinen-Varianten).
 *
 * Vorher stand in jeder Welt derselbe Fern-Bogen („Monument“) und die
 * Archäologie-Ruinen wiederholten vier Modelle je zweimal. Jetzt:
 * - 5 echte Monument-Bauformen, deterministisch je Standort/Seed
 *   ausgewählt (keine bloßen Farbvarianten, keine Zufallswechsel).
 * - 8 unterschiedliche Ruinen-Entwürfe (einer je Fundort) plus
 *   differenzierte Ambient-Ruinen, mit standortfestem
 *   Verwitterungs-/Materialprofil.
 * - Kollisionen kommen aus derselben Spezifikation wie das Rendering,
 *   damit Form und Collider je Variante übereinstimmen.
 * Keine Allokationen pro Frame: alle Listen entstehen einmalig.
 */

export type MonumentVariant =
  | 'obelisk'
  | 'stone-circle'
  | 'guardian-statue'
  | 'fountain-columns'
  | 'ruin-arch';

export const MONUMENT_VARIANTS: ReadonlyArray<MonumentVariant> = [
  'obelisk',
  'stone-circle',
  'guardian-statue',
  'fountain-columns',
  'ruin-arch',
];

/** Stabiler String-Hash (FNV-1a) — gleiche Eingabe, gleiche Variante. */
export function monumentSeedHash(seed: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  h ^= h >> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >> 15;
  return h >>> 0;
}

/**
 * Explizite Monument-Zuordnung je Welt (Paket D, Punkt 11).
 *
 * Vorher entschied ein Hash über die Bauform: Das ergab zwar alle
 * 5 Formen, aber 3× denselben Steinkreis (u. a. in den beiden
 * zuerst besuchten Welten) und nur je 1× Obelisk/Bogen — zusammen
 * mit der kleinen Fern-Größe und identischem Grau wirkte es wie
 * „immer dasselbe Monument“. Die Zuordnung ist jetzt kuratiert und
 * balanciert (max. 2× je Form, thematisch zur Welt) und hängt nicht
 * mehr an Koordinaten, die bei Layout-Korrekturen kippen könnten.
 */
export const MONUMENT_VARIANT_BY_AREA: Record<AreaId, MonumentVariant> = {
  // Willkommensbogen am Horizont der ersten Wiese.
  'first-meadow': 'ruin-arch',
  // Wächter-Eule über dem Erinnerungswald.
  'memory-forest': 'guardian-statue',
  // Obelisk als Abendsonnen-Zeiger.
  'evening-field': 'obelisk',
  // Steinkreis unter den Sternen.
  'star-garden': 'stone-circle',
  // Brunnen-Säulen beim Gewächshaus (Wasser für die Pflanzen).
  greenhouse: 'fountain-columns',
  // Zweite Wächter-Eule am Baumhaus (dort lebt die Eule).
  treehouse: 'guardian-statue',
  // Steinkreis um die verborgene Quelle.
  'secret-grove': 'stone-circle',
  // Heller Obelisk auf der Sonnenlichtung.
  'sunlit-glade': 'obelisk',
  // Brunnen am Flüsterbach.
  'whispering-brook': 'fountain-columns',
};

export function getMonumentVariant(
  areaId: AreaId,
  // Koordinaten bleiben Teil der Signatur (Aufrufer/Tests), die
  // Bauform ist aber standortfest je Welt zugeordnet.
  _x?: number,
  _z?: number,
): MonumentVariant {
  return MONUMENT_VARIANT_BY_AREA[areaId];
}

/**
 * Sichtbare Fern-Größe je Welt: Die Monumente stehen 25–36 m vom
 * Zentrum und waren nur 2–3,6 m hoch — aus der Spielzone kaum als
 * unterschiedliche Silhouetten erkennbar. Skalen 1,55–2,05 machen
 * sie zu echten Landmarken (3,5–7 m) und unterscheiden zusätzlich
 * die Wiederholungen derselben Bauform. Collider werden mit
 * derselben Skala erzeugt (getMonumentColliders).
 */
export const MONUMENT_SCALE_BY_AREA: Record<AreaId, number> = {
  'first-meadow': 1.9,
  'memory-forest': 1.7,
  'evening-field': 2.05,
  'star-garden': 1.8,
  greenhouse: 1.55,
  treehouse: 1.6,
  'secret-grove': 1.65,
  'sunlit-glade': 1.85,
  'whispering-brook': 1.75,
};

export function getMonumentScale(areaId: AreaId): number {
  return MONUMENT_SCALE_BY_AREA[areaId];
}

/**
 * Material-/Stilprofil je Bauform: Vorher teilten alle fünf Formen
 * dieselben Grautöne, denselben Sockel und dasselbe Moos, sodass
 * sie aus der Ferne gleich wirkten. Jetzt hat jede Form eigenes
 * Steinmaterial (Kalkstein, Basalt, Sandstein, Marmor, Granit),
 * eigenes Moos und eine eigene Akzentfarbe.
 */
export interface MonumentStyle {
  /** Stein-Tönung, in die alle Steinfarben der Form geblendet werden. */
  stoneTint: string;
  /** Moosfarbe der Form. */
  mossTint: string;
  /** Akzent (Bänder, Kapitelle, Verzierungen). */
  accentTint: string;
  /** Oberflächenrauheit des Steins. */
  roughness: number;
  /**
   * Echte Steinart der Bauform (Textur-/PBR-Profil aus
   * propMaterialSpecs). Vorher nutzten alle Formen dieselbe
   * generische Stein-Textur und unterschieden sich nur in der
   * Tönung — Sandstein/Granit/Marmor waren nur Kommentare.
   */
  surface: PropSurfaceKind;
  /** Akzentmaterial (Bronze-Bänder, Gold-Pyramidion, Marmor-Kapitelle). */
  accentSurface: PropSurfaceKind;
  /** 0..1 Verwitterung der Form (Relief/Roughness/AO). */
  weathering: number;
}

export const MONUMENT_STYLES: Record<MonumentVariant, MonumentStyle> = {
  obelisk: {
    stoneTint: '#c8a877', // warmer Sandstein
    mossTint: '#7d9a55',
    accentTint: '#8a6f3f',
    roughness: 0.86,
    surface: 'sandstone', accentSurface: 'bronze', weathering: 0.45,
  },
  'stone-circle': {
    stoneTint: '#7e8a94', // blaugrauer Granit
    mossTint: '#5d8a5f',
    accentTint: '#a8b8c4',
    roughness: 0.95,
    surface: 'granite', accentSurface: 'stone', weathering: 0.85,
  },
  'guardian-statue': {
    stoneTint: '#8a9484', // moosgrüner Kalkstein
    mossTint: '#4d7a4a',
    accentTint: '#6e7d68',
    roughness: 0.92,
    surface: 'limestone', accentSurface: 'bronze', weathering: 0.75,
  },
  'fountain-columns': {
    stoneTint: '#d8d2c4', // heller Marmor
    mossTint: '#6d9a7d',
    accentTint: '#b8a888',
    roughness: 0.68,
    surface: 'marble', accentSurface: 'brass', weathering: 0.25,
  },
  'ruin-arch': {
    stoneTint: '#a88a72', // verwitterter rötlicher Stein
    mossTint: '#7d8a4f',
    accentTint: '#8a6a52',
    roughness: 0.97,
    surface: 'stone', accentSurface: 'sandstone', weathering: 0.95,
  },
};

/**
 * Fern-Pavillon: stand in jeder Welt als identisches Modell (nur
 * Dachfarbe wechselte) und dominierte die Fern-Kulisse. Die Skala
 * je Welt bricht die Wiederholung auf; Collider folgen derselben
 * Skala (OuterWorldScenery.getOuterWorldColliders).
 */
export const PAVILION_SCALE_BY_AREA: Record<AreaId, number> = {
  'first-meadow': 1.15,
  'memory-forest': 0.92,
  'evening-field': 1.05,
  'star-garden': 0.88,
  greenhouse: 0.85,
  treehouse: 1.2,
  'secret-grove': 0.95,
  'sunlit-glade': 1.1,
  'whispering-brook': 1.0,
};

export function getPavilionScale(areaId: AreaId): number {
  return PAVILION_SCALE_BY_AREA[areaId];
}

export interface MonumentColliderCircle {
  x: number;
  z: number;
  radius: number;
  height: number;
}

interface LocalCollider {
  lx: number;
  lz: number;
  radius: number;
  height: number;
}

/**
 * Lokale Collider je Bauform (Monument-Gruppe, rotY um Y).
 * - Obelisk: Schaft + 4 Poller an den Stufenecken.
 * - Steinkreis: 8 Ringsteine, Eingangslücke nach +Z, Mitte begehbar.
 * - Statue: Sockel + 2 seitliche Urnen.
 * - Brunnen: Becken + 4 Ecksäulen.
 * - Bogen: beide Pfeiler, Öffnung darunter begehbar.
 */
export const MONUMENT_LOCAL_COLLIDERS: Record<
  MonumentVariant,
  ReadonlyArray<LocalCollider>
> = {
  obelisk: [
    { lx: 0, lz: 0, radius: 0.62, height: 3.4 },
    { lx: -1.08, lz: -1.08, radius: 0.17, height: 0.62 },
    { lx: 1.08, lz: -1.08, radius: 0.17, height: 0.62 },
    { lx: -1.08, lz: 1.08, radius: 0.17, height: 0.62 },
    { lx: 1.08, lz: 1.08, radius: 0.17, height: 0.62 },
  ],
  'stone-circle': Array.from({ length: 9 }, (_, i) => {
    const a = (i / 9) * Math.PI * 2 + Math.PI / 2;
    return { lx: Math.cos(a) * 1.55, lz: Math.sin(a) * 1.55, radius: 0.36, height: 1.9 };
    // i=0 läge bei +Z (Eingang) und wird unten ausgelassen.
  }).filter((_, i) => i !== 0),
  'guardian-statue': [
    { lx: 0, lz: 0, radius: 0.8, height: 2.7 },
    { lx: -1.18, lz: 0.38, radius: 0.26, height: 0.72 },
    { lx: 1.18, lz: 0.38, radius: 0.26, height: 0.72 },
  ],
  'fountain-columns': [
    { lx: 0, lz: 0, radius: 1.14, height: 0.92 },
    { lx: -1.42, lz: -1.42, radius: 0.21, height: 2.2 },
    { lx: 1.42, lz: -1.42, radius: 0.21, height: 2.2 },
    { lx: -1.42, lz: 1.42, radius: 0.21, height: 1.35 },
    { lx: 1.42, lz: 1.42, radius: 0.21, height: 2.2 },
  ],
  'ruin-arch': [
    { lx: -1.45, lz: 0, radius: 0.38, height: 2.1 },
    { lx: 1.45, lz: 0, radius: 0.38, height: 2.1 },
  ],
};

/** Welt-Collider eines Monuments (Rotation + Skala wie die Render-Gruppe). */
export function getMonumentColliders(
  variant: MonumentVariant,
  x: number,
  z: number,
  rotY: number,
  scale = 1,
): MonumentColliderCircle[] {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  return MONUMENT_LOCAL_COLLIDERS[variant].map((c) => ({
    x: x + (c.lx * cos + c.lz * sin) * scale,
    z: z + (-c.lx * sin + c.lz * cos) * scale,
    radius: c.radius * scale,
    height: c.height * scale,
  }));
}

/* ------------------------------------------------------------------ */
/* Ruinen-Entwürfe (Archäologie): jeder Fundort ein eigenes Modell     */
/* ------------------------------------------------------------------ */

export type RuinDesign =
  | 'rose-column'
  | 'sunken-gateway'
  | 'slate-calendar'
  | 'star-mosaic'
  | 'clay-lectern'
  | 'stele-figure'
  | 'birch-arch'
  | 'spiral-mosaic';

/**
 * Boden-Einpassung je Entwurf: Vorher lagen fast alle Ruinen auf
 * denselben vier grauen Platten — das war die sichtbarste
 * Wiederholung. Jetzt hat jeder Entwurf seine eigene Basis
 * (Platten nur noch bei der Säule, sonst Kiesbett, Steinring,
 * Erdwall, Holzpodest oder gar keine Basis).
 */
export type RuinBaseKind =
  | 'slabs'
  | 'gravel-bed'
  | 'stone-ring'
  | 'earth-mound'
  | 'wood-deck'
  | 'none';

export interface RuinWeathering {
  /** Stein-/Materialtönung des Entwurfs. */
  tint: string;
  /** 0..1 — steuert Moosmenge/-dichte. */
  moss: number;
  /** Gesamtmaßstab (Größenunterschiede je Standort). */
  scale: number;
  /** Feste Ausrichtung je Standort. */
  rotY: number;
  /** Seed für Trümmer-/Moosverteilung. */
  seed: number;
  /** Boden-Einpassung des Entwurfs. */
  baseKind: RuinBaseKind;
  /** Trümmermenge (0..8) — stark verwitterte Entwürfe streuen mehr. */
  rubbleCount: number;
  /** Echte Materialart des Entwurfs (Textur/PBR, propMaterialSpecs). */
  surface: PropSurfaceKind;
  /** Akzentmaterial (Mosaik, Holzpodest, Birkenstämme …). */
  accentSurface: PropSurfaceKind;
}

const RUIN_PROFILES: Record<
  RuinDesign,
  {
    tint: string;
    moss: number;
    scale: number;
    baseKind: RuinBaseKind;
    rubbleCount: number;
    surface: PropSurfaceKind;
    accentSurface: PropSurfaceKind;
  }
> = {
  'rose-column': { tint: '#b3a58c', moss: 0.45, scale: 1.08, baseKind: 'slabs', rubbleCount: 5, surface: 'sandstone', accentSurface: 'terracotta' },
  'sunken-gateway': { tint: '#6d7d6a', moss: 0.85, scale: 1.22, baseKind: 'earth-mound', rubbleCount: 8, surface: 'stone', accentSurface: 'moss' },
  'slate-calendar': { tint: '#4c545e', moss: 0.25, scale: 0.94, baseKind: 'gravel-bed', rubbleCount: 3, surface: 'slate', accentSurface: 'bronze' },
  'star-mosaic': { tint: '#8d99a8', moss: 0.3, scale: 1.14, baseKind: 'stone-ring', rubbleCount: 2, surface: 'granite', accentSurface: 'ceramic' },
  'clay-lectern': { tint: '#b07a56', moss: 0.12, scale: 0.86, baseKind: 'wood-deck', rubbleCount: 2, surface: 'terracotta', accentSurface: 'wood-dark' },
  'stele-figure': { tint: '#7d8f7a', moss: 0.65, scale: 1.12, baseKind: 'stone-ring', rubbleCount: 4, surface: 'limestone', accentSurface: 'stone' },
  'birch-arch': { tint: '#c2b8a2', moss: 0.35, scale: 1.28, baseKind: 'gravel-bed', rubbleCount: 4, surface: 'birch-bark', accentSurface: 'wood-weathered' },
  'spiral-mosaic': { tint: '#6d7f78', moss: 0.55, scale: 1.06, baseKind: 'none', rubbleCount: 6, surface: 'slate', accentSurface: 'ceramic' },
};

/** Standortfestes Verwitterungsprofil (deterministisch aus der ID). */
export function getRuinWeathering(
  design: RuinDesign,
  siteId: string,
): RuinWeathering {
  const profile = RUIN_PROFILES[design];
  const seed = monumentSeedHash(`ruin:${siteId}`);
  const jitter = ((seed % 1000) / 1000 - 0.5) * 0.06;
  return {
    tint: profile.tint,
    moss: profile.moss,
    scale: profile.scale + jitter,
    // Begrenzte Drehung, damit Front/Relief lesbar zum Weg zeigen.
    rotY: ((seed >> 8) % 120) / 100 - 0.6,
    seed,
    baseKind: profile.baseKind,
    rubbleCount: profile.rubbleCount,
    surface: profile.surface,
    accentSurface: profile.accentSurface,
  };
}

/* ------------------------------------------------------------------ */
/* Ambient-Ruinen: gemeinsame Spezifikation für Rendering + Kollision  */
/* ------------------------------------------------------------------ */

/** Memory Forest: eingestürztes Tor (ein Pfeiler gebrochen, Sturz am Boden). */
export const MEMORY_FOREST_RUIN = {
  x: -8.8,
  z: 0.2,
  rotY: 0.72,
  pierOffset: 1.05,
  pierRadius: 0.3,
  tallPierHeight: 1.9,
  brokenPierHeight: 1.05,
  fallenLintel: { lx: 0.1, lz: 0.72, radius: 0.42, height: 0.34 },
} as const;

/** Secret Grove: zwei bewusst verschiedene Ruinen (Säule vs. Nischenpfeiler). */
export const SECRET_GROVE_RUINS = [
  { x: -7.8, z: 1.4, height: 2.1, kind: 'fluted-column' as const, radius: 0.34 },
  { x: 7.9, z: -1.6, height: 1.55, kind: 'niche-pier' as const, radius: 0.38 },
] as const;

/** Sunlit Glade: zwei Trockenmauer-Abschnitte unterschiedlicher Bauart. */
export const SUNLIT_GLADE_WALLS = [
  { x: 6.8, z: -2.9, rotY: 0.42, height: 0.58, kind: 'coped' as const },
  { x: 3.6, z: -1.9, rotY: 0.42, height: 0.4, kind: 'collapsed' as const },
] as const;

/**
 * Materialprofile der Ambient-Ruinen (Paket D, Punkt 12): Vorher
 * teilten sich alle Ambient-Ruinen dieselben Graugrün-Töne. Jetzt:
 * dunkler Wald-Basalt (Memory Forest), heller Kalkstein vs.
 * dunkler Schiefer (Secret Grove), heller Kalk vs. roter Sandstein
 * (Sunlit Glade) — Umgebungseinpassung statt Einheitsgrau.
 */
export const AMBIENT_RUIN_MATERIALS = {
  memoryForestGate: { stone: '#5d685f', stoneAlt: '#68736a', cap: '#778275', moss: '#52703f', surface: 'granite' as PropSurfaceKind, weathering: 0.85 },
  secretGroveColumn: { stone: '#c9c2ae', stoneAlt: '#b8b09a', cap: '#d8d0ba', moss: '#6d8a56', surface: 'limestone' as PropSurfaceKind, weathering: 0.7 },
  secretGroveNichePier: { stone: '#4c565e', stoneAlt: '#5d686e', cap: '#6d7a82', moss: '#4d7a52', surface: 'slate' as PropSurfaceKind, weathering: 0.8 },
  sunlitCopedWall: ['#c9c2b2', '#b8b09e', '#d4ccba', '#a89f8c'],
  sunlitCollapsedWall: ['#b08a68', '#9a7558', '#c09a76', '#8a6a4e'],
} as const;
