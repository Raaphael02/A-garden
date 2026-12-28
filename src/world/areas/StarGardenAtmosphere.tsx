import { useEffect, useMemo, useRef } from 'react';
import { StaticBatch } from '../StaticBatch';
import { STATIC_BATCH_ROOT_NAME } from '../staticBatch';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { startStarGardenMusic } from '../../audio/gentleSounds';
import { useGameStore } from '../../state/useGameStore';
import { getAreaHeight } from '../terrainMath';
import {
  createBotanicalLotusFlowerGeometry,
  createBrilliantCrystalGeometry,
  createOrganicShrubGeometry,
  getSoftGlowHaloTexture,
} from '../organicGeometries';
import { sharedCanopyMaterial } from '../vegetationMaterials';
import { getProceduralTextureSet } from '../proceduralTextures';
import {
  WATER_LEVEL_BASIN_SCALE,
  getScaledWaterLevelOffset,
} from '../waterLevel';
import {
  getSitRootYForSurface,
  STAR_BENCH_CUSHION,
  STAR_BENCH_CUSHION_TOP_Y,
  STAR_GARDEN_BENCH_POS,
  STAR_GARDEN_BENCH_ROT_Y,
} from '../placementGeometry';
import { Cushion } from '../architectureDetail';
import { isLowEndTier } from '../buildingMaterials';
import {
  createCrystalLanternCradleGeometry,
  createLanternCageAssemblyGeometry,
  createSandstoneColumnGeometry,
} from '../props/detailGeometries';

const STAR_STONE_N = new THREE.Vector2(0.7, 0.7);
const STAR_FOLIAGE_N = new THREE.Vector2(0.45, 0.45);

// Bankposition/-ausrichtung kommen aus placementGeometry (dort hängen
// auch die Napfpositionen unter der Bank); Re-Export für Bestandskonsumenten.
export { STAR_GARDEN_BENCH_POS, STAR_GARDEN_BENCH_ROT_Y };

export function getStarGardenBenchSitSpot() {
  const benchY = getAreaHeight('star-garden', STAR_GARDEN_BENCH_POS.x, STAR_GARDEN_BENCH_POS.z);
  return {
    label: 'die Mondsteinbank',
    seatX: STAR_GARDEN_BENCH_POS.x + Math.sin(STAR_GARDEN_BENCH_ROT_Y) * 0.04,
    seatY: benchY + getSitRootYForSurface(STAR_BENCH_CUSHION_TOP_Y),
    seatZ: STAR_GARDEN_BENCH_POS.z + Math.cos(STAR_GARDEN_BENCH_ROT_Y) * 0.04,
    seatYaw: STAR_GARDEN_BENCH_ROT_Y,
    returnX: STAR_GARDEN_BENCH_POS.x + Math.sin(STAR_GARDEN_BENCH_ROT_Y) * 0.85,
    returnZ: STAR_GARDEN_BENCH_POS.z + Math.cos(STAR_GARDEN_BENCH_ROT_Y) * 0.85,
  };
}

interface ShootingStarConfig {
  start: [number, number, number];
  end: [number, number, number];
  period: number;
  offset: number;
  duration: number;
}

const SHOOTING_STARS: ShootingStarConfig[] = [
  { start: [-26, 26, -24], end: [12, 16, -32], period: 7.5, offset: 0.8, duration: 1.15 },
  { start: [24, 29, -22], end: [-8, 18, -30], period: 11.2, offset: 4.3, duration: 1.05 },
  { start: [-18, 25, 20], end: [14, 15, -18], period: 9.8, offset: 6.7, duration: 1.2 },
  { start: [16, 30, 18], end: [-20, 19, -12], period: 13.5, offset: 2.1, duration: 1.1 },
];

const DIAGONAL_LANTERN_CORNERS: ReadonlyArray<[number, number, string]> = [
  [-6.9, -6.9, '#93d8eb'],
  [6.9, -6.9, '#d0b0f7'],
  [-6.9, 6.9, '#ffe29c'],
  [6.9, 6.9, '#9de3c6'],
];

const LOTUS_POSITIONS: ReadonlyArray<[number, number, number, string]> = [
  [-0.95, 0.45, 0.2, '#f5d6e6'],
  [1.05, -0.52, 1.4, '#d9f2ff'],
  [-0.35, -1.15, 2.5, '#f8ebc2'],
  [0.68, 1.08, 3.8, '#e3d6fa'],
  [0.12, -0.15, 0.9, '#fff7e6'],
];

const MOTE_COUNT = 44;

