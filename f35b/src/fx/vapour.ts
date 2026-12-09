// Vapour over the lift fan and the auxiliary inlet in hover, in humid air (the 'hoverVapour'
// claim). Air sped up into an inlet drops in pressure and temperature; past the dew point its water
// condenses into a short-lived cloud that is drawn in with the flow. Raymarched through a box over
// the two inlets: a funnel of mist narrowing into each opening, streaming down into it. Where it
// shows and how thick it is are illustrative.

import * as THREE from 'three';
import { DETAIL, LAYOUT, sectionAt } from '../spec/geometry';

/** Box over the inlets, in metres: from FWD ahead of the fan to AFT behind it, HALF either side, UP high. */
const FWD = 1.3, AFT = 2.6, HALF = 1.4, UP = 2.0;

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
uniform float uStrength, uTime, uAux, uFanR, uAuxR, uAuxX;
const vec3 LO = vec3(${(-AFT).toFixed(2)}, 0.0, ${(-HALF).toFixed(2)});
const vec3 HI = vec3(${FWD.toFixed(2)}, ${UP.toFixed(2)}, ${HALF.toFixed(2)});

float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
float fbm(vec3 p) { return 0.55 * noise(p) + 0.3 * noise(p * 2.1) + 0.15 * noise(p * 4.3); }

vec2 box(vec3 o, vec3 d) {
  vec3 t0 = (LO - o) / d, t1 = (HI - o) / d;
  vec3 tn = min(t0, t1), tf = max(t0, t1);
  return vec2(max(max(tn.x, tn.y), tn.z), min(min(tf.x, tf.y), tf.z));
}

// One funnel: mist that is densest just over the opening and thins upward and outward, carried
// down into the inlet and swirled as it goes.
float funnel(vec3 p, float cx, float r0) {
  vec3 q = p - vec3(cx, 0.0, 0.0);
  float h = max(q.y, 0.0);
  float R = r0 * (1.0 + 1.1 * h);
  float rr = length(q.xz) / R;
  float a = atan(q.z, q.x);
  // Inflow: the pattern runs down toward the opening and turns about the axis.
  vec3 adv = vec3(cos(a + h * 1.5 + uTime * 0.8) * rr * 2.0, h * 2.2 + uTime * 2.6, sin(a + h * 1.5 + uTime * 0.8) * rr * 2.0);
  float n = fbm(adv + q * 1.7);
  float shape = smoothstep(1.0, 0.35, rr) * exp(-h / 0.55) * smoothstep(0.0, 0.08, q.y);
  return shape * smoothstep(0.35, 0.75, n);
}

void main() {
  vec3 d = normalize(vPos - vOrigin);
  vec2 t = box(vOrigin, d);
  t.x = max(t.x, 0.0);
  if (t.x >= t.y) discard;
  const int N = 48;
  float dt = (t.y - t.x) / float(N);
  float j = hash(vec3(gl_FragCoord.xy, uTime));
  float T = 1.0;
  vec3 col = vec3(0.0);
  for (int i = 0; i < N; i++) {
    vec3 p = vOrigin + d * (t.x + (float(i) + j) * dt);
    float rho = (funnel(p, 0.0, uFanR) + uAux * funnel(p, uAuxX, uAuxR)) * uStrength * 6.0;
    if (rho < 1e-3) continue;
    float a = 1.0 - exp(-rho * dt);
    // Lit from above: brighter on top, a cool grey in its own shadow lower down.
    vec3 c = mix(vec3(0.72, 0.76, 0.8), vec3(0.98), smoothstep(0.0, 1.2, p.y));
    col += T * a * c;
    T *= 1.0 - a;
    if (T < 0.02) break;
  }
  gl_FragColor = vec4(col, 1.0 - T);
}`;

export interface Vapour {
  mesh: THREE.Mesh;
  /** humid: 0 dry air, 1 humid. fan: lift fan running, 0..1. */
  update(dt: number, s: { humid: number; fan: number }): void;
}

/** Builds the vapour volume over the lift fan inlet, in the airframe's frame (x = −station). */
export function buildVapour(): Vapour {
  const fanS = LAYOUT.liftFan.s;
  const auxS = (LAYOUT.auxInlet.s0 + LAYOUT.auxInlet.s1) / 2;
  const uniforms = {
    uStrength: { value: 0 }, uTime: { value: 0 }, uAux: { value: 1 },
    uFanR: { value: DETAIL.liftDoor.halfWidth * 0.9 }, uAuxR: { value: DETAIL.auxDoor.halfWidth * 0.75 },
    /** The aft inlet's offset from the fan, in the box frame (x forward). */
    uAuxX: { value: -(auxS - fanS) },
  };
  const geo = new THREE.BoxGeometry(FWD + AFT, UP, HALF * 2).translate((FWD - AFT) / 2, UP / 2, 0);
  const mat = new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment,
    uniforms, transparent: true, depthWrite: false, side: THREE.BackSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'vapour';
  mesh.frustumCulled = false;
  mesh.renderOrder = 4;
  mesh.position.set(-fanS, sectionAt(fanS).top, 0);
  mesh.visible = false;
  let k = 0;
  return {
    mesh,
    update(dt, s) {
      const want = s.humid * Math.max(0, (s.fan - 0.3) / 0.7);
      k += (want - k) * Math.min(1, dt * 1.5);
      uniforms.uStrength.value = k;
      uniforms.uTime.value += dt;
      mesh.visible = k > 0.01;
    },
  };
}
