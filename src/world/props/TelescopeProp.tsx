import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { currentArchitectureDetailTier } from '../architectureDetail';
import { getProceduralTextureSet } from '../proceduralTextures';
import {
  TELESCOPE_SPECS,
  telescopeTripodLegs,
  telescopeTubeRadiusAt,
  telescopeTubeRingPositions,
  telescopeTubeSegments,
  type TelescopeSpec,
  type TelescopeVariant,
} from './telescopePropSpec';

/**
 * Hochwertiges Teleskop-Prop (Paket C) — ersetzt die alten einfachen
 * Zylinder-Modelle an allen vier Standorten (Sternengarten, Dachboden,
 * Baumhaus-Ausguck, Panorama-Plattform).
 *
 * Aufbau: segmentierter, konischer Messing-Tubus mit Taukappe,
 * Glasobjektiv (transparent, Clearcoat + Irideszenz fuer
 * Fresnel-artige Reflexe), Klemmringen mit Schrauben, goldenen
 * Sternornamenten, Sucherfernrohr, Fokussierer mit geriffelten
 * Drehknoepfen und detailliertem Okular mit Augenmuschel. Darunter
 * eine aequatoriale Montierung mit Gegengewicht (Sternengarten/
 * Dachboden) bzw. Alt-Az-Gabel (Ausguck/Panorama) auf einem
 * Holz-Dreibein mit Doppelstreben, Spreizern und Ablage.
 *
 * Lokale Achsen: Boden y = 0, Objektiv zeigt nach +Z und ist um die
 * Elevation der Variante zum Himmel geneigt, Okular am -Z-Ende.
 * `rotationY` dreht die Blickrichtung am Standort. Kleine
 * Wiederholteile (Schrauben, Riffelung, Gradstriche, Sterne) laufen
 * ueber InstancedMesh; es gibt keine Allokationen pro Frame und keine
 * Animation — das Prop ist statisch.
 */

interface TelescopeMaterials {
  brass: THREE.MeshStandardMaterial;
  brassAged: THREE.MeshStandardMaterial;
  brassDouble: THREE.MeshStandardMaterial;
  darkSteel: THREE.MeshStandardMaterial;
  wood: THREE.MeshStandardMaterial;
  woodDark: THREE.MeshStandardMaterial;
  grip: THREE.MeshStandardMaterial;
  gripDouble: THREE.MeshStandardMaterial;
  innerDark: THREE.MeshStandardMaterial;
  stone: THREE.MeshStandardMaterial;
  starGold: THREE.MeshStandardMaterial;
  lens: THREE.MeshPhysicalMaterial;
}

interface TelescopeGeometries {
  screw: THREE.CylinderGeometry;
  knurlTooth: THREE.BoxGeometry;
  tick: THREE.BoxGeometry;
  star: THREE.OctahedronGeometry;
}

