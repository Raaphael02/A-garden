/* eslint-disable react-hooks/immutability, react-hooks/purity -- R3F scene component: three.js objects are mutated imperatively in useFrame and gather-spot cooldowns intentionally read the wall clock (Date.now) on re-render; the React Compiler is not used. */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { characterMotionState } from '../../character/characterState';
import { useGameStore } from '../../state/useGameStore';
import type { AreaId } from '../../storage/saveSchema';
import {
  cloneProceduralTextureSet,
  disposeProceduralTextureSet,
  getProceduralTextureSet,
} from '../proceduralTextures';
import {
  createBrilliantCrystalGeometry,
  createOrganicBoulderGeometry,
  getSoftGlowHaloTexture,
} from '../organicGeometries';
import {
  createFlatSlabGeometry,
  rockKindForArea,
} from '../rockGeometries';
import {
  getCrystalTogglePresentation,
  INTERACTIVE_GATHER_SPOTS,
  INTERACTIVE_INSPECTABLES,
  INTERACTIVE_LIGHTS,
  INTERACTIVE_MECHANISMS,
  INTERACTIVE_OPENABLES,
  INTERACTIVE_PICKUPS,
  INTERACTIVE_PLACE_SPOTS,
  INTERACTIVE_SEATS,
  resolvePropWorldY,
  type InteractiveGatherSpotDef,
  type InteractiveInspectableDef,
  type InteractiveLightDef,
  type InteractiveMechanismDef,
  type InteractiveOpenableDef,
  type InteractivePickupItemDef,
  type InteractiveSeatDef,
} from './worldInteractionCatalog';
import { PropMaterial } from './PropMaterials';
import { StaticBatch } from '../StaticBatch';
import { STATIC_BATCH_ROOT_NAME } from '../staticBatch';
import { getWorldPropStyle } from './propMaterialSpecs';
import { getCurrentWaterLevelOffset } from '../waterLevel';
import {
  BrassLanternModel,
  GatherSpotModel,
  ShoreBasinModel,
  StarScrollModel,
  TeacupModel,
  WateringCanModel,
  WickerBasketModel,
} from './ObjectAuditModels';
import { getAreaHeight } from '../terrainMath';
import {
  EASEL_CANVAS,
  EASEL_FRAME,
  EASEL_PALETTE,
  EASEL_TRAY,
  getEaselCanvasFrameTopFrontZ,
  getEaselCanvasFrameTopY,
  getEaselTrayCenterY,
  STAR_GARDEN_CHEST,
  EASEL_CANVAS_TILT,
  EASEL_FRONT_FEET,
  EASEL_FRONT_TOPS,
  EASEL_REAR_FOOT,
  EASEL_REAR_TOP,
  EASEL_ROT_Y,
  getEaselFrontPlaneZ,
  getPulleyBasketLoweredLocalY,
  getGreenhouseVentOpenerArm,
  getPulleyRopeLength,
  GREENHOUSE_VENT_CENTER_Y,
  GREENHOUSE_VENT_HEIGHT,
  GREENHOUSE_VENT_OPEN_ANGLE,
  GREENHOUSE_VENT_WIDTH,
  PULLEY_BASKET_OFFSET_X,
  PULLEY_BASKET_RAISED_LOCAL_Y,
  PULLEY_BASKET_RING_LOCAL_Y,
  PULLEY_WHEEL_LOCAL_Y,
  PULLEY_WHEEL_RADIUS,
  STONE_STEPS,
  TOADSTOOL_CAP,
  getToadstoolSpotPlacements,
  ORCHID_AERIAL_ROOTS,
  ORCHID_BLOOMS,
  ORCHID_CLOCHE,
  ORCHID_LEAVES,
  ORCHID_STEM_POINTS,
} from '../placementGeometry';
import {
  getRowboatBobOffset,
  getRowboatRollAngle,
  ROWBOAT_MOORING_POST,
} from './rowboatGeometry';
import { getArchaeologySite } from '../archaeology';
import { getRuinWeathering } from '../monumentRuins';
import { SprayMistParticles } from './SprayMistParticles';
import { SPRAY_MIST_NOZZLE_X, SPRAY_MIST_NOZZLE_Y } from './sprayMist';
import { SpringSourceProp } from './SpringSourceProp';
import { RowboatProp } from './RowboatProp';
import { TelescopeProp } from './TelescopeProp';
import type { TelescopeVariant } from './telescopePropSpec';
import {
  ColumnFluting,
  currentArchitectureDetailTier,
  detailHash01,
  InstancedBoxes,
  RingHandle,
  StrapHinge,
  VoussoirArch,
  type BoxTransform,
} from '../architectureDetail';

const _ventArmUp = new THREE.Vector3(0, 1, 0);
const _ventArmDir = new THREE.Vector3();

const POINTER_HANDLERS = {
  onPointerOver: (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    document.body.style.cursor = 'pointer';
  },
  onPointerOut: () => {
    document.body.style.cursor = 'auto';
  },
};

type Vec3Tuple = [number, number, number];

/** Position/Quaternion/Laenge eines Zylinders zwischen zwei Punkten. */
function beamBetween(a: Vec3Tuple, b: Vec3Tuple) {
  const dir = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const length = dir.length();
  const quaternion = new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    dir.clone().normalize(),
  );
  return {
    position: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2] as Vec3Tuple,
    quaternion: [quaternion.x, quaternion.y, quaternion.z, quaternion.w] as [
      number,
      number,
      number,
      number,
    ],
    length,
  };
}

function isClickAllowedAtElevation(
  propY: number,
  insideHouse?: boolean,
): boolean {
  const state = useGameStore.getState();
  if (state.playerInsideGardenHouse && state.gardenHouseFloor === 'attic') {
    return false;
  }
  if (Boolean(insideHouse) !== state.playerInsideGardenHouse) {
    return false;
  }
  if (state.cameraMode === 'character' && Math.abs(propY - characterMotionState.y) > 1.5) {
    return false;
  }
  return true;
}

function makeClickHandler(
  action: () => void,
  guard?: { propY: number; insideHouse?: boolean },
) {
  return (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    e.stopPropagation();
    if (guard && !isClickAllowedAtElevation(guard.propY, guard.insideHouse)) {
      return;
    }
    action();
  };
}

function InteractiveLightProp({ def }: { def: InteractiveLightDef }) {
  // Materialstil der Welt (Steinart/Ton/Verwitterung je Area).
  const worldStyle = getWorldPropStyle(def.areaId);
  const isOn = useGameStore(
    (s) => s.toggledWorldLights[def.id] ?? (def.defaultOn ?? true),
  );
  const toggleWorldLight = useGameStore((s) => s.toggleWorldLight);
  const haloTex = useMemo(() => getSoftGlowHaloTexture(), []);
  const flameRef = useRef<THREE.Mesh>(null);
  const y = useMemo(
    () =>
      resolvePropWorldY(def.areaId, def.x, def.z, {
        absoluteY: def.absoluteY,
        yOffset: def.yOffset,
        insideHouse: def.insideHouse,
      }),
    [def],
  );

  useFrame(({ clock }) => {
    if (!flameRef.current || !isOn) return;
    const t = clock.getElapsedTime();
    const flicker = 0.92 + Math.sin(t * 7.2 + def.x) * 0.08 + Math.cos(t * 11.4 + def.z) * 0.05;
    flameRef.current.scale.setScalar(flicker);
  });

  return (
    <group
      position={[def.x, y, def.z]}
      onClick={makeClickHandler(() => toggleWorldLight(def.id), {
        propY: y,
        insideHouse: def.insideHouse,
      })}
      {...POINTER_HANDLERS}
    >
      {def.style === 'brazier' ? (
        <>
          {/* Tripod iron & hammered copper fire brazier */}
          {[0, 2.094, 4.188].map((ang, idx) => (
            <mesh
              key={idx}
              position={[Math.cos(ang) * 0.24, 0.26, Math.sin(ang) * 0.24]}
              rotation={[Math.sin(ang) * 0.18, 0, -Math.cos(ang) * 0.18]}
              castShadow
            >
              <cylinderGeometry args={[0.022, 0.028, 0.56, 8]} />
              <PropMaterial surface="steel" color="#34373c" roughness={0.45} sizeM={[0.7, 0.7]} />
            </mesh>
          ))}
          <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.34, 0.16, 0.18, 16]} />
            <PropMaterial surface="brass" color="#9e623f" roughness={0.36} sizeM={[0.6, 0.6]} />
          </mesh>
          <mesh position={[0, 0.49, 0]}>
            <cylinderGeometry args={[0.25, 0.25, 0.06, 14]} />
            <PropMaterial surface="earth" color={isOn ? '#3f2218' : '#2d2b2a'} roughness={0.9} emissive={isOn ? '#ff6a22' : '#000000'} emissiveIntensity={isOn ? 0.9 : 0} glowKind="ember" sizeM={[0.5, 0.5]} />
          </mesh>
          {isOn && (
            <>
              <mesh ref={flameRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.58, 0]}>
                <coneGeometry args={[0.11, 0.24, 8]} />
                <meshBasicMaterial color="#ffb454" transparent opacity={0.88} />
              </mesh>
              <sprite position={[0, 0.62, 0]} scale={[1.25, 1.25, 1]}>
                <spriteMaterial
                  map={haloTex}
                  color={def.glowColor}
                  transparent
                  opacity={0.38}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </sprite>
              <pointLight
                position={[0, 0.72, 0]}
                color={def.glowColor}
                intensity={1.15}
                distance={6.8}
                decay={2}
              />
            </>
          )}
        </>
      ) : def.style === 'stone-lantern' ? (
        <>
          <mesh position={[0, 0.12, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.22, 0.28, 0.24, 8]} />
            <PropMaterial surface={worldStyle.stoneSurface} color={worldStyle.stoneColor} roughness={0.9} weathering={worldStyle.weathering} cylinderM={{ radius: 0.24, height: 0.3 }} />
          </mesh>
          <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.1, 0.14, 0.64, 8]} />
            <PropMaterial surface={worldStyle.stoneSurface} color={worldStyle.stoneColor} roughness={0.88} weathering={worldStyle.weathering} cylinderM={{ radius: 0.12, height: 0.64 }} />
          </mesh>
          <mesh position={[0, 0.94, 0]} castShadow>
            <cylinderGeometry args={[0.18, 0.18, 0.22, 6]} />
            <PropMaterial surface="lantern-glass" color={isOn ? '#ffd9a0' : '#585b59'} roughness={0.35} emissive={isOn ? def.glowColor : '#000000'} emissiveIntensity={isOn ? 0.85 : 0} glowKind="lantern-glass" />
          </mesh>
          <mesh position={[0, 1.12, 0]} castShadow>
            <coneGeometry args={[0.29, 0.18, 6]} />
            <PropMaterial surface={worldStyle.stoneSurface} color="#676d65" roughness={0.86} weathering={worldStyle.weathering} sizeM={[0.6, 0.4]} />
          </mesh>
          {isOn && (
            <sprite position={[0, 0.94, 0]} scale={[0.92, 0.92, 1]}>
              <spriteMaterial
                map={haloTex}
                color={def.glowColor}
                transparent
                opacity={0.36}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </sprite>
          )}
        </>
      ) : (
        <>
          {/* Iron-post, paper-lantern, willow-lantern, driftwood-lantern */}
          <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.14, 0.18, 0.16, 10]} />
            <PropMaterial surface={worldStyle.stoneSurface} color={worldStyle.stoneColor} roughness={0.88} weathering={worldStyle.weathering} cylinderM={{ radius: 0.16, height: 0.16 }} />
          </mesh>
          <mesh position={[0, 0.88, 0]} castShadow>
            <cylinderGeometry
              args={[
                def.style === 'driftwood-lantern' ? 0.045 : 0.028,
                def.style === 'driftwood-lantern' ? 0.068 : 0.04,
                1.56,
                10,
              ]}
            />
            <PropMaterial
              surface={def.style === 'iron-post' ? 'iron' : 'wood-weathered'}
              color={def.style === 'iron-post' ? '#363b40' : '#6c4d35'}
              roughness={def.style === 'iron-post' ? 0.42 : 0.88}
              cylinderM={{ radius: 0.05, height: 1.56 }}
            />
          </mesh>
          <mesh position={[0.12, 1.62, 0]} rotation={[0, 0, -0.75]} castShadow>
            <cylinderGeometry args={[0.018, 0.022, 0.32, 8]} />
            <PropMaterial surface="steel" color="#3c4044" roughness={0.5} sizeM={[0.7, 0.7]} />
          </mesh>
          <mesh position={[0.23, 1.48, 0]} castShadow>
            {def.style === 'paper-lantern' ? (
              <sphereGeometry args={[0.115, 14, 10]} />
            ) : (
              <cylinderGeometry args={[0.085, 0.072, 0.22, 8]} />
            )}
            <PropMaterial surface="lantern-glass" color={isOn ? '#ffd9a0' : '#7b8085'} roughness={0.25} emissive={isOn ? def.glowColor : '#000000'} emissiveIntensity={isOn ? 0.85 : 0} glowKind="lantern-glass" />
          </mesh>
          <mesh position={[0.23, 1.61, 0]}>
            <coneGeometry args={[0.11, 0.08, 8]} />
            <PropMaterial surface="steel" color="#363a3e" roughness={0.5} sizeM={[0.7, 0.7]} />
          </mesh>
          {isOn && (
            <sprite position={[0.23, 1.48, 0]} scale={[0.92, 0.92, 1]}>
              <spriteMaterial
                map={haloTex}
                color={def.glowColor}
                transparent
                opacity={0.38}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </sprite>
          )}
        </>
      )}
    </group>
  );
}

