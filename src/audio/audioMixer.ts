/**
 * Zentrales Audio-Management (Mixer) für A Garden for You.
 *
 * Jede Klangquelle gehört genau einer Kategorie und wird in den
 * Gain-Knoten dieser Kategorie gespeist. Der Mixer besitzt die
 * Kategorie-Gains und den Master-Gain; die Weiterleitung hinter den
 * Kategorie-Knoten (Raumfilter, Faltungshall, Innenraum-Dämpfung)
 * verdrahtet `gentleSounds.ts` beim Aufbau des Audio-Graphen.
 * Quellen dürfen deshalb nur *in* einen Kategorie-Knoten verbinden,
 * nie dessen Ausgang selbst weiterverbinden – so bleibt die
 * Lautstärkeregelung an genau einer Stelle (keine doppelte Regelung).
 *
 * Die neue Musik-Engine (anderer Teilbereich) hängt sich an
 * `audioMixer.getCategoryInput('music')` bzw. an den von
 * `gentleSounds.getSharedAudioGraph()` gelieferten Musik-Eingang.
 *
 * Einstellungen werden unter einem eigenen localStorage-Key
 * persistiert und berühren den Spielstand nicht.
 */

export type AudioCategoryId =
  | 'music'
  | 'ambience'
  | 'water'
  | 'animals'
  | 'interactions'
  | 'footsteps'
  | 'ui'
  | 'effects';

export interface AudioCategoryDef {
  id: AudioCategoryId;
  /** Anzeigename im Einstellungsmenü. */
  label: string;
  /** Kurzbeschreibung, welche Quellen in diese Kategorie fallen. */
  description: string;
  /**
   * Standard-Lautstärke in Prozent. Die Werte bilden die bisherige
   * feste Bus-Struktur ab (Master 0,85 · Musik-Bus 0,70 ·
   * Natur-Bus 0,65 · One-Shots direkt auf den Master), damit sich
   * die gewohnte Balance beim Umstieg nicht sprunghaft ändert.
   */
  defaultVolume: number;
}

export const AUDIO_CATEGORIES: readonly AudioCategoryDef[] = [
  {
    id: 'music',
    label: 'Hintergrundmusik',
    description: 'Prozedurale Gebiets-Melodien und Pads',
    defaultVolume: 70,
  },
  {
    id: 'ambience',
    label: 'Umgebung',
    description: 'Wind, Blätter, Regen, Donner, Windspiel, Holzknarren',
    defaultVolume: 65,
  },
  {
    id: 'water',
    label: 'Wasser',
    description: 'Bäche, Wasserfälle, Quellen, Teich und Tropfen',
    defaultVolume: 65,
  },
  {
    id: 'animals',
    label: 'Tiere',
    description: 'Vögel, Eulen, Frösche, Grillen und Begleittiere',
    defaultVolume: 65,
  },
  {
    id: 'interactions',
    label: 'Interaktionen',
    description: 'Türen, Hebel, Truhen, Sammeln und Objekte',
    defaultVolume: 100,
  },
  {
    id: 'footsteps',
    label: 'Schritte',
    description: 'Schrittgeräusche je Untergrund',
    defaultVolume: 65,
  },
  {
    id: 'ui',
    label: 'Oberfläche',
    description: 'Aktions-Feedback und Überraschungs-Klänge',
    defaultVolume: 100,
  },
  {
    id: 'effects',
    label: 'Effekte',
    description: 'Magische und besondere Klänge (Kristalle, Äolsharfe)',
    defaultVolume: 100,
  },
] as const;

export const AUDIO_CATEGORY_IDS: readonly AudioCategoryId[] =
  AUDIO_CATEGORIES.map((category) => category.id);

/** Eigener Key – unabhängig vom Spielstand und von den User-Settings. */
export const AUDIO_MIXER_STORAGE_KEY = 'agfy_audio_mixer_v1';

/** Bisheriger fester Master-Gain (0,85) als Prozent-Default. */
export const DEFAULT_MASTER_VOLUME = 85;

export interface AudioMixerSettings {
  /** Gesamtlautstärke 0–100, skaliert alle Kategorien. */
  masterVolume: number;
  masterMuted: boolean;
  /** Lautstärke je Kategorie, 0–100. */
  volumes: Record<AudioCategoryId, number>;
  /** Stummschaltung je Kategorie (Lautstärke bleibt erhalten). */
  muted: Record<AudioCategoryId, boolean>;
}

export function createDefaultAudioMixerSettings(): AudioMixerSettings {
  const volumes = {} as Record<AudioCategoryId, number>;
  const muted = {} as Record<AudioCategoryId, boolean>;
  for (const category of AUDIO_CATEGORIES) {
    volumes[category.id] = category.defaultVolume;
    muted[category.id] = false;
  }
  return {
    masterVolume: DEFAULT_MASTER_VOLUME,
    masterMuted: false,
    volumes,
    muted,
  };
}

