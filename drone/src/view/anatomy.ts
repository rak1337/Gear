// Chapter 2, Anatomy: an illustrated parts breakdown. The exploded drawing carries item balloons,
// the parts list and spec card sit beside it, and the mass and power budgets run along the bottom.
// Everything here reads the catalogue and the hover budget; nothing changes the simulation.

import * as THREE from 'three';
import { ITEMS, itemMass, itemOf, type Item } from '../airframe/anatomy';
import { BUDGET_SOC, RESERVE_SOC, endurance, hoverPoint, massBudget, massCost, powerBudget } from '../airframe/budget';
import { PARTS } from '../airframe/spec';
import type { Vec3 } from '../math/vec';
import type { AirframeModel } from './model';

const NS = 'http://www.w3.org/2000/svg';
const part = (id: string) => PARTS.find((p) => p.id === id)!;

/** Where each item's leader line lands, body frame, assembled. Defaults to the part's centre. */
const ANCHOR: Record<string, Vec3> = {
  frame: [0.07, -0.12, 0.024],
  gear: [0.15, -0.16, -0.231],
  battery: [0.04, -0.045, -0.07],
  pdb: [0.04, -0.06, 0.031],
  fc: [0.0, -0.025, 0.048],
  radio: [-0.07, -0.02, 0.05],
  gps: [-0.1, -0.03, 0.258],
  gimbal: [0.13, -0.035, -0.13],
};

const MASS_TONE = ['#13233a', '#2f4a6b', '#5f7d9c', '#9bb2c6', '#cad7e2'];
// Useful work in ink; the losses in the second ink, darkest first.
const POWER_TONE: Record<string, string> = { lift: '#13233a', copper: '#2a64ad', iron: '#6f93c4', pack: '#a9bfd8', avionics: '#cad7e2' };
/** Which power rows an item is responsible for. */
const POWER_OF: Record<string, string[]> = {
  'GX4-201': ['copper', 'iron'], 'GX4-202': ['lift'], 'GX4-302': ['pack'],
  'GX4-401': ['avionics'], 'GX4-402': ['avionics'], 'GX4-403': ['avionics'], 'GX4-501': ['avionics'],
};

const luminance = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
};
const kgFmt = (kg: number) => (kg < 1 ? `${Math.round(kg * 1000)} g` : `${kg.toFixed(2)} kg`);
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

interface Balloon { g: SVGGElement; line: SVGLineElement; dot: SVGCircleElement; circle: SVGCircleElement; text: SVGTextElement }

export class Anatomy {
  selected: Item | null = null;
  hovered: Item | null = null;
  /** Explode factor now and where it is heading. */
  explode = 0;
  explodeTarget = 1;
  balloonsOn = true;
  /** Only the open chapter listens to the pointer. */
  active = false;

  private rows = new Map<Item, HTMLTableRowElement>();
  private balloons = new Map<Item, Balloon>();
  private massSegs = new Map<string, HTMLElement>();
  private powerSegs = new Map<string, HTMLElement>();
  private share!: HTMLElement;
  private ray = new THREE.Raycaster();
  private box = new THREE.Box3();
  private hover = hoverPoint(PARTS);
  private total = PARTS.reduce((s, p) => s + p.mass, 0);
  private costs = new Map(ITEMS.map((it) => [it, massCost(it.parts)]));
  private reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(
    private model: AirframeModel,
    private canvas: HTMLCanvasElement,
    private svg: SVGSVGElement,
    private card: HTMLElement,
    list: HTMLTableElement,
    budgets: HTMLElement,
    private getCamera: () => THREE.Camera,
  ) {
    this.buildList(list);
    this.buildBudgets(budgets);
    this.buildBalloons();
    this.renderCard();
    this.bindPointer();
  }

  // Selection ---------------------------------------------------------------------------------

  select(it: Item | null) {
    this.selected = it === this.selected ? null : it;
    this.refresh();
    if (this.selected) this.reveal(this.selected);
  }

  step(dir: 1 | -1) {
    const i = this.selected ? this.selected.n - 1 + dir : dir === 1 ? 0 : ITEMS.length - 1;
    this.selected = ITEMS[(i + ITEMS.length) % ITEMS.length];
    this.refresh();
    this.reveal(this.selected);
  }

