// The parts tree for the take-apart view: the whole aircraft at the top, then assemblies, modules
// and stages, then every mesh, and for instanced rows (blades, vanes, radar modules) every single
// instance. The top levels are curated; below them the tree follows the model's own groups.
//
// A node owns scene objects ("handles"). Moving a node moves its handles; a node lower in the tree
// may own an object inside one of its ancestor's handles. Nothing here moves anything: see
// src/view/explode.ts.

import * as THREE from 'three';
import type { Airframe } from './airframe';
import type { Powerplant } from './engine';
import { STAGES, stageId } from './engine';

export interface PartNode {
  /** Path from the root, unique: 'jet/propulsion/f135/fan/fan1/rotor/7'. */
  id: string;
  label: string;
  /** One or two plain sentences: what it is and what it does. No figures: those live in src/spec. */
  about?: string;
  /** Claim ids from src/spec/f35b.ts that bear on this part. */
  claims?: string[];
  /** Scene objects this node owns. Empty for an instance node. */
  objects: THREE.Object3D[];
  /** For one instance of an instanced row. */
  instance?: { mesh: THREE.InstancedMesh; index: number };
  children: PartNode[];
  parent: PartNode | null;
}

interface Info { label: string; about?: string; claims?: string[]; each?: string }

/** Readable names for the model's object names, by the part before any '-side' suffix. `each`
 *  names one instance of an instanced row. */
