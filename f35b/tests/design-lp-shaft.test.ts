import { describe, expect, it } from 'vitest';
import { designFan } from '../src/spec/design/fan';
import { designEngine } from '../src/spec/design/engine';
import { designCore } from '../src/spec/design/core';
import { sheets } from '../src/blueprint/sheets';

const fan = designFan();
const eng = designEngine(fan);
const core = designCore(eng);
const F = fan.F;
const s = eng.lpShaft;
const mod = (id: string) => eng.modules.find((m) => m.id === id)!;

describe('LP shaft rotordynamics', () => {
  it('carries the shaft on the fan ball bearing, an intershaft bearing under the HP turbine and a rear bearing in the exhaust case', () => {
    const b2 = fan.bearings.find((b) => b.kind === 'ball')!;
    expect(s.bearings.map((b) => b.id)).toEqual(['B2', 'B4', 'B5']);
    expect(s.bearings[0].x).toBeCloseTo(b2.x, 9);
    const hpt = mod('hpt'), tec = mod('tec');
    expect(s.bearings[1].x).toBeGreaterThanOrEqual(hpt.x0);
    expect(s.bearings[1].x).toBeLessThanOrEqual(hpt.x1);
    expect(s.bearings[2].x).toBeGreaterThan(tec.x0);
    expect(s.bearings[2].x).toBeLessThan(tec.x1);
    expect(F.v('eng.B4.x')).toBeCloseTo(s.bearings[1].x, 9);
    expect(F.v('eng.B5.x')).toBeCloseTo(s.bearings[2].x, 9);
  });

  it('measures each span between bearings and checks the longer one', () => {
    const [a, b, c] = s.bearings.map((q) => q.x);
    expect(F.v('eng.lpShaft.L1')).toBeCloseTo(b - a, 9);
    expect(F.v('eng.lpShaft.L2')).toBeCloseTo(c - b, 9);
    expect(F.v('eng.lpShaft.L')).toBeCloseTo(Math.max(b - a, c - b), 9);
  });

  it('computes the first bending critical of the longer span as a pinned-pinned tube', () => {
    const L = F.v('eng.lpShaft.L'), E = F.v('in718.E'), rho = F.v('in718.rho');
    const I = (Math.PI / 4) * (s.ro ** 4 - s.ri ** 4), A = Math.PI * (s.ro ** 2 - s.ri ** 2);
    expect(s.omegaC).toBeCloseTo((Math.PI / L) ** 2 * Math.sqrt((E * I) / (rho * A)), 3);
    expect(F.v('eng.lpShaft.omegaC')).toBeCloseTo(s.omegaC, 6);
  });

  it('keeps the first critical above the maximum speed by the separation margin', () => {
    const margin = F.v('eng.rule.critMargin');
    expect(margin).toBeGreaterThanOrEqual(1.2);
    expect(F.v('eng.lpShaft.ratio')).toBeCloseTo(s.omegaC / F.v('fan.omegaMax'), 9);
    expect(F.v('eng.lpShaft.ratio')).toBeGreaterThanOrEqual(margin - 1e-9);
  });

  it('sizes the tube behind the fan for torque or stiffness, whichever needs more', () => {
    const k = F.v('shaftRatio'), L = F.v('eng.lpShaft.L'), E = F.v('in718.E'), rho = F.v('in718.rho');
    const wReq = F.v('eng.rule.critMargin') * F.v('fan.omegaMax');
    const roStiff = (2 * wReq * (L / Math.PI) ** 2) / (Math.sqrt(E / rho) * Math.sqrt(1 + k * k));
    expect(F.v('eng.lpShaft.roStiff')).toBeCloseTo(roStiff, 9);
    expect(s.ro).toBeCloseTo(Math.max(fan.shaft.ro, roStiff), 9);
    expect(s.ri).toBeCloseTo(k * s.ro, 9);
    expect(F.v('eng.lpShaft.ro')).toBeCloseTo(s.ro, 9);
  });

  it('grades the result as an estimate', () => {
    for (const id of ['eng.lpShaft.ro', 'eng.lpShaft.omegaC', 'eng.lpShaft.ratio']) expect(F.get(id).grade, id).toBe('approx');
  });

  it('runs the core LP shaft at that size, clear of every core disc bore', () => {
    expect(core.shafts.lp.ro).toBeCloseTo(s.ro, 9);
    expect(core.shafts.lp.ri).toBeCloseTo(s.ri, 9);
    expect(core.shafts.lp.x1).toBeGreaterThanOrEqual(s.bearings[2].x);
    for (const d of core.discs) {
      expect(d.boreIn, d.row).toBeGreaterThan(s.ro);
      expect(d.rimIn, d.row).toBeGreaterThan(d.webIn);
    }
  });

  it('no longer calls the critical speed a problem on the GA sheet', () => {
    const ga = sheets().find((q) => q.id === 'GA-01')!;
    expect(JSON.stringify(ga)).not.toContain('to be moved');
  });
});
