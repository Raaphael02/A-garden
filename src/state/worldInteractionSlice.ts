import { getSeedInventoryKey } from '../growth/starterGarden';
import { getResourceInventoryKey, type ResourceId } from '../inventory/inventoryCatalog';
import { characterMotionState } from '../character/characterState';
import {
  playAeolianHarpSound,
  playCrystalResonanceSound,
  playGentleSurpriseSound,
  playHerbGatherSound,
  playPaperRustleSound,
  playSpatialSpringSound,
  playStoneLeverSound,
  playWaterMechanismSound,
  playWoodenLatchSound,
  setSecretGroveSpringFlow,
} from '../audio/gentleSounds';
import {
  getSpatialAudio,
  getStereoPan,
} from '../audio/acousticSimulation';
import {
  INTERACTIVE_GATHER_SPOTS,
  INTERACTIVE_INSPECTABLES,
  INTERACTIVE_LIGHTS,
  INTERACTIVE_MECHANISMS,
  INTERACTIVE_OPENABLES,
  INTERACTIVE_PICKUPS,
  INTERACTIVE_PLACE_SPOTS,
  isRepeatableMechanism,
  resolvePropWorldY,
  shouldPlayCrystalToneOnToggle,
} from '../world/props/worldInteractionCatalog';
import {
  PAPER_BOAT_SPECS,
  findNearestValidWaterLaunchPoint,
  getPaperBoatRuntime,
  getPaperBoatSpec,
  isWithinPaperBoatReach,
  placePaperBoatInWaterRuntime,
  resolveBoatWaterPlacement,
  setPaperBoatHeldRuntime,
  snapshotPaperBoatRuntimes,
} from '../world/props/paperBoatState';
import {
  getArchaeologyProgress,
  getArchaeologySite,
  recordArchaeologyDiscovery,
} from '../world/archaeology';
import type {
  GameState,
  GameStateSlice,
} from './gameStateTypes';

/**
 * Save patch persisting fleet position/state/count after a boat action.
 * Runtimes must already reflect the action when this is called.
 */
function paperBoatSavePatch(
  prev: GameState,
  activePaperBoatIds: string[],
  heldPaperBoatId: string | null,
): Pick<GameState, 'gardenSave' | 'saveRevision'> {
  return {
    gardenSave: {
      ...prev.gardenSave,
      updatedAt: Date.now(),
      paperBoats: snapshotPaperBoatRuntimes(activePaperBoatIds, heldPaperBoatId),
    },
    saveRevision: prev.saveRevision + 1,
  };
}

/** Weltinteraktionen: Lichter, Mechanismen, Sammeln, Tragen und Papierboote. */
export const createWorldInteractionSlice: GameStateSlice<
  Pick<
    GameState,
  | 'toggledWorldLights'
  | 'openedWorldObjects'
  | 'activatedMechanisms'
  | 'gatherSpotTimestamps'
  | 'heldWorldItemId'
  | 'heldPaperBoatId'
  | 'activePaperBoatIds'
  | 'placedWorldItems'
  | 'inspectedFeature'
  | 'discoveredSecretFeatures'
  | 'worldInteractionRevision'
  | 'toggleWorldLight'
  | 'toggleOpenedWorldObject'
  | 'triggerWorldMechanism'
  | 'gatherWorldSpot'
  | 'pickUpWorldItem'
  | 'placeHeldWorldItemAt'
  | 'dropHeldWorldItemAtCharacter'
  | 'pickUpPaperBoat'
  | 'launchHeldPaperBoatAt'
  | 'launchHeldPaperBoatNearCharacter'
  | 'foldExtraPaperBoat'
  | 'syncPaperBoatPositionsToSave'
  | 'inspectWorldFeature'
  | 'closeInspectedFeature'
  >
