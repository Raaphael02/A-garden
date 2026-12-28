import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { noteBatchPlanMs } from '../perf/areaSwitch';

/**
 * Statisches Batching (Perf-Pass 3, Paket A): Mergt die statischen
 * Meshes eines Teilbaums zu wenigen Draw-Calls, ohne das Bild zu
 * ändern.
 *
 * Ausgangslage (Messung 27.12.2026, first-meadow, buildId e117767):
 * 14T Pro (High-Dichte gebaut) 1469 Draw-Calls / 2,19 Mio. Dreiecke,
 * A05s (Low) 269 Calls / 903.523 Dreiecke. Der größte Teil der Calls
 * sind hunderte kleiner Einzel-Meshes (Haus außen+innen, Themen-Props,
 * Perimeter-Kleinteile, Charakter/Pet-Teile), die je einmal im Haupt-
 * und einmal im Schatten-Pass gezeichnet werden.
 *
 * Verfahren:
 * - Alle Meshes unterhalb der Wurzel werden eingesammelt (Transform
 *   relativ zur Wurzel), nach Material-Signatur + Schatten-Flags +
 *   optionaler Raumzelle gruppiert und per `mergeGeometries` zu einem
 *   Mesh je Gruppe verschmolzen. Die Originale werden unsichtbar
 *   geschaltet (nicht entfernt): R3F-Raycasts ignorieren `visible`
 *   (three `intersect()` prüft nur Layers), also bleiben Klickziele,
 *   Hover und Handler exakt wie vorher — die gemergten Meshes haben
 *   keine Handler und stehen nicht in der Interaktionsliste.
 * - Die diffuse Materialfarbe wird in Vertexfarben gebacken
 *   (Material-Klon mit `vertexColors`, Farbe Weiß). Dadurch mergen
 *   auch Meshes mit unterschiedlichen Farben, solange alle übrigen
 *   Materialparameter (Maps inkl. Repeat über die Textur-UUID,
 *   Roughness, Emissive, Seite, …) übereinstimmen. Vorhandene
 *   Vertexfarben werden mit der Materialfarbe multipliziert, wie es
 *   der Shader vorher auch getan hat.
 * - Animierte Gruppen (Türflügel, Fenster, Charakter-Gelenke,
 *   Streaming-Sections) werden mit `name="static-batch-root"` als
 *   eigene Batch-Wurzel markiert: Ihre Kinder mergen relativ zur
 *   Gruppe und erben deren Transform/Sichtbarkeit, statt in den
 *   äußeren Batch eingefroren zu werden.
 * - Nicht gemergt (Original bleibt sichtbar) werden: transparente
 *   Materialien (Sortierung!), InstancedMesh/Points/Lines/Sprites
 *   (schon ein Call bzw. keine Meshes), Skinned/Morph, Multi-Material,
 *   unsichtbare Teilbäume, Meshes mit `userData.noStaticBatch` oder
 *   `name="no-static-batch"` (Material-/Geometrie-Animation, asynchrone
 *   Texturen) und alles unterhalb davon. Materialien mit eigenem
 *   Shader (`onBeforeCompile`, ShaderMaterial, Uniforms in userData)
 *   werden ebenfalls ausgeschlossen: Wind-/Wasser-Shader rechnen mit
 *   lokalen Koordinaten (Höhengewichtung), die sich durchs Backen in
 *   Wurzel-Koordinaten ändern würden.
 * - Raumzellen (`cellSizeM`): Gruppen werden zusätzlich nach der
 *   XZ-Zelle des Mesh-Zentrums getrennt, damit Frustum-Culling
 *   (Haupt- und Schatten-Pass) weiterhin greift, statt eine
 *   weltgroße Bounding-Sphere immer zu zeichnen.
 *
 * Vertrag für Aufrufer (siehe StaticBatch.tsx): Der Teilbaum muss
 * statisch sein — keine Transform-/Material-Animation per useFrame
 * innerhalb der Wurzel (animierte Gruppen entweder als eigene
 * Batch-Wurzel oder per `no-static-batch` ausnehmen) und keine
 * Zustandsänderung, die Aussehen/Struktur ändert, ohne dass sich
 * der `batchKey` der Komponente ändert.
 */

