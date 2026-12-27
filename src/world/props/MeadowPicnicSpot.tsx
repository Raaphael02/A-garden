import { useEffect, useMemo } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../state/useGameStore';
import { StaticBatch } from '../StaticBatch';
import { getFirstMeadowHeight } from '../terrainMath';
import { FIRST_MEADOW_PICNIC_SPOT } from './firstMeadowPropLayout';
import { Cushion } from '../architectureDetail';
import { PICNIC_CUSHIONS } from '../placementGeometry';
import { TeacupModel, TeapotModel, WickerBasketModel } from './ObjectAuditModels';
import { getPropOwnTextureSet, PropMaterial } from './PropMaterials';
import {
  applyTextureSampling,
  resolveProceduralTextureAnisotropy,
} from '../proceduralTextures';
import { getGraphicsCapabilities } from '../../core/graphics';

function createPicnicBlanketTexture(): THREE.CanvasTexture {
  // 512 px + Anisotropie (Paket C): Die Decke liegt flach auf dem
  // Boden und wird im flachen Winkel gesehen; 256 px mit
  // Default-Anisotropie 1 war dort sichtbar weichgezeichnet.
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f6efe0';
    ctx.fillRect(0, 0, 512, 512);

    // Gentle sage-green & warm rose gingham weave
    const stripe = 64;
    ctx.fillStyle = 'rgba(130, 166, 126, 0.28)';
    for (let x = 0; x < 512; x += stripe * 2) {
      ctx.fillRect(x, 0, stripe, 512);
    }
    ctx.fillStyle = 'rgba(205, 146, 134, 0.22)';
    for (let y = 0; y < 512; y += stripe * 2) {
      ctx.fillRect(0, y, 512, stripe);
    }

    // Fine stitched border frame
    ctx.strokeStyle = 'rgba(116, 142, 108, 0.45)';
    ctx.lineWidth = 8;
    ctx.strokeRect(20, 20, 472, 472);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  applyTextureSampling(
    tex,
    resolveProceduralTextureAnisotropy(getGraphicsCapabilities()),
  );
  tex.needsUpdate = true;
  return tex;
}

export function MeadowPicnicSpot() {
  const startGardenActivity = useGameStore((s) => s.startGardenActivity);
  const blanketTexture = useMemo(() => createPicnicBlanketTexture(), []);
  // Webstruktur (Normal/Roughness/AO) unter der Gingham-Albedo —
  // vorher war die Decke eine glatte Farbfläche ohne Stoffrelief.
  const weaveTex = useMemo(() => getPropOwnTextureSet('weave', 4, 3), []);

  const spotY = useMemo(
    () =>
      getFirstMeadowHeight(
        FIRST_MEADOW_PICNIC_SPOT.x,
        FIRST_MEADOW_PICNIC_SPOT.z,
      ) + 0.008,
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
      <StaticBatch>
      {/* Woven Picnic Blanket */}
      <mesh position={[0, 0.015, 0]} receiveShadow castShadow>
        <boxGeometry args={[1.68, 0.025, 1.36]} />
        <meshPhysicalMaterial
          map={blanketTexture}
          normalMap={weaveTex.normalMap}
          normalScale={new THREE.Vector2(0.5, 0.5)}
          roughnessMap={weaveTex.roughnessMap}
          aoMap={weaveTex.aoMap}
          aoMapIntensity={0.4}
          roughness={1.11}
          sheen={0.55}
          sheenRoughness={0.6}
          sheenColor="#f6efe0"
        />
      </mesh>

      {/* Soft Cream & Blush Throw Cushions: vollständig auf der Decke */}
      {PICNIC_CUSHIONS.map((cushion, i) => (
        <Cushion
          key={`picnic-cushion-${i}`}
          size={cushion.size}
          color={cushion.color}
          position={cushion.position}
          rotation={cushion.rotation}
        />
      ))}

      {/* Geflochtener Picknickkorb (statt Box+Torus-Griff) */}
      <group position={[0.48, 0.03, -0.3]} rotation={[0, 0.18, 0]}>
        <WickerBasketModel width={0.44} depth={0.3} height={0.24} />
      </group>

      {/* Wooden Tray with Teapot, Cups & Tartlet Plate */}
      <group position={[0.04, 0.032, 0.06]}>
        <mesh position={[0, 0.015, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.25, 0.24, 0.024, 18]} />
          <PropMaterial surface="wood-oak" color="#a4754d" roughness={0.74} cylinderM={{ radius: 0.25, height: 0.05 }} />
        </mesh>
        {/* Teekanne mit Tülle/Henkel statt Kugel */}
        <group position={[-0.07, 0.027, -0.04]} rotation={[0, 0.9, 0]}>
          <TeapotModel color="#f4eee4" scale={0.95} />
        </group>
        <group position={[0.1, 0.027, -0.08]}>
          <TeacupModel />
        </group>
        <group position={[0.13, 0.027, 0.06]} rotation={[0, 2.2, 0]}>
          <TeacupModel />
        </group>
        {/* Berry Pastry Plate */}
        <mesh position={[-0.02, 0.036, 0.1]} castShadow>
          <cylinderGeometry args={[0.075, 0.065, 0.014, 12]} />
          <PropMaterial surface="ceramic" color="#f8f4ec" roughness={0.32} cylinderM={{ radius: 0.075, height: 0.03 }} />
        </mesh>
        <mesh position={[-0.02, 0.056, 0.1]}>
          <cylinderGeometry args={[0.045, 0.048, 0.026, 10]} />
          <PropMaterial surface="parchment" color="#e5b887" roughness={0.7} cylinderM={{ radius: 0.048, height: 0.03 }} />
        </mesh>
        <mesh position={[-0.02, 0.072, 0.1]}>
          <sphereGeometry args={[0.018, 8, 6]} />
          <PropMaterial surface="ceramic" color="#cf5a67" roughness={0.35} sizeM={[0.08, 0.08]} />
        </mesh>
      </group>
      </StaticBatch>
    </group>
  );
}
