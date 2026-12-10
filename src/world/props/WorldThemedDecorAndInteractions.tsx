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
import { getCurrentWaterLevelOffset } from '../waterLevel';
import {
  ColumnFluting,
  currentArchitectureDetailTier,
  InstancedBoxes,
  RingHandle,
  StrapHinge,
  VoussoirArch,
  type BoxTransform,
} from '../architectureDetail';

const STONE_N = new THREE.Vector2(0.7, 0.7);
const WOOD_N = new THREE.Vector2(0.5, 0.5);
const FOLIAGE_N = new THREE.Vector2(0.45, 0.45);
const BARK_N = new THREE.Vector2(0.75, 0.75);

const POINTER_HANDLERS = {
  onPointerOver: (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    document.body.style.cursor = 'pointer';
  },
  onPointerOut: () => {
    document.body.style.cursor = 'auto';
  },
};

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
  const isOn = useGameStore(
    (s) => s.toggledWorldLights[def.id] ?? (def.defaultOn ?? true),
  );
  const toggleWorldLight = useGameStore((s) => s.toggleWorldLight);
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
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
              <meshStandardMaterial color="#34373c" roughness={0.45} metalness={0.78} />
            </mesh>
          ))}
          <mesh position={[0, 0.44, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.34, 0.16, 0.18, 16]} />
            <meshStandardMaterial color="#9e623f" roughness={0.36} metalness={0.72} />
          </mesh>
          <mesh position={[0, 0.49, 0]}>
            <cylinderGeometry args={[0.25, 0.25, 0.06, 14]} />
            <meshStandardMaterial
              color={isOn ? '#3f2218' : '#2d2b2a'}
              emissive={isOn ? '#ff6a22' : '#000000'}
              emissiveIntensity={isOn ? 1.15 : 0}
              roughness={0.85}
            />
          </mesh>
          {isOn && (
            <>
              <mesh ref={flameRef} position={[0, 0.58, 0]}>
                <coneGeometry args={[0.11, 0.24, 8]} />
                <meshBasicMaterial color="#ffb454" transparent opacity={0.88} />
              </mesh>
              <sprite position={[0, 0.62, 0]} scale={[1.25, 1.25, 1]}>
                <spriteMaterial
                  map={haloTex}
                  color={def.glowColor}
                  transparent
                  opacity={0.44}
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
            <meshStandardMaterial
              color="#7b8078"
              map={stoneTex.map}
              normalMap={stoneTex.normalMap}
              normalScale={STONE_N}
              roughness={0.9}
            />
          </mesh>
          <mesh position={[0, 0.55, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.1, 0.14, 0.64, 8]} />
            <meshStandardMaterial
              color="#868b82"
              map={stoneTex.map}
              normalMap={stoneTex.normalMap}
              normalScale={STONE_N}
              roughness={0.88}
            />
          </mesh>
          <mesh position={[0, 0.94, 0]} castShadow>
            <cylinderGeometry args={[0.18, 0.18, 0.22, 6]} />
            <meshStandardMaterial
              color={isOn ? '#fff2cf' : '#585b59'}
              emissive={isOn ? def.glowColor : '#000000'}
              emissiveIntensity={isOn ? 1.55 : 0}
              roughness={0.35}
            />
          </mesh>
          <mesh position={[0, 1.12, 0]} castShadow>
            <coneGeometry args={[0.29, 0.18, 6]} />
            <meshStandardMaterial color="#676d65" roughness={0.86} />
          </mesh>
          {isOn && (
            <sprite position={[0, 0.94, 0]} scale={[0.92, 0.92, 1]}>
              <spriteMaterial
                map={haloTex}
                color={def.glowColor}
                transparent
                opacity={0.42}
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
            <meshStandardMaterial color="#585a5c" roughness={0.78} metalness={0.3} />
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
            <meshStandardMaterial
              color={def.style === 'iron-post' ? '#363b40' : '#6c4d35'}
              map={def.style === 'iron-post' ? null : woodTex.map}
              normalMap={def.style === 'iron-post' ? null : woodTex.normalMap}
              normalScale={WOOD_N}
              roughness={def.style === 'iron-post' ? 0.42 : 0.84}
              metalness={def.style === 'iron-post' ? 0.72 : 0.05}
            />
          </mesh>
          <mesh position={[0.12, 1.62, 0]} rotation={[0, 0, -0.75]} castShadow>
            <cylinderGeometry args={[0.018, 0.022, 0.32, 8]} />
            <meshStandardMaterial color="#3c4044" roughness={0.5} metalness={0.65} />
          </mesh>
          <mesh position={[0.23, 1.48, 0]} castShadow>
            {def.style === 'paper-lantern' ? (
              <sphereGeometry args={[0.115, 14, 10]} />
            ) : (
              <cylinderGeometry args={[0.085, 0.072, 0.22, 8]} />
            )}
            <meshPhysicalMaterial
              color={isOn ? '#fff6dc' : '#7b8085'}
              emissive={isOn ? def.glowColor : '#000000'}
              emissiveIntensity={isOn ? 1.55 : 0}
              roughness={0.25}
              clearcoat={0.7}
            />
          </mesh>
          <mesh position={[0.23, 1.61, 0]}>
            <coneGeometry args={[0.11, 0.08, 8]} />
            <meshStandardMaterial color="#363a3e" roughness={0.5} metalness={0.65} />
          </mesh>
          {isOn && (
            <sprite position={[0.23, 1.48, 0]} scale={[0.92, 0.92, 1]}>
              <spriteMaterial
                map={haloTex}
                color={def.glowColor}
                transparent
                opacity={0.44}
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
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  const hingeRef = useRef<THREE.Group>(null);
  const lidRef = useRef<THREE.Group>(null);
  const drawerRef = useRef<THREE.Group>(null);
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
      const targetLid = isOpen ? -1.02 : 0;
      lidRef.current.rotation.x = THREE.MathUtils.damp(
        lidRef.current.rotation.x,
        targetLid,
        8,
        dt,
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
            <meshStandardMaterial color="#7d7d74" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.62, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.13, 1.1, 0.13]} />
            <meshStandardMaterial
              color={postColor}
              map={woodTex.map}
              normalMap={woodTex.normalMap}
              normalScale={WOOD_N}
              roughness={0.84}
            />
          </mesh>
          <mesh position={[0, 1.23, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[0.115, 0.13, 4]} />
            <meshStandardMaterial color={postColor} map={woodTex.map} roughness={0.8} />
          </mesh>
          <mesh position={[0.1, 0.03, 0.08]} scale={[1.3, 0.4, 1]}>
            <sphereGeometry args={[0.09, 10, 7]} />
            <meshStandardMaterial color="#5d7d4a" roughness={0.96} />
          </mesh>
        </group>

        <group position={[0.78, 0, 0]}>
          <mesh position={[0, 0.09, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.12, 0.15, 0.18, 10]} />
            <meshStandardMaterial color="#7d7d74" roughness={0.9} />
          </mesh>
          <mesh position={[0, 0.62, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.13, 1.1, 0.13]} />
            <meshStandardMaterial
              color={postColor}
              map={woodTex.map}
              normalMap={woodTex.normalMap}
              normalScale={WOOD_N}
              roughness={0.84}
            />
          </mesh>
          <mesh position={[0, 1.23, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[0.115, 0.13, 4]} />
            <meshStandardMaterial color={postColor} map={woodTex.map} roughness={0.8} />
          </mesh>
          <mesh position={[-0.1, 0.03, -0.07]} scale={[1.3, 0.4, 1]}>
            <sphereGeometry args={[0.09, 10, 7]} />
            <meshStandardMaterial color="#52703f" roughness={0.96} />
          </mesh>
        </group>
        {/* Abgetretener Steinplatten-Weg unter dem Tor */}
        {[-0.42, 0, 0.42].map((px, i) => (
          <mesh key={`gate-slab-${i}`} position={[px, 0.015, (i % 2 === 0 ? 0.05 : -0.05)]} receiveShadow castShadow>
            <cylinderGeometry args={[0.24, 0.27, 0.045, 9]} />
            <meshStandardMaterial color="#8d897e" roughness={0.92} />
          </mesh>
        ))}

        {/* Swinging Hinged Wooden Gate Leaf */}
        <group ref={hingeRef} position={[-0.7, 0.16, 0]}>
          {/* Top & Bottom Horizontal Rails */}
          <mesh position={[0.7, 0.72, 0]} castShadow>
            <boxGeometry args={[1.38, 0.08, 0.05]} />
            <meshStandardMaterial
              color="#7f5c3e"
              map={woodTex.map}
              normalMap={woodTex.normalMap}
              normalScale={WOOD_N}
              roughness={0.82}
            />
          </mesh>
          <mesh position={[0.7, 0.16, 0]} castShadow>
            <boxGeometry args={[1.38, 0.08, 0.05]} />
            <meshStandardMaterial color="#7f5c3e" map={woodTex.map} roughness={0.82} />
          </mesh>
          {/* Diagonal Brace */}
          <mesh position={[0.7, 0.44, 0]} rotation={[0, 0, 0.42]} castShadow>
            <boxGeometry args={[1.38, 0.055, 0.04]} />
            <meshStandardMaterial color="#6e4e35" roughness={0.84} />
          </mesh>
          {/* Vertical Pickets */}
          {[0.18, 0.44, 0.7, 0.96, 1.22].map((px, idx) => (
            <mesh key={idx} position={[px, 0.46, 0]} castShadow>
              <boxGeometry args={[0.09, 0.78 - Math.abs(px - 0.7) * 0.14, 0.035]} />
              <meshStandardMaterial
                color="#8a6544"
                map={woodTex.map}
                normalMap={woodTex.normalMap}
                normalScale={WOOD_N}
                roughness={0.82}
              />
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
              <meshStandardMaterial color="#8a6544" map={woodTex.map} roughness={0.82} />
            </mesh>
          ))}
          <RingHandle position={[1.3, 0.66, 0.055]} radius={0.05} />
          <mesh position={[1.36, 0.74, 0.04]}>
            <boxGeometry args={[0.12, 0.035, 0.045]} />
            <meshStandardMaterial color="#34383c" roughness={0.42} metalness={0.78} />
          </mesh>
        </group>
      </group>
    );
  }

  if (def.kind === 'chest') {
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
        <mesh position={[0, 0.22, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.76, 0.42, 0.46]} />
          <meshStandardMaterial
            color="#6e4b32"
            map={woodTex.map}
            normalMap={woodTex.normalMap}
            normalScale={WOOD_N}
            roughness={0.82}
          />
        </mesh>
        {/* Plankenfugen, Eisenbänder, Schloss und Tragegriffe */}
        {[0.12, 0.24, 0.36].map((py, i) => (
          <mesh key={`chest-seam-${i}`} position={[0, py, 0.233]}>
            <boxGeometry args={[0.74, 0.012, 0.008]} />
            <meshStandardMaterial color="#4c3524" roughness={0.9} />
          </mesh>
        ))}
        {[-0.26, 0.26].map((bx, i) => (
          <mesh key={`chest-band-${i}`} position={[bx, 0.22, 0]} castShadow>
            <boxGeometry args={[0.055, 0.45, 0.485]} />
            <meshStandardMaterial color="#3a3d40" roughness={0.44} metalness={0.8} />
          </mesh>
        ))}
        <mesh position={[0, 0.38, 0.24]} castShadow>
          <boxGeometry args={[0.1, 0.13, 0.025]} />
          <meshStandardMaterial color="#8a6f3f" roughness={0.32} metalness={0.85} />
        </mesh>
        {[-1, 1].map((sd) => (
          <group key={`chest-handle-${sd}`} position={[sd * 0.39, 0.26, 0]} rotation={[0, sd * Math.PI / 2, 0]}>
            <RingHandle position={[0, 0, 0]} radius={0.045} />
          </group>
        ))}
        <group ref={lidRef} position={[0, 0.43, -0.22]}>
          <mesh position={[0, 0.05, 0.22]} castShadow>
            <boxGeometry args={[0.78, 0.1, 0.48]} />
            <meshStandardMaterial color="#7d5639" map={woodTex.map} roughness={0.8} />
          </mesh>
          {[-0.26, 0.26].map((bx, i) => (
            <mesh key={`lid-band-${i}`} position={[bx, 0.05, 0.22]} castShadow>
              <boxGeometry args={[0.055, 0.115, 0.5]} />
              <meshStandardMaterial color="#3a3d40" roughness={0.44} metalness={0.8} />
            </mesh>
          ))}
        </group>
      </group>
    );
  }

  if (def.kind === 'vent') {
    return (
      <group
        position={[def.x, y, def.z]}
        rotation={[0, def.rotY, 0]}
        onClick={makeClickHandler(() => toggleOpenedWorldObject(def.id))}
        {...POINTER_HANDLERS}
      >
        <mesh position={[0, 1.35, 0]} castShadow>
          <boxGeometry args={[1.05, 0.85, 0.08]} />
          <meshStandardMaterial color="#465b4c" roughness={0.48} metalness={0.55} />
        </mesh>
        {/* Rahmenprofil, Fensterbank und Scharniere der Gewächshaus-Luke */}
        {[-0.5, 0.5].map((px, i) => (
          <mesh key={`vent-stile-${i}`} position={[px, 1.35, 0.045]} castShadow>
            <boxGeometry args={[0.06, 0.9, 0.06]} />
            <meshStandardMaterial color="#3d4f42" roughness={0.46} metalness={0.55} />
          </mesh>
        ))}
        <mesh position={[0, 0.9, 0.07]} castShadow>
          <boxGeometry args={[1.14, 0.06, 0.16]} />
          <meshStandardMaterial color="#3d4f42" roughness={0.46} metalness={0.55} />
        </mesh>
        <group ref={lidRef} position={[0, 1.72, 0.02]}>
          <mesh position={[0, -0.36, 0.02]}>
            <boxGeometry args={[0.92, 0.7, 0.035]} />
            <meshPhysicalMaterial
              color="#d9efe9"
              roughness={0.08}
              clearcoat={1}
              envMapIntensity={1.4}
              transparent
              opacity={0.48}
            />
          </mesh>
          {/* Sprossen + Griff der Luke */}
          <mesh position={[0, -0.36, 0.045]}>
            <boxGeometry args={[0.04, 0.7, 0.03]} />
            <meshStandardMaterial color="#465b4c" roughness={0.46} metalness={0.55} />
          </mesh>
          <mesh position={[0, -0.36, 0.045]}>
            <boxGeometry args={[0.92, 0.04, 0.03]} />
            <meshStandardMaterial color="#465b4c" roughness={0.46} metalness={0.55} />
          </mesh>
          <mesh position={[0, -0.68, 0.07]} rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[0.014, 0.014, 0.2, 8]} />
            <meshStandardMaterial color="#33363a" roughness={0.42} metalness={0.8} />
          </mesh>
        </group>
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
      <mesh position={[0, 0.48, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.88, 0.96, 0.48]} />
        <meshStandardMaterial
          color="#6c5139"
          map={woodTex.map}
          normalMap={woodTex.normalMap}
          normalScale={WOOD_N}
          roughness={0.82}
        />
      </mesh>
      <mesh position={[0, 0.98, 0]} castShadow>
        <boxGeometry args={[0.94, 0.06, 0.54]} />
        <meshStandardMaterial color="#58402b" roughness={0.78} />
      </mesh>
      {/* Sockel und Rahmenstiles des Saatschrankes */}
      <mesh position={[0, 0.04, 0]} castShadow>
        <boxGeometry args={[0.94, 0.08, 0.54]} />
        <meshStandardMaterial color="#4a3524" map={woodTex.map} roughness={0.84} />
      </mesh>
      {[-0.42, 0.42].map((px, i) => (
        <mesh key={`cab-stile-${i}`} position={[px, 0.5, 0.245]} castShadow>
          <boxGeometry args={[0.05, 0.92, 0.03]} />
          <meshStandardMaterial color="#7a5638" map={woodTex.map} roughness={0.8} />
        </mesh>
      ))}
      {/* Feste untere Schubladenfronten mit Knöpfen */}
      {[0.38, 0.16].map((py, i) => (
        <group key={`cab-front-${i}`}>
          <mesh position={[0, py, 0.245]} castShadow>
            <boxGeometry args={[0.76, 0.19, 0.03]} />
            <meshStandardMaterial color="#7a5638" map={woodTex.map} normalMap={woodTex.normalMap} normalScale={WOOD_N} roughness={0.8} />
          </mesh>
          <mesh position={[0, py, 0.275]}>
            <sphereGeometry args={[0.022, 8, 8]} />
            <meshStandardMaterial color="#caa257" roughness={0.3} metalness={0.8} />
          </mesh>
        </group>
      ))}
      <group ref={drawerRef} position={[0, 0.66, 0]}>
        <mesh position={[0, 0, 0.24]} castShadow>
          <boxGeometry args={[0.76, 0.22, 0.06]} />
          <meshStandardMaterial color="#876649" map={woodTex.map} roughness={0.78} />
        </mesh>
        <mesh position={[0, 0, 0.28]}>
          <sphereGeometry args={[0.026, 8, 8]} />
          <meshStandardMaterial color="#caa257" roughness={0.3} metalness={0.8} />
        </mesh>
      </group>
    </group>
  );
}

function InteractiveMechanismProp({ def }: { def: InteractiveMechanismDef }) {
  const isActive = useGameStore((s) => Boolean(s.activatedMechanisms[def.id]));
  const triggerWorldMechanism = useGameStore((s) => s.triggerWorldMechanism);
  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  // Own clone: the waterwheel scrolls offset.y and must not move the brook/pool normals.
  const waterTex = useMemo(
    () => cloneProceduralTextureSet(getProceduralTextureSet('water-normal', 2, 2)),
    [],
  );
  const crystalGeo = useMemo(() => createBrilliantCrystalGeometry(0.16, 0.56), []);
  const haloTex = useMemo(() => getSoftGlowHaloTexture(), []);
  const animGroupRef = useRef<THREE.Group>(null);
  const wheelRef = useRef<THREE.Group>(null);
  const pulleyBasketRef = useRef<THREE.Group>(null);
  const mistRingRef = useRef<THREE.Mesh>(null);
  const waterSplashRef = useRef<THREE.Group>(null);
  const waterSpillRef = useRef<THREE.Group>(null);
  const sluiceGateRef = useRef<THREE.Group>(null);
  const flumeWaterRef = useRef<THREE.Mesh>(null);
  // Accumulated flume-flow phase so toggling the sluice changes the scroll
  // speed without the normal map jumping to a new offset.
  const flumeFlowPhaseRef = useRef(0);

  const y = useMemo(
    () => resolvePropWorldY(def.areaId, def.x, def.z, { absoluteY: def.absoluteY }),
    [def],
  );

  // Parabolic falling water jet curve feeding upper-forward buckets (+X descending quadrant)
  const { spoutGeo, spillArcGeo, springJetGeo, springRockGeo } = useMemo(() => {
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
    const rockGeo = createOrganicBoulderGeometry(41, 0.85);
    sGeo.computeBoundingSphere();
    spGeo.computeBoundingSphere();
    springGeo.computeBoundingSphere();
    return {
      spoutGeo: sGeo,
      spillArcGeo: spGeo,
      springJetGeo: springGeo,
      springRockGeo: rockGeo,
    };
  }, [y]);

  useEffect(() => {
    return () => {
      crystalGeo.dispose();
      spoutGeo.dispose();
      spillArcGeo.dispose();
      springJetGeo.dispose();
      springRockGeo.dispose();
      disposeProceduralTextureSet(waterTex);
    };
  }, [crystalGeo, spoutGeo, spillArcGeo, springJetGeo, springRockGeo, waterTex]);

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
      const targetY = isActive ? -0.85 : 0.45;
      pulleyBasketRef.current.position.y = THREE.MathUtils.damp(
        pulleyBasketRef.current.position.y,
        targetY,
        4.5,
        dt,
      );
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
          <meshStandardMaterial
            color="#8e9489"
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={STONE_N}
            roughness={0.88}
          />
        </mesh>
        <mesh position={[0, 0.58, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.48, 0.22, 0.14, 18]} />
          <meshStandardMaterial
            color="#9fa49a"
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={STONE_N}
            roughness={0.84}
          />
        </mesh>
        <mesh position={[0, 0.652, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.42, 18]} />
          <meshPhysicalMaterial
            color="#6ca3b3"
            roughness={0.08}
            clearcoat={1.0}
            transparent
            opacity={0.85}
          />
        </mesh>
        {isActive && (
          <mesh ref={mistRingRef} position={[0, 0.78, 0]}>
            <cylinderGeometry args={[0.04, 0.1, 0.28, 10]} />
            <meshPhysicalMaterial
              color="#d8f4ff"
              emissive="#9de0ff"
              emissiveIntensity={0.45}
              transparent
              opacity={0.72}
              roughness={0.1}
            />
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
          <meshStandardMaterial color="#7d786f" map={stoneTex.map} roughness={0.9} />
        </mesh>
        {/* Curved Harp Frame */}
        <mesh position={[-0.2, 0.92, 0]} rotation={[0, 0, 0.14]} castShadow>
          <cylinderGeometry args={[0.036, 0.048, 1.45, 10]} />
          <meshStandardMaterial color="#7c5233" map={woodTex.map} roughness={0.78} />
        </mesh>
        <mesh position={[0.2, 0.85, 0]} rotation={[0, 0, -0.18]} castShadow>
          <cylinderGeometry args={[0.032, 0.044, 1.32, 10]} />
          <meshStandardMaterial color="#8b5e3b" map={woodTex.map} roughness={0.76} />
        </mesh>
        <mesh position={[0, 1.54, 0]} rotation={[0, 0, 0.15]} castShadow>
          <boxGeometry args={[0.52, 0.08, 0.06]} />
          <meshStandardMaterial color="#6e472b" map={woodTex.map} roughness={0.78} />
        </mesh>
        {[-0.12, -0.06, 0, 0.06, 0.12].map((sx, idx) => (
          <mesh key={idx} position={[sx, 0.88, 0]}>
            <cylinderGeometry args={[0.004, 0.004, 1.24, 5]} />
            <meshStandardMaterial
              color="#ffe5a3"
              emissive={isActive ? '#ffce75' : '#000000'}
              emissiveIntensity={isActive ? 0.65 : 0}
              metalness={0.85}
              roughness={0.2}
            />
          </mesh>
        ))}
      </group>
    );
  }

  if (def.kind === 'pulley-hoist') {
    return (
      <group
        position={[def.x, y, def.z]}
        onClick={makeClickHandler(() => triggerWorldMechanism(def.id))}
        {...POINTER_HANDLERS}
      >
        <mesh position={[0, 0.72, 0]} castShadow>
          <cylinderGeometry args={[0.045, 0.055, 1.45, 10]} />
          <meshStandardMaterial color="#63452d" map={woodTex.map} roughness={0.84} />
        </mesh>
        <mesh position={[0.28, 1.38, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.038, 0.042, 0.65, 10]} />
          <meshStandardMaterial color="#6e4d33" map={woodTex.map} roughness={0.82} />
        </mesh>
        <mesh position={[0.52, 1.28, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.11, 0.11, 0.05, 14]} />
          <meshStandardMaterial color="#4a392d" roughness={0.6} metalness={0.5} />
        </mesh>
        <group ref={pulleyBasketRef} position={[0.52, 0.45, 0]}>
          <mesh position={[0, 0.45, 0]}>
            <cylinderGeometry args={[0.01, 0.01, 0.9, 6]} />
            <meshStandardMaterial color="#bfa780" roughness={0.92} />
          </mesh>
          <mesh position={[0, 0, 0]} castShadow>
            <cylinderGeometry args={[0.2, 0.14, 0.24, 12]} />
            <meshStandardMaterial color="#a67c4e" map={woodTex.map} roughness={0.86} />
          </mesh>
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
          <meshStandardMaterial
            color="#8f9aa8"
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={STONE_N}
            roughness={0.82}
          />
        </mesh>
        <group ref={animGroupRef} position={[0, 1.18, 0]}>
          <mesh rotation={[0.4, 0, 0]}>
            <torusGeometry args={[0.36, 0.022, 10, 28]} />
            <meshStandardMaterial color="#d4ae5e" roughness={0.28} metalness={0.85} />
          </mesh>
          <mesh rotation={[0, 0.65, Math.PI / 2]}>
            <torusGeometry args={[0.31, 0.018, 10, 24]} />
            <meshStandardMaterial color="#c49b4a" roughness={0.3} metalness={0.85} />
          </mesh>
          <mesh rotation={[0.9, 0.3, 0.4]}>
            <torusGeometry args={[0.24, 0.016, 8, 22]} />
            <meshStandardMaterial color="#e6c474" roughness={0.25} metalness={0.88} />
          </mesh>
          <mesh>
            <sphereGeometry args={[0.075, 14, 10]} />
            <meshStandardMaterial
              color="#9fd3ff"
              emissive={isActive ? '#70b8ff' : '#325a88'}
              emissiveIntensity={isActive ? 1.45 : 0.35}
              roughness={0.2}
            />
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
        <mesh position={[0, 0.52, 0]} castShadow>
          <cylinderGeometry args={[0.045, 0.055, 1.04, 10]} />
          <meshStandardMaterial color="#b38847" roughness={0.32} metalness={0.82} />
        </mesh>
        <group ref={animGroupRef} position={[0, 0.92, 0.08]}>
          <mesh>
            <torusGeometry args={[0.16, 0.024, 10, 20]} />
            <meshStandardMaterial color="#c99b4f" roughness={0.28} metalness={0.85} />
          </mesh>
          <mesh>
            <boxGeometry args={[0.28, 0.032, 0.028]} />
            <meshStandardMaterial color="#c99b4f" roughness={0.28} metalness={0.85} />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <boxGeometry args={[0.28, 0.032, 0.028]} />
            <meshStandardMaterial color="#c99b4f" roughness={0.28} metalness={0.85} />
          </mesh>
        </group>
        {isActive && (
          <sprite position={[0, 1.24, 0]} scale={[1.85, 1.25, 1]}>
            <spriteMaterial
              map={haloTex}
              color="#d9f4ff"
              transparent
              opacity={0.38}
              depthWrite={false}
            />
          </sprite>
        )}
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
            <meshStandardMaterial color="#6e7278" map={stoneTex.map} roughness={0.88} />
          </mesh>
          <mesh position={[0, 0.62, 0]} castShadow>
            <boxGeometry args={[0.26, 0.96, 0.26]} />
            <meshStandardMaterial color="#5e412a" map={woodTex.map} roughness={0.86} />
          </mesh>
          <mesh position={[0.14, 0.72, 0]}>
            <boxGeometry args={[0.04, 0.42, 0.12]} />
            <meshStandardMaterial color="#2d3034" roughness={0.4} metalness={0.82} />
          </mesh>
          {/* Pfostenkappe gegen Regen + Eisenband */}
          <mesh position={[0, 1.14, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
            <coneGeometry args={[0.21, 0.14, 4]} />
            <meshStandardMaterial color="#4c3524" map={woodTex.map} roughness={0.84} />
          </mesh>
          <mesh position={[0, 0.98, 0]}>
            <boxGeometry args={[0.28, 0.05, 0.28]} />
            <meshStandardMaterial color="#2d3034" roughness={0.4} metalness={0.82} />
          </mesh>
          <group position={[0.16, 0.78, 0]} rotation={[isActive ? 0.38 : -0.38, 0, 0]}>
            <mesh position={[0, 0.18, 0]} castShadow>
              <cylinderGeometry args={[0.02, 0.025, 0.42, 8]} />
              <meshStandardMaterial color="#35383d" roughness={0.35} metalness={0.8} />
            </mesh>
            <mesh position={[0, 0.38, 0]}>
              <sphereGeometry args={[0.045, 8, 8]} />
              <meshStandardMaterial color="#845934" map={woodTex.map} roughness={0.75} />
            </mesh>
          </group>
        </group>

        {/* Shore-Side Stone Foundation & Timber A-Frame Axle Support (z = -1.04) */}
        <group position={[0, 0, -1.04]}>
          <mesh position={[0, waterLocalY - 0.1, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.78, 0.56, 0.36]} />
            <meshStandardMaterial color="#676b70" map={stoneTex.map} roughness={0.92} />
          </mesh>
          {[-1, 1].map((dir) => (
            <mesh
              key={`shore-leg-${dir}`}
              position={[dir * 0.2, (waterLocalY + axleLocalY) * 0.5, 0]}
              rotation={[0, 0, -dir * 0.22]}
              castShadow
            >
              <boxGeometry args={[0.12, axleLocalY - waterLocalY + 0.36, 0.14]} />
              <meshStandardMaterial color="#503724" map={woodTex.map} roughness={0.9} />
            </mesh>
          ))}
          <mesh position={[0, axleLocalY - 0.22, 0]} castShadow>
            <boxGeometry args={[0.58, 0.09, 0.12]} />
            <meshStandardMaterial color="#5a3d27" map={woodTex.map} roughness={0.88} />
          </mesh>
          <mesh position={[0, axleLocalY, 0]} castShadow>
            <boxGeometry args={[0.22, 0.14, 0.22]} />
            <meshStandardMaterial color="#2c2e32" roughness={0.38} metalness={0.84} />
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
              <meshStandardMaterial color="#503724" map={woodTex.map} roughness={0.9} />
            </mesh>
          ))}
          {[-0.07, 0.07].map((bx, i) => (
            <mesh key={`bearing-bolt-${i}`} position={[bx, axleLocalY + 0.02, 0.12]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.018, 0.018, 0.03, 6]} />
              <meshStandardMaterial color="#45484d" roughness={0.32} metalness={0.88} />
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
                <meshStandardMaterial color="#422e1e" map={woodTex.map} roughness={0.92} />
              </mesh>
            );
          })}
          <mesh position={[0, axleLocalY - 0.06, 0]} castShadow>
            <boxGeometry args={[0.6, 0.12, 0.15]} />
            <meshStandardMaterial color="#503724" map={woodTex.map} roughness={0.88} />
          </mesh>
          <mesh position={[0, axleLocalY, 0]} castShadow>
            <boxGeometry args={[0.2, 0.12, 0.2]} />
            <meshStandardMaterial color="#2c2e32" roughness={0.38} metalness={0.84} />
          </mesh>
        </group>

        {/* Mossy Dry-Stone Spring Headwall & Mill-Race Weir Feeding the Aqueduct (z = +1.15) */}
        <group position={[0.3, 0, 1.15]}>
          <mesh position={[0, flumeStartY * 0.42, 0.12]} castShadow receiveShadow>
            <boxGeometry args={[0.96, flumeStartY + 0.52, 0.62]} />
            <meshStandardMaterial color="#717772" map={stoneTex.map} roughness={0.92} />
          </mesh>
          {[-0.36, 0.36].map((wx, idx) => (
            <mesh key={`weir-wing-${idx}`} position={[wx, flumeStartY * 0.46, -0.2]} castShadow receiveShadow>
              <boxGeometry args={[0.24, flumeStartY + 0.45, 0.42]} />
              <meshStandardMaterial color="#676d68" map={stoneTex.map} roughness={0.92} />
            </mesh>
          ))}
          {/* Steinlagen-Fugen und Moos an der Stirnmauer */}
          {[0.35, 0.7, 1.05].map((t, i) => (
            <mesh key={`headwall-course-${i}`} position={[0, flumeStartY * t, -0.2]} receiveShadow>
              <boxGeometry args={[0.98, 0.025, 0.03]} />
              <meshStandardMaterial color="#565c55" roughness={0.95} />
            </mesh>
          ))}
          <mesh position={[-0.32, flumeStartY * 0.3, -0.22]} scale={[1.4, 0.7, 0.4]}>
            <sphereGeometry args={[0.14, 10, 7]} />
            <meshStandardMaterial color="#5d7d4a" roughness={0.96} />
          </mesh>
          <mesh position={[0, flumeStartY + 0.04, -0.02]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.28, 16]} />
            <meshPhysicalMaterial
              color="#4f9b9d"
              emissive="#6dc5c4"
              emissiveIntensity={0.28}
              normalMap={waterTex.normalMap}
              roughness={0.08}
              clearcoat={1.0}
            />
          </mesh>
        </group>

        {/* Hillside spring rock mound behind the headwall: the visible source
            feeding the head pool (jet under a stone lintel), with foam where
            it lands. The spring flows constantly; the sluice only gates how
            much of it the flume takes. */}
        <mesh
          position={[0.3, 0.35, 2.1]}
          geometry={springRockGeo}
          scale={[1.45, 0.8, 1.1]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#6b7268" map={stoneTex.map} roughness={0.92} />
        </mesh>
        <mesh
          position={[0.3, 1.15, 2.02]}
          geometry={springRockGeo}
          rotation={[0, 0.7, 0]}
          scale={[1.3, 1.6, 1.05]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#717772" map={stoneTex.map} roughness={0.9} />
        </mesh>
        <mesh
          position={[-0.42, 0.55, 1.92]}
          geometry={springRockGeo}
          rotation={[0, 1.9, 0]}
          scale={[0.85, 0.95, 0.8]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial color="#676d68" map={stoneTex.map} roughness={0.92} />
        </mesh>
        <mesh position={[0.3, 2.08, 2.08]} geometry={springRockGeo} scale={[1.05, 0.3, 0.85]} receiveShadow>
          <meshStandardMaterial color="#5f8a4f" map={stoneTex.map} roughness={0.94} />
        </mesh>
        {/* Dark spring mouth + lintel the jet emerges from */}
        <mesh position={[0.3, flumeStartY + 0.34, 1.68]} rotation={[0, Math.PI, 0]} scale={[1, 1.3, 1]}>
          <circleGeometry args={[0.13, 16]} />
          <meshStandardMaterial color="#22302c" roughness={0.65} />
        </mesh>
        <mesh position={[0.3, flumeStartY + 0.52, 1.64]} castShadow>
          <boxGeometry args={[0.46, 0.12, 0.32]} />
          <meshStandardMaterial color="#676d68" map={stoneTex.map} roughness={0.9} />
        </mesh>
        <mesh geometry={springJetGeo}>
          <meshPhysicalMaterial
            color="#c2eff4"
            emissive="#8ae0e8"
            emissiveIntensity={0.5}
            normalMap={waterTex.normalMap}
            roughness={0.06}
            clearcoat={1.0}
            transparent
            opacity={0.82}
          />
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
          <meshPhysicalMaterial
            color="#bfe9ee"
            emissive="#8ae0e8"
            emissiveIntensity={isActive ? 0.25 : 0.5}
            roughness={0.08}
            clearcoat={0.95}
            transparent
            opacity={isActive ? 0.35 : 0.72}
          />
        </mesh>
        <group>
          <mesh position={[0.95, 0.14, 0.32]} rotation={[-0.24, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.36, 0.09, 1.85]} />
            <meshStandardMaterial color="#676d68" map={stoneTex.map} roughness={0.92} />
          </mesh>
          {[-0.19, 0.19].map((dx, idx) => (
            <mesh
              key={`overflow-rail-${idx}`}
              position={[0.95 + dx, 0.2, 0.32]}
              rotation={[-0.24, 0, 0]}
              castShadow
            >
              <boxGeometry args={[0.07, 0.15, 1.85]} />
              <meshStandardMaterial color="#5f6660" map={stoneTex.map} roughness={0.92} />
            </mesh>
          ))}
          <mesh position={[0.95, 0.21, 0.32]} rotation={[-Math.PI / 2 - 0.24, 0, 0]}>
            <planeGeometry args={[0.24, 1.8]} />
            <meshPhysicalMaterial
              color="#5ca7a8"
              emissive="#7ed2d2"
              emissiveIntensity={isActive ? 0.3 : 0.48}
              normalMap={waterTex.normalMap}
              roughness={0.07}
              clearcoat={1.0}
              transparent
              opacity={isActive ? 0.6 : 0.9}
            />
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
                <meshStandardMaterial color="#553a25" map={woodTex.map} roughness={0.88} />
              </mesh>
            );
          })}
          <mesh position={[0, flumeMidY - 0.05, 0]} castShadow>
            <boxGeometry args={[0.5, 0.09, 0.12]} />
            <meshStandardMaterial color="#62432c" map={woodTex.map} roughness={0.86} />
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
              <meshStandardMaterial color="#503724" map={woodTex.map} roughness={0.9} />
            </mesh>
          ))}
        </group>

        {/* Elevated Wooden Flume Channel Feeding Upper-Forward (+X) Wheel Buckets */}
        <group position={[0.3, flumeMidY, flumeMidZ]}>
          <mesh rotation={[flumeTiltX, 0, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.34, 0.05, flumeLen]} />
            <meshStandardMaterial color="#5c3f29" map={woodTex.map} roughness={0.84} />
          </mesh>
          {[-0.16, 0.16].map((sx, sIdx) => (
            <mesh key={`flume-side-${sIdx}`} position={[sx, 0.11, 0]} rotation={[flumeTiltX, 0, 0]} castShadow>
              <boxGeometry args={[0.04, 0.24, flumeLen]} />
              <meshStandardMaterial color="#67472f" map={woodTex.map} roughness={0.84} />
            </mesh>
          ))}
          <mesh
            ref={flumeWaterRef}
            position={[0, 0.045, 0]}
            rotation={[-Math.PI / 2 + flumeTiltX, 0, 0]}
          >
            <planeGeometry args={[0.26, flumeLen - 0.04]} />
            <meshPhysicalMaterial
              color="#5ca7a8"
              emissive="#7ed2d2"
              emissiveIntensity={isActive ? 0.42 : 0.26}
              normalMap={waterTex.normalMap}
              roughness={0.07}
              metalness={0.22}
              clearcoat={1.0}
              transparent
              opacity={0.88}
            />
          </mesh>
        </group>

        {/* Sluice gate at the flume intake: raised when open, lowered onto
            the stream when throttled (animated in useFrame). */}
        <group position={[0.3, 0, 1.06]}>
          {[-0.24, 0.24].map((dx, idx) => (
            <mesh key={`gate-post-${idx}`} position={[dx, flumeStartY + 0.25, 0]} castShadow>
              <boxGeometry args={[0.07, 0.62, 0.09]} />
              <meshStandardMaterial color="#503724" map={woodTex.map} roughness={0.88} />
            </mesh>
          ))}
          <mesh position={[0, flumeStartY + 0.58, 0]} castShadow>
            <boxGeometry args={[0.58, 0.08, 0.1]} />
            <meshStandardMaterial color="#5a3d27" map={woodTex.map} roughness={0.88} />
          </mesh>
        </group>
        <group ref={sluiceGateRef} position={[0.3, flumeStartY + 0.1, 1.06]}>
          <mesh castShadow>
            <boxGeometry args={[0.42, 0.34, 0.05]} />
            <meshStandardMaterial color="#6a482e" map={woodTex.map} roughness={0.85} />
          </mesh>
          {[-0.1, 0.1].map((dy, idx) => (
            <mesh key={`gate-strap-${idx}`} position={[0, dy, -0.032]}>
              <boxGeometry args={[0.44, 0.045, 0.015]} />
              <meshStandardMaterial color="#2d3034" roughness={0.4} metalness={0.82} />
            </mesh>
          ))}
          <mesh position={[0, 0.24, 0]} castShadow>
            <cylinderGeometry args={[0.022, 0.022, 0.16, 8]} />
            <meshStandardMaterial color="#35383d" roughness={0.35} metalness={0.8} />
          </mesh>
        </group>

        {/* Realistic Parabolic Falling Water Jet onto Upper-Forward Wheel Buckets */}
        <mesh geometry={spoutGeo}>
          <meshPhysicalMaterial
            color="#c2eff4"
            emissive="#8ae0e8"
            emissiveIntensity={isActive ? 0.65 : 0.35}
            normalMap={waterTex.normalMap}
            roughness={0.06}
            clearcoat={1.0}
            transparent
            opacity={isActive ? 0.86 : 0.72}
          />
        </mesh>

        {/* Secondary Spill Veil from Loaded Descending Buckets into the Creek */}
        <mesh geometry={spillArcGeo}>
          <meshPhysicalMaterial
            color="#d8f5f9"
            emissive="#98e6ee"
            emissiveIntensity={isActive ? 0.55 : 0.28}
            normalMap={waterTex.normalMap}
            roughness={0.08}
            clearcoat={0.95}
            transparent
            opacity={isActive ? 0.78 : 0.58}
          />
        </mesh>

        {/* Falling Water Droplet Cascade along the Descending Rim */}
        <group ref={waterSpillRef} position={[0, waterLocalY, -1.72]}>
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
        <group ref={waterSplashRef} position={[0.16, waterLocalY + 0.015, -1.72]}>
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
        <group ref={wheelRef} position={[0, axleLocalY, -1.72]}>
          {/* Central Timber Axle Beam */}
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.085, 0.085, 1.48, 12]} />
            <meshStandardMaterial color="#4e3522" map={woodTex.map} roughness={0.88} />
          </mesh>

          {/* Shore-side Mill Cogwheel / Pinion Gear on Axle */}
          <group position={[0, 0, 0.52]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.28, 0.28, 0.07, 14]} />
              <meshStandardMaterial color="#6a492f" map={woodTex.map} roughness={0.82} />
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
                  <meshStandardMaterial color="#553a25" map={woodTex.map} roughness={0.84} />
                </mesh>
              );
            })}
          </group>

          {/* Cast Iron Hub Collars with Bolt Studs */}
          {[-0.3, 0.3].map((hz, hIdx) => (
            <group key={`hub-${hIdx}`} position={[0, 0, hz]}>
              <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.16, 0.16, 0.08, 12]} />
                <meshStandardMaterial color="#2d3034" roughness={0.4} metalness={0.82} />
              </mesh>
              {Array.from({ length: 8 }, (_, bIdx) => {
                const bAng = (bIdx / 8) * Math.PI * 2;
                return (
                  <mesh
                    key={`bolt-${bIdx}`}
                    position={[Math.cos(bAng) * 0.13, Math.sin(bAng) * 0.13, (hIdx === 0 ? -0.042 : 0.042)]}
                  >
                    <cylinderGeometry args={[0.015, 0.015, 0.02, 6]} />
                    <meshStandardMaterial color="#45484d" roughness={0.3} metalness={0.9} />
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
                <meshStandardMaterial color="#68472f" map={woodTex.map} roughness={0.82} />
              </mesh>
              {/* Inner Concentric Rim Ring */}
              <mesh>
                <torusGeometry args={[0.54, 0.035, 6, 24]} />
                <meshStandardMaterial color="#583c27" map={woodTex.map} roughness={0.84} />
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
                    <meshStandardMaterial color="#744f33" map={woodTex.map} roughness={0.82} />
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
                <meshStandardMaterial color="#5a3d27" map={woodTex.map} roughness={0.85} />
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
                  <meshStandardMaterial color="#7f5739" map={woodTex.map} roughness={0.82} />
                </mesh>
                {/* Bucket Lip Board */}
                <mesh position={[0.11, 0.045, 0]} rotation={[0, 0, 0.45]} castShadow>
                  <boxGeometry args={[0.08, 0.032, 0.62]} />
                  <meshStandardMaterial color="#6a482e" map={woodTex.map} roughness={0.84} />
                </mesh>
                {/* Side Water Spillboards */}
                {[-0.3, 0.3].map((sz, sideIdx) => (
                  <mesh key={`spill-${sideIdx}`} position={[0.04, 0.045, sz]}>
                    <boxGeometry args={[0.18, 0.09, 0.025]} />
                    <meshStandardMaterial color="#5b3e28" map={woodTex.map} roughness={0.86} />
                  </mesh>
                ))}
                {/* Eisenband über der Schaufel */}
                <mesh position={[0, 0.026, 0]}>
                  <boxGeometry args={[0.27, 0.012, 0.05]} />
                  <meshStandardMaterial color="#2d3034" roughness={0.42} metalness={0.82} />
                </mesh>
              </group>
            );
          })}
        </group>
      </group>
    );
  }

  if (def.kind === 'rune-pillar' || def.kind === 'harmony-crystal' || def.kind === 'forest-rune') {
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
          <meshStandardMaterial color="#767c7a" map={stoneTex.map} normalMap={stoneTex.normalMap} normalScale={STONE_N} roughness={0.92} />
        </mesh>
        <mesh position={[0, 0.12, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.34, 0.4, 0.07, 9]} />
          <meshStandardMaterial color="#828884" map={stoneTex.map} roughness={0.9} />
        </mesh>
        <mesh position={[0.3, 0.05, 0.18]} scale={[1.3, 0.4, 1]}>
          <sphereGeometry args={[0.1, 10, 7]} />
          <meshStandardMaterial color="#5d7d4a" roughness={0.96} />
        </mesh>
        <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.24, 0.32, 0.68, 7]} />
          <meshStandardMaterial
            color="#6f7a7c"
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={STONE_N}
            roughness={0.88}
          />
        </mesh>
        <mesh position={[0, 0.88, 0]} geometry={crystalGeo} castShadow>
          <meshPhysicalMaterial
            color={glow}
            emissive={glow}
            emissiveIntensity={isActive ? 1.85 : 0.45}
            roughness={0.14}
            clearcoat={1}
            iridescence={0.6}
          />
        </mesh>
        {isActive && (
          <sprite position={[0, 0.92, 0]} scale={[1.15, 1.15, 1]}>
            <spriteMaterial
              map={haloTex}
              color={glow}
              transparent
              opacity={0.48}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </sprite>
        )}
      </group>
    );
  }

  if (def.kind === 'alcove-switch') {
    return (
      <group
        position={[def.x, y, def.z]}
        onClick={makeClickHandler(() => triggerWorldMechanism(def.id))}
        {...POINTER_HANDLERS}
      >
        <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.72, 0.1, 0.6]} />
          <meshStandardMaterial color="#767c74" map={stoneTex.map} roughness={0.92} />
        </mesh>
        <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.56, 0.84, 0.44]} />
          <meshStandardMaterial color="#6e7770" map={stoneTex.map} roughness={0.92} />
        </mesh>
        <mesh position={[0, 0.86, 0]} castShadow>
          <boxGeometry args={[0.64, 0.06, 0.52]} />
          <meshStandardMaterial color="#828884" map={stoneTex.map} roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.5, 0.225]}>
          <torusGeometry args={[0.13, 0.016, 8, 24]} />
          <meshStandardMaterial color="#565c55" roughness={0.94} />
        </mesh>
        <group ref={animGroupRef} position={[0, 0.84, 0]}>
          <mesh position={[0, 0.16, 0]} castShadow>
            <cylinderGeometry args={[0.025, 0.032, 0.34, 8]} />
            <meshStandardMaterial color="#4f5459" roughness={0.5} metalness={0.7} />
          </mesh>
          <mesh position={[0, 0.33, 0]}>
            <sphereGeometry args={[0.055, 10, 8]} />
            <meshStandardMaterial
              color="#79e0c5"
              emissive={isActive ? '#79e0c5' : '#1b3d35'}
              emissiveIntensity={isActive ? 1.4 : 0.3}
            />
          </mesh>
        </group>
      </group>
    );
  }

  // Moon-well, moon-fountain, water-touch shoreline marker
  return (
    <group
      position={[def.x, y, def.z]}
      onClick={makeClickHandler(() => triggerWorldMechanism(def.id))}
      {...POINTER_HANDLERS}
    >
      <mesh position={[0, 0.08, 0]} receiveShadow>
        <cylinderGeometry args={[0.28, 0.34, 0.16, 12]} />
        <meshStandardMaterial
          color="#86959c"
          map={stoneTex.map}
          normalMap={stoneTex.normalMap}
          normalScale={STONE_N}
          roughness={0.85}
        />
      </mesh>
      {/* Randsteine und Moos am Brunnenrand */}
      {[0, 1.05, 2.1, 3.14, 4.19, 5.24].map((a, i) => (
        <mesh key={`well-rim-${i}`} position={[Math.cos(a) * 0.3, 0.17, Math.sin(a) * 0.3]} rotation={[0, -a, 0]} castShadow>
          <boxGeometry args={[0.16, 0.07, 0.11]} />
          <meshStandardMaterial color="#7d8a90" map={stoneTex.map} roughness={0.9} />
        </mesh>
      ))}
      <mesh position={[0.26, 0.04, 0.14]} scale={[1.3, 0.4, 1]}>
        <sphereGeometry args={[0.09, 10, 7]} />
        <meshStandardMaterial color="#5d7d4a" roughness={0.96} />
      </mesh>
      <mesh position={[0, 0.18, 0]}>
        <sphereGeometry args={[0.09, 12, 8]} />
        <meshPhysicalMaterial
          color="#bdeeff"
          emissive="#8bdcff"
          emissiveIntensity={isActive ? 1.35 : 0.45}
          roughness={0.12}
          clearcoat={1}
        />
      </mesh>
    </group>
  );
}

