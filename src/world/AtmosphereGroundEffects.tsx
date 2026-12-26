/* eslint-disable react-hooks/immutability -- R3F scene component: particle/instance state is created once (seeded, see below) and mutated imperatively in useFrame; the React Compiler is not used. */
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { characterMotionState } from '../character/characterState';
import { createSeededRandom } from '../core/random';
import { getGraphicsCapabilities } from '../core/graphics';
import { useGameStore } from '../state/useGameStore';
import {
  createAtmosphereFrameState,
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
  resolveAtmosphereFrame,
} from './atmosphereCatalog';
import {
  GROUND_EFFECT_MAX_COUNTS,
  PUDDLE_CELL_SIZE,
  getCloudShadowOpacity,
  getCloudShadowStrength,
  getGodRayOpacity,
  getGodRayStrength,
  getGroundDryingMultiplier,
  getGroundEffectCounts,
  getLeafDensityFactor,
  getLeafVisibilityScale,
  getPuddleAreaSeed,
  getPuddleCellPlacement,
  getPuddleGrowth,
  getPuddleOpacity,
  isPuddleAreaAllowed,
  stepGroundWetness,
} from './groundAtmosphere';
import { getProceduralTextureSet } from './proceduralTextures';
import {
  SECRET_GROVE_SPRING_CENTER,
  SECRET_GROVE_SPRING_RADIUS,
  getAreaHeight,
  getNormalizedPondDistance,
  getWhisperingBrookChannelMetrics,
} from './terrainMath';
import { isShelteredFromRain, wrapFieldCoordinate } from './weatherShelter';
import { getSharedWindState } from './windSystem';

/**
 * Dynamische Boden-Atmosphäre als globale Schicht (siehe
 * Klassifikation in `GardenCanvas`): Boden-Nässe mit Pfützen,
 * wandernde Wolkenschatten, fallende Blätter und dezente
 * Lichtstrahlen morgens/abends.
 *
 * Alle vier Systeme sind instanziert, folgen der Spielfigur
 * (`characterMotionState`) und lesen Wetter/Tageszeit/Wind aus
 * denselben Quellen wie `WeatherAtmosphere`. Die reine Logik
 * (Nässe-Integration, Schwellen, Dichten, Qualitätsstufen) liegt in
 * `groundAtmosphere.ts`; hier wird nur noch gerendert. Kein
 * Spielstand-Feld: die Nässe ist transienter Sitzungs-Zustand.
 */

const CLOUD_SHADOW_FIELD_HALF = 24;
const LEAF_FIELD_HALF = 13;
const GOD_RAY_FIELD_HALF = 17;

/**
 * Pfützen-Zell-Offsets um die Spielerzelle, nach Abstand sortiert:
 * niedrigere Qualitätsstufen rendern einfach die nächsten Zellen.
 */
const PUDDLE_CELL_OFFSETS: ReadonlyArray<{ dx: number; dz: number }> =
  (() => {
    const offsets: Array<{ dx: number; dz: number }> = [];
    for (let dx = -3; dx <= 3; dx++) {
      for (let dz = -3; dz <= 2; dz++) {
        offsets.push({ dx, dz });
      }
    }
    offsets.sort(
      (a, b) =>
        a.dx * a.dx + (a.dz + 0.5) * (a.dz + 0.5) -
        (b.dx * b.dx + (b.dz + 0.5) * (b.dz + 0.5)),
    );
    return offsets.slice(0, GROUND_EFFECT_MAX_COUNTS.puddles);
  })();

interface CloudShadowState {
  x: number;
  z: number;
  radius: number;
  aspect: number;
  rotationRad: number;
  speedFactor: number;
}

interface LeafState {
  x: number;
  y: number;
  z: number;
  phase: number;
  fallSpeed: number;
  swayFreq: number;
  rotSpeedX: number;
  rotSpeedY: number;
  rotSpeedZ: number;
  scale: number;
}

interface GodRayState {
  x: number;
  z: number;
  widthScale: number;
  lengthScale: number;
  phase: number;
}

const LEAF_PALETTE = [
  '#7fae56',
  '#8fba5e',
  '#a9bd5a',
  '#d9b95c',
  '#cf8a4a',
  '#b06a3f',
] as const;

