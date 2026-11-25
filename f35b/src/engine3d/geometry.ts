// Mesh builders for the engine explorer. The engine axis is +x; y is up. Every size comes in from
// the spec as an argument: nothing here knows a dimension of its own.

import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { sectionOutline, type SectionShape } from '../spec/design/airfoil';

export type XR = [number, number];

/** Signed area of a polygon in the (x, r) plane; positive when counter-clockwise. */
const signedArea = (p: XR[]) => p.reduce((a, [x0, y0], i) => { const [x1, y1] = p[(i + 1) % p.length]; return a + x0 * y1 - x1 * y0; }, 0) / 2;

/**
 * Turns a closed (x, r) outline about the x axis. Each edge of the outline gets its own ring of
 * vertices, so machined corners stay crisp.
 */
export function revolve(outline: XR[], seg = 128): THREE.BufferGeometry {
  const p = signedArea(outline) < 0 ? [...outline].reverse() : outline;
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (let e = 0; e < p.length; e++) {
    const [x0, r0] = p[e], [x1, r1] = p[(e + 1) % p.length];
    const len = Math.hypot(x1 - x0, r1 - r0);
    if (len < 1e-9) continue;
    // Outward normal of a counter-clockwise outline.
    const nx = (r1 - r0) / len, nr = -(x1 - x0) / len;
    const base = pos.length / 3;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      pos.push(x0, r0 * c, r0 * s, x1, r1 * c, r1 * s);
      nor.push(nx, nr * c, nr * s, nx, nr * c, nr * s);
    }
    for (let i = 0; i < seg; i++) {
      const pa = base + 2 * i, qa = pa + 1, pb = pa + 2, qb = pa + 3;
      idx.push(pa, qa, qb, pa, qb, pb);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** A rectangle in (x, r), ready for revolve. */
export const rect = (x0: number, x1: number, r0: number, r1: number): XR[] => [[x0, r0], [x1, r0], [x1, r1], [x0, r1]];

/** Merges geometries with position and normal only, so builders of any kind can be combined. */
export function merge(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const clean = gs.map((g) => {
    const n = g.index ? g.toNonIndexed() : g.clone();
    for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
    if (!n.attributes.normal) n.computeVertexNormals();
    return n;
  });
  return mergeGeometries(clean)!;
}

/** Interpolates a section's shape across the span through the hub, mid and tip sections. */
function sectionAt(secs: { s: number; shape: SectionShape }[], s: number): SectionShape {
  const L = (k: number) => secs.reduce((p, q, j) => (j === k ? p : (p * (s - q.s)) / (secs[k].s - q.s)), 1);
  const w = secs.map((_, k) => L(k));
  const mix = (f: (x: SectionShape) => number) => secs.reduce((a, q, k) => a + w[k] * f(q.shape), 0);
  return { chord: mix((x) => x.chord), camber: mix((x) => x.camber), stagger: mix((x) => x.stagger), tc: mix((x) => x.tc) };
}

/**
 * A blade or vane lofted through its sections, at angle zero about the axis. Every point is put at
 * its span fraction between the hub and the tip radius at its own axial station, so the root
 * follows a sloping hub line. `xc` is the stacking line.
 */
export function blade(secs: { s: number; shape: SectionShape }[], xc: number, hub: (x: number) => number, tip: (x: number) => number, stations = 11, n = 20): THREE.BufferGeometry {
  const rings: THREE.Vector3[][] = [];
  for (let k = 0; k < stations; k++) {
    const s = k / (stations - 1);
    rings.push(sectionOutline(sectionAt(secs, s), n).map(([a, t]) => {
      const x = xc + a, r = hub(x) + s * (tip(x) - hub(x)), th = t / r;
      return new THREE.Vector3(x, r * Math.cos(th), r * Math.sin(th));
    }));
  }
  const m = rings[0].length, pos: number[] = [], idx: number[] = [];
  for (const ring of rings) for (const v of ring) pos.push(v.x, v.y, v.z);
  for (let k = 0; k < stations - 1; k++) for (let i = 0; i < m; i++) {
    const a = k * m + i, b = k * m + ((i + 1) % m), c = a + m, d = b + m;
    idx.push(a, c, b, b, c, d);
  }
  // Caps at root and tip, fanned from each ring's centre.
  for (const [k, flip] of [[0, true], [stations - 1, false]] as const) {
    const ctr = rings[k].reduce((acc, v) => acc.add(v), new THREE.Vector3()).divideScalar(m);
    const ci = pos.length / 3;
    pos.push(ctr.x, ctr.y, ctr.z);
    for (let i = 0; i < m; i++) {
      const a = k * m + i, b = k * m + ((i + 1) % m);
      if (flip) idx.push(ci, a, b); else idx.push(ci, b, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // Make sure the faces point out: the outline winds either way depending on camber sign.
  const probe = g.attributes.normal, p0 = new THREE.Vector3().fromBufferAttribute(g.attributes.position, Math.floor(m / 4));
  const ctr0 = rings[0].reduce((acc, v) => acc.add(v), new THREE.Vector3()).divideScalar(m);
  if (new THREE.Vector3().fromBufferAttribute(probe, Math.floor(m / 4)).dot(p0.sub(ctr0)) < 0) {
    const ix = g.index!.array as Uint32Array | Uint16Array;
    for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
    g.computeVertexNormals();
  }
  return g;
}

/** A hexagon prism along +x from 0 to h, s across flats, with a chamfer; optional bore of diameter d. */
export function hex(s: number, h: number, bore = 0): THREE.BufferGeometry {
  const R = s / Math.sqrt(3), shape = new THREE.Shape();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    if (i === 0) shape.moveTo(R * Math.cos(a), R * Math.sin(a)); else shape.lineTo(R * Math.cos(a), R * Math.sin(a));
  }
  shape.closePath();
  if (bore > 0) { const hole = new THREE.Path(); hole.absarc(0, 0, bore / 2, 0, Math.PI * 2, true); shape.holes.push(hole); }
  const bev = Math.min(s, h) * 0.08;
  const g = new THREE.ExtrudeGeometry(shape, { depth: h - 2 * bev, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 1, curveSegments: 16 });
  g.translate(0, 0, bev);
  g.rotateY(Math.PI / 2);
  return g;
}

/** A cylinder along +x from x0 to x1. */
export function rod(radius: number, x0: number, x1: number, seg = 20): THREE.BufferGeometry {
  return revolve([[x0, 0], [x1, 0], [x1, radius], [x0, radius]], seg);
}

/** A hex bolt along +x: head from −k to 0, shank from 0 to L, with a chamfered tip. */
export function bolt(d: number, s: number, k: number, L: number, pitch: number): THREE.BufferGeometry {
  const c = Math.min(pitch, d * 0.15);
  const shank = revolve([[0, 0], [L - c, 0], [L, 0], [L, d / 2 - c], [L - c, d / 2], [0, d / 2]], 24);
  const head = hex(s, k);
  head.translate(-k, 0, 0);
  return merge([shank, head]);
}

/** A thin wall along a path in (x, r), grown outward by t, ready for revolve. */
export function wall(x: number[], r: number[], t: number): XR[] {
  const a: XR[] = x.map((xi, i) => [xi, r[i]]);
  return [...a, ...[...a].reverse().map(([xi, ri]) => [xi, ri + t] as XR)];
}

/**
 * A flat flap on a cone, from (x0, r0) to (x1, r1), spanning the angle dth about +y at angle zero,
 * t thick outward. Flat-shaded, like a stiffened sheet.
 */
export function plate(x0: number, r0: number, x1: number, r1: number, dth: number, t: number): THREE.BufferGeometry {
  const P = (x: number, r: number, s: number) => new THREE.Vector3(x, r * Math.cos(s * dth / 2), r * Math.sin(s * dth / 2));
  // Corners: inner face a-b-c-d, outer face e-f-g-h.
  const v = [P(x0, r0, -1), P(x1, r1, -1), P(x1, r1, 1), P(x0, r0, 1), P(x0, r0 + t, -1), P(x1, r1 + t, -1), P(x1, r1 + t, 1), P(x0, r0 + t, 1)];
  const quads = [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]];
  const pos: number[] = [];
  for (const [a, b, c, d] of quads) for (const i of [a, b, c, a, c, d]) pos.push(v[i].x, v[i].y, v[i].z);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** A box from r0 to r1 on +y at axial station x: w long along the axis and t wide round it. */
export function radialBar(x: number, r0: number, r1: number, w: number, t: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, r1 - r0, t);
  g.translate(x, (r0 + r1) / 2, 0);
  return g;
}

/** A round bar from r0 to r1 on +y at axial station x. */
export function radialRod(x: number, r0: number, r1: number, d: number, seg = 16): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(d / 2, d / 2, r1 - r0, seg);
  g.translate(x, (r0 + r1) / 2, 0);
  return g;
}

/** A ring of round section about the axis at station x. */
export function torus(x: number, r: number, d: number): THREE.BufferGeometry {
  const g = new THREE.TorusGeometry(r, d / 2, 12, 128);
  g.rotateY(Math.PI / 2);
  g.translate(x, 0, 0);
  return g;
}
