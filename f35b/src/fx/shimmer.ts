// Heat shimmer: a screen-space pass that bends the image behind hot exhaust. Each hot stream is a
// capsule in world space (a start point, an end point and a radius at each end); the pass projects
// them to the screen and offsets the image inside with drifting noise. Only the swivel nozzle's
// core exhaust is hot enough to draw (the 'heatShimmer' claim). The scene depth hides the shimmer
// behind anything nearer the camera, so the airframe in front of a stream stays sharp.

import * as THREE from 'three';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

const MAX = 4;

export interface HeatStream {
  a: THREE.Vector3;
  b: THREE.Vector3;
  /** Radius at a and at b, m. */
  r0: number;
  r1: number;
  /** 0 to 1. */
  strength: number;
}

const shader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tDepth: { value: null as THREE.Texture | null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uTime: { value: 0 },
    uNear: { value: 0.1 },
    uFar: { value: 4000 },
    uCount: { value: 0 },
    /** Screen points of each stream, px: a.xy, b.xy. */
    uSeg: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) },
    /** Width at a and b, px; strength; unused. */
    uW: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) },
    /** Camera distance at a and b, m. */
    uZ: { value: Array.from({ length: MAX }, () => new THREE.Vector2()) },
  },
  vertexShader: /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
#include <packing>
varying vec2 vUv;
uniform sampler2D tDiffuse, tDepth;
uniform vec2 uRes;
uniform float uTime, uNear, uFar;
uniform int uCount;
uniform vec4 uSeg[${MAX}];
uniform vec4 uW[${MAX}];
uniform vec2 uZ[${MAX}];

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}

void main() {
  vec2 px = vUv * uRes;
  float sceneZ = -perspectiveDepthToViewZ(texture2D(tDepth, vUv).x, uNear, uFar);
  vec2 off = vec2(0.0);
  for (int i = 0; i < ${MAX}; i++) {
    if (i >= uCount) break;
    vec2 a = uSeg[i].xy, b = uSeg[i].zw, ab = b - a;
    float len = max(length(ab), 1.0);
    vec2 dir = ab / len;
    float h = clamp(dot(px - a, dir) / len, 0.0, 1.0);
    vec2 rel = px - (a + ab * h);
    float w = mix(uW[i].x, uW[i].y, h);
    float d = length(rel);
    // Soft-edged column, fading out along its length.
    float m = smoothstep(w, w * 0.25, d) * (1.0 - 0.75 * h) * uW[i].z;
    // Hidden where the scene is nearer the camera than the stream.
    float z = mix(uZ[i].x, uZ[i].y, h);
    m *= smoothstep(-0.6, 0.4, sceneZ - z);
    if (m <= 0.0) continue;
    // Noise cells about a third of the width, drifting downstream.
    float along = dot(px - a, dir) / max(w, 1.0);
    float across = dot(rel, vec2(-dir.y, dir.x)) / max(w, 1.0);
    vec2 q = vec2(along * 2.6 - uTime * 4.5, across * 3.0);
    vec2 n = vec2(noise(q), noise(q + vec2(19.3, 7.1))) - 0.5;
    off += n * m * w * 0.16;
  }
  gl_FragColor = texture2D(tDiffuse, vUv + off / uRes);
}`,
};

export interface Shimmer {
  pass: ShaderPass;
  update(dt: number, camera: THREE.PerspectiveCamera, size: THREE.Vector2, streams: HeatStream[]): void;
}

class DepthShaderPass extends ShaderPass {
  override render(renderer: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget, dt: number, mask: boolean) {
    this.uniforms.tDepth.value = read.depthTexture;
    super.render(renderer, write, read, dt, mask);
  }
}

export function buildShimmer(): Shimmer {
  const pass = new DepthShaderPass(shader);
  const u = pass.uniforms;
  const v = new THREE.Vector3(), side = new THREE.Vector3(), toCam = new THREE.Vector3();
  /** Screen point (px) and camera distance of a world point, or null when behind the camera. */
  const project = (p: THREE.Vector3, cam: THREE.PerspectiveCamera, size: THREE.Vector2) => {
    v.copy(p).applyMatrix4(cam.matrixWorldInverse);
    const z = -v.z;
    if (z < cam.near) return null;
    v.applyMatrix4(cam.projectionMatrix);
    return { x: (v.x * 0.5 + 0.5) * size.x, y: (v.y * 0.5 + 0.5) * size.y, z };
  };
  return {
    pass,
    update(dt, camera, size, streams) {
      u.uTime.value += dt;
      u.uRes.value.copy(size);
      u.uNear.value = camera.near;
      u.uFar.value = camera.far;
      // Pixels per metre at distance z, from the vertical field of view.
      const k = size.y / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
      let n = 0;
      for (const s of streams) {
        if (n >= MAX || s.strength <= 0.001) continue;
        const pa = project(s.a, camera, size), pb = project(s.b, camera, size);
        if (!pa || !pb) continue;
        // Seen end-on, a stream's width also covers its length; widen by the off-axis share.
        toCam.copy(camera.position).sub(s.a).normalize();
        side.copy(s.b).sub(s.a).normalize();
        const endOn = Math.abs(side.dot(toCam));
        u.uSeg.value[n].set(pa.x, pa.y, pb.x, pb.y);
        u.uW.value[n].set((s.r0 * k) / pa.z * (1 + endOn), (s.r1 * k) / pb.z, s.strength, 0);
        u.uZ.value[n].set(pa.z, pb.z);
        n++;
      }
      u.uCount.value = n;
      pass.enabled = n > 0;
    },
  };
}
