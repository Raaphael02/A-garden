import { describe, expect, it } from 'vitest';
import {
  createAtmosphereFrameState,
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
  getEffectiveTimeOfDay,
  getEffectiveWeatherMode,
  getGroundFogOpacity,
  getGroundFogPuffCount,
  resolveAtmosphereFrame,
} from './atmosphereCatalog';

describe('getEffectiveTimeOfDay', () => {
  it('resolves the auto cycle at every phase boundary', () => {
    // 200 s cycle: morning < 44, day < 100, golden < 152, night < 192.
    expect(getEffectiveTimeOfDay('auto', 0)).toBe('morning');
    expect(getEffectiveTimeOfDay('auto', 43.9)).toBe('morning');
    expect(getEffectiveTimeOfDay('auto', 44)).toBe('day');
    expect(getEffectiveTimeOfDay('auto', 99.9)).toBe('day');
    expect(getEffectiveTimeOfDay('auto', 100)).toBe('golden');
    expect(getEffectiveTimeOfDay('auto', 151.9)).toBe('golden');
    expect(getEffectiveTimeOfDay('auto', 152)).toBe('night');
    expect(getEffectiveTimeOfDay('auto', 191.9)).toBe('night');
    expect(getEffectiveTimeOfDay('auto', 192)).toBe('morning');
    expect(getEffectiveTimeOfDay('auto', 199.9)).toBe('morning');
  });

  it('wraps around full cycles and negative elapsed times', () => {
    expect(getEffectiveTimeOfDay('auto', 200)).toBe('morning');
    expect(getEffectiveTimeOfDay('auto', 200 + 160)).toBe('night');
    expect(getEffectiveTimeOfDay('auto', 5 * 200 + 60)).toBe('day');
    // Timestamps before the session start (offline growth) extrapolate back.
    expect(getEffectiveTimeOfDay('auto', -1)).toBe('morning');
    expect(getEffectiveTimeOfDay('auto', -40)).toBe('night');
    expect(getEffectiveTimeOfDay('auto', -200 + 60)).toBe('day');
  });

  it('leaves manual modes unchanged at any time', () => {
    for (const mode of ['morning', 'day', 'golden', 'night'] as const) {
      expect(getEffectiveTimeOfDay(mode, 0)).toBe(mode);
      expect(getEffectiveTimeOfDay(mode, 160)).toBe(mode);
      expect(getEffectiveTimeOfDay(mode, -500)).toBe(mode);
    }
  });
});

describe('getEffectiveWeatherMode', () => {
  it('resolves the auto cycle at every phase boundary', () => {
    // 240 s cycle: clear < 75, cloudy < 120, light-rain < 155,
    // rain < 190, foggy < 215, then clear again.
    expect(getEffectiveWeatherMode('auto', 0)).toBe('clear');
    expect(getEffectiveWeatherMode('auto', 74.9)).toBe('clear');
    expect(getEffectiveWeatherMode('auto', 75)).toBe('cloudy');
    expect(getEffectiveWeatherMode('auto', 119.9)).toBe('cloudy');
    expect(getEffectiveWeatherMode('auto', 120)).toBe('light-rain');
    expect(getEffectiveWeatherMode('auto', 154.9)).toBe('light-rain');
    expect(getEffectiveWeatherMode('auto', 155)).toBe('rain');
    expect(getEffectiveWeatherMode('auto', 189.9)).toBe('rain');
    expect(getEffectiveWeatherMode('auto', 190)).toBe('foggy');
    expect(getEffectiveWeatherMode('auto', 214.9)).toBe('foggy');
    expect(getEffectiveWeatherMode('auto', 215)).toBe('clear');
    expect(getEffectiveWeatherMode('auto', 239.9)).toBe('clear');
  });

  it('wraps around full cycles and negative elapsed times', () => {
    expect(getEffectiveWeatherMode('auto', 240)).toBe('clear');
    expect(getEffectiveWeatherMode('auto', 240 + 130)).toBe('light-rain');
    expect(getEffectiveWeatherMode('auto', -70)).toBe('rain');
    expect(getEffectiveWeatherMode('auto', -240 + 200)).toBe('foggy');
  });

  it('leaves manual modes unchanged at any time', () => {
    const modes = [
      'clear',
      'cloudy',
      'foggy',
      'light-rain',
      'rain',
      'heavy-rain',
      'thunderstorm',
    ] as const;
    for (const mode of modes) {
      expect(getEffectiveWeatherMode(mode, 0)).toBe(mode);
      expect(getEffectiveWeatherMode(mode, 130)).toBe(mode);
      expect(getEffectiveWeatherMode(mode, -500)).toBe(mode);
    }
  });
});

