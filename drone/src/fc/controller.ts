// Cascaded flight controller, the same structure real autopilots (ArduPilot, PX4) use:
//
//   position error  -> P    -> velocity setpoint
//   velocity error  -> PI   -> acceleration setpoint -> desired thrust vector
//   thrust vector   -> desired attitude (plus a yaw setpoint)
//   attitude error  -> P    -> body-rate setpoint
//   rate error      -> PI   -> angular acceleration -> torque
//   torque + thrust -> mixer -> motor thrusts -> ESC duty
//
// Each loop is slower than the one inside it, so every outer loop can treat the inner one as
// "it just does what I ask".
//
// The controller flies on the estimator's picture of the state, not the truth: with ideal sensors
// the two are the same, with real ones the gap is where most real-world trouble starts.
//
// The pilot (or the autopilot) enters the cascade at different levels depending on the mode:
//   position  enters at the top: "be here, facing this way"
//   level     enters at the velocity loop vertically, and holds the wings level: what is left
//             when there is no position estimate (ArduPilot's AltHold)
//   angle     enters at the attitude loop: sticks set the tilt, throttle sets the thrust
//             (ArduPilot's Stabilize)
//   acro      enters at the rate loop: sticks set the rotation rate, nothing levels the craft

import type { MassProperties } from '../airframe/mass';
import { AUTO, ENV } from '../airframe/spec';
import type { Quat, Vec3 } from '../math/vec';
import { clamp, mat3, quat, vec } from '../math/vec';
import { dutyForOmega, omegaForThrust } from '../sim/motor';
import type { Mixer } from './mixer';

export const GAINS = {
  /** Position P, 1/s. */
  posP: 0.9,
  /** Velocity P, 1/s. */
  velP: 2.2,
  /** Velocity I, 1/s^2. Absorbs model error: mass, drag, wind. */
  velI: 0.6,
  /** Limit on the velocity integrator's contribution, m/s^2. */
  velIMax: 2,
  /** Horizontal speed limit, m/s. */
  maxSpeedXY: 6,
  /** Climb and descent limits, m/s. Slow descent avoids the vortex ring state. */
  maxClimb: 3,
  maxDescent: 1.5,
  /** Tilt limit, rad. */
  maxTilt: (30 * Math.PI) / 180,
  /** Attitude P (roll/pitch, yaw), 1/s. */
  attP: 4,
  yawP: 2,
  /** Body-rate limits, rad/s. */
  maxRate: 3,
  maxYawRate: 1,
  /** Rate P and I. Units: 1/s and 1/s^2, scaled by inertia into torque. */
  rateP: 9,
  rateI: 4,
  rateIMax: 2,
};

export interface Setpoint {
  /** World position, m. */
  pos: Vec3;
  /** Heading, rad (0 = facing +x). */
  yaw: number;
}

/** Obstacle ahead: limit the speed toward it so the craft can stop short. */
export interface Avoid {
  /** Unit vector toward the obstacle, world frame. */
  dir: Vec3;
  /** Distance to it, m. */
  dist: number;
}

export type Command =
  | { kind: 'position'; pos: Vec3; yaw: number; climb?: number; avoid?: Avoid }
  | { kind: 'level'; climb: number; yawRate: number }
  | { kind: 'angle'; roll: number; pitch: number; yawRate: number; throttle: number }
  | { kind: 'acro'; rates: Vec3; throttle: number };

export interface ControllerDebug {
  velSetpoint: Vec3;
  accelSetpoint: Vec3;
  rateSetpoint: Vec3;
  thrust: number;
  torque: Vec3;
  motorThrusts: number[];
}

export interface ControlState {
  pos: Vec3;
  vel: Vec3;
  q: Quat;
  omega: Vec3;
}

export class FlightController {
  private velIntegral: Vec3 = [0, 0, 0];
  private rateIntegral: Vec3 = [0, 0, 0];
  /** Heading held by the level and angle modes, rad. */
  private yawHold: number | null = null;
  gains: typeof GAINS;
  debug: ControllerDebug = {
    velSetpoint: [0, 0, 0],
    accelSetpoint: [0, 0, 0],
    rateSetpoint: [0, 0, 0],
    thrust: 0,
    torque: [0, 0, 0],
    motorThrusts: [0, 0, 0, 0],
  };

  constructor(
    private readonly props: MassProperties,
    private readonly mixer: Mixer,
    gains = GAINS,
  ) {
    this.gains = { ...gains };
  }