const NAMES: Record<string, Info> = {
  fuselage: { label: 'Fuselage skin', about: 'The outer mould line of the body, from radome to tail, in one loft.', claims: ['length', 'height', 'composites'] },
  frames: { label: 'Fuselage frames', about: 'Ring frames just inside the skin at the panel seams. Which are titanium and which aluminium is not public.', claims: ['bulkheads', 'metal'] },
  frame: { label: 'Frame' },
  wing: { label: 'Wing', about: 'Trapezoidal wing with a swept leading edge and a forward-swept trailing edge.', claims: ['span', 'wingArea', 'leSweep', 'teSweep'] },
  stabilator: { label: 'Stabilator', about: 'All-moving horizontal tail: the whole surface pivots for pitch control.' },
  fin: { label: 'Vertical tail', about: 'Canted twin fins with rudders.', claims: ['tailCant'] },
  boom: { label: 'Tail boom', about: 'Fairing that carries the tail surfaces aft of the engine bay.' },
  inlet: { label: 'Inlet', about: 'Caret-free diverterless supersonic inlet: a bump on the body wall sheds the boundary layer.', claims: ['inlet', 'inletTrunk'] },
  inletCowl: { label: 'Inlet cowl', about: 'The outer skin of the inlet cheek, lofted with the trunk behind it.' },
  inletDuct: { label: 'Inlet duct', about: 'The S-duct that turns the air inward and up to the engine face, hiding the fan from radar.' },
  ductPlug: { label: 'Duct closure', about: 'A model-only plug that closes the end of the drawn duct.' },
  dsi: { label: 'DSI bump', about: 'The diverterless inlet bump.', claims: ['inlet'] },
  canopy: { label: 'Canopy', about: 'One-piece canopy, hinged at the front, opening forward.', claims: ['canopy', 'canopyOpen'] },
  canopyGlass: { label: 'Canopy transparency', claims: ['canopy'] },
  canopyFrame: { label: 'Canopy frame rail' },
  liftFanDoor: { label: 'Lift-fan door', about: 'The large door on the spine over the lift fan, hinged at its aft edge.', claims: ['liftTotal'] },
  auxDoor: { label: 'Auxiliary inlet door', about: 'Feeds extra air to the engine in hover.', claims: ['auxInlet'] },
  doorPanel: { label: 'Door panel' },
  doorSkin: { label: 'Outer skin' },
  doorLining: { label: 'Inner lining' },
  swivel: { label: 'Three-bearing swivel module', about: 'Three duct segments on three bearings: turning them against each other swings the nozzle from straight aft to straight down.', claims: ['swivel', 'swivelTime', 'nozzleLift'] },
  nozzleStub: { label: 'Fixed duct stub' },
  swivelFront: { label: 'Front swivel segment' },
  swivelMid: { label: 'Middle swivel segment' },
  swivelRear: { label: 'Rear swivel segment and nozzle' },
  swivelDuct: { label: 'Duct segment' },
  bearingRing: { label: 'Bearing ring' },
  petals: { label: 'Nozzle petals', about: 'The variable exit: the petals open for afterburner and close for dry power.', claims: ['nozzleB'] },
  cockpit: { label: 'Cockpit', about: 'Single seat, one panoramic display, side stick and throttle, no head-up display.', claims: ['cockpitLayout'] },
  coaming: { label: 'Coaming' },
  tub: { label: 'Cockpit tub' },
  console: { label: 'Side console' },
  sidestick: { label: 'Side stick', claims: ['inceptors'] },
  stickBase: { label: 'Stick base' },
  stickColumn: { label: 'Stick column' },
  stickGrip: { label: 'Stick grip' },
  throttle: { label: 'Throttle', claims: ['inceptors'] },
  throttleTrack: { label: 'Throttle track' },
  throttleLever: { label: 'Throttle lever' },
  throttleGrip: { label: 'Throttle grip' },
  panel: { label: 'Instrument panel', claims: ['display'] },
  panelBezel: { label: 'Panel bezel' },
  display: { label: 'Panoramic cockpit display', claims: ['display'] },
  lowerPanel: { label: 'Lower panel' },
  glareShield: { label: 'Glare shield' },
  pedal: { label: 'Rudder pedal' },
  seat: { label: 'Ejection seat', about: 'Martin-Baker US16E.', claims: ['seat', 'seatEnvelope', 'autoEject'] },
  seatBucket: { label: 'Seat bucket' },
  seatPan: { label: 'Seat pan cushion' },
  seatBack: { label: 'Seat back' },
  seatBeam: { label: 'Main beam' },
  seatBackPlate: { label: 'Back plate' },
  backCushion: { label: 'Back cushion' },
  headbox: { label: 'Headbox' },
  headrest: { label: 'Headrest pad' },
  ejectHandle: { label: 'Ejection handle' },
  handleSegment: { label: 'Handle stripe' },
  bay: { label: 'Bay cavity' },
  bayDoor: { label: 'Bay door', claims: ['bayDoors', 'bayDoorLayout'] },
  aim120: { label: 'AIM-120 AMRAAM', about: 'Medium-range air-to-air missile on the inboard station.', claims: ['aim120'] },
  gbu32: { label: 'GBU-32 JDAM', about: 'GPS-guided bomb on the outboard station.', claims: ['gbu32'] },
  storeBody: { label: 'Body' },
  midWings: { label: 'Mid-body wings' },
  tailFins: { label: 'Tail control fins' },
  strakes: { label: 'JDAM strakes' },
  tailKit: { label: 'JDAM tail kit' },
  fuzeBand: { label: 'Explosive marking band' },
  finBlade: { label: 'Fin' },
  sensors: { label: 'Sensors' },
  radar: { label: 'AN/APG-81 radar', about: 'Active electronically scanned array behind the radome.', claims: ['radar', 'radarModules', 'radarArray'] },
  radarFace: { label: 'Array face' },
  radarPlate: { label: 'Array plate' },
  radarBackplane: { label: 'Backplane and electronics bay' },
  radarModules: { label: 'Transmit/receive modules', each: 'T/R module', claims: ['radarModules'] },
  das: { label: 'Distributed aperture system', about: 'Six infrared cameras give a sphere of coverage round the jet.', claims: ['das', 'dasLayout'] },
  eots: { label: 'EOTS window', about: 'Electro-optical targeting system under the nose, behind a faceted window.', claims: ['eots'] },
  gear: { label: 'Landing gear' },
  noseWheel: { label: 'Nose wheel' },
  noseStrut: { label: 'Nose gear strut' },
  mainWheel: { label: 'Main wheel' },
  mainStrut: { label: 'Main gear strut' },
  mainGearDoor: { label: 'Main gear door' },
  tyre: { label: 'Tyre' },
  wheelHub: { label: 'Wheel hub' },
  outerCasing: { label: 'Outer (bypass) casing', claims: ['engMax'] },
  coreCasing: { label: 'Core casing', about: 'Splits the core flow from the bypass behind the fan and rejoins it at the mixer.' },
  abLiner: { label: 'Afterburner liner' },
  flameholder: { label: 'Flameholder ring' },
  combustor: { label: 'Annular combustor', about: 'Fuel burns in one ring-shaped chamber between the compressor and the turbine.', claims: ['stages'] },
  tailCone: { label: 'Tail cone' },
  spinner: { label: 'Spinner' },
  lpShaft: { label: 'Low-pressure shaft', about: 'Joins the LP turbine to the fan, and runs forward to drive the lift fan.' },
  hpShaft: { label: 'High-pressure shaft', about: 'Hollow shaft round the LP shaft, joining the HP turbine to the compressor.' },
  fanShroud: { label: 'Fan shroud' },
  liftRotor: { label: 'Lift-fan rotor' },
  liftBlades: { label: 'Lift-fan blades', each: 'Blade', claims: ['fanDia'] },
  liftDisc: { label: 'Rotor disc' },
  gearbox: { label: 'Bevel gearbox', about: 'Turns the horizontal drive through a right angle to the two rotors.' },
  vane: { label: 'Vane' },
  driveshaft: { label: 'Driveshaft and clutch', about: 'Takes power forward from the engine’s fan shaft; a clutch connects it for hover.', claims: ['shaftPower'] },
  shaftTube: { label: 'Driveshaft' },
  clutch: { label: 'Clutch' },
  rollDuct: { label: 'Roll-post duct', about: 'Pipes bypass air from the engine out to the wing.', claims: ['rollPost'] },
  rollNozzle: { label: 'Roll-post nozzle', about: 'Points down through the wing; differential thrust holds the jet level in roll.', claims: ['rollPost'] },
};

