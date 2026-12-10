import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { claim, si } from '../src/spec/f35b';
import { sourceById } from '../src/spec/sources';
import { HTAIL, WING, LAYOUT, DETAIL, PANELS } from '../src/spec/geometry';
import { FIGURES, VARIANTS, VARIANT_DETAIL, DIFFERENCES, fig, figId, variantPanels, variantShape, type Variant } from '../src/spec/variants';
import { buildAirframe } from '../src/model/airframe';

const half = (v: Variant) => variantShape(v).wing.span / 2;

describe('variant figures', () => {
  it('has every figure for every variant, from an official source', () => {
    for (const v of VARIANTS) for (const f of FIGURES) {
      const c = claim(figId(v, f));
      expect(c.si, `${v} ${f}`).toBeTypeOf('number');
      expect(c.grade, `${v} ${f}`).toBe('official');
      expect(c.sources.map((s) => sourceById(s).grade), `${v} ${f}`).toContain('official');
    }
  });
  it('keeps the B’s own claims as its column', () => {
    expect(figId('B', 'length')).toBe('length');
    expect(fig('B', 'span')).toBe(si('span'));
    expect(fig('B', 'fuel')).toBe(si('fuel'));
  });
  it('reads as the sheet does: the C biggest, the B heaviest for its size and shortest-legged', () => {
    expect(fig('C', 'span')).toBeGreaterThan(fig('A', 'span'));
    expect(fig('A', 'span')).toBe(fig('B', 'span'));
    expect(fig('C', 'wingArea') / fig('A', 'wingArea')).toBeCloseTo(668 / 460, 2);
    expect(fig('B', 'fuel')).toBeLessThan(fig('A', 'fuel'));
    expect(fig('A', 'fuel')).toBeLessThan(fig('C', 'fuel'));
    expect(fig('B', 'emptyMass')).toBeGreaterThan(fig('A', 'emptyMass'));
    expect(fig('A', 'gLimit')).toBe(9);
  });
  it('lists each difference with its claims, and says which variants have it', () => {
    for (const d of DIFFERENCES) {
      for (const id of d.claims) expect(() => claim(id), d.label).not.toThrow();
      expect(VARIANTS.some((v) => d.has[v]), d.label).toBe(true);
    }
  });
});

describe('variant shapes', () => {
  it('reproduces each published span and wing area', () => {
    for (const v of VARIANTS) {
      const w = variantShape(v).wing;
      expect(w.span, v).toBeCloseTo(fig(v, 'span'), 9);
      expect(((w.rootChord + w.tipChord) / 2) * w.span, v).toBeCloseTo(fig(v, 'wingArea'), 6);
    }
  });
  it('keeps the B’s wing for the A, and the B’s sweeps and trailing edge for the C', () => {
    const a = variantShape('A').wing, c = variantShape('C').wing;
    expect(a.rootChord).toBeCloseTo(WING.rootChord, 9);
    expect(a.apexS).toBeCloseTo(WING.apexS, 9);
    // Same leading-edge sweep: tip leading edge sits at half-span × tan(sweep) behind the apex.
    expect(Math.atan2(c.tipLE, half('C'))).toBeCloseTo(si('leSweep'), 9);
    const teB = WING.apexS + WING.rootChord, teC = c.apexS + c.rootChord;
    expect(teC).toBeCloseTo(teB, 9);
    expect(Math.atan2(c.tipLE + c.tipChord - c.rootChord, half('C'))).toBeCloseTo(si('teSweep'), 9);
    // The extra chord moves the C's leading edge forward, but not past the inlet lip.
    expect(c.apexS).toBeLessThan(WING.apexS);
    expect(c.apexS).toBeGreaterThan(LAYOUT.inlet.s);
  });
  it('scales the A and C tails from the B’s by the published tail-span ratios', () => {
    for (const v of VARIANTS) {
      expect(variantShape(v).tail.tipZ / HTAIL.tipZ, v).toBeCloseTo(fig(v, 'tailSpan') / fig('B', 'tailSpan'), 9);
    }
  });
  it('gives only the B the lift fan, only the A the gun, the A and C the hook, the C the fold', () => {
    const s = Object.fromEntries(VARIANTS.map((v) => [v, variantShape(v)])) as Record<Variant, ReturnType<typeof variantShape>>;
    expect(VARIANTS.filter((v) => s[v].liftFan)).toEqual(['B']);
    expect(VARIANTS.filter((v) => s[v].gun)).toEqual(['A']);
    expect(VARIANTS.filter((v) => s[v].hook)).toEqual(['A', 'C']);
    expect(VARIANTS.filter((v) => s[v].foldZ !== null)).toEqual(['C']);
    expect(s.C.foldZ!).toBeGreaterThan(WING.rootZ);
    expect(s.C.foldZ!).toBeLessThan(half('C'));
    expect(s.C.foldZ).toBe(VARIANT_DETAIL.foldZ);
  });
});

