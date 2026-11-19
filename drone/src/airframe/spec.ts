// Drone airframe GX-4: a 5 kg-class X-configuration survey/inspection quadcopter.
//
// Every constant the simulation runs on lives here, with its unit and where the number came from.
// Body frame is FLU (x forward, y left, z up). Origin is the centre of the frame's top plate.

import type { Vec3 } from '../math/vec';

export const ENV = {
  /** Standard gravity, m/s^2. */
  g: 9.80665,
  /** ISA sea-level air density, kg/m^3. Changes with altitude and temperature in Phase 4. */
  rhoSeaLevel: 1.225,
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
  /** Open-circuit voltage per cell against state of charge: typical LiPo discharge curve. */
  ocvCurve: [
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
   * Drag area Cd*A, m^2, applied isotropically to air-relative velocity. A 5 kg quad with a
   * gimbal measures roughly 0.05-0.1 m^2. Direction-dependent drag comes in Phase 4.
   */
  dragArea: 0.08,
  /** Rotational damping from the rotor discs, N m s/rad. */
  rotationalDamping: 0.02,
};

export const GEAR = {
  /** Distance from the frame origin down to the bottom of the landing gear, m. */
  height: 0.24,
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
