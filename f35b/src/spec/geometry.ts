// Shapes and positions derived from the claims. The wing comes straight from published span and area
// plus the sweep angles; the fuselage stations are fitted to public three-views and photographs, so
// they are graded 'approx' (see the 'fitted' source). Stations s are metres aft of the nose tip.

import { si } from './f35b';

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

/** Fitted: where the wing apex sits, its height and thickness. */
export const WING = {
  ...p,
  apexS: 6.25,
  y: 1.9,
  /** Thickness to chord at root and tip. Thin supersonic sections; not published. */
  tcRoot: 0.05,
  tcTip: 0.035,
  /** Where the exposed wing meets the fuselage side. */
  rootZ: 1.2,
};

export const HTAIL = {
  rootZ: 0.95, rootLE: 12.55, rootChord: 2.75,
  tipZ: 3.3, tipLE: 14.42, tipChord: 0, // tipChord set so the tip trailing edge is the overall length
  y: 1.92, tc: 0.04,
};
HTAIL.tipChord = si('length') - HTAIL.tipLE;

export const VTAIL = {
  rootZ: 1.02, rootY: 2.42, rootLE: 10.95, rootChord: 2.85, tipChord: 1.0,
  leSweep: 40 * (Math.PI / 180),
  cant: si('tailCant'),
  /** Span along the canted tail, set so the tip reaches the published height. */
  span: 0,
  tc: 0.045,
};
VTAIL.span = (si('height') - VTAIL.rootY) / Math.cos(VTAIL.cant);

/** Lateral position of the seam between a bay's inboard and outboard doors, m. */
export const bayDoorSplit = () => (DETAIL.bay.z0 + DETAIL.bay.z1) / 2;

/** Fitted stations for the parts placed along the fuselage. */
export const LAYOUT = {
  canopy: { s0: 2.75, s1: 5.55 },
  inlet: { s: 5.25 },
  liftFan: { s: 6.45, y: 2.02 },
  auxInlet: { s0: 7.45, s1: 8.4 },
  engineFace: { s: 8.55, y: 1.93 },
  nozzle: { s: 15.05, y: 1.93 },
  rollPost: { s: 10.35, z: 3.05 },
  noseGear: { s: 3.55 },
  mainGear: { s: 9.85, z: 1.38 },
  belly: 1.22,
};

