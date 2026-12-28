import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  collectLightSignature,
  collectSceneVariants,
  materialVariantSignature,
  ShaderVariantRegistry,
  submitVariantCompile,
} from './shaderWarmup';

function box(
  material: THREE.Material,
  position: [number, number, number] = [0, 0, -5],
): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), material);
  mesh.position.set(...position);
  return mesh;
}

function camera(): THREE.PerspectiveCamera {
  const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 200);
  cam.position.set(0, 0, 0);
  cam.lookAt(0, 0, -1);
  cam.updateMatrixWorld();
  return cam;
}

describe('materialVariantSignature (Programmvarianten statt Materialien)', () => {
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const context = { kind: 'mesh' as const, receiveShadow: true, geometry };

  it('Farbe/Roughness-Werte sind Uniforms: gleiches Programm', () => {
    const a = new THREE.MeshPhysicalMaterial({
      color: '#ff0000',
      roughness: 0.2,
      clearcoat: 0.5,
    });
    const b = new THREE.MeshPhysicalMaterial({
      color: '#00ff00',
      roughness: 0.9,
      clearcoat: 0.1,
    });
    expect(materialVariantSignature(a, context)).toBe(
      materialVariantSignature(b, context),
    );
  });

  it('Define-Differenzen trennen Varianten (clearcoat, Maps, Vertexfarben)', () => {
    const plain = new THREE.MeshPhysicalMaterial({ roughness: 0.5 });
    const clearcoat = new THREE.MeshPhysicalMaterial({
      roughness: 0.5,
      clearcoat: 0.4,
    });
    const mapped = new THREE.MeshPhysicalMaterial({
      roughness: 0.5,
      map: new THREE.Texture(),
    });
    const vertexColors = new THREE.MeshPhysicalMaterial({
      roughness: 0.5,
      vertexColors: true,
    });
    const signatures = [plain, clearcoat, mapped, vertexColors].map(
      (material) => materialVariantSignature(material, context),
    );
    expect(new Set(signatures).size).toBe(4);
  });

  it('unterschiedliche Texturen im selben Slot teilen das Programm', () => {
    const a = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
    const b = new THREE.MeshStandardMaterial({ map: new THREE.Texture() });
    expect(materialVariantSignature(a, context)).toBe(
      materialVariantSignature(b, context),
    );
  });

  it('Instancing und receiveShadow sind eigene Varianten', () => {
    const material = new THREE.MeshStandardMaterial({ roughness: 0.5 });
    const mesh = materialVariantSignature(material, context);
    const instanced = materialVariantSignature(material, {
      ...context,
      kind: 'instanced',
    });
    const noReceive = materialVariantSignature(material, {
      ...context,
      receiveShadow: false,
    });
    expect(new Set([mesh, instanced, noReceive]).size).toBe(3);
  });
});

describe('collectSceneVariants (Dedupe + Reveal-Kritikalität)', () => {
  it('dedupliziert gleiche Varianten, kritikal nur sichtbar im Frustum', () => {
    const scene = new THREE.Scene();
    // Zwei gleiche Varianten vor der Kamera.
    scene.add(
      box(new THREE.MeshStandardMaterial({ color: '#f00' }), [0, 0, -5]),
    );
    scene.add(
      box(new THREE.MeshStandardMaterial({ color: '#0f0' }), [1, 0, -5]),
    );
    // Andere Variante hinter der Kamera: nicht kritisch.
    scene.add(
      box(
        new THREE.MeshPhysicalMaterial({ clearcoat: 0.5 }),
        [0, 0, 50],
      ),
    );
    // Unsichtbare Variante: nicht kritisch.
    const hidden = box(
      new THREE.MeshBasicMaterial({ color: '#00f' }),
      [0, 0, -5],
    );
    hidden.visible = false;
    scene.add(hidden);

    const variants = collectSceneVariants(scene, camera());
    expect(variants).toHaveLength(3);
    const critical = variants.filter((entry) => entry.critical);
    expect(critical).toHaveLength(1);
    expect(critical[0].material.type).toBe('MeshStandardMaterial');
  });

  it('kritikal wird hochgestuft, wenn eine Instanz im Frustum liegt', () => {
    const scene = new THREE.Scene();
    scene.add(box(new THREE.MeshStandardMaterial({}), [0, 0, 50]));
    scene.add(box(new THREE.MeshStandardMaterial({}), [0, 0, -5]));
    const variants = collectSceneVariants(scene, camera());
    expect(variants).toHaveLength(1);
    expect(variants[0].critical).toBe(true);
  });
});

