// The test site drawn in the manual's line style: obstacles as outlined solids, wires as
// catenaries, rain as short strokes, and the marks the pilot or the autopilot flies to. Reads the
// simulation's world; never changes it.

import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import type { Waypoint } from '../fc/autopilot';
import type { Vec3 } from '../math/vec';
import type { World } from '../sim/world';
import { blueDashed, blueThin, inkLine, inkThin, paperFill, warnLine } from './ink';

function segs(pos: number[], material: LineMaterial) {
  const l = new LineSegments2(new LineSegmentsGeometry().setPositions(pos), material);
  l.computeLineDistances();
  return l;
}

function outlined(geo: THREE.BufferGeometry, angle = 30) {
  const mesh = new THREE.Mesh(geo, paperFill);
  const e = new LineSegments2(new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(geo, angle)), inkLine);
  mesh.add(e);
  return mesh;
}

/** A tree's crown as a few rings, the way a site plan draws one, plus its outline from any side. */
function crown(r: number) {
  const g = new THREE.Group();
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), paperFill);
  g.add(ball);
  const pts: number[] = [];
  const ring = (tilt: number, rr: number, z: number) => {
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2, b = ((i + 1) / 32) * Math.PI * 2;
      const p = (t: number) => new THREE.Vector3(Math.cos(t) * rr, Math.sin(t) * rr, z).applyAxisAngle(new THREE.Vector3(1, 0, 0), tilt);
      pts.push(...p(a).toArray(), ...p(b).toArray());
    }
  };
  ring(0, r, 0);
  ring(0, r * 0.8, r * 0.6);
  ring(0, r * 0.8, -r * 0.6);
  ring(Math.PI / 2, r, 0);
  g.add(segs(pts, inkThin));
  return g;
}

export class WorldView {
  readonly root = new THREE.Group();
  private site = new THREE.Group();
  private rain: LineSegments2;
  private rainPos: Float32Array;
  private rainN = 900;
  private marks = new THREE.Group();
  private route = new THREE.Group();
  private home = new THREE.Group();
  private crashMark = new THREE.Group();
  private world: World | null = null;

