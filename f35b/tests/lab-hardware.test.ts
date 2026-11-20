import { describe, expect, it } from 'vitest';
import { runCycle } from '../src/lab/cycle';
import { layout } from '../src/lab/hardware';
import { F135, preset } from '../src/spec/cycle';
import { si } from '../src/spec/f35b';

describe('engine layout from the cycle', () => {
  it('has one rotor per stage', () => {
    const l = layout(runCycle(F135()));
    const count = (k: string) => l.rows.filter((r) => r.kind === k).length;
    expect([count('fan'), count('hpc'), count('hpt'), count('lpt')]).toEqual([3, 6, 1, 2]);
    expect(l.rows.map((r) => r.x)).toEqual([...l.rows.map((r) => r.x)].sort((a, b) => a - b));
  });

  it('draws the default fan close to the published inlet', () => {
    const l = layout(runCycle(F135()));
    // Wikipedia gives 43 in at the fan inlet.
    expect(Math.abs(l.ref * 2 / (43 * 0.0254) - 1)).toBeLessThan(0.1);
    expect(l.bypassOuter).toBeLessThan(si('engMax') / 2 * 1.1);
  });

  it('shortens the rear compressor blades as the pressure ratio rises', () => {
    const h = (opr: number) => { const r = layout(runCycle({ ...F135(), opr })).rows.filter((w) => w.kind === 'hpc'); const z = r[r.length - 1]; return z.tip - z.hub; };
    expect(h(40)).toBeLessThan(h(20));
  });

  it('opens the nozzle when the afterburner lights', () => {
    const dry = layout(runCycle(F135())), wet = layout(runCycle({ ...F135(), afterburner: true }));
    expect(wet.nozzle.r8).toBeGreaterThan(dry.nozzle.r8 * 1.15);
  });

  it('a turbojet has no fan and no bypass duct', () => {
    const l = layout(runCycle(preset('turbojet')));
    expect(l.hasFan).toBe(false);
    expect(l.bypassOuter).toBe(0);
    expect(l.rows.some((r) => r.kind === 'fan' || r.kind === 'lpt')).toBe(false);
    for (const r of l.rows) expect(r.tip).toBeGreaterThan(r.hub);
  });
});