describe('collectLightSignature (Scope, Lichtpool-Konstanz)', () => {
  it('zählt Lichter inkl. Schattenlichter, Fog und Environment', () => {
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff, 0x445533, 0.5));
    const sun = new THREE.DirectionalLight(0xffffff, 1);
    sun.castShadow = true;
    scene.add(sun);
    scene.add(new THREE.DirectionalLight(0xffffff, 0.3));
    for (let i = 0; i < 4; i++) scene.add(new THREE.PointLight(0xffffff, 0));
    scene.add(new THREE.SpotLight(0xffffff, 0));
    scene.fog = new THREE.Fog(0x000000, 60, 122);
    expect(collectLightSignature(scene)).toBe(
      'hemi1|amb0|dir2/1|point4/0|spot1/0|rect0|fog|noenv',
    );
    // Schatten aus (Dummy-Fehler des alten Preloads) = anderer Scope.
    sun.castShadow = false;
    expect(collectLightSignature(scene)).toContain('dir2/0');
  });
});

describe('ShaderVariantRegistry (inkrementell statt Voll-Compile)', () => {
  it('filtert Bekanntes, Scope-Wechsel leert', () => {
    const registry = new ShaderVariantRegistry();
    const entry = (key: string) => ({
      key,
      material: new THREE.MeshBasicMaterial(),
      geometry: new THREE.BoxGeometry(1, 1, 1),
      kind: 'mesh' as const,
      receiveShadow: false,
      critical: true,
    });
    registry.setScope('low');
    expect(registry.filterNew([entry('a'), entry('b')])).toHaveLength(2);
    registry.markCompiled([entry('a')]);
    expect(registry.filterNew([entry('a'), entry('b')])).toHaveLength(1);
    expect(registry.setScope('low')).toBe(false);
    expect(registry.filterNew([entry('a')])).toHaveLength(0);
    // Tier-Wechsel: andere Lichtzahl, alte Varianten wertlos.
    expect(registry.setScope('high')).toBe(true);
    expect(registry.filterNew([entry('a')])).toHaveLength(1);
  });
});

describe('submitVariantCompile (Sync-/Wartezeit getrennt)', () => {
  it('leere Tranche kostet nichts und löst sofort', async () => {
    const gl = {} as THREE.WebGLRenderer;
    const result = submitVariantCompile(gl, [], new THREE.Scene(), camera());
    expect(result.syncMs).toBe(0);
    await expect(result.done).resolves.toBeUndefined();
  });

  it('nutzt compileAsync mit targetScene und misst den Sync-Anteil', async () => {
    const calls: unknown[][] = [];
    const gl = {
      compileAsync: (
        scene: THREE.Scene,
        cam: THREE.Camera,
        target: THREE.Scene,
      ) => {
        calls.push([scene, cam, target]);
        return Promise.resolve(scene);
      },
    } as unknown as THREE.WebGLRenderer;
    const target = new THREE.Scene();
    const material = new THREE.MeshStandardMaterial({});
    const result = submitVariantCompile(
      gl,
      [
        {
          key: 'k',
          material,
          geometry: new THREE.BoxGeometry(1, 1, 1),
          kind: 'mesh',
          receiveShadow: true,
          critical: true,
        },
      ],
      target,
      camera(),
    );
    expect(result.usedAsync).toBe(true);
    expect(result.syncMs).toBeGreaterThanOrEqual(0);
    await result.done;
    expect(calls).toHaveLength(1);
    expect(calls[0][2]).toBe(target);
    // Dummy-Szene trägt dasselbe Material (kein Klon).
    const dummy = calls[0][0] as THREE.Scene;
    expect(dummy.children).toHaveLength(0); // nach done aufgeräumt
  });

  it('Fallback ohne compileAsync: synchrones compile, ehrlich gemessen', async () => {
    let compiled = false;
    const gl = {
      compile: () => {
        compiled = true;
        return new Set();
      },
    } as unknown as THREE.WebGLRenderer;
    const result = submitVariantCompile(
      gl,
      [
        {
          key: 'k',
          material: new THREE.MeshBasicMaterial(),
          geometry: new THREE.BoxGeometry(1, 1, 1),
          kind: 'mesh',
          receiveShadow: false,
          critical: true,
        },
      ],
      new THREE.Scene(),
      camera(),
    );
    expect(compiled).toBe(true);
    expect(result.usedAsync).toBe(false);
    await result.done;
  });
});