  constructor() {
    this.root.add(this.site, this.marks, this.route, this.home, this.crashMark);
    this.rainPos = new Float32Array(this.rainN * 6);
    const g = new LineSegmentsGeometry();
    g.setPositions(this.rainPos);
    this.rain = new LineSegments2(g, inkThin);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    this.root.add(this.rain);
    // Home: a circle with an H, as on a landing pad.
    const h: number[] = [];
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2, b = ((i + 1) / 48) * Math.PI * 2;
      h.push(Math.cos(a) * 1.2, Math.sin(a) * 1.2, 0, Math.cos(b) * 1.2, Math.sin(b) * 1.2, 0);
    }
    h.push(-0.4, -0.5, 0, -0.4, 0.5, 0, 0.4, -0.5, 0, 0.4, 0.5, 0, -0.4, 0, 0, 0.4, 0, 0);
    this.home.add(segs(h, blueThin));
    const x = 0.6;
    this.crashMark.add(segs([-x, -x, 0, x, x, 0, -x, x, 0, x, -x, 0], warnLine));
    this.crashMark.visible = false;
  }

  setWorld(world: World, home: Vec3) {
    this.world = world;
    this.site.clear();
    for (const o of world.site.obstacles) {
      if (o.kind === 'building') {
        const g = world.groundAt(o.x, o.y);
        const m = outlined(new THREE.BoxGeometry(o.w, o.d, o.h));
        m.position.set(o.x, o.y, g + o.h / 2);
        this.site.add(m);
        // Storey lines every 3.5 m on the faces, light, so the scale reads.
        const pts: number[] = [];
        for (let z = 3.5; z < o.h - 0.5; z += 3.5) {
          const x0 = o.x - o.w / 2, x1 = o.x + o.w / 2, y0 = o.y - o.d / 2, y1 = o.y + o.d / 2, zz = g + z;
          pts.push(x0, y0, zz, x1, y0, zz, x1, y0, zz, x1, y1, zz, x1, y1, zz, x0, y1, zz, x0, y1, zz, x0, y0, zz);
        }
        if (pts.length) this.site.add(segs(pts, inkThin));
      } else if (o.kind === 'tree') {
        const g = world.groundAt(o.x, o.y);
        const cz = g + o.height - o.crown;
        const trunk = outlined(new THREE.CylinderGeometry(0.22, 0.3, cz - g, 8), 60);
        trunk.rotation.x = Math.PI / 2;
        trunk.position.set(o.x, o.y, g + (cz - g) / 2);
        this.site.add(trunk);
        const c = crown(o.crown);
        c.position.set(o.x, o.y, cz);
        this.site.add(c);
      }
    }
    for (const p of world.poles) {
      const g = world.groundAt(p[0], p[1]);
      const pole = outlined(new THREE.CylinderGeometry(0.15, 0.25, p[2] - g, 8), 60);
      pole.rotation.x = Math.PI / 2;
      pole.position.set(p[0], p[1], g + (p[2] - g) / 2);
      this.site.add(pole);
      // Cross-arm carrying the three conductors.
      this.site.add(segs([p[0] - 1.3, p[1], p[2] - 0.5, p[0] + 1.3, p[1], p[2] - 0.5], inkLine));
    }
    const wires: number[] = [];
    for (const w of world.wires) wires.push(...w.a, ...w.b);
    if (wires.length) this.site.add(segs(wires, inkLine));
    this.home.position.set(home[0], home[1], world.groundAt(home[0], home[1]) + 0.01);
  }

  /** Card marks: flags where the pilot must go. z = 0 marks a spot on the ground. */
  setMarks(marks: [number, number, number][]) {
    this.marks.clear();
    if (!this.world) return;
    for (const [x, y, z] of marks) {
      const g = this.world.groundAt(x, y);
      const top = g + Math.max(z, 0) + 3;
      const pts = [x, y, g, x, y, top, x, y, top, x + 1.6, y, top - 0.6, x + 1.6, y, top - 0.6, x, y, top - 1.2];
      this.marks.add(segs(pts, warnLine));
      const ring: number[] = [];
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2, b = ((i + 1) / 32) * Math.PI * 2;
        ring.push(x + Math.cos(a) * 2, y + Math.sin(a) * 2, g + 0.02, x + Math.cos(b) * 2, y + Math.sin(b) * 2, g + 0.02);
      }
      this.marks.add(segs(ring, warnLine));
    }
  }

  /** The mission: numbered legs at their heights, with drop lines to the ground. */
  setRoute(wps: Waypoint[], home: Vec3) {
    this.route.clear();
    if (!this.world || !wps.length) return;
    const pts: number[] = [];
    const drops: number[] = [];
    let prev: THREE.Vector3 | null = null;
    for (const w of wps) {
      const g = this.world.groundAt(w.x, w.y);
      const p = new THREE.Vector3(w.x, w.y, home[2] + w.alt);
      if (prev) pts.push(...prev.toArray(), ...p.toArray());
      drops.push(w.x, w.y, g, w.x, w.y, p.z);
      const s = 0.8;
      pts.push(w.x - s, w.y, p.z, w.x + s, w.y, p.z, w.x, w.y - s, p.z, w.x, w.y + s, p.z);
      prev = p;
    }
    this.route.add(segs(pts, inkLine));
    this.route.add(segs(drops, blueDashed));
  }

  showCrash(at: Vec3 | null) {
    this.crashMark.visible = !!at;
    if (at && this.world) this.crashMark.position.set(at[0], at[1], this.world.groundAt(at[0], at[1]) + 0.03);
  }

  /** Rain falls past the camera's target, slanted by the wind. */
  updateRain(rate: number, wind: Vec3, around: THREE.Vector3, dt: number, seed: () => number) {
    const on = rate > 0.1;
    this.rain.visible = on;
    if (!on) return;
    const n = Math.min(this.rainN, Math.round(80 + rate * 25));
    const fall = 6.5; // m/s, a medium raindrop
    const len = 0.5;
    const half = 12;
    const p = this.rainPos;
    for (let i = 0; i < this.rainN; i++) {
      const o = i * 6;
      if (i >= n) {
        p.fill(0, o, o + 6);
        continue;
      }
      let x = p[o], y = p[o + 1], z = p[o + 2];
      if (!x && !y && !z || z < around.z - 8 || Math.abs(x - around.x) > half || Math.abs(y - around.y) > half) {
        x = around.x + (seed() - 0.5) * 2 * half;
        y = around.y + (seed() - 0.5) * 2 * half;
        z = around.z - 8 + seed() * 18;
      }
      x += wind[0] * dt;
      y += wind[1] * dt;
      z -= fall * dt;
      const k = len / fall;
      p[o] = x; p[o + 1] = y; p[o + 2] = z;
      p[o + 3] = x - wind[0] * k; p[o + 4] = y - wind[1] * k; p[o + 5] = z + len;
    }
    (this.rain.geometry as LineSegmentsGeometry).setPositions(p);
  }
}

