// Exploded-assembly mechanics over the parts tree (src/model/teardown.ts). Breaking a node pushes
// its children apart from its centre; each child can then be broken in turn, down to single meshes
// and single instances of the instanced rows.
//
// Offsets are pure translations and they add down the tree. An object can sit in the scene inside
// another node's object, so each handle is moved by its own total offset minus what it already
// inherits from the nearest handle above it in the scene.

import * as THREE from 'three';
import { walk, leafCount, type PartNode } from '../model/teardown';

const v = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const box = new THREE.Box3();

/** Offset direction for one child, from its parent's and its own rest boxes. Children near the
 *  parent's centre are coaxial (stages on a shaft, layers of a seat): they stack along the parent's
 *  thinnest axis. Others move straight out from the centre. Result in world units for spread = 1. */
export function childOffsets(parent: THREE.Box3, kids: THREE.Box3[]): THREE.Vector3[] {
  const pc = parent.getCenter(new THREE.Vector3());
  const ps = parent.getSize(new THREE.Vector3());
  const big = Math.max(ps.x, ps.y, ps.z, 1e-6);
  const axis = ps.x <= ps.y && ps.x <= ps.z ? 0 : ps.y <= ps.z ? 1 : 2;
  const out = kids.map(() => new THREE.Vector3());
  const coax: number[] = [];
  kids.forEach((k, i) => {
    const d = k.getCenter(new THREE.Vector3()).sub(pc);
    const ks = k.getSize(new THREE.Vector3());
    const size = Math.max(ks.x, ks.y, ks.z);
    if (d.length() < 0.12 * big) { coax.push(i); return; }
    // Out by most of the distance from the centre, and at least by a share of the child's size.
    out[i].copy(d).multiplyScalar(0.9).addScaledVector(d.normalize(), 0.35 * size + 0.04 * big);
  });
  if (coax.length) {
    // Keep their order along the axis; centre the stack on the parent when there are several.
    const ord = [...coax].sort((a, b) => kids[a].getCenter(v).getComponent(axis) - kids[b].getCenter(v).getComponent(axis));
    const gap = Math.max(...ord.map((i) => kids[i].getSize(v).getComponent(axis))) * 1.05 + 0.02 * big;
    ord.forEach((i, j) => out[i].setComponent(axis, (ord.length === 1 ? 1 : j - (ord.length - 1) / 2) * gap));
  }
  return out;
}

/** The total offset of each node is its own share plus every ancestor's. */
export function totalOffset(n: PartNode, own: (n: PartNode) => THREE.Vector3 | undefined, out = new THREE.Vector3()): THREE.Vector3 {
  out.set(0, 0, 0);
  for (let a: PartNode | null = n; a; a = a.parent) { const o = own(a); if (o) out.add(o); }
  return out;
}

interface Handle { obj: THREE.Object3D; owner: PartNode; rest: THREE.Vector3; toLocal: THREE.Matrix3; above: PartNode | null }
interface Row { mesh: THREE.InstancedMesh; rest: Float32Array; toLocal: THREE.Matrix3; above: PartNode | null; nodes: PartNode[] }

const skipObj = (o: THREE.Object3D) => o.name === 'plume' || o instanceof THREE.LineSegments || o instanceof THREE.Points;

