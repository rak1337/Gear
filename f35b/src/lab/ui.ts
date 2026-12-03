// The engine lab's panels: inputs with their grades, results, the calibration against published
// thrust, warnings, a T-s diagram, the station table and the part card. Figures shown come from
// the cycle run or from src/spec; this file holds only unit conversions.

import { INPUTS, PRESETS, TARGETS, F135, type InputKey, type InputSpec, type PresetId } from '../spec/cycle';
import { sourceById, type Grade } from '../spec/sources';
import { UNITS, claim, si } from '../spec/f35b';
import { hover, HOVER } from './hover';
import { cssColor, onTheme } from '../view/theme';
import { runCycle, stoichAbTemp, SFC_TO_LB_LBF_H, type CycleInputs, type CycleResult, type StationId } from './cycle';
import { variableGas } from './gas';
import { heat } from './scene';
import type { Layout } from './hardware';

export const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};
const GRADE: Record<Grade, string> = { official: 'Official', analyst: 'Analyst', approx: 'Approx.' };
export const chip = (g: Grade) => el('span', { class: `chip chip-${g}` }, GRADE[g]);
const sourceText = (ids: string[]) => ids.map((id) => sourceById(id).title).join('; ');

export function segmented<T extends string>(name: string, legend: string, options: [T, string][], value: T, onChange: (v: T) => void) {
  const fs = el('fieldset', { class: 'seg' }, el('legend', {}, legend));
  const inputs = new Map<T, HTMLInputElement>();
  for (const [v, text] of options) {
    const input = el('input', { type: 'radio', name, value: v });
    input.checked = v === value;
    input.addEventListener('change', () => input.checked && onChange(v));
    inputs.set(v, input);
    fs.append(el('label', {}, input, el('span', {}, text)));
  }
  return { fs, set(v: T) { for (const [k, i] of inputs) i.checked = k === v; } };
}

const kN = (n: number) => (n / 1000).toFixed(1);
const lbf = (n: number) => Math.round(n / UNITS.LBF).toLocaleString('en-US');
const pct = (a: number, b: number) => {
  const v = Math.abs((a / b - 1) * 100).toFixed(1);
  return `${v === '0.0' ? '' : a >= b ? '+' : '−'}${v} %`;
};
const fmt = (v: number, step: number) => {
  const d = step >= 1 ? 0 : Math.min(3, Math.ceil(-Math.log10(step) - 1e-9));
  return v.toFixed(d);
};

// ---------------------------------------------------------------- inputs

export type GasChoice = 'variable' | 'twoGamma';
export interface LabState { inputs: CycleInputs; preset: PresetId | 'custom'; gas: GasChoice }

const GROUPS: [InputSpec['group'], string, boolean][] = [
  ['flight', 'Flight condition', true], ['cycle', 'Cycle', true], ['hardware', 'Hardware', true],
  ['efficiency', 'Component efficiencies', false], ['loss', 'Losses and fuel', false],
];

export interface InputsPanel { el: HTMLElement; sync(s: LabState, r: CycleResult): void }

