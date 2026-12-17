// Kosmetischer Zufall: `Math.random` in dieser Datei beeinflusst nur
// Klangfarbe, Rauschen und Tonhöhen-Jitter – keine Spielmechanik und
// keine Spielstände. Seedbarer Mechanik-Zufall lebt in `core/random.ts`.
import type { AreaId } from '../storage/saveSchema';
import type {
  EffectiveTimeOfDay,
  EffectiveWeatherMode,
} from '../world/atmosphereCatalog';
import type { FootstepSurface } from './footstepLogic';
import {
  getBlendedAcousticProfile,
  getDistanceAttenuation,
} from './acousticSimulation';
import {
  getWorldSoundscapeProfile,
  gustFactor,
  relativeStereoPan,
  resolveSoundscapeMix,
} from './worldSoundscape';
import {
  getSharedMusicEngine,
  type MusicEngine,
} from './music/musicEngine';
import type { CompanionPetType } from '../storage/personalContentSchema';
import {
  getWhisperingBrookChannelMetrics,
  POND_CENTER,
  projectToWhisperingBrookSpring,
  SECRET_GROVE_SPRING_CENTER,
  WHISPERING_BROOK_WATERFALL_POOL,
} from '../world/terrainMath';
import {
  audioMixer,
  createVoiceLimiter,
  type AudioCategoryId,
} from './audioMixer';

export type GentleSoundId = 'chime-soft' | 'harp-warm' | 'wind-bell' | 'none';

/**
 * Kategorie-Zuordnung aller Quellen (genau eine Kategorie je Quelle,
 * Regelung nur über den Mixer in `audioMixer.ts`):
 * - music:        Gebiets-Melodie/Pads/Harmonie/Shimmer
 * - ambience:     Wind, Blätter, Regen, Donner, Windspiel, Holzknarren
 * - water:        Bach, Wasserfall, Teich, Quelle, Tropfen
 * - animals:      Vögel, Eule, Frosch, Grillen, Flügelschlag, Begleittiere
 * - interactions: Holzriegel, Steinhebel, Wassermechanismus, Papier, Kräuter
 * - footsteps:    Schritte je Untergrund
 * - ui:           Überraschungs-/Aktions-Feedback (playGentleSurpriseSound)
 * - effects:      Kristallresonanz, Äolsharfe
 */
export { audioMixer };
export type { AudioCategoryId };

let sharedAudioCtx: AudioContext | null = null;
let cottageFilterNode: BiquadFilterNode | null = null;
let herbalFilterNode: BiquadFilterNode | null = null;
// Ducking beim Weltwechsel/Stoppen: eigener Knoten hinter dem
// Musik-Kategorie-Gain, damit der Mixer die einzige
// Lautstärkeregelung bleibt und Ducking sie nicht überschreibt.
let musicDuckGain: GainNode | null = null;
// Akustik-Simulation: Raumfilter + Faltungshall (acousticSimulation.ts)
let acousticFilterNode: BiquadFilterNode | null = null;
let reverbNode: ConvolverNode | null = null;
let reverbWetGain: GainNode | null = null;
let acousticUnderwater = 0;
let acousticDream = 0;
let lastImpulseKey = '';

// Autoplay-Schutz: Der AudioContext entsteht erst nach der ersten
// Nutzer-Geste (Pointer/Taste/Klick), nie beim Laden der Seite.
let audioUnlocked = false;
let unlockListenerInstalled = false;
const unlockListeners = new Set<() => void>();

// Begrenzt gleichzeitige One-Shot-Stimmen (Schritte/Tiere/Objekte),
// damit sich nie unbegrenzt Knoten ansammeln.
const oneShotVoices = createVoiceLimiter(28);

// Active state tracking
let activeArea: AreaId = 'first-meadow';
// Nur aufgelöste Modi (nie 'auto') – Auflösung macht der Controller
// über getEffectiveAtmosphereModes, damit Audio und Bild synchron sind.
let activeWeather: EffectiveWeatherMode = 'clear';
let activeTimeOfDay: EffectiveTimeOfDay = 'day';
let activeInsideHouse = false;
let herbalModulationIntensity = 0;
// Quelle der geheimen Lichtung: 0,45 = dünnes Rinnsal, 1 = nach dem
// Trinken sprudelnd (Punkt 9). Wird vom Mechanismus gesetzt, damit
// das Dauergeräusch zum sichtbaren Strahl passt.
let secretGroveSpringFlow = 0.45;

export function setSecretGroveSpringFlow(active: boolean): void {
  secretGroveSpringFlow = active ? 1 : 0.45;
}

/**
 * Dauer-Gain des Quellgeräuschs je Distanz und Flow (rein/testbar).
 * Bei dünnem Rinnsal leiser und kürzer hörbar, sprudelnd voller.
 */
export function getSecretGroveSpringAmbienceGain(
  distance: number,
  flow01: number,
): number {
  const flow = Math.min(1, Math.max(0, flow01));
  const range = 7.5 + flow * 4.5;
  const factor = getDistanceAttenuation(distance, 1.4, range).gain;
  return 0.0001 + factor * (0.016 + flow * 0.034);
}

// Audio generators state
let natureTimer: number | null = null;
let gustTimer: number | null = null;
// Hintergrundmusik: eigene Engine (src/audio/music) mit Stücken je
// Welt und Crossfades; hier an die Mixer-Kategorie 'music' gehängt.
let musicEngine: MusicEngine | null = null;
let visibilityHandlerInstalled = false;
let isAudioRunning = false;

// Noise generator nodes
let windSourceNode: AudioBufferSourceNode | null = null;
let windGainNode: GainNode | null = null;
let rainSourceNode: AudioBufferSourceNode | null = null;
let rainGainNode: GainNode | null = null;
let brookSourceNode: AudioBufferSourceNode | null = null;
let brookGainNode: GainNode | null = null;
let waterfallSourceNode: AudioBufferSourceNode | null = null;
let waterfallGainNode: GainNode | null = null;
// Welt-Soundprofil (worldSoundscape.ts): Blätter-Schicht, Filter- und
// Stereo-Pan-Referenzen, damit Wind/Regen/Wasser je Welt klingen und
// Wasser aus seiner tatsächlichen Richtung kommt.
let leafSourceNode: AudioBufferSourceNode | null = null;
let leafGainNode: GainNode | null = null;
let leafFilterNode: BiquadFilterNode | null = null;
let windFilterNode: BiquadFilterNode | null = null;
let rainFilterNode: BiquadFilterNode | null = null;
let brookPannerNode: StereoPannerNode | null = null;
let waterfallPannerNode: StereoPannerNode | null = null;
let brookFilterNode: BiquadFilterNode | null = null;
let waterfallFilterNode: BiquadFilterNode | null = null;