export function StarGardenAtmosphere() {
  const starStreakRefs = useRef<Array<THREE.Group | null>>([]);
  const mistRefs = useRef<Array<THREE.Mesh | null>>([]);
  const lotusGroupRef = useRef<THREE.Group>(null);
  const moteMeshRef = useRef<THREE.InstancedMesh>(null);
  const sitOnTarget = useGameStore((state) => state.sitOnTarget);

  const benchBaseY = useMemo(
    () => getAreaHeight('star-garden', STAR_GARDEN_BENCH_POS.x, STAR_GARDEN_BENCH_POS.z),
    [],
  );

  const cornerHeights = useMemo(
    () => DIAGONAL_LANTERN_CORNERS.map(([cx, cz]) => getAreaHeight('star-garden', cx, cz)),
    [],
  );

  const moteSeeds = useMemo(() => {
    const arr: Array<{
      x: number;
      z: number;
      yBase: number;
      speed: number;
      phase: number;
      drift: number;
      scale: number;
    }> = [];
    let s = 4721;
    const rand = () => {
      s = (s * 16807) % 2147483647;
      return (s - 1) / 2147483646;
    };
    for (let i = 0; i < MOTE_COUNT; i++) {
      const ang = rand() * Math.PI * 2;
      const r = i < 16 ? 0.5 + rand() * 2.1 : 3.2 + rand() * 7.2;
      const x = Math.cos(ang) * r;
      const z = Math.sin(ang) * r;
      arr.push({
        x,
        z,
        yBase: Math.max(0.05, getAreaHeight('star-garden', x, z)),
        speed: 0.24 + rand() * 0.3,
        phase: rand() * Math.PI * 2,
        drift: 0.25 + rand() * 0.4,
        scale: 0.65 + rand() * 0.75,
      });
    }
    return arr;
  }, []);

  const moteGeo = useMemo(() => new THREE.SphereGeometry(0.032, 8, 8), []);
  const moonShrubGeo = useMemo(() => createOrganicShrubGeometry(13, 2, { leafCount: 40 }), []);
  const lotusFlowerGeo = useMemo(
    () => createBotanicalLotusFlowerGeometry('#ffffff', '#ffe285', 0.08),
    [],
  );
  const starBellGeo = useMemo(
    () => createBotanicalLotusFlowerGeometry('#ffffff', '#fff0b8', 0.068),
    [],
  );
  const crystalLanternGeo = useMemo(() => createBrilliantCrystalGeometry(0.125, 0.34), []);
  const sandstoneColumnGeo = useMemo(() => createSandstoneColumnGeometry(0.38), []);
  const groundLanternCageGeo = useMemo(() => createLanternCageAssemblyGeometry(0.095, 0.24), []);
  const crystalCradleGeo = useMemo(() => createCrystalLanternCradleGeometry(0.115), []);
  const haloTex = useMemo(() => getSoftGlowHaloTexture(), []);
  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  const foliageTex = useMemo(() => getProceduralTextureSet('foliage', 1, 1), []);

  const moteMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#c9ecff',
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      }),
    [],
  );

  const mistSpecs = useMemo(
    () =>
      [
        { innerR: 2.3, outerR: 4.5, opac: 0.16, idx: 0 },
        { innerR: 4.3, outerR: 7.1, opac: 0.11, idx: 1 },
        { innerR: 7.0, outerR: 11.0, opac: 0.075, idx: 2 },
      ] as const,
    [],
  );

  const mistMaterials = useMemo(
    () =>
      mistSpecs.map(
        ({ innerR, outerR, opac, idx }) =>
          new THREE.ShaderMaterial({
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            uniforms: {
              uTime: { value: 0 },
              uColor: { value: new THREE.Color('#a9c6e8') },
              uInner: { value: innerR },
              uOuter: { value: outerR },
              uOpacity: { value: opac },
              uSeed: { value: idx * 2.17 + 0.5 },
            },
            vertexShader: /* glsl */ `
              varying vec2 vLocalPos;
              void main() {
                vLocalPos = position.xy;
                gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
              }
            `,
            fragmentShader: /* glsl */ `
              uniform float uTime;
              uniform vec3 uColor;
              uniform float uInner;
              uniform float uOuter;
              uniform float uOpacity;
              uniform float uSeed;
              varying vec2 vLocalPos;
              void main() {
                float r = length(vLocalPos);
                float t = clamp((r - uInner) / max(0.001, uOuter - uInner), 0.0, 1.0);
                // Weiches Glockenprofil: 0 am Innen- und Außenrand, weich im Zentrum.
                float radial = pow(sin(t * 3.14159265), 1.65);
                float ang = atan(vLocalPos.y, vLocalPos.x);
                float wisp = 0.72
                  + 0.18 * sin(ang * 4.0 + uSeed + uTime * 0.14 + r * 0.6)
                  + 0.1 * cos(ang * 7.0 - uSeed * 1.3 - uTime * 0.09);
                float alpha = clamp(radial * wisp * uOpacity, 0.0, 0.5);
                if (alpha < 0.002) discard;
                gl_FragColor = vec4(uColor, alpha);
              }
            `,
          }),
      ),
    [mistSpecs],
  );
  const dummy = useMemo(() => new THREE.Object3D(), []);

  useEffect(() => {
    startStarGardenMusic();
    return () => {
      // Kein Stop nötig: updateAmbientSoundscape blendet beim
      // Gebietswechsel sanft auf die neue Klanglandschaft über.
      moteGeo.dispose();
      moteMat.dispose();
      mistMaterials.forEach((mat) => mat.dispose());
      moonShrubGeo.dispose();
      lotusFlowerGeo.dispose();
      starBellGeo.dispose();
      crystalLanternGeo.dispose();
      sandstoneColumnGeo.dispose();
      groundLanternCageGeo.dispose();
      crystalCradleGeo.dispose();
      document.body.style.cursor = 'auto';
    };
  }, [
    moteGeo,
    moteMat,
    mistMaterials,
    moonShrubGeo,
    lotusFlowerGeo,
    starBellGeo,
    crystalLanternGeo,
    sandstoneColumnGeo,
    groundLanternCageGeo,
    crystalCradleGeo,
  ]);

  const dirVec = useMemo(() => new THREE.Vector3(), []);
  const upVec = useMemo(() => new THREE.Vector3(0, 1, 0), []);
  const quat = useMemo(() => new THREE.Quaternion(), []);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();

    // 1. Animate periodic Shooting Stars (Sternschnuppen)
    for (let i = 0; i < SHOOTING_STARS.length; i++) {
      const group = starStreakRefs.current[i];
      if (!group) continue;
      const cfg = SHOOTING_STARS[i];
      const cycle = ((t + cfg.offset) % cfg.period);
      if (cycle > cfg.duration) {
        group.visible = false;
        continue;
      }
      group.visible = true;
      const p = cycle / cfg.duration;
      const ease = p * (2 - p);
      const x = THREE.MathUtils.lerp(cfg.start[0], cfg.end[0], ease);
      const y = THREE.MathUtils.lerp(cfg.start[1], cfg.end[1], ease);
      const z = THREE.MathUtils.lerp(cfg.start[2], cfg.end[2], ease);
      group.position.set(x, y, z);

      dirVec.set(
        cfg.end[0] - cfg.start[0],
        cfg.end[1] - cfg.start[1],
        cfg.end[2] - cfg.start[2],
      ).normalize();
      quat.setFromUnitVectors(upVec, dirVec);
      group.quaternion.copy(quat);

      const fade = Math.sin(p * Math.PI);
      group.scale.set(0.65 + fade * 0.4, 0.35 + fade * 1.1, 0.65 + fade * 0.4);
    }

    // Lotus-Pads schwimmen auf dem (skalierten) Beckenpegel.
    if (lotusGroupRef.current) {
      lotusGroupRef.current.position.y =
        getScaledWaterLevelOffset(WATER_LEVEL_BASIN_SCALE);
    }

    // 2. Soft drifting silver-blue ground mist rings
    for (let i = 0; i < mistRefs.current.length; i++) {
      const m = mistRefs.current[i];
      if (!m) continue;
      m.rotation.z = t * (i % 2 === 0 ? 0.04 : -0.03) + i;
      m.position.y = (i === 0 ? 0.05 : 0.14 + i * 0.06) + Math.sin(t * 0.6 + i) * 0.025;
      if (m.material instanceof THREE.ShaderMaterial) {
        m.material.uniforms.uTime.value = t;
      }
    }

    // 3. Rising starlight light particles (Lichtpartikel)
    const mesh = moteMeshRef.current;
    if (mesh) {
      for (let i = 0; i < MOTE_COUNT; i++) {
        const seed = moteSeeds[i];
        const rise = ((t * seed.speed + seed.phase) % 1);
        const y = seed.yBase + 0.15 + rise * 2.85;
        const x = seed.x + Math.sin(t * 0.9 + seed.phase) * seed.drift;
        const z = seed.z + Math.cos(t * 0.75 + seed.phase) * seed.drift;
        const alphaScale = Math.sin(rise * Math.PI) * seed.scale;
        dummy.position.set(x, y, z);
        dummy.scale.setScalar(Math.max(0.01, alphaScale));
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
    }
  });

  const handleBenchClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();
    sitOnTarget(getStarGardenBenchSitSpot());
  };

  return (
    <StaticBatch batchKey="star-garden" cacheId="star-garden-atmosphere" cellSizeM={isLowEndTier() ? 24 : 12}>
      {/* Refined tapered Shooting Stars (Sternschnuppen) complementary to SkyDome meteors */}
      {SHOOTING_STARS.map((_, idx) => (
        <group
          key={`shooting-star-${idx}`}
          name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
            starStreakRefs.current[idx] = el;
          }}
          visible={false}
        >
          <mesh position={[0, 0, 0]}>
            <sphereGeometry args={[0.075, 10, 10]} />
            <meshBasicMaterial color="#fffce8" fog={false} />
          </mesh>
          <mesh position={[0, -1.55, 0]}>
            <coneGeometry args={[0.032, 3.1, 8]} />
            <meshBasicMaterial
              color="#c8e4ff"
              transparent
              opacity={0.55}
              depthWrite={false}
              fog={false}
            />
          </mesh>
        </group>
      ))}

      {/* Glowing Moon-Lotus Blossoms & Pads floating on Reflection Pool */}
      <group ref={lotusGroupRef} name={STATIC_BATCH_ROOT_NAME}>
      {LOTUS_POSITIONS.map(([lx, lz, rot, glowCol], idx) => (
        <group key={`lotus-${idx}`} position={[lx, -0.068, lz]} rotation={[0, rot, 0]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.2, 18, 0, Math.PI * 1.82]} />
            <meshPhysicalMaterial
              color="#4a7768"
              normalMap={foliageTex.normalMap}
              normalScale={STAR_FOLIAGE_N}
              roughness={0.55}
              clearcoat={0.25}
            />
          </mesh>
          <mesh position={[0.01, 0.012, 0.01]} geometry={lotusFlowerGeo}>
            <meshPhysicalMaterial
              vertexColors
              color={glowCol}
              emissive={glowCol}
              emissiveIntensity={0.85}
              roughness={0.34}
              sheen={0.38}
              side={THREE.DoubleSide}
            />
          </mesh>
        </group>
      ))}
      </group>

      {/* Soft Dreamy Ground Mist Rings drifting over the Moon Basin & Terrace */}
      {mistSpecs.map(({ innerR, outerR }, idx) => (
        <mesh
          key={`mist-${idx}`}
          name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
            mistRefs.current[idx] = el;
          }}
          position={[0, 0.035 + idx * 0.025, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={mistMaterials[idx]}
        >
          <ringGeometry args={[innerR, outerR, 48, 3]} />
        </mesh>
      ))}

      {/* Carved Sandstone Moon-Viewing Bench (Interactive Seat) */}
      <group
        position={[STAR_GARDEN_BENCH_POS.x, benchBaseY, STAR_GARDEN_BENCH_POS.z]}
        rotation={[0, STAR_GARDEN_BENCH_ROT_Y, 0]}
        onClick={handleBenchClick}
        onPointerOver={(e) => {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        {[-0.54, 0.54].map((lx) => (
          <mesh key={`star-bench-col-${lx}`} geometry={sandstoneColumnGeo} position={[lx, 0, 0]} castShadow receiveShadow>
            <meshStandardMaterial
              color="#8c98a3"
              map={stoneTex.map}
              normalMap={stoneTex.normalMap}
              normalScale={STAR_STONE_N}
              roughness={0.86}
            />
          </mesh>
        ))}
        {/* Under-bench carved stone apron */}
        <mesh position={[0, 0.36, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.34, 0.04, 0.36]} />
          <meshStandardMaterial
            color="#9aa6b0"
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={STAR_STONE_N}
            roughness={0.84}
          />
        </mesh>
        <mesh position={[0, 0.42, 0]} castShadow receiveShadow>
          <boxGeometry args={[1.48, 0.08, 0.48]} />
          <meshStandardMaterial
            color="#b3bec4"
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={STAR_STONE_N}
            roughness={0.78}
          />
        </mesh>
        {/* Cozy Tufted Starry Cushion on the Stone Bench: mit
            Randabstand vollständig auf der Sitzplatte */}
        <Cushion
          size={STAR_BENCH_CUSHION.size}
          color={STAR_BENCH_CUSHION.color}
          position={STAR_BENCH_CUSHION.position}
          rotation={STAR_BENCH_CUSHION.rotation}
        />
        {/* Small glowing caged star-lantern beside bench + soft warm halo */}
        <mesh position={[0.88, 0.145, 0.12]} castShadow>
          <cylinderGeometry args={[0.075, 0.095, 0.24, 12]} />
          <meshStandardMaterial
            color="#f9edd0"
            emissive="#ffd68a"
            emissiveIntensity={1.55}
            roughness={0.22}
          />
        </mesh>
        <mesh position={[0.88, 0.025, 0.12]} geometry={groundLanternCageGeo} castShadow>
          <meshStandardMaterial color="#3c434d" roughness={0.42} metalness={0.68} />
        </mesh>
        <sprite position={[0.88, 0.16, 0.12]} scale={[0.72, 0.72, 1]}>
          <spriteMaterial
            map={haloTex}
            color="#ffd991"
            transparent
            opacity={0.42}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </sprite>
      </group>

      {/* Diagonal Bioluminescent Moon-Flora & Starlight Crystal Lantern Posts */}
      {DIAGONAL_LANTERN_CORNERS.map(([cx, cz, glowColor], idx) => {
        const y = cornerHeights[idx];
        return (
          <group key={`star-corner-${idx}`} position={[cx, y, cz]}>
            {/* Sculpted Moon-Fern Bush & Luminous Star-Bell Blooms */}
            <mesh
              geometry={moonShrubGeo}
              material={sharedCanopyMaterial('star-garden', '#558785', {
                windAmplitude: 0.014,
                windHeightMin: 0.05,
                windHeightMax: 0.85,
              })}
              scale={[0.88, 0.88, 0.88]}
              castShadow
              receiveShadow
            />
            {[
              [-0.22, 0.5, 0.18],
              [0.24, 0.46, -0.14],
              [0.04, 0.6, 0.08],
            ].map(([bx, by, bz], bIdx) => (
              <mesh
                key={`bloom-${bIdx}`}
                geometry={starBellGeo}
                position={[bx, by, bz]}
                rotation={[0.28, bIdx * 1.4, 0.12]}
              >
                <meshStandardMaterial
                  vertexColors
                  color={glowColor}
                  emissive={glowColor}
                  emissiveIntensity={1.25}
                  roughness={0.28}
                  side={THREE.DoubleSide}
                />
              </mesh>
            ))}

            {/* Slender Wrought-Iron Pedestal & Faceted Crystal Star Lantern Post */}
            <group position={[cx > 0 ? -0.62 : 0.62, 0, cz > 0 ? -0.62 : 0.62]}>
              <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
                <cylinderGeometry args={[0.075, 0.105, 0.1, 10]} />
                <meshStandardMaterial color="#3c434d" roughness={0.42} metalness={0.68} />
              </mesh>
              <mesh position={[0, 0.85, 0]} castShadow>
                <cylinderGeometry args={[0.032, 0.05, 1.65, 10]} />
                <meshStandardMaterial color="#424a54" roughness={0.38} metalness={0.7} />
              </mesh>
              <mesh position={[0, 1.65, 0]} geometry={crystalCradleGeo} castShadow>
                <meshStandardMaterial color="#424a54" roughness={0.38} metalness={0.7} />
              </mesh>
              <mesh position={[0, 1.79, 0]} geometry={crystalLanternGeo}>
                <meshPhysicalMaterial
                  color="#fff5da"
                  emissive="#ffd98a"
                  emissiveIntensity={1.65}
                  roughness={0.1}
                  clearcoat={1.0}
                  iridescence={0.5}
                />
              </mesh>
              <sprite position={[0, 1.78, 0]} scale={[0.92, 0.92, 1]}>
                <spriteMaterial
                  map={haloTex}
                  color="#ffe09e"
                  transparent
                  opacity={0.46}
                  blending={THREE.AdditiveBlending}
                  depthWrite={false}
                />
              </sprite>
              {idx < 2 && (
                <pointLight
                  position={[0, 1.76, 0]}
                  color="#ffe0a3"
                  intensity={0.95}
                  distance={7.5}
                  decay={2}
                />
              )}
            </group>
          </group>
        );
      })}

      {/* Rising Luminous Starlight Particles (Lichtpartikel) */}
      <instancedMesh
        ref={moteMeshRef} name={STATIC_BATCH_ROOT_NAME}
        args={[moteGeo, moteMat, MOTE_COUNT]}
        frustumCulled={false}
      />
    </StaticBatch>
  );
}
