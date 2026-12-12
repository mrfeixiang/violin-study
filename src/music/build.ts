import { assignMeasures, constantTempo, Note, Score, TimeSignature } from './types';

export interface RawNote {
  midi: number;
  startBeat: number;
  durBeats: number;
}

export interface BuildOptions {
  title: string;
  bpm: number;
  timeSig?: TimeSignature;
  keyFifths?: number;
  pickupBeats?: number;
  warnings?: string[];
  beatToSec?: (b: number) => number;
  secToBeat?: (s: number) => number;
}

/** Turn raw (beat-based) notes into a Score with seconds and measure numbers. */
export function buildScore(raw: RawNote[], opts: BuildOptions): Score {
  const timeSig = opts.timeSig ?? { num: 4, den: 4 };
  const tempo = opts.beatToSec && opts.secToBeat
    ? { beatToSec: opts.beatToSec, secToBeat: opts.secToBeat }
    : constantTempo(opts.bpm);
  const sorted = [...raw].sort((a, b) => a.startBeat - b.startBeat);
  const notes: Note[] = sorted.map((r) => {
    const startSec = tempo.beatToSec(r.startBeat);
    return {
      midi: r.midi,
      startBeat: r.startBeat,
      durBeats: r.durBeats,
      startSec,
      durSec: tempo.beatToSec(r.startBeat + r.durBeats) - startSec,
      measure: 0,
      beatInMeasure: 0,
    };
  });
  const pickupBeats = opts.pickupBeats ?? 0;
  assignMeasures(notes, timeSig, pickupBeats);
  const last = notes[notes.length - 1];
  return {
    title: opts.title,
    bpm: opts.bpm,
    timeSig,
    keyFifths: opts.keyFifths ?? 0,
    pickupBeats,
    notes,
    warnings: opts.warnings ?? [],
    ...tempo,
    totalBeats: last ? last.startBeat + last.durBeats : 0,
  };
}

const LETTER_PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Parse "C#4", "Bb3", "E5" → MIDI. */
export function pitch(name: string): number {
  const m = /^([A-Ga-g])([#b]?)(-?\d)$/.exec(name.trim());
  if (!m) throw new Error(`Bad pitch name: ${name}`);
  const pc = LETTER_PC[m[1].toUpperCase()] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  return (parseInt(m[3], 10) + 1) * 12 + pc;
}

/**
 * Tiny melody DSL used for demos and tests: "G3:1 A3:1 B3:2 r:1 ..." where the number is the
 * duration in quarter beats and "r" is a rest.
 */
export function melody(src: string, startBeat = 0): RawNote[] {
  const out: RawNote[] = [];
  let t = startBeat;
  for (const tok of src.trim().split(/\s+/)) {
    const [p, d] = tok.split(':');
    const dur = d ? parseFloat(d) : 1;
    if (p !== 'r') out.push({ midi: pitch(p), startBeat: t, durBeats: dur });
    t += dur;
  }
  return out;
}