  /** Returns an ESC duty (0..1) per motor. Accepts a bare setpoint as a position command. */
  update(s: ControlState, cmd: Command | Setpoint, vbat: number, rho: number, dt: number): number[] {
    const c: Command = 'kind' in cmd ? cmd : { kind: 'position', pos: cmd.pos, yaw: cmd.yaw };
    const g = this.gains;
    const yawNow = quat.toEuler(s.q)[2];
    if (c.kind === 'position' || c.kind === 'acro') this.yawHold = null;
    else {
      if (this.yawHold === null) this.yawHold = yawNow;
      this.yawHold += c.yawRate * dt;
      // Never let the held heading run away from where the craft actually points.
      const lag = wrap(this.yawHold - yawNow);
      if (Math.abs(lag) > 0.5) this.yawHold = yawNow + Math.sign(lag) * 0.5;
    }

    let qDes: Quat | null = null;
    let thrust: number;
    let vSp: Vec3 = [0, 0, 0];
    let aSp: Vec3 = [0, 0, 0];

    if (c.kind === 'position' || c.kind === 'level') {
      if (c.kind === 'position') {
        // Position -> velocity setpoint, limited separately in the horizontal and vertical.
        const posErr = vec.sub(c.pos, s.pos);
        vSp = vec.scale(posErr, g.posP);
        const h = Math.hypot(vSp[0], vSp[1]);
        if (h > g.maxSpeedXY) vSp = [(vSp[0] * g.maxSpeedXY) / h, (vSp[1] * g.maxSpeedXY) / h, vSp[2]];
        if (c.climb !== undefined) vSp[2] = c.climb;
        if (c.avoid) {
          // Never ask for more speed toward the obstacle than can be braked away in the gap left.
          const gap = Math.max(0, c.avoid.dist - AUTO.avoidMargin);
          const vMax = Math.sqrt(2 * AUTO.avoidDecel * gap);
          const along = vec.dot(vSp, c.avoid.dir);
          if (along > vMax) vSp = vec.sub(vSp, vec.scale(c.avoid.dir, along - vMax));
        }
      } else vSp = [0, 0, c.climb];
      vSp[2] = clamp(vSp[2], -g.maxDescent, g.maxClimb);

      // Velocity -> acceleration setpoint (PI). In level mode only the vertical axis is flown.
      const velErr = vec.sub(vSp, s.vel);
      if (c.kind === 'level') {
        velErr[0] = 0;
        velErr[1] = 0;
        this.velIntegral[0] = 0;
        this.velIntegral[1] = 0;
      }
      this.velIntegral = vec.add(this.velIntegral, vec.scale(velErr, g.velI * dt)).map((x) =>
        clamp(x, -g.velIMax, g.velIMax),
      ) as Vec3;
      aSp = vec.add(vec.scale(velErr, g.velP), this.velIntegral);

      // Thrust vector the airframe must point along. Horizontal acceleration is limited by tilt.
      const maxAxy = (ENV.g + aSp[2]) * Math.tan(g.maxTilt);
      const axy = Math.hypot(aSp[0], aSp[1]);
      if (axy > maxAxy && axy > 0) aSp = [(aSp[0] * maxAxy) / axy, (aSp[1] * maxAxy) / axy, aSp[2]];
      const fWorld = vec.scale(vec.add(aSp, [0, 0, ENV.g]), this.props.mass);
      fWorld[2] = Math.max(fWorld[2], 0.1 * this.props.mass * ENV.g);
      const zDes = vec.normalize(fWorld);

      // Desired attitude: body z along the thrust vector, nose toward the yaw setpoint.
      const yaw = c.kind === 'position' ? c.yaw : this.yawHold!;
      const heading: Vec3 = [Math.cos(yaw), Math.sin(yaw), 0];
      const yDes = vec.normalize(vec.cross(zDes, heading));
      const xDes = vec.cross(yDes, zDes);
      qDes = quat.fromAxes(xDes, yDes, zDes);

      // Collective thrust: only the part of the thrust vector the craft is currently pointing along.
      const zBody = quat.rotate(s.q, [0, 0, 1]);
      thrust = Math.max(0, vec.dot(fWorld, zBody));
    } else {
      this.velIntegral = [0, 0, 0];
      thrust = clamp(c.throttle, 0, 1) * 4 * this.mixer.maxThrust;
      if (c.kind === 'angle') {
        const roll = clamp(c.roll, -g.maxTilt, g.maxTilt);
        const pitch = clamp(c.pitch, -g.maxTilt, g.maxTilt);
        qDes = quat.mul(
          quat.fromAxisAngle([0, 0, 1], this.yawHold!),
          quat.mul(quat.fromAxisAngle([0, 1, 0], pitch), quat.fromAxisAngle([1, 0, 0], roll)),
        );
      }
    }

    let rSp: Vec3;
    if (qDes) {
      // Attitude error -> body-rate setpoint. Tilt is corrected first and yaw only partly, as PX4
      // does: with a big heading error (say after a motor hiccup kicks the yaw), the shortest
      // full rotation would swing the craft through a large tilt to get there.
      const qd = prioritiseTilt(s.q, qDes, g.yawP / g.attP);
      let qErr = quat.mul(quat.conj(s.q), qd);
      if (qErr[0] < 0) qErr = [-qErr[0], -qErr[1], -qErr[2], -qErr[3]];
      rSp = [
        clamp(2 * g.attP * qErr[1], -g.maxRate, g.maxRate),
        clamp(2 * g.attP * qErr[2], -g.maxRate, g.maxRate),
        clamp(2 * g.attP * qErr[3], -g.maxYawRate, g.maxYawRate),
      ];
    } else {
      const r = (c as { rates: Vec3 }).rates;
      rSp = [clamp(r[0], -g.maxRate, g.maxRate), clamp(r[1], -g.maxRate, g.maxRate), clamp(r[2], -g.maxYawRate, g.maxYawRate)];
    }

    // Body rate -> angular acceleration (PI) -> torque, including the gyroscopic term. While the
    // motors are saturated the integrator holds still: winding it up then would make the craft
    // overshoot once the motors catch up (anti-windup, as PX4 and ArduPilot do).
    const rateErr = vec.sub(rSp, s.omega);
    if (!this.mixer.saturated) {
      this.rateIntegral = vec.add(this.rateIntegral, vec.scale(rateErr, g.rateI * dt)).map((x) =>
        clamp(x, -g.rateIMax, g.rateIMax),
      ) as Vec3;
    }
    const alpha = vec.add(vec.scale(rateErr, g.rateP), this.rateIntegral);
    const J = this.props.inertia;
    const torque = vec.add(mat3.mulVec(J, alpha), vec.cross(s.omega, mat3.mulVec(J, s.omega)));

    const thrusts = this.mixer.mix(thrust, torque);
    this.debug = { velSetpoint: vSp, accelSetpoint: aSp, rateSetpoint: rSp, thrust, torque, motorThrusts: thrusts };
    return thrusts.map((f) => clamp(dutyForOmega(omegaForThrust(f, rho), vbat, rho), 0, 1));
  }

