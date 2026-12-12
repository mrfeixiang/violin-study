/**
 * Minimal Standard MIDI File (SMF type 0/1) parser, plus a monophonic melody extractor.
 * No external dependencies: we only need note on/off, tempo, time- and key-signature events.
 */
import { buildScore, RawNote } from './build';
import { Score } from './types';

interface MidiNoteEvent {
  tick: number;
  durTicks: number;
  midi: number;
  velocity: number;
  channel: number;
  track: number;
}

interface TempoEvent {
  tick: number;
  usPerQuarter: number;
}

export interface ParsedMidi {
  ppq: number;
  notes: MidiNoteEvent[];
  tempos: TempoEvent[];
  timeSig?: { num: number; den: number };
  keyFifths?: number;
  trackNames: string[];
}

class Reader {
  pos = 0;
  constructor(private view: DataView) {}
  get length() {
    return this.view.byteLength;
  }
  u8() {
    return this.view.getUint8(this.pos++);
  }
  u16() {
    const v = this.view.getUint16(this.pos);
    this.pos += 2;
    return v;
  }
  u32() {
    const v = this.view.getUint32(this.pos);
    this.pos += 4;
    return v;
  }
  str(n: number) {
    let s = '';
    for (let i = 0; i < n; i++) s += String.fromCharCode(this.u8());
    return s;
  }
  varlen() {
    let v = 0;
    for (let i = 0; i < 4; i++) {
      const b = this.u8();
      v = (v << 7) | (b & 0x7f);
      if (!(b & 0x80)) break;
    }
    return v;
  }
}

export function parseMidi(buf: ArrayBuffer): ParsedMidi {
  const r = new Reader(new DataView(buf));
  if (r.str(4) !== 'MThd') throw new Error('Not a MIDI file (missing MThd header)');
  const hdrLen = r.u32();
  r.u16(); // format
  const nTracks = r.u16();
  const division = r.u16();
  if (division & 0x8000) throw new Error('SMPTE time division is not supported');
  r.pos = 8 + hdrLen;
  const ppq = division;

  const notes: MidiNoteEvent[] = [];
  const tempos: TempoEvent[] = [];
  const trackNames: string[] = [];
  let timeSig: ParsedMidi['timeSig'];
  let keyFifths: number | undefined;

  for (let t = 0; t < nTracks && r.pos < r.length; t++) {
    const id = r.str(4);
    const len = r.u32();
    const end = r.pos + len;
    if (id !== 'MTrk') {
      r.pos = end;
      continue;
    }
    let tick = 0;
    let status = 0;
    const open = new Map<number, { tick: number; vel: number }[]>(); // key: channel*128+note
    trackNames[t] = '';
    while (r.pos < end) {
      tick += r.varlen();
      let b = r.u8();
      if (b === 0xff) {
        const type = r.u8();
        const l = r.varlen();
        const dataStart = r.pos;
        if (type === 0x51 && l === 3) {
          const us = (r.u8() << 16) | (r.u8() << 8) | r.u8();
          tempos.push({ tick, usPerQuarter: us });
        } else if (type === 0x58 && l >= 2 && !timeSig) {
          const num = r.u8();
          const den = 2 ** r.u8();
          timeSig = { num, den };
        } else if (type === 0x59 && l >= 1 && keyFifths === undefined) {
          const sf = r.u8();
          keyFifths = sf > 127 ? sf - 256 : sf;
        } else if (type === 0x03) {
          trackNames[t] = r.str(l);
        }
        r.pos = dataStart + l;
        continue;
      }
      if (b === 0xf0 || b === 0xf7) {
        r.pos += r.varlen();
        continue;
      }
      let d1: number;
      if (b & 0x80) {
        status = b;
        d1 = r.u8();
      } else {
        d1 = b; // running status
        b = status;
      }
      const kind = status & 0xf0;
      const ch = status & 0x0f;
      if (kind === 0xc0 || kind === 0xd0) continue; // one data byte
      const d2 = r.u8();
      if (kind === 0x90 && d2 > 0) {
        const k = ch * 128 + d1;
        if (!open.has(k)) open.set(k, []);
        open.get(k)!.push({ tick, vel: d2 });
      } else if (kind === 0x80 || (kind === 0x90 && d2 === 0)) {
        const k = ch * 128 + d1;
        const stack = open.get(k);
        const on = stack?.shift();
        if (on) {
          notes.push({ tick: on.tick, durTicks: Math.max(1, tick - on.tick), midi: d1, velocity: on.vel, channel: ch, track: t });
        }
      }
    }
    r.pos = end;
  }
  notes.sort((a, b) => a.tick - b.tick || b.midi - a.midi);
  tempos.sort((a, b) => a.tick - b.tick);
  return { ppq, notes, tempos, timeSig, keyFifths, trackNames };
}

