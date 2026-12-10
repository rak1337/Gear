// Keeping it flying: what the ground crew opens, how the engine comes out, and what the maintenance
// system tracks, as far as it is published. The claims are in f35b.ts (group 'upkeep'); this file
// holds the view's numbers, each tied to its claim.
//
// Technical orders and maintenance manuals are export-controlled and not used. Where the drawing
// needs something they would give (the engine's way out, the module joints, the panel map), it says
// so in its claim (engineAsDrawn, engineModules, panelsAsDrawn).

import { DETAIL, LAYOUT } from './geometry';

export type Task = 'panels' | 'engine' | 'data';
export const TASKS: Task[] = ['panels', 'engine', 'data'];
export type EngineStep = 'in' | 'trailer' | 'modules';
export const ENGINE_STEPS: EngineStep[] = ['in', 'trailer', 'modules'];
export type EngineModule = 'fan' | 'power' | 'augmentor';
export const ENGINE_MODULES: EngineModule[] = ['fan', 'power', 'augmentor'];

/** Module joints, m aft of the engine face (claim engineModules). Not published: the fan module
 *  ends between the third fan stage and the first compressor stage, the power module between the
 *  last turbine stage and the afterburner liner. Approximation. */
export const MODULE_JOINTS = { fanEnd: 0.84, powerEnd: 2.86 };

/** How far apart the modules are drawn when split, m. Illustrative. */
export const MODULE_SPLIT = 0.5;

/**
 * The engine trailer, as drawn (claim engineAsDrawn): parked off the starboard side, clear of the
 * wingtip and stabilator, its cradle under the engine's station. Sized to carry the engine, not to
 * Marand's design, which is not published. z: centreline out from the jet's, m (starboard +);
 * cradleY: where the bottom of the engine rests, m above the ground; length and width of the deck,
 * m; deckY: deck height; wheelR: wheel radius. Approximation.
 */
export const TRAILER = { z: 7.4, cradleY: 0.62, length: 6.2, width: 1.9, deckY: 0.42, wheelR: 0.22 };

/** Fleet-wide mission capable (mc) and full mission capable (fmc) rates, as shares (claim
 *  readiness, from GAO-26-108113): fiscal 2021, fiscal 2025 and the program's 2030 goal. */
export const FLEET_READINESS: { label: string; mc: number; fmc: number }[] = [
  { label: 'FY2021', mc: 0.67, fmc: 0.38 },
  { label: 'FY2025', mc: 0.44, fmc: 0.25 },
  { label: '2030 goal', mc: 0.8, fmc: 0.65 },
];

/** Where the labels for the doors the crew opens are pinned: station s, m aft of the nose, and
 *  which side of the jet they hang from (claim panelsAsDrawn). Placed on the doors' own stations. */
export const DOOR_LABELS = {
  canopy: { s: (LAYOUT.canopy.s0 + LAYOUT.canopy.s1) / 2, label: 'Canopy' },
  liftFan: { s: (DETAIL.liftDoor.s0 + DETAIL.liftDoor.s1) / 2, label: 'Lift fan doors' },
  bays: { s: (DETAIL.bay.s0 + DETAIL.bay.s1) / 2, label: 'Weapons bays' },
};

/** Claims the readout shows for each task, and for each step of the engine change. */
export const UPKEEP_IDS: { panels: string[]; data: string[]; engine: Record<EngineStep, string[]> } = {
  panels: ['fasteners', 'loPanels', 'panelsAsDrawn', 'upkeepNotPublic'],
  engine: {
    in: ['engineModules', 'engineTools', 'engineAsDrawn'],
    trailer: ['engineTrailer', 'engineAtSea', 'engineAsDrawn', 'engineNmc'],
    modules: ['powerModule', 'moduleRepair', 'engineModules'],
  },
  data: ['alisJobs', 'phmDownload', 'odin', 'odinKit', 'readinessCauses', 'upkeepNotPublic'],
};
