import { describe, expect, it } from 'vitest';
import { massProperties } from '../src/airframe/mass';
import { ITEMS, itemOf } from '../src/airframe/anatomy';
import { endurance, hoverPoint, massBudget, massCost, powerBudget } from '../src/airframe/budget';
import { AVIONICS_CURRENT, BATTERY, ENV, MOTORS, PARTS } from '../src/airframe/spec';
import { Sim } from '../src/sim/sim';
import { explodeOffset, EXPLODE_LIFT } from '../src/view/explode';

const props = massProperties(PARTS);

describe('parts catalogue', () => {
  it('lists every part exactly once', () => {
    const listed = ITEMS.flatMap((it) => it.parts);
    expect(new Set(listed).size).toBe(listed.length);
    expect(listed.sort()).toEqual(PARTS.map((p) => p.id).sort());
    for (const p of PARTS) expect(itemOf(p.id).parts).toContain(p.id);
  });

  it('numbers items 1 to n, each with a part number, role, specs and a "without it" note', () => {
    ITEMS.forEach((it, i) => {
      expect(it.n).toBe(i + 1);
      expect(it.partNo).toMatch(/^GX4-\d{3}$/);
      expect(it.role.length).toBeGreaterThan(20);
      expect(it.without.length).toBeGreaterThan(20);
      expect(it.specs().length).toBeGreaterThan(1);
    });
  });

  it('takes the avionics draw from the parts, so the simulation still sees the same load', () => {
    const sum = PARTS.reduce((s, p) => s + (p.current ?? 0), 0);
    expect(AVIONICS_CURRENT).toBeCloseTo(sum, 12);
    expect(AVIONICS_CURRENT).toBeCloseTo(0.6, 9);
  });
});

describe('hover operating point', () => {
  it('matches the simulation hovering in still air', () => {
    const sim = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true });
    sim.run(10);
    const t = sim.telemetry();
    const hp = hoverPoint(PARTS, t.battery.soc);
    expect(hp.packCurrent).toBeCloseTo(t.battery.current, 0);
    expect(Math.abs(hp.packCurrent / t.battery.current - 1)).toBeLessThan(0.01);
    expect(Math.abs(hp.vbat - t.battery.voltage)).toBeLessThan(0.05);
    hp.motors.forEach((m, i) => expect(Math.abs(m.rpm - t.motors[i].rpm)).toBeLessThan(10));
  });

  it('carries the weight, front motors working harder because the gimbal pulls the CG forward', () => {
    const hp = hoverPoint(PARTS, 0.6);
    const total = hp.motors.reduce((s, m) => s + m.thrust, 0);
    expect(total).toBeCloseTo(props.mass * ENV.g, 6);
    // M1 and M3 are the front pair.
    expect(hp.motors[0].thrust).toBeGreaterThan(hp.motors[1].thrust);
    expect(hp.motors[2].thrust).toBeGreaterThan(hp.motors[3].thrust);
  });
});

describe('budgets', () => {
  it('splits the mass by group without losing any', () => {
    const b = massBudget(PARTS);
    expect(b.reduce((s, r) => s + r.kg, 0)).toBeCloseTo(props.mass, 12);
    expect(b.map((r) => r.group)).toEqual(['structure', 'propulsion', 'power', 'avionics', 'payload']);
  });

  it('accounts for every watt the pack gives up at hover', () => {
    const hp = hoverPoint(PARTS, 0.6);
    const rows = powerBudget(hp);
    const sum = rows.reduce((s, r) => s + r.watts, 0);
    // Chemical power out of the cells = open-circuit voltage times pack current.
    expect(sum / (hp.ocv * hp.packCurrent)).toBeCloseTo(1, 6);
    for (const r of rows) expect(r.watts).toBeGreaterThan(0);
    // Most of it goes into the air, but nowhere near all of it.
    const lift = rows.find((r) => r.key === 'lift')!.watts;
    expect(lift / sum).toBeGreaterThan(0.6);
    expect(lift / sum).toBeLessThan(0.95);
  });

  it('prices the gimbal in watts and minutes of flight', () => {
    const cost = massCost(itemOf('gimbal').parts);
    expect(cost.watts).toBeGreaterThan(40);
    expect(cost.minutes).toBeGreaterThan(0.5);
    // Hover power rises faster than mass (P ~ m^1.5), so the cost per kg beats the average.
    const hp = hoverPoint(PARTS, 0.6);
    const avgPerKg = (hp.ocv * hp.packCurrent) / props.mass;
    expect(cost.watts / cost.kg).toBeGreaterThan(avgPerKg);
    // Without it the CG moves back over the frame centre.
    expect(Math.abs(cost.cgWithout[0])).toBeLessThan(Math.abs(props.cg[0]));
  });

  it('estimates endurance to 20% charge from the mid-pack hover draw', () => {
    const e = endurance(PARTS);
    const hp = hoverPoint(PARTS, 0.6);
    expect(e).toBeCloseTo(((0.8 * BATTERY.capacity) / hp.packCurrent) * 60, 9);
    expect(e).toBeGreaterThan(10);
    expect(e).toBeLessThan(40);
  });
});

describe('exploded view', () => {
  const centre = (id: string, f: number) => {
    const p = PARTS.find((q) => q.id === id)!;
    const o = explodeOffset(id);
    return p.pos.map((v, k) => v + f * o[k]);
  };

  it('has a position for every part, and the frame stays put as the datum', () => {
    for (const p of PARTS) for (const v of explodeOffset(p.id)) expect(Number.isFinite(v), p.id).toBe(true);
    expect(explodeOffset('frame')).toEqual([0, 0, 0]);
    // The per-arm parts move out along their own arm, keeping the four arms identical.
    const out = MOTORS.map((m) => Math.hypot(...explodeOffset(`motor-${m.id}`).slice(0, 2)));
    for (const d of out) expect(d).toBeCloseTo(out[0], 12);
  });

  it('pulls every part clear of every other', () => {
    for (const a of PARTS) for (const b of PARTS) {
      if (a.id >= b.id) continue;
      const pa = centre(a.id, 1), pb = centre(b.id, 1);
      expect(Math.hypot(pa[0] - pb[0], pa[1] - pb[1], pa[2] - pb[2]), `${a.id} vs ${b.id}`).toBeGreaterThan(0.1);
    }
  });

  it('moves parts outward from the frame, and lifts the stack so the gear stays on the ground', () => {
    for (const p of PARTS) {
      if (p.id === 'frame') continue;
      const before = Math.hypot(...p.pos), after = Math.hypot(...centre(p.id, 1));
      expect(after, p.id).toBeGreaterThan(before);
    }
    expect(EXPLODE_LIFT).toBeCloseTo(-explodeOffset('gear')[2], 9);
  });
});
