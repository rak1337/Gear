// FAN-01 to FAN-04: the fan module. Assembly, rotor blades, guide vanes and stators, then discs,
// shaft, bearings and case. Every value drawn or printed comes from the design in src/spec/design.

import { SheetBuilder, type P, type PartRow, type Sheet } from '../sheet';
import type { FanDesign, FanRow } from '../../spec/design/fan';
import { sectionOutline } from '../../spec/design/airfoil';
import { bearing, caseAt, discPolys, fanSection, hubAt, rowPoly } from './common';

const TI = 'Ti-6Al-4V', IN = 'Inconel 718', STEEL = 'M50 bearing steel';

/** Lower half of the module seen from outside: case, nose and the splitter's edge. */
function elevation(v: ReturnType<SheetBuilder['view']>, f: FanDesign) {
  const t = Math.max(...f.fanCase.zones.map((z) => z.t)), C = f.fanCase;
  const xs = [C.x0, ...C.line.map(([x]) => x).filter((x) => x > C.x0 && x < C.x1), C.x1];
  v.poly([[C.x0, -C.ri], ...xs.map((x) => [x, -caseAt(f, x) - t] as P), [C.x1, -caseAt(f, C.x1)]], false);
  v.poly(f.hub.filter(([x]) => x <= C.x0).map(([x, r]) => [x, -r] as P), false);
  for (const z of C.zones.slice(1)) v.line([z.x0, -caseAt(f, z.x0) - t], [z.x0, -caseAt(f, z.x0) - z.t], 'thin');
  v.line([f.fanCase.x0, -f.fanCase.ri], [f.fanCase.x0, -hubAt(f, f.fanCase.x0)], 'hidden');
}

/** Scale of the FAN-01 section, which the general arrangement refers to for the fan detail. */
export const FAN01_SCALE = 5;

