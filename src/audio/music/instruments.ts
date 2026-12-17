import type { InstrumentId, PercussionId } from './compositions';

/**
 * Prozedurale Instrumenten-Synthese (keine Samples, keine Downloads –
 * lizenzsicher und offline). Jede Stimme ist bewusst anders gebaut,
 * damit sich die Welten klanglich unterscheiden statt nur in der
 * Tonleiter:
 *
 * - guitar/ukulele: Karplus-Strong-Saitenmodell (gezupfte Saite mit
 *   natürlichem Ausklang), gecachte Buffer pro Tonhöhe.
 * - piano/felt-piano/rhodes: harmonische Partialtöne mit
 *   unterschiedlich schnellem Abklingen + Anschlaggeräusch;
 *   Filz = dunkler/leiser, Rhodes = Sinus + kurzer Tine-Partialton.
 * - marimba/kalimba/music-box/bell/glockenspiel/glass: inharmonische
 *   Partialtöne mit eigenen Hüllkurven (Holz, Metall, Glas).
 * - flute: Sinus + Atemrauschen + verzögertes Vibrato.
 * - synth-pad/warm-pad: verstimmte Dreieck-/Sinus-Oszillatoren durch
 *   langsamen Tiefpass – elektronische Fläche, kein Streicher-Sägezahn.
 * - bass/sub-bass, droplet (Tonhöhen-Glide wie ein Tropfen).
 *
 * Alle Stimmen räumen ihre Knoten per onended auf; Pegel sind
 * Hintergrund-Pegel (Peak grob velocity * gain, vom Aufrufer
 * skaliert), damit die Musik nie mit der Umgebung konkurriert.
 */

export interface VoiceOptions {
  /** Peak-Gain der Stimme (bereits inkl. Velocity/Stück-Gain). */
  gain: number;
  /** Optionaler Echo-Send (Engine-eigenes Delay pro Deck). */
  echoDest?: AudioNode;
}

const noiseBuffers = new WeakMap<AudioContext, AudioBuffer>();
const stringBuffers = new WeakMap<
  AudioContext,
  Map<string, AudioBuffer>
>();

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  let buffer = noiseBuffers.get(ctx);
  if (!buffer) {
    const length = Math.floor(ctx.sampleRate * 1.5);
    buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    noiseBuffers.set(ctx, buffer);
  }
  return buffer;
}

/**
 * Karplus-Strong: Rauschburst in einer rückgekoppelten Delayline
 * der Periodenlänge – klingt wie eine gezupfte Saite und klingt
 * physikalisch aus, statt per Hüllkurve abgeschnitten zu werden.
 */
function getStringBuffer(
  ctx: AudioContext,
  freq: number,
  brightness: number,
  damping: number,
): AudioBuffer {
  let cache = stringBuffers.get(ctx);
  if (!cache) {
    cache = new Map();
    stringBuffers.set(ctx, cache);
  }
  const key = `${Math.round(freq * 10)}|${brightness}|${damping}`;
  const cached = cache.get(key);
  if (cached) return cached;
  // Cache begrenzen (Tonhöhen sind endlich, aber sicher ist sicher).
  if (cache.size > 96) cache.clear();

  const sampleRate = ctx.sampleRate;
  const duration = 2.8;
  const length = Math.floor(sampleRate * duration);
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  const period = Math.max(2, Math.round(sampleRate / freq));
  // Anregung: Rauschen, mit brightness als einfachem Tiefpass –
  // dunkler = Fingerkuppe, heller = Plektrum/Nagel.
  let smoothed = 0;
  for (let i = 0; i < period; i++) {
    const white = Math.random() * 2 - 1;
    smoothed += brightness * (white - smoothed);
    data[i] = smoothed;
  }
  for (let i = period; i < length; i++) {
    const prev = data[i - period];
    const prev2 = i - period - 1 >= 0 ? data[i - period - 1] : prev;
    data[i] = damping * 0.5 * (prev + prev2);
  }
  cache.set(key, buffer);
  return buffer;
}

interface Partial {
  ratio: number;
  gain: number;
  /** Abklingzeit relativ zur Notendauer. */
  decayScale: number;
  type?: OscillatorType;
  detuneCents?: number;
}

