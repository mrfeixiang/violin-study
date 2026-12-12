/** Camera 1 — fingerboard close-up: where the left hand is and which finger presses where. */
import { FINGER_SPOTS, OPEN_MIDI, POSITION_BASE, roman, STRINGS } from '../fingering/model';
import { noteName } from '../music/types';
import { fitCanvas, label, readTheme, roundRect } from './canvas';
import { FINGER_COLORS, Frame, STRING_COLORS } from './frame';

export interface FingerboardOpts {
  keyFifths: number;
  showTapes: boolean;
  maxPosition: number;
  compact?: boolean;
}

export function drawFingerboard(canvas: HTMLCanvasElement, f: Frame, opts: FingerboardOpts, time: number) {
  const { ctx, w, h } = fitCanvas(canvas);
  const th = readTheme();
  ctx.fillStyle = th.bg;
  ctx.fillRect(0, 0, w, h);
  const small = opts.compact || w < 480;

  const nutX = small ? 34 : 64;
  const right = w - (small ? 14 : 30);
  const maxSemis = opts.maxPosition <= 1 ? 12 : 24;
  const L = (right - nutX) / (1 - 2 ** (-maxSemis / 12));
  const xs = (s: number) => nutX + L * (1 - 2 ** (-s / 12)); // real string-length physics
  const cy = h * (small ? 0.55 : 0.54);
  const sp0 = Math.min(h * 0.095, 30);
  const sp1 = sp0 * 1.45;
  const spacing = (x: number) => sp0 + (sp1 - sp0) * ((x - nutX) / (right - nutX));
  const ys = (str: number, x: number) => cy + (3 - str - 1.5) * spacing(x); // E on top, G at bottom

  // Fingerboard.
  const pad0 = sp0 * 2.2;
  const pad1 = sp1 * 2.2;
  ctx.beginPath();
  ctx.moveTo(nutX, cy - pad0);
  ctx.lineTo(right + 10, cy - pad1);
  ctx.lineTo(right + 10, cy + pad1);
  ctx.lineTo(nutX, cy + pad0);
  ctx.closePath();
  ctx.fillStyle = th.ebony;
  ctx.fill();
  // Nut.
  ctx.fillStyle = '#efe6d2';
  ctx.fillRect(nutX - 6, cy - pad0 - 2, 6, pad0 * 2 + 4);

  // Semitone guide lines (violins have no frets — these are just visual guides).
  for (let s = 1; s <= maxSemis; s++) {
    const x = xs(s);
    ctx.strokeStyle = 'rgba(255,255,255,0.07)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x, cy - pad0 - (pad1 - pad0) * ((x - nutX) / (right - nutX)));
    ctx.lineTo(x, cy + pad0 + (pad1 - pad0) * ((x - nutX) / (right - nutX)));
    ctx.stroke();
  }
  // Beginner tapes (1st position: 1st finger, high 2nd, 3rd, 4th).
  if (opts.showTapes) {
    for (const s of [2, 4, 5, 7]) {
      const x = xs(s) - 4;
      const pad = pad0 + (pad1 - pad0) * ((x - nutX) / (right - nutX));
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(x - 1.5, cy - pad, 3, pad * 2);
    }
  }

  const cand = f.cand ?? f.next;
  // Hand position box.
  if (cand) {
    const base = POSITION_BASE[cand.position];
    const x0 = cand.position === 1 ? nutX + 2 : xs(base - 1.5);
    const x1 = xs(base + 6) - 4;
    const pad = pad1 + 10;
    roundRect(ctx, x0, cy - pad, x1 - x0, pad * 2, 10);
    ctx.fillStyle = 'rgba(37,99,235,0.10)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(37,99,235,0.55)';
    ctx.setLineDash([5, 4]);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.setLineDash([]);
    label(ctx, `${roman(cand.position)} 把位`, x0 + 6, cy - pad - 8, { size: small ? 12 : 14, weight: 700, color: th.accent });
    // Reachable spots in this position (faint): the whole "hand frame".
    for (let str = 0; str < 4; str++) {
      for (const spot of FINGER_SPOTS) {
        if (spot.stretch > 0.5) continue;
        const s = base + spot.rel;
        if (s <= 0 || s > maxSemis) continue;
        const x = xs(s) - 4;
        ctx.beginPath();
        ctx.arc(x, ys(str, x), small ? 3 : 4, 0, Math.PI * 2);
        ctx.fillStyle = spot.stretch > 0 ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.28)';
        ctx.fill();
      }
    }
  }

  // Strings.
  const bowed = f.cand && f.sounding ? f.cand.string : -1;
  for (let str = 0; str < 4; str++) {
    const thick = [2.6, 2.0, 1.6, 1.1][str];
    ctx.strokeStyle = STRING_COLORS[str];
    ctx.lineWidth = thick;
    ctx.beginPath();
    const amp = str === bowed ? 1.6 : 0;
    for (let x = nutX; x <= right + 10; x += 6) {
      const u = (x - nutX) / (right + 10 - nutX);
      const y = ys(str, x) + amp * Math.sin(u * Math.PI) * Math.sin(time * 60 + u * 3);
      if (x === nutX) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    if (str === bowed) {
      ctx.strokeStyle = 'rgba(255,220,120,0.25)';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(nutX, ys(str, nutX));
      ctx.lineTo(right + 10, ys(str, right + 10));
      ctx.stroke();
    }
    label(ctx, STRINGS[str], nutX - (small ? 18 : 24), ys(str, nutX) + 5, { size: small ? 12 : 15, weight: 700, color: th.ink, align: 'center' });
  }

  // Next note (ghost).
  const dot = (c: NonNullable<Frame['cand']>, ghost: boolean) => {
    const x = c.finger === 0 ? nutX - 3 : xs(c.semis) - 4;
    const y = ys(c.string, x);
    const r = small ? 10 : 14;
    ctx.save();
    if (ghost) {
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = FINGER_COLORS[c.finger];
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r * 0.8, 0, Math.PI * 2);
      ctx.stroke();
      label(ctx, String(c.finger), x, y + 1, { size: small ? 10 : 12, color: FINGER_COLORS[c.finger], align: 'center', baseline: 'middle', weight: 700 });
    } else {
      const pulse = f.sounding ? 1 + 0.08 * Math.sin(time * 10) : 1;
      if (c.finger === 0) {
        ctx.strokeStyle = FINGER_COLORS[0];
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(x, y, r * pulse, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(0,0,0,0.55)';
        ctx.fill();
        label(ctx, '0', x, y + 1, { size: small ? 12 : 15, color: '#fff', align: 'center', baseline: 'middle', weight: 800 });
      } else {
        ctx.shadowColor = FINGER_COLORS[c.finger];
        ctx.shadowBlur = f.sounding ? 16 : 4;
        ctx.fillStyle = FINGER_COLORS[c.finger];
        ctx.beginPath();
        ctx.arc(x, y, r * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        label(ctx, String(c.finger), x, y + 1, { size: small ? 12 : 16, color: '#fff', align: 'center', baseline: 'middle', weight: 800 });
      }
    }
    ctx.restore();
    return { x, y };
  };
  if (f.next && (f.next !== f.cand || !f.sounding)) dot(f.next, true);
  if (f.cand) {
    const p = dot(f.cand, false);
    if (!small) {
      const midi = OPEN_MIDI[f.cand.string] + f.cand.semis;
      const txt = noteName(midi, opts.keyFifths);
      ctx.font = '700 13px ui-sans-serif, system-ui, sans-serif';
      const tw = ctx.measureText(txt).width + 12;
      const ly = f.cand.string === 3 ? p.y + 20 : p.y - 34;
      roundRect(ctx, p.x - tw / 2, ly, tw, 18, 9);
      ctx.fillStyle = 'rgba(255,255,255,0.92)';
      ctx.fill();
      label(ctx, txt, p.x, ly + 13, { size: 13, color: '#111', align: 'center', weight: 700 });
    }
  }

  // Shift cue.
  if (f.cand && f.next && f.next.position !== f.cand.position) {
    const up = f.next.position > f.cand.position;
    const soon = f.untilNext < 0.6;
    const txt = `换把 ${roman(f.cand.position)} → ${roman(f.next.position)} ${up ? '↗ 向琴身' : '↙ 向琴头'}`;
    ctx.save();
    const tw = small ? 150 : 210;
    roundRect(ctx, w - tw - 12, 10, tw, small ? 24 : 30, 8);
    ctx.fillStyle = soon ? th.warn : 'rgba(217,119,6,0.18)';
    ctx.fill();
    label(ctx, txt, w - tw / 2 - 12, small ? 27 : 30, { size: small ? 11 : 14, weight: 700, align: 'center', color: soon ? '#fff' : th.warn });
    ctx.restore();
  }
  // String-crossing cue.
  if (f.cand && f.next && f.next.string !== f.cand.string && !small) {
    label(ctx, `换弦 ${STRINGS[f.cand.string]} → ${STRINGS[f.next.string]}`, w - 20, h - 14, { size: 13, color: th.muted, align: 'right', weight: 600 });
  }

  // Title + legend.
  label(ctx, small ? '指板' : '指板特写 · 左手指法', 12, small ? 18 : 24, { size: small ? 12 : 15, weight: 700, color: th.ink });
  if (!small) {
    let lx = 12;
    const ly = h - 14;
    ['空弦', '1 食指', '2 中指', '3 无名指', '4 小指'].forEach((t, k) => {
      ctx.beginPath();
      ctx.arc(lx + 6, ly - 4, 6, 0, Math.PI * 2);
      ctx.fillStyle = FINGER_COLORS[k];
      ctx.fill();
      label(ctx, t, lx + 16, ly, { size: 12, color: th.muted });
      lx += ctx.measureText(t).width + 50;
    });
  }
}
