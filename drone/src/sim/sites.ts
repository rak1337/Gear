// Ready-made test sites. Positions in metres from the launch point; x east, y north.

import type { Obstacle, Site } from './world';

export type SiteId = 'field' | 'treeline' | 'powerline' | 'urban' | 'hills';

function treeRow(x0: number, y0: number, x1: number, y1: number, n: number, seed: number): Obstacle[] {
  const out: Obstacle[] = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const j = Math.sin((i + 1) * 12.9898 * seed) * 43758.5453;
    const r = j - Math.floor(j);
    out.push({ kind: 'tree', x: x0 + (x1 - x0) * u + (r - 0.5) * 3, y: y0 + (y1 - y0) * u + (r - 0.5) * 2, height: 11 + 6 * r, crown: 3 + 1.5 * r });
  }
  return out;
}

function street(): Obstacle[] {
  // A street running north between two rows of 6-10 storey blocks, 16 m wall to wall.
  const out: Obstacle[] = [];
  for (let k = 0; k < 6; k++) {
    const y = 25 + k * 24;
    const h = 22 + ((k * 7) % 4) * 3;
    out.push({ kind: 'building', x: -16, y, w: 16, d: 20, h });
    out.push({ kind: 'building', x: 16, y, w: 16, d: 20, h: h + 6 - ((k * 5) % 3) * 4 });
  }
  out.push({ kind: 'building', x: 0, y: 175, w: 50, d: 14, h: 30 });
  return out;
}

export const SITES: Record<SiteId, { label: string; note: string; site: Site }> = {
  field: { label: 'Open field', note: 'Flat grass, nothing to hit.', site: { terrain: 'flat', obstacles: [] } },
  treeline: {
    label: 'Tree line',
    note: 'A hedge of 11-17 m trees 40 m north, with a gap. Trees block some sky.',
    site: { terrain: 'flat', obstacles: [...treeRow(-60, 40, -8, 42, 9, 1), ...treeRow(8, 42, 60, 40, 9, 2)] },
  },
  powerline: {
    label: 'Power line crossing',
    note: 'An 11 kV line on steel poles 30 m east, conductors at 10 m. The depth sensor cannot see them.',
    site: { terrain: 'flat', obstacles: [{ kind: 'line', a: [30, -80], b: [30, 80], height: 10, sag: 0.8 }] },
  },
  urban: {
    label: 'Urban canyon',
    note: 'A street between 20-30 m buildings to the north. Steel bends the compass; walls hide satellites.',
    site: { terrain: 'flat', obstacles: street() },
  },
  hills: { label: 'Hills', note: 'Rolling ground up to 18 m high, launch from the valley floor.', site: { terrain: 'hills', obstacles: [] } },
};
