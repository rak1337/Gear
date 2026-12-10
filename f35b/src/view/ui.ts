// The spec sheet and the control dock. The sheet lists every claim from src/spec with its grade and
// sources; the dock drives the view state. Neither writes to the model directly: the dock calls back
// into main, which owns the state.

import { CLAIMS, claim, type Claim } from '../spec/f35b';
import { SOURCES, sourceById, type Grade } from '../spec/sources';
import { KEY, css, type KeyId } from './maps';
import type { LandingPhase } from '../model/landing';
import type { Step } from '../model/build';
import { VARIANTS, FIGURES, DIFFERENCES, ROLE, figId, type Figure } from '../spec/variants';
import { SHIP, type Manoeuvre, type Ship } from '../spec/sea';
import type { SeaPhase } from '../model/sea';
import { FLEET_READINESS, UPKEEP_IDS, type EngineStep, type Task } from '../spec/upkeep';

export type Mode = 'wing' | 'hover';
export type Power = 'idle' | 'military' | 'afterburner';
export type View = 'outside' | 'engine' | 'cockpit' | 'sensors' | 'fuel' | 'materials' | 'build' | 'variants' | 'sea' | 'upkeep' | 'teardown';
export type Fold = 'spread' | 'folded';
export type Bays = 'closed' | 'open';
export type Air = 'dry' | 'humid';
export interface Controls { mode: Mode; power: Power; view: View; bays: Bays; air: Air; step: Step; fold: Fold; ship: Ship; man: Manoeuvre; task: Task; out: EngineStep }

const GRADE_NAME: Record<Grade, string> = { official: 'Official', analyst: 'Analyst', approx: 'Approx.' };
const GROUPS: [Claim['group'], string][] = [
  ['airframe', 'Airframe'], ['cockpit', 'Cockpit'], ['weapons', 'Weapons'], ['engine', 'Engine'], ['lift', 'Lift system'],
  ['flight', 'Flight'], ['materials', 'Materials'], ['build', 'How it is built'], ['variants', 'Three variants'], ['sea', 'At sea'], ['upkeep', 'Keeping it flying'], ['paint', 'Paint'], ['systems', 'Systems'],
];

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...kids: (Node | string)[]) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  e.append(...kids);
  return e;
};

const chip = (g: Grade) => el('span', { class: `chip chip-${g}` }, GRADE_NAME[g]);

