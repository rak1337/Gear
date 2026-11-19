import '@fontsource-variable/archivo/wdth.css';
import './view/style.css';
import * as THREE from 'three';
import { createStage } from './view/stage';
import { buildAirframe } from './model/airframe';
import { defaultMaterials } from './model/materials';
import { skinMaterial } from './view/skin';
import { buildPowerplant } from './model/engine';
import { buildPlume } from './fx/plume';
import { conversionPose, SEQUENCE } from './model/conversion';
import { DETAIL } from './spec/geometry';
import { buildUi, type Controls } from './view/ui';
import { displayTexture } from './view/display';
import { mapMaterials } from './view/maps';
import { makerOf } from './model/structure';

const canvas = document.querySelector<HTMLCanvasElement>('#view')!;
const stage = createStage(canvas);
// Paint: close to FS 36170 (see the 'paint' claim). Door panels carry the same paint.
const mats = defaultMaterials();
mats.paint = skinMaterial({ color: 0x4b4a47, panels: true });
mats.panel = skinMaterial({ color: 0x4b4a47, panels: false });
mats.screen.emissiveMap = displayTexture();
mats.screen.emissive.set(0xffffff);
mats.screen.emissiveIntensity = 1.3;
const air = buildAirframe(mats);
air.root.traverse((o) => {
  if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; }
});
stage.scene.add(air.root);
const power = buildPowerplant();
stage.scene.add(power.root);
stage.renderer.localClippingEnabled = true;

/** Engine view: the skin turns to a faint ghost and the casings are cut away. */
const ghosted = [mats.paint, mats.panel, mats.glass, mats.duct];
const solid = ghosted.map((m) => ({ transparent: m.transparent, opacity: m.opacity }));
function setXray(on: boolean) {
  ghosted.forEach((m, i) => {
    m.transparent = on || solid[i].transparent;
    m.opacity = on ? 0.07 : solid[i].opacity;
    m.depthWrite = !on;
    m.needsUpdate = true;
  });
  air.root.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = !on; });
  power.setCutaway(on);
  air.cockpit.visible = !on;
  air.bays.visible = !on;
  outline.visible = on;
}
/** Materials and Makers views: skins recoloured by what they are made of, or by who builds them.
 *  Each mesh keeps its own material in `real` so the other views get it back. */
const maps = mapMaterials();
const real = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
const frames = air.root.getObjectByName('frames')!;
air.root.traverse((o) => { if (o instanceof THREE.Mesh && !frames.getObjectById(o.id)) real.set(o, o.material); });
function setMap(kind: 'none' | 'materials' | 'makers') {
  for (const [mesh, mat] of real) {
    const skin = mat === mats.paint || mat === mats.panel;
    if (kind === 'none') mesh.material = mat;
    else if (kind === 'materials') mesh.material = skin ? maps.composite : mat === mats.glass ? maps.acrylic : maps.unknown;
    else if (skin) { const who = makerOf(mesh); mesh.material = who ? maps.makers[who] : maps.band; }
    else mesh.material = mat;
    mesh.castShadow = kind !== 'materials';
  }
  frames.visible = kind === 'materials';
  power.root.visible = kind !== 'materials';
  air.cockpit.visible = kind !== 'materials';
}
// Airframe outline for the engine view: crease edges only, like a technical drawing.
const outline = new THREE.Group();
const lineMat = new THREE.LineBasicMaterial({ color: 0x1d2329, transparent: true, opacity: 0.5, depthWrite: false });
air.root.updateMatrixWorld(true);
air.root.traverse((o) => {
  if (!(o instanceof THREE.Mesh) || ![mats.paint, mats.panel, mats.glass].includes(o.material)) return;
  const l = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 40), lineMat);
  l.matrixAutoUpdate = false;
  l.matrix.copy(o.matrixWorld);
  outline.add(l);
});
outline.visible = false;
stage.scene.add(outline);
const state = { throttle: 0.3, liftFan: 0, afterburner: 0 };
const plume = buildPlume(air.swivel.rear);
const clock = new THREE.Clock();
let exit = 0;

