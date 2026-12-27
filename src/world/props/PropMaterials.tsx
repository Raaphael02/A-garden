import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import {
  applyTextureSampling,
  shareTextureSource,
  getProceduralTextureSet,
  resolveProceduralTextureAnisotropy,
  type ProceduralTextureSet,
} from '../proceduralTextures';
import { getGraphicsCapabilities } from '../../core/graphics';
import {
  clampPhysicalFeaturesForTier,
  isLowEndTier,
} from '../buildingMaterials';
import {
  PROP_SURFACES,
  applyWeathering,
  clampPropEmissive,
  cylinderRepeatForSize,
  generateSpeckleField,
  generateWeaveHeightField,
  propRoughnessScalar,
  textureRepeatForSize,
  LANTERN_WARM_COLORS,
  type PropGlowKind,
  type PropSurfaceKind,
} from './propMaterialSpecs';

/**
 * PropMaterials.tsx — Rendering-Seite des Paket-D-Materialsystems
 * (Regeln/Parameter: propMaterialSpecs.ts).
 *
 * - Alle Oberflächen bekommen Albedo + Normal + Roughness + AO
 *   (Metalle: Normal/Roughness/AO, Farbe trägt — die Metall-Albedo
 *   von Paket A würde Messing/Kupfer fleckig abdunkeln).
 * - Wiederholungen kommen aus der Bauteilgröße (sizeM bzw.
 *   radiusM/heightM) statt pauschal 1×1; Werte sind gerastert,
 *   damit der Textur-Cache von Paket A klein bleibt.
 * - Stoff/Seil/Weide, Keramik und Pergament haben eigene kleine
 *   256-px-Texturen (Webbindung, Glasur-Sprenkel, Fasern), weil
 *   Paket A dafür keine Oberflächen anbietet und „plaster als
 *   Stoff“ matschig wirkte. Sie werden einmalig erzeugt und wie
 *   die Paket-A-Sets gecacht (Repeat-Varianten teilen das Canvas
 *   und in Three denselben GPU-Upload). Paket C: ORM-Packung
 *   (R=AO, G=Roughness, B=Metalness 0) statt drei Graustufen-
 *   Canvases, Anisotropie nach Qualitätsstufe statt fix 4 und
 *   breiterer Albedo-/AO-Kontrast (vorher Albedo 0,82–1,0).
 * - Glas/Kristall/Laternenglas sind physikalische Materialien mit
 *   gedeckeltem Emissive (kein Überstrahlen, siehe Budgets).
 * - MeshPhysicalMaterial nur, wo Clearcoat/Sheen/Glas es brauchen;
 *   der Rest bleibt MeshStandardMaterial (Android-Shaderkosten).
 */

type OwnTextureKind = 'weave' | 'ceramic' | 'parchment';

const OWN_TEXTURE_CACHE = new Map<string, ProceduralTextureSet>();
const OWN_SIZE = 256;

function ownHeightField(kind: OwnTextureKind): Float32Array {
  if (kind === 'weave') return generateWeaveHeightField(OWN_SIZE, 24);
  if (kind === 'ceramic') {
    // Feine Glasur-Sprenkel + sehr flache Drehspuren.
    const speckle = generateSpeckleField(OWN_SIZE, 11, 72);
    const field = new Float32Array(OWN_SIZE * OWN_SIZE);
    for (let y = 0; y < OWN_SIZE; y++) {
      const ring = Math.sin((y / OWN_SIZE) * Math.PI * 2 * 18) * 0.03;
      for (let x = 0; x < OWN_SIZE; x++) {
        const i = y * OWN_SIZE + x;
        field[i] = 0.55 + (speckle[i] - 0.5) * 0.22 + ring;
      }
    }
    return field;
  }
  // Pergament: Fasern in zwei Skalen, leicht wellig.
  const coarse = generateSpeckleField(OWN_SIZE, 23, 10);
  const fine = generateSpeckleField(OWN_SIZE, 29, 64);
  const field = new Float32Array(OWN_SIZE * OWN_SIZE);
  for (let i = 0; i < field.length; i++) {
    field[i] = 0.5 + (coarse[i] - 0.5) * 0.3 + (fine[i] - 0.5) * 0.18;
  }
  return field;
}

