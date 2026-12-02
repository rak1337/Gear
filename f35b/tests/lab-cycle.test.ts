import { describe, expect, it } from 'vitest';
import { atmosphere } from '../src/lab/atmosphere';
import { constantGas, variableGas } from '../src/lab/gas';
import { runCycle, stoichAbTemp, shockRecovery, type CycleInputs } from '../src/lab/cycle';
import { F135, INPUTS, preset, TARGETS } from '../src/spec/cycle';
import { sourceById } from '../src/spec/sources';
import { claim } from '../src/spec/f35b';

const air = variableGas();
const rel = (a: number, b: number) => Math.abs(a / b - 1);

describe('standard atmosphere', () => {
  it('sea level and the tropopause match the 1976 tables', () => {
    const s = atmosphere(0);
    expect(s.T).toBeCloseTo(288.15, 6);
    expect(s.p).toBeCloseTo(101325, 3);
    expect(s.rho).toBeCloseTo(1.225, 3);
    expect(s.a).toBeCloseTo(340.29, 1);
    const t = atmosphere(11000);
    expect(t.T).toBeCloseTo(216.65, 2);
    expect(rel(t.p, 22632.06)).toBeLessThan(1e-4);
    expect(rel(atmosphere(20000).p, 5474.889)).toBeLessThan(1e-4);
    // 15 km geopotential, from the tables: 12,044.6 Pa.
    expect(rel(atmosphere(15000).p, 12044.6)).toBeLessThan(1e-4);
  });
});

describe('gas properties', () => {
  it('cp of air matches the tables', () => {
    expect(air.cp(300, 0)).toBeCloseTo(1004, -0.5);
    expect(rel(air.cp(1000, 0), 1141)).toBeLessThan(0.005);
    // Combustion products have a higher cp than air at the same temperature.
    expect(air.cp(1500, 0.03)).toBeGreaterThan(air.cp(1500, 0));
  });

  it('enthalpy and entropy invert', () => {
    for (const T of [220, 288.15, 700, 1400, 2100]) for (const f of [0, 0.02, 0.06]) {
      expect(air.tFromH(air.h(T, f), f)).toBeCloseTo(T, 6);
      expect(air.tFromPhi(air.phi(T, f), f)).toBeCloseTo(T, 6);
    }
  });

  it('a constant gas gives the isentropic relation T2/T1 = PR^((γ−1)/γ)', () => {
    const g = constantGas({ cp: 1004.5, gamma: 1.4 });
    const T2 = g.tFromPhi(g.phi(288.15, 0) + g.R(0) * Math.log(10), 0);
    expect(T2).toBeCloseTo(288.15 * 10 ** (0.4 / 1.4), 6);
  });
});

/** An ideal turbojet: perfect components, no losses, no cooling, negligible fuel mass. */
function ideal(mach: number): CycleInputs {
  return {
    ...F135(), mach, altitude: 0, fanStages: 0, bpr: 0, fanPR: 1, fanMode: 'set', lptStages: 0,
    opr: 12, tit: 1600, eFan: 1, eHpc: 1, eHpt: 1, eLpt: 1, etaBurner: 1, etaAb: 1, etaMech: 1,
    piInlet: 1, piBurner: 1, piBypass: 1, piMixer: 1, piAbWet: 1, piAbDry: 1, piNozzle: 1,
    cooling: 0, lhv: 1e12, nozzle: 'ideal', afterburner: false, flow: 50,
  };
}

describe('ideal cycle', () => {
  const g = constantGas({ cp: 1004.5, gamma: 1.4 });
  for (const M0 of [0, 0.8]) {
    it(`matches the closed-form Brayton turbojet at Mach ${M0}`, () => {
      const inp = ideal(M0);
      const r = runCycle(inp, { gas: g });
      const T0 = atmosphere(0).T, gm = 1.4, R = g.R(0);
      const a0 = Math.sqrt(gm * R * T0);
      const tr = 1 + ((gm - 1) / 2) * M0 * M0;
      const tc = inp.opr ** ((gm - 1) / gm);
      const tl = inp.tit / T0;
      // Mattingly, ideal turbojet.
      expect(r.etaThermal).toBeCloseTo(1 - 1 / (tr * tc), 6);
      const tt = 1 - (tr / tl) * (tc - 1);
      const v9 = Math.sqrt((2 / (gm - 1)) * (tl / (tr * tc)) * (tr * tc * tt - 1));
      expect(rel(r.specificThrust, a0 * (v9 - M0))).toBeLessThan(1e-5);
      expect(r.warnings).toEqual([]);
    });
  }
});

