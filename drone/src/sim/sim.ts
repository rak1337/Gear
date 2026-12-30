// The simulation: wires the airframe, motors, battery, rigid body, sensors, estimator, autopilot
// and flight controller together and steps them at fixed rates, independent of rendering.
// Same seed + same inputs = same flight.

import { massProperties, type MassProperties } from '../airframe/mass';
import { AERO, AVIONICS_CURRENT, BATTERY, CRASH, ENV, MOTORS, PARTS, PROP, type Part } from '../airframe/spec';
import { GEAR } from '../airframe/spec';
import { Autopilot } from '../fc/autopilot';
import { FlightController, GAINS, type Setpoint } from '../fc/controller';
import { Estimator, type Estimate } from '../fc/estimator';
import { Mixer } from '../fc/mixer';
import type { Vec3 } from '../math/vec';
import { markov, mulberry32, quat, vec } from '../math/vec';
import { Atmosphere, CALM, rainThrustFactor, type Weather } from './atmosphere';
import { Battery } from './battery';
import { IMU_DRIFT_RATE, NO_FAULTS, PAYLOAD_POS, TUNE, type Faults } from './faults';
import { Motor, dutyForOmega, omegaForThrust, steadyOmega, thrustAt } from './motor';
import { RigidBody } from './rigidbody';
import { Sensors } from './sensors';
import { OPEN_FIELD, World, type Site } from './world';

export const PHYSICS_HZ = 500;
export const CONTROL_HZ = 250;

/** Rotor disc area, m^2. */
const DISC = Math.PI * (PROP.diameter / 2) ** 2;
/** Normal rotor imbalance, as balanced at the factory: a little vibration is always there. */
const BASE_IMBALANCE = 0.03;

export interface SimOptions {
  seed?: number;
  /** Start position of the CG, m. Defaults to sitting on the ground at the origin. */
  start?: Vec3;
  /** Start with rotors already spinning at hover speed (for tests that begin in the air). */
  hovering?: boolean;
  /** Initial state of charge, 0..1. */
  soc?: number;
  /**
   * 'real' flies on the estimator fed by noisy sensors. 'ideal' gives the controller the true
   * state, which is how the controller itself is tuned and tested.
   */
  sensors?: 'ideal' | 'real';
  weather?: Weather;
  site?: Site;
  /**
   * Pack temperature at launch, deg C. Defaults to 25: a pack carried out from a warm car or
   * building. In flight it cools toward the air and warms from its own losses.
   */
  packTemperature?: number;
}

export interface Crash {
  t: number;
  cause: string;
  /** Speed at the moment of the crash, m/s. */
  speed: number;
}

export interface Telemetry {
  t: number;
  pos: Vec3;
  vel: Vec3;
  /** Roll, pitch, yaw, rad. */
  euler: Vec3;
  /** Body rates, rad/s. */
  rates: Vec3;
  motors: { rpm: number; thrust: number; current: number; duty: number }[];
  battery: { voltage: number; current: number; soc: number; consumed: number; temperature: number; /** Ah at the pack temperature. */ capacity: number };
  onGround: boolean;
  setpoint: Setpoint;
  /** Wind at the craft, m/s, world frame. */
  wind: Vec3;
  /** Air density, kg/m^3. */
  rho: number;
  /** Height above the ground below, m (true). */
  agl: number;
  /** Where the flight controller believes it is. */
  estimate: Vec3;
  mode: string;
  armed: boolean;
  /** Vortex ring severity 0..1. */
  vrs: number;
  link: { up: boolean; rssi: number; distance: number };
  sats: number;
  crash: Crash | null;
}

export class Sim {
  readonly dt = 1 / PHYSICS_HZ;
  /** Physical mass properties: what the airframe really is, payload included. */
  props: MassProperties;
  /** What the flight controller was set up for: the airframe as built. */
  readonly nominal: MassProperties;
  readonly body: RigidBody;
  readonly motors: Motor[];
  readonly battery: Battery;
  readonly mixer: Mixer;
  readonly fc: FlightController;
  readonly rand: () => number;
  readonly atmosphere: Atmosphere;
  world: World;
  readonly sensors: Sensors;
  readonly estimator: Estimator;
  readonly autopilot: Autopilot;
  readonly ideal: boolean;
  /** Height of the CG above the ground when resting on the landing gear, m. */
  readonly restHeight: number;
  /** Maximum static thrust of one motor at nominal pack voltage, N. */
  readonly maxMotorThrust: number;

