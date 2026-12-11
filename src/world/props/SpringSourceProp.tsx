/* eslint-disable react-hooks/immutability -- R3F: Materialien/Transforms werden imperativ pro Frame animiert. */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import {
  cloneProceduralTextureSet,
  disposeProceduralTextureSet,
  getProceduralTextureSet,
} from '../proceduralTextures';
import { getAreaHeight, SECRET_GROVE_SPRING_CENTER } from '../terrainMath';
import {
  getScaledWaterLevelOffset,
  WATER_LEVEL_BASIN_SCALE,
} from '../waterLevel';
import type { InteractiveMechanismDef } from './worldInteractionCatalog';
import {
  createFlatSlabGeometry,
  createPebbleGeometry,
  createRockGeometry,
} from '../rockGeometries';

const STONE_N = new THREE.Vector2(0.7, 0.7);

/**
 * Quelle der geheimen Lichtung: Felsaustritt am Westufer des
 * Quellteichs, aus dem sichtbar Wasser in einem Bogen in den Teich
 * rinnt (Fließ-Textur, Tropfen entlang des Bogens, Schaumringe an
 * der Eintauchstelle). Die Quelle fließt immer dünn; nach dem
 * Trinken/Erwecken (`active`) sprudelt sie kräftiger. Vorher stand
 * hier nur ein Steinsockel mit Kristallkugel ohne Wasser.
 */
