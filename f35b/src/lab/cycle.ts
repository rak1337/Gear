// Design-point cycle of a two-spool, mixed-flow, afterburning turbofan, station by station.
//
// The method is the parametric (on-design) analysis of Mattingly, Elements of Gas Turbine
// Propulsion, with real-gas properties from `gas.ts`. Every run sizes the engine for the conditions
// it is given: it says what an engine designed for this point would do, not how one fixed engine
// behaves away from its design point. Off-design matching needs component maps, and the F135's are
// not public.
//
// Stations (SAE ARP755 numbering):
//   0 free stream · 2 fan face · 13 fan exit, bypass · 21 fan exit, core · 3 compressor exit
//   4 burner exit · 44 HP turbine exit · 45 after the cooling air rejoins · 5 LP turbine exit
//   16 bypass duct exit · 6 mixed · 7 afterburner exit · 8 nozzle throat · 9 nozzle exit
//
// Simplifications, each stated where it is made: compressors and turbines use polytropic
// efficiency; turbine cooling air is taken from the compressor exit and returned in one stream
// after the HP turbine, doing work only in the LP turbine; the mixer is a constant-area mixer of
// two streams at equal static pressure; customer bleed and accessory power are left out. In powered
// lift, the LP spool also drives the lift fan (`offtake`) and part of the bypass air leaves through
// the roll posts (`rollFrac`), each expanded to ambient through a convergent nozzle.

import { atmosphere } from './atmosphere';
import { gamma, variableGas, type Gas } from './gas';
import { STAGE_LIMITS } from '../spec/cycle';

export type NozzleKind = 'ideal' | 'convergent';
export type FanMode = 'set' | 'match';

export interface CycleInputs {
  /** Flight Mach number and geopotential altitude, m. */
  mach: number;
  altitude: number;
  /** Bypass ratio: bypass mass flow over core mass flow. */
  bpr: number;
  /** Fan total-pressure ratio. With `fanMode` 'match' it is solved so the streams meet the mixer at
   *  equal total pressure, and this value is only the starting guess. */
  fanPR: number;
  fanMode: FanMode;
  /** Overall pressure ratio, fan and compressor together. */
  opr: number;
  /** Maximum burner exit (turbine inlet) total temperature, K. */
  tit: number;
  /** Throttle ratio θ0 at which the engine reaches `tit` (Mattingly, ch. 8). With a colder inlet
   *  it runs at tit·θ0/TR, its compressor at full pressure ratio. */
  throttleRatio: number;
  afterburner: boolean;
  /** Afterburner exit total temperature, K. */
  abTemp: number;
  /** Corrected air flow at the fan face, kg/s (sea-level standard day equivalent). */
  flow: number;
  /** Polytropic efficiencies. */
  eFan: number;
  eHpc: number;
  eHpt: number;
  eLpt: number;
  /** Combustion efficiencies, burner and afterburner. */
  etaBurner: number;
  etaAb: number;
  /** Mechanical efficiency of each spool (bearings, seals). */
  etaMech: number;
  /** Total-pressure ratios across ducts. Inlet: best subsonic recovery; above Mach 1 the
   *  MIL-E-5008B shock loss is added. */
  piInlet: number;
  piBurner: number;
  piBypass: number;
  piMixer: number;
  /** Afterburner duct, lit and unlit. */
  piAbWet: number;
  piAbDry: number;
  piNozzle: number;
  /** Nozzle gross thrust coefficient: actual over ideal gross thrust of the main nozzle. */
  cfg: number;
  /** Fraction of core air taken from the compressor exit to cool the HP turbine. */
  cooling: number;
  /** Mach number of the core stream entering the mixer. */
  mixMach: number;
  /** Fuel lower heating value, J/kg. */
  lhv: number;
  nozzle: NozzleKind;
  /** Hardware: stage counts. They set stage loading and the drawing, not the efficiencies. */
  fanStages: number;
  hpcStages: number;
  hptStages: number;
  lptStages: number;
  /** Shaft power taken off the LP spool for the lift fan, W. Zero in wing-borne flight. */
  offtake?: number;
  /** Fraction of the bypass air bled to the two roll posts. Zero in wing-borne flight. */
  rollFrac?: number;
}