  t = 0;
  tick = 0;
  onGround = false;
  /** Fastest vertical speed at touchdown so far, m/s. */
  hardestLanding = 0;
  crash: Crash | null = null;
  faults: Faults = { ...NO_FAULTS };
  wind: Vec3 = [0, 0, 0];
  rho = ENV.rhoSeaLevel;
  /** Vortex ring severity, 0..1. */
  vrs = 0;
  /** Specific force from the last step, world frame, m/s^2: what an ideal accelerometer feels. */
  specificForce: Vec3 = [0, 0, ENV.g];
  private duties = [0, 0, 0, 0];
  private vrsNoise = [0, 0, 0, 0];
  private desyncUntil = -10;
  /** Recent duty commands to the desyncing ESC, newest last, for spotting throttle steps. */
  private dutyHistory: number[] = [];

  constructor(opts: SimOptions = {}) {
    this.rand = mulberry32(opts.seed ?? 1);
    this.ideal = (opts.sensors ?? 'real') === 'ideal';
    this.nominal = massProperties(PARTS);
    this.props = this.nominal;
    this.world = new World(opts.site ?? OPEN_FIELD);
    this.atmosphere = new Atmosphere(opts.weather ?? CALM, this.rand);
    this.rho = this.atmosphere.rho;
    this.restHeight = GEAR.height + this.props.cg[2];
    const start = opts.start ?? [0, 0, this.world.groundAt(0, 0) + this.restHeight];
    this.body = new RigidBody(this.props.mass, this.props.inertia, start);
    this.motors = MOTORS.map(() => new Motor());
    this.battery = new Battery(opts.soc ?? 1, opts.packTemperature ?? 25);

    const nominal = BATTERY.cells * 3.7;
    this.maxMotorThrust = thrustAt(steadyOmega(1, nominal, ENV.rhoSeaLevel), ENV.rhoSeaLevel);
    // Motors never fully stop in flight ("spin min"), so they can respond quickly.
    this.mixer = new Mixer(MOTORS, this.nominal.cg, 0.03 * this.maxMotorThrust, this.maxMotorThrust);
    this.fc = new FlightController(this.nominal, this.mixer);
    const ground = this.world.groundAt(start[0], start[1]);
    const home: Vec3 = [start[0], start[1], ground + this.restHeight];
    this.sensors = new Sensors(this.rand, home, start);
    this.estimator = new Estimator(start, this.body.q, home[2]);
    this.autopilot = new Autopilot(home, this.restHeight, CONTROL_HZ);
    this.autopilot.setpoint = { pos: [...start], yaw: 0 };

    if (opts.hovering) {
      const hoverOmega = omegaForThrust((this.props.mass * ENV.g) / 4, this.rho);
      for (const m of this.motors) m.omega = hoverOmega;
    }
    this.onGround = start[2] <= ground + this.restHeight + 1e-6;
  }

  get setpoint(): Setpoint {
    return this.autopilot.setpoint;
  }
  set setpoint(sp: Setpoint) {
    this.autopilot.setpoint = { pos: [...sp.pos], yaw: sp.yaw };
    this.autopilot.auto = null;
    this.autopilot.pilotMode = 'position';
  }

  get armed() {
    return this.autopilot.armed;
  }
  set armed(on: boolean) {
    this.autopilot.armed = on;
  }

  /** The state the flight controller flies on. */
  get estimate(): Estimate {
    if (!this.ideal) return this.estimator;
    const b = this.body;
    return { pos: b.pos, vel: b.vel, q: b.q, omega: b.omega, posValid: !this.faults.gpsDropout, magInnovation: 0 };
  }

  groundBelow() {
    return this.world.groundAt(this.body.pos[0], this.body.pos[1]);
  }

  setWeather(w: Weather) {
    this.atmosphere.set(w);
  }

  setSite(site: Site) {
    this.world = new World(site);
  }

