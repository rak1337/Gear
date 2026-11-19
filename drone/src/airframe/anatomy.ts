// The illustrated parts catalogue: every part on the GX-4, what it does, its key numbers, and what
// happens to the craft without it. Numbers come from spec.ts and from the hover budget, never typed
// in here, so the catalogue cannot drift from the simulation.

import { hoverPoint } from './budget';
import { BATTERY, GEAR, MOTOR, MOTORS, PARTS, PROP, type Part } from './spec';
import { KT_SI } from '../sim/motor';

export interface Item {
  /** Item number on the drawing and in the parts list. */
  n: number;
  partNo: string;
  name: string;
  /** Part ids in spec.ts that this item covers (four for the per-arm parts). */
  parts: string[];
  role: string;
  without: string;
  /** Label and value rows for the spec card. */
  specs: () => [string, string][];
}

const IN = 0.0254;
const perArm = (kind: string) => MOTORS.map((m) => `${kind}-${m.id}`);
const part = (id: string): Part => PARTS.find((p) => p.id === id)!;
const kg = (ids: string[]) => ids.reduce((s, id) => s + part(id).mass, 0);
const g = (x: number) => `${Math.round(x * 1000)} g`;
const mm = (x: number) => `${Math.round(x * 1000)} mm`;
const ARM = Math.hypot(MOTORS[0].pos[0], MOTORS[0].pos[1]);

// The hover point is worth computing once; the catalogue only reads it.
let hp: ReturnType<typeof hoverPoint> | undefined;
const hover = () => (hp ??= hoverPoint(PARTS));
const avgMotor = () => {
  const m = hover().motors;
  const avg = (f: (x: (typeof m)[number]) => number) => m.reduce((s, x) => s + f(x), 0) / m.length;
  return { rpm: avg((x) => x.rpm), thrust: avg((x) => x.thrust), current: avg((x) => x.current), input: avg((x) => x.input), copper: avg((x) => x.copper), duty: avg((x) => x.duty) };
};
const load = (id: string) => hover().loads.find((l) => l.id === id)!;

