// Shapes and positions derived from the claims. The wing comes straight from published span and area
// plus the sweep angles; the fuselage stations are fitted to public three-views and photographs, so
// they are graded 'approx' (see the 'fitted' source), and the outer shapes are read off the JPO three-view
// drawings in drawing.ts (source 'jpo-views'). Stations s are metres aft of the nose tip.

import { si } from './f35b';
import { SIDE, TOP, BELLY, lookup } from './drawing';

export interface Planform {
  span: number;
  rootChord: number;
  tipChord: number;
  /** Distance aft of the root leading edge at which the tip leading edge sits, m. */
  tipLE: number;
}

/**
 * A straight-tapered trapezoid with the given span, area and leading- and trailing-edge sweeps
 * (trailing-edge sweep negative when it sweeps forward). The area is the reference trapezoid,
 * carried through the fuselage to the centreline, the way wing area is quoted.
 */
export function planform(span: number, area: number, le: number, te: number): Planform {
  const half = span / 2;
  const tipLE = half * Math.tan(le);
  // Root minus tip chord follows from the two sweeps; the mean chord from the area.
  const diff = half * (Math.tan(le) - Math.tan(te));
  const mean = area / span;
  return { span, rootChord: mean + diff / 2, tipChord: mean - diff / 2, tipLE };
}

const p = planform(si('span'), si('wingArea'), si('leSweep'), si('teSweep'));

/**
 * Monotone cubic through (x, y) keyframes (Fritsch–Carlson), so a fitted profile never overshoots
 * between its keys. Held flat outside the table.
 */
