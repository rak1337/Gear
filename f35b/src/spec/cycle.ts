// Inputs to the engine lab's cycle model, each with a grade and its sources.
//
// The F135-PW-600's internal design figures are export-controlled. What is public: bypass ratio,
// overall pressure ratio, thrust class, the stage layout, and a turbine temperature quoted by
// secondary sources. Everything else is a textbook-typical value for a modern military turbofan,
// graded approx, and the lab says so beside the control.

import type { CycleInputs } from '../lab/cycle';
import type { Grade } from './sources';

export type InputKey = Exclude<keyof CycleInputs, 'fanMode' | 'nozzle' | 'afterburner' | 'offtake' | 'rollFrac'>;

export interface InputSpec {
  key: InputKey;
  label: string;
  /** Default for the F135-PW-600, in the units the model uses. */
  value: number;
  min: number;
  max: number;
  step: number;
  /** Display unit and a conversion from model units, for the slider readout. */
  unit: string;
  show?: (v: number) => number;
  grade: Grade;
  sources: string[];
  note?: string;
  group: 'flight' | 'cycle' | 'hardware' | 'efficiency' | 'loss';
}

const LBF = 4.4482216;
/** Published thrusts the default cycle is fitted to. */
export const TARGETS = {
  dry: { value: 27000 * LBF, shown: '27,000 lbf (120 kN) military', grade: 'analyst' as Grade, sources: ['wiki-f135'] },
  wet: { value: 41000 * LBF, shown: '41,000 lbf (182 kN) afterburner', grade: 'analyst' as Grade, sources: ['wiki-f135'] },
  official: { value: 40000 * LBF, shown: 'more than 40,000 lbf (178 kN)', grade: 'official' as Grade, sources: ['codeone'] },
};

/** The powered-lift (hover) point: dry, static, sea level, with the published powered-lift bypass
 *  and overall pressure ratios. The lift fan's shaft power and the roll post thrust come from the
 *  lift claims in f35b.ts. The pressure ratio is published as a whole number, so it is good to
 *  ±`oprRound`. */
export const HOVER = { bpr: 0.51, opr: 29, oprRound: 0.5, grade: 'analyst' as Grade, sources: ['wiki-f135'] };


