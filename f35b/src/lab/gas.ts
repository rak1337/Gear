// Working-gas properties for the cycle. Two models:
//
// - `variableGas`: specific heat as a polynomial in temperature for dry air, with a correction for
//   kerosene combustion products that scales with the fuel fraction, from Walsh & Fletcher, Gas
//   Turbine Performance (2nd ed., eq. F3.23). Enthalpy and the entropy function are the exact
//   integrals of that polynomial, so compression and expansion need no constant-gamma step.
//   Walsh & Fletcher's fit is valid to 2,000 K. Above that, cp follows a frozen mixture of N2, O2,
//   Ar, CO2 and H2O (`speciesGas`, NASA 7-coefficient fits from GRI-Mech 3.0), scaled by a constant
//   so it meets the polynomial at 2,000 K. Dissociation is ignored: above about 2,200 K a real gas
//   has a higher effective cp and its temperature rises less for the same fuel, so temperatures
//   up there are optimistic for a given fuel flow.
// - `constantGas`: the two-gamma textbook approximation (one cp and gamma for cold air, one for
//   hot products), from Saravanamuttoo et al., Gas Turbine Theory. With both set equal it is the
//   calorically perfect gas of the closed-form Brayton analysis.
//
// Enthalpy is per kg of mixture and zero at 298.15 K, the reference at which fuel heating values
// are quoted, so fuel enters the burner with no sensible enthalpy. The gas constant of kerosene
// products differs from air's by under 0.1 % (Walsh & Fletcher), so both use 287.05 J/(kg K).

export const T_REF = 298.15;
export const R_AIR = 287.05;

export interface Gas {
  name: string;
  /** Gas constant, J/(kg K), for fuel-air ratio f. */
  R(f: number): number;
  /** Specific heat at constant pressure, J/(kg K). */
  cp(T: number, f: number): number;
  /** Specific enthalpy, J/kg, zero at T_REF. */
  h(T: number, f: number): number;
  /** Entropy function φ = ∫cp/T dT, J/(kg K), zero at T_REF. Then s2 − s1 = φ2 − φ1 − R ln(p2/p1). */
  phi(T: number, f: number): number;
  /** Temperature with enthalpy h. */
  tFromH(h: number, f: number): number;
  /** Temperature with entropy function φ. */
  tFromPhi(phi: number, f: number): number;
}

export const gamma = (g: Gas, T: number, f: number) => {
  const cp = g.cp(T, f);
  return cp / (cp - g.R(f));
};

/** Newton iteration on a monotonic property y(T) with slope dy/dT. */
function solveT(y: (T: number) => number, dy: (T: number) => number, target: number, T0 = 800): number {
  let T = T0;
  for (let i = 0; i < 40; i++) {
    const step = (target - y(T)) / dy(T);
    T = Math.min(5000, Math.max(50, T + step));
    if (Math.abs(step) < 1e-9 * T) break;
  }
  return T;
}

// Walsh & Fletcher F3.23: cp in kJ/(kg K), TZ = T / 1000.
const A = [0.992313, 0.236688, -1.852148, 6.083152, -8.893933, 7.097112, -3.234725, 0.794571, -0.081873];
const B = [-0.718874, 8.747481, -15.863157, 17.254096, -10.233795, 3.081778, -0.361112, -0.003919];

const poly = (c: number[], z: number) => c.reduceRight((acc, k) => acc * z + k, 0);
/** ∫ cp dT in J/kg: 1e6 Σ c_i z^(i+1)/(i+1). */
const polyH = (c: number[], z: number) => 1e6 * c.reduce((acc, k, i) => acc + (k * z ** (i + 1)) / (i + 1), 0);
/** ∫ cp/T dT in J/(kg K): 1e3 (c_0 ln T + Σ_{i≥1} c_i z^i / i). */
const polyPhi = (c: number[], T: number) => {
  const z = T / 1000;
  return 1e3 * (c[0] * Math.log(T) + c.slice(1).reduce((acc, k, i) => acc + (k * z ** (i + 1)) / (i + 1), 0));
};

/** Upper end of the Walsh & Fletcher fit; the species model takes over above it. */
export const T_SWITCH = 2000;

// GRI-Mech 3.0 NASA 7-coefficient fits, upper range (1,000 K and up): cp/R = a1 + a2 T + … + a5 T^4.
const NASA: Record<string, number[]> = {
  N2: [2.92664, 1.4879768e-3, -5.68476e-7, 1.0097038e-10, -6.753351e-15],
  O2: [3.28253784, 1.48308754e-3, -7.57966669e-7, 2.09470555e-10, -2.16717794e-14],
  AR: [2.5, 0, 0, 0, 0],
  CO2: [3.85746029, 4.41437026e-3, -2.21481404e-6, 5.23490188e-10, -4.72084164e-14],
  H2O: [3.03399249, 2.17691804e-3, -1.64072518e-7, -9.7041987e-11, 1.68200992e-14],
};
const R_U = 8.314462618;
const MOLAR: Record<string, number> = { N2: 28.0134, O2: 31.9988, AR: 39.948, CO2: 44.0095, H2O: 18.0153 };
// Dry air by mole fraction; kerosene as C12H23 (molar mass 167.31 g/mol), burnt completely.
const AIR: Record<string, number> = { N2: 0.78084, O2: 0.20946, AR: 0.00934, CO2: 0.00036 };
const FUEL_M = 167.31, FUEL_C = 12, FUEL_H = 23;

