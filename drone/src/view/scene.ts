// The drawing's surroundings: ground grid, datum marks under the craft, the setpoint, and the
// five standard views. Reads simulation state only.

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { COLOR, inkDashed, inkLine, inkThin } from './ink';
import { LineSegments2 } from 'three/examples/jsm/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/examples/jsm/lines/LineSegmentsGeometry.js';
import type { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

export type ViewName = 'iso' | 'front' | 'side' | 'top' | 'chase' | 'map';

export const VIEW_LABEL: Record<ViewName, string> = {
  iso: 'isometric view',
  front: 'front elevation',
  side: 'right side elevation',
  top: 'plan view',
  chase: 'chase view',
  map: 'site plan',
};

/** Camera offset from the craft in its yaw frame (x forward, y left, z up), m. */
const OFFSET: Record<ViewName, THREE.Vector3> = {
  iso: new THREE.Vector3(1.55, -1.9, 1.15),
  front: new THREE.Vector3(10, 0, 0),
  side: new THREE.Vector3(0, -10, 0),
  top: new THREE.Vector3(-0.001, 0, 10),
  chase: new THREE.Vector3(-3, 0, 1.1),
  map: new THREE.Vector3(-0.001, 0, 150),
};
const ORTHO: Record<ViewName, boolean> = { iso: false, front: true, side: true, top: true, chase: false, map: true };
/** The site plan shows this half-height, m, whatever the chapter's drawing scale. */
const MAP_HALF = 70;

function segments(pos: number[], material: LineMaterial) {
  const l = new LineSegments2(new LineSegmentsGeometry().setPositions(pos), material);
  l.computeLineDistances();
  return l;
}

/** Grid lines draped over the ground, centred on (cx, cy). Each line is cut every `sub` metres. */
function gridPositions(cx: number, cy: number, half: number, step: number, sub: number, ground: (x: number, y: number) => number) {
  const pos: number[] = [];
  const flat = sub >= 2 * half;
  for (let v = -half; v <= half + 1e-9; v += step) {
    for (let u = -half; u < half - 1e-9; u += flat ? 2 * half : sub) {
      const u1 = flat ? half : u + sub;
      const ax = cx + v, ay = cy + u, bx = cx + v, by = cy + u1;
      pos.push(ax, ay, ground(ax, ay), bx, by, ground(bx, by));
      const cx2 = cx + u, cy2 = cy + v, dx = cx + u1, dy = cy + v;
      pos.push(cx2, cy2, ground(cx2, cy2), dx, dy, ground(dx, dy));
    }
  }
  return new THREE.Float32BufferAttribute(pos, 3);
}

function gridLines(color: number) {
  return new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color }));
}

