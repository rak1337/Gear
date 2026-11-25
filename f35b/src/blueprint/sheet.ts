// A blueprint sheet in paper space: millimetres, origin bottom left, y up. Views map model metres
// onto the paper at a drawing scale. Every number a sheet prints comes from a figure, through a
// dimension, a callout or a table cell, so a sheet records which figures it shows and what length
// each dimension actually spans on the drawing.

import { fmt, type Figures } from '../spec/design/figure';

export type P = [number, number];
export type Layer = 'outline' | 'thin' | 'hidden' | 'center' | 'dim' | 'hatch' | 'text' | 'frame' | 'cut';
export type Anchor = 'start' | 'middle' | 'end';

export type Entity =
  | { t: 'line'; a: P; b: P; layer: Layer }
  | { t: 'poly'; pts: P[]; closed: boolean; fill?: boolean; layer: Layer }
  | { t: 'circle'; c: P; r: number; layer: Layer }
  /** Angles in degrees, counter-clockwise from +x, drawn from a0 to a1. */
  | { t: 'arc'; c: P; r: number; a0: number; a1: number; layer: Layer }
  | { t: 'text'; at: P; h: number; s: string; anchor: Anchor; rot: number; bold?: boolean; layer: Layer };

export type ViewKind = 'section' | 'ortho' | 'exploded' | 'detail';
export interface ViewInfo { name: string; kind: ViewKind; scale: number; box: [number, number, number, number] }
/** A dimension or callout. For a measured dimension, `drawn` is the model length it spans on the paper. */
export interface Dim { figureId: string; text: string; kind: 'linear' | 'radial' | 'note' | 'cell'; drawn?: number; view?: string }
export interface PartRow { item: number; name: string; qty: number | string; material: string; mass?: string; note?: string }

export const PAPER = { A3: { w: 420, h: 297 }, A2: { w: 594, h: 420 } } as const;
export type PaperName = keyof typeof PAPER;
export const DISCLAIMER = 'Reconstruction — estimate, not manufacturer data';
export const MARGIN = 10;
export const TITLE_W = 180, TITLE_H = 52;
const H = 2.5;

export interface Sheet {
  id: string;
  title: string;
  subtitle: string;
  paper: PaperName;
  w: number; h: number;
  entities: Entity[];
  dims: Dim[];
  views: ViewInfo[];
  parts: PartRow[];
  /** Figure ids printed on the sheet. */
  figures: Set<string>;
  /** The registry the figures come from. */
  F: Figures;
}

/** Text width estimate for layout, mm. */
export const textW = (s: string, h = H) => s.length * h * 0.56;

/** Straight hatch lines clipped to a closed polygon (even-odd), angle in degrees, spacing in the polygon's units. */
export function hatchLines(poly: P[], angle: number, spacing: number): [P, P][] {
  const a = (angle * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
  // Rotate into a frame where the hatch lines are horizontal.
  const rot = poly.map(([x, y]) => [x * c + y * s, -x * s + y * c] as P);
  const ys = rot.map((p) => p[1]);
  const y0 = Math.ceil(Math.min(...ys) / spacing) * spacing, y1 = Math.max(...ys);
  const out: [P, P][] = [];
  for (let y = y0; y <= y1; y += spacing) {
    const xs: number[] = [];
    for (let i = 0; i < rot.length; i++) {
      const [ax, ay] = rot[i], [bx, by] = rot[(i + 1) % rot.length];
      if ((ay <= y && by > y) || (by <= y && ay > y)) xs.push(ax + ((y - ay) / (by - ay)) * (bx - ax));
    }
    xs.sort((p, q) => p - q);
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const back = (x: number): P => [x * c - y * s, x * s + y * c];
      out.push([back(xs[i]), back(xs[i + 1])]);
    }
  }
  return out;
}

