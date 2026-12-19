import { useEffect, useState } from 'react';
import { playBirdChirpSound, playWindChimeSound } from '../audio/gentleSounds';
import { getDecorationDefinition } from '../editor/decorationCatalog';
import { getMoistureStatusInfo } from '../growth/growthEngine';
import { canHarvestPlantSeeds } from '../inventory/inventoryCatalog';
import { getPlantSpecies } from '../plants/plantCatalog';
import {
  formatCooldownDuration,
  getMomentActionLabel,
  getMomentCooldownRemainingSec,
  getMomentWorldPosition,
  isCustomMomentUnlocked,
} from '../progression/customMomentsHelpers';
import { GARDEN_MEMORIES } from '../progression/memoriesCatalog';
import {
  getSurpriseActionLabel,
  getSurpriseCooldownRemainingSec,
  getSurpriseWorldPosition,
  isSurpriseVisibleInWorld,
} from '../progression/surprisesHelpers';
import { useGameStore } from '../state/useGameStore';
import type { AreaId } from '../storage/saveSchema';
import { getPortalsForArea } from '../world/areaConnections';
import { evaluateAreaUnlock, getGardenArea } from '../world/areasCatalog';
import {
  GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_CENTER,
  GARDEN_HOUSE_DOOR_WORLD_X,
  GARDEN_HOUSE_DOOR_WORLD_Z,
  GARDEN_HOUSE_FLOOR_LOCAL_Y,
  GARDEN_HOUSE_ZONE_SPOTS,
} from '../world/gardenHouseLayout';
import {
  getAreaAnimalStation,
  petRuntimeRegistry,
  requestPetInteraction,
} from '../world/petCatalog';
import { FIRST_MEADOW_PICNIC_SPOT, FIRST_MEADOW_TEA_NOOK } from '../world/props/firstMeadowPropLayout';
import {
  EXPANDED_AREA_BENCHES,
  getExpandedBenchReturnPosition,
} from '../world/areas/expandedAreaPropLayout';
import {
  discoverEasterEgg,
  getEasterEggPosition,
  HIDDEN_EASTER_EGGS,
  isEasterEggDiscovered,
} from '../world/props/HiddenEasterEggsLayer';
import {
  BOTANICAL_GATHER_SPOTS,
  collectBotanicalSpot,
  getGatherSpotCooldownRemainingSec,
} from '../world/props/BotanicalGatherSpotsLayer';
import { getGardenBenchSitSpot } from '../world/props/GardenBench';
import {
  getStarGardenBenchSitSpot,
  STAR_GARDEN_BENCH_POS,
} from '../world/areas/StarGardenAtmosphere';
import { getAreaHeight, getFirstMeadowHeight } from '../world/terrainMath';
import { getCurrentWaterLevelOffset } from '../world/waterLevel';
import {
  ARMCHAIR_CUSHION_TOP_Y,
  ATTIC_NEST_SEAT_SURFACE_Y,
  DECO_BENCH_CUSHION,
  getSitRootYForSurface,
  SEAT_SURFACE_Y,
} from '../world/placementGeometry';
import {
  INTERACTIVE_GATHER_SPOTS,
  INTERACTIVE_INSPECTABLES,
  INTERACTIVE_LIGHTS,
  getMechanismActionLabel,
  INTERACTIVE_MECHANISMS,
  INTERACTIVE_OPENABLES,
  INTERACTIVE_PICKUPS,
  INTERACTIVE_PLACE_SPOTS,
  INTERACTIVE_SEATS,
  resolvePropWorldY,
} from '../world/props/worldInteractionCatalog';
import {
  PAPER_BOAT_REACH_MAX_HEIGHT_DIFF,
  PAPER_BOAT_REACH_RADIUS,
  findNearestValidWaterLaunchPoint,
  getPaperBoatRuntime,
  getPaperBoatSpec,
} from '../world/props/paperBoatState';
import { characterMotionState } from './characterState';

export interface NearbyInteractiveTarget {
  kind:
    | 'memory'
    | 'custom-moment'
    | 'surprise'
    | 'easter-egg'
    | 'botanical-spot'
    | 'plant'
    | 'decoration'
    | 'house-door'
    | 'house-zone'
    | 'bench'
    | 'pet'
    | 'activity'
    | 'area-portal'
    | 'world-light'
    | 'world-openable'
    | 'world-mechanism'
    | 'world-seat'
    | 'world-gather'
    | 'world-pickup'
    | 'world-place-spot'
    | 'world-inspectable'
    | 'world-animal-bowl'
    | 'paper-boat-pickup'
    | 'paper-boat-launch';
  id: string;
  title: string;
  actionLabel: string;
  distance: number;
  plantAction?: 'harvest' | 'water';
  targetAreaId?: AreaId;
}

export const INTERACTION_RADIUS = {
  plant: 1.6,
  decoration: 1.75,
  memory: 1.95,
  customMoment: 1.95,
  surprise: 1.95,
  door: 1.85,
  pet: 1.75,
  activity: 1.85,
  portal: 2.05,
} as const;

export const INTERACTION_DISMISS_DISTANCE = {
  plant: 2.2,
  decoration: 2.4,
  memory: 2.6,
  customMoment: 2.6,
  surprise: 2.6,
} as const;

const MEMORY_INTERACT_RADIUS = INTERACTION_RADIUS.memory;
const PLANT_INTERACT_RADIUS = INTERACTION_RADIUS.plant;
const DECORATION_INTERACT_RADIUS = INTERACTION_RADIUS.decoration;
const DOOR_INTERACT_RADIUS = INTERACTION_RADIUS.door;
const PET_INTERACT_RADIUS = INTERACTION_RADIUS.pet;
const ACTIVITY_INTERACT_RADIUS = INTERACTION_RADIUS.activity;
const PORTAL_INTERACT_RADIUS = INTERACTION_RADIUS.portal;

/**
 * Closes open interaction menus (plant, decoration, keepsake, surprise, activity)
 * automatically if the player moves beyond the defined dismissal radius.
 */
