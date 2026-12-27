import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import type { AreaId } from '../../storage/saveSchema';
import { StaticBatch } from '../StaticBatch';
import {
  getHiddenSidePathDestination,
  getHiddenSidePathProps,
  getHiddenSidePathsForArea,
  type HiddenSidePathSpec,
} from '../hiddenSidePaths';
import {
  createCrownLeafSprayShellGeometry,
  createOrganicBoulderGeometry,
  createOrganicFernGeometry,
  createOrganicPebbleGeometry,
  createOrganicShrubGeometry,
  createSculptedTreeCrownGeometry,
  createSculptedTreeTrunkGeometry,
  resolveCrownLobeLayout,
} from '../organicGeometries';
import { getProceduralTextureSet } from '../proceduralTextures';
import {
  sharedBarkMaterial,
  sharedCanopyMaterial,
  sharedLeafBladeMaterial,
  sharedLeafSprayDepthMaterial,
  sharedLeafSprayMaterial,
} from '../vegetationMaterials';
import { rockKindForArea } from '../rockGeometries';
import { getAreaHeight } from '../terrainMath';

const STONE_N = new THREE.Vector2(0.7, 0.7);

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
  const shrubGeo = useMemo(() => createOrganicShrubGeometry(23, 2, { leafCount: 44 }), []);
  const fernGeo = useMemo(() => createOrganicFernGeometry(8, 13.7), []);
  const stepStoneGeos = useMemo(
    () =>
      [5, 11.3, 17.8].map((seed) =>
        createOrganicPebbleGeometry(seed, 0.4, 2, {
          kind: rockKindForArea(spec.areaId),
        }),
      ),
    [spec.areaId],
  );
  const trunkGeo = useMemo(() => createSculptedTreeTrunkGeometry(31, { species: 'blossom' }), []);
  // Reconcile: dichtere Krone meines Passes (leafCount/leafLength) plus
  // Geminis Blattspray-Schicht; Seed/Art/Skala (37/blossom/0.9) sind in
  // beiden identisch, die Spray-Hülle sitzt also exakt auf der Krone.
  const crownGeo = useMemo(() => createSculptedTreeCrownGeometry(37, 0.9, 2, { species: 'blossom', leafCount: 76, leafLength: 0.16 }), []);
  const crownSprayGeo = useMemo(
    () =>
      createCrownLeafSprayShellGeometry(
        resolveCrownLobeLayout(37, 'blossom', 0.9),
        37,
        46,
        0.58,
      ),
    [],
  );

  const stoneTex = useMemo(() => getProceduralTextureSet('stone', 1, 1), []);
  const gravelTex = useMemo(() => getProceduralTextureSet('gravel', 1, 1), []);
  const earthTex = useMemo(() => getProceduralTextureSet('earth', 1, 1), []);

  const { ribbonMaterial, discMaterial } = useMemo(() => {
    const createOrganicPathMaterial = (
      tex: ReturnType<typeof getProceduralTextureSet>,
      aoIntensity: number,
      mossTintHex: string,
      cacheKey: string,
    ) => {
      const mossColor = new THREE.Color(mossTintHex);
      const mat = new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: tex.map,
        normalMap: tex.normalMap,
        normalScale: STONE_N,
        roughnessMap: tex.roughnessMap,
        aoMap: tex.aoMap,
        aoMapIntensity: aoIntensity,
        transparent: true,
        depthWrite: false,
        roughness: 1.0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1,
      });
      mat.onBeforeCompile = (shader) => {
        shader.vertexShader = shader.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
             varying vec3 vSidePathWorldPos;`,
          )
          .replace(
            '#include <worldpos_vertex>',
            `#include <worldpos_vertex>
             vSidePathWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
          );
        shader.fragmentShader = shader.fragmentShader
          .replace(
            '#include <common>',
            `#include <common>
             varying vec3 vSidePathWorldPos;
             float spHash(vec2 p) {
               vec2 q = fract(p * vec2(127.1, 311.7));
               q += dot(q, q + 34.12);
               return fract(q.x * q.y);
             }
             float spNoise(vec2 p) {
               vec2 i = floor(p);
               vec2 fr = fract(p);
               fr = fr * fr * (3.0 - 2.0 * fr);
               return mix(
                 mix(spHash(i), spHash(i + vec2(1.0, 0.0)), fr.x),
                 mix(spHash(i + vec2(0.0, 1.0)), spHash(i + vec2(1.0, 1.0)), fr.x),
                 fr.y
               );
             }`,
          )
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
             float spMacro = spNoise(vSidePathWorldPos.xz * 1.45) * 0.65
               + spNoise(vSidePathWorldPos.xz * 4.3) * 0.35;
             float spBorderMoss = (1.0 - smoothstep(0.14, 0.62, diffuseColor.a)) * (0.45 + spMacro * 0.55);
             diffuseColor.rgb = mix(
               diffuseColor.rgb * (0.9 + spMacro * 0.2),
               vec3(${mossColor.r.toFixed(3)}, ${mossColor.g.toFixed(3)}, ${mossColor.b.toFixed(3)}),
               spBorderMoss * 0.55
             );
             diffuseColor.a = smoothstep(0.1, 0.72, diffuseColor.a + (spMacro - 0.5) * 0.42);`,
          );
      };
      mat.customProgramCacheKey = () => cacheKey;
      return mat;
    };

    return {
      ribbonMaterial: createOrganicPathMaterial(
        gravelTex,
        0.5,
        spec.palette.foliage,
        `hidden-side-ribbon-v1-${spec.id}`,
      ),
      discMaterial: createOrganicPathMaterial(
        earthTex,
        0.45,
        spec.palette.foliage,
        `hidden-side-disc-v1-${spec.id}`,
      ),
    };
  }, [gravelTex, earthTex, spec.palette.foliage, spec.id]);

  useEffect(() => {
    return () => {
      ribbonGeometry.dispose();
      discGeometry.dispose();
      ribbonMaterial.dispose();
      discMaterial.dispose();
      rockGeos.forEach((geo) => geo.dispose());
      shrubGeo.dispose();
      fernGeo.dispose();
      stepStoneGeos.forEach((geo) => geo.dispose());
      trunkGeo.dispose();
      crownGeo.dispose();
      crownSprayGeo.dispose();
    };
  }, [
    ribbonGeometry,
    discGeometry,
    ribbonMaterial,
    discMaterial,
    rockGeos,
    shrubGeo,
    fernGeo,
    stepStoneGeos,
    trunkGeo,
    crownGeo,
    crownSprayGeo,
  ]);

  return (
    <group>
      {/* Ausgetretener Pfad + Ziel-Lichtung, terrainfolgend mit organisch aufgerautem Moosrand */}
      <mesh geometry={ribbonGeometry} material={ribbonMaterial} receiveShadow />
      <mesh geometry={discGeometry} material={discMaterial} receiveShadow />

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
              <mesh geometry={trunkGeo} material={sharedBarkMaterial(spec.areaId, 'blossom', '#6d4e37')} castShadow receiveShadow />
              <mesh geometry={crownGeo} material={sharedCanopyMaterial(spec.areaId, spec.palette.accent)} castShadow receiveShadow />
              <mesh
                geometry={crownSprayGeo}
                material={sharedLeafSprayMaterial(spec.areaId, 'blossom', spec.palette.accent)}
                customDepthMaterial={sharedLeafSprayDepthMaterial('blossom', 1.4, 4.6)}
                castShadow
                receiveShadow
              />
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
              material={sharedCanopyMaterial(spec.areaId, spec.palette.foliage, {
                windAmplitude: 0.016,
                windHeightMin: 0.06,
                windHeightMax: 0.85,
              })}
              position={[prop.x, y - 0.03, prop.z]}
              rotation={[0, prop.rotY, 0]}
              scale={prop.scale}
              castShadow
              receiveShadow
            />
          );
        }
        return (
          <mesh
            key={prop.id}
            geometry={fernGeo}
            material={sharedLeafBladeMaterial(spec.areaId, spec.palette.foliage)}
            position={[prop.x, y - 0.02, prop.z]}
            rotation={[0, prop.rotY, 0]}
            scale={prop.scale}
            castShadow
            receiveShadow
          />
        );
      })}
    </group>
  );
}

export function HiddenSidePathsLayer({ areaId }: { areaId: AreaId }) {
  const specs = getHiddenSidePathsForArea(areaId);
  if (specs.length === 0) return null;
  return (
    <StaticBatch batchKey={areaId} cacheId="hidden-side-paths" cellSizeM={12}>
      {specs.map((spec) => (
        <HiddenSidePath key={spec.id} spec={spec} />
      ))}
    </StaticBatch>
  );
}
