import { beforeEach, describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildStaticBatch, planStaticBatch } from './staticBatch';
import {
  attachStaticBatchCacheEntry,
  clearStaticBatchCacheForTests,
  objectPath,
  releaseStaticBatchCacheEntry,
  resolvePath,
  staticBatchCacheStats,
  storeStaticBatchResult,
} from './staticBatchCache';
import { perfStats } from '../perf/perfMode';
import {
  batchCacheEventsSnapshot,
  resetAreaSwitchRegistryForTests,
} from '../perf/areaSwitch';

function box(
  color: string,
  position: [number, number, number],
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({ color, roughness: 0.8 }),
  );
  mesh.position.set(...position);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** Gleicher Baum wie beim Wiedereintritt (frische Objekte). */
function buildTree(): { root: THREE.Group; boxes: THREE.Mesh[] } {
  const root = new THREE.Group();
  const inner = new THREE.Group();
  inner.position.set(5, 0, 0);
  const boxes = [
    box('#ff0000', [0, 0, 0]),
    box('#00ff00', [2, 0, 0]),
    box('#0000ff', [0, 0, 0]),
  ];
  root.add(boxes[0], boxes[1]);
  inner.add(boxes[2]);
  root.add(inner);
  return { root, boxes };
}

function mergedCount(root: THREE.Object3D): number {
  let count = 0;
  root.traverse((object) => {
    if (object.userData?.staticBatchMerged === true) count += 1;
  });
  return count;
}

describe('staticBatchCache (Wiederverwendung statt Neu-Backen)', () => {
  beforeEach(() => {
    clearStaticBatchCacheForTests();
  });

  it('Hit hängt dieselben gemergten Meshes an und versteckt Originale', () => {
    const first = buildTree();
    const result = buildStaticBatch(first.root);
    expect(result.stats.batchedMeshes).toBe(3);
    const entry = storeStaticBatchResult('k', first.root, result);
    expect(entry).not.toBeNull();
    const mergedBefore = result.mergedMeshes[0];
    // Unmount: lösen, Geometrie bleibt bestehen.
    releaseStaticBatchCacheEntry(entry!, first.root);
    expect(mergedCount(first.root)).toBe(0);
    expect(first.boxes.every((mesh) => mesh.visible)).toBe(true);

    const second = buildTree();
    const attached = attachStaticBatchCacheEntry('k', second.root);
    expect(attached).toBe(entry);
    expect(mergedCount(second.root)).toBe(1);
    // Dieselbe Geometrie-Instanz: kein Neu-Backen, kein Klonen.
    let found: THREE.Mesh | null = null;
    second.root.traverse((object) => {
      if (object.userData?.staticBatchMerged === true) {
        found = object as THREE.Mesh;
      }
    });
    expect(found).toBe(mergedBefore);
    expect(second.boxes.every((mesh) => !mesh.visible)).toBe(true);
    expect(perfStats.batchCache.hits).toBe(1);

    releaseStaticBatchCacheEntry(entry!, second.root);
    expect(second.boxes.every((mesh) => mesh.visible)).toBe(true);
  });

  it('Eintrag in Benutzung ist ein Miss (keine Doppel-Anhängung)', () => {
    const first = buildTree();
    const result = buildStaticBatch(first.root);
    storeStaticBatchResult('k', first.root, result);
    const second = buildTree();
    expect(attachStaticBatchCacheEntry('k', second.root)).toBeNull();
    expect(mergedCount(second.root)).toBe(0);
    expect(perfStats.batchCache.misses).toBe(1);
  });

  it('Struktur-Abweichung invalidiert statt falsches Bild zu zeigen', () => {
    const first = buildTree();
    const result = buildStaticBatch(first.root);
    const entry = storeStaticBatchResult('k', first.root, result);
    releaseStaticBatchCacheEntry(entry!, first.root);

    // Wiedereintritt mit zusätzlichem Mesh (Struktur geändert).
    const second = buildTree();
    second.root.add(box('#123456', [9, 0, 0]));
    expect(attachStaticBatchCacheEntry('k', second.root)).toBeNull();
    expect(mergedCount(second.root)).toBe(0);
    expect(second.boxes.every((mesh) => mesh.visible)).toBe(true);
    expect(perfStats.batchCache.invalidations).toBe(1);
    expect(staticBatchCacheStats().entries).toBe(0);
  });

  it('doppeltes Store desselben Keys behält den ersten Eintrag', () => {
    const first = buildTree();
    const result = buildStaticBatch(first.root);
    const entry = storeStaticBatchResult('k', first.root, result);
    const second = buildTree();
    const result2 = buildStaticBatch(second.root);
    expect(storeStaticBatchResult('k', second.root, result2)).toBeNull();
    expect(staticBatchCacheStats().entries).toBe(1);
    releaseStaticBatchCacheEntry(entry!, first.root);
    result2.dispose();
  });

  it('objectPath/resolvePath sind invers', () => {
    const { root, boxes } = buildTree();
    const path = objectPath(root, boxes[2]);
    expect(path).toEqual([2, 0]);
    expect(resolvePath(root, path!)).toBe(boxes[2]);
    expect(objectPath(root, new THREE.Group())).toBeNull();
    expect(resolvePath(root, [99])).toBeNull();
  });
});

