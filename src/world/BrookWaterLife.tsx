import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { characterMotionState } from '../character/characterState';
import { useGameStore } from '../state/useGameStore';
import {
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
  isWeatherRaining,
  isWeatherSnowing,
} from './atmosphereCatalog';
import {
  WHISPERING_BROOK_WATERFALL_POOL,
  getWhisperingBrookStreamCenterZ,
} from './terrainMath';
import {
  creatureIndividualTint,
  creatureSurfaceProps,
} from './creatureTextures';
import {
  applyArcLengthLatheUvs,
  normalizeShapeUvs,
} from './creatureUvs';
import {
  getWaterLifeActivity,
  stepBrookCritter,
  type BrookCritterKind,
  type BrookCritterState,
} from './waterLife';

/**
 * Small water life for Whispering Brook: a few fish holding station in the
 * stream and circling the waterfall pool, tadpoles drifting in the basin,
 * and water striders skating the calm reaches. Behaviour (current following,
 * startle, day/night activity) is the pure logic in waterLife.ts; this
 * component only renders it. The brook water surface is opaque, so fish
 * swim with their backs just breaking the surface, as in a shallow stream.
 */

interface CritterSeed {
  kind: BrookCritterKind;
  x: number;
  zOffset: number;
  phase: number;
  color: string;
  inPool: boolean;
  scale: number;
}

const CRITTER_SEEDS: CritterSeed[] = [
  // Stream fish, one per reach
  { kind: 'fish', x: -11.2, zOffset: 0.15, phase: 0.4, color: '#7d8f6a', inPool: false, scale: 1 },
  { kind: 'fish', x: -6.4, zOffset: -0.2, phase: 2.1, color: '#8fa3a8', inPool: false, scale: 0.9 },
  { kind: 'fish', x: -1.2, zOffset: 0.1, phase: 4.0, color: '#6f8563', inPool: false, scale: 1.05 },
  { kind: 'fish', x: 4.2, zOffset: -0.15, phase: 5.3, color: '#93a58b', inPool: false, scale: 0.85 },
  // Pool fish
  { kind: 'fish', x: WHISPERING_BROOK_WATERFALL_POOL.x + 1.1, zOffset: -0.7, phase: 1.2, color: '#7d8f6a', inPool: true, scale: 1 },
  { kind: 'fish', x: WHISPERING_BROOK_WATERFALL_POOL.x - 1.3, zOffset: 0.9, phase: 3.6, color: '#a8b39a', inPool: true, scale: 0.8 },
  // Tadpoles drifting in the basin
  { kind: 'tadpole', x: WHISPERING_BROOK_WATERFALL_POOL.x + 0.7, zOffset: 1.1, phase: 0.9, color: '#3d3428', inPool: true, scale: 1 },
  { kind: 'tadpole', x: WHISPERING_BROOK_WATERFALL_POOL.x - 0.9, zOffset: -1.2, phase: 2.7, color: '#4a3d2c', inPool: true, scale: 0.9 },
  { kind: 'tadpole', x: WHISPERING_BROOK_WATERFALL_POOL.x + 1.6, zOffset: 0.4, phase: 4.4, color: '#3d3428', inPool: true, scale: 1.1 },
  { kind: 'tadpole', x: WHISPERING_BROOK_WATERFALL_POOL.x - 1.7, zOffset: -0.3, phase: 5.8, color: '#54432f', inPool: true, scale: 0.85 },
  // Water striders on calm water
  { kind: 'strider', x: -12.6, zOffset: 0.2, phase: 1.7, color: '#4c4238', inPool: false, scale: 1 },
  { kind: 'strider', x: -8.6, zOffset: -0.3, phase: 3.9, color: '#574a3d', inPool: false, scale: 0.9 },
  { kind: 'strider', x: WHISPERING_BROOK_WATERFALL_POOL.x + 0.4, zOffset: -1.6, phase: 0.2, color: '#4c4238', inPool: true, scale: 1 },
];

function createFishBodyGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.11),
    new THREE.Vector2(0.016, -0.085),
    new THREE.Vector2(0.03, -0.03),
    new THREE.Vector2(0.034, 0.02),
    new THREE.Vector2(0.026, 0.07),
    new THREE.Vector2(0.012, 0.1),
    new THREE.Vector2(0.0, 0.115),
  ];
  const geom = new THREE.LatheGeometry(pts, 12);
  applyArcLengthLatheUvs(geom, pts);
  geom.scale(0.62, 1.0, 1.0);
  geom.rotateX(Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createFishTailGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(-0.012, 0.045);
  shape.quadraticCurveTo(0, 0.058, 0.012, 0.045);
  shape.lineTo(0, 0);
  shape.closePath();
  const geom = new THREE.ShapeGeometry(shape, 6);
  normalizeShapeUvs(geom, 0.09);
  geom.rotateY(Math.PI / 2);
  geom.translate(0, 0, -0.1);
  geom.computeVertexNormals();
  return geom;
}

function createFishPectoralFinGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.005);
  shape.bezierCurveTo(0.014, 0.014, 0.036, 0.01, 0.04, -0.004);
  shape.bezierCurveTo(0.03, -0.015, 0.01, -0.012, 0, -0.005);
  shape.closePath();
  const geom = new THREE.ShapeGeometry(shape, 7);
  normalizeShapeUvs(geom, 0.08);
  geom.rotateX(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createFishDorsalFinGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.028, 0);
  shape.quadraticCurveTo(0.012, 0.024, -0.016, 0.026);
  shape.quadraticCurveTo(-0.028, 0.012, -0.034, 0);
  shape.closePath();
  const geom = new THREE.ShapeGeometry(shape, 7);
  normalizeShapeUvs(geom, 0.08);
  // Shape-+X ist die steile Vorderkante und muss nach +Z (Kopf) zeigen:
  // rotateY(-PI/2) bildet +X auf +Z ab, +PI/2 spiegelte die Flosse.
  geom.rotateY(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

function createTadpoleGeometry(): THREE.BufferGeometry {
  // Continuous sculpted teardrop head tapering smoothly into tail base
  const pts = [
    new THREE.Vector2(0.0, -0.025),
    new THREE.Vector2(0.006, -0.015),
    new THREE.Vector2(0.017, 0.005),
    new THREE.Vector2(0.023, 0.026),
    new THREE.Vector2(0.02, 0.044),
    new THREE.Vector2(0.01, 0.055),
    new THREE.Vector2(0.0, 0.058),
  ];
  const body = new THREE.LatheGeometry(pts, 12);
  applyArcLengthLatheUvs(body, pts);
  body.scale(0.92, 1.0, 0.72);
  body.rotateX(Math.PI / 2);

  const tailShape = new THREE.Shape();
  tailShape.moveTo(0, 0.009);
  tailShape.quadraticCurveTo(-0.045, 0.014, -0.095, 0.0);
  tailShape.quadraticCurveTo(-0.045, -0.012, 0, -0.008);
  tailShape.closePath();
  const tail = new THREE.ShapeGeometry(tailShape, 8);
  normalizeShapeUvs(tail, 0.09);
  // Schwanzspitze liegt in der Shape bei -X und muss nach -Z (hinten):
  // rotateY(-PI/2) bildet -X auf -Z ab, +PI/2 steckte ihn durch den Kopf.
  tail.rotateY(-Math.PI / 2);
  tail.translate(0, 0, -0.016);

  const merged = mergeGeometries(
    [body.toNonIndexed(), tail.toNonIndexed()],
    false,
  );
  body.dispose();
  tail.dispose();
  merged.computeVertexNormals();
  return merged;
}

function createStriderGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  // Segmented slender head + thorax + abdomen Lathe body
  const pts = [
    new THREE.Vector2(0.0, -0.036),
    new THREE.Vector2(0.0045, -0.028),
    new THREE.Vector2(0.006, -0.01),
    new THREE.Vector2(0.0042, 0.004),
    new THREE.Vector2(0.0085, 0.016),
    new THREE.Vector2(0.007, 0.026),
    new THREE.Vector2(0.0038, 0.032),
    new THREE.Vector2(0.0055, 0.038),
    new THREE.Vector2(0.0, 0.043),
  ];
  const body = new THREE.LatheGeometry(pts, 10);
  applyArcLengthLatheUvs(body, pts);
  body.rotateX(Math.PI / 2);
  parts.push(body.toNonIndexed());
  body.dispose();

  // Six articulated bent skating legs (short forelegs + swept mid/hind legs)
  const legSpecs: Array<{
    attachZ: number;
    knee: [number, number, number];
    foot: [number, number, number];
  }> = [
    { attachZ: 0.022, knee: [0.016, 0.009, 0.032], foot: [0.026, -0.006, 0.042] },
    { attachZ: 0.012, knee: [0.032, 0.014, 0.022], foot: [0.072, -0.007, 0.036] },
    { attachZ: -0.006, knee: [0.028, 0.013, -0.026], foot: [0.064, -0.007, -0.056] },
  ];
  for (const side of [-1, 1]) {
    for (const spec of legSpecs) {
      const curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(side * 0.005, 0.001, spec.attachZ),
        new THREE.Vector3(side * spec.knee[0], spec.knee[1], spec.knee[2]),
        new THREE.Vector3(side * spec.foot[0], spec.foot[1], spec.foot[2]),
      ]);
      const leg = new THREE.TubeGeometry(curve, 6, 0.0014, 5, false);
      parts.push(leg.toNonIndexed());
      leg.dispose();
    }
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

