import { describe, expect, it } from 'vitest';
import { runCycle } from '../src/lab/cycle';
import { F135 } from '../src/spec/cycle';
import { hover, HOVER } from '../src/lab/hover';
import { si, claim } from '../src/spec/f35b';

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

  it('bleeds just enough bypass air for the published roll post thrust, per post', () => {
    expect(h.rollEach / si('rollPost')).toBeCloseTo(1, 3);
    expect(h.rollFrac).toBeGreaterThan(0);
    expect(h.rollFrac).toBeLessThan(1);
  });

  it('gives the swivel nozzle about the published 18,000 lbf in hover', () => {
    expect(Math.abs(h.nozzle / si('nozzleLift') - 1)).toBeLessThan(0.1);
  });

  it('takes the roll post and swivel nozzle figures from the Rolls-Royce datasheet, per post', () => {
    for (const id of ['rollPost', 'nozzleLift']) {
      expect(claim(id).sources).toContain('rr-lift-datasheet');
      expect(claim(id).grade).toBe('official');
    }
    expect(claim('rollPost').shown).toContain('each');
  });

  it('adds up to about the published 40,000 lbf of vertical thrust', () => {
    expect(h.liftFan).toBe(si('fanThrust'));
    expect(h.total).toBeCloseTo(h.liftFan + h.nozzle + 2 * h.rollEach, 6);
    expect(Math.abs(h.total / si('liftTotal') - 1)).toBeLessThan(0.1);
    expect(claim('liftTotal').grade).toBe('official');
    expect(h.total / LBF).toBeGreaterThan(35000);
  });
});

describe('hover on the engine\u2019s own hardware', () => {
  const h = hover();
  // Choked turbine throats: m √Tt / pt is fixed by the metal, whatever the engine is doing.
  const throat = (r: typeof base, id: '4' | '45') => (r.st[id].m * Math.sqrt(r.st[id].Tt)) / r.st[id].pt;

  it('keeps both turbine throats as they are in normal flight', () => {
    for (const id of ['4', '45'] as const) expect(throat(h.cycle, id) / throat(base, id), id).toBeCloseTo(1, 4);
  });

  it('keeps the fan near its normal pressure ratio instead of picking a new one', () => {
    expect(h.cycle.inputs.fanMode).toBe('set');
    expect(Math.abs(h.cycle.fanPR / base.fanPR - 1)).toBeLessThan(0.1);
  });

  it('runs the turbine no hotter than its maximum', () => {
    expect(h.cycle.st['4'].Tt).toBeLessThan(F135().tit);
  });

  it('gives the swivel nozzle thrust across the rounding of the published pressure ratio, which spans the published thrust', () => {
    expect(HOVER.oprRound).toBe(0.5);
    expect(h.band[0]).toBeLessThan(h.nozzle);
    expect(h.band[1]).toBeGreaterThan(h.nozzle);
    expect(h.band[0]).toBeLessThan(si('nozzleLift'));
    expect(h.band[1]).toBeGreaterThan(si('nozzleLift'));
  });
});
