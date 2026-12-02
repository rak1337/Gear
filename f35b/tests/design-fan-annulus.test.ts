import { describe, expect, it } from 'vitest';
import { designFan, radiusAt } from '../src/spec/design/fan';

const fan = designFan();
const F = fan.F;

describe('fan annulus', () => {
  it('closes the tip from the face radius to the exit rule, never opening', () => {
    expect(fan.tip[0][1]).toBeCloseTo(fan.rt, 9);
    expect(fan.tip.at(-1)![1]).toBeCloseTo(fan.rt * F.v('tipExit'), 9);
    for (let i = 1; i < fan.tip.length; i++) {
      expect(fan.tip[i][0]).toBeGreaterThanOrEqual(fan.tip[i - 1][0]);
      expect(fan.tip[i][1]).toBeLessThanOrEqual(fan.tip[i - 1][1] + 1e-12);
    }
    expect(F.v('tipExit')).toBeLessThan(1);
    expect(F.get('tipExit').grade).toBe('approx');
  });

  it('gives each row its tip radius at its edges from the tip line', () => {
    for (const r of fan.rows) {
      expect(radiusAt(fan.tip, r.x0), r.id).toBeCloseTo(r.rt, 9);
      expect(radiusAt(fan.tip, r.x1), r.id).toBeCloseTo(r.rt1, 9);
      expect(r.sections[2].inlet.r, r.id).toBeCloseTo(r.rt, 9);
    }
  });

  it('passes the flow through each station between the hub and the tip', () => {
    for (let i = 0; i <= 3; i++) {
      const rt = F.v(`fan.f${i}.rt`), rh = F.v(`fan.f${i}.rh`);
      expect(rt, `station ${i}`).toBeGreaterThan(rh);
      expect(rt).toBeCloseTo(fan.rt * (1 - (1 - F.v('tipExit')) * (i / 3)), 9);
    }
  });

  it('cambers every rotor and stator section positively, hub included', () => {
    for (const r of [...fan.rotors, ...fan.stators]) for (const s of r.sections) expect(s.camber, `${r.id} ${s.name}`).toBeGreaterThan(0);
  });

  it('keeps the last stator to a reasonable vane count and chord', () => {
    const S3 = fan.stators[2];
    expect(S3.Z).toBeLessThan(150);
    expect(S3.sections[1].chord).toBeGreaterThan(0.04);
  });

  it('runs the case wall one tip clearance outside the tip line', () => {
    const k = 1 + F.v('tipClearance');
    for (const [x, r] of fan.tip) expect(radiusAt(fan.fanCase.line, x)).toBeCloseTo(r * k, 9);
    expect(fan.fanCase.ri).toBeCloseTo(fan.rt * k, 9);
  });

  it('splits the bypass at the exit annulus', () => {
    const S3 = fan.stators[2], rt3 = S3.rt1;
    expect(fan.splitter.r).toBeGreaterThan(S3.rh1);
    expect(fan.splitter.r).toBeLessThan(rt3);
    const core = fan.splitter.r ** 2 - S3.rh1 ** 2, all = rt3 ** 2 - S3.rh1 ** 2;
    expect(all / core).toBeCloseTo(1 + F.v('cyc.bpr'), 6);
  });
});
