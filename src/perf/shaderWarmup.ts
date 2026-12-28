import * as THREE from 'three';

/**
 * Inkrementelles Shader-Warmup (Perf-Pass 5, Paket B).
 *
 * Ausgangslage (Messung 28.12.2026, 14T Pro Brave, star-garden
 * Erstbesuch): Compile-Phase 24,3 s, Enthüllung wartete auf den
 * Zweit-Compile (Frame 6) der GESAMTEN Szene. Ursachen im Code:
 * 1. `compileAsync` ruft zuerst synchron `compile()`: Traverse +
 *    `prepareMaterial` für JEDES Material der Szene (three 0.187,
 *    WebGLRenderer.compileAsync). Das lief dreimal pro Wechsel
 *    (Commit, Frame 6, ggf. Frame 54) über tausende Materialien,
 *    obwohl die meisten Programmvarianten längst kompiliert waren.
 * 2. Das Gate wartete auf ALLE Programme inkl. unsichtbarer
 *    Layer, statt nur auf die Varianten der ersten sichtbaren
 *    Frames.
 * 3. 246 Programme: MeshPhysicalMaterial ist das Standardmaterial
 *    des Projekts (153 JSX- + 68 Code-Stellen, clearcoat 118×,
 *    sheen 134×, iridescence 34×) — jede Define-Kombination
 *    (Maps, Vertexfarben, Instancing, Schatten, Lichtzahl) ist
 *    ein eigenes, großes Programm. Transmission kommt dagegen
 *    nirgends mehr vor (nur noch Ausschluss in staticBatch.ts).
 *
 * Verfahren hier: Programmvarianten werden per Signatur
 * dedupliziert und sitzungsweit registriert (Scope = Lichtzahl/
 * Schatten/Fog/Environment — Lichtpool-Konstanz bleibt unberührt,
 * sie macht den Scope stabil). Kompiliert wird nur, was neu ist,
 * über eine Dummy-Szene mit denselben Geometrien/Materialien und
 * `compileAsync(dummy, camera, zielSzene)`: Licht/Fog/Environment
 * kommen aus der echten Szene (three-Parameter targetScene),
 * also exakt die Varianten, die gerendert werden. Reveal-kritisch
 * (sichtbar + im Frustum) gatet die Enthüllung mit Budget, der
 * Rest kompiliert danach in Tranchen im Hintergrund.
 *
 * Signatur ist eine Approximation der three-Programm-Defines.
 * Fehler sind sicher: Eine übersehene Define-Differenz heißt nur,
 * dass eine Variante beim ersten Zeichnen synchron kompiliert
 * (Hänger), nie ein falsches Bild; eine zu feine Signatur heißt
 * nur ein Compile zu viel.
 */

export type WarmupObjectKind =
  | 'mesh'
  | 'instanced'
  | 'skinned'
  | 'points'
  | 'line'
  | 'sprite';

export interface ShaderVariantEntry {
  /** Dedupe-Schlüssel (Signatur + Objektklasse). */
  key: string;
  material: THREE.Material;
  geometry: THREE.BufferGeometry;
  kind: WarmupObjectKind;
  receiveShadow: boolean;
  /** Sichtbar und im Kamera-Frustum: gatet die Enthüllung. */
  critical: boolean;
}

const MAP_SLOTS = [
  'map',
  'alphaMap',
  'lightMap',
  'aoMap',
  'emissiveMap',
  'bumpMap',
  'normalMap',
  'displacementMap',
  'roughnessMap',
  'metalnessMap',
  'clearcoatMap',
  'clearcoatRoughnessMap',
  'clearcoatNormalMap',
  'sheenColorMap',
  'sheenRoughnessMap',
  'specularIntensityMap',
  'specularColorMap',
  'iridescenceMap',
  'iridescenceThicknessMap',
  'transmissionMap',
  'thicknessMap',
  'anisotropyMap',
  'envMap',
  'gradientMap',
  'matcap',
] as const;

type MaterialRecord = Record<string, unknown>;

function textureSlotKey(material: THREE.Material): string {
  const record = material as unknown as MaterialRecord;
  let key = '';
  for (const slot of MAP_SLOTS) {
    const texture = record[slot] as THREE.Texture | null | undefined;
    if (texture) {
      // Slot + UV-Kanal + Farbraum sind Define-relevant, die
      // konkrete Textur (UUID) ist es nicht — genau die
      // Vereinheitlichung, die 246 Programme auf Varianten
      // eindampft: gleiche Slots = gleiches Programm.
      key += `${slot}:${texture.channel}:${texture.colorSpace};`;
    }
  }
  return key;
}

