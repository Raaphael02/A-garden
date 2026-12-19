import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { MEMORY_TREE_ORIGIN, MISSING_YOU_BENCH_POS } from './anchorSlots';
import { useSternenpfadStore } from './store';

interface PathAndFloraProps {
  isMobile: boolean;
}

function createSeededRng(initialSeed: number): () => number {
  let s = initialSeed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Kurvenfunktion des gewundenen Sternenpfads (von z = +7.5 vorn im
 * Hochformat bis z = -4.3 vor den Wurzeln des Erinnerungsbaums).
 */
export function getPathCenterX(z: number): number {
  const t = THREE.MathUtils.clamp((7.5 - z) / 11.8, 0, 1);
  return Math.sin(t * Math.PI * 1.65) * 1.18 - t * 0.14;
}

function createPathRibbonGeometry(
  segments = 88,
  halfWidth = 0.86,
  yOffset = 0.035,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const z = THREE.MathUtils.lerp(7.6, -4.3, t);
    const cx = getPathCenterX(z);
    const nextZ = z - 0.05;
    const dx = getPathCenterX(nextZ) - cx;
    const dz = nextZ - z;
    const tangent = new THREE.Vector2(dx, dz).normalize();
    const perpX = -tangent.y;
    const perpZ = tangent.x;

    const taper = THREE.MathUtils.lerp(1.06, 0.78, t);
    const w = halfWidth * taper;

    positions.push(cx - perpX * w, yOffset, z - perpZ * w);
    positions.push(cx + perpX * w, yOffset, z + perpZ * w);

    uvs.push(0, t);
    uvs.push(1, t);

    if (i < segments) {
      const row = i * 2;
      indices.push(row, row + 1, row + 2);
      indices.push(row + 1, row + 3, row + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

const PATH_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PATH_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    float edgeDist = abs(vUv.x - 0.5) * 2.0;
    float centerGlow = smoothstep(0.95, 0.0, edgeDist);
    float edgeBand = smoothstep(0.68, 0.90, edgeDist) * smoothstep(1.0, 0.91, edgeDist);

    // Ruhiger Sternenstrom entlang des Pfads Richtung Baum
    float shimmer = 0.5 + 0.5 * sin(vUv.y * 28.0 - uTime * 1.1 + vUv.x * 4.0);
    float edgeShimmer = 0.75 + 0.25 * sin(vUv.y * 22.0 - uTime * 1.5);

    vec3 stoneBase = vec3(0.11, 0.12, 0.28);
    vec3 starlight = vec3(0.32, 0.45, 0.88);
    vec3 edgeCyan = vec3(0.65, 1.25, 1.55); // sanft über Bloom-Schwelle an den Rändern

    vec3 col = mix(stoneBase, starlight, centerGlow * (0.28 + 0.22 * shimmer));
    col += edgeCyan * edgeBand * edgeShimmer * 0.95;

    float endFade = smoothstep(0.0, 0.08, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
    float alpha = clamp(centerGlow * 0.82 + edgeBand * 0.95, 0.0, 1.0) * endFade;
    gl_FragColor = vec4(col, alpha);
  }
`;

function injectVertexWind(
  material: THREE.MeshStandardMaterial,
  windUniform: { value: number },
  swayAmp: number,
  speed: number,
): void {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = windUniform;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWindTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float windPhase = uWindTime * ${speed.toFixed(2)};
         float instancePhase = 0.0;
         #ifdef USE_INSTANCING
           instancePhase = instanceMatrix[3][0] * 0.75 + instanceMatrix[3][2] * 0.65;
         #endif
         float heightMask = smoothstep(0.02, 0.42, max(0.0, position.y + 0.18));
         transformed.x += sin(windPhase + instancePhase) * ${swayAmp.toFixed(3)} * heightMask;
         transformed.z += cos(windPhase * 0.8 + instancePhase * 1.1) * ${(swayAmp * 0.65).toFixed(3)} * heightMask;`,
      );
  };
  material.customProgramCacheKey = () =>
    `sternenpfad-wind-${swayAmp.toFixed(3)}-${speed.toFixed(2)}`;
}

export function PathAndFlora({ isMobile }: PathAndFloraProps) {
  const mode = useSternenpfadStore((s) => s.mode);
  const enterMissingYouSpot = useSternenpfadStore((s) => s.enterMissingYouSpot);

  const windTimeUniform = useMemo(() => ({ value: 0 }), []);

  const groundResources = useMemo(() => {
    const geometry = new THREE.PlaneGeometry(58, 58, 48, 48);
    geometry.rotateX(-Math.PI / 2);
    const pos = geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i += 1) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const pathX = getPathCenterX(z);
      const distFromPath = Math.abs(x - pathX);
      const pathValley = THREE.MathUtils.smoothstep(distFromPath, 0.9, 5.4);
      const hill =
        (Math.sin(x * 0.24) * Math.cos(z * 0.2) * 0.45 +
          Math.sin(x * 0.55 + z * 0.35) * 0.16) *
        pathValley;
      const treeDist = Math.hypot(
        x - MEMORY_TREE_ORIGIN[0],
        z - MEMORY_TREE_ORIGIN[2],
      );
      const treeMound = Math.max(0, 1 - treeDist / 3.8) * 0.28;
      pos.setY(i, hill + treeMound);
    }
    geometry.computeVertexNormals();

    const material = new THREE.MeshStandardMaterial({
      color: '#16163a',
      roughness: 0.95,
      metalness: 0.04,
    });
    return { geometry, material };
  }, []);

  const pathResources = useMemo(() => {
    const ribbonGeo = createPathRibbonGeometry();
    const ribbonMat = new THREE.ShaderMaterial({
      vertexShader: PATH_VERTEX_SHADER,
      fragmentShader: PATH_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
    });

    // Trittsteine auf dem Pfad (instanziert)
    const stoneGeo = new THREE.CylinderGeometry(0.32, 0.36, 0.055, 7);
    stoneGeo.scale(1.18, 1, 0.85);
    const stoneMat = new THREE.MeshStandardMaterial({
      color: '#252654',
      emissive: '#22386e',
      emissiveIntensity: 0.28,
      roughness: 0.85,
      metalness: 0.08,
    });
    const stoneCount = 24;
    const stoneMatrices: THREE.Matrix4[] = [];
    const dummy = new THREE.Object3D();
    for (let i = 0; i < stoneCount; i += 1) {
      const t = i / (stoneCount - 1);
      const z = THREE.MathUtils.lerp(7.1, -3.6, t);
      const cx = getPathCenterX(z);
      const stagger = (i % 2 === 0 ? -1 : 1) * 0.16;
      const scale = THREE.MathUtils.lerp(1.02, 0.72, t);
      dummy.position.set(cx + stagger, 0.025, z);
      dummy.rotation.set(0, (i * 0.7) % Math.PI, 0);
      dummy.scale.set(scale, 1, scale);
      dummy.updateMatrix();
      stoneMatrices.push(dummy.matrix.clone());
    }

    return { ribbonGeo, ribbonMat, stoneGeo, stoneMat, stoneMatrices };
  }, []);

  const floraResources = useMemo(() => {
    const bushCount = isMobile ? 130 : 200;
    const bloomCount = isMobile ? 150 : 230;

    const bushGeo = new THREE.IcosahedronGeometry(0.36, 1);
    bushGeo.scale(1.15, 0.82, 1.15);
    const bushMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.88,
      metalness: 0.04,
      emissive: '#1e1948',
      emissiveIntensity: 0.3,
    });
    injectVertexWind(bushMat, windTimeUniform, 0.032, 1.25);

    const flowerGeo = new THREE.OctahedronGeometry(0.095, 0);
    flowerGeo.scale(1.15, 0.72, 1.15);
    const flowerMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#8f7cff',
      emissiveIntensity: 1.15,
      roughness: 0.35,
      toneMapped: false,
    });
    injectVertexWind(flowerMat, windTimeUniform, 0.048, 1.65);

    const rand = createSeededRng(8831);

    const bushPalette = [
      new THREE.Color('#202b5c'),
      new THREE.Color('#2b215e'),
      new THREE.Color('#1d3b66'),
      new THREE.Color('#3b235d'),
    ];

    const flowerPalette = [
      new THREE.Color(0.85, 0.72, 1.45), // Lavendel-Leuchten
      new THREE.Color(0.65, 1.28, 1.5), // Cyan-Leuchten
      new THREE.Color(1.42, 0.72, 1.18), // Magenta-Rose
      new THREE.Color(1.45, 1.15, 0.65), // Warmes Gold
    ];

    const bushData: Array<{ matrix: THREE.Matrix4; color: THREE.Color }> = [];
    const flowerData: Array<{ matrix: THREE.Matrix4; color: THREE.Color }> = [];
    const dummy = new THREE.Object3D();

    for (let i = 0; i < bushCount; i += 1) {
      const z = THREE.MathUtils.lerp(7.2, -9.2, rand());
      const pathX = getPathCenterX(z);
      const side = rand() > 0.5 ? 1 : -1;
      const offset = 1.05 + rand() * 3.8;
      const x = pathX + side * offset;
      // Bank-Bereich frei halten
      if (
        Math.hypot(x - MISSING_YOU_BENCH_POS[0], z - MISSING_YOU_BENCH_POS[2]) <
        1.15
      ) {
        continue;
      }
      const s = 0.65 + rand() * 1.15;
      dummy.position.set(x, s * 0.16, z);
      dummy.rotation.set(rand() * 0.25, rand() * Math.PI * 2, rand() * 0.25);
      dummy.scale.set(s, s * (0.75 + rand() * 0.45), s);
      dummy.updateMatrix();
      bushData.push({
        matrix: dummy.matrix.clone(),
        color: bushPalette[Math.floor(rand() * bushPalette.length)],
      });
    }

    for (let i = 0; i < bloomCount; i += 1) {
      const z = THREE.MathUtils.lerp(7.0, -7.2, rand());
      const pathX = getPathCenterX(z);
      const side = rand() > 0.5 ? 1 : -1;
      const offset = 0.92 + rand() * 2.85;
      const x = pathX + side * offset;
      if (
        Math.hypot(x - MISSING_YOU_BENCH_POS[0], z - MISSING_YOU_BENCH_POS[2]) <
        0.95
      ) {
        continue;
      }
      const s = 0.72 + rand() * 0.95;
      dummy.position.set(x, 0.24 + rand() * 0.36, z);
      dummy.rotation.set(rand() * 0.5, rand() * Math.PI * 2, rand() * 0.5);
      dummy.scale.setScalar(s);
      dummy.updateMatrix();
      flowerData.push({
        matrix: dummy.matrix.clone(),
        color: flowerPalette[Math.floor(rand() * flowerPalette.length)],
      });
    }

    return {
      bushGeo,
      bushMat,
      flowerGeo,
      flowerMat,
      bushData,
      flowerData,
    };
  }, [isMobile, windTimeUniform]);

  // Sanft aufsteigende Lichtpunkte über dem „Wenn du mich vermisst“-Spot
  const moteResources = useMemo(() => {
    const count = isMobile ? 20 : 32;
    const positions = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    for (let i = 0; i < count; i += 1) {
      const angle = (i / count) * Math.PI * 2;
      const r = 0.25 + (i % 5) * 0.14;
      positions[i * 3] = Math.cos(angle) * r;
      positions[i * 3 + 1] = 0.25 + (i % 7) * 0.22;
      positions[i * 3 + 2] = Math.sin(angle) * r;
      phases[i] = (i / count) * Math.PI * 2;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.PointsMaterial({
      color: new THREE.Color(1.85, 1.48, 0.85),
      size: 0.085,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return { geometry, material, phases, count };
  }, [isMobile]);

  const stoneInstRef = useRef<THREE.InstancedMesh>(null);
  const bushInstRef = useRef<THREE.InstancedMesh>(null);
  const flowerInstRef = useRef<THREE.InstancedMesh>(null);
  const motesRef = useRef<THREE.Points>(null);
  const windUniformRef = useRef(windTimeUniform);
  const ribbonMatRef = useRef(pathResources.ribbonMat);
  const moteGeoRef = useRef(moteResources.geometry);

  useEffect(() => {
    windUniformRef.current = windTimeUniform;
    ribbonMatRef.current = pathResources.ribbonMat;
    moteGeoRef.current = moteResources.geometry;
  }, [windTimeUniform, pathResources.ribbonMat, moteResources.geometry]);

  useEffect(() => {
    if (stoneInstRef.current) {
      pathResources.stoneMatrices.forEach((m, idx) => {
        stoneInstRef.current!.setMatrixAt(idx, m);
      });
      stoneInstRef.current.instanceMatrix.needsUpdate = true;
    }
    if (bushInstRef.current) {
      floraResources.bushData.forEach((item, idx) => {
        bushInstRef.current!.setMatrixAt(idx, item.matrix);
        bushInstRef.current!.setColorAt(idx, item.color);
      });
      bushInstRef.current.instanceMatrix.needsUpdate = true;
      if (bushInstRef.current.instanceColor) {
        bushInstRef.current.instanceColor.needsUpdate = true;
      }
    }
    if (flowerInstRef.current) {
      floraResources.flowerData.forEach((item, idx) => {
        flowerInstRef.current!.setMatrixAt(idx, item.matrix);
        flowerInstRef.current!.setColorAt(idx, item.color);
      });
      flowerInstRef.current.instanceMatrix.needsUpdate = true;
      if (flowerInstRef.current.instanceColor) {
        flowerInstRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, [pathResources, floraResources]);

  useEffect(() => {
    return () => {
      groundResources.geometry.dispose();
      groundResources.material.dispose();
      pathResources.ribbonGeo.dispose();
      pathResources.ribbonMat.dispose();
      pathResources.stoneGeo.dispose();
      pathResources.stoneMat.dispose();
      floraResources.bushGeo.dispose();
      floraResources.bushMat.dispose();
      floraResources.flowerGeo.dispose();
      floraResources.flowerMat.dispose();
      moteResources.geometry.dispose();
      moteResources.material.dispose();
    };
  }, [groundResources, pathResources, floraResources, moteResources]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    windUniformRef.current.value = t;
    ribbonMatRef.current.uniforms.uTime.value = t;

    if (motesRef.current) {
      const posAttr = moteGeoRef.current.attributes
        .position as THREE.BufferAttribute;
      const speed = mode === 'missing-you' ? 0.34 : 0.2;
      for (let i = 0; i < moteResources.count; i += 1) {
        const phase = moteResources.phases[i];
        const cycle = ((t * speed + phase / (Math.PI * 2)) % 1 + 1) % 1;
        const r = 0.22 + (i % 5) * 0.14;
        posAttr.setXYZ(
          i,
          Math.cos(phase + t * 0.28) * r,
          0.18 + cycle * 1.9,
          Math.sin(phase + t * 0.24) * r,
        );
      }
      posAttr.needsUpdate = true;
    }
  });

  const handleBenchTap = (event: ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    enterMissingYouSpot();
  };

  return (
    <group>
      <mesh
        geometry={groundResources.geometry}
        material={groundResources.material}
        receiveShadow
      />

      <mesh
        geometry={pathResources.ribbonGeo}
        material={pathResources.ribbonMat}
      />

      <instancedMesh
        ref={stoneInstRef}
        args={[
          pathResources.stoneGeo,
          pathResources.stoneMat,
          pathResources.stoneMatrices.length,
        ]}
      />

      <instancedMesh
        ref={bushInstRef}
        args={[
          floraResources.bushGeo,
          floraResources.bushMat,
          floraResources.bushData.length,
        ]}
      />

      <instancedMesh
        ref={flowerInstRef}
        args={[
          floraResources.flowerGeo,
          floraResources.flowerMat,
          floraResources.flowerData.length,
        ]}
      />

      {/* „Wenn du mich vermisst“-Ruhepunkt (Bank + Laterne + aufsteigende Lichtpunkte) */}
      <group
        position={MISSING_YOU_BENCH_POS}
        rotation={[0, -0.58, 0]}
        onClick={handleBenchTap}
      >
        {/* Sanfter steinerner Sockel */}
        <mesh position={[0, 0.04, 0]}>
          <cylinderGeometry args={[0.92, 0.98, 0.08, 20]} />
          <meshStandardMaterial color="#1f214a" roughness={0.9} />
        </mesh>

        {/* Bank-Sitzfläche & Füße */}
        <mesh position={[0, 0.34, 0]}>
          <boxGeometry args={[1.08, 0.09, 0.42]} />
          <meshStandardMaterial color="#3c2f59" roughness={0.78} />
        </mesh>
        <mesh position={[0, 0.58, -0.17]} rotation={[-0.12, 0, 0]}>
          <boxGeometry args={[1.08, 0.28, 0.07]} />
          <meshStandardMaterial color="#423462" roughness={0.78} />
        </mesh>
        <mesh position={[-0.42, 0.18, 0]}>
          <boxGeometry args={[0.1, 0.26, 0.34]} />
          <meshStandardMaterial color="#272952" roughness={0.85} />
        </mesh>
        <mesh position={[0.42, 0.18, 0]}>
          <boxGeometry args={[0.1, 0.26, 0.34]} />
          <meshStandardMaterial color="#272952" roughness={0.85} />
        </mesh>

        {/* Kleine Ruhe-Laterne neben der Bank */}
        <mesh position={[-0.64, 0.36, 0.14]}>
          <cylinderGeometry args={[0.025, 0.03, 0.64, 8]} />
          <meshStandardMaterial color="#2a2d57" roughness={0.7} />
        </mesh>
        <mesh position={[-0.64, 0.72, 0.14]}>
          <octahedronGeometry args={[0.095, 1]} />
          <meshBasicMaterial
            color={
              mode === 'missing-you'
                ? [2.2, 1.75, 0.95]
                : [1.55, 1.25, 0.72]
            }
            toneMapped={false}
          />
        </mesh>
        <pointLight
          position={[-0.64, 0.74, 0.14]}
          color="#ffd79a"
          intensity={mode === 'missing-you' ? 1.45 : 0.85}
          distance={4.2}
          decay={2}
        />

        {/* Aufsteigende Lichtpunkte */}
        <points
          ref={motesRef}
          geometry={moteResources.geometry}
          material={moteResources.material}
        />

        {/* Großzügiges unsichtbares Touch-Ziel für Smartphone */}
        <mesh position={[0, 0.45, 0]}>
          <boxGeometry args={[1.4, 1.0, 0.95]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      </group>
    </group>
  );
}
