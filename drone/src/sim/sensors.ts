// What the flight controller actually gets to see. The physics knows the true state; the flight
// controller only gets these readings, each with the noise, bias, update rate and blind spots of
// a real part. Most crashes that are not pilot error start here.

import { LINK, MOTORS, SENSORS } from '../airframe/spec';
import type { Quat, Vec3 } from '../math/vec';
import { gauss, markov, quat, vec } from '../math/vec';
import type { Motor } from './motor';
import { World } from './world';

export interface GpsFix {
  pos: Vec3;
  vel: Vec3;
  /** A position fix is available. */
  fix: boolean;
  /** True on the control tick a new fix arrived. */
  fresh: boolean;
  /** Satellites used. */
  sats: number;
}

export interface Readings {
  /** Body rates, rad/s. */
  gyro: Vec3;
  /** Specific force, body frame, m/s^2 (reads +g up when sitting still). */
  accel: Vec3;
  /** Magnetic field, body frame, uT. */
  mag: Vec3;
  /** Height above the take-off point from air pressure, m. */
  baro: number;
  gps: GpsFix;
  /** Lidar range straight down the body z axis, m. NaN when there is no return. */
  lidar: number;
  /** Forward depth sensor: nearest return ahead, m. Infinity when clear. */
  depth: number;
  link: { up: boolean; rssi: number; distance: number };
}

/** Fault inputs the sensors need. */
export interface SensorFaults {
  gpsDropout: boolean;
  /** Compass mounting error, rad: the classic "compass installed rotated". */
  compassError: number;
  /** IMU drift: the gyro bias grows at this rate, rad/s per s. */
  gyroDriftRate: number;
  radioLoss: boolean;
}

export const NO_SENSOR_FAULTS: SensorFaults = { gpsDropout: false, compassError: 0, gyroDriftRate: 0, radioLoss: false };

export class Sensors {
  readonly readings: Readings;
  private gyroBias: Vec3;
  private accelBias: Vec3;
  private gpsErr: Vec3 = [0, 0, 0];
  private baroDrift = 0;
  private gpsClock = 0;
  private lidarClock = 0;
  /** Rotor phases, rad, for the vibration they shake into the IMU. */
  private phase = MOTORS.map(() => 0);
  /** Current sky blockage, refreshed with each GNSS epoch. */
  skyBlocked = 0;

  constructor(private rand: () => number, private home: Vec3, start: Vec3) {
    const r = () => gauss(rand);
    this.gyroBias = [r() * SENSORS.gyroBias, r() * SENSORS.gyroBias, r() * SENSORS.gyroBias];
    this.accelBias = [r() * SENSORS.accelBias, r() * SENSORS.accelBias, r() * SENSORS.accelBias];
    this.gpsErr = [r() * SENSORS.gpsErrorH, r() * SENSORS.gpsErrorH, r() * SENSORS.gpsErrorV];
    this.readings = {
      gyro: [0, 0, 0], accel: [0, 0, 9.81], mag: [0, 0, 0], baro: start[2] - home[2],
      gps: { pos: vec.add(start, this.gpsErr), vel: [0, 0, 0], fix: true, fresh: true, sats: 18 },
      lidar: NaN, depth: Infinity, link: { up: true, rssi: -40, distance: 0 },
    };
  }

