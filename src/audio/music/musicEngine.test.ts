import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { piecesForWorld } from './compositions';
import {
  MusicEngine,
  disposeSharedMusicEngine,
  getSharedMusicEngine,
} from './musicEngine';

/* Minimaler Mock-AudioContext: zeichnet Knoten/Rampen auf, damit
   Crossfade-, Instanz- und Autoplay-Logik ohne Browser prüfbar ist.
   Klangqualität ist damit ausdrücklich NICHT geprüft. */

class FakeParam {
  value: number;
  readonly events: string[] = [];
  constructor(value = 0) {
    this.value = value;
  }
  setValueAtTime(value: number): this {
    this.value = value;
    this.events.push(`set:${value}`);
    return this;
  }
  linearRampToValueAtTime(value: number): this {
    this.value = value;
    this.events.push(`linear:${value}`);
    return this;
  }
  exponentialRampToValueAtTime(value: number): this {
    this.value = value;
    this.events.push(`exp:${value}`);
    return this;
  }
  setTargetAtTime(value: number): this {
    this.value = value;
    this.events.push(`target:${value}`);
    return this;
  }
  cancelScheduledValues(): this {
    this.events.push('cancel');
    return this;
  }
}

class FakeNode {
  readonly connections: FakeNode[] = [];
  connect(dest: FakeNode): FakeNode {
    this.connections.push(dest);
    return dest;
  }
  disconnect(): void {
    this.connections.length = 0;
  }
}

class FakeGain extends FakeNode {
  readonly gain = new FakeParam(1);
}

class FakeOscillator extends FakeNode {
  type: OscillatorType = 'sine';
  readonly frequency = new FakeParam(440);
  readonly detune = new FakeParam(0);
  onended: (() => void) | null = null;
  started = false;
  start(): void {
    this.started = true;
  }
  stop(): void {}
}

class FakeFilter extends FakeNode {
  type: BiquadFilterType = 'lowpass';
  readonly frequency = new FakeParam(1000);
  readonly Q = new FakeParam(0.5);
}

class FakeBufferSource extends FakeNode {
  buffer: unknown = null;
  loop = false;
  onended: (() => void) | null = null;
  start(): void {}
  stop(): void {}
}

class FakeDelay extends FakeNode {
  readonly delayTime = new FakeParam(0);
}

class FakeAudioContext {
  currentTime = 0;
  sampleRate = 8000;
  state: AudioContextState = 'running';
  readonly destination = new FakeNode();
  resumeCalls = 0;
  private readonly listeners = new Map<string, Set<() => void>>();

  createGain(): FakeGain {
    return new FakeGain();
  }
  createOscillator(): FakeOscillator {
    return new FakeOscillator();
  }
  createBiquadFilter(): FakeFilter {
    return new FakeFilter();
  }
  createBufferSource(): FakeBufferSource {
    return new FakeBufferSource();
  }
  createDelay(): FakeDelay {
    return new FakeDelay();
  }
  createBuffer(_channels: number, length: number): { getChannelData: () => Float32Array } {
    const data = new Float32Array(length);
    return { getChannelData: () => data };
  }
  addEventListener(type: string, listener: () => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)?.add(listener);
  }
  removeEventListener(type: string, listener: () => void): void {
    this.listeners.get(type)?.delete(listener);
  }
  dispatchStateChange(): void {
    this.listeners.get('statechange')?.forEach((listener) => listener());
  }
  resume(): Promise<void> {
    this.resumeCalls += 1;
    this.state = 'running';
    return Promise.resolve();
  }
}

function makeEngine(ctx: FakeAudioContext): MusicEngine {
  return new MusicEngine(
    ctx as unknown as AudioContext,
    ctx.destination as unknown as AudioNode,
    { random: () => 0.42 },
  );
}

