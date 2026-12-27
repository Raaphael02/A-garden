// Kosmetischer Zufall: `Math.random` in dieser Datei steuert nur
// Animations- und Wanderverhalten der Pets – keine Spielmechanik und
// keine Spielstände. Seedbarer Mechanik-Zufall lebt in `core/random.ts`.
import { useEffect, useMemo, useRef } from 'react';
import { StaticBatch } from './StaticBatch';
import { STATIC_BATCH_ROOT_NAME } from './staticBatch';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { playGentleSurpriseSound, playPetSound } from '../audio/gentleSounds';
import { characterMotionState } from '../character/characterState';
import { useGameStore } from '../state/useGameStore';
import type {
  CompanionPetType,
  PetCompanionRecord,
} from '../storage/personalContentSchema';
import {
  GARDEN_HOUSE_CENTER,
  getGardenHouseWalkSurfaceHeight,
} from './gardenHouseLayout';
import {
  PET_SPECIES_MAP,
  getAreaAnimalStation,
  getPreferredHabitatForSpecies,
  petRuntimeRegistry,
  requestPetCare,
  resolvePetPersonality,
  unregisterPetRuntimeState,
  updatePetRuntimeState,
  type PetBehaviorState,
} from './petCatalog';
import {
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
} from './atmosphereCatalog';
import {
  createGaitWeightShift,
  getBreathScale,
  sampleGaitWeightShift,
  getIndividualVariation,
  hashStringSeed,
  stepFollowThrough,
  type FollowThroughState,
} from './microMotion';
import {
  AnimalCoatFlakes,
  AnimalEyes,
  AnimalWhiskers,
  tintCoatColor,
  type PupilShape,
} from './animalDetail';
import { getGraphicsCapabilities } from '../core/graphics';
import { ContactShadowDisc } from './ContactShadow';
import {
  POND_CENTER,
  WHISPERING_BROOK_WATERFALL_POOL,
  getAreaHeight,
  getExpandedAreaWalkSurfaceHeight,
  getWhisperingBrookChannelMetrics,
  getWhisperingBrookStreamCenterZ,
} from './terrainMath';
import { sampleDuckSwim, type DuckSwimSample } from './waterLife';
import {
  autonomousWeights,
  getGaitProfile,
  pickAutonomousState,
  sampleFeedingPose,
  shouldSeekSleep,
  socialApproachDistance,
  stepFeedingIntake,
  type FeedingPose,
} from './petBehavior';
import { getProceduralTextureSet } from './proceduralTextures';
import {
  FUR_TILE_METERS,
  creatureSurfaceProps,
  furSurfaceProps,
} from './creatureTextures';
import {
  applyArcLengthLatheUvs,
  normalizeShapeUvs,
  orientTubeUvsAlongLength,
} from './creatureUvs';
import { resolvePetWorldCollision } from './worldCollision';


export type { CompanionPetType };

interface GardenPet3DProps {
  companion: PetCompanionRecord;
  initialPosition: [number, number, number];
  isWild?: boolean;
}

const PET_COLLISION_OUT = { x: 0, z: 0 };
const DUCK_SWIM_SCRATCH: DuckSwimSample = {
  swimming: false,
  waterY: 0,
  swimY: 0,
  currentVx: 0,
  currentVz: 0,
};
const HOUSE_BASE_GROUND_Y = getAreaHeight(
  'first-meadow',
  GARDEN_HOUSE_CENTER.x,
  GARDEN_HOUSE_CENTER.z,
);

const RABBIT_COATS = ['#f5f0e4', '#c99f74', '#bfc6cf'];
const CAT_COATS = ['#df8c3d', '#6e727c', '#eee4d3'];
const DOG_COATS = ['#e4ae74', '#865839', '#e5cba0'];
const HEDGEHOG_COATS = ['#7d522d', '#65523e', '#8e6644'];
const DUCK_BODY_COATS = ['#f6e9c8', '#fbf7ea', '#d6e0e6'];
const DUCK_HEAD_COATS = ['#4a7b56', '#f2ead4', '#567591'];

