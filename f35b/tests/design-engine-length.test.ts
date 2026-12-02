import { describe, expect, it } from 'vitest';
import { designFan } from '../src/spec/design/fan';
import { designEngine } from '../src/spec/design/engine';
import { designCore } from '../src/spec/design/core';

const fan = designFan();
const eng = designEngine(fan);
const core = designCore(eng);
const F = fan.F;

describe('the engine laid end to end', () => {
  // The published 220 in is for the -100 without its swivel duct. The stack is built from textbook
  // proportions module by module; the augmentor length rule, fitted inside its textbook range, takes
  // up the difference, so the stack lands within half a percent.
  const TOL = 0.005;

  it(`matches the published length within ${TOL * 100}%`, () => {
    const L = F.v('eng.length'), pub = F.v('eng.lengthPub');
    expect(Math.abs(L - pub) / pub).toBeLessThan(TOL);
  });

  it('accounts for the whole length module by module, with no gaps or overlaps', () => {
    const mods = eng.modules;
    expect(mods.map((m) => m.id)).toEqual(['nose', 'fan', 'inter', 'hpc', 'diffuser', 'burner', 'hpt', 'itd', 'lpt', 'tec', 'mixer', 'aug', 'nozzle']);
    expect(mods[0].x0).toBeCloseTo(eng.x0, 9);
    expect(mods.at(-1)!.x1).toBeCloseTo(eng.x9, 9);
    for (let i = 1; i < mods.length; i++) expect(mods[i].x0, mods[i].id).toBeCloseTo(mods[i - 1].x1, 9);
    for (const m of mods) {
      expect(m.x1, m.id).toBeGreaterThan(m.x0);
      expect(F.v(`eng.mod.${m.id}.L`), m.id).toBeCloseTo(m.x1 - m.x0, 9);
    }
  });

  it('gives the augmentor a length-to-diameter ratio inside the tested range', () => {
    const ab = eng.ducts.find((d) => d.id === 'afterburner')!;
    const ld = (ab.x1 - ab.x0) / (2 * eng.nozzle.r7);
    expect(ld).toBeGreaterThan(1.5);
    expect(ld).toBeLessThan(3.4);
  });

  it('opens the nozzle flaps at textbook angles', () => {
    const n = core.nozzle;
    const conv = Math.atan2(n.conv.r0 - n.conv.r1, n.conv.x1 - n.conv.x0), div = Math.atan2(n.div.r1 - n.div.r0, n.div.x1 - n.div.x0);
    expect(conv * 180 / Math.PI).toBeLessThan(35);
    expect(div * 180 / Math.PI).toBeLessThan(15);
  });

  it('closes the gap behind the LP turbine with an exhaust case', () => {
    const lpt = core.rows.filter((r) => r.module === 'lpt').at(-1)!;
    const mix = eng.ducts.find((d) => d.id === 'mixer')!;
    expect(core.tec.outer.x[0]).toBeLessThanOrEqual(lpt.x1 + 0.01);
    expect(core.tec.outer.x.at(-1)!).toBeGreaterThanOrEqual(mix.x0 - 1e-9);
    expect(core.tec.struts.x).toBeGreaterThan(lpt.x1);
    expect(core.tec.struts.x).toBeLessThan(mix.x0);
  });
});
