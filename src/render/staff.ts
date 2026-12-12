/**
 * Minimal treble-staff engraver (SVG string) with fingering, string, position and bowing marks.
 * Used both for the on-screen score and the printable practice sheet. Deliberately simple:
 * one note per stem (no beams), rests fill gaps, notes are not split across barlines.
 */
import { BowStep } from '../bowing/bowing';
import { Candidate, roman, STRINGS } from '../fingering/model';
import { measureBeats, Score, spell } from '../music/types';
import { FINGER_COLORS } from './frame';

export interface StaffOptions {
  width: number;
  highlight?: number;
  loop?: { a: number; b: number } | null;
  color?: boolean;
  /** Show the string letter under every note (otherwise only when it changes). */
  everyString?: boolean;
}

const SP = 9; // staff line spacing
const SHARP_ORDER = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B (letter indices)
const FLAT_ORDER = [6, 2, 5, 1, 4, 0, 3]; // B E A D G C F

interface Ev {
  kind: 'note' | 'rest';
  beat: number;
  dur: number;
  idx: number; // note index or -1
}

function durGlyph(d: number): { base: 'w' | 'h' | 'q' | 'e' | 's'; dot: boolean } {
  const tbl: [number, 'w' | 'h' | 'q' | 'e' | 's', boolean][] = [
    [4, 'w', false], [3, 'h', true], [2, 'h', false], [1.5, 'q', true], [1, 'q', false],
    [0.75, 'e', true], [0.5, 'e', false], [0, 's', false],
  ];
  for (const [min, base, dot] of tbl) if (d >= min - 1e-6) return { base, dot };
  return { base: 's', dot: false };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function renderStaff(score: Score, fing: Candidate[], bows: BowStep[], opts: StaffOptions): string {
  const ts = score.timeSig;
  const mb = measureBeats(ts);
  const pickup = score.pickupBeats;
  const notes = score.notes;
  const nMeasures = notes.length ? notes[notes.length - 1].measure + 1 : 1;
  const mStart = (m: number) => (pickup > 0 ? (m === 0 ? 0 : pickup + (m - 1) * mb) : m * mb);
  const mLen = (m: number) => (pickup > 0 && m === 0 ? pickup : mb);

  // Build per-measure event lists (notes + filler rests).
  const measures: Ev[][] = [];
  for (let m = 0; m < nMeasures; m++) measures.push([]);
  notes.forEach((n, i) => measures[n.measure].push({ kind: 'note', beat: n.startBeat, dur: n.durBeats, idx: i }));
  for (let m = 0; m < nMeasures; m++) {
    const evs = measures[m].sort((a, b) => a.beat - b.beat);
    const filled: Ev[] = [];
    let t = mStart(m);
    const end = mStart(m) + mLen(m);
    const pushRest = (from: number, to: number) => {
      let x = from;
      while (to - x > 0.24) {
        const d = [4, 2, 1, 0.5, 0.25].find((v) => v <= to - x + 1e-6 && Math.abs(((x - mStart(m)) / v) % 1) < 1e-6) ?? 0.25;
        filled.push({ kind: 'rest', beat: x, dur: d, idx: -1 });
        x += d;
      }
    };
    for (const e of evs) {
      if (e.beat > t + 0.24) pushRest(t, e.beat);
      filled.push(e);
      t = Math.max(t, e.beat + e.dur);
    }
    if (end > t + 0.24 && m < nMeasures - 1) pushRest(t, end);
    measures[m] = filled;
  }

  const evW = (e: Ev) => 26 + 20 * Math.sqrt(Math.min(4, e.dur));
  const mWidth = measures.map((evs) => 14 + evs.reduce((a, e) => a + evW(e), 0));

  // Key signature.
  const kf = score.keyFifths;
  const keyLetters = kf > 0 ? SHARP_ORDER.slice(0, kf) : kf < 0 ? FLAT_ORDER.slice(0, -kf) : [];
  const keyAlter = (letter: number) => (keyLetters.includes(letter) ? (kf > 0 ? 1 : -1) : 0);
  const headerW = (first: boolean) => 38 + keyLetters.length * 9 + (first ? 26 : 0);

  // Line breaking.
  const W = opts.width;
  const lines: number[][] = [];
  let cur: number[] = [];
  let used = headerW(true);
  for (let m = 0; m < nMeasures; m++) {
    if (cur.length && used + mWidth[m] > W - 10) {
      lines.push(cur);
      cur = [];
      used = headerW(false);
    }
    cur.push(m);
    used += mWidth[m];
  }
  if (cur.length) lines.push(cur);

  const LINE_H = 178;
  const topPad = 80; // room for bow marks + fingerings (high ledger-line notes push them up)
  const H = lines.length * LINE_H + 30;
  const out: string[] = [];
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" class="staff-svg" font-family="ui-sans-serif, system-ui, -apple-system, 'Helvetica Neue', sans-serif">`);

  let prevString = -1;
  let prevPos = -1;
  lines.forEach((ms, li) => {
    const top = li * LINE_H + topPad; // y of top staff line
    const bottom = top + 4 * SP; // E4 line
    const yOf = (d: number) => bottom - (d - 30) * (SP / 2); // d = diatonic index (E4 = 30)
    // Stretch measures to fill the line (except a short last line).
    const natural = ms.reduce((a, m) => a + mWidth[m], 0);
    const avail = W - 10 - headerW(li === 0);
    const stretch = li === lines.length - 1 && natural < avail * 0.7 ? 1 : avail / natural;

    // Staff lines.
    for (let k = 0; k < 5; k++) out.push(`<line x1="4" x2="${W - 6}" y1="${top + k * SP}" y2="${top + k * SP}" stroke="currentColor" stroke-width="1" opacity="0.8"/>`);
    // Clef, key, time.
    out.push(`<text x="6" y="${bottom + 9}" font-size="${SP * 5.2}" fill="currentColor" font-family="'Apple Symbols','Noto Music','Segoe UI Symbol',serif">𝄞</text>`);
    let x = 40;
    keyLetters.forEach((L) => {
      // Sharps: F5 C5 G5 D5 A4 E5 B4 positions on treble staff; flats: B4 E5 A4 D5 G4 C5 F4.
      const sharpD = [38, 35, 39, 36, 33, 37, 34];
      const flatD = [34, 37, 33, 36, 32, 35, 31];
      const order = kf > 0 ? SHARP_ORDER : FLAT_ORDER;
      const d = (kf > 0 ? sharpD : flatD)[order.indexOf(L)];
      out.push(`<text x="${x}" y="${yOf(d) + 4}" font-size="15" fill="currentColor" text-anchor="middle">${kf > 0 ? '♯' : '♭'}</text>`);
      x += 9;
    });
    if (li === 0) {
      out.push(`<text x="${x + 8}" y="${top + 2 * SP - 1}" font-size="17" font-weight="800" text-anchor="middle" fill="currentColor">${ts.num}</text>`);
      out.push(`<text x="${x + 8}" y="${top + 4 * SP - 1}" font-size="17" font-weight="800" text-anchor="middle" fill="currentColor">${ts.den}</text>`);
      x += 26;
      out.push(`<text x="6" y="${top - 62}" font-size="12" fill="currentColor" opacity="0.75">♩ = ${score.bpm}</text>`);
    }
    x += 6;
    if (li > 0) out.push(`<text x="4" y="${top - 10}" font-size="10" fill="currentColor" opacity="0.6">${ms[0] + (pickup > 0 ? 0 : 1)}</text>`);

    for (const m of ms) {
      const mx0 = x;
      const accState = new Map<string, number>();
      for (const e of measures[m]) {
        const ew = evW(e) * stretch;
        const nx = x + 10;
        if (e.kind === 'rest') {
          const g = durGlyph(e.dur);
          if (g.base === 'w' || g.base === 'h') {
            const ry = g.base === 'w' ? top + SP : top + 2 * SP - 4;
            out.push(`<rect x="${nx - 5}" y="${ry}" width="11" height="4.5" fill="currentColor"/>`);
          } else {
            // Drawn as paths so they do not depend on music-font support.
            const my = top + 2 * SP;
            if (g.base === 'q') {
              out.push(`<path d="M${nx - 2} ${my - 13} l5 6 l-5 5 l5 6 q-7 -2 -3 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round"/>`);
            } else {
              const flags = g.base === 'e' ? 1 : 2;
              out.push(`<line x1="${nx + 3}" y1="${my - 6}" x2="${nx - 2}" y2="${my + 10}" stroke="currentColor" stroke-width="1.4"/>`);
              for (let k = 0; k < flags; k++) out.push(`<circle cx="${nx - 2 + k * -1.5}" cy="${my - 5 + k * 6}" r="2.2" fill="currentColor"/><path d="M${nx - 2 + k * -1.5} ${my - 4 + k * 6} q3 1 ${5 - k * 1.5} -2" fill="none" stroke="currentColor" stroke-width="1.3"/>`);
            }
          }
          x += ew;
          continue;
        }
        const i = e.idx;
        const n = notes[i];
        const sp = spell(n.midi, kf);
        const d = sp.letter + 7 * sp.octave;
        const y = yOf(d);
        const g = durGlyph(n.durBeats);
        const inLoop = opts.loop && i >= opts.loop.a && i <= opts.loop.b;
        const hl = opts.highlight === i;
        out.push(`<g class="sn" data-idx="${i}">`);
        out.push(`<rect x="${nx - 13}" y="${top - 76}" width="26" height="${4 * SP + 120}" rx="5" fill="${hl ? 'rgba(37,99,235,0.18)' : inLoop ? 'rgba(16,185,129,0.10)' : 'transparent'}"/>`);
        // Ledger lines.
        for (let L = 28; L >= d; L -= 2) out.push(`<line x1="${nx - 8}" x2="${nx + 8}" y1="${yOf(L)}" y2="${yOf(L)}" stroke="currentColor"/>`);
        for (let L = 40; L <= d; L += 2) out.push(`<line x1="${nx - 8}" x2="${nx + 8}" y1="${yOf(L)}" y2="${yOf(L)}" stroke="currentColor"/>`);
        // Accidental.
        const key = `${sp.letter}/${sp.octave}`;
        const current = accState.has(key) ? accState.get(key)! : keyAlter(sp.letter);
        if (sp.alter !== current) {
          const ch = sp.alter === 1 ? '♯' : sp.alter === -1 ? '♭' : '♮';
          out.push(`<text x="${nx - 12}" y="${y + 5}" font-size="14" text-anchor="middle" fill="currentColor">${ch}</text>`);
          accState.set(key, sp.alter);
        }
        // Head.
        const hollow = g.base === 'w' || g.base === 'h';
        out.push(`<ellipse cx="${nx}" cy="${y}" rx="5.6" ry="4.1" transform="rotate(-20 ${nx} ${y})" fill="${hollow ? 'none' : 'currentColor'}" stroke="currentColor" stroke-width="${hollow ? 1.6 : 1}"/>`);
        if (g.dot) out.push(`<circle cx="${nx + 9}" cy="${d % 2 === 0 ? y - SP / 2 : y}" r="1.7" fill="currentColor"/>`);
        // Stem + flags.
        if (g.base !== 'w') {
          const up = d < 34;
          const sx = up ? nx + 5.2 : nx - 5.2;
          const sy2 = up ? y - 3.3 * SP : y + 3.3 * SP;
          out.push(`<line x1="${sx}" x2="${sx}" y1="${y}" y2="${sy2}" stroke="currentColor" stroke-width="1.2"/>`);
          const flags = g.base === 'e' ? 1 : g.base === 's' ? 2 : 0;
          for (let k = 0; k < flags; k++) {
            const fy = sy2 + (up ? k * 6 : -k * 6);
            out.push(`<path d="M${sx} ${fy} q 7 ${up ? 6 : -6} 5 ${up ? 14 : -14}" fill="none" stroke="currentColor" stroke-width="1.5"/>`);
          }
        }
        // Annotations: bow mark (top), finger (above staff), string/position (below).
        const c = fing[i];
        const b = bows[i];
        const color = opts.color !== false;
        const fc = color ? FINGER_COLORS[c.finger] : 'currentColor';
        const fy = Math.min(top - 14, y - 16);
        const by = Math.min(top - 42, fy - 22);
        if (b) {
          if (b.dir === 'down') out.push(`<path d="M${nx - 5} ${by + 5} V${by - 3} H${nx + 5} V${by + 5}" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="${nx - 5}" y="${by - 4.5}" width="10" height="2.6" fill="currentColor"/>`);
          else out.push(`<path d="M${nx - 4} ${by - 4} L${nx} ${by + 5} L${nx + 4} ${by - 4}" fill="none" stroke="currentColor" stroke-width="1.6"/>`);
          if (b.retake) out.push(`<text x="${nx - 11}" y="${by + 4}" font-size="10" fill="currentColor">,</text>`);
        }
        out.push(`<text x="${nx}" y="${fy}" font-size="13" font-weight="800" text-anchor="middle" fill="${fc}">${c.finger}</text>`);
        const showStr = opts.everyString || c.string !== prevString;
        const ly = Math.max(bottom + 22, y + 22 + (d < 34 ? 0 : 3.3 * SP - 10));
        if (showStr) out.push(`<text x="${nx}" y="${ly}" font-size="11" font-weight="700" text-anchor="middle" fill="currentColor" opacity="0.8">${STRINGS[c.string]}</text>`);
        if (c.position !== prevPos && prevPos !== -1) {
          const upShift = c.position > prevPos;
          out.push(`<text x="${nx}" y="${ly + 14}" font-size="11" font-weight="800" text-anchor="middle" fill="${color ? '#d97706' : 'currentColor'}">${upShift ? '↑' : '↓'}${roman(c.position)}</text>`);
        } else if (i === 0 && c.position > 1) {
          out.push(`<text x="${nx}" y="${ly + 14}" font-size="11" font-weight="800" text-anchor="middle" fill="currentColor">${roman(c.position)}</text>`);
        }
        prevString = c.string;
        prevPos = c.position;
        out.push('</g>');
        x += ew;
      }
      // Pad short measures (pickup) a little, then barline.
      x = Math.max(x, mx0 + 20);
      const last = m === nMeasures - 1;
      out.push(`<line x1="${x}" x2="${x}" y1="${top}" y2="${bottom}" stroke="currentColor" stroke-width="${last ? 1 : 1.1}"/>`);
      if (last) out.push(`<rect x="${x + 3}" y="${top}" width="4" height="${4 * SP}" fill="currentColor"/>`);
      x += 4;
    }
  });
  out.push('</svg>');
  return out.join('');
}

export function escapeHtml(s: string) {
  return esc(s);
}
