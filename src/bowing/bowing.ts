/**
 * Default bowing ("separate bows", détaché) for a single melody line.
 *
 * Rules, in order:
 *  1. Every note gets its own bow, alternating down (∏) / up (V).
 *  2. A piece starting on a downbeat starts down-bow; a pickup (anacrusis) starts up-bow so the
 *     first full measure starts down-bow.
 *  3. "Down-bow on the downbeat": when alternation would put an up-bow on the first beat of a
 *     measure and there is a rest (or a long-enough note) just before it, we lift and *retake* the
 *     bow so the downbeat is down-bow again. Without a rest we keep alternating (no forced
 *     hooking — slurs are not inferred from MIDI).
 *  4. After any rest ≥ 1 beat we also restart down-bow on the next downbeat.
 *
 * Bow travel: each note uses an amount of bow proportional to its duration
 * (`beatsPerFullBow` beats ≈ whole bow), clamped to [minBow, 1]. The bow position (0 = frog,
 * 1 = tip) is tracked so the animation shows the bow moving and long notes using more bow.
 */
import { Note, measureBeats, Score } from '../music/types';

export type BowDir = 'down' | 'up';

export interface BowStep {
  dir: BowDir;
  /** Bow position at note start / end (0 = frog, 1 = tip). */
  from: number;
  to: number;
  /** True when the bow is lifted and retaken before this note. */
  retake: boolean;
  /** Why this direction was chosen (shown in the UI). */
  reason: string;
}

export interface BowingConfig {
  beatsPerFullBow: number;
  minBow: number;
  /** Retake to get down-bow on a downbeat when the gap before it is at least this many beats. */
  retakeGapBeats: number;
}

export const DEFAULT_BOWING: BowingConfig = { beatsPerFullBow: 2, minBow: 0.18, retakeGapBeats: 0.5 };

export function computeBowing(score: Score, cfg: BowingConfig = DEFAULT_BOWING): BowStep[] {
  const notes = score.notes;
  const out: BowStep[] = [];
  const mb = measureBeats(score.timeSig);
  let pos = 0; // frog
  notes.forEach((n, i) => {
    const prev: Note | undefined = notes[i - 1];
    const onDownbeat = Math.abs(n.beatInMeasure) < 1e-6 && !(score.pickupBeats > 0 && n.measure === 0);
    let dir: BowDir;
    let retake = false;
    let reason: string;
    if (!prev) {
      const pickup = score.pickupBeats > 0 || n.beatInMeasure > 1e-6;
      dir = pickup ? 'up' : 'down';
      reason = pickup ? '弱起（pickup）：用上弓开始，让第一个强拍落在下弓' : '乐曲从强拍开始：下弓';
    } else {
      const alt: BowDir = out[i - 1].dir === 'down' ? 'up' : 'down';
      const gap = n.startBeat - (prev.startBeat + prev.durBeats);
      if (onDownbeat && alt === 'up' && gap >= cfg.retakeGapBeats - 1e-6) {
        dir = 'down';
        retake = true;
        reason = '休止后的强拍：抬弓重拉，回到下弓';
      } else if (gap >= Math.min(mb, 1) - 1e-6 && onDownbeat) {
        dir = 'down';
        retake = alt !== 'down';
        reason = '较长休止后重新从下弓开始';
      } else {
        dir = alt;
        reason = onDownbeat
          ? dir === 'down'
            ? '分弓交替；正好在强拍上是下弓'
            : '分弓交替（强拍落在上弓——老师可能会在这里加连弓或勾弓）'
          : '分弓交替（détaché 分弓）';
      }
    }
    const amount = Math.min(1 - 0.02, Math.max(cfg.minBow, n.durBeats / cfg.beatsPerFullBow));
    if (retake) pos = dir === 'down' ? 0.05 : 0.95;
    else if (i > 0) {
      // After a short rest the player can re-centre the bow a little.
      const gap = n.startBeat - (notes[i - 1].startBeat + notes[i - 1].durBeats);
      if (gap > 0.25) pos = dir === 'down' ? Math.min(pos, 0.3) : Math.max(pos, 0.7);
    }
    let from = pos;
    let to: number;
    if (dir === 'down') {
      if (from + amount > 1) from = Math.max(0, 1 - amount); // ran out of bow: start nearer the frog
      to = from + amount;
    } else {
      if (from - amount < 0) from = Math.min(1, amount);
      to = from - amount;
    }
    out.push({ dir, from, to, retake, reason });
    pos = to;
  });
  return out;
}
