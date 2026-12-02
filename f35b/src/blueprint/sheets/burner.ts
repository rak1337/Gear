// COMB-01: the annular combustor. A half section from the compressor exit vanes to the HP turbine
// vanes with the liners, dome, fuel injector and igniter inside the diffuser case; a view on the
// dome with every injector; the parts pulled apart; and the sizing table.

import { SheetBuilder, type P, type Sheet } from '../sheet';
import type { EngineDesign } from '../../spec/design/engine';
import type { CoreDesign } from '../../spec/design/core';
import { rowPoly, shellPoly } from './core';

export function burnerSheet(e: EngineDesign, c: CoreDesign, sheetNo: string): Sheet {
  const F = e.fan.F, bn = c.burner;
  const b = new SheetBuilder(F, 'COMB-01', 'Combustor', 'Annular combustor: liners, dome, fuel injectors and igniters inside the diffuser case', 'A2');
  const egv = c.rows.filter((r) => r.module === 'hpc').at(-1)!, ngv = c.rows.find((r) => r.module === 'hpt')!;
  const caseR = bn.case.r[0], caseO = caseR + bn.case.t;
  const x0 = egv.x0 - 0.01, x1 = ngv.x1 + 0.01, rLo = Math.min(...bn.inner.r) - 0.02, rHi = caseO + 0.025;

  // Injector stem: from the case through the diffuser to its tip at the dome.
  const inj = (dx = 0, dr = 0): P[][] => {
    const j = bn.injectors, w = j.d / 2;
    return [
      [[j.x - w + dx, j.rCase + dr], [j.x + w + dx, j.rCase + dr], [j.x + w + dx, j.rTip + w + dr], [j.x - w + dx, j.rTip + w + dr]],
      [[j.x + w + dx, j.rTip - w + dr], [bn.dome.x + dx, j.rTip - w * 0.6 + dr], [bn.dome.x + dx, j.rTip + w * 0.6 + dr], [j.x + w + dx, j.rTip + w + dr]],
    ];
  };
  const ign = (dx = 0, dr = 0): P[] => { const g = bn.igniters, w = g.d / 2; return [[g.x - w + dx, g.rCase + dr], [g.x + w + dx, g.rCase + dr], [g.x + w + dx, g.rTip + dr], [g.x - w + dx, g.rTip + dr]]; };
  const dome = (dx = 0, dr = 0): P[] => [[bn.dome.x - bn.dome.t + dx, bn.dome.r0 + dr], [bn.dome.x + dx, bn.dome.r0 + dr], [bn.dome.x + dx, bn.dome.r1 + dr], [bn.dome.x - bn.dome.t + dx, bn.dome.r1 + dr]];

  // Half section.
  const sc = [1, 1.5, 2, 2.5, 3, 4, 5].find((k) => ((x1 - x0) * 1000) / k <= 330 && ((rHi - rLo) * 1000) / k <= 170) ?? 5;
  const sv = b.view('Section A-A', 'section', [210 - (((x0 + x1) / 2) * 1000) / sc, 312 - (((rHi + rLo) / 2) * 1000) / sc], sc, [30, 205, 390, 405]);
  sv.poly(rowPoly(egv), true, 'thin');
  sv.poly(rowPoly(ngv), true, 'thin');
  sv.cut(shellPoly(bn.outer), 45, 1.2);
  sv.cut(shellPoly(bn.inner), 45, 1.2);
  sv.cut(dome(), -45, 1.2);
  for (const p of inj()) sv.cut(p, 45, 1);
  sv.cut(ign(), -45, 1);
  sv.cut(shellPoly(bn.case), -45, 1.2);
  // Diffuser: the compressor case flares out to the combustor case; the inner wall drops to the
  // inner liner's mount and runs on under it to the turbine vanes.
  const t = c.hpcCase.t, xd = Math.max(egv.x1 + 0.01, bn.dome.x - bn.dome.t - 0.015), hB = bn.outer.r[0] - bn.inner.r[0];
  const outerD: P[] = [[egv.x0 - 0.004, egv.rt + 0.001], [egv.x1 + 0.004, egv.rt + 0.001], [xd, caseR], [bn.case.x[0], caseR]];
  sv.poly(outerD, false); sv.poly(outerD.map(([x, r]) => [x, r + t] as P), false);
  // Prediffuser walls, ending short of the dome so the flow dumps round it.
  sv.poly([[egv.x1 + 0.004, egv.rt], [xd, bn.rm0 + 0.3 * hB]], false, 'thin');
  sv.poly([[egv.x1 + 0.004, egv.rh], [xd, bn.rm0 - 0.3 * hB]], false, 'thin');
  const innerD: P[] = [[egv.x1, egv.rh], [bn.dome.x - bn.dome.t - 0.01, bn.inner.r[0] - 0.012], [bn.x1, bn.inner.r[1] - 0.012], [ngv.x0, ngv.rh]];
  sv.poly(innerD, false); sv.poly(innerD.map(([x, r]) => [x, r - c.hpcCase.t] as P), false);
  // Dilution holes: gaps marked on each liner a third and two thirds along.
  for (const k of [0.38, 0.62]) {
    const x = bn.x0 + k * (bn.x1 - bn.x0);
    sv.line([x, bn.outer.r[0] - 0.006], [x, bn.outer.r[0] + 0.006], 'center');
    sv.line([x, bn.inner.r[0] - 0.004], [x, bn.inner.r[0] + 0.008], 'center');
  }
  sv.poly([[bn.x0, (bn.outer.r[0] + bn.inner.r[0]) / 2 + 0.002], [bn.x1, (bn.outer.r[1] + bn.inner.r[1]) / 2 + 0.002]], false, 'center');
  sv.dimX(bn.x0, bn.x1, bn.outer.r[0] + bn.outer.t, bn.outer.r[1] + bn.outer.t, 10, 'core.burner.L');
  sv.dimY(bn.inner.r[0] + bn.inner.t, bn.outer.r[0], bn.x0 + 0.004, bn.x0 + 0.004, -18, 'core.burner.h');
  sv.note([bn.injectors.x, (bn.injectors.rCase + bn.injectors.rTip) / 2], -18, 10, 'Fuel per injector ', 'core.burner.fuelEach');
  sv.note([bn.igniters.x, bn.igniters.rCase], 12, 8, 'Igniters ×', 'core.rule.igniters', 0);
  sv.note([(bn.x0 + bn.x1) / 2, caseO], 14, 10, 'Case hoop ', 'core.burner.caseSigma');
  const pc = sv.p((egv.x0 + egv.x1) / 2, egv.rt);
  b.text([pc[0], pc[1] + 2], 'EGV', { anchor: 'middle', h: 2.2 });
  const pn = sv.p((ngv.x0 + ngv.x1) / 2, ngv.rt);
  b.text([pn[0], pn[1] + 2], 'HPT NGV', { anchor: 'middle', h: 2.2 });
  sv.label('Section A-A', [210, sv.p(0, rLo)[1] - 6]);

  // View on the dome, looking aft: the liner annulus, the case and every injector.
  const fsc = [2, 2.5, 3, 4, 5, 6, 8].find((k) => (caseO * 1000) / k <= 80) ?? 8;
  const fv = b.view('View on dome', 'ortho', [495, 305], fsc, [405, 215, 585, 400]);
  fv.circle([0, 0], caseO); fv.circle([0, 0], caseR, 'thin');
  fv.circle([0, 0], bn.dome.r1); fv.circle([0, 0], bn.dome.r0);
  for (let i = 0; i < bn.injectors.n; i++) { const a = (2 * Math.PI * (i + 0.5)) / bn.injectors.n; fv.circle([bn.injectors.rTip * Math.cos(a), bn.injectors.rTip * Math.sin(a)], bn.injectors.d / 2, 'thin'); }
  for (let i = 0; i < bn.igniters.n; i++) { const a = Math.PI * (0.25 + i); const r = (caseR + bn.dome.r1) / 2; fv.circle([r * Math.cos(a), r * Math.sin(a)], bn.igniters.d / 2); }
  fv.centre(-caseO - 0.015, caseO + 0.015);
  fv.line([0, -caseO - 0.015], [0, caseO + 0.015], 'center');
  fv.note([bn.injectors.rTip * Math.cos(Math.PI / bn.injectors.n), bn.injectors.rTip * Math.sin(Math.PI / bn.injectors.n)], 14, 30, 'Injectors ×', 'core.burner.n', 0);
  fv.label('View on dome', [495, 222], `Scale 1:${fsc}, looking aft`);

  // Exploded: the case lifted, the injector and igniter drawn out, the liners and dome pulled apart.
  const esc = sc * 1.5, lift = (rHi - rLo) * 0.16;
  const ev = b.view('Exploded', 'exploded', [210 - (((x0 + x1) / 2 + 0.06) * 1000) / esc, 118 - (rLo * 1000) / esc], esc, [30, 108, 390, 198]);
  const pieces: { pts: P[][]; name: string; qty: number | string; material: string; at: P }[] = [
    { pts: [shellPoly(bn.case).map(([x, r]) => [x, r + 3 * lift] as P)], name: 'Diffuser case', qty: 1, material: 'Nickel alloy', at: [(bn.case.x[0] + bn.case.x[1]) / 2, caseO + 3 * lift] },
    { pts: inj(-0.09, 2 * lift), name: 'Fuel injector', qty: b.fig('core.burner.n', 0), material: 'Nickel alloy', at: [bn.injectors.x - 0.09, bn.injectors.rCase + 2 * lift] },
    { pts: [ign(0.12, 2 * lift)], name: 'Igniter plug', qty: b.fig('core.rule.igniters', 0), material: 'Nickel alloy, ceramic', at: [bn.igniters.x + 0.12, bn.igniters.rCase + 2 * lift] },
    { pts: [shellPoly(bn.outer).map(([x, r]) => [x + 0.06, r + lift] as P)], name: 'Outer liner', qty: 1, material: 'Nickel alloy, thermal barrier coat', at: [(bn.x0 + bn.x1) / 2 + 0.06, bn.outer.r[0] + lift] },
    { pts: [dome(-0.03, 0)], name: 'Dome and swirlers', qty: 1, material: 'Nickel alloy', at: [bn.dome.x - 0.03, bn.dome.r1] },
    { pts: [shellPoly(bn.inner).map(([x, r]) => [x + 0.06, r - lift] as P)], name: 'Inner liner', qty: 1, material: 'Nickel alloy, thermal barrier coat', at: [(bn.x0 + bn.x1) / 2 + 0.12, bn.inner.r[1] - lift] },
  ];
  pieces.forEach((q, i) => {
    for (const p of q.pts) ev.poly(p, true);
    const pa = ev.p(...q.at);
    b.balloon(pa, [pa[0] + 8, Math.min(192, pa[1] + 9)], i + 1);
  });
  b.text([210, 104], 'Exploded', { anchor: 'middle', h: 3.6, bold: true });
  b.text([210, 99.5], `Scale 1:${esc}`, { anchor: 'middle', h: 2.4 });

  // Sizing table.
  b.text([30, 93], 'Combustor data', { h: 3, bold: true });
  const row = (label: string, id: string, d?: number) => [label, { fig: id, d }];
  b.table(30, 90, [['Quantity', 62], ['Value', 30]], [
    row('Air flow', 'core.burner.m3'), row('Entry total pressure', 'core.burner.pt3'), row('Fuel flow', 'core.burner.fuel', 2),
    row('Fuel per injector', 'core.burner.fuelEach'), row('Turbine entry temperature', 'core.burner.Tt4'), row('Liner volume', 'core.burner.V'),
    row('Residence time', 'core.burner.tau', 2), row('Annulus height', 'core.burner.h'), row('Liner length', 'core.burner.L'),
  ], 5);

  return b.finish({
    drawingNo: 'F135-R-COMB-01', sheetNo, scale: `1:${sc}, 1:${fsc}, 1:${esc}`,
    parts: pieces.map((q, i) => ({ item: i + 1, name: q.name, qty: q.qty, material: q.material })),
    notes: [
      `Residence time ${b.fig('core.burner.tau', 2)} at compressor-delivery density; the hot gas is lighter, so the real time is shorter.`,
      `Case hoop stress ${b.fig('core.burner.caseSigma')} at ${b.fig('core.burner.pt3')}, held under yield over ${b.fig('core.rule.proof', 1)}.`,
      'Dilution and cooling holes marked, not drawn; liner wall from the typical-practice rule.',
    ],
  });
}
