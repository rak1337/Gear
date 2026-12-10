// The F-35B outer mould line, built from the published dimensions and the fitted sections. Every
// size comes from src/spec; this file only turns them into meshes and hinges.
//
// Axes: x forward, y up, z starboard; the ground is y = 0 and the nose tip x = 0. Station s is metres
// aft of the nose, so x = -s.

import * as THREE from 'three';
import { si } from '../spec/f35b';
import { WING, HTAIL, VTAIL, BOOM, BOOM_P, CHEEK, CHEEK_TOP_P, LAYOUT, DETAIL, SPLICE, pchip, sectionAt, type Section } from '../spec/geometry';
import { SIDE, BELLY, lookup } from '../spec/drawing';
import { loft, mirrorZ, liftingSurface, cutTube } from './mesh';
import { buildFrames } from './structure';
import { defaultMaterials, type AirframeMaterials } from './materials';
import { buildCockpit, canopyHalfWidth, insideOpening } from './cockpit';
import { buildBays, insideBay } from './bays';
import { buildSensors } from './sensors';
import { swivelAngles, swivelQuaternions, N2, N3 } from './swivel';
import { variantShape, boomStation, VARIANT_DETAIL, type Variant, type VariantShape } from '../spec/variants';

const V = (s: number, y: number, z: number) => new THREE.Vector3(-s, y, z);
const sgnPow = (v: number, p: number) => Math.sign(v) * Math.abs(v) ** p;

/** Half-width of the body at station s and height y (0 above or below the body). */
export function bodyHalfWidth(s: number, y: number, sec = sectionAt(s)): number {
  if (sec.w <= 1e-6) return 0;
  if (y >= sec.c) {
    if (y >= sec.top) return 0;
    // The top falls monotonically outboard: bisect for the width at this height.
    let lo = 0, hi = sec.w;
    for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (bodyTop(s, m, sec) > y) lo = m; else hi = m; }
    return (lo + hi) / 2;
  }
  const k = sec.c - sec.sd;
  if (y >= k) return sec.sd > 0 ? sec.wb + ((sec.w - sec.wb) * (y - k)) / sec.sd : sec.w;
  if (y <= sec.bot) return 0;
  return sec.wb * Math.max(0, 1 - (k - y) / (k - sec.bot)) ** (1 / sec.nb);
}

/** A point on a fuselage section at angle t (0 = starboard chine, pi/2 = top). */
function sectionPoint(sec: Section, t: number): THREE.Vector3 {
  const z = sec.w * Math.cos(t), up = Math.sin(t) >= 0;
  return V(sec.s, up ? bodyTop(sec.s, z, sec) : bodyBottom(sec.s, z, sec), z);
}

/** Height of the top of the body at station s and lateral offset z: an even crown out to the
 *  chine plus the flat-topped spine shoulder (see Section). */
export function bodyTop(s: number, z: number, sec = sectionAt(s)): number {
  if (sec.w <= 1e-6) return sec.c;
  const az = Math.abs(z), u = Math.min(1, az / sec.w);
  const d = sec.top - sec.c, sh = d * sec.sf;
  return sec.c + (d - sh) * (1 - u ** sec.nt) + sh * Math.max(0, 1 - (az / sec.sw) ** sec.ns);
}
/** Underside: the lower body out to wb, then the shelf up to the chine. Outboard of the chine it
 *  is the chine height. */
export function bodyBottom(s: number, z: number, sec = sectionAt(s)): number {
  if (sec.w <= 1e-6) return sec.c;
  const az = Math.abs(z);
  if (az >= sec.w) return sec.c;
  const k = sec.c - sec.sd;
  if (az > sec.wb) return k + ((sec.c - k) * (az - sec.wb)) / Math.max(1e-6, sec.w - sec.wb);
  return k - (k - sec.bot) * (1 - (az / sec.wb) ** sec.nb);
}