// Controls. Power settings map to the model's throttle and afterburner; part-power figures are not
// published, so idle is a nominal 10 %.
const POWER = { idle: [0.1, 0], military: [1, 0], afterburner: [1, 1] } as const;
const VIEWS = {
  outside: { p: new THREE.Vector3(9.5, 4.2, 13.5), t: new THREE.Vector3(-7.8, 1.8, 0) },
  engine: { p: new THREE.Vector3(-2.5, 6.2, 10), t: new THREE.Vector3(-9.6, 1.9, 0) },
  // Over the right shoulder, looking down into the open cockpit.
  cockpit: { p: new THREE.Vector3(-6.1, 4.3, 1.7), t: new THREE.Vector3(-3.6, 2.05, 0) },
  // Starboard front quarter, close to the nose.
  sensors: { p: new THREE.Vector3(1.8, 3.1, 3.9), t: new THREE.Vector3(-2.0, 1.35, 0) },
  // Low on the starboard front quarter, looking up and aft at the open doors.
  bays: { p: new THREE.Vector3(-3.5, 0.3, 3.2), t: new THREE.Vector3(-8.3, 1.4, 0.4) },
  // High on the starboard side, so the frames show through the skin and the three sections read.
  materials: { p: new THREE.Vector3(3.6, 9.0, 12.4), t: new THREE.Vector3(-7.8, 0.2, 0) },
  makers: { p: new THREE.Vector3(3.5, 6.4, 11.5), t: new THREE.Vector3(-7.8, 0.6, 0) },
};
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The framings were set for a 1.6:1 open area; a taller area backs the camera off so the whole
 *  aircraft stays in frame. */
let openAspect = 1.6;
const fitted = (v: { p: THREE.Vector3; t: THREE.Vector3 }) =>
  v.p.clone().sub(v.t).multiplyScalar(Math.min(2.6, Math.max(1, (1.6 / openAspect) ** 0.85))).add(v.t);
let conv = 0, convTarget = 0;
let canopy = 0, bayDoors = 0;
let camTween: { p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; u: number } | null = null;
let controls: Controls = { mode: 'wing', power: 'idle', view: 'outside', bays: 'closed' };
function applyControls(c: Controls) {
  const prev = controls;
  controls = c;
  [state.throttle, state.afterburner] = POWER[c.power];
  convTarget = c.mode === 'hover' ? SEQUENCE.total : 0;
  if (c.view !== prev.view) {
    setMap('none');
    setXray(c.view === 'engine' || c.view === 'sensors');
    if (c.view === 'materials' || c.view === 'makers') setMap(c.view);
    const v = VIEWS[c.view];
    camTween = { p0: stage.camera.position.clone(), t0: stage.controls.target.clone(), p1: fitted(v), t1: v.t, u: reduced ? 1 : 0 };
  } else if (c.view === 'outside' && c.bays !== prev.bays) {
    // Opening the bays from the outside view moves the camera under the aircraft; closing goes back.
    const v = VIEWS[c.bays === 'open' ? 'bays' : 'outside'];
    camTween = { p0: stage.camera.position.clone(), t0: stage.controls.target.clone(), p1: c.bays === 'open' ? v.p.clone() : fitted(v), t1: v.t, u: reduced ? 1 : 0 };
  }
}
// A view can be linked: ?mode=hover&power=military&view=engine, and cam=px,py,pz,tx,ty,tz.
const q = new URLSearchParams(location.search);
const pick = <T extends string>(k: string, ok: readonly T[], d: T) => (ok.includes(q.get(k) as T) ? (q.get(k) as T) : d);
controls = {
  mode: pick('mode', ['wing', 'hover'] as const, 'wing'),
  power: pick('power', ['idle', 'military', 'afterburner'] as const, 'idle'),
  view: 'outside',
  bays: pick('bays', ['closed', 'open'] as const, 'closed'),
};
const ui = buildUi(controls, applyControls);
applyControls(controls);
conv = convTarget - 1e-6; // a linked hover starts converted
const startView = pick('view', ['outside', 'engine', 'cockpit', 'sensors', 'materials', 'makers'] as const, 'outside');