export function inputsPanel(s: LabState, onChange: (p: Partial<LabState>) => void): InputsPanel {
  const root = el('div', { class: 'inputs' });
  const presets = segmented<PresetId | 'custom'>('preset', 'Start from', [...PRESETS.map((p) => [p.id, p.label] as [PresetId, string]), ['custom', 'Yours']], s.preset, (v) => {
    if (v !== 'custom') onChange({ preset: v, inputs: structuredClone(PRESETS.find((p) => p.id === v)!.inputs) });
  });
  presets.fs.querySelector<HTMLInputElement>('input[value=custom]')!.disabled = true;
  const presetNote = el('p', { class: 'hint' });
  const set = (p: Partial<CycleInputs>) => onChange({ preset: 'custom', inputs: { ...s.inputs, ...p } });
  const ab = segmented('ab', 'Afterburner', [['off', 'Unlit'], ['on', 'Lit']], s.inputs.afterburner ? 'on' : 'off', (v) => set({ afterburner: v === 'on' }));
  const fanMode = segmented('fanmode', 'Fan pressure ratio', [['match', 'Matched to mixer'], ['set', 'Set by hand']], s.inputs.fanMode, (v) => set({ fanMode: v }));
  const nozzle = segmented('nozzle', 'Nozzle', [['ideal', 'Con-di, fully expanded'], ['convergent', 'Convergent']], s.inputs.nozzle, (v) => set({ nozzle: v }));
  const gas = segmented<GasChoice>('gas', 'Gas model', [['variable', 'Variable cp'], ['twoGamma', 'Two-gamma']], s.gas, (v) => onChange({ gas: v }));
  root.append(presets.fs, presetNote, el('div', { class: 'seg-row' }, ab.fs, fanMode.fs), el('div', { class: 'seg-row' }, nozzle.fs, gas.fs));

  const sliders = new Map<InputKey, { range: HTMLInputElement; out: HTMLOutputElement; row: HTMLElement }>();
  for (const [g, title, open] of GROUPS) {
    const d = el('details', { class: 'group' });
    d.open = open;
    d.append(el('summary', {}, title));
    for (const spec of INPUTS.filter((i) => i.group === g)) {
      const id = `in-${spec.key}`;
      const range = el('input', { type: 'range', id, min: String(spec.min), max: String(spec.max), step: String(spec.step) });
      const out = el('output', { for: id });
      const tip = `${spec.note ? spec.note + ' ' : ''}Source: ${sourceText(spec.sources)}.`;
      const row = el('div', { class: 'slider' },
        el('label', { for: id }, spec.label), out, chip(spec.grade), range,
        ...(spec.grade === 'approx' && spec.note ? [el('p', { class: 'note' }, spec.note)] : []));
      row.title = tip;
      range.addEventListener('input', () => {
        const v = Number(range.value);
        set({ [spec.key]: v } as Partial<CycleInputs>);
      });
      sliders.set(spec.key, { range, out, row });
      d.append(row);
    }
    root.append(d);
  }
  return {
    el: root,
    sync(st, r) {
      s = st;
      presets.set(st.preset);
      presetNote.textContent = st.preset === 'custom' ? 'Your own engine. Every run is a fresh design point.' : PRESETS.find((p) => p.id === st.preset)!.note;
      ab.set(st.inputs.afterburner ? 'on' : 'off');
      fanMode.set(st.inputs.fanMode);
      nozzle.set(st.inputs.nozzle);
      gas.set(st.gas);
      const noFan = st.inputs.fanStages === 0;
      for (const spec of INPUTS) {
        const w = sliders.get(spec.key)!;
        let v = st.inputs[spec.key];
        // A matched fan shows the ratio the solver found.
        if (spec.key === 'fanPR' && st.inputs.fanMode === 'match' && !noFan) v = r.fanPR;
        if (document.activeElement !== w.range) w.range.value = String(v);
        const shown = spec.show ? spec.show(v) : v;
        w.out.textContent = `${fmt(shown, spec.show ? spec.step * (spec.show(1) - spec.show(0) || 1) : spec.step)}${spec.unit ? ' ' + spec.unit : ''}`;
        const off = noFan && (spec.key === 'bpr' || spec.key === 'fanPR' || spec.key === 'eFan' || spec.key === 'piBypass');
        const matched = spec.key === 'fanPR' && st.inputs.fanMode === 'match';
        w.range.disabled = off || matched;
        w.row.classList.toggle('off', off);
      }
      fanMode.fs.disabled = noFan;
    },
  };
}

// ---------------------------------------------------------------- results