export interface SpeciesGas {
  /** Moles of each species per kg of air, after burning f kg of fuel. */
  moles(f: number): Record<string, number>;
  /** Molar mass of the mixture, kg/mol. */
  molarMass(f: number): number;
  cp(T: number, f: number): number;
  /** ∫cp dT per kg of mixture, J/kg, from an arbitrary zero. */
  hRaw(T: number, f: number): number;
  /** ∫cp/T dT per kg of mixture, J/(kg K), from an arbitrary zero. */
  phiRaw(T: number, f: number): number;
}

/** Frozen ideal mixture of air and complete kerosene products, valid from 1,000 to 3,500 K. */
export function speciesGas(): SpeciesGas {
  const mAir = Object.entries(AIR).reduce((a, [s, x]) => a + x * MOLAR[s], 0) / 1000;
  const moles = (f: number) => {
    const n: Record<string, number> = { H2O: 0 };
    for (const [s, x] of Object.entries(AIR)) n[s] = x / mAir;
    const nF = f / (FUEL_M / 1000);
    n.CO2 += FUEL_C * nF;
    n.H2O += (FUEL_H / 2) * nF;
    n.O2 -= (FUEL_C + FUEL_H / 4) * nF;
    return n;
  };
  const sum = (f: number, term: (a: number[]) => number) => {
    const n = moles(f);
    return (R_U * Object.entries(n).reduce((acc, [s, k]) => acc + k * term(NASA[s]), 0)) / (1 + f);
  };
  return {
    moles,
    molarMass: (f) => (1 + f) / Object.values(moles(f)).reduce((a, b) => a + b, 0),
    cp: (T, f) => sum(f, (a) => a[0] + T * (a[1] + T * (a[2] + T * (a[3] + T * a[4])))),
    hRaw: (T, f) => sum(f, (a) => T * (a[0] + T * (a[1] / 2 + T * (a[2] / 3 + T * (a[3] / 4 + T * a[4] / 5))))),
    phiRaw: (T, f) => sum(f, (a) => a[0] * Math.log(T) + T * (a[1] + T * (a[2] / 2 + T * (a[3] / 3 + T * a[4] / 4)))),
  };
}

export function variableGas(): Gas {
  const ff = (f: number) => f / (1 + f);
  const sp = speciesGas();
  const cpW = (T: number, f: number) => 1000 * (poly(A, T / 1000) + ff(f) * poly(B, T / 1000));
  const hW = (T: number, f: number) => polyH(A, T / 1000) + ff(f) * polyH(B, T / 1000);
  const phiW = (T: number, f: number) => polyPhi(A, T) + ff(f) * polyPhi(B, T);
  const k = (f: number) => cpW(T_SWITCH, f) / sp.cp(T_SWITCH, f);
  const hot = (T: number) => T > T_SWITCH;
  const hRaw = (T: number, f: number) =>
    hot(T) ? hW(T_SWITCH, f) + k(f) * (sp.hRaw(T, f) - sp.hRaw(T_SWITCH, f)) : hW(T, f);
  const phiRaw = (T: number, f: number) =>
    hot(T) ? phiW(T_SWITCH, f) + k(f) * (sp.phiRaw(T, f) - sp.phiRaw(T_SWITCH, f)) : phiW(T, f);
  const g: Gas = {
    name: 'Variable cp (Walsh & Fletcher; GRI-Mech species above 2,000 K)',
    R: () => R_AIR,
    cp: (T, f) => (hot(T) ? k(f) * sp.cp(T, f) : cpW(T, f)),
    h: (T, f) => hRaw(T, f) - hRaw(T_REF, f),
    phi: (T, f) => phiRaw(T, f) - phiRaw(T_REF, f),
    tFromH: (h, f) => solveT((T) => g.h(T, f), (T) => g.cp(T, f), h),
    tFromPhi: (p, f) => solveT((T) => g.phi(T, f), (T) => g.cp(T, f) / T, p),
  };
  return g;
}

export interface GasConstants { cp: number; gamma: number }

/** Two-gamma gas: `cold` for air (f = 0), `hot` once fuel has burned (f > 0). */
export function constantGas(cold: GasConstants, hot: GasConstants = cold, name = 'Two-gamma'): Gas {
  const k = (f: number) => (f > 0 ? hot : cold);
  const R = (f: number) => (k(f).cp * (k(f).gamma - 1)) / k(f).gamma;
  return {
    name,
    R,
    cp: (_T, f) => k(f).cp,
    h: (T, f) => k(f).cp * (T - T_REF),
    phi: (T, f) => k(f).cp * Math.log(T / T_REF),
    tFromH: (h, f) => T_REF + h / k(f).cp,
    tFromPhi: (p, f) => T_REF * Math.exp(p / k(f).cp),
  };
}
