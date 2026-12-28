/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo, useRef } from 'react';
import { STATIC_BATCH_ROOT_NAME } from '../staticBatch';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { getGraphicsCapabilities } from '../../core/graphics';
import { useGameStore } from '../../state/useGameStore';
import type { AreaId } from '../../storage/saveSchema';
import {
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
  getLanternGlowFactor,
} from '../atmosphereCatalog';
import {
  lanternEmissiveIntensity,
} from '../lightingCalibration';
import { FairyLightString } from '../props/FairyLightString';
import {
  getSitRootYForSurface,
  SEAT_SURFACE_Y,
} from '../placementGeometry';
import {
  getAreaHeight,
  getWhisperingBrookBridgeDeckY,
  getWhisperingBrookBridgeWorldPoint,
  getWhisperingBrookChannelMetrics,
  getWhisperingBrookSteppingStoneMetrics,
  SECRET_GROVE_SPRING_CENTER,
  SUNLIT_GLADE_OVERLOOK_CENTER,
  SUNLIT_GLADE_OVERLOOK_HEIGHT,
  TREEHOUSE_CORNER_POST_OFFSET,
  TREEHOUSE_DECK_HEIGHT,
  WHISPERING_BROOK_BRIDGE_HALF_W,
  WHISPERING_BROOK_STEPPING_STONES,
  WHISPERING_BROOK_WATERFALL_POOL,
} from '../terrainMath';
import { createPropMaterial, PropMaterial } from '../props/PropMaterials';
import { getWorldPropStyle } from '../props/propMaterialSpecs';
import {
  EXPANDED_AREA_BENCHES,
  EXPANDED_AREA_BIRDHOUSES,
  EXPANDED_AREA_FENCES,
  EXPANDED_AREA_LANTERNS,
  EXPANDED_AREA_SHRUBS,
  getExpandedBenchReturnPosition,
} from './expandedAreaPropLayout';
import {
  createMossCushionGeometry,
  createOrganicGrassClusterGeometry,
  createOrganicMushroomGeometry,
  createOrganicShrubGeometry,
  createRiverSteppingStoneGeometry,
  createShrubAccentClusterGeometry,
  createWildflowerSprayGeometry,
} from '../organicGeometries';
import {
  createMushroomCapMaterial,
  resolveVegetationStyle,
  sharedCanopyMaterial,
  sharedLeafBladeMaterial,
  sharedMossMaterial,
  sharedPetalMaterial,
} from '../vegetationMaterials';
import { rockKindForArea } from '../rockGeometries';
import {
  groundHash2,
  groundScatterDrawCount,
  scatterGroundPoints,
} from '../groundScatter';
import { RockInstances } from '../props/RockInstances';
import {
  SlattedBenchModel,
  TeacupModel,
  TeapotModel,
  type BenchFooting,
} from '../props/ObjectAuditModels';
import {
  buildSlattedBenchSpec,
  footingForGroundRelY,
  localToWorldXZ,
} from '../props/objectAuditSpecs';
import {
  createBirdhousePerchGeometry,
  createChamferedFencePostGeometry,
  createCottageBirdhouseBodyGeometry,
  createCottageBirdhouseRoofGeometry,
  createFlaredTerracottaPotGeometry,
  createLanternCageAssemblyGeometry,
  createLanternPedestalGeometry,
} from '../props/detailGeometries';


