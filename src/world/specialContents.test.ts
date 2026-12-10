import { describe, expect, it } from 'vitest';
import {
  ARCHAEOLOGY_SITES,
  getArchaeologyProgress,
  isArchaeologySiteId,
  recordArchaeologyDiscovery,
} from './archaeology';
import {
  NATURE_SPIRITS,
  createNatureSpiritState,
  getDistortedDelta,
  getDreamSpatialFactor,
  getDreamState,
  getNatureSpiritActivity,
  getTimeDistortionFactor,
  getUnderwaterImmersion,
  getUnderwaterQuality,
  stepNatureSpirit,
} from './specialContents';
import {
  applyImpulse,
  createPhysicsBody,
  stepFloatingBody,
  stepRollingBody,
} from './physicsObjects';
import { normalizeGardenSaveData } from '../storage/saveSchema';

describe('archaeology', () => {
  it('has unique sites across areas with stories', () => {
    const ids = new Set(ARCHAEOLOGY_SITES.map((s) => s.id));
    expect(ids.size).toBe(ARCHAEOLOGY_SITES.length);
    expect(new Set(ARCHAEOLOGY_SITES.map((s) => s.areaId)).size).toBeGreaterThanOrEqual(7);
    for (const site of ARCHAEOLOGY_SITES) {
      expect(site.body.length).toBeGreaterThan(60);
      expect(isArchaeologySiteId(site.id)).toBe(true);
    }
  });

  it('tracks progress, chapters and next site; unknown ids do not count', () => {
    const empty = getArchaeologyProgress(undefined);
    expect(empty.found).toBe(0);
    expect(empty.nextSite?.id).toBe(ARCHAEOLOGY_SITES[0].id);

    const firstChapter = ARCHAEOLOGY_SITES.filter(
      (s) => s.chapterId === ARCHAEOLOGY_SITES[0].chapterId,
    ).map((s) => s.id);
    const progress = getArchaeologyProgress([...firstChapter, 'bogus', firstChapter[0]]);
    expect(progress.found).toBe(firstChapter.length);
    expect(progress.completedChapters).toContain(ARCHAEOLOGY_SITES[0].chapterTitle);
    expect(progress.complete).toBe(false);

    const all = getArchaeologyProgress(ARCHAEOLOGY_SITES.map((s) => s.id));
    expect(all.complete).toBe(true);
    expect(all.fraction).toBe(1);
    expect(all.nextSite).toBeNull();
  });

  it('records discoveries idempotently', () => {
    const once = recordArchaeologyDiscovery(undefined, ARCHAEOLOGY_SITES[0].id);
    expect(once).toEqual([ARCHAEOLOGY_SITES[0].id]);
    expect(recordArchaeologyDiscovery(once, ARCHAEOLOGY_SITES[0].id)).toBe(once);
    expect(recordArchaeologyDiscovery(once, 'nope')).toBe(once);
  });

  it('persists in the save schema and old saves stay compatible', () => {
    const legacy = normalizeGardenSaveData({ version: 1, plants: [] });
    expect(legacy.discoveredArchaeologyIds).toEqual([]);
    const withFinds = normalizeGardenSaveData({
      discoveredArchaeologyIds: [ARCHAEOLOGY_SITES[0].id, ARCHAEOLOGY_SITES[0].id, 7, ''],
    });
    expect(withFinds.discoveredArchaeologyIds).toEqual([ARCHAEOLOGY_SITES[0].id]);
    const broken = normalizeGardenSaveData({ discoveredArchaeologyIds: 'nope' });
    expect(broken.discoveredArchaeologyIds).toEqual([]);
  });
});

describe('nature spirits', () => {
  const fox = NATURE_SPIRITS[0];

  it('are rare: night/fog high, day/thunderstorm near zero, wrong area zero', () => {
    expect(getNatureSpiritActivity(fox, 'secret-grove', 'night', 'foggy')).toBe(1);
    expect(getNatureSpiritActivity(fox, 'secret-grove', 'day', 'clear')).toBeLessThan(0.1);
    expect(getNatureSpiritActivity(fox, 'secret-grove', 'night', 'thunderstorm')).toBeLessThan(0.1);
    expect(getNatureSpiritActivity(fox, 'first-meadow', 'night', 'foggy')).toBe(0);
  });

  it('flees a fast/close player and stays inside its home radius', () => {
    const state = createNatureSpiritState(fox.id, 0, 0, 1);
    for (let i = 0; i < 120; i++) {
      stepNatureSpirit(state, fox, {
        deltaSec: 1 / 30,
        elapsedSec: i / 30,
        playerX: state.x + 0.5,
        playerZ: state.z,
        playerSpeed: 4,
        homeX: 0,
        homeZ: 0,
        homeRadius: 6,
      });
    }
    expect(state.mood).toBe('flee');
    expect(Math.hypot(state.x, state.z)).toBeLessThanOrEqual(6.6);
  });

  it('approaches a calm player curiously without touching them', () => {
    const state = createNatureSpiritState(fox.id, 5, 0, 0);
    state.moodTimer = 0;
    for (let i = 0; i < 600; i++) {
      stepNatureSpirit(state, fox, {
        deltaSec: 1 / 30,
        elapsedSec: i / 30,
        playerX: 0,
        playerZ: 0,
        playerSpeed: 0,
        homeX: 2,
        homeZ: 0,
        homeRadius: 7,
      });
    }
    const dist = Math.hypot(state.x, state.z);
    expect(dist).toBeLessThan(5);
    expect(dist).toBeGreaterThan(fox.shyRadius * 0.8);
  });
});

