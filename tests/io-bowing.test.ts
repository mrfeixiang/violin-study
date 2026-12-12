import { describe, expect, it } from 'vitest';
import { computeBowing } from '../src/bowing/bowing';
import { buildScore, melody, pitch } from '../src/music/build';
import { DEMOS } from '../src/music/demos';
import { midiToScore, writeMidi } from '../src/music/midi';
import { solveFingering, FIRST_POSITION_CONFIG } from '../src/fingering/model';
import { renderStaff } from '../src/render/staff';
import { buildPrintHtml } from '../src/ui/print';

const toBuf = (u8: Uint8Array) => u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength) as ArrayBuffer;

describe('MIDI input', () => {
  it('round-trips a melody through a type-0 MIDI file', () => {
    const raw = melody('G3:1 A3:0.5 B3:0.5 C4:2 r:1 D4:1');
    const s = midiToScore(toBuf(writeMidi(raw, 90)), 'test');
    expect(s.notes.map((n) => n.midi)).toEqual(raw.map((r) => r.midi));
    expect(s.notes.map((n) => n.startBeat)).toEqual(raw.map((r) => r.startBeat));
    expect(s.bpm).toBe(90);
    expect(s.notes[1].startSec).toBeCloseTo(60 / 90, 5);
    expect(s.notes[4].measure).toBe(1);
  });

  it('reduces chords to the top voice and transposes low melodies up', () => {
    const raw = [
      { midi: pitch('C3'), startBeat: 0, durBeats: 1 },
      { midi: pitch('E3'), startBeat: 0, durBeats: 1 },
      { midi: pitch('D3'), startBeat: 1, durBeats: 1 },
      { midi: pitch('E3'), startBeat: 2, durBeats: 1 },
    ];
    const s = midiToScore(toBuf(writeMidi(raw)), 'low');
    expect(s.notes.map((n) => n.midi)).toEqual([pitch('E4'), pitch('D4'), pitch('E4')]);
    expect(s.warnings.join(' ')).toMatch(/chord/);
    expect(s.warnings.join(' ')).toMatch(/transposed/);
  });

  it('rejects non-MIDI data', () => {
    expect(() => midiToScore(new TextEncoder().encode('hello world!!').buffer as ArrayBuffer)).toThrow();
  });
});

describe('default bowing', () => {
  it('starts down-bow and alternates', () => {
    const s = buildScore(melody('G4 A4 B4 C5 D5:4'), { title: 't', bpm: 100 });
    expect(computeBowing(s).map((b) => b.dir)).toEqual(['down', 'up', 'down', 'up', 'down']);
  });

  it('starts up-bow on a pickup', () => {
    const s = buildScore(melody('D4:1 G4:1 A4:1 B4:1 C5:1'), { title: 't', bpm: 100, pickupBeats: 1 });
    const b = computeBowing(s);
    expect(b[0].dir).toBe('up');
    expect(b[1].dir).toBe('down'); // first full measure on a down-bow
  });

  it('retakes to a down-bow on a downbeat after a rest', () => {
    // 3 notes + rest in 4/4: alternation would make the next downbeat an up-bow.
    const s = buildScore(melody('G4 A4 B4 r:1 C5:4'), { title: 't', bpm: 100 });
    const b = computeBowing(s);
    expect(b[3].dir).toBe('down');
    expect(b[3].retake).toBe(true);
  });

  it('keeps the bow between frog and tip and uses more bow for longer notes', () => {
    for (const d of DEMOS) {
      const s = d.make();
      for (const st of computeBowing(s)) {
        expect(st.from).toBeGreaterThanOrEqual(0);
        expect(st.from).toBeLessThanOrEqual(1);
        expect(st.to).toBeGreaterThanOrEqual(0);
        expect(st.to).toBeLessThanOrEqual(1);
      }
    }
    const s = buildScore(melody('G4:0.5 A4:2'), { title: 't', bpm: 100 });
    const [a, b] = computeBowing(s);
    expect(Math.abs(b.to - b.from)).toBeGreaterThan(Math.abs(a.to - a.from));
  });
});

describe('practice sheet', () => {
  it('renders every demo to SVG and printable HTML', () => {
    for (const d of DEMOS) {
      const s = d.make();
      const f = solveFingering(s.notes, FIRST_POSITION_CONFIG).steps.map((x) => x.candidate);
      const b = computeBowing(s);
      const svg = renderStaff(s, f, b, { width: 700 });
      expect(svg.match(/class="sn"/g)?.length).toBe(s.notes.length);
      const html = buildPrintHtml(s, f, b, FIRST_POSITION_CONFIG, 75);
      expect(html).toContain('<svg');
      expect(html).toContain('只用第一把位');
    }
  });
});