function fuselage(): THREE.BufferGeometry {
  const around = 160, last = LAYOUT.end;
  const rings: THREE.Vector3[][] = [];
  // Dense near the nose where curvature is high.
  const N = 150;
  const stations = Array.from({ length: N + 1 }, (_, i) => { const u = i / N; return last * (u < 0.12 ? (u / 0.12) ** 1.6 * 0.12 : u); });
  // Weapons bays: put a ring exactly on each end of the bay, and on every ring along it move the
  // nearest belly vertex onto each bay edge, so the cut below follows the outline instead of the mesh.
  // The mate joints get a ring each too, so the build view can cut the skin cleanly on them.
  const bay = DETAIL.bay;
  for (const e of [bay.s0, bay.s1, SPLICE.forward, SPLICE.centreWing, SPLICE.aft]) {
    let k = 1;
    for (let i = 1; i < N; i++) if (Math.abs(stations[i] - e) < Math.abs(stations[k] - e)) k = i;
    stations[k] = e;
  }
  for (const s of stations) {
    const sec = sectionAt(s);
    const ring = Array.from({ length: around }, (_, j) => sectionPoint(sec, (j / around) * Math.PI * 2));
    if (s >= bay.s0 - 1e-9 && s <= bay.s1 + 1e-9) {
      for (const z of [bay.z0, bay.z1, -bay.z0, -bay.z1]) {
        let k = -1;
        ring.forEach((p, j) => { if (p.y < sec.c && (k < 0 || Math.abs(p.z - z) < Math.abs(ring[k].z - z))) k = j; });
        ring[k] = V(s, bodyBottom(s, z, sec), z);
      }
    }
    rings.push(ring);
  }
  // Close the tail onto the swivel duct: blend the last section into a circle around the engine axis.
  const r = DETAIL.nozzle.r + 0.03, y0 = LAYOUT.nozzle.y;
  for (const [ds, k] of [[0.12, 0.55], [0.22, 1]] as const) {
    const sec = sectionAt(last);
    rings.push(Array.from({ length: around }, (_, j) => {
      const t = (j / around) * Math.PI * 2;
      const a = sectionPoint(sec, t);
      const b = V(last + ds, y0 + r * Math.sin(t), r * Math.cos(t));
      return a.lerp(b, k).setX(-(last + ds));
    }));
  }
  // Cockpit opening: drop the spine triangles inside it, a little beyond its edge so the coaming
  // covers the cut.
  const g = loft(rings, true);
  const p = g.getAttribute('position'), idx = g.getIndex()!.array;
  const keep: number[] = [];
  const v = new THREE.Vector3(), cen = new THREE.Vector3();
  for (let i = 0; i < idx.length; i += 3) {
    cen.set(0, 0, 0);
    for (let k = 0; k < 3; k++) cen.add(v.fromBufferAttribute(p, idx[i + k]));
    cen.divideScalar(3);
    const st = -cen.x;
    if (cen.y > sectionAt(st).c && insideOpening(st, cen.z, 0.03, 0.02)) continue;
    if (cen.y < sectionAt(st).c && insideBay(st, cen.z)) continue;
    keep.push(idx[i], idx[i + 1], idx[i + 2]);
  }
  g.setIndex(keep);
  return g;
}

/** One cross-section of the inlet cowl or trunk, in the terms of a CHEEK row. */
interface Trap { top: number; bot: number; zIn: number; zTop: number; zBot: number; p: number; rake: number }

/**
 * Rounded trapezoid across the inlet: the inner side is buried in the body wall, so only the
 * three-sided cowl shows (production jets have three-sided cowls). The outer wall runs from zTop at
 * the top to zBot at the bottom, the bottom corners round with exponent p, and the top sits `rake` ahead of the
 * bottom.
 */
function trapRing(s: number, t: Trap, n = 48): THREE.Vector3[] {
  const mid = (t.top + t.bot) / 2, half = (t.top - t.bot) / 2;
  return Array.from({ length: n }, (_, j) => {
    const th = (j / n) * Math.PI * 2;
    // The upper half stays near square (CHEEK_TOP_P) so the wall meets the chine edge; only the
    // bottom corners round. Both halves agree at the waist, where sin is zero.
    const e = Math.sin(th) > 0 ? Math.min(t.p, CHEEK_TOP_P) : t.p;
    const ry = sgnPow(Math.sin(th), e), cx = sgnPow(Math.cos(th), e);
    const zOut = t.zBot + (t.zTop - t.zBot) * (ry + 1) / 2;
    return V(s - t.rake * 0.5 * ry, mid + half * ry, t.zIn + (zOut - t.zIn) * (1 + cx) / 2);
  });
}

/** The CHEEK table interpolated at station s. */
function cheekAt(s: number): Trap {
  const f = (k: keyof (typeof CHEEK)[number]) => pchip(CHEEK.map((r) => [r.s, r[k]]))(s);
  return { top: sectionAt(s).c - f('dTop'), bot: f('bot'), zIn: f('zIn'), zTop: f('zTop'), zBot: f('zBot'), p: f('p'), rake: f('rake') };
}

/** Starboard inlet cowl and trunk rings, from the lip back to where the trunk is buried in the body. */
export function cheekRings(): THREE.Vector3[][] {
  const s0 = CHEEK[0].s, s1 = CHEEK[CHEEK.length - 1].s;
  const st = [s0, CHEEK[1].s];
  for (let s = s0 + 0.1; s < s1 - 0.02; s += 0.1) st.push(s);
  st.push(s1);
  return st.map((s) => trapRing(s, cheekAt(s)));
}

/**
 * Diverterless supersonic inlet bump: a height field raised off the body wall. It rises slowly
 * from flush, peaks just inside the cowl lip and falls away into the duct, and it is narrow at the
 * front and full height at the lip, so from above it reads as a teardrop. Its edges meet the wall
 * at zero height, so it fairs in with no seam.
 */
