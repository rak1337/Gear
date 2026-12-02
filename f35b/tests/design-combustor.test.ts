import { describe, expect, it } from 'vitest';
import { designFan } from '../src/spec/design/fan';
import { designEngine } from '../src/spec/design/engine';
import { designCore } from '../src/spec/design/core';

const fan = designFan();
const eng = designEngine(fan);
const core = designCore(eng);
const F = fan.F, cyc = fan.cycle, b = core.burner;

describe('combustor sizing', () => {
  it('takes the core flow and burner fuel from the cycle', () => {
    expect(F.v('core.burner.m3')).toBeCloseTo(cyc.st['3'].m, 6);
    expect(F.v('core.burner.fuel')).toBeCloseTo(cyc.fuel.burner, 6);
    expect(F.v('core.burner.fuelEach') * b.injectors.n).toBeCloseTo(cyc.fuel.burner, 6);
  });

  it('holds the gas for a few milliseconds, as a main combustor does', () => {
    const V = F.v('core.burner.V'), rho = cyc.st['3'].pt / (287.05 * cyc.st['3'].Tt);
    expect(F.v('core.burner.tau')).toBeCloseTo((V * rho) / cyc.st['3'].m, 9);
    expect(F.v('core.burner.tau')).toBeGreaterThan(1e-3);
    expect(F.v('core.burner.tau')).toBeLessThan(10e-3);
  });

  it('sizes the liner volume from the annulus it draws', () => {
    const ro = (b.outer.r[0] + b.outer.r[1]) / 2, ri = (b.inner.r[0] + b.inner.r[1]) / 2 + b.inner.t;
    expect(F.v('core.burner.V')).toBeCloseTo(Math.PI * (ro * ro - ri * ri) * (b.x1 - b.x0), 9);
  });

  it('keeps the diffuser case hoop stress under its proof limit at compressor delivery pressure', () => {
    const s = F.v('core.burner.caseSigma');
    expect(s).toBeCloseTo((cyc.st['3'].pt * b.case.r[0]) / b.case.t, 3);
    expect(s).toBeLessThan(F.v('in718.fty') / F.v('core.rule.proof'));
  });

  it('puts the dome ahead of the liners and the injector tips at the dome', () => {
    expect(b.dome.x).toBeCloseTo(b.x0, 9);
    expect(b.injectors.x).toBeLessThan(b.x0);
    expect(b.injectors.rTip).toBeGreaterThan(b.dome.r0);
    expect(b.injectors.rTip).toBeLessThan(b.dome.r1);
  });
});