function normalizeAngleDelta(target: number, current: number): number {
  let diff = target - current;
  while (diff < -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;
  return diff;
}

export function GardenPet3D({
  companion,
  initialPosition,
  isWild = false,
}: GardenPet3DProps) {
  const groupRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const headRef = useRef<THREE.Group>(null);
  const tailRef = useRef<THREE.Mesh>(null);
  const earLeftRef = useRef<THREE.Mesh>(null);
  const earRightRef = useRef<THREE.Mesh>(null);
  const wingLeftRef = useRef<THREE.Mesh>(null);
  const wingRightRef = useRef<THREE.Mesh>(null);
  const legRefs = useRef<Array<THREE.Group | null>>([]);
  const variation = useMemo(
    () => getIndividualVariation(hashStringSeed(companion.id)),
    [companion.id],
  );
  const individualSeed = useMemo(
    () => hashStringSeed(companion.id),
    [companion.id],
  );
  const gaitShift = useMemo(() => createGaitWeightShift(), []);
  const earSpring = useRef<FollowThroughState>({ value: 0, velocity: 0 });
  const tailSpring = useRef<FollowThroughState>({ value: 0, velocity: 0 });

  const interactWithPet = useGameStore((s) => s.interactWithPet);

  const stateRef = useRef({
    x: initialPosition[0],
    z: initialPosition[2],
    rotY: (companion.id.charCodeAt(0) % 7) * 0.9,
    state: 'idle' as PetBehaviorState,
    actionTimer: 2.2 + (companion.id.length % 4) * 0.8,
    wanderAngle: (companion.id.charCodeAt(companion.id.length - 1) % 6) * 1.0,
    animPhase: (companion.id.charCodeAt(0) % 10) * 0.7,
    areaId: 'first-meadow' as string,
    hunger: companion.hunger ?? 84,
    thirst: companion.thirst ?? 86,
    energy: companion.energy ?? 88,
    aiLodTimer: 0,
    // 0 = walking on land, 1 = floating on water (ducks only).
    swimBlend: 0,
    careTimer: 6,
    // Fress-/Trinkanimation: verstrichene Zeit, noch nicht in den Store
    // gefluschter Schalenverbrauch, Handfütterung ohne Schale.
    feedElapsed: 0,
    bowlFlush: 0,
    bowlFlushKind: 'food' as 'food' | 'water',
    handFed: false,
  });

  const initialX = initialPosition[0];
  const initialZ = initialPosition[2];
  useEffect(() => {
    const pet = stateRef.current;
    const currentArea = useGameStore.getState().currentArea;
    pet.areaId = currentArea;
    pet.x = initialX;
    pet.z = initialZ;
    pet.hunger = companion.hunger ?? 84;
    pet.thirst = companion.thirst ?? 86;
    pet.energy = companion.energy ?? 88;
    pet.swimBlend =
      companion.type === 'duck' &&
      sampleDuckSwim(currentArea, pet.x, pet.z).swimming
        ? 1
        : 0;

    const y = getAreaHeight(currentArea, pet.x, pet.z);
    updatePetRuntimeState(
      companion.id,
      companion.name,
      companion.type,
      pet.x,
      y,
      pet.z,
      pet.state,
      {
        isWild,
        growthStage: companion.growthStage ?? 'adult',
        hunger: pet.hunger,
        thirst: pet.thirst,
        energy: pet.energy,
        parentIds: companion.parentIds,
      },
    );

    return () => {
      unregisterPetRuntimeState(companion.id);
    };
    // Initial runtime sync only: hunger/thirst/energy are read once here;
    // depending on them would reset the pet's position on every stat change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companion.id, companion.type, initialX, initialZ, isWild]);

  const triggerHappyReaction = (mode: 'pet' | 'play') => {
    playPetSound(companion.type, mode);
    playGentleSurpriseSound(mode === 'play' ? 'wind-bell' : 'chime-soft');
    stateRef.current.state = 'happy';
    stateRef.current.actionTimer = 2.4;
    if (isWild) {
      useGameStore
        .getState()
        .setActionFeedback(
          `${companion.name} spitzt neugierig die Öhrchen und freut sich über deine Ruhe!`,
        );
    } else {
      interactWithPet(companion.id, mode);
    }
  };

  const handlePetClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    const currentState = stateRef.current.state;
    triggerHappyReaction(currentState === 'happy' ? 'play' : 'pet');
  };

  useFrame((state, rawDelta) => {
    const delta = Math.min(rawDelta, 0.08);
    const pet = stateRef.current;
    const t = state.clock.elapsedTime;
    const group = groupRef.current;
    const body = bodyRef.current;
    if (!group || !body) return;

    const store = useGameStore.getState();
    const species = PET_SPECIES_MAP[companion.type];
    const personality = resolvePetPersonality(companion);
    const station = getAreaAnimalStation(store.currentArea);
    const habitat = getPreferredHabitatForSpecies(store.currentArea, companion.type);
    const bowlLevels = store.gardenSave.areaBowlLevels?.[store.currentArea] ?? {
      food: 0.9,
      water: 0.9,
      updatedAt: 0,
    };
    const { resolvedTimeOfDay } = getEffectiveAtmosphereModes(
      store,
      getAtmosphereElapsedSec(),
    );

    // Reposition cleanly if the player switched garden areas
    if (pet.areaId !== store.currentArea) {
      pet.areaId = store.currentArea;
      pet.x = initialPosition[0];
      pet.z = initialPosition[2];
      pet.swimBlend =
        companion.type === 'duck' &&
        sampleDuckSwim(store.currentArea, pet.x, pet.z).swimming
          ? 1
          : 0;
    }
    const isDuck = companion.type === 'duck';

    const runtimeEntry = petRuntimeRegistry.get(companion.id);
    if (runtimeEntry?.pendingAction) {
      const action = runtimeEntry.pendingAction;
      runtimeEntry.pendingAction = null;
      if (action === 'feed') {
        // Leckerbissen aus der Hand: Hunger steigt erst während der
        // Fressanimation (siehe Aufnahme-Schritt unten).
        pet.state = 'eat';
        pet.actionTimer = 3.4;
        pet.feedElapsed = 0;
        pet.handFed = true;
      } else {
        triggerHappyReaction(action);
      }
    }

    if (runtimeEntry?.pendingCare) {
      runtimeEntry.pendingCare = false;
      // Elternfürsorge: Das Jungtier frisst sichtbar aus der Fürsorge
      // heraus; Hunger steigt nur während dieser Animation.
      pet.energy = Math.min(100, pet.energy + 3);
      if (pet.state !== 'eat' && pet.state !== 'drink' && pet.state !== 'sleep') {
        pet.state = 'eat';
        pet.actionTimer = Math.max(pet.actionTimer, 1.8);
        pet.feedElapsed = 0;
        pet.handFed = true;
      }
    }

    const forcedPose =
      store.photoModeActive && store.photoPetPose !== 'auto'
        ? store.photoPetPose
        : null;

    const distToPlayer = Math.hypot(
      characterMotionState.x - pet.x,
      characterMotionState.z - pet.z,
    );

    // Fressen/Trinken: artabhängige Animation; Hunger/Durst und
    // Schalenstand ändern sich nur während der Aufnahme-Phase
    // (Biss/Schlabbern/Picken), nicht beim Kauen oder Schlucken.
    let feedingPose: FeedingPose | null = null;
    if (pet.state === 'eat' || pet.state === 'drink') {
      const mode = pet.state;
      pet.feedElapsed += delta;
      feedingPose = sampleFeedingPose(companion.type, mode, pet.feedElapsed);
      const bowlKind = mode === 'eat' ? 'food' : 'water';
      const step = stepFeedingIntake({
        need: mode === 'eat' ? pet.hunger : pet.thirst,
        bowlLevel: pet.handFed ? null : bowlLevels[bowlKind],
        deltaSec: delta,
        intake: feedingPose.intake,
        needRatePerSec: pet.handFed ? 34 : mode === 'eat' ? 26 : 30,
        bowlRatePerSec: 0.05,
      });
      if (mode === 'eat') {
        pet.hunger = step.need;
        if (pet.handFed) {
          pet.thirst = Math.min(100, pet.thirst + delta * feedingPose.intake * 10);
        }
      } else {
        pet.thirst = step.need;
      }
      // Schalenstand sichtbar und graduell senken, aber Store-Updates
      // bündeln statt pro Frame zu schreiben.
      pet.bowlFlush += step.bowlUsed;
      pet.bowlFlushKind = bowlKind;
      if (pet.bowlFlush >= 0.008) {
        store.consumeAreaBowl(store.currentArea, bowlKind, pet.bowlFlush);
        pet.bowlFlush = 0;
      }
      if (!pet.handFed) {
        const bowl =
          mode === 'eat' ? station.foodBowl : station.waterBowl;
        pet.rotY +=
          normalizeAngleDelta(
            Math.atan2(bowl[0] - pet.x, bowl[1] - pet.z),
            pet.rotY,
          ) * Math.min(1, delta * 6);
      }
      if (step.satiated || step.bowlEmpty) {
        if (pet.bowlFlush > 0) {
          store.consumeAreaBowl(store.currentArea, bowlKind, pet.bowlFlush);
          pet.bowlFlush = 0;
        }
        pet.state = 'idle';
        pet.actionTimer = 2.0;
        pet.handFed = false;
        feedingPose = null;
      }
    } else if (pet.bowlFlush > 0) {
      // Animation endete über den Timer: Restverbrauch noch buchen.
      store.consumeAreaBowl(store.currentArea, pet.bowlFlushKind, pet.bowlFlush);
      pet.bowlFlush = 0;
      pet.handFed = false;
    }

    // Update living needs smoothly
    if (pet.state === 'eat' || pet.state === 'drink') {
      // Bedarf steigt oben aufnahme-synchron; kein passiver Abbau.
    } else if (pet.state === 'sleep') {
      pet.energy = Math.min(100, pet.energy + delta * 8.5);
    } else {
      pet.hunger = Math.max(8, pet.hunger - delta * 0.42);
      pet.thirst = Math.max(8, pet.thirst - delta * 0.48);
      pet.energy = Math.max(
        10,
        pet.energy - delta * (pet.state === 'walk' || pet.state === 'play' ? 0.52 : 0.14),
      );
    }

    // Distance-based AI decision LOD for animals far from player
    pet.aiLodTimer -= delta;
    const canRunDecision = distToPlayer < 14.5 || pet.aiLodTimer <= 0;
    if (pet.aiLodTimer <= 0) {
      pet.aiLodTimer = 0.25;
    }

    let speed = 0;

    if (forcedPose) {
      pet.state = forcedPose;
      const camAngle = Math.atan2(
        state.camera.position.x - pet.x,
        state.camera.position.z - pet.z,
      );
      pet.rotY +=
        normalizeAngleDelta(camAngle, pet.rotY) * Math.min(1, delta * 5);
    } else if (
      runtimeEntry &&
      runtimeEntry.callTargetX !== null &&
      runtimeEntry.callTargetZ !== null
    ) {
      const dx = runtimeEntry.callTargetX - pet.x;
      const dz = runtimeEntry.callTargetZ - pet.z;
      const distToCall = Math.hypot(dx, dz);
      if (distToCall < 0.45) {
        runtimeEntry.callTargetX = null;
        runtimeEntry.callTargetZ = null;
        pet.state = 'happy';
        pet.actionTimer = 2.0;
      } else {
        pet.state = 'walk';
        pet.wanderAngle = Math.atan2(dx, dz);
        speed = species.baseSpeed * personality.speedMultiplier * 1.38;
      }
    } else if (
      isWild &&
      distToPlayer < 2.35 &&
      characterMotionState.horizontalSpeed > 1.75
    ) {
      // Wild animal retreats shyly toward its shelter when Vanessa sprints right up
      pet.state = 'walk';
      pet.wanderAngle = Math.atan2(habitat.x - pet.x, habitat.z - pet.z);
      speed = species.baseSpeed * 1.32;
      pet.actionTimer = 2.2;
    } else {
      pet.actionTimer -= delta;

      // Active bowl/shelter arrival transitions
      const distToWater = Math.hypot(
        station.waterBowl[0] - pet.x,
        station.waterBowl[1] - pet.z,
      );
      const distToFood = Math.hypot(
        station.foodBowl[0] - pet.x,
        station.foodBowl[1] - pet.z,
      );
      const distToHabitat = Math.hypot(habitat.x - pet.x, habitat.z - pet.z);

      const seeksWater =
        pet.thirst < 58 &&
        bowlLevels.water > 0.08 &&
        pet.state !== 'sleep' &&
        pet.state !== 'happy';
      const seeksFood =
        !seeksWater &&
        pet.hunger < 60 &&
        bowlLevels.food > 0.08 &&
        pet.state !== 'sleep' &&
        pet.state !== 'happy';
      const seeksSleep =
        !seeksWater &&
        !seeksFood &&
        shouldSeekSleep(companion.type, resolvedTimeOfDay, pet.energy, isWild) &&
        pet.state !== 'happy';

      if (seeksWater && pet.state !== 'drink') {
        if (distToWater <= 0.46) {
          pet.state = 'drink';
          pet.actionTimer = 3.4;
          pet.feedElapsed = 0;
          pet.handFed = false;
        } else {
          pet.state = 'walk';
          pet.wanderAngle = Math.atan2(
            station.waterBowl[0] - pet.x,
            station.waterBowl[1] - pet.z,
          );
          speed = species.baseSpeed * personality.speedMultiplier * 1.12;
        }
      } else if (seeksFood && pet.state !== 'eat') {
        if (distToFood <= 0.46) {
          pet.state = 'eat';
          pet.actionTimer = 3.6;
          pet.feedElapsed = 0;
          pet.handFed = false;
        } else {
          pet.state = 'walk';
          pet.wanderAngle = Math.atan2(
            station.foodBowl[0] - pet.x,
            station.foodBowl[1] - pet.z,
          );
          speed = species.baseSpeed * personality.speedMultiplier * 1.08;
        }
      } else if (seeksSleep && pet.state !== 'sleep') {
        if (distToHabitat <= 0.65) {
          pet.state = 'sleep';
          pet.actionTimer = 7.5 + Math.random() * 5.0;
        } else {
          pet.state = 'walk';
          pet.wanderAngle = Math.atan2(habitat.x - pet.x, habitat.z - pet.z);
          speed = species.baseSpeed * personality.speedMultiplier * 0.92;
        }
      } else if (canRunDecision && pet.actionTimer <= 0) {
        // Persönlichkeit × Art-Chronotyp × Tageszeit × Energie,
        // inkl. autonomem Spielen (vorher nie von selbst erreicht).
        const nextState = pickAutonomousState(
          autonomousWeights({
            personalityId: personality.id,
            baseWeights: personality.weights,
            type: companion.type,
            timeOfDay: resolvedTimeOfDay,
            energy: pet.energy,
            growthStage: companion.growthStage ?? 'adult',
          }),
          Math.random(),
        );
        if (nextState === 'walk') {
          pet.state = 'walk';
          pet.actionTimer = 2.8 + Math.random() * 4.0;
          if (
            isDuck &&
            (store.currentArea === 'first-meadow' ||
              store.currentArea === 'whispering-brook') &&
            Math.random() < 0.6
          ) {
            // Water-lover: head for a swim spot — a slow circuit point on
            // the pond, the nearest brook channel point, or downstream /
            // into the pool when already afloat.
            let anchorX: number;
            let anchorZ: number;
            if (store.currentArea === 'first-meadow') {
              anchorX = POND_CENTER.x + Math.cos(t * 0.11 + pet.animPhase) * 1.35;
              anchorZ = POND_CENTER.z + Math.sin(t * 0.11 + pet.animPhase) * 0.95;
            } else if (pet.swimBlend > 0.5 && pet.x > 8) {
              anchorX = WHISPERING_BROOK_WATERFALL_POOL.x - 0.8;
              anchorZ = WHISPERING_BROOK_WATERFALL_POOL.z + 0.6;
            } else if (pet.swimBlend > 0.5) {
              anchorX = pet.x - 2.4;
              anchorZ = getWhisperingBrookStreamCenterZ(anchorX);
            } else {
              const metrics = getWhisperingBrookChannelMetrics(pet.x, pet.z);
              anchorX = metrics.nearestX;
              anchorZ = metrics.nearestZ;
            }
            pet.wanderAngle = Math.atan2(anchorX - pet.x, anchorZ - pet.z);
          } else if (
            store.currentArea === 'first-meadow' &&
            species.preferredSpot &&
            Math.random() < 0.42
          ) {
            pet.wanderAngle = Math.atan2(
              species.preferredSpot.x - pet.x,
              species.preferredSpot.z - pet.z,
            );
          } else {
            pet.wanderAngle = Math.random() * Math.PI * 2;
          }
        } else if (nextState === 'forage') {
          pet.state = 'forage';
          pet.actionTimer = 2.6 + Math.random() * 2.8;
        } else if (nextState === 'play') {
          pet.state = 'play';
          pet.actionTimer = 2.2 + Math.random() * 1.8;
        } else if (nextState === 'idle') {
          pet.state = 'idle';
          pet.actionTimer = 2.0 + Math.random() * 3.0;
        } else if (nextState === 'groom') {
          pet.state = 'groom';
          pet.actionTimer = 2.4 + Math.random() * 2.4;
        } else if (nextState === 'sit') {
          pet.state = 'sit';
          pet.actionTimer = 3.5 + Math.random() * 4.5;
        } else {
          pet.state = 'sleep';
          pet.actionTimer = 5.0 + Math.random() * 6.0;
        }
      }

      // Familie & Sozialverhalten (nur Begleiter, nicht Wildtiere):
      // Jungtier folgt dem näheren Elternteil, Eltern bleiben beim
      // Jungtier und füttern/beruhigen es, Partner werben einander.
      const isAdult = (companion.growthStage ?? 'adult') === 'adult';
      const freeToSocialize =
        !isWild &&
        pet.state !== 'happy' &&
        pet.state !== 'sleep' &&
        pet.state !== 'eat' &&
        pet.state !== 'drink';
      const nearestParentRt =
        companion.growthStage === 'juvenile' && companion.parentIds
          ? companion.parentIds
              .map((id) => petRuntimeRegistry.get(id))
              .filter((entry) => entry !== undefined)
              .sort(
                (a, b) =>
                  Math.hypot(a.x - pet.x, a.z - pet.z) -
                  Math.hypot(b.x - pet.x, b.z - pet.z),
              )[0]
          : undefined;
      // Elternfürsorge gilt auch für Wildtiere (Runtime-Registry).
      let juvenileChildRt: ReturnType<typeof petRuntimeRegistry.get>;
      if (
        isAdult &&
        pet.state !== 'happy' &&
        pet.state !== 'sleep' &&
        pet.state !== 'eat' &&
        pet.state !== 'drink'
      ) {
        petRuntimeRegistry.forEach((entry) => {
          if (
            !juvenileChildRt &&
            entry.growthStage === 'juvenile' &&
            entry.parentIds?.includes(companion.id)
          ) {
            juvenileChildRt = entry;
          }
        });
      }
      let socialRt =
        isAdult && companion.partnerId
          ? petRuntimeRegistry.get(companion.partnerId)
          : undefined;
      if (!socialRt && isAdult && !companion.partnerId) {
        petRuntimeRegistry.forEach((entry) => {
          if (
            !socialRt &&
            entry.id !== companion.id &&
            !entry.isWild &&
            entry.type === companion.type &&
            entry.growthStage === 'adult' &&
            Math.hypot(entry.x - pet.x, entry.z - pet.z) <= 2.8
          ) {
            socialRt = entry;
          }
        });
      }
      const broodEgg =
        isAdult && freeToSocialize
          ? (store.personalContent.petEggs ?? []).find(
              (egg) =>
                egg.areaId === store.currentArea &&
                egg.parentIds.includes(companion.id),
            )
          : undefined;
      const socialPhase = (t + pet.animPhase * 3) % 18 < 7;
      pet.careTimer -= delta;

      // Geschwister (gemeinsame Eltern) und nächstes anderes Tier:
      // Jungtiere spielen miteinander, Spielende suchen Gesellschaft.
      let siblingRt: ReturnType<typeof petRuntimeRegistry.get>;
      let nearestOtherRt: ReturnType<typeof petRuntimeRegistry.get>;
      let nearestOtherDist = Infinity;
      petRuntimeRegistry.forEach((entry) => {
        if (entry.id === companion.id) return;
        const d = Math.hypot(entry.x - pet.x, entry.z - pet.z);
        if (d < nearestOtherDist) {
          nearestOtherDist = d;
          nearestOtherRt = entry;
        }
        if (
          companion.parentIds &&
          entry.parentIds?.some((id) => companion.parentIds?.includes(id)) &&
          (!siblingRt ||
            d < Math.hypot(siblingRt.x - pet.x, siblingRt.z - pet.z))
        ) {
          siblingRt = entry;
        }
      });

      if (nearestParentRt && pet.state !== 'sleep' && pet.state !== 'eat' && pet.state !== 'drink') {
        const dp = Math.hypot(nearestParentRt.x - pet.x, nearestParentRt.z - pet.z);
        if (dp > 1.85) {
          pet.state = 'walk';
          pet.wanderAngle = Math.atan2(nearestParentRt.x - pet.x, nearestParentRt.z - pet.z);
          speed = species.baseSpeed * 1.24;
        }
      } else if (juvenileChildRt) {
        // Elternfürsorge: in der Nähe bleiben, zuwenden, füttern/beruhigen.
        const dc = Math.hypot(juvenileChildRt.x - pet.x, juvenileChildRt.z - pet.z);
        if (dc > 2.4) {
          pet.state = 'walk';
          pet.wanderAngle = Math.atan2(juvenileChildRt.x - pet.x, juvenileChildRt.z - pet.z);
          speed = species.baseSpeed * 0.9;
        } else if (dc <= 1.35) {
          pet.state = 'groom';
          pet.rotY +=
            normalizeAngleDelta(
              Math.atan2(juvenileChildRt.x - pet.x, juvenileChildRt.z - pet.z),
              pet.rotY,
            ) * Math.min(1, delta * 5);
          if (pet.careTimer <= 0) {
            pet.careTimer = 14;
            requestPetCare(juvenileChildRt.id);
          }
        }
      } else if (broodEgg) {
        // Brüten: zum Nest zurückkehren und auf dem Ei sitzen.
        const de = Math.hypot(broodEgg.x - pet.x, broodEgg.z - pet.z);
        if (de > 0.42) {
          pet.state = 'walk';
          pet.wanderAngle = Math.atan2(broodEgg.x - pet.x, broodEgg.z - pet.z);
          speed = species.baseSpeed * 0.85;
        } else {
          pet.state = 'sit';
        }
      } else if (
        siblingRt &&
        companion.growthStage !== 'adult' &&
        pet.state !== 'sleep' &&
        pet.state !== 'eat' &&
        pet.state !== 'drink' &&
        pet.state !== 'happy' &&
        socialPhase &&
        Math.hypot(siblingRt.x - pet.x, siblingRt.z - pet.z) <= 4.5
      ) {
        // Geschwister spielen miteinander (Hüpfen zur Schwester/zum Bruder).
        const dsib = Math.hypot(siblingRt.x - pet.x, siblingRt.z - pet.z);
        pet.state = 'play';
        pet.rotY +=
          normalizeAngleDelta(
            Math.atan2(siblingRt.x - pet.x, siblingRt.z - pet.z),
            pet.rotY,
          ) * Math.min(1, delta * 5);
        if (dsib > 1.0) {
          pet.wanderAngle = Math.atan2(siblingRt.x - pet.x, siblingRt.z - pet.z);
          speed = species.baseSpeed * 0.55;
        }
      } else if (
        pet.state === 'play' &&
        nearestOtherRt &&
        nearestOtherDist <= 5 &&
        nearestOtherDist > socialApproachDistance(personality.id)
      ) {
        // Spielendes Tier hüpft auf Gesellschaft zu; der Abstand hängt
        // von der Persönlichkeit ab (verschmust nah, gemütlich fern).
        pet.wanderAngle = Math.atan2(
          nearestOtherRt.x - pet.x,
          nearestOtherRt.z - pet.z,
        );
        speed = species.baseSpeed * 0.5;
      } else if (
        freeToSocialize &&
        isAdult &&
        socialRt &&
        socialPhase &&
        Math.hypot(socialRt.x - pet.x, socialRt.z - pet.z) <= 6.5
      ) {
        const ds = Math.hypot(socialRt.x - pet.x, socialRt.z - pet.z);
        if (ds > 1.15) {
          pet.state = 'walk';
          pet.wanderAngle = Math.atan2(socialRt.x - pet.x, socialRt.z - pet.z);
          speed = species.baseSpeed * 0.72;
        } else {
          pet.state = 'groom';
          pet.rotY +=
            normalizeAngleDelta(
              Math.atan2(socialRt.x - pet.x, socialRt.z - pet.z),
              pet.rotY,
            ) * Math.min(1, delta * 5);
        }
      } else if (
        !isWild &&
        pet.state !== 'happy' &&
        pet.state !== 'play' &&
        pet.state !== 'sleep' &&
        pet.state !== 'eat' &&
        pet.state !== 'drink' &&
        distToPlayer > personality.followDistance
      ) {
        pet.state = 'walk';
        pet.wanderAngle = Math.atan2(
          characterMotionState.x - pet.x,
          characterMotionState.z - pet.z,
        );
        speed = species.baseSpeed * personality.speedMultiplier * 1.18;
      } else if (pet.state === 'walk' && speed === 0) {
        speed = species.baseSpeed * personality.speedMultiplier;
        pet.wanderAngle += (Math.random() - 0.5) * delta * 1.15;
      }
    }

    if (speed > 0 && !forcedPose) {
      // Paddling is a touch slower than waddling, and the brook current
      // carries a swimming duck a little downstream.
      const swimBefore = isDuck
        ? sampleDuckSwim(store.currentArea, pet.x, pet.z, DUCK_SWIM_SCRATCH)
        : null;
      const effectiveSpeed = speed * (1 - 0.18 * pet.swimBlend);
      const drift = swimBefore?.swimming ? 0.35 * pet.swimBlend : 0;
      const nextX =
        pet.x +
        Math.sin(pet.wanderAngle) * effectiveSpeed * delta +
        (swimBefore ? swimBefore.currentVx * drift * delta : 0);
      const nextZ =
        pet.z +
        Math.cos(pet.wanderAngle) * effectiveSpeed * delta +
        (swimBefore ? swimBefore.currentVz * drift * delta : 0);

      resolvePetWorldCollision(
        store.currentArea,
        nextX,
        nextZ,
        species.colliderRadius,
        species.allowShallowPondRim,
        store.gardenSave.decorations,
        PET_COLLISION_OUT,
        store.gardenHouseDoorOpen,
        isDuck,
        pet,
      );

      const movedDist = Math.hypot(
        PET_COLLISION_OUT.x - pet.x,
        PET_COLLISION_OUT.z - pet.z,
      );
      if (movedDist < effectiveSpeed * delta * 0.28) {
        pet.wanderAngle += Math.PI * 0.68;
      }

      pet.x = PET_COLLISION_OUT.x;
      pet.z = PET_COLLISION_OUT.z;

      pet.rotY +=
        normalizeAngleDelta(pet.wanderAngle, pet.rotY) * Math.min(1, delta * 5.5);
    }

    const baseTerrainY = getAreaHeight(store.currentArea, pet.x, pet.z);
    const groundY =
      store.currentArea === 'first-meadow'
        ? getGardenHouseWalkSurfaceHeight(
            pet.x,
            pet.z,
            baseTerrainY,
            HOUSE_BASE_GROUND_Y,
          )
        : getExpandedAreaWalkSurfaceHeight(
            store.currentArea,
            pet.x,
            pet.z,
            baseTerrainY,
            group.position.y,
          );

    // Shore transition: blend between walk surface and floating height so
    // entering/leaving the water reads as wading in, not a teleport.
    let floatY = groundY;
    if (isDuck) {
      const swim = sampleDuckSwim(
        store.currentArea,
        pet.x,
        pet.z,
        DUCK_SWIM_SCRATCH,
      );
      pet.swimBlend = THREE.MathUtils.damp(
        pet.swimBlend,
        swim.swimming ? 1 : 0,
        3.5,
        delta,
      );
      // A resting duck still drifts gently with the brook current.
      if (
        swim.swimming &&
        speed === 0 &&
        pet.state !== 'sleep' &&
        pet.state !== 'eat' &&
        pet.state !== 'drink'
      ) {
        pet.x += swim.currentVx * 0.3 * delta;
        pet.z += swim.currentVz * 0.3 * delta;
      }
      if (pet.swimBlend > 0.001) {
        const bob = Math.sin(t * 2.2 + pet.animPhase) * 0.012;
        floatY = THREE.MathUtils.lerp(
          groundY,
          swim.swimY + bob,
          pet.swimBlend,
        );
      }
    }

    const growthStage = companion.growthStage ?? 'adult';
    const stageScale =
      growthStage === 'juvenile' ? 0.62 : growthStage === 'adolescent' ? 0.81 : 1.0;

    group.position.set(pet.x, floatY, pet.z);
    group.rotation.y = pet.rotY;
    group.scale.setScalar(stageScale * variation.scale);

    updatePetRuntimeState(
      companion.id,
      companion.name,
      companion.type,
      pet.x,
      floatY,
      pet.z,
      pet.state,
      {
        isWild,
        growthStage,
        hunger: pet.hunger,
        thirst: pet.thirst,
        energy: pet.energy,
        parentIds: companion.parentIds,
      },
    );

    pet.animPhase += delta * (speed > 0 ? 11.5 : 3.2);

    let scaleX = 1.0;
    let scaleY = 1.0;
    let scaleZ = 1.0;

    const hopSin = Math.sin(pet.animPhase);
    const isHopAir = hopSin > 0;
    const hopHeight = Math.max(0, hopSin);

    const bounce =
      speed > 0
        ? companion.type === 'rabbit'
          ? hopHeight * 0.15
          : Math.abs(hopSin) *
            (companion.type === 'duck' ? 0.045 * (1 - pet.swimBlend) : 0.065)
        : 0;

    if (pet.state === 'sleep') {
      const sleepBreath = Math.sin(t * 2.1) * 0.032;
      body.position.y = -0.04 + sleepBreath * 0.01;
      body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0, 5, delta);
      body.rotation.z = THREE.MathUtils.damp(body.rotation.z, 0.16, 5, delta);
      scaleY = 0.92 + sleepBreath;
      scaleX = 1.05 - sleepBreath * 0.5;
      scaleZ = 1.05 - sleepBreath * 0.5;
    } else if (pet.state === 'sit') {
      const sitBreath = Math.sin(t * 2.6) * 0.018;
      body.position.y = -0.025;
      body.rotation.x = THREE.MathUtils.damp(body.rotation.x, -0.16, 6, delta);
      body.rotation.z = THREE.MathUtils.damp(body.rotation.z, 0, 5, delta);
      scaleY = 0.95 + sitBreath;
      scaleX = 1.03 - sitBreath * 0.5;
      scaleZ = 1.03 - sitBreath * 0.5;
    } else if (pet.state === 'eat' || pet.state === 'drink') {
      const pose =
        feedingPose ??
        sampleFeedingPose(companion.type, pet.state, pet.feedElapsed);
      body.position.y = -0.015;
      body.rotation.x = THREE.MathUtils.damp(
        body.rotation.x,
        pose.bodyPitch,
        8,
        delta,
      );
      body.rotation.z = THREE.MathUtils.damp(body.rotation.z, 0, 6, delta);
    } else if (pet.state === 'forage') {
      body.position.y = 0;
      body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0.14, 6, delta);
      body.rotation.z = Math.sin(t * 5.2) * 0.04;
    } else if (pet.state === 'happy' || pet.state === 'play') {
      const happyJump = Math.abs(Math.sin(t * 13.5));
      body.position.y = happyJump * 0.16;
      body.rotation.x = THREE.MathUtils.damp(body.rotation.x, -0.08, 6, delta);
      body.rotation.z = Math.sin(t * 7.5) * 0.08;
      if (happyJump > 0.45) {
        scaleY = 1.14;
        scaleX = 0.93;
        scaleZ = 0.93;
      } else {
        scaleY = 0.88;
        scaleX = 1.08;
        scaleZ = 1.08;
      }
    } else {
      body.position.y = bounce;
      if (speed > 0) {
        if (companion.type === 'rabbit') {
          if (isHopAir) {
            scaleY = 1.0 + hopHeight * 0.18;
            scaleX = 1.0 - hopHeight * 0.09;
            scaleZ = 1.0 - hopHeight * 0.09;
            body.rotation.x = -hopHeight * 0.12;
          } else {
            const landingImpact = Math.abs(hopSin);
            scaleY = 1.0 - landingImpact * 0.14;
            scaleX = 1.0 + landingImpact * 0.07;
            scaleZ = 1.0 + landingImpact * 0.07;
            body.rotation.x = landingImpact * 0.08;
          }
        } else if (companion.type === 'duck') {
          // Waddle roll on land eases into a gentle paddling sway afloat.
          const rollAmp = THREE.MathUtils.lerp(0.15, 0.045, pet.swimBlend);
          body.rotation.z = THREE.MathUtils.damp(
            body.rotation.z,
            Math.sin(pet.animPhase) * rollAmp,
            7,
            delta,
          );
          body.rotation.x =
            -0.04 + Math.cos(pet.animPhase) * 0.06 * (1 - pet.swimBlend * 0.6);
        } else {
          body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0, 5, delta);
          body.rotation.z = THREE.MathUtils.damp(
            body.rotation.z,
            Math.sin(pet.animPhase) * 0.04,
            6,
            delta,
          );
        }
      } else {
        const idleBreath =
          (getBreathScale(
            t,
            getGaitProfile(companion.type).breathsPerMinute * variation.breathRate,
            0.015,
          ) - 1);
        scaleY = 1.0 + idleBreath;
        scaleX = 1.0 - idleBreath * 0.5;
        scaleZ = 1.0 - idleBreath * 0.5;
        body.rotation.x = THREE.MathUtils.damp(body.rotation.x, 0, 5, delta);
        body.rotation.z = THREE.MathUtils.damp(body.rotation.z, 0, 5, delta);
      }
    }

    // Gewichtsverlagerung: Rumpf rollt/nickt zur Standbeinseite, Hüfte
    // wandert seitlich; Kopf stabilisiert gegenphasig (siehe unten).
    const gaitIntensity =
      speed > 0 && pet.state !== 'sleep' ? Math.min(1, speed / 0.9) : 0;
    sampleGaitWeightShift(
      pet.animPhase + variation.gaitPhaseOffset,
      gaitIntensity * getGaitProfile(companion.type).weightShiftScale * 0.75,
      gaitShift,
    );
    if (gaitIntensity > 0) {
      body.rotation.z += gaitShift.roll;
      body.rotation.x += gaitShift.pitch;
      body.rotation.y = gaitShift.shoulderYaw;
      body.position.x = gaitShift.hipSway;
      body.position.y += gaitShift.verticalBob;
    } else {
      body.rotation.y = THREE.MathUtils.damp(body.rotation.y, 0, 6, delta);
      body.position.x = THREE.MathUtils.damp(body.position.x, 0, 6, delta);
    }
    // Beine: diagonale Trab-Paare (Katze/Hund), Watschelschritte (Ente).
    for (let li = 0; li < legRefs.current.length; li++) {
      const leg = legRefs.current[li];
      if (!leg) continue;
      const diagonal = li === 0 || li === 3 ? 0 : Math.PI;
      const swing =
        gaitIntensity > 0
          ? Math.sin(pet.animPhase + diagonal) *
            getGaitProfile(companion.type).legSwing *
            gaitIntensity
          : 0;
      leg.rotation.x = THREE.MathUtils.damp(leg.rotation.x, swing, 18, delta);
    }
    scaleX *= variation.bulk;
    scaleZ *= variation.bulk;
    body.scale.x = THREE.MathUtils.damp(body.scale.x, scaleX, 14, delta);
    body.scale.y = THREE.MathUtils.damp(body.scale.y, scaleY, 14, delta);
    body.scale.z = THREE.MathUtils.damp(body.scale.z, scaleZ, 14, delta);

    if (tailRef.current) {
      const wagSpeed =
        pet.state === 'happy' || pet.state === 'eat' ? 18 : speed > 0 ? 10 : 3;
      const wagAmp =
        pet.state === 'happy' || pet.state === 'eat'
          ? 0.42
          : pet.state === 'sleep'
            ? 0.03
            : 0.16;
      const tailTarget =
        Math.sin(t * wagSpeed + pet.animPhase) * wagAmp + gaitShift.roll * 1.6;
      tailRef.current.rotation.y = stepFollowThrough(
        tailSpring.current, tailTarget, 70, 8.5, delta,
      );
    }
    if (earLeftRef.current && earRightRef.current) {
      const earTwitch =
        pet.state === 'sleep'
          ? 0.25
          : Math.sin(t * 4.2 + pet.animPhase * 0.3) * 0.07;
      const earTarget = earTwitch - gaitShift.pitch * 1.8 - bounce * 0.55;
      const earLag = stepFollowThrough(earSpring.current, earTarget, 55, 7, delta);
      earLeftRef.current.rotation.x = -0.1 + earLag;
      earRightRef.current.rotation.x = -0.1 - earLag * 0.7;
    }
    if (wingLeftRef.current && wingRightRef.current) {
      const flap =
        (pet.state === 'happy'
          ? Math.abs(Math.sin(t * 16)) * 0.45
          : speed > 0
            ? Math.sin(pet.animPhase) * 0.08
            : 0) *
        (1 - pet.swimBlend);
      wingLeftRef.current.rotation.z = -0.18 - flap;
      wingRightRef.current.rotation.z = 0.18 + flap;
    }

    if (headRef.current) {
      const headScale = (growthStage === 'juvenile' ? 1.15 : 1.0) * variation.headScale;
      headRef.current.scale.setScalar(headScale);
      const dxP = characterMotionState.x - pet.x;
      const dzP = characterMotionState.z - pet.z;
      const distP = Math.hypot(dxP, dzP);
      let targetHeadYaw = 0;
      let targetHeadPitch = 0;
      let targetHeadRoll = 0;

      if (pet.state === 'sleep') {
        targetHeadPitch = 0.24;
        targetHeadYaw = 0.22;
      } else if (pet.state === 'eat' || pet.state === 'drink') {
        // Artabhängige Biss-/Kau-/Pickbewegung (Kaninchen knabbert,
        // Ente gründelt, Igel schnüffelt-pickt, Hund schlabbert).
        const pose =
          feedingPose ??
          sampleFeedingPose(companion.type, pet.state, pet.feedElapsed);
        targetHeadPitch = pose.headPitch;
        targetHeadYaw = pose.headYaw;
        targetHeadRoll = pose.headRoll;
      } else if (pet.state === 'forage') {
        targetHeadPitch = 0.32 + Math.sin(t * 8.2) * 0.08;
        targetHeadYaw = Math.sin(t * 3.4) * 0.42;
      } else if (pet.state === 'groom') {
        targetHeadPitch = 0.18;
        targetHeadYaw = 0.55;
        targetHeadRoll = Math.sin(t * 7.2) * 0.18;
      } else if (pet.state === 'happy' || pet.state === 'play') {
        targetHeadPitch = -0.16 + Math.sin(t * 9) * 0.1;
        targetHeadRoll = Math.sin(t * 6.5) * 0.14;
      } else if (distP < 3.4 && speed < 0.05) {
        const toPlayerYaw = Math.atan2(dxP, dzP);
        targetHeadYaw = THREE.MathUtils.clamp(
          normalizeAngleDelta(toPlayerYaw, pet.rotY),
          -0.65,
          0.65,
        );
        targetHeadPitch = -0.14;
        targetHeadRoll = Math.sin(t * 1.4 + pet.animPhase * 0.2) * 0.09;
      } else if (speed === 0) {
        targetHeadYaw = Math.sin(t * 0.9 + pet.animPhase * 0.25) * 0.22;
        targetHeadPitch = Math.sin(t * 1.5 + pet.animPhase * 0.4) * 0.06;
      }

      headRef.current.rotation.y = THREE.MathUtils.damp(
        headRef.current.rotation.y,
        targetHeadYaw,
        6,
        delta,
      );
      headRef.current.rotation.x = THREE.MathUtils.damp(
        headRef.current.rotation.x,
        targetHeadPitch,
        6,
        delta,
      );
      headRef.current.rotation.z = THREE.MathUtils.damp(
        headRef.current.rotation.z,
        targetHeadRoll + gaitShift.headCounterRoll,
        6,
        delta,
      );
      headRef.current.position.y =
        (companion.type === 'rabbit' ? 0.315
          : companion.type === 'cat' ? 0.295
          : companion.type === 'dog' ? 0.335
          : companion.type === 'hedgehog' ? 0.105
          : 0.285) + gaitShift.headBob;
    }
  });

  const coatVariant = companion.coatVariant ?? 0;
  const tint = (c: string) => tintCoatColor(c, individualSeed);
  // Kontaktschatten-Radius je Art (Standfläche + etwas Auslauf).
  const contactRadius =
    companion.type === 'dog'
      ? 0.34
      : companion.type === 'hedgehog'
        ? 0.17
        : companion.type === 'duck'
          ? 0.24
          : 0.27;

  return (
    <group ref={groupRef} position={initialPosition} onClick={handlePetClick}>
      <StaticBatch batchKey={`${companion.id}|${companion.type}`}>
      {/* Bodenkontakt: Gruppe sitzt auf Bodenhöhe, der Körper federt
          darüber – der Blob bleibt am Boden und verankert das Tier,
          auch wenn die Shadow-Map zu grob ist oder Schatten aus sind. */}
      <ContactShadowDisc radius={contactRadius} stretchZ={1.25} />
      <mesh visible={false}>
        <sphereGeometry args={[0.52, 8, 8]} />
        <meshBasicMaterial />
      </mesh>

      <group ref={bodyRef} name={STATIC_BATCH_ROOT_NAME}>
        {companion.type === 'rabbit' && (
          <RabbitMesh
            headRef={headRef}
            earLeftRef={earLeftRef}
            earRightRef={earRightRef}
            coatColor={tint(RABBIT_COATS[coatVariant % RABBIT_COATS.length])}
            seed={individualSeed}
          />
        )}
        {companion.type === 'cat' && (
          <CatMesh
            headRef={headRef}
            tailRef={tailRef}
            coatColor={tint(CAT_COATS[coatVariant % CAT_COATS.length])}
            seed={individualSeed}
            legRefs={legRefs}
          />
        )}
        {companion.type === 'dog' && (
          <DogMesh
            headRef={headRef}
            tailRef={tailRef}
            coatColor={tint(DOG_COATS[coatVariant % DOG_COATS.length])}
            seed={individualSeed}
            legRefs={legRefs}
          />
        )}
        {companion.type === 'hedgehog' && (
          <HedgehogMesh
            headRef={headRef}
            coatColor={tint(HEDGEHOG_COATS[coatVariant % HEDGEHOG_COATS.length])}
            seed={individualSeed}
          />
        )}
        {companion.type === 'duck' && (
          <DuckMesh
            headRef={headRef}
            wingLeftRef={wingLeftRef}
            wingRightRef={wingRightRef}
            bodyColor={tint(DUCK_BODY_COATS[coatVariant % DUCK_BODY_COATS.length])}
            seed={individualSeed}
            legRefs={legRefs}
            headColor={tint(DUCK_HEAD_COATS[coatVariant % DUCK_HEAD_COATS.length])}
          />
        )}
      </group>
      </StaticBatch>
    </group>
  );
}

