// The small parts of the fan module, for the 3D explorer: bolted joints (bolts, nuts, flanges),
// drum arms, stator inner shrouds, and bearing races and cages. Each is sized
// from the fan design by a stated rule; every result is a figure.
//
// Rotor joints carry torque through fitted bolts in shear, the usual practice on bolted rotor
// drums. Case flanges are held shut by bolt preload against the pressure inside the case.

import { radiusAt, type FanDesign, type Bearing } from './fan';

export interface BoltSize {
  name: string;
  /** Nominal diameter, thread pitch, tensile stress area, width across flats, head and nut height. */
  d: number; pitch: number; As: number; s: number; k: number; nutH: number;
}

const mm = 1e-3;
const size = (name: string, d: number, p: number, s: number, k: number, m: number): BoltSize => ({
  name, d: d * mm, pitch: p * mm, As: (Math.PI / 4) * ((d - 0.9382 * p) * mm) ** 2, s: s * mm, k: k * mm, nutH: m * mm,
});
/** ISO 261 coarse threads with ISO 4014 heads and ISO 4032 nuts: d, P, s, k, m in mm. */
export const METRIC: BoltSize[] = [
  size('M5', 5, 0.8, 8, 3.5, 4.7),
  size('M6', 6, 1, 10, 4, 5.2),
  size('M8', 8, 1.25, 13, 5.3, 6.8),
  size('M10', 10, 1.5, 16, 6.4, 8.4),
  size('M12', 12, 1.75, 18, 7.5, 10.8),
  size('M14', 14, 2, 21, 8.8, 12.8),
  size('M16', 16, 2, 24, 10, 14.8),
];

export interface Joint {
  id: string; label: string; kind: 'rotor' | 'case';
  /** Joint plane station, bolt circle radius, bolt count and size. */
  x: number; rbc: number; n: number; size: BoltSize;
  /** Torque (rotor joints, N m) or separating force (case flanges, N). */
  load: number;
  /** Flange ring: radial extent and the thickness of one flange. */
  flange: { r0: number; r1: number; t: number };
  /** Radial room the flange must stay inside. */
  fits: [number, number];
  grip: number; boltL: number;
}
export interface Ring { r0: number; r1: number; x0: number; x1: number }
export interface BearingParts {
  src: Bearing;
  innerRace: Ring; outerRace: Ring; cage: Ring;
  /** Rolling element length along the axis (rollers), or the ball diameter. */
  elementL: number;
}
export interface Shroud extends Ring { row: string }
export interface Arm { joint: string; x0: number; x1: number; r: number; t: number }
/** A drive cone: a conical shell from a rotor joint's bolt circle down to a shaft. */
export interface Cone { joint: string; label: string; x0: number; r0: number; x1: number; r1: number; t: number }

export interface FanParts {
  joints: Joint[];
  bearings: BearingParts[];
  shrouds: Shroud[];
  arms: Arm[];
  cones: Cone[];
}

/** Figures each rotor bolt circle is placed between. */
const RBC_FROM: Record<string, string[]> = { J0: ['fan.D1.boreIn', 'fan.D1.webIn'], J12: ['fan.D1.webIn', 'fan.D1.rimIn'], J23: ['fan.D2.webIn', 'fan.D3.webIn', 'fan.D3.rimIn'], J3: ['fan.D3.webIn', 'fan.D3.rimIn'] };
const ceil4 = (n: number) => Math.ceil(n / 4 - 1e-9) * 4;
const ceil2mm = (m: number) => Math.ceil(m / 0.002 - 1e-9) * 0.002;

