import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildAirframe } from '../src/model/airframe';
import { defaultMaterials } from '../src/model/materials';
import { buildPowerplant } from '../src/model/engine';
import { buildPartTree, walk } from '../src/model/teardown';
import { buildJet } from '../src/engine3d/jet';
import { leaves, walkParts } from '../src/engine3d/tree';

const air = buildAirframe(defaultMaterials());
const power = buildPowerplant();
const scene = new THREE.Group();
scene.add(air.root, power.root);
scene.updateMatrixWorld(true);
const tree = buildPartTree(air, power);
const S = 0.25;
const { root, geos, mats } = buildJet(tree, S);
const all = [...walkParts(root)];

/** Every mesh the take-apart view draws: visible, not an effect, one entry per instance. */
function drawn(): { box: THREE.Box3 }[] {
  const out: { box: THREE.Box3 }[] = [];
  const shown = (o: THREE.Object3D) => { for (let q: THREE.Object3D | null = o; q; q = q.parent) if (!q.visible) return false; return true; };
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.name === 'plume' || !shown(o)) return;
    if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
    if (o instanceof THREE.InstancedMesh) {
      const m = new THREE.Matrix4();
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); out.push({ box: o.geometry.boundingBox!.clone().applyMatrix4(m).applyMatrix4(o.matrixWorld) }); }
    } else out.push({ box: o.geometry.boundingBox!.clone().applyMatrix4(o.matrixWorld) });
  });
  return out;
}

describe('the jet as explorer parts', () => {
  it('keeps the take-apart tree’s top level, each as its own system', () => {
    expect(root.id).toBe('jet');
    expect(root.children.map((c) => c.id)).toEqual(tree.children.map((c) => c.id));
    for (const c of root.children) expect(c.sys, c.id).toBe(c.id.split('/').pop());
  });

  it('gives every part a unique id and a label, and every leaf a known shape and material', () => {
    const ids = new Set<string>();
    for (const p of all) {
      expect(ids.has(p.id), p.id).toBe(false);
      ids.add(p.id);
      expect(p.label.length, p.id).toBeGreaterThan(0);
      if (p.leaf) { expect(geos.has(p.leaf.geo), p.id).toBe(true); expect(mats[p.leaf.mat], p.id).toBeTruthy(); }
      else expect(p.children.length, p.id).toBeGreaterThan(0);
      for (const c of p.children) expect(c.parent).toBe(p);
    }
  });

  it('draws every visible mesh and every instance exactly once', () => {
    expect([...leaves(root)].length).toBe(drawn().length);
  });

  it('puts each part where the model has it, at the studio scale', () => {
    const src = drawn().map((d) => d.box);
    const S4 = new THREE.Matrix4().makeScale(S, S, S);
    const want = new THREE.Box3();
    for (const b of src) want.union(b.clone().applyMatrix4(S4));
    const got = new THREE.Box3();
    for (const p of leaves(root)) {
      const g = geos.get(p.leaf!.geo)!;
      if (!g.boundingBox) g.computeBoundingBox();
      got.union(g.boundingBox!.clone().applyMatrix4(p.leaf!.m));
    }
    expect(got.min.distanceTo(want.min)).toBeLessThan(1e-3);
    expect(got.max.distanceTo(want.max)).toBeLessThan(1e-3);
  });

  it('carries the claims of every part into its figures', () => {
    // Parts the model keeps hidden (the frames show only in the materials map) are left out.
    const draws = (n: (typeof tree)): boolean => n.objects.some((o) => { let v = false; o.traverseVisible((c) => { if (c instanceof THREE.Mesh) v = true; }); return v && o.parent!.visible; }) || n.children.some(draws) || !!n.instance;
    const withClaims = [...walk(tree)].filter((n) => n.claims?.length && draws(n));
    expect(withClaims.length).toBeGreaterThan(20);
    for (const n of withClaims) expect(all.find((p) => p.id === n.id)?.figs, n.id).toEqual(n.claims);
  });

  it('breaks the engine down to single blades', () => {
    const fan1 = all.find((p) => p.id === 'jet/propulsion/f135/fan/fan1/rotor')!;
    expect(fan1.children.length).toBeGreaterThan(10);
    expect(fan1.children.every((c) => !!c.leaf)).toBe(true);
  });
});

describe('morph targets', () => {
  it('bakes the current blend into a plain geometry the instanced view can draw', async () => {
    const { bakeMorphs } = await import('../src/engine3d/jet');
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 1, 0, 0, 0, 1, 0], 3));
    g.morphAttributes.position = [new THREE.Float32BufferAttribute([0, 0, 0, 1, 2, 0, 0, 1, 0], 3)];
    const b = bakeMorphs(g, [0.5]);
    expect(Object.keys(b.morphAttributes)).toEqual([]);
    expect([...b.getAttribute('position').array.slice(3, 6)]).toEqual([1, 1, 0]);
    expect(g.getAttribute('position').getY(1)).toBe(0);
  });

  it('leaves no morph targets in any shape the jet draws', () => {
    for (const [k, g] of geos) expect(Object.keys(g.morphAttributes).length, k).toBe(0);
  });
});

describe('the jet comes apart', () => {
  it('bursts the assemblies out from the middle and stacks the engine along its axis', async () => {
    const { restBoxes, spreads } = await import('../src/engine3d/explode');
    const boxes = restBoxes(root, geos), moves = spreads(root, boxes);
    expect(root.spread).toBe('burst');
    const L = boxes.get(root)!.getSize(new THREE.Vector3()).x;
    // No assembly is thrown further than the jet is long.
    for (const c of root.children) expect(moves.get(c)!.length(), c.id).toBeLessThan(L);
    const f135 = all.find((p) => p.id === 'jet/propulsion/f135')!;
    expect(f135.spread).toBe('stack');
  });
});
