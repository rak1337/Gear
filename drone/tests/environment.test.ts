import { describe, expect, it } from 'vitest';
import { ENV } from '../src/airframe/spec';
import { quat, vec } from '../src/math/vec';
import { airDensity, CALM, type Weather } from '../src/sim/atmosphere';
import { Battery } from '../src/sim/battery';
import { Sim, groundEffect, vortexRing } from '../src/sim/sim';

const deg = (r: number) => (r * 180) / Math.PI;
const hoverAmps = (weather: Weather, opts: { packTemperature?: number } = {}) => {
  const sim = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true, weather, ...opts });
  sim.run(10);
  return sim.battery.current;
};

describe('atmosphere', () => {
  it('gives ISA density at sea level and thinner air hot and high', () => {
    expect(airDensity(0, 15)).toBeCloseTo(ENV.rhoSeaLevel, 3);
    const hotHigh = airDensity(2500, 35);
    expect(hotHigh).toBeGreaterThan(0.8);
    expect(hotHigh).toBeLessThan(0.9);
  });

  it('costs more power to hover in thin air (induced power goes as 1/sqrt(rho))', () => {
    const sea = hoverAmps(CALM);
    const high = hoverAmps({ ...CALM, elevation: 2500, temperature: 35 });
    const ratio = high / sea;
    // sqrt(1.225 / 0.85) = 1.2; profile power falls with density, so a little less than that.
    expect(ratio).toBeGreaterThan(1.1);
    expect(ratio).toBeLessThan(1.25);
  });

  it('holds position in a steady 8 m/s wind by leaning into it', () => {
    const weather: Weather = { ...CALM, wind: 8, windFrom: 270 }; // from the west, blowing east
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true, weather });
    sim.run(15);
    let worst = 0;
    sim.run(15, (s) => (worst = Math.max(worst, vec.norm(vec.sub(s.body.pos, [0, 0, 10])))));
    expect(worst).toBeLessThan(0.3);
    // Nose faces east (+x), the wind blows +x, so the craft pitches nose-up into it.
    const pitch = deg(quat.toEuler(sim.body.q)[1]);
    // Body drag and rotor drag together: about 6 N at 8 m/s, so 6-8 degrees.
    expect(pitch).toBeLessThan(-4);
    expect(pitch).toBeGreaterThan(-9);
    expect(sim.battery.current).toBeGreaterThan(hoverAmps(CALM));
  });

  it('is still deterministic with gusts and turbulence', () => {
    const weather: Weather = { ...CALM, wind: 6, gust: 5, turbulence: 'moderate' };
    const fly = () => {
      const sim = new Sim({ seed: 11, start: [0, 0, 10], hovering: true, weather });
      sim.run(12);
      return sim.telemetry();
    };
    expect(fly()).toEqual(fly());
  });

  it('turbulence moves the craft around more than still air', () => {
    const spread = (weather: Weather) => {
      const sim = new Sim({ sensors: 'ideal', seed: 4, start: [0, 0, 10], hovering: true, weather });
      let worst = 0;
      sim.run(30, (s) => (worst = Math.max(worst, vec.norm(vec.sub(s.body.pos, [0, 0, 10])))));
      return worst;
    };
    expect(spread({ ...CALM, wind: 8, gust: 6, turbulence: 'severe' })).toBeGreaterThan(5 * spread(CALM) + 0.1);
  });
});

describe('battery temperature', () => {
  it('sags more and runs out sooner when cold-soaked', () => {
    const cold = { ...CALM, temperature: -10 };
    const warmSim = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true, weather: cold });
    const coldSim = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true, weather: cold, packTemperature: -10 });
    warmSim.run(5);
    coldSim.run(5);
    expect(coldSim.battery.voltage).toBeLessThan(warmSim.battery.voltage - 0.5);
    expect(coldSim.battery.capacityFactor).toBeLessThan(0.85);
  });

  it('warms up in flight from its own losses', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true, weather: { ...CALM, temperature: 0 }, packTemperature: 0 });
    sim.run(120);
    expect(sim.battery.temperature).toBeGreaterThan(0.5);
  });
});

