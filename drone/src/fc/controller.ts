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
// Phase 1 feeds the controller the true state. Sensors, noise and the estimator come in Phase 5,
// and that is where most real-world trouble starts.

import type { MassProperties } from '../airframe/mass';
import { ENV } from '../airframe/spec';
import type { Vec3 } from '../math/vec';
import { clamp, mat3, quat, vec } from '../math/vec';
import type { BodyState } from '../sim/rigidbody';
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

export interface ControllerDebug {
  velSetpoint: Vec3;
  accelSetpoint: Vec3;
  rateSetpoint: Vec3;
  thrust: number;
  torque: Vec3;
  motorThrusts: number[];
}

export class FlightController {
  private velIntegral: Vec3 = [0, 0, 0];
  private rateIntegral: Vec3 = [0, 0, 0];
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
    readonly gains = GAINS,
  ) {}

  /** Returns an ESC duty (0..1) per motor. */
  update(s: BodyState, sp: Setpoint, vbat: number, rho: number, dt: number): number[] {
    const g = this.gains;

    // Position -> velocity setpoint, limited separately in the horizontal and vertical.
    const posErr = vec.sub(sp.pos, s.pos);
    let vSp = vec.scale(posErr, g.posP);
    const h = Math.hypot(vSp[0], vSp[1]);
    if (h > g.maxSpeedXY) vSp = [(vSp[0] * g.maxSpeedXY) / h, (vSp[1] * g.maxSpeedXY) / h, vSp[2]];
    vSp[2] = clamp(vSp[2], -g.maxDescent, g.maxClimb);

    // Velocity -> acceleration setpoint (PI).
    const velErr = vec.sub(vSp, s.vel);
    this.velIntegral = vec.add(this.velIntegral, vec.scale(velErr, g.velI * dt)).map((x) =>
      clamp(x, -g.velIMax, g.velIMax),
    ) as Vec3;
    let aSp = vec.add(vec.scale(velErr, g.velP), this.velIntegral);

    // Thrust vector the airframe must point along. Horizontal acceleration is limited by tilt.
    const maxAxy = (ENV.g + aSp[2]) * Math.tan(g.maxTilt);
    const axy = Math.hypot(aSp[0], aSp[1]);
    if (axy > maxAxy && axy > 0) aSp = [(aSp[0] * maxAxy) / axy, (aSp[1] * maxAxy) / axy, aSp[2]];
    const fWorld = vec.scale(vec.add(aSp, [0, 0, ENV.g]), this.props.mass);
    fWorld[2] = Math.max(fWorld[2], 0.1 * this.props.mass * ENV.g);
    const zDes = vec.normalize(fWorld);

    // Desired attitude: body z along the thrust vector, nose toward the yaw setpoint.
    const heading: Vec3 = [Math.cos(sp.yaw), Math.sin(sp.yaw), 0];
    const yDes = vec.normalize(vec.cross(zDes, heading));
    const xDes = vec.cross(yDes, zDes);
    const qDes = quat.fromAxes(xDes, yDes, zDes);

    // Collective thrust: only the part of the thrust vector the craft is currently pointing along.
    const zBody = quat.rotate(s.q, [0, 0, 1]);
    const thrust = Math.max(0, vec.dot(fWorld, zBody));

    // Attitude error as a body-frame rotation -> body-rate setpoint.
    let qErr = quat.mul(quat.conj(s.q), qDes);
    if (qErr[0] < 0) qErr = [-qErr[0], -qErr[1], -qErr[2], -qErr[3]];
    const rSp: Vec3 = [
      clamp(2 * g.attP * qErr[1], -g.maxRate, g.maxRate),
      clamp(2 * g.attP * qErr[2], -g.maxRate, g.maxRate),
      clamp(2 * g.yawP * qErr[3], -g.maxYawRate, g.maxYawRate),
    ];

    // Body rate -> angular acceleration (PI) -> torque, including the gyroscopic term.
    const rateErr = vec.sub(rSp, s.omega);
    this.rateIntegral = vec.add(this.rateIntegral, vec.scale(rateErr, g.rateI * dt)).map((x) =>
      clamp(x, -g.rateIMax, g.rateIMax),
    ) as Vec3;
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
  }
}