function smoothstepAudio(edge0: number, edge1: number, x: number): number {
  const t = THREE_CLAMP_AUDIO((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function computeSpatialWaterTargets(
  areaId: AreaId,
  x: number,
  z: number,
  y: number,
  isInsideHouse = false,
): {
  brook: number;
  waterfall: number;
  brookSource: { x: number; z: number };
  waterfallSource: { x: number; z: number };
  /** Luftabsorption: ferne Wasserquellen verlieren zuerst die Höhen. */
  brookFilterHz: number;
  waterfallFilterHz: number;
} {
  if (isInsideHouse) {
    return {
      brook: 0.0001,
      waterfall: 0.0001,
      brookSource: { x, z },
      waterfallSource: { x, z },
      brookFilterHz: 500,
      waterfallFilterHz: 500,
    };
  }

  if (areaId === 'whispering-brook') {
    const channel = getWhisperingBrookChannelMetrics(x, z);
    const streamDist = channel.distFromCenter;
    const streamNear = 1 - smoothstepAudio(1.2, 11.5, streamDist);
    const springProj = projectToWhisperingBrookSpring(x, z);
    const springNear =
      springProj.along > -2.0 && springProj.along < 10.6
        ? 1 - smoothstepAudio(1.2, 7.6, Math.abs(springProj.across))
        : 0;
    const brookFactor = Math.max(streamNear * 0.94, springNear * 0.72);

    const wfDist = Math.hypot(
      x - (WHISPERING_BROOK_WATERFALL_POOL.x + 0.7),
      (y - 0.85) * 0.7,
      z - (WHISPERING_BROOK_WATERFALL_POOL.z - 0.5),
    );
    const wfAttenuation = getDistanceAttenuation(wfDist, 2.6, 20.5);
    return {
      brook: 0.0001 + brookFactor * 0.036,
      waterfall: 0.0001 + wfAttenuation.gain * 0.085,
      // Bach-Plätschern wird mit Distanz dumpfer (Bandpass sinkt),
      // Wasserfall-Rauschen verliert die Höhen (Tiefpass sinkt).
      brookFilterHz: 420 + brookFactor * 560,
      waterfallFilterHz: Math.min(2400, Math.max(420, wfAttenuation.lowpassHz * 0.16)),
      brookSource: { x: channel.nearestX, z: channel.nearestZ },
      waterfallSource: {
        x: WHISPERING_BROOK_WATERFALL_POOL.x + 0.7,
        z: WHISPERING_BROOK_WATERFALL_POOL.z - 0.5,
      },
    };
  }

  if (areaId === 'secret-grove') {
    const springDist = Math.hypot(
      x - SECRET_GROVE_SPRING_CENTER.x,
      z - SECRET_GROVE_SPRING_CENTER.z,
    );
    return {
      // Flow-abhängig: dünnes Rinnsal vs. sprudelnde Quelle (Punkt 9).
      brook: getSecretGroveSpringAmbienceGain(springDist, secretGroveSpringFlow),
      waterfall: 0.0001,
      brookFilterHz: Math.min(
        1500,
        Math.max(420, getDistanceAttenuation(springDist, 1.4, 12).lowpassHz * 0.12),
      ),
      waterfallFilterHz: 500,
      brookSource: SECRET_GROVE_SPRING_CENTER,
      waterfallSource: SECRET_GROVE_SPRING_CENTER,
    };
  }

  if (areaId === 'first-meadow') {
    const pondDist = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
    const factor = getDistanceAttenuation(pondDist, 2.8, 10.5).gain;
    return {
      brook: 0.0001 + factor * 0.02,
      waterfall: 0.0001,
      brookFilterHz: 380 + factor * 420,
      waterfallFilterHz: 500,
      brookSource: POND_CENTER,
      waterfallSource: POND_CENTER,
    };
  }

  return {
    brook: 0.0001,
    waterfall: 0.0001,
    brookSource: { x, z },
    waterfallSource: { x, z },
    brookFilterHz: 500,
    waterfallFilterHz: 500,
  };
}

/**
 * Erste Nutzer-Geste abwarten (Capture-Phase, damit der Unlock vor
 * dem Click-Handler läuft, der ggf. den ersten Klang auslöst).
 * Erst dann wird der AudioContext erzeugt und gestartet – kein
 * Autoplay, keine blockierenden Fehler vor der Interaktion.
 */
function installAudioUnlockListener(): void {
  if (unlockListenerInstalled || typeof window === 'undefined') return;
  unlockListenerInstalled = true;
  const unlock = () => {
    window.removeEventListener('pointerdown', unlock, true);
    window.removeEventListener('keydown', unlock, true);
    window.removeEventListener('click', unlock, true);
    window.removeEventListener('touchend', unlock, true);
    audioUnlocked = true;
    const ctx = getAudioContext();
    if (ctx && isAudioRunning) {
      // Soundscape lief logisch schon (Timer), jetzt erst hörbar:
      // Dauerschichten starten und Pegel auf den aktuellen Stand.
      startContinuousNoiseLayers(ctx);
      updateNatureAmbiance();
      applyAcousticEnvironment();
      // Musik-Engine erst jetzt starten (Context existiert/läuft).
      syncMusicEngine();
    }
    for (const listener of unlockListeners) listener();
    unlockListeners.clear();
  };
  window.addEventListener('pointerdown', unlock, true);
  window.addEventListener('keydown', unlock, true);
  window.addEventListener('click', unlock, true);
  window.addEventListener('touchend', unlock, true);
}

/**
 * Für die Musik-Engine (Koordinator): wird aufgerufen, sobald der
 * AudioContext nach der ersten Geste existiert (sofort, wenn schon
 * entsperrt). Danach `getSharedAudioGraph()` verwenden.
 */
export function onAudioUnlocked(listener: () => void): () => void {
  if (audioUnlocked) {
    listener();
    return () => {};
  }
  unlockListeners.add(listener);
  installAudioUnlockListener();
  return () => unlockListeners.delete(listener);
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioUnlocked) {
    installAudioUnlockListener();
    return null;
  }
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctx();
    initAudioGraph(sharedAudioCtx);
  }
  if (
    sharedAudioCtx.state === 'suspended' &&
    !(typeof document !== 'undefined' && document.hidden)
  ) {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

/**
 * Geteilter Audio-Graph für weitere Engines (z. B. neue Musik):
 * genau ein AudioContext, Musik-Quellen verbinden in `musicInput`
 * (Mixer-Kategorie 'music'), nie direkt ans Ziel – sonst umgingen
 * sie Kategorie-/Master-Regelung und Raumakustik. `null`, solange
 * noch keine Nutzer-Geste den Context entsperrt hat.
 */
export function getSharedAudioGraph(): {
  ctx: AudioContext;
  musicInput: GainNode;
  mixer: typeof audioMixer;
} | null {
  const ctx = getAudioContext();
  const musicInput = audioMixer.getCategoryInput('music') as GainNode | null;
  if (!ctx || !musicInput) return null;
  return { ctx, musicInput, mixer: audioMixer };
}

/** Eingangs-Knoten einer Mixer-Kategorie (Fallback: Master/Ziel). */
function categoryDest(category: AudioCategoryId): AudioNode {
  const ctx = sharedAudioCtx as AudioContext;
  return (
    (audioMixer.getCategoryInput(category) as GainNode | null) ??
    (audioMixer.getMasterInput() as GainNode | null) ??
    ctx.destination
  );
}

/**
 * Zielknoten mit Stereo-Pan und Pegel-Skalierung für positionslose
 * Ereignisse (Tierrufe, Tropfen, Windspiel): zufällige Richtung und
 * Distanz-Anmutung statt immer mittig/gleich laut.
 */
function pannedDest(
  ctx: AudioContext,
  category: AudioCategoryId,
  pan: number,
  gainScale: number,
): AudioNode {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(Math.max(0.0001, gainScale), ctx.currentTime);
  if (typeof ctx.createStereoPanner === 'function') {
    const panner = ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.min(1, Math.max(-1, pan)), ctx.currentTime);
    gain.connect(panner);
    panner.connect(categoryDest(category));
  } else {
    gain.connect(categoryDest(category));
  }
  return gain;
}

export interface SpatialVoiceOptions {
  /** Stereo-Pan -1 (links) .. 1 (rechts). */
  pan?: number;
  /** Pegel-Skalierung der Stimme (Distanz-Anmutung), Standard 1. */
  gainScale?: number;
}

function voiceDest(
  ctx: AudioContext,
  category: AudioCategoryId,
  options?: SpatialVoiceOptions,
): AudioNode {
  if (!options || (options.pan === undefined && options.gainScale === undefined)) {
    return categoryDest(category);
  }
  return pannedDest(ctx, category, options.pan ?? 0, options.gainScale ?? 1);
}

/** One-Shot nur starten, wenn Kategorie hörbar und Stimme frei ist. */
function tryStartOneShot(category: AudioCategoryId, durationSec: number): boolean {
  if (!audioMixer.isCategoryAudible(category)) return false;
  return oneShotVoices.tryAcquire(durationSec);
}

function initAudioGraph(ctx: AudioContext): void {
  // Mixer besitzt Master- + Kategorie-Gains (Einstellungen sofort
  // wirksam, persistiert). Verdrahtung dahinter:
  //   music → Duck → Herbal-Filter → Cottage → Raumfilter → Master
  //   ambience/water → Cottage (Außenwelt, im Haus gedämpft)
  //   animals/interactions/footsteps/effects → Raumfilter
  //     (im Raum, mit Hall, aber nicht durch die Hauswand gedämpft)
  //   ui → Master (trocken und klar)
  //   Raumfilter → Master (Dry) und → Faltungshall → Master (Wet)
  const { masterInput, categoryInputs } = audioMixer.attach(ctx);
  const master = masterInput as GainNode;
  master.connect(ctx.destination);

  // Cozy Cottage lowpass filter for indoor muffling
  cottageFilterNode = ctx.createBiquadFilter();
  cottageFilterNode.type = 'lowpass';
  cottageFilterNode.frequency.setValueAtTime(22000, ctx.currentTime);
  cottageFilterNode.Q.setValueAtTime(0.7, ctx.currentTime);

  // Raumakustik: Dry über Raumfilter, Wet über Faltungshall.
  acousticFilterNode = ctx.createBiquadFilter();
  acousticFilterNode.type = 'lowpass';
  acousticFilterNode.frequency.setValueAtTime(18000, ctx.currentTime);
  acousticFilterNode.Q.setValueAtTime(0.5, ctx.currentTime);
  cottageFilterNode.connect(acousticFilterNode);
  acousticFilterNode.connect(master);
  reverbNode = ctx.createConvolver();
  reverbWetGain = ctx.createGain();
  reverbWetGain.gain.setValueAtTime(0.05, ctx.currentTime);
  acousticFilterNode.connect(reverbNode);
  reverbNode.connect(reverbWetGain);
  reverbWetGain.connect(master);
  lastImpulseKey = '';
  applyAcousticEnvironment();

  // Subtle warm dreamy filter during optional herbal relaxation state
  herbalFilterNode = ctx.createBiquadFilter();
  herbalFilterNode.type = 'lowpass';
  herbalFilterNode.frequency.setValueAtTime(22000, ctx.currentTime);
  herbalFilterNode.Q.setValueAtTime(1.1, ctx.currentTime);
  herbalFilterNode.connect(cottageFilterNode);

  musicDuckGain = ctx.createGain();
  musicDuckGain.gain.setValueAtTime(1, ctx.currentTime);
  (categoryInputs.music as GainNode).connect(musicDuckGain);
  musicDuckGain.connect(herbalFilterNode);
  (categoryInputs.ambience as GainNode).connect(cottageFilterNode);
  (categoryInputs.water as GainNode).connect(cottageFilterNode);
  (categoryInputs.animals as GainNode).connect(acousticFilterNode);
  (categoryInputs.interactions as GainNode).connect(acousticFilterNode);
  (categoryInputs.footsteps as GainNode).connect(acousticFilterNode);
  (categoryInputs.effects as GainNode).connect(acousticFilterNode);
  (categoryInputs.ui as GainNode).connect(master);

  // Neuer Context (z. B. nach 'closed'): alte Schicht-Knoten gehören
  // zum toten Context und müssen neu erzeugt werden – sonst blieben
  // Wind/Regen/Wasser für immer stumm. Puffer werden dabei genau
  // einmal neu erzeugt, nicht bei jedem Weltwechsel.
  windSourceNode = null;
  windGainNode = null;
  rainSourceNode = null;
  rainGainNode = null;
  brookSourceNode = null;
  brookGainNode = null;
  waterfallSourceNode = null;
  waterfallGainNode = null;
  leafSourceNode = null;
  leafGainNode = null;
  leafFilterNode = null;
  windFilterNode = null;
  rainFilterNode = null;
  brookPannerNode = null;
  waterfallPannerNode = null;
  brookFilterNode = null;
  waterfallFilterNode = null;
}

export function setHerbalAudioModulation(intensity: number): void {
  const clamped = THREE_CLAMP_AUDIO(intensity, 0, 1);
  herbalModulationIntensity = clamped;
  if (herbalFilterNode && sharedAudioCtx) {
    const now = sharedAudioCtx.currentTime;
    const cutoff = THREE_CLAMP_AUDIO(22000 - clamped * 20400, 1250, 22000);
    herbalFilterNode.frequency.setTargetAtTime(cutoff, now, 0.75);
    herbalFilterNode.Q.setTargetAtTime(0.75 + clamped * 1.4, now, 0.75);
  }
  // Musik zusätzlich leicht zurücknehmen (Traum-Dämpfung der Engine).
  if (musicEngine) syncMusicEngine();
}

function createImpulseResponse(
  ctx: AudioContext,
  durationSec: number,
): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(rate * durationSec));
  const buffer = ctx.createBuffer(2, length, rate);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < length; i++) {
      const decay = Math.pow(1 - i / length, 2.6);
      data[i] = (Math.random() * 2 - 1) * decay;
    }
  }
  return buffer;
}

