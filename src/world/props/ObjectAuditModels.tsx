import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { LanternGlassMaterial, PropMaterial } from './PropMaterials';
import {
  createLavenderClusterGeometry,
  createLeafBladeGeometry,
  createMossCushionGeometry,
  createOrganicFernGeometry,
  createOrganicShrubGeometry,
  createTaperedBranchGeometry,
  createWildflowerSprayGeometry,
  getSoftGlowHaloTexture,
} from '../organicGeometries';
import {
  BRASS_LANTERN_GLASS_PROFILE,
  ORCHID_BOWL_PROFILE,
  SAUCER_PROFILE,
  TABLE_PEDESTAL_PROFILE,
  TEACUP_PROFILE,
  TEAPOT_PROFILE,
  WATERING_CAN_PROFILE,
  buildGatherLayout,
  buildSlattedBenchSpec,
  buildWickerBasketSpec,
  type GatherKind,
  type LatheProfile,
} from './objectAuditSpecs';

/**
 * Paket D – Ersatzmodelle für die im globalen Objekt-Audit als
 * schwächste Alt-Objekte identifizierten Modelle (Massivplatten-
 * Bänke mit schwebender Lehne, Box-Picknickkorb, Kugel-Teekanne,
 * Leuchtzylinder-Laterne, Einheits-Topf an allen Sammelstellen,
 * Mini-Marker statt Mondbecken). Ursprünge, Fußabdrücke und
 * Sitzflächenhöhen entsprechen den Alt-Modellen (siehe
 * objectAuditSpecs), Interaktionen/Kollisionen bleiben unverändert.
 */


function useGeo<T extends THREE.BufferGeometry>(factory: () => T): T {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const geo = useMemo(() => factory(), []);
  useEffect(() => () => geo.dispose(), [geo]);
  return geo;
}

function latheGeo(profile: LatheProfile, segments = 24): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y)),
    segments,
  );
}

// Paket D (Texturen): zentrales Materialsystem statt Einzelwerte.
function WoodMat({ color, roughness = 0.82 }: { color: string; roughness?: number }) {
  return <PropMaterial surface="wood-oak" color={color} roughness={roughness} sizeM={[0.9, 0.9]} />;
}

function StoneMat({ color = '#8d897e' }: { color?: string }) {
  return <PropMaterial surface="granite" color={color} sizeM={[0.8, 0.8]} weathering={0.45} />;
}

export interface BenchFooting {
  x: number;
  z: number;
  bottomY: number;
  height: number;
}

/**
 * Lattenbank mit echter Konstruktion: vier Beine, Fußleisten,
 * Seitenzargen, gefugte Sitzlatten und – optional – Rückenpfosten,
 * die vom Boden bis über die oberste Rückenlatte laufen (die
 * Alt-Lehne schwebte ohne Pfosten). `footings` sind Steinpads unter
 * den Beinen, die am Hang bis ins Gelände reichen statt zu schweben.
 */