function seededRand(seedStart: number) {
  let seed = seedStart;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function getAreaSeedOffset(areaId: AreaId): number {
  switch (areaId) {
    case 'memory-forest':
      return 1031;
    case 'evening-field':
      return 2053;
    case 'star-garden':
      return 3079;
    case 'greenhouse':
      return 4099;
    case 'treehouse':
      return 5113;
    case 'secret-grove':
      return 6143;
    case 'sunlit-glade':
      return 7177;
    case 'whispering-brook':
      return 8209;
    default:
      return 9001;
  }
}

export function ExpandedAreasDecorations({ areaId }: { areaId: AreaId }) {
  const capabilities = useMemo(() => getGraphicsCapabilities(), []);
  const highQuality = useGameStore((state) => state.highQuality);
  const grassRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const mushroomRef = useRef<THREE.InstancedMesh>(null);
  const flowerRef = useRef<THREE.InstancedMesh>(null);
  const mossRef = useRef<THREE.InstancedMesh>(null);
  // Low-End-LOD/Schatten (Perf-Pass 4, Paket C): Diese Layer hatten
  // bisher keine Tier-Stufe — Blumen-Spray detail 1 (704 Dreiecke ×
  // 48 Instanzen + Schatten), Busch detail 2/leafCount 40 plus
  // Akzentcluster, Felsen detail 3. High bleibt unverändert.
  const lowTier = capabilities.deviceTier === 'low';
  const lanternGlowTimerRef = useRef(1);


  const benches = useMemo(
    () => EXPANDED_AREA_BENCHES.filter((b) => b.areaId === areaId),
    [areaId],
  );
  const birdhouses = useMemo(
    () => EXPANDED_AREA_BIRDHOUSES.filter((b) => b.areaId === areaId),
    [areaId],
  );
  const lanterns = useMemo(
    () => EXPANDED_AREA_LANTERNS.filter((l) => l.areaId === areaId),
    [areaId],
  );
  const shrubs = useMemo(
    () => EXPANDED_AREA_SHRUBS.filter((s) => s.areaId === areaId),
    [areaId],
  );
  const fences = useMemo(
    () => EXPANDED_AREA_FENCES.filter((f) => f.areaId === areaId),
    [areaId],
  );

  // Skip outdoor instanced meadow grass/rocks inside the conservatory glasshouse
  const outdoor = areaId !== 'greenhouse';
  const worldStyle = getWorldPropStyle(areaId);

  // Paket D: zwei Formvarianten (vorher eine einzige Geometrie für
  // alle 210 Büschel jeder Außenwelt), Seed je Welt verschieden.
  const grassGeos = useMemo(
    () => [
      createOrganicGrassClusterGeometry(5, getAreaSeedOffset(areaId) / 97),
      createOrganicGrassClusterGeometry(6, getAreaSeedOffset(areaId) / 61 + 4.7),
    ],
    [areaId],
  );
  const mushroomGeo = useMemo(() => createOrganicMushroomGeometry(), []);
  const flowerGeo = useMemo(
    () => createWildflowerSprayGeometry(1, lowTier ? 0 : 1),
    [lowTier],
  );
  // Reconcile: Geminis zweckgebautes Mooskissen + Blüten-Akzentcluster
  // (Verwendungsstellen/Dispose erwarten shrubBloomGeo) kombiniert mit
  // der dichteren Belaubung meines Passes (leafCount 40). Die generische
  // Pebble-Geometrie meines Passes entfällt zugunsten des Mooskissens.
  const mossGeo = useMemo(() => createMossCushionGeometry(9), []);
  const shrubGeo = useMemo(
    () =>
      createOrganicShrubGeometry(7, lowTier ? 1 : 2, {
        leafCount: lowTier ? 20 : 40,
      }),
    [lowTier],
  );
  const shrubBloomGeo = useMemo(
    () => createShrubAccentClusterGeometry(11, lowTier ? 4 : 11),
    [lowTier],
  );
  // Paket B: drei unterschiedliche Trittstein-Modelle statt A/B-Wechsel.
  const brookStepGeos = useMemo(
    () => [5, 11, 23].map((seed) => createRiverSteppingStoneGeometry(seed)),
    [],
  );

  const grassMat = sharedLeafBladeMaterial(areaId, '#f2efe8');
  const mushroomMat = useMemo(
    () =>
      createMushroomCapMaterial({
        color: '#f2efe8',
        areaId,
        vertexColors: false,
        glow: resolveVegetationStyle(areaId).magicGlow * 0.7,
      }),
    [areaId],
  );
  const flowerMat = sharedPetalMaterial(areaId, '#f2efe8');
  const mossMat = sharedMossMaterial(areaId, '#f2efe8');

  const sharedPropResources = useMemo(() => {
    const lanternPedestalGeo = createLanternPedestalGeometry(0.12, 0.175, 0.15);
    const lanternPostGeo = new THREE.CylinderGeometry(0.044, 0.062, 1.04, 10);
    const lanternCollarGeo = new THREE.TorusGeometry(0.072, 0.015, 6, 12);
    const lanternGlassGeo = new THREE.CylinderGeometry(0.095, 0.075, 0.23, 10);
    const lanternCageGeo = createLanternCageAssemblyGeometry(0.095, 0.23);
    const lanternStoneMat = createPropMaterial(worldStyle.stoneSurface, {
      color: worldStyle.stoneColor,
      roughness: 0.9,
      weathering: worldStyle.weathering,
      cylinderM: { radius: 0.15, height: 0.16 },
    });
    const lanternWoodMat = createPropMaterial(worldStyle.woodSurface, {
      color: worldStyle.woodColor,
      roughness: 0.84,
      weathering: worldStyle.weathering,
      cylinderM: { radius: 0.055, height: 1.04 },
    });
    const lanternIronMat = createPropMaterial(worldStyle.metalSurface, {
      color: worldStyle.metalColor,
      roughness: 0.42,
      sizeM: [0.3, 0.3],
    });
    const lanternGlassMat = createPropMaterial('lantern-glass', {
      color: '#ffd9a0',
      emissive: worldStyle.lanternEmissive,
      emissiveIntensity: 0.85,
      glowKind: 'lantern-glass',
      roughness: 0.18,
    });

    const bhPostGeo = new THREE.CylinderGeometry(0.042, 0.054, 1.3, 10);
    const bhBodyGeo = createCottageBirdhouseBodyGeometry();
    const bhRoofGeo = createCottageBirdhouseRoofGeometry();
    const bhHoleGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.02, 12);
    const bhHoleRimGeo = new THREE.TorusGeometry(0.036, 0.008, 6, 14);
    const bhPerchGeo = createBirdhousePerchGeometry();
    const bhPostMat = createPropMaterial('wood-weathered', {
      color: '#6e4e38',
      roughness: 0.88,
      cylinderM: { radius: 0.05, height: 1.3 },
    });
    const bhRoofMat = createPropMaterial('shingle', {
      color: '#65432e',
      roughness: 0.85,
      sizeM: [0.5, 0.4],
    });
    const bhHoleMat = createPropMaterial('earth', { color: '#211914', roughness: 0.97, sizeM: [0.12, 0.12] });

    const fencePostGeo = createChamferedFencePostGeometry(0.062, 0.74);
    const fenceTopRailGeo = new THREE.BoxGeometry(1.68, 0.06, 0.055);
    const fenceLowRailGeo = new THREE.BoxGeometry(1.68, 0.055, 0.05);
    const fencePostMat = createPropMaterial('wood-weathered', {
      color: '#6c4f39',
      roughness: 0.88,
      weathering: worldStyle.weathering,
      sizeM: [1.68, 0.12],
    });
    const fenceTopRailMat = createPropMaterial('wood-weathered', {
      color: '#7d5d43',
      roughness: 0.88,
      weathering: worldStyle.weathering,
      sizeM: [1.68, 0.12],
    });
    const fenceLowRailMat = createPropMaterial('wood-weathered', {
      color: '#75563e',
      roughness: 0.88,
      weathering: worldStyle.weathering,
      sizeM: [1.68, 0.12],
    });

    const greenhousePotGeo = createFlaredTerracottaPotGeometry(0.122, 0.084, 0.2);

    return {
      lanternPedestalGeo,
      lanternPostGeo,
      lanternCollarGeo,
      lanternGlassGeo,
      lanternCageGeo,
      lanternStoneMat,
      lanternWoodMat,
      lanternIronMat,
      lanternGlassMat,
      bhPostGeo,
      bhBodyGeo,
      bhRoofGeo,
      bhHoleGeo,
      bhHoleRimGeo,
      bhPerchGeo,
      bhPostMat,
      bhRoofMat,
      bhHoleMat,
      fencePostGeo,
      fenceTopRailGeo,
      fenceLowRailGeo,
      fencePostMat,
      fenceTopRailMat,
      fenceLowRailMat,
      greenhousePotGeo,
    };
  }, [worldStyle]);

  // Paket D: Dichtefeld-Scatter (groundScatter) statt gleichmäßiger
  // Scheibenverteilung mit Farb-Zyklus. Das frühere
  // `r = minR + rand() * span` überdichtete zudem die Mitte (~1/r),
  // und alle Büschel teilten sich eine einzige Geometrie.
  const grassSpots = useMemo(() => {
    if (!outdoor) return [];
    const palette =
      areaId === 'star-garden'
        ? ['#4d6f67', '#5a8278', '#68938b', '#42635c']
        : areaId === 'evening-field'
          ? ['#67874b', '#799959', '#8aa564', '#5d7a44']
          : areaId === 'memory-forest'
            ? ['#4f7a45', '#5d8a4e', '#6b9757', '#466e3e']
            : areaId === 'secret-grove'
              ? ['#4e8a5c', '#5c9a68', '#6cab74', '#457a50']
              : areaId === 'whispering-brook'
                ? ['#55854f', '#64955a', '#73a464', '#4b7847']
                : ['#5f8d49', '#6e9c54', '#7ea95f', '#558242'];
    const targetCount = areaId === 'treehouse' ? 140 : 210;
    return scatterGroundPoints({
      seed: getAreaSeedOffset(areaId) + 17,
      count: targetCount,
      minRadius: areaId === 'treehouse' ? 4.4 : 2.6,
      maxRadius: areaId === 'star-garden' ? 21.7 : 26.3,
      densityScaleMeters: 5.7,
      densityFloor: 0.13,
      densityPower: 1.7,
      variantCount: 2,
      paletteSize: palette.length,
      scaleMin: 0.66,
      scaleMax: 1.58,
      accept: (x, z) => {
        if (areaId === 'whispering-brook') {
          if (
            getWhisperingBrookChannelMetrics(x, z).distFromCenter < 1.85 ||
            getWhisperingBrookSteppingStoneMetrics(x, z).distToPath < 0.72 ||
            Math.hypot(
              x - WHISPERING_BROOK_WATERFALL_POOL.x,
              z - WHISPERING_BROOK_WATERFALL_POOL.z,
            ) < 3.2
          ) {
            return false;
          }
        }
        if (areaId === 'secret-grove') {
          if (
            Math.hypot(
              x - SECRET_GROVE_SPRING_CENTER.x,
              z - SECRET_GROVE_SPRING_CENTER.z,
            ) < 2.4
          ) {
            return false;
          }
        }
        if (areaId === 'sunlit-glade') {
          if (
            Math.abs(x - SUNLIT_GLADE_OVERLOOK_CENTER.x) < 2.8 &&
            Math.abs(z - SUNLIT_GLADE_OVERLOOK_CENTER.z) < 2.8
          ) {
            return false;
          }
        }
        return true;
      },
    }).map((pt) => ({
      x: pt.x,
      y: getAreaHeight(areaId, pt.x, pt.z) - 0.02,
      z: pt.z,
      scale: pt.scale,
      squash: pt.squash,
      tiltX: pt.tiltX,
      tiltZ: pt.tiltZ,
      rotY: pt.rotY,
      variant: pt.variant,
      color: palette[pt.colorIndex],
    }));
  }, [areaId, outdoor]);

  const grassBuckets = useMemo(
    () => [
      grassSpots.filter((g) => g.variant === 0),
      grassSpots.filter((g) => g.variant === 1),
    ],
    [grassSpots],
  );

  const mushroomSpots = useMemo(() => {
    if (!outdoor) return [];
    const rand = seededRand(getAreaSeedOffset(areaId) + 91);
    const items: Array<{ x: number; y: number; z: number; scale: number; color: string }> = [];
    const capColors =
      areaId === 'star-garden' || areaId === 'secret-grove'
        ? ['#83c8e6', '#a7d7ef', '#e2b98a']
        : ['#d97b62', '#e4b777', '#d89b6e'];

    for (let i = 0; i < 24; i++) {
      const angle = rand() * Math.PI * 2;
      const r = (areaId === 'treehouse' ? 4.8 : 4.2) + rand() * 14.5;
      const cx = Math.cos(angle) * r;
      const cz = Math.sin(angle) * r;
      if (
        areaId === 'whispering-brook' &&
        (getWhisperingBrookChannelMetrics(cx, cz).distFromCenter < 2.0 ||
          getWhisperingBrookSteppingStoneMetrics(cx, cz).distToPath < 0.75 ||
          Math.hypot(
            cx - WHISPERING_BROOK_WATERFALL_POOL.x,
            cz - WHISPERING_BROOK_WATERFALL_POOL.z,
          ) < 3.3)
      ) {
        continue;
      }
      const col = capColors[i % capColors.length];
      items.push({
        x: cx,
        y: getAreaHeight(areaId, cx, cz) - 0.01,
        z: cz,
        scale: 0.8 + rand() * 0.55,
        color: col,
      });
      items.push({
        x: cx + 0.14,
        y: getAreaHeight(areaId, cx + 0.14, cz + 0.09) - 0.01,
        z: cz + 0.09,
        scale: 0.62 + rand() * 0.35,
        color: col,
      });
    }
    return items;
  }, [areaId, outdoor]);

  // Paket D: kein Felsring mehr. Vorher standen die 16 Felsen als
  // fast regelmäßiges 16-Eck (`ang = i/16 * 2π ± 0,15`) um die
  // Lichtung; jetzt Dichtefeld-Scatter mit Mindestabstand.
  const rockSpots = useMemo(() => {
    if (!outdoor) return [];
    const palette = ['#9aa294', '#8b968a', '#a8a294', '#7e8d7c', '#96908a'];
    return scatterGroundPoints({
      seed: getAreaSeedOffset(areaId) + 173,
      count: 16,
      minRadius: 6.4,
      maxRadius: 22.3,
      densityScaleMeters: 9.3,
      densityFloor: 0.35,
      densityPower: 1.1,
      paletteSize: palette.length,
      scaleMin: 0.68,
      scaleMax: 1.62,
      minDistance: 2.4,
      accept: (x, z) => {
        if (
          areaId === 'sunlit-glade' &&
          Math.abs(x - SUNLIT_GLADE_OVERLOOK_CENTER.x) < 3.2 &&
          Math.abs(z - SUNLIT_GLADE_OVERLOOK_CENTER.z) < 3.2
        ) {
          return false;
        }
        // Rocks previously had no brook exclusion (unlike grass/flowers):
        // one boulder sat in the carved channel bank at (-9.4, -4.84).
        if (
          areaId === 'whispering-brook' &&
          (getWhisperingBrookChannelMetrics(x, z).distFromCenter < 2.0 ||
            getWhisperingBrookSteppingStoneMetrics(x, z).distToPath < 0.88 ||
            Math.hypot(
              x - WHISPERING_BROOK_WATERFALL_POOL.x,
              z - WHISPERING_BROOK_WATERFALL_POOL.z,
            ) < 3.4)
        ) {
          return false;
        }
        return true;
      },
    }).map((pt) => ({
      x: pt.x,
      y: getAreaHeight(areaId, pt.x, pt.z) + 0.03,
      z: pt.z,
      scale: pt.scale,
      rotY: pt.rotY,
      color: palette[pt.colorIndex],
    }));
  }, [areaId, outdoor]);

  // Paket D: Blüten-Kolonien aus kleinskaligem Dichtefeld statt
  // exakt 12 Cluster × 4 Pflanzen im 1,1-m-Quadrat; Farbe je
  // Kolonie-Zelle per Hash statt Cluster-Nummer-Zyklus.
  const flowerSpots = useMemo(() => {
    if (!outdoor) return [];
    const palette =
      areaId === 'star-garden'
        ? ['#a7d5f2', '#c8b8f5', '#f5e4b8']
        : areaId === 'evening-field'
          ? ['#bfa6e6', '#e6b2c6', '#f7d58b']
          : ['#f7df8d', '#f4c0d0', '#f2efe8', '#bfd8f8'];
    return scatterGroundPoints({
      seed: getAreaSeedOffset(areaId) + 211,
      count: 48,
      minRadius: areaId === 'treehouse' ? 4.8 : 3.2,
      maxRadius: 20.3,
      densityScaleMeters: 3.1,
      densityFloor: 0.04,
      densityPower: 2.3,
      scaleMin: 0.74,
      scaleMax: 1.46,
      accept: (x, z) => {
        if (
          areaId === 'whispering-brook' &&
          (getWhisperingBrookChannelMetrics(x, z).distFromCenter < 1.9 ||
            getWhisperingBrookSteppingStoneMetrics(x, z).distToPath < 0.72 ||
            Math.hypot(
              x - WHISPERING_BROOK_WATERFALL_POOL.x,
              z - WHISPERING_BROOK_WATERFALL_POOL.z,
            ) < 3.2)
        ) {
          return false;
        }
        return true;
      },
    }).map((pt) => ({
      x: pt.x,
      y: getAreaHeight(areaId, pt.x, pt.z) - 0.015,
      z: pt.z,
      scale: pt.scale,
      squash: pt.squash,
      rotY: pt.rotY,
      color:
        palette[
          Math.min(
            palette.length - 1,
            Math.floor(
              groundHash2(Math.floor(pt.x / 2.4), Math.floor(pt.z / 2.4), 0x5d21) *
                palette.length,
            ),
          )
        ],
    }));
  }, [areaId, outdoor]);

  const mossSpots = useMemo(() => {
    if (!outdoor) return [];
    const palette = ['#5c844a', '#6c9253', '#527a42', '#779c5a'];
    return scatterGroundPoints({
      seed: getAreaSeedOffset(areaId) + 331,
      count: 28,
      minRadius: 4.5,
      maxRadius: 21.7,
      densityScaleMeters: 6.9,
      densityFloor: 0.16,
      densityPower: 1.6,
      paletteSize: palette.length,
      scaleMin: 0.85,
      scaleMax: 2.25,
      minDistance: 0.9,
      accept: (x, z) => {
        if (
          areaId === 'sunlit-glade' &&
          Math.abs(x - SUNLIT_GLADE_OVERLOOK_CENTER.x) < 3.0 &&
          Math.abs(z - SUNLIT_GLADE_OVERLOOK_CENTER.z) < 3.0
        ) {
          return false;
        }
        // Moss cushions previously had no water exclusion either: several
        // sat submerged in the brook channel / waterfall pool (terrain
        // -0.46, below the -0.18 water surface).
        if (
          areaId === 'whispering-brook' &&
          (getWhisperingBrookChannelMetrics(x, z).distFromCenter < 1.9 ||
            getWhisperingBrookSteppingStoneMetrics(x, z).distToPath < 0.8 ||
            Math.hypot(
              x - WHISPERING_BROOK_WATERFALL_POOL.x,
              z - WHISPERING_BROOK_WATERFALL_POOL.z,
            ) < 3.3)
        ) {
          return false;
        }
        if (
          areaId === 'secret-grove' &&
          Math.hypot(
            x - SECRET_GROVE_SPRING_CENTER.x,
            z - SECRET_GROVE_SPRING_CENTER.z,
          ) < 2.4
        ) {
          return false;
        }
        if (areaId === 'star-garden' && Math.hypot(x, z) < 2.6) {
          return false;
        }
        if (areaId === 'treehouse' && Math.hypot(x, z) < 4.4) {
          return false;
        }
        return true;
      },
    }).map((pt) => ({
      x: pt.x,
      y: getAreaHeight(areaId, pt.x, pt.z) - 0.04,
      z: pt.z,
      scale: pt.scale,
      squash: pt.squash,
      rotY: pt.rotY,
      color: palette[pt.colorIndex],
    }));
  }, [areaId, outdoor]);

  // Feines Bodendetail für die Außenwelten: kleine Kiesel in der
  // Gesteinsart der Welt, teilweise eingebettet. Bisher hatte nur
  // die erste Wiese eine Kies-/Erdflecken-Ebene; die anderen
  // Welten endeten zwischen Grasbüscheln auf glatter Texturfläche.
  // Sperrzonen wie bei den Moos-Kissen (Wasser/Quelle/Becken).
  const pebbleSpots = useMemo(() => {
    if (!outdoor) return [];
    const palette = ['#b8b2a2', '#a3a894', '#c4bba6', '#969e90'];
    return scatterGroundPoints({
      seed: getAreaSeedOffset(areaId) + 449,
      count: 110,
      minRadius: 2.2,
      maxRadius: 24.7,
      densityScaleMeters: 7.9,
      densityFloor: 0.22,
      densityPower: 1.35,
      paletteSize: palette.length,
      scaleMin: 0.55,
      scaleMax: 1.85,
      minDistance: 0.5,
      accept: (x, z) => {
        if (
          areaId === 'whispering-brook' &&
          (getWhisperingBrookChannelMetrics(x, z).distFromCenter < 1.9 ||
            getWhisperingBrookSteppingStoneMetrics(x, z).distToPath < 0.8 ||
            Math.hypot(
              x - WHISPERING_BROOK_WATERFALL_POOL.x,
              z - WHISPERING_BROOK_WATERFALL_POOL.z,
            ) < 3.3)
        ) {
          return false;
        }
        if (
          areaId === 'secret-grove' &&
          Math.hypot(
            x - SECRET_GROVE_SPRING_CENTER.x,
            z - SECRET_GROVE_SPRING_CENTER.z,
          ) < 2.4
        ) {
          return false;
        }
        if (areaId === 'star-garden' && Math.hypot(x, z) < 2.6) {
          return false;
        }
        if (areaId === 'treehouse' && Math.hypot(x, z) < 4.4) {
          return false;
        }
        return true;
      },
    }).map((pt) => ({
      x: pt.x,
      y: getAreaHeight(areaId, pt.x, pt.z) - 0.008,
      z: pt.z,
      rotX: pt.tiltX * 1.4,
      rotY: pt.rotY,
      rotZ: pt.tiltZ * 1.4,
      scaleX: pt.scale,
      scaleY: pt.scale * 0.78,
      scaleZ: pt.scale * pt.squash,
      color: palette[pt.colorIndex],
    }));
  }, [areaId, outdoor]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    grassBuckets.forEach((bucket, bucketIdx) => {
      const mesh = grassRefs.current[bucketIdx];
      if (!mesh) return;
      bucket.forEach((g, idx) => {
        dummy.position.set(g.x, g.y, g.z);
        dummy.rotation.set(g.tiltX, g.rotY, g.tiltZ);
        dummy.scale.set(g.scale, g.scale * 1.08, g.scale * g.squash);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        color.set(g.color);
        mesh.setColorAt(idx, color);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      // Hash-Sortierung: Kürzung dünnt räumlich gleichmäßig aus.
      mesh.count = groundScatterDrawCount(
        bucket.length,
        capabilities.deviceTier === 'low'
          ? 0.32
          : highQuality && !capabilities.isMobile
            ? 1
            : 0.65,
      );
    });
  }, [grassBuckets, capabilities.isMobile, capabilities.deviceTier, highQuality]);

  useEffect(() => {
    const mesh = mushroomRef.current;
    if (!mesh || mushroomSpots.length === 0) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    mushroomSpots.forEach((m, idx) => {
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set(
        (groundHash2(m.x, m.z, 0x71f3) - 0.5) * 0.09,
        groundHash2(m.x, m.z, 0x2c8d) * Math.PI * 2,
        (groundHash2(m.x, m.z, 0x49a1) - 0.5) * 0.09,
      );
      dummy.scale.setScalar(m.scale);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      color.set(m.color);
      mesh.setColorAt(idx, color);
    });
    // Low-Dichte: Pilze 252 Dreiecke × ~48 Instanzen halbieren
    // (Spot-Reihenfolge zufällig → gleichmäßige Ausdünnung).
    if (lowTier) mesh.count = Math.ceil(mushroomSpots.length * 0.5);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [mushroomSpots, lowTier]);

  useEffect(() => {
    const mesh = flowerRef.current;
    if (!mesh || flowerSpots.length === 0) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    flowerSpots.forEach((f, idx) => {
      dummy.position.set(f.x, f.y, f.z);
      dummy.rotation.set(0, f.rotY, 0);
      dummy.scale.set(f.scale, f.scale, f.scale * f.squash);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      color.set(f.color);
      mesh.setColorAt(idx, color);
    });
    if (lowTier) mesh.count = Math.ceil(flowerSpots.length * 0.5);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [flowerSpots, lowTier]);

  useEffect(() => {
    const mesh = mossRef.current;
    if (!mesh || mossSpots.length === 0) return;
    const dummy = new THREE.Object3D();
    const color = new THREE.Color();
    mossSpots.forEach((m, idx) => {
      dummy.position.set(m.x, m.y, m.z);
      dummy.rotation.set(0, m.rotY, 0);
      dummy.scale.set(m.scale, m.scale * 0.85, m.scale * 0.9 * m.squash);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      color.set(m.color);
      mesh.setColorAt(idx, color);
    });
    if (lowTier) mesh.count = Math.ceil(mossSpots.length * 0.6);
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [mossSpots, lowTier]);

  useEffect(() => {
    return () => {
      grassGeos.forEach((geo) => geo.dispose());
      mushroomGeo.dispose();
      flowerGeo.dispose();
      mossGeo.dispose();
      shrubGeo.dispose();
      shrubBloomGeo.dispose();
      brookStepGeos.forEach((geo) => geo.dispose());
      mushroomMat.dispose();
      Object.values(sharedPropResources).forEach((res) => res.dispose());
    };
  }, [
    grassGeos,
    mushroomGeo,
    flowerGeo,
    mossGeo,
    shrubGeo,
    shrubBloomGeo,
    brookStepGeos,
    grassMat,
    mushroomMat,
    flowerMat,
    mossMat,
    sharedPropResources,
  ]);

  // Laternen-Glühen ändert sich über Minuten (Tageszyklus), nicht
  // pro Frame: 10-Hz-Drosselung + getLanternGlowFactor (per Test
  // exakt gleich zum lanternGlowFactor der Vollauflösung) statt
  // resolveAtmosphereFrame in jedem Frame (Perf-Pass 4, Paket C).
  useFrame((_, rawDelta) => {
    lanternGlowTimerRef.current += Math.min(rawDelta, 0.1);
    if (lanternGlowTimerRef.current < 0.1) return;
    lanternGlowTimerRef.current = 0;
    const elapsed = getAtmosphereElapsedSec();
    const { rawTimeOfDay } = getEffectiveAtmosphereModes(
      useGameStore.getState(),
      elapsed,
    );
    const glow = Math.max(
      0.28,
      getLanternGlowFactor(rawTimeOfDay, elapsed, areaId),
    );
    sharedPropResources.lanternGlassMat.emissiveIntensity =
      lanternEmissiveIntensity(glow);
  });

  if (areaId === 'first-meadow') return null;

  return (
    <group>
      {/* Grasbüschel in zwei Formvarianten (Paket D) */}
      {grassBuckets.map(
        (bucket, bucketIdx) =>
          bucket.length > 0 && (
            <instancedMesh
              key={`grass-variant-${bucketIdx}`}
              name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
                grassRefs.current[bucketIdx] = el;
              }}
              args={[grassGeos[bucketIdx], grassMat, bucket.length]}
              receiveShadow
            />
          ),
      )}

      {/* Instanced Woodland Mushrooms */}
      {mushroomSpots.length > 0 && (
        <instancedMesh
          ref={mushroomRef} name={STATIC_BATCH_ROOT_NAME}
          args={[mushroomGeo, mushroomMat, mushroomSpots.length]}
          castShadow={!lowTier}
        />
      )}

      {/* Paket B: Fels-Varianten je Gesteinsart der Welt statt eines
          Modells für alle 16 Instanzen; ungleichmäßige Skalierung und
          leichte Neigung je Platzierung, Fuß eingebettet. */}
      <RockInstances
        placements={rockSpots.map((r) => ({
          x: r.x, y: r.y, z: r.z,
          rotX: (groundHash2(r.x, r.z, 0x13d9) - 0.5) * 0.15,
          rotY: r.rotY,
          rotZ: (groundHash2(r.x, r.z, 0x6b47) - 0.5) * 0.17,
          scaleX: r.scale * (0.98 + groundHash2(r.x, r.z, 0x31e5) * 0.3),
          scaleY: r.scale * (0.64 + groundHash2(r.x, r.z, 0x57c1) * 0.26),
          scaleZ: r.scale * (0.9 + groundHash2(r.x, r.z, 0x79a3) * 0.24),
          color: r.color,
        }))}
        kind={rockKindForArea(areaId)}
        radius={0.34}
        seedBase={getAreaSeedOffset(areaId) / 100}
        variantCount={lowTier ? 3 : 5}
        detail={lowTier ? 2 : 3}
      />

      {/* Kies-Bodendetail in der Gesteinsart der Welt */}
      <RockInstances
        placements={
          lowTier
            ? pebbleSpots.slice(0, Math.ceil(pebbleSpots.length * 0.55))
            : pebbleSpots
        }
        kind={rockKindForArea(areaId)}
        radius={0.085}
        seedBase={getAreaSeedOffset(areaId) / 100 + 4.49}
        variantCount={lowTier ? 2 : 4}
        detail={1}
        form="pebble"
        wet={areaId === 'whispering-brook' || areaId === 'secret-grove'}
        castShadow={false}
      />

      {/* Instanced Clustered Wildflower Colonies */}
      {flowerSpots.length > 0 && (
        <instancedMesh
          ref={flowerRef} name={STATIC_BATCH_ROOT_NAME}
          args={[flowerGeo, flowerMat, flowerSpots.length]}
          castShadow={!lowTier}
        />
      )}

      {/* Instanced Soft Ground Moss Cushions */}
      {mossSpots.length > 0 && (
        <instancedMesh
          ref={mossRef} name={STATIC_BATCH_ROOT_NAME}
          args={[mossGeo, mossMat, mossSpots.length]}
          receiveShadow
        />
      )}

      {/* Sculpted Organic Flowering Shrubs */}
      {shrubs.map((sh) => {
        const y = getAreaHeight(areaId, sh.x, sh.z) - 0.03;
        return (
          <group
            key={sh.id}
            position={[sh.x, y, sh.z]}
            rotation={[0, sh.rotY, 0]}
            scale={sh.scale}
          >
            <mesh
              geometry={shrubGeo}
              material={sharedCanopyMaterial(areaId, sh.tint, {
                windAmplitude: 0.015,
                windHeightMin: 0.05,
                windHeightMax: 0.85,
              })}
              castShadow
              receiveShadow
            />
            <mesh
              geometry={shrubBloomGeo}
              material={sharedPetalMaterial(areaId, '#f6dce4')}
              scale={0.92}
              castShadow={!lowTier}
            />
          </group>
        );
      })}

      {/* Garden Lantern Posts */}
      {lanterns.map((lan) => {
        const y = getAreaHeight(areaId, lan.x, lan.z) - 0.02;
        // Sockel-Verlängerung: Am Hang (z. B. Bachufer) schwebte die
        // Sockelunterkante über dem tieferen Gelände. Der Steinring
        // reicht bis unter die tiefste Geländehöhe am Fuß.
        const minGroundRelY = Math.min(
          ...[0, 1, 2, 3].map((i) => {
            const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
            return (
              getAreaHeight(
                areaId,
                lan.x + Math.cos(a) * 0.16,
                lan.z + Math.sin(a) * 0.16,
              ) - y
            );
          }),
        );
        const plinth = footingForGroundRelY(minGroundRelY, 0.06);
        return (
          <group key={lan.id} position={[lan.x, y, lan.z]}>
            {plinth.height > 0.05 && (
              <mesh
                position={[0, plinth.bottomY + plinth.height / 2, 0]}
                castShadow
                receiveShadow
              >
                <cylinderGeometry args={[0.17, 0.2, plinth.height, 12]} />
                <PropMaterial surface="stone" color="#7d8478" roughness={0.94} sizeM={[1.6, 1.6]} />
              </mesh>
            )}
            <mesh
              position={[0, 0, 0]}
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
              position={[0, 1.15, 0]}
              rotation={[Math.PI / 2, 0, 0]}
              geometry={sharedPropResources.lanternCollarGeo}
              material={sharedPropResources.lanternIronMat}
            />
            <mesh
              position={[0, 1.27, 0]}
              geometry={sharedPropResources.lanternGlassGeo}
              material={sharedPropResources.lanternGlassMat}
            />
            <mesh
              position={[0, 1.155, 0]}
              geometry={sharedPropResources.lanternCageGeo}
              material={sharedPropResources.lanternIronMat}
              castShadow
            />
          </group>
        );
      })}

      {/* Birdhouses on Timber Posts */}
      {birdhouses.map((bh) => {
        const y = getAreaHeight(areaId, bh.x, bh.z) - 0.02;
        return (
          <group key={bh.id} position={[bh.x, y, bh.z]} rotation={[0, bh.rotY, 0]}>
            <mesh
              position={[0, 0.65, 0]}
              geometry={sharedPropResources.bhPostGeo}
              material={sharedPropResources.bhPostMat}
              castShadow
              receiveShadow
            />
            <mesh
              position={[0, 1.4, 0]}
              geometry={sharedPropResources.bhBodyGeo}
              castShadow
              receiveShadow
            >
              <PropMaterial surface="ceramic" color={bh.tint} roughness={0.76} sizeM={[0.4, 0.4]} />
            </mesh>
            <mesh
              position={[0, 1.4, 0]}
              geometry={sharedPropResources.bhRoofGeo}
              material={sharedPropResources.bhRoofMat}
              castShadow
              receiveShadow
            />
            <mesh
              position={[0, 1.41, 0.118]}
              rotation={[Math.PI / 2, 0, 0]}
              geometry={sharedPropResources.bhHoleGeo}
              material={sharedPropResources.bhHoleMat}
            />
            <mesh
              position={[0, 1.41, 0.123]}
              geometry={sharedPropResources.bhHoleRimGeo}
              material={sharedPropResources.bhRoofMat}
            />
            <mesh
              position={[0, 1.33, 0.12]}
              geometry={sharedPropResources.bhPerchGeo}
              material={sharedPropResources.bhPostMat}
              castShadow
            />
          </group>
        );
      })}

      {/* Cozy Benches & Tea Side-Tables */}
      {benches.map((b) => {
        const y = getAreaHeight(areaId, b.x, b.z) - 0.02;
        const sideTableX = b.x + Math.cos(b.rotY) * 1.12;
        const sideTableZ = b.z - Math.sin(b.rotY) * 1.12;
        const tableY = getAreaHeight(areaId, sideTableX, sideTableZ) - 0.02;
        // Steinpads unter den Beinen: Die Bank steht waagerecht auf
        // der Mittelhöhe, am Hang (Flüsterbach/Sonnenlichtung)
        // schwebte ein Bein bis 14 cm. Pads reichen ins Gelände.
        const benchFootings: BenchFooting[] = buildSlattedBenchSpec({
          length: 1.4,
          depth: 0.44,
          seatTopY: SEAT_SURFACE_Y.expandedBench,
          withBackrest: true,
        }).legFootprints.map(([lx, lz]) => {
          const w = localToWorldXZ(b.x, b.z, b.rotY, lx, lz);
          const groundRelY = getAreaHeight(areaId, w.x, w.z) - y;
          const footing = footingForGroundRelY(groundRelY);
          return { x: lx, z: lz, bottomY: footing.bottomY, height: footing.height };
        });
        return (
          <group key={b.id}>
            <group
              position={[b.x, y, b.z]}
              rotation={[0, b.rotY, 0]}
              onClick={(e) => {
                if (e.delta > 6) return;
                e.stopPropagation();
                useGameStore.getState().sitOnTarget({
                  label: b.label,
                  seatX: b.x,
                  seatY: y + getSitRootYForSurface(SEAT_SURFACE_Y.expandedBench),
                  seatZ: b.z,
                  seatYaw: b.rotY,
                  returnX: getExpandedBenchReturnPosition(b).x,
                  returnZ: getExpandedBenchReturnPosition(b).z,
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
              {/* Lattenbank statt Massivplatten: Die Alt-Rückenlehne
                  schwebte ohne Pfosten über den Armlehnen, Sitz/Lehne
                  waren je eine Platte. Sitzhöhe unverändert
                  (SEAT_SURFACE_Y.expandedBench). */}
              <SlattedBenchModel
                length={1.4}
                depth={0.44}
                seatTopY={SEAT_SURFACE_Y.expandedBench}
                withBackrest
                woodColor={b.woodColor}
                footings={benchFootings}
              />
            </group>

            {b.hasTeaTable && (
              <group position={[sideTableX, tableY, sideTableZ]}>
                <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
                  <cylinderGeometry args={[0.09, 0.15, 0.56, 12]} />
                  <PropMaterial surface="wood-oak" color="#674931" roughness={0.86} sizeM={[1.1, 1.1]} />
                </mesh>
                <mesh position={[0, 0.57, 0]} castShadow receiveShadow>
                  <cylinderGeometry args={[0.38, 0.36, 0.055, 18]} />
                  <PropMaterial surface="wood-oak" color={b.woodColor} roughness={0.8} sizeM={[1.1, 1.1]} />
                </mesh>
                <group position={[0.06, 0.598, -0.02]} rotation={[0, -0.6, 0]}>
                  <TeapotModel color="#f5efe3" scale={0.92} />
                </group>
                <group position={[-0.14, 0.598, 0.1]}>
                  <TeacupModel color="#f3ede0" />
                </group>
              </group>
            )}
          </group>
        );
      })}

      {/* Split-Rail Trailhead Fences */}
      {fences.map((f) => {
        const y = getAreaHeight(areaId, f.x, f.z) - 0.02;
        return (
          <group key={f.id} position={[f.x, y, f.z]} rotation={[0, f.rotY, 0]}>
            <mesh
              position={[-0.75, 0.34, 0]}
              geometry={sharedPropResources.fencePostGeo}
              material={sharedPropResources.fencePostMat}
              castShadow
              receiveShadow
            />
            <mesh
              position={[0.75, 0.34, 0]}
              geometry={sharedPropResources.fencePostGeo}
              material={sharedPropResources.fencePostMat}
              castShadow
              receiveShadow
            />
            <mesh
              position={[0, 0.52, 0]}
              geometry={sharedPropResources.fenceTopRailGeo}
              material={sharedPropResources.fenceTopRailMat}
              castShadow
              receiveShadow
            />
            <mesh
              position={[0, 0.28, 0]}
              geometry={sharedPropResources.fenceLowRailGeo}
              material={sharedPropResources.fenceLowRailMat}
              castShadow
              receiveShadow
            />
          </group>
        );
      })}

      {/* Area-Specific Fairy Light Strings anchored cleanly to post/beam geometry */}
      {areaId === 'treehouse' && (
        <>
          <FairyLightString
            start={[
              -TREEHOUSE_CORNER_POST_OFFSET,
              TREEHOUSE_DECK_HEIGHT + 2.05,
              TREEHOUSE_CORNER_POST_OFFSET,
            ]}
            end={[
              TREEHOUSE_CORNER_POST_OFFSET,
              TREEHOUSE_DECK_HEIGHT + 2.05,
              TREEHOUSE_CORNER_POST_OFFSET,
            ]}
            sag={0.26}
            bulbCount={12}
          />
          <FairyLightString
            start={[
              TREEHOUSE_CORNER_POST_OFFSET,
              TREEHOUSE_DECK_HEIGHT + 2.05,
              TREEHOUSE_CORNER_POST_OFFSET,
            ]}
            end={[
              TREEHOUSE_CORNER_POST_OFFSET,
              TREEHOUSE_DECK_HEIGHT + 2.05,
              -TREEHOUSE_CORNER_POST_OFFSET,
            ]}
            sag={0.26}
            bulbCount={12}
          />
          <FairyLightString
            start={[
              -TREEHOUSE_CORNER_POST_OFFSET,
              TREEHOUSE_DECK_HEIGHT + 2.05,
              TREEHOUSE_CORNER_POST_OFFSET,
            ]}
            end={[
              -TREEHOUSE_CORNER_POST_OFFSET,
              TREEHOUSE_DECK_HEIGHT + 2.05,
              -0.55,
            ]}
            sag={0.18}
            bulbCount={8}
          />
        </>
      )}

      {areaId === 'evening-field' && (
        <FairyLightString
          start={[
            -1.72,
            getAreaHeight('evening-field', 0, -3.8) - 0.04 + 2.34,
            -3.69,
          ]}
          end={[
            1.72,
            getAreaHeight('evening-field', 0, -3.8) - 0.04 + 2.34,
            -3.69,
          ]}
          sag={0.22}
          bulbCount={10}
        />
      )}

      {areaId === 'sunlit-glade' && (
        <>
          <FairyLightString
            start={[
              SUNLIT_GLADE_OVERLOOK_CENTER.x - 1.82,
              SUNLIT_GLADE_OVERLOOK_HEIGHT + 1.32,
              SUNLIT_GLADE_OVERLOOK_CENTER.z - 1.9,
            ]}
            end={[
              SUNLIT_GLADE_OVERLOOK_CENTER.x + 1.82,
              SUNLIT_GLADE_OVERLOOK_HEIGHT + 1.32,
              SUNLIT_GLADE_OVERLOOK_CENTER.z - 1.9,
            ]}
            sag={0.24}
            bulbCount={10}
          />
          <FairyLightString
            start={[
              SUNLIT_GLADE_OVERLOOK_CENTER.x + 1.9,
              SUNLIT_GLADE_OVERLOOK_HEIGHT + 1.32,
              SUNLIT_GLADE_OVERLOOK_CENTER.z - 1.82,
            ]}
            end={[
              SUNLIT_GLADE_OVERLOOK_CENTER.x + 1.9,
              SUNLIT_GLADE_OVERLOOK_HEIGHT + 1.32,
              SUNLIT_GLADE_OVERLOOK_CENTER.z + 1.82,
            ]}
            sag={0.24}
            bulbCount={10}
          />
        </>
      )}

      {areaId === 'whispering-brook' && (
        <>
          {[-WHISPERING_BROOK_BRIDGE_HALF_W, WHISPERING_BROOK_BRIDGE_HALF_W].map(
            (sideZ, sIdx) => {
              const startPt = getWhisperingBrookBridgeWorldPoint(-2.85, sideZ);
              const endPt = getWhisperingBrookBridgeWorldPoint(2.85, sideZ);
              return (
                <FairyLightString
                  key={`brook-bridge-lights-${sIdx}`}
                  start={[
                    startPt.x,
                    getWhisperingBrookBridgeDeckY(-2.85) + 1.28,
                    startPt.z,
                  ]}
                  end={[
                    endPt.x,
                    getWhisperingBrookBridgeDeckY(2.85) + 1.28,
                    endPt.z,
                  ]}
                  sag={0.22}
                  bulbCount={11}
                />
              );
            },
          )}
          {/* Grounded flat-topped river stepping stones across the west bend */}
          {WHISPERING_BROOK_STEPPING_STONES.map((stone, idx) => (
            <group key={stone.id}>
              <mesh
                geometry={brookStepGeos[idx % brookStepGeos.length]}
                position={[stone.x, stone.topY, stone.z]}
                rotation={[0, stone.rotY, 0]}
                scale={[stone.topRadius, stone.slabDepth, stone.topRadius]}
                receiveShadow
                castShadow
              >
                <PropMaterial surface="stone" color={
                    idx % 3 === 0
                      ? '#969d94'
                      : idx % 3 === 1
                        ? '#8b9289'
                        : '#9aa097'
                  } roughness={0.86} vertexColors sizeM={[1.6, 1.6]} />
              </mesh>
              {(idx === 0 || idx === WHISPERING_BROOK_STEPPING_STONES.length - 1) && (
                <mesh
                  geometry={mossGeo}
                  material={sharedMossMaterial('whispering-brook', '#689658')}
                  position={[
                    stone.x + (idx === 0 ? -0.34 : 0.34),
                    stone.terrainY - 0.015,
                    stone.z + (idx === 0 ? -0.22 : 0.22),
                  ]}
                  rotation={[0, stone.rotY + 0.6, 0]}
                  scale={[0.92, 0.85, 0.78]}
                  receiveShadow
                />
              )}
            </group>
          ))}
        </>
      )}

      {/* Interior Conservatory Potting Table & Sculpted Flared Herb Pots inside Greenhouse */}
      {areaId === 'greenhouse' && (
        <group position={[0, 0, -5.8]}>
          {/* Framed Tabletop */}
          <mesh position={[0, 0.815, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.64, 0.05, 0.68]} />
            <PropMaterial surface="wood-oak" color="#886142" roughness={0.78} sizeM={[1.2, 1.2]} />
          </mesh>
          {/* Side & Front Apron Rails */}
          <mesh position={[0, 0.745, 0]} castShadow receiveShadow>
            <boxGeometry args={[1.52, 0.09, 0.56]} />
            <PropMaterial surface="wood-oak" color="#6e4d34" roughness={0.85} sizeM={[1.2, 1.2]} />
          </mesh>
          {/* Lower Slatted Storage Shelf */}
          {[-0.17, 0, 0.17].map((sz, sIdx) => (
            <mesh key={`gh-shelf-${sIdx}`} position={[0, 0.24, sz]} castShadow receiveShadow>
              <boxGeometry args={[1.48, 0.028, 0.11]} />
              <PropMaterial surface="wood-oak" color="#785439" roughness={0.86} sizeM={[1.0, 0.4]} />
            </mesh>
          ))}
          {/* 4 Tapered Timber Legs */}
          {[
            [-0.72, -0.25],
            [0.72, -0.25],
            [-0.72, 0.25],
            [0.72, 0.25],
          ].map(([lx, lz], lIdx) => (
            <mesh key={`gh-leg-${lIdx}`} position={[lx, 0.395, lz]} castShadow receiveShadow>
              <cylinderGeometry args={[0.036, 0.028, 0.79, 8]} />
              <PropMaterial surface="wood-oak" color="#684931" roughness={0.86} cylinderM={{ radius: 0.034, height: 0.79 }} />
            </mesh>
          ))}
          {[-0.45, 0, 0.45].map((px, idx) => (
            <group key={`gh-herb-${idx}`} position={[px, 0.84, 0]}>
              <mesh
                position={[0, 0, 0]}
                geometry={sharedPropResources.greenhousePotGeo}
                castShadow
                receiveShadow
              >
                <PropMaterial surface="terracotta" color="#bc7352" roughness={0.8} sizeM={[0.55, 0.55]} />
              </mesh>
              <mesh
                position={[0, 0.17, 0]}
                geometry={shrubGeo}
                material={sharedCanopyMaterial('greenhouse', idx === 1 ? '#87b86f' : '#64a25e', {
                  windAmplitude: 0.008,
                  windHeightMin: 0.05,
                  windHeightMax: 0.5,
                })}
                scale={0.28}
                castShadow
              />
            </group>
          ))}
        </group>
      )}
    </group>
  );
}
