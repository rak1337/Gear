import { describe, expect, it } from 'vitest';
import { claim, si } from '../src/spec/f35b';
import { sourceById } from '../src/spec/sources';
import { SHIP, SHIPS, SRVL, STO, VL_DECK, deckEdges, rampAt, type Manoeuvre, type Ship } from '../src/spec/sea';
import { LANDING } from '../src/spec/flight';
import { seaPose, seaTimes } from '../src/model/sea';
import { MAX_DEFLECTION } from '../src/model/swivel';

const DEG = Math.PI / 180;
const dt = 1 / 120;
const run = (ship: Ship, m: Manoeuvre) => {
  const out = [];
  const end = seaTimes(ship, m).end;
  for (let t = 0; t <= end + 0.5; t += dt) out.push({ t, ...seaPose(ship, m, t) });
  return out;
};
const onDeck = (ship: Ship, u: number, z: number) => {
  const e = deckEdges(SHIP[ship], u);
  return !!e && z >= e[0] && z <= e[1];
};

describe('sea claims', () => {
  it('takes deck and ramp sizes from the Royal Navy, the US Navy and the trade press', () => {
    for (const id of ['qeDeckLength', 'qeDeckWidth', 'qeRampHeight', 'lhaLength', 'lhaBeam']) {
      expect(claim(id).grade, id).toBe('official');
    }
    for (const id of ['qeRampAngle', 'qeRampLength']) expect(claim(id).grade, id).toBe('analyst');
    for (const id of ['stoProfile', 'vlDeckProfile', 'srvlProfile', 'shipShapes', 'srvlTouchdown', 'srvlStop']) {
      expect(claim(id).grade, id).toBe('approx');
    }
    for (const c of ['rn-qec', 'usn-lha', 'usn-srvl', 'rn-srvl', 'navair-spot9']) expect(sourceById(c).grade).toBe('official');
  });
});

describe('decks', () => {
  it('draws each deck at its published length and width', () => {
    for (const s of SHIPS) {
      const o = SHIP[s].outline;
      expect(o[0][0]).toBe(0);
      expect(o[o.length - 1][0]).toBeCloseTo(SHIP[s].length, 9);
      const widest = Math.max(...o.map(([, p, q]) => q - p));
      expect(widest, s).toBeCloseTo(SHIP[s].width, 9);
    }
    expect(SHIP.qe.length).toBe(si('qeDeckLength'));
    expect(SHIP.qe.width).toBe(si('qeDeckWidth'));
    expect(SHIP.lha.length).toBe(si('lhaLength'));
    expect(SHIP.lha.width).toBeCloseTo(si('lhaBeam'), 9);
  });
  it('keeps the islands on the starboard deck and clear of the runway and the spot', () => {
    for (const s of SHIPS) {
      const sp = SHIP[s];
      for (const i of sp.islands) {
        for (const u of [i.u0, i.u1]) expect(deckEdges(sp, u)![1]).toBeGreaterThanOrEqual(i.z1 - 1e-9);
        expect(i.z0).toBeGreaterThan(0);
        // The jet's wingtip passes the island with room to spare on the take-off run.
        expect(i.z0 - sp.runwayZ).toBeGreaterThan(si('span') / 2 + 3);
        expect(i.z0 - sp.spot.z).toBeGreaterThan(si('span') / 2 + 3);
      }
      expect(onDeck(s, sp.spot.u, sp.spot.z)).toBe(true);
    }
  });
  it('gives Queen Elizabeth a ramp with the published height, angle and length, and America none', () => {
    const r = SHIP.qe.ramp!;
    expect(r.height).toBe(si('qeRampHeight'));
    expect(r.angle).toBe(si('qeRampAngle'));
    expect(r.length).toBe(si('qeRampLength'));
    const lip = rampAt(r, 0);
    expect(lip.y).toBeCloseTo(6, 9);
    expect(Math.atan(lip.slope) / DEG).toBeCloseTo(12.5, 9);
    expect(rampAt(r, r.length)).toEqual({ y: 0, slope: 0 });
    expect(rampAt(r, 150)).toEqual({ y: 0, slope: 0 });
    expect(rampAt(SHIP.lha.ramp, 0)).toEqual({ y: 0, slope: 0 });
  });
  it('curves the ramp smoothly: its slope matches its rise, and never drops toward the lip', () => {
    const r = SHIP.qe.ramp!;
    let prev = rampAt(r, r.length);
    for (let u = r.length - 0.5; u >= 0; u -= 0.5) {
      const a = rampAt(r, u);
      expect(a.y).toBeGreaterThanOrEqual(prev.y);
      expect(a.slope).toBeGreaterThanOrEqual(prev.slope);
      // Rise over the step equals the mean slope, to the discretisation.
      expect((a.y - prev.y) / 0.5).toBeCloseTo((a.slope + prev.slope) / 2, 3);
      prev = a;
    }
  });
});