function InteractiveOpenableProp({ def }: { def: InteractiveOpenableDef }) {
  const isOpen = useGameStore((s) => Boolean(s.openedWorldObjects[def.id]));
  const toggleOpenedWorldObject = useGameStore((s) => s.toggleOpenedWorldObject);
  const hingeRef = useRef<THREE.Group>(null);
  const lidRef = useRef<THREE.Group>(null);
  const drawerRef = useRef<THREE.Group>(null);
  const ventArmRef = useRef<THREE.Mesh>(null);
  const y = useMemo(
    () =>
      resolvePropWorldY(def.areaId, def.x, def.z, {
        absoluteY: def.absoluteY,
      }),
    [def],
  );

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.08);
    if (hingeRef.current) {
      const targetAngle = isOpen ? Math.PI * 0.48 : 0;
      hingeRef.current.rotation.y = THREE.MathUtils.damp(
        hingeRef.current.rotation.y,
        targetAngle,
        8,
        dt,
      );
    }
    if (lidRef.current) {
      // Gewaechshausklappe oeffnet als Oberlicht ~37 Grad nach aussen,
      // Truhendeckel klappt weiter auf.
      const openAngle =
        def.kind === 'vent' ? GREENHOUSE_VENT_OPEN_ANGLE : 1.02;
      const targetLid = isOpen ? -openAngle : 0;
      lidRef.current.rotation.x = THREE.MathUtils.damp(
        lidRef.current.rotation.x,
        targetLid,
        8,
        dt,
      );
    }
    if (ventArmRef.current && lidRef.current && def.kind === 'vent') {
      // Ausstellarm verbindet Rahmen und Flügel in jeder Lage.
      const arm = getGreenhouseVentOpenerArm(lidRef.current.rotation.x);
      const mesh = ventArmRef.current;
      mesh.position.set(
        (arm.from[0] + arm.to[0]) / 2,
        (arm.from[1] + arm.to[1]) / 2,
        (arm.from[2] + arm.to[2]) / 2,
      );
      mesh.scale.set(1, arm.length, 1);
      mesh.quaternion.setFromUnitVectors(
        _ventArmUp,
        _ventArmDir
          .set(arm.to[0] - arm.from[0], arm.to[1] - arm.from[1], arm.to[2] - arm.from[2])
          .normalize(),
      );
    }
    if (drawerRef.current) {
      const targetZ = isOpen ? 0.24 : 0;
      drawerRef.current.position.z = THREE.MathUtils.damp(
        drawerRef.current.position.z,
        targetZ,
        9,
        dt,
      );
    }
  });

  // Treehouse floorboard & shutters are rendered directly on the treehouse floor/cabin geometry in TreehouseScenery
  if (def.id === 'open-th-floorboard' || def.id === 'open-th-shutter') {
    return null;
  }

  if (def.kind === 'gate' || def.kind === 'wicket-gate' || def.kind === 'pasture-gate') {
    const postColor = def.kind === 'pasture-gate' ? '#7b634b' : '#6c4d35';
    return (
      <group
        position={[def.x, y, def.z]}
        rotation={[0, def.rotY, 0]}
        onClick={makeClickHandler(() => toggleOpenedWorldObject(def.id))}
        {...POINTER_HANDLERS}
      >
        {/* Left & Right sturdy fence posts with stone plinths */}
        <group position={[-0.78, 0, 0]}>
          <mesh position={[0, 0.09, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.12, 0.15, 0.18, 10]} />
            <PropMaterial surface="stone" color="#7d7d74" roughness={0.9} sizeM={[1.6, 1.6]} />
          </mesh>
          <mesh position={[0, 0.62, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.13, 1.1, 0.13]} />
            <PropMaterial surface="wood-oak" color={postColor} roughness={0.84} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[0, 1.23, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[0.115, 0.13, 4]} />
            <PropMaterial surface="wood-oak" color={postColor} roughness={0.8} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[0.1, 0.03, 0.08]} scale={[1.3, 0.4, 1]}>
            <sphereGeometry args={[0.09, 10, 7]} />
            <PropMaterial surface="foliage" color="#5d7d4a" roughness={0.96} sizeM={[0.9, 0.9]} />
          </mesh>
        </group>

        <group position={[0.78, 0, 0]}>
          <mesh position={[0, 0.09, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.12, 0.15, 0.18, 10]} />
            <PropMaterial surface="stone" color="#7d7d74" roughness={0.9} sizeM={[1.6, 1.6]} />
          </mesh>
          <mesh position={[0, 0.62, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.13, 1.1, 0.13]} />
            <PropMaterial surface="wood-oak" color={postColor} roughness={0.84} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[0, 1.23, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[0.115, 0.13, 4]} />
            <PropMaterial surface="wood-oak" color={postColor} roughness={0.8} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[-0.1, 0.03, -0.07]} scale={[1.3, 0.4, 1]}>
            <sphereGeometry args={[0.09, 10, 7]} />
            <PropMaterial surface="foliage" color="#52703f" roughness={0.96} sizeM={[0.9, 0.9]} />
          </mesh>
        </group>
        {/* Abgetretener Steinplatten-Weg unter dem Tor */}
        {[-0.42, 0, 0.42].map((px, i) => (
          <mesh key={`gate-slab-${i}`} position={[px, 0.015, (i % 2 === 0 ? 0.05 : -0.05)]} receiveShadow castShadow>
            <cylinderGeometry args={[0.24, 0.27, 0.045, 9]} />
            <PropMaterial surface="stone" color="#8d897e" roughness={0.92} sizeM={[1.6, 1.6]} />
          </mesh>
        ))}

        {/* Swinging Hinged Wooden Gate Leaf */}
        <group ref={hingeRef} name={STATIC_BATCH_ROOT_NAME} position={[-0.7, 0.16, 0]}>
          {/* Top & Bottom Horizontal Rails */}
          <mesh position={[0.7, 0.72, 0]} castShadow>
            <boxGeometry args={[1.38, 0.08, 0.05]} />
            <PropMaterial surface="wood-oak" color="#7f5c3e" roughness={0.82} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[0.7, 0.16, 0]} castShadow>
            <boxGeometry args={[1.38, 0.08, 0.05]} />
            <PropMaterial surface="wood-oak" color="#7f5c3e" roughness={0.82} sizeM={[1.1, 1.1]} />
          </mesh>
          {/* Diagonal Brace */}
          <mesh position={[0.7, 0.44, 0]} rotation={[0, 0, 0.42]} castShadow>
            <boxGeometry args={[1.38, 0.055, 0.04]} />
            <PropMaterial surface="terracotta" color="#6e4e35" roughness={0.84} sizeM={[0.55, 0.55]} />
          </mesh>
          {/* Vertical Pickets */}
          {[0.18, 0.44, 0.7, 0.96, 1.22].map((px, idx) => (
            <mesh key={idx} position={[px, 0.46, 0]} castShadow>
              <boxGeometry args={[0.09, 0.78 - Math.abs(px - 0.7) * 0.14, 0.035]} />
              <PropMaterial surface="wood-oak" color="#8a6544" roughness={0.82} sizeM={[1.1, 1.1]} />
            </mesh>
          ))}
          {/* Bandbeschläge, Latten-Spitzen und Ringklinke */}
          <StrapHinge length={0.62} position={[0.02, 0.72, 0.045]} />
          <StrapHinge length={0.62} position={[0.02, 0.16, 0.045]} />
          {[0.18, 0.44, 0.7, 0.96, 1.22].map((px, idx) => (
            <mesh
              key={`picket-tip-${idx}`}
              position={[px, 0.46 + (0.78 - Math.abs(px - 0.7) * 0.14) / 2 + 0.035, 0]}
              rotation={[0, Math.PI / 4, 0]}
              scale={[1, 1, 0.45]}
              castShadow
            >
              <coneGeometry args={[0.062, 0.09, 4]} />
              <PropMaterial surface="wood-oak" color="#8a6544" roughness={0.82} sizeM={[1.1, 1.1]} />
            </mesh>
          ))}
          <RingHandle position={[1.3, 0.66, 0.055]} radius={0.05} />
          <mesh position={[1.36, 0.74, 0.04]}>
            <boxGeometry args={[0.12, 0.035, 0.045]} />
            <PropMaterial surface="steel" color="#34383c" roughness={0.42} sizeM={[0.7, 0.7]} />
          </mesh>
        </group>
      </group>
    );
  }

  if (def.kind === 'chest') {
    // Sterngarten-Truhe steht auf einem zweistufigen Steinsockel
    // (placementGeometry): Korpus eindeutig über Gras/Moos/Nebel,
    // Sockel ins Gelände eingelassen. Andere Truhen (Baumhaus-Deck)
    // stehen direkt auf ihrem Boden.
    const isStarGardenChest = def.id === 'open-sg-chest';
    const bodyLift = isStarGardenChest
      ? STAR_GARDEN_CHEST.bodyBottomLocalY - 0.01
      : 0;
    return (
      <group
        position={[def.x, y, def.z]}
        rotation={[0, def.rotY, 0]}
        onClick={makeClickHandler(() => toggleOpenedWorldObject(def.id), {
          propY: y,
          insideHouse: def.insideHouse,
        })}
        {...POINTER_HANDLERS}
      >
        {isStarGardenChest && (
          <>
            {/* Untere Sockelstufe, ins Gelände eingelassen */}
            <mesh
              position={[
                0,
                (STAR_GARDEN_CHEST.plinthBottomLocalY + 0.035) / 2,
                0,
              ]}
              castShadow
              receiveShadow
            >
              <boxGeometry
                args={[
                  STAR_GARDEN_CHEST.plinthHalfWidth * 2,
                  0.035 - STAR_GARDEN_CHEST.plinthBottomLocalY,
                  STAR_GARDEN_CHEST.plinthHalfDepth * 2,
                ]}
              />
              <PropMaterial surface="granite" color="#8d99a2" roughness={0.9} sizeM={[1.1, 0.5]} />
            </mesh>
            {/* Obere Sockelstufe, Oberkante = Korpusunterkante */}
            <mesh
              position={[
                0,
                (0.035 + STAR_GARDEN_CHEST.plinthTopLocalY) / 2,
                0,
              ]}
              castShadow
              receiveShadow
            >
              <boxGeometry
                args={[
                  STAR_GARDEN_CHEST.plinthHalfWidth * 2 - 0.08,
                  STAR_GARDEN_CHEST.plinthTopLocalY - 0.035,
                  STAR_GARDEN_CHEST.plinthHalfDepth * 2 - 0.08,
                ]}
              />
              <PropMaterial surface="granite" color="#a7b2ba" roughness={0.86} sizeM={[0.45, 0.45]} />
            </mesh>
            {/* Moos an den Sockelkanten */}
            {[-0.36, 0.3].map((mx, i) => (
              <mesh
                key={`chest-plinth-moss-${i}`}
                position={[mx, 0.03, i === 0 ? 0.27 : -0.26]}
                scale={[1.4, 0.35, 0.9]}
              >
                <sphereGeometry args={[0.07, 10, 7]} />
                <PropMaterial surface="foliage" color="#5d7d4a" roughness={0.96} sizeM={[0.9, 0.9]} />
              </mesh>
            ))}
          </>
        )}
        <group position={[0, bodyLift, 0]}>
          <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.76, 0.42, 0.46]} />
            <PropMaterial surface="wood-oak" color="#6e4b32" roughness={0.82} sizeM={[1.1, 1.1]} />
          </mesh>
          {/* Plankenfugen, Eisenbänder, Schloss und Tragegriffe.
              Die Bänder enden bündig an der Korpusunterkante (y = 0,01)
              statt 5 mm darunter in Boden/Sockel zu ragen. */}
          {[0.12, 0.24, 0.36].map((py, i) => (
            <mesh key={`chest-seam-${i}`} position={[0, py, 0.233]}>
              <boxGeometry args={[0.74, 0.012, 0.008]} />
              <PropMaterial surface="wood-dark" color="#4c3524" roughness={0.9} sizeM={[0.55, 0.55]} />
            </mesh>
          ))}
          {[-0.26, 0.26].map((bx, i) => (
            <mesh key={`chest-band-${i}`} position={[bx, 0.22, 0]} castShadow>
              <boxGeometry args={[0.055, 0.42, 0.485]} />
              <PropMaterial surface="steel" color="#3a3d40" roughness={0.44} sizeM={[0.7, 0.7]} />
            </mesh>
          ))}
          <mesh position={[0, 0.38, 0.24]} castShadow>
            <boxGeometry args={[0.1, 0.13, 0.025]} />
            <PropMaterial surface="brass" color="#8a6f3f" roughness={0.32} sizeM={[0.6, 0.6]} />
          </mesh>
          {[-1, 1].map((sd) => (
            <group key={`chest-handle-${sd}`} position={[sd * 0.39, 0.26, 0]} rotation={[0, sd * Math.PI / 2, 0]}>
              <RingHandle position={[0, 0, 0]} radius={0.045} />
            </group>
          ))}
          <group ref={lidRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.43, -0.22]}>
            <mesh position={[0, 0.05, 0.22]} castShadow>
              <boxGeometry args={[0.78, 0.1, 0.48]} />
              <PropMaterial surface="wood-oak" color="#7d5639" roughness={0.8} sizeM={[1.1, 1.1]} />
            </mesh>
            {[-0.26, 0.26].map((bx, i) => (
              <mesh key={`lid-band-${i}`} position={[bx, 0.05, 0.22]} castShadow>
                <boxGeometry args={[0.055, 0.115, 0.5]} />
                <PropMaterial surface="steel" color="#3a3d40" roughness={0.44} sizeM={[0.7, 0.7]} />
              </mesh>
            ))}
          </group>
        </group>
      </group>
    );
  }

  if (def.kind === 'vent') {
    // Lueftungsklappe als Oberlicht in der Glaswand: fester Rahmen im
    // Verglasungsfeld (die Glaswand ist dort ausgespart, siehe
    // GreenhouseScenery), oben angeschlagener Glasfluegel mit
    // Scharnieren und Ausstellarm. Keine massive Rueckplatte mehr.
    const frameColor = '#364a42';
    const halfW = GREENHOUSE_VENT_WIDTH / 2;
    const halfH = GREENHOUSE_VENT_HEIGHT / 2;
    return (
      <group
        position={[def.x, y, def.z]}
        rotation={[0, def.rotY, 0]}
        onClick={makeClickHandler(() => toggleOpenedWorldObject(def.id))}
        {...POINTER_HANDLERS}
      >
        {/* Fester Rahmen in der Glasflaeche */}
        {[-1, 1].map((sd) => (
          <mesh
            key={`vent-jamb-${sd}`}
            position={[sd * (halfW - 0.02), GREENHOUSE_VENT_CENTER_Y, 0]}
            castShadow
          >
            <boxGeometry args={[0.1, GREENHOUSE_VENT_HEIGHT, 0.07]} />
            <PropMaterial surface="steel" color={frameColor} roughness={0.45} sizeM={[0.6, 0.6]} />
          </mesh>
        ))}
        <mesh position={[0, GREENHOUSE_VENT_CENTER_Y + halfH - 0.03, 0]} castShadow>
          <boxGeometry args={[GREENHOUSE_VENT_WIDTH + 0.08, 0.06, 0.07]} />
          <PropMaterial surface="steel" color={frameColor} roughness={0.45} sizeM={[0.6, 0.6]} />
        </mesh>
        {/* Untere Rahmenleiste mit Tropfkante nach aussen */}
        <mesh position={[0, GREENHOUSE_VENT_CENTER_Y - halfH + 0.03, 0.015]} castShadow>
          <boxGeometry args={[GREENHOUSE_VENT_WIDTH + 0.08, 0.06, 0.1]} />
          <PropMaterial surface="steel" color={frameColor} roughness={0.45} sizeM={[0.6, 0.6]} />
        </mesh>
        {/* Scharniere an der Oberkante */}
        {[-0.32, 0.32].map((hx, i) => (
          <mesh
            key={`vent-hinge-${i}`}
            position={[hx, GREENHOUSE_VENT_CENTER_Y + halfH - 0.03, 0.045]}
            rotation={[0, 0, Math.PI / 2]}
            castShadow
          >
            <cylinderGeometry args={[0.02, 0.02, 0.12, 8]} />
            <PropMaterial surface="steel" color="#2f3236" roughness={0.4} sizeM={[0.7, 0.7]} />
          </mesh>
        ))}
        {/* Glasfluegel, oben angeschlagen, oeffnet nach aussen (+Z) */}
        <group
          ref={lidRef} name={STATIC_BATCH_ROOT_NAME}
          position={[0, GREENHOUSE_VENT_CENTER_Y + halfH - 0.06, 0.01]}
        >
          <mesh position={[0, -(halfH - 0.06), 0]}>
            <boxGeometry
              args={[GREENHOUSE_VENT_WIDTH - 0.14, GREENHOUSE_VENT_HEIGHT - 0.14, 0.018]}
            />
            <PropMaterial surface="glass" color="#d9efe9" roughness={0.08} opacity={0.36} side={THREE.DoubleSide} transparent />
          </mesh>
          {/* Fluegelrahmen + Mittelsprosse */}
          {[-1, 1].map((sd) => (
            <mesh
              key={`vent-sash-v-${sd}`}
              position={[sd * (halfW - 0.075), -(halfH - 0.06), 0]}
              castShadow
            >
              <boxGeometry args={[0.045, GREENHOUSE_VENT_HEIGHT - 0.1, 0.04]} />
              <PropMaterial surface="steel" color={frameColor} roughness={0.45} sizeM={[0.6, 0.6]} />
            </mesh>
          ))}
          <mesh position={[0, -(GREENHOUSE_VENT_HEIGHT - 0.12), 0]} castShadow>
            <boxGeometry args={[GREENHOUSE_VENT_WIDTH - 0.1, 0.045, 0.04]} />
            <PropMaterial surface="steel" color={frameColor} roughness={0.45} sizeM={[0.6, 0.6]} />
          </mesh>
          <mesh position={[0, -0.025, 0]} castShadow>
            <boxGeometry args={[GREENHOUSE_VENT_WIDTH - 0.1, 0.045, 0.04]} />
            <PropMaterial surface="steel" color={frameColor} roughness={0.45} sizeM={[0.6, 0.6]} />
          </mesh>
          <mesh position={[0, -(halfH - 0.06), 0.012]}>
            <boxGeometry args={[0.035, GREENHOUSE_VENT_HEIGHT - 0.14, 0.03]} />
            <PropMaterial surface="steel" color={frameColor} roughness={0.45} sizeM={[0.6, 0.6]} />
          </mesh>
          {/* Griff an der Unterkante innen */}
          <mesh
            position={[0, -(GREENHOUSE_VENT_HEIGHT - 0.16), -0.045]}
            rotation={[0, 0, Math.PI / 2]}
            castShadow
          >
            <cylinderGeometry args={[0.013, 0.013, 0.2, 8]} />
            <PropMaterial surface="steel" color="#33363a" roughness={0.42} sizeM={[0.7, 0.7]} />
          </mesh>
        </group>
        {/* Ausstellarm (Einheitszylinder, pro Frame zwischen Rahmen-
            und Flügel-Anlenkpunkt ausgerichtet) + Anlenkbleche */}
        <mesh ref={ventArmRef} name={STATIC_BATCH_ROOT_NAME} castShadow>
          <cylinderGeometry args={[0.011, 0.011, 1, 8]} />
          <PropMaterial surface="steel" color="#33363a" roughness={0.42} sizeM={[0.7, 0.7]} />
        </mesh>
        <mesh
          position={[
            GREENHOUSE_VENT_WIDTH / 2 - 0.1,
            GREENHOUSE_VENT_CENTER_Y - GREENHOUSE_VENT_HEIGHT / 2 + 0.02,
            -0.14,
          ]}
          castShadow
        >
          <boxGeometry args={[0.05, 0.07, 0.02]} />
          <PropMaterial surface="steel" color="#2f3236" roughness={0.42} sizeM={[0.7, 0.7]} />
        </mesh>
      </group>
    );
  }

  // Greenhouse seed drawer cabinet
  return (
    <group
      position={[def.x, y, def.z]}
      rotation={[0, def.rotY, 0]}
      onClick={makeClickHandler(() => toggleOpenedWorldObject(def.id))}
      {...POINTER_HANDLERS}
    >
      {/* Hohler Korpus (Seiten/Rückwand/Boden/Decke + Fachboden unter
          der Schublade) statt Vollkörper, in dem die Schublade steckte */}
      {[-0.42, 0.42].map((px, i) => (
        <mesh key={`seed-cab-side-${i}`} position={[px, 0.48, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.04, 0.96, 0.48]} />
          <PropMaterial surface="wood-oak" color="#6c5139" roughness={0.82} sizeM={[1.1, 1.1]} />
        </mesh>
      ))}
      <mesh position={[0, 0.48, -0.225]} castShadow receiveShadow>
        <boxGeometry args={[0.8, 0.96, 0.03]} />
        <PropMaterial surface="wood-oak" color="#5d4530" roughness={0.85} sizeM={[1.1, 1.1]} />
      </mesh>
      {[0.02, 0.53, 0.94].map((py, i) => (
        <mesh key={`seed-cab-shelf-${i}`} position={[0, py, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.8, 0.04, 0.45]} />
          <PropMaterial surface="wood-oak" color="#654a33" roughness={0.84} sizeM={[1.1, 1.1]} />
        </mesh>
      ))}
      <mesh position={[0, 0.98, 0]} castShadow>
        <boxGeometry args={[0.94, 0.06, 0.54]} />
        <PropMaterial surface="terracotta" color="#58402b" roughness={0.78} sizeM={[0.55, 0.55]} />
      </mesh>
      {/* Sockel und Rahmenstiles des Saatschrankes */}
      <mesh position={[0, 0.04, 0]} castShadow>
        <boxGeometry args={[0.94, 0.08, 0.54]} />
        <PropMaterial surface="wood-oak" color="#4a3524" roughness={0.84} sizeM={[1.1, 1.1]} />
      </mesh>
      {[-0.42, 0.42].map((px, i) => (
        <mesh key={`cab-stile-${i}`} position={[px, 0.5, 0.245]} castShadow>
          <boxGeometry args={[0.05, 0.92, 0.03]} />
          <PropMaterial surface="wood-oak" color="#7a5638" roughness={0.8} sizeM={[1.1, 1.1]} />
        </mesh>
      ))}
      {/* Feste untere Schubladenfronten mit Knöpfen */}
      {[0.38, 0.16].map((py, i) => (
        <group key={`cab-front-${i}`}>
          <mesh position={[0, py, 0.245]} castShadow>
            <boxGeometry args={[0.76, 0.19, 0.03]} />
            <PropMaterial surface="wood-oak" color="#7a5638" roughness={0.8} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[0, py, 0.275]}>
            <sphereGeometry args={[0.022, 8, 8]} />
            <PropMaterial surface="gold" color="#caa257" roughness={0.3} sizeM={[0.5, 0.5]} />
          </mesh>
        </group>
      ))}
      <group ref={drawerRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.66, 0]}>
        {/* Schubladenkasten hinter der Front, mit Samentütchen */}
        <mesh position={[0, -0.09, 0.02]} castShadow receiveShadow>
          <boxGeometry args={[0.7, 0.02, 0.4]} />
          <PropMaterial surface="wood-oak" color="#7a5c40" roughness={0.82} sizeM={[1.1, 1.1]} />
        </mesh>
        {[-0.34, 0.34].map((px, i) => (
          <mesh key={`seed-drawer-side-${i}`} position={[px, -0.01, 0.02]} castShadow>
            <boxGeometry args={[0.02, 0.16, 0.4]} />
            <PropMaterial surface="wood-oak" color="#7a5c40" roughness={0.82} sizeM={[1.1, 1.1]} />
          </mesh>
        ))}
        <mesh position={[0, -0.01, -0.17]} castShadow>
          <boxGeometry args={[0.7, 0.16, 0.02]} />
          <PropMaterial surface="wood-oak" color="#7a5c40" roughness={0.82} sizeM={[1.1, 1.1]} />
        </mesh>
        {[-0.2, 0, 0.2].map((px, i) => (
          <mesh key={`seed-packet-${i}`} position={[px, -0.03, 0.02]} rotation={[-0.18, 0, 0]} castShadow>
            <boxGeometry args={[0.13, 0.11, 0.015]} />
            <PropMaterial surface="ceramic" color={['#b67878', '#7d9a66', '#d2a45c'][i]} roughness={0.85} sizeM={[0.4, 0.4]} />
          </mesh>
        ))}
        <mesh position={[0, 0, 0.24]} castShadow>
          <boxGeometry args={[0.76, 0.22, 0.06]} />
          <PropMaterial surface="wood-oak" color="#876649" roughness={0.78} sizeM={[1.1, 1.1]} />
        </mesh>
        <mesh position={[0, 0, 0.28]}>
          <sphereGeometry args={[0.026, 8, 8]} />
          <PropMaterial surface="gold" color="#caa257" roughness={0.3} sizeM={[0.5, 0.5]} />
        </mesh>
      </group>
    </group>
  );
}

