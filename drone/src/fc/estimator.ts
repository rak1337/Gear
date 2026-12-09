// State estimator: turns sensor readings into the attitude, velocity and position the controller
// flies on. Two classic filters, small enough to read in one sitting:
//
//   Attitude (Mahony complementary filter): integrate the gyro, then nudge the result so that
//   the accelerometer's "up" and the compass's "north" agree with it. A slow integral term learns
//   the gyro bias. During manoeuvres the accelerometer also feels the craft's acceleration, so the
//   filter subtracts what GNSS says that acceleration is (as ArduPilot's DCM does). Without GNSS it
//   cannot, and the attitude estimate leans during hard manoeuvres.
//
//   Position (complementary filter per axis): integrate the accelerometer, pull the result toward
//   GNSS in the horizontal and toward the barometer in the vertical. When GNSS goes, the horizontal
//   estimate is accelerometer integration alone, and it runs away within seconds: that is why the
//   flight controller must stop trusting it.

import { ENV } from '../airframe/spec';
import type { Quat, Vec3 } from '../math/vec';
import { quat, vec } from '../math/vec';
import type { Readings } from '../sim/sensors';

const GAIN = {
  /** Accelerometer correction, rad/s per unit error. */
  accP: 0.25,
  /** Gyro bias learning, rad/s^2 per unit error. */
  accI: 0.02,
  /** Compass heading correction, 1/s. */
  magP: 0.6,
  /** GNSS corrections per 5 Hz fix: position and velocity shares. */
  gpsPos: 0.12,
  gpsVel: 0.2,
  /** Barometer corrections, 1/s and 1/s^2. */
  baroPos: 2,
  baroVel: 1,
  /**
   * Gyro low-pass cut-off for the rate loop, Hz. Filtering keeps motor vibration out of the
   * motors, at the price of phase lag (ArduPilot's INS_GYRO_FILTER is 20 Hz on large frames).
   */
  gyroFilter: 20,
  /** Accelerometer low-pass for the attitude correction, Hz (ArduPilot INS_ACCEL_FILTER is 20 Hz). */
  accelFilter: 10,
  /** Time without a fix before the position estimate is declared unusable, s. */
  gpsTimeout: 1,
};

export interface Estimate {
  pos: Vec3;
  vel: Vec3;
  q: Quat;
  /** Body rates with the learned bias removed, rad/s. */
  omega: Vec3;
  /** Horizontal position and velocity are good enough to fly on. */
  posValid: boolean;
  /** Compass and attitude disagree by this much in heading, rad: a health measure. */
  magInnovation: number;
}

export class Estimator implements Estimate {
  pos: Vec3;
  vel: Vec3 = [0, 0, 0];
  q: Quat;
  omega: Vec3 = [0, 0, 0];
  posValid = true;
  magInnovation = 0;
  private bias: Vec3 = [0, 0, 0];
  private gpsAge = 0;
  private lastGpsVel: Vec3 = [0, 0, 0];
  private accWorld: Vec3 = [0, 0, 0];
  private accelLp: Vec3 = [0, 0, ENV.g];

  constructor(start: Vec3, q: Quat, private homeZ: number) {
    this.pos = [...start];
    this.q = [...q];
  }

  update(r: Readings, dt: number) {
    // Attitude.
    const gyro = vec.sub(r.gyro, this.bias);
    const ref = vec.add(this.accWorld, [0, 0, ENV.g]);
    const vEst = vec.normalize(quat.rotate(quat.conj(this.q), ref));
    const ka = 1 - Math.exp(-2 * Math.PI * GAIN.accelFilter * dt);
    this.accelLp = vec.add(this.accelLp, vec.scale(vec.sub(r.accel, this.accelLp), ka));
    const aNorm = vec.norm(this.accelLp);
    let corr: Vec3 = [0, 0, 0];
    // Only trust the accelerometer when it reads roughly what it should (not falling, not shaking).
    if (Math.abs(aNorm - vec.norm(ref)) < 3) {
      const e = vec.cross(vec.normalize(this.accelLp), vEst);
      // Without GNSS there is nothing to take the craft's own acceleration out of the reading,
      // so lean on the gyro and let the accelerometer only slowly correct it.
      corr = vec.scale(e, this.posValid ? GAIN.accP : GAIN.accP * 0.03);
      // Learning the gyro bias from a reference that drag corrupts would teach it the wrong bias.
      if (this.posValid) this.bias = vec.sub(this.bias, vec.scale(e, GAIN.accI * dt));
    }
    // Heading from the compass, tilt-compensated with the current attitude estimate.
    const mw = quat.rotate(this.q, r.mag);
    if (Math.hypot(mw[0], mw[1]) > 5) {
      const err = Math.atan2(mw[0], mw[1]);
      this.magInnovation = Math.abs(err);
      corr = vec.add(corr, quat.rotate(quat.conj(this.q), [0, 0, GAIN.magP * err]));
    }
    const a = 1 - Math.exp(-2 * Math.PI * GAIN.gyroFilter * dt);
    this.omega = vec.add(this.omega, vec.scale(vec.sub(gyro, this.omega), a));
    const w = vec.add(gyro, corr);
    const dq = quat.mul(this.q, [0, w[0], w[1], w[2]]);
    this.q = quat.normalize([
      this.q[0] + 0.5 * dq[0] * dt, this.q[1] + 0.5 * dq[1] * dt,
      this.q[2] + 0.5 * dq[2] * dt, this.q[3] + 0.5 * dq[3] * dt,
    ]);

    // Position and velocity: predict with the accelerometer...
    const aw = vec.sub(quat.rotate(this.q, r.accel), [0, 0, ENV.g]);
    this.vel = vec.add(this.vel, vec.scale(aw, dt));
    this.pos = vec.add(this.pos, vec.scale(this.vel, dt));

    // ...correct the vertical with the barometer...
    const ez = r.baro + this.homeZ - this.pos[2];
    this.pos[2] += GAIN.baroPos * ez * dt;
    this.vel[2] += GAIN.baroVel * ez * dt;

    // ...and the horizontal with GNSS when a fix arrives.
    this.gpsAge += dt;
    if (r.gps.fresh) {
      const g = r.gps;
      this.pos[0] += GAIN.gpsPos * (g.pos[0] - this.pos[0]);
      this.pos[1] += GAIN.gpsPos * (g.pos[1] - this.pos[1]);
      this.vel[0] += GAIN.gpsVel * (g.vel[0] - this.vel[0]);
      this.vel[1] += GAIN.gpsVel * (g.vel[1] - this.vel[1]);
      this.vel[2] += 0.1 * (g.vel[2] - this.vel[2]);
      const age = Math.max(this.gpsAge, dt);
      const a = vec.scale(vec.sub(g.vel, this.lastGpsVel), 1 / age);
      this.accWorld = vec.add(vec.scale(this.accWorld, 0.5), vec.scale(a, 0.5));
      this.lastGpsVel = [...g.vel];
      this.gpsAge = 0;
    } else {
      this.accWorld = vec.scale(this.accWorld, Math.exp(-dt / 0.5));
    }
    this.posValid = this.gpsAge < GAIN.gpsTimeout;
  }
}
