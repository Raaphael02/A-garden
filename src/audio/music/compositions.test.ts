import { describe, expect, it } from 'vitest';
import type { AreaId } from '../../storage/saveSchema';
import {
  PIECES,
  PieceSelector,
  degreeToMidi,
  eventsForBar,
  motifLengthBeats,
  mulberry32,
  pieceBarCount,
  pieceDurationSec,
  piecesForWorld,
} from './compositions';

const ALL_WORLDS: AreaId[] = [
  'first-meadow',
  'memory-forest',
  'evening-field',
  'treehouse',
  'star-garden',
  'greenhouse',
  'secret-grove',
  'sunlit-glade',
  'whispering-brook',
];

describe('Kompositionen je Welt', () => {
  it('jede Welt hat drei eigenständige, ausreichend lange Stücke', () => {
    const ids = new Set<string>();
    for (const world of ALL_WORLDS) {
      const pieces = piecesForWorld(world);
      expect(pieces).toHaveLength(3);
      // Keine kurze Dauerschleife: jedes Stück läuft über eine
      // halbe Minute, bevor das nächste überblendet wird.
      for (const piece of pieces) {
        expect(pieceDurationSec(piece)).toBeGreaterThan(30);
        expect(ids.has(piece.id)).toBe(false);
        ids.add(piece.id);
      }
      // Innerhalb der Welt unterscheiden sich Tonart und Tempo.
      expect(new Set(pieces.map((p) => p.keyLabel)).size).toBe(3);
      expect(new Set(pieces.map((p) => p.bpm)).size).toBeGreaterThan(1);
    }
    expect(PIECES).toHaveLength(27);
  });

  it('alle Motive füllen exakt zwei Takte', () => {
    for (const piece of PIECES) {
      expect(motifLengthBeats(piece.motifs.a)).toBe(piece.beatsPerBar * 2);
      expect(motifLengthBeats(piece.motifs.b)).toBe(piece.beatsPerBar * 2);
    }
  });

  it('Welt-Identitäten: Instrumentierung statt Einheitsklang', () => {
    const instrumentsOf = (world: AreaId) =>
      new Set(
        piecesForWorld(world).flatMap((p) => [
          p.lead.instrument,
          p.accompaniment.instrument,
          p.pad?.instrument ?? 'none',
        ]),
      );

    // Erste Wiese: Gitarre + Klavier, dezente Percussion.
    const meadow = instrumentsOf('first-meadow');
    expect(meadow.has('guitar')).toBe(true);
    expect(meadow.has('piano')).toBe(true);
    for (const piece of piecesForWorld('first-meadow')) {
      expect(piece.percussion.pattern).not.toBe('none');
    }

    // Sterngarten: elektronische Flächen + Glocken, kein Beat,
    // keine Streicher-artige Begleitung.
    for (const piece of piecesForWorld('star-garden')) {
      expect(piece.pad?.instrument).toBe('synth-pad');
      expect(piece.percussion.pattern).toBe('none');
      expect(['bell', 'glockenspiel', 'music-box']).toContain(
        piece.lead.instrument,
      );
      expect(piece.echoWet).toBeGreaterThan(0.3);
    }

    // Flüsterbach: Klavier/Gitarre + Tropfen-Textur.
    const brook = instrumentsOf('whispering-brook');
    expect(brook.has('guitar')).toBe(true);
    expect(
      piecesForWorld('whispering-brook').some(
        (p) => p.sparkle?.instrument === 'droplet',
      ),
    ).toBe(true);

    // Geheime Lichtung: Kalimba/Flöte/Spieluhr, ungerade Takte.
    const grove = instrumentsOf('secret-grove');
    expect(grove.has('kalimba')).toBe(true);
    expect(grove.has('flute')).toBe(true);
    expect(
      piecesForWorld('secret-grove').some((p) => p.beatsPerBar % 2 === 1),
    ).toBe(true);

    // Baumhaus: Ukulele/Gitarre + Hand-Percussion, schneller.
    const treehouse = instrumentsOf('treehouse');
    expect(treehouse.has('ukulele')).toBe(true);
    expect(treehouse.has('guitar')).toBe(true);
    for (const piece of piecesForWorld('treehouse')) {
      expect(piece.percussion.pattern).not.toBe('none');
    }
  });

  it('kein Stück nutzt Streicher-artige Sägezahn-Flächen', () => {
    // Die Instrumenten-IDs selbst sind die Garantie: Es gibt kein
    // 'strings'-Instrument; Pads sind synth-pad/warm-pad/glass.
    for (const piece of PIECES) {
      expect(['synth-pad', 'warm-pad', 'glass', undefined]).toContain(
        piece.pad?.instrument,
      );
    }
  });
});

