// Drone airframe GX-4: a 5 kg-class X-configuration survey/inspection quadcopter.
//
// Every constant the simulation runs on lives here, with its unit and where the number came from.
// Body frame is FLU (x forward, y left, z up). Origin is the centre of the frame's top plate.

import type { Vec3 } from '../math/vec';

export const ENV = {
  /** Standard gravity, m/s^2. */
  g: 9.80665,
  /** ISA sea-level air density, kg/m^3. The atmosphere model scales it for elevation and temperature. */
  rhoSeaLevel: 1.225,
  /** ISA sea-level pressure, Pa, and the specific gas constant of dry air, J/(kg K). */
  pSeaLevel: 101325,
  rAir: 287.05,
  /**
   * Earth's magnetic field at the test site, uT: 50 uT total at 60 degrees inclination, zero
   * declination. Mid-latitude values (the WMM gives 45-55 uT, 55-70 degrees, across Europe and the US).
   */
  magField: 50,
  magInclination: (60 * Math.PI) / 180,
};

export type PartGroup =
  | 'structure'
  | 'propulsion'
  | 'power'
  | 'avionics'
  | 'payload';

export interface Part {
  id: string;
  name: string;
  group: PartGroup;
  /** kg */
  mass: number;
  /** Centre of the part in the body frame, m. */
  pos: Vec3;
  /** Bounding box (x, y, z), m. Used for inertia and for the grey-box model. */
  size: Vec3;
  note: string;
  /** Current drawn from the pack, A at pack voltage. Only for parts powered off the main bus. */
  current?: number;
}

/** Motor-to-centre distance, m. A 900 mm diagonal wheelbase. */
const ARM = 0.45;
const D45 = ARM * Math.SQRT1_2;

export interface MotorMount {
  id: string;
  /** Position in the body frame, m. */
  pos: Vec3;
  /** +1 = counter-clockwise seen from above, -1 = clockwise. */
  spin: 1 | -1;
}

/**
 * Motor numbering and spin directions follow the common ArduPilot "Quad X" layout, so what you
 * learn here maps onto real flight-controller documentation.
 */
export const MOTORS: MotorMount[] = [
  { id: 'M1', pos: [D45, -D45, 0.03], spin: 1 }, // front right, CCW
  { id: 'M2', pos: [-D45, D45, 0.03], spin: 1 }, // rear left, CCW
  { id: 'M3', pos: [D45, D45, 0.03], spin: -1 }, // front left, CW
  { id: 'M4', pos: [-D45, -D45, 0.03], spin: -1 }, // rear right, CW
];

export const MOTOR = {
  /** Velocity constant, rpm/V. A 62xx-class motor matched to 18" props on 6S. */
  kv: 340,
  /** Phase-to-phase winding resistance, ohm. Typical for this class (40-80 mOhm). */
  resistance: 0.06,
  /** No-load current, A. Models bearing and iron losses as a constant drag torque. */
  noLoadCurrent: 0.8,
  /** ESC current limit, A. */
  currentLimit: 60,
  /** Motor bell + propeller rotational inertia, kg m^2 (60 g prop as a rod: m L^2 / 12, + bell). */
  rotorInertia: 1.2e-3,
  /** Mass of one motor, kg. */
  mass: 0.29,
};

export const PROP = {
  /** Diameter, m (18 inch). */
  diameter: 0.457,
  /** Pitch, m (6 inch). Not used by the model directly; CT and CP already include it. */
  pitch: 0.152,
  /**
   * Static thrust coefficient: T = CT * rho * n^2 * D^4, n in rev/s. Typical low-pitch carbon
   * props measure 0.08-0.11.
   */
  ct: 0.08,
  /**
   * Static power coefficient: P = CP * rho * n^3 * D^5. With CT = 0.08 this gives a hover
   * figure of merit near 0.6, typical of real multirotor props.
   */
  cp: 0.03,
  /** Mass of one prop, kg. */
  mass: 0.06,
};

export const BATTERY = {
  /** Cells in series (6S). */
  cells: 6,
  /** Rated capacity, Ah. */
  capacity: 10,
  /** Pack internal resistance, ohm (about 3 mOhm per cell, healthy pack at 25 C). */
  resistance: 0.018,
  /**
   * Open-circuit voltage per cell against state of charge: typical LiPo discharge curve. Below
   * the rated 0% a little more charge can be dragged out, but the voltage falls off a cliff (and
   * the cells are damaged).
   */
  ocvCurve: [
    [-0.05, 2.4],
    [0.0, 3.3],
    [0.05, 3.5],
    [0.1, 3.6],
    [0.2, 3.7],
    [0.4, 3.78],
    [0.6, 3.87],
    [0.8, 4.0],
    [1.0, 4.2],
  ] as [number, number][],
  mass: 1.35,
};

