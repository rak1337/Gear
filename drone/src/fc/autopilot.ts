// The autopilot: everything between the pilot's sticks and the controller's command. It holds the
// flight mode, runs the automatic modes (return to launch, land, missions), and watches for the
// three failsafes every survey drone has: battery, control link and GNSS. Like a real flight
// controller it only knows what the estimator and sensors tell it.

import { AUTO, LINK } from '../airframe/spec';
import type { Vec3 } from '../math/vec';
import { clamp, quat, vec } from '../math/vec';
import type { Readings } from '../sim/sensors';
import type { Avoid, Command, Setpoint } from './controller';
import { wrap } from './controller';
import type { Estimate } from './estimator';

export type PilotMode = 'position' | 'angle' | 'acro';
export type AutoMode = 'rtl' | 'land' | 'mission' | 'land-no-gps';

/** Stick positions, -1..1: x right, y forward, z up (climb or throttle), r yaw left. */
export interface Sticks {
  x: number;
  y: number;
  z: number;
  r: number;
}

export interface Waypoint {
  x: number;
  y: number;
  /** Height above home, m. */
  alt: number;
}

export interface FailsafeSettings {
  battery: 'rtl' | 'land' | 'off';
  radio: 'rtl' | 'land' | 'hover';
  /** Forward obstacle sensor limits speed toward what it sees. */
  avoid: boolean;
}

export const DEFAULT_FAILSAFE: FailsafeSettings = { battery: 'rtl', radio: 'rtl', avoid: true };

export interface Announcement {
  t: number;
  text: string;
  warn: boolean;
}

export const MODE_LABEL: Record<PilotMode | AutoMode, string> = {
  position: 'Position hold',
  angle: 'Angle',
  acro: 'Acro',
  rtl: 'Return to launch',
  land: 'Land',
  mission: 'Mission',
  'land-no-gps': 'Land, no position',
};

/** Pilot stick scaling per mode. */
const STICK = {
  /** Position mode: setpoint speed east/north (m/s), climb and descent (m/s), turn (rad/s). */
  speed: 3,
  climb: 2,
  descend: 1.2,
  turn: 0.8,
  /** Angle mode: tilt at full stick, rad (25 deg). */
  tilt: (25 * Math.PI) / 180,
  /** Acro: roll and pitch rate at full stick, rad/s (about 140 deg/s). */
  rate: 2.5,
  /** Throttle stick slew in angle and acro, per second. */
  throttle: 0.25,
};

interface Context {
  t: number;
  dt: number;
  est: Estimate;
  readings: Readings;
  /** Charge left as the flight controller counts it from the current sensor, 0..1. */
  soc: number;
  /** Touchdown contact: the land detector. */
  onGround: boolean;
  /** Collective thrust fraction the controller last asked for. */
  thrustFraction: number;
}

export class Autopilot {
  pilotMode: PilotMode = 'position';
  auto: AutoMode | null = null;
  armed = true;
  sticks: Sticks = { x: 0, y: 0, z: 0, r: 0 };
  /** Collective in angle and acro modes, 0..1. */
  throttle = 0;
  setpoint: Setpoint;
  home: Vec3;
  mission: Waypoint[] = [];
  missionEnd: 'rtl' | 'land' = 'rtl';
  wp = 0;
  failsafe: FailsafeSettings = { ...DEFAULT_FAILSAFE };
  log: Announcement[] = [];
  /** Distance to the obstacle the forward sensor sees, when avoidance is limiting the speed. */
  avoiding = Infinity;
  private phase: 'climb' | 'cruise' | 'final' = 'climb';
  private linkLost = 0;
  private linkFailsafe = false;
  private batteryFailsafe = false;
  private groundTime = 0;
  /** Sticks travel through the link: a short delay line at the controller rate. */
  private delay: Sticks[] = [];
  /** Stick positions after the transmitter's smoothing (keyboard keys are all-or-nothing). */
  private smooth: Sticks = { x: 0, y: 0, z: 0, r: 0 };

  constructor(start: Vec3, readonly restHeight: number, private controlHz: number) {
    this.home = [...start];
    this.setpoint = { pos: [...start], yaw: 0 };
  }

  say(t: number, text: string, warn = false) {
    this.log.push({ t, text, warn });
    if (this.log.length > 50) this.log.shift();
  }

  get mode(): PilotMode | AutoMode {
    return this.auto ?? this.pilotMode;
  }

  /** Arm and climb to a height above where the craft sits. */
  takeoff(est: Estimate, height = 5) {
    this.armed = true;
    this.auto = null;
    this.groundTime = 0;
    if (this.pilotMode === 'position') this.setpoint.pos = [est.pos[0], est.pos[1], est.pos[2] + height];
  }

  /** With an estimate, lands where the craft is. Without one, at the setpoint (the end of a mission). */
  land(t: number, est?: Estimate) {
    if (this.auto === 'land' || this.auto === 'land-no-gps') return;
    if (est) this.stopHere(est);
    this.auto = 'land';
    this.say(t, 'Landing');
  }