export const ITEMS: Item[] = [
  {
    n: 1, partNo: 'GX4-101', name: 'Centre frame', parts: ['frame'],
    role: 'Two carbon plates held apart by aluminium standoffs. Every other part bolts to it, and it carries the arms’ bending loads into one stiff box.',
    without: 'Nothing holds the motors in line. A frame that flexes or cracks shows up first as vibration in the gyros, then as an attitude loop that cannot settle.',
    specs: () => [
      ['Plates', `2 × ${mm(0.3)} octagon, carbon`],
      ['Plate spacing', mm(0.044)],
      ['Mass', g(part('frame').mass)],
    ],
  },
  {
    n: 2, partNo: 'GX4-102', name: 'Arm', parts: perArm('arm'),
    role: 'A carbon tube from the frame to the motor. Its length is the lever: roll and pitch torque is thrust difference times arm length.',
    without: `No lever, no attitude control. A shorter arm needs a bigger thrust difference for the same torque; at ${mm(ARM)} from the centre, 1 N of difference gives ${(ARM * Math.SQRT1_2).toFixed(2)} N m about each axis.`,
    specs: () => [
      ['Tube', '25 mm carbon, 360 mm long'],
      ['Motor to centre', mm(ARM)],
      ['Wheelbase', `${mm(2 * ARM)} diagonal`],
      ['Mass', `${g(part('arm-M1').mass)} each`],
    ],
  },
  {
    n: 3, partNo: 'GX4-103', name: 'Landing gear', parts: ['gear'],
    role: 'Fixed skids that keep the props, the battery and the camera off the ground, and spread a landing load over four legs.',
    without: 'The craft sits on its battery and gimbal. Every landing goes into the pack and the lens, and the props are close enough to the ground to strike grass or stones.',
    specs: () => [
      ['Height below frame', mm(GEAR.height)],
      ['Track', mm(0.32)],
      ['Mass', g(part('gear').mass)],
    ],
  },
  {
    n: 4, partNo: 'GX4-201', name: 'Motor', parts: perArm('motor'),
    role: 'An outrunner brushless motor: the bell with its magnets spins around fixed windings. Two spin clockwise and two anticlockwise so their reaction torques cancel.',
    without: 'A quad cannot lose a motor. The opposite motor’s torque is no longer balanced, so it can hold level or hold heading, not both, and usually tumbles. Chapter 4 lets you try it.',
    specs: () => {
      const a = avgMotor();
      return [
        ['Velocity constant', `${MOTOR.kv} rpm per volt`],
        ['Torque constant', `${(KT_SI * 1000).toFixed(1)} mN m per amp`],
        ['Winding resistance', `${(MOTOR.resistance * 1000).toFixed(0)} mΩ`],
        ['At hover', `${a.rpm.toFixed(0)} rpm, ${a.current.toFixed(1)} A`],
        ['Heat at hover', `${a.copper.toFixed(1)} W each in the windings`],
        ['Mass', `${g(MOTOR.mass)} each`],
      ];
    },
  },
  {
    n: 5, partNo: 'GX4-202', name: 'Propeller', parts: perArm('prop'),
    role: 'Turns shaft power into thrust by pushing air down. Big, slow props are efficient: thrust grows with the square of speed, power with the cube.',
    without: 'No thrust from that arm. Fitting a clockwise prop on an anticlockwise motor is worse: it pushes air up, and the craft flips the moment it leaves the ground. A classic first-build error.',
    specs: () => {
      const a = avgMotor();
      return [
        ['Size', `${Math.round(PROP.diameter / IN)} × ${Math.round(PROP.pitch / IN)} in, 2 blade carbon`],
        ['Thrust coefficient', PROP.ct.toFixed(2)],
        ['Power coefficient', PROP.cp.toFixed(2)],
        ['Thrust at hover', `${a.thrust.toFixed(1)} N each`],
        ['Mass', `${g(PROP.mass)} each`],
      ];
    },
  },
  {
    n: 6, partNo: 'GX4-301', name: 'Speed controller', parts: perArm('esc'),
    role: 'The ESC switches the pack’s DC into three phases for its motor, thousands of times a second. The duty it is told to run sets the motor’s voltage.',
    without: 'The motor cannot run. An ESC that cuts out or overheats looks exactly like a motor failure, which is why they sit under the arms in the prop wash.',
    specs: () => {
      const a = avgMotor();
      return [
        ['Current limit', `${MOTOR.currentLimit} A`],
        ['Duty at hover', `${(a.duty * 100).toFixed(0)}%`],
        ['Power through it', `${a.input.toFixed(0)} W at hover`],
        ['Losses', 'Not modelled (real ESCs lose 2 to 5%)'],
        ['Mass', `${g(part('esc-M1').mass)} each`],
      ];
    },
  },
  {
    n: 7, partNo: 'GX4-302', name: 'Battery', parts: ['battery'],
    role: 'A six-cell lithium polymer pack, slung under the frame to keep the centre of gravity low. Its internal resistance makes the voltage sag under load.',
    without: `Everything stops. It is also the heaviest single part: ${((BATTERY.mass / kg(PARTS.map((p) => p.id))) * 100).toFixed(0)}% of the craft. A bigger pack flies longer only until its own weight eats the gain.`,
    specs: () => {
      const h = hover();
      return [
        ['Cells', `${BATTERY.cells}S, ${(BATTERY.cells * 4.2).toFixed(1)} V full, ${(BATTERY.cells * 3.3).toFixed(1)} V empty`],
        ['Capacity', `${BATTERY.capacity} Ah, ${(BATTERY.capacity * BATTERY.cells * 3.7).toFixed(0)} Wh`],
        ['Internal resistance', `${(BATTERY.resistance * 1000).toFixed(0)} mΩ`],
        ['At hover, 60%', `${h.packCurrent.toFixed(1)} A, sags ${(h.ocv - h.vbat).toFixed(2)} V`],
        ['Mass', g(BATTERY.mass)],
      ];
    },
  },
  {
    n: 8, partNo: 'GX4-303', name: 'Power distribution', parts: ['pdb'],
    role: 'Bus bars that split the pack current four ways to the ESCs, plus the main connector and the regulator feed for the avionics.',
    without: 'No current reaches anything. A loose main connector is a single point of failure: every motor and the flight controller lose power at once.',
    specs: () => [
      ['Main connector', 'XT90'],
      ['Current at hover', `${hover().packCurrent.toFixed(1)} A`],
      ['Mass', `${g(part('pdb').mass)} with harness`],
    ],
  },
  {
    n: 9, partNo: 'GX4-401', name: 'Flight controller', parts: ['fc'],
    role: 'A small computer with gyros and accelerometers. It runs the control loops 250 times a second and sets each motor’s duty.',
    without: 'Nobody is flying. A quadcopter is unstable on its own: without the attitude loop correcting it, it tips over in well under a second.',
    specs: () => [
      ['Control loop', '250 Hz'],
      ['Sensors', 'IMU on vibration dampers, barometer'],
      ['Draw', `${load('fc').watts.toFixed(1)} W`],
      ['Mass', g(part('fc').mass)],
    ],
  },
  {
    n: 10, partNo: 'GX4-402', name: 'GPS and compass', parts: ['gps'],
    role: 'Satellite position and a magnetic heading, on a mast to keep the compass away from the magnetic fields of the power wiring.',
    without: 'No position hold. The craft still flies level on its gyros, but drifts with the wind, and without the compass its heading slowly wanders.',
    specs: () => [
      ['Mast height', mm(0.225)],
      ['Draw', `${load('gps').watts.toFixed(1)} W`],
      ['Mass', g(part('gps').mass)],
    ],
  },
  {
    n: 11, partNo: 'GX4-403', name: 'Radio', parts: ['radio'],
    role: 'The control link from the pilot and the telemetry link back. Two antennas at an angle, so one always sees the ground station.',
    without: 'No commands and no telemetry. The flight controller notices the lost link and runs its failsafe: hold, return home, or land. Chapter 4 covers the choice.',
    specs: () => [
      ['Antennas', '2, about 90° apart'],
      ['Draw', `${load('radio').watts.toFixed(1)} W`],
      ['Mass', g(part('radio').mass)],
    ],
  },
  {
    n: 12, partNo: 'GX4-501', name: 'Gimbal camera', parts: ['gimbal'],
    role: 'The payload: the reason the craft exists. Three small motors keep the camera level while the airframe tilts under it.',
    without: 'The craft flies longer and its centre of gravity moves back over the frame. Every other part is sized to carry this one.',
    specs: () => [
      ['Axes', '3, brushless'],
      ['Draw', `${load('gimbal').watts.toFixed(1)} W`],
      ['Mass', g(part('gimbal').mass)],
    ],
  },
];

const byPart = new Map(ITEMS.flatMap((it) => it.parts.map((p) => [p, it] as const)));
export const itemOf = (partId: string): Item => byPart.get(partId)!;
export const itemMass = (it: Item) => kg(it.parts);