export function fanAssembly(f: FanDesign): Sheet {
  const F = f.F;
  const b = new SheetBuilder(F, 'FAN-01', 'Fan module assembly', 'Three-stage transonic fan with inlet guide vanes, LP spool front', 'A2');
  const sv = b.view('Section A-A', 'section', [130, 260], FAN01_SCALE, [40, 150, 300, 400]);
  fanSection(sv, f, { bearings: true });
  elevation(sv, f);
  sv.centre(f.nose.x0 - 0.03, f.splitter.x + 0.08);
  // Row stations from the first rotor leading edge, under the axis.
  const base = sv.p(0, -f.fanCase.ri - 0.03)[1];
  const st = f.rows.filter((r) => r.id !== 'IGV');
  st.forEach((r, i) => sv.dimX(0, r.x1, -r.rh1, -f.fanCase.ri, 0, `fan.${r.id}.x1`, { at: base - 5 - 5.5 * i }));
  sv.dimX(f.igv.x0, 0, -f.igv.rh0, -f.rotors[0].rh0, 0, 'fan.IGV.x0', { at: base - 5 });
  sv.dimY(0, f.rt, f.rotors[0].x0, f.rotors[0].x0, -10, 'fan.rtFig', { prefix: 'Ø', factor: 2, at: sv.p(f.nose.x0, 0)[0] - 8 });
  sv.dimY(0, f.splitter.r, f.splitter.x, f.splitter.x, 12, 'fan.split.r', { prefix: 'R' });
  sv.note([f.rotors[0].xc, f.rotors[0].rh0], -30, 18, 'Hub R', 'fan.R1.rh0');
  sv.note([f.fanCase.zones[1].x0 + 0.02, caseAt(f, f.fanCase.zones[1].x0 + 0.02) + f.fanCase.zones[1].t], 6, 10, 'Containment ', 'fan.case.R1.t');
  sv.label('Section A-A', [175, 402]);

  // View on the inlet: guide vanes in front, first rotor behind.
  const fv = b.view('View on inlet', 'ortho', [395, 285], 5, [280, 170, 505, 405]);
  const ro = f.fanCase.ri + Math.max(...f.fanCase.zones.map((z) => z.t));
  fv.circle([0, 0], ro); fv.circle([0, 0], f.fanCase.ri, 'thin'); fv.circle([0, 0], f.igv.rh0); fv.circle([0, 0], f.nose.r * 0.35, 'thin');
  for (let i = 0; i < f.igv.Z; i++) {
    const a = (2 * Math.PI * i) / f.igv.Z, c = Math.cos(a), s = Math.sin(a), w = f.igv.sections[1].chord * 0.06;
    fv.poly([[f.igv.rh0 * c - w * s, f.igv.rh0 * s + w * c], [f.fanCase.ri * c - w * s, f.fanCase.ri * s + w * c], [f.fanCase.ri * c + w * s, f.fanCase.ri * s - w * c], [f.igv.rh0 * c + w * s, f.igv.rh0 * s - w * c]], true);
  }
  const R1 = f.rotors[0];
  for (let i = 0; i < R1.Z; i++) {
    const a = (2 * Math.PI * i) / R1.Z, tw = R1.sections[2].stagger - R1.sections[0].stagger;
    const pts: P[] = Array.from({ length: 7 }, (_, k) => { const r = R1.rh0 + ((R1.rt - R1.rh0) * k) / 6, q = a + (tw * 0.12 * k) / 6; return [r * Math.cos(q), r * Math.sin(q)] as P; });
    fv.poly(pts, false, 'hidden');
  }
  fv.centre(-ro - 0.04, ro + 0.04);
  fv.line([0, -ro - 0.04], [0, ro + 0.04], 'center');
  fv.dimR([0, 0], f.fanCase.ri, 40, 'fan.case.ri', { len: 14 });
  fv.note([0, f.igv.rh0 + 0.08], 30, 30, 'Guide vanes ×', 'fan.IGV.Z', 0);
  fv.note([R1.rt * Math.cos(2.6), R1.rt * Math.sin(2.6)], -10, 18, 'Rotor 1 blades ×', 'fan.R1.Z', 0);
  fv.label('View on inlet', [395, 172]);

  // Module data.
  b.text([510, 402], 'Rows', { h: 3, bold: true });
  b.table(510, 399, [['Row', 13], ['Z', 11], ['Width', 24], ['Mass', 26]], f.rows.map((r) => [r.id, { fig: `fan.${r.id}.Z`, d: 0 }, { fig: `fan.${r.id}.width` }, { fig: `fan.${r.id}.mass`, d: 2 }]));

  // Exploded along the axis at half the scale.
  const ev = b.view('Exploded', 'exploded', [70, 38], 10, [30, 32, 400, 100]);
  const parts = explodedModule(b, ev, f, 0.12, 96);
  ev.label('Exploded', [262, 72]);

  return b.finish({
    drawingNo: 'F135-R-FAN-01', sheetNo: '2 of 13', scale: '1:5, 1:10',
    parts,
    notes: [
      `Spool ${b.fig('fan.rpm')} at design; tip diameter ${b.fig('fan.rtFig')}. Module ${b.fig('fan.mass')} without frames or fasteners.`,
      `Blade and vane counts from the diffusion factor and solidity rules, stators prime to their rotors (sheets FAN-02 and FAN-03).`,
      `Discs, LP shaft, No. 1 and No. 2 bearings and the case on sheet FAN-04.`,
    ],
  });
}

