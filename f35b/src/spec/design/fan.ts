// The fan module of the F135 reconstruction, sized from the cycle the way a designer would start:
// the annulus from the flow at a typical axial Mach number, velocity triangles at hub, mid and tip,
// blade counts from Lieblein's diffusion factor, camber from Carter's rule, discs from the burst
// rule, the shaft from its torque, bearings from ISO 281 and the case from blade containment.
// Every number it produces is a figure: an estimate, not manufacturer data.

import { Figures } from './figure';
import { rules } from './rules';
import { sectionArea } from './airfoil';
import { runCycle, flowFunction, type CycleResult } from '../../lab/cycle';
import { layout } from '../../lab/hardware';
import { R_AIR } from '../../lab/gas';
import { F135 } from '../cycle';
import { claim, si } from '../f35b';

const G = 1.4;
const CYC = ['fitted', 'mattingly'];

export interface Triangle {
  r: number; U: number; Cx: number; Ct: number;
  /** Relative speed and its angle from the axis; absolute speed and its angle. */
  W: number; beta: number; C: number; alpha: number;
  Mrel: number; M: number;
}
export interface Section {
  name: 'hub' | 'mid' | 'tip';
  s: number;
  inlet: Triangle;
  exit: Triangle;
  chord: number; tc: number;
  sigma: number; DF: number;
  incidence: number; deviation: number;
  kappa1: number; kappa2: number;
  camber: number; stagger: number;
}
export type RowKindF = 'igv' | 'rotor' | 'stator';
export interface FanRow {
  id: string; label: string; kind: RowKindF; stage: number;
  Z: number;
  /** Axial envelope, m from the first rotor's leading edge; xc is the stacking line. */
  x0: number; x1: number; xc: number; width: number;
  /** Hub and tip radius at the leading (rh0, rt) and trailing edge (rh1, rt1). */
  rh0: number; rh1: number; rt: number; rt1: number;
  sections: Section[];
  /** Mass of one blade or vane, and what it would be solid. */
  bladeMass: number; solidMass: number;
  /** Centrifugal pull of one blade at design speed, its root stress, its centre of mass radius. */
  pull: number; rootStress: number; rcg: number;
  /** Work done on the air, J/kg (rotors only). */
  work: number;
}
export interface Disc {
  stage: number; xc: number;
  ro: number; rimIn: number; rimW: number;
  webIn: number; webT: number;
  boreIn: number; boreW: number;
  mass: number; sigmaAvg: number; allowable: number; burstMargin: number;
}
export interface Shaft {
  ro: number; ri: number; torque: number;
  stubRo: number; stubRi: number; stubTorque: number;
  x0: number; x1: number; xStub: number; mass: number;
}
export interface Bearing {
  id: string; label: string; kind: 'roller' | 'ball';
  x: number; d: number; D: number; B: number; dm: number; Dw: number; Z: number; contact: number;
  DN: number; Fr: number; Fa: number;
  C?: number; P?: number; L10?: number;
}
export interface CaseZone { over: string; x0: number; x1: number; t: number; why: 'containment' | 'pressure' | 'gauge' }
/** The case: inner radius at the face, its inner wall line [x, r] following the tip line, and the wall zones. */
export interface FanCase { ri: number; line: [number, number][]; x0: number; x1: number; zones: CaseZone[]; mass: number }

export interface FanDesign {
  F: Figures;
  cycle: CycleResult;
  rt: number; omega: number; rpm: number;
  igv: FanRow; rotors: FanRow[]; stators: FanRow[];
  /** All rows front to back. */
  rows: FanRow[];
  discs: Disc[];
  shaft: Shaft;
  bearings: Bearing[];
  fanCase: FanCase;
  splitter: { x: number; r: number };
  nose: { x0: number; x1: number; r: number };
  /** Hub and tip lines of the gas path, front to back, [x, r]. */
  hub: [number, number][];
  tip: [number, number][];
  mass: number;
}

