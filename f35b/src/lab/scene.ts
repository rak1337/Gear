// The lab's 3D engine: built from a hardware layout, cut open along its length, with the gas path
// on the cut face coloured by total temperature. Rendering only; it never runs the cycle.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LOW_END, adaptiveQuality } from '../view/quality';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { bladeGeometry, type Stage } from '../model/engine';
import type { Layout, Row } from './hardware';
import type { StationId } from './cycle';

export interface PartInfo { id: string; label: string }

export interface LabScene {
  canvas: HTMLCanvasElement;
  /** Replaces the engine. Keeps the camera unless `frame` is set. */
  setLayout(l: Layout, frame?: boolean): void;
  /** 0 assembled, 1 fully apart. */
  setExplode(v: number): void;
  setSection(on: boolean): void;
  setSpin(on: boolean): void;
  select(id: string | null): void;
  /** Part under a canvas point, in CSS pixels. */
  pick(x: number, y: number): PartInfo | null;
  /** Screen position of each station marker, in CSS pixels, or null when behind the camera. */
  stationScreen(): { id: StationId; x: number; y: number }[];
  setInset(left: number, right: number, bottom: number): void;
  resize(): void;
  tick(dt: number): void;
}

/** Temperature colour ramp: cool slate through amber to near-white, by total temperature. */
export function heat(T: number): THREE.Color {
  const stops: [number, number][] = [[250, 0x5d7a91], [500, 0x7f9a8c], [800, 0xc7a14a], [1200, 0xd9702a], [1700, 0xd8401e], [2200, 0xfff1d6]];
  if (T <= stops[0][0]) return new THREE.Color(stops[0][1]);
  for (let i = 1; i < stops.length; i++) {
    if (T <= stops[i][0]) {
      const t = (T - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]);
      return new THREE.Color(stops[i - 1][1]).lerp(new THREE.Color(stops[i][1]), t);
    }
  }
  return new THREE.Color(stops[stops.length - 1][1]);
}

const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);

function materials(cut: THREE.Plane[]) {
  const side = THREE.DoubleSide;
  const std = (color: number, metalness: number, roughness: number, clip = false) =>
    new THREE.MeshStandardMaterial({ color, metalness, roughness, side, clippingPlanes: clip ? cut : [], clipShadows: true });
  return {
    titanium: std(0xb3b0aa, 1, 0.32),
    steel: std(0xa19d96, 1, 0.36),
    nickel: std(0x847b72, 0.95, 0.42),
    coating: std(0xcfc6b4, 0.15, 0.6),
    casing: std(0x8f8a82, 0.85, 0.46, true),
    inner: std(0x5d5852, 0.75, 0.5, true),
    liner: std(0x6d645b, 0.85, 0.45, true),
    drum: std(0x7a766f, 0.9, 0.42, true),
  };
}
type Mats = ReturnType<typeof materials>;

/** A copy that follows the cut. Material.clone copies the list of planes, and emptying the list is what closes the cut. */
export function cloneCut(base: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  const m = base.clone();
  m.clippingPlanes = base.clippingPlanes;
  return m;
}

/** A lathe about the engine axis: profile as (offset aft of the face, radius). Aft is −x. */
function lathe(profile: [number, number][], m: THREE.Material, segs = 96): THREE.Mesh {
  const g = new THREE.LatheGeometry(profile.map(([a, r]) => new THREE.Vector2(Math.max(r, 1e-4), a)), segs);
  g.rotateZ(Math.PI / 2);
  return new THREE.Mesh(g, m);
}

