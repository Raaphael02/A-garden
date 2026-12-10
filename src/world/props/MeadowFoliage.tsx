/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  getGraphicsCapabilities,
  resolveGraphicsQualityProfile,
} from '../../core/graphics';
import { useGameStore } from '../../state/useGameStore';
import {
  createOrganicGrassClusterGeometry,
  smoothVertexNormals,
} from '../organicGeometries';
import { getProceduralTextureSet } from '../proceduralTextures';
import { getAtmosphereElapsedSec } from '../atmosphereCatalog';
import { getFirstMeadowHeight, getNormalizedPondDistance } from '../terrainMath';
import { resolveWindForStoreState } from '../windSystem';
import {
  FIRST_MEADOW_FENCES,
  FIRST_MEADOW_TREES,
  isPointNearFirstMeadowScenicProp,
  MEADOW_HERO_TREE_POS,
} from './firstMeadowPropLayout';

function createWildflowerStemGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.015, 0.14, 0.01),
    new THREE.Vector3(0.03, 0.28, 0.015),
  ]);
  const geom = new THREE.TubeGeometry(curve, 6, 0.008, 5, false);
  geom.computeBoundingSphere();
  return geom;
}

function createWildflowerBlossomGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const petalCount = 6;

  for (let i = 0; i < petalCount; i++) {
    const angle = (i / petalCount) * Math.PI * 2;
    const petal = new THREE.SphereGeometry(0.028, 8, 6);
    petal.scale(0.65, 0.26, 1.35);
    petal.rotateX(-0.18);
    petal.translate(0, 0.0, 0.038);
    petal.rotateY(angle);
    parts.push(petal);
  }

  const center = new THREE.SphereGeometry(0.022, 8, 6);
  center.scale(1, 0.6, 1);
  center.translate(0, 0.008, 0);
  parts.push(center);

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.translate(0.03, 0.285, 0.015);
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

function createMossCushionGeometry(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(0.32, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 1 + 0.15 * Math.sin(x * 11 + z * 9);
    pos.setXYZ(i, x * n * 1.15, (y < 0 ? 0 : y * 0.22) * n, z * n * 0.95);
  }
  smoothVertexNormals(geo);
  geo.computeBoundingSphere();
  return geo;
}

function createFallenLeafGeometry(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(0.075, 0.11, 1, 2);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const t = Math.abs(z) / 0.055;
    pos.setX(i, x * (1 - t * 0.72));
    pos.setY(i, 0.006 * Math.cos(z * 22));
  }
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}

function isBlockedPlacement(x: number, z: number): boolean {
  if (getNormalizedPondDistance(x, z) < 1.15) {
    return true;
  }
  if (Math.hypot(x - -3.85, z - -3.35) < 1.35) {
    return true;
  }
  if (
    Math.hypot(x - MEADOW_HERO_TREE_POS.x, z - MEADOW_HERO_TREE_POS.z) < 1.15
  ) {
    return true;
  }
  if (Math.abs(x - -9.15) < 2.85 && Math.abs(z - -6.75) < 2.55) {
    return true;
  }
  if (isPointNearFirstMeadowScenicProp(x, z, 0.08)) {
    return true;
  }
  if (x > -3.7 && x < 1.2 && z > -2.6 && z < 9.5) {
    const centerLineX = -1.1 - (z - 2.0) * 0.22;
    if (Math.abs(x - centerLineX) < 0.95) {
      return true;
    }
  }
  if (x > -1.2 && x < 2.3 && z > -2.5 && z < 2.4) {
    const diagDist = Math.abs((z - 1.0) + (x - 0.1) * 1.1);
    if (diagDist < 0.85) {
      return true;
    }
  }
  return false;
}

function createPondReedGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const offsets: Array<[number, number, number, number]> = [
    [0, 0.42, 0, 0.04],
    [0.06, 0.36, 0.04, -0.07],
    [-0.05, 0.38, 0.05, 0.06],
  ];
  offsets.forEach(([ox, h, oz, lean], idx) => {
    const stalk = new THREE.CylinderGeometry(0.011, 0.018, h * 2, 6);
    stalk.translate(ox, h, oz);
    stalk.rotateZ(lean);
    parts.push(stalk);

    if (idx === 0 || idx === 1) {
      const head = new THREE.CapsuleGeometry(0.028, 0.13, 5, 8);
      head.translate(ox, h * 1.78, oz);
      head.rotateZ(lean);
      parts.push(head);
    }
  });
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