const SIDES: Record<string, string> = { stbd: 'starboard', port: 'port', in: 'inboard', out: 'outboard', upper: 'upper', lower: 'lower', inner: 'inner', outer: 'outer', front: 'front', mid: 'middle', rear: 'rear' };

/** Label for a named object, e.g. 'bayDoor-stbd-in' → 'Bay door (starboard, inboard)'. */
export function labelOf(name: string): Info {
  const [base, ...rest] = name.split('-');
  const info = NAMES[base] ?? NAMES[name];
  const qual = rest.map((r) => SIDES[r] ?? r).filter(Boolean);
  if (!info) return { label: name ? name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()) : 'Part' };
  return { ...info, label: qual.length ? `${info.label} (${qual.join(', ')})` : info.label };
}

/** Objects that are effects, not parts. */
const skip = (o: THREE.Object3D) => o.name === 'plume' || o instanceof THREE.LineSegments || o instanceof THREE.Points;
const hasMesh = (o: THREE.Object3D): boolean => !skip(o) && (o instanceof THREE.Mesh || o.children.some(hasMesh));

/** The children worth listing under an object, looking through unnamed single-child wrappers. */
function partsIn(o: THREE.Object3D): THREE.Object3D[] {
  if (o instanceof THREE.InstancedMesh) return [];
  return o.children.filter(hasMesh);
}

function node(parent: PartNode | null, key: string, info: Info, objects: THREE.Object3D[]): PartNode {
  const n: PartNode = { id: parent ? `${parent.id}/${key}` : key, label: info.label, about: info.about, claims: info.claims, objects, children: [], parent };
  parent?.children.push(n);
  return n;
}

/** Fills a node's children from the scene below its single handle, down to single instances. */
function expand(n: PartNode) {
  if (n.objects.length !== 1) return;
  const o = n.objects[0];
  if (o instanceof THREE.InstancedMesh) {
    const each = NAMES[o.name.split('-')[0]]?.each ?? (o.name.endsWith('stator') ? 'Vane' : 'Blade');
    for (let i = 0; i < o.count; i++) {
      const c = node(n, String(i), { label: `${each} ${i + 1} of ${o.count}` }, []);
      c.instance = { mesh: o, index: i };
    }
    return;
  }
  const kids = partsIn(o);
  // A wrapper holding one thing is that thing: list what is inside it instead.
  if (kids.length === 1 && !(kids[0] instanceof THREE.InstancedMesh) && partsIn(kids[0]).length) {
    n.objects = [kids[0]];
    return expand(n);
  }
  kids.forEach((k, i) => {
    const info = k.name ? labelOf(k.name) : { label: `${n.label} part ${i + 1}` };
    expand(node(n, k.name ? `${k.name}.${i}` : String(i), info, [k]));
  });
}

