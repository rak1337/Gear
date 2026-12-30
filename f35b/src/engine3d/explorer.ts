// The explorer page shell, shared by the engine and the aircraft: the wordmark, the spec stack,
// breadcrumbs, the part card, pointer picking, the toolbars and the keys. Each page brings its own
// part tree and says how to name a part's module and which figures to show on its card.

import * as THREE from 'three';
import type { Grade } from '../spec/sources';
import { leaves, walkParts, type Part, type System } from './tree';
import { partAt, partHash } from './link';
import { EngineScene, type Look } from './scene';

/** One line of a part card: a figure, already formatted, with its grade. */
export interface CardFigure { label: string; value: string; grade: Grade; how?: string }

export interface ExplorerConfig {
  root: Part;
  geos: Map<string, THREE.BufferGeometry>;
  scene?: ConstructorParameters<typeof EngineScene>[3];
  /** The line under the wordmark. */
  sub: string;
  /** The spec stack, label and formatted value. */
  spec: [string, string][];
  /** The word after the wordmark's name for the picked part (or nothing picked). */
  word(p: Part | null): string;
  figures(p: Part): CardFigure[];
  /** What the card calls the figures it has no room for. */
  more?: string;
  /** Pages to go to from a part's card. */
  links?(p: Part): { label: string; href: string }[];
}

