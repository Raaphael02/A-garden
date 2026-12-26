import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { perfStats } from '../perf/perfMode';
import { useGameStore } from '../state/useGameStore';
import {
  TARGET_POINT_LIGHTS,
  TARGET_SPOT_LIGHTS,
  lightPoolSyncer,
  markAsLightPoolFiller,
} from './lightPool';

/**
 * Globaler Lichtpool (siehe lightPool.ts für Begründung und
 * Licht-Inventur je Gebiet). Einmal in GardenCanvas gemountet,
 * nie pro Gebiet neu erzeugt.
 *
 * Der Sync läuft mit useFrame-Priorität 0.5: nach allen
 * Szenen-useFrames (Priorität 0, dort passieren die
 * visible-Toggles von Dachboden/Traumzustand/ZoneStreaming) und
 * vor dem Render in PostProcessingEffects (Priorität 1). Damit
 * sieht jeder Render – auch der erste nach einem Weltwechsel,
 * Deko-Platzieren oder Lampen-Toggle – exakt dieselbe
 * Gesamt-Lichtzahl, und kein Shader-Programm muss wegen einer
 * geänderten Lichtanzahl neu kompilieren.
 *
 * Voll-Scans der Szene nur bei relevanten Store-Änderungen
 * (Gebiet, Deko-Stand, Lampen-Toggles), kurz nach einem
 * Weltwechsel (gestaffelt gemountete Layer, z. B. Traumlicht) und
 * als Sicherheitsnetz im Syncer-Intervall; dazwischen nur
 * Vorfahren-Checks der bekannten Lichter.
 */
interface LightPoolProps {
  /** Konstantes Pool-Ziel aus dem Qualitätsprofil (graphics.ts). */
  targetPoint?: number;
  targetSpot?: number;
  /** Low-End-Budget erzwingen (überschüssige Lichter unterdrücken). */
  enforceBudget?: boolean;
}

export function LightPool({
  targetPoint = TARGET_POINT_LIGHTS,
  targetSpot = TARGET_SPOT_LIGHTS,
  enforceBudget = false,
}: LightPoolProps) {
  const scene = useThree((state) => state.scene);
  const camera = useThree((state) => state.camera);
  const currentArea = useGameStore((state) => state.currentArea);
  const decorations = useGameStore(
    (state) => state.gardenSave.decorations,
  );
  const toggledWorldLights = useGameStore(
    (state) => state.toggledWorldLights,
  );
  const rescanCountdownsRef = useRef<number[]>([]);

  const fillerGroup = useMemo(() => {
    const group = new THREE.Group();
    group.name = 'light-pool-fillers';
    for (let i = 0; i < TARGET_POINT_LIGHTS; i += 1) {
      group.add(markAsLightPoolFiller(new THREE.PointLight(0xffffff, 0)));
    }
    for (let i = 0; i < TARGET_SPOT_LIGHTS; i += 1) {
      const spot = markAsLightPoolFiller(new THREE.SpotLight(0xffffff, 0));
      group.add(spot);
      // Spot-Ziel muss Teil der Szene sein, damit seine
      // Weltmatrix aktualisiert wird.
      group.add(spot.target);
    }
    return group;
  }, []);

  useEffect(() => {
    lightPoolSyncer.invalidate();
    // Gestaffelte Layer (2/4 Frames) können weitere Lichter
    // mitbringen (Traumlicht), der lazy geladene Expanded-Areas-
    // Chunk evtl. noch später: Rescans nach 5, 30 und 90 Frames.
    rescanCountdownsRef.current = [5, 30, 90];
  }, [currentArea]);

  useEffect(() => {
    lightPoolSyncer.invalidate();
  }, [decorations, toggledWorldLights]);

  // Profil-Ziel (Tier-Wechsel/Laufzeit-Absenkung) auch für den
  // compileAsync-Warmup hinterlegen, der sync() ohne Optionen ruft.
  useEffect(() => {
    lightPoolSyncer.configure({ targetPoint, targetSpot, enforceBudget });
    lightPoolSyncer.invalidate();
  }, [targetPoint, targetSpot, enforceBudget]);

  useFrame(() => {
    const countdowns = rescanCountdownsRef.current;
    if (countdowns.length > 0) {
      countdowns[0] -= 1;
      if (countdowns[0] <= 0) {
        countdowns.shift();
        lightPoolSyncer.invalidate();
      }
    }
    const result = lightPoolSyncer.sync(scene, {
      targetPoint,
      targetSpot,
      enforceBudget,
      cameraPosition: camera.position,
    });
    perfStats.realPointLights = result.real.point;
    perfStats.realSpotLights = result.real.spot;
    perfStats.totalPointLights = result.totalPoint;
    perfStats.totalSpotLights = result.totalSpot;
    perfStats.lightPoolOverflow =
      result.overflowPoint + result.overflowSpot;
    perfStats.suppressedPointLights = result.suppressedPoint;
    perfStats.suppressedSpotLights = result.suppressedSpot;
  }, 0.5);

  return <primitive object={fillerGroup} />;
}
