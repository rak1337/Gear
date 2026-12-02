import { describe, expect, it } from 'vitest';
import { variableGas, speciesGas, T_SWITCH } from '../src/lab/gas';

const g = variableGas(), sp = speciesGas();
const FS = [0, 0.02, 0.045];

describe('gas properties above the Walsh & Fletcher range', () => {
  it('hands over from the polynomial to the species model at 2,000 K', () => {
    expect(T_SWITCH).toBe(2000);
  });

  it('agrees with the species model where both are valid, within 1.5 %', () => {
    // Two independent sources, compared at the hand-over: a cross-check, not a fit.
    for (const f of FS) expect(Math.abs(g.cp(T_SWITCH - 1e-6, f) / sp.cp(T_SWITCH, f) - 1), `f = ${f}`).toBeLessThan(0.015);
  });

  it('keeps cp, h and φ continuous across the hand-over', () => {
    const e = 1e-6;
    for (const f of FS) {
      expect(g.cp(T_SWITCH + e, f)).toBeCloseTo(g.cp(T_SWITCH - e, f), 3);
      expect(g.h(T_SWITCH + e, f)).toBeCloseTo(g.h(T_SWITCH - e, f), 1);
      expect(g.phi(T_SWITCH + e, f)).toBeCloseTo(g.phi(T_SWITCH - e, f), 4);
    }
  });

  it('follows the species model’s shape above it', () => {
    for (const f of FS) {
      const k = g.cp(T_SWITCH, f) / sp.cp(T_SWITCH, f);
      for (const T of [2200, 2500, 3000]) expect(g.cp(T, f) / sp.cp(T, f)).toBeCloseTo(k, 9);
    }
  });

  it('gives cp that rises gently with temperature and with burnt fuel, as a frozen gas should', () => {
    for (const f of FS) for (let T = 2000; T < 3000; T += 100) expect(g.cp(T + 100, f)).toBeGreaterThan(g.cp(T, f));
    for (const T of [2200, 2600]) expect(g.cp(T, 0.04)).toBeGreaterThan(g.cp(T, 0));
    expect(g.cp(3000, 0)).toBeLessThan(1400);
    expect(g.cp(3000, 0.045)).toBeLessThan(1600);
  });

  it('inverts enthalpy and entropy up to 3,000 K', () => {
    for (const T of [2100, 2400, 2800, 3000]) for (const f of FS) {
      expect(g.tFromH(g.h(T, f), f)).toBeCloseTo(T, 6);
      expect(g.tFromPhi(g.phi(T, f), f)).toBeCloseTo(T, 6);
    }
  });

  it('builds air from N2, O2, Ar and CO2, and products from burnt C12H23', () => {
    // Air is 28.96 g/mol; kerosene products differ by under 0.1 % (Walsh & Fletcher).
    expect(sp.molarMass(0)).toBeCloseTo(0.02896, 4);
    expect(Math.abs(sp.molarMass(0.03) / sp.molarMass(0) - 1)).toBeLessThan(0.001);
    const n = sp.moles(0.03), n0 = sp.moles(0);
    expect(n.H2O / (n.CO2 - n0.CO2)).toBeCloseTo(23 / 24, 9);
    expect(n.O2).toBeGreaterThan(0);
  });
});
