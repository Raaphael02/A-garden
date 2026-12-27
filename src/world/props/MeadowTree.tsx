import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  getGraphicsCapabilities,
  resolveGraphicsQualityProfile,
} from '../../core/graphics';
import {
  createCrownLeafSprayShellGeometry,
  createLeafShellGeometry,
  createMossCushionGeometry,
  createOrganicFoliageLobeGeometry,
  createTaperedBranchGeometry,
  smoothVertexNormals,
  type CrownLobeSpec,
} from '../organicGeometries';
import {
  createFoliageDepthMaterial,
  refreshSharedFoliageUniforms,
} from '../foliageMaterial';
import { getBotanicalLeafSprayTextureSet } from '../proceduralTextures';
import {
  createBarkMaterial,
  createCanopyMaterial,
  createLeafBladeMaterial,
  createLeafSprayMaterial,
  createMossMaterial,
} from '../vegetationMaterials';
import { getFirstMeadowHeight } from '../terrainMath';
import { useGameStore } from '../../state/useGameStore';
import { getAtmosphereElapsedSec } from '../atmosphereCatalog';
import { resolveWindForStoreState } from '../windSystem';
import { plantSwayFromWind, sampleWindField } from '../../ecosystem/windField';
import { MEADOW_HERO_TREE_POS } from './firstMeadowPropLayout';

const TREE_X = MEADOW_HERO_TREE_POS.x;
const TREE_Z = MEADOW_HERO_TREE_POS.z;

/**
 * Kronen-Layout des Heldenbaums mit Tiefenstaffelung: dunkler Kern,
 * tragende Haupt-Cluster, helle Außen-Cluster. Die Blatt-Hülle nutzt
 * dasselbe Layout, Einzelblätter sitzen also auf den Clustern.
 */
const HERO_LOBES: CrownLobeSpec[] = [
  { pos: [0.0, 4.24, 0.0], scale: [1.22, 0.94, 1.18], depth: 0.08, tint: 0.2 },
  { pos: [0.3, 4.58, -0.3], scale: [0.96, 0.78, 0.92], depth: 0.34, tint: 0.7 },
  { pos: [-1.04, 3.88, 0.52], scale: [0.95, 0.8, 0.92], depth: 0.58, tint: 0.45 },
  { pos: [1.24, 3.9, 0.62], scale: [1.06, 0.84, 1.0], depth: 0.64, tint: 0.85 },
  { pos: [0.25, 3.95, -1.04], scale: [1.08, 0.86, 0.96], depth: 0.54, tint: 0.1 },
  { pos: [-0.88, 3.7, -0.68], scale: [0.84, 0.72, 0.82], depth: 0.6, tint: 0.6 },
  { pos: [1.08, 3.58, -0.55], scale: [0.92, 0.72, 0.86], depth: 0.68, tint: 0.3 },
  { pos: [0.12, 4.98, 0.12], scale: [0.98, 0.78, 0.94], depth: 0.86, tint: 0.55 },
  { pos: [-0.64, 4.62, 0.45], scale: [0.8, 0.68, 0.78], depth: 0.92, tint: 0.9 },
  { pos: [0.9, 4.48, 0.42], scale: [0.82, 0.7, 0.8], depth: 0.95, tint: 0.4 },
  { pos: [-1.48, 3.45, 0.15], scale: [0.7, 0.58, 0.68], depth: 1, tint: 0.75 },
  { pos: [1.7, 3.42, 0.18], scale: [0.76, 0.62, 0.74], depth: 1, tint: 0.15 },
  { pos: [-0.35, 3.35, 0.96], scale: [0.72, 0.56, 0.7], depth: 0.92, tint: 0.5 },
  { pos: [0.55, 3.3, -1.16], scale: [0.74, 0.58, 0.72], depth: 0.9, tint: 0.65 },
];

/** Cluster-Farben: innen sattgrün, außen leuchtend frühlingsgrün aufgehellt. */
const LOBE_COLORS = HERO_LOBES.map((lobe) => {
  const inner = new THREE.Color('#5b9448');
  const outer = new THREE.Color('#95ca6e');
  return inner.lerp(outer, lobe.depth);
});

/**
 * Stamm, Äste, Zweige und Wurzeln als eine gemergte Geometrie
 * (1 Draw Call statt bisher 11): verjüngt, mit Rindenrippen,
 * Wurzelanläufen und Nordseiten-Moos über Vertexfarben.
 */
function createHeroTrunkGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [
    createTaperedBranchGeometry(
      [
        [0, -0.08, 0],
        [0.06, 0.9, 0.04],
        [-0.05, 1.95, 0.08],
        [0.03, 2.85, 0.03],
        [0.0, 3.6, 0.0],
      ],
      0.35,
      0.12,
      {
        tubularSegments: 22,
        radialSegments: 14,
        rootFlare: 0.5,
        ridgeAmplitude: 0.055,
        ridgeCount: 9,
        seed: 3.1,
        mossAmount: 0.85,
      },
    ),
  ];

  const boughs: Array<{
    points: Array<[number, number, number]>;
    radius: number;
  }> = [
    { points: [[0, 2.3, 0.04], [-0.5, 2.88, 0.27], [-1.0, 3.55, 0.48]], radius: 0.13 },
    { points: [[0.02, 2.45, 0.04], [0.64, 3.02, 0.35], [1.26, 3.62, 0.57]], radius: 0.13 },
    { points: [[0, 2.65, 0.02], [0.15, 3.22, -0.54], [0.26, 3.72, -0.98]], radius: 0.11 },
    { points: [[-0.02, 2.2, 0.02], [-0.5, 2.78, -0.46], [-0.9, 3.38, -0.74]], radius: 0.1 },
    { points: [[0.03, 2.75, 0.05], [-0.3, 3.3, 0.62], [-0.45, 3.8, 1.0]], radius: 0.09 },
    { points: [[0.02, 2.55, -0.02], [0.72, 3.05, -0.5], [1.25, 3.4, -0.85]], radius: 0.095 },
  ];
  boughs.forEach((bough, idx) => {
    parts.push(
      createTaperedBranchGeometry(bough.points, bough.radius, 0.04, {
        tubularSegments: 12,
        radialSegments: 9,
        ridgeAmplitude: 0.045,
        seed: 5 + idx * 1.4,
        mossAmount: 0.3,
      }),
    );
    // Zweige zweiter Ordnung von Astmitte und -spitze in die Krone
    const mid = bough.points[1];
    const tip = bough.points[2];
    const twigDirs: Array<[number, number, number]> = [
      [mid[0] * 0.55, 0.62, mid[2] * 0.55 + 0.3],
      [tip[0] * 0.3, 0.58, tip[2] * 0.3 - 0.34],
    ];
    twigDirs.forEach((dir, tw) => {
      const from = tw === 0 ? mid : tip;
      parts.push(
        createTaperedBranchGeometry(
          [
            from,
            [from[0] + dir[0] * 0.55, from[1] + dir[1] * 0.55, from[2] + dir[2] * 0.55],
            [from[0] + dir[0], from[1] + dir[1], from[2] + dir[2]],
          ],
          0.045,
          0.013,
          {
            tubularSegments: 7,
            radialSegments: 6,
            ridgeAmplitude: 0.03,
            seed: 9 + idx * 2 + tw,
          },
        ),
      );
    });
  });

  // Wurzelanläufe ungleicher Länge
  const rootAngles = [0.35, 1.45, 2.65, 3.9, 5.0, 5.85];
  const rootReaches = [0.95, 0.78, 1.05, 0.84, 0.98, 0.72];
  rootAngles.forEach((ang, idx) => {
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);
    const reach = rootReaches[idx];
    parts.push(
      createTaperedBranchGeometry(
        [
          [cos * 0.2, 0.58, sin * 0.2],
          [cos * reach * 0.5, 0.17, sin * reach * 0.5],
          [cos * reach * 0.82, 0.03, sin * reach * 0.82],
          [cos * reach, -0.06, sin * reach],
        ],
        0.115,
        0.024,
        {
          tubularSegments: 10,
          radialSegments: 8,
          ridgeAmplitude: 0.05,
          seed: 13 + idx * 0.9,
          mossAmount: 0.95,
        },
      ),
    );
  });

  const normalized = parts.map((part) =>
    part.index ? part.toNonIndexed() : part,
  );
  const merged = mergeGeometries(normalized, false);
  parts.forEach((part) => part.dispose());
  normalized.forEach((part) => part.dispose());
  smoothVertexNormals(merged);
  merged.computeBoundingSphere();
  return merged;
}

