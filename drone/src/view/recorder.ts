// Flight recorder: a rolling 30 s window of the key channels, drawn as strip charts on canvas.

export interface Trace {
  label: string;
  color: string;
  dashed?: boolean;
  width?: number;
}

export interface PlotSpec {
  title: string;
  unit: string;
  traces: Trace[];
  /** Smallest span the y axis may shrink to, so noise doesn't look like a crisis. */
  minSpan: number;
  /** Optional fixed floor for the axis. */
  floor?: number;
  /** Index of the trace whose latest value is printed in the header. */
  headline?: number;
  digits?: number;
  /** Draws trace end labels (used to tell motors apart). */
  endLabels?: boolean;
  /** Value above (or below, if negative) which the headline turns to a warning. */
  warnAbove?: number;
  warnBelow?: number;
}

const WINDOW_S = 30;
const RATE_HZ = 25;
const N = WINDOW_S * RATE_HZ;

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

function niceStep(span: number) {
  const raw = span / 3;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const m = raw / p;
  return (m < 1.5 ? 1 : m < 3 ? 2 : m < 7 ? 5 : 10) * p;
}

class Plot {
  readonly data: Float32Array[];
  private ctx: CanvasRenderingContext2D;
  private w = 0;
  private h = 0;

  constructor(readonly spec: PlotSpec, readonly canvas: HTMLCanvasElement) {
    this.data = spec.traces.map(() => new Float32Array(N).fill(NaN));
    this.ctx = canvas.getContext('2d')!;
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const dpr = Math.min(devicePixelRatio, 2);
    this.w = r.width;
    this.h = r.height;
    this.canvas.width = Math.max(1, Math.round(r.width * dpr));
    this.canvas.height = Math.max(1, Math.round(r.height * dpr));
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  draw(head: number, count: number, colors: Record<string, string>) {
    const { ctx, w, h, spec } = this;
    if (w < 10 || h < 10) return;
    ctx.clearRect(0, 0, w, h);

    let lo = Infinity, hi = -Infinity;
    for (const d of this.data) for (let i = 0; i < count; i++) {
      const v = d[(head - count + i + N) % N];
      if (Number.isFinite(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    }
    if (!Number.isFinite(lo)) { lo = 0; hi = spec.minSpan; }
    if (hi - lo < spec.minSpan) { const c = (hi + lo) / 2; lo = c - spec.minSpan / 2; hi = c + spec.minSpan / 2; }
    if (spec.floor !== undefined && lo < spec.floor) { hi += spec.floor - lo; lo = spec.floor; }
    const step = niceStep(hi - lo);
    lo = Math.floor(lo / step) * step;
    hi = Math.ceil(hi / step) * step;

    const top = 22, bottom = h - 14, left = 30, right = w - (spec.endLabels ? 22 : 4);
    const y = (v: number) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);
    const x = (i: number) => left + (i / (N - 1)) * (right - left);

    // Header: title and the latest value.
    ctx.font = '600 12px "Archivo Variable", sans-serif';
    ctx.fillStyle = colors.ink;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    ctx.fillText(`${spec.title}, ${spec.unit}`, 0, 13);
    const hv = this.data[spec.headline ?? 0][(head - 1 + N) % N];
    if (Number.isFinite(hv)) {
      const warn = (spec.warnAbove !== undefined && hv > spec.warnAbove) || (spec.warnBelow !== undefined && hv < spec.warnBelow);
      ctx.font = '500 14px "IBM Plex Mono"';
      ctx.fillStyle = warn ? colors.warnInk : colors.ink;
      ctx.textAlign = 'right';
      const txt = hv.toFixed(spec.digits ?? 1);
      ctx.fillText(Number(txt) === 0 ? txt.replace('-', '') : txt.replace('-', '−'), w, 14);
    }

    // Grid and y labels.
    ctx.font = '400 10px "IBM Plex Mono"';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;
    for (let v = lo; v <= hi + step / 2; v += step) {
      const yy = Math.round(y(v)) + 0.5;
      ctx.strokeStyle = colors.grid;
      ctx.beginPath(); ctx.moveTo(left, yy); ctx.lineTo(right, yy); ctx.stroke();
      ctx.fillStyle = colors.ink2;
      ctx.fillText(Math.abs(v) < 1e-9 ? '0' : String(+v.toFixed(3)), left - 5, yy);
    }
    // Warning threshold.
    for (const t of [spec.warnAbove, spec.warnBelow]) {
      if (t === undefined || t < lo || t > hi) continue;
      const yy = Math.round(y(t)) + 0.5;
      ctx.strokeStyle = colors.warn;
      ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.moveTo(left, yy); ctx.lineTo(right, yy); ctx.stroke();
      ctx.setLineDash([]);
    }
    // Time axis: 10 s ticks.
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.strokeStyle = colors.rule;
    ctx.beginPath(); ctx.moveTo(left, bottom + 0.5); ctx.lineTo(right, bottom + 0.5); ctx.stroke();
    for (const s of [30, 20, 10, 0]) {
      const xx = Math.round(x(N - 1 - s * RATE_HZ)) + 0.5;
      ctx.beginPath(); ctx.moveTo(xx, bottom); ctx.lineTo(xx, bottom + 3); ctx.stroke();
      ctx.fillStyle = colors.ink2;
      ctx.textAlign = s === 30 ? 'left' : s === 0 ? 'right' : 'center';
      // Only the oldest tick carries the unit, so narrow plots keep their labels apart.
      ctx.fillText(s === 0 ? 'now' : s === 30 ? `${-s} s` : `${-s}`, xx, h - 1);
    }

    // Traces, right-aligned so "now" is always the right edge.
    ctx.save();
    ctx.beginPath(); ctx.rect(left, top - 2, right - left, bottom - top + 4); ctx.clip();
    spec.traces.forEach((t, k) => {
      const d = this.data[k];
      ctx.strokeStyle = colors[t.color] ?? t.color;
      ctx.lineWidth = t.width ?? 1.5;
      ctx.setLineDash(t.dashed ? [4, 3] : []);
      ctx.beginPath();
      let pen = false;
      for (let i = 0; i < count; i++) {
        const v = d[(head - count + i + N) % N];
        if (!Number.isFinite(v)) { pen = false; continue; }
        const xx = x(N - count + i), yy = y(v);
        if (pen) ctx.lineTo(xx, yy); else ctx.moveTo(xx, yy);
        pen = true;
      }
      ctx.stroke();
    });
    ctx.restore();
    ctx.setLineDash([]);

    if (spec.endLabels && count > 0) {
      // Spread the end labels so they don't overprint.
      const ends = spec.traces.map((t, k) => ({ t, v: this.data[k][(head - 1 + N) % N] }))
        .filter((e) => Number.isFinite(e.v))
        .map((e) => ({ ...e, y: y(e.v) }))
        .sort((a, b) => a.y - b.y);
      for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 11);
      ctx.font = '600 10px "IBM Plex Mono"';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      for (const e of ends) {
        ctx.fillStyle = colors[e.t.color] ?? e.t.color;
        ctx.fillText(e.t.label, right + 4, e.y);
      }
    }
  }
}

export class Recorder {
  private plots: Plot[] = [];
  private head = 0;
  private count = 0;
  private nextT = 0;
  private colors: Record<string, string> = {};

