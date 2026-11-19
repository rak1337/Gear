// The simulation: wires the airframe, motors, battery, rigid body and flight controller together
// and steps them at fixed rates, independent of rendering. Same seed + same inputs = same flight.

import { massProperties, type MassProperties } from '../airframe/mass';
import { AERO, AVIONICS_CURRENT, BATTERY, ENV, GEAR, MOTORS, PARTS } from '../airframe/spec';
import { FlightController, type Setpoint } from '../fc/controller';
import { Mixer } from '../fc/mixer';
import type { Vec3 } from '../math/vec';
import { mulberry32, quat, vec } from '../math/vec';
import { Battery } from './battery';
import { Motor, dutyForOmega, omegaForThrust, steadyOmega, thrustAt } from './motor';
import { RigidBody } from './rigidbody';

export const PHYSICS_HZ = 500;
export const CONTROL_HZ = 250;

export interface SimOptions {
  seed?: number;
  /** Start position of the CG, m. Defaults to sitting on the ground at the origin. */
  start?: Vec3;
  /** Start with rotors already spinning at hover speed (for tests that begin in the air). */
  hovering?: boolean;
  /** Initial state of charge, 0..1. */
  soc?: number;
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
  battery: { voltage: number; current: number; soc: number; consumed: number };
  onGround: boolean;
  setpoint: Setpoint;
}

export class Sim {
  readonly dt = 1 / PHYSICS_HZ;
  readonly props: MassProperties;
  readonly body: RigidBody;
  readonly motors: Motor[];
  readonly battery: Battery;
  readonly mixer: Mixer;
  readonly fc: FlightController;
  readonly rand: () => number;
  /** Height of the CG above the ground when resting on the landing gear, m. */
  readonly restHeight: number;
  /** Maximum static thrust of one motor at nominal pack voltage, N. */
  readonly maxMotorThrust: number;

  t = 0;
  tick = 0;
  armed = true;
  onGround = false;
  /** Fastest vertical speed at touchdown so far, m/s. */
  hardestLanding = 0;
  setpoint: Setpoint;
  wind: Vec3 = [0, 0, 0];
  rho = ENV.rhoSeaLevel;
  private duties = [0, 0, 0, 0];

  constructor(opts: SimOptions = {}) {
    this.rand = mulberry32(opts.seed ?? 1);
    this.props = massProperties(PARTS);
    this.restHeight = GEAR.height + this.props.cg[2];
    const start = opts.start ?? [0, 0, this.restHeight];
    this.body = new RigidBody(this.props.mass, this.props.inertia, start);
    this.motors = MOTORS.map(() => new Motor());
    this.battery = new Battery(opts.soc ?? 1);

    const nominal = BATTERY.cells * 3.7;
    this.maxMotorThrust = thrustAt(steadyOmega(1, nominal, this.rho), this.rho);
    // Motors never fully stop in flight ("spin min"), so they can respond quickly.
    this.mixer = new Mixer(MOTORS, this.props.cg, 0.03 * this.maxMotorThrust, this.maxMotorThrust);
    this.fc = new FlightController(this.props, this.mixer);
    this.setpoint = { pos: [...start], yaw: 0 };

    if (opts.hovering) {
      const hoverOmega = omegaForThrust((this.props.mass * ENV.g) / 4, this.rho);
      for (const m of this.motors) m.omega = hoverOmega;
    }
    this.onGround = start[2] <= this.restHeight + 1e-6;
  }

  step() {
    const ratio = PHYSICS_HZ / CONTROL_HZ;
    if (this.tick % ratio === 0) {
      if (!this.armed) {
        this.duties = [0, 0, 0, 0];
      } else if (this.landed) {
        // Land detector: on the ground with nowhere to go, so idle the motors at spin-min
        // instead of fighting to "hover" at ground level.
        this.fc.reset();
        const idle = dutyForOmega(omegaForThrust(this.mixer.minThrust, this.rho), this.battery.voltage, this.rho);
        this.duties = [idle, idle, idle, idle];
      } else {
        this.duties = this.fc.update(this.body, this.setpoint, this.battery.voltage, this.rho, 1 / CONTROL_HZ);
      }
    }

    // Motors, against the battery voltage from the previous step.
    let packCurrent = AVIONICS_CURRENT;
    for (let i = 0; i < this.motors.length; i++) {
      this.motors[i].step(this.duties[i], this.battery.voltage, this.rho, this.dt);
      packCurrent += this.motors[i].batteryCurrent;
    }
    this.battery.step(packCurrent, this.dt);

    // Forces and torques from each rotor, about the CG.
    let thrustBody = 0;
    let torque: Vec3 = [0, 0, 0];
    MOTORS.forEach((mount, i) => {
      const m = this.motors[i];
      const r = vec.sub(mount.pos, this.props.cg);
      thrustBody += m.thrust;
      torque = vec.add(torque, vec.cross(r, [0, 0, m.thrust]));
      torque[2] -= mount.spin * m.shaftTorque;
    });
    torque = vec.sub(torque, vec.scale(this.body.omega, AERO.rotationalDamping));

    const air = vec.sub(this.body.vel, this.wind);
    const drag = vec.scale(air, -0.5 * this.rho * AERO.dragArea * vec.norm(air));
    const gravity: Vec3 = [0, 0, -this.props.mass * ENV.g];
    const force = vec.add(vec.add(quat.rotate(this.body.q, [0, 0, thrustBody]), drag), gravity);

    this.body.step(force, torque, this.dt);
    this.groundContact();

    this.tick++;
    this.t = this.tick * this.dt;
  }

  /** Advance by a duration, s. */
  run(seconds: number, each?: (sim: Sim) => void) {
    const n = Math.round(seconds * PHYSICS_HZ);
    for (let k = 0; k < n; k++) {
      this.step();
      each?.(this);
    }
  }

  /**
   * Flat ground at z = 0 that the landing gear rests on. Deliberately simple for Phase 1: no
   * bounce, no tip-over. Crashes and terrain come later.
   */
  private groundContact() {
    const b = this.body;
    if (b.pos[2] > this.restHeight) {
      this.onGround = false;
      return;
    }
    if (!this.onGround && b.vel[2] < 0) this.hardestLanding = Math.max(this.hardestLanding, -b.vel[2]);
    this.onGround = true;
    b.pos[2] = this.restHeight;
    if (b.vel[2] < 0) b.vel[2] = 0;
    b.vel[0] *= 0.9;
    b.vel[1] *= 0.9;
    b.omega = vec.scale(b.omega, 0.5);
  }

  /** On the ground and not asked to climb. */
  get landed() {
    return this.onGround && this.setpoint.pos[2] <= this.restHeight + 0.05;
  }

  telemetry(): Telemetry {
    const b = this.body;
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
      },
      onGround: this.onGround,
      setpoint: { pos: [...this.setpoint.pos], yaw: this.setpoint.yaw },
    };
  }
}
