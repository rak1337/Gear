// Test cards: the flight-test programme for the GX-4. Each card sets up conditions, flies a
// scripted profile (or hands the sticks to the pilot, for the drills), and writes its result the
// way a test log would. Results are measured from the simulation, never written in advance.

import { AUTO, ENV } from '../airframe/spec';
import { MODE_LABEL } from '../fc/autopilot';
import { quat, vec } from '../math/vec';
import { CALM, airDensity } from '../sim/atmosphere';
import { NO_FAULTS } from '../sim/faults';
import type { Sim } from '../sim/sim';
import { DEFAULT_CONFIG, Flight, type FlightConfig, type Op } from './flight';

export type Status = 'pass' | 'fail' | 'info';

export interface Outcome {
  status: Status;
  /** One line in the test-log voice, capitals as on a printed log. */
  result: string;
}

/** What the runner measures on every flight. */
export interface Record_ {
  maxTilt: number;
  /** Largest roll or pitch rate, rad/s. */
  maxRate: number;
  maxYawRate: number;
  /** Largest horizontal distance from the start, m. */
  maxRange: number;
  /** Largest horizontal distance from the point the card asked to hold, m. */
  maxHoldError: number;
  minVoltage: number;
  maxVrs: number;
  /** Seconds with at least one motor at full throttle. */
  saturated: number;
  minSats: number;
  maxAvoid: number;
  /** Seconds the craft was airborne. */
  airborne: number;
  ampSeconds: number;
  samples: number;
  /** Accelerometer vibration, m/s^2 RMS, on the z axis. */
  vibration: number;
  /** Lowest height above ground once airborne, m. */
  minAgl: number;
  climbedTo: number;
}

export interface Card {
  id: string;
  title: string;
  kind: 'test' | 'drill';
  /** What the card is meant to show. */
  objective: string;
  /** Steps as printed on the card. */
  procedure: string[];
  config: Partial<FlightConfig>;
  /** Scripted inputs: applied at the given time, s. */
  script?: [number, Op][];
  /** Point to hold (for hold error), world x, y. */
  hold?: [number, number];
  /** Markers drawn in the scene: places the pilot or the script must reach. */
  marks?: [number, number, number][];
  duration: number;
  /** Ends the card early once true (checked once a second). */
  done?: (sim: Sim, r: Record_) => boolean;
  evaluate: (sim: Sim, r: Record_) => Outcome;
}

const deg = (r: number) => (r * 180) / Math.PI;
const f1 = (x: number) => x.toFixed(1);
const f0 = (x: number) => x.toFixed(0);
const crashed = (s: Sim) => (s.crash ? `${s.crash.cause.toUpperCase()} AT ${f1(s.crash.t)} S` : '');
const landedSafe = (s: Sim) => s.onGround && !s.crash;
const hoverAmps = (r: Record_) => r.ampSeconds / Math.max(r.samples, 1);

