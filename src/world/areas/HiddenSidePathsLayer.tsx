import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { AreaId } from '../../storage/saveSchema';
import {
  getHiddenSidePathDestination,
  getHiddenSidePathProps,
  getHiddenSidePathsForArea,
  type HiddenSidePathSpec,
} from '../hiddenSidePaths';
import {
  createOrganicBoulderGeometry,
  createOrganicFernGeometry,
  createOrganicPebbleGeometry,
  createOrganicShrubGeometry,
  createSculptedTreeCrownGeometry,
  createSculptedTreeTrunkGeometry,
} from '../organicGeometries';
import { getProceduralTextureSet } from '../proceduralTextures';
import { sharedBarkMaterial, sharedCanopyMaterial } from '../vegetationMaterials';
import { rockKindForArea } from '../rockGeometries';
import { getAreaHeight } from '../terrainMath';

const STONE_N = new THREE.Vector2(0.7, 0.7);
const FOLIAGE_N = new THREE.Vector2(0.45, 0.45);

/**
 * Sichtbares Band entlang der Pfad-Polylinie aus der gemeinsamen Spec
 * (hiddenSidePaths.ts). Die Bandhöhe folgt exakt getAreaHeight, also
 * derselben Terrain-Funktion, auf der die Figur läuft – kein Schweben,
 * kein Versinken, keine unsichtbare Stufe.
 */