/** Moos-Kissen am Nordfuß (lokal -Z) zwischen den Wurzeln. */
function createHeroMossGeometry(): THREE.BufferGeometry {
  const spots: Array<[number, number, number, number]> = [
    [-0.42, -0.55, 1.15, 0.4],
    [0.3, -0.68, 0.95, 2.1],
    [0.05, -0.95, 1.3, 4.0],
    [-0.72, -0.28, 0.8, 5.3],
  ];
  const parts = spots.map(([x, z, scale, rotY], idx) => {
    const cushion = createMossCushionGeometry(21 + idx * 3);
    cushion.scale(scale, scale, scale * 0.9);
    cushion.rotateY(rotY);
    cushion.translate(x, 0.01, z);
    return cushion;
  });
  const merged = mergeGeometries(parts, false);
  parts.forEach((part) => part.dispose());
  merged.computeBoundingSphere();
  return merged;
}

export function MeadowTree() {
  const canopyGroupRef = useRef<THREE.Group>(null);
  const lobeMeshRefs = useRef<Array<THREE.InstancedMesh | null>>([]);
  const treeY = useMemo(() => getFirstMeadowHeight(TREE_X, TREE_Z) - 0.08, []);

  const capabilities = useMemo(() => getGraphicsCapabilities(), []);
  const highQuality = useGameStore((state) => state.highQuality);
  const qualityProfile = resolveGraphicsQualityProfile(
    capabilities,
    highQuality,
  );
  const tier = qualityProfile.tier;

  // Weltmaß-UVs der Geometrien + repeat 1×1 (vegetationMaterials):
  // vorher repeat 2×4/2×2 auf achsenverkehrten Tube-UVs.
  const barkMaterial = useMemo(
    () => createBarkMaterial({ species: 'oak', areaId: 'first-meadow' }),
    [],
  );
  const mossMaterial = useMemo(
    () => createMossMaterial({ areaId: 'first-meadow' }),
    [],
  );

  const trunkGeo = useMemo(() => createHeroTrunkGeometry(), []);
  const mossGeo = useMemo(() => createHeroMossGeometry(), []);
  // Zwei Cluster-Formvarianten, abwechselnd instanziert
  const lobeGeos = useMemo(
    () => [
      createOrganicFoliageLobeGeometry(
        0.4,
        1,
        tier === 'high' ? 3 : tier === 'medium' ? 2 : 1,
      ),
      createOrganicFoliageLobeGeometry(
        2.7,
        1,
        tier === 'high' ? 3 : tier === 'medium' ? 2 : 1,
      ),
    ],
    [tier],
  );
  const leafShellGeo = useMemo(
    () =>
      createLeafShellGeometry(
        HERO_LOBES,
        7.3,
        tier === 'high' ? 300 : tier === 'medium' ? 170 : 48,
        0.21,
      ),
    [tier],
  );
  const sprayShellGeo = useMemo(
    () =>
      createCrownLeafSprayShellGeometry(
        HERO_LOBES,
        7.3,
        tier === 'high' ? 88 : tier === 'medium' ? 54 : 18,
        0.74,
      ),
    [tier],
  );

  const lobeMaterial = useMemo(
    () =>
      createCanopyMaterial({
        // Instanzfarben tragen die Art-/Clusterfarbe, Material bleibt weiß
        color: '#ffffff',
        areaId: 'first-meadow',
        shader: {
          windAmplitude: 0.035,
          windHeightMin: 3.1,
          windHeightMax: 5.2,
          flutterAmplitude: 0.008,
          translucency: 0.42,
        },
      }),
    [],
  );

  const leafMaterial = useMemo(
    () =>
      createLeafBladeMaterial({
        areaId: 'first-meadow',
        color: '#82bc60',
        shader: {
          windAmplitude: 0.05,
          windHeightMin: 3.0,
          windHeightMax: 5.2,
          flutterAmplitude: 0.014,
          translucency: 0.56,
        },
      }),
    [],
  );

  const sprayMaterial = useMemo(
    () =>
      createLeafSprayMaterial({
        areaId: 'first-meadow',
        species: 'oak',
        color: '#88c066',
        shader: {
          windAmplitude: 0.048,
          windHeightMin: 3.0,
          windHeightMax: 5.2,
          flutterAmplitude: 0.015,
          translucency: 0.62,
        },
      }),
    [],
  );
  const sprayDepthMaterial = useMemo(
    () =>
      createFoliageDepthMaterial(
        typeof document !== 'undefined'
          ? getBotanicalLeafSprayTextureSet('oak').map
          : null,
        0.42,
        {
          windAmplitude: 0.048,
          windHeightMin: 3.0,
          windHeightMax: 5.2,
          flutterAmplitude: 0.015,
        },
      ),
    [],
  );

  // Cluster-Instanzen setzen (Position, ungleichmäßige Skalierung,
  // Rotation und Farbe je Cluster – keine identischen Wiederholungen)
  useEffect(() => {
    const dummy = new THREE.Object3D();
    lobeMeshRefs.current.forEach((mesh, variant) => {
      if (!mesh) return;
      let instanceIdx = 0;
      HERO_LOBES.forEach((lobe, idx) => {
        if (idx % 2 !== variant) return;
        dummy.position.set(lobe.pos[0], lobe.pos[1], lobe.pos[2]);
        dummy.rotation.set(
          lobe.tint * 0.5,
          lobe.tint * Math.PI * 2,
          lobe.tint * 0.35,
        );
        dummy.scale.set(lobe.scale[0], lobe.scale[1], lobe.scale[2]);
        dummy.updateMatrix();
        mesh.setMatrixAt(instanceIdx, dummy.matrix);
        mesh.setColorAt(instanceIdx, LOBE_COLORS[idx]);
        instanceIdx++;
      });
      mesh.count = instanceIdx;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
  }, [lobeGeos]);

  useEffect(() => {
    return () => {
      trunkGeo.dispose();
      mossGeo.dispose();
    };
  }, [trunkGeo, mossGeo]);

  useEffect(() => {
    return () => {
      lobeGeos.forEach((geo) => geo.dispose());
      leafShellGeo.dispose();
      sprayShellGeo.dispose();
    };
  }, [lobeGeos, leafShellGeo, sprayShellGeo]);

  useEffect(() => {
    return () => {
      lobeMaterial.dispose();
      leafMaterial.dispose();
      sprayMaterial.dispose();
      sprayDepthMaterial.dispose();
      barkMaterial.dispose();
      mossMaterial.dispose();
    };
  }, [
    lobeMaterial,
    leafMaterial,
    sprayMaterial,
    sprayDepthMaterial,
    barkMaterial,
    mossMaterial,
  ]);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const state = useGameStore.getState();
    refreshSharedFoliageUniforms(state, t);
    // Räumliches Windfeld: Böen erreichen den Baum ortsabhängig,
    // die Krone neigt sich träge, Blätter flattern im Shader.
    const wind = resolveWindForStoreState(state, getAtmosphereElapsedSec());
    const localWind = sampleWindField(wind, TREE_X, TREE_Z, t);
    const sway = plantSwayFromWind(localWind, t, 0.32, 1.6);
    if (canopyGroupRef.current) {
      canopyGroupRef.current.rotation.z = sway.tiltZ * 0.55;
      canopyGroupRef.current.rotation.x = sway.tiltX * 0.55;
      canopyGroupRef.current.rotation.y = sway.twistY * 0.4;
    }
  });

  const focusCameraOnPoint = useGameStore((state) => state.focusCameraOnPoint);

  useEffect(() => {
    return () => {
      document.body.style.cursor = 'auto';
    };
  }, []);

  const handleTreeClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();
    focusCameraOnPoint([TREE_X, treeY + 2.1, TREE_Z], [4.6, 2.1, 5.4]);
  };

  return (
    <group
      position={[TREE_X, treeY, TREE_Z]}
      onClick={handleTreeClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Stamm, Äste, Zweige, Wurzeln – eine Geometrie, Rinden-PBR,
          Vertexfarben für Fuß-AO und Nordseiten-Moos */}
      <mesh geometry={trunkGeo} material={barkMaterial} castShadow receiveShadow />

      {/* Moos-Kissen am Nordfuß */}
      <mesh geometry={mossGeo} material={mossMaterial} receiveShadow />

      {/* Krone: instanzierte Cluster mit Tiefenstaffelung plus
          Einzelblatt-Hülle, Wind/Gegenlicht im Shader */}
      <group ref={canopyGroupRef}>
        {lobeGeos.map((geo, variant) => (
          <instancedMesh
            key={variant}
            ref={(el) => {
              lobeMeshRefs.current[variant] = el;
            }}
            args={[geo, lobeMaterial, HERO_LOBES.length]}
            castShadow
            receiveShadow
          />
        ))}
        <mesh geometry={leafShellGeo} material={leafMaterial} receiveShadow />
        <mesh
          geometry={sprayShellGeo}
          material={sprayMaterial}
          customDepthMaterial={sprayDepthMaterial}
          castShadow
          receiveShadow
        />
      </group>
    </group>
  );
}
