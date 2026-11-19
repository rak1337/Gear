// Mass and power budgets, worked out from the same models the simulation runs, at a steady hover
// in still air. Nothing here is a separate estimate: change a part or a motor constant and the
// budgets move with it.

import { Mixer } from '../fc/mixer';
import { Battery } from '../sim/battery';
import { KQ_PROP, KV_SI, dutyForOmega, friction, omegaForThrust } from '../sim/motor';
import { massProperties } from './mass';
import { BATTERY, ENV, MOTOR, MOTORS, PARTS, type Part, type PartGroup } from './spec';
import type { Vec3 } from '../math/vec';

/** The budgets assume a pack at 60%: the middle of a flight, not the fresh-off-the-charger peak. */
export const BUDGET_SOC = 0.6;
/** Endurance is counted down to 20% charge, the usual land-now reserve. */
export const RESERVE_SOC = 0.2;

export interface MotorPoint {
  thrust: number;
  omega: number;
  rpm: number;
  duty: number;
  /** Winding current, A. */
  current: number;
  /** Power drawn from the bus through this ESC, W. */
  input: number;
  /** Power turned into airflow (prop drag torque times speed), W. */
  aero: number;
  /** Resistive heating in the windings, W. */
  copper: number;
  /** Bearing and iron losses, W. */
  iron: number;
}

export interface HoverPoint {
  mass: number;
  cg: Vec3;
  soc: number;
  /** Open-circuit and terminal voltage, V. */
  ocv: number;
  vbat: number;
  /** Total pack current, A. */
  packCurrent: number;
  motors: MotorPoint[];
  /** Per powered part: current and power at the terminal voltage. */
  loads: { id: string; current: number; watts: number }[];
}

/** Steady hover for a set of parts: each motor's share comes from the mixer, as in flight. */
export function hoverPoint(parts: Part[], soc = BUDGET_SOC, rho = ENV.rhoSeaLevel): HoverPoint {
  const { mass, cg } = massProperties(parts);
  const mixer = new Mixer(MOTORS, cg, 0, Infinity);
  const thrusts = mixer.mix(mass * ENV.g, [0, 0, 0]);
  const powered = parts.filter((p) => p.current);
  const avionics = powered.reduce((s, p) => s + (p.current ?? 0), 0);
  const ocv = new Battery(soc).openCircuitVoltage;

  // Pack voltage sags with the current it supplies, and the current depends on the voltage: a
  // fixed point that converges in a few rounds.
  let vbat = ocv;
  let motors: MotorPoint[] = [];
  let packCurrent = 0;
  for (let k = 0; k < 30; k++) {
    motors = thrusts.map((thrust) => {
      const omega = omegaForThrust(thrust, rho);
      const duty = dutyForOmega(omega, vbat, rho);
      const current = (duty * vbat - omega / KV_SI) / MOTOR.resistance;
      return {
        thrust, omega, duty, current,
        rpm: (omega * 60) / (2 * Math.PI),
        input: duty * vbat * current,
        aero: KQ_PROP * rho * omega ** 3,
        copper: current * current * MOTOR.resistance,
        iron: friction(omega) * omega,
      };
    });
    packCurrent = avionics + motors.reduce((s, m) => s + m.duty * m.current, 0);
    vbat = ocv - packCurrent * BATTERY.resistance;
  }
  return {
    mass, cg, soc, ocv, vbat, packCurrent, motors,
    loads: powered.map((p) => ({ id: p.id, current: p.current!, watts: p.current! * vbat })),
  };
}

export const GROUP_LABEL: Record<PartGroup, string> = {
  structure: 'Structure',
  propulsion: 'Propulsion',
  power: 'Power',
  avionics: 'Avionics',
  payload: 'Payload',
};

export function massBudget(parts: Part[] = PARTS) {
  return (Object.keys(GROUP_LABEL) as PartGroup[]).map((group) => ({
    group,
    label: GROUP_LABEL[group],
    kg: parts.filter((p) => p.group === group).reduce((s, p) => s + p.mass, 0),
  }));
}

export interface PowerRow { key: string; label: string; watts: number; useful?: boolean }

/** Where the pack's power goes at hover. The rows add up to open-circuit voltage times current. */
export function powerBudget(hp: HoverPoint): PowerRow[] {
  const sum = (f: (m: MotorPoint) => number) => hp.motors.reduce((s, m) => s + f(m), 0);
  return [
    { key: 'lift', label: 'Into the air', watts: sum((m) => m.aero), useful: true },
    { key: 'copper', label: 'Motor windings', watts: sum((m) => m.copper) },
    { key: 'iron', label: 'Motor bearings and iron', watts: sum((m) => m.iron) },
    { key: 'pack', label: 'Pack resistance', watts: hp.packCurrent ** 2 * BATTERY.resistance },
    { key: 'avionics', label: 'Avionics and payload', watts: hp.loads.reduce((s, l) => s + l.watts, 0) },
  ];
}

/** Minutes of hover from a full pack down to the reserve, at the mid-pack draw. */
export function endurance(parts: Part[] = PARTS) {
  const hp = hoverPoint(parts);
  return (((1 - RESERVE_SOC) * BATTERY.capacity) / hp.packCurrent) * 60;
}

/** What carrying some parts costs: the extra hover power and the flight time it takes. */
export function massCost(ids: string[]) {
  const without = PARTS.filter((p) => !ids.includes(p.id));
  const a = hoverPoint(PARTS), b = hoverPoint(without);
  return {
    kg: a.mass - b.mass,
    watts: a.ocv * a.packCurrent - b.ocv * b.packCurrent,
    minutes: endurance(without) - endurance(PARTS),
    cgWithout: b.cg,
  };
}