describe('MusicEngine', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    disposeSharedMusicEngine();
    vi.useRealTimers();
  });

  it('startet ein Stück der Welt und doppelt nicht bei erneutem start', () => {
    const ctx = new FakeAudioContext();
    const engine = makeEngine(ctx);
    expect(engine.start('first-meadow')).toBe(true);
    const state = engine.getState();
    expect(state.playing).toBe(true);
    expect(state.world).toBe('first-meadow');
    expect(
      piecesForWorld('first-meadow').map((p) => p.id),
    ).toContain(state.pieceId);
    expect(state.deckCount).toBe(1);

    expect(engine.start('first-meadow')).toBe(true);
    expect(engine.getState().deckCount).toBe(1);
    expect(engine.getState().pieceId).toBe(state.pieceId);
    engine.dispose();
  });

  it('Weltwechsel ist ein Crossfade mit zwei Decks, danach eines', () => {
    const ctx = new FakeAudioContext();
    const engine = makeEngine(ctx);
    engine.start('first-meadow');
    expect(engine.crossfadeTo('star-garden')).toBe(true);
    const during = engine.getState();
    expect(during.world).toBe('star-garden');
    expect(during.deckCount).toBe(2);
    expect(piecesForWorld('star-garden').map((p) => p.id)).toContain(
      during.pieceId,
    );

    // Nach Ablauf der Fade-Dauer wird das alte Deck getrennt.
    ctx.currentTime += 6;
    vi.advanceTimersByTime(240);
    expect(engine.getState().deckCount).toBe(1);
    engine.dispose();
  });

  it('schnelles Weiterwechseln stapelt keine Decks', () => {
    const ctx = new FakeAudioContext();
    const engine = makeEngine(ctx);
    engine.start('first-meadow');
    engine.crossfadeTo('treehouse');
    engine.crossfadeTo('secret-grove');
    engine.crossfadeTo('whispering-brook');
    expect(engine.getState().world).toBe('whispering-brook');
    expect(engine.getState().deckCount).toBeLessThanOrEqual(4);
    ctx.currentTime += 8;
    vi.advanceTimersByTime(240);
    expect(engine.getState().deckCount).toBe(1);
    engine.dispose();
  });

  it('kein Autoplay: suspendierter Context merkt nur vor, resume wird nie gerufen', () => {
    const ctx = new FakeAudioContext();
    ctx.state = 'suspended';
    const engine = makeEngine(ctx);
    expect(engine.start('treehouse')).toBe(false);
    expect(engine.getState().playing).toBe(false);
    expect(engine.getState().pendingWorld).toBe('treehouse');
    expect(engine.getState().deckCount).toBe(0);
    expect(ctx.resumeCalls).toBe(0);

    // Erst wenn der Context läuft (nach Nutzer-Geste), startet es.
    ctx.state = 'running';
    ctx.dispatchStateChange();
    expect(engine.getState().playing).toBe(true);
    expect(engine.getState().world).toBe('treehouse');
    engine.dispose();
  });

  it('Stückende blendet ins nächste Stück derselben Welt über', () => {
    const ctx = new FakeAudioContext();
    const engine = makeEngine(ctx);
    engine.start('treehouse');
    const firstPiece = engine.getState().pieceId;
    let nextPiece: string | null = null;
    // Zeit in Sekundenschritten vorspulen, bis das Stück wechselt.
    for (let step = 0; step < 240 && !nextPiece; step++) {
      ctx.currentTime += 1;
      vi.advanceTimersByTime(120);
      const state = engine.getState();
      expect(state.world).toBe('treehouse');
      expect(state.deckCount).toBeLessThanOrEqual(2);
      if (state.pieceId !== firstPiece) nextPiece = state.pieceId;
    }
    expect(nextPiece).not.toBeNull();
    expect(nextPiece).not.toBe(firstPiece);
    engine.dispose();
  });

  it('setVolume/setAmbienceScale klemmen auf 0..1, output ist der Music-Gain', () => {
    const ctx = new FakeAudioContext();
    const engine = makeEngine(ctx);
    engine.setVolume(2);
    expect(engine.getState().volume).toBe(1);
    engine.setVolume(0.5);
    expect(engine.getState().volume).toBe(0.5);
    engine.setAmbienceScale(-1);
    expect(engine.getState().ambienceScale).toBe(0);
    engine.setAmbienceScale(0.7);
    expect(engine.getState().ambienceScale).toBe(0.7);
    expect(engine.output).toBeDefined();
    engine.dispose();
  });

  it('stop blendet aus und räumt Decks ab; dispose ist endgültig', () => {
    const ctx = new FakeAudioContext();
    const engine = makeEngine(ctx);
    engine.start('first-meadow');
    engine.stop(1);
    expect(engine.getState().playing).toBe(false);
    ctx.currentTime += 3;
    vi.advanceTimersByTime(240);
    expect(engine.getState().deckCount).toBe(0);

    engine.start('first-meadow');
    expect(engine.getState().playing).toBe(true);
    engine.dispose();
    expect(engine.getState().deckCount).toBe(0);
    expect(engine.start('first-meadow')).toBe(false);
  });

  it('getSharedMusicEngine liefert pro Context dieselbe Instanz', () => {
    const ctx = new FakeAudioContext();
    const first = getSharedMusicEngine(ctx as unknown as AudioContext);
    const second = getSharedMusicEngine(ctx as unknown as AudioContext);
    expect(second).toBe(first);
    disposeSharedMusicEngine();
    const third = getSharedMusicEngine(ctx as unknown as AudioContext);
    expect(third).not.toBe(first);
    disposeSharedMusicEngine();
  });
});
