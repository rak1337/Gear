// The F135-PW-600 and the Rolls-Royce LiftSystem, laid out from the published numbers: the 3-stage
// fan, 6-stage compressor, annular combustor, 1-stage HP and 2-stage LP turbines (the 'stages'
// claim), the 46 in fan and 51 in maximum diameter, the 50 in two-stage counter-rotating lift fan,
// its driveshaft, and the roll-post ducts.
//
// Not public, and drawn for illustration only: blade counts, stage spacing, the flow-path radii
// between the published diameters, and the spool speeds (shown slowed so the blades can be seen).

import * as THREE from 'three';
import { si } from '../spec/f35b';
import { DETAIL, LAYOUT } from '../spec/geometry';
import { loft } from './mesh';

export const ENGINE = {
  /** Engine face, m aft of the nose, and centreline height. */
  face: LAYOUT.engineFace.s,
  y: LAYOUT.engineFace.y,
  /** Where the 3BSM takes over; the -600 has no conventional nozzle. */
  end: DETAIL.nozzle.j1,
  fanR: si('engInlet') / 2,
  maxR: si('engMax') / 2,
};

export interface Stage {
  kind: 'fan' | 'hpc' | 'hpt' | 'lpt';
  /** Offset aft of the engine face, m. */
  x: number;
  hub: number;
  tip: number;
  chord: number;
  blades: number;
  /** Blade stagger from the axis, rad. */
  stagger: number;
}

const st = (kind: Stage['kind'], x: number, hub: number, tip: number, chord: number, blades: number, stagger: number): Stage =>
  ({ kind, x, hub, tip, chord, blades, stagger });

/** Fitted flow path. The first fan tip is the published 43 in inlet; the rest is illustrative,
 *  as fractions of it so the path follows the published diameters. */
export const STAGES: Stage[] = [
  st('fan', 0.12, 0.2, ENGINE.fanR, 0.17, 22, 0.75),
  st('fan', 0.4, 0.26, ENGINE.fanR * 0.96, 0.14, 30, 0.7),
  st('fan', 0.64, 0.31, ENGINE.fanR * 0.915, 0.12, 36, 0.65),
  ...[0, 1, 2, 3, 4, 5].map((i) => st('hpc', 0.98 + i * 0.13, 0.25 + i * 0.008, 0.36 - i * 0.012, 0.075 - i * 0.004, 44 + i * 6, 0.6)),
  st('hpt', 2.32, 0.3, 0.4, 0.08, 58, -0.85),
  st('lpt', 2.5, 0.31, 0.45, 0.09, 66, 0.8),
  st('lpt', 2.68, 0.32, 0.48, 0.1, 72, 0.8),
];

/** A stage's name in the model: fan1-3, hpc1-6, hpt1, lpt1-2, numbered front to back within its kind. */
export function stageId(i: number): string {
  const k = STAGES[i].kind;
  return `${k}${STAGES.slice(0, i + 1).filter((s) => s.kind === k).length}`;
}

/** Outer casing radius against offset from the face, as fractions of the published 46 in maximum. */
const CASING: [number, number][] = ([
  [0, (ENGINE.fanR + 0.02) / ENGINE.maxR], [0.06, 0.95], [0.75, 1 - 0.003 / ENGINE.maxR], [1.5, 0.985], [2.4, 0.957],
  [2.9, 0.926], [ENGINE.end - ENGINE.face, 0.926],
] as [number, number][]).map(([x, f]) => [x, f * ENGINE.maxR]);

export interface PowerplantState {
  /** 0 idle to 1 full military power. */
  throttle: number;
  /** Lift fan clutch: 0 disengaged, 1 driving. */
  liftFan: number;
  /** 0 dry, 1 full afterburner. */
  afterburner?: number;
}

export interface Powerplant {
  root: THREE.Group;
  casing: THREE.Group;
  liftFan: THREE.Group;
  liftFanRotors: [THREE.Group, THREE.Group];
  lpSpool: THREE.Group;
  hpSpool: THREE.Group;
  /** Cuts away the starboard half of the casings to show the rotors. */
  setCutaway(on: boolean): void;
  update(dt: number, s: PowerplantState): void;
}

