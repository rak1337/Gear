import { describe, expect, it } from 'vitest';
import { si } from '../src/spec/f35b';
import { SEQUENCE, conversionPose } from '../src/model/conversion';
import { MAX_DEFLECTION } from '../src/model/swivel';

describe('CTOL to STOVL conversion', () => {
  it('starts stowed and ends with doors open, fan engaged and the nozzle at full deflection', () => {
    expect(conversionPose(0)).toEqual({ doors: 0, nozzle: 0, liftFan: 0 });
    const end = conversionPose(SEQUENCE.total);
    expect(end.doors).toBe(1);
    expect(end.liftFan).toBe(1);
    expect(end.nozzle).toBeCloseTo(MAX_DEFLECTION, 9);
  });
  it('swivels the nozzle through 95° in the published 2.5 s', () => {
    expect(MAX_DEFLECTION).toBeCloseTo(si('swivel'), 3);
    const { nozzleStart } = SEQUENCE;
    expect(conversionPose(nozzleStart).nozzle).toBe(0);
    expect(conversionPose(nozzleStart + si('swivelTime')).nozzle).toBeCloseTo(MAX_DEFLECTION, 9);
    expect(conversionPose(nozzleStart + si('swivelTime') - 0.1).nozzle).toBeLessThan(MAX_DEFLECTION);
  });
  it('opens the doors before the nozzle moves, and never runs any part backwards', () => {
    expect(conversionPose(SEQUENCE.nozzleStart).doors).toBeGreaterThan(0.5);
    let prev = conversionPose(0);
    for (let t = 0; t <= SEQUENCE.total; t += 0.05) {
      const p = conversionPose(t);
      expect(p.doors).toBeGreaterThanOrEqual(prev.doors);
      expect(p.nozzle).toBeGreaterThanOrEqual(prev.nozzle);
      expect(p.liftFan).toBeGreaterThanOrEqual(prev.liftFan);
      prev = p;
    }
  });
});
