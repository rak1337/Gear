// Fuel tanks, drawn as the volumes the fuel fills. The F-35B's tank layout is not published beyond
// wings and fuselage, so these are fitted (DETAIL.fuel): a saddle over the engine, four tanks
// beside it clear of the main gear bays, and one between the spars of each wing. Tests check that
// they sit inside the skin, clear of the engine and the bays, and together hold the published fuel.

import * as THREE from 'three';
import { si } from '../spec/f35b';
import { DETAIL, WING } from '../spec/geometry';
import { bodyTop } from './airframe';

/** A tank as a map from the unit square: (u, v) to station s and lateral z, with floor and roof heights. */
export interface TankShape {
  name: string;
  at(u: number, v: number): { s: number; z: number };
  floor(u: number, v: number): number;
  roof(u: number, v: number): number;
}

const N = 14;

/** The wing section at lateral offset z, matching the wing mesh: leading edge station, chord,
 *  chord-plane height and thickness ratio. */
export function wingSection(z: number) {
  const half = WING.span / 2;
  const chord = WING.rootChord + (WING.tipChord - WING.rootChord) * (z / half);
  const le = WING.apexS + z * Math.tan(si('leSweep'));
  const u = (z - WING.rootZ) / (half - WING.rootZ);
  const y = WING.yRoot + (WING.yTip - WING.yRoot) * u;
  const tc = WING.tcRoot + (WING.tcTip - WING.tcRoot) * u;
  return { le, chord, y, tc };
}

/** Half-thickness of the wing section per unit tc·chord at chord fraction x (as in liftingSurface). */
export function wingHalfThickness(x: number) {
  const peak = (0.75 / 1.75) ** 0.75 * (1 / 1.75);
  return (0.5 * x ** 0.75 * (1 - x)) / peak;
}

/** All tanks, starboard and port. */
export function tankShapes(): TankShape[] {
  const f = DETAIL.fuel;
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const out: TankShape[] = [];
  const sd = f.saddle;
  out.push({
    name: 'fuel-saddle',
    at: (u, v) => ({ s: lerp(sd.s0, sd.s1, u), z: lerp(-sd.hw, sd.hw, v) }),
    floor: () => sd.y0,
    roof(u, v) { const { s, z } = this.at(u, v); return Math.max(sd.y0, bodyTop(s, z) - f.skin); },
  });
  for (const side of [1, -1]) {
    f.side.segments.forEach(([s0, s1], i) => {
      out.push({
        name: `fuel-${i ? 'aft' : 'fwd'}-${side > 0 ? 'stbd' : 'port'}`,
        at: (u, v) => ({ s: lerp(s0, s1, u), z: side * lerp(f.side.z0, f.side.z1, v) }),
        floor: () => f.side.y0,
        roof(u, v) { const { s, z } = this.at(u, v); return Math.max(f.side.y0, bodyTop(s, z) - f.skin); },
      });
      const lo = f.sideLow;
      out.push({
        name: `fuel-${i ? 'aft' : 'fwd'}-low-${side > 0 ? 'stbd' : 'port'}`,
        at: (u, v) => ({ s: lerp(s0, s1, u), z: side * lerp(lo.z0, lo.z1, v) }),
        floor: () => lo.y0,
        roof: () => f.side.y0 - 0.02,
      });
    });
    const g = f.overGear;
    out.push({
      name: `fuel-gear-${side > 0 ? 'stbd' : 'port'}`,
      at: (u, v) => ({ s: lerp(g.s0, g.s1, u), z: side * lerp(f.side.z0, g.z1, v) }),
      floor: () => g.y0,
      roof(u, v) { const { s, z } = this.at(u, v); return Math.max(g.y0, bodyTop(s, z) - f.skin); },
    });
    const w = f.wing;
    const sect = (v: number) => wingSection(lerp(w.z0, w.z1, v));
    const x = (u: number) => lerp(w.c0, w.c1, u);
    // Half-depth: the thinner of the two spar depths, so the tank stays inside the skin at both.
    const hd = (v: number) => { const c = sect(v); return w.depth * Math.min(wingHalfThickness(w.c0), wingHalfThickness(w.c1)) * c.tc * c.chord; };
    // Incidence shear about mid-chord, as the wing mesh applies it.
    const inc = (u: number, v: number) => { const c = sect(v); return (c.chord / 2 - x(u) * c.chord) * Math.tan(WING.incidence); };
    out.push({
      name: `fuel-wing-${side > 0 ? 'stbd' : 'port'}`,
      at: (u, v) => { const c = sect(v); return { s: c.le + x(u) * c.chord, z: side * lerp(w.z0, w.z1, v) }; },
      floor: (u, v) => sect(v).y + inc(u, v) - hd(v),
      roof: (u, v) => sect(v).y + inc(u, v) + hd(v),
    });
  }
  return out;
}

