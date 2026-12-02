// How the part tree comes apart. Every part has a rest box (the union of its leaves). When a part
// is broken open, each child moves by a fixed vector set by the parent's spread; offsets add up
// down the tree, so opening a bolt inside an opened joint inside an opened stage moves the nut by
// the sum of all three.

import * as THREE from 'three';
import { walkParts, type Part } from './tree';
import { childOffsets } from '../view/explode';

/** Union of the leaf boxes of each part, at rest. */
export function restBoxes(root: Part, geos: Map<string, THREE.BufferGeometry>): Map<Part, THREE.Box3> {
  const out = new Map<Part, THREE.Box3>();
  const visit = (p: Part): THREE.Box3 => {
    const b = new THREE.Box3();
    if (p.leaf) {
      const g = geos.get(p.leaf.geo)!;
      if (!g.boundingBox) g.computeBoundingBox();
      b.copy(g.boundingBox!).applyMatrix4(p.leaf.m);
    }
    for (const c of p.children) b.union(visit(c));
    out.set(p, b);
    return b;
  };
  visit(root);
  return out;
}

/** The move of each child when its parent is fully open, before the global scale. */
export function spreads(root: Part, boxes: Map<Part, THREE.Box3>): Map<Part, THREE.Vector3> {
  const out = new Map<Part, THREE.Vector3>();
  const ctr = (p: Part) => boxes.get(p)!.getCenter(new THREE.Vector3());
  for (const p of walkParts(root)) {
    if (!p.children.length) continue;
    const pc = ctr(p), size = boxes.get(p)!.getSize(new THREE.Vector3());
    const R = Math.max(size.y, size.z) / 2;
    // A stack lays its children out front to back with a clear gap between each, centred where
    // the group was; children that leave the stack sideways keep their place along the axis.
    const stack = new Map<Part, number>();
    if (p.spread === 'stack') {
      const row = p.children.filter((c) => !c.out).sort((a, b) => ctr(a).x - ctr(b).x);
      const w = row.map((c) => boxes.get(c)!.max.x - boxes.get(c)!.min.x), gap = Math.max(0.004, 0.35 * Math.max(...w));
      let x = 0;
      const at = row.map((_, i) => { const a = x; x += w[i] + gap; return a; });
      const shift = (pc.x - (x - gap) / 2) ;
      row.forEach((c, i) => stack.set(c, at[i] + shift - boxes.get(c)!.min.x));
    }
    // A burst pushes each child straight out from the parent's centre, as the aircraft's own
    // take-apart view does; children on the centre stack along the parent's thinnest axis.
    const burst = p.spread === 'burst' ? childOffsets(boxes.get(p)!, p.children.map((c) => boxes.get(c)!)) : [];
    p.children.forEach((c, i) => {
      const cc = ctr(c), v = new THREE.Vector3(), dx = cc.x - pc.x;
      if (p.spread === 'stack') v.set(stack.get(c) ?? 0, 0, 0);
      else if (p.spread === 'burst') v.copy(burst[i]);
      // A bolt runs right through its nut, so the first child (the bolt) backs out and the rest slide off.
      else if (p.spread === 'pull') v.set((i === 0 ? -1 : 1) * size.x * 1.2, 0, 0);
      else {
        const rr = Math.hypot(cc.y, cc.z);
        // Parts round the ring move out along their own radius; parts on the axis slide along it.
        if (rr > 0.15 * R) v.set(0, cc.y / rr, cc.z / rr).multiplyScalar(0.55 * R);
        else v.set(dx * 2.5, 0, 0);
      }
      // Parts that leave sideways go by a multiple of the parent's diameter, so a long engine does
      // not throw its cases off the screen.
      if (c.out) v.add(new THREE.Vector3(...c.out).multiplyScalar(0.8 * 2 * R));
      out.set(c, v);
    });
  }
  return out;
}

/**
 * The offset of every part for the given open amounts (0 shut, 1 fully open), scaled by `scale`.
 * A part's offset is its own move times its parent's open amount, plus its parent's offset.
 */
export function offsets(root: Part, moves: Map<Part, THREE.Vector3>, open: (p: Part) => number, scale = 1): Map<Part, THREE.Vector3> {
  const out = new Map<Part, THREE.Vector3>();
  const visit = (p: Part, acc: THREE.Vector3) => {
    out.set(p, acc);
    const a = open(p) * scale;
    for (const c of p.children) visit(c, a > 0 ? acc.clone().addScaledVector(moves.get(c)!, a) : acc);
  };
  visit(root, new THREE.Vector3());
  return out;
}
