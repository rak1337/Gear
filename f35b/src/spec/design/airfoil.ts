// Double-circular-arc blade sections: a circular-arc camber line with a parabolic (biconvex)
// thickness, the classic profile of transonic fan and compressor blades (NASA SP-36).

export interface SectionShape {
  chord: number;
  /** Camber angle, rad: the turn of the camber line from leading to trailing edge. */
  camber: number;
  /** Stagger angle from the axis, rad. */
  stagger: number;
  /** Maximum thickness over chord. */
  tc: number;
}

/** Camber line height above the chord at distance x from the leading edge. */
export function camberY(chord: number, camber: number, x: number): number {
  if (Math.abs(camber) < 1e-6) return 0;
  const a = Math.abs(camber), R = chord / (2 * Math.sin(a / 2));
  return Math.sign(camber) * (Math.sqrt(R * R - (x - chord / 2) ** 2) - R * Math.cos(a / 2));
}

/** Thickness at x: parabolic, zero at both edges, tc × chord at mid chord. */
export const thickness = (chord: number, tc: number, x: number) => tc * chord * (1 - (2 * x / chord - 1) ** 2);

/** Cross-section area of a section, m²: two thirds of thickness times chord for a biconvex profile. */
export const sectionArea = (chord: number, tc: number) => (2 / 3) * tc * chord * chord;

/**
 * The closed outline of a section in the blade-to-blade plane: [axial, tangential] in metres, with
 * the mid-chord point at the origin. The chord is turned by the stagger angle from the axis.
 */
export function sectionOutline(s: SectionShape, n = 24): [number, number][] {
  const upper: [number, number][] = [], lower: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const x = (s.chord * (1 - Math.cos((Math.PI * i) / n))) / 2;
    const yc = camberY(s.chord, s.camber, x), t = thickness(s.chord, s.tc, x) / 2;
    upper.push([x, yc + t]);
    lower.push([x, yc - t]);
  }
  const pts = [...upper, ...lower.reverse().slice(1, -1)];
  const c = Math.cos(s.stagger), sn = Math.sin(s.stagger);
  return pts.map(([x, y]) => {
    const u = x - s.chord / 2;
    return [u * c - y * sn, u * sn + y * c];
  });
}

/** Polygon area by the shoelace formula. */
export function polygonArea(p: [number, number][]): number {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length];
    a += x0 * y1 - x1 * y0;
  }
  return Math.abs(a) / 2;
}