export const NO_STATIC_BATCH_NAME = 'no-static-batch';
export const STATIC_BATCH_ROOT_NAME = 'static-batch-root';

export interface StaticBatchOptions {
  /**
   * Kantenlänge der XZ-Raumzellen in Metern (relativ zur Wurzel).
   * 0/undefined = keine Zellen (kleine Props, Haus). Für
   * weltumspannende Layer (Perimeter, Themen-Props) ~10–14 m, damit
   * Culling im Haupt- und Schatten-Pass erhalten bleibt.
   */
  cellSizeM?: number;
  /** Mindestzahl Meshes je Gruppe, sonst bleibt das Original. */
  minGroupSize?: number;
}

export interface StaticBatchStats {
  /** Alle Meshes im Teilbaum (ohne InstancedMesh & Co.). */
  sourceMeshes: number;
  /** Davon in gemergte Meshes überführt (Originale versteckt). */
  batchedMeshes: number;
  /** Nicht gemergt (transparent, animiert markiert, Einzelgruppe …). */
  excludedMeshes: number;
  /** Erzeugte gemergte Meshes = Draw-Calls je Pass für den Anteil. */
  mergedMeshes: number;
  /** Dreiecke der gemergten Meshes (Summe = Summe der Teile). */
  mergedTriangles: number;
  /** Dreiecke der nicht gemergten Meshes. */
  excludedTriangles: number;
}

export interface StaticBatchResult {
  stats: StaticBatchStats;
  /** Erzeugte gemergte Meshes (inkl. Sub-Batches), für den Cache. */
  mergedMeshes: THREE.Mesh[];
  /** Versteckte Originale (inkl. Sub-Batches), für den Cache. */
  hiddenMeshes: THREE.Mesh[];
  /**
   * Gemergte Meshes aus dem Baum lösen und Originale wieder zeigen,
   * OHNE Geometrie/Material zu disposen (Besitz geht an den
   * StaticBatch-Cache, staticBatchCache.ts). Danach ist das
   * Ergebnis verbraucht; dispose() ist dann ein No-op.
   */
  detachMerged: () => void;
  /** Versteckte Originale + gemergte Meshes wiederherstellen/entsorgen. */
  dispose: () => void;
}

/**
 * Geslicetes Backen (Perf-Pass 4, Paket A): Der Plan sammelt
 * Kandidaten/Gruppen synchron (Traverse + Signaturen), die
 * Gruppen werden dann in Zeit-Slices gemergt statt in einem
 * synchronen Block im Mount-Commit (Erstbesuch-Freeze). Originale
 * bleiben sichtbar, bis ihre Gruppe gemergt ist — das Bild ist
 * jederzeit korrekt, nur die Draw-Call-Zahl sinkt schrittweise.
 * `buildStaticBatch` bleibt als synchroner Sonderfall (alle
 * Slices auf einmal) für Tests/kleine Batches.
 */
export interface StaticBatchPlan {
  /** Live-Statistik; final, sobald executeSlice true liefert. */
  stats: StaticBatchStats;
  /** Gruppen gesamt (eigene + Sub-Batches), für Fortschritt. */
  totalGroups: number;
  completedGroups: number;
  /**
   * Mergt Gruppen, bis das Budget erschöpft ist (mindestens eine
   * Gruppe läuft immer). true = fertig.
   */
  executeSlice: (budgetMs: number, now?: () => number) => boolean;
  /** Ergebnis (auch bei Abbruch: dispose stellt alles wieder her). */
  result: () => StaticBatchResult;
  dispose: () => void;
}

function triangleCount(geometry: THREE.BufferGeometry): number {
  const position = geometry.getAttribute('position');
  if (!position) return 0;
  return Math.floor((geometry.index ? geometry.index.count : position.count) / 3);
}