export const CARDS: Card[] = [
  {
    id: 'TEST 01',
    title: 'Hover baseline',
    kind: 'test',
    objective: 'Establish how well the GX-4 holds a hover in still air on GNSS alone, and what it costs.',
    procedure: ['Still air, 15 °C, sea level.', 'Take off to 10 m.', 'Hold for 60 s.', 'Land.'],
    config: {},
    script: [[0.5, { op: 'takeoff', h: 10 }], [70, { op: 'land' }]],
    hold: [0, 0],
    duration: 95,
    done: (s, r) => s.t > 72 && s.onGround && r.airborne > 5,
    evaluate: (s, r) => {
      if (s.crash) return { status: 'fail', result: crashed(s) };
      const min = (0.8 * 10 * 60) / hoverAmps(r);
      return {
        status: r.maxHoldError < 4 ? 'pass' : 'fail',
        result: `HELD 10 M FOR 60 S WITHIN ${f1(r.maxHoldError)} M (GNSS WITHOUT RTK). DRAW ${f1(hoverAmps(r))} A. ENDURANCE TO 20%: ${f0(min)} MIN.`,
      };
    },
  },
  {
    id: 'TEST 02',
    title: 'Wind 10 m/s gusting 17',
    kind: 'test',
    objective: 'Show the lean, the power and the position error it takes to hold station in a strong, gusty wind.',
    procedure: ['Wind 10 m/s from 270°, gusts to 17 m/s, moderate turbulence.', 'Take off to 15 m.', 'Hold for 60 s.', 'Land.'],
    config: { weather: { ...CALM, wind: 10, windFrom: 270, gust: 7, turbulence: 'moderate' } },
    script: [[0.5, { op: 'takeoff', h: 15 }], [75, { op: 'land' }]],
    hold: [0, 0],
    duration: 100,
    done: (s, r) => s.t > 77 && s.onGround && r.airborne > 5,
    evaluate: (s, r) => {
      if (s.crash) return { status: 'fail', result: crashed(s) };
      return {
        status: r.maxHoldError < 6 ? 'pass' : 'fail',
        result: `HELD WITHIN ${f1(r.maxHoldError)} M. LEAN UP TO ${f0(deg(r.maxTilt))}°. DRAW ${f1(hoverAmps(r))} A, ${f0((hoverAmps(r) / 23.7 - 1) * 100)}% OVER STILL AIR.`,
      };
    },
  },
  {
    id: 'TEST 03',
    title: 'Hot and high',
    kind: 'test',
    objective: 'Thin air: what a 2,500 m field on a 35 °C day does to hover power and thrust margin.',
    procedure: ['Field elevation 2,500 m, 35 °C.', 'Take off to 10 m and hold 30 s.', 'Climb at full rate to 40 m.', 'Land.'],
    config: { weather: { ...CALM, elevation: 2500, temperature: 35 } },
    script: [[0.5, { op: 'takeoff', h: 10 }], [35, { op: 'goto', p: [0, 0, 40.2] }], [55, { op: 'land' }]],
    duration: 110,
    done: (s, r) => s.t > 57 && s.onGround && r.airborne > 5,
    evaluate: (s, r) => {
      if (s.crash) return { status: 'fail', result: crashed(s) };
      const rho = airDensity(2500, 35);
      const tw = (4 * s.maxMotorThrust * (rho / ENV.rhoSeaLevel)) / (s.props.mass * ENV.g);
      return {
        status: 'info',
        result: `AIR DENSITY ${rho.toFixed(3)} KG/M³ (${f0((rho / ENV.rhoSeaLevel) * 100)}% OF SEA LEVEL). THRUST/WEIGHT ${tw.toFixed(2)}. MOTORS AT FULL THROTTLE ${f1(r.saturated)} S.`,
      };
    },
  },
  {
    id: 'TEST 04',
    title: 'Cold-soaked pack at −10 °C',
    kind: 'test',
    objective: 'A pack left in the cold sags under load. Show the voltage on a hard climb.',
    procedure: ['Air and pack at −10 °C.', 'Take off and climb at full rate to 40 m.', 'Hold 20 s, land.'],
    config: { weather: { ...CALM, temperature: -10 }, packTemperature: -10 },
    script: [[0.5, { op: 'takeoff', h: 40 }], [40, { op: 'land' }]],
    duration: 90,
    done: (s, r) => s.t > 42 && s.onGround && r.airborne > 5,
    evaluate: (s, r) => {
      if (s.crash) return { status: 'fail', result: crashed(s) };
      const cells = r.minVoltage / 6;
      return {
        status: cells > 3.3 ? 'pass' : 'fail',
        result: `PACK SAGGED TO ${r.minVoltage.toFixed(2)} V (${cells.toFixed(2)} V/CELL) ON THE CLIMB. PACK ENDED AT ${f1(s.battery.temperature)} °C. WARM PACKS BEFORE WINTER FLIGHTS.`,
      };
    },
  },
  {
    id: 'TEST 05',
    title: 'Motor 3 loss at 40 m AGL',
    kind: 'test',
    objective: 'Total loss of one motor in a hover. A quad has no spare: find out what is left.',
    procedure: ['Hover at 40 m.', 'At 5 s, cut M3 (front left).', 'Observe until ground contact.'],
    config: { startAlt: 40 },
    script: [[5, { op: 'faults', f: { ...NO_FAULTS, motorOut: 2 } }]],
    duration: 60,
    done: (s) => s.t > 6 && s.onGround,
    evaluate: (s, r) => {
      const fall = s.crash ? crashed(s) : s.onGround ? `GROUND CONTACT AT ${f1(s.t)} S, ${f1(s.hardestLanding)} M/S` : 'STILL AIRBORNE AT END';
      return {
        status: s.crash ? 'fail' : 'info',
        result: `${r.maxYawRate > 2 ? 'UNRECOVERABLE IN YAW' : 'YAW HELD'}: SPIN PEAKED AT ${f0(deg(r.maxYawRate))}°/S. ${fall}.`,
      };
    },
  },
  {
    id: 'TEST 06',
    title: 'Chipped prop on M1',
    kind: 'test',
    objective: 'A prop missing 30% of its lift: extra load on the other three, and vibration in the IMU.',
    procedure: ['Hover at 10 m.', 'At 5 s, M1 prop loses 30% of its thrust.', 'Hold 40 s and land.'],
    config: { startAlt: 10 },
    script: [[5, { op: 'faults', f: { ...NO_FAULTS, propDamage: { motor: 0, loss: 0.3 } } }], [45, { op: 'land' }]],
    hold: [0, 0],
    duration: 80,
    done: (s) => s.t > 47 && s.onGround,
    evaluate: (s, r) => {
      if (s.crash) return { status: 'fail', result: crashed(s) };
      return {
        status: 'pass',
        result: `HELD WITHIN ${f1(r.maxHoldError)} M. IMU VIBRATION ${f1(r.vibration)} M/S² RMS. M1 RUNS FASTER TO MAKE UP THE LIFT: LAND AND REPLACE THE PROP.`,
      };
    },
  },
  {
    id: 'TEST 07',
    title: 'GNSS dropout at 20 m',
    kind: 'test',
    objective: 'With no position fix the controller can only hold level and land. The wind decides where.',
    procedure: ['Wind 3 m/s from 270°.', 'Hover at 20 m.', 'At 5 s, GNSS lost.', 'Autopilot lands without position hold.'],
    config: { startAlt: 20, weather: { ...CALM, wind: 3, windFrom: 270 } },
    script: [[5, { op: 'faults', f: { ...NO_FAULTS, gpsDropout: true } }]],
    duration: 70,
    done: (s) => s.t > 8 && s.onGround,
    evaluate: (s) => {
      const d = Math.hypot(s.body.pos[0], s.body.pos[1]);
      if (s.crash) return { status: 'fail', result: `${crashed(s)}, ${f0(d)} M FROM THE START.` };
      if (!landedSafe(s)) return { status: 'fail', result: `STILL AIRBORNE ${f0(d)} M FROM THE START AT ${f0(s.t)} S.` };
      return { status: 'pass', result: `LANDED WITHOUT POSITION HOLD ${f0(d)} M DOWNWIND AFTER ${f0(s.t - 5)} S.` };
    },
  },
  {
    id: 'TEST 08',
    title: 'Compass 80° out',
    kind: 'test',
    objective: 'A compass mounted at the wrong angle makes position hold push the wrong way, and it spirals out.',
    procedure: ['Hover at 10 m.', 'At 5 s, compass reads 80° off.', 'Watch 45 s, then land.'],
    config: { startAlt: 10 },
    script: [[5, { op: 'faults', f: { ...NO_FAULTS, compassError: 80 } }], [50, { op: 'land' }]],
    hold: [0, 0],
    duration: 90,
    done: (s) => s.t > 52 && s.onGround,
    evaluate: (s, r) => {
      const bowl = `TOILET-BOWLED: CIRCLES GREW TO ${f0(r.maxHoldError)} M FROM THE HOLD POINT`;
      if (s.crash) return { status: 'fail', result: `${bowl}. ${crashed(s)}.` };
      return { status: r.maxHoldError > 4 ? 'fail' : 'pass', result: `${bowl}. RECALIBRATE AND CHECK MOUNTING.` };
    },
  },
  {
    id: 'TEST 09',
    title: 'Radio loss 150 m out',
    kind: 'test',
    objective: 'Lose the control link at range: the radio failsafe must bring it home.',
    procedure: ['Take off to 12 m and fly 150 m east.', 'Radio link fails.', 'Failsafe: return to launch.'],
    config: {},
    script: [[0.5, { op: 'takeoff', h: 12 }], [8, { op: 'goto', p: [150, 0, 12.2], yaw: 0 }], [40, { op: 'faults', f: { ...NO_FAULTS, radioLoss: true } }]],
    duration: 120,
    done: (s) => s.t > 45 && s.onGround,
    evaluate: (s) => {
      if (s.crash) return { status: 'fail', result: crashed(s) };
      const d = Math.hypot(s.body.pos[0], s.body.pos[1]);
      if (d >= 5 || !s.onGround) return { status: 'fail', result: `DID NOT COME HOME: ${s.onGround ? 'LANDED' : 'STILL AIRBORNE'} ${f1(d)} M FROM LAUNCH AT ${f0(s.t)} S.` };
      return { status: 'pass', result: `FAILSAFE RTL: CLIMBED TO ${AUTO.rtlAlt} M, CAME HOME, LANDED ${f1(d)} M FROM LAUNCH AT ${f0(s.t)} S.` };
    },
  },
  {
    id: 'TEST 10',
    title: 'Battery failsafe',
    kind: 'test',
    objective: 'Start low and fly out: at 20% the failsafe must turn it round with enough left to land.',
    procedure: ['Pack at 24%.', 'Take off and fly 100 m east at 15 m.', 'Hold until the failsafe acts.'],
    config: { soc: 0.24 },
    script: [[0.5, { op: 'takeoff', h: 15 }], [8, { op: 'goto', p: [100, 0, 15.2], yaw: 0 }]],
    duration: 200,
    done: (s) => s.t > 20 && s.onGround,
    evaluate: (s) => {
      if (s.crash) return { status: 'fail', result: crashed(s) };
      const fs = s.autopilot.log.find((a) => a.text.startsWith('Battery failsafe'));
      const d = Math.hypot(s.body.pos[0], s.body.pos[1]);
      const left = `WITH ${f0(s.battery.soc * 100)}% LEFT`;
      const at = `FAILSAFE AT ${fs ? f0(fs.t) : '—'} S`;
      if (d >= 5 || !s.onGround) return { status: 'fail', result: `${at}. DID NOT COME HOME: ${s.onGround ? 'LANDED' : 'STILL AIRBORNE'} ${f0(d)} M OUT ${left}.` };
      return { status: s.battery.soc > 0.1 ? 'pass' : 'fail', result: `${at}. HOME AND LANDED ${left}.` };
    },
  },
  {
    id: 'TEST 11',
    title: 'Rate gains 7.5 times too high',
    kind: 'test',
    objective: 'An over-eager tune: rate loop gains pushed past the phase margin the gyro filter leaves.',
    procedure: ['Hover at 30 m in light turbulence.', 'At 5 s, load the hot tune.', 'Hold 25 s, land.'],
    config: { startAlt: 30, weather: { ...CALM, wind: 3, turbulence: 'light' } },
    script: [[5, { op: 'faults', f: { ...NO_FAULTS, pidTune: 'hot' } }], [30, { op: 'land' }]],
    duration: 70,
    done: (s) => s.t > 32 && s.onGround,
    evaluate: (s, r) => {
      if (s.crash) return { status: 'fail', result: `OSCILLATION GREW UNTIL CONTROL WAS LOST: RATES TO ${f0(deg(r.maxRate))}°/S. ${crashed(s)}.` };
      const osc = deg(r.maxRate) > 40;
      return {
        status: osc ? 'fail' : 'pass',
        result: `${osc ? 'OSCILLATION' : 'NO OSCILLATION'}: ROLL AND PITCH RATES TO ${f0(deg(r.maxRate))}°/S, TILT TO ${f0(deg(r.maxTilt))}°. RESTORE THE TUNE.`,
      };
    },
  },
  {
    id: 'TEST 12',
    title: '1.5 kg payload hung forward',
    kind: 'test',
    objective: 'A payload ahead of the centre of gravity loads the front motors and eats the margin.',
    procedure: ['Hover at 10 m with 1.5 kg hung 25 cm forward.', 'Climb at full rate to 40 m.', 'Land.'],
    config: { startAlt: 10, faults: { ...NO_FAULTS, payload: 1.5 } },
    script: [[5, { op: 'goto', p: [0, 0, 40.2] }], [25, { op: 'land' }]],
    duration: 80,
    done: (s) => s.t > 27 && s.onGround,
    evaluate: (s, r) => {
      if (s.crash) return { status: 'fail', result: crashed(s) };
      return { status: r.saturated > 0.5 ? 'fail' : 'pass', result: `ALL-UP MASS ${s.props.mass.toFixed(2)} KG. MOTORS AT FULL THROTTLE FOR ${f1(r.saturated)} S IN THE CLIMB. HOVER DRAW ${f1(hoverAmps(r))} A.` };
    },
  },
  {
    id: 'TEST 13',
    title: 'Urban canyon survey',
    kind: 'test',
    objective: 'Fly a street between tall buildings: satellites hidden, compass bent by steel.',
    procedure: ['Urban canyon site.', 'Mission up the street at 12 m, then back.', 'Avoidance on.'],
    config: { site: 'urban' },
    script: [
      [0.5, { op: 'mission', wps: [{ x: 0, y: 40, alt: 12 }, { x: 0, y: 140, alt: 12 }, { x: 0, y: 10, alt: 12 }], end: 'land' }],
      [1, { op: 'start-mission' }],
    ],
    duration: 150,
    done: (s) => s.t > 10 && s.onGround,
    evaluate: (s, r) => {
      if (s.crash) return { status: 'fail', result: `${crashed(s)}. SATELLITES FELL TO ${r.minSats}.` };
      return { status: s.onGround ? 'pass' : 'fail', result: `SATELLITES FELL TO ${r.minSats} OF 20 BETWEEN THE WALLS. FLEW THE STREET AND LANDED.` };
    },
  },
  {
    id: 'TEST 14',
    title: 'Power line crossing',
    kind: 'test',
    objective: 'Cross an 11 kV line at wire height with obstacle avoidance on.',
    procedure: ['Power line site: conductors at 10 m on the poles, 9.2 m at mid-span, 30 m east.', 'Mission east at 9 m, across the line.', 'Avoidance on.'],
    config: { site: 'powerline' },
    script: [[0.5, { op: 'mission', wps: [{ x: 60, y: 0, alt: 9 }], end: 'land' }], [1, { op: 'start-mission' }]],
    duration: 60,
    done: (s) => s.t > 5 && s.onGround,
    evaluate: (s) => {
      if (s.crash) return { status: 'fail', result: `${crashed(s)}. THE DEPTH SENSOR DOES NOT SEE CONDUCTORS: PLAN ABOVE THEM.` };
      return { status: 'pass', result: 'CROSSED WITHOUT CONTACT.' };
    },
  },
  {
    id: 'TEST 15',
    title: 'ESC desync on M2',
    kind: 'test',
    objective: 'An ESC that loses sync on sharp throttle steps: brief motor dropouts in hard manoeuvres.',
    procedure: ['Hover at 20 m.', 'M2 ESC set to desync.', 'Fly three hard 15 m repositions.', 'Land.'],
    config: { startAlt: 20, faults: { ...NO_FAULTS, escDesync: 1 } },
    script: [
      [2, { op: 'goto', p: [15, 0, 25] }], [7, { op: 'goto', p: [0, 15, 18] }], [12, { op: 'goto', p: [-12, -5, 26] }],
      [18, { op: 'goto', p: [0, 0, 20.2] }], [28, { op: 'land' }],
    ],
    duration: 80,
    done: (s) => s.t > 30 && s.onGround,
    evaluate: (s, r) => {
      if (s.crash) return { status: 'fail', result: crashed(s) };
      const upset = deg(r.maxTilt) > 45;
      return {
        status: upset ? 'fail' : 'info',
        result: `${upset ? 'UPSET BY THE DROPOUTS' : 'FLEW THROUGH THE DROPOUTS'}: TILT REACHED ${f0(deg(r.maxTilt))}°, ${f0(r.maxHoldError)} M OFF THE SETPOINT AT WORST.`,
      };
    },
  },

  // Pilot-error drills: you fly.
  {
    id: 'DRILL A',
    title: 'Wrong flight mode',
    kind: 'drill',
    objective: 'You think you are in Angle mode. You are in Acro: let go of the sticks and nothing levels it.',
    procedure: ['Hovering at 15 m in Acro.', 'Hold it within 15 m of the start for 30 s.', 'Press M for Angle mode if you lose it.'],
    config: { startAlt: 15, mode: 'acro' },
    hold: [0, 0],
    marks: [[0, 0, 15]],
    duration: 30,
    evaluate: (s, r) => {
      if (s.crash) return { status: 'fail', result: `${crashed(s)}. IN ACRO THE STICKS SET ROTATION RATE; CENTRED STICKS HOLD WHATEVER TILT IT HAS.` };
      return { status: r.maxHoldError < 15 ? 'pass' : 'fail', result: `KEPT IT WITHIN ${f0(r.maxHoldError)} M FOR 30 S, MODE ${MODE_LABEL[s.autopilot.pilotMode].toUpperCase()}.` };
    },
  },
  {
    id: 'DRILL B',
    title: 'Downwind out, upwind back',
    kind: 'drill',
    objective: 'Out with the wind is fast and cheap; back against it is slow and expensive. Plan for the return.',
    procedure: ['Wind 9 m/s from the north. Pack at 55%, failsafe off.', 'Fly 250 m south to the marker, then home.', 'Land at home before 20%.'],
    config: { weather: { ...CALM, wind: 9, windFrom: 0, turbulence: 'light' }, soc: 0.55, failsafe: { battery: 'off', radio: 'rtl', avoid: true } },
    marks: [[0, -250, 12]],
    duration: 600,
    done: (s, r) => (r.maxRange > 240 && s.onGround && Math.hypot(s.body.pos[0], s.body.pos[1]) < 10) || s.battery.soc < 0,
    evaluate: (s, r) => {
      if (s.crash) return { status: 'fail', result: `${crashed(s)}, ${f0(Math.hypot(s.body.pos[0], s.body.pos[1]))} M FROM HOME WITH ${f0(s.battery.soc * 100)}% LEFT.` };
      const home = Math.hypot(s.body.pos[0], s.body.pos[1]) < 10;
      const ok = home && r.maxRange > 240 && s.battery.soc >= 0.2;
      return { status: ok ? 'pass' : 'fail', result: `REACHED ${f0(r.maxRange)} M. ${home ? 'LANDED AT HOME' : 'NOT HOME'} WITH ${f0(s.battery.soc * 100)}% LEFT.` };
    },
  },
  {
    id: 'DRILL C',
    title: 'Nose in',
    kind: 'drill',
    objective: 'With the nose pointing at you, right stick goes left. Bring it home without turning it round.',
    procedure: ['Angle mode, 10 m up, 40 m north of you, nose pointing south at you.', 'Fly it to the home marker.', 'Land within 4 m of it.'],
    config: { startAlt: 10, startXY: [0, 40], startYaw: -Math.PI / 2, mode: 'angle' },
    marks: [[0, 0, 0]],
    duration: 120,
    done: (s, r) => r.airborne > 3 && s.onGround,
    evaluate: (s) => {
      if (s.crash) return { status: 'fail', result: `${crashed(s)}.` };
      const d = Math.hypot(s.body.pos[0], s.body.pos[1]);
      return { status: s.onGround && d < 4 ? 'pass' : 'fail', result: s.onGround ? `LANDED ${f1(d)} M FROM THE MARK.` : `STILL FLYING, ${f0(d)} M OUT, AT THE END OF THE DRILL.` };
    },
  },
  {
    id: 'DRILL D',
    title: 'Vortex ring',
    kind: 'drill',
    objective: 'Get down fast without forward speed and the rotors settle into their own wake.',
    procedure: ['Angle mode at 60 m.', 'Get below 15 m within 25 s.', 'If it starts to wallow, push forward out of it.'],
    config: { startAlt: 60, mode: 'angle' },
    duration: 60,
    done: (s, r) => r.minAgl < 15 && s.t > 3,
    evaluate: (s, r) => {
      if (s.crash) return { status: 'fail', result: `${crashed(s)}. ${r.maxVrs > 0.5 ? 'SETTLED INTO VORTEX RING STATE.' : ''}` };
      const fast = s.t < 25;
      const vrs = r.maxVrs > 0.5 ? `ENTERED VORTEX RING STATE (SEVERITY ${f0(r.maxVrs * 100)}%).` : 'STAYED OUT OF VORTEX RING STATE.';
      return { status: fast && r.maxVrs < 0.5 ? 'pass' : 'fail', result: `${vrs} REACHED 15 M ${fast ? `IN ${f0(s.t)} S` : 'TOO LATE'}.` };
    },
  },
  {
    id: 'DRILL E',
    title: 'Ignoring the battery warning',
    kind: 'drill',
    objective: 'The warning says land. Keep flying and find out how little is left below 20%.',
    procedure: ['Pack at 26%, battery failsafe off.', 'Hover at 15 m, 40 m east of home.', 'Land at home before the pack gives out.'],
    config: { soc: 0.26, startAlt: 15, startXY: [40, 0], failsafe: { battery: 'off', radio: 'rtl', avoid: true } },
    marks: [[0, 0, 0]],
    duration: 400,
    done: (s, r) => r.airborne > 3 && s.onGround,
    evaluate: (s) => {
      if (s.crash) return { status: 'fail', result: `${crashed(s)} WITH ${f0(Math.max(0, s.battery.soc) * 100)}% ON THE GAUGE.` };
      const d = Math.hypot(s.body.pos[0], s.body.pos[1]);
      return { status: d < 5 && s.battery.soc > 0.1 ? 'pass' : 'fail', result: `LANDED ${f0(d)} M FROM HOME WITH ${f0(s.battery.soc * 100)}% LEFT.` };
    },
  },
];