export function pchip(keys: [number, number][]): (x: number) => number {
  const n = keys.length, xs = keys.map((k) => k[0]), ys = keys.map((k) => k[1]);
  const d = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i]));
  const m = xs.map((_, i) => {
    if (i === 0) return d[0];
    if (i === n - 1) return d[n - 2];
    return d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  });
  return (x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (xs[i + 1] < x) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

/** Height above the drawn belly to model height above the ground. */
const H = (h: number) => BELLY + h;
const deg = (d: number) => d * (Math.PI / 180);

/** Fitted to the JPO top and front views: where the wing apex sits, its height and thickness. */
export const WING = {
  ...p,
  apexS: 6.35,
  /** Chord-plane height at the exposed root and at the tip: the front view shows a slight dihedral. */
  yRoot: H(1.06),
  yTip: H(1.1),
  /** Thickness to chord at root and tip. Thin supersonic sections; not published. */
  tcRoot: 0.08,
  tcTip: 0.06,
  /** Nose-up setting of the chord plane, read from the spread of the wing in the front view. */
  incidence: deg(1.5),
  /** Where the wing is joined into the fuselage side (the root is buried in the body). */
  rootZ: 1.6,
};

/** Stabilator: root, tip and chords read off the JPO top view; height off the front view. */
export const HTAIL = {
  rootZ: 1.35, rootLE: 12.5, rootChord: 3.05,
  tipZ: 3.63, tipLE: 14.08, tipChord: 0.87,
  y: H(1.03), tipY: H(1.17), tc: 0.04,
};

/** Fins: root on the tail boom, leading edge and tip read off the JPO side and front views. */
export const VTAIL = {
  rootZ: 1.42, rootY: H(1.35), rootLE: 11.5, rootChord: 2.3, tipChord: 1.45,
  leSweep: deg(41),
  cant: si('tailCant'),
  /** Span along the canted tail, set so the tip reaches the published height. */
  span: 0,
  tc: 0.045,
};
VTAIL.span = (si('height') - VTAIL.rootY) / Math.cos(VTAIL.cant);

/**
 * Tail booms: the long fairings either side of the nozzle that carry the fins and stabilators
 * and run out to the tail tips. Superellipse sections, centre (zc, yc) and half-sizes (a across,
 * b up), read off the JPO side, top and front views aft of the fuselage. Approximation.
 */
export const BOOM: { s: number; zc: number; a: number; yc: number; b: number }[] = [
  { s: 12.0, zc: 1.3, a: 0.4, yc: H(0.95), b: 0.33 },
  { s: 12.5, zc: 1.32, a: 0.55, yc: H(0.95), b: 0.45 },
  { s: 13.0, zc: 1.38, a: 0.68, yc: H(1.0), b: 0.45 },
  { s: 13.9, zc: 1.4, a: 0.5, yc: H(1.07), b: 0.33 },
  { s: 14.4, zc: 1.4, a: 0.4, yc: H(1.1), b: 0.26 },
  { s: 14.9, zc: 1.4, a: 0.3, yc: H(1.12), b: 0.16 },
  { s: 15.3, zc: 1.38, a: 0.17, yc: H(1.09), b: 0.06 },
  { s: 15.62, zc: 1.35, a: 0.03, yc: H(1.054), b: 0.008 },
];
/** Superellipse exponent of the boom sections. */
export const BOOM_P = 2.5;

/**
 * Inlet cheek: the cowl and the duct trunk behind it, which form the side of the fuselage under the
 * chine from the inlet lip back to the wing root. Each row is a rounded trapezoid across the jet:
 * `dTop` below the chine, bottom at height `bot`, inner edge `zIn` (buried in the body), outer wall
 * from `zTop` at the top to `zBot` at the bottom (it leans in toward the belly, as in the front
 * view), corner exponent `p` (small is square, 1 is an ellipse), and `rake`, how far the top of the
 * ring sits ahead of the bottom. The lip row's top corner matches the step in the drawn planform at
 * s 4.3; the last row lies inside the lower body, so the trunk fairs into the wing root and gear bay.
 * Approximation fitted to the JPO three-view and photographs (claim inletTrunk).
 */
/** Corner exponent of the upper half of every cheek row: near square, so the trunk wall runs right
 *  up to the chine and the chine is a crisp edge, as in photographs. */
export const CHEEK_TOP_P = 0.12;
export const CHEEK: { s: number; dTop: number; bot: number; zIn: number; zTop: number; zBot: number; p: number; rake: number }[] = [
  { s: 4.5, dTop: 0.004, bot: H(0.42), zIn: 0.95, zTop: 1.5, zBot: 1.45, p: 0.22, rake: 0.35 },
  { s: 4.53, dTop: 0.006, bot: H(0.405), zIn: 0.935, zTop: 1.51, zBot: 1.46, p: 0.24, rake: 0.35 },
  { s: 4.9, dTop: 0.01, bot: H(0.37), zIn: 0.9, zTop: 1.65, zBot: 1.47, p: 0.38, rake: 0.2 },
  { s: 5.6, dTop: 0.012, bot: H(0.33), zIn: 0.88, zTop: 1.7, zBot: 1.46, p: 0.5, rake: 0.05 },
  { s: 6.5, dTop: 0.015, bot: H(0.3), zIn: 0.9, zTop: 1.745, zBot: 1.44, p: 0.55, rake: 0 },
  { s: 7.4, dTop: 0.02, bot: H(0.27), zIn: 0.98, zTop: 1.765, zBot: 1.42, p: 0.6, rake: 0 },
  { s: 8.3, dTop: 0.04, bot: H(0.32), zIn: 1.05, zTop: 1.76, zBot: 1.36, p: 0.6, rake: 0 },
];

/** Lateral position of the seam between a bay's inboard and outboard doors, m. */
export const bayDoorSplit = () => (DETAIL.bay.z0 + DETAIL.bay.z1) / 2;

/** Fitted stations for the parts placed along the fuselage, on the JPO three-view. */
export const LAYOUT = {
  canopy: { s0: 1.55, s1: 4.7 },
  inlet: { s: 4.5 },
  liftFan: { s: 5.45, y: H(1.55) },
  auxInlet: { s0: 6.4, s1: 7.3 },
  engineFace: { s: 7.6, y: H(0.92) },
  nozzle: { s: 13.75, y: H(0.92) },
  rollPost: { s: 10.0, z: 3.05 },
  noseGear: { s: 3.55 },
  mainGear: { s: 9.85, z: 1.38 },
  /** Where the fuselage proper ends and the tail closes onto the swivel duct. */
  end: 13.1,
};

/** Fitted detail sizes, m. All approximations from the three-view and photographs; none are published. */
export const DETAIL = {
  /** Inlet duct, behind the lip (the mouth itself is the first CHEEK row): how deep it shows, and
   *  by the far end how much it has narrowed, risen and moved inboard toward the engine face. */
  inlet: { depth: 1.8, shrink: 0.1, rise: 0.15, inward: 0.55 },
  /** Diverterless bump on the body wall ahead of each inlet, faired in on every side: where it
   *  starts, where it peaks (just inside the cowl lip, as in photographs), centre height, half-height
   *  at the peak, and peak height off the wall. Fitted to photographs; the contour is not public. */
  dsi: { s0: 3.6, peak: 4.45, y: H(0.935), ry: 0.4, h: 0.13 },
  /** Canopy: a bubble on the cockpit deck whose crest follows the side view. `deck`: the body top
   *  under it on the centreline (h above the belly); `hw`: footprint half-width along it;
   *  `halfWidth`: the widest. The bubble rounds over as (1 − u^4.5)^0.45 across. */
  canopy: {
    halfWidth: 0.58,
    hw: [[1.55, 0.2], [2.1, 0.5], [2.6, 0.58], [3.9, 0.58], [4.4, 0.52], [4.7, 0.42]] as [number, number][],
    deck: [[1.55, 1.36], [2.2, 1.45], [3.0, 1.5], [3.8, 1.56], [4.3, 1.85], [4.7, 2.142]] as [number, number][],
    across: { n: 4.5, k: 0.45 },
  },
  /** Cockpit, fitted to public cockpit photographs (no drawings are public). Stations in m aft of
   *  the nose, heights in m above the ground. The opening runs inside the canopy footprint; the
   *  coaming covers the cut edge. Seat back rake and canopy opening angle are read from photographs. */
  cockpit: {
    s0: 2.45, s1: 4.5, inset: 0.05, coaming: { dz: 0.09, ds: 0.14 },
    floorY: 1.84, panelS: 2.77, panelTop: 2.65, panelRake: deg(22),
    seatS: 3.35, seatY: 1.86, seatRake: deg(18),
    consoleY: 2.32, consoleW: 0.14, canopyOpen: deg(50),
    /** Panoramic display: 20 × 8 in overall, two 10 × 8 in halves (see the 'display' claim). */
    display: { w: 20 * 0.0254, h: 8 * 0.0254 },
  },
  /** Lift fan door on the spine, hinged at its aft edge; opens to about 70° in photographs. */
  liftDoor: { s0: 4.75, s1: 6.3, halfWidth: 0.66, open: deg(70) },
  /** Auxiliary inlet doors behind the fan door, hinged outboard. */
  auxDoor: { halfWidth: 0.55, gap: 0.04, open: deg(75) },
  /** Wheels: radius and width. Nose about 22 in, mains about 30 in in photographs. */
  noseWheel: { r: 0.28, w: 0.18 },
  mainWheel: { r: 0.39, w: 0.24 },
  /** Internal weapons bays, one each side of the keel, from under the aft canopy to just ahead of
   *  the main gear. Each has an inboard door hinged at the keel and an outboard door hinged at its
   *  outer edge, both opening to about vertical, as in photographs. Long enough for the AIM-120
   *  (12 ft); the F-35B bay is published as about 14 in shorter than the F-35A's. The ceiling height
   *  is fitted so the stores sit clear of the closed doors. Approximation. In hover the doors open
   *  about 45° to trap the rising fountain of air (Code One, official: claim bayDoors). */
  bay: { s0: 6.25, s1: 10.3, z0: 0.17, z1: 0.98, ceiling: H(0.76), open: deg(88), hover: deg(45), teeth: 0.1 },
  /** Store positions in the bay: AIM-120 on the inboard station, GBU-32 on the outboard one, both
   *  centred on the bay's length, as in photographs and Lockheed renderings. */
  stores: { aim120z: 0.36, gbu32z: 0.78, gap: 0.03 },
  /** Main gear door, one per side: spans the belly panel at s 9.3 to 10.6, hinged on the lower
   *  body wall and standing open about 15° out from vertical, with chevron (sawtooth) ends, as in
   *  photographs of the jet on the ground. Approximation. */
  mainGearDoor: { s0: 9.3, s1: 10.6, hingeZ: 1.55, h: 0.5, chevron: 0.12, splay: deg(15) },
  /** 3BSM: bearing stations and duct radius. Exit radius opens in afterburner. */
  nozzle: { j1: 12.6, j2: 12.95, j3: 13.3, r: 0.58, exitDry: 0.42, exitWet: 0.52, petals: 15 },
  /** Electro-optical targeting window under the nose. */
  eots: { s: 1.75, r: 0.16 },
  /** AN/APG-81 array behind the radome. Its size, station and tilt are not published: the face is
   *  sized to fit the radome section at its station and tilted back, as fixed fighter arrays usually
   *  are so their reflection goes away from the threat. Approximation (claim radarArray). The module
   *  count is official (claim radarModules); their layout on the face is drawn for illustration. */
  radar: { s: 1.2, r: 0.3, tilt: deg(15), module: 0.011 },
  /** Fuel tanks. Where the F-35B carries its fuel is not published beyond "wings and fuselage"; these
   *  volumes are fitted inside the skin, clear of the engine, the weapons bays and the main gear bays,
   *  and sized so together they hold the published internal fuel (claims fuelTanks, fuelDensity).
   *  Approximation. `saddle`: over the engine, under the spine, half-width hw, floor y0 just above the
   *  engine casing. `side`: beside the engine, ahead of and behind the main gear bays, from z0 (clear
   *  of the casing) out to z1, floor y0 above the weapons bay ceiling. Their tops follow the skin, `skin`
   *  below it. `wing`: between spars at chord fractions c0 and c1, from z0 (the wing root at the body
   *  side) out to z1, `depth` of the local thickness deep. */
  fuel: {
    skin: 0.07,
    saddle: { s0: 7.65, s1: 12.1, hw: 0.6, y0: H(1.55) },
    side: { segments: [[8.1, 9.2], [10.75, 12.15]] as [number, number][], z0: 0.62, z1: 1.88, y0: H(0.86) },
    /** Over each main gear bay, between the side tanks: floor `y0` above the stowed wheel. */
    overGear: { s0: 9.2, s1: 10.75, z1: 1.55, y0: H(1.25) },
    /** Outboard of the weapons bays the side tanks run deeper, down to `y0` over the lower body. */
    sideLow: { z0: 1.02, z1: 1.4, y0: H(0.3) },
    wing: { z0: 2.0, z1: 5.0, c0: 0.1, c1: 0.74, depth: 0.85 },
  },
  /** DAS windows: six flat infrared windows set into the skin, placed from public photographs
   *  (claim dasLayout). `on` says which surface: top and bottom at lateral offset z, side at height
   *  y from the chine (negative is below it, on the near-vertical lower wall).
   *  Window size is not published; about 13 cm across in photographs. */
  das: {
    r: 0.065,
    windows: [
      { name: 'das-top-fwd', on: 'top', s: 1.45, z: 0 },
      { name: 'das-top-aft', on: 'top', s: 5.95, z: 0.82 },
      { name: 'das-side-stbd', on: 'side', s: 3.05, y: -0.08, side: 1 },
      { name: 'das-side-port', on: 'side', s: 3.05, y: -0.08, side: -1 },
      { name: 'das-bottom-fwd', on: 'bottom', s: 2.3, z: 0 },
      { name: 'das-bottom-aft', on: 'bottom', s: 11.7, z: 0 },
    ] as DasWindow[],
  },
};

export type DasWindow =
  | { name: string; on: 'top' | 'bottom'; s: number; z: number }
  | { name: string; on: 'side'; s: number; y: number; side: 1 | -1 };

/** Canopy footprint half-width at s (0 outside it). */
export const canopyHw = (s: number) =>
  s < LAYOUT.canopy.s0 || s > LAYOUT.canopy.s1 ? 0 : lookup(DETAIL.canopy.hw, s, 1);

/**
 * A fuselage cross-section. Heights are model y (m above the ground). The body has a sharp chine
 * at half-width w, height c, which the F-35 carries from the nose to the tail.
 *
 * Top: c + ht·(1 − u^nt) + sh·max(0, 1 − (|z|/sw)^ns), u = |z|/w, where the shoulder sh = sf·(top − c)
 * raises a flat-topped spine of half-width sw (the hump over the inlet ducts and the engine) and
 * ht = (1 − sf)·(top − c) the rest. At z = 0 it is `top`.
 *
 * Lower body, |z| < wb: (c − sd) − (c − sd − bot)·(1 − (|z|/wb)^nb), so `bot` on the keel; then a
 * shelf runs straight from (wb, c − sd) out to the chine at (w, c). Where the chine overhangs the
 * inlets and the main gear bays, wb is less than w and the shelf is the underside of the overhang.
 */
export interface Section {
  s: number; w: number; c: number; top: number; bot: number;
  nt: number; sf: number; sw: number; ns: number;
  wb: number; sd: number; nb: number;
}

// Shape keyframes along the body, fitted by hand to the JPO front view (cross-section extents) and
// checked against all three views by tests/silhouette.test.ts. Heights h above the belly.
const KEY = {
  c: pchip([[0, 0.865], [1, 0.98], [2, 1.1], [3, 1.24], [4, 1.38], [4.4, 1.45], [7, 1.45], [7.9, 1.06], [8.6, 0.82], [12.2, 0.8], [12.9, 0.9], [13.1, 0.92]]),
  nt: pchip([[0, 1.6], [4.2, 2], [8.5, 2.3], [12, 2.3], [13.1, 2]]),
  sf: pchip([[0, 0.02], [1.55, 0.08], [4.0, 0.3], [4.4, 0.54], [7, 0.54], [7.8, 0.4], [8.5, 0.24], [12, 0.24], [13.1, 0.2]]),
  sw: pchip([[0, 0.3], [1.55, 0.42], [4.4, 0.86], [12, 0.85], [13.1, 0.6]]),
  ns: pchip([[0, 2], [4.4, 7], [7, 7], [8.5, 4], [13.1, 3]]),
  sd: pchip([[0, 0.01], [4.2, 0.01], [4.4, 0.05], [7, 0.05], [8.5, 0.28], [12, 0.28], [13.1, 0]]),
  nb: pchip([[0, 1.6], [4.2, 3.5], [7, 5], [8.5, 8.7], [12, 8.7], [13.1, 2]]),
  wb: [[4.2, 0.9], [4.4, 0.95], [5.6, 0.95], [6.6, 1.25], [8.0, 1.6]] as [number, number][],
  /** Body half-width aft of the inlets, where the chine runs out into the wing root and closes in. */
  w: pchip([[7.9, 2.2], [12.15, 2.2], [12.45, 1.84], [12.8, 1.3], [13.1, 0.8]]),
  /** Top of the spine aft of the fins' leading edges, where the side view shows the fins instead. */
  topAft: pchip([[12.0, 1.868], [12.5, 1.72], [13.1, 1.53]]),
};

/** The section at station s, from the drawn side and top views and the fitted keyframes. */
export function sectionAt(s: number): Section {
  s = Math.max(0, Math.min(LAYOUT.end, s));
  const cv = DETAIL.canopy;
  const sideTop = (x: number) => lookup(SIDE, x, 1);
  const topH = s <= cv.deck[0][0] ? sideTop(s)
    : s <= cv.deck[cv.deck.length - 1][0] ? lookup(cv.deck, s, 1)
    : s <= 12.0 ? sideTop(s) : KEY.topAft(s);
  const w = s < 7.8 ? lookup(TOP, s, 1) : s < 7.9 ? lookup(TOP, 7.8, 1) + ((s - 7.8) / 0.1) * (2.2 - lookup(TOP, 7.8, 1)) : KEY.w(s);
  const c = H(KEY.c(s));
  return {
    s, w, c, top: H(topH), bot: H(lookup(SIDE, s, 2)),
    nt: KEY.nt(s), sf: KEY.sf(s), sw: Math.min(KEY.sw(s), 0.9 * w), ns: KEY.ns(s),
    wb: Math.min(w, lookup(KEY.wb, s, 1)), sd: KEY.sd(s), nb: KEY.nb(s),
  };
}

/**
 * Saw-tooth access panels drawn on the skin, as rectangles in station s and lateral z (for panels seen
 * from above or below) or station s and height y (on the sides). Placed from public photographs; the
 * real panel map is not published. `face`: 1 top, -1 bottom, 0 side.
 */
export interface SkinPanel { s0: number; s1: number; a0: number; a1: number; face: 1 | -1 | 0 }
export const PANELS: SkinPanel[] = [
  // Spine: lift fan door and auxiliary inlet doors are separate meshes; these frame them.
  { s0: 4.73, s1: 6.32, a0: -0.68, a1: 0.68, face: 1 },
  { s0: 6.33, s1: 7.32, a0: -0.57, a1: 0.57, face: 1 },
  { s0: 7.6, s1: 8.4, a0: -0.55, a1: -0.15, face: 1 },
  { s0: 7.6, s1: 8.4, a0: 0.15, a1: 0.55, face: 1 },
  { s0: 8.9, s1: 10.1, a0: -0.38, a1: 0.38, face: 1 },
  { s0: 10.6, s1: 11.6, a0: 0.45, a1: 0.95, face: 1 },
  { s0: 10.6, s1: 11.6, a0: -0.95, a1: -0.45, face: 1 },
  { s0: 11.9, s1: 12.8, a0: -0.3, a1: 0.3, face: 1 },
  // Wing upper surface access panels.
  { s0: 8.6, s1: 9.6, a0: 1.6, a1: 2.3, face: 1 },
  { s0: 8.6, s1: 9.6, a0: -2.3, a1: -1.6, face: 1 },
  { s0: 9.9, s1: 10.6, a0: 2.6, a1: 3.4, face: 1 },
  { s0: 9.9, s1: 10.6, a0: -3.4, a1: -2.6, face: 1 },
  // Belly: weapons bay doors (inboard and outboard, each side), nose gear doors, main gear doors.
  ...[1, -1].flatMap((k): SkinPanel[] => {
    const b = DETAIL.bay, zm = bayDoorSplit();
    return [[b.z0, zm], [zm, b.z1]].map(([a, c]) => ({ s0: b.s0, s1: b.s1, a0: Math.min(k * a, k * c), a1: Math.max(k * a, k * c), face: -1 }));
  }),
  { s0: 2.9, s1: 4.3, a0: -0.22, a1: 0.22, face: -1 },
  { s0: 9.3, s1: 10.6, a0: 1.05, a1: 1.5, face: -1 },
  { s0: 9.3, s1: 10.6, a0: -1.5, a1: -1.05, face: -1 },
  // Sides: avionics bays under the chine ahead of the inlets, and a panel aft of them.
  { s0: 1.9, s1: 2.9, a0: 1.65, a1: 1.95, face: 0 },
  { s0: 3.2, s1: 4.1, a0: 1.8, a1: 2.15, face: 0 },
  { s0: 8.6, s1: 9.8, a0: 1.1, a1: 1.38, face: 0 },
];
/** Fore-and-aft seams: frame lines at these stations, m. */
export const FRAMES = [1.55, 2.4, 4.7, 7.6, 9.3, 11.0, 12.4];

/** The three mate joints, in inches on the aircraft's station scale (claim mateStations): forward
 *  to centre fuselage, centre fuselage to centre wing, centre wing to aft fuselage. Analyst. */
export const MATE_FS = { forward: 270, centreWing: 425, aft: 556 } as const;

/** Where the four fuselage sections meet, m aft of the nose (claim splices). The source measures the
 *  stations from the nose, but 556 in would fall behind the end of the fuselage, so the datum must
 *  lie ahead of it. The published spacing is kept and the forward joint is fitted just behind the
 *  canopy; the aft joint then lands where the tail booms begin. Approximation. */
export const SPLICE = (() => {
  const forward = 4.75, IN = 0.0254;
  return { forward, centreWing: forward + (MATE_FS.centreWing - MATE_FS.forward) * IN, aft: forward + (MATE_FS.aft - MATE_FS.forward) * IN };
})();

/** The four sections the mate joins (claims buildForward, buildCentre, buildCentreWing, buildAft). */
export type Assembly = 'forward' | 'centre' | 'centreWing' | 'aft';
export function assemblyAt(s: number): Assembly {
  return s < SPLICE.forward ? 'forward' : s < SPLICE.centreWing ? 'centre' : s < SPLICE.aft ? 'centreWing' : 'aft';
}

/** Who builds what: Lockheed Martin in Fort Worth and in Marietta, Northrop Grumman, BAE Systems. */
/** `shared`: the wings, from Lockheed Martin in Fort Worth and Leonardo in Italy (claim buildWings). */
export type Maker = 'lockheed' | 'northrop' | 'marietta' | 'bae' | 'shared';
export const ASSEMBLY_MAKER: Record<Assembly, Maker> = { forward: 'lockheed', centre: 'northrop', centreWing: 'marietta', aft: 'bae' };

/** Who builds the fuselage section at station s (claim workshare). */
export function makerAt(s: number): Maker {
  return ASSEMBLY_MAKER[assemblyAt(s)];
}

/** Who builds each separate part (claims buildWings, buildAft): wings shared between Lockheed Martin and Leonardo, tails by BAE Systems.
 *  Anything not listed follows the fuselage section it sits in. */
export const PART_MAKER: Record<string, Maker> = { wing: 'shared', stabilator: 'bae', fin: 'bae', boom: 'bae' };