function createPathRibbonGeometry(spec: HiddenSidePathSpec): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(
    spec.waypoints.map((p) => new THREE.Vector3(p.x, 0, p.z)),
  );
  const segments = 48;
  const colFracs = [-1.0, -0.55, 0.0, 0.55, 1.0];
  const colAlphas = [0.0, 0.55, 0.85, 0.55, 0.0];
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const base = new THREE.Color(spec.palette.path);
  const length = curve.getLength();
  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    curve.getTangentAt(t, tangent);
    side.crossVectors(tangent, up).normalize();
    for (let k = 0; k < colFracs.length; k++) {
      const lateral = colFracs[k] * spec.halfWidth;
      const wx = p.x + side.x * lateral;
      const wz = p.z + side.z * lateral;
      positions.push(wx, getAreaHeight(spec.areaId, wx, wz) + 0.018, wz);
      colors.push(base.r, base.g, base.b, colAlphas[k]);
      // Weltmeter-UV (Kies-Kachel 0,85 m), vorher gar keine Textur.
      uvs.push(lateral / 0.85, (t * length) / 0.85);
    }
  }
  for (let i = 0; i < segments; i++) {
    const row = i * colFracs.length;
    const nextRow = (i + 1) * colFracs.length;
    for (let k = 0; k < colFracs.length - 1; k++) {
      indices.push(row + k, nextRow + k, row + k + 1);
      indices.push(row + k + 1, nextRow + k, nextRow + k + 1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Terrainfolgende Scheibe für die Ziel-Lichtung (ausgetretener Boden). */
function createClearingDiscGeometry(spec: HiddenSidePathSpec): THREE.BufferGeometry {
  const dest = getHiddenSidePathDestination(spec);
  const radius = spec.destination.radius + 0.45;
  const rings = 4;
  const spokes = 28;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const base = new THREE.Color(spec.palette.path);

  for (let r = 0; r <= rings; r++) {
    const frac = r / rings;
    const alpha = 0.75 * (1 - frac * frac);
    for (let s = 0; s < spokes; s++) {
      const ang = (s / spokes) * Math.PI * 2;
      const wx = dest.x + Math.cos(ang) * radius * frac;
      const wz = dest.z + Math.sin(ang) * radius * frac;
      positions.push(wx, getAreaHeight(spec.areaId, wx, wz) + 0.016, wz);
      colors.push(base.r, base.g, base.b, alpha);
      // Welt-UV (Erd-Kachel ~4,6 m), kein radial verzerrtes Muster.
      uvs.push(wx / 4.6, wz / 4.6);
    }
  }
  for (let r = 0; r < rings; r++) {
    for (let s = 0; s < spokes; s++) {
      const a = r * spokes + s;
      const b = r * spokes + ((s + 1) % spokes);
      const c = (r + 1) * spokes + s;
      const d = (r + 1) * spokes + ((s + 1) % spokes);
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Trittsteine entlang der Mittellinie, abwechselnd leicht versetzt. */
function getSteppingStonePlacements(spec: HiddenSidePathSpec) {
  const curve = new THREE.CatmullRomCurve3(
    spec.waypoints.map((p) => new THREE.Vector3(p.x, 0, p.z)),
  );
  const length = curve.getLength();
  const count = Math.max(4, Math.floor(length / 0.95));
  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();
  const items: Array<{ x: number; y: number; z: number; rotY: number }> = [];
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const p = curve.getPointAt(t);
    curve.getTangentAt(t, tangent);
    side.crossVectors(tangent, up).normalize();
    const lateral = (i % 2 === 0 ? 1 : -1) * 0.13;
    const x = p.x + side.x * lateral;
    const z = p.z + side.z * lateral;
    items.push({
      x,
      y: getAreaHeight(spec.areaId, x, z) + 0.02,
      z,
      rotY: Math.atan2(tangent.x, tangent.z) + (i % 3) * 0.35,
    });
  }
  return items;
}

function HiddenSidePath({ spec }: { spec: HiddenSidePathSpec }) {
  const ribbonGeometry = useMemo(() => createPathRibbonGeometry(spec), [spec]);
  const discGeometry = useMemo(() => createClearingDiscGeometry(spec), [spec]);
  const props = useMemo(() => getHiddenSidePathProps(spec), [spec]);
  const stones = useMemo(() => getSteppingStonePlacements(spec), [spec]);

  // Paket B: Fels-Varianten je Pfad/Gesteinsart statt eines Modells
  // für alle Flankensteine und den stehenden Stein.
  const rockGeos = useMemo(
    () =>
      [17, 23.6, 30.1, 36.7].map((seed, idx) =>
        createOrganicBoulderGeometry(seed, 0.44, 3, {
          kind: rockKindForArea(spec.areaId),
          archetype: (['blocky', 'shard', 'dome', 'tooth'] as const)[idx],
        }),
      ),
    [spec.areaId],
  );
  const shrubGeo = useMemo(() => createOrganicShrubGeometry(23), []);
  const fernGeo = useMemo(() => createOrganicFernGeometry(), []);
  const stepStoneGeos = useMemo(
    () =>
      [5, 11.3, 17.8].map((seed) =>
        createOrganicPebbleGeometry(seed, 0.4, 2, {
          kind: rockKindForArea(spec.areaId),
        }),
      ),
    [spec.areaId],
  );
  const trunkGeo = useMemo(() => createSculptedTreeTrunkGeometry(31), []);
  const crownGeo = useMemo(() => createSculptedTreeCrownGeometry(37, 0.9), []);

  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  const gravelTex = useMemo(() => getProceduralTextureSet('gravel', 1, 1), []);
  const earthTex = useMemo(() => getProceduralTextureSet('earth', 1, 1), []);
  const foliageTex = useMemo(() => getProceduralTextureSet('foliage', 1, 1), []);

  useEffect(() => {
    return () => {
      ribbonGeometry.dispose();
      discGeometry.dispose();
      rockGeos.forEach((geo) => geo.dispose());
      shrubGeo.dispose();
      fernGeo.dispose();
      stepStoneGeos.forEach((geo) => geo.dispose());
      trunkGeo.dispose();
      crownGeo.dispose();
    };
  }, [
    ribbonGeometry,
    discGeometry,
    rockGeos,
    shrubGeo,
    fernGeo,
    stepStoneGeos,
    trunkGeo,
    crownGeo,
  ]);

  return (
    <group>
      {/* Ausgetretener Pfad + Ziel-Lichtung, terrainfolgend */}
      <mesh geometry={ribbonGeometry} receiveShadow>
        <meshStandardMaterial
          vertexColors
          map={gravelTex.map}
          normalMap={gravelTex.normalMap}
          normalScale={STONE_N}
          roughnessMap={gravelTex.roughnessMap}
          aoMap={gravelTex.aoMap}
          aoMapIntensity={0.5}
          transparent
          depthWrite={false}
          roughness={1.0}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-1}
        />
      </mesh>
      <mesh geometry={discGeometry} receiveShadow>
        <meshStandardMaterial
          vertexColors
          map={earthTex.map}
          normalMap={earthTex.normalMap}
          normalScale={STONE_N}
          roughnessMap={earthTex.roughnessMap}
          aoMap={earthTex.aoMap}
          aoMapIntensity={0.45}
          transparent
          depthWrite={false}
          roughness={1.0}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-1}
        />
      </mesh>

      {/* Trittsteine auf der Mittellinie (flach, begehbar) */}
      {stones.map((stone, idx) => (
        <mesh
          key={`${spec.id}-step-${idx}`}
          geometry={stepStoneGeos[idx % stepStoneGeos.length]}
          position={[stone.x, stone.y, stone.z]}
          rotation={[0, stone.rotY, 0]}
          scale={[1.05, 0.22, 0.9]}
          receiveShadow
        >
          <meshStandardMaterial
            vertexColors
            color={spec.palette.stone}
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={STONE_N}
            roughnessMap={stoneTex.roughnessMap}
            aoMap={stoneTex.aoMap}
            aoMapIntensity={0.5}
            roughness={1.0}
          />
        </mesh>
      ))}

      {/* Flanken-/Ring-Props und Ziel-Feature aus derselben Spec,
          die auch die Collider liefert (worldCollision). */}
      {props.map((prop) => {
        const y = getAreaHeight(spec.areaId, prop.x, prop.z);
        if (prop.kind === 'feature' && spec.destination.kind === 'blossom-clearing') {
          return (
            <group
              key={prop.id}
              position={[prop.x, y - 0.06, prop.z]}
              rotation={[0, prop.rotY, 0]}
              scale={prop.scale}
            >
              <mesh geometry={trunkGeo} material={sharedBarkMaterial(spec.areaId, 'generic', '#6d4e37')} castShadow receiveShadow />
              <mesh geometry={crownGeo} material={sharedCanopyMaterial(spec.areaId, spec.palette.accent)} castShadow receiveShadow />
            </group>
          );
        }
        if (prop.kind === 'feature') {
          // Stehender Stein der Lavendel-Aussicht.
          return (
            <mesh
              key={prop.id}
              geometry={rockGeos[3]}
              position={[prop.x, y + 0.34, prop.z]}
              rotation={[0.06, prop.rotY, -0.04]}
              scale={[0.82, 1.95, 0.66]}
              castShadow
              receiveShadow
            >
              <meshStandardMaterial
                color={spec.palette.stone}
                map={stoneTex.map}
                normalMap={stoneTex.normalMap}
                normalScale={STONE_N}
                roughness={0.9}
              />
            </mesh>
          );
        }
        if (prop.kind === 'rock') {
          return (
            <mesh
              key={prop.id}
              geometry={
                rockGeos[
                  Math.abs(Math.round(prop.x * 7 + prop.z * 13)) % rockGeos.length
                ]
              }
              position={[prop.x, y + 0.16 * prop.scale, prop.z]}
              rotation={[0, prop.rotY, 0]}
              scale={[prop.scale, prop.scale * 0.85, prop.scale]}
              castShadow
              receiveShadow
            >
              <meshStandardMaterial
                color={spec.palette.stone}
                map={stoneTex.map}
                normalMap={stoneTex.normalMap}
                normalScale={STONE_N}
                roughness={0.92}
              />
            </mesh>
          );
        }
        if (prop.kind === 'shrub') {
          return (
            <mesh
              key={prop.id}
              geometry={shrubGeo}
              position={[prop.x, y - 0.03, prop.z]}
              rotation={[0, prop.rotY, 0]}
              scale={prop.scale}
              castShadow
              receiveShadow
            >
              <meshPhysicalMaterial
                color={spec.palette.foliage}
                vertexColors
                map={foliageTex.map}
                normalMap={foliageTex.normalMap}
                normalScale={FOLIAGE_N}
                roughness={0.85}
                sheen={0.2}
              />
            </mesh>
          );
        }
        return (
          <mesh
            key={prop.id}
            geometry={fernGeo}
            position={[prop.x, y - 0.02, prop.z]}
            rotation={[0, prop.rotY, 0]}
            scale={prop.scale}
            castShadow
            receiveShadow
          >
            <meshPhysicalMaterial
              color={spec.palette.foliage}
              vertexColors
              map={foliageTex.map}
              normalMap={foliageTex.normalMap}
              normalScale={FOLIAGE_N}
              roughness={0.8}
              sheen={0.2}
              side={THREE.DoubleSide}
            />
          </mesh>
        );
      })}
    </group>
  );
}

export function HiddenSidePathsLayer({ areaId }: { areaId: AreaId }) {
  const specs = getHiddenSidePathsForArea(areaId);
  if (specs.length === 0) return null;
  return (
    <group>
      {specs.map((spec) => (
        <HiddenSidePath key={spec.id} spec={spec} />
      ))}
    </group>
  );
}
