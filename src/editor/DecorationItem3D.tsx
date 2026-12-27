import { createPropMaterial, PropMaterial } from '../world/props/PropMaterials';
import { StaticBatch } from '../world/StaticBatch';
import { STATIC_BATCH_ROOT_NAME } from '../world/staticBatch';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  playBirdChirpSound,
  playBirdWingFlapSound,
  playWindChimeSound,
} from '../audio/gentleSounds';
import { characterMotionState } from '../character/characterState';
import { useGameStore } from '../state/useGameStore';
import type { DecorationRecord } from '../storage/saveSchema';
import {
  getAtmosphereElapsedSec,
  getLanternGlowFactor,
  getRawTimeOfDayMode,
} from '../world/atmosphereCatalog';
import {
  createBrilliantCrystalGeometry,
  createOrganicFoliageLobeGeometry,
  createTaperedBranchGeometry,
  getSoftGlowHaloTexture,
} from '../world/organicGeometries';
import {
  createFlatSlabGeometry,
  createPebbleGeometry,
  createRockClusterGeometry,
  createRockGeometry,
} from '../world/rockGeometries';
import {
  LANTERN_POINT_LIGHT_DECAY,
  LANTERN_POINT_LIGHT_DISTANCE,
  lanternEmissiveIntensity,
  lanternHaloOpacity,
  lanternPointLightIntensity,
} from '../world/lightingCalibration';
import { getDecorationDefinition } from './decorationCatalog';
import { Cushion } from '../world/architectureDetail';
import { DECO_BENCH_CUSHION } from '../world/placementGeometry';
import {
  getLanternCageBarPositions,
  LANTERN_MODEL,
} from './lanternModelSpec';

function createShepherdHookGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.48, 0),
    new THREE.Vector3(0, 0.88, 0.02),
    new THREE.Vector3(0, 1.04, 0.11),
    new THREE.Vector3(0, 0.99, 0.2),
    new THREE.Vector3(0, 0.89, 0.21),
  ]);
  const geom = new THREE.TubeGeometry(curve, 22, 0.018, 8, false);
  geom.computeVertexNormals();
  return geom;
}

function createSignPlaqueGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.22, -0.075);
  shape.lineTo(0.16, -0.075);
  shape.lineTo(0.24, 0);
  shape.lineTo(0.16, 0.075);
  shape.lineTo(-0.22, 0.075);
  shape.closePath();

  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.024,
    bevelEnabled: true,
    bevelThickness: 0.005,
    bevelSize: 0.005,
    bevelSegments: 2,
  });
  geom.translate(0, 0, -0.012);
  geom.computeVertexNormals();
  return geom;
}

function createMiniBirdWingGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.006);
  shape.bezierCurveTo(0.014, 0.012, 0.038, 0.008, 0.046, -0.004);
  shape.bezierCurveTo(0.036, -0.014, 0.014, -0.014, 0, -0.008);
  shape.closePath();
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: 0.004,
    bevelEnabled: false,
  });
  geom.rotateX(-Math.PI / 2);
  geom.computeVertexNormals();
  return geom;
}

interface DecorationBank {
  hook: THREE.BufferGeometry;
  signPlaque: THREE.BufferGeometry;
  rockA: THREE.BufferGeometry;
  rockB: THREE.BufferGeometry;
  rockC: THREE.BufferGeometry;
  mossPebble: THREE.BufferGeometry;
  steppingStoneB: THREE.BufferGeometry;
  foliageLobe: THREE.BufferGeometry;
  blossomLobe: THREE.BufferGeometry;
  chimeCrystal: THREE.BufferGeometry;
  steppingStone: THREE.BufferGeometry;
  miniBirdWing: THREE.BufferGeometry;
}

let cachedDecoBank: DecorationBank | null = null;

function getDecorationBank(): DecorationBank {
  if (cachedDecoBank) return cachedDecoBank;
  cachedDecoBank = {
    hook: createShepherdHookGeometry(),
    signPlaque: createSignPlaqueGeometry(),
    // Paket B: Cluster + unterschiedliche Archetypen statt lokaler
    // Sinus-Ellipsoide; Radius 1 wie bisher (Skalierung unverändert).
    rockA: createRockClusterGeometry(1.1, 1, 3, { kind: 'granite' }),
    rockB: createRockGeometry(3.4, 1, 3, { kind: 'granite', archetype: 'dome' }),
    rockC: createRockGeometry(7.9, 1, 3, { kind: 'granite', archetype: 'shard' }),
    mossPebble: createPebbleGeometry(4.6, 1, 2, {
      kind: 'granite',
      mossAmount: 1,
    }),
    foliageLobe: createOrganicFoliageLobeGeometry(2.3, 1, 2),
    blossomLobe: createOrganicFoliageLobeGeometry(4.1, 1, 2),
    chimeCrystal: createBrilliantCrystalGeometry(0.024, 0.056),
    steppingStone: createFlatSlabGeometry(2.5, 0.24, 0.2, 0.09, {
      kind: 'sandstone',
    }),
    steppingStoneB: createFlatSlabGeometry(8.1, 0.24, 0.2, 0.09, {
      kind: 'sandstone',
    }),
    miniBirdWing: createMiniBirdWingGeometry(),
  };
  return cachedDecoBank;
}

