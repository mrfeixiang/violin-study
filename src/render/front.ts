/** Camera 2 — front view: a schematic player, violin, bow arm and bow stroke. */
import { POSITION_BASE, roman, STRINGS } from '../fingering/model';
import { bowMark, fitCanvas, label, readTheme, roundRect } from './canvas';
import { FINGER_COLORS, Frame, STRING_COLORS } from './frame';

type P = { x: number; y: number };
const add = (a: P, b: P): P => ({ x: a.x + b.x, y: a.y + b.y });
const mul = (a: P, k: number): P => ({ x: a.x * k, y: a.y * k });
const dirv = (deg: number): P => ({ x: Math.cos((deg * Math.PI) / 180), y: -Math.sin((deg * Math.PI) / 180) });

/** Two-link inverse kinematics: elbow position for shoulder S → hand H with segment lengths l1, l2. */
function elbow(S: P, H: P, l1: number, l2: number, bendSign: number): P {
  const dx = H.x - S.x;
  const dy = H.y - S.y;
  let d = Math.hypot(dx, dy);
  d = Math.min(d, l1 + l2 - 1e-3);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const hh = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const ux = dx / Math.hypot(dx, dy);
  const uy = dy / Math.hypot(dx, dy);
  return { x: S.x + a * ux - bendSign * hh * uy, y: S.y + a * uy + bendSign * hh * ux };
}

function limb(ctx: CanvasRenderingContext2D, pts: P[], width: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.stroke();
  ctx.restore();
}

