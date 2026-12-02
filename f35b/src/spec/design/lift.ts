// The Rolls-Royce LiftSystem for the reconstruction: the two-stage counter-rotating lift fan and its
// vane box, the driveshaft from the front of the LP spool, the clutch and bevel gearbox, the
// three-bearing swivel module (3BSM) and the roll posts. The published figures (fan diameter,
// thrust, shaft power, swivel angle, roll post thrust) come from the claims; everything else is a
// typical-practice rule or derived from those, and graded so.

import type { EngineDesign } from './engine';
import { claim, si, ROLL_POSTS } from '../f35b';
import { DETAIL, LAYOUT } from '../geometry';

export interface LiftStage { id: string; label: string; y0: number; y1: number; Z: number; chord: number; spin: 1 | -1 }
export interface LiftDesign {
  fan: {
    rt: number; rh: number; omega: number; stages: LiftStage[];
    /** Bellmouth lip radius over the inlet, case wall, hub (gearbox housing) and vane box below. */
    lip: number; caseT: number; hub: { r: number; y0: number; y1: number };
    vab: { n: number; y0: number; y1: number; chord: number };
  };
  gear: { ratio: number; rp: number; rg: number };
  clutch: { ro: number; ri: number; faces: number; plates: number; plateT: number };
  shaft: { ro: number; ri: number; L: number };
  /** Bearing stations along the duct from the engine flange, duct radius, oblique cut angle. */
  swivel: { j: [number, number, number]; r: number; alpha: number; exitL: number };
  rollPost: { A: number; d: number; V: number; rho: number; p: number; p0: number };
}

/** Unit direction of the 3BSM exit after the rear two segments each turn half a revolution about
 *  their oblique bearings, cut at ±alpha to the duct axis (x aft, y up). */
export function swivelExit(alpha: number): [number, number] {
  const refl = (n: [number, number], d: [number, number]): [number, number] => { const k = 2 * (n[0] * d[0] + n[1] * d[1]); return [k * n[0] - d[0], k * n[1] - d[1]]; };
  const n2: [number, number] = [Math.cos(alpha), -Math.sin(alpha)], n3: [number, number] = [Math.cos(alpha), Math.sin(alpha)];
  const d1 = refl(n2, [1, 0]);
  const n3b = refl(n2, n3);
  return refl(n3b, d1);
}
/** The bend the 3BSM gives at a cut angle, rad, from the axis towards the ground. */
export const swivelBend = (alpha: number) => { const d = swivelExit(alpha); return Math.atan2(-d[1], d[0]); };