describe('dream state', () => {
  it('is periodic, strongest at night/fog, weak by day', () => {
    const night = getDreamState(40, 'night', 'foggy');
    expect(night.active).toBe(true);
    expect(night.strength).toBeGreaterThan(0.9);
    expect(getDreamState(40 + 300, 'night', 'foggy').strength).toBeCloseTo(night.strength);
    expect(getDreamState(200, 'night', 'foggy').strength).toBe(0);
    expect(getDreamState(40, 'day', 'clear').strength).toBeLessThan(0.2);
    expect(getDreamState(2, 'night', 'foggy').strength).toBeLessThan(night.strength);
  });

  it('falls off spatially around the spring', () => {
    expect(getDreamSpatialFactor(2.4, -2.2)).toBe(1);
    expect(getDreamSpatialFactor(30, 30)).toBe(0);
  });
});

describe('underwater immersion', () => {
  it('needs a low camera near the pond', () => {
    expect(getUnderwaterImmersion(0.4, 0.1)).toBeGreaterThan(0.9);
    expect(getUnderwaterImmersion(0.4, 6)).toBe(0);
    expect(getUnderwaterImmersion(3, 0.1)).toBe(0);
    expect(getUnderwaterImmersion(1.2, 0.8)).toBeGreaterThan(0);
    expect(getUnderwaterImmersion(1.2, 0.8)).toBeLessThan(1);
  });

  it('scales counts with quality', () => {
    expect(getUnderwaterQuality(true).plantCount).toBeGreaterThan(
      getUnderwaterQuality(false).plantCount,
    );
    expect(getUnderwaterQuality(false).bubbleCount).toBeGreaterThan(0);
  });
});

describe('time distortion', () => {
  it('slows the star-garden core and leaves other areas untouched', () => {
    expect(getTimeDistortionFactor('star-garden', 0, 0)).toBeCloseTo(0.35);
    expect(getTimeDistortionFactor('star-garden', 20, 0)).toBe(1);
    expect(getTimeDistortionFactor('first-meadow', 0, 0)).toBe(1);
    const mid = getTimeDistortionFactor('star-garden', 5, 0);
    expect(mid).toBeGreaterThan(0.35);
    expect(mid).toBeLessThan(1);
    expect(getDistortedDelta(2, 'star-garden', 0, 0)).toBeCloseTo(0.7);
    expect(getDistortedDelta(-1, 'star-garden', 0, 0)).toBe(0);
  });
});

describe('physics objects', () => {
  it('rolls with inertia, friction stops it, roll angle advances', () => {
    const body = createPhysicsBody(0, 0.3, 0);
    applyImpulse(body, 2.2, 0, 0);
    let previousX = body.x;
    for (let i = 0; i < 30; i++) {
      stepRollingBody(body, { deltaSec: 1 / 30, radius: 0.3, groundY: 0 });
      expect(body.x).toBeGreaterThanOrEqual(previousX);
      previousX = body.x;
    }
    expect(body.rollAngle).toBeGreaterThan(1);
    for (let i = 0; i < 900; i++) {
      stepRollingBody(body, { deltaSec: 1 / 30, radius: 0.3, groundY: 0 });
    }
    expect(Math.hypot(body.vx, body.vz)).toBe(0);
    expect(body.y).toBeCloseTo(0.3);
  });

  it('bounces on landing and reflects off colliders and bounds', () => {
    const falling = createPhysicsBody(0, 2, 0);
    let bounced = false;
    for (let i = 0; i < 180; i++) {
      const beforeVy = falling.vy;
      stepRollingBody(falling, { deltaSec: 1 / 60, radius: 0.3, groundY: 0 });
      if (beforeVy < -1 && falling.vy > 0) bounced = true;
    }
    expect(bounced).toBe(true);
    expect(falling.y).toBeCloseTo(0.3);

    const body = createPhysicsBody(0, 0.3, 0);
    applyImpulse(body, 3, 0, 0);
    for (let i = 0; i < 120; i++) {
      stepRollingBody(body, {
        deltaSec: 1 / 60,
        radius: 0.3,
        groundY: 0,
        rollingFriction: 0,
        colliders: [{ x: 1.5, z: 0, radius: 0.4 }],
      });
    }
    expect(body.x).toBeLessThan(1.5);
    expect(body.vx).toBeLessThan(0);
  });

  it('slope acceleration rolls downhill', () => {
    const body = createPhysicsBody(0, 0.3, 0);
    for (let i = 0; i < 60; i++) {
      stepRollingBody(body, {
        deltaSec: 1 / 60,
        radius: 0.3,
        groundY: 0,
        slopeAccelX: -1.2,
      });
    }
    expect(body.x).toBeLessThan(0);
  });

  it('floating body settles at draft depth and drifts with current', () => {
    const body = createPhysicsBody(0, 0.4, 0);
    applyImpulse(body, 0, -1.2, 0);
    for (let i = 0; i < 600; i++) {
      stepFloatingBody(body, {
        deltaSec: 1 / 60,
        radius: 0.22,
        waterY: 0,
        draftRatio: 0.55,
        currentX: 0.12,
        bounds: { x: 0, z: 0, radius: 3 },
      });
    }
    expect(body.y).toBeCloseTo(0.22 - 0.22 * 0.55, 2);
    expect(body.x).toBeGreaterThan(0.5);
    expect(Math.hypot(body.x, body.z)).toBeLessThanOrEqual(3);
  });
});