> = (set, get) => ({
  toggledWorldLights: {},
  openedWorldObjects: {},
  activatedMechanisms: {},
  gatherSpotTimestamps: {},
  heldWorldItemId: null,
  heldPaperBoatId: null,
  activePaperBoatIds: ['egg-paperboat-brook'],
  placedWorldItems: {},
  inspectedFeature: null,
  discoveredSecretFeatures: [],
  worldInteractionRevision: 0,
  toggleWorldLight: (lightId) => {
    const def = INTERACTIVE_LIGHTS.find((l) => l.id === lightId);
    if (!def) return;
    set((prev) => {
      const current = prev.toggledWorldLights[lightId] ?? (def.defaultOn ?? true);
      const next = !current;
      playWoodenLatchSound(next);
      return {
        toggledWorldLights: {
          ...prev.toggledWorldLights,
          [lightId]: next,
        },
        worldInteractionRevision: prev.worldInteractionRevision + 1,
        actionFeedback: next
          ? `${def.title} eingeschaltet`
          : `${def.title} ausgeschaltet`,
      };
    });
  },
  toggleOpenedWorldObject: (openableId) => {
    const def = INTERACTIVE_OPENABLES.find((o) => o.id === openableId);
    if (!def) return;
    set((prev) => {
      const current = Boolean(prev.openedWorldObjects[openableId]);
      const next = !current;
      playWoodenLatchSound(next);
      const inspectPatch =
        next && def.inspectTitle && def.inspectBody
          ? {
              inspectedFeature: {
                id: def.id,
                title: def.inspectTitle,
                subtitle: def.inspectSubtitle ?? def.title,
                body: def.inspectBody,
                loreTag: def.title,
              },
            }
          : {};
      return {
        openedWorldObjects: {
          ...prev.openedWorldObjects,
          [openableId]: next,
        },
        worldInteractionRevision: prev.worldInteractionRevision + 1,
        actionFeedback: next ? `${def.title} geöffnet` : `${def.title} geschlossen`,
        ...inspectPatch,
      };
    });
  },
  triggerWorldMechanism: (mechanismId) => {
    const def = INTERACTIVE_MECHANISMS.find((m) => m.id === mechanismId);
    if (!def) return;
    set((prev) => {
      const current = Boolean(prev.activatedMechanisms[mechanismId]);
      const next = isRepeatableMechanism(def) ? true : !current;
      if (def.kind === 'alcove-switch') {
        // Steinhebel: Schaben + Einrasten + Siegel-Klang (Punkt 8),
        // nicht der Holzriegel der Türen.
        playStoneLeverSound(next);
      } else if (def.kind === 'moon-well') {
        // Dauergeräusch folgt dem sichtbaren Flow (Punkt 9).
        setSecretGroveSpringFlow(next);
        // Quelle: räumliches Rinnsal von der Austrittsstelle her,
        // nicht der generische Wasser-Klang aus der Mitte.
        const spatial = getSpatialAudio(
          def.x,
          def.z,
          characterMotionState.x,
          characterMotionState.z,
          [],
          1.6,
          12,
        );
        playSpatialSpringSound({
          pan: getStereoPan(
            def.x,
            def.z,
            characterMotionState.x,
            characterMotionState.z,
            characterMotionState.yaw,
          ),
          gain: spatial.gain,
          lowpassHz: spatial.lowpassHz,
        });
      } else if (def.soundKind === 'water') {
        playWaterMechanismSound();
      } else if (def.soundKind === 'harp') {
        playAeolianHarpSound();
      } else if (shouldPlayCrystalToneOnToggle(def, next)) {
        // Kristalllicht dimmen / Kristallklang beenden bleibt still.
        playCrystalResonanceSound(def.crystalIndex ?? 0);
      } else if (def.soundKind === 'latch') {
        playWoodenLatchSound(next);
      } else if (def.soundKind !== 'crystal') {
        playGentleSurpriseSound('wind-bell');
      }

      if (def.kind === 'moon-fountain' || def.kind === 'water-touch' || def.kind === 'birdbath-fountain' || def.kind === 'moon-well') {
        const y = resolvePropWorldY(def.areaId, def.x, def.z, { absoluteY: def.absoluteY });
        get().spawnWaterSplash([def.x, y + 0.12, def.z]);
      }

      return {
        activatedMechanisms: {
          ...prev.activatedMechanisms,
          [mechanismId]: next,
        },
        worldInteractionRevision: prev.worldInteractionRevision + 1,
        actionFeedback:
          current && next && def.feedbackRepeat
            ? def.feedbackRepeat
            : next
              ? def.feedbackOn
              : (def.feedbackOff ?? def.feedbackOn),
      };
    });
  },
  gatherWorldSpot: (spotId) => {
    const def = INTERACTIVE_GATHER_SPOTS.find((s) => s.id === spotId);
    if (!def) return false;
    const now = Date.now();
    const last = get().gatherSpotTimestamps[spotId] ?? 0;
    const remSec = Math.ceil((last + def.cooldownSec * 1000 - now) / 1000);
    if (remSec > 0) {
      set({
        actionFeedback: `${def.title} blüht bald wieder nach (${remSec}s).`,
      });
      return false;
    }

    playHerbGatherSound();
    set((prev) => {
      const nextInv = { ...prev.gardenSave.inventory };
      if (def.rewardKey.startsWith('seed:')) {
        const speciesId = def.rewardKey.slice('seed:'.length);
        const seedKey = getSeedInventoryKey(speciesId);
        nextInv[seedKey] = (nextInv[seedKey] ?? 0) + 1;
        const dewKey = getResourceInventoryKey('dewdrop');
        nextInv[dewKey] = (nextInv[dewKey] ?? 0) + 1;
      } else if (def.rewardKey.startsWith('resource:')) {
        const resId = def.rewardKey.slice('resource:'.length) as ResourceId;
        const resKey = getResourceInventoryKey(resId);
        nextInv[resKey] = (nextInv[resKey] ?? 0) + 1;
        const pollenKey = getResourceInventoryKey('pollen');
        nextInv[pollenKey] = (nextInv[pollenKey] ?? 0) + 1;
      }
      return {
        gatherSpotTimestamps: {
          ...prev.gatherSpotTimestamps,
          [spotId]: now,
        },
        worldInteractionRevision: prev.worldInteractionRevision + 1,
        actionFeedback: `Gesammelt: ${def.rewardLabel}`,
        gardenSave: {
          ...prev.gardenSave,
          updatedAt: now,
          inventory: nextInv,
        },
        saveRevision: prev.saveRevision + 1,
      };
    });
    return true;
  },
  pickUpWorldItem: (pickupId) => {
    if (get().heldPaperBoatId) {
      set({
        actionFeedback: 'Setze zuerst das Papierboot ins Wasser, bevor du etwas anderes trägst.',
      });
      return;
    }
    const def = INTERACTIVE_PICKUPS.find((p) => p.id === pickupId);
    if (!def) return;
    playWoodenLatchSound(true);
    set((prev) => ({
      heldWorldItemId: pickupId,
      worldInteractionRevision: prev.worldInteractionRevision + 1,
      actionFeedback: `${def.title} aufgenommen – wähle eine Ablage oder drücke E zum Abstellen.`,
    }));
  },
  placeHeldWorldItemAt: (spotId) => {
    const heldId = get().heldWorldItemId;
    if (!heldId) return;
    const itemDef = INTERACTIVE_PICKUPS.find((p) => p.id === heldId);
    const spotDef = INTERACTIVE_PLACE_SPOTS.find((s) => s.id === spotId);
    if (!itemDef || !spotDef) return;
    const y = resolvePropWorldY(spotDef.areaId, spotDef.x, spotDef.z, {
      absoluteY: spotDef.absoluteY,
      yOffset: spotDef.yOffset,
      insideHouse: spotDef.insideHouse,
    });
    playWoodenLatchSound(false);
    set((prev) => ({
      heldWorldItemId: null,
      placedWorldItems: {
        ...prev.placedWorldItems,
        [heldId]: { x: spotDef.x, y, z: spotDef.z, spotId },
      },
      worldInteractionRevision: prev.worldInteractionRevision + 1,
      actionFeedback: `${itemDef.title} auf ${spotDef.title} abgestellt.`,
    }));
  },
  dropHeldWorldItemAtCharacter: () => {
    const heldId = get().heldWorldItemId;
    if (!heldId) return;
    const itemDef = INTERACTIVE_PICKUPS.find((p) => p.id === heldId);
    if (!itemDef) return;
    const x = characterMotionState.x + Math.sin(characterMotionState.yaw) * 0.55;
    const z = characterMotionState.z + Math.cos(characterMotionState.yaw) * 0.55;
    const y = characterMotionState.y;
    playWoodenLatchSound(false);
    set((prev) => ({
      heldWorldItemId: null,
      placedWorldItems: {
        ...prev.placedWorldItems,
        [heldId]: { x, y, z },
      },
      worldInteractionRevision: prev.worldInteractionRevision + 1,
      actionFeedback: `${itemDef.title} behutsam abgestellt.`,
    }));
  },
  pickUpPaperBoat: (boatId, options) => {
    const state = get();
    if (state.heldWorldItemId) {
      set({ actionFeedback: 'Stelle zuerst den getragenen Gegenstand ab.' });
      return false;
    }
    if (state.heldPaperBoatId && state.heldPaperBoatId !== boatId) {
      set({ actionFeedback: 'Setze zuerst dein aktuelles Papierboot ins Wasser.' });
      return false;
    }
    const spec = getPaperBoatSpec(boatId);
    if (!spec) return false;
    const rt = getPaperBoatRuntime(boatId);
    if (!state.activePaperBoatIds.includes(boatId) || !rt || rt.location !== 'water') {
      return false;
    }
    // Same reach for E key and click: no grabbing boats across the valley
    // or from the other side of the cliff.
    if (
      state.currentArea !== 'whispering-brook' ||
      !isWithinPaperBoatReach(
        characterMotionState.x,
        characterMotionState.y,
        characterMotionState.z,
        rt.x,
        rt.y,
        rt.z,
      )
    ) {
      set({
        actionFeedback:
          'Das Papierboot ist zu weit entfernt — tritt näher ans Ufer oder auf die Brücke.',
      });
      return false;
    }
    setPaperBoatHeldRuntime(boatId);
    playPaperRustleSound();
    set((prev) => ({
      heldPaperBoatId: boatId,
      worldInteractionRevision: prev.worldInteractionRevision + 1,
      actionFeedback: options?.silentFeedback
        ? prev.actionFeedback
        : `${spec.title} aufgenommen — klicke ins Wasser in Reichweite oder drücke E am Ufer zum Aussetzen.`,
      ...paperBoatSavePatch(prev, prev.activePaperBoatIds, boatId),
    }));
    return true;
  },
  launchHeldPaperBoatAt: (x, z) => {
    const heldId = get().heldPaperBoatId;
    if (!heldId) return false;
    const spec = getPaperBoatSpec(heldId);
    if (!spec) return false;

    const placement = resolveBoatWaterPlacement(x, z, heldId);
    if (!placement) {
      set({
        actionFeedback:
          'Hier ist kein geeignetes Wasser — wähle eine freie Stelle im Bach, Becken oder Quelllauf.',
      });
      return false;
    }
    // Same reach as the E key: clicking distant water must not teleport
    // the boat (e.g. into the spring channel from the valley floor).
    if (
      get().currentArea !== 'whispering-brook' ||
      !isWithinPaperBoatReach(
        characterMotionState.x,
        characterMotionState.y,
        characterMotionState.z,
        placement.x,
        placement.cur.waterY,
        placement.z,
      )
    ) {
      set({
        actionFeedback:
          'Diese Wasserstelle ist zu weit entfernt — tritt näher ans Ufer, auf die Brücke oder an den Quelllauf.',
      });
      return false;
    }

    placePaperBoatInWaterRuntime(heldId, placement.x, placement.z);
    playWaterMechanismSound();
    const zoneMsg =
      placement.cur.zone === 'spring'
        ? `${spec.title} gleitet im Quelllauf Richtung Wasserfall!`
        : `${spec.title} gleitet sanft aufs Wasser!`;

    set((prev) => ({
      heldPaperBoatId: null,
      worldInteractionRevision: prev.worldInteractionRevision + 1,
      actionFeedback: zoneMsg,
      ...paperBoatSavePatch(prev, prev.activePaperBoatIds, null),
    }));
    return true;
  },
  launchHeldPaperBoatNearCharacter: () => {
    const heldId = get().heldPaperBoatId;
    if (!heldId) return false;
    const spec = getPaperBoatSpec(heldId);
    if (!spec) return false;

    const spot = findNearestValidWaterLaunchPoint(
      characterMotionState.x,
      characterMotionState.z,
      characterMotionState.y,
      characterMotionState.yaw,
      heldId,
    );
    if (!spot) {
      set({
        actionFeedback:
          'Tritt näher ans Wasser, auf die Brücke oder ans Ufer des Quelllaufs (über den Felsrücken erreichbar).',
      });
      return false;
    }

    placePaperBoatInWaterRuntime(heldId, spot.x, spot.z);
    playWaterMechanismSound();
    const zoneMsg =
      spot.cur.zone === 'spring'
        ? `${spec.title} gleitet im Quelllauf Richtung Wasserfall!`
        : `${spec.title} gleitet sanft aufs Wasser!`;

    set((prev) => ({
      heldPaperBoatId: null,
      worldInteractionRevision: prev.worldInteractionRevision + 1,
      actionFeedback: zoneMsg,
      ...paperBoatSavePatch(prev, prev.activePaperBoatIds, null),
    }));
    return true;
  },
  foldExtraPaperBoat: () => {
    const state = get();
    if (state.currentArea !== 'whispering-brook') return false;
    if (state.heldWorldItemId) {
      set({ actionFeedback: 'Stelle zuerst den getragenen Gegenstand ab.' });
      return false;
    }
    if (state.heldPaperBoatId) {
      set({ actionFeedback: 'Setze zuerst das Papierboot in deiner Hand ins Wasser.' });
      return false;
    }
    const nextSpec = PAPER_BOAT_SPECS.find(
      (b) => !state.activePaperBoatIds.includes(b.id),
    );
    if (!nextSpec) {
      set({ actionFeedback: 'Alle drei Papierboote sind bereits gefaltet.' });
      return false;
    }
    setPaperBoatHeldRuntime(nextSpec.id);
    playPaperRustleSound();
    set((prev) => {
      const activePaperBoatIds = [...prev.activePaperBoatIds, nextSpec.id];
      return {
        heldPaperBoatId: nextSpec.id,
        activePaperBoatIds,
        worldInteractionRevision: prev.worldInteractionRevision + 1,
        actionFeedback: `${nextSpec.title} gefaltet — wähle eine Wasserstelle in Reichweite im Bach oder an der Quelle!`,
        ...paperBoatSavePatch(prev, activePaperBoatIds, nextSpec.id),
      };
    });
    return true;
  },
  syncPaperBoatPositionsToSave: () => {
    const state = get();
    const snapshot = snapshotPaperBoatRuntimes(
      state.activePaperBoatIds,
      state.heldPaperBoatId,
    );
    const saved = state.gardenSave.paperBoats ?? [];
    const changed =
      saved.length !== snapshot.length ||
      snapshot.some((record, idx) => {
        const prevRecord = saved[idx];
        return (
          !prevRecord ||
          prevRecord.id !== record.id ||
          prevRecord.location !== record.location ||
          Math.hypot(prevRecord.x - record.x, prevRecord.z - record.z) > 0.35
        );
      });
    if (!changed) return;
    set((prev) => paperBoatSavePatch(prev, prev.activePaperBoatIds, prev.heldPaperBoatId));
  },
  inspectWorldFeature: (inspectId) => {
    const def = INTERACTIVE_INSPECTABLES.find((i) => i.id === inspectId);
    if (!def) return;
    if (def.opensTelescopeModal) {
      playCrystalResonanceSound(3);
      set({
        telescopeModalOpen: true,
        inspectedFeature: null,
        journalOpen: false,
        actionFeedback: 'Du blickst durch das Messing-Teleskop in die Tiefen des Nachthimmels.',
      });
      return;
    }
    playPaperRustleSound();
    set((prev) => {
      const alreadyFound = prev.discoveredSecretFeatures.includes(def.id);
      const nextFound =
        def.isSecret && !alreadyFound
          ? [...prev.discoveredSecretFeatures, def.id]
          : prev.discoveredSecretFeatures;
      const secretChanged = nextFound !== prev.discoveredSecretFeatures;
      // Archäologie: eigener persistenter Fortschritt neben den Secrets.
      const archaeologySite = getArchaeologySite(def.id);
      const prevArchaeologyIds = prev.gardenSave.discoveredArchaeologyIds ?? [];
      const nextArchaeologyIds = archaeologySite
        ? recordArchaeologyDiscovery(prevArchaeologyIds, def.id)
        : prevArchaeologyIds;
      const archaeologyChanged = nextArchaeologyIds !== prevArchaeologyIds;
      const archaeologyProgress = archaeologySite
        ? getArchaeologyProgress(nextArchaeologyIds)
        : null;
      return {
        inspectedFeature: {
          id: def.id,
          title: def.title,
          subtitle: def.subtitle,
          body: def.body,
          loreTag: def.loreTag,
        },
        discoveredSecretFeatures: nextFound,
        // Geheimnisse leben im Spielstand (und damit im Backup),
        // der Store-Wert ist nur der reaktive Spiegel.
        ...(secretChanged || archaeologyChanged
          ? {
              gardenSave: {
                ...prev.gardenSave,
                discoveredSecretFeatureIds: nextFound,
                discoveredArchaeologyIds: nextArchaeologyIds,
                updatedAt: Date.now(),
              },
              saveRevision: prev.saveRevision + 1,
            }
          : {}),
        worldInteractionRevision: prev.worldInteractionRevision + 1,
        actionFeedback:
          archaeologySite && archaeologyChanged && archaeologyProgress
            ? archaeologyProgress.complete
              ? `Archäologie vollständig: ${def.title} (${archaeologyProgress.found}/${archaeologyProgress.total}) – die Geschichte des Gartens ist erzählt!`
              : `Fundstück entdeckt: ${def.title} (${archaeologyProgress.found}/${archaeologyProgress.total}, Kapitel „${archaeologySite.chapterTitle}“)`
            : def.isSecret && !alreadyFound
              ? `Verborgener Ort entdeckt: ${def.title}!`
              : def.title,
      };
    });
  },
  closeInspectedFeature: () => set({ inspectedFeature: null }),
});
