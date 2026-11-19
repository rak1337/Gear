import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { buildAirframe } from '../src/model/airframe';
import { defaultMaterials } from '../src/model/materials';

const top = (o: THREE.Object3D) => {
  o.updateWorldMatrix(true, true);
  return new THREE.Box3().setFromObject(o).max.y;
};

describe('conversion doors', () => {
  it('open upward, above the spine, not into the fuselage', () => {
    const air = buildAirframe(defaultMaterials());
    const names = ['liftFanDoor', 'auxDoor-stbd', 'auxDoor-port'];
    const closed = names.map((n) => top(air.root.getObjectByName(n)!));
    air.setConversion(1);
    names.forEach((n, i) => {
      // An open door stands well clear of where it sat closed.
      expect(top(air.root.getObjectByName(n)!), n).toBeGreaterThan(closed[i] + 0.4);
    });
  });
});