function InteractiveSeatProp({ def }: { def: InteractiveSeatDef }) {
  const sitOnTarget = useGameStore((s) => s.sitOnTarget);
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  const barkTex = useMemo(() => getProceduralTextureSet('bark', 1, 1), []);
  const boatRef = useRef<THREE.Group>(null);
  const hammockRef = useRef<THREE.Group>(null);

  const y = useMemo(
    () => resolvePropWorldY(def.areaId, def.seatX, def.seatZ, { absoluteY: def.absoluteY }),
    [def],
  );

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    if (boatRef.current) {
      boatRef.current.position.y = Math.sin(t * 1.45) * 0.025;
      boatRef.current.rotation.z = Math.sin(t * 1.1) * 0.032;
    }
    if (hammockRef.current) {
      hammockRef.current.rotation.z = Math.sin(t * 1.15) * 0.055;
    }
  });

  const handleSit = makeClickHandler(
    () => {
      sitOnTarget({
        label: def.title,
        seatX: def.seatX,
        seatY: y + def.seatYOffset,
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
          <meshStandardMaterial color="#78583b" map={woodTex.map} roughness={0.84} />
        </mesh>
        {[-0.36, -0.12, 0.12, 0.36].map((px, i) => (
          <mesh key={`jetty-plank-${i}`} position={[px, 0.208, 1.2]} receiveShadow>
            <boxGeometry args={[0.2, 0.02, 0.86]} />
            <meshStandardMaterial color={i % 2 === 0 ? '#8a6544' : '#7d5a3c'} map={woodTex.map} roughness={0.84} />
          </mesh>
        ))}
        {[[-0.45, 1.55], [0.45, 1.55], [0.45, 0.85]].map(([px, pz], i) => (
          <mesh key={`jetty-post-${i}`} position={[px, 0.05, pz]} castShadow>
            <cylinderGeometry args={[0.055, 0.07, 0.85, 10]} />
            <meshStandardMaterial color="#5b402a" map={woodTex.map} roughness={0.86} />
          </mesh>
        ))}
        {/* Mooring post extended down into the channel bed so it does
            not float above the water now that the group sits at the
            water surface instead of the bed. */}
        <mesh position={[-0.45, 0.18, 0.85]} castShadow>
          <cylinderGeometry args={[0.06, 0.075, 1.1, 10]} />
          <meshStandardMaterial color="#5b402a" map={woodTex.map} roughness={0.86} />
        </mesh>
        {/* Gently bobbing wooden hull */}
        <group ref={boatRef} rotation={[0, def.seatYaw, 0]}>
          <mesh position={[0, 0.06, 0]} castShadow receiveShadow>
            <boxGeometry args={[0.88, 0.24, 1.95]} />
            <meshStandardMaterial
              color="#855a3b"
              map={woodTex.map}
              normalMap={woodTex.normalMap}
              normalScale={WOOD_N}
              roughness={0.8}
            />
          </mesh>
          <mesh position={[0, 0.18, 0]} castShadow>
            <boxGeometry args={[0.78, 0.05, 0.34]} />
            <meshStandardMaterial color="#9b6e49" map={woodTex.map} roughness={0.78} />
          </mesh>
          {/* Dollbord, Spanten, zweite Sitzbank und Bugdeck */}
          {[-0.42, 0.42].map((gx, i) => (
            <mesh key={`gunwale-${i}`} position={[gx, 0.2, 0]} castShadow>
              <boxGeometry args={[0.07, 0.045, 1.98]} />
              <meshStandardMaterial color="#6e4d33" map={woodTex.map} roughness={0.8} />
            </mesh>
          ))}
          {[-0.62, -0.2, 0.42, 0.72].map((rz, i) => (
            <mesh key={`rib-${i}`} position={[0, 0.1, rz]} castShadow>
              <boxGeometry args={[0.84, 0.16, 0.045]} />
              <meshStandardMaterial color="#745339" map={woodTex.map} roughness={0.84} />
            </mesh>
          ))}
          <mesh position={[0, 0.17, -0.55]} castShadow>
            <boxGeometry args={[0.74, 0.045, 0.3]} />
            <meshStandardMaterial color="#9b6e49" map={woodTex.map} roughness={0.78} />
          </mesh>
          <mesh position={[0, 0.19, 0.88]} rotation={[0.18, 0, 0]} castShadow>
            <boxGeometry args={[0.72, 0.04, 0.3]} />
            <meshStandardMaterial color="#855a3b" map={woodTex.map} roughness={0.8} />
          </mesh>
          {/* Plankenfugen des Rumpfes */}
          {[-0.24, 0, 0.24].map((px, i) => (
            <mesh key={`hull-seam-${i}`} position={[px, 0.185, 0]}>
              <boxGeometry args={[0.014, 0.01, 1.9]} />
              <meshStandardMaterial color="#4c3524" roughness={0.9} />
            </mesh>
          ))}
          {/* Wooden oar lying flat along the hull (previously upright:
              a bare stick poking out of the water) */}
          <mesh
            position={[0.3, 0.22, 0.05]}
            rotation={[Math.PI / 2, 0, 0.06]}
            castShadow
          >
            <cylinderGeometry args={[0.018, 0.022, 1.55, 8]} />
            <meshStandardMaterial color="#a67c52" roughness={0.76} />
          </mesh>
        </group>
      </group>
    );
  }

  if (def.kind === 'hammock') {
    return (
      <group position={[def.seatX, y, def.seatZ]} onClick={handleSit} {...POINTER_HANDLERS}>
        <mesh position={[-0.95, 0.65, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.065, 1.3, 10]} />
          <meshStandardMaterial color="#5c412c" map={woodTex.map} roughness={0.84} />
        </mesh>
        <mesh position={[0.95, 0.65, 0]} castShadow>
          <cylinderGeometry args={[0.05, 0.065, 1.3, 10]} />
          <meshStandardMaterial color="#5c412c" map={woodTex.map} roughness={0.84} />
        </mesh>
        {/* Abspannseile und Spreizstäbe der Hängematte */}
        {[-1, 1].map((sd) => (
          <group key={`hammock-rope-${sd}`}>
            <mesh position={[sd * 0.82, 0.78, 0]} rotation={[0, 0, sd * 1.15]} castShadow>
              <cylinderGeometry args={[0.012, 0.012, 0.42, 6]} />
              <meshStandardMaterial color="#a68a64" roughness={0.9} />
            </mesh>
            <mesh position={[sd * 0.68, 0.66, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
              <cylinderGeometry args={[0.016, 0.016, 0.62, 8]} />
              <meshStandardMaterial color="#7a5638" map={woodTex.map} roughness={0.84} />
            </mesh>
            <mesh position={[sd * 1.08, 0.3, 0]} rotation={[0, 0, sd * 0.55]} castShadow>
              <cylinderGeometry args={[0.03, 0.04, 0.75, 8]} />
              <meshStandardMaterial color="#5c412c" map={woodTex.map} roughness={0.86} />
            </mesh>
          </group>
        ))}
        <group ref={hammockRef} position={[0, 0.68, 0]}>
          <mesh position={[0, -0.22, 0]} scale={[1.45, 0.36, 0.68]} castShadow>
            <sphereGeometry args={[0.62, 14, 10, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.5]} />
            <meshPhysicalMaterial color="#e8dcc8" roughness={0.92} sheen={0.4} side={THREE.DoubleSide} />
          </mesh>
        </group>
      </group>
    );
  }

  if (def.kind === 'toadstool-seat') {
    return (
      <group position={[def.seatX, y, def.seatZ]} onClick={handleSit} {...POINTER_HANDLERS}>
        <mesh position={[0, 0.18, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.16, 0.22, 0.36, 12]} />
          <meshStandardMaterial color="#ece1ce" roughness={0.88} />
        </mesh>
        <mesh position={[0, 0.38, 0]} scale={[1.1, 0.55, 1.1]} castShadow>
          <sphereGeometry args={[0.42, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.52]} />
          <meshPhysicalMaterial color="#c65864" roughness={0.62} sheen={0.3} />
        </mesh>
        {/* Lamellen, Hutpunkte und Moos am Stiel */}
        <mesh position={[0, 0.37, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.34, 0.035, 8, 24]} />
          <meshStandardMaterial color="#e3d5bc" roughness={0.9} />
        </mesh>
        {[[0.16, 0.56, 0.1], [-0.2, 0.52, -0.06], [0.02, 0.6, -0.18], [-0.08, 0.55, 0.22]].map(([px, py, pz], i) => (
          <mesh key={`spot-${i}`} position={[px, py, pz]} scale={[1, 0.35, 1]}>
            <sphereGeometry args={[0.055, 10, 7]} />
            <meshStandardMaterial color="#f0e7d6" roughness={0.85} />
          </mesh>
        ))}
        <mesh position={[0.18, 0.03, 0.12]} scale={[1.3, 0.4, 1]}>
          <sphereGeometry args={[0.11, 10, 7]} />
          <meshStandardMaterial color="#5d7d4a" roughness={0.96} />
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
          <meshStandardMaterial
            color="#5c4632"
            map={barkTex.map}
            normalMap={barkTex.normalMap}
            normalScale={BARK_N}
            roughness={0.92}
          />
        </mesh>
        <mesh position={[-0.25, 0.39, 0]} scale={[1.2, 0.35, 0.85]}>
          <sphereGeometry args={[0.24, 10, 8]} />
          <meshStandardMaterial color="#58844c" roughness={0.94} />
        </mesh>
        {/* Jahrringe an den Schnittflächen + weitere Moospolster */}
        {[-0.77, 0.77].map((ex, i) => (
          <group key={`log-end-${i}`} position={[ex, 0.22, 0]} rotation={[0, i === 0 ? -Math.PI / 2 : Math.PI / 2, 0]}>
            <mesh>
              <circleGeometry args={[0.21, 18]} />
              <meshStandardMaterial color="#c8a878" map={woodTex.map} roughness={0.88} />
            </mesh>
            {[0.15, 0.09].map((r, j) => (
              <mesh key={j} position={[0, 0, 0.004]}>
                <torusGeometry args={[r, 0.008, 6, 22]} />
                <meshStandardMaterial color="#9a7a52" roughness={0.9} />
              </mesh>
            ))}
          </group>
        ))}
        <mesh position={[0.34, 0.4, 0.06]} scale={[1.1, 0.32, 0.8]}>
          <sphereGeometry args={[0.19, 10, 8]} />
          <meshStandardMaterial color="#4c7a42" roughness={0.94} />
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
          {[0, 1, 2].map((i) => (
            <mesh key={`step-${i}`} position={[-0.44 + i * 0.44, 0.13 + i * 0.02, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.42, 0.26 + i * 0.04, 0.46]} />
              <meshStandardMaterial color={i === 1 ? '#98a2ae' : '#8a94a0'} map={stoneTex.map} normalMap={stoneTex.normalMap} normalScale={STONE_N} roughness={0.9} />
            </mesh>
          ))}
          <mesh position={[-0.2, 0.3, 0.16]} scale={[1.4, 0.35, 0.8]}>
            <sphereGeometry args={[0.1, 10, 7]} />
            <meshStandardMaterial color="#5d7d4a" roughness={0.96} />
          </mesh>
        </>
      ) : (
        <>
          {/* Bankwangen, Latten-Sitzfläche, Rückenlehne und Armlehnen */}
          {[-0.58, 0.58].map((px, i) => (
            <group key={`bench-side-${i}`} position={[px, 0, 0]}>
              <mesh position={[0, 0.2, 0.16]} castShadow>
                <boxGeometry args={[0.06, 0.4, 0.06]} />
                <meshStandardMaterial color={frameColor} map={isBirch ? woodTex.map : undefined} roughness={isBirch ? 0.8 : 0.45} metalness={isBirch ? 0 : 0.7} />
              </mesh>
              <mesh position={[0, 0.42, -0.18]} rotation={[-0.16, 0, 0]} castShadow>
                <boxGeometry args={[0.06, 0.88, 0.06]} />
                <meshStandardMaterial color={frameColor} map={isBirch ? woodTex.map : undefined} roughness={isBirch ? 0.8 : 0.45} metalness={isBirch ? 0 : 0.7} />
              </mesh>
              <mesh position={[0, 0.6, 0.02]} castShadow>
                <boxGeometry args={[0.055, 0.04, 0.46]} />
                <meshStandardMaterial color={slatColor} map={woodTex.map} roughness={0.78} />
              </mesh>
              <mesh position={[0, 0.03, 0]} castShadow>
                <boxGeometry args={[0.08, 0.06, 0.5]} />
                <meshStandardMaterial color={frameColor} roughness={0.6} metalness={isBirch ? 0 : 0.6} />
              </mesh>
            </group>
          ))}
          {[-0.15, 0, 0.15].map((pz, i) => (
            <mesh key={`seat-slat-${i}`} position={[0, 0.42, pz]} castShadow receiveShadow>
              <boxGeometry args={[1.34, 0.045, 0.12]} />
              <meshStandardMaterial color={slatColor} map={woodTex.map} normalMap={woodTex.normalMap} normalScale={WOOD_N} roughness={0.78} />
            </mesh>
          ))}
          {[0.68, 0.86].map((py, i) => (
            <mesh key={`back-slat-${i}`} position={[0, py, -0.24 - (py - 0.68) * 0.16]} rotation={[-0.16, 0, 0]} castShadow>
              <boxGeometry args={[1.34, 0.13, 0.04]} />
              <meshStandardMaterial color={slatColor} map={woodTex.map} normalMap={woodTex.normalMap} normalScale={WOOD_N} roughness={0.78} />
            </mesh>
          ))}
          {/* Schraubenköpfe an den Lattenenden */}
          {[-0.58, 0.58].map((px) =>
            [-0.15, 0.15].map((pz) => (
              <mesh key={`bolt-${px}-${pz}`} position={[px, 0.448, pz]}>
                <cylinderGeometry args={[0.014, 0.014, 0.012, 8]} />
                <meshStandardMaterial color="#45484d" roughness={0.35} metalness={0.85} />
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
  const foliageTex = useMemo(() => getProceduralTextureSet('foliage', 1, 1), []);
  const ready = Date.now() >= lastAt + def.cooldownSec * 1000;
  const y = useMemo(() => resolvePropWorldY(def.areaId, def.x, def.z), [def]);

  const blossomColor =
    def.kind === 'lavender'
      ? '#b38be0'
      : def.kind === 'chamomile'
        ? '#ffd95e'
        : def.kind === 'glow-berries'
          ? '#7ce8ff'
          : def.kind === 'orchid-bowl'
            ? '#f0b8de'
            : def.kind === 'brook-mint'
              ? '#7fd4b0'
              : '#fff3d6';

  return (
    <group
      position={[def.x, y, def.z]}
      onClick={makeClickHandler(() => gatherWorldSpot(def.id))}
      {...POINTER_HANDLERS}
    >
      <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.38, 0.3, 0.16, 12]} />
        <meshStandardMaterial color="#8d6b47" roughness={0.88} />
      </mesh>
      {[-0.14, 0, 0.14].map((ox, idx) => (
        <group key={idx} position={[ox, 0.18, (idx - 1) * 0.08]}>
          <mesh position={[0, 0.08, 0]} castShadow>
            <sphereGeometry args={[0.14, 10, 8]} />
            <meshStandardMaterial
              color="#4f7e49"
              map={foliageTex.map}
              normalMap={foliageTex.normalMap}
              normalScale={FOLIAGE_N}
              roughness={0.86}
            />
          </mesh>
          {ready && (
            <mesh position={[0, 0.22, 0]}>
              <sphereGeometry args={[0.055, 8, 8]} />
              <meshStandardMaterial
                color={blossomColor}
                emissive={blossomColor}
                emissiveIntensity={def.kind === 'glow-berries' ? 1.15 : 0.28}
              />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}

function InteractivePickupProp({ def }: { def: InteractivePickupItemDef }) {
  const heldWorldItemId = useGameStore((s) => s.heldWorldItemId);
  const placed = useGameStore((s) => s.placedWorldItems[def.id]);
  const pickUpWorldItem = useGameStore((s) => s.pickUpWorldItem);
  const haloTex = useMemo(() => getSoftGlowHaloTexture(), []);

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
      {def.kind === 'porcelain-cup' ? (
        <group>
          <mesh position={[0, 0.008, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[0.068, 0.052, 0.014, 14]} />
            <meshStandardMaterial color="#f2ece0" roughness={0.28} />
          </mesh>
          <mesh position={[0, 0.046, 0]} castShadow>
            <cylinderGeometry args={[0.042, 0.032, 0.065, 14]} />
            <meshStandardMaterial color="#e8efe8" roughness={0.26} />
          </mesh>
          <mesh position={[0, 0.072, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.036, 12]} />
            <meshStandardMaterial color="#b47b47" roughness={0.18} />
          </mesh>
          <mesh position={[0.044, 0.046, 0]}>
            <torusGeometry args={[0.018, 0.005, 6, 10]} />
            <meshStandardMaterial color="#e8efe8" roughness={0.26} />
          </mesh>
        </group>
      ) : def.kind === 'brass-lantern' ? (
        <>
          <mesh position={[0, 0.13, 0]} castShadow>
            <cylinderGeometry args={[0.075, 0.09, 0.24, 10]} />
            <meshStandardMaterial
              color="#fff1cc"
              emissive="#ffd688"
              emissiveIntensity={1.25}
              roughness={0.22}
            />
          </mesh>
          <mesh position={[0, 0.26, 0]}>
            <coneGeometry args={[0.09, 0.08, 8]} />
            <meshStandardMaterial color="#b38945" roughness={0.35} metalness={0.78} />
          </mesh>
          <sprite position={[0, 0.14, 0]} scale={[0.55, 0.55, 1]}>
            <spriteMaterial
              map={haloTex}
              color="#ffd991"
              transparent
              opacity={0.35}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </sprite>
        </>
      ) : def.kind === 'star-scroll' ? (
        <group rotation={[0.1, 0.55, Math.PI / 2]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.042, 0.042, 0.36, 12]} />
            <meshStandardMaterial color="#e8d8b5" roughness={0.82} />
          </mesh>
          <mesh>
            <cylinderGeometry args={[0.046, 0.046, 0.05, 12]} />
            <meshStandardMaterial color="#3c5a8a" roughness={0.6} />
          </mesh>
        </group>
      ) : def.kind === 'picnic-basket' ? (
        <group>
          <mesh position={[0, 0.12, 0]} castShadow>
            <boxGeometry args={[0.36, 0.22, 0.26]} />
            <meshStandardMaterial color="#b58954" roughness={0.86} />
          </mesh>
          <mesh position={[0, 0.23, 0]}>
            <torusGeometry args={[0.14, 0.018, 6, 14, Math.PI]} />
            <meshStandardMaterial color="#8f683a" roughness={0.84} />
          </mesh>
        </group>
      ) : (
        /* Brass watering-can / copper mister */
        <group>
          <mesh position={[0, 0.13, 0]} castShadow>
            <cylinderGeometry args={[0.095, 0.125, 0.24, 14]} />
            <meshStandardMaterial
              color={def.kind === 'copper-mister' ? '#c27954' : '#c99f50'}
              roughness={0.3}
              metalness={0.78}
            />
          </mesh>
          <mesh position={[0.13, 0.17, 0]} rotation={[0, 0, -0.65]} castShadow>
            <cylinderGeometry args={[0.014, 0.024, 0.22, 8]} />
            <meshStandardMaterial
              color={def.kind === 'copper-mister' ? '#c27954' : '#c99f50'}
              roughness={0.3}
              metalness={0.78}
            />
          </mesh>
          <mesh position={[-0.1, 0.15, 0]}>
            <torusGeometry args={[0.075, 0.014, 6, 14]} />
            <meshStandardMaterial color="#b38945" roughness={0.32} metalness={0.78} />
          </mesh>
        </group>
      )}
    </group>
  );
}

function InteractiveInspectableProp({ def }: { def: InteractiveInspectableDef }) {
  const inspectWorldFeature = useGameStore((s) => s.inspectWorldFeature);
  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  const woodTex = useMemo(() => getProceduralTextureSet('wood', 1, 1), []);
  const barkTex = useMemo(() => getProceduralTextureSet('bark', 1, 1), []);
  const rockGeo = useMemo(() => createOrganicBoulderGeometry(def.id.length * 13 + 7), [def.id]);
  const detailTier = useMemo(() => currentArchitectureDetailTier(), []);
  const crystalGeo = useMemo(() => createBrilliantCrystalGeometry(0.11, 0.34), []);

  useEffect(() => {
    return () => {
      rockGeo.dispose();
      crystalGeo.dispose();
    };
  }, [rockGeo, crystalGeo]);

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
    const isTelescope = def.kind === 'telescope';
    return (
      <group position={[def.x, y, def.z]} onClick={onInspect} {...POINTER_HANDLERS}>
        <mesh position={[0, isTelescope ? 0.32 : 0.45, 0]} castShadow receiveShadow>
          <cylinderGeometry
            args={[isTelescope ? 0.24 : 0.06, isTelescope ? 0.32 : 0.09, isTelescope ? 0.64 : 0.9, 12]}
          />
          <meshStandardMaterial
            color={isTelescope ? '#9aa5b2' : '#58412d'}
            map={isTelescope ? stoneTex.map : woodTex.map}
            roughness={0.78}
          />
        </mesh>
        <group position={[0, isTelescope ? 0.88 : 0.96, 0]} rotation={[-0.48, 0.65, 0]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry
              args={[isTelescope ? 0.052 : 0.036, isTelescope ? 0.085 : 0.052, isTelescope ? 0.72 : 0.42, 14]}
            />
            <meshStandardMaterial color="#d2aa58" roughness={0.26} metalness={0.86} />
          </mesh>
          <mesh position={[0, 0, isTelescope ? -0.36 : -0.21]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[isTelescope ? 0.072 : 0.044, isTelescope ? 0.072 : 0.044, 0.03, 14]} />
            <meshPhysicalMaterial
              color="#9fdfff"
              emissive="#7bc7ff"
              emissiveIntensity={0.65}
              roughness={0.08}
              clearcoat={1}
              envMapIntensity={1.4}
            />
          </mesh>
          {/* Tubusringe + Okular */}
          {[-0.18, 0.12].map((rz, i) => (
            <mesh key={`tube-ring-${i}`} position={[0, 0, rz]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[isTelescope ? 0.07 : 0.046, 0.012, 8, 18]} />
              <meshStandardMaterial color="#8a6f3f" roughness={0.3} metalness={0.85} />
            </mesh>
          ))}
          <mesh position={[0, 0, isTelescope ? 0.4 : 0.25]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.02, 0.026, 0.08, 10]} />
            <meshStandardMaterial color="#3a3d40" roughness={0.4} metalness={0.8} />
          </mesh>
        </group>
        {/* Dreifuß / Säulenfuß-Verstrebung */}
        {[0, 2.09, 4.19].map((a, i) => (
          <mesh
            key={`tripod-${i}`}
            position={[Math.cos(a) * 0.2, 0.3, Math.sin(a) * 0.2]}
            rotation={[Math.sin(a) * 0.32, 0, -Math.cos(a) * 0.32]}
            castShadow
          >
            <cylinderGeometry args={[0.02, 0.026, 0.68, 8]} />
            <meshStandardMaterial color="#58412d" map={woodTex.map} roughness={0.84} />
          </mesh>
        ))}
      </group>
    );
  }

  if (def.kind === 'sundial') {
    return (
      <group position={[def.x, y, def.z]} onClick={onInspect} {...POINTER_HANDLERS}>
        <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.14, 0.2, 0.72, 14]} />
          <meshStandardMaterial color="#cbcac0" map={stoneTex.map} roughness={0.82} />
        </mesh>
        <mesh position={[0, 0.75, 0]} castShadow>
          <cylinderGeometry args={[0.32, 0.32, 0.06, 18]} />
          <meshStandardMaterial color="#c9a555" roughness={0.32} metalness={0.8} />
        </mesh>
        <mesh position={[0, 0.84, 0]} rotation={[0.45, 0, 0]} castShadow>
          <boxGeometry args={[0.02, 0.18, 0.16]} />
          <meshStandardMaterial color="#b38840" roughness={0.34} metalness={0.82} />
        </mesh>
        {/* Sockelstufe, Kapitellring und Stundenmarken */}
        <mesh position={[0, 0.04, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.3, 0.36, 0.08, 14]} />
          <meshStandardMaterial color="#b8b5aa" map={stoneTex.map} roughness={0.88} />
        </mesh>
        <mesh position={[0, 0.68, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <torusGeometry args={[0.17, 0.028, 8, 20]} />
          <meshStandardMaterial color="#cbcac0" map={stoneTex.map} roughness={0.85} />
        </mesh>
        {Array.from({ length: 12 }, (_, i) => {
          const a = (i / 12) * Math.PI * 2;
          return (
            <mesh key={`hour-${i}`} position={[Math.cos(a) * 0.26, 0.785, Math.sin(a) * 0.26]} rotation={[0, -a, 0]}>
              <boxGeometry args={[0.045, 0.012, 0.014]} />
              <meshStandardMaterial color="#6e5a33" roughness={0.4} metalness={0.75} />
            </mesh>
          );
        })}
        <mesh position={[0.22, 0.03, 0.16]} scale={[1.3, 0.4, 1]}>
          <sphereGeometry args={[0.09, 10, 7]} />
          <meshStandardMaterial color="#5d7d4a" roughness={0.96} />
        </mesh>
      </group>
    );
  }

  if (def.kind === 'easel') {
    return (
      <group
        position={[def.x, y, def.z]}
        rotation={[0, 0.55, 0]}
        onClick={onInspect}
        {...POINTER_HANDLERS}
      >
        <mesh position={[-0.24, 0.62, 0]} rotation={[0.12, 0, -0.16]} castShadow>
          <cylinderGeometry args={[0.024, 0.028, 1.32, 8]} />
          <meshStandardMaterial color="#7d583a" map={woodTex.map} roughness={0.84} />
        </mesh>
        <mesh position={[0.24, 0.62, 0]} rotation={[0.12, 0, 0.16]} castShadow>
          <cylinderGeometry args={[0.024, 0.028, 1.32, 8]} />
          <meshStandardMaterial color="#7d583a" map={woodTex.map} roughness={0.84} />
        </mesh>
        <mesh position={[0, 0.58, -0.25]} rotation={[-0.28, 0, 0]} castShadow>
          <cylinderGeometry args={[0.024, 0.028, 1.25, 8]} />
          <meshStandardMaterial color="#6e4d33" map={woodTex.map} roughness={0.84} />
        </mesh>
        {/* Canvas */}
        <mesh position={[0, 0.84, 0.06]} rotation={[-0.14, 0, 0]} castShadow>
          <boxGeometry args={[0.64, 0.48, 0.03]} />
          <meshStandardMaterial color="#f2ead6" roughness={0.88} />
        </mesh>
        {/* Bilderrahmen + Ablage der Staffelei */}
        {[-0.33, 0.33].map((px, i) => (
          <mesh key={`frame-v-${i}`} position={[px, 0.84, 0.07]} rotation={[-0.14, 0, 0]} castShadow>
            <boxGeometry args={[0.04, 0.52, 0.035]} />
            <meshStandardMaterial color="#6e4d33" map={woodTex.map} roughness={0.82} />
          </mesh>
        ))}
        {[-0.25, 0.25].map((py, i) => (
          <mesh key={`frame-h-${i}`} position={[0, 0.84 + py, 0.07 - py * 0.14]} rotation={[-0.14, 0, 0]} castShadow>
            <boxGeometry args={[0.68, 0.04, 0.035]} />
            <meshStandardMaterial color="#6e4d33" map={woodTex.map} roughness={0.82} />
          </mesh>
        ))}
        <mesh position={[0, 0.56, 0.1]} castShadow>
          <boxGeometry args={[0.6, 0.035, 0.09]} />
          <meshStandardMaterial color="#7d583a" map={woodTex.map} roughness={0.84} />
        </mesh>
        {/* Painted watercolor meadow swatch */}
        <mesh position={[0, 0.84, 0.078]} rotation={[-0.14, 0, 0]}>
          <planeGeometry args={[0.56, 0.4]} />
          <meshStandardMaterial color="#8eb87c" roughness={0.86} />
        </mesh>
      </group>
    );
  }

  if (def.kind === 'orchid-cloche') {
    return (
      <group position={[def.x, y, def.z]} onClick={onInspect} {...POINTER_HANDLERS}>
        <mesh position={[0, 0.34, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.26, 0.3, 0.68, 14]} />
          <meshStandardMaterial color="#684a33" map={woodTex.map} roughness={0.8} />
        </mesh>
        <mesh position={[0, 0.82, 0]}>
          <sphereGeometry args={[0.08, 10, 8]} />
          <meshStandardMaterial
            color="#e7b8ff"
            emissive="#c980ff"
            emissiveIntensity={1.25}
          />
        </mesh>
        {/* Tablett, Erde, Stängel und Glasknopf der Cloche */}
        <mesh position={[0, 0.7, 0]} castShadow>
          <cylinderGeometry args={[0.27, 0.24, 0.045, 16]} />
          <meshStandardMaterial color="#8a6f3f" roughness={0.34} metalness={0.8} />
        </mesh>
        <mesh position={[0, 0.73, 0]}>
          <cylinderGeometry args={[0.17, 0.19, 0.04, 14]} />
          <meshStandardMaterial color="#3d2c20" roughness={0.98} />
        </mesh>
        <mesh position={[0, 0.79, 0]} castShadow>
          <cylinderGeometry args={[0.012, 0.016, 0.12, 8]} />
          <meshStandardMaterial color="#4c7a42" roughness={0.9} />
        </mesh>
        <mesh position={[0, 0.88, 0]}>
          <cylinderGeometry args={[0.18, 0.22, 0.42, 16]} />
          <meshPhysicalMaterial
            color="#e6f7f5"
            roughness={0.06}
            clearcoat={1}
            envMapIntensity={1.5}
            transparent
            opacity={0.34}
          />
        </mesh>
        <mesh position={[0, 1.12, 0]} castShadow>
          <sphereGeometry args={[0.04, 12, 9]} />
          <meshPhysicalMaterial color="#e6f7f5" roughness={0.08} clearcoat={1} envMapIntensity={1.4} transparent opacity={0.6} />
        </mesh>
      </group>
    );
  }

  if (def.kind === 'cave-grotto' || def.kind === 'waterfall-grotto' || def.kind === 'root-hollow' || def.kind === 'hollow-oak') {
    const isWood = def.kind === 'root-hollow' || def.kind === 'hollow-oak';
    return (
      <group position={[def.x, y, def.z]} onClick={onInspect} {...POINTER_HANDLERS}>
        <mesh geometry={rockGeo} scale={[1.35, 0.95, 1.15]} position={[0, 0.36, 0]} castShadow receiveShadow>
          <meshStandardMaterial
            color={isWood ? '#5c4432' : '#6b7678'}
            map={isWood ? barkTex.map : stoneTex.map}
            normalMap={isWood ? barkTex.normalMap : stoneTex.normalMap}
            normalScale={isWood ? BARK_N : STONE_N}
            roughness={0.92}
          />
        </mesh>
        {/* Schwellensteine, Moos und Bogensteine am Eingang */}
        {[-0.3, 0, 0.3].map((px, i) => (
          <mesh key={`threshold-${i}`} position={[px, 0.03, 0.52]} receiveShadow castShadow>
            <cylinderGeometry args={[0.17, 0.2, 0.07, 9]} />
            <meshStandardMaterial color={isWood ? '#7a6a58' : '#7d847e'} map={stoneTex.map} roughness={0.92} />
          </mesh>
        ))}
        <mesh position={[-0.42, 0.62, 0.3]} scale={[1.2, 0.5, 0.8]}>
          <sphereGeometry args={[0.16, 10, 7]} />
          <meshStandardMaterial color="#5d7d4a" roughness={0.96} />
        </mesh>
        <mesh position={[0.18, 0.45, 0.14]} geometry={crystalGeo}>
          <meshPhysicalMaterial
            color={isWood ? '#ffdf94' : '#8ce3ff'}
            emissive={isWood ? '#ffb95e' : '#56ccf2'}
            emissiveIntensity={1.15}
            roughness={0.14}
            clearcoat={1}
          />
        </mesh>
      </group>
    );
  }

  // Archäologie-Ruinen (world/archaeology.ts): verwitterter Stein,
  // Moos und eine dezente Fund-Markierung statt Leuchtsäule.
  if (
    def.kind === 'ruin-column' ||
    def.kind === 'ruin-arch' ||
    def.kind === 'ruin-tablet' ||
    def.kind === 'ruin-mosaic'
  ) {
    const stoneMat = (
      <meshStandardMaterial
        color="#9a958a"
        map={stoneTex.map}
        normalMap={stoneTex.normalMap}
        normalScale={STONE_N}
        roughness={0.94}
      />
    );
    const rubble: BoxTransform[] = [
      { position: [0.48, 0.05, -0.3], rotation: [0.2, 0.7, 0.1], scale: [0.22, 0.11, 0.16], color: '#a49d90' },
      { position: [-0.5, 0.04, 0.24], rotation: [-0.1, 1.9, 0.25], scale: [0.18, 0.09, 0.14], color: '#8f8a7e' },
      { position: [0.3, 0.035, 0.48], rotation: [0.3, 0.2, -0.15], scale: [0.15, 0.08, 0.12], color: '#b0a898' },
      { position: [-0.38, 0.03, -0.42], rotation: [0, 2.6, 0.2], scale: [0.13, 0.07, 0.11], color: '#98938a' },
    ];
    const mossPatches: BoxTransform[] = [
      { position: [0.34, 0.1, 0.3], rotation: [0, 0.6, 0], scale: [0.3, 0.045, 0.2], color: '#6d8a56' },
      { position: [-0.4, 0.09, -0.18], rotation: [0, 2.1, 0], scale: [0.26, 0.04, 0.18], color: '#5d7d4a' },
      { position: [0.05, 0.1, -0.46], rotation: [0, 1.2, 0], scale: [0.34, 0.04, 0.16], color: '#52703f' },
    ];
    const mosaicItems: BoxTransform[] = [];
    if (def.kind === 'ruin-mosaic') {
      const step = detailTier === 'full' ? 0.085 : 0.12;
      let idx = 0;
      for (let gx = -5; gx <= 5; gx++) {
        for (let gz = -5; gz <= 5; gz++) {
          const x = gx * step;
          const z = gz * step;
          const r = Math.hypot(x, z);
          idx++;
          if (r > 0.42 || idx % 17 === 0) continue;
          mosaicItems.push({
            position: [x, 0.145, z],
            rotation: [0, (idx % 5) * 0.06, 0],
            scale: [step * 0.86, 0.025, step * 0.86],
            color: r > 0.3 ? '#7d94b8' : r > 0.17 ? '#c9c2b2' : '#8fae94',
          });
        }
      }
    }
    return (
      <group position={[def.x, y, def.z]} onClick={onInspect} {...POINTER_HANDLERS}>
        {/* Fundamentplatten mit Fugen statt einer glatten Scheibe */}
        {[-0.27, 0.27].map((px) =>
          [-0.27, 0.27].map((pz) => (
            <mesh key={`slab-${px}-${pz}`} position={[px, 0.04, pz]} receiveShadow castShadow>
              <boxGeometry args={[0.52, 0.09, 0.52]} />
              <meshStandardMaterial color="#7d8474" map={stoneTex.map} normalMap={stoneTex.normalMap} normalScale={STONE_N} roughness={0.96} />
            </mesh>
          )),
        )}
        <InstancedBoxes items={rubble} surface="stone" tint="#a8a296" roughness={0.95} />
        <InstancedBoxes items={mossPatches} surface="moss" tint="#7d9a66" roughness={0.96} castShadow={false} />
        {def.kind === 'ruin-column' && (
          <group rotation={[0.04, 0.4, 0.06]}>
            {/* Basis mit Torus-Profil, kannelierter Schaft in Trommeln, Kapitell */}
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
          </group>
        )}
        {def.kind === 'ruin-arch' && (
          <group rotation={[0, -0.35, 0]}>
            {/* Pfeiler aus Quaderlagen mit Kämpfersteinen + Keilsteinbogen */}
            {[-0.42, 0.44].map((px, side) => (
              <group key={`pier-${side}`} position={[px, 0, 0]} rotation={[0, 0, side === 0 ? 0.03 : -0.06]}>
                {[0.16, 0.38, 0.6].map((cy, i) => (
                  <mesh key={i} position={[i % 2 === 0 ? 0.012 : -0.012, cy, 0]} castShadow receiveShadow>
                    <boxGeometry args={[0.26, 0.21, 0.32]} />
                    {stoneMat}
                  </mesh>
                ))}
                <mesh position={[0, 0.75, 0]} castShadow>
                  <boxGeometry args={[0.34, 0.09, 0.38]} />
                  {stoneMat}
                </mesh>
              </group>
            ))}
            <group position={[0.01, 0.78, 0]} rotation={[0, 0, -0.03]}>
              <VoussoirArch radius={0.44} depth={0.34} color="#9a958a" tier={detailTier} />
            </group>
            <mesh position={[0.18, 0.09, 0.42]} rotation={[0.4, 0.8, 0.2]} castShadow>
              <boxGeometry args={[0.16, 0.13, 0.3]} />
              {stoneMat}
            </mesh>
          </group>
        )}
        {def.kind === 'ruin-tablet' && (
          <group rotation={[-0.16, 0.3, 0.03]}>
            {/* Stützsockel, gerahmte Tafel, Inschrift und Riss */}
            <mesh position={[0, 0.08, -0.06]} castShadow receiveShadow>
              <boxGeometry args={[0.44, 0.16, 0.3]} />
              {stoneMat}
            </mesh>
            <mesh position={[0, 0.48, 0]} castShadow receiveShadow>
              <boxGeometry args={[0.52, 0.72, 0.09]} />
              {stoneMat}
            </mesh>
            {[-0.24, 0.24].map((px, i) => (
              <mesh key={`tablet-frame-${i}`} position={[px, 0.48, 0.05]} castShadow>
                <boxGeometry args={[0.045, 0.68, 0.02]} />
                <meshStandardMaterial color="#8a857a" map={stoneTex.map} roughness={0.94} />
              </mesh>
            ))}
            <mesh position={[0, 0.82, 0.05]} castShadow>
              <boxGeometry args={[0.52, 0.045, 0.02]} />
              <meshStandardMaterial color="#8a857a" map={stoneTex.map} roughness={0.94} />
            </mesh>
            {[0.68, 0.56, 0.44, 0.32].map((lineY, i) => (
              <mesh key={lineY} position={[i % 2 === 0 ? -0.02 : 0.03, lineY, 0.048]}>
                <boxGeometry args={[0.34 - i * 0.03, 0.022, 0.006]} />
                <meshStandardMaterial color="#5d594f" roughness={0.95} />
              </mesh>
            ))}
            <mesh position={[0.13, 0.42, 0.05]} rotation={[0, 0, 0.5]}>
              <boxGeometry args={[0.014, 0.42, 0.008]} />
              <meshStandardMaterial color="#4c4840" roughness={0.97} />
            </mesh>
            <mesh position={[-0.16, 0.2, 0.05]} scale={[1.2, 0.6, 0.4]}>
              <sphereGeometry args={[0.09, 10, 7]} />
              <meshStandardMaterial color="#5d7d4a" roughness={0.96} />
            </mesh>
          </group>
        )}
        {def.kind === 'ruin-mosaic' && (
          <group>
            <mesh position={[0, 0.09, 0]} receiveShadow castShadow>
              <cylinderGeometry args={[0.48, 0.52, 0.09, 20]} />
              {stoneMat}
            </mesh>
            {/* Tesserae-Raster mit Ringmuster, einige Steine fehlen */}
            <InstancedBoxes
              items={mosaicItems}
              surface="stone"
              tint="#d8d2c4"
              roughness={0.62}
              castShadow={false}
            />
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
        <meshStandardMaterial color="#6e4e34" map={woodTex.map} roughness={0.86} />
      </mesh>
      <mesh position={[0.08, 0.96, 0]} rotation={[0, 0.25, 0]} castShadow>
        <boxGeometry args={[0.52, 0.14, 0.04]} />
        <meshStandardMaterial color="#9e7852" map={woodTex.map} roughness={0.82} />
      </mesh>
      <mesh position={[-0.08, 0.76, 0]} rotation={[0, -0.35, 0]} castShadow>
        <boxGeometry args={[0.48, 0.13, 0.04]} />
        <meshStandardMaterial color="#8c6744" map={woodTex.map} roughness={0.82} />
      </mesh>
      {/* Pfostenkappe, Schildnägel und Steinpackung am Fuß */}
      <mesh position={[0, 1.2, 0]} rotation={[0, Math.PI / 4, 0]} castShadow>
        <coneGeometry args={[0.09, 0.11, 4]} />
        <meshStandardMaterial color="#5c412c" map={woodTex.map} roughness={0.84} />
      </mesh>
      {[0.96, 0.76].map((py, i) => (
        <mesh key={`sign-nail-${i}`} position={[0, py, 0.035]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.013, 0.013, 0.02, 8]} />
          <meshStandardMaterial color="#3a3d40" roughness={0.42} metalness={0.8} />
        </mesh>
      ))}
      {[0, 1.26, 2.51, 3.77, 5.03].map((a, i) => (
        <mesh key={`sign-stone-${i}`} position={[Math.cos(a) * 0.14, 0.035, Math.sin(a) * 0.14]} rotation={[0.2, a, 0.1]} castShadow>
          <boxGeometry args={[0.13, 0.08, 0.1]} />
          <meshStandardMaterial color="#8d897e" map={stoneTex.map} roughness={0.92} />
        </mesh>
      ))}
      <mesh position={[0.16, 0.03, 0.1]} scale={[1.3, 0.4, 1]}>
        <sphereGeometry args={[0.08, 10, 7]} />
        <meshStandardMaterial color="#5d7d4a" roughness={0.96} />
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
      ref={ringRef}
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

  return (
    <group>
      {lights.map((def) => (
        <InteractiveLightProp key={def.id} def={def} />
      ))}
      {openables.map((def) => (
        <InteractiveOpenableProp key={def.id} def={def} />
      ))}
      {mechanisms.map((def) => (
        <InteractiveMechanismProp key={def.id} def={def} />
      ))}
      {seats.map((def) => (
        <InteractiveSeatProp key={def.id} def={def} />
      ))}
      {gathers.map((def) => (
        <InteractiveGatherProp key={def.id} def={def} />
      ))}
      {pickups.map((def) => (
        <InteractivePickupProp key={def.id} def={def} />
      ))}
      {inspectables.map((def) => (
        <InteractiveInspectableProp key={def.id} def={def} />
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
