/* eslint-disable react-hooks/immutability -- R3F scene component: materials are created once (useMemo) and mutated imperatively in useFrame. */
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../state/useGameStore';
import type { AreaId } from '../storage/saveSchema';
import {
  createAtmosphereFrameState,
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
  resolveAtmosphereFrame,
} from './atmosphereCatalog';
import { getAreaHeight } from './terrainMath';
import { isLowEndTier } from './buildingMaterials';
import { microHash } from './microMotion';
import {
  buildSpiderwebDewPoints,
  buildSpiderwebSegments,
  getSpiderwebPlacementsForArea,
  resolveSpiderwebPlacement,
} from './spiderwebPlacements';
import {
  createMeadowMushroomCapGeometry,
  createMeadowMushroomStemGeometry,
} from './organicGeometries';
import {
  createMushroomCapMaterial,
  createMushroomStemMaterial,
} from './vegetationMaterials';

/**
 * Dezente Magie- und Naturdetails:
 * - Spinnweben nur an explizit verankerten, wenig genutzten Stellen
 *   (Gebäudeecken, Balkenwinkel, Astgabeln – siehe
 *   spiderwebPlacements.ts; keine Zufallsstreuung, höchstens zwei
 *   Netze pro Area). Tautropfen nur an natürlich feuchten Standorten
 *   und morgens/nach Regen sichtbar.
 * - Biolumineszierende Pilzgruppen, die erst in der Dämmerung/Nacht
 *   sanft aufleuchten – kein Partikel-Feuerwerk, nur ein ruhiges Glimmen.
 * Pilze bleiben in Innenräumen (Gewächshaus/Baumhaus-Deck) außen vor;
 * die verankerten Netze dort (Gewächshaus-Säule, unter dem Deck)
 * sind dagegen standortgerecht.
 */

const INDOOR_AREAS: ReadonlySet<AreaId> = new Set(['greenhouse', 'treehouse']);

interface DetailSpot {
  x: number;
  z: number;
  yaw: number;
  scale: number;
}

function scatterSpots(areaId: AreaId, count: number, seedBase: number): DetailSpot[] {
  const spots: DetailSpot[] = [];
  const areaSeed = areaId.length * 131 + areaId.charCodeAt(0) * 17;
  for (let i = 0; i < count; i++) {
    const angle = microHash(areaSeed + seedBase, i * 3) * Math.PI * 2;
    const radius = 5.5 + microHash(areaSeed + seedBase, i * 3 + 1) * 9;
    spots.push({
      x: Math.cos(angle) * radius,
      z: Math.sin(angle) * radius,
      yaw: microHash(areaSeed + seedBase, i * 3 + 2) * Math.PI * 2,
      scale: 0.8 + microHash(areaSeed + seedBase, i * 5 + 1) * 0.5,
    });
  }
  return spots;
}

