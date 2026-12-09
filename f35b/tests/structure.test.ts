import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildAirframe, bodyHalfWidth, bodyTop, bodyBottom } from '../src/model/airframe';
import { DETAIL, FRAMES, LAYOUT, PART_MAKER, SPLICE, VTAIL, HTAIL, makerAt, sectionAt } from '../src/spec/geometry';
import { si } from '../src/spec/f35b';
import { makerOf } from '../src/model/structure';

describe('build split', () => {
  it('runs nose to tail: Lockheed Martin, Northrop Grumman, Lockheed Martin in Marietta, BAE Systems', () => {
    expect(SPLICE.forward).toBeLessThan(SPLICE.centreWing);
    expect(SPLICE.centreWing).toBeLessThan(SPLICE.aft);
    expect(makerAt(0)).toBe('lockheed');
    expect(makerAt((SPLICE.forward + SPLICE.centreWing) / 2)).toBe('northrop');
    expect(makerAt((SPLICE.centreWing + SPLICE.aft) / 2)).toBe('marietta');
    expect(makerAt(si('length'))).toBe('bae');
  });

  it('keeps the cockpit forward, the bays starting in the centre fuselage and the stabilators aft', () => {
    expect(SPLICE.forward).toBeGreaterThanOrEqual(LAYOUT.canopy.s1);
    expect(makerAt(DETAIL.bay.s0)).toBe('northrop');
    // The fins start ahead of the aft joint, over the centre wing: they are fitted at final assembly.
    expect(SPLICE.aft).toBeGreaterThan(VTAIL.rootLE);
    expect(SPLICE.aft).toBeLessThanOrEqual(HTAIL.rootLE);
    expect(makerAt(LAYOUT.nozzle.s)).toBe('bae');
  });

  it('gives every skin part a maker, with wings shared and tails to BAE Systems', () => {
    const air = buildAirframe();
    expect(PART_MAKER.wing).toBe('shared');
    for (const [name, maker] of [['wing-stbd', 'shared'], ['wing-port', 'shared'], ['fin-stbd', 'bae'], ['stabilator-port', 'bae']] as const) {
      const part = air.root.getObjectByName(name)!;
      part.traverse((o) => { if (o instanceof THREE.Mesh) expect(makerOf(o), name).toBe(maker); });
    }
    const door = air.root.getObjectByName('liftFanDoor')!.children[0] as THREE.Mesh;
    expect(makerOf(door)).toBe('northrop');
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
