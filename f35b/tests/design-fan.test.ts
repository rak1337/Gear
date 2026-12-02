import { describe, expect, it } from 'vitest';
import { designFan } from '../src/spec/design/fan';
import { si } from '../src/spec/f35b';
import { sourceById } from '../src/spec/sources';

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const fan = designFan();
const F = fan.F;

describe('fan module sizing', () => {
  it('sizes the fan to within 5 % of the published inlet diameter', () => {
    expect(Math.abs(2 * fan.rt / si('engInlet') - 1)).toBeLessThan(0.05);
  });
  it('runs the first rotor tip at the design tip speed', () => {
    expect(fan.omega * fan.rt).toBeCloseTo(F.v('tipSpeed'), 6);
    expect(fan.rpm).toBeGreaterThan(8000);
    expect(fan.rpm).toBeLessThan(10500);
  });
  it('does the fan work the cycle asks for', () => {
    // Mass-averaged work over the three rotors equals the cycle's fan power per kilogram.
    const w = fan.rotors.reduce((a, r) => a + r.work, 0);
    expect(w * F.v('cyc.m') / F.v('cyc.Pfan')).toBeCloseTo(1, 6);
  });
  it('has three stages, rotors and stators alternating, front to back', () => {
    expect(fan.rows.map((r) => r.id)).toEqual(['IGV', 'R1', 'S1', 'R2', 'S2', 'R3', 'S3']);
    for (let i = 1; i < fan.rows.length; i++) expect(fan.rows[i].x0).toBeGreaterThan(fan.rows[i - 1].x1);
    expect(fan.rotors[0].x0).toBeCloseTo(0, 9);
  });
  it('closes the annulus as the air is compressed', () => {
    for (let i = 1; i < fan.rotors.length; i++) expect(fan.rotors[i].rh0).toBeGreaterThan(fan.rotors[i - 1].rh0);
    for (const r of fan.rotors) expect(r.rh1).toBeGreaterThan(r.rh0);
  });
  it('keeps every section inside the diffusion limits', () => {
    for (const r of fan.rows) for (const s of r.sections) {
      const lim = r.kind === 'rotor' ? F.v('dfRotor') : F.v('dfStator');
      expect(s.DF, `${r.id} ${s.name}`).toBeLessThanOrEqual(lim + 1e-9);
    }
  });
  it('turns the flow back to axial in every stator and does not turn it in the guide vanes', () => {
    for (const r of fan.stators) for (const s of r.sections) expect(s.exit.Ct).toBe(0);
    for (const s of fan.igv.sections) expect(s.camber).toBe(0);
  });
  it('picks blade counts with no common factor between neighbouring rows', () => {
    const z = fan.rows.map((r) => r.Z);
    for (let i = 1; i < z.length; i++) expect(gcd(z[i], z[i - 1]), `${fan.rows[i - 1].id}/${fan.rows[i].id}`).toBe(1);
    expect(fan.rotors[0].Z).toBeGreaterThanOrEqual(15);
    expect(fan.rotors[0].Z).toBeLessThanOrEqual(30);
  });
  it('cambers and staggers each section by Carter’s rule', () => {
    for (const r of fan.rotors) for (const s of r.sections) {
      expect(s.kappa1 - s.kappa2).toBeCloseTo(s.camber, 9);
      expect(s.stagger).toBeCloseTo((s.kappa1 + s.kappa2) / 2, 9);
      expect(s.kappa2).toBeCloseTo(s.exit.beta - s.deviation, 9);
    }
    // A fan tip is more staggered than its hub.
    const r1 = fan.rotors[0];
    expect(r1.sections[2].stagger).toBeGreaterThan(r1.sections[0].stagger);
  });
  it('holds every blade root below yield at the maximum speed', () => {
    for (const r of fan.rotors) expect(r.rootStress * F.v('maxSpeed') ** 2).toBeLessThan(F.v('ti.fty'));
  });
  it('makes the first stage hollow and lighter than a solid blade', () => {
    expect(fan.rotors[0].bladeMass).toBeLessThan(fan.rotors[0].solidMass);
    expect(fan.rotors[1].bladeMass).toBeCloseTo(fan.rotors[1].solidMass, 9);
  });
  it('gives every disc a 20 % burst margin', () => {
    for (const d of fan.discs) {
      expect(d.burstMargin, `disc ${d.stage}`).toBeGreaterThanOrEqual(F.v('burstRatio') - 1e-6);
      expect(d.boreIn).toBeGreaterThan(fan.shaft.ro);
      expect(d.rimIn).toBeGreaterThan(d.webIn);
      expect(d.webIn).toBeGreaterThan(d.boreIn);
    }
  });
  it('sizes the shafts for their torque', () => {
    const s = fan.shaft;
    const tau = (16 * s.torque * 2 * s.ro) / (Math.PI * ((2 * s.ro) ** 4 - (2 * s.ri) ** 4));
    expect(tau).toBeLessThanOrEqual(0.577 * F.v('in718.fty') / F.v('shaftSF') + 1);
    expect(s.ri / s.ro).toBeCloseTo(F.v('shaftRatio'), 6);
    expect(s.stubRo).toBeLessThan(s.ro);
  });
  it('keeps the bearings inside the speed limit with their rated life', () => {
    for (const b of fan.bearings) {
      expect(b.DN, b.id).toBeLessThanOrEqual(F.v('dnLimit'));
      expect(b.d).toBeGreaterThanOrEqual(2 * fan.shaft.stubRo - 1e-9);
      expect(Math.round(b.d * 1000) % 5).toBe(0);
    }
    const thrust = fan.bearings.find((b) => b.kind === 'ball')!;
    expect(thrust.L10).toBeGreaterThanOrEqual(F.v('bearingLife'));
  });
  it('contains a released first-stage blade in the case', () => {
    expect(fan.fanCase.zones.length).toBeGreaterThan(0);
    const r1 = fan.fanCase.zones.find((z) => z.over === 'R1')!;
    expect(r1.t).toBeGreaterThan(0.005);
    expect(r1.t).toBeLessThan(0.04);
    expect(fan.fanCase.ri).toBeGreaterThan(fan.rt);
  });
  it('splits the flow at the bypass ratio', () => {
    const r3 = fan.rows[fan.rows.length - 1];
    const core = fan.splitter.r ** 2 - r3.rh1 ** 2, all = r3.rt1 ** 2 - r3.rh1 ** 2;
    expect(all / core).toBeCloseTo(1 + F.v('cyc.bpr'), 6);
  });
  it('records every result as a finite, sourced, explained figure', () => {
    expect(F.all.size).toBeGreaterThan(150);
    for (const f of F.all.values()) {
      expect(Number.isFinite(f.si), f.id).toBe(true);
      expect(f.how.length, f.id).toBeGreaterThan(5);
      for (const s of f.sources) expect(() => sourceById(s)).not.toThrow();
    }
    expect(F.get('fan.R1.Z').grade).toBe('approx');
  });
});
