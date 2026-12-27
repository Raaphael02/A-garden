import { useEffect, useMemo, useRef } from 'react';
import { StaticBatch } from '../StaticBatch';
import * as THREE from 'three';
import { getProceduralTextureSet } from '../proceduralTextures';
import {
  createFlatSlabGeometry,
  createPebbleVariantGeometries,
  normalizeRockInstanceTint,
  rockInstanceVariation,
} from '../rockGeometries';
import { getFirstMeadowHeight, getFirstMeadowNormal } from '../terrainMath';
import { createPathRibbonGeometry } from './gardenPathGeometry';
import { groundHash2 } from '../groundScatter';

export function GardenPath() {
  const stonesRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const pebblesRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  // Kies mit sandigen Fugen statt Erd-Textur: Steinchen-Relief +
  // AO in den Fugen, Vertex-Farben geben den Gras-Übergang.
  const earthTex = useMemo(() => getProceduralTextureSet('gravel', 1, 1), []);
  const stoneTex = useMemo(() => getProceduralTextureSet('sandstone', 1, 1), []);
  const earthNormalScale = useMemo(() => new THREE.Vector2(0.55, 0.55), []);
  const stoneNormalScale = useMemo(() => new THREE.Vector2(0.58, 0.58), []);

  const mainCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.4, 0, 9.2),
        new THREE.Vector3(-0.35, 0, 5.4),
        new THREE.Vector3(-1.15, 0, 1.8),
        new THREE.Vector3(-2.35, 0, -0.8),
        new THREE.Vector3(-3.3, 0, -2.1),
      ]),
    [],
  );

  const pondBranchCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.95, 0, 2.1),
        new THREE.Vector3(0.1, 0, 0.5),
        new THREE.Vector3(1.15, 0, -0.95),
        new THREE.Vector3(1.85, 0, -1.95),
      ]),
    [],
  );

  const outerNorthCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-2.1, 0, -4.6),
        new THREE.Vector3(-1.1, 0, -9.8),
        new THREE.Vector3(-0.3, 0, -15.5),
        new THREE.Vector3(0.4, 0, -21.8),
      ]),
    [],
  );

  const outerGladeCurve = useMemo(
    () =>
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(6.8, 0, -5.8),
        new THREE.Vector3(11.6, 0, -9.0),
        new THREE.Vector3(16.2, 0, -12.6),
        new THREE.Vector3(20.8, 0, -10.5),
      ]),
    [],
  );

  const mainRibbonGeometry = useMemo(
    () => createPathRibbonGeometry(mainCurve, 0.78, 44, getFirstMeadowHeight),
    [mainCurve],
  );
  const branchRibbonGeometry = useMemo(
    () => createPathRibbonGeometry(pondBranchCurve, 0.66, 26, getFirstMeadowHeight),
    [pondBranchCurve],
  );
  const outerNorthRibbonGeometry = useMemo(
    () => createPathRibbonGeometry(outerNorthCurve, 0.62, 32, getFirstMeadowHeight),
    [outerNorthCurve],
  );
  const outerGladeRibbonGeometry = useMemo(
    () => createPathRibbonGeometry(outerGladeCurve, 0.6, 32, getFirstMeadowHeight),
    [outerGladeCurve],
  );
  // Paket B: vier unterschiedliche Sandstein-Platten (Kontur/Riss/
  // Moosrand je Seed) + vier Kies-Modelle statt je eines Extrude-/
  // Icosaeder-Modells für den ganzen Weg.
  const steppingStoneGeometries = useMemo(
    () =>
      [4.2, 9.7, 15.3, 21.9].map((seed) =>
        createFlatSlabGeometry(seed, 0.43, 0.32, 0.09, { kind: 'sandstone' }),
      ),
    [],
  );
  const pebbleGeometries = useMemo(
    () => createPebbleVariantGeometries(4, 7.4, 0.055, 1, { kind: 'granite' }),
    [],
  );

  const ribbonMaterial = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      transparent: true,
      map: earthTex.map,
      normalMap: earthTex.normalMap,
      normalScale: earthNormalScale,
      roughnessMap: earthTex.roughnessMap,
      aoMap: earthTex.aoMap,
      aoMapIntensity: 0.5,
      roughness: 1.0,
      metalness: 0.0,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
      depthWrite: false,
    });
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           attribute float aLateral;
           varying vec3 vPathWorldPos;
           varying float vPathLateral;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vPathWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
           vPathLateral = aLateral;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vPathWorldPos;
           varying float vPathLateral;
           float pNoise(vec2 p) {
             vec2 q = fract(p * vec2(123.34, 456.21));
             q += dot(q, q + 45.32);
             return fract(q.x * q.y);
           }
           vec2 pRot(vec2 p, float c, float s) {
             return vec2(p.x * c - p.y * s, p.x * s + p.y * c);
           }
           float pSmooth(vec2 p) {
             vec2 i = floor(p);
             vec2 f = fract(p);
             f = f * f * (3.0 - 2.0 * f);
             return mix(
               mix(pNoise(i), pNoise(i + vec2(1.0, 0.0)), f.x),
               mix(pNoise(i + vec2(0.0, 1.0)), pNoise(i + vec2(1.0, 1.0)), f.x),
               f.y
             );
           }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           // Paket D: rotierte Noise-Domänen und zwei Kies-Skalen,
           // damit Wegband und Terrain nicht auf demselben
           // achsenparallelen Raster liegen.
           vec2 pp = vPathWorldPos.xz;
           float grit = pSmooth(pRot(pp, 0.7648, -0.6442) * 4.37)
             * 0.65 + pSmooth(pRot(pp, 0.4384, 0.8988) * 9.13 + vec2(3.7, -1.9)) * 0.35;
           float edgeNoise = pSmooth(pRot(pp, 0.9135, 0.4067) * 2.17);
           // Ausgetretene Mitte wandert leicht und ist ungleichmäßig
           // stark (kein gleichförmiger dunkler Streifen).
           float wearCenter = (pSmooth(pRot(pp, 0.5736, -0.8192) * 0.83 + vec2(-6.2, 4.5)) - 0.5) * 0.34;
           float wearStrength = 0.55 + 0.45 * pSmooth(pRot(pp, -0.2756, 0.9613) * 1.61 + vec2(8.8, 2.4));
           float wearMask = (1.0 - smoothstep(0.0, 0.62, abs(vPathLateral - wearCenter))) * wearStrength;
           float mossEdge = smoothstep(0.55, 1.0, abs(vPathLateral))
             * smoothstep(0.42, 0.78, pSmooth(pRot(pp, 0.6691, -0.7431) * 1.31 + vec2(7.1, -3.4)));
           diffuseColor.rgb *= mix(0.86, 1.12, grit);
           // Ausgetretene Mitte: dunkler/verdichtet, Ränder bemoost.
           diffuseColor.rgb *= 1.0 - wearMask * 0.12;
           diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.52, 0.68, 0.44) * 1.32, mossEdge * 0.55);
           // Heller Kies-Saum an den Rändern + Albedo-Lift: der Weg
           // bleibt bei schwachem Licht als Linie lesbar.
           float edgeSpill = smoothstep(0.62, 0.98, abs(vPathLateral)) * (0.4 + 0.6 * edgeNoise);
           diffuseColor.rgb *= 1.0 + edgeSpill * 0.09;
           diffuseColor.rgb = diffuseColor.rgb * 1.09
             - diffuseColor.rgb * diffuseColor.rgb * 0.05;
           diffuseColor.a *= smoothstep(0.08, 0.65, diffuseColor.a + (edgeNoise - 0.5) * 0.42);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           // Verdichtete Wegmitte glänzt leicht mehr als loser Kies.
           roughnessFactor = clamp(roughnessFactor - wearMask * 0.16 + mossEdge * 0.08, 0.1, 1.0);`,
        );
    };
    mat.customProgramCacheKey = () => 'organic-path-ribbon-v3';
    return mat;
  }, [earthTex, earthNormalScale]);

  const stonePlacements = useMemo(() => {
    const items: Array<{
      x: number;
      z: number;
      rotY: number;
      sx: number;
      sz: number;
      color: THREE.Color;
    }> = [];

    const palette = [
      new THREE.Color('#d2c8b4'),
      new THREE.Color('#c7bda7'),
      new THREE.Color('#dbd2c0'),
      new THREE.Color('#bdb39d'),
    ];

    let seed = 6172;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const addAlongCurve = (curve: THREE.CatmullRomCurve3, count: number, jitter: number) => {
      const tangent = new THREE.Vector3();
      const side = new THREE.Vector3();
      const up = new THREE.Vector3(0, 1, 0);

      for (let i = 0; i < count; i++) {
        // Variable Abstände statt Metronom-Raster entlang des Wegs.
        const t = Math.min(
          0.995,
          Math.max(0.005, (i + 0.35 + (rand() - 0.5) * 0.55) / count),
        );
        const pt = curve.getPointAt(t);
        curve.getTangentAt(t, tangent);
        side.crossVectors(tangent, up).normalize();

        // Seite per Zufall (mit gelegentlichen Zweierschritten auf
        // derselben Seite) statt strikter Links-Rechts-Alternierung.
        const lateralOffset =
          (rand() > 0.42 ? 1 : -1) * (0.04 + rand() * jitter);
        const sx = 0.88 + rand() * 0.28;
        const sz = 0.88 + rand() * 0.26;
        const rotY = Math.atan2(tangent.x, tangent.z) + (rand() - 0.5) * 0.45;

        items.push({
          x: pt.x + side.x * lateralOffset,
          z: pt.z + side.z * lateralOffset,
          rotY,
          sx,
          sz,
          color:
            palette[
              Math.floor(groundHash2(pt.x, pt.z, 0x4d2f) * palette.length)
            ],
        });
      }
    };

    addAlongCurve(mainCurve, 13, 0.14);
    addAlongCurve(pondBranchCurve, 6, 0.1);
    addAlongCurve(outerNorthCurve, 10, 0.15);
    addAlongCurve(outerGladeCurve, 9, 0.14);

    return items;
  }, [mainCurve, pondBranchCurve, outerNorthCurve, outerGladeCurve]);

  const pebblePlacements = useMemo(() => {
    const items: Array<{
      x: number;
      z: number;
      scale: number;
      rotY: number;
      color: THREE.Color;
    }> = [];
    const palette = [
      new THREE.Color('#ada593'),
      new THREE.Color('#969386'),
      new THREE.Color('#7f8a6e'),
      new THREE.Color('#c2b7a0'),
    ];
    let seed = 8831;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    const tangent = new THREE.Vector3();
    const side = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);

    const scatter = (curve: THREE.CatmullRomCurve3, count: number, halfW: number) => {
      for (let i = 0; i < count; i++) {
        const t = rand();
        const pt = curve.getPointAt(t);
        curve.getTangentAt(t, tangent);
        side.crossVectors(tangent, up).normalize();
        const sgn = rand() > 0.5 ? 1 : -1;
        const dist = halfW * (0.48 + rand() * 0.56);
        items.push({
          x: pt.x + side.x * sgn * dist,
          z: pt.z + side.z * sgn * dist,
          scale: 0.65 + rand() * 0.95,
          rotY: rand() * Math.PI * 2,
          color:
            palette[
              Math.floor(
                groundHash2(pt.x + side.x, pt.z + side.z, 0x8a17) *
                  palette.length,
              )
            ],
        });
      }
    };

    scatter(mainCurve, 44, 0.72);
    scatter(pondBranchCurve, 20, 0.62);
    scatter(outerNorthCurve, 32, 0.58);
    scatter(outerGladeCurve, 32, 0.56);
    return items;
  }, [mainCurve, pondBranchCurve, outerNorthCurve, outerGladeCurve]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const normal = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const alignQuat = new THREE.Quaternion();
    const yawQuat = new THREE.Quaternion();
    const bucketCounts = steppingStoneGeometries.map(() => 0);

    stonePlacements.forEach((stone) => {
      // Variante per Positions-Hash statt idx % 4: Die Platten
      // durchliefen die vier Modelle sonst in fester Reihenfolge
      // entlang des Wegs (erkennbares ABCDABCD-Muster).
      const variant = Math.min(
        steppingStoneGeometries.length - 1,
        Math.floor(
          groundHash2(stone.x, stone.z, 0x5c31) *
            steppingStoneGeometries.length,
        ),
      );
      const mesh = stonesRefs.current[variant];
      if (!mesh) return;
      const instanceIdx = bucketCounts[variant]++;
      const y = getFirstMeadowHeight(stone.x, stone.z) + 0.008;
      getFirstMeadowNormal(stone.x, stone.z, normal);

      alignQuat.setFromUnitVectors(up, normal);
      yawQuat.setFromAxisAngle(up, stone.rotY);

      const variation = rockInstanceVariation(stone.x, stone.z, 4.2);
      dummy.position.set(stone.x, y, stone.z);
      dummy.quaternion.multiplyQuaternions(alignQuat, yawQuat);
      dummy.scale.set(
        stone.sx * (variation.mirrorX ? -1 : 1),
        1,
        stone.sz * variation.scaleJitter[2],
      );
      dummy.updateMatrix();

      mesh.setMatrixAt(instanceIdx, dummy.matrix);
      mesh.setColorAt(
        instanceIdx,
        normalizeRockInstanceTint(stone.color, new THREE.Color()),
      );
    });
    stonesRefs.current.forEach((mesh, variant) => {
      if (!mesh) return;
      mesh.count = bucketCounts[variant];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
  }, [stonePlacements, steppingStoneGeometries]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const bucketCounts = pebbleGeometries.map(() => 0);
    pebblePlacements.forEach((p) => {
      const variant = Math.min(
        pebbleGeometries.length - 1,
        Math.floor(groundHash2(p.x, p.z, 0x77a9) * pebbleGeometries.length),
      );
      const mesh = pebblesRefs.current[variant];
      if (!mesh) return;
      const instanceIdx = bucketCounts[variant]++;
      const y = getFirstMeadowHeight(p.x, p.z) + 0.01;
      // Neigung/Skalierung je Kiesel statt fester 0.06/-0.05 für alle.
      const variation = rockInstanceVariation(p.x, p.z, 7.4);
      dummy.position.set(p.x, y, p.z);
      dummy.rotation.set(variation.tiltX * 1.6, p.rotY, variation.tiltZ * 1.6);
      dummy.scale.set(
        p.scale * 1.12 * variation.scaleJitter[0] * (variation.mirrorX ? -1 : 1),
        p.scale * 0.72 * variation.scaleJitter[1],
        p.scale * 0.94 * variation.scaleJitter[2],
      );
      dummy.updateMatrix();
      mesh.setMatrixAt(instanceIdx, dummy.matrix);
      mesh.setColorAt(
        instanceIdx,
        normalizeRockInstanceTint(p.color, new THREE.Color()),
      );
    });
    pebblesRefs.current.forEach((mesh, variant) => {
      if (!mesh) return;
      mesh.count = bucketCounts[variant];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
  }, [pebblePlacements, pebbleGeometries]);

  useEffect(() => {
    return () => {
      mainRibbonGeometry.dispose();
      branchRibbonGeometry.dispose();
      outerNorthRibbonGeometry.dispose();
      outerGladeRibbonGeometry.dispose();
      steppingStoneGeometries.forEach((geo) => geo.dispose());
      pebbleGeometries.forEach((geo) => geo.dispose());
      ribbonMaterial.dispose();
    };
  }, [
    mainRibbonGeometry,
    branchRibbonGeometry,
    outerNorthRibbonGeometry,
    outerGladeRibbonGeometry,
    steppingStoneGeometries,
    pebbleGeometries,
    ribbonMaterial,
  ]);

  return (
    <StaticBatch>
      {/* Organic feathered gravel/loam path beds */}
      <mesh geometry={mainRibbonGeometry} material={ribbonMaterial} receiveShadow />
      <mesh geometry={branchRibbonGeometry} material={ribbonMaterial} receiveShadow />
      <mesh geometry={outerNorthRibbonGeometry} material={ribbonMaterial} receiveShadow />
      <mesh geometry={outerGladeRibbonGeometry} material={ribbonMaterial} receiveShadow />

      {/* Kies-Varianten am Wegrand */}
      {pebbleGeometries.map((geo, variant) => (
        <instancedMesh
          key={`path-pebble-${variant}`}
          ref={(el) => {
            pebblesRefs.current[variant] = el;
          }}
          args={[geo, undefined, pebblePlacements.length]}
          receiveShadow
        >
          <meshStandardMaterial
            vertexColors
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={stoneNormalScale}
            roughnessMap={stoneTex.roughnessMap}
            aoMap={stoneTex.aoMap}
            aoMapIntensity={0.5}
            roughness={1.0}
          />
        </instancedMesh>
      ))}

      {/* Sandstein-Trittplatten-Varianten */}
      {steppingStoneGeometries.map((geo, variant) => (
        <instancedMesh
          key={`path-slab-${variant}`}
          ref={(el) => {
            stonesRefs.current[variant] = el;
          }}
          args={[geo, undefined, stonePlacements.length]}
          castShadow
          receiveShadow
        >
          <meshStandardMaterial
            vertexColors
            map={stoneTex.map}
            normalMap={stoneTex.normalMap}
            normalScale={stoneNormalScale}
            roughnessMap={stoneTex.roughnessMap}
            aoMap={stoneTex.aoMap}
            aoMapIntensity={0.55}
            roughness={1.0}
            metalness={0.0}
          />
        </instancedMesh>
      ))}
    </StaticBatch>
  );
}