export function mountExplorer(c: ExplorerConfig) {
  const { root, geos } = c;
  const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
  const view = new EngineScene(canvas, root, geos, c.scene);
  const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
  const count = (p: Part) => [...leaves(p)].length;
  const GRADE = { official: 'official', analyst: 'analyst', approx: 'approx.' } as const;

  $('#sub').textContent = c.sub;
  $('#specs').innerHTML = c.spec.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');

  let sel: Part | null = null;

  /** The part a click on a leaf means: the first closed part on the way down from the root. */
  function target(leaf: Part): Part {
    const path: Part[] = [];
    for (let q: Part | null = leaf; q; q = q.parent) path.unshift(q);
    for (const p of path) if (!view.isOpen(p)) return p;
    return leaf;
  }
  const pathOf = (p: Part) => { const out: Part[] = []; for (let q: Part | null = p; q; q = q.parent) out.unshift(q); return out; };

  function select(p: Part | null, frame = false) {
    sel = p;
    view.select(p);
    if (view.isolated() && p && !pathOf(p).includes(view.isolated()!)) isolate(null);
    if (frame && p) view.frame(view.boxOf(p, true));
    // Keep the hash on the picked part, so the address links to it.
    history.replaceState(null, '', p && p !== root ? partHash.write(p.id) : location.pathname + location.search);
    render();
  }
  /** Open every assembly on the way down to a part, then pick and frame it. */
  function goTo(id: string | null) {
    const p = id ? partAt(root, id) : null;
    if (!p || p === root) return;
    for (let q = p.parent; q; q = q.parent) view.open(q);
    select(p, true);
  }
  function breakApart(p: Part | null = sel ?? root) {
    if (!p || !p.children.length) return;
    view.open(p);
    select(p);
    view.frame(view.boxOf(view.isolated() ?? p, true), 1.1);
  }
  function stepBack() {
    if (!sel) { if (view.isOpen(root)) { view.close(root); view.frame(view.boxOf(root, true)); } return; }
    if (view.isOpen(sel)) { view.close(sel); view.frame(view.boxOf(sel, true)); render(); return; }
    const up = sel.parent;
    if (up) view.close(up);
    select(up, true);
  }
  function isolate(p: Part | null) {
    view.isolate(p);
    $('#isolate').setAttribute('aria-pressed', String(!!p));
    if (p) view.frame(view.boxOf(p, true));
  }

  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
  const kindOf = (p: Part) => (p.leaf ? 'Part' : view.isOpen(p) ? 'Assembly, apart' : 'Assembly');

  function render() {
    $('#word').textContent = c.word(sel);
    // Breadcrumbs.
    const crumbs = $('#crumbs');
    crumbs.innerHTML = '';
    const trail = sel ? pathOf(sel) : [root];
    trail.forEach((p, i) => {
      if (i) crumbs.append(Object.assign(document.createElement('span'), { textContent: '/' }));
      const b = document.createElement('button');
      b.textContent = p.label;
      b.onclick = () => { for (const c of p.children) view.close(c); select(p, true); };
      crumbs.append(b);
    });
    // Card.
    const card = $('#card');
    card.hidden = !sel;
    view.setInset(sel && innerWidth > 900 ? 354 : 0);
    if (sel) {
      const p = sel, figs = c.figures(p), shown = figs.slice(0, 9), n = count(p), links = c.links?.(p) ?? [];
      card.innerHTML = `
        <p class="kind mono">${kindOf(p)}</p>
        <h2>${esc(p.label)}</h2>
        ${p.about ? `<p class="about">${esc(p.about)}</p>` : ''}
        ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
        ${n > 1 ? `<p class="count mono">${n.toLocaleString('en-GB')} parts inside · ${p.children.length} at the next level</p>` : ''}
        ${shown.length ? `<ul class="figs">${shown.map((f) => `<li title="${esc(f.how ?? '')}"><span>${esc(f.label)}<i>${GRADE[f.grade]}</i></span><b>${esc(f.value)}</b></li>`).join('')}</ul>` : ''}
        ${figs.length > shown.length ? `<p class="more mono">+ ${figs.length - shown.length} ${esc(c.more ?? 'more figures')}</p>` : ''}
        <div class="row">
          ${p.children.length ? `<button data-act="toggle">${view.isOpen(p) ? 'Put back' : 'Break apart'}</button>` : ''}
          <button data-act="isolate">${view.isolated() === p ? 'Show all' : 'Isolate'}</button>
          <button data-act="frame">Frame</button>
          ${p.parent ? '<button data-act="up">Up a level</button>' : ''}
          ${links.map((l) => `<a class="go" href="${esc(l.href)}">${esc(l.label)} →</a>`).join('')}
        </div>`;
      card.querySelectorAll<HTMLButtonElement>('[data-act]').forEach((b) => (b.onclick = () => {
        const a = b.dataset.act;
        if (a === 'toggle') { if (view.isOpen(p)) { view.close(p); view.frame(view.boxOf(p, true)); render(); } else breakApart(p); }
        if (a === 'isolate') { isolate(view.isolated() === p ? null : p); render(); }
        if (a === 'frame') view.frame(view.boxOf(p));
        if (a === 'up') select(p.parent, true);
      }));
    }
    ($('#break') as HTMLButtonElement).disabled = !!sel && !sel.children.length;
  }

  // Pointer: hover shows the label, click picks, double-click breaks apart.
  const tip = $('#tip');
  let down: { x: number; y: number } | null = null, pending: { x: number; y: number } | null = null;
  canvas.addEventListener('pointermove', (e) => { pending = { x: e.offsetX, y: e.offsetY }; tip.style.left = `${e.clientX}px`; tip.style.top = `${e.clientY}px`; });
  canvas.addEventListener('pointerleave', () => { pending = null; view.hover(null); tip.hidden = true; });
  canvas.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
  canvas.addEventListener('click', (e) => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
    const leaf = view.pick(e.offsetX, e.offsetY);
    select(leaf ? target(leaf) : null);
  });
  canvas.addEventListener('dblclick', (e) => {
    const leaf = view.pick(e.offsetX, e.offsetY);
    if (leaf) breakApart(target(leaf));
  });
  function hoverTick() {
    if (!pending || down) return;
    const leaf = view.pick(pending.x, pending.y);
    pending = null;
    const t = leaf ? target(leaf) : null;
    view.hover(t);
    canvas.classList.toggle('over', !!t);
    tip.hidden = !t;
    if (t) tip.textContent = t.label;
  }
  addEventListener('pointerup', () => (down = null));

  // Toolbars.
  document.querySelectorAll<HTMLButtonElement>('[data-look]').forEach((b) => (b.onclick = () => setLook(b.dataset.look as Look)));
  function setLook(l: Look) {
    view.setLook(l);
    document.body.className = `engine look-${l}`;
    document.querySelectorAll<HTMLButtonElement>('[data-look]').forEach((x) => x.setAttribute('aria-pressed', String(x.dataset.look === l)));
  }
  document.querySelectorAll<HTMLButtonElement>('[data-sys]').forEach((b) => (b.onclick = () => {
    view.system((b.dataset.sys || null) as System | null);
    document.querySelectorAll<HTMLButtonElement>('[data-sys]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  }));
  $('#break').onclick = () => breakApart();
  $('#all').onclick = () => { view.openDeep(sel ?? root, 6); view.frame(view.boxOf(sel ?? root, true), 1.05); render(); };
  $('#assemble').onclick = () => { view.closeAll(); isolate(null); select(null); view.frame(view.boxOf(root, true)); };
  $('#isolate').onclick = () => { isolate(view.isolated() ? null : sel); render(); };
  let running = false;
  // Pages without a Run button have nothing that turns.
  const runBtn = document.querySelector<HTMLButtonElement>('#run');
  const run = () => { if (!runBtn) return; running = !running; view.setSpin(running); runBtn.setAttribute('aria-pressed', String(running)); };
  if (runBtn) runBtn.onclick = run;
  $<HTMLInputElement>('#spread').oninput = (e) => view.setScale(Number((e.target as HTMLInputElement).value));

  addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === 'Escape') stepBack();
    else if (e.key === 'b' || e.key === 'B') breakApart();
    else if (e.key === 'a' || e.key === 'A') $('#assemble').click();
    else if (e.key === 'i' || e.key === 'I') $('#isolate').click();
    else if (e.key === ' ') { e.preventDefault(); run(); }
    else if ('1234'.includes(e.key) && e.key.length === 1) setLook((['showcase', 'xray', 'blueprint', 'cutaway'] as Look[])[Number(e.key) - 1]);
  });

  // Frame and go.
  const resize = () => view.resize();
  addEventListener('resize', resize);
  resize();
  view.frame(view.boxOf(root), 1.05);
  goTo(partHash.read(location.hash));
  addEventListener('hashchange', () => goTo(partHash.read(location.hash)));
  render();
  let last = performance.now();
  function loop(t: number) {
    const dt = Math.min(0.05, (t - last) / 1000);
    last = t;
    hoverTick();
    view.tick(dt);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  // Dev: let the preview drive the page.
  Object.assign(window, { __engine: { view, root, select, breakApart, setLook, find: (id: string) => [...walkParts(root)].find((p) => p.id === id) } });
}
