// Keeping it flying: the scene pieces for the Upkeep view. Panel outlines on the skin, door labels,
// the engine trailer, and the F135 as three module copies that are faded across to the trailer and
// split on it. main.ts owns the jet's doors and the camera; this file only draws.

import * as THREE from 'three';
import { PANELS, DETAIL, LAYOUT, sectionAt, type SkinPanel } from '../spec/geometry';
import { bodyBottom, bodyHalfWidth, bodyTop } from '../model/airframe';
import { ENGINE } from '../model/engine';
import { TRAILER, DOOR_LABELS, type EngineModule, type EngineStep, type Task } from '../spec/upkeep';
import { engineLength, moduleRanges, modulePose, trailerCentre } from '../model/upkeep';
import { KEY } from './maps';

const MODULE_NAME: Record<EngineModule, string> = { fan: 'Fan', power: 'Power module', augmentor: 'Augmentor' };
const MODULE_KEY = { fan: 'fanModule', power: 'powerModule', augmentor: 'augmentor' } as const;

/** Panels that are separate moving doors on the model (they open, so an outline would be left
 *  hanging): the lift fan and auxiliary inlet frames, the weapons bay doors and the gear doors. */
const isDoor = (p: SkinPanel) => p.face === 1
  ? p.s0 >= DETAIL.liftDoor.s0 - 0.05 && p.s1 <= LAYOUT.auxInlet.s1 + 0.05
  : p.face === -1 && (p.s0 === DETAIL.bay.s0 || p.s0 === DETAIL.mainGearDoor.s0 || p.s1 <= LAYOUT.noseGear.s + 1);

export interface UpkeepScene {
  group: THREE.Group;
  /** Show or hide; on entry the panel outlines are built against the shut jet. */
  show(on: boolean): void;
  update(dt: number, task: Task, step: EngineStep, camera: THREE.Camera, canvas: HTMLCanvasElement, reduced: boolean): void;
}

