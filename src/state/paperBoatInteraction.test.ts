import { beforeEach, describe, expect, it } from 'vitest';
import { characterMotionState } from '../character/characterState';
import { createDefaultGardenSaveData } from '../storage/saveSchema';
import {
  ensurePaperBoatRuntime,
  getPaperBoatRuntime,
  resetAllPaperBoatRuntimes,
} from '../world/props/paperBoatState';
import { useGameStore } from './useGameStore';

function resetBoatScenario(charX: number, charY: number, charZ: number) {
  resetAllPaperBoatRuntimes();
  ensurePaperBoatRuntime('egg-paperboat-brook');
  characterMotionState.x = charX;
  characterMotionState.y = charY;
  characterMotionState.z = charZ;
  useGameStore.setState({
    currentArea: 'whispering-brook',
    heldPaperBoatId: null,
    heldWorldItemId: null,
    activePaperBoatIds: ['egg-paperboat-brook'],
    gardenSave: createDefaultGardenSaveData(1000),
    actionFeedback: null,
  });
}

describe('paper boat distance enforcement (E key and click share the store actions)', () => {
  beforeEach(() => {
    resetBoatScenario(0, 0, 0);
  });

  it('rejects pickup from far away with feedback and keeps the boat in water', () => {
    const picked = useGameStore.getState().pickUpPaperBoat('egg-paperboat-brook');
    expect(picked).toBe(false);
    expect(useGameStore.getState().heldPaperBoatId).toBeNull();
    expect(getPaperBoatRuntime('egg-paperboat-brook')?.location).toBe('water');
    expect(useGameStore.getState().actionFeedback).toContain('zu weit entfernt');
  });

  it('allows pickup near the bank and persists the held state', () => {
    resetBoatScenario(12.25, 0, -9.5);
    const picked = useGameStore.getState().pickUpPaperBoat('egg-paperboat-brook');
    expect(picked).toBe(true);
    expect(useGameStore.getState().heldPaperBoatId).toBe('egg-paperboat-brook');
    expect(useGameStore.getState().gardenSave.paperBoats).toEqual([
      expect.objectContaining({ id: 'egg-paperboat-brook', location: 'held' }),
    ]);
  });

  it('rejects click-launch into the distant spring channel, allows nearby water', () => {
    resetBoatScenario(12.25, 0, -9.5);
    expect(useGameStore.getState().pickUpPaperBoat('egg-paperboat-brook')).toBe(true);

    // Spring channel above the waterfall (along=4, across=0): valid water,
    // but far from the character at the pool bank.
    const launchedFar = useGameStore
      .getState()
      .launchHeldPaperBoatAt(22.6 - Math.SQRT1_2 * 4, -22.2 + Math.SQRT1_2 * 4);
    expect(launchedFar).toBe(false);
    expect(useGameStore.getState().heldPaperBoatId).toBe('egg-paperboat-brook');
    expect(useGameStore.getState().actionFeedback).toContain('zu weit entfernt');

    const launchedNear = useGameStore.getState().launchHeldPaperBoatAt(12.25, -11.95);
    expect(launchedNear).toBe(true);
    expect(useGameStore.getState().heldPaperBoatId).toBeNull();
    expect(useGameStore.getState().gardenSave.paperBoats).toEqual([
      expect.objectContaining({
        id: 'egg-paperboat-brook',
        location: 'water',
        x: 12.25,
        z: -11.95,
      }),
    ]);
  });
});
