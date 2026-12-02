// AUG-01: mixer, augmentor and exhaust nozzle. A half section from the turbine exhaust case to the
// nozzle exit, a view aft onto the flameholder, the parts exploded, and the sizing table.

import { SheetBuilder, type P, type Sheet } from '../sheet';
import type { EngineDesign } from '../../spec/design/engine';
import type { CoreDesign } from '../../spec/design/core';
import { shellPoly } from './core';

export function augSheet(e: EngineDesign, c: CoreDesign, sheetNo: string): Sheet {
  const F = e.fan.F, a = c.aug, n = c.nozzle, tec = c.tec;
  const b = new SheetBuilder(F, 'AUG-01', 'Mixer, augmentor and nozzle', 'Annular mixer and tail cone, radial flameholder, spray rings, cooled liner and the convergent-divergent nozzle', 'A2');
  const x0 = tec.outer.x[0] - 0.02, x1 = n.div.x1 + 0.03, caseR = a.case.r[0] + a.case.t, rHi = caseR + 0.03, rLo = -0.01;
  const g = a.gutters;

  // Parts as outlines in model space, so the section and the exploded view draw the same shapes.
  const cone: P[] = [[a.tailCone.x0, a.tailCone.r], [a.tailCone.x1, 0], [a.tailCone.x0, 0]];
  const gutter: P[] = [[g.x, g.r0], [g.x + g.w, g.r0], [g.x + g.w, g.r1], [g.x, g.r1]];
  const flap = (x0: number, r0: number, x1: number, r1: number): P[] => [[x0, r0], [x1, r1], [x1, r1 + n.t], [x0, r0 + n.t]];
  const conv = flap(n.conv.x0, n.conv.r0, n.conv.x1, n.conv.r1), div = flap(n.div.x0, n.div.r0, n.div.x1, n.div.r1);
  const ring: P[] = [[n.ring.x, n.ring.r], [n.ring.x + n.ring.w, n.ring.r], [n.ring.x + n.ring.w, n.ring.r + n.ring.t], [n.ring.x, n.ring.r + n.ring.t]];

  const sc = [4, 5, 6, 8, 10, 12].find((k) => ((x1 - x0) * 1000) / k <= 340 && ((rHi - rLo) * 1000) / k <= 175) ?? 12;
  const sv = b.view('Section A-A', 'section', [210 - (((x0 + x1) / 2) * 1000) / sc, 312 - (((rHi + rLo) / 2) * 1000) / sc], sc, [30, 205, 390, 405]);
  // Turbine exhaust case and its strut, for context.
  sv.poly(tec.inner.x.map((x, i) => [x, tec.inner.r[i]] as P), false, 'thin');
  sv.poly([[tec.outer.x[0], tec.outer.r[0]], [tec.outer.x[1], tec.outer.r[1]]], false, 'thin');
  sv.poly([[tec.struts.x, tec.struts.r0], [tec.struts.x + tec.struts.w, tec.struts.r0], [tec.struts.x + tec.struts.w, tec.struts.r1], [tec.struts.x, tec.struts.r1]], true, 'thin');
  sv.cut(shellPoly(a.mixer), 45, 1.2);
  sv.cut(cone, -45, 1.6);
  sv.cut(gutter, 45, 1);
  for (const r of a.sprays.r) sv.circle([a.sprays.x, r], a.sprays.d / 2);
  sv.cut(shellPoly(a.liner), 45, 1.2);
  sv.cut(shellPoly(a.case), -45, 1.2);
  sv.cut(conv, 45, 1); sv.cut(div, -45, 1); sv.cut(ring, 45, 1);
  sv.poly(c.bypass.x.map((x, i) => [x, c.bypass.r[i]] as P).filter(([x]) => x >= x0), false, 'thin');
  sv.centre(x0, x1);
  sv.dimX(a.liner.x[0], a.liner.x[1], a.liner.r[0], a.liner.r[1], -(a.liner.r[0] * 1000) / sc - 6, 'core.aug.L');
  sv.dimY(0, a.liner.r[0], a.liner.x[1] - 0.05, a.liner.x[1] - 0.05, 8, 'core.aug.r7', { prefix: 'R' });
  sv.dimY(0, n.conv.r1, n.conv.x1, n.conv.x1, 6, 'eng.r8', { prefix: 'R' });
  sv.dimY(0, n.div.r1, n.div.x1, n.div.x1, 6, 'eng.r9', { prefix: 'R' });
  sv.note([(a.mixer.x[0] + a.mixer.x[1]) / 2, (a.mixer.r[0] + a.mixer.r[1]) / 2], -10, 22, 'Annular mixer, liner ', 'core.rule.linerT');
  sv.note([g.x + g.w, (g.r0 + g.r1) / 2], 10, 14, 'Gutters ×', 'core.rule.gutters', 0);
  sv.note([a.sprays.x, a.sprays.r.at(-1)!], -8, 14, 'Spray rings ×', 'core.rule.sprayRings', 0);
  sv.note([(n.div.x0 + n.div.x1) / 2, (n.div.r0 + n.div.r1) / 2 + n.t], 6, 18, 'Flaps per ring ×', 'core.noz.n', 0);
  sv.label('Section A-A', [210, 212]);

  // View aft onto the flameholder: liner, case, tail cone and the radial gutters.
  const fsc = [4, 5, 6, 8, 10].find((k) => (caseR * 1000) / k <= 80) ?? 10;
  const fv = b.view('View on flameholder', 'ortho', [495, 305], fsc, [405, 215, 585, 400]);
  const rc = g.r0;
  fv.circle([0, 0], caseR); fv.circle([0, 0], a.liner.r[0]); fv.circle([0, 0], rc, 'thin');
  for (const r of a.sprays.r) fv.circle([0, 0], r, 'hidden');
  for (let i = 0; i < g.n; i++) {
    const t = (2 * Math.PI * i) / g.n, cs = Math.cos(t), sn = Math.sin(t), w = g.w / 2;
    fv.poly([[g.r0 * cs - w * sn, g.r0 * sn + w * cs], [g.r1 * cs - w * sn, g.r1 * sn + w * cs], [g.r1 * cs + w * sn, g.r1 * sn - w * cs], [g.r0 * cs + w * sn, g.r0 * sn - w * cs]], true);
  }
  fv.centre(-caseR - 0.02, caseR + 0.02);
  fv.line([0, -caseR - 0.02], [0, caseR + 0.02], 'center');
  fv.dimR([0, 0], a.case.r[0], 35, 'core.aug.caseR', { len: 12 });
  fv.note([g.r1 * Math.cos(Math.PI / g.n), g.r1 * Math.sin(Math.PI / g.n)], 14, -30, 'Blockage ', 'core.aug.blockage', 2);
  fv.label('View on flameholder', [495, 222], `Scale 1:${fsc}, looking aft`);

  // Exploded along the axis.
  const esc = sc * 1.5, gap = 0.12;
  const pieces: { pts: P[]; name: string; qty: number | string; material: string }[] = [
    { pts: cone, name: 'Tail cone', qty: 1, material: 'Nickel alloy' },
    { pts: shellPoly(a.mixer), name: 'Annular mixer', qty: 1, material: 'Nickel alloy' },
    { pts: gutter, name: 'Flameholder gutter', qty: b.fig('core.rule.gutters', 0), material: 'Nickel alloy' },
    { pts: [[a.sprays.x - 0.01, a.sprays.r[0]], [a.sprays.x + 0.01, a.sprays.r[0]], [a.sprays.x + 0.01, a.sprays.r.at(-1)!], [a.sprays.x - 0.01, a.sprays.r.at(-1)!]], name: 'Spray ring', qty: b.fig('core.rule.sprayRings', 0), material: 'Nickel alloy' },
    { pts: shellPoly(a.liner), name: 'Augmentor liner', qty: 1, material: 'Nickel alloy, thermal barrier coat' },
    { pts: shellPoly(a.case), name: 'Augmentor case', qty: 1, material: 'Titanium alloy' },
    { pts: conv, name: 'Convergent flap', qty: b.fig('core.noz.n', 0), material: 'Nickel alloy' },
    { pts: div, name: 'Divergent flap', qty: b.fig('core.noz.n', 0), material: 'Nickel alloy' },
  ];
  const span = x1 - x0 + gap * pieces.length;
  const ev = b.view('Exploded', 'exploded', [210 - (((x0 + x0 + span) / 2) * 1000) / esc, 114], esc, [30, 108, 390, 198]);
  pieces.forEach((q, i) => {
    const dx = gap * (i + 1);
    ev.poly(q.pts.map(([x, r]) => [x + dx, r] as P), true);
    const top = q.pts.reduce((m, p) => (p[1] > m[1] ? p : m));
    const pa = ev.p(top[0] + dx, top[1]);
    b.balloon(pa, [pa[0], Math.min(193, pa[1] + 7 + (i % 2) * 7)], i + 1);
  });
  ev.centre(x0 + gap, x1 + gap * pieces.length);
  b.text([210, 104], 'Exploded', { anchor: 'middle', h: 3.6, bold: true });
  b.text([210, 99.5], `Scale 1:${esc}`, { anchor: 'middle', h: 2.4 });

  // Sizing table.
  b.text([30, 93], 'Augmentor and nozzle data', { h: 3, bold: true });
  const row = (label: string, id: string, d?: number) => [label, { fig: id, d }];
  b.table(30, 90, [['Quantity', 62], ['Value', 30]], [
    row('Afterburner fuel flow', 'core.aug.fuel', 2), row('Fuel per spray ring', 'core.aug.fuelRing', 2), row('Mixed-stream speed', 'core.aug.V'),
    row('Flameholder blockage', 'core.aug.blockage', 2), row('Liner length', 'core.aug.L'), row('Case hoop stress', 'core.aug.caseSigma'),
    row('Throat area', 'core.noz.A8'), row('Exit area', 'core.noz.A9'), row('Area ratio', 'core.noz.ratio', 2),
  ], 5);

  return b.finish({
    drawingNo: 'F135-R-AUG-01', sheetNo, scale: `1:${sc}, 1:${fsc}, 1:${esc}`,
    parts: pieces.map((q, i) => ({ item: i + 1, name: q.name, qty: q.qty, material: q.material })),
    notes: [
      'Mixer drawn as a plain annular splitter: no public source shows the F135 mixer lobed, so none is assumed.',
      `Mixed stream at ${b.fig('core.aug.V')} through the liner; ${b.fig('core.rule.gutters', 0)} radial gutters block ${b.fig('core.aug.blockage', 2)} of it.`,
      `Nozzle at full reheat: throat ${b.fig('core.noz.A8')}, exit ${b.fig('core.noz.A9')}. Flap actuators and seals not drawn.`,
    ],
  });
}