export function SlattedBenchModel({
  length,
  depth,
  seatTopY,
  withBackrest,
  woodColor,
  frameColor = '#5d422d',
  footings = [],
}: {
  length: number;
  depth: number;
  seatTopY: number;
  withBackrest: boolean;
  woodColor: string;
  frameColor?: string;
  footings?: BenchFooting[];
}) {
  const spec = useMemo(
    () => buildSlattedBenchSpec({ length, depth, seatTopY, withBackrest }),
    [length, depth, seatTopY, withBackrest],
  );
  return (
    <group>
      {spec.parts.map((part, i) => (
        <mesh
          key={`bench-part-${i}`}
          position={[...part.pos]}
          rotation={[part.rotX ?? 0, 0, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[...part.size]} />
          <WoodMat
            color={
              part.role === 'seat-slat' || part.role === 'back-slat' || part.role === 'armrest'
                ? woodColor
                : frameColor
            }
          />
        </mesh>
      ))}
      {/* Schraubenköpfe an den Sitzlattenenden */}
      {[-1, 1].map((sx) =>
        [-depth / 2 + 0.09, depth / 2 - 0.09].map((pz) => (
          <mesh
            key={`bench-bolt-${sx}-${pz}`}
            position={[sx * (length / 2 - 0.14), seatTopY + 0.002, pz]}
          >
            <cylinderGeometry args={[0.013, 0.013, 0.01, 8]} />
            <PropMaterial surface="steel" color="#45484d" roughness={0.35} sizeM={[0.1, 0.1]} />
          </mesh>
        )),
      )}
      {footings
        .filter((f) => f.height > 0.04)
        .map((f, i) => (
          <mesh
            key={`bench-footing-${i}`}
            position={[f.x, f.bottomY + f.height / 2, f.z]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[0.17, f.height, 0.17]} />
            <StoneMat />
          </mesh>
        ))}
    </group>
  );
}

/**
 * Geflochtener Picknickkorb: verjüngter Korpus aus Weidenbändern und
 * Staken, geteilter Deckel mit Lederriemen, gebogener Tragegriff.
 * Ersetzt die Box+Torus-Altmodelle (Pickup und Picknickplatz).
 */
export function WickerBasketModel({
  width,
  depth,
  height,
}: {
  width: number;
  depth: number;
  height: number;
}) {
  const spec = useMemo(
    () => buildWickerBasketSpec(width, depth, height),
    [width, depth, height],
  );
  const handleGeo = useGeo(
    () =>
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-width / 2 + 0.02, height - 0.02, 0),
          new THREE.Vector3(-width / 4, height + width * 0.34, 0),
          new THREE.Vector3(width / 4, height + width * 0.34, 0),
          new THREE.Vector3(width / 2 - 0.02, height - 0.02, 0),
        ]),
        16,
        0.013,
        7,
      ),
  );
  return (
    <group>
      {/* Korpus-Innenwand (dunkel, damit Fugen nicht durchsichtig wirken) */}
      <mesh position={[0, height / 2, 0]} castShadow receiveShadow>
        <boxGeometry args={[width * 0.9, height, depth * 0.9]} />
        <PropMaterial surface="wicker" color="#7d5a36" roughness={0.94} sizeM={[0.5, 0.35]} />
      </mesh>
      {/* Horizontale Weidenbänder */}
      {spec.bands.map(([y, halfW, halfD], i) => (
        <group key={`basket-band-${i}`} position={[0, y, 0]}>
          {[halfD, -halfD].map((pz) => (
            <mesh key={`band-fb-${pz}`} position={[0, 0, pz]} castShadow>
              <boxGeometry args={[halfW * 2 + 0.02, 0.028, 0.018]} />
              <WoodMat color={i % 2 ? '#a97c4c' : '#b98a55'} roughness={0.88} />
            </mesh>
          ))}
          {[halfW, -halfW].map((px) => (
            <mesh key={`band-lr-${px}`} position={[px, 0, 0]} castShadow>
              <boxGeometry args={[0.018, 0.028, halfD * 2 + 0.02]} />
              <WoodMat color={i % 2 ? '#b98a55' : '#a97c4c'} roughness={0.88} />
            </mesh>
          ))}
        </group>
      ))}
      {/* Vertikale Staken */}
      {spec.stakes.map(([x, z], i) => (
        <mesh key={`basket-stake-${i}`} position={[x, height / 2, z]} castShadow>
          <boxGeometry args={[0.02, height, 0.02]} />
          <WoodMat color="#96683c" roughness={0.9} />
        </mesh>
      ))}
      {/* Geteilter Deckel mit Mittelsteg und Lederriemen */}
      {[-1, 1].map((sx) => (
        <mesh
          key={`basket-lid-${sx}`}
          position={[sx * width * 0.25, height + 0.016, 0]}
          castShadow
          receiveShadow
        >
          <boxGeometry args={[width * 0.48, 0.032, depth * 1.02]} />
          <WoodMat color="#c09a67" roughness={0.86} />
        </mesh>
      ))}
      <mesh position={[0, height + 0.02, 0]} castShadow>
        <boxGeometry args={[0.045, 0.04, depth * 1.04]} />
        <WoodMat color="#8a5d32" roughness={0.86} />
      </mesh>
      {[-width * 0.25, width * 0.25].map((px) => (
        <mesh key={`basket-strap-${px}`} position={[px, height * 0.62, depth / 2 + 0.012]}>
          <boxGeometry args={[0.035, height * 0.72, 0.012]} />
          <PropMaterial surface="leather" color="#6e4a2f" roughness={0.72} sizeM={[0.15, 0.3]} />
        </mesh>
      ))}
      <mesh geometry={handleGeo} castShadow>
        <WoodMat color="#8a5d32" roughness={0.85} />
      </mesh>
    </group>
  );
}