/** Prozentwert sicher in 0–100 klemmen und runden; Müll → Fallback. */
export function clampVolumePercent(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(100, Math.max(0, Math.round(value)));
}

/** Lineare Prozent→Gain-Abbildung (100 % = Gain 1, 0 % = still). */
export function volumePercentToGain(percent: number): number {
  return clampVolumePercent(percent, 0) / 100;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Beliebige (auch kaputte/alte) gespeicherte Daten in gültige
 * Einstellungen überführen: fehlende Felder bekommen Defaults,
 * Werte werden geklemmt, unbekannte Kategorien ignoriert.
 */
export function normalizeAudioMixerSettings(
  raw: unknown,
): AudioMixerSettings {
  const defaults = createDefaultAudioMixerSettings();
  if (!isRecord(raw)) return defaults;
  const rawVolumes = isRecord(raw.volumes) ? raw.volumes : {};
  const rawMuted = isRecord(raw.muted) ? raw.muted : {};
  const volumes = { ...defaults.volumes };
  const muted = { ...defaults.muted };
  for (const category of AUDIO_CATEGORIES) {
    volumes[category.id] = clampVolumePercent(
      rawVolumes[category.id],
      category.defaultVolume,
    );
    muted[category.id] = rawMuted[category.id] === true;
  }
  return {
    masterVolume: clampVolumePercent(
      raw.masterVolume,
      DEFAULT_MASTER_VOLUME,
    ),
    masterMuted: raw.masterMuted === true,
    volumes,
    muted,
  };
}

export interface AudioMixerStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Minimale strukturelle Sicht auf Gain-Knoten/AudioContext, damit
 * der Mixer ohne DOM testbar ist. Echte Web-Audio-Knoten erfüllen
 * diese Form.
 */
export interface MixerGainNode {
  gain: {
    value: number;
    setTargetAtTime?(value: number, startTime: number, timeConstant: number): void;
  };
  connect(destination: unknown): unknown;
}

export interface MixerAudioContext {
  currentTime: number;
  createGain(): MixerGainNode;
}

export type AudioMixerListener = (settings: AudioMixerSettings) => void;

function defaultStorage(): AudioMixerStorage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Privater Modus o. Ä.: Einstellungen gelten dann nur für die Session.
  }
  return null;
}

export class AudioMixer {
  private settings: AudioMixerSettings;
  private readonly storage: AudioMixerStorage | null;
  private readonly listeners = new Set<AudioMixerListener>();
  private context: MixerAudioContext | null = null;
  private masterNode: MixerGainNode | null = null;
  private categoryNodes = new Map<AudioCategoryId, MixerGainNode>();

  constructor(storage?: AudioMixerStorage | null) {
    this.storage = storage === undefined ? defaultStorage() : storage;
    this.settings = this.load();
  }

  private load(): AudioMixerSettings {
    if (!this.storage) return createDefaultAudioMixerSettings();
    try {
      const raw = this.storage.getItem(AUDIO_MIXER_STORAGE_KEY);
      if (!raw) return createDefaultAudioMixerSettings();
      return normalizeAudioMixerSettings(JSON.parse(raw));
    } catch {
      return createDefaultAudioMixerSettings();
    }
  }