/** A closed mesh for a tank: roof and floor grids and the four walls between them. */
export function tankGeometry(t: TankShape): THREE.BufferGeometry {
  const pos: number[] = [];
  const P = (u: number, v: number, top: boolean) => {
    const { s, z } = t.at(u, v);
    return new THREE.Vector3(-s, top ? t.roof(u, v) : t.floor(u, v), z);
  };
  // Handedness of the (u, v) map in plan: whether u then v turns the roof's normal up or down.
  const o = t.at(0.5, 0.5), du = t.at(0.51, 0.5), dv = t.at(0.5, 0.51);
  const up = (dv.z - o.z) * -(du.s - o.s) - -(dv.s - o.s) * (du.z - o.z) > 0;
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, flip: boolean) =>
    flip ? pos.push(...a.toArray(), ...c.toArray(), ...b.toArray()) : pos.push(...a.toArray(), ...b.toArray(), ...c.toArray());
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3, flip: boolean) => {
    tri(a, b, c, flip);
    tri(a, c, d, flip);
  };
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const [u0, u1, v0, v1] = [i / N, (i + 1) / N, j / N, (j + 1) / N];
      quad(P(u0, v0, true), P(u0, v1, true), P(u1, v1, true), P(u1, v0, true), !up);
      quad(P(u0, v0, false), P(u0, v1, false), P(u1, v1, false), P(u1, v0, false), up);
    }
  }
  // Walls round the edge of the (u, v) square. In plan each tank is convex, so a wall faces out
  // when its normal points away from the tank's middle.
  const mid = new THREE.Vector3(-o.s, 0, o.z);
  const edge = (k: number): [number, number] => {
    const q = k / N;
    if (k <= N) return [q, 0];
    if (k <= 2 * N) return [1, q - 1];
    if (k <= 3 * N) return [3 - q, 1];
    return [0, 4 - q];
  };
  const n = new THREE.Vector3(), e = new THREE.Vector3();
  for (let k = 0; k < 4 * N; k++) {
    const [ua, va] = edge(k), [ub, vb] = edge(k + 1);
    const a = P(ua, va, false), b = P(ub, vb, false), c = P(ub, vb, true), d = P(ua, va, true);
    n.subVectors(b, a).cross(e.subVectors(d, a));
    const out = a.clone().add(b).multiplyScalar(0.5).setY(0).sub(mid);
    quad(a, b, c, d, n.x * out.x + n.z * out.z < 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** Signed volume of a closed triangle soup, m³ (positive when wound outward). */
export function meshVolume(g: THREE.BufferGeometry): number {
  const p = g.getAttribute('position');
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let v = 0;
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    v += a.dot(b.clone().cross(c)) / 6;
  }
  return v;
}

export interface FuelTanks {
  root: THREE.Group;
  /** Volume of each tank, m³, by name. */
  volumes: Map<string, number>;
}

export function buildFuel(material: THREE.Material): FuelTanks {
  const root = new THREE.Group();
  root.name = 'fuel';
  const volumes = new Map<string, number>();
  const edgeMat = new THREE.LineBasicMaterial({ color: 0x5a3c0c, transparent: true, opacity: 0.55, depthWrite: false });
  for (const t of tankShapes()) {
    const g = tankGeometry(t);
    volumes.set(t.name, meshVolume(g));
    const mesh = new THREE.Mesh(g, material);
    mesh.name = t.name;
    mesh.renderOrder = 2;
    mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(g, 35), edgeMat));
    root.add(mesh);
  }
  return { root, volumes };
}
