import '@fontsource-variable/archivo/wdth.css';
import '../view/style.css';
import './engine.css';
import { designFan } from '../spec/design/fan';
import { designFanParts } from '../spec/design/fanParts';
import { designEngine } from '../spec/design/engine';
import { designCore } from '../spec/design/core';
import { fmt, type Figure } from '../spec/design/figure';
import { leaves, type Part, type System } from './tree';
import { buildEngine } from './core';
import { EngineScene, type Look } from './scene';

const fan = designFan();
const eng = designEngine(fan), core = designCore(eng);
const { root, geos } = buildEngine(fan, designFanParts(fan), eng, core);
const F = fan.F;
const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
// The HP spool turns faster than the LP spool by the ratio of their design speeds.
const view = new EngineScene(canvas, root, geos, { lp: 1, hp: core.hpOmega / fan.omega });
const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;
const count = (p: Part) => [...leaves(p)].length;
const GRADE = { official: 'official', analyst: 'analyst', approx: 'approx.' } as const;

// Wordmark and spec stack: every number is a figure from the design.
$('#sub').textContent = `The whole engine, fan to nozzle, rebuilt from public figures and textbook design rules. ${count(root).toLocaleString('en-GB')} parts, every one of them its own piece.`;
const spec: [string, string][] = [
  ['Length', fmt(F.get('eng.length'))],
  ['Diameter', fmt(F.get('eng.outerD'))],
  ['LP spool', fmt(F.get('fan.rpm'))],
  ['HP spool', fmt(F.get('core.hp.omega'))],
  ['Turbine entry', fmt(F.get('core.burner.Tt4'))],
];
$('#specs').innerHTML = spec.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('');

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
  render();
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
/** Headline figures for a part: its own prefixes, without the per-section breakdown. */
function figures(p: Part): Figure[] {
  const out: Figure[] = [];
  for (const pre of p.figs ?? []) for (const f of F.all.values()) {
    if (!f.id.startsWith(pre) || out.includes(f)) continue;
    const rest = f.id.slice(pre.length);
    if (pre.endsWith('.') && rest.includes('.')) continue;
    out.push(f);
  }
  return out;
}
const kindOf = (p: Part) => (p.leaf ? 'Part' : view.isOpen(p) ? 'Assembly, apart' : 'Assembly');

/** The module a part belongs to, for the wordmark. */
const moduleOf = (p: Part | null) => { let q = p; while (q?.parent && q.parent !== root) q = q.parent; return q && q !== root ? q : null; };
const SHORT: Record<string, string> = { fan: 'Fan', inter: 'Frame', hpc: 'Compressor', burner: 'Combustor', hpt: 'HP turbine', lpt: 'LP turbine', shafts: 'Shafts', aug: 'Augmentor', nozzle: 'Nozzle', bypass: 'Bypass' };

function render() {
  const m = moduleOf(sel);
  $('#word').textContent = m ? SHORT[m.id.split('/').pop()!] ?? m.label : 'Engine';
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
    const p = sel, figs = figures(p), shown = figs.slice(0, 9), n = count(p);
    card.innerHTML = `
      <p class="kind mono">${kindOf(p)}</p>
      <h2>${esc(p.label)}</h2>
      ${p.about ? `<p class="about">${esc(p.about)}</p>` : ''}
      ${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
      ${n > 1 ? `<p class="count mono">${n.toLocaleString('en-GB')} parts inside · ${p.children.length} at the next level</p>` : ''}
      ${shown.length ? `<ul class="figs">${shown.map((f) => `<li title="${esc(f.how)}"><span>${esc(f.label.replace(/^[^:]*: /, ''))}<i>${GRADE[f.grade]}</i></span><b>${fmt(f)}</b></li>`).join('')}</ul>` : ''}
      ${figs.length > shown.length ? `<p class="more mono">+ ${figs.length - shown.length} more figures on the blueprint sheets</p>` : ''}
      <div class="row">
        ${p.children.length ? `<button data-act="toggle">${view.isOpen(p) ? 'Put back' : 'Break apart'}</button>` : ''}
        <button data-act="isolate">${view.isolated() === p ? 'Show all' : 'Isolate'}</button>
        <button data-act="frame">Frame</button>
        ${p.parent ? '<button data-act="up">Up a level</button>' : ''}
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
const run = () => { running = !running; view.setSpin(running); $('#run').setAttribute('aria-pressed', String(running)); };
$('#run').onclick = run;
$<HTMLInputElement>('#spread').oninput = (e) => view.setScale(Number((e.target as HTMLInputElement).value));

addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement) return;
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

// Dev: let the preview grab frames.
Object.assign(window, { __engine: { view, root, select, breakApart, setLook, find: (id: string) => [...leaves(root)].concat().find((p) => p.id === id) } });
