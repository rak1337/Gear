// Chapter 4, Faults: inject failures, set the failsafes, and watch the sensors the flight
// controller relies on. Faults change the physics or the sensors; the flight controller is
// never told.

import { MOTORS } from '../../airframe/spec';
import { NO_FAULTS, activeFaults, type Faults, type PidTune } from '../../sim/faults';
import { quat, vec } from '../../math/vec';
import type { App } from '../app';
import { check, h, readouts, select, slider } from '../dom';

type MotorSel = 'none' | '0' | '1' | '2' | '3';
const motorOptions: [MotorSel, string][] = [['none', 'None'], ...MOTORS.map((m, i) => [String(i) as MotorSel, m.id] as [MotorSel, string])];
const idx = (v: MotorSel) => (v === 'none' ? null : Number(v));

export class FaultsPanel {
  private sensors: ReturnType<typeof readouts>;
  private active: HTMLElement;
  private controls: { set(f: Faults): void }[] = [];
  private fs: { set(): void }[] = [];

  constructor(host: HTMLElement, private app: App) {
    const f = () => app.sim.faults;
    const push = (patch: Partial<Faults>) => app.do({ op: 'faults', f: { ...f(), ...patch } });

    const motorOut = select<MotorSel>({ label: 'Motor or ESC dead', value: 'none', options: motorOptions,
      onChange: (v) => push({ motorOut: idx(v) }), hint: 'Stops one motor. A quad has no spare.' });
    const propSel = select<MotorSel>({ label: 'Chipped prop', value: 'none', options: motorOptions,
      onChange: (v) => push({ propDamage: idx(v) === null ? null : { motor: idx(v)!, loss: lossValue } }),
      hint: 'Less lift, and an unbalanced rotor that shakes the IMU.' });
    let lossValue = 0.3;
    const loss = slider({ label: 'Lift lost', min: 0.1, max: 0.6, step: 0.05, value: lossValue, format: (v) => `${Math.round(v * 100)}%`,
      onInput: (v) => {
        lossValue = v;
        const p = f().propDamage;
        if (p) push({ propDamage: { motor: p.motor, loss: v } });
      } });
    const desync = select<MotorSel>({ label: 'ESC desync', value: 'none', options: motorOptions,
      onChange: (v) => push({ escDesync: idx(v) }), hint: 'The motor stalls for an instant after sharp throttle steps.' });
    const gps = check({ label: 'GNSS lost', value: false, onChange: (v) => push({ gpsDropout: v }),
      hint: 'No position fix. The autopilot lands level, drifting with the wind.' });
    const compass = slider({ label: 'Compass error', min: 0, max: 180, step: 5, value: 0, format: (v) => (v ? `${v}°` : 'none'),
      onInput: (v) => push({ compassError: v }), hint: 'Past about 60° position hold spirals outward ("toilet-bowling").' });
    const imu = check({ label: 'IMU drift', value: false, onChange: (v) => push({ imuDrift: v }),
      hint: 'Gyro bias walks off about 1°/s per minute.' });
    const radio = check({ label: 'Radio link lost', value: false, onChange: (v) => push({ radioLoss: v }),
      hint: 'After 1 s the radio failsafe takes over.' });
    const tune = select<PidTune>({ label: 'Controller tune', value: 'nominal',
      options: [['nominal', 'As tuned'], ['hot', 'Rate gains 7.5× too high'], ['soft', 'Gains a third of nominal']],
      onChange: (v) => push({ pidTune: v }), hint: 'Hot oscillates and diverges; soft lets the wind push it about.' });
    const payload = slider({ label: 'Payload hung 25 cm forward', min: 0, max: 2.5, step: 0.25, value: 0, format: (v) => (v ? `${v.toFixed(2)} kg` : 'none'),
      onInput: (v) => push({ payload: v }), hint: 'Moves the centre of gravity; the controller is not told.' });
    this.controls = [
      { set: (x) => motorOut.set((x.motorOut === null ? 'none' : String(x.motorOut)) as MotorSel) },
      { set: (x) => propSel.set((x.propDamage ? String(x.propDamage.motor) : 'none') as MotorSel) },
      { set: (x) => desync.set((x.escDesync === null ? 'none' : String(x.escDesync)) as MotorSel) },
      { set: (x) => gps.set(x.gpsDropout) }, { set: (x) => compass.set(x.compassError) }, { set: (x) => imu.set(x.imuDrift) },
      { set: (x) => radio.set(x.radioLoss) }, { set: (x) => tune.set(x.pidTune) }, { set: (x) => payload.set(x.payload) },
    ];

    const fsBattery = select<'rtl' | 'land' | 'off'>({ label: 'Battery below 20%', value: app.settings.failsafe.battery,
      options: [['rtl', 'Return to launch'], ['land', 'Land where it is'], ['off', 'Do nothing (warning only)']],
      onChange: (v) => app.do({ op: 'failsafe', f: { ...app.settings.failsafe, battery: v } }) });
    const fsRadio = select<'rtl' | 'land' | 'hover'>({ label: 'Radio link lost', value: app.settings.failsafe.radio,
      options: [['rtl', 'Return to launch'], ['land', 'Land where it is'], ['hover', 'Hold position']],
      onChange: (v) => app.do({ op: 'failsafe', f: { ...app.settings.failsafe, radio: v } }) });
    const fsAvoid = check({ label: 'Obstacle avoidance', value: app.settings.failsafe.avoid,
      onChange: (v) => app.do({ op: 'failsafe', f: { ...app.settings.failsafe, avoid: v } }),
      hint: 'Limits speed toward what the forward sensor sees. It cannot see wires.' });
    this.fs = [
      { set: () => fsBattery.set(app.settings.failsafe.battery) }, { set: () => fsRadio.set(app.settings.failsafe.radio) },
      { set: () => fsAvoid.set(app.settings.failsafe.avoid) },
    ];

    this.active = h('p', { class: 'active-faults', role: 'status' });
    this.sensors = readouts([
      ['sats', 'GNSS satellites'], ['est', 'Estimate off by'], ['hdg', 'Heading off by'], ['vib', 'Vibration'],
      ['link', 'Radio link'], ['range', 'From home'], ['lidar', 'Lidar height'], ['depth', 'Clear ahead'],
    ]);

    host.append(
      h('section', { 'aria-labelledby': 'inj-h' },
        h('h2', { id: 'inj-h' }, 'Inject', h('span', {}, 'applies at once')),
        this.active,
        motorOut.row, propSel.row, loss.row, desync.row, gps.row, compass.row, imu.row, radio.row, tune.row, payload.row,
        h('div', { class: 'chips' },
          h('button', { type: 'button', onclick: () => app.do({ op: 'charge', soc: 0.22 }) }, 'Drain pack to 22%'),
          h('button', { type: 'button', onclick: () => {
            app.do({ op: 'faults', f: { ...NO_FAULTS } });
            this.refresh();
          } }, 'Clear all faults'),
        ),
      ),
      h('section', { 'aria-labelledby': 'fs-h' }, h('h2', { id: 'fs-h' }, 'Failsafes'), fsBattery.row, fsRadio.row, fsAvoid.row),
      h('section', { 'aria-labelledby': 'sens-h' }, h('h2', { id: 'sens-h' }, 'Sensors', h('span', {}, 'truth vs flight controller')), this.sensors.dl),
    );
    this.vib = 0;
  }

