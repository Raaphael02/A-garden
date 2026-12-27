import { useEffect, useMemo, useRef } from 'react';
import { StaticBatch } from './StaticBatch';
import { STATIC_BATCH_ROOT_NAME } from './staticBatch';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { playOwlHootSound } from '../audio/gentleSounds';
import { characterMotionState } from '../character/characterState';
import { useGameStore } from '../state/useGameStore';
import type { PlantInstanceRecord } from '../storage/saveSchema';
import {
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
} from './atmosphereCatalog';
import { getAreaHeight } from './terrainMath';
import {
  getBatActivity,
  getBeeActivity,
  getOwlActivity,
  getSnailActivity,
  stepGroundWetness,
} from './wildlifeActivity';
import { AnimalCoatFlakes, AnimalEyes } from './animalDetail';
import {
  creatureIndividualTint,
  creatureSurfaceProps,
  furSurfaceProps,
} from './creatureTextures';
import {
  applyArcLengthLatheUvs,
  normalizeShapeUvs,
  orientTubeUvsAlongLength,
} from './creatureUvs';
import { ContactShadowDisc } from './ContactShadow';

/**
 * Zusätzliche Ambient-Fauna, die Texte/Statuen bisher nur versprachen:
 * Bienen/Hummeln an Blüten (Lavendeltext), eine nachts aktive Eule mit
 * Ruf (statt nur Moos-Statue), Fledermäuse in der Dämmerung und
 * Schnecken auf feuchtem Boden nach Regen. Aktivität kommt zentral aus
 * `wildlifeActivity`; alle Tiere sind kleine Gruppen ohne Schatten,
 * Updates laufen nur bei sichtbarer Aktivität.
 */

const BEE_COUNT = 6;
const BAT_COUNT = 5;
const SNAIL_COUNT = 4;

const BEE_CONFIGS = Array.from({ length: BEE_COUNT }, (_, i) => ({
  phase: i * 1.13,
  radius: 0.35 + (i % 3) * 0.16,
  speed: 1.5 + (i % 4) * 0.22,
  bumble: i >= BEE_COUNT - 2,
}));

const BAT_CONFIGS = Array.from({ length: BAT_COUNT }, (_, i) => ({
  phase: i * 1.71,
  radius: 3.2 + (i % 3) * 1.5,
  speed: 0.55 + (i % 3) * 0.14,
  height: 2.6 + (i % 4) * 0.55,
}));

const SNAIL_CONFIGS = Array.from({ length: SNAIL_COUNT }, (_, i) => ({
  phase: i * 1.93,
  centerX: [-2.6, 1.8, -0.8, 3.4][i],
  centerZ: [2.2, -1.6, 4.6, 1.2][i],
  radius: 0.7 + (i % 3) * 0.35,
  shellColor: ['#b98a5e', '#a4714f', '#c49a6b', '#9c7a56'][i],
}));

const FALLBACK_FLOWER_SPOTS: Array<[number, number]> = [
  [-1.8, 1.5],
  [1.3, 1.4],
  [-2.7, -2.3],
  [3.2, 0.2],
  [-4.1, 0.5],
  [0.2, -0.6],
];