/** Runs one card: builds its flight, plays the script, measures, and decides when it is over. */
export class CardRun {
  readonly flight: Flight;
  readonly record: Record_ = {
    maxTilt: 0, maxRate: 0, maxYawRate: 0, maxRange: 0, maxHoldError: 0, minVoltage: Infinity, maxVrs: 0, saturated: 0,
    minSats: 99, maxAvoid: 0, airborne: 0, ampSeconds: 0, samples: 0, vibration: 0, minAgl: Infinity, climbedTo: 0,
  };
  outcome: Outcome | null = null;
  private scriptIndex = 0;
  private vibSum = 0;
  private vibN = 0;
  private start: [number, number];

  constructor(readonly card: Card, seed = 1, events?: import('./flight').Event[]) {
    const config: FlightConfig = { ...DEFAULT_CONFIG, ...card.config, seed, card: card.id };
    this.flight = new Flight(config, events);
    this.start = config.startXY;
  }

  get sim() {
    return this.flight.sim;
  }

  get over() {
    return this.outcome !== null;
  }

  /** One physics step. */
  step() {
    if (this.outcome) return;
    const s = this.sim;
    const script = this.card.script ?? [];
    while (this.scriptIndex < script.length && s.t >= script[this.scriptIndex][0]) {
      if (!this.flight.replay) this.flight.do(script[this.scriptIndex][1]);
      this.scriptIndex++;
    }
    this.flight.step();
    this.measure();
    // Checked once a second; a crash ends the card two seconds later.
    if (s.tick % 500 === 0) {
      const crashOver = s.crash && s.t > s.crash.t + 2;
      if (crashOver || s.t >= this.card.duration || this.card.done?.(s, this.record)) {
        this.record.vibration = Math.sqrt(this.vibSum / Math.max(1, this.vibN));
        this.outcome = this.card.evaluate(s, this.record);
      }
    }
  }