function LanternModel({ realLight = true }: { realLight?: boolean }) {
  const bank = useMemo(() => getDecorationBank(), []);
  const haloTex = useMemo(() => getSoftGlowHaloTexture(), []);
  const lightRef = useRef<THREE.PointLight>(null);
  const glassMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const haloMatRef = useRef<THREE.SpriteMaterial>(null);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    const elapsed = getAtmosphereElapsedSec();
    const rawTimeOfDay = getRawTimeOfDayMode(useGameStore.getState());

    // Nur der Glow-Faktor wird gebraucht; die volle Frame-Interpolation
    // pro platzierter Laterne und Frame wäre verschwendete Arbeit.
    const glow = getLanternGlowFactor(
      rawTimeOfDay,
      elapsed,
      useGameStore.getState().currentArea,
    );
    const flicker = 1 + Math.sin(clock.getElapsedTime() * 4.2) * 0.04;
    if (lightRef.current) {
      // Gedeckeltes Budget (lightingCalibration): kein ausgebrannter
      // Lichtfleck am Boden, kein Bloom-Hof um das Glas.
      const targetIntensity = lanternPointLightIntensity(glow, flicker);
      lightRef.current.intensity = THREE.MathUtils.lerp(
        lightRef.current.intensity,
        targetIntensity,
        Math.min(1, delta * 3),
      );
    }
    if (haloMatRef.current) {
      haloMatRef.current.opacity = lanternHaloOpacity(glow);
    }
    if (glassMatRef.current) {
      const targetEmissive = lanternEmissiveIntensity(glow, flicker);
      glassMatRef.current.emissiveIntensity = THREE.MathUtils.lerp(
        glassMatRef.current.emissiveIntensity,
        targetEmissive,
        Math.min(1, delta * 3),
      );
    }
  });

  return (
    <group>
      {/* Stone base collar */}
      <mesh position={[0, 0.03, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.07, 0.095, 0.06, 12]} />
        <PropMaterial surface="stone" color="#676b63" roughness={0.88} sizeM={[1.6, 1.6]} />
      </mesh>
      {/* Curved iron shepherd hook */}
      <mesh geometry={bank.hook} castShadow>
        <PropMaterial surface="steel" color="#38403a" roughness={0.4} sizeM={[0.7, 0.7]} />
      </mesh>
      {/* Hanging Lantern Assembly: Käfig, Ringe, Aufhängering,
          Kerze/Flamme und transparentes Glas statt solider
          Emissive-Zylinder. Kein zusätzliches Punktlicht. */}
      <group position={[...LANTERN_MODEL.groupPosition]}>
        {/* Aufhängering exakt am Hakenende + zwei Kettenglieder */}
        <mesh
          position={[0, LANTERN_MODEL.handleCenterY, 0]}
          rotation={[0, Math.PI / 2, 0]}
          castShadow
        >
          <torusGeometry
            args={[
              LANTERN_MODEL.handleRadius,
              LANTERN_MODEL.handleTubeRadius,
              8,
              20,
            ]}
          />
          <PropMaterial surface="steel" color="#38403a" roughness={0.38} sizeM={[0.7, 0.7]} />
        </mesh>
        {[0.082, 0.062].map((linkY, i) => (
          <mesh
            key={`lantern-chain-${i}`}
            position={[0, linkY, 0]}
            rotation={[i === 0 ? Math.PI / 2 : 0, i === 0 ? 0 : Math.PI / 2, 0]}
            castShadow
          >
            <torusGeometry args={[0.014, 0.004, 7, 16]} />
            <PropMaterial surface="steel" color="#38403a" roughness={0.38} sizeM={[0.7, 0.7]} />
          </mesh>
        ))}

        {/* Top cap with finial */}
        <mesh position={[0, LANTERN_MODEL.capCenterY, 0]} castShadow>
          <coneGeometry
            args={[LANTERN_MODEL.capRadius, LANTERN_MODEL.capHeight, 12]}
          />
          <PropMaterial surface="steel" color="#38403a" roughness={0.38} sizeM={[0.7, 0.7]} />
        </mesh>
        <mesh position={[0, LANTERN_MODEL.capCenterY + 0.04, 0]} castShadow>
          <sphereGeometry args={[0.014, 10, 8]} />
          <PropMaterial surface="brass" color="#b08a4f" roughness={0.34} sizeM={[0.4, 0.4]} />
        </mesh>

        {/* Kerze, Docht und Flamme im Glas */}
        <mesh position={[0, -0.018, 0]} castShadow>
          <cylinderGeometry args={[0.026, 0.03, 0.045, 14]} />
          <PropMaterial surface="ceramic" color="#f2e4c8" roughness={0.72} sizeM={[0.3, 0.3]} />
        </mesh>
        <mesh position={[0, 0.008, 0]}>
          <cylinderGeometry args={[0.0025, 0.0025, 0.018, 6]} />
          <PropMaterial surface="wood-dark" color="#2c2119" roughness={0.95} sizeM={[0.2, 0.2]} />
        </mesh>
        <mesh
          position={[0, LANTERN_MODEL.flameCenterY, 0]}
          scale={[1, LANTERN_MODEL.flameHeight / (LANTERN_MODEL.flameRadius * 2), 1]}
        >
          <sphereGeometry args={[LANTERN_MODEL.flameRadius, 12, 9]} />
          <meshStandardMaterial
            color="#ffe3a3"
            emissive="#ff9f3f"
            emissiveIntensity={2.1}
            roughness={0.25}
          />
        </mesh>

        {/* Transparentes Glas; Emissive bleibt an die Tageszeit gekoppelt */}
        <mesh position={[0, LANTERN_MODEL.glassCenterY, 0]} renderOrder={3}>
          <cylinderGeometry
            args={[
              LANTERN_MODEL.glassRadiusTop,
              LANTERN_MODEL.glassRadiusBottom,
              LANTERN_MODEL.glassHeight,
              16,
              1,
              true,
            ]}
          />
          <meshStandardMaterial
            ref={glassMatRef}
            color="#ffd9a0"
            emissive="#ffb45e"
            emissiveIntensity={0.85}
            roughness={0.18}
            envMapIntensity={0.9}
            transparent
            opacity={0.42}
            depthWrite={false}
            side={THREE.DoubleSide}
          />
        </mesh>

        {/* Käfigstäbe und obere/untere Ringe */}
        {getLanternCageBarPositions().map((bar, i) => (
          <mesh key={`lantern-cage-bar-${i}`} position={[bar.x, bar.y, bar.z]} castShadow>
            <cylinderGeometry
              args={[
                LANTERN_MODEL.cageBarRadius,
                LANTERN_MODEL.cageBarRadius,
                bar.height,
                7,
              ]}
            />
            <PropMaterial surface="steel" color="#38403a" roughness={0.4} sizeM={[0.7, 0.7]} />
          </mesh>
        ))}
        {[LANTERN_MODEL.cageTopY, LANTERN_MODEL.cageBottomY].map((ringY, i) => (
          <mesh
            key={`lantern-cage-ring-${i}`}
            position={[0, ringY, 0]}
            rotation={[Math.PI / 2, 0, 0]}
            castShadow
          >
            <torusGeometry
              args={[
                LANTERN_MODEL.cageRadius,
                LANTERN_MODEL.cageRingTubeRadius,
                8,
                24,
              ]}
            />
            <PropMaterial surface="steel" color="#38403a" roughness={0.4} sizeM={[0.7, 0.7]} />
          </mesh>
        ))}

        <sprite position={[0, LANTERN_MODEL.glassCenterY, 0]} scale={[0.48, 0.48, 1]}>
          <spriteMaterial
            ref={haloMatRef}
            map={haloTex}
            color="#ffd485"
            transparent
            opacity={0.2}
            blending={THREE.AdditiveBlending}
            depthWrite={false}
          />
        </sprite>
        {/* Bottom tray */}
        <mesh position={[0, LANTERN_MODEL.trayCenterY, 0]} castShadow>
          <cylinderGeometry args={[LANTERN_MODEL.trayRadius, 0.045, 0.024, 12]} />
          <PropMaterial surface="steel" color="#38403a" roughness={0.4} sizeM={[0.7, 0.7]} />
        </mesh>
        {/* Echtes PointLight nur im Lichtbudget (decorationLightBudget);
            sonst tragen Emissive + Halo den Leuchteindruck allein. */}
        {realLight && (
          <pointLight
            ref={lightRef}
            position={[0, 0.02, 0]}
            color="#ffd58c"
            intensity={0.6}
            distance={LANTERN_POINT_LIGHT_DISTANCE}
            decay={LANTERN_POINT_LIGHT_DECAY}
          />
        )}
      </group>
    </group>
  );
}

function MossyStoneGroupModel() {
  const bank = useMemo(() => getDecorationBank(), []);
  return (
    <group>
      <mesh
        geometry={bank.rockA}
        position={[-0.08, 0.1, 0.04]}
        scale={[0.25, 0.21, 0.22]}
        rotation={[0.05, 0.4, 0]}
        castShadow
        receiveShadow
      >
        <PropMaterial surface="stone" color="#969a8f" roughness={0.88} vertexColors sizeM={[1.6, 1.6]} />
      </mesh>
      <mesh
        geometry={bank.rockB}
        position={[0.16, 0.07, -0.05]}
        scale={[0.17, 0.15, 0.16]}
        rotation={[0, -0.8, 0.06]}
        castShadow
        receiveShadow
      >
        <PropMaterial surface="stone" color="#868d7f" roughness={0.88} vertexColors sizeM={[1.6, 1.6]} />
      </mesh>
      <mesh
        geometry={bank.rockC}
        position={[-0.02, 0.19, 0.01]}
        scale={[0.14, 0.12, 0.13]}
        rotation={[0.1, 1.3, 0]}
        castShadow
        receiveShadow
      >
        <PropMaterial surface="stone" color="#a4a89b" roughness={0.86} vertexColors sizeM={[1.6, 1.6]} />
      </mesh>
      {/* Moosiges Geröll statt Mooskugel */}
      <mesh
        geometry={bank.mossPebble}
        position={[-0.09, 0.21, 0.02]}
        scale={[0.12, 0.075, 0.11]}
        receiveShadow
      >
        <PropMaterial surface="moss" color="#688d4f" roughness={0.95} vertexColors sizeM={[0.8, 0.8]} />
      </mesh>
    </group>
  );
}