  constructor(host: HTMLElement, specs: PlotSpec[]) {
    for (const spec of specs) {
      const cell = document.createElement('div');
      const canvas = document.createElement('canvas');
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', `${spec.title} over the last 30 seconds`);
      cell.append(canvas);
      host.append(cell);
      this.plots.push(new Plot(spec, canvas));
    }
    this.colors = {
      ink: css('--ink'), ink2: css('--ink-2'), grid: css('--grid'), rule: css('--rule'),
      warn: css('--warn'), warnInk: css('--warn-ink'), cw: css('--cw'),
    };
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
  }

  resize() {
    for (const p of this.plots) p.resize();
    this.draw();
  }

  /** Offer a sample at sim time t; kept only on the 25 Hz grid. values[plot][trace]. */
  sample(t: number, values: () => number[][]) {
    if (t < this.nextT) return;
    this.nextT = Math.floor(t * RATE_HZ + 1) / RATE_HZ;
    const v = values();
    this.plots.forEach((p, i) => p.data.forEach((d, k) => (d[this.head] = v[i][k])));
    this.head = (this.head + 1) % N;
    this.count = Math.min(N, this.count + 1);
  }

  draw() {
    for (const p of this.plots) p.draw(this.head, this.count, this.colors);
  }

  /** Start again empty, for a new flight. */
  clear() {
    for (const p of this.plots) for (const d of p.data) d.fill(NaN);
    this.head = 0;
    this.count = 0;
    this.nextT = 0;
    this.draw();
  }
}
