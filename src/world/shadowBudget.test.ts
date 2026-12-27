import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  classifyShadowSuppression,
  ShadowBudgetSyncer,
  type ShadowCasterDescriptor,
} from './shadowBudget';

const base: ShadowCasterDescriptor = {
  castShadow: true,
  isInstancedMesh: false,
  hasCustomDepthMaterial: false,
  isTransparentMaterial: false,
  isNonMeshCaster: false,
  worldRadiusM: 1,
  minDistanceM: 5,
};

describe('classifyShadowSuppression', () => {
  it('keeps normal casters', () => {
    expect(classifyShadowSuppression(base)).toBeNull();
  });

  it('ignores objects without castShadow', () => {
    expect(
      classifyShadowSuppression({ ...base, castShadow: false, worldRadiusM: 0.01 }),
    ).toBeNull();
  });

  it('suppresses tiny casters below 10 cm world radius', () => {
    expect(classifyShadowSuppression({ ...base, worldRadiusM: 0.09 })).toBe('tiny');
    expect(classifyShadowSuppression({ ...base, worldRadiusM: 0.1 })).toBeNull();
  });

  it('does not apply the radius rule to instanced meshes', () => {
    expect(
      classifyShadowSuppression({
        ...base,
        isInstancedMesh: true,
        worldRadiusM: 0.05,
      }),
    ).toBeNull();
  });

  it('suppresses transparent, leaf-spray and non-mesh casters', () => {
    expect(
      classifyShadowSuppression({ ...base, isTransparentMaterial: true }),
    ).toBe('transparent');
    expect(
      classifyShadowSuppression({ ...base, hasCustomDepthMaterial: true }),
    ).toBe('leaf-spray-shell');
    expect(
      classifyShadowSuppression({ ...base, isNonMeshCaster: true }),
    ).toBe('non-mesh');
  });

  it('suppresses far instanced meshes (horizon ring) only', () => {
    expect(
      classifyShadowSuppression({
        ...base,
        isInstancedMesh: true,
        minDistanceM: 27,
      }),
    ).toBe('far-instanced');
    expect(
      classifyShadowSuppression({
        ...base,
        isInstancedMesh: true,
        minDistanceM: 20,
      }),
    ).toBeNull();
    // Normales Mesh weit draußen (Landmark) behält seinen Schatten.
    expect(classifyShadowSuppression({ ...base, minDistanceM: 40 })).toBeNull();
  });
});

function mesh(
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  position: [number, number, number] = [0, 0, 0],
): THREE.Mesh {
  const m = new THREE.Mesh(geometry, material);
  m.position.set(...position);
  m.castShadow = true;
  return m;
}

