import type * as THREE from 'three';
import { noteBatchCacheEvent } from '../perf/areaSwitch';
import { perfStats } from '../perf/perfMode';
import type { StaticBatchResult, StaticBatchStats } from './staticBatch';

/**
 * Cache für StaticBatch-Ergebnisse je Gebiet + Tier (Perf-Pass 4,
 * Paket A).
 *
 * Vorher wurde jeder Batch bei jedem Gebietswechsel neu gebacken
 * und beim Verlassen disposed — der Wiederbesuch (Messung
 * 27.12.2026: 2,79 s) bezahlte Mount + komplettes Neu-Backen,
 * obwohl sich an der statischen Kulisse nichts geändert hatte.
 *
 * Verfahren: Nach dem Backen werden die gemergten Meshes mit ihren
 * Baum-Pfaden (Kind-Indizes ab Batch-Wurzel) und die versteckten
 * Originale mit Pfad + Dreieck-Fingerabdruck gespeichert. Beim
 * Wiedereintritt wird derselbe Komponentenbaum neu gemountet
 * (Originale bleiben Raycast-Ziele), die gecachten gemergten
 * Meshes werden an den aufgelösten Pfaden wieder eingehängt und
 * die Originale versteckt — ohne Geometrie-Klonen, Vertexfarb-
 * Schleifen und mergeGeometries.
 *
 * Sicherheit: Der Cache-Key (StaticBatch.tsx) enthält cacheId +
 * batchKey + Tier + Zellgröße + Transform; der batchKey-Vertrag
 * (staticBatch.ts) verlangt bereits, dass er jede Aussehens-/
 * Strukturänderung abdeckt. Zusätzlich validiert der Hit die
 * Baumstruktur (Quell-Mesh-Zahl, Pfade, Dreieck-Fingerabdrücke);
 * bei Abweichung wird der Eintrag verworfen und frisch gebacken —
 * nie ein falsches Bild aus dem Cache.
 *
 * Speicher: LRU mit Byte-Budget (Proxy aus Attributgrößen der
 * gemergten Geometrien). Einträge in Benutzung (aktuell gemountet)
 * werden nie evictet. Tier-Wechsel braucht kein explizites Leeren
 * (Tier steht im Key; alte Einträge fallen per LRU heraus),
 * `clearStaticBatchCache` steht Paket B trotzdem als Schnittstelle
 * zur Verfügung.
 */

export const STATIC_BATCH_CACHE_MAX_BYTES = 32 * 1024 * 1024;
export const STATIC_BATCH_CACHE_MAX_ENTRIES = 96;

interface CachedMergedMesh {
  /** Pfad zur Eltern-Gruppe ab Batch-Wurzel (Kind-Indizes). */
  parentPath: number[];
  mesh: THREE.Mesh;
}

interface CachedHiddenMesh {
  path: number[];
  triangles: number;
}

export interface StaticBatchCacheEntry {
  key: string;
  stats: StaticBatchStats;
  merged: CachedMergedMesh[];
  hidden: CachedHiddenMesh[];
  estimatedBytes: number;
  inUse: boolean;
  lastUsedAt: number;
}

const entries = new Map<string, StaticBatchCacheEntry>();
let totalBytes = 0;

function triangleCount(geometry: THREE.BufferGeometry): number {
  const position = geometry.getAttribute('position');
  if (!position) return 0;
  return Math.floor(
    (geometry.index ? geometry.index.count : position.count) / 3,
  );
}

function geometryBytes(geometry: THREE.BufferGeometry): number {
  let bytes = 0;
  for (const name of Object.keys(geometry.attributes)) {
    const attribute = geometry.getAttribute(name);
    bytes += attribute.array.byteLength;
  }
  if (geometry.index) bytes += geometry.index.array.byteLength;
  return bytes;
}

/** Pfad (Kind-Indizes) von root zu object, null wenn nicht enthalten. */
export function objectPath(
  root: THREE.Object3D,
  object: THREE.Object3D,
): number[] | null {
  const path: number[] = [];
  let current: THREE.Object3D | null = object;
  while (current && current !== root) {
    const parent: THREE.Object3D | null = current.parent;
    if (!parent) return null;
    const index = parent.children.indexOf(current);
    if (index < 0) return null;
    path.unshift(index);
    current = parent;
  }
  return current === root ? path : null;
}

