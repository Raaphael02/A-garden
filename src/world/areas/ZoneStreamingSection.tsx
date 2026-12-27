import { useRef, type ReactNode } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { characterMotionState } from '../../character/characterState';
import { STATIC_BATCH_ROOT_NAME } from '../staticBatch';

interface ZoneStreamingSectionProps {
  centerX: number;
  centerZ: number;
  loadRadius?: number;
  children: ReactNode;
}

/**
 * Lightweight distance-based sector streaming wrapper for large outdoor zones.
 * Keeps geometry compiled in GPU memory (zero hitching on entry) while culling
 * distant outer sectors with hysteresis beyond visible range.
 */
export function ZoneStreamingSection({
  centerX,
  centerZ,
  loadRadius = 32,
  children,
}: ZoneStreamingSectionProps) {
  const groupRef = useRef<THREE.Group>(null);
  const timerRef = useRef(0);
  const visibleRef = useRef(true);

  useFrame(({ camera }, rawDelta) => {
    const group = groupRef.current;
    if (!group) return;
    timerRef.current += Math.min(rawDelta, 0.1);
    if (timerRef.current < 0.18) return;
    timerRef.current = 0;

    const dxChar = characterMotionState.x - centerX;
    const dzChar = characterMotionState.z - centerZ;
    const distCharSq = dxChar * dxChar + dzChar * dzChar;

    const dxCam = camera.position.x - centerX;
    const dzCam = camera.position.z - centerZ;
    const distCamSq = dxCam * dxCam + dzCam * dzCam;

    const activeDistSq = Math.min(distCharSq, distCamSq);
    const enterLimit = loadRadius;
    const exitLimit = loadRadius + 4.5;

    if (visibleRef.current && activeDistSq > exitLimit * exitLimit) {
      visibleRef.current = false;
      group.visible = false;
    } else if (!visibleRef.current && activeDistSq <= enterLimit * enterLimit) {
      visibleRef.current = true;
      group.visible = true;
    }
  });

  // name: Eigene Batch-Wurzel (staticBatch.ts), damit statisches
  // Batching die Distanz-Sichtbarkeit nicht wegmergt — Kinder
  // mergen innerhalb der Section und erben deren Sichtbarkeit.
  return (
    <group ref={groupRef} name={STATIC_BATCH_ROOT_NAME}>
      {children}
    </group>
  );
}
