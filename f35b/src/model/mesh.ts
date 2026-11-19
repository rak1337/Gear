// Geometry helpers: lofting rings into a skin, mirroring to port, and lifting surfaces built from
// a planform and a thickness ratio.

import * as THREE from 'three';

/**
 * Skin through a list of rings (each the same number of points). Rings run along the length; points
 * run around. `closed` joins the last point of each ring back to the first.
 */
export function loft(rings: THREE.Vector3[][], closed = true): THREE.BufferGeometry {
  const m = rings.length, n = rings[0].length;
  const cols = closed ? n + 1 : n;
  const pos = new Float32Array(m * cols * 3);
  const uv = new Float32Array(m * cols * 2);
  // u runs along the length in metres, so texture detail stays the same size everywhere.
  let along = 0;
  for (let i = 0; i < m; i++) {
    if (i > 0) along += rings[i][0].distanceTo(rings[i - 1][0]);
    let around = 0;
    for (let j = 0; j < cols; j++) {
      const p = rings[i][j % n];
      if (j > 0) around += p.distanceTo(rings[i][(j - 1) % n]);
      const k = i * cols + j;
      pos.set([p.x, p.y, p.z], k * 3);
      uv.set([along, around], k * 2);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < m - 1; i++)
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j, b = a + 1, c = a + cols, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Flip the winding of a geometry in place, for when a loft ran the other way round. */
export function flipWinding(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const ix = g.getIndex()!;
  for (let i = 0; i < ix.count; i += 3) {
    const b = ix.getX(i + 1);
    ix.setX(i + 1, ix.getX(i + 2));
    ix.setX(i + 2, b);
  }
  g.computeVertexNormals();
  return g;
}

/** A port-side copy of a starboard geometry: z negated, winding reversed so faces still point out. */
export function mirrorZ(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const m = g.clone();
  m.scale(1, 1, -1);
  return flipWinding(m);
}

export interface SurfaceSpec {
  /** Root leading edge, model coordinates. */
  root: THREE.Vector3;
  rootChord: number;
  /** Tip leading edge. */
  tip: THREE.Vector3;
  tipChord: number;
  /** Thickness to chord at root and tip. */
  tcRoot: number;
  tcTip: number;
  /** Which way is "up" for the thickness: the surface normal at rest. */
  normal: THREE.Vector3;
  chordSteps?: number;
  spanSteps?: number;
}

/**
 * A thin lifting surface: a symmetric section with its maximum thickness near 43% chord and a
 * sharp-ish leading edge, as on supersonic fighters (the F-35's real sections are not public).
 * Chord runs aft (-x). Returns a closed solid: upper and lower skins plus root and tip caps.
 */
export function liftingSurface(sp: SurfaceSpec): THREE.BufferGeometry {
  const nc = sp.chordSteps ?? 28, ns = sp.spanSteps ?? 12;
  // Half-thickness per unit thickness ratio: x^0.75 (1 - x), scaled so the maximum (at 43 % chord)
  // is one half. The 0.75 power gives a finer leading edge than a round-nosed subsonic section, and
  // the section closes to a sharp trailing edge while keeping thickness all the way back.
  const peak = (0.75 / 1.75) ** 0.75 * (1 / 1.75);
  const thick = (x: number) => (0.5 * x ** 0.75 * (1 - x)) / peak;
  // Cosine spacing packs points at the leading and trailing edges.
  const xs = Array.from({ length: nc + 1 }, (_, i) => 0.5 * (1 - Math.cos((Math.PI * i) / nc)));
  const ring = (u: number, sign: number) => {
    const le = sp.root.clone().lerp(sp.tip, u);
    const c = sp.rootChord + (sp.tipChord - sp.rootChord) * u;
    const tc = sp.tcRoot + (sp.tcTip - sp.tcRoot) * u;
    return xs.map((x) => le.clone().add(new THREE.Vector3(-x * c, 0, 0)).addScaledVector(sp.normal, sign * thick(x) * tc * c));
  };
  const rows: THREE.Vector3[][] = [];
  for (let k = 0; k <= ns; k++) {
    const u = k / ns;
    // Upper skin trailing edge to leading edge, then lower leading edge to trailing edge: one ring.
    const up = ring(u, 1).reverse();
    const lo = ring(u, -1).slice(1);
    rows.push([...up, ...lo]);
  }
  const skin = loft(rows, false);
  // Caps: fan the root and tip rings.
  const caps = [rows[0], rows[rows.length - 1]].map((r, i) => {
    const pts = r;
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const idx: number[] = [];
    const half = (pts.length - 1) / 2;
    for (let j = 0; j < half; j++) {
      const a = j, b = j + 1, c = pts.length - 1 - j, d = pts.length - 2 - j;
      if (i === 0) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c);
    }
    g.setIndex(idx);
    g.computeVertexNormals();
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pts.length * 2), 2));
    return g;
  });
  return mergeGeometries([skin, ...caps]);
}

/** Merge non-indexed or indexed geometries that share position, normal and uv attributes. */
export function mergeGeometries(gs: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  let base = 0;
  for (const g of gs) {
    const p = g.getAttribute('position'), n = g.getAttribute('normal'), t = g.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      uv.push(t ? t.getX(i) : 0, t ? t.getY(i) : 0);
    }
    const ix = g.getIndex();
    if (ix) for (let i = 0; i < ix.count; i++) idx.push(ix.getX(i) + base);
    else for (let i = 0; i < p.count; i++) idx.push(i + base);
    base += p.count;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  out.setIndex(idx);
  return out;
}

/** A tube along -x from `s0` to `s1` with radius r(t), its ends cut by planes (point, normal). */
export function cutTube(opts: {
  r0: number; r1: number; len: number;
  frontNormal?: THREE.Vector3; backNormal?: THREE.Vector3;
  /** Extra length per angle at the back end, e.g. for serrations. */
  backExtra?: (phi: number) => number;
  around?: number; along?: number;
}): THREE.BufferGeometry {
  const na = opts.around ?? 64, nl = opts.along ?? 6;
  const fN = opts.frontNormal ?? new THREE.Vector3(-1, 0, 0);
  const bN = opts.backNormal ?? new THREE.Vector3(-1, 0, 0);
  const rows: THREE.Vector3[][] = [];
  for (let i = 0; i <= nl; i++) {
    const t = i / nl;
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < na; j++) {
      const phi = (j / na) * Math.PI * 2;
      const cy = Math.cos(phi), cz = Math.sin(phi);
      const r = opts.r0 + (opts.r1 - opts.r0) * t;
      // Plane through (0,0,0) with normal fN: x = -(n.y*y + n.z*z)/n.x; likewise at the back.
      const xf = -(fN.y * r * cy + fN.z * r * cz) / fN.x;
      const xb = -opts.len - (bN.y * r * cy + bN.z * r * cz) / bN.x - (opts.backExtra?.(phi) ?? 0);
      ring.push(new THREE.Vector3(xf + (xb - xf) * t, r * cy, r * cz));
    }
    rows.push(ring);
  }
  // Rings go anticlockwise seen from behind; flip so normals point out.
  return flipWinding(loft(rows, true));
}