export function MeadowFoliage() {
  const capabilities = useMemo(() => getGraphicsCapabilities(), []);
  const highQuality = useGameStore((state) => state.highQuality);
  const qualityProfile = resolveGraphicsQualityProfile(
    capabilities,
    highQuality,
  );

  const grassRef = useRef<THREE.InstancedMesh>(null);
  const stemRef = useRef<THREE.InstancedMesh>(null);
  const blossomRef = useRef<THREE.InstancedMesh>(null);
  const reedsRef = useRef<THREE.InstancedMesh>(null);
  const mossRef = useRef<THREE.InstancedMesh>(null);
  const leavesRef = useRef<THREE.InstancedMesh>(null);

  const windTimeRef = useRef<{ value: number }>({ value: 0 });
  const windSwayRef = useRef<{ value: number }>({ value: 0.56 });
  const windDirRef = useRef<{ value: THREE.Vector2 }>({
    value: new THREE.Vector2(-1, 0),
  });

  const grassGeo = useMemo(
    () =>
      createOrganicGrassClusterGeometry(
        qualityProfile.grassBladesPerCluster,
      ),
    [qualityProfile.grassBladesPerCluster],
  );
  const stemGeo = useMemo(() => createWildflowerStemGeometry(), []);
  const blossomGeo = useMemo(() => createWildflowerBlossomGeometry(), []);
  const reedGeo = useMemo(() => createPondReedGeometry(), []);
  const mossGeo = useMemo(() => createMossCushionGeometry(), []);
  const leafGeo = useMemo(() => createFallenLeafGeometry(), []);

  const foliageTex = useMemo(() => getProceduralTextureSet('foliage', 1, 1), []);
  const mossTex = useMemo(() => getProceduralTextureSet('moss', 1, 1), []);
  const foliageNormalScale = useMemo(() => new THREE.Vector2(0.45, 0.45), []);
  const mossNormalScale = useMemo(() => new THREE.Vector2(0.7, 0.7), []);

  const grassMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalMap: foliageTex.normalMap,
      normalScale: foliageNormalScale,
      roughnessMap: foliageTex.roughnessMap,
      roughness: 0.84,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });

    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windTimeRef.current;
      shader.uniforms.uWindSway = windSwayRef.current;
      shader.uniforms.uWindDir = windDirRef.current;
      shader.vertexShader =
        'uniform float uTime;\nuniform float uWindSway;\nuniform vec2 uWindDir;\n' +
        shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float tipWeight = smoothstep(0.05, 0.36, position.y);
        vec4 instWorld = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float gust = 0.78 + 0.35 * sin(uTime * 0.42 + instWorld.x * 0.25);
        float sway = sin(uTime * 1.65 + instWorld.x * 0.7 + instWorld.z * 0.5) * 0.058 * gust * uWindSway;
        transformed.x += sway * tipWeight * uWindDir.x;
        transformed.z += sway * tipWeight * uWindDir.y;
        `,
      );
    };

    return mat;
  }, [foliageTex, foliageNormalScale]);

  const stemMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      normalMap: foliageTex.normalMap,
      normalScale: foliageNormalScale,
      roughnessMap: foliageTex.roughnessMap,
      roughness: 0.8,
      metalness: 0.0,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windTimeRef.current;
      shader.uniforms.uWindSway = windSwayRef.current;
      shader.uniforms.uWindDir = windDirRef.current;
      shader.vertexShader =
        'uniform float uTime;\nuniform float uWindSway;\nuniform vec2 uWindDir;\n' +
        shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float tipW = smoothstep(0.03, 0.3, position.y);
        vec4 iw = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float swayF = sin(uTime * 1.45 + iw.x * 0.7 + iw.z * 0.5) * 0.032 * uWindSway;
        transformed.x += swayF * tipW * uWindDir.x;
        transformed.z += swayF * tipW * uWindDir.y;
        `,
      );
    };
    return mat;
  }, [foliageTex, foliageNormalScale]);

  const blossomMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      normalMap: foliageTex.normalMap,
      normalScale: foliageNormalScale,
      roughness: 0.52,
      metalness: 0.0,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windTimeRef.current;
      shader.uniforms.uWindSway = windSwayRef.current;
      shader.uniforms.uWindDir = windDirRef.current;
      shader.vertexShader =
        'uniform float uTime;\nuniform float uWindSway;\nuniform vec2 uWindDir;\n' +
        shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vec4 iw = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float swayF = sin(uTime * 1.45 + iw.x * 0.7 + iw.z * 0.5) * 0.032 * uWindSway;
        transformed.x += swayF * uWindDir.x;
        transformed.z += swayF * uWindDir.y;
        `,
      );
    };
    return mat;
  }, [foliageTex, foliageNormalScale]);

  const reedMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      normalMap: foliageTex.normalMap,
      normalScale: foliageNormalScale,
      roughnessMap: foliageTex.roughnessMap,
      roughness: 0.84,
      metalness: 0.0,
    });
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = windTimeRef.current;
      shader.uniforms.uWindSway = windSwayRef.current;
      shader.uniforms.uWindDir = windDirRef.current;
      shader.vertexShader =
        'uniform float uTime;\nuniform float uWindSway;\nuniform vec2 uWindDir;\n' +
        shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float reedW = smoothstep(0.08, 0.85, position.y);
        vec4 iw = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
        float swayR = sin(uTime * 1.25 + iw.x * 0.6 + iw.z * 0.6) * 0.045 * uWindSway;
        transformed.x += swayR * reedW * uWindDir.x;
        transformed.z += swayR * reedW * uWindDir.y;
        `,
      );
    };
    return mat;
  }, [foliageTex, foliageNormalScale]);

  const mossMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        map: mossTex.map,
        normalMap: mossTex.normalMap,
        normalScale: mossNormalScale,
        roughnessMap: mossTex.roughnessMap,
        aoMap: mossTex.aoMap,
        aoMapIntensity: 0.65,
        roughness: 0.94,
        metalness: 0.0,
      }),
    [mossTex, mossNormalScale],
  );

  const leafMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        roughness: 0.78,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    [],
  );

  const grassPlacements = useMemo(() => {
    const items: Array<{ x: number; y: number; z: number; scale: number; rotY: number; tint: THREE.Color }> = [];
    let seed = 9187;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const tints = [
      new THREE.Color('#ffffff'),
      new THREE.Color('#eef7de'),
      new THREE.Color('#e3f0d3'),
      new THREE.Color('#f7f6dc'),
      new THREE.Color('#d7ebc7'),
    ];

    // Natural lush grass pockets near fences, trees, pond edges, and clearings
    const pockets: Array<[number, number, number]> = [
      [-5.2, -9.2, 2.8],
      [9.4, -7.8, 3.2],
      [12.8, -10.8, 3.4],
      [-12.8, 6.4, 3.2],
      [11.4, 7.2, 3.2],
      [-2.8, 15.2, 3.8],
      [4.2, -16.2, 3.6],
      [2.2, -5.2, 2.1],
      [7.8, -3.5, 2.2],
    ];

    let attempts = 0;
    while (items.length < 2000 && attempts < 8400) {
      attempts++;
      let x: number;
      let z: number;
      if (attempts % 3 === 0) {
        const p = pockets[attempts % pockets.length];
        const a = rand() * Math.PI * 2;
        const d = rand() * p[2];
        x = p[0] + Math.cos(a) * d;
        z = p[1] + Math.sin(a) * d;
      } else {
        const angle = rand() * Math.PI * 2;
        const radius = 1.2 + Math.pow(rand(), 0.74) * 26.8;
        x = Math.cos(angle) * radius;
        z = Math.sin(angle) * radius;
      }

      if (isBlockedPlacement(x, z)) continue;

      items.push({
        x,
        y: getFirstMeadowHeight(x, z) - 0.02,
        z,
        scale: 0.72 + rand() * 0.72,
        rotY: rand() * Math.PI * 2,
        tint: tints[items.length % tints.length],
      });
    }
    return items;
  }, []);

  const wildflowerPlacements = useMemo(() => {
    const items: Array<{
      x: number;
      y: number;
      z: number;
      scale: number;
      rotY: number;
      color: THREE.Color;
    }> = [];

    let seed = 5519;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const blossomColors = [
      new THREE.Color('#fff9eb'),
      new THREE.Color('#f7d56b'),
      new THREE.Color('#d7c2f0'),
      new THREE.Color('#f8c7d4'),
    ];

    // Natural meadow flower colonies instead of uniform spacing
    const flowerClusters: Array<[number, number]> = [
      [-6.8, 3.6],
      [7.8, 4.2],
      [11.2, -12.4],
      [-12.2, -10.8],
      [-4.2, -15.4],
      [3.6, 15.8],
      [-15.4, 3.2],
      [16.2, -3.5],
      [1.8, -5.6],
      [-8.5, 9.2],
    ];

    let attempts = 0;
    while (items.length < 420 && attempts < 4700) {
      attempts++;
      let x: number;
      let z: number;
      let clusterIdx: number;
      if (attempts % 4 !== 0) {
        clusterIdx = attempts % flowerClusters.length;
        const cl = flowerClusters[clusterIdx];
        const a = rand() * Math.PI * 2;
        const d = 0.25 + Math.pow(rand(), 0.65) * 2.6;
        x = cl[0] + Math.cos(a) * d;
        z = cl[1] + Math.sin(a) * d;
      } else {
        const angle = rand() * Math.PI * 2;
        const radius = 1.6 + Math.pow(rand(), 0.78) * 24.5;
        x = Math.cos(angle) * radius;
        z = Math.sin(angle) * radius;
        clusterIdx = items.length;
      }

      if (isBlockedPlacement(x, z)) continue;

      items.push({
        x,
        y: getFirstMeadowHeight(x, z) - 0.015,
        z,
        scale: 0.78 + rand() * 0.52,
        rotY: rand() * Math.PI * 2,
        color: blossomColors[clusterIdx % blossomColors.length],
      });
    }

    return items;
  }, []);

  const mossPlacements = useMemo(() => {
    const items: Array<{ x: number; y: number; z: number; scale: number; rotY: number; color: THREE.Color }> = [];
    let seed = 4421;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const mossPalette = [
      new THREE.Color('#5a8647'),
      new THREE.Color('#689451'),
      new THREE.Color('#4f7a41'),
    ];
    // Around tree roots (hero + first ring of trees)
    const anchors: Array<[number, number, number]> = [
      [MEADOW_HERO_TREE_POS.x, MEADOW_HERO_TREE_POS.z, 1.5],
      ...FIRST_MEADOW_TREES.slice(0, 12).map((t): [number, number, number] => [t.x, t.z, 1.4]),
      ...FIRST_MEADOW_FENCES.slice(0, 8).map((f): [number, number, number] => [f.x, f.z, 1.1]),
    ];
    for (const [ax, az, rad] of anchors) {
      for (let k = 0; k < 3; k++) {
        const ang = rand() * Math.PI * 2;
        const d = 0.48 + rand() * rad;
        const x = ax + Math.cos(ang) * d;
        const z = az + Math.sin(ang) * d;
        if (getNormalizedPondDistance(x, z) < 1.06) continue;
        items.push({
          x,
          y: getFirstMeadowHeight(x, z) - 0.01,
          z,
          scale: 0.75 + rand() * 0.85,
          rotY: rand() * Math.PI * 2,
          color: mossPalette[items.length % mossPalette.length],
        });
      }
    }
    return items;
  }, []);

  const leafPlacements = useMemo(() => {
    const items: Array<{ x: number; y: number; z: number; scale: number; rotY: number; color: THREE.Color }> = [];
    let seed = 7713;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const autumnAndBlossom = [
      new THREE.Color('#b68649'),
      new THREE.Color('#8ba659'),
      new THREE.Color('#e7b6c4'),
      new THREE.Color('#c89c54'),
    ];
    const treeSources = [
      { x: MEADOW_HERO_TREE_POS.x, z: MEADOW_HERO_TREE_POS.z, kind: 'oak' as const },
      ...FIRST_MEADOW_TREES.slice(0, 14),
    ];
    for (const t of treeSources) {
      for (let k = 0; k < 7; k++) {
        const ang = rand() * Math.PI * 2;
        const d = 0.65 + rand() * 2.25;
        const x = t.x + Math.cos(ang) * d;
        const z = t.z + Math.sin(ang) * d;
        if (getNormalizedPondDistance(x, z) < 1.05) continue;
        const col =
          t.kind === 'blossom'
            ? autumnAndBlossom[2]
            : autumnAndBlossom[(items.length + k) % 2 === 0 ? 0 : 1];
        items.push({
          x,
          y: getFirstMeadowHeight(x, z) + 0.012,
          z,
          scale: 0.7 + rand() * 0.65,
          rotY: rand() * Math.PI * 2,
          color: col,
        });
      }
    }
    return items;
  }, []);

  const pondReedPlacements = useMemo(() => {
    const spots: Array<[number, number, number]> = [
      [7.75, -2.95, 1.05],
      [8.05, -1.7, 0.92],
      [7.6, -0.35, 1.12],
      [6.45, 0.55, 0.95],
      [2.65, -4.65, 1.08],
      [3.85, -5.05, 0.96],
      [6.65, -4.45, 1.04],
      [2.1, -1.15, 0.88],
    ];
    return spots.map(([x, z, scale], idx) => ({
      x,
      z,
      y: getFirstMeadowHeight(x, z) - 0.04,
      scale,
      rotY: idx * 0.95,
    }));
  }, []);

  useEffect(() => {
    const mesh = grassRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();

    grassPlacements.forEach((g, idx) => {
      dummy.position.set(g.x, g.y, g.z);
      dummy.rotation.set(0, g.rotY, 0);
      dummy.scale.setScalar(g.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      mesh.setColorAt(idx, g.tint);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [grassPlacements]);

  useEffect(() => {
    const mesh = grassRef.current;
    if (!mesh) return;
    // Nur die hohe Stufe zeichnet die volle (erhöhte) Dichte;
    // medium/low bleiben bei ca. der bisherigen Instanzzahl.
    mesh.count = Math.floor(
      grassPlacements.length * qualityProfile.vegetationDensityScale,
    );
  }, [qualityProfile.vegetationDensityScale, grassPlacements.length]);

  useEffect(() => {
    const stems = stemRef.current;
    const blossoms = blossomRef.current;
    if (!stems || !blossoms) return;
    const count = Math.floor(
      wildflowerPlacements.length * qualityProfile.vegetationDensityScale,
    );
    stems.count = count;
    blossoms.count = count;
  }, [qualityProfile.vegetationDensityScale, wildflowerPlacements.length]);

  useEffect(() => {
    const stems = stemRef.current;
    const blossoms = blossomRef.current;
    if (!stems || !blossoms) return;

    const dummy = new THREE.Object3D();
    const stemTint = new THREE.Color('#5f8a4b');

    wildflowerPlacements.forEach((f, idx) => {
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.set(0, f.rotY, 0);
      dummy.scale.setScalar(f.scale);
      dummy.updateMatrix();

      stems.setMatrixAt(idx, dummy.matrix);
      stems.setColorAt(idx, stemTint);
      blossoms.setMatrixAt(idx, dummy.matrix);
      blossoms.setColorAt(idx, f.color);
    });

    stems.instanceMatrix.needsUpdate = true;
    blossoms.instanceMatrix.needsUpdate = true;
    if (stems.instanceColor) stems.instanceColor.needsUpdate = true;
    if (blossoms.instanceColor) blossoms.instanceColor.needsUpdate = true;
    stems.computeBoundingSphere();
    blossoms.computeBoundingSphere();
  }, [wildflowerPlacements]);

  useEffect(() => {
    const reeds = reedsRef.current;
    if (!reeds) return;
    const dummy = new THREE.Object3D();
    const reedColor = new THREE.Color('#5a8446');
    pondReedPlacements.forEach((r, idx) => {
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(0, r.rotY, 0);
      dummy.scale.setScalar(r.scale);
      dummy.updateMatrix();
      reeds.setMatrixAt(idx, dummy.matrix);
      reeds.setColorAt(idx, reedColor);
    });
    reeds.instanceMatrix.needsUpdate = true;
    if (reeds.instanceColor) reeds.instanceColor.needsUpdate = true;
    reeds.computeBoundingSphere();
  }, [pondReedPlacements]);

  useEffect(() => {
    const moss = mossRef.current;
    if (!moss || mossPlacements.length === 0) return;
    const dummy = new THREE.Object3D();
    mossPlacements.forEach((m, idx) => {
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set(0, m.rotY, 0);
      dummy.scale.set(m.scale, m.scale, m.scale * 0.9);
      dummy.updateMatrix();
      moss.setMatrixAt(idx, dummy.matrix);
      moss.setColorAt(idx, m.color);
    });
    moss.instanceMatrix.needsUpdate = true;
    if (moss.instanceColor) moss.instanceColor.needsUpdate = true;
    moss.computeBoundingSphere();
  }, [mossPlacements]);

  useEffect(() => {
    const leaves = leavesRef.current;
    if (!leaves || leafPlacements.length === 0) return;
    const dummy = new THREE.Object3D();
    leafPlacements.forEach((l, idx) => {
      dummy.position.set(l.x, l.y, l.z);
      dummy.rotation.set(0, l.rotY, 0);
      dummy.scale.setScalar(l.scale);
      dummy.updateMatrix();
      leaves.setMatrixAt(idx, dummy.matrix);
      leaves.setColorAt(idx, l.color);
    });
    leaves.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    leaves.computeBoundingSphere();
  }, [leafPlacements]);

  useEffect(() => {
    return () => {
      grassGeo.dispose();
      stemGeo.dispose();
      blossomGeo.dispose();
      reedGeo.dispose();
      mossGeo.dispose();
      leafGeo.dispose();
      grassMaterial.dispose();
      stemMaterial.dispose();
      blossomMaterial.dispose();
      reedMaterial.dispose();
      mossMaterial.dispose();
      leafMaterial.dispose();
    };
  }, [
    grassGeo,
    stemGeo,
    blossomGeo,
    reedGeo,
    mossGeo,
    leafGeo,
    grassMaterial,
    stemMaterial,
    blossomMaterial,
    reedMaterial,
    mossMaterial,
    leafMaterial,
  ]);

  useFrame(({ clock }) => {
    windTimeRef.current.value = clock.getElapsedTime();
    const wind = resolveWindForStoreState(
      useGameStore.getState(),
      getAtmosphereElapsedSec(),
    );
    windSwayRef.current.value = wind.swayMultiplier;
    windDirRef.current.value.set(wind.vectorX, wind.vectorZ);
  });

  return (
    <group>
      {/* Wind-swaying 5-blade meadow grass tufts */}
      <instancedMesh
        ref={grassRef}
        args={[grassGeo, grassMaterial, grassPlacements.length]}
        receiveShadow
      />

      {/* Ambient Meadow Wildflower Stems */}
      <instancedMesh
        ref={stemRef}
        args={[stemGeo, stemMaterial, wildflowerPlacements.length]}
      />

      {/* Ambient Meadow Wildflower Blossoms */}
      <instancedMesh
        ref={blossomRef}
        args={[blossomGeo, blossomMaterial, wildflowerPlacements.length]}
      />

      {/* Pondside Reed & Cattail Clumps */}
      <instancedMesh
        ref={reedsRef}
        args={[reedGeo, reedMaterial, pondReedPlacements.length]}
        castShadow
      />

      {/* Ground Moss Cushions beneath Trees & Fences */}
      {mossPlacements.length > 0 && (
        <instancedMesh
          ref={mossRef}
          args={[mossGeo, mossMaterial, mossPlacements.length]}
          receiveShadow
        />
      )}

      {/* Fallen Leaves & Blossom Petals beneath Trees */}
      {leafPlacements.length > 0 && (
        <instancedMesh
          ref={leavesRef}
          args={[leafGeo, leafMaterial, leafPlacements.length]}
        />
      )}
    </group>
  );
}

