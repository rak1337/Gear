// The GX-4 illustration, built from the same parts list the physics uses. Every part becomes a
// named group so later chapters (anatomy, faults) can select, explode or highlight it.

import * as THREE from 'three';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { GEAR, MOTORS, PARTS, PROP, type Part, type PartGroup } from '../airframe/spec';
import type { Vec3 } from '../math/vec';
import {
  COLOR, blueDashed, blueThin, boldLine, ghostFill, ghostLine, hoverFill, inkLine, paperFill, selectFill, xrayFill, xrayLine,
  xraySelect,
} from './ink';
import { explodeOffset } from './explode';

export type RenderMode = 'line' | 'shaded' | 'xray';

// Shaded: what the parts are made of. Carbon structure, machined and anodised propulsion, a
// shrink-wrapped pack, white avionics housings, a black camera.
const SHADED: Record<PartGroup, THREE.MeshStandardMaterial> = {
  structure: new THREE.MeshStandardMaterial({ color: 0x23292f, roughness: 0.42, metalness: 0.15 }),
  propulsion: new THREE.MeshStandardMaterial({ color: 0x35557d, roughness: 0.32, metalness: 0.65 }),
  power: new THREE.MeshStandardMaterial({ color: 0xc8cdc2, roughness: 0.55 }),
  avionics: new THREE.MeshStandardMaterial({ color: 0xeef0ea, roughness: 0.5 }),
  payload: new THREE.MeshStandardMaterial({ color: 0x15191e, roughness: 0.22, metalness: 0.3 }),
};
/** Shaded, but pushed back while another part is selected. */
const SHADED_GHOST = Object.fromEntries(
  Object.entries(SHADED).map(([k, m]) => {
    const g = m.clone();
    g.transparent = true;
    g.opacity = 0.18;
    g.depthWrite = false;
    return [k, g];
  }),
) as Record<PartGroup, THREE.MeshStandardMaterial>;

function edges(geo: THREE.BufferGeometry, material: LineMaterial = inkLine, angle = 30) {
  const g = new LineSegmentsGeometry().fromEdgesGeometry(new THREE.EdgesGeometry(geo, angle));
  const l = new LineSegments2(g, material);
  l.computeLineDistances();
  return l;
}

function solid(geo: THREE.BufferGeometry, part: Part) {
  const mesh = new THREE.Mesh(geo, paperFill);
  mesh.userData.group = part.group;
  mesh.add(edges(geo));
  return mesh;
}

function cylinderBetween(a: Vec3, b: Vec3, r: number, part: Part, segments = 16) {
  const va = new THREE.Vector3(...a);
  const vb = new THREE.Vector3(...b);
  const dir = vb.clone().sub(va);
  const mesh = solid(new THREE.CylinderGeometry(r, r, dir.length(), segments), part);
  mesh.position.copy(va.clone().add(vb).multiplyScalar(0.5));
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  return mesh;
}

/** A disc lying in the body x-y plane (cylinders are built along y). */
function puck(r: number, h: number, at: Vec3, part: Part, segments = 24) {
  const mesh = solid(new THREE.CylinderGeometry(r, r, h, segments), part);
  mesh.rotation.x = Math.PI / 2;
  mesh.position.set(...at);
  return mesh;
}

function box(size: Vec3, at: Vec3, part: Part, yaw = 0) {
  const mesh = solid(new THREE.BoxGeometry(...size), part);
  mesh.position.set(...at);
  mesh.rotation.z = yaw;
  return mesh;
}

function polyline(points: THREE.Vector3[], material: LineMaterial) {
  const pos: number[] = [];
  for (let i = 0; i < points.length - 1; i++) pos.push(...points[i].toArray(), ...points[i + 1].toArray());
  const g = new LineSegmentsGeometry().setPositions(pos);
  const l = new LineSegments2(g, material);
  l.computeLineDistances();
  return l;
}

function circlePoints(r: number, from = 0, to = Math.PI * 2, n = 64) {
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0);
  });
}

export interface Rotor {
  group: THREE.Group;
  blades: THREE.Group;
  disc: THREE.Object3D;
  fill: THREE.MeshBasicMaterial;
  spin: 1 | -1;
}

export interface AirframeModel {
  /** Positioned at the CG; set its position and quaternion from the simulation. */
  root: THREE.Group;
  parts: Map<string, THREE.Group>;
  rotors: Rotor[];
  setMode(mode: RenderMode): void;
  /** Parts drawn as selected and as hovered; everything else is pushed back while one is selected. */
  setFocus(selected: Iterable<string> | null, hovered: Iterable<string> | null): void;
  /** 0 = assembled, 1 = fully exploded. */
  setExplode(f: number): void;
  /** Rotor discs and spin arrows: a flight diagram, not a part. */
  showDiscs(on: boolean): void;
  /** Colour a rotor disc for a fault: dead motor, damaged prop, or healthy. */
  markRotor(i: number, state: 'ok' | 'out' | 'damaged'): void;
  /** The part under a ray, or null. */
  pick(ray: THREE.Raycaster): string | null;
  /** rpm per rotor, and load as a fraction of maximum thrust. */
  update(rpm: number[], load: number[], dt: number): void;
}

