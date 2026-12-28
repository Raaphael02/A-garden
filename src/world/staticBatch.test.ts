import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  buildStaticBatch,
  materialBatchSignature,
  NO_STATIC_BATCH_NAME,
  STATIC_BATCH_ROOT_NAME,
} from './staticBatch';

function box(
  color: string,
  position: [number, number, number],
  options: {
    roughness?: number;
    castShadow?: boolean;
    transparent?: boolean;
    vertexColors?: boolean;
  } = {},
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(1, 1, 1),
    new THREE.MeshStandardMaterial({
      color,
      roughness: options.roughness ?? 0.8,
      transparent: options.transparent ?? false,
      opacity: options.transparent ? 0.5 : 1,
      vertexColors: options.vertexColors ?? false,
    }),
  );
  mesh.position.set(...position);
  mesh.castShadow = options.castShadow ?? true;
  mesh.receiveShadow = true;
  return mesh;
}

function mergedMeshes(root: THREE.Object3D): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  root.traverse((object) => {
    if (object.userData?.staticBatchMerged === true) {
      out.push(object as THREE.Mesh);
    }
  });
  return out;
}

function triangles(geometry: THREE.BufferGeometry): number {
  return Math.floor(
    (geometry.index
      ? geometry.index.count
      : geometry.getAttribute('position').count) / 3,
  );
}