const K = (v: number) => v - 273.15;
export const INPUTS: InputSpec[] = [
  { key: 'mach', group: 'flight', label: 'Flight Mach', value: 0, min: 0, max: 2, step: 0.05, unit: '', grade: 'official', sources: ['ussa1976'], note: 'Ambient conditions from the 1976 standard atmosphere.' },
  { key: 'altitude', group: 'flight', label: 'Altitude', value: 0, min: 0, max: 18000, step: 250, unit: 'km', show: (v) => v / 1000, grade: 'official', sources: ['ussa1976'] },
  { key: 'bpr', group: 'cycle', label: 'Bypass ratio', value: 0.56, min: 0, max: 3, step: 0.01, unit: '', grade: 'analyst', sources: ['wiki-f135'], note: '0.56 in wing-borne flight, 0.51 in powered lift.' },
  { key: 'opr', group: 'cycle', label: 'Overall pressure ratio', value: 28, min: 2, max: 50, step: 0.5, unit: '', grade: 'analyst', sources: ['wiki-f135'], note: '28 in wing-borne flight, 29 in powered lift.' },
  { key: 'fanPR', group: 'cycle', label: 'Fan pressure ratio', value: 4, min: 1.05, max: 6, step: 0.05, unit: '', grade: 'approx', sources: ['mattingly'], note: 'Not public. By default it is solved so the bypass and core streams meet the mixer at equal pressure.' },
  { key: 'tit', group: 'cycle', label: 'Maximum turbine inlet temperature', value: 2260, min: 1100, max: 2400, step: 10, unit: '°C', show: K, grade: 'analyst', sources: ['wiki-f135'], note: '3,600 °F as quoted by secondary sources, read as the maximum. No primary source is public.' },
  { key: 'throttleRatio', group: 'cycle', label: 'Throttle ratio', value: 1.1, min: 1, max: 1.3, step: 0.01, unit: '', grade: 'approx', sources: ['mattingly'], note: 'Not public. The inlet temperature ratio θ0 at which the turbine reaches its maximum; below it, turbine temperature falls as θ0/TR. Fighters run 1.05 to 1.2.' },
  { key: 'abTemp', group: 'cycle', label: 'Afterburner temperature', value: 2230, min: 1200, max: 2600, step: 10, unit: '°C', show: K, grade: 'approx', sources: ['fitted', 'gri-mech'], note: 'Not public. Fitted so military power gives the published 27,000 lbf once the air flow gives 41,000 lbf lit. Dissociation is not modelled, so the true flame is cooler for the same fuel.' },
  { key: 'flow', group: 'cycle', label: 'Corrected air flow', value: 140.9, min: 5, max: 250, step: 0.5, unit: 'kg/s', grade: 'approx', sources: ['fitted'], note: 'Not public. Fitted so the default gives the published 41,000 lbf with afterburner at sea level, static.' },
  { key: 'fanStages', group: 'hardware', label: 'Fan stages', value: 3, min: 0, max: 4, step: 1, unit: '', grade: 'analyst', sources: ['aft-f135', 'wiki-f135'], note: 'With no fan the engine is a turbojet.' },
  { key: 'hpcStages', group: 'hardware', label: 'Compressor stages', value: 6, min: 0, max: 14, step: 1, unit: '', grade: 'analyst', sources: ['aft-f135', 'wiki-f135'] },
  { key: 'hptStages', group: 'hardware', label: 'HP turbine stages', value: 1, min: 1, max: 3, step: 1, unit: '', grade: 'analyst', sources: ['aft-f135', 'wiki-f135'] },
  { key: 'lptStages', group: 'hardware', label: 'LP turbine stages', value: 2, min: 0, max: 5, step: 1, unit: '', grade: 'analyst', sources: ['aft-f135', 'wiki-f135'] },
  { key: 'eFan', group: 'efficiency', label: 'Fan polytropic efficiency', value: 0.89, min: 0.7, max: 1, step: 0.005, unit: '', grade: 'approx', sources: ['mattingly'], note: 'Not public. Typical of technology level 4.' },
  { key: 'eHpc', group: 'efficiency', label: 'Compressor polytropic efficiency', value: 0.9, min: 0.7, max: 1, step: 0.005, unit: '', grade: 'approx', sources: ['mattingly'], note: 'Not public. Typical of technology level 4.' },
  { key: 'eHpt', group: 'efficiency', label: 'HP turbine polytropic efficiency', value: 0.89, min: 0.7, max: 1, step: 0.005, unit: '', grade: 'approx', sources: ['mattingly'], note: 'Not public. Typical of a cooled turbine, technology level 4.' },
  { key: 'eLpt', group: 'efficiency', label: 'LP turbine polytropic efficiency', value: 0.9, min: 0.7, max: 1, step: 0.005, unit: '', grade: 'approx', sources: ['mattingly'], note: 'Not public. Typical of technology level 4.' },
  { key: 'etaBurner', group: 'efficiency', label: 'Burner efficiency', value: 0.99, min: 0.8, max: 1, step: 0.005, unit: '', grade: 'approx', sources: ['mattingly'], note: 'Not public. Textbook-typical.' },
  { key: 'etaAb', group: 'efficiency', label: 'Afterburner efficiency', value: 0.95, min: 0.7, max: 1, step: 0.005, unit: '', grade: 'approx', sources: ['mattingly'], note: 'Not public. Textbook-typical.' },
  { key: 'etaMech', group: 'efficiency', label: 'Spool mechanical efficiency', value: 0.99, min: 0.9, max: 1, step: 0.005, unit: '', grade: 'approx', sources: ['mattingly'], note: 'Not public. Textbook-typical.' },
  { key: 'piInlet', group: 'loss', label: 'Inlet recovery', value: 0.97, min: 0.8, max: 1, step: 0.005, unit: '', grade: 'approx', sources: ['mattingly'], note: 'The diverterless inlet’s loss is not public. Above Mach 1 the MIL-E-5008B shock loss is added.' },
  { key: 'piBurner', group: 'loss', label: 'Burner pressure ratio', value: 0.95, min: 0.8, max: 1, step: 0.005, unit: '', grade: 'approx', sources: ['mattingly', 'saravanamuttoo'], note: 'Not public. Textbook-typical.' },
  { key: 'piBypass', group: 'loss', label: 'Bypass duct pressure ratio', value: 0.98, min: 0.85, max: 1, step: 0.005, unit: '', grade: 'approx', sources: ['mattingly'], note: 'Not public. Textbook-typical.' },
  { key: 'piMixer', group: 'loss', label: 'Mixer pressure ratio', value: 0.98, min: 0.85, max: 1, step: 0.005, unit: '', grade: 'approx', sources: ['mattingly'], note: 'Friction only; the mixing loss itself is computed.' },
  { key: 'piAbWet', group: 'loss', label: 'Afterburner pressure ratio, lit', value: 0.95, min: 0.8, max: 1, step: 0.005, unit: '', grade: 'approx', sources: ['mattingly'], note: 'Not public. Textbook-typical.' },
  { key: 'piAbDry', group: 'loss', label: 'Afterburner pressure ratio, unlit', value: 0.98, min: 0.85, max: 1, step: 0.005, unit: '', grade: 'approx', sources: ['mattingly'], note: 'Not public. Textbook-typical.' },
  { key: 'cfg', group: 'loss', label: 'Nozzle thrust coefficient', value: 0.98, min: 0.9, max: 1, step: 0.005, unit: '', grade: 'approx', sources: ['mattingly'], note: 'Not public. Gross thrust over the ideal, fully expanded figure: friction, divergence and leakage.' },
  { key: 'piNozzle', group: 'loss', label: 'Nozzle pressure ratio', value: 0.98, min: 0.85, max: 1, step: 0.005, unit: '', grade: 'approx', sources: ['mattingly'], note: 'Not public. The 3-bearing swivel duct probably loses more.' },
  { key: 'cooling', group: 'loss', label: 'Turbine cooling air', value: 0.2, min: 0, max: 0.3, step: 0.01, unit: '%', show: (v) => v * 100, grade: 'approx', sources: ['mattingly', 'walsh'], note: 'Not public. Fraction of core air taken from the compressor exit.' },
  { key: 'mixMach', group: 'loss', label: 'Mixer core Mach', value: 0.4, min: 0.2, max: 0.8, step: 0.01, unit: '', grade: 'approx', sources: ['mattingly'], note: 'Not public. Textbook-typical.' },
  { key: 'lhv', group: 'loss', label: 'Fuel heating value', value: 42.8e6, min: 40e6, max: 45e6, step: 0.1e6, unit: 'MJ/kg', show: (v) => v / 1e6, grade: 'official', sources: ['mil-83133'], note: 'The JP-8 minimum.' },
];

