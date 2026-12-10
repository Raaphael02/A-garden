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
  createFallenLeafGeometry,
  createLeafBladeGeometry,
  createMossCushionGeometry,
  createOrganicFernGeometry,
  createOrganicGrassClusterGeometry,
  createTaperedBranchGeometry,
} from '../organicGeometries';
import {
  applyFoliageShader,
  refreshSharedFoliageUniforms,
} from '../foliageMaterial';
import { getProceduralTextureSet } from '../proceduralTextures';
import { getFirstMeadowHeight, getNormalizedPondDistance } from '../terrainMath';
import {
  FIRST_MEADOW_FENCES,
  FIRST_MEADOW_TREES,
  isPointNearFirstMeadowScenicProp,
  MEADOW_HERO_TREE_POS,
} from './firstMeadowPropLayout';

/** Vertexfarben als flacher Multiplikator auf eine Geometrie legen. */
function tintGeometry(
  geo: THREE.BufferGeometry,
  r: number,
  g: number,
  b: number,
): THREE.BufferGeometry {
  const count = geo.attributes.position.count;
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

function mergeParts(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const normalized = parts.map((part) =>
    part.index ? part.toNonIndexed() : part,
  );
  const merged = mergeGeometries(normalized, false);
  parts.forEach((part) => part.dispose());
  normalized.forEach((part) => part.dispose());
  merged.computeBoundingSphere();
  return merged;
}

/** Wildblumen-Stängel mit Blattpaar statt nackter Röhre. */
function createWildflowerStemGeometry(): THREE.BufferGeometry {
  const stem = createTaperedBranchGeometry(
    [
      [0, 0, 0],
      [0.015, 0.14, 0.01],
      [0.03, 0.28, 0.015],
    ],
    0.009,
    0.005,
    { tubularSegments: 6, radialSegments: 5, ridgeAmplitude: 0.02, seed: 2.2 },
  );
  const parts: THREE.BufferGeometry[] = [stem];
  for (const [ang, y, len] of [
    [0.7, 0.09, 0.11],
    [3.6, 0.16, 0.085],
  ] as const) {
    const leaf = createLeafBladeGeometry(len, len * 0.42);
    leaf.rotateX(-0.55);
    leaf.rotateY(ang);
    leaf.translate(0.012, y, 0.008);
    parts.push(tintGeometry(leaf, 0.92, 1.05, 0.88));
  }
  return mergeParts(parts);
}

/**
 * Wildblüte aus gebogenen Einzelblättern mit warmem Zentrum und
 * grünem Kelch darunter. Vertexfarben sind Multiplikatoren, die
 * Instanzfarbe bestimmt die Blütenfarbe.
 */
function createWildflowerBlossomGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const petalCount = 7;
  for (let i = 0; i < petalCount; i++) {
    const angle = (i / petalCount) * Math.PI * 2;
    const petal = createLeafBladeGeometry(0.072, 0.046);
    petal.rotateX(-0.32 - (i % 2) * 0.14);
    petal.rotateY(angle);
    parts.push(petal);
  }
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2 + 0.4;
    const sepal = createLeafBladeGeometry(0.04, 0.02);
    sepal.rotateX(0.55);
    sepal.rotateY(angle);
    sepal.translate(0, -0.006, 0);
    parts.push(tintGeometry(sepal, 0.45, 0.68, 0.4));
  }
  // Blütenzentrum als gewölbte Scheibe mit einzelnen Röhrenblüten
  // (kleine Kuppeln) statt abgeflachter Kugel
  const center = new THREE.SphereGeometry(0.02, 10, 7);
  center.scale(1, 0.55, 1);
  center.translate(0, 0.006, 0);
  parts.push(tintGeometry(center, 0.9, 0.66, 0.3));
  for (let i = 0; i < 9; i++) {
    const ang = i * 2.39996;
    const dist = i === 0 ? 0 : 0.007 + (i % 3) * 0.0045;
    const floret = new THREE.SphereGeometry(0.0048, 6, 5);
    floret.scale(0.85, 1.35, 0.85);
    floret.translate(
      Math.cos(ang) * dist,
      0.015 - dist * 0.35,
      Math.sin(ang) * dist,
    );
    parts.push(tintGeometry(floret, 1.05, 0.8, 0.38));
  }

  const merged = mergeParts(parts);
  merged.translate(0.03, 0.285, 0.015);
  merged.computeBoundingSphere();
  return merged;
}