function WoodenSignpostModel() {
  const bank = useMemo(() => getDecorationBank(), []);
  // Paket E: Alt-Modell ersetzt (glatter Zylinder + Kugel + flache
  // Tafel ohne Textur). Jetzt: verjüngter Pfosten mit Holz-PBR,
  // Stein-Fundament, zwei versetzte Wegweiser-Tafeln mit
  // eingravierten Linien, Messing-Nägeln und gedrechseltem Knauf.
  // Fußabdruck/Höhe unverändert (Collider bleibt gültig).
  return (
    <group>
      {/* Stein-Fundament statt Pfosten direkt im Gras */}
      <mesh
        geometry={bank.steppingStone}
        position={[0, 0.015, 0]}
        scale={[0.62, 1.05, 0.62]}
        castShadow
        receiveShadow
      >
        <PropMaterial surface="stone" color="#9a958a" roughness={0.9} vertexColors sizeM={[1.6, 1.6]} />
      </mesh>
      <mesh position={[0.09, 0.02, 0.07]} scale={[1, 0.4, 1]} receiveShadow>
        <sphereGeometry args={[0.055, 10, 8]} />
        <PropMaterial surface="moss" color="#6c9152" roughness={0.95} sizeM={[0.8, 0.8]} />
      </mesh>
      {/* Verjüngter Holzpfosten mit Maserung */}
      <mesh position={[0, 0.38, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.034, 0.05, 0.72, 12]} />
        <PropMaterial surface="wood-oak" color="#7b583d" roughness={0.86} sizeM={[1.1, 1.1]} />
      </mesh>
      {/* Haupt-Tafel (Pfeilform) mit Gravur-Linien */}
      <mesh
        geometry={bank.signPlaque}
        position={[0.02, 0.58, 0.035]}
        rotation={[0, 0, 0.03]}
        castShadow
        receiveShadow
      >
        <PropMaterial surface="wood-oak" color="#ad7d52" roughness={0.78} sizeM={[1.1, 1.1]} />
      </mesh>
      {[-0.028, 0.012].map((dy) => (
        <mesh key={dy} position={[0.0, 0.58 + dy, 0.052]} rotation={[0, 0, 0.03]}>
          <boxGeometry args={[0.26, 0.008, 0.004]} />
          <PropMaterial surface="wood-oak" color="#6e4c2e" roughness={0.9} sizeM={[1.1, 1.1]} />
        </mesh>
      ))}
      {/* Zweite, kleinere Tafel in Gegenrichtung */}
      <mesh
        geometry={bank.signPlaque}
        position={[-0.015, 0.44, -0.03]}
        rotation={[0, Math.PI, -0.04]}
        scale={0.78}
        castShadow
        receiveShadow
      >
        <PropMaterial surface="wood-oak" color="#9c6f47" roughness={0.8} sizeM={[1.1, 1.1]} />
      </mesh>
      {/* Messing-Nägel an beiden Tafeln */}
      {[
        [-0.13, 0.58, 0.055],
        [0.1, 0.44, -0.052],
      ].map(([x, y, z]) => (
        <mesh
          key={`${x}-${y}`}
          position={[x, y, z]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <cylinderGeometry args={[0.013, 0.013, 0.012, 10]} />
          <PropMaterial surface="gold" color="#d4a459" roughness={0.3} sizeM={[0.5, 0.5]} />
        </mesh>
      ))}
      {/* Gedrechselter Knauf statt Kugel */}
      <mesh position={[0, 0.755, 0]} castShadow>
        <cylinderGeometry args={[0.02, 0.042, 0.045, 12]} />
        <PropMaterial surface="wood-oak" color="#8f6647" roughness={0.84} sizeM={[1.1, 1.1]} />
      </mesh>
      <mesh position={[0, 0.795, 0]} castShadow>
        <sphereGeometry args={[0.028, 12, 10]} />
        <PropMaterial surface="wood-oak" color="#8f6647" roughness={0.84} sizeM={[1.1, 1.1]} />
      </mesh>
    </group>
  );
}

function RaisedFlowerBedModel() {
  const staveAngles = useMemo(
    () => Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2),
    [],
  );
  const clods = useMemo(
    () =>
      [
        [0.18, 0.1, 0.07],
        [-0.24, -0.08, 0.06],
        [0.05, -0.3, 0.055],
        [-0.12, 0.28, 0.05],
        [0.34, -0.18, 0.045],
      ] as Array<[number, number, number]>,
    [],
  );

  // Paket E: Alt-Modell aufgewertet – Erde mit Erd-PBR und
  // Erdklumpen statt flacher Farbfläche, Dauben mit Holzmaserung,
  // zweites Spannband. Maße/Fußabdruck unverändert.
  return (
    <group>
      {/* Rich Soil Fill */}
      <mesh position={[0, 0.11, 0]} receiveShadow>
        <cylinderGeometry args={[0.56, 0.56, 0.2, 24]} />
        <PropMaterial surface="earth" color="#5c4938" roughness={0.96} sizeM={[1.0, 1.0]} />
      </mesh>
      {clods.map(([x, z, r]) => (
        <mesh
          key={`${x}-${z}`}
          position={[x, 0.205, z]}
          scale={[1, 0.45, 0.85]}
          castShadow
          receiveShadow
        >
          <sphereGeometry args={[r, 10, 8]} />
          <PropMaterial surface="earth" color="#66513c" roughness={0.97} sizeM={[1.0, 1.0]} />
        </mesh>
      ))}

      {/* Cedar Timber Stave Wall */}
      {staveAngles.map((angle, idx) => (
        <mesh
          key={idx}
          position={[Math.cos(angle) * 0.58, 0.13, Math.sin(angle) * 0.58]}
          rotation={[0, -angle + Math.PI / 2, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[0.29, 0.26, 0.055]} />
          <PropMaterial surface="wood-oak" color={idx % 2 === 0 ? '#9c6c46' : '#a8764e'} roughness={0.8} sizeM={[1.1, 1.1]} />
        </mesh>
      ))}

      {/* Decorative Bronze Retention Bands */}
      {[0.06, 0.2].map((y) => (
        <mesh key={y} position={[0, y, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.612, 0.013, 8, 32]} />
          <PropMaterial surface="steel" color="#464d44" roughness={0.38} sizeM={[0.7, 0.7]} />
        </mesh>
      ))}
    </group>
  );
}


function FlowerVaseArrangementModel({
  vesselColor,
  vesselType,
  primaryBloomColor,
  secondaryBloomColor,
  luminous = false,
}: {
  vesselColor: string;
  vesselType: 'ceramic' | 'terracotta' | 'pitcher' | 'glass' | 'moonstone';
  primaryBloomColor: string;
  secondaryBloomColor: string;
  luminous?: boolean;
}) {
  const isTranslucent = vesselType === 'glass' || vesselType === 'moonstone';
  return (
    <group>
      {/* Low oak plinth coaster */}
      <mesh position={[0, 0.025, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.17, 0.19, 0.05, 16]} />
        <PropMaterial surface="wood-oak" color="#8c6747" roughness={0.82} sizeM={[1.1, 1.1]} />
      </mesh>

      {/* Vessel body */}
      <mesh position={[0, 0.175, 0]} castShadow receiveShadow>
        <cylinderGeometry
          args={
            vesselType === 'terracotta'
              ? [0.095, 0.125, 0.26, 16]
              : vesselType === 'pitcher'
                ? [0.1, 0.13, 0.28, 16]
                : vesselType === 'moonstone'
                  ? [0.092, 0.128, 0.27, 16]
                  : [0.088, 0.118, 0.25, 16]
          }
        />
        <PropMaterial surface={vesselType === 'glass' || vesselType === 'moonstone' ? 'crystal' : vesselType === 'terracotta' ? 'terracotta' : 'ceramic'} color={vesselColor} sizeM={[0.35, 0.35]} roughness={isTranslucent ? 0.16 : vesselType === 'terracotta' ? 0.78 : 0.36} emissive={luminous ? vesselColor : '#000000'} emissiveIntensity={luminous ? 0.18 : 0} opacity={vesselType === 'glass' ? 0.72 : vesselType === 'moonstone' ? 0.88 : 1} transparent={isTranslucent} glowKind="magic-rune" />
      </mesh>

      {/* Flared rim */}
      <mesh position={[0, 0.305, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <torusGeometry args={[0.092, 0.015, 8, 18]} />
        <PropMaterial surface="ceramic" color={vesselColor} roughness={isTranslucent ? 0.18 : vesselType === 'terracotta' ? 0.76 : 0.32} sizeM={[0.4, 0.4]} />
      </mesh>

      {/* Optional pitcher handle */}
      {vesselType === 'pitcher' && (
        <mesh position={[0.11, 0.19, 0]} rotation={[0, 0, -0.22]} castShadow>
          <torusGeometry args={[0.065, 0.014, 8, 14, Math.PI]} />
          <PropMaterial surface="ceramic" color={vesselColor} roughness={0.34} sizeM={[0.4, 0.4]} />
        </mesh>
      )}

      {/* Leafy green stems */}
      {[
        [0, 0.37, 0, 0, 0],
        [-0.045, 0.36, 0.03, 0.22, -0.18],
        [0.05, 0.365, -0.02, -0.18, 0.22],
        [-0.02, 0.35, -0.045, -0.24, -0.1],
        [0.035, 0.355, 0.04, 0.16, 0.2],
      ].map(([sx, sy, sz, rx, rz], idx) => (
        <mesh key={idx} position={[sx, sy, sz]} rotation={[rx, 0, rz]} castShadow>
          <cylinderGeometry args={[0.008, 0.01, 0.19, 6]} />
          <PropMaterial surface="foliage" color="#58894c" roughness={0.82} sizeM={[0.9, 0.9]} />
        </mesh>
      ))}

      {/* Foliage collar */}
      {[
        [-0.08, 0.33, 0.04],
        [0.08, 0.33, -0.03],
        [0.01, 0.34, 0.08],
      ].map(([lx, ly, lz], idx) => (
        <mesh key={idx} position={[lx, ly, lz]} scale={[1.2, 0.55, 0.8]} castShadow>
          <sphereGeometry args={[0.052, 8, 6]} />
          <PropMaterial surface="foliage" color="#679b57" roughness={0.84} sizeM={[0.9, 0.9]} />
        </mesh>
      ))}

      {/* Primary blooms */}
      {[
        [0, 0.46, 0, 0.062],
        [-0.068, 0.425, 0.048, 0.052],
        [0.072, 0.43, -0.038, 0.054],
      ].map(([bx, by, bz, r], idx) => (
        <group key={idx} position={[bx, by, bz]}>
          <mesh castShadow>
            <sphereGeometry args={[r, 10, 8]} />
            <PropMaterial surface="ceramic" color={primaryBloomColor} sizeM={[0.15, 0.15]} roughness={0.5} emissive={luminous ? primaryBloomColor : '#000000'} emissiveIntensity={luminous ? 0.35 : 0} glowKind="magic-rune" />
          </mesh>
          <mesh position={[0, r * 0.55, 0]}>
            <sphereGeometry args={[r * 0.38, 8, 6]} />
            <PropMaterial surface="wood-oak" color="#f5c95d" roughness={0.5} sizeM={[1.1, 1.1]} />
          </mesh>
        </group>
      ))}

      {/* Secondary accent blooms */}
      {[
        [-0.038, 0.41, -0.062],
        [0.052, 0.415, 0.06],
      ].map(([bx, by, bz], idx) => (
        <mesh key={idx} position={[bx, by, bz]} castShadow>
          <sphereGeometry args={[0.042, 8, 6]} />
          <PropMaterial surface="ceramic" color={secondaryBloomColor} sizeM={[0.15, 0.15]} roughness={0.5} emissive={luminous ? secondaryBloomColor : '#000000'} emissiveIntensity={luminous ? 0.32 : 0} glowKind="magic-rune" />
        </mesh>
      ))}
    </group>
  );
}

function PressedFlowerEaselModel({
  variant = 'meadow',
}: {
  variant?: 'meadow' | 'herbarium';
}) {
  const isHerbarium = variant === 'herbarium';
  const matColor = isHerbarium ? '#283350' : '#f5efe2';
  const leftBloomColor = isHerbarium ? '#a68ce0' : '#fff9ed';
  const rightBloomColor = isHerbarium ? '#cbe6ff' : '#84b9e8';

  return (
    <group scale={isHerbarium ? 1.15 : 1}>
      {/* Back support leg */}
      <mesh position={[0, 0.24, -0.14]} rotation={[0.38, 0, 0]} castShadow>
        <boxGeometry args={[0.045, 0.52, 0.035]} />
        <PropMaterial surface="wood-oak" color="#7b563a" roughness={0.82} sizeM={[1.1, 1.1]} />
      </mesh>
      {/* Front easel A-frame legs */}
      <mesh position={[-0.14, 0.27, 0.02]} rotation={[-0.14, 0, -0.1]} castShadow>
        <boxGeometry args={[0.04, 0.58, 0.035]} />
        <PropMaterial surface="wood-oak" color="#8f6645" roughness={0.8} sizeM={[1.1, 1.1]} />
      </mesh>
      <mesh position={[0.14, 0.27, 0.02]} rotation={[-0.14, 0, 0.1]} castShadow>
        <boxGeometry args={[0.04, 0.58, 0.035]} />
        <PropMaterial surface="wood-oak" color="#8f6645" roughness={0.8} sizeM={[1.1, 1.1]} />
      </mesh>
      {/* Ledge bar */}
      <mesh position={[0, 0.19, 0.05]} rotation={[-0.14, 0, 0]} castShadow>
        <boxGeometry args={[0.42, 0.032, 0.055]} />
        <PropMaterial surface="wood-oak" color="#7b563a" roughness={0.8} sizeM={[1.1, 1.1]} />
      </mesh>

      {/* Framed pressed botanical display */}
      <group position={[0, 0.38, 0.02]} rotation={[-0.14, 0, 0]}>
        <mesh castShadow receiveShadow>
          <boxGeometry args={[isHerbarium ? 0.42 : 0.36, 0.32, 0.03]} />
          <PropMaterial surface="ceramic" color={isHerbarium ? '#573d29' : '#6d4c33'} roughness={0.74} sizeM={[0.4, 0.4]} />
        </mesh>
        <mesh position={[0, 0, 0.017]}>
          <planeGeometry args={[isHerbarium ? 0.36 : 0.3, 0.26]} />
          <PropMaterial surface="ceramic" color={matColor} roughness={0.88} sizeM={[0.4, 0.4]} />
        </mesh>
        {/* Left pressed specimen */}
        <mesh position={[-0.065, -0.02, 0.02]} rotation={[0, 0, 0.12]}>
          <boxGeometry args={[0.008, 0.12, 0.004]} />
          <PropMaterial surface="foliage" color="#5c7e49" roughness={0.85} sizeM={[0.9, 0.9]} />
        </mesh>
        <mesh position={[-0.075, 0.045, 0.022]}>
          <circleGeometry args={[0.034, 12]} />
          <PropMaterial surface="parchment" color={leftBloomColor} sizeM={[0.15, 0.15]} roughness={0.6} emissive={isHerbarium ? leftBloomColor : '#000000'} emissiveIntensity={isHerbarium ? 0.25 : 0} glowKind="magic-rune" />
        </mesh>
        <mesh position={[-0.075, 0.045, 0.024]}>
          <circleGeometry args={[0.014, 10]} />
          <PropMaterial surface="wood-oak" color="#e8b84b" roughness={0.6} sizeM={[1.1, 1.1]} />
        </mesh>
        {/* Right pressed specimen */}
        <mesh position={[0.065, -0.025, 0.02]} rotation={[0, 0, -0.15]}>
          <boxGeometry args={[0.008, 0.11, 0.004]} />
          <PropMaterial surface="foliage" color="#5c7e49" roughness={0.85} sizeM={[0.9, 0.9]} />
        </mesh>
        <mesh position={[0.078, 0.038, 0.022]}>
          <circleGeometry args={[0.028, 10]} />
          <PropMaterial surface="parchment" color={rightBloomColor} sizeM={[0.15, 0.15]} roughness={0.55} emissive={isHerbarium ? rightBloomColor : '#000000'} emissiveIntensity={isHerbarium ? 0.35 : 0} glowKind="magic-rune" />
        </mesh>
        <mesh position={[0.048, 0.012, 0.022]}>
          <circleGeometry args={[0.02, 10]} />
          <PropMaterial surface="fabric" color="#9cc8ee" roughness={0.65} sizeM={[0.45, 0.45]} />
        </mesh>
        {/* Brass frame pin */}
        <mesh position={[0, 0.115, 0.02]}>
          <sphereGeometry args={[0.01, 8, 8]} />
          <PropMaterial surface="gold" color="#d4a459" roughness={0.3} sizeM={[0.5, 0.5]} />
        </mesh>
      </group>
    </group>
  );
}

function GardenBenchDecoModel() {
  return (
    <group>
      {/* Wrought iron leg frames */}
      {[-0.56, 0.56].map((x, idx) => (
        <group key={idx} position={[x, 0, 0]}>
          <mesh position={[0, 0.2, 0.2]} castShadow>
            <boxGeometry args={[0.05, 0.4, 0.05]} />
            <PropMaterial surface="steel" color="#3c433e" roughness={0.45} sizeM={[0.7, 0.7]} />
          </mesh>
          <mesh position={[0, 0.2, -0.2]} castShadow>
            <boxGeometry args={[0.05, 0.4, 0.05]} />
            <PropMaterial surface="steel" color="#3c433e" roughness={0.45} sizeM={[0.7, 0.7]} />
          </mesh>
          <mesh position={[0, 0.56, -0.22]} rotation={[-0.14, 0, 0]} castShadow>
            <boxGeometry args={[0.05, 0.44, 0.05]} />
            <PropMaterial surface="steel" color="#3c433e" roughness={0.45} sizeM={[0.7, 0.7]} />
          </mesh>
          <mesh position={[0, 0.53, 0]} castShadow>
            <boxGeometry args={[0.055, 0.045, 0.48]} />
            <PropMaterial surface="wood-oak" color="#9f724c" roughness={0.78} sizeM={[1.1, 1.1]} />
          </mesh>
        </group>
      ))}
      {/* Seat slats */}
      {[-0.12, 0.0, 0.12].map((z, idx) => (
        <mesh key={`seat-${idx}`} position={[0, 0.39, z]} castShadow receiveShadow>
          <boxGeometry args={[1.28, 0.045, 0.1]} />
          <PropMaterial surface="wood-oak" color="#b38258" roughness={0.76} sizeM={[1.1, 1.1]} />
        </mesh>
      ))}
      {/* Backrest slats */}
      {[0.58, 0.72].map((y, idx) => (
        <mesh
          key={`back-${idx}`}
          position={[0, y, -0.22 - idx * 0.02]}
          rotation={[-0.14, 0, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[1.28, 0.095, 0.042]} />
          <PropMaterial surface="wood-oak" color="#a87950" roughness={0.78} sizeM={[1.1, 1.1]} />
        </mesh>
      ))}
      {/* Cozy linen seat cushion: vollständig auf den Sitzlatten */}
      <Cushion
        size={DECO_BENCH_CUSHION.size}
        color={DECO_BENCH_CUSHION.color}
        position={DECO_BENCH_CUSHION.position}
        rotation={DECO_BENCH_CUSHION.rotation}
      />
    </group>
  );
}

function HydrangeaBushModel() {
  const bank = useMemo(() => getDecorationBank(), []);
  const puffs: Array<[number, number, number, number, string]> = [
    [0, 0.34, 0, 0.36, '#588948'],
    [-0.25, 0.27, 0.16, 0.26, '#629651'],
    [0.24, 0.26, -0.14, 0.27, '#5c8f4b'],
    [0.14, 0.29, 0.22, 0.24, '#699c57'],
    [-0.18, 0.28, -0.22, 0.25, '#558545'],
  ];
  const flowers: Array<[number, number, number, string]> = [
    [-0.18, 0.56, 0.14, '#8db5e8'],
    [0.18, 0.58, 0.08, '#b6a8ea'],
    [0.02, 0.64, -0.12, '#e8b6cf'],
    [-0.28, 0.42, -0.14, '#9cc5f0'],
    [0.28, 0.42, 0.18, '#cbb6eb'],
  ];
  return (
    <group>
      {puffs.map(([x, y, z, r, col], idx) => (
        <mesh
          key={idx}
          geometry={bank.foliageLobe}
          position={[x, y, z]}
          rotation={[0, idx * 1.1, 0]}
          scale={[r * 1.08, r * 0.88, r * 1.08]}
          castShadow
          receiveShadow
        >
          <PropMaterial surface="ceramic" color={col} roughness={0.82} vertexColors sizeM={[0.4, 0.4]} />
        </mesh>
      ))}
      {flowers.map(([x, y, z, col], idx) => (
        <group key={`hb-${idx}`} position={[x, y, z]}>
          {/* Blütenkopf als organische Lobe statt glatter Kugel */}
          <mesh geometry={bank.foliageLobe} scale={[0.125, 0.105, 0.125]} castShadow>
            <PropMaterial surface="ceramic" color={col} roughness={0.54} vertexColors sizeM={[0.4, 0.4]} />
          </mesh>
          {[0, 1, 2, 3].map((fIdx) => {
            const ang = (fIdx / 4) * Math.PI * 2 + idx;
            return (
              <mesh
                key={fIdx}
                position={[Math.cos(ang) * 0.068, 0.032, Math.sin(ang) * 0.068]}
                castShadow
              >
                <sphereGeometry args={[0.052, 8, 8]} />
                <PropMaterial surface="ceramic" color={col} roughness={0.52} sizeM={[0.4, 0.4]} />
              </mesh>
            );
          })}
        </group>
      ))}
    </group>
  );
}

function BlossomSaplingTreeModel() {
  const bank = useMemo(() => getDecorationBank(), []);
  const swayRef = useRef<THREE.Group>(null);
  const saplingTrunkGeo = useMemo(
    () =>
      createTaperedBranchGeometry(
        [
          [0, 0, 0],
          [0.015, 0.45, 0.01],
          [-0.02, 0.9, -0.015],
          [0.01, 1.32, 0],
        ],
        0.105,
        0.038,
        { rootFlare: 0.55, seed: 23, mossAmount: 0.25 },
      ),
    [],
  );
  const saplingBranchGeos = useMemo(
    () => [
      createTaperedBranchGeometry(
        [
          [-0.01, 0.92, 0],
          [-0.2, 1.12, 0.08],
          [-0.36, 1.34, 0.16],
        ],
        0.042,
        0.014,
        { seed: 29 },
      ),
      createTaperedBranchGeometry(
        [
          [0, 1.02, -0.01],
          [0.19, 1.2, -0.07],
          [0.34, 1.38, -0.14],
        ],
        0.04,
        0.013,
        { seed: 31 },
      ),
      createTaperedBranchGeometry(
        [
          [0.01, 1.18, 0.01],
          [0.05, 1.42, 0.06],
          [0.04, 1.62, 0.07],
        ],
        0.03,
        0.011,
        { seed: 37 },
      ),
    ],
    [],
  );
  useEffect(
    () => () => {
      saplingTrunkGeo.dispose();
      saplingBranchGeos.forEach((g) => g.dispose());
    },
    [saplingTrunkGeo, saplingBranchGeos],
  );
  useFrame(({ clock }) => {
    if (!swayRef.current) return;
    const t = clock.getElapsedTime();
    swayRef.current.rotation.z = Math.sin(t * 1.1) * 0.022;
    swayRef.current.rotation.x = Math.cos(t * 0.85) * 0.015;
  });
  return (
    <group>
      {/* Soil/mulch ring */}
      <mesh position={[0, 0.03, 0]} receiveShadow>
        <cylinderGeometry args={[0.38, 0.44, 0.06, 16]} />
        <PropMaterial surface="wood-dark" color="#624d3b" roughness={0.94} sizeM={[1.1, 1.1]} />
      </mesh>
      {/* Junger, leicht gebogener Stamm mit Wurzelanlauf und
          verjüngten Ästen (statt gerader Zylinder, Paket D) */}
      <mesh geometry={saplingTrunkGeo} castShadow receiveShadow>
        <PropMaterial surface="bark" color="#785842" roughness={0.88} vertexColors sizeM={[0.9, 0.9]} />
      </mesh>
      {saplingBranchGeos.map((geo, i) => (
        <mesh key={`sapling-branch-${i}`} geometry={geo} castShadow>
          <PropMaterial surface="bark" color="#785842" roughness={0.88} vertexColors sizeM={[0.9, 0.9]} />
        </mesh>
      ))}
      {/* Swaying pink blossom canopy */}
      <group ref={swayRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 1.48, 0]}>
        {[
          [0, 0.08, 0, 0.56, '#f6c3d5'],
          [-0.36, -0.1, 0.18, 0.38, '#f4b4ca'],
          [0.36, -0.06, -0.16, 0.4, '#fae0ea'],
          [0.06, 0.32, 0.08, 0.36, '#f8d2df'],
          [-0.12, -0.04, -0.32, 0.34, '#f2aec6'],
        ].map(([x, y, z, r, col], idx) => (
          <mesh
            key={idx}
            geometry={bank.blossomLobe}
            position={[x as number, y as number, z as number]}
            rotation={[0, idx * 1.4, 0]}
            scale={[(r as number) * 1.08, (r as number) * 0.86, (r as number) * 1.04]}
            castShadow
            receiveShadow
          >
            <PropMaterial surface="ceramic" color={col as string} roughness={0.64} vertexColors sizeM={[0.4, 0.4]} />
          </mesh>
        ))}
      </group>
    </group>
  );
}

const _birdhouseWorldPos = new THREE.Vector3();

function PaintedBirdhousePostModel() {
  const postRootRef = useRef<THREE.Group>(null);
  const birdRef = useRef<THREE.Group>(null);
  const leftWingRef = useRef<THREE.Mesh>(null);
  const rightWingRef = useRef<THREE.Mesh>(null);
  const birdStateRef = useRef({
    fled: false,
    progress: 0,
    awayTimer: 0,
    cooldown: 0,
    fleeDirX: 0.75,
    fleeDirZ: 0.65,
  });
  const { bodyGeo, roofGeo, peakTopY } = useMemo(() => {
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

    const body = new THREE.ExtrudeGeometry(bodyShape, {
      depth,
      bevelEnabled: false,
    });
    body.translate(0, 0, -depth / 2);
    body.computeVertexNormals();

    const pitch = Math.atan2(peakH - eaveH, halfW);
    const cosA = Math.cos(pitch);
    const sinA = Math.sin(pitch);
    const tanA = (peakH - eaveH) / halfW;
    const overhangX = 0.045;
    const eaveX = halfW + overhangX;
    const roofThick = 0.032;
    const eaveUnderY = eaveH - overhangX * tanA;
    const peakUnderY = peakH - 0.002;
    const peakTop = peakUnderY + roofThick / cosA;
    const eaveTopX = eaveX + roofThick * sinA;
    const eaveTopY = eaveUnderY + roofThick * cosA;

    const roofShape = new THREE.Shape();
    roofShape.moveTo(-eaveX, eaveUnderY);
    roofShape.lineTo(0, peakUnderY);
    roofShape.lineTo(eaveX, eaveUnderY);
    roofShape.lineTo(eaveTopX, eaveTopY);
    roofShape.lineTo(0, peakTop);
    roofShape.lineTo(-eaveTopX, eaveTopY);
    roofShape.closePath();

    const roofDepth = 0.31;
    const roof = new THREE.ExtrudeGeometry(roofShape, {
      depth: roofDepth,
      bevelEnabled: false,
    });
    roof.translate(0, 0, -roofDepth / 2);
    roof.computeVertexNormals();

    return { bodyGeo: body, roofGeo: roof, peakTopY: peakTop };
  }, []);

  useEffect(() => {
    return () => {
      bodyGeo.dispose();
      roofGeo.dispose();
    };
  }, [bodyGeo, roofGeo]);

  useFrame(({ clock }, rawDelta) => {
    const bird = birdRef.current;
    const postRoot = postRootRef.current;
    if (!bird || !postRoot) return;
    const delta = Math.min(rawDelta, 0.08);
    const t = clock.getElapsedTime();
    const bs = birdStateRef.current;
    bs.cooldown = Math.max(0, bs.cooldown - delta);

    postRoot.getWorldPosition(_birdhouseWorldPos);
    const dx = _birdhouseWorldPos.x - characterMotionState.x;
    const dz = _birdhouseWorldPos.z - characterMotionState.z;
    const dist = Math.hypot(dx, dz);

    if (!bs.fled && dist < 2.35 && bs.cooldown <= 0) {
      bs.fled = true;
      bs.awayTimer = 7.5;
      const len = dist || 1;
      bs.fleeDirX = dx / len;
      bs.fleeDirZ = dz / len;
      playBirdWingFlapSound(0.8);
      playBirdChirpSound('blue-tit');
    }

    if (bs.fled) {
      bs.progress = Math.min(1, bs.progress + delta * 1.1);
      if (bs.progress >= 1) {
        bs.awayTimer -= delta;
        if (bs.awayTimer <= 0 && dist > 3.2) {
          bs.fled = false;
        }
      }
    } else if (bs.progress > 0) {
      bs.progress = Math.max(0, bs.progress - delta * 0.75);
      if (bs.progress === 0) {
        bs.cooldown = 3.0;
      }
    }

    const u = bs.progress;
    if (u > 0.001) {
      const arc = Math.sin(u * Math.PI * 0.5);
      bird.position.set(
        0.018 + bs.fleeDirX * arc * 3.4,
        1.158 + arc * 2.55,
        0.168 + bs.fleeDirZ * arc * 3.4,
      );
      bird.rotation.y = Math.atan2(bs.fleeDirX, bs.fleeDirZ);
      bird.visible = u < 0.96;
      const flap = Math.sin(t * 19) * 0.72;
      if (leftWingRef.current) leftWingRef.current.rotation.z = -flap;
      if (rightWingRef.current) rightWingRef.current.rotation.z = flap;
    } else {
      bird.visible = true;
      bird.rotation.y = Math.sin(t * 1.8) * 0.34;
      bird.position.set(
        0.018,
        1.158 + Math.abs(Math.sin(t * 3.1)) * 0.012,
        0.168,
      );
      if (leftWingRef.current) leftWingRef.current.rotation.z = 0.22;
      if (rightWingRef.current) rightWingRef.current.rotation.z = -0.22;
    }
  });

  return (
    <group ref={postRootRef} name={STATIC_BATCH_ROOT_NAME}>
      <mesh position={[0, 0.52, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.042, 0.055, 1.04, 10]} />
        <PropMaterial surface="wood-oak" color="#8c6745" roughness={0.86} sizeM={[1.1, 1.1]} />
      </mesh>
      <mesh position={[0, 1.035, 0]} castShadow>
        <boxGeometry args={[0.25, 0.035, 0.25]} />
        <PropMaterial surface="wood-oak" color="#735136" roughness={0.85} sizeM={[1.1, 1.1]} />
      </mesh>
      {/* Watertight cottage gable birdhouse */}
      <group position={[0, 1.05, 0]}>
        <mesh geometry={bodyGeo} castShadow receiveShadow>
          <PropMaterial surface="parchment" color="#c9d7bf" roughness={0.72} sizeM={[0.6, 0.6]} />
        </mesh>
        {/* Seamless pitched roof & ridge cap */}
        <mesh geometry={roofGeo} castShadow receiveShadow>
          <PropMaterial surface="wood-oak" color="#9e6d4b" roughness={0.78} sizeM={[1.1, 1.1]} />
        </mesh>
        <mesh position={[0, peakTopY + 0.004, 0]} castShadow>
          <boxGeometry args={[0.038, 0.022, 0.32]} />
          <PropMaterial surface="wood-oak" color="#7a5237" roughness={0.8} sizeM={[1.1, 1.1]} />
        </mesh>
        {/* Recessed entrance cavity & trim ring */}
        <mesh position={[0, 0.155, 0.116]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.036, 0.036, 0.016, 14]} />
          <PropMaterial surface="stone" color="#231c17" roughness={0.95} sizeM={[1.6, 1.6]} />
        </mesh>
        <mesh position={[0, 0.155, 0.121]} castShadow>
          <torusGeometry args={[0.04, 0.0085, 8, 16]} />
          <PropMaterial surface="wood-oak" color="#8c5f41" roughness={0.8} sizeM={[1.1, 1.1]} />
        </mesh>
        {/* Perch dowel */}
        <mesh position={[0, 0.07, 0.155]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.01, 0.01, 0.075, 8]} />
          <PropMaterial surface="wood-oak" color="#735136" roughness={0.8} sizeM={[1.1, 1.1]} />
        </mesh>
      </group>
      {/* Songbird perched cleanly atop the dowel */}
      <group ref={birdRef} name={STATIC_BATCH_ROOT_NAME} position={[0.018, 1.158, 0.168]}>
        <mesh scale={[0.92, 0.9, 1.15]} castShadow>
          <sphereGeometry args={[0.036, 12, 10]} />
          <PropMaterial surface="fabric" color="#7aa8d6" roughness={0.62} sizeM={[0.45, 0.45]} />
        </mesh>
        <mesh position={[0, 0.032, 0.016]} castShadow>
          <sphereGeometry args={[0.024, 12, 10]} />
          <PropMaterial surface="fabric" color="#87b4e0" roughness={0.6} sizeM={[0.45, 0.45]} />
        </mesh>
        <mesh position={[0, 0.03, 0.044]} rotation={[Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.0075, 0.022, 10]} />
          <PropMaterial surface="ceramic" color="#e8a94a" roughness={0.45} sizeM={[0.4, 0.4]} />
        </mesh>
        <mesh
          ref={leftWingRef} name={STATIC_BATCH_ROOT_NAME}
          geometry={getDecorationBank().miniBirdWing}
          position={[-0.026, 0.008, 0]}
          scale={[-1, 1, 1]}
        >
          <PropMaterial surface="fabric" color="#5885b8" roughness={0.68} sizeM={[0.45, 0.45]} />
        </mesh>
        <mesh
          ref={rightWingRef} name={STATIC_BATCH_ROOT_NAME}
          geometry={getDecorationBank().miniBirdWing}
          position={[0.026, 0.008, 0]}
        >
          <PropMaterial surface="fabric" color="#5885b8" roughness={0.68} sizeM={[0.45, 0.45]} />
        </mesh>
      </group>
    </group>
  );
}

function CopperWindChimeModel() {
  const bank = useMemo(() => getDecorationBank(), []);
  const chimeGroupRef = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!chimeGroupRef.current) return;
    const t = clock.getElapsedTime();
    chimeGroupRef.current.rotation.z = Math.sin(t * 2.1) * 0.08;
    chimeGroupRef.current.rotation.x = Math.cos(t * 1.6) * 0.04;
  });

  const tubes = [
    [-0.06, 0.24],
    [-0.03, 0.29],
    [0.0, 0.34],
    [0.03, 0.27],
    [0.06, 0.22],
  ];

  return (
    <group>
      <mesh position={[0, 0.025, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.1, 0.12, 0.05, 14]} />
        <PropMaterial surface="foliage" color="#6d7269" roughness={0.88} sizeM={[0.9, 0.9]} />
      </mesh>
      <mesh position={[-0.1, 0.62, 0]} castShadow>
        <cylinderGeometry args={[0.026, 0.034, 1.24, 10]} />
        <PropMaterial surface="wood-oak" color="#7b583d" roughness={0.82} sizeM={[1.1, 1.1]} />
      </mesh>
      <mesh position={[0.04, 1.22, 0]} rotation={[0, 0, Math.PI / 2]} castShadow>
        <cylinderGeometry args={[0.022, 0.024, 0.32, 10]} />
        <PropMaterial surface="wood-oak" color="#7b583d" roughness={0.82} sizeM={[1.1, 1.1]} />
      </mesh>
      <group ref={chimeGroupRef} name={STATIC_BATCH_ROOT_NAME} position={[0.12, 1.2, 0]}>
        <mesh position={[0, -0.04, 0]}>
          <cylinderGeometry args={[0.08, 0.08, 0.016, 14]} />
          <PropMaterial surface="wood-oak" color="#966a45" roughness={0.7} sizeM={[1.1, 1.1]} />
        </mesh>
        {tubes.map(([x, len], idx) => (
          <mesh key={idx} position={[x, -0.06 - len * 0.5, 0]}>
            <cylinderGeometry args={[0.008, 0.008, len, 10]} />
            <PropMaterial surface="gold" color="#d89262" roughness={0.28} sizeM={[0.5, 0.5]} />
          </mesh>
        ))}
        <mesh geometry={bank.chimeCrystal} position={[0, -0.45, 0]}>
          <PropMaterial surface="gold" color="#e8b86b" roughness={0.24} sizeM={[0.5, 0.5]} />
        </mesh>
      </group>
    </group>
  );
}

