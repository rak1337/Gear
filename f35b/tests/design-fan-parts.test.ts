import { describe, expect, it } from 'vitest';
import { designFan, radiusAt } from '../src/spec/design/fan';
import { designFanParts, METRIC } from '../src/spec/design/fanParts';

const fan = designFan();
const parts = designFanParts(fan);
const F = fan.F;

describe('metric bolt sizes', () => {
  it('computes the tensile stress area from ISO 261', () => {
    const m10 = METRIC.find((s) => s.name === 'M10')!;
    // ISO 898-1 tabulates 58.0 mm² for M10 coarse.
    expect(m10.As * 1e6).toBeCloseTo(58.0, 0);
  });
});

describe('fan module bolted joints', () => {
  const rotor = parts.joints.filter((j) => j.kind === 'rotor');
  const casing = parts.joints.filter((j) => j.kind === 'case');

  it('has the drive stub, two disc-to-disc joints and the drive cone on the rotor, and two case flanges', () => {
    expect(rotor.map((j) => j.id)).toEqual(['J0', 'J12', 'J23', 'J3']);
    expect(casing.map((j) => j.id)).toEqual(['JCF', 'JCR']);
  });

  it('carries more torque through each rotor joint from front to back, the full shaft torque at the cone', () => {
    for (let i = 1; i < rotor.length; i++) expect(rotor[i].load).toBeGreaterThan(rotor[i - 1].load);
    expect(rotor[0].load).toBeCloseTo(fan.shaft.stubTorque, 6);
    expect(rotor[rotor.length - 1].load).toBeCloseTo(fan.shaft.torque, 6);
  });

  it('gives every rotor joint enough fitted bolts in shear for its torque', () => {
    const tau = (0.577 * F.v('in718.fty')) / F.v('shaftSF');
    for (const j of rotor) {
      const cap = j.n * tau * (Math.PI / 4) * j.size.d ** 2 * j.rbc;
      expect(cap, j.id).toBeGreaterThanOrEqual(j.load);
    }
  });

  it('holds every case flange shut with bolt preload', () => {
    for (const j of casing) {
      const Fi = F.v('preload') * F.v('proofRatio') * F.v('in718.fty') * j.size.As;
      expect(j.n * Fi, j.id).toBeGreaterThanOrEqual(F.v('jointSF') * j.load);
    }
  });

  it('spaces the bolts within the wrench and sealing limits, in a pattern symmetric about both axes', () => {
    for (const j of parts.joints) {
      const pitch = (2 * Math.PI * j.rbc) / j.n;
      expect(pitch / j.size.d, j.id).toBeGreaterThanOrEqual(F.v('boltSpacingMin') - 1e-9);
      expect(pitch / j.size.d, j.id).toBeLessThanOrEqual(F.v('boltSpacingMax') + 1e-9);
      expect(j.n % 4, j.id).toBe(0);
    }
  });

  it('keeps each rotor flange inside the disc it bolts to', () => {
    for (const j of rotor) {
      expect(j.flange.r0, j.id).toBeGreaterThanOrEqual(j.fits[0] - 1e-9);
      expect(j.flange.r1, j.id).toBeLessThanOrEqual(j.fits[1] + 1e-9);
    }
  });

  it('puts each case flange outside the case wall', () => {
    for (const j of casing) expect(j.flange.r0, j.id).toBeGreaterThanOrEqual(radiusAt(fan.fanCase.line, j.x) - 1e-9);
  });

  it('makes each bolt long enough for its grip, nut and thread run-out', () => {
    for (const j of parts.joints) expect(j.boltL, j.id).toBeGreaterThan(j.grip + j.size.nutH);
  });

  it('registers every joint as approx figures', () => {
    for (const j of parts.joints) for (const k of ['n', 'd', 'rbc', 'load', 'boltL']) {
      const f = F.get(`fan.${j.id}.${k}`);
      expect(f.grade, f.id).toBe('approx');
      expect(f.sources.length).toBeGreaterThan(0);
    }
  });
});

describe('fan module small parts', () => {
  it('fits each bearing cage between the races, thinner than the rolling elements', () => {
    for (const b of parts.bearings) {
      expect(b.cage.r0).toBeGreaterThan(b.innerRace.r1);
      expect(b.cage.r1).toBeLessThan(b.outerRace.r0);
      expect(b.cage.r1 - b.cage.r0).toBeLessThan(b.src.Dw / 2);
      expect(b.innerRace.r0).toBeCloseTo(b.src.d / 2, 9);
      expect(b.outerRace.r1).toBeCloseTo(b.src.D / 2, 9);
    }
  });

  it('rings every stator on an inner shroud below its hub', () => {
    expect(parts.shrouds.map((s) => s.row)).toEqual(['S1', 'S2', 'S3']);
    for (const s of parts.shrouds) {
      const row = fan.stators.find((r) => r.id === s.row)!;
      expect(s.r1).toBeCloseTo(Math.min(row.rh0, row.rh1), 9);
      expect(s.r0).toBeLessThan(s.r1);
    }
  });

  it('runs each drum arm between its two discs at the joint radius', () => {
    for (const a of parts.arms) {
      expect(a.x1).toBeGreaterThan(a.x0);
      expect(a.r).toBeCloseTo(parts.joints.find((j) => j.id === a.joint)!.rbc, 9);
    }
  });

  it('runs each drive cone from its joint bolt circle down to the shaft it drives', () => {
    expect(parts.cones.map((c) => c.joint)).toEqual(['J0', 'J3']);
    const [front, rear] = parts.cones;
    expect(front.r0).toBeCloseTo(parts.joints[0].rbc, 9);
    expect(front.r1).toBeCloseTo(fan.shaft.stubRo, 9);
    expect(front.x1).toBeLessThan(front.x0);
    expect(rear.r0).toBeCloseTo(parts.joints[3].rbc, 9);
    expect(rear.r1).toBeCloseTo(fan.shaft.ro, 9);
    expect(rear.x1).toBeGreaterThan(rear.x0);
    for (const c of parts.cones) expect(c.t).toBeGreaterThan(0);
  });
});