  /** Clear integrators, e.g. while sitting on the ground. */
  reset() {
    this.velIntegral = [0, 0, 0];
    this.rateIntegral = [0, 0, 0];
    this.yawHold = null;
  }
}

/**
 * The desired attitude with the tilt taken in full and the remaining yaw scaled by yawWeight
 * (PX4's AttitudeControl). Returns the attitude to steer to on this step.
 */
export function prioritiseTilt(q: Quat, qDes: Quat, yawWeight: number): Quat {
  const ez = quat.rotate(q, [0, 0, 1]);
  const ezDes = quat.rotate(qDes, [0, 0, 1]);
  // Shortest world rotation taking the current thrust axis onto the desired one.
  const d = vec.dot(ez, ezDes);
  let red: Quat;
  if (d > -0.9999) {
    const c = vec.cross(ez, ezDes);
    red = quat.normalize([1 + d, c[0], c[1], c[2]]);
  } else {
    red = [0, 1, 0, 0]; // thrust axes opposite: any horizontal axis will do
  }
  const qRed = quat.mul(red, q);
  // What is left after the tilt is pure yaw; take only part of it.
  let mix = quat.mul(quat.conj(qRed), qDes);
  if (mix[0] < 0) mix = [-mix[0], -mix[1], -mix[2], -mix[3]];
  const w = clamp(yawWeight, 0, 1);
  const half = Math.atan2(mix[3], mix[0]);
  return quat.mul(qRed, [Math.cos(w * half), 0, 0, Math.sin(w * half)]);
}

/** Wrap an angle to -pi..pi. */
export function wrap(a: number) {
  return Math.atan2(Math.sin(a), Math.cos(a));
}
