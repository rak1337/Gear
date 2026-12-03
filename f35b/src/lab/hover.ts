// The F135 in powered lift: the same cycle run dry, static at sea level, with the LP spool also
// driving the lift fan and part of the bypass air bled to the roll posts. The lift fan's own thrust
// is the published figure (its aerodynamics are not modelled here); the swivel nozzle's and the
// roll posts' thrust come out of the cycle. The roll post bleed is the one fitted number: it is
// solved so each post gives its published thrust.
//
// The engine keeps its hardware. Both turbine nozzles are choked, so m √Tt / pt at each is fixed by
// its throat area; the turbine temperature and the fan pressure ratio are solved to hold both at
// their normal-flight values. The mixer's areas are not held, so its losses are only indicative.

import { runCycle, type CycleInputs, type CycleResult } from './cycle';
import { F135, HOVER } from '../spec/cycle';
import { si } from '../spec/f35b';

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
  /** Swivel nozzle thrust at the ends of the published pressure ratio's rounding, N. */
  band: [number, number];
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

const throat = (r: CycleResult, id: '4' | '45') => (r.st[id].m * Math.sqrt(r.st[id].Tt)) / r.st[id].pt;

/** Hover inputs at overall pressure ratio `opr`, on the turbine throats `base` has in normal flight. */
function onHardware(base: CycleInputs, opr: number): CycleInputs {
  const ref = runCycle({ ...base, mach: 0, altitude: 0, afterburner: false });
  const inp: CycleInputs = { ...hoverInputs(base), opr, fanMode: 'set', throttleRatio: 1, tit: ref.st['4'].Tt, fanPR: ref.fanPR };
  /** Value of `key` that gives throat `id` its normal-flight flow; `sign` is the way the flow moves with it. */
  const solve = (key: 'tit' | 'fanPR', id: '4' | '45', sign: 1 | -1, lo: number, hi: number) => {
    for (let i = 0; i < 26; i++) {
      const mid = (lo + hi) / 2;
      if (sign * (throat(runCycle({ ...inp, [key]: mid }), id) - throat(ref, id)) < 0) lo = mid; else hi = mid;
    }
    inp[key] = (lo + hi) / 2;
  };
  // The two barely affect each other, so two alternating passes settle both.
  for (let pass = 0; pass < 2; pass++) {
    solve('tit', '4', 1, 0.7 * ref.st['4'].Tt, 1.3 * ref.st['4'].Tt);
    solve('fanPR', '45', -1, 0.5 * ref.fanPR, 1.5 * ref.fanPR);
  }
  return inp;
}

function swivelNozzle(inp: CycleInputs) {
  const rollFrac = bleedFor(inp, 2 * si('rollPost'));
  return { rollFrac, cycle: runCycle({ ...inp, rollFrac }) };
}

export function hover(base: CycleInputs = F135()): HoverResult {
  const { rollFrac, cycle } = swivelNozzle(onHardware(base, HOVER.opr));
  const at = (opr: number) => swivelNozzle(onHardware(base, opr)).cycle.gross;
  const band: [number, number] = [at(HOVER.opr - HOVER.oprRound), at(HOVER.opr + HOVER.oprRound)];
  const nozzle = cycle.gross, rollEach = cycle.roll.thrust / 2, liftFan = si('fanThrust');
  return { cycle, rollFrac, nozzle, rollEach, liftFan, total: liftFan + nozzle + 2 * rollEach, band };
}
