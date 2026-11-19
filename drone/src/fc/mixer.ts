// Motor mixer: turns "this much total thrust, this much torque about each axis" into a thrust for
// each motor.
//
// Each motor i at position r_i (relative to the CG) with thrust f_i contributes:
//   collective   f_i
//   roll  (x)    r_y * f_i
//   pitch (y)   -r_x * f_i
//   yaw   (z)   -spin_i * (kQ / kT) * f_i     (reaction to the prop's drag torque)
// Stacking those gives a 4x4 allocation matrix A; the mixer applies A^-1.
//
// Yaw is the weakest axis on a quad (it comes only from drag torque), so when the motors hit
// their limits the mixer gives up yaw first to keep the craft level. Most real flight
// controllers make the same trade.

import type { Vec3 } from '../math/vec';
import { clamp, invert, vec } from '../math/vec';
import type { MotorMount } from '../airframe/spec';
import { KQ_PROP, KT_PROP } from '../sim/motor';

export class Mixer {
  readonly allocation: number[][];
  readonly inverse: number[][];

  constructor(
    motors: MotorMount[],
    cg: Vec3,
    /** Per-motor thrust limits, N. */
    public minThrust: number,
    public maxThrust: number,
  ) {
    const ratio = KQ_PROP / KT_PROP;
    const cols = motors.map((m) => {
      const r = vec.sub(m.pos, cg);
      return [1, r[1], -r[0], -m.spin * ratio];
    });
    this.allocation = [0, 1, 2, 3].map((row) => cols.map((c) => c[row]));
    this.inverse = invert(this.allocation);
  }

  /** Per-motor thrusts for a collective thrust (N) and body torque (N m). */
  mix(thrust: number, torque: Vec3): number[] {
    const base = this.apply([thrust, torque[0], torque[1], 0]);
    const yaw = this.apply([0, 0, 0, torque[2]]);

    // Largest share of the yaw request that keeps every motor inside its limits.
    let s = 1;
    for (let i = 0; i < base.length; i++) {
      const f = base[i] + yaw[i];
      if (f > this.maxThrust && yaw[i] > 0) s = Math.min(s, Math.max(0, (this.maxThrust - base[i]) / yaw[i]));
      if (f < this.minThrust && yaw[i] < 0) s = Math.min(s, Math.max(0, (this.minThrust - base[i]) / yaw[i]));
    }
    return base.map((b, i) => clamp(b + s * yaw[i], this.minThrust, this.maxThrust));
  }

  /** Collective thrust and body torque produced by a set of motor thrusts. */
  wrench(thrusts: number[]): number[] {
    return this.allocation.map((row) => row.reduce((s, a, i) => s + a * thrusts[i], 0));
  }

  private apply(u: number[]): number[] {
    return this.inverse.map((row) => row.reduce((s, a, j) => s + a * u[j], 0));
  }
}