export function checkAndDismissOutOfRangeInteractions(
  currentArea: AreaId,
  charX: number,
  charZ: number,
): void {
  const state = useGameStore.getState();
  const {
    selectedPlantId,
    selectedDecorationId,
    activeMemoryId,
    activeCustomMomentId,
    activeSurpriseId,
    activeGardenActivity,
    houseCustomizerOpen,
    playerInsideGardenHouse,
    gardenSave,
    personalContent,
  } = state;

  if (houseCustomizerOpen && (!playerInsideGardenHouse || currentArea !== 'first-meadow')) {
    state.closeHouseCustomizer();
  }

  if (activeGardenActivity) {
    if (activeGardenActivity === 'picnic') {
      const dist = Math.hypot(
        FIRST_MEADOW_PICNIC_SPOT.x - charX,
        FIRST_MEADOW_PICNIC_SPOT.z - charZ,
      );
      if (dist > 2.2 || currentArea !== 'first-meadow') {
        state.stopGardenActivity();
      }
    } else if (activeGardenActivity === 'stargaze') {
      const hSpeed = characterMotionState.horizontalSpeed;
      if (hSpeed > 0.4) {
        state.stopGardenActivity();
      }
    } else if (activeGardenActivity === 'pond-relax') {
      const pondDist = Math.hypot(charX - 1.2, charZ - 3.8);
      if (pondDist > 3.2 || currentArea !== 'first-meadow') {
        state.stopGardenActivity();
      }
    }
  }

  if (state.inspectedFeature) {
    const feat = INTERACTIVE_INSPECTABLES.find((i) => i.id === state.inspectedFeature?.id);
    if (feat) {
      if (feat.areaId !== currentArea) {
        state.closeInspectedFeature();
      } else if (Math.hypot(feat.x - charX, feat.z - charZ) > 3.1) {
        state.closeInspectedFeature();
      }
    }
  }

  if (
    !selectedPlantId &&
    !selectedDecorationId &&
    !activeMemoryId &&
    !activeCustomMomentId &&
    !activeSurpriseId
  ) {
    return;
  }

  // 1. Plant interaction card
  if (selectedPlantId) {
    const plant = gardenSave.plants.find((p) => p.id === selectedPlantId);
    if (!plant || plant.areaId !== currentArea) {
      state.selectPlant(null);
      state.cancelCrossbreed();
    } else {
      const dist = Math.hypot(
        plant.position[0] - charX,
        plant.position[2] - charZ,
      );
      if (dist > INTERACTION_DISMISS_DISTANCE.plant) {
        state.selectPlant(null);
        state.cancelCrossbreed();
      }
    }
  }

  // 2. Placed decoration selection
  if (selectedDecorationId) {
    const deco = gardenSave.decorations.find(
      (d) => d.id === selectedDecorationId,
    );
    if (!deco || deco.areaId !== currentArea) {
      state.selectDecoration(null);
    } else {
      const dist = Math.hypot(
        deco.position[0] - charX,
        deco.position[2] - charZ,
      );
      if (dist > INTERACTION_DISMISS_DISTANCE.decoration) {
        state.selectDecoration(null);
      }
    }
  }

  // 3. Memory letter card
  if (activeMemoryId) {
    const memory = GARDEN_MEMORIES.find((m) => m.id === activeMemoryId);
    if (!memory || (memory.areaId ?? 'first-meadow') !== currentArea) {
      state.closeMemory();
    } else {
      const dist = Math.hypot(
        memory.position[0] - charX,
        memory.position[2] - charZ,
      );
      if (dist > INTERACTION_DISMISS_DISTANCE.memory) {
        state.closeMemory();
      }
    }
  }

  // 4. Custom moment card
  if (activeCustomMomentId) {
    const moment = personalContent.customMoments.find(
      (m) => m.id === activeCustomMomentId,
    );
    if (!moment || (moment.areaId ?? 'first-meadow') !== currentArea) {
      state.closeCustomMoment();
    } else {
      const pos = getMomentWorldPosition(
        moment,
        gardenSave.plants,
        personalContent.customMoments,
      );
      const dist = Math.hypot(pos[0] - charX, pos[2] - charZ);
      if (dist > INTERACTION_DISMISS_DISTANCE.customMoment) {
        state.closeCustomMoment();
      }
    }
  }

  // 5. Surprise discovery card
  if (activeSurpriseId) {
    const surprise = personalContent.surprises.find(
      (s) => s.id === activeSurpriseId,
    );
    if (!surprise || (surprise.areaId ?? 'first-meadow') !== currentArea) {
      state.closeSurprise();
    } else {
      const pos = getSurpriseWorldPosition(
        surprise,
        personalContent.surprises,
        personalContent.customMoments,
      );
      const dist = Math.hypot(pos[0] - charX, pos[2] - charZ);
      if (dist > INTERACTION_DISMISS_DISTANCE.surprise) {
        state.closeSurprise();
      }
    }
  }
}