describe('short take-off', () => {
  for (const s of SHIPS) {
    describe(SHIP[s].name, () => {
      const r = run(s, 'sto');
      const sto = STO[s];
      it('starts at rest on the runway line, the published run back from the bow', () => {
        expect(r[0].u).toBeCloseTo(sto.run, 9);
        expect(r[0].z).toBe(SHIP[s].runwayZ);
        expect(r[0].y).toBe(0);
        expect(Math.abs(r[1].u - r[0].u) / dt).toBeLessThan(0.1);
      });
      it('keeps its wheels on the deck, ramp included, until the bow, and pitches with the ramp', () => {
        for (const p of r) if (p.u >= 0) {
          const d = rampAt(SHIP[s].ramp, p.u);
          expect(p.y).toBeCloseTo(d.y, 6);
          expect(p.pitch).toBeCloseTo(Math.atan(d.slope), 6);
        }
      });
      it('leaves the bow at the exit speed, climbing at the ramp angle', () => {
        const i = r.findIndex((p) => p.u < 0);
        const a = r[i - 1], b = r[i];
        expect(Math.hypot(b.u - a.u, b.y - a.y) / dt).toBeCloseTo(sto.exitSpeed, 0);
        const angle = Math.atan2(b.y - a.y, a.u - b.u);
        expect(angle).toBeCloseTo(SHIP[s].ramp ? SHIP[s].ramp!.angle : 0, 1);
      });
      it('never sinks below the bow, and is climbing away at the end', () => {
        const lip = rampAt(SHIP[s].ramp, 0).y;
        for (const p of r) if (p.u < 0) expect(p.y).toBeGreaterThanOrEqual(lip - 1e-6);
        const end = seaTimes(s, 'sto').end, n = r.findIndex((p) => p.t > end) - 1;
        const e = r[n], f = r[n - 1];
        expect((e.y - f.y) / dt).toBeCloseTo(STO.climbRate, 0);
        expect(e.y).toBeGreaterThan(lip + 20);
      });
      it('runs STOVL with the doors open, swings the nozzle at its published rate, and ends wing-borne', () => {
        expect(r[0].conv.doors).toBe(1);
        expect(r[0].conv.liftFan).toBe(1);
        const lift = r.find((p) => p.u < 0)!;
        expect(lift.conv.nozzle).toBeCloseTo(STO.liftNozzle, 1);
        const rate = MAX_DEFLECTION / si('swivelTime');
        for (let i = 1; i < r.length; i++) expect(Math.abs(r[i].conv.nozzle - r[i - 1].conv.nozzle) / dt).toBeLessThan(rate * 1.01);
        const e = r[r.length - 1];
        expect(e.conv).toEqual({ doors: 0, nozzle: 0, liftFan: 0 });
        expect(e.phase).toBe('away');
      });
    });
  }
  it('runs longer on the flat deck than to the ramp', () => {
    expect(STO.lha.run).toBeGreaterThan(STO.qe.run);
  });
});

