// The whole engine for the general-arrangement sheet: the sized fan module in front, and behind it
// the engine lab's layout of the core, turbines, augmentor and nozzle, moved so the lab's fan exit
// meets the fan module's splitter. Later sessions replace the lab parts with sized modules.

import { designFan, type FanDesign } from './fan';
import { layout, type Duct, type Layout, type Row } from '../../lab/hardware';
import { claim, si } from '../f35b';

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
  lpShaft: { x0: number; x1: number; ro: number; ri: number; omegaC: number };
}

export function designEngine(fan: FanDesign = designFan()): EngineDesign {
  const F = fan.F, lay = layout(fan.cycle);
  const fanRows = lay.rows.filter((r) => r.kind === 'fan');
  const lf = fanRows[fanRows.length - 1];
  const shift = fan.splitter.x - (lf.x + lf.chord);
  const rows = lay.rows.filter((r) => r.kind !== 'fan').map((r) => ({ ...r, x: r.x + shift }));
  const ducts = lay.ducts.map((d) => ({ ...d, x0: d.x0 + shift, x1: d.x1 + shift }));
  const nz = lay.nozzle, nozzle = { ...nz, x0: nz.x0 + shift, x8: nz.x8 + shift, x9: nz.x9 + shift };
  const lab = ['cyc.m', 'lay.rTip', 'cyc.bpr'];
  const HOW = 'Engine lab layout behind the fan, moved so its fan exit meets the splitter.';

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
  F.derive('eng.length', 'Engine length, nose to nozzle exit', nozzle.x9 - fan.nose.x0, 'm', ['eng.noz.x9', 'fan.nose.x0'], 'Compare 220 in published for the -100 without its swivel duct.');
  F.derive('eng.r8', 'Nozzle throat radius', nz.r8, 'm', lab, 'Throat area from the cycle’s choked nozzle.');
  F.derive('eng.r9', 'Nozzle exit radius', Math.max(nz.r9, nz.r8), 'm', lab, 'Exit area from the cycle’s nozzle expansion.');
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
    x0: fan.nose.x0, x9: nozzle.x9,
    lpShaft: { x0: b2.x, x1: b2.x + L, ro: s.ro, ri: s.ri, omegaC },
  };
}
