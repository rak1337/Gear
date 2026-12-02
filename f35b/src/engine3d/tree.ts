// The fan module as a tree of parts, built from the fan design and its small parts: module, stage,
// row or joint, then every blade, vane, bolt, nut, race and rolling element. Each leaf is one
// geometry placed by one matrix; leaves that share a shape share a geometry, so the view can draw
// each shape as one instanced mesh.

import * as THREE from 'three';
import { radiusAt, type FanDesign, type FanRow } from '../spec/design/fan';
import type { FanParts, Joint, BearingParts } from '../spec/design/fanParts';
import { blade, bolt, hex, merge, rect, revolve, rod, type XR } from './geometry';

/** A studio material: the engine's own set, or any key a builder supplies its own material for. */
export type Mat = 'titanium' | 'nickel' | 'case' | 'steel' | 'chrome' | 'cage' | 'shaft' | 'spinner' | 'tbc' | 'hot' | (string & {});
/** How a part's children move apart when it is broken open. */
export type Spread = 'stack' | 'radial' | 'pull' | 'burst';
/** What a part belongs to, for the systems filter; the aircraft uses its own top-level groups. */
export type System = 'rotor' | 'stator' | 'case' | 'shaft' | 'fastener' | 'hot' | (string & {});

export interface Part {
  /** Path from the root: 'fan/stage2/r2/blade17'. */
  id: string;
  label: string;
  /** One or two plain sentences on what it is and what it does. */
  about?: string;
  /** Something the viewer should know about taking this part apart. */
  note?: string;
  /** Figure id prefixes in the fan design that size this part. */
  figs?: string[];
  sys?: System;
  spread: Spread;
  /** The spool a rotating part turns with; the fan and LP turbine are 'lp'. */
  spool?: 'lp' | 'hp';
  /** Leave the parent's stack in this direction instead, in units of the parent's size. */
  out?: [number, number, number];
  leaf?: { geo: string; mat: Mat; m: THREE.Matrix4 };
  children: Part[];
  parent: Part | null;
}

export function* walkParts(p: Part): Generator<Part> {
  yield p;
  for (const c of p.children) yield* walkParts(c);
}
export function* leaves(p: Part): Generator<Part> {
  for (const q of walkParts(p)) if (q.leaf) yield q;
}
/** The part's own system, or the nearest one above it. */
export function systemOf(p: Part | null): System | undefined {
  for (let q = p; q; q = q.parent) if (q.sys) return q.sys;
  return undefined;
}
/** The spool a part turns with: its own, or the nearest one above it, else the LP spool. */
export function spoolOf(p: Part | null): 'lp' | 'hp' {
  for (let q = p; q; q = q.parent) if (q.spool) return q.spool;
  return 'lp';
}

export type Opts = Partial<Pick<Part, 'about' | 'note' | 'figs' | 'sys' | 'spread' | 'out' | 'spool'>>;

