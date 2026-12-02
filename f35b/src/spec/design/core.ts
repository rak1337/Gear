// The engine behind the fan, for the 3D explorer: the compressor, combustor, turbines, augmentor
// and nozzle as coarse modules. Each is laid out from the engine lab's cycle and layout (one rotor
// per stage, annulus from the flow) and finished with stated typical-practice rules: stator and
// vane counts, blade sections, discs, liners, cases, injectors and nozzle flaps. Coarser than the
// fan: every blade, vane and flap is its own part, but there are no bolts.
// Every number it produces is a figure: an estimate, not manufacturer data.

import type { EngineDesign } from './engine';
import type { SectionShape } from './airfoil';
import type { Unit } from './figure';

const DEG = Math.PI / 180;

export type CoreModule = 'hpc' | 'hpt' | 'lpt';
export interface CoreRow {
  /** Figure prefix and part key: 'hpc3R', 'hpt1N'. */
  id: string;
  label: string;
  module: CoreModule;
  kind: 'rotor' | 'stator' | 'ngv';
  stage: number;
  spool: 'lp' | 'hp';
  Z: number;
  /** Stacking line and axial envelope (projected chord), m. */
  xc: number; x0: number; x1: number;
  rh: number; rt: number;
  shape: SectionShape;
  /** Blade alloy: titanium for the cool compressor stages, nickel for everything hotter. */
  mat: 'ti' | 'ni';
}
export interface CoreDisc { row: string; xc: number; rimW: number; rimIn: number; webIn: number; webT: number; boreIn: number; boreW: number }
/** A thin shell along a path in (x, r): its wall grows outward from the path by t. */
export interface Shell { x: number[]; r: number[]; t: number }

export interface CoreDesign {
  rows: CoreRow[];
  discs: CoreDisc[];
  inter: { inner: Shell; outer: Shell; struts: { n: number; x: number; w: number; t: number; r0: number; r1: number } };
  hpcCase: Shell;
  burner: {
    x0: number; x1: number; rm0: number; rm1: number;
    outer: Shell; inner: Shell; dome: { x: number; r0: number; r1: number; t: number };
    injectors: { n: number; x: number; rTip: number; rCase: number; d: number };
    igniters: { n: number; x: number; rTip: number; rCase: number; d: number };
    case: Shell;
  };
  hptCase: Shell;
  lptCase: Shell;
  /** Turbine exhaust case: the strutted rear frame from the LP turbine back to the mixer. */
  tec: { inner: Shell; outer: Shell; struts: { n: number; x: number; w: number; t: number; r0: number; r1: number } };
  shafts: { hp: Shell; lp: { x0: number; x1: number; ro: number; ri: number } };
  aug: {
    mixer: Shell; tailCone: { x0: number; x1: number; r: number };
    gutters: { n: number; x: number; w: number; t: number; r0: number; r1: number };
    sprays: { x: number; r: number[]; d: number };
    liner: Shell; case: Shell;
  };
  nozzle: { n: number; conv: { x0: number; x1: number; r0: number; r1: number }; div: { x0: number; x1: number; r0: number; r1: number }; t: number; ring: { x: number; r: number; w: number; t: number } };
  bypass: Shell;
  hpOmega: number;
}

