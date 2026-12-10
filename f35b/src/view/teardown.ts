// The take-apart panel: pick any part in the scene or the list, break it apart, and keep going
// down to single blades and radar modules. Isolate, hide and frame what is picked. The figures in
// the panel are claim links into the spec sheet; the part notes carry no numbers of their own.

import * as THREE from 'three';
import { claim } from '../spec/f35b';
import type { Grade } from '../spec/sources';
import type { PartNode } from '../model/teardown';
import type { Explode } from './explode';
import { partHash } from '../engine3d/link';

const GRADE_NAME: Record<Grade, string> = { official: 'Official', analyst: 'Analyst', approx: 'Approx.' };
const LIST_MAX = 80;

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};
const button = (label: string, onClick: () => void, cls = 'td-btn', title = '') => {
  const b = el('button', { type: 'button', class: cls, ...(title ? { title } : {}) }, label);
  b.addEventListener('click', onClick);
  return b;
};
const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en-GB')} ${n === 1 ? one : many}`;

function openClaim(id: string) {
  const d = document.getElementById(`claim-${id}`) as HTMLDetailsElement | null;
  if (!d) return;
  document.body.classList.add('sheet-open');
  document.querySelector('.sheet-toggle')?.setAttribute('aria-expanded', 'true');
  d.open = true;
  d.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

export interface TeardownPanel {
  show(on: boolean): void;
  /** Call every frame while shown, after the explode update. */
  update(moving: boolean): void;
  select(n: PartNode): void;
  get selected(): PartNode;
}

export function mountTeardown(o: {
  canvas: HTMLCanvasElement;
  camera: THREE.Camera;
  scene: THREE.Scene;
  explode: Explode;
  /** Move the camera to take in this box. */
  frame(box: THREE.Box3): void;
}): TeardownPanel {
  const x = o.explode;
  let sel: PartNode = x.root;
  let shown = false;
  /** A part broken from the panel or the scene: once it settles, the camera frames its parts. */
  let settle: PartNode | null = null;
  const toggle = (n: PartNode) => { const was = x.isBroken(n); x.toggle(n); if (!was) settle = n; render(); };

  const crumbs = el('nav', { class: 'td-crumbs', 'aria-label': 'Part path' });
  const title = el('h2', { class: 'td-title' });
  const meta = el('p', { class: 'td-meta' });
  const about = el('p', { class: 'td-about' });
  const figs = el('div', { class: 'td-figs' });
  const actions = el('div', { class: 'td-actions' });
  const listHead = el('p', { class: 'td-list-head' });
  const list = el('ul', { class: 'td-list' });
  const spread = el('input', { type: 'range', min: '0.4', max: '2.5', step: '0.05', value: '1', 'aria-label': 'Spread' }) as HTMLInputElement;
  spread.addEventListener('input', () => x.setSpread(Number(spread.value)));
  const foot = el('div', { class: 'td-foot' },
    el('label', { class: 'td-spread' }, el('span', {}, 'Spread'), spread),
    button('Show all', () => { x.showAll(); render(); }, 'td-btn td-quiet'),
    button('Reassemble all', () => { x.reassemble(); select(x.root); }, 'td-btn td-quiet'));
  const hint = el('p', { class: 'td-hint' }, 'Click a part to pick it, double-click to break it apart. Keys: B break, I isolate, H hide, F frame, Esc up a level.');
  const panel = el('section', { class: 'teardown', 'aria-label': 'Take apart', hidden: '' },
    el('p', { class: 'td-kicker' }, 'Take apart'), crumbs, title, meta, about, figs, actions, listHead, list, foot, hint);
  document.body.append(panel);
  const tip = el('div', { class: 'td-tip', hidden: '' });
  document.body.append(tip);

  const outline = new THREE.Box3Helper(new THREE.Box3(), 0x2f7de1);
  (outline.material as THREE.LineBasicMaterial).depthTest = false;
  (outline.material as THREE.LineBasicMaterial).transparent = true;
  outline.renderOrder = 10;
  outline.visible = false;
  o.scene.add(outline);

  // Keep the panel clear of the dock below it. The dock is built after this panel, so look it up
  // when needed, and watch it: it changes height as fonts load and as the views change what it holds.
  let watched: HTMLElement | null = null;
  const fit = () => {
    const dock = document.querySelector<HTMLElement>('.dock');
    if (dock && dock !== watched && typeof ResizeObserver === 'function') { watched = dock; new ResizeObserver(fit).observe(dock); }
    if (!shown || !dock) return;
    const wide = innerWidth > 760;
    // From layout, not the box on screen: the dock may still be sliding in.
    const dockTop = innerHeight - parseFloat(getComputedStyle(dock).bottom) - dock.offsetHeight;
    panel.style.maxHeight = wide ? `${Math.max(220, dockTop - panel.offsetTop - 16)}px` : '';
  };
  addEventListener('resize', fit);

  function render() {
    const path: PartNode[] = [];
    for (let a: PartNode | null = sel; a; a = a.parent) path.unshift(a);
    crumbs.replaceChildren(...path.flatMap((p, i) => {
      const b = i === path.length - 1 ? el('span', { 'aria-current': 'true' }, p.label) : button(p.label, () => select(p), 'td-crumb');
      return i ? [el('span', { class: 'td-sep', 'aria-hidden': 'true' }, '›'), b] : [b];
    }));
    crumbs.hidden = path.length < 2;
    title.textContent = sel.label;
    const leaves = x.leafCount(sel);
    const broken = x.isBroken(sel);
    meta.textContent = sel.children.length
      ? `${plural(sel.children.length, 'part')} at this level, ${plural(leaves, 'single piece')} in all${broken ? ' · broken apart' : ''}`
      : 'A single piece: it does not come apart any further here.';
    about.textContent = sel.about ?? (sel.instance ? 'One of an instanced row: every one is drawn, but their exact count and spacing are illustrative unless the sheet says otherwise.' : '');
    about.hidden = !about.textContent;
    figs.replaceChildren(...(sel.claims ?? []).map((id) => {
      const c = claim(id);
      const a = el('a', { href: `#claim-${id}` }, el('span', { class: 'label' }, c.label), el('span', { class: 'value' }, c.shown));
      a.addEventListener('click', (e) => { e.preventDefault(); openClaim(id); });
      return el('p', { class: 'fig' }, a, el('span', { class: `chip chip-${c.grade}` }, GRADE_NAME[c.grade]));
    }));
    const hiddenSel = x.isHidden(sel);
    actions.replaceChildren(
      sel.children.length ? button(broken ? 'Put back' : 'Break apart', () => toggle(sel), 'td-btn td-primary', 'B') : '',
      sel.children.length > 1 && !sel.children[0].instance ? button('Break all the way', () => { x.breakAll(sel); settle = sel; render(); }, 'td-btn', 'Every level below, down to single meshes') : '',
      sel !== x.root ? button(x.isolated === sel ? 'Show the rest' : 'Isolate', () => { x.isolate(x.isolated === sel ? null : sel); render(); }, 'td-btn', 'I') : '',
      sel !== x.root ? button(hiddenSel ? 'Unhide' : 'Hide', () => { if (hiddenSel) x.unhide(sel); else hide(sel); }, 'td-btn', 'H') : '',
      button('Frame', () => o.frame(x.box(sel)), 'td-btn', 'F'),
      el('a', { class: 'td-btn td-studio', href: `aircraft.html${partHash.write(sel.id)}`, title: 'The same part in the studio explorer' }, 'Open in studio'),
    );
    if (broken) {
      listHead.textContent = 'Parts';
      const kids = sel.children.slice(0, LIST_MAX);
      list.replaceChildren(...kids.map((c) => {
        const n = x.leafCount(c);
        const item = el('li', { class: x.visible(c) ? '' : 'td-off' });
        const pick = button(c.label, () => select(c), 'td-item');
        if (n > 1) pick.append(el('span', { class: 'td-count' }, n.toLocaleString('en-GB')));
        const eye = button(x.isHidden(c) ? 'Show' : 'Hide', () => { if (x.isHidden(c)) x.unhide(c); else x.hide(c); render(); }, 'td-eye');
        eye.setAttribute('aria-label', `${x.isHidden(c) ? 'Show' : 'Hide'} ${c.label}`);
        item.append(pick, eye);
        return item;
      }));
      if (sel.children.length > LIST_MAX) list.append(el('li', { class: 'td-more' }, `and ${plural(sel.children.length - LIST_MAX, 'more')}: pick them in the scene`));
    } else {
      listHead.textContent = sel.children.length ? 'Break it apart to see its parts.' : '';
      list.replaceChildren();
    }
    listHead.hidden = !listHead.textContent;
    fit();
  }

  function hide(n: PartNode) {
    x.hide(n);
    if (n === sel && n.parent) sel = n.parent;
    render();
  }

  function select(n: PartNode) {
    sel = n;
    render();
    placeOutline();
  }
  function placeOutline() {
    const b = x.box(sel);
    outline.visible = shown && sel !== x.root && !b.isEmpty();
    if (outline.visible) outline.box.copy(b).expandByScalar(0.01);
  }

  // Picking: a click picks, a drag orbits and picks nothing.
  const ray = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const hitAt = (e: { clientX: number; clientY: number }): PartNode | null => {
    const r = o.canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, o.camera);
    const hit = ray.intersectObjects(x.meshes.filter((m) => m.visible), false)[0];
    return hit ? x.partAt(hit.object, hit.instanceId) : null;
  };
  let down: { x: number; y: number } | null = null;
  o.canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  o.canvas.addEventListener('pointerup', (e) => {
    if (!shown || !down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
    const n = hitAt(e);
    if (n) select(n);
  });
  o.canvas.addEventListener('dblclick', (e) => {
    if (!shown) return;
    const n = hitAt(e);
    if (n && n.children.length) { x.breakApart(n); settle = n; select(n); }
  });
  let hoverAt: PointerEvent | null = null;
  o.canvas.addEventListener('pointermove', (e) => { if (shown && e.pointerType === 'mouse' && !e.buttons) hoverAt = e; else tip.hidden = true; });
  o.canvas.addEventListener('pointerleave', () => { hoverAt = null; tip.hidden = true; });

  addEventListener('keydown', (e) => {
    if (!shown || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea, select, [contenteditable]')) return;
    const k = e.key.toLowerCase();
    if (k === 'escape' && sel.parent) select(sel.parent);
    else if (k === 'b' && sel.children.length) toggle(sel);
    else if (k === 'i' && sel !== x.root) { x.isolate(x.isolated === sel ? null : sel); render(); }
    else if (k === 'h' && sel !== x.root) hide(sel);
    else if (k === 'f') o.frame(x.box(sel));
    else return;
    e.preventDefault();
  });

  return {
    show(on) {
      shown = on;
      panel.hidden = !on;
      tip.hidden = true;
      document.body.classList.toggle('teardown-on', on);
      if (on) render();
      placeOutline();
    },
    update(moving) {
      if (!shown) return;
      if (moving) placeOutline();
      else if (settle) {
        const b = x.box(settle);
        settle = null;
        if (!b.isEmpty()) o.frame(b);
      }
      if (hoverAt) {
        const e = hoverAt;
        hoverAt = null;
        const n = hitAt(e);
        tip.hidden = !n;
        if (n) {
          tip.textContent = n.children.length && !x.isBroken(n) ? `${n.label} · ${plural(x.leafCount(n), 'piece')}` : n.label;
          tip.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 12}px)`;
        }
        o.canvas.style.cursor = n ? 'pointer' : '';
      }
    },
    select,
    get selected() { return sel; },
  };
}
