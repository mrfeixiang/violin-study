/** Canvas helpers shared by the camera views. */
export function fitCanvas(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(10, canvas.clientWidth);
  const h = Math.max(10, canvas.clientHeight);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

export interface Theme {
  bg: string;
  panel: string;
  ink: string;
  muted: string;
  wood: string;
  woodDark: string;
  ebony: string;
  accent: string;
  warn: string;
}

export function readTheme(): Theme {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string, d: string) => cs.getPropertyValue(n).trim() || d;
  return {
    bg: v('--canvas-bg', '#f6f3ee'),
    panel: v('--panel', '#ffffff'),
    ink: v('--ink', '#1d232b'),
    muted: v('--muted', '#6b7280'),
    wood: v('--wood', '#b5652a'),
    woodDark: v('--wood-dark', '#7a3e16'),
    ebony: v('--ebony', '#24211f'),
    accent: v('--accent', '#2563eb'),
    warn: v('--warn', '#d97706'),
  };
}

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Down-bow (∏) and up-bow (V) marks drawn as paths, so they never depend on font support. */
export function bowMark(ctx: CanvasRenderingContext2D, dir: 'down' | 'up', x: number, y: number, size: number, color: string) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.5, size * 0.12);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const s = size / 2;
  ctx.beginPath();
  if (dir === 'down') {
    ctx.moveTo(x - s, y + s);
    ctx.lineTo(x - s, y - s);
    ctx.lineTo(x + s, y - s);
    ctx.lineTo(x + s, y + s);
    ctx.stroke();
    ctx.fillRect(x - s, y - s - ctx.lineWidth * 0.6, 2 * s, ctx.lineWidth * 1.6);
  } else {
    ctx.moveTo(x - s * 0.8, y - s);
    ctx.lineTo(x, y + s);
    ctx.lineTo(x + s * 0.8, y - s);
    ctx.stroke();
  }
  ctx.restore();
}

export function label(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  opts: { size?: number; color?: string; align?: CanvasTextAlign; weight?: number; baseline?: CanvasTextBaseline } = {},
) {
  ctx.save();
  ctx.font = `${opts.weight ?? 500} ${opts.size ?? 13}px ui-sans-serif, system-ui, -apple-system, "PingFang SC", "Helvetica Neue", sans-serif`;
  ctx.fillStyle = opts.color ?? '#000';
  ctx.textAlign = opts.align ?? 'left';
  ctx.textBaseline = opts.baseline ?? 'alphabetic';
  ctx.fillText(text, x, y);
  ctx.restore();
}