function mats(cut: THREE.Plane[]) {
  const side = THREE.DoubleSide;
  return {
    // Fan: titanium, bright and fine-grained.
    titanium: new THREE.MeshStandardMaterial({ side, color: 0xa9a6a0, metalness: 1, roughness: 0.36 }),
    steel: new THREE.MeshStandardMaterial({ side, color: 0x9c9993, metalness: 1, roughness: 0.38 }),
    // Turbines: nickel superalloys and coatings, tinted by heat.
    hot: new THREE.MeshStandardMaterial({ side, color: 0x6f6862, metalness: 0.9, roughness: 0.4, emissive: 0xff5a14, emissiveIntensity: 0 }),
    casing: new THREE.MeshStandardMaterial({ color: 0x8e897f, metalness: 0.85, roughness: 0.48, side, clippingPlanes: cut, clipShadows: true }),
    inner: new THREE.MeshStandardMaterial({ color: 0x45413c, metalness: 0.7, roughness: 0.55, side, clippingPlanes: cut, clipShadows: true }),
    flame: new THREE.MeshStandardMaterial({ color: 0x6b4c34, metalness: 0.6, roughness: 0.5, side, emissive: 0xff6a1a, emissiveIntensity: 0, clippingPlanes: cut }),
    liner: new THREE.MeshStandardMaterial({ color: 0x55504a, metalness: 0.8, roughness: 0.45, side, emissive: 0xff7a2a, emissiveIntensity: 0, clippingPlanes: cut }),
    dark: new THREE.MeshStandardMaterial({ color: 0x26272a, metalness: 0.5, roughness: 0.6 }),
  };
}

/** A lathe about the engine axis: profile as (offset aft of face, radius). */
function lathe(profile: [number, number][], m: THREE.Material, segs = 72): THREE.Mesh {
  const g = new THREE.LatheGeometry(profile.map(([a, r]) => new THREE.Vector2(r, a)), segs);
  // Lathe axis is +y; turn it so +y points aft (−x).
  g.rotateZ(Math.PI / 2);
  return new THREE.Mesh(g, m);
}

/**
 * One blade: a thin cambered airfoil (the NACA four-digit thickness form) lofted from hub to tip and
 * twisted along its span. Fan blades widen toward the tip, as wide-chord fans do; compressor and
 * turbine blades taper, and turbine blades are thicker and more cambered. All of it is illustrative:
 * real blade shapes are not public. Leading edge toward +x (forward), span along +y, centred.
 */
export function bladeGeometry(s: Stage, stator = false): THREE.BufferGeometry {
  const span = s.tip - s.hub;
  const turbine = s.kind === 'hpt' || s.kind === 'lpt';
  const tc = turbine ? 0.12 : s.kind === 'fan' ? 0.05 : 0.07;
  const camber = turbine ? 0.09 : s.kind === 'fan' ? 0.035 : 0.05;
  const twist = stator ? 0.12 : s.kind === 'fan' ? 0.6 : 0.3;
  const N = 12, rings: THREE.Vector3[][] = [];
  for (let k = 0; k <= 8; k++) {
    const u = k / 8;
    const c = s.chord * (s.kind === 'fan' && !stator ? 0.8 + 0.35 * u : 1 - 0.18 * u);
    const tw = twist * (u - 0.5);
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < 2 * N; j++) {
      // Upper surface trailing edge to leading edge, then lower surface back; cosine spacing.
      const upper = j <= N;
      const xi = upper ? (1 + Math.cos((Math.PI * j) / N)) / 2 : (1 - Math.cos((Math.PI * (j - N)) / N)) / 2;
      const yt = 5 * tc * c * (0.2969 * Math.sqrt(xi) - 0.126 * xi - 0.3516 * xi ** 2 + 0.2843 * xi ** 3 - 0.1036 * xi ** 4);
      const x = (0.5 - xi) * c, z = camber * c * 4 * xi * (1 - xi) + (upper ? yt : -yt);
      ring.push(new THREE.Vector3(x * Math.cos(tw) - z * Math.sin(tw), u * span - span / 2, x * Math.sin(tw) + z * Math.cos(tw)));
    }
    rings.push(ring);
  }
  return loft(rings, true);
}

/** One row of blades round the axis, as a single instanced mesh. */
function bladeRow(s: Stage, m: THREE.Material, stator = false): THREE.InstancedMesh {
  const n = stator ? Math.round(s.blades * 0.8) : s.blades;
  const g = bladeGeometry(s, stator);
  const im = new THREE.InstancedMesh(g, m, n);
  const q = new THREE.Quaternion(), qa = new THREE.Quaternion(), qs = new THREE.Quaternion();
  const mid = (s.hub + s.tip) / 2, X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0);
  const mtx = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < n; i++) {
    const th = (i / n) * Math.PI * 2;
    qa.setFromAxisAngle(X, th);
    qs.setFromAxisAngle(Y, stator ? -s.stagger * 0.6 : s.stagger);
    q.copy(qa).multiply(qs);
    const ax = -(s.x + (stator ? s.chord * 1.15 : 0));
    im.setMatrixAt(i, mtx.compose(new THREE.Vector3(ax, mid * Math.cos(th), mid * Math.sin(th)), q, one));
  }
  return im;
}