function buildOwnTextureSet(kind: OwnTextureKind): ProceduralTextureSet {
  const size = OWN_SIZE;
  const height = ownHeightField(kind);
  const makeCanvas = (fill: (i: number, x: number, y: number) => [number, number, number]) => {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const img = ctx.createImageData(size, size);
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const i = y * size + x;
          const [r, g, b] = fill(i, x, y);
          img.data[i * 4] = Math.round(THREE.MathUtils.clamp(r, 0, 1) * 255);
          img.data[i * 4 + 1] = Math.round(THREE.MathUtils.clamp(g, 0, 1) * 255);
          img.data[i * 4 + 2] = Math.round(THREE.MathUtils.clamp(b, 0, 1) * 255);
          img.data[i * 4 + 3] = 255;
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    return canvas;
  };
  const sample = (x: number, y: number) =>
    height[(((y % size) + size) % size) * size + (((x % size) + size) % size)];
  const normalStrength = kind === 'weave' ? 2.6 : 1.1;

  // Albedo bleibt nahe Weiß (Farbe kommt vom Material), trägt aber
  // die Struktur als deutliche Helligkeitsvariation.
  const albedoCanvas = makeCanvas((i) => {
    const v = 0.74 + height[i] * 0.3;
    return kind === 'parchment' ? [v, v * 0.97, v * 0.9] : [v, v, v];
  });
  const normalCanvas = makeCanvas((_i, x, y) => {
    const dx = sample(x + 1, y) - sample(x - 1, y);
    const dy = sample(x, y + 1) - sample(x, y - 1);
    let nx = -dx * normalStrength;
    // Grünkanal-Vorzeichen wie Paket A (OpenGL-Konvention).
    let ny = dy * normalStrength;
    let nz = 1;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len;
    ny /= len;
    nz /= len;
    return [nx * 0.5 + 0.5, ny * 0.5 + 0.5, nz * 0.5 + 0.5];
  });
  // ORM-Packung wie Paket A: R = AO, G = Roughness, B = Metalness
  // (Nichtmetalle -> 0). Ein Upload statt drei Graustufen-Maps;
  // Three liest je Map genau den passenden Kanal.
  const ormCanvas = makeCanvas((i) => {
    const ao = 0.62 + height[i] * 0.38;
    const rough =
      kind === 'ceramic' ? 0.75 - height[i] * 0.35 : 1 - height[i] * 0.3;
    return [ao, rough, 0];
  });
  const heightCanvas = makeCanvas((i) => {
    const v = height[i];
    return [v, v, v];
  });

  const toTexture = (canvas: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    applyTextureSampling(
      tex,
      resolveProceduralTextureAnisotropy(getGraphicsCapabilities()),
    );
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  };
  const orm = toTexture(ormCanvas, false);
  return {
    map: toTexture(albedoCanvas, true),
    normalMap: toTexture(normalCanvas, false),
    roughnessMap: orm,
    aoMap: orm,
    metalnessMap: orm,
    heightMap: toTexture(heightCanvas, false),
  };
}

/** Eigene Textursets (Weben/Keramik/Pergament) für Kombi-Materialien. */
export function getPropOwnTextureSet(
  kind: OwnTextureKind,
  repeatX: number,
  repeatY: number,
): ProceduralTextureSet {
  return getOwnTextureSet(kind, repeatX, repeatY);
}

