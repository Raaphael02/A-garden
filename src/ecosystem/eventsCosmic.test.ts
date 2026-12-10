import { describe, expect, it } from 'vitest';
import { createSeededRandom } from '../core/random';
import {
  advanceEventChain,
  canTriggerEventChain,
  combinedEventChainEffects,
  eventChainEffects,
  eventTriggerIntensity,
  triggerEventChain,
  type EventChainState,
  type EventTriggerContext,
} from './eventChains';
import {
  cosmicEventEnvelope,
  nextCosmicEvent,
  sampleCosmicEvents,
  scheduleCosmicNight,
} from './cosmicEvents';

const calm: EventTriggerContext = {
  weather: 'clear',
  windStrength: 0.2,
  soilMoisture: 0.5,
  temperatureC: 18,
  bloomingPlants: 0,
};
const storm: EventTriggerContext = {
  ...calm,
  weather: 'thunderstorm',
  windStrength: 1.4,
};

describe('event chains', () => {
  it('only triggers a fallen branch in real storm conditions', () => {
    expect(eventTriggerIntensity('storm-branch', calm)).toBe(0);
    expect(triggerEventChain('e1', 'storm-branch', 'memory-forest', 0, calm)).toBeNull();
    const chain = triggerEventChain('e1', 'storm-branch', 'memory-forest', 0, storm);
    expect(chain?.stage).toBe('impact');
    expect(chain?.intensity).toBeGreaterThan(0.35);
  });

  it('walks impact → habitat → colonization → established → decayed with cooldown', () => {
    let chain = triggerEventChain('e1', 'storm-branch', 'memory-forest', 0, storm) as EventChainState;
    const rng = () => 0; // jede Prüfung besteht
    const step = (nowMs: number) => {
      const result = advanceEventChain(chain, { ...calm, nowMs, rng });
      chain = result.state;
      return result.transitionedTo;
    };
    expect(step(30_000)).toBeNull(); // Mindestdauer impact
    expect(step(61_000)).toBe('habitat');
    expect(step(61_000 + 241_000)).toBe('colonization');
    expect(chain.occupants).toBeGreaterThan(0);
    expect(step(61_000 + 241_000 + 301_000)).toBe('established');
    const establishedEffects = eventChainEffects(chain);
    expect(establishedEffects.wildlifeAttraction).toBeGreaterThan(0.5);
    expect(establishedEffects.growthFactor).toBeGreaterThan(1);
    const decayAt = 61_000 + 241_000 + 301_000 + 901_000;
    expect(step(decayAt)).toBe('decayed');
    expect(chain.occupants).toBe(0);
    expect(canTriggerEventChain(chain, decayAt + 1000)).toBe(false);
    expect(canTriggerEventChain(chain, chain.cooldownUntilMs)).toBe(true);
    expect(
      triggerEventChain('e2', 'storm-branch', 'memory-forest', decayAt + 1000, storm, chain),
    ).toBeNull();
  });

  it('seed bank only colonizes once water returns; failed rolls wait', () => {
    const drought: EventTriggerContext = {
      ...calm,
      soilMoisture: 0.08,
      temperatureC: 28,
    };
    let chain = triggerEventChain('d1', 'drought-seedbank', 'sunlit-glade', 0, drought) as EventChainState;
    chain = advanceEventChain(chain, { ...drought, nowMs: 121_000, rng: () => 0 }).state;
    expect(chain.stage).toBe('habitat');
    const stillDry = advanceEventChain(chain, {
      ...drought,
      nowMs: 121_000 + 301_000,
      rng: () => 0,
    });
    expect(stillDry.transitionedTo).toBeNull();
    const rained = advanceEventChain(chain, {
      ...calm,
      soilMoisture: 0.55,
      nowMs: 121_000 + 301_000,
      rng: () => 0.99, // Wurf schlägt fehl
    });
    expect(rained.transitionedTo).toBeNull();
    const sprouted = advanceEventChain(chain, {
      ...calm,
      soilMoisture: 0.55,
      nowMs: 121_000 + 302_000,
      rng: () => 0,
    });
    expect(sprouted.transitionedTo).toBe('colonization');
  });

  it('combines effects of several chains with caps', () => {
    const chain = triggerEventChain('e1', 'storm-branch', 'memory-forest', 0, storm) as EventChainState;
    const established: EventChainState = {
      ...chain,
      stage: 'established',
      habitatQuality: 1,
      occupants: 6,
    };
    const combined = combinedEventChainEffects([established, established, established]);
    expect(combined.growthFactor).toBeLessThanOrEqual(1.15);
    expect(combined.wildlifeAttraction).toBeLessThanOrEqual(1);
    expect(combined.nutrientBonus).toBeLessThanOrEqual(0.35);
  });
});

