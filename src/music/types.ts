/** A single melody note. Times are in quarter-note beats and in seconds (at 100% speed). */
export interface Note {
  /** MIDI pitch number (60 = C4). */
  midi: number;
  /** Onset in quarter-note beats from the start of the piece. */
  startBeat: number;
  /** Duration in quarter-note beats. */
  durBeats: number;
  /** Onset in seconds at the written tempo. */
  startSec: number;
  /** Duration in seconds at the written tempo. */
  durSec: number;
  /** 0-based measure index (measure 0 may be a pickup). */
  measure: number;
  /** Offset from the start of its measure, in quarter-note beats. */
  beatInMeasure: number;
}

export interface TimeSignature {
  num: number;
  den: number;
}

export interface Score {
  title: string;
  /** Initial tempo, quarter notes per minute (only used for display / metronome when there is one tempo). */
  bpm: number;
  timeSig: TimeSignature;
  /** Key signature in fifths (-7..7); used for note spelling. */
  keyFifths: number;
  /** Length of the pickup (anacrusis) in quarter beats; 0 when the piece starts on a downbeat. */
  pickupBeats: number;
  notes: Note[];
  /** Messages about how the input was interpreted (track chosen, notes dropped, transposition...). */
  warnings: string[];
  /** Map quarter-beat -> seconds (piecewise linear tempo map). */
  beatToSec: (beat: number) => number;
  secToBeat: (sec: number) => number;
  /** Total length in beats (end of last note). */
  totalBeats: number;
}

export const NOTE_NAMES_SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
export const NOTE_NAMES_FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];

/** Spelled pitch: letter index (0=C..6=B), accidental (-1,0,1), octave. */
export interface Spelling {
  letter: number;
  alter: number;
  octave: number;
}

const SHARP_SPELL: [number, number][] = [
  [0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0],
];
const FLAT_SPELL: [number, number][] = [
  [0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0],
];

export function spell(midi: number, keyFifths = 0): Spelling {
  const pc = ((midi % 12) + 12) % 12;
  const [letter, alter] = (keyFifths < 0 ? FLAT_SPELL : SHARP_SPELL)[pc];
  const octave = Math.floor(midi / 12) - 1;
  return { letter, alter, octave };
}

export function noteName(midi: number, keyFifths = 0): string {
  const s = spell(midi, keyFifths);
  const acc = s.alter === 1 ? '♯' : s.alter === -1 ? '♭' : '';
  return 'CDEFGAB'[s.letter] + acc + s.octave;
}

/** Build a constant-tempo beat/sec mapping. */
export function constantTempo(bpm: number): Pick<Score, 'beatToSec' | 'secToBeat'> {
  const spb = 60 / bpm;
  return { beatToSec: (b) => b * spb, secToBeat: (s) => s / spb };
}

/** Measure length in quarter beats. */
export function measureBeats(ts: TimeSignature): number {
  return (ts.num * 4) / ts.den;
}

/** Fill in measure/beatInMeasure for notes given a pickup length. */
export function assignMeasures(notes: Note[], ts: TimeSignature, pickupBeats: number): void {
  const mb = measureBeats(ts);
  for (const n of notes) {
    const eps = 1e-6;
    if (pickupBeats > 0 && n.startBeat < pickupBeats - eps) {
      n.measure = 0;
      n.beatInMeasure = n.startBeat + (mb - pickupBeats);
    } else {
      const b = n.startBeat - pickupBeats;
      const m = Math.floor(b / mb + eps);
      n.measure = m + (pickupBeats > 0 ? 1 : 0);
      n.beatInMeasure = Math.max(0, b - m * mb);
    }
  }
}
