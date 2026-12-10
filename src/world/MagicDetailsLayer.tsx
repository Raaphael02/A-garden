/* eslint-disable react-hooks/immutability -- R3F scene component: materials are created once (useMemo) and mutated imperatively in useFrame. */
import { useMemo } from 'react';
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
import { microHash } from './microMotion';

/**
 * Dezente Magie- und Naturdetails:
 * - Spinnweben mit Tautropfen zwischen Ästen/Zäunen (morgens am
 *   sichtbarsten, wenn Tau und Gegenlicht zusammenkommen).
 * - Biolumineszierende Pilzgruppen, die erst in der Dämmerung/Nacht
 *   sanft aufleuchten – kein Partikel-Feuerwerk, nur ein ruhiges Glimmen.
 * Positionen sind deterministisch pro Gebiet gestreut und folgen der
 * Geländehöhe; Innenräume (Gewächshaus/Baumhaus) bleiben außen vor.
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

/** Spinnwebe: Radialfäden + konzentrische Bögen als Liniengeometrie. */
function createSpiderwebGeometry(radius: number): THREE.BufferGeometry {
  const positions: number[] = [];
  const spokes = 9;
  const rings = 5;
  const sag = (r: number, a: number) =>
    -Math.sin(((a % (Math.PI * 2)) / spokes) * Math.PI) * 0.012 * (r / radius);
  for (let s = 0; s < spokes; s++) {
    const a = (s / spokes) * Math.PI * 2;
    positions.push(0, 0, 0, Math.cos(a) * radius, Math.sin(a) * radius, 0);
  }
  for (let ring = 1; ring <= rings; ring++) {
    const r = (ring / rings) * radius;
    const segments = spokes * 4;
    for (let i = 0; i < segments; i++) {
      const a1 = (i / segments) * Math.PI * 2;
      const a2 = ((i + 1) / segments) * Math.PI * 2;
      positions.push(
        Math.cos(a1) * r,
        Math.sin(a1) * r + sag(r, a1),
        0,
        Math.cos(a2) * r,
        Math.sin(a2) * r + sag(r, a2),
        0,
      );
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute(
    'position',
    new THREE.Float32BufferAttribute(positions, 3),
  );
  return geometry;
}

function Spiderwebs({ areaId }: { areaId: AreaId }) {
  const webMaterial = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: '#e8f2f4',
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      }),
    [],
  );
  const dewMaterial = useMemo(
    () =>
      new THREE.PointsMaterial({
        color: '#ffffff',
        size: 0.016,
        transparent: true,
        opacity: 0.7,
        depthWrite: false,
        sizeAttenuation: true,
      }),
    [],
  );
  const frame = useMemo(() => createAtmosphereFrameState(), []);
  const webs = useMemo(() => {
    const spots = scatterSpots(areaId, 6, 41);
    return spots.map((spot, i) => {
      const radius = 0.34 * spot.scale;
      const dewPositions: number[] = [];
      for (let d = 0; d < 26; d++) {
        const a = microHash(i * 31 + 7, d * 2) * Math.PI * 2;
        const r = Math.sqrt(microHash(i * 31 + 7, d * 2 + 1)) * radius;
        dewPositions.push(Math.cos(a) * r, Math.sin(a) * r, 0.004);
      }
      const dewGeometry = new THREE.BufferGeometry();
      dewGeometry.setAttribute(
        'position',
        new THREE.Float32BufferAttribute(dewPositions, 3),
      );
      return {
        spot,
        y: getAreaHeight(areaId, spot.x, spot.z) + 0.85 + spot.scale * 0.35,
        geometry: createSpiderwebGeometry(radius),
        dewGeometry,
      };
    });
  }, [areaId]);

  useFrame(() => {
    const state = useGameStore.getState();
    const modes = getEffectiveAtmosphereModes(
      state,
      getAtmosphereElapsedSec(),
    );
    resolveAtmosphereFrame(
      modes.rawTimeOfDay,
      modes.rawWeatherMode,
      getAtmosphereElapsedSec(),
      frame,
      areaId,
    );
    // Tau glitzert morgens und nach Regen; mittags fast unsichtbar.
    const dew =
      modes.resolvedTimeOfDay === 'morning'
        ? 0.85
        : 0.25 + frame.rainFactor * 0.5;
    webMaterial.opacity = 0.16 + dew * 0.3;
    dewMaterial.opacity = dew * 0.9;
  });

  return (
    <group>
      {webs.map(({ spot, y, geometry, dewGeometry }, i) => (
        <group
          key={i}
          position={[spot.x, y, spot.z]}
          rotation={[0.12, spot.yaw, 0]}
        >
          <lineSegments geometry={geometry} material={webMaterial} />
          <points geometry={dewGeometry} material={dewMaterial} />
        </group>
      ))}
    </group>
  );
}

function GlowMushrooms({ areaId }: { areaId: AreaId }) {
  const capMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#7fb8a4',
        emissive: '#3fd9b0',
        emissiveIntensity: 0,
        roughness: 0.55,
      }),
    [],
  );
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

  useFrame(({ clock }) => {
    const state = useGameStore.getState();
    const modes = getEffectiveAtmosphereModes(
      state,
      getAtmosphereElapsedSec(),
    );
    resolveAtmosphereFrame(
      modes.rawTimeOfDay,
      modes.rawWeatherMode,
      getAtmosphereElapsedSec(),
      frame,
      areaId,
    );
    // Sanftes Pulsieren, nur wenn es dunkel genug ist.
    const pulse = 0.85 + Math.sin(clock.elapsedTime * 0.7) * 0.15;
    capMaterial.emissiveIntensity = frame.fireflyFactor * 0.85 * pulse;
  });

  return (
    <group>
      {clusters.flat().map((m, i) => (
        <group key={i} position={[m.x, m.y, m.z]} rotation={[m.tilt, 0, m.tilt]}>
          <mesh position={[0, 0.05 * m.scale, 0]}>
            <cylinderGeometry
              args={[0.016 * m.scale, 0.024 * m.scale, 0.1 * m.scale, 7]}
            />
            <meshStandardMaterial color="#d8cfc0" roughness={0.9} />
          </mesh>
          <mesh
            position={[0, 0.105 * m.scale, 0]}
            scale={[1, 0.55, 1]}
            material={capMaterial}
          >
            <sphereGeometry args={[0.055 * m.scale, 12, 8]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

export function MagicDetailsLayer({ areaId }: { areaId: AreaId }) {
  if (INDOOR_AREAS.has(areaId)) return null;
  return (
    <>
      <Spiderwebs areaId={areaId} />
      <GlowMushrooms areaId={areaId} />
    </>
  );
}
