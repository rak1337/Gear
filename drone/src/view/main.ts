// The manual's sheet. Chapter 1, Flight, and chapters 3 to 6 share one live flight: rendering
// only reads the simulation, and every pilot input or change of conditions goes through the app
// so it is recorded. Chapter 2, Anatomy: the simulation pauses and the same model goes on the
// bench as an exploded parts drawing.

import '@fontsource-variable/archivo/wdth.css';
import '@fontsource/ibm-plex-mono/400.css';
import '@fontsource/ibm-plex-mono/500.css';
import '@fontsource/ibm-plex-mono/600.css';
import './style.css';

import * as THREE from 'three';
import { OutlineEffect } from 'three/examples/jsm/effects/OutlineEffect.js';
import { MOTORS, PARTS } from '../airframe/spec';
import { MODE_LABEL, type PilotMode, type Sticks } from '../fc/autopilot';
import { quat } from '../math/vec';
import { cardById } from '../scenario/cards';
import { Flight } from '../scenario/flight';
import { CONTROL_HZ, PHYSICS_HZ } from '../sim/sim';
import { Anatomy } from './anatomy';
import { App } from './app';
import { Callouts } from './callouts';
import { CardsPanel } from './chapters/cards';
import { EnvironmentPanel } from './chapters/environment';
import { FaultsPanel } from './chapters/faults';
import { MissionsPanel } from './chapters/missions';
import { EXPLODE_LIFT } from './explode';
import { COLOR, setLineResolution } from './ink';
import { buildAirframe, type RenderMode } from './model';
import { LIMITS, Panels } from './panels';
import { Recorder } from './recorder';
import { Stage, VIEW_LABEL, type ViewName } from './scene';
import { TouchSticks } from './touch';
import { WorldView } from './world3d';
import { adaptivePixelRatio } from './quality';

THREE.Object3D.DEFAULT_UP.set(0, 0, 1);

const app = new App();
const sim = () => app.sim;
const $ = (id: string) => document.getElementById(id)!;
const viewport = $('viewport');

// Transparent: the plate's sky is the viewport's CSS gradient behind the canvas.
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
renderer.setClearColor(0x000000, 0);
// setPixelRatio re-applies the current size itself.
const quality = adaptivePixelRatio((pr) => renderer.setPixelRatio(pr));
viewport.prepend(renderer.domElement);
const outline = new OutlineEffect(renderer, { defaultThickness: 0.0035, defaultColor: new THREE.Color(COLOR.ink).toArray() });

const stage = new Stage(renderer.domElement);
const model = buildAirframe(sim().props.cg);
stage.scene.add(model.root);
const worldView = new WorldView();
stage.scene.add(worldView.root);
const panels = new Panels(sim());
const callouts = new Callouts($('callouts') as unknown as SVGSVGElement);
const anatomy = new Anatomy(
  model, renderer.domElement, $('balloons') as unknown as SVGSVGElement,
  $('card'), $('parts') as HTMLTableElement, $('budgets'), () => stage.camera,
);
$('auw').textContent = `${PARTS.reduce((s, p) => s + p.mass, 0).toFixed(2)} kg`;

const recorder = new Recorder($('plots'), [
  { title: 'Height', unit: 'm', minSpan: 2, floor: 0, digits: 1,
    traces: [{ label: 'set', color: 'cw', dashed: true, width: 1 }, { label: 'agl', color: 'ink' }], headline: 1 },
  { title: 'Tilt', unit: '°', minSpan: 10, digits: 1, warnAbove: LIMITS.tiltDeg,
    traces: [{ label: 'roll', color: 'ink' }, { label: 'pitch', color: 'cw' }] },
  { title: 'Rotor speed', unit: 'rpm', minSpan: 600, floor: 0, digits: 0, endLabels: true,
    traces: MOTORS.map((m) => ({ label: m.id, color: m.spin === 1 ? 'ink' : 'cw', width: 1.25 })) },
  { title: 'Pack current', unit: 'A', minSpan: 10, floor: 0, digits: 1, traces: [{ label: 'A', color: 'ink' }] },
  { title: 'Pack voltage', unit: 'V', minSpan: 1, digits: 2, traces: [{ label: 'V', color: 'ink' }] },
]);

