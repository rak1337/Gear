// Structure for the materials map: the fuselage frames, drawn as rings just inside the skin at the
// panel seams (FRAMES), and who builds each part (claim workshare). Which frames are titanium and
// which aluminium is not public (claim bulkheads), so they share one material.

import * as THREE from 'three';
import { FRAMES, sectionAt } from '../spec/geometry';
import { bodyBottom, bodyTop } from './airframe';

const V = (s: number, y: number, z: number) => new THREE.Vector3(-s, y, z);

/** Points round the fuselage section at s, `inset` metres inside the skin. The thin shelf under the
 *  chine is left out: the frame follows the main body. */
export function frameOutline(s: number, inset: number, n = 24): THREE.Vector3[] {
  const sec = sectionAt(s), wb = sec.wb;
  const raw: [number, number][] = [];
  for (let i = 0; i <= n; i++) { const z = wb * (1 - (2 * i) / n); raw.push([z, bodyTop(s, z, sec)]); }
  for (let i = 1; i < n; i++) { const z = -wb * (1 - (2 * i) / n); raw.push([z, bodyBottom(s, z, sec)]); }
  const yc = (bodyTop(s, 0, sec) + bodyBottom(s, 0, sec)) / 2;
  return raw.map(([z, y]) => {
    const d = Math.hypot(z, y - yc) || 1;
    const k = Math.max(0, 1 - inset / d);
    return V(s, yc + (y - yc) * k, z * k);
  });
}

export function buildFrames(material: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  g.name = 'frames';
  for (const s of FRAMES) {
    const curve = new THREE.CatmullRomCurve3(frameOutline(s, 0.035), true, 'centripetal');
    const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, 0.018, 6, true), material);
    mesh.name = `frame-${s}`;
    g.add(mesh);
  }
  g.visible = false;
  return g;
}