export const AERO = {
  /**
   * Drag area Cd*A along each body axis (x forward, y left, z up), m^2. A 5 kg quad with a gimbal
   * measures roughly 0.05-0.1 m^2 edge-on; face-on, the frame plates and rotor discs add more.
   */
  dragArea: [0.08, 0.08, 0.12] as [number, number, number],
  /**
   * Rotor drag (H-force): a rotor moving edgewise through the air tilts its thrust back, giving a
   * drag that grows with thrust and airspeed, F = -k T v. Measured values on quadrotors put k at
   * 0.005-0.01 s/m. It is why a multirotor's accelerometer can sense airspeed at all.
   */
  rotorDrag: 0.008,
  /** Rotational damping from the rotor discs, N m s/rad. */
  rotationalDamping: 0.02,
};

export const GEAR = {
  /** Distance from the frame origin down to the bottom of the landing gear, m. */
  height: 0.24,
};

/**
 * What the airframe survives on contact. Skids and carbon arms take a firm landing; beyond these
 * the arms crack or the props strike. Approximations for a 5 kg class frame.
 */
export const CRASH = {
  /** Vertical touchdown speed that breaks the gear, m/s (a drop from about 0.45 m). */
  vertical: 3,
  /** Horizontal speed at touchdown that trips the craft over its skids, m/s. */
  horizontal: 3,
  /** Tilt at touchdown that puts a prop into the ground, rad. */
  tilt: (40 * Math.PI) / 180,
  /** Radius of the sphere around the body, and of each rotor disc, used for obstacle strikes, m. */
  bodyRadius: 0.2,
};

/**
 * Sensors. Noise figures are for the whole installed sensor, vibration included, which is far
 * larger than the bare datasheet noise density.
 */
export const SENSORS = {
  /** Gyro noise, rad/s RMS at 250 Hz (ICM-42688 datasheet noise is ~0.0006; the rest is vibration). */
  gyroNoise: 0.003,
  /** Residual gyro bias after the power-on calibration, rad/s (about 0.02 deg/s). */
  gyroBias: 0.0003,
  /** Accelerometer noise, m/s^2 RMS, on vibration dampers. */
  accelNoise: 0.25,
  /** Residual accelerometer bias, m/s^2. */
  accelBias: 0.04,
  /** Accelerometer vibration per unit of prop imbalance at hover speed, m/s^2. */
  vibration: 20,
  /** Compass noise, uT RMS. */
  magNoise: 0.4,
  /** Compass field from the power wiring per amp of pack current, uT/A (the mast keeps it small). */
  magPerAmp: 0.02,
  /** Barometer noise, m RMS (MS5611 class with foam over the port). */
  baroNoise: 0.12,
  /** Barometer drift, m RMS over a few minutes, as the board warms. */
  baroDrift: 0.4,
  /** GNSS update rate, Hz. */
  gpsRate: 5,
  /**
   * Horizontal and vertical GNSS position error, m RMS. Most of it is slowly wandering (time
   * constant gpsTau), as a single-band receiver without RTK corrections shows. u-blox M8/M9: 1.5-2.5 m CEP.
   */
  gpsErrorH: 0.8,
  gpsErrorV: 1.4,
  gpsTau: 60,
  /** GNSS velocity noise, m/s RMS. */
  gpsVelNoise: 0.05,
  /** Downward lidar range, m (LightWare SF11-class), and its noise, m RMS. */
  lidarRange: 40,
  lidarNoise: 0.03,
  /** Forward depth sensor range, m (stereo or ToF obstacle sensor). It cannot see wires. */
  depthRange: 20,
};

/** Control link: 2.4 GHz, 100 mW transmitter, receiver with diversity antennas. */
export const LINK = {
  /** Transmit power, dBm, plus both antenna gains, dB. */
  txPower: 20,
  antennaGain: 4,
  /** Fade margin for ground reflections and body blocking, dB. */
  fadeMargin: 10,
  /** Receiver sensitivity at the control-packet rate, dBm. */
  sensitivity: -90,
  /** Stick-to-flight-controller latency, s. */
  latency: 0.04,
  /** How long the link must be gone before the failsafe acts, s (ArduPilot FS_THR waits 1 s). */
  failsafeDelay: 1,
};

/** Failsafe and automatic-flight settings, with ArduPilot's defaults where it has one. */
export const AUTO = {
  /** Return-to-launch altitude above home, m (RTL_ALT 15 m). */
  rtlAlt: 15,
  /** Landing descent speeds, m/s: fast above 10 m (LAND_SPEED_HIGH), slow below (LAND_SPEED 0.5). */
  landFast: 1.5,
  landSlow: 0.5,
  /** Battery failsafe trigger, fraction of capacity left. */
  batteryFailsafe: 0.2,
  /** Waypoint acceptance radius, m (WPNAV_RADIUS 2 m). */
  wpRadius: 2,
  /** Deceleration the obstacle avoidance plans to stop with, m/s^2, and the gap it keeps, m. */
  avoidDecel: 2.5,
  avoidMargin: 3,
};

