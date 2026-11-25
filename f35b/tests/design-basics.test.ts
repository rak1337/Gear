import { describe, expect, it } from 'vitest';
import { Figures, fmt, worst } from '../src/spec/design/figure';
import { rules } from '../src/spec/design/rules';
import { camberY, polygonArea, sectionArea, sectionOutline, thickness } from '../src/spec/design/airfoil';
import { sourceById } from '../src/spec/sources';

describe('figure registry', () => {
  it('rejects duplicates, non-numbers and unknown sources', () => {
    const F = new Figures();
    F.add('a', 'A', 1, 'm', 'official', ['mattingly'], 'x');
    expect(() => F.add('a', 'A', 1, 'm', 'official', ['mattingly'], 'x')).toThrow();
    expect(() => F.add('b', 'B', NaN, 'm', 'official', ['mattingly'], 'x')).toThrow();
    expect(() => F.add('c', 'C', 1, 'm', 'official', ['no-such-source'], 'x')).toThrow();
  });
  it('a derived figure takes the worst grade and every source', () => {
    const F = new Figures();
    F.add('a', 'A', 1, 'm', 'official', ['mattingly'], 'x');
    F.add('b', 'B', 2, 'm', 'approx', ['dixon'], 'x');
    F.derive('c', 'C', 3, 'm', ['a', 'b'], 'a + b');
    expect(F.get('c').grade).toBe('approx');
    expect(F.get('c').sources.sort()).toEqual(['dixon', 'mattingly']);
    expect(worst('official', 'analyst')).toBe('analyst');
  });
  it('formats lengths in millimetres and speeds in rpm', () => {
    const F = new Figures();
    F.add('l', 'L', 0.5293, 'm', 'approx', ['fitted'], 'x');
    F.add('w', 'W', (9000 * 2 * Math.PI) / 60, 'rad/s', 'approx', ['fitted'], 'x');
    expect(fmt(F.get('l'))).toBe('529 mm');
    expect(fmt(F.get('w'))).toBe('9,000 rpm');
  });
});

describe('design rules', () => {
  const R = rules();
  it('every rule is finite, explained and sourced', () => {
    for (const f of R.all.values()) {
      expect(Number.isFinite(f.si), f.id).toBe(true);
      expect(f.how.length, f.id).toBeGreaterThan(5);
      expect(f.sources.length, f.id).toBeGreaterThan(0);
      for (const s of f.sources) expect(() => sourceById(s)).not.toThrow();
    }
  });
  it('carries the handbook titanium allowables', () => {
    expect(R.v('ti.ftu') / 1e6).toBeCloseTo(896, 0);
    expect(R.v('ti.rho')).toBeCloseTo(4429, -1);
    expect(R.v('burstRatio')).toBe(1.2);
  });
});

describe('double-circular-arc sections', () => {
  it('the camber line rises to the arc sagitta at mid chord and is zero at the edges', () => {
    const c = 0.1, th = (30 * Math.PI) / 180;
    expect(camberY(c, th, 0)).toBeCloseTo(0, 9);
    expect(camberY(c, th, c)).toBeCloseTo(0, 9);
    const R = c / (2 * Math.sin(th / 2));
    expect(camberY(c, th, c / 2)).toBeCloseTo(R * (1 - Math.cos(th / 2)), 9);
  });
  it('negative camber mirrors the camber line below the chord', () => {
    const c = 0.15, th = 0.15;
    for (const x of [0, 0.02, c / 2, 0.11, c]) expect(camberY(c, -th, x)).toBeCloseTo(-camberY(c, th, x), 12);
  });
  it('thickness peaks at tc times chord', () => {
    expect(thickness(0.2, 0.05, 0.1)).toBeCloseTo(0.01, 12);
  });
  it('the outline encloses two thirds of thickness times chord, whatever the camber and stagger', () => {
    const s = { chord: 0.15, camber: 0.6, stagger: 0.7, tc: 0.06 };
    expect(polygonArea(sectionOutline(s, 200)) / sectionArea(s.chord, s.tc)).toBeCloseTo(1, 3);
  });
});