function findNearestInteractiveTarget(
  areaId: AreaId,
  charX: number,
  charZ: number,
): NearbyInteractiveTarget | null {
  const state = useGameStore.getState();
  if (state.characterPose !== 'stand') {
    return null;
  }
  const {
    gardenSave,
    personalContent,
    activeTool,
    timeOfDay,
    weatherMode,
    gardenHouseDoorOpen,
    gardenHouseWindowsOpen,
  } = state;

  let best: NearbyInteractiveTarget | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  const inHouse =
    areaId === 'first-meadow' && state.playerInsideGardenHouse;
  const inAttic = inHouse && state.gardenHouseFloor === 'attic';
  const charY = characterMotionState.y;

  // 0. GardenHouse entrance door on First Meadow (disabled while upstairs in the attic)
  if (areaId === 'first-meadow') {
    if (!inAttic) {
      const doorDist = Math.hypot(
        GARDEN_HOUSE_DOOR_WORLD_X - charX,
        GARDEN_HOUSE_DOOR_WORLD_Z - charZ,
      );
      if (doorDist <= DOOR_INTERACT_RADIUS) {
        bestScore = doorDist - 0.35;
        best = {
          kind: 'house-door',
          id: 'garden-house-door',
          title: 'Gartenhaus',
          actionLabel: gardenHouseDoorOpen ? 'Tür schließen' : 'Tür öffnen',
          distance: doorDist,
        };
      }
    }

    if (state.playerInsideGardenHouse) {
      const zoneCandidates: Array<{
        id:
          | 'desk'
          | 'photoWall'
          | 'storage'
          | 'plantRoom'
          | 'rest'
          | 'armchair'
          | 'windowSouth'
          | 'fireplace'
          | 'customizer'
          | 'atticLadder'
          | 'atticHatch'
          | 'atticTrunk'
          | 'atticTelescope'
          | 'atticCushion'
          | 'petCorner';
        x: number;
        z: number;
        title: string;
        actionLabel: string;
      }> =
        state.gardenHouseFloor === 'attic'
          ? [
              {
                id: 'atticHatch',
                x: GARDEN_HOUSE_ZONE_SPOTS.atticHatch.x,
                z: GARDEN_HOUSE_ZONE_SPOTS.atticHatch.z,
                title: 'Dachboden-Luke',
                actionLabel: 'Ins Erdgeschoss',
              },
              {
                id: 'atticTrunk',
                x: GARDEN_HOUSE_ZONE_SPOTS.atticTrunk.x,
                z: GARDEN_HOUSE_ZONE_SPOTS.atticTrunk.z,
                title: 'Erinnerungstruhe',
                actionLabel: 'Schatzkammer öffnen',
              },
              {
                id: 'atticTelescope',
                x: GARDEN_HOUSE_ZONE_SPOTS.atticTelescope.x,
                z: GARDEN_HOUSE_ZONE_SPOTS.atticTelescope.z,
                title: 'Teleskop',
                actionLabel: 'Weitblick genießen',
              },
              {
                id: 'atticCushion',
                x: GARDEN_HOUSE_CENTER.x - 0.52,
                z: GARDEN_HOUSE_CENTER.z + 0.85,
                title: 'Kissennest',
                actionLabel: 'Hinsetzen',
              },
            ]
          : [
              {
                id: 'atticLadder',
                x: GARDEN_HOUSE_ZONE_SPOTS.atticLadder.x,
                z: GARDEN_HOUSE_ZONE_SPOTS.atticLadder.z,
                title: 'Holzleiter',
                actionLabel: 'Auf den Dachboden',
              },
              {
                id: 'customizer',
                x: GARDEN_HOUSE_ZONE_SPOTS.customizer.x,
                z: GARDEN_HOUSE_ZONE_SPOTS.customizer.z,
                title: 'Gestaltungsecke',
                actionLabel: 'Raum gestalten',
              },
              {
                id: 'desk',
                x: GARDEN_HOUSE_ZONE_SPOTS.desk.x,
                z: GARDEN_HOUSE_ZONE_SPOTS.desk.z,
                title: 'Arbeitszimmer',
                actionLabel: 'Tagebuch öffnen',
              },
              {
                id: 'photoWall',
                x: GARDEN_HOUSE_ZONE_SPOTS.photoWall.x,
                z: GARDEN_HOUSE_ZONE_SPOTS.photoWall.z,
                title: 'Fotowand',
                actionLabel: 'Galerie öffnen',
              },
              {
                id: 'storage',
                x: GARDEN_HOUSE_ZONE_SPOTS.storage.x,
                z: GARDEN_HOUSE_ZONE_SPOTS.storage.z,
                title: 'Lagertruhe',
                actionLabel: 'Lager öffnen',
              },
              {
                id: 'plantRoom',
                x: GARDEN_HOUSE_ZONE_SPOTS.plantRoom.x,
                z: GARDEN_HOUSE_ZONE_SPOTS.plantRoom.z,
                title: 'Pflanzenzimmer',
                actionLabel: 'Lexikon öffnen',
              },
              {
                id: 'rest',
                x: GARDEN_HOUSE_ZONE_SPOTS.rest.x,
                z: GARDEN_HOUSE_ZONE_SPOTS.rest.z,
                title: 'Holzbett',
                actionLabel: 'Ins Bett legen',
              },
              {
                id: 'armchair',
                x: GARDEN_HOUSE_CENTER.x - 1.5,
                z: GARDEN_HOUSE_CENTER.z + 0.18,
                title: 'Lesesessel',
                actionLabel: 'Hinsetzen',
              },
              {
                id: 'windowSouth',
                x: GARDEN_HOUSE_CENTER.x + 1.15,
                z: GARDEN_HOUSE_CENTER.z + 1.55,
                title: 'Wintergarten-Fenster',
                actionLabel: gardenHouseWindowsOpen
                  ? 'Fenster schließen'
                  : 'Fenster öffnen',
              },
              {
                id: 'fireplace',
                x: GARDEN_HOUSE_ZONE_SPOTS.fireplace.x,
                z: GARDEN_HOUSE_ZONE_SPOTS.fireplace.z,
                title: 'Steinkamin',
                actionLabel: 'Wärme spüren',
              },
              {
                id: 'petCorner',
                x: GARDEN_HOUSE_ZONE_SPOTS.petCorner.x,
                z: GARDEN_HOUSE_ZONE_SPOTS.petCorner.z,
                title: 'Haustierecke',
                actionLabel: 'Begleiter öffnen',
              },
            ];

      for (const zone of zoneCandidates) {
        const dist = Math.hypot(zone.x - charX, zone.z - charZ);
        if (dist <= 1.24 && dist < bestScore) {
          bestScore = dist;
          best = {
            kind: 'house-zone',
            id: zone.id,
            title: zone.title,
            actionLabel: zone.actionLabel,
            distance: dist,
          };
        }
      }
    } else if (activeTool !== 'edit') {
      const benchDist = Math.hypot(-3.85 - charX, -3.35 - charZ);
      if (benchDist <= 1.8 && benchDist < bestScore) {
        bestScore = benchDist;
        best = {
          kind: 'bench',
          id: 'first-meadow-bench',
          title: 'Gartenbank',
          actionLabel: 'Auf Bank setzen',
          distance: benchDist,
        };
      }

      const teaNookDist = Math.hypot(
        FIRST_MEADOW_TEA_NOOK.x - charX,
        FIRST_MEADOW_TEA_NOOK.z - charZ,
      );
      if (teaNookDist <= 1.85 && teaNookDist < bestScore) {
        bestScore = teaNookDist;
        best = {
          kind: 'bench',
          id: 'first-meadow-tea-bench',
          title: 'Tee-Gartenbank',
          actionLabel: 'Am Teetisch sitzen',
          distance: teaNookDist,
        };
      }
    }
  } else if (areaId === 'star-garden' && activeTool !== 'edit') {
    const starBenchDist = Math.hypot(
      STAR_GARDEN_BENCH_POS.x - charX,
      STAR_GARDEN_BENCH_POS.z - charZ,
    );
    if (starBenchDist <= 1.8 && starBenchDist < bestScore) {
      bestScore = starBenchDist;
      best = {
        kind: 'bench',
        id: 'star-garden-bench',
        title: 'Mondsteinbank',
        actionLabel: 'Auf Mondbank setzen',
        distance: starBenchDist,
      };
    }
  } else if (activeTool !== 'edit') {
    for (const bench of EXPANDED_AREA_BENCHES) {
      if (bench.areaId !== areaId) continue;
      const dist = Math.hypot(bench.x - charX, bench.z - charZ);
      if (dist <= 1.8 && dist < bestScore) {
        bestScore = dist;
        best = {
          kind: 'bench',
          id: bench.id,
          title: bench.label.replace(/^die\s+/i, ''),
          actionLabel: 'Auf Bank setzen',
          distance: dist,
        };
      }
    }
  }

  // 1. Built-in Keepsake memory spots in the active area (strictly separated from inside-house/attic)
  if (
    !inHouse &&
    activeTool !== 'plant' &&
    activeTool !== 'edit'
  ) {
    for (const memory of GARDEN_MEMORIES) {
      if ((memory.areaId ?? 'first-meadow') !== areaId) continue;
      const dist = Math.hypot(
        memory.position[0] - charX,
        memory.position[2] - charZ,
      );
      if (dist <= MEMORY_INTERACT_RADIUS) {
        const unlocked = memory.isUnlocked(gardenSave);
        const alreadyRead = gardenSave.unlockedMemoryIds.includes(memory.id);
        const priorityBias = unlocked && !alreadyRead ? -0.35 : -0.15;
        const score = dist + priorityBias;
        if (score < bestScore) {
          bestScore = score;
          best = {
            kind: 'memory',
            id: memory.id,
            title: memory.title,
            actionLabel: unlocked ? 'Erinnerung öffnen' : 'Erinnerung ansehen',
            distance: dist,
          };
        }
      }
    }
  }

  // 2. Creator Custom Moments placed in the current area
  if (!inHouse && activeTool !== 'plant' && activeTool !== 'edit') {
    const now = Date.now();
    for (const moment of personalContent.customMoments) {
      if (!moment.enabled) continue;
      if ((moment.areaId ?? 'first-meadow') !== areaId) continue;

      const unlocked = isCustomMomentUnlocked(
        moment,
        gardenSave,
        timeOfDay,
        weatherMode,
        areaId,
      );
      if (moment.secret && !unlocked) continue;

      const pos = getMomentWorldPosition(
        moment,
        gardenSave.plants,
        personalContent.customMoments,
      );
      const dist = Math.hypot(pos[0] - charX, pos[2] - charZ);
      if (dist <= MEMORY_INTERACT_RADIUS) {
        const alreadyRead = gardenSave.unlockedMemoryIds.includes(moment.id);
        const cooldownRem = getMomentCooldownRemainingSec(moment, gardenSave, now);
        const priorityBias =
          cooldownRem > 0 ? 0.25 : !alreadyRead ? -0.38 : -0.2;
        const score = dist + priorityBias;
        if (score < bestScore) {
          bestScore = score;
          best = {
            kind: 'custom-moment',
            id: moment.id,
            title: moment.title,
            actionLabel:
              cooldownRem > 0
                ? `Ruht (${formatCooldownDuration(cooldownRem)})`
                : getMomentActionLabel(moment.presentation),
            distance: dist,
          };
        }
      }
    }
  }

  // 2b. Visible or awakened surprises in the current area
  if (!inHouse && activeTool !== 'plant' && activeTool !== 'edit') {
    const now = Date.now();
    const surpriseCtx = {
      currentArea: areaId,
      gardenSave,
      timeOfDay,
      weatherMode,
      now,
    };
    for (const surprise of personalContent.surprises) {
      if (!isSurpriseVisibleInWorld(surprise, surpriseCtx)) continue;
      const pos = getSurpriseWorldPosition(
        surprise,
        personalContent.surprises,
        personalContent.customMoments,
      );
      const dist = Math.hypot(pos[0] - charX, pos[2] - charZ);
      if (dist <= MEMORY_INTERACT_RADIUS) {
        const alreadyTriggered =
          gardenSave.triggeredSurpriseIds?.includes(surprise.id) ?? false;
        const cooldownRem = alreadyTriggered
          ? getSurpriseCooldownRemainingSec(surprise, gardenSave, now)
          : 0;
        const priorityBias =
          cooldownRem > 0 ? 0.28 : !alreadyTriggered ? -0.4 : -0.18;
        const score = dist + priorityBias;
        if (score < bestScore) {
          bestScore = score;
          best = {
            kind: 'surprise',
            id: surprise.id,
            title: surprise.title,
            actionLabel:
              cooldownRem > 0
                ? `Ruht (${formatCooldownDuration(cooldownRem)})`
                : getSurpriseActionLabel(surprise),
            distance: dist,
          };
        }
      }
    }

    // 2c. Hidden Easter Eggs in current area (paper boat is handled dynamically below)
    if (!inHouse) {
      for (const egg of HIDDEN_EASTER_EGGS) {
        if (egg.areaId !== areaId || egg.kind === 'boat') continue;
        const pos = getEasterEggPosition(egg);
        const dist = Math.hypot(pos.x - charX, pos.z - charZ);
        if (dist <= 1.75) {
          const found = isEasterEggDiscovered(egg.id);
          const score = dist + (found ? 0.15 : -0.35);
          if (score < bestScore) {
            bestScore = score;
            best = {
              kind: 'easter-egg',
              id: egg.id,
              title: egg.title,
              actionLabel: found ? 'Geheimnis ansehen' : 'Geheimnis entdecken',
              distance: dist,
            };
          }
        }
      }
    }

    // 2c-bis. Interactive Paper Boats in Whispering Brook (pick up or launch into water)
    if (!inHouse && areaId === 'whispering-brook') {
      if (state.heldPaperBoatId) {
        const boatSpec = getPaperBoatSpec(state.heldPaperBoatId);
        const launchSpot = findNearestValidWaterLaunchPoint(
          charX,
          charZ,
          charY,
          characterMotionState.yaw,
          state.heldPaperBoatId,
        );
        if (boatSpec && launchSpot) {
          const score = launchSpot.dist - 0.55;
          if (score < bestScore) {
            bestScore = score;
            best = {
              kind: 'paper-boat-launch',
              id: state.heldPaperBoatId,
              title: boatSpec.title,
              actionLabel: 'Ins Wasser setzen',
              distance: launchSpot.dist,
            };
          }
        }
      } else if (!state.heldWorldItemId) {
        for (const boatId of state.activePaperBoatIds) {
          const rt = getPaperBoatRuntime(boatId);
          if (!rt || rt.location !== 'water') continue;
          const dist = Math.hypot(rt.x - charX, rt.z - charZ);
          if (dist <= PAPER_BOAT_REACH_RADIUS && Math.abs(rt.y - charY) <= PAPER_BOAT_REACH_MAX_HEIGHT_DIFF) {
            const isPrimaryUndiscovered =
              boatId === 'egg-paperboat-brook' && !isEasterEggDiscovered(boatId);
            const spec = getPaperBoatSpec(boatId);
            const score = dist + (isPrimaryUndiscovered ? -0.45 : -0.25);
            if (score < bestScore) {
              bestScore = score;
              best = {
                kind: 'paper-boat-pickup',
                id: boatId,
                title: isPrimaryUndiscovered
                  ? 'Papierboot am Wasserfall'
                  : (spec?.title ?? 'Papierboot'),
                actionLabel: isPrimaryUndiscovered
                  ? 'Geheimnis entdecken & nehmen'
                  : 'Papierboot aufnehmen',
                distance: dist,
              };
            }
          }
        }
      }
    }

    // 2d. Botanical ingredient gather spots
    const spotNow = Date.now();
    if (!inHouse) {
      for (const spot of BOTANICAL_GATHER_SPOTS) {
        if (spot.areaId !== areaId) continue;
        const dist = Math.hypot(spot.x - charX, spot.z - charZ);
        if (dist <= 1.65) {
          const rem = getGatherSpotCooldownRemainingSec(spot.id, spotNow);
          const score = dist + (rem === 0 ? -0.25 : 0.25);
          if (score < bestScore) {
            bestScore = score;
            best = {
              kind: 'botanical-spot',
              id: spot.id,
              title: spot.title,
              actionLabel: rem === 0 ? 'Zutaten sammeln' : `Wartet (${rem}s)`,
              distance: dist,
            };
          }
        }
      }
    }

    // 2e. World-specific Place Spots (when holding an object) or Pickable Items (floor & elevation isolated)
    if (!inAttic) {
      if (state.heldWorldItemId) {
        for (const spot of INTERACTIVE_PLACE_SPOTS) {
          if (spot.areaId !== areaId) continue;
          if (Boolean(spot.insideHouse) !== inHouse) continue;
          const wy = resolvePropWorldY(spot.areaId, spot.x, spot.z, {
            absoluteY: spot.absoluteY,
            yOffset: spot.yOffset,
            insideHouse: spot.insideHouse,
          });
          if (Math.abs(wy - charY) > 1.35) continue;
          const dist = Math.hypot(spot.x - charX, spot.z - charZ);
          if (dist <= 1.85 && dist - 0.35 < bestScore) {
            bestScore = dist - 0.35;
            best = {
              kind: 'world-place-spot',
              id: spot.id,
              title: spot.title,
              actionLabel: 'Hier abstellen',
              distance: dist,
            };
          }
        }
      } else {
        for (const pickup of INTERACTIVE_PICKUPS) {
          if (pickup.areaId !== areaId) continue;
          const placed = state.placedWorldItems[pickup.id];
          if (!placed && Boolean(pickup.insideHouse) !== inHouse) continue;
          const px = placed ? placed.x : pickup.defaultX;
          const pz = placed ? placed.z : pickup.defaultZ;
          const py = placed
            ? placed.y
            : resolvePropWorldY(pickup.areaId, px, pz, {
                absoluteY: pickup.absoluteY,
                yOffset: pickup.defaultYOffset,
                insideHouse: pickup.insideHouse,
              });
          if (Math.abs(py - charY) > 1.35) continue;
          const dist = Math.hypot(px - charX, pz - charZ);
          if (dist <= 1.55 && dist - 0.08 < bestScore) {
            bestScore = dist - 0.08;
            best = {
              kind: 'world-pickup',
              id: pickup.id,
              title: pickup.title,
              actionLabel: 'Aufnehmen',
              distance: dist,
            };
          }
        }
      }

      // 2f. Openable gates, drawers, chests, cabinets, vents
      for (const openable of INTERACTIVE_OPENABLES) {
        if (openable.areaId !== areaId) continue;
        if (Boolean(openable.insideHouse) !== inHouse) continue;
        const wy = resolvePropWorldY(openable.areaId, openable.x, openable.z, {
          absoluteY: openable.absoluteY,
          insideHouse: openable.insideHouse,
        });
        if (Math.abs(wy - charY) > 1.35) continue;
        const dist = Math.hypot(openable.x - charX, openable.z - charZ);
        if (dist <= 1.72 && dist - 0.14 < bestScore) {
          const isOpen = Boolean(state.openedWorldObjects[openable.id]);
          bestScore = dist - 0.14;
          best = {
            kind: 'world-openable',
            id: openable.id,
            title: openable.title,
            actionLabel: isOpen ? openable.closeLabel : openable.openLabel,
            distance: dist,
          };
        }
      }

      // 2g. World mechanisms (fountains, wind-harp, pulley hoist, armillary, rune pillars, mist valve, waterwheel, moon-well)
      for (const mech of INTERACTIVE_MECHANISMS) {
        if (mech.areaId !== areaId) continue;
        if (inHouse) continue;
        const wy = resolvePropWorldY(mech.areaId, mech.x, mech.z, {
          absoluteY: mech.absoluteY,
        });
        if (Math.abs(wy - charY) > 1.35) continue;
        const dist = Math.hypot(mech.x - charX, mech.z - charZ);
        if (dist <= (mech.radius ?? 1.85) && dist - 0.18 < bestScore) {
          const isActive = Boolean(state.activatedMechanisms[mech.id]);
          bestScore = dist - 0.18;
          best = {
            kind: 'world-mechanism',
            id: mech.id,
            title: mech.title,
            actionLabel: getMechanismActionLabel(mech, isActive),
            distance: dist,
          };
        }
      }

      // 2h. World inspectables (hollow oak, forest cave, sundials, observatory telescope, orchid cloche, easel, grotto)
      for (const insp of INTERACTIVE_INSPECTABLES) {
        if (insp.areaId !== areaId) continue;
        if (Boolean(insp.insideHouse) !== inHouse) continue;
        const wy = resolvePropWorldY(insp.areaId, insp.x, insp.z, {
          absoluteY: insp.absoluteY,
          yOffset: insp.yOffset,
          insideHouse: insp.insideHouse,
        });
        if (Math.abs(wy - charY) > 1.35) continue;
        const dist = Math.hypot(insp.x - charX, insp.z - charZ);
        if (dist <= (insp.radius ?? 1.9) && dist - 0.18 < bestScore) {
          bestScore = dist - 0.18;
          best = {
            kind: 'world-inspectable',
            id: insp.id,
            title: insp.title,
            actionLabel: insp.actionLabel,
            distance: dist,
          };
        }
      }

      // 2i. World seats (mossy log, hammock, pool steps, iron bench, toadstool ring, birch bench, rowboat)
      for (const seat of INTERACTIVE_SEATS) {
        if (seat.areaId !== areaId) continue;
        if (inHouse) continue;
        const wy = resolvePropWorldY(seat.areaId, seat.seatX, seat.seatZ, {
          absoluteY: seat.absoluteY,
        });
        if (Math.abs(wy - charY) > 1.35) continue;
        const dist = Math.hypot(seat.x - charX, seat.z - charZ);
        if (dist <= 1.85 && dist - 0.05 < bestScore) {
          bestScore = dist - 0.05;
          best = {
            kind: 'world-seat',
            id: seat.id,
            title: seat.title,
            actionLabel: seat.actionLabel,
            distance: dist,
          };
        }
      }

      // 2j. World-specific wildflower / herb gather patches
      if (!inHouse) {
        for (const gSpot of INTERACTIVE_GATHER_SPOTS) {
          if (gSpot.areaId !== areaId) continue;
          const wy = getAreaHeight(gSpot.areaId, gSpot.x, gSpot.z);
          if (Math.abs(wy - charY) > 1.35) continue;
          const dist = Math.hypot(gSpot.x - charX, gSpot.z - charZ);
          if (dist <= 1.68) {
            const lastAt = state.gatherSpotTimestamps[gSpot.id] ?? 0;
            const rem = Math.max(0, Math.ceil((lastAt + gSpot.cooldownSec * 1000 - spotNow) / 1000));
            const score = dist + (rem === 0 ? -0.15 : 0.28);
            if (score < bestScore) {
              bestScore = score;
              best = {
                kind: 'world-gather',
                id: gSpot.id,
                title: gSpot.title,
                actionLabel: rem === 0 ? gSpot.actionLabel : `Wächst nach (${rem}s)`,
                distance: dist,
              };
            }
          }
        }
      }

      // 2k. Toggleable world lanterns / braziers / lamps
      for (const light of INTERACTIVE_LIGHTS) {
        if (light.areaId !== areaId) continue;
        if (Boolean(light.insideHouse) !== inHouse) continue;
        const wy = resolvePropWorldY(light.areaId, light.x, light.z, {
          absoluteY: light.absoluteY,
          yOffset: light.yOffset,
          insideHouse: light.insideHouse,
        });
        if (Math.abs(wy - charY) > 1.45) continue;
        const dist = Math.hypot(light.x - charX, light.z - charZ);
        if (dist <= 1.55 && dist + 0.05 < bestScore) {
          const isOn = state.toggledWorldLights[light.id] ?? (light.defaultOn ?? true);
          bestScore = dist + 0.05;
          best = {
            kind: 'world-light',
            id: light.id,
            title: light.title,
            actionLabel: isOn ? 'Licht ausschalten' : 'Licht einschalten',
            distance: dist,
          };
        }
      }
    }
  }

  // 3. Nearby planted flowers (water / harvest)
  if (!inHouse && activeTool !== 'edit') {
    const now = Date.now();
    for (const plant of gardenSave.plants) {
      if (plant.areaId !== areaId) continue;
      const dist = Math.hypot(
        plant.position[0] - charX,
        plant.position[2] - charZ,
      );
      if (dist <= PLANT_INTERACT_RADIUS) {
        const species = getPlantSpecies(plant.speciesId);
        const harvestable = canHarvestPlantSeeds(plant, now);
        const moistureInfo = getMoistureStatusInfo(plant, now);
        const needsWater = moistureInfo.needsWater;
        const priorityBias = harvestable ? -0.2 : needsWater ? -0.1 : 0;
        const score = dist + priorityBias;
        if (score < bestScore) {
          bestScore = score;
          best = {
            kind: 'plant',
            id: plant.id,
            title: species?.name ?? 'Gartenblume',
            actionLabel: harvestable ? 'Samen sammeln' : 'Gießen',
            distance: dist,
            plantAction: harvestable ? 'harvest' : 'water',
          };
        }
      }
    }
  }

  // 4. Nearby placed decorations (edit mode selection OR interactive props in explore)
  if (activeTool === 'edit') {
    for (const deco of gardenSave.decorations) {
      if (deco.areaId !== areaId) continue;
      const dist = Math.hypot(
        deco.position[0] - charX,
        deco.position[2] - charZ,
      );
      if (dist <= DECORATION_INTERACT_RADIUS && dist < bestScore) {
        const def = getDecorationDefinition(deco.itemId);
        bestScore = dist;
        best = {
          kind: 'decoration',
          id: deco.id,
          title: def?.name ?? 'Dekoration',
          actionLabel: 'Auswählen',
          distance: dist,
        };
      }
    }
  } else if (activeTool === 'explore') {
    for (const deco of gardenSave.decorations) {
      if (deco.areaId !== areaId) continue;
      const dist = Math.hypot(
        deco.position[0] - charX,
        deco.position[2] - charZ,
      );
      if (dist > DECORATION_INTERACT_RADIUS || dist >= bestScore) continue;
      if (deco.itemId === 'garden-bench-deco') {
        bestScore = dist;
        best = {
          kind: 'bench',
          id: `deco-bench:${deco.id}`,
          title: 'Holzgartenbank',
          actionLabel: 'Auf Gartenbank setzen',
          distance: dist,
        };
      } else if (deco.itemId === 'copper-wind-chime') {
        bestScore = dist;
        best = {
          kind: 'decoration',
          id: deco.id,
          title: 'Kupfer-Windspiel',
          actionLabel: 'Windspiel anstoßen',
          distance: dist,
        };
      } else if (deco.itemId === 'painted-birdhouse-post') {
        bestScore = dist;
        best = {
          kind: 'decoration',
          id: deco.id,
          title: 'Vogelhäuschen',
          actionLabel: 'Vögelchen lauschen',
          distance: dist,
        };
      }
    }
  }

  // 5. Nearby companion pets & feeding/water bowls (in explore / water modes)
  if (activeTool !== 'edit') {
    petRuntimeRegistry.forEach((pet) => {
      const dist = Math.hypot(pet.x - charX, pet.z - charZ);
      if (dist <= PET_INTERACT_RADIUS && Math.abs(pet.y - charY) <= 1.35) {
        const score = dist - 0.12;
        if (score < bestScore) {
          bestScore = score;
          best = {
            kind: 'pet',
            id: pet.id,
            title: pet.name,
            actionLabel: pet.isWild ? `${pet.name} begrüßen` : `${pet.name} streicheln`,
            distance: dist,
          };
        }
      }
    });

    if (!inHouse) {
      const station = getAreaAnimalStation(areaId);
      const dFood = Math.hypot(station.foodBowl[0] - charX, station.foodBowl[1] - charZ);
      const dWater = Math.hypot(station.waterBowl[0] - charX, station.waterBowl[1] - charZ);
      const bowlDist = Math.min(dFood, dWater);
      if (bowlDist <= 1.55 && bowlDist - 0.04 < bestScore) {
        bestScore = bowlDist - 0.04;
        best = {
          kind: 'world-animal-bowl',
          id: `${areaId}:bowls`,
          title: dFood <= dWater ? station.foodBowlLabel : station.waterBowlLabel,
          actionLabel: 'Futter- & Wasserschale auffüllen',
          distance: bowlDist,
        };
      }
    }
  }

  // 6. Calm meadow & sky activities (picnic blanket, pond shore, stargazing)
  if (activeTool === 'explore') {
    if (areaId === 'first-meadow') {
      const picnicDist = Math.hypot(
        FIRST_MEADOW_PICNIC_SPOT.x - charX,
        FIRST_MEADOW_PICNIC_SPOT.z - charZ,
      );
      if (picnicDist <= ACTIVITY_INTERACT_RADIUS && picnicDist < bestScore) {
        bestScore = picnicDist;
        best = {
          kind: 'activity',
          id: 'picnic',
          title: 'Picknickdecke',
          actionLabel: 'Picknick genießen',
          distance: picnicDist,
        };
      }

      const pondShoreDist = Math.hypot(2.35 - charX, -2.45 - charZ);
      if (pondShoreDist <= ACTIVITY_INTERACT_RADIUS && pondShoreDist < bestScore) {
        bestScore = pondShoreDist;
        best = {
          kind: 'activity',
          id: 'pond-relax',
          title: 'Gartenteich',
          actionLabel: 'Am Teich entspannen',
          distance: pondShoreDist,
        };
      }
    }

    if (
      areaId === 'star-garden' ||
      areaId === 'evening-field' ||
      areaId === 'secret-grove' ||
      areaId === 'sunlit-glade' ||
      areaId === 'whispering-brook'
    ) {
      const stargazeDist =
        areaId === 'sunlit-glade'
          ? Math.hypot(14.5 - charX, -9.5 - charZ)
          : Math.hypot(0 - charX, 0 - charZ);
      if (stargazeDist <= 3.4 && stargazeDist < bestScore) {
        bestScore = stargazeDist;
        best = {
          kind: 'activity',
          id: 'stargaze',
          title:
            areaId === 'star-garden'
              ? 'Sternengarten'
              : areaId === 'secret-grove'
                ? 'Geheime Lichtung'
                : areaId === 'sunlit-glade'
                  ? 'Talblick-Terrasse'
                  : areaId === 'whispering-brook'
                    ? 'Moosbrücke am Bach'
                    : 'Abendfeld',
          actionLabel:
            areaId === 'sunlit-glade' || areaId === 'whispering-brook'
              ? 'Aussicht genießen'
              : 'Sterne beobachten',
          distance: stargazeDist,
        };
      }
    }
  }

  // 7. Walkable area gates / portals along clearing paths
  if (activeTool === 'explore' || activeTool === 'water') {
    const portals = getPortalsForArea(areaId);
    for (const portal of portals) {
      const targetDef = getGardenArea(portal.toArea);
      const isUnlocked = gardenSave.unlockedAreas.includes(portal.toArea);
      const evalRes = evaluateAreaUnlock(targetDef, gardenSave);
      if (portal.secretOnlyWhenReady && !isUnlocked && !evalRes.conditionsMet) {
        continue;
      }
      const dist = Math.hypot(
        portal.position[0] - charX,
        portal.position[1] - charZ,
      );
      if (dist <= PORTAL_INTERACT_RADIUS && dist - 0.2 < bestScore) {
        bestScore = dist - 0.2;
        best = {
          kind: 'area-portal',
          id: portal.id,
          targetAreaId: portal.toArea,
          title: targetDef.shortName,
          actionLabel: isUnlocked
            ? portal.label
            : evalRes.canUnlock
              ? `${targetDef.shortName} freischalten`
              : `${targetDef.shortName} ansehen`,
          distance: dist,
        };
      }
    }
  }

  return best;
}

