import { BowStep, computeBowing } from './bowing/bowing';
import {
  alternativesAt,
  Candidate,
  DEFAULT_CONFIG,
  FingeringConfig,
  FingeringResult,
  roman,
  solveFingering,
  STRINGS,
} from './fingering/model';
import { DEMOS } from './music/demos';
import { midiToScore } from './music/midi';
import { musicXmlToScore } from './music/musicxml';
import { noteName, Score } from './music/types';
import { Transport } from './playback/transport';
import { drawFingerboard } from './render/fingerboard';
import { computeFrame, FINGER_COLORS, noteIndexAt } from './render/frame';
import { drawFront } from './render/front';
import { drawSide } from './render/side';
import { escapeHtml, renderStaff } from './render/staff';
import { buildPrintHtml } from './ui/print';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

// ---------------------------------------------------------------- state
const transport = new Transport();
let score: Score;
let cfg: FingeringConfig = { ...DEFAULT_CONFIG };
let fingering: FingeringResult;
let fing: Candidate[] = [];
let bows: BowStep[] = [];
let view = 'all';
let shownIndex = -2;
let selected = 0; // note index used by step mode / A-B buttons when paused
let staffWidth = 0;

const WEIGHTS: { key: keyof FingeringConfig; label: string; min: number; max: number; step: number }[] = [
  { key: 'positionHeight', label: '高把位代价（每升一把位）', min: 0, max: 3, step: 0.1 },
  { key: 'shiftBase', label: '换把位固定代价', min: 0, max: 10, step: 0.1 },
  { key: 'shiftPerSemitone', label: '换把距离代价（每半音）', min: 0, max: 2, step: 0.05 },
  { key: 'shiftRelief', label: '空弦/休止上换把的折扣系数', min: 0, max: 1, step: 0.05 },
  { key: 'stringCross', label: '换弦代价（每根弦）', min: 0, max: 3, step: 0.05 },
  { key: 'stringSkip', label: '跨弦（隔一根弦）额外代价', min: 0, max: 5, step: 0.1 },
  { key: 'openString', label: '空弦代价（负数 = 偏好空弦）', min: -2, max: 3, step: 0.1 },
  { key: 'fourthFinger', label: '小指（4 指）额外代价', min: 0, max: 2, step: 0.05 },
  { key: 'stretchWeight', label: '手指伸张/扩指代价倍数', min: 0, max: 4, step: 0.1 },
  { key: 'sameFinger', label: '同一手指连按不同音', min: 0, max: 5, step: 0.1 },
];

// ---------------------------------------------------------------- load
function setScore(s: Score) {
  score = s;
  transport.setScore(s);
  selected = 0;
  $('piece-title').textContent = s.title;
  $('warnings').innerHTML = s.warnings.map((w) => `<div>⚠ ${escapeHtml(w)}</div>`).join('');
  if (!s.notes.length) $('warnings').innerHTML += '<div>⚠ 没有可演奏的音符</div>';
  $('loop').removeAttribute('checked');
  ($('loop') as HTMLInputElement).checked = false;
  recompute();
}

function recompute() {
  fingering = solveFingering(score.notes, cfg);
  fing = fingering.steps.map((s) => s.candidate);
  bows = computeBowing(score);
  const shifts = fing.reduce((n, c, i) => n + (i > 0 && c.position !== fing[i - 1].position ? 1 : 0), 0);
  const crosses = fing.reduce((n, c, i) => n + (i > 0 && c.string !== fing[i - 1].string ? 1 : 0), 0);
  const outOf = fing.filter((c) => c.outOfMode).length;
  $('cost-out').textContent =
    `总代价 ${fingering.totalCost.toFixed(1)} · 换把 ${shifts} 次 · 换弦 ${crosses} 次` +
    (outOf ? ` · ⚠ ${outOf} 个音超出第一把位，已临时用高把位` : '');
  renderStaffNow();
  shownIndex = -2;
  updateBpm();
  updateLoopUi();
}