const env = new EnvironmentPanel($('env-side'), app);
const faults = new FaultsPanel($('fault-side'), app);
const cards = new CardsPanel($('card-side'), app);
const missions = new MissionsPanel($('mission-side'), app, (on) => {
  if (on && stage.view !== 'map') setView('map');
  renderer.domElement.style.cursor = on ? 'crosshair' : '';
});

// Chapters.
type Chapter = 'flight' | 'anatomy' | 'environment' | 'faults' | 'cards' | 'missions';
const CHAPTERS: Chapter[] = ['flight', 'anatomy', 'environment', 'faults', 'cards', 'missions'];
const META: Record<Chapter, { n: number; name: string; title: string; orthoHalf: number; minHalfWidth: number }> = {
  flight: { n: 1, name: 'Flight', title: 'GX-4 flight manual', orthoHalf: 0.75, minHalfWidth: 0 },
  // minHalfWidth: the exploded drawing and its item numbers need about 1.1 m either side of centre.
  anatomy: { n: 2, name: 'Anatomy', title: 'GX-4 anatomy', orthoHalf: 0.85, minHalfWidth: 1.1 },
  environment: { n: 3, name: 'Environment', title: 'GX-4 environment', orthoHalf: 0.75, minHalfWidth: 0 },
  faults: { n: 4, name: 'Faults', title: 'GX-4 faults and failsafes', orthoHalf: 0.75, minHalfWidth: 0 },
  cards: { n: 5, name: 'Test cards', title: 'GX-4 test cards', orthoHalf: 0.75, minHalfWidth: 0 },
  missions: { n: 6, name: 'Missions', title: 'GX-4 missions', orthoHalf: 0.75, minHalfWidth: 0 },
};
let chapter: Chapter = 'flight';
const flying = () => chapter !== 'anatomy';
let mode: RenderMode = 'line';
const v3 = (a: number[]) => new THREE.Vector3(a[0], a[1], a[2]);
const yawOf = () => quat.toEuler(sim().body.q)[2];

/** Where the model sits: in flight, wherever the simulation has it; on the bench, upright on its gear. */
function pose() {
  const s = sim();
  if (flying()) return { pos: v3(s.body.pos), q: s.body.q };
  const [x, y] = s.body.pos;
  return { pos: new THREE.Vector3(x, y, s.groundBelow() + s.restHeight + EXPLODE_LIFT * anatomy.explode), q: [1, 0, 0, 0] };
}

function setView(view: ViewName) {
  if (!flying() && (view === 'chase' || view === 'map')) return;
  stage.setView(view, pose().pos, flying() ? yawOf() : 0);
  for (const b of document.querySelectorAll<HTMLButtonElement>('#views button')) b.setAttribute('aria-pressed', String(b.dataset.view === view));
}
function setMode(m: RenderMode) {
  mode = m;
  model.setMode(m);
  for (const b of document.querySelectorAll<HTMLButtonElement>('#modes button')) b.setAttribute('aria-pressed', String(b.dataset.mode === m));
}
function setExplode(on: boolean) {
  anatomy.explodeTarget = on ? 1 : 0;
  $('explode-toggle').setAttribute('aria-pressed', String(on));
}
function setBalloons(on: boolean) {
  anatomy.balloonsOn = on;
  $('balloon-toggle').setAttribute('aria-pressed', String(on));
}