  private persist(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(
        AUDIO_MIXER_STORAGE_KEY,
        JSON.stringify({ version: 1, ...this.settings }),
      );
    } catch {
      // Quota/privater Modus: nie blockierend, Session-Werte bleiben.
    }
  }

  /** Aktuelle Einstellungen (Snapshot; wird bei Änderung ersetzt). */
  getSnapshot = (): AudioMixerSettings => this.settings;

  subscribe = (listener: AudioMixerListener): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  private commit(next: AudioMixerSettings): void {
    this.settings = next;
    this.persist();
    this.applyToNodes();
    for (const listener of this.listeners) listener(this.settings);
  }

  getVolume(category: AudioCategoryId | 'master'): number {
    return category === 'master'
      ? this.settings.masterVolume
      : this.settings.volumes[category];
  }

  setVolume(category: AudioCategoryId | 'master', percent: number): void {
    const clamped = clampVolumePercent(percent, this.getVolume(category));
    if (clamped === this.getVolume(category)) return;
    if (category === 'master') {
      this.commit({ ...this.settings, masterVolume: clamped });
    } else {
      this.commit({
        ...this.settings,
        volumes: { ...this.settings.volumes, [category]: clamped },
      });
    }
  }

  isMuted(category: AudioCategoryId | 'master'): boolean {
    return category === 'master'
      ? this.settings.masterMuted
      : this.settings.muted[category];
  }

  setMuted(category: AudioCategoryId | 'master', muted: boolean): void {
    if (muted === this.isMuted(category)) return;
    if (category === 'master') {
      this.commit({ ...this.settings, masterMuted: muted });
    } else {
      this.commit({
        ...this.settings,
        muted: { ...this.settings.muted, [category]: muted },
      });
    }
  }

  toggleMuted(category: AudioCategoryId | 'master'): boolean {
    const next = !this.isMuted(category);
    this.setMuted(category, next);
    return next;
  }

  resetToDefaults(): void {
    this.commit(createDefaultAudioMixerSettings());
  }

  /**
   * Effektiver Gain einer Kategorie inkl. Master-Skalierung und
   * Mute (0, wenn Kategorie oder Master stumm). Im Graphen entsteht
   * derselbe Wert als Produkt aus Kategorie-Gain und Master-Gain.
   */
  getEffectiveGain(category: AudioCategoryId): number {
    if (this.settings.masterMuted || this.settings.muted[category]) return 0;
    return (
      volumePercentToGain(this.settings.masterVolume) *
      volumePercentToGain(this.settings.volumes[category])
    );
  }

  /** Hörbar = weder stumm noch auf 0 (für CPU-sparendes Überspringen). */
  isCategoryAudible(category: AudioCategoryId): boolean {
    return this.getEffectiveGain(category) > 0;
  }

  /**
   * Gain-Knoten für einen AudioContext erzeugen (einmalig je
   * Context; erneuter Aufruf mit demselben Context ist ein No-op,
   * damit keine doppelten Knoten/Instanzen entstehen). Die Ausgänge
   * verdrahtet der Aufrufer (`gentleSounds.initAudioGraph`).
   */
  attach(context: MixerAudioContext): {
    masterInput: MixerGainNode;
    categoryInputs: Record<AudioCategoryId, MixerGainNode>;
  } {
    if (this.context !== context || !this.masterNode) {
      this.context = context;
      this.masterNode = context.createGain();
      this.categoryNodes = new Map(
        AUDIO_CATEGORY_IDS.map((id) => [id, context.createGain()]),
      );
      this.applyToNodes(false);
    }
    const categoryInputs = {} as Record<AudioCategoryId, MixerGainNode>;
    for (const id of AUDIO_CATEGORY_IDS) {
      categoryInputs[id] = this.categoryNodes.get(id) as MixerGainNode;
    }
    return { masterInput: this.masterNode, categoryInputs };
  }

  /** Eingangs-Knoten einer Kategorie (null vor dem ersten Attach). */
  getCategoryInput(category: AudioCategoryId): MixerGainNode | null {
    return this.categoryNodes.get(category) ?? null;
  }

  /** Master-Eingang (null vor dem ersten Attach). */
  getMasterInput(): MixerGainNode | null {
    return this.masterNode;
  }

  private applyToNodes(smooth = true): void {
    if (!this.context || !this.masterNode) return;
    const now = this.context.currentTime;
    const setGain = (node: MixerGainNode, value: number) => {
      if (smooth && node.gain.setTargetAtTime) {
        // Kurze Rampe statt Sprung: sofort hörbar, aber knackfrei.
        node.gain.setTargetAtTime(value, now, 0.03);
      } else {
        node.gain.value = value;
      }
    };
    setGain(
      this.masterNode,
      this.settings.masterMuted
        ? 0
        : volumePercentToGain(this.settings.masterVolume),
    );
    for (const id of AUDIO_CATEGORY_IDS) {
      const node = this.categoryNodes.get(id);
      if (!node) continue;
      setGain(
        node,
        this.settings.muted[id]
          ? 0
          : volumePercentToGain(this.settings.volumes[id]),
      );
    }
  }
}

/** Geteilte Mixer-Instanz der App (Einstellungen + Knoten). */
export const audioMixer = new AudioMixer();

/**
 * Begrenzt gleichzeitig aktive One-Shot-Stimmen, damit sich z. B.
 * Schritte + Tiere + Interaktionen nie zu einem Knoten-Stau
 * aufschaukeln. Reine Logik mit injizierbarer Zeit (testbar);
 * abgelaufene Stimmen werden beim nächsten Erwerb verworfen –
 * keine Timer nötig.
 */
export interface VoiceLimiter {
  /** Stimme für `durationSec` reservieren; false = Limit erreicht. */
  tryAcquire(durationSec: number, nowSec?: number): boolean;
  activeCount(nowSec?: number): number;
}

export function createVoiceLimiter(maxConcurrent: number): VoiceLimiter {
  const limit = Math.max(1, Math.floor(maxConcurrent));
  let expiries: number[] = [];
  const prune = (nowSec: number) => {
    expiries = expiries.filter((expiry) => expiry > nowSec);
  };
  return {
    tryAcquire(durationSec, nowSec = performance.now() / 1000) {
      prune(nowSec);
      if (expiries.length >= limit) return false;
      const duration =
        Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0.1;
      expiries.push(nowSec + duration);
      return true;
    },
    activeCount(nowSec = performance.now() / 1000) {
      prune(nowSec);
      return expiries.length;
    },
  };
}