export function dsiBump(): THREE.BufferGeometry {
  const b = DETAIL.dsi, fall = 0.28;
  const rows: THREE.Vector3[][] = [];
  const NS = 40, NY = 28;
  for (let i = 0; i <= NS; i++) {
    const s = b.s0 + (i / NS) * (b.peak + fall - b.s0);
    const u = Math.min(1, (s - b.s0) / (b.peak - b.s0));
    const f = s <= b.peak ? Math.sin((Math.PI / 2) * u) ** 2 : Math.cos((Math.PI / 2) * ((s - b.peak) / fall)) ** 2;
    const half = b.ry * (0.25 + 0.75 * Math.sqrt(u));
    rows.push(Array.from({ length: NY + 1 }, (_, j) => {
      const v = (j / NY) * 2 - 1;
      const y = b.y + v * half;
      const gy = Math.cos((Math.PI / 2) * v) ** 1.6;
      return V(s, y, bodyHalfWidth(s, y) + 0.004 + b.h * f * gy);
    }));
  }
  return loft(rows, false);
}

function inlet(m: AirframeMaterials): THREE.Group {
  const g = new THREE.Group();
  g.name = 'inlet';
  const d = DETAIL.inlet, lip = cheekAt(CHEEK[0].s);
  const skin = new THREE.Mesh(loft(cheekRings()), m.paint);
  // Duct: from the lip inward and upward toward the engine face, narrowing about its centre.
  const duct: THREE.Vector3[][] = [];
  for (let k = 0; k <= 8; k++) {
    const u = k / 8, sc = 1 - d.shrink * u, yc = (lip.top + lip.bot) / 2 + d.rise * u;
    const zc = (lip.zIn + (lip.zTop + lip.zBot) / 2) / 2 - d.inward * u;
    const t: Trap = {
      top: yc + (lip.top - lip.bot) / 2 * sc, bot: yc - (lip.top - lip.bot) / 2 * sc,
      zIn: zc + (lip.zIn - zc) * sc, zTop: zc + (lip.zTop - zc) * sc, zBot: zc + (lip.zBot - zc) * sc,
      p: lip.p, rake: lip.rake * (1 - u),
    };
    duct.push(trapRing(CHEEK[0].s + u * d.depth, t));
  }
  const ductMesh = new THREE.Mesh(loft(duct), m.duct);
  // A dark plug closes the duct so the body behind never shows through.
  const end = duct[duct.length - 1];
  const centre = end.reduce((a, p) => a.add(p), new THREE.Vector3()).multiplyScalar(1 / end.length);
  const plug = new THREE.BufferGeometry().setFromPoints([centre, ...end]);
  plug.setIndex(end.flatMap((_, j) => [0, 1 + j, 1 + ((j + 1) % end.length)]));
  plug.computeVertexNormals();
  const plugMesh = new THREE.Mesh(plug, m.duct);
  const bump = new THREE.Mesh(dsiBump(), m.paint);
  bump.name = 'dsi';
  skin.name = 'inletCowl';
  ductMesh.name = 'inletDuct';
  plugMesh.name = 'ductPlug';
  g.add(skin, ductMesh, plugMesh, bump);
  return g;
}

/** Canopy, hinged at its front edge so it opens forward; the bow frame runs round its base. Its
 *  crest follows the drawn side view and its footprint the fitted half-width; across, it rounds
 *  over from the deck as (1 − u^n)^k. */
function canopy(m: AirframeMaterials): THREE.Group {
  const { s0, s1 } = LAYOUT.canopy, ac = DETAIL.canopy.across;
  const N = 48, A = 40;
  const point = (u: number, th: number) => {
    const s = s0 + u * (s1 - s0);
    const z = canopyHalfWidth(s) * Math.cos(th);
    const sec = sectionAt(s);
    // Height of the drawn crest above the deck on the centreline.
    const crest = Math.max(0, BELLY + lookup(SIDE, s, 1) - sec.top);
    const g = (1 - Math.abs(Math.cos(th)) ** ac.n) ** ac.k;
    return V(s, bodyTop(s, z, sec) - 0.012 + crest * g, z);
  };
  const rows = Array.from({ length: N + 1 }, (_, i) => Array.from({ length: A + 1 }, (_, j) => point(i / N, (j / A) * Math.PI)));
  const hinge = V(s0, bodyTop(s0, 0), 0);
  const group = new THREE.Group();
  group.name = 'canopy';
  group.position.copy(hinge);
  const glass = new THREE.Mesh(about(loft(rows, false), hinge), m.glass);
  glass.name = 'canopyGlass';
  glass.renderOrder = 2;
  // Frame: a band up the base of the bubble on each side, slightly proud of the glass.
  const band = (side: number) => Array.from({ length: N + 1 }, (_, i) =>
    [0, 0.09].map((th) => { const q = point(i / N, side > 0 ? th : Math.PI - th); return q.setY(q.y + 0.004); }));
  const frameRows = (side: number) => band(side)[0].map((_, k) => band(side).map((r) => r[k]));
  for (const side of [1, -1]) {
    const frame = new THREE.Mesh(about(loft(frameRows(side), false), hinge), m.panel);
    frame.name = side > 0 ? 'canopyFrame-stbd' : 'canopyFrame-port';
    group.add(frame);
  }
  group.add(glass);
  return group;
}

