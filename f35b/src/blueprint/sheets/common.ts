// Drawing pieces several sheets share: the fan module in meridional section, bearing symbols and
// the engine's outside silhouette. All geometry comes from the design objects in src/spec/design.

import type { P, View } from '../sheet';
import type { Bearing, Disc, FanDesign, FanRow } from '../../spec/design/fan';
import type { EngineDesign } from '../../spec/design/engine';

/** Hub radius of the fan gas path at x. */
export function hubAt(fan: FanDesign, x: number): number {
  const h = fan.hub;
  if (x <= h[0][0]) return h[0][1];
  for (let i = 1; i < h.length; i++) if (x <= h[i][0]) {
    const [x0, r0] = h[i - 1], [x1, r1] = h[i];
    return x1 === x0 ? r1 : r0 + ((r1 - r0) * (x - x0)) / (x1 - x0);
  }
  return h[h.length - 1][1];
}

/** A blade or vane in meridional view: leading edge, tip, trailing edge, hub. */
export function rowPoly(fan: FanDesign, r: FanRow): P[] {
  const top = r.kind === 'rotor' ? r.rt : fan.fanCase.ri;
  return [[r.x0, r.rh0], [r.x0, top], [r.x1, top], [r.x1, r.rh1]];
}

/** Rim, web and bore of a disc as three closed outlines, rim top following the hub line. */
export function discPolys(fan: FanDesign, d: Disc): P[][] {
  const xa = d.xc - d.rimW / 2, xb = d.xc + d.rimW / 2;
  return [
    [[xa, hubAt(fan, xa)], [xb, hubAt(fan, xb)], [xb, d.rimIn], [xa, d.rimIn]],
    [[d.xc - d.webT / 2, d.rimIn], [d.xc + d.webT / 2, d.rimIn], [d.xc + d.webT / 2, d.webIn], [d.xc - d.webT / 2, d.webIn]],
    [[d.xc - d.boreW / 2, d.webIn], [d.xc + d.boreW / 2, d.webIn], [d.xc + d.boreW / 2, d.boreIn], [d.xc - d.boreW / 2, d.boreIn]],
  ];
}

/** Rolling bearing in section: inner and outer races cut, the rolling element drawn. */
export function bearing(v: View, b: Bearing, sign = 1) {
  const ri = b.d / 2, ro = b.D / 2, h = (b.D - b.d) / 2, race = h * 0.28, x0 = b.x - b.B / 2, x1 = b.x + b.B / 2;
  const S = (pts: P[]) => pts.map(([x, y]) => [x, y * sign] as P);
  v.cut(S([[x0, ri], [x1, ri], [x1, ri + race], [x0, ri + race]]), 45, 0.9);
  v.cut(S([[x0, ro - race], [x1, ro - race], [x1, ro], [x0, ro]]), -45, 0.9);
  const rm = (b.d + b.D) / 4;
  if (b.kind === 'ball') v.circle([b.x, rm * sign], b.Dw / 2);
  else v.poly(S([[b.x - b.Dw / 2, rm - b.Dw / 2], [b.x + b.Dw / 2, rm - b.Dw / 2], [b.x + b.Dw / 2, rm + b.Dw / 2], [b.x - b.Dw / 2, rm + b.Dw / 2]]), true);
}