export class SheetBuilder {
  readonly sheet: Sheet;
  constructor(readonly F: Figures, id: string, title: string, subtitle: string, paper: PaperName) {
    const { w, h } = PAPER[paper];
    this.sheet = { id, title, subtitle, paper, w, h, entities: [], dims: [], views: [], parts: [], figures: new Set(), F };
  }
  get e() { return this.sheet.entities; }

  // Paper-space primitives.
  line(a: P, b: P, layer: Layer = 'outline') { this.e.push({ t: 'line', a, b, layer }); }
  poly(pts: P[], closed = false, layer: Layer = 'outline', fill = false) { if (pts.length > 1) this.e.push({ t: 'poly', pts, closed, layer, fill }); }
  circle(c: P, r: number, layer: Layer = 'outline') { this.e.push({ t: 'circle', c, r, layer }); }
  arc(c: P, r: number, a0: number, a1: number, layer: Layer = 'outline') { this.e.push({ t: 'arc', c, r, a0, a1, layer }); }
  text(at: P, s: string, o: { h?: number; anchor?: Anchor; rot?: number; bold?: boolean; layer?: Layer } = {}) {
    this.e.push({ t: 'text', at, s, h: o.h ?? H, anchor: o.anchor ?? 'start', rot: o.rot ?? 0, bold: o.bold, layer: o.layer ?? 'text' });
  }
  rect(x0: number, y0: number, x1: number, y1: number, layer: Layer = 'frame') { this.poly([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], true, layer); }
  hatch(poly: P[], angle = 45, spacing = 1.6) { for (const [a, b] of hatchLines(poly, angle, spacing)) this.line(a, b, 'hatch'); }
  arrow(tip: P, from: P, layer: Layer = 'dim') {
    const dx = tip[0] - from[0], dy = tip[1] - from[1], L = Math.hypot(dx, dy) || 1;
    const ux = dx / L, uy = dy / L, len = 2.8, half = 0.8;
    const b: P = [tip[0] - ux * len, tip[1] - uy * len];
    this.poly([tip, [b[0] - uy * half, b[1] + ux * half], [b[0] + uy * half, b[1] - ux * half]], true, layer, true);
  }

  /** The figure's printed value. Records that the sheet shows it. */
  fig(id: string, digits?: number): string { this.sheet.figures.add(id); return fmt(this.F.get(id), digits); }

  view(name: string, kind: ViewKind, origin: P, scale: number, box: [number, number, number, number]) {
    const v = new View(this, name, kind, origin, scale);
    this.sheet.views.push({ name, kind, scale, box });
    return v;
  }

  /** A callout in paper space: arrow at `at`, text at `to`. */
  leader(at: P, to: P, s: string, figureId?: string, view?: string) {
    this.line(at, to, 'dim');
    this.arrow(at, to);
    const right = to[0] >= at[0];
    const sh: P = [to[0] + (right ? 3 : -3), to[1]];
    this.line(to, sh, 'dim');
    this.text([sh[0] + (right ? 1 : -1), sh[1] - H / 2.6], s, { anchor: right ? 'start' : 'end' });
    if (figureId) this.sheet.dims.push({ figureId, text: s, kind: 'note', view });
  }
  balloon(at: P, to: P, n: number) {
    this.line(at, [to[0], to[1]], 'thin');
    this.e.push({ t: 'circle', c: at, r: 0.6, layer: 'thin' });
    this.circle(to, 3.6, 'thin');
    this.text([to[0], to[1] - 1.2], String(n), { anchor: 'middle', h: 3 });
  }

