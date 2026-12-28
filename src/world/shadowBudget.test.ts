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
  worldHeightM: 1,
  instanceWorldRadiusM: Number.POSITIVE_INFINITY,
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

  it('suppresses tiny casters below 30 cm radius unless tall (Perf-Pass 5)', () => {
    expect(
      classifyShadowSuppression({ ...base, worldRadiusM: 0.29, worldHeightM: 0.4 }),
    ).toBe('tiny');
    expect(
      classifyShadowSuppression({ ...base, worldRadiusM: 0.3, worldHeightM: 0.4 }),
    ).toBeNull();
    // Schlanker Pfosten: kleiner Radius, aber hoher Linienschatten.
    expect(
      classifyShadowSuppression({ ...base, worldRadiusM: 0.12, worldHeightM: 1.1 }),
    ).toBeNull();
  });

  it('suppresses far small single meshes, keeps far large parts', () => {
    expect(
      classifyShadowSuppression({ ...base, worldRadiusM: 1, minDistanceM: 24 }),
    ).toBe('far');
    expect(
      classifyShadowSuppression({ ...base, worldRadiusM: 3, minDistanceM: 24 }),
    ).toBeNull();
    expect(
      classifyShadowSuppression({ ...base, worldRadiusM: 1, minDistanceM: 19 }),
    ).toBeNull();
    // Safe/High: Fern-Regel gilt nicht.
    expect(
      classifyShadowSuppression(
        { ...base, worldRadiusM: 1, minDistanceM: 24 },
        'safe',
      ),
    ).toBeNull();
  });

  it('suppresses flat small casters, keeps large flat surfaces', () => {
    // Trittstein/Matte: 6 cm hoch, Radius 0,4 m → nur Schattensaum.
    expect(
      classifyShadowSuppression({ ...base, worldRadiusM: 0.4, worldHeightM: 0.06 }),
    ).toBe('flat');
    // Tisch-/Bankfläche (Radius ≥ 0,5 m) behält ihren Schatten.
    expect(
      classifyShadowSuppression({ ...base, worldRadiusM: 0.8, worldHeightM: 0.06 }),
    ).toBeNull();
    // Kleine, aber hohe Teile (Laternenpfosten) bleiben Caster.
    expect(
      classifyShadowSuppression({ ...base, worldRadiusM: 0.3, worldHeightM: 1.1 }),
    ).toBeNull();
  });

  it('suppresses instanced meshes whose largest instance is a small part', () => {
    expect(
      classifyShadowSuppression({
        ...base,
        isInstancedMesh: true,
        worldRadiusM: 18,
        instanceWorldRadiusM: 0.44,
      }),
    ).toBe('small-instanced');
    // Fels-Cluster (Instanzradius 0,62 m) bleibt Caster; die
    // Gesamtmengen-Radius-Regel gilt weiter nicht für Instanzen.
    expect(
      classifyShadowSuppression({
        ...base,
        isInstancedMesh: true,
        worldRadiusM: 0.05,
        instanceWorldRadiusM: 0.62,
      }),
    ).toBeNull();
  });

  it('safe mode keeps flat/small-instanced casters (High unverändert)', () => {
    expect(
      classifyShadowSuppression(
        { ...base, worldRadiusM: 0.4, worldHeightM: 0.06 },
        'safe',
      ),
    ).toBeNull();
    expect(
      classifyShadowSuppression(
        { ...base, isInstancedMesh: true, instanceWorldRadiusM: 0.1 },
        'safe',
      ),
    ).toBeNull();
    // 12 cm: Low tiny, Safe sichtbarer Schatten.
    expect(
      classifyShadowSuppression(
        { ...base, worldRadiusM: 0.12, worldHeightM: 0.2 },
        'safe',
      ),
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
    // Großes normales Mesh weit draußen (Landmark) behält Schatten.
    expect(
      classifyShadowSuppression({ ...base, worldRadiusM: 4, minDistanceM: 40 }),
    ).toBeNull();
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

  it('suppresses small-instance and flat casters in a real scene', () => {
    const scene = new THREE.Scene();
    const mat = new THREE.MeshStandardMaterial();
    // Kiesel-Instanzen: Geometrie-Radius 0,085 × Skala ≤ 1,8.
    const pebbles = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.085, 6, 5),
      mat,
      3,
    );
    const rocks = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.62, 6, 5),
      mat,
      2,
    );
    const dummy = new THREE.Object3D();
    [1, 1.8, 0.6].forEach((scale, i) => {
      dummy.position.set(i * 2, 0, 0);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      pebbles.setMatrixAt(i, dummy.matrix);
    });
    [1, 1.4].forEach((scale, i) => {
      dummy.position.set(i * 3, 0, 4);
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      rocks.setMatrixAt(i, dummy.matrix);
    });
    pebbles.castShadow = true;
    rocks.castShadow = true;
    const steppingStone = mesh(
      new THREE.BoxGeometry(0.7, 0.06, 0.5),
      mat,
      [0, 0.03, -4],
    );
    const tableTop = mesh(
      new THREE.BoxGeometry(1.6, 0.06, 0.9),
      mat,
      [4, 0.75, -4],
    );
    scene.add(pebbles, rocks, steppingStone, tableTop);

    const syncer = new ShadowBudgetSyncer();
    const result = syncer.sync(scene, true);
    expect(pebbles.castShadow).toBe(false);
    expect(rocks.castShadow).toBe(true);
    expect(steppingStone.castShadow).toBe(false);
    expect(tableTop.castShadow).toBe(true);
    expect(result.suppressedByReason['small-instanced']).toBe(1);
    expect(result.suppressedByReason.flat).toBe(1);

    syncer.sync(scene, false);
    expect(pebbles.castShadow).toBe(true);
    expect(steppingStone.castShadow).toBe(true);
  });

  it('accounts world scale for the tiny rule and prunes removed objects', () => {
    const scene = new THREE.Scene();
    const scaled = mesh(
      new THREE.SphereGeometry(0.05, 8, 6),
      new THREE.MeshStandardMaterial(),
    );
    scaled.scale.setScalar(8); // Weltradius 0,4 m → bleibt Caster.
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