export function resolvePath(
  root: THREE.Object3D,
  path: readonly number[],
): THREE.Object3D | null {
  let current: THREE.Object3D = root;
  for (const index of path) {
    const next = current.children[index];
    if (!next) return null;
    current = next;
  }
  return current;
}

function countSourceMeshes(root: THREE.Object3D): number {
  let count = 0;
  const stack: THREE.Object3D[] = [root];
  while (stack.length > 0) {
    const object = stack.pop() as THREE.Object3D;
    if (object.userData?.staticBatchMerged === true) continue;
    if (
      object !== root &&
      (object as THREE.Mesh).isMesh &&
      !(object as THREE.InstancedMesh).isInstancedMesh &&
      !(object as THREE.SkinnedMesh).isSkinnedMesh
    ) {
      count += 1;
    }
    for (const child of object.children) stack.push(child);
  }
  return count;
}

function syncPerfStats(): void {
  perfStats.batchCache.entries = entries.size;
  perfStats.batchCache.estimatedBytes = totalBytes;
}

function disposeEntry(entry: StaticBatchCacheEntry): void {
  for (const { mesh } of entry.merged) {
    mesh.parent?.remove(mesh);
    mesh.geometry.dispose();
    (mesh.material as THREE.Material).dispose();
  }
  totalBytes -= entry.estimatedBytes;
  entries.delete(entry.key);
  syncPerfStats();
}

function evictOverflow(protectedKey: string): void {
  while (
    entries.size > STATIC_BATCH_CACHE_MAX_ENTRIES ||
    totalBytes > STATIC_BATCH_CACHE_MAX_BYTES
  ) {
    let oldest: StaticBatchCacheEntry | null = null;
    for (const entry of entries.values()) {
      if (entry.inUse || entry.key === protectedKey) continue;
      if (!oldest || entry.lastUsedAt < oldest.lastUsedAt) {
        oldest = entry;
      }
    }
    if (!oldest) return; // Alles in Benutzung: lieber über Budget.
    perfStats.batchCache.evictions += 1;
    disposeEntry(oldest);
  }
}

/**
 * Frisch gebackenes Ergebnis in den Cache übernehmen. Die
 * gemergten Meshes bleiben eingehängt (Eintrag ist inUse, bis
 * `releaseStaticBatchCacheEntry` beim Unmount sie löst). Gibt den
 * Eintrag zurück oder null, wenn der Key schon existiert (dann
 * besitzt der Aufrufer sein Ergebnis weiter selbst) oder Pfade
 * nicht auflösbar sind.
 */
export function storeStaticBatchResult(
  key: string,
  root: THREE.Object3D,
  result: StaticBatchResult,
  nowMs: number = performance.now(),
): StaticBatchCacheEntry | null {
  if (entries.has(key)) {
    noteBatchCacheEvent('store-key-exists');
    return null;
  }
  if (result.mergedMeshes.length === 0) {
    // Nichts gemergt (alle Gruppen ausgeschlossen/zu klein oder
    // Teilbaum beim Backen unsichtbar): Ein leerer Eintrag würde
    // als „Hit" späteres echtes Mergen für immer blockieren.
    noteBatchCacheEvent('store-skipped-empty');
    return null;
  }
  const merged: CachedMergedMesh[] = [];
  let estimatedBytes = 0;
  for (const mesh of result.mergedMeshes) {
    const parent = mesh.parent;
    if (!parent) {
      noteBatchCacheEvent('store-path-failed');
      return null;
    }
    const parentPath = objectPath(root, parent);
    if (!parentPath) {
      noteBatchCacheEvent('store-path-failed');
      return null;
    }
    merged.push({ parentPath, mesh });
    estimatedBytes += geometryBytes(mesh.geometry);
  }
  const hidden: CachedHiddenMesh[] = [];
  for (const mesh of result.hiddenMeshes) {
    const path = objectPath(root, mesh);
    if (!path) {
      noteBatchCacheEvent('store-path-failed');
      return null;
    }
    hidden.push({ path, triangles: triangleCount(mesh.geometry) });
  }
  const entry: StaticBatchCacheEntry = {
    key,
    stats: { ...result.stats },
    merged,
    hidden,
    estimatedBytes,
    inUse: true,
    lastUsedAt: nowMs,
  };
  entries.set(key, entry);
  totalBytes += estimatedBytes;
  syncPerfStats();
  evictOverflow(key);
  return entry;
}