/** Panel on the spine following the body top between two stations and lateral limits. */
function spinePanel(s0: number, s1: number, z0: number, z1: number, lift = 0.008): THREE.BufferGeometry {
  const rows: THREE.Vector3[][] = [];
  for (let i = 0; i <= 10; i++) {
    const s = s0 + ((s1 - s0) * i) / 10;
    rows.push(Array.from({ length: 13 }, (_, j) => {
      const z = z0 + ((z1 - z0) * j) / 12;
      return V(s, bodyTop(s, z) + lift, z);
    }));
  }
  return loft(rows, false);
}

/** Geometry made relative to a hinge point, so a group at the hinge can rotate it. */
function about(g: THREE.BufferGeometry, hinge: THREE.Vector3) {
  return g.translate(-hinge.x, -hinge.y, -hinge.z);
}

/**
 * Wing, from the variant's planform (the B's is WING). A wing that folds is built as an inner panel
 * and an outer panel on a hinge group at the fold line, so the outer panel can swing up about it.
 */
function wing(m: AirframeMaterials, sh: VariantShape): THREE.Object3D {
  const w = sh.wing, half = w.span / 2;
  const chordAt = (z: number) => w.rootChord + (w.tipChord - w.rootChord) * (z / half);
  const leAt = (z: number) => w.apexS + z * Math.tan(si('leSweep'));
  // Height and thickness run straight from the exposed root to the tip, as the surface lofts them.
  const u = (z: number) => (z - WING.rootZ) / (half - WING.rootZ);
  const yAt = (z: number) => WING.yRoot + (WING.yTip - WING.yRoot) * u(z);
  const tcAt = (z: number) => WING.tcRoot + (WING.tcTip - WING.tcRoot) * u(z);
  const piece = (z0: number, z1: number) => {
    const g = liftingSurface({
      root: V(leAt(z0), yAt(z0), z0), rootChord: chordAt(z0),
      tip: V(leAt(z1), yAt(z1), z1), tipChord: chordAt(z1),
      tcRoot: tcAt(z0), tcTip: tcAt(z1), normal: new THREE.Vector3(0, 1, 0),
      spanSteps: Math.max(4, Math.round(16 * (z1 - z0) / (half - WING.rootZ))), chordSteps: 36,
    });
    // Incidence: tilt each section nose-up about its mid-chord (a shear, the same for small angles).
    const p = g.getAttribute('position'), k = Math.tan(WING.incidence);
    for (let i = 0; i < p.count; i++) {
      const z = Math.abs(p.getZ(i)), mid = -(leAt(z) + chordAt(z) / 2);
      p.setY(i, p.getY(i) + (p.getX(i) - mid) * k);
    }
    g.computeVertexNormals();
    return g;
  };
  if (sh.foldZ === null) return new THREE.Mesh(piece(WING.rootZ, half), m.paint);
  const f = sh.foldZ;
  const group = new THREE.Group();
  const inner = new THREE.Mesh(piece(WING.rootZ, f), m.paint);
  inner.name = 'wingInner';
  // Hinge axis: fore and aft along the fold line, at the chord plane.
  const hinge = new THREE.Group();
  hinge.name = 'wingFold';
  hinge.position.set(0, yAt(f), f);
  const outer = new THREE.Mesh(piece(f, half).translate(0, -yAt(f), -f), m.paint);
  outer.name = 'wingOuter';
  hinge.add(outer);
  group.add(inner, hinge);
  return group;
}

/** Stabilator; a variant's tip moves out along the leading edge to its span, keeping the dihedral. */
function htail(m: AirframeMaterials, sh: VariantShape): THREE.Mesh {
  const h = HTAIL, t = sh.tail;
  const tipY = h.y + ((h.tipY - h.y) * (t.tipZ - h.rootZ)) / (h.tipZ - h.rootZ);
  return new THREE.Mesh(liftingSurface({
    root: V(h.rootLE, h.y, h.rootZ), rootChord: h.rootChord,
    tip: V(t.tipLE, tipY, t.tipZ), tipChord: h.tipChord,
    tcRoot: h.tc, tcTip: h.tc * 0.8, normal: new THREE.Vector3(0, 1, 0),
  }), m.paint);
}