/** Radius of a [x, r] line at x, linear between points and flat beyond its ends. */
export function radiusAt(line: [number, number][], x: number): number {
  if (x <= line[0][0]) return line[0][1];
  for (let i = 1; i < line.length; i++) if (x <= line[i][0]) {
    const [x0, r0] = line[i - 1], [x1, r1] = line[i];
    return x1 - x0 < 1e-12 ? r1 : r0 + ((r1 - r0) * (x - x0)) / (x1 - x0);
  }
  return line[line.length - 1][1];
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const DEG = 180 / Math.PI;
const ceil5 = (m: number) => Math.ceil(m * 1000 / 5 - 1e-9) * 5 / 1000;

/** ISO 281 f_c for single-row radial and angular-contact ball bearings, against γ = Dw cos α / dm. */
const FC: [number, number][] = [[0.05, 46.7], [0.06, 49.1], [0.07, 51.1], [0.08, 52.8], [0.09, 54.3], [0.1, 55.5], [0.12, 57.5], [0.14, 58.8], [0.16, 59.6], [0.18, 59.9], [0.2, 59.9], [0.22, 59.6], [0.24, 59.0], [0.26, 58.2]];
export function fc(gam: number): number {
  if (gam <= FC[0][0]) return FC[0][1];
  for (let i = 1; i < FC.length; i++) if (gam <= FC[i][0]) {
    const [g0, f0] = FC[i - 1], [g1, f1] = FC[i];
    return f0 + ((f1 - f0) * (gam - g0)) / (g1 - g0);
  }
  return FC[FC.length - 1][1];
}

export function designFan(cycle: CycleResult = runCycle(F135())): FanDesign {
  const F = rules();
  const lay = layout(cycle);
  const s2 = cycle.st['2'], s13 = cycle.st['13'];

  // Cycle and layout inputs.
  const m = F.add('cyc.m', 'Engine air flow', cycle.airflow, '-', 'approx', CYC, 'The engine lab’s cycle at its F135 preset, sea-level static, kg/s.');
  F.add('cyc.Tt2', 'Fan face total temperature', s2.Tt, 'K', 'approx', CYC, 'Station 2 of the cycle.');
  F.add('cyc.pt2', 'Fan face total pressure', s2.pt, 'Pa', 'approx', CYC, 'Station 2 of the cycle, after the inlet loss.');
  F.add('cyc.Tt13', 'Fan exit total temperature', s13.Tt, 'K', 'approx', CYC, 'Station 13 of the cycle.');
  F.add('cyc.pt13', 'Fan exit total pressure', s13.pt, 'Pa', 'approx', CYC, 'Station 13 of the cycle.');
  F.add('cyc.Pfan', 'Fan shaft power', cycle.power.fan, 'W', 'approx', CYC, 'Fan work times air flow from the cycle.');
  F.add('cyc.bpr', 'Bypass ratio', cycle.inputs.bpr, '-', 'approx', CYC, 'The cycle preset, fitted to the published thrust and flow.');
  F.add('cyc.pt45', 'LP turbine inlet total pressure', cycle.st['45'].pt, 'Pa', 'approx', CYC, 'Station 45 of the cycle.');
  F.add('cyc.pt5', 'LP turbine exit total pressure', cycle.st['5'].pt, 'Pa', 'approx', CYC, 'Station 5 of the cycle.');
  const sp = claim('shaftPower');
  const Plift = F.add('cyc.Plift', 'Lift fan drive shaft power', si('shaftPower'), 'W', sp.grade, sp.sources, 'Published 29,000 shp taken off the front of the LP spool in STOVL mode.');
  const rt = F.add('lay.rTip', 'Fan tip radius', lay.ref, 'm', 'approx', [...CYC, 'saravanamuttoo'], 'Fan face area from the corrected flow at the axial Mach number and hub-to-tip ratio.');
  const Mx = F.v('machAxial');
  const Pfan = F.v('cyc.Pfan');

  const tipSpeed = F.v('tipSpeed');
  const omega = F.derive('fan.omega', 'LP spool design speed', tipSpeed / rt, 'rad/s', ['tipSpeed', 'lay.rTip'], 'ω = tip speed / tip radius.');
  const omMax = omega * F.v('maxSpeed');
  F.derive('fan.omegaMax', 'LP spool maximum permissible speed', omMax, 'rad/s', ['fan.omega', 'maxSpeed'], 'Design speed times the overspeed allowance.');
  F.derive('fan.rtFig', 'Fan tip diameter', 2 * rt, 'm', ['lay.rTip'], 'Twice the tip radius; compare 43 in published at the inlet.');

  // The flow at a fraction f of the way through the fan: total state interpolated geometrically,
  // annulus from the axial Mach number, the tip closing linearly to the exit rule.
  const tipExit = F.v('tipExit');
  const at = (f: number) => {
    const Tt = s2.Tt * (s13.Tt / s2.Tt) ** f, pt = s2.pt * (s13.pt / s2.pt) ** f;
    const A = (m * Math.sqrt(Tt)) / (pt * flowFunction(Mx, G, R_AIR));
    const rtf = rt * (1 - (1 - tipExit) * f);
    const rh = Math.sqrt(rtf * rtf - A / Math.PI);
    const T = Tt / (1 + ((G - 1) / 2) * Mx * Mx), a = Math.sqrt(G * R_AIR * T);
    const p = pt / (1 + ((G - 1) / 2) * Mx * Mx) ** (G / (G - 1));
    return { Tt, pt, A, rh, rt: rtf, T, a, Cx: Mx * a, p };
  };
  for (let i = 0; i <= 3; i++) {
    const s = at(i / 3);
    F.derive(`fan.f${i}.rt`, `Tip radius at fan station ${i}`, s.rt, 'm', ['lay.rTip', 'tipExit'], 'Face tip radius, closing linearly to the exit rule.');
    F.derive(`fan.f${i}.rh`, `Hub radius at fan station ${i}`, s.rh, 'm', [`fan.f${i}.rt`, 'machAxial', 'cyc.m', 'cyc.Tt2', 'cyc.pt2', 'cyc.Tt13', 'cyc.pt13'], 'r_h = √(r_t² − A/π), A = ṁ√Tt / (pt · flow function at the axial Mach number).');
    F.derive(`fan.f${i}.Cx`, `Axial velocity at fan station ${i}`, s.Cx, 'm/s', [`fan.f${i}.rh`], 'Axial Mach number times the speed of sound at the static temperature.');
    F.derive(`fan.f${i}.p`, `Static pressure at fan station ${i}`, s.p, 'Pa', [`fan.f${i}.rh`], 'Total pressure over the isentropic ratio at the axial Mach number.');
  }

  const tri = (r: number, U: number, Cx: number, Ct: number, a: number): Triangle => {
    const Wt = U - Ct;
    const W = Math.hypot(Cx, Wt), C = Math.hypot(Cx, Ct);
    return { r, U, Cx, Ct, W, beta: Math.atan2(Wt, Cx), C, alpha: Math.atan2(Ct, Cx), Mrel: W / a, M: C / a };
  };
  const carter = (b1: number, b2: number, sigma: number, inc: number) => {
    const mC = 0.23 + (b2 * DEG) / 500;
    const theta = (b1 - inc - b2) / (1 - mC / Math.sqrt(sigma));
    const dev = (mC * theta) / Math.sqrt(sigma);
    const k1 = b1 - inc, k2 = b2 - dev;
    return { incidence: inc, deviation: dev, kappa1: k1, kappa2: k2, camber: k1 - k2, stagger: (k1 + k2) / 2 };
  };
  const NAMES = ['hub', 'mid', 'tip'] as const, SPAN = [0, 0.5, 1];
  const k = F.v('workExp');
  const meanK = (rh: number, rt_: number) => (2 * (rt_ ** (k + 2) - rh ** (k + 2))) / ((k + 2) * (rt_ * rt_ - rh * rh));
  const ti = F.v('ti.rho');
  const tcAt = (s: number) => s <= 0.5 ? F.v('tcHub') + (F.v('tcMid') - F.v('tcHub')) * s * 2 : F.v('tcMid') + (F.v('tcTip') - F.v('tcMid')) * (s - 0.5) * 2;
  const taper = F.v('chordTaper');

  // Integrates a blade over its span: mass, pull and root stress.
  const integrate = (rh: number, rtip: number, chordAt: (s: number) => number, tc: (s: number) => number, hollow: (s: number) => number, w: number) => {
    const N = 60, h = rtip - rh, dr = h / N;
    let mass = 0, solid = 0, pull = 0;
    for (let j = 0; j < N; j++) {
      const s = (j + 0.5) / N, r = rh + s * h;
      const A = sectionArea(chordAt(s), tc(s));
      solid += ti * A * dr;
      mass += ti * A * hollow(s) * dr;
      pull += ti * A * hollow(s) * r * w * w * dr;
    }
    const A0 = sectionArea(chordAt(0), tc(0));
    return { mass, solid, pull, rootStress: pull / A0, rcg: w ? pull / (mass * w * w) : rh + h / 2 };
  };

  // Rotors.
  const rotors: FanRow[] = [];
  for (let i = 1; i <= 3; i++) {
    const a = at((i - 1) / 3), b = at(i / 3);
    const work = (Pfan / m) * (b.Tt - a.Tt) / (s13.Tt - s2.Tt);
    const span = (a.rt - a.rh + b.rt - b.rh) / 2;
    const cMean = span / F.v('arRotor'), cHub = cMean / (1 + (taper - 1) / 2);
    const chordAt = (s: number) => cHub * (1 + (taper - 1) * s);
    const pre = SPAN.map((s) => {
      const r1 = a.rh + s * (a.rt - a.rh), r2 = b.rh + s * (b.rt - b.rh);
      const dh = (work * r2 ** k) / meanK(b.rh, b.rt);
      const inlet = tri(r1, omega * r1, a.Cx, 0, a.a);
      const exit = tri(r2, omega * r2, b.Cx, dh / (omega * r2), b.a);
      const denom = F.v('dfRotor') - 1 + exit.W / inlet.W;
      if (denom <= 0) throw new Error(`Rotor ${i} at s=${s}: the diffusion limit cannot be met at any solidity`);
      const sigReq = ((r2 * exit.Ct - r1 * inlet.Ct) / ((r1 + r2) * inlet.W)) / denom;
      return { s, r1, r2, inlet, exit, sigReq, rm: (r1 + r2) / 2 };
    });
    let Z = 0;
    for (const p of pre) Z = Math.max(Z, (p.sigReq * 2 * Math.PI * p.rm) / chordAt(p.s));
    const tip = pre[2];
    Z = Math.ceil(Math.max(Z, (F.v('sigmaTipMin') * 2 * Math.PI * tip.rm) / chordAt(1)) - 1e-9);
    const sections: Section[] = pre.map((p, j) => {
      const chord = chordAt(p.s), sigma = (Z * chord) / (2 * Math.PI * p.rm);
      const DF = 1 - p.exit.W / p.inlet.W + (p.r2 * p.exit.Ct - p.r1 * p.inlet.Ct) / ((p.r1 + p.r2) * sigma * p.inlet.W);
      return { name: NAMES[j], s: p.s, inlet: p.inlet, exit: p.exit, chord, tc: tcAt(p.s), sigma, DF, ...carter(p.inlet.beta, p.exit.beta, sigma, F.v('incidence')) };
    });
    const width = Math.max(...sections.map((s) => s.chord * Math.cos(s.stagger)));
    const rhm = (a.rh + b.rh) / 2;
    const hollow = i === 1 ? (s: number) => 1 - F.v('hollow') * Math.min(1, Math.max(0, (s - 0.1) / 0.4)) : () => 1;
    const integ = integrate(rhm, (a.rt + b.rt) / 2, chordAt, tcAt, hollow, omega);
    rotors.push({ id: `R${i}`, label: `Fan rotor ${i}`, kind: 'rotor', stage: i, Z, x0: 0, x1: 0, xc: 0, width, rh0: a.rh, rh1: b.rh, rt: a.rt, rt1: b.rt, sections, bladeMass: integ.mass, solidMass: integ.solid, pull: integ.pull, rootStress: integ.rootStress, rcg: integ.rcg, work });
  }

  // Stators: constant annulus behind each rotor, turning the flow back to axial.
  const stators: FanRow[] = [];
  for (let i = 1; i <= 3; i++) {
    const b = at(i / 3), R = rotors[i - 1];
    const span = b.rt - b.rh, chord = Math.max(span / F.v('arStator'), F.v('statorChordMin'));
    const pre = SPAN.map((s, j) => {
      const inlet = { ...R.sections[j].exit, U: 0 };
      const C2 = inlet.C, C3 = b.Cx;
      const inTri = tri(inlet.r, 0, inlet.Cx, inlet.Ct, b.a);
      const exit = tri(inlet.r, 0, b.Cx, 0, b.a);
      const denom = F.v('dfStator') - 1 + C3 / C2;
      if (denom <= 0) throw new Error(`Stator ${i}: the diffusion limit cannot be met`);
      return { s, inlet: inTri, exit, sigReq: (inlet.Ct / (2 * C2)) / denom, r: inlet.r };
    });
    let Zf = 0;
    for (const p of pre) Zf = Math.max(Zf, (p.sigReq * 2 * Math.PI * p.r) / chord);
    Zf = Math.max(Zf, (F.v('sigmaStatorMin') * 2 * Math.PI * pre[1].r) / chord);
    let Z = Math.ceil(Zf - 1e-9);
    const next = rotors[i]?.Z ?? 1;
    while (gcd(Z, R.Z) !== 1 || gcd(Z, next) !== 1) Z++;
    const sections: Section[] = pre.map((p, j) => {
      const sigma = (Z * chord) / (2 * Math.PI * p.r);
      const DF = 1 - p.exit.C / p.inlet.C + p.inlet.Ct / (2 * sigma * p.inlet.C);
      return { name: NAMES[j], s: p.s, inlet: p.inlet, exit: p.exit, chord, tc: F.v('tcStator'), sigma, DF, ...carter(p.inlet.alpha, 0, sigma, F.v('incidence')) };
    });
    const width = Math.max(...sections.map((s) => s.chord * Math.cos(s.stagger)));
    const integ = integrate(b.rh, b.rt, () => chord, () => F.v('tcStator'), () => 1, 0);
    stators.push({ id: `S${i}`, label: `Fan stator ${i}`, kind: 'stator', stage: i, Z, x0: 0, x1: 0, xc: 0, width, rh0: b.rh, rh1: b.rh, rt: b.rt, rt1: b.rt, sections, bladeMass: integ.mass, solidMass: integ.solid, pull: 0, rootStress: 0, rcg: integ.rcg, work: 0 });
  }

  // Inlet guide vanes: no turning at the design point.
  const a0 = at(0);
  const igvChord = (rt - a0.rh) / F.v('igvAr');
  let Zi = Math.ceil((F.v('igvSolidity') * 2 * Math.PI * (a0.rh + rt) / 2) / igvChord - 1e-9);
  while (gcd(Zi, rotors[0].Z) !== 1) Zi++;
  const igvSections: Section[] = SPAN.map((s, j) => {
    const r = a0.rh + s * (rt - a0.rh), t = tri(r, 0, a0.Cx, 0, a0.a);
    return { name: NAMES[j], s, inlet: t, exit: t, chord: igvChord, tc: F.v('tcStator'), sigma: (Zi * igvChord) / (2 * Math.PI * r), DF: 0, incidence: 0, deviation: 0, kappa1: 0, kappa2: 0, camber: 0, stagger: 0 };
  });
  const igvInt = integrate(a0.rh, rt, () => igvChord, () => F.v('tcStator'), () => 1, 0);
  const igv: FanRow = { id: 'IGV', label: 'Inlet guide vanes', kind: 'igv', stage: 0, Z: Zi, x0: 0, x1: 0, xc: 0, width: igvChord, rh0: a0.rh, rh1: a0.rh, rt, rt1: rt, sections: igvSections, bladeMass: igvInt.mass, solidMass: igvInt.solid, pull: 0, rootStress: 0, rcg: igvInt.rcg, work: 0 };

  // Axial stacking, x = 0 at the first rotor's leading edge.
  const gap = F.v('gap');
  const rows = [igv, rotors[0], stators[0], rotors[1], stators[1], rotors[2], stators[2]];
  igv.x1 = -gap * igv.width; igv.x0 = igv.x1 - igv.width;
  for (let j = 1; j < rows.length; j++) {
    const r = rows[j], p = rows[j - 1];
    r.x0 = j === 1 ? 0 : p.x1 + gap * p.width;
    r.x1 = r.x0 + r.width;
  }
  for (const r of rows) r.xc = (r.x0 + r.x1) / 2;
  const S3 = stators[2];
  const splitter = { x: S3.x1 + gap * S3.width, r: Math.sqrt(S3.rh1 ** 2 + (S3.rt1 ** 2 - S3.rh1 ** 2) / (1 + F.v('cyc.bpr'))) };
  const noseLen = F.v('noseLength') * a0.rh;
  const nose = { x0: igv.x0 - noseLen, x1: igv.x0, r: a0.rh };

  // Shafts.
  const tau = (0.577 * F.v('in718.fty')) / F.v('shaftSF'), kk = F.v('shaftRatio');
  const dOut = (T: number) => ((16 * T) / (Math.PI * tau * (1 - kk ** 4))) ** (1 / 3);
  const T = (Pfan + Plift) / omega, Tstub = Plift / omega;
  const ro = dOut(T) / 2, stubRo = dOut(Tstub) / 2;

  // Discs (blisk hubs), each sized so the average hoop stress clears the burst rule.
  const allow = (F.v('utilization') * F.v('ti.ftu')) / F.v('burstRatio') ** 2;
  const discs: Disc[] = rotors.map((R) => {
    const ro_ = (R.rh0 + R.rh1) / 2;
    const hub = R.sections[0];
    const rimW = F.v('rimWidth') * hub.chord * Math.cos(hub.stagger);
    const rimIn = ro_ - F.v('rimDepth') * rimW, webT = F.v('webRatio') * rimW;
    const boreIn = ro + F.v('boreClear');
    const Fmax = R.pull * F.v('maxSpeed') ** 2;
    const parts = (sq: number): [number, number, number][] => [[rimW, rimIn, ro_], [webT, boreIn + sq, rimIn], [sq, boreIn, boreIn + sq]];
    const sigma = (sq: number) => {
      let N = R.Z * Fmax / (2 * Math.PI), A = 0;
      for (const [w, a, b] of parts(sq)) { N += ti * omMax * omMax * w * (b ** 3 - a ** 3) / 3; A += w * (b - a); }
      return N / A;
    };
    let lo = webT, hi = (rimIn - boreIn) * 0.95;
    if (sigma(hi) > allow) throw new Error(`Disc ${R.stage} cannot meet the burst rule`);
    if (sigma(lo) > allow) { for (let it = 0; it < 60; it++) { const mid = (lo + hi) / 2; if (sigma(mid) > allow) lo = mid; else hi = mid; } lo = hi; }
    const sq = lo, sAvg = sigma(sq);
    const mass = parts(sq).reduce((acc, [w, a, b]) => acc + ti * Math.PI * w * (b * b - a * a), 0);
    return { stage: R.stage, xc: R.xc, ro: ro_, rimIn, rimW, webIn: boreIn + sq, webT, boreIn, boreW: sq, mass, sigmaAvg: sAvg, allowable: allow, burstMargin: Math.sqrt((F.v('utilization') * F.v('ti.ftu')) / sAvg) };
  });

  // Bearings: No. 1 roller in the front frame on the drive stub, No. 2 ball thrust bearing in the fan rear frame.
  const rotorMass = rotors.reduce((acc, R) => acc + R.Z * R.bladeMass, 0) + discs.reduce((acc, d) => acc + d.mass, 0);
  const Fr = (rotorMass * 9.80665 * F.v('gLimit')) / 2;
  const fanThrust = rotors.reduce((acc, R) => { const a = at((R.stage - 1) / 3), b = at(R.stage / 3); return acc + (b.p - a.p) * Math.PI * (((a.rt + b.rt) / 2) ** 2 - ((R.rh0 + R.rh1) / 2) ** 2); }, 0);
  const lpt = lay.rows.filter((r) => r.kind === 'lpt');
  const lptArea = lpt.reduce((acc, r) => acc + Math.PI * (r.tip ** 2 - r.hub ** 2), 0) / Math.max(1, lpt.length);
  const lptThrust = (cycle.st['45'].pt - cycle.st['5'].pt) * lptArea;
  const Fa = Math.abs(fanThrust - lptThrust) * (1 - F.v('balanceShare'));
  const rpmMax = (omMax * 60) / (2 * Math.PI), rpm = (omega * 60) / (2 * Math.PI);
  const geom = (d: number, Dw: number) => {
    const h = Dw / F.v('ballFrac'), dm = d + h;
    return { h, dm, D: d + 2 * h, B: h, Z: Math.floor((Math.PI * dm) / (F.v('ballPitch') * Dw)) };
  };
  const rating = (Dw: number, Z: number, dm: number, al: number) => {
    const mm = Dw * 1000, gam = (Dw * Math.cos(al)) / dm;
    const base = F.v('isoBm') * fc(gam) * Math.cos(al) ** 0.7 * Z ** (2 / 3);
    return mm <= 25.4 ? base * mm ** 1.8 : base * 3.647 * mm ** 1.4;
  };
  const d1 = ceil5(2 * stubRo), Dw1 = F.v('ballFrac') * F.v('bearingSection') * d1, g1 = geom(d1, Dw1);
  const b1: Bearing = { id: 'B1', label: 'No. 1 bearing, cylindrical roller', kind: 'roller', x: igv.xc, d: d1, D: g1.D, B: g1.B, dm: g1.dm, Dw: Dw1, Z: g1.Z, contact: 0, DN: d1 * 1000 * rpmMax, Fr, Fa: 0 };
  const al = F.v('contact'), d2 = ceil5(2 * ro);
  let Dw2 = F.v('ballFrac') * F.v('bearingSection') * d2, b2: Bearing | null = null;
  for (let it = 0; it < 400; it++, Dw2 += 0.0005) {
    const g = geom(d2, Dw2), C = rating(Dw2, g.Z, g.dm, al);
    const P = Fa / Fr > F.v('isoE') ? F.v('isoX') * Fr + F.v('isoY') * Fa : Fr;
    const L10 = F.v('lifeFactor') * (C / P) ** 3 * 1e6 / (60 * rpm);
    b2 = { id: 'B2', label: 'No. 2 bearing, angular-contact ball thrust', kind: 'ball', x: splitter.x, d: d2, D: g.D, B: g.B, dm: g.dm, Dw: Dw2, Z: g.Z, contact: al, DN: d2 * 1000 * rpmMax, Fr, Fa, C, P, L10 };
    if (L10 >= F.v('bearingLife')) break;
  }
  const bearings = [b1, b2!];

  const shaftX1 = b2!.x + b2!.B;
  const shaft: Shaft = { ro, ri: kk * ro, torque: T, stubRo, stubRi: kk * stubRo, stubTorque: Tstub, x0: nose.x0, x1: shaftX1, xStub: rotors[0].x0, mass: 0 };
  shaft.mass = F.v('in718.rho') * Math.PI * ((shaft.x1 - shaft.xStub) * (ro * ro - shaft.ri ** 2) + (shaft.xStub - shaft.x0) * (stubRo * stubRo - shaft.stubRi ** 2));

  // Tip line: each row's tip from its leading to its trailing edge, flat across the gaps, then the
  // case wall one cold tip clearance outside it.
  const tip: [number, number][] = [];
  for (const r of rows) tip.push([r.x0, r.rt], [r.x1, r.rt1]);
  tip.push([splitter.x, S3.rt1]);
  const kc = 1 + F.v('tipClearance'), caseRi = rt * kc;

  // Fan case: containment over each rotor, pressure hoop elsewhere, never below the minimum gauge.
  const hoopAllow = F.v('ti.fty') / 1.5;
  const zones: CaseZone[] = rows.map((r, j) => {
    const x0 = j === 0 ? r.x0 : rows[j - 1].x1 + gap * rows[j - 1].width;
    const x1 = j === rows.length - 1 ? splitter.x : r.x1 + gap * r.width;
    const p = at(Math.max(0, r.stage) / 3).pt;
    const tP = (p * r.rt * kc) / hoopAllow;
    let t = Math.max(tP, F.v('caseGauge')), why: CaseZone['why'] = tP > F.v('caseGauge') ? 'pressure' : 'gauge';
    if (r.kind === 'rotor') {
      const tipS = r.sections[2];
      const E = 0.5 * r.bladeMass * (omMax * r.rcg) ** 2;
      const per = 2 * (tipS.chord + tipS.tc * tipS.chord);
      const tC = Math.sqrt((2 * F.v('containFrac') * E) / (F.v('ti.fsu') * per));
      if (tC > t) { t = tC; why = 'containment'; }
    }
    return { over: r.id, x0, x1, t, why };
  });
  const line: [number, number][] = [[zones[0].x0, caseRi], ...tip.map(([x, r]) => [x, r * kc] as [number, number])];
  const fanCase: FanCase = { ri: caseRi, line, x0: zones[0].x0, x1: splitter.x, zones, mass: zones.reduce((acc, z) => acc + ti * 2 * Math.PI * (radiusAt(line, (z.x0 + z.x1) / 2) + z.t / 2) * z.t * (z.x1 - z.x0), 0) };

  // Hub line.
  const hub: [number, number][] = [[nose.x0, 0]];
  for (let j = 0; j <= 16; j++) { const t = j / 16; hub.push([nose.x0 + noseLen * (1 - Math.cos((t * Math.PI) / 2)), a0.rh * Math.sin((t * Math.PI) / 2)]); }
  for (const r of rows) { hub.push([r.x0, r.rh0], [r.x1, r.rh1]); }
  hub.push([splitter.x, S3.rh1]);

  const mass = rows.reduce((acc, r) => acc + r.Z * r.bladeMass, 0) + discs.reduce((acc, d) => acc + d.mass, 0) + shaft.mass + fanCase.mass;
  const out: FanDesign = { F, cycle, rt, omega, rpm, igv, rotors, stators, rows, discs, shaft, bearings, fanCase, splitter, nose, hub, tip, mass };
  record(out);
  return out;
}

/** Records every result as a figure, with its parents, so the sheets can only print figures. */
function record(d: FanDesign) {
  const F = d.F;
  const flow = ['fan.omega', 'fan.f0.rh', 'fan.f1.rh', 'fan.f2.rh', 'fan.f3.rh', 'workExp', 'cyc.Pfan'];
  const geo = ['gap', 'arRotor', 'arStator', 'chordTaper'];
  for (const r of d.rows) {
    const P = `fan.${r.id}`;
    const rule = r.kind === 'rotor' ? ['dfRotor', 'sigmaTipMin', 'arRotor', 'chordTaper'] : r.kind === 'stator' ? ['dfStator', 'sigmaStatorMin', 'arStator', 'statorChordMin'] : ['igvSolidity', 'igvAr'];
    const zHow = r.kind === 'rotor' ? 'Most blades any section needs for its diffusion factor, or the tip solidity minimum, rounded up.'
      : r.kind === 'stator' ? 'Most vanes the diffusion factor or the mid-span minimum needs, then raised until it shares no factor with its rotors.'
      : 'Mid-span solidity rule, raised until it shares no factor with the first rotor.';
    F.derive(`${P}.Z`, `${r.label}: count`, r.Z, 'count', [...flow, ...rule], zHow);
    F.derive(`${P}.x0`, `${r.label}: leading edge station`, r.x0, 'm', [...flow, ...geo], 'Rows stacked from the first rotor leading edge with a gap of a quarter of the upstream axial chord.');
    F.derive(`${P}.x1`, `${r.label}: trailing edge station`, r.x1, 'm', [`${P}.x0`], 'Leading edge station plus the axial width.');
    F.derive(`${P}.width`, `${r.label}: axial width`, r.width, 'm', [`${P}.x0`], 'Largest chord times cos(stagger) over the span.');
    F.derive(`${P}.rh0`, `${r.label}: hub radius, leading edge`, r.rh0, 'm', flow, 'Hub line of the annulus at the row’s leading edge.');
    F.derive(`${P}.rh1`, `${r.label}: hub radius, trailing edge`, r.rh1, 'm', flow, 'Hub line of the annulus at the row’s trailing edge.');
    F.derive(`${P}.mass`, `${r.label}: mass of one`, r.bladeMass, 'kg', ['ti.rho', `${P}.Z`, 'tcHub', 'tcMid', 'tcTip', ...(r.id === 'R1' ? ['hollow'] : [])], 'Section area ⅔·t·c integrated over the span, titanium' + (r.id === 'R1' ? ', hollow above the root.' : '.'));
    if (r.kind === 'rotor') {
      F.derive(`${P}.work`, `${r.label}: work`, r.work, 'J/kg', ['cyc.Pfan', 'cyc.m', 'cyc.Tt2', 'cyc.Tt13'], 'Fan work shared by the stage’s total temperature rise.');
      F.derive(`${P}.pull`, `${r.label}: blade pull at design speed`, r.pull, 'N', [`${P}.mass`, 'fan.omega'], 'F = ρω²∫A r dr from root to tip.');
      F.derive(`${P}.rootStress`, `${r.label}: root stress at design speed`, r.rootStress, 'Pa', [`${P}.pull`], 'Pull over the solid root section.');
    }
    for (const s of r.sections) {
      const Q = `${P}.${s.name}`;
      const src = [`${P}.Z`, ...flow];
      F.derive(`${Q}.r1`, `${r.label}, ${s.name}: inlet radius`, s.inlet.r, 'm', flow, `Streamline at ${s.s * 100} % span.`);
      F.derive(`${Q}.r2`, `${r.label}, ${s.name}: exit radius`, s.exit.r, 'm', flow, `Streamline at ${s.s * 100} % span.`);
      F.derive(`${Q}.chord`, `${r.label}, ${s.name}: chord`, s.chord, 'm', [...geo, ...flow], r.kind === 'rotor' ? 'Mean span over aspect ratio, tapered linearly from hub to tip.' : 'Span over aspect ratio, constant chord.');
      F.derive(`${Q}.tc`, `${r.label}, ${s.name}: thickness to chord`, s.tc, '-', [r.kind === 'rotor' ? (s.name === 'hub' ? 'tcHub' : s.name === 'mid' ? 'tcMid' : 'tcTip') : 'tcStator'], 'Design rule.');
      F.derive(`${Q}.U`, `${r.label}, ${s.name}: blade speed at exit`, s.exit.U, 'm/s', flow, 'U = ωr.');
      F.derive(`${Q}.Ct2`, `${r.label}, ${s.name}: swirl at exit`, s.exit.Ct, 'm/s', flow, r.kind === 'rotor' ? 'Euler: Cθ2 = Δh/U2 with no swirl entering.' : 'Turned back to axial.');
      F.derive(`${Q}.beta1`, `${r.label}, ${s.name}: inlet flow angle`, r.kind === 'rotor' ? s.inlet.beta : s.inlet.alpha, 'rad', flow, r.kind === 'rotor' ? 'Relative flow angle from the axis, tan β = (U − Cθ)/Cx.' : 'Absolute flow angle from the axis, tan α = Cθ/Cx.');
      F.derive(`${Q}.beta2`, `${r.label}, ${s.name}: exit flow angle`, r.kind === 'rotor' ? s.exit.beta : s.exit.alpha, 'rad', flow, 'As at the inlet, at the exit.');
      F.derive(`${Q}.Mrel`, `${r.label}, ${s.name}: inlet Mach number`, r.kind === 'rotor' ? s.inlet.Mrel : s.inlet.M, '-', flow, r.kind === 'rotor' ? 'Relative inlet speed over the speed of sound.' : 'Absolute inlet speed over the speed of sound.');
      F.derive(`${Q}.sigma`, `${r.label}, ${s.name}: solidity`, s.sigma, '-', src, 'σ = Z·c / (2π r̄).');
      F.derive(`${Q}.DF`, `${r.label}, ${s.name}: diffusion factor`, s.DF, '-', [...src, r.kind === 'rotor' ? 'dfRotor' : 'dfStator'], 'Lieblein: DF = 1 − W2/W1 + Δ(rCθ)/((r1 + r2)σW1).');
      F.derive(`${Q}.camber`, `${r.label}, ${s.name}: camber`, s.camber, 'rad', [...src, 'incidence'], r.kind === 'igv' ? 'No turning at the design point.' : 'Carter: θ = (β1 − i − β2)/(1 − m/√σ), m = 0.23 + β2/500°.');
      F.derive(`${Q}.stagger`, `${r.label}, ${s.name}: stagger`, s.stagger, 'rad', [`${Q}.camber`], 'Mean of the metal angles at the edges.');
      F.derive(`${Q}.deviation`, `${r.label}, ${s.name}: deviation`, s.deviation, 'rad', [`${Q}.camber`], 'Carter: δ = mθ/√σ.');
    }
  }
  const s = d.shaft, sh = ['cyc.Pfan', 'cyc.Plift', 'fan.omega', 'in718.fty', 'shaftSF', 'shaftRatio'];
  F.derive('fan.shaft.torque', 'LP shaft torque, STOVL', s.torque, 'N m', ['cyc.Pfan', 'cyc.Plift', 'fan.omega'], 'Fan power plus lift fan drive power, over the spool speed.');
  F.derive('fan.shaft.ro', 'LP shaft outer radius', s.ro, 'm', sh, 'd = (16T / (πτ(1 − k⁴)))^⅓, τ = 0.577 Fty / SF, Inconel 718.');
  F.derive('fan.shaft.ri', 'LP shaft bore radius', s.ri, 'm', ['fan.shaft.ro', 'shaftRatio'], 'Outer radius times the bore ratio.');
  F.derive('fan.shaft.stubTorque', 'Drive stub torque', s.stubTorque, 'N m', ['cyc.Plift', 'fan.omega'], 'Lift fan drive power over the spool speed.');
  F.derive('fan.shaft.stubRo', 'Drive stub outer radius', s.stubRo, 'm', sh, 'Same rule as the LP shaft, for the stub torque.');
  F.derive('fan.shaft.stubRi', 'Drive stub bore radius', s.stubRi, 'm', ['fan.shaft.stubRo', 'shaftRatio'], 'Outer radius times the bore ratio.');
  F.derive('fan.shaft.mass', 'Shaft mass within the fan module', s.mass, 'kg', ['fan.shaft.ro', 'fan.shaft.stubRo', 'in718.rho'], 'Hollow tubes, Inconel 718.');
  for (const dd of d.discs) {
    const P = `fan.D${dd.stage}`, src = [`fan.R${dd.stage}.Z`, `fan.R${dd.stage}.pull`, 'ti.ftu', 'burstRatio', 'utilization', 'maxSpeed'];
    F.derive(`${P}.ro`, `Disc ${dd.stage}: rim outer radius`, dd.ro, 'm', [`fan.R${dd.stage}.rh0`, `fan.R${dd.stage}.rh1`], 'Mean hub radius under the blades.');
    F.derive(`${P}.rimIn`, `Disc ${dd.stage}: rim inner radius`, dd.rimIn, 'm', [`${P}.ro`, 'rimDepth', 'rimWidth'], 'Rim depth a fixed share of its width.');
    F.derive(`${P}.rimW`, `Disc ${dd.stage}: rim width`, dd.rimW, 'm', [`fan.R${dd.stage}.hub.chord`, 'rimWidth'], 'Hub axial chord times the rim rule.');
    F.derive(`${P}.webT`, `Disc ${dd.stage}: web thickness`, dd.webT, 'm', [`${P}.rimW`, 'webRatio'], 'Rim width times the web rule.');
    F.derive(`${P}.boreIn`, `Disc ${dd.stage}: bore radius`, dd.boreIn, 'm', ['fan.shaft.ro', 'boreClear'], 'LP shaft radius plus the bore clearance.');
    F.derive(`${P}.boreW`, `Disc ${dd.stage}: bore width and height`, dd.boreW, 'm', src, 'Smallest square bore (at least the web thickness) that holds the average hoop stress to the burst rule.');
    F.derive(`${P}.webIn`, `Disc ${dd.stage}: web inner radius`, dd.webIn, 'm', [`${P}.boreIn`, `${P}.boreW`], 'Top of the bore.');
    F.derive(`${P}.mass`, `Disc ${dd.stage}: mass`, dd.mass, 'kg', [`${P}.boreW`, 'ti.rho'], 'Rim, web and bore rings, titanium.');
    F.derive(`${P}.sigma`, `Disc ${dd.stage}: average hoop stress at maximum speed`, dd.sigmaAvg, 'Pa', src, 'σ = [ρω²Σ∫r²dA + Z·F/(2π)] / ΣA.');
    F.derive(`${P}.burst`, `Disc ${dd.stage}: burst speed over maximum speed`, dd.burstMargin, '-', [`${P}.sigma`], 'Burst at √(utilisation × UTS / σ) times the maximum speed; 33.27 asks 1.2.');
  }
  for (const b of d.bearings) {
    const P = `fan.${b.id}`, src = b.kind === 'ball' ? ['fan.shaft.ro', 'bearingLife', 'lifeFactor', 'balanceShare', 'contact', 'ballFrac', 'ballPitch', 'isoBm'] : ['fan.shaft.stubRo', 'bearingSection', 'ballFrac', 'ballPitch'];
    F.derive(`${P}.d`, `${b.label}: bore`, b.d, 'm', [b.kind === 'ball' ? 'fan.shaft.ro' : 'fan.shaft.stubRo'], 'Journal diameter rounded up to 5 mm.');
    F.derive(`${P}.Dw`, `${b.label}: ${b.kind === 'ball' ? 'ball' : 'roller'} diameter`, b.Dw, 'm', src, b.kind === 'ball' ? 'Smallest ball, in 0.5 mm steps, that gives the design life.' : 'Section height rule times the rolling element share.');
    F.derive(`${P}.D`, `${b.label}: outside diameter`, b.D, 'm', [`${P}.Dw`, 'ballFrac'], 'Bore plus two section heights.');
    F.derive(`${P}.B`, `${b.label}: width`, b.B, 'm', [`${P}.Dw`, 'ballFrac'], 'Width equal to the section height.');
    F.derive(`${P}.Z`, `${b.label}: rolling elements`, b.Z, 'count', [`${P}.Dw`, 'ballPitch'], 'As many as fit the pitch circle at the pitch rule.');
    F.derive(`${P}.DN`, `${b.label}: DN at maximum speed`, b.DN, '-', [`${P}.d`, 'fan.omegaMax', 'dnLimit'], 'Bore in mm times maximum rpm.');
    F.derive(`${P}.Fr`, `${b.label}: radial load`, b.Fr, 'N', ['gLimit', 'fan.R1.mass', 'fan.D1.mass'], 'Half the fan rotor weight at the manoeuvre load factor.');
    if (b.kind === 'ball') {
      F.derive(`${P}.Fa`, `${b.label}: axial load`, b.Fa, 'N', ['fan.f0.p', 'fan.f3.p', 'cyc.pt45', 'cyc.pt5', 'balanceShare'], 'Fan rotor pressure thrust less the LP turbine’s, after the balance piston.');
      F.derive(`${P}.C`, `${b.label}: basic dynamic load rating`, b.C!, 'N', [`${P}.Dw`, `${P}.Z`, 'isoBm', 'contact'], 'ISO 281: C = b_m f_c (cos α)^0.7 Z^⅔ Dw^1.8.');
      F.derive(`${P}.P`, `${b.label}: equivalent load`, b.P!, 'N', [`${P}.Fa`, `${P}.Fr`, 'isoX', 'isoY', 'isoE'], 'P = X Fr + Y Fa.');
      F.derive(`${P}.L10`, `${b.label}: adjusted L10 life`, b.L10!, 'h', [`${P}.C`, `${P}.P`, 'lifeFactor'], 'L = a (C/P)³ · 10⁶ / (60 n).');
    }
  }
  for (const z of d.fanCase.zones) F.derive(`fan.case.${z.over}.t`, `Fan case wall over ${z.over}`, z.t, 'm', z.why === 'containment' ? [`fan.${z.over}.mass`, 'fan.omegaMax', 'ti.fsu', 'containFrac'] : z.why === 'pressure' ? ['cyc.pt13', 'ti.fty'] : ['caseGauge'],
    z.why === 'containment' ? 'Shear plug: t = √(2 k E / (Fsu · perimeter)), E the released blade’s energy at maximum speed.' : z.why === 'pressure' ? 'Pressure hoop: t = p r / (Fty / 1.5).' : 'Minimum gauge.');
  F.derive('fan.case.ri', 'Fan case inner radius', d.fanCase.ri, 'm', ['lay.rTip', 'tipClearance'], 'Tip radius plus the cold tip clearance.');
  F.derive('fan.case.mass', 'Fan case mass', d.fanCase.mass, 'kg', d.fanCase.zones.map((z) => `fan.case.${z.over}.t`), 'Titanium shell, wall by zone.');
  F.derive('fan.split.x', 'Splitter lip station', d.splitter.x, 'm', ['fan.S3.x1', 'gap'], 'One gap behind the last stator.');
  F.derive('fan.split.r', 'Splitter lip radius', d.splitter.r, 'm', ['fan.f3.rh', 'cyc.bpr', 'lay.rTip'], 'Divides the fan exit annulus in the bypass ratio.');
  F.derive('fan.nose.x0', 'Nose fairing tip station', d.nose.x0, 'm', ['fan.IGV.x0', 'noseLength', 'fan.f0.rh'], 'Elliptic fairing ahead of the guide vanes.');
  F.derive('fan.mass', 'Fan module mass', d.mass, 'kg', ['fan.R1.mass', 'fan.D1.mass', 'fan.case.mass', 'fan.shaft.mass'], 'Blades, vanes, discs, shaft and case; frames, actuators and fasteners not counted.');
  F.derive('fan.rpm', 'LP spool design speed', d.omega, 'rad/s', ['fan.omega'], 'As ω, shown in rpm.');
}