interface Def { key: string; info: Info; find?: string[]; children?: Def[] }
const def = (key: string, info: Info | string, find?: string[] | string, children?: Def[]): Def =>
  ({ key, info: typeof info === 'string' ? { label: info } : info, find: typeof find === 'string' ? [find] : find, children });
/** A part by its model name, labelled from NAMES. */
const named = (name: string): Def => def(name, labelOf(name), name);

const STAGE_LABEL: Record<string, string> = { fan: 'Fan stage', hpc: 'Compressor stage', hpt: 'HP turbine stage', lpt: 'LP turbine stage' };
function stages(kind: string): Def[] {
  return STAGES.flatMap((s, i) => {
    if (s.kind !== kind) return [];
    const id = stageId(i), n = id.slice(kind.length);
    const parts = [def('rotor', { label: 'Rotor blades', about: 'Turn with the shaft and do work on the air (or take it out, in a turbine).' }, `${id}-rotor`), def('disc', 'Disc', `${id}-disc`)];
    if (kind !== 'hpt') parts.splice(1, 0, def('stator', { label: 'Stator vanes', about: 'Fixed to the casing: they straighten the flow for the next rotor.' }, `${id}-stator`));
    return [def(id, `${STAGE_LABEL[kind]} ${n}`, undefined, parts)];
  });
}

const sided = (base: string) => [`${base}-stbd`, `${base}-port`];