  /** Bring a row into view inside the parts list, without scrolling the page. */
  private reveal(it: Item | null) {
    const tr = it && this.rows.get(it);
    const box = tr?.closest<HTMLElement>('.list');
    if (!tr || !box || box.scrollHeight <= box.clientHeight) return;
    const r = tr.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (r.top < b.top + 40) box.scrollTop += r.top - b.top - 40;
    else if (r.bottom > b.bottom) box.scrollTop += r.bottom - b.bottom;
  }

  private setHover(it: Item | null) {
    if (it === this.hovered) return;
    this.hovered = it;
    this.canvas.style.cursor = it ? 'pointer' : '';
    this.refresh(false);
  }

  refresh(card = true) {
    this.model.setFocus(this.selected?.parts ?? null, this.hovered?.parts ?? null);
    for (const [it, tr] of this.rows) {
      tr.classList.toggle('on', it === this.selected);
      tr.classList.toggle('hov', it === this.hovered);
      tr.querySelector('button')!.setAttribute('aria-pressed', String(it === this.selected));
    }
    for (const [it, b] of this.balloons) {
      b.g.classList.toggle('on', it === this.selected);
      b.g.classList.toggle('hov', it === this.hovered);
      b.g.classList.toggle('dim', !!this.selected && it !== this.selected);
    }
    const group = this.selected ? part(this.selected.parts[0]).group : null;
    for (const [k, el] of this.massSegs) el.classList.toggle('dim', !!group && k.split(':')[0] !== group);
    this.placeShare();
    const pk = this.selected ? POWER_OF[this.selected.partNo] ?? [] : null;
    for (const [k, el] of this.powerSegs) el.classList.toggle('dim', !!pk && !pk.includes(k.split(':')[0]));
    if (card) this.renderCard();
  }

