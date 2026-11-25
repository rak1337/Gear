// Internal weapons bays: a white cavity either side of the keel, an inboard door hinged at the keel
// and an outboard door hinged at the outer edge, and the published F-35B stealth load of one AIM-120
// (inboard station) and one GBU-32 JDAM (outboard station) per bay. Store lengths, diameters and fin
// spans are the published ones; their shapes are simplified. The bay outline is fitted (DETAIL.bay).

import * as THREE from 'three';
import { DETAIL, bayDoorSplit } from '../spec/geometry';
import { STORES } from '../spec/f35b';
import { bodyBottom } from './airframe';
import { loft } from './mesh';
import type { AirframeMaterials } from './materials';

const V = (s: number, y: number, z: number) => new THREE.Vector3(-s, y, z);
const b = DETAIL.bay;

/** Whether (s, |z|) lies inside a bay outline shrunk by `inset`. */
export function insideBay(s: number, z: number, inset = 0): boolean {
  const az = Math.abs(z);
  return s > b.s0 + inset && s < b.s1 - inset && az > b.z0 + inset && az < b.z1 - inset;
}

/** The bay outline on one side as (s, z) pairs, walked around the rectangle. */
function outline(side: number, n = 24): [number, number][] {
  const pts: [number, number][] = [];
  const edge = (s0: number, z0: number, s1: number, z1: number) => {
    for (let i = 0; i < n; i++) pts.push([s0 + ((s1 - s0) * i) / n, side * (z0 + ((z1 - z0) * i) / n)]);
  };
  edge(b.s0, b.z0, b.s1, b.z0);
  edge(b.s1, b.z0, b.s1, b.z1);
  edge(b.s1, b.z1, b.s0, b.z1);
  edge(b.s0, b.z1, b.s0, b.z0);
  return pts;
}

/** A belly panel between |z| = za and zb, following the skin, as a grid. */
function bellyPanel(side: number, za: number, zb: number, drop: number): THREE.BufferGeometry {
  const rows: THREE.Vector3[][] = [];
  for (let i = 0; i <= 16; i++) {
    const s = b.s0 + ((b.s1 - b.s0) * i) / 16;
    rows.push(Array.from({ length: 9 }, (_, j) => {
      const z = side * (za + ((zb - za) * j) / 8);
      return V(s, bodyBottom(s, z) - drop, z);
    }));
  }
  return loft(rows, false);
}

/** Lathe about the x axis: profile as (distance aft of the nose, radius). Nose at x = 0, tail at -L. */
function body(profile: [number, number][], m: THREE.Material): THREE.Mesh {
  const g = new THREE.LatheGeometry(profile.map(([a, r]) => new THREE.Vector2(Math.max(r, 1e-4), a)), 28);
  g.rotateZ(Math.PI / 2); // lathe axis +y becomes -x: nose at the origin, tail aft
  return new THREE.Mesh(g, m);
}

/** Four fins in an X, root chord c at distance a aft of the nose, reaching `span` tip to tip. */
function finsX(a: number, c: number, tip: number, rootR: number, span: number, m: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  const h = span / 2 - rootR;
  shape.moveTo(0, 0);
  shape.lineTo(-c, 0);
  shape.lineTo(-c, h);
  shape.lineTo(-c + tip, h);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.006, bevelEnabled: false }).translate(0, rootR, -0.003);
  for (let k = 0; k < 4; k++) {
    const f = new THREE.Mesh(geo, m);
    f.name = 'finBlade';
    f.position.x = -a;
    f.rotation.x = Math.PI / 4 + (k * Math.PI) / 2;
    g.add(f);
  }
  return g;
}

/** AIM-120: long ogive radome, constant body, small mid-body wings, X tail fins at the very end. */
function aim120(m: AirframeMaterials): THREE.Group {
  const { length: L, dia, finSpan } = STORES.aim120, r = dia / 2;
  const g = new THREE.Group();
  const prof: [number, number][] = [[0, 0]];
  for (let i = 1; i <= 10; i++) { const u = i / 10; prof.push([u * 0.42, r * Math.sqrt(1 - (1 - u) ** 2)]); }
  prof.push([L, r], [L, 0]);
  g.add(Object.assign(body(prof, m.missile), { name: 'storeBody' }));
  g.add(Object.assign(finsX(L * 0.42, 0.34, 0.06, r, finSpan * 0.8, m.missile), { name: 'midWings' }));
  g.add(Object.assign(finsX(L - 0.2, 0.2, 0.05, r, finSpan, m.missile), { name: 'tailFins' }));
  return g;
}

