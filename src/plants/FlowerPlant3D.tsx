import { memo, useEffect, useMemo, useRef } from 'react';
import { StaticBatch } from '../world/StaticBatch';
import { STATIC_BATCH_ROOT_NAME } from '../world/staticBatch';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { getGrowthStage, getPlantMoistureRatio } from '../growth/growthEngine';
import { useGameStore } from '../state/useGameStore';
import type { PlantInstanceRecord } from '../storage/saveSchema';
import { getFlowerGeometryBank } from './flowerGeometries';
import { getPlantSpecies, type PlantMorphology } from './plantCatalog';
import { getAtmosphereElapsedSec } from '../world/atmosphereCatalog';
import { getProceduralTextureSet } from '../world/proceduralTextures';
import { resolveWindForStoreState } from '../world/windSystem';
import { plantSwayFromWind, sampleWindField } from '../ecosystem/windField';
import {
  refreshSharedFoliageUniforms,
  softenBrightColor,
} from '../world/foliageMaterial';
import { getSoftGlowHaloTexture } from '../world/organicGeometries';
import {
  createLeafBladeMaterial,
  createPetalMaterial,
} from '../world/vegetationMaterials';

const LEAF_NORMAL_SCALE = new THREE.Vector2(0.32, 0.32);
const SOIL_NORMAL_SCALE = new THREE.Vector2(0.55, 0.55);

interface FlowerPlant3DProps {
  plant: PlantInstanceRecord;
}

const DAISY_PETAL_ANGLES = Array.from({ length: 14 }, (_, i) => (i / 14) * Math.PI * 2);
const TULIP_OUTER_ANGLES = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
const TULIP_INNER_ANGLES = [
  Math.PI / 3,
  Math.PI,
  (Math.PI * 5) / 3,
];
const FORGET_CLUSTER_OFFSETS: Array<[number, number, number, number]> = [
  [0, 0.03, 0, 1.0],
  [-0.045, 0.01, 0.035, 0.85],
  [0.048, 0.012, 0.025, 0.9],
  [0.01, 0.008, -0.048, 0.82],
];
const FORGET_PETALS = [0, 1, 2, 3, 4].map((i) => (i / 5) * Math.PI * 2);
const PEONY_OUTER_ANGLES = Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2);
const PEONY_MID_ANGLES = Array.from(
  { length: 6 },
  (_, i) => (i / 6) * Math.PI * 2 + 0.28,
);
const PEONY_INNER_ANGLES = Array.from(
  { length: 4 },
  (_, i) => (i / 4) * Math.PI * 2 + 0.55,
);
const STARLILY_OUTER_ANGLES = [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3];
const STARLILY_INNER_ANGLES = [Math.PI / 3, Math.PI, (Math.PI * 5) / 3];
const HERBAL_FINGER_SPECS: Array<[number, number]> = [
  [0, 1.0],
  [0.42, 0.88],
  [-0.42, 0.88],
  [0.84, 0.68],
  [-0.84, 0.68],
  [1.22, 0.45],
  [-1.22, 0.45],
];
const HERBAL_TIER_ANGLES = [0, 2.09, 4.19];

function HerbalLeafFan({
  color,
  scale = 1,
  tilt = 0.22,
}: {
  color: string;
  scale?: number;
  tilt?: number;
}) {
  const bank = useMemo(() => getFlowerGeometryBank(), []);
  const leafMaterial = useMemo(
    () =>
      createLeafBladeMaterial({
        color,
        vertexColors: false,
        roughness: 0.68,
        shader: {
          windAmplitude: 0.01,
          windHeightMin: 0,
          windHeightMax: 0.18,
          flutterAmplitude: 0.005,
          translucency: 0.48,
        },
      }),
    [color],
  );

  useEffect(() => {
    return () => {
      leafMaterial.dispose();
    };
  }, [leafMaterial]);

  return (
    <group scale={scale} rotation={[tilt, 0, 0]}>
      {HERBAL_FINGER_SPECS.map(([ang, lenScale], idx) => (
        <mesh
          key={idx}
          geometry={bank.herbalLeaflet}
          material={leafMaterial}
          rotation={[0, ang, 0]}
          scale={[lenScale * 0.9, lenScale, lenScale]}
          castShadow
          receiveShadow
        />
      ))}
    </group>
  );
}