export const inputSpec = (key: InputKey): InputSpec => {
  const s = INPUTS.find((i) => i.key === key);
  if (!s) throw new Error(`Unknown input ${key}`);
  return s;
};

function defaults(): CycleInputs {
  const v = Object.fromEntries(INPUTS.map((i) => [i.key, i.value])) as Record<InputKey, number>;
  return { ...v, fanMode: 'match', nozzle: 'ideal', afterburner: false };
}

export type PresetId = 'f135' | 'turbojet' | 'blank';
export interface Preset { id: PresetId; label: string; note: string; inputs: CycleInputs }

/** Per-stage loading above which a stage is unlikely to work at good efficiency. Rough
 *  textbook figures for transonic axial stages. */
export const STAGE_LIMITS = { grade: 'approx' as Grade, sources: ['mattingly', 'saravanamuttoo'], fan: 1.9, hpc: 1.55, turbine: 4.5 };

export const PRESETS: Preset[] = [
  { id: 'f135', label: 'F135-PW-600', note: 'Public figures where they exist, textbook values elsewhere.', inputs: defaults() },
  {
    id: 'turbojet', label: 'Simple turbojet', note: 'No fan: an 8-stage compressor, one turbine, a lower temperature, like an engine from the 1950s.',
    inputs: { ...defaults(), fanStages: 0, bpr: 0, fanPR: 1, fanMode: 'set', throttleRatio: 1, opr: 8, hpcStages: 8, hptStages: 1, lptStages: 0, tit: 1200, abTemp: 1900, flow: 50, cooling: 0, eHpc: 0.86, eHpt: 0.86 },
  },
  {
    id: 'blank', label: 'Blank engine', note: 'One compressor stage and one turbine stage, almost nothing happening. Build it up.',
    inputs: { ...defaults(), fanStages: 0, bpr: 0, fanPR: 1, fanMode: 'set', throttleRatio: 1, opr: 1.3, hpcStages: 1, hptStages: 1, lptStages: 0, tit: 1100, flow: 10, cooling: 0 },
  },
];

export const preset = (id: PresetId): CycleInputs => structuredClone(PRESETS.find((p) => p.id === id)!.inputs);
export const F135 = (): CycleInputs => preset('f135');

/** How the lab draws an engine from its cycle. Drawing rules, not F135 figures: the annulus at each
 *  stage is sized from the flow at a typical axial Mach number, and the rest is proportion. */
export const DRAWING = {
  grade: 'approx' as Grade,
  sources: ['mattingly', 'saravanamuttoo'],
  /** Axial Mach number at the fan face, through the compressor, through the turbines. */
  machFan: 0.45, machHpc: 0.45, machTurbine: 0.4,
  /** Hub-to-tip ratio at the first rotor. */
  hubTipFan: 0.3, hubTipCompressor: 0.5, hubTipCore: 0.65,
  /** Mean radius of compressor and turbines against the core inlet's mean radius. */
  hptRadius: 1.08, lptRadius: 1.22,
  /** Blade aspect ratio (span over chord). */
  aspect: { fan: 2.0, hpc: 1.6, hpt: 1.3, lpt: 2.2 },
  /** Shortest blade drawn, m. */
  minBlade: 0.008,
};

/** The textbook two-gamma gas, offered beside the variable-cp model so the difference shows. */
export const TWO_GAMMA = {
  grade: 'approx' as Grade,
  sources: ['saravanamuttoo'],
  cold: { cp: 1005, gamma: 1.4 },
  hot: { cp: 1148, gamma: 4 / 3 },
};
