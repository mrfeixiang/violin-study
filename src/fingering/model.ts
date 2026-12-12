/**
 * Left-hand fingering model for violin.
 *
 * Every note can usually be played several ways: (string, position, finger). We enumerate all
 * physically reasonable candidates per note, give each an "emission" cost (how awkward is this
 * placement by itself) and every consecutive pair a "transition" cost (shift, string crossing,
 * same-finger hops), then run a Viterbi / dynamic-programming pass over the whole melody to find the
 * sequence with minimum total cost. All weights live in `FingeringConfig` so the UI can tune them.
 */

export const STRINGS = ['G', 'D', 'A', 'E'] as const;
/** Open-string MIDI pitches: G3, D4, A4, E5. */
export const OPEN_MIDI = [55, 62, 69, 76];

/**
 * Semitone offset (above the open string) of the 1st finger's "home" spot in each position.
 * Index = position number. 1st pos: whole step above open (e.g. B on the A string),
 * 3rd pos: a fourth above open (D on the A string), etc. Follows the diatonic pattern of a major
 * scale on each string, which is how positions are taught.
 */
export const POSITION_BASE = [NaN, 2, 4, 5, 7, 9, 10, 12, 14, 15, 17];
export const MAX_POSITION = POSITION_BASE.length - 1;

/**
 * Where each finger can land relative to the 1st-finger home spot, with an intrinsic stretch cost.
 * e.g. on the A string in 1st position: 1=B♭/B, 2=C/C♯, 3=D/D♯, 4=D♯/E/(F extension).
 * Labels are Chinese teaching terms: 低/高 = low/high, 扩张 = extension.
 */
export const FINGER_SPOTS: { finger: 1 | 2 | 3 | 4; rel: number; stretch: number; label?: string }[] = [
  { finger: 1, rel: -1, stretch: 0.15, label: '低1指' },
  { finger: 1, rel: 0, stretch: 0 },
  { finger: 2, rel: 1, stretch: 0, label: '低2指' },
  { finger: 2, rel: 2, stretch: 0, label: '高2指' },
  { finger: 3, rel: 3, stretch: 0 },
  { finger: 3, rel: 4, stretch: 0.35, label: '高3指' },
  { finger: 4, rel: 4, stretch: 0.3, label: '低4指' },
  { finger: 4, rel: 5, stretch: 0 },
  { finger: 4, rel: 6, stretch: 1.6, label: '4指扩张' },
];

export interface FingeringConfig {
  /** Highest position the solver may use. 1 = "first position only" (beginner mode). */
  maxPosition: number;
  /** Cost per position above 1st, applied to every note (keeps beginners low on the fingerboard). */
  positionHeight: number;
  /** Fixed cost of any shift. */
  shiftBase: number;
  /** Extra shift cost per semitone the hand travels. */
  shiftPerSemitone: number;
  /** Multiplier (<1) on shift cost when the shift happens on an open string or across a rest. */
  shiftRelief: number;
  /** Cost per string crossed between consecutive notes. */
  stringCross: number;
  /** Extra cost when skipping over a string (crossing 2+ strings). */
  stringSkip: number;
  /** Cost of playing an open string (negative = prefer open strings, positive = avoid them). */
  openString: number;
  /** Extra cost for the 4th (weakest) finger. */
  fourthFinger: number;
  /** Multiplier on the per-spot stretch costs (low 1, high 3, extensions). */
  stretchWeight: number;
  /** Same finger plays two different pitches in a row (slide or hop). */
  sameFinger: number;
  /** Penalty for notes that need a position above maxPosition (used only when unavoidable). */
  outOfRange: number;
  /** A gap (seconds) at least this long between notes counts as time to shift. */
  restForShiftSec: number;
}

export const DEFAULT_CONFIG: FingeringConfig = {
  maxPosition: 1,
  positionHeight: 0.8,
  shiftBase: 2.0,
  shiftPerSemitone: 0.4,
  shiftRelief: 0.5,
  stringCross: 0.3,
  stringSkip: 1.0,
  openString: -0.3,
  fourthFinger: 0.4,
  stretchWeight: 1.0,
  sameFinger: 1.5,
  outOfRange: 50,
  restForShiftSec: 0.2,
};

export const FIRST_POSITION_CONFIG: FingeringConfig = { ...DEFAULT_CONFIG, maxPosition: 1 };
export const SHIFTING_CONFIG: FingeringConfig = { ...DEFAULT_CONFIG, maxPosition: 7 };