/** Raumprofil (Gebiet/Haus/Unterwasser/Traum) auf Filter+ Hall anwenden. */
function applyAcousticEnvironment(): void {
  if (!sharedAudioCtx || !acousticFilterNode) return;
  const profile = getBlendedAcousticProfile(activeArea, {
    insideHouse: activeInsideHouse,
    underwaterImmersion: acousticUnderwater,
    dreamStrength: acousticDream,
  });
  const now = sharedAudioCtx.currentTime;
  acousticFilterNode.frequency.setTargetAtTime(profile.lowpassHz, now, 0.6);
  if (reverbWetGain) {
    reverbWetGain.gain.setTargetAtTime(profile.wetMix * 0.55, now, 0.6);
  }
  // Impulsantwort nur bei grober Profiländerung neu erzeugen.
  const impulseKey = `${profile.roomType}|${Math.round(profile.reverbTimeSec * 5)}`;
  if (reverbNode && impulseKey !== lastImpulseKey) {
    lastImpulseKey = impulseKey;
    try {
      reverbNode.buffer = createImpulseResponse(
        sharedAudioCtx,
        Math.min(3.2, Math.max(0.3, profile.reverbTimeSec)),
      );
    } catch {
      // Hall ist optional; Dry-Signal läuft unverändert weiter.
    }
  }
}

/**
 * Unterwasser-Eintauchung / Traumstärke (0..1) aus der Szene –
 * dämpft Höhen und erhöht den Hall weich (acousticSimulation).
 */
export function setAcousticModulation(
  underwaterImmersion: number,
  dreamStrength: number,
): void {
  const nextUnderwater = THREE_CLAMP_AUDIO(underwaterImmersion, 0, 1);
  const nextDream = THREE_CLAMP_AUDIO(dreamStrength, 0, 1);
  if (
    Math.abs(nextUnderwater - acousticUnderwater) < 0.02 &&
    Math.abs(nextDream - acousticDream) < 0.02
  ) {
    return;
  }
  acousticUnderwater = nextUnderwater;
  acousticDream = nextDream;
  applyAcousticEnvironment();
}

/**
 * Legacy-Toggles (Gartenbuch alt / andere Aufrufer) auf den Mixer
 * abgebildet: Musik = Kategorie 'music', Natur = die früheren
 * Natur-Bus-Kategorien. Die Lautstärke bleibt beim Stummschalten
 * erhalten; feinere Regelung macht das Audio-Menü.
 */
const NATURE_CATEGORIES: readonly AudioCategoryId[] = [
  'ambience',
  'water',
  'animals',
  'footsteps',
];

export function isAmbientMusicEnabled(): boolean {
  return !audioMixer.isMuted('music');
}

export function setAmbientMusicEnabled(enabled: boolean): void {
  audioMixer.setMuted('music', !enabled);
  if (enabled) {
    syncMusicEngine();
  } else {
    musicEngine?.stop(1.2);
  }
}

export function isAmbientNatureEnabled(): boolean {
  return !NATURE_CATEGORIES.every((category) => audioMixer.isMuted(category));
}

export function setAmbientNatureEnabled(enabled: boolean): void {
  for (const category of NATURE_CATEGORIES) {
    audioMixer.setMuted(category, !enabled);
  }
}

/**
 * Musik-Engine mit aktuellem Gebiet/Wetter/Zeit abgleichen:
 * Start bzw. Weltwechsel-Crossfade, Nacht/Wetter/Innen dämpfen
 * dynamisch über setAmbienceScale. Die Engine startet nie von
 * selbst (kein Autoplay vor der ersten Interaktion); bei
 * suspendiertem Context merkt sie die Welt nur vor.
 */
function syncMusicEngine(): void {
  if (!sharedAudioCtx) return;
  if (audioMixer.isMuted('music')) {
    musicEngine?.stop(1.2);
    return;
  }
  musicEngine = getSharedMusicEngine(sharedAudioCtx, categoryDest('music'));
  const mix = resolveSoundscapeMix(
    activeArea,
    activeWeather,
    activeTimeOfDay,
    activeInsideHouse,
  );
  musicEngine.setAmbienceScale(
    mix.musicGainScale * (1 - herbalModulationIntensity * 0.18),
  );
  if (musicEngine.isPlaying()) {
    // No-op bei gleicher Welt, sonst Crossfade statt Abriss.
    musicEngine.crossfadeTo(activeArea);
  } else {
    musicEngine.start(activeArea);
  }
}

function scheduleTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  gainPeak: number,
  type: OscillatorType,
  destination?: AudioNode,
): void {
  const start = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);

  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.035);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

  osc.connect(gain);
  gain.connect(destination ?? categoryDest('ui'));

  osc.start(start);
  osc.stop(start + durationSec + 0.04);
}

/* =========================================================================
   2. PROCEDURAL CONTINUOUS NATURE AMBIANCE (Wind, Rain, Water, Birds, Crickets)
   ========================================================================= */

function createNoiseBuffer(ctx: AudioContext, duration = 3.0): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const bufferSize = Math.floor(sampleRate * duration);
  const buffer = ctx.createBuffer(1, bufferSize, sampleRate);
  const data = buffer.getChannelData(0);
  let b0 = 0, b1 = 0, b2 = 0;
  for (let i = 0; i < bufferSize; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    data[i] = (b0 + b1 + b2) * 0.085;
  }
  return buffer;
}