/** Teekanne mit Lathe-Körper, Tülle, Henkel und Deckelknauf (statt Kugel). */
export function TeapotModel({
  color = '#f4eee4',
  scale = 1,
}: {
  color?: string;
  scale?: number;
}) {
  const bodyGeo = useGeo(() => latheGeo(TEAPOT_PROFILE, 26));
  const spoutGeo = useGeo(() =>
    createTaperedBranchGeometry(
      [
        [0.055, 0.07, 0],
        [0.105, 0.105, 0],
        [0.135, 0.145, 0],
      ],
      0.026,
      0.013,
      { radialSegments: 10, ridgeAmplitude: 0 },
    ),
  );
  const handleGeo = useGeo(
    () =>
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.06, 0.13, 0),
          new THREE.Vector3(-0.125, 0.115, 0),
          new THREE.Vector3(-0.13, 0.06, 0),
          new THREE.Vector3(-0.07, 0.04, 0),
        ]),
        14,
        0.011,
        7,
      ),
  );
  return (
    <group scale={scale}>
      <mesh geometry={bodyGeo} castShadow receiveShadow>
        <PropMaterial surface="ceramic" color={color} roughness={0.3} cylinderM={{ radius: 0.075, height: 0.17 }} />
      </mesh>
      <mesh geometry={spoutGeo} castShadow>
        <PropMaterial surface="ceramic" color={color} roughness={0.3} cylinderM={{ radius: 0.075, height: 0.17 }} />
      </mesh>
      <mesh geometry={handleGeo} castShadow>
        <PropMaterial surface="ceramic" color={color} roughness={0.32} sizeM={[0.2, 0.2]} />
      </mesh>
      <mesh position={[0, 0.182, 0]} castShadow>
        <sphereGeometry args={[0.02, 12, 9]} />
        <PropMaterial surface="gold" color="#d4a459" roughness={0.35} sizeM={[0.1, 0.1]} />
      </mesh>
      {/* Goldrand an der Schulter */}
      <mesh position={[0, 0.146, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.05, 0.0035, 6, 24]} />
        <PropMaterial surface="gold" color="#d4a459" roughness={0.35} sizeM={[0.12, 0.05]} />
      </mesh>
    </group>
  );
}

