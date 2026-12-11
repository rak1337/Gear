// The engine explorer's renderer: every leaf of the part tree is one instance of a shared mesh, so
// over a thousand parts draw in a few dozen calls. Four looks share the same instances: studio
// metal, X-ray ghosts, a blueprint, and a quarter cutaway.

import * as THREE from 'three';
import { isDark } from '../view/theme';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LOW_END } from '../view/quality';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { leaves, spoolOf, systemOf, walkParts, type Mat, type Part, type System } from './tree';
import { offsets, restBoxes, spreads } from './explode';

export type Look = 'showcase' | 'xray' | 'blueprint' | 'cutaway';

const ORANGE = new THREE.Color(0xff6a1a), HOVER = new THREE.Color(0x9cc2ff), WHITE = new THREE.Color(1, 1, 1);
const BP_FILL = new THREE.Color(0x2c63a8), BP_SEL = new THREE.Color(0xff8a3a), BP_HOVER = new THREE.Color(0x4f86c9);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

/** Shared by every solid material: whether back faces show as cut faces, and their colour. */
const cut = { cutOn: { value: 0 }, cutColor: { value: new THREE.Color(0xf08a3c) } };
const planes = [new THREE.Plane(new THREE.Vector3(0, -1, 0), 0), new THREE.Plane(new THREE.Vector3(0, 0, -1), 0)];

/** Back faces that show through the cut are painted as hatched section faces. */
function cutFaces<M extends THREE.Material>(m: M): M {
  m.side = THREE.DoubleSide;
  m.clipIntersection = true;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, cut);
    s.fragmentShader = 'uniform float cutOn;\nuniform vec3 cutColor;\n' + s.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>
      if (!gl_FrontFacing && cutOn > 0.5) {
        float h = step(0.72, fract((gl_FragCoord.x + gl_FragCoord.y) / 9.0));
        gl_FragColor = vec4(mix(cutColor, cutColor * 0.72, h), 1.0);
      }`);
  };
  m.customProgramCacheKey = () => 'cut';
  return m;
}

/** A studio material for a builder's own parts: plain PBR with cut faces, optionally see-through. */
export function studioMaterial(o: { color: THREE.ColorRepresentation; metalness: number; roughness: number; opacity?: number }): THREE.Material {
  const m = cutFaces(new THREE.MeshStandardMaterial({ color: o.color, metalness: o.metalness, roughness: o.roughness }));
  if (o.opacity !== undefined && o.opacity < 1) Object.assign(m, { transparent: true, opacity: o.opacity, depthWrite: false });
  return m;
}

function studio(): Record<Mat, THREE.Material> {
  const std = (color: number, metalness: number, roughness: number) => cutFaces(new THREE.MeshStandardMaterial({ color, metalness, roughness }));
  return {
    titanium: std(0xd2d4d6, 1, 0.3),
    nickel: std(0xa7a49f, 1, 0.38),
    case: std(0xe9ebee, 0.25, 0.5),
    steel: std(0x8d9196, 1, 0.34),
    chrome: std(0xe8eaec, 1, 0.12),
    cage: std(0xc08a48, 0.9, 0.35),
    shaft: std(0x7c8389, 1, 0.3),
    spinner: std(0x2a2f35, 0.4, 0.35),
    tbc: std(0xe7e1d6, 0, 0.72),
    hot: std(0xa07c5c, 1, 0.42),
  };
}

/** A blue fresnel shell: bright at grazing angles, almost clear face-on. */
function ghost(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(0x3d7cf0) }, opacity: { value: 0.2 } },
    vertexShader: `#include <common>
      #include <clipping_planes_pars_vertex>
      varying vec3 vN; varying vec3 vV;
      void main() {
        vec4 p = vec4(position, 1.0); vec3 n = normal;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
        #endif
        vec4 mvPosition = modelViewMatrix * p;
        vN = normalize(normalMatrix * n); vV = -mvPosition.xyz;
        gl_Position = projectionMatrix * mvPosition;
        #include <clipping_planes_vertex>
      }`,
    fragmentShader: `#include <common>
      #include <clipping_planes_pars_fragment>
      uniform vec3 color; uniform float opacity;
      varying vec3 vN; varying vec3 vV;
      void main() {
        #include <clipping_planes_fragment>
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.2);
        gl_FragColor = vec4(color, opacity * (0.02 + 0.98 * f));
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide, clipping: true, clipIntersection: true,
  });
}