  /** A table: columns of [title, width]; cells are text or a figure id with optional digits. */
  table(x: number, yTop: number, cols: [string, number][], rows: (string | { fig: string; d?: number })[][], rowH = 5) {
    const W = cols.reduce((a, c) => a + c[1], 0), Hh = rowH * (rows.length + 1);
    this.rect(x, yTop - Hh, x + W, yTop, 'frame');
    let cx = x;
    for (const [i, [title, w]] of cols.entries()) {
      if (i) this.line([cx, yTop], [cx, yTop - Hh], 'thin');
      this.text([cx + 1.2, yTop - rowH + 1.5], title, { bold: true, h: 2.2 });
      cx += w;
    }
    for (let r = 0; r <= rows.length; r++) this.line([x, yTop - rowH * (r + 1)], [x + W, yTop - rowH * (r + 1)], r === 0 ? 'frame' : 'thin');
    rows.forEach((row, r) => {
      let px = x;
      row.forEach((cell, c) => {
        const s = typeof cell === 'string' ? cell : this.fig(cell.fig, cell.d);
        if (typeof cell !== 'string') this.sheet.dims.push({ figureId: cell.fig, text: s, kind: 'cell' });
        this.text([px + 1.2, yTop - rowH * (r + 2) + 1.5], s, { h: 2.2 });
        px += cols[c][1];
      });
    });
    return { w: W, h: Hh };
  }

  /** Border, zone marks, title block with the disclaimer, and the parts list above it. */
  finish(o: { scale: string; sheetNo: string; drawingNo: string; parts?: PartRow[]; notes?: string[] }) {
    const { w, h } = this.sheet, m = MARGIN;
    this.rect(5, 5, w - 5, h - 5, 'frame');
    this.rect(m, m, w - m, h - m, 'frame');
    // Zones: letters up the side, numbers along the top.
    const nx = Math.round((w - 2 * m) / 50), ny = Math.round((h - 2 * m) / 50);
    for (let i = 0; i <= nx; i++) { const x = m + ((w - 2 * m) * i) / nx; this.line([x, h - m], [x, h - 5], 'frame'); this.line([x, m], [x, 5], 'frame'); }
    for (let i = 0; i < nx; i++) { const x = m + ((w - 2 * m) * (i + 0.5)) / nx; this.text([x, h - 8.6], String(nx - i), { anchor: 'middle', h: 2.4 }); this.text([x, 6.4], String(nx - i), { anchor: 'middle', h: 2.4 }); }
    for (let i = 0; i <= ny; i++) { const y = m + ((h - 2 * m) * i) / ny; this.line([5, y], [m, y], 'frame'); this.line([w - m, y], [w - 5, y], 'frame'); }
    for (let i = 0; i < ny; i++) { const y = m + ((h - 2 * m) * (i + 0.5)) / ny, L = String.fromCharCode(65 + i); this.text([7.5, y - 1], L, { anchor: 'middle', h: 2.4 }); this.text([w - 7.5, y - 1], L, { anchor: 'middle', h: 2.4 }); }

    // Title block.
    const x0 = w - m - TITLE_W, y0 = m, x1 = w - m, y1 = m + TITLE_H;
    this.rect(x0, y0, x1, y1, 'frame');
    this.poly([[x0, y1 - 9], [x1, y1 - 9]], false, 'frame');
    this.rect(x0, y1 - 9, x1, y1, 'frame');
    this.text([x0 + 3, y1 - 6.4], DISCLAIMER, { h: 3.4, bold: true });
    this.text([x0 + 3, y1 - 17], this.sheet.title, { h: 5, bold: true });
    this.text([x0 + 3, y1 - 23], this.sheet.subtitle, { h: 2.6 });
    this.line([x0, y0 + 19], [x1, y0 + 19], 'frame');
    const cells: [string, string, number][] = [['Drawing', o.drawingNo, 0], ['Sheet', o.sheetNo, 58], ['Scale', o.scale, 88], ['Units', 'mm, degrees', 128]];
    for (const [k, v, dx] of cells) {
      if (dx) this.line([x0 + dx, y0 + 19], [x0 + dx, y0 + 9.5], 'thin');
      this.text([x0 + dx + 2, y0 + 15.5], k, { h: 2 });
      this.text([x0 + dx + 2, y0 + 11.2], v, { h: 2.8, bold: true });
    }
    this.line([x0, y0 + 9.5], [x1, y0 + 9.5], 'thin');
    const grades = { official: 0, analyst: 0, approx: 0 };
    for (const id of this.sheet.figures) grades[this.F.get(id).grade]++;
    this.text([x0 + 2, y0 + 5.6], `F135-PW-600 reconstruction from public data, physics and typical practice. Figures on this sheet: ${grades.official} official, ${grades.analyst} analyst, ${grades.approx} approx.`, { h: 1.9 });
    this.text([x0 + 2, y0 + 2.2], 'Third-angle projection. Dimensions are design estimates; every one is traceable to its figure in src/spec.', { h: 1.9 });

    // Parts list, growing upwards from the title block.
    const parts = o.parts ?? [];
    this.sheet.parts = parts;
    if (parts.length) {
      const cols: [string, number][] = [['Item', 12], ['Part', 66], ['Qty', 14], ['Material', 46], ['Mass, each', 42]];
      const rowH = 5, top = y1 + rowH * (parts.length + 1) + 2;
      this.table(x0, top, cols, [...parts].reverse().map((p) => [String(p.item), p.name, String(p.qty), p.material, p.mass ?? '—']), rowH);
      this.text([x0, top + 2], 'Parts list', { h: 3, bold: true });
    }
    if (o.notes?.length) {
      const ny0 = m + 4;
      o.notes.forEach((n, i) => this.text([m + 4, ny0 + (o.notes!.length - 1 - i) * 4], `${i + 1}. ${n}`, { h: 2.2 }));
      this.text([m + 4, ny0 + o.notes.length * 4 + 1], 'Notes', { h: 3, bold: true });
    }
    return this.sheet;
  }
}