/** Porzellantasse auf Untertasse mit Henkel und Teeoberfläche. */
export function TeacupModel({ color = '#f8f4ec' }: { color?: string }) {
  const cupGeo = useGeo(() => latheGeo(TEACUP_PROFILE, 22));
  const saucerGeo = useGeo(() => latheGeo(SAUCER_PROFILE, 22));
  return (
    <group>
      <mesh geometry={saucerGeo} castShadow receiveShadow>
        <PropMaterial surface="ceramic" color={color} roughness={0.28} cylinderM={{ radius: 0.055, height: 0.07 }} />
      </mesh>
      <mesh geometry={cupGeo} position={[0, 0.008, 0]} castShadow>
        <PropMaterial surface="ceramic" color={color} roughness={0.26} cylinderM={{ radius: 0.045, height: 0.07 }} />
      </mesh>
      <mesh position={[0, 0.066, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[0.039, 18]} />
        <PropMaterial surface="glass" color="#b47b47" roughness={0.12} opacity={0.96} />
      </mesh>
      <mesh position={[0.048, 0.04, 0]}>
        <torusGeometry args={[0.019, 0.005, 6, 14]} />
        <PropMaterial surface="ceramic" color={color} roughness={0.28} cylinderM={{ radius: 0.055, height: 0.07 }} />
      </mesh>
    </group>
  );
}

/**
 * Messinglaterne mit Rahmen statt Leuchtzylinder: Bodenwanne,
 * vier Eckstreben, gebauchtes Glas mit Flamme, Deckel mit
 * Lüftungsschlitzen und Tragering. Fußabdruck wie Alt-Modell.
 */
export function BrassLanternModel() {
  const glassGeo = useGeo(() => latheGeo(BRASS_LANTERN_GLASS_PROFILE, 20));
  const haloTex = useMemo(() => getSoftGlowHaloTexture(), []);
  const brass = <PropMaterial surface="brass" color="#b38945" roughness={0.34} sizeM={[0.25, 0.25]} />;
  return (
    <group>
      <mesh position={[0, 0.016, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.085, 0.095, 0.032, 14]} />
        {brass}
      </mesh>
      <mesh position={[0, 0.038, 0]}>
        <cylinderGeometry args={[0.07, 0.078, 0.014, 14]} />
        {brass}
      </mesh>
      {/* Eckstreben */}
      {[0, 1, 2, 3].map((i) => {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        return (
          <mesh
            key={`lantern-post-${i}`}
            position={[Math.cos(a) * 0.072, 0.135, Math.sin(a) * 0.072]}
            castShadow
          >
            <boxGeometry args={[0.013, 0.19, 0.013]} />
            {brass}
          </mesh>
        );
      })}
      <mesh geometry={glassGeo} position={[0, 0.045, 0]}>
        <LanternGlassMaterial lit={1} />
      </mesh>
      {/* Flamme */}
      <mesh position={[0, 0.115, 0]} scale={[0.55, 1.25, 0.55]}>
        <sphereGeometry args={[0.026, 10, 9]} />
        <meshBasicMaterial color="#ffdca8" />
      </mesh>
      <mesh position={[0, 0.245, 0]} castShadow>
        <cylinderGeometry args={[0.055, 0.088, 0.035, 14]} />
        {brass}
      </mesh>
      <mesh position={[0, 0.285, 0]} castShadow>
        <coneGeometry args={[0.062, 0.055, 14]} />
        {brass}
      </mesh>
      <mesh position={[0, 0.335, 0]}>
        <torusGeometry args={[0.028, 0.006, 6, 16]} />
        {brass}
      </mesh>
      <sprite position={[0, 0.14, 0]} scale={[0.55, 0.55, 1]}>
        <spriteMaterial
          map={haloTex}
          color="#ffbe78"
          transparent
          opacity={0.32}
          blending={THREE.AdditiveBlending}
          depthWrite={false}
        />
      </sprite>
    </group>
  );
}

/**
 * Gießkanne / Kupfersprüher: Lathe-Körper mit Einfüllöffnung,
 * Ausguss mit Brausekopf bzw. Sprühdüse, Bügelgriff.
 */
export function WateringCanModel({
  color,
  mister = false,
}: {
  color: string;
  mister?: boolean;
}) {
  const bodyGeo = useGeo(() => latheGeo(WATERING_CAN_PROFILE, 24));
  const spoutGeo = useGeo(() =>
    createTaperedBranchGeometry(
      [
        [0.07, 0.06, 0],
        [0.16, 0.13, 0],
        [0.21, 0.2, 0],
      ],
      0.026,
      0.015,
      { radialSegments: 10, ridgeAmplitude: 0 },
    ),
  );
  const handleGeo = useGeo(
    () =>
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.075, 0.2, 0),
          new THREE.Vector3(-0.155, 0.17, 0),
          new THREE.Vector3(-0.16, 0.08, 0),
          new THREE.Vector3(-0.1, 0.045, 0),
        ]),
        14,
        0.012,
        7,
      ),
  );
  const metal = (
    <PropMaterial surface="copper" color={color} roughness={0.34} cylinderM={{ radius: 0.12, height: 0.24 }} />
  );
  return (
    <group scale={mister ? 0.88 : 1}>
      <mesh geometry={bodyGeo} castShadow receiveShadow>
        {metal}
      </mesh>
      {/* Verstärkungsring am Bauch */}
      <mesh position={[0, 0.1, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.124, 0.006, 6, 28]} />
        {metal}
      </mesh>
      <mesh geometry={spoutGeo} castShadow>
        {metal}
      </mesh>
      {mister ? (
        <>
          {/* Sprühkopf mit Pumpenknopf */}
          <mesh position={[0.225, 0.215, 0]} rotation={[0, 0, -0.7]} castShadow>
            <cylinderGeometry args={[0.012, 0.02, 0.05, 10]} />
            {metal}
          </mesh>
          <mesh position={[0, 0.265, 0]} castShadow>
            <cylinderGeometry args={[0.016, 0.016, 0.05, 10]} />
            {metal}
          </mesh>
          <mesh position={[0, 0.3, 0]} castShadow>
            <sphereGeometry args={[0.028, 12, 9]} />
            <PropMaterial surface="wood-dark" color="#5d422d" roughness={0.6} sizeM={[0.12, 0.12]} />
          </mesh>
        </>
      ) : (
        /* Brausekopf (Rose) */
        <mesh position={[0.225, 0.215, 0]} rotation={[0, 0, -0.7]} castShadow>
          <cylinderGeometry args={[0.042, 0.02, 0.045, 14]} />
          {metal}
        </mesh>
      )}
      <mesh geometry={handleGeo} castShadow>
        {metal}
      </mesh>
    </group>
  );
}