  private vib: number;

  refresh() {
    for (const c of this.controls) c.set(this.app.sim.faults);
    for (const c of this.fs) c.set();
  }

  update() {
    const s = this.app.sim;
    const r = s.sensors.readings;
    const list = activeFaults(s.faults);
    this.active.textContent = list.length ? list.join(' · ') : 'No faults injected.';
    this.active.classList.toggle('warn', list.length > 0);
    const est = s.estimate;
    this.sensors.set('sats', r.gps.fix ? `${r.gps.sats}<small>in fix</small>` : `${r.gps.sats}<small>no fix</small>`, !r.gps.fix);
    const err = vec.norm(vec.sub(est.pos, s.body.pos));
    this.sensors.set('est', `${err.toFixed(1)}<small>m${est.posValid ? '' : ', not trusted'}</small>`, err > 3);
    const dy = quat.toEuler(est.q)[2] - quat.toEuler(s.body.q)[2];
    const hdg = Math.abs((Math.atan2(Math.sin(dy), Math.cos(dy)) * 180) / Math.PI);
    this.sensors.set('hdg', `${hdg.toFixed(0)}<small>°</small>`, hdg > 15);
    const a = r.accel;
    this.vib += (((a[2] - 9.81) ** 2) - this.vib) * 0.05;
    this.sensors.set('vib', `${Math.sqrt(this.vib).toFixed(1)}<small>m/s² RMS</small>`, Math.sqrt(this.vib) > 3);
    this.sensors.set('link', r.link.up ? `${r.link.rssi.toFixed(0)}<small>dBm</small>` : 'lost', !r.link.up);
    this.sensors.set('range', `${r.link.distance.toFixed(0)}<small>m</small>`);
    this.sensors.set('lidar', Number.isFinite(r.lidar) ? `${r.lidar.toFixed(1)}<small>m</small>` : 'no return');
    this.sensors.set('depth', Number.isFinite(r.depth) ? `${r.depth.toFixed(1)}<small>m</small>` : '20+<small>m</small>', r.depth < 8);
  }
}
