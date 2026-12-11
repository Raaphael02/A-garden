import type { AreaId } from '../storage/saveSchema';
import type { ProceduralSurfaceKind } from './proceduralTextures';

/**
 * Boden-Identität je Welt (Paket E: Textur-Audit + Welten-Identität).
 *
 * Vorher nutzte das Terrain in ALLEN Areas dieselbe 'meadow'-Textur
 * (Repeat 40×40 = 5,25 m/Kachel auf 210 m) plus denselben
 * Moos/Klee/Lehm-Shader – Sternengarten- und Gewächshaus-Boden waren
 * texturseitig Wiese, nur die Vertex-Farben unterschieden die Welten.
 * Jetzt hat jede Welt eigenes Oberflächenmaterial, eigene
 * Kachelgröße (Weltmaß statt Einheits-Repeat), Reliefstärke und
 * Shader-Akzente. Die Albedo aller Kinds ist ein neutraler
 * Multiplikator nahe 1, Vertex-Farben bleiben die Grundfarbe.
 */
export interface AreaGroundProfile {
  /** Beschreibung für Audit/Doku. */
  identity: string;
  textureKind: ProceduralSurfaceKind;
  /** Kachelgröße in Metern (Terrain ist 210 m breit). */
  tileMeters: number;
  normalScale: number;
  roughness: number;
  aoMapIntensity: number;
  /** Shader-Akzentstärken 0..1 (Moos-Taschen / Klee / Erdflecken). */
  mossAccent: number;
  cloverAccent: number;
  earthAccent: number;
}

export const AREA_GROUND_PROFILES: Record<AreaId, AreaGroundProfile> = {
  'first-meadow': {
    identity: 'Üppige Wiese mit Klee und feuchten Moosmulden',
    textureKind: 'meadow',
    tileMeters: 5.25,
    normalScale: 0.62,
    roughness: 0.92,
    aoMapIntensity: 0.35,
    mossAccent: 1,
    cloverAccent: 1,
    earthAccent: 1,
  },
  'memory-forest': {
    identity: 'Tiefer Waldboden: Moospolster statt Rasen, kaum Klee',
    textureKind: 'moss',
    tileMeters: 4.2,
    normalScale: 0.78,
    roughness: 0.96,
    aoMapIntensity: 0.5,
    mossAccent: 1,
    cloverAccent: 0.15,
    earthAccent: 0.7,
  },
  'evening-field': {
    identity: 'Trockenes, goldenes Feld: Erde/Gräser, wenig Moos',
    textureKind: 'earth',
    tileMeters: 6.0,
    normalScale: 0.55,
    roughness: 0.97,
    aoMapIntensity: 0.4,
    mossAccent: 0.2,
    cloverAccent: 0.3,
    earthAccent: 1,
  },
  treehouse: {
    identity: 'Wurzelboden unter der Eiche: Lauberde mit Moosrändern',
    textureKind: 'earth',
    tileMeters: 4.6,
    normalScale: 0.68,
    roughness: 0.95,
    aoMapIntensity: 0.48,
    mossAccent: 0.65,
    cloverAccent: 0.25,
    earthAccent: 0.9,
  },
  'star-garden': {
    identity: 'Kühle Schieferterrasse statt Wiese, kein Klee/Moos-Akzent',
    textureKind: 'slate',
    tileMeters: 7.0,
    normalScale: 0.5,
    roughness: 0.82,
    aoMapIntensity: 0.42,
    mossAccent: 0.1,
    cloverAccent: 0,
    earthAccent: 0.15,
  },
  greenhouse: {
    identity: 'Feuchte Gewächshaus-Erde statt Außenwiese',
    textureKind: 'earth',
    tileMeters: 3.8,
    normalScale: 0.6,
    roughness: 0.9,
    aoMapIntensity: 0.45,
    mossAccent: 0.55,
    cloverAccent: 0.1,
    earthAccent: 0.8,
  },
  'secret-grove': {
    identity: 'Quelllichtung: sattes Moos, feuchte Senken',
    textureKind: 'moss',
    tileMeters: 4.8,
    normalScale: 0.72,
    roughness: 0.94,
    aoMapIntensity: 0.48,
    mossAccent: 1,
    cloverAccent: 0.4,
    earthAccent: 0.4,
  },
  'sunlit-glade': {
    identity: 'Helle Birkenwiese, feinere Kachelung, viel Klee',
    textureKind: 'meadow',
    tileMeters: 4.4,
    normalScale: 0.52,
    roughness: 0.9,
    aoMapIntensity: 0.3,
    mossAccent: 0.35,
    cloverAccent: 1,
    earthAccent: 0.5,
  },
  'whispering-brook': {
    identity: 'Moosiges Bachtal mit Kies-/Erdsäumen',
    textureKind: 'moss',
    tileMeters: 5.6,
    normalScale: 0.7,
    roughness: 0.93,
    aoMapIntensity: 0.46,
    mossAccent: 0.9,
    cloverAccent: 0.2,
    earthAccent: 0.85,
  },
};

export function getAreaGroundProfile(areaId: AreaId): AreaGroundProfile {
  return AREA_GROUND_PROFILES[areaId] ?? AREA_GROUND_PROFILES['first-meadow'];
}

/** Repeat aus Weltmaß: Terrainbreite / Kachelgröße, gerundet ≥ 8. */
export function groundTextureRepeat(
  profile: AreaGroundProfile,
  terrainSizeMeters: number,
): number {
  return Math.max(8, Math.round(terrainSizeMeters / profile.tileMeters));
}