function createRabbitHeadGeometry(): THREE.BufferGeometry {
  // Contoured cranium tapering into full soft cheeks and rounded muzzle bridge
  const pts = [
    new THREE.Vector2(0.0, -0.115),
    new THREE.Vector2(0.095, -0.088),
    new THREE.Vector2(0.116, -0.025),
    new THREE.Vector2(0.104, 0.042),
    new THREE.Vector2(0.078, 0.092),
    new THREE.Vector2(0.046, 0.122),
    new THREE.Vector2(0.0, 0.132),
  ];
  const g = new THREE.LatheGeometry(pts, radialSegs());
  applyArcLengthLatheUvs(g, pts);
  g.scale(1.02, 1.0, 0.9);
  g.rotateX(Math.PI / 2 + 0.12);
  g.computeVertexNormals();
  return g;
}

function createRabbitHindLegGeometry(): THREE.BufferGeometry {
  // Muscular folded haunch blending seamlessly into elongated grounded hind foot (pivot near hip)
  const haunchPts = [
    new THREE.Vector2(0.0, -0.075),
    new THREE.Vector2(0.046, -0.056),
    new THREE.Vector2(0.054, 0.0),
    new THREE.Vector2(0.042, 0.052),
    new THREE.Vector2(0.0, 0.072),
  ];
  const haunch = new THREE.LatheGeometry(haunchPts, 14);
  applyArcLengthLatheUvs(haunch, haunchPts);
  haunch.scale(0.68, 1.0, 1.15);
  haunch.translate(0, 0.088, -0.058);

  const footPts = [
    new THREE.Vector2(0.0, -0.072),
    new THREE.Vector2(0.024, -0.055),
    new THREE.Vector2(0.032, 0.0),
    new THREE.Vector2(0.028, 0.052),
    new THREE.Vector2(0.016, 0.076),
    new THREE.Vector2(0.0, 0.084),
  ];
  const foot = new THREE.LatheGeometry(footPts, 12);
  applyArcLengthLatheUvs(foot, footPts);
  foot.scale(0.88, 1.0, 0.52);
  foot.rotateX(Math.PI / 2);
  foot.translate(0, 0.018, -0.01);

  const merged = mergeGeometries([haunch.toNonIndexed(), foot.toNonIndexed()], false);
  haunch.dispose();
  foot.dispose();
  merged.computeVertexNormals();
  return merged;
}

