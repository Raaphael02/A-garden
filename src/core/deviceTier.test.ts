import { describe, expect, it } from 'vitest';
import {
  QUALITY_OVERRIDE_STORAGE_KEY,
  classifyDeviceTier,
  createTierDemotionState,
  loadPersistedQualityOverride,
  parseQualityOverride,
  persistQualityOverride,
  resolveQualityOverride,
  stepTierDemotion,
  type DeviceSignals,
} from './deviceTier';

const base: DeviceSignals = {
  renderer: '',
  isMobile: true,
  isSoftwareGl: false,
};

describe('classifyDeviceTier', () => {
  it('stuft das Galaxy A05s (Adreno 610) als low ein', () => {
    const result = classifyDeviceTier({
      ...base,
      renderer: 'Adreno (TM) 610',
      deviceMemoryGb: 4,
      hardwareConcurrency: 8,
    });
    expect(result.tier).toBe('low');
    expect(result.reason).toContain('610');
  });

  it('stuft das Xiaomi 14T Pro (Immortalis-G720) als high ein', () => {
    for (const renderer of [
      'Mali-G720-Immortalis MC12',
      'Immortalis-G720',
      'Mali-G720',
    ]) {
      const result = classifyDeviceTier({
        ...base,
        renderer,
        deviceMemoryGb: 8,
        hardwareConcurrency: 8,
      });
      expect(result.tier).toBe('high');
    }
  });

  it('trennt Adreno-/Mali-Familien an der Leistungsgrenze', () => {
    const tierOf = (renderer: string) =>
      classifyDeviceTier({ ...base, renderer }).tier;
    expect(tierOf('Adreno (TM) 619')).toBe('low');
    expect(tierOf('Adreno (TM) 642L')).toBe('low');
    expect(tierOf('Adreno (TM) 660')).toBe('high');
    expect(tierOf('Adreno (TM) 740')).toBe('high');
    expect(tierOf('Mali-G57 MC2')).toBe('low');
    expect(tierOf('Mali-G615')).toBe('low');
    expect(tierOf('Mali-G715')).toBe('high');
    expect(tierOf('PowerVR GE8320')).toBe('low');
    expect(tierOf('ANGLE (NVIDIA GeForce RTX 4070)')).toBe('high');
    expect(tierOf('Apple GPU')).toBe('high');
  });

  it('fällt bei unbekannter GPU auf RAM/Kerne zurück', () => {
    expect(
      classifyDeviceTier({ ...base, renderer: '', deviceMemoryGb: 4 }).tier,
    ).toBe('low');
    expect(
      classifyDeviceTier({ ...base, renderer: '', deviceMemoryGb: 8 }).tier,
    ).toBe('high');
    expect(
      classifyDeviceTier({ ...base, renderer: '', hardwareConcurrency: 4 })
        .tier,
    ).toBe('low');
    // Unbekannt ohne Signale: nicht ohne Beleg drosseln,
    // Laufzeit-Absenkung ist das Sicherheitsnetz.
    expect(classifyDeviceTier({ ...base, renderer: '' }).tier).toBe('high');
  });

  it('Desktop bleibt high, Software-GL low', () => {
    expect(
      classifyDeviceTier({ ...base, isMobile: false, renderer: '' }).tier,
    ).toBe('high');
    expect(
      classifyDeviceTier({ ...base, isSoftwareGl: true, renderer: 'x' }).tier,
    ).toBe('low');
  });
});

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

describe('Quality-Übersteuerung (?quality=)', () => {
  it('parst nur low/high/auto', () => {
    expect(parseQualityOverride('?quality=low')).toBe('low');
    expect(parseQualityOverride('?perf=1&quality=high')).toBe('high');
    expect(parseQualityOverride('?quality=auto')).toBe('auto');
    expect(parseQualityOverride('?quality=ultra')).toBeNull();
    expect(parseQualityOverride('')).toBeNull();
  });

  it('URL gewinnt, wird persistiert, auto löscht wieder', () => {
    const storage = fakeStorage();
    expect(resolveQualityOverride('?quality=low', storage)).toBe('low');
    // Reload ohne Parameter: persistierter Wert gilt weiter.
    expect(resolveQualityOverride('', storage)).toBe('low');
    expect(loadPersistedQualityOverride(storage)).toBe('low');
    expect(resolveQualityOverride('?quality=auto', storage)).toBe('auto');
    expect(resolveQualityOverride('', storage)).toBe('auto');
    expect(storage.map.size).toBe(0);
  });

  it('persistiert getrennt vom Spielstand und von den Settings', () => {
    const storage = fakeStorage();
    persistQualityOverride('high', storage);
    expect([...storage.map.keys()]).toEqual([QUALITY_OVERRIDE_STORAGE_KEY]);
    expect(QUALITY_OVERRIDE_STORAGE_KEY).not.toContain('settings');
    expect(QUALITY_OVERRIDE_STORAGE_KEY).not.toContain('save');
  });

  it('überlebt kaputten Storage ohne zu werfen', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    };
    expect(resolveQualityOverride('?quality=low', broken)).toBe('low');
    expect(resolveQualityOverride('', broken)).toBe('auto');
  });
});

describe('Laufzeit-Absenkung (stepTierDemotion)', () => {
  function runFrames(
    frameMs: number,
    seconds: number,
    atFloor: boolean,
    state = createTierDemotionState(),
  ) {
    let fired = false;
    const frames = Math.round((seconds * 1000) / frameMs);
    for (let i = 0; i < frames; i += 1) {
      if (stepTierDemotion(state, frameMs, atFloor)) fired = true;
    }
    return { state, fired };
  }

  it('senkt erst nach Warmup + anhaltend langsam am DPR-Boden ab', () => {
    // 30 fps (33 ms) am Boden: nach 8 s Warmup + 5 s Sustain feuert es.
    const { fired } = runFrames(33, 20, true);
    expect(fired).toBe(true);
  });

  it('feuert nicht bei transientem Einbruch', () => {
    const state = createTierDemotionState();
    runFrames(16.7, 10, false, state);
    const { fired } = runFrames(40, 2, true, state);
    expect(fired).toBe(false);
    const after = runFrames(16.7, 10, false, state);
    expect(after.fired).toBe(false);
  });

  it('feuert nicht, solange die DPR-Leiter noch Luft hat', () => {
    const { fired } = runFrames(33, 30, false);
    expect(fired).toBe(false);
  });

  it('feuert höchstens einmal', () => {
    const state = createTierDemotionState();
    let count = 0;
    for (let i = 0; i < 2000; i += 1) {
      if (stepTierDemotion(state, 33, true)) count += 1;
    }
    expect(count).toBe(1);
  });
});