/** Fitted detail sizes, m. All approximations from photographs; none are published. */
export const DETAIL = {
  /** Side inlet mouth: centre height, half-width, half-height, how far the top lip sits ahead of the
   *  bottom, how far the outer wall leans in at the top. */
  inlet: { y: 1.6, hw: 0.2, hh: 0.34, rake: 0.3, lean: 0.07, depth: 1.8 },
  /** Diverterless bump on the body wall ahead of each inlet, faired in on every side: where it
   *  starts, where it peaks (just inside the cowl lip, as in photographs), centre height, half-height
   *  at the peak, and peak height off the wall. Fitted to photographs; the contour is not public. */
  dsi: { s0: 4.2, peak: 5.3, y: 1.6, ry: 0.34, h: 0.15 },
  /** Canopy bubble: peak height above the body top, where along it the peak sits, half-width. */
  canopy: { peak: 0.33, peakAt: 0.4, halfWidth: 0.47 },
  /** Cockpit, fitted to public cockpit photographs (no drawings are public). Stations in m aft of
   *  the nose, heights in m above the ground. The opening runs inside the canopy footprint; the
   *  coaming covers the cut edge. Seat back rake and canopy opening angle are read from photographs. */
  cockpit: {
    s0: 3.0, s1: 5.05, inset: 0.05, coaming: { dz: 0.09, ds: 0.14 },
    floorY: 1.62, panelS: 3.32, panelTop: 2.43, panelRake: 22 * (Math.PI / 180),
    seatS: 3.9, seatY: 1.64, seatRake: 18 * (Math.PI / 180),
    consoleY: 2.1, consoleW: 0.14, canopyOpen: 50 * (Math.PI / 180),
    /** Panoramic display: 20 × 8 in overall, two 10 × 8 in halves (see the 'display' claim). */
    display: { w: 20 * 0.0254, h: 8 * 0.0254 },
  },
  /** Lift fan door on the spine, hinged at its aft edge; opens to about 70° in photographs. */
  liftDoor: { s0: 5.6, s1: 7.4, halfWidth: 0.66, open: 70 * (Math.PI / 180) },
  /** Auxiliary inlet doors behind the fan door, hinged outboard. */
  auxDoor: { halfWidth: 0.55, gap: 0.04, open: 75 * (Math.PI / 180) },
  /** Wheels: radius and width. Nose about 22 in, mains about 30 in in photographs. */
  noseWheel: { r: 0.28, w: 0.18 },
  mainWheel: { r: 0.39, w: 0.24 },
  /** Internal weapons bays, one each side of the keel, from under the aft canopy to just ahead of
   *  the main gear. Each has an inboard door hinged at the keel and an outboard door hinged at its
   *  outer edge, both opening to about vertical, as in photographs. Long enough for the AIM-120
   *  (12 ft); the F-35B bay is published as about 14 in shorter than the F-35A's. The ceiling height
   *  is fitted so the stores sit clear of the closed doors. Approximation. In hover the doors open
   *  about 45° to trap the rising fountain of air (Code One, official: claim bayDoors). */
  bay: { s0: 6.25, s1: 10.3, z0: 0.17, z1: 0.98, ceiling: 1.98, open: 88 * (Math.PI / 180), hover: 45 * (Math.PI / 180), teeth: 0.1 },
  /** Store positions in the bay: AIM-120 on the inboard station, GBU-32 on the outboard one, both
   *  centred on the bay's length, as in photographs and Lockheed renderings. */
  stores: { aim120z: 0.36, gbu32z: 0.78, gap: 0.03 },
  /** Main gear door, one per side: spans the belly panel at s 9.3 to 10.6, hinged on the lower
   *  body wall and standing open about 15° out from vertical, with chevron (sawtooth) ends, as in
   *  photographs of the jet on the ground. Approximation. */
  mainGearDoor: { s0: 9.3, s1: 10.6, hingeZ: 1.28, h: 0.5, chevron: 0.12, splay: 15 * (Math.PI / 180) },
  /** 3BSM: bearing stations and duct radius. Exit radius opens in afterburner. */
  nozzle: { j1: 13.95, j2: 14.3, j3: 14.65, r: 0.58, exitDry: 0.42, exitWet: 0.52, petals: 15 },
  /** Electro-optical targeting window under the nose. */
  eots: { s: 1.75, r: 0.16 },
  /** AN/APG-81 array behind the radome. Its size, station and tilt are not published: the face is
   *  sized to fit the radome section at its station and tilted back, as fixed fighter arrays usually
   *  are so their reflection goes away from the threat. Approximation (claim radarArray). The module
   *  count is official (claim radarModules); their layout on the face is drawn for illustration. */
  radar: { s: 1.45, r: 0.33, tilt: 15 * (Math.PI / 180), module: 0.011 },
  /** DAS windows: six flat infrared windows set into the skin, placed from public photographs
   *  (claim dasLayout). `on` says which surface: top and bottom at lateral offset z, side at height
   *  y above the chine. Window size is not published; about 13 cm across in photographs. */
  das: {
    r: 0.065,
    windows: [
      { name: 'das-top-fwd', on: 'top', s: 2.45, z: 0 },
      { name: 'das-top-aft', on: 'top', s: 5.95, z: 0.82 },
      { name: 'das-side-stbd', on: 'side', s: 3.05, y: 0.14, side: 1 },
      { name: 'das-side-port', on: 'side', s: 3.05, y: 0.14, side: -1 },
      { name: 'das-bottom-fwd', on: 'bottom', s: 2.3, z: 0 },
      { name: 'das-bottom-aft', on: 'bottom', s: 11.2, z: 0 },
    ] as DasWindow[],
  },
};

export type DasWindow =
  | { name: string; on: 'top' | 'bottom'; s: number; z: number }
  | { name: string; on: 'side'; s: number; y: number; side: 1 | -1 };

/**
 * Cross-section keyframes for the main body: half-width w, chine height c, top and bottom extents
 * from the chine, and superellipse exponents (below 2 gives the chined, diamond-like forebody;
 * above 2 the boxy mid-body). Fitted to three-views.
 */