function InteractiveMechanismProp({ def }: { def: InteractiveMechanismDef }) {
  const isActive = useGameStore((s) => Boolean(s.activatedMechanisms[def.id]));
  const triggerWorldMechanism = useGameStore((s) => s.triggerWorldMechanism);
  // Own clone: the waterwheel scrolls offset.y and must not move the brook/pool normals.
  const waterTex = useMemo(
    () => cloneProceduralTextureSet(getProceduralTextureSet('water-normal', 2, 2)),
    [],
  );
  const crystalGeo = useMemo(() => createBrilliantCrystalGeometry(0.16, 0.56), []);
  // Paket B: Runenstein-Platten-Varianten statt Zylinderscheiben
  const runeSlabGeos = useMemo(
    () =>
      [3.7, 8.2, 12.9, 17.4, 22.1].map((seed) =>
        createFlatSlabGeometry(seed, 0.27, 0.24, 0.1, { kind: 'slate' }),
      ),
    [],
  );
  const haloTex = useMemo(() => getSoftGlowHaloTexture(), []);
  const animGroupRef = useRef<THREE.Group>(null);
  const wheelRef = useRef<THREE.Group>(null);
  const pulleyBasketRef = useRef<THREE.Group>(null);
  const pulleyRopeRef = useRef<THREE.Mesh>(null);
  const pulleyWheelRef = useRef<THREE.Group>(null);
  const mistRingRef = useRef<THREE.Mesh>(null);
  const waterSplashRef = useRef<THREE.Group>(null);
  const waterSpillRef = useRef<THREE.Group>(null);
  const sluiceGateRef = useRef<THREE.Group>(null);
  const flumeWaterRef = useRef<THREE.Mesh>(null);
  // Steinhebel (Punkt 8): Siegel-Scheibe, Lichtspiel-Gruppe und
  // gemeinsames Leuchtmaterial der Lichtfäden/Runen.
  const sealRef = useRef<THREE.Group>(null);
  const leverGlowGroupRef = useRef<THREE.Group>(null);
  const leverLightRef = useRef<THREE.PointLight>(null);
  const leverGlowRef = useRef(0);
  const leverGlowMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#8ef0d2',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    [],
  );
  useEffect(() => () => leverGlowMat.dispose(), [leverGlowMat]);
  // Accumulated flume-flow phase so toggling the sluice changes the scroll
  // speed without the normal map jumping to a new offset.
  const flumeFlowPhaseRef = useRef(0);

  const y = useMemo(
    () => resolvePropWorldY(def.areaId, def.x, def.z, { absoluteY: def.absoluteY }),
    [def],
  );

  // Parabolic falling water jet curve feeding upper-forward buckets (+X descending quadrant)
  const { spoutGeo, spillArcGeo, springJetGeo, springRockGeos } = useMemo(() => {
    const axleLocalY = 0.62 - y;
    const flumeLipLocalY = 1.64 - y;
    const waterLocalY = -0.18 - y;
    const spoutCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.3, flumeLipLocalY + 0.03, -1.48),
      new THREE.Vector3(0.34, flumeLipLocalY - 0.01, -1.66),
      new THREE.Vector3(0.42, axleLocalY + 0.82, -1.72),
      new THREE.Vector3(0.58, axleLocalY + 0.52, -1.72),
      new THREE.Vector3(0.74, axleLocalY + 0.14, -1.72),
    ]);
    const spillCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.78, axleLocalY + 0.24, -1.72),
      new THREE.Vector3(0.87, axleLocalY - 0.18, -1.72),
      new THREE.Vector3(0.76, waterLocalY + 0.08, -1.72),
    ]);
    const sGeo = new THREE.TubeGeometry(spoutCurve, 18, 0.095, 10, false);
    const spGeo = new THREE.TubeGeometry(spillCurve, 14, 0.068, 8, false);
    // Hillside spring feeding the flume head pool: the jet arcs out of the
    // rock mound behind the headwall into the pool the flume draws from, so
    // the elevated channel has a visible source instead of water from nowhere.
    const headPoolLocalY = 1.72 - y + 0.04;
    const springCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.3, headPoolLocalY + 0.34, 1.72),
      new THREE.Vector3(0.3, headPoolLocalY + 0.31, 1.52),
      new THREE.Vector3(0.3, headPoolLocalY + 0.17, 1.32),
      new THREE.Vector3(0.3, headPoolLocalY + 0.02, 1.18),
    ]);
    const springGeo = new THREE.TubeGeometry(springCurve, 16, 0.055, 8, false);
    // Paket B: vier unterschiedliche Schieferfelsen statt eines Modells ×4
    const rockGeos = [41, 47.6, 54.2, 60.9].map((seed, idx) =>
      createOrganicBoulderGeometry(seed, 0.85, 3, {
        kind: 'slate',
        archetype: (['blocky', 'tooth', 'shard', 'slab'] as const)[idx],
        wetBase: true,
      }),
    );
    sGeo.computeBoundingSphere();
    spGeo.computeBoundingSphere();
    springGeo.computeBoundingSphere();
    return {
      spoutGeo: sGeo,
      spillArcGeo: spGeo,
      springJetGeo: springGeo,
      springRockGeos: rockGeos,
    };
  }, [y]);

  useEffect(() => {
    return () => {
      crystalGeo.dispose();
      spoutGeo.dispose();
      spillArcGeo.dispose();
      springJetGeo.dispose();
      springRockGeos.forEach((geo) => geo.dispose());
      runeSlabGeos.forEach((geo) => geo.dispose());
      disposeProceduralTextureSet(waterTex);
    };
  }, [crystalGeo, spoutGeo, spillArcGeo, springJetGeo, springRockGeos, runeSlabGeos, waterTex]);

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.08);
    const t = clock.getElapsedTime();
    if (animGroupRef.current) {
      if (def.kind === 'armillary') {
        const speed = isActive ? 0.85 : 0.12;
        animGroupRef.current.rotation.y += dt * speed;
        animGroupRef.current.rotation.x = Math.sin(t * 0.6) * 0.24;
      } else if (def.kind === 'mist-valve') {
        const targetRot = isActive ? Math.PI * 1.5 : 0;
        animGroupRef.current.rotation.z = THREE.MathUtils.damp(
          animGroupRef.current.rotation.z,
          targetRot,
          5,
          dt,
        );
      } else if (def.kind === 'alcove-switch') {
        const targetLever = isActive ? 0.52 : -0.45;
        animGroupRef.current.rotation.x = THREE.MathUtils.damp(
          animGroupRef.current.rotation.x,
          targetLever,
          7,
          dt,
        );
      }
    }
    if (def.kind === 'alcove-switch') {
      // Verbundene Mechanik (Punkt 8): Siegel dreht sich auf, die
      // Lichtfäden zu den Runensteinen blenden weich ein/aus und
      // ein Punktlicht trägt das Lichtspiel in die Lichtung.
      leverGlowRef.current = THREE.MathUtils.damp(
        leverGlowRef.current,
        isActive ? 1 : 0,
        2.6,
        dt,
      );
      const glow = leverGlowRef.current;
      const pulse = 0.82 + Math.sin(t * 2.4) * 0.18;
      leverGlowMat.opacity = glow * 0.62 * pulse;
      if (leverGlowGroupRef.current) {
        // Kein Rotieren: Die Fäden enden fest an den Runensteinen.
        leverGlowGroupRef.current.visible = glow > 0.02;
      }
      if (sealRef.current) {
        sealRef.current.rotation.z = THREE.MathUtils.damp(
          sealRef.current.rotation.z,
          isActive ? 0.9 : 0,
          3.2,
          dt,
        );
      }
      if (leverLightRef.current) {
        leverLightRef.current.intensity = glow * 1.6 * pulse;
      }
    }
    if (def.kind === 'waterwheel') {
      const speed = isActive ? 1.85 : 0.62;
      // Sluice state drives the visible flow: scroll speed, gate height and
      // flume stream width all follow it (phase accumulated, no offset jump).
      flumeFlowPhaseRef.current =
        (flumeFlowPhaseRef.current + dt * (isActive ? 1.65 : 0.72)) % 1;
      waterTex.normalMap.offset.y = flumeFlowPhaseRef.current;
      if (sluiceGateRef.current) {
        const gateTargetY = 1.72 - y + (isActive ? 0.34 : 0.1);
        sluiceGateRef.current.position.y = THREE.MathUtils.damp(
          sluiceGateRef.current.position.y,
          gateTargetY,
          5,
          dt,
        );
      }
      if (flumeWaterRef.current) {
        const widthTarget = isActive ? 1 : 0.55;
        flumeWaterRef.current.scale.x = THREE.MathUtils.damp(
          flumeWaterRef.current.scale.x,
          widthTarget,
          5,
          dt,
        );
      }
      if (wheelRef.current) {
        wheelRef.current.rotation.z -= dt * speed;
      }
      if (waterSplashRef.current) {
        const pulse = Math.sin(t * (isActive ? 14 : 6.5)) * 0.1;
        const s = (isActive ? 1.22 : 0.92) + pulse;
        waterSplashRef.current.scale.set(s, s * 0.82, s);
        // Wake/Schaum sitzen auf der Bachoberfläche und folgen dem Pegel.
        waterSplashRef.current.position.y =
          -0.18 - y + 0.015 + getCurrentWaterLevelOffset();
      }
      if (waterSpillRef.current) {
        waterSpillRef.current.position.y =
          -0.18 - y + getCurrentWaterLevelOffset();
        const children = waterSpillRef.current.children;
        for (let i = 0; i < children.length; i++) {
          const phase = (t * (isActive ? 2.4 : 1.15) + i * 0.27) % 1;
          const drop = children[i];
          drop.position.y = THREE.MathUtils.lerp(0.55, -0.04, phase * phase);
          drop.position.x = 0.74 + Math.sin(phase * Math.PI) * 0.14 - phase * 0.08;
          const ds = (1 - Math.abs(phase - 0.5) * 1.4) * (isActive ? 1.15 : 0.85);
          drop.scale.setScalar(Math.max(0.25, ds));
        }
      }
    }
    if (pulleyBasketRef.current && def.kind === 'pulley-hoist') {
      // Endlage unten = Korbunterkante auf dem Gelaende unter dem
      // Ausleger (placementGeometry), oben = eingeholt am Gelaender.
      const targetY = isActive
        ? getPulleyBasketLoweredLocalY()
        : PULLEY_BASKET_RAISED_LOCAL_Y;
      pulleyBasketRef.current.position.y = THREE.MathUtils.damp(
        pulleyBasketRef.current.position.y,
        targetY,
        2.2,
        dt,
      );
      const basketY = pulleyBasketRef.current.position.y;
      // Seil folgt der Korblage: von der Rollenunterseite bis zum
      // Aufhaengering, ohne abzureissen oder durchzuhaengen.
      if (pulleyRopeRef.current) {
        const ropeLength = getPulleyRopeLength(basketY);
        pulleyRopeRef.current.scale.y = ropeLength;
        pulleyRopeRef.current.position.y =
          basketY + PULLEY_BASKET_RING_LOCAL_Y + ropeLength / 2;
      }
      if (pulleyWheelRef.current) {
        pulleyWheelRef.current.rotation.z =
          (PULLEY_BASKET_RAISED_LOCAL_Y - basketY) / PULLEY_WHEEL_RADIUS;
      }
    }
    if (mistRingRef.current) {
      if (isActive) {
        const pulse = (t * 0.8) % 1;
        mistRingRef.current.scale.setScalar(0.75 + pulse * 0.9);
      } else {
        mistRingRef.current.scale.setScalar(0.75);
      }
    }
  });

  if (def.kind === 'birdbath-fountain') {
    return (
      <group
        position={[def.x, y, def.z]}
        onClick={makeClickHandler(() => triggerWorldMechanism(def.id))}
        {...POINTER_HANDLERS}
      >
        <mesh position={[0, 0.28, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.14, 0.24, 0.56, 14]} />
          <PropMaterial surface="stone" color="#8e9489" roughness={0.88} sizeM={[1.6, 1.6]} />
        </mesh>
        <mesh position={[0, 0.58, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.48, 0.22, 0.14, 18]} />
          <PropMaterial surface="stone" color="#9fa49a" roughness={0.84} sizeM={[1.6, 1.6]} />
        </mesh>
        <mesh position={[0, 0.652, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.42, 18]} />
          <PropMaterial surface="glass" color="#6ca3b3" roughness={0.08} opacity={0.85} transparent />
        </mesh>
        {isActive && (
          <mesh ref={mistRingRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.78, 0]}>
            <cylinderGeometry args={[0.04, 0.1, 0.28, 10]} />
            <PropMaterial surface="crystal" color="#d8f4ff" roughness={0.1} emissive="#9de0ff" emissiveIntensity={0.45} opacity={0.72} transparent glowKind="magic-rune" />
          </mesh>
        )}
      </group>
    );
  }

  if (def.kind === 'wind-harp') {
    return (
      <group
        position={[def.x, y, def.z]}
        rotation={[0, 0.45, 0]}
        onClick={makeClickHandler(() => triggerWorldMechanism(def.id))}
        {...POINTER_HANDLERS}
      >
        <mesh position={[0, 0.12, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.26, 0.34, 0.24, 12]} />
          <PropMaterial surface="stone" color="#7d786f" roughness={0.9} sizeM={[1.6, 1.6]} />
        </mesh>
        {/* Curved Harp Frame */}
        <mesh position={[-0.2, 0.92, 0]} rotation={[0, 0, 0.14]} castShadow>
          <cylinderGeometry args={[0.036, 0.048, 1.45, 10]} />
          <PropMaterial surface="wood-oak" color="#7c5233" roughness={0.78} sizeM={[1.1, 1.1]} />
        </mesh>
        <mesh position={[0.2, 0.85, 0]} rotation={[0, 0, -0.18]} castShadow>
          <cylinderGeometry args={[0.032, 0.044, 1.32, 10]} />
          <PropMaterial surface="wood-oak" color="#8b5e3b" roughness={0.76} sizeM={[1.1, 1.1]} />
        </mesh>
        <mesh position={[0, 1.54, 0]} rotation={[0, 0, 0.15]} castShadow>
          <boxGeometry args={[0.52, 0.08, 0.06]} />
          <PropMaterial surface="wood-oak" color="#6e472b" roughness={0.78} sizeM={[1.1, 1.1]} />
        </mesh>
        {[-0.12, -0.06, 0, 0.06, 0.12].map((sx, idx) => (
          <mesh key={idx} position={[sx, 0.88, 0]}>
            <cylinderGeometry args={[0.004, 0.004, 1.24, 5]} />
            <PropMaterial surface="brass" color="#ffe5a3" roughness={0.2} emissive={isActive ? '#ffce75' : '#000000'} emissiveIntensity={isActive ? 0.65 : 0} glowKind="magic-rune" sizeM={[0.6, 0.6]} />
          </mesh>
        ))}
      </group>
    );
  }

  if (def.kind === 'pulley-hoist') {
    // Seilwinde am Deck: Mast + Ausleger, Rolle ueber dem Korb. Der Korb
    // senkt sich bis auf das Gelaende unter dem Ausleger ab (Endlage aus
    // placementGeometry); das Seil wird in useFrame auf die jeweilige
    // Korblage skaliert.
    const bridleRopes = [0, 1, 2].map((i) => {
      const a = (i / 3) * Math.PI * 2 + 0.5;
      return beamBetween(
        [Math.cos(a) * 0.19, 0.1, Math.sin(a) * 0.19],
        [0, PULLEY_BASKET_RING_LOCAL_Y, 0],
      );
    });
    return (
      <group
        position={[def.x, y, def.z]}
        onClick={makeClickHandler(() => triggerWorldMechanism(def.id))}
        {...POINTER_HANDLERS}
      >
        {/* Mastfuss + Mast, auf dem Deck verankert */}
        <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.13, 0.16, 0.1, 12]} />
          <PropMaterial surface="wood-oak" color="#5c412c" roughness={0.86} sizeM={[1.1, 1.1]} />
        </mesh>
        <mesh position={[0, 0.72, 0]} castShadow>
          <cylinderGeometry args={[0.045, 0.055, 1.45, 10]} />
          <PropMaterial surface="wood-oak" color="#63452d" roughness={0.84} sizeM={[1.1, 1.1]} />
        </mesh>
        {/* Ausleger bis ueber den Korb + Diagonalstrebe zum Mast */}
        <mesh position={[0.28, 1.38, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.038, 0.042, 0.65, 10]} />
          <PropMaterial surface="wood-oak" color="#6e4d33" roughness={0.82} sizeM={[1.1, 1.1]} />
        </mesh>
        {(() => {
          const brace = beamBetween([0, 0.95, 0], [0.44, 1.36, 0]);
          return (
            <mesh position={brace.position} quaternion={brace.quaternion} castShadow>
              <cylinderGeometry args={[0.022, 0.026, brace.length, 8]} />
              <PropMaterial surface="wood-oak" color="#6e4d33" roughness={0.82} sizeM={[1.1, 1.1]} />
            </mesh>
          );
        })()}
        {/* Winden-Trommel mit Kurbel am Mast */}
        <group position={[0, 0.62, 0.09]} rotation={[Math.PI / 2, 0, 0]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.07, 0.07, 0.12, 12]} />
            <PropMaterial surface="wood-oak" color="#7a5638" roughness={0.8} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[0.09, 0.05, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.014, 0.014, 0.12, 8]} />
            <PropMaterial surface="steel" color="#3a3d40" roughness={0.42} sizeM={[0.7, 0.7]} />
          </mesh>
        </group>
        {/* Rolle (dreht sich mit dem Seilweg) */}
        <group
          ref={pulleyWheelRef} name={STATIC_BATCH_ROOT_NAME}
          position={[PULLEY_BASKET_OFFSET_X, PULLEY_WHEEL_LOCAL_Y, 0]}
        >
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry
              args={[PULLEY_WHEEL_RADIUS, PULLEY_WHEEL_RADIUS, 0.05, 16]}
            />
            <PropMaterial surface="brass" color="#4a392d" roughness={0.6} sizeM={[0.6, 0.6]} />
          </mesh>
          <mesh position={[0, 0, 0.03]}>
            <boxGeometry args={[0.16, 0.03, 0.012]} />
            <PropMaterial surface="steel" color="#2f3236" roughness={0.4} sizeM={[0.7, 0.7]} />
          </mesh>
        </group>
        {/* Hauptseil: Einheitszylinder, Laenge/Position folgen dem Korb */}
        <mesh
          ref={pulleyRopeRef} name={STATIC_BATCH_ROOT_NAME}
          position={[
            PULLEY_BASKET_OFFSET_X,
            PULLEY_BASKET_RAISED_LOCAL_Y +
              PULLEY_BASKET_RING_LOCAL_Y +
              getPulleyRopeLength(PULLEY_BASKET_RAISED_LOCAL_Y) / 2,
            0,
          ]}
          scale={[1, getPulleyRopeLength(PULLEY_BASKET_RAISED_LOCAL_Y), 1]}
        >
          <cylinderGeometry args={[0.011, 0.011, 1, 6]} />
          <PropMaterial surface="wood-oak" color="#bfa780" roughness={0.92} sizeM={[1.1, 1.1]} />
        </mesh>
        {/* Korb mit flachem Boden, Randring, Bridle-Seilen und Inhalt */}
        <group
          ref={pulleyBasketRef} name={STATIC_BATCH_ROOT_NAME}
          position={[PULLEY_BASKET_OFFSET_X, PULLEY_BASKET_RAISED_LOCAL_Y, 0]}
        >
          {bridleRopes.map((rope, i) => (
            <mesh key={`bridle-${i}`} position={rope.position} quaternion={rope.quaternion}>
              <cylinderGeometry args={[0.008, 0.008, rope.length, 5]} />
              <PropMaterial surface="wood-oak" color="#bfa780" roughness={0.92} sizeM={[1.1, 1.1]} />
            </mesh>
          ))}
          <mesh position={[0, PULLEY_BASKET_RING_LOCAL_Y, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.035, 0.009, 6, 14]} />
            <PropMaterial surface="steel" color="#3a3d40" roughness={0.42} sizeM={[0.7, 0.7]} />
          </mesh>
          <mesh position={[0, 0, 0]} castShadow>
            <cylinderGeometry args={[0.2, 0.14, 0.24, 14, 1, true]} />
            <PropMaterial surface="wood-oak" color="#a67c4e" roughness={0.86} side={THREE.DoubleSide} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[0, -0.11, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.145, 0.145, 0.02, 14]} />
            <PropMaterial surface="wood-oak" color="#8a6544" roughness={0.88} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[0, 0.12, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <torusGeometry args={[0.2, 0.018, 8, 20]} />
            <PropMaterial surface="wood-oak" color="#7a5638" roughness={0.84} sizeM={[1.1, 1.1]} />
          </mesh>
          {[
            [-0.07, 0.1, 0.03, '#b5533c'],
            [0.06, 0.11, -0.04, '#c96f4a'],
            [0.01, 0.13, 0.08, '#8a9a5b'],
          ].map(([px, py, pz, col], i) => (
            <mesh key={`basket-load-${i}`} position={[px as number, py as number, pz as number]} castShadow>
              <sphereGeometry args={[0.055, 10, 8]} />
              <PropMaterial surface="ceramic" color={col as string} roughness={0.7} sizeM={[0.4, 0.4]} />
            </mesh>
          ))}
        </group>
      </group>
    );
  }

  if (def.kind === 'armillary') {
    return (
      <group
        position={[def.x, y, def.z]}
        onClick={makeClickHandler(() => triggerWorldMechanism(def.id))}
        {...POINTER_HANDLERS}
      >
        <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.18, 0.28, 0.88, 12]} />
          <PropMaterial surface="stone" color="#8f9aa8" roughness={0.82} sizeM={[1.6, 1.6]} />
        </mesh>
        <group ref={animGroupRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 1.18, 0]}>
          <mesh rotation={[0.4, 0, 0]}>
            <torusGeometry args={[0.36, 0.022, 10, 28]} />
            <PropMaterial surface="gold" color="#d4ae5e" roughness={0.28} sizeM={[0.5, 0.5]} />
          </mesh>
          <mesh rotation={[0, 0.65, Math.PI / 2]}>
            <torusGeometry args={[0.31, 0.018, 10, 24]} />
            <PropMaterial surface="gold" color="#c49b4a" roughness={0.3} sizeM={[0.5, 0.5]} />
          </mesh>
          <mesh rotation={[0.9, 0.3, 0.4]}>
            <torusGeometry args={[0.24, 0.016, 8, 22]} />
            <PropMaterial surface="gold" color="#e6c474" roughness={0.25} sizeM={[0.5, 0.5]} />
          </mesh>
          <mesh>
            <sphereGeometry args={[0.075, 14, 10]} />
            <PropMaterial surface="crystal" color="#9fd3ff" roughness={0.2} emissive={isActive ? '#70b8ff' : '#325a88'} emissiveIntensity={isActive ? 1.45 : 0.35} glowKind="magic-rune" />
          </mesh>
        </group>
      </group>
    );
  }

  if (def.kind === 'mist-valve') {
    return (
      <group
        position={[def.x, y, def.z]}
        onClick={makeClickHandler(() => triggerWorldMechanism(def.id))}
        {...POINTER_HANDLERS}
      >
        <mesh position={[0, 0.84, 0]} castShadow>
          <cylinderGeometry args={[0.045, 0.055, 1.68, 10]} />
          <PropMaterial surface="brass" color="#b38847" roughness={0.32} sizeM={[0.6, 0.6]} />
        </mesh>
        {/* Düsenleiste über den Orchideen: Quelle des Sprühnebels */}
        <mesh position={[0, SPRAY_MIST_NOZZLE_Y + 0.07, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.032, 0.032, 1.72, 10]} />
          <PropMaterial surface="brass" color="#b38847" roughness={0.3} sizeM={[0.6, 0.6]} />
        </mesh>
        {SPRAY_MIST_NOZZLE_X.map((nx) => (
          <mesh key={`mist-nozzle-${nx}`} position={[nx, SPRAY_MIST_NOZZLE_Y + 0.02, 0]} rotation={[Math.PI, 0, 0]}>
            <coneGeometry args={[0.035, 0.09, 10]} />
            <PropMaterial surface="gold" color="#c99b4f" roughness={0.28} sizeM={[0.5, 0.5]} />
          </mesh>
        ))}
        <group ref={animGroupRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.92, 0.08]}>
          <mesh>
            <torusGeometry args={[0.16, 0.024, 10, 20]} />
            <PropMaterial surface="gold" color="#c99b4f" roughness={0.28} sizeM={[0.5, 0.5]} />
          </mesh>
          <mesh>
            <boxGeometry args={[0.28, 0.032, 0.028]} />
            <PropMaterial surface="gold" color="#c99b4f" roughness={0.28} sizeM={[0.5, 0.5]} />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <boxGeometry args={[0.28, 0.032, 0.028]} />
            <PropMaterial surface="gold" color="#c99b4f" roughness={0.28} sizeM={[0.5, 0.5]} />
          </mesh>
        </group>
        <SprayMistParticles active={isActive} />
      </group>
    );
  }

  if (def.kind === 'waterwheel') {
    const waterLocalY = -0.18 - y;
    const axleLocalY = 0.62 - y;
    const flumeStartY = 1.72 - y;
    const flumeEndY = 1.64 - y;
    const flumeMidY = (flumeStartY + flumeEndY) * 0.5;
    const flumeLen = 2.68; // spans z = +1.12 (headwall) to z = -1.56 (spout lip)
    const flumeMidZ = -0.22;
    // Negative: rotation.x > 0 would drop the +z (headwall) end; the channel
    // must slope down from the head pool toward the spout lip.
    const flumeTiltX = -Math.atan2(flumeStartY - flumeEndY, flumeLen);

    return (
      <group
        position={[def.x, y, def.z]}
        onClick={makeClickHandler(() => triggerWorldMechanism(def.id))}
        {...POINTER_HANDLERS}
      >
        {/* Sluice Control Post anchored in Stone Masonry Pad on Dry Bank */}
        <group position={[0, 0, 0]}>
          <mesh position={[0, 0.02, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.24, 0.3, 0.38, 10]} />
            <PropMaterial surface="stone" color="#6e7278" roughness={0.88} sizeM={[1.6, 1.6]} />
          </mesh>
          <mesh position={[0, 0.62, 0]} castShadow>
            <boxGeometry args={[0.26, 0.96, 0.26]} />
            <PropMaterial surface="wood-oak" color="#5e412a" roughness={0.86} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[0.14, 0.72, 0]}>
            <boxGeometry args={[0.04, 0.42, 0.12]} />
            <PropMaterial surface="steel" color="#2d3034" roughness={0.4} sizeM={[0.7, 0.7]} />
          </mesh>
          {/* Pfostenkappe gegen Regen + Eisenband */}
          <mesh position={[0, 1.14, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[0.21, 0.14, 4]} />
            <PropMaterial surface="wood-oak" color="#4c3524" roughness={0.84} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[0, 0.98, 0]}>
            <boxGeometry args={[0.28, 0.05, 0.28]} />
            <PropMaterial surface="steel" color="#2d3034" roughness={0.4} sizeM={[0.7, 0.7]} />
          </mesh>
          <group position={[0.16, 0.78, 0]} rotation={[isActive ? 0.38 : -0.38, 0, 0]}>
            <mesh position={[0, 0.18, 0]} castShadow>
              <cylinderGeometry args={[0.02, 0.025, 0.42, 8]} />
              <PropMaterial surface="steel" color="#35383d" roughness={0.35} sizeM={[0.7, 0.7]} />
            </mesh>
            <mesh position={[0, 0.38, 0]}>
              <sphereGeometry args={[0.045, 8, 8]} />
              <PropMaterial surface="wood-oak" color="#845934" roughness={0.75} sizeM={[1.1, 1.1]} />
            </mesh>
          </group>
        </group>

        {/* Shore-Side Stone Foundation & Timber A-Frame Axle Support (z = -1.04) */}
        <group position={[0, 0, -1.04]}>
          <mesh position={[0, waterLocalY - 0.1, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.78, 0.56, 0.36]} />
            <PropMaterial surface="stone" color="#676b70" roughness={0.92} sizeM={[1.6, 1.6]} />
          </mesh>
          {[-1, 1].map((dir) => (
            <mesh
              key={`shore-leg-${dir}`}
              position={[dir * 0.2, (waterLocalY + axleLocalY) * 0.5, 0]}
              rotation={[0, 0, -dir * 0.22]}
              castShadow
            >
              <boxGeometry args={[0.12, axleLocalY - waterLocalY + 0.36, 0.14]} />
              <PropMaterial surface="wood-oak" color="#503724" roughness={0.9} sizeM={[1.1, 1.1]} />
            </mesh>
          ))}
          <mesh position={[0, axleLocalY - 0.22, 0]} castShadow>
            <boxGeometry args={[0.58, 0.09, 0.12]} />
            <PropMaterial surface="wood-oak" color="#5a3d27" roughness={0.88} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[0, axleLocalY, 0]} castShadow>
            <boxGeometry args={[0.22, 0.14, 0.22]} />
            <PropMaterial surface="steel" color="#2c2e32" roughness={0.38} sizeM={[0.7, 0.7]} />
          </mesh>
          {/* Diagonalstreben des A-Bocks + Lagerbolzen */}
          {[-1, 1].map((dir) => (
            <mesh
              key={`shore-brace-${dir}`}
              position={[dir * 0.24, (waterLocalY + axleLocalY) * 0.5 - 0.05, 0.1]}
              rotation={[0, 0, dir * 0.62]}
              castShadow
            >
              <boxGeometry args={[0.07, 0.85, 0.07]} />
              <PropMaterial surface="wood-oak" color="#503724" roughness={0.9} sizeM={[1.1, 1.1]} />
            </mesh>
          ))}
          {[-0.07, 0.07].map((bx, i) => (
            <mesh key={`bearing-bolt-${i}`} position={[bx, axleLocalY + 0.02, 0.12]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.018, 0.018, 0.03, 6]} />
              <PropMaterial surface="steel" color="#45484d" roughness={0.32} sizeM={[0.7, 0.7]} />
            </mesh>
          ))}
        </group>

        {/* Far Stream-Bed Timber Pilings Anchored into Gravel Bed (z = -2.40) */}
        <group position={[0, 0, -2.4]}>
          {[-0.24, 0.24].map((px, pIdx) => {
            const pBottom = waterLocalY - 0.42;
            const pH = axleLocalY - pBottom + 0.06;
            return (
              <mesh key={`piling-${pIdx}`} position={[px, pBottom + pH * 0.5, 0]} castShadow>
                <cylinderGeometry args={[0.068, 0.082, pH, 8]} />
                <PropMaterial surface="wood-oak" color="#422e1e" roughness={0.92} sizeM={[1.1, 1.1]} />
              </mesh>
            );
          })}
          <mesh position={[0, axleLocalY - 0.06, 0]} castShadow>
            <boxGeometry args={[0.6, 0.12, 0.15]} />
            <PropMaterial surface="wood-oak" color="#503724" roughness={0.88} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[0, axleLocalY, 0]} castShadow>
            <boxGeometry args={[0.2, 0.12, 0.2]} />
            <PropMaterial surface="steel" color="#2c2e32" roughness={0.38} sizeM={[0.7, 0.7]} />
          </mesh>
        </group>

        {/* Mossy Dry-Stone Spring Headwall & Mill-Race Weir Feeding the Aqueduct (z = +1.15) */}
        <group position={[0.3, 0, 1.15]}>
          <mesh position={[0, flumeStartY * 0.42, 0.12]} castShadow receiveShadow>
            <boxGeometry args={[0.96, flumeStartY + 0.52, 0.62]} />
            <PropMaterial surface="stone" color="#717772" roughness={0.92} sizeM={[1.6, 1.6]} />
          </mesh>
          {[-0.36, 0.36].map((wx, idx) => (
            <mesh key={`weir-wing-${idx}`} position={[wx, flumeStartY * 0.46, -0.2]} castShadow receiveShadow>
              <boxGeometry args={[0.24, flumeStartY + 0.45, 0.42]} />
              <PropMaterial surface="stone" color="#868e86" roughness={0.85} vertexColors sizeM={[1.6, 1.6]} />
            </mesh>
          ))}
          {/* Steinlagen-Fugen und Moos an der Stirnmauer */}
          {[0.35, 0.7, 1.05].map((t, i) => (
            <mesh key={`headwall-course-${i}`} position={[0, flumeStartY * t, -0.2]} receiveShadow>
              <boxGeometry args={[0.98, 0.025, 0.03]} />
              <PropMaterial surface="foliage" color="#565c55" roughness={0.95} sizeM={[0.9, 0.9]} />
            </mesh>
          ))}
          <mesh position={[-0.32, flumeStartY * 0.3, -0.22]} scale={[1.4, 0.7, 0.4]}>
            <sphereGeometry args={[0.14, 10, 7]} />
            <PropMaterial surface="foliage" color="#5d7d4a" roughness={0.96} sizeM={[0.9, 0.9]} />
          </mesh>
          <mesh position={[0, flumeStartY + 0.04, -0.02]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.28, 16]} />
            <PropMaterial surface="glass" color="#4f9b9d" roughness={0.08} emissive="#6dc5c4" emissiveIntensity={0.28} glowKind="magic-rune" sizeM={[0.45, 0.45]} />
          </mesh>
        </group>

        {/* Hillside spring rock mound behind the headwall: the visible source
            feeding the head pool (jet under a stone lintel), with foam where
            it lands. The spring flows constantly; the sluice only gates how
            much of it the flume takes. */}
        <mesh
          position={[0.3, 0.35, 2.1]}
          geometry={springRockGeos[0]}
          scale={[1.45, 0.8, 1.1]}
          castShadow
          receiveShadow
        >
          <PropMaterial surface="stone" color="#8b948a" roughness={0.8} vertexColors sizeM={[1.6, 1.6]} />
        </mesh>
        <mesh
          position={[0.3, 1.15, 2.02]}
          geometry={springRockGeos[1]}
          rotation={[0, 0.7, 0]}
          scale={[1.3, 1.6, 1.05]}
          castShadow
          receiveShadow
        >
          <PropMaterial surface="stone" color="#929a90" roughness={0.82} vertexColors sizeM={[1.6, 1.6]} />
        </mesh>
        <mesh
          position={[-0.42, 0.55, 1.92]}
          geometry={springRockGeos[2]}
          rotation={[0, 1.9, 0]}
          scale={[0.85, 0.95, 0.8]}
          castShadow
          receiveShadow
        >
          <PropMaterial surface="stone" color="#676d68" roughness={0.92} sizeM={[1.6, 1.6]} />
        </mesh>
        <mesh position={[0.3, 2.08, 2.08]} geometry={springRockGeos[3]} scale={[1.05, 0.3, 0.85]} receiveShadow>
          <PropMaterial surface="stone" color="#7d9a6a" roughness={0.94} vertexColors sizeM={[1.6, 1.6]} />
        </mesh>
        {/* Dark spring mouth + lintel the jet emerges from */}
        <mesh position={[0.3, flumeStartY + 0.34, 1.68]} rotation={[0, Math.PI, 0]} scale={[1, 1.3, 1]}>
          <circleGeometry args={[0.13, 16]} />
          <PropMaterial surface="foliage" color="#22302c" roughness={0.65} sizeM={[0.9, 0.9]} />
        </mesh>
        <mesh position={[0.3, flumeStartY + 0.52, 1.64]} castShadow>
          <boxGeometry args={[0.46, 0.12, 0.32]} />
          <PropMaterial surface="stone" color="#676d68" roughness={0.9} sizeM={[1.6, 1.6]} />
        </mesh>
        <mesh geometry={springJetGeo}>
          <PropMaterial surface="crystal" color="#c2eff4" roughness={0.06} emissive="#8ae0e8" emissiveIntensity={0.5} opacity={0.82} transparent glowKind="magic-rune" />
        </mesh>
        {/* Foam in the head pool where the spring jet lands */}
        <mesh position={[0.3, flumeStartY + 0.055, 1.14]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.09, 0.2, 20]} />
          <meshBasicMaterial
            color="#eafcfc"
            transparent
            opacity={isActive ? 0.4 : 0.62}
            depthWrite={false}
          />
        </mesh>

        {/* Overflow return: excess spring water trickles down the headwall's
            east face into a stone channel that runs back into the brook.
            It runs stronger while the sluice is throttled. */}
        <mesh position={[0.84, 1.12, 1.13]}>
          <boxGeometry args={[0.1, 1.35, 0.16]} />
          <PropMaterial surface="crystal" color="#bfe9ee" roughness={0.08} emissive="#8ae0e8" emissiveIntensity={isActive ? 0.25 : 0.5} opacity={isActive ? 0.35 : 0.72} transparent glowKind="magic-rune" />
        </mesh>
        <group>
          <mesh position={[0.95, 0.14, 0.32]} rotation={[-0.24, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.36, 0.09, 1.85]} />
            <PropMaterial surface="stone" color="#676d68" roughness={0.92} sizeM={[1.6, 1.6]} />
          </mesh>
          {[-0.19, 0.19].map((dx, idx) => (
            <mesh
              key={`overflow-rail-${idx}`}
              position={[0.95 + dx, 0.2, 0.32]}
              rotation={[-0.24, 0, 0]}
              castShadow
            >
              <boxGeometry args={[0.07, 0.15, 1.85]} />
              <PropMaterial surface="stone" color="#5f6660" roughness={0.92} sizeM={[1.6, 1.6]} />
            </mesh>
          ))}
          <mesh position={[0.95, 0.21, 0.32]} rotation={[-Math.PI / 2 - 0.24, 0, 0]}>
            <planeGeometry args={[0.24, 1.8]} />
            <PropMaterial surface="glass" color="#5ca7a8" roughness={0.07} emissive="#7ed2d2" emissiveIntensity={isActive ? 0.3 : 0.48} opacity={isActive ? 0.6 : 0.9} transparent glowKind="magic-rune" sizeM={[0.45, 0.45]} />
          </mesh>
        </group>

        {/* Raised Timber Aqueduct Support Bents rooted on the Bank */}
        <group position={[0.3, 0, -0.25]}>
          {[-0.18, 0.18].map((bx, idx) => {
            const bBottom = waterLocalY - 0.15;
            const bTop = flumeMidY - 0.02;
            const bH = bTop - bBottom;
            return (
              <mesh key={`flume-bent-leg-${idx}`} position={[bx, bBottom + bH * 0.5, 0]} castShadow>
                <boxGeometry args={[0.09, bH, 0.09]} />
                <PropMaterial surface="wood-oak" color="#553a25" roughness={0.88} sizeM={[1.1, 1.1]} />
              </mesh>
            );
          })}
          <mesh position={[0, flumeMidY - 0.05, 0]} castShadow>
            <boxGeometry args={[0.5, 0.09, 0.12]} />
            <PropMaterial surface="wood-oak" color="#62432c" roughness={0.86} sizeM={[1.1, 1.1]} />
          </mesh>
          {/* Kreuzstreben des Gerinne-Bocks */}
          {[-1, 1].map((dir) => (
            <mesh
              key={`bent-brace-${dir}`}
              position={[0, (waterLocalY + flumeMidY) * 0.5, 0.07]}
              rotation={[0, 0, dir * 0.5]}
              castShadow
            >
              <boxGeometry args={[0.06, flumeMidY - waterLocalY - 0.1, 0.06]} />
              <PropMaterial surface="wood-oak" color="#503724" roughness={0.9} sizeM={[1.1, 1.1]} />
            </mesh>
          ))}
        </group>

        {/* Elevated Wooden Flume Channel Feeding Upper-Forward (+X) Wheel Buckets */}
        <group position={[0.3, flumeMidY, flumeMidZ]}>
          <mesh rotation={[flumeTiltX, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.34, 0.05, flumeLen]} />
            <PropMaterial surface="wood-oak" color="#5c3f29" roughness={0.84} sizeM={[1.1, 1.1]} />
          </mesh>
          {[-0.16, 0.16].map((sx, sIdx) => (
            <mesh key={`flume-side-${sIdx}`} position={[sx, 0.11, 0]} rotation={[flumeTiltX, 0, 0]} castShadow>
              <boxGeometry args={[0.04, 0.24, flumeLen]} />
              <PropMaterial surface="wood-oak" color="#67472f" roughness={0.84} sizeM={[1.1, 1.1]} />
            </mesh>
          ))}
          <mesh
            ref={flumeWaterRef} name={STATIC_BATCH_ROOT_NAME}
            position={[0, 0.045, 0]}
            rotation={[-Math.PI / 2 + flumeTiltX, 0, 0]}
          >
            <planeGeometry args={[0.26, flumeLen - 0.04]} />
            <PropMaterial surface="glass" color="#5ca7a8" roughness={0.07} emissive="#7ed2d2" emissiveIntensity={isActive ? 0.42 : 0.26} opacity={0.88} transparent glowKind="magic-rune" sizeM={[0.45, 0.45]} />
          </mesh>
        </group>

        {/* Sluice gate at the flume intake: raised when open, lowered onto
            the stream when throttled (animated in useFrame). */}
        <group position={[0.3, 0, 1.06]}>
          {[-0.24, 0.24].map((dx, idx) => (
            <mesh key={`gate-post-${idx}`} position={[dx, flumeStartY + 0.25, 0]} castShadow>
              <boxGeometry args={[0.07, 0.62, 0.09]} />
              <PropMaterial surface="wood-oak" color="#503724" roughness={0.88} sizeM={[1.1, 1.1]} />
            </mesh>
          ))}
          <mesh position={[0, flumeStartY + 0.58, 0]} castShadow>
            <boxGeometry args={[0.58, 0.08, 0.1]} />
            <PropMaterial surface="wood-oak" color="#5a3d27" roughness={0.88} sizeM={[1.1, 1.1]} />
          </mesh>
        </group>
        <group ref={sluiceGateRef} name={STATIC_BATCH_ROOT_NAME} position={[0.3, flumeStartY + 0.1, 1.06]}>
          <mesh castShadow>
            <boxGeometry args={[0.42, 0.34, 0.05]} />
            <PropMaterial surface="wood-oak" color="#6a482e" roughness={0.85} sizeM={[1.1, 1.1]} />
          </mesh>
          {[-0.1, 0.1].map((dy, idx) => (
            <mesh key={`gate-strap-${idx}`} position={[0, dy, -0.032]}>
              <boxGeometry args={[0.44, 0.045, 0.015]} />
              <PropMaterial surface="steel" color="#2d3034" roughness={0.4} sizeM={[0.7, 0.7]} />
            </mesh>
          ))}
          <mesh position={[0, 0.24, 0]} castShadow>
            <cylinderGeometry args={[0.022, 0.022, 0.16, 8]} />
            <PropMaterial surface="steel" color="#35383d" roughness={0.35} sizeM={[0.7, 0.7]} />
          </mesh>
        </group>

        {/* Realistic Parabolic Falling Water Jet onto Upper-Forward Wheel Buckets */}
        <mesh geometry={spoutGeo}>
          <PropMaterial surface="crystal" color="#c2eff4" roughness={0.06} emissive="#8ae0e8" emissiveIntensity={isActive ? 0.65 : 0.35} opacity={isActive ? 0.86 : 0.72} transparent glowKind="magic-rune" />
        </mesh>

        {/* Secondary Spill Veil from Loaded Descending Buckets into the Creek */}
        <mesh geometry={spillArcGeo}>
          <PropMaterial surface="crystal" color="#d8f5f9" roughness={0.08} emissive="#98e6ee" emissiveIntensity={isActive ? 0.55 : 0.28} opacity={isActive ? 0.78 : 0.58} transparent glowKind="magic-rune" />
        </mesh>

        {/* Falling Water Droplet Cascade along the Descending Rim */}
        <group ref={waterSpillRef} name={STATIC_BATCH_ROOT_NAME} position={[0, waterLocalY, -1.72]}>
          {[0, 1, 2, 3, 4].map((dIdx) => (
            <mesh key={`spill-drop-${dIdx}`} position={[0.76, 0.3, (dIdx - 2) * 0.09]}>
              <sphereGeometry args={[0.042, 6, 6]} />
              <meshBasicMaterial
                color="#e4faff"
                transparent
                opacity={isActive ? 0.78 : 0.52}
                depthWrite={false}
              />
            </mesh>
          ))}
        </group>

        {/* Dynamic Water Foam Wake & Ripples Seated Exactly at Brook Water Surface (-0.18) */}
        <group ref={waterSplashRef} name={STATIC_BATCH_ROOT_NAME} position={[0.16, waterLocalY + 0.015, -1.72]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.26, 0.96, 22]} />
            <meshBasicMaterial
              color="#dcf6ff"
              transparent
              opacity={isActive ? 0.65 : 0.38}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[-0.45, 0.004, 0]} rotation={[-Math.PI / 2, 0, 0]} scale={[1.45, 0.65, 1]}>
            <ringGeometry args={[0.18, 0.62, 18]} />
            <meshBasicMaterial
              color="#d2f2fc"
              transparent
              opacity={isActive ? 0.46 : 0.25}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          {[-0.28, 0.14, 0.58].map((sx, idx) => (
            <mesh key={`splash-${idx}`} position={[sx, 0.08, idx % 2 === 0 ? 0.22 : -0.22]}>
              <sphereGeometry args={[0.05, 6, 6]} />
              <meshBasicMaterial
                color="#e8faff"
                transparent
                opacity={isActive ? 0.72 : 0.44}
                depthWrite={false}
              />
            </mesh>
          ))}
        </group>

        {/* Rotating Wooden Waterwheel Assembly Centered in Stream Channel */}
        <group ref={wheelRef} name={STATIC_BATCH_ROOT_NAME} position={[0, axleLocalY, -1.72]}>
          {/* Central Timber Axle Beam */}
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.085, 0.085, 1.48, 12]} />
            <PropMaterial surface="wood-oak" color="#4e3522" roughness={0.88} sizeM={[1.1, 1.1]} />
          </mesh>

          {/* Shore-side Mill Cogwheel / Pinion Gear on Axle */}
          <group position={[0, 0, 0.52]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.28, 0.28, 0.07, 14]} />
              <PropMaterial surface="wood-oak" color="#6a492f" roughness={0.82} sizeM={[1.1, 1.1]} />
            </mesh>
            {/* Cogwheel Teeth */}
            {Array.from({ length: 12 }, (_, tIdx) => {
              const cAng = (tIdx / 12) * Math.PI * 2;
              return (
                <mesh
                  key={`cog-${tIdx}`}
                  position={[Math.cos(cAng) * 0.3, Math.sin(cAng) * 0.3, 0]}
                  rotation={[0, 0, cAng]}
                  castShadow
                >
                  <boxGeometry args={[0.065, 0.045, 0.068]} />
                  <PropMaterial surface="wood-oak" color="#553a25" roughness={0.84} sizeM={[1.1, 1.1]} />
                </mesh>
              );
            })}
          </group>

          {/* Cast Iron Hub Collars with Bolt Studs */}
          {[-0.3, 0.3].map((hz, hIdx) => (
            <group key={`hub-${hIdx}`} position={[0, 0, hz]}>
              <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.16, 0.16, 0.08, 12]} />
                <PropMaterial surface="steel" color="#2d3034" roughness={0.4} sizeM={[0.7, 0.7]} />
              </mesh>
              {Array.from({ length: 8 }, (_, bIdx) => {
                const bAng = (bIdx / 8) * Math.PI * 2;
                return (
                  <mesh
                    key={`bolt-${bIdx}`}
                    position={[Math.cos(bAng) * 0.13, Math.sin(bAng) * 0.13, (hIdx === 0 ? -0.042 : 0.042)]}
                  >
                    <cylinderGeometry args={[0.015, 0.015, 0.02, 6]} />
                    <PropMaterial surface="steel" color="#45484d" roughness={0.3} sizeM={[0.7, 0.7]} />
                  </mesh>
                );
              })}
            </group>
          ))}

          {/* Dual Concentric Heavy Wooden Rims */}
          {[-0.28, 0.28].map((rz, rIdx) => (
            <group key={`rim-group-${rIdx}`} position={[0, 0, rz]}>
              {/* Outer Torus Rim */}
              <mesh>
                <torusGeometry args={[0.84, 0.048, 8, 28]} />
                <PropMaterial surface="wood-oak" color="#68472f" roughness={0.82} sizeM={[1.1, 1.1]} />
              </mesh>
              {/* Inner Concentric Rim Ring */}
              <mesh>
                <torusGeometry args={[0.54, 0.035, 6, 24]} />
                <PropMaterial surface="wood-oak" color="#583c27" roughness={0.84} sizeM={[1.1, 1.1]} />
              </mesh>
              {/* 8 Radial Timber Spokes connecting Hub to Rim */}
              {Array.from({ length: 8 }, (_, sIdx) => {
                const sAng = (sIdx / 8) * Math.PI * 2;
                return (
                  <mesh
                    key={`spoke-${sIdx}`}
                    position={[Math.cos(sAng) * 0.44, Math.sin(sAng) * 0.44, 0]}
                    rotation={[0, 0, sAng]}
                    castShadow
                  >
                    <boxGeometry args={[0.62, 0.052, 0.048]} />
                    <PropMaterial surface="wood-oak" color="#744f33" roughness={0.82} sizeM={[1.1, 1.1]} />
                  </mesh>
                );
              })}
            </group>
          ))}

          {/* Diagonal Cross-Bracing between the Dual Rims */}
          {Array.from({ length: 8 }, (_, xIdx) => {
            const xAng = (xIdx / 8) * Math.PI * 2 + Math.PI / 8;
            return (
              <mesh
                key={`xbrace-${xIdx}`}
                position={[Math.cos(xAng) * 0.62, Math.sin(xAng) * 0.62, 0]}
                rotation={[0.35, 0, xAng]}
                castShadow
              >
                <boxGeometry args={[0.042, 0.042, 0.58]} />
                <PropMaterial surface="wood-oak" color="#5a3d27" roughness={0.85} sizeM={[1.1, 1.1]} />
              </mesh>
            );
          })}

          {/* 12 Timber Paddle Buckets with Sideboards and Iron Straps */}
          {Array.from({ length: 12 }, (_, pIdx) => {
            const pAng = (pIdx / 12) * Math.PI * 2;
            const px = Math.cos(pAng) * 0.84;
            const py = Math.sin(pAng) * 0.84;
            return (
              <group
                key={`paddle-${pIdx}`}
                position={[px, py, 0]}
                rotation={[0, 0, pAng + 0.18]}
              >
                {/* Main Paddle Board */}
                <mesh castShadow>
                  <boxGeometry args={[0.26, 0.038, 0.62]} />
                  <PropMaterial surface="wood-oak" color="#7f5739" roughness={0.82} sizeM={[1.1, 1.1]} />
                </mesh>
                {/* Bucket Lip Board */}
                <mesh position={[0.11, 0.045, 0]} rotation={[0, 0, 0.45]} castShadow>
                  <boxGeometry args={[0.08, 0.032, 0.62]} />
                  <PropMaterial surface="wood-oak" color="#6a482e" roughness={0.84} sizeM={[1.1, 1.1]} />
                </mesh>
                {/* Side Water Spillboards */}
                {[-0.3, 0.3].map((sz, sideIdx) => (
                  <mesh key={`spill-${sideIdx}`} position={[0.04, 0.045, sz]}>
                    <boxGeometry args={[0.18, 0.09, 0.025]} />
                    <PropMaterial surface="wood-oak" color="#5b3e28" roughness={0.86} sizeM={[1.1, 1.1]} />
                  </mesh>
                ))}
                {/* Eisenband über der Schaufel */}
                <mesh position={[0, 0.026, 0]}>
                  <boxGeometry args={[0.27, 0.012, 0.05]} />
                  <PropMaterial surface="steel" color="#2d3034" roughness={0.42} sizeM={[0.7, 0.7]} />
                </mesh>
              </group>
            );
          })}
        </group>
      </group>
    );
  }

  if (def.kind === 'rune-pillar' || def.kind === 'harmony-crystal' || def.kind === 'forest-rune') {
    const crystalPresentation = getCrystalTogglePresentation(def, isActive);
    const glow =
      def.kind === 'forest-rune'
        ? '#ffd878'
        : def.crystalIndex === 1
          ? '#d69cff'
          : def.crystalIndex === 2
            ? '#84f2c8'
            : '#8ad8ff';
    return (
      <group
        position={[def.x, y, def.z]}
        onClick={makeClickHandler(() => triggerWorldMechanism(def.id))}
        {...POINTER_HANDLERS}
      >
        {/* Gestufter Steinsockel mit Moosfuge */}
        <mesh position={[0, 0.045, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.44, 0.5, 0.09, 9]} />
          <PropMaterial surface="stone" color="#767c7a" roughness={0.92} sizeM={[1.6, 1.6]} />
        </mesh>
        <mesh position={[0, 0.12, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.34, 0.4, 0.07, 9]} />
          <PropMaterial surface="stone" color="#828884" roughness={0.9} sizeM={[1.6, 1.6]} />
        </mesh>
        <mesh position={[0.3, 0.05, 0.18]} scale={[1.3, 0.4, 1]}>
          <sphereGeometry args={[0.1, 10, 7]} />
          <PropMaterial surface="foliage" color="#5d7d4a" roughness={0.96} sizeM={[0.9, 0.9]} />
        </mesh>
        <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.24, 0.32, 0.68, 7]} />
          <PropMaterial surface="stone" color="#6f7a7c" roughness={0.88} sizeM={[1.6, 1.6]} />
        </mesh>
        <mesh position={[0, 0.88, 0]} geometry={crystalGeo} castShadow>
          <PropMaterial surface="crystal" color={glow} roughness={0.14} emissive={glow} emissiveIntensity={crystalPresentation.emissiveIntensity} glowKind="magic-rune" />
        </mesh>
        {crystalPresentation.showHalo && (
          <sprite position={[0, 0.92, 0]} scale={[1.15, 1.15, 1]}>
            <spriteMaterial
              map={haloTex}
              color={glow}
              transparent
              opacity={0.38}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </sprite>
        )}
      </group>
    );
  }

  if (def.kind === 'alcove-switch') {
    // Steinhebel mit verbundener Mechanik (Punkt 8): Der Hebel dreht
    // das Ruinen-Siegel an der Vorderseite auf und spannt Lichtfäden
    // zu fünf flachen Runensteinen zwischen den Bäumen. Vorher bewegte
    // sich nur der Hebel selbst — das versprochene Lichtspiel gab es
    // nicht. Runensteine liegen flach (begehbar, kein Collider nötig)
    // und meiden Stele (+Z) und Kirschbaum (+X).
    const runeStones: Array<[number, number]> = [
      [-1.9, -0.7],
      [-1.2, -1.7],
      [0.4, -2.1],
      [1.9, -1.2],
      [-2.2, 0.6],
    ];
    return (
      <group
        position={[def.x, y, def.z]}
        onClick={makeClickHandler(() => triggerWorldMechanism(def.id))}
        {...POINTER_HANDLERS}
      >
        <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.72, 0.1, 0.6]} />
          <PropMaterial surface="stone" color="#767c74" roughness={0.92} sizeM={[1.6, 1.6]} />
        </mesh>
        <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.56, 0.84, 0.44]} />
          <PropMaterial surface="stone" color="#6e7770" roughness={0.92} sizeM={[1.6, 1.6]} />
        </mesh>
        <mesh position={[0, 0.86, 0]} castShadow>
          <boxGeometry args={[0.64, 0.06, 0.52]} />
          <PropMaterial surface="stone" color="#828884" roughness={0.9} sizeM={[1.6, 1.6]} />
        </mesh>
        {/* Moos und Efeu am Sockel */}
        <mesh position={[-0.24, 0.12, 0.2]} scale={[1.3, 0.45, 1]}>
          <sphereGeometry args={[0.11, 9, 7]} />
          <PropMaterial surface="foliage" color="#5d7d4a" roughness={0.96} sizeM={[0.9, 0.9]} />
        </mesh>
        <mesh position={[0.26, 0.55, -0.18]} scale={[0.7, 1.2, 0.7]}>
          <sphereGeometry args={[0.12, 9, 7]} />
          <PropMaterial surface="foliage" color="#4d6e42" roughness={0.96} sizeM={[0.9, 0.9]} />
        </mesh>
        {/* Ruinen-Siegel: Ring + drehbare Scheibe mit Runenspeichen */}
        <mesh position={[0, 0.5, 0.225]}>
          <torusGeometry args={[0.16, 0.022, 8, 28]} />
          <PropMaterial surface="stone" color="#565c55" roughness={0.9} sizeM={[1.6, 1.6]} />
        </mesh>
        <group ref={sealRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.5, 0.235]}>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.145, 0.145, 0.025, 24]} />
            <PropMaterial surface="stone" color="#7d8a80" roughness={0.88} sizeM={[1.6, 1.6]} />
          </mesh>
          {[0, 1, 2].map((i) => (
            <mesh key={`seal-spoke-${i}`} position={[0, 0, 0.016]} rotation={[0, 0, (i / 3) * Math.PI]}>
              <boxGeometry args={[0.26, 0.028, 0.008]} />
              <primitive object={leverGlowMat} attach="material" />
            </mesh>
          ))}
          <mesh position={[0, 0, 0.02]}>
            <sphereGeometry args={[0.035, 10, 8]} />
            <PropMaterial surface="crystal" color="#79e0c5" emissive={isActive ? '#79e0c5' : '#1b3d35'} emissiveIntensity={isActive ? 1.6 : 0.3} glowKind="magic-rune" />
          </mesh>
        </group>
        {/* Hebel: langer Arm, Holzgriff, Kristallknauf, Gegengewicht,
            Anschlagblöcke an beiden Endlagen */}
        {[-0.34, 0.34].map((pz, i) => (
          <mesh key={`lever-stop-${i}`} position={[0, 0.9, pz]} castShadow>
            <boxGeometry args={[0.16, 0.09, 0.1]} />
            <PropMaterial surface="stone" color="#5d655e" roughness={0.92} sizeM={[1.6, 1.6]} />
          </mesh>
        ))}
        <group ref={animGroupRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.88, 0]}>
          <mesh position={[0, 0.2, 0]} castShadow>
            <cylinderGeometry args={[0.028, 0.038, 0.52, 9]} />
            <PropMaterial surface="steel" color="#4f5459" roughness={0.45} sizeM={[0.7, 0.7]} />
          </mesh>
          <mesh position={[0, 0.38, 0]} castShadow>
            <cylinderGeometry args={[0.042, 0.042, 0.16, 10]} />
            <PropMaterial surface="wood-oak" color="#7a5638" roughness={0.8} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[0, 0.5, 0]}>
            <sphereGeometry args={[0.065, 12, 9]} />
            <PropMaterial surface="crystal" color="#79e0c5" roughness={0.25} emissive={isActive ? '#79e0c5' : '#1b3d35'} emissiveIntensity={isActive ? 1.7 : 0.35} glowKind="magic-rune" />
          </mesh>
          <mesh position={[0, -0.09, 0]} castShadow>
            <sphereGeometry args={[0.07, 10, 8]} />
            <PropMaterial surface="stone" color="#565c55" roughness={0.9} sizeM={[1.6, 1.6]} />
          </mesh>
        </group>
        {/* Runensteine (flach, immer sichtbar) mit Kristallsplittern */}
        {runeStones.map(([rx, rz], i) => (
          <group key={`rune-stone-${i}`} position={[rx, 0, rz]} rotation={[0, i * 1.3, 0]}>
            <mesh
              geometry={runeSlabGeos[i]}
              position={[0, 0.05, 0]}
              castShadow
              receiveShadow
            >
              <PropMaterial surface="stone" color="#8d9a90" roughness={0.9} vertexColors sizeM={[1.6, 1.6]} />
            </mesh>
            <mesh position={[0.05, 0.14, 0.03]} rotation={[0.2, i, -0.15]} geometry={crystalGeo} scale={0.42}>
              <PropMaterial surface="crystal" color="#9af0d8" roughness={0.2} emissive="#58d6b8" emissiveIntensity={isActive ? 1.5 : 0.35} glowKind="magic-rune" />
            </mesh>
          </group>
        ))}
        {/* Lichtspiel: Fäden vom Siegel zu den Runensteinen,
            Bodenring und Lichtpunkte (Fade über leverGlowMat) */}
        <group ref={leverGlowGroupRef} name={STATIC_BATCH_ROOT_NAME} visible={false}>
          {runeStones.map(([rx, rz], i) => {
            const beam = beamBetween([0, 0.52, 0.24], [rx, 0.22, rz]);
            return (
              <mesh key={`lever-beam-${i}`} position={beam.position} quaternion={beam.quaternion}>
                <cylinderGeometry args={[0.012, 0.012, beam.length, 6]} />
                <primitive object={leverGlowMat} attach="material" />
              </mesh>
            );
          })}
          <mesh position={[0, 0.04, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[1.18, 1.3, 40]} />
            <primitive object={leverGlowMat} attach="material" />
          </mesh>
          {runeStones.map(([rx, rz], i) => (
            <sprite key={`lever-mote-${i}`} position={[rx, 0.32, rz]} scale={[0.55, 0.55, 1]}>
              <spriteMaterial
                map={haloTex}
                color="#8ef0d2"
                transparent
                opacity={0.5}
                blending={THREE.AdditiveBlending}
                depthWrite={false}
              />
            </sprite>
          ))}
        </group>
        <pointLight
          ref={leverLightRef}
          position={[0, 0.9, 0.4]}
          color="#8ef0d2"
          intensity={0}
          distance={7}
          decay={1.8}
        />
      </group>
    );
  }

  if (def.kind === 'moon-well') {
    return (
      <SpringSourceProp
        def={def}
        groundY={y}
        isActive={isActive}
        onClick={makeClickHandler(() => triggerWorldMechanism(def.id))}
        pointerHandlers={POINTER_HANDLERS}
      />
    );
  }

  // Mondspiegel-Becken / Bachufer-Marker: steinernes Becken mit
  // Wasserfläche und Wellenringen statt Zylinder mit Leuchtkugel.
  return (
    <group
      position={[def.x, y, def.z]}
      onClick={makeClickHandler(() => triggerWorldMechanism(def.id))}
      {...POINTER_HANDLERS}
    >
      <ShoreBasinModel
        kind={def.kind === 'moon-fountain' ? 'moon-fountain' : 'water-touch'}
        active={isActive}
      />
    </group>
  );
}