export function buildFan(fan: FanDesign, parts: FanParts): { root: Part; geos: Map<string, THREE.BufferGeometry> } {
  const geos = new Map<string, THREE.BufferGeometry>();
  const geo = (key: string, make: () => THREE.BufferGeometry) => { if (!geos.has(key)) geos.set(key, make()); return key; };
  const I = new THREE.Matrix4();

  const node = (parent: Part | null, key: string, label: string, o: Opts = {}): Part => {
    const p: Part = { id: parent ? `${parent.id}/${key}` : key, label, spread: 'stack', ...o, children: [], parent };
    parent?.children.push(p);
    return p;
  };
  const leaf = (parent: Part, key: string, label: string, g: string, mat: Mat, m = I, o: Opts = {}) => {
    const p = node(parent, key, label, o);
    p.leaf = { geo: g, mat, m };
    return p;
  };
  const around = (theta: number, x: number, r: number) => new THREE.Matrix4().makeRotationX(theta).multiply(new THREE.Matrix4().makeTranslation(x, r, 0));

  /** Radius of the gas path hub line at x. */
  const hub = fan.hub;
  const hubR = (x: number) => {
    if (x <= hub[0][0]) return hub[0][1];
    for (let i = 1; i < hub.length; i++) if (x <= hub[i][0]) { const [x0, r0] = hub[i - 1], [x1, r1] = hub[i]; return r0 + ((r1 - r0) * (x - x0)) / Math.max(1e-12, x1 - x0); }
    return hub[hub.length - 1][1];
  };
  const sample = (x0: number, x1: number, n: number, f: (x: number) => number): XR[] => Array.from({ length: n + 1 }, (_, i) => { const x = x0 + ((x1 - x0) * i) / n; return [x, f(x)] as XR; });
  const secs = (r: FanRow) => r.sections.map((s) => ({ s: s.s, shape: { chord: s.chord, camber: s.camber, stagger: s.stagger, tc: s.tc } }));
  const C = fan.fanCase, F = fan.F;

  const root = node(null, 'fan', 'F135 fan module', {
    about: 'Three-stage fan: inlet guide vanes, three blisk rotors with their stators, the shaft line that drives them, and the case around them.',
    figs: ['fan.mass', 'fan.rpm', 'lay.rTip'],
  });

  // Nose cone: the hub line from its tip to the end of the nose, closed on the axis.
  const noseLine = hub.filter(([x]) => x <= fan.nose.x1 + 1e-9);
  leaf(root, 'nose', 'Nose cone', geo('nose', () => revolve([...noseLine, [fan.nose.x1, 0]], 128)), 'spinner', I, {
    sys: 'rotor', about: 'The spinning cone at the front of the fan. It turns the incoming air smoothly onto the hub line.', figs: ['fan.nose'],
  });

  // Rows of blades or vanes, each with its ring.
  const row = (parent: Part, r: FanRow, kind: 'blade' | 'vane', ring: () => THREE.BufferGeometry, ringLabel: string, o: Opts, tip: (x: number) => number, root_: (x: number) => number) => {
    const n = node(parent, r.id.toLowerCase(), r.kind === 'rotor' ? `Rotor ${r.stage} blisk` : r.label, { spread: 'radial', figs: [`fan.${r.id}.`], ...o });
    leaf(n, kind === 'blade' ? 'disc' : 'ring', ringLabel, geo(`${r.id}.ring`, ring), kind === 'blade' ? 'nickel' : 'titanium', I, { figs: kind === 'blade' ? [`fan.D${r.stage}.`] : o.figs });
    const g = geo(`${r.id}.${kind}`, () => blade(secs(r), r.xc, root_, tip));
    for (let k = 0; k < r.Z; k++) {
      leaf(n, `${kind}${k + 1}`, `${kind === 'blade' ? 'Blade' : 'Vane'} ${k + 1} of ${r.Z}`, g, 'titanium', new THREE.Matrix4().makeRotationX((2 * Math.PI * k) / r.Z), {
        figs: [`fan.${r.id}.`],
        about: kind === 'blade' ? 'A transonic fan blade: double-circular-arc sections, twisted from hub to tip to meet the air at every radius.' : 'A stator vane: it turns the swirling air from the rotor back towards the axis, raising its pressure.',
      });
    }
    return n;
  };

  // Inlet guide vanes on their hub ring, from the end of the nose to the first rotor.
  const igv = fan.igv;
  row(root, igv, 'vane', () => {
    const x0 = fan.nose.x1, x1 = fan.rotors[0].x0, depth = F.v('shroudT') * igv.sections[0].chord;
    return revolve([...sample(x0, x1, 12, hubR), [x1, hubR(x1) - depth], [x0, hubR(x0) - depth]]);
  }, 'IGV hub ring', { sys: 'stator', about: 'Fixed vanes ahead of the first rotor. They set the swirl the first rotor sees and hold the nose bearing support.' }, (x) => radiusAt(C.line, x), hubR);

  // Bolted joints: flanges, the arm or cone they carry, and a bolt and nut per hole.
  const joint = (parent: Part, j: Joint, extra: (n: Part) => void, about: string, figs: string[] = []) => {
    const n = node(parent, j.id.toLowerCase(), j.label, { spread: 'radial', figs: [`fan.${j.id}.`, ...figs], about, sys: j.kind === 'case' ? 'case' : 'rotor' });
    extra(n);
    const s = j.size, bk = geo(`bolt.${s.name}.${Math.round(j.boltL * 1e4)}`, () => bolt(s.d, s.s, s.k, j.boltL, s.pitch)), nk = geo(`nut.${s.name}`, () => hex(s.s, s.nutH, s.d));
    const xh = j.x - j.grip / 2, xn = j.x + j.grip / 2, Lmm = Math.round(j.boltL * 1e3);
    for (let k = 0; k < j.n; k++) {
      const th = (2 * Math.PI * (k + 0.5)) / j.n;
      const set = node(n, `bolt${k + 1}`, `Bolt ${k + 1} of ${j.n}`, { spread: 'pull', sys: 'fastener', figs: [`fan.${j.id}.`] });
      leaf(set, 'bolt', `${s.name} × ${Lmm} hex bolt`, bk, 'steel', around(th, xh, j.rbc), {
        about: j.kind === 'rotor' ? 'A fitted bolt: its shank fills the hole, so the joint passes torque through the bolts in shear.' : 'A clamping bolt: its preload holds the flanges shut against the pressure inside the case.',
      });
      leaf(set, 'nut', `${s.name} hex nut`, nk, 'steel', around(th, xn, j.rbc), { about: 'Hex nut on the downstream face. Engine nuts are self-locking so they cannot back off in vibration.' });
    }
    return n;
  };
  const ringLeaf = (n: Part, key: string, label: string, x0: number, x1: number, r0: number, r1: number, mat: Mat = 'nickel', o: Opts = {}) =>
    leaf(n, key, label, geo(`${n.id}/${key}`, () => revolve(rect(x0, x1, r0, r1))), mat, I, o);
  const cone = (n: Part, c: FanParts['cones'][number]) =>
    leaf(n, 'cone', c.label, geo(`cone.${c.joint}`, () => revolve([[c.x0, c.r0 + c.t / 2], [c.x1, c.r1 + c.t / 2], [c.x1, c.r1 - c.t / 2], [c.x0, c.r0 - c.t / 2]])), 'nickel', I, {
      figs: [`fan.${c.joint}.cone`], about: 'A conical shell that carries torque between a bolt circle on a disc and a shaft much nearer the axis.',
    });
  const J = Object.fromEntries(parts.joints.map((j) => [j.id, j]));
  const flanges = (n: Part, j: Joint, a: string, b: string) => {
    ringLeaf(n, 'flangeA', `Flange, ${a} side`, j.x - j.flange.t, j.x, j.flange.r0, j.flange.r1);
    ringLeaf(n, 'flangeB', `Flange, ${b} side`, j.x, j.x + j.flange.t, j.flange.r0, j.flange.r1);
  };

  // Stages: joint, rotor blisk, stator.
  fan.rotors.forEach((R, i) => {
    const D = fan.discs[i], S = fan.stators[i], sh = parts.shrouds[i];
    const st = node(root, `stage${R.stage}`, `Stage ${R.stage}`, { spread: 'stack', about: `Rotor ${R.stage} and the stator behind it, with the joints that tie this disc to its neighbours.` });
    if (i === 0) joint(st, J.J0, (n) => { cone(n, parts.cones[0]); ringLeaf(n, 'flangeA', 'Flange, cone side', J.J0.x - J.J0.flange.t, J.J0.x, J.J0.flange.r0, J.J0.flange.r1); }, 'Bolts the front drive cone to the bore of disc 1. The lift fan drive leaves the fan through this joint.');
    else {
      const j = J[`J${i}${i + 1}`], a = parts.arms[i - 1];
      joint(st, j, (n) => {
        leaf(n, 'arm', `Drum arm, disc ${i} to ${i + 1}`, geo(`arm.${j.id}`, () => revolve(rect(a.x0, a.x1, j.flange.r1, j.flange.r1 + a.t))), 'nickel', I, {
          figs: [`fan.${j.id}.arm`], about: 'A short drum that spaces two discs apart and carries the torque of the stages ahead.',
        });
        flanges(n, j, `disc ${i}`, `disc ${i + 1}`);
      }, `Bolts disc ${i} to disc ${i + 1} through the drum arm between them.`);
    }
    row(st, R, 'blade', () => {
      const xa = D.xc - D.rimW / 2, xb = D.xc + D.rimW / 2, depth = D.ro - D.rimIn;
      const rim: XR[] = [...sample(xa, xb, 16, (x) => Math.min(D.rimIn, hubR(x) - depth)), ...sample(xb, xa, 16, hubR)];
      return merge([revolve(rim), revolve(rect(D.xc - D.webT / 2, D.xc + D.webT / 2, D.webIn, D.rimIn + depth / 2)), revolve(rect(D.xc - D.boreW / 2, D.xc + D.boreW / 2, D.boreIn, D.webIn))]);
    }, `Disc ${R.stage}`, {
      sys: 'rotor',
      about: `Disc ${R.stage} and its ${R.Z} blades, machined from one forging.`,
      note: 'A blisk is one piece of metal. Taking off single blades here is a virtual cut, to show them on their own.',
      figs: [`fan.${R.id}.`, `fan.D${R.stage}.`],
    }, (x) => radiusAt(fan.tip, x), hubR);
    if (i === 2) joint(st, J.J3, (n) => { cone(n, parts.cones[1]); ringLeaf(n, 'flangeB', 'Flange, cone side', J.J3.x, J.J3.x + J.J3.flange.t, J.J3.flange.r0, J.J3.flange.r1); }, 'Bolts the rear drive cone to disc 3. The whole fan torque passes through this joint to the LP shaft.');
    row(st, S, 'vane', () => revolve(rect(sh.x0, sh.x1, sh.r0, sh.r1)), `Stator ${S.stage} inner shroud`, {
      sys: 'stator', about: `${S.Z} fixed vanes between the case and an inner shroud ring.`, figs: [`fan.${S.id}.`],
    }, (x) => radiusAt(C.line, x), () => sh.r1);
  });

  // Shaft line: the LP shaft, the lift fan drive stub, and both bearings.
  const shaft = node(root, 'shaft', 'Shaft and bearings', { spread: 'stack', sys: 'shaft', out: [0, -1, 0], about: 'The LP shaft that the LP turbine turns, the stub that drives the lift fan forward, and the two bearings that hold the fan rotor.' });
  const Sh = fan.shaft;
  leaf(shaft, 'stub', 'Lift fan drive stub', geo('stub', () => revolve(rect(Sh.x0, Sh.xStub, Sh.stubRi, Sh.stubRo), 64)), 'shaft', I, { figs: ['fan.shaft.stub'], about: 'A hollow shaft that runs forward out of the fan to the clutch of the lift fan.' });
  leaf(shaft, 'lp', 'LP shaft', geo('lp', () => revolve(rect(Sh.xStub, Sh.x1, Sh.ri, Sh.ro), 64)), 'shaft', I, { figs: ['fan.shaft.'], about: 'A hollow shaft from the LP turbine. It carries the whole fan and lift fan power.' });
  const bearing = (b: BearingParts) => {
    const s = b.src, n = node(shaft, s.id.toLowerCase(), s.label, { spread: 'stack', figs: [`fan.${s.id}.`], about: s.kind === 'roller' ? 'Carries the radial load of the front of the rotor and lets the shaft grow in length as it warms.' : 'Locates the rotor axially and takes the thrust of the fan.' });
    const race = (key: string, label: string, q: typeof b.innerRace, mat: Mat) => leaf(n, key, label, geo(`${s.id}.${key}`, () => revolve(rect(q.x0, q.x1, q.r0, q.r1))), mat, I, { figs: [`fan.${s.id}.`] });
    race('outer', 'Outer race', b.outerRace, 'chrome');
    race('cage', 'Cage', b.cage, 'cage');
    const els = node(n, 'elements', s.kind === 'roller' ? `${s.Z} rollers` : `${s.Z} balls`, { spread: 'radial' });
    const g = geo(`${s.id}.el`, () => (s.kind === 'roller' ? rod(s.Dw / 2, -b.elementL / 2, b.elementL / 2, 24) : new THREE.SphereGeometry(s.Dw / 2, 24, 16)));
    for (let k = 0; k < s.Z; k++) leaf(els, `${s.kind}${k + 1}`, `${s.kind === 'roller' ? 'Roller' : 'Ball'} ${k + 1} of ${s.Z}`, g, 'chrome', around((2 * Math.PI * k) / s.Z, s.x, s.dm / 2), { figs: [`fan.${s.id}.Dw`] });
    race('inner', 'Inner race', b.innerRace, 'chrome');
  };
  parts.bearings.forEach(bearing);

  // Fan case: the shell with its flanges, and the bolted joints at either end.
  const cs = node(root, 'case', 'Fan case', { spread: 'stack', sys: 'case', out: [0, 1, 0], figs: ['fan.case.'], about: 'The titanium ring around the fan. It is thickest over the rotors, where it must hold a released blade.' });
  const jf = J.JCF, jr = J.JCR, t0 = jf.flange.t, t1 = jr.flange.t;
  leaf(cs, 'shell', 'Case shell', geo('case.shell', () => {
    const top: XR[] = [[C.x1, jr.flange.r1], [C.x1 - t1, jr.flange.r1]];
    for (const z of [...C.zones].reverse()) {
      const a = Math.max(z.x0, C.x0 + t0), b = Math.min(z.x1, C.x1 - t1);
      if (b > a) top.push([b, radiusAt(C.line, b) + z.t], [a, radiusAt(C.line, a) + z.t]);
    }
    top.push([C.x0 + t0, jf.flange.r1], [C.x0, jf.flange.r1]);
    const inner = C.line.filter(([x]) => x > C.x0 && x < C.x1);
    return revolve([[C.x0, C.ri], ...inner, [C.x1, radiusAt(C.line, C.x1)], ...top], 160);
  }), 'case', I, { figs: ['fan.case.'], about: 'One titanium shell, thick containment bands over each rotor and thin walls over the vanes.' });
  joint(cs, jf, (n) => ringLeaf(n, 'mating', 'Inlet adapter flange', C.x0 - t0, C.x0, C.ri, jf.flange.r1, 'case'), 'Joins the fan case to the inlet duct adapter ahead of it.');
  joint(cs, jr, (n) => ringLeaf(n, 'mating', 'Intermediate case flange', C.x1, C.x1 + t1, radiusAt(C.line, C.x1), jr.flange.r1, 'case'), 'Joins the fan case to the intermediate case behind it.');

  return { root, geos };
}