  setFaults(f: Faults) {
    const payloadChanged = f.payload !== this.faults.payload;
    this.faults = { ...f, propDamage: f.propDamage ? { ...f.propDamage } : null };
    this.motors.forEach((m, i) => (m.health = f.propDamage?.motor === i ? 1 - f.propDamage.loss : 1));
    const k = TUNE[f.pidTune];
    Object.assign(this.fc.gains, {
      rateP: GAINS.rateP * k.rate, rateI: GAINS.rateI * k.rate,
      attP: GAINS.attP * k.att, yawP: GAINS.yawP * k.att,
      velP: GAINS.velP * k.vel, velI: GAINS.velI * k.vel, posP: GAINS.posP * k.vel,
    });
    if (payloadChanged) {
      const parts: Part[] = f.payload
        ? [...PARTS, { id: 'payload', name: 'Payload', group: 'payload', mass: f.payload, pos: PAYLOAD_POS, size: [0.12, 0.12, 0.1], note: '' }]
        : PARTS;
      this.props = massProperties(parts);
      this.body.setMass(this.props.mass, this.props.inertia);
    }
  }

  /** Low battery: start from a part-used pack. */
  setCharge(soc: number) {
    this.battery.soc = soc;
  }

  step() {
    const ratio = PHYSICS_HZ / CONTROL_HZ;
    if (this.tick % ratio === 0) this.control(ratio * this.dt);

    const b = this.body;
    const ground = this.groundBelow();
    const agl = b.pos[2] - ground;
    this.wind = this.atmosphere.step(this.t, this.dt, agl);
    this.rho = this.atmosphere.rho;
    const air = vec.sub(b.vel, this.wind);

    // Airflow through the rotors: vortex ring state when sinking into the own downwash.
    const zb = quat.rotate(b.q, [0, 0, 1]);
    const axial = vec.dot(air, zb);
    const inPlane = vec.norm(vec.sub(air, vec.scale(zb, axial)));
    const meanThrust = Math.max(1, this.motors.reduce((s, m) => s + m.thrust, 0) / 4);
    const vh = Math.sqrt(meanThrust / (2 * this.rho * DISC));
    this.vrs = vortexRing(-axial / vh, inPlane / vh);
    const rain = rainThrustFactor(this.atmosphere.weather.rain);

    // Motors, against the battery voltage from the previous step.
    let packCurrent = AVIONICS_CURRENT;
    for (let i = 0; i < this.motors.length; i++) {
      const m = this.motors[i];
      this.vrsNoise[i] = markov(this.vrsNoise[i], 0.5, 0.3, this.dt, this.rand);
      const rotor = vec.add(b.pos, quat.rotate(b.q, vec.sub(MOTORS[i].pos, this.props.cg)));
      const h = rotor[2] - this.world.groundAt(rotor[0], rotor[1]);
      m.aero = groundEffect(h) * (1 - 0.45 * this.vrs * (1 + this.vrsNoise[i])) * rain;
      m.step(this.duties[i], this.battery.voltage, this.rho, this.dt);
      packCurrent += m.batteryCurrent;
    }
    this.battery.step(packCurrent, this.dt, this.atmosphere.weather.temperature);

    // Forces and torques from each rotor, about the real CG.
    let thrustBody = 0;
    let torque: Vec3 = [0, 0, 0];
    MOTORS.forEach((mount, i) => {
      const m = this.motors[i];
      const r = vec.sub(mount.pos, this.props.cg);
      thrustBody += m.thrust;
      torque = vec.add(torque, vec.cross(r, [0, 0, m.thrust]));
      torque[2] -= mount.spin * m.shaftTorque;
    });
    torque = vec.sub(torque, vec.scale(b.omega, AERO.rotationalDamping));

    // Drag, by body axis: the craft is flatter face-on than edge-on.
    const airB = quat.rotate(quat.conj(b.q), air);
    const speed = vec.norm(airB);
    const dragB: Vec3 = [0, 1, 2].map((k) => -0.5 * this.rho * AERO.dragArea[k] * speed * airB[k]) as Vec3;
    // Rotor drag acts in the disc plane, against the edgewise airflow.
    const edgewise = vec.sub(air, vec.scale(zb, axial));
    const drag = vec.add(quat.rotate(b.q, dragB), vec.scale(edgewise, -AERO.rotorDrag * thrustBody));
    const gravity: Vec3 = [0, 0, -this.props.mass * ENV.g];
    const force = vec.add(vec.add(quat.rotate(b.q, [0, 0, thrustBody]), drag), gravity);

    const v0 = b.vel;
    b.step(force, torque, this.dt);
    this.obstacleStrike();
    this.groundContact();
    // What an accelerometer feels: the real acceleration minus gravity, contact forces included.
    this.specificForce = vec.add(vec.scale(vec.sub(b.vel, v0), 1 / this.dt), [0, 0, ENV.g]);

    this.tick++;
    this.t = this.tick * this.dt;
  }

