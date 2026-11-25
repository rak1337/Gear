// Sensors: the AN/APG-81 array behind the radome and the six windows of the AN/AAQ-37 distributed
// aperture system. The module count and the number of DAS windows are published; the array's size
// and tilt, and where each window sits, are fitted (DETAIL.radar, DETAIL.das).

import * as THREE from 'three';
import { DETAIL, sectionAt, type DasWindow } from '../spec/geometry';
import { si } from '../spec/f35b';
import { bodyBottom, bodyHalfWidth, bodyTop } from './airframe';
import type { AirframeMaterials } from './materials';

const V = (s: number, y: number, z: number) => new THREE.Vector3(-s, y, z);

/** Centres of `n` tiles on a square lattice, filling a disc of radius `r` from the middle out. */
export function moduleLayout(n: number, r: number): [number, number][] {
  const d = r * Math.sqrt(Math.PI / n);
  const k = Math.ceil(r / d) + 2;
  const pts: [number, number][] = [];
  for (let i = -k; i <= k; i++) for (let j = -k; j <= k; j++) pts.push([(i + 0.5) * d, (j + 0.5) * d]);
  // Ties broken by angle, so the outermost ring fills evenly rather than by grid order.
  pts.sort((a, b) => Math.hypot(...a) - Math.hypot(...b) || Math.atan2(a[1], a[0]) - Math.atan2(b[1], b[0]));
  return pts.slice(0, n);
}

function radar(m: AirframeMaterials): THREE.Group {
  const r = DETAIL.radar, sec = sectionAt(r.s);
  const group = new THREE.Group();
  group.name = 'radar';
  group.position.copy(V(r.s, sec.c, 0));
  // Face, tilted back about the lateral axis: its normal (+x) leans up by the tilt.
  const face = new THREE.Group();
  face.name = 'radarFace';
  face.rotation.z = r.tilt;
  group.add(face);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(r.r, r.r, 0.03, 64).rotateZ(Math.PI / 2), m.radar);
  const back = new THREE.Mesh(new THREE.CylinderGeometry(r.r * 0.72, r.r * 0.6, 0.2, 40).rotateZ(Math.PI / 2), m.gear);
  back.position.x = -0.115;
  plate.name = 'radarPlate';
  back.name = 'radarBackplane';
  face.add(plate, back);
  // One tile per transmit/receive module, set into the face.
  const n = si('radarModules');
  const layout = moduleLayout(n, r.r - r.module);
  const tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.006, r.module, r.module), m.module, n);
  tiles.name = 'radarModules';
  const mat = new THREE.Matrix4();
  layout.forEach(([y, z], i) => tiles.setMatrixAt(i, mat.makeTranslation(0.016, y, z)));
  tiles.instanceMatrix.needsUpdate = true;
  tiles.computeBoundingSphere();
  face.add(tiles);
  return group;
}

/** Point on the skin for a window, and the outward normal there (by finite differences). */
function skinFrame(w: DasWindow): { p: THREE.Vector3; n: THREE.Vector3 } {
  const e = 0.01;
  let at: (a: number, b: number) => THREE.Vector3, a0: number, b0: number, out: THREE.Vector3;
  if (w.on === 'side') {
    const c = (s: number) => sectionAt(s).c;
    at = (s, y) => V(s, c(s) + y, w.side * bodyHalfWidth(s, c(s) + y));
    [a0, b0] = [w.s, w.y];
    out = new THREE.Vector3(0, 0, w.side);
  } else {
    const f = w.on === 'top' ? bodyTop : bodyBottom;
    at = (s, z) => V(s, f(s, z), z);
    [a0, b0] = [w.s, w.z];
    out = new THREE.Vector3(0, w.on === 'top' ? 1 : -1, 0);
  }
  const da = at(a0 + e, b0).sub(at(a0 - e, b0));
  const db = at(a0, b0 + e).sub(at(a0, b0 - e));
  const n = da.cross(db).normalize();
  if (n.dot(out) < 0) n.negate();
  return { p: at(a0, b0), n };
}

function das(m: AirframeMaterials): THREE.Group {
  const g = new THREE.Group();
  g.name = 'das';
  // Flat six-sided windows, as in photographs: faceted rather than domed, like the EOTS window.
  const geo = new THREE.CircleGeometry(DETAIL.das.r, 6);
  for (const w of DETAIL.das.windows) {
    const { p, n } = skinFrame(w);
    const mesh = new THREE.Mesh(geo, m.das);
    mesh.name = w.name;
    mesh.position.copy(p).addScaledVector(n, 0.004);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    g.add(mesh);
  }
  return g;
}

export function buildSensors(m: AirframeMaterials): THREE.Group {
  const g = new THREE.Group();
  g.name = 'sensors';
  g.add(radar(m), das(m));
  return g;
}
