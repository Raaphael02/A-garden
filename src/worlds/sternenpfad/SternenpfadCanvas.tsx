/* eslint-disable react-hooks/immutability -- R3F scene component: Three.js scene environment and camera props are updated imperatively inside effects/useFrame. */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { getGraphicsCapabilities } from '../../core/graphics';
import {
  ANCHOR_SLOT_BY_ID,
  MEMORY_TREE_ORIGIN,
  MISSING_YOU_BENCH_POS,
} from './anchorSlots';
import { MemoryTree } from './MemoryTree';
import { PathAndFlora } from './PathAndFlora';
import { SternenpfadPostProcessing } from './PostProcessing';
import { SkyAndStars, STERNENPFAD_FOG_HEX } from './SkyAndStars';
import { useSternenpfadStore } from './store';

function SceneLightingAndEnvironment() {
  const { gl, scene } = useThree();

  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envScene = new RoomEnvironment();
    const envRt = pmrem.fromScene(envScene, 0.04);
    scene.environment = envRt.texture;
    scene.environmentIntensity = 0.24;

    return () => {
      scene.environment = null;
      envRt.dispose();
      envScene.dispose();
      pmrem.dispose();
    };
  }, [gl, scene]);

  return (
    <>
      <fogExp2 attach="fog" args={[STERNENPFAD_FOG_HEX, 0.036]} />
      <hemisphereLight args={['#6e66c8', '#151235', 0.65]} />
      <directionalLight
        position={[-7, 13, -10]}
        intensity={0.95}
        color="#c6d2ff"
      />
      <directionalLight
        position={[6, 5, 8]}
        intensity={0.42}
        color="#9674e8"
      />
    </>
  );
}

const DEFAULT_PORTRAIT_POS = new THREE.Vector3(0.28, 2.38, 7.15);
const DEFAULT_PORTRAIT_TARGET = new THREE.Vector3(0, 2.62, -4.85);

const DEFAULT_LANDSCAPE_POS = new THREE.Vector3(0.35, 2.55, 6.2);
const DEFAULT_LANDSCAPE_TARGET = new THREE.Vector3(0, 2.55, -5.0);