/** Rows, discs, shaft and case pulled apart along the axis, ballooned; returns the parts list. */
function explodedModule(b: SheetBuilder, ev: ReturnType<SheetBuilder['view']>, f: FanDesign, gap: number, balloonY: number): PartRow[] {
  const rows: PartRow[] = [];
  let dx = 0, n = 0;
  const ball = (x: number, r: number, off = 0) => { const p = ev.p(x, r); b.balloon(p, [p[0] + off, balloonY - (off ? 6 : 0)], ++n); };
  // Nose and shaft first.
  ev.poly(f.hub.filter(([x]) => x <= f.igv.x0).map(([x, r]) => [x, r] as P), false);
  ball(f.nose.x0 + 0.05, hubAt(f, f.nose.x0 + 0.05) * 0.6);
  rows.push({ item: n, name: 'Nose fairing', qty: 1, material: 'Composite' });
  for (const r of f.rows) {
    dx += gap;
    const pts = rowPoly(f, r).map(([x, y]) => [x + dx, y] as P);
    ev.poly(pts, true, r.kind === 'rotor' ? 'outline' : 'thin');
    ball((pts[0][0] + pts[2][0]) / 2, (r.rt + r.rh0) / 2);
    rows.push({ item: n, name: r.kind === 'rotor' ? `${r.label} blade` : r.label.replace(/s$/, '').replace('vanes', 'vane') + (r.kind === 'stator' ? ' vane' : ''), qty: b.fig(`fan.${r.id}.Z`, 0), material: TI, mass: b.fig(`fan.${r.id}.mass`, 2) });
    if (r.kind === 'rotor') {
      const d = f.discs[r.stage - 1];
      for (const p of discPolys(f, d)) ev.poly(p.map(([x, y]) => [x + dx, y] as P), true);
      ball(d.xc + dx, d.webIn, 9);
      rows.push({ item: n, name: `Disc ${d.stage}`, qty: 1, material: TI, mass: b.fig(`fan.D${d.stage}.mass`, 1) });
    }
  }
  dx += gap;
  const s = f.shaft;
  ev.poly([[s.x0 + dx, s.stubRo], [s.xStub + dx, s.stubRo], [s.xStub + dx, s.ro], [s.x1 + dx, s.ro]], false);
  ev.centre(f.nose.x0, s.x1 + dx);
  ball(s.x1 + dx - 0.05, s.ro);
  rows.push({ item: n, name: 'LP shaft and lift drive stub', qty: 1, material: IN, mass: b.fig('fan.shaft.mass', 1) });
  rows.push({ item: ++n, name: 'Fan case', qty: 1, material: TI, mass: b.fig('fan.case.mass', 1) });
  rows.push({ item: ++n, name: 'No. 1 and No. 2 bearings', qty: 2, material: STEEL });
  return rows;
}

