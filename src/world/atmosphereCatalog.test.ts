import { describe, expect, it } from 'vitest';
import {
  createAtmosphereFrameState,
  getAtmosphereElapsedSec,
  getEffectiveAtmosphereModes,
  getEffectiveTimeOfDay,
  getEffectiveWeatherMode,
  WEATHER_OPTIONS,
  getGroundFogOpacity,
  getGroundFogPuffCount,
  getLanternGlowFactor,
  getRawTimeOfDayMode,
  getWeatherFogDistances,
  isWeatherRaining,
  isWeatherSnowing,
  resolveAtmosphereFrame,
} from './atmosphereCatalog';
import { getSeasonState } from './seasons';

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
    // 240 s cycle (non-winter): clear < 75, cloudy < 120,
    // light-rain < 155, rain < 190, foggy < 215, then clear again.
    expect(getEffectiveWeatherMode('auto', 0, 'summer')).toBe('clear');
    expect(getEffectiveWeatherMode('auto', 74.9, 'summer')).toBe('clear');
    expect(getEffectiveWeatherMode('auto', 75, 'summer')).toBe('cloudy');
    expect(getEffectiveWeatherMode('auto', 119.9, 'summer')).toBe('cloudy');
    expect(getEffectiveWeatherMode('auto', 120, 'summer')).toBe('light-rain');
    expect(getEffectiveWeatherMode('auto', 154.9, 'summer')).toBe('light-rain');
    expect(getEffectiveWeatherMode('auto', 155, 'summer')).toBe('rain');
    expect(getEffectiveWeatherMode('auto', 189.9, 'summer')).toBe('rain');
    expect(getEffectiveWeatherMode('auto', 190, 'summer')).toBe('foggy');
    expect(getEffectiveWeatherMode('auto', 214.9, 'summer')).toBe('foggy');
    expect(getEffectiveWeatherMode('auto', 215, 'summer')).toBe('clear');
    expect(getEffectiveWeatherMode('auto', 239.9, 'summer')).toBe('clear');
  });

  it('wraps around full cycles and negative elapsed times', () => {
    expect(getEffectiveWeatherMode('auto', 240, 'summer')).toBe('clear');
    expect(getEffectiveWeatherMode('auto', 240 + 130, 'summer')).toBe('light-rain');
    expect(getEffectiveWeatherMode('auto', -70, 'summer')).toBe('rain');
    expect(getEffectiveWeatherMode('auto', -240 + 200, 'summer')).toBe('foggy');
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
      'snow',
    ] as const;
    for (const mode of modes) {
      expect(getEffectiveWeatherMode(mode, 0)).toBe(mode);
      expect(getEffectiveWeatherMode(mode, 130)).toBe(mode);
      expect(getEffectiveWeatherMode(mode, -500)).toBe(mode);
    }
  });
});

describe('snow weather', () => {
  it('replaces only the rain phase of the auto cycle in winter', () => {
    expect(getEffectiveWeatherMode('auto', 74.9, 'winter')).toBe('clear');
    expect(getEffectiveWeatherMode('auto', 120, 'winter')).toBe('light-rain');
    expect(getEffectiveWeatherMode('auto', 155, 'winter')).toBe('snow');
    expect(getEffectiveWeatherMode('auto', 189.9, 'winter')).toBe('snow');
    expect(getEffectiveWeatherMode('auto', 190, 'winter')).toBe('foggy');
    for (const season of ['spring', 'summer', 'autumn'] as const) {
      expect(getEffectiveWeatherMode('auto', 170, season)).toBe('rain');
    }
  });

  it('is offered as a manual option and is not rain', () => {
    expect(WEATHER_OPTIONS.some((opt) => opt.id === 'snow')).toBe(true);
    expect(isWeatherSnowing('snow')).toBe(true);
    expect(isWeatherRaining('snow')).toBe(false);
    expect(getWeatherFogDistances('snow').far).toBeLessThan(
      getWeatherFogDistances('clear').far,
    );
  });

  it('resolves to cool fog without rain in the atmosphere frame', () => {
    const out = createAtmosphereFrameState();
    const january = getSeasonState(new Date(2026, 0, 15));
    resolveAtmosphereFrame('day', 'snow', 0, out, undefined, january);
    expect(out.snowFactor).toBe(1);
    expect(out.rainFactor).toBe(0);
    expect(out.rainbowFactor).toBe(0);
    expect(out.fogFactor).toBeCloseTo(0.45);
    expect(out.butterflyFactor).toBe(0);
    // Kühle Farben: Blauanteil des Zenits über dem Rotanteil.
    expect(out.zenithColor.b).toBeGreaterThan(out.zenithColor.r);
    expect(out.snowCoverFactor).toBeGreaterThan(0.8);
  });
});

