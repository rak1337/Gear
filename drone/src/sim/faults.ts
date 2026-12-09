// Faults the test pilot can inject. Each one changes a physical or sensor input; none of them
// tells the flight controller anything. How the craft copes is whatever the controller and the
// failsafes make of it.

export type PidTune = 'nominal' | 'hot' | 'soft';

export interface Faults {
  /** Motor or ESC that has stopped dead, by index (0 = M1), or null. */
  motorOut: number | null;
  /** Chipped prop: motor index and the share of thrust lost, 0..1. */
  propDamage: { motor: number; loss: number } | null;
  /** ESC that loses sync with its motor under sharp throttle changes, or null. */
  escDesync: number | null;
  gpsDropout: boolean;
  /** Compass mounted or calibrated wrong by this many degrees. */
  compassError: number;
  /** Gyro bias walks off as the IMU heats unevenly. */
  imuDrift: boolean;
  radioLoss: boolean;
  /** Controller gains: as tuned, rate loop gains far too high, or everything far too low. */
  pidTune: PidTune;
  /** Extra payload slung 0.25 m ahead of the frame centre, kg. Shifts the CG forward. */
  payload: number;
}

export const NO_FAULTS: Faults = {
  motorOut: null, propDamage: null, escDesync: null, gpsDropout: false, compassError: 0,
  imuDrift: false, radioLoss: false, pidTune: 'nominal', payload: 0,
};

/** Gain multipliers for each tune. "Hot" is what an over-eager autotune or a copied tune can give. */
export const TUNE: Record<PidTune, { rate: number; att: number; vel: number }> = {
  nominal: { rate: 1, att: 1, vel: 1 },
  hot: { rate: 7.5, att: 1.6, vel: 1 },
  soft: { rate: 0.35, att: 0.35, vel: 0.4 },
};

/** IMU drift rate when that fault is on, rad/s per s (about 1 deg/s of bias per minute). */
export const IMU_DRIFT_RATE = (1 * Math.PI) / 180 / 60;

/** Where the extra payload hangs, body frame, m. */
export const PAYLOAD_POS: [number, number, number] = [0.25, 0, -0.12];

export function activeFaults(f: Faults): string[] {
  const out: string[] = [];
  if (f.motorOut !== null) out.push(`M${f.motorOut + 1} out`);
  if (f.propDamage) out.push(`M${f.propDamage.motor + 1} prop damaged`);
  if (f.escDesync !== null) out.push(`ESC M${f.escDesync + 1} desync`);
  if (f.gpsDropout) out.push('GNSS lost');
  if (f.compassError) out.push(`Compass ${f.compassError}° off`);
  if (f.imuDrift) out.push('IMU drift');
  if (f.radioLoss) out.push('Radio lost');
  if (f.pidTune !== 'nominal') out.push(`Tune ${f.pidTune}`);
  if (f.payload) out.push(`Payload +${f.payload} kg`);
  return out;
}
