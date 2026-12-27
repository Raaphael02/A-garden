/* eslint-disable react-hooks/immutability -- R3F scene component: three.js objects are created once (useMemo/refs) and mutated imperatively in useFrame. The React Compiler is not used; making this immutable would require rewriting the render loop. */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useGameStore } from '../../state/useGameStore';
import type { WorldLightingWarmth } from '../../storage/saveSchema';
import {
  getAtmosphereElapsedSec,
  getLanternGlowFactor,
  getRawTimeOfDayMode,
} from '../atmosphereCatalog';
import { fairyBulbEmissiveIntensity } from '../lightingCalibration';
import { resolveWindForStoreState } from '../windSystem';
import { createPropMaterial } from './PropMaterials';
import { NO_STATIC_BATCH_NAME } from '../staticBatch';

export interface FairyLightStringProps {
  start: [number, number, number];
  end: [number, number, number];
  sag?: number;
  bulbCount?: number;
  bulbScale?: number;
}

const WARMTH_COLORS: Record<WorldLightingWarmth, { base: string; emissive: string }> = {
  candle: { base: '#ffecc2', emissive: '#ffae45' },
  amber: { base: '#fff5d8', emissive: '#ffce6e' },
  moonlight: { base: '#eef7ff', emissive: '#a6d2ff' },
  rose: { base: '#ffe7ee', emissive: '#ff96b8' },
  emerald: { base: '#e4fff0', emissive: '#76e8aa' },
};