export interface Section {
  s: number; w: number; c: number; ht: number; hb: number; nt: number; nb: number;
  /** Half-width of the lower body. Narrower than w where the chine overhangs the inlets: the
   *  forebody cheek is set back under the chine, and the inlet cowl fills the gap. */
  wb: number;
}
export const SECTIONS: Section[] = [
  { s: 0.0, w: 0.0, c: 1.84, ht: 0.0, hb: 0.0, nt: 1.6, nb: 1.6, wb: 0.0 },
  { s: 0.35, w: 0.24, c: 1.84, ht: 0.19, hb: 0.17, nt: 1.6, nb: 1.6, wb: 0.24 },
  { s: 1.2, w: 0.53, c: 1.86, ht: 0.4, hb: 0.38, nt: 1.65, nb: 1.8, wb: 0.53 },
  { s: 2.3, w: 0.76, c: 1.9, ht: 0.53, hb: 0.54, nt: 1.75, nb: 2.2, wb: 0.76 },
  { s: 3.3, w: 0.95, c: 1.93, ht: 0.6, hb: 0.63, nt: 1.9, nb: 2.8, wb: 0.86 },
  { s: 4.4, w: 1.1, c: 1.96, ht: 0.63, hb: 0.67, nt: 2.2, nb: 3.6, wb: 0.84 },
  { s: 5.4, w: 1.24, c: 1.97, ht: 0.62, hb: 0.7, nt: 2.6, nb: 4.5, wb: 0.84 },
  { s: 6.6, w: 1.3, c: 1.98, ht: 0.58, hb: 0.72, nt: 3.2, nb: 4.5, wb: 1.02 },
  { s: 8.0, w: 1.36, c: 1.99, ht: 0.52, hb: 0.72, nt: 3.6, nb: 4.2, wb: 1.38 },
  { s: 10.2, w: 1.4, c: 2.0, ht: 0.46, hb: 0.7, nt: 3.6, nb: 3.4, wb: 1.4 },
  { s: 11.8, w: 1.28, c: 2.0, ht: 0.42, hb: 0.62, nt: 3.2, nb: 3.0, wb: 1.28 },
  { s: 13.2, w: 1.0, c: 1.98, ht: 0.38, hb: 0.52, nt: 2.6, nb: 2.6, wb: 1.0 },
  { s: 14.25, w: 0.74, c: 1.95, ht: 0.42, hb: 0.44, nt: 2.2, nb: 2.2, wb: 0.74 },
];

/** Smooth interpolation of the section table (monotone cubic, so the shape never overshoots). */
export function sectionAt(s: number): Section {
  const t = SECTIONS;
  if (s <= t[0].s) return t[0];
  if (s >= t[t.length - 1].s) return t[t.length - 1];
  let i = 0;
  while (t[i + 1].s < s) i++;
  const a = t[i], b = t[i + 1];
  const u = (s - a.s) / (b.s - a.s);
  const k = u * u * (3 - 2 * u);
  const lerp = (x: number, y: number) => x + (y - x) * k;
  // The nose opens like a parabola rather than a cone.
  const nose = i === 0 ? Math.sqrt(u) : k;
  const ln = (x: number, y: number) => x + (y - x) * nose;
  return {
    s, w: ln(a.w, b.w), wb: ln(a.wb, b.wb), c: lerp(a.c, b.c), ht: ln(a.ht, b.ht), hb: ln(a.hb, b.hb),
    nt: lerp(a.nt, b.nt), nb: lerp(a.nb, b.nb),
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
  { s0: 5.58, s1: 7.42, a0: -0.68, a1: 0.68, face: 1 },
  { s0: 7.43, s1: 8.42, a0: -0.57, a1: 0.57, face: 1 },
  { s0: 3.0, s1: 3.6, a0: -0.55, a1: -0.15, face: 1 },
  { s0: 3.0, s1: 3.6, a0: 0.15, a1: 0.55, face: 1 },
  { s0: 8.9, s1: 10.1, a0: -0.38, a1: 0.38, face: 1 },
  { s0: 10.6, s1: 11.6, a0: 0.45, a1: 0.95, face: 1 },
  { s0: 10.6, s1: 11.6, a0: -0.95, a1: -0.45, face: 1 },
  { s0: 12.0, s1: 13.2, a0: -0.35, a1: 0.35, face: 1 },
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
  // Sides: avionics bays under the chine ahead of the inlets.
  { s0: 1.9, s1: 2.9, a0: 1.5, a1: 1.82, face: 0 },
  { s0: 3.3, s1: 4.4, a0: 1.45, a1: 1.85, face: 0 },
  { s0: 8.6, s1: 9.8, a0: 1.5, a1: 1.9, face: 0 },
];
/** Fore-and-aft seams: frame lines at these stations, m. */
export const FRAMES = [1.4, 2.75, 4.6, 8.45, 10.9, 12.5, 13.9];

/** Where the three fuselage sections meet, m aft of the nose (claim splices). The build split is
 *  official (claim workshare); the stations are not public and are fitted: the forward join just
 *  behind the canopy, the aft one at the frame just ahead of the fins. Approximation. */
export const SPLICE = { forward: 5.6, aft: 10.9 };

export type Maker = 'lockheed' | 'northrop' | 'bae';

/** Who builds the fuselage section at station s (claim workshare). */
export function makerAt(s: number): Maker {
  return s < SPLICE.forward ? 'lockheed' : s < SPLICE.aft ? 'northrop' : 'bae';
}

/** Who builds each separate part (claim workshare): wings by Lockheed Martin, tails by BAE Systems.
 *  Anything not listed follows the fuselage section it sits in. */
export const PART_MAKER: Record<string, Maker> = { wing: 'lockheed', stabilator: 'bae', fin: 'bae' };