describe('variant skin panels', () => {
  const doorPanel = (p: { s0: number; face: number }) => p.face === 1 && Math.abs(p.s0 - DETAIL.liftDoor.s0) < 0.05;
  it('keeps the B’s panel map for the B', () => {
    expect(variantPanels('B')).toBe(PANELS);
  });
  it('drops the lift-fan door outline from the A and C, and gives only the A a receptacle door', () => {
    const r = VARIANT_DETAIL.receptacle;
    const isReceptacle = (p: { s0: number; s1: number; face: number }) => p.face === 1 && p.s0 === r.s0 && p.s1 === r.s1;
    expect(PANELS.some(doorPanel)).toBe(true);
    for (const v of ['A', 'C'] as const) expect(variantPanels(v).some(doorPanel), v).toBe(false);
    expect(VARIANTS.map((v) => variantPanels(v).some(isReceptacle))).toEqual([true, false, false]);
  });
});

describe('built variants', () => {
  const built = Object.fromEntries(VARIANTS.map((v) => [v, buildAirframe(undefined, v)])) as Record<Variant, ReturnType<typeof buildAirframe>>;
  const size = (v: Variant) => {
    const box = new THREE.Box3().setFromObject(built[v].root);
    return { box, size: box.getSize(new THREE.Vector3()) };
  };
  // The same bar as the B: length, span and height within 1.5% of the official figures.
  it.each(VARIANTS)('F-35%s matches its published length, span and height within 1.5%%', (v) => {
    const { box, size: s } = size(v);
    expect(Math.abs(s.x / fig(v, 'length') - 1)).toBeLessThan(0.015);
    expect(Math.abs(s.z / fig(v, 'span') - 1)).toBeLessThan(0.015);
    expect(Math.abs(box.max.y / fig(v, 'height') - 1)).toBeLessThan(0.015);
    expect(box.min.y).toBeCloseTo(0, 2);
    expect(box.max.x).toBeCloseTo(0, 6);
    expect(box.max.z + box.min.z).toBeCloseTo(0, 6);
  });
  it('builds the B exactly as the main model', () => {
    const main = new THREE.Box3().setFromObject(buildAirframe().root);
    const b = size('B').box;
    expect(b.min.distanceTo(main.min)).toBeLessThan(1e-9);
    expect(b.max.distanceTo(main.max)).toBeCloseTo(0, 9);
  });
  it('orders the measured tail spans as the published ones', () => {
    const tail = (v: Variant) => new THREE.Box3().setFromObject(built[v].root.getObjectByName('stabilator-stbd')!).max.z * 2;
    expect(tail('A') / tail('B')).toBeCloseTo(fig('A', 'tailSpan') / fig('B', 'tailSpan'), 2);
    expect(tail('C') / tail('B')).toBeCloseTo(fig('C', 'tailSpan') / fig('B', 'tailSpan'), 2);
  });
  it('carries each variant’s own parts and none of the others’', () => {
    const has = (v: Variant, name: string) => !!built[v].root.getObjectByName(name);
    expect(VARIANTS.map((v) => has(v, 'liftFanDoor'))).toEqual([false, true, false]);
    expect(VARIANTS.map((v) => has(v, 'swivel'))).toEqual([false, true, false]);
    expect(VARIANTS.map((v) => has(v, 'nozzle'))).toEqual([true, false, true]);
    expect(VARIANTS.map((v) => has(v, 'gunBlister'))).toEqual([true, false, false]);
    expect(VARIANTS.map((v) => has(v, 'hookHump'))).toEqual([true, false, true]);
    expect(VARIANTS.map((v) => has(v, 'wingFold-stbd'))).toEqual([false, false, true]);
  });
  it('folds the C’s outer wings up about the fold line, and narrows the span', () => {
    const c = built.C;
    const spread = new THREE.Box3().setFromObject(c.root).getSize(new THREE.Vector3()).z;
    c.setFold(1);
    c.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(c.root);
    expect(box.max.z).toBeLessThan(spread / 2 - 1);
    expect(box.max.z).toBeGreaterThan(VARIANT_DETAIL.foldZ - 0.05);
    expect(box.max.z + box.min.z).toBeCloseTo(0, 6);
    c.setFold(0);
    c.root.updateMatrixWorld(true);
    expect(new THREE.Box3().setFromObject(c.root).getSize(new THREE.Vector3()).z).toBeCloseTo(spread, 6);
  });
  it('puts the A’s gun blister on the upper left, behind the cockpit', () => {
    const g = new THREE.Box3().setFromObject(built.A.root.getObjectByName('gunBlister')!);
    const c = g.getCenter(new THREE.Vector3());
    expect(c.z).toBeLessThan(-0.3); // port: z is starboard
    expect(-c.x).toBeGreaterThan(LAYOUT.canopy.s1);
    expect(c.y).toBeGreaterThan(1.5);
  });
});