/**
 * Cache-Hit an einen frisch gemounteten Baum hängen: Pfade
 * validieren, gemergte Meshes einhängen, Originale verstecken.
 * Gibt den Eintrag (inUse) zurück oder null bei Miss/Invalidierung
 * (Aufrufer backt dann frisch). Ein Eintrag in Benutzung zählt als
 * Miss — dieselben Meshes können nicht an zwei Bäumen hängen.
 */
export function attachStaticBatchCacheEntry(
  key: string,
  root: THREE.Object3D,
  nowMs: number = performance.now(),
): StaticBatchCacheEntry | null {
  const entry = entries.get(key);
  if (!entry || entry.inUse) {
    perfStats.batchCache.misses += 1;
    // Grund unterscheiden: Erstbesuch (kein Eintrag) ist korrekt,
    // in-use heißt Doppel-Mount desselben Keys oder Release-Leak.
    noteBatchCacheEvent(entry ? 'miss-in-use' : 'miss-no-entry');
    return null;
  }
  // Validierung vor jeder Mutation: Struktur muss exakt passen.
  const valid =
    countSourceMeshes(root) === entry.stats.sourceMeshes &&
    entry.merged.every(
      ({ parentPath }) => resolvePath(root, parentPath) !== null,
    ) &&
    entry.hidden.every(({ path, triangles }) => {
      const target = resolvePath(root, path) as THREE.Mesh | null;
      return (
        target !== null &&
        target.isMesh === true &&
        triangleCount(target.geometry) === triangles
      );
    });
  if (!valid) {
    perfStats.batchCache.invalidations += 1;
    perfStats.batchCache.misses += 1;
    noteBatchCacheEvent('miss-invalid');
    disposeEntry(entry);
    return null;
  }
  // Erst alle Ziele auflösen, dann mutieren (Anhängen verändert
  // Kind-Indizes am Ende der Eltern, nicht die aufgelösten Pfade).
  const parents = entry.merged.map(
    ({ parentPath }) => resolvePath(root, parentPath) as THREE.Object3D,
  );
  const hiddenMeshes = entry.hidden.map(
    ({ path }) => resolvePath(root, path) as THREE.Mesh,
  );
  entry.merged.forEach(({ mesh }, index) => {
    parents[index].add(mesh);
  });
  for (const mesh of hiddenMeshes) {
    mesh.visible = false;
  }
  entry.inUse = true;
  entry.lastUsedAt = nowMs;
  perfStats.batchCache.hits += 1;
  noteBatchCacheEvent('hit');
  return entry;
}

/**
 * Eintrag beim Unmount lösen: gemergte Meshes aus dem Baum nehmen
 * (Geometrie/Material bleiben für den Wiedereintritt bestehen),
 * Originale wieder zeigen (sie unmounten ohnehin).
 */
export function releaseStaticBatchCacheEntry(
  entry: StaticBatchCacheEntry,
  root: THREE.Object3D,
): void {
  for (const { mesh } of entry.merged) {
    mesh.parent?.remove(mesh);
  }
  for (const { path } of entry.hidden) {
    const target = resolvePath(root, path);
    if (target) target.visible = true;
  }
  entry.inUse = false;
  entry.lastUsedAt = performance.now();
  evictOverflow(entry.key);
}

/** Alle Einträge verwerfen (Tier-Wechsel-Schnittstelle Paket B). */
export function clearStaticBatchCache(): void {
  for (const entry of [...entries.values()]) {
    if (!entry.inUse) disposeEntry(entry);
  }
  syncPerfStats();
}

export function staticBatchCacheStats(): {
  entries: number;
  estimatedBytes: number;
  inUseEntries: number;
} {
  let inUseEntries = 0;
  for (const entry of entries.values()) {
    if (entry.inUse) inUseEntries += 1;
  }
  return { entries: entries.size, estimatedBytes: totalBytes, inUseEntries };
}

/** Nur für Tests: Cache komplett leeren inkl. inUse-Einträge. */
export function clearStaticBatchCacheForTests(): void {
  for (const entry of [...entries.values()]) {
    disposeEntry(entry);
  }
  totalBytes = 0;
  perfStats.batchCache.entries = 0;
  perfStats.batchCache.estimatedBytes = 0;
  perfStats.batchCache.hits = 0;
  perfStats.batchCache.misses = 0;
  perfStats.batchCache.evictions = 0;
  perfStats.batchCache.invalidations = 0;
}
