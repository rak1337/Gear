import { describe, expect, it } from 'vitest';
import { LANDING } from '../src/spec/flight';
import { SEQUENCE } from '../src/model/conversion';
import { landingPose, LANDING_TIMES } from '../src/model/landing';

const dt = 1 / 60;
const samples = () => {
  const out = [];
  for (let t = 0; t <= LANDING_TIMES.end + 1; t += dt) out.push({ t, ...landingPose(t) });
  return out;
};

describe('vertical landing sequence', () => {
  it('starts behind the pad at hover height, moving at the approach speed', () => {
    const a = landingPose(0), b = landingPose(dt);
    expect(a.x).toBeLessThan(-20);
    expect(a.y).toBeCloseTo(LANDING.hoverHeight, 6);
    expect((b.x - a.x) / dt).toBeCloseTo(LANDING.approachSpeed, 0);
    expect(a.conv).toBe(0);
  });
  it('ends on the pad, level, at idle and fully converted', () => {
    const e = landingPose(LANDING_TIMES.end);
    expect(e).toMatchObject({ x: 0, y: 0, pitch: 0, phase: 'down' });
    expect(e.throttle).toBeCloseTo(LANDING.throttle.down, 6);
    expect(e.conv).toBeCloseTo(SEQUENCE.total, 9);
  });
  it('finishes the conversion before it stops over the pad', () => {
    expect(SEQUENCE.total).toBeLessThan(LANDING_TIMES.hover);
    expect(landingPose(LANDING_TIMES.hover).conv).toBeCloseTo(SEQUENCE.total, 9);
  });
  it('never backs up, climbs or sinks below the pad, and moves smoothly', () => {
    const s = samples();
    for (let i = 1; i < s.length; i++) {
      expect(s[i].x).toBeGreaterThanOrEqual(s[i - 1].x - 1e-9);
      expect(s[i].x).toBeLessThanOrEqual(0);
      expect(s[i].y).toBeLessThanOrEqual(s[i - 1].y + 1e-9);
      expect(s[i].y).toBeGreaterThanOrEqual(0);
      // No jumps: no step faster than the approach speed.
      expect(Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y)).toBeLessThan(LANDING.approachSpeed * dt * 1.01);
    }
  });
  it('holds still over the pad in the hover, then sinks no faster than the descent rate', () => {
    const s = samples().filter((p) => p.t >= LANDING_TIMES.hover);
    for (let i = 1; i < s.length; i++) {
      expect(s[i].x).toBe(0);
      expect((s[i - 1].y - s[i].y) / dt).toBeLessThanOrEqual(LANDING.descentRate + 1e-6);
    }
    expect(landingPose(LANDING_TIMES.descent - 0.01).y).toBeCloseTo(LANDING.hoverHeight, 6);
  });
  it('touches down at the touchdown rate', () => {
    const t = LANDING_TIMES.touchdown;
    const rate = (landingPose(t - dt).y - landingPose(t).y) / dt;
    expect(rate).toBeCloseTo(LANDING.touchdownRate, 1);
    expect(landingPose(t).y).toBeCloseTo(0, 9);
  });
  it('runs its phases in order', () => {
    const order = ['converting', 'decelerating', 'hover', 'descending', 'down'];
    const seen = [...new Set(samples().map((p) => p.phase))];
    expect(seen).toEqual(order);
  });
});