function startContinuousNoiseLayers(ctx: AudioContext): void {
  // Schichten entstehen genau einmal je Context und laufen über
  // Weltwechsel hinweg weiter (nur Pegel/Filter wandern) – kein
  // erneutes Erzeugen/Dekodieren, keine doppelten Instanzen.
  if (!audioMixer.getMasterInput()) return;
  const now = ctx.currentTime;

  // 1. Wind bed
  if (!windSourceNode) {
    const windBuffer = createNoiseBuffer(ctx, 4.0);
    windSourceNode = ctx.createBufferSource();
    windSourceNode.buffer = windBuffer;
    windSourceNode.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilterNode = windFilter;
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(320, now);
    windFilter.Q.setValueAtTime(1.1, now);

    windGainNode = ctx.createGain();
    windGainNode.gain.setValueAtTime(0.015, now);

    windSourceNode.connect(windFilter);
    windFilter.connect(windGainNode);
    windGainNode.connect(categoryDest('ambience'));
    windSourceNode.start(now);
  }

  // 2. Rain bed
  if (!rainSourceNode) {
    const rainBuffer = createNoiseBuffer(ctx, 3.5);
    rainSourceNode = ctx.createBufferSource();
    rainSourceNode.buffer = rainBuffer;
    rainSourceNode.loop = true;

    const rainFilter = ctx.createBiquadFilter();
    rainFilterNode = rainFilter;
    rainFilter.type = 'lowpass';
    rainFilter.frequency.setValueAtTime(2200, now);

    rainGainNode = ctx.createGain();
    rainGainNode.gain.setValueAtTime(0.0001, now);

    rainSourceNode.connect(rainFilter);
    rainFilter.connect(rainGainNode);
    rainGainNode.connect(categoryDest('ambience'));
    rainSourceNode.start(now);
  }

  // 3. Flowing brook babble bed (spatialized per position)
  if (!brookSourceNode) {
    const brookBuffer = createNoiseBuffer(ctx, 3.8);
    brookSourceNode = ctx.createBufferSource();
    brookSourceNode.buffer = brookBuffer;
    brookSourceNode.loop = true;

    const brookFilter = ctx.createBiquadFilter();
    brookFilterNode = brookFilter;
    brookFilter.type = 'bandpass';
    brookFilter.frequency.setValueAtTime(840, now);
    brookFilter.Q.setValueAtTime(0.68, now);

    brookGainNode = ctx.createGain();
    brookGainNode.gain.setValueAtTime(0.0001, now);

    brookPannerNode = ctx.createStereoPanner();
    brookSourceNode.connect(brookFilter);
    brookFilter.connect(brookGainNode);
    brookGainNode.connect(brookPannerNode);
    brookPannerNode.connect(categoryDest('water'));
    brookSourceNode.start(now);
  }

  // 4. Waterfall cascade rush bed (spatialized near waterfall & upper lip)
  if (!waterfallSourceNode) {
    const wfBuffer = createNoiseBuffer(ctx, 4.2);
    waterfallSourceNode = ctx.createBufferSource();
    waterfallSourceNode.buffer = wfBuffer;
    waterfallSourceNode.loop = true;

    const wfFilter = ctx.createBiquadFilter();
    waterfallFilterNode = wfFilter;
    wfFilter.type = 'lowpass';
    wfFilter.frequency.setValueAtTime(920, now);

    waterfallGainNode = ctx.createGain();
    waterfallGainNode.gain.setValueAtTime(0.0001, now);

    waterfallPannerNode = ctx.createStereoPanner();
    waterfallSourceNode.connect(wfFilter);
    wfFilter.connect(waterfallGainNode);
    waterfallGainNode.connect(waterfallPannerNode);
    waterfallPannerNode.connect(categoryDest('water'));
    waterfallSourceNode.start(now);
  }

  // 5. Blätter-/Vegetationsrascheln: eigene Schicht über dem Wind,
  // deren Gewinn/Filter je Welt und Böe wandert (updateNatureAmbiance).
  // Längster Loop (7,3 s, teilerfremd zu den anderen) gegen Monotonie.
  if (!leafSourceNode) {
    const leafBuffer = createNoiseBuffer(ctx, 7.3);
    leafSourceNode = ctx.createBufferSource();
    leafSourceNode.buffer = leafBuffer;
    leafSourceNode.loop = true;
    leafFilterNode = ctx.createBiquadFilter();
    leafFilterNode.type = 'bandpass';
    leafFilterNode.frequency.setValueAtTime(2200, now);
    leafFilterNode.Q.setValueAtTime(0.55, now);
    leafGainNode = ctx.createGain();
    leafGainNode.gain.setValueAtTime(0.0001, now);
    leafSourceNode.connect(leafFilterNode);
    leafFilterNode.connect(leafGainNode);
    leafGainNode.connect(categoryDest('ambience'));
    leafSourceNode.start(now);
  }
}

function updateNatureAmbiance(): void {
  if (!sharedAudioCtx || sharedAudioCtx.state !== 'running') return;
  const now = sharedAudioCtx.currentTime;
  const mix = resolveSoundscapeMix(
    activeArea,
    activeWeather,
    activeTimeOfDay,
    activeInsideHouse,
  );
  // Böen modulieren Wind + Blätter langsam und gegenläufig leicht
  // versetzt, damit keine der Schichten als Loop auffällt.
  const gust = gustFactor(now, activeArea.length * 0.7);
  const leafGust = gustFactor(now, activeArea.length * 0.7 + 2.1);

  if (windGainNode) {
    windGainNode.gain.setTargetAtTime(
      Math.max(0.0001, mix.windGain * gust),
      now,
      0.9,
    );
  }
  if (windFilterNode) {
    windFilterNode.frequency.setTargetAtTime(
      mix.windFilterHz * (0.85 + gust * 0.3),
      now,
      0.9,
    );
  }
  if (leafGainNode) {
    leafGainNode.gain.setTargetAtTime(
      Math.max(0.0001, mix.leafGain * leafGust),
      now,
      0.7,
    );
  }
  if (leafFilterNode) {
    leafFilterNode.frequency.setTargetAtTime(mix.leafFilterHz, now, 0.9);
  }
  if (rainGainNode) {
    // Regen schwillt mit den Böen leicht an/ab statt als
    // gleichförmiges Rauschband zu stehen.
    rainGainNode.gain.setTargetAtTime(
      Math.max(0.0001, mix.rainGain * (0.82 + gust * 0.28)),
      now,
      0.7,
    );
  }
  if (rainFilterNode) {
    rainFilterNode.frequency.setTargetAtTime(mix.rainFilterHz, now, 0.7);
  }
  if (cottageFilterNode) {
    const cutoff = activeInsideHouse ? 650 : 22000;
    cottageFilterNode.frequency.setTargetAtTime(cutoff, now, 0.45);
  }
}

/**
 * Nächstes Natur-Detail mit variablem Abstand (1,8–4,6 s) statt
 * festem 3,2-s-Raster: Ereignisse wirken nicht metronomisch.
 */
function scheduleNatureDetails(): void {
  if (typeof window === 'undefined' || !isAudioRunning) return;
  natureTimer = window.setTimeout(
    () => {
      playOccasionalNatureDetails();
      scheduleNatureDetails();
    },
    1800 + Math.random() * 2800,
  );
}