export function SpringSourceProp({
  def,
  groundY,
  isActive,
  onClick,
  pointerHandlers,
}: {
  def: InteractiveMechanismDef;
  groundY: number;
  isActive: boolean;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
  pointerHandlers: {
    onPointerOver: (e: ThreeEvent<PointerEvent>) => void;
    onPointerOut: () => void;
  };
}) {
  const stoneTex = useMemo(() => getProceduralTextureSet('limestone', 1, 1), []);
  // Paket B: Kalkstein-Felsvarianten statt Kugeln am Quellaustritt.
  const springRockGeos = useMemo(
    () => [
      createRockGeometry(12.4, 0.46, 3, {
        kind: 'limestone',
        archetype: 'dome',
        wetBase: true,
      }),
      createRockGeometry(18.9, 0.3, 3, {
        kind: 'limestone',
        archetype: 'blocky',
        wetBase: true,
      }),
      createRockGeometry(25.6, 0.3, 3, {
        kind: 'limestone',
        archetype: 'slab',
        wetBase: true,
      }),
      createPebbleGeometry(31.2, 0.3, 2, {
        kind: 'limestone',
        mossAmount: 1,
      }),
      createFlatSlabGeometry(37.8, 0.24, 0.14, 0.09, { kind: 'limestone' }),
    ],
    [],
  );
  const waterTex = useMemo(
    () => cloneProceduralTextureSet(getProceduralTextureSet('water-normal', 2, 2)),
    [],
  );
  const flowRef = useRef(0.45);
  const jetMatRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const jetMeshRef = useRef<THREE.Mesh>(null);
  const jetCoreMeshRef = useRef<THREE.Mesh>(null);
  const foamGroupRef = useRef<THREE.Group>(null);
  const dropsRef = useRef<THREE.Group>(null);
  const lilyGroupRef = useRef<THREE.Group>(null);

  // Lokales +X zeigt vom Austritt zur Teichmitte.
  const dx = SECRET_GROVE_SPRING_CENTER.x - def.x;
  const dz = SECRET_GROVE_SPRING_CENTER.z - def.z;
  const rotY = Math.atan2(-dz, dx);
  const springGroundY = getAreaHeight(
    'secret-grove',
    SECRET_GROVE_SPRING_CENTER.x,
    SECRET_GROVE_SPRING_CENTER.z,
  );
  const waterLocalY = Math.max(springGroundY + 0.16, -0.14) - groundY;

  const jetCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.3, 0.64, 0),
        new THREE.Vector3(-0.08, 0.62, 0),
        new THREE.Vector3(0.2, 0.5, 0),
        new THREE.Vector3(0.46, 0.26, 0),
        new THREE.Vector3(0.62, waterLocalY + 0.02, 0),
      ]),
    [waterLocalY],
  );
  const jetGeo = useMemo(() => new THREE.TubeGeometry(jetCurve, 20, 0.045, 8, false), [jetCurve]);
  // Vorberechnete Kurvenpunkte: keine Allokation pro Frame/Tropfen.
  const jetPoints = useMemo(() => jetCurve.getPoints(32), [jetCurve]);
  const jetCoreGeo = useMemo(
    () => new THREE.TubeGeometry(jetCurve, 20, 0.022, 6, false),
    [jetCurve],
  );

  useEffect(
    () => () => {
      jetGeo.dispose();
      jetCoreGeo.dispose();
      springRockGeos.forEach((geo) => geo.dispose());
      disposeProceduralTextureSet(waterTex);
    },
    [jetGeo, jetCoreGeo, springRockGeos, waterTex],
  );

  useFrame(({ clock }, rawDelta) => {
    const dt = Math.min(rawDelta, 0.08);
    const t = clock.getElapsedTime();
    flowRef.current = THREE.MathUtils.damp(flowRef.current, isActive ? 1 : 0.45, 2.4, dt);
    const flow = flowRef.current;
    // Fließanimation: Normalen scrollen entlang des Strahls.
    waterTex.normalMap.offset.y = -(t * (0.55 + flow * 0.9)) % 1;
    if (jetMatRef.current) {
      jetMatRef.current.opacity = 0.5 + flow * 0.38;
      jetMatRef.current.emissiveIntensity = 0.18 + flow * 0.35;
    }
    // Strahl wird sichtbar dicker, wenn die Quelle sprudelt
    // (vorher änderte sich nur die Deckkraft). Z-Skala verdickt
    // quer zur Fließebene, ohne den Bogen zu verformen.
    const thickness = 0.68 + flow * 0.62;
    if (jetMeshRef.current) jetMeshRef.current.scale.set(1, 1, thickness);
    if (jetCoreMeshRef.current) {
      jetCoreMeshRef.current.scale.set(1, 1, thickness * 0.9);
    }
    // Seerosen öffnen sich mit dem Flow (Feedback-Text der Quelle):
    // Blüten skalieren und heben sich leicht, Blätter schaukeln.
    const lilies = lilyGroupRef.current;
    if (lilies) {
      lilies.position.y =
        waterLocalY +
        getScaledWaterLevelOffset(WATER_LEVEL_BASIN_SCALE) +
        0.012 +
        Math.sin(t * 1.3) * 0.006;
      for (let i = 0; i < lilies.children.length; i++) {
        const flower = lilies.children[i].children[1];
        if (flower) {
          const open = 0.55 + flow * 0.65;
          flower.scale.set(open, 0.7 + flow * 0.5, open);
        }
      }
    }
    const waterY =
      waterLocalY + getScaledWaterLevelOffset(WATER_LEVEL_BASIN_SCALE);
    const foam = foamGroupRef.current;
    if (foam) {
      foam.position.y = waterY + 0.012;
      for (let i = 0; i < foam.children.length; i++) {
        const ring = foam.children[i] as THREE.Mesh;
        const phase = (t * (0.35 + flow * 0.45) + i / foam.children.length) % 1;
        const s = 0.35 + phase * (0.9 + flow * 0.7);
        ring.scale.set(s, s, 1);
        const mat = ring.material as THREE.MeshBasicMaterial;
        mat.opacity = (1 - phase) * (0.18 + flow * 0.4);
      }
    }
    const drops = dropsRef.current;
    if (drops) {
      for (let i = 0; i < drops.children.length; i++) {
        const drop = drops.children[i];
        const phase = (t * (0.7 + flow * 0.8) + i / drops.children.length) % 1;
        const idx = Math.min(jetPoints.length - 1, Math.floor(phase * jetPoints.length));
        const p = jetPoints[idx];
        drop.position.set(p.x, p.y, p.z);
        const s = (0.6 + flow * 0.7) * Math.sin(Math.min(1, phase * 1.15) * Math.PI);
        drop.scale.setScalar(Math.max(0.12, s));
      }
    }
  });

  return (
    <group
      position={[def.x, groundY, def.z]}
      rotation={[0, rotY, 0]}
      onClick={onClick}
      {...pointerHandlers}
    >
      {/* Felsaustritt: moosige Felsen hinter der Öffnung */}
      <mesh
        geometry={springRockGeos[0]}
        position={[-0.52, 0.34, 0]}
        scale={[1.15, 1.2, 1.25]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial
          vertexColors
          color="#9aa79c"
          map={stoneTex.map}
          normalMap={stoneTex.normalMap}
          normalScale={STONE_N}
          roughness={0.92}
        />
      </mesh>
      <mesh
        geometry={springRockGeos[1]}
        position={[-0.38, 0.72, -0.3]}
        rotation={[0, 1.2, 0]}
        scale={[0.9, 0.95, 0.9]}
        castShadow
      >
        <meshStandardMaterial vertexColors color="#a3b0a2" map={stoneTex.map} roughness={0.78} />
      </mesh>
      <mesh
        geometry={springRockGeos[2]}
        position={[-0.42, 0.1, 0.42]}
        rotation={[0, 2.4, 0]}
        scale={[1.1, 0.8, 0.9]}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial vertexColors color="#93a294" map={stoneTex.map} roughness={0.82} />
      </mesh>
      {/* Moos auf dem Felsen */}
      <mesh
        geometry={springRockGeos[3]}
        position={[-0.5, 0.74, 0.12]}
        scale={[1.25, 0.55, 1.05]}
      >
        <meshStandardMaterial vertexColors color="#7d9a68" roughness={0.97} />
      </mesh>
      {/* Steinlippe / Ausguss, aus dem das Wasser austritt */}
      <mesh
        geometry={springRockGeos[4]}
        position={[-0.22, 0.58, 0]}
        rotation={[0, 0, -0.32]}
        castShadow
      >
        <meshStandardMaterial
          vertexColors
          color="#aab5a6"
          map={stoneTex.map}
          normalMap={stoneTex.normalMap}
          normalScale={STONE_N}
          roughness={0.88}
        />
      </mesh>
      {/* Dunkle Quellöffnung im Fels */}
      <mesh position={[-0.31, 0.65, 0]} rotation={[0, Math.PI / 2, 0]}>
        <circleGeometry args={[0.085, 14]} />
        <meshBasicMaterial color="#16302e" />
      </mesh>

      {/* Wasserstrahl: äußerer Strahl + heller Kern, immer fließend */}
      <mesh ref={jetMeshRef} geometry={jetGeo}>
        <meshPhysicalMaterial
          ref={jetMatRef}
          color="#a8e2ea"
          emissive="#6fc4d4"
          emissiveIntensity={0.3}
          normalMap={waterTex.normalMap}
          roughness={0.06}
          clearcoat={1}
          transparent
          opacity={0.68}
          depthWrite={false}
        />
      </mesh>
      <mesh ref={jetCoreMeshRef} geometry={jetCoreGeo}>
        <meshBasicMaterial color="#e8fbff" transparent opacity={0.55} depthWrite={false} />
      </mesh>
      {/* Tropfen entlang des Bogens */}
      <group ref={dropsRef}>
        {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
          <mesh key={`spring-drop-${i}`}>
            <sphereGeometry args={[0.028, 7, 6]} />
            <meshBasicMaterial color="#dcf7ff" transparent opacity={0.8} depthWrite={false} />
          </mesh>
        ))}
      </group>
      {/* Schaum-/Wellenringe an der Eintauchstelle */}
      <group ref={foamGroupRef} position={[0.62, waterLocalY + 0.012, 0]}>
        {[0, 1, 2].map((i) => (
          <mesh key={`spring-foam-${i}`} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.16, 0.21, 24]} />
            <meshBasicMaterial
              color="#e6fbff"
              transparent
              opacity={0.3}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
        ))}
      </group>

      {/* Seerosen im Quellteich (lokal +X zur Teichmitte bei x≈1,68):
          Blätter + Blüten, die sich nach dem Trinken öffnen.
          Vorher versprach der Feedback-Text Seerosen, die es nicht gab. */}
      <group ref={lilyGroupRef} position={[0, waterLocalY + 0.012, 0]}>
        {(
          [
            [1.15, 0.55, 0.17],
            [1.9, -0.7, 0.2],
            [2.35, 0.35, 0.15],
            [1.45, -1.05, 0.13],
          ] as Array<[number, number, number]>
        ).map(([lx, lz, lr], i) => (
          <group key={`spring-lily-${i}`} position={[lx, 0, lz]}>
            <mesh rotation={[-Math.PI / 2, 0, i * 1.4]} receiveShadow>
              <circleGeometry args={[lr, 14, 0.35, Math.PI * 1.82]} />
              <meshStandardMaterial color="#4d7d4a" roughness={0.75} side={THREE.DoubleSide} />
            </mesh>
            <group position={[0.04, 0.02, 0.03]}>
              {[0, 1, 2, 3, 4].map((p) => (
                <mesh
                  key={p}
                  position={[
                    Math.cos((p / 5) * Math.PI * 2) * 0.035,
                    0.015,
                    Math.sin((p / 5) * Math.PI * 2) * 0.035,
                  ]}
                  rotation={[Math.sin((p / 5) * Math.PI * 2) * 0.55, 0, -Math.cos((p / 5) * Math.PI * 2) * 0.55]}
                  scale={[0.7, 1, 0.45]}
                >
                  <sphereGeometry args={[0.032, 8, 6]} />
                  <meshStandardMaterial color="#f2c4d8" roughness={0.6} />
                </mesh>
              ))}
              <mesh position={[0, 0.025, 0]}>
                <sphereGeometry args={[0.02, 8, 6]} />
                <meshStandardMaterial color="#f7d774" roughness={0.55} />
              </mesh>
            </group>
          </group>
        ))}
      </group>

      {/* Flache Trinkschale aus Stein vor dem Austritt */}
      <mesh position={[0.02, 0.05, 0.52]} castShadow receiveShadow>
        <cylinderGeometry args={[0.24, 0.17, 0.1, 14]} />
        <meshStandardMaterial color="#86959c" map={stoneTex.map} roughness={0.86} />
      </mesh>
      <mesh position={[0.02, 0.105, 0.52]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.19, 16]} />
        <meshPhysicalMaterial
          color="#6ca3b3"
          roughness={0.06}
          clearcoat={1}
          transparent
          opacity={0.9}
        />
      </mesh>
      {/* Kleiner Quellkristall als Wegweiser, leuchtet nach dem Trinken */}
      <mesh position={[-0.12, 0.3, -0.48]} rotation={[0.15, 0.4, -0.1]}>
        <octahedronGeometry args={[0.11, 0]} />
        <meshPhysicalMaterial
          color="#bdeeff"
          emissive="#8bdcff"
          emissiveIntensity={isActive ? 1.5 : 0.5}
          roughness={0.12}
          clearcoat={1}
        />
      </mesh>
    </group>
  );
}
