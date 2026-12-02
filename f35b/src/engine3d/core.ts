// The whole engine as one tree of parts: the fan module from its own builder, then the
// intermediate case, compressor, combustor, both turbines, the shaft line, the augmentor, the
// nozzle and the bypass duct. Every blade, vane, injector, gutter and flap is its own part.
// Every size comes from the core design; nothing here knows a dimension of its own.

import * as THREE from 'three';
import type { FanDesign } from '../spec/design/fan';
import type { FanParts } from '../spec/design/fanParts';
import type { EngineDesign } from '../spec/design/engine';
import type { CoreDesign, CoreRow, Shell } from '../spec/design/core';
import { blade, merge, plate, radialBar, radialRod, rect, revolve, torus, wall } from './geometry';
import { buildFan, type Mat, type Opts, type Part } from './tree';

export function buildEngine(fan: FanDesign, parts: FanParts, eng: EngineDesign, core: CoreDesign): { root: Part; geos: Map<string, THREE.BufferGeometry> } {
  const { root: fanRoot, geos } = buildFan(fan, parts);
  const geo = (key: string, make: () => THREE.BufferGeometry) => { if (!geos.has(key)) geos.set(key, make()); return key; };
  const I = new THREE.Matrix4();
  const node = (parent: Part | null, key: string, label: string, o: Opts = {}): Part => {
    const p: Part = { id: parent ? `${parent.id}/${key}` : key, label, spread: 'stack', ...o, children: [], parent };
    parent?.children.push(p);
    return p;
  };
  const leaf = (parent: Part, key: string, label: string, g: string, mat: Mat, m = I, o: Opts = {}) => {
    const p = node(parent, key, label, o);
    p.leaf = { geo: g, mat, m };
    return p;
  };
  const rotX = (th: number) => new THREE.Matrix4().makeRotationX(th);
  const shellLeaf = (parent: Part, key: string, label: string, s: Shell, mat: Mat, o: Opts = {}, seg = 128) =>
    leaf(parent, key, label, geo(`${parent.id}/${key}`, () => revolve(wall(s.x, s.r, s.t), seg)), mat, I, o);
  /** A ring of identical parts round the axis, as children of one radial node. */
  const ring = (parent: Part, key: string, label: string, n: number, g: string, mat: Mat, each: (k: number) => string, o: Opts = {}, phase = 0) => {
    const r = node(parent, key, label, { spread: 'radial', ...o });
    for (let k = 0; k < n; k++) leaf(r, `${key.replace(/s$/, '')}${k + 1}`, each(k), g, mat, rotX((2 * Math.PI * (k + phase)) / n));
    return r;
  };

  const root = node(null, 'f135', 'F135 engine', {
    about: 'A two-spool afterburning turbofan: a three-stage fan and two-stage LP turbine on one shaft, a six-stage compressor and single-stage HP turbine on the other, then the augmentor and its nozzle.',
    figs: ['eng.length', 'eng.outerD', 'core.hp.omega', 'fan.rpm'],
  });
  fanRoot.parent = root;
  fanRoot.spool = 'lp';
  root.children.push(fanRoot);

  const rowById = (id: string) => core.rows.find((r) => r.id === id)!;
  const discOf = (id: string) => core.discs.find((d) => d.row === id)!;
  const secs = (r: CoreRow) => [{ s: 0, shape: r.shape }, { s: 1, shape: r.shape }];

  // A rotor: disc plus blades. A vane row: inner and outer band plus vanes.
  const rotor = (parent: Part, r: CoreRow, mat: Mat, about: string) => {
    const D = discOf(r.id), n = node(parent, r.id.toLowerCase(), r.label, { spread: 'radial', sys: 'rotor', spool: r.spool, figs: [`core.${r.id}.`], about });
    leaf(n, 'disc', `${r.label.replace(/rotor/, 'disc')}`, geo(`${r.id}.disc`, () => merge([
      revolve(rect(D.xc - D.rimW / 2, D.xc + D.rimW / 2, D.rimIn, r.rh)),
      revolve(rect(D.xc - D.webT / 2, D.xc + D.webT / 2, D.webIn, D.rimIn)),
      revolve(rect(D.xc - D.boreW / 2, D.xc + D.boreW / 2, D.boreIn, D.webIn)),
    ])), 'nickel', I, { figs: [`core.${r.id}.disc`, 'core.disc.'], about: 'The disc the blades sit in: a wide rim, a thin web, and a heavy bore that holds it together at speed.' });
    const g = geo(`${r.id}.blade`, () => blade(secs(r), r.xc, () => r.rh, () => r.rt));
    for (let k = 0; k < r.Z; k++) leaf(n, `blade${k + 1}`, `Blade ${k + 1} of ${r.Z}`, g, mat, rotX((2 * Math.PI * k) / r.Z), { figs: [`core.${r.id}.`] });
    return n;
  };
  const vanes = (parent: Part, r: CoreRow, mat: Mat, about: string) => {
    const n = node(parent, r.id.toLowerCase(), r.label, { spread: 'radial', sys: 'stator', figs: [`core.${r.id}.`], about });
    const band = 0.12 * (r.rt - r.rh);
    leaf(n, 'bands', 'Inner and outer bands', geo(`${r.id}.bands`, () => merge([revolve(rect(r.x0, r.x1, r.rh - band, r.rh)), revolve(rect(r.x0, r.x1, r.rt, r.rt + band))])), mat === 'tbc' ? 'nickel' : 'titanium', I, { about: 'The rings the vanes are held between.' });
    const g = geo(`${r.id}.vane`, () => blade(secs(r), r.xc, () => r.rh, () => r.rt));
    for (let k = 0; k < r.Z; k++) leaf(n, `vane${k + 1}`, `Vane ${k + 1} of ${r.Z}`, g, mat, rotX((2 * Math.PI * k) / r.Z), { figs: [`core.${r.id}.`] });
    return n;
  };

  // Intermediate case: the gooseneck the core flow turns down, with the struts that carry the frame.
  const ic = core.inter;
  const inter = node(root, 'inter', 'Intermediate case', { sys: 'case', figs: ['core.inter.'], about: 'The frame between the fan and the core. It splits the flow, turns the core stream down into the compressor and carries the front bearing loads out to the case.' });
  shellLeaf(inter, 'inner', 'Gooseneck inner wall', ic.inner, 'case', { about: 'The hub of the core duct, curving down from the fan exit to the compressor face.' });
  shellLeaf(inter, 'outer', 'Splitter and outer wall', ic.outer, 'case', { about: 'Splits the fan flow into the core and the bypass, then forms the outer wall of the core duct.' });
  const st = ic.struts;
  ring(inter, 'struts', `${st.n} struts`, st.n, geo('inter.strut', () => radialBar(st.x, st.r0, st.r1, st.w, st.t)), 'case', (k) => `Strut ${k + 1} of ${st.n}`, { figs: ['core.rule.struts'], about: 'Hollow struts across both streams. They carry bearing loads and the oil and air lines to the hub.' }, 0.5);

  // Compressor: six stages, each a rotor and the stator behind it, inside one case.
  const hpc = node(root, 'hpc', 'High-pressure compressor', { figs: ['core.hpc.'], about: 'Six stages on the HP spool. They raise the core air pressure about fivefold on top of the fan before it reaches the combustor.' });
  const nStages = core.rows.filter((r) => r.module === 'hpc' && r.kind === 'rotor').length;
  for (let s = 1; s <= nStages; s++) {
    const g = node(hpc, `stage${s}`, `Stage ${s}`, { about: `Compressor rotor ${s} and the stator behind it.` });
    rotor(g, rowById(`hpc${s}R`), s <= 3 ? 'titanium' : 'nickel', s <= 3 ? 'A titanium blisk-style rotor: the front stages run cool enough for titanium.' : 'A nickel-alloy rotor: the rear stages run too hot for titanium.');
    vanes(g, rowById(`hpc${s}S`), 'titanium', s === nStages ? 'Exit guide vanes take the last of the swirl out before the diffuser.' : 'Fixed vanes that take the swirl out of the flow and raise its pressure.');
  }
  shellLeaf(hpc, 'case', 'Compressor case', core.hpcCase, 'case', { sys: 'case', out: [0, 1, 0], figs: ['core.rule.caseT', 'core.rule.clear'], about: 'Holds the stator vanes and keeps a tight clearance over the rotor tips.' });

  // Combustor: an annular liner pair, its dome, the fuel injectors and the igniters.
  const B = core.burner;
  const burner = node(root, 'burner', 'Combustor', { sys: 'hot', figs: ['core.burner.'], about: 'An annular combustor. Fuel burns in the compressed air and heats it to the turbine entry temperature.' });
  shellLeaf(burner, 'outer', 'Outer liner', B.outer, 'tbc', { figs: ['core.rule.linerT'], about: 'A cooled liner with a ceramic thermal barrier coat. Rows of holes let air in to finish the burn and cool the wall.' });
  shellLeaf(burner, 'inner', 'Inner liner', B.inner, 'tbc', { figs: ['core.rule.linerT'], about: 'The inner wall of the flame zone.' });
  leaf(burner, 'dome', 'Dome and swirlers', geo('burner.dome', () => revolve(rect(B.dome.x - B.dome.t, B.dome.x, B.dome.r0, B.dome.r1))), 'nickel', I, { about: 'Closes the front of the liner. Swirlers round each injector set the flame up.' });
  const ij = B.injectors;
  ring(burner, 'injectors', `${ij.n} fuel injectors`, ij.n, geo('burner.inj', () => merge([radialRod(ij.x, ij.rTip, ij.rCase, ij.d), radialRod(ij.x, ij.rCase, ij.rCase + 2 * ij.d, 2 * ij.d)])), 'steel', (k) => `Fuel injector ${k + 1} of ${ij.n}`, { figs: ['core.burner.n', 'core.rule.injPitch'], about: 'Each injector carries fuel in through the case and sprays it into the dome.' });
  const ig = B.igniters;
  ring(burner, 'igniters', `${ig.n} igniters`, ig.n, geo('burner.ign', () => radialRod(ig.x, ig.rTip, ig.rCase, ig.d)), 'steel', (k) => `Igniter ${k + 1} of ${ig.n}`, { figs: ['core.rule.igniters'], about: 'Spark plugs that light the fuel on start. Once lit the flame holds itself.' }, 0.25);
  shellLeaf(burner, 'case', 'Combustor case', B.case, 'case', { sys: 'case', out: [0, 1, 0], about: 'The pressure vessel around the combustor. It holds the full compressor exit pressure.' });

  // Turbines: each stage is a vane row then its rotor.
  const turbine = (key: 'hpt' | 'lpt', label: string, about: string, caseS: Shell) => {
    const m = node(root, key, label, { figs: [`core.${key}.`], about });
    const n = core.rows.filter((r) => r.module === key && r.kind === 'rotor').length;
    for (let s = 1; s <= n; s++) {
      const g = node(m, `stage${s}`, `Stage ${s}`, { about: 'A row of nozzle guide vanes and the rotor behind it.' });
      vanes(g, rowById(`${key}${s}N`), 'tbc', 'Cooled nozzle guide vanes. They turn and speed the hot gas onto the rotor blades.');
      rotor(g, rowById(`${key}${s}R`), 'nickel', key === 'hpt' ? 'Single-crystal nickel blades, hollow and air-cooled, in the hottest gas in the engine.' : 'Nickel-alloy blades that turn the fan through the LP shaft.');
    }
    shellLeaf(m, 'case', `${key === 'hpt' ? 'HP' : 'LP'} turbine case`, caseS, 'case', { sys: 'case', out: [0, 1, 0], about: 'Holds the vanes and the tip seals over the rotor.' });
    return m;
  };
  turbine('hpt', 'HP turbine', 'One stage on the HP spool. It drives the compressor.', core.hptCase);
  const lpt = turbine('lpt', 'LP turbine', 'Two stages on the LP spool. They drive the fan, and the lift fan in STOVL mode.', core.lptCase);

  // Turbine exhaust case: the rear frame behind the LP turbine, part of the LP turbine module.
  const T = core.tec;
  const tec = node(lpt, 'tec', 'Turbine exhaust case', { sys: 'case', figs: ['core.tec.', 'core.rule.tecStruts', 'eng.mod.tec.'], about: 'The rear frame. Its struts carry the rear bearing out to the case and straighten the gas leaving the turbine before it reaches the mixer.' });
  shellLeaf(tec, 'outer', 'Exhaust case outer wall', T.outer, 'case', { out: [0, 1, 0], about: 'Carries on from the LP turbine case to the mixer.' });
  shellLeaf(tec, 'inner', 'Exhaust case hub', T.inner, 'case', { about: 'The hub falls from the turbine to the tail cone.' });
  const ts = T.struts;
  ring(tec, 'struts', `${ts.n} struts`, ts.n, geo('tec.strut', () => radialBar(ts.x, ts.r0, ts.r1, ts.w, ts.t)), 'nickel', (k) => `Strut ${k + 1} of ${ts.n}`, { figs: ['core.rule.tecStruts'], about: 'Aerofoil struts across the hot stream. Oil and air lines run through them to the rear bearing.' });

  // Shaft line behind the fan.
  const S = core.shafts;
  const shafts = node(root, 'shafts', 'Core shafts', { sys: 'shaft', out: [0, -1, 0], figs: ['core.hp.', 'core.lp.'], about: 'Two shafts, one inside the other. The HP drum joins the compressor to its turbine; the LP shaft runs through it to the fan.' });
  leaf(shafts, 'lp', 'LP shaft, rear section', geo('shaft.lpRear', () => revolve(rect(S.lp.x0, S.lp.x1, S.lp.ri, S.lp.ro), 64)), 'shaft', I, { spool: 'lp', figs: ['core.lp.', 'fan.shaft.'], about: 'The long hollow shaft from the LP turbine forward to the fan.' });
  shellLeaf(shafts, 'hp', 'HP drum', S.hp, 'nickel', { spool: 'hp', figs: ['core.hp.'], about: 'A cone and drum that join the compressor discs to the HP turbine disc.' }, 96);

  // Augmentor: mixer, tail cone, flameholder, spray rings, liner and case.
  const AU = core.aug;
  const aug = node(root, 'aug', 'Augmentor', { sys: 'hot', figs: ['core.aug.'], about: 'The afterburner. The core and bypass streams mix, more fuel burns behind the flameholder, and thrust rises by about half.' });
  shellLeaf(aug, 'mixer', 'Mixer', AU.mixer, 'nickel', { note: 'Whether the F135 mixer is lobed is not public, so it is drawn as a plain annular splitter. Many afterburning turbofans mix this way and leave the rest to the augmentor.', about: 'Brings the hot core stream and the cool bypass stream together.' });
  const tc = AU.tailCone;
  leaf(aug, 'cone', 'Tail cone', geo('aug.cone', () => revolve([[tc.x0, 0], [tc.x0, tc.r], [tc.x1, 0]], 96)), 'nickel', I, { figs: ['core.rule.mixerLen'], about: 'The centre body behind the turbine. It closes the hub smoothly so the flow stays attached.' });
  const gu = AU.gutters;
  ring(aug, 'gutters', `${gu.n} flameholder gutters`, gu.n, geo('aug.gutter', () => radialBar(gu.x, gu.r0, gu.r1, gu.w, gu.t)), 'hot', (k) => `Gutter ${k + 1} of ${gu.n}`, { figs: ['core.rule.gutters'], about: 'V-shaped bars. The slow wake behind each one holds the afterburner flame in the fast stream.' });
  const sp = node(aug, 'sprays', `${AU.sprays.r.length} spray rings`, { spread: 'radial', figs: ['core.rule.sprayRings'], about: 'Concentric fuel rings ahead of the flameholder, lit in turn as the pilot pushes the throttle into reheat.' });
  AU.sprays.r.forEach((r, i) => leaf(sp, `ring${i + 1}`, `Spray ring ${i + 1}`, geo(`aug.spray${i}`, () => torus(AU.sprays.x, r, AU.sprays.d)), 'steel'));
  shellLeaf(aug, 'liner', 'Screech liner', AU.liner, 'hot', { figs: ['core.aug.r7', 'core.rule.linerT'], about: 'A perforated, cooled liner. It damps pressure waves in the flame and keeps the case cool.' });
  shellLeaf(aug, 'case', 'Augmentor case', AU.case, 'case', { sys: 'case', out: [0, 1, 0], figs: ['core.aug.caseR'], about: 'Bypass air flows between the liner and this case to cool both.' });

  // Nozzle: convergent and divergent flaps and the ring that moves them.
  const N = core.nozzle, dth = (2 * Math.PI) / N.n * 1.04;
  const nozzle = node(root, 'nozzle', 'Exhaust nozzle', { sys: 'hot', figs: ['core.noz.', 'eng.r8', 'eng.r9'], about: 'A convergent-divergent nozzle. The convergent flaps set the throat; the divergent flaps let the gas expand to full speed.' });
  ring(nozzle, 'conv', `${N.n} convergent flaps`, N.n, geo('noz.conv', () => plate(N.conv.x0, N.conv.r0, N.conv.x1, N.conv.r1, dth, N.t)), 'hot', (k) => `Convergent flap ${k + 1} of ${N.n}`, { figs: ['core.noz.Lc'], about: 'Hinged flaps that close down to set the throat area.' });
  ring(nozzle, 'div', `${N.n} divergent flaps`, N.n, geo('noz.div', () => plate(N.div.x0, N.div.r0, N.div.x1, N.div.r1, dth, N.t)), 'hot', (k) => `Divergent flap ${k + 1} of ${N.n}`, { figs: ['core.noz.Ld'], about: 'Flaps from the throat to the exit, opened to match the exit pressure.' }, 0.5);
  leaf(nozzle, 'sync', 'Sync ring', geo('noz.ring', () => revolve(rect(N.ring.x - N.ring.w / 2, N.ring.x + N.ring.w / 2, N.ring.r, N.ring.r + N.ring.t))), 'steel', I, { about: 'Actuators move this ring fore and aft to open and close every flap together.' });

  // Bypass duct over the core.
  const bypass = node(root, 'bypass', 'Bypass duct', { sys: 'case', out: [0, 1, 0], figs: ['core.bypass.'], about: 'The outer case from the fan back to the augmentor. A third of the fan air flows through it around the core.' });
  shellLeaf(bypass, 'duct', 'Bypass duct shell', core.bypass, 'case', { about: 'A titanium shell carrying the accessories and the engine mounts.' }, 160);
  void eng;

  return { root, geos };
}
