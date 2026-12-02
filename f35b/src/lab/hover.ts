// The F135 in powered lift: the same cycle run dry, static at sea level, with the LP spool also
// driving the lift fan and part of the bypass air bled to the roll posts. The lift fan's own thrust
// is the published figure (its aerodynamics are not modelled here); the swivel nozzle's and the
// roll posts' thrust come out of the cycle. The roll post bleed is the one fitted number: it is
// solved so the posts give the published roll post thrust, read as the pair (ROLL_POSTS).

import { runCycle, type CycleInputs, type CycleResult } from './cycle';
import { F135, HOVER } from '../spec/cycle';
import { si, rollPostEach, ROLL_POSTS } from '../spec/f35b';

export { HOVER };

export interface HoverResult {
  cycle: CycleResult;
  /** Fraction of the bypass air bled to the roll posts. */
  rollFrac: number;
  /** Vertical thrusts, N: swivel nozzle, one roll post, lift fan (published), all together. */
  nozzle: number;
  rollEach: number;
  liftFan: number;
  total: number;
  /** The swivel nozzle's thrust if the published roll post figure were per post instead, N. */
  nozzleIfEach: number;
  /** Which reading of the roll post figure brings the swivel nozzle closer to its published thrust. */
  favours: 'each' | 'both';
}

export function hoverInputs(base: CycleInputs = F135()): CycleInputs {
  return { ...base, mach: 0, altitude: 0, afterburner: false, bpr: HOVER.bpr, opr: HOVER.opr, offtake: si('shaftPower'), rollFrac: 0 };
}

/** Bleed fraction that gives the two roll posts `want` newtons together. */
function bleedFor(inp: CycleInputs, want: number): number {
  let lo = 0, hi = 0.95;
  for (let i = 0; i < 60 && hi - lo > 1e-9; i++) {
    const mid = (lo + hi) / 2;
    if (runCycle({ ...inp, rollFrac: mid }).roll.thrust < want) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

export function hover(base: CycleInputs = F135()): HoverResult {
  const inp = hoverInputs(base);
  const n = ROLL_POSTS.n;
  const rollFrac = bleedFor(inp, n * rollPostEach()), cycle = runCycle({ ...inp, rollFrac });
  const nozzle = cycle.gross, rollEach = cycle.roll.thrust / n, liftFan = si('fanThrust');
  const nozzleIfEach = runCycle({ ...inp, rollFrac: bleedFor(inp, n * si('rollPost')) }).gross;
  const off = (t: number) => Math.abs(t / si('nozzleLift') - 1);
  const favours = off(nozzle) <= off(nozzleIfEach) ? 'both' : 'each';
  return { cycle, rollFrac, nozzle, rollEach, liftFan, total: liftFan + nozzle + n * rollEach, nozzleIfEach, favours };
}