export interface Candidate {
  string: number; // 0=G 1=D 2=A 3=E
  position: number; // 1..MAX_POSITION (for open strings: where the hand is resting)
  finger: number; // 0 = open string, 1..4
  /** Semitones above the open string. */
  semis: number;
  stretch: number;
  label?: string;
  /** True when the candidate needs a position above config.maxPosition. */
  outOfMode: boolean;
}

export interface NoteInput {
  midi: number;
  startSec: number;
  durSec: number;
}

/** Enumerate every (string, position, finger) way to play `midi`. */
export function candidatesFor(midi: number, cfg: FingeringConfig): Candidate[] {
  const build = (maxPos: number): Candidate[] => {
    const out: Candidate[] = [];
    for (let s = 0; s < 4; s++) {
      const semis = midi - OPEN_MIDI[s];
      if (semis < 0) continue;
      for (let p = 1; p <= maxPos; p++) {
        const outOfMode = p > cfg.maxPosition;
        if (semis === 0) {
          out.push({ string: s, position: p, finger: 0, semis, stretch: 0, outOfMode });
          continue;
        }
        for (const spot of FINGER_SPOTS) {
          if (POSITION_BASE[p] + spot.rel === semis) {
            out.push({ string: s, position: p, finger: spot.finger, semis, stretch: spot.stretch, label: spot.label, outOfMode });
          }
        }
      }
    }
    return out;
  };
  const inMode = build(cfg.maxPosition);
  return inMode.length ? inMode : build(MAX_POSITION);
}

export interface CostParts {
  position: number;
  finger: number;
  stretch: number;
  shift: number;
  crossing: number;
  sameFinger: number;
  outOfRange: number;
}

export function emptyParts(): CostParts {
  return { position: 0, finger: 0, stretch: 0, shift: 0, crossing: 0, sameFinger: 0, outOfRange: 0 };
}

export function sumParts(p: CostParts): number {
  return p.position + p.finger + p.stretch + p.shift + p.crossing + p.sameFinger + p.outOfRange;
}

export function emissionParts(c: Candidate, cfg: FingeringConfig, into = emptyParts()): CostParts {
  into.position += cfg.positionHeight * (c.position - 1);
  into.finger += c.finger === 0 ? cfg.openString : c.finger === 4 ? cfg.fourthFinger : 0;
  into.stretch += cfg.stretchWeight * c.stretch;
  if (c.outOfMode) into.outOfRange += cfg.outOfRange;
  return into;
}

export function transitionParts(
  a: Candidate,
  b: Candidate,
  aNote: NoteInput,
  bNote: NoteInput,
  cfg: FingeringConfig,
  into = emptyParts(),
): CostParts {
  if (a.position !== b.position) {
    const dist = Math.abs(POSITION_BASE[a.position] - POSITION_BASE[b.position]);
    let cost = cfg.shiftBase + cfg.shiftPerSemitone * dist;
    const gap = bNote.startSec - (aNote.startSec + aNote.durSec);
    if (a.finger === 0 || b.finger === 0 || gap >= cfg.restForShiftSec) cost *= cfg.shiftRelief;
    into.shift += cost;
  }
  const ds = Math.abs(a.string - b.string);
  if (ds > 0) into.crossing += cfg.stringCross * ds + (ds > 1 ? cfg.stringSkip * (ds - 1) : 0);
  if (a.finger > 0 && a.finger === b.finger && aNote.midi !== bNote.midi) {
    into.sameFinger += a.string === b.string ? cfg.sameFinger : cfg.sameFinger * 0.5;
  }
  return into;
}

export interface FingeringStep {
  candidate: Candidate;
  /** Cost attributed to this note: its emission + the transition into it. */
  parts: CostParts;
  cost: number;
}

export interface FingeringResult {
  steps: FingeringStep[];
  totalCost: number;
  /** Per-note candidate lists (for the "why this fingering?" panel). */
  candidates: Candidate[][];
}

