// U.S. Standard Atmosphere, 1976, to 32 km: the troposphere lapse, the isothermal layer from 11 km
// and the first stratospheric lapse from 20 km. Geopotential altitude, m.

import { R_AIR } from './gas';

const G0 = 9.80665;
/** Base altitude m, base temperature K, base pressure Pa, lapse K/m. */
const LAYERS: [number, number, number, number][] = [
  [0, 288.15, 101325, -0.0065],
  [11000, 216.65, 22632.06, 0],
  [20000, 216.65, 5474.889, 0.001],
];
export const TOP = 32000;

export interface Air { T: number; p: number; rho: number; a: number }

export function atmosphere(altitude: number): Air {
  const h = Math.min(TOP, Math.max(0, altitude));
  let i = LAYERS.length - 1;
  while (h < LAYERS[i][0]) i--;
  const [hb, Tb, pb, L] = LAYERS[i];
  const T = Tb + L * (h - hb);
  const p = L === 0 ? pb * Math.exp((-G0 * (h - hb)) / (R_AIR * Tb)) : pb * (T / Tb) ** (-G0 / (R_AIR * L));
  return { T, p, rho: p / (R_AIR * T), a: Math.sqrt(1.4 * R_AIR * T) };
}