export function createExplode(root: PartNode) {
  const nodes = [...walk(root)];
  /** Mesh → the deepest node whose handle holds it. */
  const meshOwner = new Map<THREE.Object3D, PartNode>();
  const handleOwner = new Map<THREE.Object3D, PartNode>();
  const rowOf = new Map<THREE.InstancedMesh, Row>();
  for (const n of nodes) for (const o of n.objects) handleOwner.set(o, n);
  // Deeper nodes come later in a depth-first walk, so they overwrite their ancestors.
  for (const n of nodes) for (const o of n.objects) o.traverse((c) => { if (!skipObj(c) && c instanceof THREE.Mesh) meshOwner.set(c, n); });
  const meshes = [...meshOwner.keys()] as THREE.Mesh[];

  // Animation per node: t eases to 1 while its parent is broken open, back to 0 when it is put
  // back; vec is its offset at spread 1, set when its parent first breaks.
  const t = new Map<PartNode, number>();
  const vec = new Map<PartNode, THREE.Vector3>();
  const restBox = new Map<PartNode, THREE.Box3>();
  const open = new Set<PartNode>();
  let handles: Handle[] = [];
  let rows: Row[] = [];
  let spread = 1;
  let active = false;
  let dirty = false;
  const hidden = new Set<PartNode>();
  let isolated: PartNode | null = null;
  const savedVisible = new Map<THREE.Object3D, boolean>();

  const nearestHandleAbove = (o: THREE.Object3D): PartNode | null => {
    for (let p = o.parent; p; p = p.parent) { const n = handleOwner.get(p); if (n) return n; }
    return null;
  };
  const linearInverse = (o: THREE.Object3D | null) => {
    const m = new THREE.Matrix3();
    if (o) m.setFromMatrix4(o.matrixWorld).invert();
    return m;
  };
  const own = (n: PartNode) => {
    const k = t.get(n);
    const d = vec.get(n);
    return k && d ? v.copy(d).multiplyScalar(k * k * (3 - 2 * k) * spread).clone() : undefined;
  };
  const total = (n: PartNode | null, out = new THREE.Vector3()) => (n ? totalOffset(n, own, out) : out.set(0, 0, 0));

  /** World box of a node as it is drawn now. Visible parts only when `shown` is set. */
  function boxOf(n: PartNode, shown = false, out = new THREE.Box3()): THREE.Box3 {
    out.makeEmpty();
    if (n.instance) {
      const { mesh, index } = n.instance;
      if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
      mesh.getMatrixAt(index, m4);
      return out.copy(mesh.geometry.boundingBox!).applyMatrix4(m4).applyMatrix4(mesh.matrixWorld);
    }
    for (const h of n.objects) {
      h.updateWorldMatrix(true, true);
      h.traverse((o) => {
        if (!(o instanceof THREE.Mesh) || skipObj(o) || (shown && !o.visible)) return;
        if (o instanceof THREE.InstancedMesh) { o.computeBoundingBox(); out.union(box.copy(o.boundingBox!).applyMatrix4(o.matrixWorld)); return; }
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        out.union(box.copy(o.geometry.boundingBox!).applyMatrix4(o.matrixWorld));
      });
    }
    if (!n.objects.length) for (const c of n.children) if (!shown || visible(c)) out.union(boxOf(c, shown, new THREE.Box3()));
    return out;
  }
  /** Box at rest: the current box less the node's current offset (offsets are translations). */
  function rest(n: PartNode): THREE.Box3 {
    let b = restBox.get(n);
    if (!b) { b = boxOf(n); b.translate(total(n).negate()); restBox.set(n, b); }
    return b;
  }

  function enter() {
    if (active) return;
    active = true;
    for (const o of handleOwner.keys()) o.updateWorldMatrix(true, false);
    handles = [...handleOwner].map(([obj, owner]) => ({ obj, owner, rest: obj.position.clone(), toLocal: linearInverse(obj.parent), above: nearestHandleAbove(obj) }));
    rows = [];
    for (const n of nodes) {
      const mesh = n.instance?.mesh;
      if (!mesh || rowOf.has(mesh)) continue;
      const row: Row = { mesh, rest: Float32Array.from(mesh.instanceMatrix.array as Float32Array), toLocal: linearInverse(mesh), above: handleOwner.get(mesh) ?? nearestHandleAbove(mesh), nodes: n.parent!.children };
      rowOf.set(mesh, row);
      rows.push(row);
    }
    for (const m of meshes) savedVisible.set(m, m.visible);
    dirty = true;
  }

  function exit() {
    if (!active) return;
    for (const h of handles) h.obj.position.copy(h.rest);
    for (const r of rows) { (r.mesh.instanceMatrix.array as Float32Array).set(r.rest); r.mesh.instanceMatrix.needsUpdate = true; r.mesh.computeBoundingSphere(); r.mesh.boundingBox = null; }
    for (const [m, vis] of savedVisible) m.visible = vis;
    open.clear(); t.clear(); vec.clear(); restBox.clear(); hidden.clear(); rowOf.clear();
    isolated = null; handles = []; rows = []; active = false;
  }

  const isBroken = (n: PartNode) => open.has(n);
  function setBroken(n: PartNode, on: boolean) {
    if (on) {
      // Breaking a part opens its parents too, outermost first, so every rest box is taken
      // while its own part is still in place.
      const path: PartNode[] = [];
      for (let a: PartNode | null = n; a; a = a.parent) path.unshift(a);
      for (const a of path) {
        if (!a.children.length || open.has(a)) continue;
        if (!vec.has(a.children[0])) {
          const offs = childOffsets(rest(a), a.children.map(rest));
          a.children.forEach((c, i) => vec.set(c, offs[i]));
        }
        open.add(a);
      }
    } else for (const d of walk(n)) open.delete(d);
    dirty = true;
  }

  function inSubtree(n: PartNode, top: PartNode) { for (let a: PartNode | null = n; a; a = a.parent) if (a === top) return true; return false; }
  function visible(n: PartNode) {
    for (let a: PartNode | null = n; a; a = a.parent) if (hidden.has(a)) return false;
    return !isolated || inSubtree(n, isolated);
  }

  function apply() {
    const w = new THREE.Vector3(), up = new THREE.Vector3();
    for (const h of handles) {
      total(h.owner, w).sub(total(h.above, up));
      h.obj.position.copy(h.rest).add(w.applyMatrix3(h.toLocal));
    }
    for (const r of rows) {
      const a = r.mesh.instanceMatrix.array as Float32Array;
      const base = total(r.above, up);
      const showRow = visible(meshOwner.get(r.mesh)!);
      for (const n of r.nodes) {
        const i = n.instance!.index, o = i * 16;
        total(n, w).sub(base).applyMatrix3(r.toLocal);
        const on = showRow && visible(n) ? 1 : 0;
        for (let k = 0; k < 12; k++) a[o + k] = r.rest[o + k] * on;
        a[o + 12] = r.rest[o + 12] + w.x; a[o + 13] = r.rest[o + 13] + w.y; a[o + 14] = r.rest[o + 14] + w.z;
      }
      r.mesh.instanceMatrix.needsUpdate = true;
      r.mesh.computeBoundingSphere();
      r.mesh.boundingBox = null;
    }
    for (const m of meshes) m.visible = visible(meshOwner.get(m)!);
  }

  return {
    root,
    get active() { return active; },
    enter, exit,
    /** Advances the animation; true while anything is still moving. */
    update(dt: number, reduced = false): boolean {
      if (!active) return false;
      let moving = false;
      const step = reduced ? 1 : dt / 0.7;
      for (const n of nodes) {
        const g = n.parent && open.has(n.parent) ? 1 : 0;
        const k = t.get(n) ?? 0;
        if (k === g) continue;
        t.set(n, g > k ? Math.min(g, k + step) : Math.max(g, k - step));
        moving = true;
      }
      if (moving || dirty) { apply(); dirty = false; }
      return moving;
    },
    isBroken,
    canBreak: (n: PartNode) => n.children.length > 0,
    toggle(n: PartNode) { setBroken(n, !isBroken(n)); },
    breakApart(n: PartNode) { setBroken(n, true); },
    putBack(n: PartNode) { setBroken(n, false); },
    reassemble() { setBroken(root, false); hidden.clear(); isolated = null; dirty = true; },
    /** Breaks every part under n, all the way down. Instanced rows are left whole unless asked. */
    breakAll(n: PartNode, rows = false) {
      for (const d of walk(n)) if (d.children.length && (rows || !d.children[0].instance)) setBroken(d, true);
    },
    get spread() { return spread; },
    setSpread(s: number) { spread = s; dirty = true; },
    hide(n: PartNode) { hidden.add(n); dirty = true; },
    unhide(n: PartNode) { hidden.delete(n); dirty = true; },
    isHidden: (n: PartNode) => hidden.has(n),
    hiddenCount: () => hidden.size,
    isolate(n: PartNode | null) { isolated = n && n !== root ? n : null; dirty = true; },
    get isolated() { return isolated; },
    showAll() { hidden.clear(); isolated = null; dirty = true; },
    visible,
    /** The mesh list for picking (only visible ones get hit). */
    meshes,
    /** From a ray hit to the part to select: the outermost unbroken part on the way down. */
    partAt(object: THREE.Object3D, instanceId?: number): PartNode | null {
      let n = meshOwner.get(object);
      if (!n) return null;
      if (instanceId !== undefined && n.objects[0] === object) n = n.children[instanceId] ?? n;
      const path: PartNode[] = [];
      for (let a: PartNode | null = n; a; a = a.parent) path.unshift(a);
      let i = 0;
      while (i < path.length - 1 && isBroken(path[i])) i++;
      return path[i];
    },
    box: (n: PartNode) => boxOf(n, true),
    leafCount,
  };
}

export type Explode = ReturnType<typeof createExplode>;