// On wide screens the spec sheet sits on the right; frame the aircraft in the space left of it.
const sheetEl = document.getElementById('sheet')!;
const wide = matchMedia('(min-width: 761px)');
// On phones the dock runs along the bottom; frame the aircraft in the space above it.
const dockEl = document.querySelector<HTMLElement>('.dock')!;
const frame = () => {
  const right = wide.matches ? innerWidth - sheetEl.getBoundingClientRect().left : 0;
  const bottom = wide.matches ? 0 : innerHeight - dockEl.getBoundingClientRect().top;
  stage.setInset(right, bottom);
  openAspect = (innerWidth - right) / (innerHeight - bottom);
};
addEventListener('resize', frame);
frame();
stage.camera.position.copy(fitted(VIEWS.outside));
if (startView !== 'outside') {
  ui.set({ view: startView });
  camTween = null;
  stage.camera.position.copy(fitted(VIEWS[startView]));
  stage.controls.target.copy(VIEWS[startView].t);
  if (startView === 'cockpit') canopy = 1;
}
const cam = q.get('cam')?.split(',').map(Number);
if (cam?.length === 6 && cam.every(Number.isFinite)) {
  camTween = null;
  stage.camera.position.set(cam[0], cam[1], cam[2]);
  stage.controls.target.set(cam[3], cam[4], cam[5]);
}
tick(0.02);
stage.render();
// Exposed for checks from the browser console; the view never writes model state through it.
Object.assign(window, {
  lightning: {
    stage, air, power, state, setXray, setMap, ui,
    /** Advance the animation by hand (the loop pauses while the page is hidden). */
    /** Dev only: render and save the canvas to .shots/<name>.png. */
    async save(name: string) {
      stage.render();
      await fetch(`/__shot?name=${encodeURIComponent(name)}`, { method: 'POST', body: canvas.toDataURL('image/png') });
    },
    run(seconds: number) { for (let t = 0; t < seconds; t += 1 / 60) tick(1 / 60); stage.render(); },
    /** Frame the camera and render once, for screenshots while the pane is in the background. */
    shot(p: [number, number, number], t: [number, number, number]) {
      stage.camera.position.set(...p);
      stage.controls.target.set(...t);
      const d = stage.controls.enableDamping;
      stage.controls.enableDamping = false;
      stage.render();
      stage.controls.enableDamping = d;
    },
  },
});

function tick(dt: number) {
  // Conversion clock runs forward to hover and backward to wing-borne flight.
  if (conv !== convTarget) {
    conv = convTarget > conv ? Math.min(convTarget, conv + dt) : Math.max(convTarget, conv - dt);
    const pose = conversionPose(conv);
    air.setConversion(pose.doors);
    air.setNozzle(pose.nozzle);
    state.liftFan = pose.liftFan;
    ui.setConverting(conv !== convTarget || (conv > 0 && conv < SEQUENCE.total));
  }
  if (camTween) {
    camTween.u = Math.min(1, camTween.u + dt / 1.2);
    const k = 1 - (1 - camTween.u) ** 3;
    stage.camera.position.lerpVectors(camTween.p0, camTween.p1, k);
    stage.controls.target.lerpVectors(camTween.t0, camTween.t1, k);
    if (camTween.u >= 1) camTween = null;
  }
  // The canopy opens for the cockpit view and closes for the others.
  const want = controls.view === 'cockpit' ? 1 : 0;
  if (canopy !== want) canopy = reduced ? want : want > canopy ? Math.min(1, canopy + dt / 2) : Math.max(0, canopy - dt / 2);
  air.setCanopy(canopy * canopy * (3 - 2 * canopy));
  // Bay doors: fully open on request; in hover they also crack open to trap the rising fountain.
  const hoverDoors = (DETAIL.bay.hover / DETAIL.bay.open) * Math.min(1, conv / SEQUENCE.total);
  const bayWant = Math.max(controls.bays === 'open' ? 1 : 0, hoverDoors);
  if (bayDoors !== bayWant) bayDoors = reduced ? bayWant : bayWant > bayDoors ? Math.min(bayWant, bayDoors + dt / 1.5) : Math.max(bayWant, bayDoors - dt / 1.5);
  air.setBays(bayDoors); // linear, so the hover angle lands on the published 45°
  power.update(dt, state);
  // Petals open with the afterburner and close as it lights down.
  exit += (state.afterburner - exit) * Math.min(1, dt * 4);
  air.setExit(exit);
  plume.update(dt, { ...state, exit });
}
stage.renderer.setAnimationLoop(() => {
  tick(Math.min(clock.getDelta(), 0.05));
  stage.render();
});
