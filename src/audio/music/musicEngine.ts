import type { AreaId } from '../../storage/saveSchema';
import {
  barDurationSec,
  eventsForBar,
  mulberry32,
  PieceSelector,
  pieceBarCount,
  roleGain,
  type PieceDef,
} from './compositions';
import { playInstrument, playPercussion } from './instruments';

/**
 * Musik-Engine: spielt die Kompositionen aus compositions.ts mit
 * Lookahead-Scheduler und zwei Decks für echte Crossfades.
 *
 * - Weltwechsel = Crossfade (altes Deck blendet aus, neues ein),
 *   kein Abriss und kein harter Tonleiter-Tausch.
 * - Stückende = Überblendung ins nächste Stück derselben Welt
 *   (Shuffle-Bag, nie dasselbe zweimal hintereinander); das Outro
 *   des alten und das Intro des neuen Stücks überlagern sich leise.
 * - Keine doppelten Instanzen: `start` auf derselben Welt ist ein
 *   No-op, schnelles Wechseln ersetzt das Ziel-Deck, und
 *   `getSharedMusicEngine` liefert pro AudioContext eine Instanz.
 * - Kein Autoplay: Die Engine ruft nie `ctx.resume()` auf. Ist der
 *   Context suspendiert (vor der ersten Nutzer-Interaktion), merkt
 *   sie sich die gewünschte Welt und startet erst, wenn der Context
 *   läuft (Statechange nach einer Geste oder erneuter start-Aufruf).
 * - Mixer-Anschluss: `output` ist der eigene Music-Gain-Knoten;
 *   der Koordinator/Audio-Menü-Teilbereich kann ihn an seinen Mixer
 *   hängen bzw. über `setVolume` steuern. `setAmbienceScale` ist
 *   die dynamische Dämpfung für Nacht/Wetter/Innen (0..1).
 */

export interface MusicEngineOptions {
  /** Anfangs-Lautstärke 0..1 (Standard 0.9). */
  volume?: number;
  /** Crossfade-Dauer bei Weltwechsel in Sekunden (Standard 4). */
  crossfadeSec?: number;
  /** Überblendung zwischen Stücken derselben Welt (Standard 3.5). */
  pieceFadeSec?: number;
  /** Injizierbarer Zufall (Tests). */
  random?: () => number;
}

export interface MusicEngineState {
  playing: boolean;
  world: AreaId | null;
  pieceId: string | null;
  pieceTitle: string | null;
  /** Aktives + ausblendende Decks (Crossfade-Überlappung). */
  deckCount: number;
  volume: number;
  ambienceScale: number;
  pendingWorld: AreaId | null;
}

interface Deck {
  piece: PieceDef;
  gain: GainNode;
  echoSend: GainNode;
  nodes: AudioNode[];
  bar: number;
  nextBarTime: number;
  rng: () => number;
  /** Zeitpunkt, ab dem das Deck getrennt werden darf. */
  retireAt: number | null;
}

const SCHEDULER_INTERVAL_MS = 120;
const LOOKAHEAD_SEC = 0.5;

export class MusicEngine {
  /** Eigener Music-Gain-Knoten für den Mixer des Koordinators. */
  readonly output: GainNode;
  private readonly ambienceGain: GainNode;
  private readonly selector: PieceSelector;
  private readonly random: () => number;
  private readonly crossfadeSec: number;
  private readonly pieceFadeSec: number;
  private decks: Deck[] = [];
  private currentDeck: Deck | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private volume: number;
  private ambienceScale = 1;
  private pendingWorld: AreaId | null = null;
  private disposed = false;
  private destination: AudioNode | null = null;
  private readonly onStateChange = (): void => {
    if (this.ctx.state === 'running' && this.pendingWorld) {
      const world = this.pendingWorld;
      this.pendingWorld = null;
      this.start(world);
    }
  };