/** The default engine against the published thrusts, worked out once. */
function calibration(): HTMLElement {
  const dry = runCycle(F135()), wet = runCycle({ ...F135(), afterburner: true });
  return el('div', { class: 'calib' },
    el('h3', {}, 'How close the F135 defaults come'),
    el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, ''), el('th', {}, 'Model'), el('th', {}, 'Published'), el('th', {}, 'Off by'))),
      el('tbody', {},
        el('tr', {}, el('th', {}, 'Afterburner'), el('td', {}, `${lbf(wet.thrust)} lbf`), el('td', {}, `${lbf(TARGETS.wet.value)} lbf `, chip(TARGETS.wet.grade)), el('td', {}, pct(wet.thrust, TARGETS.wet.value))),
        el('tr', {}, el('th', {}, 'Military'), el('td', {}, `${lbf(dry.thrust)} lbf`), el('td', {}, `${lbf(TARGETS.dry.value)} lbf `, chip(TARGETS.dry.grade)), el('td', {}, pct(dry.thrust, TARGETS.dry.value))))),
    el('p', {}, `Air flow is fitted so full afterburner gives the published figure; the official figure is only “more than 40,000 lbf”. Standing still at sea level, the inlet air is colder than the throttle ratio of ${dry.inputs.throttleRatio.toFixed(2)} allows for, so the turbine runs at ${Math.round(dry.st['4'].Tt).toLocaleString('en-US')} K, short of its ${dry.inputs.tit.toLocaleString('en-US')} K maximum. The afterburner temperature, ${wet.inputs.abTemp.toLocaleString('en-US')} K, is then fitted so military power lands on its published figure too, below the ${(Math.round(stoichAbTemp(F135()) / 10) * 10).toLocaleString('en-US')} K at which the oxygen runs out. Bleed air and accessory power are left out.`))
}

/** The F135 in powered lift against the published lift system figures, worked out once. */
function hoverCalibration(): HTMLElement {
  const h = hover(), c = (id: string) => claim(id).grade as Grade;
  const row = (label: string, model: number, pub: number, grade: Grade, modelled = true) =>
    el('tr', {}, el('th', {}, label), el('td', {}, modelled ? `${lbf(model)} lbf` : '(published)'), el('td', {}, `${lbf(pub)} lbf `, chip(grade)), el('td', {}, modelled ? pct(model, pub) : '—'));
  return el('div', { class: 'calib' },
    el('h3', {}, 'Powered lift (hover)'),
    el('table', {},
      el('thead', {}, el('tr', {}, el('th', {}, ''), el('th', {}, 'Model'), el('th', {}, 'Published'), el('th', {}, 'Off by'))),
      el('tbody', {},
        row('Swivel nozzle', h.nozzle, si('nozzleLift'), c('nozzleLift')),
        row('Roll post, each', h.rollEach, si('rollPost'), c('rollPost'), false),
        row('Lift fan', h.liftFan, si('fanThrust'), c('fanThrust'), false),
        row('All together', h.total, si('liftTotal'), c('liftTotal')))),
    el('p', {}, `The same engine dry, standing still at sea level, with the powered-lift bypass ratio of ${h.cycle.inputs.bpr} and pressure ratio of ${h.cycle.inputs.opr}. The LP turbine now drives the fan and the lift fan's ${Math.round(si('shaftPower') / UNITS.HP).toLocaleString('en-US')} shp, so it takes more out of the core stream and the swivel nozzle gets less. ${Math.round(h.rollFrac * 100)} % of the bypass air goes out of the roll posts, the share that gives each post its published thrust. The fan and turbines are the same hardware as in normal flight, which sets the turbine temperature at ${Math.round(h.cycle.st['4'].Tt).toLocaleString('en-US')} K. The published pressure ratio is a rounded figure: anywhere from ${HOVER.opr - HOVER.oprRound} to ${HOVER.opr + HOVER.oprRound} rounds to ${HOVER.opr}, and across that range the swivel nozzle gives ${lbf(h.band[0])} to ${lbf(h.band[1])} lbf. The mixer’s areas are not held fixed, so treat these as estimates. The lift fan's own thrust is the published figure: its aerodynamics are not modelled.`));
}

export interface ResultsPanel { el: HTMLElement; sync(r: CycleResult, s: LabState): void }