export type StationId = '0' | '2' | '13' | '21' | '3' | '4' | '44' | '45' | '5' | '16' | '6' | '7' | '8' | '9';

export interface Station {
  id: StationId;
  name: string;
  /** Total temperature K and total pressure Pa. */
  Tt: number;
  pt: number;
  /** Mass flow, kg/s, and fuel-air ratio (fuel over air) of the stream. */
  m: number;
  f: number;
  /** Specific entropy relative to the free stream, J/(kg K). */
  s: number;
  /** Static temperature and pressure, where the station has a defined flow speed. */
  T?: number;
  p?: number;
  /** Flow speed, m/s, and Mach number, where defined. */
  V?: number;
  M?: number;
  /** Flow area, m², where defined. */
  A?: number;
}

export interface Warning { code: string; text: string }

export interface CycleResult {
  ok: boolean;
  inputs: CycleInputs;
  stations: Station[];
  st: Record<StationId, Station>;
  /** Fan pressure ratio used (equal to the input unless it was matched). */
  fanPR: number;
  hpcPR: number;
  /** Shaft powers, W. */
  power: { fan: number; hpc: number; hpt: number; lpt: number; offtake: number };
  /** Roll post stream, both posts together: air flow kg/s and thrust N. */
  roll: { m: number; thrust: number; V: number };
  /** Fuel flows, kg/s. */
  fuel: { burner: number; afterburner: number; total: number };
  /** Net thrust, N, and its gross momentum and pressure terms. */
  thrust: number;
  gross: number;
  ram: number;
  /** Net thrust per unit air flow, N/(kg/s). */
  specificThrust: number;
  /** Thrust specific fuel consumption, kg/(N s). */
  sfc: number;
  /** Thermal, propulsive and overall efficiency. */
  etaThermal: number;
  etaPropulsive: number;
  etaOverall: number;
  /** Air flow actually entering, kg/s. */
  airflow: number;
  /** Flight speed, m/s, and ambient state. */
  V0: number;
  ambient: { T: number; p: number };
  /** Per-stage total-pressure ratios, averaged over each component's stages. */
  stagePR: { fan: number; hpc: number; hpt: number; lpt: number };
  warnings: Warning[];
}

export interface CycleOptions { gas?: Gas }

/** Inlet recovery for shock losses above Mach 1 (MIL-E-5008B, as given by Mattingly). */
export function shockRecovery(M: number): number {
  if (M <= 1) return 1;
  if (M < 5) return 1 - 0.075 * (M - 1) ** 1.35;
  return 800 / (M ** 4 + 935);
}

/** Corrected mass flow per unit area: m √Tt / (A pt) for Mach M, ratio of specific heats g. */
export function flowFunction(M: number, g: number, R: number): number {
  return Math.sqrt(g / R) * M * (1 + ((g - 1) / 2) * M * M) ** (-(g + 1) / (2 * (g - 1)));
}

/** Subsonic Mach number with a given static-to-total pressure ratio. */
const machFromPr = (ptOverP: number, g: number) => Math.sqrt(Math.max(0, (2 / (g - 1)) * (ptOverP ** ((g - 1) / g) - 1)));

const NAMES: Record<StationId, string> = {
  '0': 'Free stream', '2': 'Fan face', '13': 'Fan exit, bypass', '21': 'Fan exit, core', '3': 'Compressor exit',
  '4': 'Turbine inlet', '44': 'HP turbine exit', '45': 'LP turbine inlet', '5': 'LP turbine exit', '16': 'Bypass at mixer',
  '6': 'Mixed', '7': 'Afterburner exit', '8': 'Nozzle throat', '9': 'Nozzle exit',
};

