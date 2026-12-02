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
  lpShaft: { x0: number; x1: number; ro: number; ri: number; omegaC: number };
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
  const augLD = rule('augLD', 'Augmentor duct length over liner diameter', 2.8, '-', ['mattingly', 'fitted'], 'Room for the flame to spread from the gutters across the duct and burn out. Picked inside the usual range for a long, efficient augmentor; the published engine length favours the long end.');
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

  // LP shaft from the No. 2 bearing to behind the LP turbine, pinned at both ends: first bending
  // critical speed ω = (π/L)² √(EI/ρA).
  const b2 = fan.bearings.find((b) => b.kind === 'ball')!;
  const s = fan.shaft, L = last('lpt').x + last('lpt').chord - b2.x;
  const I = (Math.PI / 4) * (s.ro ** 4 - s.ri ** 4), A = Math.PI * (s.ro ** 2 - s.ri ** 2);
  const omegaC = (Math.PI / L) ** 2 * Math.sqrt((F.v('in718.E') * I) / (F.v('in718.rho') * A));
  F.derive('eng.lpShaft.L', 'LP shaft bearing span', L, 'm', ['eng.lpt.x1', 'fan.B2.d'], 'No. 2 bearing to the rear of the LP turbine.');
  F.derive('eng.lpShaft.omegaC', 'LP shaft first bending critical speed', omegaC, 'rad/s', ['eng.lpShaft.L', 'fan.shaft.ro', 'fan.shaft.ri', 'in718.E', 'in718.rho'], 'Pinned-pinned tube: ω = (π/L)² √(EI/ρA).');
  F.derive('eng.lpShaft.ratio', 'LP shaft critical over maximum speed', omegaC / F.v('fan.omegaMax'), '-', ['eng.lpShaft.omegaC', 'fan.omegaMax'], 'Critical speed over maximum speed; near 1 puts the first bending mode in the running range, which the LP turbine session has to move.');

  return {
    fan, lay, rows, ducts, nozzle, coreOuter: lay.coreOuter, bypassOuter, outerFan,
    x0: fan.nose.x0, x9: nozzle.x9, modules,
    lpShaft: { x0: b2.x, x1: b2.x + L, ro: s.ro, ri: s.ri, omegaC },
  };
}
