import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { bodyHalfWidth, cheekRings } from '../src/model/airframe';
import { CHEEK, LAYOUT, sectionAt } from '../src/spec/geometry';

const rings = cheekRings();
const sOf = (r: THREE.Vector3[]) => -r.reduce((a, p) => a + p.x, 0) / r.length;

/** Largest turn between neighbouring edges of a closed ring, in degrees, over its lower half. */
function sharpest(r: THREE.Vector3[]): number {
  const mid = r.reduce((a, p) => a + p.y, 0) / r.length;
  let worst = 0;
  for (let j = 0; j < r.length; j++) {
    if (r[j].y > mid) continue;
    const a = r[j].clone().sub(r[(j + r.length - 1) % r.length]).setX(0).normalize();
    const b = r[(j + 1) % r.length].clone().sub(r[j]).setX(0).normalize();
    worst = Math.max(worst, THREE.MathUtils.radToDeg(Math.acos(THREE.MathUtils.clamp(a.dot(b), -1, 1))));
  }
  return worst;
}

describe('inlet cheek', () => {
  it('runs from the cowl lip back into the wing root', () => {
    expect(sOf(rings[0])).toBeCloseTo(LAYOUT.inlet.s, 1);
    expect(sOf(rings[rings.length - 1])).toBeGreaterThan(CHEEK[CHEEK.length - 1].s - 0.05);
  });

  it('stays tucked under the chine, never outboard of it', () => {
    for (const r of rings) for (const p of r) {
      const sec = sectionAt(-p.x);
      expect(p.y).toBeLessThan(sec.c + 0.005);
      expect(Math.abs(p.z)).toBeLessThan(sec.w + 0.005);
    }
  });

  it('rounds its bottom corners once aft of the lip', () => {
    for (const r of rings) if (sOf(r) > LAYOUT.inlet.s + 0.5) expect(sharpest(r)).toBeLessThan(30);
  });

  it('keeps its top outer corner sharp, so the chine is the edge of the trunk', () => {
    for (const r of rings) {
      const s = sOf(r), sec = sectionAt(s);
      // Aft of s 7 the drawn edge is the wing root flaring out, not the chine over the trunk.
      if (s < LAYOUT.inlet.s + 0.5 || s > 7.0) continue;
      // Just under the chine, the trunk wall is still within 5 cm of the chine edge.
      const near = r.filter((p) => p.y > sec.c - 0.08 && p.y < sec.c - 0.03);
      expect(Math.max(...near.map((p) => p.z))).toBeGreaterThan(sec.w - 0.05);
    }
  });

  it('ends buried in the body, so no end face shows', () => {
    const last = rings[rings.length - 1];
    for (const p of last) expect(Math.abs(p.z)).toBeLessThan(bodyHalfWidth(-p.x, p.y) + 0.005);
  });

  it('changes shape smoothly along its length', () => {
    for (let i = 2; i < rings.length; i++) {
      const ds = sOf(rings[i]) - sOf(rings[i - 1]);
      if (ds < 0.05) continue;
      for (let j = 0; j < rings[i].length; j++) {
        const lateral = Math.hypot(rings[i][j].y - rings[i - 1][j].y, rings[i][j].z - rings[i - 1][j].z);
        expect(lateral / ds).toBeLessThan(0.6);
      }
    }
  });
});