function renderStaffNow() {
  const el = $('staff');
  staffWidth = Math.max(520, el.clientWidth - 8);
  el.innerHTML = renderStaff(score, fing, bows, { width: staffWidth });
  el.querySelectorAll<SVGGElement>('.sn').forEach((g) => {
    g.addEventListener('click', (ev) => {
      const i = Number(g.dataset.idx);
      if ((ev as MouseEvent).shiftKey) {
        const a = transport.loop?.a ?? selected;
        transport.loop = { a: Math.min(a, i), b: Math.max(a, i) };
        transport.loopOn = true;
        ($('loop') as HTMLInputElement).checked = true;
        updateLoopUi();
      } else gotoNote(i);
    });
  });
  markStaff(true);
}

function markStaff(force = false) {
  const i = currentIndex();
  const el = $('staff');
  el.querySelectorAll('.sn.cur').forEach((g) => g.classList.remove('cur'));
  const g = el.querySelector(`.sn[data-idx="${i}"]`);
  if (g) {
    g.classList.add('cur');
    const r = (g as SVGGraphicsElement).getBoundingClientRect();
    const box = el.getBoundingClientRect();
    if (force || r.top < box.top || r.bottom > box.bottom) el.scrollTop += r.top - box.top - 40;
  }
}

async function loadFile(file: File) {
  try {
    const name = file.name.replace(/\.[^.]+$/, '');
    if (/\.(mid|midi)$/i.test(file.name)) setScore(midiToScore(await file.arrayBuffer(), name));
    else if (/\.(xml|musicxml)$/i.test(file.name)) setScore(musicXmlToScore(await file.text(), name));
    else if (/\.mxl$/i.test(file.name)) throw new Error('压缩的 .mxl 暂不支持，请导出为未压缩的 .musicxml');
    else throw new Error('不支持的文件类型');
  } catch (e) {
    $('warnings').innerHTML = `<div>⚠ 读取失败：${escapeHtml(String((e as Error).message ?? e))}</div>`;
  }
}

// ---------------------------------------------------------------- transport helpers
function currentIndex(): number {
  if (!transport.playing) return selected;
  return Math.max(0, noteIndexAt(score, transport.position()));
}

function gotoNote(i: number, audition = true) {
  if (!score.notes.length) return;
  i = Math.max(0, Math.min(score.notes.length - 1, i));
  selected = i;
  const wasPlaying = transport.playing;
  transport.seek(score.notes[i].startSec);
  if (!wasPlaying && audition) transport.audition(i);
  markStaff();
}

function step(delta: number) {
  if (transport.playing) {
    transport.pause();
    selected = currentIndex();
    syncPlayButton();
  }
  gotoNote(selected + delta);
}

function syncPlayButton() {
  $('b-play').textContent = transport.playing ? '⏸ 暂停' : '▶ 播放';
}

function togglePlay() {
  if (transport.playing) {
    transport.pause();
    selected = Math.max(0, noteIndexAt(score, transport.position()));
  } else {
    if (!transport.loopOn) transport.seek(score.notes[selected]?.startSec ?? 0);
    transport.play();
  }
  syncPlayButton();
}

function updateBpm() {
  $('bpm-out').textContent = `♩ ≈ ${Math.round(score.bpm * transport.speed)}（原速 ${score.bpm}）`;
}

function updateLoopUi() {
  const l = transport.loop;
  const pl = $('prog-loop');
  if (l && score.notes.length) {
    const end = transport.endSec || 1;
    const a = score.notes[l.a].startSec / end;
    const b = (score.notes[l.b].startSec + score.notes[l.b].durSec) / end;
    pl.style.left = `${a * 100}%`;
    pl.style.width = `${(b - a) * 100}%`;
    pl.style.display = 'block';
    $('loop-out').textContent = `循环：第 ${l.a + 1}–${l.b + 1} 音（第 ${score.notes[l.a].measure + mOff()}–${score.notes[l.b].measure + mOff()} 小节）`;
  } else {
    pl.style.display = 'none';
    $('loop-out').textContent = '';
  }
  $('staff').querySelectorAll('.sn').forEach((g) => {
    const i = Number((g as SVGGElement).dataset.idx);
    g.classList.toggle('inloop', !!l && i >= l.a && i <= l.b);
  });
}

const mOff = () => (score.pickupBeats > 0 ? 0 : 1);

function setLoopPoint(which: 'a' | 'b') {
  const i = currentIndex();
  const l = transport.loop ?? { a: i, b: i };
  if (which === 'a') {
    l.a = i;
    if (l.b < i) l.b = i;
  } else {
    l.b = i;
    if (l.a > i) l.a = i;
  }
  transport.loop = l;
  updateLoopUi();
}