function createTaperedLimbGeometry(
  topR: number,
  midR: number,
  ankleR: number,
  height: number,
  pawLen: number,
): THREE.BufferGeometry {
  const half = height * 0.5;
  const pts = [
    new THREE.Vector2(0.0, -half),
    new THREE.Vector2(ankleR * 1.15, -half + 0.008),
    new THREE.Vector2(ankleR, -half + height * 0.25),
    new THREE.Vector2(midR, 0.0),
    new THREE.Vector2(topR, half - 0.015),
    new THREE.Vector2(0.0, half),
  ];
  const leg = new THREE.LatheGeometry(pts, 14);
  applyArcLengthLatheUvs(leg, pts);

  const pawPts = [
    new THREE.Vector2(0.0, -pawLen * 0.45),
    new THREE.Vector2(ankleR * 1.18, -pawLen * 0.2),
    new THREE.Vector2(ankleR * 1.28, pawLen * 0.15),
    new THREE.Vector2(ankleR * 0.95, pawLen * 0.48),
    new THREE.Vector2(0.0, pawLen * 0.58),
  ];
  const paw = new THREE.LatheGeometry(pawPts, 12);
  applyArcLengthLatheUvs(paw, pawPts);
  paw.scale(0.95, 1.0, 0.62);
  paw.rotateX(Math.PI / 2);
  // Paw-Unterkante bündig ans Beinende (-half): vertikaler Paw-Radius ist
  // max. Profilradius (ankleR * 1.28) * z-Abflachung 0.62. Mit dem alten
  // Offset ankleR * 0.55 sank die Pfote 3-5 mm unter das Beinende/Boden.
  paw.translate(0, -half + ankleR * 1.28 * 0.62, pawLen * 0.25);

  const merged = mergeGeometries([leg.toNonIndexed(), paw.toNonIndexed()], false);
  leg.dispose();
  paw.dispose();
  merged.computeVertexNormals();
  return merged;
}

