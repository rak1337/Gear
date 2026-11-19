// Mass, centre of gravity and inertia, computed from the parts list. Change a part and the flight
// model changes with it: nothing here is hand-entered.

import type { Mat3, Vec3 } from '../math/vec';
import { vec } from '../math/vec';
import type { Part } from './spec';

export interface MassProperties {
  /** kg */
  mass: number;
  /** Body frame, m. */
  cg: Vec3;
  /** Inertia tensor about the CG in body axes, kg m^2. */
  inertia: Mat3;
}

export function massProperties(parts: Part[]): MassProperties {
  const mass = parts.reduce((s, p) => s + p.mass, 0);
  const cg = vec.scale(
    parts.reduce((s, p) => vec.add(s, vec.scale(p.pos, p.mass)), vec.zero()),
    1 / mass,
  );
  const I: Mat3 = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  for (const p of parts) {
    const [a, b, c] = p.size;
    const m = p.mass;
    // Each part as a solid box about its own centre...
    I[0] += (m * (b * b + c * c)) / 12;
    I[4] += (m * (a * a + c * c)) / 12;
    I[8] += (m * (a * a + b * b)) / 12;
    // ...moved to the CG (parallel-axis theorem): m (|r|^2 E - r r^T).
    const r = vec.sub(p.pos, cg);
    const rr = vec.dot(r, r);
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) {
        I[i * 3 + j] += m * ((i === j ? rr : 0) - r[i] * r[j]);
      }
    }
  }
  return { mass, cg, inertia: I };
}
