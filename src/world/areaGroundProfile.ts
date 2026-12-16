import type { AreaId } from '../storage/saveSchema';
import type { ProceduralSurfaceKind } from './proceduralTextures';

/**
 * Boden-Identität je Welt (Paket A: Textur-Engine, Gelände, Wege, Wasser).
 *
 * Jede der 9 Welten hat ein eigenes Materialprofil: eigenes
 * Oberflächenmaterial (nicht mehr Erde/Moos/Wiese im Wechsel),
 * Kachelgröße in Weltmetern, Reliefstärke, eigene Akzentfarben
 * (Moos/Klee/Erde als RGB-Tönung statt globaler Konstanten),
 * Hang-Tönung (steile Stellen werden felsig/erdig statt begrünt),
 * Nässe-Verhalten (feuchte Senken glänzen = Roughness sinkt) und
 * Anti-Kachel-Detail (zweiter, rotierter Sample derselben Albedo
 * in feinerem Maßstab als Detail-Overlay, per Makro-Noise
 * moduliert).
 *
 * Die Albedo aller Kinds ist ein neutraler Multiplikator nahe 1,
 * Vertex-Farben (terrainMath) bleiben die Grundfarbe je Welt.
 */
export interface AreaGroundProfile {
  /** Beschreibung für Audit/Doku. */
  identity: string;
  textureKind: ProceduralSurfaceKind;
  /** Kachelgröße in Metern (Terrain ist 210 m breit). */
  tileMeters: number;
  normalScale: number;
  /**
   * Material-Roughness-Skalar; multipliziert die Roughness-Map, die
   * jetzt den vollen [roughMin, roughMax]-Bereich abdeckt. Matte
   * Böden daher nahe 1, sonst wird der Boden ungewollt glänzend.
   */
  roughness: number;
  aoMapIntensity: number;
  /** Shader-Akzentstärken 0..1 (Moos-Taschen / Klee / Erdflecken). */
  mossAccent: number;
  cloverAccent: number;
  earthAccent: number;
  /** Akzent-Tönungen als linearer RGB-Multiplikator (Shader). */
  mossTint: readonly [number, number, number];
  cloverTint: readonly [number, number, number];
  earthTint: readonly [number, number, number];
  /** Hang-Tönung: steile Stellen Richtung Fels/Erde, Stärke 0..1. */
  slopeTint: readonly [number, number, number];
  slopeStrength: number;
  /** Wie stark feuchte Senken glänzen (Roughness-Absenkung 0..1). */
  wetGloss: number;
  /**
   * Feines Detail-Overlay: Stärke der zweiten, rotierten Albedo-
   * Abtastung und ihre Kachelgröße in Metern. Die Detail-Kachel ist
   * bewusst FEINER als die Grundkachel (~1/3), damit sie echte
   * Nahdetail-Struktur (Halme/Körner/Blattfragmente) über die
   * Grundkachelung legt. Früher war sie 2–3× GRÖSSER (10–18 m) und
   * hat als niederfrequente Wäsche den Kontrast der Grundtextur
   * zu 34–50 % weggeblendet — ein Hauptgrund für den verwaschenen
   * Boden trotz PBR-Maps (Paket C).
   */
  detailBlend: number;
  detailTileMeters: number;
  /**
   * Makro-Fleckengröße in Metern (Paket D). Bewusst inkommensurabel
   * zur Kachelgröße: vorher war die Makro-Frequenz fest 0,19/m
   * (≈5,26 m) für alle Welten und fiel auf der Wiese fast exakt mit
   * der 5,25-m-Kachel zusammen – Flecken und Kacheln verstärkten
   * sich gegenseitig zum sichtbaren Raster.
   */
  macroPatchMeters: number;
  /** Stärke der Makro-Helligkeitsvariation (0..0,5). */
  macroContrast: number;
  /** Rotation der Anti-Kachel-Zweitabtastung in Radiant, je Welt anders. */
  detailRotation: number;
  /** Noise-Offset je Welt: gleiche Fleckenlage in allen Welten vermeiden. */
  noiseSeedOffset: readonly [number, number];
  /**
   * Albedo-Lift für schwaches Licht (0..0,2): hebt Schatten/Mitten
   * stärker als Lichter (quadratische Kompression), damit Wege und
   * Übergänge nachts lesbar bleiben, ohne dass Weißflächen tagsüber
   * ausbrennen. Nur Bodenmaterial, keine Lighting-Pipeline.
   */
  albedoLift: number;
}

