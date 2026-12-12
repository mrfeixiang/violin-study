import { describe, expect, it } from 'vitest';
import {
  candidatesFor,
  DEFAULT_CONFIG,
  FIRST_POSITION_CONFIG,
  greedyFingering,
  NoteInput,
  sequenceCost,
  SHIFTING_CONFIG,
  solveFingering,
  STRINGS,
  alternativesAt,
} from '../src/fingering/model';
import { melody, pitch } from '../src/music/build';

const notes = (src: string, spb = 0.5): NoteInput[] =>
  melody(src).map((r) => ({ midi: r.midi, startSec: r.startBeat * spb, durSec: r.durBeats * spb }));

const fmt = (c: { string: number; finger: number; position: number }) => `${STRINGS[c.string]}${c.finger}@${c.position}`;

describe('candidate generation', () => {
  it('G3 has exactly one way to play it: open G', () => {
    const cs = candidatesFor(pitch('G3'), SHIFTING_CONFIG);
    expect(new Set(cs.map((c) => `${c.string}/${c.finger}`))).toEqual(new Set(['0/0']));
  });

  it('A4 can be open A or 4th finger on D (first position)', () => {
    const cs = candidatesFor(pitch('A4'), FIRST_POSITION_CONFIG).map(fmt);
    expect(cs).toContain('A0@1');
    expect(cs).toContain('D4@1');
  });

  it('D5 has several solutions when shifting is allowed', () => {
    const cs = candidatesFor(pitch('D5'), SHIFTING_CONFIG).map(fmt);
    expect(cs).toContain('A3@1'); // 3rd finger, 1st position, A string
    expect(cs).toContain('A1@3'); // 1st finger, 3rd position, A string
    expect(cs.some((s) => s.startsWith('D'))).toBe(true); // also reachable high on the D string
  });

  it('notes below G3 are unplayable', () => {
    expect(candidatesFor(pitch('F3'), SHIFTING_CONFIG)).toHaveLength(0);
  });

  it('first-position mode falls back to higher positions only when unavoidable', () => {
    const cs = candidatesFor(pitch('E6'), FIRST_POSITION_CONFIG);
    expect(cs.length).toBeGreaterThan(0);
    expect(cs.every((c) => c.outOfMode)).toBe(true);
  });
});

describe('open strings', () => {
  it('all four open strings are played open', () => {
    const res = solveFingering(notes('G3:1 D4:1 A4:1 E5:1'), FIRST_POSITION_CONFIG);
    expect(res.steps.map((s) => fmt(s.candidate))).toEqual(['G0@1', 'D0@1', 'A0@1', 'E0@1']);
  });

  it('prefers the open string over the 4th finger by default…', () => {
    const res = solveFingering(notes('B4:1 E5:1 B4:1'), FIRST_POSITION_CONFIG);
    expect(fmt(res.steps[1].candidate)).toBe('E0@1');
  });

  it('…but uses 4th finger when open strings are made expensive', () => {
    const cfg = { ...FIRST_POSITION_CONFIG, openString: 1.5 };
    const res = solveFingering(notes('B4:1 E5:1 B4:1'), cfg);
    expect(fmt(res.steps[1].candidate)).toBe('A4@1');
  });
});

describe('same pitch, multiple solutions', () => {
  it('Twinkle in A major is played entirely in 1st position with standard fingers', () => {
    const res = solveFingering(notes('A4 A4 E5 E5 F#5 F#5 E5:2 D5 D5 C#5 C#5 B4 B4 A4:2'), SHIFTING_CONFIG);
    const got = res.steps.map((s) => fmt(s.candidate));
    expect(got).toEqual([
      'A0@1', 'A0@1', 'E0@1', 'E0@1', 'E1@1', 'E1@1', 'E0@1',
      'A3@1', 'A3@1', 'A2@1', 'A2@1', 'A1@1', 'A1@1', 'A0@1',
    ]);
  });

  it('chooses D5 = A string 3rd finger (1st pos) rather than shifting, in context', () => {
    const res = solveFingering(notes('B4 C#5 D5 C#5 B4'), SHIFTING_CONFIG);
    expect(fmt(res.steps[2].candidate)).toBe('A3@1');
  });

  it('in a high passage, stays on one string in one position instead of hopping', () => {
    // A5–E6 on the E string: cannot be done in 1st position; the DP should pick one position
    // that covers the whole group rather than shifting note by note.
    const res = solveFingering(notes('A5 B5 C#6 D6 C#6 B5 A5'), SHIFTING_CONFIG);
    const positions = new Set(res.steps.map((s) => s.candidate.position));
    const strings = new Set(res.steps.map((s) => s.candidate.string));
    expect(positions.size).toBe(1);
    expect(strings).toEqual(new Set([3]));
  });

  it('the "why" panel ranks the chosen candidate first', () => {
    const ns = notes('B4 C#5 D5 C#5 B4');
    const res = solveFingering(ns, SHIFTING_CONFIG);
    const alts = alternativesAt(ns, res, 2, SHIFTING_CONFIG);
    expect(alts[0].chosen).toBe(true);
    expect(alts.length).toBeGreaterThan(1);
  });
});

