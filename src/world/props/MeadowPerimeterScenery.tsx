/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { createPropMaterial, PropMaterial } from './PropMaterials';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  getGraphicsCapabilities,
  resolveGraphicsQualityProfile,
} from '../../core/graphics';
import { useGameStore } from '../../state/useGameStore';
import { refreshSharedFoliageUniforms } from '../foliageMaterial';
import {
  createBarkMaterial,
  createCanopyMaterial,
  createMushroomCapMaterial,
  createMushroomStemMaterial,
  createPetalMaterial,
  sharedLeafSprayDepthMaterial,
  sharedLeafSprayMaterial,
} from '../vegetationMaterials';
import {
  createAtmosphereFrameState,
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
  resolveAtmosphereFrame,
} from '../atmosphereCatalog';
import {
  GARDEN_HOUSE_CENTER,
  GARDEN_HOUSE_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_WALL_HEIGHT,
} from '../gardenHouseLayout';
import {
  FIRST_MEADOW_GLADE_BRIDGE_HALF_LEN,
  getFirstMeadowGladeBridgeDeckY,
  getFirstMeadowHeight,
} from '../terrainMath';
import { ZoneStreamingSection } from '../areas/ZoneStreamingSection';
import { StaticBatch } from '../StaticBatch';
import { NO_STATIC_BATCH_NAME } from '../staticBatch';
import { SECTOR_COUNT, splitBySector } from '../sectorBuckets';
import { FairyLightString } from './FairyLightString';
import {
  SlattedBenchModel,
  TeacupModel,
  TeapotModel,
  TurnedTeaTableModel,
} from './ObjectAuditModels';
import { scaledLanternEmissive } from '../lightingCalibration';
import {
  createCrownLeafSprayShellGeometry,
  createFirewoodStackGeometry,
  createMeadowBirdNestGeometry,
  createMeadowEggGeometry,
  createMeadowFenceSegmentGeometry,
  createMeadowFlowerClusterGeometry,
  createMeadowMushroomCapGeometry,
  createMeadowMushroomStemGeometry,
  createOrganicBoulderGeometry,
  createOrganicShrubGeometry,
  createSculptedTreeCrownGeometry,
  createSculptedTreeTrunkGeometry,
  createShrubAccentClusterGeometry,
  createTerracottaPotGeometry,
  resolveCrownLobeLayout,
  type TreeSpeciesKind,
} from '../organicGeometries';
import { getProceduralTextureSet } from '../proceduralTextures';
import {
  FIRST_MEADOW_BIRDHOUSES,
  FIRST_MEADOW_BUSHES,
  FIRST_MEADOW_FENCES,
  FIRST_MEADOW_GLADE_BRIDGE,
  FIRST_MEADOW_LANTERNS,
  FIRST_MEADOW_MUSHROOMS,
  FIRST_MEADOW_ROCK_CLUSTERS,
  FIRST_MEADOW_TEA_NOOK,
  FIRST_MEADOW_TREES,
  MEADOW_HERO_TREE_POS,
  type MeadowTreeKind,
} from './firstMeadowPropLayout';
import {
  getSitRootYForSurface,
  SEAT_SURFACE_Y,
} from '../placementGeometry';

function getTreeColors(kind: MeadowTreeKind): { trunk: string; crown: string } {
  switch (kind) {
    case 'birch':
      // Warmes Off-White statt Reinweiß, sonst brennt die Rinde aus
      return { trunk: '#e2d8c4', crown: '#91c668' };
    case 'blossom':
      return { trunk: '#6b4d42', crown: '#f4b9cd' };
    case 'oak':
    default:
      return { trunk: '#725640', crown: '#6da555' };
  }
}

/**
 * Deterministische Variation je Platzierung (aus der ID gehasht):
 * ungleichmäßige Skalierung, leichte Neigung und Farbverschiebung,
 * damit instanzierte Bäume/Büsche nicht als identische Kopien
 * auffallen. Gleicher ID-Hash => gleiche Form in jeder Sitzung.
 */
function placementVariation(id: string): {
  scaleX: number;
  scaleY: number;
  scaleZ: number;
  tiltX: number;
  tiltZ: number;
  hueShift: number;
  lightShift: number;
} {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const rand = () => {
    hash = (hash + 0x6d2b79f5) >>> 0;
    let t = hash;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    scaleX: 0.92 + rand() * 0.17,
    scaleY: 0.94 + rand() * 0.16,
    scaleZ: 0.92 + rand() * 0.17,
    tiltX: (rand() * 2 - 1) * 0.022,
    tiltZ: (rand() * 2 - 1) * 0.022,
    hueShift: (rand() * 2 - 1) * 0.018,
    lightShift: (rand() * 2 - 1) * 0.045,
  };
}

const TREE_KINDS: MeadowTreeKind[] = ['oak', 'birch', 'blossom'];

function createWatertightBirdhouseGeometries(): {
  bodyGeo: THREE.BufferGeometry;
  roofGeo: THREE.BufferGeometry;
  peakTopY: number;
} {
  const halfW = 0.13;
  const eaveH = 0.25;
  const peakH = 0.36;
  const depth = 0.24;

  const bodyShape = new THREE.Shape();
  bodyShape.moveTo(-halfW, 0);
  bodyShape.lineTo(halfW, 0);
  bodyShape.lineTo(halfW, eaveH);
  bodyShape.lineTo(0, peakH);
  bodyShape.lineTo(-halfW, eaveH);
  bodyShape.closePath();

  const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
    depth,
    bevelEnabled: false,
  });
  bodyGeo.translate(0, 0, -depth / 2);
  bodyGeo.computeVertexNormals();

  const pitch = Math.atan2(peakH - eaveH, halfW);
  const cosA = Math.cos(pitch);
  const sinA = Math.sin(pitch);
  const tanA = (peakH - eaveH) / halfW;
  const overhangX = 0.045;
  const eaveX = halfW + overhangX;
  const roofThick = 0.032;
  const eaveUnderY = eaveH - overhangX * tanA;
  const peakUnderY = peakH - 0.002;
  const peakTopY = peakUnderY + roofThick / cosA;
  const eaveTopX = eaveX + roofThick * sinA;
  const eaveTopY = eaveUnderY + roofThick * cosA;

  const roofShape = new THREE.Shape();
  roofShape.moveTo(-eaveX, eaveUnderY);
  roofShape.lineTo(0, peakUnderY);
  roofShape.lineTo(eaveX, eaveUnderY);
  roofShape.lineTo(eaveTopX, eaveTopY);
  roofShape.lineTo(0, peakTopY);
  roofShape.lineTo(-eaveTopX, eaveTopY);
  roofShape.closePath();

  const roofDepth = 0.31;
  const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
    depth: roofDepth,
    bevelEnabled: false,
  });
  roofGeo.translate(0, 0, -roofDepth / 2);
  roofGeo.computeVertexNormals();

  return { bodyGeo, roofGeo, peakTopY };
}

