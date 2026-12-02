// GA-01: the engine general arrangement. A half section over a half elevation, a view on the inlet
// and the engine exploded into its modules.

import { SheetBuilder, type P, type Sheet } from '../sheet';
import type { EngineDesign } from '../../spec/design/engine';
import { engineSilhouette, fanSection, modules, silhouetteAt } from './common';
import { FAN01_SCALE } from './fan';

export function gaSheet(e: EngineDesign): Sheet {
  const f = e.fan, F = f.F;
  const b = new SheetBuilder(F, 'GA-01', 'F135-PW-600 general arrangement', 'Two-spool afterburning turbofan with shaft drive to the STOVL lift fan', 'A2');
  const sil = engineSilhouette(e);

  // Half section over half elevation.
  const sv = b.view('Half section, half elevation', 'section', [305 - ((e.x0 + e.x9 + 0.1) / 2) * 100, 290], 10, [20, 225, 590, 400]);
  fanSection(sv, f, { bearings: true });
  // Core gas path.
  const core = e.rows, hpc = core.filter((r) => r.kind === 'hpc');
  const burner = e.ducts.find((d) => d.id === 'burner')!, mix = e.ducts.find((d) => d.id === 'mixer')!, ab = e.ducts.find((d) => d.id === 'afterburner')!;
  const S3 = f.stators[2], sx = f.splitter.x, gx = hpc[0].x - hpc[0].chord;
  const neck = (r0: number, r1: number): P[] => Array.from({ length: 13 }, (_, i) => { const t = i / 12; return [sx + (gx - sx) * t, r0 + (r1 - r0) * (1 - Math.cos(Math.PI * t)) / 2] as P; });
  const turb = core.filter((r) => r.kind !== 'hpc');
  const inner: P[] = [...neck(S3.rh1, hpc[0].hub), ...hpc.map((r) => [r.x, r.hub] as P), [burner.x0, burner.r0[0]], [burner.x1, burner.r1[0]], ...turb.map((r) => [r.x, r.hub] as P), [mix.x0, mix.r0[0]]];
  const outer: P[] = [...neck(f.splitter.r, hpc[0].tip), ...hpc.map((r) => [r.x, r.tip] as P), [burner.x0, burner.r0[1]], [burner.x1, burner.r1[1]], ...turb.map((r) => [r.x, r.tip] as P), [mix.x0, mix.r0[1]]];
  sv.poly(inner); sv.poly(outer);
  for (const r of core) sv.poly([[r.x - r.chord / 2, r.hub], [r.x - r.chord / 2, r.tip], [r.x + r.chord / 2, r.tip], [r.x + r.chord / 2, r.hub]], true, 'thin');
  const lh = (burner.r0[1] - burner.r0[0]) * 0.18;
  sv.poly([[burner.x0 + 0.02, burner.r0[0] + lh], [burner.x0, (burner.r0[0] + burner.r0[1]) / 2], [burner.x0 + 0.02, burner.r0[1] - lh], [burner.x1, burner.r1[1] - lh], [burner.x1, burner.r1[0] + lh]], true, 'thin');
  // Core case and the bypass duct's outer wall.
  sv.poly([[sx + 2 * S3.width, e.coreOuter], [mix.x0, e.coreOuter]], false);
  sv.poly(sil, false);
  sv.poly(sil.slice(1, 3).map(([x, r]) => [x, r - 0.012] as P), false, 'thin');
  // Mixer, tail cone, augmentor and nozzle.
  sv.poly([[mix.x0, mix.r0[1]], [mix.x1, (mix.r0[1] + mix.r1[1]) / 2]], false);
  sv.poly([[mix.x0, mix.r0[0]], [mix.x0 + 0.6 * (mix.x1 - mix.x0), 0]], false);
  sv.poly([[ab.x0, e.nozzle.r7 * 0.95], [ab.x1, e.nozzle.r7 * 0.95]], false, 'hidden');
  for (const k of [0.35, 0.7]) { const x = ab.x0 + 0.12, r = e.nozzle.r7 * k; sv.poly([[x + 0.04, r + 0.025], [x, r], [x + 0.04, r - 0.025]], false, 'thin'); }
  sv.poly([[mix.x1, (mix.r0[1] + mix.r1[1]) / 2], [ab.x0, e.nozzle.r7], [e.nozzle.x0, e.nozzle.r7], [e.nozzle.x8, e.nozzle.r8], [e.nozzle.x9, Math.max(e.nozzle.r9, e.nozzle.r8)]], false);
  // LP shaft through the core.
  sv.cut([[f.shaft.x1, e.lpShaft.ri], [e.lpShaft.x1, e.lpShaft.ri], [e.lpShaft.x1, e.lpShaft.ro], [f.shaft.x1, e.lpShaft.ro]]);
  // Its intershaft (No. 4) and rear (No. 5) bearings: outer race and roller.
  const race = 0.012, w = 0.03;
  for (const q of e.lpShaft.bearings.slice(1)) {
    sv.poly([[q.x - w / 2, e.lpShaft.ro], [q.x + w / 2, e.lpShaft.ro], [q.x + w / 2, e.lpShaft.ro + 2 * race], [q.x - w / 2, e.lpShaft.ro + 2 * race]], true);
    sv.circle([q.x, e.lpShaft.ro + race], race * 0.7);
  }
  // Lower half: the outside.
  const low = sil.map(([x, r]) => [x, -r] as P);
  sv.poly(low, false);
  sv.line([sil[0][0], -sil[0][1]], [sil[1][0], -sil[1][1]]);
  sv.line([e.nozzle.x9, 0], [e.nozzle.x9, -sil[sil.length - 1][1]]);
  for (const m of modules(e).slice(1)) sv.line([m.x0, 0], [m.x0, -silhouetteAt(sil, m.x0)], 'thin');
  sv.centre(e.x0 - 0.1, e.x9 + 0.1);
  sv.label('Half section, half elevation', [255, 222]);

  // Station dimensions from the first fan rotor's leading edge, then the overall length.
  const st: [string, number][] = [['eng.hpc.x0', F.v('eng.hpc.x0')], ['eng.burner.x0', F.v('eng.burner.x0')], ['eng.hpt.x0', F.v('eng.hpt.x0')], ['eng.lpt.x1', F.v('eng.lpt.x1')], ['eng.ab.x0', F.v('eng.ab.x0')], ['eng.noz.x9', F.v('eng.noz.x9')]];
  const top = sv.p(0, e.outerFan)[1];
  st.forEach(([id, x], i) => sv.dimX(0, x, f.rt, silhouetteAt(sil, x), 0, id, { at: top + 8 + 6.5 * i }));
  sv.dimX(f.nose.x0, e.x9, 0, silhouetteAt(sil, e.x9), 0, 'eng.length', { at: top + 8 + 6.5 * st.length + 2 });
  sv.dimY(0, Math.max(e.nozzle.r9, e.nozzle.r8), e.nozzle.x9, e.nozzle.x9, 8, 'eng.r9', { prefix: 'R' });
  sv.note([e.nozzle.x8, e.nozzle.r8], -6, -14, 'Throat R', 'eng.r8');
  sv.note([1.0, e.coreOuter], 4, 9, 'Core case R', 'eng.coreR');
  const [, b4, b5] = e.lpShaft.bearings;
  sv.note([(e.lpShaft.bearings[0].x + b4.x) / 2, e.lpShaft.ri], -8, -16, 'LP shaft R', 'eng.lpShaft.ro');
  sv.note([b4.x, e.lpShaft.ri], 6, -24, 'No. 4 intershaft brg, span ', 'eng.lpShaft.L1');
  sv.note([b5.x, e.lpShaft.ri], 6, -12, 'No. 5 brg, span ', 'eng.lpShaft.L2');
  sv.note([f.rotors[0].xc, f.rt * 0.7], 14, -64, 'Fan ', 'fan.omega');
  // The fan is small at this scale: ring it as detail A, drawn larger on FAN-01.
  const dx0 = f.igv.x0, dx1 = f.splitter.x, dc: P = [(dx0 + dx1) / 2, f.rt * 0.5], dr = Math.max((dx1 - dx0) / 2, f.rt * 0.5) + 0.04;
  sv.circle(dc, dr, 'center');
  const tag = sv.p(dc[0] - dr * Math.cos(Math.PI / 4), dc[1] - dr * Math.sin(Math.PI / 4));
  const bub: P = [tag[0] - 6, tag[1] - 6];
  b.line(tag, [bub[0] + 2.6, bub[1] + 2.6], 'thin');
  b.circle(bub, 3.6, 'thin');
  b.text([bub[0], bub[1] - 1.2], 'A', { anchor: 'middle', h: 3, bold: true });
  b.text([bub[0] - 3.6, bub[1] - 8], `Detail A: fan module at 1:${FAN01_SCALE} on FAN-01`, { h: 2.4 });

  // View on the inlet.
  const fv = b.view('View on inlet', 'ortho', [545, 150], 20, [500, 112, 590, 190]);
  fv.circle([0, 0], e.bypassOuter);
  fv.circle([0, 0], f.fanCase.ri, 'thin');
  fv.circle([0, 0], f.splitter.r, 'hidden');
  fv.circle([0, 0], f.igv.rh0);
  for (let i = 0; i < f.igv.Z; i++) { const a = (2 * Math.PI * i) / f.igv.Z; fv.line([f.igv.rh0 * Math.cos(a), f.igv.rh0 * Math.sin(a)], [f.fanCase.ri * Math.cos(a), f.fanCase.ri * Math.sin(a)], 'thin'); }
  fv.line([-e.bypassOuter - 0.05, 0], [e.bypassOuter + 0.05, 0], 'center');
  fv.line([0, -e.bypassOuter - 0.05], [0, e.bypassOuter + 0.05], 'center');
  fv.dimR([0, 0], e.bypassOuter, 50, 'eng.outerD', { diameter: true, len: 8 });
  fv.dimR([0, 0], f.rt, 205, 'fan.rtFig', { diameter: true, len: 14 });
  fv.note([0, f.igv.rh0 * 0.7], 12, -40, 'Guide vanes: ', 'fan.IGV.Z');
  fv.label('View on inlet', [545, 116]);

  // Exploded into modules.
  const mods = modules(e);
  const ev = b.view('Modules exploded', 'exploded', [45 - (f.fanCase.x0 * 1000) / 20, 150], 20, [40, 110, 400, 185]);
  const gap = 0.3;
  mods.forEach((m, i) => {
    const dx = i * gap;
    const xs = [m.x0, ...sil.map(([x]) => x).filter((x) => x > m.x0 && x < m.x1), m.x1];
    const up = xs.map((x) => [x + dx, silhouetteAt(sil, x)] as P);
    const shape: P[] = [...up, ...[...up].reverse().map(([x, r]) => [x, -r] as P)];
    ev.poly(shape, true);
    ev.line([m.x0 + dx, 0], [m.x1 + dx, 0], 'center');
    const top = ev.p(((m.x0 + m.x1) / 2) + dx, silhouetteAt(sil, (m.x0 + m.x1) / 2));
    b.balloon([top[0], top[1] - 1], [top[0], 178], i + 1);
  });
  ev.label('Modules exploded', [220, 112]);

  return b.finish({
    drawingNo: 'F135-R-GA-01', sheetNo: '1 of 13', scale: '1:10, 1:20',
    parts: mods.map((m, i) => ({ item: i + 1, name: m.name, qty: 1, material: m.id === 'fan' ? 'Ti-6Al-4V' : 'See module sheet', mass: m.id === 'fan' ? b.fig('fan.mass') : undefined })),
    notes: [
      `Engine length ${b.fig('eng.length')} against ${b.fig('eng.lengthPub')} published: the modules restacked behind the fan from typical-practice proportions.`,
      `Case ${b.fig('eng.outerD')} across against ${b.fig('eng.maxDpub')} published maximum diameter.`,
      `LP shaft on bearings No. 2, 4 and 5; sized for stiffness to R ${b.fig('eng.lpShaft.ro')}, its first bending critical is ${b.fig('eng.lpShaft.omegaC')}, ${b.fig('eng.lpShaft.ratio', 2)} times the maximum speed.`,
      `Modules on sheets FAN-01 to LIFT-02.`,
    ],
  });
}
