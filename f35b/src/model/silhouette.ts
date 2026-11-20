// Silhouettes of a built model in the three orthographic views, so it can be checked against the
// drawings in src/spec/drawing.ts. Each view is cut exactly: every triangle is sliced by the plane
// at each sample, and the extremes of the cut segments are the outline at that sample.

import * as THREE from 'three';

export interface Outline {
  /** Sample positions (s for side and top, z for front). */
  at: number[];
  hi: number[];
  lo: number[];
}

type Tri = [THREE.Vector3, THREE.Vector3, THREE.Vector3];

/** World-space triangles of every visible mesh under root, skipping objects `skip` accepts. */
export function triangles(root: THREE.Object3D, skip: (o: THREE.Object3D) => boolean = () => false): Tri[] {
  root.updateMatrixWorld(true);
  const out: Tri[] = [];
  const walk = (o: THREE.Object3D) => {
    if (!o.visible || skip(o)) return;
    if (o instanceof THREE.Mesh) {
      const g = o.geometry as THREE.BufferGeometry;
      const p = g.getAttribute('position');
      const idx = g.getIndex();
      const n = idx ? idx.count : p.count;
      const v = (i: number) => new THREE.Vector3().fromBufferAttribute(p, idx ? idx.getX(i) : i).applyMatrix4(o.matrixWorld);
      for (let i = 0; i + 2 < n; i += 3) out.push([v(i), v(i + 1), v(i + 2)]);
    }
    o.children.forEach(walk);
  };
  walk(root);
  return out;
}

/**
 * Cut every triangle with planes axis = sample and collect the extremes of `measure` on the cuts.
 * `axis` and `measure` pick coordinates: 0 x, 1 y, 2 z. `abs` measures |coordinate|.
 */
export function outline(tris: Tri[], axis: 0 | 1 | 2, samples: number[], measure: 0 | 1 | 2, abs = false): Outline {
  const hi = samples.map(() => -Infinity), lo = samples.map(() => Infinity);
  const sorted = samples.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const vals = sorted.map((e) => e[0]);
  const first = (x: number) => { let a = 0, b = vals.length; while (a < b) { const m = (a + b) >> 1; if (vals[m] < x) a = m + 1; else b = m; } return a; };
  const take = (k: number, q: number) => { const m = abs ? Math.abs(q) : q; if (m > hi[k]) hi[k] = m; if (m < lo[k]) lo[k] = m; };
  for (const t of tris) {
    const a = t.map((v) => v.getComponent(axis));
    const min = Math.min(...a), max = Math.max(...a);
    for (let j = first(min); j < vals.length && vals[j] <= max; j++) {
      const v = vals[j], k = sorted[j][1];
      for (let e = 0; e < 3; e++) {
        const p = t[e], q = t[(e + 1) % 3], pa = a[e], qa = a[(e + 1) % 3];
        if (pa === v) take(k, p.getComponent(measure));
        if ((pa - v) * (qa - v) < 0) {
          const u = (v - pa) / (qa - pa);
          take(k, p.getComponent(measure) + (q.getComponent(measure) - p.getComponent(measure)) * u);
        }
      }
    }
  }
  return { at: samples, hi, lo };
}

/** Side view: highest and lowest point at each station s (x = -s). */
export const sideOutline = (tris: Tri[], s: number[]) => outline(tris, 0, s.map((v) => -v), 1);
/** Top view: widest point at each station s. */
export const topOutline = (tris: Tri[], s: number[]) => outline(tris, 0, s.map((v) => -v), 2, true);
/** Front view: highest and lowest point at each lateral offset z (starboard). */
export const frontOutline = (tris: Tri[], z: number[]) => outline(tris, 2, z, 1);