  rtl(t: number, est?: Estimate) {
    if (est) this.stopHere(est);
    this.auto = 'rtl';
    this.phase = 'climb';
    this.say(t, 'Returning to launch');
  }

  /**
   * Only position hold keeps the setpoint at the craft. In angle and acro it is left at the last
   * hold point, and in a mission it is the next waypoint.
   */
  private stopHere(est: Estimate) {
    if (this.auto || this.pilotMode !== 'position') this.setpoint = { pos: [...est.pos], yaw: quat.toEuler(est.q)[2] };
  }

  startMission(t: number, est: Estimate) {
    if (!this.mission.length) return;
    this.armed = true;
    this.auto = 'mission';
    this.wp = 0;
    this.phase = 'climb';
    this.groundTime = 0;
    this.setpoint.pos = [...est.pos];
    this.say(t, `Mission started, ${this.mission.length} waypoints`);
  }

  setPilotMode(m: PilotMode, est: Estimate, thrustFraction: number, t: number) {
    if (this.pilotMode === m && !this.auto) return;
    if (m !== 'position') this.throttle = this.armed ? thrustFraction : 0;
    else this.setpoint = { pos: [...est.pos], yaw: quat.toEuler(est.q)[2] };
    this.pilotMode = m;
    this.auto = null;
    this.say(t, `${MODE_LABEL[m]} mode`);
  }

  /** Is the pilot or autopilot asking to sit on the ground? Used by the land detector. */
  wantsGround(groundZ: number): boolean {
    if (!this.armed) return true;
    if (this.auto === 'land' || this.auto === 'land-no-gps') return true;
    if (this.auto) return false;
    if (this.pilotMode === 'position') return this.setpoint.pos[2] <= groundZ + this.restHeight + 0.05;
    return this.throttle < 0.15;
  }

  update(c: Context): Command {
    const { t, dt, est, readings } = c;

    // Sticks arrive LINK.latency late, and not at all while the link is down.
    this.delay.push({ ...this.sticks });
    const lag = Math.round(LINK.latency * this.controlHz);
    while (this.delay.length > lag + 1) this.delay.shift();
    let raw = this.delay[0];
    if (!readings.link.up) raw = { x: 0, y: 0, z: 0, r: 0 };
    const k = 1 - Math.exp(-dt / 0.12);
    const m = this.smooth;
    this.smooth = { x: m.x + (raw.x - m.x) * k, y: m.y + (raw.y - m.y) * k, z: m.z + (raw.z - m.z) * k, r: m.r + (raw.r - m.r) * k };
    const s = this.smooth;

    if (!readings.link.up) {
      this.linkLost += dt;
      if (this.linkLost > LINK.failsafeDelay && !this.linkFailsafe) {
        this.linkFailsafe = true;
        if (this.armed && !c.onGround) {
          const a = this.failsafe.radio;
          this.say(t, `Radio failsafe: link lost for ${LINK.failsafeDelay} s`, true);
          if (a === 'rtl' && est.posValid) this.rtl(t, est);
          else if (a === 'hover' && est.posValid) {
            this.auto = null;
            this.pilotMode = 'position';
            this.setpoint = { pos: [...est.pos], yaw: quat.toEuler(est.q)[2] };
            this.say(t, 'Holding position until the link returns');
          } else this.land(t, est);
        }
      }
    } else {
      if (this.linkFailsafe) this.say(t, 'Radio link restored');
      this.linkLost = 0;
      this.linkFailsafe = false;
    }

    // Battery failsafe, once. A landing already under way is the quickest way down, so it continues;
    // if the pilot breaks it off, the failsafe acts.
    const landing = this.auto === 'land' || this.auto === 'land-no-gps';
    if (!this.batteryFailsafe && c.soc < AUTO.batteryFailsafe && this.armed && !c.onGround && !landing) {
      this.batteryFailsafe = true;
      const a = this.failsafe.battery;
      if (a === 'off') this.say(t, `Battery below ${AUTO.batteryFailsafe * 100}%: failsafe disabled`, true);
      else {
        this.say(t, `Battery failsafe: below ${AUTO.batteryFailsafe * 100}%`, true);
        if (a === 'rtl' && est.posValid) this.rtl(t, est);
        else this.land(t, est);
      }
    }

    // GNSS failsafe: any mode that flies on position must stop the moment the estimate goes.
    const needsPosition = this.auto ? this.auto !== 'land-no-gps' : this.pilotMode === 'position';
    if (needsPosition && !est.posValid && this.armed && !c.onGround) {
      this.auto = 'land-no-gps';
      this.say(t, 'GNSS lost: landing without position hold, drifting with the wind', true);
    }

    // Land detector: touchdown while asking for the ground ends the flight.
    if (this.armed && c.onGround && (this.auto === 'land' || this.auto === 'land-no-gps')) {
      this.groundTime += dt;
      if (this.groundTime > 1) {
        this.armed = false;
        this.auto = null;
        this.pilotMode = 'position';
        this.setpoint = { pos: [...est.pos], yaw: quat.toEuler(est.q)[2] };
        this.say(t, 'Landed. Motors disarmed');
      }
    } else this.groundTime = 0;

    const avoid = this.avoidance(est, readings);
    const agl = Number.isFinite(readings.lidar) ? readings.lidar : Infinity;
    const landRate = agl > 10 ? -AUTO.landFast : -AUTO.landSlow;

    switch (this.auto) {
      case 'land':
        return { kind: 'position', pos: this.setpoint.pos, yaw: this.setpoint.yaw, climb: landRate };
      case 'land-no-gps':
        return { kind: 'level', climb: landRate, yawRate: 0 };
      case 'rtl':
        return this.rtlStep(t, est, avoid);
      case 'mission':
        return this.missionStep(t, est, avoid);
    }

    if (this.pilotMode === 'position') {
      const sp = this.setpoint;
      sp.pos[0] += s.x * STICK.speed * dt;
      sp.pos[1] += s.y * STICK.speed * dt;
      sp.pos[2] += (s.z > 0 ? STICK.climb : STICK.descend) * s.z * dt;
      sp.yaw = wrap(sp.yaw + s.r * STICK.turn * dt);
      // Do not let the setpoint run off ahead of a craft that cannot follow.
      const lead = vec.sub(sp.pos, est.pos);
      const h = Math.hypot(lead[0], lead[1]);
      if ((s.x || s.y) && h > 8) {
        sp.pos[0] = est.pos[0] + (lead[0] * 8) / h;
        sp.pos[1] = est.pos[1] + (lead[1] * 8) / h;
      }
      return { kind: 'position', pos: sp.pos, yaw: sp.yaw, avoid };
    }

    this.throttle = clamp(this.throttle + s.z * STICK.throttle * dt, 0, 1);
    if (this.pilotMode === 'angle') {
      return { kind: 'angle', roll: s.x * STICK.tilt, pitch: s.y * STICK.tilt, yawRate: s.r * STICK.turn, throttle: this.throttle };
    }
    return { kind: 'acro', rates: [s.x * STICK.rate, s.y * STICK.rate, s.r * STICK.turn], throttle: this.throttle };
  }

