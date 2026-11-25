import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { designFan } from '../src/spec/design/fan';
import { designFanParts } from '../src/spec/design/fanParts';
import { buildFan, leaves, walkParts, type Part } from '../src/engine3d/tree';

const fan = designFan();
const parts = designFanParts(fan);
const { root, geos } = buildFan(fan, parts);
const find = (id: string) => [...walkParts(root)].find((p) => p.id === id)!;

/** World box of a leaf at rest. */
function boxOf(p: Part): THREE.Box3 {
  const g = geos.get(p.leaf!.geo)!;
  if (!g.boundingBox) g.computeBoundingBox();
  return g.boundingBox!.clone().applyMatrix4(p.leaf!.m);
}
/** Largest radius of any vertex of a leaf at rest. */
function rMax(p: Part): number {
  const pos = geos.get(p.leaf!.geo)!.attributes.position, v = new THREE.Vector3();
  let r = 0;
  for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(p.leaf!.m); r = Math.max(r, Math.hypot(v.y, v.z)); }
  return r;
}

describe('the fan part tree', () => {
  it('gives every part a unique id and a label, and every leaf a known geometry', () => {
    const ids = new Set<string>();
    for (const p of walkParts(root)) {
      expect(ids.has(p.id), p.id).toBe(false);
      ids.add(p.id);
      expect(p.label.length, p.id).toBeGreaterThan(0);
      if (p.leaf) expect(geos.has(p.leaf.geo), p.id).toBe(true);
      else expect(p.children.length, p.id).toBeGreaterThan(0);
      for (const c of p.children) expect(c.parent).toBe(p);
    }
  });

  it('has the nose, the inlet guide vanes, three stages, the shaft line and the case', () => {
    expect(root.children.map((c) => c.id.split('/').pop())).toEqual(['nose', 'igv', 'stage1', 'stage2', 'stage3', 'shaft', 'case']);
  });

  it('has every blade and vane of every row as its own part', () => {
    for (const r of fan.rows) {
      const row = find(`fan/${r.stage ? `stage${r.stage}/` : ''}${r.id.toLowerCase()}`);
      expect(row.children.filter((c) => c.id.includes('/blade') || c.id.includes('/vane')).length, r.id).toBe(r.Z);
    }
  });

  it('has a bolt and a nut for every hole of every bolted joint', () => {
    for (const j of parts.joints) {
      const node = [...walkParts(root)].find((p) => p.id.endsWith(`/${j.id.toLowerCase()}`))!;
      const sets = node.children.filter((c) => c.id.includes('/bolt'));
      expect(sets.length, j.id).toBe(j.n);
      for (const s of sets) expect(s.children.map((c) => c.id.split('/').pop())).toEqual(['bolt', 'nut']);
    }
  });

  it('has every rolling element of both bearings', () => {
    for (const b of fan.bearings) {
      const node = find(`fan/shaft/${b.id.toLowerCase()}`);
      const els = [...leaves(node)].filter((p) => /\/(roller|ball)\d+$/.test(p.id));
      expect(els.length, b.id).toBe(b.Z);
    }
  });

  it('keeps every blade and vane inside the case bore', () => {
    for (const p of leaves(root)) if (/\/(blade|vane)\d+$/.test(p.id)) expect(rMax(p), p.id).toBeLessThanOrEqual(fan.fanCase.ri * 1.001);
  });

  it('puts every rotor bolt on its bolt circle', () => {
    for (const j of parts.joints) {
      const node = [...walkParts(root)].find((p) => p.id.endsWith(`/${j.id.toLowerCase()}`))!;
      for (const s of node.children.filter((c) => c.id.includes('/bolt'))) {
        const b = boxOf(s.children[0]), c = b.getCenter(new THREE.Vector3());
        expect(Math.hypot(c.y, c.z), s.id).toBeCloseTo(j.rbc, 3);
      }
    }
  });

  it('points every part at the figures that size it', () => {
    for (const p of walkParts(root)) for (const f of p.figs ?? []) expect([...fan.F.all.keys()].some((k) => k.startsWith(f)), `${p.id} ${f}`).toBe(true);
  });
});
