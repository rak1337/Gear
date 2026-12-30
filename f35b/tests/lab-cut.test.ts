import { expect, it } from 'vitest';
import * as THREE from 'three';
import { cloneCut } from '../src/lab/scene';

it('a tinted copy of a cut material opens and closes with the cut', () => {
  const cut = [new THREE.Plane()];
  const copy = cloneCut(new THREE.MeshStandardMaterial({ clippingPlanes: cut }));
  cut.length = 0;
  expect(copy.clippingPlanes).toHaveLength(0);
  cut.length = 1;
  expect(copy.clippingPlanes).toHaveLength(1);
});