export function designFanParts(fan: FanDesign): FanParts {
  const F = fan.F;
  const A = (id: string, label: string, v: number, unit: '-' | 'm' | 'count', how: string) => F.all.has(id) ? F.v(id) : F.add(id, label, v, unit, 'approx', ['shigley'], how);
  A('preload', 'Bolt preload over proof load', 0.75, '-', 'Shigley: 75 % of proof load for reusable joints.');
  A('proofRatio', 'Bolt proof strength over yield strength', 0.85, '-', 'Shigley: proof strength is about 85–90 % of the yield strength.');
  A('jointSF', 'Bolted joint safety factor against separation', 2, '-', 'The flange stays shut at twice the separating load.');
  A('boltSpacingMin', 'Smallest bolt spacing over diameter', 2.5, '-', 'Room for the wrench socket between neighbouring heads.');
  A('boltSpacingMax', 'Largest bolt spacing over diameter', 6, '-', 'Beyond about six diameters a flange gaps between bolts and leaks.');
  A('edge', 'Flange edge distance over bolt diameter', 1.5, '-', 'Shigley: at least 1.5 d from the hole centre to the edge.');
  A('flangeT', 'Flange thickness over bolt diameter', 1, '-', 'A flange about as thick as its bolt.');
  A('boltMin', 'Smallest flange bolt', 6 * mm, 'm', 'Smaller bolts are easily over-torqued in service.');
  A('cageT', 'Bearing cage section over rolling element diameter', 0.2, '-', 'A machined cage rides at the pitch circle, much thinner than the elements.');
  A('cageW', 'Bearing cage width over bearing width', 0.8, '-', 'The cage sits between the race shoulders.');
  A('rollerL', 'Roller length over roller diameter', 1, '-', 'Cylindrical main-shaft rollers are about as long as they are wide.');
  A('shroudT', 'Stator inner shroud depth over hub chord', 0.12, '-', 'The shroud ring ties the vane roots and carries the abradable seal land.');
  A('armT', 'Drum arm thickness over disc web thickness', 0.6, '-', 'The arm carries torque and the seal teeth, not the blade pull.');

  const tau = (0.577 * F.v('in718.fty')) / F.v('shaftSF');
  const Fi = (s: BoltSize) => F.v('preload') * F.v('proofRatio') * F.v('in718.fty') * s.As;
  const om = fan.omega, m = F.v('cyc.m'), Plift = F.v('cyc.Plift');
  const [D1, D2, D3] = fan.discs;
  const w = fan.rotors.map((r) => r.work);

  /** Smallest size whose bolt count meets the load, the spacing limits and the flange room. */
  const pick = (id: string, rbc: (s: BoltSize) => number, need: (s: BoltSize, r: number) => number, fits: (s: BoltSize, r: number) => boolean, from = 0) => {
    for (const s of METRIC.slice(from)) {
      const r = rbc(s), circ = 2 * Math.PI * r;
      const n = ceil4(Math.max(need(s, r), circ / (F.v('boltSpacingMax') * s.d)));
      if (n * F.v('boltSpacingMin') * s.d <= circ && fits(s, r)) return { s, r, n };
    }
    throw new Error(`Joint ${id}: no bolt size fits`);
  };
  const edge = F.v('edge'), ft = F.v('flangeT');
  const from = METRIC.findIndex((s) => s.d >= F.v('boltMin') - 1e-12);

  const joints: Joint[] = [];
  const rotorJoint = (id: string, label: string, x: number, T: number, lo: number, hi: number) => {
    const p = pick(id, () => (lo + hi) / 2, (s, r) => T / (r * tau * (Math.PI / 4) * s.d ** 2), (s, r) => r - edge * s.d >= lo && r + edge * s.d <= hi, from);
    const t = ft * p.s.d, grip = 2 * t;
    joints.push({ id, label, kind: 'rotor', x, rbc: p.r, n: p.n, size: p.s, load: T, flange: { r0: p.r - edge * p.s.d, r1: p.r + edge * p.s.d, t }, fits: [lo, hi], grip, boltL: ceil2mm(grip + p.s.nutH + 2 * p.s.pitch) });
  };
  rotorJoint('J0', 'Drive stub to disc 1', D1.xc - D1.boreW / 2, Plift / om, D1.boreIn, D1.webIn);
  rotorJoint('J12', 'Disc 1 to disc 2', (D1.xc + D2.xc) / 2, (Plift + m * w[0]) / om, Math.max(D1.webIn, D2.webIn), Math.min(D1.rimIn, D2.rimIn));
  rotorJoint('J23', 'Disc 2 to disc 3', (D2.xc + D3.xc) / 2, (Plift + m * (w[0] + w[1])) / om, Math.max(D2.webIn, D3.webIn), Math.min(D2.rimIn, D3.rimIn));
  // The disc 3 bore ring is too shallow for a bolt row, so the drive cone bolts to the web face.
  rotorJoint('J3', 'Drive cone to LP shaft', D3.xc + D3.webT / 2, fan.shaft.torque, D3.webIn, D3.rimIn);

  const C = fan.fanCase, ri = C.ri;
  const Fsep = (F.v('cyc.pt13') - F.v('cyc.pt2')) * Math.PI * ri * ri;
    const caseJoint = (id: string, label: string, x: number, wall: number) => {
    const rx = radiusAt(C.line, x);
    const p = pick(id, (s) => rx + wall + edge * s.d, (s) => (F.v('jointSF') * Fsep) / Fi(s), () => true, from);
    const t = ft * p.s.d, grip = 2 * t;
    joints.push({ id, label, kind: 'case', x, rbc: p.r, n: p.n, size: p.s, load: Fsep, flange: { r0: rx, r1: p.r + edge * p.s.d, t }, fits: [rx, Infinity], grip, boltL: ceil2mm(grip + p.s.nutH + 2 * p.s.pitch) });
  };
  caseJoint('JCF', 'Fan case front flange', C.x0, C.zones[0].t);
  caseJoint('JCR', 'Fan case rear flange', C.x1, C.zones[C.zones.length - 1].t);

  const bearings: BearingParts[] = fan.bearings.map((b) => {
    const rm = b.dm / 2, ct = F.v('cageT') * b.Dw, cw = F.v('cageW') * b.B;
    return {
      src: b,
      innerRace: { r0: b.d / 2, r1: rm - b.Dw / 2, x0: b.x - b.B / 2, x1: b.x + b.B / 2 },
      outerRace: { r0: rm + b.Dw / 2, r1: b.D / 2, x0: b.x - b.B / 2, x1: b.x + b.B / 2 },
      cage: { r0: rm - ct / 2, r1: rm + ct / 2, x0: b.x - cw / 2, x1: b.x + cw / 2 },
      elementL: b.kind === 'roller' ? F.v('rollerL') * b.Dw : b.Dw,
    };
  });

  const shrouds: Shroud[] = fan.stators.map((r) => {
    const r1 = Math.min(r.rh0, r.rh1);
    return { row: r.id, x0: r.x0, x1: r.x1, r1, r0: r1 - F.v('shroudT') * r.sections[0].chord };
  });

  const arms: Arm[] = ([['J12', D1, D2], ['J23', D2, D3]] as const).map(([id, a, b]) => ({
    joint: id, x0: a.xc + a.webT / 2, x1: b.xc - b.webT / 2, r: joints.find((q) => q.id === id)!.rbc, t: F.v('armT') * Math.min(a.webT, b.webT),
  }));

  // The front cone carries the lift fan drive forward to the stub through bearing 1; the rear cone
  // takes the whole fan torque down to the LP shaft just ahead of bearing 2.
  const J0 = joints[0], J3 = joints[3], [B1, B2] = fan.bearings, S = fan.shaft;
  const cones: Cone[] = [
    { joint: 'J0', label: 'Front drive cone', x0: J0.x - J0.flange.t, r0: J0.rbc, x1: B1.x + B1.B, r1: S.stubRo, t: F.v('armT') * D1.webT },
    { joint: 'J3', label: 'Rear drive cone', x0: J3.x + J3.flange.t, r0: J3.rbc, x1: B2.x - B2.B, r1: S.ro, t: F.v('armT') * D3.webT },
  ];

  const parts = { joints, bearings, shrouds, arms, cones };
  record(fan, parts);
  return parts;
}