function setChapter(ch: Chapter) {
  const prev = chapter;
  chapter = ch;
  const c = META[ch];
  const sheet = $('sheet');
  sheet.dataset.chapter = ch;
  // toggleAttribute, not .hidden: the overlays are SVG elements, which have no hidden property.
  for (const el of sheet.querySelectorAll<HTMLElement | SVGElement>('[data-ch]')) el.toggleAttribute('hidden', !el.dataset.ch!.split(' ').includes(ch));
  for (const t of document.querySelectorAll<HTMLAnchorElement>('.tab[data-chapter]')) {
    if (t.dataset.chapter === ch) t.setAttribute('aria-current', 'page');
    else t.removeAttribute('aria-current');
  }
  $('chapter-cell').textContent = `${c.n} ${c.name}`;
  $('sheet-cell').textContent = `${c.n}-1`;
  document.title = c.title;
  anatomy.active = ch === 'anatomy';
  stage.marks = flying();
  stage.orthoHalf = c.orthoHalf;
  stage.minHalfWidth = c.minHalfWidth;
  model.showDiscs(flying());
  setSticks(new Set());
  if (ch !== 'missions') missions.setPlacing(false);
  if (flying()) {
    model.setFocus(null, null);
    model.setExplode(0);
    if (mode === 'xray') setMode('line');
  } else {
    anatomy.refresh();
  }
  if (ch === 'environment') env.refresh();
  if (ch === 'faults') faults.refresh();
  let view = stage.view;
  if (!flying() && (view === 'chase' || view === 'map')) view = 'iso';
  if (ch === 'missions' && prev !== 'missions') view = 'map';
  else if (prev === 'missions' && view === 'map') view = 'iso';
  setView(view);
}
const chapterFromHash = (): Chapter => {
  const h = location.hash.slice(1) as Chapter;
  return CHAPTERS.includes(h) ? h : 'flight';
};
addEventListener('hashchange', () => setChapter(chapterFromHash()));

function setCallouts(on: boolean) {
  callouts.visible = on;
  $('callout-toggle').setAttribute('aria-pressed', String(on));
}

$('views').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (b?.dataset.view) setView(b.dataset.view as ViewName);
});
$('modes').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (b?.dataset.mode) setMode(b.dataset.mode as RenderMode);
});
$('callout-toggle').addEventListener('click', () => setCallouts(!callouts.visible));
$('explode-toggle').addEventListener('click', () => setExplode(anatomy.explodeTarget === 0));
$('balloon-toggle').addEventListener('click', () => setBalloons(!anatomy.balloonsOn));
$('pilot-modes').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  if (b?.dataset.pmode) app.do({ op: 'mode', m: b.dataset.pmode as PilotMode });
});

// Help.
const help = $('help') as HTMLDialogElement;
const openHelp = () => (help.open ? help.close() : help.showModal());
$('help-open').addEventListener('click', openHelp);
$('help-close').addEventListener('click', () => help.close());
help.addEventListener('click', (e) => e.target === help && help.close());

// Banner: replays, cards, messages.
const banner = $('banner');
let bannerUntil = 0;
function say(text: string, seconds = 3) {
  banner.textContent = text;
  banner.hidden = false;
  bannerUntil = performance.now() + seconds * 1000;
}

$('share').addEventListener('click', async () => {
  try {
    const link = await app.shareLink();
    await navigator.clipboard.writeText(link);
    say('Link copied: it replays this flight exactly.');
  } catch {
    say('Could not copy the link here. Try again from a secure page.');
  }
});

