// Kosmetischer Zufall: Auswahl/Ornamentik der Hintergrundmusik –
// keine Spielmechanik, keine Spielstände (vgl. gentleSounds.ts).
import type { AreaId } from '../../storage/saveSchema';

/**
 * Kompositionen der Hintergrundmusik – reine, testbare Logik ohne
 * WebAudio. Jede Welt hat drei eigenständige Stücke mit eigener
 * Tonart/Modus, Tempo, Taktart, Akkordfolge, Melodiemotiven und
 * Instrumentierung (Synthese in instruments.ts, Wiedergabe und
 * Crossfades in musicEngine.ts). Kein Stück ist eine kurze Schleife:
 * Jedes hat eine Form (Intro – A – B – A' – Outro), pro Aufführung
 * variierte Ornamentik/Begleitvoicings und danach wählt die Engine
 * per Shuffle-Bag das nächste Stück derselben Welt (nie dasselbe
 * zweimal hintereinander, keine feste Reihenfolge).
 *
 * Bewusst keine Streicher: Die alte Musik war ein einzelner
 * Oszillator-Random-Walk über Skalen plus Dreieck-Pad – in jeder
 * Welt gleich. Hier tragen Gitarre/Klavier/Kalimba/Glocken/
 * elektronische Flächen/Flöte je nach Welt die Identität.
 */

export type InstrumentId =
  | 'guitar'
  | 'ukulele'
  | 'piano'
  | 'felt-piano'
  | 'rhodes'
  | 'marimba'
  | 'kalimba'
  | 'bell'
  | 'glockenspiel'
  | 'music-box'
  | 'glass'
  | 'flute'
  | 'synth-pad'
  | 'warm-pad'
  | 'bass'
  | 'sub-bass'
  | 'droplet';

export type PercussionId =
  | 'shaker'
  | 'brush'
  | 'soft-kick'
  | 'woodblock'
  | 'hand-drum'
  | 'rim';

export type AccompanimentPattern =
  | 'fingerpick'
  | 'arpeggio-flow'
  | 'arpeggio-up'
  | 'strum'
  | 'block-chords'
  | 'sparse-pluck'
  | 'waltz'
  | 'none';

export type PercussionPattern =
  | 'none'
  | 'shaker-eighths'
  | 'brush-swing'
  | 'hand-groove'
  | 'wood-sparse'
  | 'heartbeat';

export type BassPattern =
  | 'roots'
  | 'root-fifth'
  | 'walking-soft'
  | 'pedal'
  | 'none';

/** Akkord relativ zur Tonika: Grundton + Töne als Halbton-Offsets. */
export interface ChordDef {
  root: number;
  tones: readonly number[];
}

export type SectionId = 'intro' | 'a' | 'b' | 'a2' | 'outro';

export interface PieceDef {
  id: string;
  title: string;
  world: AreaId;
  /** Schläge pro Minute; bei 6/8 und 7/8 ist der Schlag die Achtel. */
  bpm: number;
  beatsPerBar: number;
  keyLabel: string;
  /** MIDI-Ton der Tonika für Melodiegrad 0. */
  rootMidi: number;
  /** Skalenstufen als Halbton-Offsets innerhalb der Oktave. */
  scale: readonly number[];
  /** Akkordfolge, ein Akkord pro Takt (wird zyklisch durchlaufen). */
  chords: readonly ChordDef[];
  /**
   * Melodiemotive A und B, je zwei Takte, kompakte Notation:
   * `grad:länge` (Grad in der Skala, darf negativ/über der Oktave
   * liegen), `r:länge` Pause, optional `@vel` (0..1.5).
   */
  motifs: { a: string; b: string };
  /** Form als Folge von Zwei-Takt-Phrasen. */
  structure: readonly SectionId[];
  lead: { instrument: InstrumentId; gain: number };
  accompaniment: {
    instrument: InstrumentId;
    pattern: AccompanimentPattern;
    gain: number;
  };
  bass: { instrument: InstrumentId; pattern: BassPattern; gain: number };
  pad?: { instrument: InstrumentId; gain: number };
  /** Leise Terz-/Sextparallele zur Melodie (Wahrscheinlichkeit/Ton). */
  harmony?: { probability: number; degreesBelow: number; gain: number };
  percussion: { pattern: PercussionPattern; gain: number };
  /** Seltene Glitzer-/Tropfen-Einwürfe (Überraschungen, sehr leise). */
  sparkle?: {
    instrument: InstrumentId;
    probabilityPerBar: number;
    gain: number;
  };
  /** Anteil des internen Echos (0 = trocken, Sterngarten hoch). */
  echoWet: number;
  /** Oktavversatz der Melodie im B-Teil. */
  bOctaveShift?: number;
}

export interface NoteEvent {
  /** Position im Takt in Schlägen. */
  beat: number;
  midi: number;
  durationBeats: number;
  /** 0..1 (nach Sektions-Dynamik). */
  velocity: number;
  instrument: InstrumentId;
  role: 'lead' | 'harmony' | 'accompaniment' | 'bass' | 'pad' | 'sparkle';
}

export interface PercussionEvent {
  beat: number;
  velocity: number;
  instrument: PercussionId;
}

export interface BarEvents {
  notes: NoteEvent[];
  percussion: PercussionEvent[];
  section: SectionId;
  /** Tempofaktor des Takts (>1 = langsamer, z. B. Ritardando). */
  tempoFactor: number;
}

/* ------------------------------------------------------------------ */
/* Skalen und Akkorde                                                  */
/* ------------------------------------------------------------------ */

const MAJOR = [0, 2, 4, 5, 7, 9, 11] as const;
const LYDIAN = [0, 2, 4, 6, 7, 9, 11] as const;
const MIXOLYDIAN = [0, 2, 4, 5, 7, 9, 10] as const;
const DORIAN = [0, 2, 3, 5, 7, 9, 10] as const;
const AEOLIAN = [0, 2, 3, 5, 7, 8, 10] as const;
const MAJOR_PENT = [0, 2, 4, 7, 9] as const;
const MINOR_PENT = [0, 3, 5, 7, 10] as const;
const HIRAJOSHI = [0, 2, 3, 7, 8] as const;
const WHOLE_TONE = [0, 2, 4, 6, 8, 10] as const;

const maj = (root: number): ChordDef => ({ root, tones: [0, 4, 7, 14] });
const maj7 = (root: number): ChordDef => ({ root, tones: [0, 4, 7, 11] });
const min = (root: number): ChordDef => ({ root, tones: [0, 3, 7, 10] });
const min9 = (root: number): ChordDef => ({ root, tones: [0, 3, 7, 14] });
const sus = (root: number): ChordDef => ({ root, tones: [0, 5, 7, 12] });
const aug = (root: number): ChordDef => ({ root, tones: [0, 4, 8, 14] });
const open5 = (root: number): ChordDef => ({ root, tones: [0, 7, 12, 19] });

