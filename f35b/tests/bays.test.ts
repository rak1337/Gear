import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildAirframe, bodyBottom } from '../src/model/airframe';
import { DETAIL, sectionAt } from '../src/spec/geometry';
import { STORES } from '../src/spec/f35b';

const b = DETAIL.bay;
const box = (o: THREE.Object3D) => { o.updateWorldMatrix(true, true); return new THREE.Box3().setFromObject(o, true); };
const sides = [['stbd', 1], ['port', -1]] as const;
/** Every vertex of an object in world space. */
function verts(o: THREE.Object3D): THREE.Vector3[] {
  o.updateWorldMatrix(true, true);
  const out: THREE.Vector3[] = [];
  o.traverse((m) => {
    if (!(m instanceof THREE.Mesh)) return;
    const p = m.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld));
  });
  return out;
}

describe('weapons bays', () => {
  it('are long enough for the AIM-120 and the GBU-32', () => {
    expect(b.s1 - b.s0).toBeGreaterThan(STORES.aim120.length + 0.05);
    expect(b.s1 - b.s0).toBeGreaterThan(STORES.gbu32.length + 0.05);
  });

  it('cut the fuselage under each bay', () => {
    const air = buildAirframe();
    const g = (air.root.getObjectByName('fuselage') as THREE.Mesh).geometry;
    const p = g.getAttribute('position'), idx = g.getIndex()!;
    const c = new THREE.Vector3(), v = new THREE.Vector3();
    let inside = 0;
    for (let i = 0; i < idx.count; i += 3) {
      c.set(0, 0, 0);
      for (let k = 0; k < 3; k++) c.add(v.fromBufferAttribute(p, idx.getX(i + k)));
      c.divideScalar(3);
      const s = -c.x, az = Math.abs(c.z);
      if (c.y < sectionAt(s).c && s > b.s0 + 0.15 && s < b.s1 - 0.15 && az > b.z0 + 0.04 && az < b.z1 - 0.04) inside++;
    }
    expect(inside).toBe(0);
  });

  for (const [name, side] of sides) {
    it(`${name}: closed doors lie on the belly and hide the stores`, () => {
      const air = buildAirframe();
      air.setBays(0);
      for (const which of ['in', 'out']) {
        // Flush with the belly: every vertex within 3 cm of the skin, inside the bay outline.
        for (const v of verts(air.root.getObjectByName(`bayDoor-${name}-${which}`)!)) {
          expect(Math.abs(v.y - bodyBottom(-v.x, v.z))).toBeLessThan(0.03);
          expect(side * v.z).toBeGreaterThan(b.z0 - 0.01);
          expect(side * v.z).toBeLessThan(b.z1 + 0.01);
        }
      }
      for (const store of ['aim120', 'gbu32']) {
        const s = box(air.root.getObjectByName(`${store}-${name}`)!);
        expect(-s.max.x).toBeGreaterThan(b.s0);
        expect(-s.min.x).toBeLessThan(b.s1);
        expect(s.max.y).toBeLessThan(b.ceiling + 0.01);
        // Above the closed doors and inside the bay walls, vertex by vertex.
        for (const v of verts(air.root.getObjectByName(`${store}-${name}`)!)) {
          expect(v.y).toBeGreaterThan(bodyBottom(-v.x, v.z));
          expect(side * v.z).toBeGreaterThan(b.z0);
          expect(side * v.z).toBeLessThan(b.z1);
        }
        expect(Math.sign(s.min.z + s.max.z)).toBe(side);
      }
      // The two stores overlap in plan, as in photographs, so check clearance between their axes:
      // neither one's fins reach the other's body.
      const a = box(air.root.getObjectByName(`aim120-${name}`)!).getCenter(new THREE.Vector3());
      const g = box(air.root.getObjectByName(`gbu32-${name}`)!).getCenter(new THREE.Vector3());
      const d = Math.hypot(a.y - g.y, a.z - g.z);
      expect(d).toBeGreaterThan(STORES.aim120.finSpan / 2 + STORES.gbu32.dia / 2);
      expect(d).toBeGreaterThan(STORES.gbu32.finSpan / 2 + STORES.aim120.dia / 2);
    });

    it(`${name}: open doors hang down clear of the stores`, () => {
      const air = buildAirframe();
      air.setBays(1);
      for (const which of ['in', 'out']) {
        const d = box(air.root.getObjectByName(`bayDoor-${name}-${which}`)!);
        expect(d.max.y - d.min.y).toBeGreaterThan(0.2);
        for (const store of ['aim120', 'gbu32']) {
          expect(d.intersectsBox(box(air.root.getObjectByName(`${store}-${name}`)!))).toBe(false);
        }
      }
    });
  }
});