// Pilot input: keys become stick positions, and only changes are recorded.
const held = new Set<string>();
const VIEW_KEYS: Record<string, ViewName> = { '1': 'iso', '2': 'front', '3': 'side', '4': 'top', '5': 'chase', '6': 'map' };
let sticks: Sticks = { x: 0, y: 0, z: 0, r: 0 };
let touchSticks: Sticks = { x: 0, y: 0, z: 0, r: 0 };
function setSticks(keys: Set<string>) {
  const k = (a: string, b: string) => (keys.has(a) ? 1 : 0) - (keys.has(b) ? 1 : 0);
  const v: Sticks = {
    x: k('d', 'a') || touchSticks.x, y: k('w', 's') || touchSticks.y,
    z: k('r', 'f') || touchSticks.z, r: k('q', 'e') || touchSticks.r,
  };
  if (v.x !== sticks.x || v.y !== sticks.y || v.z !== sticks.z || v.r !== sticks.r) {
    sticks = v;
    app.do({ op: 'sticks', v });
  }
}
const STICK_KEYS = new Set(['w', 'a', 's', 'd', 'r', 'f', 'q', 'e']);
const NEXT_MODE: Record<PilotMode, PilotMode> = { position: 'angle', angle: 'acro', acro: 'position' };

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const target = e.target as HTMLElement;
  if (target.closest('input, select, textarea')) return;
  const k = e.key.toLowerCase();
  if (k === '?' || (k === '/' && e.shiftKey)) return openHelp();
  if (chapter === 'anatomy') return anatomyKey(e, k);
  if (k === ' ' && target.tagName === 'BUTTON') e.preventDefault();
  const s = sim();
  if (STICK_KEYS.has(k)) {
    held.add(k);
    setSticks(held);
    return;
  }
  if (e.repeat) return;
  if (k === 't') app.do({ op: 'takeoff' });
  else if (k === 'l') app.do({ op: 'land' });
  else if (k === 'h') app.do({ op: 'rtl' });
  else if (k === 'm') app.do({ op: 'mode', m: NEXT_MODE[s.autopilot.pilotMode] });
  else if (k === 'g') missions.fly();
  else if (k === 'n') app.newFlight();
  else if (k === ' ') {
    if (s.autopilot.pilotMode === 'position') app.do({ op: 'goto', p: [...s.estimate.pos], yaw: s.autopilot.setpoint.yaw });
    e.preventDefault();
  } else if (VIEW_KEYS[k]) setView(VIEW_KEYS[k]);
  else if (k === 'v') setMode(mode === 'line' ? 'shaded' : 'line');
  else if (k === 'k') setCallouts(!callouts.visible);
  else if (k === 'escape') missions.setPlacing(false);
});
function anatomyKey(e: KeyboardEvent, k: string) {
  if (VIEW_KEYS[k] && k !== '5' && k !== '6') setView(VIEW_KEYS[k]);
  else if (k === 'e') setExplode(anatomy.explodeTarget === 0);
  else if (k === 'x') setMode(mode === 'xray' ? 'line' : 'xray');
  else if (k === 'v') setMode(mode === 'shaded' ? 'line' : 'shaded');
  else if (k === 'k') setBalloons(!anatomy.balloonsOn);
  else if (k === 'escape') anatomy.select(null);
  else if (k === 'arrowdown' || k === 'arrowup') {
    anatomy.step(k === 'arrowdown' ? 1 : -1);
    e.preventDefault();
  }
}
addEventListener('keyup', (e) => {
  const k = e.key.toLowerCase();
  if (held.delete(k) && flying()) setSticks(held);
});
addEventListener('blur', () => {
  held.clear();
  if (flying()) setSticks(held);
});

new TouchSticks($('touch'), (v) => {
  touchSticks = v;
  setSticks(held);
});
$('touch').addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest('button');
  const what = b?.dataset.touch;
  if (what === 'takeoff') app.do({ op: 'takeoff' });
  if (what === 'land') app.do({ op: 'land' });
  if (what === 'rtl') app.do({ op: 'rtl' });
  if (what === 'mode') app.do({ op: 'mode', m: NEXT_MODE[sim().autopilot.pilotMode] });
});

// Clicks on the site plan place waypoints (a click, not the end of a drag).
let down: { x: number; y: number } | null = null;
renderer.domElement.addEventListener('pointerdown', (e) => (down = { x: e.clientX, y: e.clientY }));
renderer.domElement.addEventListener('pointerup', (e) => {
  if (!down || !missions.placing || stage.view !== 'map') return;
  if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 4) return;
  const r = renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  const ray = new THREE.Raycaster();
  ray.setFromCamera(ndc, stage.camera);
  const hit = ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), new THREE.Vector3());
  if (hit) missions.add(hit.x, hit.y);
});

