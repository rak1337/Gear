import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildAirframe, bodyBottom, bodyHalfWidth } from '../src/model/airframe';
import { insideOpening } from '../src/model/cockpit';
import { DETAIL, LAYOUT } from '../src/spec/geometry';
import { sectionAt } from '../src/spec/geometry';

const ck = DETAIL.cockpit;
const box = (o: THREE.Object3D) => { o.updateWorldMatrix(true, true); return new THREE.Box3().setFromObject(o, true); };

describe('cockpit', () => {
  it('display is the published 20 × 8 in', () => {
    const air = buildAirframe();
    const d = air.root.getObjectByName('display') as THREE.Mesh;
    const b = box(d), size = b.getSize(new THREE.Vector3());
    expect(size.z).toBeCloseTo(20 * 0.0254, 3);
    // Raked back, so its height shows as a slanted 8 in.
    expect(Math.hypot(size.x, size.y)).toBeCloseTo(8 * 0.0254, 2);
  });

  it('the fuselage top is cut away over the opening', () => {
    const air = buildAirframe();
    const g = (air.root.getObjectByName('fuselage') as THREE.Mesh).geometry;
    const p = g.getAttribute('position'), idx = g.getIndex()!;
    const c = new THREE.Vector3(), v = new THREE.Vector3();
    let inside = 0;
    for (let i = 0; i < idx.count; i += 3) {
      c.set(0, 0, 0);
      for (let k = 0; k < 3; k++) c.add(v.fromBufferAttribute(p, idx.getX(i + k)));
      c.divideScalar(3);
      const s = -c.x;
      if (c.y > sectionAt(s).c && insideOpening(s, c.z, 0, 0)) inside++;
    }
    expect(inside).toBe(0);
  });

  it('the tub floor sits inside the body, above the underside', () => {
    for (let s = ck.s0; s <= ck.s1; s += 0.05) {
      expect(ck.floorY, `s=${s}`).toBeGreaterThan(bodyBottom(s, 0) + 0.15);
      expect(bodyHalfWidth(s, ck.floorY), `s=${s}`).toBeGreaterThan(0.3);
    }
  });

  it('the seat fits in the tub and under the closed canopy', () => {
    const air = buildAirframe();
    const seat = box(air.root.getObjectByName('seat')!);
    const canopy = box(air.root.getObjectByName('canopy')!);
    expect(seat.min.y).toBeGreaterThan(ck.floorY - 0.01);
    expect(seat.max.y).toBeLessThan(canopy.max.y);
    for (const s of [-seat.max.x, -seat.min.x]) expect(insideOpening(s, seat.max.z * 0.9, 0, 0), `s=${s}`).toBe(true);
  });

  it('the canopy opens forward: the front stays put, the rear rises', () => {
    const air = buildAirframe();
    const c = air.root.getObjectByName('canopy')!;
    const closed = box(c);
    air.setCanopy(1);
    const open = box(c);
    expect(open.max.y).toBeGreaterThan(closed.max.y + 1);
    expect(open.max.x).toBeCloseTo(closed.max.x, 1); // front edge (x = −s0) barely moves
    expect(-open.max.x).toBeCloseTo(LAYOUT.canopy.s0, 1);
  });
});