export function triggerNearestCharacterInteraction(): boolean {
  const state = useGameStore.getState();
  if (
    state.journalOpen ||
    state.activeMemoryId ||
    state.activeCustomMomentId ||
    state.activeSurpriseId
  ) {
    return false;
  }

  if (state.characterPose !== 'stand') {
    state.standUpOrWakeUp();
    return true;
  }

  const target = findNearestInteractiveTarget(
    state.currentArea,
    characterMotionState.x,
    characterMotionState.z,
  );

  if (!target) {
    if (state.heldPaperBoatId) {
      state.launchHeldPaperBoatNearCharacter();
      return true;
    }
    if (state.heldWorldItemId) {
      state.dropHeldWorldItemAtCharacter();
      return true;
    }
    state.setActionFeedback('Tritt näher an eine Blume, Dekoration oder Erinnerung heran.');
    return false;
  }

  // Trigger procedural character reach / interact animation
  characterMotionState.interactionTimer = 0.46;

  if (target.kind === 'memory') {
    state.openMemory(target.id);
    return true;
  }

  if (target.kind === 'custom-moment') {
    state.openCustomMoment(target.id, false);
    return true;
  }

  if (target.kind === 'surprise') {
    state.openSurprise(target.id, false);
    return true;
  }

  if (target.kind === 'plant') {
    state.selectPlant(target.id);
    if (target.plantAction === 'harvest') {
      state.harvestPlantSeeds(target.id);
    } else {
      state.waterPlant(target.id);
    }
    return true;
  }

  if (target.kind === 'paper-boat-launch') {
    state.launchHeldPaperBoatNearCharacter();
    return true;
  }

  if (target.kind === 'paper-boat-pickup') {
    if (
      target.id === 'egg-paperboat-brook' &&
      !isEasterEggDiscovered('egg-paperboat-brook')
    ) {
      const egg = HIDDEN_EASTER_EGGS.find((e) => e.id === 'egg-paperboat-brook');
      const picked = state.pickUpPaperBoat(target.id, { silentFeedback: true });
      if (egg && picked) {
        discoverEasterEgg(egg, ' — Du hältst das Boot nun in der Hand.');
      }
      return true;
    }
    state.pickUpPaperBoat(target.id);
    return true;
  }

  if (target.kind === 'easter-egg') {
    const egg = HIDDEN_EASTER_EGGS.find((e) => e.id === target.id);
    if (egg) {
      discoverEasterEgg(egg);
      return true;
    }
  }

  if (target.kind === 'botanical-spot') {
    const spot = BOTANICAL_GATHER_SPOTS.find((s) => s.id === target.id);
    if (spot) {
      collectBotanicalSpot(spot);
      return true;
    }
  }

  if (target.kind === 'world-light') {
    state.toggleWorldLight(target.id);
    return true;
  }

  if (target.kind === 'world-openable') {
    state.toggleOpenedWorldObject(target.id);
    return true;
  }

  if (target.kind === 'world-mechanism') {
    state.triggerWorldMechanism(target.id);
    return true;
  }

  if (target.kind === 'world-gather') {
    state.gatherWorldSpot(target.id);
    return true;
  }

  if (target.kind === 'world-pickup') {
    state.pickUpWorldItem(target.id);
    return true;
  }

  if (target.kind === 'world-place-spot') {
    state.placeHeldWorldItemAt(target.id);
    return true;
  }

  if (target.kind === 'world-inspectable') {
    state.inspectWorldFeature(target.id);
    return true;
  }

  if (target.kind === 'world-seat') {
    const seat = INTERACTIVE_SEATS.find((s) => s.id === target.id);
    if (seat) {
      const seatY =
        resolvePropWorldY(seat.areaId, seat.seatX, seat.seatZ, {
          absoluteY: seat.absoluteY,
          yOffset: seat.seatYOffset,
        }) + (seat.kind === 'rowboat' ? getCurrentWaterLevelOffset() : 0);
      state.sitOnTarget({
        label: seat.title,
        seatX: seat.seatX,
        seatY,
        seatZ: seat.seatZ,
        seatYaw: seat.seatYaw,
        returnX: seat.returnX,
        returnZ: seat.returnZ,
      });
      return true;
    }
  }

  if (target.kind === 'bench') {
    if (target.id.startsWith('deco-bench:')) {
      const decoId = target.id.slice('deco-bench:'.length);
      const deco = state.gardenSave.decorations.find((d) => d.id === decoId);
      if (deco) {
        const forwardX = Math.sin(deco.rotationY);
        const forwardZ = Math.cos(deco.rotationY);
        state.sitOnTarget({
          label: 'die Holzgartenbank',
          seatX: deco.position[0] + forwardX * 0.05,
          seatY:
            deco.position[1] +
            getSitRootYForSurface(
              DECO_BENCH_CUSHION.position[1] + DECO_BENCH_CUSHION.size[1] / 2,
            ),
          seatZ: deco.position[2] + forwardZ * 0.05,
          seatYaw: deco.rotationY,
          returnX: deco.position[0] + forwardX * 0.85,
          returnZ: deco.position[2] + forwardZ * 0.85,
        });
        return true;
      }
    }
    if (target.id === 'first-meadow-tea-bench') {
      const cos = Math.cos(FIRST_MEADOW_TEA_NOOK.rotY);
      const sin = Math.sin(FIRST_MEADOW_TEA_NOOK.rotY);
      const wx = FIRST_MEADOW_TEA_NOOK.x - 0.98 * cos + 0.12 * sin;
      const wz = FIRST_MEADOW_TEA_NOOK.z + 0.98 * sin + 0.12 * cos;
      const teaY = getFirstMeadowHeight(FIRST_MEADOW_TEA_NOOK.x, FIRST_MEADOW_TEA_NOOK.z) - 0.02;
      state.sitOnTarget({
        label: 'die Tee-Gartenbank',
        seatX: wx,
        seatY: teaY + getSitRootYForSurface(SEAT_SURFACE_Y.teaBench),
        seatZ: wz,
        seatYaw: Math.PI / 2 - 0.1 + FIRST_MEADOW_TEA_NOOK.rotY,
        returnX: FIRST_MEADOW_TEA_NOOK.x,
        returnZ: FIRST_MEADOW_TEA_NOOK.z + 1.15,
      });
      return true;
    }
    const expandedBench = EXPANDED_AREA_BENCHES.find((b) => b.id === target.id);
    if (expandedBench) {
      const y = getAreaHeight(expandedBench.areaId, expandedBench.x, expandedBench.z) - 0.02;
      state.sitOnTarget({
        label: expandedBench.label,
        seatX: expandedBench.x,
        seatY: y + getSitRootYForSurface(SEAT_SURFACE_Y.expandedBench),
        seatZ: expandedBench.z,
        seatYaw: expandedBench.rotY,
        returnX: getExpandedBenchReturnPosition(expandedBench).x,
        returnZ: getExpandedBenchReturnPosition(expandedBench).z,
      });
      return true;
    }
    if (target.id === 'star-garden-bench') {
      state.sitOnTarget(getStarGardenBenchSitSpot());
    } else {
      state.sitOnTarget({
        ...getGardenBenchSitSpot(),
        focusPreset: state.cameraMode === 'free' ? 'bench' : undefined,
      });
    }
    return true;
  }

  if (target.kind === 'house-door') {
    state.toggleGardenHouseDoor();
    return true;
  }

  if (target.kind === 'house-zone') {
    if (target.id === 'atticLadder') {
      state.setGardenHouseFloor('attic');
    } else if (target.id === 'atticHatch') {
      state.setGardenHouseFloor('ground');
    } else if (target.id === 'customizer') {
      state.openHouseCustomizer();
    } else if (target.id === 'atticTrunk') {
      state.openJournal('memories', 'vault');
    } else if (target.id === 'atticTelescope') {
      state.setActionFeedback(
        'Durch das Dachboden-Teleskop überblickst du den gesamten Garten.',
      );
    } else if (target.id === 'atticCushion') {
      const baseGroundY =
        getFirstMeadowHeight(GARDEN_HOUSE_CENTER.x, GARDEN_HOUSE_CENTER.z) - 0.04;
      const atticFloorY = baseGroundY + GARDEN_HOUSE_ATTIC_FLOOR_LOCAL_Y;
      state.sitOnTarget({
        label: 'das Dachboden-Kissennest',
        seatX: GARDEN_HOUSE_CENTER.x - 0.85,
        seatY: atticFloorY + getSitRootYForSurface(ATTIC_NEST_SEAT_SURFACE_Y),
        seatZ: GARDEN_HOUSE_CENTER.z + 1.05,
        seatYaw: 0.48,
        returnX: GARDEN_HOUSE_CENTER.x - 0.25,
        returnZ: GARDEN_HOUSE_CENTER.z + 0.82,
      });
    } else if (target.id === 'fireplace') {
      state.setActionFeedback('Im Kamin knistert wohlig warmes Holzfeuer.');
    } else if (target.id === 'desk') {
      state.openJournal('memories', 'moments');
    } else if (target.id === 'photoWall') {
      state.openJournal('memories', 'gallery');
    } else if (target.id === 'storage') {
      state.openJournal('pouch');
    } else if (target.id === 'plantRoom') {
      state.openJournal('lexikon');
    } else if (target.id === 'rest') {
      state.lieInBedAndSleep();
    } else if (target.id === 'armchair') {
      const baseGroundY =
        getFirstMeadowHeight(GARDEN_HOUSE_CENTER.x, GARDEN_HOUSE_CENTER.z) - 0.04;
      const floorWorldY = baseGroundY + GARDEN_HOUSE_FLOOR_LOCAL_Y;
      state.sitOnTarget({
        label: 'den Lesesessel',
        seatX: GARDEN_HOUSE_CENTER.x - 1.88,
        seatY: floorWorldY + getSitRootYForSurface(ARMCHAIR_CUSHION_TOP_Y),
        seatZ: GARDEN_HOUSE_CENTER.z + 0.17,
        seatYaw: Math.PI / 2 + 0.32,
        returnX: GARDEN_HOUSE_CENTER.x - 1.28,
        returnZ: GARDEN_HOUSE_CENTER.z + 0.18,
      });
    } else if (target.id === 'windowSouth') {
      state.toggleGardenHouseWindows();
    } else if (target.id === 'petCorner') {
      state.openJournal('memories', 'companions');
    }
    return true;
  }

  if (target.kind === 'pet') {
    requestPetInteraction(target.id, 'pet');
    return true;
  }

  if (target.kind === 'world-animal-bowl') {
    state.refillAreaBowls(state.currentArea, 'both');
    return true;
  }

  if (target.kind === 'activity') {
    if (
      target.id === 'picnic' ||
      target.id === 'pond-relax' ||
      target.id === 'stargaze'
    ) {
      state.startGardenActivity(target.id);
      return true;
    }
  }

  if (target.kind === 'area-portal' && target.targetAreaId) {
    const targetAreaId = target.targetAreaId;
    const fromArea = state.currentArea;
    if (state.gardenSave.unlockedAreas.includes(targetAreaId)) {
      state.switchArea(targetAreaId, fromArea);
      return true;
    }
    const unlockedNow = state.unlockArea(targetAreaId, fromArea);
    if (!unlockedNow) {
      const areaDef = getGardenArea(targetAreaId);
      const evalRes = evaluateAreaUnlock(areaDef, state.gardenSave);
      state.setActionFeedback(
        evalRes.missingSummary
          ? `${areaDef.name}: ${evalRes.missingSummary}`
          : `${areaDef.name} ist noch verschlossen.`,
      );
    }
    return true;
  }

  if (target.kind === 'decoration') {
    if (state.activeTool === 'edit') {
      state.selectDecoration(target.id);
      return true;
    }
    const deco = state.gardenSave.decorations.find((d) => d.id === target.id);
    if (deco?.itemId === 'copper-wind-chime') {
      playWindChimeSound();
      state.setActionFeedback('Das Kupfer-Windspiel klingt sanft im Gartenwind.');
      return true;
    }
    if (deco?.itemId === 'painted-birdhouse-post') {
      playBirdChirpSound();
      state.setActionFeedback('Ein kleiner Singvogel zwitschert fröhlich vom Häuschen.');
      return true;
    }
    state.selectDecoration(target.id);
    return true;
  }

  return false;
}