/** GBU-32: Mk 83 / BLU-110 body (long ogive), JDAM strakes mid-body, JDAM tail kit with X fins. */
function gbu32(m: AirframeMaterials): THREE.Group {
  const { length: L, dia, finSpan } = STORES.gbu32, r = dia / 2;
  const g = new THREE.Group();
  const nose = 0.9, tail = 0.95, kit = L - 0.62;
  const prof: [number, number][] = [[0, 0.03]];
  for (let i = 1; i <= 12; i++) { const u = i / 12; prof.push([u * nose, 0.03 + (r - 0.03) * Math.sqrt(1 - (1 - u) ** 2)]); }
  prof.push([L - tail, r], [kit, r * 0.86], [L, r * 0.62], [L, 0]);
  g.add(Object.assign(body(prof, m.bomb), { name: 'storeBody' }));
  // Yellow band behind the nose: live high explosive.
  const band = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.004, r * 1.004, 0.06, 28, 1, true).rotateZ(Math.PI / 2), m.handle);
  band.position.x = -(nose + 0.08);
  band.name = 'fuzeBand';
  g.add(band);
  g.add(Object.assign(finsX(L * 0.45, 0.5, 0.45, r, r * 2 + 0.07, m.gear), { name: 'strakes' }));
  g.add(Object.assign(finsX(L - 0.34, 0.3, 0.12, r * 0.65, finSpan, m.gear), { name: 'tailKit' }));
  return g;
}

/** Lowest centre height for a store at (s, z) so every vertex clears the closed doors by `gap`. */
function restHeight(store: THREE.Object3D, gap: number): number {
  store.updateMatrixWorld(true);
  let y = -Infinity;
  const v = new THREE.Vector3();
  store.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const p = o.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld);
      y = Math.max(y, bodyBottom(-v.x, v.z) + gap - v.y);
    }
  });
  return y;
}

const topOf = (o: THREE.Object3D) => new THREE.Box3().setFromObject(o, true).max.y;

export interface Bays { group: THREE.Group; set(t: number): void }

export function buildBays(m: AirframeMaterials): Bays {
  const group = new THREE.Group();
  group.name = 'bays';
  const doors: { g: THREE.Group; angle: number }[] = [];
  const st = DETAIL.stores;
  for (const [name, side] of [['stbd', 1], ['port', -1]] as const) {
    // Cavity: walls straight up from the cut edge to the ceiling, and the ceiling.
    const rim = outline(side).map(([s, z]) => V(s, bodyBottom(s, z) + 0.004, z));
    const top = outline(side).map(([s, z]) => V(s, b.ceiling, z));
    const mid = top.map(() => V((b.s0 + b.s1) / 2, b.ceiling, side * (b.z0 + b.z1) / 2));
    const cavity = new THREE.Mesh(loft([rim, top, mid], true), m.bay);
    cavity.name = `bay-${name}`;
    group.add(cavity);

    // Doors: painted skin outside, bay white inside, each hinged on its own edge.
    const zm = bayDoorSplit();
    for (const [which, za, zb, hingeZ, dir] of [['in', b.z0, zm, b.z0, 1], ['out', zm, b.z1, b.z1, -1]] as const) {
      const sh = (b.s0 + b.s1) / 2;
      const hinge = V(sh, bodyBottom(sh, side * hingeZ), side * hingeZ);
      const g = new THREE.Group();
      g.name = `bayDoor-${name}-${which}`;
      g.position.copy(hinge);
      const gap = 0.006;
      const skin = new THREE.Mesh(bellyPanel(side, za + gap, zb - gap, 0.002).translate(-hinge.x, -hinge.y, -hinge.z), m.paint);
      const inner = new THREE.Mesh(bellyPanel(side, za + gap, zb - gap, -0.02).translate(-hinge.x, -hinge.y, -hinge.z), m.bay);
      skin.name = 'doorSkin';
      inner.name = 'doorLining';
      g.add(skin, inner);
      group.add(g);
      doors.push({ g, angle: side * dir * b.open });
    }

    // Stores: AIM-120 high on the inboard station, GBU-32 low on the outboard one.
    const a = aim120(m);
    a.name = `aim120-${name}`;
    const sA = (b.s0 + b.s1 - STORES.aim120.length) / 2; // nose station, centred in the bay
    a.position.set(-sA, 0, side * st.aim120z);
    a.position.y = b.ceiling - st.gap - topOf(a);
    const bomb = gbu32(m);
    bomb.name = `gbu32-${name}`;
    // Seated against the aft wall, where the belly is deepest.
    const sNose = b.s1 - st.gap - STORES.gbu32.length;
    bomb.position.set(-sNose, 0, side * st.gbu32z);
    bomb.position.y = restHeight(bomb, st.gap);
    group.add(a, bomb);
  }
  const bays: Bays = {
    group,
    set(t) {
      const k = Math.max(0, Math.min(1, t));
      for (const d of doors) d.g.rotation.x = d.angle * k;
    },
  };
  bays.set(0);
  return bays;
}