function InteractiveSeatProp({ def }: { def: InteractiveSeatDef }) {
  const sitOnTarget = useGameStore((s) => s.sitOnTarget);
  const boatRef = useRef<THREE.Group>(null);

  const y = useMemo(
    () => resolvePropWorldY(def.areaId, def.seatX, def.seatZ, { absoluteY: def.absoluteY }),
    [def],
  );

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (boatRef.current) {
      boatRef.current.position.y =
        getCurrentWaterLevelOffset() + getRowboatBobOffset(t);
      boatRef.current.rotation.z = getRowboatRollAngle(t);
    }
  });

  const handleSit = makeClickHandler(
    () => {
      const waterShift = def.kind === 'rowboat' ? getCurrentWaterLevelOffset() : 0;
      sitOnTarget({
        label: def.title,
        seatX: def.seatX,
        seatY: y + def.seatYOffset + waterShift,
        seatZ: def.seatZ,
        seatYaw: def.seatYaw,
        returnX: def.returnX,
        returnZ: def.returnZ,
      });
    },
    { propY: y },
  );

  if (def.kind === 'rowboat') {
    return (
      <group position={[def.seatX, y, def.seatZ]} onClick={handleSit} {...POINTER_HANDLERS}>
        {/* Wooden pier post & bank jetty */}
        <mesh position={[0, 0.14, 1.2]} castShadow receiveShadow>
          <boxGeometry args={[1.05, 0.12, 0.88]} />
          <PropMaterial surface="wood-oak" color="#78583b" roughness={0.84} sizeM={[1.1, 1.1]} />
        </mesh>
        {[-0.36, -0.12, 0.12, 0.36].map((px, i) => (
          <mesh key={`jetty-plank-${i}`} position={[px, 0.208, 1.2]} receiveShadow>
            <boxGeometry args={[0.2, 0.02, 0.86]} />
            <PropMaterial surface="wood-oak" color={i % 2 === 0 ? '#8a6544' : '#7d5a3c'} roughness={0.84} sizeM={[1.1, 1.1]} />
          </mesh>
        ))}
        {[[-0.45, 1.55], [0.45, 1.55], [0.45, 0.85]].map(([px, pz], i) => (
          <mesh key={`jetty-post-${i}`} position={[px, 0.05, pz]} castShadow>
            <cylinderGeometry args={[0.055, 0.07, 0.85, 10]} />
            <PropMaterial surface="wood-oak" color="#5b402a" roughness={0.86} sizeM={[1.1, 1.1]} />
          </mesh>
        ))}
        {/* Mooring post extended down into the channel bed so it does
            not float above the water now that the group sits at the
            water surface instead of the bed. */}
        <mesh
          position={[
            ROWBOAT_MOORING_POST.x,
            ROWBOAT_MOORING_POST.centerY,
            ROWBOAT_MOORING_POST.z,
          ]}
          castShadow
        >
          <cylinderGeometry args={[0.06, 0.075, ROWBOAT_MOORING_POST.height, 10]} />
          <PropMaterial surface="wood-oak" color="#5b402a" roughness={0.86} sizeM={[1.1, 1.1]} />
        </mesh>
        {/* Echtes Ruderboot (Punkt 10): gelofteter Plankenrumpf,
            Duchten, Spanten, Dollen und zwei Ruder statt Box-Rumpf.
            Bobbing und Sitzfunktion unverändert. */}
        <group ref={boatRef} name={STATIC_BATCH_ROOT_NAME} rotation={[0, def.seatYaw, 0]}>
          <RowboatProp />
        </group>
      </group>
    );
  }

  if (def.kind === 'hammock') {
    // Die Matte selbst rendert die Baumhaus-Szenerie (eine einzige
    // Konstruktion mit Pfosten/Kollisionen). Hier nur der unsichtbare
    // Klickbereich ueber der Liegeflaeche, damit kein zweites,
    // quer stehendes Duplikat entsteht.
    return (
      <group position={[def.seatX, y, def.seatZ]} onClick={handleSit} {...POINTER_HANDLERS}>
        <mesh position={[0, 0.5, 0]} visible={false}>
          <boxGeometry args={[0.8, 0.7, 1.5]} />
          <meshBasicMaterial />
        </mesh>
      </group>
    );
  }

  if (def.kind === 'toadstool-seat') {
    return (
      <group position={[def.seatX, y, def.seatZ]} onClick={handleSit} {...POINTER_HANDLERS}>
        <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.16, 0.22, 0.36, 12]} />
          <PropMaterial surface="parchment" color="#ece1ce" roughness={0.88} sizeM={[0.6, 0.6]} />
        </mesh>
        <mesh
          position={[0, TOADSTOOL_CAP.centerY, 0]}
          scale={[TOADSTOOL_CAP.scaleX, TOADSTOOL_CAP.scaleY, TOADSTOOL_CAP.scaleZ]}
          castShadow
        >
          <sphereGeometry args={[TOADSTOOL_CAP.radius, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52]} />
          <PropMaterial surface="ceramic" color="#c65864" roughness={0.62} sizeM={[0.4, 0.4]} />
        </mesh>
        {/* Lamellen, Hutpunkte und Moos am Stiel */}
        <mesh position={[0, 0.37, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.34, 0.035, 8, 24]} />
          <PropMaterial surface="parchment" color="#e3d5bc" roughness={0.9} sizeM={[0.6, 0.6]} />
        </mesh>
        {getToadstoolSpotPlacements().map((spot, i) => (
          <mesh
            key={`spot-${i}`}
            position={spot.position}
            scale={[1, TOADSTOOL_CAP.spotScaleY, 1]}
          >
            <sphereGeometry args={[TOADSTOOL_CAP.spotRadius, 10, 7]} />
            <PropMaterial surface="parchment" color="#f0e7d6" roughness={0.85} sizeM={[0.6, 0.6]} />
          </mesh>
        ))}
        <mesh position={[0.18, 0.03, 0.12]} scale={[1.3, 0.4, 1]}>
          <sphereGeometry args={[0.11, 10, 7]} />
          <PropMaterial surface="foliage" color="#5d7d4a" roughness={0.96} sizeM={[0.9, 0.9]} />
        </mesh>
      </group>
    );
  }

  if (def.kind === 'moss-log') {
    return (
      <group
        position={[def.seatX, y, def.seatZ]}
        rotation={[0, def.seatYaw, 0]}
        onClick={handleSit}
        {...POINTER_HANDLERS}
      >
        <mesh position={[0, 0.22, 0]} rotation={[0, 0, Math.PI / 2]} castShadow receiveShadow>
          <cylinderGeometry args={[0.22, 0.26, 1.52, 14]} />
          <PropMaterial surface="bark" color="#5c4632" roughness={0.92} sizeM={[0.9, 0.9]} />
        </mesh>
        <mesh position={[-0.25, 0.39, 0]} scale={[1.2, 0.35, 0.85]}>
          <sphereGeometry args={[0.24, 10, 8]} />
          <PropMaterial surface="foliage" color="#58844c" roughness={0.94} sizeM={[0.9, 0.9]} />
        </mesh>
        {/* Jahrringe an den Schnittflächen + weitere Moospolster */}
        {[-0.77, 0.77].map((ex, i) => (
          <group key={`log-end-${i}`} position={[ex, 0.22, 0]} rotation={[0, i === 0 ? -Math.PI / 2 : Math.PI / 2, 0]}>
            <mesh>
              <circleGeometry args={[0.21, 18]} />
              <PropMaterial surface="wood-oak" color="#c8a878" roughness={0.88} sizeM={[1.1, 1.1]} />
            </mesh>
            {[0.15, 0.09].map((r, j) => (
              <mesh key={j} position={[0, 0, 0.004]}>
                <torusGeometry args={[r, 0.008, 6, 22]} />
                <PropMaterial surface="wood-oak" color="#9a7a52" roughness={0.9} sizeM={[1.1, 1.1]} />
              </mesh>
            ))}
          </group>
        ))}
        <mesh position={[0.34, 0.4, 0.06]} scale={[1.1, 0.32, 0.8]}>
          <sphereGeometry args={[0.19, 10, 8]} />
          <PropMaterial surface="foliage" color="#4c7a42" roughness={0.94} sizeM={[0.9, 0.9]} />
        </mesh>
      </group>
    );
  }

  // Stone steps, iron bench, birch bench
  const isBirch = def.kind === 'birch-bench';
  const isStone = def.kind === 'stone-steps';
  const frameColor = isBirch ? '#e0d4c2' : isStone ? '#8a94a0' : '#333a3c';
  const slatColor = isBirch ? '#d8c2a3' : isStone ? '#9ea8b4' : '#5a6a60';
  return (
    <group
      position={[def.seatX, y, def.seatZ]}
      rotation={[0, def.seatYaw, 0]}
      onClick={handleSit}
      {...POINTER_HANDLERS}
    >
      {isStone ? (
        <>
          {/* Drei Steinquader als Stufenbank mit Moosfugen */}
          {STONE_STEPS.map((step, i) => (
            <mesh
              key={`step-${i}`}
              position={[step.x, step.centerY, 0]}
              castShadow
              receiveShadow
            >
              <boxGeometry args={[step.width, step.height, step.depth]} />
              <PropMaterial surface="stone" color={i === 1 ? '#98a2ae' : '#8a94a0'} roughness={0.9} sizeM={[1.6, 1.6]} />
            </mesh>
          ))}
          <mesh position={[-0.2, 0.3, 0.16]} scale={[1.4, 0.35, 0.8]}>
            <sphereGeometry args={[0.1, 10, 7]} />
            <PropMaterial surface="foliage" color="#5d7d4a" roughness={0.96} sizeM={[0.9, 0.9]} />
          </mesh>
        </>
      ) : (
        <>
          {/* Bankwangen, Latten-Sitzfläche, Rückenlehne und Armlehnen */}
          {[-0.58, 0.58].map((px, i) => (
            <group key={`bench-side-${i}`} position={[px, 0, 0]}>
              <mesh position={[0, 0.2, 0.16]} castShadow>
                <boxGeometry args={[0.06, 0.4, 0.06]} />
                <PropMaterial surface={isBirch ? 'birch-bark' : 'iron'} color={frameColor} roughness={isBirch ? 0.8 : 0.45} sizeM={[0.5, 0.9]} />
              </mesh>
              <mesh position={[0, 0.42, -0.18]} rotation={[-0.16, 0, 0]} castShadow>
                <boxGeometry args={[0.06, 0.88, 0.06]} />
                <PropMaterial surface={isBirch ? 'birch-bark' : 'iron'} color={frameColor} roughness={isBirch ? 0.8 : 0.45} sizeM={[0.5, 0.9]} />
              </mesh>
              <mesh position={[0, 0.6, 0.02]} castShadow>
                <boxGeometry args={[0.055, 0.04, 0.46]} />
                <PropMaterial surface="wood-oak" color={slatColor} roughness={0.78} sizeM={[1.1, 1.1]} />
              </mesh>
              <mesh position={[0, 0.03, 0]} castShadow>
                <boxGeometry args={[0.08, 0.06, 0.5]} />
                <PropMaterial surface="wood-dark" color={frameColor} roughness={0.6} sizeM={[0.4, 0.4]} />
              </mesh>
            </group>
          ))}
          {[-0.15, 0, 0.15].map((pz, i) => (
            <mesh key={`seat-slat-${i}`} position={[0, 0.42, pz]} castShadow receiveShadow>
              <boxGeometry args={[1.34, 0.045, 0.12]} />
              <PropMaterial surface="wood-oak" color={slatColor} roughness={0.78} sizeM={[1.1, 1.1]} />
            </mesh>
          ))}
          {[0.68, 0.86].map((py, i) => (
            <mesh key={`back-slat-${i}`} position={[0, py, -0.24 - (py - 0.68) * 0.16]} rotation={[-0.16, 0, 0]} castShadow>
              <boxGeometry args={[1.34, 0.13, 0.04]} />
              <PropMaterial surface="wood-oak" color={slatColor} roughness={0.78} sizeM={[1.1, 1.1]} />
            </mesh>
          ))}
          {/* Schraubenköpfe an den Lattenenden */}
          {[-0.58, 0.58].map((px) =>
            [-0.15, 0.15].map((pz) => (
              <mesh key={`bolt-${px}-${pz}`} position={[px, 0.448, pz]}>
                <cylinderGeometry args={[0.014, 0.014, 0.012, 8]} />
                <PropMaterial surface="steel" color="#45484d" roughness={0.35} sizeM={[0.7, 0.7]} />
              </mesh>
            )),
          )}
        </>
      )}
    </group>
  );
}

