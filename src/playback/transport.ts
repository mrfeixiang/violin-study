/**
 * Playback clock in "score seconds" (time at 100% tempo). Slower speeds stretch wall-clock time,
 * so rhythm stays exact and pitch is unaffected (the synth just plays the same notes longer).
 * Audio is scheduled ahead with the Web Audio clock for sample-accurate timing.
 */
import { measureBeats, Score } from '../music/types';
import { AudioEngine } from './audio';

export interface LoopRange {
  a: number; // note index
  b: number; // note index (inclusive)
}

export class Transport {
  readonly audio = new AudioEngine();
  score: Score | null = null;
  speed = 1;
  playing = false;
  metronome = true;
  melody = true;
  countIn = true;
  loop: LoopRange | null = null;
  loopOn = false;
  onStop?: () => void;

  private pos = 0;
  private anchorWall = 0;
  private anchorPos = 0;
  private scheduledUntil = 0;
  private timer: number | null = null;
  private countInUntil = -Infinity;

  setScore(score: Score) {
    this.pause();
    this.score = score;
    this.pos = 0;
    this.loop = null;
    this.loopOn = false;
  }

  get endSec(): number {
    const s = this.score;
    if (!s || !s.notes.length) return 0;
    const last = s.notes[s.notes.length - 1];
    return last.startSec + last.durSec;
  }

  loopStartSec(): number {
    return this.score && this.loop ? this.score.notes[this.loop.a].startSec : 0;
  }

  loopEndSec(): number {
    if (!this.score || !this.loop) return this.endSec;
    const n = this.score.notes[this.loop.b];
    return n.startSec + n.durSec;
  }

  /** Current position in score seconds (may be negative during a count-in). */
  position(): number {
    if (!this.playing) return this.pos;
    return this.anchorPos + (this.audio.now() - this.anchorWall) * this.speed;
  }

  inCountIn(): boolean {
    return this.playing && this.position() < this.countInUntil;
  }

  seek(sec: number) {
    const wasPlaying = this.playing;
    if (wasPlaying) this.pause();
    this.pos = sec;
    if (wasPlaying) this.play(false);
  }

  setSpeed(speed: number) {
    const p = this.position();
    this.speed = speed;
    if (this.playing) {
      this.audio.hush();
      this.anchor(p);
    } else this.pos = p;
  }

  private anchor(p: number) {
    this.anchorWall = this.audio.now() + 0.05;
    this.anchorPos = p;
    this.scheduledUntil = p;
  }

  play(withCountIn = this.countIn) {
    if (!this.score || this.playing) return;
    this.audio.ensure();
    this.audio.resume();
    if (this.loopOn && this.loop && (this.pos < this.loopStartSec() - 1e-6 || this.pos >= this.loopEndSec() - 1e-6)) {
      this.pos = this.loopStartSec();
    }
    if (this.pos >= this.endSec - 1e-3) this.pos = 0;
    this.playing = true;
    let start = this.pos;
    this.countInUntil = -Infinity;
    if (withCountIn && this.metronome) {
      const s = this.score;
      const beatSec = s.beatToSec(Math.max(0, s.secToBeat(start)) + 1) - s.beatToSec(Math.max(0, s.secToBeat(start)));
      const beats = Math.round(measureBeats(s.timeSig) / this.beatUnit());
      const unitSec = beatSec * this.beatUnit();
      this.countInUntil = start;
      start -= beats * unitSec;
      this.anchor(start);
      for (let k = 0; k < beats; k++) this.audio.click(this.wallAt(start + k * unitSec), k === 0);
      this.scheduledUntil = this.countInUntil;
    } else {
      this.anchor(start);
    }
    this.tick();
    this.timer = window.setInterval(() => this.tick(), 25);
  }

  pause() {
    if (!this.playing) return;
    this.pos = Math.max(0, this.position());
    this.playing = false;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.audio.hush();
  }

  private wallAt(scoreSec: number) {
    return this.anchorWall + (scoreSec - this.anchorPos) / this.speed;
  }

  /** Beat unit for the metronome in quarter notes (eighth for x/8, dotted quarter in compound meter). */
  beatUnit(): number {
    const ts = this.score?.timeSig ?? { num: 4, den: 4 };
    if (ts.den === 8 && ts.num % 3 === 0 && ts.num > 3) return 1.5;
    return 4 / ts.den;
  }

  private tick() {
    const s = this.score;
    if (!s || !this.playing) return;
    const p = this.position();
    const loopEnd = this.loopOn && this.loop ? this.loopEndSec() : this.endSec;
    if (p >= loopEnd) {
      if (this.loopOn && this.loop) {
        this.audio.hush();
        this.anchor(this.loopStartSec());
        this.countInUntil = -Infinity;
      } else {
        this.pause();
        this.pos = this.endSec;
        this.onStop?.();
        return;
      }
    }
    const from = this.scheduledUntil;
    const to = Math.min(this.position() + 0.2 * this.speed, loopEnd);
    if (to <= from) return;
    if (this.melody) {
      for (const n of s.notes) {
        if (n.startSec >= from - 1e-9 && n.startSec < to - 1e-9) {
          const dur = Math.min(n.durSec, loopEnd - n.startSec) / this.speed;
          this.audio.note(n.midi, this.wallAt(n.startSec), dur * 0.97);
        }
      }
    }
    if (this.metronome) {
      const unit = this.beatUnit();
      const mb = measureBeats(s.timeSig);
      const b0 = Math.ceil((s.secToBeat(Math.max(0, from)) - 1e-9) / unit);
      for (let k = b0; ; k++) {
        const beat = k * unit;
        const sec = s.beatToSec(beat);
        if (sec >= to - 1e-9) break;
        if (sec < from - 1e-9) continue;
        const rel = beat - s.pickupBeats;
        const accent = Math.abs(rel / mb - Math.round(rel / mb)) < 1e-6;
        this.audio.click(this.wallAt(sec), accent);
      }
    }
    this.scheduledUntil = to;
  }

  /** Play one note on its own (for step mode). */
  audition(i: number) {
    const s = this.score;
    if (!s || !this.melody) return;
    const ctx = this.audio.ensure();
    this.audio.resume();
    if (!ctx) return;
    this.audio.hush();
    const n = s.notes[i];
    this.audio.note(n.midi, this.audio.now() + 0.03, Math.min(1.2, n.durSec / this.speed));
  }
}