function useTelescopeResources(): {
  materials: TelescopeMaterials;
  geometries: TelescopeGeometries;
} {
  const resources = useMemo(() => {
    const woodTex = getProceduralTextureSet('wood', 1, 1);
    const metalTex = getProceduralTextureSet('metal', 1, 1);
    const stoneTex = getProceduralTextureSet('stone', 1, 1);
    const metalNormalScale = new THREE.Vector2(0.18, 0.18);
    const materials: TelescopeMaterials = {
      // Warmes Messing mit feiner Metall-Struktur als Gebrauchsspur.
      brass: new THREE.MeshStandardMaterial({
        color: '#c79a4b',
        metalness: 0.92,
        roughness: 0.3,
        normalMap: metalTex.normalMap,
        normalScale: metalNormalScale,
        envMapIntensity: 1.15,
      }),
      brassAged: new THREE.MeshStandardMaterial({
        color: '#8f6c34',
        metalness: 0.88,
        roughness: 0.48,
        normalMap: metalTex.normalMap,
        normalScale: metalNormalScale,
        envMapIntensity: 0.9,
      }),
      brassDouble: new THREE.MeshStandardMaterial({
        color: '#a37c3c',
        metalness: 0.88,
        roughness: 0.42,
        side: THREE.DoubleSide,
        envMapIntensity: 0.9,
      }),
      darkSteel: new THREE.MeshStandardMaterial({
        color: '#3c4043',
        metalness: 0.85,
        roughness: 0.42,
        envMapIntensity: 0.8,
      }),
      wood: new THREE.MeshStandardMaterial({
        color: '#8a6844',
        map: woodTex.map,
        roughness: 0.8,
      }),
      woodDark: new THREE.MeshStandardMaterial({
        color: '#5d4128',
        map: woodTex.map,
        roughness: 0.84,
      }),
      grip: new THREE.MeshStandardMaterial({
        color: '#2e2a26',
        metalness: 0.1,
        roughness: 0.9,
      }),
      gripDouble: new THREE.MeshStandardMaterial({
        color: '#2e2a26',
        metalness: 0.1,
        roughness: 0.9,
        side: THREE.DoubleSide,
      }),
      innerDark: new THREE.MeshStandardMaterial({
        color: '#10151c',
        metalness: 0.2,
        roughness: 0.95,
      }),
      stone: new THREE.MeshStandardMaterial({
        color: '#a8a499',
        map: stoneTex.map,
        roughness: 0.9,
      }),
      starGold: new THREE.MeshStandardMaterial({
        color: '#d9a84e',
        emissive: '#ffca6a',
        emissiveIntensity: 0.45,
        metalness: 0.7,
        roughness: 0.35,
      }),
      // Objektivglas: transparent mit Clearcoat und Irideszenz, damit
      // Reflexe blickwinkelabhaengig (Fresnel-artig) wirken.
      lens: new THREE.MeshPhysicalMaterial({
        color: '#8fc7e8',
        emissive: '#2d5a78',
        emissiveIntensity: 0.3,
        transparent: true,
        opacity: 0.52,
        metalness: 0,
        roughness: 0.06,
        clearcoat: 1,
        clearcoatRoughness: 0.08,
        iridescence: 0.55,
        iridescenceIOR: 1.3,
        envMapIntensity: 2.2,
      }),
    };
    const geometries: TelescopeGeometries = {
      screw: new THREE.CylinderGeometry(1, 1, 1, 10),
      knurlTooth: new THREE.BoxGeometry(1, 1, 1),
      tick: new THREE.BoxGeometry(1, 1, 1),
      star: new THREE.OctahedronGeometry(1, 0),
    };
    return { materials, geometries };
  }, []);

  useEffect(() => {
    return () => {
      for (const material of Object.values(resources.materials)) material.dispose();
      for (const geometry of Object.values(resources.geometries)) geometry.dispose();
    };
  }, [resources]);

  return resources;
}

interface InstanceTransform {
  position: [number, number, number];
  rotation?: [number, number, number];
  scale: [number, number, number];
}

