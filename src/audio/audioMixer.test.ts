import { describe, expect, it } from 'vitest';
import {
  AUDIO_CATEGORIES,
  AUDIO_CATEGORY_IDS,
  AUDIO_MIXER_STORAGE_KEY,
  AudioMixer,
  clampVolumePercent,
  createDefaultAudioMixerSettings,
  createVoiceLimiter,
  normalizeAudioMixerSettings,
  volumePercentToGain,
  type AudioMixerStorage,
  type MixerAudioContext,
  type MixerGainNode,
} from './audioMixer';

function fakeStorage(): AudioMixerStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

interface FakeGainNode extends MixerGainNode {
  connectedTo: unknown[];
  ramps: number[];
}

function fakeContext(): MixerAudioContext & { created: FakeGainNode[] } {
  const created: FakeGainNode[] = [];
  return {
    currentTime: 12.5,
    created,
    createGain() {
      const node: FakeGainNode = {
        connectedTo: [],
        ramps: [],
        gain: {
          value: 1,
          setTargetAtTime(value: number) {
            node.ramps.push(value);
            node.gain.value = value;
          },
        },
        connect(destination: unknown) {
          node.connectedTo.push(destination);
          return destination;
        },
      };
      created.push(node);
      return node;
    },
  };
}

describe('audioMixer defaults & clamping', () => {
  it('bildet die bisherige Bus-Struktur als Defaults ab', () => {
    const defaults = createDefaultAudioMixerSettings();
    expect(defaults.masterVolume).toBe(85);
    expect(defaults.masterMuted).toBe(false);
    expect(defaults.volumes.music).toBe(70);
    expect(defaults.volumes.ambience).toBe(65);
    expect(defaults.volumes.water).toBe(65);
    expect(defaults.volumes.animals).toBe(65);
    expect(defaults.volumes.footsteps).toBe(65);
    expect(defaults.volumes.interactions).toBe(100);
    expect(defaults.volumes.ui).toBe(100);
    expect(defaults.volumes.effects).toBe(100);
    for (const id of AUDIO_CATEGORY_IDS) {
      expect(defaults.muted[id]).toBe(false);
    }
    expect(AUDIO_CATEGORIES).toHaveLength(8);
  });

  it('klemmt Prozentwerte auf 0–100 und rundet', () => {
    expect(clampVolumePercent(-20, 50)).toBe(0);
    expect(clampVolumePercent(140, 50)).toBe(100);
    expect(clampVolumePercent(42.6, 50)).toBe(43);
    expect(clampVolumePercent(Number.NaN, 50)).toBe(50);
    expect(clampVolumePercent('laut', 50)).toBe(50);
    expect(clampVolumePercent(undefined, 50)).toBe(50);
  });

  it('bildet Prozent linear auf Gain ab', () => {
    expect(volumePercentToGain(0)).toBe(0);
    expect(volumePercentToGain(50)).toBe(0.5);
    expect(volumePercentToGain(100)).toBe(1);
    expect(volumePercentToGain(250)).toBe(1);
  });

  it('normalisiert kaputte/teilweise gespeicherte Daten', () => {
    expect(normalizeAudioMixerSettings(null)).toEqual(
      createDefaultAudioMixerSettings(),
    );
    expect(normalizeAudioMixerSettings('müll')).toEqual(
      createDefaultAudioMixerSettings(),
    );
    const normalized = normalizeAudioMixerSettings({
      masterVolume: 300,
      masterMuted: 'ja',
      volumes: { music: 10, water: -5, unbekannt: 33 },
      muted: { animals: true, ui: 1 },
    });
    expect(normalized.masterVolume).toBe(100);
    expect(normalized.masterMuted).toBe(false);
    expect(normalized.volumes.music).toBe(10);
    expect(normalized.volumes.water).toBe(0);
    expect(normalized.volumes.ambience).toBe(65);
    expect(normalized.muted.animals).toBe(true);
    expect(normalized.muted.ui).toBe(false);
  });
});

describe('audioMixer Lautstärke, Mute und Master-Skalierung', () => {
  it('Master skaliert jede Kategorie multiplikativ', () => {
    const mixer = new AudioMixer(null);
    mixer.setVolume('master', 50);
    mixer.setVolume('music', 80);
    expect(mixer.getEffectiveGain('music')).toBeCloseTo(0.4);
    mixer.setVolume('master', 100);
    expect(mixer.getEffectiveGain('music')).toBeCloseTo(0.8);
    mixer.setVolume('master', 0);
    expect(mixer.getEffectiveGain('music')).toBe(0);
    expect(mixer.isCategoryAudible('music')).toBe(false);
  });

  it('Mute setzt Gain auf 0, erhält aber die Lautstärke', () => {
    const mixer = new AudioMixer(null);
    mixer.setVolume('water', 40);
    mixer.setMuted('water', true);
    expect(mixer.getEffectiveGain('water')).toBe(0);
    expect(mixer.getVolume('water')).toBe(40);
    expect(mixer.toggleMuted('water')).toBe(false);
    expect(mixer.getEffectiveGain('water')).toBeCloseTo(0.85 * 0.4);
  });

  it('Master-Mute macht alles stumm, Kategorien bleiben erhalten', () => {
    const mixer = new AudioMixer(null);
    mixer.setMuted('master', true);
    for (const id of AUDIO_CATEGORY_IDS) {
      expect(mixer.getEffectiveGain(id)).toBe(0);
    }
    mixer.setMuted('master', false);
    expect(mixer.getEffectiveGain('music')).toBeCloseTo(0.85 * 0.7);
  });

  it('klemmt setVolume und ignoriert No-op-Änderungen', () => {
    const mixer = new AudioMixer(null);
    let notifications = 0;
    mixer.subscribe(() => {
      notifications += 1;
    });
    mixer.setVolume('ui', 500);
    expect(mixer.getVolume('ui')).toBe(100);
    mixer.setVolume('ui', 100);
    mixer.setMuted('ui', false);
    expect(notifications).toBe(0);
    mixer.setVolume('ui', 30);
    expect(notifications).toBe(1);
  });

  it('resetToDefaults stellt alle Defaults wieder her', () => {
    const mixer = new AudioMixer(null);
    mixer.setVolume('master', 10);
    mixer.setVolume('music', 5);
    mixer.setMuted('animals', true);
    mixer.resetToDefaults();
    expect(mixer.getSnapshot()).toEqual(createDefaultAudioMixerSettings());
  });
});