const TEXTURE_PROPS = [
  'map',
  'normalMap',
  'roughnessMap',
  'metalnessMap',
  'aoMap',
  'emissiveMap',
  'alphaMap',
  'bumpMap',
  'lightMap',
  'clearcoatMap',
  'clearcoatNormalMap',
  'clearcoatRoughnessMap',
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

function num(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? value.toFixed(5)
    : String(value ?? '');
}

function colorKey(color: THREE.Color | undefined): string {
  return color ? `${num(color.r)},${num(color.g)},${num(color.b)}` : '';
}

function vec2Key(vec: THREE.Vector2 | undefined): string {
  return vec ? `${num(vec.x)},${num(vec.y)}` : '';
}

/**
 * Signatur aller bildrelevanten Materialparameter außer der diffusen
 * Farbe (die wird in Vertexfarben gebacken) und `vertexColors`
 * (wird beim Backen verrechnet). `null` = nicht sicher mergebar
 * (eigener Shader, unbekannter Materialtyp, Transmission).
 */
export function materialBatchSignature(
  material: THREE.Material,
): string | null {
  const mat = material as THREE.MeshStandardMaterial &
    Partial<THREE.MeshPhysicalMaterial> &
    Partial<THREE.MeshPhongMaterial> &
    Partial<THREE.MeshToonMaterial>;
  const knownType =
    material instanceof THREE.MeshStandardMaterial ||
    material instanceof THREE.MeshBasicMaterial ||
    material instanceof THREE.MeshLambertMaterial ||
    material instanceof THREE.MeshPhongMaterial ||
    material instanceof THREE.MeshToonMaterial ||
    material instanceof THREE.MeshMatcapMaterial;
  if (!knownType) return null;
  // Eigener Shader-Patch (Wind-Foliage, Wasser …): Uniforms/Defines
  // stehen nicht in der Signatur. Nur Instanz-Gleichheit ist sicher.
  if (material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) {
    return null;
  }
  if (Object.keys(material.userData ?? {}).length > 0) return null;
  if ((mat.transmission ?? 0) > 0) return null;

  // Nur gesetzte/abweichende Felder in die Signatur (Perf-Pass 5
  // B): Vorher standen ~40 Felder inkl. leerer Platzhalter und
  // toFixed-Werten in jedem String (~920 Zeichen bei Physical,
  // Proxy: 45 ms/3000 Signaturen auf Desktop, auf dem Telefon ein
  // Vielfaches — Teil der Mount-Zeit). Gleichheit bleibt exakt:
  // Der Materialtyp steht vorn, innerhalb eines Typs unterscheidet
  // „Feld fehlt" vs. „Feld gesetzt" weiterhin; Werte werden wie
  // bisher auf 5 Dezimalen gerundet verglichen.
  const parts: string[] = [material.type];
  for (const prop of TEXTURE_PROPS) {
    const tex = (mat as unknown as Record<string, unknown>)[prop] as
      | THREE.Texture
      | null
      | undefined;
    if (tex) parts.push(`${prop}=${tex.uuid}`);
  }
  const pushNum = (name: string, value: number | undefined) => {
    if (value !== undefined) parts.push(`${name}=${num(value)}`);
  };
  // Default-Wert auslassen: Innerhalb eines Materialtyps haben
  // beide Seiten dann denselben (fehlenden) Eintrag — Gleichheit
  // bleibt exakt, der String wird nur kürzer.
  const pushNumDefault = (
    name: string,
    value: number | undefined,
    defaultValue: number,
  ) => {
    if (value !== undefined && value !== defaultValue) {
      parts.push(`${name}=${num(value)}`);
    }
  };
  const pushColor = (name: string, color: THREE.Color | undefined) => {
    if (color) parts.push(`${name}=${colorKey(color)}`);
  };
  const pushColorDefault = (
    name: string,
    color: THREE.Color | undefined,
    r: number,
    g: number,
    b: number,
  ) => {
    if (color && !(color.r === r && color.g === g && color.b === b)) {
      parts.push(`${name}=${colorKey(color)}`);
    }
  };
  parts.push(
    `side=${material.side}`,
    `transparent=${material.transparent ? 1 : 0}`,
    `opacity=${num(material.opacity)}`,
    `alphaTest=${num(material.alphaTest)}`,
    `depthWrite=${material.depthWrite ? 1 : 0}`,
    `depthTest=${material.depthTest ? 1 : 0}`,
    `blending=${material.blending}`,
    `fog=${material.fog ? 1 : 0}`,
    `toneMapped=${material.toneMapped ? 1 : 0}`,
    `dithering=${material.dithering ? 1 : 0}`,
  );
  if (material.shadowSide !== null && material.shadowSide !== undefined) {
    parts.push(`shadowSide=${material.shadowSide}`);
  }
  if (material.clipShadows) parts.push('clipShadows=1');
  if (material.polygonOffset) {
    parts.push(
      `polygonOffset=${num(material.polygonOffsetFactor)}/${num(material.polygonOffsetUnits)}`,
    );
  }
  if (mat.flatShading) parts.push('flatShading=1');
  pushNum('roughness', mat.roughness);
  pushNum('metalness', mat.metalness);
  pushColorDefault('emissive', mat.emissive, 0, 0, 0);
  pushNumDefault('emissiveIntensity', mat.emissiveIntensity, 1);
  pushNumDefault('envMapIntensity', mat.envMapIntensity, 1);
  pushNumDefault('aoMapIntensity', mat.aoMapIntensity, 1);
  if (
    mat.normalScale &&
    !(mat.normalScale.x === 1 && mat.normalScale.y === 1)
  ) {
    parts.push(`normalScale=${vec2Key(mat.normalScale)}`);
  }
  pushNumDefault('bumpScale', mat.bumpScale, 1);
  pushNumDefault('lightMapIntensity', mat.lightMapIntensity, 1);
  if (mat.wireframe) parts.push('wireframe=1');
  // Physical-Zusätze (undefined bei Standard/Basic → fehlen).
  pushNumDefault('clearcoat', mat.clearcoat, 0);
  pushNumDefault('clearcoatRoughness', mat.clearcoatRoughness, 0);
  pushNumDefault('sheen', mat.sheen, 0);
  pushNumDefault('sheenRoughness', mat.sheenRoughness, 1);
  pushColorDefault('sheenColor', mat.sheenColor, 0, 0, 0);
  pushNumDefault('ior', mat.ior, 1.5);
  pushNumDefault('specularIntensity', mat.specularIntensity, 1);
  pushColorDefault('specularColor', mat.specularColor, 1, 1, 1);
  pushNumDefault('iridescence', mat.iridescence, 0);
  pushNumDefault('iridescenceIOR', mat.iridescenceIOR, 1.3);
  pushNumDefault('thickness', mat.thickness, 0);
  pushNumDefault('attenuationDistance', mat.attenuationDistance, Number.POSITIVE_INFINITY);
  pushColorDefault('attenuationColor', mat.attenuationColor, 1, 1, 1);
  pushNumDefault('anisotropy', mat.anisotropy, 0);
  // Phong/Lambert/Toon-Zusätze.
  pushNum('shininess', mat.shininess);
  pushColor('specular', mat.specular);
  pushNum('reflectivity', mat.reflectivity);
  return parts.join('|');
}

function isExcludedObject(object: THREE.Object3D): boolean {
  return (
    object.name === NO_STATIC_BATCH_NAME ||
    object.userData?.noStaticBatch === true
  );
}

function isBatchRootBoundary(object: THREE.Object3D): boolean {
  return (
    object.name === STATIC_BATCH_ROOT_NAME ||
    object.userData?.staticBatchRoot === true
  );
}

interface BatchCandidate {
  mesh: THREE.Mesh;
  material: THREE.Material;
  /** Transform relativ zur Batch-Wurzel. */
  matrix: THREE.Matrix4;
  groupKey: string;
  triangles: number;
}

/**
 * Geometrie-Klon fürs Mergen: Transform anwenden, diffuse Farbe in
 * Vertexfarben backen, Attributsatz auf position/normal/uv/color
 * normalisieren (fehlende uv = 0, fehlende Normalen berechnet).
 * Gibt null zurück, wenn die Geometrie nicht sicher mergebar ist
 * (Morph/Skin-Attribute, keine Position).
 */
function prepareGeometry(
  source: THREE.BufferGeometry,
  matrix: THREE.Matrix4,
  diffuse: THREE.Color,
  bakeVertexColors: boolean,
): THREE.BufferGeometry | null {
  if (!source.getAttribute('position')) return null;
  if (
    source.morphAttributes &&
    Object.keys(source.morphAttributes).length > 0
  ) {
    return null;
  }
  if (source.getAttribute('skinIndex') || source.getAttribute('skinWeight')) {
    return null;
  }
  const geometry = source.clone();
  // Nur die Attribute behalten, die mergeGeometries über alle Teile
  // hinweg gleich braucht und die unsere Materialien lesen. Es gibt
  // im Projekt keine uv1-/Tangent-Attribute (geprüft 27.12.2026).
  for (const name of Object.keys(geometry.attributes)) {
    if (name !== 'position' && name !== 'normal' && name !== 'uv' && name !== 'color') {
      geometry.deleteAttribute(name);
    }
  }
  const vertexCount = geometry.getAttribute('position').count;
  if (!geometry.getAttribute('uv')) {
    geometry.setAttribute(
      'uv',
      new THREE.BufferAttribute(new Float32Array(vertexCount * 2), 2),
    );
  }
  if (!geometry.getAttribute('normal')) {
    geometry.computeVertexNormals();
  }
  const existingColor = geometry.getAttribute('color');
  const colors = new Float32Array(vertexCount * 3);
  for (let i = 0; i < vertexCount; i++) {
    // Wie im Shader: diffuse Farbe × (Vertexfarbe, falls aktiv).
    const cr = bakeVertexColors && existingColor ? existingColor.getX(i) : 1;
    const cg = bakeVertexColors && existingColor ? existingColor.getY(i) : 1;
    const cb = bakeVertexColors && existingColor ? existingColor.getZ(i) : 1;
    colors[i * 3] = diffuse.r * cr;
    colors[i * 3 + 1] = diffuse.g * cg;
    colors[i * 3 + 2] = diffuse.b * cb;
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.applyMatrix4(matrix);
  if (matrix.determinant() < 0) {
    // Spiegelung dreht die Wicklung um; sonst wäre die Fläche von
    // innen sichtbar (Backface-Culling falsch herum).
    flipWinding(geometry);
  }
  return geometry;
}

function flipWinding(geometry: THREE.BufferGeometry): void {
  if (geometry.index) {
    const index = geometry.index.array as Uint16Array | Uint32Array;
    for (let i = 0; i + 2 < index.length; i += 3) {
      const tmp = index[i + 1];
      index[i + 1] = index[i + 2];
      index[i + 2] = tmp;
    }
    geometry.index.needsUpdate = true;
    return;
  }
  for (const name of Object.keys(geometry.attributes)) {
    const attr = geometry.getAttribute(name);
    const itemSize = attr.itemSize;
    const array = attr.array as Float32Array;
    for (let v = 0; v + 2 < attr.count; v += 3) {
      for (let k = 0; k < itemSize; k++) {
        const a = (v + 1) * itemSize + k;
        const b = (v + 2) * itemSize + k;
        const tmp = array[a];
        array[a] = array[b];
        array[b] = tmp;
      }
    }
    attr.needsUpdate = true;
  }
}

/**
 * Plant das Mergen der statischen Meshes unterhalb von `root`:
 * Kandidaten/Gruppen werden synchron gesammelt, das eigentliche
 * Mergen läuft über `executeSlice` in Zeit-Slices (siehe
 * StaticBatchPlan). Die gemergten Meshes werden als Kinder von
 * `root` eingehängt (lokale Koordinaten = Wurzel-Koordinaten), die
 * Originale je Gruppe unsichtbar geschaltet, sobald ihre Gruppe
 * gemergt ist. `dispose()` stellt den Ausgangszustand wieder her.
 */
let planDepth = 0;

export function planStaticBatch(
  root: THREE.Object3D,
  options: StaticBatchOptions = {},
): StaticBatchPlan {
  // Synchrone Plan-Zeit (Traverse + Signaturen) ins Phasen-Detail:
  // Sie lief bisher ungemessen im Mount-Commit und war Teil der
  // nicht zugeordneten Wechselzeit. Nur äußerster Plan zählt
  // (Sub-Pläne sind in seiner Zeit enthalten).
  const planStartedAt = planDepth === 0 ? performance.now() : 0;
  planDepth += 1;
  try {
    return planStaticBatchInner(root, options);
  } finally {
    planDepth -= 1;
    if (planStartedAt > 0) {
      noteBatchPlanMs(performance.now() - planStartedAt);
    }
  }
}

function planStaticBatchInner(
  root: THREE.Object3D,
  options: StaticBatchOptions = {},
): StaticBatchPlan {
  const cellSizeM = options.cellSizeM ?? 0;
  const minGroupSize = options.minGroupSize ?? 2;
  const stats: StaticBatchStats = {
    sourceMeshes: 0,
    batchedMeshes: 0,
    excludedMeshes: 0,
    mergedMeshes: 0,
    mergedTriangles: 0,
    excludedTriangles: 0,
  };
  const hidden: THREE.Mesh[] = [];
  const mergedMeshes: THREE.Mesh[] = [];
  const subPlans: StaticBatchPlan[] = [];
  let disposed = false;
  let detached = false;

  root.updateWorldMatrix(true, true);
  const rootInverse = new THREE.Matrix4().copy(root.matrixWorld).invert();

  const candidates: BatchCandidate[] = [];
  const center = new THREE.Vector3();

  const visit = (object: THREE.Object3D, excluded: boolean) => {
    // Animierte Gruppe = eigene Batch-Wurzel: Kinder mergen relativ
    // zu ihr (Transform/Sichtbarkeit der Gruppe bleibt wirksam),
    // statt in diesen Batch eingefroren zu werden. Zellen gelten
    // dort nicht (lokale Koordinaten, kleine Teilbäume).
    if (object !== root && !excluded && isBatchRootBoundary(object)) {
      const sub = planStaticBatch(object, { minGroupSize });
      subPlans.push(sub);
      // Sub-Stats zählen erst bei Ausführung in die Gesamt-Stats
      // (siehe executeSlice), damit Fortschritt/Statistik während
      // des Slicings ehrlich den erreichten Stand zeigen. Die
      // Quell-Mesh-Zahl ist dagegen schon im Plan bekannt.
      stats.sourceMeshes += sub.stats.sourceMeshes;
      return;
    }
    // Die Wurzel selbst darf unsichtbar sein (z. B. Interior-Gate,
    // Dach-Cutaway): Die gemergten Meshes erben ihre Sichtbarkeit.
    // Unsichtbare Teilgruppen darunter bleiben ausgeschlossen.
    const selfExcluded =
      excluded ||
      (object !== root && (isExcludedObject(object) || !object.visible));
    if (
      object !== root &&
      (object as THREE.Mesh).isMesh &&
      !(object as THREE.InstancedMesh).isInstancedMesh &&
      !(object as THREE.SkinnedMesh).isSkinnedMesh
    ) {
      const mesh = object as THREE.Mesh;
      stats.sourceMeshes += 1;
      const triangles = triangleCount(mesh.geometry);
      const material = mesh.material;
      const single = Array.isArray(material) ? null : material;
      const signature = single ? materialBatchSignature(single) : null;
      const mergeable =
        !selfExcluded &&
        single !== null &&
        signature !== null &&
        // Transparente bleiben einzeln: ihre Zeichenreihenfolge
        // (Painter-Sortierung je Objekt) würde sich sonst ändern.
        !single.transparent &&
        single.opacity >= 0.999 &&
        !mesh.morphTargetInfluences;
      if (!mergeable || !single || !signature) {
        stats.excludedMeshes += 1;
        stats.excludedTriangles += triangles;
      } else {
        const matrix = new THREE.Matrix4().multiplyMatrices(
          rootInverse,
          mesh.matrixWorld,
        );
        let cell = '';
        if (cellSizeM > 0) {
          mesh.geometry.computeBoundingSphere();
          const sphere = mesh.geometry.boundingSphere;
          if (sphere) {
            center.copy(sphere.center).applyMatrix4(matrix);
            cell = `${Math.floor(center.x / cellSizeM)},${Math.floor(center.z / cellSizeM)}`;
          }
        }
        const groupKey = [
          signature,
          mesh.castShadow ? 'cast' : 'nocast',
          mesh.receiveShadow ? 'recv' : 'norecv',
          mesh.frustumCulled ? 'cull' : 'nocull',
          `ro=${mesh.renderOrder}`,
          `layers=${mesh.layers.mask}`,
          mesh.geometry.index ? 'indexed' : 'nonindexed',
          mesh.customDepthMaterial
            ? `depth:${mesh.customDepthMaterial.uuid}`
            : 'depth:-',
          mesh.customDistanceMaterial
            ? `dist:${mesh.customDistanceMaterial.uuid}`
            : 'dist:-',
          cell,
        ].join('|');
        candidates.push({
          mesh,
          material: single,
          matrix,
          groupKey,
          triangles,
        });
      }
    }
    for (const child of object.children) {
      // Eigene gemergte Meshes eines früheren Laufs nie wieder einsammeln.
      if (child.userData?.staticBatchMerged === true) continue;
      visit(child, selfExcluded);
    }
  };
  visit(root, false);

  const groups = new Map<string, BatchCandidate[]>();
  for (const candidate of candidates) {
    const group = groups.get(candidate.groupKey);
    if (group) group.push(candidate);
    else groups.set(candidate.groupKey, [candidate]);
  }
  const groupList = [...groups.values()];
  let nextGroupIndex = 0;
  let nextSubIndex = 0;
  // Sub-Stats, die bereits in die Gesamt-Stats übernommen wurden.
  const countedSubStats: StaticBatchStats[] = subPlans.map(() => ({
    sourceMeshes: 0,
    batchedMeshes: 0,
    excludedMeshes: 0,
    mergedMeshes: 0,
    mergedTriangles: 0,
    excludedTriangles: 0,
  }));

  const syncSubStats = () => {
    subPlans.forEach((sub, index) => {
      const counted = countedSubStats[index];
      const current = sub.stats;
      // sourceMeshes wurde im Plan schon gezählt (siehe visit).
      stats.batchedMeshes += current.batchedMeshes - counted.batchedMeshes;
      stats.excludedMeshes += current.excludedMeshes - counted.excludedMeshes;
      stats.mergedMeshes += current.mergedMeshes - counted.mergedMeshes;
      stats.mergedTriangles +=
        current.mergedTriangles - counted.mergedTriangles;
      stats.excludedTriangles +=
        current.excludedTriangles - counted.excludedTriangles;
      countedSubStats[index] = { ...current };
    });
  };

  const executeGroup = (group: BatchCandidate[]) => {
    if (group.length < minGroupSize) {
      stats.excludedMeshes += group.length;
      for (const candidate of group) {
        stats.excludedTriangles += candidate.triangles;
      }
      return;
    }
    const geometries: THREE.BufferGeometry[] = [];
    let failed = false;
    for (const candidate of group) {
      const diffuse =
        (candidate.material as THREE.MeshStandardMaterial).color ??
        new THREE.Color(1, 1, 1);
      const prepared = prepareGeometry(
        candidate.mesh.geometry,
        candidate.matrix,
        diffuse,
        candidate.material.vertexColors,
      );
      if (!prepared) {
        failed = true;
        break;
      }
      geometries.push(prepared);
    }
    const mergedGeometry = failed ? null : mergeGeometries(geometries, false);
    for (const geometry of geometries) geometry.dispose();
    if (!mergedGeometry) {
      stats.excludedMeshes += group.length;
      for (const candidate of group) {
        stats.excludedTriangles += candidate.triangles;
      }
      return;
    }
    const first = group[0];
    const material = first.material.clone();
    const colored = material as THREE.MeshStandardMaterial;
    if (colored.color) colored.color.setRGB(1, 1, 1);
    material.vertexColors = true;
    material.needsUpdate = true;

    const merged = new THREE.Mesh(mergedGeometry, material);
    merged.name = 'static-batch-merged';
    merged.userData.staticBatchMerged = true;
    merged.castShadow = first.mesh.castShadow;
    merged.receiveShadow = first.mesh.receiveShadow;
    merged.frustumCulled = first.mesh.frustumCulled;
    merged.renderOrder = first.mesh.renderOrder;
    merged.layers.mask = first.mesh.layers.mask;
    if (first.mesh.customDepthMaterial) {
      merged.customDepthMaterial = first.mesh.customDepthMaterial;
    }
    if (first.mesh.customDistanceMaterial) {
      merged.customDistanceMaterial = first.mesh.customDistanceMaterial;
    }
    mergedGeometry.computeBoundingSphere();
    root.add(merged);
    mergedMeshes.push(merged);
    stats.mergedMeshes += 1;
    stats.batchedMeshes += group.length;
    for (const candidate of group) {
      stats.mergedTriangles += candidate.triangles;
      candidate.mesh.visible = false;
      hidden.push(candidate.mesh);
    }
  };

  const totalGroups =
    groupList.length +
    subPlans.reduce((sum, sub) => sum + sub.totalGroups, 0);

  const executeSlice = (
    budgetMs: number,
    now: () => number = () => performance.now(),
  ): boolean => {
    if (disposed || detached) return true;
    const sliceStart = now();
    // Reihenfolge wie der frühere synchrone Lauf: Sub-Batches
    // (animierte Gruppen) zuerst, dann die eigenen Gruppen. Das
    // Budget wird an die Sub-Pläne weitergereicht (Restbudget).
    while (nextSubIndex < subPlans.length) {
      const sub = subPlans[nextSubIndex];
      const remaining = budgetMs - (now() - sliceStart);
      const subDone = sub.executeSlice(Math.max(0, remaining), now);
      syncSubStats();
      if (!subDone) return false;
      nextSubIndex += 1;
      if (now() - sliceStart >= budgetMs) {
        return nextGroupIndex >= groupList.length;
      }
    }
    while (nextGroupIndex < groupList.length) {
      executeGroup(groupList[nextGroupIndex]);
      nextGroupIndex += 1;
      if (
        nextGroupIndex < groupList.length &&
        now() - sliceStart >= budgetMs
      ) {
        return false;
      }
    }
    syncSubStats();
    return true;
  };

  const collectMerged = (): THREE.Mesh[] => [
    ...mergedMeshes,
    ...subPlans.flatMap((sub) => sub.result().mergedMeshes),
  ];
  const collectHidden = (): THREE.Mesh[] => [
    ...hidden,
    ...subPlans.flatMap((sub) => sub.result().hiddenMeshes),
  ];

  const detachMerged = () => {
    if (disposed || detached) return;
    detached = true;
    for (const sub of subPlans) sub.result().detachMerged();
    for (const mesh of hidden) mesh.visible = true;
    for (const merged of mergedMeshes) {
      merged.parent?.remove(merged);
    }
    // Geometrie/Material bleiben bestehen (Cache-Besitz).
    hidden.length = 0;
    mergedMeshes.length = 0;
  };

  const dispose = () => {
    if (disposed || detached) return;
    disposed = true;
    for (const sub of subPlans) sub.dispose();
    for (const mesh of hidden) mesh.visible = true;
    for (const merged of mergedMeshes) {
      merged.parent?.remove(merged);
      merged.geometry.dispose();
      (merged.material as THREE.Material).dispose();
    }
    hidden.length = 0;
    mergedMeshes.length = 0;
  };

  const plan: StaticBatchPlan = {
    stats,
    totalGroups,
    get completedGroups() {
      return (
        nextGroupIndex +
        subPlans.reduce((sum, sub) => sum + sub.completedGroups, 0)
      );
    },
    executeSlice,
    result: () => ({
      stats,
      mergedMeshes: collectMerged(),
      hiddenMeshes: collectHidden(),
      detachMerged,
      dispose,
    }),
    dispose,
  };
  return plan;
}

/**
 * Synchrones Mergen (alle Slices auf einmal) — bisheriges Verhalten
 * für kleine Batches und Tests. Große Gebiets-Batches laufen über
 * planStaticBatch gesliced (StaticBatch.tsx).
 */
export function buildStaticBatch(
  root: THREE.Object3D,
  options: StaticBatchOptions = {},
): StaticBatchResult {
  const plan = planStaticBatch(root, options);
  plan.executeSlice(Number.POSITIVE_INFINITY);
  return plan.result();
}
