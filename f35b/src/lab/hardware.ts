// Lays out an engine's hardware from its cycle: one blade row per stage with the annulus sized for
// the flow it carries, then the burner, mixer, afterburner and a nozzle sized to the computed throat
// and exit. Change the pressure ratio and the rear compressor blades shorten; light the
// afterburner and the nozzle opens.

import { flowFunction, type CycleResult, type StationId } from './cycle';
import { R_AIR } from './gas';
import { DRAWING as D } from '../spec/cycle';

export type RowKind = 'fan' | 'hpc' | 'hpt' | 'lpt';
export interface Row {
  id: string;
  label: string;
  kind: RowKind;
  /** Stage number within its component, from 1. */
  n: number;
  /** Axial position of the rotor's centre, m aft of the fan face. */
  x: number;
  hub: number;
  tip: number;
  chord: number;
  blades: number;
  /** Total temperature K and pressure Pa at this row, for colour and the part card. */
  Tt: number;
  pt: number;
  /** Stage pressure ratio (above 1 for compressors, the expansion ratio for turbines). */
  pr: number;
  spool: 'lp' | 'hp';
}

export interface Duct { id: string; label: string; x0: number; x1: number; /** Inner and outer radius at each end. */ r0: [number, number]; r1: [number, number]; Tt0: number; Tt1: number }

export interface Layout {
  rows: Row[];
  /** Gas path pieces between and around rows, for the section and the casing. */
  ducts: Duct[];
  /** Fan tip radius or core inlet tip radius, the reference size. */
  ref: number;
  length: number;
  /** Bypass duct outer radius, or 0 for a turbojet. */
  bypassOuter: number;
  /** Radius of the core casing (the splitter line) along the engine. */
  coreOuter: number;
  nozzle: { x0: number; x8: number; x9: number; r7: number; r8: number; r9: number };
  hasFan: boolean;
  /** Where each station sits on the drawing: axial position and a radius on the gas path. */
  stations: Partial<Record<StationId, { x: number; r: number }>>;
}

const g = 1.4;
const area = (m: number, Tt: number, pt: number, M: number, gm = g) => (m * Math.sqrt(Tt)) / (pt * flowFunction(M, gm, R_AIR));