/** The curated top of the tree. Everything below a leaf here comes from the scene. */
const TREE: Def = def('jet', { label: 'F-35B Lightning II', about: 'The whole aircraft. Break it apart, then keep breaking any part down to single blades and modules.', claims: ['length', 'span', 'emptyMass'] }, undefined, [
  def('airframe', { label: 'Airframe', about: 'Skin, flying surfaces, doors and frames.', claims: ['composites', 'workshare'] }, undefined, [
    named('fuselage'),
    named('frames'),
    def('wings', { ...NAMES.wing, label: 'Wings' }, sided('wing')),
    def('stabilators', { ...NAMES.stabilator, label: 'Stabilators' }, sided('stabilator')),
    def('fins', { ...NAMES.fin, label: 'Vertical tails' }, sided('fin')),
    def('booms', { ...NAMES.boom, label: 'Tail booms' }, sided('boom')),
    def('inlets', { ...NAMES.inlet, label: 'Inlets' }, sided('inlet')),
    named('canopy'),
    def('doors', { label: 'STOVL doors', about: 'Open for hover: the lift-fan door on the spine and the two auxiliary inlet doors behind it.', claims: ['auxInlet'] }, ['liftFanDoor', ...sided('auxDoor')]),
  ]),
  named('cockpit'),
  def('sensors', { label: 'Sensors', about: 'Radar, targeting window and the six infrared cameras.' }, undefined, [named('radar'), named('das'), named('eots')]),
  def('bays', { label: 'Weapons bays', about: 'Two internal bays, each with two stations.', claims: ['bays', 'bayLength', 'internalLoad'] }, undefined,
    (['stbd', 'port'] as const).map((s) => def(`bay-${s}`, labelOf(`bay-${s}`).label.replace('Bay cavity', 'Weapons bay'), undefined, [
      def('cavity', 'Bay cavity', `bay-${s}`),
      def('doors', 'Bay doors', [`bayDoor-${s}-in`, `bayDoor-${s}-out`]),
      named(`aim120-${s}`),
      named(`gbu32-${s}`),
    ]))),
  def('gear', NAMES.gear, undefined, [
    def('nose', 'Nose gear', ['noseStrut', ...sided('noseWheel')]),
    def('main-stbd', 'Main gear (starboard)', ['mainStrut-stbd', 'mainWheel-stbd', 'mainGearDoor-stbd']),
    def('main-port', 'Main gear (port)', ['mainStrut-port', 'mainWheel-port', 'mainGearDoor-port']),
  ]),
  def('propulsion', { label: 'Propulsion', about: 'The F135-PW-600 engine and the Rolls-Royce LiftSystem.', claims: ['engine', 'liftTotal'] }, undefined, [
    def('f135', { label: 'F135-PW-600 engine', about: 'Two-spool afterburning turbofan. Blade counts and spacing here are illustrative: only the stage counts are published.', claims: ['engine', 'stages', 'thrust', 'engLength', 'bypass'] }, undefined, [
      def('fan', { label: 'Fan', about: 'Three stages on the low-pressure spool.', claims: ['stages', 'engInlet'] }, undefined, [named('spinner'), ...stages('fan')]),
      def('hpc', { label: 'High-pressure compressor', about: 'Six stages on the high-pressure spool.', claims: ['stages'] }, undefined, stages('hpc')),
      named('combustor'),
      def('hpt', { label: 'High-pressure turbine', about: 'One stage: drives the compressor.', claims: ['stages', 'cooling'] }, undefined, stages('hpt')),
      def('lpt', { label: 'Low-pressure turbine', about: 'Two stages: drive the fan, and the lift fan in hover.', claims: ['stages'] }, undefined, stages('lpt')),
      def('shafts', { label: 'Shafts', about: 'Two concentric shafts, one per spool.' }, undefined, [named('lpShaft'), named('hpShaft')]),
      def('casings', 'Casings', undefined, [named('outerCasing'), named('coreCasing')]),
      def('afterburner', { label: 'Afterburner', about: 'Liner and flameholders behind the turbine; fuel burns here for full thrust.', claims: ['thrust'] }, undefined, [
        named('abLiner'), def('holders', 'Flameholders', ['flameholder-inner', 'flameholder-outer']), named('tailCone'),
      ]),
    ]),
    def('liftsystem', { label: 'Rolls-Royce LiftSystem', about: 'Lift fan, driveshaft and clutch, swivel nozzle and roll posts.', claims: ['liftTotal'] }, undefined, [
      def('liftfan', { label: 'Lift fan', about: 'Two contra-rotating stages behind the cockpit, blowing straight down.', claims: ['fanThrust', 'fanDia'] }, undefined, [
        named('fanShroud'), named('liftRotor-upper'), named('liftRotor-lower'), named('gearbox'),
        def('vanebox', { label: 'Vane box', about: 'Louvres under the fan that steer its column fore and aft.', claims: ['vaneBox'] }, 'vane'),
      ]),
      named('driveshaft'),
      named('swivel'),
      def('rollposts', { label: 'Roll posts', claims: ['rollPost'] }, undefined, [...sided('rollDuct'), ...sided('rollNozzle')].map(named)),
    ]),
  ]),
]);

function byName(roots: THREE.Object3D[], name: string): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  for (const r of roots) r.traverse((o) => { if (o.name === name) out.push(o); });
  return out;
}

/** Builds the tree over the given model. Throws if a curated name is missing from the scene. */
export function buildPartTree(air: Airframe, power: Powerplant): PartNode {
  const roots = [air.root, power.root];
  const make = (d: Def, parent: PartNode | null): PartNode => {
    const found = (d.find ?? []).flatMap((name) => {
      const hits = byName(roots, name);
      if (!hits.length) throw new Error(`teardown: no object named '${name}'`);
      return hits;
    });
    const n = node(parent, d.key, d.info, d.children ? [] : found);
    if (d.children) d.children.forEach((c) => make(c, n));
    else if (found.length === 1) expand(n);
    else found.forEach((o, i) => expand(node(n, `${o.name}.${i}`, o.name ? labelOf(o.name) : { label: `${d.info.label} ${i + 1}` }, [o])));
    return n;
  };
  return make(TREE, null);
}

/** Every node below (and including) n, depth first. */
export function* walk(n: PartNode): Generator<PartNode> {
  yield n;
  for (const c of n.children) yield* walk(c);
}

/** Number of single parts (leaves) under a node. */
export function leafCount(n: PartNode): number {
  return n.children.length ? n.children.reduce((a, c) => a + leafCount(c), 0) : 1;
}
