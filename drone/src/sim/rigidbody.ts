// 6-DOF rigid body. Position and velocity in the world frame, attitude as a body->world
// quaternion, angular velocity in the body frame. Integrated with semi-implicit Euler at the
// physics rate, which is stable and accurate enough at 500 Hz for this vehicle.
//
//   m dv/dt     = F_world
//   J dw/dt     = tau_body - w x (J w)       (Euler's rotation equations)
//   dq/dt       = 1/2 q (x) (0, w)

import type { Mat3, Quat, Vec3 } from '../math/vec';
import { mat3, quat, vec } from '../math/vec';

export interface BodyState {
  pos: Vec3;
  vel: Vec3;
  q: Quat;
  omega: Vec3;
}

export class RigidBody implements BodyState {
  pos: Vec3;
  vel: Vec3 = [0, 0, 0];
  q: Quat = quat.identity();
  omega: Vec3 = [0, 0, 0];
  invInertia: Mat3;

  constructor(
    public mass: number,
    public inertia: Mat3,
    pos: Vec3,
  ) {
    this.pos = [...pos];
    this.invInertia = mat3.inverse(inertia);
  }

  /** Change the mass properties in flight (a payload added or shifted). */
  setMass(mass: number, inertia: Mat3) {
    this.mass = mass;
    this.inertia = inertia;
    this.invInertia = mat3.inverse(inertia);
  }

  step(forceWorld: Vec3, torqueBody: Vec3, dt: number) {
    this.vel = vec.add(this.vel, vec.scale(forceWorld, dt / this.mass));
    this.pos = vec.add(this.pos, vec.scale(this.vel, dt));

    const jw = mat3.mulVec(this.inertia, this.omega);
    const wdot = mat3.mulVec(this.invInertia, vec.sub(torqueBody, vec.cross(this.omega, jw)));
    this.omega = vec.add(this.omega, vec.scale(wdot, dt));

    const dq = quat.mul(this.q, [0, this.omega[0], this.omega[1], this.omega[2]]);
    this.q = quat.normalize([
      this.q[0] + 0.5 * dq[0] * dt,
      this.q[1] + 0.5 * dq[1] * dt,
      this.q[2] + 0.5 * dq[2] * dt,
      this.q[3] + 0.5 * dq[3] * dt,
    ]);
  }
}
