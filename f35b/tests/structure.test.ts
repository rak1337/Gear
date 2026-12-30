import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildAirframe, bodyHalfWidth, bodyTop, bodyBottom } from '../src/model/airframe';
import { DETAIL, FRAMES, SPLICE, VTAIL, HTAIL, makerAt, sectionAt } from '../src/spec/geometry';

describe('build split', () => {
  it('starts the bays in the centre fuselage and keeps the stabilators aft', () => {
    expect(makerAt(DETAIL.bay.s0)).toBe('northrop');
    // The fins start ahead of the aft joint, over the centre wing: they are fitted at final assembly.
    expect(SPLICE.aft).toBeGreaterThan(VTAIL.rootLE);
    expect(SPLICE.aft).toBeLessThanOrEqual(HTAIL.rootLE);
  });
});

describe('frames', () => {
  const air = buildAirframe();
  const frames = air.root.getObjectByName('frames')!;

  it('one ring per frame station, hidden outside the materials map', () => {
    expect(frames.children).toHaveLength(FRAMES.length);
    expect(frames.visible).toBe(false);
  });

  it('each ring sits at its station, just inside the skin', () => {
    frames.children.forEach((ring, i) => {
      const p = (ring as THREE.Mesh).geometry.getAttribute('position');
      ring.updateWorldMatrix(true, false);
      for (let k = 0; k < p.count; k += 7) {
        const v = new THREE.Vector3().fromBufferAttribute(p, k).applyMatrix4(ring.matrixWorld);
        const s = -v.x, sec = sectionAt(s);
        expect(Math.abs(s - FRAMES[i])).toBeLessThan(0.05);
        const inside = Math.abs(v.z) <= bodyHalfWidth(s, v.y, sec) + 0.002
          && v.y <= bodyTop(s, v.z, sec) + 0.002 && v.y >= bodyBottom(s, v.z, sec) - 0.002;
        expect(inside, `frame ${FRAMES[i]}`).toBe(true);
      }
    });
  });
});
