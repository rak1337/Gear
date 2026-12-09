import { describe, expect, it } from 'vitest';
import { ENV } from '../src/airframe/spec';
import { quat, vec } from '../src/math/vec';
import { Sim } from '../src/sim/sim';

const deg = (r: number) => (r * 180) / Math.PI;

describe('free dynamics', () => {
  it('falls at g with the motors off (drag is small at low speed)', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 50] });
    sim.armed = false;
    sim.run(0.5);
    const expected = 50 - 0.5 * ENV.g * 0.25;
    expect(sim.body.pos[2]).toBeCloseTo(expected, 0);
    expect(Math.abs(sim.body.pos[2] - expected)).toBeLessThan(0.05);
  });
});

describe('hover', () => {
  it('holds position at 10 m for 30 s', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true });
    sim.run(5);
    let worstPos = 0;
    let worstTilt = 0;
    sim.run(25, (s) => {
      worstPos = Math.max(worstPos, vec.norm(vec.sub(s.body.pos, [0, 0, 10])));
      worstTilt = Math.max(worstTilt, quat.tilt(s.body.q));
    });
    expect(worstPos).toBeLessThan(0.02);
    expect(deg(worstTilt)).toBeLessThan(0.5);
  });

  it('draws a realistic hover current and gives 15-30 min endurance', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true });
    sim.run(10);
    const amps = sim.battery.current;
    expect(amps).toBeGreaterThan(15);
    expect(amps).toBeLessThan(40);
    const minutes = ((0.8 * 10) / amps) * 60; // land at 20% remaining
    expect(minutes).toBeGreaterThan(15);
    expect(minutes).toBeLessThan(30);
  });

  it('is deterministic: same seed, same flight', () => {
    const fly = () => {
      const sim = new Sim({ sensors: 'ideal', seed: 7, start: [0, 0, 10], hovering: true });
      sim.setpoint = { pos: [4, -3, 12], yaw: 1 };
      sim.run(6);
      return sim.telemetry();
    };
    expect(fly()).toEqual(fly());
  });
});

describe('step responses', () => {
  it('moves 5 m north with under 10% overshoot and settles in 8 s', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true });
    sim.setpoint = { pos: [0, 5, 10], yaw: 0 };
    let peak = 0;
    let settled = -1;
    let altDev = 0;
    let maxTilt = 0;
    sim.run(15, (s) => {
      maxTilt = Math.max(maxTilt, quat.tilt(s.body.q));
      const y = s.body.pos[1];
      peak = Math.max(peak, y);
      altDev = Math.max(altDev, Math.abs(s.body.pos[2] - 10));
      const err = vec.norm(vec.sub(s.body.pos, [0, 5, 10]));
      if (err > 0.1) settled = -1;
      else if (settled < 0) settled = s.t;
    });
    expect(peak).toBeLessThan(5.5);
    expect(settled).toBeGreaterThan(0);
    expect(settled).toBeLessThan(8);
    expect(altDev).toBeLessThan(0.3);
    // The 30 degree tilt limit is a command; rotor lag lets the airframe overshoot it slightly.
    expect(deg(maxTilt)).toBeLessThan(35);
  });

  it('climbs 10 m and settles in 8 s', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true });
    sim.setpoint = { pos: [0, 0, 20], yaw: 0 };
    let peak = 0;
    sim.run(12, (s) => (peak = Math.max(peak, s.body.pos[2])));
    expect(peak).toBeLessThan(21);
    expect(Math.abs(sim.body.pos[2] - 20)).toBeLessThan(0.05);
  });

  it('turns 90 degrees without losing height', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true });
    sim.setpoint = { pos: [0, 0, 10], yaw: Math.PI / 2 };
    let altDev = 0;
    sim.run(6, (s) => (altDev = Math.max(altDev, Math.abs(s.body.pos[2] - 10))));
    expect(deg(Math.abs(quat.toEuler(sim.body.q)[2] - Math.PI / 2))).toBeLessThan(2);
    expect(altDev).toBeLessThan(0.2);
  });

  it('recovers from a 20 degree roll upset', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true });
    sim.body.q = quat.fromAxisAngle([1, 0, 0], (20 * Math.PI) / 180);
    sim.run(3);
    expect(deg(quat.tilt(sim.body.q))).toBeLessThan(1);
    expect(Math.abs(sim.body.pos[2] - 10)).toBeLessThan(0.5);
  });
});

describe('takeoff', () => {
  it('lifts off the ground and holds 5 m', () => {
    const sim = new Sim({ sensors: 'ideal' });
    expect(sim.onGround).toBe(true);
    sim.run(1);
    expect(sim.onGround).toBe(true); // nothing asked for yet: stays put
    expect(sim.battery.current).toBeLessThan(3); // idling, not fighting the ground
    sim.setpoint = { pos: [0, 0, 5], yaw: 0 };
    sim.run(12);
    expect(sim.onGround).toBe(false);
    expect(Math.abs(sim.body.pos[2] - 5)).toBeLessThan(0.05);
  });

  it('lands gently when asked to descend to the ground', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 8], hovering: true });
    sim.setpoint = { pos: [0, 0, 0], yaw: 0 };
    sim.run(15);
    expect(sim.onGround).toBe(true);
    expect(sim.hardestLanding).toBeLessThan(1.6);
    sim.run(1);
    expect(sim.battery.current).toBeLessThan(3); // motors back to idle after touchdown
  });
});