export function resultsPanel(): ResultsPanel {
  const head = el('div', { class: 'headline' });
  const warn = el('div', { class: 'warnings', 'aria-live': 'polite' });
  const chart = tsChart();
  const root = el('div', { class: 'results' }, head, warn,
    el('h3', {}, 'Temperature against entropy'), chart.el,
    el('p', { class: 'hint' }, 'Each dot is a station. Compression climbs a little to the right, burning runs up an isobar, expansion drops back. The area inside is the work the cycle gives.'),
    calibration(),
    hoverCalibration(),
    el('p', { class: 'hint design-point' }, 'Every run is a design point: change an input and you get a different engine designed for that condition, not this one throttled. Off-design component maps are not public and are not modelled.'));
  const fig = (label: string, value: string, unit = '', big = false) =>
    el('div', { class: big ? 'fig big' : 'fig' }, el('span', { class: 'label' }, label), el('span', { class: 'value' }, value, unit ? el('small', {}, ` ${unit}`) : ''));
  return {
    el: root,
    sync(r) {
      const sfc = r.sfc * SFC_TO_LB_LBF_H;
      head.replaceChildren(
        fig('Net thrust', kN(r.thrust), 'kN', true), fig('', lbf(r.thrust), 'lbf', true),
        fig('Fuel burn (SFC)', Number.isFinite(sfc) ? sfc.toFixed(3) : '—', 'lb/(lbf h)'),
        fig('Fuel flow', r.fuel.total.toFixed(2), 'kg/s'),
        fig('Air flow', r.airflow.toFixed(1), 'kg/s'),
        fig('Thrust per air flow', r.specificThrust.toFixed(0), 'N s/kg'),
        fig('Fan / compressor PR', `${r.fanPR.toFixed(2)} / ${r.hpcPR.toFixed(2)}`),
        fig('Exhaust speed', (r.st['9'].V ?? 0).toFixed(0), 'm/s'),
        r.etaPropulsive > 0
          ? fig('Thermal / propulsive / overall', `${(r.etaThermal * 100).toFixed(0)} / ${(r.etaPropulsive * 100).toFixed(0)} / ${(r.etaOverall * 100).toFixed(0)}`, '%')
          : fig('Thermal efficiency', `${(r.etaThermal * 100).toFixed(0)}`, '% (standing still, no propulsive work)'));
      warn.replaceChildren(...(r.warnings.length
        ? [el('p', { class: r.ok ? 'warn' : 'warn bad' }, el('strong', {}, r.ok ? 'Works, with warnings' : 'This engine does not work')), el('ul', {}, ...r.warnings.map((w) => el('li', {}, w.text)))]
        : [el('p', { class: 'warn ok' }, 'Works: every component within its limits.')]));
      chart.draw(r);
    },
  };
}

// ---------------------------------------------------------------- T-s diagram

const CORE: StationId[] = ['0', '2', '21', '3', '4', '44', '45', '5', '6', '7', '9'];
const BYPASS: StationId[] = ['2', '13', '16', '6'];