function rowMesh(r: Row, m: THREE.Material, stator: boolean): THREE.InstancedMesh {
  const s: Stage = { kind: r.kind, x: r.x, hub: r.hub, tip: r.tip, chord: r.chord, blades: r.blades, stagger: r.kind === 'hpt' || r.kind === 'lpt' ? -0.85 : 0.65 };
  const n = Math.max(6, stator ? Math.round(r.blades * 0.8) : r.blades);
  const im = new THREE.InstancedMesh(bladeGeometry(s, stator), m, n);
  const q = new THREE.Quaternion(), qa = new THREE.Quaternion(), qs = new THREE.Quaternion();
  const mid = (r.hub + r.tip) / 2, mtx = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  const turbine = r.kind === 'hpt' || r.kind === 'lpt';
  // Compressor stators sit behind their rotor; turbine nozzle vanes sit in front.
  const dx = stator ? (turbine ? 1 : -1) * r.chord * 1.15 : 0;
  for (let i = 0; i < n; i++) {
    const th = (i / n) * Math.PI * 2;
    qa.setFromAxisAngle(X, th);
    qs.setFromAxisAngle(Y, stator ? -s.stagger * 0.6 : s.stagger);
    q.copy(qa).multiply(qs);
    im.setMatrixAt(i, mtx.compose(new THREE.Vector3(dx, mid * Math.cos(th), mid * Math.sin(th)), q, one));
  }
  im.castShadow = true;
  return im;
}

