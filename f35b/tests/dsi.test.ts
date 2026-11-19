import { describe, expect, it } from 'vitest';
import { bodyHalfWidth, dsiBump } from '../src/model/airframe';
import { DETAIL } from '../src/spec/geometry';

describe('DSI bump', () => {
  const p = dsiBump().getAttribute('position');
  const rise = (i: number) => p.getZ(i) - bodyHalfWidth(-p.getX(i), p.getY(i));

  it('fairs into the body wall at its edges', () => {
    // Grid is rows along the length, 29 points across: the first row and both side columns are edges.
    const cols = 29;
    let worst = 0;
    for (let i = 0; i < p.count; i++) {
      if (i < cols || i % cols === 0 || i % cols === cols - 1) worst = Math.max(worst, Math.abs(rise(i)));
    }
    expect(worst).toBeLessThan(0.01);
  });

  it('peaks near its set height, close to the cowl lip', () => {
    let top = 0, at = 0;
    for (let i = 0; i < p.count; i++) if (rise(i) > top) { top = rise(i); at = -p.getX(i); }
    expect(top).toBeGreaterThan(DETAIL.dsi.h * 0.95);
    expect(Math.abs(at - DETAIL.dsi.peak)).toBeLessThan(0.1);
  });
});
