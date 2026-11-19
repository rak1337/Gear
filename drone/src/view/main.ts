// The manual's sheet. Chapter 1, Flight: rendering only reads the simulation; pilot input moves the
// position setpoint and the flight controller does the flying. Chapter 2, Anatomy: the simulation
// pauses and the same model goes on the bench as an exploded parts drawing.

import '@fontsource/barlow/400.css';
import '@fontsource/barlow/500.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow-condensed/500.css';
import '@fontsource/barlow-condensed/600.css';
import './style.css';

import * as THREE from 'three';
import { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js';
import { MOTORS, PARTS } from '../airframe/spec';
import { Anatomy } from './anatomy';
import { EXPLODE_LIFT } from './explode';
import { quat } from '../math/vec';
import { CONTROL_HZ, PHYSICS_HZ, Sim } from '../sim/sim';
import { Callouts } from './callouts';
import { COLOR, setLineResolution } from './ink';
import { buildAirframe, type RenderMode } from './model';
import { LIMITS, Panels } from './panels';
import { Recorder } from './recorder';
import { Stage, VIEW_LABEL, type ViewName } from './scene';

THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

const SEED = 1;
const sim = new Sim({ seed: SEED });
const viewport = document.getElementById('viewport')!;

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
viewport.prepend(renderer.domElement);
const outline = new OutlineEffect(renderer, { defaultThickness: 0.0035, defaultColor: new THREE.Color(COLOR.ink).toArray() });

const stage = new Stage(renderer.domElement);
const model = buildAirframe(sim.props.cg);
stage.scene.add(model.root);
const panels = new Panels(sim);
const callouts = new Callouts(document.getElementById('callouts') as unknown as SVGSVGElement);
const anatomy = new Anatomy(
  model, renderer.domElement, document.getElementById('balloons') as unknown as SVGSVGElement,
  document.getElementById('card')!, document.getElementById('parts') as HTMLTableElement,
  document.getElementById('budgets')!, () => stage.camera,
);
document.getElementById('auw')!.textContent = `${PARTS.reduce((s, p) => s + p.mass, 0).toFixed(2)} kg`;

const recorder = new Recorder(document.getElementById('plots')!, [
  { title: 'Altitude', unit: 'm', minSpan: 2, floor: 0, digits: 1,
    traces: [{ label: 'set', color: 'ink2', dashed: true, width: 1 }, { label: 'alt', color: 'ink' }], headline: 1 },
  { title: 'Tilt', unit: '°', minSpan: 10, digits: 1, warnAbove: LIMITS.tiltDeg,
    traces: [{ label: 'roll', color: 'ink' }, { label: 'pitch', color: 'cw' }] },
  { title: 'Rotor speed', unit: 'rpm', minSpan: 600, floor: 0, digits: 0, endLabels: true,
    traces: MOTORS.map((m) => ({ label: m.id, color: m.spin === 1 ? 'ink' : 'cw', width: 1.25 })) },
  { title: 'Pack current', unit: 'A', minSpan: 10, floor: 0, digits: 1, traces: [{ label: 'A', color: 'ink' }] },
  { title: 'Pack voltage', unit: 'V', minSpan: 1, digits: 2, traces: [{ label: 'V', color: 'ink' }] },
]);

// Chapter, view and mode state.
type Chapter = 'flight' | 'anatomy';
let chapter: Chapter = 'flight';
let mode: RenderMode = 'line';
const v3 = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
const yawOf = () => quat.toEuler(sim.body.q)[2];

/** Where the model sits: in flight, wherever the simulation has it; on the bench, upright on its gear. */
function pose() {
  if (chapter === 'flight') return { pos: v3(sim.body.pos), q: sim.body.q };
  const [x, y] = sim.body.pos;
  return { pos: new THREE.Vector3(x, y, sim.restHeight + EXPLODE_LIFT * anatomy.explode), q: [1, 0, 0, 0] };
}

function setView(view: ViewName) {
  if (chapter === 'anatomy' && view === 'chase') return;
  stage.setView(view, pose().pos, chapter === 'flight' ? yawOf() : 0);
  for (const b of document.querySelectorAll<HTMLButtonElement>('#views button')) b.setAttribute('aria-pressed', String(b.dataset.view === view));
}
function setMode(m: RenderMode) {
  mode = m;
  model.setMode(m);
  for (const b of document.querySelectorAll<HTMLButtonElement>('#modes button')) b.setAttribute('aria-pressed', String(b.dataset.mode === m));
}
function setExplode(on: boolean) {
  anatomy.explodeTarget = on ? 1 : 0;
  document.getElementById('explode-toggle')!.setAttribute('aria-pressed', String(on));
}
function setBalloons(on: boolean) {
  anatomy.balloonsOn = on;
  document.getElementById('balloon-toggle')!.setAttribute('aria-pressed', String(on));
}

// minHalfWidth: the exploded drawing and its item numbers need about 1.1 m either side of centre.
const CHAPTER: Record<Chapter, { cell: string; sheet: string; orthoHalf: number; minHalfWidth: number }> = {
  flight: { cell: '1 Flight', sheet: '1-1', orthoHalf: 0.75, minHalfWidth: 0 },
  anatomy: { cell: '2 Anatomy', sheet: '2-1', orthoHalf: 0.85, minHalfWidth: 1.1 },
};
function setChapter(ch: Chapter) {
  chapter = ch;
  const c = CHAPTER[ch];
  document.getElementById('sheet')!.dataset.chapter = ch;
  for (const t of document.querySelectorAll<HTMLAnchorElement>('.tab[data-chapter]')) {
    if (t.dataset.chapter === ch) t.setAttribute('aria-current', 'page');
    else t.removeAttribute('aria-current');
  }
  document.getElementById('chapter-cell')!.textContent = c.cell;
  document.getElementById('sheet-cell')!.textContent = c.sheet;
  document.title = ch === 'flight' ? 'GX-4 flight manual' : 'GX-4 anatomy';
  anatomy.active = ch === 'anatomy';
  stage.marks = ch === 'flight';
  stage.orthoHalf = c.orthoHalf;
  stage.minHalfWidth = c.minHalfWidth;
  model.showDiscs(ch === 'flight');
  held.clear();
  if (ch === 'flight') {
    model.setFocus(null, null);
    model.setExplode(0);
    if (mode === 'xray') setMode('line');
  } else {
    anatomy.refresh();
  }
  setView(ch === 'anatomy' && stage.view === 'chase' ? 'iso' : stage.view);
}
const chapterFromHash = (): Chapter => (location.hash === '#anatomy' ? 'anatomy' : 'flight');
addEventListener('hashchange', () => setChapter(chapterFromHash()));

function setCallouts(on: boolean) {
  callouts.visible = on;
  document.getElementById('callout-toggle')!.setAttribute('aria-pressed', String(on));
}

document.getElementById('views')!.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (b?.dataset.view) setView(b.dataset.view as ViewName);
});
document.getElementById('modes')!.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (b?.dataset.mode) setMode(b.dataset.mode as RenderMode);
});
document.getElementById('callout-toggle')!.addEventListener('click', () => setCallouts(!callouts.visible));
document.getElementById('explode-toggle')!.addEventListener('click', () => setExplode(anatomy.explodeTarget === 0));
document.getElementById('balloon-toggle')!.addEventListener('click', () => setBalloons(!anatomy.balloonsOn));