/** The gas path on the cut face: a strip from hub to casing along the engine, both halves. */
function gasPath(samples: { x: number; r0: number; r1: number; T: number }[], opacity: number): THREE.Mesh {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  for (const sign of [1, -1]) {
    const base = pos.length / 3;
    for (const s of samples) {
      const c = heat(s.T);
      pos.push(-s.x, sign * s.r0, 0.002, -s.x, sign * s.r1, 0.002);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    for (let i = 0; i < samples.length - 1; i++) {
      const a = base + 2 * i;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, transparent: true, opacity, depthWrite: false });
  return new THREE.Mesh(g, m);
}

interface Built {
  root: THREE.Group;
  /** Component groups, in order front to back, moved apart by the explode control. */
  parts: { g: THREE.Group; order: number }[];
  rotors: { m: THREE.Object3D; spool: 'lp' | 'hp' }[];
  pickables: THREE.Object3D[];
  hot: { m: THREE.MeshStandardMaterial; T: number }[];
  stations: { id: StationId; x: number; r: number; order: number }[];
}

function build(l: Layout, mats: Mats): Built {
  const root = new THREE.Group();
  const parts: Built['parts'] = [], rotors: Built['rotors'] = [], pickables: THREE.Object3D[] = [], hot: Built['hot'] = [];
  const tag = (o: THREE.Object3D, id: string, label: string) => { o.userData.part = { id, label }; pickables.push(o); return o; };
  const group = (order: number) => {
    const have = parts.find((p) => p.order === order);
    if (have) return have.g;
    const g = new THREE.Group(); root.add(g); parts.push({ g, order }); return g;
  };
  const ref = l.ref;
  const gap = 0.012 * ref;
  const rows = l.rows;
  const ofKind = (k: Row['kind']) => rows.filter((r) => r.kind === k);
  const orderOf = { fan: 1, hpc: 2, burner: 3, hpt: 4, lpt: 5, mixer: 6, afterburner: 7, nozzle: 8 } as const;
  const hotMat = (base: THREE.MeshStandardMaterial, T: number) => {
    const m = cloneCut(base);
    m.emissive = new THREE.Color(0xff5a14);
    m.emissiveIntensity = Math.max(0, (T - 950) / 1250) ** 2 * 1.4;
    hot.push({ m, T });
    return m;
  };

  // Rotors, stators and drums.
  for (const r of rows) {
    const g = group(orderOf[r.kind]);
    const turbine = r.kind === 'hpt' || r.kind === 'lpt';
    const bladeMat = r.kind === 'fan' ? mats.titanium : turbine ? hotMat(mats.nickel, r.Tt) : mats.steel;
    const rotor = rowMesh(r, bladeMat, false);
    rotor.position.x = -r.x;
    tag(rotor, r.id, r.label);
    g.add(rotor);
    rotors.push({ m: rotor, spool: r.spool });
    const vaneMat = turbine ? hotMat(mats.coating, r.Tt) : r.kind === 'fan' ? mats.titanium : mats.steel;
    const stator = rowMesh(r, vaneMat, true);
    stator.position.x = -r.x;
    tag(stator, r.id, r.label);
    g.add(stator);
    // Disk: a drum just under the blades.
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(r.hub, r.hub, r.chord * 1.4, 64, 1, true), turbine ? hotMat(mats.nickel, r.Tt * 0.8) : mats.drum);
    drum.geometry.rotateZ(Math.PI / 2);
    drum.position.x = -r.x;
    g.add(drum);
    const web = new THREE.Mesh(new THREE.RingGeometry(r.hub * 0.25, r.hub, 64), mats.drum);
    web.rotation.y = Math.PI / 2;
    web.position.x = -r.x;
    g.add(web);
  }

  // Spinner.
  const f0 = rows[0];
  if (f0) {
    const g = group(l.hasFan ? 1 : 2);
    const len = f0.hub * 1.6;
    const prof: [number, number][] = [];
    for (let k = 0; k <= 16; k++) { const t = k / 16; prof.push([f0.x - f0.chord * 0.6 - len * (1 - t), f0.hub * Math.sin((t * Math.PI) / 2) ** 0.8]); }
    const sp = lathe(prof, mats.titanium, 48);
    tag(sp, 'spinner', 'Spinner');
    g.add(sp);
  }

  // Casings. Fan case and bypass duct; the core casing follows the blade tips.
  const fans = ofKind('fan');
  const ducts = Object.fromEntries(l.ducts.map((d) => [d.id, d]));
  const burner = ducts.burner, mixer = ducts.mixer, ab = ducts.afterburner;
  if (fans.length) {
    const g = group(1);
    const R = Math.max(l.bypassOuter, ref + gap);
    const x0 = fans[0].x - fans[0].chord * 1.2, x1 = fans[fans.length - 1].x + fans[fans.length - 1].chord * 1.8;
    const lip = 0.05 * ref;
    const fc = lathe([[x0 - lip, R + 0.035 * ref], [x0, R + gap], [x1, R + gap]], mats.casing);
    tag(fc, 'fanCase', 'Fan case');
    g.add(fc);
    if (l.bypassOuter > 0) {
      const bd = lathe([[x1, R + gap], [mixer.x0, l.bypassOuter + gap], [mixer.x1, ab.r0[1] + gap]], mats.casing);
      tag(bd, 'bypass', 'Bypass duct');
      group(6).add(bd);
    }
  }
  {
    // Core casing: splitter, compressor tips, burner, turbine tips.
    const prof: [number, number][] = [];
    const core = rows.filter((r) => r.kind !== 'fan');
    const fl = fans[fans.length - 1];
    if (fl) prof.push([fl.x + fl.chord * 1.6, l.coreOuter], [core[0].x - core[0].chord * 1.6, core[0].tip + gap]);
    for (const r of core.filter((w) => w.kind === 'hpc')) prof.push([r.x - r.chord, r.tip + gap], [r.x + r.chord * 1.6, r.tip + gap]);
    if (!fl && core[0]) prof.unshift([core[0].x - core[0].chord * 2, core[0].tip + gap * 3]);
    prof.push([burner.x0 + 0.05 * ref, burner.r0[1] + gap * 4], [burner.x1, burner.r1[1] + gap * 2]);
    for (const r of core.filter((w) => w.kind !== 'hpc')) prof.push([r.x - r.chord * 1.6, r.tip + gap], [r.x + r.chord * 0.9, r.tip + gap]);
    prof.push([mixer.x0, prof[prof.length - 1][1]]);
    const cc = lathe(prof.sort((a, b) => a[0] - b[0]), fl ? mats.inner : mats.casing);
    tag(cc, 'coreCase', fl ? 'Core casing' : 'Casing');
    group(3).add(cc);
  }

  // Burner liner: an annulus with a rounded section, glowing with the flame temperature.
  {
    const g = group(3);
    const prof: [number, number][] = [];
    const n = 28;
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * Math.PI * 2;
      const u = (1 - Math.cos(t)) / 2;
      const rm = burner.r0[0] + (burner.r1[0] - burner.r0[0]) * u;
      const h = (burner.r0[1] - burner.r0[0]) * 0.42;
      prof.push([burner.x0 + (burner.x1 - burner.x0) * (0.12 + 0.76 * u), (rm + (burner.r0[1] - burner.r0[0]) / 2) + h * Math.sin(t)]);
    }
    const liner = lathe(prof, hotMat(mats.liner, burner.Tt1 * 0.9), 96);
    tag(liner, 'burner', 'Combustor');
    g.add(liner);
    // Inner drum under the burner: the shaft housing.
    const lastHpc = ofKind('hpc').slice(-1)[0], firstHpt = ofKind('hpt')[0];
    if (firstHpt) {
      const h0 = lastHpc ? lastHpc.hub : burner.r0[0];
      g.add(lathe([[burner.x0, h0], [burner.x1, firstHpt.hub]], mats.drum));
    }
  }

  // Tail cone, mixer and afterburner.
  {
    const g = group(6);
    const last = rows[rows.length - 1];
    const cone = lathe([[last.x + last.chord, last.hub], [mixer.x1 + 0.3 * ref, last.hub * 0.4], [mixer.x1 + 0.55 * ref, 0]], hotMat(mats.nickel, ducts.mixer.Tt0 * 0.85));
    tag(cone, 'tailcone', 'Tail cone');
    g.add(cone);
    const mixMesh = lathe([[mixer.x0, last.tip + gap], [mixer.x1, ab.r0[1]]], hotMat(mats.liner, mixer.Tt1));
    tag(mixMesh, 'mixer', mixer.label);
    g.add(mixMesh);
  }
  {
    const g = group(7);
    const pipe = lathe([[ab.x0, ab.r0[1]], [ab.x1, ab.r1[1]]], hotMat(mats.liner, ab.Tt1));
    tag(pipe, 'afterburner', 'Afterburner');
    g.add(pipe);
    for (const f of [0.35, 0.68]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(ab.r0[1] * f, 0.025 * ref, 8, 96), hotMat(mats.nickel, ab.Tt1));
      ring.rotation.y = Math.PI / 2;
      ring.position.x = -(ab.x0 + 0.25 * ref);
      tag(ring, 'flameholder', 'Flameholder');
      g.add(ring);
    }
  }
  {
    const g = group(8);
    const n = l.nozzle;
    const noz = lathe([[n.x0, n.r7], [n.x8, n.r8], [n.x9, n.r9]], hotMat(mats.casing, ducts.nozzle.Tt1 * 0.8), 18);
    (noz.material as THREE.MeshStandardMaterial).flatShading = true;
    tag(noz, 'nozzle', 'Nozzle');
    g.add(noz);
  }

  // Gas path strips: core (hub to tip) and bypass (core casing to outer duct).
  const core: { x: number; r0: number; r1: number; T: number }[] = [];
  const st = l.stations;
  void st;
  for (const r of rows) core.push({ x: r.x - r.chord, r0: r.hub, r1: r.tip, T: r.Tt }, { x: r.x + r.chord, r0: r.hub, r1: r.tip, T: r.Tt });
  core.push({ x: burner.x0 + 0.1 * ref, r0: burner.r0[0], r1: burner.r0[1], T: burner.Tt0 }, { x: burner.x1 - 0.05 * ref, r0: burner.r1[0], r1: burner.r1[1], T: burner.Tt1 });
  const last = rows[rows.length - 1];
  core.push({ x: mixer.x0, r0: last.hub * 0.8, r1: last.tip, T: mixer.Tt0 }, { x: mixer.x1, r0: 0, r1: ab.r0[1], T: mixer.Tt1 });
  core.push({ x: ab.x0 + 0.3 * ref, r0: 0, r1: ab.r0[1], T: ab.Tt1 }, { x: ab.x1, r0: 0, r1: ab.r1[1], T: ab.Tt1 });
  core.push({ x: l.nozzle.x8, r0: 0, r1: l.nozzle.r8, T: ab.Tt1 }, { x: l.nozzle.x9, r0: 0, r1: l.nozzle.r9, T: ab.Tt1 });
  core.sort((a, b) => a.x - b.x);
  // Fan rows span the whole annulus; the core strip starts under the splitter.
  const gasGroup = new THREE.Group();
  gasGroup.add(gasPath(core, 0.78));
  if (l.bypassOuter > 0 && fans.length) {
    const fl = fans[fans.length - 1];
    const T = fl.Tt;
    gasGroup.add(gasPath([{ x: fl.x + fl.chord * 1.6, r0: l.coreOuter + gap, r1: l.bypassOuter, T }, { x: mixer.x0, r0: l.coreOuter + gap, r1: l.bypassOuter, T }], 0.6));
  }
  root.add(gasGroup);
  gasGroup.userData.gas = true;

  const order = (x: number) => { let o = 0; for (const p of l.ducts) if (x >= p.x0) o = 0; return o; };
  void order;
  const stations = (Object.entries(l.stations) as [StationId, { x: number; r: number }][]).map(([id, s]) => ({ id, ...s, order: 0 }));
  return { root, parts, rotors, pickables, hot, stations };
}