/**
 * Programmvarianten-Signatur eines Materials in einem Objekt-
 * Kontext. Nur Define-relevante Eigenschaften; Farben, Roughness-
 * Werte, Intensitäten u. ä. sind Uniforms und teilen sich ein
 * Programm.
 */
export function materialVariantSignature(
  material: THREE.Material,
  context: {
    kind: WarmupObjectKind;
    receiveShadow: boolean;
    geometry: THREE.BufferGeometry;
  },
): string {
  const mat = material as THREE.MeshStandardMaterial &
    Partial<THREE.MeshPhysicalMaterial> &
    Partial<THREE.PointsMaterial>;
  const parts: string[] = [
    material.type,
    context.kind,
    context.receiveShadow ? 'recv' : 'norecv',
    `side${material.side}`,
    material.vertexColors ? 'vc' : '',
    mat.flatShading ? 'flat' : '',
    material.alphaTest > 0 ? 'alphaTest' : '',
    material.transparent && material.side === THREE.DoubleSide
      ? 'transDouble'
      : '',
    (material as THREE.MeshStandardMaterial).fog ? 'fog' : '',
    material.toneMapped ? 'tone' : '',
    material.dithering ? 'dither' : '',
    textureSlotKey(material),
    // Physical-Features sind Defines, sobald > 0 (bzw. Map gesetzt,
    // oben erfasst). Werte selbst sind Uniforms.
    (mat.clearcoat ?? 0) > 0 ? 'clearcoat' : '',
    (mat.sheen ?? 0) > 0 ? 'sheen' : '',
    (mat.iridescence ?? 0) > 0 ? 'iridescence' : '',
    (mat.transmission ?? 0) > 0 ? 'transmission' : '',
    (mat.anisotropy ?? 0) > 0 ? 'anisotropy' : '',
    mat.normalMapType !== undefined && mat.normalMap
      ? `nmt${mat.normalMapType}`
      : '',
    mat.sizeAttenuation ? 'sizeAtt' : '',
    // Geometrie-Attribute steuern Defines (UV/Color/Tangent/Morph).
    Object.keys(context.geometry.attributes).sort().join(','),
    context.geometry.morphAttributes?.position ? 'morph' : '',
    context.geometry.morphAttributes?.normal ? 'morphN' : '',
  ];
  if (material.defines) {
    for (const [name, value] of Object.entries(material.defines)) {
      parts.push(`def:${name}=${String(value)}`);
    }
  }
  // Eigener Shader-Patch (Wind-Foliage, Wasser …): three nutzt
  // customProgramCacheKey (Default: onBeforeCompile-Quelltext).
  if (
    material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile ||
    material instanceof THREE.ShaderMaterial
  ) {
    parts.push(`patch:${material.customProgramCacheKey()}`);
    if (material instanceof THREE.ShaderMaterial) {
      parts.push(material.vertexShader, material.fragmentShader);
    }
  }
  return parts.filter(Boolean).join('|');
}

/**
 * Licht-/Szenen-Scope der Programmvarianten: Lichtzahlen je Typ
 * inkl. Schattenlichtern, Fog-Art, Environment. Der Lichtpool
 * hält die Zahlen je Tier konstant — ändert sich der Scope doch
 * (Tier-Wechsel, Schatten aus), sind alte Varianten wertlos und
 * die Registry startet neu.
 */
export function collectLightSignature(scene: THREE.Scene): string {
  const counts = {
    hemisphere: 0,
    ambient: 0,
    directional: 0,
    directionalShadow: 0,
    point: 0,
    pointShadow: 0,
    spot: 0,
    spotShadow: 0,
    rectArea: 0,
  };
  scene.traverseVisible((object) => {
    const light = object as THREE.Light & {
      isHemisphereLight?: boolean;
      isAmbientLight?: boolean;
      isDirectionalLight?: boolean;
      isPointLight?: boolean;
      isSpotLight?: boolean;
      isRectAreaLight?: boolean;
    };
    if (!light.isLight) return;
    if (light.isHemisphereLight) counts.hemisphere += 1;
    else if (light.isAmbientLight) counts.ambient += 1;
    else if (light.isDirectionalLight) {
      counts.directional += 1;
      if (light.castShadow) counts.directionalShadow += 1;
    } else if (light.isPointLight) {
      counts.point += 1;
      if (light.castShadow) counts.pointShadow += 1;
    } else if (light.isSpotLight) {
      counts.spot += 1;
      if (light.castShadow) counts.spotShadow += 1;
    } else if (light.isRectAreaLight) counts.rectArea += 1;
  });
  const fog = scene.fog
    ? scene.fog instanceof THREE.FogExp2
      ? 'fogExp2'
      : 'fog'
    : 'nofog';
  return [
    `hemi${counts.hemisphere}`,
    `amb${counts.ambient}`,
    `dir${counts.directional}/${counts.directionalShadow}`,
    `point${counts.point}/${counts.pointShadow}`,
    `spot${counts.spot}/${counts.spotShadow}`,
    `rect${counts.rectArea}`,
    fog,
    scene.environment ? 'env' : 'noenv',
  ].join('|');
}