describe('conservation', () => {
  const cases: [string, CycleInputs][] = [
    ['F135 dry', { ...F135(), etaMech: 1 }],
    ['F135 wet', { ...F135(), etaMech: 1, afterburner: true }],
    ['F135 at Mach 1.6, 12 km', { ...F135(), etaMech: 1, afterburner: true, mach: 1.6, altitude: 12000 }],
    ['turbojet', { ...preset('turbojet'), etaMech: 1 }],
  ];
  for (const [name, inp] of cases) {
    it(`${name}: mass and total energy balance`, () => {
      const r = runCycle(inp);
      const s9 = r.st['9'];
      expect(rel(s9.m, r.airflow + r.fuel.total)).toBeLessThan(1e-9);
      const energyIn = r.airflow * air.h(r.st['0'].Tt, 0) + (inp.etaBurner * r.fuel.burner + inp.etaAb * r.fuel.afterburner) * inp.lhv;
      expect(rel(s9.m * air.h(s9.Tt, s9.f), energyIn)).toBeLessThan(1e-6);
    });
  }

  it('each turbine delivers what its compressor takes, less mechanical loss', () => {
    const inp = F135();
    const r = runCycle(inp);
    expect(rel(r.power.hpt * inp.etaMech, r.power.hpc)).toBeLessThan(1e-12);
    expect(rel(r.power.lpt * inp.etaMech, r.power.fan)).toBeLessThan(1e-12);
    const s4 = r.st['4'], s44 = r.st['44'];
    expect(rel(s4.m * (air.h(s4.Tt, s4.f) - air.h(s44.Tt, s44.f)), r.power.hpt)).toBeLessThan(1e-6);
  });

  it('entropy rises through each component', () => {
    const s = runCycle({ ...F135(), afterburner: true }).st;
    const path = ['0', '2', '21', '3', '4', '44'] as const;
    for (let i = 1; i < path.length; i++) expect(s[path[i]].s).toBeGreaterThan(s[path[i - 1]].s);
    expect(s['5'].s).toBeGreaterThan(s['45'].s);
    expect(s['7'].s).toBeGreaterThan(s['6'].s);
    expect(s['9'].s).toBeGreaterThan(s['7'].s);
  });

  it('applies every pressure loss', () => {
    const inp = F135();
    const r = runCycle(inp);
    expect(r.st['2'].pt / r.st['0'].pt).toBeCloseTo(inp.piInlet, 9);
    expect(r.st['4'].pt / r.st['3'].pt).toBeCloseTo(inp.piBurner, 9);
    expect(r.st['16'].pt / r.st['13'].pt).toBeCloseTo(inp.piBypass, 9);
    expect(r.st['3'].pt / r.st['2'].pt).toBeCloseTo(inp.opr, 6);
  });
});

describe('trends', () => {
  it('thrust rises with turbine inlet temperature', () => {
    let last = 0;
    for (const tit of [1500, 1700, 1900, 2100, 2300]) {
      const t = runCycle({ ...F135(), tit }).thrust;
      expect(t).toBeGreaterThan(last);
      last = t;
    }
  });

  it('the afterburner adds thrust at the cost of fuel economy', () => {
    const dry = runCycle(F135()), wet = runCycle({ ...F135(), afterburner: true });
    expect(wet.thrust).toBeGreaterThan(dry.thrust * 1.3);
    expect(wet.sfc).toBeGreaterThan(dry.sfc * 1.4);
  });

  it('a higher pressure ratio lowers fuel burn', () => {
    const base = { ...preset('turbojet'), mach: 0.8, altitude: 11000, hpcStages: 14 };
    expect(runCycle({ ...base, opr: 16 }).sfc).toBeLessThan(runCycle({ ...base, opr: 8 }).sfc);
  });

  it('inlet shock losses follow MIL-E-5008B above Mach 1', () => {
    expect(shockRecovery(0.9)).toBe(1);
    expect(shockRecovery(2)).toBeCloseTo(0.925, 9);
    const r = runCycle({ ...F135(), mach: 2, altitude: 12000 });
    expect(r.st['2'].pt / r.st['0'].pt).toBeCloseTo(F135().piInlet * 0.925, 9);
  });
});

