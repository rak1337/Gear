// Exhaust plume, raymarched through a box behind the nozzle exit. Dry power gives a faint,
// near-invisible plume; afterburner gives the blue-violet base, the orange-yellow core and a train
// of shock diamonds. Diamond spacing follows the Prandtl estimate, about 1.22·D·√(M²−1) for an
// underexpanded jet, using an exit Mach number that is not published (illustrative, about 1.3–1.6).

import * as THREE from 'three';
import { DETAIL, LAYOUT } from '../spec/geometry';

const LENGTH = 9, RADIUS = 1.4;

const vertex = /* glsl */ `
varying vec3 vPos;
varying vec3 vOrigin;
void main() {
  vPos = position;
  vOrigin = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const fragment = /* glsl */ `
precision highp float;
varying vec3 vPos;
varying vec3 vOrigin;
uniform float uThrottle, uAB, uTime, uR0, uSpacing;
const float L = ${LENGTH.toFixed(1)}, R = ${RADIUS.toFixed(2)};

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}

// Ray against the box x in [-L, 0], |y|,|z| <= R.
vec2 box(vec3 o, vec3 d) {
  vec3 lo = vec3(-L, -R, -R), hi = vec3(0.0, R, R);
  vec3 t0 = (lo - o) / d, t1 = (hi - o) / d;
  vec3 tn = min(t0, t1), tf = max(t0, t1);
  return vec2(max(max(tn.x, tn.y), tn.z), min(min(tf.x, tf.y), tf.z));
}

vec3 emit(vec3 p) {
  float a = -p.x;                 // distance aft of the exit, m
  float r = length(p.yz);
  float ab = uAB;
  // Jet boundary grows slowly; the diamonds pinch and swell it.
  float lambda = uSpacing;
  float ph = a / lambda;
  float diamonds = smoothstep(4.5 + 1.5 * ab, 0.0, a / lambda);
  float swell = 1.0 + 0.1 * sin(6.2831853 * ph) * diamonds;
  float Rj = uR0 * swell * (1.0 + 0.035 * a) * mix(0.9, 1.0, ab);
  float q = r / Rj;
  float edge = smoothstep(1.0, 0.5, q) + 0.012 * exp(-q * q * 1.5);
  // Turbulent breakup downstream.
  float n = noise(vec3(a * 1.7 - uTime * 14.0, p.y * 3.0, p.z * 3.0));
  float fade = exp(-a / mix(1.4, 2.6, ab)) * mix(0.7, 1.15, n);
  // Mach disks: bright thin bands at each diamond, centred on the axis.
  // Diamonds: compact, lens-shaped bright zones on the axis (Mach disks seen side-on).
  float disk = pow(max(0.0, cos(6.2831853 * (ph - 0.15))), 30.0) * diamonds * smoothstep(0.6, 0.1, q);
  // Colours stay below the tone mapper's shoulder so their hue survives; only the throat and the
  // diamonds run hot enough to bloom.
  vec3 base = vec3(0.12, 0.13, 0.5);   // blue-violet mantle right at the exit
  vec3 core = vec3(1.0, 0.36, 0.06);   // orange afterburning core
  vec3 tail = vec3(0.9, 0.16, 0.02);   // deeper red-orange as it cools downstream
  vec3 hot = vec3(1.0, 0.72, 0.36);
  vec3 c = mix(base, core, smoothstep(0.03, 0.7, a));
  c = mix(c, tail, smoothstep(1.5, 5.0, a));
  float throat = exp(-a / 0.45) * smoothstep(0.9, 0.2, q);
  vec3 wet = c * edge * fade * 5.0 + hot * (disk * 22.0 + throat * 5.0) * fade;
  // Dry: faint heat-tinted core, barely visible in daylight.
  vec3 dry = vec3(1.0, 0.5, 0.25) * edge * exp(-a / 0.9) * 0.18 * uThrottle;
  return mix(dry, wet, ab);
}

void main() {
  vec3 d = normalize(vPos - vOrigin);
  vec2 t = box(vOrigin, d);
  t.x = max(t.x, 0.0);
  if (t.x >= t.y) discard;
  const int N = 72;
  float dt = (t.y - t.x) / float(N);
  // Jitter the start so banding turns into fine noise.
  float j = hash(vec3(gl_FragCoord.xy, uTime));
  vec3 acc = vec3(0.0);
  for (int i = 0; i < N; i++) {
    vec3 p = vOrigin + d * (t.x + (float(i) + j) * dt);
    acc += emit(p) * dt;
  }
  // The flame also dims what is behind it a little, so its colour holds against a bright sky.
  // Premultiplied: colour adds, alpha scales the background.
  float a = clamp(dot(acc, vec3(0.3, 0.5, 0.2)) * 0.45, 0.0, 0.8);
  gl_FragColor = vec4(acc, a);
}`;

export interface Plume {
  mesh: THREE.Mesh;
  update(dt: number, s: { throttle: number; afterburner: number; exit: number }): void;
}

/** Builds the plume and parents it to the nozzle's rear segment, at the exit plane. */
export function buildPlume(rear: THREE.Object3D): Plume {
  const n = DETAIL.nozzle;
  const uniforms = {
    uThrottle: { value: 0 }, uAB: { value: 0 }, uTime: { value: 0 },
    uR0: { value: n.exitDry }, uSpacing: { value: 1.1 },
  };
  const geo = new THREE.BoxGeometry(LENGTH, RADIUS * 2, RADIUS * 2).translate(-LENGTH / 2, 0, 0);
  const mat = new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment, uniforms,
    transparent: true, depthWrite: false, side: THREE.BackSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'plume';
  mesh.frustumCulled = false;
  mesh.renderOrder = 3;
  // Exit plane in the rear segment's frame.
  mesh.position.x = -(LAYOUT.nozzle.s - n.j3);
  rear.add(mesh);
  let ab = 0, thr = 0;
  return {
    mesh,
    update(dt, s) {
      const k = Math.min(1, dt * 5);
      ab += (s.afterburner - ab) * k;
      thr += (s.throttle - thr) * k;
      uniforms.uAB.value = ab;
      uniforms.uThrottle.value = thr;
      uniforms.uTime.value += dt;
      uniforms.uR0.value = n.exitDry + (n.exitWet - n.exitDry) * s.exit;
      // Wider diamond spacing at the higher exit Mach number of full afterburner.
      uniforms.uSpacing.value = 2 * uniforms.uR0.value * 1.22 * Math.sqrt(1.3 ** 2 - 1 + 0.9 * ab);
      mesh.visible = thr > 0.02 || ab > 0.02;
    },
  };
}