  constructor(
    private readonly ctx: AudioContext,
    destination?: AudioNode,
    options: MusicEngineOptions = {},
  ) {
    this.random = options.random ?? Math.random;
    this.selector = new PieceSelector(this.random);
    this.crossfadeSec = options.crossfadeSec ?? 4;
    this.pieceFadeSec = options.pieceFadeSec ?? 3.5;
    this.volume = clamp01(options.volume ?? 0.9);

    this.output = ctx.createGain();
    this.output.gain.setValueAtTime(this.volume, ctx.currentTime);
    this.ambienceGain = ctx.createGain();
    this.ambienceGain.gain.setValueAtTime(1, ctx.currentTime);
    this.ambienceGain.connect(this.output);
    this.setDestination(destination ?? ctx.destination);

    if (typeof ctx.addEventListener === 'function') {
      ctx.addEventListener('statechange', this.onStateChange);
    }
  }

  /** Output an einen (anderen) Mixer-Knoten hängen. */
  setDestination(destination: AudioNode): void {
    if (this.destination === destination) return;
    if (this.destination) {
      try {
        this.output.disconnect(this.destination);
      } catch {
        // war nicht verbunden
      }
    }
    this.destination = destination;
    this.output.connect(destination);
  }

  /**
   * Musik für eine Welt starten. Läuft sie schon in dieser Welt,
   * passiert nichts (keine Doppelinstanz); läuft eine andere Welt,
   * wird übergeblendet. Gibt zurück, ob sofort gestartet wurde
   * (false = Context suspendiert, Start vorgemerkt).
   */
  start(world: AreaId): boolean {
    if (this.disposed) return false;
    if (this.currentDeck?.piece.world === world && this.isPlaying()) {
      return true;
    }
    if (this.ctx.state !== 'running') {
      this.pendingWorld = world;
      return false;
    }
    this.pendingWorld = null;
    if (this.currentDeck) {
      this.crossfadeTo(world);
      return true;
    }
    const piece = this.selector.next(world);
    this.currentDeck = this.createDeck(
      piece,
      this.ctx.currentTime + 0.08,
      Math.min(2.5, this.crossfadeSec),
    );
    this.ensureScheduler();
    this.tick();
    return true;
  }

  /** Weicher Weltwechsel; ohne laufende Musik wie start(). */
  crossfadeTo(world: AreaId, fadeSec = this.crossfadeSec): boolean {
    if (this.disposed) return false;
    if (!this.currentDeck) return this.start(world);
    if (this.currentDeck.piece.world === world) return true;
    if (this.ctx.state !== 'running') {
      this.pendingWorld = world;
      return false;
    }
    this.pendingWorld = null;
    const now = this.ctx.currentTime;
    // Alle bisherigen Decks ausblenden (auch ein noch laufender
    // Crossfade wird sauber ersetzt statt gestapelt).
    for (const deck of this.decks) {
      this.fadeDeckOut(deck, now, fadeSec);
    }
    const piece = this.selector.next(world);
    this.currentDeck = this.createDeck(piece, now + 0.05, fadeSec);
    this.ensureScheduler();
    this.tick();
    return true;
  }

  /** Musik weich stoppen (Decks blenden aus, Scheduler endet). */
  stop(fadeSec = 1.6): void {
    this.pendingWorld = null;
    if (!this.currentDeck && this.decks.length === 0) return;
    const now = this.ctx.currentTime;
    for (const deck of this.decks) {
      this.fadeDeckOut(deck, now, fadeSec);
    }
    this.currentDeck = null;
    this.ensureScheduler();
  }

  /** Lautstärke 0..1, weich gerampt (Mixer-Schnittstelle). */
  setVolume(volume: number, rampSec = 0.4): void {
    this.volume = clamp01(volume);
    const now = this.ctx.currentTime;
    this.output.gain.cancelScheduledValues(now);
    this.output.gain.setTargetAtTime(
      Math.max(0.0001, this.volume),
      now,
      Math.max(0.02, rampSec / 3),
    );
  }