export function FairyLightString({
  start,
  end,
  sag = 0.24,
  bulbCount = 9,
  bulbScale = 1,
}: FairyLightStringProps) {
  const bulbsRef = useRef<THREE.InstancedMesh>(null);
  const socketsRef = useRef<THREE.InstancedMesh>(null);

  // Pre-allocated scratch helpers for zero GC inside useFrame
  const _dummy = useMemo(() => new THREE.Object3D(), []);
  const _pt = useMemo(() => new THREE.Vector3(), []);
  const _color = useMemo(() => new THREE.Color(), []);
  const _emissiveColor = useMemo(() => new THREE.Color(), []);

  const spanInfo = useMemo(() => {
    const a = new THREE.Vector3(...start);
    const b = new THREE.Vector3(...end);
    const chord = new THREE.Vector3().subVectors(b, a);
    const len = Math.max(0.01, chord.length());
    const dir = chord.clone().divideScalar(len);
    // Lateral horizontal perpendicular vector for breeze sway
    const perp = new THREE.Vector3(-dir.z, 0, dir.x);
    if (perp.lengthSq() < 0.0001) {
      perp.set(1, 0, 0);
    } else {
      perp.normalize();
    }
    const mid1 = new THREE.Vector3().lerpVectors(a, b, 0.25);
    mid1.y -= sag * 0.75;
    const mid2 = new THREE.Vector3().lerpVectors(a, b, 0.5);
    mid2.y -= sag;
    const mid3 = new THREE.Vector3().lerpVectors(a, b, 0.75);
    mid3.y -= sag * 0.75;
    const curve = new THREE.CatmullRomCurve3([a, mid1, mid2, mid3, b]);
    return { a, b, dir, perp, curve, len };
  }, [start, end, sag]);

  const { cordGeo, basePositions, vertexWeights, anchorStartRot, anchorEndRot } = useMemo(() => {
    const tubularSegments = 20;
    const radialSegments = 5;
    const geo = new THREE.TubeGeometry(
      spanInfo.curve,
      tubularSegments,
      0.009,
      radialSegments,
      false,
    );
    geo.computeBoundingSphere();

    const posAttr = geo.attributes.position as THREE.BufferAttribute;
    const base = new Float32Array(posAttr.array.length);
    base.set(posAttr.array as Float32Array);

    const weights = new Float32Array(posAttr.count);
    const ringSize = radialSegments + 1;
    for (let v = 0; v < posAttr.count; v++) {
      const segIdx = Math.floor(v / ringSize);
      const t = THREE.MathUtils.clamp(segIdx / tubularSegments, 0, 1);
      // Endpoints t=0 and t=1 are strictly pinned (weight = 0)
      weights[v] = Math.sin(Math.PI * t);
    }

    const qStart = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      spanInfo.dir.clone(),
    );
    const qEnd = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      spanInfo.dir.clone().negate(),
    );

    return {
      cordGeo: geo,
      basePositions: base,
      vertexWeights: weights,
      anchorStartRot: new THREE.Euler().setFromQuaternion(qStart),
      anchorEndRot: new THREE.Euler().setFromQuaternion(qEnd),
    };
  }, [spanInfo]);

  const bulbBasePoints = useMemo(() => {
    const pts: Array<{ pos: THREE.Vector3; weight: number; phase: number }> = [];
    for (let i = 0; i < bulbCount; i++) {
      const t = (i + 0.5) / bulbCount;
      const pos = spanInfo.curve.getPointAt(t);
      pts.push({
        pos,
        weight: Math.sin(Math.PI * t),
        phase: i * 0.72 + start[0] * 0.4,
      });
    }
    return pts;
  }, [spanInfo, bulbCount, start]);

  const cordMat = useMemo(
    () => createPropMaterial('rope', { color: '#2b2824', roughness: 0.9, sizeM: [2, 0.1] }),
    [],
  );

  const ironMat = useMemo(
    () => createPropMaterial('iron', { color: '#34383b', roughness: 0.42, sizeM: [0.15, 0.15] }),
    [],
  );

  const bulbGeo = useMemo(
    () => new THREE.SphereGeometry(0.032 * bulbScale, 12, 10),
    [bulbScale],
  );

  const socketGeo = useMemo(
    () => new THREE.CylinderGeometry(0.014 * bulbScale, 0.017 * bulbScale, 0.026 * bulbScale, 8),
    [bulbScale],
  );

  const bulbMat = useMemo(
    () =>
      // Warmes Glas; Startwert im Fairy-Budget (≤0,8), danach
      // kalibriert fairyBulbEmissiveIntensity pro Frame.
      createPropMaterial('lantern-glass', {
        color: '#fff6da',
        emissive: '#ffce6e',
        emissiveIntensity: 0.8,
        glowKind: 'fairy-bulb',
        roughness: 0.16,
      }),
    [],
  );

  useEffect(() => {
    const mesh = bulbsRef.current;
    const socketMesh = socketsRef.current;
    if (!mesh || !socketMesh) return;
    const color = new THREE.Color();
    const warmPalette = [
      new THREE.Color('#fff7de'),
      new THREE.Color('#ffecba'),
      new THREE.Color('#ffe0a3'),
    ];

    for (let i = 0; i < bulbCount; i++) {
      const item = bulbBasePoints[i];
      _dummy.position.set(item.pos.x, item.pos.y - 0.032 * bulbScale, item.pos.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(0.9, 1.24, 0.9);
      _dummy.updateMatrix();
      mesh.setMatrixAt(i, _dummy.matrix);
      color.copy(warmPalette[i % warmPalette.length]);
      mesh.setColorAt(i, color);

      _dummy.position.set(item.pos.x, item.pos.y - 0.011 * bulbScale, item.pos.z);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      socketMesh.setMatrixAt(i, _dummy.matrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();

    socketMesh.instanceMatrix.needsUpdate = true;
    socketMesh.computeBoundingSphere();
  }, [bulbBasePoints, bulbCount, bulbScale, _dummy]);

  useEffect(() => {
    return () => {
      cordGeo.dispose();
      cordMat.dispose();
      ironMat.dispose();
      bulbGeo.dispose();
      socketGeo.dispose();
      bulbMat.dispose();
    };
  }, [cordGeo, cordMat, ironMat, bulbGeo, socketGeo, bulbMat]);

  useFrame(({ clock }) => {
    const elapsed = clock.getElapsedTime();
    const storeState = useGameStore.getState();
    const atmosphereElapsed = getAtmosphereElapsedSec();
    const rawTimeOfDay = getRawTimeOfDayMode(storeState);

    const lightingCfg = storeState.worldLighting;
    const isEnabled = lightingCfg?.fairyLightsOn ?? true;
    const brightness = lightingCfg?.outdoorBrightness ?? 1.0;
    const warmthKey = lightingCfg?.outdoorWarmth ?? 'amber';
    const palette = WARMTH_COLORS[warmthKey] ?? WARMTH_COLORS.amber;

    const glow = Math.max(
      0.25,
      getLanternGlowFactor(
        rawTimeOfDay,
        atmosphereElapsed,
        storeState.currentArea,
      ),
    );
    const twinkle = 0.92 + Math.sin(elapsed * 2.1 + start[0] * 1.3) * 0.08;

    _color.set(palette.base);
    _emissiveColor.set(palette.emissive);
    bulbMat.color.lerp(_color, 0.2);
    bulbMat.emissive.lerp(_emissiveColor, 0.2);
    // Gedeckelt + komprimierte Nutzer-Helligkeit: vorher bis ~6,7
    // Emissive (Bloom-Hof statt Lichtpunkt), siehe lightingCalibration.
    bulbMat.emissiveIntensity = fairyBulbEmissiveIntensity({
      glowFactor: glow,
      rawBrightness: brightness,
      twinkle,
      enabled: isEnabled,
    });

    // Gentle wind-synchronized sway along cord & bulbs (zero GC allocations)
    const wind = resolveWindForStoreState(storeState, atmosphereElapsed);
    const windStrength = 0.01 + wind.strength * 0.055;
    const swayAmt =
      Math.sin(elapsed * 1.55 + start[0] * 0.7 + start[2] * 0.5) * windStrength +
      Math.sin(elapsed * 2.85 + end[0] * 0.9) * windStrength * 0.35;
    const swayX = spanInfo.perp.x * swayAmt;
    const swayZ = spanInfo.perp.z * swayAmt;
    const swayY = -Math.abs(swayAmt) * 0.22;

    const posAttr = cordGeo.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < vertexWeights.length; i++) {
      const w = vertexWeights[i];
      const idx = i * 3;
      arr[idx] = basePositions[idx] + swayX * w;
      arr[idx + 1] = basePositions[idx + 1] + swayY * w;
      arr[idx + 2] = basePositions[idx + 2] + swayZ * w;
    }
    posAttr.needsUpdate = true;

    const mesh = bulbsRef.current;
    const socketMesh = socketsRef.current;
    if (mesh && socketMesh) {
      for (let i = 0; i < bulbCount; i++) {
        const item = bulbBasePoints[i];
        const w = item.weight;
        const bx = item.pos.x + swayX * w;
        const by = item.pos.y + swayY * w;
        const bz = item.pos.z + swayZ * w;
        const microSwing = Math.sin(elapsed * 2.4 + item.phase) * 0.06;

        _pt.set(bx, by - 0.032 * bulbScale, bz);
        _dummy.position.copy(_pt);
        _dummy.rotation.set(0, 0, microSwing);
        _dummy.scale.set(0.9, 1.24, 0.9);
        _dummy.updateMatrix();
        mesh.setMatrixAt(i, _dummy.matrix);

        _dummy.position.set(bx, by - 0.011 * bulbScale, bz);
        _dummy.rotation.set(0, 0, microSwing * 0.5);
        _dummy.scale.set(1, 1, 1);
        _dummy.updateMatrix();
        socketMesh.setMatrixAt(i, _dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      socketMesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    // Cord-Geometrie + Bulb-Material animieren pro Frame → kein
    // statisches Batching (staticBatch.ts).
    <group name={NO_STATIC_BATCH_NAME}>
      {/* Forged Iron Mounting Hooks & Collars firmly pinned to structural anchors */}
      <group position={start} rotation={anchorStartRot}>
        <mesh material={ironMat}>
          <cylinderGeometry args={[0.022, 0.026, 0.034, 8]} />
        </mesh>
        <mesh position={[0, 0.022, 0]} rotation={[0, 0, Math.PI / 2]} material={ironMat}>
          <torusGeometry args={[0.024, 0.007, 6, 12]} />
        </mesh>
      </group>
      <group position={end} rotation={anchorEndRot}>
        <mesh material={ironMat}>
          <cylinderGeometry args={[0.022, 0.026, 0.034, 8]} />
        </mesh>
        <mesh position={[0, 0.022, 0]} rotation={[0, 0, Math.PI / 2]} material={ironMat}>
          <torusGeometry args={[0.024, 0.007, 6, 12]} />
        </mesh>
      </group>

      <mesh geometry={cordGeo} material={cordMat} />
      <instancedMesh
        ref={socketsRef}
        args={[socketGeo, ironMat, bulbCount]}
      />
      <instancedMesh
        ref={bulbsRef}
        args={[bulbGeo, bulbMat, bulbCount]}
      />
    </group>
  );
}
