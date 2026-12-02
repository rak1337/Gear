import { describe, expect, it } from 'vitest';
import { runCycle } from '../src/lab/cycle';
import { F135, inputSpec, TARGETS } from '../src/spec/cycle';
import { designFan } from '../src/spec/design/fan';
import { si } from '../src/spec/f35b';

const rel = (a: number, b: number) => Math.abs(a / b - 1);

describe('throttle ratio (Mattingly, ch. 8)', () => {
  it('reads the published 3,600 °F as the maximum turbine inlet temperature', () => {
    expect(inputSpec('tit').value).toBeCloseTo(2260, 6);
    expect(inputSpec('tit').grade).toBe('analyst');
    expect(inputSpec('tit').sources).toContain('wiki-f135');
  });

  it('gives a fighter-typical throttle ratio, graded as an estimate', () => {
    const s = inputSpec('throttleRatio');
    expect(s.value).toBeCloseTo(1.1, 9);
    expect(s.value).toBeGreaterThanOrEqual(1);
    expect(s.value).toBeLessThanOrEqual(1.2);
    expect(s.grade).toBe('approx');
    expect(s.sources).toContain('mattingly');
  });

  it('runs below the maximum while the inlet is colder than the throttle ratio allows', () => {
    const r = runCycle(F135()), i = r.inputs;
    const theta0 = r.st['0'].Tt / 288.15;
    expect(theta0).toBeCloseTo(1, 9);
    expect(r.st['4'].Tt).toBeCloseTo((i.tit * theta0) / i.throttleRatio, 6);
  });

  it('reaches the maximum once θ0 passes the throttle ratio, and never exceeds it', () => {
    const fast = runCycle({ ...F135(), mach: 0.9 });
    expect(fast.st['0'].Tt / 288.15).toBeGreaterThan(fast.inputs.throttleRatio);
    expect(fast.st['4'].Tt).toBeCloseTo(fast.inputs.tit, 6);
  });

  it('leaves the cycle at the maximum with a throttle ratio of one at sea level', () => {
    const r = runCycle({ ...F135(), throttleRatio: 1 });
    expect(r.st['4'].Tt).toBeCloseTo(r.inputs.tit, 6);
  });
});

describe('nozzle gross thrust coefficient', () => {
  it('is a textbook estimate a little under one', () => {
    const s = inputSpec('cfg');
    expect(s.value).toBeCloseTo(0.98, 9);
    expect(s.grade).toBe('approx');
    expect(s.sources).toContain('mattingly');
  });

  it('scales the main nozzle’s gross thrust only', () => {
    const one = runCycle({ ...F135(), cfg: 1 }), r = runCycle(F135());
    expect(r.gross).toBeCloseTo(r.inputs.cfg * one.gross, 6);
    expect(r.st['9'].V!).toBeCloseTo(one.st['9'].V!, 9);
  });
});

describe('calibration with the throttle ratio', () => {
  const dry = runCycle(F135()), wet = runCycle({ ...F135(), afterburner: true });

  it('lands full afterburner on the published figure', () => {
    expect(rel(wet.thrust, TARGETS.wet.value)).toBeLessThan(0.005);
  });

  it('lands military power on the published figure too', () => {
    expect(rel(dry.thrust, TARGETS.dry.value)).toBeLessThan(0.01);
    expect(rel(wet.thrust / dry.thrust, TARGETS.wet.value / TARGETS.dry.value)).toBeLessThan(0.01);
  });

  it('keeps the afterburner short of stoichiometric', () => {
    expect(wet.warnings.map((w) => w.code)).not.toContain('stoich');
  });

  it('sizes the fan close to the published 43 in inlet', () => {
    expect(rel(2 * designFan().rt, si('engInlet'))).toBeLessThan(0.01);
  });

  it('brings the matched fan pressure ratio down from about 6', () => {
    expect(dry.fanPR).toBeLessThan(5.5);
  });
});