function playOccasionalNatureDetails(): void {
  if (!isAudioRunning) return;
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running') return;
  const profile = getWorldSoundscapeProfile(activeArea);
  const mix = resolveSoundscapeMix(
    activeArea,
    activeWeather,
    activeTimeOfDay,
    activeInsideHouse,
  );
  // Kleine zufällige Ereignisse je Welt/Zeit/Wetter (Raten aus dem
  // Profil) statt fester Gebietslisten – gegen Monotonie, aber nie
  // so dicht, dass es nach Soundboard klingt: höchstens ein
  // Tiergeräusch pro Tick, Wasser/Klangspiel dürfen leise dazu.
  // Positionslose Rufe bekommen zufällige Richtung und Pegel
  // (Distanz-Anmutung); im Haus klingen Außentiere zusätzlich
  // gedämpft, weil sie durch die Wand kommen.
  const animalVoice = (): SpatialVoiceOptions => ({
    pan: (Math.random() * 2 - 1) * 0.65,
    gainScale:
      (0.55 + Math.random() * 0.6) * (activeInsideHouse ? 0.35 : 1),
  });
  const roll = Math.random();
  if (roll < mix.birdRate) {
    const species =
      profile.ambience.birdSpecies[
        Math.floor(Math.random() * profile.ambience.birdSpecies.length)
      ];
    const voice = animalVoice();
    playBirdChirpSound(species, voice);
    // Manchmal antwortet ein zweiter Vogel aus der Gegenrichtung,
    // leiser und etwas später – Dialog statt Einzelruf-Schleife.
    if (Math.random() < 0.28) {
      const answerSpecies =
        profile.ambience.birdSpecies[
          Math.floor(Math.random() * profile.ambience.birdSpecies.length)
        ];
      window.setTimeout(
        () =>
          playBirdChirpSound(answerSpecies, {
            pan: -(voice.pan ?? 0) * (0.5 + Math.random() * 0.5),
            gainScale: (voice.gainScale ?? 1) * 0.55,
          }),
        650 + Math.random() * 900,
      );
    }
  } else if (roll < mix.birdRate + mix.owlRate) {
    playOwlHootSound(animalVoice());
  } else if (roll < mix.birdRate + mix.owlRate + mix.frogRate) {
    playFrogCroakSound(animalVoice());
  } else if (
    roll <
    mix.birdRate + mix.owlRate + mix.frogRate + mix.cricketRate
  ) {
    playCricketChirpSound(animalVoice());
    if (Math.random() < 0.4) {
      const voice = animalVoice();
      window.setTimeout(
        () => playCricketChirpSound(voice),
        260 + Math.random() * 300,
      );
    }
  }

  if (Math.random() < mix.dropletRate && tryStartOneShot('water', 0.3)) {
    const dropFreq = 720 + Math.random() * 620;
    const dest = pannedDest(
      ctx,
      'water',
      (Math.random() * 2 - 1) * 0.5,
      0.6 + Math.random() * 0.6,
    );
    scheduleTone(ctx, dropFreq, 0, 0.06, 0.016, 'sine', dest);
    if (Math.random() < 0.4) {
      scheduleTone(ctx, dropFreq * 1.25, 0.08, 0.05, 0.011, 'sine', dest);
    }
  }
  if (Math.random() < mix.chimeRate) {
    playWindChimeSound({
      pan: (Math.random() * 2 - 1) * 0.45,
      gainScale: 0.5 + Math.random() * 0.5,
    });
  }
  if (Math.random() < mix.creakRate && tryStartOneShot('ambience', 0.6)) {
    // Holzknarren (Baumhaus/Stege/Haus): tiefer, langsamer Glide.
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const base = 82 + Math.random() * 40;
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.linearRampToValueAtTime(base * 1.18, now + 0.22);
    osc.frequency.linearRampToValueAtTime(base * 0.94, now + 0.45);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.012, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.5);
    osc.connect(filter);
    filter.connect(gain);
    gain.connect(categoryDest('ambience'));
    osc.start(now);
    osc.stop(now + 0.55);
  }
}

export function updateAmbientSoundscape(params: {
  areaId: AreaId;
  weatherMode: EffectiveWeatherMode;
  timeOfDay: EffectiveTimeOfDay;
  isInsideHouse?: boolean;
}): void {
  activeArea = params.areaId;
  activeWeather = params.weatherMode;
  activeTimeOfDay = params.timeOfDay;
  activeInsideHouse = Boolean(params.isInsideHouse);

  const ctx = getAudioContext();
  if (ctx && ctx.state === 'running') {
    startContinuousNoiseLayers(ctx);
    updateNatureAmbiance();
    applyAcousticEnvironment();
    // Nach stopAllAmbientSoundscapes Ducking wieder öffnen.
    if (musicDuckGain && isAudioRunning) {
      musicDuckGain.gain.setTargetAtTime(1, ctx.currentTime, 0.6);
    }
  }
  // Musik: Start/Crossfade/Dynamik über die Musik-Engine (hängt an
  // der Mixer-Kategorie 'music'). Auch bei suspendiertem Context
  // aufrufen – sie merkt die Welt vor und startet erst nach Geste.
  syncMusicEngine();

  if (!isAudioRunning) {
    isAudioRunning = true;
    if (natureTimer === null && typeof window !== 'undefined') {
      scheduleNatureDetails();
    }
    if (gustTimer === null && typeof window !== 'undefined') {
      // Böen/Blätter langsam nachführen (kein Frame-Pfad).
      gustTimer = window.setInterval(updateNatureAmbiance, 1100);
    }
    installVisibilityAudioPause();
  }
}

/**
 * Audio pausiert, wenn der Tab/die App im Hintergrund ist (Akku,
 * keine Ambience aus der Hosentasche) und läuft beim Zurückkehren
 * weiter, wenn sie vorher lief.
 */
function installVisibilityAudioPause(): void {
  if (visibilityHandlerInstalled || typeof document === 'undefined') return;
  visibilityHandlerInstalled = true;
  document.addEventListener('visibilitychange', () => {
    if (!sharedAudioCtx) return;
    if (document.hidden) {
      void sharedAudioCtx.suspend().catch(() => {});
    } else if (isAudioRunning) {
      void sharedAudioCtx.resume().catch(() => {});
    }
  });
}

export function updateSpatialWaterAudio(
  areaId: AreaId,
  x: number,
  z: number,
  y: number,
  isInsideHouse = false,
  listenerYaw = Math.PI,
): void {
  if (!sharedAudioCtx || sharedAudioCtx.state !== 'running' || !isAudioRunning) {
    return;
  }
  startContinuousNoiseLayers(sharedAudioCtx);
  const now = sharedAudioCtx.currentTime;
  const {
    brook,
    waterfall,
    brookSource,
    waterfallSource,
    brookFilterHz,
    waterfallFilterHz,
  } = computeSpatialWaterTargets(
    areaId,
    x,
    z,
    y,
    isInsideHouse,
  );
  if (brookGainNode) {
    brookGainNode.gain.setTargetAtTime(brook, now, 0.25);
  }
  if (waterfallGainNode) {
    waterfallGainNode.gain.setTargetAtTime(waterfall, now, 0.25);
  }
  if (brookFilterNode) {
    brookFilterNode.frequency.setTargetAtTime(brookFilterHz, now, 0.3);
  }
  if (waterfallFilterNode) {
    waterfallFilterNode.frequency.setTargetAtTime(waterfallFilterHz, now, 0.3);
  }
  // Richtung aus der tatsächlichen Quellenposition relativ zur
  // Blickrichtung (Teich/Quelle/Bachlinie/Wasserfallbecken).
  if (brookPannerNode) {
    brookPannerNode.pan.setTargetAtTime(
      relativeStereoPan(x, z, listenerYaw, brookSource.x, brookSource.z),
      now,
      0.25,
    );
  }
  if (waterfallPannerNode) {
    waterfallPannerNode.pan.setTargetAtTime(
      relativeStereoPan(
        x,
        z,
        listenerYaw,
        waterfallSource.x,
        waterfallSource.z,
      ),
      now,
      0.25,
    );
  }
}

export function stopAllAmbientSoundscapes(): void {
  isAudioRunning = false;
  musicEngine?.stop(1.6);
  if (gustTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(gustTimer);
    gustTimer = null;
  }
  if (natureTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(natureTimer);
    natureTimer = null;
  }
  if (sharedAudioCtx) {
    const now = sharedAudioCtx.currentTime;
    if (musicDuckGain) musicDuckGain.gain.setTargetAtTime(0.0001, now, 0.35);
    if (windGainNode) windGainNode.gain.setTargetAtTime(0.0001, now, 0.35);
    if (rainGainNode) rainGainNode.gain.setTargetAtTime(0.0001, now, 0.35);
    if (brookGainNode) brookGainNode.gain.setTargetAtTime(0.0001, now, 0.35);
    if (waterfallGainNode) waterfallGainNode.gain.setTargetAtTime(0.0001, now, 0.35);
    if (leafGainNode) leafGainNode.gain.setTargetAtTime(0.0001, now, 0.35);
  }
}

/* Backwards compatibility with StarGardenAtmosphere */
export function startStarGardenMusic(): void {
  updateAmbientSoundscape({
    areaId: 'star-garden',
    weatherMode: activeWeather,
    timeOfDay: activeTimeOfDay,
    isInsideHouse: activeInsideHouse,
  });
}

/* =========================================================================
   2. TIERGERÄUSCHE (Pet Companion & Wildlife Synthesizers)
   ========================================================================= */

