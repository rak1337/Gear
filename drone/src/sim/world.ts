// The ground and what stands on it. The simulation asks the world four things: how high the ground
// is, how close the craft is to something solid, what a sensor ray hits, and how the local steel
// bends the compass. Obstacles are simple solids so every answer is exact and cheap.

import { ENV } from '../airframe/spec';
import type { Vec3 } from '../math/vec';
import { vec } from '../math/vec';

export type Terrain = 'flat' | 'hills';

export type Obstacle =
  /** A tree: trunk to the crown base, then a round crown. */
  | { kind: 'tree'; x: number; y: number; height: number; crown: number }
  /** A building: an axis-aligned block, centred at x, y. Steel frame and rebar. */
  | { kind: 'building'; x: number; y: number; w: number; d: number; h: number }
  /** An overhead line between two steel poles, three conductors 1 m apart, with sag at mid-span. */
  | { kind: 'line'; a: [number, number]; b: [number, number]; height: number; sag: number };

export interface Site {
  terrain: Terrain;
  obstacles: Obstacle[];
}

export const OPEN_FIELD: Site = { terrain: 'flat', obstacles: [] };

/** Wire radius used for strikes, m: the conductor plus a margin for the blade tips. */
const WIRE = 0.03;
/** Steel poles as vertical cylinders, m. */
const POLE_RADIUS = 0.25;
/** Trunk radius, m. */
const TRUNK = 0.25;

/**
 * Gentle hills: smooth bumps placed away from the launch point so take-off is on level ground.
 * Heights in metres; the steepest slopes are about 25 degrees.
 */
const HILLS: [number, number, number, number][] = [
  // x, y, height, radius
  [70, 50, 18, 38],
  [-60, 80, 12, 30],
  [20, -90, 10, 34],
  [-90, -40, 15, 40],
];

export interface Wire {
  a: Vec3;
  b: Vec3;
}

export class World {
  readonly site: Site;
  /** Every conductor as straight segments, for strikes and drawing. */
  readonly wires: Wire[] = [];
  /** Pole positions (x, y, top height), for strikes, the compass and drawing. */
  readonly poles: Vec3[] = [];

  constructor(site: Site) {
    this.site = { terrain: site.terrain, obstacles: site.obstacles.map((o) => ({ ...o })) as Obstacle[] };
    for (const o of this.site.obstacles) if (o.kind === 'line') this.buildLine(o);
  }

  groundAt(x: number, y: number): number {
    if (this.site.terrain === 'flat') return 0;
    let h = 0;
    for (const [hx, hy, H, R] of HILLS) {
      const d2 = (x - hx) ** 2 + (y - hy) ** 2;
      h += H * Math.exp(-d2 / (R * R));
    }
    return h;
  }

  /** Distance from a point to the nearest obstacle surface, m, and what it is. Ground excluded. */
  clearance(p: Vec3): { dist: number; kind: string } {
    let best = Infinity;
    let kind = '';
    const take = (d: number, k: string) => {
      if (d < best) { best = d; kind = k; }
    };
    for (const o of this.site.obstacles) {
      const g = this.groundAt(o.kind === 'line' ? o.a[0] : o.x, o.kind === 'line' ? o.a[1] : o.y);
      if (o.kind === 'building') {
        const dx = Math.max(Math.abs(p[0] - o.x) - o.w / 2, 0);
        const dy = Math.max(Math.abs(p[1] - o.y) - o.d / 2, 0);
        const dz = Math.max(p[2] - (g + o.h), g - p[2], 0);
        take(Math.hypot(dx, dy, dz), 'building');
      } else if (o.kind === 'tree') {
        const top = g + o.height;
        const cz = top - o.crown;
        take(vec.norm([p[0] - o.x, p[1] - o.y, p[2] - cz]) - o.crown, 'tree');
        const dz = Math.max(p[2] - cz, g - p[2], 0);
        take(Math.hypot(Math.max(Math.hypot(p[0] - o.x, p[1] - o.y) - TRUNK, 0), dz), 'tree');
      }
    }
    for (const w of this.wires) take(segmentDistance(p, w.a, w.b) - WIRE, 'power line');
    for (const pole of this.poles) {
      const g = this.groundAt(pole[0], pole[1]);
      const dz = Math.max(p[2] - pole[2], g - p[2], 0);
      take(Math.hypot(Math.max(Math.hypot(p[0] - pole[0], p[1] - pole[1]) - POLE_RADIUS, 0), dz), 'pole');
    }
    return { dist: best, kind };
  }

