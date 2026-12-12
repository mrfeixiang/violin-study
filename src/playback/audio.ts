/** Tiny Web Audio synth: a bowed-string-ish tone for the melody and a click for the metronome. */
export class AudioEngine {
  ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private live = new Set<AudioScheduledSourceNode>();
  melodyVolume = 0.5;
  clickVolume = 0.6;

  ensure(): AudioContext | null {
    if (this.ctx) return this.ctx;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(this.ctx.destination);
    return this.ctx;
  }

  /**
   * The transport runs on the page clock (performance.now) so the animation keeps moving even if
   * the audio device is suspended or unavailable. Audio events are converted to the AudioContext
   * clock with a measured offset (getOutputTimestamp gives a precise pair of both clocks).
   */
  now(): number {
    return performance.now() / 1000;
  }

  private offset: number | null = null;

  /** Convert a page-clock time (seconds) to AudioContext time. */
  toCtx(wall: number): number {
    const ctx = this.ctx!;
    let est: number;
    const ts = ctx.getOutputTimestamp?.();
    if (ts && ts.contextTime && ts.performanceTime) est = ts.contextTime - ts.performanceTime / 1000;
    else est = ctx.currentTime - performance.now() / 1000;
    if (this.offset === null || Math.abs(est - this.offset) > 0.03) this.offset = est;
    return Math.max(ctx.currentTime, wall + this.offset);
  }

  resume() {
    if (this.ctx?.state === 'suspended') void this.ctx.resume();
  }

  private track(n: AudioScheduledSourceNode) {
    this.live.add(n);
    n.onended = () => this.live.delete(n);
  }

  /** Stop everything that was scheduled (used on seek / pause). */
  hush() {
    for (const n of this.live) {
      try {
        n.stop();
      } catch {
        /* already stopped */
      }
    }
    this.live.clear();
  }

  note(midi: number, wallWhen: number, dur: number) {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.melodyVolume <= 0) return;
    const when = this.toCtx(wallWhen);
    const f = 440 * 2 ** ((midi - 69) / 12);
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = f;
    const osc2 = ctx.createOscillator();
    osc2.type = 'triangle';
    osc2.frequency.value = f;
    // Gentle delayed vibrato, like a player settling into the note.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 5.5;
    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(0, when);
    lfoGain.gain.linearRampToValueAtTime(f * 0.004, when + Math.min(0.3, dur * 0.6));
    lfo.connect(lfoGain);
    lfoGain.connect(osc.frequency);
    lfoGain.connect(osc2.frequency);
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = Math.min(6000, f * 6);
    filt.Q.value = 0.8;
    const g = ctx.createGain();
    const peak = 0.16 * this.melodyVolume;
    const end = when + Math.max(0.06, dur);
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.035);
    g.gain.setValueAtTime(peak * 0.85, Math.max(when + 0.04, end - 0.06));
    g.gain.linearRampToValueAtTime(0, end);
    osc.connect(filt);
    osc2.connect(filt);
    filt.connect(g);
    g.connect(this.master);
    for (const o of [osc, osc2, lfo]) {
      o.start(when);
      o.stop(end + 0.02);
      this.track(o);
    }
  }

  click(wallWhen: number, accent: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.master || this.clickVolume <= 0) return;
    const when = this.toCtx(wallWhen);
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = accent ? 1760 : 1175;
    const g = ctx.createGain();
    const v = (accent ? 0.35 : 0.22) * this.clickVolume;
    g.gain.setValueAtTime(v, when);
    g.gain.exponentialRampToValueAtTime(0.0001, when + 0.04);
    osc.connect(g);
    g.connect(this.master);
    osc.start(when);
    osc.stop(when + 0.05);
    this.track(osc);
  }
}
