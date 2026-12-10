// Kosmetischer Zufall: `Math.random` in dieser Datei beeinflusst nur
// Klangfarbe, Rauschen und Tonhöhen-Jitter – keine Spielmechanik und
// keine Spielstände. Seedbarer Mechanik-Zufall lebt in `core/random.ts`.
import type { AreaId } from '../storage/saveSchema';
import type {
  EffectiveTimeOfDay,
  EffectiveWeatherMode,
} from '../world/atmosphereCatalog';
import {
  isWeatherRaining,
  isWeatherSnowing,
} from '../world/atmosphereCatalog';
import type { FootstepSurface } from './footstepLogic';
import {
  getBlendedAcousticProfile,
  getDistanceAttenuation,
} from './acousticSimulation';
import type { CompanionPetType } from '../storage/personalContentSchema';
import {
  getWhisperingBrookChannelMetrics,
  POND_CENTER,
  projectToWhisperingBrookSpring,
  SECRET_GROVE_SPRING_CENTER,
  WHISPERING_BROOK_WATERFALL_POOL,
} from '../world/terrainMath';

export type GentleSoundId = 'chime-soft' | 'harp-warm' | 'wind-bell' | 'none';

let sharedAudioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let cottageFilterNode: BiquadFilterNode | null = null;
let herbalFilterNode: BiquadFilterNode | null = null;
let musicBus: GainNode | null = null;
let natureBus: GainNode | null = null;
// Akustik-Simulation: Raumfilter + Faltungshall (acousticSimulation.ts)
let acousticFilterNode: BiquadFilterNode | null = null;
let reverbNode: ConvolverNode | null = null;
let reverbWetGain: GainNode | null = null;
let acousticUnderwater = 0;
let acousticDream = 0;
let lastImpulseKey = '';

let ambientMusicEnabled = true;
let ambientNatureEnabled = true;

// Active state tracking
let activeArea: AreaId = 'first-meadow';
// Nur aufgelöste Modi (nie 'auto') – Auflösung macht der Controller
// über getEffectiveAtmosphereModes, damit Audio und Bild synchron sind.
let activeWeather: EffectiveWeatherMode = 'clear';
let activeTimeOfDay: EffectiveTimeOfDay = 'day';
let activeInsideHouse = false;
let herbalModulationIntensity = 0;