export function designCore(e: EngineDesign): CoreDesign {
  const F = e.fan.F, cyc = e.fan.cycle;
  // Safe to run twice on the same figures: what is already there is kept.
  const A = (id: string, label: string, v: number, unit: Unit, sources: string[], how: string) => F.all.has(id) ? F.v(id) : F.add(id, label, v, unit, 'approx', sources, how);
  const D = (id: string, label: string, v: number, unit: Unit, from: string[], how: string) => F.all.has(id) ? F.v(id) : F.derive(id, label, v, unit, from, how);
  const LAY = ['cyc.m', 'lay.rTip', 'eng.hpc.x0'];

  // Typical-practice rules for the core. None is an F135 figure.
  A('core.rule.statorRatio', 'Compressor stator vanes per rotor blade', 1.3, '-', ['mattingly', 'saravanamuttoo'], 'Core stators usually carry more vanes than the rotor ahead; the count is moved off the rotor count to keep the wakes out of step.');
  A('core.rule.ngvRatio', 'Turbine nozzle guide vanes per rotor blade', 0.55, '-', ['saravanamuttoo', 'walsh'], 'Fewer, thicker, cooled vanes ahead of each turbine rotor.');
  A('core.rule.statorChord', 'Compressor stator chord over rotor chord', 0.8, '-', ['mattingly'], 'Fits the gap the lab layout leaves behind each rotor.');
  A('core.rule.ngvChord', 'Turbine vane axial width over rotor chord', 0.5, '-', ['mattingly'], 'Fits the gap the lab layout leaves ahead of each rotor.');
  A('core.rule.hpcStagger', 'Compressor rotor stagger', 45 * DEG, 'rad', ['nasa-sp36', 'dixon'], 'Typical mid-span stagger of a core compressor rotor.');
  A('core.rule.hpcCamber', 'Compressor rotor camber', 20 * DEG, 'rad', ['nasa-sp36', 'dixon'], 'Lightly loaded subsonic core rotor.');
  A('core.rule.hpcStatorStagger', 'Compressor stator stagger', 20 * DEG, 'rad', ['nasa-sp36', 'dixon'], 'Turns the flow back near the axis.');
  A('core.rule.hpcStatorCamber', 'Compressor stator camber', 45 * DEG, 'rad', ['nasa-sp36', 'dixon'], 'Removes the swirl the rotor added.');
  A('core.rule.hpcTc', 'Compressor blade thickness over chord', 0.06, '-', ['nasa-sp36'], 'Thin double-circular-arc sections.');
  A('core.rule.ngvStagger', 'Turbine vane stagger', -50 * DEG, 'rad', ['dixon'], 'Nozzle vanes accelerate the gas into a strong swirl.');
  A('core.rule.ngvCamber', 'Turbine vane camber', -70 * DEG, 'rad', ['dixon'], 'From axial inflow to about 70° of swirl.');
  A('core.rule.turbStagger', 'Turbine rotor stagger', 30 * DEG, 'rad', ['dixon'], 'Impulse-reaction blades are set near the axis.');
  A('core.rule.turbCamber', 'Turbine rotor camber', 100 * DEG, 'rad', ['dixon'], 'Turbine blades turn the gas through about 100°.');
  A('core.rule.turbTc', 'Turbine blade thickness over chord', 0.2, '-', ['dixon', 'saravanamuttoo'], 'Thick, cooled sections with internal passages.');
  A('core.rule.hpTip', 'Compressor first rotor tip speed', 430, 'm/s', ['mattingly', 'saravanamuttoo'], 'Typical for the front stage of a high-pressure compressor.');
  A('core.rule.clear', 'Core rotor tip clearance', 0.0006, 'm', ['saravanamuttoo'], 'Under a millimetre, as an active clearance core runs.');
  A('core.rule.caseT', 'Core case wall', 0.004, 'm', ['saravanamuttoo'], 'Ring-rolled nickel or titanium casing wall.');
  A('core.rule.linerT', 'Liner wall', 0.002, 'm', ['saravanamuttoo'], 'Sheet-metal or cast combustor and augmentor liners.');
  A('core.rule.injPitch', 'Fuel injector pitch over combustor height', 1.0, '-', ['saravanamuttoo', 'mattingly'], 'Roughly one injector per liner height round the annulus.');
  A('core.rule.igniters', 'Igniter plugs', 2, 'count', ['saravanamuttoo'], 'Two, for redundancy.');
  A('core.rule.struts', 'Intermediate case struts', 8, 'count', ['saravanamuttoo'], 'A typical frame between the fan and the core carries the No. 3 bearing loads out to the case.');
  A('core.rule.tecStruts', 'Turbine exhaust case struts', 10, 'count', ['saravanamuttoo', 'mattingly'], 'Aerofoil struts carry the rear bearing out to the case and take the last swirl out of the turbine exit flow.');
  A('core.rule.mixerLen', 'Tail cone length over its base radius', 3, '-', ['mattingly'], 'A slender centre body keeps the core flow attached into the augmentor.');
  A('core.rule.gutters', 'Augmentor flameholder gutters', 12, 'count', ['mattingly'], 'Radial V-gutters hold the afterburner flame.');
  A('core.rule.sprayRings', 'Augmentor spray rings', 3, 'count', ['mattingly'], 'Concentric fuel rings, lit in turn.');
  A('core.rule.augGap', 'Augmentor case over liner radius', 1.12, '-', ['mattingly'], 'Bypass air flows between the liner and the case to cool the liner.');
  A('core.rule.flaps', 'Nozzle flaps per ring', 16, 'count', ['mattingly'], 'Axisymmetric convergent-divergent nozzles typically use 12 to 18 flaps.');
  A('core.rule.tiMaxT', 'Hottest gas a titanium compressor stage runs in', 750, 'K', ['saravanamuttoo', 'mattingly'], 'Titanium loses strength and can catch fire above about 480 °C; the rear stages are nickel.');
  A('core.rule.taper', 'Blade tip section area over root section area', 0.5, '-', ['saravanamuttoo'], 'Blades taper towards the tip to cut the pull on the root.');
  A('core.rule.bladeSF', 'Blade root stress limit over yield', 1 / 1.5, '-', ['saravanamuttoo', 'shigley'], 'A safety factor of 1.5 on yield for steady centrifugal stress.');
  A('core.rule.creep', 'Turbine blade root stress limit', 350e6, 'Pa', ['saravanamuttoo', 'walsh'], 'Creep-limited: a cooled nickel blade runs a few hundred MPa at its root for its life.');
  A('core.rule.proof', 'Pressure case proof factor on yield', 1.5, '-', ['shigley', 'saravanamuttoo'], 'Pressure-bearing cases are held to yield over 1.5 at the highest working pressure.');
  A('core.rule.flapT', 'Nozzle flap thickness', 0.006, 'm', ['mattingly'], 'A stiffened flap with its seal.');

  // Rows: each lab stage becomes a rotor plus its stator (compressor) or vane row plus its rotor
  // (turbine). The lab gives the rotor's centre, chord, hub, tip and blade count.
  const rows: CoreRow[] = [];
  const core = e.rows;
  const R = (id: string) => F.v(`core.rule.${id}`);
  const shapeOf = (chord: number, stagger: number, camber: number, tc: number): SectionShape => ({ chord, stagger, camber, tc });
  const hpOmega = D('core.hp.omega', 'HP spool design speed', R('hpTip') / core.find((w) => w.kind === 'hpc')!.tip, 'rad/s', ['core.rule.hpTip', ...LAY], 'ω = first compressor rotor tip speed over its tip radius.');
  core.forEach((w, k) => {
    const mod = w.kind as CoreModule, next = core[k + 1];
    const add = (id: string, label: string, kind: CoreRow['kind'], Z: number, xc: number, chord: number, rh: number, rt: number, shape: SectionShape) => {
      const ax = chord * Math.abs(Math.cos(shape.stagger));
      const mat = mod === 'hpc' && w.Tt <= R('tiMaxT') ? 'ti' : 'ni';
      const row: CoreRow = { id, label, module: mod, kind, stage: w.n, spool: w.spool, Z, xc, x0: xc - ax / 2, x1: xc + ax / 2, rh, rt, shape, mat };
      rows.push(row);
      const from = [...LAY, ...(kind === 'rotor' ? [] : [kind === 'stator' ? 'core.rule.statorRatio' : 'core.rule.ngvRatio'])];
      D(`core.${id}.Z`, `${label}: count`, Z, 'count', from, kind === 'rotor' ? 'The engine lab’s blade count for this stage.' : 'Rotor count times the rule ratio, moved off the rotor count.');
      D(`core.${id}.chord`, `${label}: chord`, chord, 'm', from, kind === 'rotor' ? 'Blade height over the lab’s aspect ratio.' : 'Rotor chord times the rule ratio.');
      D(`core.${id}.rh`, `${label}: hub radius`, rh, 'm', LAY, 'Annulus from the flow at the lab’s axial Mach number.');
      D(`core.${id}.rt`, `${label}: tip radius`, rt, 'm', LAY, 'Annulus from the flow at the lab’s axial Mach number.');
      D(`core.${id}.Tt`, `${label}: gas total temperature`, w.Tt, 'K', LAY, 'The cycle’s total temperature at this stage.');
      return row;
    };
    const off = (Z: number, ref: number) => (Z === ref ? Z + 1 : Z);
    if (mod === 'hpc') {
      const c = w.chord;
      add(`hpc${w.n}R`, `Compressor rotor ${w.n}`, 'rotor', w.blades, w.x, c, w.hub, w.tip, shapeOf(c, R('hpcStagger'), R('hpcCamber'), R('hpcTc')));
      const sc = c * R('statorChord'), gapEnd = next?.kind === 'hpc' ? next.x - next.chord / 2 : w.x + 1.6 * c;
      // Each stator sits mid-gap; the exit vanes sit just behind the last rotor, ahead of the combustor.
      const xs = next?.kind === 'hpc' ? (w.x + c / 2 + gapEnd) / 2 : w.x + (c * Math.cos(R('hpcStagger'))) / 2 + 0.002 + (sc * Math.cos(R('hpcStatorStagger'))) / 2;
      const nh = next?.kind === 'hpc' ? (w.hub + next.hub) / 2 : w.hub, nt = next?.kind === 'hpc' ? (w.tip + next.tip) / 2 : w.tip;
      add(`hpc${w.n}S`, w.n === e.rows.filter((q) => q.kind === 'hpc').length ? 'Compressor exit guide vanes' : `Compressor stator ${w.n}`, 'stator', off(Math.round(w.blades * R('statorRatio')), w.blades), xs, sc, nh, nt, shapeOf(sc, R('hpcStatorStagger'), R('hpcStatorCamber'), R('hpcTc') * 1.2));
    } else {
      const c = w.chord, M = mod === 'hpt' ? 'HP' : 'LP';
      const vw = c * R('ngvChord'), vc = vw / Math.abs(Math.cos(R('ngvStagger')));
      add(`${mod}${w.n}N`, `${M} turbine vanes ${w.n}`, 'ngv', off(Math.round(w.blades * R('ngvRatio')), w.blades), w.x - 0.8 * c, vc, w.hub, w.tip, shapeOf(vc, R('ngvStagger'), R('ngvCamber'), R('turbTc')));
      add(`${mod}${w.n}R`, `${M} turbine rotor ${w.n}`, 'rotor', w.blades, w.x, c, w.hub, w.tip, shapeOf(c, R('turbStagger'), R('turbCamber'), R('turbTc')));
    }
  });

  // Blade sizing: tip speed, centrifugal root stress of a tapered blade, its allowable and its mass.
  // σ = ρ ω² (rt² − rh²)/2 · (1 + taper)/2; section area ⅔·t·c at the root, tapering to the tip.
  const taper = R('taper');
  for (const r of rows) {
    const rho = F.v(r.mat === 'ti' ? 'ti.rho' : 'in718.rho'), matF = r.mat === 'ti' ? 'ti.rho' : 'in718.rho';
    const c = r.shape.chord, h = r.rt - r.rh, area = (2 / 3) * r.shape.tc * c * c;
    const tcRule = r.module === 'hpc' ? 'core.rule.hpcTc' : 'core.rule.turbTc';
    D(`core.${r.id}.mass`, `${r.label}: mass of one`, rho * area * h * (1 + taper) / 2, 'kg', [`core.${r.id}.chord`, `core.${r.id}.rh`, `core.${r.id}.rt`, matF, tcRule, 'core.rule.taper'],
      `Root section ⅔·t·c tapering to the tip, ${r.mat === 'ti' ? 'titanium' : 'nickel'}${r.module === 'hpc' ? '' : ' (IN718 density standing in for the single-crystal alloy)'}.`);
    if (r.kind !== 'rotor') continue;
    const w = r.spool === 'hp' ? hpOmega : e.fan.omega, wId = r.spool === 'hp' ? 'core.hp.omega' : 'fan.omega';
    D(`core.${r.id}.Utip`, `${r.label}: tip speed`, w * r.rt, 'm/s', [wId, `core.${r.id}.rt`], 'Spool speed times tip radius.');
    const sigma = rho * w * w * ((r.rt ** 2 - r.rh ** 2) / 2) * (1 + taper) / 2;
    D(`core.${r.id}.sigma`, `${r.label}: root stress at design speed`, sigma, 'Pa', [wId, `core.${r.id}.rh`, `core.${r.id}.rt`, matF, 'core.rule.taper'], 'Centrifugal pull of a tapered blade over its root section: ρω²(rt² − rh²)/2 · (1 + taper)/2.');
    const allow = r.module === 'hpc' ? F.v(r.mat === 'ti' ? 'ti.fty' : 'in718.fty') * R('bladeSF') : R('creep');
    D(`core.${r.id}.allow`, `${r.label}: root stress limit`, allow, 'Pa', r.module === 'hpc' ? [r.mat === 'ti' ? 'ti.fty' : 'in718.fty', 'core.rule.bladeSF'] : ['core.rule.creep'],
      r.module === 'hpc' ? 'Yield over the safety factor.' : 'The creep limit for a cooled turbine blade.');
  }
  for (const m of ['hpc', 'hpt', 'lpt'] as const) {
    const rs = rows.filter((r) => r.module === m);
    D(`core.${m}.L`, `${m === 'hpc' ? 'Compressor' : m === 'hpt' ? 'HP turbine' : 'LP turbine'} blading length`, rs.at(-1)!.x1 - rs[0].x0, 'm', LAY, 'First row leading edge to last row trailing edge.');
  }

  // Discs: rim under the blades, a web, and a bore that clears the LP shaft running through.
  const sh = e.lpShaft, joint = e.fan.shaft.x1, boreIn = sh.ro + F.v('boreClear');
  D('core.disc.boreIn', 'Core disc bore radius', boreIn, 'm', ['eng.lpShaft.ro', 'boreClear'], 'The LP shaft passes through every core disc.');
  const discs: CoreDisc[] = rows.filter((r) => r.kind === 'rotor').map((r) => {
    const rimW = (r.x1 - r.x0) * F.v('rimWidth'), depth = rimW * F.v('rimDepth');
    const rimIn = r.rh - Math.max(depth, 0.012), webIn = boreIn + 0.25 * (rimIn - boreIn);
    D(`core.${r.id}.disc`, `${r.label}: disc rim width`, rimW, 'm', [`core.${r.id}.chord`, 'rimWidth'], 'Rim a little wider than the blade root.');
    return { row: r.id, xc: r.xc, rimW, rimIn, webIn, webT: Math.max(0.006, rimW * F.v('webRatio')), boreIn, boreW: rimW * 0.9 };
  });

  // Cases follow the rotor tips with the running clearance.
  const caseT = R('caseT'), linerT = R('linerT'), cl = R('clear');
  const of = (m: CoreModule) => rows.filter((r) => r.module === m);
  const follow = (rs: CoreRow[], pad: number): Shell => ({ x: rs.flatMap((r) => [r.x0 - pad, r.x1 + pad]), r: rs.flatMap((r) => [r.rt + cl, r.rt + cl]), t: caseT });
  const hpc = of('hpc'), hpcCase = follow(hpc, 0.004);
  const burnerD = e.ducts.find((d) => d.id === 'burner')!, diff = e.ducts.find((d) => d.id === 'diffuser')!;
  hpcCase.x.push(burnerD.x0); hpcCase.r.push(hpcCase.r[hpcCase.r.length - 1]);

  // Intermediate case: the gooseneck from the fan exit down to the compressor face.
  const fx = e.fan.splitter.x, hubR = e.fan.hub[e.fan.hub.length - 1][1], c0 = hpc[0];
  const goose = (ra: number, rb: number, x0: number, x1: number, n = 12): Shell => {
    const x: number[] = [], r: number[] = [];
    for (let i = 0; i <= n; i++) { const t = i / n; x.push(x0 + (x1 - x0) * t); r.push(ra + (rb - ra) * (0.5 - 0.5 * Math.cos(Math.PI * t))); }
    return { x, r, t: caseT };
  };
  const xi1 = c0.x0 - 0.01;
  const innerG = goose(hubR, c0.rh, fx, xi1); innerG.r = innerG.r.map((r) => r - caseT);
  const outerG = goose(e.fan.splitter.r, c0.rt + cl, fx, xi1);
  D('core.inter.L', 'Intermediate case length', xi1 - fx, 'm', ['fan.split.x', ...LAY], 'Fan exit to the compressor face, the gooseneck the core flow turns down.');
  const strutX = fx + 0.35 * (xi1 - fx), strutR0 = hubR + (c0.rh - hubR) * (0.5 - 0.5 * Math.cos(Math.PI * 0.35));
  const inter = { inner: innerG, outer: outerG, struts: { n: R('struts'), x: strutX, w: 0.3 * (xi1 - fx), t: 0.014, r0: strutR0 - caseT, r1: e.bypassOuter } };

  // Combustor: an annular liner pair with its dome, injectors and igniters, inside the diffuser case.
  const b = burnerD, rm0 = (b.r0[0] + b.r0[1]) / 2, rm1 = (b.r1[0] + b.r1[1]) / 2, hB = b.r0[1] - b.r0[0];
  const caseR = Math.max(b.r0[1], b.r1[1]) + 0.035;
  const nInj = Math.round((2 * Math.PI * rm0) / (R('injPitch') * hB));
  D('core.burner.n', 'Fuel injectors', nInj, 'count', ['core.rule.injPitch', ...LAY], 'Mean circumference over the injector pitch.');
  D('core.burner.L', 'Combustor liner length', b.x1 - b.x0, 'm', LAY, 'A few compressor-exit heights, from the lab layout.');
  D('core.burner.h', 'Combustor annulus height', hB, 'm', LAY, 'From the lab layout.');
  D('core.burner.Tt4', 'Turbine entry total temperature', cyc.st['4'].Tt, 'K', LAY, 'The cycle’s station 4.');
  D('core.burner.pt3', 'Combustor entry total pressure', cyc.st['3'].pt, 'Pa', LAY, 'The cycle’s station 3.');
  const burner: CoreDesign['burner'] = {
    x0: b.x0, x1: b.x1, rm0, rm1,
    outer: { x: [b.x0, b.x1], r: [b.r0[1], b.r1[1]], t: linerT },
    inner: { x: [b.x0, b.x1], r: [b.r0[0] - linerT, b.r1[0] - linerT], t: linerT },
    dome: { x: b.x0, r0: b.r0[0] - linerT, r1: b.r0[1] + linerT, t: 0.006 },
    injectors: { n: nInj, x: b.x0 - 0.012, rTip: rm0, rCase: caseR + caseT, d: 0.012 },
    igniters: { n: R('igniters'), x: b.x0 + 0.3 * (b.x1 - b.x0), rTip: b.r0[1] + 0.004, rCase: caseR + caseT, d: 0.012 },
    case: { x: [diff.x1, b.x1 + 0.02], r: [caseR, caseR], t: caseT },
  };
  // Combustor sizing: flow and fuel from the cycle, residence time in the liner, and the hoop
  // stress in the diffuser case at compressor delivery pressure.
  const s3 = cyc.st['3'];
  D('core.burner.m3', 'Combustor air flow', s3.m, 'kg/s', LAY, 'The cycle’s core flow at station 3.');
  D('core.burner.fuel', 'Combustor fuel flow', cyc.fuel.burner, 'kg/s', LAY, 'The cycle’s main burner fuel flow.');
  D('core.burner.fuelEach', 'Fuel flow per injector', cyc.fuel.burner / nInj, 'kg/s', ['core.burner.fuel', 'core.burner.n'], 'Burner fuel shared evenly round the injectors.');
  const roM = (burner.outer.r[0] + burner.outer.r[1]) / 2, riM = (burner.inner.r[0] + burner.inner.r[1]) / 2 + linerT;
  const vol = Math.PI * (roM * roM - riM * riM) * (b.x1 - b.x0);
  D('core.burner.V', 'Liner volume', vol, 'm3', ['core.burner.L', 'core.burner.h'], 'The annulus between the liners over their length.');
  D('core.burner.tau', 'Residence time in the liner', (vol * s3.pt) / (287.05 * s3.Tt) / s3.m, 's', ['core.burner.V', 'core.burner.pt3', 'core.burner.m3'], 'Liner volume times the gas density at compressor delivery, over the air flow; the hot gas is lighter, so the real time is shorter.');
  D('core.burner.caseSigma', 'Diffuser case hoop stress', (s3.pt * burner.case.r[0]) / burner.case.t, 'Pa', ['core.burner.pt3', 'core.rule.caseT'], 'Thin-wall hoop stress pR/t at compressor delivery pressure.');

  hpcCase.x.push(burnerD.x0 + 0.04); hpcCase.r.push(caseR);
  burner.case.x[0] = burnerD.x0 + 0.04;

  // Turbine case over the vanes and rotors of both turbines.
  // Turbine cases over the vanes and rotors, split at the flange between the HP and LP turbines.
  const hptCase = follow(of('hpt'), 0.006), lptCase = follow(of('lpt'), 0.006);
  hptCase.x.unshift(b.x1 + 0.02); hptCase.r.unshift(caseR);
  const split = (hptCase.x[hptCase.x.length - 1] + lptCase.x[0]) / 2;
  hptCase.x.push(split); hptCase.r.push(hptCase.r[hptCase.r.length - 1]);
  lptCase.x.unshift(split); lptCase.r.unshift(hptCase.r[hptCase.r.length - 1]);

  // Turbine exhaust case: the outer wall carries on at the LP case radius back to the mixer, and the
  // hub falls from the last LP turbine hub to the tail cone.
  const mixD = e.ducts.find((d) => d.id === 'mixer')!, lpLast = of('lpt').at(-1)!;
  const tx0 = lptCase.x[lptCase.x.length - 1], tx1 = mixD.x0, rOut = lptCase.r[lptCase.r.length - 1];
  const tecInner = goose(lpLast.rh, mixD.r0[0], tx0, tx1); tecInner.r = tecInner.r.map((r) => r - caseT);
  const tsx = tx0 + 0.45 * (tx1 - tx0);
  const tsr0 = lpLast.rh + (mixD.r0[0] - lpLast.rh) * (0.5 - 0.5 * Math.cos(Math.PI * 0.45)) - caseT;
  const tec: CoreDesign['tec'] = {
    inner: tecInner,
    outer: { x: [tx0, tx1], r: [rOut, rOut], t: caseT },
    struts: { n: R('tecStruts'), x: tsx, w: 0.5 * (tx1 - tx0), t: 0.02, r0: tsr0, r1: rOut },
  };
  D('core.tec.L', 'Turbine exhaust case length', tx1 - tx0, 'm', ['eng.mod.tec.L', ...LAY], 'LP turbine case flange to the mixer.');

  // Shafts: the HP drum from the last compressor disc to the HP turbine disc, and the rest of the
  // LP shaft from the fan back to the LP turbine.
  const dC = discs.filter((d) => d.row.startsWith("hpc")).at(-1)!, dT = discs.find((d) => d.row.startsWith('hpt'))!;
  const rHP = boreIn + 0.02;
  const hp: Shell = { x: [discs[0].xc, dC.xc, dC.xc + 0.06, dT.xc - 0.06, dT.xc], r: [discs[0].rimIn - 0.006, dC.rimIn - 0.006, rHP, rHP, dT.webIn], t: 0.005 };
  D('core.hp.shaftR', 'HP shaft radius', rHP, 'm', ['core.disc.boreIn'], 'Runs just outside the LP shaft, under the combustor.');
  const lpEnd = Math.max(Math.max(...of('lpt').map((r) => r.x1)) + 0.04, sh.x1 + 0.03);
  D('core.lp.L', 'LP shaft length behind the fan', lpEnd - joint, 'm', ['eng.lpt.x1', 'eng.B5.x'], 'From the fan shaft joint back through the rear bearing.');

  // Augmentor: mixer, tail cone, flameholder, spray rings, a cooled liner and its case.
  const mix = e.ducts.find((d) => d.id === 'mixer')!, ab = e.ducts.find((d) => d.id === 'afterburner')!, nz = e.nozzle;
  const r7 = nz.r7, augR = r7 * R('augGap');
  const coneR = mix.r0[0], coneL = coneR * R('mixerLen');
  D('core.aug.L', 'Augmentor length', ab.x1 - ab.x0, 'm', LAY, 'From the lab layout.');
  D('core.aug.r7', 'Augmentor liner radius', r7, 'm', LAY, 'Sized for the mixed stream at a low Mach number.');
  D('core.aug.caseR', 'Augmentor case radius', augR, 'm', ['core.aug.r7', 'core.rule.augGap'], 'Liner radius times the cooling gap rule.');
  const gx = ab.x0 + 0.12 * (ab.x1 - ab.x0);
  const aug: CoreDesign['aug'] = {
    mixer: { x: [mix.x0, mix.x1], r: [mix.r0[1], r7 * 0.92], t: linerT },
    tailCone: { x0: mix.x0, x1: mix.x0 + coneL, r: coneR },
    gutters: { n: R('gutters'), x: gx, w: 0.05, t: 0.03, r0: Math.max(0.03, coneR * (1 - (gx - mix.x0) / coneL)), r1: r7 * 0.9 },
    sprays: { x: ab.x0 + 0.05 * (ab.x1 - ab.x0), r: Array.from({ length: R('sprayRings') }, (_, i) => r7 * (0.3 + (0.55 * i) / Math.max(1, R('sprayRings') - 1))), d: 0.01 },
    liner: { x: [ab.x0, ab.x1], r: [r7, r7], t: linerT },
    case: { x: [ab.x0 + 0.35, ab.x1], r: [augR, augR], t: caseT },
  };

  // Nozzle: a ring of convergent flaps to the throat and divergent flaps to the exit.
  const nF = R('flaps');
  D('core.noz.n', 'Nozzle flaps per ring', nF, 'count', ['core.rule.flaps'], 'Convergent and divergent rings have the same count.');
  D('core.noz.Lc', 'Convergent flap length', Math.hypot(nz.x8 - nz.x0, r7 - nz.r8), 'm', ['eng.noz.x8', 'eng.r8'], 'Augmentor exit to the throat.');
  D('core.noz.Ld', 'Divergent flap length', Math.hypot(nz.x9 - nz.x8, nz.r9 - nz.r8), 'm', ['eng.noz.x9', 'eng.r9'], 'Throat to the exit.');
  const nozzle = {
    n: nF, t: R('flapT'),
    conv: { x0: nz.x0, x1: nz.x8, r0: r7, r1: nz.r8 },
    div: { x0: nz.x8, x1: nz.x9, r0: nz.r8, r1: Math.max(nz.r9, nz.r8) },
    ring: { x: nz.x0 + 0.03, r: augR, w: 0.06, t: 0.02 },
  };

  // Augmentor and nozzle sizing: fuel per spray ring, the mixed-stream speed through the liner, the
  // flameholder blockage, the nozzle areas and the case hoop stress.
  const s6 = cyc.st['6'];
  D('core.aug.fuel', 'Afterburner fuel flow', cyc.fuel.afterburner, 'kg/s', LAY, 'The cycle’s afterburner fuel flow at full reheat.');
  D('core.aug.fuelRing', 'Fuel flow per spray ring', cyc.fuel.afterburner / aug.sprays.r.length, 'kg/s', ['core.aug.fuel', 'core.rule.sprayRings'], 'Shared evenly; in service the rings light in turn.');
  D('core.aug.V', 'Mixed-stream speed in the augmentor', s6.m / ((s6.pt / (287.05 * s6.Tt)) * Math.PI * r7 * r7), 'm/s', ['core.aug.r7', ...LAY], 'Mixed flow over its total-state density and the liner area: slow enough for the gutters to hold a flame.');
  const g = aug.gutters;
  D('core.aug.blockage', 'Flameholder blockage', (g.n * g.w * (g.r1 - g.r0)) / (Math.PI * r7 * r7), '-', ['core.rule.gutters', 'core.aug.r7'], 'Frontal area of the radial gutters over the liner area.');
  D('core.noz.A8', 'Nozzle throat area', Math.PI * nozzle.conv.r1 ** 2, 'm2', ['eng.r8'], 'From the throat radius.');
  D('core.noz.A9', 'Nozzle exit area', Math.PI * nozzle.div.r1 ** 2, 'm2', ['eng.r9'], 'From the exit radius.');
  D('core.noz.ratio', 'Nozzle area ratio', (nozzle.div.r1 / nozzle.conv.r1) ** 2, '-', ['core.noz.A8', 'core.noz.A9'], 'Exit over throat area.');
  D('core.aug.caseSigma', 'Augmentor case hoop stress', (s6.pt * aug.case.r[0]) / aug.case.t, 'Pa', ['core.aug.caseR', 'core.rule.caseT', ...LAY], 'Thin-wall hoop stress pR/t at the mixed-stream total pressure.');

  // Bypass duct: the outer case from the fan case back over the core to the augmentor.
  const bypass: Shell = { x: [fx, ab.x0, ab.x0 + 0.35], r: [e.bypassOuter - caseT, e.bypassOuter - caseT, augR], t: caseT };
  D('core.bypass.r', 'Bypass duct inner radius', e.bypassOuter - caseT, 'm', ['eng.outerD', 'core.rule.caseT'], 'The case diameter behind the fan less the wall.');

  // Module figures for the cards.
  D('core.hpc.pr', 'Compressor pressure ratio', cyc.hpcPR, '-', LAY, 'The cycle’s core compressor pressure ratio.');
  D('core.hpc.P', 'Compressor shaft power', cyc.power.hpc, 'W', LAY, 'The cycle’s compressor work times core flow.');
  D('core.hpc.stages', 'Compressor stages', hpc.length / 2, 'count', LAY, 'Published six stages.');
  D('core.hpt.P', 'HP turbine power', cyc.power.hpt, 'W', LAY, 'Drives the compressor and accessories.');
  D('core.lpt.P', 'LP turbine power', cyc.power.lpt, 'W', LAY, 'Drives the fan and, in STOVL mode, the lift fan.');
  D('core.lpt.Tt5', 'LP turbine exit total temperature', cyc.st['5'].Tt, 'K', LAY, 'The cycle’s station 5.');

  return { rows, discs, inter, hpcCase, burner, hptCase, lptCase, tec, shafts: { hp, lp: { x0: joint, x1: lpEnd, ro: sh.ro, ri: sh.ri } }, aug, nozzle, bypass, hpOmega };
}
