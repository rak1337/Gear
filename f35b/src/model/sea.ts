// The three ways on and off a ship, as timed paths in deck coordinates (see src/spec/sea.ts): the
// short take-off (off the ski-jump on Queen Elizabeth, off the bow on America), the vertical landing
// on deck, and the rolling vertical landing. Their figures are illustrative except where a claim says
// otherwise: the ramp, the SRVL touchdown and stop points, and the nozzle's swivel rate.

import { si } from '../spec/f35b';
import { SHIP, SRVL, STO, VL_DECK, deckEdges, rampAt, type Manoeuvre, type Ship } from '../spec/sea';
import { LANDING } from '../spec/flight';
import { landingPose, LANDING_TIMES } from './landing';
import { conversionPose, SEQUENCE, type ConversionPose } from './conversion';
import { MAX_DEFLECTION } from './swivel';

export type SeaPhase =
  | 'roll' | 'ramp' | 'airborne' | 'away'
  | 'approach' | 'alongside' | 'across' | 'hover' | 'descending' | 'down'
  | 'slope' | 'rolling' | 'stopped';

export interface SeaPose {
  /** Distance of the jet's pivot aft of the bow, m (negative once past it). */
  u: number;
  /** Out from the centreline, starboard +, m. */
  z: number;
  /** Wheel height above the flat flight deck, m. */
  y: number;
  /** Nose-up attitude, rad. */
  pitch: number;
  conv: ConversionPose;
  throttle: number;
  phase: SeaPhase;
}

const clamp01 = (u: number) => Math.max(0, Math.min(1, u));
const smooth = (u: number) => { const k = clamp01(u); return k * k * (3 - 2 * k); };
const swivelRate = MAX_DEFLECTION / si('swivelTime');

// ---- Short take-off --------------------------------------------------------------------------------

interface Track { h: number; lift: number; u: number[]; y: number[]; vh: number[]; vy: number[] }
const H = 1 / 240;
/** Climb-rate blend once off the deck: from the ramp's throw (or level) to a steady climb. */
const CLIMB_BLEND = 4;
/** Floor on the vertical speed at the top of the arc off the ramp, m/s: the jet does not sink. */
const ARC_FLOOR = 1;

/** The take-off integrated once per ship: along the deck at a steady acceleration (speed along the
 *  surface, so the ramp's curve costs a little horizontal speed), then off the bow. */
function stoTrack(ship: Ship): Track {
  const sp = SHIP[ship], s = STO[ship];
  const a = s.exitSpeed ** 2 / (2 * s.run);
  const u: number[] = [], y: number[] = [], vh: number[] = [], vy: number[] = [];
  let cu = s.run, cy = 0, speed = 0, h = 0, v0y = 0, lift = -1;
  for (let i = 0; ; i++) {
    const t = i * H;
    if (lift < 0) {
      const r = rampAt(sp.ramp, cu), c = 1 / Math.hypot(1, r.slope);
      u.push(cu); y.push(r.y); vh.push(speed * c); vy.push(speed * c * r.slope);
      speed += a * H;
      cu -= speed * c * H;
      if (cu < 0) {
        lift = t + H;
        const l = rampAt(sp.ramp, 0);
        cy = l.y;
        h = speed / Math.hypot(1, l.slope);
        v0y = h * l.slope;
      }
      continue;
    }
    const tau = t - lift;
    if (tau > STO.awayTime + 1) break;
    // Off the deck: the ramp's throw eases to a small climb over the arc (a level start eases up to
    // it), then the climb builds to its steady rate.
    const v = tau < STO.arcTime
      ? v0y + (ARC_FLOOR - v0y) * smooth(tau / STO.arcTime)
      : ARC_FLOOR + (STO.climbRate - ARC_FLOOR) * smooth((tau - STO.arcTime) / CLIMB_BLEND);
    u.push(cu); y.push(cy); vh.push(h); vy.push(v);
    h += a * H;
    cu -= h * H;
    cy += v * H;
  }
  return { h: H, lift, u, y, vh, vy };
}
const tracks = new Map<Ship, Track>();
const track = (s: Ship) => tracks.get(s) ?? tracks.set(s, stoTrack(s)).get(s)!;

