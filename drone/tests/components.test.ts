import { describe, expect, it } from 'vitest';
import { massProperties } from '../src/airframe/mass';
import { BATTERY, ENV, MOTORS, PARTS } from '../src/airframe/spec';
import { Mixer } from '../src/fc/mixer';
import { Battery } from '../src/sim/battery';
import { Motor, dutyForOmega, omegaForThrust, steadyOmega, thrustAt } from '../src/sim/motor';

const rho = ENV.rhoSeaLevel;
const props = massProperties(PARTS);
const hoverThrust = (props.mass * ENV.g) / 4;

describe('mass properties', () => {
  it('adds up the parts list', () => {
    const sum = PARTS.reduce((s, p) => s + p.mass, 0);
    expect(props.mass).toBeCloseTo(sum, 10);
    expect(props.mass).toBeGreaterThan(4.5);
    expect(props.mass).toBeLessThan(6);
  });

  it('has a symmetric, positive inertia tensor', () => {
    const I = props.inertia;
    expect(I[1]).toBeCloseTo(I[3], 12);
    expect(I[2]).toBeCloseTo(I[6], 12);
    expect(I[5]).toBeCloseTo(I[7], 12);
    for (const k of [0, 4, 8]) expect(I[k]).toBeGreaterThan(0);
    // Yaw inertia is largest on a flat quad: the motors sit far out in the x-y plane.
    expect(I[8]).toBeGreaterThan(I[0]);
  });

  it('puts the gimbal payload in the CG: forward and below the frame', () => {
    expect(props.cg[0]).toBeGreaterThan(0);
    expect(props.cg[2]).toBeLessThan(0);
    expect(Math.abs(props.cg[1])).toBeLessThan(1e-9);
  });
});

describe('motor', () => {
  it('has a realistic thrust-to-weight ratio at full throttle', () => {
    const tMax = thrustAt(steadyOmega(1, BATTERY.cells * 3.7, rho), rho);
    const tw = (4 * tMax) / (props.mass * ENV.g);
    expect(tw).toBeGreaterThan(2.5);
    expect(tw).toBeLessThan(4.5);
  });

  it('settles at the speed dutyForOmega asks for', () => {
    const target = omegaForThrust(hoverThrust, rho);
    const m = new Motor();
    const duty = dutyForOmega(target, 22.2, rho);
    for (let k = 0; k < 2000; k++) m.step(duty, 22.2, rho, 0.002);
    expect(m.omega).toBeCloseTo(target, 0);
    expect(m.thrust).toBeCloseTo(hoverThrust, 1);
  });

  it('responds around hover with a time constant of tens of milliseconds, as 18" props do', () => {
    const m = new Motor();
    const w0 = omegaForThrust(hoverThrust, rho);
    m.omega = w0;
    const d0 = dutyForOmega(w0, 22.2, rho);
    const w1 = steadyOmega(d0 + 0.05, 22.2, rho);
    let t63 = 0;
    for (let k = 1; k <= 1000; k++) {
      m.step(d0 + 0.05, 22.2, rho, 0.001);
      if (!t63 && m.omega >= w0 + 0.632 * (w1 - w0)) t63 = k * 0.001;
    }
    expect(t63).toBeGreaterThan(0.03);
    expect(t63).toBeLessThan(0.15);
  });

  it('is current-limited from standstill, so a full-throttle spin-up is slower', () => {
    const m = new Motor();
    m.step(1, 22.2, rho, 0.001);
    expect(m.current).toBe(60);
  });
});

describe('battery', () => {
  it('reads 25.2 V full and sags under load', () => {
    const b = new Battery(1);
    expect(b.voltage).toBeCloseTo(25.2, 6);
    b.step(50, 0.001);
    expect(b.voltage).toBeCloseTo(25.2 - 50 * BATTERY.resistance, 2);
  });

  it('counts charge in amp-hours', () => {
    const b = new Battery(1);
    for (let k = 0; k < 3600; k++) b.step(10, 1);
    expect(b.consumed).toBeCloseTo(10, 6);
    expect(b.soc).toBeCloseTo(0, 6);
  });
});

describe('mixer', () => {
  const mixer = new Mixer(MOTORS, props.cg, 0, 100);

  it('hovers with zero net torque despite the off-centre CG', () => {
    const f = mixer.mix(props.mass * ENV.g, [0, 0, 0]);
    const [T, tx, ty, tz] = mixer.wrench(f);
    expect(T).toBeCloseTo(props.mass * ENV.g, 6);
    for (const t of [tx, ty, tz]) expect(Math.abs(t)).toBeLessThan(1e-9);
    // The front motors work harder because the payload sits forward.
    expect(f[0]).toBeGreaterThan(f[1]);
  });

  it('yaws left (CCW) by speeding up the clockwise props', () => {
    const f = mixer.mix(props.mass * ENV.g, [0, 0, 0.5]);
    // M3 and M4 spin clockwise; their reaction torque turns the frame counter-clockwise.
    expect(f[2] + f[3]).toBeGreaterThan(f[0] + f[1]);
  });

  it('gives up yaw before roll when the motors saturate', () => {
    const tight = new Mixer(MOTORS, props.cg, 0, hoverThrust * 1.1);
    const f = tight.mix(props.mass * ENV.g, [1, 0, 3]);
    const [, tx, , tz] = tight.wrench(f);
    expect(tx).toBeCloseTo(1, 3);
    expect(tz).toBeLessThan(3);
  });
});
