// Marks the picked part with a tinted copy drawn over it. The part's own material is never touched,
// because the view modes swap materials across the whole aircraft.

import * as THREE from 'three';

const shown = (o: THREE.Object3D | null): boolean => !o || (o.visible && shown(o.parent));

export function createHighlight(scene: THREE.Scene, root: THREE.Object3D, idOf: (o: THREE.Object3D) => string | null, allowed: () => boolean = () => true) {
  const group = new THREE.Group();
  scene.add(group);
  const tint = new THREE.MeshBasicMaterial({ color: 0x2f7de1, transparent: true, opacity: 0.24, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });

  return {
    group,
    /** Highlights every mesh that belongs to part `id`, or nothing. */
    set(id: string | null) {
      group.clear();
      if (!id) return;
      root.traverse((src) => {
        if (!(src instanceof THREE.Mesh) || idOf(src) !== id) return;
        const copy = src instanceof THREE.InstancedMesh ? new THREE.InstancedMesh(src.geometry, tint, src.count) : new THREE.Mesh(src.geometry, tint);
        if (copy instanceof THREE.InstancedMesh) copy.instanceMatrix = (src as THREE.InstancedMesh).instanceMatrix;
        // Shared, so the tint opens and closes with the nozzle petals.
        copy.morphTargetInfluences = src.morphTargetInfluences;
        copy.renderOrder = 5;
        copy.raycast = () => {};
        // The group sits after the aircraft in the scene, so the part has already moved this frame.
        copy.updateMatrixWorld = () => { copy.matrixWorld.copy(src.matrixWorld); copy.visible = allowed() && shown(src); };
        group.add(copy);
      });
    },
  };
}