  /**
   * Distance along a ray to the first solid thing a lidar or depth camera would see, m, or
   * Infinity. Wires are deliberately missing: thin conductors return too little light, which is
   * why obstacle sensors on real drones miss them.
   */
  raycast(o: Vec3, d: Vec3, max: number, ground = true): number {
    let best = max;
    for (const ob of this.site.obstacles) {
      if (ob.kind === 'building') {
        const g = this.groundAt(ob.x, ob.y);
        best = Math.min(best, rayBox(o, d, [ob.x - ob.w / 2, ob.y - ob.d / 2, g - 50], [ob.x + ob.w / 2, ob.y + ob.d / 2, g + ob.h]));
      } else if (ob.kind === 'tree') {
        const g = this.groundAt(ob.x, ob.y);
        const cz = g + ob.height - ob.crown;
        best = Math.min(best, raySphere(o, d, [ob.x, ob.y, cz], ob.crown));
        best = Math.min(best, rayCylinder(o, d, ob.x, ob.y, TRUNK, g - 50, cz));
      }
    }
    for (const pole of this.poles) {
      best = Math.min(best, rayCylinder(o, d, pole[0], pole[1], POLE_RADIUS, -50, pole[2]));
    }
    if (ground) best = Math.min(best, this.rayGround(o, d, best));
    return best < max ? best : Infinity;
  }

  /** Steps along the ray to the ground; exact for flat ground. */
  private rayGround(o: Vec3, d: Vec3, max: number): number {
    if (this.site.terrain === 'flat') return d[2] < -1e-9 ? Math.max(0, -o[2] / d[2]) : Infinity;
    const step = 0.5;
    let prev = o[2] - this.groundAt(o[0], o[1]);
    if (prev <= 0) return 0;
    for (let s = step; s <= max; s += step) {
      const h = o[2] + d[2] * s - this.groundAt(o[0] + d[0] * s, o[1] + d[1] * s);
      if (h <= 0) return s - (step * h) / (h - prev);
      prev = h;
    }
    return Infinity;
  }

  /**
   * The local field's departure from Earth's, uT, world frame. Steel (building frames, poles)
   * magnetises in Earth's field and bends it nearby; the effect falls off with the cube of distance,
   * as a dipole's does. Strength is an approximation: compass errors of tens of degrees within a
   * few metres of steel structures are the common field experience.
   */
  magneticDisturbance(p: Vec3): Vec3 {
    const out: Vec3 = [0, 0, 0];
    const add = (src: Vec3, strength: number) => {
      const r = vec.sub(p, src);
      const d = Math.max(vec.norm(r), 1);
      // The induced field points along Earth's horizontal field near the steel, then turns with r.
      const k = strength / (d * d * d);
      const u = vec.scale(r, 1 / d);
      out[0] += k * u[0];
      out[1] += k * (u[1] + 0.5);
      out[2] += k * u[2];
    };
    for (const o of this.site.obstacles) {
      if (o.kind !== 'building') continue;
      // Nearest point of the block stands in for the steel that matters.
      const g = this.groundAt(o.x, o.y);
      const q: Vec3 = [
        Math.min(Math.max(p[0], o.x - o.w / 2), o.x + o.w / 2),
        Math.min(Math.max(p[1], o.y - o.d / 2), o.y + o.d / 2),
        Math.min(Math.max(p[2], g), g + o.h),
      ];
      add(q, 160);
    }
    for (const pole of this.poles) add([pole[0], pole[1], Math.min(p[2], pole[2])], 60);
    return out;
  }

