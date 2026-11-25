import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { designFan } from '../src/spec/design/fan';
import { designFanParts } from '../src/spec/design/fanParts';
import { buildFan, leaves, walkParts } from '../src/engine3d/tree';
import { offsets, restBoxes, spreads } from '../src/engine3d/explode';

const fan = designFan();
const { root, geos } = buildFan(fan, designFanParts(fan));
const boxes = restBoxes(root, geos);
const moves = spreads(root, boxes);
const all = [...walkParts(root)];
const byId = (id: string) => all.find((p) => p.id === id)!;

describe('taking the fan apart', () => {
  it('leaves everything in place when nothing is open', () => {
    const off = offsets(root, moves, () => 0);
    for (const p of leaves(root)) expect(off.get(p)!.length(), p.id).toBe(0);
  });

  it('moves the stages apart front to back when the module is opened', () => {
    const off = offsets(root, moves, (p) => (p === root ? 1 : 0));
    const xs = ['stage1', 'stage2', 'stage3'].map((k) => off.get(byId(`fan/${k}`))!.x);
    expect(xs[0]).toBeLessThan(xs[1]);
    expect(xs[1]).toBeLessThan(xs[2]);
    expect(off.get(byId('fan/shaft'))!.y).toBeLessThan(0);
    expect(off.get(byId('fan/case'))!.y).toBeGreaterThan(0);
  });

  it('sends every blade of an opened rotor out along its own radius and keeps the disc on the axis', () => {
    const row = byId('fan/stage2/r2');
    const off = offsets(root, moves, (p) => (p === row ? 1 : 0));
    for (const c of row.children) {
      const o = off.get(c)!, ctr = boxes.get(c)!.getCenter(new THREE.Vector3());
      if (c.id.endsWith('/disc')) expect(o.length()).toBe(0);
      else expect(o.y * ctr.y + o.z * ctr.z, c.id).toBeGreaterThan(0);
    }
  });

  it('pulls a bolt and its nut apart along the bolt axis', () => {
    const set = byId('fan/stage1/j0/bolt1');
    const off = offsets(root, moves, (p) => (p === set ? 1 : 0));
    const [b, n] = set.children.map((c) => off.get(c)!);
    expect(b.x).toBeLessThan(0);
    expect(n.x).toBeGreaterThan(0);
    expect(Math.hypot(b.y, b.z, n.y, n.z)).toBe(0);
  });

  it('adds the moves of every opened level', () => {
    const chain = ['fan', 'fan/stage1', 'fan/stage1/j0', 'fan/stage1/j0/bolt1'].map(byId);
    const off = offsets(root, moves, (p) => (chain.includes(p) ? 1 : 0), 2);
    const nut = byId('fan/stage1/j0/bolt1/nut');
    const sum = chain.slice(1).concat(nut).reduce((a, p) => a.addScaledVector(moves.get(p)!, 2), new THREE.Vector3());
    expect(off.get(nut)!.distanceTo(sum)).toBeLessThan(1e-12);
  });
});