/** Outlines from jumps in surface normal and depth, drawn over the frame. */
function edgePass() {
  return new THREE.ShaderMaterial({
    uniforms: { tN: { value: null }, tD: { value: null }, px: { value: new THREE.Vector2() }, near: { value: 0.01 }, far: { value: 50 }, color: { value: new THREE.Color() }, strength: { value: 0.4 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `#include <packing>
      uniform sampler2D tN; uniform sampler2D tD; uniform vec2 px; uniform float near; uniform float far;
      uniform vec3 color; uniform float strength; varying vec2 vUv;
      float z(vec2 uv) { return -perspectiveDepthToViewZ(texture2D(tD, uv).x, near, far); }
      vec3 n(vec2 uv) { return texture2D(tN, uv).xyz; }
      void main() {
        vec2 a = vec2(px.x, 0.0), b = vec2(0.0, px.y);
        vec3 gx = n(vUv + a) - n(vUv - a), gy = n(vUv + b) - n(vUv - b);
        float z0 = z(vUv);
        float dz = abs(z(vUv + a) + z(vUv - a) + z(vUv + b) + z(vUv - b) - 4.0 * z0) / max(z0, 1e-3);
        float e = clamp(length(gx) + length(gy), 0.0, 1.0) * 0.9 + smoothstep(0.015, 0.06, dz);
        gl_FragColor = vec4(color, clamp(e, 0.0, 1.0) * strength);
      }`,
    transparent: true, depthTest: false, depthWrite: false,
  });
}

interface Group { solid: THREE.InstancedMesh; ghost: THREE.InstancedMesh; mat: Mat; parts: Part[] }

export class EngineScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(28, 1, 0.02, 60);
  readonly controls: OrbitControls;
  private scene = new THREE.Scene();
  private groups: Group[] = [];
  private where = new Map<Part, { g: Group; i: number }>();
  private boxes: Map<Part, THREE.Box3>;
  private moves: Map<Part, THREE.Vector3>;
  private openNow = new Map<Part, number>();
  private openGoal = new Set<Part>();
  /** Spinning parts and how fast each turns, as a multiple of the base rate. */
  private spinning = new Map<Part, number>();
  private studio: Record<Mat, THREE.Material>;
  private blue = cutFaces(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  private ghostMat = ghost();
  private normalMat = cutFaces(new THREE.MeshNormalMaterial());
  private edges = edgePass();
  private quad: THREE.Mesh;
  private quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private rtN: THREE.WebGLRenderTarget;
  private ground: THREE.Mesh;
  private key: THREE.DirectionalLight;
  private look: Look = 'showcase';
  private sel: Part | null = null;
  private hov: Part | null = null;
  private iso: Part | null = null;
  private sys: System | null = null;
  private scale = 1;
  private inset = 0;
  private insetGoal = 0;
  private phi = 0;
  private spin = false;
  private dirty = true;
  private goal: { target: THREE.Vector3; dist: number } | null = null;
  private ray = new THREE.Raycaster();

  constructor(readonly canvas: HTMLCanvasElement, readonly root: Part, geos: Map<string, THREE.BufferGeometry>, o: {
    /** Spin rate of each spool, as a multiple of the base rate. */
    rates?: Record<'lp' | 'hp', number>;
    /** Materials for keys the studio set does not have. */
    mats?: Record<string, THREE.Material>;
  } = {}) {
    const rates = o.rates ?? { lp: 1, hp: 1 };
    this.studio = { ...studio(), ...o.mats };
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true }));
    r.setPixelRatio(Math.min(devicePixelRatio, LOW_END ? 1.5 : 2));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFSoftShadowMap;
    r.localClippingEnabled = true;
    r.autoClear = false;
    const pm = new THREE.PMREMGenerator(r);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.9;

    this.key = new THREE.DirectionalLight(0xffffff, 1.6);
    this.key.position.set(-1.2, 4, 2);
    this.key.castShadow = true;
    this.key.shadow.mapSize.setScalar(LOW_END ? 1024 : 2048);
    Object.assign(this.key.shadow.camera, { left: -6, right: 6, top: 6, bottom: -6, near: 0.5, far: 16 });
    this.key.shadow.radius = 6;
    this.key.shadow.bias = -0.0004;
    this.scene.add(this.key, new THREE.HemisphereLight(0xffffff, 0xc9ced3, 0.6));
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.16 }));
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.ground.layers.set(2);
    this.scene.add(this.ground);

    // One solid and one ghost mesh per shape and material.
    const by = new Map<string, Part[]>();
    for (const p of leaves(root)) { const k = `${p.leaf!.geo}|${p.leaf!.mat}`; by.set(k, [...(by.get(k) ?? []), p]); }
    for (const [k, ps] of by) {
      const g = geos.get(k.split('|')[0])!, mat = ps[0].leaf!.mat;
      const solid = new THREE.InstancedMesh(g, this.studio[mat], ps.length), gh = new THREE.InstancedMesh(g, this.ghostMat, ps.length);
      solid.castShadow = solid.receiveShadow = true;
      gh.layers.set(1);
      for (const m of [solid, gh]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.scene.add(m); }
      solid.setColorAt(0, WHITE);
      const grp: Group = { solid, ghost: gh, mat, parts: ps };
      ps.forEach((p, i) => this.where.set(p, { g: grp, i }));
      this.groups.push(grp);
    }
    for (const p of leaves(root)) {
      const s = systemOf(p);
      if (s === 'rotor' || (s === 'fastener' && systemOf(p.parent!.parent) === 'rotor') || p.spool || /^fan\/shaft\/(lp|stub)$|^fan\/shaft\/.*\/inner$/.test(p.id)) this.spinning.set(p, rates[spoolOf(p)]);
    }
    this.boxes = restBoxes(root, geos);
    this.moves = spreads(root, this.boxes);

    this.rtN = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1), type: THREE.HalfFloatType });
    this.edges.uniforms.tN.value = this.rtN.texture;
    this.edges.uniforms.tD.value = this.rtN.depthTexture;
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.edges);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 0.05;
    this.controls.maxDistance = 16;
    this.controls.addEventListener('start', () => (this.goal = null));
    this.camera.position.set(-2.1, 0.9, 2.6);
    this.controls.target.set(0, 0, 0);
    this.camera.layers.enableAll();
  }

  // State
  setLook(l: Look) { this.look = l; this.dirty = true; }
  getLook() { return this.look; }
  select(p: Part | null) { this.sel = p; this.dirty = true; }
  hover(p: Part | null) { if (p !== this.hov) { this.hov = p; this.dirty = true; } }
  isolate(p: Part | null) { this.iso = p; this.dirty = true; }
  isolated() { return this.iso; }
  system(s: System | null) { this.sys = s; this.dirty = true; }
  /** Keeps the view centred in the space left of a panel this many CSS pixels wide. */
  setInset(px: number) { this.insetGoal = px; }
  setScale(v: number) { this.scale = v; this.dirty = true; }
  setSpin(on: boolean) { this.spin = on; }
  isOpen(p: Part) { return this.openGoal.has(p); }
  open(p: Part) { if (p.children.length) this.openGoal.add(p); }
  /** Shuts a part and everything inside it. */
  close(p: Part) { for (const q of walkParts(p)) this.openGoal.delete(q); }
  closeAll() { this.openGoal.clear(); }
  /** Opens every part to the given depth below `p`. */
  openDeep(p: Part, depth: number) {
    const go = (q: Part, d: number) => { if (d < 0 || !q.children.length) return; this.openGoal.add(q); for (const c of q.children) go(c, d - 1); };
    go(p, depth);
  }

  /** Leaf under a canvas point in CSS pixels; ghosts count too. */
  pick(x: number, y: number): Part | null {
    const rect = this.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2((x / rect.width) * 2 - 1, -(y / rect.height) * 2 + 1), this.camera);
    this.ray.layers.enableAll();
    const meshes = this.groups.flatMap((g) => [g.solid, g.ghost]);
    for (const m of meshes) m.boundingSphere = null;
    const hit = this.ray.intersectObjects(meshes, false).find((h) => h.instanceId !== undefined);
    if (!hit) return null;
    const g = this.groups.find((q) => q.solid === hit.object || q.ghost === hit.object)!;
    return g.parts[hit.instanceId!];
  }

  /** The box of a part with its offsets now, or once the parts in motion have settled. */
  boxOf(p: Part, settled = false): THREE.Box3 {
    const off = settled ? offsets(this.root, this.moves, (q) => (this.openGoal.has(q) ? 1 : 0), this.scale) : this.offsetsNow(), b = new THREE.Box3();
    for (const q of leaves(p)) b.union(this.boxes.get(q)!.clone().translate(off.get(q)!));
    return b;
  }
  /** Eases the camera to fit a box, keeping the view direction. */
  frame(b: THREE.Box3, pad = 1.25) {
    const s = b.getBoundingSphere(new THREE.Sphere());
    const dist = Math.max(0.08, (s.radius * pad) / Math.sin(THREE.MathUtils.degToRad(this.camera.fov) / 2));
    this.goal = { target: s.center, dist };
  }

  resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight, dpr = this.renderer.getPixelRatio();
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.applyInset();
    this.rtN.setSize(Math.round(w * dpr), Math.round(h * dpr));
    this.edges.uniforms.px.value.set(1 / (w * dpr), 1 / (h * dpr));
  }

  private applyInset() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (this.inset > 0.5) this.camera.setViewOffset(w + this.inset, h, this.inset, 0, w, h);
    else this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
  }

  private offsetsNow() {
    return offsets(this.root, this.moves, (p) => this.openNow.get(p) ?? 0, this.scale);
  }

  private under(p: Part, a: Part | null) {
    for (let q: Part | null = p; q; q = q.parent) if (q === a) return true;
    return false;
  }

  tick(dt: number) {
    // Ease each open amount towards its goal.
    const k = 1 - Math.exp(-dt * 7);
    for (const p of new Set([...this.openNow.keys(), ...this.openGoal])) {
      const now = this.openNow.get(p) ?? 0, goal = this.openGoal.has(p) ? 1 : 0;
      if (Math.abs(goal - now) < 1e-4) { if (goal) this.openNow.set(p, 1); else this.openNow.delete(p); continue; }
      this.openNow.set(p, now + (goal - now) * k);
      this.dirty = true;
    }
    if (Math.abs(this.insetGoal - this.inset) > 0.5) { this.inset += (this.insetGoal - this.inset) * k; this.applyInset(); }
    if (this.spin) { this.phi += dt * 0.9; this.dirty = true; }
    if (this.goal) {
      const c = this.controls, cam = this.camera;
      const dir = cam.position.clone().sub(c.target), d = dir.length();
      c.target.lerp(this.goal.target, k * 0.8);
      const nd = d + (this.goal.dist - d) * k * 0.8;
      cam.position.copy(c.target).addScaledVector(dir.normalize(), nd);
      if (c.target.distanceTo(this.goal.target) < 1e-4 && Math.abs(nd - this.goal.dist) < 1e-4) this.goal = null;
    }
    this.controls.update();
    if (this.dirty) this.layout();
    this.draw();
  }

  /** Puts every instance where it is now, solid or ghost, and colours the selection. */
  private layout() {
    this.dirty = false;
    const off = this.offsetsNow(), R = new THREE.Matrix4(), T = new THREE.Matrix4(), M = new THREE.Matrix4();
    const xray = this.look === 'xray', bp = this.look === 'blueprint';
    const base = bp ? BP_FILL : WHITE, selC = bp ? BP_SEL : ORANGE, hovC = bp ? BP_HOVER : HOVER;
    const tint = new THREE.Color();
    // Deep inside the module, everything outside the part being taken apart fades to a ghost so
    // the big parts around it do not crowd the view.
    let depth = 0;
    for (let q = this.sel; q?.parent; q = q.parent) depth++;
    const focus = !xray && this.sel && this.openGoal.has(this.sel) && depth >= 3 ? this.sel : null;
    let minY = Infinity;
    for (const g of this.groups) {
      g.solid.material = bp ? this.blue : this.studio[g.mat];
      g.parts.forEach((p, i) => {
        const o = off.get(p)!;
        T.makeTranslation(o.x, o.y, o.z);
        M.multiplyMatrices(T, p.leaf!.m);
        const w = this.spinning.get(p);
        if (w && this.spin) M.premultiply(R.makeRotationX(this.phi * w));
        const hidden = this.iso && !this.under(p, this.iso);
        const inSys = !this.sys || systemOf(p) === this.sys || (this.sys === 'fastener' && /\/bolt\d+\//.test(p.id));
        const solid = !hidden && inSys && (!xray || (this.sel !== null && this.under(p, this.sel))) && (!focus || this.under(p, focus));
        g.solid.setMatrixAt(i, solid ? M : ZERO);
        g.ghost.setMatrixAt(i, !hidden && !solid ? M : ZERO);
        const s = this.sel && this.sel.parent && !this.openGoal.has(this.sel) && this.under(p, this.sel), h = this.hov && this.under(p, this.hov);
        tint.copy(base);
        if (s) tint.lerp(selC, bp ? 1 : 0.85);
        else if (h) tint.lerp(hovC, bp ? 1 : 0.55);
        g.solid.setColorAt(i, tint);
        if (!hidden) minY = Math.min(minY, this.boxes.get(p)!.min.y + o.y);
      });
      g.solid.instanceMatrix.needsUpdate = g.ghost.instanceMatrix.needsUpdate = true;
      if (g.solid.instanceColor) g.solid.instanceColor.needsUpdate = true;
    }
    if (Number.isFinite(minY)) this.ground.position.y = minY - 0.004;
  }

  private draw() {
    const r = this.renderer, look = this.look, cutOn = look === 'cutaway';
    // The ghost shell needs a paler, stronger blue to show against the dark studio.
    const pale = isDark() && look !== 'blueprint';
    this.ghostMat.uniforms.color.value.set(pale ? 0xb6d8ff : 0x3d7cf0);
    this.ghostMat.uniforms.opacity.value = pale ? 0.3 : 0.2;
    cut.cutOn.value = cutOn ? 1 : 0;
    const clip = cutOn ? planes : [];
    for (const m of [...Object.values(this.studio), this.blue, this.ghostMat, this.normalMat]) {
      if (m.clippingPlanes?.length !== clip.length) { m.clippingPlanes = clip; m.needsUpdate = true; }
    }
    this.ground.visible = look === 'showcase' || look === 'cutaway';
    for (const g of this.groups) g.solid.castShadow = this.ground.visible;
    this.key.intensity = look === 'blueprint' ? 0 : 1.6;
    this.scene.environmentIntensity = look === 'blueprint' ? 0 : 0.9;

    r.setRenderTarget(null);
    r.clear();
    this.camera.layers.enableAll();
    r.render(this.scene, this.camera);

    const strength = { showcase: 0.32, cutaway: 0.38, blueprint: 0.95, xray: 0 }[look];
    if (!strength) return;
    // Normals and depth of the solid parts only.
    this.camera.layers.set(0);
    this.scene.overrideMaterial = this.normalMat;
    const bg = this.scene.background;
    r.setRenderTarget(this.rtN);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(this.scene, this.camera);
    this.scene.overrideMaterial = null;
    this.scene.background = bg;
    r.setRenderTarget(null);
    this.camera.layers.enableAll();
    const u = this.edges.uniforms;
    u.near.value = this.camera.near; u.far.value = this.camera.far;
    u.color.value.set(look === 'blueprint' ? 0xffffff : 0x1b232b);
    u.strength.value = strength;
    r.render(this.quad, this.quadCam);
  }
}