function tsChart() {
  const canvas = el('canvas', { class: 'ts', role: 'img', 'aria-label': 'Temperature-entropy diagram of the cycle' });
  const wrap = el('div', { class: 'ts-wrap' }, canvas);
  const air = variableGas();
  let last: CycleResult | null = null;
  const draw = (r: CycleResult) => {
    last = r;
    const w = wrap.clientWidth || 340, h = Math.round(w * 0.68), dpr = Math.min(2, devicePixelRatio);
    canvas.width = w * dpr; canvas.height = h * dpr; canvas.style.height = `${h}px`;
    const c = canvas.getContext('2d')!;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const ink = cssColor('--ink'), ink2 = cssColor('--ink-2'), rule = cssColor('--rule');
    const font = getComputedStyle(document.documentElement).fontFamily;
    c.clearRect(0, 0, w, h);
    const pts = (ids: StationId[]) => ids.map((id) => r.st[id]).filter((s) => s && (r.inputs.bpr > 0 || !['13', '16'].includes(s.id)));
    const all = pts(CORE).concat(r.inputs.bpr > 0 ? pts(BYPASS) : []);
    const sMin = Math.min(...all.map((s) => s.s)), sMax = Math.max(...all.map((s) => s.s));
    const TMax = Math.max(...all.map((s) => s.Tt));
    const pad = { l: 44, r: 12, t: 10, b: 30 };
    const s0 = sMin - 0.06 * (sMax - sMin || 1), s1 = sMax + 0.06 * (sMax - sMin || 1);
    const T0 = 0, T1 = Math.ceil((TMax * 1.06) / 250) * 250;
    const X = (s: number) => pad.l + ((s - s0) / (s1 - s0)) * (w - pad.l - pad.r);
    const Y = (T: number) => h - pad.b - ((T - T0) / (T1 - T0)) * (h - pad.t - pad.b);
    c.font = `11px ${font}`;
    c.lineWidth = 1;
    // Axes and grid.
    c.strokeStyle = rule; c.fillStyle = ink2;
    for (let T = 0; T <= T1; T += T1 > 1500 ? 500 : 250) {
      c.beginPath(); c.moveTo(pad.l, Y(T)); c.lineTo(w - pad.r, Y(T)); c.stroke();
      c.textAlign = 'right'; c.fillText(String(T), pad.l - 5, Y(T) + 4);
    }
    c.textAlign = 'left';
    c.fillText('K', 4, pad.t + 8);
    c.textAlign = 'center';
    c.fillText('entropy, kJ/(kg K), from the free stream', (pad.l + w - pad.r) / 2, h - 8);
    // Isobars through the free stream and the compressor exit: s = φ(T) − R ln p − s₀.
    const st0 = r.st['0'];
    const R = air.R(0);
    const sRef = air.phi(st0.Tt, 0) - R * Math.log(st0.pt) - st0.s;
    c.setLineDash([3, 4]);
    c.strokeStyle = ink2;
    for (const [p, label] of [[r.ambient.p, 'ambient'], [r.st['3'].pt, 'compressor exit']] as const) {
      c.beginPath();
      let first = true;
      for (let T = 200; T <= T1; T += 20) {
        const s = air.phi(T, 0) - R * Math.log(p) - sRef;
        const x = X(s), y = Y(T);
        if (x < pad.l || x > w - pad.r) { first = true; continue; }
        if (first) c.moveTo(x, y); else c.lineTo(x, y);
        first = false;
      }
      c.stroke();
      const T = T1 * 0.93, s = air.phi(T, 0) - R * Math.log(p) - sRef;
      if (X(s) > pad.l && X(s) < w - pad.r - 30) { c.textAlign = 'left'; c.fillStyle = ink2; c.fillText(`${(p / 1000).toFixed(0)} kPa ${label}`, X(s) + 4, Y(T)); }
    }
    c.setLineDash([]);
    // Paths.
    const path = (list: typeof all, dash: number[], width: number) => {
      c.setLineDash(dash);
      c.lineWidth = width;
      for (let i = 1; i < list.length; i++) {
        const a = list[i - 1], b = list[i];
        const g = c.createLinearGradient(X(a.s), Y(a.Tt), X(b.s), Y(b.Tt));
        g.addColorStop(0, `#${heat(a.Tt).getHexString()}`); g.addColorStop(1, `#${heat(b.Tt).getHexString()}`);
        c.strokeStyle = g;
        c.beginPath(); c.moveTo(X(a.s), Y(a.Tt)); c.lineTo(X(b.s), Y(b.Tt)); c.stroke();
      }
      c.setLineDash([]);
    };
    if (r.inputs.bpr > 0) path(pts(BYPASS), [5, 3], 2);
    path(pts(CORE), [], 2.5);
    c.textAlign = 'left';
    for (const s of all) {
      c.fillStyle = ink;
      c.beginPath(); c.arc(X(s.s), Y(s.Tt), 2.6, 0, Math.PI * 2); c.fill();
      c.fillText(s.id, X(s.s) + 5, Y(s.Tt) - 4);
    }
    const ticks = 4;
    c.textAlign = 'center'; c.fillStyle = ink2;
    for (let i = 0; i <= ticks; i++) {
      const s = s0 + ((s1 - s0) * i) / ticks;
      c.fillText((s / 1000).toFixed(2), X(s), h - pad.b + 14);
    }
  };
  new ResizeObserver(() => last && draw(last)).observe(wrap);
  onTheme(() => last && draw(last));
  return { el: wrap, draw };
}