export function drawFront(canvas: HTMLCanvasElement, f: Frame, time: number, compact = false) {
  const { ctx, w, h } = fitCanvas(canvas);
  const th = readTheme();
  ctx.fillStyle = th.bg;
  ctx.fillRect(0, 0, w, h);
  const small = compact || w < 480;
  const U = Math.min(w / 1.5, h) * 0.9; // unit size
  const cx = w * 0.46;
  const top = h * 0.06;

  const skin = '#e8b894';
  const shirt = '#3b4a5e';
  const sleeve = '#56708f';
  const headC: P = { x: cx, y: top + U * 0.14 };
  const shoulderY = top + U * 0.33;
  const rS: P = { x: cx - U * 0.19, y: shoulderY }; // player's right shoulder (viewer's left)
  const lS: P = { x: cx + U * 0.19, y: shoulderY };

  // Torso.
  ctx.fillStyle = shirt;
  ctx.beginPath();
  ctx.moveTo(rS.x - U * 0.03, shoulderY - U * 0.02);
  ctx.quadraticCurveTo(cx, shoulderY - U * 0.06, lS.x + U * 0.03, shoulderY - U * 0.02);
  ctx.lineTo(cx + U * 0.17, h + 5);
  ctx.lineTo(cx - U * 0.17, h + 5);
  ctx.closePath();
  ctx.fill();
  // Neck + head.
  ctx.fillStyle = skin;
  ctx.fillRect(cx - U * 0.035, headC.y + U * 0.06, U * 0.07, U * 0.1);
  ctx.beginPath();
  ctx.ellipse(headC.x, headC.y, U * 0.075, U * 0.095, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2b2521';
  ctx.beginPath();
  ctx.ellipse(headC.x, headC.y - U * 0.045, U * 0.08, U * 0.06, 0, Math.PI, 0);
  ctx.fill();

  // Violin: rests on the player's left collarbone, chin on the chinrest, pointing to viewer's right.
  const vAng = 6; // scroll slightly higher than the body
  const vDir = dirv(vAng);
  const vNorm: P = { x: -vDir.y, y: vDir.x };
  const chin: P = { x: cx + U * 0.06, y: shoulderY - U * 0.02 };
  const bodyC = add(chin, mul(vDir, U * 0.16));
  const bridge = add(chin, mul(vDir, U * 0.2));
  const fbEnd = add(chin, mul(vDir, U * 0.27));
  const nut = add(chin, mul(vDir, U * 0.55));
  const scroll = add(chin, mul(vDir, U * 0.62));

  ctx.save();
  ctx.translate(bodyC.x, bodyC.y);
  ctx.rotate((-vAng * Math.PI) / 180);
  ctx.fillStyle = th.wood;
  ctx.strokeStyle = th.woodDark;
  ctx.lineWidth = 2;
  // Upper/lower bouts foreshortened.
  ctx.beginPath();
  ctx.ellipse(-U * 0.07, 0, U * 0.085, U * 0.075, 0, 0, Math.PI * 2);
  ctx.ellipse(U * 0.07, 0, U * 0.07, U * 0.062, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-U * 0.07, -U * 0.05, U * 0.14, U * 0.1);
  ctx.stroke();
  ctx.restore();
  // Neck & fingerboard.
  limb(ctx, [fbEnd, nut], U * 0.032, th.ebony);
  limb(ctx, [nut, scroll], U * 0.026, th.woodDark);
  ctx.fillStyle = th.woodDark;
  ctx.beginPath();
  ctx.arc(scroll.x, scroll.y, U * 0.022, 0, Math.PI * 2);
  ctx.fill();
  // Strings.
  for (let s = 0; s < 4; s++) {
    const off = (s - 1.5) * U * 0.007;
    const a = add(add(chin, mul(vDir, U * 0.12)), mul(vNorm, off));
    const b = add(nut, mul(vNorm, off * 0.7));
    const active = f.cand && f.sounding && f.cand.string === s;
    limb(ctx, [a, b], active ? 2.2 : 1, active ? '#ffd166' : STRING_COLORS[s]);
  }
  // Bridge.
  limb(ctx, [add(bridge, mul(vNorm, -U * 0.02)), add(bridge, mul(vNorm, U * 0.02))], 3, '#e9d8b4');

  // Bow — perpendicular to the strings; tilt follows the string being played.
  const contact = add(chin, mul(vDir, U * 0.235));
  const bowLen = U * 0.95;
  const theta = 30 + f.bowAngle * 0.45; // seen from the front: G string = arm high (flatter bow), E string = arm low (steeper)
  const u = dirv(180 + theta); // frog is to the viewer's left (player's right hand)
  const frog = add(contact, mul(u, bowLen * f.bowPos));
  const tip = add(frog, mul(u, -bowLen));
  // Right arm: shoulder → elbow → hand at the frog.
  const hand = add(frog, { x: -U * 0.01, y: U * 0.02 });
  const rE = elbow(rS, hand, U * 0.3, U * 0.28, 1);
  limb(ctx, [rS, rE, hand], U * 0.062, sleeve);
  limb(ctx, [add(rE, mul({ x: hand.x - rE.x, y: hand.y - rE.y }, 0.55)), hand], U * 0.045, skin);
  // Bow hair + stick.
  limb(ctx, [frog, tip], 3, '#f4efe3');
  limb(ctx, [add(frog, { x: 0, y: -4 }), add(tip, { x: 0, y: -3 })], 2.5, '#5a3a22');
  ctx.save();
  ctx.translate(frog.x, frog.y);
  ctx.rotate(-(theta * Math.PI) / 180);
  ctx.fillStyle = '#1b1b1b';
  ctx.fillRect(-U * 0.02, -U * 0.02, U * 0.04, U * 0.03);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(hand.x, hand.y, U * 0.03, 0, Math.PI * 2);
  ctx.fillStyle = skin;
  ctx.fill();

  // Left arm: hand on the neck, further from the scroll in higher positions.
  const pos = f.cand?.position ?? f.next?.position ?? 1;
  const t = Math.min(1, (POSITION_BASE[pos] - 1) / 16); // 0 near nut, 1 near body
  const lHand = add(add(nut, mul(vDir, -U * 0.28 * t - U * 0.02)), mul(vNorm, U * 0.03));
  const lE = elbow(lS, lHand, U * 0.27, U * 0.27, 1);
  limb(ctx, [lS, lE], U * 0.062, sleeve);
  limb(ctx, [lE, lHand], U * 0.045, skin);
  ctx.beginPath();
  ctx.arc(lHand.x, lHand.y, U * 0.03, 0, Math.PI * 2);
  ctx.fillStyle = skin;
  ctx.fill();
  if (f.cand && f.cand.finger > 0) {
    ctx.beginPath();
    ctx.arc(lHand.x, lHand.y - U * 0.035, U * 0.016, 0, Math.PI * 2);
    ctx.fillStyle = FINGER_COLORS[f.cand.finger];
    ctx.fill();
  }

  // Stroke direction overlay.
  if (f.bow) {
    const down = f.bow.dir === 'down';
    const mid = add(contact, mul(u, -bowLen * 0.15));
    const arrowDir = mul(u, down ? -1 : 1); // down-bow: bow moves towards the tip side
    const a0 = add(mid, mul(arrowDir, -U * 0.08));
    const a1 = add(mid, mul(arrowDir, U * 0.08));
    const off = { x: 0, y: U * 0.08 };
    limb(ctx, [add(a0, off), add(a1, off)], 3, th.accent);
    const ah = mul(arrowDir, -10);
    const an = { x: -arrowDir.y * 7, y: arrowDir.x * 7 };
    limb(ctx, [add(add(add(a1, off), ah), an), add(a1, off), add(add(add(a1, off), ah), mul(an, -1))], 3, th.accent);
  }

  // HUD.
  const hudX = 14;
  label(ctx, small ? '正面' : '正面 · 姿态与弓法', hudX, small ? 18 : 24, { size: small ? 12 : 15, weight: 700, color: th.ink });
  if (f.bow) {
    const down = f.bow.dir === 'down';
    bowMark(ctx, f.bow.dir, hudX + 14, small ? 40 : 52, small ? 14 : 20, down ? th.accent : th.warn);
    label(ctx, down ? '下弓 弓根→弓尖' : '上弓 弓尖→弓根', hudX + 34, small ? 45 : 58, { size: small ? 11 : 14, weight: 700, color: down ? th.accent : th.warn });
    if (f.bow.retake && !small) label(ctx, '↺ 抬弓重拉 (retake)', hudX + 34, 78, { size: 12, color: th.muted });
  }
  if (f.cand && !small) {
    label(ctx, `${STRINGS[f.cand.string]} 弦 · ${roman(f.cand.position)} 把位`, hudX, h - 52, { size: 13, color: th.muted, weight: 600 });
  }
  drawBowGauge(ctx, f, hudX, h - (small ? 22 : 34), Math.min(w - 2 * hudX, small ? w - 28 : 340), small, th);
  void time;
}

/** Frog-to-tip gauge: where the bow is and how much bow this note uses. */
export function drawBowGauge(
  ctx: CanvasRenderingContext2D,
  f: Frame,
  x: number,
  y: number,
  width: number,
  small: boolean,
  th: ReturnType<typeof readTheme>,
) {
  const hgt = small ? 8 : 10;
  roundRect(ctx, x, y, width, hgt, hgt / 2);
  ctx.fillStyle = 'rgba(127,127,127,0.18)';
  ctx.fill();
  if (f.bow) {
    const a = Math.min(f.bow.from, f.bow.to);
    const b = Math.max(f.bow.from, f.bow.to);
    roundRect(ctx, x + a * width, y, Math.max(4, (b - a) * width), hgt, hgt / 2);
    ctx.fillStyle = f.bow.dir === 'down' ? 'rgba(37,99,235,0.35)' : 'rgba(217,119,6,0.35)';
    ctx.fill();
  }
  const px = x + f.bowPos * width;
  ctx.fillStyle = th.ink;
  ctx.fillRect(px - 1.5, y - 4, 3, hgt + 8);
  label(ctx, '弓根', x, y - 6, { size: small ? 10 : 11, color: th.muted });
  label(ctx, '弓尖', x + width, y - 6, { size: small ? 10 : 11, color: th.muted, align: 'right' });
  if (!small) label(ctx, '中', x + width / 2, y - 6, { size: 11, color: th.muted, align: 'center' });
}