export function layout(r: CycleResult): Layout {
  const inp = r.inputs, st = r.st;
  const hasFan = inp.fanStages > 0;
  const rows: Row[] = [];
  const ducts: Duct[] = [];
  // Reference size from the corrected flow at the face, so it is the same at any flight condition.
  const A2 = area(inp.flow, 288.15, 101325, hasFan ? D.machFan : D.machHpc);
  const hubTip = hasFan ? D.hubTipFan : D.hubTipCompressor;
  const ref = Math.sqrt(A2 / (Math.PI * (1 - hubTip * hubTip)));
  let x = 0;

  const span = (A: number, rm: number) => Math.max(D.minBlade, A / (2 * Math.PI * rm));
  const interp = (a: number, b: number, t: number) => a * (b / a) ** t;

  // Fan: constant tip.
  if (hasFan) {
    const n = inp.fanStages;
    for (let i = 1; i <= n; i++) {
      const t = (i - 0.5) / n;
      const pt = interp(st['2'].pt, st['13'].pt, t), Tt = interp(st['2'].Tt, st['13'].Tt, t);
      const A = area(r.airflow, Tt, pt, D.machFan);
      const tip = ref;
      const hub = Math.sqrt(Math.max(0, tip * tip - A / Math.PI));
      const h = tip - hub, chord = h / D.aspect.fan;
      x += i === 1 ? chord * 0.9 : chord * 1.25;
      rows.push({ id: `fan-${i}`, label: `Fan stage ${i}`, kind: 'fan', n: i, x, hub, tip, chord, blades: Math.round(18 + 7 * i), Tt, pt, pr: r.stagePR.fan, spool: 'lp' });
      x += chord * 1.25;
    }
  }

  // Core mean radius: below the fan hub at its exit, or from the first compressor rotor.
  const core = st['21'];
  const lastFan = rows[rows.length - 1];
  const A21 = area(core.m, core.Tt, core.pt, D.machHpc);
  let rmC: number;
  if (hasFan) {
    const tip = Math.min(lastFan.hub * 0.9, Math.sqrt(A21 / (Math.PI * (1 - D.hubTipCore ** 2))));
    rmC = (tip + Math.sqrt(Math.max(0, tip * tip - A21 / Math.PI))) / 2;
  } else rmC = ref * (1 + hubTip) / 2;
  const splitter = hasFan ? rmC + span(A21, rmC) / 2 : 0;
  if (hasFan) x += 0.35 * ref; // the gooseneck down to the core

  const hpcStart = x;
  const nC = inp.hpcStages;
  for (let i = 1; i <= nC; i++) {
    const t = (i - 0.5) / nC;
    const pt = interp(core.pt, st['3'].pt, t), Tt = interp(core.Tt, st['3'].Tt, t);
    const h = span(area(core.m, Tt, pt, D.machHpc), rmC);
    const chord = Math.max(0.07 * ref, h / D.aspect.hpc);
    x += chord * 0.9;
    rows.push({ id: `hpc-${i}`, label: `Compressor stage ${i}`, kind: 'hpc', n: i, x, hub: rmC - h / 2, tip: rmC + h / 2, chord, blades: Math.round(30 + 6 * i), Tt, pt, pr: r.stagePR.hpc, spool: 'hp' });
    x += chord * 1.2;
  }
  const h3 = span(area(core.m, st['3'].Tt, st['3'].pt, D.machHpc), rmC);
  if (nC === 0) x += 0.1 * ref;
  ducts.push({ id: 'diffuser', label: 'Diffuser', x0: hpcStart, x1: x, r0: [rmC - h3, rmC + h3], r1: [rmC - h3, rmC + h3], Tt0: core.Tt, Tt1: st['3'].Tt });

  // Burner: an annular liner a few compressor-exit heights long.
  const rmT = rmC * D.hptRadius;
  const b0 = x, bl = Math.max(0.5 * ref, 6 * h3);
  const hB = Math.max(3 * h3, 0.12 * ref);
  ducts.push({ id: 'burner', label: 'Combustor', x0: b0, x1: b0 + bl, r0: [rmC - hB / 2, rmC + hB / 2], r1: [rmT - hB / 2, rmT + hB / 2], Tt0: st['3'].Tt, Tt1: st['4'].Tt });
  x = b0 + bl;

  const turbine = (kind: 'hpt' | 'lpt', n: number, a: typeof st['4'], b: typeof st['4'], rm: number, ratio: number) => {
    for (let i = 1; i <= n; i++) {
      const t = (i - 0.5) / n;
      const pt = interp(a.pt, b.pt, t), Tt = interp(a.Tt, b.Tt, t);
      const h = span(area(a.m, Tt, pt, D.machTurbine, 1.3), rm);
      const chord = Math.max(0.09 * ref, h / D.aspect[kind]);
      x += chord * 1.1;
      rows.push({ id: `${kind}-${i}`, label: `${kind === 'hpt' ? 'HP' : 'LP'} turbine stage ${i}`, kind, n: i, x, hub: rm - h / 2, tip: rm + h / 2, chord, blades: Math.round((kind === 'hpt' ? 50 : 60) + 8 * i), Tt, pt, pr: ratio, spool: kind === 'hpt' ? 'hp' : 'lp' });
      x += chord * 1.1;
    }
  };
  turbine('hpt', inp.hptStages, st['4'], st['44'], rmT, r.stagePR.hpt);
  const rmL = rmC * D.lptRadius;
  if (inp.lptStages > 0) { x += 0.04 * ref; turbine('lpt', inp.lptStages, st['45'], st['5'], rmL, r.stagePR.lpt); }

  // Mixer and afterburner duct: one round pipe sized for the mixed stream.
  const last = rows[rows.length - 1] ?? { tip: rmC, x };
  const s6 = st['6'];
  const A6 = s6.A ?? area(s6.m, s6.Tt, s6.pt, 0.4, 1.3);
  const r8 = Math.sqrt((st['8'].A ?? 0) / Math.PI);
  const r7 = Math.max(last.tip * 1.02, r8 * 1.1, Math.sqrt((A6 * 1.15) / Math.PI));
  const m0 = x + 0.05 * ref;
  const mixLen = hasFan && inp.bpr > 0 ? 0.6 * ref : 0.2 * ref;
  ducts.push({ id: 'mixer', label: inp.bpr > 0 ? 'Mixer' : 'Tailpipe', x0: m0, x1: m0 + mixLen, r0: [0.35 * last.tip, last.tip], r1: [0, r7], Tt0: st['5'].Tt, Tt1: s6.Tt });
  const abLen = 2.6 * ref;
  ducts.push({ id: 'afterburner', label: 'Afterburner', x0: m0 + mixLen, x1: m0 + mixLen + abLen, r0: [0, r7], r1: [0, r7], Tt0: s6.Tt, Tt1: st['7'].Tt });
  const x0 = m0 + mixLen + abLen;
  const r9 = Math.max(r8, Math.sqrt((st['9'].A ?? 0) / Math.PI));
  const x8 = x0 + Math.max(0.3 * ref, 1.4 * (r7 - r8));
  const x9 = x8 + Math.max(0.1 * ref, 2.2 * (r9 - r8));
  ducts.push({ id: 'nozzle', label: 'Nozzle', x0, x1: x9, r0: [0, r7], r1: [0, r9], Tt0: st['7'].Tt, Tt1: st['9'].Tt });

  const coreOuter = Math.max(splitter, ...rows.filter((w) => w.kind !== 'fan').map((w) => w.tip)) + 0.02 * ref;
  let bypassOuter = 0;
  if (hasFan && inp.bpr > 0) {
    const b = st['16'];
    const Ab = b.A ?? area(b.m, b.Tt, b.pt, 0.4);
    bypassOuter = Math.max(ref * 1.02, Math.sqrt(coreOuter * coreOuter + Ab / Math.PI));
  }
  const mid = (w: Row) => (w.hub + w.tip) / 2;
  const of = (k: RowKind) => rows.filter((w) => w.kind === k);
  const lastOf = (k: RowKind) => of(k)[of(k).length - 1];
  const burner = ducts.find((d) => d.id === 'burner')!;
  const stations: Layout['stations'] = {
    '2': { x: -0.02 * ref, r: hasFan ? ref * 0.65 : rmC },
    '3': { x: burner.x0, r: rmC },
    '4': { x: burner.x1, r: rmT },
    '6': { x: m0 + mixLen, r: r7 * 0.5 },
    '7': { x: x0, r: r7 * 0.5 },
    '8': { x: x8, r: r8 * 0.5 },
    '9': { x: x9, r: r9 * 0.5 },
  };
  if (hasFan) {
    const f = lastOf('fan');
    stations['13'] = { x: f.x + f.chord, r: (f.tip + coreOuter) / 2 };
    stations['21'] = { x: f.x + f.chord, r: rmC + (f.hub - rmC) * 0.4 };
  }
  const hp = lastOf('hpt');
  if (hp) stations['45'] = { x: hp.x + hp.chord * 0.8, r: mid(hp) };
  const lp = lastOf('lpt') ?? hp;
  if (lp) stations['5'] = { x: lp.x + lp.chord * 0.8, r: mid(lp) };
  if (hasFan && inp.bpr > 0) stations['16'] = { x: m0, r: (coreOuter + bypassOuter) / 2 };
  return { rows, ducts, ref, length: x9, bypassOuter, coreOuter, nozzle: { x0, x8, x9, r7, r8, r9 }, hasFan, stations };
}
