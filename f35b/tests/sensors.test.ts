import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildAirframe, bodyBottom, bodyHalfWidth, bodyTop } from '../src/model/airframe';
import { DETAIL, LAYOUT, sectionAt } from '../src/spec/geometry';
import { si } from '../src/spec/f35b';

const r = DETAIL.radar;

/** Every vertex of an object in world space, instances included. */
function verts(o: THREE.Object3D): THREE.Vector3[] {
  o.updateWorldMatrix(true, true);
  const out: THREE.Vector3[] = [];
  const m4 = new THREE.Matrix4();
  o.traverse((m) => {
    if (!(m instanceof THREE.Mesh)) return;
    const p = m.geometry.getAttribute('position');
    const n = m instanceof THREE.InstancedMesh ? m.count : 1;
    for (let k = 0; k < n; k++) {
      if (m instanceof THREE.InstancedMesh) m.getMatrixAt(k, m4); else m4.identity();
      m4.premultiply(m.matrixWorld);
      for (let i = 0; i < p.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(p, i).applyMatrix4(m4));
    }
  });
  return out;
}

/** Whether a point lies inside the fuselage, by `margin` metres. */
function insideBody(v: THREE.Vector3, margin: number): boolean {
  const s = -v.x, sec = sectionAt(s);
  return Math.abs(v.z) < bodyHalfWidth(s, v.y, sec) - margin;
}

describe('radar', () => {
  const air = buildAirframe();
  const radar = air.root.getObjectByName('radar')!;

  it('has one tile per published transmit/receive module', () => {
    const tiles = radar.getObjectByName('radarModules') as THREE.InstancedMesh;
    expect(tiles).toBeInstanceOf(THREE.InstancedMesh);
    expect(tiles.count).toBe(si('radarModules'));
  });

  it('sits inside the radome, ahead of the cockpit and the targeting window', () => {
    const vs = verts(radar);
    for (const v of vs) expect(insideBody(v, 0.01)).toBe(true);
    const maxS = Math.max(...vs.map((v) => -v.x));
    expect(maxS).toBeLessThan(LAYOUT.canopy.s0);
    expect(-Math.max(...vs.map((v) => v.x))).toBeGreaterThan(0.6);
  });

  it('faces forward, tilted back', () => {
    const face = radar.getObjectByName('radarFace')!;
    const n = new THREE.Vector3(1, 0, 0).applyQuaternion(face.getWorldQuaternion(new THREE.Quaternion()));
    expect(n.x).toBeGreaterThan(0.9);
    expect(Math.asin(n.y)).toBeCloseTo(r.tilt, 3);
  });
});

describe('DAS windows', () => {
  const air = buildAirframe();
  const ws = DETAIL.das.windows.map((w) => ({ w, o: air.root.getObjectByName(w.name)! }));

  it('six of them, as published', () => {
    expect(ws).toHaveLength(6);
    for (const { o } of ws) expect(o).toBeTruthy();
  });

  it('lie on the skin', () => {
    for (const { w, o } of ws) {
      const c = o.getWorldPosition(new THREE.Vector3()), s = -c.x;
      const gap = w.on === 'top' ? c.y - bodyTop(s, c.z)
        : w.on === 'bottom' ? bodyBottom(s, c.z) - c.y
          : Math.abs(c.z) - bodyHalfWidth(s, c.y);
      expect(gap, w.name).toBeGreaterThan(-0.002);
      expect(gap, w.name).toBeLessThan(0.012);
    }
  });

  it('look up, down, to both sides, forward and aft between them', () => {
    const ns = ws.map(({ o }) => new THREE.Vector3(0, 0, 1).applyQuaternion(o.getWorldQuaternion(new THREE.Quaternion())));
    for (const [axis, sign] of [['y', 1], ['y', -1], ['z', 1], ['z', -1]] as const) {
      expect(ns.some((n) => sign * n[axis] > 0.5), `${axis}${sign}`).toBe(true);
    }
    expect(ns.some((n) => n.x > 0.15)).toBe(true);
    expect(ns.some((n) => n.x < -0.05)).toBe(true);
  });

  it('stay clear of the canopy, the lift-fan door and the bays', () => {
    for (const { w } of ws) {
      if (w.on === 'top') {
        const onCanopy = w.s > LAYOUT.canopy.s0 && w.s < LAYOUT.canopy.s1 && Math.abs(w.z) < DETAIL.canopy.halfWidth;
        const onDoor = w.s > DETAIL.liftDoor.s0 && w.s < DETAIL.liftDoor.s1 && Math.abs(w.z) < DETAIL.liftDoor.halfWidth + DETAIL.das.r;
        expect(onCanopy || onDoor, w.name).toBe(false);
      }
      if (w.on === 'bottom') {
        const b = DETAIL.bay;
        expect(w.s > b.s0 - DETAIL.das.r && w.s < b.s1 + DETAIL.das.r && Math.abs(w.z) > b.z0 - DETAIL.das.r, w.name).toBe(false);
      }
    }
  });
});