  private avoidance(est: Estimate, r: Readings): Avoid | undefined {
    this.avoiding = Infinity;
    if (!this.failsafe.avoid || !Number.isFinite(r.depth)) return undefined;
    const yaw = quat.toEuler(est.q)[2];
    const dir: Vec3 = [Math.cos(yaw), Math.sin(yaw), 0];
    // Only report it when it is actually limiting the speed.
    const along = vec.dot(est.vel, dir);
    if (r.depth - AUTO.avoidMargin < 2 + along * along / (2 * AUTO.avoidDecel)) this.avoiding = r.depth;
    return { dir, dist: r.depth };
  }

  private rtlStep(t: number, est: Estimate, avoid: Avoid | undefined): Command {
    const z = Math.max(est.pos[2], this.home[2] + AUTO.rtlAlt);
    const sp = this.setpoint;
    if (this.phase === 'climb') {
      sp.pos = [sp.pos[0], sp.pos[1], z];
      if (est.pos[2] > z - 0.5) {
        this.phase = 'cruise';
        sp.pos = [this.home[0], this.home[1], z];
      }
    } else if (this.phase === 'cruise') {
      const dx = this.home[0] - est.pos[0];
      const dy = this.home[1] - est.pos[1];
      if (Math.hypot(dx, dy) > 3) sp.yaw = Math.atan2(dy, dx);
      if (Math.hypot(dx, dy) < AUTO.wpRadius) {
        this.say(t, 'Over home, landing');
        this.auto = 'land';
      }
    }
    return { kind: 'position', pos: sp.pos, yaw: sp.yaw, avoid };
  }

  private missionStep(t: number, est: Estimate, avoid: Avoid | undefined): Command {
    const sp = this.setpoint;
    const w = this.mission[this.wp];
    const wz = this.home[2] + w.alt;
    if (this.phase === 'climb') {
      // Climb straight up to the first leg's height before setting off.
      sp.pos = [sp.pos[0], sp.pos[1], Math.max(wz, est.pos[2])];
      if (est.pos[2] > sp.pos[2] - 0.5) this.phase = 'cruise';
      return { kind: 'position', pos: sp.pos, yaw: sp.yaw };
    }
    sp.pos = [w.x, w.y, wz];
    const dx = w.x - est.pos[0];
    const dy = w.y - est.pos[1];
    const d = Math.hypot(dx, dy);
    if (d > 3) sp.yaw = Math.atan2(dy, dx);
    if (d < AUTO.wpRadius && Math.abs(wz - est.pos[2]) < 1) {
      this.say(t, `Waypoint ${this.wp + 1} reached`);
      this.wp++;
      if (this.wp >= this.mission.length) {
        this.wp = this.mission.length - 1;
        if (this.missionEnd === 'rtl') this.rtl(t);
        else this.land(t);
      }
    }
    return { kind: 'position', pos: sp.pos, yaw: sp.yaw, avoid };
  }
}

