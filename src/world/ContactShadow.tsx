import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import {
  getGraphicsCapabilities,
  resolveGraphicsQualityProfile,
} from '../core/graphics';
import { useGameStore } from '../state/useGameStore';
import { contactShadowAlpha } from './contactShadow';

/**
 * Weicher Kontaktschatten (Blob) – siehe contactShadow.ts für die
 * Begründung. Eine geteilte Textur/Geometrie für alle Blobs; die
 * Instanz-Variante zeichnet Pflanzen + Deko einer Area in einem
 * Draw-Call, statt pro Objekt eine eigene Mesh zu erzeugen.
 */

let cachedTexture: THREE.CanvasTexture | null = null;

export function getContactShadowTexture(): THREE.CanvasTexture {
  if (cachedTexture) return cachedTexture;
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const half = size / 2;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (x + 0.5 - half) / half;
        const dy = (y + 0.5 - half) / half;
        const alpha = contactShadowAlpha(Math.hypot(dx, dy));
        const idx = (y * size + x) * 4;
        // Warmes, leicht grünes Dunkel statt reinem Schwarz: passt zu
        // Wiese/Erde und wirkt nicht wie ein aufgeklebter Fleck.
        img.data[idx] = 30;
        img.data[idx + 1] = 42;
        img.data[idx + 2] = 34;
        img.data[idx + 3] = Math.round(alpha * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  cachedTexture = tex;
  return tex;
}

let cachedGeometry: THREE.PlaneGeometry | null = null;
function getContactShadowGeometry(): THREE.PlaneGeometry {
  if (!cachedGeometry) {
    cachedGeometry = new THREE.PlaneGeometry(2, 2);
    cachedGeometry.rotateX(-Math.PI / 2);
  }
  return cachedGeometry;
}

/** Opazität je Qualitätsstufe (Low = keine echten Schatten → stärker). */
export function useContactShadowOpacity(): number {
  const highQuality = useGameStore((state) => state.highQuality);
  return resolveGraphicsQualityProfile(getGraphicsCapabilities(), highQuality)
    .contactShadowOpacity;
}

function createContactShadowMaterial(opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    map: getContactShadowTexture(),
    transparent: true,
    opacity,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
}

export interface ContactShadowPlacement {
  x: number;
  y: number;
  z: number;
  radius: number;
  /** Elliptische Streckung in Z (Tiere sind länger als breit). */
  stretchZ?: number;
  rotationY?: number;
}

/**
 * Alle Kontaktschatten einer Liste in EINEM InstancedMesh. Matrizen
 * werden nur neu geschrieben, wenn sich die Liste ändert (Pflanzen/
 * Deko sind statisch) – keine Frame-Allokationen.
 */
export function InstancedContactShadows({
  placements,
  opacityScale = 1,
}: {
  placements: ContactShadowPlacement[];
  opacityScale?: number;
}) {
  const opacity = useContactShadowOpacity() * opacityScale;
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const geometry = useMemo(() => getContactShadowGeometry(), []);
  const material = useMemo(
    () => createContactShadowMaterial(opacity),
    [opacity],
  );

  useEffect(() => () => material.dispose(), [material]);

  useLayoutEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    const dummy = new THREE.Object3D();
    placements.forEach((p, i) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotationY ?? 0, 0);
      dummy.scale.set(p.radius, 1, p.radius * (p.stretchZ ?? 1));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    });
    mesh.count = placements.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [placements]);

  if (placements.length === 0) return null;
  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, placements.length]}
      renderOrder={1}
      frustumCulled={false}
    />
  );
}

/**
 * Einzelner Blob für bewegte Objekte (Tiere). Die Spielfigur nutzt
 * wegen ihrer dynamischen Opazität ein eigenes Material mit
 * derselben Textur (getContactShadowTexture).
 */
export function ContactShadowDisc({
  radius,
  stretchZ = 1,
  y = 0.02,
  opacityScale = 1,
}: {
  radius: number;
  stretchZ?: number;
  y?: number;
  opacityScale?: number;
}) {
  const opacity = useContactShadowOpacity() * opacityScale;
  const geometry = useMemo(() => getContactShadowGeometry(), []);
  const material = useMemo(
    () => createContactShadowMaterial(opacity),
    [opacity],
  );
  useEffect(() => () => material.dispose(), [material]);
  return (
    <mesh
      geometry={geometry}
      material={material}
      position={[0, y, 0]}
      scale={[radius, 1, radius * stretchZ]}
      renderOrder={1}
    />
  );
}
