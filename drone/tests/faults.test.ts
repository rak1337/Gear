import { describe, expect, it } from 'vitest';
import { quat, vec } from '../src/math/vec';
import { CALM } from '../src/sim/atmosphere';
import { NO_FAULTS } from '../src/sim/faults';
import { Sim } from '../src/sim/sim';
import type { Site } from '../src/sim/world';

const deg = (r: number) => (r * 180) / Math.PI;

describe('motor and prop faults', () => {
  it('motor 3 lost at 40 m: the craft spins up in yaw and comes down', () => {
    const sim = new Sim({ start: [0, 0, 40], hovering: true });
    sim.run(3);
    sim.setFaults({ ...NO_FAULTS, motorOut: 2 });
    let maxYawRate = 0;
    sim.run(40, (s) => (maxYawRate = Math.max(maxYawRate, Math.abs(s.body.omega[2]))));
    expect(maxYawRate).toBeGreaterThan(3);
    expect(sim.onGround).toBe(true);
  });

  it('a chipped prop shakes the IMU, and the craft still flies', () => {
    const shake = (loss: number) => {
      const sim = new Sim({ seed: 2, start: [0, 0, 10], hovering: true });
      if (loss) sim.setFaults({ ...NO_FAULTS, propDamage: { motor: 0, loss } });
      let sum = 0, n = 0;
      sim.run(5, (s) => {
        const a = s.sensors.readings.accel;
        sum += (a[2] - 9.8) ** 2;
        n++;
      });
      return { rms: Math.sqrt(sum / n), sim };
    };
    const ok = shake(0);
    const bad = shake(0.3);
    expect(bad.rms).toBeGreaterThan(2 * ok.rms);
    expect(bad.sim.crash).toBeNull();
    expect(Math.abs(bad.sim.body.pos[2] - 10)).toBeLessThan(1.5);
  });

  it('an ESC desync makes the motor drop out in bursts during hard manoeuvres', () => {
    const sim = new Sim({ sensors: 'ideal', seed: 3, start: [0, 0, 20], hovering: true });
    sim.setFaults({ ...NO_FAULTS, escDesync: 0 });
    let stalls = 0, prev = false;
    for (const target of [[15, 0, 25], [0, 15, 18], [-10, -5, 25]] as const) {
      sim.setpoint = { pos: [...target], yaw: 0 };
      sim.run(4, (s) => {
        const off = s.motors[0].duty === 0;
        if (off && !prev) stalls++;
        prev = off;
      });
    }
    expect(stalls).toBeGreaterThan(0);
  });
});

describe('controller faults', () => {
  const hoverTilt = (tune: 'nominal' | 'hot' | 'soft', sensors: 'ideal' | 'real' = 'ideal') => {
    const sim = new Sim({ sensors, start: [0, 0, 10], hovering: true, weather: { ...CALM, wind: 5, turbulence: 'light' } });
    sim.setFaults({ ...NO_FAULTS, pidTune: tune });
    sim.run(5);
    let tilt = 0, rate = 0;
    sim.run(10, (s) => {
      tilt = Math.max(tilt, quat.tilt(s.body.q));
      rate = Math.max(rate, Math.hypot(s.body.omega[0], s.body.omega[1]));
    });
    return { tilt: deg(tilt), rate, drift: vec.norm(vec.sub(sim.body.pos, [0, 0, 10])) };
  };

  it('a hot rate loop oscillates (the gyro filter lag is what tips it over)', () => {
    expect(hoverTilt('hot', 'real').rate).toBeGreaterThan(5 * hoverTilt('nominal', 'real').rate);
  });

  it('a soft tune lets the wind push the craft around', () => {
    expect(hoverTilt('soft').drift).toBeGreaterThan(2 * hoverTilt('nominal').drift + 0.1);
  });

  it('a payload hung forward loads the front motors', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true });
    sim.setFaults({ ...NO_FAULTS, payload: 1 });
    sim.run(15);
    const t = sim.motors.map((m) => m.thrust);
    // M1 and M3 are the front pair.
    expect((t[0] + t[2]) / (t[1] + t[3])).toBeGreaterThan(1.2);
    expect(Math.abs(sim.body.pos[2] - 10)).toBeLessThan(0.3);
  });
});