/** Build a piecewise-linear beat<->seconds map from a tempo list (ticks → quarter beats). */
export function tempoMap(tempos: TempoEvent[], ppq: number) {
  const segs: { beat: number; sec: number; spb: number }[] = [];
  let sec = 0;
  let lastBeat = 0;
  let spb = 0.5; // 120 bpm default
  segs.push({ beat: 0, sec: 0, spb });
  for (const t of tempos) {
    const beat = t.tick / ppq;
    sec += (beat - lastBeat) * spb;
    spb = t.usPerQuarter / 1e6;
    lastBeat = beat;
    if (segs.length && Math.abs(segs[segs.length - 1].beat - beat) < 1e-9) segs[segs.length - 1] = { beat, sec, spb };
    else segs.push({ beat, sec, spb });
  }
  const beatToSec = (b: number) => {
    let s = segs[0];
    for (const g of segs) if (g.beat <= b) s = g;
    return s.sec + (b - s.beat) * s.spb;
  };
  const secToBeat = (x: number) => {
    let s = segs[0];
    for (const g of segs) if (g.sec <= x) s = g;
    return s.beat + (x - s.sec) / s.spb;
  };
  return { beatToSec, secToBeat, initialBpm: 60 / (segs.find((g) => g.beat === 0)?.spb ?? 0.5) };
}

export const VIOLIN_LOW = 55; // G3

/**
 * Reduce a (possibly multi-track, polyphonic) MIDI file to one violin melody:
 *  1. pick the track/channel whose notes best fit the violin range (most notes ≥ G3, then most notes);
 *  2. "skyline" reduction: at each onset keep the highest note, cut overlaps;
 *  3. if most notes are below the violin's range, transpose up by octaves.
 */
