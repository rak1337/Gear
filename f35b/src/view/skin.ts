// The painted skin: base colour close to FS 36170, saw-tooth access panels outlined by a slightly
// lighter edge treatment (the 'panels' claim), hairline seams, and faint weathering. Drawn in the
// shader from the panel map in src/spec/geometry.ts, so it costs no texture memory.

import * as THREE from 'three';
import { PANELS, FRAMES, type SkinPanel } from '../spec/geometry';

const glslFloat = (v: number) => (Number.isInteger(v) ? `${v}.0` : `${v}`);

function panelCode(panels: SkinPanel[]): string {
  const lines = panels.map((p) => {
    const c = [p.s0, p.s1, p.a0, p.a1].map(glslFloat).join(', ');
    return `  d = min(d, (${glslFloat(p.face)} == face) ? sawRect(s, a, vec4(${c})) : 1e3);`;
  });
  return lines.join('\n');
}

const SHARED = /* glsl */ `
varying vec3 vSkinPos;
varying vec3 vSkinN;
float skHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float skNoise(vec3 x) {
  vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(skHash(i), skHash(i + vec3(1,0,0)), f.x), mix(skHash(i + vec3(0,1,0)), skHash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(skHash(i + vec3(0,0,1)), skHash(i + vec3(1,0,1)), f.x), mix(skHash(i + vec3(0,1,1)), skHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
// Triangle wave, 0..1.
float tri(float x) { return abs(fract(x) - 0.5) * 2.0; }
// Signed distance to a rectangle whose edges are saw-toothed: teeth 0.16 m apart, 0.05 m deep.
float sawRect(float s, float a, vec4 r) {
  vec2 c = vec2(r.x + r.y, r.z + r.w) * 0.5, h = vec2(r.y - r.x, r.w - r.z) * 0.5;
  vec2 q = abs(vec2(s, a) - c) - h;
  float teethS = 0.05 * tri(a / 0.16);
  float teethA = 0.05 * tri(s / 0.16);
  return max(q.x + teethS, q.y + teethA);
}
`;

export interface SkinOptions {
  color: THREE.ColorRepresentation;
  /** Draw the access panels: true for the B's panel map, or a variant's own list. */
  panels: boolean | SkinPanel[];
  /** Where the aircraft's nose sits in the world, when it is not at the origin (the variants line-up).
   *  The panel map is in aircraft coordinates, so the shader measures from here. */
  origin?: [number, number, number];
  /** Names the panel list in the shader cache key; needed with a custom list. */
  key?: string;
}

export function skinMaterial(opts: SkinOptions): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    color: opts.color, metalness: 0.22, roughness: 0.58, clearcoat: 0.1, clearcoatRoughness: 0.55,
    side: THREE.DoubleSide,
  });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vSkinPos;\nvarying vec3 vSkinN;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vSkinPos = (modelMatrix * vec4(transformed, 1.0)).xyz - vec3(${(opts.origin ?? [0, 0, 0]).map(glslFloat).join(', ')});
        vSkinN = normalize(mat3(modelMatrix) * objectNormal);`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${SHARED}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float s = -vSkinPos.x;
        vec3 n = normalize(vSkinN);
        float face = abs(n.y) > 0.55 ? sign(n.y) : 0.0;
        float a = face == 0.0 ? vSkinPos.y : vSkinPos.z;
        float d = 1e3;
        ${opts.panels ? panelCode(opts.panels === true ? PANELS : opts.panels) : ''}
        // Frames: straight seams around the body, broken where they cross a panel.
        float seam = 1.0;
        ${FRAMES.map((f) => `seam = min(seam, abs(s - ${glslFloat(f)}));`).join('\n        ')}
        // Fine-scale: edge treatment band (lighter, slightly glossier) with a dark hairline in it.
        float px = fwidth(s) + fwidth(a);
        float band = 1.0 - smoothstep(0.022, 0.022 + px, abs(d));
        float line = 1.0 - smoothstep(0.0025, 0.0025 + px, abs(d));
        float frame = (1.0 - smoothstep(0.002, 0.002 + px, seam)) * step(0.06, abs(d));
        // Weathering: broad mottling and streaks running aft with the airflow.
        float mott = skNoise(vSkinPos * vec3(0.9, 1.6, 1.6)) * 0.6 + skNoise(vSkinPos * 4.0) * 0.4;
        float streak = skNoise(vec3(vSkinPos.x * 0.35, vSkinPos.y * 9.0, vSkinPos.z * 9.0));
        diffuseColor.rgb *= 0.94 + 0.1 * mott - 0.05 * streak * step(0.0, -n.y + 0.3);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.22 + 0.012, band * 0.85);
        diffuseColor.rgb *= 1.0 - 0.45 * line - 0.3 * frame;
        roughnessFactor = clamp(roughnessFactor + 0.08 * (mott - 0.5) - 0.1 * band, 0.2, 1.0);`);
  };
  m.customProgramCacheKey = () => `skin-${opts.panels === true || opts.panels === false ? opts.panels : opts.key}-${opts.origin ?? ''}`;
  return m;
}