// A new flight (free, card, or replay): redraw the site and start the recorder again.
function onFlight() {
  const s = sim();
  stage.setGround((x, y) => s.world.groundAt(x, y), s.world.site.terrain === 'hills');
  worldView.setWorld(s.world, s.autopilot.home);
  worldView.setMarks(app.run?.card.marks ?? []);
  worldView.showCrash(null);
  recorder.clear();
  held.clear();
  sticks = { x: 0, y: 0, z: 0, r: 0 };
  env.refresh();
  faults.refresh();
  setView(stage.view);
  $('rates').textContent = `Simulation ${PHYSICS_HZ} Hz, flight controller ${CONTROL_HZ} Hz, seed ${s.rand === undefined ? '' : app.flight.config.seed}`;
  if (app.flight.replay) say(app.run ? `Replaying ${app.run.card.id}: ${app.run.card.title}` : 'Replaying a shared flight', 4);
  else if (app.run) say(`${app.run.card.id}: ${app.run.card.title}. ${app.run.card.kind === 'drill' ? 'You have the controls.' : 'Scripted: watch.'}`, 4);
}
app.on('flight', onFlight);
app.on('op', () => {
  const s = sim();
  if (chapter === 'environment' && !document.activeElement?.matches('input')) env.refresh();
  worldView.setRoute(s.autopilot.auto === 'mission' ? s.autopilot.mission : app.settings.mission, s.autopilot.home);
  if (s.world !== lastWorld) {
    lastWorld = s.world;
    stage.setGround((x, y) => s.world.groundAt(x, y), s.world.site.terrain === 'hills');
    worldView.setWorld(s.world, s.autopilot.home);
  }
});
let lastWorld = sim().world;
app.on('card', () => {
  const r = app.run;
  if (r?.over) say(`${r.card.id} complete: ${r.outcome!.result}`, 8);
});

// Plain-language state for the status line; warnings first.
const statusEl = $('status');
const captionEl = $('caption');
const clockEl = $('clock');
const scaleEl = $('scale');
function describe(): { text: string; warn: boolean } {
  const s = sim();
  const t = s.telemetry();
  const ap = s.autopilot;
  if (s.crash) return { text: `Crashed: ${s.crash.cause}. Press N for a new flight.`, warn: true };
  const sat = t.motors.map((m, i) => (m.duty >= LIMITS.dutySat ? MOTORS[i].id : '')).filter(Boolean);
  const tilt = (quat.tilt(s.body.q) * 180) / Math.PI;
  if (!t.link.up) return { text: 'Radio link lost', warn: true };
  if (t.vrs > 0.4) return { text: 'Vortex ring state: push forward to fly out of it', warn: true };
  if (sat.length && !s.onGround) return { text: `${sat.join(', ')} at full throttle: no control margin`, warn: true };
  if (tilt > 45 && !s.onGround) return { text: `Tilt ${tilt.toFixed(0)}°`, warn: true };
  if (t.battery.soc < LIMITS.socLand && s.armed) return { text: 'Battery below 20%: land now', warn: true };
  if (ap.auto === 'land-no-gps') return { text: 'No position fix: landing level, drifting with the wind', warn: true };
  if (t.battery.soc < LIMITS.socLow && s.armed && !s.onGround) return { text: 'Battery below 30%: plan to land', warn: true };
  if (!s.armed) return { text: s.onGround ? 'Disarmed. T to take off' : 'Disarmed', warn: false };
  if (s.landed) return { text: ap.pilotMode === 'position' ? 'On ground, motors idle' : 'On ground: raise the throttle (R) to lift off', warn: false };
  if (ap.auto === 'rtl') return { text: `Returning to launch, ${t.link.distance.toFixed(0)} m out`, warn: false };
  if (ap.auto === 'land') return { text: `Landing, ${t.agl.toFixed(1)} m`, warn: false };
  if (ap.auto === 'mission') {
    if (Number.isFinite(ap.avoiding)) return { text: `Obstacle ${ap.avoiding.toFixed(0)} m ahead: slowing`, warn: true };
    return { text: `Mission: waypoint ${ap.wp + 1} of ${ap.mission.length}`, warn: false };
  }
  if (ap.pilotMode !== 'position') return { text: `${MODE_LABEL[ap.pilotMode]}: throttle ${(ap.throttle * 100).toFixed(0)}%`, warn: false };
  if (Number.isFinite(ap.avoiding)) return { text: `Obstacle ${ap.avoiding.toFixed(0)} m ahead: slowing`, warn: true };
  const target = s.setpoint.pos;
  const err = Math.hypot(target[0] - t.estimate[0], target[1] - t.estimate[1]);
  const dz = target[2] - t.estimate[2];
  if (dz > 0.3) return { text: `Climbing, ${t.agl.toFixed(1)} m`, warn: false };
  if (dz < -0.3) return { text: `Descending, ${t.agl.toFixed(1)} m`, warn: false };
  if (err > 0.5) return { text: `Moving, ${err.toFixed(1)} m to go`, warn: false };
  return { text: 'Holding position', warn: false };
}