/** A view: model metres (x along the engine axis, r up) mapped onto the paper. */
export class View {
  constructor(readonly b: SheetBuilder, readonly name: string, readonly kind: ViewKind, readonly origin: P, readonly scale: number) {}
  /** Model metres to paper mm. */
  p = (x: number, y: number): P => [this.origin[0] + (x * 1000) / this.scale, this.origin[1] + (y * 1000) / this.scale];
  mm = (m: number) => (m * 1000) / this.scale;
  line(a: P, c: P, layer: Layer = 'outline') { this.b.line(this.p(...a), this.p(...c), layer); }
  poly(pts: P[], closed = false, layer: Layer = 'outline') { this.b.poly(pts.map((q) => this.p(...q)), closed, layer); }
  circle(c: P, r: number, layer: Layer = 'outline') { this.b.circle(this.p(...c), this.mm(r), layer); }
  arc(c: P, r: number, a0: number, a1: number, layer: Layer = 'outline') { this.b.arc(this.p(...c), this.mm(r), a0, a1, layer); }
  /** A closed outline, hatched as cut material. */
  cut(pts: P[], angle = 45, spacing = 1.4) { const q = pts.map((z) => this.p(...z)); this.b.poly(q, true, 'outline'); this.b.hatch(q, angle, spacing); }
  centre(x0: number, x1: number, y = 0) { this.b.line(this.p(x0, y), this.p(x1, y), 'center'); }
  label(s: string, at: P, sub?: string) {
    this.b.text(at, s, { h: 3.6, bold: true, anchor: 'middle' });
    this.b.text([at[0], at[1] - 4.5], sub ?? `Scale 1:${this.scale}`, { h: 2.4, anchor: 'middle' });
  }

