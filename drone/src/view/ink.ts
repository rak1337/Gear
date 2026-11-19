// Shared drawing materials: the "ink" and "paper" of the illustration.

import * as THREE from 'three';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';

export const COLOR = {
  paper: 0xeef0ec,
  ink: 0x22303a,
  ink2: 0x5d6b74,
  grid: 0xd3d9d6,
  gridMajor: 0xb7c0c0,
  warn: 0xff4f00,
  /** Selected part fill: a cool tint of the plate colour, so it reads without a second hue. */
  select: 0xc3cfd5,
  hover: 0xdde3e1,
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
export const inkDashed = line({ color: COLOR.ink2, linewidth: 1, dashed: true, dashSize: 0.04, gapSize: 0.03 });
export const warnLine = line({ color: COLOR.warn, linewidth: 2 });
/** Parts pushed back while another is selected. */
export const ghostLine = line({ color: COLOR.gridMajor, linewidth: 1 });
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
export const ghostFill = fill(COLOR.paper, COLOR.gridMajor);
export const selectFill = fill(COLOR.select, COLOR.ink);
export const hoverFill = fill(COLOR.hover, COLOR.ink);

/** X-ray: the skin stops hiding what is behind it, but keeps a faint tone. */
export const xrayFill = new THREE.MeshBasicMaterial({ color: COLOR.paper, transparent: true, opacity: 0.35, depthWrite: false });
xrayFill.userData.outlineParameters = { visible: false };
export const xraySelect = new THREE.MeshBasicMaterial({ color: COLOR.select, transparent: true, opacity: 0.85, depthWrite: false });
xraySelect.userData.outlineParameters = { visible: false };