function InteractiveGatherProp({ def }: { def: InteractiveGatherSpotDef }) {
  const lastAt = useGameStore((s) => s.gatherSpotTimestamps[def.id] ?? 0);
  const gatherWorldSpot = useGameStore((s) => s.gatherWorldSpot);
  const ready = Date.now() >= lastAt + def.cooldownSec * 1000;
  const y = useMemo(() => resolvePropWorldY(def.areaId, def.x, def.z), [def]);

  return (
    <group
      position={[def.x, y, def.z]}
      onClick={makeClickHandler(() => gatherWorldSpot(def.id))}
      {...POINTER_HANDLERS}
    >
      {/* Art-eigenes Beet statt Einheits-Topf mit drei Kugeln für
          alle sieben Arten (Paket D, Objekt-Audit). */}
      <GatherSpotModel kind={def.kind} ready={ready} />
    </group>
  );
}

function InteractivePickupProp({ def }: { def: InteractivePickupItemDef }) {
  const heldWorldItemId = useGameStore((s) => s.heldWorldItemId);
  const placed = useGameStore((s) => s.placedWorldItems[def.id]);
  const pickUpWorldItem = useGameStore((s) => s.pickUpWorldItem);

  if (heldWorldItemId === def.id) {
    return null;
  }

  const x = placed ? placed.x : def.defaultX;
  const z = placed ? placed.z : def.defaultZ;
  const y = placed
    ? placed.y
    : resolvePropWorldY(def.areaId, x, z, {
        absoluteY: def.absoluteY,
        yOffset: def.defaultYOffset,
        insideHouse: def.insideHouse,
      });

  return (
    <group
      position={[x, y, z]}
      onClick={makeClickHandler(() => pickUpWorldItem(def.id), {
        propY: y,
        insideHouse: def.insideHouse,
      })}
      {...POINTER_HANDLERS}
    >
      {/* Ersatzmodelle (Paket D): Lathe-Tasse, Rahmen-Laterne statt
          Leuchtzylinder, Schriftrolle mit Endstäben/Siegel,
          geflochtener Korb statt Box, Gießkanne mit Brausekopf. */}
      {def.kind === 'porcelain-cup' ? (
        <TeacupModel color="#e8efe8" />
      ) : def.kind === 'brass-lantern' ? (
        <BrassLanternModel />
      ) : def.kind === 'star-scroll' ? (
        <group position={[0, 0.045, 0]}>
          <StarScrollModel />
        </group>
      ) : def.kind === 'picnic-basket' ? (
        <WickerBasketModel width={0.36} depth={0.26} height={0.22} />
      ) : (
        <WateringCanModel
          color={def.kind === 'copper-mister' ? '#c27954' : '#c99f50'}
          mister={def.kind === 'copper-mister'}
        />
      )}
    </group>
  );
}

