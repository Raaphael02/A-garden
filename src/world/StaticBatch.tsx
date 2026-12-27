import { useLayoutEffect, useRef, type ReactNode } from 'react';
import type * as THREE from 'three';
import { buildStaticBatch } from './staticBatch';

/**
 * React-Hülle um {@link buildStaticBatch} (Perf-Pass 3, Paket A).
 *
 * Rendert die Kinder in eine Gruppe und mergt deren statische Meshes
 * nach dem Mount zu wenigen Draw-Calls (Verfahren, Ausschlüsse und
 * Raycast-Erhalt: staticBatch.ts). Die Originale bleiben unsichtbar
 * im Baum — Klickziele/Handler funktionieren unverändert, weil
 * three-Raycasts `visible` ignorieren.
 *
 * Vertrag:
 * - Kinder müssen statisch sein: keine Transform-/Material-Animation
 *   per useFrame innerhalb der Hülle. Animierte Teilgruppen entweder
 *   als eigene `<StaticBatch>` innerhalb der animierten Gruppe
 *   (gemergte Meshes erben deren Transform) oder mit
 *   `name="no-static-batch"` ausnehmen.
 * - `batchKey` muss jeden Zustand abdecken, der Aussehen oder
 *   Struktur der Kinder ändert (Thema, Tageszeit-Glow, offen/zu,
 *   Inhalts-ID …). Ändert sich der Key, wird der Batch aus dem
 *   aktuellen Baum neu gebaut; ohne Key-Wechsel bleibt er stehen,
 *   auch wenn der Elternteil neu rendert.
 * - Sichtbarkeits-Toggles auf einzelnen Kindern (visible-Prop) sind
 *   innerhalb der Hülle nicht erlaubt — sie würden das versteckte
 *   Original wieder zeigen. Bedingtes Rendern ist ok, wenn der
 *   `batchKey` die Bedingung enthält.
 */
export function StaticBatch({
  children,
  batchKey = '',
  cellSizeM,
  position,
  rotation,
  scale,
  name,
}: {
  children: ReactNode;
  batchKey?: string | number;
  cellSizeM?: number;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  name?: string;
}) {
  const groupRef = useRef<THREE.Group>(null);

  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const result = buildStaticBatch(group, { cellSizeM });
    return () => result.dispose();
  }, [batchKey, cellSizeM]);

  return (
    <group
      ref={groupRef}
      position={position}
      rotation={rotation}
      scale={scale}
      name={name}
    >
      {children}
    </group>
  );
}