describe('getEffectiveAtmosphereModes', () => {
  it('resolves auto time and weather while keeping the raw modes', () => {
    // 160 s: night in the time cycle, rain in the weather cycle.
    const modes = getEffectiveAtmosphereModes(
      { timeOfDay: 'auto', weatherMode: 'auto' },
      160,
    );
    expect(modes.rawTimeOfDay).toBe('auto');
    expect(modes.rawWeatherMode).toBe('auto');
    expect(modes.resolvedTimeOfDay).toBe('night');
    expect(modes.resolvedWeather).toBe('rain');
  });

  it('keeps manual modes as both raw and resolved values', () => {
    const modes = getEffectiveAtmosphereModes(
      { timeOfDay: 'golden', weatherMode: 'thunderstorm' },
      160,
    );
    expect(modes.rawTimeOfDay).toBe('golden');
    expect(modes.rawWeatherMode).toBe('thunderstorm');
    expect(modes.resolvedTimeOfDay).toBe('golden');
    expect(modes.resolvedWeather).toBe('thunderstorm');
  });

  it('applies photo overrides before resolving', () => {
    const modes = getEffectiveAtmosphereModes(
      {
        timeOfDay: 'auto',
        weatherMode: 'auto',
        photoModeActive: true,
        photoTimeOverride: 'night',
        photoWeatherOverride: 'foggy',
      },
      10,
    );
    expect(modes.rawTimeOfDay).toBe('night');
    expect(modes.rawWeatherMode).toBe('foggy');
    expect(modes.resolvedTimeOfDay).toBe('night');
    expect(modes.resolvedWeather).toBe('foggy');
  });

  it('ignores photo overrides outside photo mode', () => {
    const modes = getEffectiveAtmosphereModes(
      {
        timeOfDay: 'auto',
        weatherMode: 'auto',
        photoModeActive: false,
        photoTimeOverride: 'night',
        photoWeatherOverride: 'foggy',
      },
      10,
    );
    expect(modes.resolvedTimeOfDay).toBe('morning');
    expect(modes.resolvedWeather).toBe('clear');
  });
});

describe('getAtmosphereElapsedSec', () => {
  it('maps wall-clock timestamps onto one shared session clock', () => {
    const now = Date.now();
    const elapsed = getAtmosphereElapsedSec(now);
    expect(elapsed).toBeGreaterThanOrEqual(0);
    expect(getAtmosphereElapsedSec(now + 60_000) - elapsed).toBeCloseTo(60);
    expect(getAtmosphereElapsedSec(now - 30_000) - elapsed).toBeCloseTo(-30);
  });
});

describe('ground fog (fogFactor)', () => {
  it('resolveAtmosphereFrame sets fogFactor per weather', () => {
    const out = createAtmosphereFrameState();
    const fogFor = (weather: Parameters<typeof resolveAtmosphereFrame>[1]) => {
      resolveAtmosphereFrame('day', weather, 0, out);
      return out.fogFactor;
    };
    expect(fogFor('clear')).toBe(0);
    expect(fogFor('cloudy')).toBe(0);
    expect(fogFor('light-rain')).toBeCloseTo(0.2);
    expect(fogFor('rain')).toBeCloseTo(0.35);
    expect(fogFor('heavy-rain')).toBeCloseTo(0.55);
    expect(fogFor('thunderstorm')).toBeCloseTo(0.68);
    expect(fogFor('foggy')).toBe(1);
  });

  it('maps fogFactor to a subtle, monotonic ground-fog opacity', () => {
    expect(getGroundFogOpacity(0)).toBe(0);
    expect(getGroundFogOpacity(0.2)).toBeLessThan(0.02);
    expect(getGroundFogOpacity(0.55)).toBeGreaterThan(getGroundFogOpacity(0.35));
    expect(getGroundFogOpacity(1)).toBeCloseTo(0.42);
    expect(getGroundFogOpacity(2)).toBeCloseTo(0.42);
    expect(getGroundFogOpacity(-1)).toBe(0);
    expect(getGroundFogOpacity(Number.NaN)).toBe(0);
  });

  it('scales active puff count with fogFactor', () => {
    expect(getGroundFogPuffCount(0, 36)).toBe(0);
    expect(getGroundFogPuffCount(0.1, 36)).toBe(0);
    expect(getGroundFogPuffCount(0.5, 36)).toBe(18);
    expect(getGroundFogPuffCount(1, 36)).toBe(36);
    expect(getGroundFogPuffCount(1, 0)).toBe(0);
  });
});
