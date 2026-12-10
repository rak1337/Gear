// Open sea for the At sea view: a wide water plane lit by the same sky, its small waves a tiled normal
// map that drifts. Rendering only.

import * as THREE from 'three';

/** Wave normals from a sum of tiling sines, drawn once into a canvas. */
function waveNormals(): THREE.CanvasTexture {
  const S = 512;
  const h = new Float32Array(S * S);
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // Many short crossing waves of mixed lengths, so the tile does not read as a pattern.
  const waves = Array.from({ length: 40 }, () => {
    const kx = Math.round((rnd() - 0.5) * 48), ky = Math.round((rnd() - 0.5) * 48) || 2;
    return { kx, ky, a: 1 / Math.hypot(kx, ky) ** 1.3, ph: rnd() * Math.PI * 2 };
  });
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    let v = 0;
    for (const w of waves) v += w.a * Math.sin(((w.kx * x + w.ky * y) / S) * Math.PI * 2 + w.ph);
    h[y * S + x] = v;
  }
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const img = g.createImageData(S, S);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const at = (i: number, j: number) => h[((j + S) % S) * S + ((i + S) % S)];
    const dx = (at(x + 1, y) - at(x - 1, y)) * 9, dy = (at(x, y + 1) - at(x, y - 1)) * 9;
    const n = new THREE.Vector3(-dx, -dy, 1).normalize();
    const o = (y * S + x) * 4;
    img.data[o] = (n.x * 0.5 + 0.5) * 255;
    img.data[o + 1] = (n.y * 0.5 + 0.5) * 255;
    img.data[o + 2] = (n.z * 0.5 + 0.5) * 255;
    img.data[o + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export interface Sea {
  mesh: THREE.Mesh;
  update(dt: number): void;
}

export function buildSea(): Sea {
  const normalMap = waveNormals();
  normalMap.repeat.set(30, 30);
  const mat = new THREE.MeshStandardMaterial({ color: 0x1f2f38, roughness: 0.38, metalness: 0, normalMap, normalScale: new THREE.Vector2(0.3, 0.3) });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.name = 'sea';
  mesh.raycast = () => {};
  return {
    mesh,
    update(dt) {
      normalMap.offset.x += dt * 0.004;
      normalMap.offset.y += dt * 0.0025;
    },
  };
}
