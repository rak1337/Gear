// Plain materials for the airframe. The view swaps in textured versions (panel lines, sawtooth
// panels, wear); these keep the model buildable and testable without a canvas.
//
// Paint: the published colour is not public. Photographs read as a dark warm grey close to
// FS 36170 (see the 'paint' claim), slightly brown in sun. The coating is matte with a soft sheen.

import * as THREE from 'three';

export interface AirframeMaterials {
  paint: THREE.MeshPhysicalMaterial;
  panel: THREE.MeshPhysicalMaterial;
  glass: THREE.MeshPhysicalMaterial;
  duct: THREE.MeshStandardMaterial;
  exhaust: THREE.MeshStandardMaterial;
  gear: THREE.MeshStandardMaterial;
  tyre: THREE.MeshStandardMaterial;
  sensor: THREE.MeshPhysicalMaterial;
  /** Cockpit: tub and walls, consoles and panel, seat structure, cushions, handle stripes, screen. */
  interior: THREE.MeshStandardMaterial;
  console: THREE.MeshStandardMaterial;
  seat: THREE.MeshStandardMaterial;
  cushion: THREE.MeshStandardMaterial;
  handle: THREE.MeshStandardMaterial;
  black: THREE.MeshStandardMaterial;
  screen: THREE.MeshStandardMaterial;
  /** Weapons bay walls (white in photographs), missile body, bomb body. */
  bay: THREE.MeshStandardMaterial;
  missile: THREE.MeshStandardMaterial;
  bomb: THREE.MeshStandardMaterial;
  /** Radar array plate and its transmit/receive module tiles. Colours are illustrative. */
  radar: THREE.MeshStandardMaterial;
  module: THREE.MeshStandardMaterial;
  /** DAS windows: dark, with a faint gold cast in photographs, and less mirror-like than the EOTS. */
  das: THREE.MeshPhysicalMaterial;
  /** Fuselage frames, seen only in the materials map: bare machined metal. */
  frame: THREE.MeshStandardMaterial;
}

export function defaultMaterials(): AirframeMaterials {
  const side = THREE.DoubleSide;
  return {
    paint: new THREE.MeshPhysicalMaterial({ color: 0x5f5d59, metalness: 0.32, roughness: 0.46, clearcoat: 0.12, clearcoatRoughness: 0.6, side }),
    panel: new THREE.MeshPhysicalMaterial({ color: 0x6b6964, metalness: 0.3, roughness: 0.42, clearcoat: 0.12, clearcoatRoughness: 0.6, side }),
    // Canopy: one-piece, with a gold-tinted coating that shows in photographs.
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x2a2418, metalness: 0.7, roughness: 0.03, transparent: true, opacity: 0.88,
      clearcoat: 1, clearcoatRoughness: 0.02, iridescence: 0.6, iridescenceIOR: 1.8, iridescenceThicknessRange: [250, 420], side,
    }),
    duct: new THREE.MeshStandardMaterial({ color: 0x1b1b1c, metalness: 0.1, roughness: 0.85, side }),
    // Bare high-temperature alloys on the swivel duct, heat-tinted.
    exhaust: new THREE.MeshStandardMaterial({ color: 0x5a5552, metalness: 0.85, roughness: 0.38, side }),
    gear: new THREE.MeshStandardMaterial({ color: 0x8f8f8b, metalness: 0.15, roughness: 0.62, side }),
    tyre: new THREE.MeshStandardMaterial({ color: 0x141414, metalness: 0, roughness: 0.92, side }),
    sensor: new THREE.MeshPhysicalMaterial({ color: 0x1a1d22, metalness: 0.6, roughness: 0.05, clearcoat: 1, side }),
    // Cockpit interior reads as dark grey in photographs; consoles and panel a shade darker.
    interior: new THREE.MeshStandardMaterial({ color: 0x222426, metalness: 0.05, roughness: 0.85, side }),
    console: new THREE.MeshStandardMaterial({ color: 0x18191b, metalness: 0.1, roughness: 0.7, side }),
    seat: new THREE.MeshStandardMaterial({ color: 0x2a2b2c, metalness: 0.25, roughness: 0.6 }),
    cushion: new THREE.MeshStandardMaterial({ color: 0x3b3a35, metalness: 0, roughness: 0.95 }),
    handle: new THREE.MeshStandardMaterial({ color: 0xd8a810, metalness: 0, roughness: 0.6 }),
    black: new THREE.MeshStandardMaterial({ color: 0x111213, metalness: 0.1, roughness: 0.55 }),
    // The view sets an emissive map with the display formats.
    screen: new THREE.MeshStandardMaterial({ color: 0x020304, metalness: 0, roughness: 0.25, emissive: 0x0b1210 }),
    // Bays are painted white inside; AIM-120s are light grey; live JDAMs olive drab with a yellow band.
    bay: new THREE.MeshStandardMaterial({ color: 0xc9c9c4, metalness: 0.05, roughness: 0.7, side }),
    missile: new THREE.MeshStandardMaterial({ color: 0xb9bab6, metalness: 0.1, roughness: 0.5 }),
    bomb: new THREE.MeshStandardMaterial({ color: 0x4a4c3c, metalness: 0.15, roughness: 0.6 }),
    radar: new THREE.MeshStandardMaterial({ color: 0x2c2f2e, metalness: 0.5, roughness: 0.5 }),
    module: new THREE.MeshStandardMaterial({ color: 0xb08d4a, metalness: 0.8, roughness: 0.35 }),
    das: new THREE.MeshPhysicalMaterial({ color: 0x1c1a14, metalness: 0.35, roughness: 0.22, clearcoat: 0.5, clearcoatRoughness: 0.3, side }),
    frame: new THREE.MeshStandardMaterial({ color: 0xc4c8cb, metalness: 0.85, roughness: 0.32 }),
  };
}
