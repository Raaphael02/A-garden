import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore, type WaterSplashBurst } from '../state/useGameStore';

const DROPLET_DIRS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2 + (i % 2) * 0.2;
  const speed = 0.55 + (i % 3) * 0.18;
  return {
    vx: Math.cos(angle) * speed,
    vy: 1.05 + (i % 4) * 0.18,
    vz: Math.sin(angle) * speed,
  };
});

const BURST_DURATION_SEC = 0.85;

function SingleSplashBurst({
  burst,
  dropletGeo,
  dropletMat,
  onDone,
}: {
  burst: WaterSplashBurst;
  dropletGeo: THREE.BufferGeometry;
  dropletMat: THREE.Material;
  onDone: (id: string) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const dropletRefs = useRef<Array<THREE.Mesh | null>>([]);
  const completedRef = useRef(false);

  useFrame(() => {
    const ageSec = (Date.now() - burst.createdAt) / 1000;
    if (ageSec >= BURST_DURATION_SEC) {
      if (!completedRef.current) {
        completedRef.current = true;
        onDone(burst.id);
      }
      return;
    }

    const t = ageSec / BURST_DURATION_SEC;

    dropletRefs.current.forEach((mesh, idx) => {
      if (!mesh) return;
      const dir = DROPLET_DIRS[idx];
      const x = dir.vx * ageSec * 0.65;
      const y = 0.42 + dir.vy * ageSec - 2.4 * ageSec * ageSec;
      const z = dir.vz * ageSec * 0.65;

      mesh.position.set(x, Math.max(0.01, y), z);
      const scale = Math.max(0.01, 1 - t * 0.85);
      mesh.scale.setScalar(scale);
    });

    if (ringRef.current) {
      const ringScale = 0.35 + t * 1.35;
      ringRef.current.scale.setScalar(ringScale);
      const mat = ringRef.current.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - t) * 0.55;
    }
  });

  return (
    <group ref={groupRef} position={burst.position}>
      {DROPLET_DIRS.map((_, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            dropletRefs.current[idx] = el;
          }}
          geometry={dropletGeo}
          material={dropletMat}
          position={[0, 0.4, 0]}
        />
      ))}
      <mesh
        ref={ringRef}
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.025, 0]}
      >
        <ringGeometry args={[0.12, 0.22, 28]} />
        <meshBasicMaterial color="#b7e8f7" transparent opacity={0.65} />
      </mesh>
      <mesh position={[0, 0.12, 0]}>
        <sphereGeometry args={[0.16, 12, 10]} />
        <meshBasicMaterial
          color="#d8f5ff"
          transparent
          opacity={0.18}
          depthWrite={false}
        />
      </mesh>
    </group>
  );
}

export function WaterSplashEffects() {
  const bursts = useGameStore((state) => state.waterSplashes);
  const removeWaterSplash = useGameStore((state) => state.removeWaterSplash);

  const dropletGeo = useMemo(() => {
    const geom = new THREE.SphereGeometry(0.022, 8, 6);
    geom.scale(0.85, 1.35, 0.85);
    return geom;
  }, []);

  const dropletMat = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: '#9fe2f7',
        roughness: 0.08,
        metalness: 0.0,
        clearcoat: 1,
        transparent: true,
        opacity: 0.88,
      }),
    [],
  );

  useEffect(() => {
    return () => {
      dropletGeo.dispose();
      dropletMat.dispose();
    };
  }, [dropletGeo, dropletMat]);

  return (
    <group>
      {bursts.map((burst) => (
        <SingleSplashBurst
          key={burst.id}
          burst={burst}
          dropletGeo={dropletGeo}
          dropletMat={dropletMat}
          onDone={removeWaterSplash}
        />
      ))}
    </group>
  );
}
