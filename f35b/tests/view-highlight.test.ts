import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { createHighlight } from '../src/view/highlight';

const mesh = (name: string, at = 0) => {
  const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial());
  m.name = name; m.position.x = at;
  return m;
};

function setup() {
  const scene = new THREE.Scene(), craft = new THREE.Group(), wing = mesh('wing', 2), flap = mesh('flap', 1), fin = mesh('fin', -2);
  wing.add(flap); craft.add(wing, fin); scene.add(craft);
  const h = createHighlight(scene, craft, (o) => o.name);
  scene.updateMatrixWorld();
  return { scene, craft, wing, flap, fin, h };
}

describe('highlight of the picked part', () => {
  it('covers the picked part and not the parts attached to it', () => {
    const { h, wing } = setup();
    h.set('wing');
    expect(h.group.children).toHaveLength(1);
    expect((h.group.children[0] as THREE.Mesh).geometry).toBe(wing.geometry);
  });

  it('leaves the part’s own material alone', () => {
    const { h, wing } = setup(), before = wing.material;
    h.set('wing');
    expect(wing.material).toBe(before);
  });

  it('shows on skins whose faces are wound either way, as the aircraft’s are', () => {
    const { h } = setup();
    h.set('wing');
    expect(((h.group.children[0] as THREE.Mesh).material as THREE.Material).side).toBe(THREE.DoubleSide);
  });

  it('follows the part as it moves and hides with it', () => {
    const { h, scene, craft, wing } = setup();
    h.set('wing');
    wing.position.x = 7;
    scene.updateMatrixWorld();
    expect(h.group.children[0].matrixWorld.elements[12]).toBeCloseTo(7, 9);
    craft.visible = false;
    scene.updateMatrixWorld();
    expect(h.group.children[0].visible).toBe(false);
  });

  it('takes the shape of a part that morphs, as the nozzle petals do', () => {
    const { h, wing } = setup();
    wing.geometry.morphAttributes.position = [wing.geometry.getAttribute('position').clone()];
    wing.updateMorphTargets();
    h.set('wing');
    wing.morphTargetInfluences![0] = 0.6;
    expect((h.group.children[0] as THREE.Mesh).morphTargetInfluences).toEqual([0.6]);
  });

  it('clears, and never catches clicks meant for the aircraft', () => {
    const { h, scene } = setup();
    h.set('fin');
    scene.updateMatrixWorld();
    const ray = new THREE.Raycaster(new THREE.Vector3(-2, 0, 5), new THREE.Vector3(0, 0, -1));
    expect(ray.intersectObject(h.group, true)).toHaveLength(0);
    h.set(null);
    expect(h.group.children).toHaveLength(0);
  });
});