  private control(dt: number) {
    const b = this.body;
    const f = this.faults;
    const imbalance = this.motors.map((m) => BASE_IMBALANCE + 1.5 * (1 - m.health));
    this.sensors.update(
      dt, b, this.specificForce, this.motors, imbalance, this.battery.current, this.world,
      this.atmosphere.weather.rain,
      { gpsDropout: f.gpsDropout, compassError: (f.compassError * Math.PI) / 180, gyroDriftRate: f.imuDrift ? IMU_DRIFT_RATE : 0, radioLoss: f.radioLoss },
    );
    if (!this.ideal) this.estimator.update(this.sensors.readings, dt);
    const est = this.estimate;
    const thrustFraction = this.fc.debug.thrust / (4 * this.maxMotorThrust);
    const cmd = this.autopilot.update({
      t: this.t, dt, est, readings: this.sensors.readings,
      soc: this.battery.soc, onGround: this.onGround, thrustFraction,
    });

    if (!this.armed || this.crash) {
      this.duties = [0, 0, 0, 0];
      this.fc.reset();
    } else if (this.landed) {
      // Land detector: on the ground with nowhere to go, so idle the motors at spin-min
      // instead of fighting to "hover" at ground level.
      this.fc.reset();
      const idle = dutyForOmega(omegaForThrust(this.mixer.minThrust, this.rho), this.battery.voltage, this.rho);
      this.duties = [idle, idle, idle, idle];
    } else {
      this.duties = this.fc.update(est, cmd, this.battery.voltage, this.rho, dt);
    }

    if (f.escDesync !== null) {
      // A desync: the ESC loses track of the rotor's position after a sharp throttle rise (a
      // "punch"), the motor stutters and stalls, and the ESC restarts it about 0.15 s later.
      const i = f.escDesync;
      const h = this.dutyHistory;
      h.push(this.duties[i]);
      if (h.length > 6) h.shift();
      const rise = h[h.length - 1] - h[0];
      if (this.t >= this.desyncUntil + 1 && rise > 0.08 && this.rand() < 0.5) this.desyncUntil = this.t + 0.15;
      if (this.t < this.desyncUntil) this.duties[i] = 0;
    }
    if (f.motorOut !== null) this.duties[f.motorOut] = 0;
  }

  /** Prop discs and the body against trees, buildings, poles and wires. */
  private obstacleStrike() {
    if (this.crash || (!this.world.site.obstacles.length)) return;
    const b = this.body;
    const R = PROP.diameter / 2;
    const check = (p: Vec3, r: number) => {
      const c = this.world.clearance(p);
      return c.dist < r ? c.kind : null;
    };
    let hit = check(b.pos, CRASH.bodyRadius);
    for (let i = 0; i < MOTORS.length && !hit; i++) {
      hit = check(vec.add(b.pos, quat.rotate(b.q, vec.sub(MOTORS[i].pos, this.props.cg))), R);
    }
    if (!hit) return;
    const speed = vec.norm(b.vel);
    this.crash = { t: this.t, cause: `Struck ${hit === 'power line' ? 'a power line' : `a ${hit}`}`, speed };
    this.armed = false;
    // The strike stops the craft dead and sets it tumbling.
    b.vel = vec.scale(b.vel, -0.2);
    b.omega = [(this.rand() - 0.5) * 8, (this.rand() - 0.5) * 8, (this.rand() - 0.5) * 4];
  }