export function createLabScene(canvas: HTMLCanvasElement): LabScene {
  // Weaker devices skip multisampling (it can't be changed once the context exists).
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !LOW_END, alpha: true, powerPreference: 'high-performance' });
  let lastFrame = 0, shadowEvery = 1, shadowTick = 0;
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.9;
  const key = new THREE.DirectionalLight(0xfff4e6, 1.6);
  key.position.set(2, 6, -5);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(LOW_END ? 1024 : 2048);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 0.5, far: 20 });
  key.shadow.bias = -0.0003;
  scene.add(key);
  // Too slow: a smaller, harder shadow, then one redrawn every fourth frame, then fewer pixels.
  const fullShadow = key.shadow.mapSize.x;
  const quality = adaptiveQuality((pr) => renderer.setPixelRatio(pr), [
    (cut) => { key.shadow.mapSize.setScalar(cut ? 512 : fullShadow); renderer.shadowMap.type = cut ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap; key.shadow.map?.dispose(); key.shadow.map = null; },
    (cut) => { shadowEvery = cut ? 4 : 1; renderer.shadowMap.autoUpdate = !cut; },
  ]);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 200);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 0.4;
  controls.maxDistance = 25;

  // Floor shadow, so the engine sits somewhere.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.16 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Keep the half nearest the default camera (at −z) cut away.
  const cutPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const cut: THREE.Plane[] = [cutPlane];
  const mats = materials(cut);

  let built: Built | null = null;
  let layoutNow: Layout | null = null;
  let explode = 0, spin = true, sectioned = true, selected: string | null = null;
  let lp = 0, hp = 0;
  let insetL = 0, insetR = 0, insetB = 0;
  const ray = new THREE.Raycaster();

  const applyExplode = () => {
    if (!built || !layoutNow) return;
    const step = layoutNow.ref * 0.55 * explode;
    let top = 0;
    for (const p of built.parts) { p.g.position.x = -p.order * step; top = Math.max(top, p.order); }
    built.root.position.x = (top * step) / 2; // keep the spread centred on the camera target
    const gas = built.root.children.find((c) => c.userData.gas);
    if (gas) gas.visible = explode < 0.05 && sectioned;
  };
  const applySection = () => { cut.length = sectioned ? 1 : 0; for (const m of Object.values(mats)) m.needsUpdate = true; if (built) for (const h of built.hot) h.m.needsUpdate = true; applyExplode(); };
  const applySelect = () => {
    if (!built) return;
    for (const o of built.pickables) {
      const on = o.userData.part.id === selected;
      const mesh = o as THREE.Mesh;
      const base = mesh.userData.baseMat ?? mesh.material;
      mesh.userData.baseMat = base;
      if (on) {
        const m = cloneCut(base as THREE.MeshStandardMaterial);
        m.emissive = new THREE.Color(0x2a6cc4);
        m.emissiveIntensity = 0.55;
        mesh.material = m;
      } else mesh.material = base;
    }
  };

  const frame = (l: Layout) => {
    const mid = new THREE.Vector3(-l.length * 0.55, 0, 0);
    const span = Math.max(l.length, l.ref * 3.2);
    const lift = Math.max(l.bypassOuter, l.ref) + 0.12;
    // Fit the length into the canvas left visible between the panels, with a margin.
    const w = Math.max(1, canvas.clientWidth - insetL - insetR), h = Math.max(1, canvas.clientHeight - insetB);
    const t = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = Math.max((span * 0.7) / (t * (w / h)), (span * 0.5) / t) * 1.05;
    camera.position.set(mid.x + d * 0.22, lift + d * 0.32, -d);
    controls.target.copy(mid);
    controls.update();
  };

  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    if (insetL || insetR || insetB) camera.setViewOffset(w, h, (insetR - insetL) / 2, insetB / 2, w, h);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  };

  return {
    canvas,
    setLayout(l, doFrame = false) {
      if (built) {
        scene.remove(built.root);
        built.root.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });
        for (const h of built.hot) h.m.dispose();
      }
      built = build(l, mats);
      // Stand the engine on the floor.
      const R = Math.max(l.bypassOuter, l.ref, l.nozzle.r7) + 0.05;
      built.root.position.y = 0;
      floor.position.y = -R - 0.25;
      scene.add(built.root);
      layoutNow = l;
      if (doFrame) frame(l);
      applyExplode();
      applySelect();
      key.target.position.set(-l.length / 2, 0, 0);
      scene.add(key.target);
    },
    setExplode(v) { explode = v; applyExplode(); },
    setSection(on) { sectioned = on; applySection(); },
    setSpin(on) { spin = on; },
    select(id) { selected = id; applySelect(); },
    pick(x, y) {
      if (!built) return null;
      const r = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
      const hits = ray.intersectObjects(built.pickables, false);
      // With the section on, ignore the clipped-away half.
      const hit = hits.find((h) => !sectioned || h.point.z >= -1e-3 || !(((h.object as THREE.Mesh).material as THREE.Material).clippingPlanes?.length));
      return hit ? (hit.object.userData.part as PartInfo) : null;
    },
    stationScreen() {
      if (!built || !layoutNow) return [];
      const r = canvas.getBoundingClientRect();
      const out: { id: StationId; x: number; y: number }[] = [];
      const v = new THREE.Vector3();
      const visible = explode < 0.05;
      if (!visible) return out;
      for (const s of built.stations) {
        v.set(-s.x, s.r, 0).applyMatrix4(built.root.matrixWorld).project(camera);
        if (v.z > 1) continue;
        out.push({ id: s.id, x: ((v.x + 1) / 2) * r.width, y: ((1 - v.y) / 2) * r.height });
      }
      return out;
    },
    setInset(l, rr, b) { insetL = l; insetR = rr; insetB = b; resize(); },
    resize,
    tick(dt) {
      const now = performance.now(); if (lastFrame) quality(now - lastFrame); lastFrame = now;
      if (built && spin) {
        lp += dt * 2.2; hp += dt * 3.6;
        for (const r of built.rotors) r.m.rotation.x = r.spool === 'lp' ? lp : hp;
      }
      controls.update();
      if (shadowEvery > 1 && shadowTick++ % shadowEvery === 0) renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
    },
  };
}