// ---------------------------------------------------------------- info panel
function updateInfo(i: number) {
  const n = score.notes[i];
  const c = fing[i];
  const b = bows[i];
  if (!n || !c) return;
  $('now-count').textContent = `第 ${i + 1} / ${score.notes.length} 音`;
  $('now-measure').textContent = `第 ${n.measure + mOff()} 小节 · 第 ${(n.beatInMeasure + 1).toFixed(n.beatInMeasure % 1 ? 1 : 0)} 拍`;
  $('now-note').textContent = noteName(n.midi, score.keyFifths);
  const chip = $('now-finger');
  chip.textContent = String(c.finger);
  chip.style.background = FINGER_COLORS[c.finger];
  chip.title = c.finger === 0 ? '空弦' : `${c.finger} 指`;
  $('now-string').textContent = `${STRINGS[c.string]} 弦${c.finger === 0 ? '（空弦）' : ''}`;
  $('now-pos').textContent = `${roman(c.position)} · ${c.finger === 0 ? '手停在' : ''}第 ${c.position} 把位${c.label ? ` · ${c.label}` : ''}${c.outOfMode ? ' ⚠超出所选模式' : ''}`;
  $('now-bow').textContent = `${b.dir === 'down' ? '∏ 下弓' : 'V 上弓'}${b.retake ? '（抬弓重拉）' : ''} · 弓段 ${Math.round(Math.min(b.from, b.to) * 100)}–${Math.round(Math.max(b.from, b.to) * 100)}%`;
  const cues: string[] = [];
  const prev = fing[i - 1];
  const next = fing[i + 1];
  if (prev && prev.position !== c.position) cues.push(`<span class="cue">换把 ${roman(prev.position)}→${roman(c.position)}</span>`);
  if (prev && prev.string !== c.string) cues.push(`<span class="cue blue">换弦 ${STRINGS[prev.string]}→${STRINGS[c.string]}</span>`);
  if (next && next.position !== c.position) cues.push(`<span class="cue">下一音换把 →${roman(next.position)}</span>`);
  if (next && next.string !== c.string) cues.push(`<span class="cue blue">下一音换弦 →${STRINGS[next.string]}</span>`);
  $('now-cues').innerHTML = cues.join('');
  $('now-reason').textContent = `弓法依据：${b.reason}`;

  // Open-string candidates differ only by where the idle hand rests: show the best one per string.
  const seenOpen = new Set<number>();
  const alts = alternativesAt(score.notes, fingering, i, cfg)
    .filter((a) => {
      if (a.candidate.finger !== 0) return true;
      if (seenOpen.has(a.candidate.string) && !a.chosen) return false;
      seenOpen.add(a.candidate.string);
      return true;
    })
    .slice(0, 7);
  $('alts').querySelector('tbody')!.innerHTML = alts
    .map((a) => {
      const k = a.candidate;
      const desc = k.finger === 0 ? `空弦 ${STRINGS[k.string]}（手在 ${roman(k.position)}）` : `${STRINGS[k.string]} 弦 · ${k.finger} 指 · ${roman(k.position)} 把位${k.label ? ` · ${k.label}` : ''}`;
      return `<tr class="${a.chosen ? 'chosen' : ''}"><td>${a.chosen ? '✓ ' : ''}${desc}</td><td>${a.localCost.toFixed(2)}</td></tr>`;
    })
    .join('');
}

// ---------------------------------------------------------------- render loop
function frameLoop(ts: number) {
  const t = ts / 1000;
  if (score) {
    const pos = transport.playing ? transport.position() : score.notes[selected]?.startSec ?? 0;
    const f = computeFrame(score, fing, bows, transport.playing ? pos : pos + 1e-4, transport.inCountIn());
    if (!transport.playing && score.notes[selected]) {
      // Paused on a note: show it as held (bow mid-stroke) so the picture is informative.
      f.sounding = true;
      const b = bows[selected];
      f.progress = 0.5;
      f.bowPos = (b.from + b.to) / 2;
    }
    const idx = Math.max(0, f.index);
    if (idx !== shownIndex) {
      shownIndex = idx;
      updateInfo(idx);
      markStaff();
    }
    const opts = { keyFifths: score.keyFifths, showTapes: ($('tapes') as HTMLInputElement).checked, maxPosition: cfg.maxPosition };
    if (view === 'all' || view === 'fb') drawFingerboard($('cv-fb') as HTMLCanvasElement, f, opts, t);
    if (view === 'all' || view === 'front') drawFront($('cv-front') as HTMLCanvasElement, f, t);
    if (view === 'all' || view === 'side') drawSide($('cv-side') as HTMLCanvasElement, f, t);
    const end = transport.endSec || 1;
    $('prog-bar').style.width = `${Math.max(0, Math.min(1, pos / end)) * 100}%`;
    if (!transport.playing && $('b-play').textContent !== '▶ 播放') syncPlayButton();
  }
  requestAnimationFrame(frameLoop);
}