function playPartials(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  time: number,
  durationSec: number,
  peak: number,
  partials: readonly Partial[],
  options: {
    attackSec: number;
    filterHz?: number;
    echoDest?: AudioNode;
    vibrato?: { rateHz: number; depthCents: number; delaySec: number };
  },
): void {
  const voiceGain = ctx.createGain();
  voiceGain.gain.setValueAtTime(1, time);
  let head: AudioNode = voiceGain;
  if (options.filterHz) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(options.filterHz, time);
    filter.Q.setValueAtTime(0.5, time);
    voiceGain.connect(filter);
    head = filter;
  }
  head.connect(dest);
  if (options.echoDest) head.connect(options.echoDest);

  let remaining = partials.length;
  const cleanup = () => {
    remaining -= 1;
    if (remaining <= 0) {
      try {
        head.disconnect();
        voiceGain.disconnect();
      } catch {
        // Knoten bereits getrennt (z. B. Dispose) – egal.
      }
    }
  };

  for (const partial of partials) {
    const osc = ctx.createOscillator();
    osc.type = partial.type ?? 'sine';
    osc.frequency.setValueAtTime(freq * partial.ratio, time);
    if (partial.detuneCents) {
      osc.detune.setValueAtTime(partial.detuneCents, time);
    }
    const gain = ctx.createGain();
    const decay = Math.max(0.08, durationSec * partial.decayScale);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(
      peak * partial.gain,
      time + options.attackSec,
    );
    gain.gain.exponentialRampToValueAtTime(0.0001, time + decay);
    osc.connect(gain);
    gain.connect(voiceGain);
    if (options.vibrato) {
      const lfo = ctx.createOscillator();
      lfo.frequency.setValueAtTime(options.vibrato.rateHz, time);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(0, time);
      lfoGain.gain.linearRampToValueAtTime(
        options.vibrato.depthCents,
        time + options.vibrato.delaySec + 0.6,
      );
      lfo.connect(lfoGain);
      lfoGain.connect(osc.detune);
      lfo.start(time);
      lfo.stop(time + decay + 0.1);
    }
    osc.start(time);
    osc.stop(time + decay + 0.1);
    osc.onended = cleanup;
  }
}

function playNoiseBurst(
  ctx: AudioContext,
  dest: AudioNode,
  time: number,
  durationSec: number,
  peak: number,
  filterType: BiquadFilterType,
  filterHz: number,
  q = 0.8,
): void {
  const source = ctx.createBufferSource();
  source.buffer = getNoiseBuffer(ctx);
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = filterType;
  filter.frequency.setValueAtTime(filterHz, time);
  filter.Q.setValueAtTime(q, time);
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, time);
  gain.gain.linearRampToValueAtTime(peak, time + Math.min(0.012, durationSec / 4));
  gain.gain.exponentialRampToValueAtTime(0.0001, time + durationSec);
  source.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  source.start(time, Math.random() * 0.8);
  source.stop(time + durationSec + 0.05);
  source.onended = () => {
    try {
      gain.disconnect();
    } catch {
      // bereits getrennt
    }
  };
}

function playPluckedString(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  time: number,
  durationSec: number,
  peak: number,
  brightness: number,
  damping: number,
  echoDest?: AudioNode,
): void {
  const source = ctx.createBufferSource();
  source.buffer = getStringBuffer(ctx, freq, brightness, damping);
  const gain = ctx.createGain();
  // Die Saite klingt von selbst aus; die Hüllkurve formt nur das
  // Ende, damit kurze Noten nicht hart abreißen.
  const ringSec = Math.min(2.6, Math.max(0.7, durationSec * 1.6));
  gain.gain.setValueAtTime(peak, time);
  gain.gain.setValueAtTime(peak, time + ringSec * 0.55);
  gain.gain.exponentialRampToValueAtTime(0.0001, time + ringSec);
  source.connect(gain);
  gain.connect(dest);
  if (echoDest) gain.connect(echoDest);
  source.start(time);
  source.stop(time + ringSec + 0.05);
  source.onended = () => {
    try {
      gain.disconnect();
    } catch {
      // bereits getrennt
    }
  };
  // Leises Anschlaggeräusch (Finger/Nagel auf der Saite).
  playNoiseBurst(ctx, dest, time, 0.03, peak * 0.12, 'bandpass', freq * 4, 1.2);
}