/** FAN-02 and FAN-03: meridional view, the three sections of each row, a front sector, the parts exploded and a data table. */
function bladeSheet(f: FanDesign, id: string, title: string, subtitle: string, rows: FanRow[], sheetNo: string): Sheet {
  const b = new SheetBuilder(f.F, id, title, subtitle, 'A3');
  const x0 = Math.min(...rows.map((r) => r.x0)), x1 = Math.max(...rows.map((r) => r.x1));
  const rMin = Math.min(...rows.map((r) => Math.min(r.rh0, r.rh1)));
  const sc = [4, 5, 6, 8, 10].find((k) => ((x1 - x0) * 1000) / k <= 105) ?? 10, ox = 40 - (x0 * 1000) / sc, oy = 285 - (f.rt * 1000) / sc - 8;
  const mv = b.view('Meridional view', 'ortho', [ox, oy], sc, [30, oy + (rMin * 1000) / sc - 8, 40 + ((x1 - x0) * 1000) / sc + 22, 290]);
  for (const r of rows) mv.poly(rowPoly(f, r), true, 'outline');
  mv.poly(f.hub.filter(([x]) => x >= x0 - 0.02 && x <= x1 + 0.02), false, 'thin');
  mv.poly(f.fanCase.line.filter(([x]) => x >= x0 - 0.02 && x <= x1 + 0.02), false, 'thin');
  // Section planes through the hub, mid and tip streamlines of the first row.
  const r0 = rows[0];
  const cuts = ['A', 'B', 'C'];
  r0.sections.forEach((s, i) => {
    const y = i === 0 ? s.inlet.r + 0.004 : i === 2 ? s.inlet.r - 0.004 : s.inlet.r;
    mv.line([x0 - 0.015, y], [x1 + 0.015, y], 'center');
    const pa = mv.p(x0 - 0.015, y), pb = mv.p(x1 + 0.015, y);
    b.text([pa[0] - 2, pa[1] - 1], cuts[i], { anchor: 'end', h: 3, bold: true });
    b.text([pb[0] + 2, pb[1] - 1], cuts[i], { h: 3, bold: true });
  });
  rows.forEach((r) => { const p = mv.p((r.x0 + r.x1) / 2, (r.rh0 + r.rt) / 2 + 0.02); b.text(p, r.id, { anchor: 'middle', h: 2.6, bold: true }); });
  mv.dimX(r0.x0, r0.x1, caseAt(f, r0.x0), caseAt(f, r0.x1), 6, `fan.${r0.id}.width`);
  mv.note([r0.x0, r0.rh0], -4, -10, 'Hub R', `fan.${r0.id}.rh0`);
  const mvTop = mv.p(x0, rMin)[1];
  mv.label('Meridional view', [40 + ((x1 - x0) * 500) / sc, mvTop - 14]);

  // Sections A-A, B-B, C-C: one column each, one row per blade row.
  const colW = 64, cx0 = 160, rowH = Math.min(46, 140 / rows.length), yTop = 284, tableTop = yTop - 8 - rowH * rows.length - 6;
  const ss = 4;
  cuts.forEach((c, i) => b.text([cx0 + colW * (i + 0.5), yTop], `Section ${c}-${c}`, { anchor: 'middle', h: 3, bold: true }));
  rows.forEach((r, j) => {
    const cy = yTop - 8 - rowH * (j + 0.5);
    b.text([cx0 - 4, cy - 1], r.id, { anchor: 'end', h: 2.6, bold: true });
    r.sections.forEach((s, i) => {
      const sv = b.view(`Section ${cuts[i]}-${cuts[i]} ${r.id}`, 'section', [cx0 + colW * (i + 0.5), cy], ss, [cx0 + colW * i, cy - rowH / 2, cx0 + colW * (i + 1), cy + rowH / 2]);
      const out = sectionOutline({ chord: s.chord, camber: s.camber, stagger: s.stagger, tc: s.tc }).map(([x, y]) => [x, y] as P);
      sv.cut(out, 45, 0.8);
      sv.line([-s.chord * 0.6, 0], [s.chord * 0.6, 0], 'center');
      const q = `fan.${r.id}.${s.name}`;
      b.text([cx0 + colW * i + 2, cy - rowH / 2 + 2.5], `c ${b.fig(`${q}.chord`)}  ξ ${b.fig(`${q}.stagger`)}  θ ${b.fig(`${q}.camber`)}`, { h: 1.9 });
      b.sheet.dims.push({ figureId: `${q}.chord`, text: b.fig(`${q}.chord`), kind: 'note', view: sv.name });
    });
  });

  // Front sector on the first row, every element drawn over 60°.
  const fs = b.view(`View on ${r0.id}, 60° sector`, 'ortho', [40, 92], 12, [30, 70, 110, 145]);
  const top = r0.kind === 'rotor' ? r0.rt : caseAt(f, r0.x0), rh = (r0.rh0 + r0.rh1) / 2;
  fs.arc([0, 0], top, 0, 60); fs.arc([0, 0], rh, 0, 60);
  fs.line([rh, 0], [top, 0], 'thin'); fs.line([rh * 0.5, rh * Math.sqrt(3) / 2], [top * 0.5, top * Math.sqrt(3) / 2], 'thin');
  const per = Math.max(1, Math.round((r0.Z * 60) / 360));
  for (let i = 0; i < per; i++) {
    const a = ((i + 0.5) * Math.PI) / 3 / per;
    fs.line([rh * Math.cos(a), rh * Math.sin(a)], [top * Math.cos(a), top * Math.sin(a)]);
  }
  fs.note([top * Math.cos(Math.PI / 6), top * Math.sin(Math.PI / 6)], 8, 8, `${r0.id} ×`, `fan.${r0.id}.Z`, 0);
  b.text([75, 66], `View on ${r0.id}, 60° sector`, { anchor: 'middle', h: 2.8, bold: true });

  // Exploded: each part lifted off its row.
  const ev = b.view('Parts exploded', 'exploded', [130 - (x0 * 1000) / 10, 72 - (rMin * 1000) / 10], 10, [120, 66, 225, 145]);
  rows.forEach((r, j) => {
    const lift = 0.035 * (j + 1), dx = 0.03 * j;
    const p = rowPoly(f, r).map(([x, y]) => [x + dx, y + lift] as P);
    ev.poly(p, true);
    const root: P[] = [[r.x0 + dx, r.rh0 + lift], [r.x1 + dx, r.rh1 + lift], [r.x1 + dx, r.rh1 + lift - 0.012], [r.x0 + dx, r.rh0 + lift - 0.012]];
    ev.poly(root, true, 'thin');
    ev.line([(r.x0 + r.x1) / 2 + dx, r.rh0 + lift - 0.012], [(r.x0 + r.x1) / 2 + dx, r.rh0 - 0.01], 'center');
    const pa = ev.p((r.x0 + r.x1) / 2 + dx, r.rt * 0.9 + lift);
    b.balloon(pa, [pa[0], 129], j + 1);
  });
  b.text([172, 66], 'Parts exploded', { anchor: 'middle', h: 2.8, bold: true });

  // Data table.
  const rot = rows[0].kind === 'rotor';
  const cols: [string, number][] = rot
    ? [['Row', 12], ['Z', 10], ['Chord hub', 21], ['Chord tip', 21], ['DF mid', 17], ['Mrel tip', 18], ['Mass', 21], ['Root σ', 22], ['Pull', 22]]
    : [['Row', 12], ['Z', 10], ['Chord', 21], ['Stagger', 20], ['DF mid', 17], ['M mid', 17], ['σ mid', 17], ['Mass', 21]];
  const data = rows.map((r) => {
    const q = (s: string, k: string) => `fan.${r.id}.${s}.${k}`;
    return rot
      ? [r.id, { fig: `fan.${r.id}.Z`, d: 0 }, { fig: q('hub', 'chord') }, { fig: q('tip', 'chord') }, { fig: q('mid', 'DF'), d: 2 }, { fig: q('tip', 'Mrel'), d: 2 }, { fig: `fan.${r.id}.mass`, d: 2 }, { fig: `fan.${r.id}.rootStress` }, { fig: `fan.${r.id}.pull` }]
      : [r.id, { fig: `fan.${r.id}.Z`, d: 0 }, { fig: q('mid', 'chord') }, { fig: q('mid', 'stagger') }, { fig: q('mid', 'DF'), d: 2 }, { fig: q('mid', 'Mrel'), d: 2 }, { fig: q('mid', 'sigma'), d: 2 }, { fig: `fan.${r.id}.mass`, d: 2 }];
  });
  b.text([230, tableTop + 3], rot ? 'Rotor data' : 'Vane data', { h: 3, bold: true });
  b.table(230, tableTop, cols, data);

  return b.finish({
    drawingNo: `F135-R-${id}`, sheetNo, scale: `1:${sc}, 1:4, 1:10, 1:12`.replace(/^1:4, 1:4/, '1:4'),
    parts: rows.map((r, j) => ({ item: j + 1, name: r.kind === 'rotor' ? `${r.label} blade` : r.kind === 'igv' ? 'Inlet guide vane' : `${r.label} vane`, qty: b.fig(`fan.${r.id}.Z`, 0), material: TI, mass: b.fig(`fan.${r.id}.mass`, 2) })),
    notes: rot
      ? [
        'Double-circular-arc sections; camber by Carter’s rule, stagger the mean of the metal angles.',
        `First-rotor root stress ${b.fig('fan.R1.rootStress')} at design speed; hollow above the root.`,
        'Hub section of rotor 1 turns the flow less than none: the hub climbs too fast. To revisit.',
      ]
      : ['Guide vanes set axial at the design point.', 'Vane counts raised until prime to the neighbouring rotors.'],
  });
}