/** Fuel-air ratio of a burner taking air (or products) at enthalpy h_in with fuel-air ratio f_in to Tt_out. */
function burnTo(gas: Gas, hIn: number, fIn: number, TtOut: number, eta: number, lhv: number): number {
  // Per kg of air: (1 + f_in) h_in + df η LHV = (1 + f_in + df) h(T_out, f_in + df).
  let df = 0.02;
  for (let i = 0; i < 30; i++) {
    const hOut = gas.h(TtOut, fIn + df);
    const next = ((1 + fIn) * (hOut - hIn)) / (eta * lhv - hOut);
    if (Math.abs(next - df) < 1e-12) { df = next; break; }
    df = next;
  }
  return df;
}

/** The cycle with the fan pressure ratio as given. Use `runCycle`, which also handles matching. */
function cycleAt(inp: CycleInputs, fanPR: number, gas: Gas): CycleResult {
  const warnings: Warning[] = [];
  const warn = (code: string, text: string) => { if (!warnings.some((w) => w.code === code)) warnings.push({ code, text }); };
  const R = gas.R;
  const st = {} as Record<StationId, Station>;
  const amb = atmosphere(inp.altitude);
  const s0 = gas.phi(amb.T, 0) - R(0) * Math.log(amb.p);
  const entropy = (Tt: number, pt: number, f: number) => gas.phi(Tt, f) - R(f) * Math.log(pt) - s0;
  const put = (id: StationId, Tt: number, pt: number, m: number, f: number, extra: Partial<Station> = {}) =>
    (st[id] = { id, name: NAMES[id], Tt, pt, m, f, s: entropy(Tt, pt, f), ...extra });
  /** Compression or expansion along a polytropic path: total pressure ratio pr (>1 compresses). */
  const poly = (Tt: number, f: number, pr: number, e: number) => {
    const n = pr >= 1 ? 1 / e : e;
    return gas.tFromPhi(gas.phi(Tt, f) + n * R(f) * Math.log(pr), f);
  };
  /** Expansion that delivers enthalpy drop dh: returns exit Tt and the pressure ratio pt_in/pt_out. */
  const expand = (Tt: number, f: number, dh: number, e: number) => {
    const Tout = gas.tFromH(gas.h(Tt, f) - dh, f);
    return { Tt: Tout, ratio: Math.exp((gas.phi(Tt, f) - gas.phi(Tout, f)) / (e * R(f))) };
  };

  // 0: free stream. Total state from the flight speed.
  const g0 = gamma(gas, amb.T, 0);
  const V0 = inp.mach * Math.sqrt(g0 * R(0) * amb.T);
  const Tt0 = gas.tFromH(gas.h(amb.T, 0) + (V0 * V0) / 2, 0);
  const pt0 = amb.p * Math.exp((gas.phi(Tt0, 0) - gas.phi(amb.T, 0)) / R(0));
  put('0', Tt0, pt0, 0, 0, { T: amb.T, p: amb.p, V: V0, M: inp.mach });

  // 2: fan face. Air flow follows from the corrected flow: m = m_c δ / √θ.
  const pt2 = pt0 * inp.piInlet * shockRecovery(inp.mach);
  const m0 = (inp.flow * (pt2 / 101325)) / Math.sqrt(Tt0 / 288.15);
  st['0'].m = m0;
  put('2', Tt0, pt2, m0, 0);
  const mCore = m0 / (1 + inp.bpr);
  const mFanBypass = m0 - mCore;
  const mRoll = mFanBypass * (inp.rollFrac ?? 0);
  const mBypass = mFanBypass - mRoll;

  // 13 / 21: the fan compresses both streams.
  const Tt13 = poly(Tt0, 0, fanPR, inp.eFan);
  put('13', Tt13, pt2 * fanPR, mFanBypass, 0);
  put('21', Tt13, pt2 * fanPR, mCore, 0);

  // 3: compressor exit.
  let hpcPR = inp.opr / fanPR;
  if (hpcPR < 1) { warn('opr', 'The overall pressure ratio is below the fan pressure ratio, so the compressor has nothing to do. It is set to 1.'); hpcPR = 1; }
  const Tt3 = poly(Tt13, 0, hpcPR, inp.eHpc);
  const pt3 = pt2 * fanPR * hpcPR;
  put('3', Tt3, pt3, mCore, 0);

  // 4: burner. Cooling air leaves first.
  const mCool = mCore * inp.cooling;
  const mBurnAir = mCore - mCool;
  const tt4 = inp.tit * Math.min(1, Tt0 / 288.15 / inp.throttleRatio);
  let f4 = 0;
  if (tt4 <= Tt3) warn('tit', 'Turbine inlet temperature is at or below the compressor exit temperature: the burner adds no heat.');
  else f4 = burnTo(gas, gas.h(Tt3, 0), 0, tt4, inp.etaBurner, inp.lhv);
  if (f4 > 0.0676) warn('stoich', 'The burner needs more fuel than kerosene can burn with this air (stoichiometric fuel-air ratio is about 0.068).');
  const Tt4 = f4 > 0 ? tt4 : Tt3;
  const fuelBurner = f4 * mBurnAir;
  const m4 = mBurnAir + fuelBurner;
  put('4', Tt4, pt3 * inp.piBurner, m4, f4);

  // Spool power. The HP turbine drives the compressor; the LP turbine drives the fan.
  const hpc = mCore * (gas.h(Tt3, 0) - gas.h(Tt13, 0));
  const fan = m0 * (gas.h(Tt13, 0) - gas.h(Tt0, 0));
  const hpt = hpc / inp.etaMech;
  const offtake = inp.offtake ?? 0;
  const lpt = (fan + offtake) / inp.etaMech;

  // 44: HP turbine exit.
  const x44 = expand(Tt4, f4, hpt / m4, inp.eHpt);
  put('44', x44.Tt, st['4'].pt / x44.ratio, m4, f4);
  // 45: cooling air rejoins (at the same total pressure).
  const m45 = m4 + mCool;
  const f45 = fuelBurner / mCore;
  const h45 = (m4 * gas.h(x44.Tt, f4) + mCool * gas.h(Tt3, 0)) / m45;
  const Tt45 = gas.tFromH(h45, f45);
  put('45', Tt45, st['44'].pt, m45, f45);
  // 5: LP turbine exit.
  const x5 = expand(Tt45, f45, lpt / m45, inp.eLpt);
  put('5', x5.Tt, st['45'].pt / x5.ratio, m45, f45);
  if (x44.Tt < 300 || x5.Tt < 250) warn('turbine', 'The turbines cannot extract the power the compressors need at this turbine inlet temperature.');

  // Roll posts: bypass air ducted out after the fan, expanded to ambient through convergent nozzles.
  let rollThrust = 0, Vroll = 0;
  if (mRoll > 0) {
    const ptR = st['13'].pt * inp.piBypass, gR = gamma(gas, Tt13, 0);
    const critR = ((gR + 1) / 2) ** (gR / (gR - 1));
    const pR = ptR / amb.p >= critR ? ptR / critR : amb.p;
    const TR = gas.tFromPhi(gas.phi(Tt13, 0) - R(0) * Math.log(ptR / pR), 0);
    Vroll = Math.sqrt(Math.max(0, 2 * (gas.h(Tt13, 0) - gas.h(TR, 0))));
    const AR = Vroll > 0 ? (mRoll * R(0) * TR) / (pR * Vroll) : 0;
    rollThrust = mRoll * Vroll + (pR - amb.p) * AR;
  }

  // 16: bypass duct exit.
  put('16', Tt13, st['13'].pt * inp.piBypass, mBypass, 0);

  // 6: mixer. Core enters at the given Mach; bypass at the same static pressure.
  const c5 = st['5'];
  let Tt6 = c5.Tt, pt6 = c5.pt, m6 = c5.m, f6 = c5.f;
  if (mBypass > 0) {
    const gC = gamma(gas, c5.Tt, c5.f), gB = gamma(gas, Tt13, 0);
    const M5 = inp.mixMach;
    const p5 = c5.pt / (1 + ((gC - 1) / 2) * M5 * M5) ** (gC / (gC - 1));
    const b16 = st['16'];
    const A5 = (c5.m * Math.sqrt(c5.Tt)) / (c5.pt * flowFunction(M5, gC, R(c5.f)));
    c5.M = M5; c5.p = p5; c5.A = A5;
    let M16: number;
    if (b16.pt <= p5) {
      warn('mixer', 'The bypass air is at a lower pressure than the core stream in the mixer, so it cannot flow in. Raise the fan pressure ratio or lower the bypass ratio.');
      M16 = 0.05;
    } else {
      M16 = machFromPr(b16.pt / p5, gB);
      if (M16 > 1) { warn('mixer-choke', 'The bypass stream would reach the mixer faster than sound: the fan pressure ratio is too high for this core.'); M16 = 1; }
      M16 = Math.max(M16, 0.05);
    }
    const A16 = (b16.m * Math.sqrt(b16.Tt)) / (b16.pt * flowFunction(M16, gB, R(0)));
    const p16 = b16.pt / (1 + ((gB - 1) / 2) * M16 * M16) ** (gB / (gB - 1));
    b16.M = M16; b16.p = p16; b16.A = A16;
    // Energy: mass-weighted enthalpy. Momentum: the impulse p A (1 + γ M²) is conserved.
    m6 = c5.m + b16.m;
    f6 = fuelBurner / (m0 - mRoll);
    Tt6 = gas.tFromH((c5.m * gas.h(c5.Tt, c5.f) + b16.m * gas.h(b16.Tt, 0)) / m6, f6);
    const I = p5 * A5 * (1 + gC * M5 * M5) + p16 * A16 * (1 + gB * M16 * M16);
    const A6 = A5 + A16;
    const g6 = gamma(gas, Tt6, f6);
    // Φ(M) = M² (1 + (γ−1)/2 M²) / (1 + γ M²)² = (m/I)² R Tt / γ; take the subsonic root.
    const target = ((m6 / I) ** 2 * R(f6) * Tt6) / g6;
    const Phi = (M: number) => (M * M * (1 + ((g6 - 1) / 2) * M * M)) / (1 + g6 * M * M) ** 2;
    let lo = 1e-4, hi = 1;
    if (target >= Phi(1)) lo = hi = 1;
    for (let i = 0; i < 80 && hi - lo > 1e-12; i++) { const mid = (lo + hi) / 2; if (Phi(mid) < target) lo = mid; else hi = mid; }
    const M6 = (lo + hi) / 2;
    const p6 = I / (A6 * (1 + g6 * M6 * M6));
    pt6 = p6 * (1 + ((g6 - 1) / 2) * M6 * M6) ** (g6 / (g6 - 1)) * inp.piMixer;
    put('6', Tt6, pt6, m6, f6, { M: M6, A: A6, p: p6 });
  } else {
    put('6', Tt6, pt6, m6, f6);
  }

  // 7: afterburner.
  let Tt7 = Tt6, f7 = f6, fuelAb = 0, pt7 = pt6 * inp.piAbDry;
  if (inp.afterburner) {
    if (inp.abTemp <= Tt6) warn('ab', 'The afterburner temperature is below the mixed gas temperature, so it adds nothing.');
    else {
      const df = burnTo(gas, gas.h(Tt6, f6), f6, inp.abTemp, inp.etaAb, inp.lhv);
      fuelAb = df * (m0 - mRoll);
      f7 = f6 + df;
      Tt7 = inp.abTemp;
      pt7 = pt6 * inp.piAbWet;
      if (f7 > 0.0676) warn('stoich', 'The afterburner needs more fuel than the remaining oxygen can burn (stoichiometric fuel-air ratio is about 0.068).');
    }
  }
  const m7 = m6 + fuelAb;
  put('7', Tt7, pt7, m7, f7);

  // 8, 9: nozzle.
  const pt9 = pt7 * inp.piNozzle;
  const g7 = gamma(gas, Tt7, f7), R7 = R(f7);
  const crit = ((g7 + 1) / 2) ** (g7 / (g7 - 1));
  const choked = pt9 / amb.p >= crit;
  const staticAt = (p: number) => gas.tFromPhi(gas.phi(Tt7, f7) - R7 * Math.log(pt9 / p), f7);
  const speed = (T: number) => Math.sqrt(Math.max(0, 2 * (gas.h(Tt7, f7) - gas.h(T, f7))));
  let p9 = amb.p, T9: number, V9: number;
  if (pt9 <= amb.p) {
    warn('nozzle', 'The gas reaches the nozzle at or below ambient pressure, so it cannot flow out and the engine makes no thrust.');
    T9 = Tt7; V9 = 0;
  } else if (inp.nozzle === 'convergent' && choked) {
    p9 = pt9 / crit; T9 = staticAt(p9); V9 = speed(T9);
  } else {
    T9 = staticAt(amb.p); V9 = speed(T9);
  }
  // Throat: sonic when choked, otherwise the exit itself.
  const p8 = choked ? pt9 / crit : p9;
  const T8 = staticAt(p8), V8 = speed(T8);
  const A8 = V8 > 0 ? (m7 * R7 * T8) / (p8 * V8) : 0;
  const A9 = V9 > 0 ? (m7 * R7 * T9) / (p9 * V9) : 0;
  put('8', Tt7, pt9, m7, f7, { T: T8, p: p8, V: V8, M: V8 / Math.sqrt(gamma(gas, T8, f7) * R7 * T8), A: A8 });
  put('9', Tt7, pt9, m7, f7, { T: T9, p: p9, V: V9, M: V9 / Math.sqrt(gamma(gas, T9, f7) * R7 * T9), A: A9 });

  const gross = inp.cfg * (m7 * V9 + (p9 - amb.p) * A9);
  const ram = m0 * V0;
  const thrust = gross + rollThrust - ram;
  const fuel = fuelBurner + fuelAb;
  const dKE = 0.5 * (m7 * V9 * V9 + mRoll * Vroll * Vroll - m0 * V0 * V0);
  const heat = fuel * inp.lhv;
  const etaThermal = heat > 0 ? (dKE + offtake) / heat : 0;
  const etaPropulsive = dKE > 0 ? (thrust * V0) / dKE : 0;

  const per = (pr: number, n: number) => (n > 0 ? pr ** (1 / n) : 1);
  const stagePR = {
    fan: per(fanPR, inp.fanStages), hpc: per(hpcPR, inp.hpcStages),
    hpt: per(x44.ratio, inp.hptStages), lpt: per(x5.ratio, inp.lptStages),
  };
  if (inp.fanStages > 0 && stagePR.fan > STAGE_LIMITS.fan) warn('load-fan', `Each fan stage would need a pressure ratio of ${stagePR.fan.toFixed(2)}, above the ${STAGE_LIMITS.fan} a transonic stage manages well. Add a fan stage.`);
  if (inp.hpcStages > 0 && stagePR.hpc > STAGE_LIMITS.hpc) warn('load-hpc', `Each compressor stage would need a pressure ratio of ${stagePR.hpc.toFixed(2)}, above about ${STAGE_LIMITS.hpc}. Add compressor stages.`);
  if (stagePR.hpt > STAGE_LIMITS.turbine) warn('load-hpt', `Each HP turbine stage would expand the gas by ${stagePR.hpt.toFixed(2)}, above about ${STAGE_LIMITS.turbine}. Add a turbine stage.`);
  if (inp.lptStages > 0 && stagePR.lpt > STAGE_LIMITS.turbine) warn('load-lpt', `Each LP turbine stage would expand the gas by ${stagePR.lpt.toFixed(2)}, above about ${STAGE_LIMITS.turbine}. Add a turbine stage.`);
  if (thrust <= 0) warn('thrust', 'The engine makes no net thrust at this point.');

  const order: StationId[] = ['0', '2', '13', '21', '3', '4', '44', '45', '5', '16', '6', '7', '8', '9'];
  const ok = !warnings.some((w) => ['mixer', 'nozzle', 'turbine', 'thrust', 'stoich', 'tit'].includes(w.code));
  return {
    ok, inputs: inp, st, stations: order.map((k) => st[k]),
    fanPR, hpcPR,
    power: { fan, hpc, hpt, lpt, offtake },
    roll: { m: mRoll, thrust: rollThrust, V: Vroll },
    fuel: { burner: fuelBurner, afterburner: fuelAb, total: fuel },
    thrust, gross, ram,
    specificThrust: thrust / m0,
    sfc: thrust > 0 ? fuel / thrust : Infinity,
    etaThermal, etaPropulsive, etaOverall: etaThermal * etaPropulsive,
    airflow: m0, V0, ambient: { T: amb.T, p: amb.p },
    stagePR,
    warnings,
  };
}