export function playPetSound(
  type: CompanionPetType,
  mode: 'pet' | 'play' | 'call' = 'pet',
): void {
  try {
    if (!tryStartOneShot('animals', 0.8)) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    switch (type) {
      case 'rabbit': {
        // Cute double nose snuffle & soft hop rustle
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(680, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.045, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
        osc.connect(gain);
        gain.connect(categoryDest('animals'));
        osc.start(now);
        osc.stop(now + 0.12);

        if (mode === 'play') {
          // Playful secondary bounce chirp
          const osc2 = ctx.createOscillator();
          const gain2 = ctx.createGain();
          osc2.type = 'triangle';
          osc2.frequency.setValueAtTime(840, now + 0.11);
          osc2.frequency.exponentialRampToValueAtTime(540, now + 0.18);
          gain2.gain.setValueAtTime(0.0001, now + 0.11);
          gain2.gain.linearRampToValueAtTime(0.035, now + 0.13);
          gain2.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
          osc2.connect(gain2);
          gain2.connect(categoryDest('animals'));
          osc2.start(now + 0.11);
          osc2.stop(now + 0.22);
        }
        break;
      }

      case 'cat': {
        // 1. Cozy warm purr (low modulated rumble)
        const purrOsc = ctx.createOscillator();
        const purrGain = ctx.createGain();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();

        purrOsc.type = 'triangle';
        purrOsc.frequency.setValueAtTime(88, now);

        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(26, now); // 26Hz purr vibration
        lfoGain.gain.setValueAtTime(32, now);
        lfo.connect(purrOsc.frequency);

        purrGain.gain.setValueAtTime(0.0001, now);
        purrGain.gain.linearRampToValueAtTime(0.065, now + 0.12);
        purrGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);

        purrOsc.connect(purrGain);
        purrGain.connect(categoryDest('animals'));
        lfo.start(now);
        purrOsc.start(now);
        lfo.stop(now + 0.75);
        purrOsc.stop(now + 0.75);

        // 2. Sweet soft kitten meow on play or call
        if (mode === 'play' || mode === 'call') {
          const meowOsc = ctx.createOscillator();
          const meowGain = ctx.createGain();
          meowOsc.type = 'sine';
          meowOsc.frequency.setValueAtTime(520, now + 0.08);
          meowOsc.frequency.exponentialRampToValueAtTime(740, now + 0.25);
          meowOsc.frequency.exponentialRampToValueAtTime(620, now + 0.42);

          meowGain.gain.setValueAtTime(0.0001, now + 0.08);
          meowGain.gain.linearRampToValueAtTime(0.038, now + 0.18);
          meowGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.45);

          meowOsc.connect(meowGain);
          meowGain.connect(categoryDest('animals'));
          meowOsc.start(now + 0.08);
          meowOsc.stop(now + 0.48);
        }
        break;
      }

      case 'dog': {
        // Friendly soft woof & happy formant
        const woofOsc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const woofGain = ctx.createGain();

        woofOsc.type = 'triangle';
        woofOsc.frequency.setValueAtTime(260, now);
        woofOsc.frequency.exponentialRampToValueAtTime(170, now + 0.14);

        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(460, now);
        filter.Q.setValueAtTime(2.2, now);

        woofGain.gain.setValueAtTime(0.0001, now);
        woofGain.gain.linearRampToValueAtTime(0.08, now + 0.025);
        woofGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);

        woofOsc.connect(filter);
        filter.connect(woofGain);
        woofGain.connect(categoryDest('animals'));
        woofOsc.start(now);
        woofOsc.stop(now + 0.2);

        if (mode === 'play') {
          // Cheerful second little woof
          const w2 = ctx.createOscillator();
          const f2 = ctx.createBiquadFilter();
          const g2 = ctx.createGain();
          w2.type = 'triangle';
          w2.frequency.setValueAtTime(310, now + 0.18);
          w2.frequency.exponentialRampToValueAtTime(190, now + 0.32);
          f2.type = 'bandpass';
          f2.frequency.setValueAtTime(510, now + 0.18);
          g2.gain.setValueAtTime(0.0001, now + 0.18);
          g2.gain.linearRampToValueAtTime(0.07, now + 0.21);
          g2.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);

          w2.connect(f2);
          f2.connect(g2);
          g2.connect(categoryDest('animals'));
          w2.start(now + 0.18);
          w2.stop(now + 0.38);
        }
        break;
      }

      case 'hedgehog': {
        // Cute inquisitive snuffle & tiny leaf rustle
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(940, now);
        osc.frequency.exponentialRampToValueAtTime(1260, now + 0.05);
        osc.frequency.exponentialRampToValueAtTime(780, now + 0.11);

        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.linearRampToValueAtTime(0.038, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

        osc.connect(gain);
        gain.connect(categoryDest('animals'));
        osc.start(now);
        osc.stop(now + 0.14);
        break;
      }

      case 'duck': {
        // Cheerful double quack (formant bandpass)
        [0, 0.15].forEach((offset) => {
          const start = now + offset;
          const osc = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const gain = ctx.createGain();

          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(280, start);
          osc.frequency.exponentialRampToValueAtTime(210, start + 0.1);

          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(680, start);
          filter.Q.setValueAtTime(3.5, start);

          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.linearRampToValueAtTime(0.045, start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.12);

          osc.connect(filter);
          filter.connect(gain);
          gain.connect(categoryDest('animals'));
          osc.start(start);
          osc.stop(start + 0.14);
        });
        break;
      }
    }
  } catch {
    // Non-blocking if audio gesture unprimed
  }
}

export function playFrogCroakSound(options?: SpatialVoiceOptions): void {
  try {
    if (!tryStartOneShot('animals', 0.35)) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dest = voiceDest(ctx, 'animals', options);
    // Jeder Frosch klingt etwas anders (Größe/Distanz).
    const pitch = 0.85 + Math.random() * 0.35;
    [0, 0.12].forEach((offset) => {
      const start = now + offset;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(120 * pitch, start);
      osc.frequency.exponentialRampToValueAtTime(84 * pitch, start + 0.09);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(280 * pitch, start);
      filter.Q.setValueAtTime(3.2, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.035, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.1);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.start(start);
      osc.stop(start + 0.12);
    });
  } catch {
    // Non-blocking
  }
}

/** Eulenruf: zwei weiche, tiefe Töne („hu-huu“). */
export function playOwlHootSound(options?: SpatialVoiceOptions): void {
  try {
    if (!tryStartOneShot('animals', 0.9)) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const dest = voiceDest(ctx, 'animals', options);
    const pitch = 0.92 + Math.random() * 0.16;
    scheduleTone(ctx, 392 * pitch, 0, 0.28, 0.028, 'sine', dest);
    scheduleTone(ctx, 330 * pitch, 0.38, 0.42, 0.032, 'sine', dest);
  } catch {
    // Non-blocking
  }
}

function playCricketChirpSound(options?: SpatialVoiceOptions): void {
  try {
    if (!tryStartOneShot('animals', 0.3)) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const dest = voiceDest(ctx, 'animals', options);
    // Tonhöhe und Pulszahl variieren je Grille.
    const freq = 4200 + Math.random() * 900;
    const pulses = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < pulses; i++) {
      scheduleTone(ctx, freq, i * 0.05, 0.035, 0.018, 'sine', dest);
    }
  } catch {
    // Non-blocking
  }
}

export type BirdVoiceSpecies =
  | 'robin'
  | 'blue-tit'
  | 'goldfinch'
  | 'wren'
  | 'swallow';

export function playBirdChirpSound(
  species?: BirdVoiceSpecies,
  options?: SpatialVoiceOptions,
): void {
  try {
    if (!tryStartOneShot('animals', 0.6)) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dest = voiceDest(ctx, 'animals', options);

    const chosen: BirdVoiceSpecies =
      species ??
      (['robin', 'blue-tit', 'goldfinch', 'wren', 'swallow'][
        Math.floor(Math.random() * 5)
      ] as BirdVoiceSpecies);

    const pitchJitter = 0.94 + Math.random() * 0.12;

    if (chosen === 'blue-tit') {
      // High cheerful tee-tee-tsee trill
      const notes = [
        { offset: 0, freq: 3150, peak: 3420, dur: 0.085, gain: 0.026 },
        { offset: 0.11, freq: 3250, peak: 3560, dur: 0.085, gain: 0.028 },
        { offset: 0.24, freq: 2780, peak: 3720, dur: 0.16, gain: 0.032 },
      ];
      notes.forEach((n) => {
        const start = now + n.offset;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq * pitchJitter, start);
        osc.frequency.exponentialRampToValueAtTime(n.peak * pitchJitter, start + n.dur * 0.65);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(n.gain, start + 0.014);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(start);
        osc.stop(start + n.dur + 0.02);
      });
      return;
    }

    if (chosen === 'goldfinch') {
      // Bubbly tinkling triple-chirp
      const freqs = [2420, 2940, 2650, 3220];
      freqs.forEach((f, idx) => {
        const start = now + idx * 0.075;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f * pitchJitter, start);
        osc.frequency.exponentialRampToValueAtTime(f * 1.24 * pitchJitter, start + 0.04);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.026, start + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.068);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(start);
        osc.stop(start + 0.08);
      });
      return;
    }

    if (chosen === 'wren') {
      // Brisk bright staccato chatter
      const offsets = [0, 0.065, 0.13, 0.21];
      offsets.forEach((off, idx) => {
        const start = now + off;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const base = (2300 + idx * 210) * pitchJitter;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(base, start);
        osc.frequency.exponentialRampToValueAtTime(base * 0.82, start + 0.05);
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.028, start + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.055);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(start);
        osc.stop(start + 0.07);
      });
      return;
    }

    if (chosen === 'swallow') {
      // Airy soaring twit-chirp
      const start = now;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(2150 * pitchJitter, start);
      osc.frequency.exponentialRampToValueAtTime(3100 * pitchJitter, start + 0.07);
      osc.frequency.exponentialRampToValueAtTime(2380 * pitchJitter, start + 0.18);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.03, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(start);
      osc.stop(start + 0.22);
      return;
    }

    // Default 'robin': warm fluted meadow warble
    const chirps = [0, 0.15, 0.36];
    chirps.forEach((offset, idx) => {
      const start = now + offset;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const baseFreq = (idx === 1 ? 2140 : idx === 2 ? 2420 : 1820) * pitchJitter;
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq, start);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.32, start + 0.05);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.06, start + 0.12);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.032, start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.13);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(start);
      osc.stop(start + 0.14);
    });
  } catch {
    // Non-blocking
  }
}

