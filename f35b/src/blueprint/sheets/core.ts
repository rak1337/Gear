// HPC-01, HPT-01 and LPT-01: the core turbomachinery modules, one sheet each. A half section of the
// blading, discs, case and shafts; a view on the first rotor; the rows pulled apart along the axis;
// and a row table with the blade sizing. Every value drawn or printed comes from src/spec/design.

import { SheetBuilder, type P, type PartRow, type Sheet } from '../sheet';
import type { EngineDesign } from '../../spec/design/engine';
import type { CoreDesign, CoreDisc, CoreModule, CoreRow, Shell } from '../../spec/design/core';

const ALLOY = { ti: 'Ti-6Al-4V', ni: 'Nickel superalloy' } as const;
const SCALES = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20];
const fitScale = (len: number, room: number) => SCALES.find((k) => (len * 1000) / k <= room) ?? 20;

/** Blade or vane in meridional view. */
export const rowPoly = (r: CoreRow): P[] => [[r.x0, r.rh], [r.x0, r.rt], [r.x1, r.rt], [r.x1, r.rh]];

/** Rim, web and bore of a core disc, rim top on the blade's hub line. */
export function corePolys(r: CoreRow, d: CoreDisc): P[][] {
  const xa = d.xc - d.rimW / 2, xb = d.xc + d.rimW / 2, w = d.webT / 2, b = d.boreW / 2;
  return [
    [[xa, r.rh], [xb, r.rh], [xb, d.rimIn], [xa, d.rimIn]],
    [[d.xc - w, d.rimIn], [d.xc + w, d.rimIn], [d.xc + w, d.webIn], [d.xc - w, d.webIn]],
    [[d.xc - b, d.webIn], [d.xc + b, d.webIn], [d.xc + b, d.boreIn], [d.xc - b, d.boreIn]],
  ];
}

/** A wall of given thickness along a shell's polyline. */
export function shellPoly(s: Shell, outward = true): P[] {
  const a = s.x.map((x, i) => [x, s.r[i]] as P);
  const b = s.x.map((x, i) => [x, s.r[i] + (outward ? s.t : -s.t)] as P).reverse();
  return [...a, ...b];
}

const META: Record<CoreModule, { id: string; title: string; sub: string; no: string; caseOf: (c: CoreDesign) => Shell }> = {
  hpc: { id: 'HPC-01', title: 'HP compressor', sub: 'Six-stage high-pressure compressor: blading, blisk drum, case and exit guide vanes', no: '6', caseOf: (c) => c.hpcCase },
  hpt: { id: 'HPT-01', title: 'HP turbine', sub: 'Single-stage cooled high-pressure turbine: nozzle guide vanes, rotor, disc and case', no: '8', caseOf: (c) => c.hptCase },
  lpt: { id: 'LPT-01', title: 'LP turbine', sub: 'Two-stage low-pressure turbine driving the fan and, through the shaft, the lift fan', no: '9', caseOf: (c) => c.lptCase },
};

