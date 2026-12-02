// The blueprints page: pick a sheet, pan and zoom it, export it, and trace every figure on it.

import '@fontsource-variable/archivo/wdth.css';
import '../view/style.css';
import './blueprint.css';
import { themeButton } from '../view/theme';
import { sheets } from './sheets';
import { toSVG } from './svg';
import { toDXF } from './dxf';
import { fmt } from '../spec/design/figure';
import { sourceById } from '../spec/sources';
import type { Sheet } from './sheet';

const all = sheets();
const $ = <T extends Element>(s: string) => document.querySelector<T>(s)!;
const list = $('.bp-list'), stage = $<HTMLElement>('.bp-stage'), paper = $<HTMLElement>('.bp-paper');
const figList = $('.bp-figlist'), grades = $('.bp-grades'), filter = $<HTMLInputElement>('#fig-filter');
let cur: Sheet = all[0];
let view = { x: 0, y: 0, k: 1 };

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

for (const s of all) {
  const b = el('button', 'bp-item');
  b.type = 'button';
  b.dataset.id = s.id;
  b.append(el('span', 'bp-id', s.id), el('span', 'bp-title', s.title), el('span', 'bp-sub', `${s.paper} · ${s.views.length} views · ${s.figures.size} figures`));
  b.addEventListener('click', () => show(s));
  list.append(b);
}

function apply() { paper.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`; }
function fit() {
  const r = stage.getBoundingClientRect(), pad = 24;
  const k = Math.min((r.width - 2 * pad) / cur.w, (r.height - 2 * pad) / cur.h);
  view = { k, x: (r.width - cur.w * k) / 2, y: (r.height - cur.h * k) / 2 };
  apply();
}

function show(s: Sheet) {
  cur = s;
  for (const b of list.querySelectorAll<HTMLElement>('.bp-item')) b.setAttribute('aria-current', String(b.dataset.id === s.id));
  // Drawn at 1 px per mm and scaled by the view transform.
  paper.innerHTML = toSVG(s).replace(/width="[\d.]+mm" height="[\d.]+mm"/, `width="${s.w}" height="${s.h}"`);
  paper.style.width = `${s.w}px`; paper.style.height = `${s.h}px`;
  history.replaceState(null, '', `#${s.id}`);
  document.title = `${s.id} ${s.title} · F135 blueprints`;
  figures();
  fit();
}

function figures() {
  const ids = [...cur.figures].sort();
  const count = { official: 0, analyst: 0, approx: 0 };
  for (const id of ids) count[cur.F.get(id).grade]++;
  grades.replaceChildren(...(Object.entries(count) as [keyof typeof count, number][]).map(([g, n]) => el('span', `grade g-${g}`, `${n} ${g}`)));
  const q = filter.value.trim().toLowerCase();
  figList.replaceChildren(...ids.map((id) => cur.F.get(id)).filter((f) => !q || f.id.toLowerCase().includes(q) || f.label.toLowerCase().includes(q)).map((f) => {
    const li = el('li', 'bp-fig');
    const d = el('details');
    const s = el('summary');
    s.append(el('span', 'fl', f.label), el('span', 'fv', fmt(f)), el('span', `grade g-${f.grade}`, f.grade));
    const src = f.sources.map((id) => { try { const so = sourceById(id); return so.title; } catch { return id; } });
    d.append(s, el('p', 'how', f.how), el('p', 'meta', `${f.id} · from ${src.join('; ')}`));
    li.append(d);
    return li;
  }));
}
filter.addEventListener('input', figures);

// Pan and zoom.
let drag: { x: number; y: number } | null = null;
stage.addEventListener('pointerdown', (e) => { drag = { x: e.clientX - view.x, y: e.clientY - view.y }; stage.setPointerCapture(e.pointerId); stage.classList.add('dragging'); });
stage.addEventListener('pointermove', (e) => { if (!drag) return; view.x = e.clientX - drag.x; view.y = e.clientY - drag.y; apply(); });
stage.addEventListener('pointerup', () => { drag = null; stage.classList.remove('dragging'); });
stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = stage.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  const k = Math.min(40, Math.max(0.3, view.k * Math.exp(-e.deltaY * 0.0015)));
  view.x = mx - ((mx - view.x) * k) / view.k; view.y = my - ((my - view.y) * k) / view.k; view.k = k;
  apply();
}, { passive: false });
addEventListener('resize', fit);
$('#fit').addEventListener('click', fit);

function save(name: string, text: string, type: string) {
  const a = el('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
$('#dl-svg').addEventListener('click', () => save(`F135-R-${cur.id}.svg`, toSVG(cur), 'image/svg+xml'));
$('#dl-dxf').addEventListener('click', () => save(`F135-R-${cur.id}.dxf`, toDXF(cur), 'application/dxf'));

show(all.find((s) => s.id === location.hash.slice(1)) ?? all[0]);

// Theme switch at the end of the page links.
{ const nav = document.querySelector('p.crumbs, p.nav'); if (nav) { if (nav.matches('.crumbs')) nav.append(' · '); nav.append(themeButton('theme-btn')); } }
