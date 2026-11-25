// The cockpit: the opening cut into the spine under the canopy, the tub, the Martin-Baker US16E seat,
// the panoramic display, glare shield, side stick, throttle and rudder pedals. Layout is fitted to
// public cockpit photographs (DETAIL.cockpit); only the display size and the parts' makers are
// published. Shapes are simplified: the seat is built from rounded blocks in its photographed
// proportions, not from drawings.

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { DETAIL, canopyHw, sectionAt } from '../spec/geometry';
import { bodyTop } from './airframe';
import { loft } from './mesh';
import type { AirframeMaterials } from './materials';

const V = (s: number, y: number, z: number) => new THREE.Vector3(-s, y, z);
const sgnPow = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** p;
const ck = DETAIL.cockpit;
/** Squareness of the opening outline: a superellipse with exponent 2/P. */
const P = 0.3;

/** Half-width of the canopy footprint at station s (0 outside it). */
export function canopyHalfWidth(s: number): number {
  return Math.min(canopyHw(s), sectionAt(s).w * 0.9);
}

const openW = (s: number) => Math.max(0, canopyHalfWidth(s) - ck.inset);
const sc = (ck.s0 + ck.s1) / 2, L = (ck.s1 - ck.s0) / 2;

/** Whether (s, z) lies inside the opening grown by ds along the body and dz across it. */
export function insideOpening(s: number, z: number, ds: number, dz: number): boolean {
  const x = Math.abs((s - sc) / (L + ds));
  if (x >= 1) return false;
  return Math.abs(z) < (openW(s) + dz) * (1 - x ** (2 / P)) ** (P / 2);
}

/** The opening outline grown by (ds, dz), as (s, z) pairs, n points around. */
function outline(ds: number, dz: number, n = 128): [number, number][] {
  return Array.from({ length: n }, (_, j) => {
    const t = (j / n) * Math.PI * 2;
    const s = sc + (L + ds) * sgnPow(Math.cos(t), P);
    return [s, (openW(s) + dz) * sgnPow(Math.sin(t), P)];
  });
}

const rbox = (x: number, y: number, z: number, r = 0.015) => new RoundedBoxGeometry(x, y, z, 2, Math.min(r, x / 2, y / 2, z / 2));
function at(g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, name = '') {
  const mesh = new THREE.Mesh(g, m);
  mesh.position.set(x, y, z);
  mesh.name = name;
  return mesh;
}

/** Martin-Baker US16E, in its own frame: origin at the front of the seat bucket's base, x forward. */
function seat(m: AirframeMaterials): THREE.Group {
  const g = new THREE.Group();
  g.name = 'seat';
  const depth = 0.46, width = 0.48;
  // Bucket and pan cushion.
  g.add(at(rbox(depth, 0.24, width, 0.03), m.seat, -depth / 2, 0.12, 0, 'seatBucket'));
  g.add(at(rbox(depth - 0.05, 0.05, width - 0.07, 0.02), m.cushion, -depth / 2 + 0.01, 0.265, 0, 'seatPan'));
  // Back, raked aft: main beams either side, back cushion, headbox on top.
  const back = new THREE.Group();
  back.name = 'seatBack';
  back.position.set(-depth, 0.06, 0);
  back.rotation.z = ck.seatRake;
  for (const z of [1, -1]) back.add(at(rbox(0.12, 1.02, 0.05, 0.012), m.seat, -0.04, 0.51, z * (width / 2 - 0.02), z > 0 ? 'seatBeam-stbd' : 'seatBeam-port'));
  back.add(at(rbox(0.1, 0.62, width - 0.06, 0.02), m.seat, -0.05, 0.5, 0, 'seatBackPlate'));
  back.add(at(rbox(0.05, 0.56, width - 0.12, 0.02), m.cushion, 0.02, 0.5, 0, 'backCushion'));
  // Headbox, with the headrest pad on its face.
  back.add(at(rbox(0.22, 0.26, 0.34, 0.04), m.seat, -0.06, 0.94, 0, 'headbox'));
  back.add(at(rbox(0.04, 0.16, 0.22, 0.015), m.cushion, 0.065, 0.9, 0, 'headrest'));
  g.add(back);
  // Ejection handle on the front of the bucket, yellow and black.
  const segs = 8;
  const handle = new THREE.Group();
  handle.name = 'ejectHandle';
  for (let i = 0; i < segs; i++) {
    const arc = new THREE.TorusGeometry(0.055, 0.009, 6, 6, Math.PI / segs).rotateZ((i * Math.PI) / segs);
    const h = new THREE.Mesh(arc.rotateY(Math.PI / 2), i % 2 ? m.black : m.handle);
    h.position.set(0.012, 0.18, 0);
    h.name = 'handleSegment';
    handle.add(h);
  }
  g.add(handle);
  return g;
}

