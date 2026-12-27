import { describe, expect, it } from 'vitest';
import {
  LEARNED_TIER_STORAGE_KEY,
  LEARNED_TIER_TTL_MS,
  QUALITY_OVERRIDE_STORAGE_KEY,
  QUALITY_OVERRIDE_TTL_MS,
  classifyDeviceTier,
  clearLearnedTier,
  consumeLearnedHighConfirmation,
  densityRemountKey,
  deviceFingerprint,
  fingerprintMatches,
  grantTierDemotionGrace,
  loadLearnedTier,
  persistLearnedTier,
  resolveStartTier,
  shouldArmTierDemotion,
  createTierDemotionState,
  loadPersistedQualityOverride,
  parseQualityOverride,
  persistQualityOverride,
  physicalDisplayMegapixels,
  resolveQualityOverride,
  resolveQualityOverrideInfo,
  stepTierDemotion,
  type DeviceSignals,
  type LearnedTierRecord,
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
    // RAM 4 allein ist KEIN Low-Beleg mehr (Brave deckelt
    // deviceMemory auf 4, 14T-Pro-Fehlklassifikation 27.12.2026).
    expect(
      classifyDeviceTier({ ...base, renderer: '', deviceMemoryGb: 4 }).tier,
    ).toBe('high');
    expect(
      classifyDeviceTier({ ...base, renderer: '', deviceMemoryGb: 8 }).tier,
    ).toBe('high');
    expect(
      classifyDeviceTier({ ...base, renderer: '', deviceMemoryGb: 2 }).tier,
    ).toBe('low');
    expect(
      classifyDeviceTier({
        ...base,
        renderer: '',
        deviceMemoryGb: 4,
        hardwareConcurrency: 6,
      }).tier,
    ).toBe('low');
    expect(
      classifyDeviceTier({ ...base, renderer: '', hardwareConcurrency: 4 })
        .tier,
    ).toBe('low');
    // Unbekannt ohne Signale: nicht ohne Beleg drosseln,
    // Laufzeit-Absenkung ist das Sicherheitsnetz.
    expect(classifyDeviceTier({ ...base, renderer: '' }).tier).toBe('high');
  });

  it('14T Pro in Brave: maskierter Renderer + RAM 4 bleibt high', () => {
    // Exakte Messwerte 27.12.2026: renderer "Brave", RAM 4 GiB,
    // Viewport 375×672, DPR 3,25 (≈2,66 MP physisch).
    const result = classifyDeviceTier({
      ...base,
      renderer: 'Brave',
      deviceMemoryGb: 4,
      hardwareConcurrency: 8,
      devicePixelRatio: 3.25,
      screenCssWidth: 375,
      screenCssHeight: 672,
    });
    expect(result.tier).toBe('high');
    expect(result.reason).toContain('MP');
    expect(result.reason).toContain('ignoriert');
  });

  it('A05s maskiert: Display trennt nicht, uncertain + Demotion-Netz', () => {
    // Echte A05s-Werte (Samsung-Export 27.12.2026): Viewport
    // 384×716, Geräte-DPR 2,8125 → 1080×2400-Panel ≈ 2,59 MP,
    // also fast 14T-Pro-Niveau. Maskiert ist es von einem starken
    // Gerät nicht unterscheidbar: Start high, aber uncertain
    // (Start-DPR 1,0) und die Laufzeit-Absenkung senkt es nach
    // anhaltend langsamen Frames am DPR-Boden auf low. Mit echtem
    // Adreno-610-String (Samsung Browser) bleibt es sofort low.
    const masked = classifyDeviceTier({
      ...base,
      renderer: 'Brave',
      deviceMemoryGb: 4,
      hardwareConcurrency: 8,
      devicePixelRatio: 2.8125,
      screenCssWidth: 384,
      screenCssHeight: 854,
    });
    expect(masked.tier).toBe('high');
    expect(masked.uncertain).toBe(true);
    const known = classifyDeviceTier({
      ...base,
      renderer: 'Adreno (TM) 610',
      devicePixelRatio: 2.8125,
      screenCssWidth: 384,
      screenCssHeight: 854,
    });
    expect(known.tier).toBe('low');
    expect(known.uncertain).toBeUndefined();
  });

  it('Einsteiger-Panel (≤1,3 MP) maskiert bleibt sofort low', () => {
    const result = classifyDeviceTier({
      ...base,
      renderer: 'Brave',
      hardwareConcurrency: 8, // Firefox: kein deviceMemory
      devicePixelRatio: 2,
      screenCssWidth: 360,
      screenCssHeight: 800,
    });
    expect(result.tier).toBe('low');
    expect(result.uncertain).toBe(true);
  });

  it('bekannte GPU schlägt Display/RAM (Adreno 610 bleibt low)', () => {
    const result = classifyDeviceTier({
      ...base,
      renderer: 'Adreno (TM) 610',
      deviceMemoryGb: 8,
      devicePixelRatio: 3,
      screenCssWidth: 412,
      screenCssHeight: 915,
    });
    expect(result.tier).toBe('low');
  });

  it('maskiert + wenige Kerne/niedrige Auflösung ist low, viele Kerne/hohe Auflösung high', () => {
    expect(
      classifyDeviceTier({
        ...base,
        renderer: 'Brave',
        deviceMemoryGb: 4,
        hardwareConcurrency: 4,
        devicePixelRatio: 2,
        screenCssWidth: 360,
        screenCssHeight: 800,
      }).tier,
    ).toBe('low');
    expect(
      classifyDeviceTier({
        ...base,
        renderer: 'Brave',
        deviceMemoryGb: 4,
        hardwareConcurrency: 8,
        devicePixelRatio: 3,
        screenCssWidth: 412,
        screenCssHeight: 915,
      }).tier,
    ).toBe('high');
  });

  it('physicalDisplayMegapixels rechnet CSS × DPR²', () => {
    expect(
      physicalDisplayMegapixels({
        ...base,
        devicePixelRatio: 3.25,
        screenCssWidth: 375,
        screenCssHeight: 672,
      }),
    ).toBeCloseTo(2.66, 2);
    expect(physicalDisplayMegapixels({ ...base })).toBeNull();
    expect(
      physicalDisplayMegapixels({
        ...base,
        devicePixelRatio: 0,
        screenCssWidth: 360,
        screenCssHeight: 800,
      }),
    ).toBeNull();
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

  it('persistierte Übersteuerung läuft nach 7 Tagen ab', () => {
    const storage = fakeStorage();
    const t0 = 1_800_000_000_000;
    const info = resolveQualityOverrideInfo('?quality=low', storage, t0);
    expect(info.override).toBe('low');
    expect(info.expiresAt).toBe(t0 + QUALITY_OVERRIDE_TTL_MS);
    // Kurz vor Ablauf gilt sie noch, danach auto + aufgeräumt.
    expect(
      resolveQualityOverride('', storage, t0 + QUALITY_OVERRIDE_TTL_MS - 1),
    ).toBe('low');
    expect(
      resolveQualityOverride('', storage, t0 + QUALITY_OVERRIDE_TTL_MS + 1),
    ).toBe('auto');
    expect(storage.map.size).toBe(0);
  });

  it('Altformat (Klartext) wird übernommen und mit Ablauf migriert', () => {
    const storage = fakeStorage();
    storage.map.set(QUALITY_OVERRIDE_STORAGE_KEY, 'low');
    const t0 = 1_800_000_000_000;
    expect(loadPersistedQualityOverride(storage, t0)).toBe('low');
    const raw = storage.map.get(QUALITY_OVERRIDE_STORAGE_KEY) ?? '';
    expect(JSON.parse(raw)).toEqual({
      value: 'low',
      expiresAt: t0 + QUALITY_OVERRIDE_TTL_MS,
    });
    expect(
      loadPersistedQualityOverride(storage, t0 + QUALITY_OVERRIDE_TTL_MS + 1),
    ).toBe('auto');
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
    // 30 fps (33 ms) am Boden: nach 5 s Warmup + 3 s Sustain feuert es.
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

describe('Demotion-Scharfschaltung + Remount-Key (Perf-Pass 3 C)', () => {
  it('scharf nur bei auto + high; Override wird nie überstimmt', () => {
    expect(shouldArmTierDemotion('auto', 'high')).toBe(true);
    expect(shouldArmTierDemotion('auto', 'low')).toBe(false);
    // Explizites ?quality=high bleibt Test-/Nutzerentscheidung:
    expect(shouldArmTierDemotion('high', 'high')).toBe(false);
    expect(shouldArmTierDemotion('low', 'low')).toBe(false);
  });

  it('Tier-Wechsel ändert den Dichte-Remount-Key, gleiches Tier nicht', () => {
    const high = densityRemountKey('first-meadow', 'high');
    const low = densityRemountKey('first-meadow', 'low');
    expect(high).not.toBe(low);
    expect(densityRemountKey('first-meadow', 'low')).toBe(low);
    // Gebietswechsel remountet weiterhin (bestehender Pfad):
    expect(densityRemountKey('whispering-brook', 'low')).not.toBe(low);
  });

  it('kein Flapping: nach Demotion ist die Scharfschaltung aus', () => {
    // Einmal gefeuert (stepTierDemotion) + Tier jetzt low →
    // shouldArm false; eine Promotion existiert nicht.
    const state = createTierDemotionState();
    let fired = 0;
    for (let i = 0; i < 2000; i += 1) {
      if (stepTierDemotion(state, 33, true)) fired += 1;
    }
    expect(fired).toBe(1);
    expect(shouldArmTierDemotion('auto', 'low')).toBe(false);
  });
});

describe('Frühe Demotion (Perf-Pass 4 B)', () => {
  /** Simuliert konstante Frames; gibt Feuer-Zeitpunkt (s) oder null. */
  function fireAtSec(
    frameMs: number,
    seconds: number,
    atFloor: boolean,
    cpuMs?: number,
    state = createTierDemotionState(),
  ): number | null {
    const frames = Math.round((seconds * 1000) / frameMs);
    for (let i = 0; i < frames; i += 1) {
      if (stepTierDemotion(state, frameMs, atFloor, cpuMs)) {
        return state.elapsedSec;
      }
    }
    return null;
  }

  it('severe Überlast am Boden: Entscheidung in < 15 s (statt 168 s)', () => {
    // 50 ms Frames (20 fps) am DPR-Boden: Warmup 2,5 s + Severe-
    // Sustain 1,5 s → Feuer bei ~4 s.
    const state = createTierDemotionState();
    const at = fireAtSec(50, 30, true, undefined, state);
    expect(at).not.toBeNull();
    expect(at as number).toBeLessThan(15);
    expect(at as number).toBeLessThan(6);
    expect(state.demotionReason).toContain('DPR-Boden');
  });

  it('moderate Überlast am Boden feuert nach akkumuliertem Sustain', () => {
    // 33 ms (30 fps): kein Severe, moderater Pfad ~6,5 s.
    const at = fireAtSec(33, 30, true);
    expect(at).not.toBeNull();
    expect(at as number).toBeLessThan(15);
  });

  it('CPU-gebunden feuert auch ohne DPR-Boden (DPR senkt keine CPU)', () => {
    // Frames 50 ms, CPU 60 ms, Leiter noch nicht am Boden:
    // CPU-EMA > 33 ms für 2 s nach Warmup → ~4,5 s.
    const state = createTierDemotionState();
    const at = fireAtSec(50, 30, false, 60, state);
    expect(at).not.toBeNull();
    expect(at as number).toBeLessThan(15);
    expect(state.demotionReason).toContain('CPU-gebunden');
  });

  it('keine Demotion auf starkem Desktop (60 fps, niedrige CPU)', () => {
    expect(fireAtSec(16.7, 120, true, 8)).toBeNull();
    expect(fireAtSec(16.7, 120, false, 8)).toBeNull();
  });

  it('keine Demotion bei Einzel-Hitch / kurzem Compile-Einbruch', () => {
    const state = createTierDemotionState();
    // 10 s schnell, dann 1 s schwere Frames (Gebietswechsel-
    // Compile), dann wieder schnell: kein Sustain wird gefüllt.
    expect(fireAtSec(16.7, 10, true, 8, state)).toBeNull();
    expect(fireAtSec(80, 1, true, 70, state)).toBeNull();
    expect(fireAtSec(16.7, 30, true, 8, state)).toBeNull();
  });

  it('Decay statt Hard-Reset: unterbrochene Überlast summiert sich', () => {
    const state = createTierDemotionState();
    // Moderate Überlast in zwei Blöcken mit kurzer Erholung
    // dazwischen (Leiter-Probe nach oben): alte Regel resettete
    // auf 0 und feuerte nie; jetzt zerfällt der Zähler nur halb.
    expect(fireAtSec(33, 5, true, undefined, state)).toBeNull();
    expect(fireAtSec(16.7, 2, false, undefined, state)).toBeNull();
    const at = fireAtSec(33, 10, true, undefined, state);
    expect(at).not.toBeNull();
  });

  it('Grace nach Gebietswechsel verzögert, verhindert aber nicht', () => {
    const state = createTierDemotionState();
    expect(fireAtSec(16.7, 10, true, 8, state)).toBeNull();
    grantTierDemotionGrace(state);
    // Schwere Frames während der Grace (Compile): kein Feuer.
    expect(fireAtSec(50, 1.5, true, 60, state)).toBeNull();
    // Bleibt es schwer, feuert es kurz nach Grace-Ende (< 15 s
    // nach Überlast-Beginn im neuen Gebiet).
    const at = fireAtSec(50, 15, true, 60, state);
    expect(at).not.toBeNull();
    expect((at as number) - 10).toBeLessThan(15);
  });

  it('anhaltend schnell bestätigt gelerntes high genau einmal', () => {
    const state = createTierDemotionState();
    fireAtSec(16.7, 30, false, 8, state);
    expect(consumeLearnedHighConfirmation(state)).toBe(true);
    expect(consumeLearnedHighConfirmation(state)).toBe(false);
    // Langsame Sitzung bestätigt nichts:
    const slow = createTierDemotionState();
    fireAtSec(33, 30, false, undefined, slow);
    expect(consumeLearnedHighConfirmation(slow)).toBe(false);
  });
});

describe('Gelerntes Tier (Perf-Pass 4 B)', () => {
  // 14T Pro in Brave: maskierter Renderer, RAM-Meldung schwankt.
  const brave14T: DeviceSignals = {
    renderer: 'Brave',
    isMobile: true,
    isSoftwareGl: false,
    deviceMemoryGb: 8,
    hardwareConcurrency: 7,
    devicePixelRatio: 3.25,
    screenCssWidth: 375,
    screenCssHeight: 672,
  };
  const t0 = 1_800_000_000_000;

  function learnedRecord(
    tier: 'low' | 'high',
    signals: DeviceSignals = brave14T,
  ): LearnedTierRecord {
    return {
      tier,
      source: tier === 'low' ? 'runtime-demotion' : 'sustained-high',
      reason: 'Test',
      learnedAt: t0,
      expiresAt: t0 + LEARNED_TIER_TTL_MS,
      fingerprint: deviceFingerprint(signals),
    };
  }

  it('persistiert getrennt vom Save/Override und lädt wieder', () => {
    const storage = fakeStorage();
    const record = persistLearnedTier(
      'low',
      'runtime-demotion',
      'CPU-gebunden',
      brave14T,
      storage,
      t0,
    );
    expect(record?.expiresAt).toBe(t0 + LEARNED_TIER_TTL_MS);
    expect([...storage.map.keys()]).toEqual([LEARNED_TIER_STORAGE_KEY]);
    expect(LEARNED_TIER_STORAGE_KEY).not.toContain('save');
    const loaded = loadLearnedTier(brave14T, storage, t0 + 1000);
    expect(loaded?.tier).toBe('low');
    expect(loaded?.source).toBe('runtime-demotion');
  });

  it('läuft nach 30 Tagen ab (Probe über die Klassifikation)', () => {
    const storage = fakeStorage();
    persistLearnedTier('low', 'runtime-demotion', 'x', brave14T, storage, t0);
    expect(
      loadLearnedTier(brave14T, storage, t0 + LEARNED_TIER_TTL_MS - 1)?.tier,
    ).toBe('low');
    expect(
      loadLearnedTier(brave14T, storage, t0 + LEARNED_TIER_TTL_MS + 1),
    ).toBeNull();
    expect(storage.map.size).toBe(0);
  });

  it('toleriert RAM-/Kern-Meldeschwankungen desselben Geräts', () => {
    const storage = fakeStorage();
    // Gelernt mit RAM 4 / 8 Kernen, nächster Start meldet 8 / 7:
    persistLearnedTier(
      'low',
      'runtime-demotion',
      'x',
      { ...brave14T, deviceMemoryGb: 4, hardwareConcurrency: 8 },
      storage,
      t0,
    );
    expect(loadLearnedTier(brave14T, storage, t0 + 1000)?.tier).toBe('low');
  });

  it('invalidiert bei Hardware-Wechsel-Signalen', () => {
    const stored = deviceFingerprint(brave14T);
    // Anderer Renderer (anderes Gerät/Browser-Update unmaskiert):
    expect(
      fingerprintMatches(
        stored,
        deviceFingerprint({ ...brave14T, renderer: 'Adreno (TM) 610' }),
      ),
    ).toBe(false);
    // Andere Display-Klasse:
    expect(
      fingerprintMatches(
        stored,
        deviceFingerprint({
          ...brave14T,
          screenCssWidth: 360,
          screenCssHeight: 800,
          devicePixelRatio: 2,
        }),
      ),
    ).toBe(false);
    // RAM weit daneben (≤2 statt ≤8) und Kerne weit daneben:
    expect(
      fingerprintMatches(
        stored,
        deviceFingerprint({ ...brave14T, deviceMemoryGb: 2 }),
      ),
    ).toBe(false);
    expect(
      fingerprintMatches(
        stored,
        deviceFingerprint({ ...brave14T, hardwareConcurrency: 4 }),
      ),
    ).toBe(false);
    // Desktop statt Mobil:
    expect(
      fingerprintMatches(
        stored,
        deviceFingerprint({ ...brave14T, isMobile: false }),
      ),
    ).toBe(false);

    const storage = fakeStorage();
    persistLearnedTier('low', 'runtime-demotion', 'x', brave14T, storage, t0);
    expect(
      loadLearnedTier(
        { ...brave14T, renderer: 'Mali-G720-Immortalis MC12' },
        storage,
        t0 + 1000,
      ),
    ).toBeNull();
    expect(storage.map.size).toBe(0);
  });

  it('clearLearnedTier löscht (Reset per ?quality=auto)', () => {
    const storage = fakeStorage();
    persistLearnedTier('low', 'runtime-demotion', 'x', brave14T, storage, t0);
    clearLearnedTier(storage);
    expect(loadLearnedTier(brave14T, storage, t0 + 1000)).toBeNull();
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
    expect(loadLearnedTier(brave14T, broken, t0)).toBeNull();
    expect(
      persistLearnedTier('low', 'runtime-demotion', 'x', brave14T, broken, t0),
    ).toBeNull();
    expect(() => clearLearnedTier(broken)).not.toThrow();
    const garbage = fakeStorage();
    garbage.map.set(LEARNED_TIER_STORAGE_KEY, '{"tier":"ultra"}');
    expect(loadLearnedTier(brave14T, garbage, t0)).toBeNull();
    expect(garbage.map.size).toBe(0);
  });

  it('Vorrang: Override schlägt gelerntes Tier', () => {
    const classification = classifyDeviceTier(brave14T);
    expect(classification.tier).toBe('high');
    expect(classification.uncertain).toBe(true);
    // ?quality=high trotz gelerntem low:
    expect(
      resolveStartTier(classification, 'high', learnedRecord('low'), false)
        .tier,
    ).toBe('high');
    // ?quality=low trotz gelerntem high:
    expect(
      resolveStartTier(classification, 'low', learnedRecord('high'), false)
        .tier,
    ).toBe('low');
    expect(
      resolveStartTier(classification, 'high', learnedRecord('low'), false)
        .source,
    ).toBe('override');
  });

  it('gelerntes low schlägt Heuristik und bekannte High-GPU', () => {
    // Maskiert/unsicher high → gelernt low baut direkt low:
    const masked = classifyDeviceTier(brave14T);
    const fromLearned = resolveStartTier(
      masked,
      'auto',
      learnedRecord('low'),
      false,
    );
    expect(fromLearned.tier).toBe('low');
    expect(fromLearned.source).toBe('learned');
    expect(fromLearned.uncertain).toBe(false);
    // Bekannte High-GPU (Immortalis), Szene war trotzdem zu teuer:
    const knownHigh = classifyDeviceTier({
      ...brave14T,
      renderer: 'Mali-G720-Immortalis MC12',
    });
    expect(knownHigh.uncertain).toBeUndefined();
    expect(
      resolveStartTier(knownHigh, 'auto', learnedRecord('low'), false).tier,
    ).toBe('low');
  });

  it('gelerntes high schlägt Heuristik, nie bekannte Low-GPU/Software-GL', () => {
    const masked = classifyDeviceTier(brave14T);
    const fromLearned = resolveStartTier(
      masked,
      'auto',
      learnedRecord('high'),
      false,
    );
    expect(fromLearned.tier).toBe('high');
    expect(fromLearned.uncertain).toBe(false);
    // A05s (Adreno 610) bleibt low, egal was gelernt wäre:
    const a05s = classifyDeviceTier({
      ...brave14T,
      renderer: 'Adreno (TM) 610',
    });
    expect(
      resolveStartTier(a05s, 'auto', learnedRecord('high'), false).tier,
    ).toBe('low');
    // Software-GL bleibt low:
    expect(
      resolveStartTier(masked, 'auto', learnedRecord('high'), true).tier,
    ).toBe('low');
    // Ohne Gelerntes: Heuristik unverändert uncertain.
    const heuristic = resolveStartTier(masked, 'auto', null, false);
    expect(heuristic.tier).toBe('high');
    expect(heuristic.uncertain).toBe(true);
  });
});