function createCatHeadGeometry(): THREE.BufferGeometry {
  // Sculpted feline skull with fuller cheeks and gently tapered chin/muzzle
  const pts = [
    new THREE.Vector2(0.0, -0.102),
    new THREE.Vector2(0.088, -0.076),
    new THREE.Vector2(0.112, -0.015),
    new THREE.Vector2(0.098, 0.042),
    new THREE.Vector2(0.068, 0.084),
    new THREE.Vector2(0.038, 0.108),
    new THREE.Vector2(0.0, 0.116),
  ];
  const g = new THREE.LatheGeometry(pts, radialSegs());
  applyArcLengthLatheUvs(g, pts);
  g.scale(1.06, 1.0, 0.92);
  g.rotateX(Math.PI / 2 + 0.06);
  g.computeVertexNormals();
  return g;
}

function createDogHeadGeometry(): THREE.BufferGeometry {
  // Retriever cranium with distinct brow stop flowing into a strong tapered muzzle
  const pts = [
    new THREE.Vector2(0.0, -0.125),
    new THREE.Vector2(0.105, -0.092),
    new THREE.Vector2(0.128, -0.02),
    new THREE.Vector2(0.116, 0.048),
    new THREE.Vector2(0.082, 0.095),
    new THREE.Vector2(0.064, 0.135),
    new THREE.Vector2(0.048, 0.165),
    new THREE.Vector2(0.0, 0.178),
  ];
  const g = new THREE.LatheGeometry(pts, radialSegs());
  applyArcLengthLatheUvs(g, pts);
  g.scale(1.02, 1.0, 0.92);
  g.rotateX(Math.PI / 2 + 0.08);
  g.computeVertexNormals();
  return g;
}

function createPetBellGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.018),
    new THREE.Vector2(0.017, -0.016),
    new THREE.Vector2(0.02, -0.008),
    new THREE.Vector2(0.016, 0.004),
    new THREE.Vector2(0.011, 0.013),
    new THREE.Vector2(0.0, 0.017),
  ];
  const g = new THREE.LatheGeometry(pts, 14);
  g.computeVertexNormals();
  return g;
}

function createDogTagGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.018);
  shape.quadraticCurveTo(0.017, -0.016, 0.017, 0);
  shape.quadraticCurveTo(0.017, 0.016, 0, 0.018);
  shape.quadraticCurveTo(-0.017, 0.016, -0.017, 0);
  shape.quadraticCurveTo(-0.017, -0.016, 0, -0.018);
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.005,
    bevelEnabled: true,
    bevelThickness: 0.0015,
    bevelSize: 0.0015,
    bevelSegments: 2,
  });
  g.translate(0, 0, -0.0025);
  g.computeVertexNormals();
  return g;
}

function radialSegs(): number {
  const caps = getGraphicsCapabilities();
  return caps.isSoftwareGl || caps.deviceTier === 'low'
    ? 16
    : caps.isMobile
      ? 22
      : 30;
}

function createRabbitBodyGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.175),
    new THREE.Vector2(0.095, -0.155),
    new THREE.Vector2(0.145, -0.09),
    new THREE.Vector2(0.15, -0.01),
    new THREE.Vector2(0.125, 0.08),
    new THREE.Vector2(0.095, 0.14),
    new THREE.Vector2(0.0, 0.165),
  ];
  const g = new THREE.LatheGeometry(pts, radialSegs());
  applyArcLengthLatheUvs(g, pts);
  g.scale(0.95, 1.0, 0.88);
  g.rotateX(Math.PI * 0.42);
  g.computeVertexNormals();
  return g;
}

function createRabbitEarGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.018, 0.025),
    new THREE.Vector2(0.032, 0.095),
    new THREE.Vector2(0.028, 0.165),
    new THREE.Vector2(0.014, 0.205),
    new THREE.Vector2(0.0, 0.218),
  ];
  const g = new THREE.LatheGeometry(pts, Math.max(14, radialSegs() - 6));
  applyArcLengthLatheUvs(g, pts);
  g.scale(1.0, 1.0, 0.48);
  g.computeVertexNormals();
  return g;
}

function createRabbitTailGeometry(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(0.052, 2);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const n = 1 + 0.12 * Math.sin(x * 45 + y * 38) * Math.cos(z * 42);
    pos.setXYZ(i, x * n, y * n, z * n);
  }
  g.computeVertexNormals();
  return g;
}

function createCatBodyGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.195),
    new THREE.Vector2(0.075, -0.175),
    new THREE.Vector2(0.118, -0.11),
    new THREE.Vector2(0.105, -0.01),
    new THREE.Vector2(0.114, 0.095),
    new THREE.Vector2(0.096, 0.16),
    new THREE.Vector2(0.0, 0.185),
  ];
  const g = new THREE.LatheGeometry(pts, radialSegs());
  applyArcLengthLatheUvs(g, pts);
  g.scale(0.92, 1.0, 0.96);
  g.rotateX(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

function createCatEarGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.038, 0);
  shape.quadraticCurveTo(-0.032, 0.052, 0, 0.094);
  shape.quadraticCurveTo(0.032, 0.052, 0.038, 0);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
  });
  g.translate(0, 0, -0.009);
  normalizeShapeUvs(g, FUR_TILE_METERS);
  g.computeVertexNormals();
  return g;
}

function createCatTailGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.06, -0.08),
    new THREE.Vector3(0, 0.16, -0.13),
    new THREE.Vector3(0, 0.26, -0.11),
    new THREE.Vector3(0, 0.31, -0.16),
  ]);
  const g = new THREE.TubeGeometry(curve, 18, 1, 10, false);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i <= 18; i++) {
    const t = i / 18;
    const c = curve.getPointAt(t);
    const r = THREE.MathUtils.lerp(0.025, 0.014, t);
    for (let j = 0; j < 11; j++) {
      const idx = i * 11 + j;
      pos.setXYZ(
        idx,
        c.x + (pos.getX(idx) - c.x) * r,
        c.y + (pos.getY(idx) - c.y) * r,
        c.z + (pos.getZ(idx) - c.z) * r,
      );
    }
  }
  orientTubeUvsAlongLength(g, 2, 1);
  g.computeVertexNormals();
  return g;
}

function createDogBodyGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.225),
    new THREE.Vector2(0.095, -0.205),
    new THREE.Vector2(0.142, -0.12),
    new THREE.Vector2(0.134, -0.01),
    new THREE.Vector2(0.148, 0.105),
    new THREE.Vector2(0.125, 0.18),
    new THREE.Vector2(0.0, 0.215),
  ];
  const g = new THREE.LatheGeometry(pts, radialSegs());
  applyArcLengthLatheUvs(g, pts);
  g.scale(0.94, 1.0, 0.98);
  g.rotateX(Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

function createDogEarGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.012);
  shape.bezierCurveTo(0.032, 0.012, 0.044, -0.028, 0.038, -0.095);
  shape.bezierCurveTo(0.032, -0.135, 0.008, -0.145, -0.008, -0.13);
  shape.bezierCurveTo(-0.026, -0.108, -0.028, -0.032, 0, 0.012);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.018,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.007,
    bevelSegments: 2,
  });
  g.rotateY(Math.PI / 2);
  g.translate(-0.009, 0, 0);
  normalizeShapeUvs(g, FUR_TILE_METERS);
  g.computeVertexNormals();
  return g;
}

function createDogTailGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.055, -0.065),
    new THREE.Vector3(0, 0.135, -0.115),
    new THREE.Vector3(0, 0.205, -0.125),
  ]);
  const g = new THREE.TubeGeometry(curve, 14, 1, 10, false);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i <= 14; i++) {
    const t = i / 14;
    const c = curve.getPointAt(t);
    const r = THREE.MathUtils.lerp(0.03, 0.016, t);
    for (let j = 0; j < 11; j++) {
      const idx = i * 11 + j;
      pos.setXYZ(
        idx,
        c.x + (pos.getX(idx) - c.x) * r,
        c.y + (pos.getY(idx) - c.y) * r,
        c.z + (pos.getZ(idx) - c.z) * r,
      );
    }
  }
  orientTubeUvsAlongLength(g, 2, 1);
  g.computeVertexNormals();
  return g;
}

function createHedgehogMantleGeometry(): THREE.BufferGeometry {
  // Asymmetric hedgehog silhouette: plump rounded rump (-Z), tapered brow hood (+Z), flat belly skirt
  const g = new THREE.IcosahedronGeometry(0.155, 3);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const quillMask = y > -0.02 ? 1 : 0.18;
    const n =
      1 +
      quillMask *
        (0.062 * Math.sin(x * 64 + z * 58) + 0.042 * Math.cos(y * 74 - x * 46));
    const frontTaper = z > 0 ? 1 - (z / 0.155) * 0.22 : 1 + (-z / 0.155) * 0.08;
    const yScale = y < 0 ? 0.44 : 0.94;
    pos.setXYZ(i, x * n * 0.98 * frontTaper, y * yScale * n, z * n * 1.18);
  }
  g.computeVertexNormals();
  return g;
}

function createHedgehogHeadGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.055),
    new THREE.Vector2(0.088, -0.04),
    new THREE.Vector2(0.082, 0.005),
    new THREE.Vector2(0.056, 0.055),
    new THREE.Vector2(0.024, 0.095),
    new THREE.Vector2(0.0, 0.11),
  ];
  const g = new THREE.LatheGeometry(pts, radialSegs());
  applyArcLengthLatheUvs(g, pts);
  g.scale(0.95, 1.0, 0.88);
  g.rotateX(Math.PI / 2 + 0.08);
  g.computeVertexNormals();
  return g;
}

function createHedgehogEarGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.018, -0.01);
  shape.bezierCurveTo(-0.024, 0.015, -0.01, 0.032, 0.006, 0.028);
  shape.bezierCurveTo(0.022, 0.024, 0.022, -0.005, 0.012, -0.014);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.006,
    bevelEnabled: true,
    bevelThickness: 0.003,
    bevelSize: 0.003,
    bevelSegments: 2,
  });
  g.translate(0, 0, -0.003);
  normalizeShapeUvs(g, FUR_TILE_METERS);
  g.computeVertexNormals();
  return g;
}

function createDuckBodyGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, -0.21),
    new THREE.Vector2(0.032, -0.175),
    new THREE.Vector2(0.088, -0.12),
    new THREE.Vector2(0.132, -0.035),
    new THREE.Vector2(0.13, 0.055),
    new THREE.Vector2(0.098, 0.125),
    new THREE.Vector2(0.052, 0.165),
    new THREE.Vector2(0.0, 0.178),
  ];
  const g = new THREE.LatheGeometry(pts, radialSegs());
  applyArcLengthLatheUvs(g, pts);
  g.scale(0.92, 1.0, 0.82);
  g.rotateX(Math.PI / 2 - 0.12);
  g.computeVertexNormals();
  return g;
}

function createDuckNeckHeadGeometry(): THREE.BufferGeometry {
  // Continuous sinuous S-curve neck flowing into sculpted waterfowl head
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -0.095, -0.02),
    new THREE.Vector3(0, -0.048, -0.016),
    new THREE.Vector3(0, -0.005, -0.005),
    new THREE.Vector3(0, 0.01, 0.006),
  ]);
  const neck = new THREE.TubeGeometry(curve, 12, 1, 14, false);
  const nPos = neck.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i <= 12; i++) {
    const t = i / 12;
    const c = curve.getPointAt(t);
    const r = THREE.MathUtils.lerp(0.062, 0.048, t);
    for (let j = 0; j < 15; j++) {
      const idx = i * 15 + j;
      nPos.setXYZ(
        idx,
        c.x + (nPos.getX(idx) - c.x) * r,
        c.y + (nPos.getY(idx) - c.y) * r,
        c.z + (nPos.getZ(idx) - c.z) * r,
      );
    }
  }

  const headPts = [
    new THREE.Vector2(0.0, -0.078),
    new THREE.Vector2(0.058, -0.062),
    new THREE.Vector2(0.08, -0.015),
    new THREE.Vector2(0.076, 0.032),
    new THREE.Vector2(0.052, 0.068),
    new THREE.Vector2(0.0, 0.084),
  ];
  const head = new THREE.LatheGeometry(headPts, 20);
  applyArcLengthLatheUvs(head, headPts);
  head.scale(0.94, 1.0, 0.9);
  head.rotateX(Math.PI / 2 - 0.1);
  head.translate(0, 0.004, 0.006);

  const merged = mergeGeometries([neck.toNonIndexed(), head.toNonIndexed()], false);
  neck.dispose();
  head.dispose();
  merged.computeVertexNormals();
  return merged;
}

function createDuckWingGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.03);
  shape.bezierCurveTo(-0.04, 0.045, -0.13, 0.03, -0.175, -0.015);
  shape.bezierCurveTo(-0.145, -0.048, -0.055, -0.062, 0, -0.045);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.01,
    bevelSize: 0.008,
    bevelSegments: 3,
  });
  g.rotateY(Math.PI / 2);
  g.translate(-0.011, 0, 0);
  normalizeShapeUvs(g, 0.1);
  g.computeVertexNormals();
  return g;
}

function createDuckBillGeometry(): THREE.BufferGeometry {
  const pts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.034, 0.008),
    new THREE.Vector2(0.031, 0.042),
    new THREE.Vector2(0.025, 0.072),
    new THREE.Vector2(0.0, 0.088),
  ];
  const g = new THREE.LatheGeometry(pts, Math.max(14, radialSegs() - 6));
  applyArcLengthLatheUvs(g, pts);
  g.scale(1.1, 1.0, 0.4);
  g.rotateX(Math.PI / 2 + 0.04);
  g.computeVertexNormals();
  return g;
}

function createDuckFootGeometry(): THREE.BufferGeometry {
  // 3-toed webbed waterfowl foot
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.006);
  shape.lineTo(-0.034, 0.048);
  shape.quadraticCurveTo(-0.016, 0.04, 0, 0.056);
  shape.quadraticCurveTo(0.016, 0.04, 0.034, 0.048);
  shape.lineTo(0.006, -0.006);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: 0.005,
    bevelEnabled: true,
    bevelThickness: 0.002,
    bevelSize: 0.002,
    bevelSegments: 2,
  });
  // Shape-+Y (Zehen) muss nach +Z (vorn) zeigen: rotateX(+PI/2) bildet
  // +Y auf +Z ab (rotateX(-PI/2) zeigte die Zehen rückwärts). Die
  // Extrusionstiefe liegt danach unter y=0, daher um die Tiefe anheben,
  // damit die Sohle wie zuvor knapp über dem Boden liegt.
  g.rotateX(Math.PI / 2);
  g.translate(0, 0.005, 0);
  g.computeVertexNormals();
  return g;
}

interface PetGeometryBank {
  rabbitBody: THREE.BufferGeometry;
  rabbitHead: THREE.BufferGeometry;
  rabbitHindLeg: THREE.BufferGeometry;
  rabbitFrontLeg: THREE.BufferGeometry;
  rabbitEar: THREE.BufferGeometry;
  rabbitTail: THREE.BufferGeometry;
  catBody: THREE.BufferGeometry;
  catHead: THREE.BufferGeometry;
  catLeg: THREE.BufferGeometry;
  catEar: THREE.BufferGeometry;
  catTail: THREE.BufferGeometry;
  petBell: THREE.BufferGeometry;
  dogBody: THREE.BufferGeometry;
  dogHead: THREE.BufferGeometry;
  dogLeg: THREE.BufferGeometry;
  dogEar: THREE.BufferGeometry;
  dogTail: THREE.BufferGeometry;
  dogTag: THREE.BufferGeometry;
  hedgehogMantle: THREE.BufferGeometry;
  hedgehogHead: THREE.BufferGeometry;
  hedgehogEar: THREE.BufferGeometry;
  hedgehogLeg: THREE.BufferGeometry;
  duckBody: THREE.BufferGeometry;
  duckNeckHead: THREE.BufferGeometry;
  duckWing: THREE.BufferGeometry;
  duckBill: THREE.BufferGeometry;
  duckFoot: THREE.BufferGeometry;
}

let cachedPetGeometryBank: PetGeometryBank | null = null;
function getPetGeometryBank(): PetGeometryBank {
  if (cachedPetGeometryBank) return cachedPetGeometryBank;
  cachedPetGeometryBank = {
    rabbitBody: createRabbitBodyGeometry(),
    rabbitHead: createRabbitHeadGeometry(),
    rabbitHindLeg: createRabbitHindLegGeometry(),
    rabbitFrontLeg: createTaperedLimbGeometry(0.03, 0.025, 0.022, 0.095, 0.046),
    rabbitEar: createRabbitEarGeometry(),
    rabbitTail: createRabbitTailGeometry(),
    catBody: createCatBodyGeometry(),
    catHead: createCatHeadGeometry(),
    catLeg: createTaperedLimbGeometry(0.036, 0.028, 0.024, 0.145, 0.056),
    catEar: createCatEarGeometry(),
    catTail: createCatTailGeometry(),
    petBell: createPetBellGeometry(),
    dogBody: createDogBodyGeometry(),
    dogHead: createDogHeadGeometry(),
    dogLeg: createTaperedLimbGeometry(0.044, 0.034, 0.029, 0.165, 0.066),
    dogEar: createDogEarGeometry(),
    dogTail: createDogTailGeometry(),
    dogTag: createDogTagGeometry(),
    hedgehogMantle: createHedgehogMantleGeometry(),
    hedgehogHead: createHedgehogHeadGeometry(),
    hedgehogEar: createHedgehogEarGeometry(),
    hedgehogLeg: createTaperedLimbGeometry(0.022, 0.018, 0.017, 0.042, 0.036),
    duckBody: createDuckBodyGeometry(),
    duckNeckHead: createDuckNeckHeadGeometry(),
    duckWing: createDuckWingGeometry(),
    duckBill: createDuckBillGeometry(),
    duckFoot: createDuckFootGeometry(),
  };
  return cachedPetGeometryBank;
}

