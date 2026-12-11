import { useEffect, useMemo, useState } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../state/useGameStore';
import type { PersonalPhotoAsset } from '../storage/personalContentSchema';
import { BuildingMaterial, GlassMaterial } from './buildingMaterials.tsx';

function createPlaceholderFrameTexture(
  variant: number,
  maxAnisotropy: number,
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#f5efe2';
    ctx.fillRect(0, 0, 256, 192);

    ctx.strokeStyle = '#d7ccb8';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, 236, 172);

    if (variant === 0) {
      // Soft meadow hills & sun sketch
      ctx.fillStyle = '#dfeade';
      ctx.fillRect(20, 20, 216, 152);
      ctx.fillStyle = '#f8dea0';
      ctx.beginPath();
      ctx.arc(178, 60, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#87ac72';
      ctx.beginPath();
      ctx.moveTo(20, 134);
      ctx.quadraticCurveTo(96, 104, 236, 128);
      ctx.lineTo(236, 172);
      ctx.lineTo(20, 172);
      ctx.closePath();
      ctx.fill();
    } else if (variant === 1) {
      // Pressed wildflower silhouette
      ctx.fillStyle = '#f3ebdd';
      ctx.fillRect(20, 20, 216, 152);
      ctx.strokeStyle = '#688c58';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(128, 154);
      ctx.quadraticCurveTo(122, 102, 132, 68);
      ctx.stroke();
      const petals = [
        [132, 52],
        [148, 62],
        [144, 78],
        [120, 78],
        [116, 62],
      ];
      ctx.fillStyle = '#e7a9b8';
      petals.forEach(([px, py]) => {
        ctx.beginPath();
        ctx.arc(px, py, 10, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = '#f2cc6b';
      ctx.beginPath();
      ctx.arc(132, 66, 8, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Starry pond reflection sketch
      ctx.fillStyle = '#2d445c';
      ctx.fillRect(20, 20, 216, 152);
      ctx.fillStyle = '#fff2c2';
      [
        [68, 52, 2.5],
        [105, 42, 2],
        [182, 58, 3],
        [148, 72, 2],
      ].forEach(([sx, sy, r]) => {
        ctx.beginPath();
        ctx.arc(sx, sy, r, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.fillStyle = '#5c8a92';
      ctx.beginPath();
      ctx.ellipse(128, 134, 74, 22, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = Math.min(4, maxAnisotropy);
  texture.needsUpdate = true;
  return texture;
}

function FramedKeepsakePicture({
  position,
  rotationZ,
  size,
  photo,
  fallbackVariant,
  maxAnisotropy,
  onOpenGallery,
}: {
  position: [number, number, number];
  rotationZ: number;
  size: [number, number];
  photo?: PersonalPhotoAsset;
  fallbackVariant: number;
  maxAnisotropy: number;
  onOpenGallery: () => void;
}) {
  const [photoTexture, setPhotoTexture] = useState<THREE.Texture | null>(null);
  const fallbackTexture = useMemo(
    () => createPlaceholderFrameTexture(fallbackVariant, maxAnisotropy),
    [fallbackVariant, maxAnisotropy],
  );

  useEffect(() => {
    return () => {
      fallbackTexture.dispose();
    };
  }, [fallbackTexture]);

  useEffect(() => {
    if (!photo?.dataUrl) {
      // Drop the texture when the photo is removed.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPhotoTexture(null);
      return;
    }

    let cancelled = false;
    let createdTexture: THREE.Texture | null = null;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      const tex = new THREE.Texture(img);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.anisotropy = Math.min(4, maxAnisotropy);
      tex.needsUpdate = true;
      createdTexture = tex;
      setPhotoTexture(tex);
    };
    img.onerror = () => {
      if (!cancelled) setPhotoTexture(null);
    };
    img.src = photo.dataUrl;

    return () => {
      cancelled = true;
      if (createdTexture) {
        createdTexture.dispose();
      }
    };
  }, [photo?.dataUrl, maxAnisotropy]);

  const activeMap = photoTexture ?? fallbackTexture;
  const [w, h] = size;

  const handleClick = (event: ThreeEvent<MouseEvent>) => {
    if (event.delta > 6) return;
    event.stopPropagation();
    onOpenGallery();
  };

  return (
    <group
      position={position}
      rotation={[0, 0, rotationZ]}
      onClick={handleClick}
      onPointerOver={(e) => {
        e.stopPropagation();
        document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        document.body.style.cursor = 'auto';
      }}
    >
      {/* Outer wooden picture frame */}
      <mesh castShadow>
        <boxGeometry args={[w + 0.06, h + 0.06, 0.028]} />
        <BuildingMaterial surface="timber" color="#67462f" size={[w + 0.06, h + 0.06]} roughness={0.68} />
      </mesh>
      {/* Cream passe-partout mat */}
      <mesh position={[0, 0, 0.012]}>
        <planeGeometry args={[w + 0.015, h + 0.015]} />
        <BuildingMaterial surface="paper" color="#f5efe4" size={[w, h]} roughness={0.92} />
      </mesh>
      {/* Photo / Botanical Sketch canvas */}
      <mesh position={[0, 0, 0.016]}>
        <planeGeometry args={[w - 0.04, h - 0.04]} />
        <meshStandardMaterial map={activeMap} roughness={0.55} />
      </mesh>
      {/* Bildglas: dezente Reflexion über dem Foto */}
      <mesh position={[0, 0, 0.02]} renderOrder={3}>
        <planeGeometry args={[w - 0.02, h - 0.02]} />
        <GlassMaterial variant="picture" size={[w, h]} />
      </mesh>
    </group>
  );
}

export function HousePhotoWall() {
  const { gl } = useThree();
  const keepsakePhotos = useGameStore(
    (state) => state.personalContent.keepsakePhotos,
  );
  const openJournal = useGameStore((state) => state.openJournal);

  const maxAnisotropy = useMemo(
    () => gl.capabilities.getMaxAnisotropy(),
    [gl],
  );

  const openGallery = () => {
    openJournal('memories', 'gallery');
  };

  return (
    <group position={[-1.56, 1.56, -1.99]}>
      {/* Wooden gallery rail */}
      <mesh position={[0, 0.34, 0]} castShadow>
        <boxGeometry args={[1.38, 0.036, 0.036]} />
        <BuildingMaterial surface="timber" color="#573b26" size={[1.38, 0.036]} roughness={0.82} />
      </mesh>

      <FramedKeepsakePicture
        position={[-0.42, 0.06, 0.01]}
        rotationZ={0.03}
        size={[0.36, 0.28]}
        photo={keepsakePhotos[0]}
        fallbackVariant={0}
        maxAnisotropy={maxAnisotropy}
        onOpenGallery={openGallery}
      />
      <FramedKeepsakePicture
        position={[0.02, 0.1, 0.01]}
        rotationZ={-0.02}
        size={[0.38, 0.3]}
        photo={keepsakePhotos[1]}
        fallbackVariant={1}
        maxAnisotropy={maxAnisotropy}
        onOpenGallery={openGallery}
      />
      <FramedKeepsakePicture
        position={[0.45, 0.02, 0.01]}
        rotationZ={0.025}
        size={[0.34, 0.26]}
        photo={keepsakePhotos[2]}
        fallbackVariant={2}
        maxAnisotropy={maxAnisotropy}
        onOpenGallery={openGallery}
      />
    </group>
  );
}