function row(c: Claim): HTMLElement {
  const body = el('div', { class: 'claim-body' });
  if (c.note) body.append(el('p', {}, c.note));
  const refs = el('p', { class: 'refs' }, 'Source: ');
  c.sources.forEach((id, i) => {
    const s = sourceById(id);
    if (i) refs.append(', ');
    refs.append(s.url ? el('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.title) : s.title);
  });
  body.append(refs);
  return el('details', { class: 'claim', id: `claim-${c.id}` },
    el('summary', {}, el('span', { class: 'label' }, c.label), el('span', { class: 'value' }, c.shown), chip(c.grade)),
    body);
}

function sheet(): HTMLElement {
  const aside = el('aside', { class: 'sheet', id: 'sheet', 'aria-label': 'Specification and sources' });
  aside.append(el('header', {},
    el('h1', {}, 'F-35B Lightning II'),
    el('p', { class: 'lede' }, 'The short take-off and vertical landing variant, built from the public record. Every figure says where it comes from and how far to trust it.'),
    el('ul', { class: 'legend' },
      el('li', {}, chip('official'), ' from the maker or a government'),
      el('li', {}, chip('analyst'), ' from analysts and the trade press'),
      el('li', {}, chip('approx'), ' fitted by this model to figures and photographs')),
  ));
  for (const [g, title] of GROUPS) {
    const list = CLAIMS.filter((c) => c.group === g);
    if (list.length) aside.append(el('section', {}, el('h2', {}, title), ...list.map(row)));
  }
  aside.append(el('section', { class: 'not-public' }, el('h2', {}, 'Not shown, because it is not public'),
    el('p', {}, 'The stealth coating’s make-up, radar and electronic-warfare internals, engine internals beyond the published layout, flight-control laws and signature data. Blade counts, stage spacing and spool speeds in the engine view are drawn for illustration. No leaked restricted documents are used.')));
  const ol = el('ol', { class: 'sources' });
  for (const s of SOURCES) {
    ol.append(el('li', {}, s.url ? el('a', { href: s.url, target: '_blank', rel: 'noopener' }, s.title) : s.title,
      el('span', { class: 'pub' }, `. ${s.publisher}`), ' ', chip(s.grade)));
  }
  aside.append(el('section', {}, el('h2', {}, 'Sources'), ol));
  return aside;
}

function segmented<T extends string>(name: string, legend: string, options: [T, string][], value: T, onChange: (v: T) => void) {
  const fs = el('fieldset', { class: 'seg' }, el('legend', {}, legend));
  const inputs = new Map<T, HTMLInputElement>();
  for (const [v, text] of options) {
    const input = el('input', { type: 'radio', name, value: v });
    input.checked = v === value;
    input.addEventListener('change', () => input.checked && onChange(v));
    inputs.set(v, input);
    fs.append(el('label', {}, input, el('span', {}, text)));
  }
  return { fs, inputs };
}

const MAKER_KEY: KeyId[] = ['lockheed', 'northrop', 'marietta', 'bae', 'shared'];
const BUILD: Record<Step, { lead: string; ids: string[]; key?: KeyId[] }> = {
  parts: { lead: 'The parts arrive in Fort Worth: four fuselage sections and the wings, the engine from Pratt & Whitney and the lift system from Rolls-Royce.', ids: ['workshare', 'buildPaths'], key: MAKER_KEY },
  wings: { lead: 'Wing line: the wings join the centre wing, which carries their attach points and the engine mounts.', ids: ['buildWings', 'buildCentreWing', 'wingLine'], key: MAKER_KEY },
  mate: { lead: 'Mate: four sections, laser-aligned and joined at three joints, three times over.', ids: ['emas', 'mateStations', 'splices'], key: MAKER_KEY },
  final: { lead: 'Final assembly: the tails, the engine and the lift system go in, with the systems, station by station.', ids: ['finalAssembly', 'buildEngine', 'buildLift'], key: MAKER_KEY },
  done: { lead: 'Coatings, ground runs and acceptance flights, then delivery. Two smaller final assembly lines work in Italy and Japan.', ids: ['flightLine', 'faco', 'workshare'] },
};

const LANDING_LEAD: Record<LandingPhase, string> = {
  converting: 'Converting: the doors open, the lift fan clutches in and the swivel nozzle swings down.',
  decelerating: 'Slowing to a hover over the pad, nose a little up.',
  hover: 'Hover over the pad, on the fan, the swivel nozzle and two roll posts.',
  descending: 'Sinking onto the pad. The hot nozzle exhaust shimmers; the fan’s cold column does not.',
  down: 'Down. The engine spools back to idle.',
};

const SEA_LEAD: Record<SeaPhase, string> = {
  roll: 'Rolling down the deck at full power, doors open and the lift fan running.',
  ramp: 'Up the ramp: it throws the jet upward as it leaves the deck.',
  airborne: 'Off the deck and still accelerating to flying speed. The nozzle swings back as the doors close.',
  away: 'Wing-borne and climbing away.',
  approach: 'Slowing from astern, alongside the ship to port, while converting.',
  alongside: 'Hovering alongside, level with the spot.',
  across: 'Moving sideways over the deck to the spot.',
  hover: 'Over the spot. A short hover before the descent.',
  descending: 'Sinking onto the spot.',
  down: 'Down on the spot. The engine spools back to idle.',
  slope: 'Down the glideslope, faster than the ship, wing and lift fan sharing the weight.',
  rolling: 'Touched down, braking along the deck.',
  stopped: 'Stopped, well short of the ramp.',
};
const SEA_IDS: Record<Ship, Record<Manoeuvre, string[]>> = {
  qe: {
    sto: ['qeRampAngle', 'qeRampHeight', 'qeRampLength', 'skiJump', 'stoProfile'],
    vl: ['qeDeckLength', 'qeDeckWidth', 'vlDeckProcedure', 'vlDeckProfile'],
    srvl: ['srvlFirst', 'srvlTouchdown', 'srvlStop', 'srvlProfile'],
  },
  lha: {
    sto: ['lhaLength', 'lhaBeam', 'skiJump', 'stoProfile'],
    vl: ['lhaLength', 'lhaSpots', 'vlDeckProcedure', 'vlDeckProfile'],
    srvl: ['srvlWhere'],
  },
};
function seaLead(c: Controls): string {
  const name = SHIP[c.ship].name;
  if (c.man === 'sto') return c.ship === 'qe' ? `${name}: a short take-off up the 6 m ski-jump at the bow.` : `${name}: a short take-off off the flat bow, no ramp.`;
  if (c.man === 'vl') return `${name}: a vertical landing on ${SHIP[c.ship].spot.name}.`;
  return `${name}: a rolling vertical landing, on the wing and the lift fan together.`;
}

const UPKEEP_LEAD: { panels: string; data: string; engine: Record<EngineStep, string> } = {
  panels: 'What the ground crew opens: the canopy, the weapons bays, the lift fan doors and the access panels. The real panel map is not public.',
  engine: {
    in: 'The F135 in place, in its three modules. The lift fan, its shaft and the swivel nozzle belong to the LiftSystem and stay in the jet.',
    trailer: 'Out, on its trailer. Which way it leaves the jet is in the technical data, which is not public, so no route is drawn.',
    modules: 'Split into its modules. The power module, the core, goes to a depot for overhaul.',
  },
  data: 'What the logistics system tracks, and how many jets are ready to fly.',
};

/** What the readout says for each state: claim ids, so the numbers come from the spec. */
function readoutClaims(c: Controls, landing: LandingPhase | null, sea: SeaPhase | null = null): { lead: string; ids: string[]; key?: KeyId[] } {
  if (c.view === 'upkeep') {
    if (c.task === 'engine') return { lead: UPKEEP_LEAD.engine[c.out], ids: UPKEEP_IDS.engine[c.out], key: ['fanModule', 'powerModule', 'augmentor'] };
    if (c.task === 'panels') return { lead: UPKEEP_LEAD.panels, ids: UPKEEP_IDS.panels, key: ['access'] };
    return { lead: UPKEEP_LEAD.data, ids: UPKEEP_IDS.data };
  }
  if (c.view === 'sea') return { lead: sea ? SEA_LEAD[sea] : seaLead(c), ids: [...(sea ? [] : ['shipShapes']), ...SEA_IDS[c.ship][c.man]] };
  if (landing) return { lead: LANDING_LEAD[landing], ids: ['landingProfile', 'liftTotal', 'bayDoors', c.air === 'humid' ? 'hoverVapour' : 'heatShimmer'] };
  if (c.view === 'teardown') return { lead: 'Take apart: pick a part and break it, then break its parts, down to single blades and radar modules.', ids: ['stages', 'radarModules'] };
  if (c.view === 'materials') return { lead: 'Materials, as far as they are published: composite skins over machined metal frames.', ids: ['composites', 'resin', 'bulkheads', 'coating'], key: ['composite', 'metal', 'acrylic', 'unknown'] };
  if (c.view === 'build') return BUILD[c.step];
  if (c.view === 'variants') return { lead: c.fold === 'folded' ? 'The F-35C with its outer wings folded, as on a carrier deck. The A and B wings do not fold.' : 'The F-35A, B and C, noses level. Same fuselage shape, cockpit and sensors; different wings, tails, fuel and gear.', ids: [] };
  if (c.view === 'cockpit') return { lead: 'Cockpit, canopy open. One display, no head-up display: the helmet does that job.', ids: ['display', 'seat', 'inceptors'] };
  if (c.view === 'fuel') return { lead: 'Fuel, seen through the skin: a saddle over the engine, tanks either side of it and one in each wing. The layout is fitted; the amount is published.', ids: ['fuel', 'fuelTanks', 'fuelHeatSink', 'obiggs'] };
  if (c.view === 'sensors') return { lead: 'Sensors, seen through the skin: the radar array behind the radome, the targeting window under the nose and the six infrared camera windows.', ids: ['radarModules', 'radarArray', 'das', 'dasLayout'] };
  if (c.bays === 'open') return { lead: 'Weapons bays open. Each holds one AIM-120 inboard and one 1,000 lb GBU-32 outboard.', ids: ['internalLoad', 'aim120', 'gbu32', 'bayLength'] };
  if (c.mode === 'hover' && c.air === 'humid') return { lead: 'Hover in humid air. Cloud forms where the lift fan and the auxiliary inlet draw air in, and streams into them.', ids: ['hoverVapour', 'fanThrust', 'auxInlet', 'liftTotal'] };
  if (c.mode === 'hover') return { lead: 'Hover. Lift comes from the fan, the swivel nozzle and two roll posts.', ids: ['fanThrust', 'nozzleLift', 'rollPost', 'liftTotal'] };
  if (c.power === 'afterburner') return { lead: 'Full afterburner. The petals open and the plume shows shock diamonds.', ids: ['thrust', 'speed', 'gLimit', 'envelope'] };
  if (c.power === 'military') return { lead: 'Military power, no afterburner. Dry thrust is not in the official sources used here.', ids: ['bypass', 'radius', 'range'] };
  return { lead: 'Idle. Part-power figures are not published.', ids: ['engine'] };
}

const FIGURE_NAME: Record<Figure, string> = {
  length: 'Length', span: 'Span', height: 'Height', wingArea: 'Wing area', tailSpan: 'Tail span',
  emptyMass: 'Empty weight', fuel: 'Internal fuel', payload: 'Weapons', gLimit: 'Max g', range: 'Range',
};
/** The comparison: each figure as published for the three, short form (the claim's first value),
 *  each linking to its claim; then what only some of them have. */
function variantTable(open: (id: string) => void): HTMLElement[] {
  const link = (id: string, text: string) => {
    const a = el('a', { href: `#claim-${id}` }, text);
    a.addEventListener('click', (e) => { e.preventDefault(); open(id); });
    return a;
  };
  const short = (id: string) => claim(id).shown.replace(/^more than /, '>').replace(/ \(.*$/, '').replace(/, .*$/, '');
  const head = el('tr', {}, el('th', { scope: 'col' }, el('span', { class: 'sr' }, 'Figure')),
    ...VARIANTS.map((v) => el('th', { scope: 'col', title: ROLE[v] }, el('span', { class: 'f35' }, 'F-35'), v)));
  const rows = FIGURES.map((f) => el('tr', {}, el('th', { scope: 'row' }, FIGURE_NAME[f]),
    ...VARIANTS.map((v) => el('td', {}, link(figId(v, f), short(figId(v, f)))))));
  const diffs = DIFFERENCES.map((d) => el('tr', { class: 'diff' }, el('th', { scope: 'row' }, link(d.claims[0], d.label)),
    ...VARIANTS.map((v) => el('td', { 'aria-label': d.has[v] ? 'yes' : 'no' }, d.has[v] ? '●' : '–'))));
  const table = el('table', { class: 'variants' },
    el('caption', { class: 'sr' }, 'Published figures for the F-35A, B and C, and what only some of them have'),
    el('thead', {}, head), el('tbody', {}, ...rows), el('tbody', { class: 'only' }, ...diffs));
  const note = el('p', { class: 'fig' }, link('shared', 'Shared: fuselage shape, cockpit, seat, sensors, F135 core'), chip(claim('shared').grade));
  const fit = el('p', { class: 'fig' }, link('variantFit', 'A and C drawn from the B’s fit'), chip(claim('variantFit').grade));
  return [el('div', { class: 'variants-wrap' }, table), note, fit];
}

/** Fleet readiness as bars: mission capable and full mission capable, for each year the GAO gives
 *  and the 2030 goal (claim readiness). */
function readinessChart(open: (id: string) => void): HTMLElement[] {
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const bar = (v: number, kind: string) => el('span', { class: `bar ${kind}`, style: `--v:${v}` }, el('span', { class: 'sr' }, kind === 'mc' ? 'mission capable ' : 'full mission capable '), pct(v));
  const rows = FLEET_READINESS.map((r) => el('li', {}, el('span', { class: 'yr' }, r.label), el('span', { class: 'bars' }, bar(r.mc, 'mc'), bar(r.fmc, 'fmc'))));
  const a = el('a', { href: '#claim-readiness' }, 'Fleet readiness');
  a.addEventListener('click', (e) => { e.preventDefault(); open('readiness'); });
  return [el('figure', { class: 'readiness' },
    el('figcaption', {}, a, ' ', el('span', { class: 'legend-mc' }, 'mission capable'), ' · ', el('span', { class: 'legend-fmc' }, 'full mission capable'), ' ', chip(claim('readiness').grade)),
    el('ul', {}, ...rows))];
}

export interface Ui {
  set(c: Partial<Controls>): void;
  /** Called while a conversion runs, so the afterburner stays unavailable until it is done. */
  setConverting(on: boolean): void;
  /** The phase of a running vertical landing, or null when none runs. Locks the other controls. */
  setLanding(phase: LandingPhase | null): void;
  /** Whether the build is playing, for the play button. */
  setPlaying(on: boolean): void;
  /** The phase of a running manoeuvre at sea, null before it starts; `done` once it has ended. */
  setSea(phase: SeaPhase | null, done: boolean): void;
}

export function buildUi(initial: Controls, onChange: (c: Controls) => void, onLand: () => void, onPlay: () => void, onFly: () => void): Ui {
  const state = { ...initial };
  const sh = sheet();
  const readout = el('div', { class: 'readout', 'aria-live': 'polite' });
  const mode = segmented<Mode>('mode', 'Flight mode', [['wing', 'Wing-borne'], ['hover', 'Hover']], state.mode, (v) => apply({ mode: v }));
  const power = segmented<Power>('power', 'Engine', [['idle', 'Idle'], ['military', 'Military'], ['afterburner', 'Afterburner']], state.power, (v) => apply({ power: v }));
  const view = segmented<View>('view', 'View', [['outside', 'Outside'], ['cockpit', 'Cockpit'], ['engine', 'Engine'], ['sensors', 'Sensors'], ['fuel', 'Fuel'], ['materials', 'Materials'], ['build', 'Build'], ['variants', 'A, B, C'], ['sea', 'At sea'], ['upkeep', 'Upkeep'], ['teardown', 'Take apart']], state.view, (v) => apply({ view: v }));
  const bays = segmented<Bays>('bays', 'Weapons bays', [['closed', 'Closed'], ['open', 'Open']], state.bays, (v) => apply({ bays: v }));
  const air = segmented<Air>('air', 'Air', [['dry', 'Dry'], ['humid', 'Humid']], state.air, (v) => apply({ air: v }));
  const fold = segmented<Fold>('fold', 'F-35C wings', [['spread', 'Spread'], ['folded', 'Folded']], state.fold, (v) => apply({ fold: v }));
  const step = segmented<Step>('step', 'Build step', [['parts', 'Parts'], ['wings', 'Wings'], ['mate', 'Mate'], ['final', 'Final'], ['done', 'Flight line']], state.step, (v) => apply({ step: v }));
  step.fs.classList.add('steps');
  const ship = segmented<Ship>('ship', 'Ship', [['qe', 'Queen Elizabeth'], ['lha', 'America']], state.ship, (v) => apply({ ship: v }));
  const man = segmented<Manoeuvre>('man', 'Manoeuvre', [['sto', 'Short take-off'], ['vl', 'Vertical landing'], ['srvl', 'Rolling landing']], state.man, (v) => apply({ man: v }));
  const task = segmented<Task>('task', 'Job', [['panels', 'Panels'], ['engine', 'Engine out'], ['data', 'Data']], state.task, (v) => apply({ task: v }));
  const out = segmented<EngineStep>('out', 'Engine', [['in', 'In the jet'], ['trailer', 'On the trailer'], ['modules', 'Modules']], state.out, (v) => apply({ out: v }));
  task.fs.classList.add('steps');
  out.fs.classList.add('steps');
  // On a phone the dock shows these after View, like the build steps.
  ship.fs.classList.add('steps');
  man.fs.classList.add('steps');
  const fly = el('button', { class: 'land play', type: 'button' }, 'Fly it');
  fly.addEventListener('click', onFly);
  man.fs.append(fly);
  let sea: SeaPhase | null = null, seaDone = false;
  const play = el('button', { class: 'land play', type: 'button' }, 'Play the build');
  play.addEventListener('click', onPlay);
  step.fs.append(play);
  let playing = false;
  const toggle = el('button', { class: 'sheet-toggle', type: 'button', 'aria-controls': 'sheet', 'aria-expanded': 'false' }, 'Specs and sources');
  toggle.addEventListener('click', () => {
    const open = document.body.classList.toggle('sheet-open');
    toggle.setAttribute('aria-expanded', String(open));
  });
  const land = el('button', { class: 'land', type: 'button' }, 'Fly a vertical landing');
  land.addEventListener('click', onLand);
  // View is the main navigation, so it sits on its own strip at the top; the dock below keeps the
  // controls of the open view and the readout.
  view.fs.classList.add('views');
  const dock = el('div', { class: 'dock' }, mode.fs, power.fs, bays.fs, air.fs, step.fs, fold.fs, ship.fs, man.fs, task.fs, out.fs, land, readout, toggle);
  document.body.append(view.fs, sh, dock);

  function openClaim(id: string) {
    const d = document.getElementById(`claim-${id}`) as HTMLDetailsElement;
    document.body.classList.add('sheet-open');
    toggle.setAttribute('aria-expanded', 'true');
    d.open = true;
    d.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  let converting = false;
  let landing: LandingPhase | null = null;
  let shownView: View | null = null;
  function render() {
    for (const g of [mode, power, view, bays]) g.fs.disabled = landing !== null;
    land.textContent = landing && landing !== 'down' ? 'Skip to touchdown' : 'Fly a vertical landing';
    land.disabled = landing === 'down';
    for (const [k, i] of mode.inputs) i.checked = k === state.mode;
    for (const [k, i] of power.inputs) i.checked = k === state.power;
    for (const [k, i] of view.inputs) i.checked = k === state.view;
    // On a phone the view strip scrolls; keep the open view's button in sight.
    if (state.view !== shownView) {
      shownView = state.view;
      view.inputs.get(state.view)?.parentElement?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    for (const [k, i] of bays.inputs) i.checked = k === state.bays;
    for (const [k, i] of air.inputs) i.checked = k === state.air;
    for (const [k, i] of step.inputs) i.checked = k === state.step;
    for (const [k, i] of fold.inputs) i.checked = k === state.fold;
    for (const [k, i] of ship.inputs) i.checked = k === state.ship;
    for (const [k, i] of man.inputs) i.checked = k === state.man;
    for (const [k, i] of task.inputs) i.checked = k === state.task;
    for (const [k, i] of out.inputs) i.checked = k === state.out;
    // The build view has its own controls: the jet is parked on the line, so flight ones go.
    // The variants line-up is parked too, with only the C's wing fold to work.
    // At sea the ship and the manoeuvre are the controls; the jet flies itself.
    // Upkeep: the jet is parked for the crew; the job and the engine step are the controls.
    const build = state.view === 'build', variants = state.view === 'variants', atSea = state.view === 'sea', upkeep = state.view === 'upkeep';
    for (const e of [mode.fs, power.fs, bays.fs, air.fs, land]) e.hidden = build || variants || atSea || upkeep;
    task.fs.hidden = !upkeep;
    out.fs.hidden = !upkeep || state.task !== 'engine';
    step.fs.hidden = !build;
    fold.fs.hidden = !variants;
    ship.fs.hidden = man.fs.hidden = !atSea;
    // Rolling landings are offered on Queen Elizabeth only (claim srvlWhere).
    const srvl = man.inputs.get('srvl')!;
    srvl.disabled = !SHIP[state.ship].manoeuvres.includes('srvl');
    srvl.parentElement!.title = srvl.disabled ? 'Not flown on America-class ships in the sources used here' : '';
    fly.textContent = sea && !seaDone ? 'Start again' : seaDone ? 'Fly it again' : state.man === 'sto' ? 'Fly the take-off' : 'Fly the landing';
    play.textContent = playing ? 'Pause' : state.step === 'done' ? 'Play it again' : 'Play the build';
    // The swivel nozzle runs dry in hover.
    const ab = power.inputs.get('afterburner')!;
    ab.disabled = state.mode === 'hover' || converting;
    ab.parentElement!.title = ab.disabled ? 'Not available in hover: the swivel nozzle runs dry' : '';
    const r = readoutClaims(state, landing, atSea ? sea : null);
    const key = r.key ? [el('ul', { class: 'key' }, ...r.key.map((k) =>
      el('li', {}, el('span', { class: 'swatch', style: `background:${css(k)}` }), KEY[k].label)))] : [];
    const table = variants ? variantTable(openClaim) : upkeep && state.task === 'data' ? readinessChart(openClaim) : [];
    readout.classList.toggle('compare', variants);
    readout.replaceChildren(el('p', { class: 'lead' }, r.lead), ...key, ...table, ...r.ids.map((id) => {
      const c = claim(id);
      const a = el('a', { href: `#claim-${id}` }, el('span', { class: 'label' }, c.label), el('span', { class: 'value' }, c.shown));
      a.addEventListener('click', (e) => { e.preventDefault(); openClaim(id); });
      return el('p', { class: 'fig' }, a, chip(c.grade));
    }));
  }
  function apply(p: Partial<Controls>) {
    Object.assign(state, p);
    if (state.mode === 'hover' && state.power === 'afterburner') state.power = 'military';
    if (!SHIP[state.ship].manoeuvres.includes(state.man)) state.man = 'vl';
    render();
    onChange({ ...state });
  }
  render();
  return {
    set: apply,
    setConverting(on) { if (on !== converting) { converting = on; render(); } },
    setLanding(phase) { if (phase !== landing) { landing = phase; render(); } },
    setPlaying(on) { if (on !== playing) { playing = on; render(); } },
    setSea(phase, done) { if (phase !== sea || done !== seaDone) { sea = phase; seaDone = done; render(); } },
  };
}