describe('seasonal atmosphere tint', () => {
  it('copies season factors into the frame and shifts colours', () => {
    const october = getSeasonState(new Date(2026, 9, 15));
    const january = getSeasonState(new Date(2026, 0, 15));
    const autumnFrame = createAtmosphereFrameState();
    const winterFrame = createAtmosphereFrameState();
    resolveAtmosphereFrame('day', 'clear', 0, autumnFrame, undefined, october);
    resolveAtmosphereFrame('day', 'clear', 0, winterFrame, undefined, january);
    expect(autumnFrame.autumnColorFactor).toBeGreaterThan(0.85);
    expect(autumnFrame.leafFallFactor).toBeGreaterThan(0.85);
    expect(winterFrame.snowCoverFactor).toBeGreaterThan(0.8);
    // Herbst-Horizont wärmer (mehr Rot relativ zu Blau) als Winter.
    expect(
      autumnFrame.horizonColor.r - autumnFrame.horizonColor.b,
    ).toBeGreaterThan(winterFrame.horizonColor.r - winterFrame.horizonColor.b);
    // Winter-Bodenlicht heller/kühler als im Herbst.
    expect(winterFrame.hemiGroundColor.b).toBeGreaterThan(
      autumnFrame.hemiGroundColor.b,
    );
  });
});