function vtail(m: AirframeMaterials, span: number): THREE.Mesh {
  const t = { ...VTAIL, span };
  const dir = new THREE.Vector3(0, Math.cos(t.cant), Math.sin(t.cant));
  const root = V(t.rootLE, t.rootY, t.rootZ);
  const tip = root.clone().addScaledVector(dir, t.span).add(new THREE.Vector3(-t.span * Math.tan(t.leSweep), 0, 0));
  // Fair the root down into the body.
  root.y -= 0.12; root.z -= 0.12 * Math.tan(t.cant);
  return new THREE.Mesh(liftingSurface({
    root, rootChord: t.rootChord, tip, tipChord: t.tipChord,
    tcRoot: t.tc, tcTip: t.tc * 0.8, normal: new THREE.Vector3(0, -Math.sin(t.cant), Math.cos(t.cant)),
  }), m.paint);
}

/** Tail boom: a lofted superellipse fairing from the aft fuselage to the tail tip (BOOM). */
function boom(m: AirframeMaterials, length: number): THREE.Mesh {
  // A variant's booms stretch aft of the fins to its length (boomStation); the B's stay as fitted.
  const at = (r: (typeof BOOM)[number]) => boomStation(r.s, length);
  const keys = (f: (r: (typeof BOOM)[number]) => number) => pchip(BOOM.map((r) => [at(r), f(r)]));
  const zc = keys((r) => r.zc), a = keys((r) => r.a), yc = keys((r) => r.yc), b = keys((r) => r.b);
  const s0 = at(BOOM[0]), s1 = at(BOOM[BOOM.length - 1]), N = 60, A = 48, e = 2 / BOOM_P;
  const rings = Array.from({ length: N + 1 }, (_, i) => {
    const s = s0 + ((s1 - s0) * i) / N;
    return Array.from({ length: A }, (_, j) => {
      const t = (j / A) * Math.PI * 2;
      return V(s, yc(s) + b(s) * sgnPow(Math.sin(t), e), zc(s) + a(s) * sgnPow(Math.cos(t), e));
    });
  });
  return new THREE.Mesh(loft(rings, true), m.paint);
}

function wheel(r: number, w: number, m: AirframeMaterials): THREE.Group {
  const g = new THREE.Group();
  const tyre = new THREE.Mesh(new THREE.TorusGeometry(r - w * 0.32, w * 0.32, 18, 48), m.tyre);
  tyre.scale.set(1, 1, 1.45);
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w * 0.8, 32), m.gear);
  hub.rotation.x = Math.PI / 2;
  tyre.name = 'tyre';
  hub.name = 'wheelHub';
  g.add(tyre, hub);
  return g;
}

function strut(from: THREE.Vector3, to: THREE.Vector3, r: number, mat: THREE.Material) {
  const len = from.distanceTo(to);
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.1, len, 20), mat);
  mesh.position.copy(from).add(to).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize());
  return mesh;
}

/** Main gear door: hinged along its top edge on the lower body wall, painted outside and bay-white
 *  inside, with chevron fore and aft ends. */
function mainGearDoor(side: number, m: AirframeMaterials): THREE.Group {
  const d = DETAIL.mainGearDoor, len = d.s1 - d.s0, c = d.chevron;
  // Outline in the door's own plane: x along the body (forward +), y down from the hinge (negative).
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.lineTo(-len, 0);
  shape.lineTo(-len + c, -d.h / 2);
  shape.lineTo(-len, -d.h);
  shape.lineTo(0, -d.h);
  shape.lineTo(c, -d.h / 2);
  shape.closePath();
  const t = 0.018;
  const outer = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false }), m.paint);
  const inner = new THREE.Mesh(new THREE.ShapeGeometry(shape), m.gear);
  // Extrusion runs +z; put the painted skin outboard and the bay-white face inboard.
  outer.position.z = side > 0 ? 0 : -t;
  inner.position.z = side > 0 ? -0.001 : 0.001;
  const door = new THREE.Group();
  door.name = side > 0 ? 'mainGearDoor-stbd' : 'mainGearDoor-port';
  const zH = side * d.hingeZ;
  door.position.copy(V(d.s0, bodyBottom((d.s0 + d.s1) / 2, zH), zH));
  door.rotation.x = -side * d.splay;
  outer.name = 'doorSkin';
  inner.name = 'doorLining';
  door.add(outer, inner);
  return door;
}

