import { useEffect, useMemo, useRef } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  ANCHOR_SLOTS,
  ANCHOR_SLOT_BY_ID,
  buildPulseCurveToSlot,
  CATEGORY_SIGNATURES,
  getBranchCurve,
  MEMORY_TREE_ORIGIN,
  TREE_BRANCH_CURVES,
} from './anchorSlots';
import { sternenpfadAudio } from './audio';
import { useSternenpfadStore } from './store';

interface MemoryTreeProps {
  isMobile: boolean;
}

function createSeededRng(initialSeed: number): () => number {
  let s = initialSeed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * Erzeugt eine sich verjüngende Ast-Röhre entlang eines CatmullRomCurve3.
 */
function createTaperedTubeGeometry(
  curve: THREE.CatmullRomCurve3,
  segments: number,
  radiusStart: number,
  radiusEnd: number,
  radialSegments = 8,
): THREE.BufferGeometry {
  const geo = new THREE.TubeGeometry(curve, segments, 1, radialSegments, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const ringStride = radialSegments + 1;

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const center = curve.getPointAt(t);
    const radius = THREE.MathUtils.lerp(radiusStart, radiusEnd, t);
    for (let j = 0; j < ringStride; j += 1) {
      const idx = i * ringStride + j;
      const vx = pos.getX(idx) - center.x;
      const vy = pos.getY(idx) - center.y;
      const vz = pos.getZ(idx) - center.z;
      pos.setXYZ(
        idx,
        center.x + vx * radius,
        center.y + vy * radius,
        center.z + vz * radius,
      );
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Erzeugt eine stilisierte 5-blättrige Sternblüten-Kelch-Geometrie mit
 * Basis bei (0,0,0) und Öffnung Richtung +Y (wird per Normalenvektor
 * am Baum ausgerichtet).
 */
function createStarCalyxGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const petalShape = new THREE.Shape();
  petalShape.moveTo(0, 0);
  petalShape.quadraticCurveTo(0.068, 0.08, 0.042, 0.21);
  petalShape.quadraticCurveTo(0, 0.26, 0, 0.28);
  petalShape.quadraticCurveTo(0, 0.26, -0.042, 0.21);
  petalShape.quadraticCurveTo(-0.068, 0.08, 0, 0);

  const basePetal = new THREE.ShapeGeometry(petalShape, 5);
  for (let i = 0; i < 5; i += 1) {
    const petal = basePetal.clone();
    petal.rotateX(-0.72);
    petal.translate(0, 0.02, 0.022);
    petal.rotateY((i / 5) * Math.PI * 2);
    parts.push(petal);
  }
  basePetal.dispose();

  const merged = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  merged.computeVertexNormals();
  return merged;
}

export function MemoryTree({ isMobile }: MemoryTreeProps) {
  const memories = useSternenpfadStore((s) => s.memories);
  const selectedSlotId = useSternenpfadStore((s) => s.selectedSlotId);
  const branchPulse = useSternenpfadStore((s) => s.branchPulse);
  const replayWave = useSternenpfadStore((s) => s.replayWave);
  const selectSlot = useSternenpfadStore((s) => s.selectSlot);
  const unlockNextMemory = useSternenpfadStore((s) => s.unlockNextMemory);
  const stopReplayWave = useSternenpfadStore((s) => s.stopReplayWave);

  const unlockedMap = useMemo(() => {
    const map = new Map<string, (typeof memories)[number]>();
    memories.forEach((m) => map.set(m.slotId, m));
    return map;
  }, [memories]);

  const unlockedCount = memories.length;
  const hasMilestone3 = unlockedCount >= 3;
  const hasMilestone7 = unlockedCount >= 7;
  const hasMilestone15 = unlockedCount >= 15;

  // Stamm, Wurzeln & feste Äste aus TREE_BRANCH_CURVES
  const treeBarkResources = useMemo(() => {
    const geometries: THREE.BufferGeometry[] = [];
    const [tx, ty, tz] = MEMORY_TREE_ORIGIN;

    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(tx, ty - 0.1, tz + 0.08),
      new THREE.Vector3(tx - 0.08, ty + 1.25, tz + 0.02),
      new THREE.Vector3(tx + 0.05, ty + 2.55, tz - 0.02),
      new THREE.Vector3(tx, ty + 3.72, tz - 0.02),
    ]);
    geometries.push(createTaperedTubeGeometry(trunkCurve, 18, 0.44, 0.17, 10));

    // Vier markante Wurzelausläufer über den Boden-Sternen
    const rootAngles = [0.45, 1.95, 3.55, 5.1];
    for (const angle of rootAngles) {
      const rx = Math.cos(angle);
      const rz = Math.sin(angle);
      const rootCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(tx + rx * 0.2, ty + 0.52, tz + rz * 0.2),
        new THREE.Vector3(tx + rx * 0.72, ty + 0.18, tz + rz * 0.72),
        new THREE.Vector3(tx + rx * 1.48, ty - 0.06, tz + rz * 1.48),
      ]);
      geometries.push(createTaperedTubeGeometry(rootCurve, 10, 0.18, 0.04, 7));
    }

    for (const branch of TREE_BRANCH_CURVES) {
      const curve = getBranchCurve(branch.id);
      geometries.push(
        createTaperedTubeGeometry(
          curve,
          14,
          branch.radiusStart,
          branch.radiusEnd,
          8,
        ),
      );
    }

    const merged = mergeGeometries(geometries, false);
    geometries.forEach((g) => g.dispose());

    const material = new THREE.MeshStandardMaterial({
      color: '#2c234d',
      emissive: '#171235',
      emissiveIntensity: 0.35,
      roughness: 0.88,
      metalness: 0.06,
    });

    return { geometry: merged, material };
  }, []);

  // Dunkelviolette Baumkronen-Cluster (instanziert, sanfter Vertex-Wind)
  const canopyResources = useMemo(() => {
    const geometry = new THREE.IcosahedronGeometry(0.68, 1);
    geometry.scale(1.22, 0.82, 1.15);
    const material = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#22184a',
      emissiveIntensity: 0.32,
      roughness: 0.9,
      metalness: 0.02,
      transparent: true,
      opacity: 0.92,
    });

    const matrices: THREE.Matrix4[] = [];
    const colors: THREE.Color[] = [];
    const palette = [
      new THREE.Color('#232057'),
      new THREE.Color('#2e1f5c'),
      new THREE.Color('#1d2e63'),
    ];
    const dummy = new THREE.Object3D();

    TREE_BRANCH_CURVES.forEach((spec, idx) => {
      const curve = getBranchCurve(spec.id);
      for (const t of [0.68, 0.95]) {
        const pt = curve.getPointAt(t);
        dummy.position.set(pt.x, pt.y + 0.22, pt.z - 0.14);
        const s = 0.85 + ((idx + t * 10) % 4) * 0.14;
        dummy.scale.set(s, s * 0.78, s);
        dummy.rotation.set(0.12, idx * 0.9 + t, 0);
        dummy.updateMatrix();
        matrices.push(dummy.matrix.clone());
        colors.push(palette[idx % palette.length]);
      }
    });

    return { geometry, material, matrices, colors };
  }, []);

  // InstancedMesh-Ressourcen für Blütenkelche + leuchtende Blütenkerne
  const blossomResources = useMemo(() => {
    const calyxGeo = createStarCalyxGeometry();
    const calyxMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.32,
      metalness: 0.08,
      side: THREE.DoubleSide,
    });

    const coreGeo = new THREE.SphereGeometry(0.068, 10, 10);
    const coreMat = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      toneMapped: false,
    });

    return { calyxGeo, calyxMat, coreGeo, coreMat };
  }, []);

  // Boden-Sterne unter den Wurzeln (wachsen mit jeder Erinnerung)
  const groundStarsResources = useMemo(() => {
    const maxStars = isMobile ? 96 : 144;
    const geometry = new THREE.OctahedronGeometry(0.05, 0);
    geometry.scale(1, 0.48, 1);
    const material = new THREE.MeshBasicMaterial({
      color: '#ffffff',
      toneMapped: false,
    });

    const baseTransforms: Array<{
      x: number;
      y: number;
      z: number;
      scale: number;
      phase: number;
      color: THREE.Color;
    }> = [];

    const rand = createSeededRng(5517);
    const palette = [
      new THREE.Color(1.45, 1.32, 0.82),
      new THREE.Color(0.82, 1.48, 1.65),
      new THREE.Color(1.38, 0.92, 1.55),
    ];

    for (let i = 0; i < maxStars; i += 1) {
      const angle = rand() * Math.PI * 2;
      const radius = 0.55 + Math.pow(rand(), 0.72) * 2.35;
      baseTransforms.push({
        x: MEMORY_TREE_ORIGIN[0] + Math.cos(angle) * radius,
        y: 0.06 + rand() * 0.14,
        z: MEMORY_TREE_ORIGIN[2] + Math.sin(angle) * radius,
        scale: 0.55 + rand() * 0.95,
        phase: rand() * Math.PI * 2,
        color: palette[Math.floor(rand() * palette.length)],
      });
    }

    return { maxStars, geometry, material, baseTransforms };
  }, [isMobile]);

  // Meilenstein 3: zarte Lichtranken in der Krone
  const milestone3Wisps = useMemo(() => {
    const geometry = new THREE.OctahedronGeometry(0.038, 0);
    geometry.scale(0.65, 2.2, 0.65);
    const material = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.15, 1.45, 1.75),
      toneMapped: false,
      transparent: true,
      opacity: 0.9,
    });
    const points: THREE.Vector3[] = [];
    TREE_BRANCH_CURVES.slice(2).forEach((spec) => {
      const curve = getBranchCurve(spec.id);
      for (const t of [0.5, 0.85]) {
        const pt = curve.getPointAt(t);
        points.push(new THREE.Vector3(pt.x, pt.y - 0.16, pt.z));
        points.push(new THREE.Vector3(pt.x + 0.08, pt.y - 0.34, pt.z + 0.05));
      }
    });
    return { geometry, material, points };
  }, []);

  // Meilenstein 7: zarte Lichtfäden zwischen älteren und neueren Blüten
  const milestone7ThreadsGeo = useMemo(() => {
    if (!hasMilestone7) return null;
    const sorted = [...memories].sort((a, b) => a.unlockedAt - b.unlockedAt);
    if (sorted.length < 2) return null;

    const allPoints: THREE.Vector3[] = [];
    for (let i = 0; i < sorted.length - 1; i += 1) {
      const slotA = ANCHOR_SLOT_BY_ID.get(sorted[i].slotId);
      const slotB = ANCHOR_SLOT_BY_ID.get(sorted[i + 1].slotId);
      if (!slotA || !slotB) continue;

      const a = new THREE.Vector3(...slotA.position);
      const b = new THREE.Vector3(...slotB.position);
      const mid = a.clone().lerp(b, 0.5);
      mid.y += 0.32;
      const arc = new THREE.QuadraticBezierCurve3(a, mid, b);
      const segs = arc.getPoints(12);
      for (let s = 0; s < segs.length - 1; s += 1) {
        allPoints.push(segs[s], segs[s + 1]);
      }
    }
    if (allPoints.length === 0) return null;
    return new THREE.BufferGeometry().setFromPoints(allPoints);
  }, [hasMilestone7, memories]);

  useEffect(() => {
    return () => {
      milestone7ThreadsGeo?.dispose();
    };
  }, [milestone7ThreadsGeo]);

  // Tap-Lichtpuls-Ressourcen (entlang des Asts zur angetippten Blüte)
  const pulseResources = useMemo(() => {
    const beadGeo = new THREE.SphereGeometry(0.11, 12, 12);
    const beadMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 2.2, 1.45),
      toneMapped: false,
      transparent: true,
      opacity: 0,
    });
    const trailGeo = new THREE.SphereGeometry(0.065, 8, 8);
    const trailMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.4, 1.9, 2.3),
      toneMapped: false,
      transparent: true,
      opacity: 0,
    });
    return { beadGeo, beadMat, trailGeo, trailMat };
  }, []);

  const canopyInstRef = useRef<THREE.InstancedMesh>(null);
  const calyxInstRef = useRef<THREE.InstancedMesh>(null);
  const coreInstRef = useRef<THREE.InstancedMesh>(null);
  const groundStarsInstRef = useRef<THREE.InstancedMesh>(null);
  const wispInstRef = useRef<THREE.InstancedMesh>(null);
  const pulseBeadRef = useRef<THREE.Mesh>(null);
  const pulseTrailRef = useRef<THREE.Mesh>(null);
  const crownRingRef = useRef<THREE.Mesh>(null);

  useEffect(() => {
    if (canopyInstRef.current) {
      canopyResources.matrices.forEach((m, idx) => {
        canopyInstRef.current!.setMatrixAt(idx, m);
        canopyInstRef.current!.setColorAt(idx, canopyResources.colors[idx]);
      });
      canopyInstRef.current.instanceMatrix.needsUpdate = true;
      if (canopyInstRef.current.instanceColor) {
        canopyInstRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, [canopyResources]);

  useEffect(() => {
    if (groundStarsInstRef.current) {
      groundStarsResources.baseTransforms.forEach((item, idx) => {
        groundStarsInstRef.current!.setColorAt(idx, item.color);
      });
      if (groundStarsInstRef.current.instanceColor) {
        groundStarsInstRef.current.instanceColor.needsUpdate = true;
      }
    }
  }, [groundStarsResources]);

  useEffect(() => {
    if (wispInstRef.current) {
      const dummy = new THREE.Object3D();
      milestone3Wisps.points.forEach((pt, idx) => {
        dummy.position.copy(pt);
        dummy.rotation.set(0, idx * 0.6, 0);
        dummy.scale.setScalar(1);
        dummy.updateMatrix();
        wispInstRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      wispInstRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [milestone3Wisps, hasMilestone3]);

  useEffect(() => {
    return () => {
      treeBarkResources.geometry.dispose();
      treeBarkResources.material.dispose();
      canopyResources.geometry.dispose();
      canopyResources.material.dispose();
      blossomResources.calyxGeo.dispose();
      blossomResources.calyxMat.dispose();
      blossomResources.coreGeo.dispose();
      blossomResources.coreMat.dispose();
      groundStarsResources.geometry.dispose();
      groundStarsResources.material.dispose();
      milestone3Wisps.geometry.dispose();
      milestone3Wisps.material.dispose();
      pulseResources.beadGeo.dispose();
      pulseResources.beadMat.dispose();
      pulseResources.trailGeo.dispose();
      pulseResources.trailMat.dispose();
    };
  }, [
    treeBarkResources,
    canopyResources,
    blossomResources,
    groundStarsResources,
    milestone3Wisps,
    pulseResources,
  ]);

  // Vorab berechnete Quaternions für alle festen anchorSlots (keine Pro-Frame-Allokation)
  const slotOrientations = useMemo(() => {
    const up = new THREE.Vector3(0, 1, 0);
    return ANCHOR_SLOTS.map((slot) => {
      const n = new THREE.Vector3(...slot.normal).normalize();
      return new THREE.Quaternion().setFromUnitVectors(up, n);
    });
  }, []);

  const pulseCurveCache = useMemo(() => {
    const map = new Map<string, THREE.CatmullRomCurve3>();
    ANCHOR_SLOTS.forEach((slot) => {
      map.set(slot.id, buildPulseCurveToSlot(slot));
    });
    return map;
  }, []);

  const scratchRef = useRef({
    dummy: new THREE.Object3D(),
    color: new THREE.Color(),
    coreColor: new THREE.Color(),
    pos: new THREE.Vector3(),
  });
  const pulseMatsRef = useRef({
    beadMat: pulseResources.beadMat,
    trailMat: pulseResources.trailMat,
  });

  useEffect(() => {
    pulseMatsRef.current = {
      beadMat: pulseResources.beadMat,
      trailMat: pulseResources.trailMat,
    };
  }, [pulseResources]);

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime;
    const nowMs = performance.now();
    const {
      dummy: dummyScratch,
      color: colorScratch,
      coreColor: coreColorScratch,
      pos: posScratch,
    } = scratchRef.current;

    // 1. Rückblick-Welle fortschreiben (älteste -> neueste Blüte)
    let replayHighlightSlotId: string | null = null;
    if (replayWave?.active) {
      const waveElapsedSec = (nowMs - replayWave.startedAt) / 1000;
      const idx = Math.floor(waveElapsedSec / replayWave.stepDurationSec);
      if (idx >= replayWave.orderedSlotIds.length) {
        stopReplayWave();
      } else if (idx >= 0) {
        replayHighlightSlotId = replayWave.orderedSlotIds[idx];
      }
    }

    // 2. Blütenkelche & Kerne (InstancedMesh) aktualisieren
    if (calyxInstRef.current && coreInstRef.current) {
      for (let i = 0; i < ANCHOR_SLOTS.length; i += 1) {
        const slot = ANCHOR_SLOTS[i];
        const unlocked = unlockedMap.get(slot.id);
        const category = unlocked?.category ?? slot.category;
        const sig = CATEGORY_SIGNATURES[category];

        const isSelected = selectedSlotId === slot.id;
        const isReplayTarget = replayHighlightSlotId === slot.id;

        const breath = unlocked
          ? 1 + Math.sin(elapsed * 1.9 + slot.index * 0.7) * 0.06
          : 1;
        const focusBoost = isSelected ? 1.24 : isReplayTarget ? 1.32 : 1;
        const calyxScale = (unlocked ? slot.scale : 0.3) * breath * focusBoost;
        const coreScale = (unlocked ? slot.scale : 0.38) * breath * focusBoost;

        dummyScratch.position.set(...slot.position);
        dummyScratch.quaternion.copy(slotOrientations[i]);
        dummyScratch.scale.setScalar(calyxScale);
        dummyScratch.updateMatrix();
        calyxInstRef.current.setMatrixAt(i, dummyScratch.matrix);

        // Blütenkern leicht entlang des Normalenvektors im Kelch zentrieren
        dummyScratch.position.set(
          slot.position[0] + slot.normal[0] * 0.055 * calyxScale,
          slot.position[1] + slot.normal[1] * 0.055 * calyxScale,
          slot.position[2] + slot.normal[2] * 0.055 * calyxScale,
        );
        dummyScratch.scale.setScalar(coreScale);
        dummyScratch.updateMatrix();
        coreInstRef.current.setMatrixAt(i, dummyScratch.matrix);

        if (unlocked) {
          colorScratch.set(sig.petalHex);
          const hdrCoreBoost = isReplayTarget ? 2.4 : isSelected ? 2.05 : 1.55;
          coreColorScratch.set(sig.coreHex).multiplyScalar(hdrCoreBoost);
        } else {
          colorScratch.set('#2c2d61');
          coreColorScratch.set('#394078').multiplyScalar(0.35);
        }
        calyxInstRef.current.setColorAt(i, colorScratch);
        coreInstRef.current.setColorAt(i, coreColorScratch);
      }
      calyxInstRef.current.instanceMatrix.needsUpdate = true;
      coreInstRef.current.instanceMatrix.needsUpdate = true;
      if (calyxInstRef.current.instanceColor) {
        calyxInstRef.current.instanceColor.needsUpdate = true;
      }
      if (coreInstRef.current.instanceColor) {
        coreInstRef.current.instanceColor.needsUpdate = true;
      }
    }

    // 3. Boden-Sterne unter den Wurzeln: Dichte steigt mit Erinnerungszahl
    if (groundStarsInstRef.current) {
      const visibleStarCount = Math.min(
        groundStarsResources.maxStars,
        14 + unlockedCount * 7,
      );
      for (let i = 0; i < groundStarsResources.maxStars; i += 1) {
        const star = groundStarsResources.baseTransforms[i];
        if (i < visibleStarCount) {
          const twinkle =
            0.72 + 0.35 * Math.sin(elapsed * 2.1 + star.phase);
          dummyScratch.position.set(star.x, star.y, star.z);
          dummyScratch.rotation.set(0, star.phase + elapsed * 0.25, 0);
          dummyScratch.scale.setScalar(star.scale * twinkle);
        } else {
          dummyScratch.position.set(0, -10, 0);
          dummyScratch.scale.setScalar(0.0001);
        }
        dummyScratch.updateMatrix();
        groundStarsInstRef.current.setMatrixAt(i, dummyScratch.matrix);
      }
      groundStarsInstRef.current.instanceMatrix.needsUpdate = true;
    }

    // 4. Ast-Lichtpuls (entweder Tap auf Blüte oder aktive Rückblick-Welle)
    const activePulseSlotId = replayHighlightSlotId ?? branchPulse?.slotId ?? null;
    const pulseProgress = (() => {
      if (replayWave?.active && replayHighlightSlotId) {
        const waveSec = (nowMs - replayWave.startedAt) / 1000;
        return (waveSec % replayWave.stepDurationSec) / replayWave.stepDurationSec;
      }
      if (branchPulse) {
        const ageSec = (nowMs - branchPulse.startedAt) / 1000;
        if (ageSec >= 0 && ageSec <= 1.15) {
          return ageSec / 1.15;
        }
      }
      return null;
    })();

    if (
      activePulseSlotId &&
      pulseProgress !== null &&
      pulseBeadRef.current &&
      pulseTrailRef.current
    ) {
      const curve = pulseCurveCache.get(activePulseSlotId);
      if (curve) {
        const u = THREE.MathUtils.clamp(pulseProgress, 0, 1);
        curve.getPointAt(u, posScratch);
        pulseBeadRef.current.position.copy(posScratch);
        const fade = Math.sin(u * Math.PI);
        pulseMatsRef.current.beadMat.opacity = fade * 0.95;

        const trailU = Math.max(0, u - 0.08);
        curve.getPointAt(trailU, posScratch);
        pulseTrailRef.current.position.copy(posScratch);
        pulseMatsRef.current.trailMat.opacity = fade * 0.65;
      }
    } else {
      pulseMatsRef.current.beadMat.opacity = 0;
      pulseMatsRef.current.trailMat.opacity = 0;
    }

    // 5. Meilenstein 15: sanft rotierender Sternenring über der Krone
    if (crownRingRef.current) {
      crownRingRef.current.rotation.z = elapsed * 0.12;
    }
  });

  const handleSlotTap = (
    event: ThreeEvent<MouseEvent>,
    slotId: string,
    slotIndex: number,
  ) => {
    event.stopPropagation();
    if (unlockedMap.has(slotId)) {
      sternenpfadAudio.playBlossomChime(slotIndex);
      selectSlot(slotId);
      return;
    }
    const created = unlockNextMemory();
    if (created) {
      sternenpfadAudio.playBlossomChime(slotIndex + 2);
      sternenpfadAudio.playShootingStarSweep();
    }
  };

  return (
    <group>
      {/* Baumstamm, Wurzeln & feste Äste */}
      <mesh
        geometry={treeBarkResources.geometry}
        material={treeBarkResources.material}
        castShadow
        receiveShadow
      />

      {/* Sanfte Krone */}
      <instancedMesh
        ref={canopyInstRef}
        args={[
          canopyResources.geometry,
          canopyResources.material,
          canopyResources.matrices.length,
        ]}
      />

      {/* Instanzierte Blütenkelche & strahlende Kerne */}
      <instancedMesh
        ref={calyxInstRef}
        args={[
          blossomResources.calyxGeo,
          blossomResources.calyxMat,
          ANCHOR_SLOTS.length,
        ]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={coreInstRef}
        args={[
          blossomResources.coreGeo,
          blossomResources.coreMat,
          ANCHOR_SLOTS.length,
        ]}
        frustumCulled={false}
      />

      {/* Unsichtbare Touch-Ziele für jede feste Blüten-Position */}
      {ANCHOR_SLOTS.map((slot) => (
        <mesh
          key={slot.id}
          position={slot.position}
          onClick={(e) => handleSlotTap(e, slot.id, slot.index)}
        >
          <sphereGeometry args={[0.38, 8, 8]} />
          <meshBasicMaterial transparent opacity={0} depthWrite={false} />
        </mesh>
      ))}

      {/* Ast-Lichtpuls */}
      <mesh
        ref={pulseBeadRef}
        geometry={pulseResources.beadGeo}
        material={pulseResources.beadMat}
      />
      <mesh
        ref={pulseTrailRef}
        geometry={pulseResources.trailGeo}
        material={pulseResources.trailMat}
      />

      {/* Boden-Sterne unter den Wurzeln */}
      <instancedMesh
        ref={groundStarsInstRef}
        args={[
          groundStarsResources.geometry,
          groundStarsResources.material,
          groundStarsResources.maxStars,
        ]}
        frustumCulled={false}
      />

      {/* Meilenstein 3: Kronen-Lichtranken */}
      {hasMilestone3 && (
        <instancedMesh
          ref={wispInstRef}
          args={[
            milestone3Wisps.geometry,
            milestone3Wisps.material,
            milestone3Wisps.points.length,
          ]}
        />
      )}

      {/* Meilenstein 7: Zarte Lichtfäden zwischen älteren und neueren Blüten */}
      {hasMilestone7 && milestone7ThreadsGeo && (
        <lineSegments geometry={milestone7ThreadsGeo}>
          <lineBasicMaterial
            color={new THREE.Color(1.05, 1.32, 1.75)}
            transparent
            opacity={0.55}
            toneMapped={false}
          />
        </lineSegments>
      )}

      {/* Meilenstein 15: Sternenkrone über dem Baum */}
      {hasMilestone15 && (
        <mesh
          ref={crownRingRef}
          position={[
            MEMORY_TREE_ORIGIN[0],
            6.55,
            MEMORY_TREE_ORIGIN[2] + 0.1,
          ]}
          rotation={[Math.PI * 0.44, 0, 0]}
        >
          <torusGeometry args={[2.35, 0.022, 8, 64]} />
          <meshBasicMaterial
            color={new THREE.Color(1.55, 1.35, 0.92)}
            transparent
            opacity={0.72}
            toneMapped={false}
          />
        </mesh>
      )}

      {/* Warm-violettes Baumkern-Fülllicht für die Blüten */}
      <pointLight
        position={[MEMORY_TREE_ORIGIN[0], 3.8, MEMORY_TREE_ORIGIN[2] + 1.4]}
        color="#c6b5ff"
        intensity={1.65 + Math.min(1.1, unlockedCount * 0.06)}
        distance={11}
        decay={2}
      />
    </group>
  );
}