export function midiToScore(buf: ArrayBuffer, title = 'MIDI file'): Score {
  const pm = parseMidi(buf);
  const warnings: string[] = [];
  if (!pm.notes.length) throw new Error('The MIDI file contains no notes');

  const groups = new Map<string, MidiNoteEvent[]>();
  for (const n of pm.notes) {
    if (n.channel === 9) continue; // GM percussion
    const k = `${n.track}:${n.channel}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(n);
  }
  if (!groups.size) throw new Error('Only percussion found in MIDI file');
  let best: MidiNoteEvent[] = [];
  let bestScore = -Infinity;
  let bestKey = '';
  for (const [k, g] of groups) {
    const inRange = g.filter((n) => n.midi >= VIOLIN_LOW && n.midi <= 100).length;
    const score = inRange + g.length * 0.01;
    if (score > bestScore) {
      bestScore = score;
      best = g;
      bestKey = k;
    }
  }
  if (groups.size > 1) {
    const [tr, ch] = bestKey.split(':');
    const name = pm.trackNames[+tr] ? ` "${pm.trackNames[+tr]}"` : '';
    warnings.push(`Used track ${tr}${name}, channel ${+ch + 1} as the melody (${groups.size} tracks/channels found).`);
  }

  // Skyline: highest note per onset; truncate a note when the next onset starts.
  const byTick = new Map<number, MidiNoteEvent>();
  let chordCount = 0;
  for (const n of best) {
    const cur = byTick.get(n.tick);
    if (cur) chordCount++;
    if (!cur || n.midi > cur.midi) byTick.set(n.tick, n);
  }
  if (chordCount) warnings.push(`${chordCount} chord/double-stop notes dropped (kept the top voice).`);
  const mono = [...byTick.values()].sort((a, b) => a.tick - b.tick);
  for (let i = 0; i < mono.length - 1; i++) {
    const nextTick = mono[i + 1].tick;
    if (mono[i].tick + mono[i].durTicks > nextTick) mono[i] = { ...mono[i], durTicks: nextTick - mono[i].tick };
  }

  // Octave transposition if needed.
  let shift = 0;
  const lowFrac = () => mono.filter((n) => n.midi + shift < VIOLIN_LOW).length / mono.length;
  while (lowFrac() > 0.3 && shift < 36) shift += 12;
  if (shift) warnings.push(`Melody transposed up ${shift / 12} octave(s) to fit the violin range.`);
  const tooLow = mono.filter((n) => n.midi + shift < VIOLIN_LOW).length;
  if (tooLow) warnings.push(`${tooLow} note(s) below G3 cannot be played on violin and were removed.`);

  const raw: RawNote[] = mono
    .filter((n) => n.midi + shift >= VIOLIN_LOW)
    .map((n) => ({ midi: n.midi + shift, startBeat: n.tick / pm.ppq, durBeats: n.durTicks / pm.ppq }));

  // Quantize lightly to a 1/12 beat grid (handles 16ths and triplets) to clean up performed MIDI.
  const q = (x: number) => Math.round(x * 12) / 12;
  for (const n of raw) {
    n.startBeat = q(n.startBeat);
    n.durBeats = Math.max(1 / 12, q(n.durBeats));
  }
  // Drop leading silence to a whole measure boundary.
  const ts = pm.timeSig ?? { num: 4, den: 4 };
  const mb = (ts.num * 4) / ts.den;
  const first = raw.length ? raw[0].startBeat : 0;
  const offset = Math.floor(first / mb + 1e-9) * mb;
  for (const n of raw) n.startBeat -= offset;

  const tm = tempoMap(pm.tempos, pm.ppq);
  if (pm.tempos.length > 1) warnings.push('Tempo changes found; playback follows the tempo map, metronome uses beats.');
  return buildScore(raw, {
    title,
    bpm: Math.round(tm.initialBpm),
    timeSig: ts,
    keyFifths: pm.keyFifths ?? 0,
    warnings,
    beatToSec: (b) => tm.beatToSec(b + offset) - tm.beatToSec(offset),
    secToBeat: (s) => tm.secToBeat(s + tm.beatToSec(offset)) - offset,
  });
}

/** Write a simple type-0 MIDI file (used by tests and for "export MIDI"). */
export function writeMidi(
  notes: { midi: number; startBeat: number; durBeats: number }[],
  bpm = 120,
  ppq = 480,
  timeSig = { num: 4, den: 4 },
  keyFifths = 0,
): Uint8Array {
  const ev: { tick: number; data: number[] }[] = [];
  const us = Math.round(60e6 / bpm);
  ev.push({ tick: 0, data: [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255] });
  ev.push({ tick: 0, data: [0xff, 0x58, 4, timeSig.num, Math.round(Math.log2(timeSig.den)), 24, 8] });
  ev.push({ tick: 0, data: [0xff, 0x59, 2, keyFifths & 255, 0] });
  for (const n of notes) {
    ev.push({ tick: Math.round(n.startBeat * ppq), data: [0x90, n.midi, 80] });
    ev.push({ tick: Math.round((n.startBeat + n.durBeats) * ppq), data: [0x80, n.midi, 0] });
  }
  ev.sort((a, b) => a.tick - b.tick || (a.data[0] === 0x80 ? -1 : 0) - (b.data[0] === 0x80 ? -1 : 0));
  const body: number[] = [];
  let last = 0;
  const vl = (v: number) => {
    const bytes = [v & 0x7f];
    while ((v >>= 7)) bytes.unshift((v & 0x7f) | 0x80);
    return bytes;
  };
  for (const e of ev) {
    body.push(...vl(e.tick - last), ...e.data);
    last = e.tick;
  }
  body.push(0, 0xff, 0x2f, 0);
  const u32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
  return new Uint8Array([
    ...[0x4d, 0x54, 0x68, 0x64], ...u32(6), 0, 0, 0, 1, (ppq >> 8) & 255, ppq & 255,
    ...[0x4d, 0x54, 0x72, 0x6b], ...u32(body.length), ...body,
  ]);
}
