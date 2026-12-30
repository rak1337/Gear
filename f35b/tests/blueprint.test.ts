import { describe, expect, it } from 'vitest';
import { DISCLAIMER, hatchLines, type Entity, type P, type Sheet } from '../src/blueprint/sheet';
import { toSVG } from '../src/blueprint/svg';
import { dxfText, toDXF } from '../src/blueprint/dxf';
import { sheets } from '../src/blueprint/sheets';

const all = sheets();

function points(e: Entity): P[] {
  switch (e.t) {
    case 'line': return [e.a, e.b];
    case 'poly': return e.pts;
    case 'circle': return [[e.c[0] - e.r, e.c[1] - e.r], [e.c[0] + e.r, e.c[1] + e.r]];
    case 'arc': return Array.from({ length: 17 }, (_, i) => { const a = ((e.a0 + ((e.a1 - e.a0) * i) / 16) * Math.PI) / 180; return [e.c[0] + e.r * Math.cos(a), e.c[1] + e.r * Math.sin(a)] as P; });
    case 'text': return [e.at];
  }
}

describe('hatching', () => {
  it('keeps every hatch line inside the outline', () => {
    const sq: P[] = [[0, 0], [10, 0], [10, 10], [0, 10]];
    const ls = hatchLines(sq, 45, 1);
    expect(ls.length).toBeGreaterThan(10);
    for (const [a, b] of ls) for (const [x, y] of [a, b]) {
      expect(x).toBeGreaterThanOrEqual(-1e-9); expect(x).toBeLessThanOrEqual(10 + 1e-9);
      expect(y).toBeGreaterThanOrEqual(-1e-9); expect(y).toBeLessThanOrEqual(10 + 1e-9);
    }
  });
});

describe('the drawing set', () => {
  it('calls out the fan on the general arrangement as a detail drawn on FAN-01', () => {
    const ga = all.find((s) => s.id === 'GA-01')!, fan = all.find((s) => s.id === 'FAN-01')!;
    const texts = ga.entities.filter((e): e is Extract<Entity, { t: 'text' }> => e.t === 'text').map((e) => e.s);
    expect(texts).toContain('A');
    const ref = texts.find((s) => s.startsWith('Detail A'));
    expect(ref).toBeDefined();
    expect(ref).toContain('FAN-01');
    expect(ref).toContain(`1:${fan.views[0].scale}`);
    expect(ga.entities.some((e) => e.t === 'circle' && e.layer === 'center')).toBe(true);
  });

  it('has the general arrangement, the fan sheets and a sheet per core module, with distinct ids', () => {
    expect(all.map((s) => s.id)).toEqual(['GA-01', 'FAN-01', 'FAN-02', 'FAN-03', 'FAN-04', 'HPC-01', 'COMB-01', 'HPT-01', 'LPT-01', 'AUG-01', '3BSM-01', 'LIFT-01', 'LIFT-02']);
  });

  it('numbers the sheets 1 to N of N in drawing-set order', () => {
    all.forEach((s, i) => {
      const no = s.entities.find((e) => e.t === 'text' && /^\d+ of \d+$/.test(e.s));
      expect(no && no.t === 'text' ? no.s : '', s.id).toBe(`${i + 1} of ${all.length}`);
    });
  });

  describe.each(all.map((s) => [s.id, s] as [string, Sheet]))('%s', (_, s) => {
    it('carries the disclaimer in its title block', () => {
      expect(s.entities.some((e) => e.t === 'text' && e.s === DISCLAIMER)).toBe(true);
    });
    it('has section, orthographic and exploded views and a parts list', () => {
      const kinds = new Set(s.views.map((v) => v.kind));
      expect(kinds.has('section')).toBe(true);
      expect(kinds.has('ortho')).toBe(true);
      expect(kinds.has('exploded')).toBe(true);
      expect(s.parts.length).toBeGreaterThan(0);
    });
    it('dimensions only registered figures, and draws each at its value', () => {
      expect(s.dims.length).toBeGreaterThan(3);
      for (const d of s.dims) {
        const f = s.F.get(d.figureId);
        expect(f, d.figureId).toBeDefined();
        if (d.drawn !== undefined) expect(Math.abs(d.drawn - Math.abs(f.si)) / Math.abs(f.si), d.figureId).toBeLessThan(1e-6);
      }
    });
    it('keeps every entity on the paper', () => {
      for (const e of s.entities) for (const [x, y] of points(e)) {
        expect(x, `${e.t} ${e.layer}`).toBeGreaterThanOrEqual(0);
        expect(x).toBeLessThanOrEqual(s.w);
        expect(y, `${e.t} ${e.layer}`).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(s.h);
      }
    });
    it('exports SVG with the disclaimer', () => {
      const svg = toSVG(s);
      expect(svg.startsWith('<svg')).toBe(true);
      expect(svg).toContain(DISCLAIMER);
      expect(svg).toContain(`viewBox="0 0 ${s.w} ${s.h}"`);
    });
    it('exports DXF R12 as code and value pairs', () => {
      const lines = toDXF(s).trimEnd().split('\n');
      expect(lines.length % 2).toBe(0);
      expect(lines.slice(0, 2)).toEqual(['0', 'SECTION']);
      expect(lines.slice(-2)).toEqual(['0', 'EOF']);
      expect(lines).toContain('AC1009');
      for (let i = 0; i < lines.length; i += 2) expect(lines[i]).toMatch(/^\d+$/);
      for (const e of s.entities) if (e.t === 'text' && !e.s.includes('?')) expect(dxfText(e.s), e.s).not.toContain('?');
    });
  });
});

describe('DXF text', () => {
  it('turns drawing symbols into AutoCAD codes and keeps to one byte', () => {
    expect(dxfText('Ø120 — 30°')).toBe('%%c120 - 30%%d');
    expect([...dxfText('σ ≤ 1.2 · ṁ')].every((c) => c.charCodeAt(0) < 256)).toBe(true);
  });
});
