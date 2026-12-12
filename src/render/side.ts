/**
 * Camera 3 — view along the strings, from the player's eyes towards the scroll.
 * The bridge is arched, so each string needs a different bow angle; this view shows that angle,
 * the "string planes", and string-crossing motion.
 */
import { STRINGS } from '../fingering/model';
import { fitCanvas, label, readTheme } from './canvas';
import { drawBowGauge } from './front';
import { Frame, STRING_ANGLE, STRING_COLORS } from './frame';

export function drawSide(canvas: HTMLCanvasElement, f: Frame, time: number, compact = false) {
  const { ctx, w, h } = fitCanvas(canvas);
  const th = readTheme();
  ctx.fillStyle = th.bg;
  ctx.fillRect(0, 0, w, h);
  const small = compact || w < 480;
  const cx = w / 2;
  const cy = h * 0.5;
  const R = Math.min(w, h) * 0.27; // bridge arc radius

  // Violin top plate (cross-section) and bridge.
  ctx.fillStyle = th.wood;
  ctx.beginPath();
  ctx.ellipse(cx, cy + R * 1.05, R * 1.6, R * 0.22, 0, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = '#e9d8b4';
  ctx.strokeStyle = '#b89c6a';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  const arcSpan = 0.62;
  ctx.moveTo(cx - R * 0.7, cy + R * 1.0);
  ctx.arc(cx, cy + R, R, -Math.PI / 2 - arcSpan, -Math.PI / 2 + arcSpan);
  ctx.lineTo(cx + R * 0.7, cy + R * 1.0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Strings sit on the arc at their bow angle.
  const strPt = (s: number) => {
    const a = (STRING_ANGLE[s] * Math.PI) / 180;
    return { x: cx - R * Math.sin(a) * -1, y: cy + R - R * Math.cos(a) };
  };
  // Seen from the player's eyes looking down the strings: G on the left, E on the right.
  const angleR = (f.bowAngle * Math.PI) / 180;
  const contact = { x: cx + R * Math.sin(angleR), y: cy + R - R * Math.cos(angleR) };

  // String planes (where the bow must be for each string).
  for (let s = 0; s < 4; s++) {
    const p = strPt(s);
    const a = (STRING_ANGLE[s] * Math.PI) / 180;
    const tx = Math.cos(a);
    const ty = Math.sin(a);
    ctx.strokeStyle = 'rgba(127,127,127,0.18)';
    ctx.setLineDash([4, 5]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(p.x - tx * R * 0.9, p.y - ty * R * 0.9);
    ctx.lineTo(p.x + tx * R * 0.9, p.y + ty * R * 0.9);
    ctx.stroke();
    ctx.setLineDash([]);
    // Label radially above the string, on the arch.
    const lp = { x: p.x + Math.sin(a) * 22, y: p.y - Math.cos(a) * 22 };
    label(ctx, STRINGS[s], lp.x, lp.y + 4, { size: small ? 11 : 13, color: th.ink, align: 'center', weight: 800 });
  }
  for (let s = 0; s < 4; s++) {
    const p = strPt(s);
    const active = f.cand?.string === s && f.sounding;
    ctx.beginPath();
    ctx.arc(p.x, p.y, (active ? 7 : 5) + (active ? Math.sin(time * 50) * 0.8 : 0), 0, Math.PI * 2);
    ctx.fillStyle = active ? '#ffd166' : STRING_COLORS[s];
    ctx.fill();
    ctx.strokeStyle = th.ink;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // The bow: hair touches the contact point; stick just above it. It slides along its own axis.
  const tx = Math.cos(angleR);
  const ty = Math.sin(angleR);
  const nx = Math.sin(angleR);
  const ny = -Math.cos(angleR);
  const len = Math.min(w * 0.9, R * 4.2);
  // bowPos 0 = frog at contact; the frog (right hand) is on the right, the tip extends left.
  const frogOff = len * f.bowPos;
  const p0 = { x: contact.x + tx * frogOff, y: contact.y + ty * frogOff };
  const p1 = { x: p0.x - tx * len, y: p0.y - ty * len };
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#f4efe3';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(p0.x + nx * 3, p0.y + ny * 3);
  ctx.lineTo(p1.x + nx * 3, p1.y + ny * 3);
  ctx.stroke();
  ctx.strokeStyle = '#5a3a22';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(p0.x + nx * 11, p0.y + ny * 11);
  ctx.lineTo(p1.x + nx * 8, p1.y + ny * 8);
  ctx.stroke();
  ctx.save();
  ctx.translate(p0.x + nx * 8, p0.y + ny * 8);
  ctx.rotate(angleR);
  ctx.fillStyle = '#1b1b1b';
  ctx.fillRect(-14, -9, 18, 14);
  ctx.restore();

  // Protractor + angle readout.
  ctx.strokeStyle = th.accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  const pr = R * 0.45;
  ctx.arc(contact.x, contact.y, pr, Math.min(0, angleR), Math.max(0, angleR));
  ctx.stroke();
  ctx.setLineDash([2, 3]);
  ctx.beginPath();
  ctx.moveTo(contact.x, contact.y);
  ctx.lineTo(contact.x + pr * 1.2, contact.y);
  ctx.stroke();
  ctx.setLineDash([]);

  label(ctx, small ? '侧视' : '侧视 · 从演奏者眼睛沿弦看：弓与弦的角度', 12, small ? 18 : 24, { size: small ? 12 : 15, weight: 700, color: th.ink });
  const str = f.bowString;
  const near = Math.round(str);
  const crossing = Math.abs(str - near) > 0.05;
  const deg = Math.round(f.bowAngle);
  label(ctx, `弓倾角 ${deg > 0 ? '+' : ''}${deg}°`, 12, small ? 36 : 50, { size: small ? 11 : 14, weight: 700, color: th.accent });
  if (!small) {
    const elbowTxt = ['右肘最高（G 弦）', '右肘较高（D 弦）', '右肘居中（A 弦）', '右肘最低（E 弦）'][near];
    label(ctx, crossing ? '换弦中：整条手臂随之改变高度' : elbowTxt, 12, 72, { size: 13, color: th.muted });
  }
  drawBowGauge(ctx, f, 12, h - (small ? 18 : 26), Math.min(w - 24, small ? w - 24 : 300), small, th);
}