  /**
   * Dynamische Dämpfung für Nacht/Wetter/Innen (0..1), unabhängig
   * von der Nutzer-Lautstärke; langsame Rampe gegen Pump-Effekte.
   */
  setAmbienceScale(scale: number): void {
    this.ambienceScale = clamp01(scale);
    const now = this.ctx.currentTime;
    this.ambienceGain.gain.setTargetAtTime(
      Math.max(0.0001, this.ambienceScale),
      now,
      1.2,
    );
  }

  isPlaying(): boolean {
    return this.currentDeck !== null;
  }

  getState(): MusicEngineState {
    return {
      playing: this.isPlaying(),
      world: this.currentDeck?.piece.world ?? this.pendingWorld,
      pieceId: this.currentDeck?.piece.id ?? null,
      pieceTitle: this.currentDeck?.piece.title ?? null,
      deckCount: this.decks.length,
      volume: this.volume,
      ambienceScale: this.ambienceScale,
      pendingWorld: this.pendingWorld,
    };
  }

  /** Alles trennen und Scheduler stoppen; danach unbrauchbar. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.pendingWorld = null;
    if (this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (typeof this.ctx.removeEventListener === 'function') {
      this.ctx.removeEventListener('statechange', this.onStateChange);
    }
    for (const deck of this.decks) this.disconnectDeck(deck);
    this.decks = [];
    this.currentDeck = null;
    try {
      this.ambienceGain.disconnect();
      this.output.disconnect();
    } catch {
      // bereits getrennt
    }
    if (sharedEngine === this) sharedEngine = null;
  }

  /* ---------------------------------------------------------------- */

  private createDeck(
    piece: PieceDef,
    startTime: number,
    fadeInSec: number,
  ): Deck {
    const ctx = this.ctx;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.exponentialRampToValueAtTime(1, startTime + fadeInSec);
    gain.connect(this.ambienceGain);

    // Deck-eigenes Echo (punktierte Achtel), Stärke je Stück –
    // Sterngarten schwebt, Wiese bleibt trocken.
    const echoSend = ctx.createGain();
    echoSend.gain.setValueAtTime(piece.echoWet, startTime);
    const delay = ctx.createDelay(2);
    const secPerBeat = 60 / piece.bpm;
    delay.delayTime.setValueAtTime(
      Math.min(1.4, secPerBeat * 0.75),
      startTime,
    );
    const feedback = ctx.createGain();
    feedback.gain.setValueAtTime(0.34, startTime);
    const echoFilter = ctx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.setValueAtTime(2400, startTime);
    const echoReturn = ctx.createGain();
    echoReturn.gain.setValueAtTime(0.5, startTime);
    echoSend.connect(delay);
    delay.connect(echoFilter);
    echoFilter.connect(feedback);
    feedback.connect(delay);
    echoFilter.connect(echoReturn);
    echoReturn.connect(gain);

    const deck: Deck = {
      piece,
      gain,
      echoSend,
      nodes: [gain, echoSend, delay, feedback, echoFilter, echoReturn],
      bar: 0,
      nextBarTime: startTime,
      // Eigener Seed pro Aufführung: Ornamentik variiert, bleibt
      // aber innerhalb des Stücks konsistent.
      rng: mulberry32(Math.floor(this.random() * 0xffffffff)),
      retireAt: null,
    };
    this.decks.push(deck);
    return deck;
  }

  private fadeDeckOut(deck: Deck, now: number, fadeSec: number): void {
    if (deck.retireAt !== null) {
      // Schon am Ausblenden: nur noch schneller zu Ende bringen.
      deck.retireAt = Math.min(deck.retireAt, now + fadeSec + 0.3);
      return;
    }
    deck.retireAt = now + fadeSec + 0.3;
    const param = deck.gain.gain;
    param.cancelScheduledValues(now);
    param.setValueAtTime(Math.max(0.0001, param.value), now);
    param.exponentialRampToValueAtTime(0.0001, now + fadeSec);
  }

  private disconnectDeck(deck: Deck): void {
    for (const node of deck.nodes) {
      try {
        node.disconnect();
      } catch {
        // bereits getrennt
      }
    }
  }