/** Kleine Wiederholteile als ein InstancedMesh (Schrauben, Sterne …). */
function InstancedParts({
  geometry,
  material,
  transforms,
}: {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  transforms: InstanceTransform[];
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const euler = new THREE.Euler();
    transforms.forEach((transform, index) => {
      euler.set(...(transform.rotation ?? [0, 0, 0]));
      quaternion.setFromEuler(euler);
      matrix.compose(
        new THREE.Vector3(...transform.position),
        quaternion,
        new THREE.Vector3(...transform.scale),
      );
      mesh.setMatrixAt(index, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }, [transforms]);
  if (transforms.length === 0) return null;
  return (
    <instancedMesh
      ref={ref}
      args={[geometry, material, transforms.length]}
      frustumCulled={false}
    />
  );
}

/** Zylinder zwischen zwei Punkten (Beine, Spreizer, Wellen). */
function Beam({
  from,
  to,
  radiusFrom,
  radiusTo,
  material,
  radialSegments = 10,
}: {
  from: [number, number, number];
  to: [number, number, number];
  radiusFrom: number;
  radiusTo: number;
  material: THREE.Material;
  radialSegments?: number;
}) {
  const { position, quaternion, length } = useMemo(() => {
    const start = new THREE.Vector3(...from);
    const end = new THREE.Vector3(...to);
    const direction = end.clone().sub(start);
    const beamLength = direction.length();
    return {
      position: start.add(end).multiplyScalar(0.5),
      quaternion: new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        direction.normalize(),
      ),
      length: beamLength,
    };
  }, [from, to]);
  return (
    <mesh position={position} quaternion={quaternion} material={material} castShadow>
      <cylinderGeometry args={[radiusTo, radiusFrom, length, radialSegments]} />
    </mesh>
  );
}

function lerpPoint(
  a: [number, number, number],
  b: [number, number, number],
  t: number,
): [number, number, number] {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/**
 * Ein Tubus mit Taukappe, Objektiv, Ringen, Sucher, Fokussierer und
 * Okular. Wird in der geneigten Gruppe gerendert; Z-Achse = optische
 * Achse, Objektiv bei +tubeLength/2.
 */
function TubeAssembly({
  spec,
  materials,
  geometries,
  full,
  withFinder,
}: {
  spec: TelescopeSpec;
  materials: TelescopeMaterials;
  geometries: TelescopeGeometries;
  full: boolean;
  withFinder: boolean;
}) {
  const half = spec.tubeLength / 2;
  const radial = full ? 24 : 16;
  const segments = telescopeTubeSegments(spec);
  const ringPositions = telescopeTubeRingPositions(spec);

  const screwTransforms = useMemo<InstanceTransform[]>(() => {
    const transforms: InstanceTransform[] = [];
    const perRing = full ? 6 : 4;
    for (const ringZ of ringPositions) {
      const ringRadius = telescopeTubeRadiusAt(spec, ringZ) + 0.014;
      for (let i = 0; i < perRing; i++) {
        const angle = (i / perRing) * Math.PI * 2 + 0.35;
        transforms.push({
          position: [Math.cos(angle) * ringRadius, Math.sin(angle) * ringRadius, ringZ],
          rotation: [0, 0, angle - Math.PI / 2],
          scale: [0.0055, 0.009, 0.0055],
        });
      }
    }
    return transforms;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec, full]);

  const starTransforms = useMemo<InstanceTransform[]>(() => {
    const count = full ? 5 : 3;
    return Array.from({ length: count }, (_, i) => {
      const z = spec.tubeLength * (-0.3 + (0.62 * i) / Math.max(1, count - 1));
      return {
        position: [0, telescopeTubeRadiusAt(spec, z) + 0.003, z] as [number, number, number],
        rotation: [0, 0, Math.PI / 4] as [number, number, number],
        scale: [0.01, 0.017, 0.005] as [number, number, number],
      };
    });
  }, [spec, full]);

  const knurlTransforms = useMemo<InstanceTransform[]>(() => {
    const transforms: InstanceTransform[] = [];
    const teeth = full ? 14 : 10;
    const knobX = spec.tubeRadiusRear * 0.82 + 0.02;
    for (const side of [-1, 1]) {
      for (let i = 0; i < teeth; i++) {
        const angle = (i / teeth) * Math.PI * 2;
        transforms.push({
          position: [
            side * knobX,
            Math.cos(angle) * 0.027,
            -half - 0.03 + Math.sin(angle) * 0.027,
          ],
          rotation: [-angle, 0, 0],
          scale: [0.015, 0.007, 0.007],
        });
      }
    }
    return transforms;
  }, [spec, full, half]);

  const finderOffset = spec.tubeRadiusFront + 0.034;
  const finderX = -finderOffset * 0.72;
  const finderY = finderOffset * 0.72;
  const finderZ = spec.tubeLength * 0.1;
  const finderLength = spec.tubeLength * 0.42;

  return (
    <group>
      {/* Segmentierter, konischer Haupttubus */}
      {segments.map((segment, index) => (
        <mesh
          key={`segment-${index}`}
          position={[0, 0, segment.z]}
          rotation={[Math.PI / 2, 0, 0]}
          material={index === 1 ? materials.brass : materials.brassAged}
          castShadow
        >
          <cylinderGeometry
            args={[segment.radiusFront, segment.radiusRear, segment.length, radial]}
          />
        </mesh>
      ))}

      {/* Taukappe + Objektivzelle + Glaslinse */}
      <mesh
        position={[0, 0, half + 0.038]}
        rotation={[Math.PI / 2, 0, 0]}
        material={materials.brassDouble}
        castShadow
      >
        <cylinderGeometry
          args={[
            spec.tubeRadiusFront + 0.017,
            spec.tubeRadiusFront + 0.007,
            0.095,
            radial,
            1,
            true,
          ]}
        />
      </mesh>
      <mesh position={[0, 0, half + 0.012]} material={materials.brassAged} castShadow>
        <torusGeometry args={[spec.tubeRadiusFront + 0.005, 0.012, 10, radial]} />
      </mesh>
      <mesh position={[0, 0, half - 0.012]} material={materials.innerDark}>
        <circleGeometry args={[spec.tubeRadiusFront * 0.94, radial]} />
      </mesh>
      <mesh
        position={[0, 0, half + 0.004]}
        scale={[1, 1, 0.34]}
        material={materials.lens}
      >
        <sphereGeometry args={[spec.tubeRadiusFront * 0.93, radial, Math.max(10, radial / 2)]} />
      </mesh>

      {/* Klemmringe mit Schrauben und Klemmblock */}
      {ringPositions.map((ringZ, index) => {
        const ringRadius = telescopeTubeRadiusAt(spec, ringZ);
        return (
          <group key={`ring-${index}`}>
            <mesh position={[0, 0, ringZ]} material={materials.brassAged} castShadow>
              <torusGeometry args={[ringRadius + 0.005, 0.011, 10, radial]} />
            </mesh>
            <mesh
              position={[0, ringRadius + 0.016, ringZ]}
              material={materials.darkSteel}
              castShadow
            >
              <boxGeometry args={[0.032, 0.026, 0.038]} />
            </mesh>
          </group>
        );
      })}
      <InstancedParts
        geometry={geometries.screw}
        material={materials.darkSteel}
        transforms={screwTransforms}
      />
      <InstancedParts
        geometry={geometries.star}
        material={materials.starGold}
        transforms={starTransforms}
      />

      {/* Tragegriff ueber dem Tubus (nur Einzeltubus) */}
      {!spec.twinTube && (
        <mesh
          position={[0, telescopeTubeRadiusAt(spec, 0) + 0.004, -spec.tubeLength * 0.02]}
          rotation={[0, Math.PI / 2, 0]}
          material={materials.woodDark}
          castShadow
        >
          <torusGeometry args={[spec.tubeLength * 0.11, 0.009, 8, 20, Math.PI]} />
        </mesh>
      )}

      {/* Sucherfernrohr mit Halteringen und Streben */}
      {withFinder && (
        <group position={[finderX, finderY, finderZ]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={materials.brass} castShadow>
            <cylinderGeometry args={[0.017, 0.0135, finderLength, 14]} />
          </mesh>
          <mesh
            position={[0, 0, finderLength / 2 + 0.014]}
            rotation={[Math.PI / 2, 0, 0]}
            material={materials.brassDouble}
          >
            <cylinderGeometry args={[0.021, 0.018, 0.035, 14, 1, true]} />
          </mesh>
          <mesh position={[0, 0, finderLength / 2]} scale={[1, 1, 0.35]} material={materials.lens}>
            <sphereGeometry args={[0.0145, 14, 10]} />
          </mesh>
          <mesh
            position={[0, 0, -finderLength / 2 - 0.016]}
            rotation={[Math.PI / 2, 0, 0]}
            material={materials.darkSteel}
          >
            <cylinderGeometry args={[0.009, 0.012, 0.035, 10]} />
          </mesh>
          {[-0.32, 0.32].map((t, index) => (
            <mesh
              key={`finder-ring-${index}`}
              position={[0, 0, finderLength * t]}
              material={materials.brassAged}
            >
              <torusGeometry args={[0.018, 0.005, 8, 16]} />
            </mesh>
          ))}
        </group>
      )}
      {withFinder &&
        [-0.32, 0.32].map((t, index) => {
          const z = finderZ + finderLength * t;
          const surface = telescopeTubeRadiusAt(spec, z) - 0.004;
          const dirLength = Math.hypot(finderX, finderY);
          return (
            <Beam
              key={`finder-strut-${index}`}
              from={[(finderX / dirLength) * surface, (finderY / dirLength) * surface, z]}
              to={[finderX, finderY, z]}
              radiusFrom={0.007}
              radiusTo={0.007}
              material={materials.darkSteel}
              radialSegments={8}
            />
          );
        })}

      {/* Fokussierer: Gehaeuse, Auszug, geriffelte Drehknoepfe */}
      <mesh
        position={[0, 0, -half - 0.032]}
        rotation={[Math.PI / 2, 0, 0]}
        material={materials.darkSteel}
        castShadow
      >
        <cylinderGeometry
          args={[spec.tubeRadiusRear * 0.84, spec.tubeRadiusRear * 0.9, 0.07, radial]}
        />
      </mesh>
      <mesh
        position={[0, 0, -half - 0.088]}
        rotation={[Math.PI / 2, 0, 0]}
        material={materials.brass}
      >
        <cylinderGeometry args={[0.021, 0.021, 0.055, 14]} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh
          key={`focus-knob-${side}`}
          position={[side * (spec.tubeRadiusRear * 0.82 + 0.02), 0, -half - 0.03]}
          rotation={[0, 0, Math.PI / 2]}
          material={materials.darkSteel}
          castShadow
        >
          <cylinderGeometry args={[0.026, 0.026, 0.015, 18]} />
        </mesh>
      ))}
      <InstancedParts
        geometry={geometries.knurlTooth}
        material={materials.darkSteel}
        transforms={knurlTransforms}
      />

      {/* Okular: Steckhuelse, Griffring, Augenmuschel, Linse */}
      <mesh
        position={[0, 0, -half - 0.138]}
        rotation={[Math.PI / 2, 0, 0]}
        material={materials.brassAged}
        castShadow
      >
        <cylinderGeometry args={[0.017, 0.019, 0.05, 14]} />
      </mesh>
      <mesh position={[0, 0, -half - 0.152]} material={materials.grip}>
        <torusGeometry args={[0.019, 0.0075, 8, 18]} />
      </mesh>
      <mesh
        position={[0, 0, -half - 0.186]}
        rotation={[Math.PI / 2, 0, 0]}
        material={materials.gripDouble}
      >
        <cylinderGeometry args={[0.017, 0.027, 0.032, 16, 1, true]} />
      </mesh>
      <mesh
        position={[0, 0, -half - 0.174]}
        rotation={[0, Math.PI, 0]}
        material={materials.lens}
      >
        <circleGeometry args={[0.011, 14]} />
      </mesh>
    </group>
  );
}

