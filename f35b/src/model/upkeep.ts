// The engine change, as drawn: the F135 split into its modules (claim engineModules), and where each
// module sits for each step. Offsets are in model space (x forward, y up, z starboard), from the
// module's place in the jet. The way out between the jet and the trailer is not drawn: it is not
// public (claim engineAsDrawn), so the view fades the engine across rather than moving it.

import { ENGINE } from './engine';
import { MODULE_JOINTS, MODULE_SPLIT, TRAILER, type EngineModule, type EngineStep } from '../spec/upkeep';

/** Engine length from the face to where the swivel nozzle takes over, m. */
export const engineLength = () => ENGINE.end - ENGINE.face;

/** Each module's extent along the engine, m aft of the face, front to back. */
export function moduleRanges(): { id: EngineModule; x0: number; x1: number }[] {
  const { fanEnd, powerEnd } = MODULE_JOINTS;
  return [
    { id: 'fan', x0: 0, x1: fanEnd },
    { id: 'power', x0: fanEnd, x1: powerEnd },
    { id: 'augmentor', x0: powerEnd, x1: engineLength() },
  ];
}

/** The module a point x m aft of the engine face belongs to. */
export function moduleOf(x: number): EngineModule {
  const r = moduleRanges();
  return (r.find((m) => x < m.x1) ?? r[r.length - 1]).id;
}

/** Where the trailer stands: under the engine's station, off the starboard side, m. */
export function trailerCentre() {
  return { x: -(ENGINE.face + engineLength() / 2), z: TRAILER.z };
}

/** A module's offset from its place in the jet, m. On the trailer the engine rests on the cradle at
 *  the same station; split, the fan moves forward and the augmentor aft, the power module staying. */
export function modulePose(step: EngineStep, m: EngineModule): { dx: number; dy: number; dz: number } {
  if (step === 'in') return { dx: 0, dy: 0, dz: 0 };
  const dy = TRAILER.cradleY + ENGINE.maxR - ENGINE.y;
  const dx = step === 'modules' ? (m === 'fan' ? MODULE_SPLIT : m === 'augmentor' ? -MODULE_SPLIT : 0) : 0;
  return { dx, dy, dz: TRAILER.z };
}
