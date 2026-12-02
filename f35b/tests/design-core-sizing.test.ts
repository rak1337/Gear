import { describe, expect, it } from 'vitest';
import { designFan } from '../src/spec/design/fan';
import { designEngine } from '../src/spec/design/engine';
import { designCore } from '../src/spec/design/core';

const fan = designFan();
const eng = designEngine(fan);
const core = designCore(eng);
const F = fan.F;
const rotors = core.rows.filter((r) => r.kind === 'rotor');

describe('core blade sizing', () => {
  it('runs each rotor tip at its spool speed times its tip radius', () => {
    for (const r of rotors) {
      const w = r.spool === 'hp' ? core.hpOmega : fan.omega;
      expect(F.v(`core.${r.id}.Utip`), r.id).toBeCloseTo(w * r.rt, 6);
    }
  });

  it('makes the cool compressor stages titanium and everything hotter nickel', () => {
    const tiMax = F.v('core.rule.tiMaxT');
    for (const r of core.rows) {
      if (r.module === 'hpc') expect(r.mat, r.id).toBe(F.v(`core.${r.id}.Tt`) <= tiMax ? 'ti' : 'ni');
      else expect(r.mat, r.id).toBe('ni');
    }
    expect(core.rows.filter((r) => r.module === 'hpc' && r.mat === 'ti').length).toBeGreaterThan(0);
    expect(core.rows.filter((r) => r.module === 'hpc' && r.mat === 'ni').length).toBeGreaterThan(0);
  });

  it('keeps every rotor blade root under its allowable stress at design speed', () => {
    for (const r of rotors) {
      const s = F.v(`core.${r.id}.sigma`), a = F.v(`core.${r.id}.allow`);
      expect(s, r.id).toBeGreaterThan(10e6);
      expect(s, `${r.id} ${(s / 1e6).toFixed(0)} MPa over ${(a / 1e6).toFixed(0)} MPa`).toBeLessThanOrEqual(a);
    }
  });

  it('weighs a blade from its section, span and material', () => {
    for (const r of core.rows) {
      const m = F.v(`core.${r.id}.mass`);
      expect(m, r.id).toBeGreaterThan(0.002);
      expect(m, r.id).toBeLessThan(2);
    }
    const hpc = rotors.filter((r) => r.module === 'hpc').map((r) => F.v(`core.${r.id}.mass`));
    expect(hpc[0]).toBeGreaterThan(hpc[hpc.length - 1]);
  });

  it('gives each module its length along the axis', () => {
    for (const m of ['hpc', 'hpt', 'lpt'] as const) {
      const rs = core.rows.filter((r) => r.module === m);
      expect(F.v(`core.${m}.L`), m).toBeCloseTo(rs.at(-1)!.x1 - rs[0].x0, 9);
    }
  });

  it('grades every sizing figure as no better than approximate', () => {
    for (const r of core.rows) for (const k of ['mass', ...(r.kind === 'rotor' ? ['Utip', 'sigma', 'allow'] : [])]) {
      const f = F.get(`core.${r.id}.${k}`);
      expect(f.grade, f.id).toBe('approx');
      expect(f.sources.length, f.id).toBeGreaterThan(0);
    }
  });
});