export function BrookWaterLife() {
  const fishBodyGeo = useMemo(() => createFishBodyGeometry(), []);
  const fishTailGeo = useMemo(() => createFishTailGeometry(), []);
  const fishPectoralGeo = useMemo(() => createFishPectoralFinGeometry(), []);
  const fishDorsalGeo = useMemo(() => createFishDorsalFinGeometry(), []);
  const tadpoleGeo = useMemo(() => createTadpoleGeometry(), []);
  const striderGeo = useMemo(() => createStriderGeometry(), []);

  const groupRefs = useRef<Array<THREE.Group | null>>([]);
  const tailRefs = useRef<Array<THREE.Mesh | null>>([]);
  const crittersRef = useRef<BrookCritterState[]>(
    CRITTER_SEEDS.map((seed) => ({
      kind: seed.kind,
      x: seed.x,
      z: seed.inPool
        ? WHISPERING_BROOK_WATERFALL_POOL.z + seed.zOffset
        : getWhisperingBrookStreamCenterZ(seed.x) + seed.zOffset,
      heading: seed.phase,
      phase: seed.phase,
      startleTimer: 0,
      inPool: seed.inPool,
    })),
  );

  useEffect(() => {
    return () => {
      fishBodyGeo.dispose();
      fishTailGeo.dispose();
      fishPectoralGeo.dispose();
      fishDorsalGeo.dispose();
      tadpoleGeo.dispose();
      striderGeo.dispose();
    };
  }, [fishBodyGeo, fishTailGeo, fishPectoralGeo, fishDorsalGeo, tadpoleGeo, striderGeo]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.08);
    const t = clock.getElapsedTime();
    const state = useGameStore.getState();
    const { resolvedTimeOfDay, resolvedWeather } = getEffectiveAtmosphereModes(
      state,
      getAtmosphereElapsedSec(),
    );
    const raining =
      isWeatherRaining(resolvedWeather) || isWeatherSnowing(resolvedWeather);
    const critters = crittersRef.current;

    for (let i = 0; i < critters.length; i++) {
      const group = groupRefs.current[i];
      if (!group) continue;
      const critter = critters[i];
      const seed = CRITTER_SEEDS[i];

      // Striders shelter from rain; fish/tadpoles stay out in it.
      group.visible = !(raining && critter.kind === 'strider');
      if (!group.visible) continue;

      const activity = getWaterLifeActivity(resolvedTimeOfDay, critter.kind);
      const waterY = stepBrookCritter(critter, delta, {
        time: t,
        activity,
        playerX: characterMotionState.x,
        playerZ: characterMotionState.z,
      });

      const bob = Math.sin(t * 2.4 + critter.phase) * 0.006;
      const yOffset =
        critter.kind === 'fish'
          ? -0.016 + bob
          : critter.kind === 'tadpole'
            ? -0.006 + bob * 0.6
            : 0.012;
      group.position.set(critter.x, waterY + yOffset, critter.z);
      group.rotation.y =
        critter.heading +
        (critter.kind === 'fish'
          ? Math.sin(t * 7 + critter.phase) * 0.07 * activity
          : 0);
      group.scale.setScalar(seed.scale);

      const tail = tailRefs.current[i];
      if (tail) {
        const wagSpeed = critter.startleTimer > 0 ? 16 : 8;
        tail.rotation.y =
          Math.sin(t * wagSpeed + critter.phase) * (0.25 + 0.3 * activity);
      }
    }
  });

  // Paket E: Schuppen/Finnenmembran/feuchte Haut/Chitin statt glatt.
  const scaleTex = creatureSurfaceProps('scale', 3, 3);
  const finTex = creatureSurfaceProps('membrane', 1, 1);
  const tadpoleTex = creatureSurfaceProps('skin', 2, 2);
  const striderTex = creatureSurfaceProps('chitin', 2, 2);

  return (
    <group>
      {CRITTER_SEEDS.map((seed, idx) => (
        <group
          key={`brook-critter-${idx}`}
          ref={(el) => {
            groupRefs.current[idx] = el;
          }}
        >
          {seed.kind === 'fish' && (
            <>
              <mesh geometry={fishBodyGeo}>
                <meshPhysicalMaterial
                  {...scaleTex}
                  color={creatureIndividualTint(seed.color, 200 + idx)}
                  roughness={0.8}
                  metalness={0.18}
                  iridescence={0.35}
                  clearcoat={0.5}
                  clearcoatRoughness={0.25}
                />
              </mesh>
              <mesh geometry={fishDorsalGeo} position={[0, 0.025, 0.005]}>
                <meshPhysicalMaterial
                  {...finTex}
                  color={creatureIndividualTint(seed.color, 200 + idx)}
                  side={THREE.DoubleSide}
                  transparent
                  opacity={0.88}
                  iridescence={0.28}
                />
              </mesh>
              {[-1, 1].map((side) => (
                <group key={side}>
                  <mesh
                    geometry={fishPectoralGeo}
                    position={[side * 0.017, -0.007, 0.026]}
                    scale={[side, 1, 1]}
                    rotation={[0, side * -0.35, side * -0.15]}
                  >
                    <meshPhysicalMaterial
                      {...finTex}
                      color={creatureIndividualTint(seed.color, 200 + idx)}
                      side={THREE.DoubleSide}
                      transparent
                      opacity={0.85}
                    />
                  </mesh>
                  <mesh position={[side * 0.013, 0.008, 0.082]}>
                    <sphereGeometry args={[0.0042, 8, 6]} />
                    <meshPhysicalMaterial color="#1a1714" roughness={0.15} clearcoat={0.9} />
                  </mesh>
                </group>
              ))}
              <mesh
                geometry={fishTailGeo}
                ref={(el) => {
                  tailRefs.current[idx] = el;
                }}
              >
                <meshPhysicalMaterial
                  {...finTex}
                  color={creatureIndividualTint(seed.color, 200 + idx)}
                  side={THREE.DoubleSide}
                  transparent
                  opacity={0.9}
                  iridescence={0.3}
                />
              </mesh>
            </>
          )}
          {seed.kind === 'tadpole' && (
            <mesh geometry={tadpoleGeo}>
              <meshPhysicalMaterial {...tadpoleTex} color={creatureIndividualTint(seed.color, 220 + idx)} roughness={0.6} clearcoat={0.6} clearcoatRoughness={0.25} />
            </mesh>
          )}
          {seed.kind === 'strider' && (
            <mesh geometry={striderGeo}>
              <meshPhysicalMaterial {...striderTex} color={creatureIndividualTint(seed.color, 240 + idx)} />
            </mesh>
          )}
        </group>
      ))}
    </group>
  );
}