function SternenpfadCameraRig() {
  const { camera, size } = useThree();
  const controlsRef = useRef<OrbitControlsImpl>(null);
  const selectedSlotId = useSternenpfadStore((s) => s.selectedSlotId);
  const mode = useSternenpfadStore((s) => s.mode);
  const selectSlot = useSternenpfadStore((s) => s.selectSlot);

  const isPortrait = size.height >= size.width;
  const userInteractingRef = useRef(false);
  const hasAutoFocusRef = useRef(false);
  const scratchRef = useRef({
    desiredPos: new THREE.Vector3(),
    desiredTarget: new THREE.Vector3(),
  });

  useEffect(() => {
    const persp = camera as THREE.PerspectiveCamera;
    persp.fov = isPortrait ? 47 : 42;
    persp.updateProjectionMatrix();
  }, [camera, isPortrait]);

  useEffect(() => {
    hasAutoFocusRef.current = Boolean(selectedSlotId) || mode === 'missing-you';
  }, [selectedSlotId, mode]);

  useFrame((_, rawDelta) => {
    const controls = controlsRef.current;
    if (!controls || userInteractingRef.current) return;
    const { desiredPos, desiredTarget } = scratchRef.current;

    if (selectedSlotId) {
      const slot = ANCHOR_SLOT_BY_ID.get(selectedSlotId);
      if (slot) {
        desiredTarget.set(...slot.position);
        desiredPos.set(
          slot.position[0] * 0.65 + 0.35,
          Math.max(1.5, slot.position[1] - 0.15),
          slot.position[2] + (isPortrait ? 4.35 : 3.7),
        );
      }
    } else if (mode === 'missing-you') {
      desiredTarget.set(
        MEMORY_TREE_ORIGIN[0] - 0.15,
        2.75,
        MEMORY_TREE_ORIGIN[2],
      );
      desiredPos.set(
        MISSING_YOU_BENCH_POS[0] + 0.55,
        1.52,
        MISSING_YOU_BENCH_POS[2] + 2.25,
      );
    } else if (hasAutoFocusRef.current) {
      desiredPos.copy(isPortrait ? DEFAULT_PORTRAIT_POS : DEFAULT_LANDSCAPE_POS);
      desiredTarget.copy(
        isPortrait ? DEFAULT_PORTRAIT_TARGET : DEFAULT_LANDSCAPE_TARGET,
      );
      if (
        camera.position.distanceTo(desiredPos) < 0.08 &&
        controls.target.distanceTo(desiredTarget) < 0.08
      ) {
        hasAutoFocusRef.current = false;
      }
    } else {
      return;
    }

    const dt = Math.min(rawDelta, 0.05);
    const alpha = 1 - Math.exp(-dt * 3.8);
    camera.position.lerp(desiredPos, alpha);
    controls.target.lerp(desiredTarget, alpha);
    controls.update();
  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      target={DEFAULT_PORTRAIT_TARGET.toArray()}
      enablePan={false}
      enableDamping
      dampingFactor={0.07}
      minDistance={3.2}
      maxDistance={13.5}
      minPolarAngle={0.55}
      maxPolarAngle={Math.PI * 0.48}
      minAzimuthAngle={-0.85}
      maxAzimuthAngle={0.85}
      onStart={() => {
        userInteractingRef.current = true;
        hasAutoFocusRef.current = false;
        if (useSternenpfadStore.getState().selectedSlotId) {
          selectSlot(null);
        }
      }}
      onEnd={() => {
        userInteractingRef.current = false;
      }}
    />
  );
}

export function SternenpfadCanvas() {
  const capabilities = useMemo(() => getGraphicsCapabilities(), []);
  const [contextLost, setContextLost] = useState(false);
  const selectSlot = useSternenpfadStore((s) => s.selectSlot);

  const bloomEnabled = !capabilities.isSoftwareGl;
  // Low-End-Geräte (A05s-Klasse): DPR-Deckel 1,1 statt 1,5.
  // Bloom bleibt (Identität dieser Welt, nur 2 PointLights),
  // die Pixelzahl sinkt um ~46 %.
  const maxDpr = capabilities.isSoftwareGl
    ? 1
    : capabilities.deviceTier === 'low'
      ? 1.1
      : capabilities.isMobile
        ? 1.5
        : 2;

  if (!capabilities.webglSupported || contextLost) {
    return (
      <div className="flex h-dvh w-full flex-col items-center justify-center bg-[#0d0b24] px-6 text-center text-[#eef0ff]">
        <p className="max-w-xs text-sm leading-relaxed">
          {!capabilities.webglSupported
            ? 'Dein Browser konnte keinen Grafik-Kontext (WebGL) starten. Schließe ein paar offene Tabs oder öffne den Link in Chrome.'
            : 'Die Sternenpfad-Ansicht wird kurz neu aufgebaut …'}
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-4 min-h-[44px] rounded-full bg-[#ffd88a] px-5 py-2 text-xs font-semibold text-[#1a1438]"
        >
          Seite neu laden
        </button>
      </div>
    );
  }

  return (
    <div className="canvas-touch-surface relative h-dvh w-full">
      <Canvas
        dpr={[1, maxDpr]}
        camera={{
          position: DEFAULT_PORTRAIT_POS.toArray(),
          fov: 47,
          near: 0.15,
          far: 120,
        }}
        gl={{
          antialias: !bloomEnabled,
          powerPreference: capabilities.isMobile
            ? 'default'
            : 'high-performance',
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: 1.0,
        }}
        onCreated={({ gl }) => {
          const dom = gl.domElement;
          dom.addEventListener('webglcontextlost', (e) => {
            e.preventDefault();
            setContextLost(true);
          });
          dom.addEventListener('webglcontextrestored', () => {
            setContextLost(false);
          });
        }}
        onPointerMissed={() => {
          selectSlot(null);
        }}
      >
        <SceneLightingAndEnvironment />
        <SternenpfadCameraRig />
        <SkyAndStars isMobile={capabilities.isMobile} />
        <PathAndFlora isMobile={capabilities.isMobile} />
        <MemoryTree isMobile={capabilities.isMobile} />
        <SternenpfadPostProcessing
          enabled={bloomEnabled}
          isMobile={capabilities.isMobile}
        />
      </Canvas>
    </div>
  );
}
