import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildAirframe, bodyBottom } from '../src/model/airframe';
import { LAYOUT, sectionAt } from '../src/spec/geometry';

const box = (o: THREE.Object3D) => { o.updateWorldMatrix(true, true); return new THREE.Box3().setFromObject(o, true); };

describe('main gear', () => {
  it('bodyBottom stays at the chine outboard of the body', () => {
    const s = LAYOUT.mainGear.s, sec = sectionAt(s);
    expect(bodyBottom(s, sec.w + 0.3)).toBeCloseTo(sec.c, 3);
  });

  for (const side of [1, -1]) {
    it(`door ${side > 0 ? 'stbd' : 'port'} hangs from the hull, outboard of the wheel`, () => {
      const air = buildAirframe();
      const door = air.root.getObjectByName(side > 0 ? 'mainGearDoor-stbd' : 'mainGearDoor-port')!;
      expect(door).toBeTruthy();
      const b = box(door);
      // Top edge reaches the hull at the hinge.
      const s = LAYOUT.mainGear.s, zTop = side > 0 ? b.min.z : b.max.z;
      expect(b.max.y).toBeGreaterThan(bodyBottom(s, zTop) - 0.03);
      // Clear of the wheel: entirely above its top, or outboard of it.
      const z = side * LAYOUT.mainGear.z;
      const wheel = air.root.getObjectByName(side > 0 ? 'mainWheel-stbd' : 'mainWheel-port')!;
      const w = box(wheel);
      expect(Math.abs(w.getCenter(new THREE.Vector3()).z - z)).toBeLessThan(0.01);
      expect(b.intersectsBox(w)).toBe(false);
    });
  }
});
