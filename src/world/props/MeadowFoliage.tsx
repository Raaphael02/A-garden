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
  createOrganicPebbleGeometry,
  createTaperedBranchGeometry,
} from '../organicGeometries';
import {
  groundHash2,
  groundScatterDrawCount,
  MEADOW_GROUND_SCATTER_BUDGET,
  scatterGroundPoints,
} from '../groundScatter';
import {
  createRockMaterial,
  normalizeRockInstanceTint,
  rockInstanceVariation,
} from '../rockGeometries';
import { refreshSharedFoliageUniforms } from '../foliageMaterial';
import {
  createLeafBladeMaterial,
  createMossMaterial,
  createPetalMaterial,
} from '../vegetationMaterials';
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

/**
 * Kiesel-Gruppe aus drei unterschiedlich großen Steinen (Paket D):
 * eine Instanz liest sich als natürliche Steinansammlung statt als
 * einzelner, überall gleicher Kiesel. Vertexfarben der Pebble-
 * Geometrie tragen die Gesteinsfarbe, Instanzfarbe nuanciert.
 */
function createPebbleClusterGeometry(variantSeed = 0): THREE.BufferGeometry {
  // Drei Konstellationen statt einer: Vorher teilten sich alle 150
  // Wiesen-Kiesel dieselbe Drei-Stein-Anordnung (nur rotiert/
  // skaliert) – als Muster erkennbar. Anzahl, Größen und Abstände
  // variieren jetzt je Variante, Instanzen spiegeln zusätzlich.
  const constellations: Array<Array<[number, number, number, number]>> = [
    // seed, radius, offsetX, offsetZ
    [
      [17.3, 0.085, 0, 0],
      [23.9, 0.058, 0.11, 0.05],
      [31.7, 0.042, -0.08, 0.09],
    ],
    [
      [41.1, 0.072, -0.03, 0.02],
      [47.7, 0.05, 0.09, -0.06],
    ],
    [
      [53.9, 0.066, 0.02, -0.03],
      [59.3, 0.047, -0.1, 0.04],
      [67.1, 0.036, 0.07, 0.09],
      [71.9, 0.028, -0.04, -0.1],
    ],
  ];
  const stones = constellations[variantSeed % constellations.length];
  const parts: THREE.BufferGeometry[] = [];
  for (const [seed, radius, ox, oz] of stones) {
    const stone = createOrganicPebbleGeometry(seed, radius, 1, {
      kind: 'granite',
    });
    stone.rotateY(seed * 1.37);
    stone.translate(ox, radius * 0.18, oz);
    parts.push(stone);
  }
  return mergeParts(parts);
}

/**
 * Klee-/Niederpflanzen-Rosette (Paket D): flache Blattrosette mit
 * drei hellen Kleeblatt-Tupfen als Boden-Detail zwischen den
 * Grasbüscheln, damit kahle Stellen nicht als glatte Texturfläche
 * stehen bleiben. Vertexfarben = echte Farben, Instanzfarbe nuanciert.
 */
function createCloverRosetteGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 9; i++) {
    const ang = i * 2.39996 + 0.35;
    const leaf = createLeafBladeGeometry(0.1 + (i % 3) * 0.018, 0.058);
    leaf.rotateX(-1.12 - (i % 4) * 0.09);
    leaf.rotateY(ang);
    leaf.translate(Math.cos(ang) * 0.03, 0.012, Math.sin(ang) * 0.03);
    parts.push(tintGeometry(leaf, 0.52, 0.78, 0.44));
  }
  for (let i = 0; i < 3; i++) {
    const ang = i * 2.1 + 0.8;
    const bud = new THREE.SphereGeometry(0.02, 8, 6);
    bud.scale(1, 0.62, 1);
    bud.translate(Math.cos(ang) * 0.055, 0.035, Math.sin(ang) * 0.055);
    parts.push(tintGeometry(bud, 0.72, 0.9, 0.55));
  }
  return mergeParts(parts);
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
  /** Nicht-uniforme Skalierung/Neigung gegen Silhouetten-Wiederholung. */
  squash?: number;
  tiltX?: number;
  tiltZ?: number;
  variant?: number;
}