function scaleBar(h: number) {
  if (h < 10) return; // not measured yet
  const mpp = stage.metresPerPixel(h);
  const metres = [0.1, 0.2, 0.25, 0.5, 1, 2, 5, 10, 20, 50, 100].find((m) => m / mpp >= 70) ?? 100;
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
  // The status line sits top left unless the view buttons have wrapped over it.
  const hud = viewport.querySelector<HTMLElement>('.hud')!;
  hud.style.top = viewbar.offsetLeft < 420 ? `${barBottom + 10}px` : '';
  renderer.setSize(W, H, false);
  setLineResolution(W, H);
  stage.resize(W, H);
  // A narrow screen changes how far out the bench drawing has to sit.
  if (chapter === 'anatomy') setView(stage.view);
}).observe(viewport);

const motorLocal = () => MOTORS.map((m) => v3(m.pos).sub(v3(sim().props.cg)));
let last = performance.now();
let acc = 0;
let uiAcc = 1;
let rainSeed = 0.5;
const rainRand = () => (rainSeed = (rainSeed * 16807 + 0.37) % 1);

function frame(now: number) {
  quality(now - last);
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  if (!flying()) {
    // The simulation waits while the craft is on the bench.
    acc = 0;
    anatomy.tick(dt, W, H, barBottom + 16);
  }
  acc += flying() ? dt : 0;
  while (acc >= 1 / PHYSICS_HZ) {
    if (app.run && !app.run.over) app.cardStep();
    else if (!app.run) app.flight.step();
    acc -= 1 / PHYSICS_HZ;
    sampleRecorder();
  }
  render(dt);
  requestAnimationFrame(frame);
}

function sampleRecorder() {
  const s = sim();
  recorder.sample(s.t, () => {
    const [roll, pitch] = quat.toEuler(s.body.q);
    const ground = s.groundBelow() + s.restHeight;
    return [
      [s.setpoint.pos[2] - ground, s.body.pos[2] - ground],
      [(roll * 180) / Math.PI, (pitch * 180) / Math.PI],
      s.motors.map((m) => m.rpm),
      [s.battery.current],
      [s.battery.voltage],
    ];
  });
}