function gear(m: AirframeMaterials): THREE.Group {
  const g = new THREE.Group();
  g.name = 'gear';
  const nw = DETAIL.noseWheel, mw = DETAIL.mainWheel;
  const sN = LAYOUT.noseGear.s;
  for (const dz of [-1, 1]) {
    const w = wheel(nw.r, nw.w, m);
    w.position.set(-sN, nw.r, dz * nw.w * 0.6);
    w.name = dz > 0 ? 'noseWheel-stbd' : 'noseWheel-port';
    g.add(w);
  }
  const noseStrut = strut(V(sN, nw.r, 0), V(sN - 0.05, bodyBottom(sN, 0) + 0.05, 0), 0.06, m.gear);
  noseStrut.name = 'noseStrut';
  g.add(noseStrut);
  for (const side of [-1, 1]) {
    const z = side * LAYOUT.mainGear.z, sM = LAYOUT.mainGear.s;
    const w = wheel(mw.r, mw.w, m);
    w.position.set(-sM, mw.r, z);
    g.add(w);
    const mainStrut = strut(V(sM, mw.r, z - side * mw.w * 0.6), V(sM - 0.25, bodyBottom(sM, z) + 0.1, z - side * 0.25), 0.075, m.gear);
    mainStrut.name = side > 0 ? 'mainStrut-stbd' : 'mainStrut-port';
    g.add(mainStrut);
    w.name = side > 0 ? 'mainWheel-stbd' : 'mainWheel-port';
    g.add(mainGearDoor(side, m));
  }
  return g;
}

function eots(m: AirframeMaterials): THREE.Mesh {
  const e = DETAIL.eots;
  // The window is faceted (seven flat panes) rather than a dome, for low observability.
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(e.r, 7, 3, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), m.sensor);
  mesh.position.set(-e.s, bodyBottom(e.s, 0) + 0.04, 0);
  mesh.scale.set(1.6, 0.8, 1);
  mesh.name = 'eots';
  return mesh;
}

export interface Swivel {
  front: THREE.Group;
  mid: THREE.Group;
  rear: THREE.Group;
  petals: THREE.Mesh;
}

/** Three-bearing swivel duct and the variable exit nozzle, hinged as nested groups. */
function swivel(m: AirframeMaterials): { group: THREE.Group; parts: Swivel } {
  const n = DETAIL.nozzle, y = LAYOUT.nozzle.y;
  const group = new THREE.Group();
  group.name = 'swivel';
  // Fixed stub ahead of the front bearing, hidden mostly inside the tail.
  const stub = new THREE.Mesh(cutTube({ r0: n.r, r1: n.r, len: 0.45 }), m.exhaust);
  stub.position.set(-(n.j1 - 0.45), y, 0);
  const front = new THREE.Group();
  front.position.set(-n.j1, y, 0);
  const segA = new THREE.Mesh(cutTube({ r0: n.r, r1: n.r, len: n.j2 - n.j1, backNormal: N2 }), m.exhaust);
  const mid = new THREE.Group();
  mid.position.set(-(n.j2 - n.j1), 0, 0);
  const segB = new THREE.Mesh(cutTube({ r0: n.r, r1: n.r * 0.98, len: n.j3 - n.j2, frontNormal: N2, backNormal: N3 }), m.exhaust);
  const rear = new THREE.Group();
  rear.position.set(-(n.j3 - n.j2), 0, 0);
  const segC = new THREE.Mesh(cutTube({ r0: n.r * 0.98, r1: n.r * 0.95, len: 0.18, frontNormal: N3 }), m.exhaust);
  // Convergent petals, serrated at the trailing edge. Scaled radially by throttle.
  const exitLen = LAYOUT.nozzle.s - n.j3 - 0.18;
  const petals = new THREE.Mesh(cutTube({
    r0: n.r * 0.95, r1: n.exitDry, len: exitLen, around: n.petals * 8,
    backExtra: (phi) => 0.07 * Math.abs(((phi / (Math.PI * 2)) * n.petals) % 1 - 0.5) * 2,
  }), m.exhaust);
  petals.position.set(-0.18, 0, 0);
  petals.name = 'petals';
  stub.name = 'nozzleStub';
  front.name = 'swivelFront';
  mid.name = 'swivelMid';
  rear.name = 'swivelRear';
  segA.name = 'swivelDuct-front';
  segB.name = 'swivelDuct-mid';
  segC.name = 'swivelDuct-rear';
  rear.add(segC, petals);
  mid.add(segB, rear);
  front.add(segA, mid);
  // Seam rings at each bearing read as the separate segments.
  for (const [parent, normal] of [[front, null], [mid, N2], [rear, N3]] as const) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(n.r + 0.006, 0.012, 8, 64), m.duct);
    ring.name = 'bearingRing';
    ring.rotation.y = Math.PI / 2;
    if (normal) ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal);
    parent.add(ring);
  }
  group.add(stub, front);
  return { group, parts: { front, mid, rear, petals } };
}

/** The A's and C's fixed nozzle: the same duct and serrated petals as the B's, straight, with the exit
 *  a little further aft (claim nozzleAC). Its groups stand in for the swivel's, which never turn. */