export function buildUpkeep(scene: THREE.Scene, airframe: THREE.Object3D, engine: THREE.Object3D): UpkeepScene {
  const group = new THREE.Group();
  group.name = 'upkeep';
  group.visible = false;
  scene.add(group);

  // --- Panel outlines, lying just off the skin.
  const panels = new THREE.Group();
  group.add(panels);
  const lineMat = new THREE.LineBasicMaterial({ color: KEY.access.hex, transparent: true, opacity: 0.95, depthWrite: false });
  const wings: THREE.Mesh[] = [];
  const ray = new THREE.Raycaster();
  function wingTop(s: number, z: number): number | null {
    ray.set(new THREE.Vector3(-s, 10, z), new THREE.Vector3(0, -1, 0));
    const hit = ray.intersectObjects(wings, false)[0];
    return hit ? hit.point.y : null;
  }
  function outline(p: SkinPanel): THREE.Vector3[] {
    const n = 12, pts: [number, number][] = [];
    for (let i = 0; i < n; i++) pts.push([p.s0 + ((p.s1 - p.s0) * i) / n, p.a0]);
    for (let i = 0; i < n; i++) pts.push([p.s1, p.a0 + ((p.a1 - p.a0) * i) / n]);
    for (let i = 0; i < n; i++) pts.push([p.s1 - ((p.s1 - p.s0) * i) / n, p.a1]);
    for (let i = 0; i < n; i++) pts.push([p.s0, p.a1 - ((p.a1 - p.a0) * i) / n]);
    const off = 0.012;
    return pts.flatMap(([s, a]): THREE.Vector3[] => {
      if (p.face === 0) {
        const z = bodyHalfWidth(s, a) + off;
        return [new THREE.Vector3(-s, a, z)];
      }
      if (p.face === -1) return [new THREE.Vector3(-s, bodyBottom(s, a) - off, a)];
      // On the body, or on the wing where it stands above the body near its root.
      const body = Math.abs(a) < sectionAt(s).w ? bodyTop(s, a) : null, wing = wingTop(s, a);
      const y = body === null ? wing : wing === null ? body : Math.max(body, wing);
      return y === null ? [] : [new THREE.Vector3(-s, y + off, a)];
    });
  }
  let built = false;
  function buildPanels() {
    airframe.updateMatrixWorld(true);
    airframe.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (let a: THREE.Object3D | null = o; a && a !== airframe; a = a.parent) if (/^wing/.test(a.name)) { wings.push(o); return; }
    });
    for (const p of PANELS) {
      if (isDoor(p)) continue;
      const sides = p.face === 0 ? [1, -1] : [1];
      for (const k of sides) {
        const pts = outline(p).map((v) => v.clone().setZ(v.z * k));
        if (pts.length < 8) continue;
        const l = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts), lineMat);
        l.renderOrder = 2;
        panels.add(l);
      }
    }
    built = true;
  }

  // --- The trailer: a low deck on four wheels with a cradle, drawn to carry the engine (claim
  // engineAsDrawn), with a tow bar toward the nose.
  const t = TRAILER, c = trailerCentre();
  const trailer = new THREE.Group();
  trailer.position.set(c.x, 0, c.z);
  const yellow = new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.3, roughness: 0.55 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2a2c2e, metalness: 0.2, roughness: 0.8 });
  const rail = (len: number, z: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(len, 0.12, 0.12), yellow);
    m.position.set(0, t.deckY, z);
    return m;
  };
  trailer.add(rail(t.length, t.width / 2 - 0.06), rail(t.length, -t.width / 2 + 0.06));
  for (const x of [-t.length / 2 + 0.2, -t.length / 6, t.length / 6, t.length / 2 - 0.2]) {
    const cross = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, t.width), yellow);
    cross.position.set(x, t.deckY, 0);
    trailer.add(cross);
  }
  // Cradle saddles under the engine, from the deck up to where its casing rests.
  const r = ENGINE.maxR;
  for (const x of [-t.length / 3, 0, t.length / 3]) {
    const h = t.cradleY - t.deckY + 0.12;
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, h, r * 1.3), yellow);
    post.position.set(x, t.deckY + h / 2, 0);
    trailer.add(post);
  }
  for (const x of [-t.length / 2 + 0.55, t.length / 2 - 0.55]) for (const z of [t.width / 2, -t.width / 2]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(t.wheelR, t.wheelR, 0.16, 24), dark);
    w.rotation.x = Math.PI / 2;
    w.position.set(x, t.wheelR, z);
    trailer.add(w);
  }
  const bar = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.07, 0.07), yellow);
  bar.position.set(t.length / 2 + 0.7, t.deckY - 0.05, 0);
  trailer.add(bar);
  trailer.traverse((o) => { if (o instanceof THREE.Mesh) { o.castShadow = o.receiveShadow = true; o.raycast = () => {}; } });
  group.add(trailer);

  // --- The engine as three module copies, each clipped to its own length and tinted by its key
  // colour. Clipping planes are in world space and follow each copy.
  const L = engineLength();
  const mods = moduleRanges().map((m) => {
    const copy = engine.clone(true);
    copy.visible = true;
    const planes = [new THREE.Plane(new THREE.Vector3(1, 0, 0), 0), new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0)];
    const tint = new THREE.Color(KEY[MODULE_KEY[m.id]].hex);
    const mats: THREE.MeshStandardMaterial[] = [];
    copy.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const src = o.material as THREE.MeshStandardMaterial;
      const mat = src.clone();
      mat.clippingPlanes = planes;
      mat.clipShadows = true;
      // Colour only: an emissive tint blooms into a haze around the engine.
      mat.color.lerp(tint, 0.55);
      mat.transparent = false;
      mats.push(mat);
      o.material = mat;
      o.castShadow = true;
      o.raycast = () => {};
    });
    group.add(copy);
    const el = document.createElement('div');
    el.className = 'build-label';
    el.style.setProperty('--key', `#${KEY[MODULE_KEY[m.id]].hex.toString(16).padStart(6, '0')}`);
    el.innerHTML = '<span class="title"></span>';
    el.querySelector('.title')!.textContent = MODULE_NAME[m.id];
    return { ...m, copy, planes, mats, el, pose: { dx: 0, dy: 0, dz: 0 } };
  });
  const home = engine.position.clone();
  // Where the engine was, once it is out: a faint envelope at the published maximum diameter.
  const ghost = new THREE.Mesh(
    new THREE.CylinderGeometry(r, r, L, 48, 1, true).rotateZ(Math.PI / 2).translate(-L / 2, 0, 0),
    new THREE.MeshBasicMaterial({ color: KEY.access.hex, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
  );
  ghost.position.copy(home);
  ghost.raycast = () => {};
  group.add(ghost);

  // --- Labels.
  const layer = document.createElement('div');
  layer.className = 'build-labels';
  layer.hidden = true;
  document.body.append(layer);
  const doorEls = (Object.values(DOOR_LABELS)).map((d) => {
    const el = document.createElement('div');
    el.className = 'build-label';
    el.style.setProperty('--key', `#${KEY.access.hex.toString(16).padStart(6, '0')}`);
    el.innerHTML = '<span class="title"></span>';
    el.querySelector('.title')!.textContent = d.label;
    layer.append(el);
    return { el, d };
  });
  const doorAnchor = (s: number, which: string) => which === 'Weapons bays'
    ? new THREE.Vector3(-s, bodyBottom(s, 0), 1.0)
    : new THREE.Vector3(-s, bodyTop(s, 0) + (which === 'Lift fan doors' ? 1.05 : 0.75), 0);
  const doorAnchors = doorEls.map(({ d }) => doorAnchor(d.s, d.label));
  for (const m of mods) layer.append(m.el);

  // Fade state: the engine crosses between the jet and the trailer by fading out and back in, with no
  // route drawn (claim engineAsDrawn).
  let fade = 1, shownStep: EngineStep = 'in', first = true, see = false;
  const lp = new THREE.Vector3();
  function place(el: HTMLElement, p: THREE.Vector3, camera: THREE.Camera, rect: DOMRect, below = false) {
    lp.copy(p).project(camera);
    el.hidden = lp.z > 1 || Math.abs(lp.x) > 1.05 || Math.abs(lp.y) > 1.05;
    const x = rect.left + ((lp.x + 1) / 2) * rect.width, y = rect.top + ((1 - lp.y) / 2) * rect.height;
    el.style.transform = `translate(${x}px, ${y}px) translate(-50%, ${below ? '0' : '-100%'})`;
  }

  return {
    group,
    show(on) {
      if (on && !built) buildPanels();
      first = true;
      group.visible = on;
      layer.hidden = !on;
      engine.visible = !on;
    },
    update(dt, task, step, camera, canvas, reduced) {
      const engineTask = task === 'engine';
      panels.visible = task === 'panels';
      trailer.visible = engineTask;
      for (const { el } of doorEls) el.hidden = task !== 'panels';
      const rect = canvas.getBoundingClientRect();
      if (task === 'panels') doorEls.forEach(({ el }, i) => place(el, doorAnchors[i], camera, rect));
      // Engine: fade out, jump between the jet and the trailer, fade in. Between trailer and modules
      // the modules slide along the trailer.
      let snap = first;
      if (first) { shownStep = step; fade = 1; first = false; }
      if ((shownStep === 'in') !== (step === 'in')) {
        fade = reduced ? 0 : Math.max(0, fade - dt / 0.5);
        if (fade === 0) { shownStep = step; snap = true; }
      } else {
        shownStep = step;
        fade = reduced ? 1 : Math.min(1, fade + dt / 0.5);
      }
      const clear = fade < 0.99;
      const resort = clear !== see;
      see = clear;
      ghost.visible = engineTask && shownStep !== 'in';
      for (const m of mods) {
        m.copy.visible = engineTask;
        m.el.hidden = !engineTask || fade < 0.5;
        if (!engineTask) continue;
        const want = modulePose(shownStep, m.id);
        const k = reduced ? 1 : Math.min(1, dt * 3);
        if (snap || shownStep === 'in') Object.assign(m.pose, want);
        else for (const a of ['dx', 'dy', 'dz'] as const) m.pose[a] += (want[a] - m.pose[a]) * k;
        m.copy.position.set(home.x + m.pose.dx, home.y + m.pose.dy, home.z + m.pose.dz);
        // Keep x between the module's ends: the face is at copy.x, offsets run aft as −x.
        const fx = m.copy.position.x;
        m.planes[0].constant = -(fx - m.x1);
        m.planes[1].constant = fx - m.x0;
        for (const mat of m.mats) {
          mat.opacity = fade;
          if (resort) { mat.transparent = clear; mat.depthWrite = !clear; mat.needsUpdate = true; }
        }
        place(m.el, lp.set(fx - (m.x0 + m.x1) / 2, m.copy.position.y + r + 0.25, m.copy.position.z), camera, rect);
      }
    },
  };
}