// ---------------------------------------------------------------- wiring
function initControls() {
  const demoSel = $('demo') as HTMLSelectElement;
  demoSel.innerHTML = DEMOS.map((d) => `<option value="${d.id}">${escapeHtml(d.title)}</option>`).join('');
  demoSel.addEventListener('change', () => {
    const d = DEMOS.find((x) => x.id === demoSel.value)!;
    if (d.id === 'scale3') setMode('shift');
    setScore(d.make());
  });
  ($('file') as HTMLInputElement).addEventListener('change', (e) => {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) void loadFile(f);
  });
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => {
    e.preventDefault();
    const f = e.dataTransfer?.files?.[0];
    if (f) void loadFile(f);
  });

  document.querySelectorAll<HTMLButtonElement>('.cam-tabs button').forEach((b) =>
    b.addEventListener('click', () => setView(b.dataset.view!)),
  );

  $('b-play').addEventListener('click', togglePlay);
  $('b-prev').addEventListener('click', () => step(-1));
  $('b-next').addEventListener('click', () => step(1));
  $('b-start').addEventListener('click', () => {
    transport.pause();
    syncPlayButton();
    gotoNote(transport.loopOn && transport.loop ? transport.loop.a : 0, false);
  });
  const speed = $('speed') as HTMLInputElement;
  speed.addEventListener('input', () => {
    transport.setSpeed(Number(speed.value) / 100);
    $('speed-out').textContent = `${speed.value}%`;
    updateBpm();
  });
  transport.speed = Number(speed.value) / 100;
  const bindChk = (id: string, fn: (v: boolean) => void) => {
    const el = $(id) as HTMLInputElement;
    el.addEventListener('change', () => fn(el.checked));
    fn(el.checked);
  };
  bindChk('metro', (v) => (transport.metronome = v));
  bindChk('countin', (v) => (transport.countIn = v));
  bindChk('melody', (v) => (transport.melody = v));
  bindChk('loop', (v) => {
    if (v && !transport.loop) transport.loop = { a: selected, b: Math.min(score.notes.length - 1, selected + 7) };
    transport.loopOn = v;
    updateLoopUi();
  });
  $('b-a').addEventListener('click', () => setLoopPoint('a'));
  $('b-b').addEventListener('click', () => setLoopPoint('b'));
  $('b-clear').addEventListener('click', () => {
    transport.loop = null;
    transport.loopOn = false;
    ($('loop') as HTMLInputElement).checked = false;
    updateLoopUi();
  });
  ($('seek') as HTMLInputElement).addEventListener('input', (e) => {
    const v = Number((e.target as HTMLInputElement).value) / 1000;
    const i = Math.max(0, noteIndexAt(score, v * transport.endSec));
    gotoNote(i, false);
  });
  transport.onStop = () => {
    selected = score.notes.length - 1;
    syncPlayButton();
  };

  document.querySelectorAll<HTMLInputElement>('input[name="mode"]').forEach((r) =>
    r.addEventListener('change', () => setMode(r.value as 'first' | 'shift')),
  );
  $('maxpos').addEventListener('change', () => {
    if (cfg.maxPosition > 1) {
      cfg.maxPosition = Number(($('maxpos') as HTMLSelectElement).value);
      recompute();
    }
  });
  $('b-print').addEventListener('click', () => {
    const html = buildPrintHtml(score, fing, bows, cfg, Number(speed.value));
    const w = window.open('', '_blank');
    if (!w) {
      const blob = new Blob([html], { type: 'text/html' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `${score.title}-练习谱.html`;
      a.click();
      return;
    }
    w.document.open();
    w.document.write(html);
    w.document.close();
  });

  const wEl = $('weights');
  wEl.innerHTML = WEIGHTS.map(
    (w) => `<label>${w.label}<input type="range" data-k="${w.key}" min="${w.min}" max="${w.max}" step="${w.step}"><output></output></label>`,
  ).join('');
  const syncWeights = () =>
    wEl.querySelectorAll<HTMLInputElement>('input').forEach((inp) => {
      const k = inp.dataset.k as keyof FingeringConfig;
      inp.value = String(cfg[k]);
      inp.nextElementSibling!.textContent = Number(cfg[k]).toFixed(2);
    });
  syncWeights();
  wEl.addEventListener('input', (e) => {
    const inp = e.target as HTMLInputElement;
    const k = inp.dataset.k as keyof FingeringConfig;
    cfg = { ...cfg, [k]: Number(inp.value) };
    inp.nextElementSibling!.textContent = Number(inp.value).toFixed(2);
    recompute();
  });
  $('b-reset').addEventListener('click', () => {
    cfg = { ...DEFAULT_CONFIG, maxPosition: cfg.maxPosition };
    syncWeights();
    recompute();
  });

  document.addEventListener('keydown', (e) => {
    const tag = (e.target as HTMLElement).tagName;
    if (tag === 'INPUT' && (e.target as HTMLInputElement).type !== 'range' && (e.target as HTMLInputElement).type !== 'checkbox') return;
    if (tag === 'SELECT') return;
    if (e.key === ' ') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      step(-1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      step(1);
    } else if (e.key === 'a' || e.key === 'A') setLoopPoint('a');
    else if (e.key === 'b' || e.key === 'B') setLoopPoint('b');
    else if (e.key === 'l' || e.key === 'L') ($('loop') as HTMLInputElement).click();
    else if (e.key === 'm' || e.key === 'M') ($('metro') as HTMLInputElement).click();
    else if (e.key === 'Home') $('b-start').click();
  });

  let resizeT = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeT);
    resizeT = window.setTimeout(() => {
      if (Math.abs($('staff').clientWidth - 8 - staffWidth) > 20) renderStaffNow();
    }, 150);
  });
}