function BlossomHead({
  morphology,
  petalColor,
  secondaryColor,
  glowIntensity,
  openAmount,
}: {
  morphology: PlantMorphology;
  petalColor: string;
  secondaryColor: string;
  glowIntensity: number;
  openAmount: number;
}) {
  const bank = useMemo(() => getFlowerGeometryBank(), []);
  const foliageTex = useMemo(() => getProceduralTextureSet('foliage', 1, 1), []);

  const sharedMats = useMemo(
    () => ({
      daisyPetalMat: createPetalMaterial({
        color: petalColor, glow: glowIntensity, roughness: 0.46,
      }),
      tulipOuterMat: createPetalMaterial({
        color: petalColor, glow: glowIntensity, roughness: 0.4,
      }),
      tulipInnerMat: createPetalMaterial({
        color: secondaryColor, glow: glowIntensity * 0.8, roughness: 0.38,
      }),
      simplePetalMat: createPetalMaterial({
        color: petalColor, glow: glowIntensity, roughness: 0.44,
      }),
      simpleSecondaryMat: createPetalMaterial({
        color: secondaryColor, glow: glowIntensity * 0.95, roughness: 0.42,
      }),
      herbalBudMat: createLeafBladeMaterial({
        color: petalColor,
        vertexColors: false,
        roughness: 0.62,
        shader: {
          windAmplitude: 0.007,
          windHeightMin: -0.05,
          windHeightMax: 0.12,
          flutterAmplitude: 0.003,
          translucency: 0.35,
        },
      }),
    }),
    [glowIntensity, petalColor, secondaryColor],
  );

  useEffect(() => {
    return () => {
      Object.values(sharedMats).forEach((m) => m.dispose());
    };
  }, [sharedMats]);

  if (morphology === 'daisy') {
    const petalScale = THREE.MathUtils.lerp(0.25, 1.0, openAmount);
    const petalTilt = THREE.MathUtils.lerp(0.85, 0.1, openAmount);
    return (
      <group>
        <mesh geometry={bank.daisyCenter} castShadow>
          <meshStandardMaterial
            color={secondaryColor}
            normalMap={foliageTex.normalMap}
            normalScale={LEAF_NORMAL_SCALE}
            roughness={0.64}
          />
        </mesh>
        {DAISY_PETAL_ANGLES.map((angle, idx) => (
          <group
            key={idx}
            rotation={[0, angle, 0]}
            scale={[petalScale, petalScale, petalScale]}
          >
            <mesh
              geometry={bank.daisyPetal}
              material={sharedMats.daisyPetalMat}
              position={[0, idx % 2 === 0 ? 0.002 : -0.004, 0.03]}
              rotation={[-petalTilt, 0, 0]}
                          />
          </group>
        ))}
      </group>
    );
  }

  if (morphology === 'tulip') {
    const outerSpread = THREE.MathUtils.lerp(0.18, 0.42, openAmount);
    const innerSpread = THREE.MathUtils.lerp(0.06, 0.24, openAmount);
    return (
      <group>
        {TULIP_OUTER_ANGLES.map((angle, idx) => (
          <group key={`outer-${idx}`} rotation={[0, angle, 0]}>
            <mesh
              geometry={bank.tulipPetal}
              material={sharedMats.tulipOuterMat}
              position={[0, 0, 0.025]}
              rotation={[outerSpread, 0, 0]}
                          />
          </group>
        ))}
        {TULIP_INNER_ANGLES.map((angle, idx) => (
          <group key={`inner-${idx}`} rotation={[0, angle, 0]}>
            <mesh
              geometry={bank.tulipPetal}
              material={sharedMats.tulipInnerMat}
              position={[0, 0.008, 0.018]}
              rotation={[innerSpread, 0, 0]}
              scale={[0.92, 0.94, 0.92]}
                          />
          </group>
        ))}
      </group>
    );
  }

  if (morphology === 'cluster') {
    const bloomScale = THREE.MathUtils.lerp(0.35, 1.0, openAmount);
    return (
      <group scale={bloomScale}>
        {FORGET_CLUSTER_OFFSETS.map(([ox, oy, oz, s], cIdx) => (
          <group key={cIdx} position={[ox, oy, oz]} scale={s} rotation={[0.12 * cIdx, cIdx * 0.9, 0]}>
            <mesh position={[0, 0.002, 0]} material={sharedMats.simpleSecondaryMat}>
              <cylinderGeometry args={[0.011, 0.007, 0.009, 7]} />
            </mesh>
            {FORGET_PETALS.map((angle, pIdx) => (
              <mesh
                key={pIdx}
                geometry={bank.forgetPetal}
                material={sharedMats.simplePetalMat}
                position={[Math.sin(angle) * 0.008, 0, Math.cos(angle) * 0.008]}
                rotation={[-0.18, angle, 0]}
                              />
            ))}
          </group>
        ))}
      </group>
    );
  }

  if (morphology === 'bell') {
    const bellScale = THREE.MathUtils.lerp(0.45, 1.0, openAmount);
    const bells: Array<[number, number, number, number, number]> = [
      [0.015, -0.025, 0, 0.14, 1.0],
      [-0.028, 0.012, 0.032, -0.22, 0.82],
      [-0.042, 0.04, -0.026, 0.25, 0.68],
    ];
    return (
      <group scale={bellScale}>
        {bells.map(([bx, by, bz, tiltZ, s], idx) => (
          <group key={idx} position={[bx, by, bz]} rotation={[0.12, idx * 1.1, tiltZ]} scale={s}>
            <mesh geometry={bank.bellCup} castShadow>
              <meshStandardMaterial
                color={petalColor}
                roughness={0.38}
                side={THREE.DoubleSide}
                emissive={petalColor}
                emissiveIntensity={glowIntensity}
              />
            </mesh>
            <mesh position={[0, -0.034, 0]}>
              <coneGeometry args={[0.012, 0.022, 6]} />
              <meshStandardMaterial
                color={secondaryColor}
                roughness={0.35}
                emissive={secondaryColor}
                emissiveIntensity={glowIntensity * 0.9}
              />
            </mesh>
          </group>
        ))}
      </group>
    );
  }

  if (morphology === 'starlily') {
    const outerSpread = THREE.MathUtils.lerp(0.55, 0.08, openAmount);
    const innerSpread = THREE.MathUtils.lerp(0.75, 0.24, openAmount);
    return (
      <group>
        <mesh position={[0, 0.02, 0]}>
          <cylinderGeometry args={[0.018, 0.01, 0.02, 7]} />
          <meshStandardMaterial
            color={secondaryColor}
            roughness={0.34}
            emissive={secondaryColor}
            emissiveIntensity={Math.max(0.15, glowIntensity * 1.1)}
          />
        </mesh>
        {STARLILY_OUTER_ANGLES.map((angle, idx) => (
          <group key={`slo-${idx}`} rotation={[0, angle, 0]}>
            <mesh
              geometry={bank.starLilyPetal}
              material={sharedMats.simplePetalMat}
              position={[0, 0.004, 0.016]}
              rotation={[-outerSpread, 0, 0]}
                          />
          </group>
        ))}
        {STARLILY_INNER_ANGLES.map((angle, idx) => (
          <group key={`sli-${idx}`} rotation={[0, angle, 0]}>
            <mesh
              geometry={bank.starLilyPetal}
              material={sharedMats.simpleSecondaryMat}
              position={[0, 0.012, 0.012]}
              rotation={[-innerSpread, 0, 0]}
              scale={[0.86, 0.9, 0.86]}
                          />
          </group>
        ))}
      </group>
    );
  }

  if (morphology === 'herbal') {
    const colaScale = THREE.MathUtils.lerp(0.45, 1.0, openAmount);
    return (
      <group scale={colaScale}>
        {/* Main resinous central cola */}
        <mesh
          geometry={bank.herbalBud}
          material={sharedMats.herbalBudMat}
          position={[0, 0.025, 0]}
          castShadow
        />
        {/* Upper crown bud */}
        <mesh
          geometry={bank.herbalBud}
          material={sharedMats.herbalBudMat}
          position={[0, 0.088, 0]}
          scale={[0.72, 0.78, 0.72]}
          castShadow
        />
        {/* Surrounding lateral flower buds & pistils */}
        {HERBAL_TIER_ANGLES.map((angle, idx) => (
          <group key={idx} rotation={[0, angle, 0]}>
            <mesh
              geometry={bank.herbalBud}
              material={sharedMats.herbalBudMat}
              position={[0.036, -0.008 + idx * 0.014, 0]}
              rotation={[0, 0, -0.32]}
              scale={[0.62, 0.68, 0.62]}
              castShadow
            />
            <mesh
              material={sharedMats.simpleSecondaryMat}
              position={[0.048, 0.045 + idx * 0.01, 0.012]}
              rotation={[0.25, angle, -0.4]}
            >
              <cylinderGeometry args={[0.002, 0.004, 0.028, 5]} />
            </mesh>
          </group>
        ))}
        {/* Sugar leaf collar beneath the cola */}
        {HERBAL_TIER_ANGLES.map((angle, idx) => (
          <group key={`sugar-${idx}`} rotation={[0, angle + 0.5, 0]} position={[0, -0.025, 0]}>
            <HerbalLeafFan color={secondaryColor} scale={0.52} tilt={0.35} />
          </group>
        ))}
      </group>
    );
  }

  // Peony multi-layered rosette
  const outerTilt = THREE.MathUtils.lerp(0.35, 0.92, openAmount);
  const midTilt = THREE.MathUtils.lerp(0.18, 0.56, openAmount);
  const innerTilt = THREE.MathUtils.lerp(0.05, 0.26, openAmount);
  return (
    <group>
      {PEONY_OUTER_ANGLES.map((angle, idx) => (
        <group key={`po-${idx}`} rotation={[0, angle, 0]}>
          <mesh
            geometry={bank.peonyPetal}
            material={sharedMats.simplePetalMat}
            position={[0, 0, 0.022]}
            rotation={[outerTilt, 0, 0]}
                      />
        </group>
      ))}
      {PEONY_MID_ANGLES.map((angle, idx) => (
        <group key={`pm-${idx}`} rotation={[0, angle, 0]}>
          <mesh
            geometry={bank.peonyPetal}
            material={sharedMats.simpleSecondaryMat}
            position={[0, 0.01, 0.015]}
            rotation={[midTilt, 0, 0]}
            scale={[0.84, 0.88, 0.84]}
                      />
        </group>
      ))}
      {PEONY_INNER_ANGLES.map((angle, idx) => (
        <group key={`pi-${idx}`} rotation={[0, angle, 0]}>
          <mesh
            geometry={bank.peonyPetal}
            material={sharedMats.simplePetalMat}
            position={[0, 0.018, 0.01]}
            rotation={[innerTilt, 0, 0]}
            scale={[0.66, 0.72, 0.66]}
                      />
        </group>
      ))}
    </group>
  );
}

