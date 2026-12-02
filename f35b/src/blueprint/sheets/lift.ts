// The LiftSystem sheets. 3BSM-01: the three-bearing swivel module straight for cruise and turned
// down for hover. LIFT-01: the lift fan and its vane box. LIFT-02: the drive, from the driveshaft
// through the clutch and bevel gearbox, with a roll post nozzle. Every value comes from
// src/spec/design/lift.ts.

import { SheetBuilder, type P, type Sheet, type ViewKind } from '../sheet';
import type { EngineDesign } from '../../spec/design/engine';
import type { LiftDesign } from '../../spec/design/lift';

const SCALES = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25];

/** A view scaled and centred so the given outlines fill its box. */
export function fitView(b: SheetBuilder, name: string, kind: ViewKind, shapes: P[][], box: [number, number, number, number], pad = 8) {
  const xs = shapes.flat().map((p) => p[0]), ys = shapes.flat().map((p) => p[1]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const W = box[2] - box[0] - 2 * pad, H = box[3] - box[1] - 2 * pad - 10;
  const sc = SCALES.find((k) => ((x1 - x0) * 1000) / k <= W && ((y1 - y0) * 1000) / k <= H) ?? 25;
  const cx = (box[0] + box[2]) / 2, cy = (box[1] + 10 + box[3]) / 2;
  return b.view(name, kind, [cx - (((x0 + x1) / 2) * 1000) / sc, cy - (((y0 + y1) / 2) * 1000) / sc], sc, box);
}

/** Reflection across the line through c along unit u: a half turn about that axis, seen in its plane. */
const reflect = (c: P, u: P) => (p: P): P => { const d: P = [p[0] - c[0], p[1] - c[1]], k = 2 * (d[0] * u[0] + d[1] * u[1]); return [c[0] + k * u[0] - d[0], c[1] + k * u[1] - d[1]]; };

/** The 3BSM's three segments in elevation, straight or swivelled to hover. */
export function swivelSegments(L: LiftDesign, hover: boolean): { front: P[]; mid: P[]; rear: P[]; joints: [P, P][] } {
  const { j, r, alpha: a, exitL } = L.swivel, t = Math.tan(a), x0 = j[0] - 0.25;
  const c2: P = [j[1], 0], c3: P = [j[2], 0];
  const cut2: [P, P] = [[j[1] + r * t, r], [j[1] - r * t, -r]], cut3: [P, P] = [[j[2] - r * t, r], [j[2] + r * t, -r]];
  let front: P[] = [[x0, r], cut2[0], cut2[1], [x0, -r]];
  let mid: P[] = [cut2[0], cut3[0], cut3[1], cut2[1]];
  let rear: P[] = [cut3[0], [j[2] + exitL, r], [j[2] + exitL, -r], cut3[1]];
  let joints: [P, P][] = [[[j[0], r], [j[0], -r]], cut2, cut3];
  if (hover) {
    // Everything behind bearing 2 turns half a revolution about its axis, then everything behind
    // bearing 3 about bearing 3's axis where the first turn has carried it.
    const f2 = reflect(c2, [Math.cos(a), -Math.sin(a)]);
    mid = mid.map(f2); rear = rear.map(f2);
    const c3b = f2(c3), u3 = f2([c3[0] + Math.cos(a), Math.sin(a)]), n3: P = [u3[0] - c3b[0], u3[1] - c3b[1]];
    const f3 = reflect(c3b, n3);
    rear = rear.map(f3);
    joints = [joints[0], cut2, [f2(cut3[0]), f2(cut3[1])]];
    front = front.slice();
  }
  return { front, mid, rear, joints };
}

export function swivelSheet(e: EngineDesign, L: LiftDesign, sheetNo: string): Sheet {
  const F = e.fan.F;
  const b = new SheetBuilder(F, '3BSM-01', 'Three-bearing swivel module', 'Swivel duct straight for cruise and turned down for hover, with its three bearings', 'A2');
  const { r, j } = L.swivel, wall = 0.012;

  // Cruise, in section: duct walls cut, the three bearing rings.
  const cr = swivelSegments(L, false);
  const sv = fitView(b, 'Section A-A, cruise', 'section', [cr.front, cr.mid, cr.rear], [30, 225, 300, 405]);
  for (const seg of [cr.front, cr.mid, cr.rear]) {
    const [a, bq, c, d] = seg;
    sv.cut([a, bq, [bq[0], bq[1] - wall], [a[0], a[1] - wall]], 45, 1.2);
    sv.cut([d, c, [c[0], c[1] + wall], [d[0], d[1] + wall]], -45, 1.2);
  }
  for (const [p, q] of cr.joints) {
    sv.line(p, q, 'center');
    for (const z of [p, q]) sv.poly([[z[0] - 0.02, z[1] + Math.sign(z[1]) * 0.0], [z[0] + 0.02, z[1]], [z[0] + 0.02, z[1] + Math.sign(z[1]) * 0.03], [z[0] - 0.02, z[1] + Math.sign(z[1]) * 0.03]], true, 'outline');
  }
  sv.centre(j[0] - 0.3, j[2] + L.swivel.exitL + 0.05);
  sv.dimX(j[1], j[2], r + 0.03, r + 0.03, 10, 'lift.swivel.seg');
  sv.dimY(0, r, j[2] + L.swivel.exitL, j[2] + L.swivel.exitL, 8, 'lift.swivel.r', { prefix: 'R' });
  sv.note([cr.joints[1][1][0], cr.joints[1][1][1]], -10, -12, 'Cut ', 'lift.swivel.alpha');
  ['1', '2', '3'].forEach((n, i) => { const p = sv.p(cr.joints[i][0][0], cr.joints[i][0][1] + 0.05); b.text([p[0], p[1] + 1], `Brg ${n}`, { anchor: 'middle', h: 2.4, bold: true }); });
  sv.label('Section A-A, cruise', [165, 232]);

  // Hover, in elevation: the rear two segments turned, exit pointing down and a little forward.
  const hv = swivelSegments(L, true);
  const ev = fitView(b, 'Elevation, hover', 'ortho', [hv.front, hv.mid, hv.rear], [310, 215, 585, 405]);
  ev.poly(hv.front, true); ev.poly(hv.mid, true); ev.poly(hv.rear, true);
  for (const [p, q] of hv.joints) ev.line(p, q, 'center');
  const exitMid: P = [(hv.rear[1][0] + hv.rear[2][0]) / 2, (hv.rear[1][1] + hv.rear[2][1]) / 2];
  const back: P = [(hv.rear[0][0] + hv.rear[3][0]) / 2, (hv.rear[0][1] + hv.rear[3][1]) / 2];
  const dir: P = [exitMid[0] - back[0], exitMid[1] - back[1]], dl = Math.hypot(...dir);
  ev.line(exitMid, [exitMid[0] + (dir[0] / dl) * 0.35, exitMid[1] + (dir[1] / dl) * 0.35], 'center');
  ev.line([j[0] - 0.25, 0], [j[2] + 0.9, 0], 'center');
  ev.note(exitMid, 14, -6, 'Swivel ', 'lift.swivel');
  ev.note(hv.joints[2][0], 12, 14, 'Rate ', 'lift.swivel.rate', 1);
  ev.label('Elevation, hover', [447, 222]);

  // Exploded: the three segments apart along the axis, with their bearings.
  const gap = 0.25, sh = (pts: P[], k: number) => pts.map(([x, y]) => [x + gap * k, y] as P);
  const xv = fitView(b, 'Exploded', 'exploded', [sh(cr.front, 0), sh(cr.rear, 2)], [30, 105, 300, 215]);
  [cr.front, cr.mid, cr.rear].forEach((s, k) => { xv.poly(sh(s, k), true); });
  const names = ['Front fixed duct', 'Middle segment', 'Rear segment and nozzle'];
  [cr.front, cr.mid, cr.rear].forEach((s, k) => { const pa = xv.p(sh(s, k)[1][0] - 0.05, r); b.balloon(pa, [pa[0], pa[1] + 8], k + 1); });
  cr.joints.forEach(([p], k) => { const pa = xv.p(p[0] + gap * (k + 0.5) - (k === 0 ? gap * 0.5 : 0), -r); b.balloon(pa, [pa[0], pa[1] - 8], 4 + k); });
  xv.label('Exploded', [165, 112]);

  b.text([310, 198], '3BSM data', { h: 3, bold: true });
  const row = (label: string, id: string, d?: number) => [label, { fig: id, d }];
  b.table(310, 195, [['Quantity', 56], ['Value', 30]], [
    row('Swivel angle', 'lift.swivel'), row('Swivel time', 'lift.swivelTime'), row('Swivel rate', 'lift.swivel.rate', 1),
    row('Oblique cut angle', 'lift.swivel.alpha'), row('Duct radius', 'lift.swivel.r'), row('Middle segment', 'lift.swivel.seg'),
  ], 5);

  return b.finish({
    drawingNo: 'F135-R-3BSM-01', sheetNo, scale: `1:${sv.scale}, 1:${ev.scale}, 1:${xv.scale}`,
    parts: [
      { item: 1, name: names[0], qty: 1, material: 'Titanium alloy' },
      { item: 2, name: names[1], qty: 1, material: 'Titanium alloy' },
      { item: 3, name: names[2], qty: 1, material: 'Titanium alloy, nickel petals' },
      { item: 4, name: 'Bearing 1, square to the axis', qty: 1, material: 'Steel, rolling element' },
      { item: 5, name: 'Bearing 2, oblique', qty: 1, material: 'Steel, rolling element' },
      { item: 6, name: 'Bearing 3, oblique', qty: 1, material: 'Steel, rolling element' },
    ],
    notes: [
      `Bearings 2 and 3 are cut at ${b.fig('lift.swivel.alpha')} the opposite way; half a turn of each bends the duct ${b.fig('lift.swivel')}.`,
      'Bearing 1 turns the whole duct so the bend stays in the vertical plane through the swing; drawn at its end positions only.',
      'Equal cut angles are an assumption: the real split between the two oblique bearings is not published.',
    ],
  });
}

/** LIFT-01: the lift fan in full section across the fore-aft plane, a plan view, the parts exploded. */
export function liftFanSheet(e: EngineDesign, L: LiftDesign, sheetNo: string): Sheet {
  const F = e.fan.F, f = L.fan, [s1, s2] = f.stages;
  const b = new SheetBuilder(F, 'LIFT-01', 'Lift fan', 'Two-stage counter-rotating lift fan with its hub gearbox housing and the vane box below', 'A2');
  const caseO = f.rt + f.caseT, top = f.hub.y0, bot = f.vab.y1;
  const box = (x0: number, y0: number, x1: number, y1: number): P[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const vane = (x: number, y: number): P[] => { const c = f.vab.chord * 0.18, a = -0.35; return [[x - c * Math.cos(a), y - c * Math.sin(a) - 0.004], [x + c * Math.cos(a), y + c * Math.sin(a) - 0.004], [x + c * Math.cos(a), y + c * Math.sin(a) + 0.004], [x - c * Math.cos(a), y - c * Math.sin(a) + 0.004]]; };

  // Full section.
  const outline: P[] = [[-caseO - f.lip, top], [caseO + f.lip, bot]];
  const sv = fitView(b, 'Section A-A', 'section', [outline], [30, 205, 390, 405]);
  for (const side of [1, -1]) {
    const S = (pts: P[]) => pts.map(([x, y]) => [x * side, y] as P);
    sv.cut(S(box(f.rt, 0, caseO, bot)), 45, 1.2);
    sv.arc([side * (caseO + f.lip), 0], f.lip, side > 0 ? 90 : 0, side > 0 ? 180 : 90);
    for (const s of [s1, s2]) sv.poly(S(box(f.rh, s.y1, f.rt, s.y0)), true, 'outline');
  }
  sv.cut(box(-f.rh, f.hub.y1, f.rh, f.hub.y0), -45, 2.2);
  // Gearbox in the hub: bevel gear on the fan axis, the pinion on the shaft coming in from aft.
  sv.poly([[-L.gear.rg, s1.y0 + 0.01], [L.gear.rg, s1.y0 + 0.01], [L.gear.rg * 0.7, s1.y0 + 0.05], [-L.gear.rg * 0.7, s1.y0 + 0.05]], true, 'hidden');
  sv.poly([[L.gear.rg * 0.75, s1.y0 + 0.055], [L.gear.rg * 0.75 + 0.05, s1.y0 + 0.055 - L.gear.rp * 0.3], [L.gear.rg * 0.75 + 0.05, s1.y0 + 0.055 + L.gear.rp], [L.gear.rg * 0.75, s1.y0 + 0.055 + L.gear.rp * 0.7]], true, 'hidden');
  const ys = s1.y0 + 0.055 + L.gear.rp * 0.35;
  sv.poly([[L.gear.rg * 0.75 + 0.05, ys - L.shaft.ro], [caseO + f.lip + 0.02, ys - L.shaft.ro]], false);
  sv.poly([[L.gear.rg * 0.75 + 0.05, ys + L.shaft.ro], [caseO + f.lip + 0.02, ys + L.shaft.ro]], false);
  sv.line([-caseO - f.lip, ys], [caseO + f.lip + 0.04, ys], 'center');
  for (let i = 0; i < f.vab.n; i++) { const x = -f.rt + ((i + 0.5) * 2 * f.rt) / f.vab.n; sv.cut(vane(x, (f.vab.y0 + f.vab.y1) / 2), 45, 0.8); }
  sv.line([0, top + 0.03], [0, bot - 0.03], 'center');
  sv.dimX(-f.rt, f.rt, s2.y1, s2.y1, -((f.vab.y0 - f.vab.y1) * 1000) / sv.scale - 8, 'lift.fan.D', { prefix: 'Ø' });
  sv.dimY(f.vab.y1, f.vab.y0, -caseO, -caseO, -10, 'lift.vab.depth');
  sv.note([f.rh, s1.y0], 10, 10, 'Hub R', 'lift.fan.rh');
  sv.note([(f.rh + f.rt) / 2, (s1.y0 + s1.y1) / 2], 14, 4, 'Rotor 1 ×', 'lift.LF1.Z', 0);
  sv.note([(f.rh + f.rt) / 2, (s2.y0 + s2.y1) / 2], 14, -4, 'Rotor 2 ×', 'lift.LF2.Z', 0);
  sv.note([-f.rt * 0.6, (f.vab.y0 + f.vab.y1) / 2], -10, -14, 'Louvres ×', 'lift.rule.vab', 0);
  sv.label('Section A-A', [210, 212], `Scale 1:${sv.scale}, fore-aft plane, forward to the left`);

  // Plan from above: case, hub, rotor 1 blades, the driveshaft coming in from aft.
  const pv = fitView(b, 'Plan', 'ortho', [[[-caseO - f.lip, -caseO - f.lip], [caseO + f.lip, caseO + f.lip]]], [405, 215, 585, 400], 4);
  pv.circle([0, 0], caseO + f.lip); pv.circle([0, 0], f.rt); pv.circle([0, 0], f.rh);
  for (let i = 0; i < s1.Z; i++) { const a = (2 * Math.PI * i) / s1.Z, tw = 0.25; pv.poly([[f.rh * Math.cos(a), f.rh * Math.sin(a)], [f.rt * Math.cos(a + tw), f.rt * Math.sin(a + tw)]], false, 'thin'); }
  pv.poly([[f.rh, L.shaft.ro], [caseO + f.lip, L.shaft.ro]], false); pv.poly([[f.rh, -L.shaft.ro], [caseO + f.lip, -L.shaft.ro]], false);
  pv.centre(-caseO - f.lip - 0.02, caseO + f.lip + 0.02);
  pv.line([0, -caseO - f.lip - 0.02], [0, caseO + f.lip + 0.02], 'center');
  pv.note([caseO + f.lip * 0.5, L.shaft.ro], -14, 40, 'Driveshaft in, ratio ', 'lift.gear.ratio', 2);
  pv.label('Plan', [495, 222], `Scale 1:${pv.scale}, from above, forward to the left`);

  // Exploded down the fan axis, both halves of each part.
  const gap = 0.1, mirror = (pts: P[]) => [pts, pts.map(([x, y]) => [-x, y] as P)];
  const pieces: { pts: P[][]; name: string; qty: number | string; material: string }[] = [
    { pts: mirror(box(f.rt, bot, caseO, 0)), name: 'Fan case and inlet lip', qty: 1, material: 'Titanium alloy' },
    { pts: [box(-f.rh, f.hub.y1, f.rh, f.hub.y0)], name: 'Hub and gearbox housing', qty: 1, material: 'Titanium alloy' },
    { pts: mirror(box(f.rh, s1.y1, f.rt, s1.y0)), name: 'Rotor 1 blisk', qty: 1, material: 'Ti-6Al-4V, hollow blades' },
    { pts: mirror(box(f.rh, s2.y1, f.rt, s2.y0)), name: 'Rotor 2 blisk', qty: 1, material: 'Ti-6Al-4V' },
    { pts: [box(-f.rt, f.vab.y1, f.rt, f.vab.y0)], name: 'Vane box', qty: 1, material: 'Titanium alloy' },
  ];
  // Each part sits a gap below the bottom of the one above it.
  let floor = Infinity;
  const shifted = pieces.map((q) => {
    const ys = q.pts.flat().map((p) => p[1]), topY = Math.max(...ys), dy = floor === Infinity ? 0 : floor - gap * 0.4 - topY;
    floor = Math.min(...ys) + dy;
    return q.pts.map((pts) => pts.map(([x, y]) => [x, y + dy] as P));
  });
  const xv = fitView(b, 'Exploded', 'exploded', shifted.flat(), [30, 105, 250, 200], 4);
  shifted.forEach((ps, i) => {
    for (const pts of ps) xv.poly(pts, true);
    const r = ps[0], pa = xv.p(Math.max(...r.map((q) => q[0])), (r[1][1] + r[2][1]) / 2);
    b.balloon(pa, [Math.min(245, pa[0] + 12), pa[1]], i + 1);
  });
  xv.label('Exploded', [140, 112], `Scale 1:${xv.scale}, down the fan axis`);

  b.text([262, 198], 'Lift fan data', { h: 3, bold: true });
  const row = (label: string, id: string, d?: number) => [label, { fig: id, d }];
  b.table(262, 195, [['Quantity', 56], ['Value', 30]], [
    row('Diameter', 'lift.fan.D'), row('Thrust', 'lift.fan.T'), row('Shaft power', 'lift.P'), row('Speed', 'lift.fan.omega'),
    row('Figure of merit', 'lift.FM', 2), row('Rotor 1 blades', 'lift.LF1.Z', 0), row('Rotor 2 blades', 'lift.LF2.Z', 0),
    row('Blade chord', 'lift.LF1.chord'), row('Gearbox ratio', 'lift.gear.ratio', 2), row('Vane box depth', 'lift.vab.depth'),
  ], 5);

  return b.finish({
    drawingNo: 'F135-R-LIFT-01', sheetNo, scale: `1:${sv.scale}, 1:${pv.scale}, 1:${xv.scale}`,
    parts: pieces.map((q, i) => ({ item: i + 1, name: q.name, qty: q.qty, material: q.material })),
    notes: [
      `Published: ${b.fig('lift.fan.D')} across, ${b.fig('lift.fan.T')} of cold thrust from ${b.fig('lift.P')} of shaft power.`,
      `Speed from a ${b.fig('lift.rule.tip')} tip-speed rule; the two rotors turn opposite ways, so no stator sits between them.`,
      `Figure of merit ${b.fig('lift.FM', 2)}: the published thrust and power imply a fan near the best a ducted fan does.`,
    ],
  });
}

/** LIFT-02: the drive to the lift fan and a roll post. Driveshaft, clutch, bevel gearbox, roll post nozzle. */
export function liftDriveSheet(e: EngineDesign, L: LiftDesign, sheetNo: string): Sheet {
  const F = e.fan.F, s = L.shaft, c = L.clutch, g = L.gear, rp = L.rollPost;
  const b = new SheetBuilder(F, 'LIFT-02', 'Lift fan drive and roll posts', 'Driveshaft from the front of the LP spool, clutch and bevel gearbox at the fan, and a roll post nozzle', 'A2');
  const box = (x0: number, y0: number, x1: number, y1: number): P[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

  // Driveshaft in section: a hollow tube with a flexible diaphragm coupling at each end.
  const cpl = s.ro * 2.2, cw = 0.03;
  const sv = fitView(b, 'Driveshaft, section A-A', 'section', [[[-cw * 2, -cpl], [s.L + cw * 2, cpl]]], [30, 300, 585, 405], 4);
  sv.cut(box(0, s.ri, s.L, s.ro), 45, 1); sv.cut(box(0, -s.ro, s.L, -s.ri), 45, 1);
  for (const x of [0, s.L]) {
    const d = x === 0 ? -1 : 1;
    sv.cut(box(x + (d < 0 ? -cw : 0), s.ri, x + (d < 0 ? 0 : cw), cpl), -45, 0.8);
    sv.cut(box(x + (d < 0 ? -cw : 0), -cpl, x + (d < 0 ? 0 : cw), -s.ri), -45, 0.8);
  }
  sv.centre(-cw * 3, s.L + cw * 3);
  sv.dimX(0, s.L, cpl, cpl, 6, 'lift.layout.L');
  sv.note([s.L * 0.3, s.ro], 8, 10, 'Tube R', 'lift.shaft.ro');
  sv.label('Driveshaft, section A-A', [307, 307], `Scale 1:${sv.scale}, engine end on the right`);

  // Clutch pack in section, about the shaft axis.
  const stack = c.plates * 2 * c.plateT + c.plateT;
  const cv = fitView(b, 'Clutch, section B-B', 'section', [[[-0.03, -c.ro - 0.02], [stack + 0.03, c.ro + 0.02]]], [30, 200, 150, 295], 4);
  for (let i = 0; i < c.plates * 2 + 1; i++) {
    const x = i * c.plateT, friction = i % 2 === 1;
    for (const sgn of [1, -1]) {
      const p = friction ? box(x, sgn * c.ri, x + c.plateT * 0.9, sgn * c.ro) : box(x, sgn * (c.ri * 0.7), x + c.plateT * 0.9, sgn * (c.ro * 0.92));
      if (friction) cv.cut(p, 45, 0.6); else cv.poly(p, true);
    }
  }
  cv.poly(box(-0.02, -c.ro - 0.012, stack + 0.02, c.ro + 0.012), true, 'thin');
  cv.centre(-0.03, stack + 0.03);
  cv.dimY(0, c.ro, stack, stack, 8, 'lift.rule.clutchRo', { prefix: 'R' });
  cv.note([stack / 2, c.ri], 10, -16, 'Plates ×', 'lift.clutch.plates', 0);
  cv.label('Clutch, section B-B', [90, 206]);

  // Bevel gearbox: the pinion on the shaft axis (horizontal), the gear on the fan axis (vertical).
  const fw = g.rp * 0.6;
  const pinion: P[] = [[g.rg, g.rp], [g.rg + fw, g.rp * 0.75], [g.rg + fw, -g.rp * 0.75], [g.rg, -g.rp]];
  const gear: P[] = [[-g.rg, g.rp + 0.004], [g.rg, g.rp + 0.004], [g.rg * 0.8, g.rp + 0.004 + fw], [-g.rg * 0.8, g.rp + 0.004 + fw]];
  const gv = fitView(b, 'Bevel gearbox', 'ortho', [pinion, gear, [[g.rg + fw + 0.1, 0]]], [160, 200, 290, 295], 4);
  gv.cut(pinion, 45, 0.8); gv.cut(gear, -45, 0.8);
  gv.poly(box(g.rg + fw, -s.ro, g.rg + fw + 0.1, s.ro), true);
  gv.line([0, -0.01], [0, g.rp + fw + 0.03], 'center');
  gv.line([g.rg - 0.01, 0], [g.rg + fw + 0.12, 0], 'center');
  gv.dimX(0, g.rg, g.rp + fw + 0.004, g.rp + fw + 0.004, 6, 'lift.gear.rg', { prefix: 'R' });
  gv.dimY(0, g.rp, g.rg + fw, g.rg + fw, 6, 'lift.rule.pinion', { prefix: 'R' });
  gv.label('Bevel gearbox', [225, 206]);

  // Roll post: bypass duct out to a downward nozzle with its shut-off valve.
  const dR = rp.d, duct = dR * 1.4;
  const pv = fitView(b, 'Roll post, section C-C', 'section', [[[-duct, -dR * 1.6], [duct * 3.2, duct]]], [300, 200, 445, 295], 4);
  pv.poly([[-duct, duct / 2], [duct * 2.5, duct / 2], [duct * 2.5 + dR / 2, -dR * 1.4], [duct * 2.5 - dR / 2, -dR * 1.4], [duct * 2.5 - dR / 2, -duct / 2], [-duct, -duct / 2]], true);
  pv.line([duct * 2.5 - dR / 2, -dR * 0.6], [duct * 2.5 + dR / 2, -dR * 0.3], 'outline');
  pv.dimX(duct * 2.5 - dR / 2, duct * 2.5 + dR / 2, -dR * 1.4, -dR * 1.4, -6, 'lift.roll.d', { prefix: 'Ø' });
  pv.note([duct * 2.5, -dR * 0.45], -34, -14, 'Valve; thrust each ', 'lift.roll.Teach');
  pv.label('Roll post, C-C', [372, 206]);

  // Exploded drive line, left to right: gearbox, clutch, coupling, shaft, coupling.
  const xs: { pts: P[]; name: string; qty: number | string; material: string }[] = [
    { pts: gear, name: 'Bevel gear, fan axis', qty: 2, material: 'Carburised steel' },
    { pts: pinion, name: 'Bevel pinion', qty: 1, material: 'Carburised steel' },
    { pts: box(0, -c.ro, stack, c.ro), name: 'Clutch pack', qty: b.fig('lift.clutch.plates', 0), material: 'Carbon friction plates, steel' },
    { pts: box(0, -cpl, cw, cpl), name: 'Diaphragm coupling', qty: 2, material: 'Steel' },
    { pts: box(0, -s.ro, s.L * 0.25, s.ro), name: 'Driveshaft tube', qty: 1, material: 'Ti-6Al-4V' },
    { pts: box(-duct, -duct / 2, duct * 2.5, duct / 2), name: 'Roll post duct and nozzle', qty: 2, material: 'Titanium alloy' },
  ];
  let x = 0;
  const laid = xs.map((q) => { const minX = Math.min(...q.pts.map((p) => p[0])), maxX = Math.max(...q.pts.map((p) => p[0])), dx = x - minX; x += maxX - minX + 0.06; return q.pts.map(([px, py]) => [px + dx, py] as P); });
  const ev = fitView(b, 'Exploded', 'exploded', laid, [30, 105, 390, 195], 4);
  laid.forEach((pts, i) => { ev.poly(pts, true); const top = pts.reduce((m, p) => (p[1] > m[1] ? p : m)); const pa = ev.p(...top); b.balloon(pa, [pa[0], Math.min(188, pa[1] + 8)], i + 1); });
  ev.label('Exploded', [210, 112], `Scale 1:${ev.scale}, driveshaft shown cut short`);

  b.text([455, 293], 'Drive data', { h: 3, bold: true });
  const row = (label: string, id: string, d?: number) => [label, { fig: id, d }];
  b.table(455, 290, [['Quantity', 96], ['Value', 34]], [
    row('Shaft power', 'lift.P'), row('Shaft speed', 'fan.omega'), row('Shaft torque', 'lift.shaft.T'), row('Torque per rotor', 'lift.gear.Qeach'),
    row('Gearbox ratio', 'lift.gear.ratio', 2), row('Clutch faces', 'lift.clutch.faces', 0), row('Roll post area', 'lift.roll.A', 4), row('Roll post thrust, each', 'lift.roll.Teach'),
  ], 5);

  return b.finish({
    drawingNo: 'F135-R-LIFT-02', sheetNo, scale: `1:${sv.scale}, 1:${cv.scale}, 1:${gv.scale}, 1:${pv.scale}, 1:${ev.scale}`,
    parts: xs.map((q, i) => ({ item: i + 1, name: q.name, qty: q.qty, material: q.material })),
    notes: [
      `Shaft runs at LP spool speed and carries ${b.fig('lift.shaft.T')}; tube sized at the titanium shear limit over ${b.fig('lift.rule.proof', 1)}.`,
      `Clutch: ${b.fig('lift.clutch.faces', 0)} dry faces at ${b.fig('lift.rule.mu', 2)} friction carry the proof torque; it engages at speed for conversion.`,
      `Roll post thrust is the trade-press figure, taken as each post; nozzle area from the cycle's bypass state, not the hover state.`,
    ],
  });
}