function SteppingStoneTileModel() {
  const bank = useMemo(() => getDecorationBank(), []);
  return (
    <group>
      <mesh
        geometry={bank.steppingStone}
        position={[-0.08, 0.02, 0.04]}
        rotation={[0, 0.3, 0]}
        scale={[1.12, 1, 0.92]}
        receiveShadow
        castShadow
      >
        <PropMaterial surface="stone" color="#cfc5b0" roughness={0.88} vertexColors sizeM={[1.6, 1.6]} />
      </mesh>
      <mesh
        geometry={bank.steppingStoneB}
        position={[0.16, 0.018, -0.1]}
        rotation={[0, -0.5, 0]}
        scale={[0.88, 0.9, 0.78]}
        receiveShadow
        castShadow
      >
        <PropMaterial surface="stone" color="#c2b7a1" roughness={0.9} vertexColors sizeM={[1.6, 1.6]} />
      </mesh>
      <mesh
        geometry={bank.mossPebble}
        position={[-0.22, 0.016, -0.14]}
        scale={[0.072, 0.036, 0.068]}
        receiveShadow
      >
        <PropMaterial surface="moss" color="#6c9152" roughness={0.94} vertexColors sizeM={[0.8, 0.8]} />
      </mesh>
    </group>
  );
}

function FairyArchTrellisModel({
  realLight = true,
}: {
  realLight?: boolean;
}) {
  const bank = useMemo(() => getDecorationBank(), []);
  const haloTex = useMemo(() => getSoftGlowHaloTexture(), []);
  const bulbLights = [-0.65, -0.35, 0, 0.35, 0.65];
  const lightRef = useRef<THREE.PointLight>(null);
  // Geteilte Materialien für alle Bulbs/Halos: ein Update pro Frame
  // statt fünf, und der Glow folgt Tageszeit/Welt wie bei Laternen.
  // Vorher brannte der Bogen konstant mit Emissive 1,65 + PointLight
  // 0,95 – auch mittags im Sonnenschein.
  const bulbMaterial = useMemo(
    () =>
      createPropMaterial('lantern-glass', {
        color: '#ffd9a0',
        emissive: '#ffb45e',
        emissiveIntensity: 0.6,
        glowKind: 'fairy-bulb',
        roughness: 0.18,
      }),
    [],
  );
  const haloMaterial = useMemo(
    () =>
      new THREE.SpriteMaterial({
        map: haloTex,
        color: '#ffd27d',
        transparent: true,
        opacity: 0.15,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    [haloTex],
  );
  useEffect(
    () => () => {
      bulbMaterial.dispose();
      haloMaterial.dispose();
    },
    [bulbMaterial, haloMaterial],
  );
  const bulbMaterialRef = useRef(bulbMaterial);
  const haloMaterialRef = useRef(haloMaterial);
  useFrame((_, rawDelta) => {
    const delta = Math.min(rawDelta, 0.1);
    const elapsed = getAtmosphereElapsedSec();
    const storeState = useGameStore.getState();
    const rawTimeOfDay = getRawTimeOfDayMode(storeState);
    const glow = getLanternGlowFactor(
      rawTimeOfDay,
      elapsed,
      storeState.currentArea,
    );
    const blend = Math.min(1, delta * 3);
    bulbMaterialRef.current.emissiveIntensity = THREE.MathUtils.lerp(
      bulbMaterialRef.current.emissiveIntensity,
      lanternEmissiveIntensity(glow),
      blend,
    );
    haloMaterialRef.current.opacity = lanternHaloOpacity(glow);
    if (lightRef.current) {
      lightRef.current.intensity = THREE.MathUtils.lerp(
        lightRef.current.intensity,
        lanternPointLightIntensity(glow),
        blend,
      );
    }
  });
  return (
    <group>
      {/* Left and right timber posts */}
      {[-0.86, 0.86].map((x, idx) => (
        <group key={idx} position={[x, 0, 0]}>
          <mesh position={[0, 0.95, -0.18]} castShadow receiveShadow>
            <boxGeometry args={[0.085, 1.9, 0.085]} />
            <PropMaterial surface="wood-oak" color="#876042" roughness={0.82} sizeM={[1.1, 1.1]} />
          </mesh>
          <mesh position={[0, 0.95, 0.18]} castShadow receiveShadow>
            <boxGeometry args={[0.085, 1.9, 0.085]} />
            <PropMaterial surface="wood-oak" color="#876042" roughness={0.82} sizeM={[1.1, 1.1]} />
          </mesh>
          {/* Climbing organic foliage & roses */}
          <mesh
            geometry={bank.foliageLobe}
            position={[0, 0.68, 0]}
            scale={[0.17, 0.3, 0.2]}
            castShadow
          >
            <PropMaterial surface="foliage" color="#588948" roughness={0.84} vertexColors sizeM={[0.9, 0.9]} />
          </mesh>
          <mesh
            geometry={bank.foliageLobe}
            position={[0, 1.38, 0]}
            rotation={[0, 1.4, 0]}
            scale={[0.16, 0.28, 0.19]}
            castShadow
          >
            <PropMaterial surface="foliage" color="#619450" roughness={0.84} vertexColors sizeM={[0.9, 0.9]} />
          </mesh>
          <mesh position={[0.06 * (idx === 0 ? 1 : -1), 1.15, 0.14]}>
            <sphereGeometry args={[0.055, 10, 8]} />
            <PropMaterial surface="ceramic" color="#eba3ba" roughness={0.5} sizeM={[0.4, 0.4]} />
          </mesh>
        </group>
      ))}
      {/* Curved top arch */}
      <mesh position={[0, 1.88, 0]} rotation={[0, 0, 0]} castShadow>
        <torusGeometry args={[0.88, 0.055, 10, 28, Math.PI]} />
        <PropMaterial surface="wood-oak" color="#876042" roughness={0.8} sizeM={[1.1, 1.1]} />
      </mesh>
      {/* Top foliage & warm fairy lights */}
      <mesh
        geometry={bank.foliageLobe}
        position={[0, 2.75, 0]}
        scale={[0.38, 0.16, 0.2]}
        castShadow
      >
        <PropMaterial surface="foliage" color="#5b8d4b" roughness={0.84} vertexColors sizeM={[0.9, 0.9]} />
      </mesh>
      {bulbLights.map((x, idx) => {
        const y = 1.92 + Math.sqrt(Math.max(0, 0.82 * 0.82 - x * x));
        return (
          <group key={idx} position={[x, y, 0.06]}>
            <mesh material={bulbMaterial}>
              <sphereGeometry args={[0.028, 10, 8]} />
            </mesh>
            <sprite scale={[0.24, 0.24, 1]} material={haloMaterial} />
          </group>
        );
      })}
      {realLight && (
        <pointLight
          ref={lightRef}
          position={[0, 2.35, 0]}
          color="#ffd588"
          intensity={0.4}
          distance={LANTERN_POINT_LIGHT_DISTANCE}
          decay={LANTERN_POINT_LIGHT_DECAY}
        />
      )}
    </group>
  );
}

export function DecorationItem3D({
  decoration,
  realLight = true,
}: {
  decoration: DecorationRecord;
  /** Echtes PointLight nur im Budget (decorationLightBudget). */
  realLight?: boolean;
}) {
  const activeTool = useGameStore((state) => state.activeTool);
  const selectedDecorationId = useGameStore(
    (state) => state.selectedDecorationId,
  );
  const selectDecoration = useGameStore((state) => state.selectDecoration);
  const focusCameraOnPoint = useGameStore((state) => state.focusCameraOnPoint);
  const setActionFeedback = useGameStore((state) => state.setActionFeedback);

  const def = getDecorationDefinition(decoration.itemId);
  const isSelected = selectedDecorationId === decoration.id && activeTool === 'edit';
  const ringRadius = (def?.footprintRadius ?? 0.5) + 0.08;

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();

    if (activeTool === 'edit') {
      selectDecoration(decoration.id);
      return;
    }

    if (activeTool === 'explore') {
      if (decoration.itemId === 'copper-wind-chime') {
        playWindChimeSound();
        setActionFeedback('Das Kupfer-Windspiel klingt sanft im Gartenwind.');
        return;
      }
      if (decoration.itemId === 'painted-birdhouse-post') {
        playBirdChirpSound();
        setActionFeedback('Ein kleiner Singvogel zwitschert fröhlich vom Häuschen.');
        return;
      }
      focusCameraOnPoint(
        [
          decoration.position[0],
          decoration.position[1] + 0.4,
          decoration.position[2],
        ],
        [2.5, 1.8, 2.8],
      );
    }
  };

  return (
    <group
      position={decoration.position}
      rotation={[0, decoration.rotationY, 0]}
      scale={decoration.scale}
      onClick={handleClick}
      onPointerOver={(e) => {
        if (activeTool === 'edit' || activeTool === 'explore') {
          e.stopPropagation();
          document.body.style.cursor = 'pointer';
        }
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      <StaticBatch
        batchKey={`${decoration.id}|${decoration.itemId}|${isSelected}|${realLight}`}
      >
      {isSelected && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]}>
          <ringGeometry args={[ringRadius - 0.05, ringRadius, 32]} />
          <meshBasicMaterial color="#f5e6a8" />
        </mesh>
      )}

      {decoration.itemId === 'garden-lantern' && (
        <LanternModel realLight={realLight} />
      )}
      {decoration.itemId === 'mossy-stone-group' && <MossyStoneGroupModel />}
      {decoration.itemId === 'wooden-signpost' && <WoodenSignpostModel />}
      {decoration.itemId === 'raised-flower-bed' && <RaisedFlowerBedModel />}
      {decoration.itemId === 'garden-bench-deco' && <GardenBenchDecoModel />}
      {decoration.itemId === 'flowering-hydrangea-bush' && <HydrangeaBushModel />}
      {decoration.itemId === 'blossom-sapling-tree' && <BlossomSaplingTreeModel />}
      {decoration.itemId === 'painted-birdhouse-post' && <PaintedBirdhousePostModel />}
      {decoration.itemId === 'copper-wind-chime' && <CopperWindChimeModel />}
      {decoration.itemId === 'stepping-stone-path-tile' && <SteppingStoneTileModel />}
      {decoration.itemId === 'fairy-arch-trellis' && (
        <FairyArchTrellisModel realLight={realLight} />
      )}
      {decoration.itemId === 'ceramic-meadow-vase' && (
        <FlowerVaseArrangementModel
          vesselColor="#dde5df"
          vesselType="ceramic"
          primaryBloomColor="#fffaf0"
          secondaryBloomColor="#84b9e8"
        />
      )}
      {decoration.itemId === 'terracotta-tulip-vase' && (
        <FlowerVaseArrangementModel
          vesselColor="#c77c58"
          vesselType="terracotta"
          primaryBloomColor="#f49b76"
          secondaryBloomColor="#f8d27c"
        />
      )}
      {decoration.itemId === 'peony-pitcher-vase' && (
        <FlowerVaseArrangementModel
          vesselColor="#f4ece0"
          vesselType="pitcher"
          primaryBloomColor="#eca1b4"
          secondaryBloomColor="#84b9e8"
        />
      )}
      {decoration.itemId === 'amber-glass-lavender-vase' && (
        <FlowerVaseArrangementModel
          vesselColor="#dfb078"
          vesselType="glass"
          primaryBloomColor="#a68ce0"
          secondaryBloomColor="#f2b866"
        />
      )}
      {decoration.itemId === 'moonstone-lotus-vase' && (
        <FlowerVaseArrangementModel
          vesselColor="#cfe8ff"
          vesselType="moonstone"
          primaryBloomColor="#bfe4ff"
          secondaryBloomColor="#a6efe3"
          luminous
        />
      )}
      {decoration.itemId === 'pressed-flower-easel' && (
        <PressedFlowerEaselModel variant="meadow" />
      )}
      {decoration.itemId === 'botanical-duo-frame' && (
        <PressedFlowerEaselModel variant="herbarium" />
      )}
      </StaticBatch>
    </group>
  );
}