export class Stage {
  readonly scene = new THREE.Scene();
  readonly persp = new THREE.PerspectiveCamera(35, 1, 0.05, 400);
  readonly ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -400, 400);
  readonly controls: OrbitControls;
  camera: THREE.Camera = this.persp;
  view: ViewName = 'iso';
  /** Half the visible height in the orthographic views, m. */
  orthoHalf = 0.75;
  /** Half the width that must stay in view, m; narrow screens zoom out to keep it. 0 = no minimum. */
  minHalfWidth = 0;
  /** Flight marks: the drop line and the setpoint cross. Off on the bench. */
  marks = true;
  /** Ground height under a point; the grid and datum follow it. */
  groundAt: (x: number, y: number) => number = () => 0;
  private hilly = false;
  private fog = new THREE.Fog(COLOR.paper, 45, 240);
  private gridKey = '';
  private minor: THREE.LineSegments;
  private major: THREE.LineSegments;

  private grid = new THREE.Group();
  private datum = new THREE.Group();
  private drop: LineSegments2;
  private marker = new THREE.Group();
  private aspect = 1;
  private follow = new THREE.Vector3();

  constructor(dom: HTMLElement) {
    this.scene.background = new THREE.Color(COLOR.paper);
    this.scene.fog = this.fog;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa3a0, 1.8));
    const sun = new THREE.DirectionalLight(0xffffff, 1.6);
    sun.position.set(6, -4, 10);
    this.scene.add(sun);

    // Ground grid: 1 m minor, 5 m major. Rebuilt in 5 m jumps under the craft so it never ends,
    // and draped over the terrain where there is any.
    this.minor = gridLines(COLOR.grid);
    this.major = gridLines(COLOR.gridMajor);
    this.major.position.z = 0.002;
    this.grid.add(this.minor, this.major);
    this.scene.add(this.grid);

    // Datum under the craft: a ring and cross on the ground, joined to the CG by a dashed line.
    const ring: number[] = [];
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * Math.PI * 2, b = ((i + 1) / 64) * Math.PI * 2;
      ring.push(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0, Math.cos(b) * 0.3, Math.sin(b) * 0.3, 0);
    }
    this.datum.add(segments(ring, inkThin));
    this.datum.add(segments([-0.45, 0, 0, 0.45, 0, 0, 0, -0.45, 0, 0, 0.45, 0], inkThin));
    this.datum.position.z = 0.003;
    this.scene.add(this.datum);
    this.drop = segments([0, 0, 0, 0, 0, 1], inkDashed);
    this.scene.add(this.drop);

    // Setpoint: a small target cross in ink.
    this.marker.add(segments([-0.12, 0, 0, 0.12, 0, 0, 0, -0.12, 0, 0, 0.12, 0, 0, 0, -0.12, 0, 0, 0.12], inkLine));
    this.scene.add(this.marker);

    this.controls = new OrbitControls(this.persp, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.minDistance = 1;
    this.controls.maxDistance = 200;
  }

  /** Swap the ground the grid lies on. */
  setGround(groundAt: (x: number, y: number) => number, hilly: boolean) {
    this.groundAt = groundAt;
    this.hilly = hilly;
    this.gridKey = '';
  }

  private rebuildGrid(cx: number, cy: number) {
    const key = `${cx},${cy},${this.hilly}`;
    if (key === this.gridKey) return;
    this.gridKey = key;
    const g = this.groundAt;
    // Fine grid near the craft; the 5 m grid reaches out far enough for the site plan.
    this.minor.geometry.setAttribute('position', gridPositions(cx, cy, 30, 1, this.hilly ? 2 : 1e9, g));
    this.major.geometry.setAttribute('position', gridPositions(cx, cy, 150, 5, this.hilly ? 5 : 1e9, g));
    this.minor.geometry.computeBoundingSphere();
    this.major.geometry.computeBoundingSphere();
  }

  resize(w: number, h: number) {
    this.aspect = w / h;
    this.persp.aspect = this.aspect;
    this.persp.updateProjectionMatrix();
    this.updateOrtho();
  }

  /** How far to zoom out so minHalfWidth fits a narrow viewport. */
  private get fit() {
    return Math.max(1, this.minHalfWidth / (this.half * this.aspect));
  }

  private get half() {
    return this.view === 'map' ? MAP_HALF : this.orthoHalf;
  }

  private updateOrtho() {
    const h = this.half * this.fit;
    Object.assign(this.ortho, { left: -h * this.aspect, right: h * this.aspect, top: h, bottom: -h });
    this.ortho.updateProjectionMatrix();
  }

  setView(view: ViewName, target: THREE.Vector3, yaw: number) {
    this.view = view;
    const cam = ORTHO[view] ? this.ortho : this.persp;
    this.camera = cam;
    this.controls.object = cam;
    this.ortho.zoom = 1;
    this.updateOrtho();
    this.controls.target.copy(target);
    const turn = view === 'map' ? 0 : yaw;
    cam.position.copy(target).add(OFFSET[view].clone().multiplyScalar(this.fit).applyAxisAngle(new THREE.Vector3(0, 0, 1), turn));
    // The site plan is a plan: no fog, every part of the site equally clear.
    this.scene.fog = view === 'map' ? null : this.fog;
    if (view === 'map') cam.up.set(0, 1, 0);
    else cam.up.set(0, 0, 1);
    cam.lookAt(target);
    this.controls.enableRotate = view === 'iso';
    this.follow.copy(target);
    this.controls.update();
  }

  /** Called every frame with the CG position, yaw and setpoint. */
  update(pos: THREE.Vector3, yaw: number, setpoint: THREE.Vector3, restHeight: number) {
    // Follow translation without fighting the user's orbit.
    const delta = pos.clone().sub(this.follow);
    this.follow.copy(pos);
    this.controls.target.add(delta);
    this.camera.position.add(delta);
    if (this.view === 'chase') {
      const want = pos.clone().add(OFFSET.chase.clone().applyAxisAngle(new THREE.Vector3(0, 0, 1), yaw));
      this.camera.position.lerp(want, 0.08);
      this.controls.target.copy(pos);
    }
    this.controls.update();

    this.rebuildGrid(Math.round(pos.x / 5) * 5, Math.round(pos.y / 5) * 5);
    const ground = this.groundAt(pos.x, pos.y);
    this.datum.position.set(pos.x, pos.y, ground + 0.003);
    const h = Math.max(ground, pos.z - 0.05);
    // Rebuilt rather than scaled, so the dashes keep their length.
    this.drop.geometry.setPositions([pos.x, pos.y, ground, pos.x, pos.y, h]);
    this.drop.computeLineDistances();
    this.drop.visible = this.marks && pos.z > ground + restHeight + 0.3;
    this.marker.position.set(setpoint.x, setpoint.y, Math.max(setpoint.z, this.groundAt(setpoint.x, setpoint.y) + restHeight));
    this.marker.visible = this.marks && setpoint.distanceTo(pos) > 0.3;
  }

  /** World metres per screen pixel at the target, for the scale bar. */
  metresPerPixel(heightPx: number) {
    if (this.camera === this.ortho) return (2 * this.half * this.fit) / this.ortho.zoom / heightPx;
    const d = this.persp.position.distanceTo(this.controls.target);
    return (2 * d * Math.tan(THREE.MathUtils.degToRad(this.persp.fov / 2))) / heightPx;
  }
}
