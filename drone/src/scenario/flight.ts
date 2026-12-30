// A flight session: one simulation plus every input given to it, stamped with the physics tick it
// was applied on. Because the simulation is deterministic, the configuration and the input list
// are the whole flight: replaying them gives the same flight to the last bit, which is how crashes
// are shared by URL.

import type { FailsafeSettings, PilotMode, Sticks, Waypoint } from '../fc/autopilot';
import { DEFAULT_FAILSAFE } from '../fc/autopilot';
import type { Vec3 } from '../math/vec';
import { CALM, type Weather } from '../sim/atmosphere';
import { NO_FAULTS, type Faults } from '../sim/faults';
import { Sim } from '../sim/sim';
import { SITES, type SiteId } from '../sim/sites';
import type { Site } from '../sim/world';

export interface FlightConfig {
  seed: number;
  weather: Weather;
  site: SiteId | Site;
  /** Start height above the ground, m (0 = sitting on the ground), and position. */
  startAlt: number;
  startXY: [number, number];
  startYaw: number;
  soc: number;
  packTemperature: number;
  failsafe: FailsafeSettings;
  faults: Faults;
  mode: PilotMode;
  /** Angle and acro: starting throttle. */
  throttle?: number;
  /** Test card being flown, if any. */
  card?: string;
}

export const DEFAULT_CONFIG: FlightConfig = {
  seed: 1, weather: CALM, site: 'field', startAlt: 0, startXY: [0, 0], startYaw: 0, soc: 1,
  packTemperature: 25, failsafe: DEFAULT_FAILSAFE, faults: NO_FAULTS, mode: 'position',
};

export type Op =
  | { op: 'sticks'; v: Sticks }
  | { op: 'takeoff'; h?: number }
  | { op: 'land' }
  | { op: 'rtl' }
  | { op: 'mode'; m: PilotMode }
  | { op: 'faults'; f: Faults }
  | { op: 'weather'; w: Weather }
  | { op: 'site'; s: SiteId | Site }
  | { op: 'failsafe'; f: FailsafeSettings }
  | { op: 'mission'; wps: Waypoint[]; end: 'rtl' | 'land' }
  | { op: 'start-mission' }
  | { op: 'goto'; p: Vec3; yaw?: number }
  | { op: 'charge'; soc: number };

export type Event = [tick: number, op: Op];

export const siteOf = (s: SiteId | Site): Site => (typeof s === 'string' ? SITES[s].site : s);

export function buildSim(c: FlightConfig): Sim {
  const site = siteOf(c.site);
  const probe = new Sim({ sensors: 'ideal', site });
  const [x, y] = c.startXY;
  const z = probe.world.groundAt(x, y) + probe.restHeight + c.startAlt;
  const sim = new Sim({
    seed: c.seed, weather: c.weather, site, start: [x, y, z], hovering: c.startAlt > 0.5,
    soc: c.soc, packTemperature: c.packTemperature,
  });
  if (c.startYaw) {
    const q: [number, number, number, number] = [Math.cos(c.startYaw / 2), 0, 0, Math.sin(c.startYaw / 2)];
    sim.body.q = q;
    sim.estimator.q = [...q];
  }
  sim.autopilot.setpoint = { pos: [x, y, z], yaw: c.startYaw };
  sim.autopilot.failsafe = { ...c.failsafe };
  sim.setFaults(c.faults);
  if (c.mode !== 'position') {
    sim.autopilot.pilotMode = c.mode;
    // Airborne starts trim the throttle to hover; ground starts leave it closed.
    sim.autopilot.throttle = c.throttle ?? (c.startAlt > 0.5 ? (sim.props.mass * 9.80665) / (4 * sim.maxMotorThrust) : 0);
  }
  return sim;
}

export class Flight {
  readonly sim: Sim;
  readonly events: Event[] = [];
  /** Events still to apply when this flight is a replay. */
  private pending: Event[] = [];
  readonly replay: boolean;

  constructor(readonly config: FlightConfig, replayEvents?: Event[]) {
    this.sim = buildSim(config);
    this.replay = !!replayEvents;
    if (replayEvents) this.pending = [...replayEvents];
  }

  get replayDone() {
    return this.replay && this.pending.length === 0;
  }

  /** Apply an input now and record it. Ignored while a replay is still playing. */
  do(op: Op) {
    if (this.replay && !this.replayDone) return;
    // A copy: the caller may go on editing the mission or weather it passed in.
    this.events.push([this.sim.tick, structuredClone(op)]);
    this.apply(op);
  }

  step() {
    while (this.pending.length && this.pending[0][0] <= this.sim.tick) {
      const [tick, op] = this.pending.shift()!;
      this.events.push([tick, op]);
      this.apply(op);
    }
    this.sim.step();
  }

  private apply(o: Op) {
    const s = this.sim;
    const ap = s.autopilot;
    switch (o.op) {
      case 'sticks': ap.sticks = { ...o.v }; break;
      case 'takeoff': ap.takeoff(s.estimate, o.h); break;
      case 'land': ap.land(s.t, s.estimate); break;
      case 'rtl': if (s.estimate.posValid) ap.rtl(s.t, s.estimate); break;
      case 'mode': ap.setPilotMode(o.m, s.estimate, s.fc.debug.thrust / (4 * s.maxMotorThrust), s.t); break;
      case 'faults': s.setFaults(o.f); break;
      case 'weather': s.setWeather(o.w); break;
      case 'site': s.setSite(siteOf(o.s)); break;
      case 'failsafe': ap.failsafe = { ...o.f }; break;
      case 'mission': ap.mission = o.wps.map((w) => ({ ...w })); ap.missionEnd = o.end; break;
      case 'start-mission': ap.startMission(s.t, s.estimate); break;
      case 'charge': s.setCharge(o.soc); break;
      case 'goto':
        ap.auto = null;
        ap.pilotMode = 'position';
        ap.setpoint = { pos: [...o.p], yaw: o.yaw ?? ap.setpoint.yaw };
        break;
    }
  }

  /** The flight as a compact, URL-safe string. */
  async encode(): Promise<string> {
    const json = JSON.stringify({ v: 1, c: this.config, e: this.events });
    const stream = new Blob([json]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    let bin = '';
    for (const b of bytes) bin += String.fromCharCode(b);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  static async decode(s: string): Promise<{ config: FlightConfig; events: Event[] }> {
    const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const data = JSON.parse(await new Response(stream).text());
    if (data.v !== 1) throw new Error('Unknown replay version');
    return { config: data.c, events: data.e };
  }
}