export const fanBlades = (f: FanDesign) => bladeSheet(f, 'FAN-02', 'Fan rotor blades', 'Rotors 1 to 3: meridional view, sections at hub, mid-span and tip', f.rotors, '3 of 13');
export const fanVanes = (f: FanDesign) => bladeSheet(f, 'FAN-03', 'Fan guide vanes and stators', 'Inlet guide vanes and stators 1 to 3', [f.igv, ...f.stators], '4 of 13');

export function fanStructure(f: FanDesign): Sheet {
  const b = new SheetBuilder(f.F, 'FAN-04', 'Fan discs, shaft, bearings and case', 'LP spool front: rotor discs, drive shaft and stub, No. 1 and No. 2 bearings, case walls', 'A2');
  const sv = b.view('Section A-A', 'section', [130, 205], 4, [30, 190, 290, 360]);
  fanSection(sv, f, { bearings: true });
  sv.centre(f.nose.x0 - 0.02, f.shaft.x1 + 0.02);
  f.discs.forEach((d, i) => {
    sv.dimY(0, d.ro, d.xc + d.rimW / 2, d.xc + d.rimW / 2, 0, `fan.D${d.stage}.ro`, { prefix: 'R', at: sv.p(f.splitter.x, 0)[0] + 32 + 9 * i });
    sv.note([d.xc, d.boreIn], 4 + 6 * i, -6 - 6 * i, `Bore R`, `fan.D${d.stage}.boreIn`);
  });
  sv.note([(f.shaft.xStub + f.shaft.x1) / 2, f.shaft.ro], 4, 14, 'Shaft R', 'fan.shaft.ro');
  sv.note([(f.shaft.x0 + f.shaft.xStub) / 2, f.shaft.stubRo], -6, 10, 'Stub R', 'fan.shaft.stubRo');
  f.fanCase.zones.forEach((z, i) => { if (i < 3) sv.note([(z.x0 + z.x1) / 2, caseAt(f, (z.x0 + z.x1) / 2) + z.t], -8 + 10 * i, 10 + 3 * i, `${z.over} wall `, `fan.case.${z.over}.t`); });
  sv.label('Section A-A', [160, 373]);

  // Bearing details, full size.
  f.bearings.forEach((br, i) => {
    const cx = 335 + i * 110, cy = 250, sc = 1, rm = (br.d + br.D) / 4;
    const dv = b.view(`Detail ${br.id}`, 'detail', [cx - (br.x * 1000) / sc, cy - (rm * 1000) / sc], sc, [cx - 45, cy - 55, cx + 45, cy + 60]);
    bearing(dv, br);
    dv.line([br.x - br.B, br.d / 2], [br.x + br.B, br.d / 2], 'thin');
    dv.note([br.x + br.B / 2, br.D / 2], 8, 6, 'OD Ø', `fan.${br.id}.D`);
    dv.dimX(br.x - br.B / 2, br.x + br.B / 2, br.D / 2, br.D / 2, 6, `fan.${br.id}.B`);
    dv.note([br.x - br.B / 2, br.d / 2], -6, -10, 'Bore Ø', `fan.${br.id}.d`);
    dv.note([br.x, rm], 16, -24, br.kind === 'ball' ? 'Ball Ø' : 'Roller Ø', `fan.${br.id}.Dw`);
    b.text([cx, cy + 56], `Detail ${br.id}`, { anchor: 'middle', h: 3.6, bold: true });
    b.text([cx, cy + 51.5], br.kind === 'ball' ? 'Angular-contact ball, scale 1:1' : 'Cylindrical roller, scale 1:1', { anchor: 'middle', h: 2.2 });
  });

  // View on disc 1.
  const d1 = f.discs[0];
  const fv = b.view('View on disc 1', 'ortho', [110, 105], 6, [40, 40, 180, 170]);
  for (const r of [d1.ro, d1.rimIn, d1.webIn, d1.boreIn]) fv.circle([0, 0], r, r === d1.ro ? 'outline' : 'thin');
  for (let i = 0; i < f.rotors[0].Z; i++) { const a = (2 * Math.PI * i) / f.rotors[0].Z; fv.line([d1.rimIn * Math.cos(a), d1.rimIn * Math.sin(a)], [d1.ro * Math.cos(a), d1.ro * Math.sin(a)], 'thin'); }
  fv.centre(-d1.ro - 0.03, d1.ro + 0.03);
  fv.line([0, -d1.ro - 0.03], [0, d1.ro + 0.03], 'center');
  fv.dimR([0, 0], d1.ro, 35, 'fan.D1.ro', { len: 10 });
  fv.dimR([0, 0], d1.boreIn, 200, 'fan.D1.boreIn', { len: 22 });
  fv.label('View on disc 1', [110, 172], `Scale 1:6, blisk, ${f.rotors[0].Z} blades`);

  // Rotor stack exploded.
  const ev = b.view('Rotor stack exploded', 'exploded', [205, 105], 8, [190, 40, 400, 170]);
  f.discs.forEach((d, i) => {
    const dx = (i + 1) * 0.1 - d.xc + f.discs[0].xc;
    for (const p of discPolys(f, d)) { ev.poly(p.map(([x, y]) => [x + dx, y] as P), true); ev.poly(p.map(([x, y]) => [x + dx, -y] as P), true); }
    const pa = ev.p(d.xc + dx, d.ro);
    b.balloon(pa, [pa[0], 166], i + 1);
  });
  const s = f.shaft, sdx = 0.45 - s.xStub;
  ev.poly([[s.xStub + sdx, s.ro], [s.x1 + sdx, s.ro], [s.x1 + sdx, -s.ro], [s.xStub + sdx, -s.ro]], true);
  ev.poly([[s.x0 + sdx - 0.05, s.stubRo], [s.xStub + sdx - 0.05, s.stubRo], [s.xStub + sdx - 0.05, -s.stubRo], [s.x0 + sdx - 0.05, -s.stubRo]], true);
  const ps = ev.p((s.xStub + s.x1) / 2 + sdx, s.ro);
  b.balloon(ps, [ps[0], 166], 4);
  const pt = ev.p((s.x0 + s.xStub) / 2 + sdx - 0.05, -s.stubRo);
  b.balloon(pt, [pt[0], 46], 5);
  ev.centre(0.08, s.x1 + sdx + 0.02);
  b.text([295, 176], 'Rotor stack exploded', { anchor: 'middle', h: 3.6, bold: true });
  b.text([295, 171.5], 'Scale 1:8', { anchor: 'middle', h: 2.4 });

  // Data tables.
  b.text([404, 186], 'Discs', { h: 3, bold: true });
  b.table(404, 183, [['Disc', 12], ['Rim R', 24], ['Bore R', 24], ['Web', 22], ['Mass', 24], ['σ avg', 26], ['Burst', 18]], f.discs.map((d) => [`D${d.stage}`, { fig: `fan.D${d.stage}.ro` }, { fig: `fan.D${d.stage}.boreIn` }, { fig: `fan.D${d.stage}.webT` }, { fig: `fan.D${d.stage}.mass`, d: 1 }, { fig: `fan.D${d.stage}.sigma` }, { fig: `fan.D${d.stage}.burst`, d: 2 }]));
  b.text([404, 159], 'Bearings', { h: 3, bold: true });
  b.table(404, 156, [['Brg', 12], ['Bore', 22], ['OD', 22], ['Elems', 14], ['DN', 26], ['Fr', 24], ['L10', 30]], f.bearings.map((br) => [br.id, { fig: `fan.${br.id}.d` }, { fig: `fan.${br.id}.D` }, { fig: `fan.${br.id}.Z`, d: 0 }, { fig: `fan.${br.id}.DN`, d: 0 }, { fig: `fan.${br.id}.Fr` }, br.kind === 'ball' ? { fig: `fan.${br.id}.L10` } : '—']));

  return b.finish({
    drawingNo: 'F135-R-FAN-04', sheetNo: '5 of 13', scale: '1:1, 1:4, 1:6, 1:8',
    parts: [
      ...f.discs.map((d, i) => ({ item: i + 1, name: `Disc ${d.stage}`, qty: 1, material: TI, mass: b.fig(`fan.D${d.stage}.mass`, 1) })),
      { item: 4, name: 'LP shaft, front', qty: 1, material: IN, mass: b.fig('fan.shaft.mass', 1) },
      { item: 5, name: 'Lift fan drive stub', qty: 1, material: IN },
      { item: 6, name: 'No. 1 bearing, cylindrical roller', qty: 1, material: STEEL },
      { item: 7, name: 'No. 2 bearing, ball thrust', qty: 1, material: STEEL },
      { item: 8, name: 'Fan case', qty: 1, material: TI, mass: b.fig('fan.case.mass', 1) },
    ],
    notes: [
      `Shaft sized for ${b.fig('fan.shaft.torque')} in STOVL, fan plus lift fan drive; stub for ${b.fig('fan.shaft.stubTorque')}.`,
      `No. 2 bearing carries the spool's net thrust ${b.fig('fan.B2.Fa')}; adjusted L10 ${b.fig('fan.B2.L10')}.`,
      'Disc burst margins against the 33.27 rule of 1.2 at maximum speed.',
    ],
  });
}