function InteractiveInspectableProp({ def }: { def: InteractiveInspectableDef }) {
  const inspectWorldFeature = useGameStore((s) => s.inspectWorldFeature);
  const rockGeo = useMemo(
    () =>
      createOrganicBoulderGeometry(def.id.length * 13 + 7, 0.44, 3, {
        kind: rockKindForArea(def.areaId),
        archetype: 'dome',
      }),
    [def.id, def.areaId],
  );
  const thresholdGeos = useMemo(
    () =>
      [5.3, 10.8, 16.2].map((seed) =>
        createFlatSlabGeometry(seed, 0.19, 0.17, 0.07, {
          kind: rockKindForArea(def.areaId),
        }),
      ),
    [def.areaId],
  );
  const detailTier = useMemo(() => currentArchitectureDetailTier(), []);
  const crystalGeo = useMemo(() => createBrilliantCrystalGeometry(0.11, 0.34), []);

  useEffect(() => {
    return () => {
      rockGeo.dispose();
      thresholdGeos.forEach((geo) => geo.dispose());
      crystalGeo.dispose();
    };
  }, [rockGeo, thresholdGeos, crystalGeo]);

  const y = useMemo(
    () =>
      resolvePropWorldY(def.areaId, def.x, def.z, {
        absoluteY: def.absoluteY,
        yOffset: def.yOffset,
      }),
    [def],
  );

  const onInspect = makeClickHandler(() => inspectWorldFeature(def.id), {
    propY: y,
    insideHouse: def.insideHouse,
  });

  if (def.kind === 'telescope' || def.kind === 'spyglass' || def.kind === 'binoculars') {
    // Hochwertiges Teleskop-Modell (Paket C) statt der alten
    // Zylinder-Modelle. Blickrichtungen: Sternwarten-Teleskop wie
    // bisher nach Nordwest zum Himmel, Ausguckrohr nach Osten ueber
    // die Baumkronen, Panorama-Fernglas nach Nordost ins Tal.
    const variant: TelescopeVariant =
      def.kind === 'telescope'
        ? 'observatory'
        : def.kind === 'spyglass'
          ? 'spyglass'
          : 'panorama';
    const rotationY =
      def.kind === 'telescope' ? -2.49 : def.kind === 'spyglass' ? Math.PI / 2 : 2.36;
    return (
      <group position={[def.x, y, def.z]} onClick={onInspect} {...POINTER_HANDLERS}>
        <TelescopeProp variant={variant} rotationY={rotationY} />
      </group>
    );
  }

  if (def.kind === 'sundial') {
    return (
      <group position={[def.x, y, def.z]} onClick={onInspect} {...POINTER_HANDLERS}>
        <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.14, 0.2, 0.72, 14]} />
          <PropMaterial surface="stone" color="#cbcac0" roughness={0.82} sizeM={[1.6, 1.6]} />
        </mesh>
        <mesh position={[0, 0.75, 0]} castShadow>
          <cylinderGeometry args={[0.32, 0.32, 0.06, 18]} />
          <PropMaterial surface="gold" color="#c9a555" roughness={0.32} sizeM={[0.5, 0.5]} />
        </mesh>
        <mesh position={[0, 0.84, 0]} rotation={[0.45, 0, 0]} castShadow>
          <boxGeometry args={[0.02, 0.18, 0.16]} />
          <PropMaterial surface="brass" color="#b38840" roughness={0.34} sizeM={[0.6, 0.6]} />
        </mesh>
        {/* Sockelstufe, Kapitellring und Stundenmarken */}
        <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.3, 0.36, 0.08, 14]} />
          <PropMaterial surface="stone" color="#b8b5aa" roughness={0.88} sizeM={[1.6, 1.6]} />
        </mesh>
        <mesh position={[0, 0.68, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[0.17, 0.028, 8, 20]} />
          <PropMaterial surface="stone" color="#cbcac0" roughness={0.85} sizeM={[1.6, 1.6]} />
        </mesh>
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return (
            <mesh key={`hour-${i}`} position={[Math.cos(a) * 0.26, 0.785, Math.sin(a) * 0.26]} rotation={[0, -a, 0]}>
              <boxGeometry args={[0.045, 0.012, 0.014]} />
              <PropMaterial surface="brass" color="#6e5a33" roughness={0.4} sizeM={[0.6, 0.6]} />
            </mesh>
          );
        })}
        <mesh position={[0.22, 0.03, 0.16]} scale={[1.3, 0.4, 1]}>
          <sphereGeometry args={[0.09, 10, 7]} />
          <PropMaterial surface="foliage" color="#5d7d4a" roughness={0.96} sizeM={[0.9, 0.9]} />
        </mesh>
      </group>
    );
  }

  if (def.kind === 'easel') {
    // Dreibein-Staffelei: Vorderbeine lehnen zurueck, Stuetzbein steht
    // dahinter, Bild ruht geneigt auf der Ablageleiste. Fußhöhen
    // folgen dem Gelaende an jedem Fuss, damit nichts schwebt/einsinkt.
    const cosR = Math.cos(EASEL_ROT_Y);
    const sinR = Math.sin(EASEL_ROT_Y);
    const footY = (lx: number, lz: number) => {
      const wx = def.x + lx * cosR + lz * sinR;
      const wz = def.z - lx * sinR + lz * cosR;
      return getAreaHeight(def.areaId, wx, wz) - y - 0.015;
    };
    const legColor = '#7d583a';
    const frontLegs = EASEL_FRONT_FEET.map((foot, i) => {
      const top = EASEL_FRONT_TOPS[i];
      return beamBetween(
        [foot.x, footY(foot.x, foot.z), foot.z],
        [top.x, top.y, top.z],
      );
    });
    const rearLeg = beamBetween(
      [EASEL_REAR_FOOT.x, footY(EASEL_REAR_FOOT.x, EASEL_REAR_FOOT.z), EASEL_REAR_FOOT.z],
      [EASEL_REAR_TOP.x, EASEL_REAR_TOP.y, EASEL_REAR_TOP.z],
    );
    // Querstrebe zwischen den Vorderbeinen + Spreizsicherung zum Stuetzbein
    const crossBar = beamBetween([-0.3, 0.42, 0.045], [0.3, 0.42, 0.045]);
    const spreader = beamBetween([0, 0.42, 0.045], [0, 0.55, -0.32]);
    const canvasZ =
      getEaselFrontPlaneZ(EASEL_CANVAS.centerY) + EASEL_CANVAS.frontOffset;
    // Ablage-Oberkante exakt an der geneigten Rahmenunterkante
    const trayY = getEaselTrayCenterY();
    const trayZ = canvasZ + 0.05;
    // Konsolen von der Ablage zu den Vorderbeinen
    const trayBrackets = [-1, 1].map((sd) =>
      beamBetween(
        [sd * 0.3, trayY - 0.01, trayZ + 0.02],
        [sd * 0.315, 0.42, getEaselFrontPlaneZ(0.42)],
      ),
    );
    // Oberklemme: Arm vom Kopfbolzen zur Rahmenoberkante + Klemmbacke
    const clampArm = beamBetween(
      [0, 1.27, -0.09],
      [0, getEaselCanvasFrameTopY() + 0.015, getEaselCanvasFrameTopFrontZ() - 0.01],
    );
    return (
      <group
        position={[def.x, y, def.z]}
        rotation={[0, EASEL_ROT_Y, 0]}
        onClick={onInspect}
        {...POINTER_HANDLERS}
      >
        {frontLegs.map((leg, i) => (
          <mesh key={`easel-front-${i}`} position={leg.position} quaternion={leg.quaternion} castShadow>
            <cylinderGeometry args={[0.024, 0.03, leg.length, 8]} />
            <PropMaterial surface="wood-oak" color={legColor} roughness={0.84} sizeM={[1.1, 1.1]} />
          </mesh>
        ))}
        <mesh position={rearLeg.position} quaternion={rearLeg.quaternion} castShadow>
          <cylinderGeometry args={[0.024, 0.03, rearLeg.length, 8]} />
          <PropMaterial surface="wood-oak" color="#6e4d33" roughness={0.84} sizeM={[1.1, 1.1]} />
        </mesh>
        {/* Flache Fußplatten auf dem Gelände an jedem Bein */}
        {[...EASEL_FRONT_FEET, EASEL_REAR_FOOT].map((foot, i) => (
          <mesh
            key={`easel-foot-${i}`}
            position={[foot.x, footY(foot.x, foot.z) + 0.018, foot.z]}
            castShadow
            receiveShadow
          >
            <cylinderGeometry args={[0.055, 0.065, 0.025, 10]} />
            <PropMaterial surface="wood-oak" color="#5d4128" roughness={0.88} sizeM={[1.1, 1.1]} />
          </mesh>
        ))}
        {/* Gelenkbolzen am Kopf, an dem das Stuetzbein haengt */}
        <mesh position={[0, 1.27, -0.09]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.02, 0.02, 0.62, 8]} />
          <PropMaterial surface="ceramic" color="#4a3524" roughness={0.6} sizeM={[0.4, 0.4]} />
        </mesh>
        <mesh position={crossBar.position} quaternion={crossBar.quaternion} castShadow>
          <cylinderGeometry args={[0.018, 0.018, crossBar.length, 8]} />
          <PropMaterial surface="wood-oak" color={legColor} roughness={0.84} sizeM={[1.1, 1.1]} />
        </mesh>
        <mesh position={spreader.position} quaternion={spreader.quaternion}>
          <cylinderGeometry args={[0.008, 0.008, spreader.length, 6]} />
          <PropMaterial surface="wood-oak" color="#8a6f4d" roughness={0.9} sizeM={[1.1, 1.1]} />
        </mesh>
        {/* Bild mit Rahmen, in der Ebene der Vorderbeine geneigt */}
        <group position={[0, EASEL_CANVAS.centerY, canvasZ]} rotation={[-EASEL_CANVAS_TILT, 0, 0]}>
          <mesh castShadow>
            <boxGeometry args={[EASEL_CANVAS.width, EASEL_CANVAS.height, 0.03]} />
            <PropMaterial surface="parchment" color="#f2ead6" roughness={0.88} sizeM={[0.6, 0.6]} />
          </mesh>
          {[-1, 1].map((sd) => (
            <mesh
              key={`easel-frame-v-${sd}`}
              position={[sd * (EASEL_CANVAS.width / 2 + 0.01), 0, 0.005]}
              castShadow
            >
              <boxGeometry
                args={[
                  EASEL_FRAME.railWidth,
                  EASEL_CANVAS.height + EASEL_FRAME.overhang * 2,
                  EASEL_FRAME.depth,
                ]}
              />
              <PropMaterial surface="wood-oak" color="#6e4d33" roughness={0.82} sizeM={[1.1, 1.1]} />
            </mesh>
          ))}
          {[-1, 1].map((sd) => (
            <mesh
              key={`easel-frame-h-${sd}`}
              position={[0, sd * (EASEL_CANVAS.height / 2 + 0.01), 0.005]}
              castShadow
            >
              <boxGeometry
                args={[
                  EASEL_CANVAS.width + EASEL_FRAME.overhang * 2,
                  EASEL_FRAME.railWidth,
                  EASEL_FRAME.depth,
                ]}
              />
              <PropMaterial surface="wood-oak" color="#6e4d33" roughness={0.82} sizeM={[1.1, 1.1]} />
            </mesh>
          ))}
          {/* Schmale helle Innenleiste (Passepartout-Kante) */}
          {[-1, 1].map((sd) => (
            <mesh
              key={`easel-liner-v-${sd}`}
              position={[sd * (EASEL_CANVAS.width / 2 - 0.012), 0, 0.018]}
            >
              <boxGeometry args={[0.016, EASEL_CANVAS.height - 0.02, 0.012]} />
              <PropMaterial surface="wood-oak" color="#c8a86a" roughness={0.55} sizeM={[1.1, 1.1]} />
            </mesh>
          ))}
          {[-1, 1].map((sd) => (
            <mesh
              key={`easel-liner-h-${sd}`}
              position={[0, sd * (EASEL_CANVAS.height / 2 - 0.012), 0.018]}
            >
              <boxGeometry args={[EASEL_CANVAS.width - 0.02, 0.016, 0.012]} />
              <PropMaterial surface="wood-oak" color="#c8a86a" roughness={0.55} sizeM={[1.1, 1.1]} />
            </mesh>
          ))}
          {/* Keilrahmen-Streben auf der Bildrückseite */}
          <mesh position={[0, 0, -0.022]} castShadow>
            <boxGeometry args={[EASEL_CANVAS.width - 0.06, 0.035, 0.018]} />
            <PropMaterial surface="wood-oak" color="#8a6a48" roughness={0.86} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[0, 0, -0.022]} castShadow>
            <boxGeometry args={[0.035, EASEL_CANVAS.height - 0.06, 0.018]} />
            <PropMaterial surface="wood-oak" color="#8a6a48" roughness={0.86} sizeM={[1.1, 1.1]} />
          </mesh>
          {/* Aquarell: Himmel, Wiese, Birkenstaemme, Kamille */}
          <mesh position={[0, 0.1, 0.017]}>
            <planeGeometry args={[0.56, 0.26]} />
            <PropMaterial surface="parchment" color="#bcd9e8" roughness={0.9} sizeM={[0.6, 0.6]} />
          </mesh>
          <mesh position={[0, -0.13, 0.017]}>
            <planeGeometry args={[0.56, 0.2]} />
            <PropMaterial surface="moss" color="#8eb87c" roughness={0.9} sizeM={[0.8, 0.8]} />
          </mesh>
          {[-0.18, -0.05, 0.14].map((bx, i) => (
            <mesh key={`easel-birch-${i}`} position={[bx, 0.02, 0.019]} rotation={[0, 0, (i - 1) * 0.04]}>
              <planeGeometry args={[0.025, 0.4]} />
              <PropMaterial surface="parchment" color="#f4f1e6" roughness={0.9} sizeM={[0.6, 0.6]} />
            </mesh>
          ))}
          {[-0.22, -0.1, 0.05, 0.2].map((fx, i) => (
            <mesh key={`easel-flower-${i}`} position={[fx, -0.16 - (i % 2) * 0.04, 0.019]}>
              <circleGeometry args={[0.018, 8]} />
              <PropMaterial surface="wood-oak" color="#f2d06b" roughness={0.9} sizeM={[1.1, 1.1]} />
            </mesh>
          ))}
        </group>
        {/* Ablageleiste: Oberkante trägt die Rahmenunterkante,
            Vorderlippe sichert das Bild, Konsolen stützen sie an den
            Vorderbeinen ab. */}
        <mesh position={[0, trayY, trayZ]} castShadow receiveShadow>
          <boxGeometry args={[EASEL_TRAY.width, EASEL_TRAY.thickness, EASEL_TRAY.depth]} />
          <PropMaterial surface="wood-oak" color={legColor} roughness={0.84} sizeM={[1.1, 1.1]} />
        </mesh>
        <mesh
          position={[
            0,
            trayY + EASEL_TRAY.thickness / 2 + EASEL_TRAY.lipHeight / 2 - 0.01,
            trayZ + EASEL_TRAY.depth / 2 - EASEL_TRAY.lipThickness / 2,
          ]}
          castShadow
        >
          <boxGeometry args={[EASEL_TRAY.width, EASEL_TRAY.lipHeight, EASEL_TRAY.lipThickness]} />
          <PropMaterial surface="wood-oak" color="#6e4d33" roughness={0.84} sizeM={[1.1, 1.1]} />
        </mesh>
        {trayBrackets.map((bracket, i) => (
          <mesh
            key={`easel-tray-bracket-${i}`}
            position={bracket.position}
            quaternion={bracket.quaternion}
            castShadow
          >
            <cylinderGeometry args={[0.014, 0.014, bracket.length, 7]} />
            <PropMaterial surface="wood-oak" color="#6e4d33" roughness={0.84} sizeM={[1.1, 1.1]} />
          </mesh>
        ))}
        {/* Oberklemme vom Kopfbolzen auf die Rahmenoberkante */}
        <mesh position={clampArm.position} quaternion={clampArm.quaternion} castShadow>
          <cylinderGeometry args={[0.016, 0.016, clampArm.length, 7]} />
          <PropMaterial surface="wood-oak" color="#6e4d33" roughness={0.84} sizeM={[1.1, 1.1]} />
        </mesh>
        <mesh
          position={[
            0,
            getEaselCanvasFrameTopY() + 0.005,
            getEaselCanvasFrameTopFrontZ() - 0.005,
          ]}
          rotation={[-EASEL_CANVAS_TILT, 0, 0]}
          castShadow
        >
          <boxGeometry args={[0.09, 0.05, 0.035]} />
          <PropMaterial surface="ceramic" color="#4a3524" roughness={0.6} sizeM={[0.4, 0.4]} />
        </mesh>
        {/* Palette neben der Staffelei, flach auf dem Gelände */}
        <group
          position={[
            EASEL_PALETTE.x,
            footY(EASEL_PALETTE.x, EASEL_PALETTE.z) +
              0.015 +
              EASEL_PALETTE.thickness / 2,
            EASEL_PALETTE.z,
          ]}
          rotation={[0, 0.4, 0]}
        >
          <mesh castShadow receiveShadow>
            <cylinderGeometry
              args={[EASEL_PALETTE.radius, EASEL_PALETTE.radius, EASEL_PALETTE.thickness, 16]}
            />
            <PropMaterial surface="wood-oak" color="#c8a878" roughness={0.85} sizeM={[1.1, 1.1]} />
          </mesh>
          {[
            [-0.045, -0.03, '#bcd9e8'],
            [0.0, -0.055, '#8eb87c'],
            [0.05, -0.025, '#f2d06b'],
            [0.035, 0.04, '#c27d6d'],
            [-0.04, 0.045, '#f4f1e6'],
          ].map(([px, pz, col], i) => (
            <mesh
              key={`easel-palette-paint-${i}`}
              position={[px as number, EASEL_PALETTE.thickness / 2 + 0.004, pz as number]}
              scale={[1, 0.35, 1]}
            >
              <sphereGeometry args={[0.02, 10, 7]} />
              <PropMaterial surface="ceramic" color={col as string} roughness={0.45} sizeM={[0.4, 0.4]} />
            </mesh>
          ))}
        </group>
      </group>
    );
  }

  if (def.kind === 'orchid-cloche') {
    const stemBeams = ORCHID_STEM_POINTS.slice(0, -1).map((point, i) =>
      beamBetween(
        [...point] as Vec3Tuple,
        [...ORCHID_STEM_POINTS[i + 1]] as Vec3Tuple,
      ),
    );
    const rootBeams = ORCHID_AERIAL_ROOTS.flatMap((root) =>
      root.slice(0, -1).map((point, i) =>
        beamBetween([...point] as Vec3Tuple, [...root[i + 1]] as Vec3Tuple),
      ),
    );
    const glassWallHeight =
      ORCHID_CLOCHE.glassShoulderY - ORCHID_CLOCHE.glassBottomY;
    const glassDomeScaleY =
      (ORCHID_CLOCHE.glassTopY - ORCHID_CLOCHE.glassShoulderY) /
      ORCHID_CLOCHE.glassRadiusTop;

    return (
      <group position={[def.x, y, def.z]} onClick={onInspect} {...POINTER_HANDLERS}>
        {/* Profilierter Holz-Sockel mit Füßen, Ringen und Paneelen.
            Der bisherige Fußabdruck (Radius 0,30 m) bleibt erhalten. */}
        <mesh
          position={[0, ORCHID_CLOCHE.baseHeight / 2, 0]}
          castShadow
          receiveShadow
        >
          <cylinderGeometry
            args={[
              ORCHID_CLOCHE.baseRadiusTop,
              ORCHID_CLOCHE.baseRadiusBottom,
              ORCHID_CLOCHE.baseHeight,
              20,
            ]}
          />
          <PropMaterial surface="wood-oak" color="#684a33" roughness={0.8} sizeM={[1.1, 1.1]} />
        </mesh>
        {[0.07, 0.6].map((ringY, i) => (
          <mesh
            key={`orchid-base-ring-${i}`}
            position={[0, ringY, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            castShadow
          >
            <torusGeometry args={[i === 0 ? 0.292 : 0.27, 0.016, 8, 28]} />
            <PropMaterial surface="wood-dark" color="#4c3423" roughness={0.82} sizeM={[0.7, 0.7]} />
          </mesh>
        ))}
        {[0, 1, 2, 3].map((i) => {
          const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
          return (
            <mesh
              key={`orchid-foot-${i}`}
              position={[Math.sin(angle) * 0.225, 0.025, Math.cos(angle) * 0.225]}
              castShadow
            >
              <sphereGeometry args={[0.045, 10, 7]} />
              <PropMaterial surface="wood-dark" color="#4c3423" roughness={0.84} sizeM={[0.5, 0.5]} />
            </mesh>
          );
        })}
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => {
          const angle = (i / 8) * Math.PI * 2;
          return (
            <mesh
              key={`orchid-panel-${i}`}
              position={[Math.sin(angle) * 0.272, 0.34, Math.cos(angle) * 0.272]}
              rotation={[0, angle, 0]}
              castShadow
            >
              <boxGeometry args={[0.105, 0.42, 0.018]} />
              <PropMaterial surface="wood-dark" color="#573b28" roughness={0.84} sizeM={[0.7, 0.7]} />
            </mesh>
          );
        })}

        {/* Messingtablett, Orchideentopf und Rindensubstrat */}
        <mesh position={[0, ORCHID_CLOCHE.trayY - 0.015, 0]} castShadow>
          <cylinderGeometry args={[0.27, 0.24, 0.03, 24]} />
          <PropMaterial surface="brass" color="#8a6f3f" roughness={0.34} sizeM={[0.6, 0.6]} />
        </mesh>
        <mesh position={[0, ORCHID_CLOCHE.trayY + 0.02, 0]} castShadow>
          <cylinderGeometry args={[0.175, 0.145, 0.075, 20]} />
          <PropMaterial surface="terracotta" color="#8a5a44" roughness={0.88} sizeM={[0.55, 0.55]} />
        </mesh>
        <mesh position={[0, ORCHID_CLOCHE.soilY + 0.018, 0]} receiveShadow>
          <cylinderGeometry args={[0.16, 0.16, 0.018, 20]} />
          <PropMaterial surface="earth" color="#3d2c20" roughness={0.98} sizeM={[0.55, 0.55]} />
        </mesh>
        {[
          [-0.09, 0.04, 0.4],
          [0.02, -0.1, -0.3],
          [0.1, 0.055, 0.9],
          [-0.035, -0.055, 1.4],
        ].map(([px, pz, rot], i) => (
          <mesh
            key={`orchid-bark-chip-${i}`}
            position={[px, ORCHID_CLOCHE.soilY + 0.032, pz]}
            rotation={[0, rot, 0]}
            castShadow
          >
            <boxGeometry args={[0.055, 0.012, 0.025]} />
            <PropMaterial surface="bark" color="#5d4230" roughness={0.96} sizeM={[0.4, 0.4]} />
          </mesh>
        ))}

        {/* Blätter, Luftwurzeln und gebogener Blütenstängel */}
        {ORCHID_LEAVES.map((leaf, i) => (
          <mesh
            key={`orchid-leaf-${i}`}
            position={[...leaf.position] as Vec3Tuple}
            rotation={[...leaf.rotation] as Vec3Tuple}
            scale={[leaf.length / 2, 0.018, 0.046]}
            castShadow
          >
            <sphereGeometry args={[1, 14, 8]} />
            <PropMaterial surface="foliage" color={i === 1 ? '#47784b' : '#3f6f45'} roughness={0.72} sizeM={[0.5, 0.5]} />
          </mesh>
        ))}
        {rootBeams.map((beam, i) => (
          <mesh
            key={`orchid-root-${i}`}
            position={beam.position}
            quaternion={beam.quaternion}
            castShadow
          >
            <cylinderGeometry args={[0.006, 0.008, beam.length, 7]} />
            <PropMaterial surface="parchment" color="#b9c4a8" roughness={0.9} sizeM={[0.3, 0.3]} />
          </mesh>
        ))}
        {stemBeams.map((beam, i) => (
          <mesh
            key={`orchid-stem-${i}`}
            position={beam.position}
            quaternion={beam.quaternion}
            castShadow
          >
            <cylinderGeometry args={[0.007, 0.009, beam.length, 7]} />
            <PropMaterial surface="foliage" color="#4c7a42" roughness={0.82} sizeM={[0.4, 0.4]} />
          </mesh>
        ))}

        {/* Echte Orchideenblüten statt leuchtender Kristallkugel:
            Sepalen, Petalen, Lippe und Säule je Blüte. */}
        {ORCHID_BLOOMS.map((bloom, bloomIndex) => (
          <group
            key={`orchid-bloom-${bloomIndex}`}
            position={[...bloom.position] as Vec3Tuple}
            rotation={[0.12, bloom.rotationY, -0.08]}
          >
            {[0.35, 2.45, 4.55].map((angle, i) => (
              <mesh
                key={`sepal-${i}`}
                position={[
                  Math.cos(angle) * bloom.radius * 0.52,
                  Math.sin(angle) * bloom.radius * 0.52,
                  -0.008,
                ]}
                rotation={[0, 0, angle]}
                scale={[bloom.radius * 0.68, bloom.radius * 0.3, 0.008]}
                castShadow
              >
                <sphereGeometry args={[1, 12, 8]} />
                <PropMaterial surface="ceramic" color="#d9c8e8" roughness={0.58} sizeM={[0.25, 0.25]} />
              </mesh>
            ))}
            {[1.25, 5.35].map((angle, i) => (
              <mesh
                key={`petal-${i}`}
                position={[
                  Math.cos(angle) * bloom.radius * 0.48,
                  Math.sin(angle) * bloom.radius * 0.48,
                  0.003,
                ]}
                rotation={[0, 0, angle]}
                scale={[bloom.radius * 0.72, bloom.radius * 0.42, 0.009]}
                castShadow
              >
                <sphereGeometry args={[1, 14, 9]} />
                <PropMaterial surface="ceramic" color="#b985d6" roughness={0.52} sizeM={[0.25, 0.25]} />
              </mesh>
            ))}
            <mesh
              position={[0, -bloom.radius * 0.38, 0.012]}
              scale={[bloom.radius * 0.38, bloom.radius * 0.3, 0.012]}
              castShadow
            >
              <sphereGeometry args={[1, 12, 8]} />
              <PropMaterial surface="ceramic" color="#7d4b9e" roughness={0.5} sizeM={[0.2, 0.2]} />
            </mesh>
            <mesh position={[0, 0, 0.016]} castShadow>
              <sphereGeometry args={[bloom.radius * 0.2, 10, 8]} />
              <PropMaterial
                surface="ceramic"
                color="#f2e4ff"
                emissive="#c980ff"
                emissiveIntensity={0.28}
                roughness={0.45}
                sizeM={[0.15, 0.15]}
              />
            </mesh>
          </group>
        ))}

        {/* Gewölbte Glasglocke mit Rand und Knopf statt flachem Zylinder */}
        <mesh
          position={[
            0,
            ORCHID_CLOCHE.glassBottomY + glassWallHeight / 2,
            0,
          ]}
          renderOrder={4}
        >
          <cylinderGeometry
            args={[
              ORCHID_CLOCHE.glassRadiusTop,
              ORCHID_CLOCHE.glassRadiusBottom,
              glassWallHeight,
              28,
              1,
              true,
            ]}
          />
          <PropMaterial surface="glass" color="#e6f7f5" roughness={0.06} opacity={0.3} transparent />
        </mesh>
        <mesh
          position={[0, ORCHID_CLOCHE.glassShoulderY, 0]}
          scale={[1, glassDomeScaleY, 1]}
          renderOrder={4}
        >
          <sphereGeometry
            args={[
              ORCHID_CLOCHE.glassRadiusTop,
              28,
              12,
              0,
              Math.PI * 2,
              0,
              Math.PI / 2,
            ]}
          />
          <PropMaterial surface="glass" color="#e6f7f5" roughness={0.06} opacity={0.3} transparent />
        </mesh>
        <mesh
          position={[0, ORCHID_CLOCHE.glassBottomY + 0.012, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          renderOrder={4}
        >
          <torusGeometry args={[ORCHID_CLOCHE.glassRadiusBottom, 0.008, 8, 32]} />
          <PropMaterial surface="glass" color="#dff3ef" roughness={0.08} opacity={0.55} transparent />
        </mesh>
        <mesh position={[0, ORCHID_CLOCHE.glassTopY + 0.018, 0]} castShadow renderOrder={4}>
          <sphereGeometry args={[0.032, 14, 10]} />
          <PropMaterial surface="glass" color="#e6f7f5" roughness={0.08} opacity={0.6} transparent />
        </mesh>
      </group>
    );
  }

  if (def.kind === 'cave-grotto' || def.kind === 'waterfall-grotto' || def.kind === 'root-hollow' || def.kind === 'hollow-oak') {
    const isWood = def.kind === 'root-hollow' || def.kind === 'hollow-oak';
    return (
      <group position={[def.x, y, def.z]} onClick={onInspect} {...POINTER_HANDLERS}>
        <mesh geometry={rockGeo} scale={[1.35, 0.95, 1.15]} position={[0, 0.36, 0]} castShadow receiveShadow>
          <PropMaterial
            surface={isWood ? 'bark' : 'granite'}
            vertexColors={!isWood}
            color={isWood ? '#5c4432' : '#8b969a'}
            roughness={0.92}
            weathering={0.7}
            sizeM={[1.6, 1.2]}
          />
        </mesh>
        {/* Schwellensteine, Moos und Bogensteine am Eingang */}
        {[-0.3, 0, 0.3].map((px, i) => (
          <mesh
            key={`threshold-${i}`}
            geometry={thresholdGeos[i]}
            position={[px, 0.03, 0.52]}
            rotation={[0, i * 1.1, 0]}
            receiveShadow
            castShadow
          >
            <PropMaterial surface="stone" color={isWood ? '#9a8a74' : '#9aa29a'} roughness={0.9} vertexColors sizeM={[1.6, 1.6]} />
          </mesh>
        ))}
        <mesh position={[-0.42, 0.62, 0.3]} scale={[1.2, 0.5, 0.8]}>
          <sphereGeometry args={[0.16, 10, 7]} />
          <PropMaterial surface="foliage" color="#5d7d4a" roughness={0.96} sizeM={[0.9, 0.9]} />
        </mesh>
        <mesh position={[0.18, 0.45, 0.14]} geometry={crystalGeo}>
          <PropMaterial surface="crystal" color={isWood ? '#ffdf94' : '#8ce3ff'} roughness={0.14} emissive={isWood ? '#ffb95e' : '#56ccf2'} emissiveIntensity={1.15} glowKind="magic-rune" />
        </mesh>
      </group>
    );
  }

  // Archäologie-Ruinen (world/archaeology.ts + monumentRuins.ts):
  // Jeder Fundort hat einen eigenen Entwurf (Punkt 9) statt vier
  // Modelle je zweimal — Bauform, Material, Größe und Verwitterung
  // unterscheiden sich standortfest (deterministisch aus der ID).
  if (
    def.kind === 'ruin-column' ||
    def.kind === 'ruin-arch' ||
    def.kind === 'ruin-tablet' ||
    def.kind === 'ruin-mosaic'
  ) {
    const site = getArchaeologySite(def.id);
    const design = site?.design ?? 'rose-column';
    const weathering = getRuinWeathering(design, def.id);
    // Echte Materialart je Ruinen-Entwurf (Sandstein/Schiefer/
    // Terracotta/Birkenrinde … aus monumentRuins) statt Einheitsstein.
    const stoneMat = (
      <PropMaterial
        surface={weathering.surface}
        color={weathering.tint}
        roughness={0.94}
        weathering={weathering.moss}
        sizeM={[1.4, 1.4]}
      />
    );
    const darkMat = (
      <PropMaterial surface="slate" color="#5d594f" roughness={0.96} weathering={0.7} sizeM={[1.2, 1.2]} />
    );
    // Trümmer + Moos: standortfest gestreut, Menge nach Verwitterung
    const rubble: BoxTransform[] = Array.from({ length: weathering.rubbleCount }, (_, i) => {
      const a = detailHash01(weathering.seed + i * 17) * Math.PI * 2;
      const r = 0.42 + detailHash01(weathering.seed + i * 29) * 0.22;
      return {
        position: [Math.cos(a) * r, 0.04, Math.sin(a) * r] as [number, number, number],
        rotation: [0.15, a * 2, 0.1] as [number, number, number],
        scale: [0.2 - i * 0.02, 0.1, 0.15] as [number, number, number],
        color: i % 2 === 0 ? '#a49d90' : '#8f8a7e',
      };
    });
    const mossCount = Math.round(2 + weathering.moss * 5);
    const mossPatches: BoxTransform[] = Array.from({ length: mossCount }, (_, i) => {
      const a = detailHash01(weathering.seed + 100 + i * 13) * Math.PI * 2;
      const r = 0.18 + detailHash01(weathering.seed + 200 + i * 7) * 0.34;
      return {
        position: [Math.cos(a) * r, 0.09, Math.sin(a) * r] as [number, number, number],
        rotation: [0, a, 0] as [number, number, number],
        scale: [0.28, 0.045, 0.18] as [number, number, number],
        color: i % 2 === 0 ? '#6d8a56' : '#52703f',
      };
    });
    // Mosaik-Tesserae: Sternmuster (Ringe) vs. Bachkiesel-Spirale
    const mosaicItems: BoxTransform[] = [];
    if (design === 'star-mosaic') {
      const step = detailTier === 'full' ? 0.085 : 0.12;
      let idx = 0;
      for (let gx = -5; gx <= 5; gx++) {
        for (let gz = -5; gz <= 5; gz++) {
          const x = gx * step;
          const z = gz * step;
          const r = Math.hypot(x, z);
          const ang = Math.atan2(z, x);
          idx++;
          if (r > 0.42 || idx % 17 === 0) continue;
          const star = Math.abs(Math.sin(ang * 4)) < 0.32 && r > 0.12;
          mosaicItems.push({
            position: [x, 0.145, z],
            rotation: [0, (idx % 5) * 0.06, 0],
            scale: [step * 0.86, 0.025, step * 0.86],
            color: star ? '#d8c98a' : r > 0.3 ? '#7d94b8' : r > 0.17 ? '#c9c2b2' : '#8fae94',
          });
        }
      }
    } else if (design === 'spiral-mosaic') {
      const count = detailTier === 'full' ? 64 : 42;
      for (let i = 0; i < count; i++) {
        const t = i / count;
        const ang = t * Math.PI * 4.6 + 0.6;
        const r = 0.05 + t * 0.4;
        mosaicItems.push({
          position: [Math.cos(ang) * r, 0.055, Math.sin(ang) * r],
          rotation: [0, ang, 0],
          scale: [0.075, 0.035, 0.055],
          color: ['#8fa3a0', '#c9c2b2', '#7d94b8', '#a8b8a4'][i % 4],
        });
      }
    }
    // Boden-Einpassung je Entwurf (Punkt 12): vorher lagen fast alle
    // Ruinen auf denselben vier grauen Platten.
    const baseKind = weathering.baseKind;
    return (
      <group
        position={[def.x, y, def.z]}
        rotation={[0, weathering.rotY, 0]}
        scale={weathering.scale}
        onClick={onInspect}
        {...POINTER_HANDLERS}
      >
        {baseKind === 'slabs' &&
          [-0.27, 0.27].map((px) =>
            [-0.27, 0.27].map((pz) => (
              <mesh key={`slab-${px}-${pz}`} position={[px, 0.04, pz]} receiveShadow castShadow>
                <boxGeometry args={[0.52, 0.09, 0.52]} />
                <PropMaterial surface="stone" color="#7d8474" roughness={0.96} sizeM={[1.6, 1.6]} />
              </mesh>
            )),
          )}
        {baseKind === 'gravel-bed' && (
          <mesh position={[0, 0.025, 0]} receiveShadow>
            <cylinderGeometry args={[0.62, 0.68, 0.05, 18]} />
            <PropMaterial surface="stone" color="#9a8f7a" roughness={0.98} sizeM={[1.6, 1.6]} />
          </mesh>
        )}
        {baseKind === 'stone-ring' &&
          Array.from({ length: 9 }, (_, i) => {
            const a = (i / 9) * Math.PI * 2 + weathering.seed % 1;
            return (
              <mesh
                key={`base-ring-${i}`}
                position={[Math.cos(a) * 0.58, 0.045, Math.sin(a) * 0.58]}
                rotation={[0.08, -a, 0.05]}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[0.2, 0.09, 0.14]} />
                <PropMaterial surface={weathering.surface} color={weathering.tint} roughness={0.95} weathering={weathering.moss} sizeM={[0.5, 0.5]} />
              </mesh>
            );
          })}
        {baseKind === 'earth-mound' && (
          <mesh position={[0, -0.04, 0]} scale={[1.25, 0.32, 1]} receiveShadow>
            <sphereGeometry args={[0.72, 14, 9]} />
            <PropMaterial surface="moss" color="#5d6e52" roughness={0.98} sizeM={[1.2, 0.8]} />
          </mesh>
        )}
        {baseKind === 'wood-deck' &&
          [-0.24, -0.08, 0.08, 0.24].map((px, i) => (
            <mesh key={`base-deck-${i}`} position={[px, 0.03, 0]} receiveShadow castShadow>
              <boxGeometry args={[0.14, 0.045, 0.72]} />
              <PropMaterial surface="wood-oak" color={i % 2 === 0 ? '#7d5a3c' : '#6e4d33'} roughness={0.88} sizeM={[1.1, 1.1]} />
            </mesh>
          ))}
        <InstancedBoxes items={rubble} surface="stone" tint="#a8a296" roughness={0.95} />
        <InstancedBoxes items={mossPatches} surface="moss" tint="#7d9a66" roughness={0.96} castShadow={false} />

        {design === 'rose-column' && (
          <group rotation={[0.04, 0.4, 0.06]}>
            {/* Gebrochene Rosensäule: Basis, kannelierte Trommeln, Kapitell */}
            <mesh position={[0, 0.13, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[0.27, 0.3, 0.1, 16]} />
              {stoneMat}
            </mesh>
            <mesh position={[0, 0.2, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <torusGeometry args={[0.22, 0.035, 8, 22]} />
              {stoneMat}
            </mesh>
            {[0.36, 0.58].map((cy, i) => (
              <group key={`drum-${i}`} position={[0, cy, 0]}>
                <mesh castShadow receiveShadow>
                  <cylinderGeometry args={[0.175 - i * 0.012, 0.19 - i * 0.012, 0.21, 18]} />
                  {stoneMat}
                </mesh>
                <ColumnFluting radius={0.185 - i * 0.012} height={0.2} tier={detailTier} />
              </group>
            ))}
            <mesh position={[0, 0.72, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <torusGeometry args={[0.17, 0.028, 8, 22]} />
              {stoneMat}
            </mesh>
            <mesh position={[0, 0.8, 0]} castShadow>
              <cylinderGeometry args={[0.24, 0.17, 0.1, 16]} />
              {stoneMat}
            </mesh>
            <mesh position={[0, 0.88, 0]} rotation={[0, 0.3, 0.04]} castShadow>
              <boxGeometry args={[0.46, 0.07, 0.46]} />
              {stoneMat}
            </mesh>
            <group position={[0.46, 0.16, 0.2]} rotation={[Math.PI / 2, 0, 0.5]}>
              <mesh castShadow>
                <cylinderGeometry args={[0.15, 0.15, 0.42, 16]} />
                {stoneMat}
              </mesh>
              <ColumnFluting radius={0.152} height={0.4} tier={detailTier} />
            </group>
            {/* Verwittertes Holz-Rankgerüst mit Rosenranken an der Säule */}
            {[-0.3, 0.3].map((px, i) => (
              <mesh key={i} position={[px, 0.55, -0.24]} rotation={[0.18, 0, px * 0.4]} castShadow>
                <cylinderGeometry args={[0.02, 0.025, 1.1, 7]} />
                <PropMaterial surface="wood-oak" color="#6e4e34" roughness={0.9} sizeM={[1.1, 1.1]} />
              </mesh>
            ))}
            {[0.35, 0.65, 0.95].map((cy, i) => (
              <mesh key={i} position={[0, cy, -0.27 + cy * 0.1]} rotation={[0, 0, Math.PI / 2]} castShadow>
                <cylinderGeometry args={[0.014, 0.014, 0.66, 6]} />
                <PropMaterial surface="wood-oak" color="#7d5a3d" roughness={0.9} sizeM={[1.1, 1.1]} />
              </mesh>
            ))}
            {[
              [-0.24, 0.7, -0.16],
              [0.2, 0.92, -0.12],
              [-0.05, 0.45, -0.2],
              [0.28, 0.55, -0.18],
            ].map(([vx, vy, vz], i) => (
              <group key={i} position={[vx, vy, vz]}>
                <mesh scale={[1, 0.75, 1]}>
                  <sphereGeometry args={[0.09, 8, 6]} />
                  <PropMaterial surface="foliage" color="#5d7d4a" roughness={0.95} sizeM={[0.9, 0.9]} />
                </mesh>
                <mesh position={[0.05, 0.05, 0.05]}>
                  <sphereGeometry args={[0.032, 8, 6]} />
                  <PropMaterial surface="ceramic" color="#d98aa6" roughness={0.7} sizeM={[0.4, 0.4]} />
                </mesh>
              </group>
            ))}
          </group>
        )}

        {design === 'stele-figure' && (
          <group rotation={[0.02, -0.2, -0.03]}>
            {/* Quellwächter-Stele: Rechteckstein mit Figur-Relief und Schale */}
            <mesh position={[0, 0.09, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.56, 0.18, 0.4]} />
              {stoneMat}
            </mesh>
            <mesh position={[0, 0.62, -0.04]} castShadow receiveShadow>
              <boxGeometry args={[0.46, 0.92, 0.2]} />
              {stoneMat}
            </mesh>
            <mesh position={[0, 1.12, -0.04]} castShadow>
              <cylinderGeometry args={[0.23, 0.23, 0.2, 14, 1, false, 0, Math.PI]} />
              {stoneMat}
            </mesh>
            {/* Relief-Figur: Kopf, Körper, Arme zur Schale */}
            <mesh position={[0, 0.92, 0.08]} scale={[1, 1.1, 0.45]} castShadow>
              <sphereGeometry args={[0.09, 12, 10]} />
              {darkMat}
            </mesh>
            <mesh position={[0, 0.62, 0.08]} scale={[1, 1.4, 0.4]} castShadow>
              <sphereGeometry args={[0.13, 12, 10]} />
              {darkMat}
            </mesh>
            {[-1, 1].map((sd) => (
              <mesh key={sd} position={[sd * 0.14, 0.58, 0.1]} rotation={[0, 0, sd * 0.7]} castShadow>
                <cylinderGeometry args={[0.03, 0.035, 0.3, 8]} />
                {darkMat}
              </mesh>
            ))}
            {/* Opferschale auf Konsolstein, nie ganz leer */}
            <mesh position={[0, 0.34, 0.16]} castShadow>
              <boxGeometry args={[0.3, 0.08, 0.24]} />
              {stoneMat}
            </mesh>
            <mesh position={[0, 0.42, 0.18]} castShadow>
              <cylinderGeometry args={[0.14, 0.08, 0.08, 14]} />
              {darkMat}
            </mesh>
            <mesh position={[0, 0.455, 0.18]} rotation={[-Math.PI / 2, 0, 0]}>
              <circleGeometry args={[0.115, 14]} />
              <PropMaterial surface="glass" color="#7fc4c9" roughness={0.1} opacity={0.85} transparent />
            </mesh>
            {[0.22, 0.16].map((ly, i) => (
              <mesh key={i} position={[0, ly, 0.065]}>
                <boxGeometry args={[0.3 - i * 0.06, 0.018, 0.008]} />
                {darkMat}
              </mesh>
            ))}
          </group>
        )}

        {design === 'sunken-gateway' && (
          <group rotation={[0, -0.3, 0]}>
            {/* Versunkenes Tor: niedrige Stümpfe, blank polierte Schwelle,
                gefallener Sturz daneben — kein Bogen mehr */}
            <mesh position={[0, 0.05, 0]} receiveShadow castShadow>
              <boxGeometry args={[1.35, 0.1, 0.62]} />
              {stoneMat}
            </mesh>
            <mesh position={[0, 0.105, 0]} receiveShadow>
              <boxGeometry args={[0.5, 0.015, 0.5]} />
              <PropMaterial surface="stone" color="#b8b2a4" roughness={0.35} sizeM={[1.6, 1.6]} />
            </mesh>
            {[-0.44, 0.44].map((px, side) => (
              <group key={side} position={[px, 0, 0]} rotation={[0, 0, side === 0 ? 0.05 : -0.08]}>
                {[0.2, 0.4].map((cy, i) => (
                  <mesh key={i} position={[i % 2 === 0 ? 0.012 : -0.012, cy, 0]} castShadow receiveShadow>
                    <boxGeometry args={[0.28, 0.19, 0.34]} />
                    {stoneMat}
                  </mesh>
                ))}
                <mesh position={[0.04, 0.53, 0.02]} rotation={[0.1, 0.3, 0.12]} castShadow>
                  <boxGeometry args={[0.2, 0.1, 0.24]} />
                  {stoneMat}
                </mesh>
              </group>
            ))}
            <mesh position={[0.15, 0.13, 0.62]} rotation={[0.06, 0.5, 0.04]} castShadow receiveShadow>
              <boxGeometry args={[1.05, 0.24, 0.34]} />
              {stoneMat}
            </mesh>
          </group>
        )}

        {design === 'birch-arch' && (
          <group rotation={[0, -0.35, 0]}>
            {/* Birkenhain-Torbogen: schlanke helle Pfeiler, voller Bogen,
                Höhenmarken der Kinder an der Innenseite */}
            {[-0.44, 0.44].map((px, side) => (
              <group key={side} position={[px, 0, 0]}>
                {[0.18, 0.42, 0.66, 0.88].map((cy, i) => (
                  <mesh key={i} position={[i % 2 === 0 ? 0.01 : -0.01, cy, 0]} castShadow receiveShadow>
                    <boxGeometry args={[0.24, 0.23, 0.3]} />
                    {stoneMat}
                  </mesh>
                ))}
                <mesh position={[0, 1.03, 0]} castShadow>
                  <boxGeometry args={[0.32, 0.09, 0.36]} />
                  {stoneMat}
                </mesh>
              </group>
            ))}
            <group position={[0, 1.06, 0]}>
              <VoussoirArch radius={0.44} depth={0.32} color={weathering.tint} tier={detailTier} />
            </group>
            {[0.35, 0.55, 0.75, 0.92].map((my, i) => (
              <mesh key={i} position={[-0.31, my, 0.08]}>
                <boxGeometry args={[0.015, 0.02, 0.14 - i * 0.015]} />
                {darkMat}
              </mesh>
            ))}
            {/* Birkenrinden-Bänder an einem Pfeiler */}
            {[0.3, 0.62].map((by, i) => (
              <mesh key={i} position={[0.44, by, 0.155]}>
                <boxGeometry args={[0.2, 0.07, 0.012]} />
                <PropMaterial surface="parchment" color="#e6e0d2" roughness={0.85} sizeM={[0.6, 0.6]} />
              </mesh>
            ))}
          </group>
        )}

        {design === 'slate-calendar' && (
          <group rotation={[-0.14, 0.25, 0.02]}>
            {/* Schiefer-Saatkalender auf Holz-A-Stützen, zwölf Mondsicheln */}
            {[-0.2, 0.2].map((px, i) => (
              <mesh key={i} position={[px, 0.32, -0.14]} rotation={[0.35, 0, 0]} castShadow>
                <cylinderGeometry args={[0.025, 0.03, 0.72, 7]} />
                <PropMaterial surface="wood-oak" color="#6e4e34" roughness={0.9} sizeM={[1.1, 1.1]} />
              </mesh>
            ))}
            <mesh position={[0, 0.1, 0.02]} castShadow receiveShadow>
              <boxGeometry args={[0.5, 0.14, 0.26]} />
              {stoneMat}
            </mesh>
            <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.56, 0.76, 0.06]} />
              <PropMaterial surface="stone" color="#4c545e" roughness={0.72} sizeM={[1.6, 1.6]} />
            </mesh>
            {Array.from({ length: 12 }, (_, i) => {
              const col = i % 4;
              const row = Math.floor(i / 4);
              return (
                <group key={i} position={[-0.18 + col * 0.12, 0.72 - row * 0.2, 0.035]}>
                  <mesh rotation={[0, 0, 0.6]}>
                    <torusGeometry args={[0.032, 0.009, 6, 12, Math.PI * 1.25]} />
                    <PropMaterial surface="parchment" color="#d8d2c4" roughness={0.8} sizeM={[0.6, 0.6]} />
                  </mesh>
                  <mesh position={[0.045, -0.03, 0]}>
                    <sphereGeometry args={[0.012, 6, 5]} />
                    <PropMaterial surface="wood-oak" color="#d2a45c" roughness={0.7} sizeM={[1.1, 1.1]} />
                  </mesh>
                </group>
              );
            })}
          </group>
        )}

        {design === 'clay-lectern' && (
          <group rotation={[0, 0.3, 0]}>
            {/* Tontafel der Orchideen-Züchterin auf schrägem Lesepult */}
            <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.4, 0.44, 0.3]} />
              <PropMaterial surface="wood-oak" color="#7a5638" roughness={0.85} sizeM={[1.1, 1.1]} />
            </mesh>
            <mesh position={[0, 0.47, 0.02]} rotation={[-0.5, 0, 0]} castShadow>
              <boxGeometry args={[0.46, 0.04, 0.34]} />
              <PropMaterial surface="wood-oak" color="#8a6544" roughness={0.82} sizeM={[1.1, 1.1]} />
            </mesh>
            <group position={[0, 0.52, 0.03]} rotation={[-0.5, 0, 0]}>
              <mesh castShadow receiveShadow>
                <boxGeometry args={[0.4, 0.035, 0.3]} />
                <PropMaterial surface="stone" color="#b07a56" roughness={0.88} sizeM={[1.6, 1.6]} />
              </mesh>
              {[0.09, 0.03, -0.03].map((lz, i) => (
                <mesh key={i} position={[-0.02 + i * 0.015, 0.021, lz]}>
                  <boxGeometry args={[0.28 - i * 0.04, 0.006, 0.016]} />
                  <PropMaterial surface="terracotta" color="#6e4a34" roughness={0.95} sizeM={[0.55, 0.55]} />
                </mesh>
              ))}
              {/* Gepresster Blütenabdruck */}
              {[0, 1, 2, 3, 4].map((i) => {
                const a = (i / 5) * Math.PI * 2;
                return (
                  <mesh
                    key={i}
                    position={[0.13 + Math.cos(a) * 0.035, 0.021, -0.09 + Math.sin(a) * 0.035]}
                    scale={[1, 0.4, 1]}
                  >
                    <sphereGeometry args={[0.02, 7, 5]} />
                    <PropMaterial surface="ceramic" color="#d98aa6" roughness={0.85} sizeM={[0.4, 0.4]} />
                  </mesh>
                );
              })}
            </group>
            <mesh position={[0, 0.4, 0.19]} castShadow>
              <boxGeometry args={[0.44, 0.035, 0.05]} />
              <PropMaterial surface="wood-oak" color="#6e4f33" roughness={0.85} sizeM={[1.1, 1.1]} />
            </mesh>
          </group>
        )}

        {design === 'star-mosaic' && (
          <group>
            <mesh position={[0, 0.09, 0]} receiveShadow castShadow>
              <cylinderGeometry args={[0.48, 0.52, 0.09, 20]} />
              {stoneMat}
            </mesh>
            <mesh position={[0, 0.145, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <torusGeometry args={[0.46, 0.028, 8, 28]} />
              {darkMat}
            </mesh>
            <InstancedBoxes
              items={mosaicItems}
              surface="stone"
              tint="#d8d2c4"
              roughness={0.62}
              castShadow={false}
            />
          </group>
        )}

        {design === 'spiral-mosaic' && (
          <group>
            {/* Bachkiesel-Spirale, zum Wasser hin offen, ohne Sockelscheibe */}
            <mesh position={[0, 0.025, 0]} receiveShadow>
              <cylinderGeometry args={[0.52, 0.56, 0.05, 20]} />
              <PropMaterial surface="stone" color="#6d7a6e" roughness={0.97} sizeM={[1.6, 1.6]} />
            </mesh>
            <InstancedBoxes
              items={mosaicItems}
              surface="stone"
              tint="#d8d2c4"
              roughness={0.55}
              castShadow={false}
            />
            <mesh position={[0.52, 0.05, 0.18]} rotation={[0.2, 0.8, 0.1]} castShadow>
              <boxGeometry args={[0.18, 0.1, 0.14]} />
              {stoneMat}
            </mesh>
          </group>
        )}
      </group>
    );
  }

  // Signpost / Ranger post
  return (
    <group position={[def.x, y, def.z]} onClick={onInspect} {...POINTER_HANDLERS}>
      <mesh position={[0, 0.58, 0]} castShadow>
        <cylinderGeometry args={[0.045, 0.06, 1.16, 10]} />
        <PropMaterial surface="wood-oak" color="#6e4e34" roughness={0.86} sizeM={[1.1, 1.1]} />
      </mesh>
      <mesh position={[0.08, 0.96, 0]} rotation={[0, 0.25, 0]} castShadow>
        <boxGeometry args={[0.52, 0.14, 0.04]} />
        <PropMaterial surface="wood-oak" color="#9e7852" roughness={0.82} sizeM={[1.1, 1.1]} />
      </mesh>
      <mesh position={[-0.08, 0.76, 0]} rotation={[0, -0.35, 0]} castShadow>
        <boxGeometry args={[0.48, 0.13, 0.04]} />
        <PropMaterial surface="wood-oak" color="#8c6744" roughness={0.82} sizeM={[1.1, 1.1]} />
      </mesh>
      {/* Pfostenkappe, Schildnägel und Steinpackung am Fuß */}
      <mesh position={[0, 1.2, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[0.09, 0.11, 4]} />
        <PropMaterial surface="wood-oak" color="#5c412c" roughness={0.84} sizeM={[1.1, 1.1]} />
      </mesh>
      {[0.96, 0.76].map((py, i) => (
        <mesh key={`sign-nail-${i}`} position={[0, py, 0.035]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.013, 0.013, 0.02, 8]} />
          <PropMaterial surface="steel" color="#3a3d40" roughness={0.42} sizeM={[0.7, 0.7]} />
        </mesh>
      ))}
      {[0, 1.26, 2.51, 3.77, 5.03].map((a, i) => (
        <mesh key={`sign-stone-${i}`} position={[Math.cos(a) * 0.14, 0.035, Math.sin(a) * 0.14]} rotation={[0.2, a, 0.1]} castShadow>
          <boxGeometry args={[0.13, 0.08, 0.1]} />
          <PropMaterial surface="stone" color="#8d897e" roughness={0.92} sizeM={[1.6, 1.6]} />
        </mesh>
      ))}
      <mesh position={[0.16, 0.03, 0.1]} scale={[1.3, 0.4, 1]}>
        <sphereGeometry args={[0.08, 10, 7]} />
        <PropMaterial surface="foliage" color="#5d7d4a" roughness={0.96} sizeM={[0.9, 0.9]} />
      </mesh>
    </group>
  );
}

function InteractivePlaceSpotRing({
  x,
  y,
  z,
  onPlace,
}: {
  x: number;
  y: number;
  z: number;
  onPlace: () => void;
}) {
  const ringRef = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!ringRef.current) return;
    const s = 0.92 + Math.sin(clock.getElapsedTime() * 3.8) * 0.1;
    ringRef.current.scale.setScalar(s);
  });

  return (
    <mesh
      ref={ringRef} name={STATIC_BATCH_ROOT_NAME}
      position={[x, y + 0.025, z]}
      rotation={[-Math.PI / 2, 0, 0]}
      onClick={makeClickHandler(onPlace)}
      {...POINTER_HANDLERS}
    >
      <ringGeometry args={[0.16, 0.24, 24]} />
      <meshBasicMaterial
        color="#ffe082"
        transparent
        opacity={0.78}
        side={THREE.DoubleSide}
      />
    </mesh>
  );
}

