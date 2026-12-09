// Small, allocation-friendly math for the simulation. Kept separate from three.js so the physics
// can run (and be tested) without a renderer.
//
// Frames: world is ENU-style with Z up. Body is FLU: x forward, y left, z up.
// Quaternions are [w, x, y, z] and rotate body -> world.

export type Vec3 = [number, number, number];
export type Quat = [number, number, number, number];
/** Row-major 3x3 matrix. */
export type Mat3 = [number, number, number, number, number, number, number, number, number];

export const vec = {
  zero: (): Vec3 => [0, 0, 0],
  add: (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s],
  dot: (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a: Vec3, b: Vec3): Vec3 => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ],
  norm: (a: Vec3): number => Math.hypot(a[0], a[1], a[2]),
  normalize: (a: Vec3): Vec3 => {
    const n = Math.hypot(a[0], a[1], a[2]);
    return n > 1e-12 ? [a[0] / n, a[1] / n, a[2] / n] : [0, 0, 0];
  },
};

export const quat = {
  identity: (): Quat => [1, 0, 0, 0],
  mul: (a: Quat, b: Quat): Quat => [
    a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3],
    a[0] * b[1] + a[1] * b[0] + a[2] * b[3] - a[3] * b[2],
    a[0] * b[2] - a[1] * b[3] + a[2] * b[0] + a[3] * b[1],
    a[0] * b[3] + a[1] * b[2] - a[2] * b[1] + a[3] * b[0],
  ],
  conj: (q: Quat): Quat => [q[0], -q[1], -q[2], -q[3]],
  normalize: (q: Quat): Quat => {
    const n = Math.hypot(q[0], q[1], q[2], q[3]);
    return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
  },
  /** Rotate a body-frame vector into the world frame. */
  rotate: (q: Quat, v: Vec3): Vec3 => {
    const u: Vec3 = [q[1], q[2], q[3]];
    const t = vec.scale(vec.cross(u, v), 2);
    return vec.add(vec.add(v, vec.scale(t, q[0])), vec.cross(u, t));
  },
  fromAxisAngle: (axis: Vec3, angle: number): Quat => {
    const a = vec.normalize(axis);
    const s = Math.sin(angle / 2);
    return [Math.cos(angle / 2), a[0] * s, a[1] * s, a[2] * s];
  },
  /** Quaternion from the columns of a rotation matrix (body axes expressed in world). */
  fromAxes: (xb: Vec3, yb: Vec3, zb: Vec3): Quat => {
    const [m00, m10, m20] = xb;
    const [m01, m11, m21] = yb;
    const [m02, m12, m22] = zb;
    const tr = m00 + m11 + m22;
    let q: Quat;
    if (tr > 0) {
      const s = 0.5 / Math.sqrt(tr + 1);
      q = [0.25 / s, (m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s];
    } else if (m00 > m11 && m00 > m22) {
      const s = 2 * Math.sqrt(1 + m00 - m11 - m22);
      q = [(m21 - m12) / s, 0.25 * s, (m01 + m10) / s, (m02 + m20) / s];
    } else if (m11 > m22) {
      const s = 2 * Math.sqrt(1 + m11 - m00 - m22);
      q = [(m02 - m20) / s, (m01 + m10) / s, 0.25 * s, (m12 + m21) / s];
    } else {
      const s = 2 * Math.sqrt(1 + m22 - m00 - m11);
      q = [(m10 - m01) / s, (m02 + m20) / s, (m12 + m21) / s, 0.25 * s];
    }
    return quat.normalize(q);
  },
  /** Roll, pitch, yaw (ZYX convention), radians. */
  toEuler: (q: Quat): Vec3 => {
    const [w, x, y, z] = q;
    const roll = Math.atan2(2 * (w * x + y * z), 1 - 2 * (x * x + y * y));
    const pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (w * y - z * x))));
    const yaw = Math.atan2(2 * (w * z + x * y), 1 - 2 * (y * y + z * z));
    return [roll, pitch, yaw];
  },
  /** Angle between body z and world z: how far the craft is tilted. */
  tilt: (q: Quat): number => {
    const zb = quat.rotate(q, [0, 0, 1]);
    return Math.acos(Math.max(-1, Math.min(1, zb[2])));
  },
};

export const mat3 = {
  mulVec: (m: Mat3, v: Vec3): Vec3 => [
    m[0] * v[0] + m[1] * v[1] + m[2] * v[2],
    m[3] * v[0] + m[4] * v[1] + m[5] * v[2],
    m[6] * v[0] + m[7] * v[1] + m[8] * v[2],
  ],
  inverse: (m: Mat3): Mat3 => {
    const [a, b, c, d, e, f, g, h, i] = m;
    const A = e * i - f * h;
    const B = -(d * i - f * g);
    const C = d * h - e * g;
    const det = a * A + b * B + c * C;
    if (Math.abs(det) < 1e-15) throw new Error('singular matrix');
    const k = 1 / det;
    return [
      A * k, -(b * i - c * h) * k, (b * f - c * e) * k,
      B * k, (a * i - c * g) * k, -(a * f - c * d) * k,
      C * k, -(a * h - b * g) * k, (a * e - b * d) * k,
    ];
  },
};

/** Solve A x = b for a small dense square system (Gaussian elimination, partial pivoting). */
export function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, r) => [...row, b[r]]);
  for (let col = 0; col < n; col++) {
    let piv = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r][col]) > Math.abs(M[piv][col])) piv = r;
    if (Math.abs(M[piv][col]) < 1e-15) throw new Error('singular system');
    [M[col], M[piv]] = [M[piv], M[col]];
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r][col] / M[col][col];
      for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
    }
  }
  return M.map((row, r) => row[n] / row[r]);
}

/** Invert a small dense square matrix. */
export function invert(A: number[][]): number[][] {
  const n = A.length;
  const cols = Array.from({ length: n }, (_, j) => solve(A, A.map((_, i) => (i === j ? 1 : 0))));
  return Array.from({ length: n }, (_, i) => cols.map((col) => col[i]));
}

export const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/** Deterministic PRNG so any run can be replayed from its seed. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal sample from a uniform generator (Box-Muller). */
export function gauss(rand: () => number): number {
  const u = Math.max(rand(), 1e-12);
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rand());
}

/** One step of a first-order Gauss-Markov process with RMS sigma and time constant tau. */
export function markov(x: number, sigma: number, tau: number, dt: number, rand: () => number): number {
  const a = Math.exp(-dt / tau);
  return x * a + sigma * Math.sqrt(1 - a * a) * gauss(rand);
}