describe('audioMixer Persistenz', () => {
  it('Roundtrip über eigenen Storage-Key', () => {
    const storage = fakeStorage();
    const first = new AudioMixer(storage);
    first.setVolume('master', 60);
    first.setVolume('footsteps', 25);
    first.setMuted('effects', true);

    expect(storage.data.has(AUDIO_MIXER_STORAGE_KEY)).toBe(true);
    const restored = new AudioMixer(storage);
    expect(restored.getVolume('master')).toBe(60);
    expect(restored.getVolume('footsteps')).toBe(25);
    expect(restored.isMuted('effects')).toBe(true);
    expect(restored.getVolume('music')).toBe(70);
  });

  it('kaputter Storage-Inhalt fällt auf Defaults zurück', () => {
    const storage = fakeStorage();
    storage.data.set(AUDIO_MIXER_STORAGE_KEY, '{kein json');
    const mixer = new AudioMixer(storage);
    expect(mixer.getSnapshot()).toEqual(createDefaultAudioMixerSettings());
  });

  it('werfender Storage blockiert nie', () => {
    const mixer = new AudioMixer({
      getItem() {
        throw new Error('privater Modus');
      },
      setItem() {
        throw new Error('quota');
      },
    });
    expect(() => mixer.setVolume('music', 10)).not.toThrow();
    expect(mixer.getVolume('music')).toBe(10);
  });
});

describe('audioMixer Knoten-Routing', () => {
  it('erzeugt Master + je Kategorie einen Gain mit Default-Werten', () => {
    const mixer = new AudioMixer(null);
    const ctx = fakeContext();
    const { masterInput, categoryInputs } = mixer.attach(ctx);
    expect(ctx.created).toHaveLength(9);
    expect(masterInput.gain.value).toBeCloseTo(0.85);
    expect(categoryInputs.music.gain.value).toBeCloseTo(0.7);
    expect(categoryInputs.ambience.gain.value).toBeCloseTo(0.65);
    expect(categoryInputs.interactions.gain.value).toBe(1);
    // Produkt aus Kategorie- und Master-Gain = effektiver Gain.
    expect(
      categoryInputs.music.gain.value * masterInput.gain.value,
    ).toBeCloseTo(mixer.getEffectiveGain('music'));
  });

  it('attach mit demselben Context erzeugt keine doppelten Knoten', () => {
    const mixer = new AudioMixer(null);
    const ctx = fakeContext();
    const first = mixer.attach(ctx);
    const second = mixer.attach(ctx);
    expect(second.masterInput).toBe(first.masterInput);
    expect(second.categoryInputs.music).toBe(first.categoryInputs.music);
    expect(ctx.created).toHaveLength(9);
  });

  it('Einstellungsänderungen wirken sofort auf die Knoten', () => {
    const mixer = new AudioMixer(null);
    const ctx = fakeContext();
    const { masterInput, categoryInputs } = mixer.attach(ctx);
    mixer.setVolume('water', 20);
    expect(categoryInputs.water.gain.value).toBeCloseTo(0.2);
    mixer.setMuted('water', true);
    expect(categoryInputs.water.gain.value).toBe(0);
    mixer.setMuted('master', true);
    expect(masterInput.gain.value).toBe(0);
    mixer.setMuted('master', false);
    mixer.setVolume('master', 50);
    expect(masterInput.gain.value).toBeCloseTo(0.5);
    // Sanfte Rampen statt harter Sprünge.
    expect((categoryInputs.water as FakeGainNode).ramps.length).toBeGreaterThan(0);
  });

  it('getCategoryInput ist vor attach null, danach der Knoten', () => {
    const mixer = new AudioMixer(null);
    expect(mixer.getCategoryInput('music')).toBeNull();
    expect(mixer.getMasterInput()).toBeNull();
    const { categoryInputs } = mixer.attach(fakeContext());
    expect(mixer.getCategoryInput('music')).toBe(categoryInputs.music);
  });
});

describe('createVoiceLimiter', () => {
  it('begrenzt gleichzeitige Stimmen und gibt sie nach Ablauf frei', () => {
    const limiter = createVoiceLimiter(2);
    expect(limiter.tryAcquire(1, 100)).toBe(true);
    expect(limiter.tryAcquire(1, 100)).toBe(true);
    expect(limiter.tryAcquire(1, 100)).toBe(false);
    expect(limiter.activeCount(100.5)).toBe(2);
    expect(limiter.tryAcquire(1, 101.1)).toBe(true);
    expect(limiter.activeCount(101.1)).toBe(1);
  });

  it('behandelt ungültige Dauern defensiv', () => {
    const limiter = createVoiceLimiter(1);
    expect(limiter.tryAcquire(Number.NaN, 0)).toBe(true);
    expect(limiter.tryAcquire(1, 0.05)).toBe(false);
    expect(limiter.tryAcquire(1, 0.2)).toBe(true);
  });
});