export function playBirdWingFlapSound(intensity = 1): void {
  try {
    if (!tryStartOneShot('animals', 0.4)) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dest = categoryDest('animals');

    const duration = 0.36;
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < length; i++) {
      const tNorm = i / length;
      // 3 rapid feathered wingbeats decaying cleanly
      const beatPulse = Math.pow(Math.abs(Math.sin(tNorm * Math.PI * 3.2)), 1.6);
      const decay = 1 - tNorm * 0.78;
      const white = Math.random() * 2 - 1;
      last = last * 0.62 + white * 0.38;
      data[i] = last * beatPulse * decay * 0.45;
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(920 + Math.random() * 280, now);
    filter.Q.setValueAtTime(1.4, now);

    const gain = ctx.createGain();
    const peak = THREE_CLAMP_AUDIO(0.045 * intensity, 0.015, 0.085);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    source.start(now);
    source.stop(now + duration + 0.02);
  } catch {
    // Non-blocking
  }
}

function THREE_CLAMP_AUDIO(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function playWindChimeSound(options?: SpatialVoiceOptions): void {
  try {
    if (!tryStartOneShot('ambience', 1.8)) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const dest = voiceDest(ctx, 'ambience', options);
    const notes = [783.99, 987.77, 1174.66, 1318.51, 1567.98];
    notes.forEach((freq, idx) => {
      scheduleTone(ctx, freq, idx * 0.095, 1.35, 0.036, 'sine', dest);
    });
  } catch {
    // Non-blocking
  }
}

export function playThunderRumble(volume = 0.65): void {
  try {
    if (!tryStartOneShot('ambience', 2.5)) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const sampleRate = ctx.sampleRate;
    const duration = 2.4;
    const bufferSize = Math.floor(sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufferSize, sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0.0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      lastOut = (lastOut + 0.022 * white) / 1.022;
      data[i] = lastOut * 3.8;
    }

    const noiseSource = ctx.createBufferSource();
    noiseSource.buffer = buffer;

    const biquad = ctx.createBiquadFilter();
    biquad.type = 'lowpass';
    biquad.frequency.setValueAtTime(140, now);
    biquad.frequency.exponentialRampToValueAtTime(65, now + duration);

    const gainNode = ctx.createGain();
    gainNode.gain.setValueAtTime(0.001, now);
    gainNode.gain.linearRampToValueAtTime(0.38 * volume, now + 0.12);
    gainNode.gain.linearRampToValueAtTime(0.24 * volume, now + 0.65);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    noiseSource.connect(biquad);
    biquad.connect(gainNode);
    gainNode.connect(categoryDest('ambience'));
    noiseSource.start(now);
    noiseSource.stop(now + duration + 0.05);

    // Deep harmonic sub-bass rumble
    const subOsc1 = ctx.createOscillator();
    const subOsc2 = ctx.createOscillator();
    const subGain = ctx.createGain();

    subOsc1.type = 'sine';
    subOsc1.frequency.setValueAtTime(44, now);
    subOsc1.frequency.exponentialRampToValueAtTime(30, now + duration);

    subOsc2.type = 'triangle';
    subOsc2.frequency.setValueAtTime(56, now);
    subOsc2.frequency.exponentialRampToValueAtTime(36, now + duration);

    subGain.gain.setValueAtTime(0.001, now);
    subGain.gain.linearRampToValueAtTime(0.3 * volume, now + 0.08);
    subGain.gain.exponentialRampToValueAtTime(0.0001, now + duration * 0.85);

    subOsc1.connect(subGain);
    subOsc2.connect(subGain);
    subGain.connect(categoryDest('ambience'));

    subOsc1.start(now);
    subOsc2.start(now);
    subOsc1.stop(now + duration);
    subOsc2.stop(now + duration);
  } catch {
    // Non-blocking
  }
}

export function playGentleSurpriseSound(soundId?: GentleSoundId): void {
  if (!soundId || soundId === 'none') return;
  if (!tryStartOneShot('ui', 1.4)) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (soundId === 'chime-soft') {
      const notes = [392.0, 493.88, 587.33, 783.99];
      notes.forEach((f, idx) => {
        scheduleTone(ctx, f, idx * 0.14, 0.9, 0.055, 'sine', categoryDest('ui'));
      });
      return;
    }

    if (soundId === 'harp-warm') {
      const notes = [349.23, 440.0, 523.25, 659.25, 783.99];
      notes.forEach((f, idx) => {
        scheduleTone(ctx, f, idx * 0.11, 1.05, 0.05, 'triangle', categoryDest('ui'));
      });
      return;
    }

    if (soundId === 'wind-bell') {
      const notes = [587.33, 880.0, 1174.66];
      notes.forEach((f, idx) => {
        scheduleTone(ctx, f, idx * 0.18, 1.2, 0.04, 'sine', categoryDest('ui'));
      });
    }
  } catch {
    // Non-blocking
  }
}

export function playWoodenLatchSound(opening = true): void {
  try {
    if (!tryStartOneShot('interactions', 0.3)) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dest = categoryDest('interactions');

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const startFreq = opening ? 165 : 225;
    const endFreq = opening ? 245 : 140;
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.11);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.065, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(now);
    osc.stop(now + 0.16);

    scheduleTone(ctx, opening ? 520 : 390, 0.05, 0.12, 0.025, 'sine', dest);
  } catch {
    // Non-blocking
  }
}

/**
 * Steinhebel der geheimen Lichtung (Punkt 8): schweres Stein-auf-
 * Stein-Schaben, dumpfes Einrasten und — beim Öffnen — ein heller
 * Siegel-Klang. Vorher spielte hier derselbe Holzriegel wie an
 * jeder Tür, obwohl der Hebel aus Stein ist und ein Siegel öffnet.
 */
export function playStoneLeverSound(opening = true): void {
  try {
    if (!tryStartOneShot('interactions', 1.2)) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dest = categoryDest('interactions');

    // Schaben: tiefpassgefiltertes Rauschen, ~0,35 s.
    const dur = 0.38;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let smoothed = 0;
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      smoothed = smoothed * 0.82 + (Math.random() * 2 - 1) * 0.18;
      data[i] = smoothed * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(opening ? 620 : 480, now);
    lowpass.frequency.exponentialRampToValueAtTime(opening ? 320 : 240, now + dur);
    const scrapeGain = ctx.createGain();
    scrapeGain.gain.setValueAtTime(0.11, now);
    src.connect(lowpass);
    lowpass.connect(scrapeGain);
    scrapeGain.connect(dest);
    src.start(now);
    src.stop(now + dur + 0.02);

    // Einrasten: tiefer Stein-Klack am Ende der Bewegung.
    scheduleTone(ctx, opening ? 118 : 96, dur * 0.82, 0.22, 0.09, 'triangle', dest);
    scheduleTone(ctx, opening ? 236 : 192, dur * 0.82, 0.14, 0.035, 'sine', dest);
    if (opening) {
      // Siegel-Klang: zwei helle Töne, wenn die Lichtfäden angehen.
      scheduleTone(ctx, 784, dur + 0.04, 0.9, 0.032, 'sine', dest);
      scheduleTone(ctx, 1174.66, dur + 0.16, 0.8, 0.022, 'sine', dest);
    }
  } catch {
    // Non-blocking
  }
}

export function playWaterMechanismSound(): void {
  try {
    if (!tryStartOneShot('interactions', 0.6)) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const dest = categoryDest('interactions');
    const droplets = [420, 560, 710, 630, 840];
    droplets.forEach((f, idx) => {
      scheduleTone(ctx, f, idx * 0.065, 0.24, 0.032, 'sine', dest);
    });
  } catch {
    // Non-blocking
  }
}

/**
 * Räumliches Quellgeräusch (geheime Lichtung): gefiltertes Rauschen
 * als Rinnsal plus Tropfen-Töne, über Stereo-Pan, Distanz-Gain und
 * Luftabsorptions-Tiefpass an die Position der Quelle gebunden.
 * `pan` -1..1, `gain` 0..1, `lowpassHz` aus acousticSimulation.
 */
