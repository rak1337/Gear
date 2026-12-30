import '@fontsource-variable/archivo/wdth.css';
import './view/style.css';
import './view/theme';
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
import { landingPose, LANDING_TIMES } from './model/landing';
import { buildShimmer, type HeatStream } from './fx/shimmer';
import { buildVapour } from './fx/vapour';
import { mountNotes } from './view/notes';
import { buildPartTree } from './model/teardown';
import { buildFuel } from './model/fuel';
import { createExplode } from './view/explode';
import { mountTeardown } from './view/teardown';
import { KIT_LABEL, STEPS, buildParts, jigLift, kitOffset, progress, splitFuselage, type BuildPart, type Kit } from './model/build';
import { ASSEMBLY_MAKER, type Assembly, type Maker } from './spec/geometry';
import { css } from './view/maps';
import { VARIANTS, ROLE, variantPanels, variantShape, type Variant } from './spec/variants';
import type { Airframe } from './model/airframe';
import { SHIP, SHIPS, type Ship } from './spec/sea';
import { seaPose, seaTimes, type SeaPose } from './model/sea';
import { buildShip, type ShipModel } from './model/ship';
import { buildSea } from './view/sea';
import { buildUpkeep } from './view/upkeep';
import { ENGINE_STEPS, TASKS, type Task } from './spec/upkeep';

