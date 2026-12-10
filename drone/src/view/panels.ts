// Side panels: the data plate (fixed facts about the airframe), live flight readouts, and the
// motor table. Built once, then only their text changes.

import { BATTERY, ENV, MOTOR, MOTORS, PROP } from '../airframe/spec';
import type { Sim, Telemetry } from '../sim/sim';

const IN = 0.0254;
const deg = (r: number) => (r * 180) / Math.PI;

export const LIMITS = {
  /** Motor duty at or above this is saturated: no margin left to control attitude. */
  dutySat: 0.98,
  /** Tilt above the controller's 30 degree command limit. */
  tiltDeg: 30,
  socLow: 0.3,
  socLand: 0.2,
};

function dl(host: HTMLElement, rows: [string, string, string?][]) {
  const cells = new Map<string, HTMLElement>();
  for (const [key, label, cls] of rows) {
    const div = document.createElement('div');
    if (cls) div.className = cls;
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    div.append(dt, dd);
    host.append(div);
    cells.set(key, dd);
  }
  return cells;
}

export class Panels {
  private plateEndurance: HTMLElement;
  private flight: Map<string, HTMLElement>;
  private rows: { tr: HTMLTableRowElement; cells: HTMLElement[]; fill: HTMLElement }[] = [];

  constructor(sim: Sim) {
    const mass = sim.props.mass;
    const maxThrust = 4 * sim.maxMotorThrust;
    const plate = document.getElementById('plate')!;
    const facts: [string, string][] = [
      ['Mass, all up', `${mass.toFixed(2)} kg`],
      ['Max thrust', `${maxThrust.toFixed(0)} N (${(maxThrust / ENV.g).toFixed(1)} kgf)`],
      ['Thrust to weight', (maxThrust / (mass * ENV.g)).toFixed(2)],
      ['Battery', `${BATTERY.cells}S LiPo, ${BATTERY.capacity} Ah`],
      ['Props', `${Math.round(PROP.diameter / IN)} × ${Math.round(PROP.pitch / IN)} in, 2 blade`],
      ['Motors', `${MOTOR.kv} Kv, ${MOTOR.currentLimit} A limit`],
      ['Endurance now', ''],
    ];
    for (const [k, v] of facts) {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      plate.append(dt, dd);
    }
    this.plateEndurance = plate.lastElementChild as HTMLElement;

    this.flight = dl(document.getElementById('flight-readouts')!, [
      ['alt', 'Height'],
      ['speed', 'Ground speed'],
      ['climb', 'Climb'],
      ['hdg', 'Heading'],
      ['roll', 'Roll'],
      ['pitch', 'Pitch'],
      ['volt', 'Pack'],
      ['amps', 'Draw'],
      ['soc', 'Charge left', 'wide'],
    ]);

    const tbody = document.querySelector('#motors tbody')!;
    MOTORS.forEach((m) => {
      const tr = document.createElement('tr');
      const name = document.createElement('td');
      name.innerHTML = `<b>${m.id}</b><span>${m.spin === 1 ? 'ccw' : 'cw'}</span>`;
      const cells = [0, 1, 2].map(() => document.createElement('td'));
      const bar = document.createElement('td');
      bar.className = 'bar';
      const track = document.createElement('div');
      track.className = 'track';
      const fill = document.createElement('div');
      fill.className = 'fill';
      track.append(fill);
      bar.append(track);
      tr.append(name, ...cells, bar);
      tbody.append(tr);
      this.rows.push({ tr, cells, fill });
    });
  }

  update(t: Telemetry) {
    const set = (k: string, v: string, unit = '', warn = false) => {
      const dd = this.flight.get(k)!;
      dd.innerHTML = unit ? `${v}<small>${unit}</small>` : v;
      dd.parentElement!.classList.toggle('warn', warn);
    };
    const [roll, pitch, yaw] = t.euler;
    const tilt = Math.max(Math.abs(deg(roll)), Math.abs(deg(pitch)));
    set('alt', t.agl.toFixed(1), 'm');
    set('speed', Math.hypot(t.vel[0], t.vel[1]).toFixed(1), 'm/s');
    set('climb', fmtSigned(t.vel[2], 1), 'm/s');
    // World x is east and y is north; yaw 0 faces east, so heading = 90 - yaw.
    set('hdg', String(Math.round((((90 - deg(yaw)) % 360) + 360) % 360)).padStart(3, '0'), '°');
    set('roll', fmtSigned(deg(roll), 1), '°', tilt > LIMITS.tiltDeg);
    set('pitch', fmtSigned(deg(pitch), 1), '°', tilt > LIMITS.tiltDeg);
    const b = t.battery;
    set('volt', b.voltage.toFixed(2), 'V', b.soc < LIMITS.socLand);
    set('amps', `${b.current.toFixed(1)}<small>A</small> ${(b.voltage * b.current).toFixed(0)}`, 'W');
    set('soc', `${(b.soc * 100).toFixed(0)}`, `%, ${(b.consumed * 1000).toFixed(0)} mAh used`, b.soc < LIMITS.socLow);

    const usable = Math.max(0, b.soc - LIMITS.socLand) * BATTERY.capacity;
    const min = (usable / Math.max(b.current, 0.1)) * 60;
    this.plateEndurance.textContent = t.onGround && b.current < 5 ? 'On ground' : b.soc < LIMITS.socLand ? 'Below 20%' : `${min.toFixed(0)} min to 20%`;

    t.motors.forEach((m, i) => {
      const r = this.rows[i];
      r.cells[0].textContent = m.rpm.toFixed(0);
      r.cells[1].textContent = m.thrust.toFixed(1);
      r.cells[2].textContent = m.current.toFixed(1);
      r.fill.style.width = `${Math.max(0, Math.min(1, m.duty)) * 100}%`;
      r.tr.classList.toggle('sat', m.duty >= LIMITS.dutySat);
    });
  }
}

function fmtSigned(v: number, d: number) {
  const s = v.toFixed(d);
  return Number(s) === 0 ? (0).toFixed(d) : v > 0 ? `+${s}` : s.replace('-', '−');
}
