// A testable hypothesis: a change to the lab's inputs and a claim about what it does to one
// result. Running it runs the cycle before and after and says whether the claim held.

import { runCycle, SFC_TO_LB_LBF_H, type CycleInputs, type CycleResult } from './cycle';
import { INPUTS, type InputKey } from '../spec/cycle';

export type Metric = 'thrust' | 'sfc' | 'fuel' | 'specificThrust' | 'etaThermal' | 'etaPropulsive' | 'etaOverall' | 'tit' | 'exitSpeed' | 'fanPR';

export const METRICS: Record<Metric, { label: string; unit: string; read: (r: CycleResult) => number; show: (v: number) => string }> = {
  thrust: { label: 'Net thrust', unit: 'kN', read: (r) => r.thrust, show: (v) => (v / 1000).toFixed(1) },
  sfc: { label: 'Fuel burn per thrust (SFC)', unit: 'lb/(lbf h)', read: (r) => r.sfc, show: (v) => (v * SFC_TO_LB_LBF_H).toFixed(3) },
  fuel: { label: 'Fuel flow', unit: 'kg/s', read: (r) => r.fuel.total, show: (v) => v.toFixed(3) },
  specificThrust: { label: 'Thrust per air flow', unit: 'N s/kg', read: (r) => r.specificThrust, show: (v) => v.toFixed(0) },
  etaThermal: { label: 'Thermal efficiency', unit: '%', read: (r) => r.etaThermal, show: (v) => (v * 100).toFixed(1) },
  etaPropulsive: { label: 'Propulsive efficiency', unit: '%', read: (r) => r.etaPropulsive, show: (v) => (v * 100).toFixed(1) },
  etaOverall: { label: 'Overall efficiency', unit: '%', read: (r) => r.etaOverall, show: (v) => (v * 100).toFixed(1) },
  tit: { label: 'Turbine inlet temperature', unit: 'K', read: (r) => r.st['4'].Tt, show: (v) => v.toFixed(0) },
  exitSpeed: { label: 'Exhaust speed', unit: 'm/s', read: (r) => r.st['9'].V ?? 0, show: (v) => v.toFixed(0) },
  fanPR: { label: 'Fan pressure ratio', unit: '', read: (r) => r.fanPR, show: (v) => v.toFixed(2) },
};

export type ChangeKey = InputKey | 'afterburner';
export interface Change { key: ChangeKey; op: 'set' | 'add' | 'scale'; value: number }

export interface Hypothesis {
  /** Inputs the claim is tested from. */
  base: CycleInputs;
  changes: Change[];
  metric: Metric;
  expect: 'rises' | 'falls';
}

export interface HypothesisResult {
  before: number;
  after: number;
  delta: number;
  /** True or false; null when either run is not a working engine, so the test says nothing. */
  held: boolean | null;
  why?: string;
  ran: string;
}

export function applyChanges(base: CycleInputs, changes: Change[]): CycleInputs {
  const out = { ...base };
  for (const c of changes) {
    if (c.key === 'afterburner') { out.afterburner = c.value > 0; continue; }
    const v = out[c.key];
    out[c.key] = c.op === 'set' ? c.value : c.op === 'add' ? v + c.value : v * c.value;
  }
  return out;
}

export function runHypothesis(h: Hypothesis, now = new Date()): HypothesisResult & { results: [CycleResult, CycleResult] } {
  const a = runCycle(h.base), b = runCycle(applyChanges(h.base, h.changes));
  const m = METRICS[h.metric];
  const before = m.read(a), after = m.read(b), delta = after - before;
  const bad = [a, b].find((r) => !r.ok);
  const held = bad ? null : h.expect === 'rises' ? delta > 0 : delta < 0;
  return {
    before, after, delta, held, ran: now.toISOString(), results: [a, b],
    why: bad ? `The ${bad === a ? 'starting' : 'changed'} engine does not work: ${bad.warnings[0]?.text ?? ''}` : undefined,
  };
}

export function describeChange(c: Change): string {
  if (c.key === 'afterburner') return `afterburner ${c.value > 0 ? 'on' : 'off'}`;
  const k = (INPUTS.find((i) => i.key === c.key)?.label ?? c.key).toLowerCase();
  return c.op === 'set' ? `${k} = ${c.value}` : c.op === 'add' ? `${k} ${c.value >= 0 ? '+' : '−'} ${Math.abs(c.value)}` : `${k} × ${c.value}`;
}