  /** Horizontal dimension between model x1 and x2, measured on features at model heights ya and yb, offset in paper mm (+ above). */
  dimX(x1: number, x2: number, ya: number, yb: number, offset: number, figureId: string, o: { prefix?: string; digits?: number; at?: number } = {}) {
    const a = this.p(x1, ya), c = this.p(x2, yb);
    const yl = o.at ?? (offset > 0 ? Math.max(a[1], c[1]) : Math.min(a[1], c[1])) + offset;
    const sg = Math.sign(offset);
    this.b.line([a[0], a[1] + sg], [a[0], yl + 2 * sg], 'dim');
    this.b.line([c[0], c[1] + sg], [c[0], yl + 2 * sg], 'dim');
    this.dimLine([a[0], yl], [c[0], yl], (o.prefix ?? '') + this.b.fig(figureId, o.digits), 0);
    this.b.sheet.dims.push({ figureId, text: this.b.fig(figureId, o.digits), kind: 'linear', drawn: Math.abs(x2 - x1), view: this.name });
  }
  /** Vertical dimension between model heights y1 and y2 at features at model x positions xa and xb. `factor` 2 dimensions a diameter from a radius pair about the axis. */
  dimY(y1: number, y2: number, xa: number, xb: number, offset: number, figureId: string, o: { prefix?: string; digits?: number; factor?: number; at?: number } = {}) {
    const a = this.p(xa, y1), c = this.p(xb, y2);
    const xl = o.at ?? (offset > 0 ? Math.max(a[0], c[0]) : Math.min(a[0], c[0])) + offset;
    const sg = Math.sign(offset);
    this.b.line([a[0] + sg, a[1]], [xl + 2 * sg, a[1]], 'dim');
    this.b.line([c[0] + sg, c[1]], [xl + 2 * sg, c[1]], 'dim');
    this.dimLine([xl, a[1]], [xl, c[1]], (o.prefix ?? '') + this.b.fig(figureId, o.digits), 90);
    this.b.sheet.dims.push({ figureId, text: this.b.fig(figureId, o.digits), kind: 'linear', drawn: Math.abs(y2 - y1) * (o.factor ?? 1), view: this.name });
  }
  /** Radius or diameter of a circle drawn in this view, by a leader at the given angle. */
  dimR(c: P, r: number, angleDeg: number, figureId: string, o: { diameter?: boolean; len?: number; digits?: number } = {}) {
    const a = (angleDeg * Math.PI) / 180, pc = this.p(...c), R = this.mm(r);
    const at: P = [pc[0] + R * Math.cos(a), pc[1] + R * Math.sin(a)];
    const L = o.len ?? 12, to: P = [at[0] + L * Math.cos(a), at[1] + L * Math.sin(a)];
    const s = (o.diameter ? 'Ø' : 'R') + this.b.fig(figureId, o.digits);
    this.b.leader(at, to, s);
    this.b.sheet.dims.push({ figureId, text: s, kind: 'radial', drawn: o.diameter ? 2 * r : r, view: this.name });
  }
  /** A callout from a model point with the figure's value. */
  note(at: P, dx: number, dy: number, prefix: string, figureId: string, digits?: number) {
    const pa = this.p(...at);
    this.b.leader(pa, [pa[0] + dx, pa[1] + dy], `${prefix}${this.b.fig(figureId, digits)}`, figureId, this.name);
  }
  private dimLine(a: P, c: P, s: string, rot: number) {
    this.b.line(a, c, 'dim');
    const L = Math.hypot(c[0] - a[0], c[1] - a[1]);
    if (L > 7) { this.b.arrow(a, c); this.b.arrow(c, a); }
    else {
      const ux = (c[0] - a[0]) / (L || 1), uy = (c[1] - a[1]) / (L || 1);
      this.b.arrow(a, [a[0] - ux * 4, a[1] - uy * 4]); this.b.arrow(c, [c[0] + ux * 4, c[1] + uy * 4]);
      this.b.line(a, [a[0] - ux * 5, a[1] - uy * 5], 'dim'); this.b.line(c, [c[0] + ux * 5, c[1] + uy * 5], 'dim');
    }
    const mid: P = [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2];
    const tw = textW(s), fits = L > tw + 2;
    if (rot === 0) this.b.text(fits ? [mid[0], mid[1] + 0.9] : [Math.max(a[0], c[0]) + 6, mid[1] + 0.9], s, { anchor: fits ? 'middle' : 'start' });
    else this.b.text(fits ? [mid[0] - 0.9, mid[1]] : [mid[0] - 0.9, Math.max(a[1], c[1]) + 6], s, { anchor: fits ? 'middle' : 'start', rot: 90 });
  }
}