/** Weiche Scheibe als Alpha-Map (Grünkanal): Mitte deckend, Rand läuft aus. */
function createSoftDiscTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, '#ffffff');
    gradient.addColorStop(0.5, '#d9d9d9');
    gradient.addColorStop(0.8, '#666666');
    gradient.addColorStop(1, '#000000');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 128, 128);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.anisotropy = 4;
  return texture;
}

/** Vertikaler Verlauf für die Strahlen-Kegel: an beiden Enden auslaufend. */
function createGodRayTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Canvas-Oben = v=1 (flipY) = Kegelspitze.
    const gradient = ctx.createLinearGradient(0, 0, 0, 128);
    gradient.addColorStop(0, '#000000');
    gradient.addColorStop(0.3, '#9a9a9a');
    gradient.addColorStop(0.75, '#555555');
    gradient.addColorStop(1, '#000000');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 1, 128);
  }
  return new THREE.CanvasTexture(canvas);
}

function createLeafGeometry(): THREE.ShapeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.11);
  shape.quadraticCurveTo(0.075, -0.02, 0, 0.11);
  shape.quadraticCurveTo(-0.075, -0.02, 0, -0.11);
  return new THREE.ShapeGeometry(shape, 6);
}

export function AtmosphereGroundEffects() {
  const capabilities = useMemo(() => getGraphicsCapabilities(), []);
  const puddleMeshRef = useRef<THREE.InstancedMesh>(null);
  const cloudShadowMeshRef = useRef<THREE.InstancedMesh>(null);
  const leafMeshRef = useRef<THREE.InstancedMesh>(null);
  const godRayMeshRef = useRef<THREE.InstancedMesh>(null);
  const atmosphereTarget = useMemo(() => createAtmosphereFrameState(), []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const scratchColor = useMemo(() => new THREE.Color(), []);
  const scratchVector = useMemo(() => new THREE.Vector3(), []);
  const upVector = useMemo(() => new THREE.Vector3(0, 1, 0), []);

  // Laufzeit-Zustand der Schicht (transient, kein Spielstand).
  const wetnessRef = useRef(0);
  const cloudStrengthRef = useRef(0);
  const leafDensityRef = useRef(0);
  const godRayStrengthRef = useRef(0);

  const softDiscTexture = useMemo(() => createSoftDiscTexture(), []);
  const godRayTexture = useMemo(() => createGodRayTexture(), []);

  const discGeometry = useMemo(() => {
    const geom = new THREE.CircleGeometry(1, 24);
    geom.rotateX(-Math.PI / 2);
    return geom;
  }, []);

  const puddleMaterial = useMemo(() => {
    // Wasser-Normalen für Regenringe/Kräuselung statt glatter Scheibe;
    // geteiltes Cache-Set (kein Scrollen, kein Klon nötig).
    const waterTex = getProceduralTextureSet('water-normal', 1, 1);
    return new THREE.MeshStandardMaterial({
        color: '#b9d2dc',
        normalMap: waterTex.normalMap,
        normalScale: new THREE.Vector2(0.18, 0.18),
        roughnessMap: waterTex.roughnessMap,
        roughness: 1.0,
        metalness: 0.0,
        transparent: true,
        opacity: 0,
        alphaMap: softDiscTexture,
        depthWrite: false,
        envMapIntensity: 1.4,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      });
  }, [softDiscTexture]);

  const cloudShadowMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#22302a',
        transparent: true,
        opacity: 0,
        alphaMap: softDiscTexture,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      }),
    [softDiscTexture],
  );

  const leafGeometry = useMemo(() => createLeafGeometry(), []);
  const leafMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.85,
        metalness: 0,
        side: THREE.DoubleSide,
      }),
    [],
  );

  const godRayGeometry = useMemo(
    () => new THREE.CylinderGeometry(0.45, 1.7, 10, 14, 1, true),
    [],
  );
  const godRayMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: '#ffe0ab',
        transparent: true,
        opacity: 0,
        alphaMap: godRayTexture,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
        fog: false,
      }),
    [godRayTexture],
  );

  const cloudShadows = useMemo<CloudShadowState[]>(() => {
    const random = createSeededRandom('ground-cloud-shadows');
    return Array.from({ length: GROUND_EFFECT_MAX_COUNTS.cloudShadows }, () => ({
      x: random.range(-CLOUD_SHADOW_FIELD_HALF, CLOUD_SHADOW_FIELD_HALF),
      z: random.range(-CLOUD_SHADOW_FIELD_HALF, CLOUD_SHADOW_FIELD_HALF),
      radius: random.range(4.5, 8.5),
      aspect: random.range(0.55, 0.85),
      rotationRad: random.range(0, Math.PI * 2),
      speedFactor: random.range(0.7, 1.3),
    }));
  }, []);

  const leaves = useMemo<LeafState[]>(() => {
    const random = createSeededRandom('ground-leaves');
    return Array.from({ length: GROUND_EFFECT_MAX_COUNTS.leaves }, () => {
      const x = random.range(-LEAF_FIELD_HALF, LEAF_FIELD_HALF);
      const z = random.range(-LEAF_FIELD_HALF, LEAF_FIELD_HALF);
      return {
        x,
        y: getAreaHeight('first-meadow', x, z) + random.range(0.3, 5.5),
        z,
        phase: random.range(0, Math.PI * 2),
        fallSpeed: random.range(0.35, 0.7),
        swayFreq: random.range(1.1, 2.1),
        rotSpeedX: random.range(0.6, 1.8),
        rotSpeedY: random.range(0.4, 1.2),
        rotSpeedZ: random.range(0.6, 1.8),
        scale: random.range(0.8, 1.4),
      };
    });
  }, []);

  const godRays = useMemo<GodRayState[]>(() => {
    const random = createSeededRandom('ground-god-rays');
    return Array.from({ length: GROUND_EFFECT_MAX_COUNTS.godRays }, (_, i) => {
      // Ring um den Spieler statt direkt über ihm, damit die Kegel
      // als Strahlen im Umfeld gelesen werden, nicht als Säule.
      const angle = (i / GROUND_EFFECT_MAX_COUNTS.godRays) * Math.PI * 2 +
        random.range(-0.35, 0.35);
      const dist = random.range(4.5, 13);
      return {
        x: Math.cos(angle) * dist,
        z: Math.sin(angle) * dist,
        widthScale: random.range(0.7, 1.5),
        lengthScale: random.range(0.8, 1.2),
        phase: random.range(0, Math.PI * 2),
      };
    });
  }, []);

  // Blattfarben einmalig setzen (Instanzfarben ändern sich nie).
  useEffect(() => {
    const mesh = leafMeshRef.current;
    if (!mesh) return;
    const random = createSeededRandom('ground-leaf-colors');
    const color = new THREE.Color();
    for (let i = 0; i < GROUND_EFFECT_MAX_COUNTS.leaves; i++) {
      color.set(LEAF_PALETTE[random.int(0, LEAF_PALETTE.length)]);
      // Leichte Helligkeitsvariation gegen Uniformität.
      color.multiplyScalar(random.range(0.85, 1.1));
      mesh.setColorAt(i, color);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, []);

  useEffect(() => {
    return () => {
      discGeometry.dispose();
      puddleMaterial.dispose();
      cloudShadowMaterial.dispose();
      leafGeometry.dispose();
      leafMaterial.dispose();
      godRayGeometry.dispose();
      godRayMaterial.dispose();
      softDiscTexture.dispose();
      godRayTexture.dispose();
    };
  }, [
    discGeometry,
    puddleMaterial,
    cloudShadowMaterial,
    leafGeometry,
    leafMaterial,
    godRayGeometry,
    godRayMaterial,
    softDiscTexture,
    godRayTexture,
  ]);

  useFrame(({ clock }, rawDelta) => {
    const delta = Math.min(rawDelta, 0.08);
    const elapsed = clock.getElapsedTime();
    const state = useGameStore.getState();
    const { currentArea } = state;
    const atmosphereElapsed = getAtmosphereElapsedSec();
    const { rawTimeOfDay, rawWeatherMode, resolvedTimeOfDay, resolvedWeather } =
      getEffectiveAtmosphereModes(state, atmosphereElapsed);
    resolveAtmosphereFrame(
      rawTimeOfDay,
      rawWeatherMode,
      atmosphereElapsed,
      atmosphereTarget,
      currentArea,
    );
    const wind = getSharedWindState(resolvedWeather, atmosphereElapsed);
    const counts = getGroundEffectCounts({
      isMobile: capabilities.isMobile,
      isSoftwareGl: capabilities.isSoftwareGl,
      highQuality: state.highQuality,
      deviceTier: capabilities.deviceTier,
    });
    const playerX = characterMotionState.x;
    const playerZ = characterMotionState.z;

    // --- Boden-Nässe: Regen sättigt, Trocknen ist langsam. Läuft in
    // jedem Gebiet weiter, damit Pfützen nach dem Verlassen eines
    // Innenraums schon da sind.
    wetnessRef.current = stepGroundWetness(
      wetnessRef.current,
      atmosphereTarget.rainFactor,
      delta,
      getGroundDryingMultiplier(resolvedWeather, resolvedTimeOfDay),
    );
    const wetness = wetnessRef.current;

    // --- Pfützen: weltverankerte Zellen um die Spielfigur.
    const puddleMesh = puddleMeshRef.current;
    if (puddleMesh) {
      const showPuddles = isPuddleAreaAllowed(currentArea) && wetness > 0.1;
      puddleMesh.visible = showPuddles;
      if (showPuddles) {
        puddleMesh.count = counts.puddles;
        puddleMaterial.opacity = getPuddleOpacity(wetness);
        // Himmelsspiegelung: Horizont-/Zenitfarbe des Frames.
        puddleMaterial.color
          .copy(atmosphereTarget.horizonColor)
          .lerp(atmosphereTarget.zenithColor, 0.35);
        const areaSeed = getPuddleAreaSeed(currentArea);
        const playerCellX = Math.floor(playerX / PUDDLE_CELL_SIZE);
        const playerCellZ = Math.floor(playerZ / PUDDLE_CELL_SIZE);
        for (let i = 0; i < counts.puddles; i++) {
          const offset = PUDDLE_CELL_OFFSETS[i];
          const cellX = playerCellX + offset.dx;
          const cellZ = playerCellZ + offset.dz;
          const placement = getPuddleCellPlacement(areaSeed, cellX, cellZ);
          const x = (cellX + 0.5) * PUDDLE_CELL_SIZE + placement.jitterX;
          const z = (cellZ + 0.5) * PUDDLE_CELL_SIZE + placement.jitterZ;
          const growth = placement.exists
            ? getPuddleGrowth(wetness, placement.threshold)
            : 0;
          // Keine Pfützen in Innenräumen (Gartenhaus) oder auf
          // offenen Wasserflächen (Teich/Bach/Quelle/Mondbecken).
          const excluded =
            growth <= 0 ||
            isShelteredFromRain(currentArea, x, z) ||
            (currentArea === 'first-meadow' &&
              getNormalizedPondDistance(x, z) < 1.08) ||
            (currentArea === 'whispering-brook' &&
              getWhisperingBrookChannelMetrics(x, z).distFromCenter < 1.55) ||
            (currentArea === 'star-garden' && Math.hypot(x, z) < 2.4) ||
            (currentArea === 'secret-grove' &&
              Math.hypot(
                x - SECRET_GROVE_SPRING_CENTER.x,
                z - SECRET_GROVE_SPRING_CENTER.z,
              ) <
                SECRET_GROVE_SPRING_RADIUS + 0.35);
          const shimmer =
            1 + Math.sin(elapsed * 2.1 + placement.rotationRad * 3) * 0.012 *
              atmosphereTarget.rainFactor;
          const radius = excluded ? 0.001 : placement.radius * growth * shimmer;
          dummy.position.set(x, getAreaHeight(currentArea, x, z) + 0.025, z);
          dummy.rotation.set(0, placement.rotationRad, 0);
          dummy.scale.set(radius, 1, radius * placement.aspect);
          dummy.updateMatrix();
          puddleMesh.setMatrixAt(i, dummy.matrix);
        }
        puddleMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // --- Wolkenschatten: große weiche Flecken, Winddrift, nur tagsüber.
    const daylightFactor = THREE.MathUtils.clamp(
      1 - atmosphereTarget.starIntensity * 1.35,
      0,
      1,
    );
    cloudStrengthRef.current = THREE.MathUtils.damp(
      cloudStrengthRef.current,
      getCloudShadowStrength(atmosphereTarget.cloudFactor, daylightFactor),
      1.2,
      delta,
    );
    const cloudShadowMesh = cloudShadowMeshRef.current;
    if (cloudShadowMesh) {
      const strength = cloudStrengthRef.current;
      cloudShadowMesh.visible = strength > 0.02;
      if (cloudShadowMesh.visible) {
        cloudShadowMesh.count = counts.cloudShadows;
        cloudShadowMaterial.opacity = getCloudShadowOpacity(strength);
        // Schattenfarbe leicht an die Himmelsstimmung koppeln.
        scratchColor
          .set('#22302a')
          .lerp(atmosphereTarget.zenithColor, 0.18);
        cloudShadowMaterial.color.copy(scratchColor);
        const driftSpeed = 0.5 + wind.strength * 1.4;
        for (let i = 0; i < counts.cloudShadows; i++) {
          const shadow = cloudShadows[i];
          shadow.x += wind.vectorX * driftSpeed * shadow.speedFactor * delta;
          shadow.z += wind.vectorZ * driftSpeed * shadow.speedFactor * delta;
          shadow.x = wrapFieldCoordinate(
            shadow.x,
            playerX,
            CLOUD_SHADOW_FIELD_HALF,
          );
          shadow.z = wrapFieldCoordinate(
            shadow.z,
            playerZ,
            CLOUD_SHADOW_FIELD_HALF,
          );
          dummy.position.set(
            shadow.x,
            getAreaHeight(currentArea, shadow.x, shadow.z) + 0.04,
            shadow.z,
          );
          dummy.rotation.set(0, shadow.rotationRad, 0);
          dummy.scale.set(
            shadow.radius,
            1,
            shadow.radius * shadow.aspect,
          );
          dummy.updateMatrix();
          cloudShadowMesh.setMatrixAt(i, dummy.matrix);
        }
        cloudShadowMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // --- Fallende Blätter: Winddrift + Taumeln um die Spielfigur.
    // Im Gewächshaus (geschlossen) fallen keine Blätter.
    leafDensityRef.current = THREE.MathUtils.damp(
      leafDensityRef.current,
      currentArea === 'greenhouse'
        ? 0
        : getLeafDensityFactor(resolvedWeather, wind.strength),
      1.5,
      delta,
    );
    const leafMesh = leafMeshRef.current;
    if (leafMesh) {
      const density = leafDensityRef.current;
      leafMesh.visible = density > 0.02;
      if (leafMesh.visible) {
        leafMesh.count = counts.leaves;
        const fallMultiplier = 1 + atmosphereTarget.rainFactor * 0.6;
        const driftSpeed = 0.35 + wind.strength * 1.15;
        // Alle Blätter simulieren (auch über der Qualitätsstufe),
        // damit sie beim Hochstufen nicht eingefroren einpoppen.
        for (let i = 0; i < leaves.length; i++) {
          const leaf = leaves[i];
          leaf.y -= leaf.fallSpeed * fallMultiplier * delta;
          leaf.x +=
            (wind.vectorX * driftSpeed +
              Math.sin(elapsed * leaf.swayFreq + leaf.phase) * 0.35) *
            delta;
          leaf.z +=
            (wind.vectorZ * driftSpeed +
              Math.cos(elapsed * leaf.swayFreq * 0.83 + leaf.phase) * 0.3) *
            delta;
          leaf.x = wrapFieldCoordinate(leaf.x, playerX, LEAF_FIELD_HALF);
          leaf.z = wrapFieldCoordinate(leaf.z, playerZ, LEAF_FIELD_HALF);
          const groundY = getAreaHeight(currentArea, leaf.x, leaf.z);
          if (leaf.y < groundY + 0.03 || leaf.y > groundY + 8) {
            // Oben neu einsteigen, leicht gegen den Wind versetzt,
            // damit Blätter durchs Bild driften statt zu regnen.
            leaf.x = wrapFieldCoordinate(
              playerX - wind.vectorX * 6 + (Math.sin(leaf.phase * 7.3) * LEAF_FIELD_HALF * 0.7),
              playerX,
              LEAF_FIELD_HALF,
            );
            leaf.z = wrapFieldCoordinate(
              playerZ - wind.vectorZ * 6 + (Math.cos(leaf.phase * 5.1) * LEAF_FIELD_HALF * 0.7),
              playerZ,
              LEAF_FIELD_HALF,
            );
            leaf.y =
              getAreaHeight(currentArea, leaf.x, leaf.z) +
              3.6 +
              (leaf.phase / (Math.PI * 2)) * 2.4;
          }
          if (i < counts.leaves) {
            const visibility = getLeafVisibilityScale(
              i / counts.leaves,
              density,
            );
            dummy.position.set(leaf.x, leaf.y, leaf.z);
            dummy.rotation.set(
              elapsed * leaf.rotSpeedX + leaf.phase,
              elapsed * leaf.rotSpeedY + leaf.phase * 1.7,
              elapsed * leaf.rotSpeedZ,
            );
            dummy.scale.setScalar(Math.max(0.001, leaf.scale * visibility));
            dummy.updateMatrix();
            leafMesh.setMatrixAt(i, dummy.matrix);
          }
        }
        leafMesh.instanceMatrix.needsUpdate = true;
      }
    }

    // --- Lichtstrahlen: additive Kegel morgens/abends bei klarem Wetter.
    godRayStrengthRef.current = THREE.MathUtils.damp(
      godRayStrengthRef.current,
      getGodRayStrength(resolvedTimeOfDay, resolvedWeather),
      0.8,
      delta,
    );
    const godRayMesh = godRayMeshRef.current;
    if (godRayMesh) {
      const strength = godRayStrengthRef.current;
      godRayMesh.visible = strength > 0.02;
      if (godRayMesh.visible) {
        godRayMesh.count = counts.godRays;
        // Sanftes Atmen statt statischer Kegel.
        const breathe = 0.85 + Math.sin(elapsed * 0.35) * 0.15;
        godRayMaterial.opacity = getGodRayOpacity(strength) * breathe;
        godRayMaterial.color.copy(atmosphereTarget.sunGlowColor);
        // Kegelachse zur Sonne neigen, aber gegenüber der echten
        // Sonnenrichtung gedämpft (Abendsonne stünde sonst fast
        // horizontal und die Kegel lägen auf dem Boden).
        scratchVector
          .copy(upVector)
          .lerp(atmosphereTarget.sunDirection, 0.65)
          .normalize();
        dummy.quaternion.setFromUnitVectors(upVector, scratchVector);
        for (let i = 0; i < counts.godRays; i++) {
          const ray = godRays[i];
          ray.x += wind.vectorX * 0.12 * delta;
          ray.z += wind.vectorZ * 0.12 * delta;
          ray.x = wrapFieldCoordinate(ray.x, playerX, GOD_RAY_FIELD_HALF);
          ray.z = wrapFieldCoordinate(ray.z, playerZ, GOD_RAY_FIELD_HALF);
          const groundY = getAreaHeight(currentArea, ray.x, ray.z);
          dummy.position.set(
            ray.x,
            groundY + 5 * ray.lengthScale - 0.5,
            ray.z,
          );
          dummy.scale.set(ray.widthScale, ray.lengthScale, ray.widthScale);
          dummy.updateMatrix();
          godRayMesh.setMatrixAt(i, dummy.matrix);
        }
        dummy.quaternion.identity();
        godRayMesh.instanceMatrix.needsUpdate = true;
      }
    }
  });

  return (
    <group>
      <instancedMesh
        ref={cloudShadowMeshRef}
        args={[discGeometry, cloudShadowMaterial, GROUND_EFFECT_MAX_COUNTS.cloudShadows]}
        frustumCulled={false}
        renderOrder={1}
      />
      <instancedMesh
        ref={puddleMeshRef}
        args={[discGeometry, puddleMaterial, GROUND_EFFECT_MAX_COUNTS.puddles]}
        frustumCulled={false}
        renderOrder={2}
      />
      <instancedMesh
        ref={leafMeshRef}
        args={[leafGeometry, leafMaterial, GROUND_EFFECT_MAX_COUNTS.leaves]}
        frustumCulled={false}
      />
      <instancedMesh
        ref={godRayMeshRef}
        args={[godRayGeometry, godRayMaterial, GROUND_EFFECT_MAX_COUNTS.godRays]}
        frustumCulled={false}
        renderOrder={4}
      />
    </group>
  );
}
