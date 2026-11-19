// The vertical landing as a timed path: slow down over the last few hundred feet while converting,
// stop in a hover over the pad, then sink onto it. All the numbers are illustrative (LANDING, the
// 'landingProfile' claim); only the conversion inside it runs on published timing.

import { LANDING as L } from '../spec/flight';
import { SEQUENCE } from './conversion';

export type LandingPhase = 'converting' | 'decelerating' | 'hover' | 'descending' | 'down';

export interface LandingPose {
  /** Along-track position of the aircraft relative to where it rests on the pad, m (forward +). */
  x: number;
  /** Height above its resting position, m. */
  y: number;
  /** Nose-up attitude, rad. */
  pitch: number;
  /** Conversion clock, s, for conversionPose. */
  conv: number;
  throttle: number;
  phase: LandingPhase;
}

// Descent: ramp up to the steady sink, hold it, then ease to the touchdown rate over the flare.
const rampDrop = (L.descentRate * L.rampTime) / 2;
const flareTime = (2 * L.flareHeight) / (L.descentRate + L.touchdownRate);
const steadyTime = (L.hoverHeight - rampDrop - L.flareHeight) / L.descentRate;

const hover = L.approachTime;
const descent = hover + L.hoverHold;
const touchdown = descent + L.rampTime + steadyTime + flareTime;
export const LANDING_TIMES = { hover, descent, touchdown, end: touchdown + L.settle };

/** Distance covered while slowing: x = −D(1−u)³ starts at the approach speed and ends at rest. */
const approachDistance = (L.approachSpeed * L.approachTime) / 3;

const clamp01 = (u: number) => Math.max(0, Math.min(1, u));
const smooth = (u: number) => u * u * (3 - 2 * u);

function drop(t: number): number {
  const r = L.descentRate, rt = L.touchdownRate;
  if (t <= 0) return 0;
  if (t < L.rampTime) return (r * t * t) / (2 * L.rampTime);
  t -= L.rampTime;
  if (t < steadyTime) return rampDrop + r * t;
  t = Math.min(t - steadyTime, flareTime);
  const a = (r - rt) / flareTime;
  return Math.min(L.hoverHeight, rampDrop + r * steadyTime + r * t - (a * t * t) / 2);
}

export function landingPose(t: number): LandingPose {
  const u = clamp01(t / L.approachTime);
  const x = t >= hover ? 0 : -approachDistance * (1 - u) ** 3;
  const y = t >= touchdown ? 0 : L.hoverHeight - drop(t - descent);
  let pitch: number;
  if (t < hover) pitch = L.pitch.approach + (L.pitch.hover - L.pitch.approach) * smooth(u);
  else if (t >= touchdown) pitch = 0;
  else pitch = L.pitch.hover * clamp01(y / L.flareHeight);
  let throttle: number;
  if (t < hover) throttle = L.throttle.approach + (L.throttle.hover - L.throttle.approach) * smooth(u);
  else if (t < touchdown) throttle = L.throttle.hover;
  else throttle = L.throttle.hover + (L.throttle.down - L.throttle.hover) * smooth(clamp01((t - touchdown) / L.settle));
  const phase: LandingPhase = t < SEQUENCE.total ? 'converting' : t < hover ? 'decelerating'
    : t < descent ? 'hover' : t < touchdown ? 'descending' : 'down';
  return { x, y, pitch, conv: Math.min(Math.max(t, 0), SEQUENCE.total), throttle, phase };
}