function PetEyes({
  y,
  z,
  spacing = 0.05,
  irisColor = '#3f2e22',
  seed = 1,
  pupilShape = 'round',
  radius = 0.019,
}: {
  y: number;
  z: number;
  spacing?: number;
  irisColor?: string;
  seed?: number;
  pupilShape?: PupilShape;
  radius?: number;
}) {
  return (
    <AnimalEyes
      y={y}
      z={z}
      spacing={spacing}
      irisColor={irisColor}
      seed={seed}
      pupilShape={pupilShape}
      radius={radius}
    />
  );
}

function RabbitMesh({
  headRef,
  earLeftRef,
  earRightRef,
  coatColor = '#f5f0e4',
  seed = 1,
}: {
  headRef: React.RefObject<THREE.Group | null>;
  earLeftRef: React.RefObject<THREE.Mesh | null>;
  earRightRef: React.RefObject<THREE.Mesh | null>;
  coatColor?: string;
  seed?: number;
}) {
  const furTex = furSurfaceProps(0.92, 0.34);
  const furTexSmall = furSurfaceProps(0.3, 0.2);
  const innerEarTex = creatureSurfaceProps('skin', 2, 2);
  const bank = useMemo(() => getPetGeometryBank(), []);

  return (
    <group>
      {/* Sculpted hare-to-shoulder rabbit body */}
      <mesh geometry={bank.rabbitBody} position={[0, 0.155, -0.01]} castShadow>
        <meshPhysicalMaterial
          {...furTex}
          color={coatColor}
          sheen={0.42}
          sheenRoughness={0.78}
        />
      </mesh>

      <AnimalCoatFlakes radii={[0.145, 0.14, 0.17]} position={[0, 0.165, -0.01]} color={coatColor} seed={seed} flakeLength={0.04} />
      {/* Contoured chest bib integrated smoothly into front torso */}
      <mesh position={[0, 0.145, 0.072]} rotation={[0.45, 0, 0]} scale={[0.72, 0.78, 0.52]}>
        <sphereGeometry args={[0.1, 14, 10]} />
        <meshPhysicalMaterial {...furTexSmall} color="#fcf8f0" sheen={0.4} />
      </mesh>

      {/* Articulated folded hind haunches & grounded front forelegs */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh geometry={bank.rabbitHindLeg} position={[side * 0.092, 0, -0.015]} castShadow>
            <meshPhysicalMaterial {...furTex} color={coatColor} sheen={0.36} />
          </mesh>
          <mesh geometry={bank.rabbitFrontLeg} position={[side * 0.056, 0.048, 0.118]} castShadow>
            <meshPhysicalMaterial {...furTexSmall} color="#faf6ee" sheen={0.35} />
          </mesh>
        </group>
      ))}

      <group ref={headRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.315, 0.12]}>
        {/* Continuous contoured rabbit skull & soft muzzle */}
        <mesh geometry={bank.rabbitHead} castShadow>
          <meshPhysicalMaterial
            {...furTex}
            color={coatColor}
            sheen={0.42}
            sheenRoughness={0.78}
          />
        </mesh>
        <PetEyes y={0.022} z={0.095} spacing={0.052} irisColor="#4d3228" seed={seed} pupilShape="horizontal" />
        <mesh position={[0, -0.008, 0.122]} scale={[1.15, 0.82, 0.8]}>
          <sphereGeometry args={[0.014, 10, 8]} />
          <meshPhysicalMaterial {...innerEarTex} color="#e69da6" roughness={0.7} clearcoat={0.35} />
        </mesh>

        <AnimalWhiskers position={[0, -0.014, 0.105]} length={0.085} />
        {/* Sculpted pinched ears with soft pink inner shell */}
        <mesh
          ref={earLeftRef} name={STATIC_BATCH_ROOT_NAME}
          geometry={bank.rabbitEar}
          position={[-0.044, 0.075, -0.032]}
          rotation={[-0.1, 0.12, 0.12]}
          castShadow
        >
          <meshPhysicalMaterial {...furTexSmall} color={coatColor} sheen={0.36} />
        </mesh>
        <mesh
          geometry={bank.rabbitEar}
          position={[-0.044, 0.085, -0.024]}
          rotation={[-0.1, 0.12, 0.12]}
          scale={[0.58, 0.82, 0.3]}
        >
          <meshPhysicalMaterial {...innerEarTex} color="#f0bcc2" sheen={0.25} sheenColor="#ffd9de" />
        </mesh>
        <mesh
          ref={earRightRef} name={STATIC_BATCH_ROOT_NAME}
          geometry={bank.rabbitEar}
          position={[0.044, 0.075, -0.032]}
          rotation={[-0.1, -0.12, -0.12]}
          castShadow
        >
          <meshPhysicalMaterial {...furTexSmall} color={coatColor} sheen={0.36} />
        </mesh>
        <mesh
          geometry={bank.rabbitEar}
          position={[0.044, 0.085, -0.024]}
          rotation={[-0.1, -0.12, -0.12]}
          scale={[0.58, 0.82, 0.3]}
        >
          <meshPhysicalMaterial {...innerEarTex} color="#f0bcc2" sheen={0.25} sheenColor="#ffd9de" />
        </mesh>
      </group>

      {/* Fluffy pom-pom tail */}
      <mesh geometry={bank.rabbitTail} position={[0, 0.145, -0.185]} castShadow>
        <meshPhysicalMaterial {...furTexSmall} color="#f1e8d8" sheen={0.45} />
      </mesh>
    </group>
  );
}

function CatMesh({
  headRef,
  tailRef,
  coatColor = '#df8c3d',
  seed = 1,
  legRefs,
}: {
  headRef: React.RefObject<THREE.Group | null>;
  tailRef: React.RefObject<THREE.Mesh | null>;
  coatColor?: string;
  seed?: number;
  legRefs?: React.RefObject<Array<THREE.Group | null>>;
}) {
  const furTex = furSurfaceProps(0.72, 0.38);
  const furTexSmall = furSurfaceProps(0.3, 0.2);
  const innerEarTex = creatureSurfaceProps('skin', 2, 2);
  const collarTex = creatureSurfaceProps('leather', 3, 1);
  const metalTex = getProceduralTextureSet('metal', 1, 1);
  const bank = useMemo(() => getPetGeometryBank(), []);

  return (
    <group>
      {/* Sinuous sculpted feline torso */}
      <mesh geometry={bank.catBody} position={[0, 0.165, 0]} castShadow>
        <meshPhysicalMaterial
          {...furTex}
          color={coatColor}
          sheen={0.4}
          sheenRoughness={0.72}
        />
      </mesh>

      <AnimalCoatFlakes radii={[0.11, 0.105, 0.185]} position={[0, 0.175, -0.01]} color={coatColor} seed={seed} flakeLength={0.034} />
      {/* Cream chest bib integrated smoothly into front shoulders */}
      <mesh position={[0, 0.165, 0.125]} rotation={[0.4, 0, 0]} scale={[0.72, 0.82, 0.56]}>
        <sphereGeometry args={[0.088, 14, 10]} />
        <meshPhysicalMaterial {...furTexSmall} color="#f9ebd2" sheen={0.38} />
      </mesh>

      {/* Four sculpted tapered feline limbs & contoured paws */}
      {[
        [-0.068, 0.075, 0.105],
        [0.068, 0.075, 0.105],
        [-0.074, 0.075, -0.11],
        [0.074, 0.075, -0.11],
      ].map(([x, y, z], idx) => (
        <group
          key={idx}
          position={[x, y, z]}
          name={STATIC_BATCH_ROOT_NAME} ref={(node) => {
            if (legRefs) legRefs.current[idx] = node;
          }}
        >
          <mesh geometry={bank.catLeg} castShadow>
            <meshPhysicalMaterial {...furTexSmall} color={coatColor} sheen={0.34} />
          </mesh>
        </group>
      ))}

      {/* Collar, hanging ring & sculpted brass bell */}
      <mesh position={[0, 0.21, 0.128]} rotation={[Math.PI / 2.2, 0, 0]}>
        <torusGeometry args={[0.102, 0.015, 8, 20]} />
        <meshPhysicalMaterial {...collarTex} color="#b94d3b" clearcoat={0.18} />
      </mesh>
      <mesh position={[0, 0.194, 0.228]}>
        <torusGeometry args={[0.008, 0.0025, 6, 12]} />
        <meshStandardMaterial color="#e6ba55" normalMap={metalTex.normalMap} normalScale={new THREE.Vector2(0.1, 0.1)} roughness={0.24} metalness={0.85} />
      </mesh>
      <mesh geometry={bank.petBell} position={[0, 0.172, 0.228]}>
        <meshStandardMaterial color="#e6ba55" normalMap={metalTex.normalMap} normalScale={new THREE.Vector2(0.1, 0.1)} roughness={0.24} metalness={0.85} />
      </mesh>

      <group ref={headRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.295, 0.155]}>
        <mesh geometry={bank.catHead} castShadow>
          <meshPhysicalMaterial {...furTex} color={coatColor} sheen={0.4} />
        </mesh>
        <PetEyes y={0.018} z={0.088} spacing={0.044} irisColor="#5c8a47" seed={seed} pupilShape="slit" radius={0.021} />
        <mesh position={[0, -0.012, 0.112]} scale={[1.1, 0.8, 0.7]}>
          <sphereGeometry args={[0.014, 10, 8]} />
          <meshPhysicalMaterial {...innerEarTex} color="#e09498" roughness={0.7} clearcoat={0.4} />
        </mesh>
        <AnimalWhiskers position={[0, -0.018, 0.1]} length={0.11} />
        {/* Sculpted beveled feline ears */}
        <mesh
          geometry={bank.catEar}
          position={[-0.062, 0.072, -0.015]}
          rotation={[0.08, -0.22, 0.26]}
          castShadow
        >
          <meshPhysicalMaterial {...furTexSmall} color={coatColor} sheen={0.32} />
        </mesh>
        <mesh
          geometry={bank.catEar}
          position={[-0.061, 0.075, -0.006]}
          rotation={[0.08, -0.22, 0.26]}
          scale={[0.56, 0.65, 0.45]}
        >
          <meshPhysicalMaterial {...innerEarTex} color="#f2b6ba" sheen={0.25} sheenColor="#ffd9de" />
        </mesh>
        <mesh
          geometry={bank.catEar}
          position={[0.062, 0.072, -0.015]}
          rotation={[0.08, 0.22, -0.26]}
          castShadow
        >
          <meshPhysicalMaterial {...furTexSmall} color={coatColor} sheen={0.32} />
        </mesh>
        <mesh
          geometry={bank.catEar}
          position={[0.061, 0.075, -0.006]}
          rotation={[0.08, 0.22, -0.26]}
          scale={[0.56, 0.65, 0.45]}
        >
          <meshPhysicalMaterial {...innerEarTex} color="#f2b6ba" sheen={0.25} sheenColor="#ffd9de" />
        </mesh>
      </group>

      {/* Graceful sinuous S-curve tail */}
      <mesh ref={tailRef} name={STATIC_BATCH_ROOT_NAME} geometry={bank.catTail} position={[0, 0.175, -0.175]} castShadow>
        <meshPhysicalMaterial {...furTexSmall} color={coatColor} sheen={0.34} />
      </mesh>
    </group>
  );
}

