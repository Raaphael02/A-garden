import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { getProceduralTextureSet } from '../proceduralTextures';
import {
  createFlatSlabGeometry,
  createPebbleVariantGeometries,
} from '../rockGeometries';
import { getFirstMeadowHeight, getFirstMeadowNormal } from '../terrainMath';

function createPathRibbonGeometry(
  curve: THREE.CatmullRomCurve3,
  halfWidth: number,
  segments: number,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const centerColor = new THREE.Color('#c8baa0');
  const midColor = new THREE.Color('#b6ac8f');
  const outerColor = new THREE.Color('#98a67b');
  const up = new THREE.Vector3(0, 1, 0);
  const tangent = new THREE.Vector3();
  const side = new THREE.Vector3();

  // 5 columns across width with alpha fade for feathered organic grass transitions
  const colFracs = [-1.0, -0.58, 0.0, 0.58, 1.0];
  const colAlphas = [0.0, 0.72, 0.96, 0.72, 0.0];
  const colHeights = [0.002, 0.011, 0.016, 0.011, 0.002];

  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = curve.getPointAt(t);
    curve.getTangentAt(t, tangent);
    side.crossVectors(tangent, up).normalize();
    const edgeWobble =
      1 + 0.14 * Math.sin(t * 26.0 + p.x) + 0.08 * Math.cos(t * 41.0 - p.z);

    for (let k = 0; k < 5; k++) {
      const lateral = colFracs[k] * halfWidth * (Math.abs(colFracs[k]) > 0.7 ? edgeWobble : 1.0);
      const wx = p.x + side.x * lateral;
      const wz = p.z + side.z * lateral;
      const wy = getFirstMeadowHeight(wx, wz) + colHeights[k];
      positions.push(wx, wy, wz);

      const c = k === 2 ? centerColor : k === 1 || k === 3 ? midColor : outerColor;
      colors.push(c.r, c.g, c.b, colAlphas[k]);
      uvs.push(k * 0.25, t * (curve.getLength() * 0.62));
    }
  }

  for (let i = 0; i < segments; i++) {
    const row = i * 5;
    const nextRow = (i + 1) * 5;
    for (let k = 0; k < 4; k++) {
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

export function GardenPath() {
  const stonesRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const pebblesRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  // Kies mit sandigen Fugen statt Erd-Textur: Steinchen-Relief +
  // AO in den Fugen, Vertex-Farben geben den Gras-Übergang.
  const earthTex = useMemo(() => getProceduralTextureSet('gravel', 2, 2), []);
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
    () => createPathRibbonGeometry(mainCurve, 0.78, 44),
    [mainCurve],
  );
  const branchRibbonGeometry = useMemo(
    () => createPathRibbonGeometry(pondBranchCurve, 0.66, 26),
    [pondBranchCurve],
  );
  const outerNorthRibbonGeometry = useMemo(
    () => createPathRibbonGeometry(outerNorthCurve, 0.62, 32),
    [outerNorthCurve],
  );
  const outerGladeRibbonGeometry = useMemo(
    () => createPathRibbonGeometry(outerGladeCurve, 0.6, 32),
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
      roughness: 0.96,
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
           varying vec3 vPathWorldPos;`,
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vPathWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vPathWorldPos;
           float pNoise(vec2 p) {
             return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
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
           float grit = pSmooth(vPathWorldPos.xz * 4.5);
           float edgeNoise = pSmooth(vPathWorldPos.xz * 2.2);
           diffuseColor.rgb *= mix(0.88, 1.1, grit);
           diffuseColor.a *= smoothstep(0.08, 0.65, diffuseColor.a + (edgeNoise - 0.5) * 0.42);`,
        );
    };
    mat.customProgramCacheKey = () => 'organic-path-ribbon-v1';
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
        const t = (i + 0.35) / count;
        const pt = curve.getPointAt(t);
        curve.getTangentAt(t, tangent);
        side.crossVectors(tangent, up).normalize();

        const lateralOffset = (i % 2 === 0 ? 1 : -1) * (0.08 + rand() * jitter);
        const sx = 0.88 + rand() * 0.28;
        const sz = 0.88 + rand() * 0.26;
        const rotY = Math.atan2(tangent.x, tangent.z) + (rand() - 0.5) * 0.45;

        items.push({
          x: pt.x + side.x * lateralOffset,
          z: pt.z + side.z * lateralOffset,
          rotY,
          sx,
          sz,
          color: palette[items.length % palette.length],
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
          color: palette[items.length % palette.length],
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

    stonePlacements.forEach((stone, idx) => {
      const variant = idx % steppingStoneGeometries.length;
      const mesh = stonesRefs.current[variant];
      if (!mesh) return;
      const instanceIdx = bucketCounts[variant]++;
      const y = getFirstMeadowHeight(stone.x, stone.z) + 0.008;
      getFirstMeadowNormal(stone.x, stone.z, normal);

      alignQuat.setFromUnitVectors(up, normal);
      yawQuat.setFromAxisAngle(up, stone.rotY);

      dummy.position.set(stone.x, y, stone.z);
      dummy.quaternion.multiplyQuaternions(alignQuat, yawQuat);
      dummy.scale.set(stone.sx, 1, stone.sz);
      dummy.updateMatrix();

      mesh.setMatrixAt(instanceIdx, dummy.matrix);
      mesh.setColorAt(instanceIdx, stone.color);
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
    pebblePlacements.forEach((p, idx) => {
      const variant = (idx * 3 + Math.floor(idx / 5)) % pebbleGeometries.length;
      const mesh = pebblesRefs.current[variant];
      if (!mesh) return;
      const instanceIdx = bucketCounts[variant]++;
      const y = getFirstMeadowHeight(p.x, p.z) + 0.01;
      dummy.position.set(p.x, y, p.z);
      dummy.rotation.set(0.06, p.rotY, -0.05);
      dummy.scale.set(p.scale * 1.12, p.scale * 0.72, p.scale * 0.94);
      dummy.updateMatrix();
      mesh.setMatrixAt(instanceIdx, dummy.matrix);
      mesh.setColorAt(instanceIdx, p.color);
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
    <group>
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
            roughness={0.92}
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
            roughness={0.9}
            metalness={0.0}
          />
        </instancedMesh>
      ))}
    </group>
  );
}
