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
 * Anti-Kachel-Detail (zweiter, rotierter Sample derselben Albedo in
 * anderem Maßstab, per Makro-Noise eingeblendet).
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
   * Anti-Kachel-Detail: Stärke der zweiten, rotierten Albedo-
   * Abtastung und ihre Kachelgröße in Metern.
   */
  detailBlend: number;
  detailTileMeters: number;
}

export const AREA_GROUND_PROFILES: Record<AreaId, AreaGroundProfile> = {
  'first-meadow': {
    identity: 'Üppige Wiese mit Klee und feuchten Moosmulden',
    textureKind: 'meadow',
    tileMeters: 5.25,
    normalScale: 0.62,
    roughness: 1.0,
    aoMapIntensity: 0.35,
    mossAccent: 1,
    cloverAccent: 1,
    earthAccent: 1,
    mossTint: [0.46, 0.64, 0.41],
    cloverTint: [0.76, 0.88, 0.54],
    earthTint: [0.62, 0.54, 0.42],
    slopeTint: [0.55, 0.5, 0.42],
    slopeStrength: 0.45,
    wetGloss: 0.35,
    detailBlend: 0.42,
    detailTileMeters: 13.7,
  },
  'memory-forest': {
    identity: 'Tiefer Waldboden: Laubstreu statt Rasen, kaum Klee',
    textureKind: 'leaf-litter',
    tileMeters: 4.2,
    normalScale: 0.8,
    roughness: 1.0,
    aoMapIntensity: 0.52,
    mossAccent: 0.85,
    cloverAccent: 0.1,
    earthAccent: 0.65,
    mossTint: [0.34, 0.52, 0.34],
    cloverTint: [0.55, 0.7, 0.45],
    earthTint: [0.48, 0.38, 0.28],
    slopeTint: [0.42, 0.36, 0.3],
    slopeStrength: 0.55,
    wetGloss: 0.45,
    detailBlend: 0.5,
    detailTileMeters: 11.3,
  },
  'evening-field': {
    identity: 'Trockenes, goldenes Feld: Strohhalme, wenig Moos',
    textureKind: 'dry-grass',
    tileMeters: 6.0,
    normalScale: 0.55,
    roughness: 1.0,
    aoMapIntensity: 0.4,
    mossAccent: 0.15,
    cloverAccent: 0.25,
    earthAccent: 1,
    mossTint: [0.52, 0.6, 0.4],
    cloverTint: [0.8, 0.86, 0.55],
    earthTint: [0.72, 0.6, 0.44],
    slopeTint: [0.66, 0.56, 0.42],
    slopeStrength: 0.4,
    wetGloss: 0.12,
    detailBlend: 0.38,
    detailTileMeters: 15.1,
  },
  treehouse: {
    identity: 'Wurzelboden unter der Eiche: Lauberde mit Moosrändern',
    textureKind: 'earth',
    tileMeters: 4.6,
    normalScale: 0.68,
    roughness: 1.0,
    aoMapIntensity: 0.48,
    mossAccent: 0.7,
    cloverAccent: 0.2,
    earthAccent: 0.9,
    mossTint: [0.4, 0.58, 0.36],
    cloverTint: [0.68, 0.8, 0.5],
    earthTint: [0.52, 0.42, 0.32],
    slopeTint: [0.46, 0.4, 0.34],
    slopeStrength: 0.6,
    wetGloss: 0.4,
    detailBlend: 0.46,
    detailTileMeters: 12.1,
  },
  'star-garden': {
    identity: 'Kühle Schieferterrasse statt Wiese, kein Klee/Moos-Akzent',
    textureKind: 'slate',
    tileMeters: 7.0,
    normalScale: 0.5,
    roughness: 0.94,
    aoMapIntensity: 0.42,
    mossAccent: 0.08,
    cloverAccent: 0,
    earthAccent: 0.12,
    mossTint: [0.4, 0.55, 0.48],
    cloverTint: [0.7, 0.8, 0.62],
    earthTint: [0.5, 0.52, 0.58],
    slopeTint: [0.44, 0.48, 0.56],
    slopeStrength: 0.35,
    wetGloss: 0.55,
    detailBlend: 0.34,
    detailTileMeters: 17.9,
  },
  greenhouse: {
    identity: 'Feuchte Gewächshaus-Erde mit Nassglanz statt Außenwiese',
    textureKind: 'wet-earth',
    tileMeters: 3.8,
    normalScale: 0.6,
    roughness: 0.96,
    aoMapIntensity: 0.45,
    mossAccent: 0.55,
    cloverAccent: 0.08,
    earthAccent: 0.8,
    mossTint: [0.38, 0.6, 0.38],
    cloverTint: [0.66, 0.84, 0.52],
    earthTint: [0.44, 0.36, 0.28],
    slopeTint: [0.4, 0.34, 0.28],
    slopeStrength: 0.5,
    wetGloss: 0.7,
    detailBlend: 0.44,
    detailTileMeters: 9.7,
  },
  'secret-grove': {
    identity: 'Quelllichtung: sattes Moos, feuchte Senken',
    textureKind: 'moss',
    tileMeters: 4.8,
    normalScale: 0.72,
    roughness: 0.98,
    aoMapIntensity: 0.48,
    mossAccent: 1,
    cloverAccent: 0.35,
    earthAccent: 0.35,
    mossTint: [0.36, 0.62, 0.4],
    cloverTint: [0.7, 0.86, 0.54],
    earthTint: [0.5, 0.44, 0.34],
    slopeTint: [0.44, 0.46, 0.38],
    slopeStrength: 0.5,
    wetGloss: 0.6,
    detailBlend: 0.48,
    detailTileMeters: 12.7,
  },
  'sunlit-glade': {
    identity: 'Helle Birkenwiese, feinere Kachelung, viel Klee',
    textureKind: 'meadow',
    tileMeters: 4.4,
    normalScale: 0.52,
    roughness: 1.0,
    aoMapIntensity: 0.3,
    mossAccent: 0.3,
    cloverAccent: 1,
    earthAccent: 0.45,
    mossTint: [0.52, 0.68, 0.44],
    cloverTint: [0.82, 0.92, 0.58],
    earthTint: [0.68, 0.58, 0.46],
    slopeTint: [0.6, 0.55, 0.46],
    slopeStrength: 0.38,
    wetGloss: 0.25,
    detailBlend: 0.4,
    detailTileMeters: 11.9,
  },
  'whispering-brook': {
    identity: 'Bachufer: Sand, Kies und Moosflecken statt reinem Moos',
    textureKind: 'brook-bank',
    tileMeters: 4.9,
    normalScale: 0.7,
    roughness: 0.97,
    aoMapIntensity: 0.46,
    mossAccent: 0.9,
    cloverAccent: 0.15,
    earthAccent: 0.85,
    mossTint: [0.38, 0.6, 0.42],
    cloverTint: [0.68, 0.82, 0.54],
    earthTint: [0.6, 0.52, 0.4],
    slopeTint: [0.5, 0.48, 0.42],
    slopeStrength: 0.52,
    wetGloss: 0.65,
    detailBlend: 0.46,
    detailTileMeters: 13.1,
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

const glslFloat = (v: number) => v.toFixed(3);
const glslVec3 = (c: readonly [number, number, number]) =>
  `vec3(${glslFloat(c[0])}, ${glslFloat(c[1])}, ${glslFloat(c[2])})`;

/**
 * Shader-Ergänzungen für das Terrain-Material (rein, testbar).
 * Ersetzt Teile von Three-Chunks:
 * - vertex: Weltposition + Welt-Normale als Varyings.
 * - color_fragment: Makro-/Akzent-Tönung je Welt, Hang-Tönung,
 *   Anti-Kachel-Zweitabtastung der Albedo (rotiert, anderer Maßstab,
 *   Weltmeter-UV). Variablen bleiben im main-Scope für den
 *   Roughness-Chunk sichtbar.
 * - roughnessmap_fragment: feuchte Senken + Moos glänzen (wetGloss),
 *   Hangstellen werden matter.
 */
export interface TerrainShaderChunks {
  vertexCommon: string;
  vertexWorldPos: string;
  fragmentCommon: string;
  fragmentColor: string;
  fragmentRoughness: string;
}

export function buildTerrainShaderChunks(
  profile: AreaGroundProfile,
): TerrainShaderChunks {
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
           float tNoise(vec2 p) {
             return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
           }
           float tSmoothNoise(vec2 p) {
             vec2 i = floor(p);
             vec2 f = fract(p);
             f = f * f * (3.0 - 2.0 * f);
             float a = tNoise(i);
             float b = tNoise(i + vec2(1.0, 0.0));
             float c = tNoise(i + vec2(0.0, 1.0));
             float d = tNoise(i + vec2(1.0, 1.0));
             return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
           }
           float tFbm(vec2 p) {
             float v = 0.0;
             float a = 0.5;
             for (int k = 0; k < 3; k++) {
               v += a * tSmoothNoise(p);
               p *= 2.07;
               a *= 0.5;
             }
             return v;
           }`,
    fragmentColor: `#include <color_fragment>
           vec2 wp = vTerrainWorldPos.xz;
           float macroPatch = tFbm(wp * 0.19);
           float mossNoise = tFbm(wp * 0.62 + vec2(13.7, -8.2));
           float bladeDetail = tSmoothNoise(wp * 3.8 + vec2(macroPatch * 2.0));
           float dampHollow = smoothstep(0.08, -0.24, vTerrainWorldPos.y);
           float slopeMask = smoothstep(0.92, 0.62, normalize(vTerrainWorldNormal).y);
           // Anti-Kachelung: dieselbe Albedo ein zweites Mal rotiert
           // und in anderem Weltmaßstab abtasten, per Makro-Noise
           // einblenden. Bricht das Stempel-Muster der Grundkachelung,
           // ohne eine zweite Textur zu laden.
           #ifdef USE_MAP
             vec2 detailUv = mat2(0.8, -0.6, 0.6, 0.8) * wp / ${glslFloat(profile.detailTileMeters)};
             vec3 detailAlbedo = texture2D(map, detailUv).rgb;
             float detailMask = smoothstep(0.32, 0.78, macroPatch) * ${glslFloat(profile.detailBlend)};
             diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * detailAlbedo * 1.55, detailMask);
           #endif
           float mossMask = clamp((mossNoise - 0.54) * 2.1 + dampHollow * 0.45, 0.0, 0.65);
           diffuseColor.rgb *= mix(0.88, 1.12, macroPatch * 0.65 + bladeDetail * 0.35);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${glslVec3(profile.mossTint)} * 1.38, mossMask * 0.62 * ${glslFloat(profile.mossAccent)});
           float cloverMask = smoothstep(0.66, 0.86, tSmoothNoise(wp * 0.44 + vec2(-5.1, 9.3)));
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${glslVec3(profile.cloverTint)} * 1.16, cloverMask * 0.35 * ${glslFloat(profile.cloverAccent)});
           float earthMask = smoothstep(0.76, 0.94, tSmoothNoise(wp * 0.92 + vec2(4.4, 2.2))) * (1.0 - dampHollow * 0.5);
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${glslVec3(profile.earthTint)} * 1.24, earthMask * 0.38 * ${glslFloat(profile.earthAccent)});
           // Hänge: Gras/Moos hält sich nicht an steilen Stellen —
           // Richtung Fels/Erde tönen statt begrünter Steilwand.
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * ${glslVec3(profile.slopeTint)} * 1.3, slopeMask * ${glslFloat(profile.slopeStrength)});
           // Feuchte Senken dunkler (nasser Boden).
           diffuseColor.rgb *= 1.0 - dampHollow * 0.16 * ${glslFloat(profile.wetGloss)};`,
    fragmentRoughness: `#include <roughnessmap_fragment>
           // Nässe glänzt: Senken + Moostaschen senken die Roughness,
           // trockene Hangstellen bleiben matt.
           roughnessFactor = clamp(
             roughnessFactor
               - dampHollow * 0.34 * ${glslFloat(profile.wetGloss)}
               - mossMask * 0.12 * ${glslFloat(profile.wetGloss)}
               + slopeMask * 0.05,
             0.08, 1.0);`,
  };
}