/** Normalises hardware that cannot work as given: no fan means no bypass and no LP turbine work. */
export function normalise(inp: CycleInputs): CycleInputs {
  const n = { ...inp };
  n.fanStages = Math.max(0, Math.round(n.fanStages));
  n.hpcStages = Math.max(0, Math.round(n.hpcStages));
  n.hptStages = Math.max(1, Math.round(n.hptStages));
  n.lptStages = Math.max(0, Math.round(n.lptStages));
  if (n.fanStages === 0) { n.fanPR = 1; n.bpr = 0; n.fanMode = 'set'; n.lptStages = 0; }
  else if (n.lptStages === 0) n.lptStages = 1;
  if (n.hpcStages === 0) n.opr = n.fanPR;
  return n;
}

/** Runs the cycle. With `fanMode` 'match', the fan pressure ratio is found so the bypass and core
 *  streams reach the mixer at equal total pressure, which keeps mixing losses low; it is how
 *  mixed-flow engines are laid out (Mattingly, mixed-flow turbofan analysis). */
/** Hottest afterburner exit temperature these inputs allow before the afterburner needs more fuel than the oxygen left can burn. */
export function stoichAbTemp(inp: CycleInputs): number {
  const rich = (T: number) => runCycle({ ...inp, afterburner: true, abTemp: T }).warnings.some((w) => w.code === 'stoich');
  let lo = 1000, hi = 4000;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (rich(m)) hi = m; else lo = m; }
  return lo;
}