/** Display texture is set by the view; the model ships a dim blank screen. */
export function buildCockpit(m: AirframeMaterials): THREE.Group {
  const root = new THREE.Group();
  root.name = 'cockpit';

  // Coaming: a flat rim on the spine around the opening, wide enough to hide the cut edge.
  const rim = (ds: number, dz: number, lift: number) => outline(ds, dz).map(([s, z]) => V(s, bodyTop(s, z) + lift, z));
  const coaming = new THREE.Mesh(loft([rim(0, 0, 0.006), rim(ck.coaming.ds, ck.coaming.dz, 0.006)], true), m.panel);
  coaming.name = 'coaming';
  // Tub: straight walls from the rim down to the floor, and the floor.
  const wallTop = rim(0, 0, 0.006), wallFoot = outline(0, 0).map(([s, z]) => V(s, ck.floorY, z));
  const centre = Array.from({ length: wallFoot.length }, () => V(sc, ck.floorY, 0));
  const tub = new THREE.Mesh(loft([wallTop, wallFoot, centre], true), m.interior);
  tub.name = 'tub';
  root.add(coaming, tub);

  // Side consoles along the walls, between the panel and the seat.
  const cs0 = 3.62, cs1 = 4.6, cw = ck.consoleW;
  for (const side of [1, -1]) {
    const zc = side * (openW(4.1) - cw / 2);
    const h = ck.consoleY - ck.floorY;
    root.add(at(rbox(cs1 - cs0, h, cw, 0.01), m.console, -(cs0 + cs1) / 2, ck.floorY + h / 2, zc, side > 0 ? 'console-stbd' : 'console-port'));
  }
  // Side stick on the right console, throttle on the left (BAE Systems active inceptors).
  const zStick = openW(3.9) - cw / 2;
  const stick = new THREE.Group();
  stick.name = 'sidestick';
  stick.position.copy(V(3.86, ck.consoleY, zStick));
  stick.add(at(rbox(0.09, 0.025, 0.08, 0.008), m.black, 0, 0.012, 0, 'stickBase'));
  stick.add(at(new THREE.CylinderGeometry(0.016, 0.02, 0.07, 12), m.black, 0, 0.06, 0, 'stickColumn'));
  const grip = at(rbox(0.05, 0.1, 0.04, 0.018), m.black, 0.008, 0.13, 0, 'stickGrip');
  grip.rotation.z = -0.15;
  stick.add(grip);
  const throttle = new THREE.Group();
  throttle.name = 'throttle';
  throttle.position.copy(V(3.95, ck.consoleY, -zStick));
  throttle.add(at(rbox(0.24, 0.012, 0.05, 0.004), m.black, 0, 0.006, 0, 'throttleTrack'));
  throttle.add(at(rbox(0.02, 0.07, 0.02, 0.006), m.black, 0.05, 0.04, 0, 'throttleLever'));
  throttle.add(at(rbox(0.07, 0.06, 0.05, 0.02), m.black, 0.06, 0.095, 0.005, 'throttleGrip'));
  root.add(stick, throttle);

  // Instrument panel: raked back, carrying the one panoramic display; the glare shield over it.
  const panel = new THREE.Group();
  panel.name = 'panel';
  const d = ck.display;
  const pw = Math.min(openW(ck.panelS) * 2 - 0.02, d.w + 0.12), ph = d.h + 0.09;
  panel.position.copy(V(ck.panelS, ck.panelTop - (ph / 2) * Math.cos(ck.panelRake), 0));
  panel.rotation.z = ck.panelRake;
  panel.add(at(rbox(0.06, ph, pw, 0.012), m.console, 0.03, 0, 0, 'panelBezel'));
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(d.w, d.h).rotateY(-Math.PI / 2), m.screen);
  screen.name = 'display';
  screen.position.set(-0.002, 0.005, 0);
  panel.add(screen);
  // Lower panel down to the floor, so the panel does not float.
  const lowH = ck.panelTop - ph - ck.floorY;
  root.add(at(rbox(0.08, lowH, pw * 0.9, 0.01), m.interior, -(ck.panelS - 0.06), ck.floorY + lowH / 2, 0, 'lowerPanel'));
  // Glare shield: a shallow hood from the panel top forward to the opening edge.
  const gs0 = ck.s0 - 0.02, gs1 = ck.panelS + 0.03;
  const hood = at(rbox(gs1 - gs0, 0.04, pw + 0.02, 0.018), m.console, -(gs0 + gs1) / 2, ck.panelTop + 0.02, 0, 'glareShield');
  root.add(panel, hood);

  // Rudder pedals under the panel.
  for (const z of [0.13, -0.13]) {
    const p = at(rbox(0.03, 0.16, 0.08, 0.01), m.black, -(ck.panelS + 0.08), ck.floorY + 0.16, z, z > 0 ? 'pedal-stbd' : 'pedal-port');
    p.rotation.z = -0.35;
    root.add(p);
  }

  // Seat: ck.seatS is the front of the bucket.
  const st = seat(m);
  st.position.copy(V(ck.seatS, ck.seatY, 0));
  root.add(st);
  return root;
}