export function playSpatialSpringSound(spatial: {
  pan: number;
  gain: number;
  lowpassHz: number;
}): void {
  try {
    if (!tryStartOneShot('water', 1.5)) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const level = Math.min(1, Math.max(0, spatial.gain));
    if (level <= 0.01) return;
    const now = ctx.currentTime;
    const out = ctx.createGain();
    out.gain.setValueAtTime(level, now);
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(
      Math.min(18000, Math.max(420, spatial.lowpassHz)),
      now,
    );
    filter.connect(out);
    if (typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.setValueAtTime(Math.min(1, Math.max(-1, spatial.pan)), now);
      out.connect(panner);
      panner.connect(categoryDest('water'));
    } else {
      out.connect(categoryDest('water'));
    }
    // Rinnsal: 1.4 s bandgefiltertes Rauschen mit weicher Hüllkurve.
    const dur = 1.4;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    let smoothed = 0;
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      smoothed = smoothed * 0.72 + (Math.random() * 2 - 1) * 0.28;
      data[i] = smoothed * env * 0.5;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(1500, now);
    band.Q.setValueAtTime(0.7, now);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.055, now);
    src.connect(band);
    band.connect(noiseGain);
    noiseGain.connect(filter);
    src.start(now);
    src.stop(now + dur + 0.02);
    // Einzelne Tropfen über dem Rinnsal.
    [660, 880, 740, 990].forEach((f, idx) => {
      scheduleTone(ctx, f, 0.08 + idx * 0.16, 0.32, 0.026, 'sine', filter);
    });
  } catch {
    // Non-blocking
  }
}

export function playCrystalResonanceSound(stepIndex = 0): void {
  try {
    if (!tryStartOneShot('effects', 1.6)) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const dest = categoryDest('effects');
    const scale = [523.25, 659.25, 783.99, 987.77, 1046.5];
    const base = scale[((stepIndex % scale.length) + scale.length) % scale.length];
    scheduleTone(ctx, base, 0, 1.45, 0.052, 'sine', dest);
    scheduleTone(ctx, base * 1.5, 0.05, 1.15, 0.026, 'sine', dest);
  } catch {
    // Non-blocking
  }
}

export function playAeolianHarpSound(): void {
  try {
    if (!tryStartOneShot('effects', 1.6)) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const dest = categoryDest('effects');
    const chord = [293.66, 369.99, 440.0, 587.33, 659.25, 880.0];
    chord.forEach((freq, idx) => {
      scheduleTone(ctx, freq, idx * 0.075, 1.35, 0.038, 'triangle', dest);
    });
  } catch {
    // Non-blocking
  }
}

export function playPaperRustleSound(): void {
  try {
    if (!tryStartOneShot('interactions', 0.3)) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dest = categoryDest('interactions');
    const dur = 0.22;
    const len = Math.floor(ctx.sampleRate * dur);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      const env = Math.sin((i / len) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env * 0.28;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(2400, now);
    filter.Q.setValueAtTime(1.1, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.05, now);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(now);
    src.stop(now + dur + 0.02);
  } catch {
    // Non-blocking
  }
}

export function playHerbGatherSound(): void {
  try {
    if (!tryStartOneShot('interactions', 0.5)) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const dest = categoryDest('interactions');
    scheduleTone(ctx, 523.25, 0, 0.22, 0.038, 'triangle', dest);
    scheduleTone(ctx, 659.25, 0.08, 0.34, 0.042, 'sine', dest);
  } catch {
    // Non-blocking
  }
}


/* =========================================================================
   4. SCHRITTGERÄUSCHE (synthetisiert, je Untergrund)
   ========================================================================= */

interface FootstepProfile {
  /** Dauer des Rausch-Anteils in Sekunden. */
  durationSec: number;
  filterType: BiquadFilterType;
  filterFreq: number;
  filterQ: number;
  /** Relative Lautstärke des Rausch-Anteils. */
  noiseGain: number;
  /** Optionaler tiefer „Thump“ (Oszillator) für Erde/Stein/Holz. */
  thumpFreq: number | null;
  thumpGain: number;
  /** Körnigkeit 0..1: Amplituden-Modulation für Kies. */
  graininess: number;
}

const FOOTSTEP_PROFILES: Record<FootstepSurface, FootstepProfile> = {
  // Weiches Rascheln, fast nur Rauschen.
  grass: {
    durationSec: 0.16,
    filterType: 'lowpass',
    filterFreq: 750,
    filterQ: 0.6,
    noiseGain: 0.05,
    thumpFreq: null,
    thumpGain: 0,
    graininess: 0.25,
  },
  // Dumpfer, erdiger Aufsatz mit tiefem Thump.
  earth: {
    durationSec: 0.13,
    filterType: 'lowpass',
    filterFreq: 430,
    filterQ: 0.7,
    noiseGain: 0.075,
    thumpFreq: 92,
    thumpGain: 0.05,
    graininess: 0.1,
  },
  // Kurzer, heller Klick mit hartem Anschlag.
  stone: {
    durationSec: 0.08,
    filterType: 'bandpass',
    filterFreq: 1900,
    filterQ: 1.6,
    noiseGain: 0.07,
    thumpFreq: 150,
    thumpGain: 0.035,
    graininess: 0,
  },
  // Hohles Klopfen: Resonanz + abfallender Ton.
  wood: {
    durationSec: 0.15,
    filterType: 'bandpass',
    filterFreq: 540,
    filterQ: 2.4,
    noiseGain: 0.06,
    thumpFreq: 185,
    thumpGain: 0.07,
    graininess: 0,
  },
  // Knirschender Kies: helles, körniges Rauschen.
  gravel: {
    durationSec: 0.2,
    filterType: 'highpass',
    filterFreq: 2100,
    filterQ: 0.7,
    noiseGain: 0.065,
    thumpFreq: null,
    thumpGain: 0,
    graininess: 0.85,
  },
};

/**
 * Ein Schrittgeräusch für den Untergrund. `volume` kommt aus
 * `footstepLogic.getFootstepVolume` (0..1, tempoabhängig), `foot`
 * wechselt links/rechts für eine leichte Tonhöhen-Variation.
 * Läuft über die Mixer-Kategorie 'footsteps'.
 */
export function playFootstepSound(
  surface: FootstepSurface,
  volume: number,
  foot: 'left' | 'right' = 'left',
): void {
  try {
    if (!tryStartOneShot('footsteps', 0.25)) return;
    if (!Number.isFinite(volume) || volume <= 0) return;
    const ctx = getAudioContext();
    if (!ctx || ctx.state !== 'running') return;
    const profile = FOOTSTEP_PROFILES[surface];
    const now = ctx.currentTime;
    const dest = categoryDest('footsteps');
    const level = THREE_CLAMP_AUDIO(volume, 0, 1);
    const pitch = (foot === 'right' ? 0.94 : 1.03) * (0.96 + Math.random() * 0.08);

    // Rausch-Anteil mit Hüllkurve (schneller Anschlag, weiches Ausklingen).
    const length = Math.max(1, Math.floor(ctx.sampleRate * profile.durationSec));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let smoothed = 0;
    for (let i = 0; i < length; i++) {
      const tNorm = i / length;
      const envelope = Math.pow(1 - tNorm, 1.6) * Math.min(1, tNorm * 24);
      const white = Math.random() * 2 - 1;
      smoothed = smoothed * 0.45 + white * 0.55;
      const grain =
        profile.graininess > 0
          ? 1 - profile.graininess * Math.abs(Math.sin(i * 0.55 + Math.random() * 2))
          : 1;
      data[i] = smoothed * envelope * grain;
    }
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = profile.filterType;
    filter.frequency.setValueAtTime(profile.filterFreq * pitch, now);
    filter.Q.setValueAtTime(profile.filterQ, now);
    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(profile.noiseGain * level, now);
    source.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(dest);
    source.start(now);
    source.stop(now + profile.durationSec + 0.02);

    // Tiefer Thump für harte/erdige Untergründe.
    if (profile.thumpFreq !== null && profile.thumpGain > 0) {
      const osc = ctx.createOscillator();
      const thumpGain = ctx.createGain();
      osc.type = surface === 'wood' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(profile.thumpFreq * pitch, now);
      osc.frequency.exponentialRampToValueAtTime(
        profile.thumpFreq * pitch * 0.72,
        now + profile.durationSec,
      );
      thumpGain.gain.setValueAtTime(0.0001, now);
      thumpGain.gain.linearRampToValueAtTime(
        profile.thumpGain * level,
        now + 0.012,
      );
      thumpGain.gain.exponentialRampToValueAtTime(
        0.0001,
        now + profile.durationSec,
      );
      osc.connect(thumpGain);
      thumpGain.connect(dest);
      osc.start(now);
      osc.stop(now + profile.durationSec + 0.02);
    }
  } catch {
    // Non-blocking if audio gesture unprimed
  }
}