describe('getEffectiveAtmosphereModes', () => {
  it('resolves auto time and weather while keeping the raw modes', () => {
    // 160 s: night in the time cycle, rain in the weather cycle.
    const modes = getEffectiveAtmosphereModes(
      { timeOfDay: 'auto', weatherMode: 'auto' },
      160,
      'summer',
    );
    expect(modes.rawTimeOfDay).toBe('auto');
    expect(modes.rawWeatherMode).toBe('auto');
    expect(modes.resolvedTimeOfDay).toBe('night');
    expect(modes.resolvedWeather).toBe('rain');
    // Dieselbe Phase im Winter: Schnee statt Regen.
    expect(
      getEffectiveAtmosphereModes(
        { timeOfDay: 'auto', weatherMode: 'auto' },
        160,
        'winter',
      ).resolvedWeather,
    ).toBe('snow');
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
    expect(fogFor('snow')).toBeCloseTo(0.45);
  });

  it('maps fogFactor to a subtle, monotonic ground-fog opacity', () => {
    expect(getGroundFogOpacity(0)).toBe(0);
    expect(getGroundFogOpacity(0.2)).toBeLessThan(0.02);
    expect(getGroundFogOpacity(0.55)).toBeGreaterThan(getGroundFogOpacity(0.35));
    expect(getGroundFogOpacity(1)).toBeCloseTo(0.28);
    expect(getGroundFogOpacity(2)).toBeCloseTo(0.28);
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

describe('getLanternGlowFactor', () => {
  it('matches the lanternGlowFactor of the full frame resolution', () => {
    const out = createAtmosphereFrameState();
    for (const timeMode of ['auto', 'morning', 'day', 'golden', 'night'] as const) {
      for (const elapsed of [0, 30, 75, 130, 175, 199]) {
        resolveAtmosphereFrame(timeMode, 'rain', elapsed, out);
        expect(getLanternGlowFactor(timeMode, elapsed)).toBeCloseTo(
          out.lanternGlowFactor,
        );
      }
    }
  });

  it('applies the star-garden floor like the full resolution', () => {
    const out = createAtmosphereFrameState();
    resolveAtmosphereFrame('day', 'clear', 0, out, 'star-garden');
    expect(getLanternGlowFactor('day', 0, 'star-garden')).toBeCloseTo(
      out.lanternGlowFactor,
    );
    expect(getLanternGlowFactor('day', 0, 'star-garden')).toBeGreaterThanOrEqual(1.42);
  });
});

describe('fog veil (Paket B)', () => {
  const summer = getSeasonState(new Date(2026, 5, 15));
  const luminance = (c: { r: number; g: number; b: number }) =>
    0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  const frame = (
    time: Parameters<typeof resolveAtmosphereFrame>[0],
    weather: Parameters<typeof resolveAtmosphereFrame>[1],
  ) => {
    const out = createAtmosphereFrameState();
    resolveAtmosphereFrame(time, weather, 0, out, undefined, summer);
    return out;
  };

  it('keeps the playable area fog-free in clear and cloudy weather', () => {
    // Kameraabstand max. 34 m, bespielbarer Radius 52 m: Der Fog
    // darf dort bei gutem Wetter noch nicht einsetzen.
    expect(getWeatherFogDistances('clear').near).toBeGreaterThanOrEqual(48);
    expect(getWeatherFogDistances('clear').far).toBeGreaterThanOrEqual(110);
    expect(getWeatherFogDistances('cloudy').near).toBeGreaterThanOrEqual(40);
    expect(getWeatherFogDistances('light-rain').near).toBeGreaterThanOrEqual(36);
  });

  it('keeps real fog weather dense (intentional mood)', () => {
    expect(getWeatherFogDistances('foggy').near).toBeLessThanOrEqual(10);
    expect(getWeatherFogDistances('foggy').far).toBeLessThanOrEqual(48);
    expect(getWeatherFogDistances('foggy').far).toBeLessThan(
      getWeatherFogDistances('rain').far,
    );
  });

  it('does not turn the night horizon (fog colour) light grey in weather', () => {
    // Regression: Wetter-Lerps waren nachts unskaliert, Nebel/
    // Bewölkung machten die Fog-Farbe fast weiß.
    const nightClear = frame('night', 'clear');
    for (const weather of [
      'cloudy',
      'foggy',
      'rain',
      'heavy-rain',
      'thunderstorm',
      'snow',
    ] as const) {
      const out = frame('night', weather);
      expect(luminance(out.horizonColor)).toBeLessThan(0.06);
      expect(luminance(out.horizonColor)).toBeLessThan(
        luminance(nightClear.horizonColor) + 0.03,
      );
      expect(luminance(out.groundHazeColor)).toBeLessThan(0.06);
      expect(luminance(out.hemiSkyColor)).toBeLessThan(0.22);
    }
  });

  it('still greys the day horizon in fog weather', () => {
    const dayClear = frame('day', 'clear');
    const dayFoggy = frame('day', 'foggy');
    const spread = (c: { r: number; g: number; b: number }) =>
      Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
    // Nebel entsättigt den Horizont Richtung Grau …
    expect(spread(dayFoggy.horizonColor)).toBeLessThan(
      spread(dayClear.horizonColor),
    );
    // … wird aber nicht mehr fast weiß.
    expect(luminance(dayFoggy.horizonColor)).toBeLessThan(0.72);
  });

  it('models the night with directional moon/rim instead of flat fill', () => {
    const night = frame('night', 'clear');
    expect(night.sunIntensity).toBeGreaterThan(night.hemiIntensity);
    expect(night.rimIntensity).toBeGreaterThanOrEqual(0.34);
    expect(night.envIntensity).toBeLessThanOrEqual(0.22);
    const day = frame('day', 'clear');
    expect(day.hemiIntensity).toBeLessThanOrEqual(0.78);
    expect(day.envIntensity).toBeLessThanOrEqual(0.42);
    expect(day.sunIntensity).toBeGreaterThan(day.hemiIntensity * 1.8);
  });
});

describe('atmosphere frame cache (Perf-Pass 3, Paket B)', () => {
  it('serves the same 50 ms bucket from cache without poisoning by mutation', () => {
    const a = createAtmosphereFrameState();
    const b = createAtmosphereFrameState();
    resolveAtmosphereFrame('auto', 'auto', 60.01, a, 'first-meadow');
    const horizon = a.horizonColor.clone();
    const sunIntensity = a.sunIntensity;
    // Verbraucher mutieren ihr Ergebnis (Herb-/Wärme-Tints).
    a.horizonColor.setRGB(1, 0, 0);
    a.sunIntensity = 99;
    resolveAtmosphereFrame('auto', 'auto', 60.04, b, 'first-meadow');
    expect(b.horizonColor.equals(horizon)).toBe(true);
    expect(b.sunIntensity).toBe(sunIntensity);
  });

  it('recomputes for a different bucket, area and lightning flash', () => {
    const a = createAtmosphereFrameState();
    const b = createAtmosphereFrameState();
    resolveAtmosphereFrame('night', 'thunderstorm', 10, a);
    b.lightningFlash = 1;
    resolveAtmosphereFrame('night', 'thunderstorm', 10, b);
    expect(b.sunIntensity).toBeGreaterThan(a.sunIntensity);
    // lightningFlash bleibt Eingabe des Aufrufers.
    expect(b.lightningFlash).toBe(1);
    const c = createAtmosphereFrameState();
    resolveAtmosphereFrame('night', 'clear', 10, c, 'star-garden');
    expect(c.starIntensity).toBeGreaterThanOrEqual(0.94);
  });

  it('getRawTimeOfDayMode matches getEffectiveAtmosphereModes raw value', () => {
    const base = { timeOfDay: 'day' as const, weatherMode: 'clear' as const };
    expect(getRawTimeOfDayMode(base)).toBe('day');
    expect(
      getRawTimeOfDayMode({
        ...base,
        photoModeActive: true,
        photoTimeOverride: 'night',
      }),
    ).toBe(
      getEffectiveAtmosphereModes(
        { ...base, photoModeActive: true, photoTimeOverride: 'night' },
        0,
      ).rawTimeOfDay,
    );
    expect(
      getRawTimeOfDayMode({
        ...base,
        photoModeActive: true,
        photoTimeOverride: null,
      }),
    ).toBe('day');
  });
});