// Pilot input.
const held = new Set<string>();
const VIEW_KEYS: Record<string, ViewName> = { '1': 'iso', '2': 'front', '3': 'side', '4': 'top', '5': 'chase' };
addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (chapter === 'anatomy') return anatomyKey(e, k);
  if (k === ' ' && (e.target as HTMLElement).tagName === 'BUTTON') e.preventDefault();
  held.add(k);
  const sp = sim.setpoint;
  if (k === 't') sp.pos = [sim.body.pos[0], sim.body.pos[1], 5 + sim.restHeight];
  if (k === 'l') sp.pos = [sim.body.pos[0], sim.body.pos[1], 0];
  if (k === ' ') { sp.pos = [...sim.body.pos]; e.preventDefault(); }
  if (VIEW_KEYS[k]) setView(VIEW_KEYS[k]);
  if (k === 'v') setMode(mode === 'line' ? 'shaded' : 'line');
  if (k === 'k') setCallouts(!callouts.visible);
});
function anatomyKey(e: KeyboardEvent, k: string) {
  if (VIEW_KEYS[k] && k !== '5') setView(VIEW_KEYS[k]);
  else if (k === 'e') setExplode(anatomy.explodeTarget === 0);
  else if (k === 'x') setMode(mode === 'xray' ? 'line' : 'xray');
  else if (k === 'v') setMode(mode === 'shaded' ? 'line' : 'shaded');
  else if (k === 'k') setBalloons(!anatomy.balloonsOn);
  else if (k === 'escape') anatomy.select(null);
  else if (k === 'arrowdown' || k === 'arrowup') {
    // Leave arrow keys alone while a control that uses them has focus.
    if ((e.target as HTMLElement).closest('input, select, textarea')) return;
    anatomy.step(k === 'arrowdown' ? 1 : -1);
    e.preventDefault();
  }
}
addEventListener('keyup', (e) => held.delete(e.key.toLowerCase()));
addEventListener('blur', () => held.clear());