describe('rotor aerodynamics', () => {
  it('ground effect adds a few percent of thrust on the skids, nothing at height', () => {
    expect(groundEffect(0.3)).toBeGreaterThan(1.02);
    expect(groundEffect(0.3)).toBeLessThan(1.1);
    expect(groundEffect(5)).toBeCloseTo(1, 3);
  });

  it('vortex ring state appears only in steep, slow descents', () => {
    expect(vortexRing(0.2, 0)).toBe(0);
    expect(vortexRing(1.1, 0)).toBeGreaterThan(0.9);
    expect(vortexRing(1.1, 0.8)).toBe(0); // forward speed clears it
    expect(vortexRing(2.5, 0)).toBe(0);
  });

  it('position mode descends slowly enough never to enter it', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 40], hovering: true });
    sim.setpoint = { pos: [0, 0, 5], yaw: 0 };
    let worst = 0;
    sim.run(30, (s) => (worst = Math.max(worst, s.vrs)));
    expect(worst).toBeLessThan(0.05);
  });

  it('a fast vertical descent in angle mode drops into it and loses height control', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 60], hovering: true });
    sim.autopilot.setPilotMode('angle', sim.estimate, 0.26, 0);
    sim.autopilot.throttle = 0.1;
    let worst = 0;
    sim.run(6, (s) => (worst = Math.max(worst, s.vrs)));
    expect(worst).toBeGreaterThan(0.5);
  });

  it('rain costs thrust: hover draws more current in a downpour', () => {
    expect(hoverAmps({ ...CALM, rain: 40 })).toBeGreaterThan(hoverAmps(CALM) * 1.03);
  });
});

describe('terrain', () => {
  it('lands on a hillside at the hill height', () => {
    const sim = new Sim({ sensors: 'ideal', site: { terrain: 'hills', obstacles: [] } });
    const g = sim.world.groundAt(70, 50);
    expect(g).toBeGreaterThan(15);
    sim.setpoint = { pos: [0, 0, 30], yaw: 0 };
    sim.run(15);
    sim.setpoint = { pos: [70, 50, 30], yaw: 0 };
    sim.run(30);
    sim.autopilot.land(sim.t);
    sim.run(40);
    expect(sim.onGround).toBe(true);
    expect(sim.crash).toBeNull();
    expect(sim.body.pos[2]).toBeCloseTo(g + sim.restHeight, 0);
  });
});

describe('real sensors', () => {
  it('holds a hover within a few metres on GNSS alone, like an un-corrected receiver', () => {
    const sim = new Sim({ seed: 3, start: [0, 0, 10], hovering: true });
    let worst = 0, tilt = 0;
    sim.run(60, (s) => {
      if (s.t < 5) return;
      worst = Math.max(worst, vec.norm(vec.sub(s.body.pos, [0, 0, 10])));
      tilt = Math.max(tilt, quat.tilt(s.body.q));
    });
    expect(worst).toBeLessThan(4);
    expect(deg(tilt)).toBeLessThan(4);
  });

  it('keeps the attitude estimate within a few degrees through a hard manoeuvre', () => {
    const sim = new Sim({ seed: 5, start: [0, 0, 10], hovering: true });
    sim.setpoint = { pos: [20, 15, 14], yaw: 1 };
    let worst = 0;
    sim.run(15, (s) => {
      const qe = quat.mul(quat.conj(s.body.q), s.estimator.q);
      worst = Math.max(worst, 2 * Math.acos(Math.min(1, Math.abs(qe[0]))));
    });
    expect(deg(worst)).toBeLessThan(4);
  });

  it('a cold pack holds less, and the capacity it reports is what it gives', () => {
    const b = new Battery(1, -10);
    let hours = 0;
    while (b.soc > 0.2) { b.step(20, 1); hours += 1 / 3600; }
    const cold = new Battery(1, -10).capacity;
    expect(cold).toBeLessThan(0.85 * new Battery(1, 25).capacity);
    // A little more than the figure at launch, because the pack warms itself as it works.
    expect(20 * hours).toBeGreaterThanOrEqual(0.8 * cold);
    expect(20 * hours).toBeLessThan(0.8 * cold * 1.2);
  });
});