/** Sternenschriftrolle: gerolltes Pergament mit Endstäben, Band und Siegel. */
export function StarScrollModel() {
  return (
    <group rotation={[0.1, 0.55, Math.PI / 2]}>
      <mesh castShadow>
        <cylinderGeometry args={[0.042, 0.042, 0.34, 16]} />
        <PropMaterial surface="parchment" color="#e8d8b5" roughness={0.82} cylinderM={{ radius: 0.042, height: 0.34 }} />
      </mesh>
      {/* Sichtbare Rollenwindungen an beiden Enden */}
      {[-0.172, 0.172].map((py) => (
        <mesh key={`scroll-end-${py}`} position={[0, py, 0]}>
          <torusGeometry args={[0.03, 0.011, 7, 18]} />
          <PropMaterial surface="parchment" color="#dcc69c" roughness={0.85} sizeM={[0.12, 0.12]} />
        </mesh>
      ))}
      {[-0.19, 0.19].map((py) => (
        <mesh key={`scroll-rod-${py}`} position={[0, py, 0]} castShadow>
          <cylinderGeometry args={[0.013, 0.013, 0.045, 10]} />
          <WoodMat color="#6e4e34" roughness={0.8} />
        </mesh>
      ))}
      {[-0.215, 0.215].map((py) => (
        <mesh key={`scroll-knob-${py}`} position={[0, py, 0]} castShadow>
          <sphereGeometry args={[0.02, 10, 8]} />
          <PropMaterial surface="gold" color="#d4a459" roughness={0.35} sizeM={[0.12, 0.05]} />
        </mesh>
      ))}
      {/* Band mit Wachssiegel */}
      <mesh>
        <cylinderGeometry args={[0.046, 0.046, 0.05, 16]} />
        <PropMaterial surface="fabric" color="#3c5a8a" roughness={0.85} cylinderM={{ radius: 0.046, height: 0.05 }} />
      </mesh>
      <mesh position={[0.044, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.02, 0.02, 0.01, 12]} />
        <PropMaterial surface="ceramic" color="#a63d40" roughness={0.45} sizeM={[0.08, 0.08]} />
      </mesh>
    </group>
  );
}

/**
 * Art-eigene Sammelstelle statt Einheits-Topf: Beet mit Erde und
 * Rand, darauf die jeweilige Pflanze (Lavendel-/Kamille-Geometrie,
 * Farn, Kleeblätter, Minzstängel, Beerenstrauch, Orchideen-Schale).
 * Früchte/Blüten (`yieldPoints`) erscheinen nur bei Erntereife –
 * wie die Blütenkugel des Alt-Modells.
 */