function axialNozzle(m: AirframeMaterials): { group: THREE.Group; parts: Swivel } {
  const n = DETAIL.nozzle, y = LAYOUT.nozzle.y;
  const s0 = n.j1 - 0.45, s1 = n.j3 + 0.18, exit = LAYOUT.nozzle.s + VARIANT_DETAIL.nozzleLonger;
  const group = new THREE.Group();
  group.name = 'nozzle';
  const duct = new THREE.Mesh(cutTube({ r0: n.r, r1: n.r * 0.95, len: s1 - s0 }), m.exhaust);
  duct.name = 'nozzleDuct';
  duct.position.set(-s0, y, 0);
  const front = new THREE.Group(), mid = new THREE.Group(), rear = new THREE.Group();
  rear.position.set(-s1, y, 0);
  const petals = new THREE.Mesh(cutTube({
    r0: n.r * 0.95, r1: n.exitDry, len: exit - s1, around: n.petals * 8,
    backExtra: (phi) => 0.07 * Math.abs(((phi / (Math.PI * 2)) * n.petals) % 1 - 0.5) * 2,
  }), m.exhaust);
  petals.name = 'petals';
  rear.add(petals);
  group.add(duct, front, mid, rear);
  return { group, parts: { front, mid, rear, petals } };
}

/** A smooth bump on the skin over (s0..s1) × (z ± hw), raised h at its middle: `dir` 1 on the top
 *  surface, -1 under the belly. Used for the A's gun blister and the A's and C's tailhook hump. */
function skinBump(s0: number, s1: number, z: number, hw: number, h: number, dir: 1 | -1, m: THREE.Material): THREE.Mesh {
  const rows: THREE.Vector3[][] = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24, s = s0 + (s1 - s0) * u;
    // Long, low and faired: blunt ahead, tapering aft.
    const along = u < 0.3 ? Math.sin((Math.PI / 2) * (u / 0.3)) ** 0.6 : Math.cos((Math.PI / 2) * ((u - 0.3) / 0.7)) ** 0.8;
    rows.push(Array.from({ length: 17 }, (_, j) => {
      const v = -1 + (2 * j) / 16, zz = z + v * hw;
      const lift = h * Math.max(0, along) * (1 - v * v) ** 0.8 + 0.004;
      return V(s, dir > 0 ? bodyTop(s, zz) + lift : bodyBottom(s, zz) - lift, zz);
    }));
  }
  const g = loft(dir > 0 ? rows : rows.map((r) => [...r].reverse()), false);
  g.computeVertexNormals();
  return new THREE.Mesh(g, m);
}

export interface Airframe {
  root: THREE.Group;
  materials: AirframeMaterials;
  /** 0 = conventional flight, 1 = all STOVL doors open and the nozzle down. */
  setConversion(t: number): void;
  /** Nozzle deflection in radians, 0 aft to 95° down, independent of the doors. */
  setNozzle(defl: number): void;
  /** 0 = dry (narrow exit) to 1 = afterburner (wide exit). */
  setExit(t: number): void;
  /** 0 = canopy closed, 1 = fully open. */
  setCanopy(t: number): void;
  /** 0 = weapons bay doors closed, 1 = fully open. */
  setBays(t: number): void;
  /** 0 = wings spread, 1 = outer wings folded up (F-35C only; a no-op on the others). */
  setFold(t: number): void;
  variant: Variant;
  swivel: Swivel;
  cockpit: THREE.Group;
  bays: THREE.Group;
}