function setView(v: string) {
  view = v;
  $('cams').dataset.view = v;
  document.querySelectorAll<HTMLButtonElement>('.cam-tabs button').forEach((b) => b.classList.toggle('active', b.dataset.view === v));
}

function setMode(m: 'first' | 'shift') {
  (document.querySelector(`input[name="mode"][value="${m}"]`) as HTMLInputElement).checked = true;
  cfg = { ...cfg, maxPosition: m === 'first' ? 1 : Number(($('maxpos') as HTMLSelectElement).value) };
  if (score) recompute();
}

// ---------------------------------------------------------------- boot
initControls();
const params = new URLSearchParams(location.search);
const demoId = params.get('demo') ?? DEMOS[0].id;
const demo = DEMOS.find((d) => d.id === demoId) ?? DEMOS[0];
($('demo') as HTMLSelectElement).value = demo.id;
if (params.get('maxpos')) ($('maxpos') as HTMLSelectElement).value = params.get('maxpos')!;
if (params.get('mode') === 'shift' || (demo.id === 'scale3' && params.get('mode') !== 'first')) setMode('shift');
setScore(demo.make());
if (params.get('view')) setView(params.get('view')!);
if (params.get('note')) gotoNote(Number(params.get('note')), false);
if (params.get('loop')) {
  const [a, b] = params.get('loop')!.split('-').map(Number);
  transport.loop = { a, b };
  transport.loopOn = true;
  ($('loop') as HTMLInputElement).checked = true;
  updateLoopUi();
}
if (params.get('speed')) {
  ($('speed') as HTMLInputElement).value = params.get('speed')!;
  $('speed').dispatchEvent(new Event('input'));
}
requestAnimationFrame(frameLoop);
if (params.get('autoplay')) {
  // For automated checks only: browsers normally require a click before audio can start.
  transport.play(false);
  syncPlayButton();
}

// Expose for debugging / automated screenshots.
(window as unknown as Record<string, unknown>).violinStudy = { transport, get score() { return score; }, get fingering() { return fingering; } };
