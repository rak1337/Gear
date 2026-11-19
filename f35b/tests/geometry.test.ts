import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { CLAIMS, si } from '../src/spec/f35b';
import { SOURCES, sourceById } from '../src/spec/sources';
import { planform, WING, LAYOUT } from '../src/spec/geometry';
import { buildAirframe } from '../src/model/airframe';

describe('claims', () => {
  it('cites only known sources, and every claim has a grade and something to show', () => {
    for (const c of CLAIMS) {
      expect(c.sources.length, c.id).toBeGreaterThan(0);
      for (const s of c.sources) expect(() => sourceById(s)).not.toThrow();
      expect(c.shown.length, c.id).toBeGreaterThan(3);
    }
    expect(new Set(CLAIMS.map((c) => c.id)).size).toBe(CLAIMS.length);
    expect(new Set(SOURCES.map((s) => s.id)).size).toBe(SOURCES.length);
  });
  it('labels every non-official claim with a note or a non-official source', () => {
    for (const c of CLAIMS.filter((c) => c.grade !== 'official')) {
      expect(c.sources.some((s) => sourceById(s).grade !== 'official') || !!c.note, c.id).toBe(true);
    }
  });
});

describe('wing planform', () => {
  const p = planform(si('span'), si('wingArea'), si('leSweep'), si('teSweep'));
  it('reproduces the published span and area', () => {
    expect(p.span).toBeCloseTo(10.7, 9);
    const area = ((p.rootChord + p.tipChord) / 2) * p.span;
    expect(area).toBeCloseTo(42.7, 6);
  });
  it('has the sweeps it was given', () => {
    const half = p.span / 2;
    expect(Math.atan2(p.tipLE, half)).toBeCloseTo(si('leSweep'), 9);
    const tipTE = p.tipLE + p.tipChord;
    expect(Math.atan2(tipTE - p.rootChord, half)).toBeCloseTo(si('teSweep'), 9);
  });
  it('gives a fighter-like taper', () => {
    expect(p.tipChord / p.rootChord).toBeGreaterThan(0.15);
    expect(p.tipChord / p.rootChord).toBeLessThan(0.35);
    expect(WING.rootChord).toBeCloseTo(p.rootChord, 12);
  });
});

describe('built airframe', () => {
  const air = buildAirframe();
  const box = new THREE.Box3().setFromObject(air.root);
  const size = box.getSize(new THREE.Vector3());
  // Model axes: x forward, y up, z starboard; the ground is y = 0.
  it('matches the published length, span and height within 1.5%', () => {
    expect(Math.abs(size.x / si('length') - 1)).toBeLessThan(0.015);
    expect(Math.abs(size.z / si('span') - 1)).toBeLessThan(0.015);
    expect(Math.abs(box.max.y / si('height') - 1)).toBeLessThan(0.015);
  });
  it('sits on its wheels at y = 0, nose at x = 0', () => {
    expect(box.min.y).toBeCloseTo(0, 2);
    expect(box.max.x).toBeCloseTo(0, 6);
  });
  it('is mirror-symmetric about the centreline', () => {
    expect(box.max.z + box.min.z).toBeCloseTo(0, 6);
  });
  it('places the lift fan behind the cockpit and the engine nozzle at the tail', () => {
    expect(LAYOUT.liftFan.s).toBeGreaterThan(LAYOUT.canopy.s1);
    expect(LAYOUT.nozzle.s).toBeGreaterThan(LAYOUT.engineFace.s + si('engLength') * 0.8);
  });
});
