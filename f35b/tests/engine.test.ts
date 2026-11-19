import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { si } from '../src/spec/f35b';
import { DETAIL, LAYOUT } from '../src/spec/geometry';
import { ENGINE, STAGES, bladeGeometry, buildPowerplant } from '../src/model/engine';

describe('F135 layout', () => {
  it('fits the published length between the engine face and the swivel nozzle', () => {
    expect(ENGINE.face).toBe(LAYOUT.engineFace.s);
    // The -600 is quoted at 220 in with its own nozzle; the 3BSM bolts on in place of the aft end.
    expect(ENGINE.face + si('engLength')).toBeGreaterThan(DETAIL.nozzle.j1);
    expect(ENGINE.end).toBeCloseTo(DETAIL.nozzle.j1, 6);
  });
  it('has the published stage count, in order, inside the published diameters', () => {
    const count = (k: string) => STAGES.filter((s) => s.kind === k).length;
    expect([count('fan'), count('hpc'), count('hpt'), count('lpt')]).toEqual([3, 6, 1, 2]);
    for (let i = 1; i < STAGES.length; i++) expect(STAGES[i].x).toBeGreaterThan(STAGES[i - 1].x);
    for (const s of STAGES) {
      expect(s.tip).toBeGreaterThan(s.hub);
      expect(s.tip).toBeLessThanOrEqual(si('engInlet') / 2 + 1e-9);
    }
    expect(STAGES[0].tip).toBeCloseTo(si('engInlet') / 2, 2);
  });
  it('builds a powerplant whose casing stays inside the maximum diameter', () => {
    const p = buildPowerplant();
    const box = new THREE.Box3().setFromObject(p.casing);
    expect((box.max.y - box.min.y) / 2).toBeLessThanOrEqual(si('engMax') / 2 + 1e-6);
    expect(-box.max.x).toBeCloseTo(ENGINE.face, 2);
    // Lift fan sized to the Rolls-Royce figure.
    const fan = new THREE.Box3().setFromObject(p.liftFan);
    expect(fan.max.x - fan.min.x).toBeCloseTo(si('fanDia'), 1);
  });
  it('spins the spools with throttle and counter-rotates the lift fan stages', () => {
    const p = buildPowerplant();
    p.update(0.1, { throttle: 1, liftFan: 1 });
    const [a, b] = p.liftFanRotors;
    expect(Math.sign(a.rotation.y)).toBe(-Math.sign(b.rotation.y));
    expect(Math.abs(p.lpSpool.rotation.x)).toBeGreaterThan(0);
  });
  it('shapes blades as thin airfoils that run from hub to tip', () => {
    for (const s of STAGES) {
      const g = bladeGeometry(s);
      g.computeBoundingBox();
      const b = g.boundingBox!;
      expect(b.max.y - b.min.y).toBeCloseTo(s.tip - s.hub, 6);
      // Thin: far less thick than its chord, even with twist and camber.
      const across = b.max.z - b.min.z, along = b.max.x - b.min.x;
      expect(across).toBeLessThan(along * 0.6);
      expect(across).toBeGreaterThan(0);
    }
  });
});