/** Global optimum over the whole melody (Viterbi). O(N · K²) with K ≈ a few dozen candidates. */
export function solveFingering(notes: NoteInput[], cfg: FingeringConfig = DEFAULT_CONFIG): FingeringResult {
  const n = notes.length;
  const cands = notes.map((x) => candidatesFor(x.midi, cfg));
  if (!n) return { steps: [], totalCost: 0, candidates: [] };
  const emit = cands.map((cs) => cs.map((c) => sumParts(emissionParts(c, cfg))));
  const best: number[][] = [emit[0].slice()];
  const back: number[][] = [emit[0].map(() => -1)];
  for (let i = 1; i < n; i++) {
    const prevC = cands[i - 1];
    const cur = cands[i];
    const row: number[] = [];
    const brow: number[] = [];
    if (!cur.length) {
      // Unplayable note (below G3): carry the previous state through unchanged.
      best.push(best[i - 1].slice());
      back.push(best[i - 1].map((_, k) => k));
      cands[i] = prevC;
      emit[i] = prevC.map(() => 0);
      continue;
    }
    for (let j = 0; j < cur.length; j++) {
      let bv = Infinity;
      let bk = 0;
      for (let k = 0; k < prevC.length; k++) {
        const v = best[i - 1][k] + sumParts(transitionParts(prevC[k], cur[j], notes[i - 1], notes[i], cfg));
        if (v < bv) {
          bv = v;
          bk = k;
        }
      }
      row.push(bv + emit[i][j]);
      brow.push(bk);
    }
    best.push(row);
    back.push(brow);
  }
  // Backtrack.
  let j = 0;
  for (let k = 1; k < best[n - 1].length; k++) if (best[n - 1][k] < best[n - 1][j]) j = k;
  const totalCost = best[n - 1][j];
  const idx: number[] = new Array(n);
  for (let i = n - 1; i >= 0; i--) {
    idx[i] = j;
    j = back[i][j];
  }
  const steps: FingeringStep[] = idx.map((k, i) => {
    const c = cands[i][k];
    const parts = emissionParts(c, cfg);
    if (i > 0) transitionParts(cands[i - 1][idx[i - 1]], c, notes[i - 1], notes[i], cfg, parts);
    return { candidate: c, parts, cost: sumParts(parts) };
  });
  return { steps, totalCost, candidates: cands };
}

/** Note-by-note greedy baseline (used in tests to show why DP matters). */
export function greedyFingering(notes: NoteInput[], cfg: FingeringConfig = DEFAULT_CONFIG): { steps: Candidate[]; totalCost: number } {
  const steps: Candidate[] = [];
  let total = 0;
  notes.forEach((note, i) => {
    let bestC: Candidate | undefined;
    let bv = Infinity;
    for (const c of candidatesFor(note.midi, cfg)) {
      const p = emissionParts(c, cfg);
      if (i > 0) transitionParts(steps[i - 1], c, notes[i - 1], note, cfg, p);
      const v = sumParts(p);
      if (v < bv) {
        bv = v;
        bestC = c;
      }
    }
    steps.push(bestC!);
    total += bv;
  });
  return { steps, totalCost: total };
}

/** Total cost of an arbitrary fingering sequence (for comparisons). */
export function sequenceCost(notes: NoteInput[], seq: Candidate[], cfg: FingeringConfig): number {
  let t = 0;
  seq.forEach((c, i) => {
    const p = emissionParts(c, cfg);
    if (i > 0) transitionParts(seq[i - 1], c, notes[i - 1], notes[i], cfg, p);
    t += sumParts(p);
  });
  return t;
}

export interface Alternative {
  candidate: Candidate;
  /** Local cost: transition from chosen previous + emission + transition to chosen next. */
  localCost: number;
  chosen: boolean;
}

/** Rank the alternatives for note i, holding its neighbours fixed (explains the DP choice). */
export function alternativesAt(notes: NoteInput[], res: FingeringResult, i: number, cfg: FingeringConfig): Alternative[] {
  const prev = i > 0 ? res.steps[i - 1].candidate : undefined;
  const next = i < notes.length - 1 ? res.steps[i + 1].candidate : undefined;
  const chosen = res.steps[i].candidate;
  const seen = new Set<string>();
  const out: Alternative[] = [];
  for (const c of res.candidates[i]) {
    // Collapse open-string candidates that only differ by resting hand position unless relevant.
    const key = `${c.string}-${c.position}-${c.finger}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const p = emissionParts(c, cfg);
    if (prev) transitionParts(prev, c, notes[i - 1], notes[i], cfg, p);
    if (next) transitionParts(c, next, notes[i], notes[i + 1], cfg, p);
    out.push({ candidate: c, localCost: sumParts(p), chosen: c === chosen });
  }
  return out.sort((a, b) => a.localCost - b.localCost);
}

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
export function roman(n: number): string {
  return ROMAN[n] ?? String(n);
}

export function ordinalPosition(n: number): string {
  const s = n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th';
  return `${n}${s} position`;
}

export function describeCandidate(c: Candidate): string {
  if (c.finger === 0) return `open ${STRINGS[c.string]}`;
  return `${STRINGS[c.string]} string, finger ${c.finger}${c.label ? ` (${c.label})` : ''}, ${ordinalPosition(c.position)}`;
}
