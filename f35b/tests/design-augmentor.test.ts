import { describe, expect, it } from 'vitest';
import { designFan } from '../src/spec/design/fan';
import { designEngine } from '../src/spec/design/engine';
import { designCore } from '../src/spec/design/core';

const fan = designFan();
const eng = designEngine(fan);
const core = designCore(eng);
const F = fan.F, cyc = fan.cycle, a = core.aug, n = core.nozzle;

describe('augmentor and nozzle sizing', () => {
  it('shares the afterburner fuel among the spray rings', () => {
    expect(F.v('core.aug.fuel')).toBeCloseTo(cyc.fuel.afterburner, 6);
    expect(F.v('core.aug.fuelRing') * a.sprays.r.length).toBeCloseTo(cyc.fuel.afterburner, 6);
  });

  it('runs the mixed flow slowly enough to hold a flame', () => {
    const s = cyc.st['6'], rho = s.pt / (287.05 * s.Tt), A = Math.PI * F.v('core.aug.r7') ** 2;
    expect(F.v('core.aug.V')).toBeCloseTo(s.m / (rho * A), 6);
    expect(F.v('core.aug.V')).toBeLessThan(250);
  });

  it('blocks a typical share of the duct with the flameholder gutters', () => {
    const g = a.gutters, A = Math.PI * F.v('core.aug.r7') ** 2;
    expect(F.v('core.aug.blockage')).toBeCloseTo((g.n * g.w * (g.r1 - g.r0)) / A, 9);
    expect(F.v('core.aug.blockage')).toBeGreaterThan(0.1);
    expect(F.v('core.aug.blockage')).toBeLessThan(0.5);
  });

  it('opens the nozzle from throat to exit', () => {
    expect(F.v('core.noz.A8')).toBeCloseTo(Math.PI * n.conv.r1 ** 2, 9);
    expect(F.v('core.noz.A9')).toBeCloseTo(Math.PI * n.div.r1 ** 2, 9);
    expect(F.v('core.noz.ratio')).toBeCloseTo(F.v('core.noz.A9') / F.v('core.noz.A8'), 9);
    expect(F.v('core.noz.ratio')).toBeGreaterThanOrEqual(1);
  });

  it('keeps the augmentor case under its proof limit at mixed-stream pressure', () => {
    const s = F.v('core.aug.caseSigma');
    expect(s).toBeCloseTo((cyc.st['6'].pt * a.case.r[0]) / a.case.t, 3);
    expect(s).toBeLessThan(F.v('ti.fty') / F.v('core.rule.proof'));
  });
});
