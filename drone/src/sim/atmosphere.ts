// The air the craft flies in: density from elevation and temperature, and a wind field with
// shear, turbulence and discrete gusts. Everything random comes from the simulation's seeded
// generator, so a gusty flight replays exactly.
//
//   Density:     ISA pressure at the field elevation, ideal gas at the actual temperature.
//   Mean wind:   power-law shear, V(h) = V10 (h / 10 m)^(1/7), the textbook profile over open ground.
//   Turbulence:  three first-order Gauss-Markov processes, the simplest form of the Dryden model,
//                with a 30 m length scale (MIL-F-8785C uses ~30-300 m near the ground).
//   Gusts:       "1 - cos" gust shapes (the certification standard shape) at random intervals.

import { ENV } from '../airframe/spec';
import type { Vec3 } from '../math/vec';
import { markov } from '../math/vec';

export type Turbulence = 'none' | 'light' | 'moderate' | 'severe';

export interface Weather {
  /** Mean wind 10 m above the ground, m/s. */
  wind: number;
  /** Direction the wind blows from, degrees true (0 north, 90 east), as forecasts give it. */
  windFrom: number;
  /** Peak gust above the mean, m/s. 0 for none. */
  gust: number;
  turbulence: Turbulence;
  /** Outside air temperature, deg C. */
  temperature: number;
  /** Field elevation above sea level, m. */
  elevation: number;
  /** Rain rate, mm/h (light < 2.5, moderate 2.5-10, heavy > 10, violent > 50). */
  rain: number;
}

export const CALM: Weather = {
  wind: 0, windFrom: 270, gust: 0, turbulence: 'none', temperature: 15, elevation: 0, rain: 0,
};

/** Turbulence RMS per axis, m/s: a floor plus a share of the mean wind. Approximations of MIL-F-8785C. */
const TURB: Record<Turbulence, [number, number]> = {
  none: [0, 0],
  light: [0.3, 0.08],
  moderate: [0.6, 0.15],
  severe: [1.2, 0.25],
};
const TURB_LENGTH = 30;

/** Air density, kg/m^3, at an elevation (m) and temperature (deg C). */
export function airDensity(elevation: number, temperature: number): number {
  // ISA troposphere pressure (lapse 6.5 K/km from 288.15 K), then the ideal gas law.
  const p = ENV.pSeaLevel * Math.pow(1 - (0.0065 * elevation) / 288.15, 5.2559);
  return p / (ENV.rAir * (temperature + 273.15));
}

/** Unit vector the wind blows toward, world frame (x east, y north), for a "from" direction in degrees. */
export function windDirection(from: number): Vec3 {
  const to = ((from + 180) * Math.PI) / 180;
  return [Math.sin(to), Math.cos(to), 0];
}

/**
 * Rain reduces rotor thrust: drops strike the blades and the water film roughens them. Studies on
 * small rotors report a few percent at heavy rates; this is a linear approximation capped at 6%.
 */
export const rainThrustFactor = (rain: number) => 1 - Math.min(0.06, 0.0012 * rain);

export class Atmosphere {
  weather: Weather;
  /** Turbulence velocity, world frame, m/s. */
  turbulence: Vec3 = [0, 0, 0];
  /** Current gust speed along the gust direction, m/s. */
  gustNow = 0;
  private gustStart = -1;
  private gustLength = 0;
  private gustPeak = 0;
  private gustDir: Vec3 = [0, 0, 0];
  private nextGust = 0;

  constructor(weather: Weather, private rand: () => number) {
    this.weather = { ...weather };
    this.nextGust = this.drawInterval(0);
  }

  set(weather: Weather) {
    this.weather = { ...weather };
  }

  get rho() {
    return airDensity(this.weather.elevation, this.weather.temperature);
  }

  /** Mean wind at a height above the ground, m/s, world frame. */
  meanWind(agl: number): Vec3 {
    const w = this.weather;
    const v = w.wind * Math.pow(Math.max(agl, 1) / 10, 1 / 7);
    const d = windDirection(w.windFrom);
    return [d[0] * v, d[1] * v, 0];
  }

  /** Advance the random parts by dt and return the wind at a height above the ground. */
  step(t: number, dt: number, agl: number): Vec3 {
    const w = this.weather;
    const [floor, share] = TURB[w.turbulence];
    const sigma = floor + share * w.wind;
    if (sigma > 0) {
      const tau = TURB_LENGTH / Math.max(w.wind, 2);
      this.turbulence = [
        markov(this.turbulence[0], sigma, tau, dt, this.rand),
        markov(this.turbulence[1], sigma, tau, dt, this.rand),
        // Vertical turbulence is weaker near the ground, where the surface damps it.
        markov(this.turbulence[2], sigma * Math.min(1, 0.5 + agl / 40), tau, dt, this.rand),
      ];
    } else this.turbulence = [0, 0, 0];

    if (w.gust > 0) {
      if (this.gustStart < 0 && t >= this.nextGust) {
        this.gustStart = t;
        this.gustLength = 2 + 3 * this.rand();
        this.gustPeak = w.gust * (0.6 + 0.4 * this.rand());
        const swing = ((this.rand() - 0.5) * 40 * Math.PI) / 180;
        const d = windDirection(w.windFrom);
        this.gustDir = [d[0] * Math.cos(swing) - d[1] * Math.sin(swing), d[0] * Math.sin(swing) + d[1] * Math.cos(swing), 0];
      }
      if (this.gustStart >= 0) {
        const u = (t - this.gustStart) / this.gustLength;
        if (u >= 1) {
          this.gustStart = -1;
          this.gustNow = 0;
          this.nextGust = this.drawInterval(t);
        } else this.gustNow = (this.gustPeak / 2) * (1 - Math.cos(2 * Math.PI * u));
      }
    } else this.gustNow = 0;

    const m = this.meanWind(agl);
    return [
      m[0] + this.turbulence[0] + this.gustDir[0] * this.gustNow,
      m[1] + this.turbulence[1] + this.gustDir[1] * this.gustNow,
      this.turbulence[2],
    ];
  }

  /** Gusts arrive on average every 8 s. */
  private drawInterval(t: number) {
    return t + 2 - 6 * Math.log(Math.max(this.rand(), 1e-6));
  }
}
