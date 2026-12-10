// The ship as meshes: the flight deck (with Queen Elizabeth's ramp), the hull down to the water, and
// the islands. Built in deck coordinates turned into model space: x = −u (bow at x = 0, aft −x), y up
// from the flat deck, z starboard. Sizes from src/spec/sea.ts; the markings are drawn for legibility
// and are not a copy of either ship's real deck plan (claim shipShapes).

import * as THREE from 'three';
import { SHIP, deckEdges, rampAt, type Ship, type ShipSpec } from '../spec/sea';

/** Rows along the deck, m apart, and columns across it. */
const ROW = 2, COLS = 18;
/** The waterline starts this far aft of the bow and ends this far forward of the stern, m. */
const BOW_RAKE = 14, STERN_IN = 6;

function rows(s: ShipSpec): number[] {
  const out: number[] = [];
  for (let u = 0; u < s.length; u += ROW) out.push(u);
  for (const [u] of s.outline) out.push(u);
  if (s.ramp) for (let u = 0; u < s.ramp.length; u += 0.5) out.push(u);
  return [...new Set([...out, s.length])].sort((a, b) => a - b);
}

/** Flight deck top, with uv over the ship's full length and width for the markings. */
function deckGeometry(s: ShipSpec): THREE.BufferGeometry {
  const us = rows(s), pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const w = s.width;
  for (const u of us) {
    const [p, q] = deckEdges(s, u)!, y = rampAt(s.ramp, u).y;
    for (let j = 0; j <= COLS; j++) {
      const z = p + ((q - p) * j) / COLS;
      pos.push(-u, y, z);
      uv.push(u / s.length, 1 - (z + w / 2) / w);
    }
  }
  const n = COLS + 1;
  for (let i = 0; i + 1 < us.length; i++) for (let j = 0; j < COLS; j++) {
    const a = i * n + j, b = a + 1, c = a + n, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Hull: the deck edge run down to a narrower, shorter waterline, with a bow face and a transom. */
function hullGeometry(s: ShipSpec): THREE.BufferGeometry {
  const us = rows(s), pos: number[] = [], idx: number[] = [];
  const water = (u: number) => BOW_RAKE + (u * (s.length - BOW_RAKE - STERN_IN)) / s.length;
  const quad = (a: number[], b: number[], c: number[], d: number[]) => {
    const i = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    idx.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
  };
  const y0 = -s.freeboard - 1;
  for (let i = 0; i + 1 < us.length; i++) {
    const [u0, u1] = [us[i], us[i + 1]];
    const e0 = deckEdges(s, u0)!, e1 = deckEdges(s, u1)!, h0 = rampAt(s.ramp, u0).y, h1 = rampAt(s.ramp, u1).y;
    // Port side faces −z, starboard +z: the winding keeps both outward.
    quad([-u0, h0, e0[0]], [-u1, h1, e1[0]], [-water(u0), y0, e0[0] * s.waterline], [-water(u1), y0, e1[0] * s.waterline]);
    quad([-u1, h1, e1[1]], [-u0, h0, e0[1]], [-water(u1), y0, e1[1] * s.waterline], [-water(u0), y0, e0[1] * s.waterline]);
  }
  for (const [u, sign] of [[0, 1], [s.length, -1]] as const) {
    const [p, q] = deckEdges(s, u)!, h = rampAt(s.ramp, u).y;
    for (let j = 0; j < COLS; j++) {
      const z0 = p + ((q - p) * j) / COLS, z1 = p + ((q - p) * (j + 1)) / COLS;
      const top0 = [-u, h, z0], top1 = [-u, h, z1];
      const bot0 = [-water(u), y0, z0 * s.waterline], bot1 = [-water(u), y0, z1 * s.waterline];
      if (sign > 0) quad(top1, top0, bot1, bot0);
      else quad(top0, top1, bot0, bot1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Non-skid deck with its lines: the take-off line, the spot, the deck-edge lines, and wear. */
function deckTexture(ship: Ship): THREE.CanvasTexture {
  const s = SHIP[ship];
  const W = 2048, Hpx = Math.round((W * s.width) / s.length / 64) * 64;
  const c = document.createElement('canvas');
  c.width = W; c.height = Hpx;
  const g = c.getContext('2d')!;
  const X = (u: number) => (u / s.length) * W, Y = (z: number) => ((z + s.width / 2) / s.width) * Hpx, M = W / s.length;
  g.fillStyle = '#4a4c4d';
  g.fillRect(0, 0, W, Hpx);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 60000; i++) {
    const v = 58 + rnd() * 30;
    g.fillStyle = `rgba(${v},${v + 1},${v + 3},${0.25 + rnd() * 0.3})`;
    g.fillRect(rnd() * W, rnd() * Hpx, 1.5, 1.5);
  }
  // Exhaust and tyre wear along the take-off line and round the spot.
  const smudge = (u: number, z: number, r: number, a: number) => {
    const gr = g.createRadialGradient(X(u), Y(z), 0, X(u), Y(z), r * M);
    gr.addColorStop(0, `rgba(28,26,24,${a})`);
    gr.addColorStop(1, 'rgba(28,26,24,0)');
    g.fillStyle = gr;
    g.fillRect(X(u) - r * M, Y(z) - r * M, 2 * r * M, 2 * r * M);
  };
  for (let u = 20; u < s.length - 10; u += 9) smudge(u, s.runwayZ, 5, 0.16);
  smudge(s.spot.u, s.spot.z, 11, 0.45);
  g.lineCap = 'butt';
  // Take-off line: dashed white along the runway, solid up the ramp.
  g.strokeStyle = 'rgba(236,236,230,0.9)';
  g.lineWidth = 0.35 * M;
  g.setLineDash([6 * M, 6 * M]);
  g.beginPath(); g.moveTo(X(s.length - 4), Y(s.runwayZ)); g.lineTo(X(s.ramp ? s.ramp.length : 0), Y(s.runwayZ)); g.stroke();
  g.setLineDash([]);
  if (s.ramp) { g.beginPath(); g.moveTo(X(s.ramp.length), Y(s.runwayZ)); g.lineTo(X(0), Y(s.runwayZ)); g.stroke(); }
  // Deck-edge safety lines, inset from the edge.
  g.strokeStyle = 'rgba(226,226,220,0.75)';
  g.lineWidth = 0.25 * M;
  for (const side of [0, 1]) {
    g.beginPath();
    for (let u = 2; u <= s.length - 2; u += 2) {
      const e = deckEdges(s, u)!;
      const z = side ? e[1] - 1.2 : e[0] + 1.2;
      if (u === 2) g.moveTo(X(u), Y(z)); else g.lineTo(X(u), Y(z));
    }
    g.stroke();
  }
  // The landing spot: a yellow ring and its lead-in line from the port edge.
  g.strokeStyle = '#e2b53a';
  g.lineWidth = 0.4 * M;
  g.beginPath(); g.arc(X(s.spot.u), Y(s.spot.z), 7.5 * M, 0, Math.PI * 2); g.stroke();
  g.beginPath(); g.moveTo(X(s.spot.u), Y(deckEdges(s, s.spot.u)![0] + 1.5)); g.lineTo(X(s.spot.u), Y(s.spot.z - 7.5)); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A dark band just under the deck edge, all round: the open galleries and the deck's shadow line. */
function galleryGeometry(s: ShipSpec): THREE.BufferGeometry {
  const us = rows(s), pos: number[] = [], idx: number[] = [];
  const top = -0.6, bottom = -2.4, out = 0.06;
  const quad = (a: number[], b: number[], c: number[], d: number[]) => {
    const i = pos.length / 3;
    pos.push(...a, ...b, ...c, ...d);
    idx.push(i, i + 2, i + 1, i + 1, i + 2, i + 3);
  };
  for (let i = 0; i + 1 < us.length; i++) {
    const [u0, u1] = [us[i], us[i + 1]];
    const e0 = deckEdges(s, u0)!, e1 = deckEdges(s, u1)!, h0 = rampAt(s.ramp, u0).y, h1 = rampAt(s.ramp, u1).y;
    quad([-u0, h0 + top, e0[0] - out], [-u1, h1 + top, e1[0] - out], [-u0, h0 + bottom, e0[0] - out], [-u1, h1 + bottom, e1[0] - out]);
    quad([-u1, h1 + top, e1[1] + out], [-u0, h0 + top, e0[1] + out], [-u1, h1 + bottom, e1[1] + out], [-u0, h0 + bottom, e0[1] + out]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export interface ShipModel {
  root: THREE.Group;
  /** The flight deck mesh, which takes the jet's shadow. */
  deck: THREE.Mesh;
}

export function buildShip(ship: Ship): ShipModel {
  const s = SHIP[ship];
  const root = new THREE.Group();
  root.name = `ship-${ship}`;
  const grey = new THREE.MeshStandardMaterial({ color: ship === 'qe' ? 0x6c7378 : 0x697075, roughness: 0.72, metalness: 0.05 });
  const deck = new THREE.Mesh(deckGeometry(s), new THREE.MeshStandardMaterial({ map: deckTexture(ship), roughness: 0.9, metalness: 0 }));
  deck.name = 'flight-deck';
  deck.receiveShadow = true;
  const hull = new THREE.Mesh(hullGeometry(s), grey);
  hull.name = 'hull';
  hull.receiveShadow = true;
  const gallery = new THREE.Mesh(galleryGeometry(s), new THREE.MeshStandardMaterial({ color: 0x23282c, roughness: 0.9 }));
  root.add(deck, hull, gallery);
  // Islands: a tapered block each, a dark band of bridge windows near the top, and a mast.
  const glass = new THREE.MeshStandardMaterial({ color: 0x1c2328, roughness: 0.15, metalness: 0.3 });
  s.islands.forEach((i, k) => {
    const len = i.u1 - i.u0, wid = i.z1 - i.z0;
    const geo = new THREE.BoxGeometry(len, i.h, wid);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < p.count; v++) if (p.getY(v) > 0) { p.setX(v, p.getX(v) * 0.86); p.setZ(v, p.getZ(v) * 0.82); }
    geo.computeVertexNormals();
    const block = new THREE.Mesh(geo, grey);
    block.position.set(-(i.u0 + i.u1) / 2, i.h / 2, (i.z0 + i.z1) / 2);
    block.name = `island-${k}`;
    const band = new THREE.Mesh(new THREE.BoxGeometry(len * 0.88, 1.6, wid * 0.86), glass);
    band.position.set(block.position.x, i.h - 3, block.position.z);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 12, 8), grey);
    mast.position.set(block.position.x, i.h + 6, block.position.z);
    root.add(block, band, mast);
  });
  return { root, deck };
}
