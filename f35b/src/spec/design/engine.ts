// The whole engine for the general-arrangement sheet and the 3D explorer: the sized fan module in
// front, and behind it the engine lab's rows and ducts, restacked along the axis. The lab gives each
// row its radii, blade count and gas state from the cycle; the axial lengths here come from stated
// typical-practice rules (blade aspect ratios, duct lengths, augmentor proportions, nozzle angles),
// so that the engine laid end to end can be checked against its published length.

import { designFan, type FanDesign } from './fan';
import { layout, type Duct, type Layout, type Row } from '../../lab/hardware';
import { claim, si } from '../f35b';

const DEG = Math.PI / 180;

export type ModuleId = 'nose' | 'fan' | 'inter' | 'hpc' | 'diffuser' | 'burner' | 'hpt' | 'itd' | 'lpt' | 'tec' | 'mixer' | 'aug' | 'nozzle';
export interface EngineModule { id: ModuleId; name: string; x0: number; x1: number }

export interface EngineDesign {
  fan: FanDesign;
  lay: Layout;
  /** Lab rows and ducts behind the fan, in engine stations (m from the first fan rotor). */
  rows: Row[];
  ducts: Duct[];
  nozzle: Layout['nozzle'];
  coreOuter: number;
  bypassOuter: number;
  /** Outer radius of the engine case over the fan and behind it. */
  outerFan: number;
  x0: number; x9: number;
  /** The engine end to end, nose to nozzle exit, in touching axial pieces. */
  modules: EngineModule[];
  /** The LP shaft behind the fan joint, sized for torque and stiffness, on its three bearings. */
  lpShaft: { x0: number; x1: number; ro: number; ri: number; omegaC: number; bearings: { id: string; x: number }[] };
}