/** Vertexfarben per Funktion statt flachem Multiplikator. */
function paintGeometryFn(
  geo: THREE.BufferGeometry,
  colorAt: (x: number, y: number, z: number) => [number, number, number],
): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const [r, g, b] = colorAt(pos.getX(i), pos.getY(i), pos.getZ(i));
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geo;
}

/**
 * Rohrkolben neu: verjüngtes Lathe-Profil mit feiner Ringstruktur
 * (Samenhaare), Farbverlauf und spitz auslaufender Ähre statt
 * Kapsel + Zylinder. Ursprung an der Kolbenbasis, Höhe ~0,3 m.
 */
function createCattailHeadGeometry(): THREE.BufferGeometry {
  const profile = [
    new THREE.Vector2(0.004, 0.0),
    new THREE.Vector2(0.02, 0.012),
    new THREE.Vector2(0.027, 0.05),
    new THREE.Vector2(0.026, 0.11),
    new THREE.Vector2(0.02, 0.155),
    new THREE.Vector2(0.009, 0.175),
    new THREE.Vector2(0.005, 0.22),
    new THREE.Vector2(0.0035, 0.27),
    new THREE.Vector2(0.0008, 0.305),
  ];
  const geo = new THREE.LatheGeometry(profile, 14);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    // Feine Längs-/Ringstruktur des samtigen Kolbens
    const fuzz =
      y < 0.17
        ? 1 + 0.045 * Math.sin(y * 260) + 0.03 * Math.sin(ang * 7 + y * 40)
        : 1;
    pos.setXYZ(i, x * fuzz, y, z * fuzz);
  }
  geo.computeVertexNormals();
  return paintGeometryFn(geo, (_x, y) => {
    if (y >= 0.175) return [0.66, 0.58, 0.4]; // strohige Ährenspitze
    const t = THREE.MathUtils.clamp(y / 0.17, 0, 1);
    const shade = THREE.MathUtils.lerp(0.34, 0.52, t);
    return [shade, shade * 0.72, shade * 0.48];
  });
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

/**
 * Schilf-/Rohrkolben-Büschel: verjüngte Halme, lange bogenförmige
 * Blätter und braune Kolben mit Spitze. Vertexfarben tragen die
 * echten Farben, Instanzfarbe ist nur eine helle Nuance.
 */
function createPondReedGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const stalks: Array<[number, number, number, number]> = [
    [0, 0.86, 0, 0.04],
    [0.07, 0.74, 0.045, -0.08],
    [-0.06, 0.78, 0.05, 0.07],
    [0.03, 0.66, -0.06, -0.04],
  ];
  stalks.forEach(([ox, h, oz, lean], idx) => {
    const stalk = createTaperedBranchGeometry(
      [
        [ox, -0.05, oz],
        [ox + lean * h * 0.5, h * 0.55, oz],
        [ox + lean * h, h, oz],
      ],
      0.016,
      0.007,
      { tubularSegments: 7, radialSegments: 6, ridgeAmplitude: 0.03, seed: 4 + idx },
    );
    parts.push(tintGeometry(stalk, 0.42, 0.6, 0.36));

    if (idx < 2) {
      const head = createCattailHeadGeometry();
      head.rotateZ(-lean * 0.6);
      head.translate(ox + lean * h * 0.9, h * 0.78, oz);
      parts.push(head);
    }
  });
  // Lange Schilfblätter
  for (let i = 0; i < 5; i++) {
    const ang = i * 1.26 + 0.4;
    const leaf = createLeafBladeGeometry(0.62, 0.04);
    leaf.rotateX(-1.05 - (i % 3) * 0.16);
    leaf.rotateY(ang);
    leaf.translate(Math.cos(ang) * 0.04, 0.02, Math.sin(ang) * 0.04);
    parts.push(tintGeometry(leaf, 0.5, 0.72, 0.42));
  }
  return mergeParts(parts);
}

interface Placement {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  color: THREE.Color;
}

