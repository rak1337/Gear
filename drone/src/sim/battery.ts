// LiPo pack: open-circuit voltage from a discharge curve, minus the drop across the internal
// resistance. Under load the voltage sags, so the motors have less headroom exactly when they need
// it most.
//
// Cold: a LiPo's internal resistance roughly doubles between 25 and 0 deg C and keeps rising
// below, and less of the rated capacity can be drawn before the voltage collapses. Pilots warm
// packs before winter flights for this reason. Both curves are approximations of published
// discharge tests on LiPo cells (resistance x2 at 0 deg C, about 80% capacity at -10 deg C).

import { BATTERY } from '../airframe/spec';

function ocvPerCell(soc: number): number {
  const c = BATTERY.ocvCurve;
  if (soc <= c[0][0]) return c[0][1];
  for (let k = 1; k < c.length; k++) {
    if (soc <= c[k][0]) {
      const [s0, v0] = c[k - 1];
      const [s1, v1] = c[k];
      return v0 + ((v1 - v0) * (soc - s0)) / (s1 - s0);
    }
  }
  return c[c.length - 1][1];
}

export class Battery {
  /** State of charge, 0..1. */
  soc: number;
  /** Total pack current, A. */
  current = 0;
  /** Terminal voltage, V. */
  voltage: number;
  /** Charge drawn since start, Ah. */
  consumed = 0;

  /** Pack temperature, deg C. */
  temperature = 25;

  constructor(soc = 1, temperature = 25) {
    this.soc = soc;
    this.temperature = temperature;
    this.voltage = this.openCircuitVoltage;
  }

  /**
   * Internal resistance at the pack temperature, ohm. It also climbs steeply in the last 10% of
   * charge, which is why the voltage sags hardest just when the pack is nearly empty.
   */
  get resistance() {
    const empty = 1 + 3 * Math.max(0, Math.min(1, (0.1 - this.soc) / 0.1));
    return BATTERY.resistance * Math.exp(0.024 * Math.max(0, 25 - this.temperature)) * empty;
  }

  /** Usable share of the rated capacity at the pack temperature. */
  get capacityFactor() {
    return Math.max(0.5, 1 - 0.0055 * Math.max(0, 25 - this.temperature));
  }

  /** Charge the pack gives from full at its temperature, Ah. */
  get capacity() {
    return BATTERY.capacity * this.capacityFactor;
  }

  get openCircuitVoltage() {
    return BATTERY.cells * ocvPerCell(this.soc);
  }

  /**
   * Advance by dt at a pack current. The pack warms from its own resistive loss and cools into
   * the passing air: 1.35 kg at about 1 kJ/(kg K), losing about 1.5 W per kelvin above the air.
   */
  step(current: number, dt: number, air = this.temperature) {
    this.temperature += ((current * current * this.resistance - 1.5 * (this.temperature - air)) / 1350) * dt;
    this.current = current;
    const ah = (current * dt) / 3600;
    this.consumed += ah;
    this.soc = Math.max(BATTERY.ocvCurve[0][0], this.soc - ah / this.capacity);
    this.voltage = Math.max(0, this.openCircuitVoltage - current * this.resistance);
  }
}