/** A disk (hub drum) for a stage. */
function hub(s: Stage, m: THREE.Material): THREE.Mesh {
  const g = new THREE.CylinderGeometry(s.hub, s.hub, s.chord * 1.3, 48);
  g.rotateZ(Math.PI / 2);
  const mesh = new THREE.Mesh(g, m);
  mesh.position.x = -s.x;
  return mesh;
}

export function buildPowerplant(): Powerplant {
  const cut = [new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)];
  const clip: THREE.Plane[] = [];
  const m = mats(clip);
  const root = new THREE.Group();
  root.name = 'powerplant';

  // --- Core engine, in its own frame: origin at the face centre, axis along −x.
  const engine = new THREE.Group();
  engine.position.set(-ENGINE.face, ENGINE.y, 0);
  root.add(engine);
  const L = ENGINE.end - ENGINE.face;

  const casing = new THREE.Group();
  casing.name = 'casing';
  casing.add(Object.assign(lathe(CASING, m.casing), { name: 'outerCasing' }));
  // Core casing: splits the bypass flow from the core behind the fan and rejoins it at the mixer.
  casing.add(Object.assign(lathe([[0.78, 0.43], [0.82, 0.44], [1.7, 0.4], [2.2, 0.44], [2.82, 0.52], [2.9, 0.53]], m.inner), { name: 'coreCasing' }));
  // Afterburner liner and its two flameholder rings.
  casing.add(Object.assign(lathe([[2.9, 0.55], [L - 0.02, 0.55]], m.liner), { name: 'abLiner' }));
  engine.add(casing);
  for (const r of [0.26, 0.42]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.018, 8, 72), m.liner);
    ring.rotation.y = Math.PI / 2;
    ring.position.x = -3.12;
    ring.name = r < 0.3 ? 'flameholder-inner' : 'flameholder-outer';
    engine.add(ring);
  }
  // Combustor: an annular chamber between compressor and turbine.
  const comb: [number, number][] = [];
  for (let k = 0; k <= 24; k++) {
    const t = (k / 24) * Math.PI * 2;
    comb.push([1.99 + 0.22 * Math.cos(t), 0.33 + 0.07 * Math.sin(t)]);
  }
  const combustor = lathe(comb, m.flame);
  combustor.name = 'combustor';
  engine.add(combustor);
  // Tail cone behind the turbine.
  engine.add(Object.assign(lathe([[2.78, 0.3], [3.0, 0.27], [3.5, 0.0]], m.hot), { name: 'tailCone' }));

  // Spools: LP (fan + LP turbine) and HP (compressor + HP turbine) on concentric shafts.
  const lpSpool = new THREE.Group(), hpSpool = new THREE.Group();
  lpSpool.name = 'lpSpool';
  hpSpool.name = 'hpSpool';
  engine.name = 'f135';
  engine.add(lpSpool, hpSpool);
  // Spinner on the fan.
  lpSpool.add(Object.assign(lathe([[-0.18, 0.0], [-0.1, 0.12], [0.05, 0.2], [0.2, 0.2]], m.titanium, 48), { name: 'spinner' }));
  STAGES.forEach((s, i) => {
    const spool = s.kind === 'fan' || s.kind === 'lpt' ? lpSpool : hpSpool;
    const mat = s.kind === 'fan' ? m.titanium : s.kind === 'hpc' ? m.steel : m.hot;
    const id = stageId(i);
    spool.add(Object.assign(bladeRow(s, mat), { name: `${id}-rotor` }), Object.assign(hub(s, s.kind === 'fan' ? m.titanium : mat), { name: `${id}-disc` }));
    // Stators are fixed to the casing.
    if (s.kind !== 'hpt') engine.add(Object.assign(bladeRow(s, s.kind === 'fan' ? m.steel : mat, true), { name: `${id}-stator` }));
  });
  const shaft = (r: number, a0: number, a1: number, mat: THREE.Material) => {
    const g = new THREE.CylinderGeometry(r, r, a1 - a0, 24);
    g.rotateZ(Math.PI / 2);
    const mesh = new THREE.Mesh(g, mat);
    mesh.position.x = -(a0 + a1) / 2;
    return mesh;
  };
  lpSpool.add(Object.assign(shaft(0.07, 0, 2.75, m.steel), { name: 'lpShaft' }));
  hpSpool.add(Object.assign(shaft(0.13, 0.9, 2.4, m.steel), { name: 'hpShaft' }));

  // --- Lift system: shaft forward off the fan, clutch, bevel gearbox, two-stage lift fan.
  const lf = LAYOUT.liftFan, fanR = si('fanDia') / 2;
  const liftFan = new THREE.Group();
  liftFan.name = 'liftFan';
  liftFan.position.set(-lf.s, lf.y, 0);
  root.add(liftFan);
  const shroud = new THREE.Mesh(new THREE.CylinderGeometry(fanR, fanR, 0.46, 72, 1, true), m.casing);
  shroud.name = 'fanShroud';
  liftFan.add(shroud);
  const rotors: THREE.Group[] = [];
  for (const [i, y] of [0.1, -0.1].entries()) {
    const rotor = new THREE.Group();
    rotor.position.y = y;
    rotor.name = i === 0 ? 'liftRotor-upper' : 'liftRotor-lower';
    const stage = st('fan', 0, 0.2, fanR - 0.01, 0.13, 24, i === 0 ? 0.75 : -0.75);
    const blades = bladeRow(stage, m.titanium);
    // Blade rows are built round the x axis; stand this one up round y.
    blades.rotation.z = Math.PI / 2;
    const disk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.12, 40), m.titanium);
    blades.name = 'liftBlades';
    disk.name = 'liftDisc';
    rotor.add(blades, disk);
    rotors.push(rotor);
    liftFan.add(rotor);
  }
  // Gearbox under the fan, and the vane box that steers the fan's exhaust fore and aft.
  const gear = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.26, 32), m.dark);
  gear.position.y = -0.38;
  gear.name = 'gearbox';
  liftFan.add(gear);
  for (let k = -4; k <= 4; k++) {
    const vane = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.02, fanR * 1.7), m.dark);
    vane.position.set(k * 0.13, -0.55, 0);
    vane.name = 'vane';
    vane.rotation.z = 0.35;
    liftFan.add(vane);
  }
  // Driveshaft from the front of the fan spinner to the gearbox, with the clutch drum part way.
  const from = new THREE.Vector3(-ENGINE.face + 0.18, ENGINE.y, 0);
  const to = new THREE.Vector3(-lf.s, lf.y - 0.38, 0);
  const len = from.distanceTo(to);
  const driveshaft = new THREE.Group();
  driveshaft.name = 'driveshaft';
  driveshaft.position.copy(from).lerp(to, 0.5);
  driveshaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  driveshaft.add(Object.assign(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, len, 20), m.steel), { name: 'shaftTube' }));
  const clutch = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.22, 32), m.dark);
  clutch.position.y = -len * 0.32;
  clutch.name = 'clutch';
  driveshaft.add(clutch);
  root.add(driveshaft);

  // Roll-post ducts: bypass air piped out to a nozzle in each wing, pointing down.
  const rp = LAYOUT.rollPost;
  for (const side of [1, -1]) {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-rp.s + 0.05, ENGINE.y - 0.1, side * 0.55),
      new THREE.Vector3(-rp.s, ENGINE.y - 0.08, side * 1.4),
      new THREE.Vector3(-rp.s, ENGINE.y - 0.04, side * (rp.z - 0.25)),
      new THREE.Vector3(-rp.s, ENGINE.y - 0.12, side * rp.z),
    ]);
    const sideName = side > 0 ? 'stbd' : 'port';
    root.add(Object.assign(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.075, 16), m.casing), { name: `rollDuct-${sideName}` }));
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.085, 0.14, 24, 1, true), m.hot);
    nozzle.position.set(-rp.s, ENGINE.y - 0.2, side * rp.z);
    nozzle.name = `rollNozzle-${sideName}`;
    root.add(nozzle);
  }

  root.traverse((o) => { if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true; });

  root.updateMatrixWorld(true);
  let ab = 0;
  return {
    root, casing, liftFan, lpSpool, hpSpool,
    liftFanRotors: [rotors[0], rotors[1]],
    setCutaway(on) {
      clip.length = 0;
      if (on) clip.push(...cut);
      for (const mat of [m.casing, m.inner, m.flame, m.liner]) mat.needsUpdate = true;
    },
    update(dt, s) {
      const t = Math.max(0, Math.min(1, s.throttle));
      // Shown slowed: real spool speeds are in the thousands of rpm and would only strobe.
      const lp = (1.2 + 5 * t) * dt, hp = (2 + 7 * t) * dt;
      lpSpool.rotation.x -= lp;
      hpSpool.rotation.x -= hp;
      const fan = lp * Math.max(0, Math.min(1, s.liftFan));
      rotors[0].rotation.y += fan;
      rotors[1].rotation.y -= fan;
      // Glow: combustor follows throttle; the liner lights with the afterburner.
      ab += ((s.afterburner ?? 0) - ab) * Math.min(1, dt * 6);
      m.flame.emissiveIntensity = 0.3 + 1.6 * t;
      m.hot.emissiveIntensity = 0.12 * t;
      m.liner.emissiveIntensity = 3.5 * ab;
    },
  };
}