export const AREA_GROUND_PROFILES: Record<AreaId, AreaGroundProfile> = {
  'first-meadow': {
    identity: 'Üppige Wiese mit Klee und feuchten Moosmulden',
    textureKind: 'meadow',
    tileMeters: 3.6,
    normalScale: 0.78,
    roughness: 1.0,
    aoMapIntensity: 0.55,
    mossAccent: 1,
    cloverAccent: 1,
    earthAccent: 1,
    mossTint: [0.46, 0.64, 0.41],
    cloverTint: [0.76, 0.88, 0.54],
    earthTint: [0.62, 0.54, 0.42],
    slopeTint: [0.55, 0.5, 0.42],
    slopeStrength: 0.45,
    wetGloss: 0.35,
    detailBlend: 0.44,
    detailTileMeters: 1.24,
    macroPatchMeters: 9.7,
    macroContrast: 0.3,
    detailRotation: 0.71,
    noiseSeedOffset: [3.1, -7.4],
    albedoLift: 0.1,
  },
  'memory-forest': {
    identity: 'Tiefer Waldboden: Laubstreu statt Rasen, kaum Klee',
    textureKind: 'leaf-litter',
    tileMeters: 3.3,
    normalScale: 0.92,
    roughness: 1.0,
    aoMapIntensity: 0.68,
    mossAccent: 0.85,
    cloverAccent: 0.1,
    earthAccent: 0.65,
    mossTint: [0.34, 0.52, 0.34],
    cloverTint: [0.55, 0.7, 0.45],
    earthTint: [0.48, 0.38, 0.28],
    slopeTint: [0.42, 0.36, 0.3],
    slopeStrength: 0.55,
    wetGloss: 0.45,
    detailBlend: 0.44,
    detailTileMeters: 1.14,
    macroPatchMeters: 7.3,
    macroContrast: 0.34,
    detailRotation: -0.94,
    noiseSeedOffset: [-12.6, 4.9],
    albedoLift: 0.13,
  },
  'evening-field': {
    identity: 'Trockenes, goldenes Feld: Strohhalme, wenig Moos',
    textureKind: 'dry-grass',
    tileMeters: 3.9,
    normalScale: 0.7,
    roughness: 1.0,
    aoMapIntensity: 0.58,
    mossAccent: 0.15,
    cloverAccent: 0.25,
    earthAccent: 1,
    mossTint: [0.52, 0.6, 0.4],
    cloverTint: [0.8, 0.86, 0.55],
    earthTint: [0.72, 0.6, 0.44],
    slopeTint: [0.66, 0.56, 0.42],
    slopeStrength: 0.4,
    wetGloss: 0.12,
    detailBlend: 0.42,
    detailTileMeters: 1.34,
    macroPatchMeters: 10.7,
    macroContrast: 0.28,
    detailRotation: 1.18,
    noiseSeedOffset: [8.4, 11.2],
    albedoLift: 0.08,
  },
  treehouse: {
    identity: 'Wurzelboden unter der Eiche: Lauberde mit Moosrändern',
    textureKind: 'earth',
    tileMeters: 3.5,
    normalScale: 0.82,
    roughness: 1.0,
    aoMapIntensity: 0.64,
    mossAccent: 0.7,
    cloverAccent: 0.2,
    earthAccent: 0.9,
    mossTint: [0.4, 0.58, 0.36],
    cloverTint: [0.68, 0.8, 0.5],
    earthTint: [0.52, 0.42, 0.32],
    slopeTint: [0.46, 0.4, 0.34],
    slopeStrength: 0.6,
    wetGloss: 0.4,
    detailBlend: 0.42,
    detailTileMeters: 1.21,
    macroPatchMeters: 7.9,
    macroContrast: 0.32,
    detailRotation: -0.53,
    noiseSeedOffset: [-4.8, -13.5],
    albedoLift: 0.12,
  },
  'star-garden': {
    identity: 'Kühle Schieferterrasse statt Wiese, kein Klee/Moos-Akzent',
    textureKind: 'slate',
    tileMeters: 3.4,
    normalScale: 0.72,
    roughness: 0.94,
    aoMapIntensity: 0.6,
    mossAccent: 0.08,
    cloverAccent: 0,
    earthAccent: 0.12,
    mossTint: [0.4, 0.55, 0.48],
    cloverTint: [0.7, 0.8, 0.62],
    earthTint: [0.5, 0.52, 0.58],
    slopeTint: [0.44, 0.48, 0.56],
    slopeStrength: 0.35,
    wetGloss: 0.55,
    detailBlend: 0.41,
    detailTileMeters: 1.17,
    macroPatchMeters: 11.3,
    macroContrast: 0.26,
    detailRotation: 0.97,
    noiseSeedOffset: [15.3, -2.6],
    albedoLift: 0.16,
  },
  greenhouse: {
    identity: 'Feuchte Gewächshaus-Erde mit Nassglanz statt Außenwiese',
    textureKind: 'wet-earth',
    tileMeters: 3.1,
    normalScale: 0.75,
    roughness: 0.96,
    aoMapIntensity: 0.62,
    mossAccent: 0.55,
    cloverAccent: 0.08,
    earthAccent: 0.8,
    mossTint: [0.38, 0.6, 0.38],
    cloverTint: [0.66, 0.84, 0.52],
    earthTint: [0.44, 0.36, 0.28],
    slopeTint: [0.4, 0.34, 0.28],
    slopeStrength: 0.5,
    wetGloss: 0.7,
    detailBlend: 0.4,
    detailTileMeters: 1.07,
    macroPatchMeters: 6.7,
    macroContrast: 0.3,
    detailRotation: -1.31,
    noiseSeedOffset: [-9.2, 6.8],
    albedoLift: 0.11,
  },
  'secret-grove': {
    identity: 'Quelllichtung: sattes Moos, feuchte Senken',
    textureKind: 'moss',
    tileMeters: 3.4,
    normalScale: 0.85,
    roughness: 0.98,
    aoMapIntensity: 0.66,
    mossAccent: 1,
    cloverAccent: 0.35,
    earthAccent: 0.35,
    mossTint: [0.36, 0.62, 0.4],
    cloverTint: [0.7, 0.86, 0.54],
    earthTint: [0.5, 0.44, 0.34],
    slopeTint: [0.44, 0.46, 0.38],
    slopeStrength: 0.5,
    wetGloss: 0.6,
    detailBlend: 0.43,
    detailTileMeters: 1.19,
    macroPatchMeters: 7.6,
    macroContrast: 0.33,
    detailRotation: 0.44,
    noiseSeedOffset: [6.1, 14.7],
    albedoLift: 0.12,
  },
  'sunlit-glade': {
    identity: 'Helle Birkenwiese, feinere Kachelung, viel Klee',
    textureKind: 'meadow',
    tileMeters: 3.2,
    normalScale: 0.66,
    roughness: 1.0,
    aoMapIntensity: 0.5,
    mossAccent: 0.3,
    cloverAccent: 1,
    earthAccent: 0.45,
    mossTint: [0.52, 0.68, 0.44],
    cloverTint: [0.82, 0.92, 0.58],
    earthTint: [0.68, 0.58, 0.46],
    slopeTint: [0.6, 0.55, 0.46],
    slopeStrength: 0.38,
    wetGloss: 0.25,
    detailBlend: 0.43,
    detailTileMeters: 1.1,
    macroPatchMeters: 9.4,
    macroContrast: 0.27,
    detailRotation: -0.82,
    noiseSeedOffset: [-14.9, -5.3],
    albedoLift: 0.07,
  },
  'whispering-brook': {
    identity: 'Bachufer: Sand, Kies und Moosflecken statt reinem Moos',
    textureKind: 'brook-bank',
    tileMeters: 3.6,
    normalScale: 0.84,
    roughness: 0.97,
    aoMapIntensity: 0.64,
    mossAccent: 0.9,
    cloverAccent: 0.15,
    earthAccent: 0.85,
    mossTint: [0.38, 0.6, 0.42],
    cloverTint: [0.68, 0.82, 0.54],
    earthTint: [0.6, 0.52, 0.4],
    slopeTint: [0.5, 0.48, 0.42],
    slopeStrength: 0.52,
    wetGloss: 0.65,
    detailBlend: 0.41,
    detailTileMeters: 1.26,
    macroPatchMeters: 8.1,
    macroContrast: 0.32,
    detailRotation: 1.42,
    noiseSeedOffset: [2.8, -16.4],
    albedoLift: 0.13,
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

/**
 * Mittelwert der Albedo je Boden-Kind (gemessen an den generierten
 * Puffern, Paket C). Das Detail-Overlay multipliziert mit
 * detailAlbedo * (1/Mittel), damit es im Mittel neutral ist und
 * nur Struktur hinzufügt statt den Boden aufzuhellen/abzudunkeln.
 */
const DETAIL_GAIN: Partial<Record<ProceduralSurfaceKind, number>> = {
  meadow: 1.12,
  'leaf-litter': 1.85,
  'dry-grass': 1.1,
  earth: 1.23,
  slate: 1.28,
  'wet-earth': 1.5,
  moss: 1.32,
  'brook-bank': 1.11,
};

export function detailGainFor(kind: ProceduralSurfaceKind): number {
  return DETAIL_GAIN[kind] ?? 1.15;
}

const glslFloat = (v: number) => v.toFixed(3);
const glslVec3 = (c: readonly [number, number, number]) =>
  `vec3(${glslFloat(c[0])}, ${glslFloat(c[1])}, ${glslFloat(c[2])})`;

/**
 * Shader-Ergänzungen für das Terrain-Material (rein, testbar).
 * Ersetzt Teile von Three-Chunks:
 * - vertex: Weltposition + Welt-Normale als Varyings.
 * - color_fragment: Makro-/Akzent-Tönung je Welt, Hang-Tönung,
 *   feines Detail-Overlay (zweite Albedo-Abtastung, rotiert,
 *   ~1/3 der Grundkachel, Weltmeter-UV, mittelwertnormiert).
 *   Variablen bleiben im main-Scope für den Roughness-Chunk
 *   sichtbar.
 * - roughnessmap_fragment: feuchte Senken + Moos glänzen (wetGloss),
 *   Hangstellen werden matter.
 */
export interface TerrainShaderChunks {
  vertexCommon: string;
  vertexWorldPos: string;
  fragmentCommon: string;
  fragmentColor: string;
  fragmentRoughness: string;
  fragmentNormal: string;
}

export function buildTerrainShaderChunks(
  profile: AreaGroundProfile,
): TerrainShaderChunks {
  // Paket D: Alle Noise-Domänen sind je Welt rotiert, offsetiert und
  // domänen-verzerrt. Vorher: identische Frequenzen/Offsets/Rotation
  // in allen 9 Welten, achsenparalleles Value-Noise, Makro-Frequenz
  // 0,19/m ≈ Kachelmaß der Wiese und Detail-Maske aus demselben
  // Makro-Noise – Flecken, Masken und Kacheln lagen auf demselben
  // Raster und verstärkten die Wiederholung statt sie zu brechen.
  const macroFreq = 1 / profile.macroPatchMeters;
  const warpFreq = macroFreq * 0.53;
  const warpMeters = profile.macroPatchMeters * 0.36;
  const detailMaskFreq = 1 / (profile.macroPatchMeters * 0.71);
  const cosD = Math.cos(profile.detailRotation);
  const sinD = Math.sin(profile.detailRotation);
  const cosD2 = Math.cos(profile.detailRotation + 1.93);
  const sinD2 = Math.sin(profile.detailRotation + 1.93);
  const f = glslFloat;
  return {
    vertexCommon: `#include <common>
           varying vec3 vTerrainWorldPos;
           varying vec3 vTerrainWorldNormal;`,
    vertexWorldPos: `#include <worldpos_vertex>
           vTerrainWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
    fragmentCommon: `#include <common>
           varying vec3 vTerrainWorldPos;
           varying vec3 vTerrainWorldNormal;
           // Hash ohne Sinus: kein Banding bei großen Weltkoordinaten
           // und keine Streifen auf Mobil-GPUs mit reduzierter Präzision.
           float tNoise(vec2 p) {
             vec2 q = fract(p * vec2(123.34, 456.21));
             q += dot(q, q + 45.32);
             return fract(q.x * q.y);
           }
           float tSmoothNoise(vec2 p) {
             vec2 i = floor(p);
             vec2 fr = fract(p);
             fr = fr * fr * (3.0 - 2.0 * fr);
             float a = tNoise(i);
             float b = tNoise(i + vec2(1.0, 0.0));
             float c = tNoise(i + vec2(0.0, 1.0));
             float d = tNoise(i + vec2(1.0, 1.0));
             return mix(mix(a, b, fr.x), mix(c, d, fr.x), fr.y);
           }
           // FBM mit Rotation je Oktave (37 Grad) und irrationalem
           // Frequenzfaktor: kein achsenparalleles Gitter, keine
           // Periode. Normiert auf 0..1.
           float tFbm(vec2 p) {
             float v = 0.0;
             float a = 0.5;
             for (int k = 0; k < 3; k++) {
               v += a * tSmoothNoise(p);
               p = vec2(p.x * 0.7986 - p.y * 0.6018,
                        p.x * 0.6018 + p.y * 0.7986) * 2.07;
               a *= 0.5;
             }
             return v / 0.875;
           }
           vec2 tRot(vec2 p, float c, float s) {
             return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
           }`,
    fragmentColor: `#include <color_fragment>
           vec2 wpRaw = vTerrainWorldPos.xz + vec2(${f(profile.noiseSeedOffset[0])}, ${f(profile.noiseSeedOffset[1])});
           // Domain-Warp: alle Masken/Flecken werden um bis zu
           // ~3 m verformt, statt auf dem Noise-Gitter zu sitzen.
           vec2 wp = wpRaw + vec2(
             tFbm(wpRaw * ${f(warpFreq)} + vec2(31.7, -17.3)) - 0.5,
             tFbm(wpRaw * ${f(warpFreq)} + vec2(-11.1, 23.9)) - 0.5
           ) * ${f(warpMeters)};
           // Zwei Makro-Skalen (Fleck + Großraum), beide inkommensurabel
           // zur Texturkachel und gegeneinander rotiert.
           float macroPatch = tFbm(tRot(wp, 0.9135, 0.4067) * ${f(macroFreq)}) * 0.62
             + tFbm(tRot(wp, 0.5736, -0.8192) * ${f(macroFreq * 0.37)} + vec2(7.3, 3.1)) * 0.38;
           float mossNoise = tFbm(tRot(wp, 0.7648, -0.6442) * 0.61 + vec2(13.7, -8.2));
           float bladeDetail = tSmoothNoise(tRot(wp, 0.4384, 0.8988) * 3.71 + vec2(macroPatch * 2.0));
           float dampHollow = smoothstep(0.08, -0.24, vTerrainWorldPos.y);
           float shoreRim = smoothstep(0.24, 0.02, abs(vTerrainWorldPos.y + 0.03))
             * smoothstep(0.25, 0.72, mossNoise);
           float slopeMask = smoothstep(0.92, 0.62, normalize(vTerrainWorldNormal).y);
           // Anti-Kachelung (stochastisch): dieselbe Albedo + NormalMap zweimal
           // unterschiedlich rotiert und in anderem Weltmaßstab
           // abtasten und per eigenem Noise-Feld mischen.
           vec2 detailUvA = tRot(wp, ${f(cosD)}, ${f(sinD)}) / ${f(profile.detailTileMeters)};
           vec2 detailUvB = tRot(wp, ${f(cosD2)}, ${f(sinD2)}) / ${f(profile.detailTileMeters * 0.63)};
           float terrainDetailMix = smoothstep(0.35, 0.65, tSmoothNoise(wp * 0.23 + vec2(-4.7, 9.1)));
           float terrainDetailMask = smoothstep(0.3, 0.75,
             tFbm(tRot(wp, -0.2756, 0.9613) * ${f(detailMaskFreq)} + vec2(19.4, -6.2)))
             * ${f(profile.detailBlend)};
           #ifdef USE_MAP
             vec3 detailAlbedo = mix(
               texture2D(map, detailUvA).rgb,
               texture2D(map, detailUvB).rgb,
               terrainDetailMix);
             diffuseColor.rgb *= mix(vec3(1.0), detailAlbedo * ${f(detailGainFor(profile.textureKind))}, terrainDetailMask);
           #endif
           float mossMask = clamp((mossNoise - 0.52) * 2.2 + dampHollow * 0.45 + shoreRim * 0.28, 0.0, 0.72);
           // Makro-Kontrast je Welt plus feines Halm-Detail: der Boden
           // bleibt auch bei schwachem Licht strukturiert statt flach.
           diffuseColor.rgb *= mix(${f(1 - profile.macroContrast / 2)}, ${f(1 + profile.macroContrast / 2)}, macroPatch);
           diffuseColor.rgb *= mix(0.93, 1.07, bladeDetail);
           // Warm/Kühl-Großfleck (eigene Domäne, ~17 m): große
           // Zonen kippen leicht ins Warme bzw. Kühle, damit sich
           // die Grundkachel nicht als gleichmäßiger Teppich liest.
           float huePatch = tFbm(tRot(wp, -0.6018, 0.7986) * 0.059 + vec2(-3.9, 12.7));
           diffuseColor.rgb *= mix(vec3(0.96, 0.99, 1.05), vec3(1.06, 1.0, 0.93), huePatch);
           // Mikro-Korn (~7 cm): Sand-/Erdkrümel-Struktur im
           // Nahbereich, wo die Grundtextur sonst weich wird.
           // Rotiert und mit Makro-Fleck verzerrt, keine Periode.
           float microGrain = tSmoothNoise(tRot(wp, 0.8387, -0.5446) * 13.7 + vec2(macroPatch * 3.1, -macroPatch * 1.7));
           diffuseColor.rgb *= mix(0.94, 1.06, microGrain);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${glslVec3(profile.mossTint)} * 1.38, mossMask * 0.62 * ${f(profile.mossAccent)});
           float cloverMask = smoothstep(0.68, 0.88, tSmoothNoise(tRot(wp, 0.9848, 0.1736) * 0.43 + vec2(-5.1, 9.3)));
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${glslVec3(profile.cloverTint)} * 1.16, cloverMask * 0.35 * ${f(profile.cloverAccent)});
           float earthMask = smoothstep(0.74, 0.92, tSmoothNoise(tRot(wp, 0.6691, -0.7431) * 0.89 + vec2(4.4, 2.2))) * (1.0 - dampHollow * 0.5);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${glslVec3(profile.earthTint)} * 1.24, earthMask * 0.38 * ${f(profile.earthAccent)});
           // Ufersaum: subtiler Übergang aus feuchter Mineral-/Mooszone.
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${glslVec3(profile.earthTint)} * 1.08, shoreRim * 0.24 * ${f(profile.earthAccent)});
           // Stein-Speckle: helle Körner/Kiesel im Boden, an
           // Hangstellen und Erdflecken dichter (ausgewaschener
           // Untergrund), in feuchten Senken fast keine. Hält den
           // Boden auch nachts als Fläche lesbar (helle Punkte
           // statt gleichmäßigem Dunkel).
           float speckleField = tSmoothNoise(tRot(wp, 0.1736, 0.9848) * 21.3 + vec2(6.3, -2.8));
           float speckle = smoothstep(0.86, 0.97, speckleField)
             * (0.25 + slopeMask * 0.75 + earthMask * 0.5)
             * (1.0 - dampHollow * 0.8);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.35 + vec3(0.045, 0.042, 0.036), clamp(speckle, 0.0, 1.0) * 0.55 * ${f(0.35 + profile.earthAccent * 0.65)});
           // Hänge: Gras/Moos hält sich nicht an steilen Stellen —
           // Richtung Fels/Erde tönen statt begrünter Steilwand.
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${glslVec3(profile.slopeTint)} * 1.3, slopeMask * ${f(profile.slopeStrength)});
           // Feuchte Senken dunkler (nasser Boden).
           diffuseColor.rgb *= 1.0 - dampHollow * 0.18 * ${f(profile.wetGloss)};
           // Albedo-Lift (Nacht-Lesbarkeit): Schatten/Mitten stärker
           // anheben als Lichter, damit Wege/Übergänge bei schwachem
           // Licht erkennbar bleiben, ohne Tages-Weiß auszubrennen.
           diffuseColor.rgb = diffuseColor.rgb * ${f(1 + profile.albedoLift)}
             - diffuseColor.rgb * diffuseColor.rgb * ${f(profile.albedoLift * 0.55)};`,
    fragmentRoughness: `#include <roughnessmap_fragment>
           // Nässe glänzt: Senken + Ufersaum + Moostaschen senken die Roughness,
           // trockene Hangstellen bleiben matt.
           roughnessFactor = clamp(
             roughnessFactor
               - dampHollow * 0.36 * ${f(profile.wetGloss)}
               - shoreRim * 0.14 * ${f(profile.wetGloss)}
               - mossMask * 0.12 * ${f(profile.wetGloss)}
               + slopeMask * 0.05,
             0.08, 1.0);`,
    fragmentNormal: `#ifdef USE_NORMALMAP_OBJECTSPACE
           normal = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
           #ifdef FLIP_SIDED
             normal = - normal;
           #endif
           #ifdef DOUBLE_SIDED
             normal = normal * faceDirection;
           #endif
           normal = normalize( normalMatrix * normal );
         #elif defined( USE_NORMALMAP_TANGENTSPACE )
           vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
           vec3 detailNA = texture2D( normalMap, detailUvA ).xyz * 2.0 - 1.0;
           vec3 detailNB = texture2D( normalMap, detailUvB ).xyz * 2.0 - 1.0;
           // Tangenten-XY gemäß UV-Rotation zurückdrehen, damit Reliefschatten konsistent bleiben.
           detailNA.xy = tRot(detailNA.xy, ${f(cosD)}, ${f(-sinD)});
           detailNB.xy = tRot(detailNB.xy, ${f(cosD2)}, ${f(-sinD2)});
           vec3 detailN = normalize(mix(detailNA, detailNB, terrainDetailMix));
           mapN = normalize(mix(mapN, detailN, terrainDetailMask * 0.52));
           #if defined( USE_PACKED_NORMALMAP )
             mapN = vec3( mapN.xy, sqrt( saturate( 1.0 - dot( mapN.xy, mapN.xy ) ) ) );
           #endif
           mapN.xy *= normalScale;
           normal = normalize( tbn * mapN );
         #elif defined( USE_BUMPMAP )
           normal = perturbNormalArb( - vViewPosition, normal, dHdxy_fwd(), faceDirection );
         #endif`,
  };
}
