import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { groundHash2 } from '../groundScatter';
import { SECTOR_COUNT, sectorIndexFor } from '../sectorBuckets';
import {
  createPebbleVariantGeometries,
  createRockClusterGeometry,
  createRockMaterial,
  createRockVariantGeometries,
  normalizeRockInstanceTint,
  rockInstanceVariation,
  type RockKind,
} from '../rockGeometries';

/**
 * Paket B: Instancing mit Modell-Varianten statt eines einzigen
 * Modells für alle Steine. Die Platzierungen werden auf
 * `variantCount` unterschiedliche Geometrien (Archetypen) verteilt;
 * jede Variante ist ein eigenes InstancedMesh mit gemeinsamem
 * Gesteinsmaterial (PBR-Textur der Art + Vertexfarben).
 */

export interface RockPlacement {
  x: number;
  y: number;
  z: number;
  scale?: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  rotX?: number;
  rotY?: number;
  rotZ?: number;
  color?: string;
}

export interface RockInstancesProps {
  placements: ReadonlyArray<RockPlacement>;
  kind?: RockKind;
  /** Basisradius der Geometrie (Platzierungs-Skala multipliziert). */
  radius: number;
  seedBase?: number;
  variantCount?: number;
  detail?: number;
  /** 'pebble' = Flussgeröll, 'cluster' = Felsgruppe mit Satelliten. */
  form?: 'boulder' | 'pebble' | 'cluster';
  color?: string;
  wet?: boolean;
  castShadow?: boolean;
  receiveShadow?: boolean;
  /**
   * Instanzen zusätzlich nach Welt-Quadrant teilen (sectorBuckets.ts),
   * damit Frustum-Culling bei Ring-Verteilungen greift. Für
   * weltumspannende Felsringe (OuterWorld), nicht für lokale Gruppen.
   */
  sectorSplit?: boolean;
}

export function RockInstances({
  placements,
  kind = 'granite',
  radius,
  seedBase = 1,
  variantCount = 4,
  detail = 3,
  form = 'boulder',
  color,
  wet = false,
  castShadow = true,
  receiveShadow = true,
  sectorSplit = false,
}: RockInstancesProps) {
  const geometries = useMemo(() => {
    if (form === 'pebble') {
      return createPebbleVariantGeometries(variantCount, seedBase, radius, detail, {
        kind,
        wetBase: wet,
      });
    }
    if (form === 'cluster') {
      return Array.from({ length: Math.max(1, variantCount) }, (_, i) =>
        createRockClusterGeometry(seedBase + i * 19.37, radius, detail, {
          kind,
          wetBase: wet,
        }),
      );
    }
    return createRockVariantGeometries(variantCount, seedBase, radius, detail, {
      kind,
      wetBase: wet,
    });
  }, [form, variantCount, seedBase, radius, detail, kind, wet]);

  const material = useMemo(
    () => createRockMaterial(kind, { color, wet }),
    [kind, color, wet],
  );

  const sectorCount = sectorSplit ? SECTOR_COUNT : 1;
  const buckets = useMemo(() => {
    const result: RockPlacement[][] = Array.from(
      { length: geometries.length * sectorCount },
      () => [],
    );
    placements.forEach((placement) => {
      // Variante per Positions-Hash statt Index-Formel: Nachbarn
      // bekommen andere Modelle, ohne dass die Reihenfolge der
      // Platzierungsliste ein Muster erzeugt (Paket D).
      const variant = Math.min(
        geometries.length - 1,
        Math.floor(
          groundHash2(placement.x, placement.z, 0x4a6d + seedBase) *
            geometries.length,
        ),
      );
      const sector = sectorSplit
        ? sectorIndexFor(placement.x, placement.z)
        : 0;
      result[variant * sectorCount + sector].push(placement);
    });
    return result;
  }, [placements, geometries, seedBase, sectorCount, sectorSplit]);

  const meshRefs = useRef<Array<THREE.InstancedMesh | null>>([]);

  useEffect(() => {
    const dummy = new THREE.Object3D();
    const instanceColor = new THREE.Color();
    const rawColor = new THREE.Color();
    buckets.forEach((bucket, bucketIdx) => {
      const mesh = meshRefs.current[bucketIdx];
      if (!mesh) return;
      bucket.forEach((placement, idx) => {
        const scale = placement.scale ?? 1;
        // Deterministische Variation je Instanz (Spiegelung,
        // Skalen-Jitter, Neigung, Einsinkung): 4–6 Varianten
        // wiederholen sich sonst als dieselbe Silhouette, und am
        // Hang hob sich die Talseite sichtbar vom Boden ab.
        const variation = rockInstanceVariation(
          placement.x,
          placement.z,
          seedBase,
        );
        const scaleY = (placement.scaleY ?? scale) * variation.scaleJitter[1];
        dummy.position.set(
          placement.x,
          placement.y - radius * Math.abs(scaleY) * variation.sinkFactor,
          placement.z,
        );
        dummy.rotation.set(
          (placement.rotX ?? 0) + variation.tiltX,
          placement.rotY ?? 0,
          (placement.rotZ ?? 0) + variation.tiltZ,
        );
        dummy.scale.set(
          (placement.scaleX ?? scale) *
            variation.scaleJitter[0] *
            (variation.mirrorX ? -1 : 1),
          scaleY,
          (placement.scaleZ ?? scale) * variation.scaleJitter[2],
        );
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        // Palettenfarbe als Tönung, nicht als dritter Abdunkler
        // über Vertexfarben + Albedo (siehe normalizeRockInstanceTint).
        rawColor.set(placement.color ?? '#ffffff');
        normalizeRockInstanceTint(rawColor, instanceColor);
        mesh.setColorAt(idx, instanceColor);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    });
  }, [buckets, radius, seedBase]);

  useEffect(
    () => () => {
      geometries.forEach((geometry) => geometry.dispose());
      material.dispose();
    },
    [geometries, material],
  );

  if (placements.length === 0) return null;
  return (
    <group>
      {buckets.map((bucket, idx) =>
        bucket.length > 0 ? (
          <instancedMesh
            key={`rock-variant-${idx}`}
            ref={(mesh) => {
              meshRefs.current[idx] = mesh;
            }}
            args={[
              geometries[Math.floor(idx / sectorCount)],
              material,
              bucket.length,
            ]}
            castShadow={castShadow}
            receiveShadow={receiveShadow}
          />
        ) : null,
      )}
    </group>
  );
}
