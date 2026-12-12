/** Everything a camera view needs to draw one instant of the performance. */
import { BowStep } from '../bowing/bowing';
import { Candidate } from '../fingering/model';
import { Score } from '../music/types';

export const FINGER_COLORS = ['#8a8f98', '#e4572e', '#f0a202', '#17a398', '#7b61ff'];
export const STRING_COLORS = ['#b5651d', '#c9a227', '#9aa4ad', '#d7dde3'];

export interface Frame {
  /** Index of the current (or most recent) note; -1 before the first note. */
  index: number;
  /** True while the current note is sounding (false in rests / count-in). */
  sounding: boolean;
  /** 0..1 progress through the current note. */
  progress: number;
  cand: Candidate | null;
  next: Candidate | null;
  bow: BowStep | null;
  /** Bow contact point along the bow: 0 = frog, 1 = tip. */
  bowPos: number;
  /** Bow tilt angle (degrees) seen from the side: negative = towards G, positive = towards E. */
  bowAngle: number;
  /** Which string the bow is on (fractional while crossing). */
  bowString: number;
  /** Seconds (score time) until the next note, for anticipation cues. */
  untilNext: number;
  countIn: boolean;
}

/** Bow inclination per string as seen from the scroll (≈ bridge curvature). */
export const STRING_ANGLE = [-30, -10, 10, 30];

export function noteIndexAt(score: Score, sec: number): number {
  const ns = score.notes;
  let lo = 0;
  let hi = ns.length - 1;
  if (!ns.length || sec < ns[0].startSec - 1e-6) return -1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ns[mid].startSec <= sec + 1e-6) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

export function computeFrame(
  score: Score,
  fing: Candidate[],
  bowing: BowStep[],
  sec: number,
  countIn: boolean,
): Frame {
  const i = noteIndexAt(score, sec);
  const ns = score.notes;
  if (i < 0) {
    const c = fing[0] ?? null;
    return {
      index: -1, sounding: false, progress: 0, cand: null, next: c, bow: null,
      bowPos: bowing[0]?.from ?? 0, bowAngle: STRING_ANGLE[c?.string ?? 2], bowString: c?.string ?? 2,
      untilNext: ns.length ? ns[0].startSec - sec : 0, countIn,
    };
  }
  const n = ns[i];
  const elapsed = sec - n.startSec;
  const progress = Math.max(0, Math.min(1, elapsed / Math.max(1e-6, n.durSec)));
  const sounding = elapsed < n.durSec;
  const cand = fing[i];
  const next = fing[i + 1] ?? null;
  const bow = bowing[i];
  const bowPos = bow.from + (bow.to - bow.from) * progress;
  // Anticipate string crossings: lean towards the next string during the last part of the note.
  let bowString = cand.string;
  const untilNext = i + 1 < ns.length ? ns[i + 1].startSec - sec : Infinity;
  if (next && next.string !== cand.string) {
    const lead = Math.min(0.12, n.durSec * 0.3);
    if (untilNext < lead) bowString = cand.string + (next.string - cand.string) * (1 - untilNext / lead) * 0.85;
  }
  const lo = Math.floor(bowString);
  const frac = bowString - lo;
  const bowAngle = STRING_ANGLE[lo] + (STRING_ANGLE[Math.min(3, lo + 1)] - STRING_ANGLE[lo]) * frac;
  return { index: i, sounding, progress, cand, next, bow, bowPos, bowAngle, bowString, untilNext, countIn };
}