  /**
   * Sample every sensor. Called at the controller rate with the true state.
   * specificForce: (total force - gravity) / mass, world frame.
   */
  update(
    dt: number,
    truth: { pos: Vec3; vel: Vec3; q: Quat; omega: Vec3 },
    specificForce: Vec3,
    motors: Motor[],
    imbalance: number[],
    packCurrent: number,
    world: World,
    rain: number,
    faults: SensorFaults,
  ) {
    const R = this.readings;
    const r = () => gauss(this.rand);
    const toBody = (v: Vec3) => quat.rotate(quat.conj(truth.q), v);

    // Vibration: each rotor's imbalance shakes the frame once per revolution. The IMU samples at
    // the controller rate, so rotor frequencies above 125 Hz alias down into what it reads.
    let vib = 0;
    motors.forEach((m, i) => {
      this.phase[i] = (this.phase[i] + m.omega * dt) % (Math.PI * 2);
      const hover = 350; // rad/s, near hover speed
      vib += SENSORS.vibration * imbalance[i] * (m.omega / hover) ** 2 * Math.sin(this.phase[i]);
    });

    if (faults.gyroDriftRate) {
      this.gyroBias = vec.add(this.gyroBias, [faults.gyroDriftRate * dt, 0.6 * faults.gyroDriftRate * dt, 0.3 * faults.gyroDriftRate * dt]);
    }
    const gn = SENSORS.gyroNoise;
    R.gyro = [
      truth.omega[0] + this.gyroBias[0] + gn * r() + 0.004 * vib,
      truth.omega[1] + this.gyroBias[1] + gn * r() + 0.004 * vib,
      truth.omega[2] + this.gyroBias[2] + gn * r(),
    ];
    const f = toBody(specificForce);
    const an = SENSORS.accelNoise;
    R.accel = [
      f[0] + this.accelBias[0] + an * r() + 0.5 * vib,
      f[1] + this.accelBias[1] + an * r() + 0.5 * vib,
      f[2] + this.accelBias[2] + an * r() + vib,
    ];

    // Compass: Earth's field, bent by nearby steel, plus the field of the pack current, then the
    // mounting error, read in the body frame.
    const field = vec.add(World.earthField(), world.magneticDisturbance(truth.pos));
    let mb = toBody(field);
    mb = vec.add(mb, [SENSORS.magPerAmp * packCurrent, 0, -SENSORS.magPerAmp * packCurrent]);
    if (faults.compassError) {
      const c = Math.cos(faults.compassError), s = Math.sin(faults.compassError);
      mb = [c * mb[0] - s * mb[1], s * mb[0] + c * mb[1], mb[2]];
    }
    const mn = SENSORS.magNoise;
    R.mag = [mb[0] + mn * r(), mb[1] + mn * r(), mb[2] + mn * r()];

    this.baroDrift = markov(this.baroDrift, SENSORS.baroDrift, 200, dt, this.rand);
    R.baro = truth.pos[2] - this.home[2] + this.baroDrift + SENSORS.baroNoise * r();

    // GNSS at 5 Hz. Buildings and trees that block the sky cut satellites and add multipath error.
    R.gps.fresh = false;
    this.gpsClock += dt;
    const tau = SENSORS.gpsTau;
    this.gpsErr = [
      markov(this.gpsErr[0], SENSORS.gpsErrorH * (1 + 3 * this.skyBlocked), tau, dt, this.rand),
      markov(this.gpsErr[1], SENSORS.gpsErrorH * (1 + 3 * this.skyBlocked), tau, dt, this.rand),
      markov(this.gpsErr[2], SENSORS.gpsErrorV * (1 + 3 * this.skyBlocked), tau, dt, this.rand),
    ];
    if (this.gpsClock >= 1 / SENSORS.gpsRate - 1e-9) {
      this.gpsClock = 0;
      this.skyBlocked = world.skyBlocked(truth.pos);
      const sats = Math.round(20 * (1 - this.skyBlocked) + r());
      const fix = !faults.gpsDropout && sats >= 6;
      const vn = SENSORS.gpsVelNoise * (1 + 3 * this.skyBlocked);
      R.gps = {
        pos: fix ? vec.add(truth.pos, this.gpsErr) : R.gps.pos,
        vel: fix ? [truth.vel[0] + vn * r(), truth.vel[1] + vn * r(), truth.vel[2] + vn * r()] : R.gps.vel,
        fix,
        fresh: fix,
        sats: faults.gpsDropout ? 0 : Math.max(0, sats),
      };
    }

    // Lidar down and the forward depth sensor at 50 Hz; heavy rain scatters the beam.
    this.lidarClock += dt;
    if (this.lidarClock >= 0.02 - 1e-9) {
      this.lidarClock = 0;
      const down = quat.rotate(truth.q, [0, 0, -1]);
      const d = world.raycast(truth.pos, down, SENSORS.lidarRange);
      const lost = rain > 0 && this.rand() < Math.min(0.5, rain / 100);
      R.lidar = d === Infinity || lost ? NaN : d + SENSORS.lidarNoise * r();
      // Depth: three beams across the nose, level with the horizon.
      const yaw = quat.toEuler(truth.q)[2];
      let near = Infinity;
      for (const off of [-0.3, 0, 0.3]) {
        const a = yaw + off;
        near = Math.min(near, world.raycast(truth.pos, [Math.cos(a), Math.sin(a), 0], SENSORS.depthRange, false));
      }
      R.depth = near;
    }

    // Control link: free-space path loss at 2.4 GHz against the receiver's sensitivity.
    const distance = vec.norm(vec.sub(truth.pos, this.home));
    const fspl = 20 * Math.log10(Math.max(distance, 1)) + 40.05;
    const rssi = LINK.txPower + LINK.antennaGain - fspl - LINK.fadeMargin;
    R.link = { up: !faults.radioLoss && rssi > LINK.sensitivity, rssi, distance };
  }
}