export function WorldThemedDecorAndInteractions({
  areaId,
}: {
  areaId: AreaId;
}) {
  const heldWorldItemId = useGameStore((s) => s.heldWorldItemId);
  const placeHeldWorldItemAt = useGameStore((s) => s.placeHeldWorldItemAt);
  // Zustände, die Aussehen/Struktur/Position der Props ändern und
  // deshalb in die Batch-Keys unten gehören (staticBatch.ts).
  const toggledWorldLights = useGameStore((s) => s.toggledWorldLights);
  const openedWorldObjects = useGameStore((s) => s.openedWorldObjects);
  const activatedMechanisms = useGameStore((s) => s.activatedMechanisms);
  const gatherSpotTimestamps = useGameStore((s) => s.gatherSpotTimestamps);
  const placedWorldItems = useGameStore((s) => s.placedWorldItems);

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, [areaId]);

  const lights = useMemo(
    () => INTERACTIVE_LIGHTS.filter((l) => l.areaId === areaId && !l.insideHouse),
    [areaId],
  );
  const openables = useMemo(
    () => INTERACTIVE_OPENABLES.filter((o) => o.areaId === areaId && !o.insideHouse),
    [areaId],
  );
  const mechanisms = useMemo(
    () => INTERACTIVE_MECHANISMS.filter((m) => m.areaId === areaId),
    [areaId],
  );
  const seats = useMemo(
    () => INTERACTIVE_SEATS.filter((s) => s.areaId === areaId),
    [areaId],
  );
  const gathers = useMemo(
    () => INTERACTIVE_GATHER_SPOTS.filter((g) => g.areaId === areaId),
    [areaId],
  );
  const pickups = useMemo(
    () => INTERACTIVE_PICKUPS.filter((p) => p.areaId === areaId),
    [areaId],
  );
  const placeSpots = useMemo(
    () => INTERACTIVE_PLACE_SPOTS.filter((s) => s.areaId === areaId),
    [areaId],
  );
  const inspectables = useMemo(
    () => INTERACTIVE_INSPECTABLES.filter((i) => i.areaId === areaId && !i.insideHouse),
    [areaId],
  );

  // Jedes Prop als eigener StaticBatch: Die vielen Kleinteile je
  // Prop (328 Mesh-Stellen in dieser Datei) mergen zu wenigen
  // Draw-Calls; animierte Gruppen sind als Batch-Wurzeln markiert,
  // Zustandswechsel bauen über den batchKey neu.
  return (
    <group>
      {lights.map((def) => (
        <StaticBatch
          key={def.id}
          batchKey={`${def.id}|${toggledWorldLights[def.id] ?? def.defaultOn ?? true}`}
          cacheId={`themed-${def.id}`}
        >
          <InteractiveLightProp def={def} />
        </StaticBatch>
      ))}
      {openables.map((def) => (
        <StaticBatch
          key={def.id}
          batchKey={`${def.id}|${Boolean(openedWorldObjects[def.id])}`}
          cacheId={`themed-${def.id}`}
        >
          <InteractiveOpenableProp def={def} />
        </StaticBatch>
      ))}
      {mechanisms.map((def) => (
        <StaticBatch
          key={def.id}
          batchKey={`${def.id}|${Boolean(activatedMechanisms[def.id])}`}
          cacheId={`themed-${def.id}`}
        >
          <InteractiveMechanismProp def={def} />
        </StaticBatch>
      ))}
      {seats.map((def) => (
        <StaticBatch key={def.id} batchKey={def.id} cacheId={`themed-${def.id}`}>
          <InteractiveSeatProp def={def} />
        </StaticBatch>
      ))}
      {gathers.map((def) => (
        <StaticBatch
          key={def.id}
          batchKey={`${def.id}|${gatherSpotTimestamps[def.id] ?? 0}`}
          cacheId={`themed-${def.id}`}
        >
          <InteractiveGatherProp def={def} />
        </StaticBatch>
      ))}
      {pickups.map((def) => {
        const placed = placedWorldItems[def.id];
        return (
          <StaticBatch
            key={def.id}
            batchKey={`${def.id}|${heldWorldItemId === def.id}|${placed ? `${placed.x},${placed.y},${placed.z}` : 'default'}`}
          >
            <InteractivePickupProp def={def} />
          </StaticBatch>
        );
      })}
      {inspectables.map((def) => (
        <StaticBatch key={def.id} batchKey={def.id} cacheId={`themed-${def.id}`}>
          <InteractiveInspectableProp def={def} />
        </StaticBatch>
      ))}
      {heldWorldItemId &&
        placeSpots.map((spot) => {
          const sy = resolvePropWorldY(spot.areaId, spot.x, spot.z, {
            absoluteY: spot.absoluteY,
            yOffset: spot.yOffset,
            insideHouse: spot.insideHouse,
          });
          return (
            <InteractivePlaceSpotRing
              key={spot.id}
              x={spot.x}
              y={sy}
              z={spot.z}
              onPlace={() => placeHeldWorldItemAt(spot.id)}
            />
          );
        })}
    </group>
  );
}
