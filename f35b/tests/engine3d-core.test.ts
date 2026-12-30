import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { designFan } from '../src/spec/design/fan';
import { designFanParts } from '../src/spec/design/fanParts';
import { designEngine } from '../src/spec/design/engine';
import { designCore } from '../src/spec/design/core';
import { buildEngine } from '../src/engine3d/core';
import { walkParts, leaves, type Part } from '../src/engine3d/tree';
import { partAt } from '../src/engine3d/link';
import { restBoxes, spreads } from '../src/engine3d/explode';

const fan = designFan();
const eng = designEngine(fan);
const core = designCore(eng);
const { root, geos } = buildEngine(fan, designFanParts(fan), eng, core);
const all = [...walkParts(root)];
const find = (id: string) => all.find((p) => p.id === id)!;

function rMax(p: Part): number {
  const pos = geos.get(p.leaf!.geo)!.attributes.position, v = new THREE.Vector3();
  let r = 0;
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(p.leaf!.m); r = Math.max(r, Math.hypot(v.y, v.z)); }
  return r;
}

describe('the whole engine part tree', () => {
  it('finds every part from its own link', () => {
    for (const p of all) expect(partAt(root, p.id), p.id).toBe(p);
  });
  it('runs the modules front to back', () => {
    expect(root.id).toBe('f135');
    expect(root.children.map((c) => c.id.split('/').pop())).toEqual(['fan', 'inter', 'hpc', 'burner', 'hpt', 'lpt', 'shafts', 'aug', 'nozzle', 'bypass']);
    expect(root.children[0].parent).toBe(root);
  });

  it('gives every part a unique id and a label, and every leaf a known geometry', () => {
    const ids = new Set<string>();
    for (const p of all) {
      expect(ids.has(p.id), p.id).toBe(false);
      ids.add(p.id);
      expect(p.label.length, p.id).toBeGreaterThan(0);
      if (p.leaf) expect(geos.has(p.leaf.geo), p.id).toBe(true);
      else expect(p.children.length, p.id).toBeGreaterThan(0);
      for (const c of p.children) expect(c.parent).toBe(p);
    }
  });

  it('has every blade and vane of every core row as its own part', () => {
    for (const r of core.rows) {
      const node = all.find((p) => p.id.endsWith(`/${r.id.toLowerCase()}`))!;
      expect(node, r.id).toBeTruthy();
      expect(node.children.filter((c) => /\/(blade|vane)\d+$/.test(c.id)).length, r.id).toBe(r.Z);
    }
  });

  it('keeps every core blade inside its case', () => {
    for (const r of core.rows) {
      const node = all.find((p) => p.id.endsWith(`/${r.id.toLowerCase()}`))!;
      const b = node.children.find((c) => /\/(blade|vane)1$/.test(c.id))!;
      expect(rMax(b), r.id).toBeLessThan(r.rt + 1e-3);
    }
  });

  it('has every injector, gutter and nozzle flap', () => {
    expect(find('f135/burner/injectors').children.length).toBe(core.burner.injectors.n);
    expect(find('f135/aug/gutters').children.length).toBe(core.aug.gutters.n);
    expect(find('f135/nozzle/conv').children.length).toBe(core.nozzle.n);
    expect(find('f135/nozzle/div').children.length).toBe(core.nozzle.n);
  });

  it('sizes every part from figures that exist', () => {
    const ids = [...fan.F.all.keys()];
    for (const p of all) for (const f of p.figs ?? []) expect(ids.some((id) => id.startsWith(f)), `${p.id}: ${f}`).toBe(true);
  });

  it('puts the HP rotors on the HP spool and the LP turbine on the LP spool', () => {
    expect(find('f135/hpc/stage1/hpc1r').spool).toBe('hp');
    expect(find('f135/hpt/stage1/hpt1r').spool).toBe('hp');
    expect(find('f135/lpt/stage2/lpt2r').spool).toBe('lp');
  });

  it('spans the engine from the fan to the nozzle exit and comes apart', () => {
    const boxes = restBoxes(root, geos), b = boxes.get(root)!;
    expect(b.max.x).toBeCloseTo(eng.nozzle.x9, 2);
    expect(b.min.x).toBeLessThan(0);
    const moves = spreads(root, boxes);
    for (const c of root.children) expect(moves.get(c)!.length(), c.id).toBeGreaterThan(0);
    expect([...leaves(root)].length).toBeGreaterThan(2000);
  });
});