function splitBuckets<T>(items: T[], count = 2): T[][] {
  return Array.from({ length: count }, (_, bucket) =>
    items.filter((_, idx) => idx % count === bucket),
  );
}

export function MeadowFoliage() {
  const capabilities = useMemo(() => getGraphicsCapabilities(), []);
  const highQuality = useGameStore((state) => state.highQuality);
  const qualityProfile = resolveGraphicsQualityProfile(
    capabilities,
    highQuality,
  );
  // Low: weniger Formvarianten (jede Variante = 1 InstancedMesh-
  // Call; first-meadow Low gemessen Main bis ~494 Calls).
  const lowTier = qualityProfile.tier === 'low';

  const grassRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const stemRef = useRef<THREE.InstancedMesh>(null);
  const blossomRef = useRef<THREE.InstancedMesh>(null);
  const reedsRef = useRef<THREE.InstancedMesh>(null);
  const mossRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const leavesRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const fernRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const pebbleRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const cloverRef = useRef<THREE.InstancedMesh>(null);

  // Drei Gras-Formvarianten gegen sichtbare Wiederholung
  const grassGeos = useMemo(
    () =>
      (lowTier ? [3.1, 11.7] : [3.1, 11.7, 23.9]).map((seed) =>
        createOrganicGrassClusterGeometry(
          qualityProfile.grassBladesPerCluster,
          seed,
        ),
      ),
    [qualityProfile.grassBladesPerCluster, lowTier],
  );
  const stemGeo = useMemo(() => createWildflowerStemGeometry(), []);
  const blossomGeo = useMemo(() => createWildflowerBlossomGeometry(), []);
  const reedGeo = useMemo(() => createPondReedGeometry(), []);
  const mossGeos = useMemo(
    () =>
      lowTier
        ? [createMossCushionGeometry(6.1)]
        : [createMossCushionGeometry(6.1), createMossCushionGeometry(14.8)],
    [lowTier],
  );
  const pebbleGeos = useMemo(
    () =>
      (lowTier ? [0, 1] : [0, 1, 2]).map((variant) =>
        createPebbleClusterGeometry(variant),
      ),
    [lowTier],
  );
  const cloverGeo = useMemo(() => createCloverRosetteGeometry(), []);
  const leafGeos = useMemo(
    () =>
      lowTier
        ? [createFallenLeafGeometry(8.3)]
        : [createFallenLeafGeometry(8.3), createFallenLeafGeometry(17.6)],
    [lowTier],
  );
  const fernGeos = useMemo(
    () =>
      lowTier
        ? [createOrganicFernGeometry(5, 5.9)]
        : [
            createOrganicFernGeometry(
              qualityProfile.tier === 'high' ? 9 : 7,
              5.9,
            ),
            createOrganicFernGeometry(
              qualityProfile.tier === 'high' ? 8 : 6,
              15.2,
            ),
          ],
    [qualityProfile.tier, lowTier],
  );

  const grassMaterial = useMemo(
    () =>
      createLeafBladeMaterial({
        areaId: 'first-meadow',
        roughness: 0.84,
        shader: {
          windAmplitude: 0.055,
          windHeightMin: 0.04,
          windHeightMax: 0.36,
          flutterAmplitude: 0.01,
          translucency: 0.48,
        },
      }),
    [],
  );

  const stemMaterial = useMemo(
    () =>
      createLeafBladeMaterial({
        areaId: 'first-meadow',
        roughness: 0.8,
        shader: {
          windAmplitude: 0.03,
          windHeightMin: 0.03,
          windHeightMax: 0.3,
          flutterAmplitude: 0.004,
          translucency: 0.32,
        },
      }),
    [],
  );

  const blossomMaterial = useMemo(
    () =>
      createPetalMaterial({
        color: '#ffffff',
        areaId: 'first-meadow',
        vertexColors: true,
        roughness: 0.54,
        glow: 0.02,
      }),
    [],
  );

  const reedMaterial = useMemo(
    () =>
      createLeafBladeMaterial({
        areaId: 'first-meadow',
        roughness: 0.84,
        shader: {
          windAmplitude: 0.045,
          windHeightMin: 0.08,
          windHeightMax: 0.85,
          flutterAmplitude: 0.008,
          translucency: 0.38,
        },
      }),
    [],
  );

  const fernMaterial = useMemo(
    () =>
      createLeafBladeMaterial({
        areaId: 'first-meadow',
        roughness: 0.82,
        shader: {
          windAmplitude: 0.032,
          windHeightMin: 0.05,
          windHeightMax: 0.35,
          flutterAmplitude: 0.008,
          translucency: 0.45,
        },
      }),
    [],
  );

  const mossMaterial = useMemo(
    () => createMossMaterial({ areaId: 'first-meadow', color: '#ffffff' }),
    [],
  );

  // Falllaub war flache Farbe; jetzt Blattader-Normal/Roughness/AO,
  // aber ohne Wind (liegt am Boden) und matter als frisches Blatt.
  const leafMaterial = useMemo(
    () =>
      createLeafBladeMaterial({
        areaId: 'first-meadow',
        roughness: 0.86,
        shader: {
          windAmplitude: 0,
          flutterAmplitude: 0,
          translucency: 0.12,
          hueVariation: 0.6,
        },
      }),
    [],
  );

  const pebbleMaterial = useMemo(
    () => createRockMaterial('granite', { color: '#e8e2d4' }),
    [],
  );

  const cloverMaterial = useMemo(
    () =>
      createLeafBladeMaterial({
        areaId: 'first-meadow',
        roughness: 0.82,
        shader: {
          windAmplitude: 0.012,
          windHeightMin: 0.01,
          windHeightMax: 0.09,
          flutterAmplitude: 0.003,
          translucency: 0.4,
        },
      }),
    [],
  );

  // Paket D: Dichtefeld-Scatter statt Taschen-Zyklus. Vorher wählte
  // `attempts % pockets.length` die Tasche und `items.length % 5` die
  // Farbe – alle Taschen exakt gleich voll, Farben in fester Folge,
  // Varianten per Index-Parität. Jetzt: Horste/kahle Stellen aus
  // einem aperiodischen Dichtefeld, Variante/Farbe per Positions-
  // Hash, Skalierung dichte-korreliert, Hash-Sortierung für faire
  // Qualitäts-Kürzung (siehe groundScatter.ts).
  const grassPlacements = useMemo<Placement[]>(() => {
    // Off-White-Nuancen statt Reinweiß (kein Ausbrennen im Sonnenlicht);
    // die Spanne ist weiter als vorher (trocken-warm bis kühl-saftig),
    // damit die Wiese nicht als einheitlich getönter Teppich liest.
    const tints = [
      new THREE.Color('#f3f7e2'),
      new THREE.Color('#e6f2cf'),
      new THREE.Color('#d9ecc2'),
      new THREE.Color('#f7efc8'),
      new THREE.Color('#cfe6b4'),
      new THREE.Color('#eef3da'),
    ];
    const points = scatterGroundPoints({
      seed: 9187,
      count: MEADOW_GROUND_SCATTER_BUDGET.grass,
      minRadius: 1.0,
      maxRadius: 28.5,
      densityScaleMeters: 6.3,
      densityFloor: 0.14,
      densityPower: 1.7,
      variantCount: 3,
      paletteSize: tints.length,
      scaleMin: 0.62,
      scaleMax: 1.55,
      accept: (x, z) => {
        if (isBlockedPlacement(x, z)) return false;
        // Zentrale Lichtung bleibt lichter (Hash-Ausdünnung statt
        // harter Radiuskante).
        const r = Math.hypot(x, z);
        const keep = 0.32 + 0.68 * Math.min(1, Math.max(0, (r - 2) / 7));
        return groundHash2(x, z, 0x51f7) < keep;
      },
    });
    return points.map((pt) => {
      const tint = tints[pt.colorIndex].clone();
      // Trockenere, wärmere Tönung in kahlen Stellen, saftiges Grün
      // in dichten Horsten – Farbvariation folgt dem Dichtefeld.
      tint.offsetHSL(
        (0.5 - pt.density) * 0.028,
        (pt.density - 0.5) * 0.06,
        (groundHash2(pt.x, pt.z, 0x77d1) - 0.5) * 0.055,
      );
      return {
        x: pt.x,
        y: getFirstMeadowHeight(pt.x, pt.z) - 0.02,
        z: pt.z,
        scale: pt.scale,
        squash: pt.squash,
        tiltX: pt.tiltX,
        tiltZ: pt.tiltZ,
        rotY: pt.rotY,
        variant: pt.variant,
        color: tint,
      };
    });
  }, []);

  const grassBuckets = useMemo(
    () =>
      grassGeos.map((_, variant) =>
        grassPlacements.filter(
          (g) => (g.variant ?? 0) % grassGeos.length === variant,
        ),
      ),
    [grassPlacements, grassGeos],
  );

  const wildflowerPlacements = useMemo<Placement[]>(() => {
    const blossomColors = [
      new THREE.Color('#fbf3df'),
      new THREE.Color('#f2cf63'),
      new THREE.Color('#cdb2ec'),
      new THREE.Color('#f4bccb'),
    ];
    // Kolonien aus einem kleinskaligen Dichtefeld (hohe Potenz =
    // scharfe Horste, dazwischen blütenfrei) statt 10 fester Cluster,
    // die per Versuchszähler reihum gleichmäßig gefüllt wurden.
    const points = scatterGroundPoints({
      seed: 5519,
      count: MEADOW_GROUND_SCATTER_BUDGET.wildflowers,
      minRadius: 1.6,
      maxRadius: 26.5,
      densityScaleMeters: 3.4,
      densityFloor: 0.04,
      densityPower: 2.3,
      paletteSize: blossomColors.length,
      scaleMin: 0.72,
      scaleMax: 1.34,
      accept: (x, z) => !isBlockedPlacement(x, z),
    });
    return points.map((pt) => {
      // Blütenfarbe je Kolonie-Zelle (~2,7 m), nicht je Pflanze:
      // eine Kolonie blüht überwiegend in einer Farbe, aber welche,
      // entscheidet der Positions-Hash statt der Cluster-Nummer.
      const cellColor = Math.min(
        blossomColors.length - 1,
        Math.floor(
          groundHash2(Math.floor(pt.x / 2.7), Math.floor(pt.z / 2.7), 0x3b9d) *
            blossomColors.length,
        ),
      );
      const color = blossomColors[cellColor].clone();
      color.offsetHSL(
        (groundHash2(pt.x, pt.z, 0x6e21) - 0.5) * 0.02,
        0,
        (groundHash2(pt.x, pt.z, 0x19c5) - 0.5) * 0.07,
      );
      return {
        x: pt.x,
        y: getFirstMeadowHeight(pt.x, pt.z) - 0.015,
        z: pt.z,
        scale: pt.scale,
        squash: pt.squash,
        tiltX: pt.tiltX * 0.7,
        tiltZ: pt.tiltZ * 0.7,
        rotY: pt.rotY,
        color,
      };
    });
  }, []);

  // Kleine Steine in der Wiese (Paket D): Mindestabstand, damit sie
  // als einzelne Findlinge lesen statt als Kiesbett.
  const pebblePlacements = useMemo<Placement[]>(() => {
    const palette = [
      new THREE.Color('#cfc8b8'),
      new THREE.Color('#b7b2a4'),
      new THREE.Color('#a9b09b'),
      new THREE.Color('#d8cdb4'),
    ];
    return scatterGroundPoints({
      seed: 27183,
      count: MEADOW_GROUND_SCATTER_BUDGET.pebbles,
      minRadius: 1.4,
      maxRadius: 27.5,
      densityScaleMeters: 8.9,
      densityFloor: 0.3,
      densityPower: 1.2,
      paletteSize: palette.length,
      scaleMin: 0.55,
      scaleMax: 1.6,
      minDistance: 0.55,
      accept: (x, z) => !isBlockedPlacement(x, z),
    }).map((pt) => ({
      x: pt.x,
      y: getFirstMeadowHeight(pt.x, pt.z) - 0.015,
      z: pt.z,
      scale: pt.scale,
      squash: pt.squash,
      tiltX: pt.tiltX * 1.6,
      tiltZ: pt.tiltZ * 1.6,
      rotY: pt.rotY,
      color: palette[pt.colorIndex].clone(),
    }));
  }, []);

  // Klee-Rosetten bevorzugt in den lichteren Stellen zwischen den
  // Gras-Horsten (eigenes, versetztes Dichtefeld).
  const cloverPlacements = useMemo<Placement[]>(() => {
    const tints = [
      new THREE.Color('#eef6dc'),
      new THREE.Color('#e2f0c8'),
      new THREE.Color('#f4f2d2'),
    ];
    return scatterGroundPoints({
      seed: 31415,
      count: MEADOW_GROUND_SCATTER_BUDGET.cloverRosettes,
      minRadius: 1.2,
      maxRadius: 26.5,
      densityScaleMeters: 4.1,
      densityFloor: 0.1,
      densityPower: 1.9,
      paletteSize: tints.length,
      scaleMin: 0.8,
      scaleMax: 1.7,
      minDistance: 0.65,
      accept: (x, z) => !isBlockedPlacement(x, z),
    }).map((pt) => ({
      x: pt.x,
      y: getFirstMeadowHeight(pt.x, pt.z) - 0.005,
      z: pt.z,
      scale: pt.scale,
      squash: pt.squash,
      rotY: pt.rotY,
      color: tints[pt.colorIndex].clone(),
    }));
  }, []);


  const mossPlacements = useMemo(() => {
    const items: Array<Placement & { scaleZ: number; scaleY: number }> = [];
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
      // Variable Anzahl je Stamm (1–4) statt exakt 3 an jedem Baum.
      const perTree = 1 + Math.floor(rand() * 4);
      for (let k = 0; k < perTree; k++) {
        const ang = -Math.PI / 2 + (rand() * 2 - 1) * 1.15;
        const d = 0.48 + rand() * rad;
        const x = ax + Math.cos(ang) * d;
        const z = az + Math.sin(ang) * d;
        if (getNormalizedPondDistance(x, z) < 1.06) continue;
        const color =
          mossPalette[
            Math.floor(groundHash2(x, z, 0x2f6b) * mossPalette.length)
          ].clone();
        color.offsetHSL(0, 0, (rand() * 2 - 1) * 0.03);
        items.push({
          x,
          y: getFirstMeadowHeight(x, z) - 0.01,
          z,
          scale: 0.75 + rand() * 0.85,
          scaleZ: 0.7 + rand() * 0.6,
          scaleY: 0.85 + rand() * 0.4,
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
        scaleY: 0.85 + rand() * 0.4,
        rotY: rand() * Math.PI * 2,
        color:
          mossPalette[
            Math.floor(groundHash2(x, z, 0x2f6b) * mossPalette.length)
          ].clone(),
      });
    }
    // Erdflächen (Paket D) teilen sich Geometrie/Material/Mesh mit
    // den Moos-Kissen: flach skaliert und erdig getönt lesen sie als
    // ausgetretene, offene Bodenstellen – kein zusätzlicher Draw Call.
    const earthPalette = [
      new THREE.Color('#8a7355'),
      new THREE.Color('#7a6549'),
      new THREE.Color('#97805e'),
      new THREE.Color('#6f5c44'),
    ];
    for (const pt of scatterGroundPoints({
      seed: 16180,
      count: MEADOW_GROUND_SCATTER_BUDGET.earthPatches,
      minRadius: 1.5,
      maxRadius: 27.5,
      densityScaleMeters: 7.9,
      densityFloor: 0.12,
      densityPower: 1.8,
      paletteSize: earthPalette.length,
      scaleMin: 0.9,
      scaleMax: 2.1,
      minDistance: 1.15,
      accept: (x, z) => !isBlockedPlacement(x, z),
    })) {
      items.push({
        x: pt.x,
        y: getFirstMeadowHeight(pt.x, pt.z) - 0.035,
        z: pt.z,
        scale: pt.scale,
        scaleZ: pt.squash,
        scaleY: 0.3,
        rotY: pt.rotY,
        color: earthPalette[pt.colorIndex].clone(),
      });
    }
    // Hash-Sortierung: Qualitäts-Kürzung trifft Moos und Erdflächen
    // gleichmäßig statt zuerst die zuletzt angehängten Erdflächen.
    items.sort(
      (a, b) => groundHash2(a.x, a.z, 0x9e37) - groundHash2(b.x, b.z, 0x9e37),
    );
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
    items.sort(
      (a, b) => groundHash2(a.x, a.z, 0x9e37) - groundHash2(b.x, b.z, 0x9e37),
    );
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
        const color =
          fernTints[Math.floor(groundHash2(x, z, 0x41a9) * fernTints.length)].clone();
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
    items.sort(
      (a, b) => groundHash2(a.x, a.z, 0x9e37) - groundHash2(b.x, b.z, 0x9e37),
    );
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
    return spots.map(([x, z, scale]) => ({
      x,
      z,
      y: getFirstMeadowHeight(x, z) - 0.04,
      scale,
      rotY: groundHash2(x, z, 0x63d7) * Math.PI * 2,
      color: new THREE.Color('#f2ecdf').offsetHSL(
        0,
        0,
        (groundHash2(x, z, 0x28b3) - 0.5) * 0.06,
      ),
    }));
  }, []);

  // Zwei Formvarianten je Bodenvegetation, per Index-Parität
  // verteilt (Platzierungen sind hash-sortiert, also räumlich
  // gemischt statt in zwei Hälften getrennt).
  const mossBuckets = useMemo(
    () => splitBuckets(mossPlacements, mossGeos.length),
    [mossPlacements, mossGeos],
  );
  const leafBuckets = useMemo(
    () => splitBuckets(leafPlacements, leafGeos.length),
    [leafPlacements, leafGeos],
  );
  const fernBuckets = useMemo(
    () => splitBuckets(fernPlacements, fernGeos.length),
    [fernPlacements, fernGeos],
  );

  useEffect(() => {
    const dummy = new THREE.Object3D();
    grassBuckets.forEach((bucket, bucketIdx) => {
      const mesh = grassRefs.current[bucketIdx];
      if (!mesh) return;
      bucket.forEach((g, idx) => {
        dummy.position.set(g.x, g.y, g.z);
        dummy.rotation.set(g.tiltX ?? 0, g.rotY, g.tiltZ ?? 0);
        dummy.scale.set(g.scale, g.scale, g.scale * (g.squash ?? 1));
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        mesh.setColorAt(idx, g.color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      // Nur die hohe Stufe zeichnet die volle Dichte; die
      // Hash-Sortierung macht das Präfix räumlich gleichmäßig.
      mesh.count = groundScatterDrawCount(
        bucket.length,
        qualityProfile.vegetationDensityScale,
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
      dummy.rotation.set(f.tiltX ?? 0, f.rotY, f.tiltZ ?? 0);
      dummy.scale.set(f.scale, f.scale, f.scale * (f.squash ?? 1));
      dummy.updateMatrix();

      stems.setMatrixAt(idx, dummy.matrix);
      stems.setColorAt(idx, stemTint);
      blossoms.setMatrixAt(idx, dummy.matrix);
      blossoms.setColorAt(idx, f.color);
    });

    const count = groundScatterDrawCount(
      wildflowerPlacements.length,
      qualityProfile.vegetationDensityScale,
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
    const dummy = new THREE.Object3D();
    mossBuckets.forEach((bucket, bucketIdx) => {
      const moss = mossRefs.current[bucketIdx];
      if (!moss || bucket.length === 0) return;
      bucket.forEach((m, idx) => {
        dummy.position.set(m.x, m.y, m.z);
        dummy.rotation.set(0, m.rotY, 0);
        dummy.scale.set(m.scale, m.scale * m.scaleY, m.scale * m.scaleZ);
        dummy.updateMatrix();
        moss.setMatrixAt(idx, dummy.matrix);
        moss.setColorAt(idx, m.color);
      });
      moss.count = groundScatterDrawCount(bucket.length, qualityProfile.vegetationDensityScale);
      moss.instanceMatrix.needsUpdate = true;
      if (moss.instanceColor) moss.instanceColor.needsUpdate = true;
      moss.computeBoundingSphere();
    });
  }, [mossBuckets, qualityProfile.vegetationDensityScale]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    leafBuckets.forEach((bucket, bucketIdx) => {
      const leaves = leavesRefs.current[bucketIdx];
      if (!leaves || bucket.length === 0) return;
      bucket.forEach((l, idx) => {
        dummy.position.set(l.x, l.y, l.z);
        dummy.rotation.set(0, l.rotY, 0);
        dummy.scale.set(l.scale, l.scale, l.scale * (l.squash ?? 1));
        dummy.updateMatrix();
        leaves.setMatrixAt(idx, dummy.matrix);
        leaves.setColorAt(idx, l.color);
      });
      leaves.count = groundScatterDrawCount(bucket.length, qualityProfile.vegetationDensityScale);
      leaves.instanceMatrix.needsUpdate = true;
      if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
      leaves.computeBoundingSphere();
    });
  }, [leafBuckets, qualityProfile.vegetationDensityScale]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    fernBuckets.forEach((bucket, bucketIdx) => {
      const ferns = fernRefs.current[bucketIdx];
      if (!ferns || bucket.length === 0) return;
      bucket.forEach((f, idx) => {
        dummy.position.set(f.x, f.y, f.z);
        dummy.rotation.set(0, f.rotY, 0);
        dummy.scale.set(f.scale, f.scale, f.scale * (f.squash ?? 1));
        dummy.updateMatrix();
        ferns.setMatrixAt(idx, dummy.matrix);
        ferns.setColorAt(idx, f.color);
      });
      ferns.count = groundScatterDrawCount(bucket.length, qualityProfile.vegetationDensityScale);
      ferns.instanceMatrix.needsUpdate = true;
      if (ferns.instanceColor) ferns.instanceColor.needsUpdate = true;
      ferns.computeBoundingSphere();
    });
  }, [fernBuckets, fernGeos, qualityProfile.vegetationDensityScale]);

  useEffect(() => {
    if (pebblePlacements.length === 0) return;
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    const bucketCounts = pebbleGeos.map(() => 0);
    pebblePlacements.forEach((pt) => {
      const variant = Math.min(
        pebbleGeos.length - 1,
        Math.floor(groundHash2(pt.x, pt.z, 0x3f8d) * pebbleGeos.length),
      );
      const pebbles = pebbleRefs.current[variant];
      if (!pebbles) return;
      const idx = bucketCounts[variant]++;
      const variation = rockInstanceVariation(pt.x, pt.z, 17.3);
      dummy.position.set(pt.x, pt.y, pt.z);
      dummy.rotation.set(pt.tiltX ?? 0, pt.rotY, pt.tiltZ ?? 0);
      dummy.scale.set(
        pt.scale * (variation.mirrorX ? -1 : 1),
        pt.scale * 0.82 * variation.scaleJitter[1],
        pt.scale * (pt.squash ?? 1),
      );
      dummy.updateMatrix();
      pebbles.setMatrixAt(idx, dummy.matrix);
      pebbles.setColorAt(idx, normalizeRockInstanceTint(pt.color, tint));
    });
    pebbleRefs.current.forEach((pebbles, variant) => {
      if (!pebbles) return;
      pebbles.count = groundScatterDrawCount(
        bucketCounts[variant],
        qualityProfile.vegetationDensityScale,
      );
      pebbles.instanceMatrix.needsUpdate = true;
      if (pebbles.instanceColor) pebbles.instanceColor.needsUpdate = true;
      pebbles.computeBoundingSphere();
    });
  }, [pebblePlacements, pebbleGeos, qualityProfile.vegetationDensityScale]);

  useEffect(() => {
    const clover = cloverRef.current;
    if (!clover || cloverPlacements.length === 0) return;
    const dummy = new THREE.Object3D();
    cloverPlacements.forEach((pt, idx) => {
      dummy.position.set(pt.x, pt.y, pt.z);
      dummy.rotation.set(0, pt.rotY, 0);
      dummy.scale.set(pt.scale, pt.scale, pt.scale * (pt.squash ?? 1));
      dummy.updateMatrix();
      clover.setMatrixAt(idx, dummy.matrix);
      clover.setColorAt(idx, pt.color);
    });
    clover.count = groundScatterDrawCount(
      cloverPlacements.length,
      qualityProfile.vegetationDensityScale,
    );
    clover.instanceMatrix.needsUpdate = true;
    if (clover.instanceColor) clover.instanceColor.needsUpdate = true;
    clover.computeBoundingSphere();
  }, [cloverPlacements, qualityProfile.vegetationDensityScale]);

  useEffect(() => {
    return () => {
      grassGeos.forEach((geo) => geo.dispose());
      fernGeos.forEach((geo) => geo.dispose());
    };
  }, [grassGeos, fernGeos]);

  useEffect(() => {
    return () => {
      stemGeo.dispose();
      blossomGeo.dispose();
      reedGeo.dispose();
      mossGeos.forEach((geo) => geo.dispose());
      leafGeos.forEach((geo) => geo.dispose());
      pebbleGeos.forEach((geo) => geo.dispose());
      cloverGeo.dispose();
      grassMaterial.dispose();
      stemMaterial.dispose();
      blossomMaterial.dispose();
      reedMaterial.dispose();
      fernMaterial.dispose();
      mossMaterial.dispose();
      leafMaterial.dispose();
      pebbleMaterial.dispose();
      cloverMaterial.dispose();
    };
  }, [
    stemGeo,
    blossomGeo,
    reedGeo,
    mossGeos,
    leafGeos,
    pebbleGeos,
    cloverGeo,
    grassMaterial,
    stemMaterial,
    blossomMaterial,
    reedMaterial,
    fernMaterial,
    mossMaterial,
    leafMaterial,
    pebbleMaterial,
    cloverMaterial,
  ]);

  useFrame(({ clock }) => {
    refreshSharedFoliageUniforms(useGameStore.getState(), clock.getElapsedTime());
  });

  return (
    <group>
      {/* Grasbüschel in drei Formvarianten, Wind/Gegenlicht im Shader */}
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
        castShadow={!lowTier}
      />

      {/* Farne im Schatten an Baum-Nordseiten und Teichrand */}
      {fernBuckets.map((bucket, idx) =>
        bucket.length > 0 ? (
          <instancedMesh
            key={`fern-variant-${idx}`}
            ref={(el) => {
              fernRefs.current[idx] = el;
            }}
            args={[fernGeos[idx], fernMaterial, bucket.length]}
            receiveShadow
          />
        ) : null,
      )}

      {/* Moos-Kissen an Nordseiten/Zäunen + flache Erdflächen (gleiches Mesh) */}
      {mossBuckets.map((bucket, idx) =>
        bucket.length > 0 ? (
          <instancedMesh
            key={`moss-variant-${idx}`}
            ref={(el) => {
              mossRefs.current[idx] = el;
            }}
            args={[mossGeos[idx], mossMaterial, bucket.length]}
            receiveShadow
          />
        ) : null,
      )}

      {/* Kleine Steine in der Wiese (drei Cluster-Varianten) */}
      {pebblePlacements.length > 0 &&
        pebbleGeos.map((geo, variant) => (
          <instancedMesh
            key={`meadow-pebble-${variant}`}
            ref={(el) => {
              pebbleRefs.current[variant] = el;
            }}
            args={[geo, pebbleMaterial, pebblePlacements.length]}
            receiveShadow
          />
        ))}

      {/* Klee-/Niederpflanzen-Rosetten zwischen den Gras-Horsten */}
      {cloverPlacements.length > 0 && (
        <instancedMesh
          ref={cloverRef}
          args={[cloverGeo, cloverMaterial, cloverPlacements.length]}
          receiveShadow
        />
      )}

      {/* Gefallene Blätter und Blütenblätter unter den Kronen */}
      {leafBuckets.map((bucket, idx) =>
        bucket.length > 0 ? (
          <instancedMesh
            key={`leaf-variant-${idx}`}
            ref={(el) => {
              leavesRefs.current[idx] = el;
            }}
            args={[leafGeos[idx], leafMaterial, bucket.length]}
          />
        ) : null,
      )}
    </group>
  );
}
