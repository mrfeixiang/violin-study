/** Printable practice sheet: staff with fingering/bowing + a note-by-note table. Uses the browser's print. */
import { BowStep } from '../bowing/bowing';
import { Candidate, FingeringConfig, roman, STRINGS } from '../fingering/model';
import { noteName, Score } from '../music/types';
import { escapeHtml, renderStaff } from '../render/staff';
import { FINGER_COLORS } from '../render/frame';

export function buildPrintHtml(score: Score, fing: Candidate[], bows: BowStep[], cfg: FingeringConfig, speedPct: number): string {
  const svg = renderStaff(score, fing, bows, { width: 700, color: true });
  const rows = score.notes
    .map((n, i) => {
      const c = fing[i];
      const b = bows[i];
      return `<tr><td>${n.measure + (score.pickupBeats > 0 ? 0 : 1)}</td><td>${noteName(n.midi, score.keyFifths)}</td><td>${STRINGS[c.string]}</td><td>${roman(c.position)}</td><td style="color:${FINGER_COLORS[c.finger]};font-weight:800">${c.finger}${c.label ? ` <small>(${c.label})</small>` : ''}</td><td>${b.dir === 'down' ? '∏ 下弓' : 'V 上弓'}${b.retake ? ' ↺' : ''}</td></tr>`;
    })
    .join('');
  const mode = cfg.maxPosition <= 1 ? '只用第一把位' : `允许换把位（最高 ${roman(cfg.maxPosition)} 把位）`;
  const date = new Date().toLocaleDateString();
  return `<!doctype html><html lang="zh"><head><meta charset="utf-8"><title>${escapeHtml(score.title)} — 练习谱</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: ui-sans-serif, system-ui, -apple-system, "PingFang SC", sans-serif; color: #111; margin: 24px; background:#fff; }
  h1 { font-size: 20px; margin: 0 0 4px; }
  .meta { color: #555; font-size: 12px; margin-bottom: 10px; }
  .legend { font-size: 12px; display: flex; flex-wrap: wrap; gap: 14px; margin: 8px 0 14px; padding: 8px 10px; border: 1px solid #ddd; border-radius: 6px; }
  .legend b { display:inline-block; min-width: 12px; text-align:center; }
  .staff { color: #111; }
  table { border-collapse: collapse; font-size: 11px; width: 100%; margin-top: 16px; }
  .cols { columns: 3; column-gap: 18px; }
  .cols table { break-inside: auto; }
  th, td { border-bottom: 1px solid #e5e5e5; padding: 2px 4px; text-align: left; }
  th { background: #f4f4f4; }
  .note { font-size: 11px; color: #666; margin-top: 14px; border-top: 1px solid #ddd; padding-top: 6px; }
  .noprint { margin-bottom: 12px; }
  @media print { .noprint { display: none; } body { margin: 0; } }
</style></head><body>
<div class="noprint"><button onclick="window.print()">打印 / 存为 PDF</button></div>
<h1>${escapeHtml(score.title)}</h1>
<div class="meta">${score.timeSig.num}/${score.timeSig.den} · ♩ = ${score.bpm}（练习速度建议 ${speedPct}% ≈ ♩ = ${Math.round((score.bpm * speedPct) / 100)}）· 指法模式：${mode} · ${date}</div>
<div class="legend">
  <span>指法：<b style="color:${FINGER_COLORS[0]}">0</b> 空弦 <b style="color:${FINGER_COLORS[1]}">1</b> 食指 <b style="color:${FINGER_COLORS[2]}">2</b> 中指 <b style="color:${FINGER_COLORS[3]}">3</b> 无名指 <b style="color:${FINGER_COLORS[4]}">4</b> 小指</span>
  <span>弓法：∏ 下弓 · V 上弓 · “,” 抬弓重拉</span>
  <span>谱下字母 = 弦（仅在换弦时标注）；↑III / ↓I = 换到第 III / I 把位</span>
</div>
<div class="staff">${svg}</div>
<div class="cols"><table><thead><tr><th>小节</th><th>音</th><th>弦</th><th>把位</th><th>指</th><th>弓</th></tr></thead><tbody>${rows}</tbody></table></div>
<div class="note">本练习谱由 violin-study 自动推导：指法与弓法只是一个合理起点，不是演奏权威。请根据乐句、音色和老师的建议调整。未处理连线（slur）、双音、泛音、拨奏。</div>
</body></html>`;
}