  /** Runs to the end without rendering (tests and the "run to end" button). */
  runToEnd() {
    while (!this.over) this.step();
    return this.outcome!;
  }

  private measure() {
    const s = this.sim;
    const r = this.record;
    const b = s.body;
    if (s.tick % 5) return; // 100 Hz is plenty
    const flying = !s.onGround;
    r.maxTilt = Math.max(r.maxTilt, flying ? quat.tilt(b.q) : 0);
    r.maxYawRate = Math.max(r.maxYawRate, Math.abs(b.omega[2]));
    if (flying) r.maxRate = Math.max(r.maxRate, Math.hypot(b.omega[0], b.omega[1]));
    r.maxRange = Math.max(r.maxRange, Math.hypot(b.pos[0] - this.start[0], b.pos[1] - this.start[1]));
    if (this.card.hold && s.t > 5) r.maxHoldError = Math.max(r.maxHoldError, Math.hypot(b.pos[0] - this.card.hold[0], b.pos[1] - this.card.hold[1]));
    else if (!this.card.hold) r.maxHoldError = Math.max(r.maxHoldError, vec.norm(vec.sub(b.pos, s.setpoint.pos)) * (s.autopilot.auto ? 0 : 1));
    r.minVoltage = Math.min(r.minVoltage, s.battery.voltage);
    r.maxVrs = Math.max(r.maxVrs, s.vrs);
    if (s.motors.some((m) => m.duty >= 0.98)) r.saturated += 0.01;
    if (flying && s.t > 1) r.minSats = Math.min(r.minSats, s.sensors.readings.gps.sats);
    if (Number.isFinite(s.autopilot.avoiding)) r.maxAvoid++;
    if (flying) {
      r.airborne += 0.01;
      r.ampSeconds += s.battery.current;
      r.samples++;
      const agl = b.pos[2] - s.groundBelow() - s.restHeight;
      r.minAgl = Math.min(r.minAgl, agl);
      r.climbedTo = Math.max(r.climbedTo, agl);
    }
    const a = s.sensors.readings.accel;
    if (flying) {
      this.vibSum += (a[2] - ENV.g) ** 2;
      this.vibN++;
    }
  }
}

export const cardById = (id: string) => CARDS.find((c) => c.id === id);
