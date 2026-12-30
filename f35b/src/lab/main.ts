import '@fontsource-variable/archivo/wdth.css';
import '../view/style.css';
import './lab.css';
import { themeButton } from '../view/theme';
import { runCycle, type CycleResult } from './cycle';
import { constantGas, variableGas } from './gas';
import { layout, type Layout } from './hardware';
import { createLabScene } from './scene';
import { el, inputsPanel, partCard, resultsPanel, stationTable, type LabState } from './ui';
import { F135, TWO_GAMMA } from '../spec/cycle';
import { NoteStore, browserStorage, type PartRef } from '../notes/store';
import { notebook } from '../notes/panel';

// Let the browser paint the page (and its loading screen) before the heavy build below.
await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

const GASES = { variable: variableGas(), twoGamma: constantGas(TWO_GAMMA.cold, TWO_GAMMA.hot) };
const state: LabState = { inputs: F135(), preset: 'f135', gas: 'variable' };
let result: CycleResult = runCycle(state.inputs, { gas: GASES[state.gas] });
let hw: Layout = layout(result);
let picked: { id: string; label: string } | null = null;

const canvas = document.querySelector<HTMLCanvasElement>('#lab')!;
const scene = createLabScene(canvas);
const tags = document.querySelector<HTMLElement>('.tags')!;

// Panels.
const inputs = inputsPanel(state, (p) => { Object.assign(state, p); schedule(); });
const results = resultsPanel();
const stations = stationTable();
const card = el('div', { class: 'card-slot' });
const store = new NoteStore(browserStorage());
const partRef = (): PartRef | null => (picked ? { id: picked.id, label: picked.label, where: 'engine' } : null);
const book = notebook({
  store, part: partRef, inputs: () => structuredClone(state.inputs),
  focus: (p) => { if (p.where === 'engine') select(p.id, p.label); },
});

document.querySelector('.pane-inputs')!.append(inputs.el);
document.querySelector('.pane-results')!.append(card, results.el);
document.querySelector('.pane-stations')!.append(stations.el);
document.querySelector('.pane-notes')!.append(book.el);

// Tabs: on wide screens Inputs is always shown on the left and the others share the right.
const tabs = [...document.querySelectorAll<HTMLButtonElement>('[role=tab]')];
const wide = matchMedia('(min-width: 761px)');
function showTab(name: string) {
  if (wide.matches && name === 'inputs') name = 'results';
  for (const t of tabs) {
    const on = t.dataset.tab === name;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
  }
  for (const p of document.querySelectorAll<HTMLElement>('[role=tabpanel]')) p.classList.toggle('shown', p.dataset.pane === name);
}
for (const t of tabs) {
  t.addEventListener('click', () => showTab(t.dataset.tab!));
  t.addEventListener('keydown', (e) => {
    const vis = tabs.filter((x) => x.offsetParent !== null);
    const i = vis.indexOf(t);
    const j = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : -1;
    if (j < 0 && e.key !== 'ArrowLeft') return;
    const n = vis[(j + vis.length) % vis.length];
    n.focus(); showTab(n.dataset.tab!);
  });
}
wide.addEventListener('change', () => { showTab(wide.matches ? 'results' : 'inputs'); fit(); });
showTab(wide.matches ? 'results' : 'inputs');

// Toolbar.
const explode = document.querySelector<HTMLInputElement>('#explode')!;
explode.addEventListener('input', () => scene.setExplode(Number(explode.value)));
const section = document.querySelector<HTMLInputElement>('#section')!;
section.addEventListener('change', () => scene.setSection(section.checked));
const spin = document.querySelector<HTMLInputElement>('#spin')!;
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
spin.checked = !reduced;
scene.setSpin(spin.checked);
spin.addEventListener('change', () => scene.setSpin(spin.checked));
const stationsOn = document.querySelector<HTMLInputElement>('#tags')!;
stationsOn.addEventListener('change', () => tags.classList.toggle('hidden', !stationsOn.checked));

