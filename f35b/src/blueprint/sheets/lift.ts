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
