import { describe, expect, it } from 'vitest';
import { designFan } from '../src/spec/design/fan';
import { designEngine } from '../src/spec/design/engine';
import { designLift, swivelExit } from '../src/spec/design/lift';
import { si, rollPostEach } from '../src/spec/f35b';

const fan = designFan();
const eng = designEngine(fan);
const L = designLift(eng);
const F = fan.F;

describe('lift fan', () => {
  it('is the published diameter, two counter-rotating stages', () => {
    expect(2 * L.fan.rt).toBeCloseTo(si('fanDia'), 9);
    expect(F.get('lift.fan.D').grade).toBe('official');
    expect(L.fan.stages.map((s) => s.spin)).toEqual([1, -1]);
    expect(L.fan.stages[1].y1).toBeLessThan(L.fan.stages[0].y0);
  });

  it('turns at its tip-speed rule and gears down from the LP spool', () => {
    expect(L.fan.omega).toBeCloseTo(F.v('lift.rule.tip') / L.fan.rt, 9);
    expect(F.v('lift.gear.ratio')).toBeCloseTo(fan.omega / L.fan.omega, 9);
    expect(F.v('lift.gear.ratio')).toBeGreaterThan(1);
  });

  it('turns the published shaft power into the published thrust with a believable figure of merit', () => {
    const FM = F.v('lift.FM'), T = si('fanThrust'), P = si('shaftPower'), A = Math.PI * L.fan.rt ** 2 * (1 - F.v('lift.rule.hubTip') ** 2);
    expect(FM).toBeCloseTo(T ** 1.5 / (P * Math.sqrt(2 * F.v('lift.rho0') * A)), 9);
    expect(FM).toBeGreaterThan(0.3);
    expect(FM).toBeLessThan(1);
  });

  it('never gives the two rotors the same blade count', () => {
    const [a, b] = L.fan.stages;
    expect(a.Z).not.toBe(b.Z);
    for (const s of L.fan.stages) expect(s.Z).toBeGreaterThan(12);
  });
});

describe('drive', () => {
  it('sizes the driveshaft tube for its torque at the shear limit', () => {
    const T = F.v('lift.shaft.T'), s = L.shaft, k = s.ri / s.ro;
    expect(T).toBeCloseTo(si('shaftPower') / fan.omega, 6);
    const tau = (2 * T * s.ro) / (Math.PI * (s.ro ** 4 - s.ri ** 4));
    expect(tau).toBeCloseTo(F.v('ti.fsu') / F.v('lift.rule.proof'), -3);
    expect(k).toBeCloseTo(F.v('lift.rule.tube'), 9);
  });

  it('stacks enough clutch faces to carry the torque with margin', () => {
    const c = L.clutch, faceT = F.v('lift.rule.mu') * F.v('lift.rule.clutchP') * Math.PI * (c.ro ** 2 - c.ri ** 2) * ((c.ro + c.ri) / 2);
    expect(c.faces * faceT).toBeGreaterThanOrEqual(F.v('lift.shaft.T') * F.v('lift.rule.proof'));
    expect((c.faces - 1) * faceT).toBeLessThan(F.v('lift.shaft.T') * F.v('lift.rule.proof'));
    expect(c.plates).toBe(Math.ceil(c.faces / 2));
  });

  it('splits the gearbox output between the two rotors', () => {
    expect(F.v('lift.gear.Qeach') * 2 * L.fan.omega).toBeCloseTo(si('shaftPower'), 3);
  });
});

describe('three-bearing swivel', () => {
  it('turns the duct through the published angle with both oblique bearings at the cut angle', () => {
    const d = swivelExit(L.swivel.alpha);
    expect(Math.atan2(-d[1], d[0])).toBeCloseTo(si('swivel'), 9);
    expect(L.swivel.alpha).toBeGreaterThan(0);
    expect(L.swivel.alpha).toBeLessThan(Math.PI / 4);
  });

  it('makes the middle segment a wedge with a flange’s width left on its short side', () => {
    const { j, r, alpha } = L.swivel;
    expect(j[2] - j[1] - 2 * r * Math.tan(alpha)).toBeCloseTo(2 * F.v('lift.rule.flange'), 9);
    expect(F.v('lift.swivel.seg')).toBeCloseTo(j[2] - j[1], 9);
  });

  it('runs the bearings in order along the duct', () => {
    const j = L.swivel.j;
    expect(j[0]).toBeLessThan(j[1]);
    expect(j[1]).toBeLessThan(j[2]);
  });
});

describe('roll posts', () => {
  it('sizes each post nozzle to give its share of the published thrust from bypass air', () => {
    const r = L.rollPost;
    expect(r.A * (r.rho * r.V ** 2) + r.A * (r.p - r.p0)).toBeCloseTo(rollPostEach(), 3);
    expect(F.v('lift.roll.Teach')).toBeCloseTo(rollPostEach(), 6);
    expect(F.get('lift.roll.A').grade).toBe('approx');
    expect(F.get('lift.roll.T').grade).toBe('analyst');
  });
});

describe('grades', () => {
  it('grades anything resting on a rule or a fitted value as approximate', () => {
    for (const id of ['lift.vab.depth', 'lift.swivel.alpha', 'lift.FM', 'lift.shaft.ro', 'lift.clutch.plates', 'lift.gear.ratio']) expect(F.get(id).grade, id).toBe('approx');
  });
});
