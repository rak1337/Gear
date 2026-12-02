// The aircraft for the studio explorer. The take-apart tree (src/model/teardown.ts) already names
// every assembly of the jet and owns every mesh; this turns it into explorer parts: each mesh, and
// each instance of an instanced row, becomes one leaf with its world matrix baked in, scaled down
// to the studio's size. The model's own colours carry over as plain studio materials.

import * as THREE from 'three';
import { walk, labelOf, type PartNode } from '../model/teardown';
import { studioMaterial } from './scene';
import type { Part } from './tree';

const isEffect = (o: THREE.Object3D) => o.name === 'plume' || o instanceof THREE.LineSegments || o instanceof THREE.Points;
const shown = (o: THREE.Object3D) => { for (let q: THREE.Object3D | null = o; q; q = q.parent) if (!q.visible) return false; return true; };

/** A copy of the geometry with its morph targets blended in at the given weights, and dropped. */
export function bakeMorphs(g: THREE.BufferGeometry, w: number[]): THREE.BufferGeometry {
  const out = g.clone();
  let moved = false;
  for (const [name, targets] of Object.entries(g.morphAttributes)) {
    const a = out.getAttribute(name) as THREE.BufferAttribute | undefined;
    if (!a) continue;
    const base = (g.getAttribute(name) as THREE.BufferAttribute).array, arr = a.array as Float32Array;
    targets.forEach((t, k) => {
      const wk = w[k] ?? 0;
      if (!wk) return;
      moved = true;
      for (let i = 0; i < arr.length; i++) arr[i] += wk * (g.morphTargetsRelative ? t.array[i] : t.array[i] - base[i]);
    });
    a.needsUpdate = true;
  }
  out.morphAttributes = {};
  out.morphTargetsRelative = false;
  if (moved && out.getAttribute('normal')) out.computeVertexNormals();
  out.computeBoundingBox();
  return out;
}

/**
 * Explorer parts for the take-apart tree, whose model must have its world matrices up to date.
 * `scale` shrinks the jet uniformly about the model origin.
 */
export function buildJet(tree: PartNode, scale: number): { root: Part; geos: Map<string, THREE.BufferGeometry>; mats: Record<string, THREE.Material> } {
  const geos = new Map<string, THREE.BufferGeometry>();
  const mats: Record<string, THREE.Material> = {};
  const S = new THREE.Matrix4().makeScale(scale, scale, scale);

  // Each mesh belongs to the deepest node whose handles hold it, as in the take-apart view.
  const owner = new Map<THREE.Mesh, PartNode>();
  for (const n of walk(tree)) for (const o of n.objects) o.traverse((c) => { if (c instanceof THREE.Mesh && !isEffect(c)) owner.set(c, n); });
  const owned = new Map<PartNode, THREE.Mesh[]>();
  for (const [m, n] of owner) if (shown(m)) owned.set(n, [...(owned.get(n) ?? []), m]);
  /** Rows split into single-instance nodes are drawn through those nodes, not as a whole. */
  const split = new Set<THREE.Mesh>();
  for (const n of walk(tree)) if (n.instance) split.add(n.instance.mesh);

  const shape = (m: THREE.Mesh) => {
    const g = m.geometry, w = m.morphTargetInfluences;
    if (!Object.keys(g.morphAttributes).length) { if (!geos.has(g.uuid)) geos.set(g.uuid, g); return g.uuid; }
    // Instances cannot carry morph weights: bake this mesh's current blend into its own copy.
    const key = `${g.uuid}-${m.uuid}`;
    if (!geos.has(key)) geos.set(key, bakeMorphs(g, w ?? []));
    return key;
  };
  const paint = (m: THREE.Mesh) => {
    const src = (Array.isArray(m.material) ? m.material[0] : m.material) as THREE.MeshStandardMaterial;
    const key = `m-${src.uuid}`;
    if (!mats[key]) mats[key] = studioMaterial({ color: src.color ?? 0x888888, metalness: src.metalness ?? 0, roughness: src.roughness ?? 0.6, opacity: src.transparent ? src.opacity : 1 });
    return key;
  };
  const leafOf = (m: THREE.Mesh, extra?: THREE.Matrix4) => {
    const w = new THREE.Matrix4().multiplyMatrices(S, m.matrixWorld);
    if (extra) w.multiply(extra);
    return { geo: shape(m), mat: paint(m), m: w };
  };

  const make = (n: PartNode, parent: Part | null): Part | null => {
    // The engine's modules and stages sit on one axis and stack along it; everything else bursts.
    const p: Part = { id: n.id, label: n.label, about: n.about, figs: n.claims, spread: n.id.startsWith('jet/propulsion/f135') ? 'stack' : 'burst', children: [], parent };
    if (parent && !parent.parent) p.sys = n.id.split('/').pop();
    if (n.instance) {
      const { mesh, index } = n.instance;
      if (!shown(mesh)) return null;
      const im = new THREE.Matrix4();
      mesh.getMatrixAt(index, im);
      p.leaf = leafOf(mesh, im);
      return p;
    }
    const mine = (owned.get(n) ?? []).filter((m) => !split.has(m));
    for (const c of n.children) { const q = make(c, p); if (q) p.children.push(q); }
    if (!p.children.length && mine.length === 1) { p.leaf = leafOf(mine[0]); return p; }
    // Meshes the node holds itself, beside any children: one leaf each.
    mine.forEach((m, i) => p.children.push({ id: `${n.id}/~${i}`, label: m.name ? labelOf(m.name).label : mine.length > 1 ? `${n.label}, piece ${i + 1}` : n.label, spread: 'stack', children: [], parent: p, leaf: leafOf(m) }));
    if (!p.children.length) return null;
    // A row of instances comes apart round its ring; anything else stacks.
    if (p.children.every((c) => c.leaf) && n.children.some((c) => c.instance)) p.spread = 'radial';
    return p;
  };
  return { root: make(tree, null)!, geos, mats };
}
