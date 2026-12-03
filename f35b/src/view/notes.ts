// The theory notebook in the viewer: click the aircraft to pick a part, then pin notes to it.
// Hypotheses about the engine are written and run in the engine lab; notes link there.

import * as THREE from 'three';
import { NoteStore, browserStorage, type PartRef } from '../notes/store';
import { themeButton } from './theme';
import { createHighlight } from './highlight';
import { notebook } from '../notes/panel';

/** Readable names for the named objects in the model, by the name's first segment. */
const LABELS: Record<string, string> = {
  fuselage: 'Fuselage', canopy: 'Canopy', canopyGlass: 'Canopy', inlet: 'Inlet', dsi: 'Diverterless inlet bump',
  eots: 'EOTS', swivel: 'Swivel nozzle', petals: 'Nozzle petals', liftFanDoor: 'Lift-fan door', auxDoor: 'Auxiliary inlet door',
  mainGearDoor: 'Main gear door', mainWheel: 'Main wheel', gear: 'Landing gear', wing: 'Wing', stabilator: 'Stabilator', fin: 'Fin',
  bay: 'Weapons bay', bayDoor: 'Weapons bay door', aim120: 'AIM-120', gbu32: 'GBU-32', casing: 'Engine casing',
  lpSpool: 'Low-pressure spool', hpSpool: 'High-pressure spool', liftFan: 'Lift fan', radar: 'APG-81 radar', radarFace: 'APG-81 radar',
  das: 'DAS window', seat: 'Ejection seat', sidestick: 'Sidestick', throttle: 'Throttle', display: 'Panoramic display',
  cockpit: 'Cockpit', frame: 'Frame',
};
const SIDES: Record<string, string> = { stbd: 'starboard', port: 'port' };

/** The nearest named ancestor of an object that has a readable name, as a part to pin notes to. */
export function partOf(o: THREE.Object3D | null): PartRef | null {
  for (; o; o = o.parent) {
    const [base, ...rest] = o.name.split('-');
    const label = LABELS[base];
    if (!label) continue;
    const side = rest.find((r) => SIDES[r]);
    const mid = rest.filter((r) => !SIDES[r]).join(' ');
    return { id: o.name, label: `${label}${mid ? ` ${mid}` : ''}${side ? ` (${SIDES[side]})` : ''}`, where: 'airframe' };
  }
  return null;
}

const shown = (o: THREE.Object3D) => { for (let p: THREE.Object3D | null = o; p; p = p.parent) if (!p.visible) return false; return true; };
/** Ghosted skins (the engine view) let clicks through to what is inside. */
const solid = (o: THREE.Object3D) => {
  const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
  const one = Array.isArray(m) ? m[0] : m;
  return !one || !one.transparent || one.opacity > 0.2;
};

export function mountNotes(o: { canvas: HTMLCanvasElement; camera: THREE.Camera; scene: THREE.Scene; root: THREE.Object3D; onEngine(): void; /** False in the views where colour already means something, or that mark their own selection. */ marks(): boolean }) {
  const store = new NoteStore(browserStorage());
  let picked: PartRef | null = null;
  const mark = createHighlight(o.scene, o.root, (m) => partOf(m)?.id ?? null, o.marks);
  const book = notebook({
    store,
    part: () => picked,
    labHref: (n) => `lab.html#note=${encodeURIComponent(n.id)}`,
    focus: (p) => { if (p.where === 'engine') o.onEngine(); },
  });

  const pickLine = document.createElement('p');
  pickLine.className = 'pick-line';
  const lab = Object.assign(document.createElement('a'), { href: 'lab.html', className: 'btn', textContent: 'Open the engine lab' });
  const section = document.createElement('section');
  section.id = 'notes';
  section.className = 'notes-section';
  const hint = Object.assign(document.createElement('p'), { className: 'hint', textContent: 'The engine lab runs a textbook cycle model set to the F135’s public figures, and tests hypotheses about it.' });
  section.append(pickLine, book.el, hint, lab);
  document.getElementById('sheet')!.append(section);

  // A Notes button in the dock opens the sheet at the notebook.
  const btn = Object.assign(document.createElement('button'), { type: 'button', className: 'land notes-toggle' });
  const label = () => { btn.textContent = picked ? `Notes · ${picked.label}` : 'Notes'; pickLine.textContent = picked ? `Picked: ${picked.label}. Click another part to pick it, or the same one to clear.` : 'Click a part of the aircraft to pin notes to it.'; };
  btn.addEventListener('click', () => {
    document.body.classList.add('sheet-open');
    document.querySelector('.sheet-toggle')?.setAttribute('aria-expanded', 'true');
    section.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  });
  const dock = document.querySelector('.dock')!;
  const labLink = Object.assign(document.createElement('a'), { href: 'lab.html', className: 'land lab-link', textContent: 'Engine lab' });
  const after = dock.querySelector('.land')?.nextSibling ?? null;
  dock.insertBefore(btn, after);
  dock.insertBefore(labLink, after);
  dock.insertBefore(Object.assign(document.createElement('a'), { href: 'blueprints.html', className: 'land lab-link', textContent: 'Blueprints' }), after);
  dock.insertBefore(Object.assign(document.createElement('a'), { href: 'aircraft.html', className: 'land lab-link', textContent: 'Studio explorer' }), after);
  dock.insertBefore(themeButton('land'), after);
  label();

  // Click to pick; a drag orbits the camera and picks nothing.
  const ray = new THREE.Raycaster();
  let down: { x: number; y: number } | null = null;
  o.canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
  o.canvas.addEventListener('pointerup', (e) => {
    if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5) return;
    const r = o.canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), o.camera);
    const hit = ray.intersectObject(o.root, true).find((h) => shown(h.object) && solid(h.object));
    const p = hit ? partOf(hit.object) : null;
    if (!p && !hit) return;
    picked = p && p.id === picked?.id ? null : p;
    mark.set(picked?.id ?? null);
    label();
    book.refresh();
  });

  const fromHash = () => {
    const id = new URLSearchParams(location.hash.slice(1)).get('note');
    if (id && store.get(id)) { btn.click(); book.open(id); }
  };
  addEventListener('hashchange', fromHash);
  fromHash();
  return { book, partOf };
}
