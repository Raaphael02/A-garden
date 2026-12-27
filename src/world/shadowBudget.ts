import * as THREE from 'three';

/**
 * Schatten-Caster-Budget für das Low-End-Profil (Paket A, zweiter
 * Low-End-Pass).
 *
 * Problem: Der Schatten-Pass zeichnet jeden Caster im
 * Schatten-Frustum erneut (1116 castShadow-Stellen im Code, im
 * first-meadow-Export vom 27.12.2026 Teil der 1,19 Mio. Dreiecke).
 * Viele davon tragen sichtbar nichts bei: Kleinteile unter ~10 cm
 * Weltradius (ihr Schatten ist bei 512er-Map über ±12 m kleiner als
 * ein Texel), transparente/Glas-/Halo-Materialien (Three rendert
 * sie im Depth-Pass opak — falsche, harte Schatten), Blattspray-
 * Shells mit customDepthMaterial (alpha-getestete Depth-Shader für
 * eine Hülle, deren Kern-Krone denselben Schatten schon wirft) und
 * weit entfernte InstancedMeshes (Horizontwald auf 27–85 m liegt
 * außerhalb der ±12-m-Schattenkamera um die Spielfigur, wird aber
 * bei jedem Schatten-Update gegen das Frustum getestet und
 * teilweise gezeichnet, sobald die Kamera Richtung Horizont
 * schaut).
 *
 * Lösung wie beim Lichtpool (lightPool.ts): Ein zentraler Syncer
 * scannt die Szene bei Gebietswechsel (gestaffelte Layer: Rescans
 * nach 5/30/90 Frames) und als Sicherheitsnetz im Intervall,
 * schaltet castShadow nur im Low-Tier für die oben genannten
 * Klassen ab und stellt den Originalwert wieder her, sobald das
 * Budget aus ist (Tier-Wechsel/Laufzeit-Absenkung rückwärts) oder
 * ein Objekt nicht mehr in die Klasse fällt. High läuft seit
 * Perf-Pass 3 im `safe`-Modus (nur nachweislich unsichtbare/
 * falsche Schatten, siehe ShadowBudgetMode); `off` stellt nur
 * ggf. wieder her.
 *
 * Zielgröße: ≤ ~120–180 echte Caster im Frustum statt mehrerer
 * hundert; der Schatten-Pass zählt in renderer.info.triangles
 * mit, das Budget senkt also Draw Calls und Dreiecke zugleich.
 */

/** Kleinteile darunter werfen im Low-Tier keinen Schatten mehr. */
export const SHADOW_BUDGET_MIN_WORLD_RADIUS_M = 0.1;
/**
 * InstancedMeshes, deren nächste Instanz weiter als das vom
 * Weltursprung entfernt ist, sind Horizont-Kulisse (OuterWorld
 * ab 27 m; das Bounding-Sphere-Zentrum läge dort fälschlich nahe
 * 0, weil der Ring den Ursprung umschließt) und werfen im
 * Low-Tier keinen Schatten. Nah-Instanzen (Perimeter-Bäume,
 * Zäune, Deko) bleiben unberührt.
 */
export const SHADOW_BUDGET_FAR_INSTANCED_MIN_DISTANCE_M = 24;

/**
 * Budget-Modi (Perf-Pass 3, Paket B):
 * - `low`: volles Budget wie bisher (A05s-Klasse).
 * - `safe`: auch im High-Tier nur Klassen, deren Schatten
 *   nachweislich nichts Sichtbares beiträgt bzw. falsch ist:
 *   Non-Mesh-Caster (Sprite/Points/Line), transparente Materialien
 *   (Three rendert sie im Depth-Pass opak — Glas/Halo/Wasser werfen
 *   heute harte falsche Schatten) und Mikro-Teile unter 8 mm
 *   Weltradius (Durchmesser ≤ 1 Texel selbst bei 2048er-Map über
 *   ±16 m, mobil 1024/±15 m ist ein Texel ~2,9 cm). Blattspray-
 *   Shells (customDepthMaterial, gewollter Alpha-Schatten) und
 *   Fern-Instanzen bleiben im High-Tier unangetastet.
 * - `off`: nichts unterdrücken, ggf. Originale wiederherstellen.
 */
export type ShadowBudgetMode = 'off' | 'safe' | 'low';
export const SHADOW_BUDGET_SAFE_MIN_WORLD_RADIUS_M = 0.008;

export interface ShadowCasterDescriptor {
  /** Aktueller castShadow-Wert (bzw. Originalwert beim Rescan). */
  castShadow: boolean;
  isInstancedMesh: boolean;
  /** customDepthMaterial gesetzt (Blattspray-Shells). */
  hasCustomDepthMaterial: boolean;
  /** Material transparent mit Opazität < 0,98 (Glas/Halo/Wasser). */
  isTransparentMaterial: boolean;
  /** Sprite/Points/Line — kein sinnvoller Depth-Caster. */
  isNonMeshCaster: boolean;
  /**
   * Weltradius der Bounding Sphere in Metern. Bei InstancedMeshes
   * ist das die Ausdehnung der ganzen Instanzmenge (kein
   * Kleinteil-Maß), deshalb greift die Radius-Regel dort nicht.
   */
  worldRadiusM: number;
  /**
   * Abstand der nächsten Instanz vom Weltursprung (XZ); bei
   * normalen Meshes Abstand des Bounding-Sphere-Zentrums.
   */
  minDistanceM: number;
}