function stoPose(ship: Ship, t: number): SeaPose {
  const tr = track(ship), sp = SHIP[ship];
  const f = Math.max(0, Math.min(tr.u.length - 1.000001, t / tr.h)), i = Math.floor(f), k = f - i;
  const lerp = (a: number[]) => a[i] + (a[i + 1] - a[i]) * k;
  const u = lerp(tr.u), y = lerp(tr.y), vh = lerp(tr.vh), vy = lerp(tr.vy);
  const tau = t - tr.lift;
  if (tau < 0) {
    const r = rampAt(sp.ramp, u);
    // Doors open and the fan running from the start; the nozzle reaches its lift-off angle as the
    // wheels leave the deck, at the published swivel rate.
    const nozzle = Math.max(0, Math.min(STO.liftNozzle, STO.liftNozzle + swivelRate * tau));
    return {
      u, z: sp.runwayZ, y: r.y, pitch: Math.atan(r.slope), conv: { doors: 1, nozzle, liftFan: 1 }, throttle: STO.throttle,
      phase: sp.ramp && u < sp.ramp.length ? 'ramp' : 'roll',
    };
  }
  const c = conversionPose(Math.max(0, SEQUENCE.total - Math.max(0, tau - STO.convertBack)));
  const conv = { ...c, nozzle: Math.min(c.nozzle, STO.liftNozzle) };
  return {
    u, z: sp.runwayZ, y, pitch: Math.atan2(vy, vh) + STO.climbAlpha * smooth(tau / STO.arcTime), conv, throttle: STO.throttle,
    phase: tau < STO.convertBack + SEQUENCE.total ? 'airborne' : 'away',
  };
}

// ---- Vertical landing on deck ----------------------------------------------------------------------

/** Pause in the hover alongside before moving across, s. */
const ALONGSIDE_HOLD = 1;
function vlGeometry(ship: Ship) {
  const sp = SHIP[ship];
  const zA = deckEdges(sp, sp.spot.u)![0] - VL_DECK.alongside;
  return { zA, across: Math.abs(sp.spot.z - zA) / VL_DECK.sideSpeed };
}

function vlPose(ship: Ship, t: number): SeaPose {
  const sp = SHIP[ship], { zA, across } = vlGeometry(ship);
  const hover = LANDING_TIMES.hover;
  let lt = t, z = zA, phase: SeaPhase;
  if (t < hover) phase = 'approach';
  else if (t < hover + ALONGSIDE_HOLD) { lt = hover; phase = 'alongside'; }
  else if (t < hover + ALONGSIDE_HOLD + across) {
    lt = hover;
    z = zA + (sp.spot.z - zA) * smooth((t - hover - ALONGSIDE_HOLD) / across);
    phase = 'across';
  } else {
    lt = t - ALONGSIDE_HOLD - across;
    z = sp.spot.z;
    phase = 'hover';
  }
  const p = landingPose(lt);
  if (phase === 'hover' && p.phase !== 'hover') phase = p.phase === 'down' ? 'down' : 'descending';
  return { u: sp.spot.u - p.x, z, y: p.y, pitch: p.pitch, conv: conversionPose(p.conv), throttle: p.throttle, phase };
}

// ---- Rolling vertical landing ----------------------------------------------------------------------

const srvlBrake = SRVL.closingSpeed ** 2 / (2 * (SRVL.touchdownU - SRVL.stopU));
const srvlStopTime = SRVL.closingSpeed / srvlBrake;

function srvlPose(ship: Ship, t: number): SeaPose {
  const sp = SHIP[ship];
  const conv = { doors: 1, nozzle: SRVL.nozzle, liftFan: 1 };
  if (t < SRVL.approachTime) {
    const d = SRVL.closingSpeed * (SRVL.approachTime - t);
    return { u: SRVL.touchdownU + d, z: sp.runwayZ, y: d * Math.tan(SRVL.glideSlope), pitch: SRVL.pitch, conv, throttle: SRVL.throttle.approach, phase: 'slope' };
  }
  const tau = t - SRVL.approachTime;
  const s = Math.min(tau, srvlStopTime);
  const u = SRVL.touchdownU - (SRVL.closingSpeed * s - (srvlBrake * s * s) / 2);
  const after = Math.max(0, tau - srvlStopTime);
  return {
    u, z: sp.runwayZ, y: 0, pitch: SRVL.pitch * (1 - smooth(tau)), conv,
    throttle: SRVL.throttle.approach + (SRVL.throttle.down - SRVL.throttle.approach) * smooth(after / SRVL.settle),
    phase: tau < srvlStopTime ? 'rolling' : 'stopped',
  };
}

// ----------------------------------------------------------------------------------------------------

export function seaTimes(ship: Ship, m: Manoeuvre): { end: number } {
  if (m === 'sto') return { end: track(ship).lift + STO.awayTime };
  if (m === 'vl') return { end: LANDING_TIMES.end + ALONGSIDE_HOLD + vlGeometry(ship).across };
  return { end: SRVL.approachTime + srvlStopTime + SRVL.settle };
}

/** The jet's pose t s into a manoeuvre. Times past the end hold the last pose. */
export function seaPose(ship: Ship, m: Manoeuvre, t: number): SeaPose {
  const e = seaTimes(ship, m).end, c = Math.max(0, Math.min(t, e));
  return m === 'sto' ? stoPose(ship, c) : m === 'vl' ? vlPose(ship, c) : srvlPose(ship, c);
}

/** Hover height of the vertical landing, for framing. */
export const SEA_HOVER = LANDING.hoverHeight;