function getOwnTextureSet(
  kind: OwnTextureKind,
  repeatX: number,
  repeatY: number,
): ProceduralTextureSet {
  const key = `${kind}:${repeatX}x${repeatY}`;
  const existing = OWN_TEXTURE_CACHE.get(key);
  if (existing) return existing;
  let baseSet = OWN_TEXTURE_CACHE.get(`${kind}:1x1`);
  if (!baseSet) {
    baseSet = buildOwnTextureSet(kind);
    OWN_TEXTURE_CACHE.set(`${kind}:1x1`, baseSet);
  }
  if (repeatX === 1 && repeatY === 1) return baseSet;
  const cloneWithRepeat = (src: THREE.CanvasTexture) => {
    const tex = shareTextureSource(src);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeatX, repeatY);
    return tex;
  };
  const orm = cloneWithRepeat(baseSet.roughnessMap);
  const repeated: ProceduralTextureSet = {
    map: cloneWithRepeat(baseSet.map),
    normalMap: cloneWithRepeat(baseSet.normalMap),
    roughnessMap: orm,
    aoMap: orm,
    metalnessMap: orm,
    heightMap: cloneWithRepeat(baseSet.heightMap),
  };
  OWN_TEXTURE_CACHE.set(key, repeated);
  return repeated;
}

export interface PropMaterialOptions {
  color?: string;
  /** Explizite Wiederholung; sonst aus sizeM/radiusM abgeleitet. */
  repeat?: [number, number];
  /** Bauteilgröße (Breite, Höhe) in Metern für maßstäbliche Kachelung. */
  sizeM?: [number, number];
  /** Für Zylinder/Lathe: ganzzahlige Umfang-Wiederholung (Naht). */
  cylinderM?: { radius: number; height: number };
  roughness?: number;
  metalness?: number;
  emissive?: string;
  emissiveIntensity?: number;
  /** Budget-Klasse; deckelt emissiveIntensity (kein Überstrahlen). */
  glowKind?: PropGlowKind;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
  vertexColors?: boolean;
  flatShading?: boolean;
  depthWrite?: boolean;
  /** Albedo-Map unterdrücken (Vertex-/Instanzfarben tragen die Farbe). */
  albedoMap?: boolean;
  /** 0..1, siehe applyWeathering. */
  weathering?: number;
  envMapIntensity?: number;
}

function resolveRepeat(
  surface: PropSurfaceKind,
  options: PropMaterialOptions,
): [number, number] {
  if (options.repeat) return options.repeat;
  if (options.cylinderM) {
    return cylinderRepeatForSize(surface, options.cylinderM.radius, options.cylinderM.height);
  }
  if (options.sizeM) return textureRepeatForSize(surface, options.sizeM[0], options.sizeM[1]);
  return [1, 1];
}

function resolveTextureSet(
  surface: PropSurfaceKind,
  options: PropMaterialOptions,
): ProceduralTextureSet | null {
  const spec = PROP_SURFACES[surface];
  const [rx, ry] = resolveRepeat(surface, options);
  if (spec.procedural) return getProceduralTextureSet(spec.procedural, rx, ry);
  if (spec.ownTexture) return getOwnTextureSet(spec.ownTexture, rx, ry);
  return null;
}

const _normalScaleCache = new Map<number, THREE.Vector2>();
function normalScaleVector(value: number): THREE.Vector2 {
  let vec = _normalScaleCache.get(value);
  if (!vec) {
    vec = new THREE.Vector2(value, value);
    _normalScaleCache.set(value, vec);
  }
  return vec;
}