export function runCycle(raw: CycleInputs, opts: CycleOptions = {}): CycleResult {
  const gas = opts.gas ?? defaultGas;
  const inp = normalise(raw);
  if (inp.fanMode === 'set' || inp.bpr <= 0) return cycleAt(inp, inp.fanPR, gas);
  const gap = (fpr: number) => { const r = cycleAt(inp, fpr, gas); return r.st['16'].pt - r.st['5'].pt; };
  let lo = 1.01, hi = Math.max(1.02, inp.opr * 0.95);
  if (gap(lo) > 0) return withNote(cycleAt(inp, lo, gas), 'The streams cannot be matched: even the lowest fan pressure ratio leaves the bypass above the core.');
  if (gap(hi) < 0) return withNote(cycleAt(inp, hi, gas), 'The streams cannot be matched: the core leaves the LP turbine above any bypass pressure the fan can reach. Lower the bypass ratio or the turbine temperature.');
  for (let i = 0; i < 60 && hi - lo > 1e-7; i++) {
    const mid = (lo + hi) / 2;
    if (gap(mid) < 0) lo = mid; else hi = mid;
  }
  return cycleAt(inp, (lo + hi) / 2, gas);
}

function withNote(r: CycleResult, text: string): CycleResult {
  r.warnings.push({ code: 'match', text });
  return r;
}

const defaultGas = variableGas();

/** Unit helpers for display. */
export const SFC_TO_LB_LBF_H = 3600 * 9.80665;