// Let the browser paint the page (and its loading screen) before the heavy build below.
await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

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
const power = buildPowerplant();
/** The aircraft and its engine, moved together in flight and pitched about the middle of the jet. */
const PIVOT = new THREE.Vector3(-7.8, 1.6, 0);
const craft = new THREE.Group();
const inner = new THREE.Group();
craft.position.copy(PIVOT);
inner.position.copy(PIVOT).negate();
// Fuel tanks: amber volumes shown through the ghosted skin in the Fuel view only.
const fuel = buildFuel(new THREE.MeshStandardMaterial({ color: 0xd99a2b, emissive: 0x6b3d00, emissiveIntensity: 0.35, roughness: 0.6, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
fuel.root.visible = false;
inner.add(air.root, power.root, fuel.root);
craft.add(inner);
stage.scene.add(craft);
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
/** Materials view: skins recoloured by what they are made of. Each mesh keeps its own material in
 *  `real` so the other views get it back. The build view recolours them by who builds them. */
const maps = mapMaterials();
const real = new Map<THREE.Mesh, THREE.Material | THREE.Material[]>();
const frames = air.root.getObjectByName('frames')!;
air.root.traverse((o) => { if (o instanceof THREE.Mesh && !frames.getObjectById(o.id)) real.set(o, o.material); });
function setMap(kind: 'none' | 'materials') {
  for (const [mesh, mat] of real) {
    const skin = mat === mats.paint || mat === mats.panel;
    if (kind === 'none') mesh.material = mat;
    else mesh.material = skin ? maps.composite : mat === mats.glass ? maps.acrylic : maps.unknown;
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
const vapour = buildVapour();
// Beside the airframe, not in it: the take-apart tree and part picking see only the aircraft.
vapour.mesh.raycast = () => {};
inner.add(vapour.mesh);
const shimmer = buildShimmer();
stage.addEffect(shimmer.pass);
const bufSize = new THREE.Vector2();
const streams: HeatStream[] = [0, 1, 2].map(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), r0: 0, r1: 0, strength: 0 }));
const jetDir = new THREE.Vector3();
/** Hot streams from the swivel nozzle: straight aft in wing-borne flight; down to the ground and
 *  out along it in hover. Lengths and spreading are illustrative. */
function heatStreams(): HeatStream[] {
  const [core, fwd, aft] = streams;
  plume.mesh.updateWorldMatrix(true, false);
  plume.mesh.getWorldPosition(core.a);
  jetDir.set(-1, 0, 0).transformDirection(plume.mesh.matrixWorld);
  const r0 = DETAIL.nozzle.exitDry;
  const hot = controls.view === 'outside' || controls.view === 'sea' ? Math.min(1, 0.3 + 0.7 * state.throttle + 0.2 * state.afterburner) : 0;
  core.r0 = r0;
  for (const s of streams) s.strength = 0;
  core.strength = hot;
  if (jetDir.y < -0.3) {
    const drop = core.a.y / -jetDir.y;
    core.b.copy(core.a).addScaledVector(jetDir, drop);
    core.r1 = r0 + 0.1 * drop + 0.3;
    // Wall jet: the stream turns and runs out along the apron, low and wide.
    for (const [g, sign] of [[fwd, 1], [aft, -1]] as const) {
      g.a.copy(core.b).setY(0.35);
      g.b.copy(g.a).add(new THREE.Vector3(5 * sign, 0, 0));
      g.r0 = core.r1 * 0.6; g.r1 = 0.9;
      g.strength = hot * Math.max(0, 1 - drop / 18) * 0.8;
    }
  } else {
    core.b.copy(core.a).addScaledVector(jetDir, 14);
    core.r1 = r0 + 1.6;
  }
  return streams;
}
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
  // High on the starboard front quarter, so the wing tanks and the saddle over the engine both read.
  fuel: { p: new THREE.Vector3(2.5, 15, 13), t: new THREE.Vector3(-8.6, 1.4, 0) },
  // Low on the starboard front quarter, looking up and aft at the open doors.
  bays: { p: new THREE.Vector3(-3.5, 0.3, 3.2), t: new THREE.Vector3(-8.3, 1.4, 0.4) },
  // High on the starboard side, so the frames show through the skin and the three sections read.
  materials: { p: new THREE.Vector3(3.6, 9.0, 12.4), t: new THREE.Vector3(-7.8, 0.2, 0) },
  // High on the starboard front quarter, wide enough for the parts spread along the line.
  build: { p: new THREE.Vector3(4, 10.5, 21), t: new THREE.Vector3(-9.4, 1.6, 0) },
  // High and ahead, a little to starboard: the three abreast, planforms and fins both read.
  variants: { p: new THREE.Vector3(18, 10, 3), t: new THREE.Vector3(-8.5, 0, -0.6) },
  // High three-quarter, with room round the jet for the parts to fly out.
  teardown: { p: new THREE.Vector3(8.5, 10.5, 17), t: new THREE.Vector3(-7.8, 1.2, 0) },
  // Set for the ship on entry (seaCamera); this is Queen Elizabeth's.
  sea: { p: new THREE.Vector3(250, 150, -250), t: new THREE.Vector3(0, 0, 0) },
  // Set for the job on entry (UPKEEP_CAMS); this is the panels one.
  upkeep: { p: new THREE.Vector3(6.5, 2.7, 14.5), t: new THREE.Vector3(-8.6, 1.3, 0) },
};
/** Upkeep cameras. Panels: low on the starboard front quarter, a little above the canopy rail, so
 *  the spine doors, the side panels and the open bays all read. Engine: high to starboard, over the trailer, looking back at the jet.
 *  Data: the outside view. */
const UPKEEP_CAMS: Record<Task, { p: THREE.Vector3; t: THREE.Vector3 }> = {
  panels: { p: new THREE.Vector3(6.5, 2.7, 14.5), t: new THREE.Vector3(-8.6, 1.3, 0) },
  engine: { p: new THREE.Vector3(11, 11, 15), t: new THREE.Vector3(-9, 0.4, 3.8) },
  data: VIEWS.outside,
};
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
/** The framings were set for a 1.6:1 open area; a taller area backs the camera off so the whole
 *  aircraft stays in frame. */
let openAspect = 1.6;
/** Re-measures the panels over the canvas; set once they exist. A view change resizes the dock. */
let reframe: (() => void) | null = null;
const fitted = (v: { p: THREE.Vector3; t: THREE.Vector3 }) =>
  v.p.clone().sub(v.t).multiplyScalar(Math.min(2.6, Math.max(1, (1.6 / openAspect) ** 0.85))).add(v.t);
/** The build view spreads the parts about 24 m along the line: back off until that width fits the
 *  open area of the canvas, which matters on a narrow phone screen and beside the sheet. */
const BUILD_HALF_WIDTH = 14.5;
/** The variants line-up is about 39 m abreast; the same rule keeps all three wingtips in frame, in the
 *  open area beside the sheet (narrower than the canvas on a desktop). */
const VARIANTS_HALF_WIDTH = 20.5;
/** Upkeep: the jet and, for the engine job, the trailer off its starboard side, about 18 m across. */
const UPKEEP_HALF_WIDTH = 9;
function framed(view: keyof typeof VIEWS): THREE.Vector3 {
  // The sea view's camera is set and fitted by seaCamera.
  if (view === 'sea') return VIEWS.sea.p.clone();
  const v = VIEWS[view], p = fitted(v);
  if (view !== 'build' && view !== 'variants' && view !== 'upkeep') return p;
  const cam = stage.camera;
  const half = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.min(cam.aspect, openAspect));
  const need = (view === 'build' ? BUILD_HALF_WIDTH : view === 'upkeep' ? UPKEEP_HALF_WIDTH : VARIANTS_HALF_WIDTH) / Math.tan(half);
  const d = p.distanceTo(v.t);
  return d >= need ? p : p.sub(v.t).multiplyScalar(need / d).add(v.t);
}
let conv = 0, convTarget = 0;
let canopy = 0, bayDoors = 0;
let camTween: { p0: THREE.Vector3; t0: THREE.Vector3; p1: THREE.Vector3; t1: THREE.Vector3; u: number } | null = null;
let controls: Controls = { mode: 'wing', power: 'idle', view: 'outside', bays: 'closed', air: 'dry', step: 'parts', fold: 'spread', ship: 'qe', man: 'sto', task: 'panels', out: 'in' };
function applyControls(c: Controls) {
  const prev = controls;
  controls = c;
  [state.throttle, state.afterburner] = POWER[c.power];
  convTarget = c.mode === 'hover' ? SEQUENCE.total : 0;
  if (c.view !== prev.view) {
    reframe?.();
    setMap('none');
    if (prev.view === 'teardown') leaveTeardown();
    if (prev.view === 'build') leaveBuild();
    if (prev.view === 'variants') leaveVariants();
    if (prev.view === 'sea') leaveSea();
    if (prev.view === 'upkeep') leaveUpkeep();
    setXray(c.view === 'engine' || c.view === 'sensors' || c.view === 'fuel');
    fuel.root.visible = c.view === 'fuel';
    if (c.view === 'teardown') enterTeardown();
    if (c.view === 'materials') setMap('materials');
    if (c.view === 'build') enterBuild();
    if (c.view === 'variants') enterVariants();
    if (c.view === 'sea') enterSea();
    if (c.view === 'upkeep') enterUpkeep();
    const v = VIEWS[c.view];
    camTween = { p0: stage.camera.position.clone(), t0: stage.controls.target.clone(), p1: framed(c.view), t1: v.t, u: reduced ? 1 : 0 };
  } else if (c.view === 'sea' && (c.ship !== prev.ship || c.man !== prev.man)) {
    // A new ship or manoeuvre: back to its start, framed by its own camera.
    setShip(c.ship);
    seaClock = null;
    ui.setSea(null, false);
    seaCamera(c.ship !== prev.ship ? 'overview' : 'chase');
  } else if (c.view === 'upkeep' && c.task !== prev.task) {
    // The engine steps come and go with the job, which resizes the dock.
    reframe?.();
    setXray(c.task === 'engine');
    upkeepCamera();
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
  air: pick('air', ['dry', 'humid'] as const, 'dry'),
  step: pick('step', STEPS, 'parts'),
  fold: pick('fold', ['spread', 'folded'] as const, 'spread'),
  ship: pick('ship', SHIPS, 'qe'),
  man: pick('man', ['sto', 'vl', 'srvl'] as const, 'sto'),
  task: pick('task', TASKS, 'panels'),
  out: pick('out', ENGINE_STEPS, 'in'),
};
if (!SHIP[controls.ship].manoeuvres.includes(controls.man)) controls.man = 'vl';
if (controls.mode === 'hover' && controls.power === 'afterburner') controls.power = 'military';
/** Vertical landing clock, s, or null when the jet is parked. */
let landing: number | null = null;
// A spot on a tower beside the pad, above the hover, so the apron is behind the jet; the camera keeps turning to follow the jet.
const LAND_CAM = new THREE.Vector3(4, 19, 40);
function startLanding() {
  if (landing !== null) { landing = Math.max(landing, LANDING_TIMES.touchdown); return; }
  ui.set({ mode: 'wing', power: 'military', view: 'outside', bays: 'closed', air: controls.air });
  landing = 0;
  stage.controls.maxDistance = 200;
  const p = landingPose(0);
  camTween = { p0: stage.camera.position.clone(), t0: stage.controls.target.clone(), p1: LAND_CAM.clone(), t1: PIVOT.clone().add(new THREE.Vector3(p.x, p.y, 0)), u: reduced ? 1 : 0 };
}
// Take apart: the jet as a tree of parts that break apart level by level. The jet is put in its
// parked, wing-borne pose first, with everything shut, and nothing spins while it is apart.
const parts = buildPartTree(air, power);
const explode = createExplode(parts);
const teardown = mountTeardown({
  canvas, camera: stage.camera, scene: stage.scene, explode,
  frame(box) {
    if (box.isEmpty()) return;
    const s = box.getBoundingSphere(new THREE.Sphere());
    const cam = stage.camera;
    const half = Math.min(cam.fov / 2, Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.min(1, openAspect)) * (180 / Math.PI)) * (Math.PI / 180);
    const dir = cam.position.clone().sub(stage.controls.target).normalize();
    const dist = Math.min(stage.controls.maxDistance, Math.max(s.radius / Math.sin(half) * 1.1, 0.4));
    // Centre the part in the space right of the take-apart panel, not under it.
    const panel = document.querySelector('.teardown')?.getBoundingClientRect();
    const left = wide.matches && panel ? panel.right : 0;
    const perPx = (2 * dist * Math.tan((cam.fov * Math.PI) / 360)) / innerHeight;
    const side = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).multiplyScalar(-(left / 2) * perPx);
    const t1 = s.center.clone().add(side);
    camTween = { p0: cam.position.clone(), t0: stage.controls.target.clone(), p1: t1.clone().addScaledVector(dir, dist), t1, u: reduced ? 1 : 0 };
  },
});
/** Parked, wing-borne and shut, for the take-apart and build views. */
function park() {
  conv = convTarget = 0;
  const pose = conversionPose(0);
  air.setConversion(pose.doors);
  air.setNozzle(pose.nozzle);
  state.liftFan = pose.liftFan;
  canopy = bayDoors = exit = 0;
  air.setCanopy(0);
  air.setBays(0);
  air.setExit(0);
  plume.mesh.visible = false;
  vapour.mesh.visible = false;
  craft.updateMatrixWorld(true);
}
function enterTeardown() {
  park();
  explode.enter();
  teardown.show(true);
}
function leaveTeardown() {
  explode.exit();
  teardown.show(false);
  convTarget = controls.mode === 'hover' ? SEQUENCE.total : 0;
}
// Build: the parts that come to the final assembly line, and the order they join. The skin is cut
// into its four sections; every other part moves with the section or kit it belongs to.
const body = air.root.getObjectByName('fuselage') as THREE.Mesh;
const skins = new THREE.Group();
skins.visible = false;
const split = splitFuselage(body.geometry);
const buildList: BuildPart[] = buildParts(air, power);
for (const k of Object.keys(split) as Assembly[]) {
  const m = new THREE.Mesh(split[k], mats.paint);
  m.name = `section-${k}`;
  m.castShadow = m.receiveShadow = true;
  m.raycast = () => {};
  skins.add(m);
  buildList.push({ object: m, kit: k, side: 1 });
}
inner.add(skins);
const home = new Map(buildList.map((p) => [p.object, p.object.position.clone()]));
/** Who builds each kit's skin: the sections by their makers, the wings shared, the tails by BAE. */
const KIT_MAKER: Partial<Record<Kit, Maker>> = { ...ASSEMBLY_MAKER, wings: 'shared', tails: 'bae' };
const buildSkins = new Map<THREE.Mesh, { real: THREE.Material | THREE.Material[]; maker: Maker }>();
for (const p of buildList) {
  const maker = KIT_MAKER[p.kit];
  if (maker) p.object.traverse((o) => {
    if (o instanceof THREE.Mesh && (o.material === mats.paint || o.material === mats.panel)) buildSkins.set(o, { real: o.material, maker });
  });
}
let coloured = false;
function colourBuild(on: boolean) {
  if (on === coloured) return;
  coloured = on;
  for (const [mesh, m] of buildSkins) mesh.material = on ? maps.makers[m.maker] : m.real;
}
// A label for each kit, pinned above it (below it for the parts waiting under the jet). The four
// sections sit close together, so they carry only their names; the colour key in the readout says
// who builds each.
const labelLayer = document.createElement('div');
labelLayer.className = 'build-labels';
labelLayer.hidden = true;
document.body.append(labelLayer);
const labels = (Object.keys(KIT_LABEL) as Kit[]).map((kit) => {
  const box = new THREE.Box3();
  inner.updateMatrixWorld(true);
  const toInner = inner.matrixWorld.clone().invert();
  for (const p of buildList) if (p.kit === kit && p.side > 0) box.union(new THREE.Box3().setFromObject(p.object).applyMatrix4(toInner));
  const below = kitOffset(kit, 0).y < 0;
  const anchor = new THREE.Vector3((box.min.x + box.max.x) / 2, below ? box.min.y - 0.1 : box.max.y + 0.15, (box.min.z + box.max.z) / 2);
  const el = document.createElement('div');
  el.className = 'build-label';
  const maker = KIT_MAKER[kit];
  if (maker) el.style.setProperty('--key', css(maker));
  el.innerHTML = `<span class="title"></span><span class="who"></span>`;
  el.querySelector('.title')!.textContent = KIT_LABEL[kit].title;
  if (!(kit in ASSEMBLY_MAKER)) el.querySelector('.who')!.textContent = KIT_LABEL[kit].who;
  if (below) el.classList.add('below');
  labelLayer.append(el);
  return { kit, anchor, below, el };
});
const BUILD_STEP_S = 2.4;
let buildT = 0, playing = false, dwell = 0;
const lp = new THREE.Vector3();
function applyBuild(t: number) {
  for (const p of buildList) p.object.position.copy(home.get(p.object)!).add(kitOffset(p.kit, t, p.side));
  craft.position.y = PIVOT.y + jigLift(t);
  colourBuild(t < STEPS.length - 1.5);
  craft.updateMatrixWorld(true);
  const rect = canvas.getBoundingClientRect();
  for (const l of labels) {
    const a = 1 - progress(l.kit, t);
    l.el.hidden = a < 0.02;
    if (l.el.hidden) continue;
    lp.copy(l.anchor).add(kitOffset(l.kit, t, 1));
    inner.localToWorld(lp).project(stage.camera);
    const x = rect.left + ((lp.x + 1) / 2) * rect.width, y = rect.top + ((1 - lp.y) / 2) * rect.height;
    l.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, ${l.below ? '0' : '-100%'})`;
    l.el.style.opacity = String(Math.min(1, a * 2));
  }
}
function enterBuild() {
  park();
  stage.controls.maxDistance = 120;
  body.visible = false;
  skins.visible = true;
  labelLayer.hidden = false;
  buildT = STEPS.indexOf(controls.step);
  applyBuild(buildT);
}
function leaveBuild() {
  stage.controls.maxDistance = 60;
  for (const p of buildList) p.object.position.copy(home.get(p.object)!);
  craft.position.y = PIVOT.y;
  colourBuild(false);
  body.visible = true;
  skins.visible = false;
  labelLayer.hidden = true;
  playing = false;
  ui.setPlaying(false);
  convTarget = controls.mode === 'hover' ? SEQUENCE.total : 0;
}
function stepBuild(dt: number) {
  const target = STEPS.indexOf(controls.step);
  if (buildT !== target) {
    // Back is quicker than forward: undoing a step is not the show.
    buildT = reduced ? target : target > buildT ? Math.min(target, buildT + dt / BUILD_STEP_S) : Math.max(target, buildT - (3 * dt) / BUILD_STEP_S);
  } else if (playing && (dwell += dt) > 1.2) {
    dwell = 0;
    if (target < STEPS.length - 1) ui.set({ step: STEPS[target + 1] });
    else { playing = false; ui.setPlaying(false); }
  }
  applyBuild(buildT);
}
function playBuild() {
  playing = !playing;
  if (playing && controls.step === 'done') { ui.set({ step: 'parts' }); buildT = 0; }
  dwell = 0.6;
  ui.setPlaying(playing);
}
// Variants: the F-35A, B and C abreast, noses level, on the same apron. Built the first time the view
// opens. Each jet has its own skin material, because the panel map is in aircraft coordinates and the
// A and C have their own maps (variantPanels).
const lineup = new THREE.Group();
lineup.name = 'variants';
lineup.visible = false;
stage.scene.add(lineup);
/** Abreast with a 2 m gap between wingtips, the B where the main jet stands. Seen from ahead, starboard
 *  is on the left, so the A goes to starboard and the three read A, B, C left to right. */
const LINEUP_GAP = 2;
const halfSpan = (v: Variant) => variantShape(v).wing.span / 2;
const LINEUP_Z: Record<Variant, number> = {
  A: halfSpan('A') + halfSpan('B') + LINEUP_GAP, B: 0, C: -(halfSpan('B') + halfSpan('C') + LINEUP_GAP),
};
let lineupJets: Airframe[] = [];
const variantLayer = document.createElement('div');
variantLayer.className = 'build-labels';
variantLayer.hidden = true;
document.body.append(variantLayer);
let variantLabels: { el: HTMLElement; anchor: THREE.Vector3 }[] = [];
function buildLineup() {
  lineupJets = VARIANTS.map((v) => {
    const z = LINEUP_Z[v], origin: [number, number, number] = [0, 0, z];
    const vm = {
      ...mats,
      paint: skinMaterial({ color: 0x4b4a47, panels: v === 'B' ? true : variantPanels(v), key: `variant-${v}`, origin }),
      panel: skinMaterial({ color: 0x4b4a47, panels: false, origin }),
    };
    const a = buildAirframe(vm, v);
    a.root.position.z = z;
    a.root.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = true; o.receiveShadow = true; o.raycast = () => {}; } });
    lineup.add(a.root);
    return a;
  });
  lineup.updateMatrixWorld(true);
  variantLabels = lineupJets.map((a) => {
    const box = new THREE.Box3().setFromObject(a.root);
    const el = document.createElement('div');
    el.className = 'build-label variant';
    el.innerHTML = '<span class="title"></span><span class="who"></span>';
    el.querySelector('.title')!.textContent = `F-35${a.variant}`;
    el.querySelector('.who')!.textContent = ROLE[a.variant];
    variantLayer.append(el);
    return { el, anchor: new THREE.Vector3(box.max.x - 1.2, box.max.y * 0.55, (box.min.z + box.max.z) / 2) };
  });
}
let foldT = 0;
const shadowBox = { l: 0, r: 0, t: 0, b: 0 };
function enterVariants() {
  park();
  if (!lineupJets.length) buildLineup();
  craft.visible = false;
  lineup.visible = true;
  variantLayer.hidden = false;
  stage.controls.maxDistance = 120;
  // Widen the sun's shadow box to the line-up for as long as it shows.
  const sc = stage.sun.shadow.camera;
  Object.assign(shadowBox, { l: sc.left, r: sc.right, t: sc.top, b: sc.bottom });
  sc.left = sc.bottom = -22; sc.right = sc.top = 22;
  sc.updateProjectionMatrix();
  stage.shadowAt(new THREE.Vector3(-7.8, 0, (LINEUP_Z.A + LINEUP_Z.C) / 2));
  foldT = controls.fold === 'folded' ? 1 : 0;
  lineupJets.forEach((a) => a.setFold(foldT));
}
function leaveVariants() {
  craft.visible = true;
  lineup.visible = false;
  variantLayer.hidden = true;
  stage.controls.maxDistance = 60;
  const sc = stage.sun.shadow.camera;
  sc.left = shadowBox.l; sc.right = shadowBox.r; sc.top = shadowBox.t; sc.bottom = shadowBox.b;
  sc.updateProjectionMatrix();
  stage.shadowAt(craft.position);
  convTarget = controls.mode === 'hover' ? SEQUENCE.total : 0;
}
function stepVariants(dt: number) {
  const want = controls.fold === 'folded' ? 1 : 0;
  if (foldT !== want) {
    // The fold takes a few seconds on deck; drawn at 3 s (illustrative).
    foldT = reduced ? want : want > foldT ? Math.min(1, foldT + dt / 3) : Math.max(0, foldT - dt / 3);
    const k = foldT * foldT * (3 - 2 * foldT);
    lineupJets.forEach((a) => a.setFold(k));
  }
  const rect = canvas.getBoundingClientRect();
  for (const l of variantLabels) {
    lp.copy(l.anchor).project(stage.camera);
    // Kept on screen: on a phone the outer jets' noses sit near the edges.
    const half = l.el.offsetWidth / 2 + 4;
    const x = Math.min(innerWidth - half, Math.max(half, rect.left + ((lp.x + 1) / 2) * rect.width)), y = rect.top + ((1 - lp.y) / 2) * rect.height;
    l.el.hidden = lp.z > 1;
    l.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
  }
}
// At sea: the jet on HMS Queen Elizabeth or USS America, flying a short take-off, a vertical landing
// on deck or a rolling vertical landing. The apron gives way to open water; the ships are built the
// first time the view opens. The flight deck is at y = 0, where the apron was, with its bow at
// BOW_X, so the jet's poses (src/model/sea.ts) map straight across: x = BOW_X − u.
const BOW_X = 130;
const seaGroup = new THREE.Group();
seaGroup.name = 'at-sea';
seaGroup.visible = false;
stage.scene.add(seaGroup);
const water = buildSea();
seaGroup.add(water.mesh);
const ships = new Map<Ship, ShipModel>();
const apron = stage.scene.children.find((o) => o instanceof THREE.Mesh && o.geometry instanceof THREE.PlaneGeometry)!;
let seaClock: number | null = null;
let fogSaved: [number, number] = [0, 0];
function setShip(k: Ship) {
  for (const sk of SHIPS) {
    if (sk === k && !ships.has(sk)) {
      const m = buildShip(sk);
      m.root.position.x = BOW_X;
      seaGroup.add(m.root);
      ships.set(sk, m);
    }
    const m = ships.get(sk);
    if (m) m.root.visible = sk === k;
  }
  water.mesh.position.y = -SHIP[k].freeboard;
}
/** Deck coordinates to world. */
const deckPoint = (u: number, y: number, z: number) => new THREE.Vector3(BOW_X - u, y, z);
/** Cameras at sea. The overview frames the whole ship from high on the port bow; each manoeuvre's
 *  chase camera stands where the jet passes close by, away from the sun's glare off the water, and
 *  turns to follow it. */
function seaCamera(kind: 'overview' | 'chase') {
  const sp = SHIP[controls.ship];
  let p: THREE.Vector3, t: THREE.Vector3;
  if (kind === 'overview') {
    t = deckPoint(sp.length * 0.48, 0, 0);
    p = t.clone().add(new THREE.Vector3(sp.length * 0.62, sp.length * 0.42, -sp.length * 0.82));
    // On a tall, narrow screen back off until the whole length fits across.
    const cam = stage.camera, half = Math.atan(Math.tan((cam.fov * Math.PI) / 360) * Math.min(cam.aspect, openAspect));
    const need = (sp.length * 0.62) / Math.tan(half), d = p.distanceTo(t);
    if (d < need) p.sub(t).multiplyScalar(need / d).add(t);
  } else {
    const pose = seaPose(controls.ship, controls.man, 0);
    t = deckPoint(pose.u, PIVOT.y + pose.y, pose.z);
    if (controls.man === 'sto') p = deckPoint(-55, 24, sp.runwayZ - 55);
    // Over the starboard quarter, behind the islands, with the sun behind: the jet comes alongside
    // on the far side and crosses the deck toward the camera.
    else if (controls.man === 'vl') p = deckPoint(sp.spot.u + 70, 42, sp.width / 2 + 40);
    // Off the port quarter, by the stern, looking aft up the slope: the jet comes down toward the
    // camera, crosses the stern below it and rolls away up the deck.
    else p = deckPoint(sp.length + 10, 32, sp.runwayZ - 55);
    const k = Math.min(2.2, Math.max(1, (1.6 / openAspect) ** 0.85));
    p.sub(t).multiplyScalar(k).add(t);
  }
  camTween = { p0: stage.camera.position.clone(), t0: stage.controls.target.clone(), p1: p, t1: t, u: reduced ? 1 : 0 };
  VIEWS.sea.p.copy(p);
  VIEWS.sea.t.copy(t);
}
function enterSea() {
  park();
  setShip(controls.ship);
  seaGroup.visible = true;
  apron.visible = false;
  stage.controls.maxDistance = 900;
  const fog = stage.scene.fog as THREE.Fog;
  fogSaved = [fog.near, fog.far];
  fog.near = 900; fog.far = 3400;
  seaClock = null;
  applySea(seaPose(controls.ship, controls.man, 0), false);
  seaCamera('overview');
}
function leaveSea() {
  seaGroup.visible = false;
  apron.visible = true;
  stage.controls.maxDistance = 60;
  const fog = stage.scene.fog as THREE.Fog;
  [fog.near, fog.far] = fogSaved;
  seaClock = null;
  ui.setSea(null, false);
  craft.position.copy(PIVOT);
  craft.rotation.set(0, 0, 0);
  stage.shadowAt(craft.position);
  park();
  convTarget = controls.mode === 'hover' ? SEQUENCE.total : 0;
}
/** Puts the jet in a pose at sea. Before the run starts the engine idles. */
function applySea(p: SeaPose, flying: boolean) {
  craft.position.copy(deckPoint(p.u, PIVOT.y + p.y, p.z));
  craft.rotation.set(0, 0, p.pitch);
  air.setConversion(p.conv.doors);
  air.setNozzle(p.conv.nozzle);
  state.liftFan = p.conv.liftFan;
  state.throttle = flying ? p.throttle : POWER.idle[0];
  state.afterburner = 0;
  // The general step below leaves the conversion alone when it is not running.
  conv = convTarget = p.conv.doors * SEQUENCE.total;
  stage.shadowAt(craft.position);
}
function flySea() {
  seaClock = 0;
  ui.setSea(seaPose(controls.ship, controls.man, 0).phase, false);
  seaCamera('chase');
}
function stepSea(dt: number) {
  water.update(dt);
  if (seaClock === null) { applySea(seaPose(controls.ship, controls.man, 0), false); return; }
  const end = seaTimes(controls.ship, controls.man).end;
  seaClock = Math.min(end, seaClock + dt);
  const p = seaPose(controls.ship, controls.man, seaClock);
  applySea(p, true);
  if (!camTween) stage.controls.target.copy(craft.position);
  else camTween.t1.copy(craft.position);
  ui.setSea(p.phase, seaClock >= end);
}
// Keeping it flying: the jet parked for the ground crew. Panels opens the doors and outlines the
// access panels; Engine out shows the F135 by its modules, then on its trailer, then split; Data is
// the readout's (src/view/upkeep.ts draws; the claims are in group 'upkeep').
const upkeep = buildUpkeep(stage.scene, air.root, power.root.getObjectByName('f135')!);
let liftDoors = 0;
function upkeepCamera() {
  const c = UPKEEP_CAMS[controls.task];
  VIEWS.upkeep.p.copy(c.p);
  VIEWS.upkeep.t.copy(c.t);
  camTween = { p0: stage.camera.position.clone(), t0: stage.controls.target.clone(), p1: framed('upkeep'), t1: c.t.clone(), u: reduced ? 1 : 0 };
}
function enterUpkeep() {
  park();
  liftDoors = 0;
  // Room to back off on a narrow phone, where the jet and the trailer need about 70 m.
  stage.controls.maxDistance = 120;
  upkeep.show(true);
  setXray(controls.task === 'engine');
  const c = UPKEEP_CAMS[controls.task];
  VIEWS.upkeep.p.copy(c.p);
  VIEWS.upkeep.t.copy(c.t);
}
function leaveUpkeep() {
  upkeep.show(false);
  stage.controls.maxDistance = 60;
  park();
  convTarget = controls.mode === 'hover' ? SEQUENCE.total : 0;
}
/** The crew's doors: open for the panels job, shut for the others. Wing-borne nozzle throughout. */
function stepUpkeep(dt: number) {
  const open = controls.task === 'panels' ? 1 : 0;
  const ease = (v: number, rate: number) => (reduced ? open : open > v ? Math.min(1, v + dt / rate) : Math.max(0, v - dt / rate));
  canopy = ease(canopy, 2);
  bayDoors = ease(bayDoors, 1.5);
  liftDoors = ease(liftDoors, 1.2);
  air.setCanopy(canopy * canopy * (3 - 2 * canopy));
  air.setBays(bayDoors);
  air.setConversion(liftDoors * liftDoors * (3 - 2 * liftDoors));
  air.setNozzle(conversionPose(0).nozzle);
  upkeep.update(dt, controls.task, controls.out, stage.camera, canvas, reduced);
}
const ui = buildUi(controls, applyControls, startLanding, playBuild, flySea);
const notes = mountNotes({ canvas, camera: stage.camera, scene: stage.scene, root: craft, onEngine: () => ui.set({ view: 'engine' }), marks: () => ['outside', 'cockpit', 'engine'].includes(controls.view) });
applyControls(controls);
conv = convTarget - 1e-6; // a linked hover starts converted
// The build view was once the Makers view: old links still open it.
if (q.get('view') === 'makers') q.set('view', 'build');
const startView = pick('view', ['outside', 'engine', 'cockpit', 'sensors', 'fuel', 'materials', 'build', 'variants', 'sea', 'upkeep', 'teardown'] as const, 'outside');

// On wide screens the spec sheet sits on the right; frame the aircraft in the space left of it.
const sheetEl = document.getElementById('sheet')!;
const wide = matchMedia('(min-width: 761px)');
// On phones the dock runs along the bottom; frame the aircraft in the space above it.
const dockEl = document.querySelector<HTMLElement>('.dock')!;
const viewsEl = document.querySelector<HTMLElement>('.views')!;
const frame = () => {
  const right = wide.matches ? innerWidth - sheetEl.getBoundingClientRect().left : 0;
  // On wide screens a short dock only covers the lower left, so lift the jet by part of its height;
  // a tall one (the variants table) takes the left side, so frame the jet beside it.
  const d = dockEl.getBoundingClientRect();
  const tall = wide.matches && d.height > innerHeight * 0.5;
  const left = tall ? d.right : 0;
  const bottom = wide.matches ? (tall ? 0 : (innerHeight - d.top) * 0.5) : innerHeight - d.top;
  // The view strip runs along the top.
  const top = viewsEl.getBoundingClientRect().bottom;
  stage.setInset(right, bottom, left, top);
  openAspect = (innerWidth - right - left) / (innerHeight - top - (wide.matches ? 0 : bottom));
};
reframe = frame;
addEventListener('resize', frame);
frame();
stage.camera.position.copy(fitted(VIEWS.outside));
if (startView !== 'outside') {
  ui.set({ view: startView });
  camTween = null;
  stage.camera.position.copy(framed(startView));
  stage.controls.target.copy(VIEWS[startView].t);
  if (startView === 'sea') { camTween = null; stage.camera.position.copy(VIEWS.sea.p); stage.controls.target.copy(VIEWS.sea.t); }
  if (startView === 'cockpit') canopy = 1;
  if (startView === 'upkeep') { stage.camera.position.copy(framed('upkeep')); stage.controls.target.copy(VIEWS.upkeep.t); }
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
    stage, air, power, state, vapour, fuel, setXray, setMap, applyBuild, ui, lineup, get lineupJets() { return lineupJets; }, seaGroup, flySea, upkeep, get seaClock() { return seaClock; }, startLanding, shimmer, heatStreams, notes, parts, explode, teardown,
    /** Jump the landing clock, s (dev checks). */
    landAt(t: number) { landing = t; tick(0); stage.render(); },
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

function stepCamera(dt: number) {
  if (!camTween) return;
  camTween.u = Math.min(1, camTween.u + dt / 1.2);
  const k = 1 - (1 - camTween.u) ** 3;
  stage.camera.position.lerpVectors(camTween.p0, camTween.p1, k);
  stage.controls.target.lerpVectors(camTween.t0, camTween.t1, k);
  if (camTween.u >= 1) camTween = null;
}
function tick(dt: number) {
  if (landing !== null) {
    landing += dt;
    const p = landingPose(landing);
    craft.position.set(PIVOT.x + p.x, PIVOT.y + p.y, 0);
    craft.rotation.z = p.pitch;
    conv = convTarget = p.conv;
    const pose = conversionPose(conv);
    air.setConversion(pose.doors);
    air.setNozzle(pose.nozzle);
    state.liftFan = pose.liftFan;
    state.throttle = p.throttle;
    state.afterburner = 0;
    stage.shadowAt(craft.position);
    if (!camTween) stage.controls.target.copy(craft.position);
    else camTween.t1.copy(craft.position);
    ui.setLanding(p.phase);
    if (landing >= LANDING_TIMES.end) {
      landing = null;
      ui.setLanding(null);
      stage.controls.maxDistance = 60;
      // On the pad in STOVL mode, at idle: what the dock now shows.
      ui.set({ mode: 'hover', power: 'idle' });
    }
  }
  if (controls.view === 'build') {
    // On the line: parked and still while the parts come together.
    stepCamera(dt);
    stepBuild(dt);
    stage.renderer.getDrawingBufferSize(bufSize);
    shimmer.update(dt, stage.camera, bufSize, heatStreams());
    return;
  }
  if (controls.view === 'variants') {
    // The line-up: parked and still; only the C's wings move.
    stepCamera(dt);
    stepVariants(dt);
    stage.renderer.getDrawingBufferSize(bufSize);
    shimmer.update(dt, stage.camera, bufSize, heatStreams());
    return;
  }
  if (controls.view === 'upkeep') {
    // Parked for the crew: only the doors and the engine move.
    stepCamera(dt);
    stepUpkeep(dt);
    stage.renderer.getDrawingBufferSize(bufSize);
    shimmer.update(dt, stage.camera, bufSize, heatStreams());
    return;
  }
  if (explode.active) {
    // Taken apart: everything stays parked and still while the parts move.
    stepCamera(dt);
    teardown.update(explode.update(dt, reduced));
    stage.renderer.getDrawingBufferSize(bufSize);
    shimmer.update(dt, stage.camera, bufSize, heatStreams());
    return;
  }
  if (controls.view === 'sea') stepSea(dt);
  // Conversion clock runs forward to hover and backward to wing-borne flight.
  if (conv !== convTarget) {
    conv = convTarget > conv ? Math.min(convTarget, conv + dt) : Math.max(convTarget, conv - dt);
    const pose = conversionPose(conv);
    air.setConversion(pose.doors);
    air.setNozzle(pose.nozzle);
    state.liftFan = pose.liftFan;
    ui.setConverting(conv !== convTarget || (conv > 0 && conv < SEQUENCE.total));
  }
  stepCamera(dt);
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
  // Vapour only shows from outside: the ghosted views and the maps are diagrams.
  vapour.update(dt, { humid: controls.air === 'humid' && controls.view === 'outside' ? 1 : 0, fan: state.liftFan });
  stage.renderer.getDrawingBufferSize(bufSize);
  shimmer.update(dt, stage.camera, bufSize, heatStreams());
}
// Compile the scene's shaders in parallel before the first frame (KHR_parallel_shader_compile where the
// browser has it), instead of one by one inside the first render, which froze the page for seconds.
const start = () => stage.renderer.setAnimationLoop(() => {
  tick(Math.min(clock.getDelta(), 0.05));
  stage.render();
});
const unboot = () => { const b = document.getElementById('boot'); if (!b) return; b.classList.add('gone'); setTimeout(() => b.remove(), 600); };
stage.renderer.compileAsync(stage.scene, stage.camera).then(start, start).finally(() => requestAnimationFrame(() => requestAnimationFrame(unboot)));