export function TelescopeProp({
  variant,
  rotationY = 0,
}: {
  variant: TelescopeVariant;
  /** Blickrichtung (Azimut) des Objektivs am Standort. */
  rotationY?: number;
}) {
  const spec = TELESCOPE_SPECS[variant];
  const { materials, geometries } = useTelescopeResources();
  const full = useMemo(() => currentArchitectureDetailTier() === 'full', []);
  const radial = full ? 24 : 16;

  const hubY = spec.mountHeight - 0.16;
  const spreaderY = spec.mountHeight * 0.34;
  const elevation = (spec.elevationDeg * Math.PI) / 180;
  const mountScale = Math.min(1, Math.max(0.68, spec.tubeLength / 0.88));
  const legScale = Math.min(1, Math.max(0.65, spec.footprintRadius / 0.46));
  const lift = spec.stonePlinth ? 0.035 : 0;
  const legs = useMemo(() => telescopeTripodLegs(spec), [spec]);

  const tickTransforms = useMemo<InstanceTransform[]>(() => {
    const count = full ? 24 : 12;
    const radius = 0.082 * mountScale + 0.006;
    return Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2;
      return {
        position: [Math.cos(angle) * radius, hubY + 0.014, Math.sin(angle) * radius] as [
          number,
          number,
          number,
        ],
        rotation: [0, -angle, 0] as [number, number, number],
        scale: [0.004, 0.012, i % 6 === 0 ? 0.02 : 0.012] as [number, number, number],
      };
    });
  }, [full, hubY, mountScale]);

  // Gegengewichtswelle entgegen der Blickrichtung (nur aequatorial).
  const counterweightDir: [number, number, number] = [
    0,
    -Math.sin(elevation),
    -Math.cos(elevation),
  ];
  const counterweightPoint = (distance: number): [number, number, number] => [
    counterweightDir[0] * distance,
    spec.mountHeight + counterweightDir[1] * distance,
    counterweightDir[2] * distance,
  ];

  const forkHalfWidth = spec.twinTube ? 0.17 : spec.tubeRadiusFront + 0.038;

  return (
    <group rotation={[0, rotationY, 0]}>
      {/* Steinsockelring (Sternengarten) */}
      {spec.stonePlinth && (
        <group>
          <mesh position={[0, 0.012, 0]} material={materials.stone} receiveShadow castShadow>
            <cylinderGeometry args={[0.5, 0.53, 0.024, 28]} />
          </mesh>
          <mesh position={[0, 0.03, 0]} material={materials.stone} receiveShadow>
            <cylinderGeometry args={[0.44, 0.47, 0.014, 28]} />
          </mesh>
        </group>
      )}

      <group position={[0, lift, 0]}>
        {/* Dreibein: Doppelstreben aus Holz, Messing-Fusskappen */}
        {legs.map((leg, legIndex) => {
          const dirX = leg.foot[0] / spec.footprintRadius;
          const dirZ = leg.foot[2] / spec.footprintRadius;
          const perp: [number, number, number] = [-dirZ, 0, dirX];
          const railOffset = 0.024 * legScale;
          return (
            <group key={`leg-${legIndex}`}>
              {[-1, 1].map((side) => {
                const foot: [number, number, number] = [
                  leg.foot[0] + perp[0] * railOffset * side,
                  leg.foot[1] + 0.012,
                  leg.foot[2] + perp[2] * railOffset * side,
                ];
                const top: [number, number, number] = [
                  leg.top[0] + perp[0] * railOffset * 0.55 * side,
                  leg.top[1],
                  leg.top[2] + perp[2] * railOffset * 0.55 * side,
                ];
                return (
                  <group key={`rail-${side}`}>
                    <Beam
                      from={foot}
                      to={top}
                      radiusFrom={0.015 * legScale}
                      radiusTo={0.012 * legScale}
                      material={materials.wood}
                      radialSegments={10}
                    />
                    <Beam
                      from={foot}
                      to={lerpPoint(foot, top, 0.1)}
                      radiusFrom={0.017 * legScale}
                      radiusTo={0.015 * legScale}
                      material={materials.brassAged}
                      radialSegments={10}
                    />
                  </group>
                );
              })}
              {/* Fussquerstrebe + Gelenkbolzen am Kopf */}
              <Beam
                from={[
                  leg.foot[0] - perp[0] * railOffset,
                  0.02,
                  leg.foot[2] - perp[2] * railOffset,
                ]}
                to={[
                  leg.foot[0] + perp[0] * railOffset,
                  0.02,
                  leg.foot[2] + perp[2] * railOffset,
                ]}
                radiusFrom={0.009 * legScale}
                radiusTo={0.009 * legScale}
                material={materials.brassAged}
                radialSegments={8}
              />
              <mesh position={leg.top} material={materials.darkSteel} castShadow>
                <sphereGeometry args={[0.02 * legScale, 12, 10]} />
              </mesh>
              {/* Spreizer zur Mittelachse */}
              <Beam
                from={[0, spreaderY, 0]}
                to={leg.spreaderAnchor}
                radiusFrom={0.007}
                radiusTo={0.007}
                material={materials.darkSteel}
                radialSegments={8}
              />
            </group>
          );
        })}

        {/* Spreizer-Mittelring + Ablage mit Ersatzokularen */}
        <mesh
          position={[0, spreaderY, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          material={materials.brassAged}
        >
          <torusGeometry args={[0.042, 0.009, 8, 20]} />
        </mesh>
        <mesh position={[0, spreaderY + 0.014, 0]} material={materials.woodDark} castShadow>
          <cylinderGeometry
            args={[spec.footprintRadius * 0.52, spec.footprintRadius * 0.52, 0.014, radial]}
          />
        </mesh>
        <mesh
          position={[0, spreaderY + 0.024, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          material={materials.brassAged}
        >
          <torusGeometry args={[spec.footprintRadius * 0.52, 0.007, 8, radial]} />
        </mesh>
        {!spec.twinTube &&
          [
            [0.09, 0.05],
            [-0.07, 0.09],
          ].map(([x, z], index) => (
            <group
              key={`spare-eyepiece-${index}`}
              position={[x * legScale, spreaderY + 0.021, z * legScale]}
            >
              <mesh position={[0, 0.022, 0]} material={materials.brassAged} castShadow>
                <cylinderGeometry args={[0.016, 0.018, 0.045, 12]} />
              </mesh>
              <mesh position={[0, 0.05, 0]} material={materials.grip}>
                <cylinderGeometry args={[0.02, 0.02, 0.012, 12]} />
              </mesh>
            </group>
          ))}

        {/* Stativkopf + Azimutbasis mit Grad-Ring */}
        <mesh position={[0, hubY + 0.01, 0]} material={materials.woodDark} castShadow>
          <cylinderGeometry args={[0.085 * mountScale, 0.1 * mountScale, 0.05, radial]} />
        </mesh>
        <mesh position={[0, hubY + 0.052, 0]} material={materials.brassAged} castShadow>
          <cylinderGeometry args={[0.078 * mountScale, 0.084 * mountScale, 0.04, radial]} />
        </mesh>
        <mesh
          position={[0, hubY + 0.014, 0]}
          rotation={[Math.PI / 2, 0, 0]}
          material={materials.brass}
        >
          <torusGeometry args={[0.082 * mountScale + 0.004, 0.007, 8, radial]} />
        </mesh>
        <InstancedParts
          geometry={geometries.tick}
          material={materials.darkSteel}
          transforms={tickTransforms}
        />

        {spec.mount === 'equatorial' ? (
          <group>
            {/* Polhoehen-Gehaeuse, geneigt zur Drehachse */}
            <Beam
              from={[0, hubY + 0.06, -0.055 * mountScale]}
              to={[0, spec.mountHeight - 0.015, 0.012]}
              radiusFrom={0.052 * mountScale}
              radiusTo={0.042 * mountScale}
              material={materials.brassAged}
              radialSegments={radial}
            />
            {/* Polhoehen-Quadrant mit Skalenbogen */}
            <mesh
              position={[0.062 * mountScale, hubY + 0.075, -0.01]}
              rotation={[0, Math.PI / 2, 0.5]}
              material={materials.brass}
            >
              <torusGeometry args={[0.085 * mountScale, 0.007, 8, 20, 1.5]} />
            </mesh>
            {/* Deklinationsachse quer zur Blickrichtung */}
            <mesh
              position={[0, spec.mountHeight, 0]}
              rotation={[0, 0, Math.PI / 2]}
              material={materials.darkSteel}
              castShadow
            >
              <cylinderGeometry
                args={[0.04 * mountScale, 0.04 * mountScale, 0.17 * mountScale, radial]}
              />
            </mesh>
            {[-1, 1].map((side) => (
              <group key={`dec-cap-${side}`}>
                <mesh
                  position={[side * 0.092 * mountScale, spec.mountHeight, 0]}
                  rotation={[0, 0, Math.PI / 2]}
                  material={materials.brassAged}
                  castShadow
                >
                  <cylinderGeometry args={[0.048 * mountScale, 0.048 * mountScale, 0.018, radial]} />
                </mesh>
                {/* Feinbewegungs-Kurbel */}
                <Beam
                  from={[side * 0.105 * mountScale, spec.mountHeight, 0]}
                  to={[side * 0.14 * mountScale, spec.mountHeight - 0.035, 0.02]}
                  radiusFrom={0.008}
                  radiusTo={0.008}
                  material={materials.darkSteel}
                  radialSegments={8}
                />
                <mesh
                  position={[side * 0.145 * mountScale, spec.mountHeight - 0.05, 0.024]}
                  material={materials.woodDark}
                  castShadow
                >
                  <cylinderGeometry args={[0.013, 0.013, 0.04, 10]} />
                </mesh>
              </group>
            ))}
            {/* Gegengewichtswelle + Gewichte */}
            <Beam
              from={counterweightPoint(0.02)}
              to={counterweightPoint(0.34 * mountScale)}
              radiusFrom={0.011}
              radiusTo={0.011}
              material={materials.darkSteel}
              radialSegments={10}
            />
            <Beam
              from={counterweightPoint(0.2 * mountScale)}
              to={counterweightPoint(0.26 * mountScale)}
              radiusFrom={0.052 * mountScale}
              radiusTo={0.052 * mountScale}
              material={materials.darkSteel}
              radialSegments={radial}
            />
            <Beam
              from={counterweightPoint(0.27 * mountScale)}
              to={counterweightPoint(0.315 * mountScale)}
              radiusFrom={0.045 * mountScale}
              radiusTo={0.045 * mountScale}
              material={materials.darkSteel}
              radialSegments={radial}
            />
          </group>
        ) : (
          <group>
            {/* Alt-Az-Saeule + Gabelarme + Drehzapfen */}
            <mesh
              position={[0, (hubY + spec.mountHeight) / 2 + 0.02, 0]}
              material={materials.brassAged}
              castShadow
            >
              <cylinderGeometry
                args={[
                  0.045 * mountScale,
                  0.06 * mountScale,
                  spec.mountHeight - hubY - 0.04,
                  radial,
                ]}
              />
            </mesh>
            {[-1, 1].map((side) => (
              <group key={`fork-${side}`}>
                <mesh
                  position={[side * forkHalfWidth, spec.mountHeight - 0.075, 0]}
                  material={materials.woodDark}
                  castShadow
                >
                  <boxGeometry args={[0.028, 0.19, 0.055]} />
                </mesh>
                <mesh
                  position={[side * (forkHalfWidth + 0.008), spec.mountHeight, 0]}
                  rotation={[0, 0, Math.PI / 2]}
                  material={materials.brassAged}
                  castShadow
                >
                  <cylinderGeometry args={[0.04, 0.04, 0.02, radial]} />
                </mesh>
                <mesh
                  position={[side * (forkHalfWidth + 0.026), spec.mountHeight, 0]}
                  rotation={[0, 0, Math.PI / 2]}
                  material={materials.darkSteel}
                >
                  <cylinderGeometry args={[0.02, 0.02, 0.016, 12]} />
                </mesh>
              </group>
            ))}
            {/* Klemmhebel an der Gabel */}
            <Beam
              from={[forkHalfWidth + 0.03, spec.mountHeight, 0]}
              to={[forkHalfWidth + 0.075, spec.mountHeight - 0.07, 0.015]}
              radiusFrom={0.008}
              radiusTo={0.008}
              material={materials.darkSteel}
              radialSegments={8}
            />
            <mesh
              position={[forkHalfWidth + 0.078, spec.mountHeight - 0.082, 0.017]}
              material={materials.woodDark}
              castShadow
            >
              <sphereGeometry args={[0.016, 12, 10]} />
            </mesh>
          </group>
        )}

        {/* Geneigte Tubusgruppe (Objektiv zum Himmel) */}
        <group position={[0, spec.mountHeight, 0]} rotation={[-elevation, 0, 0]}>
          {spec.twinTube ? (
            <group>
              {[-1, 1].map((side) => (
                <group key={`twin-${side}`} position={[side * 0.088, 0, 0]}>
                  <TubeAssembly
                    spec={spec}
                    materials={materials}
                    geometries={geometries}
                    full={full}
                    withFinder={false}
                  />
                </group>
              ))}
              {/* Mittelbruecke mit Fokussierrad */}
              <mesh position={[0, 0, -0.02]} material={materials.brassAged} castShadow>
                <boxGeometry args={[0.19, 0.045, 0.07]} />
              </mesh>
              <mesh
                position={[0, -0.045, -0.1]}
                rotation={[0, 0, Math.PI / 2]}
                material={materials.darkSteel}
                castShadow
              >
                <cylinderGeometry args={[0.032, 0.032, 0.03, 18]} />
              </mesh>
            </group>
          ) : (
            <group>
              <TubeAssembly
                spec={spec}
                materials={materials}
                geometries={geometries}
                full={full}
                withFinder={spec.finderScope}
              />
              {/* Schwalbenschwanz-Schiene unter dem Tubus */}
              <mesh
                position={[0, -(telescopeTubeRadiusAt(spec, 0) + 0.024), 0]}
                material={materials.darkSteel}
                castShadow
              >
                <boxGeometry args={[0.045, 0.022, spec.tubeLength * 0.52]} />
              </mesh>
            </group>
          )}
        </group>
      </group>
    </group>
  );
}