export function MeadowPerimeterScenery() {
  const trunkRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const crownRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const sprayRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const bushRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const bushDotRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const mushroomStemRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const mushroomCapRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const rockRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const atmosphereStateRef = useRef(createAtmosphereFrameState());

  const capabilities = useMemo(() => getGraphicsCapabilities(), []);
  const highQuality = useGameStore((state) => state.highQuality);
  const tier = resolveGraphicsQualityProfile(capabilities, highQuality).tier;

  // Bäume je Art instanziert: eigene Wuchsform (Birke schlank/hoch,
  // Blütenbaum ausladend) plus Blatt-Hülle je Qualitätsstufe.
  const treeBuckets = useMemo(
    () =>
      TREE_KINDS.map((kind) => ({
        kind,
        trees: FIRST_MEADOW_TREES.filter((tree) => tree.kind === kind),
      })).filter((bucket) => bucket.trees.length > 0),
    [],
  );
  const treeGeos = useMemo(
    () =>
      treeBuckets.map((bucket, idx) => {
        const species: TreeSpeciesKind = bucket.kind;
        const crownSeed = 2.3 + idx * 5.1;
        return {
          trunk: createSculptedTreeTrunkGeometry(1.7 + idx * 6.3, {
            species,
            detail: tier === 'low' ? -1 : 2,
          }),
          crown: createSculptedTreeCrownGeometry(crownSeed, 1.0, tier === 'low' ? 0 : 2, {
            species,
            leafCount: tier === 'high' ? 150 : tier === 'medium' ? 85 : 12,
            leafLength: bucket.kind === 'birch' ? 0.16 : 0.19,
          }),
          spray: createCrownLeafSprayShellGeometry(
            resolveCrownLobeLayout(crownSeed, species, 1.0),
            crownSeed,
            tier === 'high' ? 60 : tier === 'medium' ? 38 : 14,
            species === 'birch' ? 0.56 : 0.64,
          ),
        };
      }),
    [treeBuckets, tier],
  );
  // Zwei Busch-Formvarianten, abwechselnd verteilt
  const bushBuckets = useMemo(
    () => [
      FIRST_MEADOW_BUSHES.filter((_, idx) => idx % 2 === 0),
      FIRST_MEADOW_BUSHES.filter((_, idx) => idx % 2 === 1),
    ],
    [],
  );
  // Quadranten-Split (sectorBuckets.ts): Bäume/Büsche stehen als Ring
  // um die Wiese; ein InstancedMesh je Art hätte eine Bounding-Sphere
  // über die ganze Wiese und würde im Haupt- wie Schatten-Pass immer
  // komplett gezeichnet. Je Quadrant greift Frustum-Culling.
  const treeSectors = useMemo(
    () => treeBuckets.map((bucket) => splitBySector(bucket.trees)),
    [treeBuckets],
  );
  const bushSectors = useMemo(
    () => bushBuckets.map((bucket) => splitBySector(bucket)),
    [bushBuckets],
  );
  const bushGeos = useMemo(
    () =>
      bushBuckets.map((_, idx) =>
        createOrganicShrubGeometry(3.1 + idx * 8.7, tier === 'low' ? 0 : 2, {
          leafCount: tier === 'high' ? 64 : tier === 'medium' ? 38 : 7,
        }),
      ),
    [bushBuckets, tier],
  );
  const bushDotsGeo = useMemo(() => createShrubAccentClusterGeometry(4.2), []);
  // Zwei Pilz-Formvarianten (gebogener Stiel mit Ring/Lamellen,
  // gewellter Hut mit Flocken) statt eines Lathe-Modells für alle
  const mushroomGeos = useMemo(
    () =>
      [3.7, 9.2].map((seed) => ({
        stem: createMeadowMushroomStemGeometry(seed),
        cap: createMeadowMushroomCapGeometry(seed),
      })),
    [],
  );
  // Paket B: fünf Granit-Findling-Varianten (Archetypen, Bruchflächen,
  // Moos/Flechten) statt drei ähnlicher Ellipsoide.
  const rockGeos = useMemo(
    () =>
      [5.2, 11.6, 17.9, 24.3, 31.7].map((seed, idx) =>
        createOrganicBoulderGeometry(seed, 0.46, tier === 'low' ? 1 : 3, {
          kind: 'granite',
          archetype: (['blocky', 'dome', 'shard', 'slab', 'tooth'] as const)[idx],
        }),
      ),
    [tier],
  );
  const fenceGeos = useMemo(
    () => [2.4, 6.8].map((seed) => createMeadowFenceSegmentGeometry(seed)),
    [],
  );
  const nestGeo = useMemo(() => createMeadowBirdNestGeometry(4.6), []);
  const eggGeo = useMemo(() => createMeadowEggGeometry(7.1), []);
  const potGeo = useMemo(() => createTerracottaPotGeometry(3.3), []);
  const porchPlantGeos = useMemo(
    () => [
      createMeadowFlowerClusterGeometry(5.5, '#e89ab0', 0.19),
      createMeadowFlowerClusterGeometry(8.9, '#f4d474', 0.19),
    ],
    [],
  );
  const wheelbarrowPlantGeos = useMemo(
    () => [
      createMeadowFlowerClusterGeometry(2.2, '#eb9fb2', 0.105),
      createMeadowFlowerClusterGeometry(4.4, '#f6d57a', 0.105),
      createMeadowFlowerClusterGeometry(6.6, '#cdb2ec', 0.105),
    ],
    [],
  );
  const firewoodGeo = useMemo(() => createFirewoodStackGeometry(9.7), []);
  const birdhouseGeos = useMemo(() => createWatertightBirdhouseGeometries(), []);

  const graniteTex = useMemo(() => getProceduralTextureSet('granite', 1, 1), []);
  const stoneNormalScale = useMemo(() => new THREE.Vector2(0.85, 0.85), []);

  // Stamm-Material je Art: Birken bekommen Birkenrinde (helle Rinde
  // mit Lentizellen) statt der Längsfurchen-Rinde von Eiche/Blüte.
  const trunkMaterials = useMemo(
    () =>
      treeBuckets.map((bucket) =>
        createBarkMaterial({
          species: bucket.kind,
          // Instanzfarbe = Artfarbe (Eiche/Birke/Blüte), nicht doppelt tönen
          color: '#ffffff',
          areaId: 'first-meadow',
        }),
      ),
    [treeBuckets],
  );
  const crownMaterial = useMemo(
    () =>
      createCanopyMaterial({
        // Instanzfarben tragen die Art-/Clusterfarbe, Material bleibt weiß
        color: '#ffffff',
        areaId: 'first-meadow',
        doubleSide: true,
        shader: {
          windAmplitude: 0.045,
          windHeightMin: 2.3,
          windHeightMax: 4.6,
          flutterAmplitude: 0.01,
          translucency: 0.4,
        },
      }),
    [],
  );
  const bushMaterial = useMemo(
    () =>
      createCanopyMaterial({
        // Instanzfarben tragen die Art-/Clusterfarbe, Material bleibt weiß
        color: '#ffffff',
        areaId: 'first-meadow',
        doubleSide: true,
        shader: {
          windAmplitude: 0.018,
          windHeightMin: 0.08,
          windHeightMax: 0.75,
          flutterAmplitude: 0.006,
          translucency: 0.32,
        },
      }),
    [],
  );
  // Knospen/Beeren: seidiges Blütenmaterial statt flacher Farbe.
  const bushDotsMaterial = useMemo(
    () =>
      createPetalMaterial({
        color: '#ffffff',
        areaId: 'first-meadow',
        vertexColors: true,
        roughness: 0.5,
        glow: 0,
      }),
    [],
  );
  const mushroomStemMaterial = useMemo(
    () => createMushroomStemMaterial(),
    [],
  );
  const mushroomCapMaterial = useMemo(
    () =>
      createMushroomCapMaterial({
        color: '#ffffff',
        areaId: 'first-meadow',
        glow: 0.03,
      }),
    [],
  );

  const sharedPropResources = useMemo(() => {
    const lanternPedestalGeo = new THREE.CylinderGeometry(0.13, 0.16, 0.12, 8);
    const lanternPostGeo = new THREE.CylinderGeometry(0.048, 0.062, 1.04, 8);
    const lanternCollarGeo = new THREE.CylinderGeometry(0.11, 0.08, 0.05, 8);
    const lanternGlassGeo = new THREE.CylinderGeometry(0.095, 0.08, 0.24, 6);
    const lanternCapGeo = new THREE.ConeGeometry(0.15, 0.12, 6);
    const lanternFinialGeo = new THREE.SphereGeometry(0.028, 8, 6);

    const lanternStoneMat = createPropMaterial('sandstone', { color: '#c8b088', roughness: 0.9, weathering: 0.25, cylinderM: { radius: 0.15, height: 0.14 } });
    const lanternWoodMat = createPropMaterial('wood-oak', { color: '#9a744e', roughness: 0.84, cylinderM: { radius: 0.055, height: 1.04 } });
    const lanternIronMat = createPropMaterial('iron', { color: '#45484d', roughness: 0.5, sizeM: [0.3, 0.3] });
    const lanternBrassMat = createPropMaterial('brass', { color: '#cfa15a', roughness: 0.38, sizeM: [0.2, 0.2] });
    const lanternGlassMat = createPropMaterial('lantern-glass', {
      color: '#ffd9a0',
      emissive: '#ffb45e',
      emissiveIntensity: 0.65,
      glowKind: 'lantern-glass',
      roughness: 0.18,
    });

    const bhPostGeo = new THREE.CylinderGeometry(0.04, 0.05, 1.32, 8);
    const bhPlateGeo = new THREE.BoxGeometry(0.25, 0.035, 0.25);
    const bhHoleGeo = new THREE.CylinderGeometry(0.035, 0.035, 0.016, 14);
    const bhRingGeo = new THREE.TorusGeometry(0.039, 0.0085, 8, 16);
    const bhPerchGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.075, 8);
    const bhRidgeGeo = new THREE.BoxGeometry(0.038, 0.022, 0.32);

    const bhPostMat = createPropMaterial('wood-weathered', { color: '#70513b', roughness: 0.9, cylinderM: { radius: 0.045, height: 1.32 } });
    const bhPlateMat = createPropMaterial('wood-dark', { color: '#5d4230', roughness: 0.85, sizeM: [0.3, 0.3] });
    const bhHoleMat = createPropMaterial('earth', { color: '#1f1813', roughness: 0.97, sizeM: [0.12, 0.12] });
    const bhRoofMat = createPropMaterial('shingle', { color: '#6a4631', roughness: 0.85, sizeM: [0.5, 0.4] });
    const bhPerchMat = createPropMaterial('wood-oak', { color: '#6e4f38', roughness: 0.84, sizeM: [0.15, 0.15] });
    const bhRidgeMat = createPropMaterial('wood-dark', { color: '#4e3222', roughness: 0.82, sizeM: [0.35, 0.1] });

    return {
      lanternPedestalGeo,
      lanternPostGeo,
      lanternCollarGeo,
      lanternGlassGeo,
      lanternCapGeo,
      lanternFinialGeo,
      lanternStoneMat,
      lanternWoodMat,
      lanternIronMat,
      lanternBrassMat,
      lanternGlassMat,
      bhPostGeo,
      bhPlateGeo,
      bhHoleGeo,
      bhRingGeo,
      bhPerchGeo,
      bhRidgeGeo,
      bhPostMat,
      bhPlateMat,
      bhHoleMat,
      bhRoofMat,
      bhPerchMat,
      bhRidgeMat,
    };
  }, []);

  const rockInstances = useMemo(() => {
    const list: Array<{
      x: number;
      y: number;
      z: number;
      scale: number;
      rotY: number;
      color: string;
    }> = [];
    const subOffsets = [
      { dx: 0, dz: 0, s: 1.0, col: '#84897f' },
      { dx: 0.42, dz: 0.24, s: 0.65, col: '#718469' },
      { dx: -0.34, dz: 0.28, s: 0.52, col: '#92958b' },
    ];
    for (const cluster of FIRST_MEADOW_ROCK_CLUSTERS) {
      const cos = Math.cos(cluster.rotY);
      const sin = Math.sin(cluster.rotY);
      subOffsets.forEach((sub, idx) => {
        const wx = cluster.x + (sub.dx * cos + sub.dz * sin) * cluster.scale;
        const wz = cluster.z + (-sub.dx * sin + sub.dz * cos) * cluster.scale;
        list.push({
          x: wx,
          y: getFirstMeadowHeight(wx, wz) + 0.08 * cluster.scale * sub.s,
          z: wz,
          scale: cluster.scale * sub.s,
          rotY: cluster.rotY + idx * 1.3,
          color: sub.col,
        });
      });
    }
    return list;
  }, []);

  const treeNests = useMemo(() => {
    const heroY = getFirstMeadowHeight(MEADOW_HERO_TREE_POS.x, MEADOW_HERO_TREE_POS.z);
    const northTree = FIRST_MEADOW_TREES[0];
    const seTree = FIRST_MEADOW_TREES[1];
    return [
      {
        id: 'nest-hero-oak',
        x: MEADOW_HERO_TREE_POS.x + 0.72,
        y: heroY + 2.75,
        z: MEADOW_HERO_TREE_POS.z + 0.35,
      },
      {
        id: 'nest-north-blossom',
        x: northTree.x - 0.35,
        y: getFirstMeadowHeight(northTree.x, northTree.z) + 2.55,
        z: northTree.z + 0.22,
      },
      {
        id: 'nest-se-oak',
        x: seTree.x + 0.38,
        y: getFirstMeadowHeight(seTree.x, seTree.z) + 2.82,
        z: seTree.z - 0.25,
      },
    ];
  }, []);

  const houseGroundY = useMemo(
    () => getFirstMeadowHeight(GARDEN_HOUSE_CENTER.x, GARDEN_HOUSE_CENTER.z) - 0.04,
    [],
  );
  const teaNookY = useMemo(
    () => getFirstMeadowHeight(FIRST_MEADOW_TEA_NOOK.x, FIRST_MEADOW_TEA_NOOK.z) - 0.02,
    [],
  );

  const mushroomInstances = useMemo(() => {
    const items: Array<{
      x: number;
      y: number;
      z: number;
      scale: number;
      rotX: number;
      rotY: number;
      capColor: string;
    }> = [];
    const offsets = [
      { dx: 0, dz: 0, s: 1.0, tilt: 0.04 },
      { dx: 0.09, dz: 0.06, s: 0.74, tilt: -0.08 },
      { dx: -0.07, dz: 0.08, s: 0.62, tilt: 0.09 },
    ];
    for (const cluster of FIRST_MEADOW_MUSHROOMS) {
      const cos = Math.cos(cluster.rotY);
      const sin = Math.sin(cluster.rotY);
      offsets.forEach((off, idx) => {
        const wx = cluster.x + (off.dx * cos + off.dz * sin) * cluster.scale;
        const wz = cluster.z + (-off.dx * sin + off.dz * cos) * cluster.scale;
        items.push({
          x: wx,
          y: getFirstMeadowHeight(wx, wz) - 0.01,
          z: wz,
          scale: cluster.scale * off.s,
          rotX: off.tilt,
          rotY: cluster.rotY + idx * 1.4,
          capColor: cluster.capColor,
        });
      });
    }
    return items;
  }, []);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    treeBuckets.forEach((bucket, bucketIdx) => {
      const palette = getTreeColors(bucket.kind);
      treeSectors[bucketIdx].forEach((trees, sectorIdx) => {
      const refIdx = bucketIdx * SECTOR_COUNT + sectorIdx;
      const trunks = trunkRefs.current[refIdx];
      const crowns = crownRefs.current[refIdx];
      const sprays = sprayRefs.current[refIdx];
      if (!trunks || !crowns || !sprays) return;
      trees.forEach((tree, idx) => {
        const variation = placementVariation(tree.id);
        const y = getFirstMeadowHeight(tree.x, tree.z) - 0.06;
        dummy.position.set(tree.x, y, tree.z);
        dummy.rotation.set(variation.tiltX, tree.rotY, variation.tiltZ);
        dummy.scale.set(
          tree.scale * variation.scaleX,
          tree.scale * variation.scaleY,
          tree.scale * variation.scaleZ,
        );
        dummy.updateMatrix();

        trunks.setMatrixAt(idx, dummy.matrix);
        color.set(palette.trunk);
        color.offsetHSL(variation.hueShift * 0.5, 0, variation.lightShift * 0.6);
        trunks.setColorAt(idx, color);

        crowns.setMatrixAt(idx, dummy.matrix);
        color.set(palette.crown);
        color.offsetHSL(variation.hueShift, 0.02, variation.lightShift);
        crowns.setColorAt(idx, color);

        sprays.setMatrixAt(idx, dummy.matrix);
        color.offsetHSL(0, 0.02, 0.04);
        sprays.setColorAt(idx, color);
      });
      trunks.instanceMatrix.needsUpdate = true;
      crowns.instanceMatrix.needsUpdate = true;
      sprays.instanceMatrix.needsUpdate = true;
      if (trunks.instanceColor) trunks.instanceColor.needsUpdate = true;
      if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
      if (sprays.instanceColor) sprays.instanceColor.needsUpdate = true;
      trunks.computeBoundingSphere();
      crowns.computeBoundingSphere();
      sprays.computeBoundingSphere();
      });
    });
  }, [treeBuckets, treeSectors, treeGeos]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const leafColor = new THREE.Color();
    const dotColor = new THREE.Color();
    bushBuckets.forEach((_, bucketIdx) => {
      bushSectors[bucketIdx].forEach((bushesInBucket, sectorIdx) => {
      const refIdx = bucketIdx * SECTOR_COUNT + sectorIdx;
      const bushes = bushRefs.current[refIdx];
      const dots = bushDotRefs.current[refIdx];
      if (!bushes || !dots) return;
      bushesInBucket.forEach((bush, idx) => {
        const variation = placementVariation(bush.id);
        const y = getFirstMeadowHeight(bush.x, bush.z) - 0.04;
        dummy.position.set(bush.x, y, bush.z);
        dummy.rotation.set(variation.tiltX, bush.rotY, variation.tiltZ);
        dummy.scale.set(
          bush.scale * variation.scaleX,
          bush.scale * variation.scaleY,
          bush.scale * variation.scaleZ,
        );
        dummy.updateMatrix();

        bushes.setMatrixAt(idx, dummy.matrix);
        dots.setMatrixAt(idx, dummy.matrix);

        if (bush.variant === 'sage') {
          leafColor.set('#5a8652');
          dotColor.set('#a9c98a');
        } else if (bush.variant === 'berry') {
          leafColor.set('#4f7e49');
          dotColor.set('#c94f5e');
        } else {
          leafColor.set('#5f9150');
          // Off-White-Rosa/Creme statt Reinweiß (kein Ausbrennen)
          dotColor.set(idx % 2 === 0 ? '#f3d9e2' : '#f6e7bd');
        }
        leafColor.offsetHSL(variation.hueShift, 0, variation.lightShift);
        bushes.setColorAt(idx, leafColor);
        dots.setColorAt(idx, dotColor);
      });
      bushes.instanceMatrix.needsUpdate = true;
      dots.instanceMatrix.needsUpdate = true;
      if (bushes.instanceColor) bushes.instanceColor.needsUpdate = true;
      if (dots.instanceColor) dots.instanceColor.needsUpdate = true;
      bushes.computeBoundingSphere();
      dots.computeBoundingSphere();
      });
    });
  }, [bushBuckets, bushSectors, bushGeos]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const stemTint = new THREE.Color('#efe4cf');
    const capTint = new THREE.Color();
    mushroomGeos.forEach((_, variant) => {
      const stems = mushroomStemRefs.current[variant];
      const caps = mushroomCapRefs.current[variant];
      if (!stems || !caps) return;
      let instanceIdx = 0;
      mushroomInstances.forEach((m, idx) => {
        if (idx % mushroomGeos.length !== variant) return;
        dummy.position.set(m.x, m.y, m.z);
        dummy.rotation.set(m.rotX, m.rotY, 0);
        dummy.scale.setScalar(m.scale);
        dummy.updateMatrix();
        stems.setMatrixAt(instanceIdx, dummy.matrix);
        stems.setColorAt(instanceIdx, stemTint);
        caps.setMatrixAt(instanceIdx, dummy.matrix);
        capTint.set(m.capColor);
        caps.setColorAt(instanceIdx, capTint);
        instanceIdx++;
      });
      stems.count = instanceIdx;
      caps.count = instanceIdx;
      stems.instanceMatrix.needsUpdate = true;
      caps.instanceMatrix.needsUpdate = true;
      if (stems.instanceColor) stems.instanceColor.needsUpdate = true;
      if (caps.instanceColor) caps.instanceColor.needsUpdate = true;
      stems.computeBoundingSphere();
      caps.computeBoundingSphere();
    });
  }, [mushroomInstances, mushroomGeos]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();
    rockGeos.forEach((_, variant) => {
      const mesh = rockRefs.current[variant];
      if (!mesh) return;
      let instanceIdx = 0;
      rockInstances.forEach((r, idx) => {
        if (idx % rockGeos.length !== variant) return;
        dummy.position.set(r.x, r.y, r.z);
        dummy.rotation.set(0.08, r.rotY, -0.06);
        dummy.scale.setScalar(r.scale);
        dummy.updateMatrix();
        mesh.setMatrixAt(instanceIdx, dummy.matrix);
        tint.set(r.color);
        mesh.setColorAt(instanceIdx, tint);
        instanceIdx++;
      });
      mesh.count = instanceIdx;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
  }, [rockInstances, rockGeos]);

  useEffect(() => {
    return () => {
      treeGeos.forEach((geos) => {
        geos.trunk.dispose();
        geos.crown.dispose();
        geos.spray.dispose();
      });
      bushGeos.forEach((geo) => geo.dispose());
    };
  }, [treeGeos, bushGeos]);

  useEffect(() => {
    return () => {
      bushDotsGeo.dispose();
      mushroomGeos.forEach((geos) => {
        geos.stem.dispose();
        geos.cap.dispose();
      });
      rockGeos.forEach((geo) => geo.dispose());
      fenceGeos.forEach((geo) => geo.dispose());
      nestGeo.dispose();
      eggGeo.dispose();
      potGeo.dispose();
      porchPlantGeos.forEach((geo) => geo.dispose());
      wheelbarrowPlantGeos.forEach((geo) => geo.dispose());
      firewoodGeo.dispose();
      birdhouseGeos.bodyGeo.dispose();
      birdhouseGeos.roofGeo.dispose();
      trunkMaterials.forEach((mat) => mat.dispose());
      crownMaterial.dispose();
      bushMaterial.dispose();
      bushDotsMaterial.dispose();
      mushroomStemMaterial.dispose();
      mushroomCapMaterial.dispose();
      Object.values(sharedPropResources).forEach((res) => res.dispose());
    };
  }, [
    bushDotsGeo,
    mushroomGeos,
    rockGeos,
    fenceGeos,
    nestGeo,
    eggGeo,
    potGeo,
    porchPlantGeos,
    wheelbarrowPlantGeos,
    firewoodGeo,
    birdhouseGeos,
    trunkMaterials,
    crownMaterial,
    bushMaterial,
    bushDotsMaterial,
    mushroomStemMaterial,
    mushroomCapMaterial,
    sharedPropResources,
  ]);

  useFrame(({ clock }) => {
    const elapsed = getAtmosphereElapsedSec();
    const state = useGameStore.getState();
    refreshSharedFoliageUniforms(state, clock.getElapsedTime());
    const { rawTimeOfDay, rawWeatherMode } = getEffectiveAtmosphereModes(
      state,
      elapsed,
    );
    resolveAtmosphereFrame(
      rawTimeOfDay,
      rawWeatherMode,
      elapsed,
      atmosphereStateRef.current,
    );
    const glow = atmosphereStateRef.current.lanternGlowFactor;
    // Gedeckeltes Laternen-Budget (lightingCalibration) statt eigener Formel:
    // tagsüber fast aus, nachts warm ohne Überstrahlen.
    sharedPropResources.lanternGlassMat.emissiveIntensity =
      scaledLanternEmissive(1.45, glow);
  });

  return (
    <StaticBatch batchKey={tier} cacheId="meadow-perimeter" cellSizeM={12}>
      {/* Bäume je Art instanziert: Stamm mit Ästen/Wurzeln und
          Krone mit Blatt-Hülle, Wind/Gegenlicht im Shader */}
      {treeBuckets.map((bucket, bucketIdx) =>
        treeSectors[bucketIdx].map((trees, sectorIdx) =>
          trees.length > 0 ? (
            <group key={`${bucket.kind}-${sectorIdx}`}>
              <instancedMesh
                ref={(el) => {
                  trunkRefs.current[bucketIdx * SECTOR_COUNT + sectorIdx] = el;
                }}
                args={[treeGeos[bucketIdx].trunk, trunkMaterials[bucketIdx], trees.length]}
                castShadow
                receiveShadow
              />
              <instancedMesh
                ref={(el) => {
                  crownRefs.current[bucketIdx * SECTOR_COUNT + sectorIdx] = el;
                }}
                args={[treeGeos[bucketIdx].crown, crownMaterial, trees.length]}
                castShadow
                receiveShadow
              />
              <instancedMesh
                ref={(el) => {
                  sprayRefs.current[bucketIdx * SECTOR_COUNT + sectorIdx] = el;
                }}
                args={[
                  treeGeos[bucketIdx].spray,
                  sharedLeafSprayMaterial('first-meadow', bucket.kind, '#ffffff'),
                  trees.length,
                ]}
                customDepthMaterial={sharedLeafSprayDepthMaterial(bucket.kind, 2.3, 4.6)}
                castShadow
                receiveShadow
              />
            </group>
          ) : null,
        ),
      )}

      {/* Büsche in zwei Formvarianten plus Blüten-/Beeren-Tupfen */}
      {bushBuckets.map((_, bucketIdx) =>
        bushSectors[bucketIdx].map((bushesInBucket, sectorIdx) =>
          bushesInBucket.length > 0 ? (
            <group key={`bush-variant-${bucketIdx}-${sectorIdx}`}>
              <instancedMesh
                ref={(el) => {
                  bushRefs.current[bucketIdx * SECTOR_COUNT + sectorIdx] = el;
                }}
                args={[bushGeos[bucketIdx], bushMaterial, bushesInBucket.length]}
                castShadow
                receiveShadow
              />
              <instancedMesh
                ref={(el) => {
                  bushDotRefs.current[bucketIdx * SECTOR_COUNT + sectorIdx] = el;
                }}
                args={[bushDotsGeo, bushDotsMaterial, bushesInBucket.length]}
                castShadow
              />
            </group>
          ) : null,
        ),
      )}

      {/* Pilze in zwei Formvarianten: Stiel mit Ring/Lamellen,
          gewellter Hut mit Flocken (Vertexfarben × Instanzfarbe) */}
      {mushroomGeos.map((geos, variant) => (
        <group key={`mushroom-variant-${variant}`}>
          <instancedMesh
            ref={(el) => {
              mushroomStemRefs.current[variant] = el;
            }}
            args={[geos.stem, mushroomStemMaterial, mushroomInstances.length]}
            castShadow
          />
          <instancedMesh
            ref={(el) => {
              mushroomCapRefs.current[variant] = el;
            }}
            args={[geos.cap, mushroomCapMaterial, mushroomInstances.length]}
            castShadow
          />
        </group>
      ))}

      {/* Cozy Garden Path & Porch Lanterns */}
      {FIRST_MEADOW_LANTERNS.map((lantern) => {
        const y = getFirstMeadowHeight(lantern.x, lantern.z) - 0.02;
        return (
          <group
            key={lantern.id}
            position={[lantern.x, y, lantern.z]}
            rotation={[0, lantern.rotY, 0]}
          >
            <mesh
              position={[0, 0.06, 0]}
              geometry={sharedPropResources.lanternPedestalGeo}
              material={sharedPropResources.lanternStoneMat}
              castShadow
              receiveShadow
            />
            <mesh
              position={[0, 0.62, 0]}
              geometry={sharedPropResources.lanternPostGeo}
              material={sharedPropResources.lanternWoodMat}
              castShadow
              receiveShadow
            />
            <mesh
              position={[0, 1.14, 0]}
              geometry={sharedPropResources.lanternCollarGeo}
              material={sharedPropResources.lanternIronMat}
              castShadow
            />
            {/* Glas-Emissive animiert pro Frame (Glow) → kein Batch. */}
            <mesh
              name={NO_STATIC_BATCH_NAME}
              position={[0, 1.29, 0]}
              geometry={sharedPropResources.lanternGlassGeo}
              material={sharedPropResources.lanternGlassMat}
            />
            <mesh
              position={[0, 1.46, 0]}
              geometry={sharedPropResources.lanternCapGeo}
              material={sharedPropResources.lanternIronMat}
              castShadow
            />
            <mesh
              position={[0, 1.54, 0]}
              geometry={sharedPropResources.lanternFinialGeo}
              material={sharedPropResources.lanternBrassMat}
              castShadow
            />
          </group>
        );
      })}

      {/* Watertight Gable Birdhouses on Slender Posts */}
      {FIRST_MEADOW_BIRDHOUSES.map((house) => {
        const y = getFirstMeadowHeight(house.x, house.z) - 0.02;
        return (
          <group
            key={house.id}
            position={[house.x, y, house.z]}
            rotation={[0, house.rotY, 0]}
          >
            <mesh
              position={[0, 0.66, 0]}
              geometry={sharedPropResources.bhPostGeo}
              material={sharedPropResources.bhPostMat}
              castShadow
              receiveShadow
            />
            <mesh
              position={[0, 1.33, 0]}
              geometry={sharedPropResources.bhPlateGeo}
              material={sharedPropResources.bhPlateMat}
              castShadow
            />
            <group position={[0, 1.345, 0]}>
              <mesh geometry={birdhouseGeos.bodyGeo} castShadow receiveShadow>
                <PropMaterial surface="wood-painted" color={house.tint} roughness={0.76} sizeM={[0.4, 0.4]} />
              </mesh>
              <mesh
                position={[0, 0.155, 0.116]}
                rotation={[Math.PI / 2, 0, 0]}
                geometry={sharedPropResources.bhHoleGeo}
                material={sharedPropResources.bhHoleMat}
              />
              <mesh
                position={[0, 0.155, 0.121]}
                geometry={sharedPropResources.bhRingGeo}
                material={sharedPropResources.bhRoofMat}
                castShadow
              />
              <mesh
                position={[0, 0.075, 0.155]}
                rotation={[Math.PI / 2, 0, 0]}
                geometry={sharedPropResources.bhPerchGeo}
                material={sharedPropResources.bhPerchMat}
                castShadow
              />
              <mesh
                geometry={birdhouseGeos.roofGeo}
                material={sharedPropResources.bhRoofMat}
                castShadow
                receiveShadow
              />
              <mesh
                position={[0, birdhouseGeos.peakTopY + 0.004, 0]}
                geometry={sharedPropResources.bhRidgeGeo}
                material={sharedPropResources.bhRidgeMat}
                castShadow
              />
            </group>
          </group>
        );
      })}

      {/* Zaunsegmente: verjüngte Pfosten mit Kappen, durchhängende
          Riegel, Strebe und Stifte als gemergte Holzgeometrie */}
      {FIRST_MEADOW_FENCES.map((seg, segIdx) => {
        const y = getFirstMeadowHeight(seg.x, seg.z) - 0.02;
        return (
          <mesh
            key={seg.id}
            position={[seg.x, y, seg.z]}
            rotation={[0, seg.rotY, 0]}
            geometry={fenceGeos[segIdx % fenceGeos.length]}
            castShadow
            receiveShadow
          >
            <PropMaterial surface="wood-oak" color="#7d5d43" roughness={0.88} vertexColors sizeM={[1.1, 1.1]} />
          </mesh>
        );
      })}

      {/* Felsen in fünf Formvarianten, facettiert-geglättet mit
          Moos-Vertexfarben auf Ober-/Nordseite */}
      {rockGeos.map((geo, variant) => (
        <instancedMesh
          key={`rock-variant-${variant}`}
          ref={(el) => {
            rockRefs.current[variant] = el;
          }}
          args={[geo, undefined, rockInstances.length]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            vertexColors
            map={graniteTex.map}
            normalMap={graniteTex.normalMap}
            normalScale={stoneNormalScale}
            roughnessMap={graniteTex.roughnessMap}
            aoMap={graniteTex.aoMap}
            aoMapIntensity={0.55}
            roughness={1.08}
            metalness={0.02}
          />
        </instancedMesh>
      ))}

      {/* Geflochtene Nester mit Zweigrand, Moosfutter und
          gesprenkelten Eiern statt Torus/Scheibe/Kugeln */}
      {treeNests.map((nest) => (
        <group key={nest.id} position={[nest.x, nest.y, nest.z]}>
          <mesh geometry={nestGeo} castShadow receiveShadow>
            <PropMaterial surface="bark" color="#8a6a48" roughness={0.95} vertexColors sizeM={[0.9, 0.9]} />
          </mesh>
          {[
            [-0.04, 0.015, 0.02],
            [0.045, 0.018, -0.02],
            [0, 0.012, -0.045],
          ].map(([ex, ey, ez], eIdx) => (
            <mesh
              key={eIdx}
              geometry={eggGeo}
              position={[ex, ey, ez]}
              rotation={[0.3, eIdx * 2.1, 0.18]}
              scale={0.95}
            >
              <PropMaterial surface="ceramic" color="#d8e7e4" roughness={0.42} vertexColors sizeM={[0.4, 0.4]} />
            </mesh>
          ))}
        </group>
      ))}

      {/* East Meadow Tea Table & Benches Nook overlooking the Pond */}
      <ZoneStreamingSection
        centerX={FIRST_MEADOW_TEA_NOOK.x}
        centerZ={FIRST_MEADOW_TEA_NOOK.z}
        loadRadius={26}
      >
        <group
          position={[FIRST_MEADOW_TEA_NOOK.x, teaNookY, FIRST_MEADOW_TEA_NOOK.z]}
          rotation={[0, FIRST_MEADOW_TEA_NOOK.rotY, 0]}
        >
        {/* Runder Tee-Tisch mit gedrechseltem Fuß (statt
            Zylinderständer), Teekanne mit Tülle/Henkel statt Kugel */}
        <TurnedTeaTableModel topRadius={0.56} topY={0.69} />
        <group position={[-0.06, 0.718, 0.04]} rotation={[0, 0.7, 0]}>
          <TeapotModel color="#f0eadc" />
        </group>
        <group position={[0.2, 0.718, -0.12]}>
          <TeacupModel color="#e8dcc8" />
        </group>
        <group position={[-0.26, 0.718, -0.14]} rotation={[0, 2.4, 0]}>
          <TeacupModel color="#e8dcc8" />
        </group>
        {/* Two curved timber garden benches */}
        {[
          { px: -0.98, pz: 0.12, ry: Math.PI / 2 - 0.1, seatYaw: Math.PI / 2 - 0.1 },
          { px: 0.98, pz: -0.12, ry: -Math.PI / 2 - 0.1, seatYaw: -Math.PI / 2 - 0.1 },
        ].map((b, bIdx) => (
          <group
            key={`tea-bench-${bIdx}`}
            position={[b.px, 0, b.pz]}
            rotation={[0, b.ry, 0]}
            onClick={(e) => {
              if (e.delta > 6) return;
              e.stopPropagation();
              const cos = Math.cos(FIRST_MEADOW_TEA_NOOK.rotY);
              const sin = Math.sin(FIRST_MEADOW_TEA_NOOK.rotY);
              const wx = FIRST_MEADOW_TEA_NOOK.x + b.px * cos + b.pz * sin;
              const wz = FIRST_MEADOW_TEA_NOOK.z - b.px * sin + b.pz * cos;
              useGameStore.getState().sitOnTarget({
                label: 'die Tee-Gartenbank',
                seatX: wx,
                seatY: teaNookY + getSitRootYForSurface(SEAT_SURFACE_Y.teaBench),
                seatZ: wz,
                seatYaw: b.seatYaw + FIRST_MEADOW_TEA_NOOK.rotY,
                returnX: FIRST_MEADOW_TEA_NOOK.x,
                returnZ: FIRST_MEADOW_TEA_NOOK.z + 1.15,
              });
            }}
            onPointerOver={(e) => {
              e.stopPropagation();
              document.body.style.cursor = 'pointer';
            }}
            onPointerOut={() => {
              document.body.style.cursor = 'auto';
            }}
          >
            {/* Lattenbank statt Sitzplatte auf zwei Wangen;
                Sitzhöhe unverändert (SEAT_SURFACE_Y.teaBench) */}
            <SlattedBenchModel
              length={1.05}
              depth={0.38}
              seatTopY={SEAT_SURFACE_Y.teaBench}
              withBackrest={false}
              woodColor="#9d734d"
              frameColor="#674830"
            />
          </group>
        ))}
        </group>
      </ZoneStreamingSection>

      {/* Cottage Exterior Yard Props (Wheelbarrow, Planters, Firewood Rack, Fairy Lights) */}
      <group>
        {/* Wooden Flower Wheelbarrow on West Cottage Lawn */}
        <group
          position={[
            -12.35,
            getFirstMeadowHeight(-12.35, -6.1) - 0.02,
            -6.1,
          ]}
          rotation={[0, 0.55, 0]}
        >
          <mesh position={[0.38, 0.18, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.17, 0.17, 0.06, 12]} />
            <PropMaterial surface="wood-dark" color="#4e3d30" roughness={0.88} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[0, 0.32, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.64, 0.24, 0.42]} />
            <PropMaterial surface="wood-dark" color="#8f6642" roughness={0.86} sizeM={[0.55, 0.55]} />
          </mesh>
          <mesh position={[0, 0.44, 0]}>
            <boxGeometry args={[0.56, 0.08, 0.34]} />
            <PropMaterial surface="wood-dark" color="#584333" roughness={0.94} sizeM={[1.1, 1.1]} />
          </mesh>
          {[
            [-0.14, 0.46, 0.05],
            [0.08, 0.48, -0.06],
            [0.14, 0.45, 0.08],
          ].map(([bx, by, bz], idx) => (
            <mesh
              key={`wb-bloom-${idx}`}
              geometry={wheelbarrowPlantGeos[idx]}
              position={[bx, by, bz]}
              castShadow
              receiveShadow
            >
              <PropMaterial surface="ceramic" roughness={0.8} vertexColors sizeM={[0.4, 0.4]} />
            </mesh>
          ))}
          <mesh position={[-0.48, 0.26, -0.14]} rotation={[0, 0, 0.22]} castShadow>
            <boxGeometry args={[0.42, 0.045, 0.045]} />
            <PropMaterial surface="wood-oak" color="#755235" roughness={0.88} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[-0.48, 0.26, 0.14]} rotation={[0, 0, 0.22]} castShadow>
            <boxGeometry args={[0.42, 0.045, 0.045]} />
            <PropMaterial surface="wood-oak" color="#755235" roughness={0.88} sizeM={[1.1, 1.1]} />
          </mesh>
        </group>

        {/* Brennholzstapel: einzeln geschichtete Stämme mit
            Jahresring-Enden und Rahmen statt Box-Block */}
        <group
          position={[
            -6.32,
            getFirstMeadowHeight(-6.32, -7.45) - 0.02,
            -7.45,
          ]}
        >
          <mesh geometry={firewoodGeo} castShadow receiveShadow>
            <PropMaterial surface="bark" color="#a67c52" roughness={0.9} vertexColors sizeM={[0.9, 0.9]} />
          </mesh>
        </group>

        {/* Terrakottatöpfe mit Wulstrand/Untersetzer und
            geschichteten Blumenclustern statt Zylinder + Kugeln */}
        {[
          [-11.55, -4.35],
          [-7.55, -4.38],
        ].map(([px, pz], idx) => (
          <group
            key={`porch-pot-${idx}`}
            position={[
              px,
              getFirstMeadowHeight(px, pz) - 0.02,
              pz,
            ]}
          >
            <mesh geometry={potGeo} position={[0, 0.16, 0]} castShadow receiveShadow>
              <PropMaterial surface="terracotta" color="#bc7352" roughness={0.82} vertexColors sizeM={[0.55, 0.55]} />
            </mesh>
            <mesh
              geometry={porchPlantGeos[idx]}
              position={[0, 0.27, 0]}
              castShadow
              receiveShadow
            >
              <PropMaterial surface="ceramic" roughness={0.82} vertexColors sizeM={[0.4, 0.4]} />
            </mesh>
          </group>
        ))}

        {/* Porch Eave Fairy Light String anchored directly to Cottage Front Corner Trim Posts */}
        <FairyLightString
          start={[
            GARDEN_HOUSE_CENTER.x - 2.47,
            houseGroundY + GARDEN_HOUSE_FLOOR_LOCAL_Y + GARDEN_HOUSE_WALL_HEIGHT - 0.06,
            GARDEN_HOUSE_CENTER.z + 2.16,
          ]}
          end={[
            GARDEN_HOUSE_CENTER.x + 2.47,
            houseGroundY + GARDEN_HOUSE_FLOOR_LOCAL_Y + GARDEN_HOUSE_WALL_HEIGHT - 0.06,
            GARDEN_HOUSE_CENTER.z + 2.16,
          ]}
          sag={0.22}
          bulbCount={11}
        />

        {/* Tea Nook Timber Lantern Posts & Grounded Overhead Fairy Light String */}
        {(() => {
          const cos = Math.cos(FIRST_MEADOW_TEA_NOOK.rotY);
          const sin = Math.sin(FIRST_MEADOW_TEA_NOOK.rotY);
          const pAx = FIRST_MEADOW_TEA_NOOK.x + -1.45 * cos + -0.95 * sin;
          const pAz = FIRST_MEADOW_TEA_NOOK.z - -1.45 * sin + -0.95 * cos;
          const pBx = FIRST_MEADOW_TEA_NOOK.x + 1.45 * cos + 0.95 * sin;
          const pBz = FIRST_MEADOW_TEA_NOOK.z - 1.45 * sin + 0.95 * cos;
          const pAy = getFirstMeadowHeight(pAx, pAz) - 0.02;
          const pBy = getFirstMeadowHeight(pBx, pBz) - 0.02;
          const hookAY = pAy + 2.04;
          const hookBY = pBy + 2.04;
          const dx = pBx - pAx;
          const dz = pBz - pAz;
          const len = Math.max(0.001, Math.hypot(dx, dz));
          const ux = dx / len;
          const uz = dz / len;
          return (
            <>
              {[
                { px: pAx, py: pAy, pz: pAz },
                { px: pBx, py: pBy, pz: pBz },
              ].map((post, idx) => (
                <group key={`tea-lantern-post-${idx}`} position={[post.px, post.py, post.pz]}>
                  <mesh position={[0, 0.14, 0]} castShadow receiveShadow>
                    <cylinderGeometry args={[0.16, 0.2, 0.28, 10]} />
                    <PropMaterial surface="stone" color="#8a8478" roughness={0.92} sizeM={[1.6, 1.6]} />
                  </mesh>
                  <mesh position={[0, 1.16, 0]} castShadow receiveShadow>
                    <cylinderGeometry args={[0.085, 0.11, 2.04, 10]} />
                    <PropMaterial surface="wood-oak" color="#674830" roughness={0.86} sizeM={[1.1, 1.1]} />
                  </mesh>
                  <mesh position={[0, 2.21, 0]} castShadow>
                    <coneGeometry args={[0.16, 0.14, 6]} />
                    <PropMaterial surface="wood-dark" color="#523826" roughness={0.88} sizeM={[0.55, 0.55]} />
                  </mesh>
                </group>
              ))}
              <FairyLightString
                start={[pAx + ux * 0.085, hookAY, pAz + uz * 0.085]}
                end={[pBx - ux * 0.085, hookBY, pBz - uz * 0.085]}
                sag={0.26}
                bulbCount={9}
              />
            </>
          );
        })()}

        {/* South Meadow Entrance Timber Gateway & Mounted Fairy Light String */}
        <ZoneStreamingSection centerX={0} centerZ={24.2} loadRadius={32}>
          {[-3.4, 3.4].map((px, idx) => {
            const py = getFirstMeadowHeight(px, 24.2) - 0.02;
            return (
              <group key={`south-gateway-post-${idx}`} position={[px, py, 24.2]}>
                <mesh position={[0, 0.16, 0]} castShadow receiveShadow>
                  <boxGeometry args={[0.38, 0.32, 0.38]} />
                  <PropMaterial surface="stone" color="#8c877d" roughness={0.92} sizeM={[1.6, 1.6]} />
                </mesh>
                <mesh position={[0, 1.28, 0]} castShadow receiveShadow>
                  <cylinderGeometry args={[0.11, 0.13, 2.24, 8]} />
                  <PropMaterial surface="wood-oak" color="#684a34" roughness={0.86} sizeM={[1.1, 1.1]} />
                </mesh>
                <mesh position={[0, 2.44, 0]} castShadow>
                  <coneGeometry args={[0.22, 0.18, 4]} />
                  <PropMaterial surface="wood-dark" color="#543a28" roughness={0.88} sizeM={[0.55, 0.55]} />
                </mesh>
                <mesh
                  position={[idx === 0 ? 0.14 : -0.14, 2.22, 0]}
                  rotation={[0, 0, Math.PI / 2]}
                >
                  <torusGeometry args={[0.045, 0.012, 6, 12]} />
                  <PropMaterial surface="steel" color="#3a3f3b" roughness={0.4} sizeM={[0.7, 0.7]} />
                </mesh>
              </group>
            );
          })}
          <FairyLightString
            start={[-3.26, getFirstMeadowHeight(-3.4, 24.2) + 2.2, 24.2]}
            end={[3.26, getFirstMeadowHeight(3.4, 24.2) + 2.2, 24.2]}
            sag={0.34}
            bulbCount={11}
          />
      </ZoneStreamingSection>
      </group>

      {/* Rustic Arched Wooden Footbridge on East Glade Trail */}
      <ZoneStreamingSection
        centerX={FIRST_MEADOW_GLADE_BRIDGE.x}
        centerZ={FIRST_MEADOW_GLADE_BRIDGE.z}
        loadRadius={30}
      >
        <group
          position={[
            FIRST_MEADOW_GLADE_BRIDGE.x,
            0,
            FIRST_MEADOW_GLADE_BRIDGE.z,
          ]}
          rotation={[0, FIRST_MEADOW_GLADE_BRIDGE.rotY, 0]}
        >
          {/* No flat "fern hollow" disc here: at deckY(0) - 0.52 it lay
              below the sloping terrain in the middle and sliced through
              the slope at its edges. The terrain itself forms the hollow. */}

          {/* Solid Masonry Stone Abutments & Flush Approach Slabs under both bank ends */}
          {[-FIRST_MEADOW_GLADE_BRIDGE_HALF_LEN - 0.12, FIRST_MEADOW_GLADE_BRIDGE_HALF_LEN + 0.12].map((bx, idx) => {
            const by = getFirstMeadowGladeBridgeDeckY(bx);
            const dir = idx === 0 ? -1 : 1;
            return (
              <group key={`glade-abutment-${idx}`} position={[bx, by - 0.34, 0]}>
                <mesh castShadow receiveShadow>
                  <boxGeometry args={[0.56, 0.66, 1.66]} />
                  <PropMaterial surface="stone" color="#888c83" roughness={0.92} sizeM={[1.6, 1.6]} />
                </mesh>
                <mesh position={[dir * 0.34, 0.25, 0]} castShadow receiveShadow>
                  <boxGeometry args={[0.38, 0.16, 1.56]} />
                  <PropMaterial surface="stone" color="#91948a" roughness={0.9} sizeM={[1.6, 1.6]} />
                </mesh>
              </group>
            );
          })}

          {/* Under-deck Vertical Timber Support Piers & Cross Trestle */}
          {[-0.65, 0.65].map((px, idx) => {
            const py = getFirstMeadowGladeBridgeDeckY(px);
            return (
              <group key={`glade-trestle-${idx}`} position={[px, py - 0.38, 0]}>
                <mesh position={[0, -0.08, -0.62]} castShadow receiveShadow>
                  <cylinderGeometry args={[0.075, 0.09, 0.88, 8]} />
                  <PropMaterial surface="wood-oak" color="#684a34" roughness={0.88} sizeM={[1.1, 1.1]} />
                </mesh>
                <mesh position={[0, -0.08, 0.62]} castShadow receiveShadow>
                  <cylinderGeometry args={[0.075, 0.09, 0.88, 8]} />
                  <PropMaterial surface="wood-oak" color="#684a34" roughness={0.88} sizeM={[1.1, 1.1]} />
                </mesh>
                <mesh position={[0, 0.22, 0]} castShadow>
                  <boxGeometry args={[0.14, 0.12, 1.48]} />
                  <PropMaterial surface="wood-oak" color="#5e412d" roughness={0.86} sizeM={[1.1, 1.1]} />
                </mesh>
              </group>
            );
          })}

          {/* Continuous Segmented Under-Deck Curved Support Stringers */}
          {[-0.62, 0.62].map((sz, sideIdx) => (
            <group key={`glade-stringer-side-${sideIdx}`}>
              {Array.from({ length: 6 }, (_, segIdx) => {
                const lx0 = THREE.MathUtils.lerp(-1.52, 1.52, segIdx / 6);
                const lx1 = THREE.MathUtils.lerp(-1.52, 1.52, (segIdx + 1) / 6);
                const y0 = getFirstMeadowGladeBridgeDeckY(lx0) - 0.075;
                const y1 = getFirstMeadowGladeBridgeDeckY(lx1) - 0.075;
                const segLen = Math.hypot(lx1 - lx0, y1 - y0);
                const rotZ = Math.atan2(y1 - y0, lx1 - lx0);
                return (
                  <mesh
                    key={`glade-stringer-${segIdx}`}
                    position={[(lx0 + lx1) * 0.5, (y0 + y1) * 0.5, sz]}
                    rotation={[0, 0, rotZ]}
                    castShadow
                  >
                    <boxGeometry args={[segLen + 0.02, 0.1, 0.11]} />
                    <PropMaterial surface="wood-oak" color="#644630" roughness={0.88} sizeM={[1.1, 1.1]} />
                  </mesh>
                );
              })}
            </group>
          ))}

          {/* Eleven arched bridge planks smoothly tangential to arch curvature */}
          {Array.from({ length: 11 }, (_, idx) => {
            const t = idx / 10;
            const lx = THREE.MathUtils.lerp(-1.46, 1.46, t);
            const deckY = getFirstMeadowGladeBridgeDeckY(lx);
            const yPrev = getFirstMeadowGladeBridgeDeckY(lx - 0.06);
            const yNext = getFirstMeadowGladeBridgeDeckY(lx + 0.06);
            const rotZ = Math.atan2(yNext - yPrev, 0.12);
            return (
              <mesh
                key={`glade-bridge-plank-${idx}`}
                position={[lx, deckY, 0]}
                rotation={[0, 0, rotZ]}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[0.29, 0.065, 1.52]} />
                <PropMaterial surface="wood-oak" color={idx % 2 === 0 ? '#9c734c' : '#8d653f'} roughness={0.85} sizeM={[1.1, 1.1]} />
              </mesh>
            );
          })}

          {/* Arched Bridge Curb Posts with pyramid tops */}
          {[
            -1.42,
            -0.72,
            0,
            0.72,
            1.42,
          ].map((px, pIdx) => {
            const py = getFirstMeadowGladeBridgeDeckY(px);
            return (
              <group key={`glade-post-pair-${pIdx}`}>
                {[-0.72, 0.72].map((pz, zIdx) => (
                  <group key={`post-${pIdx}-${zIdx}`} position={[px, py + 0.36, pz]}>
                    <mesh castShadow receiveShadow>
                      <boxGeometry args={[0.095, 0.78, 0.095]} />
                      <PropMaterial surface="wood-oak" color="#6f4e35" roughness={0.86} sizeM={[1.1, 1.1]} />
                    </mesh>
                    <mesh position={[0, 0.43, 0]} castShadow>
                      <coneGeometry args={[0.075, 0.08, 4]} />
                      <PropMaterial surface="wood-dark" color="#5c3f29" roughness={0.88} sizeM={[0.55, 0.55]} />
                    </mesh>
                  </group>
                ))}
              </group>
            );
          })}

          {/* Segmented Arched Handrails following the curve on North and South sides */}
          {[-0.72, 0.72].map((rz, sideIdx) => (
            <group key={`glade-rail-side-${sideIdx}`}>
              {[
                [-1.07, -1.42, -0.72],
                [-0.36, -0.72, 0],
                [0.36, 0, 0.72],
                [1.07, 0.72, 1.42],
              ].map(([midX, x0, x1], segIdx) => {
                const y0 = getFirstMeadowGladeBridgeDeckY(x0 as number) + 0.72;
                const y1 = getFirstMeadowGladeBridgeDeckY(x1 as number) + 0.72;
                const midY = (y0 + y1) * 0.5;
                const len = Math.hypot((x1 as number) - (x0 as number), y1 - y0);
                const rotZ = Math.atan2(y1 - y0, (x1 as number) - (x0 as number));
                return (
                  <mesh
                    key={`glade-rail-seg-${segIdx}`}
                    position={[midX as number, midY, rz]}
                    rotation={[0, 0, rotZ]}
                    castShadow
                  >
                    <boxGeometry args={[len + 0.02, 0.065, 0.07]} />
                    <PropMaterial surface="wood-oak" color="#7e5a3c" roughness={0.84} sizeM={[1.1, 1.1]} />
                  </mesh>
                );
              })}
            </group>
          ))}
        </group>
      </ZoneStreamingSection>
    </StaticBatch>
  );
}