export function useNearbyInteractiveTarget(
  enabled: boolean,
): NearbyInteractiveTarget | null {
  const [nearby, setNearby] = useState<NearbyInteractiveTarget | null>(null);
  const currentArea = useGameStore((state) => state.currentArea);
  const activeTool = useGameStore((state) => state.activeTool);
  const gardenHouseDoorOpen = useGameStore((state) => state.gardenHouseDoorOpen);
  const gardenHouseFloor = useGameStore((state) => state.gardenHouseFloor);
  const gardenHouseWindowsOpen = useGameStore(
    (state) => state.gardenHouseWindowsOpen,
  );
  const characterPose = useGameStore((state) => state.characterPose);
  const playerInsideGardenHouse = useGameStore(
    (state) => state.playerInsideGardenHouse,
  );
  const worldInteractionRevision = useGameStore(
    (state) => state.worldInteractionRevision,
  );

  useEffect(() => {
    if (!enabled) {
      // Reset stale proximity state when interaction is disabled.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setNearby(null);
      return;
    }

    const update = () => {
      const stateArea = useGameStore.getState().currentArea;
      checkAndDismissOutOfRangeInteractions(
        stateArea,
        characterMotionState.x,
        characterMotionState.z,
      );

      const next = findNearestInteractiveTarget(
        stateArea,
        characterMotionState.x,
        characterMotionState.z,
      );
      setNearby((prev) => {
        if (
          prev?.id === next?.id &&
          prev?.kind === next?.kind &&
          prev?.actionLabel === next?.actionLabel
        ) {
          return prev;
        }
        return next;
      });
    };

    update();
    const timer = window.setInterval(update, 140);
    return () => window.clearInterval(timer);
  }, [
    enabled,
    currentArea,
    activeTool,
    gardenHouseDoorOpen,
    gardenHouseFloor,
    gardenHouseWindowsOpen,
    characterPose,
    playerInsideGardenHouse,
    worldInteractionRevision,
  ]);

  return nearby;
}