export function MeadowFoliage() {
  const capabilities = useMemo(() => getGraphicsCapabilities(), []);
  const highQuality = useGameStore((state) => state.highQuality);
  const qualityProfile = resolveGraphicsQualityProfile(
    capabilities,
    highQuality,
  );

  const grassRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const stemRef = useRef<THREE.InstancedMesh>(null);
  const blossomRef = useRef<THREE.InstancedMesh>(null);
  const reedsRef = useRef<THREE.InstancedMesh>(null);
  const mossRef = useRef<THREE.InstancedMesh>(null);
  const leavesRef = useRef<THREE.InstancedMesh>(null);
  const fernRef = useRef<THREE.InstancedMesh>(null);

  // Zwei Gras-Formvarianten gegen sichtbare Wiederholung
  const grassGeos = useMemo(
    () => [
      createOrganicGrassClusterGeometry(qualityProfile.grassBladesPerCluster, 3.1),
      createOrganicGrassClusterGeometry(qualityProfile.grassBladesPerCluster, 11.7),
    ],
    [qualityProfile.grassBladesPerCluster],
  );
  const stemGeo = useMemo(() => createWildflowerStemGeometry(), []);
  const blossomGeo = useMemo(() => createWildflowerBlossomGeometry(), []);
  const reedGeo = useMemo(() => createPondReedGeometry(), []);
  const mossGeo = useMemo(() => createMossCushionGeometry(6.1), []);
  const leafGeo = useMemo(() => createFallenLeafGeometry(8.3), []);
  const fernGeo = useMemo(
    () =>
      createOrganicFernGeometry(
        qualityProfile.tier === 'high' ? 9 : qualityProfile.tier === 'medium' ? 7 : 5,
        5.9,
      ),
    [qualityProfile.tier],
  );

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
      aoMap: foliageTex.aoMap,
      aoMapIntensity: 0.45,
      roughness: 0.84,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(mat, {
      windAmplitude: 0.055,
      windHeightMin: 0.04,
      windHeightMax: 0.36,
      flutterAmplitude: 0.01,
      translucency: 0.45,
    });
    return mat;
  }, [foliageTex, foliageNormalScale]);

  const stemMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalMap: foliageTex.normalMap,
      normalScale: foliageNormalScale,
      roughnessMap: foliageTex.roughnessMap,
      aoMap: foliageTex.aoMap,
      aoMapIntensity: 0.45,
      roughness: 0.8,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(mat, {
      windAmplitude: 0.03,
      windHeightMin: 0.03,
      windHeightMax: 0.3,
      flutterAmplitude: 0.004,
      translucency: 0.3,
    });
    return mat;
  }, [foliageTex, foliageNormalScale]);

  const blossomMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalMap: foliageTex.normalMap,
      normalScale: foliageNormalScale,
      roughness: 0.54,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(mat, {
      windAmplitude: 0.03,
      windHeightMin: 0.18,
      windHeightMax: 0.32,
      flutterAmplitude: 0.006,
      translucency: 0.55,
    });
    return mat;
  }, [foliageTex, foliageNormalScale]);

  const reedMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalMap: foliageTex.normalMap,
      normalScale: foliageNormalScale,
      roughnessMap: foliageTex.roughnessMap,
      aoMap: foliageTex.aoMap,
      aoMapIntensity: 0.45,
      roughness: 0.84,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(mat, {
      windAmplitude: 0.045,
      windHeightMin: 0.08,
      windHeightMax: 0.85,
      flutterAmplitude: 0.008,
      translucency: 0.35,
    });
    return mat;
  }, [foliageTex, foliageNormalScale]);

  const fernMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      normalMap: foliageTex.normalMap,
      normalScale: foliageNormalScale,
      roughnessMap: foliageTex.roughnessMap,
      aoMap: foliageTex.aoMap,
      aoMapIntensity: 0.45,
      roughness: 0.82,
      metalness: 0.0,
      side: THREE.DoubleSide,
    });
    applyFoliageShader(mat, {
      windAmplitude: 0.032,
      windHeightMin: 0.05,
      windHeightMax: 0.35,
      flutterAmplitude: 0.008,
      translucency: 0.42,
    });
    return mat;
  }, [foliageTex, foliageNormalScale]);

  const mossMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        vertexColors: true,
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
        vertexColors: true,
        roughness: 0.78,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    [],
  );

  const grassPlacements = useMemo(() => {
    const items: Placement[] = [];
    let seed = 9187;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    // Off-White-Nuancen statt Reinweiß (kein Ausbrennen im Sonnenlicht)
    const tints = [
      new THREE.Color('#f3f7e2'),
      new THREE.Color('#eef7de'),
      new THREE.Color('#e3f0d3'),
      new THREE.Color('#f7f3d8'),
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

      const tint = tints[items.length % tints.length].clone();
      tint.offsetHSL((rand() * 2 - 1) * 0.012, 0, (rand() * 2 - 1) * 0.03);
      items.push({
        x,
        y: getFirstMeadowHeight(x, z) - 0.02,
        z,
        scale: 0.68 + Math.pow(rand(), 1.4) * 0.85,
        rotY: rand() * Math.PI * 2,
        color: tint,
      });
    }
    return items;
  }, []);

  const grassBuckets = useMemo(
    () => [
      grassPlacements.filter((_, idx) => idx % 2 === 0),
      grassPlacements.filter((_, idx) => idx % 2 === 1),
    ],
    [grassPlacements],
  );

  const wildflowerPlacements = useMemo(() => {
    const items: Placement[] = [];
    let seed = 5519;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const blossomColors = [
      new THREE.Color('#fbf3df'),
      new THREE.Color('#f2cf63'),
      new THREE.Color('#cdb2ec'),
      new THREE.Color('#f4bccb'),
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

      const color = blossomColors[clusterIdx % blossomColors.length].clone();
      color.offsetHSL((rand() * 2 - 1) * 0.01, 0, (rand() * 2 - 1) * 0.035);
      items.push({
        x,
        y: getFirstMeadowHeight(x, z) - 0.015,
        z,
        scale: 0.78 + rand() * 0.52,
        rotY: rand() * Math.PI * 2,
        color,
      });
    }
    return items;
  }, []);

  const mossPlacements = useMemo(() => {
    const items: Array<Placement & { scaleZ: number }> = [];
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
    // Moos bevorzugt an der Nordseite (lokal -Z) der Baumstämme,
    // wo es schattig und feucht bleibt; an Zäunen gleichmäßig.
    const treeAnchors: Array<[number, number, number]> = [
      [MEADOW_HERO_TREE_POS.x, MEADOW_HERO_TREE_POS.z, 1.5],
      ...FIRST_MEADOW_TREES.slice(0, 12).map(
        (t): [number, number, number] => [t.x, t.z, 1.4],
      ),
    ];
    for (const [ax, az, rad] of treeAnchors) {
      for (let k = 0; k < 3; k++) {
        const ang = -Math.PI / 2 + (rand() * 2 - 1) * 1.15;
        const d = 0.48 + rand() * rad;
        const x = ax + Math.cos(ang) * d;
        const z = az + Math.sin(ang) * d;
        if (getNormalizedPondDistance(x, z) < 1.06) continue;
        const color = mossPalette[items.length % mossPalette.length].clone();
        color.offsetHSL(0, 0, (rand() * 2 - 1) * 0.03);
        items.push({
          x,
          y: getFirstMeadowHeight(x, z) - 0.01,
          z,
          scale: 0.75 + rand() * 0.85,
          scaleZ: 0.7 + rand() * 0.6,
          rotY: rand() * Math.PI * 2,
          color,
        });
      }
    }
    for (const fence of FIRST_MEADOW_FENCES.slice(0, 8)) {
      const ang = rand() * Math.PI * 2;
      const d = 0.4 + rand() * 0.7;
      const x = fence.x + Math.cos(ang) * d;
      const z = fence.z + Math.sin(ang) * d;
      if (getNormalizedPondDistance(x, z) < 1.06) continue;
      items.push({
        x,
        y: getFirstMeadowHeight(x, z) - 0.01,
        z,
        scale: 0.7 + rand() * 0.7,
        scaleZ: 0.7 + rand() * 0.6,
        rotY: rand() * Math.PI * 2,
        color: mossPalette[items.length % mossPalette.length].clone(),
      });
    }
    return items;
  }, []);

  const leafPlacements = useMemo(() => {
    const items: Placement[] = [];
    let seed = 7713;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const autumnAndBlossom = [
      new THREE.Color('#b68649'),
      new THREE.Color('#8ba659'),
      new THREE.Color('#e2a9bc'),
      new THREE.Color('#c89c54'),
    ];
    const treeSources = [
      { x: MEADOW_HERO_TREE_POS.x, z: MEADOW_HERO_TREE_POS.z, kind: 'oak' as const },
      ...FIRST_MEADOW_TREES.slice(0, 14),
    ];
    for (const t of treeSources) {
      for (let k = 0; k < 10; k++) {
        const ang = rand() * Math.PI * 2;
        // Dichter unter der Krone, dünner nach außen
        const d = 0.55 + Math.pow(rand(), 1.5) * 2.5;
        const x = t.x + Math.cos(ang) * d;
        const z = t.z + Math.sin(ang) * d;
        if (getNormalizedPondDistance(x, z) < 1.05) continue;
        const base =
          t.kind === 'blossom'
            ? autumnAndBlossom[2]
            : autumnAndBlossom[(items.length + k) % 3 === 0 ? 3 : (items.length + k) % 2];
        const color = base.clone();
        color.offsetHSL((rand() * 2 - 1) * 0.015, 0, (rand() * 2 - 1) * 0.04);
        items.push({
          x,
          y: getFirstMeadowHeight(x, z) + 0.012,
          z,
          scale: 0.75 + rand() * 0.8,
          rotY: rand() * Math.PI * 2,
          color,
        });
      }
    }
    return items;
  }, []);

  const fernPlacements = useMemo(() => {
    const items: Placement[] = [];
    let seed = 3313;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const fernTints = [
      new THREE.Color('#e8f2dc'),
      new THREE.Color('#dcedd2'),
      new THREE.Color('#f0f0d8'),
    ];
    // Farne im Schatten: Nordseiten der Bäume und Teichrand
    const anchors: Array<[number, number]> = [
      [MEADOW_HERO_TREE_POS.x - 0.9, MEADOW_HERO_TREE_POS.z - 1.3],
      ...FIRST_MEADOW_TREES.slice(0, 10).map(
        (t): [number, number] => [t.x + (rand() * 2 - 1) * 0.6, t.z - 1.25],
      ),
      [7.9, -3.6],
      [6.2, 0.9],
      [2.4, -5.3],
      [-12.6, -8.2],
    ];
    for (const [ax, az] of anchors) {
      const clusterSize = 2 + Math.floor(rand() * 3);
      for (let k = 0; k < clusterSize; k++) {
        const x = ax + (rand() * 2 - 1) * 0.85;
        const z = az + (rand() * 2 - 1) * 0.85;
        if (getNormalizedPondDistance(x, z) < 1.04) continue;
        const color = fernTints[items.length % fernTints.length].clone();
        color.offsetHSL(0, 0, (rand() * 2 - 1) * 0.03);
        items.push({
          x,
          y: getFirstMeadowHeight(x, z) - 0.015,
          z,
          scale: 0.8 + rand() * 0.55,
          rotY: rand() * Math.PI * 2,
          color,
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
      color: new THREE.Color('#f2ecdf').offsetHSL(0, 0, (idx % 3) * -0.03),
    }));
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    grassBuckets.forEach((bucket, bucketIdx) => {
      const mesh = grassRefs.current[bucketIdx];
      if (!mesh) return;
      bucket.forEach((g, idx) => {
        dummy.position.set(g.x, g.y, g.z);
        dummy.rotation.set(0, g.rotY, 0);
        dummy.scale.setScalar(g.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        mesh.setColorAt(idx, g.color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      // Nur die hohe Stufe zeichnet die volle Dichte;
      // medium/low bleiben bei ca. der bisherigen Instanzzahl.
      mesh.count = Math.floor(
        bucket.length * qualityProfile.vegetationDensityScale,
      );
    });
  }, [grassBuckets, grassGeos, qualityProfile.vegetationDensityScale]);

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

    const count = Math.floor(
      wildflowerPlacements.length * qualityProfile.vegetationDensityScale,
    );
    stems.count = count;
    blossoms.count = count;
    stems.instanceMatrix.needsUpdate = true;
    blossoms.instanceMatrix.needsUpdate = true;
    if (stems.instanceColor) stems.instanceColor.needsUpdate = true;
    if (blossoms.instanceColor) blossoms.instanceColor.needsUpdate = true;
    stems.computeBoundingSphere();
    blossoms.computeBoundingSphere();
  }, [wildflowerPlacements, qualityProfile.vegetationDensityScale]);

  useEffect(() => {
    const reeds = reedsRef.current;
    if (!reeds) return;
    const dummy = new THREE.Object3D();
    pondReedPlacements.forEach((r, idx) => {
      dummy.position.set(r.x, r.y, r.z);
      dummy.rotation.set(0, r.rotY, 0);
      dummy.scale.setScalar(r.scale);
      dummy.updateMatrix();
      reeds.setMatrixAt(idx, dummy.matrix);
      reeds.setColorAt(idx, r.color);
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
      dummy.scale.set(m.scale, m.scale, m.scale * m.scaleZ);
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
    const ferns = fernRef.current;
    if (!ferns || fernPlacements.length === 0) return;
    const dummy = new THREE.Object3D();
    fernPlacements.forEach((f, idx) => {
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.set(0, f.rotY, 0);
      dummy.scale.setScalar(f.scale);
      dummy.updateMatrix();
      ferns.setMatrixAt(idx, dummy.matrix);
      ferns.setColorAt(idx, f.color);
    });
    ferns.count = Math.max(
      1,
      Math.floor(fernPlacements.length * qualityProfile.vegetationDensityScale),
    );
    ferns.instanceMatrix.needsUpdate = true;
    if (ferns.instanceColor) ferns.instanceColor.needsUpdate = true;
    ferns.computeBoundingSphere();
  }, [fernPlacements, fernGeo, qualityProfile.vegetationDensityScale]);

  useEffect(() => {
    return () => {
      grassGeos.forEach((geo) => geo.dispose());
      fernGeo.dispose();
    };
  }, [grassGeos, fernGeo]);

  useEffect(() => {
    return () => {
      stemGeo.dispose();
      blossomGeo.dispose();
      reedGeo.dispose();
      mossGeo.dispose();
      leafGeo.dispose();
      grassMaterial.dispose();
      stemMaterial.dispose();
      blossomMaterial.dispose();
      reedMaterial.dispose();
      fernMaterial.dispose();
      mossMaterial.dispose();
      leafMaterial.dispose();
    };
  }, [
    stemGeo,
    blossomGeo,
    reedGeo,
    mossGeo,
    leafGeo,
    grassMaterial,
    stemMaterial,
    blossomMaterial,
    reedMaterial,
    fernMaterial,
    mossMaterial,
    leafMaterial,
  ]);

  useFrame(({ clock }) => {
    refreshSharedFoliageUniforms(useGameStore.getState(), clock.getElapsedTime());
  });

  return (
    <group>
      {/* Grasbüschel in zwei Formvarianten, Wind/Gegenlicht im Shader */}
      {grassBuckets.map((bucket, bucketIdx) => (
        <instancedMesh
          key={`grass-variant-${bucketIdx}`}
          ref={(el) => {
            grassRefs.current[bucketIdx] = el;
          }}
          args={[grassGeos[bucketIdx], grassMaterial, bucket.length]}
          receiveShadow
        />
      ))}

      {/* Wildblumen: Stängel mit Blättern und Blütenköpfe */}
      <instancedMesh
        ref={stemRef}
        args={[stemGeo, stemMaterial, wildflowerPlacements.length]}
      />
      <instancedMesh
        ref={blossomRef}
        args={[blossomGeo, blossomMaterial, wildflowerPlacements.length]}
      />

      {/* Schilf und Rohrkolben am Teich */}
      <instancedMesh
        ref={reedsRef}
        args={[reedGeo, reedMaterial, pondReedPlacements.length]}
        castShadow
      />

      {/* Farne im Schatten an Baum-Nordseiten und Teichrand */}
      {fernPlacements.length > 0 && (
        <instancedMesh
          ref={fernRef}
          args={[fernGeo, fernMaterial, fernPlacements.length]}
          receiveShadow
        />
      )}

      {/* Moos-Kissen an Nordseiten und Zäunen */}
      {mossPlacements.length > 0 && (
        <instancedMesh
          ref={mossRef}
          args={[mossGeo, mossMaterial, mossPlacements.length]}
          receiveShadow
        />
      )}

      {/* Gefallene Blätter und Blütenblätter unter den Kronen */}
      {leafPlacements.length > 0 && (
        <instancedMesh
          ref={leavesRef}
          args={[leafGeo, leafMaterial, leafPlacements.length]}
        />
      )}
    </group>
  );
}