export const FlowerPlant3D = memo(function FlowerPlant3D({ plant }: FlowerPlant3DProps) {
  const bank = useMemo(() => getFlowerGeometryBank(), []);
  const foliageTex = useMemo(() => getProceduralTextureSet('foliage', 1, 1), []);
  const soilTex = useMemo(() => getProceduralTextureSet('earth', 1, 1), []);
  const species = getPlantSpecies(plant.speciesId);
  const selectedPlantId = useGameStore((state) => state.selectedPlantId);
  const breedingSourcePlantId = useGameStore(
    (state) => state.breedingSourcePlantId,
  );
  const activeTool = useGameStore((state) => state.activeTool);
  const selectPlant = useGameStore((state) => state.selectPlant);
  const waterPlant = useGameStore((state) => state.waterPlant);
  const completeCrossbreed = useGameStore((state) => state.completeCrossbreed);
  const cancelCrossbreed = useGameStore((state) => state.cancelCrossbreed);
  const setActionFeedback = useGameStore((state) => state.setActionFeedback);
  const focusCameraOnPoint = useGameStore((state) => state.focusCameraOnPoint);

  const swayGroupRef = useRef<THREE.Group>(null);
  const stemGroupRef = useRef<THREE.Group>(null);
  const smoothScaleRef = useRef(0.35);

  const isSelected = selectedPlantId === plant.id;
  const isBreedingSource = breedingSourcePlantId === plant.id;
  const moistureRatio = getPlantMoistureRatio(plant);
  const stage = getGrowthStage(plant.growthProgress);
  const progress = plant.growthProgress;
  const isEligiblePartner =
    breedingSourcePlantId !== null &&
    breedingSourcePlantId !== plant.id &&
    stage === 'bloom';

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

  const windPhase = plant.position[0] * 0.85 + plant.position[2] * 0.65;

  // Compute smooth normalized growth metrics across stages
  const sproutFactor = THREE.MathUtils.smoothstep(progress, 0.08, 0.52);
  const stemHeightScale = THREE.MathUtils.lerp(0.28, 1.0, THREE.MathUtils.smoothstep(progress, 0.16, 0.9));
  const budFactor = THREE.MathUtils.smoothstep(progress, 0.48, 0.86);
  const bloomFactor = THREE.MathUtils.smoothstep(progress, 0.82, 1.0);

  const magicHaloRef = useRef<THREE.Group>(null);
  const blossomGroupRef = useRef<THREE.Group>(null);
  const detailBloomRef = useRef<THREE.Group>(null);
  const lodBloomRef = useRef<THREE.Group>(null);
  const isLodHiddenRef = useRef(false);
  const isBell = species?.morphology === 'bell';
  const isHerbal = species?.morphology === 'herbal';
  const isTall =
    species?.morphology === 'tulip' ||
    species?.morphology === 'peony' ||
    species?.morphology === 'starlily' ||
    isHerbal;
  const stemGeometry = isBell
    ? bank.bellStem
    : isTall
      ? bank.tallStem
      : bank.mainStem;
  const stemTipPosition: [number, number, number] = isBell
    ? [0.115, 0.45, 0]
    : isTall
      ? [0.013, 0.5, 0]
      : [0.017, 0.42, 0];

  // Stängel-/Blattmaterialien mit Transluzenz und leichter
  // Farbvariation je Pflanze (deterministisch aus der ID), statt
  // identischem Grün an jeder Pflanze.
  const plantMaterials = useMemo(() => {
    let hash = 2166136261;
    for (let i = 0; i < plant.id.length; i++) {
      hash ^= plant.id.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const jitter = ((hash >>> 8) % 100) / 100 - 0.5;
    const makeLeafMat = (base: string, lightness: number) => {
      const color = new THREE.Color(base);
      color.offsetHSL(jitter * 0.02, 0, lightness + jitter * 0.03);
      return createLeafBladeMaterial({
        color: `#${color.getHexString()}`,
        vertexColors: false,
        roughness: 0.7,
        shader: {
          windAmplitude: 0.009,
          windHeightMin: 0,
          windHeightMax: 0.2,
          flutterAmplitude: 0.005,
          translucency: 0.5,
          hueVariation: 0.35,
        },
      });
    };
    const stemMat = createLeafBladeMaterial({
      color: '#588c46',
      vertexColors: false,
      roughness: 0.72,
      shader: {
        windAmplitude: 0.006,
        windHeightMin: 0.05,
        windHeightMax: 0.5,
        flutterAmplitude: 0.002,
        translucency: 0.28,
      },
    });
    return {
      stemMat,
      leafMatA: makeLeafMat('#5f944b', 0),
      leafMatB: makeLeafMat('#679e51', 0.015),
      leafMatC: makeLeafMat('#70a757', 0.03),
      sepalMat: makeLeafMat('#578843', -0.02),
    };
  }, [plant.id]);

  useEffect(() => {
    return () => {
      Object.values(plantMaterials).forEach((mat) => mat.dispose());
    };
  }, [plantMaterials]);

  useFrame(({ camera, clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    const t = clock.getElapsedTime();
    refreshSharedFoliageUniforms(useGameStore.getState(), t);

    const dx = camera.position.x - plant.position[0];
    const dz = camera.position.z - plant.position[2];
    const distSq = dx * dx + dz * dz;

    if (detailBloomRef.current && lodBloomRef.current) {
      if (!isLodHiddenRef.current && distSq > 210.25) {
        isLodHiddenRef.current = true;
        detailBloomRef.current.visible = false;
        lodBloomRef.current.visible = true;
      } else if (isLodHiddenRef.current && distSq <= 182.25) {
        isLodHiddenRef.current = false;
        detailBloomRef.current.visible = true;
        lodBloomRef.current.visible = false;
      }
    }

    if (stemGroupRef.current) {
      const targetScale =
        (plant.traits.scaleMultiplier || 1) * (isSelected ? 1.07 : 1.0);
      smoothScaleRef.current = THREE.MathUtils.damp(
        smoothScaleRef.current,
        targetScale,
        7,
        delta,
      );
      stemGroupRef.current.scale.setScalar(smoothScaleRef.current);
    }

    if (distSq > 361) {
      return;
    }

    if (swayGroupRef.current) {
      // Räumliches Windfeld: Böenfronten wandern über die Fläche, jede
      // Pflanze schwingt mit ortsabhängiger Phase statt synchron.
      const wind = resolveWindForStoreState(
        useGameStore.getState(),
        getAtmosphereElapsedSec(),
      );
      const localWind = sampleWindField(
        wind,
        plant.position[0],
        plant.position[2],
        t,
      );
      const sway = plantSwayFromWind(localWind, t, 0.65, stemHeightScale);
      swayGroupRef.current.rotation.z = sway.tiltZ;
      swayGroupRef.current.rotation.x = sway.tiltX;
      swayGroupRef.current.rotation.y = sway.twistY;
    }

    if (blossomGroupRef.current && !isLodHiddenRef.current) {
      // Natural flexible stem tip lag: flower blossom sways with delayed elasticity
      const headLag = 0.042 * bloomFactor;
      blossomGroupRef.current.rotation.z =
        Math.sin(t * 1.55 + windPhase + 0.32) * headLag;
      blossomGroupRef.current.rotation.x =
        Math.cos(t * 1.18 + windPhase + 0.42) * (headLag * 0.85);
    }

    if (magicHaloRef.current && !isLodHiddenRef.current) {
      magicHaloRef.current.rotation.y = t * 0.8 + windPhase;
      magicHaloRef.current.position.y = Math.sin(t * 1.9 + windPhase) * 0.018;
    }
  });

  if (!species) return null;

  // Helle Blütenfarben auf warmes Off-White deckeln, damit sie im
  // Sonnenlicht nicht ausbrennen (nur Anzeige, Save bleibt gleich).
  const petalColor = softenBrightColor(
    plant.traits.petalColor || species.defaultTraits.petalColor,
  );
  const secondaryColor = softenBrightColor(
    plant.traits.secondaryColor ||
      species.defaultTraits.secondaryColor ||
      '#f6d46b',
  );
  const glowIntensity = plant.traits.glowIntensity ?? 0;

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();

    if (breedingSourcePlantId) {
      if (breedingSourcePlantId === plant.id) {
        cancelCrossbreed();
        return;
      }
      if (stage !== 'bloom') {
        setActionFeedback(
          'Diese Blume blüht noch nicht – tippe eine offene Blüte an',
        );
        return;
      }
      completeCrossbreed(plant.id);
      return;
    }

    if (activeTool === 'water') {
      waterPlant(plant.id);
      return;
    }

    selectPlant(plant.id);
    if (activeTool === 'explore') {
      focusCameraOnPoint(
        [plant.position[0], plant.position[1] + 0.35, plant.position[2]],
        [1.9, 1.35, 2.3],
      );
    }
  };

  return (
    <group
      position={plant.position}
      rotation={[0, plant.rotationY, 0]}
      onClick={handleClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      <StaticBatch
        batchKey={`${plant.id}|${plant.speciesId}|${stage}|${Math.round(progress / 0.02)}|${Math.round(moistureRatio / 0.1)}|${isSelected}|${isBreedingSource}|${isEligiblePartner}`}
      >
      {/* Subtle selection / breeding partner ring on ground */}
      {(isSelected || isBreedingSource || isEligiblePartner) && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.018, 0]}>
          <ringGeometry args={[0.21, 0.255, 28]} />
          <meshStandardMaterial
            color={
              isBreedingSource
                ? '#f4b8ce'
                : isEligiblePartner
                  ? '#bfe8bf'
                  : '#f5e6a8'
            }
            emissive={
              isBreedingSource
                ? '#f4b8ce'
                : isEligiblePartner
                  ? '#bfe8bf'
                  : '#f5e6a8'
            }
            emissiveIntensity={isEligiblePartner ? 0.45 : 0.35}
            roughness={0.5}
          />
        </mesh>
      )}

      {/* Soil Mound (gradually darkens and gains sheen with moisture level) */}
      <mesh geometry={bank.soilMound} receiveShadow castShadow>
        <meshStandardMaterial
          vertexColors
          color={
            moistureRatio > 0.88
              ? '#36291e'
              : moistureRatio > 0.5
                ? '#4c3b2c'
                : moistureRatio > 0.22
                  ? '#645240'
                  : '#7f6c56'
          }
          map={soilTex.map}
          normalMap={soilTex.normalMap}
          normalScale={SOIL_NORMAL_SCALE}
          roughnessMap={soilTex.roughnessMap}
          aoMap={soilTex.aoMap}
          aoMapIntensity={0.45}
          roughness={THREE.MathUtils.lerp(0.95, 0.48, moistureRatio) / 0.92}
          metalness={0.0}
        />
      </mesh>

      {/* Wet glistening soil sheen when freshly watered */}
      {moistureRatio > 0.35 && (
        <mesh position={[0, 0.021, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.045, 0.145, 16]} />
          <meshBasicMaterial
            color="#a8cfc2"
            transparent
            opacity={Math.min(0.24, moistureRatio * 0.28)}
            depthWrite={false}
          />
        </mesh>
      )}

      <group ref={stemGroupRef} name={STATIC_BATCH_ROOT_NAME}>
        <group ref={swayGroupRef} name={STATIC_BATCH_ROOT_NAME}>
          {/* Stage 1: Seed Pod & Emerging Tip */}
          {stage === 'seed' && (
            <group position={[0, 0.032, 0]}>
              <mesh
                geometry={bank.seedPod}
                position={[0, 0.012, 0]}
                rotation={[0.4, 0.7, 0.25]}
                castShadow
              >
                <meshStandardMaterial
                  vertexColors
                  color="#8c6745"
                  map={soilTex.map}
                  normalMap={soilTex.normalMap}
                  normalScale={SOIL_NORMAL_SCALE}
                  roughnessMap={soilTex.roughnessMap}
                  aoMap={soilTex.aoMap}
                  aoMapIntensity={0.5}
                  roughness={0.96}
                />
              </mesh>
              <mesh
                geometry={bank.sproutShoot}
                position={[0, 0.005, 0]}
                scale={0.45 + progress * 3.5}
                castShadow
              >
                <meshStandardMaterial
                  color="#8ec267"
                  normalMap={foliageTex.normalMap}
                  normalScale={LEAF_NORMAL_SCALE}
                  roughnessMap={foliageTex.roughnessMap}
                  aoMap={foliageTex.aoMap}
                  aoMapIntensity={0.4}
                  roughness={0.96}
                />
              </mesh>
            </group>
          )}

          {/* Stage 2+: Curved Stem + Unfurling Leaves */}
          {stage !== 'seed' && (
            <group scale={[1, stemHeightScale, 1]}>
              <mesh
                geometry={stemGeometry}
                material={plantMaterials.stemMat}
                castShadow
                receiveShadow
              />

              {isHerbal ? (
                <>
                  {/* Lower palmate fan leaf tier */}
                  {HERBAL_TIER_ANGLES.map((ang, idx) => (
                    <group
                      key={`hf-low-${idx}`}
                      position={[0, 0.12 + idx * 0.015, 0]}
                      rotation={[0, ang, 0]}
                    >
                      <HerbalLeafFan
                        color={species.id === 'lavender-haze' ? '#4f7a53' : '#538f48'}
                        scale={0.62 + sproutFactor * 0.48}
                        tilt={0.28}
                      />
                    </group>
                  ))}
                  {/* Upper lush palmate fan leaf tier */}
                  {sproutFactor > 0.35 &&
                    HERBAL_TIER_ANGLES.map((ang, idx) => (
                      <group
                        key={`hf-mid-${idx}`}
                        position={[0.008, 0.29 + idx * 0.018, 0]}
                        rotation={[0, ang + 0.95, 0]}
                      >
                        <HerbalLeafFan
                          color={species.id === 'golden-resin-herb' ? '#67a86b' : '#619d54'}
                          scale={0.5 + sproutFactor * 0.45}
                          tilt={0.2}
                        />
                      </group>
                    ))}
                </>
              ) : (
                <>
                  {/* Basal Leaves */}
                  <mesh
                    geometry={bank.leafBroad}
                    material={plantMaterials.leafMatA}
                    position={[0, 0.06, 0]}
                    rotation={[0.25, 0.35, 0]}
                    scale={0.55 + sproutFactor * 0.45}
                    castShadow
                    receiveShadow
                  />
                  <mesh
                    geometry={bank.leafBroad}
                    material={plantMaterials.leafMatB}
                    position={[0, 0.07, 0]}
                    rotation={[0.25, Math.PI + 0.55, 0]}
                    scale={0.5 + sproutFactor * 0.45}
                    castShadow
                    receiveShadow
                  />

                  {/* Mid-stem tender leaf */}
                  {sproutFactor > 0.4 && (
                    <mesh
                      geometry={bank.leafSmall}
                      material={plantMaterials.leafMatC}
                      position={[0.01, 0.21, 0]}
                      rotation={[0.3, -1.2, 0]}
                      scale={sproutFactor}
                      castShadow
                    />
                  )}
                </>
              )}

              {/* Fresh morning dewdrop when sufficiently moist */}
              {moistureRatio >= 0.35 && (
                <mesh
                  geometry={bank.dewdrop}
                  position={[0.02, 0.14, 0.06]}
                >
                  <meshPhysicalMaterial
                    color="#dff5ff"
                    roughness={0.05}
                    clearcoat={1}
                    transparent
                    opacity={0.85}
                  />
                </mesh>
              )}
            </group>
          )}

          {/* Stage 3: Closed/Swelling Flower Bud */}
          {stage === 'bud' && (
            <group
              position={[
                stemTipPosition[0] * 1,
                stemTipPosition[1] * stemHeightScale,
                stemTipPosition[2],
              ]}
              scale={0.55 + budFactor * 0.45}
            >
              <mesh geometry={bank.budCap} castShadow>
                <meshStandardMaterial
                  color={petalColor}
                  normalMap={foliageTex.normalMap}
                  normalScale={LEAF_NORMAL_SCALE}
                  roughnessMap={foliageTex.roughnessMap}
                  aoMap={foliageTex.aoMap}
                  aoMapIntensity={0.4}
                  roughness={0.68}
                  emissive={petalColor}
                  emissiveIntensity={glowIntensity * 0.6}
                />
              </mesh>
              {[0, 2.1, 4.2].map((a, idx) => (
                <mesh
                  key={idx}
                  geometry={bank.leafSmall}
                  material={plantMaterials.sepalMat}
                  rotation={[-0.45, a, 0]}
                  scale={[0.45, 0.42, 0.45]}
                />
              ))}
            </group>
          )}

          {/* Stage 4: Full Radiant Blossom (with distance LOD crown) */}
          {stage === 'bloom' && (
            <group
              ref={blossomGroupRef} name={STATIC_BATCH_ROOT_NAME}
              position={[
                stemTipPosition[0],
                stemTipPosition[1] * stemHeightScale,
                stemTipPosition[2],
              ]}
            >
              <group ref={detailBloomRef} name={STATIC_BATCH_ROOT_NAME}>
                <BlossomHead
                  morphology={species.morphology}
                  petalColor={petalColor}
                  secondaryColor={secondaryColor}
                  glowIntensity={glowIntensity}
                  openAmount={bloomFactor}
                />
                {glowIntensity >= 0.1 && (
                  <sprite
                    position={[0, 0.03, 0]}
                    scale={[0.34 * bloomFactor, 0.34 * bloomFactor, 1]}
                  >
                    <spriteMaterial
                      map={getSoftGlowHaloTexture()}
                      color={petalColor}
                      transparent
                      opacity={Math.min(0.28, glowIntensity * 0.72 * bloomFactor)}
                      blending={THREE.AdditiveBlending}
                      depthWrite={false}
                      fog
                    />
                  </sprite>
                )}
                {(species.isMagical || glowIntensity >= 0.22) && (
                  <group ref={magicHaloRef} name={STATIC_BATCH_ROOT_NAME}>
                    {[0, 2.1, 4.2].map((angle, mIdx) => (
                      <mesh
                        key={mIdx}
                        geometry={bank.crystalMote}
                        position={[
                          Math.cos(angle) * 0.14,
                          0.04 + mIdx * 0.03,
                          Math.sin(angle) * 0.14,
                        ]}
                        scale={0.85 * bloomFactor}
                      >
                        <meshStandardMaterial
                          color={secondaryColor}
                          emissive={petalColor}
                          emissiveIntensity={1.25}
                          roughness={0.2}
                        />
                      </mesh>
                    ))}
                  </group>
                )}
              </group>
              <group ref={lodBloomRef} name={STATIC_BATCH_ROOT_NAME} visible={false}>
                <mesh position={[0, 0.012, 0]} rotation={[0, 0.3, 0]}>
                  <cylinderGeometry args={[0.082, 0.026, 0.038, 5]} />
                  <meshStandardMaterial
                    color={petalColor}
                    map={foliageTex.map}
                    normalMap={foliageTex.normalMap}
                    normalScale={LEAF_NORMAL_SCALE}
                    roughnessMap={foliageTex.roughnessMap}
                    aoMap={foliageTex.aoMap}
                    aoMapIntensity={0.45}
                    roughness={0.62}
                    emissive={petalColor}
                    emissiveIntensity={glowIntensity * 0.85}
                  />
                </mesh>
                <mesh position={[0, 0.032, 0]}>
                  <cylinderGeometry args={[0.028, 0.018, 0.018, 6]} />
                  <meshStandardMaterial color={secondaryColor} roughness={0.48} />
                </mesh>
              </group>
            </group>
          )}
        </group>
      </group>
      </StaticBatch>
    </group>
  );
});