export function turboSheet(e: EngineDesign, c: CoreDesign, mod: CoreModule, of: number): Sheet {
  const F = e.fan.F, m = META[mod];
  const b = new SheetBuilder(F, m.id, m.title, m.sub, 'A2');
  const rows = c.rows.filter((r) => r.module === mod), rotors = rows.filter((r) => r.kind === 'rotor');
  const discs = c.discs.filter((d) => rotors.some((r) => r.id === d.row));
  const rowOf = (d: CoreDisc) => rows.find((r) => r.id === d.row)!;
  const cs = m.caseOf(c);
  const x0 = Math.min(rows[0].x0, cs.x[0]), x1 = Math.max(rows.at(-1)!.x1, cs.x.at(-1)!);
  const rTop = Math.max(...cs.r) + cs.t, rBase = c.shafts.lp.ri - 0.004;

  // Half section.
  const sc = Math.max(fitScale(x1 - x0 + 0.04, 320), fitScale(rTop - rBase, 150));
  const sv = b.view('Section A-A', 'section', [210 - (((x0 + x1) / 2) * 1000) / sc, 312 - (((rTop + rBase) / 2) * 1000) / sc], sc, [30, 205, 390, 405]);
  for (const r of rows) sv.poly(rowPoly(r), true, r.kind === 'rotor' ? 'outline' : 'thin');
  for (const d of discs) for (const p of corePolys(rowOf(d), d)) sv.cut(p, 45, 1.2);
  for (let i = 0; i + 1 < discs.length; i++) {
    const a = discs[i], q = discs[i + 1], t = Math.min(a.webT, q.webT);
    sv.cut([[a.xc + a.rimW / 2, a.rimIn], [q.xc - q.rimW / 2, q.rimIn], [q.xc - q.rimW / 2, q.rimIn + t], [a.xc + a.rimW / 2, a.rimIn + t]], -45, 1.2);
  }
  sv.cut(shellPoly(cs), -45, 1.2);
  // Shafts: the HP drum under the compressor and HP turbine, the LP shaft under all of it.
  const lp = c.shafts.lp;
  sv.cut([[x0 - 0.01, lp.ri], [x1 + 0.01, lp.ri], [x1 + 0.01, lp.ro], [x0 - 0.01, lp.ro]], 45, 1.2);
  // The HP shaft cone from the compressor drum down to the HP turbine disc.
  if (mod === 'hpt') {
    const hp = c.shafts.hp, pts = hp.x.map((x, i) => [x, hp.r[i]] as P).filter(([x]) => x >= x0 - 0.08 && x <= x1);
    sv.poly(pts, false, 'outline');
    sv.poly(pts.map(([x, r]) => [x, r + hp.t] as P), false, 'outline');
  }
  rows.forEach((r) => { const p = sv.p(r.xc, r.rt + 0.006); b.text([p[0], p[1] + 1], r.id.replace(mod, ''), { anchor: 'middle', h: 2.2, bold: r.kind === 'rotor' }); });
  sv.dimX(rows[0].x0, rows.at(-1)!.x1, rTop, rTop, 10, `core.${mod}.L`);
  const R1 = rotors[0];
  sv.note([R1.xc, R1.rh], -14, -12, 'Hub R', `core.${R1.id}.rh`);
  sv.note([discs[0].xc - discs[0].boreW / 2, discs[0].boreIn], -16, -1, 'Bore R', 'core.disc.boreIn');
  sv.label('Section A-A', [210, sv.p(0, rBase)[1] - 6]);

  // View on the first rotor: tip, hub and bore circles and one line per blade.
  const fsc = fitScale(R1.rt + 0.02, 80);
  const fv = b.view(`View on rotor ${R1.stage}`, 'ortho', [495, 305], fsc, [405, 215, 585, 400]);
  const d1 = discs[0];
  fv.circle([0, 0], R1.rt); fv.circle([0, 0], R1.rh, 'thin'); fv.circle([0, 0], d1.rimIn, 'thin'); fv.circle([0, 0], d1.boreIn);
  for (let i = 0; i < R1.Z; i++) { const a = (2 * Math.PI * i) / R1.Z; fv.line([R1.rh * Math.cos(a), R1.rh * Math.sin(a)], [R1.rt * Math.cos(a), R1.rt * Math.sin(a)], 'thin'); }
  fv.centre(-R1.rt - 0.015, R1.rt + 0.015);
  fv.line([0, -R1.rt - 0.015], [0, R1.rt + 0.015], 'center');
  fv.dimR([0, 0], R1.rt, 40, `core.${R1.id}.rt`, { len: 12 });
  fv.dimR([0, 0], d1.boreIn, 225, 'core.disc.boreIn', { len: 16 });
  fv.note([R1.rt * Math.cos(2.4), R1.rt * Math.sin(2.4)], -8, 12, 'Blades ×', `core.${R1.id}.Z`, 0);
  fv.label(`View on rotor ${R1.stage}`, [495, 222]);

  // Exploded: rows and discs pulled apart along the axis, ballooned to the parts list.
  const gap = (x1 - x0) * 0.08, span = x1 - x0 + gap * rows.length;
  const esc = Math.max(fitScale(span, 340), fitScale(rTop - rBase, 62));
  const ev = b.view('Exploded', 'exploded', [210 - (((x0 + x0 + span) / 2) * 1000) / esc, 114 - (rBase * 1000) / esc], esc, [30, 108, 390, 198]);
  const parts: PartRow[] = [];
  rows.forEach((r, i) => {
    const dx = gap * (i + 1), sh = (pts: P[]) => pts.map(([x, y]) => [x + dx, y] as P);
    ev.poly(sh(rowPoly(r)), true, r.kind === 'rotor' ? 'outline' : 'thin');
    const d = discs.find((q) => q.row === r.id);
    if (d) for (const p of corePolys(r, d)) ev.poly(sh(p), true, 'thin');
    const pa = ev.p(r.xc + dx, r.rt);
    b.balloon(pa, [pa[0], pa[1] + 7 + (i % 2) * 8], i + 1);
    parts.push({ item: i + 1, name: r.kind === 'rotor' ? `${r.label} blade` : r.label.replace(/vanes( \d)?$/, 'vane$1'), qty: b.fig(`core.${r.id}.Z`, 0), material: ALLOY[r.mat], mass: b.fig(`core.${r.id}.mass`, 3) });
  });
  b.text([210, 104], 'Exploded', { anchor: 'middle', h: 3.6, bold: true });
  b.text([210, 99.5], `Scale 1:${esc}`, { anchor: 'middle', h: 2.4 });
  parts.push(
    { item: parts.length + 1, name: mod === 'hpc' ? 'Blisk discs and drum' : 'Turbine disc', qty: discs.length, material: mod === 'hpc' ? 'Ti-6Al-4V, IN718 rear' : 'Powder nickel' },
    { item: parts.length + 2, name: `${m.title} case`, qty: 1, material: mod === 'hpc' ? 'Ti-6Al-4V, IN718 rear' : 'Nickel alloy' },
  );

  // Row data.
  const tb = 90;
  b.text([30, tb + 3], 'Row data', { h: 3, bold: true });
  b.table(30, tb, [['Row', 14], ['Z', 10], ['Chord', 22], ['Hub R', 22], ['Tip R', 22], ['Gas Tt', 20], ['Tip speed', 24], ['Root σ', 22], ['Limit', 22], ['Mass', 20], ['Alloy', 12]],
    rows.map((r) => {
      const q = (k: string, d?: number) => ({ fig: `core.${r.id}.${k}`, d });
      const rot = r.kind === 'rotor';
      return [r.id.replace(mod, ''), q('Z', 0), q('chord'), q('rh'), q('rt'), q('Tt', 0), rot ? q('Utip', 0) : '—', rot ? q('sigma') : '—', rot ? q('allow') : '—', q('mass', 3), r.mat === 'ti' ? 'Ti' : 'Ni'];
    }), mod === 'hpc' ? 4.6 : 5);

  const notes: Record<CoreModule, string[]> = {
    hpc: [
      `Pressure ratio ${b.fig('core.hpc.pr', 1)} over ${b.fig('core.hpc.stages', 0)} stages, absorbing ${b.fig('core.hpc.P')} at ${b.fig('core.hp.omega')}.`,
      `Titanium up to ${b.fig('core.rule.tiMaxT', 0)} gas temperature, nickel behind; blade roots held under yield × ${b.fig('core.rule.bladeSF', 2)}.`,
      'Counts from the engine lab; stators moved off their rotor counts so the wakes stay out of step.',
    ],
    hpt: [
      `Turbine entry ${b.fig('core.burner.Tt4', 0)}; the stage delivers ${b.fig('core.hpt.P')} to the compressor.`,
      `Blade roots held under the creep limit ${b.fig('core.rule.creep')}; cooling passages not drawn.`,
      'IN718 density stands in for the single-crystal blade alloy, which is a few per cent denser.',
    ],
    lpt: [
      `Two stages delivering ${b.fig('core.lpt.P')} at ${b.fig('fan.rpm')}; exit ${b.fig('core.lpt.Tt5', 0)}.`,
      'The LP shaft carries the fan and, in STOVL mode, the lift fan drive forward through every core disc bore.',
      `Blade roots held under the creep limit ${b.fig('core.rule.creep')}.`,
    ],
  };
  return b.finish({ drawingNo: `F135-R-${m.id}`, sheetNo: `${m.no} of ${of}`, scale: `1:${sc}, 1:${fsc}, 1:${esc}`, parts, notes: notes[mod] });
}
