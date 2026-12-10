// Map materials for the Materials and Makers views. The colours are a key, not a claim: they say
// which class a part falls in, and the readout names the sources for each class.

import * as THREE from 'three';
import { SPLICE, type Maker } from '../spec/geometry';

export const KEY = {
  composite: { hex: 0x3e7a75, label: 'Composite skin' },
  metal: { hex: 0xc4c8cb, label: 'Metal frames: aluminium or titanium' },
  acrylic: { hex: 0xc9a55a, label: 'Acrylic canopy' },
  unknown: { hex: 0x8a8f93, label: 'Not public' },
  lockheed: { hex: 0x4a6a86, label: 'Lockheed Martin, Fort Worth' },
  northrop: { hex: 0x84904f, label: 'Northrop Grumman, Palmdale' },
  marietta: { hex: 0x7c9fbd, label: 'Lockheed Martin, Marietta' },
  bae: { hex: 0x9e5d49, label: 'BAE Systems, Samlesbury' },
  shared: { hex: 0x7a6a8f, label: 'Lockheed Martin and Leonardo' },
  access: { hex: 0xe8a33a, label: 'Doors and access panels' },
  fanModule: { hex: 0x5a8fb8, label: 'Fan module' },
  powerModule: { hex: 0xd0743c, label: 'Power module: goes to the depot' },
  augmentor: { hex: 0x8a8f93, label: 'Augmentor' },
} as const;
export type KeyId = keyof typeof KEY;
export const css = (id: KeyId) => `#${KEY[id].hex.toString(16).padStart(6, '0')}`;

const side = THREE.DoubleSide;
const flat = (id: KeyId) => new THREE.MeshStandardMaterial({ color: KEY[id].hex, metalness: 0.1, roughness: 0.7, side });

/** Skin coloured by station, for parts that span a joint (the inlets): each section in its maker's colour. */
function bandMaterial(): THREE.MeshStandardMaterial {
  const m = flat('lockheed');
  m.onBeforeCompile = (sh) => {
    sh.uniforms.cA = { value: new THREE.Color(KEY.lockheed.hex) };
    sh.uniforms.cB = { value: new THREE.Color(KEY.northrop.hex) };
    sh.uniforms.cC = { value: new THREE.Color(KEY.marietta.hex) };
    sh.uniforms.cD = { value: new THREE.Color(KEY.bae.hex) };
    sh.uniforms.sA = { value: SPLICE.forward };
    sh.uniforms.sB = { value: SPLICE.centreWing };
    sh.uniforms.sC = { value: SPLICE.aft };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vStation;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvStation = -(modelMatrix * vec4(transformed, 1.0)).x;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vStation;\nuniform vec3 cA, cB, cC, cD;\nuniform float sA, sB, sC;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );',
        // A thin dark line marks each join.
        `vec3 band = vStation < sA ? cA : vStation < sB ? cB : vStation < sC ? cC : cD;
        float w = fwidth(vStation) * 1.5 + 0.012;
        band *= mix(0.35, 1.0, smoothstep(0.0, w, min(min(abs(vStation - sA), abs(vStation - sB)), abs(vStation - sC))));
        vec4 diffuseColor = vec4( band, opacity );`);
  };
  return m;
}

export function mapMaterials() {
  const composite = new THREE.MeshStandardMaterial({ color: KEY.composite.hex, metalness: 0, roughness: 0.6, transparent: true, opacity: 0.36, depthWrite: false, side });
  const acrylic = new THREE.MeshStandardMaterial({ color: KEY.acrylic.hex, metalness: 0, roughness: 0.2, transparent: true, opacity: 0.4, depthWrite: false, side });
  const makers: Record<Maker, THREE.MeshStandardMaterial> = { lockheed: flat('lockheed'), northrop: flat('northrop'), marietta: flat('marietta'), bae: flat('bae'), shared: flat('shared') };
  return { composite, acrylic, unknown: flat('unknown'), makers, band: bandMaterial() };
}
