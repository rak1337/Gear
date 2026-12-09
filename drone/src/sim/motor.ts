// Brushless motor + ESC + propeller, modelled as a DC motor driving an aerodynamic load.
//
//   ESC:    applied voltage  V = duty * Vbat
//   Motor:  current          I = (V - omega / Kv) / R           (back-EMF opposes the supply)
//           shaft torque     Qm = Kt (I - I0)                   (Kt = 1 / Kv in SI units)
//   Prop:   thrust           T = kT rho omega^2,   drag torque Qa = kQ rho omega^2
//   Rotor:  J d(omega)/dt = Qm - Qa
//
// The spin-up lag, the current draw and the thrust ceiling all fall out of these equations; none
// of them is a tuned constant.

import { MOTOR, PROP } from '../airframe/spec';
import { clamp } from '../math/vec';

/** rad/s per volt. */
export const KV_SI = (MOTOR.kv * 2 * Math.PI) / 60;
/** N m per amp. */
export const KT_SI = 1 / KV_SI;

/** Thrust per (rad/s)^2 per unit air density. T = kT * rho * omega^2. */
export const KT_PROP = (PROP.ct * Math.pow(PROP.diameter, 4)) / (4 * Math.PI * Math.PI);
/** Drag torque per (rad/s)^2 per unit air density. Q = kQ * rho * omega^2. */
export const KQ_PROP = (PROP.cp * Math.pow(PROP.diameter, 5)) / (8 * Math.PI ** 3);

/** Smooth friction so the model has no discontinuity at standstill. */
export const friction = (omega: number) => KT_SI * MOTOR.noLoadCurrent * Math.tanh(omega / 5);

export class Motor {
  /** rad/s */
  omega = 0;
  /** Winding current, A. Negative while the ESC actively brakes. */
  current = 0;
  /** Net shaft torque on the rotor, N m. The frame feels the opposite. */
  shaftTorque = 0;
  /** N */
  thrust = 0;
  /** Current drawn from the battery by this ESC, A. */
  batteryCurrent = 0;
  /** Last commanded duty, 0..1. */
  duty = 0;
  /**
   * Share of a healthy blade's lift the prop still makes, 0..1. A chipped blade loses thrust and
   * some drag, and unbalances the rotor, which shakes the frame.
   */
  health = 1;
  /** Thrust multiplier from the airflow around the rotor: ground effect, vortex ring, rain. */
  aero = 1;

  step(duty: number, vbat: number, rho: number, dt: number) {
    this.duty = clamp(duty, 0, 1);
    const v = this.duty * vbat;
    const i = clamp((v - this.omega / KV_SI) / MOTOR.resistance, -MOTOR.currentLimit, MOTOR.currentLimit);
    const qm = KT_SI * i - friction(this.omega);
    const qa = KQ_PROP * rho * this.omega * this.omega * (0.4 + 0.6 * this.health);
    this.omega = Math.max(0, this.omega + ((qm - qa) / MOTOR.rotorInertia) * dt);
    this.current = i;
    this.shaftTorque = qm;
    this.thrust = KT_PROP * rho * this.omega * this.omega * this.health * this.aero;
    // An ESC is a buck converter: battery current is winding current scaled by duty.
    this.batteryCurrent = this.duty * i;
  }

  get rpm() {
    return (this.omega * 60) / (2 * Math.PI);
  }
}

/**
 * The duty that holds a given speed in steady state at a given battery voltage. Real flight
 * controllers do the same job with thrust linearisation and battery-voltage compensation.
 */
export function dutyForOmega(omega: number, vbat: number, rho: number): number {
  const q = KQ_PROP * rho * omega * omega + friction(omega);
  const i = q / KT_SI;
  return (omega / KV_SI + i * MOTOR.resistance) / vbat;
}

/** Steady-state speed at a duty and battery voltage (the quadratic from the equations above). */
export function steadyOmega(duty: number, vbat: number, rho: number): number {
  const a = KQ_PROP * rho;
  const b = KT_SI / (KV_SI * MOTOR.resistance);
  const c = -(KT_SI * ((duty * vbat) / MOTOR.resistance) - KT_SI * MOTOR.noLoadCurrent);
  return Math.max(0, (-b + Math.sqrt(b * b - 4 * a * c)) / (2 * a));
}

export const thrustAt = (omega: number, rho: number) => KT_PROP * rho * omega * omega;
export const omegaForThrust = (thrust: number, rho: number) => Math.sqrt(Math.max(0, thrust) / (KT_PROP * rho));