function motorParts(): Part[] {
  return MOTORS.flatMap((m) => {
    const [x, y] = m.pos;
    const dir: Vec3 = [x / ARM, y / ARM, 0];
    return [
      {
        id: `arm-${m.id}`,
        name: `Arm ${m.id}`,
        group: 'structure' as const,
        mass: 0.09,
        pos: [dir[0] * ARM * 0.55, dir[1] * ARM * 0.55, 0],
        size: [0.025, 0.025, 0.025],
        note: '25 mm carbon tube, 360 mm long.',
      },
      {
        id: `esc-${m.id}`,
        name: `ESC ${m.id}`,
        group: 'power' as const,
        mass: 0.07,
        pos: [dir[0] * ARM * 0.65, dir[1] * ARM * 0.65, -0.02],
        size: [0.06, 0.03, 0.015],
        note: '60 A ESC, mounted under the arm for airflow cooling.',
      },
      {
        id: `motor-${m.id}`,
        name: `Motor ${m.id}`,
        group: 'propulsion' as const,
        mass: MOTOR.mass,
        pos: m.pos,
        size: [0.07, 0.07, 0.04],
        note: `${MOTOR.kv} KV, ${m.spin === 1 ? 'counter-clockwise' : 'clockwise'}.`,
      },
      {
        id: `prop-${m.id}`,
        name: `Propeller ${m.id}`,
        group: 'propulsion' as const,
        mass: PROP.mass,
        pos: [m.pos[0], m.pos[1], m.pos[2] + 0.035],
        size: [PROP.diameter, 0.04, 0.008],
        note: '18 x 6 inch carbon fibre.',
      },
    ];
  });
}

export const PARTS: Part[] = [
  {
    id: 'frame',
    name: 'Centre frame',
    group: 'structure',
    mass: 0.55,
    pos: [0, 0, 0],
    size: [0.26, 0.26, 0.04],
    note: 'Twin carbon plates with aluminium standoffs.',
  },
  ...motorParts(),
  {
    id: 'battery',
    name: 'Battery 6S 10 Ah',
    group: 'power',
    mass: BATTERY.mass,
    pos: [0, 0, -0.07],
    size: [0.2, 0.09, 0.07],
    note: 'LiPo, slung under the frame to keep the centre of gravity low.',
  },
  {
    id: 'pdb',
    name: 'Power distribution + wiring',
    group: 'power',
    mass: 0.25,
    pos: [0, 0, 0.02],
    size: [0.12, 0.12, 0.02],
    note: 'Bus bars, XT90 connector, harness.',
  },
  {
    id: 'fc',
    name: 'Flight controller + IMU',
    group: 'avionics',
    mass: 0.06,
    pos: [0, 0, 0.04],
    size: [0.05, 0.05, 0.015],
    note: 'Runs the control loops. IMU on vibration dampers.',
    /** About 2.5 W: an H7-class flight controller with its 5 V regulator (Pixhawk 6X: 2-3 W). */
    current: 0.12,
  },
  {
    id: 'gps',
    name: 'GPS + compass mast',
    group: 'avionics',
    mass: 0.08,
    pos: [-0.1, 0, 0.18],
    size: [0.06, 0.06, 0.2],
    note: 'Raised away from power wiring to reduce magnetic interference.',
    /** About 1 W: a multi-band GNSS receiver plus compass (u-blox F9P modules: 0.5-1 W). */
    current: 0.05,
  },
  {
    id: 'radio',
    name: 'Radio receiver + telemetry',
    group: 'avionics',
    mass: 0.05,
    pos: [-0.08, 0, 0.04],
    size: [0.05, 0.04, 0.015],
    note: 'Control link and telemetry downlink.',
    /** About 3 W: a receiver plus a 1 W telemetry radio transmitting part of the time. */
    current: 0.13,
  },
  {
    id: 'gear',
    name: 'Landing gear',
    group: 'structure',
    mass: 0.35,
    pos: [0, 0, -0.15],
    size: [0.35, 0.3, 0.18],
    note: 'Fixed skids.',
  },
  {
    id: 'gimbal',
    name: 'Gimbal camera',
    group: 'payload',
    mass: 0.6,
    pos: [0.12, 0, -0.12],
    size: [0.1, 0.1, 0.12],
    note: '3-axis stabilised camera. Shifts the centre of gravity forward and down.',
    /** About 6.7 W: three brushless gimbal motors holding position plus the camera (5-10 W). */
    current: 0.3,
  },
];

/** Everything on the bus that is not a motor, A at pack voltage. */
export const AVIONICS_CURRENT = PARTS.reduce((s, p) => s + (p.current ?? 0), 0);