/** Sitzungs-Registry bereits kompilierter Varianten je Scope. */
export class ShaderVariantRegistry {
  private scope = '';
  private readonly compiled = new Set<string>();

  /** Scope setzen; bei Wechsel Registry leeren. true = gewechselt. */
  setScope(scope: string): boolean {
    if (scope === this.scope) return false;
    this.scope = scope;
    this.compiled.clear();
    return true;
  }

  get size(): number {
    return this.compiled.size;
  }

  get currentScope(): string {
    return this.scope;
  }

  /** Nur Varianten, die in diesem Scope noch nicht kompiliert sind. */
  filterNew(
    entries: readonly ShaderVariantEntry[],
  ): ShaderVariantEntry[] {
    return entries.filter((entry) => !this.compiled.has(entry.key));
  }

  markCompiled(entries: readonly ShaderVariantEntry[]): void {
    for (const entry of entries) this.compiled.add(entry.key);
  }

  /** Nur für Tests/Remount: alles vergessen. */
  clear(): void {
    this.compiled.clear();
    this.scope = '';
  }
}

/** Prozessweite Registry (eine Szene, ein Renderer). */
export const shaderVariantRegistry = new ShaderVariantRegistry();

interface RenderableLike {
  isMesh?: boolean;
  isInstancedMesh?: boolean;
  isSkinnedMesh?: boolean;
  isPoints?: boolean;
  isLine?: boolean;
  isSprite?: boolean;
  geometry?: THREE.BufferGeometry;
  material?: THREE.Material | THREE.Material[];
}

function objectKind(object: THREE.Object3D): WarmupObjectKind | null {
  const renderable = object as RenderableLike;
  if (renderable.isInstancedMesh) return 'instanced';
  if (renderable.isSkinnedMesh) return 'skinned';
  if (renderable.isMesh) return 'mesh';
  if (renderable.isPoints) return 'points';
  if (renderable.isLine) return 'line';
  if (renderable.isSprite) return 'sprite';
  return null;
}

const signatureCache = new WeakMap<
  THREE.Material,
  { version: number; byContext: Map<string, string> }
>();

function cachedSignature(
  material: THREE.Material,
  context: {
    kind: WarmupObjectKind;
    receiveShadow: boolean;
    geometry: THREE.BufferGeometry;
  },
): string {
  // Material-Eigenschaften sind im Projekt statisch; version
  // steigt bei needsUpdate und invalidiert den Cache-Eintrag.
  const contextKey = `${context.kind}|${context.receiveShadow ? 1 : 0}|${Object.keys(context.geometry.attributes).sort().join(',')}|${context.geometry.morphAttributes?.position ? 'm' : ''}`;
  let entry = signatureCache.get(material);
  if (!entry || entry.version !== material.version) {
    entry = { version: material.version, byContext: new Map() };
    signatureCache.set(material, entry);
  }
  const cached = entry.byContext.get(contextKey);
  if (cached) return cached;
  const signature = materialVariantSignature(material, context);
  entry.byContext.set(contextKey, signature);
  return signature;
}

/**
 * Alle Programmvarianten der Szene sammeln, dedupliziert, mit
 * Reveal-Kritikalität (sichtbar + Frustum). Traverse ist die
 * einzige Voll-Szenen-Arbeit pro Wechsel; Signaturen sind pro
 * Material gecacht.
 */