describe('vertical landing on deck', () => {
  for (const s of SHIPS) {
    describe(SHIP[s].name, () => {
      const r = run(s, 'vl');
      const sp = SHIP[s];
      it('comes to a hover alongside to port, off the deck, at hover height', () => {
        const edge = deckEdges(sp, sp.spot.u)![0];
        expect(r[0].z).toBeCloseTo(edge - VL_DECK.alongside, 6);
        expect(r[0].y).toBeCloseTo(LANDING.hoverHeight, 6);
        expect(r[0].u).toBeGreaterThan(sp.spot.u + 20);
        const h = r.find((p) => p.phase === 'alongside')!;
        expect(h.u).toBeCloseTo(sp.spot.u, 6);
      });
      it('moves sideways over the deck at hover height, then sinks onto the spot', () => {
        for (const p of r) {
          if (p.phase === 'across') expect(p.y).toBeCloseTo(LANDING.hoverHeight, 6);
          if (p.phase === 'descending') expect(p.z).toBeCloseTo(sp.spot.z, 6);
          expect(p.y).toBeGreaterThanOrEqual(0);
        }
        const e = r[r.length - 1];
        expect(e).toMatchObject({ phase: 'down', y: 0, pitch: 0 });
        expect(e.u).toBeCloseTo(sp.spot.u, 6);
        expect(e.z).toBeCloseTo(sp.spot.z, 6);
      });
      it('never moves sideways faster than about twice the mean sideways speed', () => {
        for (let i = 1; i < r.length; i++) expect(Math.abs(r[i].z - r[i - 1].z) / dt).toBeLessThan(VL_DECK.sideSpeed * 1.6);
      });
    });
  }
});

describe('rolling vertical landing', () => {
  const r = run('qe', 'srvl');
  const td = r.findIndex((p) => p.phase === 'rolling');
  it('is offered on Queen Elizabeth only', () => {
    expect(SHIP.qe.manoeuvres).toContain('srvl');
    expect(SHIP.lha.manoeuvres).not.toContain('srvl');
  });
  it('comes down the slope at the closing speed and touches down at the published point', () => {
    for (let i = 1; i < td; i++) {
      const a = r[i - 1], b = r[i];
      expect(Math.atan2(a.y - b.y, a.u - b.u)).toBeCloseTo(SRVL.glideSlope, 6);
      expect(Math.hypot(a.u - b.u, a.y - b.y) / dt).toBeCloseTo(SRVL.closingSpeed / Math.cos(SRVL.glideSlope), 3);
    }
    expect(r[td].y).toBe(0);
    expect(r[td].u).toBeCloseTo(SRVL.touchdownU, 0);
    expect(SRVL.touchdownU).toBeLessThan(SHIP.qe.length);
  });
  it('clears the stern, and starts off the end of the ship', () => {
    expect(r[0].u).toBeGreaterThan(SHIP.qe.length);
    const over = r.find((p) => p.u <= SHIP.qe.length)!;
    expect(over.y).toBeGreaterThan(3);
  });
  it('stops at the published point, well short of the ramp', () => {
    const e = r[r.length - 1];
    expect(e.phase).toBe('stopped');
    expect(e.u).toBeCloseTo(SRVL.stopU, 6);
    for (const p of r) expect(p.u).toBeGreaterThanOrEqual(SRVL.stopU - 1e-9);
    expect(e.u).toBeGreaterThan(SHIP.qe.ramp!.length);
    // The braking implied by the closing speed and the published roll is a firm but ordinary stop.
    const decel = SRVL.closingSpeed ** 2 / (2 * (SRVL.touchdownU - SRVL.stopU));
    expect(decel).toBeGreaterThan(2);
    expect(decel).toBeLessThan(4.5);
  });
  it('stays on the runway line and keeps the lift fan running to the stop', () => {
    for (const p of r) expect(onDeck('qe', Math.min(p.u, SHIP.qe.length), p.z)).toBe(true);
    for (const p of r) expect(p.conv.liftFan).toBe(1);
  });
});
