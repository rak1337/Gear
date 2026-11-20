// Working-gas properties for the cycle. Two models:
//
// - `variableGas`: specific heat as a polynomial in temperature for dry air, with a correction for
//   kerosene combustion products that scales with the fuel fraction, from Walsh & Fletcher, Gas
//   Turbine Performance (2nd ed., eq. F3.23). Enthalpy and the entropy function are the exact
//   integrals of that polynomial, so compression and expansion need no constant-gamma step.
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

export function variableGas(): Gas {
  const ff = (f: number) => f / (1 + f);
  const hRaw = (T: number, f: number) => polyH(A, T / 1000) + ff(f) * polyH(B, T / 1000);
  const phiRaw = (T: number, f: number) => polyPhi(A, T) + ff(f) * polyPhi(B, T);
  const g: Gas = {
    name: 'Variable cp (Walsh & Fletcher polynomials)',
    R: () => R_AIR,
    cp: (T, f) => 1000 * (poly(A, T / 1000) + ff(f) * poly(B, T / 1000)),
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