describe('sensor faults and failsafes', () => {
  it('GNSS lost: lands level without position hold and drifts downwind', () => {
    const sim = new Sim({ seed: 6, start: [0, 0, 20], hovering: true, weather: { ...CALM, wind: 3, windFrom: 270 } });
    sim.run(5);
    sim.setFaults({ ...NO_FAULTS, gpsDropout: true });
    sim.run(2);
    expect(sim.autopilot.mode).toBe('land-no-gps');
    sim.run(40);
    expect(sim.onGround).toBe(true);
    expect(sim.armed).toBe(false);
    expect(sim.crash).toBeNull();
    expect(sim.body.pos[0]).toBeGreaterThan(5); // blown east
  });

  it('a compass mounted 80° off makes position hold circle away (toilet-bowling)', () => {
    const spread = (err: number) => {
      const sim = new Sim({ seed: 8, start: [0, 0, 10], hovering: true });
      sim.run(3);
      sim.setFaults({ ...NO_FAULTS, compassError: err });
      sim.setpoint = { pos: [...sim.estimator.pos], yaw: 0 };
      let worst = 0;
      sim.run(40, (s) => (worst = Math.max(worst, Math.hypot(s.body.pos[0], s.body.pos[1]))));
      return worst;
    };
    expect(spread(80)).toBeGreaterThan(spread(0) + 3);
  });

  it('IMU drift tilts the attitude estimate over time', () => {
    const sim = new Sim({ seed: 9, start: [0, 0, 10], hovering: true });
    sim.setFaults({ ...NO_FAULTS, imuDrift: true, gpsDropout: true });
    sim.run(60);
    const qe = quat.mul(quat.conj(sim.body.q), sim.estimator.q);
    expect(deg(2 * Math.acos(Math.min(1, Math.abs(qe[0]))))).toBeGreaterThan(0.5);
  });

  it('radio lost 80 m out: returns to launch and lands at home', () => {
    const sim = new Sim({ seed: 10, start: [0, 0, 10], hovering: true });
    sim.setpoint = { pos: [80, 0, 12], yaw: 0 };
    sim.run(25);
    sim.setFaults({ ...NO_FAULTS, radioLoss: true });
    sim.run(2);
    expect(sim.autopilot.mode).toBe('rtl');
    sim.run(70);
    expect(sim.onGround).toBe(true);
    expect(sim.armed).toBe(false);
    expect(Math.hypot(sim.body.pos[0], sim.body.pos[1])).toBeLessThan(5);
  });

  it('battery failsafe: below 20% it comes home on its own', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true, soc: 0.205 });
    sim.setpoint = { pos: [40, 0, 10], yaw: 0 };
    sim.run(40);
    expect(sim.autopilot.log.some((a) => a.text.startsWith('Battery failsafe'))).toBe(true);
    sim.run(60);
    expect(sim.onGround).toBe(true);
    expect(Math.hypot(sim.body.pos[0], sim.body.pos[1])).toBeLessThan(5);
  });

  it('battery failsafe: a landing under way continues, and one the pilot breaks off does not', () => {
    const landing = () => {
      const sim = new Sim({ sensors: 'ideal', start: [40, 0, 15], hovering: true, soc: 0.203 });
      sim.autopilot.home = [0, 0, 0.3];
      sim.autopilot.land(sim.t, sim.estimate);
      let top = 0;
      const until = (done: () => boolean) => { while (!done() && sim.t < 90) sim.run(0.5, (s) => { if (s.battery.soc < 0.2) top = Math.max(top, s.body.pos[2]); }); };
      return { sim, until, top: () => top };
    };
    const a = landing();
    a.until(() => a.sim.battery.soc < 0.2);
    const from = a.sim.body.pos[2];
    expect(a.sim.onGround).toBe(false);
    a.until(() => a.sim.onGround);
    expect(a.sim.onGround).toBe(true);
    expect(a.top()).toBeLessThan(from + 0.5);
    expect(a.sim.body.pos[0]).toBeGreaterThan(35);

    const b = landing();
    b.until(() => b.sim.battery.soc < 0.2);
    b.sim.autopilot.auto = null;
    b.sim.run(1);
    expect(b.sim.autopilot.mode).toBe('rtl');
  });

  it('with the battery failsafe off, a drained pack sags until the craft falls', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 15], hovering: true, soc: 0.06 });
    sim.autopilot.failsafe.battery = 'off';
    sim.run(240);
    expect(sim.onGround).toBe(true);
    expect(sim.crash).not.toBeNull();
  });
});

describe('obstacles and autonomy', () => {
  const block: Site = { terrain: 'flat', obstacles: [{ kind: 'building', x: 30, y: 0, w: 10, d: 30, h: 25 }] };

  it('flying into a building is a crash', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true, site: block });
    sim.autopilot.failsafe.avoid = false;
    sim.setpoint = { pos: [50, 0, 10], yaw: 0 };
    sim.run(20);
    expect(sim.crash?.cause).toBe('Struck a building');
  });

  it('the forward sensor stops it short when avoidance is on', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true, site: block });
    sim.setpoint = { pos: [50, 0, 10], yaw: 0 };
    sim.run(20);
    expect(sim.crash).toBeNull();
    expect(sim.body.pos[0]).toBeLessThan(25);
    expect(sim.body.pos[0]).toBeGreaterThan(18);
  });

  it('the sensor cannot see wires: avoidance does not save it from a power line', () => {
    const site: Site = { terrain: 'flat', obstacles: [{ kind: 'line', a: [20, -40], b: [20, 40], height: 10, sag: 0.5 }] };
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 9.6], hovering: true, site });
    sim.setpoint = { pos: [40, 0, 9.6], yaw: 0 };
    sim.run(15);
    expect(sim.crash?.cause).toBe('Struck a power line');
  });

  it('flies a waypoint mission from the ground and comes home', () => {
    const sim = new Sim({ seed: 12 });
    sim.autopilot.mission = [{ x: 20, y: 0, alt: 12 }, { x: 20, y: 20, alt: 12 }, { x: 0, y: 20, alt: 15 }];
    sim.autopilot.startMission(0, sim.estimate);
    const reached: number[] = [];
    sim.run(120, (s) => {
      if (!reached.includes(s.autopilot.wp)) reached.push(s.autopilot.wp);
    });
    expect(reached).toEqual([0, 1, 2]);
    expect(sim.autopilot.log.some((a) => a.text === 'Waypoint 3 reached')).toBe(true);
    expect(sim.onGround).toBe(true);
    expect(sim.crash).toBeNull();
    expect(Math.hypot(sim.body.pos[0], sim.body.pos[1])).toBeLessThan(5);
  });
});
