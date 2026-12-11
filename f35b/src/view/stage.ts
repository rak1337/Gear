// The photographic stage: the flight line at last light. A physical sky with the sun low in the
// west, image-based lighting taken from it, a warm key with long soft shadows, a cool rim from the
// open sky behind, and a sealed concrete apron with its taxi line. Rendering only; it never touches
// the model's state.

import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { LOW_END, adaptiveQuality } from './quality';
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
  /** Pixels of the canvas covered by panels on the right, along the bottom, on the left and along the top. */
  setInset(right: number, bottom?: number, left?: number, top?: number): void;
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
  g.fillStyle = '#86817a';
  g.fillRect(0, 0, S, S);
  h.fillStyle = '#a8a8a8';
  h.fillRect(0, 0, S, S);
  // Seeded noise so the ground is the same every load.
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 16; i++) {
    const x = (i % 4) * slab, y = Math.floor(i / 4) * slab;
    const v = 112 + (rnd() - 0.5) * 20;
    g.fillStyle = `rgb(${v + 8},${v + 5},${v})`;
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

/** Painted markings on the apron: the taxi centreline the jet stands on, black-edged so it reads
 *  on pale concrete, and the stop bar ahead of the nose. Children of the apron, so they go with it. */
function markings(): THREE.Group {
  const g = new THREE.Group();
  const paint = (color: number, rough: number) => new THREE.MeshStandardMaterial({
    color, roughness: rough, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const yellow = paint(0xe8b10a, 0.62), black = paint(0x17181a, 0.9);
  const strip = (w: number, l: number, x: number, z: number, m: THREE.Material, lift: number, along = true) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(along ? l : w, along ? w : l), m);
    // The apron is turned flat, so its local z is up.
    mesh.position.set(x, -z, lift);
    mesh.receiveShadow = true;
    g.add(mesh);
  };
  strip(0.42, 220, -60, 0, black, 0.004);
  strip(0.16, 220, -60, 0, yellow, 0.008);
  strip(0.42, 6.2, 4.5, 0, black, 0.004, false);
  strip(0.22, 6, 4.5, 0, yellow, 0.008, false);
  return g;
}

export function createStage(canvas: HTMLCanvasElement): Stage {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  // Neutral keeps the paint's own grey and the sky's blue; AgX washed both toward beige.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.62;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 4000);
  camera.position.set(9.5, 4.2, 13.5);

  // Last light: the sun low and gold, so every facet of the shape reads in light and shade and the
  // shadow runs long across the apron.
  const elevation = 13, azimuth = 52;
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elevation), THREE.MathUtils.degToRad(azimuth));
  const sky = new Sky();
  sky.scale.setScalar(3000);
  const u = sky.material.uniforms;
  const air = { turbidity: 3.2, rayleigh: 2.1, mieCoefficient: 0.005, mieDirectionalG: 0.88 };
  u.turbidity.value = air.turbidity;
  u.rayleigh.value = air.rayleigh;
  u.mieCoefficient.value = air.mieCoefficient;
  u.mieDirectionalG.value = air.mieDirectionalG;
  u.sunPosition.value.copy(sunDir);
  scene.add(sky);

  // Image-based lighting from the same sky, plus a ground bounce so the belly is not black.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(1000);
  for (const [k, v] of Object.entries(air)) envSky.material.uniforms[k].value = v;
  // The ambient light is taken from a sky with the sun a little higher, so the open sky lights the
  // jet blue and only the key light is gold: the paint stays grey, its sunlit edges go warm.
  envSky.material.uniforms.sunPosition.value.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 34), THREE.MathUtils.degToRad(azimuth));
  envScene.add(envSky);
  const bounce = new THREE.Mesh(new THREE.CircleGeometry(900, 32), new THREE.MeshBasicMaterial({ color: 0x4a4540 }));
  bounce.rotation.x = -Math.PI / 2;
  bounce.position.y = -2;
  envScene.add(bounce);
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;
  scene.environmentIntensity = 0.62;

  const sun = new THREE.DirectionalLight(0xffd8b0, 4.4);
  sun.position.copy(sunDir).multiplyScalar(40).add(new THREE.Vector3(-7.8, 0, 0));
  sun.target.position.set(-7.8, 0, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(LOW_END ? 2048 : 4096);
  const sc = sun.shadow.camera;
  sc.left = -16; sc.right = 16; sc.top = 16; sc.bottom = -16; sc.near = 1; sc.far = 90;
  sun.shadow.bias = -0.0002;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);
  // Cool rim from the open sky opposite the sun: it lifts the shadow-side edges off the ground.
  const rim = new THREE.DirectionalLight(0x9fb9ff, 0.9);
  rim.position.set(-sunDir.x, 0.55, -sunDir.z).multiplyScalar(40);
  scene.add(rim);

  const { map, rough } = apronTexture();
  const tile = 24;
  map.repeat.set(400 / tile, 400 / tile);
  rough.repeat.copy(map.repeat);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({ map, roughnessMap: rough, roughness: 0.92, metalness: 0, envMapIntensity: 0.6 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  ground.add(markings());
  scene.add(ground);
  // Warm haze blends the apron edge into the low sky.
  scene.fog = new THREE.Fog(0xc9bfb6, 150, 520);

  const controls = new OrbitControls(camera, canvas);
  controls.target.set(-7.8, 1.8, 0);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 1.8; // close enough to look up into the weapons bays
  controls.maxDistance = 60;
  // The camera may look up at the belly from under the aircraft, but never sinks into the apron.
  controls.maxPolarAngle = THREE.MathUtils.degToRad(115);
  controls.update();

  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: LOW_END ? 2 : 4 });
  target.depthTexture = new THREE.DepthTexture(1, 1);
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  // Threshold above 1 so only the hot exhaust and specular glints bloom.
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.3, 0.3, 2.4);
  composer.addPass(bloom);
  // The output pass also lays a soft lens vignette over the tone-mapped image, to hold the eye on
  // the jet: folded into its shader, so it costs no extra full-screen pass.
  const output = new OutputPass();
  output.material.fragmentShader = output.material.fragmentShader.replace('// color space', `
    vec2 vig = (vUv - 0.5) * vec2(1.15, 1.0);
    gl_FragColor.rgb *= 1.0 - 0.42 * smoothstep(0.32, 0.92, dot(vig, vig) * 2.2);
    // color space`);
  composer.addPass(output);

  // Width of any panel covering the right of the canvas; the view centre shifts left by half of it so
  // the aircraft sits in the open area.
  let inset = 0, insetB = 0, insetL = 0, insetT = 0;
  const resize = () => {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (inset || insetB || insetL || insetT) camera.setViewOffset(w, h, (inset - insetL) / 2, (insetB - insetT) / 2, w, h);
    else camera.clearViewOffset();
    renderer.setSize(w, h, false);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  resize();
  // Quality follows the frame time (see quality.ts); the composer keeps its own copy of the pixel ratio.
  // On a device that can't keep up, the costliest work goes first: the bloom, then multisampling, then
  // the size and softness of the shadow map, and last how often the shadow is redrawn.
  const fullShadow = sun.shadow.mapSize.x;
  const shadowSize = (n: number, soft: boolean) => {
    sun.shadow.mapSize.setScalar(n);
    renderer.shadowMap.type = soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    sun.shadow.map?.dispose(); sun.shadow.map = null; // rebuilt at the new size on the next frame
  };
  const msaa = (n: number) => {
    for (const t of [composer.renderTarget1, composer.renderTarget2]) { t.samples = n; t.dispose(); }
  };
  let shadowEvery = 1, frame = 0;
  const quality = adaptiveQuality((pr) => { renderer.setPixelRatio(pr); composer.setPixelRatio(pr); resize(); }, [
    (cut) => { bloom.enabled = !cut; },
    (cut) => msaa(cut ? 0 : LOW_END ? 2 : 4),
    (cut) => shadowSize(cut ? 1024 : fullShadow, !cut),
    (cut) => { shadowEvery = cut ? 4 : 1; renderer.shadowMap.autoUpdate = !cut; },
  ]);
  let lastFrame = 0;

  return {
    renderer, scene, camera, controls, sun, resize,
    setInset(right: number, bottom = 0, left = 0, top = 0) {
      if (right === inset && bottom === insetB && left === insetL && top === insetT) return;
      inset = right; insetB = bottom; insetL = left; insetT = top; resize();
    },
    addEffect(pass) { composer.insertPass(pass, 1); },
    shadowAt(p) {
      sun.target.position.copy(p);
      sun.position.copy(sunDir).multiplyScalar(40).add(p);
    },
    render() {
      const now = performance.now(); if (lastFrame) quality(now - lastFrame); lastFrame = now;
      controls.update();
      if (camera.position.y < 0.25) camera.position.y = 0.25;
      if (shadowEvery > 1 && frame++ % shadowEvery === 0) renderer.shadowMap.needsUpdate = true;
      composer.render();
    },
  };
}
