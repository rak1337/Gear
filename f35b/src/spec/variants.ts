// The three variants side by side: the F-35A (conventional take-off), the F-35B (STOVL) and the
// F-35C (carrier). Their figures are claims in f35b.ts (group 'variants'); the B's column is the B's own
// claims. The A and C are drawn as the B's fitted shape changed by the published differences
// (claim variantFit); what each change is fitted to is said where it is made.

import { si } from './f35b';
import { planform, HTAIL, VTAIL, WING, BOOM, DETAIL, LAYOUT, PANELS, type Planform, type SkinPanel } from './geometry';

export type Variant = 'A' | 'B' | 'C';
export const VARIANTS: Variant[] = ['A', 'B', 'C'];

/** What each variant is for, as the readout and the labels name it. */
export const ROLE: Record<Variant, string> = {
  A: 'Conventional take-off and landing',
  B: 'Short take-off and vertical landing',
  C: 'Carrier',
};

/** The figures Lockheed's sheet gives for all three, compared column by column. */
export const FIGURES = ['length', 'span', 'height', 'wingArea', 'tailSpan', 'emptyMass', 'fuel', 'payload', 'gLimit', 'range'] as const;
export type Figure = (typeof FIGURES)[number];

/** The claim behind each figure. The B's are its own claims; `payload` has no plain B claim. */
export function figId(v: Variant, f: Figure): string {
  if (v === 'B') return f === 'payload' ? 'payloadB' : f;
  return `${f}${v}`;
}
export const fig = (v: Variant, f: Figure) => si(figId(v, f));

/** Fitted details, all approximations placed from photographs (claims wingFoldLine, nozzleAC,
 *  variantFit). Stations s in m aft of the nose, z out from the centreline, heights above the belly
 *  are model y. */
export const VARIANT_DETAIL = {
  /** The C's wing fold: hinge line at this z, folding the outer panel up to `angle`. */
  foldZ: 4.2,
  foldAngle: (105 * Math.PI) / 180,
  /** The A's and C's fixed nozzle: how much further aft its exit sits than the B's swivel nozzle. */
  nozzleLonger: 0.25,
  /** The A's gun blister on the upper left of the fuselage, behind the cockpit over the port inlet
   *  duct: station range, lateral centre, half-width and height off the skin. */
  gun: { s0: 5.3, s1: 7.4, z: -1.2, hw: 0.16, h: 0.11 },
  /** The tailhook hump under the aft fuselage of the A and C, on the centreline ahead of the nozzle. */
  hook: { s0: 11.2, s1: 12.7, hw: 0.2, h: 0.12 },
  /** The A's refuelling receptacle door on the spine, behind the cockpit. */
  receptacle: { s0: 5.0, s1: 5.55, hw: 0.14 },
};

export interface VariantShape {
  variant: Variant;
  /** Wing reference trapezoid, with the station of its apex on the centreline. */
  wing: Planform & { apexS: number };
  /** Stabilator tip: the B's tip moved out along its leading edge to the scaled span. */
  tail: { tipZ: number; tipLE: number };
  /** Fin span along the canted fin, set so its tip reaches the published height. */
  finSpan: number;
  /** Overall length: the tail-boom tips reach it. */
  length: number;
  liftFan: boolean;
  gun: boolean;
  hook: boolean;
  receptacle: boolean;
  /** The fold line's z, or null for a wing that does not fold. */
  foldZ: number | null;
}

/**
 * The variant's shape. The wing has the published span and area and keeps the B's leading- and
 * trailing-edge sweeps (Code One: same sweep) and the B's trailing edge, so it still meets the same
 * centre fuselage and clears the tails; for the C the extra area therefore moves the apex forward.
 * The tail tip moves out by the published span ratio to the B, keeping the leading-edge sweep and
 * the tip chord. The fin grows to the published height; the booms stretch to the published length.
 */
export function variantShape(v: Variant): VariantShape {
  const p = planform(fig(v, 'span'), fig(v, 'wingArea'), si('leSweep'), si('teSweep'));
  const apexS = WING.apexS + WING.rootChord - p.rootChord;
  const k = fig(v, 'tailSpan') / fig('B', 'tailSpan');
  const tipZ = HTAIL.tipZ * k;
  const tipLE = HTAIL.rootLE + ((HTAIL.tipLE - HTAIL.rootLE) * (tipZ - HTAIL.rootZ)) / (HTAIL.tipZ - HTAIL.rootZ);
  const finSpan = v === 'B' ? VTAIL.span : (fig(v, 'height') - VTAIL.rootY) / Math.cos(VTAIL.cant);
  const length = v === 'B' ? BOOM[BOOM.length - 1].s : fig(v, 'length');
  return {
    variant: v, wing: { ...p, apexS }, tail: { tipZ, tipLE }, finSpan, length,
    liftFan: v === 'B', gun: v === 'A', hook: v !== 'B', receptacle: v === 'A',
    foldZ: v === 'C' ? VARIANT_DETAIL.foldZ : null,
  };
}

/** Where the boom row at station s goes for a variant: the rows aft of the fin stretch so the last
 *  one lands on the variant's length. The B's rows stay where they are. */
export function boomStation(s: number, length: number): number {
  const s0 = 13.9, end = BOOM[BOOM.length - 1].s;
  return s <= s0 ? s : s0 + ((s - s0) * (length - s0)) / (end - s0);
}

/** The skin panel map for a variant. The A and C have no lift-fan or auxiliary-inlet doors, so their
 *  outlines go; the A gets its refuelling receptacle door on the spine (claim refuel). The B's map is
 *  the B's own. */
export function variantPanels(v: Variant): SkinPanel[] {
  if (v === 'B') return PANELS;
  const lift = DETAIL.liftDoor.s0, aux = LAYOUT.auxInlet.s0;
  const keep = PANELS.filter((p) => !(p.face === 1 && (Math.abs(p.s0 - lift) < 0.05 || Math.abs(p.s0 - aux) < 0.1)));
  const r = VARIANT_DETAIL.receptacle;
  return v === 'A' ? [...keep, { s0: r.s0, s1: r.s1, a0: -r.hw, a1: r.hw, face: 1 }] : keep;
}

/** What differs, and who has it. `has` drives the ticks in the comparison; `claims` the sources. */
export const DIFFERENCES: { label: string; has: Record<Variant, boolean>; claims: string[] }[] = [
  { label: 'Internal 25 mm gun', has: { A: true, B: false, C: false }, claims: ['gunA'] },
  { label: 'Lift fan and swivel nozzle', has: { A: false, B: true, C: false }, claims: ['liftFanB', 'engineAC'] },
  { label: 'Tailhook', has: { A: true, B: false, C: true }, claims: ['tailhook'] },
  { label: 'Folding wings', has: { A: false, B: false, C: true }, claims: ['wingFold', 'wingFoldLine'] },
  { label: 'Boom receptacle (probe on B and C)', has: { A: true, B: false, C: false }, claims: ['refuel'] },
  { label: 'Ailerons as well as flaperons', has: { A: false, B: false, C: true }, claims: ['controlSurfaces'] },
];