  /** Ground contact on the landing gear, with the limits beyond which a touchdown is a crash. */
  private groundContact() {
    const b = this.body;
    const ground = this.groundBelow();
    const rest = this.crash ? 0.12 : this.restHeight;
    if (b.pos[2] > ground + rest) {
      this.onGround = false;
      return;
    }
    if (!this.onGround) {
      const vz = Math.max(0, -b.vel[2]);
      const vh = Math.hypot(b.vel[0], b.vel[1]);
      this.hardestLanding = Math.max(this.hardestLanding, vz);
      if (!this.crash) {
        const tilt = quat.tilt(b.q);
        let cause = '';
        if (vz > CRASH.vertical) cause = `Hit the ground at ${vz.toFixed(1)} m/s`;
        else if (vh > CRASH.horizontal) cause = `Touched down sliding at ${vh.toFixed(1)} m/s and tipped over`;
        else if (tilt > CRASH.tilt) cause = `Touched down tilted ${((tilt * 180) / Math.PI).toFixed(0)}°: prop strike`;
        if (cause) {
          this.crash = { t: this.t, cause, speed: Math.hypot(vz, vh) };
          this.armed = false;
        }
      }
    }
    this.onGround = true;
    b.pos[2] = ground + rest;
    if (b.vel[2] < 0) b.vel[2] = 0;
    if (this.crash) {
      b.vel = [0, 0, 0];
      b.omega = [0, 0, 0];
      return;
    }
    b.vel[0] *= 0.9;
    b.vel[1] *= 0.9;
    b.omega = vec.scale(b.omega, 0.5);
  }

  /** On the ground and not asked to climb. */
  get landed() {
    return this.onGround && this.autopilot.wantsGround(this.groundBelow());
  }

  /** Advance by a duration, s. */
  run(seconds: number, each?: (sim: Sim) => void) {
    const n = Math.round(seconds * PHYSICS_HZ);
    for (let k = 0; k < n; k++) {
      this.step();
      each?.(this);
    }
  }

  telemetry(): Telemetry {
    const b = this.body;
    const r = this.sensors.readings;
    return {
      t: this.t,
      pos: [...b.pos],
      vel: [...b.vel],
      euler: quat.toEuler(b.q),
      rates: [...b.omega],
      motors: this.motors.map((m) => ({ rpm: m.rpm, thrust: m.thrust, current: m.current, duty: m.duty })),
      battery: {
        voltage: this.battery.voltage,
        current: this.battery.current,
        soc: this.battery.soc,
        consumed: this.battery.consumed,
        temperature: this.battery.temperature,
        capacity: this.battery.capacity,
      },
      onGround: this.onGround,
      setpoint: { pos: [...this.setpoint.pos], yaw: this.setpoint.yaw },
      wind: [...this.wind],
      rho: this.rho,
      agl: b.pos[2] - this.groundBelow() - this.restHeight,
      estimate: [...this.estimate.pos],
      mode: this.autopilot.mode,
      armed: this.armed,
      vrs: this.vrs,
      link: { ...r.link },
      sats: r.gps.sats,
      crash: this.crash ? { ...this.crash } : null,
    };
  }
}

/**
 * Ground effect (Cheeseman and Bennett, 1955): a rotor close to the ground makes more thrust for
 * the same power, T / T_free = 1 / (1 - (R / 4z)^2), for a rotor at height z with radius R.
 * Capped where the formula stops being valid (z < R / 2).
 */
export function groundEffect(z: number): number {
  const R = PROP.diameter / 2;
  const k = R / (4 * Math.max(z, R / 2));
  return 1 / (1 - k * k);
}

/**
 * Vortex ring state severity, 0..1, from the descent rate and in-plane speed, both as multiples of
 * the hover induced velocity vh. The ring forms when the rotor sinks into its own wake, from about
 * 0.3 vh down to 2 vh, worst near 1.1 vh, and forward speed blows it away (Johnson, "Helicopter
 * Theory", and his 2005 NASA model of the VRS boundaries). The shape here is an approximation.
 */
export function vortexRing(descent: number, inPlane: number): number {
  if (descent <= 0.3 || descent >= 2) return 0;
  return Math.sin((Math.PI * (descent - 0.3)) / 1.7) * Math.max(0, 1 - inPlane / 0.7);
}