export function buildAirframe(cg: Vec3): AirframeModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.set(-cg[0], -cg[1], -cg[2]);
  root.add(body);

  const parts = new Map<string, THREE.Group>();
  const byId = new Map(PARTS.map((p) => [p.id, p]));
  const group = (id: string) => {
    const g = new THREE.Group();
    g.name = id;
    parts.set(id, g);
    body.add(g);
    return { g, p: byId.get(id)! };
  };

  // Centre frame: two octagonal carbon plates with standoffs.
  {
    const { g, p } = group('frame');
    for (const z of [0.022, -0.022]) {
      const plate = puck(0.15, 0.005, [0, 0, z], p, 8);
      plate.rotation.y = Math.PI / 8;
      g.add(plate);
    }
    for (const [x, y] of [[0.09, 0.09], [0.09, -0.09], [-0.09, 0.09], [-0.09, -0.09]]) {
      g.add(cylinderBetween([x, y, -0.02], [x, y, 0.02], 0.005, p, 8));
    }
  }

  const rotors: Rotor[] = [];
  for (const m of MOTORS) {
    const [mx, my, mz] = m.pos;
    const r = Math.hypot(mx, my);
    const dir: Vec3 = [mx / r, my / r, 0];
    const at = (d: number, z = 0): Vec3 => [dir[0] * d, dir[1] * d, z];
    const yaw = Math.atan2(my, mx);

    {
      const { g, p } = group(`arm-${m.id}`);
      g.add(cylinderBetween(at(0.1), at(r - 0.03), 0.0125, p));
      g.add(box([0.06, 0.045, 0.03], at(r - 0.02, 0.0), p, yaw)); // motor clamp
    }
    {
      const { g, p } = group(`esc-${m.id}`);
      g.add(box([0.06, 0.028, 0.012], at(r * 0.62, -0.02), p, yaw));
    }
    {
      const { g, p } = group(`motor-${m.id}`);
      g.add(puck(0.033, 0.022, [mx, my, mz - 0.005], p));
      g.add(puck(0.036, 0.018, [mx, my, mz + 0.015], p)); // rotating bell
    }
    {
      const { g, p } = group(`prop-${m.id}`);
      const rotor = new THREE.Group();
      rotor.position.set(mx, my, mz + 0.035);
      g.add(rotor);

      const blades = new THREE.Group();
      blades.rotation.z = yaw + Math.PI / 2;
      const R = PROP.diameter / 2;
      for (const s of [1, -1]) {
        const blade = solid(new THREE.BoxGeometry(R - 0.02, 0.03, 0.004), p);
        blade.position.x = s * (R / 2 + 0.01);
        blade.rotation.x = s * 0.12; // blade pitch
        blades.add(blade);
      }
      blades.add(puck(0.016, 0.012, [0, 0, 0], p));
      rotor.add(blades);

      // Rotor disc and a spin-direction arrow, as quad diagrams draw them.
      const disc = new THREE.Group();
      disc.add(polyline(circlePoints(R), blueDashed));
      const a0 = yaw + (m.spin === 1 ? -0.6 : 0.6);
      const a1 = a0 + m.spin * 1.1;
      const arcR = R + 0.035;
      disc.add(polyline(circlePoints(arcR, a0, a1, 24), blueThin));
      const tip = new THREE.Vector3(Math.cos(a1) * arcR, Math.sin(a1) * arcR, 0);
      const back = a1 - m.spin * 0.12;
      disc.add(
        polyline([new THREE.Vector3(Math.cos(back) * (arcR + 0.02), Math.sin(back) * (arcR + 0.02), 0), tip,
          new THREE.Vector3(Math.cos(back) * (arcR - 0.02), Math.sin(back) * (arcR - 0.02), 0)], blueThin),
      );
      // Faint fill whose density follows the thrust the rotor is making.
      const fillMat = new THREE.MeshBasicMaterial({ color: COLOR.blue, transparent: true, opacity: 0, depthWrite: false });
      fillMat.userData.outlineParameters = { visible: false };
      const fill = new THREE.Mesh(new THREE.CircleGeometry(R, 64), fillMat);
      disc.add(fill);
      rotor.add(disc);
      rotors.push({ group: rotor, blades, disc, fill: fillMat, spin: m.spin });
    }
  }

  {
    const { g, p } = group('battery');
    g.add(box(p.size, p.pos, p));
    for (const x of [-0.05, 0.05]) g.add(box([0.02, 0.1, 0.075], [x, 0, p.pos[2]], p)); // straps
  }
  {
    const { g, p } = group('pdb');
    g.add(box([0.12, 0.12, 0.012], [0, 0, 0.031], p));
  }
  {
    const { g, p } = group('fc');
    g.add(box(p.size, [0, 0, 0.045], p));
  }
  {
    const { g, p } = group('gps');
    g.add(cylinderBetween([-0.1, 0, 0.025], [-0.1, 0, 0.25], 0.006, p, 8));
    g.add(puck(0.04, 0.016, [-0.1, 0, 0.258], p));
  }
  {
    const { g, p } = group('radio');
    g.add(box(p.size, [-0.07, 0, 0.045], p));
    g.add(cylinderBetween([-0.08, 0.015, 0.05], [-0.13, 0.08, 0.1], 0.002, p, 6));
    g.add(cylinderBetween([-0.08, -0.015, 0.05], [-0.13, -0.08, 0.1], 0.002, p, 6));
  }
  {
    const { g, p } = group('gear');
    const zs = -GEAR.height + 0.009;
    for (const y of [0.16, -0.16]) {
      g.add(cylinderBetween([-0.2, y, zs], [0.2, y, zs], 0.009, p, 12));
      for (const x of [0.1, -0.1]) g.add(cylinderBetween([x * 0.8, y * 0.4, -0.025], [x, y, zs], 0.007, p, 10));
    }
  }
  {
    const { g, p } = group('gimbal');
    g.add(box([0.03, 0.03, 0.05], [0.12, 0, -0.05], p)); // damper mount
    g.add(box([0.02, 0.11, 0.07], [0.1, 0, -0.11], p)); // yoke
    const ball = solid(new THREE.SphereGeometry(0.045, 20, 14), p);
    ball.position.set(0.13, 0, -0.13);
    g.add(ball);
    g.add(cylinderBetween([0.16, 0, -0.13], [0.185, 0, -0.13], 0.022, p, 20)); // lens
  }

  const meshes: THREE.Mesh[] = [];
  // LineSegments2 is also a Mesh, so select the solids by their tag rather than by type.
  root.traverse((o) => o instanceof THREE.Mesh && o.userData.group && meshes.push(o));
  for (const [id, g] of parts) g.traverse((o) => (o.userData.part = id));

  let mode: RenderMode = 'line';
  let selected = new Set<string>();
  let hovered = new Set<string>();
  function restyle() {
    const focus = selected.size > 0;
    for (const mesh of meshes) {
      const id = mesh.userData.part as string;
      const sel = selected.has(id), hov = hovered.has(id) && !sel, ghost = focus && !sel;
      const grp = mesh.userData.group as PartGroup;
      if (mode === 'shaded') mesh.material = ghost && !hov ? SHADED_GHOST[grp] : SHADED[grp];
      else if (mode === 'xray') mesh.material = sel ? xraySelect : xrayFill;
      else mesh.material = sel ? selectFill : hov ? hoverFill : ghost ? ghostFill : paperFill;
      for (const c of mesh.children) {
        c.visible = mode !== 'shaded';
        if (c instanceof LineSegments2) {
          c.material = sel ? boldLine : hov ? inkLine : ghost ? ghostLine : mode === 'xray' ? xrayLine : inkLine;
        }
      }
    }
  }
  const discs = rotors.map((r) => r.disc);

  return {
    root,
    parts,
    rotors,
    setMode(m) {
      mode = m;
      restyle();
    },
    setFocus(sel, hov) {
      selected = new Set(sel ?? []);
      hovered = new Set(hov ?? []);
      restyle();
    },
    setExplode(f) {
      for (const [id, g] of parts) g.position.set(...(explodeOffset(id).map((v) => v * f) as Vec3));
    },
    showDiscs(on) {
      for (const d of discs) d.visible = on;
    },
    markRotor(i, state) {
      const r = rotors[i];
      r.fill.color.set(state === 'ok' ? COLOR.blue : COLOR.warn);
      r.fill.userData.fault = state;
    },
    pick(ray) {
      const hit = ray.intersectObjects(meshes, false)[0];
      return hit ? (hit.object.userData.part as string) : null;
    },
    update(rpm, load, dt) {
      rotors.forEach((r, i) => {
        r.fill.opacity = r.fill.userData.fault === 'out' ? 0.35 : 0.03 + 0.14 * Math.min(1, load[i]);
        // Above ~300 rpm the eye sees a disc, not blades; draw it that way rather than strobe.
        const spinning = rpm[i] > 300;
        r.blades.visible = !spinning;
        if (!spinning) r.blades.rotation.z += r.spin * (rpm[i] / 60) * 2 * Math.PI * dt;
      });
    },
  };
}