function select(id: string | null, label = '') {
  picked = id ? { id, label } : null;
  scene.select(id);
  showCard();
  if (picked && wide.matches) showTab('results');
}
/** The picked part's card, from the current engine and notes. Leaves the open tab alone. */
function showCard() {
  card.replaceChildren(...(picked ? [partCard(hw, picked.id, picked.label, () => { showTab('notes'); book.compose(); }, store.forPart(picked.id).length)] : []));
  book.refresh();
}
store.onChange(() => picked && showCard());

let down: { x: number; y: number } | null = null;
canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener('pointerup', (e) => {
  if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
  const p = scene.pick(e.clientX, e.clientY);
  select(p?.id ?? null, p?.label);
});

// Running the cycle. Slider drags arrive faster than frames, so runs are batched per frame.
let pending = false, first = true;
function schedule() { if (!pending) { pending = true; requestAnimationFrame(update); } }
function update() {
  pending = false;
  result = runCycle(state.inputs, { gas: GASES[state.gas] });
  hw = layout(result);
  scene.setLayout(hw, first || state.preset !== 'custom');
  first = false;
  inputs.sync(state, result);
  results.sync(result, state);
  stations.sync(result);
  if (picked) {
    const still = hw.rows.some((r) => r.id === picked!.id) || hw.ducts.some((d) => d.id === picked!.id) || !picked.id.includes('-');
    if (still) showCard(); else select(null);
  }
  buildTags();
}

const tagEls = new Map<string, HTMLElement>();
function buildTags() {
  tags.replaceChildren();
  tagEls.clear();
  for (const id of Object.keys(hw.stations)) {
    const s = result.st[id as keyof typeof result.st];
    const t = el('div', { class: 'tag' }, el('b', {}, id), el('span', {}, `${s.Tt.toFixed(0)} K · ${(s.pt / 1000).toFixed(0)} kPa`));
    t.title = s.name;
    tags.append(t);
    tagEls.set(id, t);
  }
}

// Framing: the engine sits in the space between the panels on wide screens.
const left = document.querySelector<HTMLElement>('.panel-left')!, right = document.querySelector<HTMLElement>('.panel-right')!;
function fit() {
  if (wide.matches) scene.setInset(left.getBoundingClientRect().right, innerWidth - right.getBoundingClientRect().left, 70);
  else scene.setInset(0, 0, 0);
}
addEventListener('resize', fit);
fit();
update();

// A link from the viewer: lab.html#note=<id> opens that note.
function fromHash() {
  const id = new URLSearchParams(location.hash.slice(1)).get('note');
  if (id && store.get(id)) { showTab('notes'); book.open(id); }
}
addEventListener('hashchange', fromHash);
fromHash();

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  scene.tick(dt);
  const on = stationsOn.checked;
  if (on) {
    // Greedy stacking: a tag that would overlap one already placed moves up a row.
    const placed: { x0: number; x1: number; row: number }[] = [];
    for (const p of [...scene.stationScreen()].sort((a, b) => a.x - b.x)) {
      const t = tagEls.get(p.id);
      if (!t) continue;
      const w = t.offsetWidth + 4, h = t.offsetHeight + 3;
      let row = 0;
      while (placed.some((q) => q.row === row && p.x < q.x1 && p.x + w > q.x0)) row++;
      placed.push({ x0: p.x, x1: p.x + w, row });
      t.style.transform = `translate(${p.x.toFixed(1)}px, ${(p.y - row * h).toFixed(1)}px)`;
      t.style.setProperty('--lift', `${row * h}px`);
    }
  }
  tags.classList.toggle('hidden', !on || Number(explode.value) > 0.05);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

Object.assign(window, {
  lab: {
    state, scene, get result() { return result; }, get layout() { return hw; },
    set(p: Partial<LabState['inputs']>) { state.inputs = { ...state.inputs, ...p }; state.preset = 'custom'; update(); },
    async save(name: string) {
      scene.tick(0);
      await fetch(`/__shot?name=${encodeURIComponent(name)}`, { method: 'POST', body: canvas.toDataURL('image/png') });
    },
  },
});

// Theme switch at the end of the page links.
{ const nav = document.querySelector('p.crumbs, p.nav'); if (nav) { if (nav.matches('.crumbs')) nav.append(' · '); nav.append(themeButton('theme-btn')); } }
