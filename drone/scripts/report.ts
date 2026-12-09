// Prints the airframe's key numbers. Run: pnpm report
import { ENV, BATTERY } from '../src/airframe/spec';
import { quat, vec } from '../src/math/vec';
import { Motor, steadyOmega, thrustAt, omegaForThrust } from '../src/sim/motor';
import { Sim } from '../src/sim/sim';

const s0 = new Sim({ sensors: 'ideal' });
const p = s0.props;
const rho = ENV.rhoSeaLevel;
const tMax = thrustAt(steadyOmega(1, BATTERY.cells * 3.7, rho), rho);
console.log(`mass ${p.mass.toFixed(2)} kg  cg [${p.cg.map((x) => (x * 1000).toFixed(1)).join(', ')}] mm`);
console.log(`inertia diag ${[p.inertia[0], p.inertia[4], p.inertia[8]].map((x) => x.toFixed(4)).join(', ')} kg m^2  Ixz ${p.inertia[2].toFixed(5)}`);
console.log(`max thrust/motor ${tMax.toFixed(1)} N  T/W ${((4 * tMax) / (p.mass * ENV.g)).toFixed(2)}`);
const wh = omegaForThrust((p.mass * ENV.g) / 4, rho);
console.log(`hover ${(wh * 60 / 2 / Math.PI).toFixed(0)} rpm`);
const m = new Motor(); let t63 = 0; const tgt = steadyOmega(0.6, 22.2, rho);
for (let k = 1; k <= 1000; k++) { m.step(0.6, 22.2, rho, 0.001); if (!t63 && m.omega >= 0.632 * tgt) t63 = k; }
console.log(`spin-up tau ${t63} ms`);

const h = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true }); h.run(10);
const tel = h.telemetry();
console.log(`hover pack ${tel.battery.voltage.toFixed(2)} V  ${tel.battery.current.toFixed(1)} A  ${(tel.battery.voltage * tel.battery.current).toFixed(0)} W  endurance ${(0.8 * 10 / tel.battery.current * 60).toFixed(1)} min`);
console.log(`motor rpm ${tel.motors.map((x) => x.rpm.toFixed(0)).join(' ')}  duty ${tel.motors.map((x) => x.duty.toFixed(3)).join(' ')}`);

const st = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true }); st.setpoint = { pos: [0, 5, 10], yaw: 0 };
let peak = 0, settled = -1, maxTilt = 0, alt = 0;
st.run(15, (s) => { peak = Math.max(peak, s.body.pos[1]); maxTilt = Math.max(maxTilt, quat.tilt(s.body.q)); alt = Math.max(alt, Math.abs(s.body.pos[2]-10));
  const e = vec.norm(vec.sub(s.body.pos, [0, 5, 10])); if (e > 0.1) settled = -1; else if (settled < 0) settled = s.t; });
console.log(`5 m step: peak ${peak.toFixed(3)} m  settle ${settled.toFixed(2)} s  max tilt ${(maxTilt*57.3).toFixed(1)} deg  alt dev ${alt.toFixed(3)} m`);

const y = new Sim({ sensors: 'ideal', start: [0, 0, 10], hovering: true }); y.setpoint = { pos: [0, 0, 10], yaw: Math.PI / 2 };
let tYaw = -1; y.run(8, (s) => { if (tYaw < 0 && Math.abs(quat.toEuler(s.body.q)[2] - Math.PI/2) < 0.035) tYaw = s.t; });
console.log(`90 deg yaw within 2 deg at ${tYaw.toFixed(2)} s`);

const to = new Sim({ sensors: 'ideal' }); to.setpoint = { pos: [0, 0, 5], yaw: 0 }; let pk = 0; to.run(12, (s) => (pk = Math.max(pk, s.body.pos[2])));
console.log(`takeoff to 5 m: peak ${pk.toFixed(2)} m  final ${to.body.pos[2].toFixed(3)} m`);
const ld = new Sim({ sensors: 'ideal', start: [0, 0, 8], hovering: true }); ld.setpoint = { pos: [0, 0, 0], yaw: 0 }; ld.run(15);
console.log(`landing touchdown ${ld.hardestLanding.toFixed(2)} m/s`);
