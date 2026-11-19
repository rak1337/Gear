// LiPo pack: open-circuit voltage from a discharge curve, minus the drop across the internal
// resistance. Under load the voltage sags, so the motors have less headroom exactly when they need
// it most. Cold derating and ageing come in Phase 4.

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

  constructor(soc = 1) {
    this.soc = soc;
    this.voltage = this.openCircuitVoltage;
  }

  get openCircuitVoltage() {
    return BATTERY.cells * ocvPerCell(this.soc);
  }

  step(current: number, dt: number) {
    this.current = current;
    const ah = (current * dt) / 3600;
    this.consumed += ah;
    this.soc = Math.max(0, this.soc - ah / BATTERY.capacity);
    this.voltage = Math.max(0, this.openCircuitVoltage - current * BATTERY.resistance);
  }
}
