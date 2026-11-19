import { describe, expect, it } from 'vitest';
import { swivelAngles, swivelDirection, OBLIQUE } from '../src/model/swivel';
import { si } from '../src/spec/f35b';

const deg = (r: number) => (r * 180) / Math.PI;

describe('three-bearing swivel module', () => {
  it('uses oblique bearings a quarter of the published maximum deflection', () => {
    expect(deg(OBLIQUE)).toBeCloseTo(deg(si('swivel')) / 4, 9);
  });

  it('points straight aft when stowed', () => {
    const d = swivelDirection(swivelAngles(0));
    expect(d.x).toBeCloseTo(-1, 9);
  });

  it('reaches the published 95 degrees, pointing down', () => {
    const d = swivelDirection(swivelAngles(si('swivel')));
    expect(deg(Math.atan2(-d.y, -d.x))).toBeCloseTo(95, 1);
  });

  it('stays in the pitch plane all the way, deflecting smoothly', () => {
    let last = -1;
    for (let k = 0; k <= 40; k++) {
      const target = (k / 40) * si('swivel');
      const d = swivelDirection(swivelAngles(target));
      expect(Math.abs(d.z), `at ${deg(target).toFixed(1)}°`).toBeLessThan(1e-3);
      const got = Math.atan2(-d.y, -d.x);
      expect(got).toBeCloseTo(target, 2);
      expect(got).toBeGreaterThan(last - 1e-9);
      last = got;
    }
  });
});