describe('buildStaticBatch', () => {
  it('mergt gleichartige Meshes trotz unterschiedlicher Farbe (Vertexfarben)', () => {
    const root = new THREE.Group();
    const a = box('#ff0000', [0, 0, 0]);
    const b = box('#00ff00', [2, 0, 0]);
    const c = box('#0000ff', [4, 0, 0]);
    root.add(a, b, c);

    const result = buildStaticBatch(root);

    expect(result.stats.sourceMeshes).toBe(3);
    expect(result.stats.batchedMeshes).toBe(3);
    expect(result.stats.mergedMeshes).toBe(1);
    // Dreieck-Invariante: gemergt = Summe der Teile (3 Boxen à 12).
    expect(result.stats.mergedTriangles).toBe(36);
    const merged = mergedMeshes(root);
    expect(merged).toHaveLength(1);
    expect(triangles(merged[0].geometry)).toBe(36);
    expect(a.visible).toBe(false);
    expect(b.visible).toBe(false);
    expect(c.visible).toBe(false);
    // Farbe ist in Vertexfarben gebacken, Material ist weiß.
    const material = merged[0].material as THREE.MeshStandardMaterial;
    expect(material.vertexColors).toBe(true);
    expect(material.color.getHex()).toBe(0xffffff);
    const colors = merged[0].geometry.getAttribute('color');
    const seen = new Set<string>();
    for (let i = 0; i < colors.count; i++) {
      seen.add(
        `${colors.getX(i).toFixed(2)},${colors.getY(i).toFixed(2)},${colors.getZ(i).toFixed(2)}`,
      );
    }
    expect(seen.size).toBe(3);
    // Positionen sind in Wurzel-Koordinaten gebacken.
    merged[0].geometry.computeBoundingBox();
    const bounds = merged[0].geometry.boundingBox;
    expect(bounds?.min.x).toBeCloseTo(-0.5);
    expect(bounds?.max.x).toBeCloseTo(4.5);
    result.dispose();
  });

  it('trennt Gruppen nach Materialparametern und Schatten-Flags', () => {
    const root = new THREE.Group();
    root.add(
      box('#ff0000', [0, 0, 0], { roughness: 0.8 }),
      box('#00ff00', [2, 0, 0], { roughness: 0.8 }),
      box('#0000ff', [4, 0, 0], { roughness: 0.3 }),
      box('#ffff00', [6, 0, 0], { roughness: 0.3 }),
      box('#ff00ff', [8, 0, 0], { castShadow: false }),
      box('#00ffff', [10, 0, 0], { castShadow: false }),
    );
    const result = buildStaticBatch(root);
    expect(result.stats.mergedMeshes).toBe(3);
    expect(result.stats.batchedMeshes).toBe(6);
    const casters = mergedMeshes(root).filter((m) => m.castShadow);
    expect(casters).toHaveLength(2);
    result.dispose();
  });

  it('lässt transparente, markierte und unsichtbare Meshes einzeln', () => {
    const root = new THREE.Group();
    const glassA = box('#ffffff', [0, 0, 0], { transparent: true });
    const glassB = box('#ffffff', [2, 0, 0], { transparent: true });
    const animated = new THREE.Group();
    animated.name = NO_STATIC_BATCH_NAME;
    const doorA = box('#ff0000', [0, 0, 0]);
    const doorB = box('#00ff00', [1, 0, 0]);
    animated.add(doorA, doorB);
    const hidden = box('#0000ff', [5, 0, 0]);
    hidden.visible = false;
    const plainA = box('#123456', [7, 0, 0]);
    const plainB = box('#654321', [9, 0, 0]);
    root.add(glassA, glassB, animated, hidden, plainA, plainB);

    const result = buildStaticBatch(root);
    expect(result.stats.batchedMeshes).toBe(2);
    expect(result.stats.excludedMeshes).toBe(5);
    expect(glassA.visible).toBe(true);
    expect(doorA.visible).toBe(true);
    expect(doorB.visible).toBe(true);
    expect(hidden.visible).toBe(false);
    expect(plainA.visible).toBe(false);
    result.dispose();
    // Dispose stellt den Ausgangszustand wieder her.
    expect(plainA.visible).toBe(true);
    expect(mergedMeshes(root)).toHaveLength(0);
  });

  it('schließt Materialien mit eigenem Shader aus', () => {
    const root = new THREE.Group();
    const makeWind = (x: number) => {
      const mesh = box('#00ff00', [x, 0, 0]);
      (mesh.material as THREE.Material).onBeforeCompile = () => {};
      return mesh;
    };
    const a = makeWind(0);
    const b = makeWind(2);
    root.add(a, b);
    const result = buildStaticBatch(root);
    expect(result.stats.batchedMeshes).toBe(0);
    expect(a.visible).toBe(true);
    expect(b.visible).toBe(true);
    result.dispose();
  });

  it('teilt Gruppen in Raumzellen für Frustum-Culling', () => {
    const root = new THREE.Group();
    root.add(
      box('#ff0000', [0, 0, 0]),
      box('#00ff00', [1, 0, 0]),
      box('#0000ff', [30, 0, 0]),
      box('#ffff00', [31, 0, 0]),
    );
    const result = buildStaticBatch(root, { cellSizeM: 12 });
    expect(result.stats.mergedMeshes).toBe(2);
    for (const merged of mergedMeshes(root)) {
      merged.geometry.computeBoundingSphere();
      // Keine weltgroße Bounding-Sphere mehr.
      expect(merged.geometry.boundingSphere?.radius).toBeLessThan(3);
    }
    result.dispose();
  });

  it('respektiert die Wurzel-Transformation (relative Koordinaten)', () => {
    const root = new THREE.Group();
    root.position.set(10, 2, -5);
    root.rotation.y = Math.PI / 2;
    const inner = new THREE.Group();
    inner.position.set(1, 0, 0);
    inner.add(box('#ff0000', [0, 0, 0]), box('#00ff00', [2, 0, 0]));
    root.add(inner);

    const result = buildStaticBatch(root);
    const merged = mergedMeshes(root);
    expect(merged).toHaveLength(1);
    merged[0].geometry.computeBoundingBox();
    // Lokal zur Wurzel: x von 0,5 bis 3,5 — Welt-Offset der Wurzel
    // darf nicht doppelt eingerechnet werden.
    expect(merged[0].geometry.boundingBox?.min.x).toBeCloseTo(0.5);
    expect(merged[0].geometry.boundingBox?.max.x).toBeCloseTo(3.5);
    result.dispose();
  });

  it('korrigiert die Wicklung bei gespiegelten Meshes', () => {
    const root = new THREE.Group();
    const mirrored = box('#ff0000', [0, 0, 0]);
    mirrored.scale.x = -1;
    const plain = box('#00ff00', [3, 0, 0]);
    root.add(mirrored, plain);
    const result = buildStaticBatch(root);
    const merged = mergedMeshes(root);
    expect(merged).toHaveLength(1);
    // Alle Dreiecke: geometrische Normale zeigt grob in Richtung der
    // gespeicherten Vertexnormalen (sonst wäre die Fläche invertiert).
    const geometry = merged[0].geometry;
    const position = geometry.getAttribute('position');
    const normal = geometry.getAttribute('normal');
    const index = geometry.index;
    expect(index).not.toBeNull();
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const ab = new THREE.Vector3();
    const ac = new THREE.Vector3();
    const faceNormal = new THREE.Vector3();
    const vertexNormal = new THREE.Vector3();
    for (let t = 0; t < (index?.count ?? 0); t += 3) {
      const i0 = index?.getX(t) ?? 0;
      const i1 = index?.getX(t + 1) ?? 0;
      const i2 = index?.getX(t + 2) ?? 0;
      a.fromBufferAttribute(position, i0);
      b.fromBufferAttribute(position, i1);
      c.fromBufferAttribute(position, i2);
      ab.subVectors(b, a);
      ac.subVectors(c, a);
      faceNormal.crossVectors(ab, ac);
      vertexNormal.fromBufferAttribute(normal, i0);
      expect(faceNormal.dot(vertexNormal)).toBeGreaterThan(0);
    }
    result.dispose();
  });

  it('verrechnet vorhandene Vertexfarben mit der Materialfarbe', () => {
    const root = new THREE.Group();
    const tinted = box('#ff0000', [0, 0, 0], { vertexColors: true });
    const vertexCount = tinted.geometry.getAttribute('position').count;
    const colors = new Float32Array(vertexCount * 3).fill(0.5);
    tinted.geometry.setAttribute(
      'color',
      new THREE.BufferAttribute(colors, 3),
    );
    const plain = box('#00ff00', [3, 0, 0]);
    root.add(tinted, plain);
    const result = buildStaticBatch(root);
    const merged = mergedMeshes(root);
    expect(merged).toHaveLength(1);
    const baked = merged[0].geometry.getAttribute('color');
    // Erste Box: Rot (1,0,0) × Vertexgrau 0,5 → (0,5,0,0).
    expect(baked.getX(0)).toBeCloseTo(0.5);
    expect(baked.getY(0)).toBeCloseTo(0);
    result.dispose();
  });

  it('lässt InstancedMeshes unangetastet', () => {
    const root = new THREE.Group();
    const instanced = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshStandardMaterial({ color: '#ff0000' }),
      4,
    );
    root.add(instanced, box('#00ff00', [3, 0, 0]), box('#0000ff', [5, 0, 0]));
    const result = buildStaticBatch(root);
    expect(result.stats.sourceMeshes).toBe(2);
    expect(instanced.visible).toBe(true);
    result.dispose();
  });

  it('animierte Gruppen mergen als eigene Batch-Wurzel', () => {
    const root = new THREE.Group();
    const hinge = new THREE.Group();
    hinge.name = STATIC_BATCH_ROOT_NAME;
    hinge.position.set(5, 0, 0);
    const leafA = box('#ff0000', [0, 0, 0]);
    const leafB = box('#00ff00', [1, 0, 0]);
    hinge.add(leafA, leafB);
    const plainA = box('#0000ff', [0, 3, 0]);
    const plainB = box('#ffff00', [2, 3, 0]);
    root.add(hinge, plainA, plainB);

    const result = buildStaticBatch(root);
    expect(result.stats.batchedMeshes).toBe(4);
    expect(result.stats.mergedMeshes).toBe(2);
    // Das Türblatt-Mesh hängt unter der Angel-Gruppe und erbt deren
    // Transform, statt in Wurzel-Koordinaten eingefroren zu sein.
    const hingeMerged = mergedMeshes(hinge);
    expect(hingeMerged).toHaveLength(1);
    hingeMerged[0].geometry.computeBoundingBox();
    expect(hingeMerged[0].geometry.boundingBox?.min.x).toBeCloseTo(-0.5);
    expect(hingeMerged[0].geometry.boundingBox?.max.x).toBeCloseTo(1.5);
    hinge.rotation.y = Math.PI / 2;
    hinge.updateWorldMatrix(true, true);
    const worldBox = new THREE.Box3().setFromObject(hingeMerged[0]);
    expect(worldBox.min.x).toBeCloseTo(4.5);
    result.dispose();
    expect(leafA.visible).toBe(true);
    expect(mergedMeshes(root)).toHaveLength(0);
  });

  it('Einzelgruppen unter minGroupSize bleiben Originale', () => {
    const root = new THREE.Group();
    const only = box('#ff0000', [0, 0, 0]);
    root.add(only);
    const result = buildStaticBatch(root);
    expect(result.stats.mergedMeshes).toBe(0);
    expect(only.visible).toBe(true);
    result.dispose();
  });
});