/** Imperative Variante für InstancedMesh/Helper (Material disposen!). */
export function createPropMaterial(
  surface: PropSurfaceKind,
  options: PropMaterialOptions = {},
): THREE.MeshStandardMaterial {
  const spec = PROP_SURFACES[surface];
  const weathered = applyWeathering(surface, options.weathering ?? 0);
  const tex = resolveTextureSet(surface, options);
  const emissiveIntensity = options.glowKind
    ? clampPropEmissive(options.glowKind, options.emissiveIntensity ?? 0)
    : (options.emissiveIntensity ?? 0);
  const glassLike =
    surface === 'glass' || surface === 'crystal' || surface === 'lantern-glass';
  // Low-Tier: Sheen/Clearcoat/Iridescence auf 0 klemmen
  // (Physical→Standard, buildingMaterials.ts). Glas/Kristall/
  // Laternenglas bleiben Physical (IOR/Specular), verlieren
  // aber Clearcoat/Iridescence.
  const physicalFeatures = clampPhysicalFeaturesForTier(
    {
      sheen: spec.sheen,
      clearcoat: spec.clearcoat,
      iridescence: surface === 'crystal' ? 0.35 : 0,
    },
    isLowEndTier(),
  );
  const needsPhysical =
    physicalFeatures.clearcoat > 0 || physicalFeatures.sheen > 0 || glassLike;
  const params: THREE.MeshPhysicalMaterialParameters = {
    color: options.color ?? spec.defaultColor,
    // Integration (Paket A): Skalar auf Map-Mittel normieren, sonst
    // multipliziert Three Zielwert × vollen Map-Bereich (zu glänzend).
    roughness: tex
      ? propRoughnessScalar(surface, options.roughness ?? weathered.roughness)
      : (options.roughness ?? weathered.roughness),
    // Metall: metalnessMap trägt Patina/blank, Skalar deshalb 1
    // (explizite Option bleibt Obergrenze).
    metalness: tex && spec.metalness > 0 ? (options.metalness ?? 1) : (options.metalness ?? spec.metalness),
    envMapIntensity: options.envMapIntensity ?? weathered.envMapIntensity,
    transparent: options.transparent ?? (surface === 'glass' || surface === 'crystal' || surface === 'lantern-glass'),
    opacity: options.opacity ?? (surface === 'glass' ? 0.34 : surface === 'crystal' ? 0.86 : surface === 'lantern-glass' ? 0.92 : 1),
    side: options.side ?? THREE.FrontSide,
    vertexColors: options.vertexColors ?? false,
    flatShading: options.flatShading ?? surface === 'crystal',
    depthWrite: options.depthWrite ?? surface !== 'glass',
  };
  if (tex) {
    if (spec.useAlbedoMap && options.albedoMap !== false) params.map = tex.map;
    params.normalMap = tex.normalMap;
    params.normalScale = normalScaleVector(weathered.normalScale);
    params.roughnessMap = tex.roughnessMap;
    if (spec.metalness > 0) params.metalnessMap = tex.metalnessMap;
    params.aoMap = tex.aoMap;
    params.aoMapIntensity = weathered.aoMapIntensity;
  }
  if (options.emissive || emissiveIntensity > 0) {
    params.emissive = new THREE.Color(options.emissive ?? '#000000');
    params.emissiveIntensity = emissiveIntensity;
  }
  if (!needsPhysical) return new THREE.MeshStandardMaterial(params);
  const physical = new THREE.MeshPhysicalMaterial({
    ...params,
    clearcoat: physicalFeatures.clearcoat,
    clearcoatRoughness: spec.clearcoatRoughness,
    sheen: physicalFeatures.sheen,
    sheenRoughness: 0.6,
    sheenColor: new THREE.Color(options.color ?? spec.defaultColor),
  });
  if (surface === 'glass' || surface === 'crystal' || surface === 'lantern-glass') {
    physical.ior = surface === 'crystal' ? 1.55 : 1.5;
    physical.specularIntensity = 1;
    if (surface === 'crystal') {
      physical.iridescence = physicalFeatures.iridescence;
      physical.iridescenceIOR = 1.3;
    }
  }
  return physical;
}

/** Hook-Variante von createPropMaterial mit Dispose beim Unmount. */
export function usePropMaterial(
  surface: PropSurfaceKind,
  options: PropMaterialOptions = {},
): THREE.MeshStandardMaterial {
  const key = JSON.stringify(options);
  const material = useMemo(
    () => createPropMaterial(surface, JSON.parse(key) as PropMaterialOptions),
    [surface, key],
  );
  useEffect(() => () => material.dispose(), [material]);
  return material;
}

/**
 * Deklarative Material-Komponente für JSX-Props. Beispiel:
 * <PropMaterial surface="wood-oak" color={style.woodColor} sizeM={[1.8, 0.45]} />
 */