export function designEngine(fan: FanDesign = designFan()): EngineDesign {
  const F = fan.F, lay = layout(fan.cycle);
  const lab = ['cyc.m', 'lay.rTip', 'cyc.bpr'];
  const HOW = 'Engine lab radii and flow behind the fan, restacked along the axis with the eng.rule figures.';
  const ref = lay.ref;

  // Typical-practice rules for the axial stack. None is an F135 figure.
  const rule = (id: string, label: string, v: number, unit: 'rad' | '-', sources: string[], how: string) => F.add(`eng.rule.${id}`, label, v, unit, 'approx', sources, how);
  const hpcAspect = rule('hpcAspect', 'Compressor blade aspect ratio', 1.0, '-', ['mattingly', 'saravanamuttoo'], 'Low-aspect-ratio core blades, span about equal to chord, for stall margin and damage tolerance.');
  const diffLen = rule('diffuser', 'Diffuser length over combustor annulus height', 2.0, '-', ['saravanamuttoo', 'mattingly'], 'A short pre-diffuser and the dump gap ahead of the liner dome.');
  const hptAspect = rule('hptAspect', 'HP turbine blade aspect ratio', 1.0, '-', ['mattingly', 'saravanamuttoo'], 'Short, wide-chord cooled blades.');
  const lptAspect = rule('lptAspect', 'LP turbine blade aspect ratio', 1.6, '-', ['mattingly', 'saravanamuttoo'], 'Longer, slimmer uncooled blades.');
  const itdLen = rule('itd', 'Inter-turbine duct length over LP turbine mean radius', 0.5, '-', ['mattingly'], 'An S-duct lifts the flow from the HP turbine radius out to the LP turbine.');
  const tecLen = rule('tec', 'Turbine exhaust case length over last LP turbine tip radius', 0.7, '-', ['saravanamuttoo', 'mattingly'], 'A strutted rear frame carries the rear bearing and straightens the swirl leaving the turbine.');
  const augLD = rule('augLD', 'Augmentor duct length over liner diameter', 2.23, '-', ['mattingly', 'fitted'], 'Room for the flame to spread from the gutters across the duct and burn out. Picked inside the usual range for a long, efficient augmentor, so that the whole stack lands on the published engine length.');
  const convAngle = rule('convAngle', 'Convergent flap half-angle', 25 * DEG, 'rad', ['mattingly'], 'Convergent flaps close down at about 20 to 30 degrees to the axis.');
  const divLen = rule('divLen', 'Divergent flap length over throat radius', 1.4, '-', ['mattingly', 'fitted'], 'Long divergent flaps, as on low-observable axisymmetric nozzles; they open to a few degrees at full reheat.');

  // Restack: the lab's rows keep their radii and gas state; chords and spacing come from the rules.
  const fanRows = lay.rows.filter((r) => r.kind === 'fan');
  const lf = fanRows[fanRows.length - 1];
  const shift = fan.splitter.x - (lf.x + lf.chord);
  const labRows = lay.rows.filter((r) => r.kind !== 'fan');
  const labFirst = labRows[0];
  const hpcStart = labFirst.x - labFirst.chord * 0.9 + shift;
  const rows: Row[] = [];
  let x = hpcStart;
  const place = (r: Row, chord: number, before: number, after: number) => { x += chord * before; rows.push({ ...r, x, chord }); x += chord * after; };
  for (const r of labRows.filter((q) => q.kind === 'hpc')) place(r, Math.max(0.07 * ref, (r.tip - r.hub) / hpcAspect), 0.9, 1.2);
  const xHpc1 = x;
  const labD = (id: string) => lay.ducts.find((d) => d.id === id)!;
  const lb = labD('burner'), hB = lb.r0[1] - lb.r0[0];
  const b0 = x + diffLen * hB, b1 = b0 + (lb.x1 - lb.x0);
  x = b1;
  for (const r of labRows.filter((q) => q.kind === 'hpt')) place(r, Math.max(0.09 * ref, (r.tip - r.hub) / hptAspect), 1.1, 1.1);
  const xHpt1 = x;
  const lpts = labRows.filter((q) => q.kind === 'lpt');
  x += itdLen * (lpts[0].hub + lpts[0].tip) / 2;
  const xLpt0 = x;
  for (const r of lpts) place(r, Math.max(0.09 * ref, (r.tip - r.hub) / lptAspect), 1.1, 1.1);
  const xLpt1 = x;
  const lastTip = lpts[lpts.length - 1].tip;
  const m0 = x + tecLen * lastTip;
  const lm = labD('mixer'), mixLen = lm.x1 - lm.x0;
  const nz0 = lay.nozzle;
  const abLen = augLD * 2 * nz0.r7;
  const a0 = m0 + mixLen, n0 = a0 + abLen;
  const x8 = n0 + (nz0.r7 - nz0.r8) / Math.tan(convAngle), x9 = x8 + divLen * nz0.r8;
  const nozzle = { ...nz0, x0: n0, x8, x9 };
  const ducts: Duct[] = lay.ducts.map((d) => {
    const at = (x0: number, x1: number) => ({ ...d, x0, x1 });
    switch (d.id) {
      case 'diffuser': return at(hpcStart, b0);
      case 'burner': return at(b0, b1);
      case 'mixer': return at(m0, a0);
      case 'afterburner': return at(a0, n0);
      case 'nozzle': return at(n0, x9);
      default: return d;
    }
  });

  const modules: EngineModule[] = [
    { id: 'nose', name: 'Nose fairing', x0: fan.nose.x0, x1: fan.nose.x1 },
    { id: 'fan', name: 'Fan', x0: fan.nose.x1, x1: fan.splitter.x },
    { id: 'inter', name: 'Intermediate case', x0: fan.splitter.x, x1: hpcStart },
    { id: 'hpc', name: 'HP compressor', x0: hpcStart, x1: xHpc1 },
    { id: 'diffuser', name: 'Diffuser', x0: xHpc1, x1: b0 },
    { id: 'burner', name: 'Combustor', x0: b0, x1: b1 },
    { id: 'hpt', name: 'HP turbine', x0: b1, x1: xHpt1 },
    { id: 'itd', name: 'Inter-turbine duct', x0: xHpt1, x1: xLpt0 },
    { id: 'lpt', name: 'LP turbine', x0: xLpt0, x1: xLpt1 },
    { id: 'tec', name: 'Turbine exhaust case', x0: xLpt1, x1: m0 },
    { id: 'mixer', name: 'Mixer', x0: m0, x1: a0 },
    { id: 'aug', name: 'Augmentor duct', x0: a0, x1: n0 },
    { id: 'nozzle', name: 'Exhaust nozzle', x0: n0, x1: x9 },
  ];
  const RULES: Record<ModuleId, string[]> = {
    nose: ['fan.nose.x0', 'fan.IGV.x0'], fan: ['fan.IGV.x0', 'fan.split.x'], inter: ['fan.split.x', ...lab],
    hpc: ['eng.rule.hpcAspect', ...lab], diffuser: ['eng.rule.diffuser', ...lab], burner: lab, hpt: ['eng.rule.hptAspect', ...lab],
    itd: ['eng.rule.itd', ...lab], lpt: ['eng.rule.lptAspect', ...lab], tec: ['eng.rule.tec', ...lab], mixer: lab,
    aug: ['eng.rule.augLD', ...lab], nozzle: ['eng.rule.convAngle', 'eng.rule.divLen', ...lab],
  };
  for (const m of modules) F.derive(`eng.mod.${m.id}.L`, `${m.name}: length`, m.x1 - m.x0, 'm', RULES[m.id], 'Module length in the axial stack.');

  const at = (id: string, label: string, x: number) => F.derive(id, label, x, 'm', ['fan.split.x', ...lab], HOW);
  const of = (k: Row['kind']) => rows.filter((r) => r.kind === k);
  const first = (k: Row['kind']) => of(k)[0], last = (k: Row['kind']) => of(k)[of(k).length - 1];
  const duct = (id: string) => ducts.find((d) => d.id === id)!;
  at('eng.hpc.x0', 'HP compressor front face', first('hpc').x - first('hpc').chord / 2);
  at('eng.burner.x0', 'Combustor front', duct('burner').x0);
  at('eng.hpt.x0', 'HP turbine front face', first('hpt').x - first('hpt').chord / 2);
  at('eng.lpt.x1', 'LP turbine rear face', last('lpt').x + last('lpt').chord);
  at('eng.ab.x0', 'Augmentor front', duct('afterburner').x0);
  at('eng.noz.x8', 'Nozzle throat station', nozzle.x8);
  at('eng.noz.x9', 'Nozzle exit station', nozzle.x9);
  F.derive('eng.length', 'Engine length, nose to nozzle exit', nozzle.x9 - fan.nose.x0, 'm', modules.map((m) => `eng.mod.${m.id}.L`), 'The modules laid end to end. Compare 220 in published for the -100 without its swivel duct.');
  F.derive('eng.r8', 'Nozzle throat radius', nz0.r8, 'm', lab, 'Throat area from the cycle’s choked nozzle.');
  F.derive('eng.r9', 'Nozzle exit radius', Math.max(nz0.r9, nz0.r8), 'm', lab, 'Exit area from the cycle’s nozzle expansion.');
  F.derive('eng.coreR', 'Core case radius', lay.coreOuter, 'm', lab, 'Largest core blade tip plus clearance.');
  const caseT = Math.max(...fan.fanCase.zones.map((z) => z.t));
  const outerFan = fan.fanCase.ri + caseT;
  const bypassOuter = Math.max(lay.bypassOuter, outerFan);
  F.derive('eng.outerD', 'Engine case diameter behind the fan', 2 * bypassOuter, 'm', [...lab, 'fan.case.ri'], 'Bypass duct sized for its flow at Mach 0.4, never inside the fan case.');
  const ln = claim('engLength');
  F.add('eng.lengthPub', 'Engine length, published', si('engLength'), 'm', ln.grade, ln.sources, '220 in for the -100, without the -600’s swivel duct.');
  const mx = claim('engMax');
  F.add('eng.maxDpub', 'Maximum diameter, published', si('engMax'), 'm', mx.grade, mx.sources, '46 in, both variants.');

  // LP shaft behind the fan: carried by the fan's No. 2 ball bearing, an intershaft roller bearing
  // under the HP turbine disc and a rear roller bearing in the turbine exhaust case. Each span is a
  // pinned-pinned tube, ω = (π/L)² √(EI/ρA); the two-span shaft's first mode lies between the two
  // spans' own, so checking the longer span is the safe side. The tube behind the fan joint is
  // sized for torque or for stiffness, whichever needs more: its first critical has to sit a
  // separation margin above the maximum speed.
  const margin = F.add('eng.rule.critMargin', 'Shaft first critical over maximum speed, at least', 1.2, '-', 'approx', ['shigley', 'fitted'], 'A 20 % separation margin keeps the first bending mode out of the running range; a stated practice rule, not an F135 figure.');
  const b2 = fan.bearings.find((b) => b.kind === 'ball')!;
  const hptRows = of('hpt');
  const x4 = hptRows[hptRows.length - 1].x;
  const x5 = (xLpt1 + m0) / 2;
  F.derive('eng.B4.x', 'Intershaft bearing station, No. 4', x4, 'm', ['eng.hpt.x0', ...lab], 'Under the HP turbine disc: the LP shaft rides inside the HP spool on a roller bearing.');
  F.derive('eng.B5.x', 'Rear LP bearing station, No. 5', x5, 'm', ['eng.lpt.x1', 'eng.rule.tec', ...lab], 'Mid-way along the turbine exhaust case, whose struts carry it out to the case.');
  const L1 = F.derive('eng.lpShaft.L1', 'LP shaft front span, No. 2 to No. 4', x4 - b2.x, 'm', ['eng.B4.x', 'fan.B2.d'], 'Fan ball bearing to the intershaft bearing.');
  const L2 = F.derive('eng.lpShaft.L2', 'LP shaft rear span, No. 4 to No. 5', x5 - x4, 'm', ['eng.B4.x', 'eng.B5.x'], 'Intershaft bearing to the rear bearing.');
  const L = F.derive('eng.lpShaft.L', 'LP shaft longest bearing span', Math.max(L1, L2), 'm', ['eng.lpShaft.L1', 'eng.lpShaft.L2'], 'The longer span sets the lowest bending mode.');
  const k = F.v('shaftRatio'), E = F.v('in718.E'), rhoS = F.v('in718.rho');
  const roStiff = F.derive('eng.lpShaft.roStiff', 'LP shaft radius the stiffness needs', (2 * margin * F.v('fan.omegaMax') * (L / Math.PI) ** 2) / (Math.sqrt(E / rhoS) * Math.sqrt(1 + k * k)), 'm', ['eng.lpShaft.L', 'eng.rule.critMargin', 'fan.omegaMax', 'shaftRatio', 'in718.E', 'in718.rho'], 'Solves ω = (π/L)² √(E/ρ) · ro √(1 + k²) / 2 for ro at the margin times maximum speed.');
  const s = fan.shaft;
  const ro = F.derive('eng.lpShaft.ro', 'LP shaft outer radius behind the fan', Math.max(s.ro, roStiff), 'm', ['fan.shaft.ro', 'eng.lpShaft.roStiff'], 'The larger of the torque size and the stiffness size; it joins the fan shaft at a spline.');
  const ri = F.derive('eng.lpShaft.ri', 'LP shaft bore radius behind the fan', k * ro, 'm', ['eng.lpShaft.ro', 'shaftRatio'], 'Outer radius times the bore ratio.');
  const I = (Math.PI / 4) * (ro ** 4 - ri ** 4), A = Math.PI * (ro ** 2 - ri ** 2);
  const omegaC = (Math.PI / L) ** 2 * Math.sqrt((E * I) / (rhoS * A));
  F.derive('eng.lpShaft.omegaC', 'LP shaft first bending critical speed', omegaC, 'rad/s', ['eng.lpShaft.L', 'eng.lpShaft.ro', 'eng.lpShaft.ri', 'in718.E', 'in718.rho'], 'Pinned-pinned tube over the longer span: ω = (π/L)² √(EI/ρA).');
  F.derive('eng.lpShaft.ratio', 'LP shaft critical over maximum speed', omegaC / F.v('fan.omegaMax'), '-', ['eng.lpShaft.omegaC', 'fan.omegaMax'], 'Above the margin, the shaft runs subcritical: the first bending mode stays out of the running range.');
  const bearings = [{ id: 'B2', x: b2.x }, { id: 'B4', x: x4 }, { id: 'B5', x: x5 }];

  return {
    fan, lay, rows, ducts, nozzle, coreOuter: lay.coreOuter, bypassOuter, outerFan,
    x0: fan.nose.x0, x9: nozzle.x9, modules,
    lpShaft: { x0: b2.x, x1: x5, ro, ri, omegaC, bearings },
  };
}