function DogMesh({
  headRef,
  tailRef,
  coatColor = '#e4ae74',
  seed = 1,
  legRefs,
}: {
  headRef: React.RefObject<THREE.Group | null>;
  tailRef: React.RefObject<THREE.Mesh | null>;
  coatColor?: string;
  seed?: number;
  legRefs?: React.RefObject<Array<THREE.Group | null>>;
}) {
  const furTex = furSurfaceProps(0.88, 0.44);
  const furTexSmall = furSurfaceProps(0.3, 0.2);
  const noseTex = creatureSurfaceProps('leather', 2, 1);
  const collarTex = creatureSurfaceProps('leather', 3, 1);
  const metalTex = getProceduralTextureSet('metal', 1, 1);
  const bank = useMemo(() => getPetGeometryBank(), []);

  return (
    <group>
      {/* Contoured retriever body */}
      <mesh geometry={bank.dogBody} position={[0, 0.19, 0]} castShadow>
        <meshPhysicalMaterial
          {...furTex}
          color={coatColor}
          sheen={0.38}
          sheenRoughness={0.76}
        />
      </mesh>

      {/* Four sculpted tapered canine legs & contoured paws */}
      {[
        [-0.082, 0.085, 0.125],
        [0.082, 0.085, 0.125],
        [-0.086, 0.085, -0.13],
        [0.086, 0.085, -0.13],
      ].map(([x, y, z], idx) => (
        <group
          key={idx}
          position={[x, y, z]}
          name={STATIC_BATCH_ROOT_NAME} ref={(node) => {
            if (legRefs) legRefs.current[idx] = node;
          }}
        >
          <mesh geometry={bank.dogLeg} castShadow>
            <meshPhysicalMaterial {...furTexSmall} color={coatColor} sheen={0.34} />
          </mesh>
        </group>
      ))}

      <AnimalCoatFlakes radii={[0.135, 0.13, 0.21]} position={[0, 0.2, -0.01]} color={coatColor} seed={seed} flakeLength={0.042} />
      {/* Green leather collar, loop & beveled engraved gold tag */}
      <mesh position={[0, 0.245, 0.145]} rotation={[Math.PI / 2.2, 0, 0]}>
        <torusGeometry args={[0.128, 0.017, 8, 20]} />
        <meshPhysicalMaterial {...collarTex} color="#3c6d4d" clearcoat={0.18} />
      </mesh>
      <mesh position={[0, 0.215, 0.262]}>
        <torusGeometry args={[0.008, 0.0025, 6, 12]} />
        <meshStandardMaterial color="#e4b756" normalMap={metalTex.normalMap} normalScale={new THREE.Vector2(0.1, 0.1)} roughness={0.26} metalness={0.85} />
      </mesh>
      <mesh geometry={bank.dogTag} position={[0, 0.192, 0.262]}>
        <meshStandardMaterial color="#e4b756" normalMap={metalTex.normalMap} normalScale={new THREE.Vector2(0.1, 0.1)} roughness={0.26} metalness={0.85} />
      </mesh>

      <group ref={headRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.335, 0.17]}>
        <mesh geometry={bank.dogHead} castShadow>
          <meshPhysicalMaterial {...furTex} color={coatColor} sheen={0.38} />
        </mesh>
        <PetEyes y={0.028} z={0.106} spacing={0.052} irisColor="#4c311e" seed={seed} radius={0.02} />
        {/* Moist sculpted leather nose */}
        <mesh position={[0, -0.008, 0.172]} scale={[1.22, 0.86, 0.9]}>
          <sphereGeometry args={[0.02, 12, 10]} />
          <meshPhysicalMaterial {...noseTex} color="#231c18" roughness={0.45} clearcoat={0.75} />
        </mesh>
        <AnimalWhiskers position={[0, -0.03, 0.14]} length={0.07} color="#d8c9ae" />
        {/* Sculpted rounded drooping retriever ears */}
        <mesh
          geometry={bank.dogEar}
          position={[-0.106, 0.042, 0.015]}
          rotation={[0.12, -0.15, -0.28]}
          castShadow
        >
          <meshPhysicalMaterial {...furTexSmall} color={coatColor} sheen={0.34} />
        </mesh>
        <mesh
          geometry={bank.dogEar}
          position={[0.106, 0.042, 0.015]}
          rotation={[0.12, 0.15, 0.28]}
          castShadow
        >
          <meshPhysicalMaterial {...furTexSmall} color={coatColor} sheen={0.34} />
        </mesh>
      </group>

      {/* Curved wagging tail */}
      <mesh ref={tailRef} name={STATIC_BATCH_ROOT_NAME} geometry={bank.dogTail} position={[0, 0.22, -0.21]} castShadow>
        <meshPhysicalMaterial {...furTexSmall} color={coatColor} sheen={0.34} />
      </mesh>
    </group>
  );
}

function HedgehogMesh({
  headRef,
  coatColor = '#7d522d',
  seed = 1,
}: {
  headRef: React.RefObject<THREE.Group | null>;
  coatColor?: string;
  seed?: number;
}) {
  const furTex = creatureSurfaceProps('quill', 5, 4);
  const furTexSmall = furSurfaceProps(0.42, 0.26);
  const noseTex = creatureSurfaceProps('leather', 2, 1);
  const bank = useMemo(() => getPetGeometryBank(), []);

  return (
    <group>
      {/* Bristled asymmetric organic quill mantle */}
      <mesh geometry={bank.hedgehogMantle} position={[0, 0.115, -0.025]} castShadow>
        <meshStandardMaterial {...furTex} color={coatColor} />
      </mesh>
      <AnimalCoatFlakes radii={[0.15, 0.13, 0.175]} position={[0, 0.12, -0.025]} color={coatColor} seed={seed} flakeLength={0.045} kind="quill" topOnly={-0.05} />
      {/* Cream underbelly: füllt den Raum unter der Mantel-Unterkante
          (~+47 mm) bis knapp über den Boden (Unterkante ~+3 mm), sonst
          schwebt der Mantel sichtbar über den Beinen. */}
      <mesh position={[0, 0.055, -0.01]} scale={[0.92, 0.45, 1.08]}>
        <sphereGeometry args={[0.115, 12, 10]} />
        <meshPhysicalMaterial {...furTexSmall} color="#e5cfaf" sheen={0.32} />
      </mesh>
      {/* Tapered stubby legs tucked cleanly under skirt */}
      {[
        [-0.068, 0.024, 0.07],
        [0.068, 0.024, 0.07],
        [-0.072, 0.024, -0.08],
        [0.072, 0.024, -0.08],
      ].map(([x, y, z], idx) => (
        <mesh key={idx} geometry={bank.hedgehogLeg} position={[x, y, z]} castShadow>
          <meshPhysicalMaterial {...furTexSmall} color="#cbb08d" sheen={0.3} />
        </mesh>
      ))}
      <group ref={headRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.105, 0.105]}>
        <mesh geometry={bank.hedgehogHead} castShadow>
          <meshPhysicalMaterial {...furTex} color="#dbc09c" sheen={0.32} />
        </mesh>
        {/* Cupped beveled oval ears */}
        <mesh
          geometry={bank.hedgehogEar}
          position={[-0.068, 0.048, -0.018]}
          rotation={[0.08, -0.25, 0.28]}
        >
          <meshPhysicalMaterial {...furTexSmall} color="#c9a882" sheen={0.3} />
        </mesh>
        <mesh
          geometry={bank.hedgehogEar}
          position={[0.068, 0.048, -0.018]}
          rotation={[0.08, 0.25, -0.28]}
          scale={[-1, 1, 1]}
        >
          <meshPhysicalMaterial {...furTexSmall} color="#c9a882" sheen={0.3} />
        </mesh>
        <PetEyes y={0.026} z={0.058} spacing={0.04} irisColor="#231814" seed={seed} radius={0.016} />
        <mesh position={[0, -0.008, 0.108]}>
          <sphereGeometry args={[0.016, 10, 8]} />
          <meshPhysicalMaterial {...noseTex} color="#231b17" roughness={0.5} clearcoat={0.65} />
        </mesh>
      </group>
    </group>
  );
}

function DuckMesh({
  headRef,
  wingLeftRef,
  wingRightRef,
  bodyColor = '#f6e9c8',
  headColor = '#4a7b56',
  seed = 1,
  legRefs,
}: {
  headRef: React.RefObject<THREE.Group | null>;
  wingLeftRef: React.RefObject<THREE.Mesh | null>;
  wingRightRef: React.RefObject<THREE.Mesh | null>;
  bodyColor?: string;
  headColor?: string;
  seed?: number;
  legRefs?: React.RefObject<Array<THREE.Group | null>>;
}) {
  const furTex = creatureSurfaceProps('feather', 8, 4);
  const furTexSmall = creatureSurfaceProps('feather', 1, 1);
  const keratinTex = creatureSurfaceProps('keratin', 2, 1);
  const bank = useMemo(() => getPetGeometryBank(), []);

  return (
    <group>
      {/* Sculpted teardrop waterfowl body */}
      <mesh geometry={bank.duckBody} position={[0, 0.145, 0]} castShadow>
        <meshPhysicalMaterial {...furTex} color={bodyColor} sheen={0.36} />
      </mesh>
      <AnimalCoatFlakes radii={[0.12, 0.105, 0.19]} position={[0, 0.155, -0.01]} color={bodyColor} seed={seed} flakeLength={0.04} kind="feather" />
      {/* Orange legs & genuine 3-toed webbed waterfowl feet */}
      {[-0.048, 0.048].map((x, idx) => (
        <group
          key={idx}
          position={[x, 0, 0.01]}
          name={STATIC_BATCH_ROOT_NAME} ref={(node) => {
            if (legRefs) legRefs.current[idx] = node;
          }}
        >
          <mesh position={[0, 0.036, 0]}>
            <cylinderGeometry args={[0.012, 0.0095, 0.065, 10]} />
            <meshPhysicalMaterial {...keratinTex} color="#e07d2b" clearcoat={0.15} />
          </mesh>
          <mesh geometry={bank.duckFoot} position={[0, 0.003, 0.004]} castShadow>
            <meshPhysicalMaterial {...keratinTex} color="#e07d2b" clearcoat={0.15} />
          </mesh>
        </group>
      ))}
      {/* Layered curved wing coverts */}
      <mesh
        ref={wingLeftRef} name={STATIC_BATCH_ROOT_NAME}
        geometry={bank.duckWing}
        position={[-0.118, 0.155, 0.015]}
        rotation={[0.05, 0.08, -0.18]}
        castShadow
      >
        <meshPhysicalMaterial {...furTexSmall} color={bodyColor} sheen={0.32} />
      </mesh>
      <mesh
        ref={wingRightRef} name={STATIC_BATCH_ROOT_NAME}
        geometry={bank.duckWing}
        position={[0.118, 0.155, 0.015]}
        rotation={[0.05, -0.08, 0.18]}
        castShadow
      >
        <meshPhysicalMaterial {...furTexSmall} color={bodyColor} sheen={0.32} />
      </mesh>
      <group ref={headRef} name={STATIC_BATCH_ROOT_NAME} position={[0, 0.285, 0.112]}>
        {/* Fitted white plumage collar */}
        <mesh position={[0, -0.074, -0.018]} rotation={[0.2, 0, 0]}>
          <torusGeometry args={[0.054, 0.012, 8, 18]} />
          <meshPhysicalMaterial {...furTexSmall} color="#faf6eb" sheen={0.35} />
        </mesh>
        {/* Continuous sinuous S-curved neck + sculpted waterfowl head */}
        <mesh geometry={bank.duckNeckHead} castShadow>
          <meshPhysicalMaterial
            {...creatureSurfaceProps('feather', 5, 3)}
            color={headColor}
            sheen={0.36}
            iridescence={0.36}
          />
        </mesh>
        <PetEyes y={0.02} z={0.064} spacing={0.04} irisColor="#3d2c1c" seed={seed} radius={0.017} />
        {/* Sculpted smooth spooned duck bill */}
        <mesh geometry={bank.duckBill} position={[0, -0.012, 0.064]} castShadow>
          <meshPhysicalMaterial {...keratinTex} color="#e89432" roughness={0.8} clearcoat={0.32} />
        </mesh>
      </group>
    </group>
  );
}