  private ensureScheduler(): void {
    if (this.timer === null && this.decks.length > 0 && !this.disposed) {
      this.timer = setInterval(() => this.tick(), SCHEDULER_INTERVAL_MS);
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const now = this.ctx.currentTime;

    // Ausgeblendete Decks aufräumen.
    this.decks = this.decks.filter((deck) => {
      if (deck.retireAt !== null && now >= deck.retireAt) {
        this.disconnectDeck(deck);
        return false;
      }
      return true;
    });

    for (const deck of [...this.decks]) {
      if (deck.retireAt !== null) continue;
      this.scheduleDeck(deck, now);
    }

    if (this.decks.length === 0 && this.timer !== null) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private scheduleDeck(deck: Deck, now: number): void {
    const totalBars = pieceBarCount(deck.piece);
    while (
      deck.bar < totalBars &&
      deck.nextBarTime < now + LOOKAHEAD_SEC
    ) {
      this.scheduleBar(deck, deck.bar, deck.nextBarTime);
      deck.nextBarTime += barDurationSec(deck.piece, deck.bar);
      deck.bar += 1;
    }

    // Stück ist komplett eingeplant: nächstes Stück derselben Welt
    // so starten, dass sein Intro ins Outro überblendet – keine
    // Stille-Lücke, keine harte Schnittstelle.
    if (
      deck === this.currentDeck &&
      deck.bar >= totalBars &&
      now >= deck.nextBarTime - this.pieceFadeSec
    ) {
      const startTime = Math.max(now + 0.05, deck.nextBarTime - this.pieceFadeSec);
      this.fadeDeckOut(deck, startTime, this.pieceFadeSec);
      const nextPiece = this.selector.next(deck.piece.world);
      this.currentDeck = this.createDeck(
        nextPiece,
        startTime,
        this.pieceFadeSec,
      );
    }
  }

  private scheduleBar(deck: Deck, bar: number, barTime: number): void {
    const piece = deck.piece;
    const { notes, percussion, tempoFactor } = eventsForBar(
      piece,
      bar,
      deck.rng,
    );
    const secPerBeat = (60 / piece.bpm) * tempoFactor;
    for (const note of notes) {
      const gain = note.velocity * roleGain(piece, note.role);
      if (gain <= 0.0001) continue;
      playInstrument(
        this.ctx,
        deck.gain,
        note.instrument,
        note.midi,
        barTime + note.beat * secPerBeat,
        note.durationBeats * secPerBeat,
        {
          gain,
          echoDest:
            note.role === 'lead' || note.role === 'sparkle'
              ? deck.echoSend
              : undefined,
        },
      );
    }
    const percussionGain = piece.percussion.gain * 0.028;
    for (const event of percussion) {
      playPercussion(
        this.ctx,
        deck.gain,
        event.instrument,
        barTime + event.beat * secPerBeat,
        event.velocity * percussionGain,
      );
    }
  }
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

/* ------------------------------------------------------------------ */
/* Geteilte Instanz (eine Engine pro AudioContext)                     */
/* ------------------------------------------------------------------ */

let sharedEngine: MusicEngine | null = null;
let sharedContext: AudioContext | null = null;

/**
 * Die eine Musik-Engine für diesen AudioContext. Erneuter Aufruf
 * liefert dieselbe Instanz (optional an einen neuen Mixer-Knoten
 * umgehängt) statt eine zweite zu erzeugen.
 */
export function getSharedMusicEngine(
  ctx: AudioContext,
  destination?: AudioNode,
  options?: MusicEngineOptions,
): MusicEngine {
  if (sharedEngine && sharedContext === ctx) {
    if (destination) sharedEngine.setDestination(destination);
    return sharedEngine;
  }
  sharedEngine?.dispose();
  sharedEngine = new MusicEngine(ctx, destination, options);
  sharedContext = ctx;
  return sharedEngine;
}

export function disposeSharedMusicEngine(): void {
  sharedEngine?.dispose();
  sharedEngine = null;
  sharedContext = null;
}