export function buildAirframe(materials: AirframeMaterials = defaultMaterials(), variant: Variant = 'B'): Airframe {
  const m = materials;
  const sh = variantShape(variant);
  const root = new THREE.Group();
  root.name = `F-35${variant}`;

  const body = new THREE.Mesh(fuselage(), m.paint);
  body.name = 'fuselage';
  const can = canopy(m);
  const cockpit = buildCockpit(m);
  const bays = buildBays(m);
  root.add(body, can, cockpit, bays.group, eots(m), buildSensors(m), buildFrames(m.frame), gear(m));

  // Port and starboard pairs: build the starboard side, mirror its geometry for port.
  const pair = (obj: THREE.Object3D, name: string) => {
    obj.name = `${name}-stbd`;
    const port = obj.clone(true);
    port.name = `${name}-port`;
    port.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry = mirrorZ(o.geometry); });
    // Mesh positions (e.g. the DSI bump) also need mirroring.
    port.traverse((o) => { if (o !== port) { o.position.z *= -1; } });
    root.add(obj, port);
  };
  pair(wing(m, sh), 'wing');
  pair(htail(m, sh), 'stabilator');
  pair(vtail(m, sh.finSpan), 'fin');
  pair(inlet(m), 'inlet');
  pair(boom(m, sh.length), 'boom');
  // Wing fold hinges, one per side (the port one is the mirrored clone).
  const folds: THREE.Group[] = [];
  for (const side of ['stbd', 'port']) {
    const f = root.getObjectByName(`wing-${side}`)?.getObjectByName('wingFold');
    if (f instanceof THREE.Group) { f.name = `wingFold-${side}`; f.userData.side = side === 'stbd' ? 1 : -1; folds.push(f); }
  }
  if (sh.gun) {
    const g = VARIANT_DETAIL.gun;
    root.add(Object.assign(skinBump(g.s0, g.s1, g.z, g.hw, g.h, 1, m.paint), { name: 'gunBlister' }));
  }
  if (sh.hook) {
    const k = VARIANT_DETAIL.hook;
    root.add(Object.assign(skinBump(k.s0, k.s1, 0, k.hw, k.h, -1, m.paint), { name: 'hookHump' }));
  }

  // Lift fan door: one panel on the spine, hinged at the aft edge.
  const ld = DETAIL.liftDoor, ad = DETAIL.auxDoor, a = LAYOUT.auxInlet;
  const auxDoors: THREE.Group[] = [];
  const liftDoor = new THREE.Group();
  if (sh.liftFan) {
    const ldHinge = V(ld.s1, bodyTop(ld.s1, 0), 0);
    liftDoor.position.copy(ldHinge);
    liftDoor.add(Object.assign(new THREE.Mesh(about(spinePanel(ld.s0, ld.s1, -ld.halfWidth, ld.halfWidth), ldHinge), m.panel), { name: 'doorPanel' }));
    liftDoor.name = 'liftFanDoor';
    root.add(liftDoor);

    // Auxiliary inlet doors: two panels behind it, each hinged on its outboard edge.
    for (const side of [1, -1]) {
      const zo = side * ad.halfWidth, zi = side * ad.gap;
      const hinge = V((a.s0 + a.s1) / 2, bodyTop((a.s0 + a.s1) / 2, zo), zo);
      const door = new THREE.Group();
      door.position.copy(hinge);
      door.add(Object.assign(new THREE.Mesh(about(spinePanel(a.s0, a.s1, Math.min(zi, zo), Math.max(zi, zo)), hinge), m.panel), { name: 'doorPanel' }));
      door.userData.side = side;
      door.name = side > 0 ? 'auxDoor-stbd' : 'auxDoor-port';
      auxDoors.push(door);
      root.add(door);
    }
  }

  const sw = sh.liftFan ? swivel(m) : axialNozzle(m);
  root.add(sw.group);

  const air: Airframe = {
    root, materials: m, swivel: sw.parts, cockpit, bays: bays.group, variant,
    setBays: bays.set,
    setFold(t) {
      const k = Math.max(0, Math.min(1, t));
      for (const f of folds) f.rotation.x = -f.userData.side * VARIANT_DETAIL.foldAngle * k;
    },
    setCanopy(t) { can.rotation.z = -DETAIL.cockpit.canopyOpen * Math.max(0, Math.min(1, t)); },
    setConversion(t) {
      const k = Math.max(0, Math.min(1, t));
      liftDoor.rotation.z = ld.open * k;
      for (const d of auxDoors) d.rotation.x = d.userData.side * ad.open * k;
    },
    setNozzle(defl) {
      if (!sh.liftFan) return;
      const q = swivelQuaternions(swivelAngles(defl));
      sw.parts.front.quaternion.copy(q.front);
      sw.parts.mid.quaternion.copy(q.mid);
      sw.parts.rear.quaternion.copy(q.rear);
    },
    setExit(t) {
      // The morph target is the afterburner shape; the base ring stays fixed.
      sw.parts.petals.morphTargetInfluences![0] = Math.max(0, Math.min(1, t));
    },
  };
  addPetalMorph(sw.parts.petals);
  air.setNozzle(0);
  air.setExit(0);
  root.updateMatrixWorld(true);
  return air;
}

/** A morph target that opens the exit to its afterburner radius while keeping the base ring fixed. */
function addPetalMorph(mesh: THREE.Mesh) {
  const n = DETAIL.nozzle;
  const g = mesh.geometry;
  const p = g.getAttribute('position');
  const out = new Float32Array(p.count * 3);
  const r0 = n.r * 0.95;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i), z = p.getZ(i);
    const r = Math.hypot(y, z) || 1;
    // How far along the petal this vertex sits, from its radius (r0 at the base, exitDry at the lip).
    const u = Math.max(0, Math.min(1, (r0 - r) / (r0 - n.exitDry)));
    const target = r0 + (n.exitWet - r0) * u;
    out.set([p.getX(i), (y / r) * target, (z / r) * target], i * 3);
  }
  g.morphAttributes.position = [new THREE.BufferAttribute(out, 3)];
  mesh.updateMorphTargets();
}