export function GatherSpotModel({
  kind,
  ready,
}: {
  kind: GatherKind;
  ready: boolean;
}) {
  const layout = useMemo(() => buildGatherLayout(kind), [kind]);
  const lavenderGeo = useGeo(() => createLavenderClusterGeometry(11));
  const chamomileGeo = useGeo(() => createWildflowerSprayGeometry(13));
  const fernGeo = useGeo(() => createOrganicFernGeometry(8, 17));
  const shrubGeo = useGeo(() => createOrganicShrubGeometry(19, 2));
  const leafGeo = useGeo(() => createLeafBladeGeometry(0.16, 0.09));
  const bowlGeo = useGeo(() => latheGeo(ORCHID_BOWL_PROFILE, 26));

  const foliageMat = (
    <PropMaterial surface="foliage" color="#ffffff" vertexColors roughness={0.86} sizeM={[0.5, 0.5]} />
  );

  return (
    <group>
      {kind === 'orchid-bowl' ? (
        <>
          <mesh geometry={bowlGeo} castShadow receiveShadow>
            <PropMaterial surface="ceramic" color="#7d94a6" roughness={0.32} cylinderM={{ radius: 0.28, height: 0.14 }} />
          </mesh>
          <mesh position={[0, 0.105, 0]} receiveShadow>
            <cylinderGeometry args={[0.26, 0.26, 0.03, 20]} />
            <PropMaterial surface="earth" color="#4c3a2a" roughness={0.96} sizeM={[0.55, 0.55]} />
          </mesh>
        </>
      ) : (
        <>
          {/* Beet: Erdhügel mit Holzrand statt Topf */}
          <mesh position={[0, 0.035, 0]} receiveShadow>
            <cylinderGeometry
              args={[layout.bedRadius, layout.bedRadius + 0.05, 0.07, 22]}
            />
            <PropMaterial surface="earth" color="#5d4630" roughness={0.96} sizeM={[0.8, 0.8]} />
          </mesh>
          {Array.from({ length: 10 }, (_, i) => {
            const a = (i / 10) * Math.PI * 2;
            return (
              <mesh
                key={`bed-edge-${i}`}
                position={[
                  Math.cos(a) * (layout.bedRadius + 0.03),
                  0.05,
                  Math.sin(a) * (layout.bedRadius + 0.03),
                ]}
                rotation={[0.06, -a, 0.04]}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[0.26, 0.09, 0.045]} />
                <WoodMat color="#7a5a3c" roughness={0.9} />
              </mesh>
            );
          })}
        </>
      )}

      {layout.plants.map(([x, z, scale, rotY], i) => {
        const baseY = kind === 'orchid-bowl' ? 0.11 : 0.06;
        if (kind === 'lavender') {
          return (
            <mesh
              key={`gather-plant-${i}`}
              geometry={lavenderGeo}
              position={[x, baseY, z]}
              rotation={[0, rotY, 0]}
              scale={scale * 1.5}
              castShadow
            >
              {foliageMat}
            </mesh>
          );
        }
        if (kind === 'chamomile') {
          return (
            <mesh
              key={`gather-plant-${i}`}
              geometry={chamomileGeo}
              position={[x, baseY, z]}
              rotation={[0, rotY, 0]}
              scale={scale * 1.35}
              castShadow
            >
              {foliageMat}
            </mesh>
          );
        }
        if (kind === 'forest-herb') {
          return (
            <mesh
              key={`gather-plant-${i}`}
              geometry={fernGeo}
              position={[x, baseY, z]}
              rotation={[0, rotY, 0]}
              scale={scale * 0.85}
              castShadow
            >
              {foliageMat}
            </mesh>
          );
        }
        if (kind === 'glow-berries') {
          return (
            <mesh
              key={`gather-plant-${i}`}
              geometry={shrubGeo}
              position={[x, baseY, z]}
              rotation={[0, rotY, 0]}
              scale={scale * 0.72}
              castShadow
              receiveShadow
            >
              {foliageMat}
            </mesh>
          );
        }
        if (kind === 'orchid-bowl') {
          return (
            <group key={`gather-plant-${i}`} position={[x, baseY, z]} rotation={[0, rotY, 0]}>
              {/* Blattfächer + Blütenstängel */}
              {[0, 1, 2].map((leaf) => (
                <mesh
                  key={`orchid-leaf-${leaf}`}
                  geometry={leafGeo}
                  position={[0, 0.02, 0]}
                  rotation={[-0.9, (leaf / 3) * Math.PI * 2, 0]}
                  scale={1.15}
                  castShadow
                >
                  <PropMaterial
                    surface="foliage"
                    color="#4f7e49"
                    side={THREE.DoubleSide}
                    roughness={0.7}
                    sizeM={[0.2, 0.2]}
                  />
                </mesh>
              ))}
              <mesh position={[0.03, 0.2, 0]} rotation={[0, 0, -0.16]} castShadow>
                <cylinderGeometry args={[0.006, 0.009, 0.42, 7]} />
                <PropMaterial surface="foliage" color="#5d8a52" roughness={0.75} sizeM={[0.15, 0.4]} />
              </mesh>
            </group>
          );
        }
        // clover / brook-mint: Blattcluster an Stängeln
        const leafColor = kind === 'clover' ? '#5da354' : '#4e9a6e';
        return (
          <group key={`gather-plant-${i}`} position={[x, baseY, z]} rotation={[0, rotY, 0]}>
            {[0, 1, 2, 3].map((leaf) => {
              const a = (leaf / 4) * Math.PI * 2 + i;
              const h = (kind === 'clover' ? 0.1 : 0.2) * scale;
              return (
                <group key={`leaf-${leaf}`}>
                  <mesh
                    position={[Math.cos(a) * 0.03, h / 2, Math.sin(a) * 0.03]}
                    rotation={[Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35]}
                  >
                    <cylinderGeometry args={[0.004, 0.006, h, 6]} />
                    <PropMaterial surface="foliage" color="#4a7a44" roughness={0.8} sizeM={[0.1, 0.2]} />
                  </mesh>
                  <mesh
                    geometry={leafGeo}
                    position={[Math.cos(a) * 0.055, h + 0.015, Math.sin(a) * 0.055]}
                    rotation={[-1.05, -a, 0]}
                    scale={scale * (kind === 'clover' ? 0.62 : 0.85)}
                    castShadow
                  >
                    <PropMaterial
                      surface="foliage"
                      color={leafColor}
                      side={THREE.DoubleSide}
                      roughness={0.72}
                      sizeM={[0.2, 0.2]}
                    />
                  </mesh>
                </group>
              );
            })}
          </group>
        );
      })}

      {/* Erntereife Früchte/Blüten (Alt-Modell: eine Blütenkugel) */}
      {ready &&
        layout.yieldPoints.map(([x, y, z], i) => {
          const color =
            kind === 'glow-berries'
              ? '#7ce8ff'
              : kind === 'orchid-bowl'
                ? '#f0b8de'
                : kind === 'clover'
                  ? '#fff3d6'
                  : kind === 'brook-mint'
                    ? '#bfe8d2'
                    : '#e8f2c8';
          return (
            <group key={`gather-yield-${i}`} position={[x, y, z]}>
              <mesh castShadow>
                <sphereGeometry
                  args={[kind === 'glow-berries' ? 0.032 : 0.042, 10, 8]}
                />
                <PropMaterial
                  surface="ceramic"
                  color={color}
                  emissive={color}
                  emissiveIntensity={kind === 'glow-berries' ? 0.6 : 0.3}
                  glowKind="bioluminescent"
                  roughness={0.45}
                  sizeM={[0.1, 0.1]}
                />
              </mesh>
              {kind === 'orchid-bowl' && (
                <mesh position={[0.045, -0.03, 0.02]}>
                  <sphereGeometry args={[0.03, 9, 7]} />
                  <PropMaterial
                    surface="ceramic"
                    color="#e5a8d2"
                    emissive="#e5a8d2"
                    emissiveIntensity={0.25}
                    glowKind="bioluminescent"
                    roughness={0.5}
                    sizeM={[0.1, 0.1]}
                  />
                </mesh>
              )}
            </group>
          );
        })}
    </group>
  );
}

