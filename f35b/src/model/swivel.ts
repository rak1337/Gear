// Kinematics of the three-bearing swivel module (3BSM). Three duct segments are joined by three
// bearings: the front one square to the engine axis, the other two cut obliquely, tilted opposite
// ways. Turning the middle and rear segments the same amount relative to each other bends the duct;
// the front bearing turns to keep the bend in the pitch plane. With both oblique cuts at a quarter of
// the maximum deflection, half a turn gives the full 95°.
//
// The bearing layout is public (Rolls-Royce, Ingenia); the exact cut angles are not, so OBLIQUE is
// the value that makes the published 95° come out.

import * as THREE from 'three';
import { si } from '../spec/f35b';

export const OBLIQUE = si('swivel') / 4;

/** Model axes: x forward, y up, z starboard. The duct points aft. */
export const AFT = new THREE.Vector3(-1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);
/** Normals of the two oblique bearings, at rest. */
export const N2 = AFT.clone().applyAxisAngle(Z, OBLIQUE);
export const N3 = AFT.clone().applyAxisAngle(Z, -OBLIQUE);

export interface SwivelAngles {
  /** Front bearing, about the engine axis. */
  front: number;
  /** Middle and rear bearings, each relative to the segment ahead of it. */
  mid: number;
  rear: number;
}

const q = (axis: THREE.Vector3, a: number) => new THREE.Quaternion().setFromAxisAngle(axis, a);

export function swivelQuaternions(a: SwivelAngles) {
  return { front: q(AFT, a.front), mid: q(N2, a.mid), rear: q(N3, a.rear) };
}

export function swivelDirection(a: SwivelAngles): THREE.Vector3 {
  const r = swivelQuaternions(a);
  return AFT.clone().applyQuaternion(r.front.clone().multiply(r.mid).multiply(r.rear));
}

const pitch = (d: THREE.Vector3) => Math.atan2(-d.y, -d.x);

/** Front-bearing angle that keeps the nozzle out of yaw for a given middle-bearing turn. */
function frontFor(th: number): number {
  if (th <= 0) return 0;
  // z of the result as a function of the front angle is a sinusoid; search the branch that
  // deflects downward, near pi minus a little, then refine by bisection.
  const zf = (p: number) => swivelDirection({ front: p, mid: th, rear: th }).z;
  const yf = (p: number) => swivelDirection({ front: p, mid: th, rear: th }).y;
  let best = 0, bz = Infinity;
  for (let i = 0; i <= 720; i++) {
    const p = (i / 720) * 2 * Math.PI - Math.PI;
    const z = Math.abs(zf(p));
    if (yf(p) <= 1e-12 && z < bz) { bz = z; best = p; }
  }
  let lo = best - (2 * Math.PI) / 720, hi = best + (2 * Math.PI) / 720;
  if (Math.sign(zf(lo)) === Math.sign(zf(hi))) return best;
  for (let k = 0; k < 50; k++) {
    const m = (lo + hi) / 2;
    if (Math.sign(zf(m)) === Math.sign(zf(lo))) lo = m; else hi = m;
  }
  return (lo + hi) / 2;
}

// Tabulate once; deflection rises monotonically from 0 to 95° as the middle bearing turns half a
// turn. The front angle follows a continuous branch from pi (stowed) to 0 (fully down): turning a
// straight duct about its own axis changes nothing, so the stowed pose is the same either way.
const N = 720;
const TABLE: { defl: number; mid: number; front: number }[] = [];
for (let k = 0; k <= N; k++) {
  const mid = (k / N) * Math.PI;
  const front = k === 0 ? Math.PI : frontFor(mid);
  TABLE.push({ mid, front, defl: k === 0 ? 0 : pitch(swivelDirection({ front, mid, rear: mid })) });
}
export const MAX_DEFLECTION = TABLE[N].defl;

/** Bearing angles for a nozzle deflection in radians, 0 (aft) to 95° (down). */
export function swivelAngles(defl: number): SwivelAngles {
  const d = Math.max(0, Math.min(MAX_DEFLECTION, defl));
  let lo = 0, hi = N;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (TABLE[m].defl < d) lo = m; else hi = m; }
  const a = TABLE[lo], b = TABLE[hi];
  const u = (d - a.defl) / (b.defl - a.defl || 1);
  const mid = a.mid + (b.mid - a.mid) * u;
  return { front: a.front + (b.front - a.front) * u, mid, rear: mid };
}