/** Eine Note eines Instruments abspielen. */
export function playInstrument(
  ctx: AudioContext,
  dest: AudioNode,
  instrument: InstrumentId,
  midi: number,
  time: number,
  durationSec: number,
  options: VoiceOptions,
): void {
  const freq = midiToFreq(midi);
  const peak = Math.max(0.0001, options.gain);
  const echoDest = options.echoDest;
  const dur = Math.max(0.15, durationSec);

  switch (instrument) {
    case 'guitar':
      playPluckedString(ctx, dest, freq, time, dur, peak, 0.45, 0.996, echoDest);
      break;
    case 'ukulele':
      playPluckedString(ctx, dest, freq, time, dur, peak, 0.7, 0.992, echoDest);
      break;
    case 'piano':
      playPartials(ctx, dest, freq, time, Math.max(dur, 1.6), peak, [
        { ratio: 1, gain: 1, decayScale: 1, type: 'triangle' },
        { ratio: 2, gain: 0.45, decayScale: 0.55 },
        { ratio: 3, gain: 0.18, decayScale: 0.3 },
        { ratio: 4.16, gain: 0.07, decayScale: 0.16 },
      ], { attackSec: 0.004, filterHz: 4200, echoDest });
      playNoiseBurst(ctx, dest, time, 0.025, peak * 0.1, 'bandpass', 2600, 1);
      break;
    case 'felt-piano':
      playPartials(ctx, dest, freq, time, Math.max(dur, 1.8), peak, [
        { ratio: 1, gain: 1, decayScale: 1, type: 'triangle' },
        { ratio: 2, gain: 0.28, decayScale: 0.5 },
        { ratio: 3, gain: 0.08, decayScale: 0.25 },
      ], { attackSec: 0.012, filterHz: 1500, echoDest });
      break;
    case 'rhodes':
      playPartials(ctx, dest, freq, time, Math.max(dur, 1.7), peak, [
        { ratio: 1, gain: 1, decayScale: 1 },
        { ratio: 2, gain: 0.22, decayScale: 0.45 },
        { ratio: 3.01, gain: 0.3, decayScale: 0.12 },
      ], { attackSec: 0.006, filterHz: 2800, echoDest });
      break;
    case 'marimba':
      playPartials(ctx, dest, freq, time, Math.max(dur, 0.55), peak, [
        { ratio: 1, gain: 1, decayScale: 1 },
        { ratio: 3.92, gain: 0.32, decayScale: 0.18 },
        { ratio: 9.24, gain: 0.08, decayScale: 0.06 },
      ], { attackSec: 0.003, filterHz: 3600, echoDest });
      break;
    case 'kalimba':
      playPartials(ctx, dest, freq, time, Math.max(dur, 1.1), peak, [
        { ratio: 1, gain: 1, decayScale: 1 },
        { ratio: 2.02, gain: 0.24, decayScale: 0.4 },
        { ratio: 5.4, gain: 0.05, decayScale: 0.1 },
      ], { attackSec: 0.003, filterHz: 4200, echoDest });
      playNoiseBurst(ctx, dest, time, 0.02, peak * 0.08, 'highpass', 4000);
      break;
    case 'bell':
      playPartials(ctx, dest, freq, time, Math.max(dur, 3.2), peak, [
        { ratio: 1, gain: 0.9, decayScale: 1 },
        { ratio: 2.76, gain: 0.42, decayScale: 0.55 },
        { ratio: 5.4, gain: 0.16, decayScale: 0.28 },
        { ratio: 8.93, gain: 0.05, decayScale: 0.12 },
      ], { attackSec: 0.004, filterHz: 6500, echoDest });
      break;
    case 'glockenspiel':
      playPartials(ctx, dest, freq, time, Math.max(dur, 1.6), peak, [
        { ratio: 1, gain: 1, decayScale: 1 },
        { ratio: 2.76, gain: 0.3, decayScale: 0.4 },
        { ratio: 5.4, gain: 0.1, decayScale: 0.15 },
      ], { attackSec: 0.002, filterHz: 9000, echoDest });
      break;
    case 'music-box':
      playPartials(ctx, dest, freq, time, Math.max(dur, 1.9), peak, [
        { ratio: 1, gain: 1, decayScale: 1 },
        { ratio: 3.9, gain: 0.22, decayScale: 0.35 },
        { ratio: 6.2, gain: 0.06, decayScale: 0.12 },
      ], { attackSec: 0.002, filterHz: 7500, echoDest });
      playNoiseBurst(ctx, dest, time, 0.015, peak * 0.06, 'highpass', 6000);
      break;
    case 'glass':
      playPartials(ctx, dest, freq, time, Math.max(dur, 2.4), peak, [
        { ratio: 1, gain: 1, decayScale: 1 },
        { ratio: 2, gain: 0.3, decayScale: 0.7 },
        { ratio: 3.01, gain: 0.08, decayScale: 0.4 },
      ], {
        attackSec: 0.35,
        filterHz: 3200,
        echoDest,
        vibrato: { rateHz: 4.6, depthCents: 7, delaySec: 0.3 },
      });
      break;
    case 'flute': {
      playPartials(ctx, dest, freq, time, dur, peak, [
        { ratio: 1, gain: 1, decayScale: 1 },
        { ratio: 2, gain: 0.16, decayScale: 0.9 },
        { ratio: 3, gain: 0.05, decayScale: 0.7 },
      ], {
        attackSec: 0.09,
        filterHz: 2400,
        echoDest,
        vibrato: { rateHz: 5.1, depthCents: 11, delaySec: 0.35 },
      });
      // Atemgeräusch, an die Note gekoppelt und sehr leise.
      playNoiseBurst(
        ctx, dest, time + 0.03, Math.min(dur, 1.6), peak * 0.1,
        'bandpass', freq * 2, 2.4,
      );
      break;
    }
    case 'synth-pad':
    case 'warm-pad': {
      const cosmic = instrument === 'synth-pad';
      playPartials(ctx, dest, freq, time, dur, peak, [
        { ratio: 1, gain: 0.8, decayScale: 1, type: 'triangle', detuneCents: -6 },
        { ratio: 1, gain: 0.8, decayScale: 1, type: 'triangle', detuneCents: 6 },
        { ratio: 2, gain: cosmic ? 0.3 : 0.16, decayScale: 1, detuneCents: 3 },
        ...(cosmic
          ? [{ ratio: 3, gain: 0.1, decayScale: 1, detuneCents: -4 } as Partial]
          : []),
      ], {
        attackSec: cosmic ? 1.4 : 0.9,
        filterHz: cosmic ? 1500 : 900,
        echoDest,
      });
      break;
    }
    case 'bass':
      playPartials(ctx, dest, freq, time, dur, peak, [
        { ratio: 1, gain: 1, decayScale: 1, type: 'triangle' },
        { ratio: 2, gain: 0.24, decayScale: 0.6 },
      ], { attackSec: 0.01, filterHz: 700 });
      break;
    case 'sub-bass':
      playPartials(ctx, dest, freq, time, dur, peak, [
        { ratio: 1, gain: 1, decayScale: 1 },
      ], { attackSec: 0.25, filterHz: 320 });
      break;
    case 'droplet': {
      // Tropfen: kurzer Sinus mit fallender Tonhöhe.
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq * 1.45, time);
      osc.frequency.exponentialRampToValueAtTime(freq, time + 0.09);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(peak, time + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.32);
      osc.connect(gain);
      gain.connect(dest);
      if (echoDest) gain.connect(echoDest);
      osc.start(time);
      osc.stop(time + 0.4);
      osc.onended = () => {
        try {
          gain.disconnect();
        } catch {
          // bereits getrennt
        }
      };
      break;
    }
  }
}

