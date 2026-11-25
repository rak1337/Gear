import { describe, expect, it } from 'vitest';
import { designFan } from '../src/spec/design/fan';
import { designEngine } from '../src/spec/design/engine';
import { designCore } from '../src/spec/design/core';

const fan = designFan();
const eng = designEngine(fan);
const core = designCore(eng);
const F = fan.F;

describe('core rows', () => {
  const rows = core.rows;

  it('has a rotor and a stator per compressor stage and a vane row and rotor per turbine stage', () => {
    expect(rows.filter((r) => r.module === 'hpc').map((r) => r.id)).toEqual(['hpc1R', 'hpc1S', 'hpc2R', 'hpc2S', 'hpc3R', 'hpc3S', 'hpc4R', 'hpc4S', 'hpc5R', 'hpc5S', 'hpc6R', 'hpc6S']);
    expect(rows.filter((r) => r.module !== 'hpc').map((r) => r.id)).toEqual(['hpt1N', 'hpt1R', 'lpt1N', 'lpt1R', 'lpt2N', 'lpt2R']);
  });

  it('lays the rows out front to back without overlap', () => {
    for (let i = 1; i < rows.length; i++) expect(rows[i].x0, `${rows[i - 1].id} → ${rows[i].id}`).toBeGreaterThan(rows[i - 1].x1);
    for (const r of rows) { expect(r.rt).toBeGreaterThan(r.rh); expect(r.x1).toBeGreaterThan(r.x0); }
  });

  it('starts behind the fan and ends ahead of the mixer', () => {
    expect(rows[0].x0).toBeGreaterThan(fan.splitter.x);
    expect(rows[rows.length - 1].x1).toBeLessThan(eng.ducts.find((d) => d.id === 'mixer')!.x1);
  });

  it('never gives a vane row the same count as its rotor', () => {
    for (const r of rows.filter((q) => q.kind !== 'rotor')) {
      const rotor = rows.find((q) => q.module === r.module && q.stage === r.stage && q.kind === 'rotor')!;
      expect(r.Z, r.id).not.toBe(rotor.Z);
      expect(r.Z).toBeGreaterThan(8);
    }
  });

  it('puts the combustor between the compressor and the HP turbine', () => {
    const lastC = rows.filter((r) => r.module === 'hpc').at(-1)!, firstT = rows.find((r) => r.module === 'hpt')!;
    expect(core.burner.x0).toBeGreaterThanOrEqual(lastC.x1);
    expect(core.burner.x1).toBeLessThanOrEqual(firstT.x0);
  });
});

describe('core discs and shafts', () => {
  it('bores every disc clear of the LP shaft', () => {
    for (const d of core.discs) {
      expect(d.boreIn).toBeGreaterThan(fan.shaft.ro);
      expect(d.webIn).toBeGreaterThan(d.boreIn);
      expect(d.rimIn).toBeGreaterThan(d.webIn);
    }
  });

  it('runs the HP spool faster than the LP spool', () => {
    expect(core.hpOmega).toBeGreaterThan(fan.omega * 1.2);
    expect(core.hpOmega * 60 / (2 * Math.PI)).toBeGreaterThan(10000);
    expect(core.hpOmega * 60 / (2 * Math.PI)).toBeLessThan(20000);
  });

  it('carries the LP shaft back past the last LP turbine', () => {
    expect(core.shafts.lp.x1).toBeGreaterThan(Math.max(...core.rows.filter((r) => r.module === 'lpt').map((r) => r.x1)));
  });
});

describe('combustor, augmentor and nozzle', () => {
  it('rings the combustor with a sensible number of injectors and two igniters', () => {
    expect(core.burner.injectors.n).toBeGreaterThanOrEqual(12);
    expect(core.burner.injectors.n).toBeLessThanOrEqual(30);
    expect(core.burner.igniters.n).toBe(2);
  });

  it('runs the nozzle flaps from the augmentor down to the throat and out to the exit', () => {
    const n = core.nozzle, nz = eng.nozzle;
    expect(n.conv.r0).toBeCloseTo(nz.r7, 6);
    expect(n.conv.r1).toBeCloseTo(nz.r8, 6);
    expect(n.div.r0).toBeCloseTo(nz.r8, 6);
    expect(n.div.r1).toBeGreaterThanOrEqual(nz.r8);
    expect(n.conv.x1).toBeCloseTo(n.div.x0, 6);
  });

  it('keeps the augmentor case outside its liner and inside the bypass duct', () => {
    expect(core.aug.case.r[0]).toBeGreaterThan(core.aug.liner.r[0]);
    expect(core.aug.case.r[0]).toBeLessThan(eng.bypassOuter);
  });
});

describe('core figures', () => {
  it('grades and sources every core figure', () => {
    const ids = [...F.all.keys()].filter((id) => id.startsWith('core.'));
    expect(ids.length).toBeGreaterThan(80);
    for (const id of ids) {
      const f = F.get(id);
      expect(f.sources.length, id).toBeGreaterThan(0);
      expect(f.grade, id).toBe('approx');
    }
  });

  it('can be designed twice on the same figures', () => {
    expect(() => designCore(eng)).not.toThrow();
  });
});