function Spiderwebs({ areaId }: { areaId: AreaId }) {
  const webMaterial = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        // Kein Reinweiß: Linien sind unbeleuchtet und würden sonst
        // nachts/im Gegenlicht wie Leuchtfäden wirken.
        color: '#dfe9ea',
        transparent: true,
        opacity: 0.22,
        depthWrite: false,
      }),
    [],
  );
  const dewMaterial = useMemo(
    () =>
      new THREE.PointsMaterial({
        color: '#eaf4f6',
        size: 0.013,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    [],
  );
  const frame = useMemo(() => createAtmosphereFrameState(), []);
  const webs = useMemo(
    () =>
      getSpiderwebPlacementsForArea(areaId).map((placement) => {
        const resolved = resolveSpiderwebPlacement(placement, getAreaHeight);
        const positions: number[] = [];
        for (const [a, b] of buildSpiderwebSegments(resolved)) {
          positions.push(a.x, a.y, a.z, b.x, b.y, b.z);
        }
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
          'position',
          new THREE.Float32BufferAttribute(positions, 3),
        );
        const dewPoints = buildSpiderwebDewPoints(resolved);
        let dewGeometry: THREE.BufferGeometry | null = null;
        if (dewPoints.length > 0) {
          dewGeometry = new THREE.BufferGeometry();
          dewGeometry.setAttribute(
            'position',
            new THREE.Float32BufferAttribute(
              dewPoints.flatMap((point) => [point.x, point.y, point.z]),
              3,
            ),
          );
        }
        return { id: placement.id, geometry, dewGeometry };
      }),
    [areaId],
  );

  useEffect(() => {
    return () => {
      for (const web of webs) {
        web.geometry.dispose();
        web.dewGeometry?.dispose();
      }
    };
  }, [webs]);

  useEffect(() => {
    return () => {
      webMaterial.dispose();
      dewMaterial.dispose();
    };
  }, [webMaterial, dewMaterial]);

  const lastUpdateRef = useRef(-1);
  useFrame(() => {
    // Low: 10 Hz reichen (Opacity/Tau ändern sich über Minuten);
    // High wie bisher jeden Frame.
    const elapsed = getAtmosphereElapsedSec();
    if (isLowEndTier() && elapsed - lastUpdateRef.current < 0.1) return;
    lastUpdateRef.current = elapsed;
    const state = useGameStore.getState();
    const modes = getEffectiveAtmosphereModes(state, elapsed);
    resolveAtmosphereFrame(
      modes.rawTimeOfDay,
      modes.rawWeatherMode,
      elapsed,
      frame,
      areaId,
    );
    // Sichtbarkeit folgt dem Licht: morgens (Tau + Gegenlicht) am
    // deutlichsten, mittags dezent, nachts fast unsichtbar statt
    // selbstleuchtend. Regen erhöht kurz die Tau-Sichtbarkeit.
    const baseOpacity =
      modes.resolvedTimeOfDay === 'morning'
        ? 0.32
        : modes.resolvedTimeOfDay === 'day'
          ? 0.19
          : modes.resolvedTimeOfDay === 'golden'
            ? 0.25
            : 0.11;
    webMaterial.opacity = Math.min(
      0.36,
      baseOpacity + frame.rainFactor * 0.05,
    );
    const dew =
      modes.resolvedTimeOfDay === 'morning'
        ? 0.8
        : frame.rainFactor * 0.55;
    dewMaterial.opacity = dew * 0.75;
  });

  return (
    <group>
      {webs.map(({ id, geometry, dewGeometry }) => (
        <group key={id}>
          <lineSegments geometry={geometry} material={webMaterial} />
          {dewGeometry && (
            <points geometry={dewGeometry} material={dewMaterial} />
          )}
        </group>
      ))}
    </group>
  );
}