const labels = $('labels') as unknown as SVGSVGElement;
function drawLabels() {
  const s = sim();
  const wps = s.autopilot.auto === 'mission' ? s.autopilot.mission : app.settings.mission;
  let html = '';
  wps.forEach((w, i) => {
    const p = new THREE.Vector3(w.x, w.y, s.autopilot.home[2] + w.alt).project(stage.camera);
    if (p.z > 1) return;
    const x = (p.x * 0.5 + 0.5) * W + 8, y = (-p.y * 0.5 + 0.5) * H - 8;
    const on = s.autopilot.auto === 'mission' && s.autopilot.wp === i;
    html += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="${on ? 'on' : ''}">${i + 1}</text>`;
  });
  if (labels.innerHTML !== html) labels.innerHTML = html;
}

const windArrow = $('wind-arrow');
const windText = $('wind-text');
const windEl = $('wind');
const modeCell = $('mode-cell');
const annunciator = $('annunciator');
const throttleEl = $('throttle');
let lastFault = '';

function renderSide() {
  const s = sim();
  const ap = s.autopilot;
  for (const b of document.querySelectorAll<HTMLButtonElement>('#pilot-modes button')) b.setAttribute('aria-pressed', String(b.dataset.pmode === ap.pilotMode));
  const manual = ap.pilotMode !== 'position';
  throttleEl.hidden = !manual;
  if (manual) {
    $('throttle-fill').style.width = `${ap.throttle * 100}%`;
    $('throttle-val').textContent = `${(ap.throttle * 100).toFixed(0)}%`;
    $('hover-mark').style.left = `${((s.props.mass * 9.80665) / (4 * s.maxMotorThrust)) * 100}%`;
  }
  const note: Record<PilotMode, string> = {
    position: 'GNSS holds it where you put it. W is north whichever way the nose points.',
    angle: 'Sticks tilt it; let go and it levels. Throttle is yours. Forward is where the nose points.',
    acro: 'Sticks set the rotation rate. Let go and it keeps whatever tilt it has.',
  };
  const n = $('mode-note');
  if (n.textContent !== note[ap.pilotMode]) n.textContent = note[ap.pilotMode];
  const keys: [string[], string][] = ap.pilotMode === 'position'
    ? [[['T'], 'Take off to 5 m'], [['L'], 'Land here'], [['H'], 'Return home'], [['W', 'S'], 'North, south'], [['A', 'D'], 'West, east'],
      [['R', 'F'], 'Climb, descend'], [['Q', 'E'], 'Turn left, right'], [['Space'], 'Hold here']]
    : [[['T'], 'Arm'], [['L'], 'Land (auto)'], [['W', 'S'], ap.pilotMode === 'angle' ? 'Tilt forward, back' : 'Pitch rate'],
      [['A', 'D'], ap.pilotMode === 'angle' ? 'Tilt left, right' : 'Roll rate'], [['R', 'F'], 'Throttle up, down'], [['Q', 'E'], 'Turn left, right'],
      [['M'], 'Next mode'], [['H'], 'Return home']];
  const html = keys.map(([k, d]) => `<div><dt>${k.map((x) => `<kbd>${x}</kbd>`).join('')}</dt><dd>${d}</dd></div>`).join('');
  const kd = $('keys');
  if (kd.innerHTML !== html) kd.innerHTML = html;
}

function render(dt: number) {
  const s = sim();
  const { pos, q } = pose();
  const [w, x, y, z] = q;
  model.root.position.copy(pos);
  model.root.quaternion.set(x, y, z, w);
  const fly = flying();
  const rpm = fly ? s.motors.map((m) => m.rpm) : MOTORS.map(() => 0);
  model.update(rpm, fly ? s.motors.map((m) => m.thrust / s.maxMotorThrust) : MOTORS.map(() => 0), fly ? dt : 0);
  stage.update(pos, fly ? yawOf() : 0, fly ? v3(s.setpoint.pos) : pos, s.restHeight);
  // The bench drawing shows the craft alone; the site, home pad and route belong to the range.
  worldView.root.visible = fly;
  if (fly) worldView.updateRain(s.atmosphere.weather.rain, s.wind, stage.controls.target, dt, rainRand);

  if (mode === 'line') outline.render(stage.scene, stage.camera);
  else renderer.render(stage.scene, stage.camera);

  if (fly) {
    const ml = motorLocal();
    const motorWorld = ml.map((p) => p.clone().applyQuaternion(model.root.quaternion).add(pos));
    // On the site plan the craft is a dot; motor labels would only cover the site.
    const plan = stage.view === 'map';
    const on = callouts.visible;
    if (plan) callouts.visible = false;
    callouts.update(stage.camera, W, H, motorWorld, pos, rpm);
    callouts.visible = on;
    drawLabels();
  }

  if (!banner.hidden && performance.now() > bannerUntil) {
    const r = app.run;
    if (app.flight.replay && !app.flight.replayDone) say(`Replay: T+${s.t.toFixed(0)} s`, 1);
    else if (r && !r.over) say(`${r.card.id}: T+${s.t.toFixed(0)} s of ${r.card.duration} s`, 1);
    else banner.hidden = true;
  }

  // Text panels at 10 Hz: fast enough to read, slow enough not to flicker.
  uiAcc += dt;
  if (uiAcc < 0.1) return;
  uiAcc = 0;
  scaleBar(H);
  if (!fly) {
    const state = anatomy.explodeTarget ? 'exploded' : 'assembled';
    const look = mode === 'xray' ? ', X-ray' : '';
    captionEl.textContent = `Figure 2-1. GX-4 illustrated parts breakdown, ${state}, ${VIEW_LABEL[stage.view]}${look}`;
    return;
  }
  const t = s.telemetry();
  panels.update(t);
  if (chapter === 'flight') renderSide();
  if (chapter === 'environment') env.update();
  if (chapter === 'faults') faults.update();
  if (chapter === 'cards') cards.update();
  if (chapter === 'missions') missions.update();
  const st = describe();
  if (statusEl.textContent !== st.text) statusEl.textContent = st.text;
  statusEl.classList.toggle('warn', st.warn);
  const m = MODE_LABEL[s.autopilot.mode as keyof typeof MODE_LABEL];
  if (modeCell.textContent !== m) modeCell.textContent = m;

  // Autopilot messages from the last 8 s.
  const recent = s.autopilot.log.filter((a) => s.t - a.t < 8).slice(-3);
  const ann = recent.map((a) => `<li class="${a.warn ? 'warn' : ''}"><span>T+${a.t.toFixed(0)}</span> ${a.text}</li>`).join('');
  if (annunciator.innerHTML !== ann) annunciator.innerHTML = ann;

  // Wind rose: where the wind at the craft is blowing to, in a north-up frame.
  const wind = t.wind;
  const ws = Math.hypot(wind[0], wind[1]);
  windEl.hidden = ws < 0.3 && !s.atmosphere.weather.wind;
  if (!windEl.hidden) {
    const to = (Math.atan2(wind[0], wind[1]) * 180) / Math.PI;
    windArrow.setAttribute('transform', `rotate(${to + 180})`);
    const from = (to + 180 + 360) % 360;
    windText.textContent = `${ws.toFixed(1)} m/s from ${String(Math.round(from)).padStart(3, '0')}°`;
  }

  const faultKey = JSON.stringify([s.faults.motorOut, s.faults.propDamage?.motor]);
  if (faultKey !== lastFault) {
    lastFault = faultKey;
    MOTORS.forEach((_, i) => model.markRotor(i, s.faults.motorOut === i ? 'out' : s.faults.propDamage?.motor === i ? 'damaged' : 'ok'));
  }
  worldView.showCrash(s.crash ? s.body.pos : null);

  const state = s.crash ? 'after the crash' : s.landed ? 'at rest' : 'in flight';
  const site = s.world.site.obstacles.length || s.world.site.terrain !== 'flat' ? ', on site' : '';
  captionEl.textContent = `Figure ${META[chapter].n}-1. GX-4 ${state}${site}, ${VIEW_LABEL[stage.view]}`;
  const mm = Math.floor(s.t / 60);
  clockEl.textContent = `${mm}:${(s.t - mm * 60).toFixed(1).padStart(4, '0')}`;
  recorder.draw();
}

/** Debugging: run the simulation ahead by some seconds, recording as it goes. */
function advance(seconds: number) {
  for (let k = 0; k < Math.round(seconds * PHYSICS_HZ); k++) {
    if (app.run) app.cardStep();
    else app.flight.step();
    sampleRecorder();
  }
  uiAcc = 1;
  render(0);
}

setMode('line');
setView('iso');
setChapter(chapterFromHash());
onFlight();
requestAnimationFrame(frame);

// A shared flight in the address: replay it.
const shared = new URLSearchParams(location.search).get('flight');
if (shared) {
  Flight.decode(shared)
    .then(({ config, events }) => {
      app.settings.weather = { ...config.weather };
      if (typeof config.site === 'string') app.settings.site = config.site;
      app.settings.failsafe = { ...config.failsafe };
      app.replay(config, events, config.card ? cardById(config.card) : undefined);
    })
    .catch(() => say('That flight link could not be read.', 5));
}

// For debugging in the console.
Object.assign(window, { app, quat, stage, model, anatomy, advance, setView, setMode, setChapter });