/**
 * Mondspiegel-Becken / Bachufer-Marker: Alt-Modell war ein 0,68-m-
 * Zylinder mit Leuchtkugel (kein Wasser). Neu: steinernes Becken mit
 * Wasserfläche, Randsegmenten und Wellenringen, die bei Aktivierung
 * aufleuchten; der Bach-Marker ist flacher und moosbewachsen.
 */
export function ShoreBasinModel({
  kind,
  active,
}: {
  kind: 'moon-fountain' | 'water-touch';
  active: boolean;
}) {
  const isMoon = kind === 'moon-fountain';
  const rimR = isMoon ? 0.42 : 0.38;
  const wallH = isMoon ? 0.24 : 0.15;
  const mossGeo = useGeo(() => createMossCushionGeometry(17));
  return (
    <group>
      {/* Beckenwand als Ring aus Steinsegmenten */}
      {Array.from({ length: 9 }, (_, i) => {
        const a = (i / 9) * Math.PI * 2;
        return (
          <mesh
            key={`basin-rim-${i}`}
            position={[Math.cos(a) * rimR, wallH / 2, Math.sin(a) * rimR]}
            rotation={[0, -a + Math.PI / 2, 0]}
            castShadow
            receiveShadow
          >
            <boxGeometry args={[0.3, wallH, 0.11]} />
            <StoneMat color={isMoon ? '#93a3ac' : '#7d8a90'} />
          </mesh>
        );
      })}
      {/* Sockelring */}
      <mesh position={[0, 0.03, 0]} receiveShadow>
        <cylinderGeometry args={[rimR + 0.09, rimR + 0.13, 0.06, 22]} />
        <StoneMat color={isMoon ? '#86959c' : '#75828a'} />
      </mesh>
      {/* Wasserfläche */}
      <mesh position={[0, wallH - 0.035, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[rimR - 0.02, 26]} />
        <meshPhysicalMaterial
          color={isMoon ? '#a8d8e8' : '#8fc8c4'}
          emissive={isMoon ? '#7fb8d8' : '#5da8a4'}
          emissiveIntensity={active ? 0.55 : 0.22}
          roughness={0.08}
          clearcoat={1}
          transparent
          opacity={0.92}
        />
      </mesh>
      {/* Wellenringe */}
      {[0.13, 0.24, 0.34].map((r, i) => (
        <mesh
          key={`basin-ring-${i}`}
          position={[0, wallH - 0.028 + i * 0.002, 0]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <ringGeometry args={[r, r + 0.016, 30]} />
          <meshBasicMaterial
            color="#eafcfc"
            transparent
            opacity={active ? 0.65 - i * 0.16 : 0.2 - i * 0.05}
            depthWrite={false}
          />
        </mesh>
      ))}
      {isMoon ? (
        <>
          {/* Mondscheibe im Wasser + Silberrand */}
          <mesh position={[0.1, wallH - 0.024, -0.06]} rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[0.11, 22]} />
            <meshBasicMaterial
              color="#fdf6d8"
              transparent
              opacity={active ? 0.95 : 0.7}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, wallH + 0.008, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[rimR + 0.02, 0.016, 7, 30]} />
            <PropMaterial surface="steel" color="#c8ccd2" roughness={0.32} sizeM={[0.9, 0.1]} />
          </mesh>
        </>
      ) : (
        /* Moospolster am Bachufer-Rand */
        [0.4, 2.2, 4.1].map((a, i) => (
          <mesh
            key={`basin-moss-${i}`}
            geometry={mossGeo}
            position={[Math.cos(a) * (rimR + 0.05), 0.02, Math.sin(a) * (rimR + 0.05)]}
            rotation={[0, a + 0.6, 0]}
            scale={[0.45, 0.7, 0.38]}
            receiveShadow
          >
            <PropMaterial surface="moss" color="#5d7d4a" roughness={0.96} vertexColors sizeM={[0.3, 0.3]} />
          </mesh>
        ))
      )}
    </group>
  );
}

/** Runder Tee-Tisch mit gedrechseltem Fuß statt Zylinderständer. */
export function TurnedTeaTableModel({
  topRadius = 0.56,
  topY = 0.69,
  woodColor = '#9e744e',
}: {
  topRadius?: number;
  topY?: number;
  woodColor?: string;
}) {
  const pedestalGeo = useGeo(() => latheGeo(TABLE_PEDESTAL_PROFILE, 22));
  return (
    <group>
      <mesh geometry={pedestalGeo} scale={[1, (topY - 0.03) / 0.66, 1]} castShadow receiveShadow>
        <WoodMat color="#6e4d34" roughness={0.86} />
      </mesh>
      <mesh position={[0, topY, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[topRadius, topRadius - 0.02, 0.055, 26]} />
        <WoodMat color={woodColor} roughness={0.8} />
      </mesh>
      {/* Profilkante der Tischplatte */}
      <mesh position={[0, topY - 0.032, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[topRadius - 0.035, 0.014, 7, 32]} />
        <WoodMat color="#7d5838" roughness={0.84} />
      </mesh>
    </group>
  );
}