export function PropMaterial({
  surface,
  ...options
}: { surface: PropSurfaceKind } & PropMaterialOptions) {
  const spec = PROP_SURFACES[surface];
  const weathered = applyWeathering(surface, options.weathering ?? 0);
  const repeat = resolveRepeat(surface, options);
  const tex = useMemo(
    () => resolveTextureSet(surface, { repeat }),
    // repeat ist ein Tupel aus gerasterten Werten; Werte als Deps.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [surface, repeat[0], repeat[1]],
  );
  const emissiveIntensity = options.glowKind
    ? clampPropEmissive(options.glowKind, options.emissiveIntensity ?? 0)
    : (options.emissiveIntensity ?? 0);
  const glassLike =
    surface === 'glass' || surface === 'crystal' || surface === 'lantern-glass';
  const physicalFeatures = clampPhysicalFeaturesForTier(
    {
      sheen: spec.sheen,
      clearcoat: spec.clearcoat,
      iridescence: surface === 'crystal' ? 0.35 : 0,
    },
    isLowEndTier(),
  );
  const needsPhysical =
    physicalFeatures.clearcoat > 0 || physicalFeatures.sheen > 0 || glassLike;
  const common = {
    color: options.color ?? spec.defaultColor,
    roughness: tex
      ? propRoughnessScalar(surface, options.roughness ?? weathered.roughness)
      : (options.roughness ?? weathered.roughness),
    metalness: tex && spec.metalness > 0 ? (options.metalness ?? 1) : (options.metalness ?? spec.metalness),
    envMapIntensity: options.envMapIntensity ?? weathered.envMapIntensity,
    transparent: options.transparent ?? (surface === 'glass' || surface === 'crystal' || surface === 'lantern-glass'),
    opacity: options.opacity ?? (surface === 'glass' ? 0.34 : surface === 'crystal' ? 0.86 : surface === 'lantern-glass' ? 0.92 : 1),
    side: options.side,
    vertexColors: options.vertexColors,
    flatShading: options.flatShading ?? surface === 'crystal',
    depthWrite: options.depthWrite ?? surface !== 'glass',
    emissive: options.emissive,
    emissiveIntensity,
    ...(tex
      ? {
          ...(spec.useAlbedoMap && options.albedoMap !== false ? { map: tex.map } : {}),
          normalMap: tex.normalMap,
          normalScale: normalScaleVector(weathered.normalScale),
          roughnessMap: tex.roughnessMap,
          ...(spec.metalness > 0 ? { metalnessMap: tex.metalnessMap } : {}),
          aoMap: tex.aoMap,
          aoMapIntensity: weathered.aoMapIntensity,
        }
      : {}),
  };
  if (!needsPhysical) return <meshStandardMaterial {...common} />;
  return (
    <meshPhysicalMaterial
      {...common}
      clearcoat={physicalFeatures.clearcoat}
      clearcoatRoughness={spec.clearcoatRoughness}
      sheen={physicalFeatures.sheen}
      sheenRoughness={0.6}
      sheenColor={options.color ?? spec.defaultColor}
      ior={surface === 'crystal' ? 1.55 : 1.5}
      iridescence={physicalFeatures.iridescence}
      iridescenceIOR={1.3}
    />
  );
}

/**
 * Laternenglas: warm, gedeckeltes Emissive, leicht transparent.
 * `lit` 0..1 (An/Aus bzw. Dämmerungsfaktor) wird ins Budget geklemmt.
 */
export function LanternGlassMaterial({
  lit = 1,
  emissive = LANTERN_WARM_COLORS.emissive,
  color = LANTERN_WARM_COLORS.glass,
}: {
  lit?: number;
  emissive?: string;
  color?: string;
}) {
  return (
    <PropMaterial
      surface="lantern-glass"
      color={color}
      emissive={emissive}
      emissiveIntensity={lit * 0.85}
      glowKind="lantern-glass"
      opacity={0.55 + Math.max(0, Math.min(1, lit)) * 0.37}
    />
  );
}

/** Kristall: facettiert, dezent leuchtend, feine Irideszenz. */
export function CrystalMaterial({
  color = '#a8d8e8',
  glow = 0.4,
}: {
  color?: string;
  glow?: number;
}) {
  return (
    <PropMaterial
      surface="crystal"
      color={color}
      emissive={color}
      emissiveIntensity={glow}
      glowKind="crystal"
      flatShading
    />
  );
}
