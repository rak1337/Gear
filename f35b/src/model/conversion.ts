// The CTOL-to-STOVL conversion as a timed sequence. The nozzle swivel time is published (2.5 s for
// 95°, the 'swivelTime' claim). The order of the other steps follows public descriptions (doors
// open, the clutch engages the lift fan, the nozzle swings down); their exact timings are not
// published and are illustrative.

import { si } from '../spec/f35b';
import { MAX_DEFLECTION } from './swivel';

const swivelTime = si('swivelTime');

export const SEQUENCE = {
  /** Lift fan door and auxiliary inlet doors, s. */
  doors: [0, 0.9] as const,
  /** Clutch engages and the lift fan spins up, s. */
  liftFan: [0.6, 1.8] as const,
  nozzleStart: 0.7,
  total: 0.7 + swivelTime,
};

export interface ConversionPose {
  /** 0 closed, 1 open. */
  doors: number;
  /** Nozzle deflection, rad. */
  nozzle: number;
  /** 0 disengaged, 1 driving. */
  liftFan: number;
}

const ramp = (t: number, a: number, b: number) => Math.max(0, Math.min(1, (t - a) / (b - a)));
const smooth = (u: number) => u * u * (3 - 2 * u);

/** Pose at time t (s) after the start of conversion. Run it backwards in time to convert back. */
export function conversionPose(t: number): ConversionPose {
  return {
    doors: smooth(ramp(t, ...SEQUENCE.doors)),
    // The 3BSM drives at a steady rate between its stops.
    nozzle: MAX_DEFLECTION * ramp(t, SEQUENCE.nozzleStart, SEQUENCE.nozzleStart + swivelTime),
    liftFan: smooth(ramp(t, ...SEQUENCE.liftFan)),
  };
}