describe('PieceSelector (Shuffle-Bag)', () => {
  it('nie dasselbe Stück zweimal hintereinander, alle kommen vor', () => {
    const selector = new PieceSelector(mulberry32(42));
    for (const world of ALL_WORLDS) {
      const seen = new Set<string>();
      let previous: string | null = null;
      for (let i = 0; i < 30; i++) {
        const piece = selector.next(world);
        expect(piece.world).toBe(world);
        expect(piece.id).not.toBe(previous);
        seen.add(piece.id);
        previous = piece.id;
      }
      expect(seen.size).toBe(3);
    }
  });

  it('die ersten drei Ziehungen sind eine Permutation (keine feste Reihenfolge nötig)', () => {
    const selector = new PieceSelector(mulberry32(7));
    const firstThree = [0, 1, 2].map(() => selector.next('star-garden').id);
    expect(new Set(firstThree).size).toBe(3);
  });

  it('Weltwechsel wiederholt das letzte Stück nicht', () => {
    const selector = new PieceSelector(mulberry32(123));
    let previous: string | null = null;
    for (let i = 0; i < 60; i++) {
      const world = ALL_WORLDS[i % ALL_WORLDS.length];
      const piece = selector.next(world);
      expect(piece.id).not.toBe(previous);
      previous = piece.id;
    }
  });
});

describe('eventsForBar', () => {
  it('Intro ohne Melodie, A/B mit Melodie, Outro ausgedünnt', () => {
    const piece = piecesForWorld('first-meadow')[0];
    const intro = eventsForBar(piece, 0, mulberry32(1));
    expect(intro.section).toBe('intro');
    expect(intro.notes.some((n) => n.role === 'lead')).toBe(false);

    const aSection = eventsForBar(piece, 2, mulberry32(1));
    expect(aSection.notes.some((n) => n.role === 'lead')).toBe(true);

    const lastBar = pieceBarCount(piece) - 1;
    const outro = eventsForBar(piece, lastBar, mulberry32(1));
    expect(outro.section).toBe('outro');
    expect(outro.tempoFactor).toBeGreaterThan(1.1);
  });

  it('alle Ereignisse liegen im Takt und bleiben dezent', () => {
    for (const piece of PIECES) {
      const rng = mulberry32(99);
      for (let bar = 0; bar < pieceBarCount(piece); bar++) {
        const { notes, percussion } = eventsForBar(piece, bar, rng);
        for (const note of notes) {
          expect(note.beat).toBeGreaterThanOrEqual(0);
          expect(note.beat).toBeLessThan(piece.beatsPerBar);
          expect(note.velocity).toBeGreaterThan(0);
          expect(note.velocity).toBeLessThanOrEqual(1);
          expect(note.midi).toBeGreaterThanOrEqual(30);
          expect(note.midi).toBeLessThanOrEqual(96);
        }
        for (const event of percussion) {
          expect(event.beat).toBeLessThan(piece.beatsPerBar);
          expect(event.velocity).toBeLessThanOrEqual(1);
        }
      }
    }
  });

  it('Sterngarten bleibt beatlos, Baumhaus hat Groove', () => {
    for (const piece of piecesForWorld('star-garden')) {
      const rng = mulberry32(5);
      for (let bar = 0; bar < pieceBarCount(piece); bar++) {
        expect(eventsForBar(piece, bar, rng).percussion).toHaveLength(0);
      }
    }
    const treehouse = piecesForWorld('treehouse')[0];
    const groove = eventsForBar(treehouse, 4, mulberry32(5));
    expect(groove.percussion.length).toBeGreaterThan(2);
  });

  it('gleicher Seed = gleiche Aufführung, anderer Seed variiert', () => {
    const piece = piecesForWorld('secret-grove')[0];
    const perform = (seed: number) => {
      const rng = mulberry32(seed);
      return Array.from({ length: pieceBarCount(piece) }, (_, bar) =>
        JSON.stringify(eventsForBar(piece, bar, rng).notes),
      ).join('|');
    };
    expect(perform(11)).toBe(perform(11));
    expect(perform(11)).not.toBe(perform(12));
  });
});

describe('degreeToMidi', () => {
  it('rechnet Grade über Oktaven und unter die Tonika', () => {
    const major = [0, 2, 4, 5, 7, 9, 11];
    expect(degreeToMidi(60, major, 0)).toBe(60);
    expect(degreeToMidi(60, major, 7)).toBe(72);
    expect(degreeToMidi(60, major, -1)).toBe(59);
    expect(degreeToMidi(60, major, 9)).toBe(76);
  });
});