function record(fan: FanDesign, p: FanParts) {
  const F = fan.F;
  for (const j of p.joints) {
    const P = `fan.${j.id}`;
    if (F.all.has(`${P}.n`)) return;
    const rot = j.kind === 'rotor';
    const loadFrom = rot ? ['cyc.Pfan', 'cyc.Plift', 'cyc.m', 'fan.omega'] : ['cyc.pt13', 'cyc.pt2', 'fan.case.ri'];
    F.derive(`${P}.load`, `${j.label}: ${rot ? 'torque' : 'separating force'}`, j.load, rot ? 'N m' : 'N', loadFrom,
      rot ? 'Lift fan drive torque plus the work of the rotor stages ahead of the joint, over ω.' : 'Fan exit over fan face pressure on the case bore area, the worst case for either flange.');
    F.derive(`${P}.rbc`, `${j.label}: bolt circle radius`, j.rbc, 'm', rot ? RBC_FROM[j.id] : ['fan.case.ri', 'edge'],
      rot ? 'Middle of the radial room the flange has on the disc.' : 'Case bore plus the wall plus one edge distance.');
    F.derive(`${P}.d`, `${j.label}: bolt size ${j.size.name}`, j.size.d, 'm', [`${P}.load`, `${P}.rbc`, 'boltSpacingMin', 'boltSpacingMax', 'edge', ...(rot ? ['in718.fty', 'shaftSF', 'boltMin'] : ['preload', 'proofRatio', 'jointSF', 'boltMin'])],
      'Smallest ISO metric size whose bolt count meets the load inside the spacing limits and the flange room.', { sources: ['iso-metric'] });
    F.derive(`${P}.n`, `${j.label}: bolt count`, j.n, 'count', [`${P}.d`],
      rot ? 'Fitted bolts in shear: n ≥ T / (r τ πd²/4), τ = 0.577 Fty / SF; no fewer than the sealing spacing allows; a multiple of 4.' : 'n ≥ SF · F / Fi with Fi = 0.75 × proof load; no fewer than the sealing spacing allows; a multiple of 4.');
    F.derive(`${P}.t`, `${j.label}: flange thickness`, j.flange.t, 'm', [`${P}.d`, 'flangeT'], 'Bolt diameter times the flange rule.');
    F.derive(`${P}.boltL`, `${j.label}: bolt length`, j.boltL, 'm', [`${P}.t`], 'Two flanges, the nut and two thread pitches, rounded up to 2 mm.', { sources: ['iso-metric'] });
  }
  for (const b of p.bearings) {
    const P = `fan.${b.src.id}`;
    F.derive(`${P}.cageT`, `${b.src.label}: cage section`, b.cage.r1 - b.cage.r0, 'm', [`${P}.Dw`, 'cageT'], 'Element diameter times the cage rule.');
    F.derive(`${P}.cageW`, `${b.src.label}: cage width`, b.cage.x1 - b.cage.x0, 'm', [`${P}.B`, 'cageW'], 'Bearing width times the cage rule.');
    F.derive(`${P}.raceIn`, `${b.src.label}: inner race section`, b.innerRace.r1 - b.innerRace.r0, 'm', [`${P}.d`, `${P}.Dw`], 'From the bore to the bottom of the rolling path.');
    F.derive(`${P}.raceOut`, `${b.src.label}: outer race section`, b.outerRace.r1 - b.outerRace.r0, 'm', [`${P}.D`, `${P}.Dw`], 'From the top of the rolling path to the outside diameter.');
  }
  for (const s of p.shrouds) F.derive(`fan.${s.row}.shroud`, `${s.row}: inner shroud depth`, s.r1 - s.r0, 'm', [`fan.${s.row}.hub.chord`, 'shroudT'], 'Hub chord times the shroud rule.');
  for (const c of p.cones) F.derive(`fan.${c.joint}.cone`, `${c.label}: wall`, c.t, 'm', [c.joint === 'J0' ? 'fan.D1.webT' : 'fan.D3.webT', 'armT'], 'Disc web thickness times the arm rule.');
  for (const a of p.arms) F.derive(`fan.${a.joint}.arm`, `Drum arm at ${a.joint}: thickness`, a.t, 'm', ['fan.D1.webT', 'armT'], 'Thinner disc web times the arm rule.');
}