describe('shift cost', () => {
  const passage = 'D5 E5 F#5 G5 A5 B5 A5 G5 F#5 E5 D5';

  it('shift cost actually changes the result: higher shift cost ⇒ fewer shifts', () => {
    const countShifts = (cfg: typeof SHIFTING_CONFIG) => {
      const res = solveFingering(notes(passage), cfg);
      let n = 0;
      for (let i = 1; i < res.steps.length; i++) if (res.steps[i].candidate.position !== res.steps[i - 1].candidate.position) n++;
      return { n, res };
    };
    const cheap = countShifts({ ...SHIFTING_CONFIG, shiftBase: 0, shiftPerSemitone: 0, positionHeight: 0, stringCross: 2 });
    const pricey = countShifts({ ...SHIFTING_CONFIG, shiftBase: 20, shiftPerSemitone: 5 });
    expect(cheap.n).toBeGreaterThan(0); // free shifts + expensive crossings ⇒ it shifts to stay on one string
    expect(pricey.n).toBeLessThan(cheap.n);
    // Shift costs appear in the per-note breakdown.
    expect(cheap.res.steps.some((s) => s.parts.crossing === 0)).toBe(true);
  });

  it('a shift is cheaper on an open string / across a rest (shiftRelief)', () => {
    const cfg = { ...SHIFTING_CONFIG };
    const withRest = solveFingering(notes('G5:1 r:1 A5:1'), cfg);
    const legato = solveFingering(notes('G5:1 A5:1'), cfg);
    const shiftCost = (r: ReturnType<typeof solveFingering>) => r.steps.reduce((t, s) => t + s.parts.shift, 0);
    // Either no shift is needed or it is discounted after the rest.
    expect(shiftCost(withRest)).toBeLessThanOrEqual(shiftCost(legato));
  });

  it('first-position mode never shifts for in-range melodies', () => {
    const res = solveFingering(notes(passage), FIRST_POSITION_CONFIG);
    expect(res.steps.every((s) => s.candidate.position === 1)).toBe(true);
  });
});

describe('global DP vs greedy', () => {
  it('DP total cost is never worse than note-by-note greedy', () => {
    const passages = [
      'G3 A3 B3 C4 D4 E4 F#4 G4 A4 B4 C5 D5 E5 F#5 G5 A5 B5 C6 D6',
      'E5 B5 E5 C6 E5 D6 E5 B5',
      'A4 C#5 E5 A5 C#6 E6 C#6 A5 E5 C#5 A4',
    ];
    for (const p of passages) {
      const ns = notes(p);
      const dp = solveFingering(ns, SHIFTING_CONFIG);
      const gr = greedyFingering(ns, SHIFTING_CONFIG);
      expect(dp.totalCost).toBeLessThanOrEqual(gr.totalCost + 1e-9);
      expect(sequenceCost(ns, dp.steps.map((s) => s.candidate), SHIFTING_CONFIG)).toBeCloseTo(dp.totalCost, 6);
    }
  });

  it('DP strictly beats greedy when looking ahead matters', () => {
    // Greedy plays A5 with 4th finger in 1st position (cheapest locally) and then must shift
    // repeatedly; DP goes to a higher position once.
    const ns = notes('E5 F#5 G#5 A5 B5 C#6 D6 E6 D6 C#6 B5 A5');
    const dp = solveFingering(ns, SHIFTING_CONFIG);
    const gr = greedyFingering(ns, SHIFTING_CONFIG);
    expect(dp.totalCost).toBeLessThan(gr.totalCost);
  });

  it('default config is first-position (beginner)', () => {
    expect(DEFAULT_CONFIG.maxPosition).toBe(1);
  });
});