function applyInput(dt: number) {
  const sp = sim.setpoint;
  const v = 3;
  if (held.has('w')) sp.pos[1] += v * dt;
  if (held.has('s')) sp.pos[1] -= v * dt;
  if (held.has('d')) sp.pos[0] += v * dt;
  if (held.has('a')) sp.pos[0] -= v * dt;
  if (held.has('r')) sp.pos[2] += 2 * dt;
  if (held.has('f')) sp.pos[2] = Math.max(0, sp.pos[2] - 1.2 * dt);
  if (held.has('q')) sp.yaw += 0.8 * dt;
  if (held.has('e')) sp.yaw -= 0.8 * dt;
}

// Plain-language state for the status line; warnings first.
const statusEl = document.getElementById('status')!;
const captionEl = document.getElementById('caption')!;
const clockEl = document.getElementById('clock')!;
const scaleEl = document.getElementById('scale')!;
function describe(): { text: string; warn: boolean } {
  const t = sim.telemetry();
  const sat = t.motors.map((m, i) => (m.duty >= LIMITS.dutySat ? MOTORS[i].id : '')).filter(Boolean);
  const tilt = (quat.tilt(sim.body.q) * 180) / Math.PI;
  if (sat.length) return { text: `${sat.join(', ')} at full throttle: no control margin`, warn: true };
  if (tilt > LIMITS.tiltDeg) return { text: `Tilt ${tilt.toFixed(0)}°, past the 30° limit`, warn: true };
  if (t.battery.soc < LIMITS.socLand) return { text: 'Battery below 20%: land now', warn: true };
  if (t.battery.soc < LIMITS.socLow) return { text: 'Battery below 30%: plan to land', warn: true };
  if (!sim.armed) return { text: 'Disarmed', warn: false };
  if (sim.landed) return { text: 'On ground, motors idle', warn: false };
  const target = sim.setpoint.pos;
  const alt = target[2] - sim.restHeight;
  const err = Math.hypot(target[0] - t.pos[0], target[1] - t.pos[1]);
  const dz = target[2] - t.pos[2];
  if (target[2] <= sim.restHeight + 0.05) return { text: 'Landing', warn: false };
  if (dz > 0.3) return { text: `Climbing to ${alt.toFixed(1)} m`, warn: false };
  if (dz < -0.3) return { text: `Descending to ${alt.toFixed(1)} m`, warn: false };
  if (err > 0.3) return { text: `Moving, ${err.toFixed(1)} m to go`, warn: false };
  return { text: 'Holding position', warn: false };
}

function scaleBar(h: number) {
  if (h < 10) return; // not measured yet
  const mpp = stage.metresPerPixel(h);
  const metres = [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10].find((m) => m / mpp >= 70) ?? 10;
  const px = Math.round(metres / mpp);
  const label = metres < 1 ? `${metres * 1000} mm` : `${metres} m`;
  const html = `<i style="width:${px}px"></i>${label}`;
  if (scaleEl.innerHTML !== html) scaleEl.innerHTML = html;
}

// Size: the canvas follows the viewport box, and line widths follow the canvas.
let W = 1, H = 1, barBottom = 56;
const viewbar = viewport.querySelector<HTMLElement>('.viewbar')!;
new ResizeObserver(() => {
  W = viewport.clientWidth;
  H = viewport.clientHeight;
  barBottom = viewbar.offsetTop + viewbar.offsetHeight;
  renderer.setSize(W, H, false);
  setLineResolution(W, H);
  stage.resize(W, H);
  // A narrow screen changes how far out the bench drawing has to sit.
  if (chapter === 'anatomy') setView(stage.view);
}).observe(viewport);