function GlowMushrooms({ areaId }: { areaId: AreaId }) {
  // Echtes Pilzmodell (Stiel mit Ring/Lamellen, gewellter Hut mit
  // Flocken) + PBR statt Zylinder+Kugel mit flacher Farbe. Das
  // Leuchten bleibt atmosphären-gesteuert und dezent gedeckelt.
  const capMaterial = useMemo(() => {
    const mat = createMushroomCapMaterial({
      color: '#7fb8a4',
      areaId,
      glow: 0,
    });
    mat.emissive.set('#3fd9b0');
    return mat;
  }, [areaId]);
  const stemMaterial = useMemo(() => createMushroomStemMaterial(), []);
  const stemGeo = useMemo(() => createMeadowMushroomStemGeometry(4.2), []);
  const capGeo = useMemo(() => createMeadowMushroomCapGeometry(4.2), []);
  useEffect(() => {
    return () => {
      capMaterial.dispose();
      stemMaterial.dispose();
      stemGeo.dispose();
      capGeo.dispose();
    };
  }, [capMaterial, stemMaterial, stemGeo, capGeo]);
  const frame = useMemo(() => createAtmosphereFrameState(), []);
  const clusters = useMemo(() => {
    const spots = scatterSpots(areaId, 7, 97);
    return spots.map((spot, clusterIndex) => {
      const mushrooms = Array.from({ length: 5 }, (_, i) => {
        const angle = microHash(clusterIndex * 13 + 3, i * 2) * Math.PI * 2;
        const dist = microHash(clusterIndex * 13 + 3, i * 2 + 1) * 0.42;
        const x = spot.x + Math.cos(angle) * dist;
        const z = spot.z + Math.sin(angle) * dist;
        return {
          x,
          z,
          y: getAreaHeight(areaId, x, z),
          scale: (0.6 + microHash(clusterIndex * 13 + 3, i * 3) * 0.9) * spot.scale,
          tilt: (microHash(clusterIndex * 13 + 3, i * 3 + 1) - 0.5) * 0.35,
        };
      });
      return mushrooms;
    });
  }, [areaId]);

  const lastUpdateRef = useRef(-1);
  useFrame(({ clock }) => {
    // Low: 10 Hz (Puls-Periode ~9 s, Firefly-Faktor langsam).
    const elapsed = getAtmosphereElapsedSec();
    if (isLowEndTier() && elapsed - lastUpdateRef.current < 0.1) return;
    lastUpdateRef.current = elapsed;
    const state = useGameStore.getState();
    const modes = getEffectiveAtmosphereModes(state, elapsed);
    resolveAtmosphereFrame(
      modes.rawTimeOfDay,
      modes.rawWeatherMode,
      elapsed,
      frame,
      areaId,
    );
    // Sanftes Pulsieren, nur wenn es dunkel genug ist.
    const pulse = 0.85 + Math.sin(clock.elapsedTime * 0.7) * 0.15;
    capMaterial.emissiveIntensity = Math.min(0.55, frame.fireflyFactor * 0.55 * pulse);
  });

  // 35 Pilze × 2 Meshes waren 70 Draw-Calls für dieselbe Geometrie;
  // als InstancedMesh bleiben es 2 — das geteilte Hut-Material
  // pulsiert weiter per useFrame.
  const mushrooms = useMemo(() => clusters.flat(), [clusters]);
  const stemMeshRef = useRef<THREE.InstancedMesh>(null);
  const capMeshRef = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const matrix = new THREE.Matrix4();
    const quaternion = new THREE.Quaternion();
    const euler = new THREE.Euler();
    mushrooms.forEach((m, i) => {
      euler.set(m.tilt, 0, m.tilt);
      quaternion.setFromEuler(euler);
      const scale = m.scale * 0.9;
      matrix.compose(
        new THREE.Vector3(m.x, m.y, m.z),
        quaternion,
        new THREE.Vector3(scale, scale, scale),
      );
      stemMeshRef.current?.setMatrixAt(i, matrix);
      capMeshRef.current?.setMatrixAt(i, matrix);
    });
    if (stemMeshRef.current) {
      stemMeshRef.current.instanceMatrix.needsUpdate = true;
      stemMeshRef.current.computeBoundingSphere();
    }
    if (capMeshRef.current) {
      capMeshRef.current.instanceMatrix.needsUpdate = true;
      capMeshRef.current.computeBoundingSphere();
    }
  }, [mushrooms]);

  return (
    <group>
      <instancedMesh
        ref={stemMeshRef}
        args={[stemGeo, stemMaterial, mushrooms.length]}
      />
      <instancedMesh
        ref={capMeshRef}
        args={[capGeo, capMaterial, mushrooms.length]}
      />
    </group>
  );
}

export function MagicDetailsLayer({ areaId }: { areaId: AreaId }) {
  return (
    <>
      <Spiderwebs areaId={areaId} />
      {!INDOOR_AREAS.has(areaId) && <GlowMushrooms areaId={areaId} />}
    </>
  );
}