/** The fan module in meridional half-section, above the axis. */
export function fanSection(v: View, fan: FanDesign, o: { hatch?: boolean; bearings?: boolean } = {}) {
  const hatch = o.hatch ?? true;
  const body = (pts: P[], a = 45) => (hatch ? v.cut(pts, a) : v.poly(pts, true));
  // Nose fairing and hub line.
  v.poly(fan.hub.filter(([x]) => x <= fan.splitter.x), false);
  // Blades and vanes.
  for (const r of fan.rows) v.poly(rowPoly(fan, r), true, r.kind === 'rotor' ? 'outline' : 'thin');
  // Discs and the drum that ties them.
  for (const d of fan.discs) for (const p of discPolys(fan, d)) body(p, 45);
  for (let i = 0; i + 1 < fan.discs.length; i++) {
    const a = fan.discs[i], b = fan.discs[i + 1], t = Math.min(a.webT, b.webT);
    body([[a.xc + a.rimW / 2, a.rimIn], [b.xc - b.rimW / 2, b.rimIn], [b.xc - b.rimW / 2, b.rimIn + t], [a.xc + a.rimW / 2, a.rimIn + t]], -45);
  }
  // Drive cone from the last disc bore to the LP shaft, ahead of the No. 2 bearing.
  const d3 = fan.discs[fan.discs.length - 1], s = fan.shaft, b2 = fan.bearings.find((b) => b.kind === 'ball')!;
  const xc = b2.x - b2.B, t = d3.webT;
  body([[d3.xc - d3.boreW / 2, d3.boreIn], [d3.xc + d3.boreW / 2, d3.boreIn], [xc, s.ro + t], [xc - t, s.ro]], -45);
  // LP shaft and the drive stub to the lift fan.
  body([[s.xStub, s.ri], [s.x1, s.ri], [s.x1, s.ro], [s.xStub, s.ro]], 45);
  body([[s.x0, s.stubRi], [s.xStub, s.stubRi], [s.xStub, s.stubRo], [s.x0, s.stubRo]], 45);
  // Fan case, zone by zone.
  for (const z of fan.fanCase.zones) body([[z.x0, fan.fanCase.ri], [z.x1, fan.fanCase.ri], [z.x1, fan.fanCase.ri + z.t], [z.x0, fan.fanCase.ri + z.t]], -45);
  // Splitter lip.
  const S3 = fan.stators[2];
  v.poly([[fan.splitter.x, fan.splitter.r], [fan.splitter.x + 2 * S3.width, fan.splitter.r * 1.004]], false);
  v.poly([[fan.splitter.x, fan.splitter.r], [fan.splitter.x + 2 * S3.width, fan.splitter.r * 0.97]], false);
  if (o.bearings ?? true) for (const b of fan.bearings) bearing(v, b);
}

/** Upper outside silhouette of the whole engine, nose of the fan case to nozzle exit. */
export function engineSilhouette(e: EngineDesign): P[] {
  const f = e.fan, n = e.nozzle;
  const ab = e.ducts.find((d) => d.id === 'afterburner')!, mix = e.ducts.find((d) => d.id === 'mixer')!;
  const r7 = n.r7 * 1.12;
  return [
    [f.fanCase.x0, f.fanCase.ri], [f.fanCase.x0, e.outerFan], [mix.x1, e.bypassOuter],
    [ab.x0 + 0.35 * (ab.x1 - ab.x0), r7], [n.x0, r7], [n.x9, Math.max(n.r9, n.r8) * 1.06], [n.x9, Math.max(n.r9, n.r8)],
  ];
}

/** Module boundaries along the axis, for the GA's flange lines and exploded view. */
export function modules(e: EngineDesign): { id: string; name: string; x0: number; x1: number }[] {
  const f = e.fan, d = (id: string) => e.ducts.find((q) => q.id === id)!;
  const rows = (k: string) => e.rows.filter((r) => r.kind === k);
  const hpt = rows('hpt'), lpt = rows('lpt');
  const hptX0 = hpt[0].x - hpt[0].chord / 2, lptX0 = lpt[0].x - lpt[0].chord * 0.6, lptX1 = lpt[lpt.length - 1].x + lpt[lpt.length - 1].chord;
  return [
    { id: 'fan', name: 'Fan module', x0: f.fanCase.x0, x1: f.splitter.x + f.stators[2].width * 2 },
    { id: 'hpc', name: 'HP compressor and diffuser', x0: f.splitter.x + f.stators[2].width * 2, x1: d('burner').x0 },
    { id: 'burner', name: 'Combustor', x0: d('burner').x0, x1: hptX0 },
    { id: 'hpt', name: 'HP turbine', x0: hptX0, x1: lptX0 },
    { id: 'lpt', name: 'LP turbine', x0: lptX0, x1: lptX1 },
    { id: 'ab', name: 'Mixer and augmentor', x0: lptX1, x1: e.nozzle.x0 },
    { id: 'nozzle', name: 'Exhaust nozzle', x0: e.nozzle.x0, x1: e.nozzle.x9 },
  ];
}

/** Silhouette radius at x. */
export function silhouetteAt(sil: P[], x: number): number {
  for (let i = 1; i < sil.length; i++) {
    const [x0, r0] = sil[i - 1], [x1, r1] = sil[i];
    if (x >= x0 && x <= x1 && x1 > x0) return r0 + ((r1 - r0) * (x - x0)) / (x1 - x0);
  }
  return x < sil[0][0] ? sil[1][1] : sil[sil.length - 2][1];
}
