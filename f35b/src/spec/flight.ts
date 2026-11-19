// The vertical landing as the viewer flies it. None of these figures is published: the procedure
// is in the flight manual, which is not public (the 'landingProfile' claim). They are chosen to look
// plausible and to fit the apron; the conversion inside the approach runs on its published timing.

import { UNITS } from './f35b';

const KT = 1852 / 3600;

export const LANDING = {
  /** Speed when the sequence starts, m/s (30 kt). */
  approachSpeed: 30 * KT,
  /** Time to slow from the approach speed to a hover over the pad, s. */
  approachTime: 11,
  /** Wheel height above the pad in the hover, m (about 50 ft). */
  hoverHeight: 15,
  /** How long the hover is held before the descent, s. */
  hoverHold: 3,
  /** Steady sink rate, m/s, reached over `rampTime` s. */
  descentRate: 1.5,
  rampTime: 1.2,
  /** Over the last `flareHeight` m the sink eases to the touchdown rate, m/s. */
  flareHeight: 3,
  touchdownRate: 0.5,
  /** Engine spools back to idle after touchdown, s. */
  settle: 2.5,
  /** Nose-up attitude, rad: slowing down, and in the hover. It levels on the gear. */
  pitch: { approach: 5 * UNITS.DEG, hover: 2 * UNITS.DEG },
  /** Nominal throttle in each phase (0 to 1); part-power figures are not published. */
  throttle: { approach: 0.85, hover: 0.95, down: 0.1 },
};