setMode('line');
setView('iso');
setChapter(chapterFromHash());

const motorLocal = MOTORS.map((m) => v3(m.pos).sub(v3(sim.props.cg)));
let last = performance.now();
let acc = 0;
let uiAcc = 1;
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (chapter === 'anatomy') {
    // The simulation waits while the craft is on the bench.
    acc = 0;
    anatomy.tick(dt, W, H, barBottom + 16);
  } else applyInput(dt);
  acc += chapter === 'flight' ? dt : 0;
  while (acc >= 1 / PHYSICS_HZ) {
    sim.step();
    acc -= 1 / PHYSICS_HZ;
    sampleRecorder();
  }
  render(dt);
  requestAnimationFrame(frame);
}

function sampleRecorder() {
    recorder.sample(sim.t, () => {
      const [roll, pitch] = quat.toEuler(sim.body.q);
      return [
        [sim.setpoint.pos[2] - sim.restHeight, sim.body.pos[2] - sim.restHeight],
        [(roll * 180) / Math.PI, (pitch * 180) / Math.PI],
        sim.motors.map((m) => m.rpm),
        [sim.battery.current],
        [sim.battery.voltage],
      ];
    });
}

function render(dt: number) {
  const { pos, q } = pose();
  const [w, x, y, z] = q;
  model.root.position.copy(pos);
  model.root.quaternion.set(x, y, z, w);
  const flying = chapter === 'flight';
  const rpm = flying ? sim.motors.map((m) => m.rpm) : MOTORS.map(() => 0);
  model.update(rpm, flying ? sim.motors.map((m) => m.thrust / sim.maxMotorThrust) : MOTORS.map(() => 0), flying ? dt : 0);
  stage.update(pos, flying ? yawOf() : 0, flying ? v3(sim.setpoint.pos) : pos, sim.restHeight);

  if (mode === 'line') outline.render(stage.scene, stage.camera);
  else renderer.render(stage.scene, stage.camera);

  if (flying) {
    const motorWorld = motorLocal.map((p) => p.clone().applyQuaternion(model.root.quaternion).add(pos));
    callouts.update(stage.camera, W, H, motorWorld, pos, rpm);
  }

  // Text panels at 10 Hz: fast enough to read, slow enough not to flicker.
  uiAcc += dt;
  if (uiAcc >= 0.1) {
    uiAcc = 0;
    scaleBar(H);
    if (!flying) {
      const state = anatomy.explodeTarget ? 'exploded' : 'assembled';
      const look = mode === 'xray' ? ', X-ray' : '';
      captionEl.textContent = `Figure 2-1. GX-4 illustrated parts breakdown, ${state}, ${VIEW_LABEL[stage.view]}${look}`;
      return;
    }
    const t = sim.telemetry();
    panels.update(t);
    const s = describe();
    if (statusEl.textContent !== s.text) statusEl.textContent = s.text;
    statusEl.classList.toggle('warn', s.warn);
    const state = sim.landed ? 'at rest' : 'in flight';
    captionEl.textContent = `Figure 1-1. GX-4 ${state}, ${VIEW_LABEL[stage.view]}`;
    const m = Math.floor(sim.t / 60);
    clockEl.textContent = `${m}:${(sim.t - m * 60).toFixed(1).padStart(4, '0')}`;
    recorder.draw();
  }
}
requestAnimationFrame(frame);

/** Debugging: run the simulation ahead by some seconds, recording as it goes. */
function advance(seconds: number) {
  for (let k = 0; k < Math.round(seconds * PHYSICS_HZ); k++) {
    sim.step();
    sampleRecorder();
  }
  uiAcc = 1;
  render(0);
}

document.getElementById('rates')!.textContent =
  `Simulation ${PHYSICS_HZ} Hz, flight controller ${CONTROL_HZ} Hz, seed ${SEED}`;

// For debugging in the console.
Object.assign(window, { sim, quat, stage, model, anatomy, advance, setView, setMode, setChapter });