export type ShadowSuppressionReason =
  | 'tiny'
  | 'transparent'
  | 'leaf-spray-shell'
  | 'far-instanced'
  | 'non-mesh';

/**
 * Reine Klassifikation: Warum (wenn überhaupt) ein Caster im
 * Low-Tier unterdrückt wird. `null` = Schatten bleibt.
 */
export function classifyShadowSuppression(
  descriptor: ShadowCasterDescriptor,
  mode: ShadowBudgetMode = 'low',
): ShadowSuppressionReason | null {
  if (!descriptor.castShadow || mode === 'off') return null;
  if (descriptor.isNonMeshCaster) return 'non-mesh';
  if (mode === 'safe') {
    // Gewollte Alpha-Depth-Schatten (Blattspray) nie anfassen.
    if (descriptor.hasCustomDepthMaterial) return null;
    if (descriptor.isTransparentMaterial) return 'transparent';
    if (
      !descriptor.isInstancedMesh &&
      descriptor.worldRadiusM < SHADOW_BUDGET_SAFE_MIN_WORLD_RADIUS_M
    ) {
      return 'tiny';
    }
    return null;
  }
  if (descriptor.hasCustomDepthMaterial) return 'leaf-spray-shell';
  if (descriptor.isTransparentMaterial) return 'transparent';
  if (
    descriptor.isInstancedMesh &&
    descriptor.minDistanceM > SHADOW_BUDGET_FAR_INSTANCED_MIN_DISTANCE_M
  ) {
    return 'far-instanced';
  }
  if (
    !descriptor.isInstancedMesh &&
    descriptor.worldRadiusM < SHADOW_BUDGET_MIN_WORLD_RADIUS_M
  ) {
    return 'tiny';
  }
  return null;
}

export interface ShadowBudgetSyncResult {
  /** Caster, die nach dem Sync noch castShadow=true haben. */
  activeCasters: number;
  /** Vom Budget unterdrückte Caster. */
  suppressedCasters: number;
  suppressedByReason: Record<ShadowSuppressionReason, number>;
}

const EMPTY_REASONS = (): Record<ShadowSuppressionReason, number> => ({
  tiny: 0,
  transparent: 0,
  'leaf-spray-shell': 0,
  'far-instanced': 0,
  'non-mesh': 0,
});

const scratchScale = new THREE.Vector3();
const scratchCenter = new THREE.Vector3();

function describeCaster(
  object: THREE.Object3D,
  mode: ShadowBudgetMode,
): ShadowCasterDescriptor {
  const mesh = object as THREE.Mesh;
  const isInstancedMesh = Boolean(
    (object as THREE.InstancedMesh).isInstancedMesh,
  );
  const geometry = mesh.geometry as THREE.BufferGeometry | undefined;
  let worldRadiusM = Number.POSITIVE_INFINITY;
  let minDistanceM = 0;
  if (geometry) {
    if (!geometry.boundingSphere) geometry.computeBoundingSphere();
    const sphere = geometry.boundingSphere;
    if (sphere) {
      object.getWorldScale(scratchScale);
      const maxScale = Math.max(
        Math.abs(scratchScale.x),
        Math.abs(scratchScale.y),
        Math.abs(scratchScale.z),
      );
      // InstancedMesh: Bounding Sphere umfasst bereits alle
      // Instanzen in Weltkoordinaten (computeBoundingSphere
      // rechnet die Instanzmatrizen ein), die Objektmatrix kommt
      // noch dazu. Normale Meshes: lokale Sphere × Weltmatrix.
      if (isInstancedMesh) {
        const instanced = object as THREE.InstancedMesh;
        if (!instanced.boundingSphere) instanced.computeBoundingSphere();
        const instSphere = instanced.boundingSphere;
        if (instSphere) {
          worldRadiusM = instSphere.radius * maxScale;
        }
        // Nächste Instanz zum Ursprung (XZ): Instanzpositionen
        // stehen in der instanceMatrix (Translation in Spalte 4),
        // die Objektmatrix kommt noch dazu.
        // Nächste-Instanz-Schleife nur im Low-Modus (Fern-Regel);
        // im Safe-Modus ist sie reine Verschwendung (Horizont-
        // InstancedMeshes haben tausende Instanzen).
        minDistanceM = Number.POSITIVE_INFINITY;
        const elements = instanced.instanceMatrix.array;
        if (mode !== 'low') {
          minDistanceM = 0;
        } else {
          for (let i = 0; i < instanced.count; i += 1) {
            scratchCenter
              .set(
                elements[i * 16 + 12],
                elements[i * 16 + 13],
                elements[i * 16 + 14],
              )
              .applyMatrix4(object.matrixWorld);
            const dist = Math.hypot(scratchCenter.x, scratchCenter.z);
            if (dist < minDistanceM) minDistanceM = dist;
            if (minDistanceM <= SHADOW_BUDGET_FAR_INSTANCED_MIN_DISTANCE_M) {
              break;
            }
          }
        }
        if (!Number.isFinite(minDistanceM)) minDistanceM = 0;
      } else {
        scratchCenter.copy(sphere.center).applyMatrix4(object.matrixWorld);
        worldRadiusM = sphere.radius * maxScale;
        minDistanceM = Math.hypot(scratchCenter.x, scratchCenter.z);
      }
    }
  }
  const materials = Array.isArray(mesh.material)
    ? mesh.material
    : mesh.material
      ? [mesh.material]
      : [];
  const isTransparentMaterial = materials.some(
    (material) => material.transparent && material.opacity < 0.98,
  );
  return {
    castShadow: object.castShadow,
    isInstancedMesh,
    hasCustomDepthMaterial: Boolean(mesh.customDepthMaterial),
    isTransparentMaterial,
    isNonMeshCaster: Boolean(
      (object as THREE.Sprite).isSprite ||
        (object as THREE.Points).isPoints ||
        (object as THREE.Line).isLine,
    ),
    worldRadiusM,
    minDistanceM,
  };
}