export function designLift(e: EngineDesign): LiftDesign {
  const F = e.fan.F, cyc = e.fan.cycle;
  const A = (id: string, label: string, v: number, unit: Parameters<typeof F.add>[3], sources: string[], how: string) => (F.all.has(id) ? F.v(id) : F.add(id, label, v, unit, 'approx', sources, how));
  const D = (id: string, label: string, v: number, unit: Parameters<typeof F.add>[3], from: string[], how: string) => (F.all.has(id) ? F.v(id) : F.derive(id, label, v, unit, from, how));
  const C = (id: string, fid: string, unit: Parameters<typeof F.add>[3]) => {
    const c = claim(id);
    return F.all.has(fid) ? F.v(fid) : F.add(fid, c.label, si(id), unit, c.grade, c.sources, c.shown);
  };

  // Published figures.
  const Dia = C('fanDia', 'lift.fan.D', 'm'), T = C('fanThrust', 'lift.fan.T', 'N'), P = C('shaftPower', 'lift.P', 'W');
  const bend = C('swivel', 'lift.swivel', 'rad'), Troll = C('rollPost', 'lift.roll.T', 'N');
  C('swivelTime', 'lift.swivelTime', 's');

  // Typical-practice rules. None is a LiftSystem figure.
  A('lift.rule.hubTip', 'Lift fan hub-to-tip ratio', 0.45, '-', ['mattingly'], 'A deep hub houses the gearbox and the clutch.');
  A('lift.rule.tip', 'Lift fan tip speed', 400, 'm/s', ['mattingly', 'dixon'], 'Counter-rotating stages share the work, so each runs a subsonic-to-transonic tip.');
  A('lift.rule.ar', 'Lift fan blade aspect ratio', 2.2, '-', ['mattingly'], 'Between a core compressor blade and a wide-chord fan blade.');
  A('lift.rule.solidity', 'Lift fan mid-span solidity', 1.1, '-', ['dixon'], 'Around 1, enough to guide the flow at a modest pressure ratio.');
  A('lift.rule.vabDepth', 'Vane box depth over fan tip radius', 0.5, '-', ['codeone', 'fitted'], 'Deep enough for the louvres to turn the jet aft in transition; fitted to photographs.');
  A('lift.rule.equalCuts', 'Oblique bearing cut angles equal', 1, '-', ['fitted'], 'The two oblique bearings are taken to be cut at the same angle; the real split is not published.');
  A('lift.rule.vab', 'Vane box louvres', 10, 'count', ['codeone', 'fitted'], 'Counted from public photographs of the vane box, which shows about ten louvres.');
  A('lift.rule.proof', 'Drive proof factor', 1.5, '-', ['shigley'], 'Shafts and clutches sized for 1.5 times their working torque.');
  A('lift.rule.tube', 'Driveshaft bore over outside radius', 0.85, '-', ['shigley'], 'A thin-walled tube carries torque for the least weight.');
  A('lift.rule.mu', 'Clutch friction coefficient', 0.3, '-', ['shigley'], 'Dry carbon friction pairs run about 0.3.');
  A('lift.rule.clutchP', 'Clutch face pressure', 1.0e6, 'Pa', ['shigley'], 'Around 1 MPa keeps the wear rate of a dry plate clutch down.');
  A('lift.rule.clutchRo', 'Clutch plate outside radius', 0.15, 'm', ['fitted'], 'Sized to sit in the lift fan hub ahead of the gearbox.');
  A('lift.rule.clutchRi', 'Clutch plate inside over outside radius', 1 / Math.sqrt(3), '-', ['shigley'], 'Under uniform wear a plate carries the most torque at ri = ro/√3.');
  A('lift.rule.plateT', 'Clutch plate thickness', 0.008, 'm', ['shigley'], 'A carbon friction disc with its steel core.');
  A('lift.rule.pinion', 'Bevel pinion pitch radius', 0.08, 'm', ['shigley'], 'Large enough for the input torque at a typical face width.');
  F.all.has('lift.rho0') || F.add('lift.rho0', 'Sea-level air density', 1.225, 'kg/m3', 'official', ['ussa1976'], 'US Standard Atmosphere 1976 at sea level.');
  A('lift.layout.L', 'Driveshaft length', LAYOUT.engineFace.s - LAYOUT.liftFan.s, 'm', ['fitted', 'jpo-views'], 'Engine face station less the lift fan station, on the three-view.');

  // Lift fan: annulus, speed, two rotor rows stacked down the axis, the vane box below.
  const rt = Dia / 2, rh = rt * F.v('lift.rule.hubTip');
  const omega = D('lift.fan.omega', 'Lift fan speed', F.v('lift.rule.tip') / rt, 'rad/s', ['lift.rule.tip', 'lift.fan.D'], 'Tip speed over tip radius.');
  const Aann = Math.PI * (rt * rt - rh * rh);
  D('lift.FM', 'Lift fan figure of merit', T ** 1.5 / (P * Math.sqrt(2 * F.v('lift.rho0') * Aann)), '-', ['lift.fan.T', 'lift.P', 'lift.fan.D', 'lift.rule.hubTip', 'lift.rho0'],
    'Ideal actuator-disc power for the thrust over the shaft power: T^1.5 / (P √(2ρA)). Below one, as any real fan.');
  const h = rt - rh, chord = h / F.v('lift.rule.ar'), rm = (rt + rh) / 2;
  const Z1 = Math.round((F.v('lift.rule.solidity') * 2 * Math.PI * rm) / chord), Z2 = Z1 + 2;
  const gap = 0.25 * chord;
  const stages: LiftStage[] = [
    { id: 'LF1', label: 'Lift fan rotor 1', y0: -0.08, y1: -0.08 - chord, Z: Z1, chord, spin: 1 },
    { id: 'LF2', label: 'Lift fan rotor 2', y0: -0.08 - chord - gap, y1: -0.08 - 2 * chord - gap, Z: Z2, chord, spin: -1 },
  ];
  for (const s of stages) {
    D(`lift.${s.id}.Z`, `${s.label}: blades`, s.Z, 'count', ['lift.rule.solidity', 'lift.rule.ar', 'lift.fan.D', 'lift.rule.hubTip'], s.id === 'LF1' ? 'Mid-span solidity times circumference over chord.' : 'Two more than rotor 1, so the rotors’ blade passing tones differ.');
    D(`lift.${s.id}.chord`, `${s.label}: chord`, chord, 'm', ['lift.rule.ar', 'lift.fan.D', 'lift.rule.hubTip'], 'Blade height over the aspect ratio.');
  }
  D('lift.fan.rh', 'Lift fan hub radius', rh, 'm', ['lift.fan.D', 'lift.rule.hubTip'], 'Tip radius times the hub-to-tip ratio.');
  const vabY0 = stages[1].y1 - gap, vabY1 = vabY0 - F.v('lift.rule.vabDepth') * rt;
  D('lift.vab.depth', 'Vane box depth', vabY0 - vabY1, 'm', ['lift.fan.D', 'lift.rule.vabDepth'], 'Fan tip radius times the depth rule.');

  // Drive: shaft at LP spool speed, bevel gearbox down to the fan, clutch on the input.
  const ratio = D('lift.gear.ratio', 'Lift fan gearbox ratio', e.fan.omega / omega, '-', ['fan.omega', 'lift.fan.omega'], 'LP spool speed over lift fan speed.');
  const Ts = D('lift.shaft.T', 'Driveshaft torque', P / e.fan.omega, 'N m', ['lift.P', 'fan.omega'], 'Shaft power over LP spool speed.');
  D('lift.gear.Qeach', 'Gearbox output torque per rotor', P / (2 * omega), 'N m', ['lift.P', 'lift.fan.omega'], 'Half the power to each counter-rotating rotor.');
  const SF = F.v('lift.rule.proof'), k = F.v('lift.rule.tube'), tau = F.v('ti.fsu') / SF;
  const ro = Math.cbrt((2 * Ts) / (Math.PI * tau * (1 - k ** 4)));
  D('lift.shaft.ro', 'Driveshaft outside radius', ro, 'm', ['lift.shaft.T', 'ti.fsu', 'lift.rule.proof', 'lift.rule.tube'], 'Hollow titanium tube at the shear limit: ro³ = 2T / (πτ(1 − k⁴)).');
  const Ls = F.v('lift.layout.L');
  const cro = F.v('lift.rule.clutchRo'), cri = cro * F.v('lift.rule.clutchRi');
  const faceT = F.v('lift.rule.mu') * F.v('lift.rule.clutchP') * Math.PI * (cro * cro - cri * cri) * ((cro + cri) / 2);
  const faces = Math.ceil((Ts * SF) / faceT);
  D('lift.clutch.faces', 'Clutch friction faces', faces, 'count', ['lift.shaft.T', 'lift.rule.proof', 'lift.rule.mu', 'lift.rule.clutchP', 'lift.rule.clutchRo', 'lift.rule.clutchRi'], 'Enough faces of μ·p·A·r_mean to carry the proof torque.');
  D('lift.clutch.plates', 'Clutch friction plates', Math.ceil(faces / 2), 'count', ['lift.clutch.faces'], 'Two faces to a plate.');
  const rp = F.v('lift.rule.pinion');
  D('lift.gear.rg', 'Bevel gear pitch radius', rp * ratio, 'm', ['lift.rule.pinion', 'lift.gear.ratio'], 'Pinion radius times the ratio.');

  // 3BSM: the cut angle that turns the duct through the published angle.
  let lo = 0, hi = Math.PI / 4;
  for (let i = 0; i < 80; i++) { const m = (lo + hi) / 2; if (swivelBend(m) < bend) lo = m; else hi = m; }
  const alpha = (lo + hi) / 2;
  D('lift.swivel.alpha', 'Oblique bearing cut angle', alpha, 'rad', ['lift.swivel', 'lift.rule.equalCuts'], 'Both oblique bearings cut at the angle whose two half turns bend the duct through the published angle.');
  // The middle segment is a wedge: its short side keeps a bearing flange's width at each end, so
  // its length on the axis follows from the duct radius and the cut angle.
  const n = DETAIL.nozzle;
  A('lift.swivel.r', '3BSM duct radius', n.r, 'm', ['fitted', 'jpo-views'], 'Fitted to the jet’s tail on the three-view.');
  A('lift.rule.flange', 'Swivel bearing flange width', 0.04, 'm', ['fitted'], 'Room for a bearing race and its bolted flange on the wedge’s short side.');
  const seg = 2 * n.r * Math.tan(alpha) + 2 * F.v('lift.rule.flange');
  D('lift.swivel.seg', '3BSM middle segment length', seg, 'm', ['lift.swivel.r', 'lift.swivel.alpha', 'lift.rule.flange'], 'On the axis: the two cuts lean 2r·tan α apart across the duct, plus a flange at each end of the short side.');
  const j: [number, number, number] = [0, n.j2 - n.j1, n.j2 - n.j1 + seg];
  D('lift.swivel.rate', 'Swivel rate', bend / F.v('lift.swivelTime'), 'rad/s', ['lift.swivel', 'lift.swivelTime'], 'Published angle over published time.');

  // Roll posts: bypass air expanded to ambient through a nozzle sized for the published thrust.
  const s13 = cyc.st['13'], p0 = cyc.ambient.p, g = 1.4, R = 287.05, cp = 1005;
  const crit = ((g + 1) / 2) ** (g / (g - 1));
  let p: number, Tst: number, V: number;
  if (s13.pt / p0 > crit) { p = s13.pt / crit; Tst = (s13.Tt * 2) / (g + 1); V = Math.sqrt(g * R * Tst); }
  else { p = p0; Tst = s13.Tt * (p0 / s13.pt) ** ((g - 1) / g); V = Math.sqrt(2 * cp * (s13.Tt - Tst)); }
  A('lift.rule.rollShare', 'Posts sharing the published roll post thrust', ROLL_POSTS.reading === 'both' ? ROLL_POSTS.n : 1, 'count', ROLL_POSTS.sources, 'Read as the pair: with the fan and swivel nozzle figures it then makes the 40,000 lbf total.');
  const Teach = D('lift.roll.Teach', 'Roll post thrust, each', Troll / F.v('lift.rule.rollShare'), 'N', ['lift.roll.T', 'lift.rule.rollShare'], 'Published roll post thrust over the posts sharing it.');
  const rho = p / (R * Tst), Aroll = Teach / (rho * V * V + p - p0);
  D('lift.roll.A', 'Roll post nozzle area, each', Aroll, 'm2', ['lift.roll.Teach', 'cyc.bpr', 'cyc.m'], 'Bypass air at the cycle’s fan exit state expanded to ambient (choked if the pressure ratio allows): T / (ρV² + p − p0).');
  D('lift.roll.d', 'Roll post nozzle diameter', 2 * Math.sqrt(Aroll / Math.PI), 'm', ['lift.roll.A'], 'Round nozzle of that area.');

  return {
    fan: { rt, rh, omega, stages, lip: 0.1 * rt, caseT: 0.006, hub: { r: rh, y0: 0.05, y1: stages[1].y1 }, vab: { n: F.v('lift.rule.vab'), y0: vabY0, y1: vabY1, chord: (vabY0 - vabY1) * 0.8 } },
    gear: { ratio, rp, rg: rp * ratio },
    clutch: { ro: cro, ri: cri, faces, plates: Math.ceil(faces / 2), plateT: F.v('lift.rule.plateT') },
    shaft: { ro, ri: ro * k, L: Ls },
    swivel: { j, r: n.r, alpha, exitL: 0.4 },
    rollPost: { A: Aroll, d: 2 * Math.sqrt(Aroll / Math.PI), V, rho, p, p0 },
  };
}
