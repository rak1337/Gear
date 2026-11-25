import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildAirframe } from '../src/model/airframe';
import { defaultMaterials } from '../src/model/materials';
import { buildPowerplant } from '../src/model/engine';
import { buildPartTree, labelOf, leafCount, walk, type PartNode } from '../src/model/teardown';
import { childOffsets, createExplode, totalOffset } from '../src/view/explode';
import { claim } from '../src/spec/f35b';

function setup() {
  const air = buildAirframe(defaultMaterials());
  const power = buildPowerplant();
  const scene = new THREE.Group();
  scene.add(air.root, power.root);
  scene.updateMatrixWorld(true);
  const tree = buildPartTree(air, power);
  return { air, power, scene, tree, nodes: [...walk(tree)] };
}
const find = (nodes: PartNode[], id: string) => {
  const n = nodes.find((x) => x.id === id);
  if (!n) throw new Error(`no node ${id}`);
  return n;
};

describe('parts tree', () => {
  it('owns every mesh of the aircraft and the engine', () => {
    const { scene, tree } = setup();
    const owned = new Set(createExplode(tree).meshes);
    const missing: string[] = [];
    scene.traverse((o) => {
      if (o instanceof THREE.Mesh && o.name !== 'plume' && !owned.has(o)) missing.push(`${o.parent?.name}/${o.name}`);
    });
    expect(missing).toEqual([]);
  });

  it('has unique ids and only known claims', () => {
    const { nodes } = setup();
    expect(new Set(nodes.map((n) => n.id)).size).toBe(nodes.length);
    for (const n of nodes) for (const id of n.claims ?? []) expect(() => claim(id), `${n.id}: ${id}`).not.toThrow();
  });

  it('goes down to single radar modules and single blades', () => {
    const { nodes } = setup();
    const radar = nodes.filter((n) => n.instance?.mesh.name === 'radarModules');
    expect(radar.length).toBe(claim('radarModules').si);
    const rotor = find(nodes, 'jet/propulsion/f135/fan/fan1/rotor');
    expect(rotor.children.length).toBeGreaterThan(10);
    expect(rotor.children.every((c) => c.instance && !c.children.length)).toBe(true);
    expect(leafCount(nodes[0])).toBeGreaterThan(2000);
  });

  it('labels sided parts in words', () => {
    expect(labelOf('bayDoor-stbd-in').label).toBe('Bay door (starboard, inboard)');
    expect(labelOf('noseWheel-port').label).toBe('Nose wheel (port)');
  });
});

describe('explode', () => {
  it('stacks coaxial parts along the thin axis and pushes the rest outward', () => {
    const parent = new THREE.Box3(new THREE.Vector3(-0.5, -2, -2), new THREE.Vector3(0.5, 2, 2));
    const disc = new THREE.Box3(new THREE.Vector3(-0.1, -1, -1), new THREE.Vector3(0.1, 1, 1));
    const ring = disc.clone();
    const tip = new THREE.Box3(new THREE.Vector3(-0.1, 1.5, -0.1), new THREE.Vector3(0.1, 2, 0.1));
    const [a, b, c] = childOffsets(parent, [disc, ring, tip]);
    expect(a.y).toBe(0); expect(a.z).toBe(0);
    expect(Math.abs(a.x - b.x)).toBeGreaterThan(0.2);
    expect(c.y).toBeGreaterThan(1);
  });

  it('adds offsets down the tree', () => {
    const p: PartNode = { id: 'p', label: 'p', objects: [], children: [], parent: null };
    const c: PartNode = { id: 'c', label: 'c', objects: [], children: [], parent: p };
    const own = new Map([[p, new THREE.Vector3(1, 0, 0)], [c, new THREE.Vector3(0, 2, 0)]]);
    expect(totalOffset(c, (n) => own.get(n)).toArray()).toEqual([1, 2, 0]);
  });

  it('moves a nested part by its own and its parents’ offsets, and puts everything back', () => {
    const { scene, tree, nodes } = setup();
    const x = createExplode(tree);
    const headrest = [...walk(find(nodes, 'jet/cockpit'))].find((n) => n.label === 'Headrest pad')!;
    const blade = find(nodes, 'jet/propulsion/f135/hpc/hpc3/rotor').children[4];
    const before = [headrest, blade].map((n) => x.box(n).getCenter(new THREE.Vector3()));
    const rows = new Map(x.meshes.filter((m) => m instanceof THREE.InstancedMesh).map((m) => [m, Float32Array.from((m as THREE.InstancedMesh).instanceMatrix.array)]));
    const positions = new Map<THREE.Object3D, THREE.Vector3>();
    scene.traverse((o) => positions.set(o, o.position.clone()));

    x.enter();
    x.breakApart(headrest);
    x.breakApart(blade.parent!);
    x.update(1, true);
    scene.updateMatrixWorld(true);
    [headrest, blade].forEach((n, i) => {
      const moved = x.box(n).getCenter(new THREE.Vector3()).sub(before[i]);
      // Every level on the way down has been pushed out of its parent.
      let levels = 0;
      for (let a = n.parent; a; a = a.parent) levels++;
      expect(levels).toBeGreaterThan(2);
      expect(moved.length(), n.id).toBeGreaterThan(0.1);
    });

    x.exit();
    scene.traverse((o) => expect(o.position.equals(positions.get(o)!), o.name).toBe(true));
    for (const [m, a] of rows) expect(Array.from((m as THREE.InstancedMesh).instanceMatrix.array)).toEqual(Array.from(a));
  });

  it('picks the outermost unbroken part, then deeper ones once broken', () => {
    const { tree, nodes } = setup();
    const x = createExplode(tree);
    const rotor = find(nodes, 'jet/propulsion/f135/fan/fan2/rotor');
    const mesh = rotor.objects[0];
    expect(x.partAt(mesh, 3)).toBe(tree);
    x.enter();
    x.breakApart(rotor);
    expect(x.partAt(mesh, 3)).toBe(rotor.children[3]);
    x.putBack(find(nodes, 'jet/propulsion'));
    expect(x.partAt(mesh, 3)!.id).toBe('jet/propulsion');
  });

  it('hides an instance without hiding its row', () => {
    const { tree, nodes } = setup();
    const x = createExplode(tree);
    const rotor = find(nodes, 'jet/propulsion/f135/fan/fan1/rotor');
    const mesh = rotor.objects[0] as THREE.InstancedMesh;
    x.enter();
    x.hide(rotor.children[0]);
    x.update(0.016);
    const m = new THREE.Matrix4();
    mesh.getMatrixAt(0, m);
    expect(m.determinant()).toBe(0);
    mesh.getMatrixAt(1, m);
    expect(m.determinant()).not.toBe(0);
    expect(mesh.visible).toBe(true);
  });
});