const FORM_LONG: readonly SectionId[] = [
  'intro', 'a', 'a', 'b', 'a2', 'b', 'a2', 'outro',
];
const FORM_MEDIUM: readonly SectionId[] = [
  'intro', 'a', 'b', 'a2', 'b', 'outro',
];
const FORM_SLOW: readonly SectionId[] = [
  'intro', 'a', 'b', 'a2', 'outro',
];

/* ------------------------------------------------------------------ */
/* Die Stücke je Welt                                                  */
/* ------------------------------------------------------------------ */

export const PIECES: readonly PieceDef[] = [
  /* Erste Wiese: warm, gemütlich, verspielt – Gitarre/Klavier,
     dezente Percussion, kein Kitsch, keine Streicher. */
  {
    id: 'meadow-morgen', title: 'Morgen auf der Wiese', world: 'first-meadow',
    bpm: 96, beatsPerBar: 4, keyLabel: 'F-Dur', rootMidi: 65, scale: MAJOR,
    chords: [maj(0), maj(7), min(9), maj(5)],
    motifs: {
      a: '4:1 2:.5 4:.5 7:1.5 r:.5 5:1 4:.5 2:.5 1:1 0:1',
      b: '7:1 9:.5 7:.5 5:1 4:1 5:1.5 r:.5 4:1 2:1',
    },
    structure: FORM_LONG,
    lead: { instrument: 'piano', gain: 0.085 },
    accompaniment: { instrument: 'guitar', pattern: 'fingerpick', gain: 0.055 },
    bass: { instrument: 'bass', pattern: 'root-fifth', gain: 0.05 },
    harmony: { probability: 0.35, degreesBelow: 2, gain: 0.4 },
    percussion: { pattern: 'shaker-eighths', gain: 0.35 },
    echoWet: 0.08,
  },
  {
    id: 'meadow-picknick', title: 'Picknick im Gras', world: 'first-meadow',
    bpm: 152, beatsPerBar: 6, keyLabel: 'C-Dur (6/8)', rootMidi: 60, scale: MAJOR,
    chords: [maj(0), maj(7), min(9), maj(5)],
    motifs: {
      a: '4:2 2:1 4:1 7:2 5:2 4:1 2:1 1:2',
      b: '7:2 9:1 7:1 5:2 4:3 r:1 2:2',
    },
    structure: FORM_LONG,
    lead: { instrument: 'piano', gain: 0.08 },
    accompaniment: { instrument: 'guitar', pattern: 'arpeggio-flow', gain: 0.05 },
    bass: { instrument: 'bass', pattern: 'roots', gain: 0.048 },
    harmony: { probability: 0.3, degreesBelow: 2, gain: 0.38 },
    percussion: { pattern: 'brush-swing', gain: 0.3 },
    echoWet: 0.06,
  },
  {
    id: 'meadow-abendsonne', title: 'Abendsonne überm Zaun', world: 'first-meadow',
    bpm: 88, beatsPerBar: 4, keyLabel: 'D-Mixolydisch', rootMidi: 62, scale: MIXOLYDIAN,
    chords: [maj(0), maj(-2), maj(5), sus(7)],
    motifs: {
      a: '2:1 4:1 5:1.5 r:.5 4:1 2:1 1:1 2:1',
      b: '7:1.5 5:.5 4:1 5:1 4:2 2:1 1:1',
    },
    structure: FORM_MEDIUM,
    lead: { instrument: 'guitar', gain: 0.075 },
    accompaniment: { instrument: 'piano', pattern: 'block-chords', gain: 0.04 },
    bass: { instrument: 'bass', pattern: 'root-fifth', gain: 0.05 },
    percussion: { pattern: 'wood-sparse', gain: 0.3 },
    echoWet: 0.1,
  },

  /* Sterngarten: verträumt, kosmisch – elektronische Flächen,
     Glocken, Echo; keine Streicherkomposition, kein Beat. */
  {
    id: 'star-sternenstaub', title: 'Sternenstaub', world: 'star-garden',
    bpm: 54, beatsPerBar: 4, keyLabel: 'D-Lydisch', rootMidi: 62, scale: LYDIAN,
    chords: [maj7(0), maj7(2), min(9), maj7(7)],
    motifs: {
      a: '7:2 r:1 9:1 11:2 r:2',
      b: '9:1.5 r:.5 7:1 6:1 7:2 r:2',
    },
    structure: FORM_SLOW,
    lead: { instrument: 'bell', gain: 0.07 },
    accompaniment: { instrument: 'synth-pad', pattern: 'none', gain: 0 },
    bass: { instrument: 'sub-bass', pattern: 'pedal', gain: 0.045 },
    pad: { instrument: 'synth-pad', gain: 0.038 },
    percussion: { pattern: 'none', gain: 0 },
    sparkle: { instrument: 'glockenspiel', probabilityPerBar: 0.35, gain: 0.03 },
    echoWet: 0.38,
  },
  {
    id: 'star-mondgarten', title: 'Mondgarten', world: 'star-garden',
    bpm: 48, beatsPerBar: 3, keyLabel: 'A-Lydisch (3/4)', rootMidi: 57, scale: LYDIAN,
    chords: [maj7(0), min(11), maj7(5), maj7(7)],
    motifs: {
      a: '7:2 r:1 9:2 r:1',
      b: '11:1 9:1 7:1 6:2 r:1',
    },
    structure: FORM_SLOW,
    lead: { instrument: 'glockenspiel', gain: 0.055 },
    accompaniment: { instrument: 'synth-pad', pattern: 'none', gain: 0 },
    bass: { instrument: 'sub-bass', pattern: 'pedal', gain: 0.042 },
    pad: { instrument: 'synth-pad', gain: 0.04 },
    percussion: { pattern: 'none', gain: 0 },
    sparkle: { instrument: 'bell', probabilityPerBar: 0.3, gain: 0.028 },
    echoWet: 0.42,
  },
  {
    id: 'star-kometenwalzer', title: 'Kometenwalzer', world: 'star-garden',
    bpm: 63, beatsPerBar: 3, keyLabel: 'E-Ganzton (3/4)', rootMidi: 64, scale: WHOLE_TONE,
    chords: [aug(0), aug(4), aug(2), aug(6)],
    motifs: {
      a: '6:1 4:1 6:1 8:2 r:1',
      b: '8:1 10:1 8:1 6:2 4:1',
    },
    structure: FORM_MEDIUM,
    lead: { instrument: 'music-box', gain: 0.06 },
    accompaniment: { instrument: 'synth-pad', pattern: 'none', gain: 0 },
    bass: { instrument: 'sub-bass', pattern: 'pedal', gain: 0.04 },
    pad: { instrument: 'synth-pad', gain: 0.034 },
    percussion: { pattern: 'none', gain: 0 },
    sparkle: { instrument: 'glockenspiel', probabilityPerBar: 0.45, gain: 0.026 },
    echoWet: 0.34,
  },

  /* Flüsterbach: ruhig, fließend – Akustik, leichte Rhythmik,
     Klavier, Naturtextur (Tropfen) statt Konkurrenz zum Bach. */
  {
    id: 'brook-fluesterbach', title: 'Flüsterbach', world: 'whispering-brook',
    bpm: 138, beatsPerBar: 6, keyLabel: 'D-Dorisch (6/8)', rootMidi: 62, scale: DORIAN,
    chords: [min9(0), maj(5), min9(7), maj(3)],
    motifs: {
      a: '4:2 5:1 4:1 2:2 1:2 2:1 4:3',
      b: '7:2 5:1 4:1 5:2 4:2 2:1 1:1 2:2',
    },
    structure: FORM_LONG,
    lead: { instrument: 'felt-piano', gain: 0.072 },
    accompaniment: { instrument: 'guitar', pattern: 'arpeggio-flow', gain: 0.042 },
    bass: { instrument: 'bass', pattern: 'roots', gain: 0.042 },
    percussion: { pattern: 'brush-swing', gain: 0.2 },
    sparkle: { instrument: 'droplet', probabilityPerBar: 0.4, gain: 0.022 },
    echoWet: 0.14,
  },
  {
    id: 'brook-kiesel', title: 'Kiesel im Wasser', world: 'whispering-brook',
    bpm: 76, beatsPerBar: 4, keyLabel: 'G-Dur', rootMidi: 67, scale: MAJOR,
    chords: [maj(0), min(9), maj(5), maj(7)],
    motifs: {
      a: '2:1 4:1 5:2 4:1 2:1 1:2',
      b: '7:1 5:1 4:2 5:1 4:.5 2:.5 1:1 0:1',
    },
    structure: FORM_MEDIUM,
    lead: { instrument: 'piano', gain: 0.075 },
    accompaniment: { instrument: 'piano', pattern: 'arpeggio-up', gain: 0.036 },
    bass: { instrument: 'bass', pattern: 'root-fifth', gain: 0.045 },
    harmony: { probability: 0.25, degreesBelow: 2, gain: 0.35 },
    percussion: { pattern: 'none', gain: 0 },
    sparkle: { instrument: 'droplet', probabilityPerBar: 0.5, gain: 0.02 },
    echoWet: 0.12,
  },
  {
    id: 'brook-regen', title: 'Regen auf dem Bach', world: 'whispering-brook',
    bpm: 84, beatsPerBar: 4, keyLabel: 'A-Dorisch', rootMidi: 57, scale: DORIAN,
    chords: [min9(0), maj(7), min9(5), maj(10)],
    motifs: {
      a: '7:1 5:1 4:1.5 r:.5 2:1 4:1 5:2',
      b: '9:1 7:1 5:2 4:1 2:1 1:1 2:1',
    },
    structure: FORM_MEDIUM,
    lead: { instrument: 'guitar', gain: 0.07 },
    accompaniment: { instrument: 'felt-piano', pattern: 'sparse-pluck', gain: 0.04 },
    bass: { instrument: 'bass', pattern: 'roots', gain: 0.044 },
    percussion: { pattern: 'shaker-eighths', gain: 0.18 },
    echoWet: 0.16,
  },

  /* Geheime Lichtung: geheimnisvoll, verwunschen, nicht düster –
     organische Ambient-Klänge, dezente Elektronik, Überraschungen. */
  {
    id: 'grove-lichtung', title: 'Die verwunschene Lichtung', world: 'secret-grove',
    bpm: 66, beatsPerBar: 5, keyLabel: 'Fis-Lydisch (5/4)', rootMidi: 66, scale: LYDIAN,
    chords: [maj7(0), maj7(7), min(9), maj7(5)],
    motifs: {
      a: '4:2 r:1 7:2 6:2 r:1 4:2',
      b: '9:2 7:1 6:2 7:3 r:2',
    },
    structure: FORM_SLOW,
    lead: { instrument: 'kalimba', gain: 0.07 },
    accompaniment: { instrument: 'guitar', pattern: 'sparse-pluck', gain: 0.038 },
    bass: { instrument: 'bass', pattern: 'pedal', gain: 0.04 },
    pad: { instrument: 'warm-pad', gain: 0.03 },
    percussion: { pattern: 'wood-sparse', gain: 0.25 },
    sparkle: { instrument: 'bell', probabilityPerBar: 0.4, gain: 0.03 },
    echoWet: 0.22,
  },
  {
    id: 'grove-quelle', title: 'Quelle im Zwielicht', world: 'secret-grove',
    bpm: 72, beatsPerBar: 4, keyLabel: 'H-Dorisch', rootMidi: 59, scale: DORIAN,
    chords: [min9(0), maj(5), maj(10), min9(7)],
    motifs: {
      a: '7:2 5:1 4:1 5:2 r:2',
      b: '9:1.5 7:.5 5:1 4:1 2:2 r:2',
    },
    structure: FORM_MEDIUM,
    lead: { instrument: 'flute', gain: 0.06 },
    accompaniment: { instrument: 'guitar', pattern: 'fingerpick', gain: 0.04 },
    bass: { instrument: 'bass', pattern: 'roots', gain: 0.042 },
    pad: { instrument: 'warm-pad', gain: 0.026 },
    percussion: { pattern: 'none', gain: 0 },
    sparkle: { instrument: 'droplet', probabilityPerBar: 0.45, gain: 0.024 },
    echoWet: 0.2,
  },
  {
    id: 'grove-feenring', title: 'Feenring', world: 'secret-grove',
    bpm: 150, beatsPerBar: 7, keyLabel: 'A-Hirajoshi (7/8)', rootMidi: 57, scale: HIRAJOSHI,
    chords: [open5(0), open5(7), open5(5), open5(10)],
    motifs: {
      a: '5:2 r:1 7:2 5:2 3:2 r:1 2:2 0:2',
      b: '10:2 7:2 5:3 7:2 5:2 3:3',
    },
    structure: FORM_MEDIUM,
    lead: { instrument: 'music-box', gain: 0.062 },
    accompaniment: { instrument: 'kalimba', pattern: 'sparse-pluck', gain: 0.04 },
    bass: { instrument: 'sub-bass', pattern: 'pedal', gain: 0.038 },
    pad: { instrument: 'glass', gain: 0.028 },
    percussion: { pattern: 'wood-sparse', gain: 0.22 },
    sparkle: { instrument: 'glockenspiel', probabilityPerBar: 0.5, gain: 0.026 },
    echoWet: 0.26,
  },

  /* Baumhaus: gemütlich, geborgen, abenteuerlich – warme Akustik,
     Gitarren/Ukulele, Hand-Percussion, verspielte Synkopen. */
  {
    id: 'treehouse-morgen', title: 'Baumhaus-Morgen', world: 'treehouse',
    bpm: 108, beatsPerBar: 4, keyLabel: 'G-Dur', rootMidi: 67, scale: MAJOR,
    chords: [maj(0), maj(5), min(9), maj(7)],
    motifs: {
      a: '4:1 7:1 5:.5 4:.5 2:1 4:1 5:1 4:1 2:1',
      b: '9:1 7:1 5:1 7:1 4:1.5 r:.5 5:1 7:1',
    },
    structure: FORM_LONG,
    lead: { instrument: 'marimba', gain: 0.075 },
    accompaniment: { instrument: 'ukulele', pattern: 'strum', gain: 0.045 },
    bass: { instrument: 'bass', pattern: 'walking-soft', gain: 0.05 },
    percussion: { pattern: 'hand-groove', gain: 0.4 },
    echoWet: 0.05,
  },
  {
    id: 'treehouse-haengematte', title: 'Hängematte', world: 'treehouse',
    bpm: 144, beatsPerBar: 6, keyLabel: 'D-Dur (6/8)', rootMidi: 62, scale: MAJOR,
    chords: [maj(0), min(9), maj(5), maj(7)],
    motifs: {
      a: '7:2 5:1 4:1 5:2 4:3 r:1 2:2',
      b: '4:2 7:1 9:1 7:2 5:2 4:1 2:1 1:2',
    },
    structure: FORM_LONG,
    lead: { instrument: 'kalimba', gain: 0.07 },
    accompaniment: { instrument: 'guitar', pattern: 'arpeggio-flow', gain: 0.05 },
    bass: { instrument: 'bass', pattern: 'roots', gain: 0.048 },
    percussion: { pattern: 'shaker-eighths', gain: 0.28 },
    echoWet: 0.07,
  },
  {
    id: 'treehouse-abenteuer', title: 'Abenteuer in der Krone', world: 'treehouse',
    bpm: 112, beatsPerBar: 4, keyLabel: 'C-Lydisch', rootMidi: 60, scale: LYDIAN,
    chords: [maj(0), maj(2), min(9), maj(7)],
    motifs: {
      a: '0:.5 4:.5 7:1 6:.5 7:.5 9:1 7:1 5:1 4:1 2:1',
      b: '11:1 9:1 7:1.5 r:.5 9:1 7:1 6:1 7:1',
    },
    structure: FORM_LONG,
    lead: { instrument: 'piano', gain: 0.08 },
    accompaniment: { instrument: 'ukulele', pattern: 'strum', gain: 0.042 },
    bass: { instrument: 'bass', pattern: 'walking-soft', gain: 0.05 },
    harmony: { probability: 0.3, degreesBelow: 2, gain: 0.35 },
    percussion: { pattern: 'hand-groove', gain: 0.38 },
    echoWet: 0.05,
  },

  /* Erinnerungswald: tiefe, langsame Holzklänge, viel Stille. */
  {
    id: 'forest-erinnerung', title: 'Erinnerung an Sommer', world: 'memory-forest',
    bpm: 58, beatsPerBar: 4, keyLabel: 'D-Äolisch', rootMidi: 62, scale: AEOLIAN,
    chords: [min9(0), maj(8), maj(3), min9(7)],
    motifs: {
      a: '7:2 r:1 5:1 4:2 r:2',
      b: '9:2 7:1 5:1 4:1 2:1 r:2',
    },
    structure: FORM_SLOW,
    lead: { instrument: 'felt-piano', gain: 0.07 },
    accompaniment: { instrument: 'guitar', pattern: 'sparse-pluck', gain: 0.036 },
    bass: { instrument: 'bass', pattern: 'pedal', gain: 0.042 },
    pad: { instrument: 'warm-pad', gain: 0.026 },
    percussion: { pattern: 'none', gain: 0 },
    echoWet: 0.18,
  },
  {
    id: 'forest-lichtung', title: 'Licht zwischen Stämmen', world: 'memory-forest',
    bpm: 66, beatsPerBar: 3, keyLabel: 'F-Dur (3/4)', rootMidi: 65, scale: MAJOR,
    chords: [maj(0), min(9), maj(5), maj(7)],
    motifs: {
      a: '4:2 2:1 4:2 r:1',
      b: '7:1 5:1 4:1 5:2 4:1',
    },
    structure: FORM_MEDIUM,
    lead: { instrument: 'flute', gain: 0.058 },
    accompaniment: { instrument: 'guitar', pattern: 'waltz', gain: 0.042 },
    bass: { instrument: 'bass', pattern: 'roots', gain: 0.045 },
    percussion: { pattern: 'none', gain: 0 },
    sparkle: { instrument: 'bell', probabilityPerBar: 0.25, gain: 0.024 },
    echoWet: 0.16,
  },
  {
    id: 'forest-moos', title: 'Moos und Stille', world: 'memory-forest',
    bpm: 54, beatsPerBar: 4, keyLabel: 'A-Moll-Pentatonik', rootMidi: 57, scale: MINOR_PENT,
    chords: [min9(0), open5(5), min9(7), open5(10)],
    motifs: {
      a: '5:2 r:2 3:1 5:1 r:2',
      b: '7:2 5:1 3:1 2:2 r:2',
    },
    structure: FORM_SLOW,
    lead: { instrument: 'kalimba', gain: 0.064 },
    accompaniment: { instrument: 'felt-piano', pattern: 'sparse-pluck', gain: 0.038 },
    bass: { instrument: 'sub-bass', pattern: 'pedal', gain: 0.04 },
    pad: { instrument: 'warm-pad', gain: 0.024 },
    percussion: { pattern: 'wood-sparse', gain: 0.18 },
    echoWet: 0.2,
  },

  /* Abendfeld: warmes Abendlicht – Rhodes/Gitarre/Besen statt
     des früheren Sägezahn-Streicherpads. */
  {
    id: 'evening-goldstunde', title: 'Goldstunde', world: 'evening-field',
    bpm: 72, beatsPerBar: 4, keyLabel: 'A-Dorisch', rootMidi: 57, scale: DORIAN,
    chords: [min9(0), maj(5), maj(10), maj(7)],
    motifs: {
      a: '7:1.5 r:.5 5:1 4:1 5:2 r:2',
      b: '9:1 7:1 5:2 4:1 2:1 1:2',
    },
    structure: FORM_MEDIUM,
    lead: { instrument: 'rhodes', gain: 0.07 },
    accompaniment: { instrument: 'guitar', pattern: 'fingerpick', gain: 0.042 },
    bass: { instrument: 'bass', pattern: 'root-fifth', gain: 0.046 },
    percussion: { pattern: 'brush-swing', gain: 0.26 },
    echoWet: 0.12,
  },
  {
    id: 'evening-feldweg', title: 'Feldweg bei Dämmerung', world: 'evening-field',
    bpm: 80, beatsPerBar: 4, keyLabel: 'E-Mixolydisch', rootMidi: 64, scale: MIXOLYDIAN,
    chords: [maj(0), maj(5), maj(-2), sus(7)],
    motifs: {
      a: '4:1 2:1 4:1 5:1 4:2 2:2',
      b: '7:1 5:1 4:1 2:1 4:1.5 r:.5 5:1 4:1',
    },
    structure: FORM_MEDIUM,
    lead: { instrument: 'guitar', gain: 0.072 },
    accompaniment: { instrument: 'rhodes', pattern: 'block-chords', gain: 0.04 },
    bass: { instrument: 'bass', pattern: 'walking-soft', gain: 0.046 },
    percussion: { pattern: 'brush-swing', gain: 0.24 },
    echoWet: 0.1,
  },
  {
    id: 'evening-grillen', title: 'Grillenchor', world: 'evening-field',
    bpm: 126, beatsPerBar: 6, keyLabel: 'C-Dur-Pentatonik (6/8)', rootMidi: 60, scale: MAJOR_PENT,
    chords: [maj(0), maj(5), min(9), maj(7)],
    motifs: {
      a: '5:2 3:1 5:1 7:2 5:3 r:1 3:2',
      b: '7:2 9:1 7:1 5:2 3:2 2:1 3:1 5:2',
    },
    structure: FORM_LONG,
    lead: { instrument: 'marimba', gain: 0.068 },
    accompaniment: { instrument: 'guitar', pattern: 'arpeggio-flow', gain: 0.044 },
    bass: { instrument: 'bass', pattern: 'roots', gain: 0.046 },
    percussion: { pattern: 'shaker-eighths', gain: 0.22 },
    sparkle: { instrument: 'bell', probabilityPerBar: 0.3, gain: 0.022 },
    echoWet: 0.09,
  },

  /* Gewächshaus: Glasharmonika/Marimba, feucht und geborgen. */
  {
    id: 'greenhouse-glas', title: 'Glas und Grün', world: 'greenhouse',
    bpm: 68, beatsPerBar: 4, keyLabel: 'E-Dur', rootMidi: 64, scale: MAJOR,
    chords: [maj7(0), min(9), maj7(5), maj7(7)],
    motifs: {
      a: '7:2 5:1 4:1 5:2 r:2',
      b: '9:1 7:1 5:2 7:1 5:1 4:2',
    },
    structure: FORM_MEDIUM,
    lead: { instrument: 'glass', gain: 0.062 },
    accompaniment: { instrument: 'marimba', pattern: 'arpeggio-up', gain: 0.04 },
    bass: { instrument: 'bass', pattern: 'roots', gain: 0.042 },
    pad: { instrument: 'warm-pad', gain: 0.024 },
    percussion: { pattern: 'none', gain: 0 },
    sparkle: { instrument: 'droplet', probabilityPerBar: 0.5, gain: 0.022 },
    echoWet: 0.18,
  },
  {
    id: 'greenhouse-farn', title: 'Farnregen', world: 'greenhouse',
    bpm: 132, beatsPerBar: 6, keyLabel: 'H-Lydisch (6/8)', rootMidi: 59, scale: LYDIAN,
    chords: [maj7(0), maj7(7), min(9), maj7(2)],
    motifs: {
      a: '7:2 6:1 7:1 9:2 7:2 5:1 4:1 5:2',
      b: '11:2 9:1 7:1 6:2 7:3 r:1 5:2',
    },
    structure: FORM_LONG,
    lead: { instrument: 'felt-piano', gain: 0.068 },
    accompaniment: { instrument: 'kalimba', pattern: 'arpeggio-flow', gain: 0.042 },
    bass: { instrument: 'bass', pattern: 'roots', gain: 0.042 },
    percussion: { pattern: 'shaker-eighths', gain: 0.16 },
    sparkle: { instrument: 'droplet', probabilityPerBar: 0.4, gain: 0.02 },
    echoWet: 0.15,
  },
  {
    id: 'greenhouse-bluete', title: 'Nächtliche Blüte', world: 'greenhouse',
    bpm: 60, beatsPerBar: 3, keyLabel: 'A-Dur (3/4)', rootMidi: 57, scale: MAJOR,
    chords: [maj7(0), maj7(5), min(9), maj7(7)],
    motifs: {
      a: '4:2 r:1 7:2 r:1',
      b: '9:1 7:1 5:1 4:2 2:1',
    },
    structure: FORM_MEDIUM,
    lead: { instrument: 'music-box', gain: 0.058 },
    accompaniment: { instrument: 'glass', pattern: 'waltz', gain: 0.036 },
    bass: { instrument: 'bass', pattern: 'roots', gain: 0.04 },
    pad: { instrument: 'warm-pad', gain: 0.022 },
    percussion: { pattern: 'none', gain: 0 },
    echoWet: 0.2,
  },

  /* Sonnenlichtung: hell, offen, akustisch. */
  {
    id: 'glade-sonne', title: 'Sonne auf der Lichtung', world: 'sunlit-glade',
    bpm: 100, beatsPerBar: 4, keyLabel: 'C-Lydisch', rootMidi: 60, scale: LYDIAN,
    chords: [maj(0), maj(2), min(9), maj(7)],
    motifs: {
      a: '4:1 7:1 9:1 7:1 6:1 7:1 4:1 5:1',
      b: '11:1 9:1 7:2 9:1 7:1 6:1 7:1',
    },
    structure: FORM_LONG,
    lead: { instrument: 'piano', gain: 0.082 },
    accompaniment: { instrument: 'guitar', pattern: 'fingerpick', gain: 0.052 },
    bass: { instrument: 'bass', pattern: 'root-fifth', gain: 0.05 },
    harmony: { probability: 0.35, degreesBelow: 2, gain: 0.38 },
    percussion: { pattern: 'shaker-eighths', gain: 0.32 },
    echoWet: 0.06,
  },
  {
    id: 'glade-schmetterling', title: 'Schmetterlingstanz', world: 'sunlit-glade',
    bpm: 156, beatsPerBar: 6, keyLabel: 'D-Dur (6/8)', rootMidi: 62, scale: MAJOR,
    chords: [maj(0), maj(7), min(9), maj(5)],
    motifs: {
      a: '7:1 9:1 7:1 5:1 4:2 5:2 4:1 2:1 4:2',
      b: '11:2 9:1 7:1 9:2 7:2 5:1 4:1 5:2',
    },
    structure: FORM_LONG,
    lead: { instrument: 'marimba', gain: 0.072 },
    accompaniment: { instrument: 'ukulele', pattern: 'arpeggio-flow', gain: 0.044 },
    bass: { instrument: 'bass', pattern: 'roots', gain: 0.048 },
    percussion: { pattern: 'hand-groove', gain: 0.3 },
    echoWet: 0.05,
  },
  {
    id: 'glade-mittag', title: 'Stiller Mittag', world: 'sunlit-glade',
    bpm: 84, beatsPerBar: 4, keyLabel: 'G-Dur', rootMidi: 67, scale: MAJOR,
    chords: [maj(0), min(9), maj(5), maj(7)],
    motifs: {
      a: '2:1 4:2 5:1 4:2 r:2',
      b: '7:1 5:1 4:1 2:1 4:2 5:2',
    },
    structure: FORM_MEDIUM,
    lead: { instrument: 'guitar', gain: 0.074 },
    accompaniment: { instrument: 'piano', pattern: 'sparse-pluck', gain: 0.04 },
    bass: { instrument: 'bass', pattern: 'root-fifth', gain: 0.046 },
    percussion: { pattern: 'wood-sparse', gain: 0.24 },
    sparkle: { instrument: 'bell', probabilityPerBar: 0.25, gain: 0.022 },
    echoWet: 0.08,
  },
];