// Audio generators state
let musicTimer: number | null = null;
let natureTimer: number | null = null;
let musicStep = 0;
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
): { brook: number; waterfall: number } {
  if (isInsideHouse) {
    return { brook: 0.0001, waterfall: 0.0001 };
  }

  if (areaId === 'whispering-brook') {
    const streamDist = getWhisperingBrookChannelMetrics(x, z).distFromCenter;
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
    const wfFactor = getDistanceAttenuation(wfDist, 2.6, 20.5).gain;
    return {
      brook: 0.0001 + brookFactor * 0.036,
      waterfall: 0.0001 + wfFactor * 0.085,
    };
  }

  if (areaId === 'secret-grove') {
    const springDist = Math.hypot(
      x - SECRET_GROVE_SPRING_CENTER.x,
      z - SECRET_GROVE_SPRING_CENTER.z,
    );
    const factor = getDistanceAttenuation(springDist, 1.4, 10.5).gain;
    return { brook: 0.0001 + factor * 0.034, waterfall: 0.0001 };
  }

  if (areaId === 'first-meadow') {
    const pondDist = Math.hypot(x - POND_CENTER.x, z - POND_CENTER.z);
    const factor = getDistanceAttenuation(pondDist, 2.8, 10.5).gain;
    return { brook: 0.0001 + factor * 0.02, waterfall: 0.0001 };
  }

  return { brook: 0.0001, waterfall: 0.0001 };
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctx();
    initAudioGraph(sharedAudioCtx);
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function initAudioGraph(ctx: AudioContext): void {
  // Master gain
  masterGain = ctx.createGain();
  masterGain.gain.setValueAtTime(0.85, ctx.currentTime);
  masterGain.connect(ctx.destination);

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
  acousticFilterNode.connect(masterGain);
  reverbNode = ctx.createConvolver();
  reverbWetGain = ctx.createGain();
  reverbWetGain.gain.setValueAtTime(0.05, ctx.currentTime);
  acousticFilterNode.connect(reverbNode);
  reverbNode.connect(reverbWetGain);
  reverbWetGain.connect(masterGain);
  lastImpulseKey = '';
  applyAcousticEnvironment();

  // Subtle warm dreamy filter during optional herbal relaxation state
  herbalFilterNode = ctx.createBiquadFilter();
  herbalFilterNode.type = 'lowpass';
  herbalFilterNode.frequency.setValueAtTime(22000, ctx.currentTime);
  herbalFilterNode.Q.setValueAtTime(1.1, ctx.currentTime);
  herbalFilterNode.connect(cottageFilterNode);

  // Sub buses
  musicBus = ctx.createGain();
  musicBus.gain.setValueAtTime(0.7, ctx.currentTime);
  musicBus.connect(herbalFilterNode);

  natureBus = ctx.createGain();
  natureBus.gain.setValueAtTime(0.65, ctx.currentTime);
  natureBus.connect(cottageFilterNode);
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

export function isAmbientMusicEnabled(): boolean {
  return ambientMusicEnabled;
}

export function setAmbientMusicEnabled(enabled: boolean): void {
  ambientMusicEnabled = enabled;
  if (musicBus && sharedAudioCtx) {
    const now = sharedAudioCtx.currentTime;
    musicBus.gain.setTargetAtTime(enabled ? 0.7 : 0.0001, now, 0.4);
  }
}

export function isAmbientNatureEnabled(): boolean {
  return ambientNatureEnabled;
}

export function setAmbientNatureEnabled(enabled: boolean): void {
  ambientNatureEnabled = enabled;
  if (natureBus && sharedAudioCtx) {
    const now = sharedAudioCtx.currentTime;
    natureBus.gain.setTargetAtTime(enabled ? 0.65 : 0.0001, now, 0.4);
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
  gain.connect(destination ?? masterGain ?? ctx.destination);

  osc.start(start);
  osc.stop(start + durationSec + 0.04);
}

/* =========================================================================
   1. AREA PROCEDURAL MUSIC THEMES (Pentatonic & modal cozy arpeggios)
   ========================================================================= */

const AREA_MUSIC_SCALES: Record<AreaId, number[]> = {
  // First Meadow: Pastoral warm F-Major pentatonic
  'first-meadow': [349.23, 392.0, 440.0, 523.25, 587.33, 698.46],
  // Memory Forest: Mystical ancient D-Minor pentatonic
  'memory-forest': [293.66, 349.23, 392.0, 440.0, 523.25, 587.33],
  // Evening Field: Warm golden sunset A-Dorian / C-Major
  'evening-field': [220.0, 261.63, 329.63, 392.0, 440.0, 493.88, 587.33],
  // Treehouse: Airy playful G-Major kalimba
  treehouse: [392.0, 440.0, 493.88, 587.33, 659.25, 783.99],
  // Star Garden: Celestial D-Lydian bells
  'star-garden': [587.33, 659.25, 739.99, 880.0, 987.77, 1174.66],
  // Greenhouse: Warm glass conservatory E-Major
  greenhouse: [329.63, 415.3, 493.88, 659.25, 830.61, 987.77],
  // Secret Grove: Sacred spring water F#-Major pentatonic
  'secret-grove': [369.99, 440.0, 493.88, 554.37, 659.25, 739.99],
  // Sunlit Glade: Uplifting bright C-Lydian acoustic shimmer
  'sunlit-glade': [261.63, 329.63, 392.0, 440.0, 493.88, 587.33, 659.25],
  // Whispering Brook: Flowing tranquil D-Dorian water chimes
  'whispering-brook': [293.66, 329.63, 349.23, 440.0, 523.25, 587.33],
};

const AREA_BASS_ROOTS: Record<AreaId, number[]> = {
  'first-meadow': [174.61, 220.0, 261.63, 196.0],
  'memory-forest': [146.83, 174.61, 220.0, 196.0],
  'evening-field': [110.0, 130.81, 164.81, 146.83],
  treehouse: [196.0, 220.0, 246.94, 293.66],
  'star-garden': [146.83, 196.0, 220.0, 164.81],
  greenhouse: [164.81, 207.65, 246.94, 196.0],
  'secret-grove': [185.0, 220.0, 246.94, 277.18],
  'sunlit-glade': [130.81, 164.81, 196.0, 220.0],
  'whispering-brook': [146.83, 174.61, 196.0, 164.81],
};

function playAreaAmbientMusicStep(): void {
  if (!ambientMusicEnabled || !isAudioRunning) return;
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running' || !musicBus) return;

  const now = ctx.currentTime;
  const scale = AREA_MUSIC_SCALES[activeArea] ?? AREA_MUSIC_SCALES['first-meadow'];
  const bassRoots =
    AREA_BASS_ROOTS[activeArea] ?? AREA_BASS_ROOTS['first-meadow'];

  // 1. Plucked melody tone
  const melodyIndex =
    (musicStep * 2 + (musicStep % 3 === 0 ? 1 : 0)) % scale.length;
  const noteFreq = scale[melodyIndex];

  const osc = ctx.createOscillator();
  const noteGain = ctx.createGain();

  // Tailor wave timbre to area
  if (activeArea === 'memory-forest') {
    osc.type = 'triangle';
  } else if (activeArea === 'evening-field') {
    osc.type = 'sawtooth';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(520, now);
    osc.connect(filter);
    filter.connect(noteGain);
  } else if (activeArea === 'star-garden' || activeArea === 'secret-grove') {
    osc.type = 'sine';
  } else {
    osc.type = 'sine';
  }

  if (activeArea !== 'evening-field') {
    osc.connect(noteGain);
  }

  osc.frequency.setValueAtTime(noteFreq, now);
  noteGain.gain.setValueAtTime(0.0001, now);
  noteGain.gain.linearRampToValueAtTime(0.026, now + 0.06);
  noteGain.gain.exponentialRampToValueAtTime(0.0001, now + 2.6 + herbalModulationIntensity * 1.4);

  noteGain.connect(musicBus);
  osc.start(now);
  osc.stop(now + 4.2);

  // Subtle dreamy warm shimmer harmonic when herbal state is active
  if (herbalModulationIntensity > 0.08) {
    const shimmerOsc = ctx.createOscillator();
    const shimmerGain = ctx.createGain();
    shimmerOsc.type = 'sine';
    shimmerOsc.frequency.setValueAtTime(noteFreq * 0.994, now + 0.14);
    shimmerOsc.frequency.linearRampToValueAtTime(noteFreq * 0.75, now + 3.4);
    shimmerGain.gain.setValueAtTime(0.0001, now + 0.14);
    shimmerGain.gain.linearRampToValueAtTime(0.014 * herbalModulationIntensity, now + 0.55);
    shimmerGain.gain.exponentialRampToValueAtTime(0.0001, now + 3.8);
    shimmerOsc.connect(shimmerGain);
    shimmerGain.connect(musicBus);
    shimmerOsc.start(now + 0.14);
    shimmerOsc.stop(now + 3.9);
  }

  // 2. Harmonic ambient pad chord every 4 steps
  if (musicStep % 4 === 0) {
    const root = bassRoots[Math.floor(musicStep / 4) % bassRoots.length];
    const padOsc = ctx.createOscillator();
    const padFilter = ctx.createBiquadFilter();
    const padGain = ctx.createGain();

    padOsc.type = 'triangle';
    padOsc.frequency.setValueAtTime(root, now);
    padFilter.type = 'lowpass';
    padFilter.frequency.setValueAtTime(320, now);

    padGain.gain.setValueAtTime(0.0001, now);
    padGain.gain.linearRampToValueAtTime(0.019, now + 1.2);
    padGain.gain.exponentialRampToValueAtTime(0.0001, now + 5.6);

    padOsc.connect(padFilter);
    padFilter.connect(padGain);
    padGain.connect(musicBus);

    padOsc.start(now);
    padOsc.stop(now + 5.8);
  }

  musicStep += 1;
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
  if (!natureBus) return;
  const now = ctx.currentTime;

  // 1. Wind bed
  if (!windSourceNode) {
    const windBuffer = createNoiseBuffer(ctx, 4.0);
    windSourceNode = ctx.createBufferSource();
    windSourceNode.buffer = windBuffer;
    windSourceNode.loop = true;

    const windFilter = ctx.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.setValueAtTime(320, now);
    windFilter.Q.setValueAtTime(1.1, now);

    windGainNode = ctx.createGain();
    windGainNode.gain.setValueAtTime(0.015, now);

    windSourceNode.connect(windFilter);
    windFilter.connect(windGainNode);
    windGainNode.connect(natureBus);
    windSourceNode.start(now);
  }

  // 2. Rain bed
  if (!rainSourceNode) {
    const rainBuffer = createNoiseBuffer(ctx, 3.5);
    rainSourceNode = ctx.createBufferSource();
    rainSourceNode.buffer = rainBuffer;
    rainSourceNode.loop = true;

    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'lowpass';
    rainFilter.frequency.setValueAtTime(2200, now);

    rainGainNode = ctx.createGain();
    rainGainNode.gain.setValueAtTime(0.0001, now);

    rainSourceNode.connect(rainFilter);
    rainFilter.connect(rainGainNode);
    rainGainNode.connect(natureBus);
    rainSourceNode.start(now);
  }

  // 3. Flowing brook babble bed (spatialized per position)
  if (!brookSourceNode) {
    const brookBuffer = createNoiseBuffer(ctx, 3.8);
    brookSourceNode = ctx.createBufferSource();
    brookSourceNode.buffer = brookBuffer;
    brookSourceNode.loop = true;

    const brookFilter = ctx.createBiquadFilter();
    brookFilter.type = 'bandpass';
    brookFilter.frequency.setValueAtTime(840, now);
    brookFilter.Q.setValueAtTime(0.68, now);

    brookGainNode = ctx.createGain();
    brookGainNode.gain.setValueAtTime(0.0001, now);

    brookSourceNode.connect(brookFilter);
    brookFilter.connect(brookGainNode);
    brookGainNode.connect(natureBus);
    brookSourceNode.start(now);
  }

  // 4. Waterfall cascade rush bed (spatialized near waterfall & upper lip)
  if (!waterfallSourceNode) {
    const wfBuffer = createNoiseBuffer(ctx, 4.2);
    waterfallSourceNode = ctx.createBufferSource();
    waterfallSourceNode.buffer = wfBuffer;
    waterfallSourceNode.loop = true;

    const wfFilter = ctx.createBiquadFilter();
    wfFilter.type = 'lowpass';
    wfFilter.frequency.setValueAtTime(920, now);

    waterfallGainNode = ctx.createGain();
    waterfallGainNode.gain.setValueAtTime(0.0001, now);

    waterfallSourceNode.connect(wfFilter);
    wfFilter.connect(waterfallGainNode);
    waterfallGainNode.connect(natureBus);
    waterfallSourceNode.start(now);
  }
}

function updateNatureAmbiance(): void {
  if (!sharedAudioCtx || sharedAudioCtx.state !== 'running') return;
  const now = sharedAudioCtx.currentTime;

  // Wind intensity based on weather
  if (windGainNode) {
    let targetWind = 0.015;
    if (activeWeather === 'cloudy') targetWind = 0.028;
    else if (activeWeather === 'foggy') targetWind = 0.022;
    else if (activeWeather === 'light-rain') targetWind = 0.035;
    else if (activeWeather === 'rain') targetWind = 0.055;
    else if (activeWeather === 'heavy-rain') targetWind = 0.075;
    else if (activeWeather === 'thunderstorm') targetWind = 0.11;
    else if (activeWeather === 'snow') targetWind = 0.032;
    windGainNode.gain.setTargetAtTime(targetWind, now, 0.8);
  }

  // Rain layer
  if (rainGainNode) {
    const isRaining = isWeatherRaining(activeWeather);
    let targetRain = 0.0001;
    if (isRaining) {
      if (activeWeather === 'light-rain') targetRain = 0.035;
      else if (activeWeather === 'heavy-rain') targetRain = 0.095;
      else if (activeWeather === 'thunderstorm') targetRain = 0.12;
      else targetRain = 0.065;
    }
    rainGainNode.gain.setTargetAtTime(targetRain, now, 0.7);
  }

  // Cottage muffling filter
  if (cottageFilterNode) {
    const cutoff = activeInsideHouse ? 650 : 22000;
    cottageFilterNode.frequency.setTargetAtTime(cutoff, now, 0.45);
  }
}

function playOccasionalNatureDetails(): void {
  if (!ambientNatureEnabled || !isAudioRunning) return;
  const ctx = getAudioContext();
  if (!ctx || ctx.state !== 'running' || !natureBus) return;

  const isRaining = isWeatherRaining(activeWeather);
  const isSnowing = isWeatherSnowing(activeWeather);

  // 1. Daytime Birds (Morning/Day in outdoor areas)
  if (!isRaining && !isSnowing && (activeTimeOfDay === 'morning' || activeTimeOfDay === 'day')) {
    if (
      activeArea === 'first-meadow' ||
      activeArea === 'memory-forest' ||
      activeArea === 'treehouse' ||
      activeArea === 'sunlit-glade' ||
      activeArea === 'whispering-brook'
    ) {
      if (Math.random() < 0.35) {
        playBirdChirpSound();
      }
    }
  }

  // 2. Evening & Night Crickets (Golden/Night in outdoor grass)
  if (!isRaining && !isSnowing && (activeTimeOfDay === 'golden' || activeTimeOfDay === 'night')) {
    if (
      activeArea === 'first-meadow' ||
      activeArea === 'evening-field' ||
      activeArea === 'sunlit-glade'
    ) {
      if (Math.random() < 0.45) {
        playCricketChirpSound();
      }
    }
  }

  // 3. Water bubbling droplets (near pond, star basin, secret spring, or whispering brook)
  if (
    activeArea === 'first-meadow' ||
    activeArea === 'star-garden' ||
    activeArea === 'secret-grove' ||
    activeArea === 'whispering-brook'
  ) {
    if (Math.random() < 0.5) {
      const dropFreq = 780 + Math.random() * 540;
      scheduleTone(ctx, dropFreq, 0, 0.06, 0.018, 'sine', natureBus);
      if (Math.random() < 0.4) {
        scheduleTone(ctx, dropFreq * 1.25, 0.08, 0.05, 0.012, 'sine', natureBus);
      }
    }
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
  }

  if (!isAudioRunning) {
    isAudioRunning = true;
    if (musicTimer === null && typeof window !== 'undefined') {
      musicTimer = window.setInterval(playAreaAmbientMusicStep, 2100);
    }
    if (natureTimer === null && typeof window !== 'undefined') {
      natureTimer = window.setInterval(playOccasionalNatureDetails, 3200);
    }
  }
}

export function updateSpatialWaterAudio(
  areaId: AreaId,
  x: number,
  z: number,
  y: number,
  isInsideHouse = false,
): void {
  if (!sharedAudioCtx || sharedAudioCtx.state !== 'running' || !isAudioRunning) {
    return;
  }
  startContinuousNoiseLayers(sharedAudioCtx);
  const now = sharedAudioCtx.currentTime;
  const { brook, waterfall } = computeSpatialWaterTargets(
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
}

export function stopAllAmbientSoundscapes(): void {
  isAudioRunning = false;
  if (musicTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(musicTimer);
    musicTimer = null;
  }
  if (natureTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(natureTimer);
    natureTimer = null;
  }
  if (sharedAudioCtx) {
    const now = sharedAudioCtx.currentTime;
    if (musicBus) musicBus.gain.setTargetAtTime(0.0001, now, 0.35);
    if (windGainNode) windGainNode.gain.setTargetAtTime(0.0001, now, 0.35);
    if (rainGainNode) rainGainNode.gain.setTargetAtTime(0.0001, now, 0.35);
    if (brookGainNode) brookGainNode.gain.setTargetAtTime(0.0001, now, 0.35);
    if (waterfallGainNode) waterfallGainNode.gain.setTargetAtTime(0.0001, now, 0.35);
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
   3. TIERGERÄUSCHE (Pet Companion & Wildlife Synthesizers)
   ========================================================================= */

export function playPetSound(
  type: CompanionPetType,
  mode: 'pet' | 'play' | 'call' = 'pet',
): void {
  try {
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
        gain.connect(masterGain ?? ctx.destination);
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
          gain2.connect(masterGain ?? ctx.destination);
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
        purrGain.connect(masterGain ?? ctx.destination);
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
          meowGain.connect(masterGain ?? ctx.destination);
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
        woofGain.connect(masterGain ?? ctx.destination);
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
          g2.connect(masterGain ?? ctx.destination);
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
        gain.connect(masterGain ?? ctx.destination);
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
          gain.connect(masterGain ?? ctx.destination);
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

export function playFrogCroakSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.12].forEach((offset) => {
      const start = now + offset;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(120, start);
      osc.frequency.exponentialRampToValueAtTime(84, start + 0.09);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(280, start);
      filter.Q.setValueAtTime(3.2, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.linearRampToValueAtTime(0.035, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.1);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain ?? ctx.destination);
      osc.start(start);
      osc.stop(start + 0.12);
    });
  } catch {
    // Non-blocking
  }
}

/** Eulenruf: zwei weiche, tiefe Töne („hu-huu“). */
export function playOwlHootSound(): void {
  try {
    if (!ambientNatureEnabled) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const dest = natureBus ?? masterGain ?? undefined;
    scheduleTone(ctx, 392, 0, 0.28, 0.028, 'sine', dest);
    scheduleTone(ctx, 330, 0.38, 0.42, 0.032, 'sine', dest);
  } catch {
    // Non-blocking
  }
}

function playCricketChirpSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    [0, 0.05].forEach((offset) => {
      scheduleTone(ctx, 4600, offset, 0.035, 0.018, 'sine', natureBus ?? masterGain ?? undefined);
    });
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

export function playBirdChirpSound(species?: BirdVoiceSpecies): void {
  try {
    if (!ambientNatureEnabled) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dest = natureBus ?? masterGain ?? ctx.destination;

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
    if (!ambientNatureEnabled) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dest = natureBus ?? masterGain ?? ctx.destination;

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

export function playWindChimeSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const notes = [783.99, 987.77, 1174.66, 1318.51, 1567.98];
    notes.forEach((freq, idx) => {
      scheduleTone(ctx, freq, idx * 0.095, 1.35, 0.036, 'sine', masterGain ?? undefined);
    });
  } catch {
    // Non-blocking
  }
}

export function playThunderRumble(volume = 0.65): void {
  try {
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
    gainNode.connect(masterGain ?? ctx.destination);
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
    subGain.connect(masterGain ?? ctx.destination);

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
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    if (soundId === 'chime-soft') {
      const notes = [392.0, 493.88, 587.33, 783.99];
      notes.forEach((f, idx) => {
        scheduleTone(ctx, f, idx * 0.14, 0.9, 0.055, 'sine', masterGain ?? undefined);
      });
      return;
    }

    if (soundId === 'harp-warm') {
      const notes = [349.23, 440.0, 523.25, 659.25, 783.99];
      notes.forEach((f, idx) => {
        scheduleTone(ctx, f, idx * 0.11, 1.05, 0.05, 'triangle', masterGain ?? undefined);
      });
      return;
    }

    if (soundId === 'wind-bell') {
      const notes = [587.33, 880.0, 1174.66];
      notes.forEach((f, idx) => {
        scheduleTone(ctx, f, idx * 0.18, 1.2, 0.04, 'sine', masterGain ?? undefined);
      });
    }
  } catch {
    // Non-blocking
  }
}

export function playWoodenLatchSound(opening = true): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dest = masterGain ?? ctx.destination;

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

export function playWaterMechanismSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const dest = masterGain ?? ctx.destination;
    const droplets = [420, 560, 710, 630, 840];
    droplets.forEach((f, idx) => {
      scheduleTone(ctx, f, idx * 0.065, 0.24, 0.032, 'sine', dest);
    });
  } catch {
    // Non-blocking
  }
}

export function playCrystalResonanceSound(stepIndex = 0): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const dest = masterGain ?? ctx.destination;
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
    const ctx = getAudioContext();
    if (!ctx) return;
    const dest = masterGain ?? ctx.destination;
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
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const dest = masterGain ?? ctx.destination;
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
    const ctx = getAudioContext();
    if (!ctx) return;
    const dest = masterGain ?? ctx.destination;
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
 * Läuft über den Natur-Bus, damit der Natur-Toggle auch Schritte
 * stummschaltet.
 */
export function playFootstepSound(
  surface: FootstepSurface,
  volume: number,
  foot: 'left' | 'right' = 'left',
): void {
  try {
    if (!Number.isFinite(volume) || volume <= 0) return;
    const ctx = getAudioContext();
    if (!ctx || ctx.state !== 'running') return;
    const profile = FOOTSTEP_PROFILES[surface];
    const now = ctx.currentTime;
    const dest = natureBus ?? masterGain ?? ctx.destination;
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