describe('fan and mixer', () => {
  it('matching sets the fan so the streams meet at equal pressure', () => {
    const r = runCycle(F135());
    expect(rel(r.st['16'].pt, r.st['5'].pt)).toBeLessThan(1e-5);
    expect(r.warnings).toEqual([]);
  });

  it('warns when the bypass air cannot enter the mixer', () => {
    const r = runCycle({ ...F135(), fanMode: 'set', fanPR: 1.6 });
    expect(r.warnings.map((w) => w.code)).toContain('mixer');
    expect(r.ok).toBe(false);
  });

  it('with no fan the engine is a turbojet', () => {
    const r = runCycle({ ...F135(), fanStages: 0 });
    expect(r.inputs.bpr).toBe(0);
    expect(r.fanPR).toBe(1);
    expect(r.st['6'].Tt).toBe(r.st['5'].Tt);
  });

  it('warns when too few stages carry the pressure ratio', () => {
    const r = runCycle({ ...preset('turbojet'), hpcStages: 2 });
    expect(r.warnings.map((w) => w.code)).toContain('load-hpc');
  });
});

describe('F135-PW-600 defaults', () => {
  it('every input has a known source and a grade', () => {
    for (const i of INPUTS) {
      expect(i.sources.length).toBeGreaterThan(0);
      for (const s of i.sources) expect(() => sourceById(s)).not.toThrow();
      expect(i.value).toBeGreaterThanOrEqual(i.min);
      expect(i.value).toBeLessThanOrEqual(i.max);
      // Anything not published is graded approx and says so.
      if (i.grade === 'approx') expect(i.note).toBeTruthy();
    }
  });

  it('use the published bypass ratio and stage layout', () => {
    const d = F135();
    expect(d.bpr).toBe(claim('bypass').si);
    expect([d.fanStages, d.hpcStages, d.hptStages, d.lptStages]).toEqual([3, 6, 1, 2]);
  });

  it('give the published afterburning thrust at sea level, static', () => {
    const wet = runCycle({ ...F135(), afterburner: true });
    expect(rel(wet.thrust, TARGETS.wet.value)).toBeLessThan(0.005);
    expect(wet.thrust).toBeGreaterThan(TARGETS.official.value);
  });

  it('come within 10 % of the published military thrust', () => {
    // Military power lands high. Typical customer bleed (2 %) and accessory power (300 kW) were
    // tried and close only about one point of it, so they are not modelled; see the next test.
    const dry = runCycle(F135());
    expect(rel(dry.thrust, TARGETS.dry.value)).toBeLessThan(0.1);
    expect(dry.thrust).toBeGreaterThan(TARGETS.dry.value);
  });

  it('owe the military-power gap to a smaller afterburner boost than published', () => {
    // With the flow fitted to the wet figure, dry lands high exactly when the model's wet over dry
    // ratio falls short of the published one. The afterburner is held to 2,200 K; that is the
    // stated cause in the lab's calibration note.
    const dry = runCycle(F135()), wet = runCycle({ ...F135(), afterburner: true });
    const model = wet.thrust / dry.thrust, pub = TARGETS.wet.value / TARGETS.dry.value;
    expect(model).toBeLessThan(pub);
    expect(wet.inputs.abTemp).toBe(2200);
  });

  it('cannot close that gap with a hotter afterburner: it runs out of oxygen first', () => {
    // The stated cause in the calibration note. At the stoichiometric limit the boost still falls
    // short of the published ratio.
    const dry = runCycle(F135()), pub = TARGETS.wet.value / TARGETS.dry.value;
    const at = (T: number) => runCycle({ ...F135(), afterburner: true, abTemp: T });
    const Tmax = stoichAbTemp(F135());
    expect(Tmax).toBeGreaterThan(2250);
    expect(Tmax).toBeLessThan(2400);
    expect(at(Tmax - 1).warnings.map((w) => w.code)).not.toContain('stoich');
    expect(at(Tmax + 1).warnings.map((w) => w.code)).toContain('stoich');
    expect(at(Tmax).st['7'].f).toBeCloseTo(0.0676, 4);
    expect(at(Tmax).thrust / dry.thrust).toBeLessThan(pub);
    expect(at(Tmax).thrust / dry.thrust).toBeGreaterThan(at(2200).thrust / dry.thrust);
  });

  it('have a plausible fan-face flow per unit area and fuel burn', () => {
    const r = runCycle(F135());
    // The 43 in fan inlet, less a 0.3 hub.
    const area = Math.PI * (43 * 0.0254 / 2) ** 2 * (1 - 0.3 ** 2);
    const perArea = r.airflow / area;
    expect(perArea).toBeGreaterThan(150);
    expect(perArea).toBeLessThan(215);
    // Military-power fuel burn of a low-bypass fighter engine: 0.7 to 1.0 lb/(lbf h).
    const sfc = r.sfc * 3600 * 9.80665;
    expect(sfc).toBeGreaterThan(0.7);
    expect(sfc).toBeLessThan(1);
  });
});