  /**
   * Share of the sky (0..1) that buildings, trees and terrain block for GNSS, sampled at 24
   * directions between 15 and 60 degrees elevation, where most usable satellites sit.
   */
  skyBlocked(p: Vec3): number {
    if (!this.site.obstacles.length && this.site.terrain === 'flat') return 0;
    let blocked = 0;
    let n = 0;
    for (const el of [15, 35, 60]) {
      const e = (el * Math.PI) / 180;
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2;
        const d: Vec3 = [Math.cos(e) * Math.cos(a), Math.cos(e) * Math.sin(a), Math.sin(e)];
        if (this.raycast(p, d, 150) < Infinity) blocked++;
        n++;
      }
    }
    return blocked / n;
  }

  /** Earth's field at the site, uT, world frame (x east, y north, z up). */
  static earthField(): Vec3 {
    const i = ENV.magInclination;
    return [0, ENV.magField * Math.cos(i), -ENV.magField * Math.sin(i)];
  }

  private buildLine(o: Extract<Obstacle, { kind: 'line' }>) {
    const [ax, ay] = o.a;
    const [bx, by] = o.b;
    const ga = this.groundAt(ax, ay);
    const gb = this.groundAt(bx, by);
    this.poles.push([ax, ay, ga + o.height + 0.5], [bx, by, gb + o.height + 0.5]);
    const len = Math.hypot(bx - ax, by - ay);
    const side: Vec3 = [-(by - ay) / len, (bx - ax) / len, 0];
    const N = 16;
    for (const off of [-1, 0, 1]) {
      let prev: Vec3 | null = null;
      for (let k = 0; k <= N; k++) {
        const u = k / N;
        const z = ga + (gb - ga) * u + o.height - 4 * o.sag * u * (1 - u);
        const pt: Vec3 = [ax + (bx - ax) * u + side[0] * off, ay + (by - ay) * u + side[1] * off, z];
        if (prev) this.wires.push({ a: prev, b: pt });
        prev = pt;
      }
    }
  }
}

export function segmentDistance(p: Vec3, a: Vec3, b: Vec3): number {
  const ab = vec.sub(b, a);
  const t = Math.min(1, Math.max(0, vec.dot(vec.sub(p, a), ab) / vec.dot(ab, ab)));
  return vec.norm(vec.sub(p, vec.add(a, vec.scale(ab, t))));
}

function rayBox(o: Vec3, d: Vec3, lo: Vec3, hi: Vec3): number {
  let t0 = 0;
  let t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-12) {
      if (o[i] < lo[i] || o[i] > hi[i]) return Infinity;
      continue;
    }
    let a = (lo[i] - o[i]) / d[i];
    let b = (hi[i] - o[i]) / d[i];
    if (a > b) [a, b] = [b, a];
    t0 = Math.max(t0, a);
    t1 = Math.min(t1, b);
    if (t0 > t1) return Infinity;
  }
  return t0;
}

function raySphere(o: Vec3, d: Vec3, c: Vec3, r: number): number {
  const oc = vec.sub(o, c);
  const b = vec.dot(oc, d);
  const cc = vec.dot(oc, oc) - r * r;
  const disc = b * b - cc;
  if (disc < 0) return Infinity;
  const t = -b - Math.sqrt(disc);
  if (t >= 0) return t;
  return cc < 0 ? 0 : Infinity;
}

function rayCylinder(o: Vec3, d: Vec3, cx: number, cy: number, r: number, z0: number, z1: number): number {
  const ox = o[0] - cx;
  const oy = o[1] - cy;
  const a = d[0] * d[0] + d[1] * d[1];
  if (a < 1e-12) return Infinity;
  const b = ox * d[0] + oy * d[1];
  const c = ox * ox + oy * oy - r * r;
  const disc = b * b - a * c;
  if (disc < 0) return Infinity;
  const t = (-b - Math.sqrt(disc)) / a;
  if (t < 0) return Infinity;
  const z = o[2] + d[2] * t;
  return z >= z0 && z <= z1 ? t : Infinity;
}
