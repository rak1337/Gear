// Shared drawing materials: the "ink" and "paper" of the illustration.

import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

// Keep in step with the tokens in style.css.
export const COLOR = {
  paper: 0xf5f6f2,
  ink: 0x13233a,
  ink2: 0x536176,
  /** The second ink: construction lines, rotor discs, the route. Never a state. */
  blue: 0x2a64ad,
  grid: 0xc6cfb3,
  gridMajor: 0xa9b597,
  /** Ghosted parts on the bench. */
  ghost: 0xb4bdc6,
  warn: 0xff5a14,
  /** Selected part fill: a cool tint of the paper, so it reads without a second hue. */
  select: 0xcbd8e4,
  hover: 0xe3e9ee,
  /** The plate's spot tints: the ground and the haze at the horizon (style.css --horizon). */
  ground: 0xdde4cd,
  horizon: 0xe9efe6,
};

const rgb = (hex: number) => new THREE.Color(hex).toArray();

const lineMaterials: LineMaterial[] = [];
function line(params: ConstructorParameters<typeof LineMaterial>[0]) {
  const m = new LineMaterial(params);
  lineMaterials.push(m);
  return m;
}

/** Visible edges. */
export const inkLine = line({ color: COLOR.ink, linewidth: 1.3 });
/** Secondary construction lines: rotor discs, drop line. */
export const inkThin = line({ color: COLOR.ink2, linewidth: 1 });
/** Construction lines in the second ink: rotor discs, spin arrows, the drop line, the route. */
export const blueThin = line({ color: COLOR.blue, linewidth: 1 });
export const blueDashed = line({ color: COLOR.blue, linewidth: 1, dashed: true, dashSize: 0.04, gapSize: 0.03 });
export const inkDashed = line({ color: COLOR.ink2, linewidth: 1, dashed: true, dashSize: 0.04, gapSize: 0.03 });
export const warnLine = line({ color: COLOR.warn, linewidth: 2 });
/** Parts pushed back while another is selected. */
export const ghostLine = line({ color: COLOR.ghost, linewidth: 1 });
/** Hidden edges seen through the skin in X-ray. */
export const xrayLine = line({ color: COLOR.ink2, linewidth: 1 });
export const boldLine = line({ color: COLOR.ink, linewidth: 2 });

/** LineMaterial draws in screen pixels, so it must know the canvas size. */
export function setLineResolution(w: number, h: number) {
  for (const m of lineMaterials) m.resolution.set(w, h);
}

/** Line mode: surfaces are paper, so lines behind them disappear (hidden-line removal). */
export const paperFill = new THREE.MeshBasicMaterial({
  color: COLOR.paper,
  polygonOffset: true,
  polygonOffsetFactor: 1,
  polygonOffsetUnits: 1,
});

const fill = (color: number, outline: number) => {
  const m = new THREE.MeshBasicMaterial({ color, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  m.userData.outlineParameters = { color: rgb(outline) };
  return m;
};
export const ghostFill = fill(COLOR.paper, COLOR.ghost);
export const selectFill = fill(COLOR.select, COLOR.ink);
export const hoverFill = fill(COLOR.hover, COLOR.ink);

/** X-ray: the skin stops hiding what is behind it, but keeps a faint tone. */
export const xrayFill = new THREE.MeshBasicMaterial({ color: COLOR.paper, transparent: true, opacity: 0.35, depthWrite: false });
xrayFill.userData.outlineParameters = { visible: false };
export const xraySelect = new THREE.MeshBasicMaterial({ color: COLOR.select, transparent: true, opacity: 0.85, depthWrite: false });
xraySelect.userData.outlineParameters = { visible: false };