export function piecesForWorld(world: AreaId): PieceDef[] {
  const pieces = PIECES.filter((piece) => piece.world === world);
  return pieces.length > 0
    ? pieces
    : PIECES.filter((piece) => piece.world === 'first-meadow');
}

export function pieceBarCount(piece: PieceDef): number {
  return piece.structure.length * 2;
}

/** Ungefähre Spieldauer eines Stücks in Sekunden (ohne Ritardando). */
export function pieceDurationSec(piece: PieceDef): number {
  return (pieceBarCount(piece) * piece.beatsPerBar * 60) / piece.bpm;
}

/* ------------------------------------------------------------------ */
/* Auswahl: Shuffle-Bag je Welt, nie zweimal dasselbe Stück            */
/* ------------------------------------------------------------------ */

/** Deterministischer RNG (mulberry32) für Tests und Aufführungen. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class PieceSelector {
  private readonly bags = new Map<AreaId, string[]>();
  private lastPieceId: string | null = null;

  constructor(private readonly random: () => number = Math.random) {}

  /** Nächstes Stück der Welt: zufällig, ohne unmittelbare Wiederholung. */
  next(world: AreaId): PieceDef {
    const pieces = piecesForWorld(world);
    let bag = this.bags.get(world) ?? [];
    if (bag.length === 0) {
      bag = pieces.map((piece) => piece.id);
      // Fisher-Yates mit injizierbarem Zufall.
      for (let i = bag.length - 1; i > 0; i--) {
        const j = Math.floor(this.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      // Das zuletzt gespielte Stück darf den neuen Bag nicht eröffnen.
      if (bag.length > 1 && bag[0] === this.lastPieceId) {
        [bag[0], bag[1]] = [bag[1], bag[0]];
      }
    }
    const id = bag.shift() as string;
    this.bags.set(world, bag);
    this.lastPieceId = id;
    return pieces.find((piece) => piece.id === id) ?? pieces[0];
  }

  get lastPlayedId(): string | null {
    return this.lastPieceId;
  }
}

/* ------------------------------------------------------------------ */
/* Motiv-Notation und Tonhöhen                                         */
/* ------------------------------------------------------------------ */

export interface MotifNote {
  /** Skalengrad oder null für Pause. */
  degree: number | null;
  /** Start in Schlägen ab Phrasenbeginn. */
  beat: number;
  lengthBeats: number;
  velocity: number;
}

const motifCache = new Map<string, MotifNote[]>();

export function parseMotif(notation: string): MotifNote[] {
  const cached = motifCache.get(notation);
  if (cached) return cached;
  const notes: MotifNote[] = [];
  let beat = 0;
  for (const token of notation.trim().split(/\s+/)) {
    const match = /^(-?\d+|r):([\d.]+)(?:@([\d.]+))?$/.exec(token);
    if (!match) throw new Error(`Ungültiges Motiv-Token: ${token}`);
    const length = Number(match[2]);
    notes.push({
      degree: match[1] === 'r' ? null : Number(match[1]),
      beat,
      lengthBeats: length,
      velocity: match[3] ? Number(match[3]) : 1,
    });
    beat += length;
  }
  motifCache.set(notation, notes);
  return notes;
}

export function motifLengthBeats(notation: string): number {
  return parseMotif(notation).reduce(
    (sum, note) => sum + note.lengthBeats,
    0,
  );
}

/** Skalengrad (beliebig, auch negativ) → MIDI-Ton. */
export function degreeToMidi(
  rootMidi: number,
  scale: readonly number[],
  degree: number,
): number {
  const len = scale.length;
  const octave = Math.floor(degree / len);
  const index = degree - octave * len;
  return rootMidi + octave * 12 + scale[index];
}

/* ------------------------------------------------------------------ */
/* Ereignis-Erzeugung pro Takt (pure Logik)                            */
/* ------------------------------------------------------------------ */

const SECTION_GAIN: Record<SectionId, number> = {
  intro: 0.55,
  a: 0.9,
  b: 1,
  a2: 0.95,
  outro: 0.5,
};

export function sectionForBar(piece: PieceDef, bar: number): SectionId {
  const phrase = Math.min(
    piece.structure.length - 1,
    Math.max(0, Math.floor(bar / 2)),
  );
  return piece.structure[phrase];
}

/** Tempofaktor: Intro leicht gedehnt, Outro mit Ritardando. */
export function tempoFactorForBar(piece: PieceDef, bar: number): number {
  const total = pieceBarCount(piece);
  if (bar >= total - 1) return 1.28;
  if (bar >= total - 2) return 1.14;
  if (bar === 0) return 1.06;
  return 1;
}

export function barDurationSec(piece: PieceDef, bar: number): number {
  return (
    (piece.beatsPerBar * 60 * tempoFactorForBar(piece, bar)) / piece.bpm
  );
}

function chordForBar(piece: PieceDef, bar: number): ChordDef {
  return piece.chords[bar % piece.chords.length];
}

/** Begleit-Voicing: Akkordtöne eine Oktave unter der Melodie. */
function accompanimentMidi(piece: PieceDef, chord: ChordDef, tone: number): number {
  return piece.rootMidi - 12 + chord.root + tone;
}

function accompanimentEvents(
  piece: PieceDef,
  chord: ChordDef,
  section: SectionId,
  rng: () => number,
): NoteEvent[] {
  const { pattern, instrument, gain } = piece.accompaniment;
  if (pattern === 'none' || gain <= 0) return [];
  const beats = piece.beatsPerBar;
  const tones = chord.tones;
  const density = section === 'intro' || section === 'outro' ? 0.55 : 1;
  const events: NoteEvent[] = [];
  const push = (beat: number, toneIndex: number, vel: number, dur = 1) => {
    const tone = tones[((toneIndex % tones.length) + tones.length) % tones.length];
    events.push({
      beat,
      midi: accompanimentMidi(piece, chord, tone),
      durationBeats: dur,
      velocity: Math.min(1, vel * density),
      instrument,
      role: 'accompaniment',
    });
  };
  // Voicing-Rotation pro Takt/Aufführung gegen Loop-Gefühl.
  const rotation = Math.floor(rng() * tones.length);

  switch (pattern) {
    case 'fingerpick': {
      const steps = beats * 2;
      const order = [0, 2, 1, 3, 2, 1, 2, 3];
      for (let step = 0; step < steps; step++) {
        if (section === 'intro' && step % 2 === 1) continue;
        push(step / 2, order[step % order.length] + rotation, step === 0 ? 0.85 : 0.6);
      }
      break;
    }
    case 'arpeggio-flow': {
      const order = [0, 1, 2, 3, 2, 1];
      for (let step = 0; step < beats; step++) {
        push(step, order[step % order.length] + rotation, step === 0 ? 0.8 : 0.58);
      }
      break;
    }
    case 'arpeggio-up': {
      const steps = beats * 2;
      for (let step = 0; step < steps; step++) {
        if (section === 'outro' && step % 2 === 1) continue;
        push(step / 2, step + rotation, step % beats === 0 ? 0.75 : 0.5);
      }
      break;
    }
    case 'strum': {
      const hits = [0, 0.25, 0.375, 0.625, 0.75];
      for (const fraction of hits) {
        if (section === 'intro' && fraction !== 0 && fraction !== 0.5) continue;
        tones.slice(0, 3).forEach((tone, i) => {
          events.push({
            beat: fraction * beats + i * 0.03,
            midi: accompanimentMidi(piece, chord, tone),
            durationBeats: 0.9,
            velocity: (fraction === 0 ? 0.8 : 0.55) * density,
            instrument,
            role: 'accompaniment',
          });
        });
      }
      break;
    }
    case 'block-chords': {
      for (const beat of [0, beats / 2]) {
        tones.slice(0, 3).forEach((tone) => {
          events.push({
            beat,
            midi: accompanimentMidi(piece, chord, tone),
            durationBeats: beats / 2,
            velocity: 0.55 * density,
            instrument,
            role: 'accompaniment',
          });
        });
      }
      break;
    }
    case 'sparse-pluck': {
      push(0, rotation, 0.75, 2);
      if (section !== 'outro') {
        push(beats * 0.625, rotation + 2, 0.55, 1.5);
      }
      if (rng() < 0.4 && section !== 'intro') {
        push(beats * 0.375, rotation + 1, 0.45, 1);
      }
      break;
    }
    case 'waltz': {
      for (const beat of [1, 2]) {
        if (beat >= beats) continue;
        tones.slice(1, 3).forEach((tone) => {
          events.push({
            beat,
            midi: accompanimentMidi(piece, chord, tone),
            durationBeats: 0.9,
            velocity: 0.55 * density,
            instrument,
            role: 'accompaniment',
          });
        });
      }
      break;
    }
  }
  return events;
}

function bassEvents(
  piece: PieceDef,
  chord: ChordDef,
  section: SectionId,
): NoteEvent[] {
  const { pattern, instrument } = piece.bass;
  if (pattern === 'none') return [];
  const beats = piece.beatsPerBar;
  const root = piece.rootMidi - 24 + chord.root;
  const density = section === 'intro' || section === 'outro' ? 0.7 : 1;
  const make = (beat: number, midi: number, dur: number, vel: number): NoteEvent => ({
    beat, midi, durationBeats: dur, velocity: vel * density,
    instrument, role: 'bass',
  });
  switch (pattern) {
    case 'pedal':
      return [make(0, root, beats * 1.05, 0.8)];
    case 'roots':
      return beats >= 6
        ? [make(0, root, 3, 0.85), make(3, root + 7, 3, 0.6)]
        : [make(0, root, beats, 0.85)];
    case 'root-fifth':
      return [
        make(0, root, beats / 2, 0.9),
        make(beats / 2, root + 7, beats / 2, 0.65),
      ];
    case 'walking-soft': {
      const line = [0, 7, 12, 7];
      return Array.from({ length: beats }, (_, beat) =>
        make(beat, root + line[beat % line.length], 0.95, beat === 0 ? 0.9 : 0.6),
      );
    }
  }
}

function percussionEvents(
  piece: PieceDef,
  bar: number,
  section: SectionId,
  rng: () => number,
): PercussionEvent[] {
  const { pattern } = piece.percussion;
  if (pattern === 'none' || section === 'intro' || section === 'outro') {
    return [];
  }
  const beats = piece.beatsPerBar;
  const events: PercussionEvent[] = [];
  const push = (beat: number, instrument: PercussionId, velocity: number) => {
    if (beat < beats) events.push({ beat, instrument, velocity });
  };
  switch (pattern) {
    case 'shaker-eighths': {
      const step = beats >= 6 ? 1 : 0.5;
      for (let beat = 0; beat < beats; beat += step) {
        push(beat, 'shaker', beat % 1 === 0 ? 0.55 : 0.35);
      }
      break;
    }
    case 'brush-swing': {
      const step = beats >= 6 ? 1 : 0.5;
      for (let beat = 0; beat < beats; beat += step) {
        push(beat, 'brush', beat === 0 ? 0.5 : 0.32);
      }
      if (beats === 4) {
        push(1, 'rim', 0.3);
        push(3, 'rim', 0.3);
      }
      break;
    }
    case 'hand-groove': {
      push(0, 'soft-kick', 0.8);
      if (beats >= 6) {
        push(3, 'hand-drum', 0.7);
        push(1.5, 'shaker', 0.4);
        push(4.5, 'shaker', 0.4);
      } else {
        push(2, 'soft-kick', 0.6);
        push(1, 'hand-drum', 0.65);
        push(3, 'hand-drum', 0.65);
        push(0.5, 'shaker', 0.35);
        push(2.5, 'shaker', 0.35);
        push(3.5, 'shaker', 0.45);
      }
      break;
    }
    case 'wood-sparse': {
      if (rng() < 0.75) push(0, 'woodblock', 0.5);
      if (rng() < 0.5) push(beats * 0.75, 'woodblock', 0.38);
      break;
    }
    case 'heartbeat': {
      push(0, 'soft-kick', 0.7);
      push(0.75, 'soft-kick', 0.45);
      break;
    }
  }
  // Dezentes Fill am Phrasenende (zweiter Takt), nie in jedem Takt.
  if (bar % 2 === 1 && rng() < 0.45 && pattern !== 'wood-sparse') {
    push(beats - 0.5, 'woodblock', 0.42);
    push(beats - 0.25, 'shaker', 0.4);
  }
  return events;
}

function leadEvents(
  piece: PieceDef,
  bar: number,
  section: SectionId,
  rng: () => number,
): NoteEvent[] {
  if (section === 'intro') return [];
  const motif = parseMotif(
    section === 'b' ? piece.motifs.b : piece.motifs.a,
  );
  const barStart = (bar % 2) * piece.beatsPerBar;
  const barEnd = barStart + piece.beatsPerBar;
  const octaveShift =
    section === 'b' ? (piece.bOctaveShift ?? 0) : 0;
  const events: NoteEvent[] = [];

  for (const note of motif) {
    if (note.degree === null) continue;
    if (note.beat < barStart || note.beat >= barEnd) continue;
    const beat = note.beat - barStart;
    // Outro: nur die ersten Töne der Phrase, leiser und gedehnter –
    // die Melodie verabschiedet sich statt abzubrechen.
    if (section === 'outro' && beat > piece.beatsPerBar * 0.5) continue;
    const velocity = Math.min(1, note.velocity);
    const midi =
      degreeToMidi(piece.rootMidi, piece.scale, note.degree) +
      octaveShift * 12;
    events.push({
      beat,
      midi,
      durationBeats: Math.max(0.4, note.lengthBeats * 1.15),
      velocity,
      instrument: piece.lead.instrument,
      role: 'lead',
    });
    // Ornamentik in A'/B: Vorschlagsnote oder Durchgangston,
    // pro Aufführung anders – gegen erkennbare Wiederholung.
    if (
      (section === 'a2' || section === 'b') &&
      note.lengthBeats >= 1 &&
      rng() < 0.3
    ) {
      const ornamentDegree = note.degree + (rng() < 0.5 ? 1 : -1);
      events.push({
        beat: Math.max(0, beat - 0.18),
        midi:
          degreeToMidi(piece.rootMidi, piece.scale, ornamentDegree) +
          octaveShift * 12,
        durationBeats: 0.3,
        velocity: velocity * 0.45,
        instrument: piece.lead.instrument,
        role: 'lead',
      });
    }
    if (piece.harmony && rng() < piece.harmony.probability) {
      events.push({
        beat: beat + 0.02,
        midi:
          degreeToMidi(
            piece.rootMidi,
            piece.scale,
            note.degree - piece.harmony.degreesBelow,
          ) + octaveShift * 12,
        durationBeats: Math.max(0.4, note.lengthBeats),
        velocity: velocity * piece.harmony.gain,
        instrument: piece.lead.instrument,
        role: 'harmony',
      });
    }
  }
  return events;
}

/**
 * Alle Ereignisse eines Takts. `rng` wird sequenziell konsumiert –
 * die Engine hält einen RNG pro Aufführung, Tests seeden ihn.
 * Die Sektions-Dynamik skaliert alle Velocities; die Engine
 * multipliziert zusätzlich die Instrumenten-Gains des Stücks.
 */
export function eventsForBar(
  piece: PieceDef,
  bar: number,
  rng: () => number,
): BarEvents {
  const section = sectionForBar(piece, bar);
  const chord = chordForBar(piece, bar);
  const notes: NoteEvent[] = [];

  if (piece.pad) {
    for (const tone of chord.tones.slice(0, 3)) {
      notes.push({
        beat: 0,
        midi: accompanimentMidi(piece, chord, tone) + 12,
        durationBeats: piece.beatsPerBar * 1.1,
        velocity: section === 'intro' || section === 'outro' ? 0.85 : 0.6,
        instrument: piece.pad.instrument,
        role: 'pad',
      });
    }
  }

  notes.push(...bassEvents(piece, chord, section));
  notes.push(...accompanimentEvents(piece, chord, section, rng));
  notes.push(...leadEvents(piece, bar, section, rng));

  if (piece.sparkle && rng() < piece.sparkle.probabilityPerBar) {
    const degree = 7 + Math.floor(rng() * 5);
    notes.push({
      beat: Math.floor(rng() * piece.beatsPerBar * 2) / 2,
      midi: degreeToMidi(piece.rootMidi, piece.scale, degree),
      durationBeats: 1.5,
      velocity: 0.5 + rng() * 0.3,
      instrument: piece.sparkle.instrument,
      role: 'sparkle',
    });
  }

  const sectionGain = SECTION_GAIN[section];
  // Langsamer Dynamikbogen über das ganze Stück (Atmen statt Pegel).
  const progress = bar / Math.max(1, pieceBarCount(piece) - 1);
  const arc = 0.88 + 0.18 * Math.sin(progress * Math.PI);
  for (const note of notes) {
    note.velocity = Math.min(1, note.velocity * sectionGain * arc);
  }

  return {
    notes,
    percussion: percussionEvents(piece, bar, section, rng).map((event) => ({
      ...event,
      velocity: Math.min(1, event.velocity * sectionGain * arc),
    })),
    section,
    tempoFactor: tempoFactorForBar(piece, bar),
  };
}

/** Gain-Faktor einer Rolle aus der Stückdefinition (Engine-seitig). */
export function roleGain(piece: PieceDef, role: NoteEvent['role']): number {
  switch (role) {
    case 'lead':
    case 'harmony':
      return piece.lead.gain;
    case 'accompaniment':
      return piece.accompaniment.gain;
    case 'bass':
      return piece.bass.gain;
    case 'pad':
      return piece.pad?.gain ?? 0;
    case 'sparkle':
      return piece.sparkle?.gain ?? 0;
  }
}
