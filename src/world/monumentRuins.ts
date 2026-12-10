import type { AreaId } from '../storage/saveSchema';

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
 * Deterministische Monument-Auswahl je Welt + Standort. Koordinaten
 * werden auf 0,5 m gerundet, damit kleine Layout-Korrekturen die
 * Bauform nicht kippen.
 */
export function getMonumentVariant(
  areaId: AreaId,
  x: number,
  z: number,
): MonumentVariant {
  // Seed-Version 7: verteilt alle 5 Bauformen über die 9 Welten
  // (max. 2× dieselbe Form), statt zufällig nur 3 Formen zu treffen.
  const seed = `monument7:${areaId}:${Math.round(x * 2)}:${Math.round(z * 2)}`;
  return MONUMENT_VARIANTS[monumentSeedHash(seed) % MONUMENT_VARIANTS.length];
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

/** Welt-Collider eines Monuments (Rotation wie die Render-Gruppe). */
export function getMonumentColliders(
  variant: MonumentVariant,
  x: number,
  z: number,
  rotY: number,
): MonumentColliderCircle[] {
  const cos = Math.cos(rotY);
  const sin = Math.sin(rotY);
  return MONUMENT_LOCAL_COLLIDERS[variant].map((c) => ({
    x: x + c.lx * cos + c.lz * sin,
    z: z - c.lx * sin + c.lz * cos,
    radius: c.radius,
    height: c.height,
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
}

const RUIN_PROFILES: Record<
  RuinDesign,
  { tint: string; moss: number; scale: number }
> = {
  'rose-column': { tint: '#a79f8f', moss: 0.45, scale: 1.0 },
  'sunken-gateway': { tint: '#7e8a7c', moss: 0.85, scale: 1.08 },
  'slate-calendar': { tint: '#5d646e', moss: 0.25, scale: 0.96 },
  'star-mosaic': { tint: '#8d99a8', moss: 0.3, scale: 1.02 },
  'clay-lectern': { tint: '#b07a56', moss: 0.12, scale: 0.9 },
  'stele-figure': { tint: '#8a9484', moss: 0.65, scale: 1.05 },
  'birch-arch': { tint: '#b3aa97', moss: 0.35, scale: 1.12 },
  'spiral-mosaic': { tint: '#7d8b84', moss: 0.55, scale: 1.0 },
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