// ---------------------------------------------------------------- stations

export function stationTable(): { el: HTMLElement; sync(r: CycleResult): void } {
  const body = el('tbody');
  const root = el('div', { class: 'stations' },
    el('p', { class: 'hint' }, 'Stations are numbered the standard way (SAE AS755): 2 fan face, 13 fan exit in the bypass, 21 core inlet, 3 compressor exit, 4 turbine inlet, 45 after the HP turbine and its cooling air, 5 LP turbine exit, 6 mixer, 7 afterburner exit, 8 throat, 9 nozzle exit.'),
    el('div', { class: 'table-wrap' }, el('table', {},
      el('thead', {}, el('tr', {}, ...['', 'Station', 'Tt K', 'pt kPa', 'kg/s', 'Mach'].map((t) => el('th', {}, t)))), body)));
  return {
    el: root,
    sync(r) {
      body.replaceChildren(...r.stations.filter((s) => r.inputs.bpr > 0 || !['13', '16'].includes(s.id)).map((s) =>
        el('tr', {}, el('td', { class: 'sw' }, el('span', { style: `background:#${heat(s.Tt).getHexString()}` })),
          el('th', {}, el('b', {}, s.id), ' ', s.name), el('td', {}, s.Tt.toFixed(0)), el('td', {}, (s.pt / 1000).toFixed(s.pt < 1e6 ? 1 : 0)),
          el('td', {}, s.m.toFixed(1)), el('td', {}, s.M !== undefined ? s.M.toFixed(2) : '—'))));
    },
  };
}

// ---------------------------------------------------------------- part card

export function partCard(l: Layout, id: string, label: string, onNote: () => void, notes: number): HTMLElement {
  const row = l.rows.find((r) => r.id === id);
  const duct = l.ducts.find((d) => d.id === id);
  const dl = el('dl', {});
  const add = (k: string, v: string) => dl.append(el('dt', {}, k), el('dd', {}, v));
  if (row) {
    add('Total temperature', `${row.Tt.toFixed(0)} K (${(row.Tt - 273.15).toFixed(0)} °C)`);
    add('Total pressure', `${(row.pt / 1000).toFixed(0)} kPa`);
    add(row.kind === 'hpt' || row.kind === 'lpt' ? 'Stage expansion ratio' : 'Stage pressure ratio', row.pr.toFixed(2));
    add('Blade span × chord', `${((row.tip - row.hub) * 1000).toFixed(0)} × ${(row.chord * 1000).toFixed(0)} mm`);
    add('Tip radius', `${(row.tip * 1000).toFixed(0)} mm`);
    add('Blades drawn', String(row.blades));
    add('Spool', row.spool === 'lp' ? 'Low pressure (fan and LP turbine)' : 'High pressure (compressor and HP turbine)');
  } else if (duct) {
    add('Temperature in → out', `${duct.Tt0.toFixed(0)} → ${duct.Tt1.toFixed(0)} K`);
    add('Length', `${((duct.x1 - duct.x0) * 1000).toFixed(0)} mm`);
  }
  const btn = el('button', { type: 'button', class: 'btn btn-primary' }, notes ? `Notes on this part (${notes}) · add one` : 'Write a note on this part');
  btn.addEventListener('click', onNote);
  return el('div', { class: 'part-card' }, el('h3', {}, label), dl,
    el('p', { class: 'hint' }, 'Sizes come from the flow each row carries at a typical axial Mach number. Blade counts and chords are drawn by rule, not F135 figures, which are not public.'), btn);
}