export function collectSceneVariants(
  scene: THREE.Scene,
  camera: THREE.Camera,
): ShaderVariantEntry[] {
  scene.updateWorldMatrix(true, true);
  camera.updateWorldMatrix(true, false);
  const frustum = new THREE.Frustum().setFromProjectionMatrix(
    new THREE.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    ),
  );
  const byKey = new Map<string, ShaderVariantEntry>();
  const worldPosition = new THREE.Vector3();
  const worldScale = new THREE.Vector3();
  const sphere = new THREE.Sphere();

  const visit = (object: THREE.Object3D, parentVisible: boolean) => {
    const visible = parentVisible && object.visible;
    const kind = objectKind(object);
    const renderable = object as RenderableLike;
    if (kind && renderable.geometry && renderable.material) {
      const materials = Array.isArray(renderable.material)
        ? renderable.material
        : [renderable.material];
      let critical = false;
      if (visible) {
        const geometry = renderable.geometry;
        if (!geometry.boundingSphere) geometry.computeBoundingSphere();
        if (geometry.boundingSphere) {
          object.getWorldPosition(worldPosition);
          object.getWorldScale(worldScale);
          const maxScale = Math.max(
            Math.abs(worldScale.x),
            Math.abs(worldScale.y),
            Math.abs(worldScale.z),
            1,
          );
          sphere.center
            .copy(geometry.boundingSphere.center)
            .applyMatrix4(object.matrixWorld);
          sphere.radius = geometry.boundingSphere.radius * maxScale;
          critical = frustum.intersectsSphere(sphere);
        } else {
          critical = true;
        }
      }
      for (const material of materials) {
        const key = cachedSignature(material, {
          kind,
          receiveShadow: object.receiveShadow,
          geometry: renderable.geometry,
        });
        const existing = byKey.get(key);
        if (existing) {
          if (critical) existing.critical = true;
        } else {
          byKey.set(key, {
            key,
            material,
            geometry: renderable.geometry,
            kind,
            receiveShadow: object.receiveShadow,
            critical,
          });
        }
      }
    }
    for (const child of object.children) visit(child, visible);
  };
  visit(scene, true);
  return [...byKey.values()];
}

function buildDummyObject(
  entry: ShaderVariantEntry,
  disposables: Array<{ dispose: () => void }>,
): THREE.Object3D {
  let object: THREE.Object3D;
  switch (entry.kind) {
    case 'instanced': {
      const instanced = new THREE.InstancedMesh(
        entry.geometry,
        entry.material,
        1,
      );
      disposables.push(instanced);
      object = instanced;
      break;
    }
    case 'skinned': {
      const skinned = new THREE.SkinnedMesh(entry.geometry, entry.material);
      const skeleton = new THREE.Skeleton([new THREE.Bone()]);
      skinned.bind(skeleton);
      disposables.push(skeleton);
      object = skinned;
      break;
    }
    case 'points':
      object = new THREE.Points(entry.geometry, entry.material);
      break;
    case 'line':
      object = new THREE.Line(entry.geometry, entry.material);
      break;
    case 'sprite':
      object = new THREE.Sprite(entry.material as THREE.SpriteMaterial);
      break;
    default:
      object = new THREE.Mesh(entry.geometry, entry.material);
  }
  object.receiveShadow = entry.receiveShadow;
  // castShadow bleibt aus: Farb-Programm hängt nicht daran
  // (Depth-Programme des Schattenpasses sind klein und entstehen
  // beim ersten Schatten-Render; ehrlich nicht vorgewärmt).
  object.castShadow = false;
  object.frustumCulled = false;
  return object;
}

export interface CompileSubmitResult {
  /** Synchroner Anteil des Compile-Aufrufs (Traverse/prepareMaterial). */
  syncMs: number;
  /** Löst, wenn alle Programme der Tranche fertig sind. */
  done: Promise<void>;
  /** true, wenn compileAsync (KHR_parallel_shader_compile) genutzt wurde. */
  usedAsync: boolean;
}

/**
 * Varianten-Tranche zum Kompilieren einreichen: Dummy-Szene mit
 * geteilten Geometrien/Materialien, Licht/Fog/Environment aus
 * der Zielszene (targetScene-Parameter von three). Ohne
 * compileAsync fällt es auf synchrones compile() zurück —
 * syncMs enthält dann die ganze Arbeit, das Overlay zeigt es.
 */
export function submitVariantCompile(
  gl: THREE.WebGLRenderer,
  entries: readonly ShaderVariantEntry[],
  targetScene: THREE.Scene,
  camera: THREE.Camera,
): CompileSubmitResult {
  if (entries.length === 0) {
    return { syncMs: 0, done: Promise.resolve(), usedAsync: true };
  }
  const dummy = new THREE.Scene();
  const disposables: Array<{ dispose: () => void }> = [];
  for (const entry of entries) {
    dummy.add(buildDummyObject(entry, disposables));
  }
  const cleanup = () => {
    for (const disposable of disposables) disposable.dispose();
    dummy.clear();
  };
  const compileAsync = (
    gl as unknown as {
      compileAsync?: (
        scene: THREE.Scene,
        camera: THREE.Camera,
        targetScene?: THREE.Scene,
      ) => Promise<unknown>;
    }
  ).compileAsync;
  const startedAt = performance.now();
  if (compileAsync) {
    const promise = compileAsync.call(gl, dummy, camera, targetScene);
    const syncMs = performance.now() - startedAt;
    return {
      syncMs,
      usedAsync: true,
      done: promise.then(cleanup, cleanup),
    };
  }
  gl.compile(dummy, camera, targetScene);
  const syncMs = performance.now() - startedAt;
  cleanup();
  return { syncMs, done: Promise.resolve(), usedAsync: false };
}
