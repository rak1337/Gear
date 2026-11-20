import { describe, expect, it } from 'vitest';
import { SIDE, TOP, FRONT, BELLY } from '../src/spec/drawing';
import { buildAirframe } from '../src/model/airframe';
import { triangles, sideOutline, topOutline, frontOutline } from '../src/model/silhouette';

// The gear is down on the model and up in the drawings; the bays and doors are closed in both.
const air = buildAirframe();
const tris = triangles(air.root, (o) => o.name === 'gear');

/**
 * How far the model falls outside the drawn outline at each sample. Steep edges (the inlet lip,
 * the wing tips) are forgiven by the drawn range over the neighbouring samples, 0.1 m either side.
 */
function misfit(drawn: number[][], col: number, model: number[]) {
  return drawn.map((_, i) => {
    const near = drawn.slice(Math.max(0, i - 1), i + 2).map((q) => q[col]);
    const m = model[i];
    if (!Number.isFinite(m)) return Math.max(...near);
    return Math.max(0, m - Math.max(...near), Math.min(...near) - m);
  });
}
const rms = (e: number[]) => Math.sqrt(e.reduce((a, v) => a + v * v, 0) / e.length);

function report(name: string, drawn: number[][], col: number, model: number[], e: number[]) {
  const worst = e.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, 6)
    .map(([v, i]) => `${drawn[i][0].toFixed(1)}: drawn ${drawn[i][col].toFixed(2)} model ${model[i].toFixed(2)} (${v.toFixed(2)})`);
  return `${name} rms ${rms(e).toFixed(3)} max ${Math.max(...e).toFixed(3)}\n  ${worst.join('\n  ')}`;
}

// Tolerances: 3% of the 2.2 m body depth (RMS) and a 0.15 m worst case, against the drawn outline.
const RMS = 0.066, MAX = 0.15;
declare const process: { env: Record<string, string | undefined> };

describe('silhouette against the public three-view drawings', () => {
  const side = sideOutline(tris, SIDE.map((r) => r[0]));
  const top = topOutline(tris, TOP.map((r) => r[0]));
  const front = frontOutline(tris, FRONT.map((r) => r[0]));
  const up = (v: number[]) => v.map((y) => y - BELLY);
  const cases: [string, number[][], number, number[]][] = [
    ['side top', SIDE, 1, up(side.hi)],
    ['side bottom', SIDE, 2, up(side.lo)],
    ['top half-width', TOP, 1, top.hi],
    ['front top', FRONT, 1, up(front.hi)],
    ['front bottom', FRONT, 2, up(front.lo)],
  ];
  for (const [name, drawn, col, model] of cases) {
    it(`matches the ${name} outline`, () => {
      const e = misfit(drawn, col, model);
      const msg = report(name, drawn, col, model, e);
      if (process.env.SIL) console.log(msg);
      expect(rms(e), msg).toBeLessThan(RMS);
      expect(Math.max(...e), msg).toBeLessThan(MAX);
    });
  }
});