/** Dezente Percussion; Pegel bleibt deutlich unter der Melodie. */
export function playPercussion(
  ctx: AudioContext,
  dest: AudioNode,
  instrument: PercussionId,
  time: number,
  gain: number,
): void {
  const peak = Math.max(0.0001, gain);
  switch (instrument) {
    case 'shaker':
      playNoiseBurst(ctx, dest, time, 0.07, peak, 'highpass', 6500, 0.7);
      break;
    case 'brush':
      playNoiseBurst(ctx, dest, time, 0.16, peak, 'bandpass', 3200, 0.6);
      break;
    case 'rim':
      playNoiseBurst(ctx, dest, time, 0.035, peak, 'bandpass', 1800, 2.2);
      break;
    case 'woodblock':
      playPartials(ctx, dest, 840, time, 0.12, peak, [
        { ratio: 1, gain: 1, decayScale: 1 },
        { ratio: 2.7, gain: 0.3, decayScale: 0.4 },
      ], { attackSec: 0.002, filterHz: 2600 });
      break;
    case 'hand-drum':
      playPartials(ctx, dest, 196, time, 0.24, peak, [
        { ratio: 1, gain: 1, decayScale: 1 },
        { ratio: 1.59, gain: 0.4, decayScale: 0.5 },
      ], { attackSec: 0.004, filterHz: 900 });
      playNoiseBurst(ctx, dest, time, 0.04, peak * 0.25, 'bandpass', 900, 1);
      break;
    case 'soft-kick': {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(118, time);
      osc.frequency.exponentialRampToValueAtTime(52, time + 0.14);
      const gainNode = ctx.createGain();
      gainNode.gain.setValueAtTime(0.0001, time);
      gainNode.gain.linearRampToValueAtTime(peak, time + 0.006);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, time + 0.22);
      osc.connect(gainNode);
      gainNode.connect(dest);
      osc.start(time);
      osc.stop(time + 0.28);
      osc.onended = () => {
        try {
          gainNode.disconnect();
        } catch {
          // bereits getrennt
        }
      };
      break;
    }
  }
}
