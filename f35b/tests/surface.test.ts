import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { liftingSurface } from '../src/model/mesh';

// A plain rectangular panel: chord 2 m along -x, span 3 m along +z, 5 % thick.
const g = liftingSurface({
  root: new THREE.Vector3(0, 0, 0), rootChord: 2, tip: new THREE.Vector3(0, 0, 3), tipChord: 2,
  tcRoot: 0.05, tcTip: 0.05, normal: new THREE.Vector3(0, 1, 0), chordSteps: 40, spanSteps: 4,
});
const p = g.getAttribute('position');
/** Thickness at a chord fraction, from the vertices nearest that station at mid-span. */
function thicknessAt(f: number) {
  let lo = Infinity, hi = -Infinity, best = Infinity;
  for (let i = 0; i < p.count; i++) best = Math.min(best, Math.abs(-p.getX(i) / 2 - f));
  for (let i = 0; i < p.count; i++) {
    if (Math.abs(Math.abs(-p.getX(i) / 2 - f) - best) > 1e-6 || Math.abs(p.getZ(i) - 1.5) > 0.01) continue;
    lo = Math.min(lo, p.getY(i)); hi = Math.max(hi, p.getY(i));
  }
  return hi - lo;
}

describe('lifting surface section', () => {
  it('has thickness all the way back to near the trailing edge', () => {
    for (const f of [0.1, 0.3, 0.5, 0.7, 0.85, 0.95]) expect(thicknessAt(f)).toBeGreaterThan(0.002);
  });
  it('peaks at the set thickness ratio near 40 % chord', () => {
    const t = [0.3, 0.4, 0.5].map(thicknessAt);
    expect(Math.max(...t) / 2).toBeCloseTo(0.05, 2);
  });
});