  private bindPointer() {
    let down: { x: number; y: number } | null = null;
    const at = (e: PointerEvent) => {
      const r = this.canvas.getBoundingClientRect();
      this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), this.getCamera());
      const id = this.model.pick(this.ray);
      return id ? itemOf(id) : null;
    };
    this.canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
    this.canvas.addEventListener('pointermove', (e) => { if (this.active && !e.buttons) this.setHover(at(e)); });
    this.canvas.addEventListener('pointerleave', () => this.active && this.setHover(null));
    this.canvas.addEventListener('pointerup', (e) => {
      // A drag is an orbit, not a click.
      if (!this.active || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
      const it = at(e);
      if (it) this.select(it);
      else if (this.selected) this.select(null);
    });
  }

  // Parts list ------------------------------------------------------------------------------

  private buildList(table: HTMLTableElement) {
    const body = table.tBodies[0];
    for (const it of ITEMS) {
      const tr = document.createElement('tr');
      tr.innerHTML = `<td class="n">${it.n}</td><td><button type="button" aria-pressed="false">${esc(it.name)}</button><span>${it.partNo}</span></td>`
        + `<td>${it.parts.length}</td><td>${kgFmt(itemMass(it))}</td>`;
      tr.querySelector('button')!.addEventListener('click', () => this.select(it));
      tr.addEventListener('pointerenter', () => this.setHover(it));
      tr.addEventListener('pointerleave', () => this.setHover(null));
      body.append(tr);
      this.rows.set(it, tr);
    }
    const foot = table.createTFoot().insertRow();
    foot.innerHTML = `<td></td><td>All up</td><td>${PARTS.length}</td><td>${kgFmt(this.total)}</td>`;
  }

  private placeShare() {
    const it = this.selected;
    this.share.hidden = !it;
    if (!it) return;
    // Groups sit in budget order, so the slice starts where its group starts.
    const group = part(it.parts[0]).group;
    let before = 0;
    for (const m of massBudget()) { if (m.group === group) break; before += m.kg; }
    // Within the group, earlier items come first.
    for (const o of ITEMS) {
      if (o === it) break;
      if (part(o.parts[0]).group === group) before += itemMass(o);
    }
    this.share.style.left = `${(before / this.total) * 100}%`;
    this.share.style.width = `${(itemMass(it) / this.total) * 100}%`;
  }

  // Spec card -------------------------------------------------------------------------------

  private renderCard() {
    const it = this.selected;
    if (!it) {
      this.card.innerHTML = `<h2>Spec card</h2><p class="empty">Select a part in the drawing or the list to see what it does, what it costs to carry, and what happens without it.</p>`
        + `<p class="empty-keys"><kbd>↑</kbd><kbd>↓</kbd> step through the parts list</p>`;
      return;
    }
    const c = this.costs.get(it)!;
    const share = (itemMass(it) / this.total) * 100;
    const specs = it.specs().map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
    this.card.innerHTML = `
      <header class="card-head">
        <span class="balloon" aria-hidden="true">${it.n}</span>
        <div><h3>${esc(it.name)}</h3><p>Item ${it.n}, ${it.partNo}, quantity ${it.parts.length}</p></div>
      </header>
      <p class="role">${esc(it.role)}</p>
      <dl class="spec">${specs}</dl>
      <dl class="cost">
        <div><dt>Share of mass</dt><dd>${kgFmt(itemMass(it))}<small>${share.toFixed(0)}%</small></dd></div>
        <div><dt>Cost to carry</dt><dd>${c.watts.toFixed(0)}<small>W at hover</small></dd></div>
        <div><dt>Flight time it takes</dt><dd>${c.minutes.toFixed(1)}<small>min</small></dd></div>
      </dl>
      <div class="without"><h4>Without it</h4><p>${esc(it.without)}</p></div>`;
  }

  // Budgets ---------------------------------------------------------------------------------

  private buildBudgets(host: HTMLElement) {
    const mass = massBudget();
    const rows = powerBudget(this.hover);
    const watts = rows.reduce((s, r) => s + r.watts, 0);
    const bar = (title: string, note: string, parts: { key: string; label: string; value: number; text: string; tone: string }[], total: number, segs: Map<string, HTMLElement>) => {
      const box = document.createElement('div');
      box.className = 'budget';
      box.innerHTML = `<h2>${title} <span>${note}</span></h2><div class="bar" role="img"></div><ul class="legend"></ul>`;
      const barEl = box.querySelector('.bar') as HTMLElement;
      barEl.setAttribute('aria-label', `${title}: ${parts.map((p) => `${p.label} ${p.text}`).join(', ')}`);
      const legend = box.querySelector('.legend')!;
      for (const p of parts) {
        const seg = document.createElement('div');
        seg.style.flexGrow = String(p.value / total);
        seg.style.background = p.tone;
        const pct = (p.value / total) * 100;
        seg.innerHTML = pct > 9 ? `<span>${pct.toFixed(0)}%</span>` : '';
        if (luminance(p.tone) > 0.45) seg.classList.add('light');
        barEl.append(seg);
        const li = document.createElement('li');
        li.innerHTML = `<i style="background:${p.tone}"></i>${p.label}<b>${p.text}</b>`;
        legend.append(li);
        segs.set(p.key, seg);
        segs.set(`${p.key}:li`, li);
      }
      host.append(box);
      return barEl;
    };
    const massBar = bar('Mass budget', `${kgFmt(this.total)} all up`, mass.map((m, i) => ({
      key: m.group, label: m.label, value: m.kg, text: kgFmt(m.kg), tone: MASS_TONE[i],
    })), this.total, this.massSegs);
    // The selected item's own slice, drawn over its group's segment.
    this.share = document.createElement('i');
    this.share.className = 'share';
    massBar.append(this.share);
    bar('Power at hover',
      `${watts.toFixed(0)} W from the pack at ${BUDGET_SOC * 100}%, ${endurance().toFixed(1)} min down to ${RESERVE_SOC * 100}%`,
      rows.map((r) => ({ key: r.key, label: r.label, value: r.watts, text: `${r.watts.toFixed(0)} W`, tone: POWER_TONE[r.key] })),
      watts, this.powerSegs);
  }

  // Balloons --------------------------------------------------------------------------------

  private buildBalloons() {
    for (const it of ITEMS) {
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('class', 'balloon-g');
      const line = document.createElementNS(NS, 'line');
      const dot = document.createElementNS(NS, 'circle');
      dot.setAttribute('r', '2.5');
      dot.setAttribute('class', 'dot');
      const circle = document.createElementNS(NS, 'circle');
      circle.setAttribute('r', '11');
      circle.setAttribute('class', 'ring');
      const text = document.createElementNS(NS, 'text');
      text.textContent = String(it.n);
      text.setAttribute('text-anchor', 'middle');
      const title = document.createElementNS(NS, 'title');
      title.textContent = `${it.n} ${it.name}`;
      g.append(title, line, dot, circle, text);
      g.addEventListener('click', () => this.select(it));
      g.addEventListener('pointerenter', () => this.setHover(it));
      g.addEventListener('pointerleave', () => this.setHover(null));
      this.svg.append(g);
      this.balloons.set(it, { g, line, dot, circle, text });
    }
  }

  /** Per frame: ease the explode factor, then lay the balloons out beside the drawing. */
  tick(dt: number, w: number, h: number, top = 70) {
    const d = this.explodeTarget - this.explode;
    this.explode = this.reduceMotion.matches || Math.abs(d) < 1e-3 ? this.explodeTarget : this.explode + d * Math.min(1, dt * 7);
    this.model.setExplode(this.explode);
    this.layoutBalloons(w, h, top);
  }

  private layoutBalloons(w: number, h: number, top: number) {
    this.svg.style.display = this.balloonsOn ? '' : 'none';
    if (!this.balloonsOn || w < 50) return;
    const cam = this.getCamera();
    const camPos = cam.getWorldPosition(new THREE.Vector3());
    const pts = ITEMS.map((it) => {
      // Per-arm items: point at the nearest copy (or the next nearest, to spread the leaders).
      let id = it.parts[0];
      if (it.parts.length > 1) {
        const ranked = [...it.parts].sort((a, b) => this.world(a).distanceTo(camPos) - this.world(b).distanceTo(camPos));
        id = ranked[it.partNo === 'GX4-301' || it.partNo === 'GX4-202' ? 1 : 0];
      }
      const p = this.world(id).project(cam);
      return { it, x: (p.x * 0.5 + 0.5) * w, y: (-p.y * 0.5 + 0.5) * h };
    });
    // Columns stand just clear of the drawing's outline, half the items on each side.
    this.box.setFromObject(this.model.root);
    let minX = Infinity, maxX = -Infinity;
    for (let k = 0; k < 8; k++) {
      const c = new THREE.Vector3(k & 1 ? this.box.max.x : this.box.min.x, k & 2 ? this.box.max.y : this.box.min.y, k & 4 ? this.box.max.z : this.box.min.z).project(cam);
      const x = (c.x * 0.5 + 0.5) * w;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
    }
    const byX = [...pts].sort((a, b) => a.x - b.x);
    const half = Math.ceil(byX.length / 2);
    const bottom = h - 44, gap = Math.min(28, (bottom - top) / 5);
    for (const side of [-1, 1]) {
      const col = (side < 0 ? byX.slice(0, half) : byX.slice(half)).sort((a, b) => a.y - b.y);
      const x = side < 0 ? Math.max(24, minX - 24) : Math.min(w - 24, maxX + 24);
      // Even out the column: push down to clear the one above, then back up from the bottom.
      const ys = col.map((p) => Math.min(bottom, Math.max(top, p.y)));
      for (let i = 1; i < ys.length; i++) ys[i] = Math.max(ys[i], ys[i - 1] + gap);
      for (let i = ys.length - 1; i >= 0; i--) {
        if (ys[i] > bottom - (ys.length - 1 - i) * gap) ys[i] = bottom - (ys.length - 1 - i) * gap;
        if (i > 0) ys[i - 1] = Math.min(ys[i - 1], ys[i] - gap);
      }
      col.forEach((p, i) => {
        const b = this.balloons.get(p.it)!;
        const y = ys[i];
        const dx = p.x - x, dy = p.y - y, n = Math.hypot(dx, dy) || 1;
        b.circle.setAttribute('cx', String(x));
        b.circle.setAttribute('cy', String(y));
        b.text.setAttribute('x', String(x));
        b.text.setAttribute('y', String(y + 4.5));
        b.line.setAttribute('x1', String(x + (dx / n) * 11));
        b.line.setAttribute('y1', String(y + (dy / n) * 11));
        b.line.setAttribute('x2', String(p.x));
        b.line.setAttribute('y2', String(p.y));
        b.dot.setAttribute('cx', String(p.x));
        b.dot.setAttribute('cy', String(p.y));
      });
    }
  }

  private world(id: string) {
    const g = this.model.parts.get(id)!;
    const a = ANCHOR[id] ?? part(id).pos;
    return g.localToWorld(new THREE.Vector3(...a));
  }
}