describe('planStaticBatch (geslicetes Backen)', () => {
  it('Originale bleiben sichtbar, bis ihre Gruppe gemergt ist', () => {
    const root = new THREE.Group();
    // Zwei Gruppen (verschiedene Roughness -> verschiedene Signatur).
    const a1 = box('#ff0000', [0, 0, 0]);
    const a2 = box('#00ff00', [2, 0, 0]);
    const b1 = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: '#0000ff', roughness: 0.3 }),
    );
    const b2 = new THREE.Mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: '#ffff00', roughness: 0.3 }),
    );
    b1.position.set(4, 0, 0);
    b2.position.set(6, 0, 0);
    root.add(a1, a2, b1, b2);

    const plan = planStaticBatch(root);
    expect(plan.totalGroups).toBe(2);
    // Budget 0: genau eine Gruppe pro Slice.
    expect(plan.executeSlice(0)).toBe(false);
    expect(plan.completedGroups).toBe(1);
    const hiddenAfterFirst = [a1, a2, b1, b2].filter(
      (mesh) => !mesh.visible,
    ).length;
    expect(hiddenAfterFirst).toBe(2);
    expect(plan.executeSlice(0)).toBe(true);
    expect(plan.completedGroups).toBe(2);
    expect([a1, a2, b1, b2].every((mesh) => !mesh.visible)).toBe(true);
    expect(plan.stats.batchedMeshes).toBe(4);
    expect(plan.stats.mergedMeshes).toBe(2);
    plan.dispose();
    expect([a1, a2, b1, b2].every((mesh) => mesh.visible)).toBe(true);
    expect(mergedCount(root)).toBe(0);
  });

  it('Abbruch mitten im Backen stellt den Ausgangszustand her', () => {
    const { root, boxes } = buildTree();
    const plan = planStaticBatch(root);
    plan.executeSlice(0);
    plan.dispose();
    expect(boxes.every((mesh) => mesh.visible)).toBe(true);
    expect(mergedCount(root)).toBe(0);
  });

  it('detachMerged löst ohne Dispose (Cache-Besitz)', () => {
    const { root, boxes } = buildTree();
    const result = buildStaticBatch(root);
    const geometry = result.mergedMeshes[0].geometry;
    let disposed = false;
    geometry.addEventListener('dispose', () => {
      disposed = true;
    });
    result.detachMerged();
    expect(disposed).toBe(false);
    expect(boxes.every((mesh) => mesh.visible)).toBe(true);
    expect(mergedCount(root)).toBe(0);
    // dispose danach ist No-op (Besitz abgegeben).
    result.dispose();
    expect(disposed).toBe(false);
  });
});

describe('staticBatchCache Gründe + Leer-Ergebnisse (Pass 5 B)', () => {
  beforeEach(() => {
    clearStaticBatchCacheForTests();
    resetAreaSwitchRegistryForTests();
  });

  it('Miss-Gründe: kein Eintrag vs. in Benutzung vs. invalid', () => {
    const first = buildTree();
    // Erstbesuch: kein Eintrag (korrekter Miss).
    expect(attachStaticBatchCacheEntry('k', first.root)).toBeNull();
    const result = buildStaticBatch(first.root);
    const entry = storeStaticBatchResult('k', first.root, result);
    // Doppel-Mount desselben Keys: in Benutzung.
    const second = buildTree();
    expect(attachStaticBatchCacheEntry('k', second.root)).toBeNull();
    releaseStaticBatchCacheEntry(entry!, first.root);
    // Struktur geändert: invalid.
    second.root.add(box('#123456', [9, 0, 0]));
    expect(attachStaticBatchCacheEntry('k', second.root)).toBeNull();
    const events = batchCacheEventsSnapshot();
    expect(events['miss-no-entry']).toBe(1);
    expect(events['miss-in-use']).toBe(1);
    expect(events['miss-invalid']).toBe(1);
    expect(events.hit).toBe(0);
  });

  it('leeres Ergebnis wird nicht gecacht (blockiert sonst Mergen)', () => {
    const root = new THREE.Group();
    const single = box('#ff0000', [0, 0, 0]);
    root.add(single);
    const result = buildStaticBatch(root);
    // Einzel-Mesh: Gruppe zu klein, nichts gemergt.
    expect(result.mergedMeshes).toHaveLength(0);
    expect(storeStaticBatchResult('leer', root, result)).toBeNull();
    expect(staticBatchCacheStats().entries).toBe(0);
    expect(batchCacheEventsSnapshot()['store-skipped-empty']).toBe(1);
    result.dispose();
  });
});