export function AmbientFauna() {
  const beeRefs = useRef<Array<THREE.Group | null>>([]);
  const beeWingRefs = useRef<Array<THREE.Group | null>>([]);
  const batRefs = useRef<Array<THREE.Group | null>>([]);
  const batWingRefs = useRef<Array<THREE.Group | null>>([]);
  const snailRefs = useRef<Array<THREE.Group | null>>([]);
  const owlRef = useRef<THREE.Group | null>(null);
  const owlWingRefs = useRef<Array<THREE.Group | null>>([]);
  const beeFadeRef = useRef(0);
  const batFadeRef = useRef(0);
  const owlFadeRef = useRef(0);
  const wetnessRef = useRef(0);
  const owlCallTimerRef = useRef(9);
  // Bienen-Anker (blühende Pflanzen des Gebiets, Lavendel bevorzugt)
  // ändern sich nur mit dem Pflanzen-Array; Store-Updates sind
  // immutabel, daher ist die Array-Referenz ein exakter Cache-Schlüssel
  // statt zwei filter()-Allokationen pro Frame.
  const beeAnchorCacheRef = useRef<{
    plants: PlantInstanceRecord[];
    areaId: string;
    anchors: PlantInstanceRecord[];
  } | null>(null);

  const beeBodyGeo = useMemo(() => {
    // Segmented head -> wasp-waist thorax -> tapered abdomen with flush golden/dark velvet vertex stripes
    const pts = [
      new THREE.Vector2(0.0, -0.042),
      new THREE.Vector2(0.015, -0.036),
      new THREE.Vector2(0.025, -0.022),
      new THREE.Vector2(0.028, -0.005),
      new THREE.Vector2(0.022, 0.008),
      new THREE.Vector2(0.015, 0.014),
      new THREE.Vector2(0.024, 0.024),
      new THREE.Vector2(0.022, 0.035),
      new THREE.Vector2(0.012, 0.042),
      new THREE.Vector2(0.0, 0.046),
    ];
    const geo = new THREE.LatheGeometry(pts, 16);
    applyArcLengthLatheUvs(geo, pts);
    geo.scale(0.9, 1.0, 0.86);
    geo.rotateX(Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const stripeDark = new THREE.Color('#2e241b');
    const coatWhite = new THREE.Color('#ffffff');
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i);
      const isBand =
        (z < -0.025) ||
        (z > -0.012 && z < 0.001) ||
        (z > 0.011 && z < 0.021) ||
        z > 0.036;
      c.copy(isBand ? stripeDark : coatWhite);
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    return geo;
  }, []);
  const beeLegGeo = useMemo(() => {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.014, -0.01, 0),
      new THREE.Vector3(0.018, -0.026, -0.006),
    ]);
    return new THREE.TubeGeometry(curve, 6, 0.0016, 5, false);
  }, []);
  const wingGeo = useMemo(() => {
    // Tropfenförmiger Insektenflügel statt geplätteter Kugel.
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(0.02, 0.016, 0.055, 0.014, 0.068, 0.0);
    shape.bezierCurveTo(0.05, -0.013, 0.015, -0.011, 0, 0);
    const geo = new THREE.ShapeGeometry(shape, 10);
    normalizeShapeUvs(geo, 0.09);
    geo.rotateX(-Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  }, []);
  const owlBodyGeo = useMemo(() => {
    const pts = [
      new THREE.Vector2(0.0, -0.17),
      new THREE.Vector2(0.075, -0.13),
      new THREE.Vector2(0.115, -0.04),
      new THREE.Vector2(0.12, 0.05),
      new THREE.Vector2(0.095, 0.13),
      new THREE.Vector2(0.0, 0.17),
    ];
    const geo = new THREE.LatheGeometry(pts, 24);
    applyArcLengthLatheUvs(geo, pts);
    geo.scale(0.92, 1, 1.02);
    geo.computeVertexNormals();
    return geo;
  }, []);
  const owlFaceDiscGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, -0.072);
    shape.bezierCurveTo(0.075, -0.075, 0.105, -0.015, 0.095, 0.045);
    shape.bezierCurveTo(0.082, 0.088, 0.028, 0.085, 0, 0.052);
    shape.bezierCurveTo(-0.028, 0.085, -0.082, 0.088, -0.095, 0.045);
    shape.bezierCurveTo(-0.105, -0.015, -0.075, -0.075, 0, -0.072);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 2,
    });
    normalizeShapeUvs(geo, 0.16);
    geo.computeVertexNormals();
    return geo;
  }, []);
  const owlTailFanGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-0.022, 0);
    shape.lineTo(-0.088, -0.145);
    shape.quadraticCurveTo(-0.045, -0.165, 0, -0.158);
    shape.quadraticCurveTo(0.045, -0.165, 0.088, -0.145);
    shape.lineTo(0.022, 0);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.01,
      bevelEnabled: true,
      bevelThickness: 0.004,
      bevelSize: 0.004,
      bevelSegments: 2,
    });
    normalizeShapeUvs(geo, 0.15);
    // Fächer zeigt in der Shape nach -Y; rotateX(+PI/2) bildet -Y auf -Z
    // (hinten) ab, rotateX(-PI/2) ließ ihn nach vorn zeigen. Extrusion
    // liegt danach unter y=0, daher um die Tiefe (0.01) anheben.
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0.01, 0);
    geo.computeVertexNormals();
    return geo;
  }, []);
  const owlWingGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.05);
    shape.bezierCurveTo(0.18, 0.09, 0.38, 0.05, 0.46, -0.02);
    shape.bezierCurveTo(0.34, -0.07, 0.14, -0.09, 0, -0.06);
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.012, bevelEnabled: true, bevelThickness: 0.006,
      bevelSize: 0.006, bevelSegments: 2, curveSegments: 14,
    });
    normalizeShapeUvs(geo, 0.1);
    // Vorderkante (+Y in der Shape) muss nach +Z zeigen;
    // rotateX(-PI/2) spiegelte das Flügelprofil nach hinten.
    geo.rotateX(Math.PI / 2);
    geo.translate(0, 0.012, 0);
    geo.computeVertexNormals();
    return geo;
  }, []);
  const snailShellGeo2 = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 60; i++) {
      const t = i / 60;
      const ang = t * Math.PI * 5.2;
      const r = 0.004 + t * 0.036;
      pts.push(new THREE.Vector3(Math.cos(ang) * r, Math.sin(ang) * r, 0));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, 72, 1, 10, false);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i <= 72; i++) {
      const t = i / 72;
      const c = curve.getPointAt(t);
      const rad = 0.004 + t * t * 0.026;
      for (let j = 0; j < 11; j++) {
        const idx = i * 11 + j;
        pos.setXYZ(
          idx,
          c.x + (pos.getX(idx) - c.x) * rad,
          c.y + (pos.getY(idx) - c.y) * rad,
          c.z + (pos.getZ(idx) - c.z) * rad * 0.82,
        );
      }
    }
    orientTubeUvsAlongLength(geo, 3, 1);
    geo.computeVertexNormals();
    return geo;
  }, []);
  const snailFootGeo = useMemo(() => {
    // Tapered muscular gastropod foot hugging ground with rounded head veil
    const pts = [
      new THREE.Vector2(0.0, -0.072),
      new THREE.Vector2(0.014, -0.048),
      new THREE.Vector2(0.028, -0.012),
      new THREE.Vector2(0.032, 0.026),
      new THREE.Vector2(0.026, 0.056),
      new THREE.Vector2(0.016, 0.074),
      new THREE.Vector2(0.0, 0.08),
    ];
    const geo = new THREE.LatheGeometry(pts, 16);
    applyArcLengthLatheUvs(geo, pts);
    geo.scale(0.95, 1.0, 0.52);
    geo.rotateX(Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  }, []);
  const batBodyGeo = useMemo(() => {
    // Aerodynamic bat torso + neck + tapered snout
    const pts = [
      new THREE.Vector2(0.0, -0.056),
      new THREE.Vector2(0.018, -0.042),
      new THREE.Vector2(0.035, -0.015),
      new THREE.Vector2(0.038, 0.015),
      new THREE.Vector2(0.026, 0.038),
      new THREE.Vector2(0.024, 0.052),
      new THREE.Vector2(0.014, 0.068),
      new THREE.Vector2(0.0, 0.075),
    ];
    const geo = new THREE.LatheGeometry(pts, 16);
    applyArcLengthLatheUvs(geo, pts);
    geo.scale(0.92, 1.0, 0.82);
    geo.rotateX(Math.PI / 2);
    geo.computeVertexNormals();
    return geo;
  }, []);
  const batWingGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.quadraticCurveTo(0.14, 0.075, 0.265, 0.024);
    shape.quadraticCurveTo(0.195, -0.032, 0.132, -0.015);
    shape.quadraticCurveTo(0.07, -0.052, 0, -0.03);
    shape.closePath();
    const geo = new THREE.ShapeGeometry(shape, 14);
    normalizeShapeUvs(geo, 0.09);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      pos.setY(i, pos.getY(i) + Math.sin((x / 0.265) * Math.PI) * 0.012);
    }
    geo.computeVertexNormals();
    return geo;
  }, []);

  useEffect(() => {
    return () => {
      beeBodyGeo.dispose();
      beeLegGeo.dispose();
      wingGeo.dispose();
      batBodyGeo.dispose();
      batWingGeo.dispose();
      owlBodyGeo.dispose();
      owlFaceDiscGeo.dispose();
      owlTailFanGeo.dispose();
      owlWingGeo.dispose();
      snailShellGeo2.dispose();
      snailFootGeo.dispose();
    };
  }, [
    beeBodyGeo,
    beeLegGeo,
    wingGeo,
    batBodyGeo,
    batWingGeo,
    owlBodyGeo,
    owlFaceDiscGeo,
    owlTailFanGeo,
    owlWingGeo,
    snailShellGeo2,
    snailFootGeo,
  ]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.08);
    const t = clock.getElapsedTime();
    const state = useGameStore.getState();
    const areaId = state.currentArea;
    const { resolvedTimeOfDay, resolvedWeather } =
      getEffectiveAtmosphereModes(state, getAtmosphereElapsedSec());
    const indoors =
      areaId === 'greenhouse' || state.playerInsideGardenHouse;

    wetnessRef.current = stepGroundWetness(
      wetnessRef.current,
      resolvedWeather,
      delta,
    );

    // --- Bienen/Hummeln an Blüten (Lavendel bevorzugt) ---
    beeFadeRef.current = THREE.MathUtils.damp(
      beeFadeRef.current,
      indoors ? 0 : getBeeActivity(resolvedTimeOfDay, resolvedWeather),
      2.2,
      delta,
    );
    const beeFade = beeFadeRef.current;
    if (beeFade > 0.02) {
      const plants = state.gardenSave.plants;
      let anchorCache = beeAnchorCacheRef.current;
      if (
        !anchorCache ||
        anchorCache.plants !== plants ||
        anchorCache.areaId !== areaId
      ) {
        const areaPlants = plants.filter(
          (p) => p.areaId === areaId && p.growthProgress > 0.55,
        );
        const lavender = areaPlants.filter(
          (p) =>
            p.speciesId === 'forest-lavender' ||
            p.speciesId === 'lavender-haze',
        );
        anchorCache = {
          plants,
          areaId,
          anchors: lavender.length > 0 ? lavender : areaPlants,
        };
        beeAnchorCacheRef.current = anchorCache;
      }
      const anchors = anchorCache.anchors;
      for (let i = 0; i < BEE_COUNT; i++) {
        const group = beeRefs.current[i];
        if (!group) continue;
        const cfg = BEE_CONFIGS[i];
        const anchor =
          anchors.length > 0 ? anchors[i % anchors.length] : null;
        const [ax, az] = anchor
          ? [anchor.position[0], anchor.position[2]]
          : FALLBACK_FLOWER_SPOTS[i % FALLBACK_FLOWER_SPOTS.length];
        const a = t * cfg.speed + cfg.phase;
        const x = ax + Math.cos(a) * cfg.radius;
        const z = az + Math.sin(a * 1.3) * cfg.radius * 0.8;
        const y =
          getAreaHeight(areaId, ax, az) +
          0.62 +
          Math.sin(t * 3.1 + cfg.phase) * 0.09;
        group.visible = true;
        group.position.set(x, y, z);
        group.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a * 1.3));
        group.rotation.x = 0.18 + Math.sin(t * 5.2 + cfg.phase) * 0.12;
        group.rotation.z = Math.cos(a) * 0.22;
        group.scale.setScalar((cfg.bumble ? 1.55 : 1) * beeFade);
        const wings = beeWingRefs.current[i];
        if (wings) wings.rotation.z = Math.sin(t * 42 + cfg.phase) * 0.55;
      }
    } else {
      beeRefs.current.forEach((g) => g && (g.visible = false));
    }

    // --- Eule: langsamer Nachtflug + gelegentlicher Ruf ---
    owlFadeRef.current = THREE.MathUtils.damp(
      owlFadeRef.current,
      indoors ? 0 : getOwlActivity(resolvedTimeOfDay, resolvedWeather),
      1.6,
      delta,
    );
    const owlFade = owlFadeRef.current;
    const owl = owlRef.current;
    if (owl) {
      owl.visible = owlFade > 0.03;
      if (owl.visible) {
        const cx = characterMotionState.x;
        const cz = characterMotionState.z;
        const a = t * 0.14;
        const x = cx + Math.cos(a) * 7.5;
        const z = cz + Math.sin(a) * 7.5;
        const y =
          getAreaHeight(areaId, x, z) + 3.6 + Math.sin(t * 0.5) * 0.5;
        owl.position.set(x, y, z);
        owl.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a));
        owl.rotation.z = 0.16; // Kurvenlage
        owl.rotation.x = Math.sin(t * 2.6) * 0.05;
        owl.scale.setScalar(owlFade);
        const flap =
          Math.sin(t * 2.6) * (Math.sin(t * 0.35) > 0 ? 0.5 : 0.08);
        owlWingRefs.current.forEach((wing, idx) => {
          if (wing) wing.rotation.z = (idx === 0 ? 1 : -1) * flap;
        });
        owlCallTimerRef.current -= delta;
        if (owlCallTimerRef.current <= 0) {
          owlCallTimerRef.current = 16 + ((t * 7) % 11);
          if (owlFade > 0.5) playOwlHootSound();
        }
      }
    }

    // --- Fledermäuse in Dämmerung/Nacht ---
    batFadeRef.current = THREE.MathUtils.damp(
      batFadeRef.current,
      indoors ? 0 : getBatActivity(resolvedTimeOfDay, resolvedWeather),
      2.0,
      delta,
    );
    const batFade = batFadeRef.current;
    if (batFade > 0.02) {
      for (let i = 0; i < BAT_COUNT; i++) {
        const group = batRefs.current[i];
        if (!group) continue;
        const cfg = BAT_CONFIGS[i];
        const a = t * cfg.speed + cfg.phase;
        const x =
          characterMotionState.x +
          Math.cos(a) * cfg.radius +
          Math.sin(t * 1.7 + cfg.phase) * 0.7;
        const z =
          characterMotionState.z +
          Math.sin(a * 1.2) * cfg.radius * 0.85;
        const y =
          getAreaHeight(areaId, x, z) +
          cfg.height +
          Math.sin(t * 2.3 + cfg.phase) * 0.35;
        group.visible = true;
        group.position.set(x, y, z);
        group.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a * 1.2));
        group.rotation.z = Math.sin(t * 1.9 + cfg.phase) * 0.38; // Banking
        group.scale.setScalar(batFade);
        const wings = batWingRefs.current[i];
        if (wings) wings.rotation.z = Math.sin(t * 13 + cfg.phase) * 0.65;
      }
    } else {
      batRefs.current.forEach((g) => g && (g.visible = false));
    }

    // --- Schnecken auf feuchtem Boden nach Regen ---
    const snailActivity = indoors
      ? 0
      : getSnailActivity(wetnessRef.current, resolvedWeather);
    for (let i = 0; i < SNAIL_COUNT; i++) {
      const group = snailRefs.current[i];
      if (!group) continue;
      group.visible = snailActivity > 0.02;
      if (!group.visible) continue;
      const cfg = SNAIL_CONFIGS[i];
      const a = t * 0.016 + cfg.phase;
      const x = cfg.centerX + Math.cos(a) * cfg.radius;
      const z = cfg.centerZ + Math.sin(a) * cfg.radius;
      group.position.set(x, getAreaHeight(areaId, x, z) + 0.015, z);
      group.rotation.y = Math.atan2(-Math.sin(a), Math.cos(a));
      group.rotation.z = Math.sin(t * 0.9 + cfg.phase) * 0.05;
      group.scale.setScalar(0.6 + snailActivity * 0.4);
    }
  });

  // Paket E: Oberflächen im Körpermaßstab statt glatter Flächen.
  const beeFurTex = furSurfaceProps(0.2, 0.24);
  const chitinTex = creatureSurfaceProps('chitin', 2, 2);
  const membraneTex = creatureSurfaceProps('membrane', 1, 1);
  const owlFeatherTex = creatureSurfaceProps('feather', 7, 3);
  const owlFaceTex = creatureSurfaceProps('feather', 4, 3);
  const owlWingTex = creatureSurfaceProps('feather', 1, 1);
  const keratinTex = creatureSurfaceProps('keratin', 2, 1);
  const batFurTex = furSurfaceProps(0.3, 0.2);
  const snailSkinTex = creatureSurfaceProps('skin', 3, 2);
  const snailShellTex = creatureSurfaceProps('shell', 1, 1);

  return (
    <StaticBatch batchKey="fauna">
      {/* Bienen & Hummeln */}
      {BEE_CONFIGS.map((cfg, i) => (
        <group
          key={`bee-${i}`}
          name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
            beeRefs.current[i] = el;
          }}
          visible={false}
        >
          <mesh geometry={beeBodyGeo}>
            <meshPhysicalMaterial
              {...beeFurTex}
              vertexColors
              color={creatureIndividualTint(cfg.bumble ? '#d9a84e' : '#e8bc4a', 40 + i)}
              sheen={0.45}
              sheenColor="#ffe9b0"
            />
          </mesh>
          <AnimalCoatFlakes radii={[0.025, 0.023, 0.038]} color={cfg.bumble ? '#d9a84e' : '#e8bc4a'} seed={40 + i} count={36} flakeLength={0.015} />
          {/* Facettenaugen, Fühler und gewinkelte Tarsus-Beine */}
          {[-1, 1].map((side) => (
            <group key={side}>
              <mesh position={[side * 0.011, 0.005, 0.036]} scale={[0.75, 1, 0.9]}>
                <sphereGeometry args={[0.008, 10, 8]} />
                <meshPhysicalMaterial {...chitinTex} color="#241a12" roughness={0.4} clearcoat={0.8} iridescence={0.3} />
              </mesh>
              <mesh position={[side * 0.007, 0.018, 0.042]} rotation={[0.75, 0, side * -0.45]}>
                <capsuleGeometry args={[0.0013, 0.018, 3, 6]} />
                <meshPhysicalMaterial {...chitinTex} color="#3a2f22" />
              </mesh>
              {[-0.014, 0.002, 0.016].map((z) => (
                <mesh key={z} geometry={beeLegGeo} position={[side * 0.016, -0.01, z]} scale={[side, 1, 1]}>
                  <meshPhysicalMaterial {...chitinTex} color="#3a2f22" />
                </mesh>
              ))}
            </group>
          ))}
          <group
            name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
              beeWingRefs.current[i] = el;
            }}
            position={[0, 0.025, 0.012]}
          >
            <mesh geometry={wingGeo} position={[-0.005, 0, 0]} scale={[-1, 1, 1]}>
              <meshPhysicalMaterial
                {...membraneTex}
                color="#eef3ec"
                transparent
                opacity={0.55}
                iridescence={0.45}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh geometry={wingGeo} position={[0.005, 0, 0]}>
              <meshPhysicalMaterial
                {...membraneTex}
                color="#eef3ec"
                transparent
                opacity={0.55}
                iridescence={0.45}
                depthWrite={false}
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        </group>
      ))}

      {/* Eule (nachtaktiv) */}
      <group ref={owlRef} name={STATIC_BATCH_ROOT_NAME} visible={false}>
        <mesh geometry={owlBodyGeo} castShadow>
          <meshPhysicalMaterial {...owlFeatherTex} color="#8a6f52" sheen={0.4} sheenRoughness={0.85} sheenColor="#c9a97e" />
        </mesh>
        <AnimalCoatFlakes radii={[0.105, 0.155, 0.115]} color="#8a6f52" seed={77} count={70} flakeLength={0.045} kind="feather" />
        {/* Herzförmige modellierte Gesichtsscheibe */}
        <mesh geometry={owlFaceDiscGeo} position={[0, 0.1, 0.098]}>
          <meshPhysicalMaterial {...owlFaceTex} color="#cdb593" sheen={0.45} sheenRoughness={0.85} sheenColor="#e8d5ae" />
        </mesh>
        <AnimalEyes y={0.116} z={0.132} spacing={0.04} radius={0.021} irisColor="#c47b24" seed={77} lateralYaw={0.08} />
        {/* Zweiteiliger Hakenschnabel */}
        <mesh position={[0, 0.072, 0.146]} rotation={[Math.PI / 2 + 0.55, 0, 0]} scale={[0.75, 1, 0.65]}>
          <coneGeometry args={[0.015, 0.038, 12]} />
          <meshPhysicalMaterial {...keratinTex} color="#5c4630" clearcoat={0.25} />
        </mesh>
        <mesh position={[0, 0.056, 0.141]} rotation={[Math.PI / 2 + 0.15, 0, 0]} scale={[0.6, 0.72, 0.5]}>
          <coneGeometry args={[0.011, 0.026, 10]} />
          <meshPhysicalMaterial {...keratinTex} color="#70563c" clearcoat={0.15} />
        </mesh>
        {/* Feder-Ohrbüschel */}
        {[-1, 1].map((side) => (
          <mesh key={side} position={[side * 0.068, 0.195, 0.04]} rotation={[0.15, 0, side * -0.4]} scale={[0.55, 1, 0.35]}>
            <coneGeometry args={[0.026, 0.088, 10]} />
            <meshPhysicalMaterial {...owlFaceTex} color="#7a6046" sheen={0.35} sheenColor="#b08d63" />
          </mesh>
        ))}
        {/* Gefurchter Schwanzfächer */}
        <mesh geometry={owlTailFanGeo} position={[0, -0.145, -0.055]} rotation={[0.38, 0, 0]}>
          <meshPhysicalMaterial {...owlFeatherTex} color="#7a6046" sheen={0.3} sheenColor="#b08d63" />
        </mesh>
        {[-1, 1].map((side, idx) => (
          <group
            key={side}
            name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
              owlWingRefs.current[idx] = el;
            }}
            position={[side * 0.08, 0.07, 0.01]}
          >
            <mesh geometry={owlWingGeo} scale={[side, 1, 1]}>
              <meshPhysicalMaterial {...owlWingTex} color="#7a6f52" sheen={0.35} sheenColor="#b08d63" side={THREE.DoubleSide} />
            </mesh>
            <mesh geometry={owlWingGeo} position={[0, 0.012, 0.03]} scale={[side * 0.72, 1, 0.8]}>
              <meshPhysicalMaterial {...owlWingTex} color="#8a6f52" sheen={0.35} sheenColor="#c9a97e" side={THREE.DoubleSide} />
            </mesh>
          </group>
        ))}
      </group>

      {/* Fledermäuse */}
      {BAT_CONFIGS.map((cfg, i) => (
        <group
          key={`bat-${i}`}
          name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
            batRefs.current[i] = el;
          }}
          visible={false}
        >
          <mesh geometry={batBodyGeo}>
            <meshPhysicalMaterial {...batFurTex} color={creatureIndividualTint('#4a3b4d', 90 + i)} sheen={0.4} sheenColor="#8a7396" />
          </mesh>
          <AnimalCoatFlakes radii={[0.034, 0.032, 0.052]} color="#4a3b4d" seed={90 + i} count={28} flakeLength={0.018} />
          {[-1, 1].map((side) => (
            <group key={side}>
              <mesh position={[side * 0.019, 0.032, 0.038]} rotation={[0.1, side * 0.2, side * -0.28]} scale={[0.55, 1, 0.35]}>
                <coneGeometry args={[0.015, 0.042, 10]} />
                <meshPhysicalMaterial {...batFurTex} color="#4a3b4d" sheen={0.3} sheenColor="#8a7396" />
              </mesh>
              <group position={[side * 0.015, 0.012, 0.062]}>
                <mesh>
                  <sphereGeometry args={[0.0052, 8, 6]} />
                  <meshPhysicalMaterial {...chitinTex} color="#17101c" roughness={0.3} clearcoat={0.9} />
                </mesh>
                <mesh position={[side * 0.0015, 0.0018, 0.0038]}>
                  <sphereGeometry args={[0.0016, 6, 6]} />
                  <meshBasicMaterial color="#f2e6ff" />
                </mesh>
              </group>
            </group>
          ))}
          <group
            name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
              batWingRefs.current[i] = el;
            }}
          >
            <mesh geometry={batWingGeo}>
              <meshPhysicalMaterial
                {...membraneTex}
                color={creatureIndividualTint('#5a4763', 90 + i)}
                roughness={1.15}
                sheen={0.3}
                sheenColor="#8a7396"
                side={THREE.DoubleSide}
              />
            </mesh>
            <mesh geometry={batWingGeo} scale={[-1, 1, 1]}>
              <meshPhysicalMaterial
                {...membraneTex}
                color={creatureIndividualTint('#5a4763', 90 + i)}
                roughness={1.15}
                sheen={0.3}
                sheenColor="#8a7396"
                side={THREE.DoubleSide}
              />
            </mesh>
          </group>
        </group>
      ))}

      {/* Schnecken nach Regen */}
      {SNAIL_CONFIGS.map((cfg, i) => (
        <group
          key={`snail-${i}`}
          name={STATIC_BATCH_ROOT_NAME} ref={(el) => {
            snailRefs.current[i] = el;
          }}
          visible={false}
        >
          <ContactShadowDisc radius={0.075} stretchZ={1.5} y={0.004} />
          <mesh geometry={snailFootGeo} position={[0, 0.016, 0.006]}>
            <meshPhysicalMaterial {...snailSkinTex} color="#cbb59a" roughness={0.65} clearcoat={0.55} clearcoatRoughness={0.3} sheen={0.3} sheenColor="#e8dcc4" />
          </mesh>
          <mesh geometry={snailShellGeo2} position={[0, 0.058, -0.03]} rotation={[0, Math.PI / 2, 0.36]}>
            <meshPhysicalMaterial {...snailShellTex} color={creatureIndividualTint(cfg.shellColor, 120 + i)} roughness={0.85} clearcoat={0.45} clearcoatRoughness={0.35} />
          </mesh>
          {[-0.014, 0.014].map((x) => (
            <group key={x} position={[x, 0.036, 0.068]} rotation={[0.55, 0, x * 8]}>
              <mesh position={[0, 0.018, 0]}>
                <cylinderGeometry args={[0.003, 0.0045, 0.042, 6]} />
                <meshPhysicalMaterial {...snailSkinTex} color="#cbb59a" roughness={0.8} clearcoat={0.4} />
              </mesh>
              <mesh position={[0, 0.042, 0]}>
                <sphereGeometry args={[0.0065, 8, 6]} />
                <meshPhysicalMaterial {...chitinTex} color="#4a3a2c" clearcoat={0.65} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </StaticBatch>
  );
}