describe('ShadowBudgetSyncer', () => {
  it('suppresses tiny/transparent/spray casters and restores on disable', () => {
    const scene = new THREE.Scene();
    const big = mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
    const tiny = mesh(
      new THREE.SphereGeometry(0.05, 8, 6),
      new THREE.MeshStandardMaterial(),
      [2, 0, 0],
    );
    const glass = mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0.4 }),
      [4, 0, 0],
    );
    const spray = mesh(
      new THREE.SphereGeometry(1, 8, 6),
      new THREE.MeshStandardMaterial(),
      [6, 0, 0],
    );
    spray.customDepthMaterial = new THREE.MeshDepthMaterial();
    scene.add(big, tiny, glass, spray);

    const syncer = new ShadowBudgetSyncer();
    const result = syncer.sync(scene, true);
    expect(big.castShadow).toBe(true);
    expect(tiny.castShadow).toBe(false);
    expect(glass.castShadow).toBe(false);
    expect(spray.castShadow).toBe(false);
    expect(result.activeCasters).toBe(1);
    expect(result.suppressedCasters).toBe(3);
    expect(result.suppressedByReason.tiny).toBe(1);
    expect(result.suppressedByReason.transparent).toBe(1);
    expect(result.suppressedByReason['leaf-spray-shell']).toBe(1);

    // Rescan ist idempotent (Originalwert zählt, nicht der Override).
    const again = syncer.sync(scene, true);
    expect(again.suppressedCasters).toBe(3);
    expect(tiny.castShadow).toBe(false);

    // Budget aus = High-Tier-Verhalten, alles wiederhergestellt.
    syncer.sync(scene, false);
    expect(tiny.castShadow).toBe(true);
    expect(glass.castShadow).toBe(true);
    expect(spray.castShadow).toBe(true);
  });

  it('suppresses horizon-ring instanced meshes by nearest instance', () => {
    const scene = new THREE.Scene();
    const geo = new THREE.ConeGeometry(1, 3, 6);
    const mat = new THREE.MeshStandardMaterial();
    const far = new THREE.InstancedMesh(geo, mat, 3);
    const near = new THREE.InstancedMesh(geo, mat, 2);
    const dummy = new THREE.Object3D();
    // Ring um den Ursprung: Zentrum nahe 0, nächste Instanz 30 m.
    [[30, 0], [-32, 5], [0, -40]].forEach(([x, z], i) => {
      dummy.position.set(x, 0, z);
      dummy.updateMatrix();
      far.setMatrixAt(i, dummy.matrix);
    });
    [[8, 0], [-10, 3]].forEach(([x, z], i) => {
      dummy.position.set(x, 0, z);
      dummy.updateMatrix();
      near.setMatrixAt(i, dummy.matrix);
    });
    far.castShadow = true;
    near.castShadow = true;
    scene.add(far, near);

    const syncer = new ShadowBudgetSyncer();
    const result = syncer.sync(scene, true);
    expect(far.castShadow).toBe(false);
    expect(near.castShadow).toBe(true);
    expect(result.suppressedByReason['far-instanced']).toBe(1);
  });

  it('accounts world scale for the tiny rule and prunes removed objects', () => {
    const scene = new THREE.Scene();
    const scaled = mesh(
      new THREE.SphereGeometry(0.05, 8, 6),
      new THREE.MeshStandardMaterial(),
    );
    scaled.scale.setScalar(4); // Weltradius 0,2 m → bleibt Caster.
    const tiny = mesh(
      new THREE.SphereGeometry(0.05, 8, 6),
      new THREE.MeshStandardMaterial(),
      [3, 0, 0],
    );
    scene.add(scaled, tiny);
    const syncer = new ShadowBudgetSyncer();
    syncer.sync(scene, true);
    expect(scaled.castShadow).toBe(true);
    expect(tiny.castShadow).toBe(false);

    scene.remove(tiny);
    const result = syncer.sync(scene, true);
    expect(result.suppressedCasters).toBe(0);
    // Kein Leak: Deaktivieren danach ist ein No-Op ohne Fehler.
    expect(() => syncer.sync(scene, false)).not.toThrow();
  });
});

describe('ShadowBudget safe mode (High-Tier, Perf-Pass 3 Paket B)', () => {
  it('classifies only invisible/false shadows in safe mode', () => {
    expect(
      classifyShadowSuppression({ ...base, isTransparentMaterial: true }, 'safe'),
    ).toBe('transparent');
    expect(
      classifyShadowSuppression({ ...base, isNonMeshCaster: true }, 'safe'),
    ).toBe('non-mesh');
    expect(
      classifyShadowSuppression({ ...base, worldRadiusM: 0.005 }, 'safe'),
    ).toBe('tiny');
    // 5 cm: im Low-Budget tiny, im Safe-Modus sichtbarer Schatten.
    expect(
      classifyShadowSuppression({ ...base, worldRadiusM: 0.05 }, 'safe'),
    ).toBeNull();
    // Blattspray-Shell und Fern-Instanzen bleiben im High-Tier.
    expect(
      classifyShadowSuppression(
        { ...base, hasCustomDepthMaterial: true, isTransparentMaterial: true },
        'safe',
      ),
    ).toBeNull();
    expect(
      classifyShadowSuppression(
        { ...base, isInstancedMesh: true, minDistanceM: 60 },
        'safe',
      ),
    ).toBeNull();
    expect(classifyShadowSuppression(base, 'off')).toBeNull();
  });

  it('syncer safe mode suppresses glass, keeps spray, restores on off', () => {
    const scene = new THREE.Scene();
    const glass = mesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0.4 }),
    );
    const spray = mesh(
      new THREE.SphereGeometry(1, 8, 6),
      new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.9 }),
      [3, 0, 0],
    );
    spray.customDepthMaterial = new THREE.MeshDepthMaterial();
    const small = mesh(
      new THREE.SphereGeometry(0.05, 8, 6),
      new THREE.MeshStandardMaterial(),
      [6, 0, 0],
    );
    scene.add(glass, spray, small);
    const syncer = new ShadowBudgetSyncer();
    const result = syncer.sync(scene, 'safe');
    expect(glass.castShadow).toBe(false);
    expect(spray.castShadow).toBe(true);
    expect(small.castShadow).toBe(true);
    expect(result.suppressedCasters).toBe(1);
    syncer.sync(scene, 'off');
    expect(glass.castShadow).toBe(true);
  });
});
