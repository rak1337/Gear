import { describe, expect, it } from 'vitest';
import { CARDS, CardRun, cardById } from '../src/scenario/cards';
import { Flight, DEFAULT_CONFIG } from '../src/scenario/flight';

const run = (id: string) => new CardRun(cardById(id)!).runToEnd();

describe('test cards measure what they claim', () => {
  it('every card has a unique id and a procedure', () => {
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(CARDS.length);
    for (const c of CARDS) expect(c.procedure.length).toBeGreaterThan(0);
  });

  it('TEST 01: holds the hover baseline on GNSS', () => expect(run('TEST 01').status).toBe('pass'));
  it('TEST 05: motor 3 loss is unrecoverable in yaw', () => expect(run('TEST 05').result).toContain('UNRECOVERABLE IN YAW'));
  it('TEST 06: a chipped prop shakes but holds', () => expect(run('TEST 06').status).toBe('pass'));
  it('TEST 07: GNSS loss lands downwind', () => expect(run('TEST 07').result).toMatch(/LANDED WITHOUT POSITION HOLD \d+ M DOWNWIND/));
  it('TEST 08: a bad compass toilet-bowls', () => expect(run('TEST 08').result).toContain('TOILET-BOWLED'));
  it('TEST 09: radio loss brings it home', () => expect(run('TEST 09').status).toBe('pass'));
  it('TEST 10: the battery failsafe brings it home', () => expect(run('TEST 10').status).toBe('pass'));
  it('TEST 11: the hot tune oscillates', () => expect(run('TEST 11').result).toContain('OSCILLATION'));
  it('TEST 13: the urban canyon hides satellites', () => expect(run('TEST 13').result).toMatch(/SATELLITES FELL TO \d+/));
  it('TEST 14: the power line is not seen', () => expect(run('TEST 14').result).toContain('POWER LINE'));

  it('drills hold a hover with nobody on the sticks (except Acro, which drifts off)', () => {
    for (const id of ['DRILL C', 'DRILL D']) {
      const r = new CardRun(cardById(id)!);
      for (let k = 0; k < 500 * 8; k++) r.step();
      expect(r.sim.crash, id).toBeNull();
      expect(Math.abs(r.sim.body.vel[2]), id).toBeLessThan(1);
    }
  });
});

describe('replay', () => {
  it('keeps the mission that was flown when the plan is edited afterwards', () => {
    const wps = [{ x: 0, y: 40, alt: 12 }];
    const f = new Flight(DEFAULT_CONFIG);
    f.do({ op: 'mission', wps, end: 'land' });
    wps[0].alt = 50;
    wps.push({ x: 9, y: 9, alt: 9 });
    expect(f.events[0][1]).toEqual({ op: 'mission', wps: [{ x: 0, y: 40, alt: 12 }], end: 'land' });
  });

  it('replays a flight to the bit from its config and inputs', () => {
    const a = new Flight({ ...DEFAULT_CONFIG, seed: 5, weather: { ...DEFAULT_CONFIG.weather, wind: 6, gust: 4, turbulence: 'moderate' } });
    for (let k = 0; k < 500 * 20; k++) {
      if (k === 100) a.do({ op: 'takeoff', h: 8 });
      if (k === 3000) a.do({ op: 'sticks', v: { x: 1, y: 0.5, z: 0, r: 0 } });
      if (k === 4000) a.do({ op: 'sticks', v: { x: 0, y: 0, z: 0, r: 0 } });
      if (k === 4500) a.do({ op: 'mode', m: 'angle' });
      if (k === 6000) a.do({ op: 'mode', m: 'position' });
      if (k === 7000) a.do({ op: 'land' });
      a.step();
    }
    const b = new Flight(a.config, a.events);
    for (let k = 0; k < 500 * 20; k++) b.step();
    expect(b.sim.telemetry()).toEqual(a.sim.telemetry());
  });

  it('survives the trip through the URL encoding', async () => {
    const a = new Flight({ ...DEFAULT_CONFIG, seed: 9 });
    a.do({ op: 'takeoff', h: 5 });
    for (let k = 0; k < 2000; k++) a.step();
    const back = await Flight.decode(await a.encode());
    expect(back.config).toEqual(a.config);
    expect(back.events).toEqual(a.events);
  });
});
