// Exploded-view layout: how far each part moves out of the assembly, body frame (FLU), metres.
// Pure data, so the layout can be tested without a renderer.

import type { Vec3 } from '../math/vec';
import { MOTORS } from '../airframe/spec';

/** Central stack: moved straight up or down, with the mast and radio stepped back to clear. */
const STACK: Record<string, Vec3> = {
  frame: [0, 0, 0],
  pdb: [0, 0, 0.1],
  fc: [0, 0, 0.2],
  radio: [-0.12, 0, 0.2],
  gps: [-0.12, 0, 0.3],
  battery: [0, 0, -0.22],
  gear: [0, 0, -0.42],
  gimbal: [0.25, 0, -0.12],
};

/** Per-arm parts: [outward along the arm, up]. */
const RADIAL: Record<string, [number, number]> = {
  arm: [0.1, 0],
  esc: [0.1, -0.12],
  motor: [0.18, 0.08],
  prop: [0.18, 0.25],
};

export function explodeOffset(id: string): Vec3 {
  if (STACK[id]) return STACK[id];
  const [kind, motor] = id.split('-');
  const m = MOTORS.find((q) => q.id === motor);
  const r = RADIAL[kind];
  if (!m || !r) throw new Error(`No exploded position for ${id}`);
  const d = Math.hypot(m.pos[0], m.pos[1]);
  return [(m.pos[0] / d) * r[0], (m.pos[1] / d) * r[0], r[1]];
}

/** The landing gear drops furthest; lifting the whole drawing by that much keeps it on the ground. */
export const EXPLODE_LIFT = -STACK.gear[2];