describe('cosmic events', () => {
  it('schedules a deterministic night inside its bounds', () => {
    const a = scheduleCosmicNight('vanessa-garten', 7, 600);
    const b = scheduleCosmicNight('vanessa-garten', 7, 600);
    const otherNight = scheduleCosmicNight('vanessa-garten', 8, 600);
    expect(b).toEqual(a);
    expect(otherNight.events).not.toEqual(a.events);
    expect(a.events.length).toBeGreaterThanOrEqual(2);
    for (const event of a.events) {
      expect(event.startSec).toBeGreaterThanOrEqual(0);
      expect(event.startSec + event.durationSec).toBeLessThanOrEqual(600);
      expect(event.peakIntensity).toBeGreaterThan(0);
      expect(event.peakIntensity).toBeLessThanOrEqual(1);
    }
  });

  it('envelope is zero outside and positive in the middle', () => {
    const schedule = scheduleCosmicNight(42, 3, 600);
    const event = schedule.events[0];
    expect(cosmicEventEnvelope(event, event.startSec - 1)).toBe(0);
    expect(
      cosmicEventEnvelope(event, event.startSec + event.durationSec / 2),
    ).toBeGreaterThan(0.5);
    expect(cosmicEventEnvelope(event, event.startSec + event.durationSec + 1)).toBe(0);
  });

  it('samples world effects; clouds and daylight suppress them', () => {
    // Deterministisch eine Nacht mit Schauer oder Polarlicht finden.
    let found = null as ReturnType<typeof scheduleCosmicNight> | null;
    for (let night = 0; night < 40 && !found; night++) {
      const schedule = scheduleCosmicNight('test-seed', night, 600);
      if (schedule.events.some((e) => e.kind !== 'shooting-star')) found = schedule;
    }
    expect(found).not.toBeNull();
    const schedule = found as NonNullable<typeof found>;
    const main = schedule.events.find((e) => e.kind !== 'shooting-star') as (typeof schedule.events)[number];
    const mid = main.startSec + main.durationSec / 2;

    const clear = sampleCosmicEvents(schedule, mid, {
      starIntensity: 1,
      cloudCover: 0,
      moonIllumination: 0,
      auroraAffinity: 1,
    });
    expect(clear.active.length).toBeGreaterThan(0);
    expect(clear.magicGrowthFactor).toBeGreaterThan(1);
    expect(clear.nocturnalActivityFactor).toBeGreaterThan(1);
    if (main.kind === 'aurora') expect(clear.auroraStrength).toBeGreaterThan(0.2);
    else expect(clear.meteorRatePerMin).toBeGreaterThan(5);

    const overcast = sampleCosmicEvents(schedule, mid, {
      starIntensity: 1,
      cloudCover: 1,
      auroraAffinity: 1,
    });
    expect(overcast.skyBrightness).toBeLessThan(clear.skyBrightness);
    const daytime = sampleCosmicEvents(schedule, mid, { starIntensity: 0 });
    expect(daytime.active).toEqual([]);
    expect(daytime.magicGrowthFactor).toBe(1);
  });

  it('finds the next scheduled event', () => {
    const schedule = scheduleCosmicNight(9, 1, 600);
    const first = schedule.events[0];
    expect(nextCosmicEvent(schedule, first.startSec - 1)?.id).toBe(first.id);
    expect(nextCosmicEvent(schedule, 10_000)).toBeNull();
    // Seedbarer Zufall bleibt die einzige Quelle: kein Math.random im Plan.
    const rng = createSeededRandom(1);
    expect(rng.next()).toBeGreaterThanOrEqual(0);
  });
});
