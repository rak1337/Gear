import { describe, expect, it } from 'vitest';
import { runCycle } from '../src/lab/cycle';
import { F135 } from '../src/spec/cycle';
import { hover, HOVER } from '../src/lab/hover';
import { si, claim, ROLL_POSTS, rollPostEach } from '../src/spec/f35b';

const LBF = 4.4482216;
const base = runCycle(F135());

describe('LP shaft offtake and roll post bleed in the cycle', () => {
  it('leaves the cycle exactly as it was when both are zero', () => {
    const r = runCycle({ ...F135(), offtake: 0, rollFrac: 0 });
    expect(r.thrust).toBe(base.thrust);
    expect(r.st['5'].pt).toBe(base.st['5'].pt);
    expect(r.roll.m).toBe(0);
    expect(r.roll.thrust).toBe(0);
  });

  it('makes the LP turbine supply the fan and the offtake', () => {
    const P = 10e6, r = runCycle({ ...F135(), offtake: P });
    expect(r.power.lpt).toBeCloseTo((r.power.fan + P) / r.inputs.etaMech, 3);
    expect(r.power.offtake).toBe(P);
    expect(r.st['5'].pt).toBeLessThan(base.st['5'].pt);
  });

  it('takes the roll post air out of the bypass before the mixer and gives it its own thrust', () => {
    const r = runCycle({ ...F135(), rollFrac: 0.2 });
    expect(r.roll.m).toBeCloseTo(0.2 * r.st['13'].m, 9);
    expect(r.st['16'].m).toBeCloseTo(r.st['13'].m - r.roll.m, 9);
    expect(r.roll.thrust).toBeGreaterThan(0);
    expect(r.thrust).toBeCloseTo(r.gross + r.roll.thrust - r.ram, 6);
  });
});

describe('powered lift (hover)', () => {
  const h = hover();

  it('runs dry, static, at sea level, with the powered-lift bypass and pressure ratios', () => {
    const i = h.cycle.inputs;
    expect(i.afterburner).toBe(false);
    expect(i.mach).toBe(0);
    expect(i.altitude).toBe(0);
    expect(i.bpr).toBe(HOVER.bpr);
    expect(i.opr).toBe(HOVER.opr);
    expect(HOVER.bpr).toBeCloseTo(0.51, 9);
    expect(HOVER.opr).toBeCloseTo(29, 9);
    expect(i.offtake).toBe(si('shaftPower'));
  });

  it('reads the published roll post figure as both posts together', () => {
    // 20,000 + 18,000 + 1,950 lbf makes Rolls-Royce's 40,000 lbf total only if 1,950 is the pair.
    expect(ROLL_POSTS.reading).toBe('both');
    expect(ROLL_POSTS.n).toBe(2);
    expect(rollPostEach()).toBeCloseTo(si('rollPost') / 2, 9);
    const sum = si('fanThrust') + si('nozzleLift') + si('rollPost');
    expect(Math.abs(sum / si('liftTotal') - 1)).toBeLessThan(Math.abs((sum + si('rollPost')) / si('liftTotal') - 1));
  });

  it('bleeds just enough bypass air for that thrust, shared between the posts', () => {
    expect(h.rollEach / rollPostEach()).toBeCloseTo(1, 3);
    expect(h.rollFrac).toBeGreaterThan(0);
    expect(h.rollFrac).toBeLessThan(1);
  });

  it('gives the swivel nozzle about the published 18,000 lbf in hover', () => {
    expect(Math.abs(h.nozzle / si('nozzleLift') - 1)).toBeLessThan(0.1);
  });

  it('fits the published swivel nozzle thrust better with that reading than with the per-post one', () => {
    const both = Math.abs(h.nozzle / si('nozzleLift') - 1), per = Math.abs(h.nozzleIfEach / si('nozzleLift') - 1);
    expect(h.nozzleIfEach).toBeLessThan(h.nozzle);
    expect(h.favours).toBe(both <= per ? 'both' : 'each');
    expect(h.favours).toBe('both');
  });

  it('adds up to about the published 40,000 lbf of vertical thrust', () => {
    expect(h.liftFan).toBe(si('fanThrust'));
    expect(h.total).toBeCloseTo(h.liftFan + h.nozzle + 2 * h.rollEach, 6);
    expect(Math.abs(h.total / si('liftTotal') - 1)).toBeLessThan(0.1);
    expect(claim('liftTotal').grade).toBe('official');
    expect(h.total / LBF).toBeGreaterThan(35000);
  });
});