/**
 * Reversibler Syncer nach LightPool-Muster. Merkt sich den
 * Original-castShadow jedes unterdrückten Objekts und stellt ihn
 * wieder her, wenn das Budget deaktiviert wird oder das Objekt
 * bei einem Rescan nicht mehr in eine Suppress-Klasse fällt
 * (z. B. weil React castShadow neu gesetzt hat). Objekte, die die
 * Szene verlassen haben, werden beim nächsten Scan vergessen.
 */
export class ShadowBudgetSyncer {
  private suppressed = new Map<THREE.Object3D, boolean>();
  private dirty = true;

  invalidate(): void {
    this.dirty = true;
  }

  get needsSync(): boolean {
    return this.dirty;
  }

  sync(
    scene: THREE.Object3D,
    enabledOrMode: boolean | ShadowBudgetMode,
  ): ShadowBudgetSyncResult {
    const mode: ShadowBudgetMode =
      enabledOrMode === true
        ? 'low'
        : enabledOrMode === false
          ? 'off'
          : enabledOrMode;
    const enabled = mode !== 'off';
    const result: ShadowBudgetSyncResult = {
      activeCasters: 0,
      suppressedCasters: 0,
      suppressedByReason: EMPTY_REASONS(),
    };
    if (!enabled && this.suppressed.size === 0) {
      this.dirty = false;
      return result;
    }
    // Kein scene.updateMatrixWorld() mehr (Paket B): Das war ein
    // zweiter Voll-Traversal mit Matrix-Compose je Knoten (der
    // Renderer macht denselben Pass jeden Frame). describeCaster
    // aktualisiert über getWorldScale() ohnehin die Vorfahren-
    // Kette jedes Casters, dessen Matrix es liest.
    const seen = new Set<THREE.Object3D>();
    scene.traverse((object) => {
      const wasSuppressed = this.suppressed.has(object);
      if (!object.castShadow && !wasSuppressed) return;
      seen.add(object);
      if (!enabled) {
        // Budget aus: Original wiederherstellen.
        if (wasSuppressed) {
          object.castShadow = this.suppressed.get(object) ?? true;
          this.suppressed.delete(object);
        }
        if (object.castShadow) result.activeCasters += 1;
        return;
      }
      const descriptor = describeCaster(object, mode);
      // Beim Rescan zählt der Originalwert, nicht unser Override.
      if (wasSuppressed) {
        descriptor.castShadow = this.suppressed.get(object) ?? true;
      }
      const reason = classifyShadowSuppression(descriptor, mode);
      if (reason) {
        if (!wasSuppressed) {
          this.suppressed.set(object, object.castShadow);
        }
        object.castShadow = false;
        result.suppressedCasters += 1;
        result.suppressedByReason[reason] += 1;
      } else {
        if (wasSuppressed) {
          object.castShadow = this.suppressed.get(object) ?? true;
          this.suppressed.delete(object);
        }
        if (object.castShadow) result.activeCasters += 1;
      }
    });
    // Verwaiste Einträge (Objekt aus der Szene entfernt) vergessen,
    // damit die Map nicht über Weltwechsel hinweg wächst.
    for (const object of this.suppressed.keys()) {
      if (!seen.has(object)) this.suppressed.delete(object);
    }
    this.dirty = false;
    return result;
  }
}

/** Globaler Syncer (wie lightPoolSyncer), von ShadowBudget genutzt. */
export const shadowBudgetSyncer = new ShadowBudgetSyncer();