describe('materialBatchSignature', () => {
  it('ignoriert die diffuse Farbe, unterscheidet aber Maps und Parameter', () => {
    const red = new THREE.MeshStandardMaterial({ color: '#ff0000', roughness: 0.8 });
    const green = new THREE.MeshStandardMaterial({ color: '#00ff00', roughness: 0.8 });
    const rough = new THREE.MeshStandardMaterial({ color: '#ff0000', roughness: 0.2 });
    const textured = new THREE.MeshStandardMaterial({
      color: '#ff0000',
      roughness: 0.8,
      map: new THREE.Texture(),
    });
    expect(materialBatchSignature(red)).toBe(materialBatchSignature(green));
    expect(materialBatchSignature(red)).not.toBe(materialBatchSignature(rough));
    expect(materialBatchSignature(red)).not.toBe(materialBatchSignature(textured));
  });

  it('gibt null für ShaderMaterial und Transmission', () => {
    expect(materialBatchSignature(new THREE.ShaderMaterial())).toBeNull();
    expect(
      materialBatchSignature(
        new THREE.MeshPhysicalMaterial({ transmission: 0.9 }),
      ),
    ).toBeNull();
  });
});

describe('materialBatchSignature Default-Auslassung (Pass 5 B)', () => {
  it('Physical-Defaults teilen die Signatur, Abweichungen trennen', () => {
    const a = new THREE.MeshPhysicalMaterial({ roughness: 0.5 });
    const b = new THREE.MeshPhysicalMaterial({
      roughness: 0.5,
      clearcoat: 0,
      sheen: 0,
      ior: 1.5,
    });
    expect(materialBatchSignature(a)).toBe(materialBatchSignature(b));
    const clearcoat = new THREE.MeshPhysicalMaterial({
      roughness: 0.5,
      clearcoat: 0.4,
    });
    expect(materialBatchSignature(a)).not.toBe(
      materialBatchSignature(clearcoat),
    );
    const emissive = new THREE.MeshPhysicalMaterial({
      roughness: 0.5,
      emissive: '#221100',
    });
    expect(materialBatchSignature(a)).not.toBe(
      materialBatchSignature(emissive),
    );
    // Standard vs. Physical bleibt getrennt, auch bei gleichen Werten.
    const standard = new THREE.MeshStandardMaterial({ roughness: 0.5 });
    expect(materialBatchSignature(a)).not.toBe(
      materialBatchSignature(standard),
    );
  });
});
