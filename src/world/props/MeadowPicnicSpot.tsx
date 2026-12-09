import { useEffect, useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../state/useGameStore';
import { getFirstMeadowHeight } from '../terrainMath';
import { FIRST_MEADOW_PICNIC_SPOT } from './firstMeadowPropLayout';

function createPicnicBlanketTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f6efe0';
    ctx.fillRect(0, 0, 256, 256);

    // Gentle sage-green & warm rose gingham weave
    const stripe = 32;
    ctx.fillStyle = 'rgba(130, 166, 126, 0.28)';
    for (let x = 0; x < 256; x += stripe * 2) {
      ctx.fillRect(x, 0, stripe, 256);
    }
    ctx.fillStyle = 'rgba(205, 146, 134, 0.22)';
    for (let y = 0; y < 256; y += stripe * 2) {
      ctx.fillRect(0, y, 256, stripe);
    }

    // Fine stitched border frame
    ctx.strokeStyle = 'rgba(116, 142, 108, 0.45)';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 236, 236);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export function MeadowPicnicSpot() {
  const startGardenActivity = useGameStore((s) => s.startGardenActivity);
  const blanketTexture = useMemo(() => createPicnicBlanketTexture(), []);

  const spotY = useMemo(
    () =>
      getFirstMeadowHeight(
        FIRST_MEADOW_PICNIC_SPOT.x,
        FIRST_MEADOW_PICNIC_SPOT.z,
      ) + 0.015,
    [],
  );

  useEffect(() => {
    return () => {
      blanketTexture.dispose();
      document.body.style.cursor = 'auto';
    };
  }, [blanketTexture]);

  const handlePicnicClick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return;
    e.stopPropagation();
    startGardenActivity('picnic');
  };

  return (
    <group
      position={[FIRST_MEADOW_PICNIC_SPOT.x, spotY, FIRST_MEADOW_PICNIC_SPOT.z]}
      rotation={[0, -0.34, 0]}
      onClick={handlePicnicClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Woven Picnic Blanket */}
      <mesh position={[0, 0.015, 0]} receiveShadow castShadow>
        <boxGeometry args={[1.68, 0.025, 1.36]} />
        <meshStandardMaterial map={blanketTexture} roughness={0.94} />
      </mesh>

      {/* Soft Cream & Blush Throw Cushions */}
      <mesh position={[-0.48, 0.07, -0.34]} rotation={[0.1, 0.3, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.38, 0.08, 0.34]} />
        <meshStandardMaterial color="#f5e6dc" roughness={0.92} />
      </mesh>
      <mesh position={[-0.36, 0.075, 0.32]} rotation={[-0.08, -0.25, 0]} castShadow receiveShadow>
        <boxGeometry args={[0.36, 0.08, 0.34]} />
        <meshStandardMaterial color="#dfebd9" roughness={0.92} />
      </mesh>

      {/* Wicker Picnic Basket */}
      <group position={[0.48, 0.03, -0.3]}>
        <mesh position={[0, 0.12, 0]} castShadow receiveShadow>
          <boxGeometry args={[0.44, 0.22, 0.3]} />
          <meshStandardMaterial color="#b4834e" roughness={0.86} />
        </mesh>
        <mesh position={[0, 0.24, 0]} castShadow>
          <boxGeometry args={[0.46, 0.04, 0.32]} />
          <meshStandardMaterial color="#9c6c3b" roughness={0.82} />
        </mesh>
        {/* Curved wicker handle */}
        <mesh position={[0, 0.26, 0]} rotation={[0, Math.PI / 2, 0]} castShadow>
          <torusGeometry args={[0.14, 0.014, 6, 14, Math.PI]} />
          <meshStandardMaterial color="#8a5d32" roughness={0.85} />
        </mesh>
      </group>

      {/* Wooden Tray with Teapot, Cups & Tartlet Plate */}
      <group position={[0.04, 0.032, 0.06]}>
        <mesh position={[0, 0.015, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.25, 0.24, 0.024, 18]} />
          <meshStandardMaterial color="#a4754d" roughness={0.78} />
        </mesh>
        {/* Ceramic Teapot */}
        <mesh position={[-0.07, 0.095, -0.04]} castShadow>
          <sphereGeometry args={[0.078, 12, 10]} />
          <meshStandardMaterial color="#f4eee4" roughness={0.34} />
        </mesh>
        <mesh position={[-0.07, 0.165, -0.04]} castShadow>
          <sphereGeometry args={[0.022, 8, 8]} />
          <meshStandardMaterial color="#d4a459" roughness={0.35} metalness={0.6} />
        </mesh>
        {/* Two Porcelain Teacups */}
        <mesh position={[0.08, 0.058, -0.07]} castShadow>
          <cylinderGeometry args={[0.034, 0.025, 0.055, 10]} />
          <meshStandardMaterial color="#f8f4ec" roughness={0.32} />
        </mesh>
        <mesh position={[0.11, 0.058, 0.05]} castShadow>
          <cylinderGeometry args={[0.034, 0.025, 0.055, 10]} />
          <meshStandardMaterial color="#f8f4ec" roughness={0.32} />
        </mesh>
        {/* Berry Pastry Plate */}
        <mesh position={[-0.02, 0.036, 0.1]} castShadow>
          <cylinderGeometry args={[0.075, 0.065, 0.014, 12]} />
          <meshStandardMaterial color="#f8f4ec" roughness={0.35} />
        </mesh>
        <mesh position={[-0.02, 0.056, 0.1]} castShadow>
          <cylinderGeometry args={[0.045, 0.048, 0.026, 10]} />
          <meshStandardMaterial color="#e5b887" roughness={0.7} />
        </mesh>
        <mesh position={[-0.02, 0.072, 0.1]}>
          <sphereGeometry args={[0.018, 8, 6]} />
          <meshStandardMaterial color="#cf5a67" roughness={0.45} />
        </mesh>
      </group>
    </group>
  );
}
