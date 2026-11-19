// The photographic stage: a physical sky, image-based lighting taken from it, a low sun with soft
// shadows, and a concrete apron. Rendering only; it never touches the model's state.

import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { Pass } from 'three/examples/jsm/postprocessing/Pass.js';

export interface Stage {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  controls: OrbitControls;
  sun: THREE.DirectionalLight;
  render(): void;
  resize(): void;
  /** Pixels of the canvas covered by panels on the right and along the bottom. */
  setInset(right: number, bottom?: number): void;
  /** Adds a pass between the scene render and the bloom; it can read the scene depth. */
  addEffect(pass: Pass): void;
  /** Keeps the sun's shadow box centred on a point, so the aircraft keeps its shadow in flight. */
  shadowAt(p: THREE.Vector3): void;
}

/** Concrete apron: slabs with expansion joints, tyre marks and stains, drawn once on a canvas. */
function apronTexture(): { map: THREE.CanvasTexture; rough: THREE.CanvasTexture } {
  const S = 2048, slab = S / 4;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const r = document.createElement('canvas');
  r.width = r.height = S;
  const h = r.getContext('2d')!;
  g.fillStyle = '#8d8b86';
  g.fillRect(0, 0, S, S);
  h.fillStyle = '#b8b8b8';
  h.fillRect(0, 0, S, S);
  // Seeded noise so the ground is the same every load.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 16; i++) {
    const x = (i % 4) * slab, y = Math.floor(i / 4) * slab;
    const v = 128 + (rnd() - 0.5) * 18;
    g.fillStyle = `rgb(${v + 9},${v + 7},${v + 2})`;
    g.fillRect(x, y, slab, slab);
  }
  for (let i = 0; i < 90000; i++) {
    const v = 100 + rnd() * 70, a = rnd() * 0.18;
    g.fillStyle = `rgba(${v},${v - 2},${v - 6},${a})`;
    const sz = 1 + rnd() * 3;
    g.fillRect(rnd() * S, rnd() * S, sz, sz);
  }
  // Oil and exhaust stains: large soft blotches.
  for (let i = 0; i < 40; i++) {
    const x = rnd() * S, y = rnd() * S, rad = 40 + rnd() * 220;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, `rgba(40,38,34,${0.05 + rnd() * 0.12})`);
    gr.addColorStop(1, 'rgba(40,38,34,0)');
    g.fillStyle = gr;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    const hr = h.createRadialGradient(x, y, 0, x, y, rad);
    hr.addColorStop(0, 'rgba(90,90,90,0.25)');
    hr.addColorStop(1, 'rgba(90,90,90,0)');
    h.fillStyle = hr;
    h.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // Expansion joints, sealed with dark tar.
  g.strokeStyle = 'rgba(30,29,27,0.85)';
  g.lineWidth = 5;
  h.strokeStyle = '#5a5a5a';
  h.lineWidth = 5;
  for (let k = 0; k <= 4; k++) {
    for (const ctx of [g, h]) {
      ctx.beginPath(); ctx.moveTo(k * slab, 0); ctx.lineTo(k * slab, S); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, k * slab); ctx.lineTo(S, k * slab); ctx.stroke();
    }
  }
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  const rough = new THREE.CanvasTexture(r);
  for (const t of [map, rough]) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = 8;
  }
  return { map, rough };
}

export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.AgXToneMapping;
  renderer.toneMappingExposure = 0.6;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 4000);
  camera.position.set(9.5, 4.2, 13.5);

  // Late-afternoon sun, low and warm, so the faceted shape reads in light and shade.
  const elevation = 21, azimuth = 52;
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elevation), THREE.MathUtils.degToRad(azimuth));
  const sky = new Sky();
  sky.scale.setScalar(3000);
  const u = sky.material.uniforms;
  u.turbidity.value = 4.5;
  u.rayleigh.value = 1.4;
  u.mieCoefficient.value = 0.004;
  u.mieDirectionalG.value = 0.82;
  u.sunPosition.value.copy(sunDir);
  scene.add(sky);

  // Image-based lighting from the same sky, plus a ground bounce so the belly is not black.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(1000);
  Object.assign(envSky.material.uniforms.turbidity, { value: 4.5 });
  envSky.material.uniforms.rayleigh.value = 1.4;
  envSky.material.uniforms.mieCoefficient.value = 0.004;
  envSky.material.uniforms.mieDirectionalG.value = 0.82;
  envSky.material.uniforms.sunPosition.value.copy(sunDir);
  envScene.add(envSky);
  const bounce = new THREE.Mesh(new THREE.CircleGeometry(900, 32), new THREE.MeshBasicMaterial({ color: 0x5a5650 }));
  bounce.rotation.x = -Math.PI / 2;
  bounce.position.y = -2;
  envScene.add(bounce);
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;
  scene.environmentIntensity = 0.55;

  const sun = new THREE.DirectionalLight(0xfff0dc, 3.2);
  sun.position.copy(sunDir).multiplyScalar(40).add(new THREE.Vector3(-7.8, 0, 0));
  sun.target.position.set(-7.8, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  const sc = sun.shadow.camera;
  sc.left = -12; sc.right = 12; sc.top = 12; sc.bottom = -12; sc.near = 1; sc.far = 90;
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);

  const { map, rough } = apronTexture();
  const tile = 24;
  map.repeat.set(400 / tile, 400 / tile);
  rough.repeat.copy(map.repeat);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({ map, roughnessMap: rough, roughness: 1, metalness: 0 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
  // Haze blends the apron edge into the sky.
  scene.fog = new THREE.Fog(0xc9cdd0, 160, 520);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(-7.8, 1.8, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 1.8; // close enough to look up into the weapons bays
  controls.maxDistance = 60;
  // The camera may look up at the belly from under the aircraft, but never sinks into the apron.
  controls.maxPolarAngle = THREE.MathUtils.degToRad(115);
  controls.update();

  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  target.depthTexture = new THREE.DepthTexture(1, 1);
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  // Threshold above 1 so only the hot exhaust and specular glints bloom.
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.28, 0.25, 2.2);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // Width of any panel covering the right of the canvas; the view centre shifts left by half of it so
  // the aircraft sits in the open area.
  let inset = 0, insetB = 0;
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (inset > 0 || insetB > 0) camera.setViewOffset(w, h, inset / 2, insetB / 2, w, h);
    else camera.clearViewOffset();
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();

  return {
    renderer, scene, camera, controls, sun, resize,
    setInset(right: number, bottom = 0) { inset = right; insetB = bottom; resize(); },
    addEffect(pass) { composer.insertPass(pass, 1); },
    shadowAt(p) {
      sun.target.position.copy(p);
      sun.position.copy(sunDir).multiplyScalar(40).add(p);
    },
    render() {
      controls.update();
      if (camera.position.y < 0.25) camera.position.y = 0.25;
      composer.render();
    },
  };
}
