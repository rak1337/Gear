// At sea: HMS Queen Elizabeth, with her ski-jump, and USS America, a flat-deck amphibious assault ship.
// Lengths, widths and the ramp are claims in f35b.ts (group 'sea'); the deck outlines, islands and
// spots are fitted to photographs (claim shipShapes), and the take-off and landing profiles are
// illustrative (claims stoProfile, vlDeckProfile, srvlProfile).
//
// Deck coordinates: u is distance aft of the bow (the ramp lip on Queen Elizabeth), m; z is out from
// the centreline, starboard +, m; heights are above the flat flight deck, m.

import { si, UNITS } from './f35b';

export type Ship = 'qe' | 'lha';
export const SHIPS: Ship[] = ['qe', 'lha'];
export type Manoeuvre = 'sto' | 'vl' | 'srvl';

const KT = 1852 / 3600;
const { DEG } = UNITS;

export interface Ramp {
  /** Exit angle at the lip, rad. */
  angle: number;
  /** Height of the lip above the flat deck, m. */
  height: number;
  /** Length along the deck, m. */
  length: number;
}

export interface ShipSpec {
  name: string;
  /** Flight deck length, bow to stern, m. */
  length: number;
  /** Widest point of the flight deck, m. */
  width: number;
  /** Deck outline as stations: [u, port z, starboard z], bow to stern. Fitted (shipShapes). */
  outline: [number, number, number][];
  /** Flight deck height above the water, m. Fitted (shipShapes). */
  freeboard: number;
  /** Waterline half-beam as a share of the deck's, for the hull flare. Fitted. */
  waterline: number;
  ramp: Ramp | null;
  /** Islands on the starboard side: u range, inboard z, height above the deck. Fitted. */
  islands: { u0: number; u1: number; z0: number; z1: number; h: number }[];
  /** Line the take-off runs along, z; and the spot the vertical landing goes to. Fitted. */
  runwayZ: number;
  spot: { u: number; z: number; name: string };
  /** Which manoeuvres the sources show on this ship (claim srvlWhere). */
  manoeuvres: Manoeuvre[];
}

const qeL = si('qeDeckLength'), qeW = si('qeDeckWidth') / 2;
const lhaL = si('lhaLength'), lhaW = si('lhaBeam') / 2;

export const SHIP: Record<Ship, ShipSpec> = {
  qe: {
    name: 'HMS Queen Elizabeth',
    length: qeL,
    width: 2 * qeW,
    // Narrow at the ramp, widening past it to the full width abreast the islands, a little narrower
    // at the stern.
    outline: [
      [0, -31, -9], [30, -34, 4], [62, -qeW, 22], [95, -qeW, qeW], [235, -qeW, qeW], [265, -33, 33], [qeL, -30, 29],
    ],
    freeboard: 20,
    waterline: 0.55,
    ramp: { angle: si('qeRampAngle'), height: si('qeRampHeight'), length: si('qeRampLength') },
    // Forward island (ship's bridge) and aft island (flying control), on the starboard edge.
    islands: [
      { u0: 96, u1: 124, z0: 24, z1: 34, h: 24 },
      { u0: 170, u1: 196, z0: 24, z1: 34, h: 22 },
    ],
    runwayZ: -20,
    spot: { u: 200, z: -14, name: 'a spot aft of the islands' },
    manoeuvres: ['sto', 'vl', 'srvl'],
  },
  lha: {
    name: 'USS America',
    length: lhaL,
    width: 2 * lhaW,
    outline: [[0, -5, 5], [28, -14, 13], [60, -lhaW, lhaW], [235, -lhaW, lhaW], [lhaL, -14.5, 14.5]],
    freeboard: 19,
    waterline: 0.8,
    ramp: null,
    islands: [{ u0: 92, u1: 140, z0: 9.5, z1: lhaW, h: 21 }],
    runwayZ: -4,
    spot: { u: 212, z: -6, name: 'Spot 9' },
    manoeuvres: ['sto', 'vl'],
  },
};

/**
 * Height of the ramp above the flat deck at u, m, and its slope. The ramp's curve is not published
 * (claim qeRampLength): its slope grows as tan(angle)·(x/L)^n from its foot (x = 0, L aft of the lip)
 * to the lip, with n chosen so the lip lands on the published height.
 */
export function rampAt(r: Ramp | null, u: number): { y: number; slope: number } {
  if (!r || u >= r.length) return { y: 0, slope: 0 };
  const t = Math.tan(r.angle), n = (r.length * t) / r.height - 1;
  const k = Math.min(1, (r.length - Math.max(u, 0)) / r.length);
  return { y: r.height * k ** (n + 1), slope: t * k ** n };
}

/** Port and starboard deck edges at u, m (interpolated between the outline stations). */
export function deckEdges(s: ShipSpec, u: number): [number, number] | null {
  const o = s.outline;
  if (u < o[0][0] || u > o[o.length - 1][0]) return null;
  for (let i = 1; i < o.length; i++) {
    if (u <= o[i][0]) {
      const a = o[i - 1], b = o[i], k = (u - a[0]) / (b[0] - a[0]);
      return [a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    }
  }
  return null;
}

/** Short take-off: deck run and speed off the end, relative to the deck (claim stoProfile). */
export const STO = {
  qe: { run: 140, exitSpeed: 60 * KT },
  lha: { run: 180, exitSpeed: 70 * KT },
  /** Nozzle angle as the wheels leave the deck, rad. Illustrative. */
  liftNozzle: 55 * DEG,
  /** Vertical speed the jet settles to as it flies away, m/s, and how long it takes, s. */
  climbRate: 6,
  /** After leaving the deck: the sink-free arc off the ramp levels out over this long, s. */
  arcTime: 3,
  /** Time after leaving the deck at which the conversion back to wing-borne flight starts, s. */
  convertBack: 4,
  /** Nose-up angle of attack gained in the climb, rad. */
  climbAlpha: 6 * DEG,
  /** Time from leaving the deck to the end of the shot, s. */
  awayTime: 14,
  throttle: 1,
};

/** Vertical landing on deck: the apron landing (LANDING in flight.ts) plus a sideways move over the
 *  deck (claim vlDeckProfile). */
export const VL_DECK = {
  /** Clearance from the deck edge to the jet's centreline in the hover alongside, m. */
  alongside: 12,
  /** Average sideways speed over the deck, m/s. */
  sideSpeed: 3,
};

/** Rolling vertical landing (claims srvlTouchdown, srvlStop, srvlProfile). */
export const SRVL = {
  touchdownU: si('srvlTouchdown'),
  stopU: si('srvlStop'),
  closingSpeed: 35 * KT,
  glideSlope: 6 * DEG,
  /** Time on the slope shown before touchdown, s. */
  approachTime: 16,
  /** Nozzle angle in the semi-jetborne approach, rad. Illustrative. */
  nozzle: 60 * DEG,
  /** Nose-up attitude on the approach, rad; it lowers onto the nosewheel after touchdown. */
  pitch: 4 * DEG,
  throttle: { approach: 0.9, down: 0.1 },
  /** Time after stopping to the end of the shot, s. */
  settle: 2.5,
};
